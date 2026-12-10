-- Preview-only Redline HQ IT administrator identity and department access.
create table if not exists public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_admins_email_normalized check (email = lower(btrim(email)) and email <> '')
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1 from public.platform_admins pa
    where pa.is_active = true
      and (pa.user_id = (select auth.uid())
        or (pa.user_id is null and pa.email = lower(coalesce((select auth.email()), ''))))
  );
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

insert into public.platform_admins(email)
values ('it@redlinefirehq.com')
on conflict (email) do update set is_active = true, updated_at = now();

do $$
declare t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join pg_class pc on pc.relname = c.table_name
    join pg_namespace pn on pn.oid = pc.relnamespace and pn.nspname = 'public'
    where c.table_schema = 'public' and c.column_name = 'department_id'
      and pc.relkind = 'r' and pc.relrowsecurity = true
      and c.table_name <> 'platform_admins'
    group by c.table_name
  loop
    execute format('drop policy if exists platform_admin_full_access on public.%I', t.table_name);
    execute format('create policy platform_admin_full_access on public.%I for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin())', t.table_name);
  end loop;
end $$;

drop policy if exists platform_admin_full_access on public.departments;
create policy platform_admin_full_access on public.departments
for all to authenticated using (public.is_platform_admin())
with check (public.is_platform_admin());

create or replace function public.create_platform_department(p_name text, p_city text default null, p_state text default null)
returns table(department_id uuid, department_name text, registration_code text)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_code text;
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Forbidden: Redline HQ IT administrator access is required.' using errcode = '42501';
  end if;
  if v_name is null or length(v_name) > 160 then
    raise exception 'Department name is required and must be 160 characters or fewer.';
  end if;
  insert into public.departments(name, city, state)
  values (v_name, nullif(btrim(coalesce(p_city, '')), ''), nullif(btrim(coalesce(p_state, '')), ''))
  returning id into v_id;
  v_code := public.build_department_registration_code(v_name);
  insert into public.department_registration_codes(department_id, code_hash, code_version, code_last4, generated_at)
  values (v_id, encode(extensions.digest(lower(v_code), 'sha256'), 'hex'), 1, right(v_code, 4), now());
  return query select v_id, v_name, v_code;
end;
$$;
revoke all on function public.create_platform_department(text,text,text) from public, anon;
grant execute on function public.create_platform_department(text,text,text) to authenticated;

create or replace function public.provision_platform_admin_user()
returns trigger language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_admin_email text;
begin
  v_admin_email := lower(btrim(coalesce(new.email, '')));
  if v_admin_email <> 'it@redlinefirehq.com' then return new; end if;
  update public.platform_admins set user_id = new.id, is_active = true, updated_at = now()
  where email = v_admin_email and (user_id is null or user_id = new.id);
  if not found then return new; end if;
  insert into public.members(department_id, first_name, last_name, email, role, active, auth_user_id, is_platform_owner)
  select d.id, 'Redline HQ', 'IT Admin', v_admin_email, 'Administrator', true, new.id, true
  from public.departments d
  where not exists (
    select 1 from public.members m where m.department_id = d.id
      and m.auth_user_id = new.id and m.is_platform_owner = true
  )
  on conflict do nothing;
  return new;
end;
$$;
drop trigger if exists trg_provision_platform_admin_user on auth.users;
create trigger trg_provision_platform_admin_user after insert or update of email on auth.users
for each row execute function public.provision_platform_admin_user();

create or replace function public.provision_platform_admin_department()
returns trigger language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_admin record;
begin
  for v_admin in select pa.user_id, pa.email from public.platform_admins pa
    where pa.is_active = true and pa.user_id is not null
  loop
    insert into public.members(department_id, first_name, last_name, email, role, active, auth_user_id, is_platform_owner)
    values (new.id, 'Redline HQ', 'IT Admin', v_admin.email, 'Administrator', true, v_admin.user_id, true)
    on conflict do nothing;
  end loop;
  return new;
end;
$$;
drop trigger if exists trg_provision_platform_admin_department on public.departments;
create trigger trg_provision_platform_admin_department after insert on public.departments
for each row execute function public.provision_platform_admin_department();
