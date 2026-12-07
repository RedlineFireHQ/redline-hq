-- Keep checklist answers attached to the inspection they belong to.
-- Existing rows remain as legacy history (session_id NULL) and are never loaded into new checks.
alter table public.apparatus_inspection_checklist_progress
  add column if not exists session_id uuid references public.apparatus_check_sessions(id) on delete cascade;

create unique index if not exists apparatus_checklist_progress_session_item_uidx
  on public.apparatus_inspection_checklist_progress (session_id, checklist_item_id)
  where session_id is not null;

create index if not exists apparatus_checklist_progress_session_idx
  on public.apparatus_inspection_checklist_progress (department_id, apparatus_id, session_id);
