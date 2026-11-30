import fs from 'node:fs'

const read=path=>fs.readFileSync(path,'utf8')
const migration=read('supabase/migrations/202611300004_platform_admin_project_deletion.sql')
const edge=read('supabase/functions/platform-admin-projects/index.ts')
const view=read('src/features/admin/AdminView.jsx')
const api=read('src/services/cloudApi.js')
const app=read('src/App.jsx')
const failures=[]
const expect=(condition,message)=>{if(!condition)failures.push(message)}

expect(migration.includes('platform_admin_project_inventory'),'Inventaire administratif des projets absent.')
expect(migration.includes('platform_admin_project_deletions'),'Journal des suppressions absent.')
expect(migration.includes('public.is_platform_admin()'),'Contrôle administrateur absent de la base.')
expect(edge.includes("confirmation||'')!=='SUPPRIMER'"),'Confirmation serveur SUPPRIMER absente.')
expect(edge.includes("from('platform_admins')"),'Contrôle du compte administrateur absent.')
expect(edge.includes("storage.from('workspace-files').remove"),'Nettoyage des fichiers absent.')
expect(edge.includes("from('projects').delete()"),'Suppression du projet absente.')
expect(view.includes('Ce projet contient des données.'),'Avertissement sur les données absent.')
expect(view.includes('saisissez <strong>SUPPRIMER</strong>'),'Confirmation visuelle SUPPRIMER absente.')
expect(view.includes("confirmation!=='SUPPRIMER'"),'Blocage du bouton avant confirmation absent.')
expect(api.includes("invoke('platform-admin-projects'"),'Connexion de l’interface au service absent.')
expect(app.includes('onDeleteProject={deleteAdminProject}'),'Rafraîchissement de l’application après suppression absent.')

if(failures.length){console.error('Gestion de suppression administrative incomplète :');failures.forEach(item=>console.error(`- ${item}`));process.exit(1)}
console.log('Suppression administrative prête : accès contrôlé, inventaire, double confirmation, fichiers et journal vérifiés.')
