# CLAUDE.md — Kalyos (Chantier 48h)

Extrait du « Cahier des charges — Chantier 48h » (8–10 décembre 2026).

## Organisation des agents

Fable dirige, Opus découpe, Sonnet façonne, Haiku vérifie, et la CI tranche.

| Rôle | Modèle | Où il tourne | Responsabilités | Interdits |
|---|---|---|---|---|
| Orchestrateur | Fable | Tâche planifiée toutes les heures | Lire le tableau Orqea, prioriser, répondre aux questions, arbitrer les sujets inter-projets, créer ou reporter des cartes | Écrire du code |
| Chef de projet | Opus (×4) | 1 session Claude Code web par repo | Découper son projet en lots, lancer les sous-agents, relire, valider, merger, rapporter dans Orqea | Toucher aux repos des autres projets |
| Développeur | Sonnet (sous-agent) | Dans la session Opus | Coder un lot et ses tests sur une branche dédiée | Merger, changer l'architecture sans accord |
| Vérificateur | Haiku (sous-agent) | Dans la session Opus | Lancer tests, lint, build, contrôler la checklist du lot, rendre un rapport court | Corriger le code lui-même |
| Juge final | CI (GitHub Actions) | Sur chaque PR | Tests, lint, build obligatoirement verts avant merge | Aucun contournement |

**Cycle d'un lot :**

1. Opus prend une carte Orqea et la découpe en lots de moins de 2 h chacun.
2. Sonnet code le lot sur `feat/<carte>` avec ses tests.
3. Haiku vérifie et rend « OK » ou la liste des écarts.
4. En cas d'écart, retour à Sonnet, avec 3 allers-retours au maximum, puis escalade à Opus.
5. Opus relit le diff, merge si la CI est verte, puis met la carte à jour.

**Escalade :** si un choix touche un autre projet, l'argent, la sécurité ou le juridique, Opus passe la carte en « Bloqué : Fable ». Si Fable ne peut pas trancher, il la passe en « Bloqué : humain ».

## Protocole Orqea

Le tableau « Chantier 48h » est la seule source de vérité. Tout statut, toute question et toute décision y est écrit.

**Colonnes :** À faire → En cours → En vérification → Fait, plus deux colonnes de blocage : « Bloqué : Fable » et « Bloqué : humain ».

**Étiquettes :** `filon`, `interlude`, `manga`, `kalyos`, `inter-projets`, et une priorité P0 / P1 / P2.

**Règles :**

- Seul Fable crée les cartes de premier niveau. Chaque Opus peut créer des sous-cartes dans son propre projet.
- Un Opus ne déplace que les cartes de son étiquette.
- Après chaque lot mergé, Opus commente la carte avec ce format :

  ```
  **Lot :** <nom>  |  **PR :** <lien>  |  **CI :** verte
  **Fait :** <1-3 lignes>
  **Reste :** <1-2 lignes>
  **Question pour Fable :** <ou « aucune »>
  ```

- Fable répond en commentaire, en commençant par `DÉCISION :` ou `PRIORITÉ :`. Avant chaque nouveau lot, Opus relit les commentaires de ses cartes.
- Une carte en « Bloqué : humain » porte une question fermée, avec 2 ou 3 options et une recommandation, pour qu'Erwann réponde en une ligne depuis son téléphone.
- Toutes les 6 h, Fable publie sur une carte `Point d'étape` un résumé : avancement par projet en %, risques, réaffectations.

**Plan B (si le connecteur Orqea manque dans Claude Code web) :** chaque repo tient un `STATUS.md` au même format. Fable le lit sur GitHub et répond dans `DECISIONS.md`.

## Règles communes

Ces règles s'appliquent aux 4 projets et sont recopiées dans chaque `CLAUDE.md`.

### Qualité

- TypeScript strict partout où c'est possible. Pas de `any` sans commentaire justificatif.
- Chaque lot livre ses tests : unitaires pour la logique, e2e (Playwright) pour les parcours clés.
- La CI GitHub Actions est obligatoire : lint, tests, build. On ne merge jamais avec une CI rouge.
- Commits conventionnels (`feat:`, `fix:`, `test:`, `docs:`). Une PR par lot.
- Un README à jour à chaque fin de jalon : installation, variables d'environnement, déploiement.

### Sécurité

