create or replace function public.staff_admin_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  presence constant text[] := array['shift_status', 'is_present', 'last_clock_in', 'last_seen_at'];
begin
  if old.app_role = 'admin' and public.app_role() not in ('', 'admin')
     and (tg_op = 'DELETE' or (to_jsonb(new) - presence) is distinct from (to_jsonb(old) - presence)) then
    raise exception 'Seul un administrateur peut modifier ou retirer la fiche d’un administrateur.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.staff_admin_guard() from public, anon, authenticated;

drop trigger if exists staff_admin_guard on public.staff;
create trigger staff_admin_guard before update or delete on public.staff
  for each row execute function public.staff_admin_guard();
