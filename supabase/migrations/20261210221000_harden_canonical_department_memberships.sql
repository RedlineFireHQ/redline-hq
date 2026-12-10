-- Canonical department membership hardening.
-- Only active linked non-platform-owner members are backfilled. Platform admin
-- access remains limited to platform_admins plus explicit department links.

insert into public.auth_user_department_memberships
  (auth_user_id, department_id, member_id, created_at, updated_at)
select m.auth_user_id, m.department_id, m.id, now(), now()
from public.members m
where m.auth_user_id is not null
  and coalesce(m.active,false) = true
  and coalesce(m.is_platform_owner,false) = false
on conflict (auth_user_id, department_id) do update
set member_id = excluded.member_id, updated_at = now()
where public.auth_user_department_memberships.member_id is null
   or public.auth_user_department_memberships.member_id = excluded.member_id;

-- Disable stale platform-admin placeholder rows incorrectly linked to a
-- department user. Preserve the rows, but remove their auth/email authority.
update public.members
set auth_user_id = null,
    active = false,
    is_platform_owner = false,
    email = 'disabled-platform-placeholder+' || id::text || '@invalid.local'
where id in (
  'c10377d4-cb94-42c3-8d11-66d3536a1097',
  '94720c1c-af80-4dbe-99e7-93882ead17d0'
)
and auth_user_id = '5eeeff18-d9e4-4ee6-9243-5a367b3d0f9c';

create or replace function public.member_has_app_permission(
  p_department_id uuid,
  p_permission_key text
) returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $function$
declare
  v_member_id uuid;
  v_role text;
  v_special_enabled boolean;
begin
  if auth.uid() is null or p_department_id is null then return false; end if;

  select m.id, lower(coalesce(m.role,'')), coalesce(m.special_permissions_enabled,false)
    into v_member_id, v_role, v_special_enabled
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.auth_user_id = auth.uid()
   and audm.department_id = m.department_id
   and audm.member_id = m.id
  where m.department_id = p_department_id
    and m.auth_user_id = auth.uid()
    and coalesce(m.active,false) = true
  limit 1;

  if v_member_id is null then return false; end if;
  if v_role = 'administrator' then return true; end if;
  if not v_special_enabled then return false; end if;

  return exists (
    select 1 from public.member_app_permissions map
    where map.department_id = p_department_id
      and map.member_id = v_member_id
      and map.permission_key = p_permission_key
  );
end;
$function$;

create or replace function public.resolve_authenticated_member_context(
  p_department_id uuid default null
)
returns table(
  status text, member_id uuid, department_id uuid, role text,
  special_permissions_enabled boolean, active_membership_count integer
)
language plpgsql stable security definer
set search_path = public, pg_temp
as $function$
declare
  v_auth_user_id uuid := auth.uid();
  v_count integer := 0;
  v_row record;
begin
  if v_auth_user_id is null then
    return query select 'unauthenticated'::text,null::uuid,null::uuid,null::text,null::boolean,0;
    return;
  end if;

  select count(*)::integer into v_count
  from public.auth_user_department_memberships audm
  join public.members m
    on m.id=audm.member_id and m.department_id=audm.department_id
   and m.auth_user_id=audm.auth_user_id
  where audm.auth_user_id=v_auth_user_id and coalesce(m.active,false)=true;

  if p_department_id is not null then
    select m.id member_id,m.department_id,lower(coalesce(m.role,'')) role,
           coalesce(m.special_permissions_enabled,false) special_permissions_enabled
      into v_row
    from public.auth_user_department_memberships audm
    join public.members m on m.id=audm.member_id and m.department_id=audm.department_id
    where audm.auth_user_id=v_auth_user_id
      and audm.department_id=p_department_id
      and m.auth_user_id=v_auth_user_id
      and coalesce(m.active,false)=true
    limit 1;

    if v_row.member_id is null then
      return query select 'membership_not_found_for_department'::text,null::uuid,null::uuid,null::text,null::boolean,v_count;
      return;
    end if;
    return query select 'ok'::text,v_row.member_id,v_row.department_id,v_row.role,v_row.special_permissions_enabled,v_count;
    return;
  end if;

  if v_count=0 then
    return query select 'no_active_membership'::text,null::uuid,null::uuid,null::text,null::boolean,0;
    return;
  elsif v_count>1 then
    return query select 'department_selection_required'::text,null::uuid,null::uuid,null::text,null::boolean,v_count;
    return;
  end if;

  select m.id member_id,m.department_id,lower(coalesce(m.role,'')) role,
         coalesce(m.special_permissions_enabled,false) special_permissions_enabled
    into v_row
  from public.auth_user_department_memberships audm
  join public.members m on m.id=audm.member_id and m.department_id=audm.department_id
  where audm.auth_user_id=v_auth_user_id and m.auth_user_id=v_auth_user_id
    and coalesce(m.active,false)=true
  limit 1;

  return query select 'ok'::text,v_row.member_id,v_row.department_id,v_row.role,v_row.special_permissions_enabled,1;
end;
$function$;

create or replace function public.claim_department_membership_by_code(p_registration_code text)
returns table(member_id uuid, department_id uuid, linked_auth_user_id uuid)
language plpgsql security definer volatile
set search_path = public, pg_temp
as $function$
declare
  v_department record;
  v_member record;
  v_auth_user_id uuid := auth.uid();
  v_auth_email text := lower(btrim(coalesce(auth.email(),'')));
begin
  if v_auth_user_id is null then raise exception 'Unauthorized: authentication is required.'; end if;
  select * into v_department
  from public.resolve_department_registration_code(p_registration_code) limit 1;
  if v_department.department_id is null then raise exception 'Validation error: invalid department registration code.'; end if;

  select * into v_member from public.members m
  where m.department_id=v_department.department_id
    and lower(coalesce(m.email,''))=v_auth_email
    and coalesce(m.active,false)=true limit 1;
  if v_member.id is null then raise exception 'Validation error: no active roster member matches the authenticated account email.'; end if;
  if v_member.auth_user_id is not null and v_member.auth_user_id<>v_auth_user_id then
    raise exception 'Conflict: this roster member is already linked to a different authentication account.';
  end if;

  update public.members set auth_user_id=v_auth_user_id where id=v_member.id;
  insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
  values(v_auth_user_id,v_member.department_id,v_member.id,now(),now())
  on conflict(auth_user_id,department_id) do update
  set member_id=excluded.member_id,updated_at=now();

  return query select v_member.id,v_member.department_id,v_auth_user_id;
end;
$function$;

