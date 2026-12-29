-- Role guard checks (after invite_links_test.sql).
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;

-- even if a role-update permission were ever granted by mistake, the trigger still blocks it
grant update (role, coach_id) on public.profiles to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$ begin begin update public.profiles set role = 'coach' where id = auth.uid(); raise exception 'FAIL: self-promote'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: trigger blocks self-promotion'; end; end $$;
do $$ begin begin update public.profiles set coach_id = null where id = auth.uid(); raise exception 'FAIL: self-unlink via update'; exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: trigger blocks coach_id edits'; end; end $$;
update public.profiles set display_name = 'Dana R' where id = auth.uid();
select pg_temp.ok((select display_name from public.profiles where id = auth.uid()) = 'Dana R', 'display name still editable');
reset role;
revoke update (role, coach_id) on public.profiles from authenticated;

-- invite functions still link (run as owner); unlink still works
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.unlink_trainee(auth.uid());
select pg_temp.ok((select coach_id is null from public.profiles where id = auth.uid()), 'trainee can still leave a coach');
reset role;

-- admin (SQL editor) can promote; a coach cannot keep a coach
do $$ begin begin update public.profiles set role = 'coach' where id = '00000000-0000-0000-0000-0000000000d3'; raise exception 'FAIL: linked trainee promoted with coach'; exception when check_violation then raise notice 'ok: coach cannot have a coach'; end; end $$;
update public.profiles set role = 'coach' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.ok((select role = 'coach' from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'admin can grant coach');
\echo ALL ROLE GUARD CHECKS PASSED
