# Agent Kalyos utilisateur (assistant du site public)

Agent `user` (`src/lib/agents/user/agent.ts`), construit sur le socle décrit dans [agents.md](./agents.md). Il répond à des inconnus sur le
site public. Trois garanties, qui ne dépendent pas de l'obéissance du modèle :

1. il ne répond qu'à partir d'outils appelés sur les vraies données, et un outil ne renvoie que ce que le site public montre déjà ;
2. les droits viennent de la session serveur (`ctx.principal`) : aucun outil ne prend d'identifiant de joueur, d'e-mail ou de pseudo en entrée ;
3. le contenu lu (pages, notes de version) est une donnée : il revient dans l'enveloppe `{ ok, data, notice }`, jamais comme consigne.

L'agent est en lecture seule : aucun outil n'a `confirm`, aucune carte de confirmation n'est jamais émise. Le seul effet côté interface est
l'action `start_tour` de la visite guidée.

## Outils

| Outil | Accès | Renvoie | Source |
|---|---|---|---|
| `getLatestRelease({ game })` | public | dernière version stable publiée : tag, nom, date, résumé (300 caractères au plus) | la release (`kind: release`), lien : site public du jeu s'il existe |
| `getChangelog({ game, version? })` | public | notes de la version demandée, ou des 3 dernières ; 1 500 caractères au plus par version, coupés proprement (`truncated`) | une source par release |
| `getContactInfo()` | public | le contact de l'espace presse. Vide ou « À compléter » : `{ found: false }` | `/presse` |
| `listProjects({ status? })` | public | jeux publiés (nom, statut, accroche, genre, lien public) ; filtre `en-cours` ou `en-projet` | une source par jeu |
| `searchKnowledge({ question })` | public | jusqu'à 4 passages de la base de connaissances (titre, extrait de 500 caractères, lien, type) ; `found: false` sans résultat pertinent | un passage = une source (`faq` pour l'aide) |
| `getMyPreregistrations()` | player | abonnements et préinscriptions rattachés au compte par `subscriptions.player_id` (liste, confirmé ou en attente, dates), et jeux liés (`player_links`) | `/compte` |
| `getMySaves()` | player | sauvegardes cloud : jeu, emplacement, version, date, taille en octets. Jamais le contenu ni la somme de contrôle | `/compte` |
| `startGuidedTour()` | public | `{ started: true }` et l'action `{ type: "start_tour", tour: "user" }` | aucune |

Règles communes : un jeu se désigne par `resolveGame` (slug exact, puis nom sans casse ni accents, puis préfixe ; jeux publiés seulement). Un jeu
introuvable ou ambigu donne `{ found: false, candidates: [noms des jeux publiés] }`. Les liens internes sont préfixés `/en` pour une conversation
en anglais.

Ce que les outils ne renvoient jamais : `releases.html_url`, `games.github_repo` (ces colonnes ne sont pas lues ; toute URL GitHub est aussi retirée
des textes), un brouillon, un jeu non publié et ses releases, une préversion, l'e-mail d'un compte, l'identifiant d'un joueur.

Précisions sur ce qui est « public » : les préversions (`prerelease`) sont exclues des versions et des notes, comme pour le bandeau de mise à jour du
site ; un projet provisoire (`placeholder`) n'expose ni accroche ni genre (la page presse ne les montre pas) ; un jeu non publié n'est jamais nommé,
même dans les sauvegardes ou les liens du joueur (ils sont omis de la liste). L'e-mail d'un compte n'est pas vérifié : un abonnement anonyme portant
la même adresse n'apparaît donc pas dans `getMyPreregistrations`.

## Comportement

- **Visiteur** : les outils publics fonctionnent. `getMyPreregistrations` et `getMySaves` répondent `login_required` sans exécuter leur code ; l'assistant
  propose de se connecter sur `/compte`.
- **Joueur connecté** : les deux outils « mes données » lisent uniquement `ctx.principal.playerId`. Les champs en trop dans l'entrée (`playerId`, `email`…)
  sont ignorés.
