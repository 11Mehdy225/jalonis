import fs from 'node:fs'

const read=path=>fs.readFileSync(path,'utf8')
const migration=read('supabase/migrations/202612030002_productivity_suite.sql')
const app=read('src/App.jsx')
const cloud=read('src/services/cloudApi.js')
const preview=read('src/services/api.js')
const reports=read('src/features/reports/ReportCenter.jsx')
const automation=read('src/features/automation/AutomationCenter.jsx')
const search=read('src/features/search/GlobalSearchResults.jsx')
const emailWorker=read('supabase/functions/process-email-queue/index.ts')
const failures=[]
const expect=(condition,message)=>{if(!condition)failures.push(message)}

for(const marker of ['automation_rules','dashboard_layouts','report_schedules','workspace_search','run_task_automation_rules','queue_due_scheduled_reports'])expect(migration.includes(marker),`Migration incomplète : ${marker}`)
expect(migration.includes('public.can_access_project')&&migration.includes('public.can_manage_project'),'Les protections par projet sont incomplètes.')
expect(migration.includes("grant execute on function public.queue_due_scheduled_reports() to service_role"),'La file des rapports planifiés n’est pas réservée au serveur.')
for(const marker of ['search:','automations:','dashboard:','reportSchedules:'])expect(cloud.includes(marker)&&preview.includes(marker),`API cloud/aperçu incomplète : ${marker}`)
expect(app.includes("view==='automations'")&&app.includes('dashboard-layout-panel'),'Les écrans automatisations ou tableau de bord personnalisé ne sont pas raccordés.')
expect(app.includes("bulkUpdate({priority:")&&app.includes("bulkUpdate({assignee:")&&app.includes("bulkUpdate({due_date:"),'Les actions groupées ne couvrent pas priorité, responsable et échéance.')
expect(search.includes('row.entity_type')&&search.includes('api.search.global'),'La recherche globale ne consomme pas le contrat SQL.')
expect(preview.includes('for(const state of [memory])')&&!preview.includes('for(const state of previewMemories.values())'),'La recherche d’aperçu doit rester isolée à l’espace actif.')
expect(automation.includes('api.automations.create')&&automation.includes('trigger_event'),'Le constructeur de règles est incomplet.')
expect(reports.includes('api.reportSchedules.create')&&reports.includes('Rapports planifiés'),'La planification des rapports est absente.')
expect(migration.includes('report_body:=format')&&migration.includes('actual_cost'),'Le rapport planifié ne contient pas de synthèse chiffrée réelle.')
expect(emailWorker.includes("rpc('queue_due_scheduled_reports')"),'Le traitement périodique des rapports n’est pas relié au worker.')

if(failures.length){console.error('Suite productivité incomplète :');failures.forEach(item=>console.error(`- ${item}`));process.exit(1)}
console.log('Suite productivité validée : recherche, automatisations, tableau de bord et rapports planifiés.')
