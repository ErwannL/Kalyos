# Démo Kalyos : vidéo et captures

La démo rejoue un parcours public puis un parcours admin dans un vrai navigateur, et produit une vidéo (1280×720) ainsi que des captures nommées. Elle réutilise l'infrastructure e2e : faux serveur Ascendrya, base migrée et seedée, compte owner de test, mailer en mémoire, traducteur Localize factice. **Aucun appel externe réel** : Ascendrya, GitHub (webhook signé en local) et Claude (traducteur factice) sont simulés.

## Lancer la démo

En local :

```bash
npm ci
npx playwright install chromium   # une seule fois, si aucun Chromium n'est déjà disponible
npm run demo                      # construit l'application, puis joue la démo
```

Sur GitHub : la démo tourne à chaque push dans le job `demo` de la CI (`ci.yml`), qui joint la vidéo et les captures (artefact `demo`). Le workflow « Démo » (`demo.yml`) reste disponible en lancement manuel. Le build de ces jobs se fait sans base de données, comme sur un hébergeur.

Pour rendre le résultat visible sans télécharger d'artefact : `npm run demo:publish` copie les captures (PNG optimisés, 1280 px max, moins de 400 Ko) dans `docs/demo/captures/`, la vidéo dans `docs/demo/kalyos-demo.webm` (si moins de 15 Mo) et régénère la galerie [`docs/demo/README.md`](../docs/demo/README.md). Les libellés sont lus dans les dictionnaires `src/i18n` : ne pas les dupliquer en dur dans `demo.spec.ts`.

Sorties dans `demo/out/` (ignoré par git) :

- `NN-<page>-<état>.png` : les captures, numérotées dans l'ordre du parcours ;
- `test-results/**/video.webm` : la vidéo.

La démo utilise le port 3101, le faux Ascendrya sur 3198 et la base `data/demo.db` (recréée à chaque lancement), donc elle ne gêne pas `npm run test:e2e`. Ses specs vivent dans `demo/` et ne sont jamais exécutées par `test:e2e`. Variable utile : `DEMO_SKIP_BUILD=1` saute le build si `.next` est déjà à jour (utilisé par le workflow).

## Ce que montre chaque capture

Parcours public :

| Capture | Contenu |
|---|---|
| `accueil-3d` (ou `accueil-lite-webgl-indisponible`) | Accueil en 3D si WebGL et le FPS le permettent, sinon version légère : le nom indique ce qui s'est réellement affiché |
| `accueil-<mode>-apres-scroll` | Animations au scroll |
| `accueil-mode-degrade-force` | Mode dégradé forcé via `prefers-reduced-motion` : 2D légère, aucun canvas |
| `studio` | Page studio |
| `jeu-ascendrya-changelog` | Page jeu avec changelog issu d'une release GitHub (webhook mocké) et bandeau « Mise à jour disponible » |
| `presse-avant-edition`, `presse-apres-edition` | Espace presse public avant et après édition dans l'admin |
| `site-fr-selecteur-de-langue`, `site-en-*` | Site en anglais (`/en`) via le sélecteur de langue : jeux, page d'un jeu, accueil, newsletter |
| `newsletter-formulaire-rempli`, `newsletter-confirmation-envoyee` | Inscription avec consentement explicite, confirmation par e-mail (double opt-in) |
| `compte-inscription-formulaire`, `compte-joueur-tableau` | Création d'un compte joueur puis son tableau |
| `compte-newsletter-en-attente-de-confirmation` | Abonnement à la newsletter depuis le compte joueur (double opt-in) |

Parcours admin :

