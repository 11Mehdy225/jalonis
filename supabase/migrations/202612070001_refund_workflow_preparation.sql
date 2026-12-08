-- Refund workflow preparation only.
-- Provider execution is deliberately disabled until Jeko documents its API and webhooks.

create table if not exists public.refund_provider_settings (
  provider text primary key,
  request_intake_enabled boolean not null default false,
  provider_execution_enabled boolean not null default false,
  supports_partial_refunds boolean not null default false,
  request_window_days integer check(request_window_days is null or request_window_days between 1 and 365),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.refund_provider_settings(provider)
values ('jeko')
on conflict(provider) do nothing;

create table if not exists public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  billing_transaction_id uuid not null references public.billing_transactions(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  request_type text not null check(request_type in ('duplicate_payment','technical_error','unused_service','service_outage','wrong_plan','fraud_dispute','other')),
  refund_scope text not null default 'undecided' check(refund_scope in ('undecided','full','partial')),
  requested_amount numeric(14,2) not null check(requested_amount>0),
  approved_scope text check(approved_scope in ('full','partial')),
  approved_amount numeric(14,2) check(approved_amount is null or approved_amount>0),
  approved_service_action text check(approved_service_action in ('no_change','read_only_immediately','keep_until_period_end','adjust_plan','suspend_for_review')),
  target_plan_code text references public.plan_catalog(code) on delete restrict,
  target_seats integer check(target_seats is null or target_seats>0),
  subscription_effect_status text not null default 'not_decided' check(subscription_effect_status in ('not_decided','pending_confirmation','applied','failed','not_applicable')),
  subscription_effect_snapshot jsonb,
  subscription_effect_applied_at timestamptz,
  subscription_effect_error text,
  currency text not null,
  reason text not null check(char_length(trim(reason)) between 10 and 2000),
  service_action text not null default 'keep_until_period_end' check(service_action in ('keep_until_period_end','cancel_at_period_end','immediate_cancel','suspend_for_review')),
  status text not null default 'submitted' check(status in ('submitted','under_review','approved','provider_pending','completed','failed','rejected','cancelled')),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  review_note text,
  reviewed_at timestamptz,
  provider text not null,
  provider_refund_id text,
  provider_status text,
  provider_confirmed_at timestamptz,
  failure_reason text,
  idempotency_key uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists refund_requests_one_active_per_transaction
  on public.refund_requests(billing_transaction_id)
  where status in ('submitted','under_review','approved','provider_pending');
create index if not exists refund_requests_workspace_created_idx on public.refund_requests(workspace_id,created_at desc);
create index if not exists refund_requests_status_created_idx on public.refund_requests(status,created_at desc);

create table if not exists public.refund_events (
  id bigint generated always as identity primary key,
  refund_request_id uuid not null references public.refund_requests(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete restrict,
  source text not null check(source in ('customer','platform_admin','provider_webhook','system')),
  event_type text not null,
  previous_status text,
  next_status text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists refund_events_request_created_idx on public.refund_events(refund_request_id,created_at);

create table if not exists public.refund_customer_messages (
  id bigint generated always as identity primary key,
  refund_request_id uuid not null references public.refund_requests(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  recipient_id uuid not null references public.profiles(id) on delete restrict,
  template_key text not null,
  channel text not null default 'in_app' check(channel in ('in_app','email')),
  subject text not null,
  body text not null,
  delivery_status text not null default 'planned' check(delivery_status in ('planned','queued','sent','failed')),
  created_at timestamptz not null default now()
);
create index if not exists refund_customer_messages_recipient_idx on public.refund_customer_messages(recipient_id,created_at desc);

create table if not exists public.subscription_lifecycle_settings (
  singleton boolean primary key default true check(singleton),
  cancellation_intake_enabled boolean not null default false,
  immediate_closure_enabled boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.subscription_lifecycle_settings(singleton) values(true) on conflict(singleton) do nothing;

create table if not exists public.subscription_cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  subscription_id uuid not null references public.subscriptions(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  cancellation_type text not null check(cancellation_type in ('cancel_at_period_end','immediate_closure')),
  reason text check(reason is null or char_length(trim(reason)) between 10 and 2000),
  status text not null default 'submitted' check(status in ('submitted','under_review','scheduled','applied','rejected','withdrawn')),
  effective_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete restrict,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cancellation_one_active_per_subscription on public.subscription_cancellation_requests(subscription_id) where status in ('submitted','under_review','scheduled');

create table if not exists public.subscription_cancellation_events (
  id bigint generated always as identity primary key,
  cancellation_request_id uuid not null references public.subscription_cancellation_requests(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid references public.profiles(id) on delete restrict,
  event_type text not null,
  previous_status text,
  next_status text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cancellation_events_request_idx on public.subscription_cancellation_events(cancellation_request_id,created_at);

create or replace function public.prevent_refund_event_mutation()
returns trigger language plpgsql as $$ begin
  raise exception 'Le journal des remboursements est immuable.';
end; $$;
drop trigger if exists refund_events_immutable on public.refund_events;
create trigger refund_events_immutable before update or delete on public.refund_events
  for each row execute function public.prevent_refund_event_mutation();
drop trigger if exists refund_customer_messages_immutable on public.refund_customer_messages;
create trigger refund_customer_messages_immutable before update or delete on public.refund_customer_messages for each row execute function public.prevent_refund_event_mutation();
drop trigger if exists cancellation_events_immutable on public.subscription_cancellation_events;
create trigger cancellation_events_immutable before update or delete on public.subscription_cancellation_events for each row execute function public.prevent_refund_event_mutation();

alter table public.refund_provider_settings enable row level security;
alter table public.refund_requests enable row level security;
alter table public.refund_events enable row level security;
alter table public.refund_customer_messages enable row level security;
alter table public.subscription_lifecycle_settings enable row level security;
alter table public.subscription_cancellation_requests enable row level security;
alter table public.subscription_cancellation_events enable row level security;

create policy refund_settings_admin_read on public.refund_provider_settings for select
  using(public.is_platform_admin());
create policy refund_requests_member_read on public.refund_requests for select
  using(public.is_platform_admin() or requested_by=auth.uid() or exists(
    select 1 from public.workspace_members member
    where member.workspace_id=refund_requests.workspace_id and member.user_id=auth.uid() and member.status='Actif' and member.role in ('Propriétaire','Administrateur')
  ));
create policy refund_events_member_read on public.refund_events for select
  using(public.is_platform_admin() or exists(select 1 from public.refund_requests request where request.id=refund_events.refund_request_id and (request.requested_by=auth.uid() or exists(select 1 from public.workspace_members member where member.workspace_id=request.workspace_id and member.user_id=auth.uid() and member.status='Actif' and member.role in ('Propriétaire','Administrateur')))));
create policy refund_messages_recipient_read on public.refund_customer_messages for select using(recipient_id=auth.uid() or public.is_platform_admin());
create policy subscription_lifecycle_admin_read on public.subscription_lifecycle_settings for select using(public.is_platform_admin());
create policy cancellation_requests_member_read on public.subscription_cancellation_requests for select using(public.is_platform_admin() or requested_by=auth.uid() or exists(select 1 from public.workspace_members member where member.workspace_id=subscription_cancellation_requests.workspace_id and member.user_id=auth.uid() and member.status='Actif' and member.role in ('Propriétaire','Administrateur')));
create policy cancellation_events_member_read on public.subscription_cancellation_events for select using(public.is_platform_admin() or exists(select 1 from public.subscription_cancellation_requests request where request.id=subscription_cancellation_events.cancellation_request_id and (request.requested_by=auth.uid() or exists(select 1 from public.workspace_members member where member.workspace_id=request.workspace_id and member.user_id=auth.uid() and member.status='Actif' and member.role in ('Propriétaire','Administrateur')))));

revoke all on public.refund_provider_settings,public.refund_requests,public.refund_events,public.refund_customer_messages,public.subscription_lifecycle_settings,public.subscription_cancellation_requests,public.subscription_cancellation_events from anon,authenticated;
grant select on public.refund_provider_settings,public.refund_requests,public.refund_events,public.refund_customer_messages,public.subscription_lifecycle_settings,public.subscription_cancellation_requests,public.subscription_cancellation_events to authenticated;
grant select,insert,update on public.refund_provider_settings,public.refund_requests,public.subscription_lifecycle_settings,public.subscription_cancellation_requests to service_role;
grant select,insert on public.refund_events,public.refund_customer_messages,public.subscription_cancellation_events to service_role;

create or replace function public.submit_refund_request(
  p_billing_transaction_id uuid,
  p_request_type text,
  p_reason text,
  p_service_action text default 'keep_until_period_end'
) returns public.refund_requests
language plpgsql security definer set search_path=public as $$
declare
  transaction_record public.billing_transactions%rowtype;
  settings_record public.refund_provider_settings%rowtype;
  created_request public.refund_requests%rowtype;
  completed_amount numeric(14,2);
begin
  select * into transaction_record from public.billing_transactions where id=p_billing_transaction_id;
  if transaction_record.id is null or transaction_record.status not in ('successful','refunded') then
    raise exception 'Transaction payée introuvable.';
  end if;
  if not exists(
    select 1 from public.workspace_members
    where workspace_id=transaction_record.workspace_id and user_id=auth.uid() and status='Actif'
      and role in ('Propriétaire','Administrateur')
  ) then raise exception 'Seuls le propriétaire et les administrateurs peuvent demander un remboursement.'; end if;

  select * into settings_record from public.refund_provider_settings where provider=transaction_record.provider;
  if settings_record.provider is null or not settings_record.request_intake_enabled then
    raise exception 'Les demandes de remboursement ne sont pas encore activées.';
  end if;
  if settings_record.request_window_days is not null and transaction_record.paid_at is not null
     and transaction_record.paid_at < now()-make_interval(days=>settings_record.request_window_days) then
    raise exception 'Le délai commercial de demande est dépassé.';
  end if;

  select coalesce(sum(approved_amount),0) into completed_amount
  from public.refund_requests where billing_transaction_id=transaction_record.id and status='completed';
  if transaction_record.amount-completed_amount<=0 then
    raise exception 'Montant de remboursement invalide.';
  end if;

  insert into public.refund_requests(
    workspace_id,billing_transaction_id,requested_by,request_type,refund_scope,requested_amount,currency,reason,service_action,provider
  ) values(
    transaction_record.workspace_id,transaction_record.id,auth.uid(),p_request_type,'undecided',transaction_record.amount-completed_amount,
    transaction_record.currency,trim(p_reason),p_service_action,transaction_record.provider
  ) returning * into created_request;

  insert into public.refund_events(refund_request_id,workspace_id,actor_id,source,event_type,next_status,metadata)
  values(created_request.id,created_request.workspace_id,auth.uid(),'customer','refund.requested','submitted',
    jsonb_build_object('amount',created_request.requested_amount,'currency',created_request.currency,'scope',created_request.refund_scope,'service_action',created_request.service_action));
  insert into public.refund_customer_messages(refund_request_id,workspace_id,recipient_id,template_key,subject,body)
  values(created_request.id,created_request.workspace_id,created_request.requested_by,'refund.request_received','Demande de remboursement reçue','Votre demande a été enregistrée et sera examinée par Kavelyo. Aucun changement d’accès n’est appliqué pendant l’étude.');
  return created_request;
end;
$$;

create or replace function public.platform_admin_review_refund(
  p_refund_request_id uuid,
  p_decision text,
  p_note text,
  p_approved_scope text default null,
  p_approved_amount numeric default null,
  p_approved_service_action text default null,
  p_target_plan_code text default null,
  p_target_seats integer default null
) returns public.refund_requests
language plpgsql security definer set search_path=public as $$
declare
  request_record public.refund_requests%rowtype;
  previous_state text;
  next_state text;
  settings_record public.refund_provider_settings%rowtype;
  target_plan_record public.plan_catalog%rowtype;
  workspace_account_type text;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if coalesce(char_length(trim(p_note)),0)<10 then raise exception 'Une justification détaillée est obligatoire.'; end if;
  if p_decision not in ('under_review','approved','rejected') then raise exception 'Décision de remboursement invalide.'; end if;
  select * into request_record from public.refund_requests where id=p_refund_request_id for update;
  if request_record.id is null then raise exception 'Demande de remboursement introuvable.'; end if;
  if request_record.status not in ('submitted','under_review') then raise exception 'Cette demande ne peut plus être examinée.'; end if;
  if p_decision='approved' then
    if p_approved_scope is null or p_approved_scope not in ('full','partial') then raise exception 'Le type de remboursement doit être décidé par l’administrateur.'; end if;
    if p_approved_amount is null or p_approved_amount<=0 or p_approved_amount>request_record.requested_amount then raise exception 'Montant approuvé invalide.'; end if;
    if p_approved_service_action is null or p_approved_service_action not in ('no_change','read_only_immediately','keep_until_period_end','adjust_plan','suspend_for_review') then raise exception 'L’effet sur l’abonnement doit être décidé avant approbation.'; end if;
    if p_approved_scope='full' and p_approved_amount<>request_record.requested_amount then raise exception 'Un remboursement total doit couvrir tout le montant restant.'; end if;
    if p_approved_scope='partial' then
      select * into settings_record from public.refund_provider_settings where provider=request_record.provider;
      if settings_record.provider is null or not settings_record.supports_partial_refunds then raise exception 'Le remboursement partiel n’est pas encore confirmé par le prestataire.'; end if;
      if p_approved_amount>=request_record.requested_amount then raise exception 'Un remboursement partiel doit être inférieur au montant restant.'; end if;
    end if;
    if request_record.request_type='duplicate_payment' and p_approved_service_action<>'no_change' then raise exception 'Le remboursement d’un double paiement ne doit pas modifier l’abonnement.'; end if;
    if request_record.request_type<>'duplicate_payment' and p_approved_scope='full' and p_approved_service_action not in ('read_only_immediately','adjust_plan','suspend_for_review') then
      raise exception 'Un remboursement total doit retirer ou ajuster l’accès payant.';
    end if;
    if p_approved_scope='partial' and p_approved_service_action not in ('no_change','adjust_plan','keep_until_period_end') then
      raise exception 'Un remboursement partiel ne peut pas fermer immédiatement l’espace.';
    end if;
    if p_approved_service_action='adjust_plan' then
      select * into target_plan_record from public.plan_catalog where code=p_target_plan_code and active=true;
      select account_type into workspace_account_type from public.workspaces where id=request_record.workspace_id;
      if target_plan_record.code is null or target_plan_record.account_type<>workspace_account_type then raise exception 'Offre cible incompatible avec cet espace.'; end if;
      if p_target_seats is null or p_target_seats<target_plan_record.min_seats then raise exception 'Nombre de sièges incompatible avec l’offre cible.'; end if;
    elsif p_target_plan_code is not null or p_target_seats is not null then
      raise exception 'Une offre cible est autorisée uniquement pour un ajustement d’offre.';
    end if;
  end if;
  previous_state:=request_record.status;
  next_state:=p_decision;
  update public.refund_requests set status=next_state,reviewed_by=auth.uid(),review_note=trim(p_note),reviewed_at=now(),
    approved_scope=case when p_decision='approved' then p_approved_scope else approved_scope end,
    approved_amount=case when p_decision='approved' then p_approved_amount else approved_amount end,
    approved_service_action=case when p_decision='approved' then p_approved_service_action else approved_service_action end,
    target_plan_code=case when p_decision='approved' then p_target_plan_code else target_plan_code end,
    target_seats=case when p_decision='approved' then p_target_seats else target_seats end,
    subscription_effect_status=case when p_decision='approved' then 'pending_confirmation' when p_decision='rejected' then 'not_applicable' else subscription_effect_status end,
    subscription_effect_error=null,updated_at=now()
    where id=request_record.id returning * into request_record;
  insert into public.refund_events(refund_request_id,workspace_id,actor_id,source,event_type,previous_status,next_status,metadata)
    values(request_record.id,request_record.workspace_id,auth.uid(),'platform_admin','refund.reviewed',previous_state,next_state,jsonb_build_object('decision',p_decision,'note',trim(p_note),'approved_scope',p_approved_scope,'approved_amount',p_approved_amount,'approved_service_action',p_approved_service_action,'target_plan_code',p_target_plan_code,'target_seats',p_target_seats));
  insert into public.platform_admin_audit(actor_id,workspace_id,action,entity_type,entity_id,justification,metadata)
    values(auth.uid(),request_record.workspace_id,'refund.reviewed','refund_request',request_record.id,trim(p_note),jsonb_build_object('decision',p_decision,'amount',p_approved_amount,'scope',p_approved_scope,'service_action',p_approved_service_action,'target_plan_code',p_target_plan_code,'target_seats',p_target_seats,'currency',request_record.currency));
  if p_decision in ('approved','rejected') then
    insert into public.refund_customer_messages(refund_request_id,workspace_id,recipient_id,template_key,subject,body)
    values(request_record.id,request_record.workspace_id,request_record.requested_by,case when p_decision='approved' then 'refund.approved' else 'refund.rejected' end,
      case when p_decision='approved' then 'Demande de remboursement approuvée' else 'Demande de remboursement refusée' end,
      case when p_decision='approved' then 'La demande a été approuvée. Aucun changement d’accès ne sera appliqué avant la confirmation réelle du prestataire.' else 'La demande a été refusée après examen. La justification reste disponible dans le suivi.' end);
  end if;
  return request_record;
end;
$$;

-- Applies the access decision only after a confirmed provider refund.
-- It never deletes a workspace, project, member, file or business record.
create or replace function public.apply_confirmed_refund_subscription_effect(p_refund_request_id uuid)
returns public.refund_requests
language plpgsql security definer set search_path=public as $$
declare
  request_record public.refund_requests%rowtype;
  subscription_record public.subscriptions%rowtype;
begin
  select * into request_record from public.refund_requests where id=p_refund_request_id for update;
  if request_record.id is null then raise exception 'Demande de remboursement introuvable.'; end if;
  if request_record.status<>'completed' then raise exception 'La confirmation réelle du remboursement est requise.'; end if;
  if request_record.subscription_effect_status='applied' then return request_record; end if;
  if request_record.approved_service_action is null then raise exception 'Effet sur l’abonnement non décidé.'; end if;

  select * into subscription_record from public.subscriptions where workspace_id=request_record.workspace_id for update;
  if subscription_record.id is null then raise exception 'Abonnement de l’espace introuvable.'; end if;

  update public.refund_requests set subscription_effect_snapshot=jsonb_build_object(
    'subscription_id',subscription_record.id,'plan_code',subscription_record.plan_code,'status',subscription_record.status,
    'seats',subscription_record.seats,'current_period_end',subscription_record.current_period_end,'cancel_at_period_end',subscription_record.cancel_at_period_end
  ),updated_at=now() where id=request_record.id;

  case request_record.approved_service_action
    when 'no_change' then null;
    when 'read_only_immediately' then
      update public.subscriptions set status='canceled',current_period_end=least(coalesce(current_period_end,now()),now()),cancel_at_period_end=true,updated_at=now() where id=subscription_record.id;
    when 'keep_until_period_end' then
      update public.subscriptions set cancel_at_period_end=true,updated_at=now() where id=subscription_record.id;
    when 'adjust_plan' then
      update public.subscriptions set plan_code=request_record.target_plan_code,seats=request_record.target_seats,cancel_at_period_end=false,updated_at=now() where id=subscription_record.id;
    when 'suspend_for_review' then
      update public.subscriptions set status='suspended',cancel_at_period_end=true,updated_at=now() where id=subscription_record.id;
    else raise exception 'Effet sur l’abonnement non pris en charge.';
  end case;

  update public.refund_requests set subscription_effect_status='applied',subscription_effect_applied_at=now(),subscription_effect_error=null,updated_at=now()
    where id=request_record.id returning * into request_record;
  insert into public.refund_events(refund_request_id,workspace_id,actor_id,source,event_type,previous_status,next_status,metadata)
    values(request_record.id,request_record.workspace_id,request_record.reviewed_by,'system','subscription.effect_applied','pending_confirmation','applied',
      jsonb_build_object('service_action',request_record.approved_service_action,'target_plan_code',request_record.target_plan_code,'target_seats',request_record.target_seats));
  insert into public.platform_admin_audit(actor_id,workspace_id,action,entity_type,entity_id,justification,metadata)
    values(request_record.reviewed_by,request_record.workspace_id,'refund.subscription_effect_applied','refund_request',request_record.id,request_record.review_note,
      jsonb_build_object('service_action',request_record.approved_service_action,'target_plan_code',request_record.target_plan_code,'target_seats',request_record.target_seats));
  return request_record;
end;
$$;

create or replace function public.submit_subscription_cancellation_request(
  p_workspace_id uuid,
  p_cancellation_type text,
  p_reason text default null
) returns public.subscription_cancellation_requests
language plpgsql security definer set search_path=public as $$
declare
  settings_record public.subscription_lifecycle_settings%rowtype;
  subscription_record public.subscriptions%rowtype;
  created_request public.subscription_cancellation_requests%rowtype;
begin
  select * into settings_record from public.subscription_lifecycle_settings where singleton=true;
  if settings_record.singleton is null or not settings_record.cancellation_intake_enabled then raise exception 'Les demandes d’annulation ne sont pas encore activées.'; end if;
  if p_cancellation_type not in ('cancel_at_period_end','immediate_closure') then raise exception 'Type d’annulation invalide.'; end if;
  if p_cancellation_type='immediate_closure' and not settings_record.immediate_closure_enabled then raise exception 'La fermeture immédiate n’est pas activée.'; end if;
  if not exists(select 1 from public.workspace_members where workspace_id=p_workspace_id and user_id=auth.uid() and status='Actif' and role in ('Propriétaire','Administrateur')) then raise exception 'Responsable de l’espace requis.'; end if;
  select * into subscription_record from public.subscriptions where workspace_id=p_workspace_id;
  if subscription_record.id is null then raise exception 'Abonnement introuvable.'; end if;
  insert into public.subscription_cancellation_requests(workspace_id,subscription_id,requested_by,cancellation_type,reason,effective_at)
  values(p_workspace_id,subscription_record.id,auth.uid(),p_cancellation_type,nullif(trim(coalesce(p_reason,'')),''),case when p_cancellation_type='cancel_at_period_end' then subscription_record.current_period_end end)
  returning * into created_request;
  insert into public.subscription_cancellation_events(cancellation_request_id,workspace_id,actor_id,event_type,next_status,metadata)
  values(created_request.id,p_workspace_id,auth.uid(),'cancellation.requested','submitted',jsonb_build_object('type',p_cancellation_type,'effective_at',created_request.effective_at));
  return created_request;
end;
$$;

create or replace function public.withdraw_subscription_cancellation_request(p_cancellation_request_id uuid)
returns public.subscription_cancellation_requests
language plpgsql security definer set search_path=public as $$
declare request_record public.subscription_cancellation_requests%rowtype; old_status text;
begin
  select * into request_record from public.subscription_cancellation_requests where id=p_cancellation_request_id for update;
  if request_record.id is null or request_record.requested_by<>auth.uid() then raise exception 'Demande d’annulation introuvable.'; end if;
  if request_record.status not in ('submitted','under_review','scheduled') then raise exception 'Cette demande ne peut plus être retirée.'; end if;
  if request_record.effective_at is not null and request_record.effective_at<=now() then raise exception 'La date d’effet est dépassée.'; end if;
  old_status:=request_record.status;
  update public.subscription_cancellation_requests set status='withdrawn',updated_at=now() where id=request_record.id returning * into request_record;
  insert into public.subscription_cancellation_events(cancellation_request_id,workspace_id,actor_id,event_type,previous_status,next_status)
  values(request_record.id,request_record.workspace_id,auth.uid(),'cancellation.withdrawn',old_status,'withdrawn');
  return request_record;
end;
$$;

create or replace function public.platform_admin_review_cancellation(p_cancellation_request_id uuid,p_decision text,p_note text)
returns public.subscription_cancellation_requests
language plpgsql security definer set search_path=public as $$
declare request_record public.subscription_cancellation_requests%rowtype; old_status text; next_status text;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if p_decision not in ('under_review','scheduled','rejected') then raise exception 'Décision d’annulation invalide.'; end if;
  if char_length(trim(coalesce(p_note,'')))<10 then raise exception 'Une justification détaillée est obligatoire.'; end if;
  select * into request_record from public.subscription_cancellation_requests where id=p_cancellation_request_id for update;
  if request_record.id is null or request_record.status not in ('submitted','under_review') then raise exception 'Demande non disponible pour examen.'; end if;
  old_status:=request_record.status;next_status:=p_decision;
  update public.subscription_cancellation_requests set status=next_status,reviewed_by=auth.uid(),review_note=trim(p_note),
    effective_at=case when p_decision='scheduled' and cancellation_type='immediate_closure' then now() else effective_at end,updated_at=now()
    where id=request_record.id returning * into request_record;
  insert into public.subscription_cancellation_events(cancellation_request_id,workspace_id,actor_id,event_type,previous_status,next_status,metadata)
  values(request_record.id,request_record.workspace_id,auth.uid(),'cancellation.reviewed',old_status,next_status,jsonb_build_object('note',trim(p_note),'effective_at',request_record.effective_at));
  return request_record;
end;
$$;

create or replace function public.apply_scheduled_subscription_cancellations()
returns integer language plpgsql security definer set search_path=public as $$
declare request_record public.subscription_cancellation_requests%rowtype; applied_count integer:=0;
begin
  for request_record in select * from public.subscription_cancellation_requests where status='scheduled' and effective_at is not null and effective_at<=now() for update
  loop
    update public.subscriptions set status='canceled',cancel_at_period_end=true,current_period_end=least(coalesce(current_period_end,now()),now()),updated_at=now() where id=request_record.subscription_id;
    update public.subscription_cancellation_requests set status='applied',updated_at=now() where id=request_record.id;
    insert into public.subscription_cancellation_events(cancellation_request_id,workspace_id,event_type,previous_status,next_status)
    values(request_record.id,request_record.workspace_id,'cancellation.applied','scheduled','applied');
    applied_count:=applied_count+1;
  end loop;
  return applied_count;
end;
$$;

-- Reserved for a future signed Jeko webhook or a controlled reconciliation job.
-- It applies only the access decision explicitly approved by the platform administrator.
create or replace function public.record_refund_provider_result(
  p_refund_request_id uuid,
  p_provider_refund_id text,
  p_provider_status text,
  p_completed boolean,
  p_failure_reason text default null,
  p_metadata jsonb default '{}'::jsonb
) returns public.refund_requests
language plpgsql security definer set search_path=public as $$
declare request_record public.refund_requests%rowtype; settings_record public.refund_provider_settings%rowtype; old_state text; next_state text; total_completed numeric(14,2); transaction_amount numeric(14,2); safe_failure_code text; safe_event_id text;
begin
  select * into request_record from public.refund_requests where id=p_refund_request_id for update;
  if request_record.id is null then raise exception 'Demande de remboursement introuvable.'; end if;
  select * into settings_record from public.refund_provider_settings where provider=request_record.provider;
  if settings_record.provider is null or not settings_record.provider_execution_enabled then raise exception 'L’exécution des remboursements par ce prestataire est désactivée.'; end if;
  if request_record.status='completed' and request_record.provider_refund_id=p_provider_refund_id then return request_record; end if;
  if request_record.status not in ('approved','provider_pending','failed') then raise exception 'Demande non autorisée pour une confirmation prestataire.'; end if;
  if p_completed and nullif(trim(coalesce(p_provider_refund_id,'')),'') is null then raise exception 'Identifiant de remboursement prestataire requis.'; end if;
  safe_event_id:=left(nullif(trim(coalesce(p_metadata->>'event_id','')),''),200);
  safe_failure_code:=left(coalesce(nullif(trim(p_metadata->>'reason_code'),''),'provider_error'),120);
  old_state:=request_record.status;
  next_state:=case when p_completed then 'completed' else 'failed' end;
  update public.refund_requests set status=next_state,provider_refund_id=left(p_provider_refund_id,200),provider_status=left(p_provider_status,120),
    provider_confirmed_at=case when p_completed then now() else provider_confirmed_at end,failure_reason=case when p_completed then null else safe_failure_code end,updated_at=now()
    where id=request_record.id returning * into request_record;
  insert into public.refund_events(refund_request_id,workspace_id,source,event_type,previous_status,next_status,metadata)
    values(request_record.id,request_record.workspace_id,'provider_webhook',case when p_completed then 'refund.provider_confirmed' else 'refund.provider_failed' end,old_state,next_state,
      jsonb_strip_nulls(jsonb_build_object('provider_refund_id',left(p_provider_refund_id,200),'provider_status',left(p_provider_status,120),'provider_event_id',safe_event_id,'provider_reason_code',case when p_completed then null else safe_failure_code end)));
  insert into public.refund_customer_messages(refund_request_id,workspace_id,recipient_id,template_key,subject,body)
  values(request_record.id,request_record.workspace_id,request_record.requested_by,case when p_completed then 'refund.completed' else 'refund.failed' end,
    case when p_completed then 'Remboursement confirmé' else 'Traitement du remboursement interrompu' end,
    case when p_completed then 'Le prestataire a confirmé le remboursement. L’effet validé sur votre abonnement est maintenant appliqué ou contrôlé.' else 'Le prestataire n’a pas confirmé le remboursement. Votre abonnement reste inchangé et Kavelyo examinera la situation.' end);
  if p_completed then
    select amount into transaction_amount from public.billing_transactions where id=request_record.billing_transaction_id;
    select coalesce(sum(approved_amount),0) into total_completed from public.refund_requests where billing_transaction_id=request_record.billing_transaction_id and status='completed';
    if total_completed>=transaction_amount then update public.billing_transactions set status='refunded',updated_at=now() where id=request_record.billing_transaction_id; end if;
    begin
      perform public.apply_confirmed_refund_subscription_effect(request_record.id);
    exception when others then
      update public.refund_requests set subscription_effect_status='failed',subscription_effect_error=left(sqlerrm,1000),updated_at=now() where id=request_record.id;
      insert into public.refund_events(refund_request_id,workspace_id,actor_id,source,event_type,previous_status,next_status,metadata)
        values(request_record.id,request_record.workspace_id,request_record.reviewed_by,'system','subscription.effect_failed','pending_confirmation','failed',jsonb_build_object('error',left(sqlerrm,1000)));
    end;
  end if;
  select * into request_record from public.refund_requests where id=request_record.id;
  return request_record;
end;
$$;

revoke all on function public.submit_refund_request(uuid,text,text,text),public.platform_admin_review_refund(uuid,text,text,text,numeric,text,text,integer),public.apply_confirmed_refund_subscription_effect(uuid),public.record_refund_provider_result(uuid,text,text,boolean,text,jsonb),public.submit_subscription_cancellation_request(uuid,text,text),public.withdraw_subscription_cancellation_request(uuid),public.platform_admin_review_cancellation(uuid,text,text),public.apply_scheduled_subscription_cancellations() from public,anon,authenticated;
grant execute on function public.submit_refund_request(uuid,text,text,text),public.platform_admin_review_refund(uuid,text,text,text,numeric,text,text,integer),public.submit_subscription_cancellation_request(uuid,text,text),public.withdraw_subscription_cancellation_request(uuid),public.platform_admin_review_cancellation(uuid,text,text) to authenticated;
grant execute on function public.apply_confirmed_refund_subscription_effect(uuid) to service_role;
grant execute on function public.record_refund_provider_result(uuid,text,text,boolean,text,jsonb) to service_role;
grant execute on function public.apply_scheduled_subscription_cancellations() to service_role;
