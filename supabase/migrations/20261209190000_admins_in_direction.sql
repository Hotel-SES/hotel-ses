-- =====================================================================
-- MIGRATION: admins_in_direction
--
-- The fonction « Administrateur » (master) belongs to Direction (MANAGEMENT). Two admin
-- accounts created before services and fonctions were tied together (staff_job_offered)
-- were still filed under Réception and Service technique, so they received what is meant
-- for those services (events, whole-service groups). They move to Direction.
-- =====================================================================

update public.staff set department = 'MANAGEMENT'
where role = 'master' and department <> 'MANAGEMENT';
