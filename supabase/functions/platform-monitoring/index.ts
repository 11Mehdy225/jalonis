import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { consumeRateLimit, jwtAssuranceLevel } from '../_shared/security.ts'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors})
  const started=performance.now()
  try{
    const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if(!url||!key)return json({error:'Configuration serveur incomplète.'},503)
    const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),token=(request.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'')
    const {data:{user}}=await admin.auth.getUser(token)
    if(!user)return json({error:'Session invalide.'},401)
    if(jwtAssuranceLevel(token)!=='aal2')return json({error:'Double authentification administrateur requise.'},403)
    if(request.method==='POST'&&!await consumeRateLimit(admin,'admin_monitoring',user.id,60,60))return json({error:'Trop d’actions administratives. Patientez une minute.'},429)
    const {data:platformAdmin}=await admin.from('platform_admins').select('user_id').eq('user_id',user.id).eq('active',true).maybeSingle()
    if(!platformAdmin)return json({error:'Accès réservé à l’administration Kavelyo.'},403)
    if(request.method==='POST'){
      const body=await request.json()
      if(body.action==='record_backup_check'){
        const allowedScopes=new Set(['database','storage','project_export']),allowedStatuses=new Set(['passed','failed','pending'])
        if(!allowedScopes.has(body.scope)||!allowedStatuses.has(body.status))return json({error:'Contrôle de sauvegarde invalide.'},400)
        const status=String(body.status),environment=String(body.environment||'').trim(),backupReference=String(body.backup_reference||'').trim(),details=String(body.details||'').trim(),restoredRecords=Math.max(0,Number(body.restored_records)||0),durationMs=Math.max(0,Number(body.duration_ms)||0)
        if(!environment||!details)return json({error:'L’environnement et le constat détaillé sont obligatoires.'},400)
        if(status==='passed'&&(!backupReference||restoredRecords<1||durationMs<1))return json({error:'Une restauration réussie exige une référence, des données restaurées et une durée mesurée.'},400)
        const {data,error}=await admin.from('backup_verifications').insert({scope:body.scope,status,restore_tested:status==='passed',environment:environment.slice(0,120),backup_reference:backupReference.slice(0,300)||null,evidence_checksum:String(body.evidence_checksum||'').trim().slice(0,200)||null,restored_records:restoredRecords,duration_ms:durationMs,details:details.slice(0,1000),checked_by:user.id,next_due_at:new Date(Date.now()+7*86400000).toISOString()}).select().single()
        if(error)throw error
        const {data:health}=await admin.rpc('evaluate_backup_health')
        await admin.rpc('record_platform_admin_audit',{p_actor_id:user.id,p_action:'backup.verification.recorded',p_entity_type:'backup_verification',p_entity_id:data.id,p_justification:details.slice(0,1000),p_metadata:{scope:body.scope,status,environment:environment.slice(0,120),backup_reference:backupReference.slice(0,300)||null,restored_records:restoredRecords,duration_ms:durationMs}})
        return json({ok:true,backup_check:data,health})
      }
      const id=String(body.incident_id||''),status=String(body.status||''),allowed=new Set(['open','investigating','resolved','ignored'])
      if(!id||!allowed.has(status))return json({error:'Mise à jour invalide.'},400)
      const update:any={status}
      if(status==='investigating')update.assigned_to=user.id
      if(status==='resolved'){
        const rootCause=String(body.root_cause||'').trim(),correctiveAction=String(body.corrective_action||'').trim(),fixReference=String(body.fix_reference||'').trim(),verificationNotes=String(body.verification_notes||'').trim()
        if(!rootCause||!correctiveAction||!fixReference||!verificationNotes)return json({error:'La cause, la correction, la référence et la vérification sont obligatoires.'},400)
        Object.assign(update,{root_cause:rootCause.slice(0,2000),corrective_action:correctiveAction.slice(0,3000),fix_reference:fixReference.slice(0,500),verification_notes:verificationNotes.slice(0,2000),resolution:correctiveAction.slice(0,1000),assigned_to:user.id,resolved_by:user.id,resolved_at:new Date().toISOString()})
      }
      const {data,error}=await admin.from('platform_incidents').update(update).eq('id',id).select().single()
      if(error)throw error
      if(status==='resolved')await admin.rpc('queue_platform_incident_alert',{p_incident_id:data.id,p_alert_kind:'resolved',p_occurrence:Number(data.occurrence_count||1)})
      await admin.rpc('record_platform_admin_audit',{p_actor_id:user.id,p_action:`incident.${status}`,p_entity_type:'platform_incident',p_entity_id:data.id,p_justification:status==='resolved'?String(body.verification_notes||'').slice(0,1000):null,p_metadata:{severity:data.severity,fix_reference:data.fix_reference||null}})
      return json({ok:true,incident:data})
    }
    const since24=new Date(Date.now()-86400000).toISOString(),since7=new Date(Date.now()-7*86400000).toISOString()
    const [eventsResult,incidentsResult,transactionsResult,billingEventsResult,emailResult,whatsappResult,rateResult,backupResult,counts]=await Promise.all([
      admin.from('platform_telemetry').select('event_type,severity,user_id,source,route,message,created_at').gte('created_at',since7).order('created_at',{ascending:false}).limit(5000),
      admin.from('platform_incidents').select('*').order('last_seen_at',{ascending:false}).limit(100),
      admin.from('billing_transactions').select('status,provider,amount,currency,created_at').gte('created_at',since7),
      admin.from('billing_events').select('event_type,provider,created_at').gte('created_at',since7),
      admin.from('email_deliveries').select('status,created_at').gte('created_at',since7),
      admin.from('whatsapp_deliveries').select('status,created_at').gte('created_at',since7),
      admin.from('api_rate_limits').select('scope,request_count,updated_at').gte('updated_at',since24).order('request_count',{ascending:false}).limit(100),
      admin.from('backup_verifications').select('*').order('checked_at',{ascending:false}).limit(20),
      Promise.all([admin.from('profiles').select('id',{count:'exact',head:true}),admin.from('workspaces').select('id',{count:'exact',head:true}),admin.from('projects').select('id',{count:'exact',head:true})]),
    ])
    const events=eventsResult.data||[],last24=events.filter(row=>row.created_at>=since24),active24=new Set(last24.map(row=>row.user_id).filter(Boolean)).size,active7=new Set(events.map(row=>row.user_id).filter(Boolean)).size
    const topRoutes=Object.entries(events.filter(row=>row.event_type==='page_view'&&row.route).reduce((map:any,row:any)=>{map[row.route]=(map[row.route]||0)+1;return map},{})).sort((a:any,b:any)=>b[1]-a[1]).slice(0,8).map(([route,count])=>({route,count}))
    const errors24=last24.filter(row=>['client_error','api_error'].includes(row.event_type)).length,security24=last24.filter(row=>row.event_type==='security').length
    const transactions=transactionsResult.data||[],emails=emailResult.data||[],whatsapp=whatsappResult.data||[]
    const backupChecks=backupResult.data||[],scopes=['database','storage','project_export'],latestByScope=Object.fromEntries(scopes.map(scope=>[scope,backupChecks.find(row=>row.scope===scope)])),healthyScopes=scopes.filter(scope=>{const row=latestByScope[scope];return row?.status==='passed'&&row.restore_tested&&row.backup_reference&&Number(row.restored_records)>0&&Number(row.duration_ms)>0&&new Date(row.next_due_at)>new Date()})
    const services=[
      {id:'supabase',label:'Supabase',status:'operational',detail:`Base joignable · ${Math.round(performance.now()-started)} ms`},
      {id:'jeko',label:'Jèko',status:transactions.some(row=>row.status==='failed')?'degraded':'operational',detail:`${transactions.length} transaction(s) · ${(billingEventsResult.data||[]).length} événement(s) sur 7 j`},
      {id:'email',label:'E-mails',status:emails.some(row=>row.status==='failed')?'degraded':'operational',detail:`${emails.filter(row=>row.status==='sent').length} envoyé(s) · ${emails.filter(row=>row.status==='failed').length} échec(s)`},
      {id:'whatsapp',label:'WhatsApp',status:whatsapp.some(row=>row.status==='failed')?'degraded':'operational',detail:`${whatsapp.filter(row=>row.status==='sent').length} envoyé(s) · ${whatsapp.filter(row=>row.status==='failed').length} échec(s)`},
      {id:'backups',label:'Sauvegardes',status:healthyScopes.length===scopes.length?'operational':'degraded',detail:`${healthyScopes.length}/${scopes.length} restaurations contrôlées et valides`},
    ]
    return json({generated_at:new Date().toISOString(),metrics:{active_24h:active24,active_7d:active7,page_views_7d:events.filter(row=>row.event_type==='page_view').length,errors_24h:errors24,security_24h:security24,accounts:counts[0].count||0,workspaces:counts[1].count||0,projects:counts[2].count||0},services,backup_checks:backupChecks,top_routes:topRoutes,incidents:incidentsResult.data||[],recent_events:events.filter(row=>row.event_type!=='page_view').slice(0,40),security_signals:(rateResult.data||[]).filter(row=>Number(row.request_count)>5).slice(0,20)})
  }catch(error){return json({error:error instanceof Error?error.message:'Supervision indisponible.'},500)}
})
