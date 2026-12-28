-- =====================================================================
-- MIGRATION: meetings
--
-- A meeting started from a conversation (video through LiveKit, docs/reunion_plan.md):
--   * meetings: one per start; at most one live meeting per conversation.
--   * meeting_people: who came in (written when they join).
--   * messages.kind / meeting_id: the conversation shows a meeting line, written here,
--     never edited or deleted, left out of search (its body is empty).
--   * meeting_start(): a member starts one (or gets the live one), the other members'
--     inbox channels ring. meeting_join(): a member's way in. meeting_end(): the
--     server's, when the LiveKit room is empty.
-- Only adds: the deployed app reads messages as before.
-- =====================================================================

create table public.meetings (
  id bigint generated always as identity primary key,
  hotel_id bigint not null references public.hotels(id),
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  -- the LiveKit room: not guessable, so a pass for one room says nothing about another
  room text not null unique default gen_random_uuid()::text,
  started_by bigint references public.staff(id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index meetings_one_live on public.meetings (conversation_id) where ended_at is null;

create table public.meeting_people (
  meeting_id bigint not null references public.meetings(id) on delete cascade,
  staff_id bigint not null references public.staff(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (meeting_id, staff_id)
);

alter table public.meetings enable row level security;
alter table public.meeting_people enable row level security;
-- read like the conversation; written only by the functions below
create policy meetings_read on public.meetings for select to authenticated using (public.can_see_conversation(conversation_id));
create policy meeting_people_read on public.meeting_people for select to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.can_see_conversation(m.conversation_id)));
revoke insert, update, delete on public.meetings, public.meeting_people from authenticated, anon;

alter table public.messages
  add column kind text not null default 'text' check (kind in ('text', 'meeting')),
  add column meeting_id bigint references public.meetings(id) on delete cascade,
  add constraint messages_meeting_line check ((kind = 'meeting') = (meeting_id is not null));
create index messages_meeting_id on public.messages (meeting_id) where meeting_id is not null;

-- people write text messages; meeting lines come from meeting_start()
drop policy chat_send_message on public.messages;
create policy chat_send_message on public.messages for insert to authenticated
  with check (public.is_conversation_member(conversation_id) and sender_staff_id = public.app_staff_id() and kind = 'text');

-- the same guard, plus: a meeting line never changes
create or replace function public.message_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_files jsonb;
  v_conversation text;
begin
  if tg_op = 'INSERT' then
    if new.sender_staff_id is not null then
      select s.full_name into new.sender_name from public.staff s where s.id = new.sender_staff_id;
      if new.sender_name is null then raise exception 'No employee record for this sender'; end if;
    end if;
    new.edited_at := null;
    new.deleted_at := null;
    return new;
  end if;

  if old.kind <> 'text' then
    raise exception 'A meeting line cannot be changed' using errcode = '42501';
  end if;
  if old.deleted_at is not null then
    raise exception 'A deleted message cannot be changed' using errcode = '42501';
  end if;
  -- what was written stays put
  new.sender_staff_id := old.sender_staff_id;
  new.sender_name := old.sender_name;
  new.conversation_id := old.conversation_id;
  new.created_at := old.created_at;
  new.reply_to_id := old.reply_to_id;
  new.kind := old.kind;
  new.meeting_id := old.meeting_id;

  -- where it was, for the journal: a group's name, or who a direct conversation is between
  select coalesce(c.name, 'Discussion ' || (
           select string_agg(s.full_name, ' / ' order by s.id = old.sender_staff_id desc, s.full_name)
           from public.conversation_members m join public.staff s on s.id = m.staff_id
           where m.conversation_id = c.id))
    into v_conversation from public.conversations c where c.id = old.conversation_id;

  if new.deleted_at is not null then
    if now() > old.created_at + interval '60 minutes' then
      raise exception 'message_delete_window' using errcode = '42501', hint = 'A message can be deleted within 60 minutes of sending';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('path', a.path, 'name', a.name, 'mime_type', a.mime_type, 'size_bytes', a.size_bytes) order by a.id), '[]'::jsonb)
      into v_files from public.message_attachments a where a.message_id = old.id;
    insert into public.message_revisions (message_id, conversation_id, kind, body, attachments, changed_by)
      values (old.id, old.conversation_id, 'delete', old.body, v_files, public.app_staff_id());
    -- members lose the files; the stored objects stay, for the history
    delete from public.message_attachments where message_id = old.id;
    new.deleted_at := now();
    new.body := '';
    new.edited_at := old.edited_at;
    insert into public.activity_log (actor_name, action, entity, entity_id, details)
      values (old.sender_name, 'message.delete', 'message', old.id::text,
              jsonb_build_object('conversation_id', old.conversation_id, 'conversation', v_conversation, 'files', jsonb_array_length(v_files)));
  elsif new.body is distinct from old.body then
    if now() > old.created_at + interval '15 minutes' then
      raise exception 'message_edit_window' using errcode = '42501', hint = 'A message can be edited within 15 minutes of sending';
    end if;
    insert into public.message_revisions (message_id, conversation_id, kind, body, changed_by)
      values (old.id, old.conversation_id, 'edit', old.body, public.app_staff_id());
    new.edited_at := now();
    insert into public.activity_log (actor_name, action, entity, entity_id, details)
      values (old.sender_name, 'message.edit', 'message', old.id::text,
              jsonb_build_object('conversation_id', old.conversation_id, 'conversation', v_conversation));
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end $$;

