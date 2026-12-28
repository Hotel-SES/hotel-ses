-- Service technique: the screw lamp by size, large (E27) or small (E14): the bulb to bring differs.
-- A label the hotel changed itself is left alone. Re-runnable.

update public.list_items
set label = 'Lampe grosse vis (E27)'
where list = 'problem' and department = 'TECHNICAL' and code = 'ScrewLamp' and label = 'Lampe à vis';

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'problem', 'TECHNICAL', 'SmallScrewLamp', 'Lampe petite vis (E14)', 33
from public.hotels h
where not exists (
  select 1 from public.list_items i
  where i.hotel_id = h.id and i.list = 'problem' and i.department = 'TECHNICAL' and lower(btrim(i.label)) = 'lampe petite vis (e14)'
)
on conflict on constraint list_items_code_unique do nothing;
