-- Dedicated permission for the central Equipment & Asset Assignments feature.
-- This permission is independent from apparatus_management and inventory permissions.
insert into public.app_permissions (key,label,description,active,sort_order)
values ('responsibility_assignment_management','Manage Equipment & Asset Assignments','Create, edit, and archive department equipment and asset responsibility assignments. Does not grant apparatus or inventory management.',true,55)
on conflict (key) do update set label=excluded.label,description=excluded.description,active=true,sort_order=excluded.sort_order;

drop policy if exists responsibility_assets_department_insert on public.responsibility_assignment_assets;
drop policy if exists responsibility_assets_department_update on public.responsibility_assignment_assets;
drop policy if exists responsibility_assets_department_delete on public.responsibility_assignment_assets;
create policy responsibility_assets_department_insert on public.responsibility_assignment_assets for insert to authenticated
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
create policy responsibility_assets_department_update on public.responsibility_assignment_assets for update to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')))
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
create policy responsibility_assets_department_delete on public.responsibility_assignment_assets for delete to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,''))='administrator'));

drop policy if exists responsibility_groups_department_insert on public.responsibility_assignment_groups;
drop policy if exists responsibility_groups_department_update on public.responsibility_assignment_groups;
create policy responsibility_groups_department_insert on public.responsibility_assignment_groups for insert to authenticated
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
create policy responsibility_groups_department_update on public.responsibility_assignment_groups for update to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')))
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));

drop policy if exists responsibility_members_department_insert on public.responsibility_assignment_members;
drop policy if exists responsibility_members_department_update on public.responsibility_assignment_members;
drop policy if exists responsibility_members_department_delete on public.responsibility_assignment_members;
create policy responsibility_members_department_insert on public.responsibility_assignment_members for insert to authenticated
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
create policy responsibility_members_department_update on public.responsibility_assignment_members for update to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')))
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
create policy responsibility_members_department_delete on public.responsibility_assignment_members for delete to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,''))='administrator'));

-- Assigned members can read their own assignments; assignment managers can read all.
drop policy if exists responsibility_groups_department_select on public.responsibility_assignment_groups;
create policy responsibility_groups_department_select on public.responsibility_assignment_groups for select to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true
and (public.member_has_app_permission(m.department_id,'responsibility_assignment_management') or exists(select 1 from public.responsibility_assignment_members ram where ram.group_id=responsibility_assignment_groups.id and ram.department_id=m.department_id and ram.member_id=m.id))));
drop policy if exists responsibility_assets_department_select on public.responsibility_assignment_assets;
create policy responsibility_assets_department_select on public.responsibility_assignment_assets for select to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true
and (public.member_has_app_permission(m.department_id,'responsibility_assignment_management') or exists(select 1 from public.responsibility_assignment_members ram where ram.group_id=responsibility_assignment_assets.group_id and ram.department_id=m.department_id and ram.member_id=m.id))));
drop policy if exists responsibility_members_department_select on public.responsibility_assignment_members;
create policy responsibility_members_department_select on public.responsibility_assignment_members for select to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true
and (public.member_has_app_permission(m.department_id,'responsibility_assignment_management') or responsibility_assignment_members.member_id=m.id)));

drop policy if exists responsibility_assignment_audit_manage on public.responsibility_assignment_audit;
create policy responsibility_assignment_audit_manage on public.responsibility_assignment_audit for insert to authenticated
with check (exists(select 1 from public.members m where m.department_id=responsibility_assignment_audit.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));
drop policy if exists responsibility_assignment_audit_read on public.responsibility_assignment_audit;
create policy responsibility_assignment_audit_read on public.responsibility_assignment_audit for select to authenticated
using (exists(select 1 from public.members m where m.department_id=responsibility_assignment_audit.department_id and m.auth_user_id=auth.uid() and m.active=true and public.member_has_app_permission(m.department_id,'responsibility_assignment_management')));

create or replace function public.create_responsibility_assignment_notifications(p_group_id uuid)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_group public.responsibility_assignment_groups%rowtype; v_asset_labels text; v_inserted integer;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_group from public.responsibility_assignment_groups where id=p_group_id;
 if not found then raise exception 'Assignment not found'; end if;
 if not exists(select 1 from public.members m where m.auth_user_id=auth.uid() and m.department_id=v_group.department_id and m.active=true
 and public.member_has_app_permission(v_group.department_id,'responsibility_assignment_management')) then
   raise exception 'Assignment management permission required';
 end if;
 select string_agg(asset_label, ', ' order by asset_label) into v_asset_labels from public.responsibility_assignment_assets where group_id=v_group.id and department_id=v_group.department_id;
 if coalesce(v_asset_labels,'')='' then raise exception 'Assignment has no equipment assets'; end if;
 insert into public.notifications(department_id,member_id,type,title,body,href)
 select v_group.department_id,ram.member_id,'equipment_assignment','New equipment responsibility assignment',
 'You have been assigned responsibility for '||v_asset_labels||'. Dates: '||v_group.start_date::text||' through '||v_group.end_date::text||'.','/apparatus/assignments'
 from public.responsibility_assignment_members ram where ram.group_id=v_group.id and ram.department_id=v_group.department_id;
 get diagnostics v_inserted=row_count; return v_inserted;
end;
$function$;

drop policy if exists notifications_insert_department_managers on public.notifications;
create policy notifications_insert_department_managers on public.notifications for insert to authenticated
with check (exists(select 1 from public.members target join public.members actor on actor.department_id=target.department_id
where target.id=notifications.member_id and target.department_id=notifications.department_id and target.active=true
and actor.auth_user_id=auth.uid() and actor.active=true
and public.member_has_app_permission(actor.department_id,'responsibility_assignment_management')));
