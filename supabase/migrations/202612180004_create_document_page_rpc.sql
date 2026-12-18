-- Create a document page atomically after an explicit project permission check.
-- Returning the row from this security-definer function avoids a second RLS
-- visibility pass during PostgREST's INSERT ... RETURNING flow.

create or replace function public.create_document_page(p_project_id uuid,p_page jsonb default '{}'::jsonb)
returns setof public.document_pages
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  created_page public.document_pages%rowtype;
  page_title text:=trim(coalesce(p_page->>'title',''));
  page_status text:=coalesce(nullif(p_page->>'status',''),'Brouillon');
  page_access text:=coalesce(nullif(p_page->>'access_mode',''),'project');
  page_parent uuid:=nullif(p_page->>'parent_id','')::uuid;
begin
  if auth.uid() is null then raise exception 'Authentification requise.' using errcode='42501'; end if;
  if not (public.can_write_project(p_project_id) or public.can_manage_project(p_project_id)) then
    raise exception 'Création de document non autorisée pour ce projet.' using errcode='42501';
  end if;
  if char_length(page_title) not between 1 and 160 then raise exception 'Le titre du document est invalide.'; end if;
  if page_status not in ('Brouillon','À valider','Validé','Archivé') then raise exception 'Statut documentaire invalide.'; end if;
  if page_access not in ('project','restricted') then raise exception 'Mode d’accès documentaire invalide.'; end if;

  insert into public.document_pages(project_id,parent_id,title,content,status,template_key,owner_id,access_mode,sort_order,created_by)
  values(
    p_project_id,
    page_parent,
    page_title,
    coalesce(p_page->>'content',''),
    page_status,
    nullif(p_page->>'template_key',''),
    auth.uid(),
    page_access,
    greatest(coalesce(nullif(p_page->>'sort_order','')::integer,0),0),
    auth.uid()
  ) returning * into created_page;

  return next created_page;
end;
$$;

revoke all on function public.create_document_page(uuid,jsonb) from public,anon;
grant execute on function public.create_document_page(uuid,jsonb) to authenticated;
