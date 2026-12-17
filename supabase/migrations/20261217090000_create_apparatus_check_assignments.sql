create table if not exists public.apparatus_check_assignments (
id uuid primary key default gen_random_uuid(), department_id uuid not null references public.departments(id) on delete cascade,
apparatus_id uuid not null, member_id uuid not null, start_date date not null, end_date date not null, notes text,
created_by uuid references public.members(id) on delete set null, created_at timestamptz not null default now(),
constraint apparatus_check_assignments_date_range check (end_date >= start_date),
constraint apparatus_check_assignments_apparatus_department_fk foreign key (apparatus_id,department_id) references public.apparatus(id,department_id) on delete cascade,
constraint apparatus_check_assignments_member_fk foreign key (member_id) references public.members(id) on delete cascade);
create index if not exists apparatus_check_assignments_department_dates_idx on public.apparatus_check_assignments(department_id,start_date,end_date);
create index if not exists apparatus_check_assignments_apparatus_dates_idx on public.apparatus_check_assignments(apparatus_id,start_date,end_date);
alter table public.apparatus_check_assignments enable row level security;
create policy apparatus_check_assignments_select_member_department on public.apparatus_check_assignments for select using (exists(select 1 from public.members m where m.department_id=apparatus_check_assignments.department_id and m.auth_user_id=auth.uid() and m.active=true));
create policy apparatus_check_assignments_manage_admin_officer on public.apparatus_check_assignments for all using (exists(select 1 from public.members m where m.department_id=apparatus_check_assignments.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,'')) in ('administrator','officer'))) with check (exists(select 1 from public.members m where m.department_id=apparatus_check_assignments.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,'')) in ('administrator','officer')));
