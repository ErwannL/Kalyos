# Audit de phase 2 (carte Orqea #258)

Auditeur : Sonnet (n'a pas écrit ce code). Branche `feat/258-audit`, depuis `claude/wizardly-brown-z9orec`. Complète la recette #229
(README, « Recette avant mise en service »), sans la refaire : les points déjà corrigés en #229 (clés de `login_attempts` hachées, CSP, en-têtes,
limites des webhooks, clé Anthropic en `x-api-key`, test de dérive de l'export RGPD) ne sont pas rouverts. Aucun appel à une API externe réelle,
aucune écriture vers Ascendrya.

Légende : **Bloquant** (corrigé ici, avec test), **Important** (sous-carte à créer, non corrigé), **Mineur** (à noter).

## 1. Synthèse

| # | Gravité | Constat | Statut |
|---|---|---|---|
| B1 | Bloquant | Le plugin Unreal ne compilait pas : `ServerUrl` utilisait un identifiant `Base` jamais déclaré | Corrigé + test |
| B2 | Bloquant | La liste des abonnés (`/admin/abonnements`) affichait les e-mails en clair à l'owner sans entrée dans `audit_log` (contournement du journal de l'export CSV) | Corrigé + tests |
| I1 | Important | Crash reports : aucune rétention ni suppression (archives et contextes pouvant contenir des données personnelles) | Sous-carte |
| I2 | Important | Bot Discord : critère « commandes testées sur un serveur de test » non atteint ; contrat Orqea (`/api/cards`) jamais validé | Sous-carte |
| I3 | Important | SDK Unreal jamais compilé ni exécuté dans Unreal (le défaut B1 en est la preuve) | Sous-carte |
| I4 | Important | Localize : la traduction IA peut écraser une entrée relue entre la sélection et l'écriture | Sous-carte |
| I5 | Important | Classements : scores déclaratifs, sans borne par classement ni validation serveur ; top 10 public | Sous-carte |
| I6 | Important | Aucun test ne garantit qu'une nouvelle page, action ou route d'admin porte une garde (dérive possible) | Sous-carte |
| M1..M9 | Mineur | Voir § 9 | Noté |

## 2. Rôles owner / editor : tableau route → garde

Gardes (`src/lib/auth/guards.ts:16-26`) : `requireUser()` redirige vers `/admin/connexion` sans session (`:17`) ; `requireRole("owner")` répond 403
via `forbidden()` si le rôle diffère (`:24`). Matrice attendue (`src/lib/auth/permissions.ts:3`, README) : création et édition pour `editor` et `owner`,
suppression, comptes, journal, exports et clés pour `owner` seul. Résultat : **aucune route d'admin sans garde, aucun écart avec la matrice**.
Les pages d'une action destructrice n'affichent le bouton qu'à l'owner, mais la garde serveur de l'action reste décisive.

### Pages

| Route | Garde | Preuve |
|---|---|---|
| `/admin` | user | `src/app/admin/page.tsx:19` |
| `/admin/connexion` | publique (formulaire de connexion) | `src/app/admin/connexion/page.tsx` |
| `/admin/jeux`, `/jeux/nouveau`, `/jeux/[id]` | user | `jeux/page.tsx:14`, `nouveau/page.tsx:11`, `[id]/page.tsx:15` |
| `/admin/jeux/[id]` : clé d'ingestion | owner (rendu conditionnel, rotation gardée par l'action) | `[id]/page.tsx:31` |
| `/admin/jeux/[id]/succes`, `/classements` | user | `succes/page.tsx:22`, `classements/page.tsx:22` |
| `/admin/pages`, `/pages/nouveau`, `/pages/[id]` | user | `pages/page.tsx:13`, `nouveau/page.tsx:9`, `[id]/page.tsx:12` |
| `/admin/medias` | user | `medias/page.tsx:14` |
| `/admin/utilisateurs` | **owner** | `utilisateurs/page.tsx:11` |
| `/admin/crashs`, `/crashs/[id]` | user | `crashs/page.tsx:17`, `[id]/page.tsx:15` |
| `/admin/abonnements` | user ; e-mails en clair owner seulement, journalisé (B2) | `abonnements/page.tsx:24-38` |
| `/admin/bugs` | user | `bugs/page.tsx:14` |
| `/admin/journal` | **owner** | `journal/page.tsx:24` |
| `/admin/localize`, `/[id]`, `/[id]/memoire`, `/fichiers/[fileId]` | user | `localize/page.tsx:14`, `[id]/page.tsx:16`, `memoire/page.tsx:18`, `fichiers/[fileId]/page.tsx:26` |
| `/admin/ascendrya` | user ; e-mails en clair owner seulement, journalisé | `ascendrya/page.tsx:61`, `:75-84` |

