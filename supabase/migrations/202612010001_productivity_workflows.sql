-- Kavelyo 0.21.0: structured subtasks, recurring work and reusable workspace templates.

alter table public.tasks add column if not exists parent_task_id uuid references public.tasks(id) on delete set null;
alter table public.tasks add column if not exists recurrence_rule text not null default 'none';
alter table public.tasks add column if not exists recurrence_interval integer not null default 1;
alter table public.tasks add column if not exists recurrence_end_date date;
alter table public.tasks add column if not exists reminder_days integer not null default 0;
alter table public.tasks add column if not exists recurrence_source_id uuid;

alter table public.tasks drop constraint if exists tasks_recurrence_rule_check;
alter table public.tasks add constraint tasks_recurrence_rule_check
  check(recurrence_rule in ('none','daily','weekly','monthly'));
alter table public.tasks drop constraint if exists tasks_recurrence_interval_check;
alter table public.tasks add constraint tasks_recurrence_interval_check check(recurrence_interval between 1 and 365);
alter table public.tasks drop constraint if exists tasks_reminder_days_check;
alter table public.tasks add constraint tasks_reminder_days_check check(reminder_days between 0 and 365);
alter table public.tasks drop constraint if exists tasks_parent_not_self_check;
alter table public.tasks add constraint tasks_parent_not_self_check check(parent_task_id is null or parent_task_id<>id);

create index if not exists tasks_parent_task_idx on public.tasks(project_id,parent_task_id);
create index if not exists tasks_recurrence_due_idx on public.tasks(project_id,recurrence_rule,due_date);
create unique index if not exists tasks_recurrence_instance_unique
  on public.tasks(recurrence_source_id,due_date) where recurrence_source_id is not null and due_date is not null;

create or replace function public.validate_task_hierarchy()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare cursor_id uuid;
begin
  if new.parent_task_id is null then return new; end if;
  if not exists(select 1 from public.tasks where id=new.parent_task_id and project_id=new.project_id) then
    raise exception 'La sous-tâche et son activité parente doivent appartenir au même projet.' using errcode='P0001';
  end if;
  cursor_id:=new.parent_task_id;
  while cursor_id is not null loop
    if cursor_id=new.id then
      raise exception 'Cette hiérarchie créerait une boucle.' using errcode='P0001';
    end if;
    select parent_task_id into cursor_id from public.tasks where id=cursor_id;
  end loop;
  return new;
end;
$$;

drop trigger if exists tasks_validate_hierarchy on public.tasks;
create trigger tasks_validate_hierarchy before insert or update of parent_task_id,project_id on public.tasks
for each row execute function public.validate_task_hierarchy();

