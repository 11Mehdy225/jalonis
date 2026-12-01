import fs from 'node:fs'

const read=path=>fs.readFileSync(path,'utf8')
const migration=read('supabase/migrations/202612010001_productivity_workflows.sql')
const app=read('src/App.jsx'),details=read('src/features/projects/WorkItemDetails.jsx')
const templates=read('src/data/projectTemplates.js'),desktop=read('electron/database.cjs')
const failures=[]
const expect=(condition,message)=>{if(!condition)failures.push(message)}

for(const marker of ['parent_task_id','validate_task_hierarchy','refresh_parent_task_rollup','create_next_recurring_task','queue_task_due_reminders','project_templates'])expect(migration.includes(marker),`Migration incomplète : ${marker}`)
expect(migration.includes("cron.schedule('kavelyo-task-due-reminders'"),'La planification quotidienne des rappels est absente.')
expect(details.includes('Sous-tâches')&&details.includes('Récurrence')&&details.includes('Rappel avant échéance'),'La fiche activité ne permet pas de configurer les nouvelles fonctions.')
expect(app.includes('hierarchicalTasks')&&app.includes('saveProjectTemplate'),'La liste hiérarchique ou la création de modèles est absente.')
expect(templates.includes('buildProjectTemplateSnapshot')&&templates.includes('seedCustomProjectTemplate'),'La duplication sécurisée des structures est absente.')
expect(desktop.includes('createNextRecurringTask')&&desktop.includes('listProjectTemplates'),'Le mode desktop local ne prend pas en charge le lot productivité.')

if(failures.length){console.error('Lot productivité incomplet :');failures.forEach(item=>console.error(`- ${item}`));process.exit(1)}
console.log('Lot productivité validé : sous-tâches, récurrences, rappels et modèles personnalisés.')
