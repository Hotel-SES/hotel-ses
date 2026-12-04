-- =====================================================================
-- MIGRATION: send due event alerts every 5 minutes (pg_cron)
--
-- Schedules send_due_event_alerts() (previous migration), like the reminders
-- (20261201090100_reminders_schedule.sql). Alerts fall at 8:00 or an hour before an
-- early event, so 5 minutes is close enough. Scheduling under the same name replaces
-- the job: re-runnable.
-- =====================================================================

create extension if not exists pg_cron;

select cron.schedule('send-due-event-alerts', '*/5 * * * *', 'select public.send_due_event_alerts()');
