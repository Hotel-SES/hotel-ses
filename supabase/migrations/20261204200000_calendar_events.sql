-- =====================================================================
-- MIGRATION: shared events in the calendar (layers « Hôtel » and « Services »)
--
-- The calendar (/calendar) was personal only: one's hours and reminders. An event is
-- shared: on the hotel layer everyone sees it; on a service layer its service sees it
-- (and HR, management, the admin). The people concerned by an event always see it and
-- receive its alerts: 1 month, 1 week, 1 day before or the same day (8:00, hotel
-- time), sent by send_due_event_alerts() (next migration schedules it).
--
-- Who writes: hotel events, management, HR and the admin (capability events.hotel);
-- service events, the chef of that service, or management, HR and the admin
-- (events.services). lib/permissions.ts and lib/events.ts say the same.
--
-- An event is saved in one call (calendar_event_save): the event, its people and its
-- alerts in one transaction, under the caller's rules. Only adds; re-runnable.
-- =====================================================================

-- 1. Tables -------------------------------------------------------------------
create table if not exists public.calendar_events (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  layer text not null check (layer in ('hotel', 'service')),
  department text,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  note text check (note is null or char_length(note) <= 2000),
  starts_at timestamptz not null,
  -- exclusive: an all-day event ends at midnight after its last day
  ends_at timestamptz not null,
  all_day boolean not null default false,
  created_by_staff_id bigint default public.app_staff_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_author_fkey foreign key (created_by_staff_id) references public.staff (id) on delete set null,
  constraint calendar_events_ends_after check (ends_at > starts_at),
  constraint calendar_events_service_department check ((layer = 'service') = (department is not null))
);
create index if not exists idx_calendar_events_time on public.calendar_events (hotel_id, starts_at, ends_at);

create table if not exists public.calendar_event_people (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  staff_id bigint not null references public.staff (id) on delete cascade,
  primary key (event_id, staff_id)
);
create index if not exists idx_calendar_event_people_staff on public.calendar_event_people (staff_id);

create table if not exists public.calendar_event_alerts (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  days_before smallint not null check (days_before in (0, 1, 7, 30)),
  sent_at timestamptz,
  primary key (event_id, days_before)
);
create index if not exists idx_calendar_event_alerts_due on public.calendar_event_alerts (event_id) where sent_at is null;

-- 2. Rules, as functions (used by the row rules and by the save function) -------
-- When an alert goes out: 8:00 hotel time, days_before days ahead of the event's
-- first day; « le jour même » for an event before 9:00, one hour before it starts.
create or replace function public.calendar_alert_at(p_starts timestamptz, p_all_day boolean, p_days smallint)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_days = 0 and not p_all_day
         and p_starts - interval '1 hour' < (((p_starts at time zone 'Africa/Tunis')::date + time '08:00') at time zone 'Africa/Tunis')
      then p_starts - interval '1 hour'
    else ((((p_starts at time zone 'Africa/Tunis')::date - p_days) + time '08:00') at time zone 'Africa/Tunis')
  end
$$;

