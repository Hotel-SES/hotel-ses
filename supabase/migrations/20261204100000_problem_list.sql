-- =====================================================================
-- MIGRATION: the hotel's own lists, starting with the problems a request is about
--
--   list_items              items of the hotel's lists (today: list = 'problem'),
--                           managed in the app (« Listes ») by the IT manager and the admin
--   reclamations.other_problem   what the problem is, in words, when it is « Autre »
--
-- A request keeps the problem's code (reclamations.category), never its words: renaming
-- an item renames it everywhere. Items are archived, never deleted: old requests keep
-- their label. « Autre » (code 'Other') is not an item; it is always offered, and then
-- needs its own words.
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.list_items (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  list text not null check (list in ('problem')),
  -- problems: the service it is offered under (a department code); null: under none
  department text,
  code text not null check (char_length(code) between 1 and 60),
  label text not null check (char_length(btrim(label)) between 2 and 60),
  position integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  constraint list_items_code_unique unique (hotel_id, list, code),
  constraint list_items_not_other check (code <> 'Other')
);
create index if not exists idx_list_items_list on public.list_items (hotel_id, list, department, position);

alter table public.list_items enable row level security;
drop policy if exists list_items_read on public.list_items;
drop policy if exists list_items_insert on public.list_items;
drop policy if exists list_items_update on public.list_items;
-- everyone signed in reads their hotel's lists (forms and labels need them)
create policy list_items_read on public.list_items for select to authenticated
  using (public.app_role() <> '' and hotel_id = public.app_hotel_id());
-- the IT manager and the admin change them
create policy list_items_insert on public.list_items for insert to authenticated
  with check (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id());
create policy list_items_update on public.list_items for update to authenticated
  using (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id())
  with check (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id());

-- no delete: an item is archived; its code and list never change once used
revoke all on public.list_items from anon, authenticated;
grant select on public.list_items to authenticated;
grant insert (list, department, code, label, position) on public.list_items to authenticated;
grant update (department, label, position, archived_at) on public.list_items to authenticated;

-- The problems of today's forms, the Sécurité ones, and every code old requests use.
-- 'General' and 'Urgent' were Sécurité's fallback: archived, replaced by real problems.
insert into public.list_items (hotel_id, list, department, code, label, position, archived_at)
select h.id, 'problem', v.department, v.code, v.label, v.position, case when v.archived then now() end
from (select id from public.hotels order by id limit 1) h,
(values
  ('TECHNICAL', 'A/C', 'Climatisation inefficace', 10, false),
  ('TECHNICAL', 'Plumbing', 'Fuite lavabo / douche', 20, false),
  ('TECHNICAL', 'Electrical', 'Panne d’éclairage / d’électricité', 30, false),
  ('TECHNICAL', 'TV/Audio', 'TV / télécommande en panne', 40, false),
  ('TECHNICAL', 'Lock', 'Serrure de porte difficile', 50, false),
  ('HOUSEKEEPING', 'Towels', 'Serviettes supplémentaires', 10, false),
  ('HOUSEKEEPING', 'Bedding', 'Couverture / oreiller supplémentaire', 20, false),
  ('HOUSEKEEPING', 'Toiletries', 'Réassort shampooing & savon', 30, false),
  ('HOUSEKEEPING', 'Cleaning', 'Nettoyage urgent du sol', 40, false),
  ('HOUSEKEEPING', 'Minibar', 'Réassort du minibar', 50, false),
  ('FOOD_AND_BEVERAGE', 'Room Service', 'Room service en retard ou erroné', 10, false),
  ('FOOD_AND_BEVERAGE', 'Breakfast', 'Petit-déjeuner incomplet ou en retard', 20, false),
  ('FOOD_AND_BEVERAGE', 'Food Quality', 'Qualité des plats (froid, mal cuit)', 30, false),
  ('FOOD_AND_BEVERAGE', 'Drinks', 'Service du bar (attente, erreur)', 40, false),
  ('FOOD_AND_BEVERAGE', 'Billing', 'Erreur de facturation restaurant / bar', 50, false),
  ('CONCIERGE', 'Luggage', 'Prise en charge des bagages', 10, false),
  ('CONCIERGE', 'Transport', 'Transfert aéroport', 20, false),
  ('CONCIERGE', 'Keycard', 'Reprogrammation de carte-clé', 30, false),
  ('SECURITY', 'Noise', 'Bruit / tapage', 10, false),
  ('SECURITY', 'Intruder', 'Personne suspecte / accès non autorisé', 20, false),
  ('SECURITY', 'LostFound', 'Objet perdu ou trouvé', 30, false),
  ('SECURITY', 'Alarm', 'Alarme ou détecteur de fumée', 40, false),
  ('SECURITY', 'Safe', 'Coffre-fort bloqué', 50, false),
  ('SECURITY', 'General', 'Demande client générale', 900, true),
  ('SECURITY', 'Urgent', 'Intervention prioritaire', 910, true)
) as v (department, code, label, position, archived)
on conflict on constraint list_items_code_unique do nothing;

-- « Autre »: the words for it, required with it and only with it
alter table public.reclamations add column if not exists other_problem text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reclamations_other_problem') then
    alter table public.reclamations add constraint reclamations_other_problem check (
      case when category = 'Other'
        then other_problem is not null and char_length(btrim(other_problem)) between 2 and 60
        else other_problem is null
      end
    );
  end if;
end $$;

-- Check after running:
--   select department, count(*) filter (where archived_at is null) as offered, count(*) from public.list_items group by 1 order by 1;
--   select count(*) from public.reclamations r where category <> 'Other'
--     and not exists (select 1 from public.list_items i where i.list = 'problem' and i.code = r.category);   -- 0
