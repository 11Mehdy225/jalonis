-- Connected project documentation: pages, immutable versions and entity links.
create table if not exists public.document_pages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  parent_id uuid references public.document_pages(id) on delete set null,
  title text not null check(char_length(title) between 1 and 160),
  content text not null default '',
  status text not null default 'Brouillon' check(status in ('Brouillon','À valider','Validé','Archivé')),
  template_key text,
  owner_id uuid default auth.uid() references public.profiles(id) on delete set null,
  access_mode text not null default 'project' check(access_mode in ('project','restricted')),
  reviewed_at timestamptz,
  sort_order integer not null default 0,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists document_pages_project_parent_idx on public.document_pages(project_id,parent_id,sort_order,created_at);
alter table public.document_pages enable row level security;
create policy document_pages_project_select on public.document_pages for select to authenticated using(public.can_access_project(project_id));
create policy document_pages_project_insert on public.document_pages for insert to authenticated with check(public.can_write_project(project_id));
create policy document_pages_project_update on public.document_pages for update to authenticated using(public.can_write_project(project_id)) with check(public.can_write_project(project_id));
create policy document_pages_project_delete on public.document_pages for delete to authenticated using(public.can_manage_project(project_id));
create trigger document_pages_updated_at before update on public.document_pages for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.document_pages for each row execute function public.enforce_subscription_write_access();

create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  version_number integer not null,
  title text not null,
  content text not null default '',
  status text not null,
  saved_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(page_id,version_number)
);
create index if not exists document_versions_page_idx on public.document_versions(page_id,version_number desc);
alter table public.document_versions enable row level security;
create policy document_versions_project_select on public.document_versions for select to authenticated using(public.can_access_project(project_id));

create or replace function public.capture_document_page_version()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='INSERT' or old.title is distinct from new.title or old.content is distinct from new.content or old.status is distinct from new.status then
    insert into public.document_versions(project_id,page_id,version_number,title,content,status,saved_by)
    values(new.project_id,new.id,coalesce((select max(version_number)+1 from public.document_versions where page_id=new.id),1),new.title,new.content,new.status,auth.uid());
  end if;
  return new;
end;
$$;
create trigger document_pages_capture_version after insert or update on public.document_pages for each row execute function public.capture_document_page_version();

create table if not exists public.document_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  entity_type text not null check(entity_type in ('tasks','backlog_items','risks','action_items','decisions','meetings','sprints','stakeholders','suppliers','supplier_contracts','cost_entries','issues','change_requests','document_pages')),
  entity_id uuid not null,
  entity_label text not null,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(page_id,entity_type,entity_id)
);
create index if not exists document_links_page_idx on public.document_links(page_id,created_at);
create index if not exists document_links_entity_idx on public.document_links(project_id,entity_type,entity_id);
alter table public.document_links enable row level security;
create policy document_links_project_select on public.document_links for select to authenticated using(public.can_access_project(project_id));
create policy document_links_project_insert on public.document_links for insert to authenticated with check(public.can_write_project(project_id));
create policy document_links_project_delete on public.document_links for delete to authenticated using(public.can_write_project(project_id));
create trigger subscription_write_access before insert or update or delete on public.document_links for each row execute function public.enforce_subscription_write_access();

create table if not exists public.document_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  version_number integer not null,
  reviewer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending' check(status in ('pending','approved','changes_requested')),
  comment text not null default '',
  requested_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists document_reviews_page_idx on public.document_reviews(page_id,created_at desc);
create index if not exists document_reviews_reviewer_idx on public.document_reviews(reviewer_id,status,created_at desc);
alter table public.document_reviews enable row level security;
create policy document_reviews_project_select on public.document_reviews for select to authenticated using(public.can_access_project(project_id));
create policy document_reviews_project_insert on public.document_reviews for insert to authenticated with check(public.can_write_project(project_id));
create policy document_reviews_project_update on public.document_reviews for update to authenticated
  using((reviewer_id=auth.uid() and public.can_access_project(project_id)) or public.can_manage_project(project_id))
  with check((reviewer_id=auth.uid() and public.can_access_project(project_id)) or public.can_manage_project(project_id));
