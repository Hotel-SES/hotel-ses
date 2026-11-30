-- =====================================================================
-- MIGRATION: remove `profiles`
--
-- Accounts live on the employee record (staff) since platform steps 1 and 2. The
-- table `profiles` and the trigger that copied it onto staff were kept only while the
-- previous release, which read it, was still being served. The release that reads
-- staff is in service since 2026-11-30, and every row of profiles is on an employee.
--
-- This one removes things and cannot be undone. It refuses to run if an account in
-- profiles is not on an employee record. Re-runnable.
-- =====================================================================

do $$
begin
  if to_regclass('public.profiles') is null then
    return; -- already removed
  end if;
  if exists (
    select 1 from public.profiles p
    where not exists (select 1 from public.staff s where s.user_id = p.id)
  ) then
    raise exception 'An account in profiles is not on an employee record: run scripts/one_account_per_person.mjs first.';
  end if;
end $$;

drop trigger if exists profiles_mirror on public.profiles;
drop function if exists public.profiles_mirror_to_staff();
drop table if exists public.profiles;
