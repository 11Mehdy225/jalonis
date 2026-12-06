import fs from 'node:fs'

const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url),'utf8')
const app=read('src/App.jsx'),wizard=read('src/features/onboarding/FirstRunWizard.jsx'),styles=read('src/styles/onboarding.css'),readability=read('src/styles/readability.css'),auth=read('src/features/auth/AuthGate.jsx'),authStyles=read('src/styles/auth.css'),html=read('index.html')
const failures=[]
const assert=(condition,message)=>{if(!condition)failures.push(message)}

assert(app.includes('<FirstRunWizard')&&app.includes('onUpdateProfile={updateProfile}')&&app.includes('onCreateProject={createProject}'),'L’assistant de première configuration n’est pas relié au compte et au premier projet.')
assert(wizard.includes('preferred_language')&&wizard.includes('timezone')&&wizard.includes('template_id')&&wizard.includes('access_mode'),'Les choix essentiels du premier démarrage sont incomplets.')
assert(wizard.includes('if(!created)throw new Error'),'L’assistant ne détecte pas un échec de création du projet.')
assert(styles.includes('@media(max-width:640px)'),'L’assistant de démarrage n’est pas adapté au mobile.')
assert(app.includes('setLimit(100)')&&app.includes('value=>value+100'),'Les grands tableaux ne disposent pas du chargement progressif attendu.')
assert(readability.includes('content-visibility:auto'),'L’optimisation de rendu hors écran est absente.')
assert(html.includes('rel="preload" as="image"')&&html.includes('background:#070b17'),'L’écran de lancement immédiat de Kavelyo est absent.')
assert(auth.includes("showPassword:'Afficher le mot de passe'")&&auth.includes("type={passwordVisible?'text':'password'}"),'Le mot de passe ne peut pas être affiché ou masqué.')
assert(authStyles.includes('.auth-password-field>button:focus-visible'),'Le contrôle du mot de passe n’est pas accessible au clavier.')

if(failures.length){console.error(failures.join('\n'));process.exit(1)}
console.log('Démarrage guidé et fluidité validés : profil, projet, mobile et grands registres.')