create or replace function public.provision_platform_admin_department()
returns trigger language plpgsql security definer
set search_path = public, auth, pg_temp
as $function$
declare v_admin record; v_member_id uuid;
begin
  for v_admin in
    select pa.user_id,pa.email from public.platform_admins pa
    where pa.is_active=true and pa.user_id is not null
  loop
    insert into public.members(department_id,first_name,last_name,email,role,active,auth_user_id,is_platform_owner)
    values(new.id,'Redline HQ','IT Admin',v_admin.email,'Administrator',true,v_admin.user_id,true)
    on conflict do nothing;
    select m.id into v_member_id from public.members m
    where m.department_id=new.id and m.auth_user_id=v_admin.user_id
      and m.is_platform_owner=true and coalesce(m.active,false)=true limit 1;
    if v_member_id is not null then
      insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
      values(v_admin.user_id,new.id,v_member_id,now(),now())
      on conflict(auth_user_id,department_id) do update
      set member_id=excluded.member_id,updated_at=now();
    end if;
  end loop;
  return new;
end;
$function$;

create or replace function public.provision_platform_admin_user()
returns trigger language plpgsql security definer
set search_path = public, auth, pg_temp
as $function$
declare v_admin_email text; v_member record;
begin
  v_admin_email:=lower(btrim(coalesce(new.email,'')));
  if v_admin_email<>'it@redlinefirehq.com' then return new; end if;
  update public.platform_admins set user_id=new.id,is_active=true,updated_at=now()
  where email=v_admin_email and (user_id is null or user_id=new.id);
  if not found then return new; end if;

  insert into public.members(department_id,first_name,last_name,email,role,active,auth_user_id,is_platform_owner)
  select d.id,'Redline HQ','IT Admin',v_admin_email,'Administrator',true,new.id,true
  from public.departments d
  where not exists(select 1 from public.members m where m.department_id=d.id and m.auth_user_id=new.id and m.is_platform_owner=true)
  on conflict do nothing;

  for v_member in
    select m.id,m.department_id from public.members m
    where m.auth_user_id=new.id and m.is_platform_owner=true and coalesce(m.active,false)=true
  loop
    insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
    values(new.id,v_member.department_id,v_member.id,now(),now())
    on conflict(auth_user_id,department_id) do update
    set member_id=excluded.member_id,updated_at=now();
  end loop;
  return new;
end;
$function$;

-- Trigger functions and legacy account creation are not client RPC endpoints.
revoke all on function public.provision_platform_admin_department() from public, anon, authenticated;
revoke all on function public.provision_platform_admin_user() from public, anon, authenticated;
revoke all on function public.register_department_member_account(text,text,text) from public, anon, authenticated;
revoke all on function public.validate_department_registration_candidate(text,text) from public, authenticated;
grant execute on function public.validate_department_registration_candidate(text,text) to anon;
revoke all on function public.claim_department_membership_by_code(text) from public, anon;
grant execute on function public.claim_department_membership_by_code(text) to authenticated;

-- This action checks authenticated membership and inventory permission internally.
revoke all on function public.postpone_ems_container_replacement_actions(uuid) from public, anon;
grant execute on function public.postpone_ems_container_replacement_actions(uuid) to authenticated;

-- All helper resolvers that act on behalf of a department member use the
-- same canonical membership link.
create or replace function public.daily_log_actor(p_department_id uuid)
returns table(member_id uuid,is_admin boolean)
language sql stable security definer
set search_path=public,pg_temp
as $function$
  select m.id, lower(btrim(m.role))='administrator'
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.auth_user_id=auth.uid()
   and audm.department_id=m.department_id
   and audm.member_id=m.id
  where m.department_id=p_department_id and m.active=true
    and auth.uid() is not null and m.auth_user_id=auth.uid()
  order by m.id limit 1;
$function$;

create or replace function public.requesting_active_document_member(p_department_id uuid)
returns table(member_id uuid,role text)
language sql stable security definer
set search_path=public,pg_temp
as $function$
  select m.id,lower(coalesce(m.role,''))
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.auth_user_id=auth.uid()
   and audm.department_id=m.department_id
   and audm.member_id=m.id
  where m.department_id=p_department_id and coalesce(m.active,false)=true
    and auth.uid() is not null and m.auth_user_id=auth.uid()
  order by m.id limit 1;
$function$;

-- EMS expiration test RPC must receive the selected tenant explicitly.
create or replace function public.create_ems_expiration_alert_test(
  p_milestone integer,p_department_id uuid
)
returns table(recipient_email text,department_name text)
language plpgsql security definer
set search_path=public,auth,pg_temp
as $function$
declare
  v_member_id uuid; v_department_name text; v_recipient_member_id uuid;
  v_recipient_email text; v_title text; v_body text;
begin
  if auth.uid() is null then raise exception 'Unauthorized.' using errcode='42501'; end if;
  if p_milestone not in (0,30) then raise exception 'Choose a valid alert test.'; end if;
  select ctx.member_id into v_member_id
  from public.resolve_requesting_member_access_context(p_department_id) ctx limit 1;
  if v_member_id is null then raise exception 'Your department could not be identified.' using errcode='42501'; end if;
  if not public.member_has_app_permission(p_department_id,'inventory_management') then
    raise exception 'You do not have permission to test EMS expiration alerts.' using errcode='42501';
  end if;
  select d.name into v_department_name from public.departments d
  where d.id=p_department_id and d.ems_expiration_tracking_enabled=true;
  if v_department_name is null then raise exception 'Turn on expiration tracking before testing alerts.'; end if;
  select r.member_id,nullif(trim(m.email),'') into v_recipient_member_id,v_recipient_email
  from public.department_notification_recipients r
  join public.members m on m.id=r.member_id
  where r.department_id=p_department_id and r.notification_type='ems_supply_low_stock'
    and r.active=true and m.department_id=p_department_id and m.active=true
    and nullif(trim(m.email),'') is not null limit 1;
  if v_recipient_member_id is null or v_recipient_email is null then
    raise exception 'Assign an active responsible member with an email address in EMS Supply Notifications first.';
  end if;
  if p_milestone=30 then
    v_title:='TEST: EMS supply expires in 30 days';
    v_body:='This is a test of the 30-day EMS supply expiration warning. No inventory or expiration dates were changed.';
  else
    v_title:='TEST: EMS supply expired';
    v_body:='This is a test of the expired EMS supply alert. No inventory or expiration dates were changed.';
  end if;
  insert into public.notifications(department_id,member_id,type,title,body,href)
  values(p_department_id,v_recipient_member_id,'ems_supply_expiration_test',v_title,v_body,'/inventory/ems-expirations');
  return query select v_recipient_email,v_department_name;
