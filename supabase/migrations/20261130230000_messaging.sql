-- =====================================================================
-- MIGRATION: messaging
--
--   conversations          direct (two people), group (private, by invitation),
--                          channel (public: anyone joins; or kept for a role or a
--                          service: its members are whoever has that role or service)
--   conversation_members   who is in, since when, what they have read
--   messages               text, with an optional reply-to; edited and deleted marks
--   message_attachments    files of a message, stored in a private bucket
--
-- Only the members of a conversation read it and write in it. Nobody else does,
-- the admin and the IT manager included: there is no rule that lets a role in.
-- Conversations are created through functions that check everything (who may create
-- what, that a direct conversation has exactly two people, and so on).
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.conversations (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  kind text not null check (kind in ('direct', 'group', 'channel')),
  name text check (name is null or char_length(btrim(name)) between 1 and 80),
  is_public boolean not null default false,          -- a channel anyone in the hotel may join
  scope_role text,                                   -- a channel for everyone with this access role
  scope_department text,                             -- a channel for everyone in this service
  created_by_staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  check (kind = 'direct' or name is not null),
  check (kind = 'channel' or (not is_public and scope_role is null and scope_department is null)),
  check (not (scope_role is not null and scope_department is not null))
);
create unique index if not exists idx_conversations_scope_role on public.conversations (hotel_id, scope_role) where scope_role is not null;
create unique index if not exists idx_conversations_scope_department on public.conversations (hotel_id, scope_department) where scope_department is not null;

create table if not exists public.conversation_members (
  conversation_id bigint not null references public.conversations (id) on delete cascade,
  staff_id bigint not null references public.staff (id) on delete cascade,
  is_owner boolean not null default false,
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, staff_id)
);
create index if not exists idx_conversation_members_staff on public.conversation_members (staff_id);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  conversation_id bigint not null references public.conversations (id) on delete cascade,
  sender_staff_id bigint default public.app_staff_id() references public.staff (id) on delete set null,
  sender_name text not null,                         -- as it was when sent
  body text not null default '' check (char_length(body) <= 4000),
  reply_to_id bigint references public.messages (id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at desc);

create table if not exists public.message_attachments (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.messages (id) on delete cascade,
  conversation_id bigint not null references public.conversations (id) on delete cascade,
  path text not null unique,                         -- in the private bucket: <conversation>/<random>/<name>
  name text not null check (char_length(name) between 1 and 200),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760)
);
create index if not exists idx_message_attachments_message on public.message_attachments (message_id);

-- Membership, asked from inside the rules ---------------------------------------
create or replace function public.is_conversation_member(p_conversation bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = p_conversation and m.staff_id = public.app_staff_id()
  )
$$;

-- Rules ---------------------------------------------------------------------
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;

drop policy if exists chat_read_conversations on public.conversations;
create policy chat_read_conversations on public.conversations for select to authenticated
  using (public.is_conversation_member(id) or (kind = 'channel' and is_public and public.app_role() <> ''));

drop policy if exists chat_read_members on public.conversation_members;
create policy chat_read_members on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));
drop policy if exists chat_update_own_membership on public.conversation_members;
create policy chat_update_own_membership on public.conversation_members for update to authenticated
  using (staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id());

drop policy if exists chat_read_messages on public.messages;
create policy chat_read_messages on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));
drop policy if exists chat_send_message on public.messages;
create policy chat_send_message on public.messages for insert to authenticated
  with check (public.is_conversation_member(conversation_id) and sender_staff_id = public.app_staff_id());
drop policy if exists chat_change_own_message on public.messages;
create policy chat_change_own_message on public.messages for update to authenticated
  using (sender_staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id))
  with check (sender_staff_id = public.app_staff_id());

drop policy if exists chat_read_attachments on public.message_attachments;
create policy chat_read_attachments on public.message_attachments for select to authenticated
  using (public.is_conversation_member(conversation_id));

-- What the browser's role may write: a message, the marks on one's own message, and
-- one's own read mark. Everything else goes through the functions below or the server.
revoke insert, update, delete on public.conversations, public.conversation_members, public.messages, public.message_attachments from authenticated, anon;
grant insert (conversation_id, sender_name, body, reply_to_id) on public.messages to authenticated;
grant update (body, edited_at, deleted_at) on public.messages to authenticated;
grant update (last_read_at, muted) on public.conversation_members to authenticated;

-- A reply quotes a message of the same conversation.
create or replace function public.message_reply_in_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reply_to_id is not null and not exists (
    select 1 from public.messages m where m.id = new.reply_to_id and m.conversation_id = new.conversation_id
  ) then
    raise exception 'A reply must quote a message of the same conversation';
  end if;
  return new;
end $$;
drop trigger if exists message_reply_in_conversation on public.messages;
create trigger message_reply_in_conversation before insert on public.messages
  for each row execute function public.message_reply_in_conversation();

-- A new message moves its conversation to the top.
create or replace function public.message_touches_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end $$;
drop trigger if exists message_touches_conversation on public.messages;
create trigger message_touches_conversation after insert on public.messages
  for each row execute function public.message_touches_conversation();

