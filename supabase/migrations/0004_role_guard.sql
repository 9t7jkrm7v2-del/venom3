-- VENOM 3.0 — account type is set only by the system admin.
-- Adds a second lock on top of the existing column permissions (users can only change their display name):
--   * a trigger rejects any change of role or coach_id that does not come from the admin (SQL editor / service role)
--     or from the database's own invite functions;
--   * a coach can never also be someone's trainee.
-- Changes no data, deletes nothing. Existing coach account stays as is.

create or replace function public.guard_profile_role() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.coach_id is distinct from old.coach_id)
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    raise exception 'account type and coach can only be changed by the system admin or an invite';
  end if;
  if new.id is distinct from old.id then raise exception 'id cannot change'; end if;
  return new;
end $$;
revoke execute on function public.guard_profile_role() from public, anon, authenticated;

drop trigger if exists guard_profile_role on public.profiles;
create trigger guard_profile_role before update on public.profiles for each row execute function public.guard_profile_role();

alter table public.profiles add constraint coach_has_no_coach check (role = 'trainee' or coach_id is null);
