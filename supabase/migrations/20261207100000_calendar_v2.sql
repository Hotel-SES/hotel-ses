-- =====================================================================
-- MIGRATION: calendar v2 — direction, recurring events, rappels, Marketing layer
--
--   role marketing           a new access (« Accès marketing »), given by a fonction
--   direction                admin, it, gm, marketing: create and edit every event, on
--                            every layer, and leave a reminder for a colleague. HR is
--                            not direction (it keeps reading every service's events)
--   chef de service          creates events on their own service; edits or deletes only
--                            those they created. Everyone else creates none
--   layer marketing          seen by marketing and direction (and the people concerned,
--                            and the author). A marketing event has a status (idée →
--                            publié) and a channel (list_items list 'channel')
--   recurrence               an event repeats every N days, weeks (chosen weekdays),
--                            months or years, until a date or N times
--                            (calendar_occurrences(), same rules as lib/events.ts)
--   one occurrence           changed: a detached event (series_id, original_start) plus
--                            an exception on the series; deleted: an exception only
--   rappels                  any number per event, minutes before (free timing). Replace
--                            the 4 fixed alerts, which are converted. Sent once per
--                            occurrence by send_due_event_rappels() (same cron job)
--   reminders.event_id       « Me le rappeler »: a personal reminder linked to an event
--
-- Rights are decided from the row's own columns, never by looking the event up again
-- (see 20261207090000). Only adds: the old alerts are converted here and dropped by
-- the next migration, once the app no longer uses them. Re-runnable.
-- =====================================================================

-- 1. The marketing role ------------------------------------------------------------
alter table public.staff drop constraint if exists staff_app_role_check;
alter table public.staff add constraint staff_app_role_check
  check (app_role in ('reception', 'rh', 'gm', 'admin', 'it', 'maintenance', 'housekeeping', 'staff', 'marketing'));

alter table public.list_items drop constraint if exists list_items_access_role_check;
alter table public.list_items add constraint list_items_access_role_check
  check (access_role is null or access_role in ('reception', 'rh', 'gm', 'maintenance', 'housekeeping', 'staff', 'it', 'admin', 'marketing'));

-- 2. Channels of marketing events: one more list, managed in Configuration -----------
alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('problem', 'job', 'block', 'channel'));

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'channel', null, c.code, c.label, c.position
  from public.hotels h
  cross join (values ('instagram', 'Instagram', 10), ('facebook', 'Facebook', 20), ('site', 'Site web', 30),
                     ('newsletter', 'Newsletter', 40), ('presse', 'Presse', 50), ('autre', 'Autre', 60)) as c (code, label, position)
on conflict on constraint list_items_code_unique do nothing;

-- 3. Events: layer marketing, recurrence, detached occurrences, status and channel ----
-- A recurrence: {"freq": "day"|"week"|"month"|"year", "interval": 1-99,
-- "weekdays": [1-7] (ISO, Monday = 1; week only), "until": "YYYY-MM-DD" | "count": 1-999}
create or replace function public.calendar_recurrence_ok(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null then return true; end if;
  if not (
    jsonb_typeof(p) = 'object'
    and p ->> 'freq' in ('day', 'week', 'month', 'year')
    and (not p ? 'interval' or (jsonb_typeof(p -> 'interval') = 'number' and (p ->> 'interval') ~ '^[0-9]{1,2}$' and (p ->> 'interval')::int between 1 and 99))
    and (not p ? 'weekdays' or (
      p ->> 'freq' = 'week'
      and jsonb_typeof(p -> 'weekdays') = 'array'
      and jsonb_array_length(p -> 'weekdays') between 1 and 7
      and not exists (select 1 from jsonb_array_elements_text(p -> 'weekdays') w where w !~ '^[1-7]$')
    ))
    and not (p ? 'until' and p ? 'count')
    and (not p ? 'until' or (p ->> 'until') ~ '^\d{4}-\d{2}-\d{2}$')
    and (not p ? 'count' or (jsonb_typeof(p -> 'count') = 'number' and (p ->> 'count') ~ '^[0-9]{1,3}$' and (p ->> 'count')::int between 1 and 999))
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('freq', 'interval', 'weekdays', 'until', 'count'))
  ) then
    return false;
  end if;
  -- a real date (2027-02-30 is refused)
  if p ? 'until' then perform (p ->> 'until')::date; end if;
  return true;
