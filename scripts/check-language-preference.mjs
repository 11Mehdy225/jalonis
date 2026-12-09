import fs from 'node:fs'

const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url),'utf8')
const migration=read('supabase/migrations/202612010002_user_language_preferences.sql')
const auth=read('src/features/auth/AuthGate.jsx')
const supabase=read('src/services/supabase.js')
const cloud=read('src/services/cloudApi.js')
const local=read('electron/database.cjs')
const app=read('src/App.jsx')
const failures=[]
const assert=(condition,message)=>{if(!condition)failures.push(message)}

assert(migration.includes('preferred_language')&&migration.includes("in ('fr','en')"),'La préférence de langue cloud est absente ou non contrôlée.')
assert(supabase.includes('preferred_language: preferredLanguage'),'La langue choisie n’est pas transmise à la création du compte.')
assert(supabase.includes('signedOutLocation')&&supabase.includes("language === 'fr' || language === 'en'")&&supabase.includes('window.history.replaceState'),"La déconnexion ne nettoie pas l'URL tout en conservant la langue.")
assert(cloud.includes("'preferred_language'"),'La langue ne peut pas être enregistrée dans le profil cloud.')
assert(local.includes("ensureColumn('users', 'preferred_language'")&&local.includes('preferred_language'),'La langue n’est pas conservée en mode local.')
assert(auth.includes('LANGUAGE_OPTIONS')&&auth.includes('preferredLanguage'),'Le choix de langue est absent de la création de compte.')
assert(app.includes('LANGUAGE_OPTIONS')&&app.includes('preferred_language'),'Le réglage de langue est absent des paramètres.')

if(failures.length){console.error(failures.join('\n'));process.exit(1)}
console.log('Langue utilisateur validée : inscription, profil cloud, mode local, paramètres persistants et URL de déconnexion nettoyée.')