-- May the signed-in account write events on this layer (and service)?
create or replace function public.calendar_layer_writable(p_layer text, p_department text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case p_layer
    when 'hotel' then public.app_role() in ('gm', 'rh', 'admin')
    when 'service' then public.app_role() in ('gm', 'rh', 'admin')
                     or (public.app_is_supervisor() and public.app_department() = p_department)
    else false
  end
$$;

-- May the signed-in account see this event? `security definer`: it reads the event and
-- its people whatever the row rules, so the rules of all three tables can use it.
create or replace function public.calendar_event_visible(p_event bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_events e
     where e.id = p_event
       and e.hotel_id = public.app_hotel_id()
       and (
         e.layer = 'hotel'
         or (e.layer = 'service' and (e.department = public.app_department() or public.app_role() in ('gm', 'rh', 'admin')))
         or exists (select 1 from public.calendar_event_people p where p.event_id = e.id and p.staff_id = public.app_staff_id())
       )
  )
$$;

-- an employee of the signed-in account's hotel (people concerned are picked among them)
create or replace function public.calendar_staff_in_hotel(p_staff bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff s where s.id = p_staff and s.hotel_id = public.app_hotel_id())
$$;

create or replace function public.calendar_event_writable(p_event bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_events e
     where e.id = p_event
       and e.hotel_id = public.app_hotel_id()
       and public.calendar_layer_writable(e.layer, e.department)
  )
$$;

-- 3. Row rules -------------------------------------------------------------------
alter table public.calendar_events enable row level security;
alter table public.calendar_event_people enable row level security;
alter table public.calendar_event_alerts enable row level security;

drop policy if exists calendar_events_read on public.calendar_events;
drop policy if exists calendar_events_insert on public.calendar_events;
drop policy if exists calendar_events_update on public.calendar_events;
drop policy if exists calendar_events_delete on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated
  using (public.calendar_event_visible(id));
create policy calendar_events_insert on public.calendar_events for insert to authenticated
  with check (hotel_id = public.app_hotel_id() and created_by_staff_id = public.app_staff_id() and public.calendar_layer_writable(layer, department));
-- moving an event to another layer or service needs the right on both
create policy calendar_events_update on public.calendar_events for update to authenticated
  using (hotel_id = public.app_hotel_id() and public.calendar_layer_writable(layer, department))
  with check (hotel_id = public.app_hotel_id() and public.calendar_layer_writable(layer, department));
create policy calendar_events_delete on public.calendar_events for delete to authenticated
  using (hotel_id = public.app_hotel_id() and public.calendar_layer_writable(layer, department));

drop policy if exists calendar_event_people_read on public.calendar_event_people;
drop policy if exists calendar_event_people_write on public.calendar_event_people;
create policy calendar_event_people_read on public.calendar_event_people for select to authenticated
  using (public.calendar_event_visible(event_id));
create policy calendar_event_people_write on public.calendar_event_people for all to authenticated
  using (public.calendar_event_writable(event_id))
  with check (public.calendar_event_writable(event_id) and public.calendar_staff_in_hotel(staff_id));

drop policy if exists calendar_event_alerts_read on public.calendar_event_alerts;
drop policy if exists calendar_event_alerts_write on public.calendar_event_alerts;
create policy calendar_event_alerts_read on public.calendar_event_alerts for select to authenticated
  using (public.calendar_event_visible(event_id));
create policy calendar_event_alerts_write on public.calendar_event_alerts for all to authenticated
  using (public.calendar_event_writable(event_id))
  with check (public.calendar_event_writable(event_id));

-- the browser never sets whose event it is, the hotel, or whether an alert was sent
revoke all on public.calendar_events, public.calendar_event_people, public.calendar_event_alerts from anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (layer, department, title, note, starts_at, ends_at, all_day) on public.calendar_events to authenticated;
grant update (layer, department, title, note, starts_at, ends_at, all_day) on public.calendar_events to authenticated;
grant select, insert, delete on public.calendar_event_people to authenticated;
grant select, insert (event_id, days_before), delete on public.calendar_event_alerts to authenticated;

-- 4. Triggers --------------------------------------------------------------------
-- a service event belongs to an open service of the hotel
create or replace function public.calendar_events_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.layer = 'service' and not exists (
    select 1 from public.departments d where d.code = new.department and d.hotel_id = new.hotel_id and d.archived_at is null
  ) then
    raise exception 'Ce service n’existe pas ou est archivé.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists calendar_events_guard on public.calendar_events;
create trigger calendar_events_guard before insert or update on public.calendar_events
  for each row execute function public.calendar_events_guard();

-- an alert whose moment has already passed is never sent (« 1 mois avant » an event in 3 days)
create or replace function public.calendar_event_alerts_arm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  e record;
begin
  select starts_at, all_day into e from public.calendar_events where id = new.event_id;
  new.sent_at := case when public.calendar_alert_at(e.starts_at, e.all_day, new.days_before) <= now() then now() else null end;
  return new;
end;
$$;
drop trigger if exists calendar_event_alerts_arm on public.calendar_event_alerts;
create trigger calendar_event_alerts_arm before insert on public.calendar_event_alerts
  for each row execute function public.calendar_event_alerts_arm();

-- a new date arms the alerts again (those still ahead)
create or replace function public.calendar_events_rearm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.starts_at is distinct from old.starts_at or new.all_day is distinct from old.all_day then
    update public.calendar_event_alerts a
       set sent_at = case when public.calendar_alert_at(new.starts_at, new.all_day, a.days_before) <= now() then now() else null end
     where a.event_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists calendar_events_rearm on public.calendar_events;
create trigger calendar_events_rearm after update on public.calendar_events
  for each row execute function public.calendar_events_rearm();

-- 5. Saving an event: the event, its people and its alerts, in one transaction -------
-- Runs as the caller (row rules apply). p_id null: a new event. Returns the event and
-- the people added by this call (to tell them).
create or replace function public.calendar_event_save(
  p_id bigint,
  p_layer text,
  p_department text,
  p_title text,
  p_note text,
  p_starts timestamptz,
  p_ends timestamptz,
  p_all_day boolean,
  p_people bigint[],
  p_alerts smallint[]
)
returns table (event_id bigint, added bigint[])
language plpgsql
security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_id bigint;
  v_before bigint[];
begin
  if p_id is null then
    insert into public.calendar_events (layer, department, title, note, starts_at, ends_at, all_day)
    values (p_layer, p_department, btrim(p_title), nullif(btrim(p_note), ''), p_starts, p_ends, p_all_day)
    returning id into v_id;
    v_before := '{}';
  else
    update public.calendar_events
       set layer = p_layer, department = p_department, title = btrim(p_title), note = nullif(btrim(p_note), ''),
           starts_at = p_starts, ends_at = p_ends, all_day = p_all_day
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Événement introuvable, ou vous ne pouvez pas le modifier.' using errcode = '42501';
    end if;
    select coalesce(array_agg(staff_id), '{}') into v_before from public.calendar_event_people where calendar_event_people.event_id = v_id;
  end if;

  delete from public.calendar_event_people p where p.event_id = v_id and not (p.staff_id = any (coalesce(p_people, '{}')));
  insert into public.calendar_event_people (event_id, staff_id)
  select v_id, s from unnest(coalesce(p_people, '{}')) as s
  on conflict do nothing;

  -- alerts kept as they are (sent or not); new ones armed by their trigger
  delete from public.calendar_event_alerts a where a.event_id = v_id and not (a.days_before = any (coalesce(p_alerts, '{}')));
  insert into public.calendar_event_alerts (event_id, days_before)
  select v_id, d from unnest(coalesce(p_alerts, '{}')) as d
  on conflict do nothing;

  return query
    select v_id, coalesce(array(select s from unnest(coalesce(p_people, '{}')) as s where not (s = any (v_before))), '{}');
end;
$$;
revoke all on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, bigint[], smallint[]) from public, anon;
grant execute on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, bigint[], smallint[]) to authenticated;

