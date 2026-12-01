alter table public.profiles
  add column if not exists preferred_language text not null default 'fr';

alter table public.profiles
  drop constraint if exists profiles_preferred_language_check;

alter table public.profiles
  add constraint profiles_preferred_language_check
  check (preferred_language in ('fr','en'));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  new_workspace uuid;
  account_kind text;
  requested_name text;
  plan text;
  pending_invites integer;
  language_code text;
begin
  language_code:=case when lower(coalesce(new.raw_user_meta_data->>'preferred_language','fr'))='en' then 'en' else 'fr' end;
  insert into public.profiles(id,full_name,email,preferred_language)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email,language_code);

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

comment on column public.profiles.preferred_language is
  'Langue personnelle de l interface Kavelyo, conservée entre les sessions.';
