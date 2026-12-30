-- Coach dashboard checks (after sync_test.sql). Trainee e1 belongs to coach c; c2 is another coach.
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
-- coach writes a private note and a status, and replies to a check-in
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.coach_clients (trainee_id, status, note) values ('00000000-0000-0000-0000-0000000000e1', 'paused', 'private: knee');
select pg_temp.ok((select note from public.coach_clients where trainee_id = '00000000-0000-0000-0000-0000000000e1') = 'private: knee', 'coach saves a private note and status');
update public.coach_clients set status = 'active' where trainee_id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.ok((select status from public.coach_clients) = 'active', 'coach changes status');
do $$ begin begin update public.coach_clients set status = 'gone'; raise exception 'FAIL: bad status'; exception when check_violation then raise notice 'ok: only active/paused/ended allowed'; end; end $$;
insert into public.checkin_replies (trainee_id, checkin_id, body) values ('00000000-0000-0000-0000-0000000000e1', 'ck1', 'Great week');
select pg_temp.ok((select count(*) from public.checkin_replies) = 1, 'coach replies to a check-in');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from public.coach_clients) = 0 and (select count(*) from public.checkin_replies) = 0, 'coach without 2FA sees no notes or replies');
reset role;
-- the trainee: never sees notes; sees the reply; can only mark it read
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.ok((select count(*) from public.coach_clients) = 0, 'trainee cannot see private notes or status');
do $$ begin begin insert into public.coach_clients (coach_id, trainee_id, note) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000e1', 'x'); raise exception 'FAIL: trainee note'; exception when insufficient_privilege then raise notice 'ok: trainee cannot write notes'; end; end $$;
select pg_temp.ok((select body from public.checkin_replies where checkin_id = 'ck1') = 'Great week', 'trainee reads the reply');
update public.checkin_replies set body = 'hacked';
select pg_temp.ok((select body from public.checkin_replies where checkin_id = 'ck1') = 'Great week', 'trainee cannot change the reply');
do $$ begin begin insert into public.checkin_replies (trainee_id, checkin_id, coach_id, body) values ('00000000-0000-0000-0000-0000000000e1', 'ck2', '00000000-0000-0000-0000-00000000000c', 'fake'); raise exception 'FAIL: trainee reply'; exception when insufficient_privilege then raise notice 'ok: trainee cannot write replies'; end; end $$;
select pg_temp.ok(public.mark_replies_read() = 1, 'trainee marks the reply read');
select pg_temp.ok((select read_at is not null from public.checkin_replies where checkin_id = 'ck1'), 'read time saved');
reset role;
-- editing the reply makes it new again
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update public.checkin_replies set body = 'Great week, add 100 kcal' where checkin_id = 'ck1';
select pg_temp.ok((select read_at is null from public.checkin_replies where checkin_id = 'ck1'), 'edited reply shows as new');
reset role;
-- another coach sees and writes nothing
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.coach_clients) = 0 and (select count(*) from public.checkin_replies) = 0, 'another coach sees nothing');
do $$ begin begin insert into public.checkin_replies (trainee_id, checkin_id, body) values ('00000000-0000-0000-0000-0000000000e1', 'ck3', 'x'); raise exception 'FAIL: other coach'; exception when insufficient_privilege then raise notice 'ok: another coach cannot reply'; end; end $$;
select pg_temp.ok(public.mark_replies_read() = 0, 'mark-read touches only your own replies');
reset role;
set role anon;
do $$ begin begin perform count(*) from public.checkin_replies; raise exception 'FAIL: anon'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot read'; end; end $$;
reset role;
-- deleting the trainee removes notes and replies
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.ok((select count(*) from public.coach_clients) = 0 and (select count(*) from public.checkin_replies) = 0, 'deleting the account removes notes and replies');
\echo ALL DASHBOARD CHECKS PASSED
