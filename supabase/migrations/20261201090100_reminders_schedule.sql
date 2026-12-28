create extension if not exists pg_cron;

select cron.schedule('send-due-reminders', '* * * * *', 'select public.send_due_reminders()');
