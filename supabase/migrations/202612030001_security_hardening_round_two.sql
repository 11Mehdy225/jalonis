-- Security hardening: mandatory MFA for platform administration, safe uploads and retention.

create or replace function public.is_platform_admin(candidate uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public as $$
  select
    (auth.role()='service_role' or (candidate=auth.uid() and coalesce(auth.jwt()->>'aal','aal1')='aal2'))
    and exists(select 1 from public.platform_admins where user_id=candidate and active=true)
$$;

create or replace function public.workspace_upload_allowed(object_name text,object_metadata jsonb)
returns boolean language plpgsql stable security definer set search_path=public,storage as $$
declare
  extension text:=lower(coalesce(substring(object_name from '\.([^.]+)$'),''));
  mime_type text:=lower(coalesce(object_metadata->>'mimetype',''));
  size_bytes bigint;
  is_image_path boolean:=object_name ~* '/(branding|visuals)/';
begin
  if object_name is null or object_metadata is null or coalesce(object_metadata->>'size','') !~ '^[0-9]+$' then return false; end if;
  size_bytes:=(object_metadata->>'size')::bigint;
  if size_bytes<1 then return false; end if;
  if extension in ('exe','msi','dmg','pkg','app','sh','bat','cmd','com','scr','ps1','js','mjs','cjs','html','htm','svg','php','jar','apk') then return false; end if;

  if is_image_path then
    return size_bytes<=8*1024*1024
      and extension in ('png','jpg','jpeg','webp','gif')
      and mime_type in ('image/png','image/jpeg','image/webp','image/gif');
  end if;

  return size_bytes<=25*1024*1024
    and extension in ('pdf','doc','docx','xls','xlsx','ppt','pptx','csv','png','jpg','jpeg','webp')
    and mime_type in (
      'application/pdf','application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/csv','text/plain','image/png','image/jpeg','image/webp'
    );
end;
$$;

revoke all on function public.workspace_upload_allowed(text,jsonb) from public,anon;
grant execute on function public.workspace_upload_allowed(text,jsonb) to authenticated,service_role;

drop policy if exists workspace_files_safe_insert on storage.objects;
create policy workspace_files_safe_insert on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'workspace-files' or public.workspace_upload_allowed(name,metadata));

drop policy if exists workspace_files_safe_update on storage.objects;
create policy workspace_files_safe_update on storage.objects as restrictive for update to authenticated
using(bucket_id<>'workspace-files' or public.workspace_upload_allowed(name,metadata))
with check(bucket_id<>'workspace-files' or public.workspace_upload_allowed(name,metadata));

create or replace function public.enforce_kavelyo_retention()
returns jsonb language plpgsql security definer set search_path=public as $$
declare telemetry_count integer:=0; rate_count integer:=0; email_count integer:=0; whatsapp_count integer:=0; privacy_count integer:=0;
begin
  delete from public.platform_telemetry where created_at<now()-interval '90 days'; get diagnostics telemetry_count=row_count;
  delete from public.api_rate_limits where window_start<now()-interval '2 days'; get diagnostics rate_count=row_count;
  delete from public.email_deliveries where status in ('sent','failed') and created_at<now()-interval '90 days'; get diagnostics email_count=row_count;
  delete from public.whatsapp_deliveries where status in ('sent','delivered','read','failed') and created_at<now()-interval '90 days'; get diagnostics whatsapp_count=row_count;
  delete from public.privacy_requests where status in ('completed','rejected','cancelled') and updated_at<now()-interval '365 days'; get diagnostics privacy_count=row_count;
  return jsonb_build_object('telemetry',telemetry_count,'rate_limits',rate_count,'emails',email_count,'whatsapp',whatsapp_count,'privacy_requests',privacy_count,'enforced_at',now());
end;
$$;

revoke all on function public.enforce_kavelyo_retention() from public,anon,authenticated;
grant execute on function public.enforce_kavelyo_retention() to service_role;

do $$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='kavelyo-data-retention';
    perform cron.schedule('kavelyo-data-retention','15 3 * * *','select public.enforce_kavelyo_retention()');
  end if;
end;
$$;
