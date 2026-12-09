-- Make the session/item unique key directly inferable by PostgREST upserts.
-- PostgreSQL permits multiple NULL session IDs, preserving legacy checklist rows.
drop index if exists public.apparatus_checklist_progress_session_item_uidx;
create unique index apparatus_checklist_progress_session_item_uidx
  on public.apparatus_inspection_checklist_progress (session_id, checklist_item_id);
