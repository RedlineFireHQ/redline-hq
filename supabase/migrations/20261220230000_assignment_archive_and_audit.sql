alter table public.responsibility_assignment_groups
 add column if not exists archived_at timestamptz,
 add column if not exists archived_by uuid references public.members(id) on delete set null;

create table if not exists public.responsibility_assignment_audit (
 id uuid primary key default gen_random_uuid(),
 department_id uuid not null references public.departments(id) on delete cascade,
 group_id uuid,
 action text not null check(action in ('created','edited','archived','deleted')),
 actor_member_id uuid references public.members(id) on delete set null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists responsibility_assignment_audit_group_idx
 on public.responsibility_assignment_audit(department_id,group_id,created_at desc);
alter table public.responsibility_assignment_audit enable row level security;
drop policy if exists responsibility_assignment_audit_read on public.responsibility_assignment_audit;
create policy responsibility_assignment_audit_read on public.responsibility_assignment_audit
 for select to authenticated using (exists (
  select 1 from public.members m where m.department_id=responsibility_assignment_audit.department_id
   and m.auth_user_id=auth.uid() and m.active=true
 ));
drop policy if exists responsibility_assignment_audit_manage on public.responsibility_assignment_audit;
create policy responsibility_assignment_audit_manage on public.responsibility_assignment_audit
 for insert to authenticated with check (exists (
  select 1 from public.members m where m.department_id=responsibility_assignment_audit.department_id
   and m.auth_user_id=auth.uid() and m.active=true
   and (lower(coalesce(m.role,''))='administrator' or public.member_has_app_permission(responsibility_assignment_audit.department_id,'apparatus_management'))
 ));
