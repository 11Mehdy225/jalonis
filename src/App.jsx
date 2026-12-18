import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { api, isDesktopCloud } from './services/api'
import Modal from './shared/Modal'
import ProjectForm from './features/projects/ProjectForm'
import EntityForm, { configs } from './features/projects/EntityForm'
import WorkspaceView, { CreateWorkspaceForm, InviteMemberForm, WorkspaceSwitcher } from './features/workspace/WorkspaceView'
import NotificationCenter from './features/collaboration/NotificationCenter'
import DailyBrief from './features/collaboration/DailyBrief'
import EntityDiscussion from './features/collaboration/EntityDiscussion'
import WorkItemDetails from './features/projects/WorkItemDetails'
import CustomFieldsView from './features/projects/CustomFieldsView'
import { buildProjectTemplateSnapshot, seedCustomProjectTemplate, seedProjectTemplate } from './data/projectTemplates'
import { jiraTargets } from './services/jiraImport'
import PrivacyCenter from './features/privacy/PrivacyCenter'
import ProjectAccessManager from './features/workspace/ProjectAccessManager'
import FirstRunWizard from './features/onboarding/FirstRunWizard'
import GlobalSearchResults from './features/search/GlobalSearchResults'
import KnowledgeQuickPanel from './features/documentation/KnowledgeQuickPanel'
import { trackTelemetry } from './services/telemetry'
import './styles/workspace.css'
import './styles/dashboard-command.css'
import './styles/onboarding.css'
import './styles/global-search-host.css'
import './styles/dashboard-layout.css'
import './styles/bulk-actions.css'
import './styles/motion.css'
import { cloudAuth, isCloudConfigured } from './services/supabase'
import { MfaSettingsCard } from './features/auth/MfaSecurity'
import { permissionsFor } from './services/permissions'
import { analyseSchedule, scheduleChange } from './services/scheduleEngine'
import { LANGUAGE_OPTIONS, copy, localeFor, useLanguage } from './services/language'
import { LayoutDashboard, FolderKanban, FileText, BookOpen, Library, CalendarRange, CalendarDays, List, Columns3, Users, ShieldAlert, AlertTriangle, MessageSquareText, Settings, Plus, Search, Bell, ChevronRight, ChevronLeft, CircleDollarSign, Clock3, Target, HardDrive, MoreHorizontal, Trash2, ArrowUpRight, Database, CheckCircle2, Truck, Building2, Share2, Moon, Sun, ChartNoAxesGantt, ClipboardList, ImagePlus, Palette, Gavel, FileDown, Diamond, Sparkles, Menu, X, Shield, Workflow, LogOut, LockKeyhole, ListChecks, Grid2X2, Copy, Repeat2, ListTree } from 'lucide-react'

const viewLoaders={
  tasks:()=>import('./features/planning/GanttView'),planningSettings:()=>import('./features/planning/PlanningSettings'),scrum:()=>import('./features/agile/ScrumView'),suppliers:()=>import('./features/procurement/SupplierManagement'),activity:()=>import('./features/collaboration/ActivityView'),team:()=>import('./features/resources/ResourceManagement'),finance:()=>import('./features/finance/FinancialView'),governance:()=>import('./features/governance/GovernanceView'),stakeholders:()=>import('./features/stakeholders/StakeholderManagement'),reports:()=>import('./features/reports/ReportCenter'),documentation:()=>import('./features/documentation/DocumentationCenter'),knowledge:()=>import('./features/documentation/KnowledgeHub'),assistant:()=>import('./features/assistant/ProjectAssistant'),admin:()=>import('./features/admin/AdminView'),impact:()=>import('./features/impact/ImpactCenter'),actions:()=>import('./features/actions/ActionTracker'),raid:()=>import('./features/raid/RaidCenter'),automations:()=>import('./features/automation/AutomationCenter'),
}
const preloadPromises=new Map()
const preloadView=view=>{const load=viewLoaders[view];if(!load)return Promise.resolve();if(!preloadPromises.has(view))preloadPromises.set(view,load());return preloadPromises.get(view)}
const GanttView=lazy(()=>preloadView('tasks'))
const PlanningSettings=lazy(()=>preloadView('planningSettings'))
const ScrumView=lazy(()=>preloadView('scrum'))
const SupplierManagement=lazy(()=>preloadView('suppliers'))
const ActivityView=lazy(()=>preloadView('activity'))
const ResourceManagement=lazy(()=>preloadView('team'))
const FinancialView=lazy(()=>preloadView('finance'))
const GovernanceView=lazy(()=>preloadView('governance'))
const StakeholderManagement=lazy(()=>preloadView('stakeholders'))
const ReportCenter=lazy(()=>preloadView('reports'))
const ProjectAssistant=lazy(()=>preloadView('assistant'))
const AdminView=lazy(()=>preloadView('admin'))
const ImpactCenter=lazy(()=>preloadView('impact'))
const ActionTracker=lazy(()=>preloadView('actions'))
const RaidCenter=lazy(()=>preloadView('raid'))
const AutomationCenter=lazy(()=>preloadView('automations'))
const DocumentationCenter=lazy(()=>preloadView('documentation'))
const KnowledgeHub=lazy(()=>preloadView('knowledge'))

const currentLocale = () => localeFor(document.documentElement.lang)
const money = (n,currency='XOF') => new Intl.NumberFormat(currentLocale(),{style:'currency',currency,maximumFractionDigits:0}).format(Number(n)||0)
const date = value => value ? new Intl.DateTimeFormat(currentLocale(),{day:'2-digit',month:'short',year:'numeric'}).format(new Date(value)) : '—'
const outcomeLines=value=>String(value||'').split(/\r?\n/).map(row=>row.trim()).filter(Boolean)
const parseMeetingAction=value=>{const [title,owner,dueDate]=value.split('|').map(part=>part.trim());return {title,owner:owner||'',due_date:/^\d{4}-\d{2}-\d{2}$/.test(dueDate||'')?dueDate:null}}

const NAV = [
  ['dashboard','Vue d’ensemble',LayoutDashboard],['charter','Informations du projet',FileText],['documentation','Documentation du projet',BookOpen],['tasks','Planning prédictif',CalendarRange],['scrum','Scrum & Sprints',Columns3],
  ['impact','Chaîne d’impact',Workflow],['assistant','Assistant de pilotage',Sparkles],['actions','Actions',ListChecks],['raid','Registre RAID',Grid2X2],['automations','Automatisations',Workflow],['team','Équipe',Users],['stakeholders','Parties prenantes & RACI',Building2],['suppliers','Fournisseurs & Achats',Truck],['finance','Budget & Coûts',CircleDollarSign],['reports','Rapports & Exports',FileDown],['governance','Gouvernance',Gavel],['custom-fields','Champs personnalisés',List],['risks','Risques',ShieldAlert],['meetings','Réunions',MessageSquareText],
]
const moduleAllowed=(methodology,view)=>methodology==='Scrum'?view!=='tasks':methodology==='Prédictif'?view!=='scrum':true

const ENTITY_TYPES=['tasks','task_dependencies','work_calendars','risks','team','meetings','sprints','scrum_events','scrum_event_entries','backlog_items','attachments','suppliers','procurements','supplier_quotes','supplier_contracts','supplier_evaluations','supplier_documents','comments','activities','notifications','checklist_items','sprint_snapshots','time_entries','cost_entries','change_requests','issues','decisions','stakeholders','raci_assignments','conflicts','communication_plans','custom_fields','custom_field_values','project_links','action_items','document_pages','document_versions','document_links','document_reviews','document_templates','document_page_permissions','document_audit_log']
const REALTIME_SERVICE_TABLES=new Set(['automation_rules','report_schedules'])
const SCHEDULE_ENTITY_TYPES=new Set(['tasks','task_dependencies','work_calendars'])
const ENTITY_LABELS={tasks:'Tâche',task_dependencies:'Dépendance',work_calendars:'Calendrier de travail',risks:'Risque',team:'Membre',meetings:'Réunion',sprints:'Sprint',scrum_events:'Événement Scrum',scrum_event_entries:'Contribution Daily',backlog_items:'Élément du backlog',suppliers:'Fournisseur',procurements:'Demande fournisseur',supplier_quotes:'Devis',supplier_contracts:'Contrat',comments:'Message',time_entries:'Temps saisi',cost_entries:'Coût',change_requests:'Demande de changement',issues:'Problème',decisions:'Décision',stakeholders:'Partie prenante',raci_assignments:'Attribution RACI',conflicts:'Conflit',communication_plans:'Communication',custom_fields:'Champ personnalisé',custom_field_values:'Valeur personnalisée',project_links:'Liaison d’impact',action_items:'Action',document_pages:'Page documentaire',document_versions:'Version documentaire',document_links:'Liaison documentaire',document_reviews:'Validation documentaire',document_templates:'Modèle documentaire',document_page_permissions:'Accès documentaire',document_audit_log:'Événement documentaire'}
const emptyEntities=()=>Object.fromEntries(ENTITY_TYPES.map(type=>[type,[]]))

