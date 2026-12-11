import type { AuditReason } from "./schemas";

export type OrqeaAuditConfig = { apiUrl: string; token: string; listId: string; path: string };

/** Configuration de la notification d'audit ; null si une des 3 variables manque (notification désactivée). */
export function orqeaAuditConfigFromEnv(env: Record<string, string | undefined> = process.env): OrqeaAuditConfig | null {
  const apiUrl = env.ORQEA_API_URL?.trim();
  const token = env.ORQEA_API_TOKEN?.trim();
  const listId = env.ORQEA_AUDIT_LIST_ID?.trim();
  if (!apiUrl || !token || !listId) return null;
  try {
    const u = new URL(apiUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return { apiUrl, token, listId, path: env.ORQEA_CREATE_CARD_PATH?.trim() || "/api/cards" };
}

export const auditCardTitle = (repo: string) => `[ch2] Lien GitHub désactivé : ${repo}`;

export function auditCardDescription(repo: string, reasons: AuditReason[], reportUrl?: string): string {
  const lines = [`Le lien public du repo **${repo}** a été désactivé par l'audit automatique de release.`, "", "**Motifs :**"];
  for (const r of reasons) lines.push(`- ${r.code} : ${r.detail}`);
  if (reportUrl) lines.push("", `Rapport : ${reportUrl}`);
  return lines.join("\n");
}

/**
 * Crée une carte Orqea « lien désactivé ». Ne lève jamais : renvoie false en cas d'échec. Le jeton n'est jamais journalisé.
 */
export async function notifyOrqeaDisabled(
  repo: string,
  reasons: AuditReason[],
  opts: { config?: OrqeaAuditConfig | null; fetch?: typeof fetch; reportUrl?: string } = {},
): Promise<boolean> {
  const cfg = opts.config === undefined ? orqeaAuditConfigFromEnv() : opts.config;
  if (!cfg) return false;
  const f = opts.fetch ?? fetch;
  const url = cfg.apiUrl.replace(/\/+$/, "") + (cfg.path.startsWith("/") ? cfg.path : `/${cfg.path}`);
  try {
    const res = await f(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
      body: JSON.stringify({ list_id: cfg.listId, title: auditCardTitle(repo), description: auditCardDescription(repo, reasons, opts.reportUrl) }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!res.ok) console.warn(`[github-audit] Orqea a répondu ${res.status}.`);
    return res.ok;
  } catch (e) {
    console.warn(`[github-audit] notification Orqea impossible (${e instanceof Error ? e.name : "erreur"}).`);
    return false;
  }
}
