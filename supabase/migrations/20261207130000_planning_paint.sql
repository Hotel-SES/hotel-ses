create or replace function public.planning_paint(
  p_staff bigint[],
  p_dates date[],
  p_kind text,
  p_start time default null,
  p_end time default null,
  p_absence text default null
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_cells integer;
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
  if p_kind = 'hours' and (p_start is null or p_end is null or p_start = p_end) then
    raise exception 'Horaires non valides.' using errcode = '22023';
  end if;
  if p_kind = 'absence' and p_absence not in ('leave', 'sick', 'other') then
    raise exception 'Motif non valide.' using errcode = '22023';
  end if;

  create temp table if not exists planning_paint_cells (staff_id bigint, d date) on commit drop;
  truncate planning_paint_cells;
  insert into planning_paint_cells select distinct s, d from unnest(p_staff, p_dates) as c(s, d);
  select count(*) into v_cells from planning_paint_cells;

  with hit as (
    select a.id, a.staff_id, a.starts_on, a.ends_on, a.kind, a.note from public.absences a
     where exists (select 1 from planning_paint_cells c where c.staff_id = a.staff_id and c.d between a.starts_on and a.ends_on)
  ),
  kept as (
    select h.id, h.staff_id, h.kind, h.note, g::date as d
      from hit h, generate_series(h.starts_on, h.ends_on, interval '1 day') g
     where not exists (select 1 from planning_paint_cells c where c.staff_id = h.staff_id and c.d = g::date)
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

  if p_kind in ('hours', 'off') then
    insert into public.shift_entries (staff_id, work_date, is_day_off, planned_start, planned_end, updated_at)
    select c.staff_id, c.d, p_kind = 'off',
           case when p_kind = 'hours' then p_start end, case when p_kind = 'hours' then p_end end, now()
      from planning_paint_cells c
    on conflict (staff_id, work_date) do update
       set is_day_off = excluded.is_day_off, planned_start = excluded.planned_start,
           planned_end = excluded.planned_end, updated_at = excluded.updated_at;
  elsif p_kind = 'usual' then
    update public.shift_entries e
       set is_day_off = false, planned_start = null, planned_end = null, updated_at = now()
      from planning_paint_cells c
     where e.staff_id = c.staff_id and e.work_date = c.d;
    delete from public.shift_entries e
     using planning_paint_cells c
     where e.staff_id = c.staff_id and e.work_date = c.d
       and e.actual_start is null and e.actual_end is null and e.note is null;
  else
    insert into public.absences (staff_id, starts_on, ends_on, kind)
    select staff_id, min(d), max(d), p_absence
      from (select c.*, c.d - (row_number() over (partition by c.staff_id order by c.d))::int as run from planning_paint_cells c) x
     group by staff_id, run;
  end if;

  return v_cells;
end;
$$;
revoke all on function public.planning_paint(bigint[], date[], text, time, time, text) from public, anon;
grant execute on function public.planning_paint(bigint[], date[], text, time, time, text) to authenticated;
