alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('problem', 'job'));

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'job', null, v.code, v.label, v.position
from (select id from public.hotels order by id limit 1) h,
(values
  ('manager', 'Manager', 10),
  ('receptionist', 'Réceptionniste', 20),
  ('maintenance', 'Technicien de maintenance', 30),
  ('governance', 'Gouvernante', 40),
  ('chef', 'Chef de cuisine', 50),
  ('cook', 'Cuisinier', 60),
  ('waiter', 'Serveur', 70),
  ('bartender', 'Barman', 80),
  ('concierge', 'Concierge', 90),
  ('security_officer', 'Agent de sécurité', 100),
  ('spa_therapist', 'Praticien spa', 110),
  ('housekeeper', 'Agent d’étage', 120),
  ('bellboy', 'Bagagiste', 130),
  ('accountant', 'Comptable', 140),
  ('hr_specialist', 'Chargé RH', 150),
  ('it_manager', 'Responsable informatique', 160),
  ('master', 'Administrateur', 170)
) as v (code, label, position)
on conflict on constraint list_items_code_unique do nothing;

insert into public.list_items (hotel_id, list, department, code, label, position)
select distinct on (s.hotel_id, s.role) s.hotel_id, 'job', null, s.role, initcap(replace(s.role, '_', ' ')), 900
from public.staff s
where s.role is not null and char_length(s.role) between 2 and 60
on conflict on constraint list_items_code_unique do nothing;

create or replace function public.staff_job_offered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.role is distinct from old.role then
    if not exists (
      select 1 from public.list_items i
      where i.list = 'job' and i.code = new.role and i.hotel_id = new.hotel_id and i.archived_at is null
    ) then
      raise exception 'La fonction % n’est pas dans la liste.', new.role using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists staff_job_offered on public.staff;
create trigger staff_job_offered
  before insert or update of role on public.staff
  for each row execute function public.staff_job_offered();

