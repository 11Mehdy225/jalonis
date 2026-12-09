-- Extend Realtime to workspace, access, billing and project service records.
-- RLS remains the source of truth: clients only receive rows they can read.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'workspaces','workspace_members','workspace_invitations','projects','project_members',
    'subscriptions','billing_transactions','refund_requests','subscription_cancellation_requests',
    'manual_payment_requests','automation_rules','report_schedules','promotion_codes',
    'training_partners','training_sessions','training_enrollments','platform_incidents',
    'audit_log','privacy_requests','backup_verifications'
  ] loop
    if not exists(
      select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename=table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I',table_name);
    end if;
    execute format('alter table public.%I replica identity full',table_name);
  end loop;
end $$;
