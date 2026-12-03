import { useEffect, useState } from 'react'
import { KeyRound, LockKeyhole, QrCode, RefreshCw, ShieldCheck } from 'lucide-react'
import { cloudAuth } from '../../services/supabase'

const qrSource=value=>String(value||'').startsWith('data:')?value:`data:image/svg+xml;charset=utf-8,${encodeURIComponent(String(value||''))}`

export function MfaChallengeScreen({onSuccess}){
  const [factor,setFactor]=useState(null),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true)
  const load=async()=>{setBusy(true);setError('');try{const status=await cloudAuth.mfaStatus();const verified=status.factors.find(item=>item.status==='verified');if(!verified)throw new Error('Aucun dispositif de double authentification vérifié.');setFactor(verified)}catch(reason){setError(reason.message||'Double authentification indisponible.')}finally{setBusy(false)}}
  useEffect(()=>{load()},[])
  const verify=async event=>{event.preventDefault();if(!factor)return;setBusy(true);setError('');try{await cloudAuth.mfaVerify(factor.id,code);onSuccess()}catch(reason){setError(reason.message||'Code incorrect ou expiré.')}finally{setBusy(false)}}
  return <main className="mfa-page"><section className="mfa-card"><i><LockKeyhole/></i><span>CONNEXION PROTÉGÉE</span><h1>Confirmez votre identité</h1><p>Ouvrez votre application d’authentification et saisissez le code à six chiffres.</p>{error&&<p className="auth-error">{error}</p>}<form onSubmit={verify}><input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))} placeholder="000000"/><button className="auth-submit" disabled={busy||!factor||code.length!==6}>{busy?<RefreshCw className="spin"/>:<KeyRound/>}Vérifier et ouvrir Kavelyo</button></form><button className="auth-mode-back" onClick={()=>cloudAuth.signOut()}>Utiliser un autre compte</button></section></main>
}

export function MfaSettingsCard(){
  const [status,setStatus]=useState(null),[enrollment,setEnrollment]=useState(null),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
  const load=async()=>{try{setStatus(await cloudAuth.mfaStatus())}catch(reason){setError(reason.message||'État de sécurité indisponible.')}}
  useEffect(()=>{load()},[])
  const begin=async()=>{setBusy(true);setError('');setMessage('');try{setEnrollment(await cloudAuth.mfaEnroll())}catch(reason){setError(reason.message||'Activation impossible.')}finally{setBusy(false)}}
  const verify=async event=>{event.preventDefault();setBusy(true);setError('');try{await cloudAuth.mfaVerify(enrollment.id,code);setEnrollment(null);setCode('');setMessage('Double authentification activée. Votre session est maintenant renforcée.');await load()}catch(reason){setError(reason.message||'Code incorrect ou expiré.')}finally{setBusy(false)}}
  const verified=status?.factors?.some(item=>item.status==='verified')
  return <section className="card settings-card mfa-settings"><div className="section-title"><ShieldCheck size={20}/><div><h3>Double authentification</h3><p>Obligatoire pour accéder à l’administration SaaS et recommandée pour tous les comptes.</p></div></div>{verified?<div className="mfa-enabled"><ShieldCheck/><span><b>Protection activée</b><small>Un code temporaire sera demandé après chaque nouvelle connexion.</small></span></div>:!enrollment?<><div className="local-banner"><QrCode/><div><b>Ajoutez une seconde preuve d’identité</b><p>Compatible avec Google Authenticator, Microsoft Authenticator, 1Password et les applications TOTP.</p></div></div><div className="form-actions"><button className="btn primary" disabled={busy} onClick={begin}>{busy?<RefreshCw className="spin"/>:<LockKeyhole/>}Activer la protection</button></div></>:<form className="mfa-enrollment" onSubmit={verify}><img src={qrSource(enrollment.totp?.qr_code)} alt="Code QR de double authentification"/><div><b>1. Scannez ce QR code</b><small>Ou saisissez manuellement la clé : <code>{enrollment.totp?.secret}</code></small><label>2. Code à six chiffres<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))} placeholder="000000"/></label><button className="btn primary" disabled={busy||code.length!==6}>Confirmer l’activation</button></div></form>}{message&&<p className="auth-success">{message}</p>}{error&&<p className="auth-error">{error}</p>}</section>
}
