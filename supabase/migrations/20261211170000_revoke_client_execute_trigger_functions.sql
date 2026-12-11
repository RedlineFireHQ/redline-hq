-- Trigger-only functions should not be directly callable through the Supabase Data API.
-- PostgreSQL checks trigger-function privileges when a trigger is created; existing triggers
-- continue to execute after client EXECUTE privileges are revoked.
begin;
revoke execute on function public.append_rofd_generator_log_to_inspection_history() from public, anon, authenticated;
revoke execute on function public.capture_rofd_generator_log_result() from public, anon, authenticated;
revoke execute on function public.provision_platform_admin_user() from public, anon, authenticated;
revoke execute on function public.require_rofd_generator_log_before_inspection() from public, anon, authenticated;
commit;