create policy document_reviews_project_delete on public.document_reviews for delete to authenticated using(public.can_manage_project(project_id));
create or replace function public.protect_document_review_identity()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.project_id is distinct from new.project_id or old.page_id is distinct from new.page_id or old.version_number is distinct from new.version_number or old.reviewer_id is distinct from new.reviewer_id or old.requested_by is distinct from new.requested_by then
    raise exception 'Les références d’une validation documentaire sont immuables.';
  end if;
  if old.status<>'pending' and old.status is distinct from new.status then
    raise exception 'Une décision documentaire terminée ne peut plus être modifiée.';
  end if;
  return new;
end;
$$;
create trigger document_reviews_protect_identity before update on public.document_reviews for each row execute function public.protect_document_review_identity();
create trigger document_reviews_updated_at before update on public.document_reviews for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.document_reviews for each row execute function public.enforce_subscription_write_access();
do $$ begin
  if not exists(select 1 from pg_constraint where conname='document_reviews_version_fk') then
    alter table public.document_reviews add constraint document_reviews_version_fk
      foreign key(page_id,version_number) references public.document_versions(page_id,version_number) on delete cascade;
  end if;
end $$;

create table if not exists public.document_templates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check(char_length(name) between 1 and 100),
  description text not null default '' check(char_length(description)<=180),
  content text not null default '',
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists document_templates_project_idx on public.document_templates(project_id,created_at desc);
alter table public.document_templates enable row level security;
create policy document_templates_project_select on public.document_templates for select to authenticated using(public.can_access_project(project_id));
create policy document_templates_project_insert on public.document_templates for insert to authenticated with check(public.can_write_project(project_id));
create policy document_templates_project_update on public.document_templates for update to authenticated using(public.can_write_project(project_id)) with check(public.can_write_project(project_id));
create policy document_templates_project_delete on public.document_templates for delete to authenticated using(public.can_manage_project(project_id));
create trigger document_templates_updated_at before update on public.document_templates for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.document_templates for each row execute function public.enforce_subscription_write_access();

create table if not exists public.document_page_permissions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null check(permission in ('read','edit','validate')),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(page_id,user_id)
);
create index if not exists document_page_permissions_page_idx on public.document_page_permissions(page_id,permission);
create index if not exists document_page_permissions_user_idx on public.document_page_permissions(user_id,project_id);
alter table public.document_page_permissions enable row level security;
create trigger document_page_permissions_updated_at before update on public.document_page_permissions for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.document_page_permissions for each row execute function public.enforce_subscription_write_access();

