-- =====================================================================
-- MIGRATION: event rappels are retried until the event starts
--
-- Before: a rappel whose moment had passed more than 15 minutes ago was never sent,
-- so a late or paused cron run lost it for good.
-- Now a due rappel is sent at the next run as long as its occurrence has not started
-- (a timed event: up to 15 minutes after its start; an all-day event: until the end
-- of its day). Each (event, rappel, occurrence) still goes out once
-- (calendar_rappel_sends).
--   * A rappel added after its moment had already passed is still not sent: rappels
--     now carry created_at, and a rappel is due only from its creation on. Existing
--     rappels get the time of this migration, so nothing old goes out at deploy.
--   * A rappel sent late says how long is really left (« Dans 3 h »), not the delay
--     it was set for (« Dans 1 jour »).
-- Re-runnable.
-- =====================================================================

alter table public.calendar_event_rappels add column if not exists created_at timestamptz not null default now();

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
    select e.id, e.hotel_id, e.title, e.all_day, e.created_by_staff_id, r.minutes_before, o.occurrence_start,
           public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) as rappel_at
      from public.calendar_events e
      join public.calendar_event_rappels r on r.event_id = e.id
     cross join lateral public.calendar_occurrences(
             e.starts_at, e.ends_at, e.recurrence,
             now() - interval '1 day', now() + make_interval(mins => r.minutes_before) + interval '2 days') o
     where (e.recurrence is not null or e.ends_at > now() - interval '1 day')
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) <= now()
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) >= r.created_at - interval '1 minute'
       and now() < case when e.all_day then o.occurrence_end else o.occurrence_start + interval '15 minutes' end
       and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = o.occurrence_start)
  ),
  marked as (
    insert into public.calendar_rappel_sends (event_id, minutes_before, occurrence_start)
    select id, minutes_before, occurrence_start from due
    on conflict do nothing
    returning event_id, minutes_before, occurrence_start
  ),
  fresh as (
    -- the delay the title speaks of: the one set, or, when sent late, what is really left
    select due.*,
           case
             when now() - due.rappel_at <= interval '15 minutes' then due.minutes_before
             else greatest(0, floor(extract(epoch from (due.occurrence_start - now())) / 60))::int
           end as minutes_left
      from due join marked m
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
         public.calendar_rappel_title(
           case
             when r.minutes_left = r.minutes_before or r.all_day then r.minutes_left
             when r.minutes_left >= 1440 then (r.minutes_left + 720) / 1440 * 1440
             when r.minutes_left >= 60 then (r.minutes_left + 30) / 60 * 60
             else r.minutes_left
           end, r.all_day) || ' : ' || r.title,
         'Le ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'DD/MM/YYYY')
           || case when r.all_day then '' else ' à ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'HH24:MI') end,
         '/calendar?date=' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'YYYY-MM-DD') || '&event=' || r.id
    from recipients r;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_event_rappels() from public, anon, authenticated;
