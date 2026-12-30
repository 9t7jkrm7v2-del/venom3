-- Progress photo rules (after push_test.sql). p1 is coach c's trainee, p2 another trainee of c, c2 another coach.
\set ON_ERROR_STOP on
create function pg_temp.as_user(u text, aal text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claim.aal', aal, false); execute 'set role authenticated'; end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a7', 'p1@test'), ('00000000-0000-0000-0000-0000000000a8', 'p2@test');
update public.profiles set coach_id = '00000000-0000-0000-0000-00000000000c' where id in ('00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a8');
select pg_temp.ok((select not public from storage.buckets where id = 'progress-photos'), 'the photo folder is private (no public links)');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
insert into storage.objects (bucket_id, name) values ('progress-photos', '00000000-0000-0000-0000-0000000000a7/2026-12-30_front_x1.jpg');
select pg_temp.ok((select count(*) from storage.objects) = 1, 'trainee uploads to own folder');
do $$ begin begin insert into storage.objects (bucket_id, name) values ('progress-photos', '00000000-0000-0000-0000-0000000000a8/x.jpg'); raise exception 'FAIL: other folder'; exception when insufficient_privilege then raise notice 'ok: cannot upload into another trainee''s folder'; end; end $$;
do $$ begin begin insert into storage.objects (bucket_id, name) values ('progress-photos', 'loose.jpg'); raise exception 'FAIL: root'; exception when insufficient_privilege then raise notice 'ok: cannot upload outside a personal folder'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
insert into storage.objects (bucket_id, name) values ('progress-photos', '00000000-0000-0000-0000-0000000000a8/2026-12-30_back_y1.jpg');
select pg_temp.ok((select count(*) from storage.objects) = 1, 'another trainee sees only their own photo');
delete from storage.objects where name like '00000000-0000-0000-0000-0000000000a7/%';
reset role;
select pg_temp.ok((select count(*) from storage.objects) = 2, 'another trainee cannot delete my photos');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'progress-photos') = 2, 'my coach sees both of his trainees'' photos');
do $$ begin begin insert into storage.objects (bucket_id, name) values ('progress-photos', '00000000-0000-0000-0000-0000000000a7/fake.jpg'); raise exception 'FAIL: coach upload'; exception when insufficient_privilege then raise notice 'ok: the coach cannot add photos'; end; end $$;
delete from storage.objects;
reset role;
select pg_temp.ok((select count(*) from storage.objects) = 2, 'the coach cannot delete photos');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'aal1');
select pg_temp.ok((select count(*) from storage.objects) = 0, 'coach without 2FA sees no photos');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.ok((select count(*) from storage.objects) = 0, 'another coach sees nothing');
reset role;
set role anon;
do $$ begin begin perform count(*) from storage.objects; raise exception 'FAIL: anon'; exception when insufficient_privilege then raise notice 'ok: anonymous cannot see photos'; end; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
delete from storage.objects where name like '00000000-0000-0000-0000-0000000000a7/%';
reset role;
select pg_temp.ok((select count(*) from storage.objects) = 1, 'trainee withdraws consent: own photos deleted');
\echo ALL PHOTO CHECKS PASSED