end;
$function$;
revoke all on function public.create_ems_expiration_alert_test(integer) from public,anon,authenticated;
revoke all on function public.create_ems_expiration_alert_test(integer,uuid) from public,anon;
grant execute on function public.create_ems_expiration_alert_test(integer,uuid) to authenticated;

-- Keep explicit memberships synchronized with active roster-account links.
create or replace function public.sync_auth_user_department_membership()
returns trigger language plpgsql security definer
set search_path=public,pg_temp
as $function$
begin
  if tg_op='DELETE' then
    if old.auth_user_id is not null then
      delete from public.auth_user_department_memberships
      where auth_user_id=old.auth_user_id and department_id=old.department_id and member_id=old.id;
    end if;
    return old;
  end if;
  if tg_op='UPDATE' and old.auth_user_id is not null and (
    old.auth_user_id is distinct from new.auth_user_id
    or old.department_id is distinct from new.department_id
    or coalesce(old.active,false) is distinct from coalesce(new.active,false)
  ) then
    delete from public.auth_user_department_memberships
    where auth_user_id=old.auth_user_id and department_id=old.department_id and member_id=old.id;
  end if;
  if new.auth_user_id is not null and coalesce(new.active,false)=true then
    insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
    values(new.auth_user_id,new.department_id,new.id,now(),now())
    on conflict(auth_user_id,department_id) do update
    set member_id=excluded.member_id,updated_at=now();
  end if;
  return new;
end;
$function$;
drop trigger if exists trg_sync_auth_user_department_membership on public.members;
create trigger trg_sync_auth_user_department_membership
after insert or update of auth_user_id,department_id,active or delete
on public.members for each row
execute function public.sync_auth_user_department_membership();
delete from public.auth_user_department_memberships audm
where not exists (
  select 1 from public.members m
  where m.id=audm.member_id and m.department_id=audm.department_id
    and m.auth_user_id=audm.auth_user_id and coalesce(m.active,false)=true
);
revoke all on function public.sync_auth_user_department_membership() from public,anon,authenticated;

-- Trigger functions and internal actor resolver are not public RPC endpoints.
revoke all on function public.cleanup_ems_container_replacement_action() from public,anon,authenticated;
revoke all on function public.create_ems_container_replacement_action() from public,anon,authenticated;
revoke all on function public.sync_outside_submission_iso_fields() from public,anon,authenticated;
revoke all on function public.validate_ems_container_item_batch_assignment() from public,anon,authenticated;
revoke all on function public.daily_log_actor(uuid) from public,anon,authenticated;

-- Preserve the anonymous signup preflight but never expose the linked Auth UUID.
create or replace function public.validate_department_registration_candidate(
  p_email text,p_registration_code text
)
returns table(member_id uuid,department_id uuid,department_name text,active boolean,auth_user_id uuid,already_linked boolean)
language plpgsql stable security definer
set search_path=public,pg_temp
as $function$
declare v_department record; v_email text;
begin
  v_email:=lower(btrim(coalesce(p_email,'')));
  if v_email='' then return; end if;
  select * into v_department from public.resolve_department_registration_code(p_registration_code) limit 1;
  if v_department.department_id is null then return; end if;
  return query
    select m.id,m.department_id,v_department.department_name,coalesce(m.active,false),
           null::uuid,m.auth_user_id is not null
    from public.members m
    where m.department_id=v_department.department_id
      and lower(coalesce(m.email,''))=v_email
      and coalesce(m.active,false)=true limit 1;
end;
$function$;
revoke all on function public.validate_department_registration_candidate(text,text) from public,authenticated;
grant execute on function public.validate_department_registration_candidate(text,text) to anon;

-- Internal-only tables have no client RLS policies; remove client SQL grants.
revoke all on table public.daily_checks,public.inspection_results,
 public.notification_email_enqueue_failures,public.operational_email_enqueue_failures,
 public.operational_email_rollouts,public.platform_admins from anon,authenticated;

-- Training RPCs must derive the requesting member from the target row's
-- department, then verify the exact membership. Never pick the first member
-- row for a multi-department account.
do $$
declare v_def text; v_old text; v_new text;
begin
  v_old := $old$
  select m.id,
         m.department_id,
         coalesce(nullif(trim(concat_ws(' ', m.first_name, m.last_name)), ''), m.email)
  into v_requester_id, v_requester_department_id, v_requester_name
  from public.members m
  where
    (auth.uid() is not null and m.auth_user_id = auth.uid())
    or (auth.uid() is null and lower(m.email) = lower(coalesce(auth.email(), '')))
  order by case when auth.uid() is not null and m.auth_user_id = auth.uid() then 0 else 1 end
  limit 1;
$old$;
  v_new := $new$
  select m.id,m.department_id,
         coalesce(nullif(trim(concat_ws(' ', m.first_name, m.last_name)), ''), m.email)
  into v_requester_id,v_requester_department_id,v_requester_name
  from public.training_assignment_members source_row
  join public.members m on m.id=source_row.member_id and m.department_id=source_row.department_id
  join public.auth_user_department_memberships audm on audm.auth_user_id=auth.uid()
    and audm.member_id=m.id and audm.department_id=m.department_id
  where source_row.id=p_source_assignment_member_id and m.auth_user_id=auth.uid()
    and coalesce(m.active,false)=true limit 1;
