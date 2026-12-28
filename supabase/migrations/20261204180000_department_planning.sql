create or replace function public.app_chef_of(p_staff bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select me.is_supervisor and me.department = s.department
       from public.staff me
       join public.staff s on s.id = p_staff
      where me.user_id = auth.uid()),
    false)
$$;
revoke all on function public.app_chef_of(bigint) from public, anon;
grant execute on function public.app_chef_of(bigint) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['work_schedule', 'shift_entries', 'absences'] loop
    execute format('drop policy if exists hours_read on public.%I', t);
    execute format('drop policy if exists hours_write on public.%I', t);
    execute format($p$
      create policy hours_read on public.%I for select to authenticated using (
        public.app_role() in ('rh', 'gm', 'it', 'admin')
        or staff_id = public.app_staff_id()
        or public.app_chef_of(staff_id)
      )$p$, t);
    execute format($p$
      create policy hours_write on public.%I for all to authenticated
        using (public.app_role() in ('rh', 'admin') or public.app_chef_of(staff_id))
        with check (public.app_role() in ('rh', 'admin') or public.app_chef_of(staff_id))$p$, t);
  end loop;
end $$;

