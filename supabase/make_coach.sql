-- Run ONCE in Supabase → SQL Editor, after you created your own account in the app.
-- Replace the email with the one you signed up with. Only someone with dashboard access can do this.
update public.profiles set role = 'coach'
where id = (select id from auth.users where email = 'YOUR-EMAIL@example.com');
select display_name, role from public.profiles where role = 'coach';
