-- Calendar v2, second step: the old event alerts go, now that the app using them is replaced
-- (a9c918a, live on 2026-12-07). Re-runnable.

-- 1. Alerts saved by the old app after 20261207100000 become rappels, as that migration did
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

-- 2. The old objects
drop trigger if exists calendar_events_rearm on public.calendar_events;
drop function if exists public.calendar_events_rearm();
drop table if exists public.calendar_event_alerts;  -- its trigger calendar_event_alerts_arm goes with it
drop function if exists public.calendar_event_alerts_arm();
drop function if exists public.send_due_event_alerts();
drop function if exists public.calendar_event_save(bigint, text, text, text, text, timestamptz, timestamptz, boolean, bigint[], smallint[]);
drop function if exists public.calendar_alert_at(timestamptz, boolean, smallint);
