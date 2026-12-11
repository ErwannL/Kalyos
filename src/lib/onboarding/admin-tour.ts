/**
 * Visite admin (chapitre 3) : déclenchée au premier accès d'un compte staff à l'admin, une seule fois. Présente l'admin, la
 * gestion des jeux, des médias, des releases, des liens GitHub et l'agent admin, avec les chiffres réels. Fonction pure.
 */
import type { Role } from "@/db/schema";
import { dateFormatter, getDictionary, type Lang } from "@/i18n";
import type { AdminState } from "./state";
import type { Tour, TourStep } from "./types";

export type AdminTourContext = { lang: Lang; name: string; role: Role; timeZone?: string };

export function buildAdminTour(state: AdminState, ctx: AdminTourContext): Tour {
  const t = getDictionary(ctx.lang).onboarding.admin;
  const fmt = dateFormatter(ctx.lang, ctx.timeZone ?? "Europe/Paris");
  const owner = ctx.role === "owner";
  const steps: TourStep[] = [
    {
      id: "admin-welcome",
      route: "/admin",
      title: t.welcomeTitle(ctx.name),
      body: [t.welcomeRole(owner), t.welcomeCounts(state.games, state.published, state.releases, state.media), t.welcomeDuration],
    },
    {
      id: "admin-dashboard",
      route: "/admin",
      target: '[data-testid="block-players"]',
      title: t.dashboardTitle,
      body: [t.dashboardBody],
    },
    {
      id: "admin-games",
      route: "/admin/jeux",
      target: "main h1",
      title: t.gamesTitle,
      body: [t.gamesBody(t.gamesCounts(state.byStatus.sorti, state.byStatus["en-cours"], state.byStatus["en-projet"])), t.gamesPublish],
    },
    {
      id: "admin-media",
      route: "/admin/medias",
      target: "main h1",
      title: t.mediaTitle,
      body: [t.mediaBody(state.media)],
    },
    {
      id: "admin-releases",
      route: "/admin",
      target: '[data-testid="block-releases"]',
      title: t.releasesTitle,
      body: [
        t.releasesBody,
        state.latestRelease
          ? t.releasesLatest(state.latestRelease.game, state.latestRelease.tag, fmt.format(new Date(state.latestRelease.publishedAt)))
          : t.releasesNone,
      ],
    },
    {
      id: "admin-github",
      // Formulaire du premier jeu : le champ du repo (chapitre 2 : `data-tour="admin-github"`, sinon le champ historique).
      route: state.firstGameId ? `/admin/jeux/${state.firstGameId}` : "/admin/jeux",
      target: state.firstGameId ? '[data-tour="admin-github"], #githubRepo' : "main h1",
      title: t.githubTitle,
      body: [t.githubBody(state.linkedRepos)],
    },
    {
      id: "admin-agent",
      // Agent admin (autre chantier) : lien `data-tour="admin-agent"` dans l'admin ; étape sautée tant qu'il n'existe pas.
      route: "/admin",
      target: '[data-tour="admin-agent"]',
      optional: true,
      title: t.agentTitle,
      body: [t.agentBody],
    },
    {
      id: "admin-onboarding-stats",
      route: "/admin",
      target: '[data-tour="onboarding-stats"]',
      optional: true,
      title: t.statsTitle,
      body: [t.statsBody],
    },
  ];
  if (owner) {
    steps.push({
      id: "admin-owner",
      route: "/admin",
      target: 'a[href="/admin/utilisateurs"]',
      optional: true,
      title: t.ownerTitle,
      body: [t.ownerBody],
    });
  }
  steps.push({ id: "admin-finish", target: '[data-tour="help-menu"]', title: t.finishTitle, body: [t.finishBody] });
  return { kind: "admin", title: t.title, steps };
}
