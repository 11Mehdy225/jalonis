import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { PROJECT_TEMPLATE_EN, PROJECT_TEMPLATES } from '../../data/projectTemplates'
import { useLanguage } from '../../services/language'

export default function ProjectForm({ onSubmit, onCancel, customTemplates=[], onRemoveTemplate }) {
  const [language]=useLanguage(),en=language==='en'
  const t=(fr,value)=>en?value:fr
  const [form, setForm] = useState({ name: '', code: '', manager: '', template_id: 'blank', methodology: 'Hybride', access_mode: 'restricted', theme_color: '#4f46e5', start_date: '', end_date: '', budget: '', currency: 'XOF', description: '' })
  const change = e => {const next={ ...form, [e.target.name]: e.target.value };if(e.target.name==='template_id'){const template=PROJECT_TEMPLATES.find(item=>item.id===e.target.value)||customTemplates.find(item=>`custom:${item.id}`===e.target.value);if(template)next.methodology=template.methodology}setForm(next)}
  return <form onSubmit={e => { e.preventDefault(); onSubmit(form) }}>
    <div className="form-grid">
      <label className="span-2">{t('Nom du projet','Project name')}<input required autoFocus name="name" value={form.name} onChange={change} placeholder={t('Ex. Transformation digitale','E.g. Digital transformation')} /></label>
      <label className="span-2">{t('Modèle de démarrage','Starter template')}<select name="template_id" value={form.template_id} onChange={change}><optgroup label={t('Modèles Kavelyo','Kavelyo templates')}>{PROJECT_TEMPLATES.map(template=>{const localized=PROJECT_TEMPLATE_EN[template.id];return <option key={template.id} value={template.id}>{en?localized?.name:template.name} — {en?localized?.description:template.description}</option>})}</optgroup>{customTemplates.length>0&&<optgroup label={t('Mes modèles personnalisés','My custom templates')}>{customTemplates.map(template=><option key={template.id} value={`custom:${template.id}`}>{template.name} — {template.description||t('Structure personnalisée','Custom structure')}</option>)}</optgroup>}</select></label>
      {customTemplates.length>0&&<div className="custom-template-list span-2">{customTemplates.map(template=><span key={template.id}><b>{template.name}</b>{onRemoveTemplate&&<button type="button" aria-label={`${t('Supprimer le modèle','Delete template')} ${template.name}`} onClick={()=>onRemoveTemplate(template.id)}><Trash2 size={13}/></button>}</span>)}</div>}
      <label>Code<input name="code" value={form.code} onChange={change} placeholder="TR-2026" /></label>
      <label>{t('Chef de projet','Project manager')}<input name="manager" value={form.manager} onChange={change} /></label>
      <label>{t('Mode de pilotage','Management approach')}<select name="methodology" value={form.methodology} onChange={change}><option value="Hybride">{t('Hybride','Hybrid')}</option><option>Scrum</option><option value="Prédictif">{t('Prédictif','Predictive')}</option></select></label>
      <label>{t('Confidentialité','Privacy')}<select name="access_mode" value={form.access_mode} onChange={change}><option value="restricted">{t('Accès restreint — sur invitation','Restricted access — invitation only')}</option><option value="workspace">{t('Tous les membres de l’espace','All workspace members')}</option></select></label>
      <label>{t('Couleur du projet','Project color')}<span className="color-field"><input type="color" name="theme_color" value={form.theme_color} onChange={change}/><b>{form.theme_color}</b></span></label>
      <label>{t('Date de début','Start date')}<input type="date" name="start_date" value={form.start_date} onChange={change} /></label>
      <label>{t('Date de fin cible','Target end date')}<input type="date" name="end_date" value={form.end_date} onChange={change} /></label>
      <label>{t('Budget prévisionnel','Planned budget')}<input type="number" min="0" name="budget" value={form.budget} onChange={change} placeholder="0" /></label>
      <label>{t('Devise','Currency')}<select name="currency" value={form.currency} onChange={change}><option value="XOF">FCFA (XOF)</option><option value="EUR">Euro (EUR)</option><option value="USD">Dollar (USD)</option><option value="GBP">{t('Livre sterling','Pound sterling')} (GBP)</option></select></label>
      <label className="span-2">Description<textarea name="description" value={form.description} onChange={change} placeholder={t('Pourquoi ce projet existe-t-il ?','Why does this project exist?')} /></label>
    </div>
    <div className="form-actions"><button type="button" className="btn ghost" onClick={onCancel}>{t('Annuler','Cancel')}</button><button className="btn primary">{t('Créer le projet','Create project')}</button></div>
  </form>
}
