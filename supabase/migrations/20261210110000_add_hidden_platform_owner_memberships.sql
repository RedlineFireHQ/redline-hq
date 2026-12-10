-- Redline HQ platform-owner memberships stay invisible to department personnel.
alter table public.members
  add column if not exists is_platform_owner boolean not null default false;

-- A department's normal personnel managers must not see or edit a platform-owner row.
drop policy if exists members_select_authenticated_active_department on public.members;
create policy members_select_authenticated_active_department
on public.members
for select
to authenticated
using (
  exists (
    select 1
    from public.auth_user_department_memberships audm
    where audm.auth_user_id = (select auth.uid())
      and audm.department_id = members.department_id
      and (audm.member_id = members.id or audm.can_manage_personnel = true)
  )
  and (
    coalesce(members.is_platform_owner, false) = false
    or members.auth_user_id = (select auth.uid())
  )
);

drop policy if exists members_update_by_department_admin on public.members;
create policy members_update_by_department_admin
on public.members
for update
to authenticated
using (
  exists (
    select 1
    from public.auth_user_department_memberships audm
    where audm.auth_user_id = (select auth.uid())
      and audm.department_id = members.department_id
      and audm.can_manage_personnel = true
  )
  and (
    coalesce(members.is_platform_owner, false) = false
    or members.auth_user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.auth_user_department_memberships audm
    where audm.auth_user_id = (select auth.uid())
      and audm.department_id = members.department_id
      and audm.can_manage_personnel = true
  )
  and (
    coalesce(members.is_platform_owner, false) = false
    or members.auth_user_id = (select auth.uid())
  )
);

-- The platform-owner marker can only be changed by trusted server/database administration.
revoke update (is_platform_owner) on public.members from anon, authenticated;
