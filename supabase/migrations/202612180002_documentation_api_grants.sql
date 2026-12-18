-- The documentation tables were created after the global browser-role grants
-- were locked down. Expose only the operations that already have RLS policies;
-- project and page isolation remains enforced by those policies.

revoke all on
  public.document_pages,
  public.document_versions,
  public.document_links,
  public.document_reviews,
  public.document_templates,
  public.document_page_permissions,
  public.document_audit_log,
  public.document_user_state,
  public.document_edit_locks,
  public.document_collaboration_states,
  public.document_collaboration_updates
from anon, authenticated;

grant select,insert,update,delete on public.document_pages to authenticated;
grant select on public.document_versions to authenticated;
grant select,insert,delete on public.document_links to authenticated;
grant select,insert,update,delete on public.document_reviews to authenticated;
grant select,insert,update,delete on public.document_templates to authenticated;
grant select,insert,update,delete on public.document_page_permissions to authenticated;
grant select on public.document_audit_log to authenticated;
grant select,insert,update,delete on public.document_user_state to authenticated;
grant select on public.document_edit_locks to authenticated;
grant select on public.document_collaboration_states,public.document_collaboration_updates to authenticated;