export default function App() {
  const [language,setLanguage]=useLanguage()
  const [projects,setProjects]=useState([]), [activeId,setActiveId]=useState(null), [view,setView]=useState('dashboard')
  const [entities,setEntities]=useState(emptyEntities), [modal,setModal]=useState(null), [query,setQuery]=useState(''),[documentTargetId,setDocumentTargetId]=useState(null)
  const [workspace,setWorkspace]=useState(null), [error,setError]=useState('')
  const [workspaceOptions,setWorkspaceOptions]=useState([])
  const [notice,setNotice]=useState('')
  const [agileTab,setAgileTab]=useState('board'), [dark,setDark]=useState(()=>(localStorage.getItem('kavelyo-theme')||localStorage.getItem('jalonis-theme'))==='dark')
  const [notificationOpen,setNotificationOpen]=useState(false),[knowledgeOpen,setKnowledgeOpen]=useState(false)
  const [mobileNav,setMobileNav]=useState(false)
  const [mobileSearchOpen,setMobileSearchOpen]=useState(false)
  const [projectAccess,setProjectAccess]=useState(null),[inviteProject,setInviteProject]=useState(null)
  const [deleteProjectTarget,setDeleteProjectTarget]=useState(null),[deleteProjectSummary,setDeleteProjectSummary]=useState(null),[deleteProjectBusy,setDeleteProjectBusy]=useState(false)
  const [customTemplates,setCustomTemplates]=useState([]),[templateProject,setTemplateProject]=useState(null),[templateBusy,setTemplateBusy]=useState(false)
  const [online,setOnline]=useState(()=>navigator.onLine)
  const [booting,setBooting]=useState(true),[syncState,setSyncState]=useState('idle')
  const [realtimeState,setRealtimeState]=useState('connecting'),[realtimeRevision,setRealtimeRevision]=useState({}),[adminRealtimeRevision,setAdminRealtimeRevision]=useState(0)
  const [projectPresence,setProjectPresence]=useState([])
  const [viewPending,startViewTransition]=useTransition()
  const searchRef=useRef(null)
  const realtimeStatusRef=useRef(null)
  const deferredQuery=useDeferredValue(query)
  const active=projects.find(p=>p.id===activeId)

  async function loadProjects(selectFirst=true){ const rows=await api.projects.list(); setProjects(rows); if(selectFirst&&!activeId&&rows[0]) setActiveId(rows[0].id) }
  async function openProjectDeletion(project){setDeleteProjectTarget(project);setDeleteProjectSummary(null);setModal('delete-project');try{setDeleteProjectSummary(await api.projects.deletionSummary(project.id))}catch(reason){setError(reason.message||'Impossible de vérifier le contenu du projet.');setModal('projects');setDeleteProjectTarget(null)}}
  async function deleteProject(confirmation){if(!deleteProjectTarget)return;setDeleteProjectBusy(true);setError('');try{const deletedName=deleteProjectTarget.name;await api.projects.remove(deleteProjectTarget.id,confirmation);const rows=await api.projects.list();setProjects(rows);if(deleteProjectTarget.id===activeId){setActiveId(rows[0]?.id||null);setEntities(emptyEntities())}await loadWorkspace();setDeleteProjectTarget(null);setDeleteProjectSummary(null);setModal(null);setNotice(`Le projet « ${deletedName} » a été supprimé définitivement.`)}catch(reason){setError(reason.message||'Impossible de supprimer ce projet.')}finally{setDeleteProjectBusy(false)}}
  async function loadEntities(id){ if(!id)return; const values=await Promise.all(ENTITY_TYPES.map(t=>api.entities.list(t,id))); setEntities(Object.fromEntries(ENTITY_TYPES.map((t,i)=>[t,values[i]]))) }
  async function reloadProjectTable(table,id){if(table==='projects'){await loadProjects(false);return}if(REALTIME_SERVICE_TABLES.has(table)){setRealtimeRevision(current=>({...current,[table]:(current[table]||0)+1}));return}if(!ENTITY_TYPES.includes(table))return;const rows=await api.entities.list(table,id);setEntities(current=>({...current,[table]:rows}))}
  async function loadWorkspace(){const state=await api.workspace.get();setWorkspace(state);setWorkspaceOptions(api.workspace.list?await api.workspace.list():[state.workspace])}
  async function loadTemplates(){setCustomTemplates(api.templates?.list?await api.templates.list():[])}
  async function loadKnowledge(){if(api.documentation?.library)return api.documentation.library();const groups=await Promise.all(projects.map(async project=>(await api.entities.list('document_pages',project.id)).map(page=>({...page,project_name:project.name,excerpt:String(page.content||'').replace(/[#>*_`\[\]-]/g,' ').replace(/\s+/g,' ').trim().slice(0,180)}))));return groups.flat().sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')))}
  async function touchKnowledge(pageId,favorite=null){if(api.documentation?.touch)return api.documentation.touch(pageId,favorite);return {page_id:pageId,is_favorite:favorite,last_viewed_at:new Date().toISOString()}}
  async function refreshDocumentAlerts(projectId){if(!api.documentation?.refreshAlerts)return 0;const count=await api.documentation.refreshAlerts(projectId);if(Number(count)>0)await reloadProjectTable('notifications',projectId);return Number(count)||0}
  useEffect(()=>{Promise.all([loadProjects(),loadWorkspace(),loadTemplates()]).catch(reason=>setError(reason.message||"Impossible de charger l’espace de travail.")).finally(()=>setBooting(false))},[])
  useEffect(()=>{
    const theme=dark?'dark':'light'
    const root=document.getElementById('root')
    const background=dark?'#151922':'#f5f7fb'
    document.documentElement.dataset.kavelyoTheme=theme
    document.documentElement.style.colorScheme=theme
    document.body.style.backgroundColor=background
    if(root)root.style.backgroundColor=background
    return()=>{
      delete document.documentElement.dataset.kavelyoTheme
      document.documentElement.style.colorScheme=''
      document.body.style.backgroundColor=''
      if(root)root.style.backgroundColor=''
    }
  },[dark])
  useEffect(()=>{const connected=()=>{setOnline(true);setRealtimeState('connecting');Promise.all([loadProjects(false),loadWorkspace(),activeId?loadEntities(activeId):Promise.resolve()]).catch(reason=>setError(reason.message||'La resynchronisation a échoué.'))},disconnected=()=>{setOnline(false);setRealtimeState('reconnecting')};window.addEventListener('online',connected);window.addEventListener('offline',disconnected);return()=>{window.removeEventListener('online',connected);window.removeEventListener('offline',disconnected)}},[activeId])
  useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.get('billing')==='return'){const status=params.get('status');setNotice(status==='successful'?'Paiement reçu. La vérification sécurisée de votre abonnement est en cours.':status==='cancelled'?'Paiement annulé. Aucun changement n’a été appliqué.':'Le paiement n’a pas été finalisé.');params.delete('billing');params.delete('status');params.delete('tx_ref');params.delete('transaction_id');window.history.replaceState({},'',`${window.location.pathname}${params.size?`?${params}`:''}`)}},[])
  useEffect(()=>{loadEntities(activeId)},[activeId])
  useEffect(()=>{if(!activeId||!api.projects.access){setProjectAccess(null);return}api.projects.access(activeId).then(setProjectAccess).catch(reason=>setError(reason.message||'Impossible de charger les accès du projet.'))},[activeId])
  useEffect(()=>{if(!activeId||!api.realtime?.subscribeProject){setRealtimeState(online?'connected':'reconnecting');return}const timers=new Map();realtimeStatusRef.current=null;const onStatus=status=>{if(status==='SUBSCRIBED'){const recovering=realtimeStatusRef.current&&realtimeStatusRef.current!=='SUBSCRIBED';realtimeStatusRef.current=status;setRealtimeState('connected');if(recovering)Promise.all([loadEntities(activeId),loadProjects(false),loadWorkspace()]).catch(reason=>setError(reason.message||'La resynchronisation a échoué.'));return}if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){realtimeStatusRef.current=status;setRealtimeState('reconnecting')}};const unsubscribe=api.realtime.subscribeProject(activeId,({table})=>{clearTimeout(timers.get(table));timers.set(table,setTimeout(()=>{if(table==='project_members'){Promise.all([api.projects.access?.(activeId).then(setProjectAccess),loadWorkspace()]).catch(reason=>setError(reason.message||'Synchronisation des accès interrompue.'));return}reloadProjectTable(table,activeId).catch(reason=>setError(reason.message||'Synchronisation interrompue.'))},120))},onStatus);return()=>{timers.forEach(clearTimeout);unsubscribe?.()}},[activeId,online])
  useEffect(()=>{const user=workspace?.current_user;if(!activeId||!user?.id||!api.realtime?.subscribeProjectPresence){setProjectPresence([]);return}const unsubscribe=api.realtime.subscribeProjectPresence(activeId,user,setProjectPresence,status=>{if(['CHANNEL_ERROR','TIMED_OUT'].includes(status))setProjectPresence([])});return()=>{setProjectPresence([]);unsubscribe?.()}},[activeId,workspace?.current_user?.id])
  useEffect(()=>{const workspaceId=workspace?.workspace?.id;if(!workspaceId||!api.realtime?.subscribeWorkspace)return;const timers=new Map();const unsubscribe=api.realtime.subscribeWorkspace(workspaceId,({table})=>{clearTimeout(timers.get(table));timers.set(table,setTimeout(()=>{const refresh=table==='projects'?loadProjects(false):loadWorkspace();refresh.catch(reason=>setError(reason.message||"Synchronisation de l'espace interrompue."))},120))});return()=>{timers.forEach(clearTimeout);unsubscribe?.()}},[workspace?.workspace?.id])
  useEffect(()=>{const refresh=()=>{if(document.visibilityState!=='visible')return;Promise.all([loadProjects(false),loadWorkspace(),activeId?loadEntities(activeId):Promise.resolve()]).catch(()=>{})};window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[activeId])
  useEffect(()=>{if(!active)return;if(active.methodology==='Scrum'&&view==='tasks'){setView('scrum');setAgileTab('backlog')}if(active.methodology==='Prédictif'&&view==='scrum')setView('tasks')},[active?.methodology,view])
  useEffect(()=>{if(workspace?.current_user)trackTelemetry('page_view',{route:`/${view}`})},[view,workspace?.current_user?.id])
  useEffect(()=>{if(!workspace?.is_platform_admin||!workspace?.current_user?.id||!api.realtime?.subscribePlatformAlerts)return;const refresh=()=>api.admin.alerts().then(rows=>setWorkspace(current=>current?{...current,platform_alerts:rows}:current)).catch(()=>{});const unsubscribe=api.realtime.subscribePlatformAlerts(workspace.current_user.id,refresh);return()=>unsubscribe?.()},[workspace?.is_platform_admin,workspace?.current_user?.id])
  useEffect(()=>{if(!workspace?.is_platform_admin||!api.realtime?.subscribeAdministration)return;let timer;const unsubscribe=api.realtime.subscribeAdministration(()=>{clearTimeout(timer);timer=setTimeout(()=>setAdminRealtimeRevision(value=>value+1),180)});return()=>{clearTimeout(timer);unsubscribe?.()}},[workspace?.is_platform_admin])
  useEffect(()=>{if(!workspace?.is_platform_admin||new URLSearchParams(location.search).get('open')!=='admin-incidents')return;setView('admin');location.hash='admin-incidents';const params=new URLSearchParams(location.search);params.delete('open');history.replaceState({},'',`${location.pathname}${params.size?`?${params}`:''}#admin-incidents`)},[workspace?.is_platform_admin])
  useEffect(()=>{const saved=workspace?.current_user?.preferred_language;if(saved&&saved!==language)setLanguage(saved)},[workspace?.current_user?.preferred_language])
  useEffect(()=>{const openSearch=event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();searchRef.current?.focus()}};window.addEventListener('keydown',openSearch);return()=>window.removeEventListener('keydown',openSearch)},[])
  useEffect(()=>{if(!active)return;const likely=active.methodology==='Scrum'?'scrum':'tasks';const schedule=window.requestIdleCallback||((callback)=>setTimeout(callback,400));const cancel=window.cancelIdleCallback||clearTimeout;const id=schedule(()=>preloadView(likely),{timeout:1200});return()=>cancel(id)},[active?.id,active?.methodology])

  const stats=useMemo(()=>{
    const scrumItems=entities.backlog_items.filter(item=>item.item_type!=='Epic'),isScrum=active?.methodology==='Scrum',total=isScrum?scrumItems.length:entities.tasks.length
    const progress=isScrum?(total?Math.round(scrumItems.filter(item=>item.status==='Terminé').length/total*100):0):(total?Math.round(entities.tasks.reduce((s,t)=>s+Number(t.progress||0),0)/total):0)
    const critical=entities.risks.filter(r=>Number(r.probability)*Number(r.impact)>=15&&r.status!=='Fermé').length
    return {progress,critical,total,done:isScrum?scrumItems.filter(item=>item.status==='Terminé').length:entities.tasks.filter(t=>t.status==='Terminé').length}
  },[entities,active?.methodology])

  async function createProject(data){
    if(!permissions.createProject)return deny('Votre rôle ne permet pas de créer un projet.')
    try { setError('');const {template_id,...projectData}=data;const item=await api.projects.create(projectData);const custom=customTemplates.find(template=>`custom:${template.id}`===template_id);if(custom)await seedCustomProjectTemplate(custom.snapshot,item,api);else await seedProjectTemplate(template_id,item,api,language);setModal(null);await loadProjects(false);setActiveId(item.id);setView('dashboard');setNotice(template_id&&template_id!=='blank'?tr('Projet créé avec son plan de démarrage.','Project created with its starter plan.'):tr('Projet créé.','Project created.'));return item }
    catch(reason){setError(reason.message||'Impossible de créer ce projet avec l’offre actuelle.');return null}
  }
  async function saveProjectTemplate(data){
    if(!templateProject||!api.templates?.create)return
    setTemplateBusy(true);setError('')
    try{const types=['tasks','task_dependencies','work_calendars','sprints','backlog_items','custom_fields'];const values=await Promise.all(types.map(type=>api.entities.list(type,templateProject.id)));const snapshot=buildProjectTemplateSnapshot(templateProject,Object.fromEntries(types.map((type,index)=>[type,values[index]])));await api.templates.create({...data,methodology:templateProject.methodology,snapshot});await loadTemplates();setTemplateProject(null);setModal('projects');setNotice(`Le modèle « ${data.name} » est prêt pour les prochains projets.`)}catch(reason){setError(reason.message||'Impossible de créer ce modèle.')}finally{setTemplateBusy(false)}
  }
  async function removeProjectTemplate(id){try{await api.templates.remove(id);await loadTemplates();setNotice('Modèle personnalisé supprimé.')}catch(reason){setError(reason.message||'Impossible de supprimer ce modèle.')}}
  async function switchWorkspace(id){
    if(id===workspace?.workspace?.id){setModal(null);return}
    try{
      setError('')
      const next=await api.workspace.select(id)
      const [rows,options,templates]=await Promise.all([api.projects.list(),api.workspace.list?api.workspace.list():[next.workspace],api.templates?.list?api.templates.list():[]])
      setWorkspace(next);setWorkspaceOptions(options);setCustomTemplates(templates);setProjects(rows);setActiveId(rows[0]?.id||null);setEntities(emptyEntities());setView('dashboard');setModal(null);setNotice('')
    }catch(reason){setError(reason.message||"Impossible d’ouvrir cet espace.")}
  }
  async function createWorkspace(data){
    try{
      setError('')
      const next=await api.workspace.create(data)
      const options=api.workspace.list?await api.workspace.list():[next.workspace]
      setWorkspace(next);setWorkspaceOptions(options);setCustomTemplates([]);setProjects([]);setActiveId(null);setEntities(emptyEntities());setView('dashboard');setModal(null);setNotice(`L’espace « ${next.workspace.name} » a été créé.`)
    }catch(reason){setError(reason.message||"Impossible de créer cet espace.")}
  }
  async function restoreProjectArchive(backup,{suffix=' (copie)'}={}){
    const source=backup.project||{}
    const projectData=Object.fromEntries(Object.entries(source).filter(([key])=>!['id','workspace_id','created_at','updated_at','logo_path','logo_url','task_count','progress','open_risks'].includes(key)))
    projectData.name=`${source.name||'Projet restauré'}${suffix}`
    const restored=await api.projects.create(projectData)
    const excluded=new Set(['attachments','activities','notifications','supplier_documents'])
    const idMap=new Map(),created=[]
    for(const type of ENTITY_TYPES.filter(name=>!excluded.has(name))){
      for(const row of backup.entities?.[type]||[]){
        const clean=Object.fromEntries(Object.entries(row).filter(([key])=>!['id','project_id','created_at','updated_at','stored_path','url'].includes(key)))
        const item=await api.entities.create(type,{...clean,project_id:restored.id})
        if(row.id)idMap.set(row.id,item.id)
        created.push({type,item,source:row})
      }
    }
    for(const {type,item,source:row} of created){
      const links={}
      Object.entries(row).forEach(([key,value])=>{if((key==='entity_id'||key.endsWith('_id'))&&idMap.has(value))links[key]=idMap.get(value)})
      if(Object.keys(links).length)await api.entities.update(type,item.id,links)
    }
    return restored
  }
  async function importProjectArchive(backup){
    if(!permissions.createProject)return deny('Votre rôle ne permet pas d’importer un projet.')
    const restored=await restoreProjectArchive(backup)
    await loadProjects(false);setActiveId(restored.id);setView('dashboard');await loadEntities(restored.id)
    return restored
  }
  async function exportWorkspaceArchive(){
    if(!permissions.manageWorkspace)throw new Error('Seuls les responsables de l’espace peuvent créer cette sauvegarde.')
    const rows=await api.projects.list()
    const projectArchives=[]
    for(const project of rows){
      const values=await Promise.all(ENTITY_TYPES.map(type=>api.entities.list(type,project.id)))
      const projectEntities=Object.fromEntries(ENTITY_TYPES.map((type,index)=>[type,values[index]]))
      const attachmentManifest=(projectEntities.attachments||[]).map(({file_name,mime_type,size_bytes,entity_type,entity_id,caption})=>({file_name,mime_type,size_bytes,entity_type,entity_id,caption}))
      projectArchives.push({format:'kavelyo-project',version:1,project:Object.fromEntries(Object.entries(project).filter(([key])=>!['logo_path','logo_url'].includes(key))),entities:Object.fromEntries(Object.entries(projectEntities).filter(([type])=>type!=='attachments')),attachment_manifest:attachmentManifest})
    }
    const memberManifest=(workspace?.members||[]).map(({full_name,email,role,membership_status,job_title})=>({full_name,email,role,membership_status,job_title}))
    return {format:'kavelyo-workspace',version:1,exported_at:new Date().toISOString(),workspace:{name:workspace?.workspace?.name||'Espace restauré',account_type:workspace?.workspace?.account_type||'Organisation'},members:memberManifest,projects:projectArchives,limitations:{attachments:'manifest_only',members:'reinvite_required',billing:'excluded'}}
  }
  async function importWorkspaceArchive(backup){
    if(!permissions.manageWorkspace)throw new Error('Seuls les responsables de l’espace peuvent restaurer une sauvegarde.')
    if(backup?.format!=='kavelyo-workspace'||!Array.isArray(backup.projects)||!backup.workspace?.name)throw new Error('Cette sauvegarde d’espace Kavelyo est invalide.')
    const next=await api.workspace.create({name:`${backup.workspace.name} (restauré)`,account_type:backup.workspace.account_type||'Organisation'})
    setWorkspace(next);setProjects([]);setActiveId(null);setEntities(emptyEntities())
    const restored=[]
    for(const projectBackup of backup.projects)restored.push(await restoreProjectArchive(projectBackup,{suffix:''}))
    const [rows,options,templates]=await Promise.all([api.projects.list(),api.workspace.list?api.workspace.list():[next.workspace],api.templates?.list?api.templates.list():[]])
    setWorkspace(next);setWorkspaceOptions(options);setCustomTemplates(templates);setProjects(rows);setActiveId(rows[0]?.id||null);setEntities(emptyEntities());setView('dashboard')
    return {workspace:next.workspace,projects:restored.length,members_to_reinvite:(backup.members||[]).length}
  }
  async function importJiraProject({name,methodology,issues,prefix}){
    if(!permissions.createProject)return deny('Votre rôle ne permet pas d’importer un projet Jira.')
    const project=await api.projects.create({name:name.trim(),code:prefix||'JIRA',description:'Projet migré depuis un export CSV Jira.',methodology,status:'Planification',health:'good',budget:0})
    const assignees=[...new Set(issues.map(row=>row.assignee).filter(Boolean))]
    for(const person of assignees)await api.entities.create('team',{project_id:project.id,name:person,role:'Membre importé depuis Jira',availability:100})
    const sprintIds=new Map()
    for(const sprint of [...new Set(issues.map(row=>row.sprint).filter(Boolean))]){const created=await api.entities.create('sprints',{project_id:project.id,name:sprint,status:'Planifié',capacity_points:0});sprintIds.set(sprint,created.id)}
    const createdByKey=new Map(),ordered=[...issues].sort((a,b)=>(a.type==='Epic'?-1:1)-(b.type==='Epic'?-1:1))
    for(const [rank,issue] of ordered.entries()){
      const target=jiraTargets(issue,methodology),title=`${issue.key} · ${issue.summary}`,trace=[issue.description,issue.reporter&&`Rapporteur Jira : ${issue.reporter}`,issue.labels&&`Étiquettes Jira : ${issue.labels}`,issue.parent_key&&`Parent Jira : ${issue.parent_key}`].filter(Boolean).join('\n\n')
      const payload=target==='backlog_items'?{project_id:project.id,title,item_type:issue.type,status:issue.status==='À faire'?'Backlog':issue.status,priority:issue.priority,description:trace,story_points:issue.story_points,sprint_id:sprintIds.get(issue.sprint)||null,assignee:issue.assignee||null,epic:issue.epic_key||null,rank}: {project_id:project.id,title,wbs_code:issue.key,status:issue.status,priority:issue.priority,assignee:issue.assignee||null,start_date:issue.created,due_date:issue.due_date,work_hours:issue.estimate_hours,progress:issue.status==='Terminé'?100:issue.status==='En cours'?50:0,notes:trace}
      const created=await api.entities.create(target,payload);createdByKey.set(issue.key,{...created,target})
    }
    for(const issue of issues){const created=createdByKey.get(issue.key),parent=createdByKey.get(issue.epic_key||issue.parent_key);if(created?.target==='backlog_items'&&parent?.target==='backlog_items'&&parent.id!==created.id)await api.entities.update('backlog_items',created.id,{parent_epic_id:parent.id})}
    await loadProjects(false);setActiveId(project.id);setView('dashboard');await loadEntities(project.id);setNotice(`${issues.length} ticket(s) Jira importé(s) dans « ${project.name} ».`);return project
  }
  async function recordEvent({projectId=activeId,eventType,entityType,entityId,title,description,notify=true,recipientId}){
    if(!projectId)return
    const actorName=workspace?.current_user?.full_name||'Chef de projet'
    await api.entities.create('activities',{project_id:projectId,event_type:eventType,entity_type:entityType,entity_id:entityId,title,description,actor_name:actorName})
    const preferences=workspace?.current_user||{}
    const preferenceKey=eventType==='assignment.changed'?'notify_assignments':eventType==='comment.created'?'notify_comments':['status.changed','task.completed'].includes(eventType)?'notify_status_changes':null
    const inAppEnabled=preferences.notify_in_app===undefined||Boolean(Number(preferences.notify_in_app))
    const eventEnabled=!preferenceKey||preferences[preferenceKey]===undefined||Boolean(Number(preferences[preferenceKey]))
    if(notify&&inAppEnabled&&eventEnabled)await api.entities.create('notifications',{project_id:projectId,recipient_id:recipientId||workspace?.current_user?.id,event_type:eventType,entity_type:entityType,entity_id:entityId,title,body:description,is_read:false})
  }
  function scheduleSnapshot(source=entities){return analyseSchedule(source.tasks||[],source.task_dependencies||[],source.work_calendars?.[0]||null)}
  function scheduleAfterMutation(type,item,mode){
    const source={...entities}
    if(!SCHEDULE_ENTITY_TYPES.has(type))return source
    const rows=[...(source[type]||[])]
    if(mode==='add')rows.push(item)
    else if(mode==='update')source[type]=rows.map(row=>row.id===item.id?item:row)
    else source[type]=rows.filter(row=>row.id!==item.id)
    if(mode==='add')source[type]=rows
    return source
  }
  async function notifyScheduleChange(before,type,item,mode){
    if(!before||!SCHEDULE_ENTITY_TYPES.has(type))return
    const after=scheduleSnapshot(scheduleAfterMutation(type,item,mode)),change=scheduleChange(before,after)
    if(!change)return
    const byId=new Map(after.tasks.map(task=>[task.id,task])),entered=change.entered.map(id=>byId.get(id)?.title).filter(Boolean)
    const parts=[]
    if(change.finishShift>0)parts.push(`La fin prévisionnelle recule de ${change.finishShift} jour${change.finishShift>1?'s':''}.`)
    if(change.finishShift<0)parts.push(`La fin prévisionnelle avance de ${Math.abs(change.finishShift)} jour${Math.abs(change.finishShift)>1?'s':''}.`)
    if(entered.length)parts.push(`${entered.slice(0,3).join(', ')} ${entered.length>1?'deviennent critiques':'devient critique'}.`)
    if(change.left.length)parts.push(`${change.left.length} activité${change.left.length>1?'s quittent':' quitte'} le chemin critique.`)
    const description=parts.join(' '),eventType='schedule.critical_path_changed',actorName=workspace?.current_user?.full_name||'Chef de projet'
    await api.entities.create('activities',{project_id:activeId,event_type:eventType,entity_type:'projects',entity_id:activeId,title:'Chemin critique modifié',description,actor_name:actorName})
    const accessManagers=new Set((projectAccess?.members||[]).filter(access=>access.access_role==='manager').map(access=>access.user_id))
    const candidates=[...(workspace?.members||[]),workspace?.current_user].filter(Boolean),seen=new Set()
    const managers=candidates.filter(member=>{
      if(!member.id||seen.has(member.id)||member.invitation||member.membership_status==='Invitation en attente')return false
      seen.add(member.id)
      const allowed=['Propriétaire','Administrateur','Chef de projet'].includes(member.role)||accessManagers.has(member.id)
      const inApp=member.notify_in_app===undefined||Boolean(Number(member.notify_in_app)),planning=member.notify_status_changes===undefined||Boolean(Number(member.notify_status_changes))
      return allowed&&inApp&&planning
    })
    for(const manager of managers)await api.entities.create('notifications',{project_id:activeId,recipient_id:manager.id,event_type:eventType,entity_type:'projects',entity_id:activeId,title:'Chemin critique modifié',body:description,is_read:false})
  }
  async function addEntity(type,data){
    if(type==='comments'?!permissions.comment:!permissions.editProject)return deny(type==='comments'?'Votre rôle ne permet pas de publier un message.':'Votre rôle dispose uniquement d’un accès en lecture.')
    const payload=type==='comments'?{...data,author_id:data.author_id||workspace?.current_user?.id}:data
    const scheduleBefore=SCHEDULE_ENTITY_TYPES.has(type)?scheduleSnapshot():null
    setSyncState('saving')
    let item
    try{item=await api.entities.create(type,{...payload,project_id:activeId})}catch(reason){setSyncState('error');setError(reason.message||'Impossible de créer cet élément.');throw reason}
    setEntities(current=>({...current,[type]:[...(current[type]||[]),item]}))
    setSyncState('saved');window.setTimeout(()=>setSyncState(current=>current==='saved'?'idle':current),1600)
    let meetingOutcomeCount=0
    if(type==='meetings'){
      const decisionRows=[]
      for(const title of outcomeLines(payload.decisions))decisionRows.push(await api.entities.create('decisions',{project_id:activeId,title,decision_date:String(payload.meeting_date||new Date().toISOString()).slice(0,10),context:`Décision issue de la réunion « ${item.title} »`,decision:title,status:'Décidée',linked_meeting_id:item.id,linked_task_id:payload.linked_task_id||null}))
      const actionRows=outcomeLines(payload.actions).map(parseMeetingAction)
      for(const [index,action] of actionRows.entries())await api.entities.create('action_items',{project_id:activeId,...action,source_type:'Réunion',source_label:item.title,priority:'Moyenne',status:'À faire',progress:0,linked_task_id:payload.linked_task_id||null,linked_meeting_id:item.id,linked_decision_id:decisionRows.length===1?decisionRows[0].id:decisionRows[index]?.id||null})
      meetingOutcomeCount=decisionRows.length+actionRows.length
    }
    if(type==='document_reviews'&&item.reviewer_id&&item.reviewer_id!==workspace?.current_user?.id){
      const page=entities.document_pages.find(row=>row.id===item.page_id)
      await api.entities.create('notifications',{project_id:activeId,recipient_id:item.reviewer_id,event_type:'document.review_requested',entity_type:'document_pages',entity_id:item.page_id,title:'Document à valider',body:`La page « ${page?.title||'Sans titre'} » vous a été confiée pour validation.`,is_read:false})
    }
    await notifyScheduleChange(scheduleBefore,type,item,'add')
    if(!['activities','notifications','attachments','checklist_items','sprint_snapshots','custom_field_values'].includes(type)){
      const isComment=type==='comments', label=ENTITY_LABELS[type]||'Élément', name=item.title||item.name||item.body?.slice(0,55)||label
      await recordEvent({eventType:isComment?'comment.created':`${type}.created`,entityType:isComment?(item.entity_type||'project'):type,entityId:isComment?(item.entity_id||item.id):item.id,title:isComment?'Nouveau message dans le projet':`${label} créé`,description:isComment?`${item.author_name||'Un membre'} : ${item.body}`:name,notify:!isComment&&['tasks','risks','backlog_items'].includes(type)})
      if(isComment){
        const mentioned=Array.isArray(item.mentioned_user_ids)?item.mentioned_user_ids:(()=>{try{return JSON.parse(item.mentioned_user_ids||'[]')}catch{return []}})()
        const documentPage=item.entity_type==='document_pages'?entities.document_pages.find(page=>page.id===item.entity_id):null
        const canReceiveDocumentNotification=member=>{
          if(!documentPage)return true
          const privileged=['Propriétaire','Administrateur'].includes(member.role)
          const hasProjectAccess=privileged||projectAccess?.access_mode==='workspace'||(projectAccess?.members||[]).some(access=>access.user_id===member.id)
          const hasPageAccess=documentPage.access_mode==='project'||documentPage.owner_id===member.id||documentPage.created_by===member.id||privileged||entities.document_page_permissions.some(permission=>permission.page_id===documentPage.id&&permission.user_id===member.id)
          return hasProjectAccess&&hasPageAccess
        }
        const recipients=(workspace?.members||[]).filter(member=>member.id&&member.id!==workspace?.current_user?.id&&!member.invitation&&member.membership_status!=='Invitation en attente'&&canReceiveDocumentNotification(member)&&(member.notify_in_app===undefined||Boolean(Number(member.notify_in_app)))&&(member.notify_comments===undefined||Boolean(Number(member.notify_comments))))
        for(const member of recipients){
          const isMentioned=mentioned.includes(member.id)
          await api.entities.create('notifications',{project_id:activeId,recipient_id:member.id,event_type:isMentioned?'mention.created':'comment.created',entity_type:item.entity_type||'project',entity_id:item.entity_id||item.id,title:isMentioned?`${item.author_name||'Un membre'} vous a mentionné`:'Nouveau message dans le projet',body:item.body,is_read:false})
        }
      }
    }
    const refreshTables=[type,'activities','notifications',...(type==='meetings'?['decisions','action_items']:[]),...(type==='document_pages'?['document_versions']:[]),...(['document_pages','document_reviews','document_page_permissions'].includes(type)?['document_audit_log']:[])]
    setModal(null);await Promise.all([...new Set(refreshTables)].map(table=>reloadProjectTable(table,activeId)));await loadProjects(false);if(type==='meetings'&&meetingOutcomeCount)setNotice(`${meetingOutcomeCount} résultat(s) de réunion relié(s) aux registres Décisions et Actions.`);return item
  }
  async function removeEntity(type,id){
    if(!permissions.deleteProjectContent)return deny('Seuls les responsables du projet peuvent supprimer cet élément.')
    const previous=entities[type]?.find(item=>item.id===id)
    const scheduleBefore=SCHEDULE_ENTITY_TYPES.has(type)?scheduleSnapshot():null
    const displayName=previous?.title||previous?.name||ENTITY_LABELS[type]||'cet élément'
    if(!window.confirm(`Supprimer définitivement « ${displayName} » ?`))return false
    setSyncState('saving')
    try{
      if(type==='document_pages'&&api.documentation?.removePage)await api.documentation.removePage(id)
      else await api.entities.remove(type,id)
    }catch(reason){setSyncState('error');setError(reason.message||'Impossible de supprimer cet élément.');throw reason}
    setEntities(current=>({...current,[type]:(current[type]||[]).filter(item=>item.id!==id)}))
    setSyncState('saved');window.setTimeout(()=>setSyncState(current=>current==='saved'?'idle':current),1600)
    if(previous&&!['activities','notifications','comments','attachments','checklist_items','sprint_snapshots','custom_field_values'].includes(type))await recordEvent({eventType:`${type}.deleted`,entityType:type,entityId:id,title:`${ENTITY_LABELS[type]||'Élément'} supprimé`,description:previous.title||previous.name||'',notify:false})
    await notifyScheduleChange(scheduleBefore,type,previous,'remove')
    await Promise.all([reloadProjectTable(type,activeId),reloadProjectTable('activities',activeId),reloadProjectTable('notifications',activeId),...(['document_pages','document_page_permissions'].includes(type)?[reloadProjectTable('document_audit_log',activeId)]:[])]);await loadProjects(false);setNotice(`${ENTITY_LABELS[type]||'Élément'} supprimé.`);return true
  }
  async function updateEntity(type,id,data){
    if(!permissions.editProject)return deny('Votre rôle dispose uniquement d’un accès en lecture.')
    const previous=entities[type]?.find(item=>item.id===id)
    const scheduleBefore=SCHEDULE_ENTITY_TYPES.has(type)?scheduleSnapshot():null
    setSyncState('saving')
    let item
    try{item=await api.entities.update(type,id,data)}catch(reason){setSyncState('error');setError(reason.message||'Impossible d’enregistrer cette modification.');throw reason}
    setEntities(current=>({...current,[type]:(current[type]||[]).map(row=>row.id===id?item:row)}))
    setSyncState('saved');window.setTimeout(()=>setSyncState(current=>current==='saved'?'idle':current),1600)
    const name=item?.title||item?.name||ENTITY_LABELS[type]||'Élément'
    let recorded=false
    if(previous&&data.status!==undefined&&previous.status!==item.status){await recordEvent({eventType:'status.changed',entityType:type,entityId:id,title:`${name} · ${item.status}`,description:`Statut modifié de « ${previous.status||'Non défini'} » vers « ${item.status} ».`});recorded=true}
    const oldAssignee=previous?.assignee||previous?.assignee_id, nextAssignee=item?.assignee||item?.assignee_id
    if(previous&&(data.assignee!==undefined||data.assignee_id!==undefined)&&oldAssignee!==nextAssignee){await recordEvent({eventType:'assignment.changed',entityType:type,entityId:id,title:`Nouvelle affectation · ${name}`,description:nextAssignee?`Assigné à ${item.assignee||'un membre de l’équipe'}.`:'Affectation retirée.'});recorded=true}
    if(previous&&type==='tasks'&&Number(previous.progress)<100&&Number(item.progress)===100){await recordEvent({eventType:'task.completed',entityType:type,entityId:id,title:`Activité terminée · ${name}`,description:'L’avancement a atteint 100 %.'});recorded=true}
    if(previous&&type==='document_pages'&&data.owner_id!==undefined&&previous.owner_id!==item.owner_id&&item.owner_id&&item.owner_id!==workspace?.current_user?.id){
      await api.entities.create('notifications',{project_id:activeId,recipient_id:item.owner_id,event_type:'document.assigned',entity_type:'document_pages',entity_id:item.id,title:'Document attribué',body:`Vous êtes désormais responsable de la page « ${item.title||'Sans titre'} ».`,is_read:false})
    }
    if(previous&&type==='comments'&&data.resolved_at!==undefined&&!previous.resolved_at&&item.resolved_at&&item.author_id&&item.author_id!==workspace?.current_user?.id){
      await api.entities.create('notifications',{project_id:activeId,recipient_id:item.author_id,event_type:'document.comment_resolved',entity_type:item.entity_type||'document_pages',entity_id:item.entity_id,title:'Discussion résolue',body:`La discussion « ${String(item.anchor_text||item.body||'').slice(0,120)} » a été marquée comme résolue.`,is_read:false})
    }
    await notifyScheduleChange(scheduleBefore,type,item,'update')
      if(previous&&!recorded&&!['notifications','activities','comments','checklist_items','sprint_snapshots','custom_field_values','document_pages','document_versions','document_links','document_reviews'].includes(type))await recordEvent({eventType:`${type}.updated`,entityType:type,entityId:id,title:`${ENTITY_LABELS[type]||'Élément'} mis à jour`,description:name,notify:false})
    if(type==='backlog_items'){
      const nextItems=entities.backlog_items.map(row=>row.id===id?item:row)
      const sprintIds=[...new Set([previous?.sprint_id,item?.sprint_id].filter(Boolean))]
      for(const sprintId of sprintIds)await createSprintSnapshot(sprintId,nextItems,false)
    }
    const refreshTables=[type,'activities','notifications',...(type==='backlog_items'?['sprint_snapshots']:[]),...(type==='document_pages'?['document_versions']:[]),...(['document_pages','document_reviews','document_page_permissions'].includes(type)||type==='comments'&&item.entity_type==='document_pages'?['document_audit_log']:[])]
    await Promise.all([...new Set(refreshTables)].map(table=>reloadProjectTable(table,activeId)))
    await loadProjects(false)
    return item
  }
  async function createSprintSnapshot(sprintId,items=entities.backlog_items,reload=true){
    if(!sprintId||!activeId)return
    const sprintItems=items.filter(row=>row.sprint_id===sprintId)
    const completed=sprintItems.filter(row=>row.status==='Terminé')
    const total=sprintItems.reduce((sum,row)=>sum+Number(row.story_points||0),0)
    const done=completed.reduce((sum,row)=>sum+Number(row.story_points||0),0)
    await api.entities.create('sprint_snapshots',{project_id:activeId,sprint_id:sprintId,snapshot_date:new Date().toISOString().slice(0,10),total_points:total,remaining_points:Math.max(0,total-done),completed_points:done,item_count:sprintItems.length,completed_count:completed.length})
    if(reload)await loadEntities(activeId)
  }
  async function saveCustomValue(fieldId,entityType,entityId,value){const existing=entities.custom_field_values.find(row=>row.field_id===fieldId&&row.entity_type===entityType&&row.entity_id===entityId);return existing?updateEntity('custom_field_values',existing.id,{value_text:String(value??'')}):addEntity('custom_field_values',{field_id:fieldId,entity_type:entityType,entity_id:entityId,value_text:String(value??'')})}
  async function updateCharter(data){if(!permissions.manageProject)return deny('Votre rôle ne permet pas de modifier les informations du projet.');await api.projects.update(activeId,data);await recordEvent({eventType:'project.updated',entityType:'projects',entityId:activeId,title:'Informations du projet mises à jour',description:data.name||active?.name,notify:false});await loadEntities(activeId);await loadProjects(false)}
  async function attachMedia(entityType,entityId){
    if(!permissions.editProject)return deny('Votre rôle dispose uniquement d’un accès en lecture.')
    try{
      setError('')
      const added=await api.media.attach({project_id:activeId,entity_type:entityType,entity_id:entityId})
      if(added.length){
        await loadEntities(activeId)
        setNotice(`${added.length} illustration${added.length>1?'s':''} ajoutée${added.length>1?'s':''}.`)
      }
      return added
    }catch(reason){
      const technical=String(reason?.message||'')
      const message=/row-level security|permission denied/i.test(technical)
        ? "L’image n’a pas pu être enregistrée. Vérifiez vos droits sur ce projet puis réessayez."
        : technical||"Impossible d’ajouter cette image."
      setError(message)
      throw new Error(message)
    }
  }
  async function updateBranding(data){if(!permissions.manageProject)return deny('Votre rôle ne permet pas de personnaliser ce projet.');await api.projects.update(activeId,{theme_color:data.theme_color});if(data.upload_logo)await api.projects.uploadLogo(activeId);setModal(null);await loadProjects(false)}
  async function renameWorkspace(data){if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent modifier cet espace.');setWorkspace(await api.workspace.update(data))}
  async function updateNotificationPreferences(data){
    try{
      setError('')
      setWorkspace(await api.workspace.updatePreferences(data))
    }catch(reason){
      const message=reason?.message||'Impossible d’enregistrer les préférences de notification.'
      setError(message)
      throw reason
    }
  }
  async function updateProfile(data){
    try{setError('');setWorkspace(await api.workspace.updateProfile(data));setNotice('Profil enregistré.')}
    catch(reason){setError(reason.message||'Impossible de mettre à jour le profil.');throw reason}
  }
  async function startCheckout(data){
    if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent gérer la facturation.')
    try{setError('');const result=await api.billing.createCheckout(data);if(!result?.checkout_url)throw new Error('Lien de paiement indisponible.');window.location.assign(result.checkout_url)}
    catch(reason){setError(reason.message||'Impossible de préparer le paiement.')}
  }
  async function submitManualPayment(data){
    if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent gérer la facturation.')
    try{setError('');const result=await api.billing.submitManual(data);setWorkspace(result.workspace);setNotice(result.message||'Demande de paiement transmise.')}
    catch(reason){setError(reason.message||'Impossible de transmettre cette demande de paiement.');throw reason}
  }
  async function redeemPromotionCode(code){
    if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent activer un code promotionnel.')
    try{setError('');const result=await api.billing.redeemPromotionCode(code);setWorkspace(result.workspace);setNotice(result.message||'Code promotionnel activé.');return result}
    catch(reason){setError(reason.message||'Impossible d’activer ce code promotionnel.');throw reason}
  }
  async function reviewManualPayment(data){
    try{setError('');const result=await api.billing.reviewManual(data);setWorkspace(result.workspace);setNotice(data.decision==='approved'?'Paiement confirmé et abonnement activé.':'Demande de paiement refusée.')}
    catch(reason){setError(reason.message||'Impossible de traiter cette demande.');throw reason}
  }
  async function analyzeProject(question){return api.assistant.analyze(activeId,question)}
  async function inviteMember(data){
    if(!permissions.inviteMembers)return deny('Votre rôle ne permet pas d’inviter des membres.')
    try { setError('');const next=await api.workspace.invite(data);setWorkspace(next);if(activeId&&data.project_ids?.includes(activeId)&&api.projects.access)setProjectAccess(await api.projects.access(activeId));setNotice(next?.invite_result?.message||'Invitation créée.');setInviteProject(null);setModal(null) }
    catch (reason) { setError(reason.message || "Impossible de créer l’invitation") }
  }
  async function removeMember(id){
    if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent retirer un membre.')
    try { setError(''); setWorkspace(await api.workspace.removeMember(id)) }
    catch (reason) { setError(reason.message || "Impossible de retirer ce membre") }
  }
  const currentUser=workspace?.current_user
  const tr=(french,english)=>copy(language,french,english)
  const permissions=permissionsFor(currentUser?.role)
  const visibleProjectMembers=active?.access_mode==='restricted'
    ? (workspace?.members||[]).filter(member=>['Propriétaire','Administrateur'].includes(member.role)||(projectAccess?.members||[]).some(access=>access.user_id===member.id))
    : (workspace?.members||[])
  function deny(message){setError(message);return null}
  async function signOut(){try{setError('');setMobileNav(false);await cloudAuth.signOut()}catch(reason){setError(reason.message||'Impossible de vous déconnecter.')}}
  async function updateMemberRole(id,role){if(!permissions.manageWorkspace)return deny('Seuls le propriétaire et les administrateurs peuvent modifier les rôles.');try{setError('');setWorkspace(await api.workspace.updateMemberRole(id,role))}catch(reason){setError(reason.message||'Impossible de modifier ce rôle')}}
  async function saveProjectAccess(data){try{setError('');const next=await api.projects.setAccess(activeId,data);setProjectAccess(next);setProjects(rows=>rows.map(project=>project.id===activeId?{...project,access_mode:next.access_mode}:project));setNotice('Accès au projet mis à jour.');setModal(null)}catch(reason){setError(reason.message||'Impossible de modifier les accès.');throw reason}}
  function toggleTheme(){setDark(value=>{const next=!value;localStorage.setItem('kavelyo-theme',next?'dark':'light');return next})}
  function openProjectView(nextView,nextAgileTab){preloadView(nextView);startViewTransition(()=>{if(nextAgileTab)setAgileTab(nextAgileTab);setView(nextView)});setMobileNav(false);setKnowledgeOpen(false)}
  function openKnowledgeDocument(row){setActiveId(row.project_id);setDocumentTargetId(row.id);setKnowledgeOpen(false);openProjectView('documentation')}
  function openMeetingMinutes(pageId){setDocumentTargetId(pageId);openProjectView('documentation')}
  async function generateMeetingMinutes(meeting){
    const existingLink=entities.document_links.find(link=>link.entity_type==='meetings'&&link.entity_id===meeting.id)
    const existingPage=existingLink&&entities.document_pages.find(page=>page.id===existingLink.page_id)
    if(existingPage){openMeetingMinutes(existingPage.id);return existingPage}
    const linkedTask=entities.tasks.find(task=>task.id===meeting.linked_task_id)
    const linkedDecisions=entities.decisions.filter(row=>row.linked_meeting_id===meeting.id)
    const linkedActions=entities.action_items.filter(row=>row.linked_meeting_id===meeting.id)
    const meetingDate=meeting.meeting_date?new Intl.DateTimeFormat(localeFor(language),{dateStyle:'long',timeStyle:'short'}).format(new Date(meeting.meeting_date)):'Non précisée'
    const decisionLines=linkedDecisions.length?linkedDecisions.map(row=>`- ${row.decision||row.title}${row.owner?` — ${row.owner}`:''}`):outcomeLines(meeting.decisions).map(row=>`- ${row}`)
    const actionLines=linkedActions.length?linkedActions.map(row=>`- [ ] ${row.title}${row.owner?` — Responsable : ${row.owner}`:''}${row.due_date?` — Échéance : ${date(row.due_date)}`:''}`):outcomeLines(meeting.actions).map(row=>`- [ ] ${row}`)
    const content=[
      `# Compte rendu — ${meeting.title}`,
      '',`**Date :** ${meetingDate}`,`**Participants :** ${meeting.participants||'Non précisés'}`,
      linkedTask?`**Activité liée :** ${linkedTask.wbs_code?`${linkedTask.wbs_code} · `:''}${linkedTask.title}`:'',
      '','## Ordre du jour','',meeting.agenda||'Aucun ordre du jour renseigné.',
      '','## Points discutés','',meeting.meeting_notes||'À compléter pendant la relecture du compte rendu.',
      '','## Décisions','',...(decisionLines.length?decisionLines:['Aucune décision consignée.']),
      '','## Actions','',...(actionLines.length?actionLines:['Aucune action consignée.']),
      '','---','',`Compte rendu généré depuis la réunion « ${meeting.title} ».`,
    ].filter((line,index,rows)=>line!==''||rows[index-1]!=='').join('\n')
    const page=await addEntity('document_pages',{title:`Compte rendu — ${meeting.title}`,content,status:'Brouillon',template_key:'meeting',owner_id:currentUser?.id||null,access_mode:'project',sort_order:entities.document_pages.length})
    if(!page)return null
    await addEntity('document_links',{page_id:page.id,entity_type:'meetings',entity_id:meeting.id,entity_label:meeting.title})
    setNotice('Le compte rendu a été créé en brouillon dans la Documentation du projet.')
    openMeetingMinutes(page.id)
    return page
  }
  async function saveMeetingSession(meeting,session,{finish=false}={}){
    const decisionsText=String(session.decisions||''),actionsText=String(session.actions||''),meetingNotes=String(session.notes||'')
    const existingDecisions=new Set(entities.decisions.filter(row=>row.linked_meeting_id===meeting.id).map(row=>String(row.decision||row.title||'').trim().toLocaleLowerCase('fr')))
    const existingActions=new Set(entities.action_items.filter(row=>row.linked_meeting_id===meeting.id).map(row=>String(row.title||'').trim().toLocaleLowerCase('fr')))
    const updated=await updateEntity('meetings',meeting.id,{meeting_notes:meetingNotes,decisions:decisionsText,actions:actionsText,...(finish?{status:'Terminée',ended_at:new Date().toISOString()}:{})})
    for(const title of outcomeLines(decisionsText)){const key=title.toLocaleLowerCase('fr');if(!existingDecisions.has(key)){await addEntity('decisions',{title,decision_date:String(meeting.meeting_date||new Date().toISOString()).slice(0,10),context:`Décision issue de la réunion « ${meeting.title} »`,decision:title,status:'Décidée',linked_meeting_id:meeting.id,linked_task_id:meeting.linked_task_id||null});existingDecisions.add(key)}}
    for(const actionLine of outcomeLines(actionsText)){const action=parseMeetingAction(actionLine),key=action.title?.toLocaleLowerCase('fr');if(key&&!existingActions.has(key)){await addEntity('action_items',{...action,source_type:'Réunion',source_label:meeting.title,priority:'Moyenne',status:'À faire',progress:0,linked_task_id:meeting.linked_task_id||null,linked_meeting_id:meeting.id});existingActions.add(key)}}
    setNotice(finish?'Réunion terminée. Les décisions et actions ont été transférées sans doublon.':'Séance enregistrée. Les nouveaux résultats sont reliés aux registres.')
    return updated
  }
  async function readNotification(item){
    if(item._platform){const updated=await api.admin.readAlert(item.id);setWorkspace(current=>({...current,platform_alerts:(current.platform_alerts||[]).map(row=>row.id===item.id?updated:row)}));if(item.target==='admin-incidents'){location.hash='admin-incidents';setView('admin');setNotificationOpen(false)};return}
    const updated=await api.entities.update('notifications',item.id,{is_read:true});setEntities(current=>({...current,notifications:current.notifications.map(row=>row.id===item.id?updated:row)}))
    if(item.entity_type==='document_pages'&&item.entity_id){setActiveId(item.project_id);setDocumentTargetId(item.entity_id);setNotificationOpen(false);openProjectView('documentation')}
  }
  async function readAllNotifications(){const unread=visibleNotifications.filter(item=>!Number(item.is_read));await Promise.all(unread.map(item=>item._platform?api.admin.readAlert(item.id):api.entities.update('notifications',item.id,{is_read:true})));const ids=new Set(unread.map(item=>item.id));setEntities(current=>({...current,notifications:current.notifications.map(item=>ids.has(item.id)?{...item,is_read:true}:item)}));setWorkspace(current=>current?{...current,platform_alerts:(current.platform_alerts||[]).map(item=>ids.has(item.id)?{...item,is_read:true}:item)}:current)}
  const visibleNotifications=useMemo(()=>[...(workspace?.platform_alerts||[]).map(item=>({...item,_platform:true})),...entities.notifications.filter(item=>!item.recipient_id||item.recipient_id===currentUser?.id)].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)),[workspace?.platform_alerts,entities.notifications,currentUser?.id])
  const unreadNotifications=useMemo(()=>visibleNotifications.filter(item=>!Number(item.is_read)).length,[visibleNotifications])
  const navEnglish={dashboard:'Overview',charter:'Project information',documentation:'Project documentation',tasks:'Predictive planning',scrum:'Scrum & Sprints',impact:'Impact chain',assistant:'Project assistant',actions:'Actions',raid:'RAID register',automations:'Automations',team:'Team',stakeholders:'Stakeholders & RACI',suppliers:'Suppliers & Procurement',finance:'Budget & Costs',reports:'Reports & Exports',governance:'Governance','custom-fields':'Custom fields',risks:'Risks',meetings:'Meetings'}
  const visibleNav=(active?NAV.filter(([id])=>moduleAllowed(active.methodology,id)):NAV).map(([id,label,Icon])=>[id,language==='en'?(navEnglish[id]||label):label,Icon])
  const currentPlan=workspace?.plans?.find(plan=>plan.code===(workspace?.subscription?.plan_code||'discovery'))
  const advancedAssistant=Boolean(currentPlan?.features?.assistant)

  return <div className={`app-shell${dark?' dark':''}${mobileNav?' mobile-nav-open':''}`}>
    <a className="skip-link" href="#main-content">{tr('Aller au contenu principal','Skip to main content')}</a>
    {mobileNav&&<button className="mobile-nav-backdrop" aria-label="Fermer le menu" onClick={()=>setMobileNav(false)}/>}
    <aside className={`sidebar${mobileNav?' open':''}`}>
      <div className="brand"><img src="./assets/kavelyo-logo.png"/><div><strong>Kavelyo</strong><span>Pilotage de projets</span></div><button className="mobile-nav-close" aria-label="Fermer le menu" onClick={()=>setMobileNav(false)}><X size={21}/></button></div>
      <div className="workspace-label">{tr('ESPACE DE TRAVAIL','WORKSPACE')}</div>
      <button className="project-switcher" onClick={()=>{setModal('workspace-switcher');setMobileNav(false)}} style={{'--project-color':active?.theme_color||'#4f46e5'}}>{active?.logo_url?<img className="project-avatar project-logo" src={active.logo_url} alt=""/>:<span className="project-avatar">{active?.name?.[0]||workspace?.workspace?.name?.[0]||'J'}</span>}<span><b>{workspace?.workspace?.name||'Mon espace Kavelyo'}</b><small>{active?.name||'Aucun projet sélectionné'}</small></span><ChevronRight size={16}/></button>
      <nav>{visibleNav.map(([id,label,Icon])=><button key={id} data-telemetry-action={`navigation:${id}`} className={view===id?'active':''} onPointerEnter={()=>preloadView(id)} onFocus={()=>preloadView(id)} onClick={()=>openProjectView(id)}><Icon size={18}/><span>{label}</span>{id==='risks'&&stats.critical>0?<em>{stats.critical}</em>:null}</button>)}</nav>
      <div className="sidebar-bottom">{workspace?.is_platform_admin&&<button data-telemetry-action="navigation:admin" className={view==='admin'?'active':''} onPointerEnter={()=>preloadView('admin')} onFocus={()=>preloadView('admin')} onClick={()=>openProjectView('admin')}><Shield size={18}/>{tr('Administration SaaS','SaaS administration')}</button>}<button data-telemetry-action="navigation:knowledge" className={view==='knowledge'?'active':''} onPointerEnter={()=>preloadView('knowledge')} onFocus={()=>preloadView('knowledge')} onClick={()=>openProjectView('knowledge')}><Library size={18}/>{tr('Base de connaissances','Knowledge base')}</button><button data-telemetry-action="navigation:workspace" className={view==='workspace'?'active':''} onClick={()=>openProjectView('workspace')}><Building2 size={18}/>{tr('Espace & accès','Workspace & access')}</button><button data-telemetry-action="open:project-portfolio" onClick={()=>{setModal('projects');setMobileNav(false)}}><FolderKanban size={18}/>{tr('Tous les projets','All projects')}</button><button data-telemetry-action="navigation:settings" onClick={()=>openProjectView('settings')}><Settings size={18}/>{tr('Paramètres','Settings')}</button></div>
      <div className="user-chip"><div className="avatar">{(currentUser?.full_name||'CP').split(' ').map(part=>part[0]).slice(0,2).join('')}</div><div><b>{currentUser?.full_name||'Chef de projet'}</b><small>{currentUser?.role||'Administrateur local'}</small></div><MoreHorizontal size={17}/></div>
      {(isDesktopCloud||(!window.kavelyo&&new URLSearchParams(window.location.search).get('preview')!=='1'))&&<button className="sidebar-signout" onClick={signOut}><LogOut size={16}/><span>{tr('Déconnexion','Sign out')}</span></button>}
    </aside>
    <main>
      <header className="app-header"><button className="icon-btn mobile-menu-btn" aria-label={tr('Ouvrir le menu','Open menu')} onClick={()=>setMobileNav(true)}><Menu size={21}/></button><span className="mobile-header-brand"><img src="./assets/kavelyo-logo.png" alt=""/>Kavelyo</span><button className="icon-btn mobile-search-btn" aria-label={tr('Recherche globale','Global search')} aria-expanded={mobileSearchOpen} onClick={()=>{setMobileSearchOpen(value=>!value);setTimeout(()=>searchRef.current?.focus(),0)}}>{mobileSearchOpen?<X size={19}/>:<Search size={19}/>}</button><div className={`search${mobileSearchOpen?' mobile-search-open':''}`}><Search size={17}/><input ref={searchRef} type="search" aria-label={tr('Recherche globale','Global search')} placeholder={tr('Rechercher partout…','Search everywhere…')} value={query} onChange={e=>setQuery(e.target.value)}/><kbd aria-hidden="true">⌘ K</kbd></div>{syncState!=='idle'&&<span className={`sync-indicator ${syncState}`} role="status" aria-live="polite">{syncState==='saving'?<Clock3 size={14}/>:syncState==='saved'?<CheckCircle2 size={14}/>:<ShieldAlert size={14}/>}<span>{syncState==='saving'?tr('Enregistrement…','Saving…'):syncState==='saved'?tr('Enregistré','Saved'):tr('Échec de synchronisation','Sync failed')}</span></span>}{online&&realtimeState!=='connected'&&<span className={`sync-indicator ${realtimeState}`} role="status" aria-live="polite"><Repeat2 className="spin" size={14}/><span>{realtimeState==='connecting'?tr('Connexion temps réel…','Connecting live updates…'):tr('Reconnexion…','Reconnecting…')}</span></span>}<button className="icon-btn" aria-label={dark?tr('Activer le mode clair','Use light mode'):tr('Activer le mode sombre','Use dark mode')} title={dark?tr('Mode clair','Light mode'):tr('Mode sombre','Dark mode')} onClick={toggleTheme}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="icon-btn knowledge-trigger" data-telemetry-action="open:knowledge-quick" aria-label={tr('Ouvrir la documentation','Open documentation')} aria-haspopup="dialog" aria-expanded={knowledgeOpen} title={tr('Documentation','Documentation')} onPointerEnter={()=>preloadView('knowledge')} onFocus={()=>preloadView('knowledge')} onClick={()=>{setKnowledgeOpen(value=>!value);setNotificationOpen(false)}}><BookOpen size={18}/></button><button className="icon-btn notification-trigger" aria-label={unreadNotifications?`${tr('Notifications','Notifications')}, ${unreadNotifications}`:tr('Notifications','Notifications')} aria-haspopup="true" aria-expanded={notificationOpen} title={tr('Notifications','Notifications')} onClick={()=>{setNotificationOpen(value=>!value);setKnowledgeOpen(false)}}><Bell size={18}/>{unreadNotifications>0&&<span className="notification-badge">{unreadNotifications>9?'9+':unreadNotifications}</span>}</button>{permissions.createProject&&<button className="btn primary header-create" aria-label={tr('Créer un projet','Create a project')} title={tr('Créer un projet','Create a project')} onClick={()=>setModal('project')}><Plus size={17}/><span>{tr('Créer','Create')}</span></button>}{knowledgeOpen&&<KnowledgeQuickPanel activeProject={active} onClose={()=>setKnowledgeOpen(false)} onLoad={loadKnowledge} onOpen={openKnowledgeDocument} onOpenHub={()=>openProjectView('knowledge')} onOpenProject={()=>active&&openProjectView('documentation')}/>} {notificationOpen&&<NotificationCenter notifications={visibleNotifications} onRead={readNotification} onReadAll={readAllNotifications} onClose={()=>setNotificationOpen(false)}/>}</header>
      <div className="global-search-host"><GlobalSearchResults query={query} onClose={()=>{setQuery('');setMobileSearchOpen(false)}} onSelect={(row,kind)=>{if(kind.view==='documentation')openKnowledgeDocument(row);else{setActiveId(row.project_id);openProjectView(kind.view,kind.subtab)}setQuery('');setMobileSearchOpen(false)}}/></div>
      <section id="main-content" tabIndex="-1" className={`content${active&&!['workspace','settings','admin','knowledge'].includes(view)?' project-content':''}`} style={active?{'--project-color':active.theme_color||'#4f46e5'}:undefined}>
        {!online&&<div className="offline-banner" role="status"><Database size={16}/><span><b>{tr('Connexion interrompue','Connection interrupted')}</b> {tr('Les changements cloud reprendront après le retour du réseau.','Cloud changes will resume when the network is available.')}</span></div>}
        <SubscriptionNotice workspace={workspace} onOpen={()=>openProjectView('workspace')}/>
        {error&&<div className="app-error" role="alert"><span>{error}</span><button type="button" aria-label="Fermer le message d’erreur" onClick={()=>setError('')}>×</button></div>}
        {notice&&<div className="app-notice" role="status" aria-live="polite"><span>{notice}</span><button type="button" aria-label="Fermer le message" onClick={()=>setNotice('')}>×</button></div>}
        <Suspense fallback={<ViewLoading/>}><div key={`${activeId||'workspace'}:${view}`} className={`view-stage${viewPending?' is-pending':''}`} aria-busy={viewPending||undefined}>
        {booting ? <AppBootLoading/> : view==='admin'&&workspace?.is_platform_admin ? <><div className="page-title"><div><span className="eyebrow">KAVELYO OPERATIONS</span><h1>{tr('Administration SaaS','SaaS administration')}</h1><p>{tr('Supervisez les comptes, abonnements, formations, paiements et notifications.','Monitor accounts, subscriptions, training, payments and notifications.')}</p></div></div><AdminView realtimeVersion={adminRealtimeRevision} plans={workspace.plans||[]} onLoad={api.admin.dashboard} onReadiness={api.admin.readiness} onMonitoring={api.admin.monitoring} onManageIncident={api.admin.manageIncident} onAudit={api.admin.audit} onPrivacyRequests={api.admin.privacyRequests} onManagePrivacyRequest={api.admin.managePrivacyRequest} onRefunds={api.admin.refunds} onManage={api.admin.manageSubscription} onCreatePromotion={api.admin.createPromotionCode} onSetPromotionActive={api.admin.setPromotionCodeActive} onTrainingOverview={api.admin.trainingOverview} onCreateTrainingPartner={api.admin.createTrainingPartner} onCreateTrainingSession={api.admin.createTrainingSession} onAddTrainingLearners={api.admin.addTrainingLearners} onSetTrainingSessionStatus={api.admin.setTrainingSessionStatus} onUpdateChannel={api.admin.updateChannel}/></>
        : view==='workspace' ? <><div className="page-title"><div><span className="eyebrow">ORGANISATION</span><h1>{tr('Espace de travail','Workspace')}</h1><p>{tr('Gérez les membres, les rôles et les canaux de notification.','Manage members, roles and notification channels.')}</p></div></div><WorkspaceView data={workspace} canManage={permissions.manageWorkspace} canInvite={permissions.inviteMembers} onRename={renameWorkspace} onInvite={()=>{setInviteProject(null);setModal('invite-member')}} onRemove={removeMember} onUpdateRole={updateMemberRole} onUpdatePreferences={updateNotificationPreferences} onCheckout={startCheckout} onRedeemPromotion={redeemPromotionCode} onManualPayment={submitManualPayment} onReviewPayment={reviewManualPayment} onExportWorkspace={exportWorkspaceArchive} onRestoreWorkspace={importWorkspaceArchive}/></>
        : view==='knowledge' ? <KnowledgeHub onLoad={loadKnowledge} onOpen={openKnowledgeDocument} onTouch={touchKnowledge}/>
        : view==='settings' ? <><div className="page-title"><div><span className="eyebrow">APPLICATION</span><h1>{tr('Paramètres','Settings')}</h1><p>{tr('Votre profil et la configuration de cette installation.','Your profile and this installation’s configuration.')}</p></div></div><SettingsView language={language} currentUser={currentUser} onUpdateProfile={updateProfile}/></>
        : !active&&permissions.createProject ? <FirstRunWizard currentUser={currentUser} onUpdateProfile={updateProfile} onCreateProject={createProject}/>
        : !active ? <Empty language={language} canCreate={false} canInvite={permissions.inviteMembers} onCreate={()=>setModal('project')} onInvite={()=>setModal('invite-member')} onProfile={()=>setView('settings')}/> : <>
          <ProjectHeader active={active} view={view} agileTab={agileTab} members={visibleProjectMembers} presence={projectPresence} canManage={Boolean(projectAccess?.can_manage)} canInvite={permissions.inviteMembers&&Boolean(projectAccess?.can_manage)} onNavigate={openProjectView} onAccess={()=>setModal('project-access')} onShare={()=>{setInviteProject(active);setModal('invite-member')}} onBranding={()=>setModal('branding')}/>
          {permissions.readOnly&&<div className="read-only-banner"><ShieldAlert size={15}/><span><b>{tr('Mode lecture seule','Read-only mode')}</b> {tr(`Votre rôle « ${currentUser?.role} » permet de consulter le projet sans le modifier.`,`Your role allows you to view this project without editing it.`)}</span></div>}
          {view!=='scrum'&&<div className="page-title compact-title"><div><span className="eyebrow">{active.code||tr('PROJET','PROJECT')}</span><h1>{view==='dashboard'?tr('Vue d’ensemble','Overview'):view==='activity'?tr('Activité du projet','Project activity'):visibleNav.find(n=>n[0]===view)?.[1]||tr('Paramètres','Settings')}</h1><p>{view==='dashboard'?tr('Les signaux essentiels pour prendre les bonnes décisions.','Essential signals for making informed decisions.'):view==='activity'?tr('Messages, notifications et historique des changements.','Messages, notifications and change history.'):active.name}</p></div>{permissions.editProject&&['tasks','risks','team','meetings'].includes(view)&&<button className="btn primary" onClick={()=>setModal(view)}><Plus size={17}/>{tr('Ajouter','Add')}</button>}</div>}
          {view==='dashboard'&&<Dashboard active={active} entities={entities} stats={stats} setView={openProjectView} setAgileTab={setAgileTab}/>}
          {view==='impact'&&<ImpactCenter project={active} entities={entities} onCreate={addEntity} onDelete={removeEntity} onNavigate={target=>openProjectView(target,target==='scrum'?'backlog':undefined)}/>}
          {view==='assistant'&&<ProjectAssistant project={active} entities={entities} advancedAvailable={advancedAssistant} onAnalyze={analyzeProject} onNavigate={target=>openProjectView(target,target==='scrum'?'backlog':undefined)}/>}
          {view==='actions'&&<ActionTracker
            actions={entities.action_items} tasks={entities.tasks} risks={entities.risks} meetings={entities.meetings} decisions={entities.decisions}
            onCreate={data=>addEntity('action_items',data)} onUpdate={(id,data)=>updateEntity('action_items',id,data)} onDelete={id=>removeEntity('action_items',id)}/>
          }
          {view==='raid'&&<RaidCenter
            risks={entities.risks} issues={entities.issues} decisions={entities.decisions}
            dependencies={entities.task_dependencies} tasks={entities.tasks}/>
          }
          {view==='automations'&&<AutomationCenter projectId={activeId} canManage={permissions.manageProject} realtimeVersion={realtimeRevision.automation_rules||0}/>}
          {view==='charter'&&<Charter project={active} onSave={updateCharter}/>}
          {view==='documentation'&&<DocumentationCenter
            project={active} pages={entities.document_pages} versions={entities.document_versions} links={entities.document_links} reviews={entities.document_reviews} initialSelectedId={documentTargetId}
            attachments={entities.attachments} comments={entities.comments} members={workspace?.members||[]} currentUser={currentUser}
            entities={entities} canEdit={permissions.editProject} onCreate={addEntity} onUpdate={updateEntity} onDelete={removeEntity}
            onComment={data=>addEntity('comments',data)} onUpdateComment={(id,data)=>updateEntity('comments',id,data)} onRefreshAlerts={refreshDocumentAlerts} onAttach={id=>attachMedia('document_pages',id)}/>
          }
          {view==='tasks'&&<Tasks methodology={active.methodology} rows={entities.tasks} dependencies={entities.task_dependencies} calendars={entities.work_calendars} items={entities.backlog_items} sprints={entities.sprints} team={entities.team} members={workspace?.members||[]} attachments={entities.attachments} comments={entities.comments} activities={entities.activities} checklist={entities.checklist_items} customFields={entities.custom_fields} customValues={entities.custom_field_values} currentUser={currentUser} query={deferredQuery} onAttach={id=>attachMedia('tasks',id)} onComment={data=>addEntity('comments',data)} onAddChecklist={data=>addEntity('checklist_items',data)} onUpdateChecklist={(id,data)=>updateEntity('checklist_items',id,data)} onDeleteChecklist={id=>removeEntity('checklist_items',id)} onSaveCustomValue={saveCustomValue} onCreateDependency={data=>addEntity('task_dependencies',data)} onDeleteDependency={id=>removeEntity('task_dependencies',id)} onSaveCalendar={async data=>{const current=entities.work_calendars[0];return current?updateEntity('work_calendars',current.id,data):addEntity('work_calendars',data)}} onDelete={id=>removeEntity('tasks',id)} onUpdate={(id,data)=>updateEntity('tasks',id,data)}/>}
          {view==='scrum'&&<ScrumView
            project={active} sprints={entities.sprints} events={entities.scrum_events} eventEntries={entities.scrum_event_entries}
            items={entities.backlog_items} tasks={entities.tasks} attachments={entities.attachments} comments={entities.comments}
            activities={entities.activities} checklist={entities.checklist_items} customFields={entities.custom_fields} customValues={entities.custom_field_values}
            snapshots={entities.sprint_snapshots} team={entities.team} members={workspace?.members||[]} currentUser={currentUser}
            activeTab={agileTab} onTabChange={setAgileTab} onAttach={id=>attachMedia('backlog_items',id)} onComment={data=>addEntity('comments',data)}
            onAddChecklist={data=>addEntity('checklist_items',data)} onUpdateChecklist={(id,data)=>updateEntity('checklist_items',id,data)}
            onDeleteChecklist={id=>removeEntity('checklist_items',id)} onSaveCustomValue={saveCustomValue} onSnapshot={createSprintSnapshot}
            onCreate={addEntity} onUpdate={updateEntity} onDelete={removeEntity} onUpdateProject={updateCharter}
          />}
          {view==='suppliers'&&<SupplierManagement projectId={activeId} currency={active.currency||'XOF'} data={entities} tasks={entities.tasks} risks={entities.risks} onCreate={addEntity} onDelete={removeEntity} onReload={()=>loadEntities(activeId)}/>}
          {view==='finance'&&<FinancialView project={active} costs={entities.cost_entries} team={entities.team} tasks={entities.tasks} timeEntries={entities.time_entries} suppliers={entities.suppliers} onCreate={data=>addEntity('cost_entries',data)} onDelete={id=>removeEntity('cost_entries',id)} onUpdateProject={updateCharter}/>}
          {view==='governance'&&<GovernanceView project={active} changes={entities.change_requests} issues={entities.issues} decisions={entities.decisions} tasks={entities.tasks} risks={entities.risks} meetings={entities.meetings} onCreate={addEntity} onUpdate={updateEntity} onDelete={removeEntity}/>}
          {view==='stakeholders'&&<StakeholderManagement stakeholders={entities.stakeholders} raci={entities.raci_assignments} conflicts={entities.conflicts} communications={entities.communication_plans} tasks={entities.tasks} team={entities.team} onCreate={addEntity} onUpdate={updateEntity} onDelete={removeEntity}/>}
          {view==='reports'&&<ReportCenter project={active} entities={entities} canManage={permissions.manageProject} realtimeVersion={realtimeRevision.report_schedules||0} onImport={importProjectArchive} onJiraImport={importJiraProject}/>}
          {view==='custom-fields'&&<CustomFieldsView fields={entities.custom_fields} canEdit={permissions.manageProject} onCreate={data=>addEntity('custom_fields',data)} onDelete={id=>removeEntity('custom_fields',id)}/>}
          {view==='risks'&&<Risks rows={entities.risks} tasks={entities.tasks} query={deferredQuery} onDelete={id=>removeEntity('risks',id)}/>}
          {view==='team'&&<ResourceManagement members={entities.team} tasks={entities.tasks} entries={entities.time_entries} query={deferredQuery} onCreateEntry={data=>addEntity('time_entries',data)} onUpdateEntry={(id,data)=>updateEntity('time_entries',id,data)} onDeleteEntry={id=>removeEntity('time_entries',id)} onDeleteMember={id=>removeEntity('team',id)}/>}
          {view==='meetings'&&<Meetings rows={entities.meetings} tasks={entities.tasks} decisions={entities.decisions} actions={entities.action_items} pages={entities.document_pages} links={entities.document_links} query={deferredQuery} canEdit={permissions.editProject} onUpdate={(id,data)=>updateEntity('meetings',id,data)} onSaveSession={saveMeetingSession} onGenerateMinutes={generateMeetingMinutes} onOpenMinutes={openMeetingMinutes} onDelete={id=>removeEntity('meetings',id)}/>}
          {view==='activity'&&<ActivityView project={active} comments={entities.comments} activities={entities.activities} members={workspace?.members||[]} currentUser={currentUser} onComment={data=>addEntity('comments',data)}/>}
        </>}
        </div></Suspense>
      </section>
    </main>
    {modal==='project'&&<Modal title={tr('Créer un projet','Create a project')} onClose={()=>setModal(null)}><ProjectForm customTemplates={customTemplates} onRemoveTemplate={removeProjectTemplate} onSubmit={createProject} onCancel={()=>setModal(null)}/></Modal>}
    {modal==='projects'&&<Modal title={tr('Portefeuille de projets','Project portfolio')} onClose={()=>setModal(null)}><div className="project-list">{projects.map(p=><div className="project-list-row" key={p.id}><button className="project-open" style={{'--project-color':p.theme_color||'#4f46e5'}} onClick={()=>{setActiveId(p.id);setModal(null);setView('dashboard')}}>{p.logo_url?<img className="portfolio-logo" src={p.logo_url} alt=""/>:<span className="portfolio-color">{p.name?.[0]||'P'}</span>}<span><b>{p.name}</b><small>{p.code||tr('Sans code','No code')} · {p.status}</small></span><strong>{p.progress||0}%</strong><ChevronRight size={17}/></button>{permissions.manageWorkspace&&<><button type="button" className="project-template-save" aria-label={`${tr('Créer un modèle depuis','Create template from')} ${p.name}`} title={tr('Enregistrer comme modèle','Save as template')} onClick={()=>{setTemplateProject(p);setModal('save-template')}}><Copy size={17}/></button><button type="button" className="project-remove" aria-label={`${tr('Supprimer le projet','Delete project')} ${p.name}`} title={tr('Supprimer ce projet','Delete this project')} onClick={()=>openProjectDeletion(p)}><Trash2 size={17}/></button></>}</div>)}</div>{permissions.createProject&&<div className="form-actions"><button className="btn primary" onClick={()=>setModal('project')}><Plus size={17}/>{tr('Nouveau projet','New project')}</button></div>}</Modal>}
    {modal==='save-template'&&templateProject&&<Modal title="Créer un modèle personnalisé" onClose={()=>!templateBusy&&setModal('projects')}><SaveTemplateForm project={templateProject} busy={templateBusy} onSubmit={saveProjectTemplate} onCancel={()=>setModal('projects')}/></Modal>}
    {modal==='delete-project'&&deleteProjectTarget&&<Modal title="Supprimer définitivement le projet" onClose={()=>!deleteProjectBusy&&setModal('projects')}><ProjectDeletionDialog project={deleteProjectTarget} summary={deleteProjectSummary} busy={deleteProjectBusy} onCancel={()=>setModal('projects')} onConfirm={deleteProject}/></Modal>}
    {modal==='workspace-switcher'&&<Modal title={tr('Espaces et projets','Workspaces and projects')} onClose={()=>setModal(null)}><WorkspaceSwitcher items={workspaceOptions} currentId={workspace?.workspace?.id} projects={projects} currentProjectId={activeId} language={language} onSelect={switchWorkspace} onSelectProject={projectId=>{setActiveId(projectId);setView('dashboard');setModal(null)}} onCreate={api.workspace.create?()=>setModal('new-workspace'):null}/></Modal>}
    {modal==='new-workspace'&&<Modal title={tr('Créer un espace de travail','Create a workspace')} onClose={()=>setModal(null)}><CreateWorkspaceForm allowPersonal={!workspaceOptions.some(item=>item.account_type==='Personnel'&&item.role==='Propriétaire')} onSubmit={createWorkspace} onCancel={()=>setModal('workspace-switcher')}/></Modal>}
    {['tasks','risks','team','meetings'].includes(modal)&&<Modal title={language==='en'?({tasks:'New activity',risks:'New risk',team:'New member',meetings:'New meeting'}[modal]):configs[modal].title} onClose={()=>setModal(null)}><EntityForm type={modal} tasks={entities.tasks} members={workspace?.members||[]} onSubmit={d=>addEntity(modal,d)} onCancel={()=>setModal(null)}/></Modal>}
    {modal==='invite-member'&&<Modal title={inviteProject?`${tr('Partager','Share')} « ${inviteProject.name} »`:tr('Inviter un membre','Invite a member')} onClose={()=>{setInviteProject(null);setModal(null)}}><InviteMemberForm project={inviteProject} onSubmit={inviteMember} onCancel={()=>{setInviteProject(null);setModal(null)}}/></Modal>}
    {modal==='project-access'&&<Modal title={tr('Accès au projet','Project access')} onClose={()=>setModal(null)}><ProjectAccessManager project={active} members={workspace?.members||[]} access={projectAccess} onSave={saveProjectAccess} onCancel={()=>setModal(null)}/></Modal>}
    {modal==='branding'&&<Modal title={tr('Identité du projet','Project identity')} onClose={()=>setModal(null)}><ProjectBrandingForm project={active} onSubmit={updateBranding} onCancel={()=>setModal(null)}/></Modal>}
  </div>
}

const PROJECT_TABS=[
  ['dashboard',null,'Résumé',LayoutDashboard],['impact',null,'Impacts',Workflow],['assistant',null,'Assistant',Sparkles],['actions',null,'Actions',ListChecks],['raid',null,'RAID',Grid2X2],['documentation',null,'Documentation',BookOpen],['tasks',null,'Planning prédictif',ChartNoAxesGantt],['scrum','board','Tableau Scrum',Columns3],['scrum','backlog','Backlog',ClipboardList],
  ['suppliers',null,'Fournisseurs',Truck],['finance',null,'Budget',CircleDollarSign],['reports',null,'Rapports',FileDown],['automations',null,'Automatisations',Workflow],['governance',null,'Gouvernance',Gavel],['stakeholders',null,'Parties prenantes',Building2],['risks',null,'Risques',ShieldAlert],['team',null,'Équipe',Users],['meetings',null,'Réunions',MessageSquareText],['activity',null,'Activité',Bell],
]

function ProjectHeader({active,view,agileTab,members,presence=[],canManage,canInvite,onNavigate,onShare,onAccess,onBranding}){
  const [language]=useLanguage(),en=language==='en'
  const [moreOpen,setMoreOpen]=useState(false)
  const moreRef=useRef(null)
  const labels={Résumé:'Overview',Impacts:'Impact',Assistant:'Assistant',Actions:'Actions',RAID:'RAID',Documentation:'Documentation','Planning prédictif':'Predictive planning','Tableau Scrum':'Scrum board',Backlog:'Backlog',Fournisseurs:'Suppliers',Budget:'Budget',Rapports:'Reports',Automatisations:'Automations',Gouvernance:'Governance','Parties prenantes':'Stakeholders',Risques:'Risks','Équipe':'Team','Réunions':'Meetings','Activité':'Activity'}
  const tabs=PROJECT_TABS.filter(([target])=>moduleAllowed(active.methodology,target))
  const primaryTabs=tabs.slice(0,10),secondaryTabs=tabs.slice(10)
  const secondaryActive=secondaryTabs.some(([target,subtab])=>view===target&&(!subtab||agileTab===subtab))
  const tabButton=([target,subtab,label,Icon])=>{const selected=view===target&&(!subtab||agileTab===subtab);return <button key={`${target}-${subtab||''}`} className={selected?'active':''} onPointerEnter={()=>preloadView(target)} onFocus={()=>preloadView(target)} onClick={()=>{onNavigate(target,subtab);setMoreOpen(false)}}><Icon size={15}/>{en?(labels[label]||label):label}</button>}
  useEffect(()=>{
    if(!moreOpen)return undefined
    const close=event=>{if(!moreRef.current?.contains(event.target))setMoreOpen(false)}
    const escape=event=>{if(event.key==='Escape')setMoreOpen(false)}
    document.addEventListener('pointerdown',close)
    document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)}
  },[moreOpen])
  return <div className="project-context">
    <div className="project-context-main">
      <div><span className="project-breadcrumb">{en?'Projects':'Projets'} <ChevronRight size={13}/> {active.code||(en?'Active project':'Projet actif')}</span><div className="project-heading">{active.logo_url?<img className="project-mark project-logo" src={active.logo_url} alt={`Logo ${active.name}`}/>:<span className="project-mark">{active.name?.[0]||'J'}</span>}<div><h1>{active.name}</h1><p>{active.methodology||'Hybride'} · {active.status||(en?'In progress':'En cours')}</p></div></div></div>
      <div className="project-actions"><div className="project-presence" role="status" aria-label={en?`${presence.length} online on this project`:`${presence.length} en ligne sur ce projet`}><span className="project-presence-dot" aria-hidden="true"/><div className="presence-stack">{presence.slice(0,3).map((person,index)=><span key={person.user_id||index} title={`${person.full_name} · ${person.role}`}>{(person.full_name||'M').split(' ').map(part=>part[0]).slice(0,2).join('')}</span>)}</div><b>{presence.length} {en?'online':'en ligne'}</b></div><div className="member-stack">{members.slice(0,4).map((member,index)=><span key={member.id||index} title={member.full_name}>{(member.full_name||'M').split(' ').map(part=>part[0]).slice(0,2).join('')}</span>)}{members.length>4&&<em>+{members.length-4}</em>}</div>{canManage&&<button className="btn ghost" onClick={onAccess}><LockKeyhole size={15}/>{en?'Access':'Accès'}</button>}{canManage&&<button className="btn ghost" onClick={onBranding}><Palette size={15}/>{en?'Customize':'Personnaliser'}</button>}{canInvite&&<button className="btn ghost" onClick={onShare}><Share2 size={15}/>{en?'Share':'Partager'}</button>}</div>
    </div>
    <nav className="project-tabs">{primaryTabs.map(tabButton)}{secondaryTabs.length>0&&<div ref={moreRef} className={`project-tabs-more${secondaryActive?' active':''}`}><button className="project-tab-more" aria-haspopup="menu" aria-expanded={moreOpen} onClick={()=>setMoreOpen(value=>!value)}><MoreHorizontal size={16}/>{en?'More':'Plus'}</button>{moreOpen&&<div className="project-tabs-menu" role="menu">{secondaryTabs.map(tabButton)}</div>}</div>}</nav>
  </div>
}

