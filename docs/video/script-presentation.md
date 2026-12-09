# Script de présentation (français, 1 min 30 environ)

Source des images : les captures produites par `npm run demo` (`demo/demo.spec.ts`), dans `demo/out/`, nommées `NN-<page>-<état>.png`, ou la vidéo `video.webm` du même lancement. Le numéro `NN` suit l'ordre du parcours ; le nom ci-dessous est celui de la démo de référence. Si le poste de rendu n'a pas WebGL, les plans 1 et 2 portent les noms `01-accueil-lite-webgl-indisponible.png` et `02-accueil-lite-apres-scroll.png` : le dire à l'écran plutôt que de présenter une version légère comme de la 3D.

La démo n'utilise **aucun service réel** : Ascendrya (faux serveur), GitHub (webhook signé en local), Claude (traducteur factice) et les e-mails (mémoire). La voix off ne dit donc rien de plus que ce que la démo prouve, et les plans concernés portent une incrustation « simulation ».

| Plan | Durée | Plan / capture | Voix off |
|---|---|---|---|
| 1 | 0:00 – 0:09 | `01-accueil-3d.png` | Kalyos, c'est le site du studio. Un accueil en trois dimensions, qui présente le studio et ses jeux. |
| 2 | 0:09 – 0:18 | `02-accueil-3d-apres-scroll.png` puis `03-accueil-mode-degrade-force.png` | Les contenus apparaissent au fil du défilement. Et si l'ordinateur ne suit pas, ou si la personne préfère moins d'animations, le site bascule seul en version légère, sans 3D. |
| 3 | 0:18 – 0:24 | `04-studio.png` | Une page présente le studio, et chaque jeu a la sienne. |
| 4 | 0:24 – 0:36 | `05-jeu-ascendrya-changelog.png` (incrustation : « release simulée ») | Quand une version sort sur GitHub, le changelog est publié sur la page du jeu, avec un bandeau « Mise à jour disponible ». |
| 5 | 0:36 – 0:46 | `06-newsletter-formulaire-rempli.png` puis `07-newsletter-confirmation-envoyee.png` | Pour la newsletter, le consentement est explicite, et chaque inscription est confirmée par e-mail. Les joueurs peuvent aussi créer un compte Kalyos. |
| 6 | 0:46 – 0:52 | `08-compte-inscription-formulaire.png` puis `09-compte-joueur-tableau.png` | Un seul compte pour tous les jeux du studio. |
| 7 | 0:52 – 1:04 | `11-admin-accueil-apres-connexion.png`, `12-admin-jeux-liste.png`, `14-admin-jeux-apres-creation.png` | Côté équipe, une admin avec deux rôles : on y crée et publie les jeux, les pages et les médias. |
| 8 | 1:04 – 1:14 | `18-admin-ascendrya-preinscriptions.png` (incrustation : « données simulées ») puis `19-admin-crashs-par-version.png` | On y lit les préinscriptions d'Ascendrya, et les rapports de crash reçus sont classés par version. Les adresses e-mail ne s'affichent en clair que pour les propriétaires. |
| 9 | 1:14 – 1:22 | `21-admin-tableau-de-bord.png` | Un tableau de bord réunit joueurs, crashs, releases et préinscriptions. |
| 10 | 1:22 – 1:32 | `22-admin-localize-projet-importe.png` puis `23-admin-localize-confirmation-traduction.png` (incrustation : « traducteur factice ») | Kalyos Localize importe les textes d'un jeu Unreal et propose une traduction assistée, après une estimation à confirmer. |
| 11 | 1:32 – 1:38 | `25-admin-journal.png` | Chaque consultation de données personnelles est inscrite dans un journal, réservé aux propriétaires. |

## Voix off continue (texte à enregistrer)

Kalyos, c'est le site du studio. Un accueil en trois dimensions, qui présente le studio et ses jeux. Les contenus apparaissent au fil du défilement. Et si l'ordinateur ne suit pas, ou si la personne préfère moins d'animations, le site bascule seul en version légère, sans 3D. Une page présente le studio, et chaque jeu a la sienne. Quand une version sort sur GitHub, le changelog est publié sur la page du jeu, avec un bandeau « Mise à jour disponible ». Pour la newsletter, le consentement est explicite, et chaque inscription est confirmée par e-mail. Un seul compte pour tous les jeux du studio. Côté équipe, une admin avec deux rôles : on y crée et publie les jeux, les pages et les médias. On y lit les préinscriptions d'Ascendrya, et les rapports de crash reçus sont classés par version. Les adresses e-mail ne s'affichent en clair que pour les propriétaires. Un tableau de bord réunit joueurs, crashs, releases et préinscriptions. Kalyos Localize importe les textes d'un jeu Unreal et propose une traduction assistée, après une estimation à confirmer. Chaque consultation de données personnelles est inscrite dans un journal, réservé aux propriétaires.

Environ 190 mots, soit 1 min 20 à 1 min 30 à un rythme posé.

## Ce que le script ne dit volontairement pas

Pas de « téléchargez le jeu » (aucun jeu n'est téléchargeable depuis le site), pas de chiffre de joueurs ou de crashs, pas de promesse de newsletter régulière (seul l'e-mail de confirmation existe), pas de Discord (aucune capture, jamais testé en réel), pas de « traduction automatique de qualité » (la démo n'a pas appelé l'IA).
