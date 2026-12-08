-- =====================================================================
-- MIGRATION: the planning only changes what the person saw (stale saves)
--
-- Two people can plan the same days: HR and a chef de service, or one person on two
-- devices. A save states what its screen showed of what it changes, and is applied
-- only where that still holds, inside the same transaction as the write; the rest is
-- left as it is and returned, so the screen says so and loads the current planning
-- (lib/server/clash.ts, app/schedule-actions.ts). Nothing is overwritten silently.
--
--   planning_paint(…, p_seen)        the paint palette, with what each cell showed.
--     p_seen[i] (jsonb, one per cell, in the order of p_staff / p_dates):
--       off       the day's own plan was a day off
--       start/end the day's own other hours ("HH:MM"), or null
--       absences  the ids of the absences over that day, [] when none
--     Returns the cells left alone (skipped_staff, skipped_date). The cells still as
--     seen take the value painted, exactly as planning_paint without p_seen.
--   planning_copy_week(p_from, p_targets, p_seen)
--     gives p_targets the usual week of p_from. p_seen: the usual weeks shown, rows of
--     {staff_id, weekday, start, end} for p_from and every target. A target whose week
--     changed since is left alone and returned; when p_from's week changed, nothing is
--     copied and p_from alone is returned.
--
-- Only adds: planning_paint without p_seen stays for the app deployed now; drop it in a
-- later migration once this app is live. Both run as the caller: the row rules of
-- 20261207170000 decide (planning.edit, or a chef their own service). Re-runnable.
-- =====================================================================

create or replace function public.planning_paint(
  p_staff bigint[],
  p_dates date[],
  p_kind text,
  p_start time,
  p_end time,
  p_absence text,
  p_seen jsonb
)
returns table (skipped_staff bigint, skipped_date date)
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_kind not in ('hours', 'off', 'usual', 'absence') then
    raise exception 'Valeur non valide.' using errcode = '22023';
  end if;
  if coalesce(array_length(p_staff, 1), 0) = 0 or array_length(p_staff, 1) <> array_length(p_dates, 1) then
    raise exception 'Aucun jour choisi.' using errcode = '22023';
  end if;
  if array_length(p_staff, 1) > 1000 then
    raise exception 'Au plus 1000 jours à la fois.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_seen) is distinct from 'array' or jsonb_array_length(p_seen) <> array_length(p_staff, 1) then
    raise exception 'Il manque ce que l’écran montrait.' using errcode = '22023';
  end if;
  if p_kind = 'hours' and (p_start is null or p_end is null or p_start = p_end) then
    raise exception 'Horaires non valides.' using errcode = '22023';
  end if;
  if p_kind = 'absence' and p_absence not in ('leave', 'sick', 'other') then
    raise exception 'Motif non valide.' using errcode = '22023';
  end if;

  -- its own name: planning_paint without p_seen keeps its table, of another shape
  create temp table if not exists planning_seen_cells (
    staff_id bigint, d date, seen_off boolean, seen_start time, seen_end time, seen_absences bigint[], stale boolean not null default false
  ) on commit drop;
  truncate planning_seen_cells;
  insert into planning_seen_cells (staff_id, d, seen_off, seen_start, seen_end, seen_absences)
  select distinct on (c.s, c.d) c.s, c.d, coalesce((j.v->>'off')::boolean, false), (j.v->>'start')::time, (j.v->>'end')::time,
         array(select x::bigint from jsonb_array_elements_text(coalesce(j.v->'absences', '[]'::jsonb)) x order by 1)
    from unnest(p_staff, p_dates) with ordinality as c(s, d, i)
    join jsonb_array_elements(p_seen) with ordinality as j(v, i) on j.i = c.i
   order by c.s, c.d, c.i;

  -- 1. lock what the cells show, so nobody changes it between the check and the write
  perform 1 from public.shift_entries e join planning_seen_cells c on e.staff_id = c.staff_id and e.work_date = c.d for update of e;
  perform 1 from public.absences a
   where exists (select 1 from planning_seen_cells c where c.staff_id = a.staff_id and c.d between a.starts_on and a.ends_on)
     for update;

  -- 2. cells no longer as seen: the day's own plan (none = no row, or a row with only
  --    hours worked or a note) or the absences over it changed since
  update planning_seen_cells c set stale = true
   where not coalesce(
           (select e.is_day_off = c.seen_off and e.planned_start is not distinct from c.seen_start and e.planned_end is not distinct from c.seen_end
              from public.shift_entries e where e.staff_id = c.staff_id and e.work_date = c.d),
           not c.seen_off and c.seen_start is null and c.seen_end is null)
      or array(select a.id from public.absences a where a.staff_id = c.staff_id and c.d between a.starts_on and a.ends_on order by a.id) <> c.seen_absences;
  return query select c.staff_id, c.d from planning_seen_cells c where c.stale;
  delete from planning_seen_cells where stale;

  -- 3. the day's own plan. Rows that existed are locked; the conditions also hold back a
  --    row created for a cell since the check, which is then left alone and returned.
  if p_kind in ('hours', 'off') then
    with done as (
      insert into public.shift_entries as e (staff_id, work_date, is_day_off, planned_start, planned_end, updated_at)
      select c.staff_id, c.d, p_kind = 'off',
             case when p_kind = 'hours' then p_start end, case when p_kind = 'hours' then p_end end, now()
        from planning_seen_cells c
      on conflict (staff_id, work_date) do update
         set is_day_off = excluded.is_day_off, planned_start = excluded.planned_start,
             planned_end = excluded.planned_end, updated_at = excluded.updated_at
       where exists (select 1 from planning_seen_cells c
                      where c.staff_id = e.staff_id and c.d = e.work_date and e.is_day_off = c.seen_off
                        and e.planned_start is not distinct from c.seen_start and e.planned_end is not distinct from c.seen_end)
      returning e.staff_id, e.work_date
    )
    update planning_seen_cells c set stale = true
     where not exists (select 1 from done where done.staff_id = c.staff_id and done.work_date = c.d);
  elsif p_kind = 'usual' then
    update public.shift_entries e
       set is_day_off = false, planned_start = null, planned_end = null, updated_at = now()
      from planning_seen_cells c
     where e.staff_id = c.staff_id and e.work_date = c.d and e.is_day_off = c.seen_off
       and e.planned_start is not distinct from c.seen_start and e.planned_end is not distinct from c.seen_end;
    -- a row still holding another plan came after the check: left alone
    update planning_seen_cells c set stale = true
     where exists (select 1 from public.shift_entries e where e.staff_id = c.staff_id and e.work_date = c.d and (e.is_day_off or e.planned_start is not null));
  end if;
  return query select c.staff_id, c.d from planning_seen_cells c where c.stale;
  delete from planning_seen_cells where stale;

  if p_kind = 'usual' then
    -- a day left with nothing of its own goes
    delete from public.shift_entries e
     using planning_seen_cells c
     where e.staff_id = c.staff_id and e.work_date = c.d
       and not e.is_day_off and e.planned_start is null
       and e.actual_start is null and e.actual_end is null and e.note is null;
  end if;

  -- 4. absences over painted days, only those the screen showed: cut around them (the
  --    rest of each keeps its kind and note)
  with hit as (
    select a.id, a.staff_id, a.starts_on, a.ends_on, a.kind, a.note from public.absences a
     where exists (select 1 from planning_seen_cells c where c.staff_id = a.staff_id and c.d between a.starts_on and a.ends_on and a.id = any(c.seen_absences))
  ),
  kept as (
    select h.id, h.staff_id, h.kind, h.note, g::date as d
      from hit h, generate_series(h.starts_on, h.ends_on, interval '1 day') g
     where not exists (select 1 from planning_seen_cells c where c.staff_id = h.staff_id and c.d = g::date)
  ),
  runs as (
    select id, staff_id, kind, note, min(d) as starts_on, max(d) as ends_on
      from (select k.*, k.d - (row_number() over (partition by k.id order by k.d))::int as run from kept k) x
     group by id, staff_id, kind, note, run
  ),
  gone as (
    delete from public.absences a using hit where a.id = hit.id returning a.id
  )
  insert into public.absences (staff_id, starts_on, ends_on, kind, note)
  select staff_id, starts_on, ends_on, kind, note from runs;

  -- 5. an absence painted: one per run of consecutive days applied
  if p_kind = 'absence' then
    insert into public.absences (staff_id, starts_on, ends_on, kind)
    select x.staff_id, min(x.d), max(x.d), p_absence
      from (select c.staff_id, c.d, c.d - (row_number() over (partition by c.staff_id order by c.d))::int as run from planning_seen_cells c) x
     group by x.staff_id, x.run;
  end if;
