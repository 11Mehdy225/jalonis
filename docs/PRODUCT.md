# Vision produit — Kavelyo

## Promesse

Kavelyo donne au chef de projet une vue connectée du projet, de la charte à la clôture. Il combine un mode local sans serveur et une plateforme SaaS collaborative pour les équipes et les organisations.

## Principe différenciant

Chaque objet métier peut être relié aux autres : une réunion produit une décision, une décision déclenche une action, une activité affecte une échéance, un risque ou un achat, puis le fournisseur et le coût influencent le livrable. La « Chaîne d’impact Kavelyo » visualise et priorise ces relations.

## Chaîne d’impact Kavelyo — intégrée

- **Mode hybride réel** : les Stories et éléments de backlog réalisent des activités ou jalons WBS, sans mélanger les dépendances prédictives FS/SS/FF/SF avec le flux Scrum.
- **Copilote de décision** : un moteur local explicable détecte retards en cascade, blocages, risques, dérives budgétaires, écarts hybride, contrats expirés et tensions humaines. L’analyse générative avancée reprend le même contexte structuré côté serveur.
- **Traçabilité fournisseur** : le besoin initial, la consultation RFI/RFQ/RFP, les offres, l’attribution, le contrat, le coût et l’activité livrée restent reliés.
- **Pilotage humain** : les signaux reposent sur les affectations, la capacité et le temps déclarés, les blocages et les conflits. Kavelyo ne met pas en place de surveillance individuelle.
- **Relations métier** : le chef de projet peut ajouter une liaison transversale, sa gravité, son domaine d’impact, son décalage et sa justification.

## Évolution du produit

### Version 0.1 — socle local

Portefeuille, charte, planning, équipe, risques, réunions et tableau de bord.

### Version 0.2 — planification professionnelle

WBS, jalons, dépendances FS/SS/FF/SF, chemin critique, Gantt, calendrier, baseline, charge des ressources et liaisons risques/réunions. Le socle de cette version est intégré.

### Version 0.3 — pilotage intégré (réalisée)

Budgets, coûts réels, EVM, changements, problèmes, décisions, notifications et rapports.

### Mode hybride Scrum — intégré

Product Goal, Definition of Done, Product Backlog, Sprint Backlog, tableau déplaçable, Story Points, Sprint Goal, burndown, vélocité et liaison bidirectionnelle avec la structure WBS.

### Événements Scrum — intégrés

Chaque sprint possède un registre partagé pour le Sprint Planning, le Backlog Refinement, le Daily Scrum, la Sprint Review et la Sprint Retrospective. Chaque événement conserve sa date, son heure, son animateur, ses participants, son statut, son compte rendu, ses décisions et ses actions. Le Daily ajoute la contribution de chaque membre — travail réalisé, objectif du jour, blocages et niveau de confiance — puis fait remonter les blocages au copilote et à la Chaîne d’impact.

### Fournisseurs et achats — intégré

Qualification des fournisseurs, RFI, RFQ, RFP, appels d’offres, comparaison pondérée des offres, contrats, évaluations de performance et coffre documentaire local. Les consultations et contrats peuvent être liés aux activités WBS et aux risques.

### Version 0.4 — humain et gouvernance (réalisée)

RACI, parties prenantes, engagement, conflits, compétences, charge et plans de communication.

### Version 0.21 — plateforme Web et Desktop — intégrée

Comptes personnels et organisations, rôles, application Web responsive, synchronisation, sauvegardes chiffrées, import/export, sécurité multi-espace, observabilité et parcours commerciaux. La signature et la notarisation des installateurs restent à finaliser avant une distribution Desktop grand public sans avertissement.

### Sauvegardes et portabilité — intégrées

Chaque projet peut être exporté dans une sauvegarde protégée par mot de passe avec chiffrement AES-256-GCM et dérivation PBKDF2-SHA-256. La restauration crée une copie indépendante du projet et conserve les relations entre ses données. Les registres principaux restent également exportables en CSV compatible Excel.
