-- =====================================================================
-- MIGRATION: which services receive requests
--
--   departments.receives_requests   offered in the request forms, and given a problem
--                                    list on « Listes »
--   set_department_receives_requests(code, on)   the switch on « Listes »: IT manager
--                                    and admin only
--
-- Until now the five services of the forms were fixed in the app's code. They are
-- switched on here, once, when the column is created; after that the hotel decides.
-- HR and the admin keep editing a service's name, icon and description (/staff/services),
-- but not this switch: the column is left out of what they may write.
-- A new or moved request must name a service that receives requests (trigger); the
-- requests a service already has stay as they are when it is switched off.
-- Only adds; re-runnable.
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'departments' and column_name = 'receives_requests'
  ) then
    alter table public.departments add column receives_requests boolean not null default false;
    -- the services the forms offered so far (lib/constants.ts DISPATCH_DEPARTMENTS)
    update public.departments set receives_requests = true
    where code in ('TECHNICAL', 'HOUSEKEEPING', 'FOOD_AND_BEVERAGE', 'CONCIERGE', 'SECURITY');
  end if;
end $$;

-- HR and admin write every column but the switch (their row rules stay acct_write_departments)
revoke insert, update on public.departments from anon, authenticated;
grant insert (code, name, icon, description, head_of_department) on public.departments to authenticated;
grant update (name, icon, description, head_of_department, updated_at) on public.departments to authenticated;

-- The switch: IT manager and admin, in their own hotel. Returns false for an unknown service.
create or replace function public.set_department_receives_requests(p_code text, p_receives boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare found_it boolean;
begin
  if public.app_role() not in ('it', 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.departments set receives_requests = p_receives, updated_at = now()
  where code = p_code and hotel_id = public.app_hotel_id();
  get diagnostics found_it = row_count;
  return found_it;
end $$;
revoke all on function public.set_department_receives_requests(text, boolean) from public, anon;
grant execute on function public.set_department_receives_requests(text, boolean) to authenticated;

-- A request is created in, or moved to, a service that receives requests
create or replace function public.reclamation_service_receives()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.department is distinct from old.department then
    if not exists (select 1 from public.departments d where d.code = new.department and d.receives_requests) then
      raise exception 'Le service % ne reçoit pas de demandes.', new.department using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists reclamations_service_receives on public.reclamations;
create trigger reclamations_service_receives
  before insert or update of department on public.reclamations
  for each row execute function public.reclamation_service_receives();

-- Check after running:
--   select code, name, receives_requests from public.departments order by id;   -- 5 true
--   select has_column_privilege('authenticated', 'public.departments', 'receives_requests', 'UPDATE');   -- false
