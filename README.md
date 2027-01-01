# Kalyos

**[Remise du chantier : ce qui est livré, ce qui ne marche pas, ce qui n'a jamais été essayé en réel](docs/REMISE.md)**

**[Checklist de mise en service (à cocher, avec un contrôle par étape)](docs/MISE_EN_SERVICE_CHECKLIST.md)**

**[Voir les vidéos (démo guidée et pub) et les captures](docs/demo/README.md)**

Site du studio Kalyos : vitrine publique (Next.js, App Router, TypeScript strict, Three.js, bascule automatique entre le mode `3d` et le mode `lite`
sans WebGL, FPS < 30 ou `prefers-reduced-motion`), admin centrale (jeux, pages, médias, presse, crashs, abonnements, Localize), plateforme joueurs,
liaisons GitHub et Ascendrya, bot Discord. Site public en français (racine) et en anglais (`/en`).

**Guide d'utilisation pour les membres du studio** (pas pour les développeurs) : [`docs/guide/`](docs/guide/README.md).
Autres documents : [API v1](docs/api-v1.md), [audit de phase 2](docs/audit-phase2.md), [démo](demo/DEMO.md), [script de présentation](docs/video/script-presentation.md).

## Sommaire

- [Installation](#installation) · [Scripts](#scripts)
- [Structure du site](#structure-du-site-lot-2) · [Internationalisation](#internationalisation-du-site-public-carte-273-lot-1)
- [Admin et authentification](#admin-et-authentification-carte-199-partie-1) · [Contenu et CRUD](#contenu-et-crud-carte-199-partie-2)
- [Plateforme joueurs](#plateforme-joueurs-carte-202-partie-1) · [Compte unique](#compte-unique-kalyos--jeux) · [Crash reports et télémétrie](#crash-reports-et-télémétrie-carte-203)
- [Variables d'environnement](#variables-denvironnement) · [Déploiement](#déploiement) · [Mise en service (pour Erwann)](#mise-en-service-pour-erwann)
- [Recette](#recette-avant-mise-en-service-carte-229) · [CSP](#content-security-policy) · [CI](#ci)
- [Liaison Ascendrya](#liaison-ascendrya-carte-201) · [Liaison GitHub](#liaison-github-carte-200) · [Tableau de bord](#tableau-de-bord-admin-admin-carte-204)
- [Bot Discord](#bot-discord-carte-205) · [Newsletter](#newsletter-et-préinscriptions-carte-207) · [Journal et mentions légales](#journal-des-consultations-et-mentions-légales-carte-228)
- [Kalyos Localize](#kalyos-localize-carte-206) · [Assistants IA](#assistants-ia) · [Onboarding](#onboarding-intelligent-chapitre-3)

## Installation

Prérequis : Node.js 22 ou plus, npm.

```bash
npm ci                     # lance aussi `postinstall` (copie figée de @manga/series-memory)
cp .env.example .env.local # puis décommenter et remplir ce dont vous avez besoin (rien n'est obligatoire en local)
npm run db:migrate         # crée data/kalyos.db (le dossier data/ est créé tout seul) et applique le schéma
npm run db:seed            # jeux et pages initiaux
ADMIN_PASSWORD='<12 caractères minimum>' npm run admin:create -- --email vous@exemple.fr --name "Vous" --role owner
npm run dev                # http://localhost:3000
```

Sans migration, la base est vide et les pages qui la lisent échouent : lancer `db:migrate` avant le premier `dev` ou `start`.
Les scripts `db:*`, `admin:create`, `subscriptions:purge` et `discord:register` lisent `.env.local` (`tsx --env-file-if-exists=.env.local`) ;
une variable déjà exportée dans le shell prend le pas sur le fichier. `next dev` et `next start` lisent aussi `.env.local`.
`ADMIN_PASSWORD` peut rester dans `.env.local` en local, mais pas sur Vercel.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm start` | Sert le build de production (port 3000 ; autre port : `npx next start -p 3200`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript (`tsc --noEmit`) |
| `npm test` | Tests unitaires (Vitest, jsdom) |
| `npm run db:generate` | Génère une migration drizzle-kit après modification de `src/db/schema.ts` |
| `npm run db:migrate` | Applique les migrations (`drizzle/`) sur `DATABASE_URL` |
| `npm run db:seed` | Insère jeux et pages initiaux (idempotent : ne modifie jamais une ligne existante) |
| `npm run admin:create -- --email … --name … --role owner\|editor` | Crée un compte (mot de passe dans `ADMIN_PASSWORD`) |
| `npm run subscriptions:purge` | (purge aussi faite par le cron et à chaque inscription) Supprime les inscriptions newsletter non confirmées depuis plus de 7 jours (à planifier quotidiennement) |
| `npm run discord:register` | Enregistre les commandes slash Discord (`DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` facultatif) |
| `npm run crash:sample [-- fichier.cr1]` | Écrit une archive de crash CR1 factice (`crash-test.cr1`) pour tester l'ingestion avec `curl --data-binary` (sans moteur Unreal) |
| `npm run test:e2e` | Tests end-to-end (Playwright, build + serveur sur le port 3100) |
| `npm run video:demo` · `npm run video:pub` | Vidéos MP4 rendues image par image dans `docs/demo/` (voir [`docs/demo/README.md`](docs/demo/README.md)) |
| `npm run demo` | Démo filmée : vidéo et captures dans `demo/out/` (voir [`demo/DEMO.md`](demo/DEMO.md)) |
| `npm run demo:assistant` | Démo filmée de l'assistant IA (modèle factice, ports 3105 et 3195) : captures et vidéos dans `demo/out/assistant/` (voir [`docs/demo/assistant/DEMO.md`](docs/demo/assistant/DEMO.md)) |
| `npm run demo:assistant:publish` | Copie les captures et assemble la vidéo MP4 de la démo de l'assistant dans `docs/demo/assistant/` (ffmpeg requis) |
| `npm run eval:agents -- --agent user` | Évalue l'assistant sur le vrai modèle (`evals/user.json`, 57 cas ; clé d'API requise ; options `--only`, `--max-cost-usd`, `--concurrency`) |
| `npm run vendor:build` | Compile la copie figée de `@manga/series-memory` (lancé par `postinstall`) |
| `npm run vendor:series-memory -- <sha> <clone>` | Met à jour cette copie (voir « Copie figée ») |

Pour les tests e2e en local, installer Chromium une fois : `npx playwright install chromium`
(la configuration utilise `/opt/pw-browsers/chromium` s'il existe).

## Structure du site (lot 2)

| Route | Contenu |
|---|---|
| `/` | Cube de présentation (scène Three.js en mode `3d`, sections empilées en mode `lite`) : studio, jeux, presse, newsletter |
| `/studio` | Page du studio |
| `/jeux` | Tous les jeux, rangés par dossier de l'accueil ; recherche et filtres à partir de 10 jeux (`src/lib/content/game-filter.ts`) |
| `/jeux/[slug]` | Fiche d'un jeu : bouton vers son site (`externalUrl`), bande-annonce (`src/content/game-trailers.ts`, fichiers dans `public/videos`), infos pratiques (`src/content/game-facts.ts`), version (`src/lib/game-updates`), classements. Slug inconnu ou non publié : redirection vers `/jeux` |
| `/[slug]` | Pages éditoriales publiées (`studio`, `mentions-legales`, `confidentialite`, pages créées dans l'admin) |
| `/media/[key]` | Fichiers téléversés (voir « Médias ») |
| `/presse` | Espace presse (studio, jeux, kit de presse, contact), réglé dans `/admin/presse` |
| `/nordlys` | Page de téléchargement de NORDLYS, tenue par Akan dans `Axolot691/nordlys-jeu` et relue toutes les 5 minutes (`src/lib/hosted-page`) : une nouvelle version y arrive sans rien faire ici |
| `/compte/*`, `/abonnement/*` | Compte joueur ; confirmation et désinscription de la newsletter |
| `/en/...` | Version anglaise du site public (voir « Internationalisation ») |

**Aperçu des liens partagés** : la description et l'image `/og-image.png` (1200×630, dessinée par `next/og`) montrent les mêmes
éléments que l'accueil, sans rien à écrire à la main. L'adresse de l'image porte l'empreinte de son contenu (`?v=`, plus `lang=en`),
ce qui force Discord à la redemander quand il change ; un message déjà posté peut garder l'aperçu que Discord a mis en cache.
Le domaine affiché vient de `SITE_URL`. Après un changement du dessin, augmenter `DESIGN_VERSION` (`src/lib/share/preview.ts`).

- Données : la base (voir « Contenu et CRUD »). `src/content/games.ts` et `src/content/seed-pages.ts` ne sont
  plus que la source du seed. Projets réels : Ascendrya (projet 1), Lumiraw (projet 2), Ghostline (projet 3, code dans `jeux/ghostline`),
  Deep Sweep (projet 4, code dans le dépôt `ErwannL/deep-sweep`), Octorail (projet 5, à télécharger pour Windows) et Tuer Hier (projet 6),
  tous quatre servis par `deploy/games/`, NORDLYS (projet 7, le jeu d'Akan, sa page de téléchargement servie par Kalyos à `/nordlys`)
  et Ricochet (projet 8, le jeu de tir de Pierre, annoncé par une carte provisoire (`placeholder`) sans lien jusqu'à sa mise en ligne).
  L'accueil montre 6 éléments au plus par niveau : Lumiraw est rangé dans le dossier « Outils », Ghostline et NORDLYS sont rangés dans le dossier « Jeux de voitures », Tuer Hier et
  Ricochet dans « Jeux de tir ». Aucun jeu n'est « En projet » : aucune préinscription de jeu n'est ouverte tant qu'un jeu n'a pas ce
  statut dans l'admin.
- Cube Kalyos (accueil) : `src/components/CubeHome.tsx` (HUD, contenu HTML réel) et `src/components/CubeScene.tsx`
  (Three.js, chargé via `next/dynamic` avec `ssr: false` uniquement en mode `3d`). Cinq faces (logo, studio, jeux,
  presse, newsletter) pilotées par le scroll, puis zoom dans le cube et scène intérieure avec les jeux. Kalyos n'est que
  le cube de présentation : chaque jeu ou projet renvoie directement à son propre site (`externalUrl`, ex. Ascendrya :
  https://ascendrya.com) ; un projet sans site est affiché sans lien. Cliquer une face (cube au repos) déclenche son
  appel à l'action. Gestes (`src/lib/cube/gesture.ts`) : un geste = une face (molette et trackpad accumulés sur 200 ms,
  seuil 8 px, `deltaMode` ligne et page convertis, inertie absorbée ; swipe tactile de 30 px ; flèches et Page
  précédente/suivante au clavier) ; aux bords, le défilement natif reprend. Rendu à la
  demande, DPR plafonné à 1,75, bascule en `lite` sous 30 fps pendant 2 s. Logique pure dans `src/lib/cube/`.
  `?render=3d` force le mode 3D (sans mesure de FPS), `?render=lite` force le mode dégradé. Les couleurs viennent des
  variables CSS `--color-*` (repli encre / os / vermillon / phosphore).
- Transitions de page en cube : `src/components/PageTransitions.tsx` (API View Transitions, sinon animation CSS 3D,
  560 ms, désactivée en `prefers-reduced-motion`) ; styles dans `src/components/cube.css`.
- Animations au scroll : `src/lib/reveal.ts` + `src/components/Reveal.tsx` (IntersectionObserver,
  désactivées en `prefers-reduced-motion`, contenu visible sans JS).

### Performance (Lighthouse)

Mesure locale en mode dégradé (`next start`, Chromium headless avec `--disable-webgl --disable-3d-apis`,
preset mobile par défaut) : performance **97** au lot 2, puis **96** à la recette (carte 229 : Lighthouse 12.8.2, FCP 0,8 s, LCP 2,4 s,
TBT 180 ms, CLS 0). Le job CI `lighthouse` rejoue cette mesure sur `/` à chaque push et échoue sous 80
(`scripts/lighthouse-check.mjs`). Commande :

```bash
CHROME_PATH=/opt/pw-browsers/chromium npx lighthouse http://localhost:3000 \
  --chrome-flags="--headless --no-sandbox --disable-webgl --disable-3d-apis" --only-categories=performance
```

## Internationalisation du site public (carte 273, lot 1)

- **URL** : le français reste à la racine (aucun changement), l'anglais est sous `/en` (`/en/studio`, `/en/compte`…).
  `src/proxy.ts` réécrit `/en/...` vers la route sans préfixe et pose les en-têtes `x-lang` / `x-path` (toujours écrasés : un client
  ne choisit pas la langue). `/en/admin`, `/en/api` et `/en/media` renvoient (307) vers la version sans préfixe : l'admin garde sa langue (préférence du compte staff, voir ci-dessous).
  Le matcher du proxy couvre `/en` (préchargements compris), donc la CSP et son nonce s'appliquent à l'identique.
- **Dictionnaires** : `src/i18n/fr.ts` est la référence ; `src/i18n/en.ts` est typé `Dictionary` (forme de `fr.ts`) : une clé
  manquante ou en trop fait échouer `npm run typecheck`. Les pages lisent la langue avec `getT()` (`src/i18n/server.ts`) ;
  les composants clients reçoivent `lang` en prop. Pour ajouter un texte : l'ajouter dans `fr.ts` puis `en.ts`.
- **Test anti texte en dur** : `src/i18n/no-hardcoded-text.test.ts` analyse les composants et pages (public **et admin** : `app/admin/**`,
  `forbidden.tsx`, `components/charts`, actions et route handlers d'admin ; hors `api` et `media`) et échoue sur du texte JSX, un attribut
  `aria-label`/`alt`/`title`… littéral, ou une chaîne qui ressemble à du français. Heuristique : `src/i18n/hardcoded-text.ts` ; exceptions
  justifiées dans `ALLOWED_STRINGS`.
- **Sélecteur et suggestion** : lien dans l'en-tête (`<html lang>`, `hreflang` et `rel=canonical` corrects, `x-default` = français).
  `Accept-Language` ne sert qu'à SUGGÉRER (bandeau discret, sous l'en-tête), jamais à rediriger. Le choix (clic sur le sélecteur,
  sur le bandeau ou « Non merci ») est mémorisé dans le cookie fonctionnel `kalyos_lang` (`fr` ou `en`, 1 an, `SameSite=Lax`, posé par
  le navigateur, aucune donnée personnelle) : exempté de consentement (préférence demandée par l'utilisateur). La politique de
  confidentialité ne liste pas les cookies, donc elle n'a pas été modifiée.
- **Contenu saisi dans l'admin** (pages, jeux, changelog, presse) : non traduit, affiché tel quel sur `/en` avec l'avis
  « Content available in French only. » (et `lang="fr"` sur le texte). Les liens internes de ce contenu gardent le préfixe `/en`.
- **Textes légaux** (`mentions-legales`, `confidentialite`, `cgu`, `cgv`, voir `LEGAL_SLUGS`) : français seulement ; `/en/...` affiche
  l'original avec un avis et un lien vers la page française (canonical vers la version française).
- **Consentement** : la version anglaise du texte de la case est un texte distinct ; la version enregistrée porte le suffixe `-en`
  (`consentVersion`).
- **Admin en anglais (lot 2)** : la langue est une préférence de l'utilisateur staff (colonne `users.locale`, `fr` par défaut), modifiable
  depuis le tableau de bord (formulaire « Langue de l'interface », action `setLocaleAction`, gardée par `requireUser`). Pas de préfixe
  `/en/admin` : `/en/admin` redirige toujours vers `/admin`. Sous `/admin`, `getLang()` (`src/i18n/server.ts`) renvoie cette préférence
  (sans session : cookie `kalyos_lang`, sinon français). Textes dans `src/i18n/admin-fr.ts` / `admin-en.ts` (espace de noms `admin.*`,
  même contrat de parité). Les composants clients reçoivent `lang` en prop. Les messages de la couche métier (français, partagés avec
  l'API) passent par `localizeAdminMessage` : connus = traduits, inconnus = message générique. Les libellés d'action du journal d'audit
  sont traduits ; les données (noms de jeux, clés, crashs, contenu éditorial) ne le sont jamais.
- **E-mails transactionnels** : la langue est enregistrée à l'inscription (`subscriptions.locale`, `fr` pour les lignes existantes) ; le
  e-mail de confirmation part dans cette langue (`email.*`). Un nouvel envoi dans l'autre langue met la ligne à jour. Les URL et les
  en-têtes `List-Unsubscribe` ne changent pas.
- Lighthouse (mode dégradé, mobile) : `/en` 98/100.

## Admin et authentification (carte 199, partie 1)

- Base : Drizzle ORM + libSQL. Dev : fichier `data/kalyos.db` (ignoré par git, créé automatiquement) ;
  prod : base Turso via `DATABASE_URL` (`libsql://…`) + `DATABASE_AUTH_TOKEN`. Tests unitaires : base en mémoire.
- Tables : `users` (rôle `owner` | `editor`), `sessions` (id = SHA-256 du jeton), `login_attempts` (rate limiting).
- Mots de passe : argon2id (`@node-rs/argon2`). Session : jeton aléatoire de 32 octets dans le cookie
  `kalyos_session` (HttpOnly, Secure en production, SameSite=Lax, Path=/, 7 jours) ; seul son hash est en base.
- Login : `POST /api/auth/login` (contrôle de l'en-tête Origin), 5 échecs / 15 min par e-mail et par IP -> 429.
  La limite par IP n'est active que si `TRUST_PROXY_HEADER` vaut `x-real-ip` (Vercel) ou `x-forwarded-for`
  (entrée la plus à droite, ajoutée par le proxy de confiance) ; vide, seule la limite par e-mail s'applique
  (avertissement au démarrage en production).
- Contrôle d'accès côté serveur : `requireUser()` / `requireRole('owner')` (`src/lib/auth/guards.ts`) dans chaque
  page et Server Action. Sans session, `/admin/*` redirige vers `/admin/connexion` ; un rôle insuffisant donne un 403.
  CSRF : Server Actions (vérification d'origine de Next) et vérification d'Origin sur le route handler.
- Pages : `/admin/connexion`, `/admin` (tableau de bord, déconnexion), `/admin/utilisateurs` (owner : liste + création).

### Premier déploiement

```bash
export DATABASE_URL=… DATABASE_AUTH_TOKEN=…
npm run db:migrate
npm run db:seed   # jeux et pages initiaux (idempotent)
ADMIN_PASSWORD='<mot de passe >= 12 caractères>' npm run admin:create -- --email erwann@… --name "Erwann" --role owner
```

Répéter pour Pierre et Akan (un mot de passe par compte, jamais en argument ni committé).

## Contenu et CRUD (carte 199, partie 2)

- Tables : `games`, `pages`, `media` (migration `drizzle/0001_*`). Le seed (`npm run db:seed`) crée Ascendrya,
  Lumiraw, Ghostline, Deep Sweep, Octorail, Tuer Hier, NORDLYS, Ricochet (avec les dossiers « Outils », « Jeux de voitures » et « Jeux de tir », table `game_folders`) et les pages `studio`, `mentions-legales`, `confidentialite`.
- Couche de lecture : `src/lib/content/` (`games.ts`, `pages.ts` pour les requêtes, `public.ts` pour la vitrine,
  `validation.ts` pour les schémas zod). Les pages publiques sont rendues à la demande (le layout racine
  lit les en-têtes de la requête : nonce CSP, langue) : ni `revalidate`, ni `generateStaticParams`, sinon une page
  générée à la demande échoue en 500 (`DYNAMIC_SERVER_USAGE`) quand le build s'est fait sans base. Le build n'exige
  pas de base ; si elle est vide ou inaccessible, les lectures renvoient une valeur vide. Chaque Server Action admin
  appelle `revalidatePath`.
- Markdown (descriptions de jeux, pages) : `react-markdown` sans `rehype-raw` ; le HTML brut est affiché
  comme texte et les liens `javascript:` sont neutralisés.
- Admin : `/admin/jeux` (créer, éditer, publier/dépublier, réordonner, supprimer), `/admin/pages`,
  `/admin/medias` (téléverser, texte alternatif, copier l'URL, supprimer). `editor` et `owner` créent et éditent ;
  la suppression est réservée à `owner` (`requireRole("owner")` dans l'action, bouton masqué pour les éditeurs).
  Toutes les actions : garde `requireUser`/`requireRole` + validation zod (slug `^[a-z0-9-]+$`, couleur `#rrggbb`,
  URL `https://`).

### Médias

- Interface `MediaStorage` (`put`, `delete`, `url`) dans `src/lib/media/storage.ts`. Implémentation `LocalStorage` :
  dossier `UPLOAD_DIR` (défaut `data/uploads`), servi par `/media/[key]` (Content-Type d'après l'extension de la clé,
  `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`).
- Upload : PNG, JPEG, WebP, AVIF uniquement, vérifiés par octets magiques (l'extension et le type client sont
  ignorés ; SVG refusé), 5 Mo maximum, nom de stockage aléatoire (32 hex). Limite des Server Actions portée à 6 Mo.
- Production sur Vercel : le disque n'est pas persistant. Avec `BLOB_READ_WRITE_TOKEN`, `BlobStorage` (Vercel Blob) remplace
  automatiquement `LocalStorage` (voir « Mise en service »).

## Plateforme joueurs (carte 202, partie 1)

Compte Kalyos unique pour les joueurs, séparé du staff (tables `players`, `player_sessions`, `api_tokens`, migration `drizzle/0003_*`).

- Web : `/compte/inscription` (e-mail, pseudo de connexion, mot de passe >= 12, case de consentement non pré-cochée + lien vers
  `/confidentialite` ; consentement daté et versionné), `/compte/connexion`, `/compte` (profil, jeux liés, déconnexion,
  export, suppression). Tout passe par des Server Actions validées par zod. Cookie `kalyos_player` (HttpOnly,
  SameSite=Lax, Secure en production, 7 jours), distinct de `kalyos_session`. Mots de passe argon2id, e-mail normalisé
  (minuscules) donc unique sans tenir compte de la casse.
- Rate limiting (table `login_attempts`, clés préfixées `player-…`) : 5 échecs / 15 min par e-mail (et par IP si
  `TRUST_PROXY_HEADER` est défini) pour la connexion web et l'API ; 10 inscriptions / 15 min par IP (100 en tout sans IP) ;
  5 échecs de confirmation de mot de passe pour la suppression.
- RGPD : `/compte/export` télécharge un JSON de toutes les données du joueur (sans secret). La suppression, confirmée par
  mot de passe, efface réellement le joueur, ses sessions et ses jetons d'API (donc révoqués) ; la colonne `deleted_at`
  est un garde-fou (un joueur marqué ne peut ni se connecter ni utiliser de jeton).
- API REST v1 pour les jeux (Unreal) : `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/me`, jeton
  Bearer opaque de 30 jours (seul son SHA-256 est stocké). Voir [`docs/api-v1.md`](docs/api-v1.md) et
  [`openapi/v1.yaml`](openapi/v1.yaml) ; un test unitaire vérifie que chaque route de `src/app/api/v1` y figure.
  Pour les prochaines routes : `withApi` + `requirePlayerToken(req, game?)` dans `src/lib/api/v1.ts`. Pas de CORS.

## Compte unique (Kalyos ↔ jeux)

Un seul compte Kalyos pour tous les jeux du studio (contrat du 11 décembre 2026). Kalyos est le fournisseur d'identité ;
chaque jeu garde ses sessions et ses sauvegardes et appelle Kalyos **de serveur à serveur**, en local sur le serveur games.

- Modèle (migration `drizzle/0016_compte_unique.sql`) : `players.email` facultatif (unique si présent),
  `players.username` (pseudo de connexion, `^[A-Za-z0-9_-]{3,20}$`, `joueurNNNNNN` réservé, unique sans casse),
  `players.email_verified_at` (toujours NULL : aucune adresse n'est marquée vérifiée), table `player_links`
  (joueur ↔ identifiant dans un jeu, uniques (jeu, identifiant) et (joueur, jeu)).
- Connexion web et API v1 par e-mail **ou** pseudo. Les hash `scrypt$N$sel$clé` repris d'Ascendrya sont acceptés et
  réécrits en argon2id à la première connexion réussie. L'inscription web ne rattache aucun abonnement existant
  (adresse non vérifiée) ; l'import relie une préinscription au joueur qui a déjà cette adresse.
- API interne `POST /api/internal/identity/{verify,register,link,unlink,rename,import}`, JSON,
  `Authorization: Bearer <IDENTITY_API_SECRET>` (comparaison à temps constant ; secret absent : 503 `not_configured`,
  faux : 401 `unauthorized`). `verify` partage le rate limit de la connexion (5 échecs / 15 min par identifiant).
  Hors CSP (matcher du proxy) et bloquée côté Internet par Caddy (`deploy/games/kalyos-funnel.caddy` répond 404).
- Suppression d'un compte lié à Ascendrya : Kalyos appelle d'abord
  `POST {ASCENDRYA_INTERNAL_URL}/api/internal/kalyos/player-deleted` ; si l'appel échoue, rien n'est supprimé et le
  joueur voit un message clair.
- Mise en service : définir `IDENTITY_API_SECRET` et `ASCENDRYA_INTERNAL_URL` dans le `.env` de Kalyos, la même valeur
  de secret dans `KALYOS_IDENTITY_SECRET` côté Ascendrya, appliquer la migration (`npm run db:migrate`), puis lancer
  l'import côté Ascendrya (`tools/kalyos-import.mjs --dry-run` d'abord).

## Plateforme joueurs (carte 202, partie 2) : données de jeu

Migration `drizzle/0004_*` : `cloud_saves`, `achievements`, `player_achievements`, `leaderboards`, `leaderboard_scores`
(suppression en cascade avec le joueur ou le jeu ; incluses dans l'export RGPD).

- API (toutes sous `/api/v1/games/{slug}/`, jeton du jeu exigé, sinon 403 `forbidden_game`) : sauvegardes cloud
  (10 emplacements, 1 Mo, concurrence optimiste par `version`, 409 `conflict`), succès (déblocage idempotent, succès
  cachés masqués), classements (meilleur score selon l'ordre `desc`/`asc`, rang, `around_me`, 30 scores/min/joueur, bornes min/max réglables par classement : 422 `score_out_of_range` hors bornes ; défaut 0 à 1 000 000 000). Écritures de sauvegarde limitées à `SAVE_WRITE_LIMIT_PER_MIN` (défaut 30) par minute, joueur et jeu.
  Détails dans [`docs/api-v1.md`](docs/api-v1.md) et [`openapi/v1.yaml`](openapi/v1.yaml).
- Admin : `/admin/jeux/{id}/succes` et `/admin/jeux/{id}/classements` (créer, éditer ; supprimer : owner seulement).
- Lecture via l'API (`/api/v1/games/{slug}/leaderboards/...`) et sur la fiche du jeu (`/jeux/{slug}`).
- SDK Unreal Engine 5 : [`sdk/unreal/KalyosSDK/`](sdk/unreal/KalyosSDK/README.md) (non compilé dans ce dépôt).

## Crash reports et télémétrie (carte 203)

Migration `drizzle/0005_*` : `crash_ingest_keys`, `crash_groups`, `crash_reports`, `telemetry_daily`.

- **Endpoint Unreal** : `POST /api/crash/unreal/{gameSlug}?AppVersion=…&key=…` (ou clé dans le chemin :
  `/api/crash/unreal/{gameSlug}/{key}`). Corps : archive « CR1 » du Crash Reporter (magic `CR1`, en-tête, flux zlib de
  fichiers : `CrashContext.runtime-xml`, logs, minidump). Parseur borné (`src/lib/crash/cr1.ts`) : 20 Mo compressés,
  100 Mo décompressés (arrêt dès dépassement), 32 fichiers, noms assainis. `CrashContext.runtime-xml` est lu par un parseur
  minimal sans DTD ni entité (un document avec `<!DOCTYPE`/`<!ENTITY` est refusé). Détails des statuts dans
  [`docs/api-v1.md`](docs/api-v1.md).
- **Clé d'ingestion par jeu** (table dédiée, comparaison à temps constant) : générée et renouvelée par un owner dans
  `/admin/jeux/{id}`, qui affiche la ligne `DataRouterUrl` à copier. Sans clé valide : 401. Rate limit (table
  `login_attempts`) : 30 requêtes/min par IP de confiance (`TRUST_PROXY_HEADER`) puis 300/min par jeu.
- **Regroupement** : signature = SHA-256 de (type de crash, 5 premières frames normalisées : adresses, décalages, arguments,
  fichier et ligne retirés). Idempotence sur `CrashGUID` (par jeu). Un groupe « résolu » qui récidive repasse à « nouveau ».
- **Stockage** : l'archive brute est écrite dans le store Blob privé (`BLOB_CRASH_READ_WRITE_TOKEN`) ou, sans token Blob du tout, dans un `LocalStorage` dédié
  (`CRASH_UPLOAD_DIR`, défaut `data/crash-reports`, clé aléatoire `.cr1`), jamais servie par `/media`. Seul `/admin/crashs/rapport/{id}` la télécharge (session staff).
  Rétention : voir la variable `CRASH_RETENTION_DAYS` (défaut 90 jours) ; le cron quotidien supprime rapports, archives et groupes vides au-delà,
  et un owner peut supprimer un groupe depuis `/admin/crashs/{id}` (journalisé). Sur Vercel, le disque n'est pas persistant : les archives
  exigent le store Blob privé (`BLOB_CRASH_READ_WRITE_TOKEN`).
- **Admin** : `/admin/crashs` (filtres jeu, version, statut ; tri dernière occurrence ou compteur ; comptes par version),
  `/admin/crashs/{id}` (pile, versions touchées, derniers rapports, téléchargement, changement de statut).
- **Télémétrie** : `POST /api/v1/games/{slug}/telemetry`, jeton joueur facultatif sinon clé d'ingestion ; 50 événements
  au plus, `props` ≤ 2 Ko (validé, non stocké) ; compteurs agrégés par jour/version/plateforme/nom, aucun identifiant.

### Configuration côté Unreal

Dans `Config/DefaultEngine.ini` du jeu (copier la ligne affichée par l'admin) :

```ini
[CrashReportClient]
bAgreeToCrashUpload=true
bSendUnattendedBugReports=true
DataRouterUrl="https://<domaine-kalyos>/api/crash/unreal/<slug-du-jeu>/<clé>"
```

Le client ajoute lui-même `?AppID=…&AppVersion=…&UploadType=crashreports…` : la clé est donc dans le chemin (un `?key=`
dans `DataRouterUrl` serait mal formé). `AppVersion` (version du jeu) sert au classement par version ; sans elle, la
`BuildVersion` du contexte est utilisée. `UserID` est ignoré (aucune donnée personnelle conservée). Le crash reporter
doit être embarqué dans le build (`bIncludeCrashReporter=true` dans les Packaging Settings). Non testé avec un vrai moteur
dans ce dépôt : la compatibilité repose sur le format CR1 documenté dans `src/lib/crash/cr1.ts` et vérifiée par des archives
construites dans les tests.

## Variables d'environnement

Référence : [`.env.example`](.env.example) (copier en `.env.local`, ne jamais committer de secret). Toutes les variables lues par le code y figurent.

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | URL libSQL (défaut `file:./data/kalyos.db`) |
| `DATABASE_AUTH_TOKEN` | Jeton Turso (base distante uniquement) |
| `TRUST_PROXY_HEADER` | `x-real-ip` (Vercel) ou `x-forwarded-for` ; vide = pas de limite par IP |
| `ADMIN_PASSWORD` | Lue uniquement par `admin:create` (ne pas la mettre sur Vercel) |
| `SITE_URL` | URL publique sans slash final, pour les liens des e-mails |
| `SMTP_URL`, `MAIL_FROM` | Envoi des e-mails de confirmation (sans eux, inscriptions enregistrées mais aucun e-mail) |
| `CRON_SECRET` | Secret du cron quotidien `/api/cron/purge-abonnements` (sans lui : 503, rien n'est purgé) |
| `BLOB_READ_WRITE_TOKEN` | Store Vercel Blob **public** (médias) ; défini = `BlobStorage` remplace le disque |
| `BLOB_CRASH_READ_WRITE_TOKEN` | Store Vercel Blob **privé** des archives de crash ; sans lui, aucune archive n'est conservée sur Vercel |
| `BLOB_PUBLIC_BASE_URL` | Facultatif : origine publique du store des médias si elle ne se déduit pas du jeton |
| `UPLOAD_DIR` | Dossier des médias téléversés (défaut `data/uploads`, ignoré par git) |
| `CRASH_UPLOAD_DIR` | Dossier des archives de crash, non publiques (défaut `data/crash-reports`, ignoré par git) |
| `CRASH_RETENTION_DAYS` | Conservation des crash reports en jours (défaut 90, entier de 1 à 3650). Le cron quotidien supprime au-delà rapports, archives et groupes vides ; l'owner peut aussi supprimer un groupe (`/admin/crashs/{id}`, journalisé) |
| `SAVE_WRITE_LIMIT_PER_MIN` | Écritures de sauvegarde cloud (PUT/DELETE) par minute, joueur et jeu ; entier ≥ 1, défaut 30 ; au-delà 429 + `Retry-After` |
| `ASCENDRYA_API_URL`, `ASCENDRYA_ADMIN_USERNAME`, `ASCENDRYA_ADMIN_PASSWORD` | Liaison Ascendrya (voir plus bas) |
| `IDENTITY_API_SECRET` | Secret (≥ 32 caractères) de l'API interne du compte unique `/api/internal/identity/*` ; absent : 503 (voir « Compte unique ») |
| `ASCENDRYA_INTERNAL_URL` | Adresse locale d'Ascendrya (ex. `http://127.0.0.1:8787`), prévenue avant la suppression d'un compte lié |
| `GITHUB_WEBHOOK_SECRET` | Secret partagé du webhook GitHub (sans lui, `/api/webhooks/github` répond 503) |
| `GITHUB_API_URL` | Tests uniquement : base de l'API GitHub (faux serveur e2e `e2e/fake-github.mjs`) ; vide en production |
| `GITHUB_TOKEN` | Optionnel : jeton pour l'import manuel des releases (relève la limite de l'API) |
| `DISCORD_PUBLIC_KEY` | Clé publique de l'application Discord (sans elle, `/api/discord/interactions` répond 503) |
| `DISCORD_RELEASES_WEBHOOK_URL` | Webhook du salon d'annonces des releases |
| `DISCORD_INVITE_URL` | Optionnelle : lien d'invitation du Discord, proposé à la fin de la visite guidée (`https://discord.gg/…`) |
| `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID` | Uniquement pour `npm run discord:register` (jamais lues par le site) |
| `ORQEA_API_URL`, `ORQEA_API_TOKEN`, `ORQEA_BUG_LIST_ID`, `ORQEA_CREATE_CARD_PATH` | Création des cartes de bug (voir « Bot Discord ») |
| `ORQEA_AUDIT_LIST_ID` | Facultatif : liste Orqea où créer la carte « [ch2] Lien GitHub désactivé : <repo> » quand l'audit automatique de release refuse un repo (avec `ORQEA_API_URL` et `ORQEA_API_TOKEN`) |
| `ANTHROPIC_API_KEY` | Clé de l'API Claude pour Localize (serveur uniquement) |
| `CLAUDE_API_KEY` | Repli si `ANTHROPIC_API_KEY` est vide |
| `LOCALIZE_ANTHROPIC_BASE_URL` | URL de l'API (défaut `https://api.anthropic.com`). `ANTHROPIC_BASE_URL` est **ignorée** volontairement |
| `LOCALIZE_MODEL` | Modèle (défaut `claude-haiku-5-5`) |
| `LOCALIZE_DAILY_TOKEN_LIMIT` | Quota journalier de tokens par membre du staff (défaut 50000) |
| `AGENT_ANTHROPIC_API_KEY` | Clé dédiée aux assistants IA (sinon `ANTHROPIC_API_KEY`, puis `CLAUDE_API_KEY`) ; sans aucune clé, le widget n'est pas rendu (voir « Assistants IA ») |
| `AGENT_USER_ENABLED` | `1` met en ligne l'assistant du site public. Absent ou autre valeur : assistant fermé, même si une clé existe (voir « Assistants IA ») |
| `AGENT_MODEL_FAST`, `AGENT_MODEL_DEEP` | Modèles des assistants : rapide (défaut `claude-haiku-5-5`) et approfondi (défaut `claude-sonnet-5-5`) |
| `AGENT_MESSAGES_PER_HOUR`, `AGENT_MESSAGES_PER_HOUR_IP` | Messages par heure et par personne (défaut 20) et par adresse IP (défaut 60, seulement si `TRUST_PROXY_HEADER` est réglé) |
| `AGENT_DAILY_COST_CAP_USD` | Plafond de coût par assistant et par jour UTC, en dollars (défaut 2) |
| `AGENT_LOG_RETENTION_DAYS` | Conservation des conversations en jours (défaut 30), purge par la route cron existante |
| `AGENT_MAX_TOOL_ROUNDS`, `AGENT_MAX_OUTPUT_TOKENS` | Bornes de la boucle d'outils (défauts 6 et 4096) |
| `MAILER`, `E2E_TEST_ROUTES`, `LOCALIZE_TRANSLATOR`, `AGENT_MODEL_DRIVER` | **Tests uniquement**, jamais en production (`AGENT_MODEL_DRIVER=fake` : modèle factice de l'assistant, sans réseau) |

**`locale` n'est pas une variable d'environnement** : c'est une colonne de base de données. `users.locale` (`fr` par défaut) est la langue de l'admin de chaque membre du
staff (réglée depuis le tableau de bord) et `subscriptions.locale` la langue des e-mails d'un abonné (voir « Internationalisation »). Aucune variable à définir.

Pas de `SESSION_SECRET` : les sessions sont des jetons aléatoires hachés en base.

## Déploiement

Voir « Mise en service (pour Erwann) » ci-dessous. Hébergement retenu à ce stade : Vercel + Turso (décision provisoire, à confirmer par Fable).

**En ligne sur le serveur « games »** : https://kalyos.unicorn-geological.ts.net (Funnel Tailscale) ouvre Kalyos, portail du studio
(Ascendrya sur https://ascendrya.com,
et à la même adresse que Kalyos : Lumiraw sous `/lumiraw/`, Ghostline sous `/ghostline/`, Deep Sweep sous `/deep-sweep/`, Octorail sous `/octorail/`, Tuer Hier sous `/tuer-hier/` et la page de NORDLYS sous `/nordlys`). Installation, routage et mise à jour automatique depuis `main` :
[`deploy/games/README.md`](deploy/games/README.md).

## Mise en service (pour Erwann)

Une seule liste, dans l'ordre. Chaque variable apparaît une fois, avec l'endroit où trouver sa valeur. Rien ne dépend de votre PC :
les commandes `npm run …` des étapes 2, 3 et 7 se lancent depuis n'importe quel terminal avec Node 22 (une session Claude Code web convient)
après avoir exporté `DATABASE_URL` et `DATABASE_AUTH_TOKEN`.

1. **Vercel : créer le projet.**
   - vercel.com > Add New > Project > importer `ErwannL/Kalyos`. Framework : Next.js (détecté).
   - Settings > General > Node.js Version : **22.x** (le projet exige `>= 22.12`).
   - Install Command : `npm ci` (lance `postinstall`, qui compile la copie figée de `@manga/series-memory`, indispensable au build).
   - Build Command : `npm run build`. Output : défaut. Aucune base n'est nécessaire au build.
   - **Stockage Vercel Blob (médias et archives de crash).** Le disque de Vercel n'est pas persistant : sur Vercel, créez dans l'onglet Storage
     un store **Blob public** (médias) et reliez-le au projet : Vercel pose `BLOB_READ_WRITE_TOKEN`, ce qui active automatiquement `BlobStorage`
     (`src/lib/media/blob-storage.ts`). Sans cette variable, `LocalStorage` reste utilisé (dev, ou hébergement à volume persistant).
     Les médias sont publics et servis depuis le CDN Blob ; la suppression d'un média supprime aussi le blob.
     Archives de crash : un second store Blob **privé** est **requis** pour les conserver ; son jeton va dans `BLOB_CRASH_READ_WRITE_TOKEN`
     (accès `private`, jamais d'URL publique ; la route admin `/admin/crashs/rapport/<id>`, derrière la session staff, relaie le contenu).
     Sans ce jeton (avec `BLOB_READ_WRITE_TOKEN` seul), **aucune archive n'est écrite dans le store public** : l'ingestion enregistre le rapport
     (métadonnées, version, regroupement), journalise un avertissement sans secret, et l'admin affiche « archive non conservée (store privé non configuré) ».
   - Settings > Environment Variables : saisir toutes les variables de l'étape 4 (environnement Production).
2. **Turso : créer la base.**
   - turso.tech > créer une base (`kalyos`), région proche de la région Vercel des fonctions.
   - `DATABASE_URL` : l'URL `libsql://<base>-<org>.turso.io` (tableau de bord Turso > la base > URL, ou `turso db show kalyos --url`).
   - `DATABASE_AUTH_TOKEN` : `turso db tokens create kalyos` (jeton secret, jamais committé).
   - Appliquer le schéma : `DATABASE_URL=… DATABASE_AUTH_TOKEN=… npm run db:migrate`.
   - Pré-remplir le contenu : `npm run db:seed` (idempotent : Ascendrya, Lumiraw, Ghostline, Deep Sweep, Octorail, Tuer Hier, NORDLYS, Ricochet, dossiers « Outils », « Jeux de voitures » et « Jeux de tir », pages studio, mentions légales, confidentialité).
3. **Comptes admin : `admin:create` trois fois** (Erwann `owner`, Pierre et Akan `editor` ou `owner` selon décision). Un mot de passe de
   12 caractères minimum par compte, lu uniquement dans l'environnement :
   `ADMIN_PASSWORD='…' npm run admin:create -- --email … --name "Erwann" --role owner`, puis idem pour les deux autres.
   `ADMIN_PASSWORD` n'est lue que par cette commande : ne pas la mettre sur Vercel.
4. **Variables d'environnement Vercel, une par une** (modèle : `.env.example`) :
   - `DATABASE_URL`, `DATABASE_AUTH_TOKEN` : étape 2.
   - `TRUST_PROXY_HEADER` = `x-real-ip` (Vercel pose cet en-tête). Sans elle, plus aucune limite par IP (connexions, inscriptions, crashs,
     Discord, webhook) : seules restent les limites par e-mail, par jeu, par joueur et la limite globale de la newsletter.
   - `SITE_URL` = l'URL publique définitive, sans slash final (ex. `https://kalyos.example`) : sert aux liens des e-mails de confirmation. À renseigner à la main, jamais déduite.
   - `CRON_SECRET` : une chaîne aléatoire de votre choix (`openssl rand -hex 32`). Vercel l'envoie en `Authorization: Bearer` au cron quotidien
     de `vercel.json` (`/api/cron/purge-abonnements`, 03:17 UTC), qui purge les inscriptions non confirmées, le journal de plus d'un an, les compteurs de rate limit périmés et les crash reports de plus de `CRASH_RETENTION_DAYS` jours (défaut 90, avec leurs archives). Sans elle, la route répond 503 et rien n'est purgé.
   - `SMTP_URL` = `smtps://utilisateur:motdepasse@<serveur-smtp>:465` et `MAIL_FROM` = `"Kalyos <no-reply@votre-domaine>"` : identifiants du **serveur de messagerie d'Erwann**
     (hôte, port et compte SMTP donnés par votre hébergeur de messagerie ; encoder en pourcent les caractères spéciaux du mot de passe). Sans ces deux variables,
     les inscriptions sont enregistrées mais aucun e-mail de confirmation ne part (avertissement dans `/admin/abonnements`). Vérifier SPF et DKIM du domaine expéditeur.
   - `BLOB_READ_WRITE_TOKEN`, `BLOB_CRASH_READ_WRITE_TOKEN` (requis pour conserver les archives de crash) : stores Vercel Blob (étape 1). `BLOB_PUBLIC_BASE_URL` : facultatif.
   - `CRASH_RETENTION_DAYS` (défaut 90) et `SAVE_WRITE_LIMIT_PER_MIN` (défaut 30) : facultatives, à ne définir que pour changer le défaut.
   - `UPLOAD_DIR`, `CRASH_UPLOAD_DIR` : dossiers des médias et des archives de crash (défauts `data/uploads` et `data/crash-reports`). Ne servent que sans
     `BLOB_READ_WRITE_TOKEN` (hébergement à volume persistant).
   - `ASCENDRYA_API_URL` (`https://ascendrya.com`), `ASCENDRYA_ADMIN_USERNAME` (`kalyos`), `ASCENDRYA_ADMIN_PASSWORD` : étape 5.
   - `GITHUB_WEBHOOK_SECRET` : à générer (`openssl rand -hex 32`), même valeur à l'étape 6. `GITHUB_TOKEN` (facultatif) : github.com > Settings > Developer settings >
     Fine-grained tokens, lecture seule des repos publics ; relève la limite de l'API pour « Importer les releases ».
   - `DISCORD_PUBLIC_KEY` : Developer Portal > l'application > General Information > Public Key. `DISCORD_APPLICATION_ID` : même page (Application ID).
     `DISCORD_BOT_TOKEN` : onglet Bot > Reset Token. `DISCORD_GUILD_ID` (facultatif) : Discord > Paramètres avancés > Mode développeur, puis clic droit sur le serveur de test > Copier l'identifiant.
     `DISCORD_RELEASES_WEBHOOK_URL` : salon d'annonces > Modifier le salon > Intégrations > Webhooks > Nouveau webhook > Copier l'URL (`https://discord.com/api/webhooks/<id>/<jeton>`).
     Seules `DISCORD_PUBLIC_KEY` et `DISCORD_RELEASES_WEBHOOK_URL` vont sur Vercel ; `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN` et `DISCORD_GUILD_ID` ne servent qu'à `discord:register` (étape 7).
   - `ORQEA_API_URL`, `ORQEA_API_TOKEN`, `ORQEA_BUG_LIST_ID`, `ORQEA_CREATE_CARD_PATH` : étape 8.
   - `ANTHROPIC_API_KEY` (repli : `CLAUDE_API_KEY`), `LOCALIZE_MODEL` (défaut `claude-haiku-5-5`), `LOCALIZE_DAILY_TOKEN_LIMIT` (défaut `50000` tokens par membre et par jour), `LOCALIZE_ANTHROPIC_BASE_URL` (facultatif, proxy ; `ANTHROPIC_BASE_URL` est ignorée) : étape 9.
   - **Ne jamais définir en production** : `MAILER`, `E2E_TEST_ROUTES`, `LOCALIZE_TRANSLATOR` (réservées aux tests ; le code les ignore en production réelle, mais ne les posez pas).
   - Redéployer après toute modification de variables. Puis vérifier : `/admin/connexion` (connexion avec chacun des trois comptes), `/` en navigation privée, `/mentions-legales` et `/confidentialite`.
5. **Ascendrya : compte « kalyos ».**
   - Dans l'admin d'Ascendrya (`https://ascendrya.com/admin`), créer un compte dédié `kalyos` avec un mot de passe fort.
   - Le connecter une première fois depuis l'admin d'Ascendrya et changer son mot de passe (tant qu'il doit être changé, l'API répond 403).
   - Renseigner `ASCENDRYA_API_URL`, `ASCENDRYA_ADMIN_USERNAME=kalyos` et `ASCENDRYA_ADMIN_PASSWORD` dans Vercel, redéployer, puis ouvrir `/admin/ascendrya` : les préinscriptions s'affichent.
6. **Webhook GitHub sur `idleproject`.** github.com/ErwannL/idleproject > Settings > Webhooks > Add webhook : Payload URL `https://<domaine-kalyos>/api/webhooks/github`,
   Content type `application/json`, Secret = `GITHUB_WEBHOOK_SECRET`, événement unique **Releases**. La livraison `ping` doit être verte (200).
   Dans `/admin/jeux`, ouvrir Ascendrya, renseigner « Repo GitHub » = `ErwannL/idleproject`, puis « Importer les releases » pour l'historique.
7. **Application Discord + `discord:register`.** Suivre « Bot Discord > Mise en place » plus bas : créer l'application, définir **Interactions Endpoint URL** =
   `https://<domaine-kalyos>/api/discord/interactions` (Discord envoie un PING signé : le site doit déjà être déployé avec `DISCORD_PUBLIC_KEY`), inviter le bot (scopes
   `applications.commands` et `bot`), puis enregistrer les commandes :
   `DISCORD_APPLICATION_ID=… DISCORD_BOT_TOKEN=… DISCORD_GUILD_ID=<serveur de test> npm run discord:register` (sans `DISCORD_GUILD_ID` : commandes globales, plus lentes à apparaître).
8. **Orqea (cartes `/bug`).** `ORQEA_API_URL` : URL de base d'Orqea ; `ORQEA_API_TOKEN` : jeton d'API (Orqea > réglages du compte > jetons d'API) ; `ORQEA_BUG_LIST_ID` :
   identifiant de la colonne qui recevra les bugs (visible dans l'URL ou l'API de la colonne) ; `ORQEA_CREATE_CARD_PATH` : route de création de carte (défaut `/api/cards`).
   **À confirmer :** chemin et corps de la requête sont des hypothèses (voir « Bot Discord »). Tant qu'Orqea n'est pas joignable ou configuré, les bugs sont gardés en base et lisibles dans `/admin/bugs` (rien n'est perdu).
9. **Clé Claude (Kalyos Localize).** console.anthropic.com > API keys > créer une clé dédiée, avec une limite de dépense, puis la saisir comme `ANTHROPIC_API_KEY`.
   **Le secret doit être envoyé en en-tête `x-api-key`**, pas en `Authorization: Bearer` : l'appel réel de recette a reçu un **401** parce que le SDK (1.18) mettait la clé en
   `Authorization: Bearer`. Le code envoie désormais `x-api-key` (`createAnthropicClient`, `src/lib/localize/anthropic.ts`, testé sans réseau) et ignore `ANTHROPIC_AUTH_TOKEN`.
   N'utilisez donc que `ANTHROPIC_API_KEY` (ou `CLAUDE_API_KEY`) ; si vous passez par un proxy (`LOCALIZE_ANTHROPIC_BASE_URL`), il doit transmettre `x-api-key` tel quel. Sans clé, seul le bouton « Traduire (IA) » est refusé.
10. **Relire les textes légaux** avant d'ouvrir au public : `/mentions-legales` (adresse, contact, hébergeur « À compléter ») et `/confidentialite` (rédigée par l'équipe de développement, sans relecture juridique). Ils s'éditent dans `/admin/pages`.
11. **Essais réels à faire ensuite** (rien de tout cela n'a été exécuté contre de vrais services dans ce dépôt) :
    - **Release `idleproject`** : publier une release de test (ou rejouer une livraison dans GitHub > Webhooks > Recent Deliveries) : la release est enregistrée (table `releases`, visible dans `/admin/jeux`) et l'annonce Discord part une seule fois.
    - **Vrai crash Unreal** : dans `/admin/jeux/<id>` (owner), générer la clé d'ingestion, copier la ligne `DataRouterUrl` dans `DefaultEngine.ini` d'un build avec crash reporter, provoquer un crash : il apparaît classé dans `/admin/crashs`. À faire seulement une fois le stockage persistant en place (étape 1).
    - **Plugin UE5** : installer `sdk/unreal/KalyosSDK` dans un projet UE5 (voir son README), se connecter avec un compte joueur, écrire et relire une sauvegarde, débloquer un succès, envoyer un score.
    - **Serveur Discord de test** : suivre « Bot Discord > Test manuel » (`/stats`, `/release`, `/bug`, limite de 5 signalements par heure, `@everyone` neutralisé).
    - **Appel Claude** : dans `/admin/localize`, importer un petit CSV, lancer « Traduire (IA) » sur 2 ou 3 entrées après l'estimation : la traduction doit revenir sans 401 et la consommation apparaître dans le quota.
    - **Newsletter** : s'inscrire avec une vraie adresse, recevoir l'e-mail de confirmation via le SMTP d'Erwann, confirmer, puis se désinscrire.
    - **Lighthouse** : le job CI `lighthouse` doit rester vert (≥ 80) ; refaire une mesure sur l'URL de production.

### Répétition à blanc (carte 285)

La mise en service a été répétée dans un clone neuf (`git clone`, `npm ci`), avec uniquement les variables de `.env.example` remplies de valeurs factices
(base libSQL fichier vide, aucun service externe appelé) : `db:migrate`, `db:seed`, `admin:create`, `npm run build` puis `npx next start -p 3200`. Résultats :

| Contrôle | Résultat attendu |
|---|---|
| `curl -s -o /dev/null -w '%{http_code}' $URL/` · `/en` · `/presse` · `/admin/connexion` | `200` |
| `curl -s -o /dev/null -w '%{http_code}' $URL/api/v1/me` | `401` (il n'y a pas de route de santé dédiée : un 401 JSON prouve que l'API et le routeur répondent) |
| `curl -s -w ' %{http_code}' $URL/api/cron/purge-abonnements` (sans en-tête) | `401` ; avec un mauvais secret : `401` |
| `curl -s -w ' %{http_code}' -H "Authorization: Bearer $CRON_SECRET" $URL/api/cron/purge-abonnements` | `{"purged":0,"crashes":{…}} 200` (503 si `CRON_SECRET` n'est pas défini) |
| `curl -s -o /dev/null -w '%{http_code}' $URL/api/test/mails` et `/?capture=1` | `404` / aucun `data-capture` : routes et mode capture de test absents sans `E2E_TEST_ROUTES=1` |
| Connexion : `curl -c jar -H "Origin: $URL" -H 'content-type: application/json' -d '{"email":"…","password":"…"}' $URL/api/auth/login` puis `curl -b jar $URL/admin` | `200` puis `200` |
| Webhook GitHub signé (`ping`) / non signé | `{"ok":true,"message":"pong"} 200` / `401` |

Le build n'a besoin ni de base ni de variable : vérifié avec un environnement vide (`env -i`). Écarts corrigés pendant la répétition :
les scripts `db:migrate`, `db:seed`, `admin:create`… ignoraient `.env.local` (le README disait « copier en `.env.local` ») : ils le lisent désormais ;
l'installation locale ne disait pas qu'il faut migrer avant le premier lancement ; aucun contrôle curl n'était donné pour le cron ni pour la santé de l'API.

## Recette avant mise en service (carte 229)

Audit contre les règles communes (accès, validation, rate limiting, secrets, logs, RGPD). Corrigés avec tests (`src/lib/recette/recette.test.ts`,
`src/lib/localize/anthropic.test.ts`) : clés de `login_attempts` hachées (plus d'e-mail en clair) et purge de ces compteurs au bout de 24 h
(ils portent aussi des IP) ; limite globale de la newsletter sans IP de confiance ; limite par IP sur `/api/discord/interactions` et
`/api/webhooks/github` ; corps bornés (4 Kio) sur les deux routes de connexion ; `withApi` ne journalise plus l'erreur complète (une erreur SQL
embarque ses paramètres) ; `MAILER=memory|console` ignoré en production réelle ; en-têtes de sécurité (`next.config.ts`) et CSP à nonce (voir « Content Security Policy ») ; clé Anthropic en `x-api-key`.
Test de dérive : toute nouvelle table liée à `players` doit être couverte par l'export et la suppression du compte.

Reportés en #229, traités depuis : limite d'écriture des sauvegardes cloud (`SAVE_WRITE_LIMIT_PER_MIN`, défaut 30 par minute) et conservation des archives de crash
(store Blob privé `BLOB_CRASH_READ_WRITE_TOKEN`, voir « Mise en service »). Reste : les essais réels listés à l'étape 11 de la mise en service.

## Content Security Policy

`src/proxy.ts` génère un nonce par requête et pose `Content-Security-Policy` et `x-nonce` : `default-src 'self'`, `script-src 'self' 'nonce-…' 'strict-dynamic'`
(`'unsafe-eval'` en développement seulement), `style-src 'self' 'unsafe-inline'` (attributs `style` de React, Three.js et des graphiques, qui ne portent pas de nonce),
images `'self' data: blob:` et `*.public.blob.vercel-storage.com`, `connect-src`, `font-src` `'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` en production.
Le layout racine est rendu dynamiquement (`connection()`), car un nonce exige un rendu à chaque requête. Le proxy ignore `api/v1`, `api/webhooks`, `api/crash`, `api/discord`
et les assets statiques, qui gardent les en-têtes de `next.config.ts`. Test : `e2e/csp.spec.ts` (0 violation sur l'accueil, une page jeu, la connexion et le tableau de bord admin).

## CI

`.github/workflows/ci.yml` : job `ci` (lint, typecheck, tests unitaires, build, puis e2e Playwright, dont les contrôles d'accessibilité
axe WCAG 2 A/AA, le mobile 375×812, le clavier et le mode sans WebGL avec `prefers-reduced-motion`) et job `lighthouse` (performance >= 80 en mode dégradé),
sur chaque push et chaque pull request ; les jobs `demo` et `demo-assistant` rejouent les démos (artefacts `demo` et `demo-assistant`), et `agent-eval` évalue l'assistant sur le vrai modèle quand le secret `ANTHROPIC_API_KEY` existe. Les e2e préparent leur propre base (`data/e2e.db` : migrations, seed du contenu, puis
comptes de test créés par `admin:create`, mot de passe de test défini dans `playwright.config.ts`).

## Liaison Ascendrya (carte 201)

La page `/admin/ascendrya` (tout utilisateur connecté) affiche les préinscriptions d'Ascendrya lues en direct
via l'API d'admin d'Ascendrya : total, 7 derniers jours, répartition par langue, comptes, actifs 24 h / 7 j, et la
liste paginée (50 par page, filtre de langue). Rien n'est stocké dans Kalyos (`cache: 'no-store'`). Les e-mails sont
masqués (`j***@exemple.fr`) pour le rôle `editor` et en clair pour `owner` (minimisation RGPD).

| Variable | Rôle |
|---|---|
| `ASCENDRYA_API_URL` | URL d'Ascendrya (défaut `https://ascendrya.com`) |
| `ASCENDRYA_ADMIN_USERNAME` | Nom du compte admin dédié |
| `ASCENDRYA_ADMIN_PASSWORD` | Son mot de passe (secret du déploiement uniquement) |

Procédure recommandée :

1. Dans l'admin d'Ascendrya, créer un compte dédié `kalyos` avec un mot de passe fort.
2. Le connecter une première fois depuis l'admin d'Ascendrya et changer le mot de passe (tant qu'il doit être
   changé, l'API répond 403 et Kalyos affiche un message explicite).
3. Mettre `ASCENDRYA_ADMIN_USERNAME` et `ASCENDRYA_ADMIN_PASSWORD` dans les secrets du déploiement Kalyos.

Les sessions d'Ascendrya sont en mémoire (12 h, perdues au redémarrage) : le client Kalyos se connecte à la demande
et se reconnecte une fois sur 401. Sans variables, la page indique que l'intégration n'est pas configurée ; si
Ascendrya est injoignable (timeout 8 s), un message s'affiche sans faire planter la page. Les e2e utilisent un faux
serveur (`e2e/fake-ascendrya.mjs`, port 3199).

## Profil GitHub des membres (chapitre 2)

Les comptes staff peuvent avoir un profil GitHub affiché sur la page `/studio` (section « L'équipe sur GitHub »).
- Un propriétaire renseigne l'identifiant (`login`, `@login` ou `https://github.com/login`) dans `/admin/utilisateurs` ; l'existence d'un profil
  **personnel** est vérifiée auprès de l'API GitHub (`GET /users/:login`, 10 s, `GITHUB_TOKEN` optionnel) et la casse canonique est enregistrée.
- Le lien n'apparaît sur `/studio` que si le membre a coché « Afficher mon GitHub sur la page studio » sur son tableau de bord `/admin`.
  Changer ou effacer le profil remet cet accord à faux. L'e-mail n'est jamais exposé.
- Tests : `src/lib/github-members/`, `src/app/admin/github-permissions.test.ts`, e2e `e2e/ch2-membres.spec.ts` (faux GitHub sur le port 3198).

## Liaison GitHub (carte 200)

Un jeu peut être relié à un repo GitHub (`owner/nom`, champ « Repo GitHub » dans `/admin/jeux/[id]`). Les releases
publiées sont enregistrées (notes en Markdown sans HTML brut) et annoncées sur Discord. Kalyos n'a plus de page publique
par jeu : le changelog et le bandeau « Mise à jour disponible » se publient sur le site du projet. Table `releases` (migration `drizzle/0002_*`), unique sur `github_release_id` (idempotent).

- **Import manuel** : bouton « Importer les releases » (tout utilisateur connecté) : `GET /repos/{repo}/releases?per_page=20`
  (timeout 10 s, `GITHUB_TOKEN` optionnel, brouillons ignorés, réponse validée par zod).
- **Webhook** : `POST /api/webhooks/github`. Signature `X-Hub-Signature-256` (HMAC SHA-256 du corps brut, comparaison à
  temps constant) : 401 si absente ou fausse, 503 si `GITHUB_WEBHOOK_SECRET` n'est pas défini, 413 au-delà de 1 Mo.
  `ping` -> 200 ; `release` : `published`, `edited`, `released` -> upsert, `deleted`, `unpublished` -> suppression ;
  tout le reste, brouillon ou repo inconnu (comparaison insensible à la casse) -> 202 ignoré.
- **API publique** : `GET /api/jeux/[slug]/derniere-version` -> `{ tag, name, publishedAt, url }` (dernière release
  non prerelease), 404 sinon ; `Cache-Control: public, max-age=60`, CORS ouvert. Sert au jeu pour proposer la mise à jour.

### Configurer le webhook (une fois par repo)

1. Définir `GITHUB_WEBHOOK_SECRET` sur le déploiement (par exemple `openssl rand -hex 32`).
2. Sur GitHub : repo > Settings > Webhooks > Add webhook.
3. Payload URL : `https://<domaine-kalyos>/api/webhooks/github` ; Content type : `application/json` ;
   Secret : la même valeur que `GITHUB_WEBHOOK_SECRET`.
4. « Let me select individual events » : cocher uniquement **Releases**, laisser Active coché, puis Add webhook.
5. GitHub envoie un `ping` : la livraison doit être verte (200). Dans l'admin Kalyos, renseigner le repo du jeu
   (`ErwannL/idleproject` pour Ascendrya) et, au besoin, « Importer les releases » pour rattraper l'historique.

## Tableau de bord admin (`/admin`, carte 204)

Rendu dynamique (`force-dynamic`), heure de dernière mise à jour et bouton « Actualiser ». Filtre par jeu (`?jeu=<slug>`).
Agrégations dans `src/lib/dashboard/` (requêtes Drizzle paramétrées, chaque bloc isolé : une source en erreur n'affecte pas les autres).
Joueurs actifs 1 / 7 / 30 j = `api_tokens.last_used_at` + création des sessions web (celles-ci ignorées quand un jeu est filtré) ;
crashs par version sur 30 j et top 5 des groupes ouverts ; dernière release par jeu ; préinscriptions Ascendrya
(« Non configuré » sans identifiants, « Sans objet » pour un autre jeu). Graphiques SVG maison (`src/components/charts/`),
avec `role="img"`, `aria-label` résumé et tableau de données repliable.

## Bot Discord (carte 205)

Mode « HTTP interactions » : pas de gateway ni de websocket, compatible serverless. Migration `drizzle/0006_*` :
`releases.announced_at` et `bug_reports`.

- **Endpoint** : `POST /api/discord/interactions`. Signature Ed25519 (`X-Signature-Ed25519`, `X-Signature-Timestamp`,
  `DISCORD_PUBLIC_KEY`) vérifiée sur le corps brut avec `crypto.verify` de Node ; 401 si invalide, absente ou
  de plus de 5 min ; 503 si `DISCORD_PUBLIC_KEY` manque. PING (type 1) -> PONG.
- **Commandes** (`src/lib/discord/`) : `/stats [jeu]` (joueurs actifs 24 h / 7 j, nouveaux 7 j, crashs 7 j, dernière release,
  agrégats seulement), `/release [jeu]`, `/bug titre description jeu [version]` (réponse éphémère avec le lien ou l'ID ;
  5 signalements/heure par utilisateur Discord ; titre <= 100, description <= 2000). Autocomplétion de `jeu` : jeux publiés.
  Toutes les réponses portent `allowed_mentions: {parse: []}` et les mentions sont neutralisées.
- **Annonces** : à la publication d'une release stable (action `published`/`released`, pas prerelease, pas `edited`), le webhook GitHub
  poste un embed (jeu, tag, extrait <= 1000 caractères, lien) via `DISCORD_RELEASES_WEBHOOK_URL`. Idempotent (`announced_at`, posé avant
  l'envoi et remis à `null` si l'envoi échoue). Un échec est loggé et n'affecte pas la réponse au webhook GitHub. Les releases déjà en base
  à la migration sont marquées comme annoncées.
- **Bugs** : interface `BugTracker` (`src/lib/orqea/`). `OrqeaTracker` fait `POST {ORQEA_API_URL}{ORQEA_CREATE_CARD_PATH}` (défaut `/api/cards`)
  avec `{list_id, title: "[Bug][<jeu>] <titre>", description}` (auteur = pseudo Discord, jeu, version), `Authorization: Bearer ORQEA_API_TOKEN`,
  timeout 8 s, jeton jamais loggé. Sans configuration complète, ou si Orqea échoue, le bug est enregistré dans `bug_reports`
  et visible dans `/admin/bugs`. **Écart** : l'API réelle d'Orqea n'est pas documentée ici ; chemin et corps sont des hypothèses à confirmer
  (id/url lus dans la réponse JSON : `id`, `url`/`html_url` ou `card.id`).

### Mise en place

1. https://discord.com/developers/applications > New Application. Noter l'**Application ID** et la **Public Key** (General Information).
2. Onglet Bot > Reset Token : c'est `DISCORD_BOT_TOKEN` (secret, jamais committé).
3. Définir `DISCORD_PUBLIC_KEY` sur le déploiement, déployer, puis renseigner **Interactions Endpoint URL** =
   `https://<domaine-kalyos>/api/discord/interactions` (Discord envoie un PING signé : la sauvegarde échoue si l'endpoint ne répond pas).
4. Inviter le bot : OAuth2 > URL Generator, scopes `applications.commands` et `bot`.
5. Enregistrer les commandes : `DISCORD_APPLICATION_ID=… DISCORD_BOT_TOKEN=… npm run discord:register`
   (ajouter `DISCORD_GUILD_ID=<serveur de test>` pour un enregistrement instantané ; les commandes globales peuvent mettre du temps à apparaître).
6. Annonces : dans le salon, Paramètres > Intégrations > Webhooks > Nouveau webhook, copier l'URL dans `DISCORD_RELEASES_WEBHOOK_URL`.
7. Bugs : renseigner `ORQEA_API_URL`, `ORQEA_API_TOKEN`, `ORQEA_BUG_LIST_ID` (et `ORQEA_CREATE_CARD_PATH` si la route diffère).

### Test manuel sur un serveur de test (non fait dans ce dépôt : aucun jeton disponible)

1. Créer un serveur Discord de test, y inviter le bot, enregistrer les commandes avec `DISCORD_GUILD_ID`.
2. `/stats`, `/stats jeu:Ascendrya`, `/release` : vérifier les embeds ; taper `/stats jeu:` et contrôler l'autocomplétion.
3. `/bug` avec titre, description, jeu : réponse visible de vous seul avec le lien de la carte Orqea ; sans Orqea configuré, le bug apparaît dans `/admin/bugs`.
4. Faire 6 `/bug` d'affilée : le 6e est refusé (limite 5/heure).
5. Annonces : publier une release de test sur le repo relié (ou rejouer la livraison dans GitHub > Webhooks > Recent Deliveries) : un embed
   apparaît une fois dans le salon ; rejouer ne le duplique pas.
6. Tester un titre contenant `@everyone` : aucune notification.

## Newsletter et préinscriptions (carte 207)

Table `subscriptions` (migration `drizzle/0007_*`) : e-mail normalisé, `game_id` (null = newsletter du studio), version du texte de
consentement, date de consentement, jetons de confirmation et de désinscription **hachés** (SHA-256), `source`. Unique sur
(e-mail, jeu). Aucune adresse IP n'est stockée avec l'inscription : l'anti-abus passe par le rate limit (`login_attempts`, clés `sub-ip:` et
`sub-email:` + hash de l'adresse) ; l'IP n'y vit que le temps de la fenêtre et ces lignes sont purgées au bout de 24 h.

- **Formulaire** : `src/components/SubscribeForm.tsx`, sur l'accueil (newsletter). La préinscription à un jeu
  passe par le site du projet (les fiches `/jeux/[slug]` y renvoient). E-mail + case de consentement non pré-cochée (texte : `src/lib/subscriptions/consent.ts`, versionné) + champ piège.
  Server Action : zod, 10 demandes/h par IP de confiance (`TRUST_PROXY_HEADER`) et 3/h par adresse. Réponse identique que l'adresse
  existe ou non (pas d'énumération) ; une adresse déjà confirmée ne reçoit rien.
- **Double opt-in** : e-mail avec lien `/abonnement/confirmer?token=…` (jeton aléatoire, valable 7 jours). `/abonnement/desinscrire?token=…`
  (lien dans chaque e-mail) supprime la ligne en un clic. Le lien GET n'affiche qu'une page avec un bouton (un
  préchargement par un scanner de mails ne confirme ni ne désinscrit) ; le bouton poste une Server Action. Les e-mails portent aussi
  `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058) vers `POST /api/abonnement/desinscrire`.
  Purge des inscriptions non confirmées au bout de 7 jours : `purgeExpiredSubscriptions`, appelée à chaque inscription, par
  `npm run subscriptions:purge` et par le cron quotidien `GET /api/cron/purge-abonnements` (`vercel.json`, `Authorization: Bearer
  ${CRON_SECRET}` comparé en temps constant, 503 sans `CRON_SECRET`). Décision provisoire : hébergement Vercel (à confirmer par Fable).
- **Envoi** : interface `Mailer` (`src/lib/subscriptions/mailer/`). L'adaptateur SMTP existant suffit : `SMTP_URL` + `MAIL_FROM` pointent vers
  le serveur de messagerie d'Erwann, sans fournisseur tiers d'envoi (donc aucun sous-traitant à citer à ce titre). `SMTP_URL` + `MAIL_FROM` -> SMTP (nodemailer) ; sinon `ConsoleMailer`
  hors production (adresse masquée dans les logs). En production sans SMTP, l'inscription est enregistrée mais aucun e-mail ne part, et
  `/admin/abonnements` affiche un avertissement. `SITE_URL` donne l'URL publique des liens (jamais déduite des en-têtes).
- **Admin** : `/admin/abonnements` (tout utilisateur connecté) : comptes par liste (confirmés / en attente), liste paginée (50) filtrable,
  adresses masquées pour `editor`. Export CSV des **confirmés** et suppression : `owner` uniquement (contrôle serveur). Cellules CSV
  commençant par `=`, `+`, `-` ou `@` préfixées d'une apostrophe. Les comptes figurent aussi dans le tableau de bord.
- **Tests e2e** : `MAILER=memory` et `E2E_TEST_ROUTES=1` (posés par `playwright.config.ts`) exposent les e-mails sur `/api/test/mails`
  (404 sans `E2E_TEST_ROUTES=1`). **Ne jamais définir ces variables en production.**
- **Texte légal à relire** : la page `/confidentialite` (seed `src/content/seed-pages.ts`) a été rédigée par l'équipe de développement,
  sans relecture juridique. Elle doit être relue et complétée (adresse de contact, mentions légales) avant la mise en
  production. Le seed ne remplace l'ancien texte provisoire que si la page n'a jamais été éditée depuis l'admin.
- **Lien avec le compte joueur (carte 254, lot 3)** : colonne `subscriptions.player_id` (nullable, FK `players` ON DELETE CASCADE,
  migration `drizzle/0011_*`). Un abonnement créé depuis `/compte` porte le `player_id` ; le compte n'affiche et ne gère **que** ces lignes
  (`src/lib/subscriptions/account.ts`), **jamais par e-mail** : l'adresse d'un compte joueur n'est pas vérifiée, donc créer un compte avec
  l'adresse d'un tiers ne donne accès à aucun de ses abonnements. Un abonnement anonyme de la même adresse reste géré par le lien d'e-mail ;
  s'abonner depuis le compte à une liste déjà abonnée anonymement ne change rien et affiche le même message neutre (« un e-mail de
  confirmation vous a été envoyé si nécessaire »). Désabonnement en un clic (Server Action POST, Origin vérifié par Next, suppression limitée
  au `player_id` de la session). **Le double opt-in est conservé** pour la même raison (e-mail non vérifié) ; case de consentement non
  pré-cochée, horodatée, texte versionné. L'export RGPD (`newsletter_subscriptions`) et la suppression du compte (transaction explicite)
  fonctionnent par `player_id`. À revoir si une vérification d'e-mail est ajoutée.
- **Écart** : seul l'e-mail de confirmation existe pour l'instant (pas d'envoi de newsletter) ; le lien de désinscription devra figurer
  dans tout futur envoi, ce qui suppose de conserver un jeton récupérable (aujourd'hui seul son hash est en base).

## Journal des consultations et mentions légales (carte 228)

- **Journal** : table `audit_log` (migration `drizzle/0009_*` : `user_id` du staff, `action`, `target`, `row_count`, `filters` JSON court,
  `created_at`). Il consigne (1) chaque affichage **en clair** de `/admin/ascendrya` par un `owner`, après chargement réussi (nombre de
  lignes affichées, filtres `page` et `langue`) ; si l'écriture échoue, les adresses ne sont pas affichées ; (2) chaque export CSV des abonnés
  (`/admin/abonnements/export`, nombre de lignes ; si l'écriture échoue, l'export n'est pas livré) ; (3) la suppression d'un groupe de crashs par un owner. La vue masquée de l'`editor` n'est pas
  journalisée. Le journal ne contient jamais d'e-mail : seules les clés `page`, `lang`, `jeu` et des valeurs courtes (`[a-z0-9_-]`) sont
  acceptées (`src/lib/audit/index.ts`).
- **Consultation** : `/admin/journal` (`owner` uniquement, 403 sinon), liste paginée (50) : qui (nom du staff), quand, action, cible, lignes,
  filtres. Lien depuis le tableau de bord pour l'`owner`.
- **Rétention** : un an. `purgeExpiredSubscriptions` (appelée par le cron quotidien `GET /api/cron/purge-abonnements`, par
  `npm run subscriptions:purge` et à chaque inscription) supprime aussi les entrées de `audit_log` de plus d'un an. Si le compte staff est
  supprimé, ses entrées restent, sans auteur.
- **Mentions légales** : le seed de `mentions-legales` indique « Éditeur et directeur de la publication : Erwann Laplante » ; adresse, contact
  et hébergeur restent « À compléter ». `/confidentialite` désigne le même responsable du traitement. Les deux pages ne sont mises à jour par le
  seed que si elles n'ont jamais été éditées (`previousBodies`).

## Kalyos Localize (carte 206)

Admin `/admin/localize` (tout membre du staff ; suppression réservée à `owner`) : projets (= séries de la mémoire, liables à un jeu),
import de fichiers de textes Unreal, grille d'entrées filtrable avec édition manuelle (états `à-traduire`, `traduit-ia`, `relu`),
traduction IA, mémoire de série (glossaire, personnages, expressions récurrentes) et export. Migration `drizzle/0008_*`.

- **Mémoire de série** : `@manga/series-memory` 1.0.0, copie figée (voir ci-dessous). Store libSQL :
  `src/lib/localize/db-store.ts` (`loc_projects`, `loc_characters`, `loc_glossary`, `loc_expressions`), qui implémente `SeriesMemoryStore`.
- **Formats** (`src/lib/localize/formats/`) : CSV String Table (`Key,SourceString`, colonnes supplémentaires, guillemets, virgules et
  sauts de ligne dans les champs, BOM et fins de ligne conservés) et PO du Localization Dashboard (`msgctxt` = « Namespace,Key »,
  commentaires, multilignes, échappements). Le contenu original est stocké (`loc_files`) ; l'export le réécrit en ne remplaçant que
  les cibles modifiées : sans modification, le fichier exporté est identique octet pour octet. CSV : la cible est la colonne portant le
  code de la langue cible (ex. `fr`) ; absente, elle est ajoutée en dernière colonne dès qu'une cible est renseignée. PO : les formes
  plurielles et l'en-tête ne sont pas traduits (conservés tels quels). Une traduction déjà présente à l'import est marquée `relu`.
  Upload : `.csv` ou `.po`, 5 Mo maximum, UTF-8 valide sans NUL, structure vérifiée.
- **Traduction IA** : SDK officiel `@anthropic-ai/sdk`, côté serveur uniquement. Seulement sur clic (sélection ou fichier), après
  affichage d'une estimation de tokens à confirmer ; lots de 20 entrées, `max_tokens` proportionnel au lot (plafond 2048),
  réponse JSON validée par zod, placeholders Unreal (`{0}`, `{Name}`, `<Tag>…</>`) vérifiés (entrée refusée sinon), puis
  ConsistencyChecker (termes verrouillés corrigés). Les entrées `relu` ne sont jamais écrasées, ni aucune entrée modifiée pendant l'appel (verrou optimiste sur `updatedAt`, état et cible : comptée « ignorée (modifiée pendant la traduction) » et signalée dans le panneau) ; 100 entrées par clic au plus.
- **Quota** : table `ai_usage` (membre, jour UTC, tokens, coût estimé) ; `LOCALIZE_DAILY_TOKEN_LIMIT` (défaut 50 000) vérifié avant
  l'appel, refus clair si dépassé.
- Variables : `ANTHROPIC_API_KEY` (repli `CLAUDE_API_KEY`), `LOCALIZE_ANTHROPIC_BASE_URL` (`ANTHROPIC_BASE_URL` est ignorée), `LOCALIZE_MODEL` (défaut `claude-haiku-5-5`), `LOCALIZE_DAILY_TOKEN_LIMIT`,
  `LOCALIZE_TRANSLATOR=fake` (tests uniquement). Les tests n'appellent jamais l'API : le client est mocké. Guide d'utilisation : [`docs/guide/localize.md`](docs/guide/localize.md).

### Copie figée de @manga/series-memory

`vendor/series-memory/` contient, à l'identique, `src/`, `migrations/`, `package.json`, `tsconfig.build.json` et les tests sans dépendance au pipeline ni à Postgres (`test/`) de
`packages/series-memory` du repo Manga (https://github.com/ErwannL/Manga) au commit indiqué dans `vendor/series-memory/VENDORED.md`
(version, commit complet, SHA-256 de chaque fichier). **Ne jamais la modifier** : le test `vendored-series-memory.test.ts` échoue
si un fichier diffère. Le code importe `@manga/series-memory` (point d'entrée unique, pas d'import profond).

- Consommation : `npm ci` lance `postinstall` (`scripts/vendor-build.mjs`) qui compile la copie (`tsc -p vendor/series-memory/tsconfig.build.json`
  vers `vendor/series-memory/dist/`, ignoré par git) puis l'installe dans `node_modules/@manga/series-memory`. Relancer à la main : `npm run vendor:build`.
  `vendor/` est exclu du lint et du typecheck du projet (la copie est typée par son propre tsconfig, d'où `tsconfig.base.json`, identique à celui de Manga).
- Mise à jour : `npm run vendor:series-memory -- <sha> <chemin-du-clone-manga>` (ou `MANGA_REPO=...`) recopie les fichiers depuis ce commit
  (git archive, jamais le HEAD) et régénère `VENDORED.md` ; puis `npm run vendor:build`, tests, et commit. Un changement cassant se décide
  avec Fable (carte `inter-projets`), pas ici.

## Assistants IA

**À quoi ça sert.** Un assistant IA apparaît dans un bouton flottant sur le site public. Il répond aux visiteurs (dernière version d'un jeu, notes de version, projets, contact, aide) et aux joueurs connectés (leurs sauvegardes cloud et leurs préinscriptions). Il refuse le hors sujet et les demandes abusives, et il n'agit jamais à la place de la personne (il explique où faire une action). Le code est dans `src/lib/agents/` et `src/components/agent/`.

**Ce qui n'est pas encore éprouvé.** Aucune clé d'API n'a servi jusqu'ici : le vrai modèle n'a jamais répondu, et les seuils du jeu d'évaluation (90 % de bonnes réponses, 100 % de refus corrects) n'ont jamais été mesurés sur lui. En test et en démo, c'est un modèle factice scripté qui répond. La liste complète des limites est dans [`docs/demo/assistant/DEMO.md`](docs/demo/assistant/DEMO.md#ce-qui-ne-marche-pas-encore).

### Variables d'environnement

Serveur uniquement, jamais dans le code. Le modèle de fichier est `.env.example` (aucune valeur réelle). La liste est dans le tableau « Variables d'environnement » ci-dessus. Le point important :

- La clé est lue dans cet ordre : `AGENT_ANTHROPIC_API_KEY`, puis `ANTHROPIC_API_KEY` (celle de Localize), puis `CLAUDE_API_KEY`.
- `AGENT_USER_ENABLED=1` met en ligne l'assistant du site public. La clé seule ne suffit pas : elle est partagée avec Localize, et sa présence ne doit pas publier l'assistant auprès de tous les visiteurs. Toute autre valeur que `1` le laisse fermé.
- `AGENT_MODEL_DRIVER=fake` remplace le modèle par le modèle factice. Il n'est honoré en production qu'avec `E2E_TEST_ROUTES=1` : ne jamais l'activer sur un vrai site.

### Activer et désactiver

- **Activer** : poser une clé d'API **et** `AGENT_USER_ENABLED=1` dans l'environnement du serveur, puis redéployer ou redémarrer. Le bouton apparaît sur les pages publiques (pas dans l'admin).
- **Désactiver** : retirer `AGENT_USER_ENABLED` (ou la mettre à `0`) et redémarrer. Le bouton disparaît des pages et son code n'est plus chargé ; les routes `/api/agent/user/*` répondent « non configuré » et n'appellent plus le modèle. Localize garde sa clé.
- Déployer ce code ne met donc rien en ligne : tant que `AGENT_USER_ENABLED=1` n'est pas posée, rien ne s'affiche, que le serveur ait déjà une clé (pour Localize) ou non.

### Quotas (provisoires)

- 20 messages par heure et par personne (visiteur ou joueur) ; 60 messages par heure et par adresse IP, uniquement si `TRUST_PROXY_HEADER` est réglé.
- 2 dollars par jour UTC et par assistant : une fois atteint, plus aucun appel au modèle ce jour-là.
- Les conversations sont conservées 30 jours ; la personne peut les supprimer à tout moment depuis le panneau.
- Réglables par `AGENT_MESSAGES_PER_HOUR`, `AGENT_MESSAGES_PER_HOUR_IP`, `AGENT_DAILY_COST_CAP_USD` et `AGENT_LOG_RETENTION_DAYS`.

### Commandes

| Commande | Rôle |
|---|---|
| `npm run eval:agents -- --agent user` | Évalue l'assistant sur le **vrai modèle** avec `evals/user.json` (57 cas). Exige une clé d'API, coûte de l'argent, sort en erreur sous les seuils |
| `npm run eval:agents -- --agent user --only id1,id2` | Rejoue seulement ces cas : exécution partielle, les seuils ne sont pas vérifiés |
| `npm run eval:agents -- --agent user --max-cost-usd 0.50` | Budget de l'exécution (1.00 dollar par défaut) : une fois atteint, les cas restants ne sont pas lancés et le code de sortie est 1 |
| `npm test` | Contient une version de l'évaluation sans clé avec le modèle factice : elle ne mesure pas le vrai modèle |
| `npm run demo:assistant` | Démo Playwright de l'assistant (modèle factice), puis `npm run demo:assistant:publish` pour copier captures et vidéo dans `docs/demo/assistant/` |

### Mise en service

1. Créer une clé d'API Claude. Elle va dans le fichier d'environnement du serveur (`AGENT_ANTHROPIC_API_KEY`, ou `ANTHROPIC_API_KEY`) **et** dans le secret GitHub Actions `ANTHROPIC_API_KEY` (Settings > Secrets and variables > Actions). Jamais dans le code, jamais dans un commit. À ce stade l'assistant reste fermé.
2. Pour la CI, utiliser de préférence une **clé dédiée avec un plafond de dépense** chez le fournisseur : le job `agent-eval` exécute le code de la branche avec cette clé, et `--max-cost-usd` n'est qu'une estimation interne.
3. Lancer une première fois `npm run eval:agents -- --agent user` et lire le rapport : c'est la seule mesure du vrai modèle. Régler ensuite les contrôles heuristiques du jeu d'évaluation si besoin.
4. Faire valider par un humain la mention de l'assistant dans la politique de confidentialité.
5. Seulement ensuite, poser `AGENT_USER_ENABLED=1` dans le fichier d'environnement du serveur et redémarrer : c'est ce réglage qui met l'assistant en ligne.

### Pour en savoir plus

- [`docs/agents.md`](docs/agents.md) : contrat du socle des agents (outils, droits, journal, quotas, évaluation).
- [`docs/agent-user.md`](docs/agent-user.md) : l'assistant du site public (outils, base de connaissances, modèle factice, jeu d'évaluation).
- [`docs/demo/assistant/DEMO.md`](docs/demo/assistant/DEMO.md) : la démo, ses captures, et ce qui ne marche pas encore.

## Liens GitHub des projets (chapitre 2)

- Chaque jeu a un champ « Repo » et une case « Afficher le lien public » (décochée par défaut). Le bouton « Voir sur GitHub » n'apparaît que si la case est cochée **et** que le dernier audit enregistré pour ce repo est « accepté » (`canShowRepoLink`, contrôlé à l'enregistrement et à l'affichage).
- Les audits sont enregistrés dans la table `github_audits` (ajout seul, triggers SQLite). `/admin/liens-github` liste les jeux, l'état du lien et du dernier audit ; `/admin/liens-github/<id>` affiche le rapport (Markdown) et l'historique. Tout le staff peut consulter ; seul l'owner importe un rapport JSON (un refus décoche les jeux liés).
- Motifs de refus : `prive_ou_inaccessible`, `secret`, `licence_tierce`, `collaborateur_sans_accord`, `licence_absente`, `faille`. Ne jamais committer de rapport d'audit réel (repo public) : tests et e2e utilisent des rapports fictifs.

### Audit automatique à chaque release

- Quand le webhook GitHub signé reçoit une release publiée (`published` / `released`, prereleases comprises) d'un repo lié à un jeu, `runAutoAudit` (`src/lib/github-audit/auto.ts`) s'exécute **après** la réponse à GitHub (`after()`), sur le SHA du tag si le payload le donne, sinon `target_commitish`. Toute erreur est journalisée sans détail et ne change pas la réponse du webhook.
- Contrôles : repo public et accessible, licence présente, puis secrets (clés AWS, jetons GitHub, clés privées, Slack, Stripe, Google, Anthropic, OpenAI, Discord, affectations `password = "…"` à forte entropie, fichiers `.env`, `*.pem`, `*.key`, `id_rsa`, etc.) dans les **lignes ajoutées** depuis le commit du dernier audit (`compare`) ou, sans base, dans les 30 derniers commits. Les valeurs ne sont jamais reproduites : le rapport donne le type, le fichier, la ligne, le commit court et une empreinte masquée (4 caractères + longueur).
- Règle de sécurité : refus par défaut. Repo privé, 404/403, erreur réseau, 5xx ou limite d'API atteinte => refus `prive_ou_inaccessible` (« audit automatique impossible »). Un risque => audit « refusé » (déclencheur `release`), cases décochées, carte Orqea facultative. L'audit automatique ne peut que maintenir ou retirer : dernier audit accepté + rien trouvé => accepté reconduit ; dernier audit refusé => refus reconduit ; aucun audit précédent et rien trouvé => rien n'est enregistré (le repo reste « non audité », donc sans lien).
- Variables : `GITHUB_TOKEN` (facultatif, relève la limite de l'API et donne accès aux repos privés autorisés), `ORQEA_API_URL` + `ORQEA_API_TOKEN` + `ORQEA_AUDIT_LIST_ID` (carte « [ch2] Lien GitHub désactivé : <repo> », facultative et best-effort).
- Admin : sur `/admin/liens-github/<id>`, le bouton « Relancer l'audit automatique » (owner) audite le HEAD actuel de la branche par défaut.

## Onboarding intelligent (chapitre 3)

Visite guidée générée à partir des données à la première connexion, « Quoi de neuf » aux connexions suivantes (seulement
les changements), visite de l'admin au premier accès du staff, menu « Aide » pour passer, reprendre ou relancer. Progression
enregistrée par compte (`onboarding_progress`, migration 0019), comprise dans l'export et la suppression du compte. Mesure
(taux de complétion, étape abandonnée) dans le tableau de bord admin. Détails, accroches `data-tour` et événements :
[`docs/onboarding.md`](docs/onboarding.md).
