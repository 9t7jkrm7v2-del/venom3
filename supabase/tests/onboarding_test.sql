-- Onboarding checks (after signup_test.sql).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
select pg_temp.ok((select coach_id = '00000000-0000-0000-0000-00000000000c' from public.profiles where id = '00000000-0000-0000-0000-0000000000f3'), 'sign-up with a code is linked to that coach');
select pg_temp.ok(not exists (select 1 from public.profiles where id in ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f2')), 'refused sign-ups leave no account');
set role anon;
select pg_temp.ok((public.check_invite_code('DDDDD11111')->>'valid')::boolean, 'anon: open code recognised');
select pg_temp.ok(not (public.check_invite_code('ABCDE12345')->>'valid')::boolean, 'anon: used code shows invalid');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f3');
insert into public.onboarding (user_id, intake, health, terms_version, terms_accepted_at) values (auth.uid(), '{"goal":"bulk"}', '{"heart":false}', 'v1', '2000-01-01');
select pg_temp.ok((select terms_accepted_at > now() - interval '1 minute' from public.onboarding), 'server stamps the terms time (no backdating)');
update public.onboarding set intake = '{"goal":"cut"}', terms_accepted_at = '2000-01-01';
select pg_temp.ok((select intake->>'goal' = 'cut' and terms_accepted_at > now() - interval '1 minute' from public.onboarding), 'trainee updates own onboarding, time kept');
do $$ begin begin insert into public.onboarding (user_id, terms_version) values ('00000000-0000-0000-0000-0000000000e1', 'v1'); raise exception 'FAIL: wrote for another'; exception when insufficient_privilege then raise notice 'ok: cannot write someone else''s onboarding'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from public.onboarding) = 1, 'coach reads own trainee''s onboarding');
do $$ begin perform 1; update public.onboarding set intake = '{}'; end $$;
select pg_temp.ok((select intake->>'goal' from public.onboarding) = 'cut', 'coach cannot change it');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from public.onboarding) = 0, 'coach without 2FA sees nothing');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.onboarding) = 0, 'another coach sees nothing');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.ok((select count(*) from public.onboarding) = 0, 'another trainee sees nothing');
reset role;
set role anon;
do $$ begin begin perform count(*) from public.onboarding; raise exception 'FAIL: anon read'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot read'; end; end $$;
reset role;
\echo ALL ONBOARDING CHECKS PASSED
