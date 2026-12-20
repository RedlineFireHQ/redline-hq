-- Create assignment notifications through the authenticated request.
create or replace function public.create_responsibility_assignment_notifications(p_group_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.members%rowtype;
  v_group public.responsibility_assignment_groups%rowtype;
  v_asset_labels text;
  v_inserted integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_group
  from public.responsibility_assignment_groups
  where id = p_group_id;

  if not found then
    raise exception 'Assignment not found';
  end if;

  select * into v_actor
  from public.members
  where auth_user_id = auth.uid()
    and department_id = v_group.department_id
    and active = true
  limit 1;

  if not found then
    raise exception 'Active department membership required';
  end if;

  if lower(coalesce(v_actor.role, '')) <> 'administrator'
     and not public.member_has_app_permission(v_group.department_id, 'apparatus_management') then
    raise exception 'Assignment management permission required';
  end if;

  select string_agg(asset_label, ', ' order by asset_label)
  into v_asset_labels
  from public.responsibility_assignment_assets
  where group_id = v_group.id
    and department_id = v_group.department_id;

  if coalesce(v_asset_labels, '') = '' then
    raise exception 'Assignment has no equipment assets';
  end if;

  insert into public.notifications (
    department_id, member_id, type, title, body, href
  )
  select
    v_group.department_id,
    ram.member_id,
    'equipment_assignment',
    'New equipment responsibility assignment',
    'You have been assigned responsibility for ' || v_asset_labels ||
      '. Dates: ' || v_group.start_date::text || ' through ' || v_group.end_date::text || '.',
    '/apparatus/assignments'
  from public.responsibility_assignment_members ram
  where ram.group_id = v_group.id
    and ram.department_id = v_group.department_id;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.create_responsibility_assignment_notifications(uuid) from public;
revoke all on function public.create_responsibility_assignment_notifications(uuid) from anon;
grant execute on function public.create_responsibility_assignment_notifications(uuid) to authenticated;
