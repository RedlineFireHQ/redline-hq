DO $migration$
DECLARE
  r record;
  v_using text;
  v_check text;
  v_sql text;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND (
        position('auth.uid()' in coalesce(qual, '') || coalesce(with_check, '')) > 0
        OR position('auth.email()' in coalesce(qual, '') || coalesce(with_check, '')) > 0
        OR position('auth.role()' in coalesce(qual, '') || coalesce(with_check, '')) > 0
      )
  LOOP
    v_using := r.qual;
    v_check := r.with_check;
    IF v_using IS NOT NULL THEN
      v_using := replace(v_using, 'auth.uid()', '(select auth.uid())');
      v_using := replace(v_using, 'auth.email()', '(select auth.email())');
      v_using := replace(v_using, 'auth.role()', '(select auth.role())');
    END IF;
    IF v_check IS NOT NULL THEN
      v_check := replace(v_check, 'auth.uid()', '(select auth.uid())');
      v_check := replace(v_check, 'auth.email()', '(select auth.email())');
      v_check := replace(v_check, 'auth.role()', '(select auth.role())');
    END IF;
    v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    IF v_using IS NOT NULL THEN v_sql := v_sql || format(' using (%s)', v_using); END IF;
    IF v_check IS NOT NULL THEN v_sql := v_sql || format(' with check (%s)', v_check); END IF;
    EXECUTE v_sql;
  END LOOP;
END;
$migration$;