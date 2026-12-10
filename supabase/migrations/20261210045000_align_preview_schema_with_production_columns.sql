ALTER TABLE public.departments ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE public.fire_hose_testing_sessions ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE public.apparatus_inspection_checklist_results ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.fire_extinguishers ADD COLUMN IF NOT EXISTS last_serviced_date date;