/**
 * Détection de secrets dans les lignes AJOUTÉES d'un diff et dans les noms de fichiers ajoutés.
 * Règle absolue : on ne renvoie JAMAIS la valeur trouvée, seulement son type, son emplacement et une empreinte masquée
 * (4 premiers caractères + « … » + longueur).
 */

export const SECRET_TYPES = [
  "aws",
  "github",
  "cle_privee",
  "slack",
  "stripe",
  "google",
  "anthropic",
  "openai",
  "discord",
  "affectation",
  "fichier_sensible",
] as const;
export type SecretType = (typeof SECRET_TYPES)[number];

export const SECRET_TYPE_LABELS: Record<SecretType, string> = {
  aws: "clé d'accès AWS",
  github: "jeton GitHub",
  cle_privee: "clé privée",
  slack: "jeton Slack",
  stripe: "clé Stripe",
  google: "clé d'API Google",
  anthropic: "clé d'API Anthropic",
  openai: "clé d'API OpenAI",
  discord: "jeton Discord",
  affectation: "affectation de mot de passe, jeton ou clé",
  fichier_sensible: "fichier sensible ajouté",
};

export type SecretFinding = {
  type: SecretType;
  file: string | null;
  line: number | null;
  /** SHA court (7) du commit, si connu. */
  commit: string | null;
  /** 4 premiers caractères + « … » + longueur. Jamais la valeur. */
  fingerprint: string;
};

export type ScanContext = { file?: string | null; commit?: string | null; startLine?: number | null };

export const fingerprint = (value: string) => `${value.slice(0, 4)}…${value.length}`;

const shortSha = (c: string | null | undefined) => (c ? c.slice(0, 7) : null);

const SPECIFIC: { type: SecretType; re: RegExp }[] = [
  { type: "cle_privee", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g },
  { type: "aws", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { type: "github", re: /\bgh[pousr]_[A-Za-z0-9]{36}\b/g },
  { type: "github", re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { type: "slack", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { type: "stripe", re: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/g },
  { type: "google", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { type: "anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { type: "openai", re: /\bsk-proj-[A-Za-z0-9_-]{20,}/g },
  { type: "openai", re: /\bsk-[A-Za-z0-9]{32,}\b/g },
  { type: "discord", re: /\b[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,38}\b/g },
];

const ASSIGNMENT_RE =
  /([A-Za-z0-9_.-]*(?:password|passwd|secret|api[_-]?key|apikey|token|auth)[A-Za-z0-9_.-]*)["']?\s*(?:=|:|=>)\s*(["'`])([^"'`\s]{12,})\2/gi;

const EXCLUDED = [/example/i, /sample/i, /dummy/i, /changeme/i, /placeholder/i, /xxx/i, /\$\{/, /process\.env/i, /^<.*>$/, /\{\{/, /^\$[A-Z_]+$/];
const isExcluded = (v: string) => EXCLUDED.some((r) => r.test(v));

/** Entropie de Shannon (bits par caractère). */
export function entropy(s: string): number {
  if (!s) return 0;
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

export const MIN_ENTROPY = 3;

type Hit = { type: SecretType; start: number; end: number; value: string };

function scanLine(text: string): Hit[] {
  const hits: Hit[] = [];
  const overlaps = (s: number, e: number) => hits.some((h) => s < h.end && e > h.start);
  for (const { type, re } of SPECIFIC) {
    for (const m of text.matchAll(re)) {
      const s = m.index ?? 0;
      if (isExcluded(m[0]) || overlaps(s, s + m[0].length)) continue;
      hits.push({ type, start: s, end: s + m[0].length, value: m[0] });
    }
  }
  for (const m of text.matchAll(ASSIGNMENT_RE)) {
    const value = m[3]!;
    const s = (m.index ?? 0) + m[0].lastIndexOf(value);
    if (isExcluded(value) || entropy(value) < MIN_ENTROPY || overlaps(s, s + value.length)) continue;
    hits.push({ type: "affectation", start: s, end: s + value.length, value });
  }
  return hits;
}

/** Analyse un texte (une ligne ou plusieurs). `startLine` = numéro de la première ligne, si connu. */
export function scanText(text: string, ctx: ScanContext = {}): SecretFinding[] {
  const out: SecretFinding[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const h of scanLine(line)) {
      out.push({
        type: h.type,
        file: ctx.file ?? null,
        line: ctx.startLine != null ? ctx.startLine + i : null,
        commit: shortSha(ctx.commit),
        fingerprint: fingerprint(h.value),
      });
    }
  });
  return out;
}

/** Analyse les seules lignes ajoutées (`+`) d'un patch unifié ; suit les numéros de ligne grâce aux en-têtes `@@`. */
export function scanPatch(patch: string, ctx: ScanContext = {}): SecretFinding[] {
  const out: SecretFinding[] = [];
  let line: number | null = null;
  for (const raw of patch.split("\n")) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) {
      line = Number(h[1]);
      continue;
    }
    if (raw.startsWith("+") && !raw.startsWith("+++ ")) {
      out.push(...scanText(raw.slice(1), { ...ctx, startLine: line }));
      if (line != null) line++;
    } else if (raw.startsWith("-") || raw.startsWith("\\")) {
      // ligne supprimée ou « No newline » : ne compte pas dans le nouveau fichier
    } else if (line != null) line++;
  }
  return out;
}

const SAFE_ENV_SUFFIX = /\.(example|sample|template|dist|defaults?)$/i;

/** Nom de fichier ajouté qui ne doit pas être dans un dépôt public. */
export function isSensitiveFilename(path: string): boolean {
  const base = path.split("/").pop() ?? path;
  const lower = base.toLowerCase();
  if (/^\.env(\..+)?$/.test(lower)) return !SAFE_ENV_SUFFIX.test(lower);
  if (/\.(pem|key|p12|pfx|jks|keystore)$/.test(lower)) return true;
  if (lower === "keystore" || lower === "id_rsa" || lower === "id_dsa" || lower === "id_ecdsa" || lower === "id_ed25519") return true;
  if (lower === "credentials.json") return true;
  return /^service-account.*\.json$/.test(lower);
}

export function scanFilename(path: string, ctx: Pick<ScanContext, "commit"> = {}): SecretFinding[] {
  return isSensitiveFilename(path)
    ? [{ type: "fichier_sensible", file: path, line: null, commit: shortSha(ctx.commit), fingerprint: fingerprint(path.split("/").pop() ?? path) }]
    : [];
}
