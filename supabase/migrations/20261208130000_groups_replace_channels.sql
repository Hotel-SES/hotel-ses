-- =====================================================================
-- MIGRATION: groups replace channels (decided 08/12/2026)
--
-- Messages keeps two kinds of conversation: direct (two people) and group. Channels
-- go: a group is what a channel was, without self-joining. Who manages groups:
--
--   groups.manage (direction, RH; the admin always)   every group: create, add and
--                                                      remove anyone
--   chef de service (staff.is_supervisor)             the groups of their own service
--                                                      only, with people of that
--                                                      service only
--   everyone else                                      writes in the groups they are
--                                                      in, and may leave one
--
-- A group may belong to a service (conversations.department): its chef manages it.
-- The 3 channels become groups, members and messages kept: « Annonces » (public)
-- belongs to no service; the two service channels belong to their service. Their
-- members no longer follow the staff list by themselves: the chef or RH add people.
--
-- The app still deployed calls create_channel(), join_channel() and the 2-argument
-- create_group_conversation(): they stay until the next migration, the first two
-- refusing. channels.manage stays allowed in role_capabilities for the same reason
-- (no role holds it any more).
-- =====================================================================

-- 1. a group's service
alter table public.conversations add column if not exists department text;

-- 2. the right
alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');

delete from public.role_capabilities where capability = 'channels.manage';
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, 'groups.manage'
from public.hotels h, (values ('gm'), ('rh')) as v (role)
on conflict do nothing;

-- 3. channels become groups
drop trigger if exists staff_scoped_channels on public.staff;
drop function if exists public.staff_scoped_channels();
drop function if exists public.sync_scoped_channel(bigint);

alter table public.conversations drop constraint if exists conversations_check1;
update public.conversations
set kind = 'group', department = scope_department, is_public = false, scope_role = null, scope_department = null
where kind = 'channel';
alter table public.conversations drop constraint if exists conversations_kind_check;
alter table public.conversations add constraint conversations_kind_check check (kind in ('direct', 'group'));
alter table public.conversations drop constraint if exists conversations_group_department;
alter table public.conversations add constraint conversations_group_department check (kind = 'group' or department is null);

-- nothing is public any more: a conversation is read by its members only
drop policy if exists chat_read_conversations on public.conversations;
create policy chat_read_conversations on public.conversations for select to authenticated
  using (public.is_conversation_member(id));

