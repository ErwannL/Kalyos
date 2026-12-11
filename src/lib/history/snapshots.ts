import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  achievements,
  crashGroups,
  crashIngestKeys,
  games,
  leaderboards,
  locCharacters,
  locEntries,
  locExpressions,
  locFiles,
  locGlossary,
  locProjects,
  media,
  pages,
  pressGames,
  pressKitMedia,
  pressSettings,
  releases,
  subscriptions,
  users,
  type HistoryResource,
} from "@/db/schema";

import { sanitizeSnapshot, type Snapshot } from "./index";

/**
 * Instantanés par LISTE BLANCHE de champs, une fonction par type de ressource. Ce qui n'est pas listé n'entre jamais
 * dans l'historique : mots de passe, jetons, clés d'ingestion, e-mails (staff, joueurs, abonnés), contenu brut des
 * fichiers de traduction. Le journal est en ajout seul : il ne doit contenir aucune donnée qu'on pourrait devoir effacer.
 */
export interface Loaded {
  label: string;
  snapshot: Snapshot;
}
export type Loader = (db: Db, id: string) => Promise<Loaded | null>;

const one = async <T>(p: Promise<T[]>): Promise<T | null> => (await p)[0] ?? null;

const game: Loader = async (db, id) => {
  const g = await one(db.select().from(games).where(eq(games.id, id)).limit(1));
  if (!g) return null;
  // Rang dans la liste de l'admin (1 = premier) : plus parlant que sort_order, et il change à chaque déplacement.
  const order = await db.select({ id: games.id }).from(games).orderBy(asc(games.sortOrder), asc(games.name));
  return {
    label: g.name,
    snapshot: sanitizeSnapshot({
      slug: g.slug,
      name: g.name,
      pitch: g.pitch,
      description: g.description,
      status: g.status,
      genre: g.genre,
      accentColor: g.accentColor,
      externalUrl: g.externalUrl,
      githubRepo: g.githubRepo,
      githubLinkPublic: g.githubLinkPublic,
      coverMediaId: g.coverMediaId,
      placeholder: g.placeholder,
      published: g.published,
      position: order.findIndex((r) => r.id === id) + 1,
    }),
  };
};

/** Lien GitHub d'un jeu (id = id du jeu) : le repo lié et la case « lien public ». */
const githubLink: Loader = async (db, id) => {
  const g = await one(db.select({ name: games.name, githubRepo: games.githubRepo, githubLinkPublic: games.githubLinkPublic }).from(games).where(eq(games.id, id)).limit(1));
  if (!g) return null;
  return { label: g.name, snapshot: sanitizeSnapshot({ githubRepo: g.githubRepo, githubLinkPublic: g.githubLinkPublic }) };
};

const page: Loader = async (db, id) => {
  const p = await one(db.select().from(pages).where(eq(pages.id, id)).limit(1));
  if (!p) return null;
  return { label: p.slug, snapshot: sanitizeSnapshot({ slug: p.slug, title: p.title, body: p.body, published: p.published }) };
};

const mediaLoader: Loader = async (db, id) => {
  const m = await one(db.select().from(media).where(eq(media.id, id)).limit(1));
  if (!m) return null;
  return { label: m.filename, snapshot: sanitizeSnapshot({ filename: m.filename, mime: m.mime, size: m.size, alt: m.alt }) };
};

const release: Loader = async (db, id) => {
  const r = await one(
    db.select({ r: releases, gameName: games.name }).from(releases).innerJoin(games, eq(games.id, releases.gameId)).where(eq(releases.id, id)).limit(1),
  );
  if (!r) return null;
  return {
    label: `${r.gameName} ${r.r.tag}`,
    snapshot: sanitizeSnapshot({
      game: r.gameName,
      tag: r.r.tag,
      name: r.r.name,
      bodyMarkdown: r.r.bodyMarkdown,
      htmlUrl: r.r.htmlUrl,
      publishedAt: r.r.publishedAt,
      prerelease: r.r.prerelease,
    }),
  };
};

