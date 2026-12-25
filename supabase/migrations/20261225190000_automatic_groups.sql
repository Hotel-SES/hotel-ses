-- Groups Maho keeps by itself: one per service of two people or more, « Annonces » for all
-- staff, « Chefs de service » for the chefs, HR and the direction. Their people follow
-- Personnel; nobody deletes or renames them, nor leaves the one they belong to.
alter table public.conversations
  add column if not exists automatic text check (automatic in ('service', 'everyone', 'chefs')),
  add constraint conversations_automatic_shape check (automatic is null or (kind = 'group' and (automatic = 'service') = (department is not null)));
create unique index if not exists conversations_one_automatic on public.conversations (hotel_id, automatic, coalesce(department, '')) where automatic is not null;

create or replace function public.belongs_to_group(p_automatic text, p_department text, p_staff public.staff)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_staff.is_active and p_staff.user_id is not null and case p_automatic
    when 'service' then p_staff.department = p_department
    when 'everyone' then true
    when 'chefs' then p_staff.is_supervisor or p_staff.app_role in ('rh', 'gm')
  end, false)
$$;

-- « Annonces »: read by all, written by the direction, HR, the admin and the chefs
create or replace function public.can_write_in(p_automatic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_automatic is distinct from 'everyone' or public.app_can('groups.manage') or public.app_is_supervisor()
$$;

create or replace function public.staff_follow_groups()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_group bigint;
begin
  if tg_op = 'UPDATE' then
    delete from public.conversation_members m using public.conversations c
     where m.conversation_id = c.id and m.staff_id = new.id and c.automatic is not null and c.hotel_id = old.hotel_id
       and public.belongs_to_group(c.automatic, c.department, old)
       and not (c.hotel_id = new.hotel_id and public.belongs_to_group(c.automatic, c.department, new));
  end if;

  -- a service gets its group with its second person
  if public.belongs_to_group('service', new.department, new)
     and (select count(*) from public.staff s where s.hotel_id = new.hotel_id and public.belongs_to_group('service', new.department, s)) >= 2 then
    insert into public.conversations (hotel_id, kind, name, department, automatic)
      select d.hotel_id, 'group', left(d.name, 80), d.code, 'service' from public.departments d
       where d.hotel_id = new.hotel_id and d.code = new.department
      on conflict do nothing
      returning id into v_group;
    if v_group is not null then
      insert into public.conversation_members (conversation_id, staff_id)
        select v_group, s.id from public.staff s
         where s.hotel_id = new.hotel_id and public.belongs_to_group('service', new.department, s)
        on conflict do nothing;
    end if;
  end if;

  insert into public.conversation_members (conversation_id, staff_id)
    select c.id, new.id from public.conversations c
     where c.hotel_id = new.hotel_id and c.automatic is not null and public.belongs_to_group(c.automatic, c.department, new)
    on conflict do nothing;
  return null;
end $$;
drop trigger if exists staff_follow_groups on public.staff;
create trigger staff_follow_groups after insert or update of is_active, app_role, hotel_id, department, is_supervisor, user_id on public.staff
  for each row execute function public.staff_follow_groups();

create or replace function public.department_names_group()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set name = left(new.name, 80)
   where hotel_id = new.hotel_id and automatic = 'service' and department = new.code;
  return null;
end $$;
drop trigger if exists department_names_group on public.departments;
create trigger department_names_group after update of name on public.departments
  for each row when (new.name is distinct from old.name) execute function public.department_names_group();

create or replace function public.automatic_group_stays()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.automatic is distinct from old.automatic then
    raise exception 'Ce groupe est géré par Maho : il ne se supprime pas.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists automatic_group_stays on public.conversations;
create trigger automatic_group_stays before delete or update of automatic on public.conversations
  for each row when (old.automatic is not null) execute function public.automatic_group_stays();

-- messages, new meetings and plans all write a line: one check for the three (a planned meeting's start is open to every member)
create or replace function public.message_may_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and not (new.kind = 'meeting' and exists (select 1 from public.meetings m where m.id = new.meeting_id and m.event_id is not null))
     and not public.can_write_in((select c.automatic from public.conversations c where c.id = new.conversation_id)) then
    raise exception 'Seuls la direction, les RH et les chefs de service écrivent dans ce groupe.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists message_may_write on public.messages;
create trigger message_may_write before insert on public.messages
  for each row execute function public.message_may_write();

create or replace function public.leave_conversation(p_conversation bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    raise exception 'This conversation cannot be left';
  end if;
  if exists (
    select 1 from public.conversations c join public.staff s on s.id = public.app_staff_id()
     where c.id = p_conversation and public.belongs_to_group(c.automatic, c.department, s)
  ) then
    raise exception 'Vous faites partie de ce groupe d’office. Vous pouvez le mettre en sourdine.' using errcode = '42501';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and staff_id = public.app_staff_id();
end $$;

-- the chef of a service adds guests of any service to its automatic group: its own people are already in it
create or replace function public.add_conversation_members(p_conversation bigint, p_members bigint[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_group public.conversations;
begin
  select * into v_group from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  perform public.group_people_check(v_group.department, case when v_group.automatic = 'service' then '{}' else p_members end);
  insert into public.conversation_members (conversation_id, staff_id)
  select p_conversation, s.id from public.staff s where s.id = any (p_members) and s.user_id is not null
  on conflict do nothing;
end $$;

create or replace function public.remove_conversation_member(p_conversation bigint, p_staff bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_group public.conversations;
begin
  select * into v_group from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  perform public.group_people_check(v_group.department, case when v_group.automatic = 'service' then '{}' else array[p_staff] end);
  if exists (select 1 from public.staff s where s.id = p_staff and public.belongs_to_group(v_group.automatic, v_group.department, s)) then
    raise exception 'Cette personne fait partie de ce groupe d’office.' using errcode = '42501';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and staff_id = p_staff;
end $$;

CREATE OR REPLACE FUNCTION public.rename_group(p_conversation bigint, p_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_department text;
  v_previous text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  select c.department, c.name into v_department, v_previous
  from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  if not public.can_manage_group(v_department) then
    raise exception 'Seuls l’administrateur, la direction, les RH et le chef du service renomment ce groupe.' using errcode = '42501';
  end if;
  if exists (select 1 from public.conversations c where c.id = p_conversation and c.automatic is not null) then
    raise exception 'Le nom de ce groupe est géré par Maho.' using errcode = '42501';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Donnez un nom au groupe (80 caractères au plus).' using errcode = '22023';
  end if;
  if v_name = v_previous then return; end if;
  update public.conversations set name = v_name where id = p_conversation;
  insert into public.activity_log (actor_name, action, entity, entity_id, details)
  values (coalesce((select s.full_name from public.staff s where s.id = public.app_staff_id()), 'Compte sans fiche'), 'group.rename', 'group', p_conversation::text,
          jsonb_build_object('name', v_name, 'previous_name', v_previous));
end $$;

-- the people an automatic group keeps: the others in it are guests, who may be removed
create or replace function public.automatic_members(p_conversation bigint)
returns setof bigint language sql stable security definer set search_path = '' as $$
  select s.id from public.conversations c
    join public.conversation_members m on m.conversation_id = c.id
    join public.staff s on s.id = m.staff_id
   where c.id = p_conversation and public.can_see_conversation(c.id) and public.belongs_to_group(c.automatic, c.department, s)
$$;

drop function public.my_conversations();
create function public.my_conversations()
 RETURNS TABLE(id bigint, kind text, name text, department text, is_owner boolean, muted boolean, last_message_at timestamp with time zone, last_body text, last_sender text, last_deleted boolean, last_voice boolean, last_meeting boolean, unread bigint, other_staff_id bigint, other_name text, other_username text, member_count bigint, is_member boolean, automatic text, can_write boolean, can_leave boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select * from (
    select c.id, c.kind, c.name, c.department, m.is_owner, m.muted,
           coalesce(c.last_message_at, c.created_at) as last_message_at,
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind <> 'text',
           (select count(*) from public.messages x
             where x.conversation_id = c.id and x.created_at > m.last_read_at and x.deleted_at is null
               and x.sender_staff_id is distinct from m.staff_id),
           other.id, other.full_name, other.username,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           true,
           c.automatic,
           public.can_write_in(c.automatic),
           c.kind = 'group' and not public.belongs_to_group(c.automatic, c.department, me)
    from public.conversation_members m
    join public.staff me on me.id = m.staff_id
    join public.conversations c on c.id = m.conversation_id
    left join lateral (
      select x.body, x.sender_name, x.deleted_at, x.kind,
             exists (select 1 from public.message_attachments a where a.message_id = x.id and a.mime_type like 'audio/%') as voice
      from public.messages x
      where x.conversation_id = c.id order by x.created_at desc, x.id desc limit 1
    ) last on true
    left join lateral (
      select s.id, s.full_name, s.username
      from public.conversation_members o join public.staff s on s.id = o.staff_id
      where c.kind = 'direct' and o.conversation_id = c.id and o.staff_id <> m.staff_id
      limit 1
    ) other on true
    where m.staff_id = public.app_staff_id()

    union all

    select c.id, c.kind, c.name, c.department, false, false,
           coalesce(c.last_message_at, c.created_at),
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind <> 'text', 0::bigint, null, null, null,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           false,
           c.automatic, false, false
    from public.conversations c
    left join lateral (
      select x.body, x.sender_name, x.deleted_at, x.kind,
             exists (select 1 from public.message_attachments a where a.message_id = x.id and a.mime_type like 'audio/%') as voice
      from public.messages x
      where x.conversation_id = c.id order by x.created_at desc, x.id desc limit 1
    ) last on true
    where public.app_role() = 'admin'
      and c.kind = 'group'
      and c.hotel_id = public.app_hotel_id()
      and not public.is_conversation_member(c.id)
  ) all_conversations
  order by last_message_at desc
$$;

revoke all on function public.belongs_to_group(text, text, public.staff), public.can_write_in(text), public.staff_follow_groups(), public.department_names_group(),
  public.automatic_group_stays(), public.message_may_write(), public.automatic_members(bigint), public.my_conversations() from public, anon, authenticated;
grant execute on function public.my_conversations(), public.automatic_members(bigint) to authenticated, service_role;

-- the groups that existed keep their messages and members
update public.conversations c set automatic = 'everyone'
 where c.id in (select min(x.id) from public.conversations x where x.kind = 'group' and x.department is null and x.name = 'Annonces' group by x.hotel_id);
update public.conversations c set automatic = 'service'
 where c.id in (select min(x.id) from public.conversations x join public.departments d on d.hotel_id = x.hotel_id and d.code = x.department and d.name = x.name
                 where x.kind = 'group' group by x.hotel_id, x.department);

insert into public.conversations (hotel_id, kind, name, automatic)
  select h.id, 'group', v.name, v.automatic from public.hotels h, (values ('Annonces', 'everyone'), ('Chefs de service', 'chefs')) as v (name, automatic)
  on conflict do nothing;
insert into public.conversations (hotel_id, kind, name, department, automatic)
  select d.hotel_id, 'group', left(d.name, 80), d.code, 'service' from public.departments d
   where (select count(*) from public.staff s where s.hotel_id = d.hotel_id and public.belongs_to_group('service', d.code, s)) >= 2
  on conflict do nothing;
insert into public.conversation_members (conversation_id, staff_id)
  select c.id, s.id from public.conversations c join public.staff s on s.hotel_id = c.hotel_id
   where c.automatic is not null and public.belongs_to_group(c.automatic, c.department, s)
  on conflict do nothing;
