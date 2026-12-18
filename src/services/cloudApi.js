import { supabase } from './supabase'

let cachedWorkspaceId = null
let cachedUserId = null
const realtimeProjectTables=['tasks','task_dependencies','work_calendars','risks','team','meetings','sprints','scrum_events','scrum_event_entries','backlog_items','attachments','suppliers','procurements','supplier_quotes','supplier_contracts','supplier_evaluations','supplier_documents','comments','activities','notifications','checklist_items','sprint_snapshots','time_entries','cost_entries','change_requests','issues','decisions','stakeholders','raci_assignments','conflicts','communication_plans','custom_fields','custom_field_values','project_links','action_items','automation_rules','report_schedules','project_members','document_pages','document_versions','document_links','document_reviews','document_templates','document_page_permissions','document_edit_locks','document_audit_log']
const realtimeWorkspaceTables=['projects','workspace_members','workspace_invitations','subscriptions','billing_transactions','refund_requests','subscription_cancellation_requests','manual_payment_requests']
const realtimeAdministrationTables=['workspaces','workspace_members','projects','subscriptions','billing_transactions','refund_requests','subscription_cancellation_requests','manual_payment_requests','promotion_codes','training_partners','training_sessions','training_enrollments','platform_incidents','audit_log','privacy_requests','backup_verifications']
const realtimeRow=payload=>payload?.new&&Object.keys(payload.new).length?payload.new:payload?.old

const unwrap = ({ data, error }) => {
  if (error) throw error
  return data
}

const optional = (request, fallback=[]) => request.then(({data,error}) => error ? fallback : (data ?? fallback))
const PROJECT_FIELDS=new Set(['name','code','description','sponsor','manager','objective','success_criteria','start_date','end_date','budget','status','health','methodology','product_goal','definition_done','theme_color','logo_path','currency','access_mode'])
const projectPayload=data=>{const next=Object.fromEntries(Object.entries(data||{}).filter(([key,value])=>PROJECT_FIELDS.has(key)&&value!==undefined));for(const key of ['start_date','end_date'])if(key in next)next[key]=next[key]||null;if('budget' in next)next.budget=next.budget===''||next.budget==null?0:Number(next.budget);return next}
const MiB=1024*1024
const imageRules={maxBytes:8*MiB,extensions:['png','jpg','jpeg','webp','gif'],mimeTypes:['image/png','image/jpeg','image/webp','image/gif']}
const documentRules={maxBytes:25*MiB,extensions:['pdf','doc','docx','xls','xlsx','ppt','pptx','csv','png','jpg','jpeg','webp'],mimeTypes:['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/csv','text/plain','image/png','image/jpeg','image/webp']}
const fileExtension=file=>String(file.name||'').split('.').pop()?.toLowerCase()||''
const startsWithBytes=(bytes,signature)=>signature.every((value,index)=>bytes[index]===value)
const ascii=(bytes,start,length)=>String.fromCharCode(...bytes.slice(start,start+length))

