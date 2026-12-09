-- =====================================================================
-- MIGRATION: message_history (decided 09/12/2026)
--
-- Everyone stays accountable for what they wrote:
--   edit      within 15 minutes of sending; the text before is kept
--   delete    within 1 hour of sending; the text and the files are kept
--   history   message_revisions, insert-only: nobody changes or removes a line,
--             the secret key included. Read with messages.history (direction, RH,
--             the admin), in the conversations that person may read.
--   journal   each edit or deletion is a line of the activity log, without the text
--             (the IT manager reads the log, not the messages).
-- The windows are lib/messages.ts EDIT_WINDOW_MINUTES and DELETE_WINDOW_MINUTES
-- (checked by lib/messages.test.ts).
-- =====================================================================

-- 1. the right
alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');

insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, 'messages.history'
from public.hotels h, (values ('gm'), ('rh')) as v (role)
on conflict do nothing;

-- 2. the history
-- No cascade: a message with a history cannot be removed (nothing in the app removes one).
create table if not exists public.message_revisions (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.messages (id),
  conversation_id bigint not null,
  kind text not null check (kind in ('edit', 'delete')),
  body text not null,
  attachments jsonb not null default '[]'::jsonb,  -- [{path, name, mime_type, size_bytes}]
  changed_at timestamptz not null default now(),
  changed_by bigint
);
create index if not exists idx_message_revisions_message on public.message_revisions (message_id, changed_at);

alter table public.message_revisions enable row level security;
drop policy if exists message_history_read on public.message_revisions;
create policy message_history_read on public.message_revisions for select to authenticated
  using ((select public.app_can('messages.history')) and public.can_see_conversation(conversation_id));
revoke all on public.message_revisions from anon, authenticated;
grant select on public.message_revisions to authenticated;

create or replace function public.message_revisions_insert_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'message_revisions is insert-only';
end $$;

drop trigger if exists message_revisions_no_change on public.message_revisions;
create trigger message_revisions_no_change
  before update or delete on public.message_revisions
  for each row execute function public.message_revisions_insert_only();
drop trigger if exists message_revisions_no_truncate on public.message_revisions;
create trigger message_revisions_no_truncate
  before truncate on public.message_revisions
  for each statement execute function public.message_revisions_insert_only();

-- 3. the guard: windows, history, journal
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

  if old.deleted_at is not null then
    raise exception 'A deleted message cannot be changed' using errcode = '42501';
  end if;
  -- what was written stays put
  new.sender_staff_id := old.sender_staff_id;
  new.sender_name := old.sender_name;
  new.conversation_id := old.conversation_id;
  new.created_at := old.created_at;
  new.reply_to_id := old.reply_to_id;

  select coalesce(c.name, 'Discussion directe') into v_conversation from public.conversations c where c.id = old.conversation_id;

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

revoke all on function public.message_guard() from public, anon, authenticated;
