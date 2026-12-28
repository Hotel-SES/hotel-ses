create extension if not exists pg_cron;

select cron.schedule('send-due-event-alerts', '*/5 * * * *', 'select public.send_due_event_alerts()');
