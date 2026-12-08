# Préparation des remboursements et résiliations Kavelyo

**Statut : brouillon de politique interne proposé — sans effet contractuel, soumis à validation juridique et non activé en production.**

Ce document prépare l’intégration future de Jèko. Il ne constitue ni une politique publiée, ni une activation du remboursement automatique. Les délais, frais, statuts et capacités techniques restent à confirmer avec Jèko et à faire valider juridiquement.

## Lot local préparé avant la réponse de Jèko

- écran client de demande, confirmation et suivi chronologique ;
- écran administrateur d’examen, décision financière et effet sur l’abonnement ;
- correction de la décision avant transmission ;
- reprise contrôlée lorsque l’effet d’abonnement échoue ;
- notifications préparées pour réception, décision, confirmation et échec ;
- parcours d’annulation séparé, avec retrait avant date d’effet ;
- connecteur Jèko isolé derrière une interface inactive ;
- données de recette disponibles uniquement avec `?preview=1&refund_preview=1` ;
- tous les boutons ayant un effet restent désactivés.

## Principes

- Une résiliation et un remboursement sont deux opérations distinctes.
- Une demande client ne déclenche jamais directement un mouvement financier.
- Une approbation Kavelyo précède toute transmission au prestataire.
- Une transmission au prestataire ne vaut pas remboursement terminé.
- Seule une confirmation vérifiée de Jèko ou une réconciliation contrôlée clôt l’opération.
- Aucun remboursement ne modifie automatiquement l’accès à l’espace.
- Chaque transition est enregistrée dans un journal non modifiable.
- Le futur webhook ne conservera jamais son contenu brut : seuls les identifiants, le statut et un code d’erreur explicitement autorisés pourront entrer dans le journal.

## Parcours client préparé

1. Le propriétaire ou un administrateur de l’espace sélectionne une transaction payée.
2. Il indique uniquement le motif, explique la situation et précise l’effet souhaité sur l’abonnement.
3. Il fournit une justification et soumet sa demande.
4. La demande reste consultable avec son statut et les réponses de Kavelyo.

Le client ne choisit ni le type de remboursement ni son montant. Sa demande porte sur le paiement sélectionné, sans promesse de remboursement.

La soumission reste désactivée tant que `refund_provider_settings.request_intake_enabled` vaut `false`.

## Parcours administrateur préparé

1. Vérifier l’identité, la transaction, le montant encore remboursable et les preuves.
2. Passer la demande en analyse puis décider, avec justification obligatoire, entre remboursement total, remboursement partiel exceptionnel ou refus.
3. Décider obligatoirement de l’effet sur l’abonnement : aucun changement, lecture seule immédiate, maintien jusqu’à l’échéance, ajustement de l’offre ou suspension pour analyse.
4. Pour un remboursement partiel, saisir et contrôler le montant approuvé. Cette option reste indisponible tant que Jèko n'a pas confirmé sa prise en charge.
5. Après approbation, transmettre à Jèko lorsque son API sera documentée et activée.
6. Attendre le webhook signé ou effectuer une réconciliation contrôlée.
7. Appliquer une seule fois l’effet validé sur l’abonnement, uniquement après confirmation réelle du prestataire.

Le futur bouton de transmission reste désactivé tant que `refund_provider_settings.provider_execution_enabled` vaut `false`.

## Statuts

`submitted` → `under_review` → `approved` → `provider_pending` → `completed`

Sorties possibles : `rejected`, `failed`, `cancelled`.

## Décisions séparées concernant l’accès

- `keep_until_period_end` : accès maintenu jusqu’à l’échéance.
- `cancel_at_period_end` : non-renouvellement, accès maintenu jusqu’à l’échéance.
- `immediate_cancel` : fermeture immédiate après décision explicite.
- `suspend_for_review` : suspension temporaire en cas de fraude ou contestation.

Aucune de ces décisions n’est exécutée avant la confirmation réelle du remboursement par le prestataire.

## Règles après confirmation du remboursement

