const addDays=(value,days)=>{const date=value?new Date(`${value}T12:00:00`):new Date();date.setDate(date.getDate()+days);return date.toISOString().slice(0,10)}
const clean=(row,extra={})=>Object.fromEntries(Object.entries({...row,...extra}).filter(([key])=>!['id','project_id','created_at','updated_at','logo_path','logo_url'].includes(key)))
const shiftedDate=(value,sourceStart,targetStart)=>{if(!value||!sourceStart||!targetStart)return value||null;const delta=Math.round((new Date(`${value}T12:00:00`)-new Date(`${sourceStart}T12:00:00`))/86400000);return addDays(targetStart,delta)}

export const PROJECT_TEMPLATES=[
  {id:'blank',name:'Projet vide',description:'Démarrez avec un espace entièrement libre.',methodology:'Hybride'},
  {id:'predictive',name:'Projet prédictif',description:'Cadrage, planification, exécution et clôture.',methodology:'Prédictif'},
  {id:'scrum',name:'Produit Scrum',description:'Backlog initial, premier sprint et rituels.',methodology:'Scrum'},
  {id:'hybrid',name:'Transformation hybride',description:'Jalons directeurs et réalisation par sprints.',methodology:'Hybride'},
  {id:'audit',name:'Audit / Diagnostic',description:'Préparation, collecte, analyse et restitution.',methodology:'Prédictif'},
  {id:'supplier',name:'Projet avec fournisseurs',description:'Expression du besoin, consultation et suivi contractuel.',methodology:'Hybride'},
]

const task=(title,start,due,extra={})=>({title,status:'À faire',priority:'Moyenne',start_date:start,due_date:due,progress:0,...extra})

export async function seedProjectTemplate(templateId,project,api){
  if(!templateId||templateId==='blank')return
  const start=project.start_date||new Date().toISOString().slice(0,10)
  const definitions={
    predictive:[task('Cadrer le projet',start,addDays(start,7),{priority:'Haute',wbs_code:'1'}),task('Planifier les travaux',addDays(start,8),addDays(start,18),{wbs_code:'2'}),task('Exécuter le plan',addDays(start,19),addDays(start,55),{wbs_code:'3'}),task('Valider et clôturer',addDays(start,56),addDays(start,65),{priority:'Haute',wbs_code:'4',is_milestone:true})],
    hybrid:[task('Aligner la vision et les jalons',start,addDays(start,8),{priority:'Haute',wbs_code:'1'}),task('Préparer le backlog de réalisation',addDays(start,5),addDays(start,12),{wbs_code:'2'}),task('Piloter les lots et sprints',addDays(start,13),addDays(start,55),{wbs_code:'3'}),task('Déployer et mesurer les résultats',addDays(start,56),addDays(start,70),{wbs_code:'4',is_milestone:true})],
    audit:[task('Préparer la mission',start,addDays(start,5),{priority:'Haute',wbs_code:'1'}),task('Collecter les preuves',addDays(start,6),addDays(start,15),{wbs_code:'2'}),task('Analyser les constats',addDays(start,16),addDays(start,24),{wbs_code:'3'}),task('Restituer le rapport',addDays(start,25),addDays(start,30),{priority:'Haute',wbs_code:'4',is_milestone:true})],
    supplier:[task('Formaliser le besoin',start,addDays(start,7),{priority:'Haute',wbs_code:'1'}),task('Consulter les fournisseurs',addDays(start,8),addDays(start,20),{wbs_code:'2'}),task('Évaluer et contractualiser',addDays(start,21),addDays(start,32),{wbs_code:'3'}),task('Suivre les livrables',addDays(start,33),addDays(start,65),{wbs_code:'4'})],
  }
  if(templateId==='scrum'){
    const sprint=await api.entities.create('sprints',{project_id:project.id,name:'Sprint 1',goal:'Livrer un premier incrément utile',start_date:start,end_date:addDays(start,13),status:'Planifié',capacity_points:20})
    for(const [index,title] of ['Définir la vision produit','Identifier les premiers utilisateurs','Livrer le premier incrément','Recueillir les retours'].entries())await api.entities.create('backlog_items',{project_id:project.id,title,item_type:'User Story',priority:index<2?'Haute':'Moyenne',story_points:[3,5,8,3][index],status:'À faire',sprint_id:index>1?sprint.id:null,rank:index+1})
    await api.entities.create('action_items',{project_id:project.id,title:'Préparer le Sprint Planning',source_type:'Scrum',owner:project.manager||'',due_date:start,priority:'Haute',status:'À faire',progress:0})
    return
  }
  const created=[]
  for(const definition of definitions[templateId]||definitions.hybrid)created.push(await api.entities.create('tasks',{...definition,project_id:project.id}))
  for(let index=1;index<created.length;index++)await api.entities.create('task_dependencies',{project_id:project.id,task_id:created[index].id,predecessor_task_id:created[index-1].id,dependency_type:'FS',lag_days:0})
  await api.entities.create('risks',{project_id:project.id,title:templateId==='supplier'?'Retard ou défaillance fournisseur':'Dérive du délai cible',category:templateId==='supplier'?'Fournisseur':'Planning',probability:3,impact:4,owner:project.manager||'',response:'Définir les mesures préventives et le plan de repli.',status:'Ouvert',linked_task_id:created[1]?.id})
  await api.entities.create('action_items',{project_id:project.id,title:'Valider le cadrage de démarrage',source_type:'Modèle',source_label:PROJECT_TEMPLATES.find(item=>item.id===templateId)?.name,owner:project.manager||'',due_date:addDays(start,7),priority:'Haute',status:'À faire',progress:0,linked_task_id:created[0]?.id})
}

