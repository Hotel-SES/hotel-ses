-- =====================================================================
-- MIGRATION: voice_preview
--
-- The conversation list says « Message vocal » when the last message is one:
-- my_conversations() also returns last_voice. Same function otherwise; dropped and
-- created again because its columns change (the deployed app ignores the new one).
-- =====================================================================

drop function if exists public.my_conversations();
create or replace function public.my_conversations()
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
  last_voice boolean,
  unread bigint,
  other_staff_id bigint,
  other_name text,
  other_username text,
  member_count bigint,
  is_member boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    select c.id, c.kind, c.name, c.department, m.is_owner, m.muted,
           coalesce(c.last_message_at, c.created_at) as last_message_at,
           last.body, last.sender_name, last.deleted_at is not null, last.voice,
           (select count(*) from public.messages x
             where x.conversation_id = c.id and x.created_at > m.last_read_at and x.deleted_at is null
               and x.sender_staff_id is distinct from m.staff_id),
           other.id, other.full_name, other.username,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           true
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    left join lateral (
      select x.body, x.sender_name, x.deleted_at,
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
           last.body, last.sender_name, last.deleted_at is not null, last.voice, 0::bigint, null, null, null,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           false
    from public.conversations c
    left join lateral (
      select x.body, x.sender_name, x.deleted_at,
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
revoke all on function public.my_conversations() from public;
grant execute on function public.my_conversations() to authenticated;