exception when others then
  return false;
end;
$$;

alter table public.calendar_events drop constraint if exists calendar_events_layer_check;
alter table public.calendar_events add constraint calendar_events_layer_check check (layer in ('hotel', 'service', 'marketing'));

alter table public.calendar_events
  add column if not exists recurrence jsonb,
  add column if not exists series_id bigint references public.calendar_events (id) on delete cascade,
  add column if not exists original_start timestamptz,
  add column if not exists status text,
  add column if not exists channel text;

alter table public.calendar_events drop constraint if exists calendar_events_recurrence_ok;
alter table public.calendar_events add constraint calendar_events_recurrence_ok check (public.calendar_recurrence_ok(recurrence));
-- a detached occurrence knows which occurrence it replaces, and does not repeat itself
alter table public.calendar_events drop constraint if exists calendar_events_detached;
alter table public.calendar_events add constraint calendar_events_detached
  check ((series_id is null) = (original_start is null) and (series_id is null or recurrence is null));
alter table public.calendar_events drop constraint if exists calendar_events_status_check;
alter table public.calendar_events add constraint calendar_events_status_check
  check (status is null or status in ('idea', 'preparing', 'ready', 'published'));
-- status and channel only on the marketing layer
alter table public.calendar_events drop constraint if exists calendar_events_marketing_fields;
alter table public.calendar_events add constraint calendar_events_marketing_fields
  check (layer = 'marketing' or (status is null and channel is null));
create index if not exists idx_calendar_events_series on public.calendar_events (series_id) where series_id is not null;
create index if not exists idx_calendar_events_recurring on public.calendar_events (hotel_id) where recurrence is not null;

-- occurrences removed from a series: deleted, or replaced by a detached event
create table if not exists public.calendar_event_exceptions (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  occurrence_start timestamptz not null,
  primary key (event_id, occurrence_start)
);

-- rappels: minutes before each occurrence (all-day: 8:00 hotel time, that many days before)
create table if not exists public.calendar_event_rappels (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  minutes_before integer not null check (minutes_before between 0 and 525600),
  primary key (event_id, minutes_before)
);

-- which rappel went out for which occurrence (each once); written by the sender only
create table if not exists public.calendar_rappel_sends (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  minutes_before integer not null,
  occurrence_start timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (event_id, minutes_before, occurrence_start)
);

-- 4. Rules, as functions --------------------------------------------------------------
create or replace function public.calendar_is_direction()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.app_role() in ('admin', 'it', 'gm', 'marketing')
$$;

-- May the signed-in account create an event on this layer (and service)?
create or replace function public.calendar_layer_writable(p_layer text, p_department text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when p_layer not in ('hotel', 'service', 'marketing') then false
    when public.calendar_is_direction() then true
    else p_layer = 'service' and public.app_is_supervisor() and public.app_department() = p_department
  end
$$;

-- May it change or delete an event with these columns? Direction: every event. A chef:
-- the events of their own service that they created.
create or replace function public.calendar_can_edit(p_layer text, p_department text, p_author bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.calendar_is_direction()
      or (p_layer = 'service' and public.app_is_supervisor() and public.app_department() = p_department
          and p_author is not null and p_author = public.app_staff_id())
$$;

-- May it see an event with these columns? (Its people are checked apart.)
create or replace function public.calendar_layer_readable(p_layer text, p_department text, p_author bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_layer = 'hotel'
      or (p_layer = 'service' and (p_department = public.app_department() or public.app_role() in ('rh', 'admin', 'it', 'gm', 'marketing')))
      or (p_layer = 'marketing' and public.calendar_is_direction())
      or (p_author is not null and p_author = public.app_staff_id())
$$;

-- by id, for the tables written after the event (people, rappels, exceptions)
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
         public.calendar_layer_readable(e.layer, e.department, e.created_by_staff_id)
         or exists (select 1 from public.calendar_event_people p where p.event_id = e.id and p.staff_id = public.app_staff_id())
       )
  )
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
       and public.calendar_can_edit(e.layer, e.department, e.created_by_staff_id)
  )
