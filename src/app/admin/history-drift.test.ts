// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Test de dérive de l'historique (chantier agent-admin). Toute action serveur exportée de `src/app/admin/**\/actions*.ts`
 * doit journaliser son écriture dans l'historique en ajout seul : appel à `historized(`, `recordChange(` ou à un
 * assistant `…WithHistory(`, directement ou via un assistant local qui le fait. Une nouvelle action d'écriture ajoutée
 * sans historique fait échouer la CI. Les actions qui n'écrivent rien sont listées et justifiées ci-dessous.
 */

const ROOT = join(process.cwd(), "src", "app");
const HISTORY = /\b(historized|recordChange|\w+WithHistory)\s*\(/;

export const ALLOWED_WITHOUT_HISTORY: Record<string, string> = {
  "admin/actions.ts::logoutAction": "Se déconnecter ne modifie aucune donnée de l'admin (seule la session de l'utilisateur est révoquée).",
  "admin/localize/actions.ts::estimateAction": "Estimation du coût d'une traduction : lecture seule, aucune écriture.",
};

/** Assistants locaux qui journalisent pour les actions qui les appellent (leur propre corps est vérifié). */
const HISTORY_HELPERS = ["deleteMemory"];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

function decls(src: string) {
  const lines = src.split("\n");
  const starts: number[] = [];
  const re = /^(export\s+)?(async\s+)?(function\b|const\b)/;
  lines.forEach((l, i) => re.test(l) && starts.push(i));
  return starts.map((s, k) => {
    const body = lines.slice(s, starts[k + 1] ?? lines.length).join("\n");
    const m = /^(export\s+)?(?:async\s+)?(?:function|const)\s*([A-Za-z0-9_$]*)/.exec(lines[s]!)!;
    return { name: m[2]!, exported: Boolean(m[1]), callable: /^export\s+(async\s+)?function\b/.test(body), body };
  });
}

export function findUnhistorized(rel: string, src: string, allowed = ALLOWED_WITHOUT_HISTORY) {
  const d = decls(strip(src));
  // Un assistant ne compte que si son propre corps journalise.
  const helpers = d.filter((x) => !x.exported && HISTORY_HELPERS.includes(x.name) && HISTORY.test(x.body)).map((x) => x.name);
  const violations: string[] = [];
  const used: string[] = [];
  for (const x of d) {
    if (!x.exported || !x.callable) continue;
    const key = `${rel}::${x.name}`;
    if (key in allowed) {
      used.push(key);
      continue;
    }
    const direct = HISTORY.test(x.body);
    const viaHelper = helpers.some((h) => new RegExp(`\\b${h}\\s*\\(`).test(x.body));
    if (!direct && !viaHelper) violations.push(key);
  }
  return { violations, used };
}

describe("dérive de l'historique admin (journal en ajout seul)", () => {
  const files = walk(join(ROOT, "admin")).filter((f) => /^actions[^/\\]*\.ts$/.test(f.split(sep).pop()!));
  const rel = (f: string) => relative(ROOT, f).split(sep).join("/");

  it("trouve les fichiers d'actions", () => {
    expect(files.length).toBeGreaterThanOrEqual(9);
  });

  it("chaque action serveur exportée journalise son écriture (hors liste blanche justifiée)", () => {
    const violations: string[] = [];
    const used = new Set<string>();
    for (const f of files) {
      const r = findUnhistorized(rel(f), readFileSync(f, "utf8"));
      violations.push(...r.violations);
      r.used.forEach((u) => used.add(u));
    }
    expect(violations, `Actions sans historique (utiliser historized()/recordChange() de @/lib/history) :\n${violations.join("\n")}`).toEqual([]);
    expect(Object.keys(ALLOWED_WITHOUT_HISTORY).filter((k) => !used.has(k))).toEqual([]);
  });

  it("le détecteur échoue bien sur une action d'écriture sans historique", () => {
    const bad = `"use server";\nexport async function wipeAction(fd: FormData) {\n  await requireUser();\n  await db.delete(x);\n}\n`;
    expect(findUnhistorized("admin/x/actions.ts", bad).violations).toEqual(["admin/x/actions.ts::wipeAction"]);
    const good = `"use server";\nexport async function okAction(fd: FormData) {\n  const u = await requireUser();\n  await historized(db, spec, (tx) => w(tx));\n}\n`;
    expect(findUnhistorized("admin/x/actions.ts", good).violations).toEqual([]);
  });
});
