import assert from 'node:assert/strict'
import fs from 'node:fs'

const read=name=>fs.readFileSync(new URL(`../${name}`,import.meta.url),'utf8')
const migration=read('supabase/migrations/202611280001_discovery_trial_and_training_offers.sql')
const adminMigration=read('supabase/migrations/202611300001_platform_admin_permanent_access.sql')
const adminMetricsMigration=read('supabase/migrations/202611300002_admin_metrics_and_workspace_cleanup.sql')
const app=read('src/App.jsx')
const auth=read('src/features/auth/AuthGate.jsx')
const workspace=read('src/features/workspace/WorkspaceView.jsx')
const createWorkspace=read('supabase/functions/create-workspace/index.ts')

assert(migration.includes("interval '30 days'"),'L’essai Découverte doit durer 30 jours.')
assert(!migration.includes('permanent free plan'),'Découverte ne doit plus être une offre gratuite permanente.')
assert(migration.includes("interval '3 days'"),'Le délai de grâce de trois jours est absent.')
assert(migration.includes('workspace_subscription_write_allowed'),'Le verrou serveur en lecture seule est absent.')
assert(migration.includes('process_subscription_lifecycle'),'Le traitement automatique des échéances est absent.')
for(const marker of ['protect_platform_admin_subscription','provider:=\'platform_admin\'','current_period_end:=null','cancel_at_period_end:=false'])assert(adminMigration.includes(marker),`Accès administrateur permanent incomplet : ${marker}`)
for(const marker of ['trial_ends_at=null',"not in ('promotion','platform_admin')","coalesce(provider,'')<>'platform_admin'"])assert(adminMetricsMigration.includes(marker),`Nettoyage de l’accès administrateur incomplet : ${marker}`)
assert(app.includes("subscription.provider==='platform_admin'"),'L’interface peut encore afficher une fausse échéance au compte administrateur.')
assert(migration.includes("'j7'")&&migration.includes("'j3'")&&migration.includes("'lecture_seule'"),'Les rappels d’échéance sont incomplets.')
assert(auth.includes('Gratuit pendant 30 jours')&&auth.includes('Puis Personnel Pro'),'Le tarif public Découverte doit annoncer clairement la conversion payante.')
assert(workspace.includes('minLength="3"')&&workspace.includes('EX. ATC'),'Le code partenaire ATC doit être accepté dans l’espace client.')
assert(createWorkspace.includes('30*86400000'),'Les espaces créés depuis l’application doivent recevoir 30 jours d’essai.')
assert(app.includes('Espace en lecture seule'),'L’interface ne signale pas le verrouillage de l’espace.')

console.log('Abonnements validés : essai Découverte de 30 jours, conversion payante, rappels et lecture seule.')
