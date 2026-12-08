-- Generalize the EMS drug-box control log so each department can use its own configured boxes.
-- This migration is intentionally department-neutral; access is enforced through same-department membership policies.

alter table public.drug_box_inventory_control_logs
  drop constraint if exists drug_box_inventory_log_red_oak_only;

alter table public.drug_box_inventory_control_logs
  drop constraint if exists drug_box_inventory_control_logs_unit_number_check;

alter table public.drug_box_inventory_control_logs
  add constraint drug_box_inventory_control_logs_unit_number_check
  check (length(trim(unit_number)) > 0);

alter table public.drug_box_inventory_control_logs
  drop constraint if exists drug_box_inventory_log_distinct_verifiers;

alter table public.drug_box_inventory_control_logs
  add constraint drug_box_inventory_log_distinct_verifiers
  check (member_id <> witness_member_id);

alter table public.drug_box_inventory_control_logs enable row level security;

drop policy if exists "Red Oak members can view drug box inventory logs" on public.drug_box_inventory_control_logs;
drop policy if exists "Red Oak members can create drug box inventory logs" on public.drug_box_inventory_control_logs;
drop policy if exists "Maple Ridge members can view drug box inventory logs" on public.drug_box_inventory_control_logs;
drop policy if exists "Maple Ridge members can create drug box inventory logs" on public.drug_box_inventory_control_logs;
drop policy if exists "Department members can view drug box inventory logs" on public.drug_box_inventory_control_logs;
drop policy if exists "Department members can create drug box inventory logs" on public.drug_box_inventory_control_logs;

create policy "Department members can view drug box inventory logs"
on public.drug_box_inventory_control_logs
for select to authenticated
using (
  exists (
    select 1
    from public.members m
    where m.auth_user_id = (select auth.uid())
      and m.department_id = drug_box_inventory_control_logs.department_id
      and m.active = true
  )
);

create policy "Department members can create drug box inventory logs"
on public.drug_box_inventory_control_logs
for insert to authenticated
with check (
  created_by_member_id = member_id
  and exists (
    select 1
    from public.members m
    where m.id = drug_box_inventory_control_logs.member_id
      and m.auth_user_id = (select auth.uid())
      and m.department_id = drug_box_inventory_control_logs.department_id
      and m.active = true
  )
  and exists (
    select 1
    from public.members w
    where w.id = drug_box_inventory_control_logs.witness_member_id
      and w.department_id = drug_box_inventory_control_logs.department_id
      and w.active = true
  )
  and exists (
    select 1
    from public.drug_boxes b
    where b.department_id = drug_box_inventory_control_logs.department_id
      and b.squad_number = drug_box_inventory_control_logs.unit_number
      and b.is_active = true
  )
);

revoke all on public.drug_box_inventory_control_logs from anon;
grant select, insert on public.drug_box_inventory_control_logs to authenticated;
