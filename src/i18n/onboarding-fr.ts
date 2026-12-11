import type { Widen } from "./types";

/**
 * Textes de l'onboarding (chapitre 3) : moteur de visite, visite utilisateur, visite admin, « Quoi de neuf » et mesure.
 * Les phrases sont des gabarits : les chiffres, noms de projets, versions et dates viennent toujours des données en direct
 * (src/lib/onboarding). Ton du studio : chaleureux, vouvoiement, phrases courtes.
 */

const plural = (n: number, one: string, many: string) => (n <= 1 ? one : many);
/** « A », « A et B », « A, B et C ». */
/** Élision : « de Projet 5 », « d'Ascendrya ». */
export const deFr = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`);
export const listFr = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;

export const onboardingFr = {
  ui: {
    dialogLabel: "Visite guidée",
    stepOf: (current: number, total: number) => `Étape ${current} sur ${total}`,
    next: "Suivant",
    previous: "Précédent",
    finish: "Terminer",
    skip: "Passer la visite",
    close: "Fermer la visite",
    later: "Plus tard",
    askAssistant: "Poser cette question",
    done: "fait",
    todo: "à faire",
    externalLink: "(nouvel onglet)",
    keyboardHint: "Flèches gauche et droite : étape précédente ou suivante. Échap : fermer (reprise possible depuis « Aide »).",
    help: "Aide",
    helpMenu: "Menu d'aide",
    startUserTour: "Lancer la visite guidée",
    resumeUserTour: (step: number, total: number) => `Reprendre la visite (étape ${step} sur ${total})`,
    startAdminTour: "Visite de l'admin",
    resumeAdminTour: (step: number, total: number) => `Reprendre la visite de l'admin (étape ${step} sur ${total})`,
    whatsNew: "Quoi de neuf ?",
    nothingNew: "Rien de neuf depuis votre dernière visite. À bientôt !",
    loading: "Préparation de la visite…",
    loadError: "La visite n'a pas pu être préparée. Réessayez dans un instant.",
  },
  status: {
    sorti: "sorti",
    "en-cours": "en construction",
    "en-projet": "prévu",
  },
  user: {
    title: "Visite de Kalyos",
    welcomeTitle: (name: string | null) => (name ? `Bienvenue chez Kalyos, ${name} !` : "Bienvenue chez Kalyos !"),
    who: "Kalyos est un studio indépendant de jeux vidéo : une petite équipe qui fabrique ses jeux et tout ce qui les entoure.",
    what: "Ici, vous suivez nos projets, vous gérez votre compte joueur et vous recevez nos nouvelles.",
    counts: (total: number, released: number, building: number, planned: number) => {
      if (total === 0) return "Nos projets seront présentés ici très bientôt.";
      const parts = [
        released ? `${released} ${plural(released, "sorti", "sortis")}` : "",
        building ? `${building} en construction` : "",
        planned ? `${planned} ${plural(planned, "prévu", "prévus")}` : "",
      ].filter(Boolean);
      return `Aujourd'hui : ${total} ${plural(total, "projet", "projets")} (${listFr(parts)}).`;
    },
    duration: "La visite prend deux minutes. Vous pouvez la passer, puis la relancer quand vous voulez depuis le menu « Aide ».",
    durationMobile: "La visite prend deux minutes. Vous pouvez la passer, puis la relancer depuis le menu « Aide » en haut de l'écran.",
    projectsTitle: "Nos projets",
    projectsNone: "Aucun projet n'est encore publié. Revenez bientôt : la visite s'enrichira toute seule.",
    projectsReleasedDetail: (names: string[]) =>
      names.length === 1 ? `${names[0]} est sorti : on vous le présente juste après.` : `${listFr(names)} sont sortis : on vous les présente juste après.`,
    projectsNoRelease: "Aucun jeu n'est encore sorti : tout se construit en ce moment.",
    projectsOthers: (building: number, planned: number) => {
      const others = building + planned;
      if (others === 0) return "";
      if (planned === 0) return `${plural(others, "L'autre est", `Les ${others} autres sont`)} en construction.`;
      if (building === 0) return `${plural(others, "L'autre est prévu", `Les ${others} autres sont prévus`)}.`;
      return `Les ${others} autres sont en construction ou prévus.`;
    },
    projectItem: (status: string, version: string | null) => (version ? `${status} · ${version}` : status),
    placeholderPitch: "Bientôt dévoilé.",
    releasedTitle: (name: string) => `${name}, sorti`,
    buildingTitle: (name: string) => `${name}, en construction`,
    buildingIntro: "Ce jeu est en construction. Voici ce qu'on peut déjà en voir :",
    latestRelease: (tag: string, date: string) => `Dernière version : ${tag}, publiée le ${date}.`,
    latestPreview: (tag: string, date: string) => `Dernière préversion : ${tag}, publiée le ${date}.`,
    achievements: (n: number) => `${n} ${plural(n, "succès à débloquer", "succès à débloquer")}`,
    leaderboards: (n: number) => `${n} ${plural(n, "classement", "classements")}`,
    cloudSaves: "Sauvegardes cloud avec votre compte Kalyos",
    genre: (genre: string) => `Genre : ${genre}`,
    visitSite: "Voir le site du projet",
    preregistrationOpen: "Préinscriptions ouvertes",
    accountTitle: "Votre compte joueur",
    accountIntro: "Un seul compte pour tous les jeux du studio. Voici ce qu'il vous apporte :",
    accountGuestIntro: "Avec un compte Kalyos (gratuit), un seul identifiant vous suit dans tous nos jeux :",
    accountCreate: "Créer mon compte",
    featurePreregistration: (names: string[]) =>
      names.length ? `Préinscriptions : ${listFr(names)}` : "Préinscriptions : aucune ouverte pour l'instant",
    featureNewsletter: "Newsletter du studio : une nouvelle par mois au plus",
    featureSaves: (games: number) =>
      games ? `Sauvegardes cloud : actives dans ${games} ${plural(games, "jeu", "jeux")}` : "Sauvegardes cloud : arrivent avec nos premiers jeux",
    featureAchievements: (n: number) => (n ? `Succès : ${n} à débloquer` : "Succès : arrivent avec nos premiers jeux"),
    featureSettings: "Paramètres : langue du site (français ou anglais), en haut de page",
    featurePrivacy: "Confidentialité : export de vos données et suppression du compte, à tout moment",
    subsTitle: "Préinscriptions et newsletter",
    subsBody: (subscribed: number, open: string[]) => {
      const mine = subscribed ? `Vous suivez déjà ${subscribed} ${plural(subscribed, "liste", "listes")}.` : "Vous ne suivez encore aucune liste.";
      const avail = open.length ? ` Préinscriptions ouvertes : ${listFr(open)}.` : "";
      return `${mine}${avail} Chaque inscription est confirmée par e-mail, et se retire en un clic.`;
    },
    gamesTitle: "Sauvegardes cloud et succès",
    gamesBody: (linked: number, saves: number, unlocked: number) =>
      linked
        ? `Votre compte est lié à ${linked} ${plural(linked, "jeu", "jeux")} : ${saves} ${plural(saves, "sauvegarde", "sauvegardes")} dans le cloud et ${unlocked} ${plural(unlocked, "succès débloqué", "succès débloqués")}.`
        : "Connectez-vous dans un jeu Kalyos avec ces identifiants : vos sauvegardes et vos succès suivront votre compte d'un appareil à l'autre.",
    gamesAvailable: (achievements: number, savesGames: number) =>
      `Dans nos jeux aujourd'hui : ${achievements} ${plural(achievements, "succès", "succès")} à débloquer, sauvegardes cloud dans ${savesGames} ${plural(savesGames, "jeu", "jeux")}.`,
    privacyTitle: "Paramètres et confidentialité",
    privacyBody: "Ici, vous exportez toutes vos données (fichier JSON) ou supprimez votre compte. La langue du site se change en haut de page.",
    privacyLink: "Politique de confidentialité",
    assistantTitle: "Votre assistant",
    assistantBody: "Une question sur nos jeux ou votre compte ? L'assistant répond à partir des vraies données du site, avec ses sources.",
    assistantTry: "Essayez par exemple :",
    questionLatestUpdate: (game: string) => `De quand date la dernière mise à jour ${deFr(game)} ?`,
    questionInDevelopment: "Quels jeux sont en développement ?",
    questionPreregistered: (game: string) => `Suis-je préinscrit à ${game} ?`,
    questionUnsubscribe: "Comment je me désinscris de la newsletter ?",
    questionContact: "Quel est le mail de contact ?",
    finishTitle: "Bien démarrer",
    finishBody: "Pour bien commencer :",
    finishHelp: "Merci d'avoir fait le tour ! Elle reste disponible à tout moment dans le menu « Aide ».",
    checkProfile: "Compléter votre profil",
    checkProfileDetail: (missing: string[]) => (missing.length ? `il manque : ${listFr(missing)}` : "complet"),
    missingUsername: "un pseudo",
    missingEmail: "une adresse e-mail",
    checkAccount: "Créer votre compte Kalyos",
    checkSubscribe: "Vous inscrire à un jeu",
    checkSubscribeDetail: (names: string[]) => (names.length ? listFr(names) : ""),
    checkDiscord: "Rejoindre le Discord du studio",
  },
  whatsNew: {
    title: "Quoi de neuf",
    introTitle: (date: string) => `Quoi de neuf depuis le ${date}`,
    introBody: (n: number) => `${n} ${plural(n, "nouveauté", "nouveautés")} depuis votre dernière visite. On vous montre seulement ce qui a changé.`,
    releaseTitle: (game: string, tag: string) => `Nouvelle version ${deFr(game)} : ${tag}`,
    releaseBody: (name: string, date: string) => `« ${name} », publiée le ${date}.`,
    releaseLink: "Lire les notes de version",
    newProjectTitle: (name: string) => `Nouveau projet : ${name}`,
    newProjectBody: (status: string) => `Il rejoint le studio, ${status}.`,
    statusTitle: (name: string) => `${name} change de statut`,
    statusBody: (name: string, from: string, to: string) => `${name} passe de « ${from} » à « ${to} ».`,
    featureTitle: (name: string) => `Nouveau sur le site : ${name}`,
    more: (n: number) => `Et ${n} ${plural(n, "autre nouveauté", "autres nouveautés")} : retrouvez-les sur la page des projets.`,
  },
  features: {
    "guided-tour": { name: "la visite guidée", body: "Elle se relance à tout moment depuis le menu « Aide »." },
    "whats-new": { name: "« Quoi de neuf »", body: "À chaque connexion, seulement ce qui a changé depuis votre dernière visite." },
    assistant: { name: "l'assistant Kalyos", body: "Posez vos questions sur nos jeux et votre compte, réponses sourcées." },
  },
  admin: {
    title: "Visite de l'admin",
    welcomeTitle: (name: string) => `Bienvenue dans l'admin, ${name}`,
    welcomeRole: (owner: boolean) =>
      owner
        ? "Vous êtes propriétaire : vous gérez tout, y compris les comptes du staff et le journal."
        : "Vous êtes éditeur : vous créez et modifiez les contenus ; les suppressions sont réservées aux propriétaires.",
    welcomeCounts: (games: number, published: number, releases: number, media: number) =>
      `En ce moment : ${games} ${plural(games, "jeu", "jeux")} (${published} ${plural(published, "publié", "publiés")}), ${releases} ${plural(releases, "release", "releases")} et ${media} ${plural(media, "média", "médias")}.`,
    welcomeDuration: "La visite prend une minute, et se relance depuis le menu « Aide ».",
    dashboardTitle: "Le tableau de bord",
    dashboardBody: "Joueurs actifs, crashs par version, releases et préinscriptions : tout est calculé en direct. Le filtre « Jeu » restreint les chiffres à un projet.",
    gamesTitle: "Gestion des jeux",
    gamesBody: (counts: string) => `Chaque jeu a un statut, que la vitrine et la visite des nouveaux comptes reprennent automatiquement. ${counts}`,
    gamesCounts: (released: number, building: number, planned: number) =>
      `Aujourd'hui : ${released} ${plural(released, "sorti", "sortis")}, ${building} en construction, ${planned} ${plural(planned, "prévu", "prévus")}.`,
    gamesPublish: "Un jeu non publié reste invisible du public.",
    mediaTitle: "Médias",
    mediaBody: (n: number) => `${n} ${plural(n, "fichier", "fichiers")} pour l'instant. Images et documents téléversés ici servent de couvertures et au kit presse.`,
    releasesTitle: "Releases",
    releasesBody: "Les releases arrivent de GitHub : chaque publication sur le repo lié à un jeu devient une entrée de changelog, annoncée sur Discord.",
    releasesLatest: (game: string, tag: string, date: string) => `Dernière en date : ${game} ${tag}, le ${date}.`,
    releasesNone: "Aucune release reçue pour l'instant.",
    githubTitle: "Liens GitHub",
    githubBody: (linked: number) =>
      `${linked} ${plural(linked, "jeu est relié", "jeux sont reliés")} à un repo GitHub. Un lien public vers le repo n'est activé qu'après un audit (secrets, licences, contenus tiers) : en cas de risque, il reste désactivé, avec le motif.`,
    agentTitle: "L'agent admin",
    agentBody: "Posez-lui vos questions sur les statistiques et l'historique des modifications. Il prépare les actions, mais c'est toujours vous qui validez.",
    statsTitle: "Mesure de la visite",
    statsBody: "Le taux de fin de la visite guidée et l'étape la plus abandonnée sont suivis dans le tableau de bord.",
    ownerTitle: "Réservé aux propriétaires",
    ownerBody: "Comptes du staff et journal des consultations de données personnelles (RGPD).",
    finishTitle: "À vous de jouer",
    finishBody: "Cette visite se relance depuis le menu « Aide », en haut de chaque page.",
  },
  stats: {
    title: "Visite guidée",
    tour: { user: "Visite utilisateur", admin: "Visite admin", "whats-new": "Quoi de neuf" },
    started: "Commencées",
    completed: "Terminées",
    skipped: "Passées",
    inProgress: "En cours",
    completionRate: "Taux de fin",
    mostAbandoned: "Étape la plus abandonnée",
    none: "Aucune visite pour l'instant.",
    noAbandon: "aucune",
    abandonedCount: (step: string, n: number) => `${step} (${n})`,
    period: (days: number) => `Sur ${days} jours.`,
  },
};

export type OnboardingDictionary = Widen<typeof onboardingFr>;
