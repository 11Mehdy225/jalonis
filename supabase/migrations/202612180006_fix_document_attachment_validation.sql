-- The polymorphic validator also runs for comments and attachments. A direct
-- NEW.recipient_id reference is invalid for those records even when guarded by
-- TG_TABLE_NAME, because PL/pgSQL resolves the record field at runtime.
create or replace function public.validate_document_polymorphic_project()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  page_project uuid;
  notification_recipient uuid;
begin
  if new.entity_type<>'document_pages' then return new; end if;

  select project_id into page_project
  from public.document_pages
  where id=new.entity_id;

  if page_project is null then
    raise exception 'La page documentaire reliée est introuvable.';
  end if;
  if page_project<>new.project_id then
    raise exception 'La relation doit appartenir au même projet que la page documentaire.';
  end if;

  if tg_table_name='notifications' then
    notification_recipient:=nullif(to_jsonb(new)->>'recipient_id','')::uuid;
    if notification_recipient is null
      or not public.can_user_read_document_page(new.entity_id,notification_recipient) then
      raise exception 'Le destinataire de la notification ne peut pas consulter cette page.';
    end if;
  end if;

  return new;
end;
$$;
