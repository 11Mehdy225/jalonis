# Collaboration Kavelyo

## Version 0.21 — collaboration locale et cloud

Le mode équipe est disponible avec :

- un espace de travail pour regrouper les projets ;
- des comptes membres distincts des anciennes fiches d’équipe projet ;
- les rôles Propriétaire, Administrateur, Chef de projet, Scrum Master, Product Owner, Membre, Observateur et Fournisseur externe ;
- les états Actif et Invitation en attente ;
- les préférences de rappel par e-mail et WhatsApp ;
- l’affectation d’une tâche à un compte membre ;
- plusieurs espaces isolés, avec changement d’organisation depuis l’application.

En mode Desktop local, les données restent stockées sur l’ordinateur et une invitation prépare le compte sans envoyer d’e-mail. En mode SaaS, Supabase isole chaque espace, envoie les invitations et synchronise tous les registres du projet en temps réel.

## Déploiement du mode équipe connecté

Le modèle PostgreSQL, l’authentification, les contrôles d’accès et les parcours collaboratifs sont intégrés. Un nouvel environnement doit appliquer les migrations, renseigner les variables Supabase et déployer les fonctions décrites dans `DEMARRAGE_SAAS.md`.

Fonctions à valider lors d’une mise en production :

1. authentification, récupération et invitations réelles ;
2. isolation des données par espace de travail ;
3. projets, affectations, commentaires, mentions et historique partagés ;
4. notifications par e-mail et rappels WhatsApp avec consentement ;
5. Daily Scrum, synthèses et assistance intelligente ;
6. journal d’audit et droits des rôles sensibles.

## Principes de sécurité

- chaque requête est rattachée à un utilisateur et à un espace autorisé ;
- les droits sont vérifiés côté serveur et pas seulement dans l’interface ;
- les actions sensibles sont conservées dans un journal d’audit ;
- les numéros WhatsApp et préférences de notification resteront facultatifs ;
- aucune notification WhatsApp ne sera envoyée sans consentement explicite.
