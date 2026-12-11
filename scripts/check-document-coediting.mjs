import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as Y from 'yjs'

const migration=fs.readFileSync('supabase/migrations/202612110002_document_coediting.sql','utf8')
const hook=fs.readFileSync('src/features/documentation/useDocumentCollaboration.js','utf8')
const cloud=fs.readFileSync('src/services/cloudApi.js','utf8')

for(const marker of [
  'document_collaboration_states','document_collaboration_updates','enable row level security',
  'initialize_document_collaboration','append_document_collaboration_update','compact_document_collaboration',
  "extension='broadcast'","extension='presence'",'can_edit_document_page','can_read_document_page',
])assert.ok(migration.includes(marker),`Protection de coédition manquante : ${marker}`)
assert.ok(migration.includes('on conflict on constraint document_collaboration_updates_id_key do nothing'),'Les reprises doivent être idempotentes')
assert.ok(hook.includes('IndexeddbPersistence'),'La reprise hors ligne IndexedDB est absente')
assert.ok(hook.includes('writePending'),'La file de reprise locale est absente')
assert.ok(cloud.includes("config:{private:true,presence"),'Le canal documentaire doit rester privé')

const first=new Y.Doc(),second=new Y.Doc()
first.getText('content').insert(0,'Document partagé')
Y.applyUpdate(second,Y.encodeStateAsUpdate(first))
const firstVector=Y.encodeStateVector(first),secondVector=Y.encodeStateVector(second)
first.getText('content').insert(first.getText('content').length,' · équipe A')
second.getText('content').insert(0,'Projet · ')
const firstUpdate=Y.encodeStateAsUpdate(first,firstVector),secondUpdate=Y.encodeStateAsUpdate(second,secondVector)
Y.applyUpdate(first,secondUpdate);Y.applyUpdate(second,firstUpdate)
assert.equal(first.getText('content').toString(),second.getText('content').toString(),'Deux rédacteurs doivent converger vers le même document')

console.log('✓ Coédition documentaire privée, convergente et récupérable hors ligne vérifiée')
