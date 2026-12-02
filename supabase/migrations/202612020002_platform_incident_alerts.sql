-- Private operational alerts for platform administrators, separate from customer project notifications.
create table if not exists public.platform_alerts (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.platform_incidents(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  alert_kind text not null,
  event_type text not null default 'platform.incident',
  title text not null,
  body text,
  target text not null default 'admin-incidents',
  is_read boolean not null default false,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_alerts_recipient_idx on public.platform_alerts(recipient_id,is_read,created_at desc);
create index if not exists platform_alerts_incident_idx on public.platform_alerts(incident_id,created_at desc);
alter table public.platform_alerts enable row level security;

create policy platform_alerts_recipient_read on public.platform_alerts for select
  using(recipient_id=auth.uid() and public.is_platform_admin());
create policy platform_alerts_recipient_update on public.platform_alerts for update
  using(recipient_id=auth.uid() and public.is_platform_admin())
  with check(recipient_id=auth.uid() and public.is_platform_admin());

drop trigger if exists platform_alerts_updated_at on public.platform_alerts;
create trigger platform_alerts_updated_at before update on public.platform_alerts
  for each row execute function public.set_updated_at();

alter publication supabase_realtime add table public.platform_alerts;

create or replace function public.queue_platform_incident_alert(
  p_incident_id uuid,
  p_alert_kind text,
  p_occurrence integer default 1
) returns integer
language plpgsql security definer set search_path=public as $$
declare
  incident public.platform_incidents%rowtype;
  admin_row record;
  alert_id uuid;
  alert_title text;
  alert_body text;
  alert_key text;
  created_count integer := 0;
begin
  select * into incident from public.platform_incidents where id=p_incident_id;
  if incident.id is null or p_alert_kind not in ('opened','reopened','repeated','escalated','resolved') then return 0; end if;

  alert_title := case p_alert_kind
    when 'resolved' then 'Incident Kavelyo résolu et vérifié'
    when 'reopened' then 'Incident Kavelyo rouvert'
    when 'repeated' then 'Incident Kavelyo répété'
    when 'escalated' then 'Incident Kavelyo devenu critique'
    else 'Nouvel incident Kavelyo'
  end;
  alert_body := left(coalesce(incident.title,'Incident technique')||' · '||greatest(1,p_occurrence)::text||' occurrence(s) · niveau '||incident.severity,500);

  for admin_row in select user_id from public.platform_admins where active=true loop
    alert_key := incident.id::text||':'||p_alert_kind||':'||greatest(1,p_occurrence)::text||':'||admin_row.user_id::text;
    alert_id := null;
    insert into public.platform_alerts(incident_id,recipient_id,alert_kind,title,body,dedupe_key)
    values(incident.id,admin_row.user_id,p_alert_kind,alert_title,alert_body,alert_key)
    on conflict(dedupe_key) do nothing returning id into alert_id;
    if alert_id is not null then
      created_count := created_count+1;
      insert into public.email_deliveries(recipient_id,email_type,dedupe_key,subject,template_data)
      values(admin_row.user_id,'notification','platform-alert:'||alert_key,alert_title,
        jsonb_build_object('title',alert_title,'body',alert_body,'event_type','platform.incident','action_url','https://kavelyo.ronnagroup.net/?open=admin-incidents#admin-incidents','action_label','Ouvrir le diagnostic'))
      on conflict(dedupe_key) do nothing;
    end if;
  end loop;
  return created_count;
end;
$$;

revoke all on public.platform_alerts from anon,authenticated;
grant select on public.platform_alerts to authenticated;
grant update(is_read) on public.platform_alerts to authenticated;
revoke all on function public.queue_platform_incident_alert(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.queue_platform_incident_alert(uuid,text,integer) to service_role;