async function validateFile(file,rules,label='fichier'){
  if(!(file instanceof File)||!file.size)throw new Error(`Le ${label} est vide ou invalide.`)
  if(file.size>rules.maxBytes)throw new Error(`Le ${label} dépasse la taille maximale de ${Math.round(rules.maxBytes/MiB)} Mo.`)
  const extension=fileExtension(file)
  const mime=String(file.type||'').toLowerCase()
  if(!rules.extensions.includes(extension))throw new Error(`Le format .${extension||'?'} n’est pas autorisé.`)
  if(mime&&!rules.mimeTypes.includes(mime))throw new Error(`Le type de ${label} n’est pas autorisé.`)
  const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer())
  const signatures={
    png:startsWithBytes(bytes,[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
    jpg:startsWithBytes(bytes,[0xff,0xd8,0xff]),jpeg:startsWithBytes(bytes,[0xff,0xd8,0xff]),
    gif:ascii(bytes,0,4)==='GIF8',
    webp:ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP',
    pdf:ascii(bytes,0,4)==='%PDF',
    doc:startsWithBytes(bytes,[0xd0,0xcf,0x11,0xe0]),xls:startsWithBytes(bytes,[0xd0,0xcf,0x11,0xe0]),ppt:startsWithBytes(bytes,[0xd0,0xcf,0x11,0xe0]),
    docx:startsWithBytes(bytes,[0x50,0x4b,0x03,0x04]),xlsx:startsWithBytes(bytes,[0x50,0x4b,0x03,0x04]),pptx:startsWithBytes(bytes,[0x50,0x4b,0x03,0x04]),
    csv:true,
  }
  if(!signatures[extension])throw new Error(`Le contenu du ${label} ne correspond pas à son extension.`)
  return file
}

async function currentUser() {
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  return data.user
}

async function workspaceId() {
  const user = await currentUser()
  if (cachedWorkspaceId&&cachedUserId===user.id) return cachedWorkspaceId
  const storageKey=`kavelyo-workspace:${user.id}`
  const legacyStorageKey=`jalonis-workspace:${user.id}`
  const preferred=localStorage.getItem(storageKey)||localStorage.getItem(legacyStorageKey)
  if(preferred&&!localStorage.getItem(storageKey))localStorage.setItem(storageKey,preferred)
  if(preferred){
    const membership=unwrap(await supabase.from('workspace_members').select('workspace_id').eq('workspace_id',preferred).eq('user_id',user.id).eq('status','Actif').maybeSingle())
    if(membership){cachedWorkspaceId=preferred;cachedUserId=user.id;return preferred}
    localStorage.removeItem(storageKey);localStorage.removeItem(legacyStorageKey)
  }
  const rows = unwrap(await supabase.from('workspace_members').select('workspace_id,created_at').eq('user_id', user.id).eq('status', 'Actif').order('created_at',{ascending:false}).limit(1))
  if (!rows[0]) throw new Error("Aucun espace de travail actif n’est associé à ce compte")
  cachedWorkspaceId = rows[0].workspace_id
  cachedUserId = user.id
  localStorage.setItem(storageKey,cachedWorkspaceId)
  return cachedWorkspaceId
}

async function listWorkspaces(){
  const user=await currentUser()
  const memberships=unwrap(await supabase.from('workspace_members').select('workspace_id,role,status,created_at').eq('user_id',user.id).eq('status','Actif').order('created_at'))
  if(!memberships.length)return []
  const ids=memberships.map(item=>item.workspace_id)
  const [spaces,projects]=await Promise.all([
    supabase.from('workspaces').select('*').in('id',ids).then(unwrap),
    supabase.from('projects').select('workspace_id').in('workspace_id',ids).then(unwrap),
  ])
  return memberships.map(membership=>({...spaces.find(space=>space.id===membership.workspace_id),role:membership.role,project_count:projects.filter(project=>project.workspace_id===membership.workspace_id).length})).filter(space=>space.id)
}

async function selectWorkspace(id){
  const user=await currentUser()
  const membership=unwrap(await supabase.from('workspace_members').select('workspace_id').eq('workspace_id',id).eq('user_id',user.id).eq('status','Actif').maybeSingle())
  if(!membership)throw new Error("Vous n’avez pas accès à cet espace de travail.")
  cachedWorkspaceId=id;cachedUserId=user.id;localStorage.setItem(`kavelyo-workspace:${user.id}`,id)
  return workspaceState()
}

async function workspaceState() {
  const id = await workspaceId()
  const user=await currentUser()
  const [workspace, memberships, invitations, subscription, plans, projectCount, projectCreationCount, billingTransactions, refundRequests, refundMessages, cancellationRequests, paymentMethods, manualPrices, manualRequests, platformAdmin, onlineProvider, providerPrices] = await Promise.all([
    supabase.from('workspaces').select('*').eq('id', id).single().then(unwrap),
    supabase.from('workspace_members').select('*').eq('workspace_id', id).order('created_at').then(unwrap),
    supabase.from('workspace_invitations').select('*').eq('workspace_id', id).eq('status', 'En attente').gt('expires_at',new Date().toISOString()).order('created_at').then(unwrap),
    supabase.from('subscriptions').select('*').eq('workspace_id', id).maybeSingle().then(unwrap),
    supabase.from('plan_catalog').select('*').eq('active', true).order('monthly_price_eur').then(unwrap),
    supabase.from('projects').select('id',{count:'exact',head:true}).eq('workspace_id',id).then(({count,error})=>{if(error)throw error;return count||0}),
    optional(supabase.from('workspace_project_creations').select('id',{count:'exact',head:true}).eq('workspace_id',id).then(result=>({...result,data:result.count||0})),0),
    supabase.from('billing_transactions').select('*').eq('workspace_id',id).order('created_at',{ascending:false}).limit(8).then(unwrap),
    optional(supabase.from('refund_requests').select('*').eq('workspace_id',id).order('created_at',{ascending:false}).limit(20)),
    optional(supabase.from('refund_customer_messages').select('*').eq('workspace_id',id).order('created_at',{ascending:false}).limit(100)),
    optional(supabase.from('subscription_cancellation_requests').select('*').eq('workspace_id',id).order('created_at',{ascending:false}).limit(20)),
    optional(supabase.from('manual_payment_methods').select('*').eq('active',true).order('sort_order')),
    optional(supabase.from('manual_plan_prices').select('*').eq('active',true)),
    optional(supabase.from('manual_payment_requests').select('*,manual_payment_methods(name,channel),plan_catalog(name)').eq('workspace_id',id).order('created_at',{ascending:false}).limit(8)),
    optional(supabase.from('platform_admins').select('user_id').eq('user_id',user.id).eq('active',true).maybeSingle(),null),
    optional(supabase.from('billing_provider_settings').select('provider,display_name,payment_method,currency').eq('active',true).maybeSingle(),null),
    optional(supabase.from('provider_plan_prices').select('*').eq('active',true)),
  ])
  const profileIds = memberships.map(item => item.user_id)
  const profiles = profileIds.length ? unwrap(await supabase.from('profiles').select('*').in('id', profileIds)) : []
  const members = memberships.map(membership => ({
    ...profiles.find(profile => profile.id === membership.user_id),
    membership_id: membership.id,
    role: membership.role,
    membership_status: membership.status,
  }))
  invitations.forEach(invitation => members.push({
    id: `invitation-${invitation.id}`,
    membership_id: `invitation-${invitation.id}`,
    full_name: invitation.full_name || invitation.email,
    email: invitation.email,
    phone: invitation.phone,
    role: invitation.role,
    membership_status: 'Invitation en attente',
    notify_email: 1,
    notify_whatsapp: 0,
    invitation: true,
  }))
  let platformRequests=[],platformAlerts=[]
  if(platformAdmin){
    [platformRequests,platformAlerts]=await Promise.all([
      optional(supabase.from('manual_payment_requests').select('*,manual_payment_methods(name,channel),plan_catalog(name),workspaces(name)').eq('status','pending').order('created_at').limit(100)),
      optional(supabase.from('platform_alerts').select('*').eq('recipient_id',user.id).order('created_at',{ascending:false}).limit(50)),
    ])
  }
  const refundRows=refundRequests.map(request=>({...request,customer_message:refundMessages.find(message=>message.refund_request_id===request.id)?.body||null}))
  return { workspace, subscription, plans, billing_transactions: billingTransactions, refund_requests: refundRows, cancellation_requests: cancellationRequests, billing_available: true, automatic_billing_available: Boolean(onlineProvider), billing_provider: onlineProvider, provider_plan_prices: providerPrices.filter(price=>price.provider===onlineProvider?.provider), manual_payment_methods: paymentMethods, manual_plan_prices: manualPrices, manual_payment_requests: manualRequests, is_platform_admin: Boolean(platformAdmin), platform_payment_requests: platformRequests, platform_alerts: platformAlerts, usage: { projects: projectCount, project_creations: Math.max(projectCount,Number(projectCreationCount||0)) }, members, current_user: members.find(member => member.id === user.id) || null }
}

async function listProjects() {
  const id = await workspaceId()
  const projects = unwrap(await supabase.from('projects').select('*').eq('workspace_id', id).order('updated_at', { ascending: false }))
  if (!projects.length) return []
  const ids = projects.map(project => project.id)
  const [tasks, risks] = await Promise.all([
    supabase.from('tasks').select('project_id,progress,status').in('project_id', ids).then(unwrap),
    supabase.from('risks').select('project_id,status').in('project_id', ids).then(unwrap),
  ])
  const hydrated = await Promise.all(projects.map(async project => {
    const projectTasks = tasks.filter(task => task.project_id === project.id)
    let logo_url = null
    if (project.logo_path) {
      const signed = unwrap(await supabase.storage.from('workspace-files').createSignedUrl(project.logo_path, 3600))
      logo_url = signed.signedUrl
    }
    return {
      ...project,
      logo_url,
      task_count: projectTasks.length,
      progress: projectTasks.length ? Math.round(projectTasks.reduce((sum, task) => sum + Number(task.progress || 0), 0) / projectTasks.length) : 0,
      open_risks: risks.filter(risk => risk.project_id === project.id && risk.status !== 'Fermé').length,
    }
  }))
  return hydrated
}

async function selectFile(accept='') {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] || null)
    input.click()
  })
}

