# API Kalyos v1

API REST JSON pour les jeux Kalyos (clients natifs, par exemple Unreal). Spécification machine :
[`openapi/v1.yaml`](../openapi/v1.yaml) (OpenAPI 3.1). Base : `https://<hôte>/api/v1`.
Pas de CORS : l'API est faite pour des clients natifs, pas pour des navigateurs tiers.

## Authentification

1. Le joueur crée son compte sur le site (`/compte/inscription`).
2. Le jeu appelle `POST /api/v1/auth/login` avec e-mail, mot de passe et le slug du jeu.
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
| 401 | `invalid_credentials` | E-mail ou mot de passe incorrect |
| 401 | `unauthorized` | Jeton absent, inconnu, expiré ou révoqué (en-tête `WWW-Authenticate: Bearer`) |
| 403 | `forbidden_game` | Jeton valide mais émis pour un autre jeu (routes limitées à un jeu, partie 2) |
| 429 | `rate_limited` | Trop d'échecs de connexion : 5 par 15 minutes et par e-mail (et par IP si le proxy est configuré). En-tête `Retry-After` (secondes) |
| 500 | `internal_error` | Erreur serveur |

## Routes

### `POST /api/v1/auth/login`

Corps : `{ "email": "…", "password": "…", "game": "ascendrya" }` (le slug doit être celui d'un jeu publié).

```bash
curl -s -X POST https://kalyos.example/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"joueur@exemple.fr","password":"mon-mot-de-passe-12","game":"ascendrya"}'
```

```json
{
  "access_token": "kly_…",
  "token_type": "Bearer",
  "expires_at": "2027-01-07T10:00:00.000Z",
  "player": { "id": "0b1c…", "display_name": "Alice" }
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

## Pour les futures routes (sauvegardes, succès, classements)

Dans un route handler sous `src/app/api/v1/`, envelopper le handler avec `withApi` et appeler
`requirePlayerToken(req, game?)` (`src/lib/api/v1.ts`). Avec un slug en second argument, le jeton doit avoir
été émis pour ce jeu (sinon 403 `forbidden_game`). Toute route ajoutée doit figurer dans `openapi/v1.yaml`
(un test unitaire le vérifie).
