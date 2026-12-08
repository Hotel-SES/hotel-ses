-- =====================================================================
-- MIGRATION: what channels left behind, once the app without them is live
--
-- Migration 47 turned channels into groups and kept, for the app deployed then:
-- create_channel(), join_channel(), the 2-argument create_group_conversation(),
-- the channels.manage right in the allowed list, and the channel columns of
-- conversations. The app live since commit 2e65337 uses none of them.
-- =====================================================================

drop function if exists public.create_channel(text, text, text);
drop function if exists public.join_channel(bigint);
drop function if exists public.create_group_conversation(text, bigint[]);

alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'groups.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');

-- my conversations without the channel columns
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (
  id bigint,
  kind text,
  name text,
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
  select c.id, c.kind, c.name, c.department, m.is_owner, m.muted,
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

-- the channel columns (their checks and unique indexes go with them)
alter table public.conversations drop constraint if exists conversations_check2;
drop index if exists public.idx_conversations_scope_role;
drop index if exists public.idx_conversations_scope_department;
alter table public.conversations drop column if exists is_public;
alter table public.conversations drop column if exists scope_role;
alter table public.conversations drop column if exists scope_department;
