import assert from 'node:assert/strict'
import fs from 'node:fs'

const read=name=>fs.readFileSync(new URL(`../${name}`,import.meta.url),'utf8')
const initial=read('supabase/migrations/202611190001_initial_saas.sql')
const invitations=read('supabase/migrations/202611220015_invitation_onboarding.sql')
const events=read('supabase/migrations/202611200003_collaboration_events.sql')
const mentions=read('supabase/migrations/202611220012_member_mentions.sql')
const realtime=read('supabase/migrations/202611220021_full_project_realtime.sql')
const workspaceRealtime=read('supabase/migrations/202612090001_workspace_realtime_coverage.sql')
const projectPresence=read('supabase/migrations/202612110001_private_project_presence.sql')
const cloudApi=read('src/services/cloudApi.js')
const app=read('src/App.jsx')
const inviteFunction=read('supabase/functions/invite-member/index.ts')

for(const policy of ['membership_member_select','membership_admin_insert','membership_admin_update','membership_admin_delete']){
  assert(initial.includes(policy),`Politique de collaboration absente : ${policy}`)
}
assert(invitations.includes('accept_my_invitations'),'L’acceptation automatique des invitations est absente.')
assert(inviteFunction.includes("['Propriétaire','Administrateur','Chef de projet']"),'Les rôles autorisés à inviter ont changé.')
assert(inviteFunction.includes("status:'Actif'"),'Un membre existant ne rejoint pas immédiatement l’espace.')

for(const table of ['comments','activities','notifications']){
  assert(events.includes(`supabase_realtime add table public.${table}`),`${table} n’est pas publié en temps réel.`)
}
for(const table of ['tasks','backlog_items','sprints','comments','activities','notifications']){
  assert(realtime.includes(`'${table}'`),`${table} n’est pas couvert par la publication collaborative complète.`)
  assert(cloudApi.includes(`'${table}'`),`${table} n’est pas écouté par l’application.`)
}
assert(mentions.includes('mentioned_user_ids'),'Les mentions @membre ne sont pas enregistrées.')
assert(app.includes("event_type:isMentioned?'mention.created':'comment.created'"),'Les notifications de discussion et de mention ne sont pas générées.')
assert(cloudApi.includes("realtimeRow(payload)?.project_id===projectId"),'L’écoute temps réel n’est pas isolée par projet côté client.')
for(const table of ['workspace_members','workspace_invitations','subscriptions','billing_transactions','refund_requests','subscription_cancellation_requests','manual_payment_requests','automation_rules','report_schedules','project_members']){
  assert(workspaceRealtime.includes(`'${table}'`),`${table} n’est pas publié dans la couverture temps réel étendue.`)
}
assert(cloudApi.includes('subscribeWorkspace')&&cloudApi.includes("realtimeRow(payload)?.workspace_id===workspaceId"),"L'espace de travail n'est pas synchronisé en temps réel.")
assert(!cloudApi.includes("filter:`project_id=eq.${projectId}`")&&!cloudApi.includes("filter:`workspace_id=eq.${workspaceId}`"),'Les filtres serveur silencieux ne doivent pas être réintroduits.')
assert(cloudApi.includes('subscribeAdministration'),'La console administrateur ne reçoit pas les événements temps réel.')
assert(app.includes('realtimeState')&&app.includes('La resynchronisation a échoué.'),'La reconnexion ne déclenche pas de resynchronisation contrôlée.')
assert(cloudApi.includes('subscribeProjectPresence'),'La présence collaborative par projet est absente.')
assert(cloudApi.includes("supabase.channel(`project:${projectId}`,{config:{private:true,presence:{key:user.id}}})"),'Le canal de présence projet doit rester privé.')
assert(cloudApi.includes("user_id:user.id,full_name:user.full_name||'Membre',role:user.role||'Membre',online_at"),'La présence ne publie pas le profil minimal attendu.')
assert(!cloudApi.includes('channel.track({user_id:user.id,email'),'La présence ne doit jamais exposer une adresse e-mail.')
assert(projectPresence.includes('project_presence_receive')&&projectPresence.includes('project_presence_send'),'Les politiques de présence privées sont absentes.')
assert(projectPresence.includes('public.can_access_project_presence_topic'),'Le canal de présence ne vérifie pas l’accès au projet.')
assert(app.includes('project-presence')&&app.includes("'en ligne'"),'La présence collaborative n’est pas visible dans l’interface.')

console.log('Collaboration validée : rôles, invitations, isolation, mentions, notifications, espaces, administration, présence privée et reconnexion temps réel.')
