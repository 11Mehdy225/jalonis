import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BellRing, BookOpen, Building2, CalendarPlus, CircleDollarSign, Copy, FolderKanban, GraduationCap, Mail, PauseCircle, PlayCircle, RefreshCw, ShieldCheck, TicketPercent, TrendingUp, UserPlus, Users } from 'lucide-react'
import MonitoringCenter from './MonitoringCenter'
import AdminAuditLog from './AdminAuditLog'
import PrivacyRequestsPanel from './PrivacyRequestsPanel'
import { AdminRefundPreparation } from '../billing/RefundPreparation'
import '../../styles/privacy-admin.css'
import '../../styles/admin-audit.css'

const money=(amount,currency='XOF')=>new Intl.NumberFormat('fr-FR',{style:'currency',currency,maximumFractionDigits:currency==='XOF'?0:2}).format(Number(amount||0))
const shortDate=value=>value?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(value)):'—'

export default function AdminView({plans=[],realtimeVersion=0,onLoad,onReadiness,onMonitoring,onManageIncident,onAudit,onPrivacyRequests,onManagePrivacyRequest,onRefunds,onManage,onCreatePromotion,onSetPromotionActive,onUpdateChannel,onTrainingOverview,onCreateTrainingPartner,onCreateTrainingSession,onAddTrainingLearners,onSetTrainingSessionStatus}){
  const [data,setData]=useState(null),[readiness,setReadiness]=useState(null),[training,setTraining]=useState(null),[trainingError,setTrainingError]=useState(''),[query,setQuery]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('')
  const load=async()=>{
    setBusy('load');setError('');setTrainingError('')
    try{
      const [dashboardResult,readinessResult,trainingResult]=await Promise.allSettled([
        onLoad(),
        onReadiness?.()||Promise.resolve(null),
        onTrainingOverview?.()||Promise.resolve(null)
      ])
      if(dashboardResult.status==='rejected')throw dashboardResult.reason
      setData(dashboardResult.value)
      setReadiness(readinessResult.status==='fulfilled'?(readinessResult.value||null):null)
      if(trainingResult.status==='fulfilled')setTraining(trainingResult.value||null)
      else{
        setTraining(null)
        setTrainingError('Le module des partenaires de formation est momentanément indisponible. Le reste de la console reste pleinement accessible.')
      }
    }catch(reason){setError(reason.message||'Impossible de charger la console.')}
    finally{setBusy('')}
  }
  useEffect(()=>{load()},[realtimeVersion])
  const workspaces=useMemo(()=>{const needle=query.trim().toLowerCase();return (data?.workspaces||[]).filter(row=>!needle||[row.name,row.owner_name,row.owner_email,row.subscription_plan].some(value=>String(value||'').toLowerCase().includes(needle)))},[data,query])
  const action=async(workspaceId,adminAction,extra={})=>{setBusy(`${workspaceId}:${adminAction}`);setError('');try{await onManage({target_workspace_id:workspaceId,admin_action:adminAction,...extra});await load()}catch(reason){setError(reason.message||'Action impossible.');setBusy('')}}
  const channel=async(row)=>{setBusy(`channel:${row.channel}`);setError('');try{await onUpdateChannel(row.channel,{enabled:!row.enabled});await load()}catch(reason){setError(reason.message||'Mise à jour impossible.');setBusy('')}}
  const createPromotion=async values=>{setBusy('promotion:create');setError('');try{await onCreatePromotion(values);await load()}catch(reason){setError(reason.message||'Impossible de créer ce code.');setBusy('');throw reason}}
  const togglePromotion=async row=>{setBusy(`promotion:${row.id}`);setError('');try{await onSetPromotionActive({p_code_id:row.id,p_active:!row.active});await load()}catch(reason){setError(reason.message||'Impossible de modifier ce code.');setBusy('')}}
  const trainingAction=async(type,callback,payload)=>{setBusy(`training:${type}`);setError('');try{await callback(payload);await load();return true}catch(reason){setError(reason.message||'Action impossible sur cette formation.');setBusy('');return false}}
  if(!data&&!error)return <AdminConsoleSkeleton/>
  if(!data){
    const securityRequired=/Administrateur Kavelyo requis/i.test(error)
    return <section className={`card admin-loading${error?' failed':''}`}>{securityRequired?<ShieldCheck/>:<RefreshCw className={busy?'spin':''}/>}<b>{securityRequired?'Protection administrateur à confirmer':error?'Console momentanément indisponible':'Chargement de la console Kavelyo…'}</b>{error&&<p>{securityRequired?'Votre compte est bien administrateur. La console exige une session avec double authentification. Ouvrez Paramètres, activez ou confirmez cette protection, puis réessayez.':error}</p>}{error&&<div className="admin-loading-actions"><button className="btn primary" onClick={()=>window.location.reload()}><RefreshCw size={16}/>Recharger et confirmer</button><button className="btn ghost" onClick={load}>Réessayer</button></div>}</section>
  }
  const metrics=data.metrics||{}
  return <div className="admin-page">
    {error&&<div className="app-error">{error}<button onClick={()=>setError('')}>×</button></div>}
    <section className="admin-metrics">
      <Metric icon={CircleDollarSign} label="MRR estimé" value={money(metrics.mrr_xof)} note="revenu mensuel récurrent"/>
      <Metric icon={TrendingUp} label="Revenus sur 30 jours" value={money(metrics.revenue_30d_xof)} note={`${money(metrics.revenue_total_xof)} encaissés au total`}/>
      <Metric icon={ShieldCheck} label="Abonnements payants" value={metrics.paid_subscriptions} note={`${metrics.conversion_rate||0}% de conversion`}/>
      <Metric icon={AlertTriangle} label="À surveiller" value={Number(metrics.past_due||0)+Number(metrics.expiring_7d||0)} note={`${metrics.past_due||0} impayé(s) · ${metrics.expiring_7d||0} échéance(s)`}/>
      <Metric icon={Users} label="Comptes" value={metrics.accounts} note={`+${metrics.new_accounts_30d||0} sur 30 jours`}/>
      <Metric icon={Building2} label="Espaces" value={metrics.workspaces} note={`${metrics.active_members||0} membres actifs`}/>
      <Metric icon={FolderKanban} label="Projets" value={metrics.projects} note="tous espaces confondus"/>
      <Metric icon={TicketPercent} label="Promotions utilisées" value={metrics.promotion_redemptions} note={`${metrics.active_promotions||0} code(s) actif(s)`}/>
    </section>
    {readiness&&<ReadinessPanel
      data={readiness}
    />}
    <MonitoringCenter realtimeVersion={realtimeVersion} onLoad={onMonitoring} onManageIncident={onManageIncident}/>
    <AdminAuditLog realtimeVersion={realtimeVersion} onLoad={onAudit}/>
    <PrivacyRequestsPanel realtimeVersion={realtimeVersion} onLoad={onPrivacyRequests} onManage={onManagePrivacyRequest}/>
    <AdminRefundPreparation realtimeVersion={realtimeVersion} onLoad={onRefunds} plans={plans}/>
    {trainingError&&<section className="card admin-feature-unavailable"><i><GraduationCap size={20}/></i><span><b>Partenaires de formation</b><p>{trainingError}</p></span><button className="btn ghost" onClick={load} disabled={Boolean(busy)}><RefreshCw size={15}/>Réessayer</button></section>}
    {training&&<TrainingPartnerManager data={training} plans={plans} busy={busy} onCreatePartner={payload=>trainingAction('partner',onCreateTrainingPartner,payload)} onCreateSession={payload=>trainingAction('session',onCreateTrainingSession,payload)} onAddLearners={payload=>trainingAction('learners',onAddTrainingLearners,payload)} onSetStatus={payload=>trainingAction('status',onSetTrainingSessionStatus,payload)}/>}
    <PromotionManager plans={plans} rows={data.promotion_codes||[]} busy={busy} onCreate={createPromotion} onToggle={togglePromotion}/>
    <section className="card admin-channels"><header><div><BellRing size={19}/><span><h3>Canaux de notification</h3><p>État opérationnel des rappels externes.</p></span></div><button className="btn ghost" onClick={load} disabled={Boolean(busy)}><RefreshCw size={15}/>Actualiser</button></header><div>{(data.channels||[]).map(row=><article key={row.channel}><i>{row.channel==='email'?<Mail/>:<BellRing/>}</i><span><b>{row.channel==='email'?'E-mail':'WhatsApp'} · {row.provider}</b><small>{row.configured?'Configuration serveur renseignée':'Clés du fournisseur à renseigner dans Supabase'} · {row.schedule_label||'Planification non définie'}</small></span><em className={row.configured?'ready':'waiting'}>{row.configured?'Configuré':'À configurer'}</em><button disabled={!row.configured||busy===`channel:${row.channel}`} onClick={()=>channel(row)}>{row.enabled?'Désactiver':'Activer'}</button></article>)}</div><footer><span>{metrics.pending_emails||0} e-mail(s) en attente · {metrics.failed_emails||0} en échec</span><span>{metrics.pending_whatsapp||0} WhatsApp en attente · {metrics.failed_whatsapp||0} en échec</span></footer></section>
    <section className="card admin-workspaces"><header><div><Building2 size={19}/><span><h3>Comptes et abonnements</h3><p>Activation, suspension et prolongation centralisées.</p></span></div><input type="search" placeholder="Rechercher un espace, un client…" value={query} onChange={event=>setQuery(event.target.value)}/></header><div className="admin-workspace-list">{workspaces.map(row=><WorkspaceRow key={row.id} row={row} plans={plans} busy={busy} onAction={action}/>)}</div></section>
    {(data.recent_failures||[]).length>0&&<section className="card admin-failures"><h3>Paiements échoués récents</h3>{data.recent_failures.map(row=><div key={row.id}><span><b>{row.plan_code}</b><small>{row.provider} · {shortDate(row.created_at)}</small></span><strong>{money(row.amount,row.currency)}</strong><em>Échec</em></div>)}</section>}
  </div>
}

