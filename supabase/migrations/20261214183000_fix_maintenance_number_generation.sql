-- Fix maintenance numbering: COUNT(*) + 1 reused numbers whenever historical
-- records had gaps (for example MT-2026-0001 and -0002 were absent).
-- Serialize number generation and choose MAX suffix + 1 instead.
create or replace function public.generate_maintenance_number()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_year text;
  v_next integer;
begin
  if new.maintenance_number is not null and btrim(new.maintenance_number) <> '' then
    return new;
  end if;

  v_year := to_char(coalesce(new.service_date, now()), 'YYYY');

  -- The maintenance_number unique constraint is global, so serialize globally
  -- for each year rather than by department.
  perform pg_advisory_xact_lock(hashtext('maintenance_records:' || v_year));

  select coalesce(max(substring(maintenance_number from '^MT-' || v_year || '-([0-9]+)$')::integer), 0) + 1
    into v_next
  from public.maintenance_records
  where maintenance_number ~ ('^MT-' || v_year || '-[0-9]+$');

  new.maintenance_number := 'MT-' || v_year || '-' || lpad(v_next::text, 4, '0');
  return new;
end;
$function$;
