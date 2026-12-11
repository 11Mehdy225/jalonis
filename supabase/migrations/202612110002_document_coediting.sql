-- Secure CRDT persistence and private realtime channels for document coediting.
create table if not exists public.document_collaboration_states (
  page_id uuid primary key references public.document_pages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  snapshot text not null,
  snapshot_sequence bigint not null default 0,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_collaboration_snapshot_size check (length(snapshot) <= 8388608)
);

create table if not exists public.document_collaboration_updates (
  sequence bigint generated always as identity primary key,
  id uuid not null unique,
  page_id uuid not null references public.document_pages(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  update_data text not null,
  created_at timestamptz not null default now(),
  constraint document_collaboration_update_size check (length(update_data) between 1 and 1398104)
);

create index if not exists document_collaboration_updates_page_sequence_idx
  on public.document_collaboration_updates(page_id, sequence);

alter table public.document_collaboration_states enable row level security;
alter table public.document_collaboration_updates enable row level security;

drop policy if exists document_collaboration_states_read on public.document_collaboration_states;
create policy document_collaboration_states_read on public.document_collaboration_states
for select to authenticated using (public.can_read_document_page(page_id));

drop policy if exists document_collaboration_updates_read on public.document_collaboration_updates;
create policy document_collaboration_updates_read on public.document_collaboration_updates
for select to authenticated using (public.can_read_document_page(page_id));

-- All mutations pass through security-definer RPCs below. Direct client writes stay denied.

create or replace function public.initialize_document_collaboration(p_page_id uuid, p_snapshot text)
returns table(snapshot text, snapshot_sequence bigint, updates jsonb)
language plpgsql
security definer
set search_path=public
as $$
declare
  page_row public.document_pages%rowtype;
  state_row public.document_collaboration_states%rowtype;
begin
  if not public.can_read_document_page(p_page_id) then raise exception 'Document inaccessible'; end if;
  if p_snapshot is null or length(p_snapshot)=0 or length(p_snapshot)>8388608 then raise exception 'Instantané CRDT invalide'; end if;
  select * into page_row from public.document_pages where id=p_page_id;
  if not found then raise exception 'Document introuvable'; end if;

  select * into state_row from public.document_collaboration_states where page_id=p_page_id;
  if not found then
    if not public.can_edit_document_page(p_page_id) then raise exception 'Coédition non initialisée'; end if;
    insert into public.document_collaboration_states(page_id,project_id,snapshot,updated_by)
    values(page_row.id,page_row.project_id,p_snapshot,auth.uid())
    on conflict(page_id) do nothing;
    select * into state_row from public.document_collaboration_states where page_id=p_page_id;
  end if;
  return query select state_row.snapshot,state_row.snapshot_sequence,
    coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'sequence',u.sequence,'update_data',u.update_data) order by u.sequence)
      from public.document_collaboration_updates u
      where u.page_id=p_page_id and u.sequence>state_row.snapshot_sequence),'[]'::jsonb);
end;
$$;

create or replace function public.sync_document_collaboration(p_page_id uuid, p_after_sequence bigint default 0)
returns table(snapshot text, snapshot_sequence bigint, updates jsonb)
language plpgsql
security definer
set search_path=public
as $$
declare state_row public.document_collaboration_states%rowtype;
begin
  if not public.can_read_document_page(p_page_id) then raise exception 'Document inaccessible'; end if;
  select * into state_row from public.document_collaboration_states where page_id=p_page_id;
  if not found then raise exception 'Coédition non initialisée'; end if;
  return query select state_row.snapshot,state_row.snapshot_sequence,
    coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'sequence',u.sequence,'update_data',u.update_data) order by u.sequence)
      from public.document_collaboration_updates u
      where u.page_id=p_page_id and u.sequence>greatest(p_after_sequence,state_row.snapshot_sequence)),'[]'::jsonb);
end;
$$;

