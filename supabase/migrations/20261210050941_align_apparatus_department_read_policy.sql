ALTER POLICY apparatus_select_by_department ON public.apparatus
USING (EXISTS (
 SELECT 1 FROM public.members m
 WHERE m.department_id=apparatus.department_id
 AND (m.auth_user_id=(SELECT auth.uid())
  OR lower(COALESCE(m.email,''))=lower(COALESCE((SELECT auth.email()),'')))
));