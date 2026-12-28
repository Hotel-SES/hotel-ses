-- Requests are taken by hand since 20261210190000_requests_taken_by_hand.sql; the app
-- live since then no longer calls first_available_staff. Re-runnable.

drop function if exists public.first_available_staff(text);

-- Check after running:
--   select count(*) from pg_proc where proname = 'first_available_staff';   -- 0
