-- =====================================================================
-- MIGRATION: an event is changed or deleted only as the person saw it
--
--   calendar_event_as_seen(id, seen)   locks the event's row and says whether it still
--                    holds what the screen showed: its own columns that the editor
--                    writes (layer, service, title, note, first start and end, all day,
--                    recurrence, status, channel) and the sets it rewrites (people,
--                    services, rappels). Null: the event is gone, or the caller may not
--                    change it.
--   calendar_event_save(…, p_seen)     p_seen given: changes nothing and returns no row
--                    when the event is no longer as seen, or when the occurrence to change
--                    was deleted or changed since (an exception exists for it).
--   calendar_event_delete(id, seen, occurrence)   deletes the event, or on a series that
--                    one occurrence (an exception); false, and nothing deleted, when the
--                    event is no longer as seen, or the occurrence is already gone.
--
-- Why in the database: the editor rewrites the event and its people, services and rappels
-- in one call. A check made by the app before the call could pass, then another save land
-- in between. Here the row is locked first, so a second save or delete of the same event
-- waits, then compares against what the first one wrote (each statement of the function
-- reads the latest committed data). Why the fields, not updated_at: the screen already has
-- every one of them (lib/server/agenda.ts), and a change to one of them is exactly what a
-- save would overwrite. The app says why and shows the current version (lib/server/clash.ts).
--
-- `security invoker`: the row rules apply as for the app's own writes. The lock (FOR
-- UPDATE) also needs the update rule, so an event the caller may not change reads as gone.
--
-- Zero downtime: p_seen is last with default null, and null skips the check, so the app
-- deployed now (which does not send it) keeps saving as before. The save is replaced in one
-- transaction (the new parameter makes a new signature). calendar_event_delete only adds.
-- Re-runnable. Applied with `supabase db push --remote` (README, Database).
-- =====================================================================

-- 1. Still as seen ---------------------------------------------------------------------
-- `seen` (jsonb): the columns by name, as the app loaded them (timestamps as ISO, recurrence
-- as stored), and people (staff ids), departments (codes), rappels (minutes) as arrays.
create or replace function public.calendar_event_as_seen(p_id bigint, p_seen jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  e public.calendar_events;
begin
  -- locked until the caller's transaction ends: a concurrent save of this event waits here
  select * into e from public.calendar_events c where c.id = p_id for update;
  if not found then
    return null;
  end if;
  return (e.layer, e.department, e.title, e.note, e.starts_at, e.ends_at, e.all_day, e.recurrence, e.status, e.channel)
         is not distinct from
         (p_seen ->> 'layer', p_seen ->> 'department', p_seen ->> 'title', p_seen ->> 'note',
          (p_seen ->> 'starts_at')::timestamptz, (p_seen ->> 'ends_at')::timestamptz, (p_seen ->> 'all_day')::boolean,
          nullif(p_seen -> 'recurrence', 'null'::jsonb), p_seen ->> 'status', p_seen ->> 'channel')
     -- the sets in any order (a missing key reads as empty)
     and array(select p.staff_id from public.calendar_event_people p where p.event_id = p_id order by 1)
         = array(select s::bigint from jsonb_array_elements_text(coalesce(p_seen -> 'people', '[]')) as s order by 1)
     and array(select d.department from public.calendar_event_departments d where d.event_id = p_id order by 1)
         = array(select s from jsonb_array_elements_text(coalesce(p_seen -> 'departments', '[]')) as s order by 1)
     and array(select r.minutes_before from public.calendar_event_rappels r where r.event_id = p_id order by 1)
         = array(select s::integer from jsonb_array_elements_text(coalesce(p_seen -> 'rappels', '[]')) as s order by 1);
end;
$$;
revoke all on function public.calendar_event_as_seen(bigint, jsonb) from public, anon;
grant execute on function public.calendar_event_as_seen(bigint, jsonb) to authenticated;

-- 2. Saving: only what was seen ----------------------------------------------------------
-- As 20261207120000, plus p_seen. The event's row is now locked before anything is read,
-- with or without p_seen, so two saves of one event no longer interleave.
drop function if exists public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz, text[]);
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
  p_departments text[] default null,
  p_seen jsonb default null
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
    if p_seen is not null then
      -- gone, not the caller's to change, or changed since: nothing written, no row returned
      if not coalesce(public.calendar_event_as_seen(p_id, p_seen), false) then
        return;
      end if;
    end if;
    select e.starts_at, e.ends_at, e.all_day, e.recurrence into v_old from public.calendar_events e where e.id = p_id for update;
    if not found then
      raise exception 'Événement introuvable, ou vous ne pouvez pas le modifier.' using errcode = '42501';
    end if;
    -- (one occurrence changed: those already told about the series are not told again)
    select coalesce(array_agg(staff_id), '{}') into v_before from public.calendar_event_people where calendar_event_people.event_id = p_id;
    select coalesce(array_agg(department), '{}') into v_before_departments from public.calendar_event_departments where calendar_event_departments.event_id = p_id;

    if p_scope = 'one' and v_old.recurrence is not null then
      -- the occurrence was deleted or changed (detached) since the screen showed it
      if p_seen is not null and exists (
        select 1 from public.calendar_event_exceptions x where x.event_id = p_id and x.occurrence_start = p_occurrence
      ) then
        return;
      end if;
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

  -- null: the caller does not know about services (the app before 20261207120000); leave them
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
revoke all on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz, text[], jsonb) from public, anon;
grant execute on function public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, jsonb, bigint[], integer[], text, text, text, timestamptz, text[], jsonb) to authenticated;

-- 3. Deleting: only what was seen --------------------------------------------------------
-- p_occurrence given on a series: that occurrence only (an exception, as the app wrote it
-- before); otherwise the event, with its people, rappels and changed occurrences (cascade).
-- False when the event is gone, not the caller's, changed since, or the occurrence was
-- already deleted or changed: the app then says which (lib/server/clash.ts).
create or replace function public.calendar_event_delete(p_id bigint, p_seen jsonb, p_occurrence timestamptz default null)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not coalesce(public.calendar_event_as_seen(p_id, p_seen), false) then
    return false;
  end if;
  -- as seen, so its recurrence is the one the screen showed
  if p_occurrence is not null and exists (select 1 from public.calendar_events e where e.id = p_id and e.recurrence is not null) then
    insert into public.calendar_event_exceptions (event_id, occurrence_start) values (p_id, p_occurrence) on conflict do nothing;
    return found;
  end if;
  delete from public.calendar_events e where e.id = p_id;
  return found;
end;
$$;
revoke all on function public.calendar_event_delete(bigint, jsonb, timestamptz) from public, anon;
grant execute on function public.calendar_event_delete(bigint, jsonb, timestamptz) to authenticated;
