# Recette locale : cartes #200, #201, #205 et #238

Preuve de bout en bout, **dans ce conteneur, sans aucun déploiement** (10 décembre 2026).
Application Kalyos en build de production (`npm run build` puis `next start`), base libSQL en fichier local, comme la configuration e2e.
Aucun appel à `ascendrya.com`, aucune écriture sur GitHub, aucun appel à l'API Claude. Tous les secrets ci-dessous sont des valeurs jetables générées pour l'occasion et ne sont pas dans le dépôt.

| Carte | Verdict | Résumé |
|---|---|---|
| #200 GitHub | **Prouvée** pour la chaîne Kalyos ; la « release » vient d'un tag réel (voir réserve) | webhook signé -> changelog, bandeau, JSON, annonce Discord |
| #201 Ascendrya | **Prouvée** contre le vrai code d'`idleproject` lancé en local | 4 préinscriptions visibles dans `/admin/ascendrya` |
| #205 Discord | **Prouvée** pour le format et la signature ; pas de vrai serveur Discord | PING, stats, release, bug, annonce capturée |
| #238 Vercel Blob | **Prouvée** contre un émulateur local de l'API (écriture, lecture, privé/public) | médias et archive de crash atterrissent dans l'émulateur |

Les écrans sont dans `captures/` (PNG, `deviceScaleFactor` 1), les requêtes et réponses brutes dans `preuves/`, les petits outils de test dans `outils/`.

## Montage

- Kalyos : `DATABASE_URL=file:…/kalyos.db`, `npm run db:migrate`, `db:seed`, `admin:create` (compte owner jetable), `npm run build`, `next start -p 3300`.
- `GITHUB_WEBHOOK_SECRET` et la paire Ed25519 Discord ont été générés localement (`openssl`/`node:crypto`), les jetons Blob sont factices au format `vercel_blob_rw_<store>_<secret>`.
- `idleproject` cloné en lecture seule dans le dossier de travail (jamais de commit ni de push dessus), lancé avec `node server/index.mjs`, sa propre base SQLite et un compte admin local.
- `outils/preload.cjs` (variable `UNDICI_PATH` = chemin du paquet `undici` de `node_modules` ; chargé par `NODE_OPTIONS` **uniquement dans le processus Kalyos de test**) redirige vers des serveurs locaux les requêtes sortantes vers `*.blob.vercel-storage.com` et `discord.com`, et rien d'autre. Le code de Kalyos n'est pas modifié : il croit parler à Discord et à Vercel Blob. Chaque redirection est journalisée (`preuves/205-238-redirections-reseau-locales.txt`).

## #200 : liaison GitHub

**Réserve importante sur la « vraie release ».** L'API GitHub n'était pas accessible pour `ErwannL/idleproject` depuis cette session (`gh api repos/ErwannL/idleproject/releases` répond 403 « GitHub access to this repository is not enabled for this session »). Seul `git` en lecture a fonctionné. Le dépôt a des **tags** (`v10.40.0` est le dernier) mais je n'ai pas pu vérifier s'il a des GitHub Releases. Le payload est donc construit à partir du **tag réel `v10.40.0`** :

- `tag_name` `v10.40.0`, commit `02775d29a68a1db504034fef1246e1464994e990`, date du commit `2026-12-08T21:52:20Z` ;
- titre et notes : section `v10.40.0` du fichier `docs/RELEASE_NOTES.md` **au tag** (contenu réel) ;
- `id` : GitHub n'en fournissant pas pour un simple tag, il est dérivé des 8 premiers caractères du SHA (`41377065`).

C'est donc le contenu réel d'`idleproject`, mais dans une enveloppe fabriquée. Le payload complet est dans `preuves/200-payload-release-v10.40.0.json`.

Déroulé (`outils/github-step2.mjs`, résultats dans `preuves/200-webhook-reponses.txt`) :