### Routes API d'admin (route handlers)

| Route | Garde | Preuve |
|---|---|---|
| `GET /admin/abonnements/export` | **owner**, journalisé, non livré si le journal échoue | `abonnements/export/route.ts:10-13` |
| `GET /admin/crashs/rapport/[id]` | user (archive brute, `no-store`, jamais en ligne) | `crashs/rapport/[id]/route.ts:10` |
| `GET /admin/localize/fichiers/[fileId]/export` | user | `localize/fichiers/[fileId]/export/route.ts:10` |

### Actions serveur

| Action | Garde | Preuve |
|---|---|---|
| `logoutAction` | aucune (sans privilège, idempotente, commentée) | `admin/actions.ts:14` |
| `createUserAction` | **owner** | `admin/actions.ts:24` |
| `uploadMediaAction`, `updateAltAction` | user | `medias/actions.ts:16`, `:37` |
| `deleteMediaAction` | **owner** | `medias/actions.ts:55` |
| `saveGameAction`, `togglePublishedAction`, `moveGameAction`, `importReleasesAction` | user | `jeux/actions.ts:19`, `:48`, `:56`, `:80` |
| `deleteGameAction` | **owner** | `jeux/actions.ts:66` |
| `saveAchievementAction`, `saveLeaderboardAction` | user | `jeux/actions-donnees.ts:26`, `:41` |
| `deleteAchievementAction`, `deleteLeaderboardAction` | **owner** | `jeux/actions-donnees.ts:58`, `:65` |
| `savePageAction` / `deletePageAction` | user / **owner** | `pages/actions.ts:15` / `:37` |
| `setCrashStatusAction` / `rotateIngestKeyAction` | user / **owner** | `crashs/actions.ts:13` / `:23` |
| `deleteSubscriptionAction` | **owner** | `abonnements/actions.ts:10` |
| Localize : projet, fichier, entrée, estimation, traduction, mémoire (création/édition) | user | `localize/actions.ts:44`, `:69`, `:98`, `:122`, `:134`, `:163` |
| Localize : suppression de projet, fichier, entrée de mémoire | **owner** | `localize/actions.ts:60`, `:87`, `:194` |

### Routes hors admin (authentification propre)

