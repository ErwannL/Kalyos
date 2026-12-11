import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { GAME_STATUSES, games, pages, releases } from "@/db/schema";
import { getGameById, setGamePublished } from "@/lib/content/games";
import { savePage } from "@/lib/content/pages";
import { revalidateGames, revalidatePages } from "@/lib/content/revalidate";
import { gameSchema, pageSchema } from "@/lib/content/validation";
import { saveGameWithHistory } from "@/lib/history/content";
import { historized } from "@/lib/history/track";
import type { ToolContext, ToolResult } from "@/lib/agents/core/types";
import { adminTool, fold, requireStaff } from "../spec";
import { findGame } from "./common";

/**
 * Outils d'ACTION de l'agent admin. Tous portent `confirm: true` : la boucle du socle ne les exécute jamais, elle
 * enregistre une action en attente et affiche une carte ; `run` n'est appelé qu'après le clic « Valider » de l'humain,
 * avec `ctx.confirmed = true`. Chaque écriture est journalisée au nom de cet humain avec la mention « via agent ».
 *
 * Interdits par construction (aucun outil) : supprimer, modifier les droits d'un compte, toucher à l'historique,
 * publier, exporter des données personnelles.
 */

/** Refus si l'outil est appelé sans validation humaine (défense en profondeur : le socle ne le fait jamais). */
function confirmedStaff(ctx: ToolContext) {
  const staff = requireStaff(ctx);
  if (!ctx.confirmed) throw new Error("confirmation_required");
  return { id: staff.userId, name: staff.name };
}

/** La revalidation du cache Next n'existe que dans une requête : hors requête (tests, scripts) elle est sans objet. */
function revalidate(fn: () => void) {
  try {
    fn();
  } catch {
    // Pas de contexte de requête Next : rien à revalider.
  }
}

const normTag = (t: string) => fold(t).replace(/^v(?=\d)/, "");

async function findRelease(db: Db, release: string, game?: string) {
  let gameId: string | undefined;
  if (game) {
    const r = await findGame(db, game);
    if (!r.game) return { error: `Jeu introuvable ou ambigu : ${game}.`, candidates: r.candidates };
    gameId = r.game.id;
  }
  const rows = await db
    .select({ id: releases.id, tag: releases.tag, name: releases.name, body: releases.bodyMarkdown, publishedAt: releases.publishedAt, prerelease: releases.prerelease, gameId: games.id, gameName: games.name, gameSlug: games.slug })
    .from(releases)
    .innerJoin(games, eq(games.id, releases.gameId))
    .where(gameId ? eq(releases.gameId, gameId) : undefined)
    .orderBy(desc(releases.publishedAt));
  const want = normTag(release);
  const hits = rows.filter((r) => normTag(r.tag) === want || fold(r.name) === fold(release));
  if (hits.length === 1) return { release: hits[0]! };
  if (hits.length > 1) return { error: "Plusieurs jeux ont cette release : précise le jeu.", candidates: hits.map((h) => `${h.gameName} ${h.tag}`) };
  return { error: `Release introuvable : ${release}.`, candidates: rows.slice(0, 8).map((h) => `${h.gameName} ${h.tag}`) };
}

const slugPart = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

async function freeSlug(db: Db, base: string): Promise<string> {
  const root = base.slice(0, 58).replace(/-+$/, "");
  for (let i = 1; i < 50; i++) {
    const s = i === 1 ? root : `${root}-${i}`;
    const [clash] = await db.select({ id: pages.id }).from(pages).where(eq(pages.slug, s)).limit(1);
    if (!clash) return s;
  }
  throw new Error("Aucun slug libre pour ce brouillon.");
}

function newsDraft(r: { gameName: string; tag: string; name: string; body: string; publishedAt: Date }) {
  const title = `${r.gameName} ${r.tag} : les nouveautés`.slice(0, 150);
  const day = r.publishedAt.toISOString().slice(0, 10);
  const notes = r.body.trim() || "_Notes de version à compléter._";
  const body = [
    `> Brouillon préparé par l'agent admin à partir des notes de la release ${r.tag}. À relire avant publication.`,
    "",
    `La version **${r.tag}** de **${r.gameName}** est disponible depuis le ${day}.`,
    "",
    `## Ce qui change`,
    "",
    notes,
  ].join("\n");
  return { title, body: body.slice(0, 100_000) };
}

