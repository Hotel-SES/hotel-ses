-- =====================================================================
-- MIGRATION: exact working hours, absences, and who is available
--
--   work_schedule  the usual week: per employee and weekday, a start and an end
--                  (no row = day off). An end before the start ends the next day.
--   shift_entries  one dated day when it differs from the usual week (other hours,
--                  or a day off), and the hours really worked. The later time clock
--                  (pointage) will write the same actual_* columns.
--   absences       leave, sickness or other, over a range of days.
--
-- Who reads: HR, management and the admin everything; an employee their own; a team
-- lead their service. HR and the admin write. Reception does not read any of it: it
-- gets "who can take this request" from first_available_staff(), which answers with
-- an employee number and nothing about why someone is away.
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.work_schedule (
  staff_id bigint not null references public.staff (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- ISO: 1 = lundi
  start_time time not null,
  end_time time not null,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  updated_at timestamptz not null default now(),
  primary key (staff_id, weekday),
  check (start_time <> end_time)
);

create table if not exists public.shift_entries (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  staff_id bigint not null references public.staff (id) on delete cascade,
  work_date date not null,
  -- planned for that day, when it is not the usual week: other hours, or a day off
  is_day_off boolean not null default false,
  planned_start time,
  planned_end time,
  -- really worked
  actual_start time,
  actual_end time,
  note text,
  updated_at timestamptz not null default now(),
  unique (staff_id, work_date),
  check ((planned_start is null) = (planned_end is null)),
  check ((actual_start is null) = (actual_end is null)),
  check (not (is_day_off and planned_start is not null))
);
create index if not exists idx_shift_entries_date on public.shift_entries (hotel_id, work_date);

create table if not exists public.absences (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  staff_id bigint not null references public.staff (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  kind text not null default 'leave' check (kind in ('leave', 'sick', 'other')),
  note text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists idx_absences_staff on public.absences (staff_id, starts_on, ends_on);
create index if not exists idx_absences_range on public.absences (hotel_id, starts_on, ends_on);

-- Rules: the same three for each table --------------------------------------
do $$
declare t text;
begin
  foreach t in array array['work_schedule', 'shift_entries', 'absences'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists hours_read on public.%I', t);
    execute format('drop policy if exists hours_write on public.%I', t);
    execute format($p$
      create policy hours_read on public.%I for select to authenticated using (
        public.app_role() in ('rh', 'gm', 'admin')
        or staff_id = public.app_staff_id()
        or (public.app_is_supervisor() and exists (
          select 1 from public.staff s where s.id = staff_id and s.department = public.app_department()
        ))
      )$p$, t);
    execute format($p$
      create policy hours_write on public.%I for all to authenticated
        using (public.app_role() in ('rh', 'admin'))
        with check (public.app_role() in ('rh', 'admin'))$p$, t);
  end loop;
end $$;

-- Is this employee on shift at that moment (hotel wall-clock time)? ------------
-- The dated day wins over the usual week. A night shift that started the day before
-- still counts until its end.
create or replace function public.staff_on_shift(p_staff bigint, p_at timestamp)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  clock time := p_at::time;
  day date;
  s time;
  e time;
  off boolean;
begin
  foreach day in array array[(p_at::date - 1), p_at::date] loop
    select coalesce(x.is_day_off, false),
           case when x.planned_start is not null then x.planned_start else w.start_time end,
           case when x.planned_start is not null then x.planned_end else w.end_time end
      into off, s, e
    from (select 1) one
    left join public.work_schedule w on w.staff_id = p_staff and w.weekday = extract(isodow from day)::int
    left join public.shift_entries x on x.staff_id = p_staff and x.work_date = day;

    if off or s is null then
      continue;
    end if;
    if day = p_at::date then
      if (s < e and clock >= s and clock < e) or (s > e and clock >= s) then
        return true;
      end if;
    elsif s > e and clock < e then
      return true; -- yesterday's night shift, not over yet
    end if;
  end loop;
  return false;
end $$;

-- The first employee of a service who can take a request now: present, not absent
-- today, and on shift. Someone with no hours on file yet counts on presence alone,
-- so a service whose hours are not entered keeps working as before.
create or replace function public.first_available_staff(p_department text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  with clock as (select (now() at time zone 'Africa/Tunis') as hotel_now)
  select s.id
  from public.staff s, clock
  where s.department = p_department
    and s.is_present
    and not exists (
      select 1 from public.absences a
      where a.staff_id = s.id and clock.hotel_now::date between a.starts_on and a.ends_on
    )
    and (
      not exists (select 1 from public.work_schedule w where w.staff_id = s.id)
      or public.staff_on_shift(s.id, clock.hotel_now)
    )
  order by s.id
  limit 1
$$;

revoke all on function public.staff_on_shift(bigint, timestamp) from public, anon;
revoke all on function public.first_available_staff(text) from public, anon;
grant execute on function public.staff_on_shift(bigint, timestamp) to authenticated, service_role;
grant execute on function public.first_available_staff(text) to authenticated, service_role;

-- Live updates for the calendar
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['work_schedule', 'shift_entries', 'absences'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