export function buildProjectTemplateSnapshot(project,entities){
  const tasks=(entities.tasks||[]).map(row=>clean(row,{_source_id:row.id,assignee:null,assignee_id:null,notes:null,status:'À faire',progress:0}))
  const sprints=(entities.sprints||[]).map(row=>clean(row,{_source_id:row.id,status:'Planifié',review_notes:null,retrospective_notes:null}))
  const backlog=(entities.backlog_items||[]).map(row=>clean(row,{_source_id:row.id,assignee:null,assignee_id:null,status:'Backlog'}))
  return {version:1,base_start:project.start_date||null,methodology:project.methodology||'Hybride',tasks,
    task_dependencies:(entities.task_dependencies||[]).map(row=>clean(row)),work_calendars:(entities.work_calendars||[]).map(row=>clean(row)),
    sprints,backlog_items:backlog,custom_fields:(entities.custom_fields||[]).map(row=>clean(row))}
}

export async function seedCustomProjectTemplate(snapshot,project,api){
  if(!snapshot)return
  const targetStart=project.start_date||new Date().toISOString().slice(0,10),sourceStart=snapshot.base_start
  const taskIds=new Map(),sprintIds=new Map(),backlogIds=new Map()
  for(const row of snapshot.tasks||[]){
    const sourceId=row._source_id,{_source_id,parent_task_id,predecessor_id,recurrence_source_id,...payload}=row
    const created=await api.entities.create('tasks',{...payload,project_id:project.id,start_date:shiftedDate(row.start_date,sourceStart,targetStart),due_date:shiftedDate(row.due_date,sourceStart,targetStart),baseline_start:null,baseline_end:null,actual_start:null,actual_end:null,parent_task_id:null,predecessor_id:null,recurrence_source_id:null})
    taskIds.set(sourceId,created.id)
  }
  for(const row of snapshot.tasks||[])if(row.parent_task_id&&taskIds.has(row.parent_task_id))await api.entities.update('tasks',taskIds.get(row._source_id),{parent_task_id:taskIds.get(row.parent_task_id)})
  for(const row of snapshot.task_dependencies||[])if(taskIds.has(row.task_id)&&taskIds.has(row.predecessor_task_id))await api.entities.create('task_dependencies',{...row,project_id:project.id,task_id:taskIds.get(row.task_id),predecessor_task_id:taskIds.get(row.predecessor_task_id)})
  for(const row of snapshot.work_calendars||[])await api.entities.create('work_calendars',{...row,project_id:project.id})
  for(const row of snapshot.sprints||[]){const {_source_id,...payload}=row;const created=await api.entities.create('sprints',{...payload,project_id:project.id,start_date:shiftedDate(row.start_date,sourceStart,targetStart),end_date:shiftedDate(row.end_date,sourceStart,targetStart)});sprintIds.set(_source_id,created.id)}
  for(const row of snapshot.backlog_items||[]){const {_source_id,sprint_id,parent_epic_id,linked_task_id,...payload}=row;const created=await api.entities.create('backlog_items',{...payload,project_id:project.id,sprint_id:sprintIds.get(sprint_id)||null,parent_epic_id:null,linked_task_id:taskIds.get(linked_task_id)||null,start_date:shiftedDate(row.start_date,sourceStart,targetStart),due_date:shiftedDate(row.due_date,sourceStart,targetStart)});backlogIds.set(_source_id,created.id)}
  for(const row of snapshot.backlog_items||[])if(row.parent_epic_id&&backlogIds.has(row.parent_epic_id))await api.entities.update('backlog_items',backlogIds.get(row._source_id),{parent_epic_id:backlogIds.get(row.parent_epic_id)})
  for(const row of snapshot.custom_fields||[])await api.entities.create('custom_fields',{...row,project_id:project.id})
}
