-- Partner training sessions, named learner seats and automatic access activation.
create table public.training_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  contact_name text,
  contact_email text,
  contact_phone text,
  active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.training_partners(id) on delete cascade,
  name text not null,
  code text not null unique,
  plan_code text not null default 'personal_pro' references public.plan_catalog(code),
  start_date date not null,
  end_date date not null,
  seat_limit integer not null check(seat_limit>0),
  price_per_learner_xof numeric(12,2) not null default 15000 check(price_per_learner_xof>=0),
  status text not null default 'draft' check(status in ('draft','open','closed','completed')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(end_date>=start_date)
);

create table public.training_enrollments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  email text not null,
  full_name text,
  invite_token uuid not null default gen_random_uuid() unique,
  status text not null default 'invited' check(status in ('invited','activated','expired','cancelled')),
  user_id uuid references public.profiles(id) on delete set null,
  workspace_id uuid references public.workspaces(id) on delete set null,
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index training_enrollment_session_email_unique on public.training_enrollments(session_id,lower(email));
create index training_session_partner_idx on public.training_sessions(partner_id,created_at desc);
create index training_enrollment_session_idx on public.training_enrollments(session_id,status);

create trigger training_partners_updated_at before update on public.training_partners for each row execute function public.set_updated_at();
create trigger training_sessions_updated_at before update on public.training_sessions for each row execute function public.set_updated_at();
create trigger training_enrollments_updated_at before update on public.training_enrollments for each row execute function public.set_updated_at();

alter table public.training_partners enable row level security;
alter table public.training_sessions enable row level security;
alter table public.training_enrollments enable row level security;

create policy training_partners_admin_read on public.training_partners for select using(public.is_platform_admin());
create policy training_sessions_admin_read on public.training_sessions for select using(public.is_platform_admin());
create policy training_enrollments_admin_or_learner_read on public.training_enrollments for select
  using(public.is_platform_admin() or user_id=auth.uid());

