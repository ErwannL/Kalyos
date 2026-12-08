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

## Variables d'environnement

Aucune pour l'instant. Voir `.env.example` ; ne jamais committer de secret.

## Déploiement

Hébergeur à confirmer par Fable.

## CI

`.github/workflows/ci.yml` : lint, typecheck, tests unitaires, build, puis e2e Playwright,
sur chaque push et chaque pull request.
