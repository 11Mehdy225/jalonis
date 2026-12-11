const makeMemory=()=>({ projects: [], tasks: [], task_dependencies: [], work_calendars: [], risks: [], team: [], meetings: [], sprints: [], scrum_events: [], scrum_event_entries: [], backlog_items: [], attachments: [], suppliers: [], procurements: [], supplier_quotes: [], supplier_contracts: [], supplier_evaluations: [], supplier_documents: [], comments: [], activities: [], notifications: [], checklist_items: [], sprint_snapshots: [], time_entries: [], cost_entries: [], change_requests: [], issues: [], decisions: [], stakeholders: [], raci_assignments: [], conflicts: [], communication_plans: [], custom_fields: [], custom_field_values: [], project_links: [], action_items: [], automation_rules: [], dashboard_layouts: [], report_schedules: [], document_pages: [], document_versions: [], document_links: [], document_reviews: [], document_templates: [], document_page_permissions: [], document_user_state: [], document_edit_locks: [], document_audit_log: [] })
let memory=makeMemory()
const browserUser = { id: 'browser-user', membership_id: 'browser-owner', membership_status: 'Actif', full_name: 'Chef de projet', role: 'Propriétaire', preferred_language: localStorage.getItem('kavelyo-language')||'fr', notify_email: 1, notify_whatsapp: 0, notify_in_app: 1, notify_assignments: 1, notify_status_changes: 1, notify_comments: 1, daily_digest: 1, quiet_start: '20:00', quiet_end: '07:00' }
const previewPlans = [
  { code: 'discovery', name: 'Découverte', account_type: 'Personnel', monthly_price_xof: 0, annual_price_xof: 0, min_seats: 1, features: { projects: 2, storage_mb: 250 } },
  { code: 'personal_pro', name: 'Personnel Pro', account_type: 'Personnel', monthly_price_xof: 5000, annual_price_xof: 50000, min_seats: 1, features: { projects: -1, storage_mb: 2048, email_reminders: true } },
  { code: 'team', name: 'Équipe', account_type: 'Organisation', monthly_price_xof: 6000, annual_price_xof: 60000, min_seats: 3, features: { projects: -1, storage_mb: 10240, collaboration: true } },
  { code: 'business', name: 'Business', account_type: 'Organisation', monthly_price_xof: 9000, annual_price_xof: 90000, min_seats: 10, features: { projects: -1, storage_mb: 51200, automation: true, assistant: true, assistant_monthly_runs: 100 } },
]
const refundPreview=new URLSearchParams(window.location.search).get('refund_preview')==='1'
const previewPaidAt=new Date(Date.now()-5*86400000).toISOString()
const previewPeriodEnd=new Date(Date.now()+25*86400000).toISOString()
const previewBillingTransaction={id:'preview-payment-001',workspace_id:'browser',provider:'jeko',plan_code:'personal_pro',amount:5000,currency:'XOF',status:'successful',tx_ref:'JEKO-PREVIEW-001',paid_at:previewPaidAt,created_at:previewPaidAt}
const previewRefundRequest={id:'preview-refund-001',workspace_id:'browser',billing_transaction_id:previewBillingTransaction.id,request_type:'technical_error',refund_scope:'undecided',requested_amount:5000,currency:'XOF',service_action:'keep_until_period_end',status:'under_review',created_at:new Date(Date.now()-2*86400000).toISOString(),workspaces:{name:'Mon espace Kavelyo'},billing_transactions:previewBillingTransaction,customer_message:'Votre demande a été reçue et se trouve actuellement en cours d’étude.'}
const makeBrowserWorkspace=({id,name,account_type='Personnel'})=>{const prepared=refundPreview&&id==='browser';return { workspace: { id, name, mode: 'local', account_type, subscription_plan: prepared?'Personnel Pro':'Découverte', subscription_status: prepared?'Actif':'Aperçu', seat_limit: account_type==='Organisation'?3:1, trial_ends_at: null }, members: [{...browserUser,membership_id:`${id}-owner`}], current_user: {...browserUser,membership_id:`${id}-owner`}, subscription: prepared?{plan_code:'personal_pro',status:'active',seats:1,provider:'jeko',current_period_end:previewPeriodEnd,cancel_at_period_end:false}:{ plan_code: 'discovery', status: 'preview', seats: account_type==='Organisation'?3:1 }, plans: previewPlans, billing_transactions: prepared?[previewBillingTransaction]:[], refund_requests: prepared?[previewRefundRequest]:[], billing_available: prepared, automatic_billing_available: false, manual_payment_methods: [], manual_plan_prices: [], manual_payment_requests: [], is_platform_admin: prepared, platform_payment_requests: [], platform_alerts: [], usage: { projects: 0 } }}
let browserWorkspace=makeBrowserWorkspace({id:'browser',name:'Mon espace Kavelyo'})
const previewWorkspaces=[browserWorkspace]
const previewMemories=new Map([['browser',memory]])
const previewTemplateMemories=new Map([['browser',[]]])
const previewRollupParent=parentId=>{if(!parentId)return;const parent=memory.tasks.find(row=>row.id===parentId),children=memory.tasks.filter(row=>row.parent_task_id===parentId);if(!parent||!children.length)return;parent.progress=Math.round(children.reduce((sum,row)=>sum+Number(row.progress||0),0)/children.length);parent.status=children.every(row=>row.status==='Terminé')?'Terminé':children.some(row=>row.status==='Bloqué')?'Bloqué':children.some(row=>['En cours','Terminé'].includes(row.status))?'En cours':'À faire';previewRollupParent(parent.parent_task_id)}
const previewNextRecurrence=task=>{if(!task||!['daily','weekly','monthly'].includes(task.recurrence_rule))return;const base=new Date(`${task.due_date||task.start_date||new Date().toISOString().slice(0,10)}T12:00:00`),interval=Math.max(1,Number(task.recurrence_interval)||1);if(task.recurrence_rule==='daily')base.setDate(base.getDate()+interval);if(task.recurrence_rule==='weekly')base.setDate(base.getDate()+7*interval);if(task.recurrence_rule==='monthly')base.setMonth(base.getMonth()+interval);const due=base.toISOString().slice(0,10),source=task.recurrence_source_id||task.id;if(task.recurrence_end_date&&due>task.recurrence_end_date||memory.tasks.some(row=>row.recurrence_source_id===source&&row.due_date===due))return;const duration=task.start_date&&task.due_date?Math.max(0,Math.round((new Date(`${task.due_date}T12:00:00`)-new Date(`${task.start_date}T12:00:00`))/86400000)):0,start=task.start_date?new Date(base.getTime()-duration*86400000).toISOString().slice(0,10):null;memory.tasks.push({...task,id:crypto.randomUUID(),status:'À faire',progress:0,start_date:start,due_date:due,recurrence_source_id:source,created_at:new Date().toISOString(),updated_at:new Date().toISOString()})}
const previewDocumentVersion=page=>{const now=new Date().toISOString(),number=memory.document_versions.filter(row=>row.page_id===page.id).reduce((max,row)=>Math.max(max,Number(row.version_number)||0),0)+1;memory.document_versions.push({id:crypto.randomUUID(),project_id:page.project_id,page_id:page.id,version_number:number,title:page.title,content:page.content||'',status:page.status||'Brouillon',saved_by:browserUser.id,created_at:now})}
const previewDocumentAudit=(page,action,metadata={})=>{if(!page)return;memory.document_audit_log.unshift({id:crypto.randomUUID(),project_id:page.project_id,page_id:page.id,page_title:page.title||'Page supprimée',action,actor_id:browserUser.id,actor_name:browserUser.full_name,metadata,created_at:new Date().toISOString()})}
const previewDocumentLinkTypes=new Set(['tasks','backlog_items','risks','action_items','decisions','meetings','sprints','stakeholders','suppliers','supplier_contracts','cost_entries','issues','change_requests','document_pages'])
const previewDocumentChildTypes=new Set(['document_versions','document_links','document_reviews','document_page_permissions','document_user_state','document_edit_locks'])
const validatePreviewDocumentRelation=(type,data,id=null)=>{
  const current=id?memory[type]?.find(row=>row.id===id||type==='document_edit_locks'&&row.page_id===id):null
  const candidate={...current,...data}
  if(previewDocumentChildTypes.has(type)){
    const page=memory.document_pages.find(row=>row.id===candidate.page_id)
    if(!page)throw new Error('La page documentaire est introuvable.')
    if(page.project_id!==candidate.project_id)throw new Error('La relation documentaire doit appartenir au même projet que la page.')
  }
  if(type==='document_pages'&&candidate.parent_id){
    const parent=memory.document_pages.find(row=>row.id===candidate.parent_id)
    if(!parent)throw new Error('La page parente est introuvable.')
    if(parent.project_id!==candidate.project_id)throw new Error('Une page et sa page parente doivent appartenir au même projet.')
    const visited=new Set()
    let ancestor=parent
    while(ancestor){
      if(ancestor.id===id)throw new Error('Cette relation créerait une boucle dans l’arborescence.')
      if(visited.has(ancestor.id))throw new Error('L’arborescence documentaire contient une boucle.')
      visited.add(ancestor.id)
      ancestor=ancestor.parent_id?memory.document_pages.find(row=>row.id===ancestor.parent_id):null
    }
  }
  if(type==='document_links'){
    if(!previewDocumentLinkTypes.has(candidate.entity_type))throw new Error('Type de relation documentaire non autorisé.')
    if(candidate.entity_type==='document_pages'&&candidate.entity_id===candidate.page_id)throw new Error('Une page ne peut pas être reliée à elle-même.')
    const target=memory[candidate.entity_type]?.find(row=>row.id===candidate.entity_id)
    if(!target)throw new Error('L’élément à relier est introuvable.')
    if(target.project_id!==candidate.project_id)throw new Error('Les deux éléments reliés doivent appartenir au même projet.')
  }
  if(type==='document_reviews'&&!memory.document_versions.some(row=>row.page_id===candidate.page_id&&Number(row.version_number)===Number(candidate.version_number)))throw new Error('La version documentaire à valider est introuvable.')
  if(['comments','attachments','notifications'].includes(type)&&candidate.entity_type==='document_pages'){
    const page=memory.document_pages.find(row=>row.id===candidate.entity_id)
    if(!page)throw new Error('La page documentaire reliée est introuvable.')
    if(page.project_id!==candidate.project_id)throw new Error('La relation doit appartenir au même projet que la page documentaire.')
    if(type==='notifications'){
      const member=browserWorkspace.members.find(row=>row.id===candidate.recipient_id)
      const project=memory.projects.find(row=>row.id===page.project_id)
      const privileged=['Propriétaire','Administrateur'].includes(member?.role)
      const projectAccess=project?.access_mode==='workspace'||project?.created_by===candidate.recipient_id||privileged||project?.project_access?.some(access=>access.user_id===candidate.recipient_id)
      const pageAccess=page.access_mode==='project'||page.created_by===candidate.recipient_id||page.owner_id===candidate.recipient_id||privileged||memory.document_page_permissions.some(permission=>permission.page_id===page.id&&permission.user_id===candidate.recipient_id)
      if(!member||!projectAccess||!pageAccess)throw new Error('Le destinataire de la notification ne peut pas consulter cette page.')
    }
  }
}
const previewRemoveDocumentPage=id=>{
  const page=memory.document_pages.find(row=>row.id===id)
  if(!page)throw new Error('Page documentaire introuvable.')
  previewDocumentAudit(page,'deleted')
  memory.document_pages=memory.document_pages.filter(row=>row.id!==id)
  memory.document_versions=memory.document_versions.filter(row=>row.page_id!==id)
  memory.document_links=memory.document_links.filter(row=>row.page_id!==id)
  memory.document_reviews=memory.document_reviews.filter(row=>row.page_id!==id)
  memory.document_page_permissions=memory.document_page_permissions.filter(row=>row.page_id!==id)
  memory.document_user_state=memory.document_user_state.filter(row=>row.page_id!==id)
  memory.document_edit_locks=memory.document_edit_locks.filter(row=>row.page_id!==id)
  memory.comments=memory.comments.filter(row=>!(row.entity_type==='document_pages'&&row.entity_id===id))
  memory.attachments=memory.attachments.filter(row=>!(row.entity_type==='document_pages'&&row.entity_id===id))
  memory.notifications=memory.notifications.filter(row=>!(row.entity_type==='document_pages'&&row.entity_id===id))
  memory.document_pages.filter(row=>row.parent_id===id).forEach(row=>{row.parent_id=null})
  return {ok:true}
}
const previewWorkspaceList=()=>previewWorkspaces.map(state=>({...state.workspace,role:state.current_user.role,project_count:previewMemories.get(state.workspace.id)?.projects.length||0}))

