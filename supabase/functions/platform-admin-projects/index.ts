import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})

const chunks=<T>(rows:T[],size=100)=>Array.from({length:Math.ceil(rows.length/size)},(_,index)=>rows.slice(index*size,(index+1)*size))
const listFiles=async(client:any,bucket:string,prefix:string):Promise<string[]>=>{
  const paths:string[]=[]
  for(let offset=0;;offset+=1000){
    const {data,error}=await client.storage.from(bucket).list(prefix,{limit:1000,offset,sortBy:{column:'name',order:'asc'}})
    if(error)throw error
    const rows=data||[]
    for(const row of rows){
      const path=`${prefix}/${row.name}`
      if(row.id)paths.push(path)
      else paths.push(...await listFiles(client,bucket,path))
    }
    if(rows.length<1000)break
  }
  return paths
}

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors})
  try{
    const url=Deno.env.get('SUPABASE_URL'),serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anonKey=Deno.env.get('SUPABASE_ANON_KEY')
    if(!url||!serviceKey||!anonKey)return json({error:'Configuration serveur incomplète.'},503)
    const token=(request.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'')
    if(!token)return json({error:'Session requise.'},401)
    const service=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}})
    const caller=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}})
    const {data:{user}}=await caller.auth.getUser()
    if(!user)return json({error:'Session invalide.'},401)
    const {data:platformAdmin}=await service.from('platform_admins').select('user_id').eq('user_id',user.id).eq('active',true).maybeSingle()
    if(!platformAdmin)return json({error:'Accès réservé à l’administration Kavelyo.'},403)

    if(request.method==='GET'){
      const {data,error}=await caller.rpc('platform_admin_project_inventory')
      if(error)throw error
      if(data?.error)return json({error:data.error},403)
      return json({projects:data||[]})
    }

    if(request.method!=='POST')return json({error:'Méthode non autorisée.'},405)
    const body=await request.json()
    if(body.action!=='delete')return json({error:'Action inconnue.'},400)
    if(String(body.confirmation||'')!=='SUPPRIMER')return json({error:'Saisissez exactement SUPPRIMER pour confirmer.'},400)
    const projectId=String(body.project_id||'')
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId))return json({error:'Projet invalide.'},400)

    const {data:project,error:projectError}=await service.from('projects').select('id,workspace_id,name,code,logo_path').eq('id',projectId).maybeSingle()
    if(projectError)throw projectError
    if(!project)return json({error:'Projet introuvable ou déjà supprimé.'},404)

    const [{data:attachments,error:attachmentError},{data:documents,error:documentError},{data:inventory,error:inventoryError}]=await Promise.all([
      service.from('attachments').select('stored_path,size_bytes').eq('project_id',projectId),
      service.from('supplier_documents').select('stored_path').eq('project_id',projectId),
      caller.rpc('platform_admin_project_inventory')
    ])
    if(attachmentError)throw attachmentError
    if(documentError)throw documentError
    if(inventoryError)throw inventoryError
    const snapshot=(inventory||[]).find((row:any)=>row.id===projectId)||{id:project.id,name:project.name,code:project.code}
    const storedPaths=await listFiles(service,'workspace-files',`${project.workspace_id}/${project.id}`)
    const paths=[project.logo_path,...storedPaths,...(attachments||[]).map(row=>row.stored_path),...(documents||[]).map(row=>row.stored_path)].filter(Boolean)
    const uniquePaths=[...new Set(paths)] as string[]
    for(const batch of chunks(uniquePaths)){
      const {error}=await service.storage.from('workspace-files').remove(batch)
      if(error)throw new Error(`Suppression des fichiers interrompue : ${error.message}`)
    }

    const {error:deleteError}=await service.from('projects').delete().eq('id',projectId)
    if(deleteError)throw deleteError
    const {error:auditError}=await service.from('platform_admin_project_deletions').insert({
      project_id:project.id,workspace_id:project.workspace_id,project_name:project.name,project_code:project.code,
      deleted_by:user.id,data_summary:{...snapshot,deleted_file_count:uniquePaths.length}
    })
    if(auditError)throw auditError
    return json({ok:true,deleted_project:{id:project.id,name:project.name,code:project.code},deleted_file_count:uniquePaths.length})
  }catch(error){return json({error:error instanceof Error?error.message:'Suppression impossible.'},500)}
})
