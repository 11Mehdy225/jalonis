-- Kavelyo productivity suite: no-code automations, global search,
-- per-user dashboard preferences and scheduled reports.

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check(char_length(name) between 2 and 120),
  trigger_event text not null check(trigger_event in ('task_created','task_status_changed')),
  conditions jsonb not null default '{}'::jsonb,
  action_type text not null check(action_type in ('create_notification','create_action','set_priority')),
  action_config jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  run_count integer not null default 0,
  last_run_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_rules_project_enabled_idx on public.automation_rules(project_id,enabled,trigger_event);
alter table public.automation_rules enable row level security;
create policy automation_rules_project_select on public.automation_rules for select to authenticated using(public.can_access_project(project_id));
create policy automation_rules_manager_insert on public.automation_rules for insert to authenticated with check(public.can_manage_project(project_id));
create policy automation_rules_manager_update on public.automation_rules for update to authenticated using(public.can_manage_project(project_id)) with check(public.can_manage_project(project_id));
create policy automation_rules_manager_delete on public.automation_rules for delete to authenticated using(public.can_manage_project(project_id));
create trigger automation_rules_updated_at before update on public.automation_rules for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.automation_rules for each row execute function public.enforce_subscription_write_access();

create table if not exists public.dashboard_layouts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  hidden_widgets jsonb not null default '[]'::jsonb,
  compact boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id,user_id)
);
alter table public.dashboard_layouts enable row level security;
create policy dashboard_layouts_self_select on public.dashboard_layouts for select to authenticated using(user_id=auth.uid() and public.can_access_project(project_id));
create policy dashboard_layouts_self_insert on public.dashboard_layouts for insert to authenticated with check(user_id=auth.uid() and public.can_access_project(project_id));
create policy dashboard_layouts_self_update on public.dashboard_layouts for update to authenticated using(user_id=auth.uid() and public.can_access_project(project_id)) with check(user_id=auth.uid() and public.can_access_project(project_id));
create policy dashboard_layouts_self_delete on public.dashboard_layouts for delete to authenticated using(user_id=auth.uid());
create trigger dashboard_layouts_updated_at before update on public.dashboard_layouts for each row execute function public.set_updated_at();

create table if not exists public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check(char_length(name) between 2 and 120),
  frequency text not null check(frequency in ('daily','weekly','monthly')),
  format text not null default 'email' check(format in ('email')),
  delivery_hour integer not null default 7 check(delivery_hour between 0 and 23),
  sections jsonb not null default '["summary","planning","governance","budget"]'::jsonb,
  recipient_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  enabled boolean not null default true,
  next_run_at timestamptz not null default (date_trunc('day',now())+interval '1 day 7 hours'),
  last_run_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists report_schedules_due_idx on public.report_schedules(enabled,next_run_at);
alter table public.report_schedules enable row level security;
create policy report_schedules_project_select on public.report_schedules for select to authenticated using(public.can_access_project(project_id));
create policy report_schedules_manager_insert on public.report_schedules for insert to authenticated with check(public.can_manage_project(project_id));
create policy report_schedules_manager_update on public.report_schedules for update to authenticated using(public.can_manage_project(project_id)) with check(public.can_manage_project(project_id));
create policy report_schedules_manager_delete on public.report_schedules for delete to authenticated using(public.can_manage_project(project_id));
create trigger report_schedules_updated_at before update on public.report_schedules for each row execute function public.set_updated_at();
create trigger subscription_write_access before insert or update or delete on public.report_schedules for each row execute function public.enforce_subscription_write_access();

