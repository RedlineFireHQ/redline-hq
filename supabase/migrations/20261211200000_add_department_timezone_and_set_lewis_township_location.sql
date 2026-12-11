-- Store each department's IANA time zone and configure Lewis Township's location.
alter table public.departments
  add column if not exists timezone text;

update public.departments
set city = 'Council Bluffs',
    state = 'IA',
    timezone = 'America/Chicago'
where id = 'e4c3929f-17a6-42c0-b9fd-e6bf193dce8f'
  and name = 'Lewis Township Fire and Rescue';
