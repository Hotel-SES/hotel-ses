-- Service technique: the lamps under their local names, with the code printed on the box, and the bayonet lamp (B22).
-- A label the hotel changed itself is left alone. Re-runnable.

update public.list_items i
set label = v.label
from (values
  ('ScrewLamp', 'Lampe grosse vis (E27)', 'Lampe filetage E27'),
  ('SmallScrewLamp', 'Lampe petite vis (E14)', 'Lampe filetage E14 (flamme)')
) as v (code, was, label)
where i.list = 'problem' and i.department = 'TECHNICAL' and i.code = v.code and i.label = v.was;

update public.list_items
set position = 35
where list = 'problem' and department = 'TECHNICAL' and code = 'Spot' and position = 34;

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'problem', 'TECHNICAL', 'BayonetLamp', 'Lampe baïonnette B22', 34
from public.hotels h
where not exists (
  select 1 from public.list_items i
  where i.hotel_id = h.id and i.list = 'problem' and i.department = 'TECHNICAL' and lower(btrim(i.label)) = 'lampe baïonnette b22'
)
on conflict on constraint list_items_code_unique do nothing;