create or replace function public.workspace_search(p_query text,p_limit integer default 40)
returns table(entity_type text,entity_id uuid,project_id uuid,project_name text,title text,subtitle text,updated_at timestamptz)
language sql stable set search_path=public as $$
  with term as (select '%'||replace(replace(trim(p_query),'%','\%'),'_','\_')||'%' pattern), results as (
    select 'project'::text,p.id,p.id,p.name,p.name,coalesce(p.code,'Projet')::text,p.updated_at from public.projects p,term where char_length(trim(p_query))>=2 and public.can_access_project(p.id) and (p.name ilike term.pattern escape '\' or coalesce(p.code,'') ilike term.pattern escape '\' or coalesce(p.description,'') ilike term.pattern escape '\')
    union all select 'task',t.id,t.project_id,p.name,t.title,concat_ws(' · ',t.wbs_code,t.status,t.assignee),t.updated_at from public.tasks t join public.projects p on p.id=t.project_id,term where public.can_access_project(t.project_id) and (t.title ilike term.pattern escape '\' or coalesce(t.notes,'') ilike term.pattern escape '\' or coalesce(t.wbs_code,'') ilike term.pattern escape '\')
    union all select 'backlog',b.id,b.project_id,p.name,b.title,concat_ws(' · ',b.item_type,b.status,b.epic),b.updated_at from public.backlog_items b join public.projects p on p.id=b.project_id,term where public.can_access_project(b.project_id) and (b.title ilike term.pattern escape '\' or coalesce(b.description,'') ilike term.pattern escape '\')
    union all select 'risk',r.id,r.project_id,p.name,r.title,concat_ws(' · ',r.category,r.status,r.owner),r.updated_at from public.risks r join public.projects p on p.id=r.project_id,term where public.can_access_project(r.project_id) and (r.title ilike term.pattern escape '\' or coalesce(r.response,'') ilike term.pattern escape '\')
    union all select 'action',a.id,a.project_id,p.name,a.title,concat_ws(' · ',a.status,a.owner,a.priority),a.updated_at from public.action_items a join public.projects p on p.id=a.project_id,term where public.can_access_project(a.project_id) and (a.title ilike term.pattern escape '\' or coalesce(a.description,'') ilike term.pattern escape '\')
    union all select 'decision',d.id,d.project_id,p.name,d.title,concat_ws(' · ',d.status,d.owner),d.updated_at from public.decisions d join public.projects p on p.id=d.project_id,term where public.can_access_project(d.project_id) and (d.title ilike term.pattern escape '\' or coalesce(d.context,'') ilike term.pattern escape '\' or coalesce(d.decision,'') ilike term.pattern escape '\')
    union all select 'meeting',m.id,m.project_id,p.name,m.title,concat_ws(' · ',m.participants,m.meeting_date::date::text),m.updated_at from public.meetings m join public.projects p on p.id=m.project_id,term where public.can_access_project(m.project_id) and (m.title ilike term.pattern escape '\' or coalesce(m.agenda,'') ilike term.pattern escape '\')
    union all select 'supplier',s.id,s.project_id,p.name,s.name,concat_ws(' · ',s.category,s.status,s.contact_name),s.updated_at from public.suppliers s join public.projects p on p.id=s.project_id,term where public.can_access_project(s.project_id) and (s.name ilike term.pattern escape '\' or coalesce(s.contact_name,'') ilike term.pattern escape '\')
  ) select * from results order by updated_at desc limit least(greatest(coalesce(p_limit,40),1),100)
$$;

create or replace function public.run_task_automation_rules()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare rule record; matches boolean; recipient uuid; action_title text;
begin
  for rule in
    select * from public.automation_rules r
    where r.project_id=new.project_id and r.enabled and (
      (tg_op='INSERT' and r.trigger_event='task_created') or
      (tg_op='UPDATE' and r.trigger_event='task_status_changed' and old.status is distinct from new.status)
    )
  loop
    matches:=true;
    if rule.conditions ? 'status' then matches:=matches and new.status=rule.conditions->>'status'; end if;
    if rule.conditions ? 'priority' then matches:=matches and new.priority=rule.conditions->>'priority'; end if;
    if not matches then continue; end if;
    action_title:=coalesce(nullif(rule.action_config->>'title',''),new.title);
    if rule.action_type='set_priority' and rule.action_config->>'priority' in ('Basse','Moyenne','Haute','Critique') then
      update public.tasks set priority=rule.action_config->>'priority' where id=new.id and priority is distinct from rule.action_config->>'priority';
    elsif rule.action_type='create_action' then
      insert into public.action_items(project_id,title,description,source_type,source_label,owner,due_date,priority,linked_task_id)
      values(new.project_id,action_title,coalesce(rule.action_config->>'description','Action créée automatiquement'),'Automatisation',rule.name,coalesce(rule.action_config->>'owner',new.assignee),new.due_date,case when rule.action_config->>'priority'='Basse' then 'Faible' else coalesce(rule.action_config->>'priority','Moyenne') end,new.id);
    elsif rule.action_type='create_notification' then
      recipient:=case when rule.action_config->>'recipient'='creator' then rule.created_by else coalesce(new.assignee_id,rule.created_by) end;
      insert into public.notifications(project_id,recipient_id,event_type,entity_type,entity_id,title,body)
      values(new.project_id,recipient,'automation','tasks',new.id,coalesce(rule.action_config->>'title','Automatisation · '||rule.name),coalesce(rule.action_config->>'body',new.title));
    end if;
    update public.automation_rules set run_count=run_count+1,last_run_at=now() where id=rule.id;
  end loop;
  return new;
end;
$$;
drop trigger if exists tasks_run_automation_rules_insert on public.tasks;
create trigger tasks_run_automation_rules_insert after insert on public.tasks for each row execute function public.run_task_automation_rules();
drop trigger if exists tasks_run_automation_rules_status on public.tasks;
create trigger tasks_run_automation_rules_status after update of status on public.tasks for each row execute function public.run_task_automation_rules();

create or replace function public.queue_due_scheduled_reports()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare schedule record; queued integer:=0; project_name text; project_currency text; project_budget numeric; dedupe text; next_run timestamptz; progress integer; done_count integer; task_count integer; critical_count integer; overdue_actions integer; actual_cost numeric; report_body text;
begin
  for schedule in select * from public.report_schedules where enabled and next_run_at<=now() order by next_run_at for update skip locked loop
    select name,coalesce(currency,'XOF'),coalesce(budget,0) into project_name,project_currency,project_budget from public.projects where id=schedule.project_id;
    select coalesce(round(avg(progress)),0)::integer,count(*) filter(where status='Terminé'),count(*) into progress,done_count,task_count from public.tasks where project_id=schedule.project_id;
    select count(*) into critical_count from public.risks where project_id=schedule.project_id and status<>'Fermé' and probability*impact>=15;
    select count(*) into overdue_actions from public.action_items where project_id=schedule.project_id and status not in ('Terminée','Annulée') and due_date<current_date;
    select coalesce(sum(actual_amount),0) into actual_cost from public.cost_entries where project_id=schedule.project_id;
    report_body:=format('Avancement : %s%% (%s/%s tâches terminées). Budget consommé : %s %s sur %s %s. Risques critiques : %s. Actions en retard : %s.',progress,done_count,task_count,actual_cost,project_currency,project_budget,project_currency,critical_count,overdue_actions);
    dedupe:='scheduled-report:'||schedule.id::text||':'||schedule.next_run_at::date::text;
    insert into public.notifications(project_id,recipient_id,event_type,entity_type,entity_id,title,body)
    values(schedule.project_id,schedule.recipient_id,'scheduled_report','report_schedules',schedule.id,'Rapport disponible · '||project_name,report_body)
    on conflict do nothing;
    insert into public.email_deliveries(recipient_id,project_id,email_type,dedupe_key,subject,template_data)
    values(schedule.recipient_id,schedule.project_id,'notification',dedupe,'Kavelyo · Rapport programmé · '||project_name,jsonb_build_object('title',schedule.name||' · '||project_name,'body',report_body,'action_url','https://kavelyo.ronnagroup.net/','action_label','Ouvrir le rapport détaillé'))
    on conflict(dedupe_key) do nothing;
    next_run:=case schedule.frequency when 'daily' then schedule.next_run_at+interval '1 day' when 'weekly' then schedule.next_run_at+interval '7 days' else schedule.next_run_at+interval '1 month' end;
    update public.report_schedules set last_run_at=now(),next_run_at=next_run where id=schedule.id;
    queued:=queued+1;
  end loop;
  return queued;
end;
$$;

grant select,insert,update,delete on public.automation_rules,public.dashboard_layouts,public.report_schedules to authenticated;
grant execute on function public.workspace_search(text,integer) to authenticated;
revoke all on function public.run_task_automation_rules() from public,anon,authenticated;
revoke all on function public.queue_due_scheduled_reports() from public,anon,authenticated;
grant execute on function public.queue_due_scheduled_reports() to service_role;

alter publication supabase_realtime add table public.automation_rules;
alter publication supabase_realtime add table public.report_schedules;
