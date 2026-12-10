-- =====================================================================
-- MIGRATION: planned meetings
--
-- A planned meeting is a calendar event of the layer 'meeting', tied to a conversation:
--   * its guests are the conversation's members, always (no list of its own): they see
--     it in their calendar and get its rappels;
--   * any member plans one (meeting_plan_save); its author changes or cancels it
--     (meeting_plan_save, meeting_plan_delete), never through the calendar's own rules;
--   * the conversation gets a line (messages.kind 'plan', event_id), written here;
--   * at each occurrence's start the members' apps ring (ring_due_planned_meetings, every
--     minute); the first to join opens its meeting (meeting_start_planned).
-- Only adds: the deployed app reads events and messages as before.
-- =====================================================================

-- 1. Events: the layer 'meeting' ------------------------------------------------------------
alter table public.calendar_events add column if not exists conversation_id bigint references public.conversations (id) on delete cascade;
alter table public.calendar_events drop constraint if exists calendar_events_layer_check;
alter table public.calendar_events add constraint calendar_events_layer_check check (layer in ('hotel', 'service', 'marketing', 'meeting'));
alter table public.calendar_events drop constraint if exists calendar_events_meeting;
alter table public.calendar_events add constraint calendar_events_meeting check ((layer = 'meeting') = (conversation_id is not null));
create index if not exists idx_calendar_events_conversation on public.calendar_events (conversation_id) where conversation_id is not null;

-- the calendar's own writes never touch a meeting (only the functions below do)
create or replace function public.calendar_can_edit(p_layer text, p_department text, p_author bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_layer <> 'meeting' and (
    public.calendar_is_direction()
    or (p_layer = 'service' and public.app_is_supervisor() and public.app_department() = p_department
        and p_author is not null and p_author = public.app_staff_id())
  )
$$;

-- a meeting is seen by the members of its conversation
drop policy if exists calendar_events_read on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated
  using (
    hotel_id = public.app_hotel_id()
    and (
      public.calendar_layer_readable(layer, department, created_by_staff_id)
      or exists (select 1 from public.calendar_event_people p where p.event_id = calendar_events.id and p.staff_id = public.app_staff_id())
      or exists (select 1 from public.calendar_event_departments d where d.event_id = calendar_events.id and d.department = public.app_department())
      or (conversation_id is not null and public.is_conversation_member(conversation_id))
    )
  );

create or replace function public.calendar_event_visible(p_event bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_events e
     where e.id = p_event
       and e.hotel_id = public.app_hotel_id()
       and (
         public.calendar_layer_readable(e.layer, e.department, e.created_by_staff_id)
         or exists (select 1 from public.calendar_event_people p where p.event_id = e.id and p.staff_id = public.app_staff_id())
         or exists (select 1 from public.calendar_event_departments d where d.event_id = e.id and d.department = public.app_department())
         or (e.conversation_id is not null and public.is_conversation_member(e.conversation_id))
       )
  )
$$;

-- 2. Meetings and lines know their plan ---------------------------------------------------
alter table public.meetings
  add column if not exists event_id bigint references public.calendar_events (id) on delete set null,
  add column if not exists occurrence_start timestamptz;

alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'meeting', 'plan'));
-- the plan's title when it was planned stays in body: the line still names a cancelled one
alter table public.messages add column if not exists event_id bigint references public.calendar_events (id) on delete set null;
create index if not exists messages_event_id on public.messages (event_id) where event_id is not null;

-- the message guard as 20261210120000, letting a cancelled plan's line lose its link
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
    -- a cancelled plan (ON DELETE SET NULL): its line loses the link, nothing else
    if old.kind = 'plan' and old.event_id is not null and new.event_id is null then
      new := old;
      new.event_id := null;
      return new;
    end if;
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

