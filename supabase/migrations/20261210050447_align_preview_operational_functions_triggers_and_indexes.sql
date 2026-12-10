-- Production-compatible general RPCs and triggers; Red Oak-only guards are intentionally excluded.

CREATE OR REPLACE FUNCTION public.assign_ems_container_replacement_batch(p_action_id uuid, p_batch_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
  v_action public.ems_container_replacement_actions%rowtype;
  v_batch public.ems_supply_batches%rowtype;
  v_supply_name text;
  v_member uuid;
  v_assignment_id uuid;
  v_item_key text;
  v_quantity numeric;
begin
  if auth.uid() is null then raise exception 'Unauthorized.'; end if;
  select * into v_action from public.ems_container_replacement_actions where id = p_action_id for update;
  if not found then raise exception 'Expired inspection item not found.'; end if;
  if v_action.status = 'replaced' then raise exception 'This item has already been replaced.'; end if;
  if v_action.assignment_id is not null then return v_action.assignment_id; end if;

  select m.id into v_member
  from public.auth_user_department_memberships x
  join public.members m on m.id = x.member_id
  where x.auth_user_id = auth.uid() and x.department_id = v_action.department_id and m.active = true
  order by m.id limit 1;
  if v_member is null then raise exception 'This item does not belong to your department.'; end if;
  if not coalesce(public.member_has_app_permission(v_action.department_id, 'inventory_management'), false) then
    raise exception 'You do not have permission to manage EMS inventory.';
  end if;

  select * into v_batch from public.ems_supply_batches
  where id = p_batch_id and department_id = v_action.department_id and quantity_remaining > 0 for update;
  if not found then raise exception 'Choose an available supply batch from this department.'; end if;

  select item_name into v_supply_name from public.ems_supply_items
  where id = v_batch.supply_item_id and department_id = v_action.department_id;
  if v_supply_name is null
    or (position(lower(v_action.item_label) in lower(v_supply_name)) = 0
        and position(lower(v_supply_name) in lower(v_action.item_label)) = 0) then
    raise exception 'The selected supply does not match this expired checklist item.';
  end if;

  if v_action.container_type = 'pediatric_bag' then
    select checklist_item_id::text, greatest(coalesce(required_quantity_snapshot, 1), 1)
      into v_item_key, v_quantity
    from public.pediatric_bag_checklist_results
    where id = v_action.result_id and department_id = v_action.department_id;
  elsif v_action.container_type = 'drug_box' then
    select checklist_item_id::text, greatest(coalesce(required_quantity_snapshot, 1), 1)
      into v_item_key, v_quantity
    from public.drug_box_checklist_results
    where id = v_action.result_id and department_id = v_action.department_id;
  else
    raise exception 'Invalid EMS container type.';
  end if;
  if v_item_key is null then raise exception 'The original inspection item could not be found.'; end if;

  insert into public.ems_container_item_batches (
    department_id, container_type, container_id, template_item_key, item_label, batch_id, quantity_on_hand
  ) values (
    v_action.department_id, v_action.container_type, v_action.container_id,
    v_item_key, v_action.item_label, v_batch.id, least(v_quantity, v_batch.quantity_remaining)
  )
  on conflict (department_id, container_type, container_id, template_item_key, batch_id)
  do update set quantity_on_hand = greatest(public.ems_container_item_batches.quantity_on_hand, excluded.quantity_on_hand)
  returning id into v_assignment_id;

  update public.ems_container_replacement_actions
  set assignment_id = v_assignment_id, original_batch_id = v_batch.id, updated_at = now()
  where id = p_action_id and assignment_id is null;
  return v_assignment_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_fire_hose_test(p_department_id uuid, p_test_date date, p_tester text, p_results jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session_id uuid;
  v_hose public.fire_hose%ROWTYPE;
  v_result record;
  v_count integer := 0;
  v_last_test_date date;
  v_has_deficiency boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in before completing a hose test.'
      USING errcode = '42501';
  END IF;

  IF p_department_id IS NULL
    OR p_test_date IS NULL
    OR NULLIF(BTRIM(p_tester), '') IS NULL THEN
    RAISE EXCEPTION 'Department, testing date and tester are required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.auth_user_department_memberships m
    WHERE m.auth_user_id = auth.uid()
      AND m.department_id = p_department_id
  )
  OR public.member_has_inventory_permission(
    p_department_id,
    'fire_hose_inspection_testing'
  ) IS NOT TRUE THEN
    RAISE EXCEPTION 'Hose testing permission is required in this department.'
      USING errcode = '42501';
  END IF;

  IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Hose results must be an array.';
  END IF;

  IF jsonb_array_length(p_results) = 0
    OR EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_results) AS r(hose_id uuid, result text)
      WHERE r.hose_id IS NULL
        OR r.result IS NULL
        OR r.result NOT IN ('pass', 'fail')
    )
    OR (
      SELECT COUNT(*) <> COUNT(DISTINCT r.hose_id)
      FROM jsonb_to_recordset(p_results) AS r(hose_id uuid, result text)
    ) THEN
    RAISE EXCEPTION 'Provide unique hoses with pass or fail results.';
  END IF;

  FOR v_hose IN
    SELECT h.*
    FROM public.fire_hose h
    JOIN jsonb_to_recordset(p_results) AS r(hose_id uuid, result text)
      ON r.hose_id = h.id
    WHERE h.department_id = p_department_id
      AND h.status <> 'Retired'
    ORDER BY h.id
    FOR UPDATE OF h
  LOOP
    v_count := v_count + 1;
  END LOOP;

  IF v_count <> jsonb_array_length(p_results) THEN
    RAISE EXCEPTION 'One or more hoses are unavailable in this department.'
      USING errcode = '42501';
  END IF;

  INSERT INTO public.fire_hose_testing_sessions (
    department_id, test_date, tester, completed_at
  )
  VALUES (
    p_department_id, p_test_date, BTRIM(p_tester), clock_timestamp()
  )
  RETURNING id INTO v_session_id;

  INSERT INTO public.fire_hose_testing_results (
    testing_session_id,
    department_id,
    hose_id,
    inventory_number,
    test_date,
    tester,
    result
  )
  SELECT
    v_session_id,
    p_department_id,
    h.id,
    h.inventory_number,
    p_test_date,
    BTRIM(p_tester),
    r.result
  FROM jsonb_to_recordset(p_results) AS r(hose_id uuid, result text)
  JOIN public.fire_hose h
    ON h.id = r.hose_id
    AND h.department_id = p_department_id;

  SELECT COUNT(*) INTO v_count
  FROM public.fire_hose_testing_results r
  JOIN public.fire_hose_testing_sessions s
    ON s.id = r.testing_session_id
    AND s.department_id = r.department_id
    AND s.test_date = r.test_date
    AND s.completed_at IS NOT NULL
  JOIN jsonb_to_recordset(p_results) AS expected(hose_id uuid, result text)
    ON expected.hose_id = r.hose_id
    AND expected.result = r.result
  WHERE s.id = v_session_id
    AND r.department_id = p_department_id
    AND r.test_date = p_test_date;

  IF v_count <> jsonb_array_length(p_results) THEN
    RAISE EXCEPTION 'Completed test results could not be verified; no test results were saved.'
      USING errcode = '42501';
  END IF;

  FOR v_result IN
    SELECT *
    FROM jsonb_to_recordset(p_results) AS r(hose_id uuid, result text)
    ORDER BY r.hose_id
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM public.deficiencies d
      JOIN public.deficiency_statuses s ON s.id = d.status
      WHERE d.fire_hose_id = v_result.hose_id
        AND d.department_id = p_department_id
        AND s.active
    ) INTO v_has_deficiency;

    IF v_result.result = 'fail' AND NOT v_has_deficiency THEN
      RAISE EXCEPTION 'Failed hoses require an active deficiency before finishing.';
    END IF;

    IF v_result.result = 'pass' THEN
      SELECT MAX(r.test_date) INTO v_last_test_date
      FROM public.fire_hose_testing_results r
      JOIN public.fire_hose_testing_sessions s
        ON s.id = r.testing_session_id
        AND s.department_id = r.department_id
        AND s.test_date = r.test_date
        AND s.completed_at IS NOT NULL
      WHERE r.hose_id = v_result.hose_id
        AND r.department_id = p_department_id
        AND r.result = 'pass';

      UPDATE public.fire_hose
      SET
        last_test_date = CASE
          WHEN last_test_date IS NULL OR v_last_test_date >= last_test_date
          THEN v_last_test_date
          ELSE last_test_date
        END,
        next_test_date = CASE
          WHEN last_test_date IS NULL OR v_last_test_date >= last_test_date
          THEN (v_last_test_date + INTERVAL '1 year')::date
          ELSE next_test_date
        END,
        status = CASE
          WHEN v_has_deficiency THEN 'Out of Service'
          ELSE 'Ready'
        END
      WHERE id = v_result.hose_id
        AND department_id = p_department_id;
    ELSE
      UPDATE public.fire_hose
      SET status = 'Out of Service'
      WHERE id = v_result.hose_id
        AND department_id = p_department_id;
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hose update was denied; no test results were saved.'
        USING errcode = '42501';
    END IF;
  END LOOP;

  RETURN v_session_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_ems_container_replacement_date(p_action_id uuid, p_new_expiration_date date)
 RETURNS TABLE(action_id uuid, replacement_expiration_date date, replaced_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
  v_action public.ems_container_replacement_actions%rowtype;
  v_member uuid;
  v_now timestamptz := now();
begin
  if auth.uid() is null then raise exception 'Unauthorized.'; end if;
  if p_new_expiration_date is null or p_new_expiration_date < current_date then
    raise exception 'Enter an expiration date that is today or later.';
  end if;

  select * into v_action
  from public.ems_container_replacement_actions
  where id = p_action_id
  for update;
  if not found then raise exception 'Expired inspection item not found.'; end if;
  if v_action.status = 'replaced' then raise exception 'A replacement date has already been recorded for this item.'; end if;

  select m.id into v_member
  from public.auth_user_department_memberships x
  join public.members m on m.id = x.member_id
  where x.auth_user_id = auth.uid()
    and x.department_id = v_action.department_id
    and m.active = true
  order by m.id limit 1;
  if v_member is null then raise exception 'This item does not belong to your department.'; end if;

  if not coalesce(public.member_has_app_permission(v_action.department_id, 'inventory_management'), false) then
    raise exception 'You do not have permission to manage EMS inventory.';
  end if;

  update public.ems_container_replacement_actions
  set status = 'replaced',
      replacement_expiration_date = p_new_expiration_date,
      replaced_at = v_now,
      replaced_by_member_id = v_member,
      updated_at = v_now
  where id = p_action_id;

  return query select p_action_id, p_new_expiration_date, v_now;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_department_bay_schedules_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_apparatus_inspection_department()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_department_id uuid;
begin
  select a.department_id into v_department_id
  from public.apparatus a where a.id = new.apparatus_id for share;
  if v_department_id is null or new.department_id is distinct from v_department_id then
    raise exception using
      errcode = '42501',
      message = 'Forbidden: inspection department must match the apparatus owner department.';
  end if;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION public.assign_ems_container_replacement_batch(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.assign_ems_container_replacement_batch(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.complete_fire_hose_test(uuid, date, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.complete_fire_hose_test(uuid, date, text, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_ems_container_replacement_date(uuid, date) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.record_ems_container_replacement_date(uuid, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_department_bay_schedules_updated_at() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.set_department_bay_schedules_updated_at() TO service_role;

REVOKE ALL ON FUNCTION public.validate_apparatus_inspection_department() FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_department_bay_schedules_updated_at' AND tgrelid='public.department_bay_schedules'::regclass AND NOT tgisinternal) THEN
  CREATE TRIGGER trg_department_bay_schedules_updated_at BEFORE UPDATE ON public.department_bay_schedules FOR EACH ROW EXECUTE FUNCTION public.set_department_bay_schedules_updated_at();
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_validate_apparatus_inspection_department' AND tgrelid='public.apparatus_inspections'::regclass AND NOT tgisinternal) THEN
  CREATE TRIGGER trg_validate_apparatus_inspection_department BEFORE INSERT OR UPDATE ON public.apparatus_inspections FOR EACH ROW EXECUTE FUNCTION public.validate_apparatus_inspection_department();
 END IF;
END $$;

CREATE INDEX IF NOT EXISTS apparatus_bay_schedule_idx ON public.apparatus USING btree (bay_schedule_id);

CREATE INDEX IF NOT EXISTS apparatus_checklist_ground_ladder_idx ON public.apparatus_inspection_checklist_items USING btree (ground_ladder_id) WHERE ground_ladder_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS apparatus_checklist_misc_equipment_idx ON public.apparatus_inspection_checklist_items USING btree (misc_fire_equipment_id) WHERE misc_fire_equipment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS apparatus_checklist_pie_equipment_idx ON public.apparatus_inspection_checklist_items USING btree (pie_equipment_id) WHERE pie_equipment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS certifications_canonical_idx ON public.certifications USING btree (department_id, canonical_certification_id) WHERE canonical_certification_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS deficiencies_gas_monitor_id_idx ON public.deficiencies USING btree (gas_monitor_id);

CREATE INDEX IF NOT EXISTS deficiencies_portable_radio_id_idx ON public.deficiencies USING btree (portable_radio_id);

CREATE INDEX IF NOT EXISTS deficiencies_portable_radio_mic_id_idx ON public.deficiencies USING btree (portable_radio_mic_id);

CREATE INDEX IF NOT EXISTS deficiencies_thermal_imaging_camera_id_idx ON public.deficiencies USING btree (thermal_imaging_camera_id);

CREATE INDEX IF NOT EXISTS drug_box_inventory_control_logs_department_unit_date_idx ON public.drug_box_inventory_control_logs USING btree (department_id, unit_number, log_date DESC, created_at DESC);

ALTER TABLE public.fire_hose ALTER COLUMN created_at DROP NOT NULL, ALTER COLUMN updated_at DROP NOT NULL;