function AdminConsoleSkeleton(){return <div className="admin-console-skeleton" role="status" aria-label="Chargement de la console"><span className="sr-only">Chargement de la console…</span><section className="admin-metrics">{Array.from({length:8},(_,index)=><article className="card skeleton-card" key={index}><i/><span><small/><b/><em/></span></article>)}</section><section className="card skeleton-wide"><header><i/><span><b/><small/></span></header><div>{Array.from({length:4},(_,index)=><i key={index}/>)}</div></section></div>}

function ReadinessPanel({data}){
  const summary=data.summary||{},requiredComplete=summary.required_ready===summary.required_total
  return <section className="card admin-readiness"><header><div><ShieldCheck size={19}/><span><h3>Préparation de la production</h3><p>Diagnostic serveur sans exposition des clés ni des secrets.</p></span></div><em className={requiredComplete?'ready':'waiting'}>{summary.required_ready||0}/{summary.required_total||0} indispensables</em></header><div>{(data.checks||[]).map(row=><article key={row.id}><i className={row.ready?'ready':row.optional?'optional':'waiting'}>{row.ready?<ShieldCheck/>:<AlertTriangle/>}</i><span><small>{row.group}{row.optional?' · facultatif':''}</small><b>{row.label}</b><p>{row.detail}</p></span><em className={row.ready?'ready':row.optional?'optional':'waiting'}>{row.ready?'Prêt':row.optional?'Optionnel':'À terminer'}</em></article>)}</div></section>
}