1. Admin : Ascendrya relié au repo `ErwannL/idleproject` (`captures/200-admin-repo-relie.png`).
2. `ping` signé -> `200 {"ok":true,"message":"pong"}`.
3. release signée avec un **mauvais** secret -> `401 Signature invalide.`
4. release signée HMAC-SHA256 avec le secret local -> `200 Release enregistrée.` ; rejouée -> `200` sans doublon (une seule annonce Discord).
5. `captures/200-page-jeu-changelog-banniere.png` : la page `/jeux/ascendrya` affiche le bandeau « Mise à jour disponible : v10.40.0 » et le changelog.
6. `GET /api/jeux/ascendrya/derniere-version` (`preuves/200-derniere-version.txt`) :

```json
{"tag":"v10.40.0","name":"Ascendrya v10.40.0 — Équilibrage : missions et boucle de jeu","publishedAt":"2026-12-08T21:52:20.000Z","url":"https://github.com/ErwannL/idleproject/releases/tag/v10.40.0"}
```

**Reste impossible sans service réel** : la livraison réelle par GitHub (réglage du webhook côté `idleproject`, en-têtes `X-GitHub-Delivery` réels) et l'import manuel « Importer les releases » (appel sortant à l'API GitHub, interdit ici).

## #201 : liaison Ascendrya

Lecture du code d'`idleproject` : `server/app.mjs` expose `POST /api/preregister` (public), `POST /api/admin/login` (jeton de session) et `GET /api/admin/preregistrations`, exactement ce que consomme `src/lib/ascendrya/client.ts`. Le serveur tourne avec Node 22 seul (`node:sqlite`, aucune dépendance à installer), avec `DB_FILE` local et `ADMIN_PASSWORD_HASH` généré par sa propre fonction `hashPassword` (compte `erwann`).

1. 4 préinscriptions factices créées par l'API publique (`alice`, `bob`, `clara` en `fr`, `dave` en `en`, adresses `@example.org`).
2. Kalyos configuré avec `ASCENDRYA_API_URL=http://127.0.0.1:<port local>` et le compte local.
3. `captures/201-admin-ascendrya-preinscriptions.png` : `/admin/ascendrya` affiche 4 préinscriptions (3 FR, 1 EN) et les chiffres clés. Données brutes : `preuves/201-idleproject-preinscriptions.json`, journal du serveur : `preuves/201-idleproject-journal.txt`.

**Reste impossible** : vérifier le compte dédié `kalyos` sur la vraie base d'Ascendrya, le comportement derrière le vrai domaine (TLS, limites de débit réelles) et les vrais volumes. Les e-mails de confirmation d'Ascendrya ne sont pas envoyés (pas de clé Brevo, ils sont journalisés).

## #205 : bot Discord

Paire Ed25519 générée localement ; la clé publique est donnée à Kalyos (`DISCORD_PUBLIC_KEY`). `outils/discord-run.mjs` signe `horodatage + corps` comme Discord et envoie des interactions au format complet (`id`, `application_id`, `token`, `guild_id`, `member.user`…). Requêtes et réponses : `preuves/205-interactions-requetes-reponses.json`.

| Requête | Réponse |
|---|---|
| PING (type 1) | 200 `{"type":1}` |
| `/stats` | 200, embed « Statistiques · tous les jeux » (dernière release : Ascendrya v10.40.0) |
| `/stats jeu:ascendrya` | 200, embed « Statistiques · Ascendrya » |
| `/stats jeu:inexistant` | 200, message éphémère « Jeu introuvable. » |
| `/release jeu:ascendrya` | 200, embed Ascendrya v10.40.0 avec lien |
| `/bug` | 200, « Merci ! Bug transmis (signalement enregistré n° …) » |
| autocomplétion (type 4) | 200, type 8, choix `ascendrya` |
| signature altérée / horodatage périmé / sans signature | 401 |

Le `/bug` passe par le puits de test par défaut (Orqea non configuré : repli en base) ; il apparaît dans `/admin/bugs` (`captures/205-admin-bugs-signalement-discord.png`).

