import "server-only";
/**
 * Onboarding côté requête (chapitre 3) : qui regarde (session joueur ou staff), quelle visite démarrer automatiquement,
 * et préparation d'une visite à la demande. Les droits viennent toujours de la session serveur.
 */
import { cookies } from "next/headers";
import { getDb, type Db } from "@/db/client";
import type { Player, TourKind, User } from "@/db/schema";
import { getDictionary, isLang, type Lang } from "@/i18n";
import { SESSION_COOKIE, getSessionUser, hashToken } from "@/lib/auth/session";
import { PLAYER_COOKIE, getPlayerBySession } from "@/lib/players/sessions";
import { buildAdminTour } from "./admin-tour";
import { getAllProgress, getSeen, loadPlayerFacts, markChecked, sessionKeyOf, type Subject } from "./progress";
import { loadAdminState, loadStudioState } from "./state";
import type { HelpOptions, Tour, TourAutostart } from "./types";
import { buildUserTour } from "./user-tour";
import { buildWhatsNewTour, diffSnapshot } from "./whats-new";

export type Area = "public" | "admin";

export type Viewer = {
  subject: Subject | null;
  /** Empreinte de la session courante (une vérification du « Quoi de neuf » par connexion). */
  sessionKey: string | null;
  player: Player | null;
  staff: User | null;
};

/** Cookie de test : avec E2E_TEST_ROUTES=1, la visite ne démarre seule que si `kalyos_tour=on` (les autres e2e ne la voient pas). */
export const E2E_TOUR_COOKIE = "kalyos_tour";

/** Sur le site public : le compte joueur, sinon le compte staff (« tout le monde suit la visite utilisateur »). Dans l'admin : le staff. */
export async function getViewer(area: Area): Promise<Viewer> {
  const jar = await cookies();
  const staffToken = jar.get(SESSION_COOKIE)?.value;
  const playerToken = area === "public" ? jar.get(PLAYER_COOKIE)?.value : undefined;
  const db = getDb();
  const [player, staff] = await Promise.all([getPlayerBySession(db, playerToken), getSessionUser(db, staffToken)]);
  if (player && playerToken) return { subject: { kind: "player", id: player.id }, sessionKey: sessionKeyOf(hashToken(playerToken)), player, staff };
  if (staff && staffToken) return { subject: { kind: "staff", id: staff.id }, sessionKey: sessionKeyOf(hashToken(staffToken)), player: null, staff };
  return { subject: null, sessionKey: null, player: null, staff: null };
}

/** Invitation Discord du studio (variable DISCORD_INVITE_URL), seulement si c'est bien une invitation Discord en https. */
export function discordInviteUrl(raw = process.env.DISCORD_INVITE_URL): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    const ok = u.protocol === "https:" && ["discord.gg", "discord.com", "www.discord.com"].includes(u.hostname) && !u.username;
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

/** Langue de la visite admin : préférence du compte staff. */
export const staffLang = (staff: User): Lang => (isLang(staff.locale) ? staff.locale : "fr");

export async function buildTour(db: Db, kind: TourKind, viewer: Viewer, lang: Lang): Promise<Tour | null> {
  if (kind === "admin") {
    if (!viewer.staff) return null;
    return buildAdminTour(await loadAdminState(db), { lang, name: viewer.staff.name, role: viewer.staff.role });
  }
  const state = await loadStudioState(db);
  if (kind === "whats-new") {
    if (!viewer.subject) return null;
    const seen = await getSeen(db, viewer.subject);
    if (!seen.snapshot) return buildWhatsNewTour([], { v: 1, at: Date.now(), games: {}, features: [] }, lang);
    return buildWhatsNewTour(diffSnapshot(seen.snapshot, state), seen.snapshot, lang);
  }
  const p = viewer.player;
  return buildUserTour(state, {
    lang,
    audience: p ? "player" : viewer.staff ? "staff" : "anon",
    name: p ? (p.username ?? p.displayName) : (viewer.staff?.name ?? null),
    player: p ? await loadPlayerFacts(db, p) : undefined,
    discordUrl: discordInviteUrl(),
  });
}

/** Position de reprise : l'étape enregistrée si elle existe encore (la visite a pu changer avec les données), sinon son rang. */
export function resumeIndex(tour: Tour, stepId: string, stepIndex: number): number {
  const byId = tour.steps.findIndex((s) => s.id === stepId);
  if (byId >= 0) return byId;
  return Math.max(0, Math.min(stepIndex, tour.steps.length - 1));
}

export type OnboardingDecision = { persist: boolean; autostart: TourAutostart | null; help: HelpOptions };

/**
 * Au chargement d'une page : visite utilisateur à la première connexion (ou reprise si elle a été interrompue sans être
 * fermée), « Quoi de neuf » à une connexion suivante s'il y a du nouveau, visite admin au premier accès à l'admin.
 */
export async function decideOnboarding(
  db: Db,
  area: Area,
  viewer: Viewer,
  lang: Lang,
  opts: { autostart: boolean } = { autostart: true },
): Promise<OnboardingDecision> {
  const help: HelpOptions = { resumeUser: null, admin: area === "admin" && Boolean(viewer.staff), resumeAdmin: null };
  const subject = area === "admin" ? (viewer.staff ? ({ kind: "staff", id: viewer.staff.id } as const) : null) : viewer.subject;
  if (!subject) return { persist: false, autostart: null, help };
  const progress = await getAllProgress(db, subject);
  const paused = (k: TourKind) => {
    const p = progress[k];
    return p && p.status === "paused" ? { stepIndex: p.stepIndex, stepCount: p.stepCount } : null;
  };
  help.resumeUser = paused("user");
  help.resumeAdmin = area === "admin" ? paused("admin") : null;
  if (!opts.autostart) return { persist: true, autostart: null, help };

  const kind: TourKind = area === "admin" ? "admin" : "user";
  const main = progress[kind];
  if (!main || main.status === "in-progress") {
    const tour = await buildTour(db, kind, viewer, lang);
    if (!tour) return { persist: true, autostart: null, help };
    return { persist: true, autostart: { tour, stepIndex: main ? resumeIndex(tour, main.stepId, main.stepIndex) : 0 }, help };
  }
  if (area === "admin" || main.status === "paused") return { persist: true, autostart: null, help };

  // Visite utilisateur terminée ou passée : une vérification du « Quoi de neuf » par connexion.
  const seen = await getSeen(db, subject);
  if (seen.sessionKey && seen.sessionKey === viewer.sessionKey) return { persist: true, autostart: null, help };
  const state = await loadStudioState(db);
  const changes = seen.snapshot ? diffSnapshot(seen.snapshot, state) : [];
  if (!seen.snapshot || changes.length === 0) {
    await markChecked(db, subject, viewer.sessionKey, state);
    return { persist: true, autostart: null, help };
  }
  return { persist: true, autostart: { tour: buildWhatsNewTour(changes, seen.snapshot, lang), stepIndex: 0 }, help };
}

/** Libellés de la langue donnée (raccourci pour les composants serveur). */
export const onboardingText = (lang: Lang) => getDictionary(lang).onboarding;
