import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronRight, Clock3, FileCheck2, FileText, FolderOpen, Search, Star, X } from 'lucide-react'
import '../../styles/knowledge-quick.css'

const stamp=value=>value?new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'short'}).format(new Date(value)):'—'

export default function KnowledgeQuickPanel({activeProject,onClose,onLoad,onOpen,onOpenHub,onOpenProject}){
  const panelRef=useRef(null)
  const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[query,setQuery]=useState(''),[scope,setScope]=useState('recent')

  useEffect(()=>{
    let mounted=true
    onLoad().then(data=>{if(mounted)setRows(data||[])}).catch(reason=>{if(mounted)setError(reason.message||'Impossible de charger les documents.')}).finally(()=>{if(mounted)setLoading(false)})
    const escape=event=>{if(event.key==='Escape')onClose()}
    document.addEventListener('keydown',escape)
    return()=>{mounted=false;document.removeEventListener('keydown',escape)}
  },[])

  const counts=useMemo(()=>({favorites:rows.filter(row=>row.is_favorite).length,review:rows.filter(row=>row.status==='À valider').length}),[rows])
  const visible=useMemo(()=>{
    const term=query.trim().toLowerCase()
    return rows.filter(row=>{
      if(term)return `${row.title||''} ${row.excerpt||''} ${row.project_name||''}`.toLowerCase().includes(term)
      if(scope==='favorites')return row.is_favorite
      if(scope==='review')return row.status==='À valider'
      return true
    }).sort((a,b)=>scope==='recent'?String(b.last_viewed_at||b.updated_at||'').localeCompare(String(a.last_viewed_at||a.updated_at||'')):String(b.updated_at||'').localeCompare(String(a.updated_at||''))).slice(0,5)
  },[rows,query,scope])

  return <>
    <button className="knowledge-quick-backdrop" aria-label="Fermer la documentation rapide" onClick={onClose}/>
    <section ref={panelRef} className="knowledge-quick-panel" role="dialog" aria-modal="false" aria-labelledby="knowledge-quick-title">
      <header><span><BookOpen size={20}/></span><div><small>ACCÈS RAPIDE</small><h2 id="knowledge-quick-title">Documentation</h2></div><button className="knowledge-quick-close" aria-label="Fermer" onClick={onClose}><X size={18}/></button></header>
      <label className="knowledge-quick-search"><Search size={16}/><input autoFocus type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Rechercher un document…"/></label>
      <div className="knowledge-quick-scopes" role="tablist" aria-label="Afficher les documents"><button role="tab" aria-selected={scope==='recent'} className={scope==='recent'?'active':''} onClick={()=>{setScope('recent');setQuery('')}}><Clock3 size={14}/>Récents</button><button role="tab" aria-selected={scope==='favorites'} className={scope==='favorites'?'active':''} onClick={()=>{setScope('favorites');setQuery('')}}><Star size={14}/>Favoris{counts.favorites>0&&<b>{counts.favorites}</b>}</button><button role="tab" aria-selected={scope==='review'} className={scope==='review'?'active':''} onClick={()=>{setScope('review');setQuery('')}}><FileCheck2 size={14}/>À valider{counts.review>0&&<b>{counts.review}</b>}</button></div>
      <div className="knowledge-quick-list">
        {loading?[1,2,3].map(item=><i className="knowledge-quick-skeleton" key={item}/>):error?<p className="knowledge-quick-error" role="alert">{error}</p>:visible.map(row=><button key={row.id} onClick={()=>{onOpen(row);onClose()}}><span className="knowledge-quick-file"><FileText size={16}/></span><span><small>{row.project_name||'Projet'}</small><strong>{row.title}</strong><em>{row.status} · {stamp(row.updated_at)}</em></span>{row.is_favorite&&<Star className="knowledge-quick-star" size={14} fill="currentColor"/>}<ChevronRight size={16}/></button>)}
        {!loading&&!error&&!visible.length&&<div className="knowledge-quick-empty"><BookOpen size={22}/><b>Aucun document ici</b><span>{query?'Essayez un autre terme.':scope==='favorites'?'Ajoutez des pages à vos favoris.':scope==='review'?'Aucune validation ne vous attend.':'Les documents consultés apparaîtront ici.'}</span></div>}
      </div>
      <footer><button onClick={()=>{onOpenHub();onClose()}}><BookOpen size={16}/><span><b>Base de connaissances</b><small>Tous les projets autorisés</small></span><ChevronRight size={16}/></button><button disabled={!activeProject} onClick={()=>{onOpenProject();onClose()}}><FolderOpen size={16}/><span><b>Documentation du projet</b><small>{activeProject?.name||'Sélectionnez un projet'}</small></span><ChevronRight size={16}/></button></footer>
    </section>
  </>
}
