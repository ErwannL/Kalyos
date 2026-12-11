# Démo : onboarding intelligent (chapitre 3)

Cinq parcours filmés dans un vrai navigateur (Chromium, Playwright), sur la branche `ch3-onboarding` à jour de `main`
(qui contient l'assistant du site, ici en modèle factice : aucun appel à l'API). Les vidéos sont
sans son, avec un sous-titre orange qui dit ce que l'on regarde.

| Vidéo | Durée | Ce qu'elle montre |
|---|---|---|
| [1-premiere-connexion.mp4](1-premiere-connexion.mp4) | 48 s | Un joueur crée son compte : la visite démarre seule, présente le studio avec ses vrais chiffres, les projets par statut, un jeu sorti en détail, des jeux en construction, puis son compte (la visite change de page et surligne chaque section), l'assistant avec 3 questions tirées des données, et la checklist de fin. Navigation au clavier et à la souris. |
| [2-quoi-de-neuf.mp4](2-quoi-de-neuf.mp4) | 14 s | Pendant son absence, une nouvelle version est publiée sur GitHub. À la connexion suivante, « Quoi de neuf » ne montre que cette version. À la connexion d'après, plus rien. |
| [3-visite-admin.mp4](3-visite-admin.mp4) | 40 s | Un nouveau membre du staff se connecte à l'admin : visite de l'admin, page par page, jusqu'au bloc de mesure du tableau de bord. Au retour sur l'admin, elle ne revient pas. |
| [4-mobile.mp4](4-mobile.mp4) | 16 s | Sur un téléphone, la visite lancée depuis le menu « Aide » s'affiche en feuille du bas. |
| [5-assistant.mp4](5-assistant.mp4) | 10 s | À l'étape assistant, un clic sur une question d'exemple ferme la visite et ouvre l'assistant avec la question déjà écrite, sans l'envoyer. |

Captures : [`captures/`](captures/) (bienvenue, projets, jeu sorti, jeu en construction, compte surligné, étape assistant,
question préremplie, checklist, quoi de neuf, admin, GitHub, mesure, mobile).

## Données de démonstration

- Le jeu **« Lanterne »** est fictif : il est créé pour la démo, avec le statut « sorti », pour que la visite ait un jeu sorti à détailler.
  Les autres jeux viennent du jeu de données de développement (`npm run db:seed`), où aucun jeu n'est encore sorti.
- Ses versions v1.0.0 et v1.1.0 arrivent par le **webhook GitHub, signé en local** avec le secret de test : aucun appel à GitHub.
- Le lien Discord de la checklist est **factice** (`https://discord.gg/kalyos-demo`).
- Les comptes (joueuse « Lina », membre du staff « Akan ») sont créés pendant la démo, dans une base jetable (`data/demo-onboarding.db`).
- L'assistant tourne avec le **modèle factice** (`AGENT_MODEL_DRIVER=fake`) : la démo montre l'ouverture préremplie, pas une vraie réponse.

## Rejouer la démo

```bash
npm ci
npm run build
DEMO_SKIP_BUILD=1 npx playwright test -c playwright.onboarding-demo.config.ts
```

Sorties dans `demo/onboarding/out/` (ignoré par git) : captures numérotées et une vidéo `video.webm` par parcours dans
`test-results/`. La démo utilise le port 3102 et le faux Ascendrya sur 3196, donc elle ne gêne ni les e2e ni la démo principale.
Les MP4 de ce dossier sont ces vidéos réencodées en H.264 (`ffmpeg -c:v libx264 -crf 30`) pour rester légères.

## Ce qui ne marche pas encore

- **En production, l'étape « assistant » restera absente** tant que l'assistant n'est pas mis en ligne (clé d'API **et**
  `AGENT_USER_ENABLED=1`, voir le README) : l'étape est alors sautée, et l'assistant n'est annoncé dans le « Quoi de neuf »
  qu'à sa mise en ligne. Dans la démo, il est présent grâce au modèle factice.
- **Cliquer une question d'exemple termine la visite** : la checklist de fin n'est pas montrée dans ce cas. C'est voulu
  (la visite est modale et empêcherait d'écrire dans l'assistant), mais la personne ne voit la checklist qu'en relançant la visite.
- **L'étape « agent admin » de la visite admin est sautée** : l'agent admin n'est pas encore dans cette branche.
- **« Compléter votre profil » n'a pas de formulaire derrière.** `/compte` affiche le profil mais ne permet pas de le modifier.
  La case se coche quand le pseudo et l'adresse e-mail sont renseignés, ce qui est toujours le cas d'un compte créé sur le site.
  Elle devient utile pour un compte créé depuis un jeu (sans e-mail), mais le lien mène à une page sans formulaire d'édition.
- **Pas de page par jeu.** Sur `main`, `/jeux` redirige vers le site externe de chaque jeu. Les étapes « projet » s'affichent
  donc au centre de l'accueil (le panneau du cube 3D n'est pas surlignable), avec un lien vers le site du jeu quand il existe.
- **Les liens GitHub audités du chapitre 2 ne sont pas encore décrits** : l'étape GitHub de la visite admin décrit la liaison
  telle qu'elle existe sur `main` (repo d'un jeu, releases automatiques). Le texte sera complété quand le chapitre 2 sera mergé.
- **« Quoi de neuf » ne suit que quatre types de changements** : nouvelle version, nouveau projet, changement de statut,
  nouvelle fonctionnalité du site. Un pitch modifié ou une nouvelle image ne sont pas signalés.
- **La démo est en français seulement.** Les textes anglais existent et sont testés (tests unitaires et `i18n.test.ts`),
  mais ne sont pas filmés.
- **La vidéo n'est pas produite par la CI.** Elle a été enregistrée dans la session de travail, avec le ffmpeg du système
  (celui de Playwright n'était pas téléchargeable ici). La démo n'est pas branchée sur `ci.yml`.
- **Rien n'est en production.** La PR [#1](https://github.com/ErwannL/Kalyos/pull/1) est en brouillon et ne sera mergée
  qu'avec l'accord d'Erwann, car un merge sur `main` déploie. Ordre convenu sur `main` : liens GitHub (migration 0018),
  puis cet onboarding (0019), puis l'agent admin (0020).
