# Crashs

Les jeux Unreal peuvent envoyer leurs rapports de crash à Kalyos. L'admin les regroupe, les classe par version de jeu et permet de suivre leur résolution.

> **Non testé en réel** : l'endpoint reçoit des archives construites par les tests, au format du Crash Reporter d'Unreal. Aucun vrai crash d'un vrai moteur Unreal n'a encore été envoyé. L'archive brute n'est conservée sur Vercel que si un store Blob **privé** est configuré (`BLOB_CRASH_READ_WRITE_TOKEN`, jamais testé en réel).

## Brancher un jeu (owner)

1. `Jeux` > **Éditer** le jeu > bloc **Crash reports et télémétrie**.
2. **Générer la clé** (ou **Faire tourner la clé (révoque l'ancienne)**). Sans clé, les crashs et la télémétrie du jeu sont refusés (401).
3. L'écran affiche la ligne `DataRouterUrl` à copier dans la section `[CrashReportClient]` du fichier `Config/DefaultEngine.ini` du jeu. Le détail côté Unreal est dans le [README](../../README.md), section « Configuration côté Unreal ».

## Lire les crashs (`Crashs`)

- La page **Crashs** propose les filtres **Jeu**, **Version** et **Statut**, un **Tri** (« Dernière occurrence » ou « Nombre d'occurrences »), le tableau **Crashs par version** et la liste des **Groupes** (Occurrences, Dernière).
- Un **groupe** réunit les crashs qui ont la même cause (même type de crash et mêmes premières frames de la pile). Un crash déjà reçu (même identifiant) n'est pas compté deux fois.
- Cliquez sur un groupe : **Pile**, **Versions touchées**, **Derniers rapports** (Reçu, Plateforme, Moteur, Message) et, si elle est conservée, l'archive à **Télécharger**. Sinon : « archive non conservée (store privé non configuré) » (le rapport et son regroupement existent quand même).
- **Statut** : nouveau, en cours, résolu, ignoré, puis **Enregistrer le statut** (tout membre). Un groupe « résolu » qui récidive repasse à « nouveau ».
- Le tableau de bord montre les crashs des 30 derniers jours par version et les 5 groupes ouverts les plus fréquents.

## Rétention de 90 jours

- Les rapports reçus depuis plus de **90 jours** sont supprimés, avec leurs archives, puis les groupes devenus vides. C'est la tâche planifiée quotidienne du site (cron, 03:17 UTC) qui s'en charge, à condition que `CRON_SECRET` soit défini ; sans lui le cron répond 503 et **rien n'est purgé**.
- La durée se règle avec la variable `CRASH_RETENTION_DAYS` (défaut 90 ; entier de 1 à 3650, toute autre valeur revient à 90).
- Si l'archive d'un rapport ne peut pas être effacée, le rapport est gardé et réessayé le lendemain.
- La page `/confidentialite` mentionne cette conservation de 90 jours.

## Supprimer à la main (owner)

Sur la page d'un groupe, bouton **Supprimer ce groupe et ses rapports** : supprime le groupe, tous ses rapports et leurs archives. L'opération est inscrite dans le **Journal des consultations** (« Suppression d'un groupe de crashs »). Elle n'est pas annulable. Si une archive ne peut pas être effacée, la suppression échoue plutôt que de laisser un fichier orphelin.

## Télémétrie

Les jeux peuvent aussi envoyer des compteurs d'événements anonymes (agrégés par jour, version, plateforme, nom). Aucun identifiant n'est conservé. **Il n'y a aucun écran d'admin pour la télémétrie** : les compteurs sont enregistrés mais pas encore affichés.