const chooseImages = multiple => new Promise(resolve => {
  const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.multiple = multiple
  input.onchange = () => resolve([...input.files || []]); input.click()
})
const asDataUrl = file => new Promise((resolve,reject) => { const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file) })

const previewApi = {
  admin: { dashboard: async () => ({metrics:{},workspaces:[],channels:[],recent_failures:[],promotion_codes:[]}), readiness:async()=>({checks:[],summary:{ready:0,total:0,required_ready:0,required_total:0}}), monitoring:async()=>({metrics:{},services:[],incidents:[],recent_events:[],security_signals:[],top_routes:[],backup_checks:[]}), manageIncident:async()=>({}), audit:async()=>[], alerts:async()=>[], readAlert:async()=>({}), privacyRequests:async()=>[], managePrivacyRequest:async()=>({}), refunds:async()=>refundPreview?[previewRefundRequest]:[], reviewRefund:async()=>{throw new Error('La validation est désactivée en aperçu.')},reviewCancellation:async()=>{throw new Error('La validation est désactivée en aperçu.')},manageSubscription: async()=>({}), createPromotionCode:async()=>({}), setPromotionCodeActive:async()=>({}), trainingOverview:async()=>({metrics:{},partners:[],sessions:[],enrollments:[]}), createTrainingPartner:async()=>({}), createTrainingSession:async()=>({}), addTrainingLearners:async()=>({}), setTrainingSessionStatus:async()=>({}), updateChannel: async()=>({}) },
  privacy: {list:async()=>[],export:async()=>({mode:'aperçu',profile:browserUser}),submit:async()=>({}),cancel:async()=>true},
  realtime: {
    subscribeProjectPresence: (_projectId,user,onPresence,onStatus) => {onStatus?.('SUBSCRIBED');onPresence?.([{user_id:user.id,full_name:user.full_name||'Membre',role:user.role||'Membre',online_at:new Date().toISOString()}]);return()=>{}},
    subscribeProject: (_projectId,_onChange,onStatus) => {onStatus?.('SUBSCRIBED');return()=>{}},
    subscribeWorkspace: (_workspaceId,_onChange,onStatus) => {onStatus?.('SUBSCRIBED');return()=>{}},
    subscribeAdministration: (_onChange,onStatus) => {onStatus?.('SUBSCRIBED');return()=>{}},
  },
  assistant: { analyze: async () => { throw new Error('L’analyse approfondie sera disponible dans la version SaaS Business.') } },
  billing: { submitRefundRequest:async()=>{throw new Error('La réception des demandes est désactivée.')},submitCancellationRequest:async()=>{throw new Error('Les demandes d’annulation sont désactivées.')},withdrawCancellationRequest:async()=>{throw new Error('Les demandes d’annulation sont désactivées.')},redeemPromotionCode:async()=>{throw new Error('Les codes promotionnels nécessitent un compte connecté.')}, createCheckout: async () => { throw new Error('Le paiement sera disponible dans la version SaaS connectée.') }, submitManual: async () => { throw new Error('Le paiement manuel nécessite un compte connecté.') }, reviewManual: async () => { throw new Error('Cette action nécessite un compte administrateur.') } },
  workspace: {
    get: async () => { browserWorkspace.usage.projects = memory.projects.length; return browserWorkspace },
    list: async () => previewWorkspaceList(),
    select: async id => { const selected=previewWorkspaces.find(state=>state.workspace.id===id);if(!selected)throw new Error('Espace de travail introuvable.');browserWorkspace=selected;memory=previewMemories.get(id);browserWorkspace.usage.projects=memory.projects.length;return browserWorkspace },
    create: async data => { const id=crypto.randomUUID(),state=makeBrowserWorkspace({id,name:data.name,account_type:data.account_type});previewWorkspaces.push(state);previewMemories.set(id,makeMemory());previewTemplateMemories.set(id,[]);browserWorkspace=state;memory=previewMemories.get(id);return browserWorkspace },
    updateProfile: async data => { Object.assign(browserUser,browserWorkspace.current_user,data);const member=browserWorkspace.members.find(item=>item.id===browserUser.id);if(member)Object.assign(member,data);return browserWorkspace },
    update: async (data) => { Object.assign(browserWorkspace.workspace, data); return browserWorkspace },
    invite: async (data) => { browserWorkspace.members.push({ ...data, id: crypto.randomUUID(), membership_id: crypto.randomUUID(), membership_status: 'Invitation en attente' }); return browserWorkspace },
    updateMemberRole: async (id, role) => { const member=browserWorkspace.members.find(item=>item.membership_id===id);if(member&&member.role!=='Propriétaire')member.role=role;return browserWorkspace },
    removeMember: async (id) => { browserWorkspace.members = browserWorkspace.members.filter(member => member.membership_id !== id); return browserWorkspace },
    updatePreferences: async data => { Object.assign(browserUser,browserWorkspace.current_user,data);const member=browserWorkspace.members.find(item=>item.id===browserUser.id);if(member)Object.assign(member,data);return browserWorkspace },
  },
  projects: {
    list: async () => memory.projects,
    create: async (data) => { const limit=Number(browserWorkspace.plans.find(plan=>plan.code===browserWorkspace.subscription.plan_code)?.features?.projects??2);browserWorkspace.project_creation_count=Number(browserWorkspace.project_creation_count||0);if(limit>=0&&browserWorkspace.project_creation_count>=limit)throw new Error(`Les ${limit} créations de projet incluses dans cette offre ont déjà été utilisées. La suppression ne libère pas une nouvelle création.`);const now = new Date().toISOString(); const item = { ...data, created_by:browserUser.id, project_access:[{user_id:browserUser.id,access_role:'manager',full_name:browserUser.full_name}], id: crypto.randomUUID(), status: 'Initialisation', health: 'good', progress: 0, task_count: 0, open_risks: 0, created_at: now, updated_at: now }; memory.projects.push(item);browserWorkspace.project_creation_count+=1; browserWorkspace.usage.projects = memory.projects.length; return item },
    deletionSummary: async id => {const counts=Object.fromEntries(Object.entries(memory).filter(([type])=>type!=='projects').map(([type,rows])=>[type,rows.filter(row=>row.project_id===id).length]));return {project_id:id,name:memory.projects.find(row=>row.id===id)?.name,total_records:Object.values(counts).reduce((sum,value)=>sum+value,0),file_count:counts.attachments+counts.supplier_documents,counts}},
    remove: async (id,confirmation) => {if(confirmation!=='SUPPRIMER')throw new Error('Saisissez exactement SUPPRIMER pour confirmer.');const project=memory.projects.find(row=>row.id===id);memory.projects=memory.projects.filter(row=>row.id!==id);Object.keys(memory).filter(type=>type!=='projects').forEach(type=>{memory[type]=memory[type].filter(row=>row.project_id!==id)});browserWorkspace.usage.projects=memory.projects.length;return {ok:true,deleted_project:{id,name:project?.name}}},
    access: async id => {const project=memory.projects.find(item=>item.id===id);return {project_id:id,access_mode:project?.access_mode||'restricted',can_manage:true,members:project?.project_access||[]}},
    setAccess: async (id,data) => {const project=memory.projects.find(item=>item.id===id);project.access_mode=data.access_mode;project.project_access=data.members.map(member=>({...member,full_name:browserWorkspace.members.find(row=>row.id===member.user_id)?.full_name}));return {project_id:id,access_mode:project.access_mode,can_manage:true,members:project.project_access}},
    update: async (id, data) => {
      const project=Object.assign(memory.projects.find(x => x.id === id), data, { updated_at: new Date().toISOString() })
      if ('currency' in data) ['procurements','supplier_quotes','supplier_contracts'].forEach(type=>memory[type].filter(row=>row.project_id===id).forEach(row=>{row.currency=project.currency||'XOF'}))
      return project
    },
    uploadLogo: async id => { const [file]=await chooseImages(false);if(!file)return null;return Object.assign(memory.projects.find(x=>x.id===id),{logo_url:await asDataUrl(file),logo_path:file.name}) },
  },
  templates: {
    list: async()=>previewTemplateMemories.get(browserWorkspace.workspace.id)||[],
    create: async data=>{const rows=previewTemplateMemories.get(browserWorkspace.workspace.id)||[],item={...data,id:crypto.randomUUID(),created_at:new Date().toISOString()};rows.unshift(item);previewTemplateMemories.set(browserWorkspace.workspace.id,rows);return item},
    remove: async id=>{const rows=(previewTemplateMemories.get(browserWorkspace.workspace.id)||[]).filter(item=>item.id!==id);previewTemplateMemories.set(browserWorkspace.workspace.id,rows);return {id}},
  },
  search: {
    global: async query=>{const term=String(query||'').trim().toLowerCase();if(term.length<2)return[];const results=[];const labels={tasks:'task',backlog_items:'backlog',risks:'risk',action_items:'action',decisions:'decision',meetings:'meeting',suppliers:'supplier',document_pages:'document'};for(const state of [memory]){for(const project of state.projects||[])if(`${project.name||''} ${project.code||''} ${project.description||''}`.toLowerCase().includes(term))results.push({entity_type:'project',entity_id:project.id,project_id:project.id,project_name:project.name,title:project.name,subtitle:project.code||'Projet',updated_at:project.updated_at});for(const [type,label] of Object.entries(labels))for(const row of state[type]||[]){if(!`${row.title||row.name||''} ${row.description||row.notes||row.context||row.decision||row.content||''}`.toLowerCase().includes(term))continue;const project=state.projects.find(item=>item.id===row.project_id);results.push({entity_type:label,entity_id:row.id,project_id:row.project_id,project_name:project?.name||'Projet',title:row.title||row.name,subtitle:row.status||row.category||'',updated_at:row.updated_at})}}return results.sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))).slice(0,50)},
  },
  documentation: {
    library: async()=>memory.document_pages.map(page=>{const project=memory.projects.find(row=>row.id===page.project_id),state=memory.document_user_state.find(row=>row.page_id===page.id&&row.user_id===browserUser.id);return {...page,project_name:project?.name||'Projet',excerpt:String(page.content||'').replace(/[#>*_`\[\]-]/g,' ').replace(/\s+/g,' ').trim().slice(0,180),is_favorite:Boolean(state?.is_favorite),last_viewed_at:state?.last_viewed_at||null}}).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''))),
    touch: async(pageId,favorite=null)=>{const page=memory.document_pages.find(row=>row.id===pageId);if(!page)throw new Error('Page documentaire inaccessible.');let state=memory.document_user_state.find(row=>row.page_id===pageId&&row.user_id===browserUser.id);const now=new Date().toISOString();if(state){if(favorite!==null)state.is_favorite=Boolean(favorite);state.last_viewed_at=now;state.updated_at=now}else{state={user_id:browserUser.id,page_id:pageId,project_id:page.project_id,is_favorite:Boolean(favorite),last_viewed_at:now,updated_at:now};memory.document_user_state.push(state)}return {...state}},
    acquireLock: async pageId=>{const page=memory.document_pages.find(row=>row.id===pageId);if(!page)throw new Error('Page documentaire inaccessible.');const now=Date.now();memory.document_edit_locks=memory.document_edit_locks.filter(row=>new Date(row.expires_at).getTime()>now);let lock=memory.document_edit_locks.find(row=>row.page_id===pageId);if(!lock){lock={page_id:pageId,project_id:page.project_id,user_id:browserUser.id,expires_at:new Date(now+120000).toISOString()};memory.document_edit_locks.push(lock)}else if(lock.user_id===browserUser.id)lock.expires_at=new Date(now+120000).toISOString();return {acquired:lock.user_id===browserUser.id,editor_id:lock.user_id,editor_name:lock.user_id===browserUser.id?browserUser.full_name:'Un membre',lock_expires_at:lock.expires_at}},
    releaseLock: async pageId=>{memory.document_edit_locks=memory.document_edit_locks.filter(row=>row.page_id!==pageId||row.user_id!==browserUser.id);return {page_id:pageId}},
    initializeCollaboration: async(pageId,snapshot)=>({snapshot,snapshot_sequence:0,updates:[]}),
    syncCollaboration: async()=>({snapshot:'',snapshot_sequence:0,updates:[]}),
    appendCollaborationUpdate: async(_pageId,updateId)=>({sequence:Date.now(),id:updateId}),
    compactCollaboration: async(pageId,_snapshot,sequence,content)=>{const page=memory.document_pages.find(row=>row.id===pageId);if(page){page.content=content;page.updated_at=new Date().toISOString()}return sequence},
    openCollaborationChannel: (_pageId,user,{onPresence,onStatus}={})=>{queueMicrotask(()=>{onStatus?.('SUBSCRIBED');onPresence?.([{user_id:user.id,full_name:user.full_name||'Membre',role:user.role||'Membre'}])});return {send:async()=>{},close:()=>{}}},
    refreshAlerts: async projectId=>{let count=0;const now=Date.now();for(const page of memory.document_pages.filter(row=>row.project_id===projectId&&row.owner_id&&row.status!=='Archivé'&&new Date(row.reviewed_at||row.updated_at||row.created_at).getTime()<now-90*86400000)){const recent=memory.notifications.some(row=>row.recipient_id===page.owner_id&&row.entity_id===page.id&&row.event_type==='document.stale'&&new Date(row.created_at).getTime()>now-30*86400000);if(recent)continue;memory.notifications.unshift({id:crypto.randomUUID(),project_id:projectId,recipient_id:page.owner_id,event_type:'document.stale',entity_type:'document_pages',entity_id:page.id,title:'Document à actualiser',body:`La page « ${page.title} » n’a pas été révisée depuis plus de 90 jours.`,is_read:false,created_at:new Date().toISOString(),updated_at:new Date().toISOString()});count+=1}return count},
    removePage: async pageId=>previewRemoveDocumentPage(pageId),
  },
  automations: {
    list: async projectId=>memory.automation_rules.filter(row=>row.project_id===projectId),
    create: async data=>{const item={...data,id:crypto.randomUUID(),run_count:0,last_run_at:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};memory.automation_rules.unshift(item);return item},
    update: async(id,data)=>Object.assign(memory.automation_rules.find(row=>row.id===id),data,{updated_at:new Date().toISOString()}),
    remove: async id=>{memory.automation_rules=memory.automation_rules.filter(row=>row.id!==id);return {ok:true}},
  },
  dashboard: {
    getLayout: async projectId=>memory.dashboard_layouts.find(row=>row.project_id===projectId)||null,
    saveLayout: async data=>{let item=memory.dashboard_layouts.find(row=>row.project_id===data.project_id);if(item)return Object.assign(item,data,{updated_at:new Date().toISOString()});item={...data,id:crypto.randomUUID(),created_at:new Date().toISOString(),updated_at:new Date().toISOString()};memory.dashboard_layouts.push(item);return item},
  },
  reportSchedules: {
    list: async projectId=>memory.report_schedules.filter(row=>row.project_id===projectId),
    create: async data=>{const item={...data,id:crypto.randomUUID(),last_run_at:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};memory.report_schedules.unshift(item);return item},
    update: async(id,data)=>Object.assign(memory.report_schedules.find(row=>row.id===id),data,{updated_at:new Date().toISOString()}),
    remove: async id=>{memory.report_schedules=memory.report_schedules.filter(row=>row.id!==id);return {ok:true}},
  },
  media: {
    attach: async metadata => { const files=await chooseImages(true);const rows=await Promise.all(files.map(async file=>({...metadata,id:crypto.randomUUID(),file_name:file.name,mime_type:file.type,size_bytes:file.size,url:await asDataUrl(file)})));memory.attachments.push(...rows);return rows },
  },
  entities: {
    list: async (type, projectId) => memory[type].filter(x => x.project_id === projectId),
    create: async (type, data) => { const now = new Date().toISOString(); const project=memory.projects.find(item=>item.id===data.project_id);let payload=['procurements','supplier_quotes','supplier_contracts'].includes(type)?{...data,currency:project?.currency||'XOF'}:data;if(type==='document_pages')payload={owner_id:browserUser.id,access_mode:'project',reviewed_at:null,...payload};validatePreviewDocumentRelation(type,payload); const item = { ...payload, id: crypto.randomUUID(), created_at: now, updated_at: now }; memory[type].push(item);if(type==='tasks')previewRollupParent(item.parent_task_id);if(type==='document_pages'){previewDocumentVersion(item);previewDocumentAudit(item,'created')}if(type==='document_page_permissions')previewDocumentAudit(memory.document_pages.find(row=>row.id===item.page_id),'permission_added',{user_id:item.user_id,permission:item.permission});if(type==='document_reviews')previewDocumentAudit(memory.document_pages.find(row=>row.id===item.page_id),'review_requested',{reviewer_id:item.reviewer_id,status:item.status});return item },
    update: async (type, id, data) => { const current=memory[type].find(x => x.id === id);if(!current)throw new Error('Élément introuvable.');const previous=['tasks','document_pages','comments','document_page_permissions','document_reviews'].includes(type)?{...current}:null;const project=memory.projects.find(item=>item.id===current?.project_id);const payload=['procurements','supplier_quotes','supplier_contracts'].includes(type)?{...data,currency:project?.currency||'XOF'}:data;validatePreviewDocumentRelation(type,payload,id);Object.assign(current,payload,{ updated_at:new Date().toISOString() });if(type==='tasks'){previewRollupParent(previous?.parent_task_id);previewRollupParent(current.parent_task_id);if(previous?.status!=='Terminé'&&current.status==='Terminé')previewNextRecurrence(current)}if(type==='document_pages'){if(previous?.status!=='Validé'&&current.status==='Validé')current.reviewed_at=new Date().toISOString();previewDocumentVersion(current);previewDocumentAudit(current,previous.owner_id!==current.owner_id||previous.access_mode!==current.access_mode?'access_changed':'updated',{status_from:previous.status,status_to:current.status})}if(type==='document_page_permissions')previewDocumentAudit(memory.document_pages.find(row=>row.id===current.page_id),'permission_changed',{user_id:current.user_id,permission:current.permission});if(type==='document_reviews'&&previous.status!==current.status)previewDocumentAudit(memory.document_pages.find(row=>row.id===current.page_id),'review_decided',{reviewer_id:current.reviewer_id,status:current.status});if(type==='comments'&&current.entity_type==='document_pages'&&previous.resolved_at!==current.resolved_at)previewDocumentAudit(memory.document_pages.find(row=>row.id===current.entity_id),current.resolved_at?'comment_resolved':'comment_reopened');return current },
    remove: async (type, id) => { if(type==='document_pages')return previewRemoveDocumentPage(id);const previous=memory[type].find(row=>row.id===id);if(type==='document_versions'&&memory.document_reviews.some(row=>row.page_id===previous?.page_id&&Number(row.version_number)===Number(previous?.version_number)))throw new Error('Cette version est utilisée par une validation documentaire.');if(type==='document_page_permissions')previewDocumentAudit(memory.document_pages.find(row=>row.id===previous?.page_id),'permission_removed',{user_id:previous?.user_id,permission:previous?.permission});memory[type] = memory[type].filter(x => x.id !== id);if(type==='tasks'){memory.task_dependencies=memory.task_dependencies.filter(link=>link.task_id!==id&&link.predecessor_task_id!==id);previewRollupParent(previous?.parent_task_id)}if(type==='custom_fields')memory.custom_field_values=memory.custom_field_values.filter(value=>value.field_id!==id);if(previewDocumentLinkTypes.has(type))memory.document_links=memory.document_links.filter(link=>!(link.entity_type===type&&link.entity_id===id));return { ok: true } },
  },
  supplierDocuments: {
    attach: async (metadata) => { const item = { ...metadata, id: crypto.randomUUID(), file_name: 'document-local.pdf' }; memory.supplier_documents.push(item); return item },
    open: async () => ({ ok: true }),
    reveal: async () => ({ ok: true }),
  },
  system: { info: async () => ({ dataPath: 'Mode navigateur', version: '0.17.1' }) },
}

const isPreviewMode = !window.kavelyo && new URLSearchParams(window.location.search).get('preview') === '1'
const desktopMode=localStorage.getItem('kavelyo-desktop-mode')||localStorage.getItem('jalonis-desktop-mode')
if(desktopMode&&!localStorage.getItem('kavelyo-desktop-mode'))localStorage.setItem('kavelyo-desktop-mode',desktopMode)
export const isDesktopCloud = Boolean(window.kavelyo) && desktopMode === 'cloud'

export const api = window.kavelyo && !isDesktopCloud ? window.kavelyo : (isPreviewMode || !isCloudConfigured ? previewApi : cloudApi)
import { cloudApi } from './cloudApi'
import { isCloudConfigured } from './supabase'