$$;

-- When a rappel goes out for one occurrence
create or replace function public.calendar_rappel_at(p_start timestamptz, p_all_day boolean, p_minutes integer)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_all_day then ((((p_start at time zone 'Africa/Tunis')::date - ceil(p_minutes / 1440.0)::int) + time '08:00') at time zone 'Africa/Tunis')
    else p_start - make_interval(mins => p_minutes)
  end
$$;

-- The occurrences of an event that overlap [p_from, p_to). Exceptions are not removed
-- here (the caller does). Same rules as expandOccurrences() in lib/events.ts:
--   in hotel wall time, from the first day D0 at the start's time;
--   day: every `interval` days; week: the chosen weekdays (D0's by default) of every
--   `interval`-th week counted from D0's week, never before D0; month and year: D0's
--   day of the month, months without it skipped (the 31st, 29 February);
--   until: inclusive; count: counts every occurrence from D0, exceptions included;
--   at most 1000 steps (days, weeks, months or years).
create or replace function public.calendar_occurrences(
  p_starts timestamptz, p_ends timestamptz, p_recurrence jsonb, p_from timestamptz, p_to timestamptz
)
returns table (occurrence_start timestamptz, occurrence_end timestamptz)
language sql
stable
set search_path = ''
as $$
  with base as (
    select (p_starts at time zone 'Africa/Tunis')::date as d0,
           (p_starts at time zone 'Africa/Tunis')::time as t0,
           p_ends - p_starts as len,
           p_recurrence ->> 'freq' as freq,
           coalesce((p_recurrence ->> 'interval')::int, 1) as step,
           (p_recurrence ->> 'until')::date as until,
           (p_recurrence ->> 'count')::int as cnt,
           coalesce(
             nullif(array(select w::int from jsonb_array_elements_text(coalesce(p_recurrence -> 'weekdays', '[]'::jsonb)) w order by 1), '{}'),
             array[extract(isodow from (p_starts at time zone 'Africa/Tunis')::date)::int]
           ) as weekdays
  ),
  days as (
    select b.d0 as day from base b where b.freq is null
    union all
    select b.d0 + k * b.step from base b, generate_series(0, 999) k where b.freq = 'day'
    union all
    select x.day
      from base b, generate_series(0, 999) k,
           lateral (select b.d0 - (extract(isodow from b.d0)::int - 1) + k * 7 * b.step + (wd - 1) as day
                      from unnest(b.weekdays) wd) x
     where b.freq = 'week' and x.day >= b.d0
    union all
    select x.day
      from base b, generate_series(0, 999) k,
           lateral (select (make_date(extract(year from b.d0)::int, extract(month from b.d0)::int, 1)
                            + make_interval(months => k * b.step * case b.freq when 'year' then 12 else 1 end))::date as first) f,
           lateral (select f.first + (extract(day from b.d0)::int - 1) as day) x
     where b.freq in ('month', 'year') and extract(month from x.day) = extract(month from f.first)
  ),
  numbered as (
    select d.day, row_number() over (order by d.day) as n from days d
  ),
  occurrences as (
    select ((n.day + b.t0) at time zone 'Africa/Tunis') as s, b.len
      from numbered n, base b
     where (b.until is null or n.day <= b.until)
       and (b.cnt is null or n.n <= b.cnt)
  )
  select o.s, o.s + o.len from occurrences o
   where o.s < p_to and o.s + o.len > p_from
   order by o.s
$$;

-- 5. Row rules ---------------------------------------------------------------------------
alter table public.calendar_event_exceptions enable row level security;
alter table public.calendar_event_rappels enable row level security;
alter table public.calendar_rappel_sends enable row level security;

drop policy if exists calendar_events_read on public.calendar_events;
drop policy if exists calendar_events_insert on public.calendar_events;
drop policy if exists calendar_events_update on public.calendar_events;
drop policy if exists calendar_events_delete on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated
  using (
    hotel_id = public.app_hotel_id()
    and (
      public.calendar_layer_readable(layer, department, created_by_staff_id)
      or exists (select 1 from public.calendar_event_people p where p.event_id = calendar_events.id and p.staff_id = public.app_staff_id())
    )
  );
-- a new event is the caller's; a detached occurrence keeps its series' author (trigger)
-- and needs the right to change that series
create policy calendar_events_insert on public.calendar_events for insert to authenticated
  with check (
    hotel_id = public.app_hotel_id()
    and public.calendar_layer_writable(layer, department)
    and case when series_id is null then created_by_staff_id = public.app_staff_id()
             else public.calendar_event_writable(series_id) end
  );
-- moving an event to another layer or service needs the right on both
create policy calendar_events_update on public.calendar_events for update to authenticated
  using (hotel_id = public.app_hotel_id() and public.calendar_can_edit(layer, department, created_by_staff_id))
  with check (hotel_id = public.app_hotel_id() and public.calendar_can_edit(layer, department, created_by_staff_id)
              and public.calendar_layer_writable(layer, department));
create policy calendar_events_delete on public.calendar_events for delete to authenticated
  using (hotel_id = public.app_hotel_id() and public.calendar_can_edit(layer, department, created_by_staff_id));

drop policy if exists calendar_event_exceptions_read on public.calendar_event_exceptions;
drop policy if exists calendar_event_exceptions_write on public.calendar_event_exceptions;
create policy calendar_event_exceptions_read on public.calendar_event_exceptions for select to authenticated
  using (public.calendar_event_visible(event_id));
create policy calendar_event_exceptions_write on public.calendar_event_exceptions for all to authenticated
  using (public.calendar_event_writable(event_id))
  with check (public.calendar_event_writable(event_id));

drop policy if exists calendar_event_rappels_read on public.calendar_event_rappels;
drop policy if exists calendar_event_rappels_write on public.calendar_event_rappels;
create policy calendar_event_rappels_read on public.calendar_event_rappels for select to authenticated
  using (public.calendar_event_visible(event_id));
create policy calendar_event_rappels_write on public.calendar_event_rappels for all to authenticated
  using (public.calendar_event_writable(event_id))
  with check (public.calendar_event_writable(event_id));
-- calendar_rappel_sends: no rule, no grant: only the sender (security definer) touches it

revoke all on public.calendar_events, public.calendar_event_exceptions, public.calendar_event_rappels, public.calendar_rappel_sends from anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (layer, department, title, note, starts_at, ends_at, all_day, recurrence, series_id, original_start, status, channel) on public.calendar_events to authenticated;
grant update (layer, department, title, note, starts_at, ends_at, all_day, recurrence, status, channel) on public.calendar_events to authenticated;
grant select, insert, delete on public.calendar_event_exceptions to authenticated;
grant select, insert, delete on public.calendar_event_rappels to authenticated;

-- 6. Triggers ---------------------------------------------------------------------------
-- A service event belongs to an open service; a channel to the hotel's list; a detached
-- occurrence to a series of the same hotel, whose author it keeps. `security definer`
-- reads the series and the lists whatever the row rules; it decides nothing else.
create or replace function public.calendar_events_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
begin
  if new.layer = 'service' and not exists (
    select 1 from public.departments d where d.code = new.department and d.hotel_id = new.hotel_id and d.archived_at is null
  ) then
    raise exception 'Ce service n’existe pas ou est archivé.' using errcode = '23514';
  end if;
  if new.channel is not null and (tg_op = 'INSERT' or new.channel is distinct from old.channel) and not exists (
    select 1 from public.list_items i where i.list = 'channel' and i.code = new.channel and i.hotel_id = new.hotel_id and i.archived_at is null
  ) then
    raise exception 'Ce canal n’existe pas ou est archivé.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and new.series_id is not null then
    select e.hotel_id, e.recurrence, e.series_id, e.created_by_staff_id into s from public.calendar_events e where e.id = new.series_id;
    if s is null or s.hotel_id <> new.hotel_id or s.recurrence is null or s.series_id is not null then
      raise exception 'Cette série n’existe pas.' using errcode = '23514';
    end if;
    new.created_by_staff_id := s.created_by_staff_id;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists calendar_events_guard on public.calendar_events;
create trigger calendar_events_guard before insert or update on public.calendar_events
  for each row execute function public.calendar_events_guard();

-- 7. The old alerts become rappels, then go ------------------------------------------------
-- (old alerts saved between this migration and the new app are converted by the next one)
-- 1 mois / 1 semaine / la veille: the same number of days (all-day: 8:00, as before;
-- timed: that many days before, at the event's time). « Le jour même »: 8:00 for an
-- all-day event, 1 hour before a timed one. Alerts already sent stay sent.
do $$
begin
  if to_regclass('public.calendar_event_alerts') is not null then
    insert into public.calendar_event_rappels (event_id, minutes_before)
    select a.event_id, case when a.days_before = 0 and not e.all_day then 60 else a.days_before * 1440 end
      from public.calendar_event_alerts a join public.calendar_events e on e.id = a.event_id
    on conflict do nothing;
    insert into public.calendar_rappel_sends (event_id, minutes_before, occurrence_start, sent_at)
    select a.event_id, case when a.days_before = 0 and not e.all_day then 60 else a.days_before * 1440 end, e.starts_at, a.sent_at
      from public.calendar_event_alerts a join public.calendar_events e on e.id = a.event_id
     where a.sent_at is not null
    on conflict do nothing;
  end if;
end $$;

-- The old table and its functions stay until the app that uses them is replaced: the
-- app running now keeps working while this migration is ahead of it. They are dropped
-- by the next migration, written once the new app is live.

-- 8. Saving an event: the event, its people and its rappels, in one transaction ----------
-- Runs as the caller (row rules apply). p_id null: a new event. On a recurring event,
-- p_scope 'one' with p_occurrence (that occurrence's start) changes that occurrence only:
-- a detached event plus an exception. 'series' changes the event; when its date, time
-- or recurrence changes, earlier per-occurrence changes are dropped (they no longer
-- match an occurrence). Returns the event written and the people to tell.
create or replace function public.calendar_event_save(
  p_id bigint,
  p_layer text,
  p_department text,
  p_title text,
  p_note text,
  p_starts timestamptz,
  p_ends timestamptz,
  p_all_day boolean,
  p_recurrence jsonb,
  p_people bigint[],
  p_rappels integer[],
  p_status text,
  p_channel text,
  p_scope text default 'series',
  p_occurrence timestamptz default null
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
  v_old record;
begin
  if p_id is null then
    insert into public.calendar_events (layer, department, title, note, starts_at, ends_at, all_day, recurrence, status, channel)
    values (p_layer, p_department, btrim(p_title), nullif(btrim(p_note), ''), p_starts, p_ends, p_all_day, p_recurrence, p_status, p_channel)
    returning id into v_id;
    v_before := '{}';
  else
    select e.starts_at, e.ends_at, e.all_day, e.recurrence into v_old from public.calendar_events e where e.id = p_id;
    if v_old is null then
      raise exception 'Événement introuvable, ou vous ne pouvez pas le modifier.' using errcode = '42501';
    end if;
    select coalesce(array_agg(staff_id), '{}') into v_before from public.calendar_event_people where calendar_event_people.event_id = p_id;

    if p_scope = 'one' and v_old.recurrence is not null then
      if p_occurrence is null or not exists (
        select 1 from public.calendar_occurrences(v_old.starts_at, v_old.ends_at, v_old.recurrence, p_occurrence, p_occurrence + interval '1 second') o
         where o.occurrence_start = p_occurrence
      ) or exists (
        select 1 from public.calendar_event_exceptions x where x.event_id = p_id and x.occurrence_start = p_occurrence
      ) then
        raise exception 'Cette occurrence n’existe pas.' using errcode = '23514';
      end if;
      insert into public.calendar_event_exceptions (event_id, occurrence_start) values (p_id, p_occurrence);
      insert into public.calendar_events (layer, department, title, note, starts_at, ends_at, all_day, status, channel, series_id, original_start)
      values (p_layer, p_department, btrim(p_title), nullif(btrim(p_note), ''), p_starts, p_ends, p_all_day, p_status, p_channel, p_id, p_occurrence)
      returning id into v_id;
    else
      update public.calendar_events
         set layer = p_layer, department = p_department, title = btrim(p_title), note = nullif(btrim(p_note), ''),
             starts_at = p_starts, ends_at = p_ends, all_day = p_all_day, recurrence = p_recurrence,
             status = p_status, channel = p_channel
       where id = p_id
      returning id into v_id;
      if v_id is null then
        raise exception 'Événement introuvable, ou vous ne pouvez pas le modifier.' using errcode = '42501';
      end if;
      if v_old.recurrence is not null
         and (v_old.starts_at, v_old.all_day, v_old.recurrence) is distinct from (p_starts, p_all_day, p_recurrence) then
        delete from public.calendar_events d where d.series_id = v_id;
        delete from public.calendar_event_exceptions x where x.event_id = v_id;
      end if;
    end if;
  end if;

  delete from public.calendar_event_people p where p.event_id = v_id and not (p.staff_id = any (coalesce(p_people, '{}')));
  insert into public.calendar_event_people (event_id, staff_id)
  select v_id, s from unnest(coalesce(p_people, '{}')) as s
  on conflict do nothing;

  delete from public.calendar_event_rappels r where r.event_id = v_id and not (r.minutes_before = any (coalesce(p_rappels, '{}')));
  insert into public.calendar_event_rappels (event_id, minutes_before)
  select v_id, m from unnest(coalesce(p_rappels, '{}')) as m
  on conflict do nothing;

  return query
    select v_id, coalesce(array(select s from unnest(coalesce(p_people, '{}')) as s where not (s = any (v_before))), '{}');
end;
$$;
revoke all on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz) from public, anon;
grant execute on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz) to authenticated;

-- 9. Due rappels become notifications, each once per occurrence ---------------------------
-- To the people concerned; to the author when nobody is listed. A rappel whose moment
-- passed more than 15 minutes ago is never sent (a rappel added too late, a missed run).
create or replace function public.calendar_rappel_title(p_minutes integer, p_all_day boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_minutes = 0 then case when p_all_day then 'Aujourd’hui' else 'Maintenant' end
    when p_all_day and ceil(p_minutes / 1440.0) = 1 then 'Demain'
    when p_all_day and ceil(p_minutes / 1440.0) % 7 = 0 then 'Dans ' || (ceil(p_minutes / 1440.0) / 7)::int || case when ceil(p_minutes / 1440.0) = 7 then ' semaine' else ' semaines' end
    when p_all_day then 'Dans ' || ceil(p_minutes / 1440.0)::int || ' jours'
    when p_minutes % 10080 = 0 then 'Dans ' || p_minutes / 10080 || case when p_minutes = 10080 then ' semaine' else ' semaines' end
    when p_minutes % 1440 = 0 then 'Dans ' || p_minutes / 1440 || case when p_minutes = 1440 then ' jour' else ' jours' end
    when p_minutes % 60 = 0 then 'Dans ' || p_minutes / 60 || ' h'
    else 'Dans ' || p_minutes || ' min'
  end
$$;

create or replace function public.send_due_event_rappels()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  with due as (
    select e.id, e.hotel_id, e.title, e.all_day, e.created_by_staff_id, r.minutes_before, o.occurrence_start
      from public.calendar_events e
      join public.calendar_event_rappels r on r.event_id = e.id
     cross join lateral public.calendar_occurrences(
             e.starts_at, e.ends_at, e.recurrence,
             now() - interval '15 minutes', now() + make_interval(mins => r.minutes_before) + interval '2 days') o
     where (e.recurrence is not null or e.ends_at > now() - interval '15 minutes')
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) <= now()
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) > now() - interval '15 minutes'
       and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = o.occurrence_start)
  ),
  marked as (
    insert into public.calendar_rappel_sends (event_id, minutes_before, occurrence_start)
    select id, minutes_before, occurrence_start from due
    on conflict do nothing
    returning event_id, minutes_before, occurrence_start
  ),
  fresh as (
    select due.* from due join marked m
      on m.event_id = due.id and m.minutes_before = due.minutes_before and m.occurrence_start = due.occurrence_start
  ),
  recipients as (
    select f.*, p.staff_id from fresh f join public.calendar_event_people p on p.event_id = f.id
    union
    select f.*, f.created_by_staff_id from fresh f
     where f.created_by_staff_id is not null
       and not exists (select 1 from public.calendar_event_people p where p.event_id = f.id)
  )
  insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
  select r.hotel_id, r.staff_id, 'event.soon',
         public.calendar_rappel_title(r.minutes_before, r.all_day) || ' : ' || r.title,
         'Le ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'DD/MM/YYYY')
           || case when r.all_day then '' else ' à ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'HH24:MI') end,
         '/calendar?date=' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'YYYY-MM-DD') || '&event=' || r.id
    from recipients r;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_event_rappels() from public, anon, authenticated;

