import assert from 'node:assert/strict'
import fs from 'node:fs'
import { decryptProjectArchive, decryptWorkspaceArchive, encryptProjectArchive, encryptWorkspaceArchive, isEncryptedProjectArchive, isEncryptedWorkspaceArchive } from '../src/services/backupCrypto.js'

const source={format:'kavelyo-project',version:1,project:{id:'project-1',name:'Projet test'},entities:{tasks:[{id:'task-1',title:'Préparer les données'}]}}
const password='Kavelyo-test-2026!'
const encrypted=await encryptProjectArchive(source,password)

assert.equal(isEncryptedProjectArchive(encrypted),true)
assert.equal(encrypted.algorithm,'AES-256-GCM')
assert.notEqual(encrypted.ciphertext.includes('Préparer les données'),true)
assert.deepEqual(await decryptProjectArchive(encrypted,password),source)
const legacy={...encrypted,format:'jalonis-encrypted-project'}
assert.equal(isEncryptedProjectArchive(legacy),true)
assert.deepEqual(await decryptProjectArchive(legacy,password),source)
await assert.rejects(()=>decryptProjectArchive(encrypted,'Mot-de-passe-invalide'),/incorrect|endommagée/)
await assert.rejects(()=>encryptProjectArchive(source,'trop-court'),/12 caractères/)

const workspaceSource={format:'kavelyo-workspace',version:1,workspace:{name:'Espace test'},members:[{email:'membre@example.test',role:'Membre'}],projects:[source],limitations:{attachments:'manifest_only',billing:'excluded'}}
const workspaceEncrypted=await encryptWorkspaceArchive(workspaceSource,password)
assert.equal(isEncryptedWorkspaceArchive(workspaceEncrypted),true)
assert.equal(workspaceEncrypted.algorithm,'AES-256-GCM')
assert.equal(workspaceEncrypted.ciphertext.includes('membre@example.test'),false)
assert.deepEqual(await decryptWorkspaceArchive(workspaceEncrypted,password),workspaceSource)
await assert.rejects(()=>decryptWorkspaceArchive(encrypted,password),/invalide/)

const app=fs.readFileSync('src/App.jsx','utf8')
const workspaceInterface=fs.readFileSync('src/features/workspace/WorkspaceView.jsx','utf8')
for(const marker of ["format:'kavelyo-workspace'","billing:'excluded'","members:'reinvite_required'","attachments:'manifest_only'","(restauré)"] )assert.ok(app.includes(marker),`Garantie de restauration d’espace absente : ${marker}`)
for(const marker of ['Sauvegarde complète de l’espace','La restauration crée toujours un nouvel espace','Je confirme la création d’un nouvel espace'])assert.ok(workspaceInterface.includes(marker),`Parcours de sauvegarde d’espace absent : ${marker}`)

const controlMigration=fs.readFileSync('supabase/migrations/202612020003_verified_backup_controls.sql','utf8')
const monitoring=fs.readFileSync('supabase/functions/platform-monitoring/index.ts','utf8')
const interfaceSource=fs.readFileSync('src/features/admin/MonitoringCenter.jsx','utf8')
for(const marker of ['environment','backup_reference','restored_records','duration_ms','evaluate_backup_health','kavelyo-backup-health'])assert.ok(controlMigration.includes(marker),`Contrôle opérationnel absent : ${marker}`)
for(const marker of ['backupReference','restoredRecords','durationMs','evaluate_backup_health'])assert.ok(monitoring.includes(marker),`Validation serveur absente : ${marker}`)
for(const marker of ['Preuve de restauration','Référence de la sauvegarde','Données restaurées','Constat détaillé'])assert.ok(interfaceSource.includes(marker),`Preuve administrateur absente : ${marker}`)

console.log('Sauvegardes chiffrées : chiffrement, restauration et contrôles validés.')
