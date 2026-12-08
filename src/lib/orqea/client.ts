import "server-only";
import { z } from "zod";
import type { BugCreated, BugInput, BugTracker } from "./types";

export class OrqeaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrqeaError";
  }
}

export interface OrqeaConfig {
  apiUrl: string;
  token: string;
  listId: string;
  path?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function orqeaConfigFromEnv(env: NodeJS.ProcessEnv = process.env): OrqeaConfig | null {
  const apiUrl = env.ORQEA_API_URL?.trim();
  const token = env.ORQEA_API_TOKEN?.trim();
  const listId = env.ORQEA_BUG_LIST_ID?.trim();
  if (!apiUrl || !token || !listId) return null;
  try {
    const u = new URL(apiUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return { apiUrl, token, listId, path: env.ORQEA_CREATE_CARD_PATH?.trim() || "/api/cards" };
}

export const bugTitle = (i: BugInput) => `[Bug][${i.gameName}] ${i.title}`;

export function bugDescription(i: BugInput): string {
  const lines = [i.description, "", `**Auteur Discord :** ${i.author}`, `**Jeu :** ${i.gameName}`];
  if (i.version) lines.push(`**Version :** ${i.version}`);
  return lines.join("\n");
}

const responseSchema = z
  .object({ id: z.union([z.string(), z.number()]).optional(), url: z.string().optional(), html_url: z.string().optional() })
  .passthrough();

/** Implémentation Orqea : POST {ORQEA_API_URL}{path} avec `{list_id, title, description}`, jeton Bearer. */
export class OrqeaTracker implements BugTracker {
  constructor(private readonly cfg: OrqeaConfig) {}

  async createBug(input: BugInput): Promise<BugCreated> {
    const { cfg } = this;
    const f = cfg.fetchImpl ?? fetch;
    const path = cfg.path ?? "/api/cards";
    const url = cfg.apiUrl.replace(/\/+$/, "") + (path.startsWith("/") ? path : `/${path}`);
    let res: Response;
    try {
      res = await f(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
        body: JSON.stringify({ list_id: cfg.listId, title: bugTitle(input), description: bugDescription(input) }),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 8000),
        redirect: "error",
      });
    } catch (e) {
      // Aucun détail de la requête (le jeton est dans les en-têtes) : seulement le type d'erreur.
      throw new OrqeaError(`Orqea injoignable (${e instanceof Error ? e.name : "erreur"}).`);
    }
    if (!res.ok) throw new OrqeaError(`Orqea a répondu ${res.status}.`);
    let json: unknown = {};
    try {
      json = await res.json();
    } catch {
      /* corps vide ou non JSON : la carte est créée, on n'a juste pas d'identifiant */
    }
    const parsed = responseSchema.safeParse(json);
    const data = parsed.success ? parsed.data : {};
    const nested = (json as { card?: { id?: unknown } } | null)?.card?.id;
    const id = data.id ?? (typeof nested === "string" || typeof nested === "number" ? nested : undefined);
    const link = data.url ?? data.html_url;
    return {
      backend: "orqea",
      id: id !== undefined ? String(id) : "(sans identifiant)",
      url: link && /^https?:\/\//.test(link) ? link : undefined,
    };
  }
}
