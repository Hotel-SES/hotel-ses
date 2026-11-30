-- =====================================================================
-- MIGRATION: notifications
--
--   notifications        one line per person and event ("a request was given to
--                        you", "your hours changed"…), read or not
--   push_subscriptions   the devices on which a person asked to be alerted
--
-- A person reads their own notifications and can only mark them read. Nobody writes
-- a notification from the browser: the server does, with the secret key, after the
-- action that causes it. A person manages their own devices.
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  staff_id bigint not null references public.staff (id) on delete cascade,
  kind text not null,          -- 'request.assigned', 'request.resolved', 'hours.changed'…
  title text not null,
  body text,
  link text,                   -- page to open, inside the app ("/requests/291")
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (link is null or link like '/%')
);
create index if not exists idx_notifications_mine on public.notifications (staff_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications (staff_id) where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists notifications_read on public.notifications;
drop policy if exists notifications_mark_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (staff_id = public.app_staff_id());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id());
-- only the read mark can change, and nothing is inserted or deleted from the browser
revoke insert, update, delete on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  staff_id bigint not null default public.app_staff_id() references public.staff (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_staff on public.push_subscriptions (staff_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id());
revoke all on public.push_subscriptions from anon;

-- Live delivery: each person receives their own lines only (the rule above).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
