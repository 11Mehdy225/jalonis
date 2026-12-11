import { createClient } from '@supabase/supabase-js'
import { LEGAL_VERSION } from '../features/auth/legalContent'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isCloudConfigured = Boolean(url && anonKey)
export const supabase = isCloudConfigured
  ? createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

export const signedOutLocation = href => {
  const current = new URL(href)
  const language = current.searchParams.get('lang')
  const parameters = new URLSearchParams()
  if (language === 'fr' || language === 'en') parameters.set('lang', language)
  return `${current.pathname}${parameters.size ? `?${parameters}` : ''}`
}

const cleanSignedOutLocation = () => {
  if (typeof window === 'undefined') return
  window.history.replaceState({}, '', signedOutLocation(window.location.href))
}

export const cloudAuth = {
  session: async () => (await supabase.auth.getSession()).data.session,
  signIn: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  },
  signUp: async ({ email, password, fullName, accountType, workspaceName, preferredLanguage='fr', termsAccepted }) => {
    if(!termsAccepted)throw new Error('Vous devez accepter les conditions et la politique de confidentialité.')
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, account_type: accountType, workspace_name: workspaceName, preferred_language: preferredLanguage, legal_accepted: true, terms_version: LEGAL_VERSION, sales_version: LEGAL_VERSION, privacy_version: LEGAL_VERSION } },
    })
    if (error) throw error
    return data
  },
  signOut: async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    cleanSignedOutLocation()
  },
  updatePassword: async password => {
    const { data, error } = await supabase.auth.updateUser({ password })
    if (error) throw error
    return data
  },
  resetPassword: async email => {
    const redirectTo=new URL(window.location.href);redirectTo.search='';redirectTo.searchParams.set('reset','1')
    const { data, error } = await supabase.auth.resetPasswordForEmail(email,{redirectTo:redirectTo.toString()})
    if (error) throw error
    return data
  },
  acceptInvitations: async () => {
    const { data, error } = await supabase.rpc('accept_my_invitations')
    if (error) throw error
    if (!Number(data)) throw new Error('Cette invitation a expiré ou a déjà été utilisée.')
    return data
  },
  legalAcceptanceStatus: async (version=LEGAL_VERSION) => {
    const { data, error } = await supabase.from('legal_acceptances').select('document_type,document_version').eq('document_version',version)
    if(error)throw error
    const accepted=new Set((data||[]).map(item=>item.document_type))
    return {current:['terms','sales','privacy'].every(type=>accepted.has(type)),accepted:[...accepted],version}
  },
  acceptLegalDocuments: async (version=LEGAL_VERSION,method='account-checkbox') => {
    const { data, error } = await supabase.rpc('accept_legal_documents',{p_terms_version:version,p_sales_version:version,p_privacy_version:version,p_method:method})
    if(error)throw error
    return data
  },
  activateTrainingInvitation: async token => {
    const { data, error } = await supabase.rpc('activate_training_invitation',{p_token:token})
    if(error)throw error
    const {data:userData,error:userError}=await supabase.auth.getUser()
    if(userError)throw userError
    if(data?.workspace_id&&userData.user?.id)localStorage.setItem(`kavelyo-workspace:${userData.user.id}`,data.workspace_id)
    return data
  },
  mfaStatus: async () => {
    const [{data:assurance,error:assuranceError},{data:factors,error:factorsError}]=await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ])
    if(assuranceError)throw assuranceError
    if(factorsError)throw factorsError
    return {...assurance,factors:[...(factors?.totp||[]),...(factors?.phone||[])]}
  },
  mfaEnroll: async () => {
    const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'Kavelyo Authenticator'})
    if(error)throw error
    return data
  },
  mfaVerify: async (factorId,code) => {
    const {data,error}=await supabase.auth.mfa.challengeAndVerify({factorId,code:String(code||'').replace(/\s/g,'')})
    if(error)throw error
    return data
  },
  onChange: callback => supabase.auth.onAuthStateChange((event, session) => callback(session,event)),
}
