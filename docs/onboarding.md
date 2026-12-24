# Onboarding intelligent (chapitre 3)

Visite guidée du site à la première connexion, mini-visite « Quoi de neuf » aux connexions suivantes, et visite de l'admin au premier accès
du staff. Tout est généré à partir des données en direct : aucune étape n'est écrite en dur pour un jeu donné.

## Vue d'ensemble

| Pièce | Fichier | Rôle |
|---|---|---|
| Contrat | `src/lib/onboarding/types.ts` | `Tour`, `TourStep`, `TourItem`, événements `kalyos:tour` et `kalyos:assistant` |
| État du studio | `src/lib/onboarding/state.ts` | `loadStudioState(db)` (jeux publiés, releases récentes, fonctionnalités) et `loadAdminState(db)` |
| Visite utilisateur | `src/lib/onboarding/user-tour.ts` | `buildUserTour(state, ctx)` : bienvenue, projets, compte, assistant, checklist de fin |
| Quoi de neuf | `src/lib/onboarding/whats-new.ts` | Instantané de ce qui a été montré, `diffSnapshot`, `buildWhatsNewTour` |
| Visite admin | `src/lib/onboarding/admin-tour.ts` | `buildAdminTour(state, { lang, name, role })` |
| Progression | `src/lib/onboarding/progress.ts` | Lecture et écriture par compte, export RGPD |
| Décision | `src/lib/onboarding/service.ts` | `decideOnboarding` : quelle visite démarre, que propose le menu « Aide » |
| Actions serveur | `src/lib/onboarding/actions.ts` | `loadTourAction`, `saveTourProgressAction` (zod, sujet toujours tiré de la session) |
| Mesure | `src/lib/onboarding/stats.ts` | `getOnboardingStats(db, { from, to })`, aussi utilisé par l'agent admin |
| Moteur | `src/components/onboarding/` | `TourHost` (carte, surlignage, clavier, mobile), `HelpMenu`, `Onboarding` (entrée serveur du layout) |
| Textes | `src/i18n/onboarding-fr.ts`, `onboarding-en.ts` | Dictionnaire `onboarding` (FR « vous », ton du studio) |

## Parcours

**Visite utilisateur** (`tour = "user"`) :

1. Bienvenue : qui est le studio, combien de projets.
2. Nos projets : un récapitulatif de tous les jeux publiés, avec leur statut.
3. Une étape par jeu **sorti** (3 au plus, avec la dernière version) puis par jeu **en construction** qui a quelque chose à montrer
   (2 au plus). Les jeux **prévus** tiennent en une ligne dans le récapitulatif.
4. Le compte : pour un joueur, trois étapes sur `/compte` (préinscriptions et newsletter, jeux liés, confidentialité) ;
   pour un visiteur sans compte, une étape qui montre « Mon compte ».
5. L'assistant, avec 3 questions d'exemple tirées des données. Étape **optionnelle** : elle est sautée quand
   `[data-tour="assistant"]` n'est pas dans la page (assistant pas en ligne).
