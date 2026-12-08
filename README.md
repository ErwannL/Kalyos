# Kalyos

Site vitrine du studio Kalyos (Next.js, App Router, TypeScript strict, Three.js).
Le lot 1 pose le socle : détection des capacités du navigateur et bascule automatique
entre le mode `3d` et le mode `lite` (sans WebGL, FPS < 30 ou `prefers-reduced-motion`).
La scène 3D d'accueil, les pages et les animations arrivent au lot 2.

## Installation

Prérequis : Node.js 22 ou plus, npm.

```bash
npm ci
npm run dev   # http://localhost:3000
```

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm start` | Sert le build de production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript (`tsc --noEmit`) |
| `npm test` | Tests unitaires (Vitest, jsdom) |
| `npm run db:generate` | Génère une migration drizzle-kit après modification de `src/db/schema.ts` |
| `npm run db:migrate` | Applique les migrations (`drizzle/`) sur `DATABASE_URL` |
| `npm run admin:create -- --email … --name … --role owner\|editor` | Crée un compte (mot de passe dans `ADMIN_PASSWORD`) |
| `npm run test:e2e` | Tests end-to-end (Playwright, build + serveur sur le port 3100) |

Pour les tests e2e en local, installer Chromium une fois : `npx playwright install chromium`
(la configuration utilise `/opt/pw-browsers/chromium` s'il existe).

## Structure du site (lot 2)

| Route | Contenu |
|---|---|
| `/` | Héros (scène Three.js en mode `3d`, fond CSS en mode `lite`), présentation du studio, grille des jeux |
| `/studio` | Page du studio |
| `/jeux`, `/jeux/[slug]` | Liste et fiches des jeux (statiques, 404 si slug inconnu) |
| `/mentions-legales`, `/confidentialite` | Textes provisoires, à compléter |

- Données : `src/content/games.ts`. Seul Ascendrya est réel ; « Projet 2 » à « Projet 6 » sont
  provisoires (`placeholder: true`), à remplacer par l'admin (carte 199).
- Scène 3D : `src/components/HeroScene.tsx`, chargée via `next/dynamic` (`ssr: false`) uniquement
  en mode `3d` : three n'est ni dans le bundle initial ni chargé en mode `lite`.
- Animations au scroll : `src/lib/reveal.ts` + `src/components/Reveal.tsx` (IntersectionObserver,
  désactivées en `prefers-reduced-motion`, contenu visible sans JS).

### Performance (Lighthouse)

Mesure locale en mode dégradé (`next start`, Chromium headless avec `--disable-webgl --disable-3d-apis`,
preset mobile par défaut) : performance **97** (FCP 0,8 s, LCP 0,8 s, CLS 0). Commande :

```bash
CHROME_PATH=/opt/pw-browsers/chromium npx lighthouse http://localhost:3000 \
  --chrome-flags="--headless --no-sandbox --disable-webgl --disable-3d-apis" --only-categories=performance
```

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
ADMIN_PASSWORD='<mot de passe >= 12 caractères>' npm run admin:create -- --email erwann@… --name "Erwann" --role owner
```

Répéter pour Ti Pierre et Akan (un mot de passe par compte, jamais en argument ni committé).

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | URL libSQL (défaut `file:./data/kalyos.db`) |
| `DATABASE_AUTH_TOKEN` | Jeton Turso (base distante uniquement) |
| `TRUST_PROXY_HEADER` | `x-real-ip` (Vercel) ou `x-forwarded-for` ; vide = pas de limite par IP |
| `ADMIN_PASSWORD` | Lue uniquement par `admin:create` |

Pas de `SESSION_SECRET` : les sessions sont des jetons aléatoires hachés en base. Voir `.env.example`.

## Déploiement

Hébergeur à confirmer par Fable.

## CI

`.github/workflows/ci.yml` : lint, typecheck, tests unitaires, build, puis e2e Playwright,
sur chaque push et chaque pull request. Les e2e préparent leur propre base (`data/e2e.db` : migrations puis
comptes de test créés par `admin:create`, mot de passe de test défini dans `playwright.config.ts`).
