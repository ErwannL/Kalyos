import type { Db } from "@/db/client";
import type { GithubAudit, GithubAuditVerdict } from "@/db/schema";
import { githubApiBase } from "@/lib/github/api-base";
import { isValidRepo } from "@/lib/github/repo";
import { notifyOrqeaDisabled } from "./notify";
import { parseReasons, type AuditReason } from "./schemas";
import { SECRET_TYPE_LABELS, scanFilename, scanPatch, type SecretFinding } from "./secret-patterns";
import { recordAutoAuditWithHistory, WEBHOOK_CTX, type HistoryCtx } from "@/lib/history/github";
import { AuditInputError, latestAudit } from "./store";

export type AutoAuditOptions = {
  headSha: string;
  fetch?: typeof fetch;
  token?: string | null;
  apiUrl?: string;
  now?: Date;
  timeoutMs?: number;
  /** Notification Orqea (injectable) ; par défaut : variables d'environnement, best-effort. */
  notify?: (repo: string, reasons: AuditReason[]) => Promise<unknown>;
  /** Auteur de l'entrée d'historique ; par défaut le webhook GitHub. */
  history?: HistoryCtx;
};

export type AutoAuditSummary = {
  recorded: boolean;
  verdict: GithubAuditVerdict | null;
  reasons: AuditReason[];
  disabledGames: number;
  audit: GithubAudit | null;
};

export const MAX_COMMITS_SCANNED = 30;
export const MAX_COMPARE_FILES = 300;
const MAX_RESPONSE_CHARS = 8_000_000;
const MAX_PATCH_CHARS = 400_000;
const MAX_TOTAL_PATCH_CHARS = 6_000_000;
const MAX_FINDINGS_LISTED = 50;
const HEX40 = /^[0-9a-f]{40}$/i;
const SAFE_REF = /^[A-Za-z0-9._/-]{1,200}$/;

type Call = { kind: "ok"; json: unknown } | { kind: "notfound" } | { kind: "error" };

class Unavailable extends Error {}

type Ctx = { f: typeof fetch; base: string; headers: Record<string, string>; timeoutMs: number };

async function call(ctx: Ctx, path: string): Promise<Call> {
  let res: Response;
  try {
    res = await ctx.f(`${ctx.base}${path}`, { headers: ctx.headers, cache: "no-store", signal: AbortSignal.timeout(ctx.timeoutMs) });
  } catch {
    return { kind: "error" };
  }
  const limited = res.headers.get("x-ratelimit-remaining") === "0" || res.headers.get("retry-after") !== null;
  if (res.status === 429 || (res.status === 403 && limited)) return { kind: "error" };
  if (res.status === 404 || res.status === 403 || res.status === 401) return { kind: "notfound" };
  if (!res.ok) return { kind: "error" };
  try {
    const text = await res.text();
    if (text.length > MAX_RESPONSE_CHARS) return { kind: "error" };
    return { kind: "ok", json: JSON.parse(text) };
  } catch {
    return { kind: "error" };
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

const refPath = (ref: string) => ref.split("/").map(encodeURIComponent).join("/");

type FileInfo = { filename: string; status: string; patch: string | null };
function parseFiles(v: unknown): FileInfo[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const o = obj(x);
    const filename = str(o.filename);
    return filename ? [{ filename, status: str(o.status) ?? "modified", patch: str(o.patch) }] : [];
  });
}

type ScanResult = { findings: SecretFinding[]; notes: string[] };

function scanFiles(files: FileInfo[], commit: string | null, budget: { chars: number }, notes: Set<string>): SecretFinding[] {
  const out: SecretFinding[] = [];
  for (const f of files) {
    if (f.status === "added" || f.status === "renamed" || f.status === "copied") out.push(...scanFilename(f.filename, { commit }));
    if (f.patch) {
      const patch = f.patch.slice(0, MAX_PATCH_CHARS);
      if (patch.length < f.patch.length) notes.add("Certains diffs très volumineux n'ont été analysés que partiellement.");
      if (budget.chars < patch.length) {
        notes.add("Volume de diff trop important : analyse interrompue pour les derniers fichiers.");
        continue;
      }
      budget.chars -= patch.length;
      out.push(...scanPatch(patch, { file: f.filename, commit }));
    } else if (f.status !== "removed" && f.status !== "renamed") {
      notes.add("Certains fichiers n'ont pas de diff exploitable (binaires ou trop volumineux) : ils n'ont pas été analysés.");
    }
  }
  return out;
}

async function scanCompare(ctx: Ctx, repo: string, base: string, head: string): Promise<ScanResult | "missing"> {
  const r = await call(ctx, `/repos/${repo}/compare/${refPath(base)}...${refPath(head)}`);
  if (r.kind === "notfound") return "missing";
  if (r.kind === "error") throw new Unavailable();
  const j = obj(r.json);
  const files = parseFiles(j.files);
  const notes = new Set<string>();
  if (files.length >= MAX_COMPARE_FILES) notes.add(`Comparaison tronquée : GitHub ne renvoie que ${MAX_COMPARE_FILES} fichiers, les suivants n'ont pas été analysés.`);
  return { findings: scanFiles(files, null, { chars: MAX_TOTAL_PATCH_CHARS }, notes), notes: [...notes] };
}