end;
$$;
revoke all on function public.planning_paint(bigint[], date[], text, time, time, text, jsonb) from public, anon;
grant execute on function public.planning_paint(bigint[], date[], text, time, time, text, jsonb) to authenticated;

create or replace function public.planning_copy_week(
  p_from bigint,
  p_targets bigint[],
  p_seen jsonb
)
returns table (skipped_staff bigint)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_people bigint[] := array(select distinct x from unnest(p_from || p_targets) x where x is not null);
begin
  if p_from is null or coalesce(array_length(p_targets, 1), 0) = 0 or p_from = any(p_targets) then
    raise exception 'Choisissez au moins un employé.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_seen) is distinct from 'array' then
    raise exception 'Il manque ce que l’écran montrait.' using errcode = '22023';
  end if;

  -- lock the weeks involved, so nobody changes them between the check and the write
  perform 1 from public.work_schedule w where w.staff_id = any(v_people) for update;

  create temp table if not exists planning_seen_week (staff_id bigint) on commit drop;
  truncate planning_seen_week;
  -- the people whose week differs from what the screen showed (a day added, gone or other hours)
  insert into planning_seen_week
  select distinct coalesce(w.staff_id, s.staff_id)
    from (select * from public.work_schedule where staff_id = any(v_people)) w
    full join (select * from jsonb_to_recordset(p_seen) as r(staff_id bigint, weekday int, start time, "end" time) where r.staff_id = any(v_people)) s
      on s.staff_id = w.staff_id and s.weekday = w.weekday
   where w.staff_id is null or s.staff_id is null or w.start_time <> s.start or w.end_time <> s."end";

  -- the week copied is not the one shown: copy nothing
  if exists (select 1 from planning_seen_week where staff_id = p_from) then
    return query select p_from;
    return;
  end if;

  delete from public.work_schedule w
   where w.staff_id = any(p_targets) and not exists (select 1 from planning_seen_week s where s.staff_id = w.staff_id);
  insert into public.work_schedule (staff_id, weekday, start_time, end_time, updated_at)
  select t, w.weekday, w.start_time, w.end_time, now()
    from unnest(p_targets) t, public.work_schedule w
   where w.staff_id = p_from and not exists (select 1 from planning_seen_week s where s.staff_id = t);

  return query select s.staff_id from planning_seen_week s;
end;
$$;
revoke all on function public.planning_copy_week(bigint, bigint[], jsonb) from public, anon;
grant execute on function public.planning_copy_week(bigint, bigint[], jsonb) to authenticated;
