-- Route critical-path changes through the existing status/planning preference.
create or replace function public.queue_notification_email()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  recipient public.profiles%rowtype;
  allowed boolean := false;
begin
  select * into recipient from public.profiles where id=new.recipient_id;
  if recipient.id is null or not recipient.notify_email then return new; end if;
  allowed := case
    when new.event_type='assignment.changed' then recipient.notify_assignments
    when new.event_type in ('status.changed','task.completed','schedule.critical_path_changed') then recipient.notify_status_changes
    when new.event_type in ('comment.created','mention.created') then recipient.notify_comments
    else false
  end;
  if not allowed then return new; end if;
  insert into public.email_deliveries(recipient_id,project_id,notification_id,email_type,dedupe_key,subject,template_data)
  values(new.recipient_id,new.project_id,new.id,'notification','notification:'||new.id::text,'Kavelyo · '||new.title,
    jsonb_build_object('title',new.title,'body',coalesce(new.body,''),'event_type',new.event_type))
  on conflict(dedupe_key) do nothing;
  return new;
end;
$$;

create or replace function public.queue_notification_whatsapp()
returns trigger language plpgsql security definer set search_path=public as $$
declare recipient public.profiles%rowtype; allowed boolean := false;
begin
  select * into recipient from public.profiles where id=new.recipient_id;
  if recipient.id is null or not recipient.notify_whatsapp or recipient.whatsapp_opt_in_at is null or recipient.phone is null then return new; end if;
  allowed := case
    when new.event_type='assignment.changed' then recipient.notify_assignments
    when new.event_type in ('status.changed','task.completed','schedule.critical_path_changed') then recipient.notify_status_changes
    when new.event_type in ('comment.created','mention.created') then recipient.notify_comments
    else false
  end;
  if not allowed then return new; end if;
  insert into public.whatsapp_deliveries(recipient_id,project_id,notification_id,message_type,dedupe_key,template_name,template_data)
  values(new.recipient_id,new.project_id,new.id,'notification','whatsapp:notification:'||new.id::text,'jalonis_project_alert',jsonb_build_object('title',new.title,'body',coalesce(new.body,'')))
  on conflict(dedupe_key) do nothing;
  return new;
end;
$$;
