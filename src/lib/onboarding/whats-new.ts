/**
 * « Quoi de neuf » (chapitre 3). À chaque connexion suivante, on compare l'état réel du studio à l'instantané de ce que le
 * compte a déjà vu, et la mini-visite ne montre que la différence : nouvelles releases, nouveaux projets, changements de
 * statut, nouvelles fonctionnalités du site. Fonctions pures, testées dans whats-new.test.ts.
 */
import { z } from "zod";
import { GAME_STATUSES, type GameStatus } from "@/db/schema";
import { dateFormatter, getDictionary, type Lang } from "@/i18n";
import type { ReleaseState, StudioState } from "./state";
import type { Tour, TourStep } from "./types";

/** Au plus autant d'étapes de nouveautés ; le reste est résumé en une ligne. */
export const MAX_CHANGE_STEPS = 6;

const snapshotSchema = z.object({
  v: z.literal(1),
  /** Date de l'instantané (ms). */
  at: z.number(),
  /** Par id de jeu publié : statut vu, date de publication de la release la plus récente vue (null : aucune), nom. */
  games: z.record(z.string(), z.object({ s: z.enum(GAME_STATUSES), r: z.number().nullable(), n: z.string() })),
  features: z.array(z.string()),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export function takeSnapshot(state: StudioState, now = Date.now()): Snapshot {
  return {
    v: 1,
    at: now,
    games: Object.fromEntries(state.games.map((g) => [g.id, { s: g.status, r: g.releases[0]?.publishedAt ?? null, n: g.name }])),
    features: [...state.features],
  };
}

/** Instantané stocké (JSON) ; illisible ou d'une autre version : null (traité comme « rien vu », sans planter). */
export function parseSnapshot(raw: string | null | undefined): Snapshot | null {
  if (!raw) return null;
  try {
    const r = snapshotSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export type Change =
  | { kind: "release"; gameId: string; game: string; release: ReleaseState; href: string }
  | { kind: "project"; gameId: string; game: string; status: GameStatus; href: string | null }
  | { kind: "status"; gameId: string; game: string; from: GameStatus; to: GameStatus; href: string | null }
  | { kind: "feature"; id: string };

/**
 * Différence entre ce que le compte a vu et l'état actuel, dans l'ordre de la vitrine. Un nouveau projet n'apporte pas ses
 * releases en plus (il est présenté en entier). Un jeu dépublié ou retiré n'est pas une nouveauté.
 */
export function diffSnapshot(seen: Snapshot, state: StudioState): Change[] {
  const changes: Change[] = [];
  for (const g of state.games) {
    const prev = seen.games[g.id];
    if (!prev) {
      changes.push({ kind: "project", gameId: g.id, game: g.name, status: g.status, href: g.externalUrl });
      continue;
    }
    if (prev.s !== g.status) changes.push({ kind: "status", gameId: g.id, game: g.name, from: prev.s, to: g.status, href: g.externalUrl });
    const fresh = g.releases.filter((r) => prev.r === null || r.publishedAt > prev.r);
    // Plus anciennes d'abord : la mini-visite raconte dans l'ordre.
    for (const r of [...fresh].reverse()) changes.push({ kind: "release", gameId: g.id, game: g.name, release: r, href: r.htmlUrl });
  }
  for (const f of state.features) if (!seen.features.includes(f)) changes.push({ kind: "feature", id: f });
  return changes;
}

export function buildWhatsNewTour(changes: Change[], seen: Snapshot, lang: Lang, timeZone = "Europe/Paris"): Tour {
  const o = getDictionary(lang).onboarding;
  const w = o.whatsNew;
  const fmt = dateFormatter(lang, timeZone);
  const date = (ms: number) => fmt.format(new Date(ms));
  if (changes.length === 0) {
    return { kind: "whats-new", title: w.title, steps: [{ id: "nothing-new", title: o.ui.whatsNew, body: [o.ui.nothingNew] }] };
  }
  const shown = changes.slice(0, MAX_CHANGE_STEPS);
  const steps: TourStep[] = shown.map((c): TourStep => {
    switch (c.kind) {
      case "release":
        return {
          id: `release-${c.release.id}`,
          title: w.releaseTitle(c.game, c.release.tag),
          body: [w.releaseBody(c.release.name, date(c.release.publishedAt))],
          items: [{ id: "notes", label: w.releaseLink, href: c.href }],
        };
      case "project":
        return {
          id: `new-project-${c.gameId}`,
          route: "/",
          target: "#jeux-titre",
          title: w.newProjectTitle(c.game),
          body: [w.newProjectBody(o.status[c.status])],
          ...(c.href ? { items: [{ id: "site", label: o.user.visitSite, href: c.href }] } : {}),
        };
      case "status":
        return {
          id: `status-${c.gameId}`,
          route: "/",
          target: "#jeux-titre",
          title: w.statusTitle(c.game),
          body: [w.statusBody(c.game, o.status[c.from], o.status[c.to])],
          ...(c.href ? { items: [{ id: "site", label: o.user.visitSite, href: c.href }] } : {}),
        };
      case "feature": {
        const f = o.features[c.id as keyof typeof o.features];
        return { id: `feature-${c.id}`, title: w.featureTitle(f?.name ?? c.id), body: f ? [f.body] : [] };
      }
    }
  });
  const rest = changes.length - shown.length;
  if (rest > 0) steps[steps.length - 1]!.body.push(w.more(rest));
  // Une seule nouveauté : pas d'introduction, la mini-visite tient en une carte.
  if (changes.length > 1) steps.unshift({ id: "whats-new-intro", title: w.introTitle(date(seen.at)), body: [w.introBody(changes.length)] });
  return { kind: "whats-new", title: w.title, steps };
}
