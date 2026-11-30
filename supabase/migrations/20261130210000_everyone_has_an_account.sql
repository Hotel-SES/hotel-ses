-- =====================================================================
-- MIGRATION: every employee has an account
--
-- Until now any signed-in account could read every table through the API, which was
-- fine while accounts were a handful of front-desk, HR and management users. With one
-- account per employee (a waiter, a security officer…), reading follows the role:
--
--   staff (new)   the basic access role: one's own calendar, nothing about rooms,
--                 requests or guests
--   rooms         the roles that work on rooms or requests, and the IT manager
--                 (room numbers in the activity log)
--   requests      reception, HR, management, admin: all; the team roles: their service
--   guests        reception, HR, management, admin
--   staff list    everyone (names and services: the hotel's directory)
--   services      everyone
--
-- The roles that existed before (reception, rh, gm, admin) read exactly what they
-- did. Re-runnable.
-- =====================================================================

-- 1. The basic access role ---------------------------------------------------
alter table public.staff drop constraint if exists staff_app_role_check;
alter table public.staff
  add constraint staff_app_role_check
  check (app_role in ('reception', 'rh', 'gm', 'admin', 'it', 'maintenance', 'housekeeping', 'staff'));

-- 2. Reading by role ----------------------------------------------------------
drop policy if exists acct_read_rooms on public.rooms;
drop policy if exists platform_read_rooms on public.rooms;
create policy platform_read_rooms on public.rooms for select to authenticated
  using (public.app_role() in ('reception', 'rh', 'gm', 'admin', 'maintenance', 'housekeeping', 'it'));

drop policy if exists acct_read_residents on public.residents;
drop policy if exists platform_read_residents on public.residents;
create policy platform_read_residents on public.residents for select to authenticated
  using (public.app_role() in ('reception', 'rh', 'gm', 'admin'));

drop policy if exists acct_read_reclamations on public.reclamations;
drop policy if exists platform_read_reclamations on public.reclamations;
create policy platform_read_reclamations on public.reclamations for select to authenticated
  using (
    public.app_role() in ('reception', 'rh', 'gm', 'admin')
    or (public.app_role() = 'maintenance' and department = 'TECHNICAL')
    or (public.app_role() = 'housekeeping' and department = 'HOUSEKEEPING')
  );