/** Compte staff : nom, rôle, langue, login GitHub public et accord d'affichage. Jamais l'e-mail ni le mot de passe. */
const account: Loader = async (db, id) => {
  const u = await one(db.select({ name: users.name, role: users.role, locale: users.locale, githubUsername: users.githubUsername, githubPublic: users.githubPublic }).from(users).where(eq(users.id, id)).limit(1));
  if (!u) return null;
  return { label: u.name, snapshot: sanitizeSnapshot({ name: u.name, role: u.role, locale: u.locale, githubUsername: u.githubUsername, githubPublic: u.githubPublic }) };
};

const press: Loader = async (db) => {
  const s = await one(db.select().from(pressSettings).limit(1));
  const kit = await db.select({ id: pressKitMedia.mediaId }).from(pressKitMedia).orderBy(asc(pressKitMedia.sortOrder));
  const g = await db.select({ id: pressGames.gameId }).from(pressGames).orderBy(asc(pressGames.sortOrder));
  return {
    label: "Espace presse",
    snapshot: sanitizeSnapshot({
      studioText: s?.studioText ?? "",
      contact: s?.contact ?? "",
      kitMediaIds: kit.map((r) => r.id),
      gameIds: g.map((r) => r.id),
    }),
  };
};

const achievement: Loader = async (db, id) => {
  const a = await one(
    db.select({ a: achievements, gameName: games.name }).from(achievements).innerJoin(games, eq(games.id, achievements.gameId)).where(eq(achievements.id, id)).limit(1),
  );
  if (!a) return null;
  return {
    label: `${a.gameName} · ${a.a.name}`,
    snapshot: sanitizeSnapshot({ game: a.gameName, key: a.a.key, name: a.a.name, description: a.a.description, hidden: a.a.hidden }),
  };
};

const leaderboard: Loader = async (db, id) => {
  const l = await one(
    db.select({ l: leaderboards, gameName: games.name }).from(leaderboards).innerJoin(games, eq(games.id, leaderboards.gameId)).where(eq(leaderboards.id, id)).limit(1),
  );
  if (!l) return null;
  return {
    label: `${l.gameName} · ${l.l.name}`,
    snapshot: sanitizeSnapshot({ game: l.gameName, key: l.l.key, name: l.l.name, order: l.l.order, minScore: l.l.minScore, maxScore: l.l.maxScore }),
  };
};

const crashGroup: Loader = async (db, id) => {
  const c = await one(
    db.select({ c: crashGroups, gameName: games.name }).from(crashGroups).innerJoin(games, eq(games.id, crashGroups.gameId)).where(eq(crashGroups.id, id)).limit(1),
  );
  if (!c) return null;
  return {
    label: `${c.gameName} · ${c.c.title}`.slice(0, 200),
    snapshot: sanitizeSnapshot({ game: c.gameName, title: c.c.title, crashType: c.c.crashType, status: c.c.status, count: c.c.count }),
  };
};

/** Clé d'ingestion des crashs (id = id du jeu) : seulement la date de rotation, jamais la clé. */
const crashKey: Loader = async (db, id) => {
  const g = await one(db.select({ name: games.name }).from(games).where(eq(games.id, id)).limit(1));
  if (!g) return null;
  const k = await one(db.select({ rotatedAt: crashIngestKeys.rotatedAt }).from(crashIngestKeys).where(eq(crashIngestKeys.gameId, id)).limit(1));
  return { label: g.name, snapshot: sanitizeSnapshot({ configured: Boolean(k), rotatedAt: k?.rotatedAt ?? null }) };
};

const locProject: Loader = async (db, id) => {
  const p = await one(db.select().from(locProjects).where(eq(locProjects.id, id)).limit(1));
  if (!p) return null;
  return {
    label: p.name,
    snapshot: sanitizeSnapshot({ name: p.name, sourceLang: p.sourceLang, targetLang: p.targetLang, description: p.description, gameId: p.gameId }),
  };
};

/** Fichier de traduction : métadonnées seulement (le contenu brut peut être volumineux). */
const locFile: Loader = async (db, id) => {
  const f = await one(db.select({ name: locFiles.name, format: locFiles.format, targetLang: locFiles.targetLang, projectId: locFiles.projectId }).from(locFiles).where(eq(locFiles.id, id)).limit(1));
  if (!f) return null;
  return { label: f.name, snapshot: sanitizeSnapshot(f) };
};