function ProjectBrandingForm({project,onSubmit,onCancel}){const [color,setColor]=useState(project.theme_color||'#4f46e5'),[uploadLogo,setUploadLogo]=useState(false);return <form onSubmit={event=>{event.preventDefault();onSubmit({theme_color:color,upload_logo:uploadLogo})}}><div className="branding-preview" style={{'--project-color':color}}>{project.logo_url?<img src={project.logo_url} alt=""/>:<span>{project.name?.[0]||'P'}</span>}<div><h3>{project.name}</h3><p>Aperçu de l’identité du projet</p></div></div><div className="form-grid"><label>Couleur principale<span className="color-field"><input type="color" value={color} onChange={event=>setColor(event.target.value)}/><b>{color}</b></span></label><label className="logo-choice"><input type="checkbox" checked={uploadLogo} onChange={event=>setUploadLogo(event.target.checked)}/><span><b>Choisir un nouveau logo</b><small>PNG, JPG ou WebP au moment d’enregistrer</small></span></label></div><div className="form-actions"><button type="button" className="btn ghost" onClick={onCancel}>Annuler</button><button className="btn primary">Enregistrer l’identité</button></div></form>}

function Empty({language,onCreate,onInvite,onProfile,canCreate=true,canInvite=false}){const en=language==='en';return <div className="empty onboarding-empty"><img src="./assets/kavelyo-logo.png"/><span className="eyebrow">{en?'GETTING STARTED':'PREMIERS PAS'}</span><h1>{en?'Welcome to Kavelyo':'Bienvenue dans Kavelyo'}</h1><p>{canCreate?(en?'Your workspace is ready. Follow these three steps to launch your first project.':'Votre espace est prêt. Suivez ces trois étapes pour lancer votre premier projet.'):(en?'No project has been shared with you yet.':'Aucun projet ne vous a encore été rendu accessible.')}</p>{canCreate&&<div className="onboarding-steps"><button onClick={onProfile}><i>1</i><span><b>{en?'Complete my profile':'Compléter mon profil'}</b><small>{en?'Role, phone number, time zone and language.':'Fonction, téléphone, fuseau horaire et langue.'}</small></span><ChevronRight/></button><button onClick={onCreate}><i>2</i><span><b>{en?'Create my first project':'Créer mon premier projet'}</b><small>{en?'Predictive, Scrum or hybrid method.':'Méthode prédictive, Scrum ou hybride.'}</small></span><ChevronRight/></button><button onClick={onInvite} disabled={!canInvite}><i>3</i><span><b>{en?'Invite my team':'Inviter mon équipe'}</b><small>{en?'Assign roles and access.':'Attribuer les rôles et les accès.'}</small></span><ChevronRight/></button></div>}</div>}

