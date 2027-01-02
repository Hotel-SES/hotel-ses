alter table public.reclamation_photos add column if not exists kind text not null default 'problem';
alter table public.reclamation_photos drop constraint if exists reclamation_photos_kind_check;
alter table public.reclamation_photos add constraint reclamation_photos_kind_check check (kind in ('problem', 'proof'));
grant insert (kind) on public.reclamation_photos to authenticated;

create table if not exists public.request_notes (
  id bigint generated always as identity primary key,
  reclamation_id bigint not null references public.reclamations (id) on delete cascade,
  body text not null check (body = btrim(body) and char_length(body) between 1 and 500),
  created_by_staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists request_notes_request on public.request_notes (reclamation_id);
create index if not exists request_notes_staff on public.request_notes (created_by_staff_id);

alter table public.request_notes enable row level security;
revoke all on public.request_notes from anon, authenticated;
grant select, delete on public.request_notes to authenticated;
grant insert (reclamation_id, body, created_by_staff_id) on public.request_notes to authenticated;
grant update (body) on public.request_notes to authenticated;

drop policy if exists request_notes_read on public.request_notes;
create policy request_notes_read on public.request_notes for select to authenticated
  using (exists (select 1 from public.reclamations r where r.id = reclamation_id));

drop policy if exists request_notes_add on public.request_notes;
create policy request_notes_add on public.request_notes for insert to authenticated
  with check (
    created_by_staff_id = (select public.app_staff_id())
    and exists (
      select 1 from public.reclamations r
       where r.id = reclamation_id
         and ((select public.app_role()) = 'admin' or ((select public.app_is_supervisor()) and r.department = (select public.app_department())))
    )
  );

drop policy if exists request_notes_edit on public.request_notes;
create policy request_notes_edit on public.request_notes for update to authenticated
  using (
    exists (
      select 1 from public.reclamations r
       where r.id = reclamation_id
         and ((select public.app_role()) = 'admin' or ((select public.app_is_supervisor()) and r.department = (select public.app_department())))
    )
  );

drop policy if exists request_notes_remove on public.request_notes;
create policy request_notes_remove on public.request_notes for delete to authenticated
  using (
    exists (
      select 1 from public.reclamations r
       where r.id = reclamation_id
         and ((select public.app_role()) = 'admin' or ((select public.app_is_supervisor()) and r.department = (select public.app_department())))
    )
  );

create or replace function public.request_note_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.edited_at := now();
  return new;
end $$;
revoke all on function public.request_note_edited() from public, anon, authenticated;
drop trigger if exists request_note_edited on public.request_notes;
create trigger request_note_edited before update of body on public.request_notes
  for each row when (new.body is distinct from old.body) execute function public.request_note_edited();

do $$
declare t text;
begin
  foreach t in array array['request_notes', 'reclamation_photos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
