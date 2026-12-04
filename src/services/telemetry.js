import { isCloudConfigured, supabase } from './supabase'
import packageInfo from '../../package.json'

const source=window.kavelyo?'desktop':'web'
const contextKey='kavelyo-telemetry-context'
const scrub=(value,max=800)=>String(value||'')
  .replace(/(bearer\s+|apikey[=: ]+|token[=: ]+|password[=: ]+|authorization[=: ]+)[^\s,;]+/gi,'$1[masqué]')
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[e-mail masqué]')
  .slice(0,max)
const cleanStack=value=>scrub(value,4000)
  .replace(/(https?:\/\/[^\s?#)]+)[^\s)]*/gi,'$1')
  .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi,'[identifiant masqué]')
const readContext=()=>{try{return JSON.parse(sessionStorage.getItem(contextKey)||'{}')}catch{return {}}}
const saveContext=next=>{try{sessionStorage.setItem(contextKey,JSON.stringify({...readContext(),...next,updated_at:new Date().toISOString()}))}catch{}}
const metadata=extra=>{const context=readContext();return {
  browser:scrub(navigator.userAgent,160),
  os:scrub(navigator.userAgentData?.platform||navigator.platform||'',80),
  version:packageInfo.version,
  build:scrub(import.meta.env.VITE_BUILD_ID||'',80),
  last_action:scrub(context.last_action||'',160),
  last_route:scrub(context.last_route||location.pathname,160),
  ...extra,
}}

export function recordTelemetryAction(action){saveContext({last_action:scrub(action,160),last_route:location.pathname})}

export async function trackTelemetry(event_type,{severity='info',route=location.pathname,message='',fingerprint='',duration_ms=null,stack='',metadata:extraMetadata={}}={}){
  if(!isCloudConfigured||new URLSearchParams(location.search).get('preview')==='1')return
  if(event_type==='page_view')saveContext({last_action:`navigation:${scrub(route,120)}`,last_route:scrub(route,160)})
  try{await supabase.functions.invoke('telemetry-ingest',{body:{event_type,severity,source,route:scrub(route,160),message:scrub(message),fingerprint:scrub(fingerprint,100),metadata:metadata({...extraMetadata,duration_ms,stack:cleanStack(stack)})}})}catch{}
}

export function initializeTelemetry(){
  document.addEventListener('click',event=>{
    const target=event.target?.closest?.('[data-telemetry-action],button,a')
    const action=target?.dataset?.telemetryAction||(target?.tagName==='A'?`navigation:${new URL(target.href,location.origin).pathname}`:target?.tagName==='BUTTON'?`bouton:${target.getAttribute('name')||target.getAttribute('type')||'commande'}`:'')
    if(action)recordTelemetryAction(`interaction:${action}`)
  },{capture:true})
  window.addEventListener('error',event=>trackTelemetry('client_error',{severity:'error',message:event.message,fingerprint:`window:${event.filename||''}:${event.lineno||0}`,stack:event.error?.stack||''}))
  window.addEventListener('unhandledrejection',event=>trackTelemetry('client_error',{severity:'error',message:event.reason?.message||String(event.reason||'Promesse rejetée'),fingerprint:`promise:${event.reason?.name||'unknown'}`,stack:event.reason?.stack||''}))
  trackTelemetry('session',{message:'Session applicative ouverte'})
}
