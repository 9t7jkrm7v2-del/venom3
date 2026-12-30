#!/usr/bin/env bash
# Spins up a throwaway local Postgres 16, applies the migration on a Supabase-like stub, runs the RLS checks.
set -euo pipefail
BIN=/usr/lib/postgresql/16/bin
HERE=$(cd "$(dirname "$0")" && pwd)
D=$(mktemp -d)
chmod 777 "$D"
RUN() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
RUN "$BIN/initdb -D $D/data -U postgres" >/dev/null
RUN "$BIN/pg_ctl -D $D/data -o '-k $D -p 55432 -c listen_addresses=' -l $D/log start -w" >/dev/null
trap 'RUN "$BIN/pg_ctl -D $D/data stop -m immediate" >/dev/null 2>&1; rm -rf "$D"' EXIT
P="psql -h $D -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c 'create database t'
$P -d t -f "$HERE/stub_supabase.sql"
for m in "$HERE"/../migrations/*.sql; do $P -d t -f "$m"; done
for f in rls_test invite_links_test role_guard_test access_test library_test; do $P -d t -f "$HERE/$f.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"; done
# sign-up runs as its own login role, like Supabase's auth server
$P -d t -c "create role gotrue login; grant usage on schema auth, public, extensions to gotrue; grant insert on auth.users to gotrue;
  insert into invites (code, coach_id) values ('ABCDE12345', '00000000-0000-0000-0000-00000000000c'), ('DDDDD11111', '00000000-0000-0000-0000-00000000000c');
  insert into invites (code, coach_id, expires_at) values ('EEEEE00000', '00000000-0000-0000-0000-00000000000c', now() - interval '1 day');"
psql -h $D -p 55432 -U gotrue -v ON_ERROR_STOP=1 -q -d t -f "$HERE/signup_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/onboarding_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/delete_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/sync_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/dashboard_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/messages_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/push_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
$P -d t -f "$HERE/photos_test.sql" 2>&1 | grep -E "ok:|FAIL|PASSED|ERROR|error"
