-- Platform administrators need a permanent internal workspace to operate and test Kavelyo.
create or replace function public.protect_platform_admin_subscription()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
begin
  if exists(
    select 1
    from public.workspaces w
    join public.platform_admins a on a.user_id=w.created_by and a.active=true
    where w.id=new.workspace_id
  ) then
    new.plan_code:='business';
    new.status:='active';
    new.seats:=greatest(coalesce(new.seats,1),10);
    new.provider:='platform_admin';
    new.provider_customer_id:=null;
    new.provider_subscription_id:=null;
    new.current_period_start:=coalesce(new.current_period_start,now());
    new.current_period_end:=null;
    new.cancel_at_period_end:=false;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_platform_admin_subscription on public.subscriptions;
create trigger protect_platform_admin_subscription
before insert or update on public.subscriptions
for each row execute function public.protect_platform_admin_subscription();

update public.subscriptions s
set plan_code='business',
    status='active',
    seats=greatest(s.seats,10),
    provider='platform_admin',
    provider_customer_id=null,
    provider_subscription_id=null,
    current_period_start=coalesce(s.current_period_start,now()),
    current_period_end=null,
    cancel_at_period_end=false,
    updated_at=now()
from public.workspaces w
join public.platform_admins a on a.user_id=w.created_by and a.active=true
where w.id=s.workspace_id;

revoke all on function public.protect_platform_admin_subscription() from public,anon,authenticated;

