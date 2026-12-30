-- Coach library checks (after access_test.sql).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.coach_library (kind, id, data) values ('programs', 'tpl1', '{"name":"plan"}');
select pg_temp.ok((select count(*) from public.coach_library) = 1, 'coach saves and reads own library');
update public.coach_library set data = '{"name":"plan 2"}' where id = 'tpl1';
select pg_temp.ok((select data->>'name' from public.coach_library where id = 'tpl1') = 'plan 2', 'coach edits own library');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from public.coach_library) = 0, 'coach without 2FA sees nothing');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.coach_library) = 0, 'another coach sees nothing');
do $$ begin begin insert into public.coach_library (coach_id, kind, id, data) values ('00000000-0000-0000-0000-00000000000c', 'programs', 'x', '{}'); raise exception 'FAIL: write to other'; exception when insufficient_privilege then raise notice 'ok: another coach cannot write'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.ok((select count(*) from public.coach_library) = 0, 'trainee sees nothing');
do $$ begin begin insert into public.coach_library (kind, id, data) values ('programs', 'y', '{}'); raise exception 'FAIL: trainee write'; exception when insufficient_privilege then raise notice 'ok: trainee cannot write'; end; end $$;
reset role;
set role anon;
do $$ begin begin perform count(*) from public.coach_library; raise exception 'FAIL: anon read'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot read'; end; end $$;
reset role;
\echo ALL LIBRARY CHECKS PASSED
