do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'departments' and column_name = 'receives_requests'
  ) then
    alter table public.departments add column receives_requests boolean not null default false;
    update public.departments set receives_requests = true
    where code in ('TECHNICAL', 'HOUSEKEEPING', 'FOOD_AND_BEVERAGE', 'CONCIERGE', 'SECURITY');
  end if;
end $$;

revoke insert, update on public.departments from anon, authenticated;
grant insert (code, name, icon, description, head_of_department) on public.departments to authenticated;
grant update (name, icon, description, head_of_department, updated_at) on public.departments to authenticated;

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

