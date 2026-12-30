-- Full-sync record types (after delete_test.sql).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
insert into public.trainee_records (trainee_id, tbl, id, data) values (auth.uid(), 'tasks', 't1', '{}'), (auth.uid(), 'profile', 'app', '{"goals":{}}'), (auth.uid(), 'supplements', 's1', '{}');
select pg_temp.ok((select count(*) from public.trainee_records where tbl in ('tasks','profile','supplements')) = 3, 'new record types accepted');
do $$ begin begin insert into public.trainee_records (trainee_id, tbl, id, data) values (auth.uid(), 'photos', 'p1', '{}'); raise exception 'FAIL: photos'; exception when check_violation then raise notice 'ok: photos are still not accepted'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.trainee_records where tbl = 'profile') = 0, 'another coach still sees nothing');
reset role;
\echo ALL SYNC CHECKS PASSED
