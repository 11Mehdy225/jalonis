-- Internal administrator access must not inflate commercial KPIs or show a trial expiry.
update public.workspaces w
set trial_ends_at=null, subscription_status='Actif', updated_at=now()
from public.platform_admins a
where a.user_id=w.created_by and a.active=true;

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
      'active_subscriptions',(select count(*) from public.subscriptions where status='active' and coalesce(provider,'')<>'platform_admin'),
      'paid_subscriptions',(select count(*) from public.subscriptions where status='active' and plan_code<>'discovery' and coalesce(provider,'') not in ('promotion','platform_admin')),
      'past_due',(select count(*) from public.subscriptions where status='past_due' and coalesce(provider,'')<>'platform_admin'),
      'expiring_7d',(select count(*) from public.subscriptions where status in ('active','trialing') and coalesce(provider,'')<>'platform_admin' and current_period_end between now() and now()+interval '7 days'),
      'conversion_rate',(select round(100.0*count(*) filter(where status='active' and plan_code<>'discovery' and coalesce(provider,'') not in ('promotion','platform_admin'))/nullif(count(*) filter(where coalesce(provider,'')<>'platform_admin'),0),1) from public.subscriptions),
      'mrr_xof',(select coalesce(sum(p.monthly_price_xof*greatest(1,s.seats)),0) from public.subscriptions s join public.plan_catalog p on p.code=s.plan_code where s.status='active' and s.plan_code<>'discovery' and coalesce(s.provider,'') not in ('promotion','platform_admin')),
      'revenue_30d_xof',(select coalesce(sum(amount),0) from public.billing_transactions where status='successful' and currency='XOF' and paid_at>=now()-interval '30 days'),
      'revenue_total_xof',(select coalesce(sum(amount),0) from public.billing_transactions where status='successful' and currency='XOF'),
      'trials',(select count(*) from public.subscriptions where status='trialing' and coalesce(provider,'')<>'platform_admin'),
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
