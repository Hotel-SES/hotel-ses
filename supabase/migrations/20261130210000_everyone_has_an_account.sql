alter table public.staff drop constraint if exists staff_app_role_check;
alter table public.staff
  add constraint staff_app_role_check
  check (app_role in ('reception', 'rh', 'gm', 'admin', 'it', 'maintenance', 'housekeeping', 'staff'));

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
