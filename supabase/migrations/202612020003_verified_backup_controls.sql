-- Auditable restore evidence and automatic backup-health incident evaluation.
alter table public.backup_verifications
  add column if not exists environment text,
  add column if not exists backup_reference text,
  add column if not exists evidence_checksum text,
  add column if not exists restored_records integer,
  add column if not exists duration_ms integer;

alter table public.backup_verifications alter column next_due_at set default (now()+interval '7 days');
create index if not exists backup_verifications_scope_due_idx on public.backup_verifications(scope,next_due_at desc,checked_at desc);

create or replace function public.evaluate_backup_health()
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  scope_name text;
  latest public.backup_verifications%rowtype;
  unhealthy text[] := array[]::text[];
  failed boolean := false;
  incident public.platform_incidents%rowtype;
  saved_id uuid;
  next_occurrence integer;
begin
  foreach scope_name in array array['database','storage','project_export'] loop
    select * into latest from public.backup_verifications where scope=scope_name order by checked_at desc limit 1;
    if latest.id is null or latest.status<>'passed' or not latest.restore_tested or latest.next_due_at<=now()
      or coalesce(trim(latest.environment),'')='' or coalesce(trim(latest.backup_reference),'')=''
      or coalesce(latest.restored_records,0)<1 or coalesce(latest.duration_ms,0)<1 then
      unhealthy:=array_append(unhealthy,scope_name);
      if latest.status='failed' then failed:=true; end if;
    end if;
  end loop;

  select * into incident from public.platform_incidents where fingerprint='backup-health:global';
  if cardinality(unhealthy)>0 then
    if incident.id is null then
      insert into public.platform_incidents(fingerprint,title,source,severity,status,metadata)
      values('backup-health:global','Contrôles de restauration requis','backup',case when failed then 'critical' else 'error' end,'open',jsonb_build_object('unhealthy_scopes',unhealthy,'evaluated_at',now()))
      returning id into saved_id;
      perform public.queue_platform_incident_alert(saved_id,'opened',1);
    elsif incident.status='resolved' then
      next_occurrence:=incident.occurrence_count+1;
      update public.platform_incidents set status='open',severity=case when failed then 'critical' else 'error' end,
        occurrence_count=next_occurrence,last_seen_at=now(),resolved_at=null,resolved_by=null,
        metadata=jsonb_build_object('unhealthy_scopes',unhealthy,'evaluated_at',now()) where id=incident.id returning id into saved_id;
      perform public.queue_platform_incident_alert(saved_id,'reopened',next_occurrence);
    else
      update public.platform_incidents set severity=case when failed then 'critical' else 'error' end,last_seen_at=now(),
        metadata=jsonb_build_object('unhealthy_scopes',unhealthy,'evaluated_at',now()) where id=incident.id;
    end if;
  elsif incident.id is not null and incident.status<>'resolved' then
    update public.platform_incidents set status='resolved',severity='info',resolution='Les trois restaurations de contrôle disposent de preuves valides.',
      root_cause='Contrôles de restauration absents, incomplets ou arrivés à échéance.',
      corrective_action='Restauration de contrôle validée pour la base, les fichiers et un export de projet.',
      fix_reference='backup-verification:'||current_date::text,
      verification_notes='Preuves structurées présentes et prochaines échéances valides.',resolved_at=now(),
      metadata=jsonb_build_object('unhealthy_scopes','[]'::jsonb,'evaluated_at',now()) where id=incident.id returning id into saved_id;
    perform public.queue_platform_incident_alert(saved_id,'resolved',incident.occurrence_count);
  end if;
  return jsonb_build_object('healthy',cardinality(unhealthy)=0,'unhealthy_scopes',unhealthy,'evaluated_at',now());
end;
$$;

revoke all on function public.evaluate_backup_health() from public,anon,authenticated;
grant execute on function public.evaluate_backup_health() to service_role;

do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='kavelyo-backup-health';
    perform cron.schedule('kavelyo-backup-health','30 6 * * *','select public.evaluate_backup_health()');
  end if;
end $$;

select public.evaluate_backup_health();
