-- Messages checks (after dashboard_test.sql). m1 is coach c's trainee, m2 has no coach, c2 is another coach.
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'm1@test'), ('00000000-0000-0000-0000-0000000000f2', 'm2@test');
update public.profiles set coach_id = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-0000000000f1';
-- trainee writes to the coach
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
insert into public.messages (trainee_id, body, created_at) values (auth.uid(), 'Hi coach', now() - interval '3 days');
select pg_temp.ok((select count(*) from public.messages) = 1, 'trainee sends a message');
select pg_temp.ok((select created_at > now() - interval '1 minute' from public.messages), 'server sets the time (no back-dating)');
do $$ begin begin insert into public.messages (trainee_id, body) values ('00000000-0000-0000-0000-0000000000f2', 'x'); raise exception 'FAIL: other conv'; exception when insufficient_privilege then raise notice 'ok: trainee cannot write in another conversation'; end; end $$;
do $$ begin begin insert into public.messages (trainee_id, sender_id, body) values (auth.uid(), '00000000-0000-0000-0000-00000000000c', 'fake'); raise exception 'FAIL: spoof'; exception when insufficient_privilege then raise notice 'ok: cannot send as the coach'; end; end $$;
do $$ begin begin insert into public.messages (trainee_id, body) values (auth.uid(), '   '); raise exception 'FAIL: empty'; exception when check_violation then raise notice 'ok: empty message refused'; end; end $$;
do $$ begin begin update public.messages set body = 'edited'; raise exception 'FAIL: edit'; exception when insufficient_privilege then raise notice 'ok: messages cannot be edited'; end; end $$;
do $$ begin begin delete from public.messages; raise exception 'FAIL: delete'; exception when insufficient_privilege then raise notice 'ok: messages cannot be deleted from the app'; end; end $$;
reset role;
-- the coach reads and answers
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from public.messages where trainee_id = '00000000-0000-0000-0000-0000000000f1') = 1, 'coach reads the trainee''s message');
insert into public.messages (trainee_id, body) values ('00000000-0000-0000-0000-0000000000f1', 'Hi! Keep going');
select pg_temp.ok(public.mark_messages_read('00000000-0000-0000-0000-0000000000f1') = 1, 'coach marks the trainee''s message read (not his own)');
do $$ begin begin insert into public.messages (trainee_id, body) values ('00000000-0000-0000-0000-0000000000f2', 'x'); raise exception 'FAIL: not my trainee'; exception when insufficient_privilege then raise notice 'ok: coach cannot write to someone who is not his trainee'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from public.messages) = 0, 'coach without 2FA sees no messages');
reset role;
-- another coach / unlinked user / anonymous
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.messages) = 0, 'another coach sees nothing');
select pg_temp.ok(public.mark_messages_read('00000000-0000-0000-0000-0000000000f1') = 0, 'another coach cannot mark them read');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
select pg_temp.ok((select count(*) from public.messages) = 0, 'other trainee sees nothing');
do $$ begin begin insert into public.messages (trainee_id, body) values (auth.uid(), 'hello?'); raise exception 'FAIL: no coach'; exception when insufficient_privilege then raise notice 'ok: a user with no coach cannot send'; end; end $$;
reset role;
set role anon;
do $$ begin begin perform count(*) from public.messages; raise exception 'FAIL: anon'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot read'; end; end $$;
reset role;
-- the trainee reads the answer; a locked trainee can read but not send
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.ok(public.mark_messages_read(auth.uid()) = 1, 'trainee marks the coach''s answer read');
reset role;
update public.profiles set access_until = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.ok((select count(*) from public.messages) = 2, 'locked trainee still reads the conversation');
do $$ begin begin insert into public.messages (trainee_id, body) values (auth.uid(), 'x'); raise exception 'FAIL: locked'; exception when insufficient_privilege then raise notice 'ok: locked trainee cannot send'; end; end $$;
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.ok((select count(*) from public.messages) = 0, 'deleting the account removes the conversation');
\echo ALL MESSAGES CHECKS PASSED
