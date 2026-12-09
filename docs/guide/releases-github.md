# Releases GitHub

Un jeu peut être relié à un repo GitHub. Chaque release publiée alimente alors le **Changelog** de la page du jeu et un bandeau « Mise à jour disponible ».

> **Non testé en réel** : la liaison a été vérifiée avec un webhook signé en local et une release `idleproject` enregistrée comme jeu d'essai, jamais contre GitHub lui-même.

## 1. Lier le repo

`Jeux` > **Éditer** le jeu > champ **Repo GitHub (owner/nom, facultatif)**, par exemple `ErwannL/idleproject` pour Ascendrya > **Enregistrer**. La casse est ignorée. Un repo privé n'est pas lisible pour l'import manuel (« Repo introuvable ou privé. »).

## 2. Créer le webhook (une fois par repo, par un développeur ou Erwann)

Sur GitHub : repo > Settings > Webhooks > Add webhook.

- Payload URL : `https://<domaine-kalyos>/api/webhooks/github`
- Content type : `application/json`
- Secret : la valeur de `GITHUB_WEBHOOK_SECRET` du déploiement
- Événement : « Let me select individual events » > cocher **Releases** uniquement

GitHub envoie un `ping` : la livraison doit être verte (200). Sans `GITHUB_WEBHOOK_SECRET`, le site répond 503.

## 3. Ce que fait le webhook

- Release **publiée** (ou « released ») ou **modifiée** : ajoutée ou mise à jour dans le changelog. Rejouer la même livraison ne crée pas de doublon.
- Release **supprimée** ou « unpublished » : retirée du changelog.
- Brouillons, autres événements, repo non relié : ignorés (réponse 202).
- Une release stable publiée déclenche aussi l'annonce Discord (voir [Discord](discord.md)).

## 4. Sur la page du jeu

`/jeux/<slug>` affiche le **Changelog** (les 10 releases les plus récentes, notes en Markdown, lien vers GitHub) et un bandeau **Mise à jour disponible : vX.Y.Z** pour la dernière release stable (pas une pré-release) publiée il y a moins de 30 jours. Le tableau de bord montre la dernière release de chaque jeu (« Stable » ou « Pré-release »). Le jeu lui-même peut lire la dernière version sur `/api/jeux/<slug>/derniere-version`.

## Rattraper l'historique

Dans **Éditer** le jeu, bloc **Releases GitHub** : **Importer les releases** récupère les 20 dernières releases publiées (brouillons ignorés) et affiche « N release(s) importée(s) depuis owner/nom. ». Disponible pour tout membre connecté. Sans repo enregistré, le bouton explique qu'il faut d'abord le renseigner. Une limite de l'API GitHub peut être atteinte (« Limite de l'API GitHub atteinte, réessayez plus tard. »).