-- 6. Due alerts become notifications, each once. Returns how many were written. ----
-- To the people concerned; to the author when nobody is listed.
create or replace function public.send_due_event_alerts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  with due as (
    update public.calendar_event_alerts a
       set sent_at = now()
      from public.calendar_events e
     where e.id = a.event_id
       and a.sent_at is null
       and public.calendar_alert_at(e.starts_at, e.all_day, a.days_before) <= now()
    returning e.id, e.hotel_id, e.title, e.starts_at, e.all_day, e.created_by_staff_id, a.days_before
  ),
  recipients as (
    select due.*, p.staff_id from due join public.calendar_event_people p on p.event_id = due.id
    union
    select due.*, due.created_by_staff_id from due
     where due.created_by_staff_id is not null
       and not exists (select 1 from public.calendar_event_people p where p.event_id = due.id)
  )
  insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
  select r.hotel_id, r.staff_id, 'event.soon',
         case r.days_before when 0 then 'Aujourd’hui : ' when 1 then 'Demain : ' when 7 then 'Dans 1 semaine : ' else 'Dans 1 mois : ' end || r.title,
         'Le ' || to_char(r.starts_at at time zone 'Africa/Tunis', 'DD/MM/YYYY')
           || case when r.all_day then '' else ' à ' || to_char(r.starts_at at time zone 'Africa/Tunis', 'HH24:MI') end,
         '/calendar?date=' || to_char(r.starts_at at time zone 'Africa/Tunis', 'YYYY-MM-DD') || '&event=' || r.id
    from recipients r;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_event_alerts() from public, anon, authenticated;

-- 7. Live updates: an open calendar shows a new event at once ----------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calendar_events') then
    alter publication supabase_realtime add table public.calendar_events;
  end if;
end $$;

-- Check after running:
--   select count(*) from public.calendar_events;                                   -- 0
--   select public.calendar_alert_at('2026-12-20 10:00+01', false, 7::smallint);     -- 2026-12-13 08:00 +01