create or replace function public.can_read_document_page(target_page uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(
    select 1 from public.document_pages d
    where d.id=target_page and public.can_access_project(d.project_id) and (
      d.access_mode='project' or d.created_by=auth.uid() or d.owner_id=auth.uid() or public.can_manage_project(d.project_id)
      or exists(select 1 from public.document_page_permissions x where x.page_id=d.id and x.user_id=auth.uid())
    )
  )
$$;
create or replace function public.can_edit_document_page(target_page uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(
    select 1 from public.document_pages d
    where d.id=target_page and public.can_write_project(d.project_id) and (
      (d.access_mode='project') or d.created_by=auth.uid() or d.owner_id=auth.uid() or public.can_manage_project(d.project_id)
      or exists(select 1 from public.document_page_permissions x where x.page_id=d.id and x.user_id=auth.uid() and x.permission in ('edit','validate'))
    )
  )
$$;
create or replace function public.can_validate_document_page(target_page uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(
    select 1 from public.document_pages d
    where d.id=target_page and public.can_write_project(d.project_id) and (
      d.access_mode='project' or d.owner_id=auth.uid() or public.can_manage_project(d.project_id)
      or exists(select 1 from public.document_page_permissions x where x.page_id=d.id and x.user_id=auth.uid() and x.permission='validate')
    )
  )
$$;
create or replace function public.can_manage_document_page(target_page uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from public.document_pages d where d.id=target_page and (d.created_by=auth.uid() or d.owner_id=auth.uid() or public.can_manage_project(d.project_id)))
$$;
create or replace function public.can_user_read_document_page(target_page uuid,target_user uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(
    select 1
    from public.document_pages d
    join public.projects p on p.id=d.project_id
    join public.workspace_members wm on wm.workspace_id=p.workspace_id and wm.user_id=target_user and wm.status='Actif'
    where d.id=target_page
      and (
        p.access_mode='workspace' or p.created_by=target_user or wm.role in ('Propriétaire','Administrateur')
        or exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.user_id=target_user)
      )
      and (
        d.access_mode='project' or d.created_by=target_user or d.owner_id=target_user
        or wm.role in ('Propriétaire','Administrateur')
        or exists(select 1 from public.project_members pm where pm.project_id=p.id and pm.user_id=target_user and pm.access_role='manager')
        or exists(select 1 from public.document_page_permissions x where x.page_id=d.id and x.user_id=target_user)
      )
  )
$$;
revoke all on function public.can_read_document_page(uuid),public.can_edit_document_page(uuid),public.can_validate_document_page(uuid),public.can_manage_document_page(uuid) from public;
grant execute on function public.can_read_document_page(uuid),public.can_edit_document_page(uuid),public.can_validate_document_page(uuid),public.can_manage_document_page(uuid) to authenticated;
revoke all on function public.can_user_read_document_page(uuid,uuid) from public,anon,authenticated;

create or replace function public.validate_document_page_hierarchy()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare parent_project uuid;
begin
  if new.parent_id is null then return new; end if;
  if new.parent_id=new.id then raise exception 'Une page ne peut pas être sa propre parente.'; end if;
  select project_id into parent_project from public.document_pages where id=new.parent_id;
  if parent_project is null then raise exception 'La page parente est introuvable.'; end if;
  if parent_project<>new.project_id then raise exception 'Une page et sa page parente doivent appartenir au même projet.'; end if;
  if not public.can_read_document_page(new.parent_id) then raise exception 'La page parente est inaccessible.'; end if;
  if exists(
    with recursive ancestors as (
      select id,parent_id from public.document_pages where id=new.parent_id
      union all
      select d.id,d.parent_id from public.document_pages d join ancestors a on d.id=a.parent_id
    ) select 1 from ancestors where id=new.id
  ) then raise exception 'Cette relation créerait une boucle dans l’arborescence.'; end if;
  return new;
end;
$$;
create trigger document_pages_validate_hierarchy before insert or update of parent_id on public.document_pages for each row execute function public.validate_document_page_hierarchy();

create or replace function public.validate_document_child_project()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare page_project uuid;
begin
  select project_id into page_project from public.document_pages where id=new.page_id;
  if page_project is null then raise exception 'La page documentaire est introuvable.'; end if;
  if page_project<>new.project_id then raise exception 'La relation documentaire doit appartenir au même projet que la page.'; end if;
  return new;
end;
$$;

create or replace function public.validate_document_link_target()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare page_project uuid;target_project uuid;
begin
  if new.entity_type not in ('tasks','backlog_items','risks','action_items','decisions','meetings','sprints','stakeholders','suppliers','supplier_contracts','cost_entries','issues','change_requests','document_pages') then
    raise exception 'Type de relation documentaire non autorisé.';
  end if;
  select project_id into page_project from public.document_pages where id=new.page_id;
  if page_project is null or page_project<>new.project_id then raise exception 'La relation et la page doivent appartenir au même projet.'; end if;
  if new.entity_type='document_pages' and new.entity_id=new.page_id then raise exception 'Une page ne peut pas être reliée à elle-même.'; end if;
  execute format('select project_id from public.%I where id=$1',new.entity_type) into target_project using new.entity_id;
  if target_project is null then raise exception 'L’élément à relier est introuvable.'; end if;
  if target_project<>new.project_id then raise exception 'Les deux éléments reliés doivent appartenir au même projet.'; end if;
  if new.entity_type='document_pages' and not public.can_read_document_page(new.entity_id) then raise exception 'La page à relier est inaccessible.'; end if;
  return new;
end;
$$;
create trigger document_links_validate_target before insert or update on public.document_links for each row execute function public.validate_document_link_target();

create or replace function public.cleanup_document_links_for_entity()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  delete from public.document_links where entity_type=tg_table_name and entity_id=old.id;
  return old;
end;
$$;
do $$ declare table_name text;begin
  foreach table_name in array array['tasks','backlog_items','risks','action_items','decisions','meetings','sprints','stakeholders','suppliers','supplier_contracts','cost_entries','issues','change_requests'] loop
    execute format('drop trigger if exists %I on public.%I',table_name||'_cleanup_document_links',table_name);
    execute format('create trigger %I after delete on public.%I for each row execute function public.cleanup_document_links_for_entity()',table_name||'_cleanup_document_links',table_name);
  end loop;
end $$;

create policy document_page_permissions_select on public.document_page_permissions for select to authenticated using(public.can_read_document_page(page_id));
create policy document_page_permissions_insert on public.document_page_permissions for insert to authenticated with check(public.can_manage_document_page(page_id));
create policy document_page_permissions_update on public.document_page_permissions for update to authenticated using(public.can_manage_document_page(page_id)) with check(public.can_manage_document_page(page_id));
create policy document_page_permissions_delete on public.document_page_permissions for delete to authenticated using(public.can_manage_document_page(page_id));

create or replace function public.protect_document_page_governance()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.project_id is distinct from new.project_id or old.created_by is distinct from new.created_by then
    raise exception 'Les références principales d’une page documentaire sont immuables.';
  end if;
  if (old.owner_id is distinct from new.owner_id or old.access_mode is distinct from new.access_mode) and not public.can_manage_document_page(old.id) then
    raise exception 'Seul le responsable de la page ou un responsable du projet peut modifier ses accès.';
  end if;
  if new.status='Validé' and old.status is distinct from new.status then new.reviewed_at=now(); end if;
  return new;
end;
$$;
create trigger document_pages_protect_governance before update on public.document_pages for each row execute function public.protect_document_page_governance();

create table if not exists public.document_audit_log (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  page_id uuid,
  page_title text not null,
  action text not null check(action in ('created','updated','deleted','access_changed','permission_added','permission_changed','permission_removed','review_requested','review_decided','comment_resolved','comment_reopened')),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists document_audit_project_page_idx on public.document_audit_log(project_id,page_id,created_at desc);
alter table public.document_audit_log enable row level security;
create policy document_audit_project_select on public.document_audit_log for select to authenticated using(
  public.can_read_document_page(page_id)
  or (not exists(select 1 from public.document_pages d where d.id=page_id) and public.can_manage_project(project_id))
);

create or replace function public.audit_document_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare audit_action text; target_page uuid; target_project uuid; target_title text; details jsonb := '{}'::jsonb;
begin
  if tg_table_name='document_pages' then
    target_page=coalesce(new.id,old.id); target_project=coalesce(new.project_id,old.project_id); target_title=coalesce(new.title,old.title);
    if tg_op='INSERT' then audit_action='created';
    elsif tg_op='DELETE' then audit_action='deleted';
    elsif old.owner_id is distinct from new.owner_id or old.access_mode is distinct from new.access_mode then audit_action='access_changed';details=jsonb_build_object('owner_changed',old.owner_id is distinct from new.owner_id,'access_mode',new.access_mode);
    else audit_action='updated';details=jsonb_build_object('title_changed',old.title is distinct from new.title,'status_from',old.status,'status_to',new.status);
    end if;
  elsif tg_table_name='document_page_permissions' then
    target_page=coalesce(new.page_id,old.page_id);target_project=coalesce(new.project_id,old.project_id);select title into target_title from public.document_pages where id=target_page;
    audit_action=case tg_op when 'INSERT' then 'permission_added' when 'DELETE' then 'permission_removed' else 'permission_changed' end;
    details=jsonb_build_object('user_id',coalesce(new.user_id,old.user_id),'permission',coalesce(new.permission,old.permission));
  elsif tg_table_name='document_reviews' then
    target_page=coalesce(new.page_id,old.page_id);target_project=coalesce(new.project_id,old.project_id);select title into target_title from public.document_pages where id=target_page;
    audit_action=case when tg_op='INSERT' then 'review_requested' else 'review_decided' end;details=jsonb_build_object('reviewer_id',coalesce(new.reviewer_id,old.reviewer_id),'status',coalesce(new.status,old.status));
  elsif tg_table_name='comments' and coalesce(new.entity_type,old.entity_type)='document_pages' and old.resolved_at is distinct from new.resolved_at then
    target_page=coalesce(new.entity_id,old.entity_id);target_project=coalesce(new.project_id,old.project_id);select title into target_title from public.document_pages where id=target_page;
    audit_action=case when new.resolved_at is null then 'comment_reopened' else 'comment_resolved' end;
  else return coalesce(new,old); end if;
  insert into public.document_audit_log(project_id,page_id,page_title,action,actor_id,actor_name,metadata)
  values(target_project,target_page,coalesce(target_title,'Page supprimée'),audit_action,auth.uid(),(select p.full_name from public.profiles p where p.id=auth.uid()),details);
  return coalesce(new,old);
end;
$$;
revoke all on function public.audit_document_change() from public,anon,authenticated;
create trigger document_pages_audit after insert or update or delete on public.document_pages for each row execute function public.audit_document_change();
create trigger document_page_permissions_audit after insert or update or delete on public.document_page_permissions for each row execute function public.audit_document_change();
create trigger document_reviews_audit after insert or update on public.document_reviews for each row execute function public.audit_document_change();
create trigger document_comments_audit after update on public.comments for each row execute function public.audit_document_change();

create or replace function public.refresh_document_alerts(p_project_id uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare inserted_count integer;
begin
  if not public.can_access_project(p_project_id) then raise exception 'Projet inaccessible.'; end if;
  insert into public.notifications(project_id,recipient_id,event_type,entity_type,entity_id,title,body,is_read)
  select d.project_id,d.owner_id,'document.stale','document_pages',d.id,'Document à actualiser',concat('La page « ',d.title,' » n’a pas été révisée depuis plus de 90 jours.'),false
  from public.document_pages d
  where d.project_id=p_project_id and d.owner_id is not null and d.status<>'Archivé'
    and coalesce(d.reviewed_at,d.updated_at,d.created_at)<now()-interval '90 days'
    and not exists(select 1 from public.notifications n where n.recipient_id=d.owner_id and n.entity_type='document_pages' and n.entity_id=d.id and n.event_type='document.stale' and n.created_at>now()-interval '30 days');
  get diagnostics inserted_count=row_count;return inserted_count;
end;
$$;
revoke all on function public.refresh_document_alerts(uuid) from public;
grant execute on function public.refresh_document_alerts(uuid) to authenticated;

create table if not exists public.document_user_state (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  is_favorite boolean not null default false,
  last_viewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(user_id,page_id)
);
create index if not exists document_user_state_recent_idx on public.document_user_state(user_id,last_viewed_at desc);
alter table public.document_user_state enable row level security;
create policy document_user_state_own_select on public.document_user_state for select to authenticated using(user_id=auth.uid() and public.can_access_project(project_id));
create policy document_user_state_own_insert on public.document_user_state for insert to authenticated with check(user_id=auth.uid() and public.can_access_project(project_id));
create policy document_user_state_own_update on public.document_user_state for update to authenticated using(user_id=auth.uid() and public.can_access_project(project_id)) with check(user_id=auth.uid() and public.can_access_project(project_id));
create policy document_user_state_own_delete on public.document_user_state for delete to authenticated using(user_id=auth.uid());
create trigger document_user_state_updated_at before update on public.document_user_state for each row execute function public.set_updated_at();

alter table public.comments add column if not exists anchor_text text;
alter table public.comments add column if not exists anchor_start integer;
alter table public.comments add column if not exists anchor_end integer;
alter table public.comments add column if not exists resolved_at timestamptz;
alter table public.comments add column if not exists resolved_by uuid references public.profiles(id) on delete set null;
alter table public.comments drop constraint if exists comments_document_anchor_check;
alter table public.comments add constraint comments_document_anchor_check check(
  (anchor_text is null and anchor_start is null and anchor_end is null)
  or (entity_type='document_pages' and char_length(anchor_text) between 1 and 500 and anchor_start>=0 and anchor_end>anchor_start)
);
create index if not exists comments_document_resolution_idx on public.comments(project_id,entity_id,resolved_at,created_at) where entity_type='document_pages';

create table if not exists public.document_edit_locks (
  page_id uuid primary key references public.document_pages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists document_edit_locks_expiry_idx on public.document_edit_locks(expires_at);
alter table public.document_edit_locks enable row level security;
create policy document_edit_locks_project_select on public.document_edit_locks for select to authenticated using(public.can_access_project(project_id));
create trigger document_edit_locks_updated_at before update on public.document_edit_locks for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.document_edit_locks for each row execute function public.enforce_subscription_write_access();

do $$ declare table_name text;begin
  foreach table_name in array array['document_versions','document_links','document_reviews','document_page_permissions','document_user_state','document_edit_locks'] loop
    execute format('drop trigger if exists %I on public.%I',table_name||'_validate_page_project',table_name);
    execute format('create trigger %I before insert or update of page_id,project_id on public.%I for each row execute function public.validate_document_child_project()',table_name||'_validate_page_project',table_name);
  end loop;
end $$;

create or replace function public.validate_document_polymorphic_project()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare page_project uuid;
begin
  if new.entity_type<>'document_pages' then return new; end if;
  select project_id into page_project from public.document_pages where id=new.entity_id;
  if page_project is null then raise exception 'La page documentaire reliée est introuvable.'; end if;
  if page_project<>new.project_id then raise exception 'La relation doit appartenir au même projet que la page documentaire.'; end if;
  if tg_table_name='notifications' and not public.can_user_read_document_page(new.entity_id,new.recipient_id) then
    raise exception 'Le destinataire de la notification ne peut pas consulter cette page.';
  end if;
  return new;
end;
$$;
create trigger comments_validate_document_project before insert or update of entity_type,entity_id,project_id on public.comments for each row execute function public.validate_document_polymorphic_project();
create trigger attachments_validate_document_project before insert or update of entity_type,entity_id,project_id on public.attachments for each row execute function public.validate_document_polymorphic_project();
create trigger notifications_validate_document_project before insert or update of entity_type,entity_id,project_id on public.notifications for each row execute function public.validate_document_polymorphic_project();

create or replace function public.cleanup_document_page_indirect_relations()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  delete from public.comments where entity_type='document_pages' and entity_id=old.id;
  delete from public.attachments where entity_type='document_pages' and entity_id=old.id;
  delete from public.notifications where entity_type='document_pages' and entity_id=old.id;
  return old;
end;
$$;
create trigger document_pages_cleanup_indirect_relations before delete on public.document_pages for each row execute function public.cleanup_document_page_indirect_relations();

create or replace function public.acquire_document_edit_lock(p_page_id uuid)
returns table(acquired boolean,editor_id uuid,editor_name text,lock_expires_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
declare target_project uuid;
begin
  select project_id into target_project from public.document_pages where id=p_page_id;
  if target_project is null or not public.can_write_project(target_project) then raise exception 'Modification de cette page non autorisée.'; end if;
  insert into public.document_edit_locks(page_id,project_id,user_id,expires_at)
  values(p_page_id,target_project,auth.uid(),now()+interval '2 minutes')
  on conflict(page_id) do update set user_id=auth.uid(),project_id=excluded.project_id,expires_at=excluded.expires_at
  where public.document_edit_locks.user_id=auth.uid() or public.document_edit_locks.expires_at<=now();
  return query
  select l.user_id=auth.uid(),l.user_id,coalesce(p.full_name,'Un membre'),l.expires_at
  from public.document_edit_locks l left join public.profiles p on p.id=l.user_id where l.page_id=p_page_id;
end;
$$;
revoke all on function public.acquire_document_edit_lock(uuid) from public;
grant execute on function public.acquire_document_edit_lock(uuid) to authenticated;

create or replace function public.release_document_edit_lock(p_page_id uuid)
returns void language sql security definer set search_path=public,pg_temp as $$
  delete from public.document_edit_locks where page_id=p_page_id and user_id=auth.uid()
$$;
revoke all on function public.release_document_edit_lock(uuid) from public;
grant execute on function public.release_document_edit_lock(uuid) to authenticated;

drop policy if exists document_pages_project_select on public.document_pages;
drop policy if exists document_pages_project_update on public.document_pages;
create policy document_pages_document_select on public.document_pages for select to authenticated using(public.can_read_document_page(id));
create policy document_pages_document_update on public.document_pages for update to authenticated using(public.can_edit_document_page(id)) with check(public.can_access_project(project_id));

drop policy if exists document_versions_project_select on public.document_versions;
create policy document_versions_document_select on public.document_versions for select to authenticated using(public.can_read_document_page(page_id));

drop policy if exists document_links_project_select on public.document_links;
drop policy if exists document_links_project_insert on public.document_links;
drop policy if exists document_links_project_delete on public.document_links;
create policy document_links_document_select on public.document_links for select to authenticated using(public.can_read_document_page(page_id));
create policy document_links_document_insert on public.document_links for insert to authenticated with check(public.can_edit_document_page(page_id));
create policy document_links_document_delete on public.document_links for delete to authenticated using(public.can_edit_document_page(page_id));

drop policy if exists document_reviews_project_select on public.document_reviews;
drop policy if exists document_reviews_project_insert on public.document_reviews;
drop policy if exists document_reviews_project_update on public.document_reviews;
drop policy if exists document_reviews_project_delete on public.document_reviews;
create policy document_reviews_document_select on public.document_reviews for select to authenticated using(public.can_read_document_page(page_id));
create policy document_reviews_document_insert on public.document_reviews for insert to authenticated with check(public.can_edit_document_page(page_id));
create policy document_reviews_document_update on public.document_reviews for update to authenticated
  using((reviewer_id=auth.uid() and public.can_validate_document_page(page_id)) or public.can_manage_document_page(page_id))
  with check((reviewer_id=auth.uid() and public.can_validate_document_page(page_id)) or public.can_manage_document_page(page_id));
create policy document_reviews_document_delete on public.document_reviews for delete to authenticated using(public.can_manage_document_page(page_id));

drop policy if exists document_user_state_own_select on public.document_user_state;
drop policy if exists document_user_state_own_insert on public.document_user_state;
drop policy if exists document_user_state_own_update on public.document_user_state;
create policy document_user_state_document_select on public.document_user_state for select to authenticated using(user_id=auth.uid() and public.can_read_document_page(page_id));
create policy document_user_state_document_insert on public.document_user_state for insert to authenticated with check(user_id=auth.uid() and public.can_read_document_page(page_id));
create policy document_user_state_document_update on public.document_user_state for update to authenticated using(user_id=auth.uid() and public.can_read_document_page(page_id)) with check(user_id=auth.uid() and public.can_read_document_page(page_id));

drop policy if exists document_edit_locks_project_select on public.document_edit_locks;
create policy document_edit_locks_document_select on public.document_edit_locks for select to authenticated using(public.can_read_document_page(page_id));

drop policy if exists comments_member_select on public.comments;
drop policy if exists comments_member_insert on public.comments;
drop policy if exists comments_member_update on public.comments;
drop policy if exists comments_manager_delete on public.comments;
create policy comments_document_aware_select on public.comments for select using(public.can_access_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)));
create policy comments_document_aware_insert on public.comments for insert with check(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)));
create policy comments_document_aware_update on public.comments for update using(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id))) with check(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)));
create policy comments_document_aware_delete on public.comments for delete using(public.can_manage_project(project_id));

