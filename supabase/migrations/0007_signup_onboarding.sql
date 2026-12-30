-- VENOM 3.0 — Stage 2, part 1: sign-up only by invitation + onboarding (intake, health declaration, terms).
-- Adds only: one function change, two new functions, one new table. Nothing existing is deleted or changed in data.

-- 1) A new account can be created only with a valid invite (a personal link token or an invite code).
--    Without one the sign-up is refused by the server, whatever the app does. Existing accounts are not affected.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid; tok text := new.raw_user_meta_data->>'invite_token'; v_code text := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code', '')));
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  if tok is not null then c := public.link_with_token(new.id, tok); end if;
  if c is null and v_code <> '' then
    update invites set used_by = new.id, used_at = now()
     where invites.code = v_code and token_hash is null and used_by is null and expires_at > now()
     returning coach_id into c;
    if c is not null then update profiles set coach_id = c where id = new.id; end if;
  end if;
  -- (accounts the project owner creates directly in the database, e.g. for tests, are exempt)
  if c is null and session_user <> 'postgres' then raise exception 'VENOM_INVITE_REQUIRED' using errcode = 'P0001'; end if;
  return new;
end $$;

-- lets the sign-up screen say "valid code, coach X" before creating the account (no other details exposed)
create or replace function public.check_invite_code(invite_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('valid', true, 'coach', p.display_name, 'label', i.label)
                     from invites i join profiles p on p.id = i.coach_id
                    where i.code = upper(trim(invite_code)) and i.token_hash is null and i.used_by is null and i.expires_at > now()),
                  jsonb_build_object('valid', false))
$$;
revoke execute on function public.check_invite_code(text) from public;
grant execute on function public.check_invite_code(text) to anon, authenticated;

-- 2) Onboarding: intake form + health declaration + accepted terms version.
--    Readable by the trainee and their own coach only; written only by the trainee.
create table public.onboarding (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  intake jsonb not null default '{}'::jsonb,
  health jsonb not null default '{}'::jsonb,
  terms_version text not null,
  terms_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.onboarding enable row level security;
revoke all on public.onboarding from anon, public;
grant select, insert, update on public.onboarding to authenticated;
create policy "read own onboarding or my trainee's" on public.onboarding for select to authenticated
  using (user_id = auth.uid() or public.is_coach_of(user_id));
create policy "trainee writes own onboarding" on public.onboarding for insert to authenticated with check (user_id = auth.uid());
create policy "trainee updates own onboarding" on public.onboarding for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- the server stamps the time terms were accepted (the phone clock can't backdate it)
create or replace function public.stamp_onboarding() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or new.terms_version is distinct from old.terms_version then new.terms_accepted_at := now();
  else new.terms_accepted_at := old.terms_accepted_at; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  return new;
end $$;
create trigger stamp_onboarding before insert or update on public.onboarding for each row execute function public.stamp_onboarding();
