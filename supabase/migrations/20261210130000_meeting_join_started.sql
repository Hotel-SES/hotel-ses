-- meeting_join() also returns when the meeting started (the call's timer). Its columns
-- change, so it is dropped and created again; nothing deployed calls it yet.
drop function if exists public.meeting_join(bigint);
create function public.meeting_join(p_meeting bigint)
returns table (room text, conversation_id bigint, started_at timestamptz)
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
  return query select v.room, v.conversation_id, v.started_at;
end $$;
revoke all on function public.meeting_join(bigint) from public, anon;
grant execute on function public.meeting_join(bigint) to authenticated;
