-- VENOM 3.0 — paid access period per trainee.
-- Adds one empty column to profiles. Changes no existing data and deletes nothing:
--   * every existing trainee (Shalev included) gets access_until = NULL, which means "open, no end date";
--   * the coach account is never locked.
-- Only the trainee's own coach can set the date, through set_trainee_access(). A trainee cannot change it
-- (users can already update only display_name on profiles).
-- While a trainee's period is over, the server itself refuses to give them plans/menus/supplements
-- and refuses to save new logs. Their saved data stays untouched and the coach can still see it.

-- 1. the column (NULL = open)
alter table public.profiles add column if not exists access_until timestamptz;

-- 2. is this user allowed to use the app now?
create or replace function public.access_ok(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.role = 'coach' or p.access_until is null or p.access_until > now()
                   from profiles p where p.id = uid), false)
$$;
revoke execute on function public.access_ok(uuid) from public, anon;
grant execute on function public.access_ok(uuid) to authenticated;

-- 3. coach sets / extends / clears the period of one of his own trainees
create or replace function public.set_trainee_access(p_trainee uuid, p_until timestamptz)
returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coach_of(p_trainee) then
    raise exception 'only this trainee''s coach can change access';
  end if;
  update profiles set access_until = p_until where id = p_trainee and role = 'trainee';
  return p_until;
end $$;
revoke execute on function public.set_trainee_access(uuid, timestamptz) from public, anon;
grant execute on function public.set_trainee_access(uuid, timestamptz) to authenticated;

-- 4. the app asks the server for my status and the server's clock (so changing the phone clock does not help)
create or replace function public.my_access() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('until', p.access_until, 'now', now(), 'ok', public.access_ok(p.id))
  from profiles p where p.id = auth.uid()
$$;
revoke execute on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- 5. server enforcement: a trainee whose period ended gets no coach content and cannot save logs.
--    The coach's own access to everything stays exactly as before.
drop policy if exists "trainee reads own, coach reads own trainees" on public.coach_content;
create policy "trainee reads own, coach reads own trainees" on public.coach_content for select to authenticated
  using ((trainee_id = auth.uid() and public.access_ok(auth.uid())) or public.is_coach_of(trainee_id));

drop policy if exists "trainee writes own records" on public.trainee_records;
create policy "trainee writes own records" on public.trainee_records for insert to authenticated
  with check (trainee_id = auth.uid() and public.access_ok(auth.uid()));

drop policy if exists "trainee updates own records" on public.trainee_records;
create policy "trainee updates own records" on public.trainee_records for update to authenticated
  using (trainee_id = auth.uid()) with check (trainee_id = auth.uid() and public.access_ok(auth.uid()));