function SubscriptionNotice({workspace,onOpen}){
  const [language]=useLanguage(),en=language==='en'
  const subscription=workspace?.subscription||{},end=subscription.current_period_end||workspace?.workspace?.trial_ends_at
  const days=end?Math.ceil((new Date(end)-new Date())/86400000):null
  if(subscription.provider==='platform_admin')return null
  if(!workspace||subscription.plan_code==='discovery'||subscription.status==='preview')return null
  const graceDays=days===null?null:days+3
  const promotionEnded=subscription.provider==='promotion'&&days!==null&&days<=0
  const manuallySuspended=subscription.status==='past_due'&&(days===null||days>0)
  const locked=['canceled','suspended'].includes(subscription.status)||promotionEnded||manuallySuspended||(days!==null&&graceDays<=0)
  const grace=subscription.provider!=='promotion'&&days!==null&&days<=0&&!locked
  if(!locked&&!grace&&(days===null||days>7))return null
  const title=locked?(en?'Read-only workspace':'Espace en lecture seule'):grace?(en?'Grace period in progress':'Délai de grâce en cours'):(en?'Your subscription is expiring':'Votre abonnement arrive à échéance')
  const message=locked
    ? (en?' Your data remains available. Renew the subscription to resume editing.':' Vos données restent accessibles. Renouvelez l’abonnement pour reprendre les modifications.')
    : grace
      ? ` Il reste ${Math.max(1,graceDays)} jour${graceDays>1?'s':''} avant le passage en lecture seule.`
      : ` Il reste ${Math.max(0,days)} jour${days>1?'s':''}.`
  return <button className={`subscription-notice ${locked?'locked':grace?'expired':''}`} onClick={onOpen}><ShieldAlert size={16}/><span><b>{title}</b>{message}</span><ChevronRight size={16}/></button>
}

