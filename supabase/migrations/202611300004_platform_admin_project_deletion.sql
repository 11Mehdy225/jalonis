create table if not exists public.platform_admin_project_deletions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  workspace_id uuid not null,
  project_name text not null,
  project_code text,
  deleted_by uuid references public.profiles(id) on delete set null,
  data_summary jsonb not null default '{}'::jsonb,
  deleted_at timestamptz not null default now()
);

alter table public.platform_admin_project_deletions enable row level security;

drop policy if exists platform_admin_project_deletions_read on public.platform_admin_project_deletions;
create policy platform_admin_project_deletions_read
on public.platform_admin_project_deletions for select
using (public.is_platform_admin());

revoke all on public.platform_admin_project_deletions from anon, authenticated;
grant select on public.platform_admin_project_deletions to authenticated;
grant all on public.platform_admin_project_deletions to service_role;

create or replace function public.platform_admin_project_record_count(p_project_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target record;
  row_count bigint;
  total_count bigint := 0;
begin
  if not public.is_platform_admin() then
    raise exception 'Accès réservé à l’administration Kavelyo.';
  end if;

  for target in
    select columns.table_name
    from information_schema.columns columns
    join information_schema.tables tables
      on tables.table_schema = columns.table_schema
     and tables.table_name = columns.table_name
    where columns.table_schema = 'public'
      and columns.column_name = 'project_id'
      and tables.table_type = 'BASE TABLE'
      and columns.table_name <> 'platform_admin_project_deletions'
  loop
    execute format('select count(*) from public.%I where project_id = $1', target.table_name)
      into row_count using p_project_id;
    total_count := total_count + coalesce(row_count, 0);
  end loop;

  return total_count;
end;
$$;

create or replace function public.platform_admin_project_inventory()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select case
    when not public.is_platform_admin() then
      jsonb_build_object('error', 'Accès réservé à l’administration Kavelyo.')
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'workspace_id', p.workspace_id,
        'workspace_name', w.name,
        'name', p.name,
        'code', p.code,
        'status', p.status,
        'methodology', p.methodology,
        'created_at', p.created_at,
        'updated_at', p.updated_at,
        'owner_name', owner_profile.full_name,
        'owner_email', owner_profile.email,
        'task_count', (select count(*) from public.tasks t where t.project_id = p.id),
        'backlog_count', (select count(*) from public.backlog_items b where b.project_id = p.id),
        'sprint_count', (select count(*) from public.sprints s where s.project_id = p.id),
        'risk_count', (select count(*) from public.risks r where r.project_id = p.id),
        'team_count', (select count(*) from public.team tm where tm.project_id = p.id),
        'file_count',
          (select count(*) from public.attachments a where a.project_id = p.id)
          + (select count(*) from public.supplier_documents d where d.project_id = p.id)
          + case when p.logo_path is null then 0 else 1 end,
        'storage_bytes', coalesce((select sum(a.size_bytes) from public.attachments a where a.project_id = p.id), 0),
        'total_records', public.platform_admin_project_record_count(p.id)
      ) order by p.updated_at desc)
      from public.projects p
      join public.workspaces w on w.id = p.workspace_id
      left join public.profiles owner_profile on owner_profile.id = p.created_by
    ), '[]'::jsonb)
  end;
$$;

revoke all on function public.platform_admin_project_record_count(uuid) from public, anon;
revoke all on function public.platform_admin_project_inventory() from public, anon;
grant execute on function public.platform_admin_project_record_count(uuid) to authenticated;
grant execute on function public.platform_admin_project_inventory() to authenticated;

