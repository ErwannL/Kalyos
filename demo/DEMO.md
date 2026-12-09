# Démo Kalyos : vidéo et captures

La démo rejoue un parcours public puis un parcours admin dans un vrai navigateur, et produit une vidéo (1280×720) ainsi que des captures nommées. Elle réutilise l'infrastructure e2e : faux serveur Ascendrya, base migrée et seedée, compte owner de test, mailer en mémoire, traducteur Localize factice. **Aucun appel externe réel** : Ascendrya, GitHub (webhook signé en local) et Claude (traducteur factice) sont simulés.

## Lancer la démo

En local :

```bash
npm ci
npx playwright install chromium   # une seule fois, si aucun Chromium n'est déjà disponible
npm run demo                      # construit l'application, puis joue la démo
```

Sur GitHub : onglet Actions, workflow « Démo », « Run workflow ». La vidéo et les captures sont jointes à l'exécution (artefact `demo`).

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
| `newsletter-formulaire-rempli`, `newsletter-confirmation-envoyee` | Inscription avec consentement explicite, confirmation par e-mail (double opt-in) |
| `compte-inscription-formulaire`, `compte-joueur-tableau` | Création d'un compte joueur puis son tableau |

Parcours admin :

| Capture | Contenu |
|---|---|
| `admin-connexion-formulaire`, `admin-accueil-apres-connexion` | Connexion et accueil de l'admin |
| `admin-jeux-liste`, `admin-jeux-creation`, `admin-jeux-apres-creation` | Gestion des jeux |
| `admin-pages-liste`, `admin-pages-edition` | Gestion des pages |
| `admin-medias-apres-televersement` | Médias (stockage disque local, pas Blob) |
| `admin-ascendrya-preinscriptions` | Préinscriptions Ascendrya (faux serveur) |
| `admin-crashs-par-version`, `admin-crashs-detail` | Crash reçu via l'endpoint compatible Unreal, classé par version, avec sa pile |
| `admin-tableau-de-bord` | Tableau de bord : joueurs, crashs, releases, préinscriptions |
| `admin-localize-projet-importe`, `admin-localize-confirmation-traduction`, `admin-localize-traduction-factice` | Localize : import CSV, traduction avec le traducteur factice (préfixe `[fr]`, pas de vraie IA) |
| `admin-journal` | Journal des consultations |

## Ce qui ne marche pas encore

- **Aucun test réel** contre GitHub, Discord, Ascendrya ni Vercel Blob : tout est mocké ou stocké sur disque. Les intégrations n'ont été vérifiées que contre ces simulations.
- **Plugin UE5 non compilé** : le SDK/plugin Unreal n'a jamais été compilé ni essayé dans un vrai projet Unreal ; seul l'endpoint REST est testé.
- **CSP absente** : aucune Content-Security-Policy n'est envoyée.
- **Newsletter non liée au compte joueur** : s'inscrire à la newsletter et avoir un compte sont deux choses indépendantes, aucune passerelle entre elles.
- **SMTP à configurer** : la démo utilise un mailer en mémoire ; en production, il faut renseigner un serveur SMTP pour que les e-mails partent.
- La 3D n'apparaît que si le poste de rendu a WebGL ; sur un runner sans GPU, la capture d'accueil sera en mode léger (c'est signalé dans son nom).