create or replace function public.append_document_collaboration_update(p_page_id uuid, p_update_id uuid, p_update_data text)
returns table(sequence bigint, id uuid)
language plpgsql
security definer
set search_path=public
as $$
declare page_row public.document_pages%rowtype;
begin
  if not public.can_edit_document_page(p_page_id) then raise exception 'Édition interdite'; end if;
  if p_update_data is null or length(p_update_data)=0 or length(p_update_data)>1398104 then raise exception 'Mise à jour CRDT invalide'; end if;
  select * into page_row from public.document_pages where document_pages.id=p_page_id;
  insert into public.document_collaboration_updates(id,page_id,project_id,user_id,update_data)
  values(p_update_id,p_page_id,page_row.project_id,auth.uid(),p_update_data)
  on conflict on constraint document_collaboration_updates_id_key do nothing;
  return query select u.sequence,u.id from public.document_collaboration_updates u where u.id=p_update_id;
end;
$$;

create or replace function public.compact_document_collaboration(p_page_id uuid, p_snapshot text, p_up_to_sequence bigint, p_content text)
returns bigint
language plpgsql
security definer
set search_path=public
as $$
declare current_sequence bigint;
begin
  if not public.can_edit_document_page(p_page_id) then raise exception 'Édition interdite'; end if;
  if p_snapshot is null or length(p_snapshot)=0 or length(p_snapshot)>8388608 then raise exception 'Instantané CRDT invalide'; end if;
  if length(coalesce(p_content,''))>5000000 then raise exception 'Document trop volumineux'; end if;

  select snapshot_sequence into current_sequence from public.document_collaboration_states where page_id=p_page_id for update;
  if not found then raise exception 'Coédition non initialisée'; end if;
  if p_up_to_sequence < current_sequence then return current_sequence; end if;

  update public.document_collaboration_states
    set snapshot=p_snapshot,snapshot_sequence=p_up_to_sequence,updated_by=auth.uid(),updated_at=now()
    where page_id=p_page_id;
  update public.document_pages set content=coalesce(p_content,''),updated_at=now() where id=p_page_id and content is distinct from coalesce(p_content,'');
  -- Keep a retry window so an acknowledged update cannot be inserted again after a client crash.
  delete from public.document_collaboration_updates where page_id=p_page_id and sequence<=p_up_to_sequence and created_at<now()-interval '7 days';
  return p_up_to_sequence;
end;
$$;

revoke all on function public.initialize_document_collaboration(uuid,text) from public;
revoke all on function public.sync_document_collaboration(uuid,bigint) from public;
revoke all on function public.append_document_collaboration_update(uuid,uuid,text) from public;
revoke all on function public.compact_document_collaboration(uuid,text,bigint,text) from public;
grant execute on function public.initialize_document_collaboration(uuid,text) to authenticated;
grant execute on function public.sync_document_collaboration(uuid,bigint) to authenticated;
grant execute on function public.append_document_collaboration_update(uuid,uuid,text) to authenticated;
grant execute on function public.compact_document_collaboration(uuid,text,bigint,text) to authenticated;

create or replace function public.document_topic_page_id(target_topic text)
returns uuid language plpgsql stable security definer set search_path=public as $$
begin
  if target_topic !~ '^document:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' then return null; end if;
  return substring(target_topic from 10)::uuid;
exception when others then return null;
end;
$$;

revoke all on function public.document_topic_page_id(text) from public;
grant execute on function public.document_topic_page_id(text) to authenticated;

drop policy if exists document_collaboration_receive on realtime.messages;
create policy document_collaboration_receive on realtime.messages for select to authenticated using (
  extension in ('broadcast','presence') and public.can_read_document_page(public.document_topic_page_id((select realtime.topic())))
);
drop policy if exists document_collaboration_broadcast_send on realtime.messages;
create policy document_collaboration_broadcast_send on realtime.messages for insert to authenticated with check (
  extension='broadcast' and public.can_edit_document_page(public.document_topic_page_id((select realtime.topic())))
);
drop policy if exists document_collaboration_presence_send on realtime.messages;
create policy document_collaboration_presence_send on realtime.messages for insert to authenticated with check (
  extension='presence' and public.can_read_document_page(public.document_topic_page_id((select realtime.topic())))
);
