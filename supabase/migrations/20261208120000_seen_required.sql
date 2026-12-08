-- =====================================================================
-- MIGRATION: « as seen » is required; the versions without it go
--
-- 20261208110000–110300 added the seen check beside the old behaviour, so the app then
-- deployed kept working. The app that sends what the screen showed is live (b2aa146), so:
--   planning_paint(…) without p_seen          dropped (planning_paint(…, p_seen) stays)
--   set_role_rights(p_role, p_capabilities)   dropped (set_role_rights(…, p_seen) stays)
--   calendar_event_save(…, p_seen)            an edit (p_id given) without p_seen is refused
--                    instead of saved unchecked. A new event (p_id null) needs none.
-- Nothing else calls them (checked 08/12/2026: app, functions, cron jobs).
-- =====================================================================

drop function if exists public.planning_paint(bigint[], date[], text, time, time, text);
drop function if exists public.set_role_rights(text, text[]);

-- calendar_event_save: as 20261208110000, the seen check no longer optional on an edit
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
    -- an edit applies only to the event as the editor loaded it
    if p_seen is null then
      raise exception 'Événement non valide : rechargez la page.' using errcode = '22023';
    end if;
    -- gone, not the caller's to change, or changed since: nothing written, no row returned
    if not coalesce(public.calendar_event_as_seen(p_id, p_seen), false) then
      return;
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
      if exists (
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
