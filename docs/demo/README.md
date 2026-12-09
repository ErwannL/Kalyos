# Démo Kalyos : vidéos et captures

> Fichier généré par `npm run demo:publish` : ne pas l'éditer à la main.

## Vidéos

Deux vidéos MP4 (1920×1080, 30 i/s constantes, H.264) rendues **image par image** : le temps est piloté (mode capture, `?capture=1` avec `E2E_TEST_ROUTES=1`), donc elles restent fluides même si le rendu WebGL logiciel est lent. Les titres, sous-titres, curseur et anneaux de clic sont dessinés en HTML/CSS (identité « Atelier de jeu »). Les données sont simulées : mention « Données de démonstration » permanente dans la démo.

| Vidéo | Pour quoi faire | Fichier |
|---|---|---|
| **Démo guidée** : dix chapitres, un par fonctionnalité, actions lentes et sous-titrées | comprendre le produit | [kalyos-demo.mp4](kalyos-demo.mp4) (131 s, 20,7 Mo) |
| **Pub** : plans courts, caméra dans le cube, transitions en quart de tour, gros titres | donner envie | [kalyos-pub.mp4](kalyos-pub.mp4) (30 s, 9,4 Mo) |

[![Affiche de la démo](kalyos-demo-affiche.png)](kalyos-demo.mp4)

[![Affiche de la pub](kalyos-pub-affiche.png)](kalyos-pub.mp4)

Captures clés de la pub : [01-un-studio](pub/01-un-studio.png) · [02-rotation](pub/02-rotation.png) · [03-des-mondes](pub/03-des-mondes.png) · [04-zoom-dans-la-scene](pub/04-zoom-dans-la-scene.png) · [05-un-seul-compte](pub/05-un-seul-compte.png) · [06-logo-et-adresse](pub/06-logo-et-adresse.png).

**Musique à ajouter au montage** : les vidéos sont livrées sans musique (aucun droit disponible). L'adresse affichée en fin de pub est un espace réservé, `kalyos.example` : à remplacer (`VIDEO_SITE_URL=... npm run video:pub`).