- Double paiement : rembourser uniquement la transaction en double et conserver l’abonnement actif.
- Remboursement total du paiement qui finance l’accès : passer l’espace en lecture seule immédiatement, sans supprimer les données.
- Remboursement partiel : maintenir l’accès ou ajuster l’offre ; aucune fermeture immédiate automatique.
- Erreur d’offre ou de sièges : enregistrer l’offre et le nombre de sièges cibles avant transmission.
- Fraude ou contestation : suspendre les modifications pendant l’analyse tout en conservant les données accessibles.

Si la confirmation Jèko échoue, l’abonnement reste inchangé. Si l’application de l’effet d’abonnement échoue après une confirmation financière, l’incident est enregistré séparément pour correction et nouvelle tentative contrôlée.

## Réponse attendue de Jèko

- endpoints total et partiel ;
- statuts, identifiants et idempotence ;
- signature et répétition des webhooks ;
- délais, frais et durée maximale après paiement ;
- consultation et rapprochement d’un remboursement ;
- moyens de paiement compatibles ;
- procédure manuelle de secours ;
- environnement de test.

## Politique commerciale interne proposée

Ces règles constituent la base de décision Kavelyo. Elles ne réduisent jamais un droit impératif accordé au client par la loi applicable. Si un texte impose un délai ou une protection plus favorable, ce texte prévaut.

### Délai de dépôt

- premier abonnement : demande commerciale recevable dans les 7 jours calendaires suivant la confirmation du premier paiement ;
- renouvellement : demande recevable dans les 48 heures suivant le débit lorsque le service n’a pas été utilisé depuis le renouvellement ;
- double paiement ou erreur technique de facturation : demande recevable pendant 90 jours après le paiement ;
- indisponibilité importante du service : demande recevable pendant 30 jours après l’incident ;
- fraude, paiement non autorisé ou contestation : traitement immédiat, sans limitation par les délais commerciaux ci-dessus et selon la procédure du prestataire de paiement.

Le délai légal éventuellement applicable au consommateur prévaut toujours sur ces délais commerciaux.

### Éligibilité

Un remboursement total peut être proposé lorsque :

- le paiement est un doublon confirmé ;
- la transaction a été débitée mais l’abonnement n’a pas été activé ;
- le premier abonnement est demandé dans le délai commercial et aucun usage significatif n’a eu lieu ;
- une indisponibilité imputable à Kavelyo a rendu le service essentiel inutilisable pendant une durée continue significative ;
- une erreur Kavelyo a activé une offre ou un nombre de sièges différent de la commande et aucune correction acceptable n’est possible.

Sont considérés comme indices d’usage significatif : création ou import de données métier au-delà de l’onboarding, invitation effective de collaborateurs, génération ou export de livrables, automatisations exécutées ou utilisation récurrente des fonctions payantes. Ces indices déclenchent une étude humaine ; ils n’entraînent pas un refus automatique lorsqu’un droit légal s’applique.

### Remboursement partiel exceptionnel

Le remboursement partiel n’est jamais proposé au client comme une sélection libre. Il peut être décidé par Kavelyo uniquement pour :

- corriger une différence de prix, de sièges ou de période ;
- compenser une indisponibilité limitée dans le temps ;
- rembourser la partie non consommée d’un service lorsqu’une fermeture anticipée est acceptée ;
- exécuter un accord commercial documenté.

Le calcul, la justification et l’effet sur l’abonnement sont enregistrés avant transmission. Cette possibilité restera désactivée tant que Jèko n’aura pas confirmé qu’elle est techniquement prise en charge.

### Cas normalement non remboursables

Sous réserve des droits impératifs du client, ne constituent pas à eux seuls un motif de remboursement :

- oubli de résiliation avant une échéance clairement annoncée, hors délai de tolérance de 48 heures et après reprise d’usage ;
- changement d’avis après usage significatif du service ;
- indisponibilité liée à l’équipement, au réseau ou à un service tiers placé sous le contrôle du client ;
- suspension résultant d’une fraude, d’un abus ou d’une violation grave des conditions d’utilisation ;
- frais éventuellement retenus par le prestataire lorsqu’ils ont été annoncés, justifiés et légalement opposables.