| Route | Protection | Preuve |
|---|---|---|
| `POST /api/auth/login` | corps borné, limite de débit (#229) | `api/auth/login/route.ts` |
| `POST /api/v1/auth/login` | corps 4 Kio, limite, 401 uniforme | `api/v1/auth/login/route.ts:14-37` |
| Toutes les autres routes `/api/v1/*` (9) | `requirePlayerToken(req, slug)` : jeton Bearer haché, jeton lié au jeu (403 `forbidden_game`) | `src/lib/api/v1.ts:68-78`, appels dans chaque `route.ts` |
| `POST /api/v1/games/[slug]/telemetry` | jeton joueur ou clé d'ingestion, limites joueur et jeu | `telemetry/route.ts:12-26` |
| `POST /api/crash/unreal/[gameSlug]` et `/[key]` | clé d'ingestion comparée en temps constant, limite par IP puis par jeu, corps borné | `crash/http.ts:44-56`, `crash/keys.ts:19-32` |
| `POST /api/discord/interactions` | signature Ed25519 + fenêtre de 5 min, limite par IP | `discord/interactions/route.ts:13-37`, `discord/signature.ts:20-42` |
| `POST /api/webhooks/github` | HMAC, limite par IP, corps borné en flux | `webhooks/github/route.ts:32-52` |
| `GET /api/cron/purge-abonnements` | `CRON_SECRET` en temps constant, 503 sans secret | `subscriptions/cron-auth.ts:6-11` |
| `GET /api/test/mails` | 404 sauf `E2E_TEST_ROUTES=1` | `api/test/mails/route.ts:10` |
| `GET /api/jeux/[slug]/derniere-version`, `/media/[key]` | publiques, jeux publiés seulement, clés de média aléatoires | `derniere-version/route.ts:16`, `media/[key]/route.ts:14` |
| `/compte/*` et actions de compte | `requirePlayer()` | `compte/page.tsx:15`, `compte/actions.ts:70,84,100` |
| `/abonnement/*` | jetons aléatoires, confirmation et désinscription par POST | `abonnement/actions.ts:27-37` |

## 3. Plateforme joueurs et SDK Unreal

- **Cohérence routes / OpenAPI** : `src/lib/api/openapi.test.ts` couvre les 10 opérations de `openapi/v1.yaml`. Les 429 de sauvegarde (`openapi/v1.yaml:206`, `:244`)
  et de score (`:426`) sont documentés et correspondent au code (`platform/rate-limit.ts:26-40`, `platform/leaderboards.ts:113-118`).
- **B1 (Bloquant, corrigé)** : `KalyosClient.cpp:86` retournait `Base + Path`, or le membre s'appelle `BaseUrl` (`KalyosClient.h:27`) et `Base` n'existe nulle
  part : le module ne se compilait pas, donc le critère « SDK REST simple pour Unreal » n'était pas tenu. Corrigé (`BaseUrl` nettoyé, slashs finaux retirés) ;
  test `src/lib/api/sdk-unreal.test.ts` : plus de `Base +`, et chaque appel du SDK (11) correspond à une opération du YAML. Le test échoue sur l'ancien code (vérifié).
- **I3 (Important)** : le plugin n'a jamais été compilé ni lancé dans Unreal (aucun Unreal ici). Sous-carte : compilation UE 5, test Blueprint, test contre un serveur réel.
- **M1 (Mineur)** : le SDK ne gère que les sauvegardes qui sont des objets JSON (`KalyosClient.cpp:63-70`, erreur `unsupported_data`), alors que l'OpenAPI
  accepte toute valeur JSON (`openapi/v1.yaml:651`). Le SDK n'expose ni télémétrie (`/telemetry`) ni lecture de `Retry-After` sur 429, et accepte une `BaseUrl` en `http://`
  (le README demande HTTPS, sans contrôle).
- **I5 (Important)** : `submitScoreSchema` (`platform/validation.ts:25-27`) accepte tout entier sûr ; aucun plafond par classement, aucune vérification serveur. Un joueur peut
  poser un score arbitraire sur un classement dont le top 10 est public (`api/v1/games/[slug]/leaderboards/[key]/scores/route.ts:17-19`). À traiter : bornes min/max
  configurables par classement, éventuellement signature côté jeu.
- **M2 (Mineur)** : `unlockAchievement` n'a pas de limite de débit (`achievements/[key]/unlock/route.ts:12`) ; la limite de score est par joueur et non par jeu
  (`platform/rate-limit.ts:28`) ; un jeton reste valable 30 jours après dépublication du jeu (`players/tokens.ts:10`, `verifyApiToken` ne contrôle pas `games.published`).
- Points conformes : jeton haché en base, lié au jeu, `Cache-Control: no-store`, erreurs JSON uniformes sans détail SQL (`api/v1.ts:42-48`), limite d'écriture de sauvegarde (30/min).

## 4. Crash reports

- Conformes : clé d'ingestion comparée en temps constant avec leurre pour jeu inconnu (`crash/keys.ts:17-32`), limite par IP avant authentification (`crash/http.ts:44-47`),
  idempotence sur le CrashGUID (`crash/ingest.ts:54-61`), archives en store Blob privé seulement (`adb5d3f`), téléchargement réservé au staff.
- **I1 (Important)** : aucune rétention ni suppression des rapports et archives (aucune fonction de suppression dans `src/lib/crash/queries.ts`, seul cron : `vercel.json:2`, purge des
  abonnements). Un contexte de crash Unreal et les journaux joints peuvent contenir noms d'utilisateur, chemins et identifiants machine (RGPD : données minimales, suppression). À faire :
  durée de conservation (ex. 90 jours), purge planifiée des rapports et des blobs, suppression manuelle owner, mention dans `/confidentialite`.
- **M3 (Mineur)** : la clé d'ingestion est stockée en clair (`db/schema.ts:286`, nécessaire pour la réafficher à l'owner) et passe en chemin ou en `?key=` (journaux d'accès de l'hébergeur).
  Sans `TRUST_PROXY_HEADER`, seules les limites par jeu (après authentification) s'appliquent, donc des requêtes anonymes coûtent une requête SQL chacune.

## 5. Bot Discord

- Conforme : signature vérifiée sur les octets bruts (`discord/signature.ts:25-42`), mentions neutralisées (`discord/text.ts:4-6`), `allowed_mentions: {parse: []}` (`discord/announce.ts:56`),
  `redirect: "error"` et timeout sur les appels sortants, limite de 5 signalements (`bugLimitKey`), annonce de release une seule fois (`announce.ts:36-47`).
