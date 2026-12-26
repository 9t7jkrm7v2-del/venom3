-- Security advisor: pin search_path on the two helper functions that did not set one.
alter function public.coach_mfa_ok() set search_path = public;
alter function public.touch() set search_path = public;
-- coach_mfa_ok is only used inside RLS policies and other functions; nobody needs to call it directly.
revoke execute on function public.touch() from public, anon, authenticated;
