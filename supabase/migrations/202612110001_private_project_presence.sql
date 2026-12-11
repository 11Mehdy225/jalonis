-- Private project presence. Only authenticated users who can access a project
-- may announce or receive presence for that project.
create or replace function public.can_access_project_presence_topic(target_topic text)
returns boolean
language sql
stable
security definer
set search_path=public
as $$
  select case
    when target_topic ~ '^project:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$'
      then public.can_access_project(substring(target_topic from 9)::uuid)
    else false
  end;
$$;

revoke all on function public.can_access_project_presence_topic(text) from public;
grant execute on function public.can_access_project_presence_topic(text) to authenticated;

drop policy if exists project_presence_receive on realtime.messages;
create policy project_presence_receive
on realtime.messages
for select
to authenticated
using (
  extension='presence'
  and public.can_access_project_presence_topic((select realtime.topic()))
);

drop policy if exists project_presence_send on realtime.messages;
create policy project_presence_send
on realtime.messages
for insert
to authenticated
with check (
  extension='presence'
  and public.can_access_project_presence_topic((select realtime.topic()))
);