-- 3. Planning ----------------------------------------------------------------------------
-- Refreshes a plan's lines on screen (its time or title changed, or it was cancelled).
create or replace function public.meeting_plan_touch(p_event bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  for m in select id, conversation_id from public.messages where event_id = p_event loop
    perform realtime.send(jsonb_build_object('message_id', m.id), 'message', 'conversation:' || m.conversation_id, true);
  end loop;
end $$;
revoke all on function public.meeting_plan_touch(bigint) from public, anon, authenticated;

-- p_id null: a member plans a meeting in p_conversation (a line in it). Otherwise its
-- author changes it (the whole series). Returns the event.
create or replace function public.meeting_plan_save(
  p_id bigint,
  p_conversation bigint,
  p_title text,
  p_note text,
  p_starts timestamptz,
  p_ends timestamptz,
  p_recurrence jsonb,
  p_rappels integer[]
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me bigint := public.app_staff_id();
  v_name text;
  v_old public.calendar_events;
  v_id bigint;
  v_hotel bigint;
begin
  select full_name into v_name from public.staff where id = v_me;
  if p_id is null then
    if v_me is null or not public.is_conversation_member(p_conversation) then
      raise exception 'Only a member of this conversation plans a meeting in it' using errcode = '42501';
    end if;
    select hotel_id into v_hotel from public.conversations where id = p_conversation;
    insert into public.calendar_events (hotel_id, layer, conversation_id, title, note, starts_at, ends_at, all_day, recurrence, created_by_staff_id)
      values (v_hotel, 'meeting', p_conversation, btrim(p_title), nullif(btrim(p_note), ''), p_starts, p_ends, false, p_recurrence, v_me)
      returning id into v_id;
    insert into public.messages (hotel_id, conversation_id, sender_staff_id, kind, event_id, body)
      values (v_hotel, p_conversation, v_me, 'plan', v_id, left(btrim(p_title), 200));
    insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
      values (v_hotel, v_name, 'meeting.plan', 'calendar_event', v_id::text,
              jsonb_build_object('title', btrim(p_title), 'conversation_id', p_conversation, 'conversation', public.conversation_label(p_conversation)));
  else
    select * into v_old from public.calendar_events where id = p_id and layer = 'meeting' for update;
    if not found or v_old.created_by_staff_id is distinct from v_me or not public.is_conversation_member(v_old.conversation_id) then
      raise exception 'Only whoever planned this meeting changes it' using errcode = '42501';
    end if;
    update public.calendar_events
       set title = btrim(p_title), note = nullif(btrim(p_note), ''), starts_at = p_starts, ends_at = p_ends, recurrence = p_recurrence
     where id = p_id
    returning id into v_id;
    -- cancelled occurrences no longer match once the time or the repetition moves
    if (v_old.starts_at, v_old.recurrence) is distinct from (p_starts, p_recurrence) then
      delete from public.calendar_event_exceptions x where x.event_id = p_id;
    end if;
    insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
      values (v_old.hotel_id, v_name, 'meeting.plan_edit', 'calendar_event', v_id::text,
              jsonb_build_object('title', btrim(p_title), 'conversation_id', v_old.conversation_id, 'conversation', public.conversation_label(v_old.conversation_id)));
    perform public.meeting_plan_touch(v_id);
  end if;

  delete from public.calendar_event_rappels r where r.event_id = v_id and not (r.minutes_before = any (coalesce(p_rappels, '{}')));
  insert into public.calendar_event_rappels (event_id, minutes_before)
    select v_id, m from unnest(coalesce(p_rappels, '{}')) as m
    on conflict do nothing;
  return v_id;
end $$;
revoke all on function public.meeting_plan_save(bigint, bigint, text, text, timestamptz, timestamptz, jsonb, integer[]) from public, anon;
grant execute on function public.meeting_plan_save(bigint, bigint, text, text, timestamptz, timestamptz, jsonb, integer[]) to authenticated;

-- Its author cancels one occurrence of a series (p_occurrence) or the whole meeting.
-- False when it is gone or not theirs.
create or replace function public.meeting_plan_delete(p_id bigint, p_occurrence timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.calendar_events;
  v_name text;
begin
  select * into v from public.calendar_events where id = p_id and layer = 'meeting' for update;
  if not found or v.created_by_staff_id is distinct from public.app_staff_id() then return false; end if;
  select full_name into v_name from public.staff where id = v.created_by_staff_id;
  insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
    values (v.hotel_id, v_name, 'meeting.plan_cancel', 'calendar_event', v.id::text,
            jsonb_build_object('title', v.title, 'conversation_id', v.conversation_id, 'conversation', public.conversation_label(v.conversation_id),
                               'occurrence', p_occurrence));
  if p_occurrence is not null and v.recurrence is not null then
    insert into public.calendar_event_exceptions (event_id, occurrence_start) values (p_id, p_occurrence) on conflict do nothing;
    perform public.meeting_plan_touch(p_id);
    return true;
  end if;
  perform public.meeting_plan_touch(p_id);
  delete from public.calendar_events where id = p_id;
  return true;
end $$;
revoke all on function public.meeting_plan_delete(bigint, timestamptz) from public, anon;
grant execute on function public.meeting_plan_delete(bigint, timestamptz) to authenticated;

-- 4. Joining a planned meeting --------------------------------------------------------------
-- From 10 minutes before an occurrence to its end, a member opens its meeting, or gets the
-- one already live in the conversation. Nobody is rung here: the start already rang.
create or replace function public.meeting_start_planned(p_event bigint, p_occurrence timestamptz)
returns public.meetings
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.calendar_events;
  v public.meetings;
  v_me bigint := public.app_staff_id();
  v_name text;
  v_end timestamptz;
begin
  select * into e from public.calendar_events where id = p_event and layer = 'meeting';
  if not found or v_me is null or not public.is_conversation_member(e.conversation_id) then
    raise exception 'Only a member of this conversation joins its meetings' using errcode = '42501';
  end if;
  select o.occurrence_end into v_end
    from public.calendar_occurrences(e.starts_at, e.ends_at, e.recurrence, p_occurrence, p_occurrence + interval '1 second') o
   where o.occurrence_start = p_occurrence
     and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = p_occurrence);
  if v_end is null or now() < p_occurrence - interval '10 minutes' or now() >= v_end then
    raise exception 'This meeting is not open now' using errcode = '22023';
  end if;

  select * into v from public.meetings where conversation_id = e.conversation_id and ended_at is null;
  if found then return v; end if;
  begin
    insert into public.meetings (hotel_id, conversation_id, started_by, event_id, occurrence_start)
      values (e.hotel_id, e.conversation_id, v_me, e.id, p_occurrence)
      returning * into v;
  exception when unique_violation then
    select * into v from public.meetings where conversation_id = e.conversation_id and ended_at is null;
    return v;
  end;
  insert into public.messages (hotel_id, conversation_id, sender_staff_id, kind, meeting_id)
    values (v.hotel_id, v.conversation_id, v_me, 'meeting', v.id);
  select full_name into v_name from public.staff where id = v_me;
  insert into public.activity_log (hotel_id, actor_name, action, entity, entity_id, details)
    values (v.hotel_id, v_name, 'meeting.start', 'meeting', v.id::text,
            jsonb_build_object('conversation_id', v.conversation_id, 'conversation', public.conversation_label(v.conversation_id), 'title', e.title));
  return v;
end $$;
revoke all on function public.meeting_start_planned(bigint, timestamptz) from public, anon;
grant execute on function public.meeting_start_planned(bigint, timestamptz) to authenticated;

-- 5. The ring at the start ----------------------------------------------------------------
create table if not exists public.meeting_rings (
  event_id bigint not null references public.calendar_events (id) on delete cascade,
  occurrence_start timestamptz not null,
  rung_at timestamptz not null default now(),
  primary key (event_id, occurrence_start)
);
alter table public.meeting_rings enable row level security;
-- no rule, no grant: only the ringer (security definer) touches it
revoke all on public.meeting_rings from anon, authenticated;

-- Every minute: each occurrence that started in the last 2 minutes rings its members' apps once.
create or replace function public.ring_due_planned_meetings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  m record;
  n integer := 0;
begin
  for r in
    with due as (
      select e.id, e.conversation_id, e.title, o.occurrence_start
        from public.calendar_events e
       cross join lateral public.calendar_occurrences(e.starts_at, e.ends_at, e.recurrence, now() - interval '2 minutes', now() + interval '1 second') o
       where e.layer = 'meeting'
         and (e.recurrence is not null or e.starts_at > now() - interval '1 day')
         and o.occurrence_start <= now() and o.occurrence_start > now() - interval '2 minutes'
         and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = o.occurrence_start)
    ),
    marked as (
      insert into public.meeting_rings (event_id, occurrence_start)
      select id, occurrence_start from due
      on conflict do nothing
      returning event_id, occurrence_start
    )
    select due.* from due join marked on marked.event_id = due.id and marked.occurrence_start = due.occurrence_start
  loop
    for m in select staff_id from public.conversation_members where conversation_id = r.conversation_id loop
      perform realtime.send(
        jsonb_build_object('event_id', r.id, 'occurrence', r.occurrence_start, 'conversation_id', r.conversation_id, 'title', r.title),
        'meeting_planned', 'inbox:' || m.staff_id, true);
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ring_due_planned_meetings() from public, anon, authenticated;

select cron.schedule('ring-planned-meetings', '* * * * *', 'select public.ring_due_planned_meetings()');

-- 6. Rappels: a meeting's go to the members of its conversation -----------------------------
-- As 20261207140000, plus those members.
create or replace function public.send_due_event_rappels()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  with due as (
    select e.id, e.hotel_id, e.title, e.all_day, e.created_by_staff_id, e.conversation_id, r.minutes_before, o.occurrence_start,
           public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) as rappel_at
      from public.calendar_events e
      join public.calendar_event_rappels r on r.event_id = e.id
     cross join lateral public.calendar_occurrences(
             e.starts_at, e.ends_at, e.recurrence,
             now() - interval '1 day', now() + make_interval(mins => r.minutes_before) + interval '2 days') o
     where (e.recurrence is not null or e.ends_at > now() - interval '1 day')
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) <= now()
       and public.calendar_rappel_at(o.occurrence_start, e.all_day, r.minutes_before) >= r.created_at - interval '1 minute'
       and now() < case when e.all_day then o.occurrence_end else o.occurrence_start + interval '15 minutes' end
       and not exists (select 1 from public.calendar_event_exceptions x where x.event_id = e.id and x.occurrence_start = o.occurrence_start)
  ),
  marked as (
    insert into public.calendar_rappel_sends (event_id, minutes_before, occurrence_start)
    select id, minutes_before, occurrence_start from due
    on conflict do nothing
    returning event_id, minutes_before, occurrence_start
  ),
  fresh as (
    select due.*,
           case
             when now() - due.rappel_at <= interval '15 minutes' then due.minutes_before
             else greatest(0, floor(extract(epoch from (due.occurrence_start - now())) / 60))::int
           end as minutes_left
      from due join marked m
        on m.event_id = due.id and m.minutes_before = due.minutes_before and m.occurrence_start = due.occurrence_start
  ),
  recipients as (
    select f.*, p.staff_id from fresh f join public.calendar_event_people p on p.event_id = f.id
    union
    select f.*, s.id from fresh f
      join public.calendar_event_departments d on d.event_id = f.id
      join public.staff s on s.department = d.department and s.hotel_id = f.hotel_id and s.user_id is not null
    union
    select f.*, c.staff_id from fresh f join public.conversation_members c on c.conversation_id = f.conversation_id
    union
    select f.*, f.created_by_staff_id from fresh f
     where f.created_by_staff_id is not null
       and f.conversation_id is null
       and not exists (select 1 from public.calendar_event_people p where p.event_id = f.id)
       and not exists (select 1 from public.calendar_event_departments d where d.event_id = f.id)
  )
  insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
  select r.hotel_id, r.staff_id, 'event.soon',
         public.calendar_rappel_title(
           case
             when r.minutes_left = r.minutes_before or r.all_day then r.minutes_left
             when r.minutes_left >= 1440 then (r.minutes_left + 720) / 1440 * 1440
             when r.minutes_left >= 60 then (r.minutes_left + 30) / 60 * 60
             else r.minutes_left
           end, r.all_day) || ' : ' || r.title,
         'Le ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'DD/MM/YYYY')
           || case when r.all_day then '' else ' à ' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'HH24:MI') end,
         case when r.conversation_id is not null then '/messages/' || r.conversation_id
              else '/calendar?date=' || to_char(r.occurrence_start at time zone 'Africa/Tunis', 'YYYY-MM-DD') || '&event=' || r.id end
    from recipients r;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_event_rappels() from public, anon, authenticated;

-- 7. The list says « Réunion » for a plan's line too (same columns: replaced in place) ----------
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
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind <> 'text',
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
           last.body, last.sender_name, last.deleted_at is not null, last.voice, last.kind <> 'text', 0::bigint, null, null, null,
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
