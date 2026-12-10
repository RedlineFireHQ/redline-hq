UPDATE public.apparatus
SET lifecycle_status='archived'
WHERE lifecycle_status='inactive' AND active=false;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS fire_extinguisher_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS fire_hose_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS misc_fire_equipment_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS pie_equipment_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS rope_item_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS scba_cylinder_id;
ALTER TABLE public.deficiencies DROP CONSTRAINT IF EXISTS scba_pack_id;
ALTER TABLE public.apparatus VALIDATE CONSTRAINT apparatus_lifecycle_status_check;