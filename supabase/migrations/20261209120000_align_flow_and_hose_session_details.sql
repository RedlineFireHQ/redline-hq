alter table public.scba_pack_testing_sessions
  add column if not exists tester_name text,
  add column if not exists company_name text,
  add column if not exists notes text;

update public.scba_pack_testing_sessions
set tester_name = coalesce(tester_name, tester),
    notes = coalesce(notes, session_notes);

alter table public.fire_hose_testing_sessions
  add column if not exists company_name text,
  add column if not exists notes text;
