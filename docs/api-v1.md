# API Kalyos v1

API REST JSON pour les jeux Kalyos (clients natifs, par exemple Unreal). Spécification machine :
[`openapi/v1.yaml`](../openapi/v1.yaml) (OpenAPI 3.1). Base : `https://<hôte>/api/v1`.
Pas de CORS : l'API est faite pour des clients natifs, pas pour des navigateurs tiers.

## Authentification

1. Le joueur crée son compte sur le site (`/compte/inscription`).
2. Le jeu appelle `POST /api/v1/auth/login` avec l'identifiant du joueur (e-mail OU pseudo), le mot de passe et le slug du jeu.
3. La réponse contient `access_token` : un jeton **opaque** (préfixe `kly_`), valable **30 jours** pour ce jeu.
4. Chaque appel protégé envoie `Authorization: Bearer <access_token>`.
5. `POST /api/v1/auth/logout` révoque le jeton courant. Le serveur ne stocke que le hash SHA-256 du jeton.

Le jeton est lié à un jeu et à un scope (`play`). Ne jamais le journaliser ni le placer dans une URL. Le jeu
ne doit stocker que le jeton (jamais le mot de passe). La suppression du compte par le joueur révoque tous ses jetons.

## Erreurs

Toutes les erreurs ont la même forme, avec un `Content-Type: application/json` :

```json
{ "error": { "code": "unauthorized", "message": "Jeton manquant, invalide, expiré ou révoqué." } }
```

| Statut | `code` | Cas |
|---|---|---|
| 400 | `invalid_request` | Corps non JSON ou champ manquant / invalide |
| 400 | `invalid_game` | Jeu inconnu ou non publié |
| 401 | `invalid_credentials` | Identifiant (e-mail ou pseudo) ou mot de passe incorrect |
| 401 | `unauthorized` | Jeton absent, inconnu, expiré ou révoqué (en-tête `WWW-Authenticate: Bearer`) |
| 403 | `forbidden_game` | Jeton valide mais émis pour un autre jeu que celui de l'URL (`/games/{slug}/…`) |
| 404 | `not_found` | Emplacement de sauvegarde vide, succès ou classement inconnu pour ce jeu |
| 409 | `conflict` | Sauvegarde : version attendue différente de la version du serveur (`error.server_version`) |
| 413 | `payload_too_large` | Données de sauvegarde de plus d'1 Mo |
| 422 | `score_out_of_range` | Score hors des bornes du classement (`error.min`, `error.max`) |
| 429 | `rate_limited` | Connexion : 5 échecs par 15 minutes et par e-mail (et par IP si le proxy est configuré). Scores : plus de 30 envois par minute et par joueur. Sauvegardes : plus de 30 écritures (`PUT`/`DELETE`) par minute pour un joueur sur un jeu (réglable, `SAVE_WRITE_LIMIT_PER_MIN`). En-tête `Retry-After` (secondes) |
| 500 | `internal_error` | Erreur serveur |

## Routes

### `POST /api/v1/auth/login`

