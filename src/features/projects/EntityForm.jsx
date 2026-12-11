import { useState } from 'react'
import { useLanguage } from '../../services/language'

const configs = {
  tasks: { title: 'Nouvelle activité', fields: [
    ['title','Intitulé','text'],['wbs_code','Code WBS','text'],['parent_task_id','Activité parente','parent-task-select'],['status','Statut','select',['À faire','En cours','Bloqué','Terminé']],['priority','Priorité','select',['Basse','Moyenne','Haute','Critique']],['assignee_id','Responsable','member-select'],['work_hours','Travail estimé (heures)','number'],['start_date','Début prévu','date'],['due_date','Fin prévue','date'],['predecessor_id','Prédécesseur','task-select'],['dependency_type','Type de liaison','select',['FS','SS','FF','SF']],['lag_days','Décalage (jours)','number'],['progress','Avancement (%)','number'],['recurrence_rule','Récurrence','select',['none','daily','weekly','monthly']],['recurrence_interval','Répéter tous les…','number'],['recurrence_end_date','Fin de la récurrence','date'],['reminder_days','Rappel avant échéance (jours)','number'],['is_milestone','Jalon','checkbox'],['actual_start','Début réel','date'],['actual_end','Fin réelle','date'],['notes','Notes','textarea'] ] },
  risks: { title: 'Nouveau risque', fields: [
    ['title','Risque','text'],['linked_task_id','Activité concernée','task-select'],['category','Catégorie','select',['Technique','Coût','Délai','Humain','Qualité','Externe']],['probability','Probabilité (1–5)','number'],['impact','Impact (1–5)','number'],['owner','Propriétaire','text'],['status','Statut','select',['Ouvert','Surveillé','Fermé']],['response','Réponse planifiée','textarea'] ] },
  team: { title: 'Nouveau membre', fields: [
    ['name','Nom complet','text'],['role','Rôle','text'],['email','E-mail','email'],['availability','Disponibilité (%)','number'],['weekly_capacity','Capacité hebdomadaire (heures)','number'],['hourly_cost','Coût horaire interne','number'],['billing_rate','Taux facturable','number'],['skills','Compétences','text'] ] },
  meetings: { title: 'Nouvelle réunion', fields: [
    ['title','Objet','text'],['meeting_date','Date et heure','datetime-local'],['linked_task_id','Activité concernée','task-select'],['participants','Participants','text'],['agenda','Ordre du jour','textarea'],['decisions','Décisions · une par ligne','textarea'],['actions','Actions · Action | Responsable | AAAA-MM-JJ','textarea'] ] },
}
const optionLabel=value=>({none:'Aucune',daily:'Quotidienne',weekly:'Hebdomadaire',monthly:'Mensuelle'}[value]||value)
const english={Intitulé:'Title','Activité parente':'Parent activity',Statut:'Status',Priorité:'Priority',Responsable:'Owner','Travail estimé (heures)':'Estimated work (hours)','Début prévu':'Planned start','Fin prévue':'Planned end','Prédécesseur':'Predecessor','Type de liaison':'Dependency type','Décalage (jours)':'Lag (days)','Avancement (%)':'Progress (%)',Récurrence:'Recurrence','Répéter tous les…':'Repeat every…','Fin de la récurrence':'Recurrence end','Rappel avant échéance (jours)':'Reminder before due date (days)',Jalon:'Milestone','Début réel':'Actual start','Fin réelle':'Actual end',Notes:'Notes',Risque:'Risk','Activité concernée':'Related activity',Catégorie:'Category','Probabilité (1–5)':'Probability (1–5)','Impact (1–5)':'Impact (1–5)',Propriétaire:'Owner','Réponse planifiée':'Planned response','Nom complet':'Full name',Rôle:'Role','Disponibilité (%)':'Availability (%)','Capacité hebdomadaire (heures)':'Weekly capacity (hours)','Coût horaire interne':'Internal hourly cost','Taux facturable':'Billable rate',Compétences:'Skills',Objet:'Subject','Date et heure':'Date and time',Participants:'Participants','Ordre du jour':'Agenda','Décisions · une par ligne':'Decisions · one per line','Actions · Action | Responsable | AAAA-MM-JJ':'Actions · Action | Owner | YYYY-MM-DD'}
const englishOption={Aucune:'None',Quotidienne:'Daily',Hebdomadaire:'Weekly',Mensuelle:'Monthly','À faire':'To do','En cours':'In progress',Bloqué:'Blocked',Terminé:'Completed',Basse:'Low',Moyenne:'Medium',Haute:'High',Critique:'Critical',Technique:'Technical','Coût':'Cost','Délai':'Schedule',Humain:'People','Qualité':'Quality',Externe:'External',Ouvert:'Open',Surveillé:'Monitored',Fermé:'Closed'}

export default function EntityForm({ type, onSubmit, onCancel, tasks=[], members=[] }) {
  const [language]=useLanguage(),en=language==='en'
  const cfg = configs[type]; const [form, setForm] = useState({})
  const submit = event => {
    event.preventDefault()
    const member = members.find(item => item.id === form.assignee_id)
    const payload=type==='meetings'?{status:'Planifiée',...form}:form
    onSubmit(member ? { ...payload, assignee: member.full_name } : payload)
  }
  return <form onSubmit={submit}>
    <div className="form-grid">
      {cfg.fields.map(([name,label,kind,options],i) => <label key={name} className={(kind==='textarea'||i===0)?'span-2':''}>{en?(english[label]||label):label}
        {kind === 'select' ? <select name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}><option value="">{en?'Select':'Sélectionner'}</option>{options.map(o=>{const shown=optionLabel(o);return <option key={o} value={o}>{en?(englishOption[shown]||shown):shown}</option>})}</select>
        : kind === 'task-select' ? <select name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}><option value="">{en?'No predecessor':'Aucun prédécesseur'}</option>{tasks.map(task=><option key={task.id} value={task.id}>{task.wbs_code||'—'} · {task.title}</option>)}</select>
        : kind === 'parent-task-select' ? <select name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}><option value="">{en?'Main activity':'Activité principale'}</option>{tasks.map(task=><option key={task.id} value={task.id}>{task.wbs_code||'—'} · {task.title}</option>)}</select>
        : kind === 'member-select' ? <select name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}><option value="">{en?'Unassigned':'Non assigné'}</option>{members.map(member=><option key={member.id} value={member.id}>{member.full_name} · {member.role}</option>)}</select>
        : kind === 'checkbox' ? <span className="checkbox-field"><input type="checkbox" name={name} checked={Boolean(form[name])} onChange={e=>setForm({...form,[name]:e.target.checked?1:0})}/>{en?'This activity marks a zero-duration checkpoint.':'Cette activité marque un point de contrôle sans durée.'}</span>
        : kind === 'textarea' ? <textarea name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}/>
        : <input required={i===0} autoFocus={i===0} type={kind} min={kind==='number'?0:undefined} max={name==='probability'||name==='impact'?5:name==='progress'||name==='availability'?100:undefined} name={name} value={form[name]||''} onChange={e=>setForm({...form,[name]:e.target.value})}/>}</label>)}
    </div>
    <div className="form-actions"><button type="button" className="btn ghost" onClick={onCancel}>{en?'Cancel':'Annuler'}</button><button className="btn primary">{en?'Save':'Enregistrer'}</button></div>
  </form>
}

export { configs }
