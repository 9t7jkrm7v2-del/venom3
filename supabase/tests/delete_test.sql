-- Account deletion checks (last).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
insert into public.trainee_records (trainee_id, tbl, id, data) values ('00000000-0000-0000-0000-0000000000f3', 'weights', 'del1', '{}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin begin perform public.delete_my_account(); raise exception 'FAIL: coach deleted'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: a coach account cannot delete itself from the app'; end; end $$;
reset role;
set role anon;
do $$ begin begin perform public.delete_my_account(); raise exception 'FAIL: anon'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot call it'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f3');
select public.delete_my_account();
reset role;
select pg_temp.ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f3'), 'trainee account deleted');
select pg_temp.ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000f3'), 'profile deleted');
select pg_temp.ok(not exists (select 1 from public.trainee_records where trainee_id = '00000000-0000-0000-0000-0000000000f3'), 'all synced records deleted');
select pg_temp.ok(not exists (select 1 from public.onboarding where user_id = '00000000-0000-0000-0000-0000000000f3'), 'onboarding deleted');
select pg_temp.ok(exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000c' and role = 'coach'), 'coach account untouched');
select pg_temp.ok(exists (select 1 from public.trainee_records where trainee_id = '00000000-0000-0000-0000-0000000000e1'), 'other trainees'' data untouched');
\echo ALL DELETE CHECKS PASSED