function Metric({icon:Icon,label,value,note}){return <article className="card"><i><Icon size={19}/></i><span><small>{label}</small><b>{typeof value==='string'?value:Number(value||0)}</b>{note&&<em>{note}</em>}</span></article>}

function TrainingPartnerManager({data,plans,busy,onCreatePartner,onCreateSession,onAddLearners,onSetStatus}){
  const partners=data.partners||[],sessions=data.sessions||[],enrollments=data.enrollments||[],metrics=data.metrics||{}
  const eligiblePlans=plans.filter(plan=>!['discovery','enterprise'].includes(plan.code))
  const today=new Date().toISOString().slice(0,10),sixMonths=new Date(Date.now()+183*86400000).toISOString().slice(0,10)
  const [tab,setTab]=useState('sessions')
  const [partnerForm,setPartnerForm]=useState({p_name:'',p_code:'',p_contact_name:'',p_contact_email:'',p_contact_phone:''})
  const [sessionForm,setSessionForm]=useState({p_partner_id:'',p_name:'',p_code:'',p_start_date:today,p_end_date:sixMonths,p_seat_limit:20,p_price_per_learner_xof:15000,p_plan_code:'personal_pro'})
  const [learnerForm,setLearnerForm]=useState({p_session_id:'',learners:''})
  const [copied,setCopied]=useState('')
  useEffect(()=>{if(partners.length&&!sessionForm.p_partner_id)setSessionForm(current=>({...current,p_partner_id:partners[0].id}));if(sessions.length&&!learnerForm.p_session_id)setLearnerForm(current=>({...current,p_session_id:sessions[0].id}))},[partners,sessions])
  const createPartner=async event=>{event.preventDefault();if(await onCreatePartner(partnerForm))setPartnerForm({p_name:'',p_code:'',p_contact_name:'',p_contact_email:'',p_contact_phone:''})}
  const createSession=async event=>{event.preventDefault();if(await onCreateSession({...sessionForm,p_seat_limit:Number(sessionForm.p_seat_limit),p_price_per_learner_xof:Number(sessionForm.p_price_per_learner_xof)}))setSessionForm(current=>({...current,p_name:'',p_code:''}))}
  const parseLearners=()=>learnerForm.learners.split(/\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const pieces=line.split(/[;,]/).map(value=>value.trim());if(pieces.length===1)return {email:pieces[0],full_name:null};const email=pieces.find(value=>value.includes('@'))||pieces.at(-1);return {email,full_name:pieces.filter(value=>value!==email).join(' ')||null}})
  const addLearners=async event=>{event.preventDefault();const learners=parseLearners();if(!learners.length)return;if(await onAddLearners({p_session_id:learnerForm.p_session_id,p_learners:learners}))setLearnerForm(current=>({...current,learners:''}))}
  const copyInvitation=async row=>{const url=new URL(window.location.origin);url.searchParams.set('training',row.invite_token);await navigator.clipboard.writeText(url.toString());setCopied(row.id);setTimeout(()=>setCopied(''),1500)}
  const selectedEnrollments=enrollments.filter(row=>row.session_id===learnerForm.p_session_id)
  const statusLabel={draft:'Brouillon',open:'Ouverte',closed:'Fermée',completed:'Terminée'}
  return <section className="card admin-training">
    <header><div><GraduationCap size={20}/><span><h3>Partenaires de formation</h3><p>Organismes, promotions, places nominatives et activation automatique des apprenants.</p></span></div><div className="training-summary"><span><b>{metrics.partners||0}</b><small>partenaire(s)</small></span><span><b>{metrics.open_sessions||0}</b><small>session(s) ouverte(s)</small></span><span><b>{metrics.activated||0}/{metrics.learners||0}</b><small>accès activés</small></span></div></header>
    <nav><button className={tab==='sessions'?'active':''} onClick={()=>setTab('sessions')}><BookOpen size={15}/>Sessions</button><button className={tab==='learners'?'active':''} onClick={()=>setTab('learners')}><UserPlus size={15}/>Apprenants</button><button className={tab==='partners'?'active':''} onClick={()=>setTab('partners')}><Building2 size={15}/>Partenaires</button></nav>
    {tab==='partners'&&<div className="training-panel"><form className="training-form partner-form" onSubmit={createPartner}><label>Organisme<input required value={partnerForm.p_name} onChange={event=>setPartnerForm({...partnerForm,p_name:event.target.value})} placeholder="ATC International"/></label><label>Code interne<input required minLength="2" maxLength="16" value={partnerForm.p_code} onChange={event=>setPartnerForm({...partnerForm,p_code:event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,'')})} placeholder="ATC"/></label><label>Contact<input value={partnerForm.p_contact_name} onChange={event=>setPartnerForm({...partnerForm,p_contact_name:event.target.value})} placeholder="Nom du responsable"/></label><label>E-mail<input type="email" value={partnerForm.p_contact_email} onChange={event=>setPartnerForm({...partnerForm,p_contact_email:event.target.value})} placeholder="contact@organisme.com"/></label><label>Téléphone<input value={partnerForm.p_contact_phone} onChange={event=>setPartnerForm({...partnerForm,p_contact_phone:event.target.value})} placeholder="+225…"/></label><button className="btn primary" disabled={busy==='training:partner'}>{busy==='training:partner'?'Création…':'Créer le partenaire'}</button></form><div className="training-partner-list">{partners.map(row=><article key={row.id}><i>{row.code}</i><span><b>{row.name}</b><small>{row.contact_name||'Contact non renseigné'} · {row.contact_email||'E-mail non renseigné'}</small></span><em>{sessions.filter(session=>session.partner_id===row.id).length} session(s)</em></article>)}</div></div>}
    {tab==='sessions'&&<div className="training-panel"><form className="training-form session-form" onSubmit={createSession}><label>Partenaire<select required value={sessionForm.p_partner_id} onChange={event=>setSessionForm({...sessionForm,p_partner_id:event.target.value})}><option value="">Choisir…</option>{partners.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label><label>Nom de la session<input required value={sessionForm.p_name} onChange={event=>setSessionForm({...sessionForm,p_name:event.target.value})} placeholder="PMP · Promotion mars 2027"/></label><label>Code de session<input required value={sessionForm.p_code} onChange={event=>setSessionForm({...sessionForm,p_code:event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,'')})} placeholder="ATC-PMP-0327"/></label><label>Début<input required type="date" value={sessionForm.p_start_date} onChange={event=>setSessionForm({...sessionForm,p_start_date:event.target.value})}/></label><label>Fin<input required type="date" value={sessionForm.p_end_date} onChange={event=>setSessionForm({...sessionForm,p_end_date:event.target.value})}/></label><label>Places<input required min="1" type="number" value={sessionForm.p_seat_limit} onChange={event=>setSessionForm({...sessionForm,p_seat_limit:event.target.value})}/></label><label>Prix / apprenant<input required min="0" step="500" type="number" value={sessionForm.p_price_per_learner_xof} onChange={event=>setSessionForm({...sessionForm,p_price_per_learner_xof:event.target.value})}/></label><label>Forfait<select value={sessionForm.p_plan_code} onChange={event=>setSessionForm({...sessionForm,p_plan_code:event.target.value})}>{eligiblePlans.map(plan=><option key={plan.code} value={plan.code}>{plan.name}</option>)}</select></label><button className="btn primary" disabled={!partners.length||busy==='training:session'}>{busy==='training:session'?'Création…':'Créer la session'}</button></form><div className="training-session-list">{sessions.length?sessions.map(row=><article key={row.id}><div><span className={`training-status ${row.status}`}>{statusLabel[row.status]}</span><b>{row.partner_code} · {row.name}</b><small>{shortDate(row.start_date)} → {shortDate(row.end_date)} · {money(row.price_per_learner_xof)} / apprenant</small></div><span><strong>{row.learner_count||0}/{row.seat_limit}</strong><small>places attribuées</small></span><span><strong>{row.activated_count||0}</strong><small>accès activés</small></span><span><strong>{money(Number(row.price_per_learner_xof||0)*Number(row.seat_limit||0))}</strong><small>valeur de la session</small></span><select aria-label={`Statut de ${row.name}`} value={row.status} disabled={busy==='training:status'} onChange={event=>onSetStatus({p_session_id:row.id,p_status:event.target.value})}><option value="draft">Brouillon</option><option value="open">Ouverte</option><option value="closed">Fermée</option><option value="completed">Terminée</option></select></article>):<p className="training-empty">Créez d’abord un partenaire, puis sa première session de formation.</p>}</div></div>}
    {tab==='learners'&&<div className="training-panel learners-panel"><form className="training-learner-form" onSubmit={addLearners}><label>Session<select required value={learnerForm.p_session_id} onChange={event=>setLearnerForm({...learnerForm,p_session_id:event.target.value})}>{sessions.map(row=><option key={row.id} value={row.id}>{row.partner_code} · {row.name} ({row.remaining_seats} place(s))</option>)}</select></label><label>Liste nominative<textarea required rows="6" value={learnerForm.learners} onChange={event=>setLearnerForm({...learnerForm,learners:event.target.value})} placeholder={'Awa Koné, awa@exemple.com\nYao N’Guessan, yao@exemple.com\nparticipant@exemple.com'}/><small>Une personne par ligne : nom, e-mail. L’adresse servira à vérifier le compte.</small></label><button className="btn primary" disabled={!sessions.length||busy==='training:learners'}><UserPlus size={15}/>{busy==='training:learners'?'Ajout…':'Ajouter les apprenants'}</button></form><div className="training-enrollment-list"><header><b>Invitations de cette session</b><small>{selectedEnrollments.length} apprenant(s)</small></header>{selectedEnrollments.length?selectedEnrollments.map(row=><article key={row.id}><span><b>{row.full_name||'Nom non renseigné'}</b><small>{row.email}</small></span><em className={row.status}>{row.status==='activated'?'Activé':row.status==='invited'?'Invitation prête':row.status==='expired'?'Expiré':'Annulé'}</em><button type="button" onClick={()=>copyInvitation(row)}><Copy size={14}/>{copied===row.id?'Lien copié':'Copier le lien personnel'}</button></article>):<p className="training-empty">Aucun apprenant ajouté à cette session.</p>}</div></div>}
  </section>
}