| Capture | Contenu |
|---|---|
| `admin-connexion-formulaire`, `admin-accueil-apres-connexion` | Connexion et accueil de l'admin |
| `admin-jeux-liste`, `admin-jeux-creation`, `admin-jeux-apres-creation` | Gestion des jeux |
| `admin-pages-liste`, `admin-pages-edition` | Gestion des pages |
| `admin-medias-apres-televersement` | Médias (stockage disque local, pas Blob) |
| `admin-presse-formulaire` | Admin de l'espace presse |
| `admin-classement-bornes-*`, `jeu-classement-top-10` | Classement avec bornes de score ; l'API refuse les scores hors bornes (422) |
| `admin-ascendrya-preinscriptions` | Préinscriptions Ascendrya (faux serveur) |
| `admin-crashs-par-version`, `admin-crashs-detail` | Crash reçu via l'endpoint compatible Unreal, classé par version, avec sa pile |
| `admin-crashs-suppression-groupe-avant`, `-apres` | Suppression d'un groupe de crashs (owner) |
| `admin-tableau-de-bord` | Tableau de bord : joueurs, crashs, releases, préinscriptions |
| `admin-localize-projet-importe`, `admin-localize-confirmation-traduction`, `admin-localize-traduction-factice` | Localize : import CSV, traduction avec le traducteur factice (préfixe `[fr]`, pas de vraie IA) |
| `admin-journal` | Journal des consultations |
| `admin-en-*` | Admin en anglais (préférence de langue du compte) |

## Ce qui ne marche pas encore

- **Aucun test réel** contre GitHub, Discord, Ascendrya ni Vercel Blob : tout est mocké ou stocké sur disque. Les intégrations n'ont été vérifiées que contre ces simulations.
- **Plugin UE5 non compilé** : le SDK/plugin Unreal n'a jamais été compilé ni essayé dans un vrai projet Unreal ; seul l'endpoint REST est testé.
- **SMTP à configurer** : la démo utilise un mailer en mémoire ; en production, il faut renseigner un serveur SMTP pour que les e-mails partent.
- La 3D n'apparaît que si le poste de rendu a WebGL ; sur un runner sans GPU, la capture d'accueil sera en mode léger (c'est signalé dans son nom).

## Vidéos MP4 (image par image)

`npm run video:demo` (90 à 150 s, dix chapitres) et `npm run video:pub` (25 à 40 s) produisent `docs/demo/kalyos-demo.mp4` et `docs/demo/kalyos-pub.mp4` (1920×1080, 30 i/s constantes, H.264 yuv420p, CRF 20 plafonné en débit, faststart), plus les affiches PNG et les captures clés `docs/demo/pub/`. Ces vidéos remplacent l'ancien enregistrement temps réel (webm), qui saccadait sous rendu logiciel.

- **Temps piloté.** Le moteur (`demo/video/engine.ts`) dessine une image à la fois : le temps est le numéro d'image divisé par 30, jamais l'horloge. Une page lente à charger ou un rendu WebGL logiciel de 300 ms n'abîment donc pas la fluidité.
- **Mode capture.** `?capture=1` n'agit que si le serveur tourne avec `E2E_TEST_ROUTES=1` (jamais en production : sans cette variable, `CaptureBridge` ne fait rien, même avec le paramètre). Il pose `html[data-capture="1"]` (animations et transitions CSS figées), arrête la boucle temps réel du cube et expose `window.__kalyosSetTime(t)` (dessine une image) et `window.__kalyosCapture.setCube({ pos, zoom, mx, my })`. Tests : `src/lib/capture.test.ts`, `src/components/CaptureBridge.test.tsx`, `e2e/capture.spec.ts`.
- **Calque.** Titres, sous-titres, curseur, anneaux de clic, cartons de chapitre et mention « Données de démonstration » sont du HTML/CSS injecté (`demo/video/overlay.ts`), avec Fraunces et JetBrains Mono. Les transitions de la pub (quart de tour de cube) sont jouées dans une page dédiée (`demo/video/transition.ts`).
- **Variables.** `VIDEO_SKIP_BUILD=1` (pas de build), `VIDEO_OUT` (dossier de sortie, `docs/demo` par défaut), `VIDEO_SITE_URL` (adresse de fin de pub, `kalyos.example` par défaut).
- **Contrôle.** `node scripts/video-report.mjs <mp4>...` : durée, taille, cadence constante (ffprobe) et images dupliquées (mpdecimate). Les images dupliquées restantes sont les pauses de lecture de la démo (page fixe).
- **CI.** Workflow manuel `videos.yml` (artefact `videos`, rapport de fluidité inclus). Ports 3111/3112, bases `data/video-*.db`.
