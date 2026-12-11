alter table public.meetings
  add column if not exists status text,
  add column if not exists meeting_notes text,
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz;

update public.meetings
set status=case
  when meeting_date is not null and meeting_date<=now() then 'Terminée'
  else 'Planifiée'
end
where status is null;

alter table public.meetings alter column status set default 'Planifiée';
alter table public.meetings alter column status set not null;

do $$
begin
  if not exists(select 1 from pg_constraint where conname='meetings_status_check') then
    alter table public.meetings add constraint meetings_status_check check(status in ('Planifiée','En cours','Terminée','Annulée'));
  end if;
end $$;

create index if not exists meetings_project_status_idx on public.meetings(project_id,status,meeting_date);
