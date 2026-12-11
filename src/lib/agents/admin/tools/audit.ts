import { inArray } from "drizzle-orm";
import { z } from "zod";
import { media } from "@/db/schema";
import { HISTORY_ACTIONS, HISTORY_RESOURCES, listHistory, type HistoryFilters, type HistoryItem } from "@/lib/history";
import type { Source } from "@/lib/agents/core/protocol";
import { periodInput, resolvePeriod } from "../period";
import { adminTool, fold, requireStaff, short } from "../spec";

/** Au-delà, la recherche par libellé ou par champ ne parcourt pas plus loin (l'historique est petit ; à revoir s'il grossit). */
const SCAN = 1000;

function historyUrl(e: HistoryItem): string {
  const qs = new URLSearchParams({ ressource: e.resourceType, q: e.resourceLabel.slice(0, 100) });
  return `/admin/historique?${qs.toString()}`;
}

/**
 * getAuditLog : « Quel admin a changé la bannière d'Ascendrya, et quand ? », « Qu'a modifié Akan cette semaine ? ».
 * Lit l'historique en ajout seul ; chaque entrée renvoyée est une source citable (auteur, date, avant, après).
 */
export const getAuditLog = adminTool({
  name: "getAuditLog",
  description:
    "Historique des modifications faites dans l'admin Kalyos (journal en ajout seul) : qui a modifié quoi, quand, valeur avant et après. " +
    "Filtre par ressource (nom d'un jeu, d'une page, d'un fichier…), type de ressource, auteur (nom d'un membre du staff, ou « système » " +
    "pour le webhook GitHub), action, champ modifié et période. L'image de couverture (bannière) d'un jeu est le champ coverMediaId du type game. " +
    "Les entrées sont triées de la plus récente à la plus ancienne. Cite toujours l'auteur, la date, l'avant et l'après de l'entrée.",
  input: z.object({
    resource: z.string().trim().min(1).max(100).optional().describe("Nom ou libellé de la ressource, ex. « Ascendrya », « faq », « banniere »."),
    resourceType: z.enum(HISTORY_RESOURCES).optional().describe("Type : game (jeu), page, media (fichier/asset), release, account (compte staff), github_link…"),
    author: z.string().trim().min(1).max(80).optional().describe("Nom (ou début du nom) d'un membre du staff, ou « système »."),
    action: z.enum(HISTORY_ACTIONS).optional(),
    field: z.string().trim().min(1).max(60).optional().describe("Champ modifié, ex. coverMediaId, pitch, published, alt, status."),
    viaAgent: z.boolean().optional().describe("true : seulement les actions validées depuis l'agent admin."),
    ...periodInput,
    limit: z.number().int().min(1).max(25).default(10),
  }),
  access: "staff",
  async run(input, ctx) {
    requireStaff(ctx);
    const period = resolvePeriod(input, ctx.now, "all");
    const filters: HistoryFilters = {
      resourceType: input.resourceType,
      action: input.action,
      via: input.viaAgent ? "agent" : undefined,
      from: period.from ?? undefined,
      to: period.to ?? undefined,
    };
    const author = input.author ? fold(input.author) : null;
    if (author && /^(systeme|system|github|webhook)$/.test(author)) filters.actorId = "system";
    else if (input.author) filters.actorName = input.author;

    const needsScan = Boolean(input.resource || input.field);
    const { items, total } = await listHistory(ctx.db, filters, 1, needsScan ? SCAN : input.limit);
    let matches = items;
    if (input.resource) {
      const q = fold(input.resource);
      matches = matches.filter((e) => fold(e.resourceLabel).includes(q) || e.resourceId === input.resource);
    }
    if (input.field) {
      const f = input.field.toLowerCase();
      matches = matches.filter((e) => Object.keys({ ...e.before, ...e.after }).some((k) => k.toLowerCase() === f));
    }
    const count = needsScan ? matches.length : total;
    const shown = matches.slice(0, input.limit);

    // Les identifiants de média (couverture d'un jeu) sont traduits en nom de fichier, plus parlant.
    const mediaIds = new Set<string>();
    for (const e of shown) for (const snap of [e.before, e.after]) for (const [k, v] of Object.entries(snap ?? {})) if (/MediaId$/.test(k) && typeof v === "string") mediaIds.add(v);
    const names = mediaIds.size
      ? new Map((await ctx.db.select({ id: media.id, filename: media.filename }).from(media).where(inArray(media.id, [...mediaIds]))).map((m) => [m.id, m.filename]))
      : new Map<string, string>();
    const readable = (snap: Record<string, unknown> | null) =>
      snap ? Object.fromEntries(Object.entries(snap).map(([k, v]) => [k, /MediaId$/.test(k) && typeof v === "string" ? `${names.get(v) ?? "média supprimé"} (${v.slice(0, 8)})` : v])) : null;

    const entries = shown.map((e) => ({
      entryId: e.id,
      date: e.createdAt.toISOString(),
      author: e.actorName,
      via: e.via,
      action: e.action,
      resourceType: e.resourceType,
      resource: e.resourceLabel,
      before: short(readable(e.before)),
      after: short(readable(e.after)),
    }));
    const sources: Source[] = shown.map((e) => ({
      kind: "audit",
      title: `Historique : ${e.resourceLabel} (${e.action}, ${e.actorName})`,
      url: historyUrl(e),
      ref: e.id,
      updatedAt: e.createdAt.toISOString(),
    }));
    return {
      data: {
        period: period.label,
        matching: count,
        shown: entries.length,
        truncatedSearch: needsScan && items.length >= SCAN,
        entries,
        note: count === 0 ? "Aucune entrée ne correspond : dis-le, sans rien supposer." : undefined,
      },
      sources,
    };
  },
});