const locEntry: Loader = async (db, id) => {
  const e = await one(
    db
      .select({ key: locEntries.key, target: locEntries.target, state: locEntries.state, notes: locEntries.notes, fileName: locFiles.name })
      .from(locEntries)
      .innerJoin(locFiles, eq(locFiles.id, locEntries.fileId))
      .where(eq(locEntries.id, id))
      .limit(1),
  );
  if (!e) return null;
  return { label: `${e.fileName} · ${e.key}`.slice(0, 200), snapshot: sanitizeSnapshot({ key: e.key, target: e.target, state: e.state, notes: e.notes }) };
};

/** Mémoire de série : id au format `glossary:<id>`, `character:<id>` ou `expression:<id>`. */
const locMemory: Loader = async (db, ref) => {
  const [kind, id] = ref.split(":", 2);
  if (!id) return null;
  if (kind === "glossary") {
    const g = await one(db.select().from(locGlossary).where(eq(locGlossary.id, id)).limit(1));
    if (!g) return null;
    return {
      label: `Glossaire · ${g.sourceTerm}`,
      snapshot: sanitizeSnapshot({ sourceTerm: g.sourceTerm, translations: g.translations, category: g.category, locked: g.locked, avoid: g.avoid, notes: g.notes }),
    };
  }
  if (kind === "character") {
    const c = await one(db.select().from(locCharacters).where(eq(locCharacters.id, id)).limit(1));
    if (!c) return null;
    return {
      label: `Personnage · ${c.sourceName}`,
      snapshot: sanitizeSnapshot({
        sourceName: c.sourceName,
        names: c.names,
        aliases: c.aliases,
        gender: c.gender,
        pronouns: c.pronouns,
        register: c.register,
        verbalTics: c.verbalTics,
        notes: c.notes,
      }),
    };
  }
  if (kind === "expression") {
    const x = await one(db.select().from(locExpressions).where(eq(locExpressions.id, id)).limit(1));
    if (!x) return null;
    return { label: `Expression · ${x.source}`.slice(0, 200), snapshot: sanitizeSnapshot({ source: x.source, renderings: x.renderings, examples: x.examples }) };
  }
  return null;
};

/** Inscription newsletter / préinscription : jamais l'adresse (donnée d'un tiers, effaçable). */
const subscription: Loader = async (db, id) => {
  const s = await one(
    db
      .select({ gameName: games.name, confirmedAt: subscriptions.confirmedAt, source: subscriptions.source, locale: subscriptions.locale })
      .from(subscriptions)
      .leftJoin(games, eq(games.id, subscriptions.gameId))
      .where(eq(subscriptions.id, id))
      .limit(1),
  );
  if (!s) return null;
  return {
    label: `Inscription ${s.gameName ?? "newsletter"} #${id.slice(0, 8)}`,
    snapshot: sanitizeSnapshot({ game: s.gameName ?? "newsletter", confirmed: Boolean(s.confirmedAt), source: s.source, locale: s.locale }),
  };
};

/** Chargeurs par type. Les types sans chargeur (news, github_audit) sont journalisés avec des instantanés explicites. */
export const LOADERS: Partial<Record<HistoryResource, Loader>> = {
  game,
  github_link: githubLink,
  page,
  media: mediaLoader,
  release,
  account,
  press,
  achievement,
  leaderboard,
  crash_group: crashGroup,
  crash_key: crashKey,
  loc_project: locProject,
  loc_file: locFile,
  loc_entry: locEntry,
  loc_memory: locMemory,
  subscription,
};

export async function loadResource(db: Db, type: HistoryResource, id: string): Promise<Loaded | null> {
  const l = LOADERS[type];
  if (!l) throw new Error(`Pas de chargeur d'historique pour « ${type} ».`);
  return l(db, id);
}

/** Release par identifiant GitHub (webhook, import). */
export async function findReleaseId(db: Db, gameId: string, githubReleaseId: number): Promise<string | null> {
  const r = await one(
    db.select({ id: releases.id }).from(releases).where(and(eq(releases.gameId, gameId), eq(releases.githubReleaseId, githubReleaseId))).limit(1),
  );
  return r?.id ?? null;
}
