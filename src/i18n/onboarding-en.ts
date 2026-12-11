import type { OnboardingDictionary } from "./onboarding-fr";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** "A", "A and B", "A, B and C". */
export const listEn = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** English onboarding texts. Typed `OnboardingDictionary`: same keys as the French reference. */
export const onboardingEn: OnboardingDictionary = {
  ui: {
    dialogLabel: "Guided tour",
    stepOf: (current: number, total: number) => `Step ${current} of ${total}`,
    next: "Next",
    previous: "Back",
    finish: "Finish",
    skip: "Skip the tour",
    close: "Close the tour",
    later: "Later",
    askAssistant: "Ask this question",
    done: "done",
    todo: "to do",
    externalLink: "(new tab)",
    keyboardHint: "Left and right arrows: previous or next step. Escape: close (resume any time from “Help”).",
    help: "Help",
    helpMenu: "Help menu",
    startUserTour: "Start the guided tour",
    resumeUserTour: (step: number, total: number) => `Resume the tour (step ${step} of ${total})`,
    startAdminTour: "Admin tour",
    resumeAdminTour: (step: number, total: number) => `Resume the admin tour (step ${step} of ${total})`,
    whatsNew: "What's new?",
    nothingNew: "Nothing new since your last visit. See you soon!",
    loading: "Getting the tour ready…",
    loadError: "The tour could not be prepared. Please try again in a moment.",
  },
  status: {
    sorti: "released",
    "en-cours": "in the works",
    "en-projet": "planned",
  },
  user: {
    title: "Kalyos tour",
    welcomeTitle: (name: string | null) => (name ? `Welcome to Kalyos, ${name}!` : "Welcome to Kalyos!"),
    who: "Kalyos is an independent video game studio: a small team that makes its own games and everything around them.",
    what: "Here you can follow our projects, manage your player account and get our news.",
    counts: (total: number, released: number, building: number, planned: number) => {
      if (total === 0) return "Our projects will be showcased here very soon.";
      const parts = [released ? `${released} released` : "", building ? `${building} in the works` : "", planned ? `${planned} planned` : ""].filter(
        Boolean,
      );
      return `Today: ${total} ${plural(total, "project", "projects")} (${listEn(parts)}).`;
    },
    duration: "The tour takes two minutes. You can skip it and start it again whenever you like from the “Help” menu.",
    durationMobile: "The tour takes two minutes. You can skip it and start it again from the “Help” menu at the top of the screen.",
    projectsTitle: "Our projects",
    projectsNone: "No project has been published yet. Come back soon: the tour will update itself.",
    projectsReleasedDetail: (names: string[]) =>
      names.length === 1 ? `${names[0]} is out: we'll show it to you next.` : `${listEn(names)} are out: we'll show them to you next.`,
    projectsNoRelease: "No game is out yet: everything is being built right now.",
    projectsOthers: (building: number, planned: number) => {
      const others = building + planned;
      if (others === 0) return "";
      if (planned === 0) return others === 1 ? "The other one is in the works." : `The other ${others} are in the works.`;
      if (building === 0) return others === 1 ? "The other one is planned." : `The other ${others} are planned.`;
      return `The other ${others} are in the works or planned.`;
    },
    projectItem: (status: string, version: string | null) => (version ? `${status} · ${version}` : status),
    placeholderPitch: "Coming soon.",
    releasedTitle: (name: string) => `${name}, out now`,
    buildingTitle: (name: string) => `${name}, in the works`,
    buildingIntro: "This game is still being built. Here is what you can already see:",
    latestRelease: (tag: string, date: string) => `Latest version: ${tag}, published on ${date}.`,
    latestPreview: (tag: string, date: string) => `Latest preview: ${tag}, published on ${date}.`,
    achievements: (n: number) => `${n} ${plural(n, "achievement", "achievements")} to unlock`,
    leaderboards: (n: number) => `${n} ${plural(n, "leaderboard", "leaderboards")}`,
    cloudSaves: "Cloud saves with your Kalyos account",
    genre: (genre: string) => `Genre: ${genre}`,
    visitSite: "Visit the project's website",
    preregistrationOpen: "Pre-registration open",
    accountTitle: "Your player account",
    accountIntro: "One account for every game from the studio. Here is what it gives you:",
    accountGuestIntro: "With a free Kalyos account, a single login follows you across all our games:",
    accountCreate: "Create my account",
    featurePreregistration: (names: string[]) =>
      names.length ? `Pre-registration: ${listEn(names)}` : "Pre-registration: none open right now",
    featureNewsletter: "Studio newsletter: one email a month at most",
    featureSaves: (games: number) =>
      games ? `Cloud saves: active in ${games} ${plural(games, "game", "games")}` : "Cloud saves: coming with our first games",
    featureAchievements: (n: number) => (n ? `Achievements: ${n} to unlock` : "Achievements: coming with our first games"),
    featureSettings: "Settings: site language (French or English), at the top of the page",
    featurePrivacy: "Privacy: export your data or delete your account, at any time",
    subsTitle: "Pre-registration and newsletter",
    subsBody: (subscribed: number, open: string[]) => {
      const mine = subscribed ? `You already follow ${subscribed} ${plural(subscribed, "list", "lists")}.` : "You don't follow any list yet.";
      const avail = open.length ? ` Pre-registration open: ${listEn(open)}.` : "";
      return `${mine}${avail} Every sign-up is confirmed by email and can be removed in one click.`;
    },
    gamesTitle: "Cloud saves and achievements",
    gamesBody: (linked: number, saves: number, unlocked: number) =>
      linked
        ? `Your account is linked to ${linked} ${plural(linked, "game", "games")}: ${saves} cloud ${plural(saves, "save", "saves")} and ${unlocked} ${plural(unlocked, "achievement", "achievements")} unlocked.`
        : "Sign in to a Kalyos game with these credentials: your saves and achievements will follow your account from one device to another.",
    gamesAvailable: (achievements: number, savesGames: number) =>
      `In our games today: ${achievements} ${plural(achievements, "achievement", "achievements")} to unlock, cloud saves in ${savesGames} ${plural(savesGames, "game", "games")}.`,
    privacyTitle: "Settings and privacy",
    privacyBody: "This is where you export all your data (JSON file) or delete your account. The site language is switched at the top of the page.",
    privacyLink: "Privacy policy",
    assistantTitle: "Your assistant",
    assistantBody: "A question about our games or your account? The assistant answers from the site's real data, and cites its sources.",
    assistantTry: "For example, try:",
    questionLatestUpdate: (game: string) => `When was ${game} last updated?`,
    questionInDevelopment: "Which games are in development?",
    questionPreregistered: (game: string) => `Am I pre-registered for ${game}?`,
    questionUnsubscribe: "How do I unsubscribe from the newsletter?",
    questionContact: "What is the contact email?",
    finishTitle: "Getting started",
    finishBody: "To get going:",
    finishHelp: "Thanks for taking the tour! It stays available any time from the “Help” menu.",
    checkProfile: "Complete your profile",
    checkProfileDetail: (missing: string[]) => (missing.length ? `missing: ${listEn(missing)}` : "complete"),
    missingUsername: "a username",
    missingEmail: "an email address",
    checkAccount: "Create your Kalyos account",
    checkSubscribe: "Sign up for a game",
    checkSubscribeDetail: (names: string[]) => (names.length ? listEn(names) : ""),
    checkDiscord: "Join the studio's Discord",
  },
  whatsNew: {
    title: "What's new",
    introTitle: (date: string) => `What's new since ${date}`,
    introBody: (n: number) => `${n} ${plural(n, "update", "updates")} since your last visit. We only show you what changed.`,
    releaseTitle: (game: string, tag: string) => `New version of ${game}: ${tag}`,
    releaseBody: (name: string, date: string) => `“${name}”, published on ${date}.`,
    releaseLink: "Read the release notes",
    newProjectTitle: (name: string) => `New project: ${name}`,
    newProjectBody: (status: string) => `It joins the studio, ${status}.`,
    statusTitle: (name: string) => `${name} has a new status`,
    statusBody: (name: string, from: string, to: string) => `${name} goes from “${from}” to “${to}”.`,
    featureTitle: (name: string) => `New on the site: ${name}`,
    more: (n: number) => `And ${n} more ${plural(n, "update", "updates")}: find them on the projects page.`,
  },
  features: {
    "guided-tour": { name: "the guided tour", body: "Start it again at any time from the “Help” menu." },
    "whats-new": { name: "“What's new”", body: "Each time you sign in, only what changed since your last visit." },
    assistant: { name: "the Kalyos assistant", body: "Ask about our games and your account, with sourced answers." },
  },
  admin: {
    title: "Admin tour",
    welcomeTitle: (name: string) => `Welcome to the admin, ${name}`,
    welcomeRole: (owner: boolean) =>
      owner
        ? "You are an owner: you manage everything, including staff accounts and the log."
        : "You are an editor: you create and edit content; deletions are reserved for owners.",
    welcomeCounts: (games: number, published: number, releases: number, media: number) =>
      `Right now: ${games} ${plural(games, "game", "games")} (${published} published), ${releases} ${plural(releases, "release", "releases")} and ${media} media ${plural(media, "file", "files")}.`,
    welcomeDuration: "The tour takes a minute and can be started again from the “Help” menu.",
    dashboardTitle: "The dashboard",
    dashboardBody: "Active players, crashes by version, releases and pre-registrations: everything is computed live. The “Game” filter narrows the figures to one project.",
    gamesTitle: "Managing games",
    gamesBody: (counts: string) => `Each game has a status, which the showcase and the new-account tour pick up automatically. ${counts}`,
    gamesCounts: (released: number, building: number, planned: number) =>
      `Today: ${released} released, ${building} in the works, ${planned} planned.`,
    gamesPublish: "An unpublished game stays hidden from the public.",
    mediaTitle: "Media",
    mediaBody: (n: number) => `${n} ${plural(n, "file", "files")} so far. Images and documents uploaded here are used as covers and in the press kit.`,
    releasesTitle: "Game releases",
    releasesBody: "Releases come from GitHub: each release published on a game's linked repo becomes a changelog entry, announced on Discord.",
    releasesLatest: (game: string, tag: string, date: string) => `Most recent: ${game} ${tag}, on ${date}.`,
    releasesNone: "No release received yet.",
    githubTitle: "GitHub links",
    githubBody: (linked: number) =>
      `${linked} ${plural(linked, "game is", "games are")} linked to a GitHub repo. A public link to the repo is only switched on after an audit (secrets, licences, third-party content): if there is a risk, it stays off, with the reason.`,
    agentTitle: "The admin agent",
    agentBody: "Ask it about statistics and the change history. It prepares actions, but you always confirm them.",
    statsTitle: "Tour analytics",
    statsBody: "The guided tour's completion rate and most abandoned step are tracked on the dashboard.",
    ownerTitle: "Owners only",
    ownerBody: "Staff accounts and the log of personal data views (GDPR).",
    finishTitle: "Over to you",
    finishBody: "Start this tour again from the “Help” menu, at the top of every page.",
  },
  stats: {
    title: "Guided tour",
    tour: { user: "User tour", admin: "Admin tour", "whats-new": "What's new" },
    started: "Started",
    completed: "Completed",
    skipped: "Skipped",
    inProgress: "In progress",
    completionRate: "Completion rate",
    mostAbandoned: "Most abandoned step",
    none: "No tour yet.",
    noAbandon: "none",
    abandonedCount: (step: string, n: number) => `${step} (${n})`,
    period: (days: number) => `Over ${days} days.`,
  },
};