- **I2 (Important)** : le critère de fin « commandes testées sur un serveur de test » n'est pas atteint (README § Bot Discord : « non fait : aucun jeton disponible »). Le client Orqea
  suppose `POST {ORQEA_API_URL}/api/cards` avec `{list_id, title, description}` (`orqea/client.ts:32`, `:54`, `:60`) : contrat jamais validé contre le vrai Orqea (le repli en base fonctionne).
  À faire : enregistrer les commandes (`npm run discord:register`) sur un serveur de test, vérifier la carte créée dans Orqea.
- **M4 (Mineur)** : aucune liste de serveurs autorisés (`guild_id` jamais lu) : `/stats` expose joueurs actifs et crashs à tout serveur où le bot serait ajouté. Le corps est lu en entier
  (`request.text()`, `discord/interactions/route.ts:27`) avant le contrôle de taille quand `Content-Length` est absent, contrairement à la route GitHub qui lit en flux.

## 6. Kalyos Localize

- Conforme : import et export testés aller-retour (`e2e/localize.spec.ts`, `formats.test.ts`), quota journalier vérifié avant l'appel (`localize/service.ts:286`), clé IA côté serveur,
  traducteur factice interdit en production sans `E2E_TEST_ROUTES` (`localize/get-translator.ts:11-14`), erreurs du fournisseur masquées (`admin/localize/actions.ts:147-148`).
- **I4 (Important)** : `translateEntries` sélectionne les entrées éligibles (hors « relu »), appelle le modèle (jusqu'à 60 s par lot, plusieurs lots), puis écrit
  `UPDATE … WHERE id AND file_id` sans condition sur l'état (`localize/service.ts:300`). Une entrée relue et validée par un humain pendant l'appel est écrasée par la traduction IA,
  en contradiction avec « une entrée relue n'est jamais écrasée » (`service.ts:226`). Correctif : ajouter `state <> 'relu'` à la clause `WHERE`.
- **M5 (Mineur)** : le quota est lu avant l'appel et décompté après (`service.ts:286`, `usage.ts recordUsage`) : deux traductions simultanées du même utilisateur peuvent dépasser la limite
  d'un lot. Un export CSV peut contenir des cellules débutant par `=` (injection de formule à l'ouverture dans un tableur) : sans perte voulue, donc non filtré, à documenter.
- Mémoire de série : copie figée de `@manga/series-memory` avec contrôle d'intégrité (#229), non rouverte.

## 7. Journal des consultations d'e-mails (audit_log)

- Conforme : entrées sans e-mail (clés et valeurs filtrées, `audit/index.ts:12-23`), écriture avant l'affichage Ascendrya (`admin/ascendrya/page.tsx:75-84`), export non livré si l'écriture
  échoue (`export/route.ts:13`), rétention d'un an purgée par le cron, page `/admin/journal` réservée à l'owner (`journal/page.tsx:24`), vue masquée de l'editor non journalisée.
- **B2 (Bloquant, corrigé)** : `/admin/abonnements` affichait `s.email` en clair à l'owner (ancien `page.tsx:92`) sur 50 lignes par page, filtrable par liste, sans écrire dans `audit_log`.
  C'est la même donnée que l'export CSV journalisé : le journal était contournable en paginant. Correctif : `recordSubscriptionsView` (`audit/index.ts`) appelée avant l'affichage,
  même règle d'échec (journal indisponible : adresses masquées, `abonnements/page.tsx:27-38`), cible « Liste des abonnés » dans `/admin/journal`. Tests : unitaire
  (`audit/audit.test.ts`, owner journalisé, editor non, aucun `@`), e2e (`e2e/ascendrya.spec.ts`, la consultation apparaît dans le journal).
- **M6 (Mineur)** : `/admin/utilisateurs` affiche les e-mails du staff à l'owner sans journal (données du personnel, hors périmètre du journal de la carte #228).

## 8. Accessibilité et Lighthouse

- Accessibilité : axe WCAG 2 A/AA en e2e sur 10 pages publiques, 12 pages d'admin, accueil en `prefers-reduced-motion` (`e2e/accessibilite.spec.ts:7-33`) : tous verts ; mobile 375x812,
  clavier et mode sans WebGL couverts par `e2e/home.spec.ts` et la même spec. Lighthouse accessibilité (mesure locale) : `/studio` 100, `/jeux/ascendrya` 100.