create or replace function public.refresh_parent_task_rollup(parent_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare child_count integer; average_progress integer; all_done boolean; any_blocked boolean; any_started boolean;
begin
  if parent_id is null then return; end if;
  select count(*),coalesce(round(avg(progress)),0)::integer,
    coalesce(bool_and(status='Terminé'),false),coalesce(bool_or(status='Bloqué'),false),
    coalesce(bool_or(status in ('En cours','Terminé')),false)
  into child_count,average_progress,all_done,any_blocked,any_started
  from public.tasks where parent_task_id=parent_id;
  if child_count>0 then
    update public.tasks set progress=average_progress,
      status=case when all_done then 'Terminé' when any_blocked then 'Bloqué' when any_started then 'En cours' else 'À faire' end
    where id=parent_id and (progress<>average_progress or status<>case when all_done then 'Terminé' when any_blocked then 'Bloqué' when any_started then 'En cours' else 'À faire' end);
  end if;
end;
$$;

create or replace function public.rollup_task_parent()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='DELETE' then perform public.refresh_parent_task_rollup(old.parent_task_id); return old; end if;
  if tg_op='UPDATE' and old.parent_task_id is distinct from new.parent_task_id then perform public.refresh_parent_task_rollup(old.parent_task_id); end if;
  perform public.refresh_parent_task_rollup(new.parent_task_id);
  return new;
end;
$$;

drop trigger if exists tasks_rollup_parent on public.tasks;
create trigger tasks_rollup_parent after insert or update of progress,status,parent_task_id or delete on public.tasks
for each row execute function public.rollup_task_parent();

create or replace function public.create_next_recurring_task()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare base_date date; next_date date; next_start date; duration_days integer; source_id uuid;
begin
  if old.status='Terminé' or new.status<>'Terminé' or new.recurrence_rule='none' then return new; end if;
  base_date:=coalesce(new.due_date,new.start_date,current_date);
  next_date:=case new.recurrence_rule
    when 'daily' then base_date+new.recurrence_interval
    when 'weekly' then base_date+(7*new.recurrence_interval)
    when 'monthly' then (base_date+(new.recurrence_interval||' months')::interval)::date
    else null end;
  if next_date is null or (new.recurrence_end_date is not null and next_date>new.recurrence_end_date) then return new; end if;
  duration_days:=greatest(coalesce(new.due_date-new.start_date,0),0);
  next_start:=case when new.start_date is null then null else next_date-duration_days end;
  source_id:=coalesce(new.recurrence_source_id,new.id);
  insert into public.tasks(project_id,title,status,priority,assignee,assignee_id,start_date,due_date,progress,notes,color,wbs_code,
    is_milestone,work_hours,parent_task_id,recurrence_rule,recurrence_interval,recurrence_end_date,reminder_days,recurrence_source_id)
  values(new.project_id,new.title,'À faire',new.priority,new.assignee,new.assignee_id,next_start,next_date,0,new.notes,new.color,new.wbs_code,
    new.is_milestone,new.work_hours,new.parent_task_id,new.recurrence_rule,new.recurrence_interval,new.recurrence_end_date,new.reminder_days,source_id)
  on conflict(recurrence_source_id,due_date) where recurrence_source_id is not null and due_date is not null do nothing;
  return new;
end;
$$;

drop trigger if exists tasks_create_next_recurrence on public.tasks;
create trigger tasks_create_next_recurrence after update of status on public.tasks
for each row execute function public.create_next_recurring_task();

create table if not exists public.task_reminder_log(
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade, reminder_date date not null default current_date,
  created_at timestamptz not null default now(), unique(task_id,recipient_id,reminder_date)
);
alter table public.task_reminder_log enable row level security;
create policy task_reminder_log_recipient_read on public.task_reminder_log for select using(recipient_id=auth.uid());
grant select on public.task_reminder_log to authenticated;
grant all on public.task_reminder_log to service_role;

create or replace function public.queue_task_due_reminders()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare row record; recipient uuid; notification_id uuid; queued integer:=0;
begin
  for row in select t.*,p.created_by from public.tasks t join public.projects p on p.id=t.project_id
    where t.status<>'Terminé' and t.due_date is not null and t.reminder_days>0
      and t.due_date-current_date=t.reminder_days
  loop
    recipient:=coalesce(row.assignee_id,row.created_by);
    if recipient is null then continue; end if;
    insert into public.task_reminder_log(task_id,recipient_id,reminder_date) values(row.id,recipient,current_date)
    on conflict do nothing;
    if not found then continue; end if;
    insert into public.notifications(project_id,recipient_id,event_type,entity_type,entity_id,title,body,is_read)
    values(row.project_id,recipient,'task.due_reminder','tasks',row.id,'Échéance à venir · '||row.title,
      'Cette activité arrive à échéance le '||to_char(row.due_date,'DD/MM/YYYY')||'.',false)
    returning id into notification_id;
    insert into public.email_deliveries(recipient_id,project_id,notification_id,email_type,dedupe_key,subject,template_data)
    select recipient,row.project_id,notification_id,'notification','task-reminder:'||row.id::text||':'||current_date::text,
      'Kavelyo · Échéance à venir · '||row.title,
      jsonb_build_object('title','Échéance à venir · '||row.title,'body','Cette activité arrive à échéance le '||to_char(row.due_date,'DD/MM/YYYY')||'.','event_type','task.due_reminder')
    from public.profiles profile where profile.id=recipient and profile.notify_email
    on conflict(dedupe_key) do nothing;
    queued:=queued+1;
  end loop;
  return queued;
end;
$$;

do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='kavelyo-task-due-reminders';
    perform cron.schedule('kavelyo-task-due-reminders','0 7 * * *','select public.queue_task_due_reminders()');
  end if;
end $$;

create table if not exists public.project_templates(
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null, description text, methodology text not null default 'Hybride', snapshot jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists project_templates_workspace_idx on public.project_templates(workspace_id,created_at desc);
alter table public.project_templates enable row level security;
create policy project_templates_member_read on public.project_templates for select using(public.is_workspace_member(workspace_id));
create policy project_templates_manager_insert on public.project_templates for insert with check(public.can_manage_workspace(workspace_id));
create policy project_templates_manager_update on public.project_templates for update using(public.can_manage_workspace(workspace_id)) with check(public.can_manage_workspace(workspace_id));
create policy project_templates_manager_delete on public.project_templates for delete using(public.can_manage_workspace(workspace_id));
grant select,insert,update,delete on public.project_templates to authenticated;
grant all on public.project_templates to service_role;

drop trigger if exists project_templates_updated_at on public.project_templates;
create trigger project_templates_updated_at before update on public.project_templates
for each row execute function public.set_updated_at();
