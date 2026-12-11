import { useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { api } from '../../services/api'

const LOCAL_ORIGIN='kavelyo-local-edit'
const REMOTE_ORIGIN='kavelyo-remote-edit'
const bytesToBase64=bytes=>{let value='';for(let index=0;index<bytes.length;index+=32768)value+=String.fromCharCode(...bytes.subarray(index,index+32768));return btoa(value)}
const base64ToBytes=value=>Uint8Array.from(atob(String(value||'')),character=>character.charCodeAt(0))
const pendingKey=pageId=>`kavelyo:document-updates:${pageId}`
const readPending=pageId=>{try{return JSON.parse(localStorage.getItem(pendingKey(pageId))||'[]')}catch{return[]}}
const writePending=(pageId,rows)=>{try{rows.length?localStorage.setItem(pendingKey(pageId),JSON.stringify(rows)):localStorage.removeItem(pendingKey(pageId))}catch{}}

function applyTextChange(sharedText,nextValue){
  const previous=sharedText.toString(),next=String(nextValue??'')
  if(previous===next)return
  let start=0
  while(start<previous.length&&start<next.length&&previous[start]===next[start])start+=1
  let previousEnd=previous.length,nextEnd=next.length
  while(previousEnd>start&&nextEnd>start&&previous[previousEnd-1]===next[nextEnd-1]){previousEnd-=1;nextEnd-=1}
  sharedText.doc.transact(()=>{
    if(previousEnd>start)sharedText.delete(start,previousEnd-start)
    if(nextEnd>start)sharedText.insert(start,next.slice(start,nextEnd))
  },LOCAL_ORIGIN)
}

export function useDocumentCollaboration({page,user,enabled,onContent}){
  const [state,setState]=useState({status:'idle',people:[],error:''})
  const sessionRef=useRef(null),contentRef=useRef(page?.content||'')
  contentRef.current=page?.content||contentRef.current

  useEffect(()=>{
    if(!page?.id||!user?.id||!enabled||!api.documentation?.initializeCollaboration){sessionRef.current=null;setState({status:'idle',people:[],error:''});return}
    let disposed=false,channel=null,persistence=null,compactTimer=null,syncTimer=null,flushing=false
    const doc=new Y.Doc(),sharedText=doc.getText('content')
    const candidate=new Y.Doc();candidate.getText('content').insert(0,String(page.content||''))
    let lastSequence=0

    const notify=()=>{if(!disposed)onContent?.(sharedText.toString())}
    const queueUpdate=update=>{const rows=readPending(page.id);if(!rows.some(row=>row.id===update.id)){rows.push(update);writePending(page.id,rows)}}
    const flushPending=async()=>{
      if(flushing||disposed||!navigator.onLine)return
      flushing=true
      try{
        const rows=readPending(page.id),remaining=[]
        for(const row of rows){
          try{const result=await api.documentation.appendCollaborationUpdate(page.id,row.id,row.data);lastSequence=Math.max(lastSequence,Number(result?.sequence||0));await channel?.send?.({id:row.id,data:row.data,user_id:user.id})}
          catch{remaining.push(row)}
        }
        writePending(page.id,remaining)
        if(!remaining.length)setState(current=>({...current,status:'synced',error:''}))
      }finally{flushing=false}
    }
    const scheduleCompact=()=>{
      clearTimeout(compactTimer)
      compactTimer=setTimeout(async()=>{
        if(disposed||!navigator.onLine)return
        try{
          const fresh=await api.documentation.syncCollaboration(page.id,0)
          if(fresh?.snapshot)Y.applyUpdate(doc,base64ToBytes(fresh.snapshot),REMOTE_ORIGIN)
          for(const update of fresh?.updates||[]){Y.applyUpdate(doc,base64ToBytes(update.update_data),REMOTE_ORIGIN);lastSequence=Math.max(lastSequence,Number(update.sequence||0))}
          lastSequence=Math.max(lastSequence,Number(fresh?.snapshot_sequence||0))
          await api.documentation.compactCollaboration(page.id,bytesToBase64(Y.encodeStateAsUpdate(doc)),lastSequence,sharedText.toString())
          setState(current=>({...current,status:'synced',error:''}))
        }catch(reason){if(!disposed)setState(current=>({...current,status:navigator.onLine?'error':'offline',error:reason.message||'Synchronisation différée.'}))}
      },1400)
    }
    const persistUpdate=async update=>{
      const row={id:crypto.randomUUID(),data:bytesToBase64(update)}
      queueUpdate(row);setState(current=>({...current,status:navigator.onLine?'saving':'offline'}))
      await flushPending();scheduleCompact()
    }
    const handleUpdate=(update,origin)=>{
      notify()
      if(origin===LOCAL_ORIGIN)persistUpdate(update)
    }
    const synchronize=async()=>{await flushPending();const fresh=await api.documentation.syncCollaboration(page.id,0);if(fresh?.snapshot)Y.applyUpdate(doc,base64ToBytes(fresh.snapshot),REMOTE_ORIGIN);for(const update of fresh?.updates||[]){Y.applyUpdate(doc,base64ToBytes(update.update_data),REMOTE_ORIGIN);lastSequence=Math.max(lastSequence,Number(update.sequence||0))}lastSequence=Math.max(lastSequence,Number(fresh?.snapshot_sequence||0));notify()}

    ;(async()=>{
      try{
        setState({status:'connecting',people:[],error:''})
        const initialized=await api.documentation.initializeCollaboration(page.id,bytesToBase64(Y.encodeStateAsUpdate(candidate)))
        if(disposed)return
        Y.applyUpdate(doc,base64ToBytes(initialized.snapshot),REMOTE_ORIGIN)
        lastSequence=Number(initialized.snapshot_sequence||0)
        for(const update of initialized.updates||[]){Y.applyUpdate(doc,base64ToBytes(update.update_data),REMOTE_ORIGIN);lastSequence=Math.max(lastSequence,Number(update.sequence||0))}
        const serverVector=Y.encodeStateVector(doc)
        doc.on('update',handleUpdate)
        notify()
        channel=api.documentation.openCollaborationChannel(page.id,user,{
          onUpdate:payload=>{if(payload?.data){Y.applyUpdate(doc,base64ToBytes(payload.data),REMOTE_ORIGIN);notify()}},
          onPresence:people=>!disposed&&setState(current=>({...current,people})),
          onStatus:status=>{if(disposed)return;if(status==='SUBSCRIBED'){setState(current=>({...current,status:'synced',error:''}));synchronize().catch(()=>{})}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))setState(current=>({...current,status:navigator.onLine?'connecting':'offline'}))},
        })
        persistence=new IndexeddbPersistence(`kavelyo-document-${page.id}`,doc)
        await persistence.whenSynced
        if(disposed)return
        const offlineDifference=Y.encodeStateAsUpdate(doc,serverVector)
        if(offlineDifference.length>2)await persistUpdate(offlineDifference)
        sessionRef.current={replaceContent:value=>applyTextChange(sharedText,value),getContent:()=>sharedText.toString()}
        syncTimer=setInterval(()=>synchronize().catch(()=>{}),30000)
      }catch(reason){if(!disposed)setState({status:navigator.onLine?'error':'offline',people:[],error:reason.message||'Impossible de démarrer la coédition.'})}
    })()

    const online=()=>{setState(current=>({...current,status:'connecting'}));synchronize().then(scheduleCompact).catch(()=>{})}
    const offline=()=>setState(current=>({...current,status:'offline'}))
    window.addEventListener('online',online);window.addEventListener('offline',offline)
    return()=>{disposed=true;clearTimeout(compactTimer);clearInterval(syncTimer);window.removeEventListener('online',online);window.removeEventListener('offline',offline);doc.off('update',handleUpdate);channel?.close?.();persistence?.destroy?.();doc.destroy();candidate.destroy();sessionRef.current=null}
  },[page?.id,user?.id,enabled])

  return {state,replaceContent:value=>sessionRef.current?.replaceContent(value),getContent:()=>sessionRef.current?.getContent()||contentRef.current}
}
