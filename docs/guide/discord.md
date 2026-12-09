# Discord

Le bot Kalyos répond à trois commandes et annonce les releases. Il fonctionne par « interactions HTTP » : pas de bot en ligne en permanence, Discord appelle le site à chaque commande.

> **Non testé en réel** : aucune commande n'a été essayée sur un vrai serveur Discord (aucun jeton n'était disponible). Les tests vérifient les signatures et les réponses avec des requêtes simulées. Le lien avec Orqea est une hypothèse : l'API d'Orqea n'est pas documentée dans ce dépôt. La procédure de test manuel est dans le [README](../../README.md), « Bot Discord » > « Test manuel ».

## Commandes

| Commande | Effet |
|---|---|
| `/stats [jeu]` | Joueurs actifs (24 h, 7 jours), nouveaux joueurs (7 jours), crashs (7 jours), dernière release. Agrégats seulement, sans donnée personnelle. Sans jeu : tous les jeux. |
| `/release [jeu]` | Dernière version publiée d'un jeu |
| `/bug titre description jeu [version]` | Signale un bug. Réponse visible de vous seul, avec le lien de la carte ou l'identifiant du signalement. |

- Le champ `jeu` propose l'autocomplétion des jeux publiés.
- `/bug` : 5 signalements par heure et par utilisateur Discord ; titre 100 caractères au plus, description 2000.
- Les mentions (`@everyone`…) sont neutralisées : elles ne notifient personne.

## Où vont les bugs

Si Orqea est configuré et répond, une carte `[Bug][<jeu>] <titre>` est créée. Sinon, le signalement est gardé dans la page **Bugs** de l'admin (« Signalements Discord enregistrés ici quand Orqea n'est pas configuré ou ne répond pas »). Rien n'est perdu.

## Annonces de releases

Quand une release **stable** est publiée sur le repo GitHub lié à un jeu (voir [Releases GitHub](releases-github.md)), le site poste un message dans le salon d'annonces (nom du jeu, version, extrait des notes, lien). Une pré-release ou une simple modification n'annonce rien, et rejouer le webhook n'annonce pas deux fois. Sans l'adresse de webhook du salon, il n'y a pas d'annonce.

## Mise en place

Une opération pour un développeur (une fois) : créer l'application Discord, renseigner l'URL des interactions, inviter le bot, enregistrer les commandes avec `npm run discord:register`. Étapes détaillées : [README](../../README.md), « Bot Discord » > « Mise en place ».
