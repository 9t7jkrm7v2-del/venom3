-- RLS checks. Run as superuser after stub + migration. Any failed check raises an exception.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000c', 'coach@test'),
 ('00000000-0000-0000-0000-0000000000a1', 'a@test'),
 ('00000000-0000-0000-0000-0000000000b2', 'b@test'),
 ('00000000-0000-0000-0000-0000000000c2', 'coach2@test');
update public.profiles set role = 'coach' where id in ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c2');

create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;

-- trainee cannot make themselves coach or set coach_id
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin begin update public.profiles set role = 'coach' where id = auth.uid(); raise exception 'FAIL: role self-promotion allowed'; exception when insufficient_privilege then raise notice 'ok: cannot self-promote'; end; end $$;
do $$ begin begin update public.profiles set coach_id = '00000000-0000-0000-0000-00000000000c' where id = auth.uid(); raise exception 'FAIL: coach_id self-set'; exception when insufficient_privilege then raise notice 'ok: cannot set coach_id'; end; end $$;
-- trainee cannot create invites
do $$ begin begin insert into public.invites (coach_id) values (auth.uid()); raise exception 'FAIL: trainee invite'; exception when insufficient_privilege then raise notice 'ok: trainee cannot invite'; end; end $$;
reset role;

-- coach creates invite, coach cannot write content for unlinked trainee
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.invites (code, coach_id) values ('ABC123', auth.uid());
do $$ begin begin insert into public.coach_content (trainee_id, kind, id, coach_id, data) values ('00000000-0000-0000-0000-0000000000a1', 'programs', 'p1', auth.uid(), '{}'); raise exception 'FAIL: content for unlinked'; exception when insufficient_privilege then raise notice 'ok: no content before link'; end; end $$;
reset role;

-- expired code and own code are rejected
insert into public.invites (code, coach_id, expires_at) values ('OLD000', '00000000-0000-0000-0000-00000000000c', now() - interval '1 day');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin begin perform public.redeem_invite('OLD000'); raise exception 'FAIL: expired accepted'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: expired code rejected'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin begin perform public.redeem_invite('ABC123'); raise exception 'FAIL: coach redeemed own'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: coach cannot redeem own code'; end; end $$;
reset role;

-- trainee A redeems
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.redeem_invite('abc123');
do $$ begin begin perform public.redeem_invite('ABC123'); raise exception 'FAIL: reuse'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: code single-use'; end; end $$;
insert into public.trainee_records (trainee_id, tbl, id, data) values (auth.uid(), 'weights', 'w1', '{"kg":85}');
do $$ begin begin insert into public.trainee_records (trainee_id, tbl, id, data) values ('00000000-0000-0000-0000-0000000000b2', 'weights', 'x', '{}'); raise exception 'FAIL: write for other'; exception when insufficient_privilege then raise notice 'ok: cannot write others records'; end; end $$;
reset role;

-- trainee B logs too
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
insert into public.trainee_records (trainee_id, tbl, id, data) values (auth.uid(), 'weights', 'wb', '{"kg":70}');
select pg_temp.ok((select count(*) from public.trainee_records) = 1, 'B sees only own records');
select pg_temp.ok((select count(*) from public.profiles) = 1, 'B sees only own profile');
reset role;

-- coach writes plan for A, sees A only
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.coach_content (trainee_id, kind, id, coach_id, data) values ('00000000-0000-0000-0000-0000000000a1', 'programs', 'p1', auth.uid(), '{"name":"Push"}');
select pg_temp.ok((select count(*) from public.trainee_records) = 1, 'coach sees linked trainee records only');
select pg_temp.ok((select count(*) from public.profiles) = 2, 'coach sees self + linked trainee');
do $$ begin begin insert into public.trainee_records (trainee_id, tbl, id, data) values ('00000000-0000-0000-0000-0000000000a1', 'weights', 'fake', '{}'); raise exception 'FAIL: coach forged log'; exception when insufficient_privilege then raise notice 'ok: coach cannot write trainee logs'; end; end $$;
reset role;

-- trainee A reads plan, cannot edit it
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok((select count(*) from public.coach_content) = 1, 'trainee reads own plan');
update public.coach_content set data = '{"name":"hacked"}';
delete from public.coach_content;
select pg_temp.ok((select count(*) from public.profiles) = 2, 'trainee sees self + own coach');
select pg_temp.ok((select count(*) from public.invites) = 0, 'trainee cannot list invites');
reset role;
select pg_temp.ok((select count(*) from public.coach_content) = 1, 'trainee delete silently blocked');
select pg_temp.ok((select data->>'name' from public.coach_content where id = 'p1') = 'Push', 'trainee update silently blocked');

-- other coach sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from public.coach_content) = 0 and (select count(*) from public.trainee_records) = 0, 'other coach sees nothing');
reset role;

-- anon sees nothing
set role anon;
do $$ begin begin perform count(*) from public.trainee_records; raise exception 'FAIL: anon read'; exception when insufficient_privilege then raise notice 'ok: anon blocked'; end; end $$;
reset role;

-- coach signed in with password only (no MFA) sees nothing and cannot invite
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from public.trainee_records) = 0 and (select count(*) from public.coach_content) = 0, 'coach without MFA sees nothing');
do $$ begin begin insert into public.invites (coach_id) values (auth.uid()); raise exception 'FAIL: invite without MFA'; exception when insufficient_privilege then raise notice 'ok: no invites without MFA'; end; end $$;
reset role;

-- unlink: coach loses access
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.unlink_trainee('00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok((select count(*) from public.trainee_records) = 0, 'after unlink coach sees nothing');
reset role;
\echo ALL RLS CHECKS PASSED