- Aucun secret dans le code. Uniquement des `.env.example` et les secrets du déploiement.
- Toutes les entrées sont validées côté serveur (zod ou équivalent), les requêtes sont paramétrées et les routes sensibles ont un rate limiting.
- Mots de passe hachés (argon2 ou bcrypt), sessions sécurisées, contrôle d'accès vérifié côté serveur.
- Les clés d'API IA restent côté serveur, avec un quota par utilisateur.

### RGPD

- Données personnelles minimales, consentement explicite, export et suppression du compte disponibles.
- Les CV et documents importés sont chiffrés au repos. On ne s'en sert jamais pour entraîner un modèle sans accord explicite.
- Mentions légales, politique de confidentialité et CGU/CGV sur chaque produit public.

### Compatibilité

- Cibles : les navigateurs des 5 dernières années (Chrome, Edge, Firefox, Safari), avec un mode dégradé au-delà.
- Toute 3D ou animation lourde détecte les capacités (WebGL, FPS, `prefers-reduced-motion`) et bascule en version légère.
- Responsive mobile obligatoire. Accessibilité : contrastes AA, navigation clavier.

### Exécution

- Tout tourne dans le cloud (sessions Claude Code web, CI, hébergeurs). Rien ne dépend du PC d'Erwann.
- Le déploiement suit ce qu'utilise déjà chaque repo. À défaut, Fable choisit et l'inscrit dans Orqea.

## Projet : Kalyos

Kalyos réunit tout l'écosystème du studio : un site vitrine spectaculaire, une admin centrale reliée à GitHub et à Ascendrya, une plateforme joueurs, Kalyos Localize et un bot Discord.

**Contexte :** studio formé par Erwann, Ti Pierre et Akan. 4 jeux en cours, 2 en projet. Ascendrya a déjà son site de préinscription (ascendrya.com) et son admin (ascendrya.com/admin). Son repo est `idleproject` (github.com/ErwannL/idleproject).

### Backlog

| Prio | Lot | Critère de fin |
|---|---|---|
| P0 | Site vitrine : accueil en 3D (Three.js), animations au scroll, page studio, une page par jeu | Score Lighthouse performance ≥ 80 en mode dégradé |
| P0 | Mode dégradé automatique : sans WebGL, FPS faible ou `prefers-reduced-motion` → version 2D légère | Testé en navigateur sans WebGL |
| P0 | Admin Kalyos : auth par rôles (Erwann, Ti Pierre, Akan), gestion des jeux, des pages et des médias | CRUD complet testé |
| P0 | Liaison GitHub : connecter un repo à un jeu, webhook sur release → changelog publié sur la page du jeu, et « mise à jour disponible » proposée | Fonctionne avec une release de `idleproject` |
| P0 | Liaison avec l'admin d'Ascendrya : lire le code de `idleproject`, puis API commune ou SSO pour voir les préinscriptions depuis l'admin Kalyos | Préinscriptions visibles dans Kalyos |
| P1 | Plateforme joueurs : compte Kalyos unique (SSO pour tous les jeux), sauvegardes cloud, succès, classements | API documentée, avec un SDK REST simple pour Unreal |
| P1 | Crash reports et télémétrie : endpoint compatible avec le Crash Reporter d'Unreal, regroupement par version | Rapport de test reçu et classé |
| P1 | Tableau de bord admin : joueurs actifs, préinscriptions, crashs par version, statut des releases | Graphiques à jour |
| P1 | Bot Discord Kalyos : annonce automatique des releases, commandes de stats, signalement de bug → carte dans Orqea | Commandes testées sur un serveur de test |
| P2 | Kalyos Localize : import des fichiers de textes Unreal (CSV, PO), traduction avec glossaire et mémoire de personnages, export | Aller-retour d'import et d'export sans perte |
| P2 | Newsletter et préinscriptions pour les jeux 5 et 6 | Formulaire conforme au RGPD |

**Inter-projets (via Fable) :** Kalyos Localize réutilise la mémoire de série et le glossaire de l'outil manga, avec un module partagé à définir par Fable. Le bot Discord crée les cartes dans Orqea.

**Interdits :** casser le site ou l'admin d'Ascendrya en production. Toute modification de `idleproject` passe par une PR relue par Opus.

**Hors périmètre du chantier :** les jeux Unreal eux-mêmes, toute exécution sur le PC d'Erwann.
