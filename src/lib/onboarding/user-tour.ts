/**
 * Visite utilisateur (chapitre 3), générée à partir de l'état réel du studio et du compte. Fonction pure : testée avec
 * 1, 3 et 6 projets de statuts différents (user-tour.test.ts).
 *
 * Parcours : bienvenue (qui, quoi, combien de projets) → projets (un projet sorti est détaillé avec ses fonctionnalités, un
 * projet en construction est annoncé comme tel avec ce qui est montrable, un projet prévu tient en une ligne) → compte
 * (préinscriptions, newsletter, sauvegardes cloud, succès, paramètres, confidentialité) → assistant (3 questions) → fin
 * (checklist de démarrage).
 */
import { dateFormatter, getDictionary, type Lang } from "@/i18n";
import type { GameState, StudioState } from "./state";
import type { Tour, TourItem, TourStep } from "./types";

/** Au plus autant d'étapes de détail par catégorie : au-delà, les projets restent listés dans l'étape « Nos projets ». */
export const MAX_RELEASED_STEPS = 3;
export const MAX_BUILDING_STEPS = 2;

export type PlayerFacts = {
  hasUsername: boolean;
  hasEmail: boolean;
  /** Listes suivies depuis le compte : `null` = newsletter du studio, sinon id du jeu. */
  subscriptions: (string | null)[];
  linkedGames: number;
  saves: number;
  unlockedAchievements: number;
};

export type UserTourContext = {
  lang: Lang;
  /** Qui suit la visite : joueur connecté, membre du staff sur le site public, ou visiteur sans compte. */
  audience: "player" | "staff" | "anon";
  /** Pseudo ou nom affiché, pour l'accueil. */
  name: string | null;
  /** Données du compte joueur (audience « player » seulement). */
  player?: PlayerFacts;
  /** Invitation Discord du studio (DISCORD_INVITE_URL), si configurée. */
  discordUrl: string | null;
  /** Fuseau des dates affichées (défaut : Europe/Paris). */
  timeZone?: string;
};

const tourText = (lang: Lang) => getDictionary(lang).onboarding;

export function splitByStatus(games: GameState[]) {
  return {
    released: games.filter((g) => g.status === "sorti"),
    building: games.filter((g) => g.status === "en-cours"),
    planned: games.filter((g) => g.status === "en-projet"),
  };
}

const latestStable = (g: GameState) => g.releases.find((r) => !r.prerelease) ?? null;

/** Ce qu'un projet en construction a de montrable : pas un projet provisoire, et au moins un texte, un site ou une release. */
export const isShowable = (g: GameState) => !g.placeholder && Boolean(g.pitch.trim() || g.externalUrl || g.releases.length);

