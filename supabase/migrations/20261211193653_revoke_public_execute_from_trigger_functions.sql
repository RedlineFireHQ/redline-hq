-- Trigger-only functions should not be directly callable by anonymous or signed-in API clients.
begin;
revoke execute on function public.append_rofd_generator_log_to_inspection_history() from public;
revoke execute on function public.capture_rofd_generator_log_result() from public;
revoke execute on function public.provision_platform_admin_user() from public;
revoke execute on function public.require_rofd_generator_log_before_inspection() from public;
commit;
