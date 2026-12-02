-- Immutable audit trail for Kavelyo platform administration actions.
create table if not exists public.platform_admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  workspace_id uuid references public.workspaces(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  outcome text not null default 'success' check(outcome in ('success','failure')),
  justification text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_admin_audit_created_idx on public.platform_admin_audit(created_at desc);
create index if not exists platform_admin_audit_action_idx on public.platform_admin_audit(action,created_at desc);
create index if not exists platform_admin_audit_actor_idx on public.platform_admin_audit(actor_id,created_at desc);
alter table public.platform_admin_audit enable row level security;
create policy platform_admin_audit_read on public.platform_admin_audit for select using(public.is_platform_admin());
revoke all on public.platform_admin_audit from anon,authenticated;
grant select on public.platform_admin_audit to authenticated;
grant select,insert on public.platform_admin_audit to service_role;

create or replace function public.prevent_platform_admin_audit_mutation()
returns trigger language plpgsql as $$ begin
  raise exception 'Le journal d’audit administrateur est immuable.';
end; $$;
drop trigger if exists platform_admin_audit_immutable on public.platform_admin_audit;
create trigger platform_admin_audit_immutable before update or delete on public.platform_admin_audit
  for each row execute function public.prevent_platform_admin_audit_mutation();

create or replace function public.record_platform_admin_audit(
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_workspace_id uuid default null,
  p_justification text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_outcome text default 'success'
) returns bigint language plpgsql security definer set search_path=public as $$
declare created_id bigint;
begin
  if p_actor_id is null or not exists(select 1 from public.platform_admins where user_id=p_actor_id and active=true) then raise exception 'Administrateur Kavelyo requis.'; end if;
  if p_outcome not in ('success','failure') then raise exception 'Résultat d’audit invalide.'; end if;
  insert into public.platform_admin_audit(actor_id,workspace_id,action,entity_type,entity_id,outcome,justification,metadata)
  values(p_actor_id,p_workspace_id,left(p_action,120),left(p_entity_type,80),p_entity_id,p_outcome,nullif(left(trim(coalesce(p_justification,'')),1000),''),coalesce(p_metadata,'{}'::jsonb))
  returning id into created_id;
  return created_id;
end;
$$;
revoke all on function public.record_platform_admin_audit(uuid,text,text,uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.record_platform_admin_audit(uuid,text,text,uuid,uuid,text,jsonb,text) to service_role;

create or replace function public.capture_platform_subscription_audit()
returns trigger language plpgsql security definer set search_path=public as $$ begin
  if auth.uid() is not null and public.is_platform_admin() and row(new.plan_code,new.status,new.seats,new.current_period_end) is distinct from row(old.plan_code,old.status,old.seats,old.current_period_end) then
    insert into public.platform_admin_audit(actor_id,workspace_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),new.workspace_id,'subscription.updated','subscription',new.id,jsonb_build_object('old_plan',old.plan_code,'new_plan',new.plan_code,'old_status',old.status,'new_status',new.status,'old_seats',old.seats,'new_seats',new.seats,'old_period_end',old.current_period_end,'new_period_end',new.current_period_end));
  end if;
  return new;
end; $$;
drop trigger if exists capture_platform_subscription_audit on public.subscriptions;
create trigger capture_platform_subscription_audit after update on public.subscriptions for each row execute function public.capture_platform_subscription_audit();

create or replace function public.capture_platform_promotion_audit()
returns trigger language plpgsql security definer set search_path=public as $$ begin
  if tg_op='INSERT' then
    insert into public.platform_admin_audit(actor_id,action,entity_type,entity_id,metadata)
    values(new.created_by,'promotion.created','promotion_code',new.id,jsonb_build_object('code',new.code,'plan_code',new.plan_code,'duration_days',new.duration_days,'max_redemptions',new.max_redemptions,'price_xof',new.price_xof));
  elsif auth.uid() is not null and public.is_platform_admin() then
    insert into public.platform_admin_audit(actor_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),case when old.active is distinct from new.active then case when new.active then 'promotion.activated' else 'promotion.deactivated' end else 'promotion.updated' end,'promotion_code',new.id,jsonb_build_object('code',new.code,'active',new.active,'valid_until',new.valid_until));
  end if;
  return new;
end; $$;
drop trigger if exists capture_platform_promotion_audit on public.promotion_codes;
create trigger capture_platform_promotion_audit after insert or update on public.promotion_codes for each row execute function public.capture_platform_promotion_audit();

create or replace function public.capture_platform_channel_audit()
returns trigger language plpgsql security definer set search_path=public as $$ begin
  if auth.uid() is not null and public.is_platform_admin() and new.enabled is distinct from old.enabled then
    insert into public.platform_admin_audit(actor_id,action,entity_type,metadata)
    values(auth.uid(),case when new.enabled then 'notification_channel.enabled' else 'notification_channel.disabled' end,'notification_channel',jsonb_build_object('channel',new.channel,'provider',new.provider));
  end if;
  return new;
end; $$;
drop trigger if exists capture_platform_channel_audit on public.notification_channel_settings;
create trigger capture_platform_channel_audit after update on public.notification_channel_settings for each row execute function public.capture_platform_channel_audit();

create or replace function public.platform_admin_audit_feed(p_limit integer default 500)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  select coalesce(jsonb_agg(row_to_json(items)::jsonb order by items.created_at desc),'[]'::jsonb) into result from (
    select a.id,a.action,a.entity_type,a.entity_id,a.outcome,a.justification,a.metadata,a.created_at,
      p.full_name as actor_name,p.email as actor_email,w.name as workspace_name
    from public.platform_admin_audit a
    left join public.profiles p on p.id=a.actor_id
    left join public.workspaces w on w.id=a.workspace_id
    order by a.created_at desc limit least(greatest(coalesce(p_limit,500),1),2000)
  ) items;
  return result;
end;
$$;
revoke all on function public.platform_admin_audit_feed(integer) from public,anon;
grant execute on function public.platform_admin_audit_feed(integer) to authenticated;
