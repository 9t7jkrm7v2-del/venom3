-- VENOM 3.0 — the coach's private library of plans and menus.
-- Plans and menus the coach builds are kept in his account (not in the public app code), and sync between
-- his phone and computer. Only the coach himself, signed in with two-step verification, can read or change them.
-- Adds one new empty table. Changes no existing table or data and deletes nothing.

create table if not exists public.coach_library (
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('programs', 'mealPlans')),
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (coach_id, kind, id)
);
alter table public.coach_library enable row level security;
revoke all on public.coach_library from anon;
grant select, insert, update on public.coach_library to authenticated;

create or replace function public.i_am_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select public.coach_mfa_ok() and exists (select 1 from profiles where id = auth.uid() and role = 'coach')
$$;
revoke execute on function public.i_am_coach() from public, anon;
grant execute on function public.i_am_coach() to authenticated;

create policy "coach reads own library" on public.coach_library for select to authenticated
  using (coach_id = auth.uid() and public.i_am_coach());
create policy "coach adds to own library" on public.coach_library for insert to authenticated
  with check (coach_id = auth.uid() and public.i_am_coach());
create policy "coach updates own library" on public.coach_library for update to authenticated
  using (coach_id = auth.uid() and public.i_am_coach()) with check (coach_id = auth.uid() and public.i_am_coach());

create trigger touch_cl before insert or update on public.coach_library for each row execute function public.touch();
create index if not exists coach_library_updated on public.coach_library (coach_id, updated_at);
