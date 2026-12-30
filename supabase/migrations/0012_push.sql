-- VENOM 3.0 — push notifications when the app is closed.
-- Adds two new empty tables. Changes no existing table, data or permission, and deletes nothing.

-- 1) Each phone that turned notifications on: its push address and what it wants to receive.
--    Only the owner reads or changes their own rows. The sending function on the server reads them with its own key.
create table if not exists public.push_subscriptions (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%' and char_length(endpoint) < 1000),
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  prefs jsonb not null default '{"messages": true, "replies": true, "checkins": true}',
  shabbat jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
create policy "own push settings: read" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "own push settings: add" on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
create policy "own push settings: change" on public.push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own push settings: remove" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
create trigger touch_push before insert or update on public.push_subscriptions for each row execute function public.touch();

-- 2) Which events were already notified, so the same message never sends twice.
--    No access from the app at all (no policies); only the sending function uses it.
create table if not exists public.push_sent (
  key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;
