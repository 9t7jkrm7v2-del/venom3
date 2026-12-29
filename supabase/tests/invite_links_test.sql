-- Invite link checks (after rls_test.sql). Any failed check raises an exception.
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
create temp table tok (name text primary key, token text);
grant all on tok to authenticated, anon;

-- trainee and coach without MFA cannot create links
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin begin perform public.create_invite_link('x', 72, 'whatsapp'); raise exception 'FAIL: trainee made link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: trainee cannot create link'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
do $$ begin begin perform public.create_invite_link('x', 72, 'whatsapp'); raise exception 'FAIL: no-MFA link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: coach without MFA cannot create link'; end; end $$;
reset role;

-- coach with MFA creates links; token is 32 hex, stored only as hash, expiry clamped to 7 days
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into tok select 'new', public.create_invite_link('Dana', 72, 'whatsapp')->>'token';
insert into tok select 'old', public.create_invite_link('Old', 1, 'email')->>'token';
insert into tok select 'long', public.create_invite_link('Long', 9999, 'whatsapp')->>'token';
insert into tok select 'existing', public.create_invite_link('Existing', 24, 'whatsapp')->>'token';
select pg_temp.ok((select bool_and(token ~ '^[0-9a-f]{32}$') from tok), 'token is 128-bit hex');
do $$ begin begin perform token_hash from public.invites; raise exception 'FAIL: coach reads token hash'; exception when insufficient_privilege then raise notice 'ok: token hash not readable by clients'; end; end $$;
select pg_temp.ok((select count(*) from public.invites where label in ('Dana','Old','Long','Existing')) = 4, 'coach sees own link invites');
do $$ begin begin insert into public.invites (coach_id, token_hash) values (auth.uid(), 'x'); raise exception 'FAIL: planted hash'; exception when insufficient_privilege then raise notice 'ok: client cannot plant a token hash'; end; end $$;
reset role;
select pg_temp.ok((select expires_at < now() + interval '7 days 1 minute' from public.invites where label = 'Long'), 'expiry capped at 7 days');
select pg_temp.ok((select token_hash <> (select token from tok where name='new') from public.invites where label = 'Dana'), 'plain token not stored');
update public.invites set expires_at = now() - interval '1 minute' where label = 'Old';

-- anon can check a link, but learns nothing from a wrong one
set role anon;
select pg_temp.ok((public.check_invite_link((select token from tok where name='new'))->>'valid')::boolean, 'anon: valid link recognised');
select pg_temp.ok(public.check_invite_link((select token from tok where name='new'))->>'coach' is not null, 'anon: shows coach name');
select pg_temp.ok(not (public.check_invite_link(repeat('0', 32))->>'valid')::boolean, 'anon: random token invalid');
select pg_temp.ok(not (public.check_invite_link((select token from tok where name='old'))->>'valid')::boolean, 'anon: expired link invalid');
do $$ begin begin perform public.create_invite_link('x', 1, 'whatsapp'); raise exception 'FAIL: anon create'; exception when insufficient_privilege then raise notice 'ok: anon cannot create links'; end; end $$;
do $$ begin begin perform public.link_with_token('00000000-0000-0000-0000-0000000000b2', 'x'); raise exception 'FAIL: anon link_with_token'; exception when insufficient_privilege then raise notice 'ok: internal link step not callable'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin begin perform public.link_with_token(auth.uid(), 'x'); raise exception 'FAIL: user link_with_token'; exception when insufficient_privilege then raise notice 'ok: internal link step not callable by users'; end; end $$;
reset role;

-- sign-up from a link → trainee linked to the coach automatically
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d1', 'dana@test', jsonb_build_object('display_name', 'Dana', 'invite_token', (select token from tok where name='new')));
select pg_temp.ok((select role = 'trainee' and coach_id = '00000000-0000-0000-0000-00000000000c' from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'sign-up via link: trainee linked to coach');
-- same link again → account created but not linked
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d2', 'reuse@test', jsonb_build_object('invite_token', (select token from tok where name='new')));
select pg_temp.ok((select coach_id is null from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), 'link is single-use (second sign-up not linked)');
-- expired link, garbage token → not linked, sign-up still works
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d3', 'late@test', jsonb_build_object('invite_token', (select token from tok where name='old')));
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d4', 'junk@test', jsonb_build_object('invite_token', 'not-a-token'));
select pg_temp.ok((select count(*) from public.profiles where id in ('00000000-0000-0000-0000-0000000000d3','00000000-0000-0000-0000-0000000000d4') and coach_id is null) = 2, 'expired / junk token: account unlinked');

-- linked trainee sees only own data; coach sees the new trainee
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into public.trainee_records (trainee_id, tbl, id, data) values (auth.uid(), 'weights', 'dw', '{"kg":60}');
select pg_temp.ok((select count(*) from public.trainee_records) = 1, 'new trainee sees only own records');
select pg_temp.ok((select count(*) from public.profiles) = 2, 'new trainee sees only self + coach');
do $$ begin begin update public.profiles set role = 'coach' where id = auth.uid(); raise exception 'FAIL: promoted'; exception when insufficient_privilege then raise notice 'ok: linked trainee cannot self-promote'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from public.trainee_records where trainee_id = '00000000-0000-0000-0000-0000000000d1') = 1, 'coach sees new trainee records');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.trainee_records where trainee_id = '00000000-0000-0000-0000-0000000000d1') = 0, 'other coach does not');
reset role;

-- existing account redeems a link while signed in; a coach cannot
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
do $$ begin begin perform public.redeem_invite_link((select token from tok where name='existing')); raise exception 'FAIL: coach redeemed link'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: coach cannot join as trainee'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
select pg_temp.ok(public.redeem_invite_link((select token from tok where name='existing')) = '00000000-0000-0000-0000-00000000000c', 'signed-in trainee redeems link');
do $$ begin begin perform public.redeem_invite_link((select token from tok where name='existing')); raise exception 'FAIL: link reuse'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: redeemed link cannot be reused'; end; end $$;
reset role;

-- invite codes still work, but a link's internal code can't be redeemed as a code
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.invites (code, coach_id) values ('C0DE77', auth.uid());
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d4');
do $$ begin begin perform public.redeem_invite((select code from public.invites where label = 'Long')); raise exception 'FAIL: link code redeemed'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: link invite not usable as a code'; end; end $$;
select pg_temp.ok(public.redeem_invite('c0de77') = '00000000-0000-0000-0000-00000000000c', 'invite codes still work');
reset role;
\echo ALL INVITE LINK CHECKS PASSED
