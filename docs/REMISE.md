# Remise du chantier Kalyos (carte Orqea #294)

Cette page est un état des lieux honnête : ce qui est livré, ce qui ne marche pas encore, ce qui n'a jamais été essayé en réel. Elle **renvoie** aux autres documents sans les recopier.
Pour mettre le site en service, suivre la [checklist de mise en service](MISE_EN_SERVICE_CHECKLIST.md) (étapes 1 à 16, un contrôle par étape, puis « Ce qui fera passer les cartes en Fait »).
Règle de lecture : chaque affirmation donne sa preuve (fichier ou commit). Sans preuve trouvée : **non vérifié**.

## a) État de la branche

- Branche : `claude/wizardly-brown-z9orec`, commit `cda5c2c` (`git rev-parse --short HEAD` au moment de la rédaction).
- Dernier run CI vert de la branche, sur ce même commit `cda5c2c3cf7afca8bc80b641f39d1e42c0139c2d` : <https://github.com/ErwannL/Kalyos/actions/runs/48378687843>
  (obtenu par `gh api "repos/ErwannL/Kalyos/actions/runs?branch=claude/wizardly-brown-z9orec&status=success&per_page=1" --jq '.workflow_runs[0].html_url'`).
- Cette page est ajoutée sur la branche `docs/294-remise` (non mergée, non poussée) : la CI de cette branche n'a donc pas encore tourné.

## b) Ce qui est livré, par carte