alter table public.attachments drop constraint if exists attachments_entity_type_check;
alter table public.attachments add constraint attachments_entity_type_check check(entity_type in ('tasks','backlog_items','document_pages'));
drop policy if exists attachments_member_select on public.attachments;
drop policy if exists attachments_member_insert on public.attachments;
drop policy if exists attachments_member_update on public.attachments;
drop policy if exists attachments_manager_delete on public.attachments;
create policy attachments_document_aware_select on public.attachments for select using(public.can_access_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)));
create policy attachments_document_aware_insert on public.attachments for insert with check(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_edit_document_page(entity_id)));
create policy attachments_document_aware_update on public.attachments for update using(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_edit_document_page(entity_id))) with check(public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_edit_document_page(entity_id)));
create policy attachments_document_aware_delete on public.attachments for delete using(public.can_manage_project(project_id) or (entity_type='document_pages' and public.can_manage_document_page(entity_id)));

drop policy if exists notifications_recipient_select on public.notifications;
drop policy if exists notifications_project_insert on public.notifications;
drop policy if exists notifications_recipient_update on public.notifications;
drop policy if exists notifications_recipient_delete on public.notifications;
create policy notifications_document_aware_select on public.notifications for select to authenticated using(
  recipient_id=auth.uid() and public.can_access_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id))
);
create policy notifications_document_aware_insert on public.notifications for insert to authenticated with check(
  public.can_write_project(project_id) and (entity_type<>'document_pages' or public.can_read_document_page(entity_id))
);
create policy notifications_document_aware_update on public.notifications for update to authenticated
  using(recipient_id=auth.uid() and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)))
  with check(recipient_id=auth.uid() and (entity_type<>'document_pages' or public.can_read_document_page(entity_id)));
