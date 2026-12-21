-- Allow authorized department managers to create in-app notifications for active
-- members of their own department. This is needed by responsibility assignments.
drop policy if exists notifications_insert_department_managers on public.notifications;
create policy notifications_insert_department_managers
on public.notifications
for insert
to authenticated
with check (
  exists (
    select 1
    from public.members target
    join public.members actor
      on actor.department_id = target.department_id
    where target.id = notifications.member_id
      and target.department_id = notifications.department_id
      and target.active = true
      and actor.auth_user_id = auth.uid()
      and actor.active = true
      and (
        lower(coalesce(actor.role, '')) in ('administrator', 'officer')
        or public.member_has_app_permission(actor.department_id, 'apparatus_management')
      )
  )
);