-- A group's name, or who a direct conversation is between (for the journal).
create or replace function public.conversation_label(p_conversation bigint)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(c.name, 'Discussion ' || (
           select string_agg(s.full_name, ' / ' order by s.full_name)
           from public.conversation_members m join public.staff s on s.id = m.staff_id
           where m.conversation_id = c.id))
  from public.conversations c where c.id = p_conversation
$$;
revoke all on function public.conversation_label(bigint) from public, anon, authenticated;

/** A member starts a meeting in a conversation, or gets the one already live there. */
create or replace function public.meeting_start(p_conversation bigint)
returns public.meetings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.meetings;
  v_me bigint := public.app_staff_id();
  v_name text;
  m record;
begin
  if v_me is null or not public.is_conversation_member(p_conversation) then
    raise exception 'Only a member of this conversation starts a meeting in it' using errcode = '42501';
  end if;
  select * into v from public.meetings where conversation_id = p_conversation and ended_at is null;
  if found then return v; end if;

  begin
    insert into public.meetings (hotel_id, conversation_id, started_by)
      select c.hotel_id, c.id, v_me from public.conversations c where c.id = p_conversation
      returning * into v;
  exception when unique_violation then
    -- someone else started it at the same moment: theirs is the meeting
    select * into v from public.meetings where conversation_id = p_conversation and ended_at is null;
    return v;
  end;

  insert into public.messages (hotel_id, conversation_id, sender_staff_id, kind, meeting_id)
    values (v.hotel_id, p_conversation, v_me, 'meeting', v.id);
  select full_name into v_name from public.staff where id = v_me;
  insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
    values (v.hotel_id, v_name, 'meeting.start', 'meeting', v.id::text,
            jsonb_build_object('conversation_id', p_conversation, 'conversation', public.conversation_label(p_conversation)));

  -- every other member's app rings, on whatever page is open
  for m in select staff_id from public.conversation_members where conversation_id = p_conversation and staff_id <> v_me loop
    perform realtime.send(jsonb_build_object('meeting_id', v.id, 'conversation_id', p_conversation, 'by', v_name),
                          'meeting', 'inbox:' || m.staff_id, true);
  end loop;
  return v;
end $$;
revoke all on function public.meeting_start(bigint) from public, anon;
grant execute on function public.meeting_start(bigint) to authenticated;

/** A member's way into a live meeting: notes that they came, returns its room; nothing when it is over. */
create or replace function public.meeting_join(p_meeting bigint)
returns table (room text, conversation_id bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.meetings;
begin
  select * into v from public.meetings where id = p_meeting and ended_at is null;
  if not found or not public.is_conversation_member(v.conversation_id) then return; end if;
  insert into public.meeting_people (meeting_id, staff_id) values (v.id, public.app_staff_id()) on conflict do nothing;
  return query select v.room, v.conversation_id;
end $$;
revoke all on function public.meeting_join(bigint) from public, anon;
grant execute on function public.meeting_join(bigint) to authenticated;

/** The server ends a meeting once its LiveKit room is empty: the line updates, rings stop. */
create or replace function public.meeting_end(p_meeting bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.meetings;
  v_line bigint;
  v_people int;
  m record;
begin
  update public.meetings set ended_at = now() where id = p_meeting and ended_at is null returning * into v;
  if not found then return; end if;
  select count(*) into v_people from public.meeting_people where meeting_id = v.id;
  -- logged under the name of whoever started it
  insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
    select v.hotel_id, coalesce(s.full_name, 'Réunion'), 'meeting.end', 'meeting', v.id::text,
           jsonb_build_object('conversation_id', v.conversation_id, 'conversation', public.conversation_label(v.conversation_id),
                              'minutes', ceil(extract(epoch from v.ended_at - v.started_at) / 60), 'people', v_people)
    from (select 1) one left join public.staff s on s.id = v.started_by;

  select id into v_line from public.messages where meeting_id = v.id;
  if v_line is not null then
    perform realtime.send(jsonb_build_object('message_id', v_line), 'message', 'conversation:' || v.conversation_id, true);
  end if;
  for m in select staff_id from public.conversation_members where conversation_id = v.conversation_id loop
    perform realtime.send(jsonb_build_object('meeting_id', v.id, 'conversation_id', v.conversation_id), 'meeting_ended', 'inbox:' || m.staff_id, true);
  end loop;
end $$;
revoke all on function public.meeting_end(bigint) from public, anon, authenticated;
grant execute on function public.meeting_end(bigint) to service_role;

-- The conversation list says « Réunion » when the last message is a meeting line:
-- my_conversations() also returns last_meeting (dropped and created again: its columns change).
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
  last_meeting boolean,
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
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind = 'meeting',
           (select count(*) from public.messages x
             where x.conversation_id = c.id and x.created_at > m.last_read_at and x.deleted_at is null
               and x.sender_staff_id is distinct from m.staff_id),
           other.id, other.full_name, other.username,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           true
    from public.conversation_members m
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
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind = 'meeting', 0::bigint, null, null, null,
           (select count(*) from public.conversation_members n where n.conversation_id = c.id),
           false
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
revoke all on function public.my_conversations() from public;
grant execute on function public.my_conversations() to authenticated;