create policy notifications_document_aware_delete on public.notifications for delete to authenticated using(
  recipient_id=auth.uid() and (entity_type<>'document_pages' or public.can_read_document_page(entity_id))
);

create or replace function public.can_read_workspace_file(target_name text,target_project uuid)
returns boolean language sql stable security definer set search_path=public,storage,pg_temp as $$
  select public.can_access_project(target_project) and (
    target_name not like '%/visuals/document_pages/%'
    or exists(
      select 1 from public.attachments a
      where a.stored_path=target_name and a.entity_type='document_pages' and public.can_read_document_page(a.entity_id)
    )
  )
$$;
revoke all on function public.can_read_workspace_file(text,uuid) from public;
grant execute on function public.can_read_workspace_file(text,uuid) to authenticated;
drop policy if exists workspace_files_select on storage.objects;
create policy workspace_files_select on storage.objects for select to authenticated using(
  bucket_id='workspace-files' and public.can_read_workspace_file(name,((storage.foldername(name))[2])::uuid)
);

create or replace function public.document_search(p_query text,p_limit integer default 20)
returns table(entity_type text,entity_id uuid,project_id uuid,project_name text,title text,subtitle text,updated_at timestamptz)
language sql stable set search_path=public as $$
  with term as (select '%'||replace(replace(trim(p_query),'%','\%'),'_','\_')||'%' pattern)
  select 'document'::text,d.id,d.project_id,p.name,d.title,concat_ws(' · ','Documentation',d.status),d.updated_at
  from public.document_pages d join public.projects p on p.id=d.project_id,term
  where char_length(trim(p_query))>=2 and public.can_access_project(d.project_id) and d.status<>'Archivé'
    and public.can_read_document_page(d.id)
    and (d.title ilike term.pattern escape '\' or d.content ilike term.pattern escape '\')
  order by d.updated_at desc limit least(greatest(coalesce(p_limit,20),1),50)
$$;
grant execute on function public.document_search(text,integer) to authenticated;

create or replace function public.document_library(p_limit integer default 500)
returns table(id uuid,project_id uuid,project_name text,parent_id uuid,title text,excerpt text,status text,template_key text,updated_at timestamptz,is_favorite boolean,last_viewed_at timestamptz)
language sql stable set search_path=public as $$
  select d.id,d.project_id,p.name,d.parent_id,d.title,left(regexp_replace(d.content,'[[:space:]]+',' ','g'),220),d.status,d.template_key,d.updated_at,coalesce(s.is_favorite,false),s.last_viewed_at
  from public.document_pages d
  join public.projects p on p.id=d.project_id
  left join public.document_user_state s on s.page_id=d.id and s.user_id=auth.uid()
  where public.can_read_document_page(d.id)
  order by d.updated_at desc
  limit least(greatest(coalesce(p_limit,500),1),1000)
$$;
grant execute on function public.document_library(integer) to authenticated;

create or replace function public.touch_document_page(p_page_id uuid,p_favorite boolean default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare target_project uuid;
begin
  select project_id into target_project from public.document_pages where id=p_page_id;
  if target_project is null or not public.can_access_project(target_project) then raise exception 'Page documentaire inaccessible.'; end if;
  insert into public.document_user_state(user_id,page_id,project_id,is_favorite,last_viewed_at)
  values(auth.uid(),p_page_id,target_project,coalesce(p_favorite,false),now())
  on conflict(user_id,page_id) do update set
    is_favorite=coalesce(p_favorite,public.document_user_state.is_favorite),
    last_viewed_at=now();
end;
$$;
revoke all on function public.touch_document_page(uuid,boolean) from public;
grant execute on function public.touch_document_page(uuid,boolean) to authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array['document_pages','document_versions','document_links','document_reviews','document_templates','document_page_permissions','document_edit_locks','document_audit_log'] loop
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=table_name) then
      execute format('alter publication supabase_realtime add table public.%I',table_name);
    end if;
    execute format('alter table public.%I replica identity full',table_name);
  end loop;
end $$;