Régénérer : `npm run video:demo` et `npm run video:pub` (plusieurs minutes chacune ; `VIDEO_SKIP_BUILD=1` saute le build), ou le workflow manuel « Vidéos » (`videos.yml`, artefact `videos`). Contrôle de fluidité : `node scripts/video-report.mjs docs/demo/kalyos-demo.mp4 docs/demo/kalyos-pub.mp4` (ffprobe : cadence constante ; mpdecimate : images dupliquées). Détails : [demo/DEMO.md](../../demo/DEMO.md#vidéos-mp4-image-par-image).

## Captures

41 captures d'un parcours public puis d'un parcours admin, rejoués dans un vrai navigateur (1280 px de large). Aucun appel externe réel : Ascendrya (faux serveur), GitHub (webhook signé en local), Claude (traducteur factice) et e-mails (en mémoire). Détails et limites : [demo/DEMO.md](../../demo/DEMO.md).

Pour la régénérer : `npm run demo` puis `npm run demo:publish`. La CI exécute la démo à chaque push (job `demo`, artefact `demo`).

## Parcours public

**Accueil en 3D (Three.js), quand WebGL et le FPS le permettent.** <sub>`01-accueil-3d.png`</sub>

![Accueil en 3D (Three.js), quand WebGL et le FPS le permettent.](captures/01-accueil-3d.png)

**Accueil en 3D, après défilement : animations au scroll.** <sub>`02-accueil-3d-apres-scroll.png`</sub>

![Accueil en 3D, après défilement : animations au scroll.](captures/02-accueil-3d-apres-scroll.png)

**Mode dégradé forcé (prefers-reduced-motion) : 2D légère, aucun canvas.** <sub>`03-accueil-mode-degrade-force.png`</sub>

![Mode dégradé forcé (prefers-reduced-motion) : 2D légère, aucun canvas.](captures/03-accueil-mode-degrade-force.png)

**Page du studio.** <sub>`04-studio.png`</sub>

![Page du studio.](captures/04-studio.png)

**Page d'un jeu : changelog issu d'une release GitHub (webhook simulé) et bandeau « Mise à jour disponible ».** <sub>`05-jeu-ascendrya-changelog.png`</sub>

![Page d'un jeu : changelog issu d'une release GitHub (webhook simulé) et bandeau « Mise à jour disponible ».](captures/05-jeu-ascendrya-changelog.png)

**Espace presse public (/presse), avant édition : contact « À compléter », pas de kit.** <sub>`06-presse-avant-edition.png`</sub>

![Espace presse public (/presse), avant édition : contact « À compléter », pas de kit.](captures/06-presse-avant-edition.png)

**Site en français : le sélecteur de langue propose « English ».** <sub>`07-site-fr-selecteur-de-langue.png`</sub>

![Site en français : le sélecteur de langue propose « English ».](captures/07-site-fr-selecteur-de-langue.png)

**Site en anglais (/en/jeux) après un clic sur le sélecteur de langue.** <sub>`08-site-en-jeux.png`</sub>

![Site en anglais (/en/jeux) après un clic sur le sélecteur de langue.](captures/08-site-en-jeux.png)

**Page d'un jeu en anglais, avec le changelog et le bandeau de mise à jour.** <sub>`09-site-en-jeu-ascendrya.png`</sub>

![Page d'un jeu en anglais, avec le changelog et le bandeau de mise à jour.](captures/09-site-en-jeu-ascendrya.png)

**Accueil du site en anglais (/en).** <sub>`10-site-en-accueil.png`</sub>

![Accueil du site en anglais (/en).](captures/10-site-en-accueil.png)

**Inscription à la newsletter en anglais : confirmation par e-mail (double opt-in).** <sub>`11-site-en-newsletter-confirmation.png`</sub>

![Inscription à la newsletter en anglais : confirmation par e-mail (double opt-in).](captures/11-site-en-newsletter-confirmation.png)

**Newsletter du studio : adresse et consentement explicite (case jamais pré-cochée).** <sub>`12-newsletter-formulaire-rempli.png`</sub>

![Newsletter du studio : adresse et consentement explicite (case jamais pré-cochée).](captures/12-newsletter-formulaire-rempli.png)

**Newsletter : e-mail de confirmation envoyé.** <sub>`13-newsletter-confirmation-envoyee.png`</sub>

![Newsletter : e-mail de confirmation envoyé.](captures/13-newsletter-confirmation-envoyee.png)

**Création d'un compte joueur Kalyos.** <sub>`14-compte-inscription-formulaire.png`</sub>

![Création d'un compte joueur Kalyos.](captures/14-compte-inscription-formulaire.png)

**Tableau du compte joueur.** <sub>`15-compte-joueur-tableau.png`</sub>

![Tableau du compte joueur.](captures/15-compte-joueur-tableau.png)

**Newsletter depuis le compte joueur : abonnement en attente de confirmation par e-mail.** <sub>`16-compte-newsletter-en-attente-de-confirmation.png`</sub>

![Newsletter depuis le compte joueur : abonnement en attente de confirmation par e-mail.](captures/16-compte-newsletter-en-attente-de-confirmation.png)

**Espace presse public après édition dans l'admin : présentation, contact, jeux présentés et kit de presse à télécharger.** <sub>`25-presse-apres-edition.png`</sub>

![Espace presse public après édition dans l'admin : présentation, contact, jeux présentés et kit de presse à télécharger.](captures/25-presse-apres-edition.png)

## Parcours admin

**Accueil de l'admin après connexion.** <sub>`17-admin-accueil-apres-connexion.png`</sub>

![Accueil de l'admin après connexion.](captures/17-admin-accueil-apres-connexion.png)

**Admin : liste des jeux.** <sub>`18-admin-jeux-liste.png`</sub>

![Admin : liste des jeux.](captures/18-admin-jeux-liste.png)

**Admin : création d'un jeu.** <sub>`19-admin-jeux-creation.png`</sub>

![Admin : création d'un jeu.](captures/19-admin-jeux-creation.png)

**Admin : le jeu créé apparaît dans la liste.** <sub>`20-admin-jeux-apres-creation.png`</sub>

![Admin : le jeu créé apparaît dans la liste.](captures/20-admin-jeux-apres-creation.png)

**Admin : liste des pages éditoriales.** <sub>`21-admin-pages-liste.png`</sub>

![Admin : liste des pages éditoriales.](captures/21-admin-pages-liste.png)

**Admin : édition d'une page.** <sub>`22-admin-pages-edition.png`</sub>

![Admin : édition d'une page.](captures/22-admin-pages-edition.png)

**Admin : médias, après le téléversement d'une image.** <sub>`23-admin-medias-apres-televersement.png`</sub>

![Admin : médias, après le téléversement d'une image.](captures/23-admin-medias-apres-televersement.png)

**Admin : formulaire de l'espace presse (présentation, contact, jeux, médias du kit).** <sub>`24-admin-presse-formulaire.png`</sub>

![Admin : formulaire de l'espace presse (présentation, contact, jeux, médias du kit).](captures/24-admin-presse-formulaire.png)

**Admin : préinscriptions Ascendrya (faux serveur).** <sub>`26-admin-ascendrya-preinscriptions.png`</sub>

![Admin : préinscriptions Ascendrya (faux serveur).](captures/26-admin-ascendrya-preinscriptions.png)

**Admin : création d'un classement avec ses bornes de score (minimum et maximum).** <sub>`27-admin-classement-bornes-formulaire.png`</sub>

![Admin : création d'un classement avec ses bornes de score (minimum et maximum).](captures/27-admin-classement-bornes-formulaire.png)

**Admin : le classement enregistré affiche ses bornes de score.** <sub>`28-admin-classement-bornes-enregistrees.png`</sub>

![Admin : le classement enregistré affiche ses bornes de score.](captures/28-admin-classement-bornes-enregistrees.png)

**Page du jeu : top 10 public ; les scores hors bornes ont été refusés par l'API (422).** <sub>`29-jeu-classement-top-10.png`</sub>

![Page du jeu : top 10 public ; les scores hors bornes ont été refusés par l'API (422).](captures/29-jeu-classement-top-10.png)

**Admin : deux groupes de crashs reçus via l'endpoint compatible Unreal, classés par version.** <sub>`30-admin-crashs-par-version.png`</sub>

![Admin : deux groupes de crashs reçus via l'endpoint compatible Unreal, classés par version.](captures/30-admin-crashs-par-version.png)

**Admin : détail d'un groupe de crashs, avec sa pile.** <sub>`31-admin-crashs-detail.png`</sub>

![Admin : détail d'un groupe de crashs, avec sa pile.](captures/31-admin-crashs-detail.png)

**Admin : suppression d'un groupe de crashs (réservée à l'owner), avant le clic.** <sub>`32-admin-crashs-suppression-groupe-avant.png`</sub>

![Admin : suppression d'un groupe de crashs (réservée à l'owner), avant le clic.](captures/32-admin-crashs-suppression-groupe-avant.png)

**Admin : après suppression, le groupe et ses rapports ont disparu.** <sub>`33-admin-crashs-suppression-groupe-apres.png`</sub>

![Admin : après suppression, le groupe et ses rapports ont disparu.](captures/33-admin-crashs-suppression-groupe-apres.png)

**Admin : tableau de bord (joueurs, crashs, releases, préinscriptions).** <sub>`34-admin-tableau-de-bord.png`</sub>

![Admin : tableau de bord (joueurs, crashs, releases, préinscriptions).](captures/34-admin-tableau-de-bord.png)

**Localize : projet créé et fichier CSV importé.** <sub>`35-admin-localize-projet-importe.png`</sub>

![Localize : projet créé et fichier CSV importé.](captures/35-admin-localize-projet-importe.png)

**Localize : confirmation de la traduction IA (estimation de coût).** <sub>`36-admin-localize-confirmation-traduction.png`</sub>

![Localize : confirmation de la traduction IA (estimation de coût).](captures/36-admin-localize-confirmation-traduction.png)

**Localize : entrées traduites (traducteur factice, préfixe [fr], pas de vraie IA).** <sub>`37-admin-localize-traduction-factice.png`</sub>

![Localize : entrées traduites (traducteur factice, préfixe [fr], pas de vraie IA).](captures/37-admin-localize-traduction-factice.png)

**Admin : journal des consultations de données personnelles.** <sub>`38-admin-journal.png`</sub>

![Admin : journal des consultations de données personnelles.](captures/38-admin-journal.png)

**Admin en anglais : tableau de bord après choix de la langue dans la préférence du compte.** <sub>`39-admin-en-tableau-de-bord.png`</sub>

![Admin en anglais : tableau de bord après choix de la langue dans la préférence du compte.](captures/39-admin-en-tableau-de-bord.png)

**Admin en anglais : liste des jeux.** <sub>`40-admin-en-jeux.png`</sub>

![Admin en anglais : liste des jeux.](captures/40-admin-en-jeux.png)

**Admin en anglais : crashs.** <sub>`41-admin-en-crashs.png`</sub>

![Admin en anglais : crashs.](captures/41-admin-en-crashs.png)