Corps : `{ "login": "…", "password": "…", "game": "ascendrya" }` (le slug doit être celui d'un jeu publié). `login` est
l'e-mail OU le pseudo du compte (sans casse) ; l'ancien champ `email` reste accepté à la place de `login`.

```bash
curl -s -X POST https://kalyos.example/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"login":"joueur@exemple.fr","password":"mon-mot-de-passe-12","game":"ascendrya"}'
```

```json
{
  "access_token": "kly_…",
  "token_type": "Bearer",
  "expires_at": "2027-01-07T10:00:00.000Z",
  "player": { "id": "0b1c…", "username": "Alice", "display_name": "Alice" }
}
```

### `GET /api/v1/me`

```bash
curl -s https://kalyos.example/api/v1/me -H "Authorization: Bearer $TOKEN"
```

```json
{
  "player": { "id": "0b1c…", "display_name": "Alice" },
  "game": { "slug": "ascendrya", "name": "Ascendrya" },
  "scope": "play",
  "expires_at": "2027-01-07T10:00:00.000Z"
}
```

### `POST /api/v1/auth/logout`

```bash
curl -s -i -X POST https://kalyos.example/api/v1/auth/logout -H "Authorization: Bearer $TOKEN"
# HTTP/1.1 204 No Content ; ensuite GET /me avec ce jeton répond 401
```

## Routes de jeu : `/api/v1/games/{slug}/…`

Toutes exigent `Authorization: Bearer <access_token>` et un jeton **émis pour le jeu `{slug}`** : le jeton d'un
autre jeu reçoit `403 forbidden_game`. Les données sont propres à chaque couple (joueur, jeu).

### Sauvegardes cloud (10 emplacements, 0 à 9)

| Route | Rôle |
|---|---|
| `GET /saves` | Métadonnées des emplacements utilisés : `{ "saves": [{ slot, version, checksum, size, updated_at }] }` (sans les données) |
| `GET /saves/{slot}` | `{ slot, version, checksum, size, updated_at, data }` ; 404 si l'emplacement est vide |
| `PUT /saves/{slot}` | Corps `{ "data": <JSON>, "version": <entier> }` ; renvoie la sauvegarde enregistrée |
| `DELETE /saves/{slot}` | 204, idempotent |

Les écritures (`PUT` et `DELETE`) sont limitées à **30 par minute pour un joueur sur un jeu** (fenêtre fixe d'une minute ; valeur
réglable côté serveur par `SAVE_WRITE_LIMIT_PER_MIN`). Au-delà : 429 `rate_limited` avec l'en-tête `Retry-After` (secondes). Les
lectures ne sont pas limitées.

`data` est n'importe quelle valeur JSON, **1 Mo maximum** une fois sérialisée (sinon `413 payload_too_large`).
`checksum` est le SHA-256 hexadécimal du JSON de `data` tel que stocké (le serveur re-sérialise `data` sans espaces).

**Concurrence optimiste.** `version` est la version que le client a lue : `0` pour un emplacement vide. Si elle
égale la version courante du serveur, l'écriture réussit et la version devient `version + 1`. Sinon le serveur
répond `409 conflict` et n'écrit rien :

```json
{ "error": { "code": "conflict", "message": "La sauvegarde du serveur a changé : relisez-la avant d'écrire.", "server_version": 4 } }
```

Le jeu doit alors faire un `GET /saves/{slot}`, résoudre le conflit (garder le local, le serveur, ou fusionner),
puis renvoyer un `PUT` avec la version lue. Créer un emplacement (`version: 0`) qui existe déjà est aussi un conflit.

```bash
curl -s -X PUT https://kalyos.example/api/v1/games/ascendrya/saves/0 \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"data":{"niveau":4,"or":120},"version":0}'
```

### Succès

| Route | Rôle |
|---|---|
| `GET /achievements` | `{ "achievements": [{ key, hidden, name, description, unlocked, unlocked_at }] }`. Un succès **caché non débloqué** a `name` et `description` à `null` |
| `POST /achievements/{key}/unlock` | Débloque le succès. **Idempotent** : renvoie toujours 200 avec `unlocked_at` (date du premier déblocage) et `newly_unlocked` (`false` si déjà débloqué). 404 si la clé est inconnue |

Les succès sont créés dans l'admin (`/admin/jeux/{id}/succes`). Clé : `^[a-z0-9_.-]{1,64}$`.

### Classements

| Route | Rôle |
|---|---|
| `GET /leaderboards/{key}?limit=&around_me=` | `limit` de 1 à 100 (10 par défaut). Renvoie `{ leaderboard: {key, name, order}, entries: [{ rank, display_name, score, is_me }], me: {rank, score} \| null }` |
| `POST /leaderboards/{key}/scores` | Corps `{ "score": <entier> }`. Renvoie `{ leaderboard, submitted, best, improved, rank }` |

- Bornes : chaque classement a un score minimum et maximum (inclus), réglables dans l'admin (`/admin/jeux/{id}/classements`), par défaut 0 et 1 000 000 000. Un score entier hors bornes est refusé en 422 `score_out_of_range` (avec `error.min` et `error.max`) et n'est pas enregistré. Changer les bornes ne supprime pas les scores déjà enregistrés. Le sens (`order`) reste fixé à la création : le changer fausserait les meilleurs scores.
- `order` vaut `desc` (le plus grand score gagne) ou `asc` (le plus petit gagne, par exemple un chrono).
- Chaque joueur n'a qu'un score par classement : **le meilleur selon l'ordre**. Un score moins bon est accepté
  (200) mais `improved` vaut `false` et `best` reste inchangé.
- `rank` : rang de compétition (les ex æquo partagent le rang : 1, 2, 2, 4).
- `around_me=true` renvoie `limit` entrées centrées sur le joueur ; sans score pour ce joueur, c'est le top.
- Seul le pseudo (`display_name`) est exposé, jamais l'e-mail ni l'identifiant.
- Envoi de scores : **30 par minute et par joueur** (429 `rate_limited` avec `Retry-After`).

Les classements sont créés dans l'admin (`/admin/jeux/{id}/classements`) ; le top 10 de chacun se lit par l'API
et il s'affiche sur la fiche du jeu (`/jeux/<slug>`).

### Télémétrie : `POST /api/v1/games/{slug}/telemetry`

Événements légers, **agrégés** par jour (UTC), version, plateforme et nom : aucun identifiant (joueur, appareil, IP)
n'est stocké.

- Authentification : jeton Bearer du joueur (facultatif, émis pour ce jeu, sinon 403 `forbidden_game`) ; **sans jeton**,
  clé d'ingestion du jeu (`?key=…` ou en-tête `X-Kalyos-Key`), générée par un owner dans `/admin/jeux/{id}`. Ni l'un ni
  l'autre : 401 `unauthorized`.
- Corps : `{ "events": [{ "name": "level_start", "version": "1.2.0", "platform": "Windows", "props": { … } }] }`,
  de 1 à **50 événements**. `name` : `^[A-Za-z0-9_.:-]{1,64}$` ; `version` et `platform` : `^[A-Za-z0-9_.+~-]{1,64}$`
  (`platform` vaut « inconnue » si absent) ; `props` : objet de **2 Ko** au plus une fois sérialisé (validé, **non stocké**).
  Corps de 256 Ko maximum (413).
- Réponse : `200 { "accepted": <nombre> }`. Limites : 30 requêtes/min par IP de confiance (`TRUST_PROXY_HEADER`),
  300/min par jeu, 60/min par joueur (429 `rate_limited`, `Retry-After`).

```bash
curl -s -X POST "https://kalyos.example/api/v1/games/ascendrya/telemetry?key=$KALYOS_INGEST_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"events":[{"name":"level_start","version":"1.2.0","platform":"Windows","props":{"level":3}}]}'
```

## Crash reports Unreal (hors `/api/v1`)

`POST /api/crash/unreal/{gameSlug}?AppVersion=…&key=…` reçoit l'archive « CR1 » du Crash Reporter d'Unreal
(`DataRouterUrl`). Non couvert par `openapi/v1.yaml` (corps binaire, appelé par le moteur et non par le SDK). La clé peut
aussi être dans le chemin (`/api/crash/unreal/{gameSlug}/{key}`) : c'est la forme affichée dans l'admin, car le client
Unreal ajoute lui-même `?AppID=…` à `DataRouterUrl`.

| Statut | Cas |
|---|---|
| 200 | `{ "id", "duplicate" }` : rapport classé (ou déjà reçu : même `CrashGUID`, `duplicate: true`, rien d'écrit) |
| 400 | `invalid_request` : magic `CR1` absent, archive tronquée/corrompue, trop de fichiers (> 32), > 100 Mo décompressé, `CrashContext.runtime-xml` absent ou contenant une DTD/entité |
| 401 | `unauthorized` : clé absente ou fausse, jeu inconnu |
| 413 | `payload_too_large` : plus de 20 Mo compressés |
| 429 | `rate_limited` : 30 requêtes/min par IP de confiance, 300/min par jeu |

## RGPD

L'export JSON du compte (`/compte/export`) inclut `cloud_saves`, `achievements` et `leaderboard_scores`. La
suppression du compte supprime en cascade sauvegardes, succès débloqués et scores.

## SDK Unreal

Un plugin Unreal Engine 5 (C++/Blueprint) enveloppe cette API : voir [`sdk/unreal/KalyosSDK/README.md`](../sdk/unreal/KalyosSDK/README.md).

## Pour les futures routes

Dans un route handler sous `src/app/api/v1/`, envelopper le handler avec `withApi` et appeler
`requirePlayerToken(req, game?)` (`src/lib/api/v1.ts`). Avec un slug en second argument, le jeton doit avoir
été émis pour ce jeu (sinon 403 `forbidden_game`). `readJsonBody(req, maxBytes)` lit un corps JSON borné (413).
Toute route ajoutée doit figurer dans `openapi/v1.yaml` (un test unitaire le vérifie).
