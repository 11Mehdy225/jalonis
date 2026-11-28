-- Thirty-day Discovery trial and priced training-partner promotions.
alter table public.workspaces
  alter column trial_ends_at set default (now() + interval '30 days');

alter table public.promotion_codes
  add column if not exists price_xof numeric(12,2) not null default 0
  check(price_xof>=0);

-- Existing permanent Discovery accounts receive a fresh 30-day transition window.
update public.subscriptions
set status='trialing',
    current_period_start=now(),
    current_period_end=now()+interval '30 days',
    cancel_at_period_end=true,
    updated_at=now()
where plan_code='discovery' and current_period_end is null;

update public.workspaces w
set subscription_status='Essai',
    trial_ends_at=s.current_period_end,
    updated_at=now()
from public.subscriptions s
where s.workspace_id=w.id and s.plan_code='discovery';

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  new_workspace uuid;
  account_kind text;
  requested_name text;
  plan text;
  pending_invites integer;
begin
  insert into public.profiles(id,full_name,email)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email);

  select count(*) into pending_invites from public.workspace_invitations
  where lower(email)=lower(new.email) and status='En attente' and expires_at>now();
  if pending_invites>0 then return new; end if;

  account_kind:=case when new.raw_user_meta_data->>'account_type'='Organisation' then 'Organisation' else 'Personnel' end;
  requested_name:=coalesce(nullif(new.raw_user_meta_data->>'workspace_name',''),case when account_kind='Organisation' then 'Mon organisation' else 'Espace personnel' end);
  plan:=case when account_kind='Organisation' then 'team' else 'discovery' end;
  insert into public.workspaces(name,slug,account_type,seat_limit,created_by,trial_ends_at)
  values(requested_name,lower(regexp_replace(requested_name,'[^a-zA-Z0-9]+','-','g'))||'-'||substr(new.id::text,1,8),account_kind,case when account_kind='Organisation' then 3 else 1 end,new.id,now()+interval '30 days')
  returning id into new_workspace;
  insert into public.workspace_members(workspace_id,user_id,role) values(new_workspace,new.id,'Propriétaire');
  insert into public.subscriptions(workspace_id,plan_code,status,seats,current_period_start,current_period_end,cancel_at_period_end)
  values(new_workspace,plan,'trialing',case when account_kind='Organisation' then 3 else 1 end,now(),now()+interval '30 days',true);
  return new;
end;
$$;

