update public.staff set department = 'MANAGEMENT'
where role = 'master' and department <> 'MANAGEMENT';
