create or replace function public.guard_platform_owner_flag()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.is_platform_owner is distinct from old.is_platform_owner
     and auth.uid() is not null then
    raise exception 'Platform owner status can only be changed by trusted administrators.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_platform_owner_flag on public.members;
create trigger trg_guard_platform_owner_flag
before update of is_platform_owner on public.members
for each row
execute function public.guard_platform_owner_flag();

notify pgrst, 'reload schema';