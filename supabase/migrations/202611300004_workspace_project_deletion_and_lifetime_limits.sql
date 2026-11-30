create table if not exists public.workspace_project_creations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(project_id)
);

insert into public.workspace_project_creations(workspace_id,project_id,created_by,created_at)
select workspace_id,id,created_by,created_at from public.projects
on conflict(project_id) do nothing;

alter table public.workspace_project_creations enable row level security;
create policy workspace_project_creations_admin_read on public.workspace_project_creations for select
using(public.is_workspace_member(workspace_id));
grant select on public.workspace_project_creations to authenticated;
grant all on public.workspace_project_creations to service_role;

create table if not exists public.project_deletion_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null,
  project_name text not null,
  project_code text,
  deleted_by uuid references public.profiles(id) on delete set null,
  data_summary jsonb not null default '{}'::jsonb,
  deleted_at timestamptz not null default now()
);

alter table public.project_deletion_audit enable row level security;
create policy project_deletion_audit_admin_read on public.project_deletion_audit for select
using(public.can_manage_workspace(workspace_id));
grant select on public.project_deletion_audit to authenticated;
grant all on public.project_deletion_audit to service_role;

create or replace function public.record_workspace_project_creation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.workspace_project_creations(workspace_id,project_id,created_by,created_at)
  values(new.workspace_id,new.id,new.created_by,new.created_at)
  on conflict(project_id) do nothing;
  return new;
end;
$$;

drop trigger if exists record_workspace_project_creation on public.projects;
create trigger record_workspace_project_creation after insert on public.projects
for each row execute function public.record_workspace_project_creation();

create or replace function public.enforce_workspace_project_limit()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  project_limit integer;
  creation_count integer;
  subscription_status text;
  period_end timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text,0));
  select coalesce((p.features->>'projects')::integer,2),s.status,s.current_period_end
    into project_limit,subscription_status,period_end
  from public.subscriptions s join public.plan_catalog p on p.code=s.plan_code
  where s.workspace_id=new.workspace_id;

  if subscription_status='trialing' and period_end is not null and period_end<now() then
    raise exception 'La période d’essai est terminée. Choisissez une offre pour créer un nouveau projet.' using errcode='P0001';
  end if;
  if subscription_status not in ('trialing','active','preview') then
    raise exception 'L’abonnement ne permet pas de créer un nouveau projet.' using errcode='P0001';
  end if;
  if project_limit>=0 then
    select count(*) into creation_count from public.workspace_project_creations where workspace_id=new.workspace_id;
    if creation_count>=project_limit then
      raise exception 'Les % création(s) de projet incluses dans cette offre ont déjà été utilisées. La suppression d’un projet ne libère pas une nouvelle création.',project_limit using errcode='P0001';
    end if;
  end if;
  return new;
end;
$$;