function PromotionManager({plans,rows,busy,onCreate,onToggle}){
  const eligible=plans.filter(plan=>plan.code!=='discovery'&&plan.code!=='enterprise')
  const [form,setForm]=useState({p_code:'',p_label:'',p_plan_code:eligible[0]?.code||'personal_pro',p_duration_days:30,p_max_redemptions:'',p_valid_until:'',p_price_xof:0})
  const [saved,setSaved]=useState(false)
  const submit=async event=>{event.preventDefault();await onCreate({...form,p_duration_days:Number(form.p_duration_days),p_max_redemptions:form.p_max_redemptions?Number(form.p_max_redemptions):null,p_valid_until:form.p_valid_until?new Date(`${form.p_valid_until}T23:59:59`).toISOString():null,p_price_xof:Number(form.p_price_xof)||0});setForm(current=>({...current,p_code:'',p_label:'',p_price_xof:0}));setSaved(true);setTimeout(()=>setSaved(false),1800)}
  const prepareAtc=()=>setForm({...form,p_code:'ATC',p_label:'Formation PMP · ATC',p_plan_code:'personal_pro',p_duration_days:183,p_price_xof:15000,p_max_redemptions:''})
  return <section className="card admin-promotions">
    <header><div><TicketPercent size={19}/><span><h3>Codes promotionnels</h3><p>La durée commence à l’activation. Pour un partenaire, limitez les utilisations au nombre de places payées.</p></span></div><button type="button" className="btn ghost" onClick={prepareAtc}>Préparer l’offre ATC</button><em>{rows.filter(row=>row.active).length} actif(s)</em></header>
    <form onSubmit={submit}>
      <label>Code<input required minLength="3" maxLength="32" value={form.p_code} onChange={event=>setForm({...form,p_code:event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,'')})} placeholder="ATC"/></label>
      <label>Libellé<input value={form.p_label} onChange={event=>setForm({...form,p_label:event.target.value})} placeholder="Campagne de lancement"/></label>
      <label>Offre<select value={form.p_plan_code} onChange={event=>setForm({...form,p_plan_code:event.target.value})}>{eligible.map(plan=><option key={plan.code} value={plan.code}>{plan.name}</option>)}</select></label>
      <label>Durée (jours)<input required type="number" min="1" max="730" value={form.p_duration_days} onChange={event=>setForm({...form,p_duration_days:event.target.value})}/></label>
      <label>Prix par apprenant (FCFA)<input required type="number" min="0" step="500" value={form.p_price_xof} onChange={event=>setForm({...form,p_price_xof:event.target.value})}/></label>
      <label>Places payées<input required type="number" min="1" value={form.p_max_redemptions} onChange={event=>setForm({...form,p_max_redemptions:event.target.value})} placeholder="Ex. 25"/></label>
      <label>Code valable jusqu’au<input type="date" value={form.p_valid_until} onChange={event=>setForm({...form,p_valid_until:event.target.value})}/></label>
      <button className="btn primary" disabled={busy==='promotion:create'}>{busy==='promotion:create'?'Création…':saved?'Code créé':'Créer le code'}</button>
    </form>
    <div className="promotion-list">{rows.length?rows.map(row=><article key={row.id}><span><b>{row.code}</b><small>{row.label||row.plan_code} · {row.duration_days} jours à partir de l’activation{Number(row.price_xof)>0?` · ${Number(row.price_xof).toLocaleString('fr-FR')} FCFA`:''}</small></span><span><strong>{row.redemption_count||0}{row.max_redemptions?` / ${row.max_redemptions}`:''}</strong><small>utilisation(s)</small></span><span><strong>{row.valid_until?shortDate(row.valid_until):'Sans date limite'}</strong><small>validité du code</small></span><button className={row.active?'deactivate':'activate'} disabled={busy===`promotion:${row.id}`} onClick={()=>onToggle(row)}>{row.active?'Désactiver':'Réactiver'}</button></article>):<p className="promotion-empty">Aucun code créé pour le moment.</p>}</div>
  </section>
}