/** draftNews : « Prépare un brouillon d'actualité sur la release 1.3 ». Crée une page NON publiée, à relire. */
export const draftNews = adminTool({
  name: "draftNews",
  description:
    "Prépare un brouillon d'actualité (page NON publiée) à partir des notes d'une release d'un jeu. Action soumise à la validation de l'admin " +
    "par une carte de confirmation ; le brouillon n'est jamais publié par l'agent.",
  input: z.object({
    release: z.string().trim().min(1).max(60).describe("Tag ou nom de la release, ex. « 1.3 » ou « v1.3 »."),
    game: z.string().trim().min(1).max(80).optional().describe("Jeu concerné, si plusieurs jeux ont ce tag."),
  }),
  access: "staff",
  confirm: true,
  async summarize(input, ctx) {
    const f = await findRelease(ctx.db, input.release, input.game);
    if (!f.release) return { title: "Brouillon d'actualité impossible", lines: [f.error ?? "Release introuvable.", ...(f.candidates?.length ? [`Connues : ${f.candidates.join(", ")}`] : [])] };
    const d = newsDraft(f.release);
    return {
      title: "Créer un brouillon d'actualité",
      lines: [`Jeu : ${f.release.gameName}`, `Release : ${f.release.tag}`, `Titre : ${d.title}`, "La page sera créée NON publiée : à relire puis publier depuis Pages."],
    };
  },
  async run(input, ctx): Promise<ToolResult> {
    const actor = confirmedStaff(ctx);
    const f = await findRelease(ctx.db, input.release, input.game);
    if (!f.release) return { data: { ok: false, error: f.error, candidates: f.candidates } };
    const d = newsDraft(f.release);
    const slug = await freeSlug(ctx.db, `actu-${slugPart(f.release.gameSlug)}-${slugPart(normTag(f.release.tag))}`);
    const input2 = pageSchema.parse({ slug, title: d.title, body: d.body, published: false });
    const { page } = await historized(ctx.db, { actor, via: "agent", type: "page", id: (r: Awaited<ReturnType<typeof savePage>>) => r.page.id }, (tx) => savePage(tx, input2));
    return {
      data: { ok: true, message: ctx.lang === "en" ? `Draft created (not published): /${page.slug}.` : `Brouillon créé (non publié) : /${page.slug}.`, created: "page", slug: page.slug, title: page.title, published: false, editUrl: `/admin/pages/${page.id}` },
      sources: [{ kind: "page", title: `Brouillon : ${page.title}`, url: `/admin/pages/${page.id}`, ref: page.slug }],
    };
  },
});

async function findPage(db: Db, query: string) {
  const all = await db.select({ id: pages.id, slug: pages.slug, title: pages.title, published: pages.published }).from(pages);
  const q = fold(query);
  const hits = all.filter((p) => fold(p.slug) === q || fold(p.title) === q);
  if (hits.length === 1) return { page: hits[0]! };
  const partial = all.filter((p) => fold(p.title).includes(q) || fold(p.slug).includes(q));
  if (partial.length === 1) return { page: partial[0]! };
  return { error: `Page introuvable ou ambiguë : ${query}.`, candidates: (partial.length ? partial : all).map((p) => p.slug).slice(0, 10) };
}

