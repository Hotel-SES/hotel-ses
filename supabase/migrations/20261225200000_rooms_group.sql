-- « Chambres »: the réception, the gouvernance and the service technique together, kept by Maho like the other automatic groups
alter table public.conversations
  drop constraint conversations_automatic_check,
  add constraint conversations_automatic_check check (automatic in ('service', 'everyone', 'chefs', 'rooms'));

create or replace function public.belongs_to_group(p_automatic text, p_department text, p_staff public.staff)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_staff.is_active and p_staff.user_id is not null and case p_automatic
    when 'service' then p_staff.department = p_department
    when 'everyone' then true
    when 'chefs' then p_staff.is_supervisor or p_staff.app_role in ('rh', 'gm')
    when 'rooms' then p_staff.department in ('RECEPTION', 'HOUSEKEEPING', 'TECHNICAL')
  end, false)
$$;

update public.conversations c set automatic = 'rooms'
 where c.id in (select min(x.id) from public.conversations x
                 where x.kind = 'group' and x.department is null and x.name = 'Chambres' and x.automatic is null group by x.hotel_id);
insert into public.conversations (hotel_id, kind, name, automatic)
  select h.id, 'group', 'Chambres', 'rooms' from public.hotels h
  on conflict do nothing;
insert into public.conversation_members (conversation_id, staff_id)
  select c.id, s.id from public.conversations c join public.staff s on s.hotel_id = c.hotel_id
   where c.automatic = 'rooms' and public.belongs_to_group(c.automatic, c.department, s)
  on conflict do nothing;
