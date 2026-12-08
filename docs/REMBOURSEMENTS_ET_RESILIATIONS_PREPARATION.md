# Préparation des remboursements et résiliations Kavelyo

**Statut : brouillon produit — sans effet contractuel et non activé en production.**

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

## Conditions contractuelles à finaliser

- délai de demande et exceptions ;
- critères d’éligibilité et pièces attendues ;
- traitement des services déjà utilisés ;
- conséquences sur l’abonnement, les sièges et les données ;
- délai indicatif de traitement ;
- frais éventuels conservés par le prestataire ;
- traitement des fraudes, litiges et échecs techniques ;
- nouvelle version des conditions de vente et modalités d’information des clients.