La preuve est un fichier de test ou de code présent à ce commit, ou un SHA retrouvé avec `git log --grep` / `git log` (les commits des lots 197 à 207 ne portent pas le numéro de carte : le rattachement vient des noms de branches `feat/<carte>-…` et de l'ordre du backlog de `CLAUDE.md`).

### Backlog (197 à 207)

| Carte | Livré | Preuve |
|---|---|---|
| 197 | Site vitrine : accueil 3D / légère, studio, pages jeux, pages légales | `75d432d`, `e04cf3e` ; `e2e/home.spec.ts` ; Lighthouse performance en mode dégradé 95 / 97 / 99 (`docs/audit-phase2.md` § 8) |
| 198 | Mode dégradé automatique (sans WebGL, FPS bas, `prefers-reduced-motion`) | `7ad8466`, `a232838`, `41a4ddb` ; `e2e/home.spec.ts`, `e2e/accessibilite.spec.ts` (rattachement à 198 : déduit de l'ordre du backlog, pas de branche `feat/198-*` : non vérifié) |
| 199 | Admin : auth par rôles, CRUD jeux, pages, médias | `9c35edf`, `97034c3` ; `e2e/admin.spec.ts`, `e2e/content.spec.ts` |
| 200 | Liaison GitHub : webhook de release, changelog, « mise à jour disponible » | `098a14f` ; `e2e/github.spec.ts`, `src/lib/github/fixtures/release-published.json` (release `v10.39.0` d'`ErwannL/idleproject`, webhook signé en local) |
| 201 | Préinscriptions Ascendrya visibles dans l'admin Kalyos | `ab841a8` ; `e2e/ascendrya.spec.ts`, `e2e/fake-ascendrya.mjs` (faux serveur) |
| 202 | Plateforme joueurs : comptes, sessions, API v1, sauvegardes cloud, succès, classements, SDK Unreal | `f502be3`, `e7821d1`, `d4ec3a0`, `398b422` ; `docs/api-v1.md`, `openapi/v1.yaml`, `sdk/unreal/`, `e2e/players.spec.ts`, `e2e/donnees.spec.ts` |
| 203 | Crash reports et télémétrie (endpoint compatible Crash Reporter d'Unreal, regroupement par version) | `f9e3a7a`, `6ffa019` ; `e2e/crash.spec.ts` |
| 204 | Tableau de bord admin | `9bcf3d4` ; `e2e/dashboard.spec.ts` |
| 205 | Bot Discord : endpoint d'interactions signé, `/stats`, `/release`, `/bug`, annonces de releases, repli en base pour les bugs | `96940c9`, `33f4176` ; `e2e/discord.spec.ts` |
| 206 | Kalyos Localize : import/export CSV et PO, traduction IA, quota, mémoire de série | `dd4ae44`, `c119bed`, `7af3407`, `53c11e8` ; `e2e/localize.spec.ts` |
| 207 | Newsletter et préinscriptions (jeux 5 et 6), double opt-in | `6e7e423`, `1091657` ; `e2e/newsletter.spec.ts` |

### Suites

| Carte | Livré | Preuve |
|---|---|---|
| 228 | Journal des consultations de données personnelles, mentions légales, copie figée de `@manga/series-memory` | `4c352c2`, `3af0b23`, `5a7a8c7` ; `vendor/series-memory/VENDORED.md` |
| 229 | Recette sécurité, RGPD, accessibilité, mobile, Lighthouse | `d0a51e1`, `8c3ffeb`, `bae559e`, `c09dd6e` ; README « Recette avant mise en service » |
| 238 | Adaptateur Vercel Blob (médias publics, archives de crash en store privé) | `a9824b6`, `adb5d3f` ; `src/lib/media/blob-storage.ts` (testé avec des faux, voir d) |
| 242 | Limite d'écriture des sauvegardes cloud (30/min par joueur et par jeu) | `d90c5d4` |
| 243 | Démo vidéo et captures produites par la CI | `e457d96`, `53ea5fb`, `ace3fd7` ; `demo/demo.spec.ts`, `.github/workflows/ci.yml` (job `demo`), `docs/demo/captures/` |
| 246 | CSP stricte avec nonce par requête | `b19c568`, `d7cc04e` ; `e2e/csp.spec.ts` |
| 254 | Newsletter rattachée au compte joueur (export RGPD, suppression) | `c008391`, `3ff5b39` ; `e2e/compte-newsletter.spec.ts` |
| 258 | Audit de phase 2 (2 bloquants corrigés : SDK Unreal qui ne compilait pas, journal contournable) | `66f947c`, `02ac1dd`, `5dfddd7` ; `docs/audit-phase2.md` |
| 262 | Espace presse public `/presse` géré depuis l'admin | `3dfc75e` ; `e2e/presse.spec.ts` |
| 268 | Suites de l'audit : rétention des crashs, Localize sans écrasement, bornes de score, test de dérive des gardes | `d1defb9`, `7118b54`, `dfb12f0`, `a3a759c`, `1234064` |
| 273 | Site public en anglais (`/en`), admin en anglais, guide utilisateur, scripts vidéo | `30300a6`, `1fb0960`, `5023175`, `82c37dd` ; `e2e/i18n.spec.ts`, `e2e/admin-i18n.spec.ts`, `docs/guide/` |
| 285 | Répétition à blanc de la mise en service et checklist | `6c4b55d`, `baa48b3`, `cda5c2c` ; [`MISE_EN_SERVICE_CHECKLIST.md`](MISE_EN_SERVICE_CHECKLIST.md), README « Répétition à blanc » |

### Refonte visuelle, cube 3D et vidéos

| Sujet | Livré | Preuve |
|---|---|---|
| Refonte visuelle « Atelier de jeu » | Tokens, polices auto-hébergées, grain papier | `6f96d84`, `16c085d` (merge `6fc10fe`) |
| Cube 3D | Cube en accueil, zoom vers la scène intérieure, transitions de page en cube, textures Fraunces / JetBrains Mono | `d229c83`, `f482cac`, `a29ffc2` (merge `638e9bf`) ; `src/components/CubeScene.tsx`, `src/lib/cube/`, `e2e/cube.spec.ts` |
| Vidéos | Mode capture déterministe, démo guidée et pub rendues image par image | `9ee9c7f`, `0ff8f3f`, `52ccddb` ; `docs/demo/kalyos-demo.mp4`, `docs/demo/kalyos-pub.mp4`, `e2e/capture.spec.ts` |

## c) Ce qui ne marche pas encore (limites connues)

Sources : [`demo/DEMO.md`](../demo/DEMO.md) (« Ce qui ne marche pas encore »), [`audit-phase2.md`](audit-phase2.md), README.

- **Bot Discord** : le critère de fin « commandes testées sur un serveur de test » n'est **pas atteint** (README § Bot Discord : « non fait dans ce dépôt : aucun jeton disponible »). Le contrat Orqea (`POST {ORQEA_API_URL}/api/cards`, `src/lib/orqea/client.ts`) n'a jamais été validé contre le vrai Orqea ; le repli en base (`/admin/bugs`) fonctionne. Aucune liste de serveurs Discord autorisés (audit M4).
- **SDK Unreal** : ne gère que les sauvegardes qui sont des objets JSON, n'expose pas la télémétrie, ne lit pas `Retry-After`, accepte une `BaseUrl` en `http://` (audit M1).
- **Plateforme joueurs** : le déblocage de succès n'a pas de limite de débit propre ; un jeton reste valable 30 jours après dépublication du jeu (audit M2).
- **Crash reports** : la clé d'ingestion est stockée en clair (nécessaire pour la réafficher) ; sans `TRUST_PROXY_HEADER` il n'y a pas de limite par IP (audit M3). Sans `BLOB_CRASH_READ_WRITE_TOKEN`, aucune archive n'est conservée.
- **Localize** : un export CSV peut contenir des cellules commençant par `=` (injection de formule dans un tableur, non filtré volontairement) ; le quota peut être dépassé d'un lot en cas de deux traductions simultanées (audit M5).
- **Tests d'accessibilité** : pages à paramètre et `/compte` connecté non parcourues par axe (audit M7). Le job CI Lighthouse ne mesure que `/` (audit M8).
- **Textes légaux** : `mentions-legales` contient encore « À compléter » (`src/content/seed-pages.ts:117-119`) ; à relire, voir checklist étape 16.
- **Démo** : les données sont simulées ; la 3D n'apparaît que si le poste de rendu a WebGL (DEMO.md). Les vidéos n'ont pas de musique, et l'adresse de fin de pub est un espace réservé `kalyos.example` (`docs/demo/README.md`).
- **Documentation** : `docs/guide/localize.md` (ligne 5) dit encore que la traduction IA n'a jamais été jouée avec une vraie clé ; voir d) pour l'essai réel signalé depuis. Non harmonisé ici.
- Les points I1, I4, I5, I6 de l'audit ont été corrigés par la carte 268 (commits ci-dessus) ; M6 et M9 (README) : non revérifiés ici.

## d) Ce qui n'a JAMAIS été essayé en réel

Aucune de ces intégrations n'a été exécutée contre le vrai service (tout est mocké, simulé ou sur disque : DEMO.md, checklist en en-tête, audit). La checklist les fait passer une à une.

| Élément | État | Où le faire |
|---|---|---|
| SDK Unreal compilé | Jamais compilé dans Unreal (l'audit B1 prouve qu'il ne compilait pas avant `02ac1dd`) ; seul l'endpoint REST est testé (`src/lib/api/sdk-unreal.test.ts`) | audit I3 ; hors checklist |
| Vrai CrashReportClient d'Unreal | Jamais essayé ; seule une archive factice (`npm run crash:sample`) a été envoyée | checklist, #238 point 2 (l'archive factice) ; le vrai client n'a pas d'étape |
| Bot Discord sur un vrai serveur | Jamais | checklist étape 14 et « #205 » |
| Webhook GitHub réel sur `idleproject` | Jamais (webhook signé en local, fixture d'une vraie release) | checklist étape 12 et « #200 » |
| Liaison Ascendrya réelle | Jamais (faux serveur `e2e/fake-ascendrya.mjs`) | checklist étape 13 et « #201 » |
| Stores Vercel Blob réels | Jamais (adaptateur testé avec des faux jetons : `src/lib/media/blob-storage.test.ts`) | checklist étapes 3, 4 et « #238 » |
| SMTP réel | Jamais (mailer en mémoire) | checklist étape 9 |

**Exception : Localize avec la vraie clé Claude a réussi, une seule fois, avec quelques tokens.** Le commit associé est `59baa79` (« clé Claude lue aussi dans CLAUDE_API_KEY et URL officielle forcée »), qui suit le correctif `bae559e` d'un premier essai réel en 401 (clé envoyée dans le mauvais en-tête). Cette information vient de la demande de remise ; le dépôt ne contient **que** ces commits correctifs, aucune trace de la sortie de l'essai : le succès lui-même est donc **non vérifié par le dépôt**, et il n'a pas été rejoué depuis (ni en production). Pour le reproduire : checklist, variable `ANTHROPIC_API_KEY`, puis « Traduire (IA) » dans `/admin/localize`.

## e) Vidéos et captures

- Galerie : [`docs/demo/README.md`](demo/README.md)
- Démo guidée (131 s) : [`docs/demo/kalyos-demo.mp4`](demo/kalyos-demo.mp4), affiche [`kalyos-demo-affiche.png`](demo/kalyos-demo-affiche.png)
- Pub (30 s) : [`docs/demo/kalyos-pub.mp4`](demo/kalyos-pub.mp4), affiche [`kalyos-pub-affiche.png`](demo/kalyos-pub-affiche.png)
- 41 captures : [`docs/demo/captures/`](demo/captures/) ; captures clés de la pub : [`docs/demo/pub/`](demo/pub/) ; cube : [`docs/demo/cube/`](demo/cube/)
- Mode d'emploi de la démo : [`demo/DEMO.md`](../demo/DEMO.md)

## Sécurité : vérifications finales

Relecture faite le 2026-12-09 sur `cda5c2c`, sans aucun appel externe en écriture. Lecture seule du dépôt.

### 1. Rien ne modifie `idleproject` ni Ascendrya en production

Commandes exécutées :

```bash
grep -rnE "fetch\(|method:|https?://" src/lib/ascendrya src/lib/github scripts --include=*.ts --include=*.mts --include=*.mjs | grep -v "\.test\.\|fixtures"
grep -rnE "fetch\(|\.request\(|https\.request|http\.request|axios|got\(|undici|XMLHttpRequest" src scripts e2e/*.mjs demo next.config.ts -l | grep -v "\.test\."
grep -nE "curl|gh |git push|secrets\.|permissions|contents:|ascendrya|idleproject" .github/workflows/*
grep -nE "git (push|clone|archive|fetch)|gh |curl|execSync|spawn" scripts/*
```

Résultat :

| Cible | Appel sortant | Fichier |
|---|---|---|
| Ascendrya | `POST {ASCENDRYA_API_URL}/api/admin/login` (authentification) | `src/lib/ascendrya/client.ts:104` |
| Ascendrya | `GET /api/admin/stats` et `GET /api/admin/preregistrations?…` (sans `method` : GET par défaut) | `src/lib/ascendrya/client.ts` (`authed`, l. 120-146) |
| GitHub | `GET https://api.github.com/repos/{repo}/releases?per_page=20` (aucun `method`, donc GET) | `src/lib/github/client.ts:33` |
| GitHub (réception) | Le webhook est **entrant** (`/api/webhooks/github`), signé ; Kalyos n'écrit rien chez GitHub | `src/app/api/webhooks/github/` |
| Autres | `scripts/discord-register.mts:22` : `PUT` vers l'API Discord (enregistrement des commandes du bot, lancé à la main ; ni Ascendrya ni GitHub) ; `scripts/vendor-series-memory.mts` : `git archive`/`rev-parse` du dépôt Manga en lecture ; aucun `curl`, `gh` ni `git push` dans `scripts/` ni dans `.github/workflows/` (un seul `curl` GET sur `localhost` dans `ci.yml`) | |

Conclusion : côté Ascendrya, **un seul POST (login)** et des GET ; côté GitHub, **un seul GET**. Aucun chemin du dépôt n'écrit dans `idleproject` ni dans l'admin d'Ascendrya. Aucun script de `scripts/` ne mentionne Ascendrya ni `idleproject`. Limite de cette vérification : lecture statique (le HTTP réel dépend aussi des bibliothèques appelées) ; le POST de login ne crée pas de donnée métier, mais ouvre une session côté Ascendrya et peut être limité en débit (429 géré).

### 2. Aucun secret réel dans le dépôt

Commandes exécutées (sur les 114 commits de tous les refs, `git rev-list --all`) :

```bash
for p in 'sk-ant-[A-Za-z0-9_-]{10,}' 'ghp_[A-Za-z0-9]{20,}' 'github_pat_[A-Za-z0-9_]{20,}' 'gh[ousr]_[A-Za-z0-9]{30,}' \
         'xox[baprs]-[A-Za-z0-9-]{10,}' 'AKIA[0-9A-Z]{16}' 'BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY' \
         '[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}' 'vercel_blob_rw_[A-Za-z0-9_]{10,}' \
         'libsql://[a-z0-9-]+\.turso\.io'; do git grep -nIE "$p" $(git rev-list --all) -- . ; done
git log --all --name-only --format= | sort -u | grep -iE "\.env|\.pem|\.key|id_rsa|credentials"
git grep -nIiE "discord.*token['\"]? *[:=] *['\"][A-Za-z0-9._-]{30,}" $(git rev-list --all)
```

Résultat : zéro occurrence pour `sk-ant`, `ghp_`, `github_pat_`, `gho_/ghu_/ghs_/ghr_`, `xox*`, `AKIA`, clés privées PEM, jeton de bot Discord, URL Turso. Une seule famille de correspondances : `vercel_blob_rw_Store123_secret` dans `src/lib/media/blob-storage.test.ts` (lignes 30, 167-183), un **faux jeton de test** évident. Le seul fichier d'environnement jamais versionné est `.env.example`.
Limite : la recherche par motifs ne prouve pas l'absence de secret sans format reconnaissable (mot de passe, `CRON_SECRET`) ; non vérifié au-delà des motifs ci-dessus.