async function selectImages(multiple=true) {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif'
    input.multiple = multiple
    input.onchange = () => resolve([...input.files || []])
    input.click()
  })
}

export const cloudApi = {
  admin: {
    dashboard: async () => unwrap(await supabase.rpc('platform_admin_dashboard')),
    readiness: async () => {const {data,error}=await supabase.functions.invoke('platform-readiness');if(error)throw error;return data},
    monitoring: async () => {const {data,error}=await supabase.functions.invoke('platform-monitoring',{method:'GET'});if(error)throw error;return data},
    manageIncident: async payload => {const {data,error}=await supabase.functions.invoke('platform-monitoring',{body:payload});if(error)throw error;return data},
    audit: async () => unwrap(await supabase.rpc('platform_admin_audit_feed',{p_limit:1000})),
    alerts: async () => {const user=await currentUser();return unwrap(await supabase.from('platform_alerts').select('*').eq('recipient_id',user.id).order('created_at',{ascending:false}).limit(50))},
    readAlert: async id => unwrap(await supabase.from('platform_alerts').update({is_read:true}).eq('id',id).select().single()),
    privacyRequests: async () => unwrap(await supabase.from('privacy_requests').select('*').order('requested_at',{ascending:false}).limit(250)),
    managePrivacyRequest: async payload => {const {data,error}=await supabase.functions.invoke('privacy-operations',{body:payload});if(error){let message=error.message;try{message=(await error.context?.json())?.error||message}catch{}throw new Error(message)}return data},
    refunds: async () => optional(supabase.from('refund_requests').select('*,workspaces(name),billing_transactions(tx_ref,provider,amount,currency,paid_at)').order('created_at',{ascending:false}).limit(250)),
    reviewRefund: async data => unwrap(await supabase.rpc('platform_admin_review_refund',data)),
    reviewCancellation: async data => unwrap(await supabase.rpc('platform_admin_review_cancellation',data)),
    manageSubscription: async data => unwrap(await supabase.rpc('platform_admin_manage_subscription',data)),
    createPromotionCode: async data => unwrap(await supabase.rpc('platform_admin_create_promotion_code',data)),
    setPromotionCodeActive: async data => unwrap(await supabase.rpc('platform_admin_set_promotion_code_active',data)),
    trainingOverview: async () => unwrap(await supabase.rpc('platform_admin_training_overview')),
    createTrainingPartner: async data => unwrap(await supabase.rpc('platform_admin_create_training_partner',data)),
    createTrainingSession: async data => unwrap(await supabase.rpc('platform_admin_create_training_session',data)),
    addTrainingLearners: async data => unwrap(await supabase.rpc('platform_admin_add_training_learners',data)),
    setTrainingSessionStatus: async data => unwrap(await supabase.rpc('platform_admin_set_training_session_status',data)),
    updateChannel: async (channel,data) => {
      const user=await currentUser()
      return unwrap(await supabase.from('notification_channel_settings').update({...data,updated_by:user.id,last_checked_at:new Date().toISOString()}).eq('channel',channel).select().single())
    },
  },
  privacy: {
    list: async () => unwrap(await supabase.from('privacy_requests').select('*').order('requested_at',{ascending:false})),
    export: async () => unwrap(await supabase.rpc('export_my_personal_data')),
    submit: async data => unwrap(await supabase.rpc('submit_privacy_request',{p_request_type:data.request_type,p_details:data.details||null})),
    cancel: async id => unwrap(await supabase.rpc('cancel_privacy_request',{p_request_id:id})),
  },
  assistant: {
    analyze: async (projectId, question) => {
      const {data,error}=await supabase.functions.invoke('project-assistant',{body:{project_id:projectId,question}})
      if(error){let message=data?.error||error.message||"Impossible d’analyser le projet";try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(data?.error)throw new Error(data.error)
      return data
    },
  },
  billing: {
    submitRefundRequest: async data => unwrap(await supabase.rpc('submit_refund_request',data)),
    submitCancellationRequest: async data => unwrap(await supabase.rpc('submit_subscription_cancellation_request',data)),
    withdrawCancellationRequest: async id => unwrap(await supabase.rpc('withdraw_subscription_cancellation_request',{p_cancellation_request_id:id})),
    redeemPromotionCode: async code => {
      const id=await workspaceId()
      const result=unwrap(await supabase.rpc('redeem_promotion_code',{p_workspace_id:id,p_code:code}))
      return {...result,workspace:await workspaceState()}
    },
    createCheckout: async data => {
      const id=await workspaceId()
      const provider=String(data.provider||'jeko')
      const functionName=provider==='flutterwave'?'create-billing-checkout':'create-jeko-checkout'
      const {data:result,error}=await supabase.functions.invoke(functionName,{body:{...data,workspace_id:id}})
      if(error){let message=result?.error||error.message||'Impossible de préparer le paiement';try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(result?.error)throw new Error(result.error)
      return result
    },
    submitManual: async data => {
      const id=await workspaceId()
      const {data:result,error}=await supabase.functions.invoke('submit-manual-payment',{body:{...data,workspace_id:id}})
      if(error){let message=result?.error||error.message||'Impossible de transmettre le paiement';try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(result?.error)throw new Error(result.error)
      return {...result,workspace:await workspaceState()}
    },
    reviewManual: async data => {
      const {data:result,error}=await supabase.functions.invoke('review-manual-payment',{body:data})
      if(error){let message=result?.error||error.message||'Impossible de traiter le paiement';try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(result?.error)throw new Error(result.error)
      return {...result,workspace:await workspaceState()}
    },
  },
  realtime: {
    subscribeProjectPresence: (projectId, user, onPresence, onStatus) => {
      const channel=supabase.channel(`project:${projectId}`,{config:{private:true,presence:{key:user.id}}})
      const publishPresence=()=>{
        const people=Object.values(channel.presenceState()||{}).flat().reduce((rows,presence)=>{
          if(!presence?.user_id||rows.some(row=>row.user_id===presence.user_id))return rows
          rows.push({user_id:presence.user_id,full_name:presence.full_name||'Membre',role:presence.role||'Membre',online_at:presence.online_at})
          return rows
        },[])
        onPresence?.(people)
      }
      channel.on('presence',{event:'sync'},publishPresence)
      channel.on('presence',{event:'join'},publishPresence)
      channel.on('presence',{event:'leave'},publishPresence)
      channel.subscribe(status=>{
        onStatus?.(status)
        if(status==='SUBSCRIBED')channel.track({user_id:user.id,full_name:user.full_name||'Membre',role:user.role||'Membre',online_at:new Date().toISOString()})
      })
      return () => { supabase.removeChannel(channel) }
    },
    subscribeProject: (projectId, onChange, onStatus) => {
      const channel=supabase.channel(`project-${projectId}-${crypto.randomUUID()}`)
      realtimeProjectTables.forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table},payload=>{
        if(realtimeRow(payload)?.project_id===projectId)onChange?.({table,payload})
      }))
      channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'projects'},payload=>{
        if(realtimeRow(payload)?.id===projectId)onChange?.({table:'projects',payload})
      })
      channel.subscribe(status=>onStatus?.(status))
      return () => { supabase.removeChannel(channel) }
    },
    subscribeWorkspace: (workspaceId, onChange, onStatus) => {
      const channel=supabase.channel(`workspace-${workspaceId}-${crypto.randomUUID()}`)
      realtimeWorkspaceTables.forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table},payload=>{
        if(realtimeRow(payload)?.workspace_id===workspaceId)onChange?.({table,payload})
      }))
      channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'workspaces'},payload=>{
        if(realtimeRow(payload)?.id===workspaceId)onChange?.({table:'workspaces',payload})
      })
      channel.subscribe(status=>onStatus?.(status))
      return () => { supabase.removeChannel(channel) }
    },
    subscribeAdministration: (onChange, onStatus) => {
      const channel=supabase.channel(`administration-${crypto.randomUUID()}`)
      realtimeAdministrationTables.forEach(table=>channel.on('postgres_changes',{event:'*',schema:'public',table},payload=>onChange?.({table,payload})))
      channel.subscribe(status=>onStatus?.(status))
      return () => { supabase.removeChannel(channel) }
    },
    subscribePlatformAlerts: (userId,onChange) => {
      const channel=supabase.channel(`platform-alerts-${userId}-${crypto.randomUUID()}`)
      channel.on('postgres_changes',{event:'*',schema:'public',table:'platform_alerts'},payload=>{
        if(realtimeRow(payload)?.recipient_id===userId)onChange?.(payload)
      })
      channel.subscribe()
      return () => { supabase.removeChannel(channel) }
    },
  },
  workspace: {
    get: workspaceState,
    list: listWorkspaces,
    select: selectWorkspace,
    create: async data => {
      const {data:result,error}=await supabase.functions.invoke('create-workspace',{body:data})
      if(error){let message=result?.error||error.message||"Impossible de créer cet espace";try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(result?.error)throw new Error(result.error)
      return selectWorkspace(result.workspace_id)
    },
    updateProfile: async data => {
      const user=await currentUser(),allowed=['full_name','phone','job_title','timezone','preferred_language']
      const profile=Object.fromEntries(Object.entries(data).filter(([key])=>allowed.includes(key)))
      unwrap(await supabase.from('profiles').update(profile).eq('id',user.id))
      return workspaceState()
    },
    update: async data => {
      const id = await workspaceId()
      unwrap(await supabase.from('workspaces').update({ name: data.name, account_type: data.account_type }).eq('id', id))
      return workspaceState()
    },
    invite: async data => {
      const id = await workspaceId()
      const {data:result,error}=await supabase.functions.invoke('invite-member',{body:{...data,workspace_id:id}})
      if(error){let message=result?.error||error.message||"Impossible d’envoyer l’invitation";try{const details=await error.context?.json();message=details?.error||message}catch{}throw new Error(message)}
      if(result?.error)throw new Error(result.error)
      return {...await workspaceState(),invite_result:result}
    },
    removeMember: async membershipId => {
      if (String(membershipId).startsWith('invitation-')) {
        unwrap(await supabase.from('workspace_invitations').delete().eq('id', String(membershipId).replace('invitation-', '')))
      } else {
        unwrap(await supabase.from('workspace_members').delete().eq('id', membershipId).neq('role', 'Propriétaire'))
      }
      return workspaceState()
    },
    updateMemberRole: async (membershipId, role) => {
      if (String(membershipId).startsWith('invitation-')) unwrap(await supabase.from('workspace_invitations').update({ role }).eq('id', String(membershipId).replace('invitation-', '')))
      else unwrap(await supabase.from('workspace_members').update({ role }).eq('id', membershipId).neq('role', 'Propriétaire'))
      return workspaceState()
    },
    updatePreferences: async data => {
      const user = await currentUser()
      const allowed = ['phone','notify_email','notify_whatsapp','notify_in_app','notify_assignments','notify_status_changes','notify_comments','daily_digest','quiet_start','quiet_end']
      const preferences = Object.fromEntries(Object.entries(data).filter(([key]) => allowed.includes(key)))
      unwrap(await supabase.from('profiles').update(preferences).eq('id', user.id))
      return workspaceState()
    },
  },
  projects: {
    list: listProjects,
    deletionSummary: async projectId => {const {data,error}=await supabase.functions.invoke('delete-project',{body:{action:'summary',project_id:projectId}});if(error){let message=error.message;try{message=(await error.context?.json())?.error||message}catch{}throw new Error(message)}if(data?.error)throw new Error(data.error);return data},
    remove: async (projectId,confirmation) => {const {data,error}=await supabase.functions.invoke('delete-project',{body:{action:'delete',project_id:projectId,confirmation}});if(error){let message=error.message;try{message=(await error.context?.json())?.error||message}catch{}throw new Error(message)}if(data?.error)throw new Error(data.error);return data},
    access: async projectId => unwrap(await supabase.rpc('get_project_access',{p_project_id:projectId})),
    setAccess: async (projectId,data) => unwrap(await supabase.rpc('set_project_access',{p_project_id:projectId,p_access_mode:data.access_mode,p_members:data.members})),
    create: async data => {
      const id = await workspaceId()
      const projectId=crypto.randomUUID()
      unwrap(await supabase.from('projects').insert({ ...projectPayload(data), id:projectId, workspace_id: id, status: 'Initialisation', health: 'good' }))
      return unwrap(await supabase.from('projects').select('*').eq('id',projectId).single())
    },
    update: async (id, data) => unwrap(await supabase.from('projects').update(projectPayload(data)).eq('id', id).select().single()),
    uploadLogo: async projectId => {
      const [file] = await selectImages(false)
      if (!file) return null
      await validateFile(file,imageRules,'logo')
      const id = await workspaceId()
      const extension = file.name.split('.').pop()?.toLowerCase() || 'png'
      const path = `${id}/${projectId}/branding/logo-${crypto.randomUUID()}.${extension}`
      unwrap(await supabase.storage.from('workspace-files').upload(path, file, { contentType: file.type, upsert: false }))
      return unwrap(await supabase.from('projects').update({ logo_path: path }).eq('id', projectId).select().single())
    },
  },
  templates: {
    list: async () => {const id=await workspaceId();return unwrap(await supabase.from('project_templates').select('*').eq('workspace_id',id).order('created_at',{ascending:false}))},
    create: async data => {const id=await workspaceId(),user=await currentUser();return unwrap(await supabase.from('project_templates').insert({workspace_id:id,name:data.name,description:data.description||null,methodology:data.methodology||'Hybride',snapshot:data.snapshot||{},created_by:user.id}).select().single())},
    remove: async templateId => unwrap(await supabase.from('project_templates').delete().eq('id',templateId).select('id').single()),
  },
  search: {
    global: async query => {const term=String(query||'').trim();const [entities,documents]=await Promise.all([supabase.rpc('workspace_search',{p_query:term,p_limit:50}).then(unwrap),supabase.rpc('document_search',{p_query:term,p_limit:20}).then(unwrap)]);return [...entities,...documents].sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))).slice(0,50)},
  },
  documentation: {
    library: async()=>unwrap(await supabase.rpc('document_library',{p_limit:500})),
    touch: async(pageId,favorite=null)=>{unwrap(await supabase.rpc('touch_document_page',{p_page_id:pageId,p_favorite:favorite}));return {page_id:pageId,is_favorite:favorite,last_viewed_at:new Date().toISOString()}},
    acquireLock: async pageId=>{const rows=unwrap(await supabase.rpc('acquire_document_edit_lock',{p_page_id:pageId}));return Array.isArray(rows)?rows[0]:rows},
    releaseLock: async pageId=>{unwrap(await supabase.rpc('release_document_edit_lock',{p_page_id:pageId}));return {page_id:pageId}},
    initializeCollaboration: async(pageId,snapshot)=>{const rows=unwrap(await supabase.rpc('initialize_document_collaboration',{p_page_id:pageId,p_snapshot:snapshot}));return Array.isArray(rows)?rows[0]:rows},
    syncCollaboration: async(pageId,afterSequence=0)=>{const rows=unwrap(await supabase.rpc('sync_document_collaboration',{p_page_id:pageId,p_after_sequence:afterSequence}));return Array.isArray(rows)?rows[0]:rows},
    appendCollaborationUpdate: async(pageId,updateId,updateData)=>{const rows=unwrap(await supabase.rpc('append_document_collaboration_update',{p_page_id:pageId,p_update_id:updateId,p_update_data:updateData}));return Array.isArray(rows)?rows[0]:rows},
    compactCollaboration: async(pageId,snapshot,upToSequence,content)=>unwrap(await supabase.rpc('compact_document_collaboration',{p_page_id:pageId,p_snapshot:snapshot,p_up_to_sequence:upToSequence,p_content:content})),
    openCollaborationChannel: (pageId,user,{onUpdate,onPresence,onStatus}={})=>{
      const channel=supabase.channel(`document:${pageId}`,{config:{private:true,presence:{key:user.id}}})
      const publishPresence=()=>onPresence?.(Object.values(channel.presenceState()||{}).flat().reduce((rows,item)=>{
        if(item?.user_id&&!rows.some(row=>row.user_id===item.user_id))rows.push(item)
        return rows
      },[]))
      channel.on('broadcast',{event:'yjs-update'},payload=>onUpdate?.(payload.payload))
      channel.on('presence',{event:'sync'},publishPresence)
      channel.on('presence',{event:'join'},publishPresence)
      channel.on('presence',{event:'leave'},publishPresence)
      channel.subscribe(status=>{
        onStatus?.(status)
        if(status==='SUBSCRIBED')channel.track({user_id:user.id,full_name:user.full_name||user.email||'Membre',role:user.role||'Membre',online_at:new Date().toISOString()})
      })
      return {
        send:update=>channel.send({type:'broadcast',event:'yjs-update',payload:update}),
        close:()=>supabase.removeChannel(channel),
      }
    },
    refreshAlerts: async projectId=>unwrap(await supabase.rpc('refresh_document_alerts',{p_project_id:projectId})),
    removePage: async pageId=>{
      const attachments=unwrap(await supabase.from('attachments').select('id,stored_path').eq('entity_type','document_pages').eq('entity_id',pageId))
      const paths=attachments.map(item=>item.stored_path).filter(Boolean)
      if(paths.length)unwrap(await supabase.storage.from('workspace-files').remove(paths))
      if(attachments.length)unwrap(await supabase.from('attachments').delete().in('id',attachments.map(item=>item.id)))
      unwrap(await supabase.from('document_pages').delete().eq('id',pageId))
      return {ok:true}
    },
  },
  automations: {
    list: async projectId => unwrap(await supabase.from('automation_rules').select('*').eq('project_id',projectId).order('created_at',{ascending:false})),
    create: async data => unwrap(await supabase.from('automation_rules').insert(data).select().single()),
    update: async (id,data) => unwrap(await supabase.from('automation_rules').update(data).eq('id',id).select().single()),
    remove: async id => {unwrap(await supabase.from('automation_rules').delete().eq('id',id));return {ok:true}},
  },
  dashboard: {
    getLayout: async projectId => unwrap(await supabase.from('dashboard_layouts').select('*').eq('project_id',projectId).maybeSingle()),
    saveLayout: async data => {const user=await currentUser();return unwrap(await supabase.from('dashboard_layouts').upsert({...data,user_id:user.id},{onConflict:'project_id,user_id'}).select().single())},
  },
  reportSchedules: {
    list: async projectId => unwrap(await supabase.from('report_schedules').select('*').eq('project_id',projectId).order('created_at',{ascending:false})),
    create: async data => unwrap(await supabase.from('report_schedules').insert(data).select().single()),
    update: async (id,data) => unwrap(await supabase.from('report_schedules').update(data).eq('id',id).select().single()),
    remove: async id => {unwrap(await supabase.from('report_schedules').delete().eq('id',id));return {ok:true}},
  },
  entities: {
    list: async (type, projectId) => {
      const rows = unwrap(await supabase.from(type).select('*').eq('project_id', projectId).order('created_at', { ascending: false }))
      if (type !== 'attachments') return rows
      return Promise.all(rows.map(async attachment => {
        const signed = unwrap(await supabase.storage.from('workspace-files').createSignedUrl(attachment.stored_path, 3600))
        return { ...attachment, url: signed.signedUrl }
      }))
    },
    create: async (type, data) => {
      if(type==='document_pages'){
        const rows=unwrap(await supabase.rpc('create_document_page',{p_project_id:data.project_id,p_page:data}))
        if(!rows?.[0])throw new Error('La page documentaire n’a pas pu être créée.')
        return rows[0]
      }
      return unwrap(await supabase.from(type).insert(data).select().single())
    },
    update: async (type, id, data) => unwrap(await supabase.from(type).update(data).eq('id', id).select().single()),
    remove: async (type, id) => { unwrap(await supabase.from(type).delete().eq('id', id)); return { ok: true } },
  },
  media: {
    attach: async metadata => {
      const files = await selectImages(true)
      if (!files.length) return []
      await Promise.all(files.map(file=>validateFile(file,imageRules,'image')))
      const id = await workspaceId()
      return Promise.all(files.map(async file => {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const path = `${id}/${metadata.project_id}/visuals/${metadata.entity_type}/${metadata.entity_id}/${crypto.randomUUID()}-${safeName}`
        unwrap(await supabase.storage.from('workspace-files').upload(path, file, { contentType: file.type, upsert: false }))
        return unwrap(await supabase.from('attachments').insert({ ...metadata, file_name: file.name, mime_type: file.type, stored_path: path, size_bytes: file.size }).select().single())
      }))
    },
  },
  supplierDocuments: {
    attach: async metadata => {
      const file = await selectFile('.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.png,.jpg,.jpeg,.webp')
      if (!file) return null
      await validateFile(file,documentRules,'document')
      const id = await workspaceId()
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const path = `${id}/${metadata.project_id}/${crypto.randomUUID()}-${safeName}`
      unwrap(await supabase.storage.from('workspace-files').upload(path, file, { contentType: file.type, upsert: false }))
      return unwrap(await supabase.from('supplier_documents').insert({ ...metadata, file_name: file.name, stored_path: path }).select().single())
    },
    open: async documentId => {
      const document = unwrap(await supabase.from('supplier_documents').select('stored_path').eq('id', documentId).single())
      const signed = unwrap(await supabase.storage.from('workspace-files').createSignedUrl(document.stored_path, 120))
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer')
      return { ok: true }
    },
    reveal: async documentId => cloudApi.supplierDocuments.open(documentId),
  },
  system: { info: async () => ({ dataPath: 'PostgreSQL et stockage sécurisé', version: 'Web SaaS' }) },
}
