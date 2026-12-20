-- Central responsibility assignment hub.
create table if not exists public.responsibility_assignment_groups (
 id uuid primary key default gen_random_uuid(), department_id uuid not null references public.departments(id) on delete cascade,
 title text not null default 'Equipment responsibilities', start_date date not null, end_date date not null, notes text,
 notify_members boolean not null default true, created_by uuid references public.members(id) on delete set null,
 created_at timestamptz not null default now(), constraint responsibility_assignment_groups_dates check(end_date>=start_date));
create table if not exists public.responsibility_assignment_members (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references public.responsibility_assignment_groups(id) on delete cascade,
 department_id uuid not null references public.departments(id) on delete cascade, member_id uuid not null references public.members(id) on delete cascade,
 created_at timestamptz not null default now(), unique(group_id,member_id));
create table if not exists public.responsibility_assignment_assets (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references public.responsibility_assignment_groups(id) on delete cascade,
 department_id uuid not null references public.departments(id) on delete cascade,
 asset_type text not null check(asset_type in ('apparatus','pediatric_bag','drug_box','scba_pack','ground_ladder','gas_monitor','rope','fire_hose','misc_equipment')),
 asset_id uuid not null, asset_label text not null, created_at timestamptz not null default now(), unique(group_id,asset_type,asset_id));
create index if not exists responsibility_assignment_groups_dept_dates on public.responsibility_assignment_groups(department_id,start_date,end_date);
create index if not exists responsibility_assignment_members_member on public.responsibility_assignment_members(department_id,member_id);
create index if not exists responsibility_assignment_assets_lookup on public.responsibility_assignment_assets(department_id,asset_type,asset_id);
alter table public.responsibility_assignment_groups enable row level security;
alter table public.responsibility_assignment_members enable row level security;
alter table public.responsibility_assignment_assets enable row level security;
drop policy if exists responsibility_groups_department_select on public.responsibility_assignment_groups;
create policy responsibility_groups_department_select on public.responsibility_assignment_groups for select using(exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true));
drop policy if exists responsibility_groups_department_manage on public.responsibility_assignment_groups;
create policy responsibility_groups_department_manage on public.responsibility_assignment_groups for all using(exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,'')) in('administrator','officer'))) with check(exists(select 1 from public.members m where m.department_id=responsibility_assignment_groups.department_id and m.auth_user_id=auth.uid() and m.active=true and lower(coalesce(m.role,'')) in('administrator','officer')));
drop policy if exists responsibility_members_department_access on public.responsibility_assignment_members;
create policy responsibility_members_department_access on public.responsibility_assignment_members for all using(exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true)) with check(exists(select 1 from public.members m where m.department_id=responsibility_assignment_members.department_id and m.auth_user_id=auth.uid() and m.active=true));
drop policy if exists responsibility_assets_department_access on public.responsibility_assignment_assets;
create policy responsibility_assets_department_access on public.responsibility_assignment_assets for all using(exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true)) with check(exists(select 1 from public.members m where m.department_id=responsibility_assignment_assets.department_id and m.auth_user_id=auth.uid() and m.active=true));