Tout refus doit être motivé et conservé dans le journal d’audit.

## Politique d’annulation proposée

### Non-renouvellement

- le propriétaire de l’espace peut demander le non-renouvellement à tout moment avant l’échéance ;
- l’accès payant reste actif jusqu’à la fin de la période déjà réglée ;
- la demande peut être retirée avant sa date d’effet ;
- aucun nouveau débit ne doit être initié après la date d’effet ;
- le non-renouvellement ne déclenche pas automatiquement un remboursement.

### Fermeture immédiate

- la fermeture immédiate nécessite une confirmation explicite et une étude humaine lorsqu’un remboursement est associé ;
- sans remboursement, elle peut prendre effet à la date demandée, après information sur la perte d’accès aux fonctions payantes ;
- après un remboursement total confirmé, l’espace passe en lecture seule ;
- aucun projet, membre, fichier ou historique n’est supprimé par l’opération financière elle-même.

### Données après fermeture

- une possibilité d’export doit être proposée avant toute suppression définitive ;
- les données projet restent en lecture seule pendant la période de conservation annoncée au client ;
- la suppression ou l’anonymisation intervient selon la politique de conservation et les demandes de droits, indépendamment du remboursement ;
- les pièces comptables, preuves de paiement et journaux antifraude peuvent être conservés pendant la durée légalement nécessaire, avec accès restreint.

La durée exacte de conservation opérationnelle doit être validée avec le conseil juridique et alignée sur la politique de confidentialité avant publication.

## Délais de traitement proposés

- accusé de réception immédiat dans l’application ;
- première étude humaine sous 2 jours ouvrés ;
- décision cible sous 5 jours ouvrés lorsque le dossier est complet ;
- transmission au prestataire uniquement après approbation administrateur ;
- affichage « remboursé » uniquement après confirmation vérifiée de Jèko ;
- délai de réception des fonds annoncé au client selon le moyen de paiement et la documentation Jèko.

Une demande incomplète peut être mise en attente. Le client reçoit alors la liste précise des éléments nécessaires et le délai reprend à réception du dossier complet.

## Preuves et informations minimales

Kavelyo utilise en priorité les données déjà détenues : référence de transaction, espace concerné, offre, montant, date, statut d’activation et historique d’usage strictement nécessaire. Une pièce complémentaire n’est demandée que si elle est proportionnée au motif. Aucun mot de passe, code à usage unique ou numéro secret de paiement ne doit être demandé.

## Réclamations et recours

- chaque demande reçoit une référence consultable ;
- la réponse indique la décision, son motif, le montant et l’effet sur l’abonnement ;
- le client peut demander un réexamen humain ;
- les coordonnées du support et, lorsque cela est pertinent, les voies externes de réclamation doivent figurer dans les conditions publiées.

## Références de conformité à faire valider

- loi ivoirienne n° 2013-546 du 30 juillet 2013 relative aux transactions électroniques ;
- loi ivoirienne n° 2016-412 du 15 juin 2016 relative à la consommation ;
- loi ivoirienne n° 2013-450 du 19 juin 2013 relative à la protection des données à caractère personnel ;
- règles civiles, commerciales, comptables, fiscales et moyens de paiement applicables ;
- conditions contractuelles et procédure officielle de Jèko.

Avant publication, un conseil juridique doit notamment confirmer l’application des règles de vente à distance aux abonnements numériques, les délais impératifs, les exceptions liées à l’exécution immédiate du service, la durée de conservation et la formulation des limitations de responsabilité.

## Conditions nécessaires avant activation

1. Réponse écrite de Jèko et accès à un environnement de test.
2. Validation juridique de la politique et mise à jour des conditions de vente, conditions d’utilisation et politique de confidentialité.
3. Affichage au client des règles avant paiement et conservation de la version acceptée.
4. Tests de remboursement total, partiel, doublon, échec, répétition de webhook et réconciliation.
5. Validation du journal d’audit, de l’idempotence et des droits administrateur avec MFA.
6. Activation progressive : réception des demandes, puis traitement manuel, puis API Jèko après observation.