function Dashboard({active,entities,stats,setView,setAgileTab}){
  const [language]=useLanguage(),en=language==='en',t=(fr,value)=>en?value:fr
  const [layout,setLayout]=useState({hidden_widgets:[]}),[customizing,setCustomizing]=useState(false),[layoutBusy,setLayoutBusy]=useState(false)
  useEffect(()=>{let live=true;api.dashboard.getLayout(active.id).then(value=>{if(live&&value)setLayout(value)}).catch(()=>{});return()=>{live=false}},[active.id])
  const hidden=new Set(layout?.hidden_widgets||[]),visible=key=>!hidden.has(key)
  const toggleWidget=key=>setLayout(current=>({...current,hidden_widgets:(current.hidden_widgets||[]).includes(key)?current.hidden_widgets.filter(item=>item!==key):[...(current.hidden_widgets||[]),key]}))
  const saveLayout=async()=>{setLayoutBusy(true);try{setLayout(await api.dashboard.saveLayout({project_id:active.id,hidden_widgets:layout.hidden_widgets||[],compact:Boolean(layout.compact)}));setCustomizing(false)}finally{setLayoutBusy(false)}}
  const isScrum=active.methodology==='Scrum',workItems=isScrum?entities.backlog_items.filter(item=>item.item_type!=='Epic'):entities.tasks
  const upcoming=[...workItems].filter(item=>item.status!=='Terminé'&&item.due_date).sort((a,b)=>(a.due_date||'').localeCompare(b.due_date||'')).slice(0,4)
  const today=new Date().toISOString().slice(0,10),openActions=(entities.action_items||[]).filter(item=>!['Terminée','Annulée'].includes(item.status)),lateActions=openActions.filter(item=>item.due_date&&item.due_date<today)
  const overdue=workItems.filter(item=>item.status!=='Terminé'&&item.due_date&&String(item.due_date).slice(0,10)<today),blocked=workItems.filter(item=>['Bloqué','En attente'].includes(item.status))
  const actualCost=entities.cost_entries.reduce((sum,row)=>sum+Number(row.actual_amount||0),0),budget=Number(active.budget||0),budgetState=budget&&actualCost>budget?'danger':budget&&actualCost>=budget*.85?'warning':'good'
  const scheduleState=overdue.length?'warning':'good',teamState=blocked.length?'warning':'good',scopeState=entities.change_requests.some(row=>!['Approuvée','Rejetée','Annulée'].includes(row.status))?'warning':'good'
  const overallState=stats.critical||budgetState==='danger'?'danger':[scheduleState,budgetState,teamState,scopeState].includes('warning')?'warning':'good'
  const openDelivery=()=>{if(isScrum){setAgileTab('backlog');setView('scrum')}else setView('tasks')}
  return <>
    <div className="dashboard-layout-tools"><button className="btn ghost" onClick={()=>setCustomizing(value=>!value)}><Settings size={15}/>{t('Personnaliser le tableau de bord','Customize dashboard')}</button></div>
    {customizing&&<section className="card dashboard-layout-panel"><div><b>{t('Éléments visibles','Visible widgets')}</b><small>{t('Ce réglage est propre à votre compte et à ce projet.','This setting is specific to your account and this project.')}</small></div><div>{[['brief',t('Brief du jour','Daily brief')],['kpis',t('Indicateurs clés','Key indicators')],['commands',t('Commandes rapides','Quick commands')],['trajectory',t('Trajectoire','Trajectory')],['health',t('Santé du projet','Project health')],['deadlines',t('Échéances','Deadlines')],['attention',t('Attention requise','Attention required')]].map(([key,label])=><label key={key}><input type="checkbox" checked={visible(key)} onChange={()=>toggleWidget(key)}/>{label}</label>)}</div><button className="btn primary" disabled={layoutBusy} onClick={saveLayout}>{layoutBusy?t('Enregistrement…','Saving…'):t('Enregistrer','Save')}</button></section>}
    {visible('brief')&&<DailyBrief entities={entities} onOpenTasks={openDelivery} onOpenActions={()=>setView('actions')} onOpenRisks={()=>setView('risks')}/>}
    {visible('kpis')&&<div className="kpi-grid">
      <Kpi icon={Target} label={t('Avancement global','Overall progress')} value={`${stats.progress}%`} note={`${stats.done}/${stats.total} ${isScrum?t('éléments terminés','items completed'):t('activités terminées','activities completed')}`} color="indigo" progress={stats.progress}/>
      <Kpi icon={Clock3} label={t('Échéance cible','Target deadline')} value={date(active.end_date)} note={active.status} color="blue"/>
      <Kpi icon={CircleDollarSign} label={t('Budget de référence','Baseline budget')} value={money(active.budget,active.currency||'XOF')} note={`${entities.cost_entries.length} ${t('ligne(s) de coûts suivie(s)','cost line(s) tracked')}`} color="teal"/>
      <Kpi icon={ShieldAlert} label={t('Risques critiques','Critical risks')} value={stats.critical} note={`${entities.risks.filter(r=>r.status!=='Fermé').length} ${t('risques ouverts','open risks')}`} color="orange"/>
    </div>}
    {visible('commands')&&<div className="dashboard-command-grid">
      <section className="card command-actions"><div className="command-icon"><ListChecks size={20}/></div><div><small>{t('ENGAGEMENTS','COMMITMENTS')}</small><h3>{t('Actions à piloter','Actions to manage')}</h3><p><b>{lateActions.length}</b> {t('en retard','overdue')} · <b>{openActions.length}</b> {t('ouvertes','open')}</p></div><button onClick={()=>setView('actions')}>{t('Ouvrir les actions','Open actions')}<ChevronRight size={15}/></button></section>
      <section className="card command-raid"><div className="command-icon"><Grid2X2 size={20}/></div><div><small>{t('SURVEILLANCE','MONITORING')}</small><h3>{t('Registre RAID','RAID register')}</h3><p><b>{stats.critical}</b> {t('risques critiques','critical risks')} · <b>{entities.issues.filter(row=>!['Résolu','Clos'].includes(row.status)).length}</b> {t('problèmes ouverts','open issues')}</p></div><button onClick={()=>setView('raid')}>{t('Ouvrir le RAID','Open RAID')}<ChevronRight size={15}/></button></section>
      <section className="card command-report"><div className="command-icon"><FileDown size={20}/></div><div><small>COMMUNICATION</small><h3>{t('Rapport hebdomadaire','Weekly report')}</h3><p>{t('PDF, PowerPoint et exports Excel à jour.','Up-to-date PDF, PowerPoint and Excel exports.')}</p></div><button onClick={()=>setView('reports')}>{t('Préparer le rapport','Prepare report')}<ChevronRight size={15}/></button></section>
    </div>}
    <div className="dashboard-grid">
      {visible('trajectory')&&<section className="card span-2"><CardHead title={isScrum?t('Flux de livraison Scrum','Scrum delivery flow'):t('Trajectoire du projet','Project trajectory')} action={isScrum?t('Ouvrir le backlog','Open backlog'):t('Ouvrir le planning','Open schedule')} onClick={openDelivery}/><div className="trajectory"><div className="donut" style={{'--progress':`${stats.progress*3.6}deg`}}><span><b>{stats.progress}%</b><small>{t('réalisé','complete')}</small></span></div><div className="phase-list">{(isScrum?['Product Backlog','Sprint','Review',t('Incrément','Increment')]:[t('Initialisation','Initiation'),t('Planification','Planning'),t('Exécution','Execution'),t('Clôture','Closure')]).map((p,i)=><div key={p} className={i<2?'complete':i===2?'current':''}><span>{i<2?<CheckCircle2 size={17}/>:i+1}</span><div><b>{p}</b><small>{i<2?t('Validée','Validated'):i===2?t('Phase actuelle','Current phase'):t('À venir','Upcoming')}</small></div></div>)}</div></div></section>}
      {visible('health')&&<section className="card"><CardHead title={t('Santé calculée du projet','Calculated project health')}/><div className="health-panel"><div className={`health-big ${overallState}`}>{overallState==='good'?t('Bonne','Good'):overallState==='warning'?t('À surveiller','Watch'):t('Critique','Critical')}</div>{[[t('Périmètre','Scope'),scopeState],[t('Délais','Schedule'),scheduleState],[t('Budget','Budget'),budgetState],[t('Équipe','Team'),teamState]].map(([l,s])=><div className="health-row" key={l}><span>{l}</span><b className={s}>{s==='good'?t('Maîtrisé','Controlled'):s==='danger'?t('Critique','Critical'):t('Attention','Attention')}</b></div>)}</div></section>}
      {visible('deadlines')&&<section className="card span-2"><CardHead title={isScrum?t('Éléments avec date cible','Items with target dates'):t('Prochaines échéances','Upcoming deadlines')} action={t('Tout afficher','View all')} onClick={openDelivery}/>{upcoming.length?<div className="timeline-list">{upcoming.map(item=><div key={item.id}><span className={`priority-dot ${item.priority?.toLowerCase()}`}></span><div><b>{item.title}</b><small>{item.assignee||t('Non assigné','Unassigned')}</small></div><strong>{date(item.due_date)}</strong><span className="pill">{item.status}</span></div>)}</div>:<EmptyRow text={isScrum?t('Aucune date cible dans le backlog','No target dates in the backlog'):t('Aucune échéance planifiée','No scheduled deadlines')}/>}</section>}
      {visible('attention')&&<section className="card"><CardHead title={t('Attention requise','Attention required')} action={t('Risques','Risks')} onClick={()=>setView('risks')}/><div className="attention">{entities.risks.filter(r=>r.status!=='Fermé').slice(0,3).map(r=><div key={r.id}><span>{Number(r.probability)*Number(r.impact)}</span><div><b>{r.title}</b><small>{r.owner||t('Sans responsable','No owner')} · {r.category}</small></div></div>)}{!entities.risks.length&&<EmptyRow text={t('Aucun risque ouvert','No open risks')}/>}</div></section>}
    </div>
  </>
}

