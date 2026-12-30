-- VENOM 3.0 — messages between a coach and a trainee.
-- Adds one new empty table and one function. Changes no existing table, data or permission, and deletes nothing.
-- Each conversation belongs to one trainee (trainee_id). Only that trainee and their coach can read or write in it.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_conv on public.messages (trainee_id, created_at);
alter table public.messages enable row level security;
revoke all on public.messages from anon;
-- read and send only; nobody can edit or delete a message from the app
grant select, insert on public.messages to authenticated;

create policy "read own conversation" on public.messages for select to authenticated
  using (trainee_id = auth.uid() or public.is_coach_of(trainee_id));
-- a trainee writes only in their own conversation, only when linked to a coach and the paid period is open;
-- the coach writes only to their own trainees (with two-step sign-in)
create policy "send in own conversation" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and read_at is null and (
    (trainee_id = auth.uid() and public.my_coach_id() is not null and public.access_ok(auth.uid()))
    or public.is_coach_of(trainee_id)));

-- the server sets the time; the sender cannot back-date a message
create or replace function public.stamp_message() returns trigger
language plpgsql set search_path = public as $$
begin new.created_at := now(); new.read_at := null; return new; end $$;
revoke execute on function public.stamp_message() from public, anon, authenticated;
create trigger stamp_message before insert on public.messages for each row execute function public.stamp_message();

-- mark the other side's messages in one conversation as read; touches nothing else
create or replace function public.mark_messages_read(p_trainee uuid) returns int
language sql security definer set search_path = public as $$
  with u as (update messages set read_at = now()
             where trainee_id = p_trainee and sender_id <> auth.uid() and read_at is null
               and (p_trainee = auth.uid() or public.is_coach_of(p_trainee))
             returning 1)
  select count(*)::int from u
$$;
revoke execute on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;