-- the same job, now sending rappels (cron.schedule with an existing name replaces its command)
create extension if not exists pg_cron;
select cron.schedule('send-due-event-alerts', '*/5 * * * *', 'select public.send_due_event_rappels()');

-- 10. « Me le rappeler »: a personal reminder may point at an event (one occurrence) -------
alter table public.reminders
  add column if not exists event_id bigint references public.calendar_events (id) on delete set null,
  add column if not exists occurrence_start timestamptz;

drop policy if exists reminders_insert on public.reminders;
-- for oneself, or for a colleague by direction; linked only to an event one can see
create policy reminders_insert on public.reminders for insert to authenticated
  with check (
    created_by_staff_id = public.app_staff_id()
    and (staff_id = public.app_staff_id() or public.calendar_is_direction())
    and (event_id is null or public.calendar_event_visible(event_id))
  );
grant insert (staff_id, title, note, remind_at, event_id, occurrence_start) on public.reminders to authenticated;

-- 11. Live updates: an occurrence deleted on its own shows at once ---------------------------
-- (it only writes an exception). Before the app subscribes to it: a table missing from
-- the publication refuses the whole channel.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calendar_event_exceptions') then
    alter publication supabase_realtime add table public.calendar_event_exceptions;
  end if;
end $$;

-- Check after running:
--   select occurrence_start from public.calendar_occurrences('2027-01-31 10:00+01', '2027-01-31 11:00+01',
--     '{"freq":"month","count":4}', '2027-01-01', '2028-01-01');     -- 31/01, 31/03, 31/05, 31/07 (no 31 in Feb, Apr, Jun)
--   select public.calendar_rappel_at('2026-12-20 00:00+01', true, 4320);   -- 2026-12-17 08:00 +01