-- Creating conversations ---------------------------------------------------------
-- The direct conversation with someone: the existing one, or a new one.
create or replace function public.open_direct_conversation(p_other bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
  found bigint;
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  if p_other = me then raise exception 'A direct conversation needs another person'; end if;
  if not exists (select 1 from public.staff s where s.id = p_other and s.user_id is not null) then
    raise exception 'This person has no account';
  end if;

  select c.id into found
  from public.conversations c
  join public.conversation_members a on a.conversation_id = c.id and a.staff_id = me
  join public.conversation_members b on b.conversation_id = c.id and b.staff_id = p_other
  where c.kind = 'direct'
  limit 1;
  if found is not null then return found; end if;

  insert into public.conversations (kind, created_by_staff_id) values ('direct', me) returning id into found;
  insert into public.conversation_members (conversation_id, staff_id) values (found, me), (found, p_other);
  return found;
end $$;

-- A private group with the people chosen. Its creator owns it.
create or replace function public.create_group_conversation(p_name text, p_members bigint[])
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
  created bigint;
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  insert into public.conversations (kind, name, created_by_staff_id) values ('group', btrim(p_name), me) returning id into created;
  insert into public.conversation_members (conversation_id, staff_id, is_owner) values (created, me, true);
  insert into public.conversation_members (conversation_id, staff_id)
  select created, s.id from public.staff s
  where s.id = any (p_members) and s.id <> me and s.user_id is not null
  on conflict do nothing;
  return created;
end $$;

-- Who a channel kept for a role or a service is made of, right now.
create or replace function public.sync_scoped_channel(p_conversation bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select scope_role, scope_department into c from public.conversations where id = p_conversation;
  if c.scope_role is null and c.scope_department is null then return; end if;

  delete from public.conversation_members m
  where m.conversation_id = p_conversation
    and not exists (
      select 1 from public.staff s
      where s.id = m.staff_id and s.user_id is not null
        and ((c.scope_role is not null and s.app_role = c.scope_role) or (c.scope_department is not null and s.department = c.scope_department))
    );
  insert into public.conversation_members (conversation_id, staff_id)
  select p_conversation, s.id from public.staff s
  where s.user_id is not null
    and ((c.scope_role is not null and s.app_role = c.scope_role) or (c.scope_department is not null and s.department = c.scope_department))
  on conflict do nothing;
end $$;

-- A channel: public, or kept for a role or a service. Management, the IT manager and
-- the admin create them.
create or replace function public.create_channel(p_name text, p_scope_role text default null, p_scope_department text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
  created bigint;
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  if public.app_role() not in ('gm', 'it', 'admin') then raise exception 'This role may not create a channel'; end if;
  insert into public.conversations (kind, name, is_public, scope_role, scope_department, created_by_staff_id)
  values ('channel', btrim(p_name), p_scope_role is null and p_scope_department is null, nullif(p_scope_role, ''), nullif(p_scope_department, ''), me)
  returning id into created;
  if p_scope_role is null and p_scope_department is null then
    insert into public.conversation_members (conversation_id, staff_id, is_owner) values (created, me, true);
  else
    perform public.sync_scoped_channel(created);
  end if;
  return created;
end $$;

create or replace function public.join_channel(p_conversation bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'channel' and c.is_public) then
    raise exception 'This conversation cannot be joined';
  end if;
  insert into public.conversation_members (conversation_id, staff_id) values (p_conversation, me) on conflict do nothing;
end $$;

-- Leaving a group or a public channel. A direct conversation and a role or service
-- channel are not left: they are who they are made of.
create or replace function public.leave_conversation(p_conversation bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.conversations c
    where c.id = p_conversation and (c.kind = 'group' or (c.kind = 'channel' and c.is_public))
  ) then
    raise exception 'This conversation cannot be left';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and staff_id = public.app_staff_id();
end $$;

-- The owner of a group adds people to it.
create or replace function public.add_conversation_members(p_conversation bigint, p_members bigint[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.conversations c
    join public.conversation_members m on m.conversation_id = c.id and m.staff_id = public.app_staff_id() and m.is_owner
    where c.id = p_conversation and c.kind = 'group'
  ) then
    raise exception 'Only the owner of a group adds people to it';
  end if;
  insert into public.conversation_members (conversation_id, staff_id)
  select p_conversation, s.id from public.staff s where s.id = any (p_members) and s.user_id is not null
  on conflict do nothing;
end $$;

-- When someone's role, service or account changes, the role and service channels follow.
create or replace function public.staff_scoped_channels()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  for c in select id from public.conversations where scope_role is not null or scope_department is not null loop
    perform public.sync_scoped_channel(c.id);
  end loop;
  return null;
end $$;
drop trigger if exists staff_scoped_channels on public.staff;
create trigger staff_scoped_channels
  after insert or update of app_role, department, user_id on public.staff
  for each statement execute function public.staff_scoped_channels();

-- My conversations, with the last message and what I have not read ------------------
create or replace function public.my_conversations()
returns table (
  id bigint,
  kind text,
  name text,
  is_public boolean,
  scope_role text,
  scope_department text,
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
  select c.id, c.kind, c.name, c.is_public, c.scope_role, c.scope_department, m.is_owner, m.muted,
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

do $$
declare f text;
begin
  foreach f in array array[
    'is_conversation_member(bigint)', 'open_direct_conversation(bigint)', 'create_group_conversation(text, bigint[])',
    'create_channel(text, text, text)', 'join_channel(bigint)', 'leave_conversation(bigint)',
    'add_conversation_members(bigint, bigint[])', 'my_conversations()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  -- used by triggers and the functions above only
  revoke all on function public.sync_scoped_channel(bigint) from public, anon, authenticated;
end $$;

-- Live delivery: a member receives the messages of their conversations only.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'conversation_members'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
