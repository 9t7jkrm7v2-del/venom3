-- Push settings checks (after messages_test.sql).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/abc', 'k', 'a');
select pg_temp.ok((select count(*) from public.push_subscriptions) = 1 and (select (prefs->>'messages')::boolean from public.push_subscriptions), 'user turns on notifications (all kinds on by default)');
update public.push_subscriptions set prefs = '{"messages": true, "replies": false}';
select pg_temp.ok((select (prefs->>'replies')::boolean = false from public.push_subscriptions), 'user changes what to receive');
do $$ begin begin insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://evil/', 'k', 'a'); raise exception 'FAIL: http'; exception when check_violation then raise notice 'ok: only https push addresses'; end; end $$;
do $$ begin begin insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-00000000000c', 'https://push.example/x', 'k', 'a'); raise exception 'FAIL: other'; exception when insufficient_privilege then raise notice 'ok: cannot register a phone for someone else'; end; end $$;
do $$ begin begin perform count(*) from public.push_sent; raise exception 'FAIL: push_sent'; exception when insufficient_privilege then raise notice 'ok: the sent log is closed to the app'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from public.push_subscriptions) = 0, 'the coach does not see a trainee''s phones');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
delete from public.push_subscriptions;
select pg_temp.ok((select count(*) from public.push_subscriptions) = 0, 'user turns notifications off');
reset role;
set role anon;
do $$ begin begin perform count(*) from public.push_subscriptions; raise exception 'FAIL: anon'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot read'; end; end $$;
reset role;
\echo ALL PUSH CHECKS PASSED
