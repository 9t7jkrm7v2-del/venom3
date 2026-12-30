-- Minimal stand-in for Supabase's auth schema so the migration and RLS can be tested on plain Postgres.
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('request.jwt.claim.aal', true), ''), 'aal1')) $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
-- like Supabase: pgcrypto lives in the "extensions" schema
create schema extensions; create extension pgcrypto schema extensions;
grant usage on schema extensions to anon, authenticated;
alter database t set search_path = public, extensions;
-- minimal stand-in for Supabase Storage (bucket + objects + foldername) for the photo rules
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid default auth.uid());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to anon, authenticated; grant select, insert, update, delete on storage.objects to authenticated;