function WorkspaceRow({row,plans,busy,onAction}){
  const [plan,setPlan]=useState(row.plan_code||'discovery'),[seats,setSeats]=useState(Number(row.seats||row.seat_limit||1)),[days,setDays]=useState(30)
  const pending=String(busy).startsWith(`${row.id}:`)
  const suspended=['past_due','suspended'].includes(row.subscription_status_code)
  return <article><div className="admin-customer"><span>{row.name?.[0]||'J'}</span><div><b>{row.name}</b><small>{row.owner_name||'Propriétaire'} · {row.owner_email||'Adresse non renseignée'}</small><em>{row.account_type} · {row.member_count} membre(s) · {row.project_count} projet(s)</em></div></div><div className="admin-plan-fields"><label>Offre<select value={plan} onChange={event=>setPlan(event.target.value)}>{plans.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}</select></label><label>Sièges<input type="number" min="1" value={seats} onChange={event=>setSeats(Math.max(1,Number(event.target.value)||1))}/></label><label>Jours<input type="number" min="1" max="730" value={days} onChange={event=>setDays(Math.max(1,Number(event.target.value)||1))}/></label></div><div className="admin-subscription-state"><b className={suspended?'suspended':'active'}>{suspended?'Suspendu':row.subscription_status||row.subscription_status_code||'Essai'}</b><small>Échéance {shortDate(row.current_period_end||row.trial_ends_at)}</small></div><div className="admin-row-actions"><button disabled={pending} title="Activer l’offre choisie" onClick={()=>onAction(row.id,'activate',{target_plan_code:plan,target_seats:seats,extension_days:days})}><PlayCircle size={15}/>Activer</button><button disabled={pending} title="Prolonger l’échéance" onClick={()=>onAction(row.id,'extend',{extension_days:days})}><CalendarPlus size={15}/>Prolonger</button><button disabled={pending} className={suspended?'resume':'suspend'} onClick={()=>onAction(row.id,suspended?'reactivate':'suspend')}><PauseCircle size={15}/>{suspended?'Réactiver':'Suspendre'}</button></div></article>
}
