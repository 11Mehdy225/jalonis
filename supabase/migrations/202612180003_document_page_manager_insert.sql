-- A project manager can legitimately create the first page even when a legacy
-- workspace membership does not satisfy can_write_project(). The manager check
-- remains project-scoped and does not broaden access to other members.

drop policy if exists document_pages_project_insert on public.document_pages;
create policy document_pages_project_insert
on public.document_pages
for insert
to authenticated
with check(
  public.can_write_project(project_id)
  or public.can_manage_project(project_id)
);
