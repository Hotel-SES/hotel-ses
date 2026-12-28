-- HR sees « Chambres » in Analyses, like the direction
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, 'rh', 'analytics.rooms' from public.hotels h
on conflict do nothing;
