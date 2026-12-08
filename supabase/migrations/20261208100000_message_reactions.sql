-- =====================================================================
-- MIGRATION: reactions on messages
--
--   message_reactions   one reaction per person per message (as in WhatsApp): picking
--                       another emoji replaces it, removing it deletes the row.
--                       conversation_id is copied from the message by a trigger, so the
--                       rules and live updates need no join; nobody can set it.
--   rules               members of the conversation read its reactions; each person
--                       adds, changes and removes only their own, and only while a
--                       member. Not on a deleted message.
--   deleted message     its reactions go with it (trigger on messages.deleted_at).
--   live                added to supabase_realtime; the app refreshes on any change.
--
-- Only adds: the deployed app does not read it until the release that uses it.
-- Re-runnable. Applied with `supabase db push --remote` (README, Database).
-- =====================================================================

create table if not exists public.message_reactions (
  message_id bigint not null references public.messages (id) on delete cascade,
  staff_id bigint not null default public.app_staff_id() references public.staff (id) on delete cascade,
  conversation_id bigint not null references public.conversations (id) on delete cascade,
  -- one emoji: a few code points at most (skin tones, joiners), never text
  emoji text not null check (char_length(emoji) between 1 and 16 and emoji !~ '[[:alnum:][:space:]]'),
  created_at timestamptz not null default now(),
  primary key (message_id, staff_id)
);
create index if not exists idx_message_reactions_conversation on public.message_reactions (conversation_id);

-- conversation_id always comes from the message; a deleted message takes no reaction
create or replace function public.message_reaction_fill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation bigint;
  v_deleted timestamptz;
begin
  select m.conversation_id, m.deleted_at into v_conversation, v_deleted
  from public.messages m where m.id = new.message_id;
  if v_conversation is null then
    raise exception 'message % not found', new.message_id using errcode = '23503';
  end if;
  if v_deleted is not null then
    raise exception 'message % is deleted', new.message_id using errcode = '42501';
  end if;
  new.conversation_id := v_conversation;
  new.created_at := now();
  return new;
end $$;
revoke all on function public.message_reaction_fill() from public, anon, authenticated;

drop trigger if exists message_reaction_fill on public.message_reactions;
create trigger message_reaction_fill before insert or update on public.message_reactions
  for each row execute function public.message_reaction_fill();

-- a deleted message keeps its place (« Message supprimé ») but loses its reactions
create or replace function public.message_deleted_drop_reactions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.message_reactions where message_id = new.id;
  return null;
end $$;
revoke all on function public.message_deleted_drop_reactions() from public, anon, authenticated;

drop trigger if exists message_deleted_drop_reactions on public.messages;
create trigger message_deleted_drop_reactions after update of deleted_at on public.messages
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.message_deleted_drop_reactions();

-- Rules: the row's own columns only (conversation_id is on the row)
alter table public.message_reactions enable row level security;

drop policy if exists reactions_read on public.message_reactions;
create policy reactions_read on public.message_reactions for select to authenticated
  using (public.is_conversation_member(conversation_id));
drop policy if exists reactions_add_own on public.message_reactions;
create policy reactions_add_own on public.message_reactions for insert to authenticated
  with check (staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id));
drop policy if exists reactions_change_own on public.message_reactions;
create policy reactions_change_own on public.message_reactions for update to authenticated
  using (staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id))
  with check (staff_id = public.app_staff_id() and public.is_conversation_member(conversation_id));
drop policy if exists reactions_remove_own on public.message_reactions;
create policy reactions_remove_own on public.message_reactions for delete to authenticated
  using (staff_id = public.app_staff_id());

revoke all on public.message_reactions from anon;
revoke insert, update, delete on public.message_reactions from authenticated;
grant select on public.message_reactions to authenticated;
grant insert (message_id, emoji) on public.message_reactions to authenticated;
grant update (emoji) on public.message_reactions to authenticated;
grant delete on public.message_reactions to authenticated;

-- Set or remove my reaction in one statement (null removes it). Runs as the caller
-- (security invoker): the rules above decide.
create or replace function public.set_message_reaction(p_message bigint, p_emoji text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_emoji is null then
    delete from public.message_reactions where message_id = p_message and staff_id = public.app_staff_id();
  else
    insert into public.message_reactions (message_id, emoji) values (p_message, p_emoji)
    on conflict (message_id, staff_id) do update set emoji = excluded.emoji;
  end if;
end $$;
revoke all on function public.set_message_reaction(bigint, text) from public, anon;
grant execute on function public.set_message_reaction(bigint, text) to authenticated, service_role;

-- Live: the app refreshes the open conversation when a reaction changes
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