async function scanRecentCommits(ctx: Ctx, repo: string, head: string): Promise<ScanResult> {
  const list = await call(ctx, `/repos/${repo}/commits?sha=${encodeURIComponent(head)}&per_page=${MAX_COMMITS_SCANNED}`);
  if (list.kind !== "ok") throw new Unavailable();
  const shas = (Array.isArray(list.json) ? list.json : []).flatMap((c) => {
    const s = str(obj(c).sha);
    return s && HEX40.test(s) ? [s] : [];
  });
  const notes = new Set<string>();
  const findings: SecretFinding[] = [];
  const budget = { chars: MAX_TOTAL_PATCH_CHARS };
  for (const sha of shas.slice(0, MAX_COMMITS_SCANNED)) {
    const c = await call(ctx, `/repos/${repo}/commits/${sha}`);
    if (c.kind !== "ok") throw new Unavailable();
    const files = parseFiles(obj(c.json).files);
    if (files.length >= MAX_COMPARE_FILES) notes.add(`Un commit touche au moins ${MAX_COMPARE_FILES} fichiers : la liste renvoyée par GitHub est tronquée.`);
    findings.push(...scanFiles(files, sha, budget, notes));
  }
  return { findings, notes: [...notes] };
}

/** SHA du commit pour une référence (branche, tag ou SHA). */
async function resolveSha(ctx: Ctx, repo: string, ref: string): Promise<string> {
  if (HEX40.test(ref)) return ref.toLowerCase();
  if (!SAFE_REF.test(ref) || ref.includes("..")) throw new Unavailable();
  const r = await call(ctx, `/repos/${repo}/commits/${refPath(ref)}`);
  const sha = r.kind === "ok" ? str(obj(r.json).sha) : null;
  if (!sha || !HEX40.test(sha)) throw new Unavailable();
  return sha.toLowerCase();
}

function makeCtx(opts: Pick<AutoAuditOptions, "fetch" | "token" | "apiUrl" | "timeoutMs">): Ctx {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "kalyos-site",
  };
  const token = opts.token === undefined ? process.env.GITHUB_TOKEN : opts.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  return { f: opts.fetch ?? fetch, base: (opts.apiUrl ?? githubApiBase()).replace(/\/+$/, ""), headers, timeoutMs: opts.timeoutMs ?? 10_000 };
}

/** HEAD de la branche par défaut (pour le bouton « Relancer l'audit automatique »). Lève Unavailable-like Error si impossible. */
export async function fetchDefaultBranchHead(
  repo: string,
  opts: Pick<AutoAuditOptions, "fetch" | "token" | "apiUrl" | "timeoutMs"> = {},
): Promise<string> {
  if (!isValidRepo(repo)) throw new AuditInputError("Repo GitHub invalide : format owner/nom attendu.");
  const ctx = makeCtx(opts);
  const r = await call(ctx, `/repos/${repo}`);
  const branch = r.kind === "ok" ? str(obj(r.json).default_branch) : null;
  if (!branch) throw new Error("Branche par défaut introuvable.");
  return resolveSha(ctx, repo, branch);
}

const IMPOSSIBLE = "Audit automatique impossible : GitHub est injoignable, a répondu en erreur ou la limite de l'API est atteinte. Refus par défaut.";

function summarizeFindings(findings: SecretFinding[]): string {
  const types = [...new Set(findings.map((f) => SECRET_TYPE_LABELS[f.type]))];
  return `${findings.length} secret(s) ou fichier(s) sensible(s) détecté(s) dans les ajouts (${types.join(", ")}). Valeurs non reproduites.`.slice(0, 500);
}