6. Bien démarrer : checklist (profil ou création de compte, inscription à un jeu s'il y en a un « En projet », Discord si `DISCORD_INVITE_URL` est définie).

**Quoi de neuf** (`tour = "whats-new"`) : à la fin de la visite utilisateur, on enregistre un instantané de ce qui a été montré
(`onboarding_seen.snapshot` : pour chaque jeu, statut, dernière release, nom ; plus les fonctionnalités du site). À la connexion
suivante (une seule vérification par session), on compare : nouvelle release, nouveau projet, changement de statut, nouvelle fonctionnalité.
Seules les différences sont montrées (6 au plus), puis l'instantané est mis à jour. Sans différence, rien ne s'affiche.

**Visite admin** (`tour = "admin"`) : une fois, au premier accès d'un membre du staff à `/admin`. Tableau de bord, jeux, médias, releases,
liaison GitHub, agent admin (optionnel), mesure de l'onboarding (optionnel), gestion du staff (propriétaires seulement).

Toutes les visites se passent (« Passer la visite »), se ferment (Échap ou ×, reprise possible depuis « Aide ») et se relancent
depuis le menu « Aide » de l'en-tête.

## Ajouter une fonctionnalité au « Quoi de neuf »

`src/lib/onboarding/features.ts` liste les fonctionnalités du site. Ajouter un identifiant, son titre et son texte dans
`onboarding.features` (FR et EN) : les comptes qui ont déjà fait la visite la verront une fois, à leur prochaine connexion.
`assistant` n'est disponible que quand l'assistant est en ligne (`userAssistantEnabled()` : clé d'API **et**
`AGENT_USER_ENABLED=1`, ou modèle factice hors production), la même condition que le rendu du widget.

## Accroches dans les pages (`data-tour`)

| Attribut | Où | Fourni par |
|---|---|---|
| `help-menu` | Bouton « Aide » de l'en-tête | ce chapitre |
| `nav-account` | Lien « Mon compte » de l'en-tête | ce chapitre |
| `account-profile`, `account-games`, `account-subscriptions`, `account-data` | Titres de `/compte` | ce chapitre |
| `onboarding-stats` | Bloc « Visite guidée » du tableau de bord admin | ce chapitre |
| `assistant` | Bouton du widget de l'assistant | agent utilisateur |
| `admin-agent` | Lien vers `/admin/agent` | agent admin |
| `admin-github` | Champ « Repo GitHub » de la fiche d'un jeu (repli : `#githubRepo`) | chapitre 2 |

Une cible absente ou cachée (panneau du cube non affiché, par exemple) n'empêche rien : la carte s'affiche au centre, ou l'étape
est sautée si elle est optionnelle.

## Événements (window)

- `kalyos:tour` `{ action: "start" | "resume", tour: "user" | "admin" | "whats-new" }` : lance une visite. Le moteur appelle
  `preventDefault()` quand il la prend en charge.
- `kalyos:assistant` `{ action: "open", question }` : envoyé par les boutons de questions de l'étape assistant. Le widget l'écoute,
  ouvre son panneau et préremplit le champ sans envoyer. Cliquer une question ferme d'abord la visite (comptée comme terminée :
  la personne est allée jusqu'à l'assistant), puis ouvre l'assistant une fois le focus rendu.

## Données et RGPD

- Tables `onboarding_progress` (une ligne par compte et par visite : statut, étape, appareil, dates) et `onboarding_seen`
  (instantané du « Quoi de neuf »). Migration `drizzle/0019_onboarding.sql`.
- Un joueur **ou** un membre du staff : `player_id` ou `user_id`, avec suppression en cascade.
- Export du compte joueur : clés `onboarding_tours` et `onboarding_seen`. Suppression du compte : lignes supprimées.
- Aucune donnée personnelle dans les étapes : seulement le pseudo du compte connecté, affiché à lui-même.

## Mesure

`getOnboardingStats(db, { from, to })` renvoie, par visite : démarrées, terminées, passées, en cours, taux de complétion et étapes
d'abandon (statut `skipped` ou `paused`). Le bloc « Visite guidée » du tableau de bord admin l'affiche sur 30 jours.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `DISCORD_INVITE_URL` | Optionnelle. Lien d'invitation du Discord du studio (`https://discord.gg/…` ou `https://discord.com/invite/…`). Absente : la case « Rejoindre le Discord » n'apparaît pas. |

## Tests

- Unitaires : `src/lib/onboarding/tours.test.ts` (1, 3, 5 et 6 projets, aucun projet, joueur, EN, quoi de neuf, admin),
  `flow.test.ts` (parcours complet en base), `src/components/onboarding/*.test.tsx` (moteur, clavier, mobile).
- e2e : `e2e/onboarding.spec.ts`. En mode e2e (`E2E_TEST_ROUTES=1`), la visite ne démarre seule qu'avec le cookie `kalyos_tour=on`,
  pour ne pas gêner les autres specs. Le menu « Aide » marche sans ce cookie.
