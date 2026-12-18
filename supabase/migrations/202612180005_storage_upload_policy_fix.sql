-- Storage evaluates INSERT policies before the final object metadata is persisted.
-- Keep path/extension checks mandatory and apply MIME/size checks whenever metadata
-- is already available. Client-side validation and the private bucket limit remain
-- additional safeguards.
create or replace function public.workspace_upload_allowed(object_name text,object_metadata jsonb)
returns boolean language plpgsql stable security definer set search_path=public,storage as $$
declare
  extension text:=lower(coalesce(substring(object_name from '\.([^.]+)$'),''));
  mime_type text:=lower(coalesce(object_metadata->>'mimetype',''));
  raw_size text:=coalesce(object_metadata->>'size','');
  size_bytes bigint;
  is_image_path boolean:=object_name ~* '/(branding|visuals)/';
begin
  if object_name is null or object_name like '%..%' then return false; end if;
  if extension in ('exe','msi','dmg','pkg','app','sh','bat','cmd','com','scr','ps1','js','mjs','cjs','html','htm','svg','php','jar','apk') then return false; end if;

  if is_image_path then
    if extension not in ('png','jpg','jpeg','webp','gif') then return false; end if;
    if mime_type<>'' and mime_type not in ('image/png','image/jpeg','image/webp','image/gif') then return false; end if;
    if raw_size<>'' then
      if raw_size !~ '^[0-9]+$' then return false; end if;
      size_bytes:=raw_size::bigint;
      if size_bytes<1 or size_bytes>8*1024*1024 then return false; end if;
    end if;
    return true;
  end if;

  if extension not in ('pdf','doc','docx','xls','xlsx','ppt','pptx','csv','png','jpg','jpeg','webp') then return false; end if;
  if mime_type<>'' and mime_type not in (
    'application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/csv','text/plain','image/png','image/jpeg','image/webp'
  ) then return false; end if;
  if raw_size<>'' then
    if raw_size !~ '^[0-9]+$' then return false; end if;
    size_bytes:=raw_size::bigint;
    if size_bytes<1 or size_bytes>25*1024*1024 then return false; end if;
  end if;
  return true;
end;
$$;

revoke all on function public.workspace_upload_allowed(text,jsonb) from public,anon;
grant execute on function public.workspace_upload_allowed(text,jsonb) to authenticated,service_role;
