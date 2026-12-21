-- Keep assignment links inside the same department as their parent group and assigned member.
create unique index if not exists responsibility_assignment_groups_id_department_uidx
  on public.responsibility_assignment_groups (id, department_id);
create unique index if not exists members_id_department_uidx
  on public.members (id, department_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'responsibility_assignment_members_group_department_fkey') then
    alter table public.responsibility_assignment_members
      add constraint responsibility_assignment_members_group_department_fkey
      foreign key (group_id, department_id)
      references public.responsibility_assignment_groups (id, department_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'responsibility_assignment_members_member_department_fkey') then
    alter table public.responsibility_assignment_members
      add constraint responsibility_assignment_members_member_department_fkey
      foreign key (member_id, department_id)
      references public.members (id, department_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'responsibility_assignment_assets_group_department_fkey') then
    alter table public.responsibility_assignment_assets
      add constraint responsibility_assignment_assets_group_department_fkey
      foreign key (group_id, department_id)
      references public.responsibility_assignment_groups (id, department_id)
      on delete cascade not valid;
  end if;
end $$;

alter table public.responsibility_assignment_members
  validate constraint responsibility_assignment_members_group_department_fkey;
alter table public.responsibility_assignment_members
  validate constraint responsibility_assignment_members_member_department_fkey;
alter table public.responsibility_assignment_assets
  validate constraint responsibility_assignment_assets_group_department_fkey;
