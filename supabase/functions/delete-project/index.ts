import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { consumeRateLimit } from '../_shared/security.ts'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const chunks=<T>(rows:T[],size=100)=>Array.from({length:Math.ceil(rows.length/size)},(_,index)=>rows.slice(index*size,(index+1)*size))
const projectTables=['tasks','task_dependencies','work_calendars','risks','team','meetings','sprints','scrum_events','scrum_event_entries','backlog_items','attachments','suppliers','procurements','supplier_quotes','supplier_contracts','supplier_evaluations','supplier_documents','comments','activities','notifications','checklist_items','sprint_snapshots','time_entries','cost_entries','change_requests','issues','decisions','stakeholders','raci_assignments','conflicts','communication_plans','custom_fields','custom_field_values','project_links','action_items']

const listFiles=async(client:any,prefix:string):Promise<string[]>=>{
  const paths:string[]=[]
  for(let offset=0;;offset+=1000){
    const {data,error}=await client.storage.from('workspace-files').list(prefix,{limit:1000,offset,sortBy:{column:'name',order:'asc'}})
    if(error)throw error
    const rows=data||[]
    for(const row of rows){const path=`${prefix}/${row.name}`;if(row.id)paths.push(path);else paths.push(...await listFiles(client,path))}
    if(rows.length<1000)break
  }
  return paths
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors})
  if(request.method!=='POST')return json({error:'Méthode non autorisée.'},405)
  try{
    const url=Deno.env.get('SUPABASE_URL'),serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if(!url||!serviceKey)return json({error:'Configuration serveur incomplète.'},503)
    const token=(request.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'')
    const service=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}})
    const {data:{user}}=await service.auth.getUser(token)
    if(!user)return json({error:'Session invalide.'},401)
    if(!await consumeRateLimit(service,'project_delete',user.id,10,3600))return json({error:'Trop de demandes de suppression récentes. Réessayez plus tard.'},429)
    const body=await request.json(),projectId=String(body.project_id||''),action=String(body.action||'summary')
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId))return json({error:'Projet invalide.'},400)
    const {data:project,error:projectError}=await service.from('projects').select('id,workspace_id,name,code,logo_path').eq('id',projectId).maybeSingle()
    if(projectError)throw projectError
    if(!project)return json({error:'Projet introuvable ou déjà supprimé.'},404)
    const {data:membership}=await service.from('workspace_members').select('role,status').eq('workspace_id',project.workspace_id).eq('user_id',user.id).eq('status','Actif').maybeSingle()
    if(!membership||!['Propriétaire','Administrateur'].includes(membership.role))return json({error:'Seul un propriétaire ou administrateur de cet espace peut supprimer un projet.'},403)

    const countResults=await Promise.all(projectTables.map(async table=>{const {count,error}=await service.from(table).select('id',{count:'exact',head:true}).eq('project_id',projectId);if(error)throw error;return [table,count||0] as const}))
    const counts=Object.fromEntries(countResults),totalRecords=Object.values(counts).reduce((sum,value)=>sum+Number(value),0)
    const storedPaths=await listFiles(service,`${project.workspace_id}/${project.id}`)
    const summary={project_id:project.id,name:project.name,code:project.code,total_records:totalRecords,file_count:storedPaths.length,counts}
    if(action==='summary')return json(summary)
    if(action!=='delete')return json({error:'Action inconnue.'},400)
    if(String(body.confirmation||'')!=='SUPPRIMER')return json({error:'Saisissez exactement SUPPRIMER pour confirmer.'},400)

    for(const batch of chunks(storedPaths)){const {error}=await service.storage.from('workspace-files').remove(batch);if(error)throw new Error(`Suppression des fichiers interrompue : ${error.message}`)}
    const {error:deleteError}=await service.from('projects').delete().eq('id',project.id)
    if(deleteError)throw deleteError
    const {error:auditError}=await service.from('project_deletion_audit').insert({workspace_id:project.workspace_id,project_id:project.id,project_name:project.name,project_code:project.code,deleted_by:user.id,data_summary:summary})
    if(auditError)throw auditError
    return json({ok:true,deleted_project:{id:project.id,name:project.name},deleted_file_count:storedPaths.length})
  }catch(error){return json({error:error instanceof Error?error.message:'Suppression impossible.'},500)}
})