$new$;
  v_def:=pg_get_functiondef('public.add_homework_completed_together_members(uuid,uuid[])'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
    if position(v_old in v_def)=0 then raise exception 'Could not safely patch add_homework requester resolution'; end if;
    execute replace(v_def,v_old,v_new);
  end if;

  v_old := $old$
  select m.id,
         m.department_id
  into v_requester_id, v_requester_department_id
  from public.members m
  where (
      auth.uid() is not null
      and m.auth_user_id = auth.uid()
    )
    or (
      auth.uid() is null
      and lower(m.email) = lower(coalesce(auth.email(), ''))
    )
  order by case when auth.uid() is not null and m.auth_user_id = auth.uid() then 0 else 1 end
  limit 1;
$old$;
  v_new := $new$
  select m.id,m.department_id
  into v_requester_id,v_requester_department_id
  from public.training_assignment_members target_row
  join public.members m on m.id=target_row.member_id and m.department_id=target_row.department_id
  join public.auth_user_department_memberships audm on audm.auth_user_id=auth.uid()
    and audm.member_id=m.id and audm.department_id=m.department_id
  where target_row.id=p_assignment_member_id and m.auth_user_id=auth.uid()
    and coalesce(m.active,false)=true limit 1;
$new$;
  v_def:=pg_get_functiondef('public.complete_assigned_training_member(uuid,text)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
    if position(v_old in v_def)=0 then raise exception 'Could not safely patch complete_assigned_training_member requester resolution'; end if;
    execute replace(v_def,v_old,v_new);
  end if;
end $$;

-- Apparatus check/inspection actions resolve a user only through the exact
-- active membership for the apparatus/session department. No email fallback.
do $$
declare v_name text; v_def text; v_old text; v_new text; v_dept text;
v_functions text[] := array[
'complete_apparatus_check(uuid,text,text,integer,numeric)',
'get_or_create_apparatus_check_session(uuid,uuid,text)',
'save_apparatus_inspection(uuid,text,text,integer,numeric)',
'reconcile_apparatus_oos_after_deficiency_resolution(uuid)'
];
begin
foreach v_name in array v_functions loop
  v_def:=pg_get_functiondef(v_name::regprocedure);
  if v_def ilike '%auth_user_department_memberships%' then continue; end if;
  v_dept:=case when v_name like 'complete_apparatus_check%' then 'v_session.department_id' else 'v_department_id' end;
  v_old:=format($old$
    select m.id, m.department_id
    into v_requester_id, v_requester_department_id
    from public.members m
    where m.auth_user_id = auth.uid()
      and m.department_id = %s
      and coalesce(m.active, false) = true
    order by m.id
    limit 1;
$old$,v_dept);
  v_new:=replace(v_old,'from public.members m','from public.members m join public.auth_user_department_memberships audm on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id');
  if position(v_old in v_def)=0 then raise exception 'Could not safely patch membership resolver in %',v_name; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_def:=replace(v_def,'if v_requester_id is null then' || E'\\n    select lower(coalesce(u.email','if v_requester_id is null and auth.uid() is null then' || E'\\n    select lower(coalesce(u.email');
  execute v_def;
end loop;
end $$;

-- Pediatric checks, inspection deletion, and outside-training submissions
-- require the exact active membership link for their record's department.
do $$
declare v_def text; v_old text; v_new text;
begin
  v_def:=pg_get_functiondef('public.complete_pediatric_bag_check(uuid,text,text)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
  v_old := $old$
    select m.id, m.department_id
    into v_requester_id, v_requester_department_id
    from public.members m
    where m.auth_user_id = auth.uid()
      and m.department_id = v_session.department_id
      and coalesce(m.active, false) = true
    order by m.id
    limit 1;
$old$;
  v_new:=replace(v_old,'from public.members m','from public.members m join public.auth_user_department_memberships audm on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id');
  if position(v_old in v_def)=0 then raise exception 'Pediatric session membership resolver not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_def:=replace(v_def,'if v_requester_id is null then' || E'\\n    select lower(coalesce(u.email','if v_requester_id is null and auth.uid() is null then' || E'\\n    select lower(coalesce(u.email');
  execute v_def;
  end if;

  foreach v_old in array array['delete_drug_box_inspection(uuid)','delete_pediatric_bag_inspection(uuid)'] loop
    v_def:=pg_get_functiondef(v_old::regprocedure);
    if v_def ilike '%auth_user_department_memberships%' then continue; end if;
    v_new := $select$
    select m.id
    into v_requester_id
    from public.members m
    join public.auth_user_department_memberships audm
      on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id
    where m.auth_user_id = auth.uid()
      and m.department_id = v_inspection.department_id
      and coalesce(m.active, false) = true
    order by m.id limit 1;
$select$;
    v_def:=replace(v_def,'if auth.uid() is not null then' || E'\\n    select m.id' || E'\\n    into v_requester_id' || E'\\n    from public.members m' || E'\\n    where m.auth_user_id = auth.uid()' || E'\\n      and m.department_id = v_inspection.department_id' || E'\\n      and coalesce(m.active, false) = true' || E'\\n    order by m.id' || E'\\n    limit 1;' || E'\\n  end if;', 'if auth.uid() is not null then' || E'\\n' || v_new || E'\\n  end if;');
    v_def:=replace(v_def,'if v_requester_id is null then' || E'\\n    select lower(coalesce(u.email','if v_requester_id is null and auth.uid() is null then' || E'\\n    select lower(coalesce(u.email');
    execute v_def;
  end loop;

  v_def:=pg_get_functiondef('public.create_outside_training_submission(uuid,text,uuid,date,numeric,boolean,text,uuid,boolean,text,text,text,uuid[],text[],uuid,uuid,text)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
  v_old := $old$
  select m.id into v_owner_id
  from public.members m
  where m.department_id = p_department_id
    and coalesce(m.active,false) = true
    and (m.auth_user_id = auth.uid() or lower(m.email) = lower(coalesce(auth.email(),'')))
  limit 1;
$old$;
  v_new := $new$
  select m.id into v_owner_id
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id
  where m.department_id=p_department_id and m.auth_user_id=auth.uid()
    and coalesce(m.active,false)=true
  limit 1;
$new$;
  if position(v_old in v_def)=0 then raise exception 'Outside training membership resolver not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
  end if;
end $$;

-- The pediatric session creator and SCBA mask-fit writer also require the
-- exact department membership, not just a member row.
do $$
declare v_def text; v_old text; v_new text;
begin
  v_def:=pg_get_functiondef('public.get_or_create_pediatric_bag_check_session(uuid,uuid,text)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
  v_old := $old$
    select m.id, m.department_id
    into v_requester_id, v_requester_department_id
    from public.members m
    where m.auth_user_id = auth.uid()
      and m.department_id = v_department_id
      and coalesce(m.active, false) = true
    order by m.id
    limit 1;
$old$;
  v_new:=replace(v_old,'from public.members m','from public.members m join public.auth_user_department_memberships audm on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id');
  if position(v_old in v_def)=0 then raise exception 'Pediatric session creation membership resolver not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  v_def:=replace(v_def,'if v_requester_id is null then' || E'\\n    select lower(coalesce(u.email','if v_requester_id is null and auth.uid() is null then' || E'\\n    select lower(coalesce(u.email');
  execute v_def;
  end if;

  v_def:=pg_get_functiondef('public.save_scba_mask_fit_session(uuid,uuid,text,date,text,jsonb)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
  v_old := $old$
  select id into v_member_id from public.members
    where department_id = p_department_id and auth_user_id = auth.uid()
      and coalesce(active, false) order by id limit 1;
$old$;
  v_new := $new$
  select m.id into v_member_id
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id
  where m.department_id=p_department_id and m.auth_user_id=auth.uid()
    and coalesce(m.active,false)=true
  order by m.id limit 1;
$new$;
  if position(v_old in v_def)=0 then raise exception 'SCBA mask fit membership resolver not found'; end if;
  v_def:=replace(v_def,v_old,v_new);
  execute v_def;
  end if;
end $$;

-- Department-scoped request resolver: exact authenticated user, member, and
-- department link. The no-argument form is valid only for a single membership.
create or replace function public.resolve_requesting_member_access_context()
returns table(member_id uuid,department_id uuid,role text,special_permissions_enabled boolean)
language sql stable security definer
set search_path=public,pg_temp
as $function$
  select m.id,m.department_id,lower(coalesce(m.role,'')),coalesce(m.special_permissions_enabled,false)
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.member_id=m.id and audm.department_id=m.department_id and audm.auth_user_id=auth.uid()
  where auth.uid() is not null and coalesce(m.active,false)=true
    and (select count(*) from public.auth_user_department_memberships selected
         where selected.auth_user_id=auth.uid())=1
  limit 1;
$function$;

create or replace function public.resolve_requesting_member_access_context(p_department_id uuid)
returns table(member_id uuid,department_id uuid,role text,special_permissions_enabled boolean)
language sql stable security definer
set search_path=public,pg_temp
as $function$
  select m.id,m.department_id,lower(coalesce(m.role,'')),coalesce(m.special_permissions_enabled,false)
  from public.members m
  join public.auth_user_department_memberships audm
    on audm.member_id=m.id and audm.department_id=m.department_id and audm.auth_user_id=auth.uid()
  where auth.uid() is not null and m.department_id=p_department_id and coalesce(m.active,false)=true
  order by m.id limit 1;
$function$;

-- Public signup uses the SECURITY DEFINER preflight RPC; anonymous clients
-- do not need direct table or sequence access.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- A department member may reconcile apparatus OOS only when the underlying
-- deficiency-resolution permission check allows it.
do $$
declare v_def text; v_anchor text; v_insert text;
begin
  v_def:=pg_get_functiondef('public.reconcile_apparatus_oos_after_deficiency_resolution(uuid)'::regprocedure);
  if v_def not ilike '%can_resolve_deficiency(p_deficiency_id)%' then
  v_anchor := $a$
  if not found then
    raise exception 'Deficiency not found.';
  end if;
$a$;
  v_insert := $b$
  if not found then
    raise exception 'Deficiency not found.';
  end if;
  if auth.uid() is not null and not public.can_resolve_deficiency(p_deficiency_id) then
    raise exception 'Forbidden: deficiency resolve permission is required.' using errcode='42501';
  end if;
$b$;
  if position(v_anchor in v_def)=0 then raise exception 'Could not find deficiency authorization insertion point'; end if;
  execute replace(v_def,v_anchor,v_insert);
  end if;
end $$;

-- Apparatus helper-participant selection and training history reads require
-- an exact department membership link, never an email-only fallback.
do $$
declare v_def text; v_old text; v_new text;
begin
  v_old := $old$or lower(coalesce(requester.email, '')) = lower(coalesce(auth.email(), ''))$old$;
  v_new := $new$and exists (
          select 1 from public.auth_user_department_memberships audm
          where audm.auth_user_id=auth.uid()
            and audm.member_id=requester.id
            and audm.department_id=requester.department_id
        )$new$;
  v_def:=pg_get_functiondef('public.can_insert_apparatus_check_session_member(uuid,uuid,uuid,uuid)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
    if position(v_old in v_def)=0 then raise exception 'Session helper email fallback not found'; end if;
    execute replace(v_def,v_old,v_new);
  end if;
  v_def:=pg_get_functiondef('public.get_apparatus_check_member_options(uuid)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
    if position(v_old in v_def)=0 then raise exception 'Session member-options email fallback not found'; end if;
    execute replace(v_def,v_old,v_new);
  end if;

  v_def:=pg_get_functiondef('public.get_member_training_outside_submissions(uuid,uuid)'::regprocedure);
  if v_def not ilike '%auth_user_department_memberships%' then
  v_old := $old$or lower(requester.email)=lower(coalesce(auth.email(),''))$old$;
  v_new := $new$and exists (select 1 from public.auth_user_department_memberships audm
   where audm.auth_user_id=auth.uid() and audm.member_id=requester.id
     and audm.department_id=requester.department_id)$new$;
  if position(v_old in v_def)=0 then raise exception 'Outside training read email fallback not found'; end if;
  execute replace(v_def,v_old,v_new);
  end if;
end $$;

-- Training member lookup must verify an active canonical department link.
create or replace function public.get_active_department_training_members(p_department_id uuid)
returns table(id uuid,first_name text,last_name text)
language sql stable security definer
set search_path=public,auth,pg_temp
as $function$
  select m.id,m.first_name,m.last_name
  from public.members m
  where m.department_id=p_department_id and coalesce(m.active,false)=true
    and exists (
      select 1 from public.members requester
      join public.auth_user_department_memberships audm
        on audm.auth_user_id=auth.uid()
       and audm.member_id=requester.id
       and audm.department_id=requester.department_id
      where requester.department_id=p_department_id
        and requester.auth_user_id=auth.uid()
        and coalesce(requester.active,false)=true
    )
  order by m.last_name,m.first_name;
$function$;

-- RLS helper: a member is authenticated only through their exact active
-- membership link, not a matching email or a stale auth_user_id.
create or replace function public.is_valid_department_member(p_member_id uuid,p_department_id uuid)
returns boolean language sql stable security definer
set search_path=public,pg_temp
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.auth_user_department_memberships audm
    join public.members m on m.id=audm.member_id and m.department_id=audm.department_id
      and m.auth_user_id=audm.auth_user_id
    where audm.auth_user_id=auth.uid() and audm.member_id=p_member_id
      and audm.department_id=p_department_id and coalesce(m.active,false)=true
  );
$function$;
revoke all on function public.is_valid_department_member(uuid,uuid) from public,anon;
grant execute on function public.is_valid_department_member(uuid,uuid) to authenticated;

-- Replace legacy email-based policy identity checks with the canonical helper.
do $$
declare r record; v_qual text; v_check text; v_new_qual text; v_new_check text; v_sql text; v_changed integer:=0;
begin
  for r in
    select p.polname,n.nspname,c.relname,pg_get_expr(p.polqual,p.polrelid) qual,
           pg_get_expr(p.polwithcheck,p.polrelid) with_check
    from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and (coalesce(pg_get_expr(p.polqual,p.polrelid),'') ilike '%auth.email%'
        or coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'') ilike '%auth.email%')
  loop
    v_qual:=r.qual; v_check:=r.with_check; v_new_qual:=v_qual; v_new_check:=v_check;
    if v_new_qual is not null then
      v_new_qual:=regexp_replace(v_new_qual,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''::text\)\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_qual:=regexp_replace(v_new_qual,
        $re$lower\(([a-z_][a-z0-9_]*)\.email\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_qual:=regexp_replace(v_new_qual,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''\)\)\s*=\s*lower\(COALESCE\(auth\.email\(\), ''\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
    end if;
    if v_new_check is not null then
      v_new_check:=regexp_replace(v_new_check,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''::text\)\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_check:=regexp_replace(v_new_check,
        $re$lower\(([a-z_][a-z0-9_]*)\.email\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_check:=regexp_replace(v_new_check,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''\)\)\s*=\s*lower\(COALESCE\(auth\.email\(\), ''\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
    end if;
    if v_new_qual is distinct from v_qual or v_new_check is distinct from v_check then
      v_sql:=format('ALTER POLICY %I ON %I.%I',r.polname,r.nspname,r.relname);
      if v_new_qual is not null then v_sql:=v_sql||format(' USING (%s)',v_new_qual); end if;
      if v_new_check is not null then v_sql:=v_sql||format(' WITH CHECK (%s)',v_new_check); end if;
      execute v_sql; v_changed:=v_changed+1;
    end if;
  end loop;
end $$;

-- Replace direct member-row auth UUID predicates too. Preserve aliases for
-- auth_user_department_memberships, whose auth_user_id is itself canonical.
do $$
declare r record; a text; v_qual text; v_check text; v_new_qual text; v_new_check text;
v_sql text; v_pattern text; v_replacement text;
begin
  for r in
    select p.polname,n.nspname,c.relname,pg_get_expr(p.polqual,p.polrelid) qual,
           pg_get_expr(p.polwithcheck,p.polrelid) with_check
    from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
  loop
    v_qual:=r.qual; v_check:=r.with_check; v_new_qual:=v_qual; v_new_check:=v_check;
    for a in
      select distinct (regexp_matches(coalesce(v_new_qual,'')||' '||coalesce(v_new_check,''),
        $re$(?:FROM|JOIN)\s+(?:public\.)?auth_user_department_memberships\s+([a-z_][a-z0-9_]*)$re$,'gi'))[1]
    loop
      v_pattern:=format('\m%s\.auth_user_id',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,format('__protected_%s_auth_user_id',a),'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,format('__protected_%s_auth_user_id',a),'gi'); end if;
    end loop;
    for a in
      select distinct (regexp_matches(coalesce(v_new_qual,'')||' '||coalesce(v_new_check,''),
        $re$(?:FROM|JOIN)\s+(?:public\.)?members\s+([a-z_][a-z0-9_]*)$re$,'gi'))[1]
    loop
      v_replacement:=format('public.is_valid_department_member(%s.id,%s.department_id)',a,a);
      v_pattern:=format('\m%s\.auth_user_id\s*=\s*\(\s*SELECT auth\.uid\(\) AS uid\s*\)',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,v_replacement,'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,v_replacement,'gi'); end if;
      v_pattern:=format('\m%s\.auth_user_id\s*=\s*auth\.uid\(\)',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,v_replacement,'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,v_replacement,'gi'); end if;
      v_pattern:=format('\m%s\.auth_user_id\s*=\s*\(\s*SELECT\s*\(\s*SELECT auth\.uid\(\) AS uid\s*\) AS uid\s*\)',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,v_replacement,'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,v_replacement,'gi'); end if;
    end loop;
    for a in
      select distinct (regexp_matches(coalesce(v_qual,'')||' '||coalesce(v_check,''),
        $re$(?:FROM|JOIN)\s+(?:public\.)?auth_user_department_memberships\s+([a-z_][a-z0-9_]*)$re$,'gi'))[1]
    loop
      if v_new_qual is not null then v_new_qual:=replace(v_new_qual,format('__protected_%s_auth_user_id',a),a||'.auth_user_id'); end if;
      if v_new_check is not null then v_new_check:=replace(v_new_check,format('__protected_%s_auth_user_id',a),a||'.auth_user_id'); end if;
    end loop;
    if v_new_qual is distinct from v_qual or v_new_check is distinct from v_check then
      v_sql:=format('ALTER POLICY %I ON %I.%I',r.polname,r.nspname,r.relname);
      if v_new_qual is not null then v_sql:=v_sql||format(' USING (%s)',v_new_qual); end if;
      if v_new_check is not null then v_sql:=v_sql||format(' WITH CHECK (%s)',v_new_check); end if;
      execute v_sql;
    end if;
  end loop;
end $$;

-- Storage policies use the same canonical identity rule as public-table RLS.
do $$
declare r record; a text; v_qual text; v_check text; v_new_qual text; v_new_check text; v_sql text; v_pattern text; v_replacement text;
begin
  for r in
    select p.polname,n.nspname,c.relname,pg_get_expr(p.polqual,p.polrelid) qual,
           pg_get_expr(p.polwithcheck,p.polrelid) with_check
    from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='storage'
  loop
    v_qual:=r.qual; v_check:=r.with_check; v_new_qual:=v_qual; v_new_check:=v_check;
    if v_new_qual is not null then
      v_new_qual:=regexp_replace(v_new_qual,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''::text\)\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_qual:=regexp_replace(v_new_qual,
        $re$lower\(([a-z_][a-z0-9_]*)\.email\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
    end if;
    if v_new_check is not null then
      v_new_check:=regexp_replace(v_new_check,
        $re$lower\(COALESCE\(([a-z_][a-z0-9_]*)\.email, ''::text\)\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
      v_new_check:=regexp_replace(v_new_check,
        $re$lower\(([a-z_][a-z0-9_]*)\.email\)\s*=\s*lower\(COALESCE\(\(\s*SELECT auth\.email\(\) AS email\s*\), ''::text\)\)$re$,
        $rep$public.is_valid_department_member(\1.id,\1.department_id)$rep$,'gi');
    end if;
    for a in
      select distinct (regexp_matches(coalesce(v_new_qual,'')||' '||coalesce(v_new_check,''),
        $re$(?:FROM|JOIN)\s+(?:public\.)?members\s+([a-z_][a-z0-9_]*)$re$,'gi'))[1]
    loop
      v_replacement:=format('public.is_valid_department_member(%s.id,%s.department_id)',a,a);
      v_pattern:=format('\m%s\.auth_user_id\s*=\s*\(\s*SELECT auth\.uid\(\) AS uid\s*\)',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,v_replacement,'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,v_replacement,'gi'); end if;
      v_pattern:=format('\m%s\.auth_user_id\s*=\s*auth\.uid\(\)',a);
      if v_new_qual is not null then v_new_qual:=regexp_replace(v_new_qual,v_pattern,v_replacement,'gi'); end if;
      if v_new_check is not null then v_new_check:=regexp_replace(v_new_check,v_pattern,v_replacement,'gi'); end if;
    end loop;
    if v_new_qual is distinct from v_qual or v_new_check is distinct from v_check then
      v_sql:=format('ALTER POLICY %I ON %I.%I',r.polname,r.nspname,r.relname);
      if v_new_qual is not null then v_sql:=v_sql||format(' USING (%s)',v_new_qual); end if;
      if v_new_check is not null then v_sql:=v_sql||format(' WITH CHECK (%s)',v_new_check); end if;
      execute v_sql;
    end if;
  end loop;
end $$;

-- Every private deficiency-photo path must be authorized by the owning
-- department's canonical membership, including legacy and maintenance paths.
alter policy authenticated_can_view_deficiency_photos on storage.objects
using (
  bucket_id='deficiency-photos'
  and auth.uid() is not null
  and (
    (
      split_part(name,'/',2)='maintenance'
      and exists (
        select 1 from public.maintenance_records mr
        where mr.id::text=split_part(objects.name,'/',3)
          and mr.department_id::text=split_part(objects.name,'/',1)
          and exists (select 1 from public.members m
            where m.department_id=mr.department_id
              and public.is_valid_department_member(m.id,m.department_id))
      )
    )
    or
    (
      split_part(name,'/',2)<>'maintenance'
      and exists (
        select 1 from public.deficiencies d
        where d.id::text=split_part(objects.name,'/',2)
          and d.department_id::text=split_part(objects.name,'/',1)
          and exists (select 1 from public.members m
            where m.department_id=d.department_id
              and public.is_valid_department_member(m.id,m.department_id))
      )
    )
    or
    (
      split_part(name,'/',2)<>'maintenance'
      and exists (
        select 1 from public.deficiencies d
        where d.id::text=split_part(objects.name,'/',1)
          and exists (select 1 from public.members m
            where m.department_id=d.department_id
              and public.is_valid_department_member(m.id,m.department_id))
      )
    )
    or
    (
      split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and owner_id=(select auth.uid())::text
      and exists (select 1 from public.members m
        where m.department_id::text=split_part(objects.name,'/',1)
          and public.is_valid_department_member(m.id,m.department_id))
    )
  )
);

-- Apparatus inspection write checks must use the same canonical membership
-- link as the surrounding RLS policies.
create or replace function public.can_write_apparatus_inspection(p_apparatus_id uuid,p_department_id uuid)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,auth,pg_temp
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.apparatus a
    join public.members m on m.department_id=a.department_id
    join public.auth_user_department_memberships audm
      on audm.auth_user_id=auth.uid() and audm.member_id=m.id and audm.department_id=m.department_id
    where a.id=p_apparatus_id and a.department_id=p_department_id
      and m.auth_user_id=auth.uid() and coalesce(m.active,false)=true
  );
$function$;

-- Platform-wide privileges are tied to the exact Auth user ID, not email alone.
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer
set search_path=public,auth,pg_temp
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.platform_admins pa
    where pa.is_active=true and pa.user_id=auth.uid()
  );
$function$;

-- Membership rows are maintained only by trusted SECURITY DEFINER workflows
-- and the members lifecycle trigger. Client roles may read, never mutate them.
revoke all on table public.auth_user_department_memberships from anon,authenticated;
grant select on table public.auth_user_department_memberships to authenticated;

-- Prevent ordinary department managers from directly assigning or stealing
-- Auth identities on roster rows. Approved registration/admin-link workflows
-- set a transaction-local flag and are independently authorized below.
create or replace function public.guard_member_auth_user_link_changes()
returns trigger language plpgsql
set search_path=public,auth,pg_temp
as $function$
begin
  if auth.uid() is not null
     and coalesce(current_setting('app.allow_member_auth_link_change',true),'') <> 'true' then
    if tg_op='INSERT' and new.auth_user_id is not null then
      raise exception 'Member authentication links must be created through the approved account-link workflow.' using errcode='42501';
    elsif tg_op='UPDATE' and new.auth_user_id is distinct from old.auth_user_id then
      raise exception 'Member authentication links cannot be changed directly.' using errcode='42501';
    end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$function$;
drop trigger if exists trg_guard_member_auth_user_link_changes on public.members;
create trigger trg_guard_member_auth_user_link_changes
before insert or update of auth_user_id on public.members
for each row execute function public.guard_member_auth_user_link_changes();
revoke all on function public.guard_member_auth_user_link_changes() from public,anon,authenticated;

create or replace function public.link_member_auth_user_by_admin(
  p_member_id uuid,p_department_id uuid,p_auth_user_id uuid
)
returns boolean language plpgsql security definer
set search_path=public,auth,pg_temp
as $function$
declare v_member_email text; v_auth_email text;
begin
  if auth.uid() is null then raise exception 'Unauthorized.' using errcode='42501'; end if;
  if p_member_id is null or p_department_id is null or p_auth_user_id is null then
    raise exception 'Member, department, and account are required.' using errcode='22004';
  end if;
  if not public.can_manage_personnel(p_department_id) then
    raise exception 'Forbidden: personnel management permission is required.' using errcode='42501';
  end if;
  select lower(btrim(coalesce(m.email,''))) into v_member_email
  from public.members m
  where m.id=p_member_id and m.department_id=p_department_id
    and coalesce(m.active,false)=true and m.auth_user_id is null
  for update;
  if v_member_email is null or v_member_email='' then
    raise exception 'The member is not available for account linking.' using errcode='23505';
  end if;
  select lower(btrim(coalesce(u.email,''))) into v_auth_email
  from auth.users u where u.id=p_auth_user_id;
  if v_auth_email is null or v_auth_email<>v_member_email then
    raise exception 'The new account email does not match the member email.' using errcode='42501';
  end if;
  if exists(select 1 from public.auth_user_department_memberships audm where audm.auth_user_id=p_auth_user_id) then
    raise exception 'This account already has department access.' using errcode='23505';
  end if;
  perform set_config('app.allow_member_auth_link_change','true',true);
  update public.members set auth_user_id=p_auth_user_id
  where id=p_member_id and department_id=p_department_id and auth_user_id is null;
  if not found then raise exception 'Member account link changed before it could be saved.' using errcode='40001'; end if;
  return true;
end;
$function$;
revoke all on function public.link_member_auth_user_by_admin(uuid,uuid,uuid) from public,anon;
grant execute on function public.link_member_auth_user_by_admin(uuid,uuid,uuid) to authenticated;

create or replace function public.claim_department_membership_by_code(p_registration_code text)
returns table(member_id uuid,department_id uuid,linked_auth_user_id uuid)
language plpgsql security definer volatile
set search_path=public,pg_temp
as $function$
declare v_department record; v_member record;
v_auth_user_id uuid:=auth.uid(); v_auth_email text:=lower(btrim(coalesce(auth.email(),'')));
begin
  if v_auth_user_id is null then raise exception 'Unauthorized: authentication is required.'; end if;
  select * into v_department from public.resolve_department_registration_code(p_registration_code) limit 1;
  if v_department.department_id is null then raise exception 'Validation error: invalid department registration code.'; end if;
  select * into v_member from public.members m
  where m.department_id=v_department.department_id and lower(coalesce(m.email,''))=v_auth_email
    and coalesce(m.active,false)=true limit 1;
  if v_member.id is null then raise exception 'Validation error: no active roster member matches the authenticated account email.'; end if;
  if v_member.auth_user_id is not null and v_member.auth_user_id<>v_auth_user_id then
    raise exception 'Conflict: this roster member is already linked to a different authentication account.';
  end if;
  perform set_config('app.allow_member_auth_link_change','true',true);
  update public.members set auth_user_id=v_auth_user_id where id=v_member.id;
  insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
  values(v_auth_user_id,v_member.department_id,v_member.id,now(),now())
  on conflict(auth_user_id,department_id) do update set member_id=excluded.member_id,updated_at=now();
  return query select v_member.id,v_member.department_id,v_auth_user_id;
end;
$function$;

create or replace function public.provision_platform_admin_department()
returns trigger language plpgsql security definer
set search_path=public,auth,pg_temp
as $function$
declare v_admin record; v_member_id uuid;
begin
  perform set_config('app.allow_member_auth_link_change','true',true);
  for v_admin in select pa.user_id,pa.email from public.platform_admins pa
    where pa.is_active=true and pa.user_id is not null
  loop
    insert into public.members(department_id,first_name,last_name,email,role,active,auth_user_id,is_platform_owner)
    values(new.id,'Redline HQ','IT Admin',v_admin.email,'Administrator',true,v_admin.user_id,true)
    on conflict do nothing;
    select m.id into v_member_id from public.members m
    where m.department_id=new.id and m.auth_user_id=v_admin.user_id
      and m.is_platform_owner=true and coalesce(m.active,false)=true limit 1;
    if v_member_id is not null then
      insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
      values(v_admin.user_id,new.id,v_member_id,now(),now())
      on conflict(auth_user_id,department_id) do update set member_id=excluded.member_id,updated_at=now();
    end if;
  end loop;
  return new;
end;
$function$;

create or replace function public.provision_platform_admin_user()
returns trigger language plpgsql security definer
set search_path=public,auth,pg_temp
as $function$
declare v_admin_email text; v_member record;
begin
  v_admin_email:=lower(btrim(coalesce(new.email,'')));
  if v_admin_email<>'it@redlinefirehq.com' then return new; end if;
  update public.platform_admins set user_id=new.id,is_active=true,updated_at=now()
  where email=v_admin_email and (user_id is null or user_id=new.id);
  if not found then return new; end if;
  perform set_config('app.allow_member_auth_link_change','true',true);
  insert into public.members(department_id,first_name,last_name,email,role,active,auth_user_id,is_platform_owner)
  select d.id,'Redline HQ','IT Admin',v_admin_email,'Administrator',true,new.id,true
  from public.departments d
  where not exists(select 1 from public.members m where m.department_id=d.id and m.auth_user_id=new.id and m.is_platform_owner=true)
  on conflict do nothing;
  for v_member in select m.id,m.department_id from public.members m
    where m.auth_user_id=new.id and m.is_platform_owner=true and coalesce(m.active,false)=true
  loop
    insert into public.auth_user_department_memberships(auth_user_id,department_id,member_id,created_at,updated_at)
    values(new.id,v_member.department_id,v_member.id,now(),now())
    on conflict(auth_user_id,department_id) do update set member_id=excluded.member_id,updated_at=now();
  end loop;
  return new;
end;
$function$;

-- Refuse to attach an account that is already linked on any roster row,
-- even if a stale membership record is missing.
create or replace function public.link_member_auth_user_by_admin(
  p_member_id uuid,p_department_id uuid,p_auth_user_id uuid
)
returns boolean language plpgsql security definer
set search_path=public,auth,pg_temp
as $function$
declare v_member_email text; v_auth_email text;
begin
  if auth.uid() is null then raise exception 'Unauthorized.' using errcode='42501'; end if;
  if p_member_id is null or p_department_id is null or p_auth_user_id is null then
    raise exception 'Member, department, and account are required.' using errcode='22004';
  end if;
  if not public.can_manage_personnel(p_department_id) then
    raise exception 'Forbidden: personnel management permission is required.' using errcode='42501';
  end if;
  select lower(btrim(coalesce(m.email,''))) into v_member_email
  from public.members m
  where m.id=p_member_id and m.department_id=p_department_id
    and coalesce(m.active,false)=true and m.auth_user_id is null
  for update;
  if v_member_email is null or v_member_email='' then
    raise exception 'The member is not available for account linking.' using errcode='23505';
  end if;
  select lower(btrim(coalesce(u.email,''))) into v_auth_email
  from auth.users u where u.id=p_auth_user_id;
  if v_auth_email is null or v_auth_email<>v_member_email then
    raise exception 'The new account email does not match the member email.' using errcode='42501';
  end if;
  if exists(select 1 from public.auth_user_department_memberships audm where audm.auth_user_id=p_auth_user_id)
     or exists(select 1 from public.members linked where linked.auth_user_id=p_auth_user_id) then
    raise exception 'This account is already linked to a department member.' using errcode='23505';
  end if;
  perform set_config('app.allow_member_auth_link_change','true',true);
  update public.members set auth_user_id=p_auth_user_id
  where id=p_member_id and department_id=p_department_id and auth_user_id is null;
  if not found then raise exception 'Member account link changed before it could be saved.' using errcode='40001'; end if;
  return true;
end;
$function$;
