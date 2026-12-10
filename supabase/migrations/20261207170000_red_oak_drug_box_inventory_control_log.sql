create table if not exists public.drug_box_inventory_control_logs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  unit_number text not null check (unit_number in ('114','115','116','117')),
  log_date date not null,
  box_number text not null check (length(trim(box_number)) > 0),
  patient_name text null,
  cs_number text null,
  io_number text null,
  member_id uuid not null references public.members(id),
  member_initials text not null check (length(trim(member_initials)) between 1 and 6),
  witness_member_id uuid not null references public.members(id),
  witness_initials text not null check (length(trim(witness_initials)) between 1 and 6),
  created_at timestamptz not null default now(),
  created_by_member_id uuid not null references public.members(id),
  constraint drug_box_inventory_log_red_oak_only check (department_id = '82f50d14-216a-4dd1-80f4-58459dc97b97'::uuid),
  constraint drug_box_inventory_log_distinct_verifiers check (member_id <> witness_member_id)
);
create index if not exists drug_box_inventory_control_logs_department_unit_date_idx
  on public.drug_box_inventory_control_logs (department_id, unit_number, log_date desc, created_at desc);
alter table public.drug_box_inventory_control_logs enable row level security;
revoke all on public.drug_box_inventory_control_logs from anon;
grant select, insert on public.drug_box_inventory_control_logs to authenticated;
create policy "Red Oak members can view drug box inventory logs"
on public.drug_box_inventory_control_logs for select to authenticated
using (
  department_id = '82f50d14-216a-4dd1-80f4-58459dc97b97'::uuid
  and exists (select 1 from public.members m where m.auth_user_id = (select auth.uid())
    and m.department_id = drug_box_inventory_control_logs.department_id and m.active = true)
);
create policy "Red Oak members can create drug box inventory logs"
on public.drug_box_inventory_control_logs for insert to authenticated
with check (
  department_id = '82f50d14-216a-4dd1-80f4-58459dc97b97'::uuid
  and created_by_member_id = member_id
  and exists (select 1 from public.members m where m.id = drug_box_inventory_control_logs.member_id
    and m.auth_user_id = (select auth.uid()) and m.department_id = drug_box_inventory_control_logs.department_id and m.active = true)
  and exists (select 1 from public.members w where w.id = drug_box_inventory_control_logs.witness_member_id
    and w.department_id = drug_box_inventory_control_logs.department_id and w.active = true)
);