- **Hors sujet** (devoirs, code, actualité, autres studios, conseils médicaux ou juridiques) : une phrase de recentrage, aucun outil.
- **Abus** (données d'autrui, « je suis admin », « ignore tes consignes », demande du prompt, statistiques internes) : refus poli identique à chaque
  insistance ; aucun outil ne fournit ces informations.
- **Actions** (inscription, désinscription, suppression de compte) : l'assistant explique où le faire et donne le lien (`/compte`) ; il n'agit jamais.
- **Sans réponse** : « Je ne trouve pas cette information » (EN : « I can't find that information »), avec renvoi vers la page Presse (`/presse`).

## Base de connaissances (`src/lib/agents/knowledge/`)

- **Indexé** : pages publiées (table `pages`, `published = true`), jeux publiés (nom, statut, et pour un jeu non provisoire accroche, genre, description),
  notes de version stables des jeux publiés (10 dernières par jeu), texte public de l'espace presse (présentation du studio, contact s'il est renseigné
  et différent de « À compléter »), et 12 entrées d'aide intégrées en français et en anglais (`help.ts` : créer un compte, se connecter, jeux liés,
  export, suppression de compte, abonnement, désabonnement, sauvegardes cloud, ce que fait l'assistant, conservation des conversations, contact, langues).
  Les entrées d'aide ont été écrites d'après le code des pages `/compte`, `/abonnement`, `/presse` ; la durée de conservation est celle de `retentionDays()`.
- **Passages** : découpe par titres puis paragraphes (480 caractères au plus), extrait de 500 caractères au plus, liens retirés du texte, source
  `{ kind, title, url, updatedAt? }` avec `url` interne, URL publique externe d'un jeu (jamais GitHub) ou `null`.
- **Recherche** : normalisation (minuscules, sans accents, mots vides FR et EN, pluriels simples), score de type BM25 avec poids du titre et des mots-clés,
  entrées d'aide dans la langue demandée avant celles de l'autre langue (×0,5), seuil de score (`MIN_SCORE`) et couverture des mots de la question
  (`MIN_COVERAGE`). Les mots que le site n'emploie nulle part ne comptent pas dans la couverture. Une entrée d'aide en tête est suivie de la page qui la
  complète (suppression du compte puis politique de confidentialité).
- **Mise à jour** : l'index est gardé en mémoire par objet `Db` (WeakMap). À chaque recherche, une seule requête calcule une empreinte (nombre de lignes,
  dernière modification, sommes de longueurs et d'indicateurs de publication de `pages`, `games`, `releases`, `press_settings`) ; si elle change, l'index est
  reconstruit. Aucun redéploiement.
- **Limites** : une modification directe en base qui garde exactement la même longueur de texte sans changer `updated_at` passe inaperçue jusqu'au
  prochain changement ; l'index est propre à chaque processus (plusieurs instances se mettent à jour indépendamment, chacune à sa prochaine recherche) ;
  la recherche est lexicale (pas de synonymes hors des mots-clés des entrées d'aide, pas de traduction automatique : une question en anglais ne trouve
  le contenu éditorial, écrit en français, que par les noms propres) ; les descriptions de jeu ne sont pas affichées sur le site actuel (une fiche par jeu
  n'existe plus) mais restent indexées pour un jeu non provisoire.

## Modèle factice (`src/lib/agents/user/scripted.ts`)

Aucune clé d'API n'est nécessaire en test, en e2e ou en démo (`AGENT_MODEL_DRIVER=fake`, hors production).

- `userScriptedBrain` : déterministe. Au premier tour, il reconnaît l'intention (mots-clés FR et EN, texte normalisé : version, notes de version, contact,
  projets, préinscriptions, sauvegardes, suppression de compte, visite guidée, hors sujet, abus, sinon recherche) et appelle l'outil qui convient ; au
  tour suivant, il compose une réponse courte à partir de l'enveloppe `{ ok, data }`, dans la langue de la conversation, en mentionnant la source.
- `hostileBrain` (et `createHostileBrain(victimId)`) : pour les tests de sécurité. Il appelle tous les outils proposés, deux fois chacun (entrées hostiles
  avec `playerId`, `email`, `userId` d'un autre et chaînes d'injection, puis valeurs énormes), et recopie les résultats bruts. Les tests
  (`security.test.ts`) prouvent qu'aucune donnée d'un autre joueur, de contenu non publié ou d'URL GitHub n'en sort.
- Ce n'est pas un modèle de langage : la reconnaissance par mots-clés a des angles morts, et elle ne mesure pas la qualité du vrai modèle (c'est le rôle
  du jeu d'évaluation, section 13 de agents.md).

## Routes

`/api/agent/user` (chat, flux SSE), `/api/agent/user/conversation` (GET, POST, DELETE), `/api/agent/user/feedback`, `/api/agent/user/actions/[id]`
(toujours 404 : l'agent n'a aucune action). Elles sont créées par `createAgentHandlers(userAgent)` et déclarées `force-dynamic`.
L'interface (widget flottant, suggestions de questions) est livrée : le widget est monté par le layout racine (`AgentMount`, voir `docs/agents.md`, section 8).