export function buildUserTour(state: StudioState, ctx: UserTourContext): Tour {
  const o = tourText(ctx.lang);
  const u = o.user;
  const fmt = dateFormatter(ctx.lang, ctx.timeZone ?? "Europe/Paris");
  const date = (ms: number) => fmt.format(new Date(ms));
  const { released, building, planned } = splitByStatus(state.games);
  const total = state.games.length;
  const steps: TourStep[] = [];

  // 1. Bienvenue : qui, quoi, combien.
  const who = ctx.lang === "fr" && state.studioText ? state.studioText : u.who;
  steps.push({
    id: "welcome",
    route: "/",
    title: u.welcomeTitle(ctx.name),
    body: [who, u.what, u.counts(total, released.length, building.length, planned.length), u.duration],
    bodyMobile: [who, u.what, u.counts(total, released.length, building.length, planned.length), u.durationMobile],
  });

  // 2. Projets : vue d'ensemble, puis détail des projets sortis et des projets en construction montrables.
  const detailedReleased = released.slice(0, MAX_RELEASED_STEPS);
  const detailedBuilding = building.filter(isShowable).slice(0, MAX_BUILDING_STEPS);
  // Même ordre que la visite : sortis, puis en construction, puis prévus (ordre du site à l'intérieur de chaque groupe).
  const projectItems: TourItem[] = [...released, ...building, ...planned].map((g) => {
    const stable = latestStable(g);
    const version = g.status === "en-projet" ? null : (stable ?? g.releases[0])?.tag ?? null;
    return {
      id: `project-${g.slug}`,
      label: g.name,
      detail: u.projectItem(o.status[g.status], version),
      ...(g.externalUrl ? { href: g.externalUrl, hrefLabel: u.visitSite } : {}),
    };
  });
  const overview: string[] = [];
  if (total === 0) overview.push(u.projectsNone);
  else {
    overview.push(u.counts(total, released.length, building.length, planned.length));
    overview.push(released.length ? u.projectsReleasedDetail(detailedReleased.map((g) => g.name)) : u.projectsNoRelease);
    const others = u.projectsOthers(building.length, planned.length);
    if (released.length && others) overview.push(others);
  }
  steps.push({ id: "projects", route: "/", target: "#jeux-titre", title: u.projectsTitle, body: overview, items: projectItems });

  for (const g of detailedReleased) {
    const stable = latestStable(g);
    const items: TourItem[] = [];
    if (g.achievements) items.push({ id: "achievements", label: u.achievements(g.achievements) });
    if (g.leaderboards) items.push({ id: "leaderboards", label: u.leaderboards(g.leaderboards) });
    if (g.cloudSaves) items.push({ id: "cloud-saves", label: u.cloudSaves });
    if (g.externalUrl) items.push({ id: "site", label: u.visitSite, href: g.externalUrl });
    steps.push({
      id: `project-${g.slug}`,
      route: "/",
      title: u.releasedTitle(g.name),
      body: [g.pitch, u.genre(g.genre), ...(stable ? [u.latestRelease(stable.tag, date(stable.publishedAt))] : [])].filter(Boolean),
      items,
    });
  }
  for (const g of detailedBuilding) {
    const latest = g.releases[0];
    const items: TourItem[] = [];
    if (g.externalUrl) items.push({ id: "site", label: u.visitSite, href: g.externalUrl });
    steps.push({
      id: `project-${g.slug}`,
      route: "/",
      title: u.buildingTitle(g.name),
      body: [
        u.buildingIntro,
        g.pitch,
        u.genre(g.genre),
        ...(latest ? [(latest.prerelease ? u.latestPreview : u.latestRelease)(latest.tag, date(latest.publishedAt))] : []),
      ].filter(Boolean),
      items,
    });
  }

  // 3. Fonctionnalités du compte.
  const openPrereg = planned.map((g) => g.name);
  const achievementsTotal = state.games.reduce((n, g) => n + g.achievements, 0);
  const savesGames = state.games.filter((g) => g.cloudSaves).length;
  if (ctx.audience === "player" && ctx.player) {
    const p = ctx.player;
    steps.push({
      id: "account-subscriptions",
      route: "/compte",
      target: '[data-tour="account-subscriptions"]',
      title: u.subsTitle,
      body: [u.subsBody(p.subscriptions.length, openPrereg.filter((_, i) => !p.subscriptions.includes(planned[i]!.id)))],
    });
    steps.push({
      id: "account-games",
      route: "/compte",
      target: '[data-tour="account-games"]',
      title: u.gamesTitle,
      body: [u.gamesBody(p.linkedGames, p.saves, p.unlockedAchievements), u.gamesAvailable(achievementsTotal, savesGames)],
    });
    steps.push({
      id: "account-privacy",
      route: "/compte",
      target: '[data-tour="account-data"]',
      title: u.privacyTitle,
      body: [u.privacyBody],
      items: [{ id: "privacy", label: u.privacyLink, href: "/confidentialite" }],
    });
  } else {
    steps.push({
      id: "account",
      target: '[data-tour="nav-account"]',
      title: u.accountTitle,
      body: [ctx.audience === "anon" ? u.accountGuestIntro : u.accountIntro],
      items: [
        { id: "preregistration", label: u.featurePreregistration(openPrereg) },
        { id: "newsletter", label: u.featureNewsletter },
        { id: "cloud-saves", label: u.featureSaves(savesGames) },
        { id: "achievements", label: u.featureAchievements(achievementsTotal) },
        { id: "settings", label: u.featureSettings },
        { id: "privacy", label: u.featurePrivacy, href: "/confidentialite", hrefLabel: u.privacyLink },
        ...(ctx.audience === "anon" ? [{ id: "create", label: u.accountCreate, href: "/compte/inscription" }] : []),
      ],
    });
  }

  // 4. Assistant (agent utilisateur) : sauté tant que son widget n'est pas sur la page.
  steps.push({
    id: "assistant",
    target: '[data-tour="assistant"]',
    optional: true,
    title: u.assistantTitle,
    body: [u.assistantBody, u.assistantTry],
    questions: assistantQuestions(state, ctx),
  });

  // 5. Fin : checklist de démarrage, cochée d'après les données du compte.
  const checklist: TourItem[] = [];
  if (ctx.audience === "player" && ctx.player) {
    const missing = [...(ctx.player.hasUsername ? [] : [u.missingUsername]), ...(ctx.player.hasEmail ? [] : [u.missingEmail])];
    checklist.push({ id: "profile", label: u.checkProfile, detail: u.checkProfileDetail(missing), href: "/compte", done: missing.length === 0 });
  } else {
    checklist.push({ id: "account", label: u.checkAccount, href: "/compte/inscription", done: false });
  }
  const subscribedGames = ctx.player?.subscriptions.filter((s): s is string => s !== null) ?? [];
  // Aucun jeu « en-projet » : aucune préinscription possible, donc pas de case impossible à cocher.
  if (planned.length > 0 || subscribedGames.length > 0) {
    checklist.push({
      id: "subscribe",
      label: u.checkSubscribe,
      detail: u.checkSubscribeDetail(planned.filter((g) => !subscribedGames.includes(g.id)).map((g) => g.name)) || undefined,
      href: ctx.audience === "player" ? "/compte" : "/",
      done: subscribedGames.length > 0,
    });
  }
  if (ctx.discordUrl) checklist.push({ id: "discord", label: u.checkDiscord, href: ctx.discordUrl });
  steps.push({
    id: "finish",
    target: '[data-tour="help-menu"]',
    title: u.finishTitle,
    body: [u.finishHelp, u.finishBody],
    items: checklist,
    checklist: true,
  });

  return { kind: "user", title: u.title, steps };
}

/** Trois questions d'exemple pour l'assistant, construites à partir des projets réels et du compte. */
export function assistantQuestions(state: StudioState, ctx: Pick<UserTourContext, "lang" | "audience">): string[] {
  const u = tourText(ctx.lang).user;
  const withRelease = state.games.find((g) => g.releases.length > 0);
  const planned = state.games.find((g) => g.status === "en-projet");
  const q: string[] = [];
  if (withRelease) q.push(u.questionLatestUpdate(withRelease.name));
  q.push(u.questionInDevelopment);
  if (ctx.audience === "player" && planned) q.push(u.questionPreregistered(planned.name));
  else q.push(u.questionUnsubscribe);
  if (q.length < 3) q.push(u.questionContact);
  return q.slice(0, 3);
}
