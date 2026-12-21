-- Assignment managers may replace assignment link rows when editing a group.
-- Permanent deletion of the assignment group itself remains administrator-only.
drop policy if exists responsibility_assets_department_delete on public.responsibility_assignment_assets;
create policy responsibility_assets_department_delete on public.responsibility_assignment_assets for delete to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
drop policy if exists responsibility_members_department_delete on public.responsibility_assignment_members;
create policy responsibility_members_department_delete on public.responsibility_assignment_members for delete to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