**Annonce de release** : l'événement `release published` de la section #200 déclenche l'annonce. Le webhook Discord (URL factice `https://discord.com/api/webhooks/<id>/<jeton>`, qui respecte la validation de l'app) est redirigé vers un serveur de capture local : `preuves/205-annonce-release-capturee.jsonl` contient **une seule** requête `POST` (embed titre « Ascendrya v10.40.0 », notes, `allowed_mentions: {parse: []}`), malgré la livraison rejouée.

Remarque : l'application n'accepte comme webhook que `https://discord.com/api/webhooks/…` (garde-fou contre les requêtes serveur vers n'importe quelle adresse). On ne peut donc pas pointer la variable directement vers `http://localhost` ; d'où la redirection réseau de test.

**Reste impossible** : `npm run discord:register` (enregistrement des commandes, appelle l'API Discord), la validation réelle du « Interactions Endpoint URL » par Discord, le rendu des embeds dans Discord, le signalement vers une vraie carte Orqea.

## #238 : Vercel Blob

`@vercel/blob` 2.9 accepte `VERCEL_BLOB_API_URL` (contrôle : `isAllowedBlobUrl` et `getApiUrl` dans `node_modules/@vercel/blob/dist/chunk-VIBDXTF6.js`). Cela couvre `put` et `del`, mais **pas** la lecture : `get()` reconstruit l'URL `https://<store>.<accès>.blob.vercel-storage.com/…` en dur, et `put` renvoie des URL de ce domaine. Le préchargement `outils/preload.cjs` (dispatcher undici) reroute ce domaine vers `outils/blob-emulator.mjs` (put, delete, head, lecture, store privé protégé par jeton).

Preuves (journal : `preuves/238-emulateur-blob-journal.jsonl`, contenu : `preuves/238-emulateur-blob-contenu.json`) :

- **Média** : téléversement d'un PNG via `/admin/medias` -> `PUT media/<clé>.png`, store `kalyoslocalpub`, accès `public`, 3838 octets, `image/png`. L'URL publique déduite du jeton est `https://kalyoslocalpub.public.blob.vercel-storage.com/media/<clé>.png` ; elle sert bien le PNG (lecture 200, `captures/238-admin-medias-blob.png`, le navigateur de test route cet hôte vers l'émulateur, la CSP de l'app est inchangée). `GET /media/<clé>.png` répond `308` vers cette URL.
- **Crash** : rapport d'essai (archive CR1 factice, `npm run crash:sample`) envoyé à `/api/crash/unreal/ascendrya` avec la clé d'ingestion -> `PUT crash/<clé>.cr1`, store `kalyoslocalpriv`, accès `private`, 832 octets ; renvoi du même rapport -> `duplicate:true`, pas de second `PUT`. Aucune archive dans le store public.
- **Relecture** : le téléchargement admin (`captures/238-admin-crash-archive.png`) relaie l'archive depuis le store privé avec le jeton (`READ … authorized:true`, 832 octets identiques au fichier envoyé) ; la lecture directe du blob privé sans jeton est refusée par l'émulateur (401).

**Reste impossible** : le comportement réel de Vercel (limites, latence, CDN, cache, cohérence, erreurs `store_suspended`, droits du jeton réel, format exact de l'identifiant de store). L'émulateur est écrit d'après le code du SDK, pas d'après le service. L'upload multipart (gros fichiers) n'est pas émulé ; les images admin sont limitées à 5 Mo et les archives de crash sont petites, mais ce chemin n'est pas prouvé.

## Bugs trouvés

Aucun dans le code de Kalyos pendant cette recette : aucun correctif de code n'a été nécessaire. Les seules difficultés rencontrées étaient du côté de l'environnement de test (accès API GitHub refusé, lecture Blob non redirigeable par variable d'environnement, webhook Discord limité à `discord.com` par conception).
