const text=value=>String(value??'').trim()
const lines=value=>Array.isArray(value)?value.map(text).filter(Boolean):text(value)?[text(value)]:[]

const allowedStatuses=new Set(['Terminée','En revue','En cours','À faire','Bloquée'])
const requiredArrays=['epics','user_stories','technical_tasks','risks']

export const handoffStatus=value=>({
  'Terminée':'Terminé',
  'En revue':'En revue',
  'En cours':'En cours',
  'À faire':'À faire',
  'Bloquée':'Bloqué',
}[text(value)]||'À faire')

export const handoffPriority=value=>({P0:'Critique',P1:'Haute',P2:'Moyenne',P3:'Faible'}[text(value).toUpperCase()]||'Moyenne')

export const handoffProgress=value=>{
  const explicit=Number(value?.progress_percent)
  if(Number.isFinite(explicit))return Math.max(0,Math.min(100,Math.round(explicit)))
  return handoffStatus(value?.status)==='Terminé'?100:handoffStatus(value?.status)==='En cours'?50:0
}

export const handoffReference=value=>text(value?.id)

export function parseKavelyoHandoff(input){
  const data=typeof input==='string'?JSON.parse(input):input
  if(!data||typeof data!=='object')throw new Error('Le fichier de transfert est vide ou invalide.')
  if(data.format!=='kavelyo-neutral-project-handoff')throw new Error('Ce fichier n’est pas un transfert de projet Codex/Kavelyo reconnu.')
  if(!data.project?.id||!data.project?.name)throw new Error('Le projet et son identifiant source sont obligatoires.')
  for(const key of requiredArrays)if(!Array.isArray(data[key]))throw new Error(`La section « ${key} » est absente du transfert.`)
  const all=[...data.epics,...data.user_stories,...data.technical_tasks,...data.risks,...(data.milestones||[]),...(data.questions_to_clarify||[]),...(data.known_anomalies||[])]
  const ids=all.map(handoffReference).filter(Boolean)
  if(new Set(ids).size!==ids.length)throw new Error('Le transfert contient des identifiants en double.')
  const epicIds=new Set(data.epics.map(handoffReference)),storyIds=new Set(data.user_stories.map(handoffReference))
  const invalidStory=data.user_stories.find(row=>!epicIds.has(text(row.epic_id)))
  if(invalidStory)throw new Error(`${invalidStory.id} ne référence aucun Epic valide.`)
  const invalidTask=data.technical_tasks.find(row=>!storyIds.has(text(row.user_story_id)))
  if(invalidTask)throw new Error(`${invalidTask.id} ne référence aucune User Story valide.`)
  const invalidStatus=[...data.epics,...data.user_stories,...data.technical_tasks].find(row=>!allowedStatuses.has(text(row.status)))
  if(invalidStatus)throw new Error(`${invalidStatus.id} utilise un statut non reconnu : ${invalidStatus.status}.`)
  return {
    data,
    prefix:text(data.project.id).split('-')[0]||'PROJET',
    stats:{
      epics:data.epics.length,
      stories:data.user_stories.length,
      tasks:data.technical_tasks.length,
      risks:data.risks.length,
      milestones:(data.milestones||[]).length,
      questions:(data.questions_to_clarify||[]).length,
      done:data.technical_tasks.filter(row=>handoffStatus(row.status)==='Terminé').length,
    },
  }
}

const section=(label,value)=>lines(value).length?`${label} :\n${lines(value).map(row=>`- ${row}`).join('\n')}`:''

export function handoffTrace(row,extra=[]){
  return [
    text(row.description),
    section('Périmètre',row.scope),
    section('Travail restant',row.remaining_work),
    section('Motif de blocage',row.blocking_reason),
    section('Justification du statut',row.status_justification),
    section('Preuves',row.evidence_ids),
    section('Points à vérifier',row.points_to_verify),
    ...extra,
    `Référence source : ${row.id}`,
  ].filter(Boolean).join('\n\n')
}

export const handoffList=value=>lines(value).map(row=>`• ${row}`).join('\n')
