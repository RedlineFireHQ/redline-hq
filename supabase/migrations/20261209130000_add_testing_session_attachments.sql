-- Secure session documents for Fire Hose and SCBA pack flow tests.
create table if not exists public.fire_hose_testing_attachments (
 id uuid primary key default gen_random_uuid(),
 department_id uuid not null references public.departments(id) on delete cascade,
 session_id uuid not null references public.fire_hose_testing_sessions(id) on delete cascade,
 storage_path text not null unique,
 original_filename text not null,
 content_type text not null,
 file_size_bytes bigint not null check(file_size_bytes between 1 and 15728640),
 created_at timestamptz not null default now()
);
create index if not exists fire_hose_testing_attachments_session_idx on public.fire_hose_testing_attachments(department_id,session_id);
create table if not exists public.scba_pack_flow_attachments (
 id uuid primary key default gen_random_uuid(),
 department_id uuid not null references public.departments(id) on delete cascade,
 session_id uuid not null references public.scba_pack_testing_sessions(id) on delete cascade,
 storage_path text not null unique,
 original_filename text not null,
 content_type text not null,
 file_size_bytes bigint not null check(file_size_bytes between 1 and 15728640),
 created_at timestamptz not null default now()
);
create index if not exists scba_pack_flow_attachments_session_idx on public.scba_pack_flow_attachments(department_id,session_id);
alter table public.fire_hose_testing_attachments enable row level security;
alter table public.scba_pack_flow_attachments enable row level security;

create policy fire_hose_testing_attachments_read on public.fire_hose_testing_attachments for select to authenticated using (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'fire_hose_inspection_testing'));
create policy fire_hose_testing_attachments_insert on public.fire_hose_testing_attachments for insert to authenticated with check (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'fire_hose_inspection_testing')
 and exists(select 1 from public.fire_hose_testing_sessions s where s.id=session_id and s.department_id=fire_hose_testing_attachments.department_id));
create policy fire_hose_testing_attachments_delete on public.fire_hose_testing_attachments for delete to authenticated using (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'fire_hose_inspection_testing'));

create policy scba_pack_flow_attachments_read on public.scba_pack_flow_attachments for select to authenticated using (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'scba_pack_inspection_testing'));
create policy scba_pack_flow_attachments_insert on public.scba_pack_flow_attachments for insert to authenticated with check (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'scba_pack_inspection_testing')
 and exists(select 1 from public.scba_pack_testing_sessions s where s.id=session_id and s.department_id=scba_pack_flow_attachments.department_id));
create policy scba_pack_flow_attachments_delete on public.scba_pack_flow_attachments for delete to authenticated using (
 department_id in (select m.department_id from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(department_id,'scba_pack_inspection_testing'));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('fire-hose-testing-attachments','fire-hose-testing-attachments',false,15728640,array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif']),
 ('scba-pack-flow-attachments','scba-pack-flow-attachments',false,15728640,array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy fire_hose_testing_storage_read on storage.objects for select to authenticated using (
 bucket_id='fire-hose-testing-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and exists(select 1 from public.fire_hose_testing_sessions s where s.id::text=(storage.foldername(name))[3] and s.department_id::text=(storage.foldername(name))[1])
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'fire_hose_inspection_testing'));
create policy fire_hose_testing_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id='fire-hose-testing-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and exists(select 1 from public.fire_hose_testing_sessions s where s.id::text=(storage.foldername(name))[3] and s.department_id::text=(storage.foldername(name))[1])
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'fire_hose_inspection_testing'));
create policy fire_hose_testing_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='fire-hose-testing-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'fire_hose_inspection_testing'));

create policy scba_pack_flow_storage_read on storage.objects for select to authenticated using (
 bucket_id='scba-pack-flow-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and exists(select 1 from public.scba_pack_testing_sessions s where s.id::text=(storage.foldername(name))[3] and s.department_id::text=(storage.foldername(name))[1])
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'scba_pack_inspection_testing'));
create policy scba_pack_flow_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id='scba-pack-flow-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and exists(select 1 from public.scba_pack_testing_sessions s where s.id::text=(storage.foldername(name))[3] and s.department_id::text=(storage.foldername(name))[1])
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'scba_pack_inspection_testing'));
create policy scba_pack_flow_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='scba-pack-flow-attachments'
 and (storage.foldername(name))[1] in (select m.department_id::text from public.members m where lower(m.email)=lower(coalesce(auth.email(),'')) and m.active=true)
 and public.member_has_inventory_permission(((storage.foldername(name))[1])::uuid,'scba_pack_inspection_testing'));
