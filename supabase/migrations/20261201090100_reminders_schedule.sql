-- =====================================================================
-- MIGRATION: send due reminders every minute (pg_cron)
--
-- Enables pg_cron and schedules send_due_reminders() (previous migration) every
-- minute. Kept apart so the reminders table can be built where pg_cron is missing
-- (local tests). Scheduling under the same name replaces the job: re-runnable.
-- =====================================================================

create extension if not exists pg_cron;

select cron.schedule('send-due-reminders', '* * * * *', 'select public.send_due_reminders()');