function Kpi({icon:Icon,label,value,note,color,progress}){return <div className="kpi"><div className={`kpi-icon ${color}`}><Icon size={20}/></div><div className="kpi-top"><span>{label}</span><ArrowUpRight size={16}/></div><strong>{value}</strong><small>{note}</small>{progress!==undefined&&<div className="mini-progress"><i style={{width:`${progress}%`}}/></div>}</div>}
function CardHead({title,action,onClick}){return <div className="card-head"><h3>{title}</h3>{action&&<button onClick={onClick}>{action}<ChevronRight size={15}/></button>}</div>}
function EmptyRow({text}){return <div className="empty-row">{text}</div>}
function ViewLoading(){const [language]=useLanguage(),en=language==='en';return <div className="view-skeleton" role="status" aria-live="polite" aria-label={en?'Loading section':'Chargement de la section'}><span className="sr-only">{en?'Loading section…':'Chargement de la section…'}</span><div className="view-skeleton-heading"><i/><span><b/><small/></span></div><div className="view-skeleton-kpis"><i/><i/><i/><i/></div><div className="view-skeleton-panel"><i/><i/><i/><i/><i/></div></div>}
function AppBootLoading(){const [language]=useLanguage(),en=language==='en';return <div className="app-boot-loading" role="status" aria-live="polite"><div className="boot-heading"><span/><div><b>{en?'Preparing your workspace':'Préparation de votre espace'}</b><small>{en?'Synchronizing projects and indicators…':'Synchronisation des projets et indicateurs…'}</small></div></div><div className="boot-kpis"><i/><i/><i/><i/></div><div className="boot-panels"><i/><i/><i/></div></div>}

