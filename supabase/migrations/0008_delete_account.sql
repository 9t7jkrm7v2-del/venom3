-- VENOM 3.0 — a trainee can delete their own account and all its data from inside the app (App Store requirement).
-- Adds one function. Changes no table and no existing data.
-- Deleting the auth user removes, through the existing "on delete cascade" links: the profile, all synced records,
-- the onboarding form, what the coach sent to this trainee, and invites this person used is marked unused-by (set null).
-- A coach account can NOT delete itself this way (protects the coach account and all trainees' links); that stays manual.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.profiles where id = me and role = 'coach') then raise exception 'coach accounts are deleted manually'; end if;
  delete from auth.users where id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
