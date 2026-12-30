-- VENOM 3.0 — coach dashboard: client status, private notes, replies to check-ins.
-- Adds two new empty tables and one function. Changes no existing table, data or permission, and deletes nothing.

-- 1) Coach's private card per trainee: coaching status + private notes.
--    Only the coach (signed in with two-step verification) can read or write it. The trainee has no access at all.
create table if not exists public.coach_clients (
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  note text not null default '' check (char_length(note) <= 20000),
  updated_at timestamptz not null default now(),
  primary key (coach_id, trainee_id)
);
alter table public.coach_clients enable row level security;
revoke all on public.coach_clients from anon;
grant select, insert, update on public.coach_clients to authenticated;
create policy "coach reads own client cards" on public.coach_clients for select to authenticated
  using (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create policy "coach adds own client cards" on public.coach_clients for insert to authenticated
  with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create policy "coach updates own client cards" on public.coach_clients for update to authenticated
  using (coach_id = auth.uid() and public.is_coach_of(trainee_id)) with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create trigger touch_ccl before insert or update on public.coach_clients for each row execute function public.touch();

-- 2) Coach's reply to a check-in. One reply per check-in, which the coach can edit.
--    The trainee reads replies to their own check-ins and can only mark them as read (through the function below).
create table if not exists public.checkin_replies (
  trainee_id uuid not null references public.profiles(id) on delete cascade,
  checkin_id text not null,
  coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  read_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (trainee_id, checkin_id)
);
alter table public.checkin_replies enable row level security;
revoke all on public.checkin_replies from anon;
grant select, insert, update on public.checkin_replies to authenticated;
create policy "trainee reads own replies, coach reads own trainees'" on public.checkin_replies for select to authenticated
  using (trainee_id = auth.uid() or (coach_id = auth.uid() and public.is_coach_of(trainee_id)));
create policy "coach replies to own trainees" on public.checkin_replies for insert to authenticated
  with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));
create policy "coach edits own replies" on public.checkin_replies for update to authenticated
  using (coach_id = auth.uid() and public.is_coach_of(trainee_id)) with check (coach_id = auth.uid() and public.is_coach_of(trainee_id));

-- an edited reply counts as new again for the trainee
create or replace function public.reply_changed() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.body is distinct from old.body then new.read_at := null; end if;
  if tg_op = 'INSERT' then new.read_at := null; end if;
  return new;
end $$;
revoke execute on function public.reply_changed() from public, anon, authenticated;
create trigger reply_changed before insert or update on public.checkin_replies for each row execute function public.reply_changed();

-- the trainee marks their replies as read; touches nothing else
create or replace function public.mark_replies_read() returns int
language sql security definer set search_path = public as $$
  with u as (update checkin_replies set read_at = now() where trainee_id = auth.uid() and read_at is null returning 1)
  select count(*)::int from u
$$;
revoke execute on function public.mark_replies_read() from public, anon;
grant execute on function public.mark_replies_read() to authenticated;
