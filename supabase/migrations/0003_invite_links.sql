-- VENOM 3.0 — personal invite links (sent by WhatsApp or email).
--   * the link carries a 128-bit random token; only its SHA-256 is stored, so a database leak can't be used to join
--   * single use, expires (1 hour … 7 days, chosen by the coach), created only by a coach with two-step sign-in
--   * whoever signs up from the link is linked to that coach automatically, as a trainee only
--   * invite codes keep working as before

alter table public.invites add column if not exists token_hash text unique;
alter table public.invites add column if not exists channel text not null default 'code' check (channel in ('code', 'whatsapp', 'email'));

create or replace function public.invite_token_hash(token text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex')
$$;

-- coach: create a link invite, returns the token (shown once, never stored)
create or replace function public.create_invite_link(p_label text, p_hours int, p_channel text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare tok text; exp timestamptz;
begin
  if not public.coach_mfa_ok() or not exists (select 1 from profiles where id = auth.uid() and role = 'coach') then
    raise exception 'coach with two-step verification required';
  end if;
  tok := encode(extensions.gen_random_bytes(16), 'hex');
  exp := now() + make_interval(hours => least(greatest(coalesce(p_hours, 72), 1), 168));
  insert into invites (code, coach_id, label, expires_at, token_hash, channel)
  values ('L' || upper(encode(extensions.gen_random_bytes(12), 'hex')), auth.uid(), nullif(trim(p_label), ''), exp,
          public.invite_token_hash(tok), case when p_channel in ('whatsapp', 'email') then p_channel else 'whatsapp' end);
  return jsonb_build_object('token', tok, 'expires_at', exp);
end $$;

-- anyone with the link: is it still valid, and whose invite is it? (no account needed; tokens can't be guessed)
create or replace function public.check_invite_link(token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('valid', true, 'coach', p.display_name, 'label', i.label, 'expires_at', i.expires_at)
                     from invites i join profiles p on p.id = i.coach_id
                    where i.token_hash = public.invite_token_hash(token) and i.used_by is null and i.expires_at > now()),
                  jsonb_build_object('valid', false))
$$;

-- shared link step: mark the invite used and link the user (trainees only)
create or replace function public.link_with_token(uid uuid, token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if token is null or length(token) <> 32 then return null; end if;
  if not exists (select 1 from profiles where id = uid and role = 'trainee') then return null; end if;
  update invites set used_by = uid, used_at = now()
   where token_hash = public.invite_token_hash(token) and used_by is null and expires_at > now() and coach_id <> uid
   returning coach_id into c;
  if c is not null then update profiles set coach_id = c where id = uid; end if;
  return c;
end $$;

-- signed-in user opens a link (already had an account)
create or replace function public.redeem_invite_link(token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  c := public.link_with_token(auth.uid(), token);
  if c is null then raise exception 'invalid or used invite link'; end if;
  return c;
end $$;

-- new sign-up from a link: linked right away, before the email is even confirmed and on any device.
-- An invalid or used token never blocks the sign-up; the account just starts unlinked.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  perform public.link_with_token(new.id, new.raw_user_meta_data->>'invite_token');
  return new;
end $$;

-- invite codes: only a trainee can redeem one (a coach can't attach themselves under another coach)
create or replace function public.redeem_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'trainee') then raise exception 'invalid or used invite code'; end if;
  update invites set used_by = auth.uid(), used_at = now()
   where code = upper(trim(invite_code)) and token_hash is null and used_by is null and expires_at > now() and coach_id <> auth.uid()
   returning coach_id into c;
  if c is null then raise exception 'invalid or used invite code'; end if;
  update profiles set coach_id = c where id = auth.uid();
  return c;
end $$;

-- the token hash stays server-side: coaches see their invites without it
revoke select on public.invites from authenticated;
grant select (code, coach_id, label, created_at, expires_at, used_by, used_at, channel) on public.invites to authenticated;
-- clients can't plant their own token hash or channel
revoke insert on public.invites from authenticated;
grant insert (code, coach_id, label) on public.invites to authenticated;

revoke execute on function public.create_invite_link(text, int, text), public.check_invite_link(text), public.link_with_token(uuid, text),
  public.redeem_invite_link(text), public.invite_token_hash(text), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.create_invite_link(text, int, text), public.redeem_invite_link(text) to authenticated;
grant execute on function public.check_invite_link(text) to anon, authenticated;
