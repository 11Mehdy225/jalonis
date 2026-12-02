-- Require operational evidence before an incident can be declared resolved.
alter table public.platform_incidents
  add column if not exists root_cause text,
  add column if not exists corrective_action text,
  add column if not exists fix_reference text,
  add column if not exists verification_notes text,
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references public.profiles(id) on delete set null;

create index if not exists platform_incidents_resolved_idx
  on public.platform_incidents(status,resolved_at desc);
