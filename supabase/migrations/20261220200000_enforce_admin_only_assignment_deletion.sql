drop policy if exists responsibility_groups_department_manage on public.responsibility_assignment_groups;
create policy responsibility_groups_department_insert on public.responsibility_assignment_groups for insert to authenticated with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_groups.department_id,'apparatus_management')))
);
create policy responsibility_groups_department_update on public.responsibility_assignment_groups for update to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_groups.department_id,'apparatus_management')))
) with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_groups.department_id,'apparatus_management')))
);
create policy responsibility_groups_department_delete_admin on public.responsibility_assignment_groups for delete to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,''))='administrator')
);
drop policy if exists responsibility_members_department_manage on public.responsibility_assignment_members;
create policy responsibility_members_department_insert on public.responsibility_assignment_members for insert to authenticated with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_members.department_id,'apparatus_management')))
);
create policy responsibility_members_department_update on public.responsibility_assignment_members for update to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_members.department_id,'apparatus_management')))
) with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_members.department_id,'apparatus_management')))
);
create policy responsibility_members_department_delete_admin on public.responsibility_assignment_members for delete to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,''))='administrator')
);
drop policy if exists responsibility_assets_department_manage on public.responsibility_assignment_assets;
create policy responsibility_assets_department_insert on public.responsibility_assignment_assets for insert to authenticated with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_assets.department_id,'apparatus_management')))
);
create policy responsibility_assets_department_update on public.responsibility_assignment_assets for update to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_assets.department_id,'apparatus_management')))
) with check (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_assets.department_id,'apparatus_management')))
);
create policy responsibility_assets_department_delete_admin on public.responsibility_assignment_assets for delete to authenticated using (
 exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,''))='administrator')
);