function findingLine(f: SecretFinding): string {
  const parts = [SECRET_TYPE_LABELS[f.type]];
  if (f.file) parts.push(`fichier \`${f.file}\``);
  if (f.line != null) parts.push(`ligne ${f.line}`);
  if (f.commit) parts.push(`commit \`${f.commit}\``);
  parts.push(`empreinte \`${f.fingerprint}\``);
  return `- ${parts.join(", ")}`;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Audit automatique d'un repo à la publication d'une release. Ne peut que maintenir ou retirer l'autorisation du lien,
 * jamais la rétablir. Voir le cahier : refus par défaut dès qu'un contrôle est impossible.
 */
export async function runAutoAudit(db: Db, repo: string, opts: AutoAuditOptions): Promise<AutoAuditSummary> {
  if (!isValidRepo(repo)) throw new AuditInputError("Repo GitHub invalide : format owner/nom attendu.");
  const now = opts.now ?? new Date();
  const ctx = makeCtx(opts);
  const previous = await latestAudit(db, repo);
  const reasons: AuditReason[] = [];
  const reportLines: string[] = [];
  let headSha: string | null = HEX40.test(opts.headSha) ? opts.headSha.toLowerCase() : null;
  let scanned = "";
  let blocked = false;

  const repoInfo = await call(ctx, `/repos/${repo}`);
  if (repoInfo.kind === "notfound") {
    reasons.push({ code: "prive_ou_inaccessible", detail: "Repo introuvable, privé ou inaccessible sans jeton." });
    blocked = true;
  } else if (repoInfo.kind === "error") {
    reasons.push({ code: "prive_ou_inaccessible", detail: IMPOSSIBLE });
    blocked = true;
  } else {
    const info = obj(repoInfo.json);
    if (info.private === true) {
      reasons.push({ code: "prive_ou_inaccessible", detail: "Le repo est privé." });
      blocked = true;
    }
    if (info.license == null) reasons.push({ code: "licence_absente", detail: "Aucune licence détectée par GitHub sur ce repo." });
  }

  const findings: SecretFinding[] = [];
  const notes: string[] = [];
  if (!blocked) {
    try {
      headSha = await resolveSha(ctx, repo, opts.headSha);
      const base = previous?.commitSha && HEX40.test(previous.commitSha) ? previous.commitSha : null;
      let result: ScanResult | "missing" = "missing";
      if (base) {
        result = await scanCompare(ctx, repo, base, headSha);
        if (result === "missing") notes.push("Le commit de base du dernier audit est introuvable (historique réécrit ?) : analyse des 30 derniers commits à la place.");
        else scanned = `depuis ${base.slice(0, 7)}`;
      }
      if (result === "missing") {
        result = await scanRecentCommits(ctx, repo, headSha);
        scanned = `sur les ${MAX_COMMITS_SCANNED} derniers commits jusqu'à ${headSha.slice(0, 7)}`;
      }
      findings.push(...result.findings);
      notes.push(...result.notes);
    } catch (e) {
      if (!(e instanceof Unavailable)) throw e;
      reasons.push({ code: "prive_ou_inaccessible", detail: IMPOSSIBLE });
      blocked = true;
    }
  }
  if (findings.length > 0) reasons.push({ code: "secret", detail: summarizeFindings(findings) });

  const risk = reasons.length > 0;
  let verdict: GithubAuditVerdict | null = null;
  let finalReasons: AuditReason[] = [];

  if (risk) {
    verdict = "refuse";
    finalReasons = reasons;
    reportLines.push(
      "# Audit automatique de release : refusé",
      "",
      `Repo : \`${repo}\``,
      headSha ? `Commit audité : \`${headSha}\`` : "Commit audité : inconnu",
      scanned ? `Périmètre des contrôles de secrets : ${scanned}.` : "",
      "",
      "## Motifs",
      ...reasons.map((r) => `- **${r.code}** : ${r.detail}`),
    );
    if (findings.length > 0) {
      reportLines.push("", "## Détail des détections (valeurs non reproduites)", ...findings.slice(0, MAX_FINDINGS_LISTED).map(findingLine));
      if (findings.length > MAX_FINDINGS_LISTED) reportLines.push(`- … et ${findings.length - MAX_FINDINGS_LISTED} autre(s).`);
    }
  } else if (previous?.verdict === "accepte") {
    verdict = "accepte";
    reportLines.push(
      "# Audit automatique de release : accepté",
      "",
      `Repo : \`${repo}\``,
      `Commit audité : \`${headSha}\``,
      "",
      `Contrôles automatiques OK ${scanned} ; contrôles manuels repris de l'audit du ${day(previous.createdAt)}.`,
    );
  } else if (previous?.verdict === "refuse") {
    verdict = "refuse";
    const prev = parseReasons(previous.reasons);
    finalReasons = prev.length > 0 ? prev : [{ code: "faille", detail: "Refus précédent reconduit." }];
    reportLines.push(
      "# Audit automatique de release : refus reconduit",
      "",
      `Repo : \`${repo}\``,
      `Commit audité : \`${headSha}\``,
      "",
      `Aucun nouveau risque détecté ${scanned}, mais le dernier audit (${day(previous.createdAt)}) était un refus : l'audit automatique ne réactive jamais un lien. Motifs repris :`,
      ...finalReasons.map((r) => `- **${r.code}** : ${r.detail}`),
    );
  }

  if (!verdict) return { recorded: false, verdict: null, reasons: [], disabledGames: 0, audit: null };

  if (notes.length > 0) reportLines.push("", "## Limites de l'analyse", ...notes.map((n) => `- ${n}`));
  const report = reportLines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");

  // Audit, désactivation des liens et entrées d'historique : une seule transaction (par défaut : auteur « GitHub (webhook) »).
  const { audit, disabledGames } = await recordAutoAuditWithHistory(
    db,
    opts.history ?? WEBHOOK_CTX,
    { repo, verdict, reasons: finalReasons, report, commitSha: headSha, trigger: "release", createdBy: null },
    now,
  );
  if (verdict === "refuse") {
    if (risk) {
      try {
        await (opts.notify ?? ((r, rs) => notifyOrqeaDisabled(r, rs)))(repo, finalReasons);
      } catch {
        /* la notification est facultative */
      }
    }
  }
  return { recorded: true, verdict, reasons: finalReasons, disabledGames, audit };
}
