import {handoffPriority,handoffProgress,handoffStatus,parseKavelyoHandoff} from '../src/services/kavelyoHandoff.js'

const assert=(condition,message)=>{if(!condition)throw new Error(message)}
const source={format:'kavelyo-neutral-project-handoff',schema_version:'1.0',project:{id:'KOR-PROJECT-001',name:'KÔR'},epics:[{id:'KOR-EPIC-001',status:'En cours'}],user_stories:[{id:'KOR-US-001',epic_id:'KOR-EPIC-001',status:'Terminée'}],technical_tasks:[{id:'KOR-TASK-001',user_story_id:'KOR-US-001',status:'Terminée',progress_percent:100}],risks:[{id:'KOR-RISK-001'}],questions_to_clarify:[{id:'KOR-Q-001'}]}
const parsed=parseKavelyoHandoff(JSON.stringify(source))
assert(parsed.prefix==='KOR','Le préfixe source est incorrect.')
assert(parsed.stats.epics===1&&parsed.stats.stories===1&&parsed.stats.tasks===1&&parsed.stats.done===1,'Les compteurs du transfert sont incorrects.')
assert(handoffStatus('Terminée')==='Terminé'&&handoffStatus('Bloquée')==='Bloqué','La conversion des statuts est incorrecte.')
assert(handoffPriority('P0')==='Critique'&&handoffPriority('P2')==='Moyenne','La conversion des priorités est incorrecte.')
assert(handoffProgress(source.technical_tasks[0])===100,'La progression explicite est incorrecte.')
let rejected=false
try{parseKavelyoHandoff({...source,user_stories:[{id:'KOR-US-001',epic_id:'KOR-EPIC-999',status:'À faire'}]})}catch{rejected=true}
assert(rejected,'Une User Story sans Epic valide doit être refusée.')
console.log('Transfert Codex/Kavelyo validé : format, hiérarchie, statuts, priorités et progression.')
