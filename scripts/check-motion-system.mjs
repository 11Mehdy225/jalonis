import fs from 'node:fs'

const app=fs.readFileSync('src/App.jsx','utf8')
const modal=fs.readFileSync('src/shared/Modal.jsx','utf8')
const motion=fs.readFileSync('src/styles/motion.css','utf8')
const projectShell=fs.readFileSync('src/styles/project-shell.css','utf8')
const monitoring=fs.readFileSync('src/features/admin/MonitoringCenter.jsx','utf8')
const search=fs.readFileSync('src/features/search/GlobalSearchResults.jsx','utf8')
const failures=[]
const requireText=(source,value,label)=>{if(!source.includes(value))failures.push(label)}

requireText(app,'useTransition','Navigation React non bloquante absente')
requireText(app,'preloadView','Préchargement des modules absent')
requireText(app,'view-skeleton','Skeleton principal absent')
requireText(app,"aria-label={tr('Créer un projet','Create a project')}",'Nom accessible du bouton de création absent')
requireText(modal,'is-closing','Fermeture naturelle des modales absente')
requireText(motion,'--motion-fast:170ms','Durée commune des interactions absente')
requireText(motion,'--motion-content:260ms','Durée commune des contenus absente')
requireText(motion,'cubic-bezier(.22,1,.36,1)','Courbe de mouvement commune absente')
requireText(motion,'prefers-reduced-motion:reduce','Réduction des animations absente')
requireText(motion,'transform:translateY','Animations transformées absentes')
requireText(motion,'opacity:0','Animations d’opacité absentes')
requireText(monitoring,'MonitoringSkeleton','Skeleton de supervision absent')
requireText(search,'search-result-skeleton','Skeleton de recherche absent')
requireText(search,'is-stale','Conservation des résultats pendant la recherche absente')
requireText(projectShell,'@media (max-width: 1500px)','Protection du débordement des onglets absente')

if(failures.length){console.error(`Fluidité incomplète :\n- ${failures.join('\n- ')}`);process.exit(1)}
console.log('Fluidité validée : transitions, préchargement, skeletons, réduction du mouvement et états lents.')
