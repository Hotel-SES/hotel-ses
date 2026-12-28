alter table public.reminders
  add column if not exists created_by_staff_id bigint references public.staff (id) on delete set null default public.app_staff_id();
update public.reminders set created_by_staff_id = staff_id where created_by_staff_id is null;
create index if not exists idx_reminders_author on public.reminders (created_by_staff_id, remind_at);

drop policy if exists reminders_own_read on public.reminders;
drop policy if exists reminders_own_insert on public.reminders;
drop policy if exists reminders_own_update on public.reminders;
drop policy if exists reminders_own_delete on public.reminders;
drop policy if exists reminders_read on public.reminders;
drop policy if exists reminders_insert on public.reminders;
drop policy if exists reminders_update on public.reminders;
drop policy if exists reminders_delete on public.reminders;

create policy reminders_read on public.reminders for select to authenticated
  using (staff_id = public.app_staff_id() or created_by_staff_id = public.app_staff_id());
create policy reminders_insert on public.reminders for insert to authenticated
  with check (
    created_by_staff_id = public.app_staff_id()
    and (staff_id = public.app_staff_id() or public.app_role() in ('gm', 'rh', 'admin'))
  );
create policy reminders_update on public.reminders for update to authenticated
  using (staff_id = public.app_staff_id() or created_by_staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id() or created_by_staff_id = public.app_staff_id());
create policy reminders_delete on public.reminders for delete to authenticated
  using (staff_id = public.app_staff_id() or created_by_staff_id = public.app_staff_id());

revoke all on public.reminders from anon, authenticated;
grant select, delete on public.reminders to authenticated;
grant insert (staff_id, title, note, remind_at) on public.reminders to authenticated;
grant update (title, note, remind_at, done_at) on public.reminders to authenticated;

create or replace function public.reminders_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.app_staff_id() is not null
     and new.created_by_staff_id is distinct from public.app_staff_id()
     and (new.title, new.note, new.remind_at, new.staff_id) is distinct from (old.title, old.note, old.remind_at, old.staff_id) then
    raise exception 'Seul l''auteur d''un rappel peut le modifier.' using errcode = '42501';
  end if;
  if new.created_by_staff_id is distinct from old.created_by_staff_id then
    raise exception 'L''auteur d''un rappel ne change pas.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists reminders_guard on public.reminders;
create trigger reminders_guard before update on public.reminders
  for each row execute function public.reminders_guard();

create or replace function public.send_due_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  with due as (
    update public.reminders r
       set notified_at = now()
     where r.notified_at is null
       and r.done_at is null
       and r.remind_at <= now()
    returning r.hotel_id, r.staff_id, r.created_by_staff_id, r.title, r.note, r.remind_at
  )
  insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
  select d.hotel_id, d.staff_id, 'reminder', 'Rappel : ' || d.title,
         nullif(concat_ws(' · ',
           case when d.created_by_staff_id is distinct from d.staff_id then 'De la part de ' || a.full_name end,
           d.note), ''),
         '/calendar?date=' || to_char(d.remind_at at time zone 'Africa/Tunis', 'YYYY-MM-DD')
    from due d
    left join public.staff a on a.id = d.created_by_staff_id;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_reminders() from public, anon, authenticated;