create or replace function public.workspace_subscription_write_allowed(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path=public
as $$
  select coalesce((
    select case
      when s.provider='promotion' then
        s.status in ('active','trialing') and s.current_period_end is not null and now()<=s.current_period_end
      when s.status in ('active','trialing') then
        s.current_period_end is null or now()<=s.current_period_end+interval '3 days'
      when s.status='past_due' then
        s.current_period_end is not null and now()<=s.current_period_end+interval '3 days'
      else false
    end
    from public.subscriptions s where s.workspace_id=target_workspace
  ),false)
$$;

drop function if exists public.platform_admin_create_promotion_code(text,text,integer,integer,timestamptz,text);
create or replace function public.platform_admin_create_promotion_code(
  p_code text,
  p_plan_code text,
  p_duration_days integer,
  p_max_redemptions integer default null,
  p_valid_until timestamptz default null,
  p_label text default null,
  p_price_xof numeric default 0
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  normalized_code text:=upper(trim(p_code));
  created_code public.promotion_codes%rowtype;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if normalized_code !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then
    raise exception 'Le code doit contenir 3 à 32 caractères : lettres, chiffres, tiret ou soulignement.';
  end if;
  if p_duration_days not between 1 and 730 then raise exception 'Durée invalide.'; end if;
  if p_max_redemptions is not null and p_max_redemptions<1 then raise exception 'Nombre d’utilisations invalide.'; end if;
  if coalesce(p_price_xof,0)<0 then raise exception 'Prix partenaire invalide.'; end if;
  if p_valid_until is not null and p_valid_until<=now() then raise exception 'La date de validité doit être future.'; end if;
  if not exists(select 1 from public.plan_catalog where code=p_plan_code and active=true and code<>'discovery') then
    raise exception 'Offre promotionnelle invalide.';
  end if;

  insert into public.promotion_codes(code,label,plan_code,duration_days,max_redemptions,valid_until,price_xof,created_by)
  values(normalized_code,nullif(trim(p_label),''),p_plan_code,p_duration_days,p_max_redemptions,p_valid_until,coalesce(p_price_xof,0),auth.uid())
  returning * into created_code;
  return to_jsonb(created_code);
end;
$$;

revoke all on function public.platform_admin_create_promotion_code(text,text,integer,integer,timestamptz,text,numeric) from public,anon;
grant execute on function public.platform_admin_create_promotion_code(text,text,integer,integer,timestamptz,text,numeric) to authenticated;

create or replace function public.platform_admin_dashboard()
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  select jsonb_build_object(
    'metrics',jsonb_build_object(
      'accounts',(select count(*) from public.profiles),
      'new_accounts_30d',(select count(*) from public.profiles where created_at>=now()-interval '30 days'),
      'workspaces',(select count(*) from public.workspaces),
      'active_members',(select count(*) from public.workspace_members where status='Actif'),
      'projects',(select count(*) from public.projects),
      'active_subscriptions',(select count(*) from public.subscriptions where status='active'),
      'paid_subscriptions',(select count(*) from public.subscriptions where status='active' and plan_code<>'discovery' and coalesce(provider,'')<>'promotion'),
      'past_due',(select count(*) from public.subscriptions where status='past_due'),
      'expiring_7d',(select count(*) from public.subscriptions where status in ('active','trialing') and current_period_end between now() and now()+interval '7 days'),
      'conversion_rate',(select round(100.0*count(*) filter(where status='active' and plan_code<>'discovery' and coalesce(provider,'')<>'promotion')/nullif(count(*),0),1) from public.subscriptions),
      'mrr_xof',(select coalesce(sum(p.monthly_price_xof*greatest(1,s.seats)),0) from public.subscriptions s join public.plan_catalog p on p.code=s.plan_code where s.status='active' and s.plan_code<>'discovery' and coalesce(s.provider,'')<>'promotion'),
      'revenue_30d_xof',(select coalesce(sum(amount),0) from public.billing_transactions where status='successful' and currency='XOF' and paid_at>=now()-interval '30 days'),
      'revenue_total_xof',(select coalesce(sum(amount),0) from public.billing_transactions where status='successful' and currency='XOF'),
      'trials',(select count(*) from public.subscriptions where status='trialing'),
      'pending_payments',(select count(*) from public.manual_payment_requests where status='pending'),
      'failed_payments',(select count(*) from public.billing_transactions where status='failed'),
      'active_promotions',(select count(*) from public.promotion_codes where active=true and (valid_until is null or valid_until>now())),
      'promotion_redemptions',(select count(*) from public.promotion_redemptions),
      'pending_emails',(select count(*) from public.email_deliveries where status='pending'),
      'failed_emails',(select count(*) from public.email_deliveries where status='failed'),
      'pending_whatsapp',(select count(*) from public.whatsapp_deliveries where status='pending'),
      'failed_whatsapp',(select count(*) from public.whatsapp_deliveries where status='failed')
    ),
    'workspaces',coalesce((select jsonb_agg(row_to_json(items)::jsonb order by items.created_at desc) from (
      select w.id,w.name,w.account_type,w.subscription_plan,w.subscription_status,w.seat_limit,w.trial_ends_at,w.created_at,
        p.full_name as owner_name,p.email as owner_email,s.plan_code,s.status as subscription_status_code,s.seats,s.current_period_end,s.provider,
        (select count(*) from public.workspace_members m where m.workspace_id=w.id and m.status='Actif') as member_count,
        (select count(*) from public.projects pr where pr.workspace_id=w.id) as project_count
      from public.workspaces w left join public.profiles p on p.id=w.created_by left join public.subscriptions s on s.workspace_id=w.id
      order by w.created_at desc limit 250
    ) items),'[]'::jsonb),
    'promotion_codes',coalesce((select jsonb_agg(row_to_json(pc)::jsonb order by pc.created_at desc) from (
      select c.id,c.code,c.label,c.plan_code,c.duration_days,c.price_xof,c.max_redemptions,c.valid_until,c.active,c.created_at,
        (select count(*) from public.promotion_redemptions r where r.promotion_code_id=c.id) as redemption_count
      from public.promotion_codes c order by c.created_at desc limit 100
    ) pc),'[]'::jsonb),
    'channels',coalesce((select jsonb_agg(row_to_json(c)::jsonb order by c.channel) from public.notification_channel_settings c),'[]'::jsonb),
    'recent_failures',coalesce((select jsonb_agg(row_to_json(f)::jsonb order by f.created_at desc) from (
      select id,workspace_id,provider,plan_code,amount,currency,status,created_at from public.billing_transactions where status='failed' order by created_at desc limit 50
    ) f),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.process_subscription_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  subscription_record record;
  owner_record record;
  days_remaining integer;
  reminder_stage text;
  reminder_subject text;
  reminder_body text;
  queued_count integer:=0;
  overdue_count integer:=0;
begin
  update public.subscriptions
  set status='past_due',updated_at=now()
  where coalesce(provider,'')<>'promotion'
    and status in ('active','trialing')
    and current_period_end is not null
    and current_period_end<now();
  get diagnostics overdue_count=row_count;

  for subscription_record in
    select s.id,s.workspace_id,s.plan_code,s.status,s.current_period_end,w.name as workspace_name
    from public.subscriptions s join public.workspaces w on w.id=s.workspace_id
    where coalesce(s.provider,'')<>'promotion'
      and s.status in ('active','trialing','past_due')
      and s.current_period_end is not null
  loop
    days_remaining:=floor(extract(epoch from (subscription_record.current_period_end-now()))/86400)::integer;
    reminder_stage:=case
      when days_remaining between 4 and 7 then 'j7'
      when days_remaining between 1 and 3 then 'j3'
      when days_remaining=0 then 'echeance'
      when days_remaining between -2 and -1 then 'grace'
      when days_remaining<=-3 then 'lecture_seule'
      else null
    end;
    if reminder_stage is null then continue; end if;

    reminder_subject:=case reminder_stage
      when 'j7' then 'Kavelyo · Accès à renouveler dans 7 jours'
      when 'j3' then 'Kavelyo · Accès à renouveler bientôt'
      when 'echeance' then 'Kavelyo · Fin de votre période d’accès'
      when 'grace' then 'Kavelyo · Délai de grâce en cours'
      else 'Kavelyo · Espace passé en lecture seule'
    end;
    reminder_body:=case reminder_stage
      when 'j7' then 'L’accès de l’espace « '||subscription_record.workspace_name||' » arrive à échéance. Choisissez votre forfait depuis Espace & accès.'
      when 'j3' then 'Il reste moins de trois jours avant l’échéance de l’espace « '||subscription_record.workspace_name||' ».'
      when 'echeance' then 'Votre période d’accès arrive à échéance aujourd’hui. Choisissez une offre pour continuer à modifier vos projets.'
      when 'grace' then 'Le délai de grâce de trois jours est en cours. Vos données restent accessibles et un paiement réactive immédiatement l’espace.'
      else 'L’espace « '||subscription_record.workspace_name||' » est maintenant en lecture seule. Vos données restent accessibles ; choisissez une offre pour reprendre les modifications.'
    end;

    for owner_record in
      select p.id from public.workspace_members wm join public.profiles p on p.id=wm.user_id
      where wm.workspace_id=subscription_record.workspace_id
        and wm.role='Propriétaire' and wm.status='Actif' and p.notify_email=true
    loop
      insert into public.email_deliveries(recipient_id,email_type,dedupe_key,subject,template_data)
      values(owner_record.id,'notification',
        'subscription:'||subscription_record.id::text||':'||subscription_record.current_period_end::date::text||':'||reminder_stage,
        reminder_subject,
        jsonb_build_object('title',reminder_subject,'body',reminder_body,'event_type','subscription.lifecycle','workspace_id',subscription_record.workspace_id))
      on conflict(dedupe_key) do nothing;
      if found then queued_count:=queued_count+1; end if;
    end loop;
  end loop;
  return jsonb_build_object('ok',true,'past_due',overdue_count,'emails_queued',queued_count,'processed_at',now());
end;
$$;

revoke all on function public.process_subscription_lifecycle() from public,anon,authenticated;
grant execute on function public.process_subscription_lifecycle() to service_role;