function Charter({project,onSave}){
  const [form,setForm]=useState(project),[saved,setSaved]=useState(false)
  useEffect(()=>setForm(project),[project])
  const change=e=>setForm({...form,[e.target.name]:e.target.value})
  const save=async e=>{e.preventDefault();await onSave(form);setSaved(true);setTimeout(()=>setSaved(false),1800)}
  return <form className="card charter" onSubmit={save}><div className="section-title"><FileText size={20}/><div><h3>Informations du projet</h3><p>Les données structurées utilisées par le pilotage, les rapports et la documentation.</p></div></div><div className="form-grid"><label className="span-2">Nom du projet<input required minLength="2" maxLength="120" name="name" value={form.name||''} onChange={change}/></label><label>Code<input name="code" value={form.code||''} onChange={change}/></label><label>Statut<select name="status" value={form.status||''} onChange={change}>{['Initialisation','Planification','Exécution','Surveillance','Clôture','Archivé'].map(x=><option key={x}>{x}</option>)}</select></label><label>Mode de pilotage<select name="methodology" value={form.methodology||'Hybride'} onChange={change}><option>Hybride</option><option>Scrum</option><option>Prédictif</option></select></label><label>Sponsor<input name="sponsor" value={form.sponsor||''} onChange={change}/></label><label>Chef de projet<input name="manager" value={form.manager||''} onChange={change}/></label><label>Budget de référence<input type="number" min="0" name="budget" value={form.budget||''} onChange={change}/></label><label>Devise<select name="currency" value={form.currency||'XOF'} onChange={change}><option value="XOF">FCFA (XOF)</option><option value="EUR">Euro (EUR)</option><option value="USD">Dollar (USD)</option><option value="GBP">Livre sterling (GBP)</option></select></label><label className="span-2">Description<textarea name="description" value={form.description||''} onChange={change}/></label><label className="span-2">Objectif principal<textarea name="objective" value={form.objective||''} onChange={change}/></label><label className="span-2">Critères de succès<textarea name="success_criteria" value={form.success_criteria||''} onChange={change}/></label><label>Début<input type="date" name="start_date" value={form.start_date||''} onChange={change}/></label><label>Fin cible<input type="date" name="end_date" value={form.end_date||''} onChange={change}/></label></div><div className="form-actions"><span className={saved?'save-state visible':'save-state'}>Enregistré</span><button className="btn primary">Enregistrer les informations</button></div></form>
}

const match=(row,q)=>!q||Object.values(row).some(v=>String(v||'').toLowerCase().includes(q.toLowerCase()))
function Table({columns,rows,query,onDelete,onRowClick,empty}){const [language]=useLanguage(),en=language==='en',[limit,setLimit]=useState(100);const filtered=useMemo(()=>rows.filter(row=>match(row,query)),[rows,query]);useEffect(()=>setLimit(100),[query,rows.length]);const visible=filtered.slice(0,limit);return <div className="card table-card responsive-table"><table><thead><tr>{columns.map(c=><th key={c.key}>{c.label}</th>)}<th></th></tr></thead><tbody>{visible.map(row=><tr key={row.id} className={onRowClick?'clickable-row':''} onClick={()=>onRowClick?.(row)}>{columns.map(c=><td data-label={c.label} key={c.key}>{c.render?c.render(row[c.key],row):row[c.key]||'—'}</td>)}<td className="responsive-row-action"><button className="row-delete" aria-label={`${en?'Delete':'Supprimer'} ${row.title||row.name||(en?'this item':'cet élément')}`} title={en?'Delete':'Supprimer'} onClick={event=>{event.stopPropagation();onDelete(row.id)}}><Trash2 size={16}/></button></td></tr>)}</tbody></table>{!filtered.length&&<EmptyRow text={empty}/>} {visible.length<filtered.length&&<div className="table-load-more"><span>{visible.length}/{filtered.length}</span><button className="btn ghost" onClick={()=>setLimit(value=>value+100)}>{en?'Load 100 more':'Charger 100 éléments de plus'}</button></div>}</div>}
const status=v=><span className={`status ${String(v).toLowerCase().replaceAll(' ','-')}`}>{v||'—'}</span>
const taskInitials=value=>String(value||'').split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase()||'—'
const taskReporter=row=>String(row.notes||'').match(/Rapporteur Jira\s*:\s*([^\n\r]+)/i)?.[1]?.trim()||'—'
const dateTime=value=>value?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'—'
const hierarchicalTasks=rows=>{const byParent=new Map();rows.forEach(row=>{const key=row.parent_task_id||'root';if(!byParent.has(key))byParent.set(key,[]);byParent.get(key).push(row)});const result=[],seen=new Set();const visit=(row,depth)=>{if(seen.has(row.id))return;seen.add(row.id);result.push({...row,_depth:depth,_children:(byParent.get(row.id)||[]).length});(byParent.get(row.id)||[]).forEach(child=>visit(child,depth+1))};(byParent.get('root')||[]).forEach(row=>visit(row,0));rows.filter(row=>!seen.has(row.id)).forEach(row=>visit(row,0));return result}

function TaskListTable({rows,query,assignees=[],onDelete,onOpen,onUpdate}){
  const visible=hierarchicalTasks(rows.filter(row=>match(row,query))),[selectedRows,setSelectedRows]=useState(()=>new Set()),[bulkDue,setBulkDue]=useState(''),allSelected=visible.length>0&&visible.every(row=>selectedRows.has(row.id))
  const toggle=id=>setSelectedRows(current=>{const next=new Set(current);next.has(id)?next.delete(id):next.add(id);return next})
  const toggleAll=checked=>setSelectedRows(checked?new Set(visible.map(row=>row.id)):new Set())
  const bulkStatus=async value=>{if(!value)return;await Promise.all([...selectedRows].map(id=>{const row=rows.find(item=>item.id===id);return onUpdate(id,{status:value,...(value==='Terminé'?{progress:100}:value==='À faire'?{progress:0}:value==='En cours'&&Number(row?.progress)===0?{progress:25}:{})})}));setSelectedRows(new Set())}
  const bulkUpdate=async data=>{await Promise.all([...selectedRows].map(id=>onUpdate(id,data)));setSelectedRows(new Set());setBulkDue('')}
  const changeStatus=(row,value)=>onUpdate(row.id,{status:value,progress:value==='Terminé'?100:value==='À faire'?0:value==='En cours'&&Number(row.progress)===0?25:row.progress})
  return <div className="card task-list-card">{selectedRows.size>0&&<div className="task-list-bulk"><b>{selectedRows.size} activité{selectedRows.size>1?'s':''} sélectionnée{selectedRows.size>1?'s':''}</b><select defaultValue="" onChange={event=>bulkStatus(event.target.value)}><option value="" disabled>Statut…</option>{['À faire','En cours','Bloqué','Terminé'].map(value=><option key={value}>{value}</option>)}</select><select defaultValue="" onChange={event=>event.target.value&&bulkUpdate({priority:event.target.value})}><option value="" disabled>Priorité…</option>{['Basse','Moyenne','Haute','Critique'].map(value=><option key={value}>{value}</option>)}</select><select defaultValue="" onChange={event=>event.target.value&&bulkUpdate({assignee:event.target.value==='__none__'?null:event.target.value})}><option value="" disabled>Responsable…</option><option value="__none__">Non assignée</option>{assignees.map(person=><option key={person} value={person}>{person}</option>)}</select><span className="bulk-date"><input aria-label="Nouvelle échéance groupée" type="date" value={bulkDue} onChange={event=>setBulkDue(event.target.value)}/><button disabled={!bulkDue} onClick={()=>bulkUpdate({due_date:bulkDue})}>Appliquer</button></span><button onClick={()=>setSelectedRows(new Set())}>Effacer</button></div>}<div className="task-list-scroll"><table className="task-rich-list"><thead><tr><th><input aria-label="Tout sélectionner" type="checkbox" checked={allSelected} onChange={event=>toggleAll(event.target.checked)}/></th><th>Activité</th><th>Personne assignée</th><th>Rapporteur</th><th>Priorité</th><th>État</th><th>Résolution</th><th>Création</th><th>Mise à jour</th><th>Date d’échéance</th><th>Avancement</th><th/></tr></thead><tbody>{visible.map(row=><tr key={row.id} className={selectedRows.has(row.id)?'selected':''} onClick={()=>onOpen(row)}><td className="task-select-cell"><input aria-label={`Sélectionner ${row.wbs_code||row.title}`} type="checkbox" checked={selectedRows.has(row.id)} onClick={event=>event.stopPropagation()} onChange={()=>toggle(row.id)}/></td><td className="task-name-cell"><b className="task-title-cell" style={{paddingLeft:`${row._depth*22}px`}}>{row._depth>0&&<ListTree size={13}/>} {row.is_milestone&&<Diamond size={12} fill="currentColor"/>}<span>{row.wbs_code||'—'}</span>{row.title}{row._children>0&&<em>{row._children} sous-tâche{row._children>1?'s':''}</em>}{row.recurrence_rule&&row.recurrence_rule!=='none'&&<Repeat2 size={12}/>}</b></td><td data-label="Personne assignée" className="task-assignee-cell"><span className="table-person"><i>{taskInitials(row.assignee)}</i><select aria-label={`Personne assignée à ${row.wbs_code||row.title}`} value={row.assignee||''} onClick={event=>event.stopPropagation()} onChange={event=>onUpdate(row.id,{assignee:event.target.value||null})}><option value="">Assigner…</option>{assignees.map(person=><option key={person} value={person}>{person}</option>)}</select></span></td><td data-label="Rapporteur"><span className="table-person reporter"><i>{taskInitials(taskReporter(row))}</i>{taskReporter(row)}</span></td><td data-label="Priorité"><select aria-label={`Priorité de ${row.wbs_code||row.title}`} className={`inline-priority ${String(row.priority||'Moyenne').toLowerCase()}`} value={row.priority||'Moyenne'} onClick={event=>event.stopPropagation()} onChange={event=>onUpdate(row.id,{priority:event.target.value})}>{['Basse','Moyenne','Haute','Critique'].map(value=><option key={value}>{value}</option>)}</select></td><td data-label="État"><select className={`inline-status ${String(row.status||'').toLowerCase().replaceAll(' ','-')}`} value={row.status||'À faire'} onClick={event=>event.stopPropagation()} onChange={event=>changeStatus(row,event.target.value)} disabled={row._children>0}>{['À faire','En cours','Bloqué','Terminé'].map(value=><option key={value}>{value}</option>)}</select></td><td data-label="Résolution"><span className={`resolution-state ${row.status==='Terminé'?'resolved':''}`}>{row.status==='Terminé'?'Terminée':'Non résolue'}</span></td><td data-label="Création">{dateTime(row.created_at)}</td><td data-label="Mise à jour">{dateTime(row.updated_at)}</td><td data-label="Échéance"><input className="inline-date" aria-label={`Échéance de ${row.wbs_code||row.title}`} type="date" value={row.due_date||''} onClick={event=>event.stopPropagation()} onChange={event=>onUpdate(row.id,{due_date:event.target.value||null})}/></td><td data-label="Avancement"><div className="progress-cell"><i><span style={{width:`${row.progress||0}%`}}/></i><b>{row.progress||0}%</b></div></td><td className="task-actions-cell"><button className="row-delete" aria-label={`Supprimer ${row.wbs_code||row.title}`} title="Supprimer" onClick={event=>{event.stopPropagation();onDelete(row.id)}}><Trash2 size={16}/></button></td></tr>)}</tbody></table></div>{!visible.length&&<EmptyRow text="Ajoutez la première activité du planning."/>}</div>
}
function Tasks({methodology,rows,dependencies=[],calendars=[],items,sprints,team,members,attachments=[],comments=[],activities=[],checklist=[],customFields=[],customValues=[],currentUser,query,onAttach,onComment,onAddChecklist,onUpdateChecklist,onDeleteChecklist,onSaveCustomValue,onCreateDependency,onDeleteDependency,onSaveCalendar,onDelete,onUpdate}){
  const [mode,setMode]=useState('calendar')
  const [discussion,setDiscussion]=useState(null)
  const [selected,setSelected]=useState(null)
  const setBaseline=async()=>{await Promise.all(rows.filter(t=>t.start_date&&t.due_date).map(t=>onUpdate(t.id,{baseline_start:t.start_date,baseline_end:t.due_date}))) }
  return <>
    <div className="method-boundary predictive"><ChartNoAxesGantt size={17}/><div><b>Planning prédictif</b><span>WBS, jalons, calendrier ouvré, dépendances FS/SS/FF/SF et chemin critique.</span></div>{methodology==='Hybride'&&<em>Mode hybride · les User Stories peuvent être reliées aux activités, sans mélanger les deux méthodes.</em>}</div>
    <div className="planning-toolbar"><div className="view-toggle"><button className={mode==='calendar'?'active':''} onClick={()=>setMode('calendar')}><CalendarDays size={15}/>Calendrier</button><button className={mode==='gantt'?'active':''} onClick={()=>setMode('gantt')}><CalendarRange size={15}/>Gantt</button><button className={mode==='list'?'active':''} onClick={()=>setMode('list')}><List size={15}/>Liste</button><button className={mode==='settings'?'active':''} onClick={()=>setMode('settings')}><Settings size={15}/>Temps de travail</button></div><span>Calendrier, dépendances et trajectoire critique synchronisés.</span></div>
    {mode === 'calendar'
      ? <MonthCalendar rows={rows.filter(r=>match(r,query))}/>
      : mode === 'gantt'
        ? <GanttView rows={rows.filter(r=>match(r,query))} dependencies={dependencies} calendar={calendars[0]} team={team} onSetBaseline={setBaseline} onOpen={setSelected}/>
        : mode === 'settings'
          ? <PlanningSettings calendar={calendars[0]} onSave={onSaveCalendar}/>
          : <TaskListTable rows={rows} query={query} assignees={[...new Set([...(members||[]).map(member=>member.full_name),...(team||[]).map(member=>member.name),...rows.map(row=>row.assignee)].filter(Boolean))]} onDelete={onDelete} onOpen={setSelected} onUpdate={onUpdate}/>
    }
    {discussion&&<Modal title="Discussion de l’activité" onClose={()=>setDiscussion(null)}><EntityDiscussion entity={discussion} entityType="tasks" comments={comments} members={members} currentUser={currentUser} onComment={onComment}/></Modal>}
    {selected&&<Modal title="Fiche complète de l’activité" onClose={()=>setSelected(null)}><WorkItemDetails item={rows.find(row=>row.id===selected.id)||selected} type="tasks" tasks={rows} dependencies={dependencies} items={items} sprints={sprints} members={members} attachments={attachments} comments={comments} activities={activities} checklist={checklist} customFields={customFields} customValues={customValues} currentUser={currentUser} onUpdate={onUpdate} onCreateDependency={onCreateDependency} onDeleteDependency={onDeleteDependency} onAttach={()=>onAttach(selected.id)} onComment={onComment} onAddChecklist={onAddChecklist} onUpdateChecklist={onUpdateChecklist} onDeleteChecklist={onDeleteChecklist} onSaveCustomValue={onSaveCustomValue}/></Modal>}
  </>
}

function VisualCell({files,onAttach}){return <div className="visual-cell">{files.slice(0,2).map(file=><img key={file.id} src={file.url} alt={file.file_name}/>)}<button title="Ajouter des images" onClick={event=>{event.stopPropagation();onAttach()}}><ImagePlus size={14}/>{files.length>2?`+${files.length-2}`:''}</button></div>}

function SaveTemplateForm({project,busy,onSubmit,onCancel}){
  const [form,setForm]=useState({name:`Modèle ${project.name}`,description:`Structure réutilisable issue du projet ${project.name}.`})
  return <form onSubmit={event=>{event.preventDefault();onSubmit(form)}}><div className="template-save-intro"><Copy size={22}/><div><b>Seule la structure sera conservée</b><p>Activités, sous-tâches, dépendances, sprints, backlog, calendrier et champs personnalisés. Les membres, messages, fichiers, coûts et données sensibles ne seront pas copiés.</p></div></div><div className="form-grid"><label className="span-2">Nom du modèle<input required autoFocus value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></label><label className="span-2">Description<textarea value={form.description} onChange={event=>setForm({...form,description:event.target.value})}/></label></div><div className="form-actions"><button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Annuler</button><button className="btn primary" disabled={busy}><Copy size={15}/>{busy?'Création…':'Créer le modèle'}</button></div></form>
}