create or replace function public.platform_admin_create_training_partner(
  p_name text,
  p_code text,
  p_contact_name text default null,
  p_contact_email text default null,
  p_contact_phone text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare partner public.training_partners%rowtype; normalized_code text:=upper(trim(p_code));
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if length(trim(p_name))<2 then raise exception 'Le nom du partenaire est requis.'; end if;
  if normalized_code !~ '^[A-Z0-9][A-Z0-9_-]{1,15}$' then raise exception 'Le code partenaire doit contenir 2 à 16 caractères.'; end if;
  if nullif(trim(p_contact_email),'') is not null and trim(p_contact_email) !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Adresse e-mail de contact invalide.'; end if;
  insert into public.training_partners(name,code,contact_name,contact_email,contact_phone,created_by)
  values(trim(p_name),normalized_code,nullif(trim(p_contact_name),''),lower(nullif(trim(p_contact_email),'')),nullif(trim(p_contact_phone),''),auth.uid())
  returning * into partner;
  return to_jsonb(partner);
end;
$$;

create or replace function public.platform_admin_create_training_session(
  p_partner_id uuid,
  p_name text,
  p_code text,
  p_start_date date,
  p_end_date date,
  p_seat_limit integer,
  p_price_per_learner_xof numeric default 15000,
  p_plan_code text default 'personal_pro'
) returns jsonb language plpgsql security definer set search_path=public as $$
declare training_session public.training_sessions%rowtype; normalized_code text:=upper(trim(p_code));
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if not exists(select 1 from public.training_partners where id=p_partner_id and active=true) then raise exception 'Partenaire introuvable ou inactif.'; end if;
  if length(trim(p_name))<2 then raise exception 'Le nom de la session est requis.'; end if;
  if normalized_code !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then raise exception 'Le code de session doit contenir 3 à 32 caractères.'; end if;
  if p_end_date<p_start_date then raise exception 'La date de fin doit suivre la date de début.'; end if;
  if p_seat_limit<1 then raise exception 'Le nombre de places doit être positif.'; end if;
  if coalesce(p_price_per_learner_xof,0)<0 then raise exception 'Prix par apprenant invalide.'; end if;
  if not exists(select 1 from public.plan_catalog where code=p_plan_code and active=true and code<>'discovery') then raise exception 'Forfait de formation invalide.'; end if;
  insert into public.training_sessions(partner_id,name,code,plan_code,start_date,end_date,seat_limit,price_per_learner_xof,status,created_by)
  values(p_partner_id,trim(p_name),normalized_code,p_plan_code,p_start_date,p_end_date,p_seat_limit,coalesce(p_price_per_learner_xof,0),'draft',auth.uid())
  returning * into training_session;
  return to_jsonb(training_session);
end;
$$;

create or replace function public.platform_admin_add_training_learners(
  p_session_id uuid,
  p_learners jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  session_record public.training_sessions%rowtype;
  learner jsonb;
  learner_email text;
  learner_name text;
  existing_count integer;
  added_count integer:=0;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  select * into session_record from public.training_sessions where id=p_session_id for update;
  if not found then raise exception 'Session introuvable.'; end if;
  if session_record.status not in ('draft','open') then raise exception 'Cette session n’accepte plus de nouveaux apprenants.'; end if;
  if jsonb_typeof(p_learners)<>'array' then raise exception 'La liste des apprenants est invalide.'; end if;
  if jsonb_array_length(p_learners)<1 then raise exception 'Ajoutez au moins un apprenant.'; end if;
  select count(*) into existing_count from public.training_enrollments where session_id=p_session_id and status<>'cancelled';
  for learner in select value from jsonb_array_elements(p_learners)
  loop
    learner_email:=lower(trim(learner->>'email'));
    learner_name:=nullif(trim(learner->>'full_name'),'');
    if learner_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Adresse e-mail invalide : %',learner_email; end if;
    if not exists(select 1 from public.training_enrollments where session_id=p_session_id and lower(email)=learner_email and status<>'cancelled') then
      if existing_count>=session_record.seat_limit then raise exception 'Le nombre de places de la session serait dépassé.'; end if;
      existing_count:=existing_count+1;
    end if;
    insert into public.training_enrollments(session_id,email,full_name,expires_at)
    values(p_session_id,learner_email,learner_name,(session_record.end_date+1)::timestamp)
    on conflict(session_id,(lower(email))) do update set full_name=coalesce(excluded.full_name,public.training_enrollments.full_name),status=case when public.training_enrollments.status='cancelled' then 'invited' else public.training_enrollments.status end,updated_at=now();
    added_count:=added_count+1;
  end loop;
  return jsonb_build_object('ok',true,'processed',added_count,'session_id',p_session_id);
end;
$$;

create or replace function public.platform_admin_set_training_session_status(p_session_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare updated_session public.training_sessions%rowtype;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  if p_status not in ('draft','open','closed','completed') then raise exception 'Statut de session invalide.'; end if;
  update public.training_sessions set status=p_status where id=p_session_id returning * into updated_session;
  if not found then raise exception 'Session introuvable.'; end if;
  return to_jsonb(updated_session);
end;
$$;

create or replace function public.platform_admin_training_overview()
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Administrateur Kavelyo requis.'; end if;
  select jsonb_build_object(
    'metrics',jsonb_build_object(
      'partners',(select count(*) from public.training_partners where active=true),
      'sessions',(select count(*) from public.training_sessions),
      'open_sessions',(select count(*) from public.training_sessions where status='open'),
      'learners',(select count(*) from public.training_enrollments where status<>'cancelled'),
      'activated',(select count(*) from public.training_enrollments where status='activated')
    ),
    'partners',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from public.training_partners p),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.start_date desc) from (
      select ts.*,tp.name partner_name,tp.code partner_code,
        count(te.id) filter(where te.status<>'cancelled')::integer learner_count,
        count(te.id) filter(where te.status='activated')::integer activated_count,
        ts.seat_limit-count(te.id) filter(where te.status<>'cancelled')::integer remaining_seats
      from public.training_sessions ts join public.training_partners tp on tp.id=ts.partner_id
      left join public.training_enrollments te on te.session_id=ts.id
      group by ts.id,tp.name,tp.code
    ) s),'[]'::jsonb),
    'enrollments',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc) from (
      select te.*,ts.code session_code,ts.name session_name,tp.name partner_name
      from public.training_enrollments te join public.training_sessions ts on ts.id=te.session_id
      join public.training_partners tp on tp.id=ts.partner_id
      order by te.created_at desc limit 500
    ) e),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.activate_training_invitation(p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  enrollment_record record;
  profile_record public.profiles%rowtype;
  training_workspace uuid;
  access_end timestamptz;
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  select te.*,ts.name session_name,ts.code session_code,ts.plan_code,ts.start_date,ts.end_date,ts.status session_status,tp.name partner_name
  into enrollment_record
  from public.training_enrollments te join public.training_sessions ts on ts.id=te.session_id
  join public.training_partners tp on tp.id=ts.partner_id
  where te.invite_token=p_token for update of te;
  if not found then raise exception 'Invitation de formation introuvable.'; end if;
  select * into profile_record from public.profiles where id=auth.uid();
  if profile_record.id is null or coalesce(lower(profile_record.email),'')<>lower(enrollment_record.email) then raise exception 'Connectez-vous avec l’adresse e-mail autorisée pour cette formation.'; end if;
  if enrollment_record.session_status<>'open' then raise exception 'Cette session de formation n’est pas ouverte.'; end if;
  access_end:=(enrollment_record.end_date+1)::timestamp;
  if access_end<=now() then
    update public.training_enrollments set status='expired' where id=enrollment_record.id;
    raise exception 'Cette session de formation est terminée.';
  end if;
  if enrollment_record.status='activated' and enrollment_record.workspace_id is not null then
    return jsonb_build_object('ok',true,'workspace_id',enrollment_record.workspace_id,'session_name',enrollment_record.session_name,'already_activated',true);
  end if;
  if enrollment_record.status<>'invited' then raise exception 'Cette invitation n’est plus disponible.'; end if;

  insert into public.workspaces(name,slug,account_type,subscription_plan,subscription_status,seat_limit,trial_ends_at,created_by)
  values('Formation '||enrollment_record.partner_name||' · '||enrollment_record.session_name,
    'formation-'||lower(regexp_replace(enrollment_record.session_code,'[^a-zA-Z0-9]+','-','g'))||'-'||substr(auth.uid()::text,1,8),
    'Personnel','Personnel Pro','Actif',1,access_end,auth.uid()) returning id into training_workspace;
  insert into public.workspace_members(workspace_id,user_id,role) values(training_workspace,auth.uid(),'Propriétaire');
  insert into public.subscriptions(workspace_id,plan_code,status,seats,provider,provider_subscription_id,current_period_start,current_period_end,cancel_at_period_end)
  values(training_workspace,enrollment_record.plan_code,'active',1,'training_partner',enrollment_record.id::text,enrollment_record.start_date::timestamp,access_end,true);
  update public.training_enrollments set status='activated',user_id=auth.uid(),workspace_id=training_workspace,activated_at=now(),expires_at=access_end where id=enrollment_record.id;
  return jsonb_build_object('ok',true,'workspace_id',training_workspace,'session_name',enrollment_record.session_name,'expires_at',access_end);
end;
$$;

create or replace function public.workspace_subscription_write_allowed(target_workspace uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select case
    when s.provider in ('promotion','training_partner') then s.status in ('active','trialing') and s.current_period_start<=now() and s.current_period_end is not null and now()<=s.current_period_end
    when s.status in ('active','trialing') then s.current_period_end is null or now()<=s.current_period_end+interval '3 days'
    when s.status='past_due' then s.current_period_end is not null and now()<=s.current_period_end+interval '3 days'
    else false end from public.subscriptions s where s.workspace_id=target_workspace),false)
$$;

revoke all on function public.platform_admin_create_training_partner(text,text,text,text,text) from public,anon;
revoke all on function public.platform_admin_create_training_session(uuid,text,text,date,date,integer,numeric,text) from public,anon;
revoke all on function public.platform_admin_add_training_learners(uuid,jsonb) from public,anon;
revoke all on function public.platform_admin_set_training_session_status(uuid,text) from public,anon;
revoke all on function public.platform_admin_training_overview() from public,anon;
revoke all on function public.activate_training_invitation(uuid) from public,anon;
grant execute on function public.platform_admin_create_training_partner(text,text,text,text,text) to authenticated;
grant execute on function public.platform_admin_create_training_session(uuid,text,text,date,date,integer,numeric,text) to authenticated;
grant execute on function public.platform_admin_add_training_learners(uuid,jsonb) to authenticated;
grant execute on function public.platform_admin_set_training_session_status(uuid,text) to authenticated;
grant execute on function public.platform_admin_training_overview() to authenticated;
grant execute on function public.activate_training_invitation(uuid) to authenticated;
