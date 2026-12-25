-- Run by scripts/hotel_defaults.mjs, inside its transaction; `maho.keep` holds the usernames that stay.
-- Empties what people did and removes the accounts. Kept: the hotel, rooms, services, lists, rights and automatic groups.
create temp table kept on commit drop as
  select id, user_id from public.staff where username = any (string_to_array(current_setting('maho.keep'), ','));

do $$
begin
  if (select count(*) from kept) <> cardinality(string_to_array(current_setting('maho.keep'), ',')) then
    raise exception 'Unknown username in --keep';
  end if;
  if not exists (select 1 from public.staff s join kept k on k.id = s.id where s.app_role = 'admin' and s.is_active and s.user_id is not null) then
    raise exception 'Keep at least one active administrator';
  end if;
end $$;

create temp table setup on commit drop as
  select md5(concat((select json_agg(d order by d.id) from (select id, hotel_id, code, name, icon, description, receives_requests, archived_at, system from public.departments) d),
                    (select json_agg(l order by l.id) from public.list_items l),
                    (select json_agg(r order by r.hotel_id, r.role, r.capability) from public.role_capabilities r),
                    (select json_agg(h order by h.id) from public.hotels h),
                    (select json_agg(r order by r.id) from (select id, hotel_id, room_number, floor, block, qr_code_hash from public.rooms) r),
                    (select json_agg(c order by c.id) from (select id, hotel_id, name, department, automatic from public.conversations where automatic is not null) c))) as before;

alter table public.activity_log disable trigger activity_log_no_truncate;
alter table public.message_revisions disable trigger message_revisions_no_truncate;
-- no `cascade`: a table added later that refers to one of these stops the reset until it is listed
truncate public.absences, public.activity_log, public.calendar_event_departments, public.calendar_event_exceptions, public.calendar_event_people,
  public.calendar_event_rappels, public.calendar_events, public.calendar_rappel_sends, public.conversation_viewers, public.meeting_people,
  public.meeting_rings, public.meetings, public.message_attachments, public.message_reactions, public.message_revisions, public.messages,
  public.notifications, public.push_outbox, public.reclamation_photos, public.reclamations, public.reminders, public.residents,
  public.shift_entries, public.work_schedule restart identity;
alter table public.activity_log enable trigger activity_log_no_truncate;
alter table public.message_revisions enable trigger message_revisions_no_truncate;

delete from public.conversations where automatic is null;
delete from public.staff where id not in (select id from kept);
delete from auth.users where id not in (select user_id from kept where user_id is not null);
delete from public.conversation_members m using public.conversations c, public.staff s
 where c.id = m.conversation_id and s.id = m.staff_id and not public.belongs_to_group(c.automatic, c.department, s);
update public.conversations set last_message_at = null, created_at = now();
update public.departments d set head_of_department = null
 where not exists (select 1 from public.staff s where s.full_name = d.head_of_department and s.department = d.code);
update public.rooms set is_occupied = false, adult_count = 0, child_count = 0, cleaning_status = 'CLEAN', out_of_service_at = null, out_of_service_reason = null;

do $$
begin
  if (select before from setup) is distinct from
     md5(concat((select json_agg(d order by d.id) from (select id, hotel_id, code, name, icon, description, receives_requests, archived_at, system from public.departments) d),
                (select json_agg(l order by l.id) from public.list_items l),
                (select json_agg(r order by r.hotel_id, r.role, r.capability) from public.role_capabilities r),
                (select json_agg(h order by h.id) from public.hotels h),
                (select json_agg(r order by r.id) from (select id, hotel_id, room_number, floor, block, qr_code_hash from public.rooms) r),
                (select json_agg(c order by c.id) from (select id, hotel_id, name, department, automatic from public.conversations where automatic is not null) c))) then
    raise exception 'The reset changed the hotel''s setup';
  end if;
end $$;

select (select count(*) from public.departments) as services,
       (select count(*) from public.list_items where list = 'problem') as problems,
       (select count(*) from public.list_items where list = 'job') as jobs,
       (select count(*) from public.role_capabilities) as rights,
       (select count(*) from public.rooms) as rooms,
       (select string_agg(name, ', ' order by id) from public.conversations) as "groups",
       (select string_agg(username, ', ' order by id) from public.staff) as accounts,
       (select count(*) from auth.users) as sign_ins,
       (select count(*) from public.reclamations) as requests,
       (select count(*) from public.messages) as messages,
       (select count(*) from public.residents) as guests,
       (select count(*) from public.activity_log) as log_lines;
