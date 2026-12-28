-- Service technique: which hose failed (shower or toilet), listed after « Fuite lavabo / douche ».
-- An item the hotel already named so is left alone. Re-runnable.

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'problem', 'TECHNICAL', v.code, v.label, v.position
from public.hotels h,
(values
  ('ShowerHose', 'Flexible de douche', 22),
  ('ToiletHose', 'Flexible de toilette', 24)
) as v (code, label, position)
where not exists (
  select 1 from public.list_items i
  where i.hotel_id = h.id and i.list = 'problem' and i.department = 'TECHNICAL' and lower(btrim(i.label)) = lower(v.label)
)
on conflict on constraint list_items_code_unique do nothing;
