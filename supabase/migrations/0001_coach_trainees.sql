-- VENOM 3.0 — coach / trainee sync.
-- All access rules live here (Row Level Security), so they hold even if someone edits the app's code.
--   * a trainee reads only their own coach content and reads/writes only their own records
--   * a coach reads/writes content only for trainees linked to them, and reads those trainees' records
--   * nobody can make themselves a coach or attach themselves to a coach without an invite code
-- Body photos are NOT synced (they stay on the device).

create extension if not exists pgcrypto;

-- ── profiles ────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'trainee' check (role in ('coach', 'trainee')),
  coach_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- a new sign-up always starts as a trainee with no coach
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- coach powers need a two-step (MFA) sign-in: a stolen coach password alone shows nothing
create function public.coach_mfa_ok() returns boolean
language sql stable as $$ select coalesce(auth.jwt()->>'aal', '') = 'aal2' $$;

create function public.is_coach_of(trainee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.coach_mfa_ok() and exists (select 1 from profiles t join profiles c on c.id = t.coach_id
                 where t.id = trainee and c.id = auth.uid() and c.role = 'coach')
$$;

create function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from profiles where id = auth.uid()
$$;

create policy "read own profile, my coach, my trainees" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_coach_of(id) or id = public.my_coach_id());
-- only the display name can be changed by the user; role and coach_id are changed only by the functions below
create policy "update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ── invites (coach → trainee) ───────────────────────────────
create table public.invites (
  code text primary key default upper(encode(gen_random_bytes(5), 'hex')),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  label text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz
);
alter table public.invites enable row level security;
create policy "coach sees own invites" on public.invites for select to authenticated using (coach_id = auth.uid());
create policy "coach creates invites" on public.invites for insert to authenticated
  with check (coach_id = auth.uid() and public.coach_mfa_ok() and exists (select 1 from public.profiles where id = auth.uid() and role = 'coach'));
create policy "coach deletes own invites" on public.invites for delete to authenticated using (coach_id = auth.uid());

-- trainee redeems a code → linked to that coach (the only way to set coach_id)
create function public.redeem_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  update invites set used_by = auth.uid(), used_at = now()
   where code = upper(trim(invite_code)) and used_by is null and expires_at > now() and coach_id <> auth.uid()
   returning coach_id into c;
  if c is null then raise exception 'invalid or used invite code'; end if;
  update profiles set coach_id = c where id = auth.uid();
  return c;
end $$;

-- coach removes a trainee (unlink); trainee can also leave their coach
create function public.unlink_trainee(trainee uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set coach_id = null
   where id = trainee and (id = auth.uid() or public.is_coach_of(trainee));
end $$;

-- ── coach content: plans / menus / supplement lists written by the coach for one trainee ──
create table public.coach_content (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('programs', 'mealPlans', 'supplements')),
  id text not null,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (trainee_id, kind, id)
);
alter table public.coach_content enable row level security;
create policy "trainee reads own, coach reads own trainees" on public.coach_content for select to authenticated
  using (trainee_id = auth.uid() or public.is_coach_of(trainee_id));
create policy "coach writes for own trainees" on public.coach_content for insert to authenticated
  with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create policy "coach updates for own trainees" on public.coach_content for update to authenticated
  using (public.is_coach_of(trainee_id)) with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create policy "coach deletes for own trainees" on public.coach_content for delete to authenticated using (public.is_coach_of(trainee_id));

-- ── trainee records: what the trainee logs (workouts, sets, food, weight, check-ins …) ──
create table public.trainee_records (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  tbl text not null check (tbl in ('sessions', 'sets', 'foodLogs', 'days', 'weights', 'measurements', 'cardio', 'recovery', 'checkins')),
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (trainee_id, tbl, id)
);
alter table public.trainee_records enable row level security;
create policy "own records or my trainees' records" on public.trainee_records for select to authenticated
  using (trainee_id = auth.uid() or public.is_coach_of(trainee_id));
create policy "trainee writes own records" on public.trainee_records for insert to authenticated with check (trainee_id = auth.uid());
create policy "trainee updates own records" on public.trainee_records for update to authenticated using (trainee_id = auth.uid()) with check (trainee_id = auth.uid());
create policy "trainee deletes own records" on public.trainee_records for delete to authenticated using (trainee_id = auth.uid());

create index on public.coach_content (trainee_id, updated_at);
create index on public.trainee_records (trainee_id, updated_at);

-- server sets updated_at (clients can't backdate)
create function public.touch() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger touch_cc before insert or update on public.coach_content for each row execute function public.touch();
create trigger touch_tr before insert or update on public.trainee_records for each row execute function public.touch();

-- nothing for anonymous visitors
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on public.coach_content, public.trainee_records, public.invites to authenticated;
grant select on public.profiles to authenticated;
revoke execute on function public.redeem_invite(text), public.unlink_trainee(uuid), public.is_coach_of(uuid), public.my_coach_id(), public.handle_new_user() from public, anon;
grant execute on function public.redeem_invite(text), public.unlink_trainee(uuid), public.is_coach_of(uuid), public.my_coach_id() to authenticated;