-- 4. who manages a group of this service (null: a group of no service)
create or replace function public.can_manage_group(p_department text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.app_can('groups.manage')
      or (p_department is not null and public.app_is_supervisor() and public.app_department() = p_department)
$$;
revoke all on function public.can_manage_group(text) from public;
grant execute on function public.can_manage_group(text) to authenticated;

-- Refuses unless the caller may put these people in (or take them out of) a group of
-- this service: anyone for groups.manage, else people of that service only.
create or replace function public.group_people_check(p_department text, p_people bigint[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_manage_group(p_department) then
    raise exception 'Seuls l’administrateur, la direction, les RH et le chef du service gèrent ce groupe.' using errcode = '42501';
  end if;
  if not public.app_can('groups.manage') and exists (
    select 1 from public.staff s where s.id = any (p_people) and s.department is distinct from p_department
  ) then
    raise exception 'Un chef de service n’ajoute ou ne retire que des personnes de son service.' using errcode = '42501';
  end if;
end $$;
revoke all on function public.group_people_check(text, bigint[]) from public;

-- 5. creating a group: its service (optional for groups.manage), its people
create or replace function public.create_group_conversation(p_name text, p_members bigint[], p_department text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
  dept text := nullif(btrim(coalesce(p_department, '')), '');
  created bigint;
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  if dept is not null and not exists (
    select 1 from public.departments d where d.hotel_id = public.app_hotel_id() and d.code = dept and d.archived_at is null
  ) then
    raise exception 'Service inconnu.' using errcode = '22023';
  end if;
  perform public.group_people_check(dept, p_members);
  insert into public.conversations (kind, name, department, created_by_staff_id) values ('group', btrim(p_name), dept, me) returning id into created;
  insert into public.conversation_members (conversation_id, staff_id, is_owner) values (created, me, true);
  insert into public.conversation_members (conversation_id, staff_id)
  select created, s.id from public.staff s
  where s.id = any (p_members) and s.id <> me and s.user_id is not null
  on conflict do nothing;
  return created;
end $$;
revoke all on function public.create_group_conversation(text, bigint[], text) from public;
grant execute on function public.create_group_conversation(text, bigint[], text) to authenticated;

-- the deployed app's call: a group of no service, so groups.manage only (dropped next)
create or replace function public.create_group_conversation(p_name text, p_members bigint[])
returns bigint
language sql
security definer
set search_path = ''
as $$
  select public.create_group_conversation(p_name, p_members, null)
$$;

-- 6. members: added or removed by whoever manages the group
create or replace function public.add_conversation_members(p_conversation bigint, p_members bigint[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dept text;
begin
  select c.department into dept from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  perform public.group_people_check(dept, p_members);
  insert into public.conversation_members (conversation_id, staff_id)
  select p_conversation, s.id from public.staff s where s.id = any (p_members) and s.user_id is not null
  on conflict do nothing;
end $$;
revoke all on function public.add_conversation_members(bigint, bigint[]) from public;
grant execute on function public.add_conversation_members(bigint, bigint[]) to authenticated;

create or replace function public.remove_conversation_member(p_conversation bigint, p_staff bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  dept text;
begin
  select c.department into dept from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  perform public.group_people_check(dept, array[p_staff]);
  delete from public.conversation_members where conversation_id = p_conversation and staff_id = p_staff;
end $$;
revoke all on function public.remove_conversation_member(bigint, bigint) from public;
grant execute on function public.remove_conversation_member(bigint, bigint) to authenticated;

-- anyone may leave a group they are in
create or replace function public.leave_conversation(p_conversation bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    raise exception 'This conversation cannot be left';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and staff_id = public.app_staff_id();
end $$;

-- 7. channels: refused until dropped (the deployed app may still call them)
create or replace function public.create_channel(p_name text, p_scope_role text default null, p_scope_department text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Les canaux sont devenus des groupes : rechargez la page.' using errcode = '0A000';
end $$;

create or replace function public.join_channel(p_conversation bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Les canaux sont devenus des groupes : rechargez la page.' using errcode = '0A000';
end $$;

-- 8. my conversations, with a group's service (the old columns stay for the deployed app)
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (
  id bigint,
  kind text,
  name text,
  is_public boolean,
  scope_role text,
  scope_department text,
  department text,
  is_owner boolean,
  muted boolean,
  last_message_at timestamptz,
  last_body text,
  last_sender text,
  last_deleted boolean,
  unread bigint,
  other_staff_id bigint,
  other_name text,
  other_username text,
  member_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.kind, c.name, c.is_public, c.scope_role, c.scope_department, c.department, m.is_owner, m.muted,
         coalesce(c.last_message_at, c.created_at),
         last.body, last.sender_name, last.deleted_at is not null,
         (select count(*) from public.messages x
           where x.conversation_id = c.id and x.created_at > m.last_read_at and x.deleted_at is null
             and x.sender_staff_id is distinct from m.staff_id),
         other.id, other.full_name, other.username,
         (select count(*) from public.conversation_members n where n.conversation_id = c.id)
  from public.conversation_members m
  join public.conversations c on c.id = m.conversation_id
  left join lateral (
    select x.body, x.sender_name, x.deleted_at from public.messages x
    where x.conversation_id = c.id order by x.created_at desc, x.id desc limit 1
  ) last on true
  left join lateral (
    select s.id, s.full_name, s.username
    from public.conversation_members o join public.staff s on s.id = o.staff_id
    where c.kind = 'direct' and o.conversation_id = c.id and o.staff_id <> m.staff_id
    limit 1
  ) other on true
  where m.staff_id = public.app_staff_id()
  order by coalesce(c.last_message_at, c.created_at) desc
$$;
revoke all on function public.my_conversations() from public;
grant execute on function public.my_conversations() to authenticated;

-- Check after running:
--   select kind, department, count(*) from public.conversations group by 1, 2;  -- no 'channel'
--   select role from public.role_capabilities where capability = 'groups.manage';  -- gm, rh