function ProjectDeletionDialog({project,summary,busy,onCancel,onConfirm}){
  const [confirmation,setConfirmation]=useState('')
  if(!summary)return <div className="project-deletion-loading"><Clock3 size={20}/><b>Vérification du contenu du projet…</b></div>
  const counts=summary.counts||{}
  return <div className="project-deletion-dialog"><div className="project-deletion-warning"><ShieldAlert size={24}/><div><b>Cette action est définitive</b><p>Le projet « {project.name} » et toutes ses données seront supprimés. Les autres projets de cet espace ne seront pas touchés.</p></div></div><div className="project-deletion-counts"><span><b>{summary.total_records||0}</b><small>donnée(s)</small></span><span><b>{summary.file_count||0}</b><small>fichier(s)</small></span><span><b>{counts.tasks||0}</b><small>tâche(s)</small></span><span><b>{counts.backlog_items||0}</b><small>élément(s) backlog</small></span></div><div className="project-deletion-quota"><AlertTriangle size={18}/><p><b>Important pour les offres limitées :</b> supprimer ce projet ne rend pas une nouvelle création disponible. Si les deux créations incluses ont déjà été utilisées, il faudra passer à l’offre suivante pour créer un autre projet.</p></div><p className="project-deletion-scope">Planning, sprints, risques, équipe, budgets, messages, documents et pièces jointes rattachés à ce projet seront également supprimés.</p><label>Pour confirmer, saisissez exactement <strong>SUPPRIMER</strong><input autoFocus autoComplete="off" value={confirmation} onChange={event=>setConfirmation(event.target.value)} placeholder="SUPPRIMER"/></label><div className="form-actions"><button className="btn ghost" type="button" onClick={onCancel} disabled={busy}>Annuler</button><button className="btn project-deletion-confirm" type="button" disabled={busy||confirmation!=='SUPPRIMER'} onClick={()=>onConfirm(confirmation)}>{busy?<Clock3 size={16}/>:<Trash2 size={16}/>}Supprimer définitivement</button></div></div>
}

const DAY_MS=86400000
const isoDay=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
const localDay=value=>{const [y,m,d]=String(value).slice(0,10).split('-').map(Number);return new Date(y,m-1,d)}
const shiftDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n)

function MonthCalendar({rows}){
  const firstTask=rows.find(r=>r.start_date)?.start_date
  const [cursor,setCursor]=useState(()=>{const d=firstTask?localDay(firstTask):new Date();return new Date(d.getFullYear(),d.getMonth(),1)})
  const first=new Date(cursor.getFullYear(),cursor.getMonth(),1)
  const mondayOffset=(first.getDay()+6)%7
  const gridStart=shiftDays(first,-mondayOffset)
  const weeks=Array.from({length:6},(_,week)=>Array.from({length:7},(_,day)=>shiftDays(gridStart,week*7+day)))
  const today=isoDay(new Date())
  const label=new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(cursor)
  return <div className="calendar-card card">
    <div className="calendar-head"><div><h3>{label.charAt(0).toUpperCase()+label.slice(1)}</h3><small>{rows.filter(r=>r.start_date&&r.due_date).length} activité(s) planifiée(s)</small></div><div><button onClick={()=>setCursor(new Date(cursor.getFullYear(),cursor.getMonth()-1,1))}><ChevronLeft size={17}/></button><button className="today-btn" onClick={()=>{const d=new Date();setCursor(new Date(d.getFullYear(),d.getMonth(),1))}}>Aujourd’hui</button><button onClick={()=>setCursor(new Date(cursor.getFullYear(),cursor.getMonth()+1,1))}><ChevronRight size={17}/></button></div></div>
    <div className="weekday-row">{['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="month-grid">{weeks.map((days,index)=><CalendarWeek key={index} days={days} rows={rows} activeMonth={cursor.getMonth()} today={today}/>)}</div>
    {!rows.some(r=>r.start_date&&r.due_date)&&<div className="calendar-empty">Ajoutez une activité avec une date de début et une échéance pour l’afficher ici.</div>}
  </div>
}

function CalendarWeek({days,rows,activeMonth,today}){
  const weekStart=days[0],weekEnd=days[6]
  const segments=rows.filter(task=>task.start_date&&task.due_date).map(task=>{
    let start=localDay(task.start_date),end=localDay(task.due_date)
    if(end<start)[start,end]=[end,start]
    if(end<weekStart||start>weekEnd)return null
    const visibleStart=start<weekStart?weekStart:start,visibleEnd=end>weekEnd?weekEnd:end
    return {...task,startCol:Math.round((visibleStart-weekStart)/DAY_MS),endCol:Math.round((visibleEnd-weekStart)/DAY_MS),continuesBefore:start<weekStart,continuesAfter:end>weekEnd}
  }).filter(Boolean).sort((a,b)=>a.startCol-b.startCol||b.endCol-a.endCol)
  const laneEnds=[]
  segments.forEach(segment=>{let lane=laneEnds.findIndex(end=>segment.startCol>end);if(lane<0)lane=laneEnds.length;laneEnds[lane]=segment.endCol;segment.lane=lane})
  const height=Math.max(102,58+laneEnds.length*24)
  return <div className="calendar-week" style={{height}}>
    <div className="week-days">{days.map(day=>{const key=isoDay(day);return <div key={key} className={`${day.getMonth()!==activeMonth?'outside':''} ${key===today?'today':''}`}><span>{day.getDate()}</span></div>})}</div>
    <div className="event-layer">{segments.map(segment=><div key={segment.id} className={`calendar-event ${segment.continuesBefore?'continues-before':''} ${segment.continuesAfter?'continues-after':''}`} title={`${segment.title} — ${segment.assignee||'Non assigné'}`} style={{left:`calc(${segment.startCol*100/7}% + 3px)`,width:`calc(${(segment.endCol-segment.startCol+1)*100/7}% - 6px)`,top:35+segment.lane*24,backgroundColor:segment.color||'#4f46e5'}}><b>{segment.title}</b>{segment.assignee&&<span>· {segment.assignee}</span>}</div>)}</div>
  </div>
}
function Risks({rows,tasks,query,onDelete}){return <Table rows={rows} query={query} onDelete={onDelete} empty="Aucun risque enregistré." columns={[{key:'title',label:'Risque',render:v=><b>{v}</b>},{key:'linked_task_id',label:'Activité liée',render:v=>v?(tasks.find(t=>t.id===v)?.title||'Activité supprimée'):'—'},{key:'category',label:'Catégorie'},{key:'probability',label:'Probabilité'},{key:'impact',label:'Impact'},{key:'score',label:'Score',render:(_,r)=><strong className={`risk-score ${Number(r.probability)*Number(r.impact)>=15?'high':''}`}>{Number(r.probability)*Number(r.impact)}</strong>},{key:'owner',label:'Propriétaire'},{key:'status',label:'Statut',render:status}]}/>}
function Team({rows,query,onDelete}){return <div className="people-grid">{rows.filter(r=>match(r,query)).map((p,i)=><div className="person card" key={p.id}><button className="row-delete" onClick={()=>onDelete(p.id)}><Trash2 size={15}/></button><div className={`person-avatar c${i%4}`}>{p.name.split(' ').map(x=>x[0]).slice(0,2).join('')}</div><h3>{p.name}</h3><p>{p.role||'Membre de l’équipe'}</p><span>{p.email||'—'}</span><div><small>Disponibilité</small><b>{p.availability||0}%</b></div><div><small>Compétences</small><b>{p.skills||'—'}</b></div></div>)}</div>}
function Meetings({rows,tasks,decisions=[],actions=[],pages=[],links=[],query,canEdit,onUpdate,onSaveSession,onGenerateMinutes,onOpenMinutes,onDelete}){
  const [generating,setGenerating]=useState(''),[busy,setBusy]=useState(''),[opened,setOpened]=useState(''),[sessionDrafts,setSessionDrafts]=useState({}),[saved,setSaved]=useState('')
  const meetingStatus=meeting=>meeting.status||'Planifiée'
  const draftFor=meeting=>sessionDrafts[meeting.id]||{notes:meeting.meeting_notes||'',decisions:meeting.decisions||'',actions:meeting.actions||''}
  const changeDraft=(meeting,key,value)=>setSessionDrafts(current=>({...current,[meeting.id]:{...draftFor(meeting),...current[meeting.id],[key]:value}}))
  const handleGenerate=async meeting=>{if(generating||busy)return;setGenerating(meeting.id);try{await onGenerateMinutes(meeting)}finally{setGenerating('')}}
  const saveSession=async meeting=>{if(busy)return;setBusy(meeting.id);try{await onSaveSession(meeting,draftFor(meeting));setSaved(meeting.id);window.setTimeout(()=>setSaved(value=>value===meeting.id?'':value),1600)}finally{setBusy('')}}
  const startMeeting=async meeting=>{if(busy)return;setBusy(meeting.id);try{await onUpdate(meeting.id,{status:'En cours',started_at:meeting.started_at||new Date().toISOString()});setOpened(meeting.id);setSessionDrafts(current=>({...current,[meeting.id]:draftFor(meeting)}))}finally{setBusy('')}}
  const finishMeeting=async meeting=>{if(busy)return;setBusy(meeting.id);try{await onSaveSession(meeting,draftFor(meeting),{finish:true});setSaved(meeting.id)}finally{setBusy('')}}
  const toggleNotes=meeting=>{setOpened(value=>value===meeting.id?'':meeting.id);setSessionDrafts(current=>current[meeting.id]?current:{...current,[meeting.id]:draftFor(meeting)})}
  return <div className="meeting-list">{rows.filter(r=>match(r,query)).map(m=>{const linkedDecisions=decisions.filter(row=>row.linked_meeting_id===m.id),linkedActions=actions.filter(row=>row.linked_meeting_id===m.id),minutesLink=links.find(link=>link.entity_type==='meetings'&&link.entity_id===m.id),minutesPage=minutesLink&&pages.find(page=>page.id===minutesLink.page_id),status=meetingStatus(m),isOpen=opened===m.id,draft=draftFor(m);return <article className={`card meeting meeting-${status.toLowerCase().replace(' ','-')}`} key={m.id}><div className="meeting-date"><b>{m.meeting_date?new Date(m.meeting_date).getDate():'—'}</b><span>{m.meeting_date?new Intl.DateTimeFormat('fr-FR',{month:'short'}).format(new Date(m.meeting_date)):'Date'}</span></div><div className="meeting-main"><div className="meeting-title-line"><h3>{m.title}</h3><span className={`meeting-status status-${status.toLowerCase().replace(' ','-')}`}>{status}</span></div><p>{m.agenda||'Aucun ordre du jour'}</p><small><Users size={14}/>{m.participants||'Participants non précisés'}</small>{m.linked_task_id&&<div className="linked-task">Activité liée · <b>{tasks.find(t=>t.id===m.linked_task_id)?.title||'Activité supprimée'}</b></div>}{(linkedDecisions.length>0||linkedActions.length>0)&&<div className="meeting-outcomes"><span><Gavel size={13}/><b>{linkedDecisions.length}</b> décision(s) consignée(s)</span><span><ListChecks size={13}/><b>{linkedActions.length}</b> action(s) suivie(s)</span></div>}{m.decisions&&!linkedDecisions.length&&<div className="decision"><b>Décisions</b>{m.decisions}</div>}</div><div className="meeting-actions"><button className="btn ghost meeting-note-button" onClick={()=>toggleNotes(m)}>{isOpen?'Masquer la séance':'Ouvrir la séance'}</button>{minutesPage?<button className="btn secondary meeting-minutes-button" onClick={()=>onOpenMinutes(minutesPage.id)}><BookOpen size={15}/>Ouvrir le compte rendu</button>:canEdit&&status==='Planifiée'?<button className="btn secondary meeting-minutes-button" disabled={Boolean(busy)} onClick={()=>startMeeting(m)}><Clock3 size={15}/>{busy===m.id?'Démarrage…':'Démarrer la réunion'}</button>:canEdit&&status==='En cours'?<button className="btn primary meeting-minutes-button" disabled={Boolean(busy)} onClick={()=>finishMeeting(m)}><CheckCircle2 size={15}/>{busy===m.id?'Clôture…':'Terminer la réunion'}</button>:canEdit&&<button className="btn secondary meeting-minutes-button" disabled={Boolean(generating||busy)} onClick={()=>handleGenerate(m)}><FileText size={15}/>{generating===m.id?'Création…':'Générer le compte rendu'}</button>}<button className="row-delete" aria-label={`Supprimer la réunion ${m.title}`} onClick={()=>onDelete(m.id)}><Trash2 size={16}/></button></div>{isOpen&&<div className="meeting-notes-panel"><div><b>Séance de travail</b><small>{minutesPage?'Le compte rendu existant ne sera jamais écrasé.':'Les nouveaux résultats seront reliés aux registres sans doublon.'}</small></div><label>Notes de séance<textarea value={draft.notes} disabled={!canEdit||Boolean(minutesPage)} placeholder="Consignez les échanges, arbitrages et points à retenir…" onChange={event=>changeDraft(m,'notes',event.target.value)}/></label><div className="meeting-session-grid"><label>Décisions · une par ligne<textarea value={draft.decisions} disabled={!canEdit||Boolean(minutesPage)} placeholder="Décision validée…" onChange={event=>changeDraft(m,'decisions',event.target.value)}/></label><label>Actions · Action | Responsable | AAAA-MM-JJ<textarea value={draft.actions} disabled={!canEdit||Boolean(minutesPage)} placeholder="Préparer le pilote | Awa | 2026-12-18" onChange={event=>changeDraft(m,'actions',event.target.value)}/></label></div><p className="meeting-privacy-note"><Shield size={14}/>Informez les participants de la prise de notes. N’inscrivez que les informations utiles au projet et évitez les données sensibles sans nécessité ni autorisation.</p>{canEdit&&!minutesPage&&<div className="meeting-notes-actions"><span aria-live="polite">{saved===m.id?'Séance enregistrée':''}</span><button className="btn secondary" disabled={Boolean(busy)} onClick={()=>saveSession(m)}>{busy===m.id?'Enregistrement…':'Enregistrer la séance'}</button></div>}</div>}</article>})}{!rows.length&&<div className="card"><EmptyRow text="Planifiez votre première réunion."/></div>}</div>
}
function SettingsView({language,currentUser,onUpdateProfile}){
  const [info,setInfo]=useState(null),[form,setForm]=useState({}),[saved,setSaved]=useState(false)
  useEffect(()=>{api.system.info().then(setInfo)},[])
  useEffect(()=>setForm({full_name:currentUser?.full_name||'',phone:currentUser?.phone||'',job_title:currentUser?.job_title||'',timezone:currentUser?.timezone||'Africa/Abidjan',preferred_language:currentUser?.preferred_language||language||'fr'}),[currentUser,language])
  const en=language==='en'
  const cloud=isCloudConfigured&&(!window.kavelyo||isDesktopCloud)
  const switchDesktopMode=mode=>{localStorage.setItem('kavelyo-desktop-mode',mode);window.location.reload()}
  const save=async event=>{event.preventDefault();try{await onUpdateProfile(form);setSaved(true);setTimeout(()=>setSaved(false),1600)}catch{}}
  return <div className="settings-layout">
    <form className="card settings-card" onSubmit={save}><div className="section-title"><Users size={20}/><div><h3>{en?'My profile':'Mon profil'}</h3><p>{en?'This information is visible to members of your workspaces.':'Ces informations sont visibles par les membres de vos espaces.'}</p></div></div><div className="form-grid"><label>{en?'Full name':'Nom complet'}<input required minLength="2" maxLength="80" value={form.full_name||''} onChange={event=>setForm({...form,full_name:event.target.value})}/></label><label>{en?'Job title':'Fonction'}<input value={form.job_title||''} onChange={event=>setForm({...form,job_title:event.target.value})} placeholder={en?'E.g. Project manager':'Ex. Chef de projet'}/></label><label>{en?'Phone':'Téléphone'}<input type="tel" value={form.phone||''} onChange={event=>setForm({...form,phone:event.target.value})}/></label><label>{en?'Time zone':'Fuseau horaire'}<select value={form.timezone||'Africa/Abidjan'} onChange={event=>setForm({...form,timezone:event.target.value})}><option>Africa/Abidjan</option><option>Africa/Dakar</option><option>Africa/Casablanca</option><option>Europe/Paris</option><option>America/Montreal</option></select></label><label className="span-2">{en?'Preferred language':'Langue préférée'}<select value={form.preferred_language||'fr'} onChange={event=>setForm({...form,preferred_language:event.target.value})}>{LANGUAGE_OPTIONS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select><small>{en?'Saved to your account and reused on your next sign-in.':'Enregistrée dans votre compte et réutilisée à votre prochaine connexion.'}</small></label></div><div className="form-actions"><span className={saved?'save-state visible':'save-state'}>{en?'Profile saved':'Profil enregistré'}</span><button className="btn primary">{en?'Save my profile':'Enregistrer mon profil'}</button></div></form>
    <div className="card settings-card"><div className="section-title"><Database size={20}/><div><h3>{cloud?'Données cloud':'Données locales'}</h3><p>{cloud?'Vos projets sont isolés dans l’espace de votre organisation.':'Vos projets restent sur cet ordinateur.'}</p></div></div><div className="setting-row"><span>Emplacement de la base</span><code>{info?.dataPath||'Chargement…'}</code></div><div className="setting-row"><span>Version de Kavelyo</span><b>{info?.version||'0.17.1'}</b></div><div className="local-banner"><HardDrive size={19}/><div><b>{cloud?'Mode SaaS connecté':'Stockage local'}</b><p>{cloud?'Authentification, PostgreSQL et stockage sécurisé sont activés.':'Aucun compte et aucun serveur distant ne sont nécessaires pour cette version.'}</p></div></div>{window.kavelyo&&<div className="form-actions"><button className="btn ghost" onClick={()=>switchDesktopMode(cloud?'local':'cloud')}>{cloud?'Utiliser la base locale':'Connecter ce poste à Kavelyo Cloud'}</button>{cloud&&<button className="btn ghost" onClick={()=>cloudAuth.signOut()}>Se déconnecter</button>}</div>}{!window.kavelyo&&cloud&&<div className="form-actions"><button className="btn ghost" onClick={()=>cloudAuth.signOut()}>Se déconnecter</button></div>}</div>
    {cloud&&<MfaSettingsCard/>}
    {cloud&&<PrivacyCenter/>}
  </div>
}
