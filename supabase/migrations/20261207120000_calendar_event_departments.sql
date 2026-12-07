-- =====================================================================
-- MIGRATION: services concerned by an event
--
--   calendar_event_departments   an event may list whole services, next to its people.
--                                Everyone in a listed service sees the event (read
--                                only, like a person concerned), is told when the
--                                service is added, and gets its rappels. Membership is
--                                read when it is needed: who joins the service later
--                                sees the event; who leaves it no longer does.
--
-- Rights stay those of 20261207100000: who may change an event decides its services.
-- calendar_event_save gains p_departments (last, default null: leave them as they are,
-- so the app deployed before this keeps saving) and returns the services added.
-- Re-runnable.
-- =====================================================================

-- 1. The table ------------------------------------------------------------------------
create table if not exists public.calendar_event_departments (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  department text not null,
  primary key (event_id, department)
);
create index if not exists idx_calendar_event_departments_department on public.calendar_event_departments (department);

-- a service added to an event is an open service of the event's hotel
create or replace function public.calendar_event_departments_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.calendar_events e join public.departments d on d.hotel_id = e.hotel_id
     where e.id = new.event_id and d.code = new.department and d.archived_at is null
  ) then
    raise exception 'Ce service n’existe pas ou est archivé.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists calendar_event_departments_guard on public.calendar_event_departments;
create trigger calendar_event_departments_guard before insert on public.calendar_event_departments
  for each row execute function public.calendar_event_departments_guard();

-- 2. Who sees an event: also everyone in a listed service --------------------------------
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
         or exists (select 1 from public.calendar_event_departments d where d.event_id = e.id and d.department = public.app_department())
       )
  )
$$;

drop policy if exists calendar_events_read on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated
  using (
    hotel_id = public.app_hotel_id()
    and (
      public.calendar_layer_readable(layer, department, created_by_staff_id)
      or exists (select 1 from public.calendar_event_people p where p.event_id = calendar_events.id and p.staff_id = public.app_staff_id())
      or exists (select 1 from public.calendar_event_departments d where d.event_id = calendar_events.id and d.department = public.app_department())
    )
  );

alter table public.calendar_event_departments enable row level security;
drop policy if exists calendar_event_departments_read on public.calendar_event_departments;
drop policy if exists calendar_event_departments_write on public.calendar_event_departments;
create policy calendar_event_departments_read on public.calendar_event_departments for select to authenticated
  using (public.calendar_event_visible(event_id));
create policy calendar_event_departments_write on public.calendar_event_departments for all to authenticated
  using (public.calendar_event_writable(event_id))
  with check (public.calendar_event_writable(event_id));

revoke all on public.calendar_event_departments from anon, authenticated;
grant select, insert, delete on public.calendar_event_departments to authenticated;

-- 3. Saving: the services with the people ----------------------------------------------
-- The return type changes, so the function is replaced (one transaction: no gap).
drop function if exists public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz);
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
  p_occurrence timestamptz default null,
  p_departments text[] default null
)
returns table (event_id bigint, added bigint[], added_departments text[])
language plpgsql
security invoker
set search_path = public
as $$
#variable_conflict use_column
declare
  v_id bigint;
  v_before bigint[];
  v_before_departments text[];
  v_old record;
begin
  if p_id is null then
    insert into public.calendar_events (layer, department, title, note, starts_at, ends_at, all_day, recurrence, status, channel)
    values (p_layer, p_department, btrim(p_title), nullif(btrim(p_note), ''), p_starts, p_ends, p_all_day, p_recurrence, p_status, p_channel)
    returning id into v_id;
    v_before := '{}';
    v_before_departments := '{}';
  else
    select e.starts_at, e.ends_at, e.all_day, e.recurrence into v_old from public.calendar_events e where e.id = p_id;
    if v_old is null then
      raise exception 'Événement introuvable, ou vous ne pouvez pas le modifier.' using errcode = '42501';
    end if;
    -- (one occurrence changed: those already told about the series are not told again)
    select coalesce(array_agg(staff_id), '{}') into v_before from public.calendar_event_people where calendar_event_people.event_id = p_id;
    select coalesce(array_agg(department), '{}') into v_before_departments from public.calendar_event_departments where calendar_event_departments.event_id = p_id;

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

  -- null: the caller does not know about services (the app before this); leave them
  if p_departments is not null then
    delete from public.calendar_event_departments d where d.event_id = v_id and not (d.department = any (p_departments));
    insert into public.calendar_event_departments (event_id, department)
    select v_id, s from unnest(p_departments) as s
    on conflict do nothing;
  end if;

  delete from public.calendar_event_rappels r where r.event_id = v_id and not (r.minutes_before = any (coalesce(p_rappels, '{}')));
  insert into public.calendar_event_rappels (event_id, minutes_before)
  select v_id, m from unnest(coalesce(p_rappels, '{}')) as m
  on conflict do nothing;

  return query
    select v_id,
           coalesce(array(select s from unnest(coalesce(p_people, '{}')) as s where not (s = any (v_before))), '{}'),
           coalesce(array(select distinct s from unnest(coalesce(p_departments, '{}')) as s where not (s = any (v_before_departments))), '{}');
end;
$$;
revoke all on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz, text[]) from public, anon;
grant execute on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz, text[]) to authenticated;

-- 4. Rappels: also to everyone (with an account) in a listed service ---------------------
-- To the people concerned and the services' members; to the author when nobody is listed.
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
    select f.*, s.id from fresh f
      join public.calendar_event_departments d on d.event_id = f.id
      join public.staff s on s.department = d.department and s.hotel_id = f.hotel_id and s.user_id is not null
    union
    select f.*, f.created_by_staff_id from fresh f
     where f.created_by_staff_id is not null
       and not exists (select 1 from public.calendar_event_people p where p.event_id = f.id)
       and not exists (select 1 from public.calendar_event_departments d where d.event_id = f.id)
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
