-- =====================================================================
-- MIGRATION: who has a conversation open right now
--
--   conversation_viewers   one line per person and open conversation, valid until
--                          `until` (the page renews it every 30 s while visible)
--
-- A new message sends no phone alert to someone who has that conversation open on
-- screen: the server leaves them out. Kept apart from conversation_members so these
-- frequent writes start no live refresh (this table is not in the realtime feed).
-- A person writes and removes only their own line, for a conversation they are in;
-- nobody reads them from the browser (the server does, with the secret key).
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.conversation_viewers (
  conversation_id bigint not null references public.conversations (id) on delete cascade,
  staff_id bigint not null default public.app_staff_id() references public.staff (id) on delete cascade,
  until timestamptz not null,
  primary key (conversation_id, staff_id)
);
create index if not exists idx_conversation_viewers_until on public.conversation_viewers (conversation_id, until);

alter table public.conversation_viewers enable row level security;
drop policy if exists viewers_own_insert on public.conversation_viewers;
drop policy if exists viewers_own_update on public.conversation_viewers;
drop policy if exists viewers_own_delete on public.conversation_viewers;
drop policy if exists viewers_own_read on public.conversation_viewers;
create policy viewers_own_insert on public.conversation_viewers for insert to authenticated
  with check (staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id));
create policy viewers_own_update on public.conversation_viewers for update to authenticated
  using (staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id));
create policy viewers_own_delete on public.conversation_viewers for delete to authenticated
  using (staff_id = public.app_staff_id());
-- an upsert reads the line it replaces: one's own only
create policy viewers_own_read on public.conversation_viewers for select to authenticated
  using (staff_id = public.app_staff_id());

revoke all on public.conversation_viewers from anon, authenticated;
grant select, delete on public.conversation_viewers to authenticated;
grant insert (conversation_id, until) on public.conversation_viewers to authenticated;
grant update (conversation_id, until) on public.conversation_viewers to authenticated;
