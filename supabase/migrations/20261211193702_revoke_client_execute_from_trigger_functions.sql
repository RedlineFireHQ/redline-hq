-- Trigger-only functions are invoked by their PostgreSQL triggers, not directly by application clients.
begin;
revoke execute on function public.append_rofd_generator_log_to_inspection_history() from public, anon, authenticated;
revoke execute on function public.capture_rofd_generator_log_result() from public, anon, authenticated;
revoke execute on function public.provision_platform_admin_user() from public, anon, authenticated;
revoke execute on function public.require_rofd_generator_log_before_inspection() from public, anon, authenticated;
commit;
