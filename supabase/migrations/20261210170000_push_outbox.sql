-- Phone alerts for what the database sends on its own (reminders, event rappels, the ring
-- of a planned meeting), so they reach a device whose app is closed:
--   * those alerts are queued in push_outbox;
--   * the queue wakes the app (pg_net → POST /api/push/dispatch), which claims the rows
--     and sends them with the app's own sender (lib/server/notify.ts);
--   * a row not marked sent within 2 minutes can be claimed again; after 10 minutes it is dropped.

create extension if not exists pg_net;

-- The app's address, for the wake-up call (vault: the one place for settings of this kind).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'app_url') then
    perform vault.create_secret('https://hotel-ses.vercel.app', 'app_url', 'Address of the deployed app, for /api/push/dispatch');
  end if;
end $$;

create table if not exists public.push_outbox (
  id bigint generated always as identity primary key,
  staff_id bigint not null references public.staff (id) on delete cascade,
  title text not null,
  body text,
  link text,
  tag text,
  ring boolean not null default false,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index if not exists push_outbox_pending_idx on public.push_outbox (created_at) where sent_at is null;
alter table public.push_outbox enable row level security;
-- no rule, no grant: only the database's own functions and the secret key touch it
revoke all on public.push_outbox from anon, authenticated;

-- Wakes the app when there is something to send (no body: the app reads the queue itself).
create or replace function public.push_kick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
begin
  if not exists (
    select 1 from public.push_outbox
     where sent_at is null and created_at > now() - interval '10 minutes'
       and (claimed_at is null or claimed_at < now() - interval '2 minutes')
  ) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'app_url';
  if v_url is null then return; end if;
  perform net.http_post(url := v_url || '/api/push/dispatch', body := '{}'::jsonb, timeout_milliseconds := 10000);
end $$;
revoke all on function public.push_kick() from public, anon, authenticated;

create or replace function public.push_outbox_kick()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.push_kick();
  return null;
end $$;

drop trigger if exists push_outbox_kick on public.push_outbox;
create trigger push_outbox_kick after insert on public.push_outbox
  for each statement execute function public.push_outbox_kick();

-- Retries what a failed wake-up left behind.
select cron.schedule('push-outbox', '* * * * *', 'select public.push_kick()');

-- The app's side: takes the rows to send now (secret key only).
create or replace function public.push_outbox_claim()
returns setof public.push_outbox
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.push_outbox where created_at < now() - interval '1 day'
  )
  update public.push_outbox
     set claimed_at = now()
   where sent_at is null and created_at > now() - interval '10 minutes'
     and (claimed_at is null or claimed_at < now() - interval '2 minutes')
  returning *;
$$;
revoke all on function public.push_outbox_claim() from public, anon, authenticated;
grant execute on function public.push_outbox_claim() to service_role;

create or replace function public.push_outbox_sent(p_ids bigint[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_outbox set sent_at = now() where id = any(p_ids);
$$;
revoke all on function public.push_outbox_sent(bigint[]) from public, anon, authenticated;
grant execute on function public.push_outbox_sent(bigint[]) to service_role;

-- Reminders and rappels are written by the database only: each one also goes to the phone.
create or replace function public.notification_to_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from new_rows where kind in ('reminder', 'event.soon')) then
    return null;
  end if;
  insert into public.push_outbox (staff_id, title, body, link, tag)
  select n.staff_id, n.title, n.body, n.link, n.kind || ':' || coalesce(n.link, '')
    from new_rows n
   where n.kind in ('reminder', 'event.soon');
  return null;
end $$;

drop trigger if exists notification_to_push on public.notifications;
create trigger notification_to_push after insert on public.notifications
  referencing new table as new_rows
  for each statement execute function public.notification_to_push();

-- A rappel is due at its minute: checked every minute (was every 5).
select cron.schedule('send-due-event-alerts', '* * * * *', 'select public.send_due_event_rappels()');

-- The ring of a planned meeting reaches closed apps too (as 20261210150000, plus the queue).
create or replace function public.ring_due_planned_meetings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  m record;
  n integer := 0;
begin
  for r in
    with due as (
      select e.id, e.conversation_id, e.title, o.occurrence_start
        from public.calendar_events e
       cross join lateral public.calendar_occurrences(e.starts_at, e.ends_at, e.recurrence, now() - interval '2 minutes', now() + interval '1 second') o
       where e.layer = 'meeting'
         and (e.recurrence is not null or e.starts_at > now() - interval '1 day')
         and o.occurrence_start <= now() and o.occurrence_start > now() - interval '2 minutes'
         and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = o.occurrence_start)
    ),
    marked as (
      insert into public.meeting_rings (event_id, occurrence_start)
      select id, occurrence_start from due
      on conflict do nothing
      returning event_id, occurrence_start
    )
    select due.* from due join marked on marked.event_id = due.id and marked.occurrence_start = due.occurrence_start
  loop
    for m in select staff_id from public.conversation_members where conversation_id = r.conversation_id loop
      perform realtime.send(
        jsonb_build_object('event_id', r.id, 'occurrence', r.occurrence_start, 'conversation_id', r.conversation_id, 'title', r.title),
        'meeting_planned', 'inbox:' || m.staff_id, true);
    end loop;
    insert into public.push_outbox (staff_id, title, body, link, tag, ring)
    select c.staff_id, r.title, 'La réunion prévue commence', '/messages/' || r.conversation_id,
           'plan-' || r.id || '-' || extract(epoch from r.occurrence_start)::bigint, true
      from public.conversation_members c where c.conversation_id = r.conversation_id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ring_due_planned_meetings() from public, anon, authenticated;
