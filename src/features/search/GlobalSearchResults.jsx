import { useEffect, useState } from 'react'
import { AlertTriangle, CheckSquare2, FileText, FolderKanban, Gavel, Search, ShieldAlert, Truck, Users } from 'lucide-react'
import { api } from '../../services/api'
import { useLanguage } from '../../services/language'
import '../../styles/global-search.css'

const kinds={project:{label:'Projet',icon:FolderKanban,view:'dashboard'},document:{label:'Documentation',icon:FileText,view:'documentation'},task:{label:'Activité',icon:CheckSquare2,view:'tasks'},backlog:{label:'Backlog',icon:FileText,view:'scrum',subtab:'backlog'},risk:{label:'Risque',icon:ShieldAlert,view:'risks'},action:{label:'Action',icon:CheckSquare2,view:'actions'},decision:{label:'Décision',icon:Gavel,view:'governance'},meeting:{label:'Réunion',icon:Users,view:'meetings'},supplier:{label:'Fournisseur',icon:Truck,view:'suppliers'}}
const kindLabelsEn={project:'Project',document:'Documentation',task:'Task',backlog:'Backlog',risk:'Risk',action:'Action',decision:'Decision',meeting:'Meeting',supplier:'Supplier'}

export default function GlobalSearchResults({query,onSelect,onClose}){
  const [language]=useLanguage(),en=language==='en'
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('')
  useEffect(()=>{if(query.trim().length<2){setRows([]);setError('');return}let active=true;const timer=setTimeout(async()=>{try{setLoading(true);setError('');const result=await api.search.global(query.trim(),30);if(active)setRows(result||[])}catch(reason){if(active)setError(reason.message||'Recherche indisponible.')}finally{if(active)setLoading(false)}},220);return()=>{active=false;clearTimeout(timer)}},[query])
  if(query.trim().length<2)return null
  return <div className="global-search-results" role="dialog" aria-label={en?'Search results':'Résultats de recherche'} aria-busy={loading}><header><Search size={15}/><span>{en?'Search across all your projects':'Recherche dans tous vos projets'}</span><button onClick={onClose} aria-label={en?'Close':'Fermer'}>×</button></header>{loading&&!rows.length&&<div className="search-result-skeleton" role="status" aria-label={en?'Searching':'Recherche en cours'}>{Array.from({length:4},(_,index)=><i key={index}/>)}</div>}{error&&<div className="global-search-state error"><AlertTriangle size={17}/>{error}</div>} {!error&&rows.map(row=>{const kind=kinds[row.entity_type]||kinds.project,Icon=kind.icon;return <button className={loading?'is-stale':''} key={`${row.entity_type}-${row.entity_id}`} onClick={()=>onSelect(row,kind)}><Icon size={17}/><span><b>{row.title}</b><small>{row.project_name}{row.subtitle?` · ${row.subtitle}`:''}</small></span><em>{en?(kindLabelsEn[row.entity_type]||'Project'):kind.label}</em></button>})}{!loading&&!error&&!rows.length&&<div className="global-search-state">{en?'No results found.':'Aucun résultat trouvé.'}</div>}</div>
}
