import fs from 'node:fs'

const read=path=>fs.readFileSync(path,'utf8')
const migration=read('supabase/migrations/202611300004_workspace_project_deletion_and_lifetime_limits.sql')
const edge=read('supabase/functions/delete-project/index.ts')
const app=read('src/App.jsx')
const api=read('src/services/cloudApi.js')
const workspace=read('src/features/workspace/WorkspaceView.jsx')
const failures=[]
const expect=(condition,message)=>{if(!condition)failures.push(message)}

expect(migration.includes('workspace_project_creations'),'Le compteur permanent des créations est absent.')
expect(migration.includes('La suppression d’un projet ne libère pas une nouvelle création.'),'La protection contre la rotation des deux projets est absente.')
expect(migration.includes('pg_advisory_xact_lock'),'La protection contre les créations simultanées est absente.')
expect(edge.includes("['Propriétaire','Administrateur'].includes"),'La suppression n’est pas limitée aux responsables de l’espace.')
expect(edge.includes("confirmation||'')!=='SUPPRIMER'"),'La confirmation serveur SUPPRIMER est absente.')
expect(edge.includes("storage.from('workspace-files').remove"),'Le nettoyage des fichiers du projet est absent.')
expect(app.includes('saisissez exactement <strong>SUPPRIMER</strong>'),'L’avertissement de suppression est absent de l’interface.')
expect(/import \{[^}]*\bAlertTriangle\b[^}]*\} from 'lucide-react'/.test(app),'L’icône d’avertissement de la confirmation doit être importée pour éviter un incident d’affichage.')
expect(app.includes('supprimer ce projet ne rend pas une nouvelle création disponible'),'L’avertissement sur le quota est absent de l’interface.')
expect(app.includes('permissions.manageWorkspace'),'La suppression n’est pas masquée pour les rôles non autorisés.')
expect(api.includes("invoke('delete-project'"),'Le service de suppression n’est pas relié à l’interface.')
expect(workspace.includes("'Créations de projets'"),'Le compteur du forfait n’affiche pas les créations consommées.')
expect(!app.includes('onDeleteProject={deleteAdminProject}'),'La suppression ne doit pas rester dans l’administration SaaS globale.')

if(failures.length){console.error('Suppression de projet incomplète :');failures.forEach(item=>console.error(`- ${item}`));process.exit(1)}
console.log('Suppression de projet validée : espace isolé, confirmation, données, fichiers et quota permanent protégés.')