/** unpublishContent : retire un jeu ou une page du site public (réversible : republier depuis l'admin). */
export const unpublishContent = adminTool({
  name: "unpublishContent",
  description: "Dépublie un jeu ou une page (le contenu n'est pas supprimé et peut être republié depuis l'admin). Action soumise à la validation de l'admin.",
  input: z.object({
    kind: z.enum(["game", "page"]),
    name: z.string().trim().min(1).max(100).describe("Nom ou slug du jeu, ou slug / titre de la page."),
  }),
  access: "staff",
  confirm: true,
  async summarize(input, ctx) {
    if (input.kind === "game") {
      const r = await findGame(ctx.db, input.name);
      if (!r.game) return { title: "Dépublication impossible", lines: [`Jeu introuvable ou ambigu : ${input.name}.`] };
      return { title: `Dépublier le jeu ${r.game.name}`, lines: [r.game.published ? "Le jeu ne sera plus visible sur le site public." : "Ce jeu n'est déjà pas publié : rien ne changera.", "Réversible depuis Jeux."] };
    }
    const p = await findPage(ctx.db, input.name);
    if (!p.page) return { title: "Dépublication impossible", lines: [p.error!] };
    return { title: `Dépublier la page /${p.page.slug}`, lines: [p.page.published ? "La page ne sera plus visible sur le site public." : "Cette page n'est déjà pas publiée : rien ne changera.", "Réversible depuis Pages."] };
  },
  async run(input, ctx): Promise<ToolResult> {
    const actor = confirmedStaff(ctx);
    if (input.kind === "game") {
      const r = await findGame(ctx.db, input.name);
      if (!r.game) return { data: { ok: false, error: "game_not_found", candidates: r.candidates } };
      const id = r.game.id;
      await historized(ctx.db, { actor, via: "agent", type: "game", id, action: "unpublish" }, (tx) => setGamePublished(tx, id, false));
      revalidate(revalidateGames);
      return { data: { ok: true, message: ctx.lang === "en" ? `${r.game.name} is no longer published.` : `${r.game.name} n'est plus publié.`, unpublished: r.game.name }, sources: [{ kind: "game", title: r.game.name, url: `/admin/jeux/${id}` }] };
    }
    const p = await findPage(ctx.db, input.name);
    if (!p.page) return { data: { ok: false, error: "page_not_found", candidates: p.candidates } };
    const id = p.page.id;
    await historized(ctx.db, { actor, via: "agent", type: "page", id, action: "unpublish" }, async (tx) => {
      const [cur] = await tx.select().from(pages).where(and(eq(pages.id, id))).limit(1);
      return savePage(tx, pageSchema.parse({ id, slug: cur!.slug, title: cur!.title, body: cur!.body, published: false }));
    });
    revalidate(() => revalidatePages(p.page!.slug));
    return { data: { ok: true, message: ctx.lang === "en" ? `/${p.page.slug} is no longer published.` : `/${p.page.slug} n'est plus publiée.`, unpublished: `/${p.page.slug}` }, sources: [{ kind: "page", title: p.page.title, url: `/admin/pages/${id}` }] };
  },
});

const SHEET_FIELDS = ["pitch", "description", "genre", "status"] as const;

/** updateGameSheet : modification de la fiche d'un jeu (accroche, description, genre, statut), jamais sa publication. */
export const updateGameSheet = adminTool({
  name: "updateGameSheet",
  description:
    "Modifie la fiche d'un jeu : accroche (pitch), description (Markdown), genre ou statut (en-cours, en-projet). Ne publie ni ne dépublie rien. " +
    "Action soumise à la validation de l'admin, qui voit l'avant et l'après.",
  input: z.object({
    game: z.string().trim().min(1).max(80),
    pitch: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(20_000).optional(),
    genre: z.string().trim().min(1).max(60).optional(),
    status: z.enum(GAME_STATUSES).optional(),
  }),
  access: "staff",
  confirm: true,
  async summarize(input, ctx) {
    const r = await findGame(ctx.db, input.game);
    if (!r.game) return { title: "Modification impossible", lines: [`Jeu introuvable ou ambigu : ${input.game}.`] };
    const g = (await getGameById(ctx.db, r.game.id))!;
    const lines = SHEET_FIELDS.filter((f) => input[f] !== undefined && input[f] !== g[f]).map((f) => `${f} : « ${String(g[f]).slice(0, 80)} » → « ${String(input[f]).slice(0, 80)} »`);
    return { title: `Modifier la fiche de ${g.name}`, lines: lines.length ? lines : ["Aucun changement par rapport à la fiche actuelle."] };
  },
  async run(input, ctx): Promise<ToolResult> {
    const actor = confirmedStaff(ctx);
    const r = await findGame(ctx.db, input.game);
    if (!r.game) return { data: { ok: false, error: "game_not_found", candidates: r.candidates } };
    const g = (await getGameById(ctx.db, r.game.id))!;
    const next = gameSchema.parse({
      id: g.id,
      slug: g.slug,
      name: g.name,
      pitch: input.pitch ?? g.pitch,
      description: input.description ?? g.description,
      status: input.status ?? g.status,
      genre: input.genre ?? g.genre,
      accentColor: g.accentColor,
      externalUrl: g.externalUrl ?? "",
      githubRepo: g.githubRepo ?? "",
      coverMediaId: g.coverMediaId ?? "",
      placeholder: g.placeholder,
      published: g.published,
    });
    await saveGameWithHistory(ctx.db, actor, next, "agent");
    revalidate(revalidateGames);
    return { data: { ok: true, message: ctx.lang === "en" ? `${g.name} sheet updated.` : `Fiche de ${g.name} mise à jour.`, updated: g.name, fields: SHEET_FIELDS.filter((f) => input[f] !== undefined) }, sources: [{ kind: "game", title: g.name, url: `/admin/jeux/${g.id}` }] };
  },
});
