# Kalyos

Site vitrine du studio Kalyos (Next.js, App Router, TypeScript strict, Three.js).
Le lot 1 pose le socle : détection des capacités du navigateur et bascule automatique
entre le mode `3d` et le mode `lite` (sans WebGL, FPS < 30 ou `prefers-reduced-motion`).
La scène 3D arrive au lot 2.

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

## Variables d'environnement

Aucune pour l'instant. Voir `.env.example` ; ne jamais committer de secret.

## Déploiement

Hébergeur à confirmer par Fable.

## CI

`.github/workflows/ci.yml` : lint, typecheck, tests unitaires, build, puis e2e Playwright,
sur chaque push et chaque pull request.