- **M7 (Mineur)** : l'e2e axe ne parcourt pas les pages à paramètre (`/admin/jeux/[id]`, `/crashs/[id]`, `/localize/[id]`, `/localize/fichiers/[fileId]`, `/pages/[id]`) ni `/compte` connecté, qui portent
  les formulaires les plus riches.
- Lighthouse performance, mode dégradé (`--disable-webgl`, preset mobile, Lighthouse 12, build de production, **après** la CSP à nonce et le rendu dynamique du layout) : `/` **95**
  (FCP 0,8 s, LCP 2,4 s, TBT 200 ms, CLS 0), `/studio` **97**, `/jeux/ascendrya` **99**. Critère ≥ 80 respecté. Le score de `/` a perdu 1 point par rapport à #229 (96) : bruit de mesure plausible,
  la CSP n'a pas d'effet mesurable.
- **M8 (Mineur)** : le job CI `lighthouse` ne mesure que `/` (`.github/workflows/ci.yml:50`) ; les pages studio et jeux ne sont pas protégées contre une régression.

## 9. Écarts avec le backlog de CLAUDE.md, critère de fin par critère de fin

| Prio | Lot | Critère de fin | Verdict | Preuve ou écart |
|---|---|---|---|---|
| P0 | Site vitrine | Lighthouse perf ≥ 80 en mode dégradé | Atteint | 95 / 97 / 99 (§ 8), job CI `ci.yml:27-53` |
| P0 | Mode dégradé automatique | Testé en navigateur sans WebGL | Atteint | `e2e/home.spec.ts:13`, `e2e/accessibilite.spec.ts` (sans WebGL, reduced-motion) |
| P0 | Admin Kalyos | CRUD complet testé | Atteint | `e2e/content.spec.ts`, `admin/permissions.test.ts`, rôles § 2 |
| P0 | Liaison GitHub | Fonctionne avec une release de `idleproject` | Atteint sur fixture réelle | `e2e/github.spec.ts`, `src/lib/github/fixtures/release-published.json` (release `ErwannL/idleproject` v10.39.0, webhook signé). Aucun appel réel à GitHub fait ici |
| P0 | Liaison Ascendrya | Préinscriptions visibles dans Kalyos | Atteint (faux serveur) | `e2e/ascendrya.spec.ts`, `e2e/fake-ascendrya.mjs` ; **contrainte** : le client n'envoie qu'un `POST /api/admin/login` d'authentification, le reste est `GET` (`ascendrya/client.ts:104`, `:135-143`), aucune écriture de données |
| P1 | Plateforme joueurs | API documentée, SDK REST simple pour Unreal | Partiel | API documentée et testée ; SDK : B1 corrigé, I3 (jamais compilé dans Unreal) |
| P1 | Crash reports et télémétrie | Rapport de test reçu et classé | Atteint, avec écart RGPD | `e2e/crash.spec.ts` ; I1 (rétention) |
| P1 | Tableau de bord admin | Graphiques à jour | Atteint | `e2e/dashboard.spec.ts` |
| P1 | Bot Discord | Commandes testées sur un serveur de test | **Non atteint** | I2 : tests unitaires et e2e signés seulement |
| P2 | Kalyos Localize | Aller-retour import/export sans perte | Atteint | `e2e/localize.spec.ts:25`, `formats.test.ts` ; I4 à corriger |
| P2 | Newsletter et préinscriptions jeux 5 et 6 | Formulaire conforme RGPD | Atteint | `e2e/newsletter.spec.ts`, consentement non précoché, double opt-in |

### Autres mineurs

- **M9 (Mineur)** : README obsolète : « Reportés : pas de limite d'écriture par joueur sur les sauvegardes cloud » (`README.md:308`) alors que la limite existe (commit `d90c5d4`) ; le même alinéa
  mentionne encore les archives de crash sans store (traité par `adb5d3f`, à reformuler).
- **I6 (Important)** : les gardes sont vérifiées à la main. `admin/permissions.test.ts` n'exerce que 3 à 4 actions. Une page, action ou route ajoutée sans `requireUser`/`requireRole` ne ferait
  échouer aucun test. À faire : test de dérive qui lit chaque `page.tsx`, `route.ts` et `actions*.ts` sous `src/app/admin` et exige une garde (liste d'exceptions : `connexion`, `logoutAction`).

## 10. Vérifications exécutées

`npm run vendor:build` OK ; `npm run lint` OK ; `npm run typecheck` OK ; `npm test` : 36 fichiers, 395 tests OK après correctifs ; `npm run build` OK ;
`npm run test:e2e` : 72 passés (sans `playwright install`) ; Lighthouse local comme au § 8.
