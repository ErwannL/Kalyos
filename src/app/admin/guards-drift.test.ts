// @vitest-environment node
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Test de dérive des gardes (audit phase 2, I6). Il parcourt `src/app/admin/**` (page.tsx, route.ts, actions*.ts) et
 * `src/app/api/admin/**` s'il existe, et échoue si une page, une route ou une action serveur exportée n'appelle pas
 * `requireUser` / `requireRole`, directement ou via un assistant local qui le fait lui-même.
 * Contrairement à permissions.test.ts (qui exerce quelques actions), celui-ci couvre toute nouvelle page, route ou action.
 */

const ROOT = join(process.cwd(), "src", "app");
const SCAN_DIRS = [join(ROOT, "admin"), join(ROOT, "api", "admin")];
const TARGET = /^(page\.tsx|route\.ts|actions[^/\\]*\.ts)$/;
const GUARD = /\b(requireUser|requireRole)\s*\(/;

/**
 * Exceptions explicites, au format « chemin relatif à src/app::exportNomme » (`default` pour une page). Toute entrée doit
 * être justifiée ; une entrée qui ne correspond plus à rien fait échouer le test (pas de liste qui se périme).
 */
export const ALLOWED_UNGUARDED: Record<string, string> = {
  "admin/connexion/page.tsx::default":
    "Page de connexion : publique par nature (il faut pouvoir l'ouvrir sans session). Elle redirige un utilisateur déjà connecté.",
  "admin/actions.ts::logoutAction":
    "Se déconnecter ne demande aucun privilège : sans session valide l'action ne fait que rediriger (voir le commentaire dans le fichier).",
};

/** Assistants locaux (non exportés) qui portent la garde pour les actions qui les appellent ; leur propre corps est vérifié. */
const GUARDING_HELPERS = ["guarded", "deleteMemory"];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

interface Decl {
  name: string;
  exported: boolean;
  body: string;
}

/** Découpe un fichier en déclarations de premier niveau (colonne 0) : la ligne de départ et tout ce qui suit jusqu'à la suivante. */
export function topLevelDecls(src: string): Decl[] {
  const lines = src.split("\n");
  const starts: number[] = [];
  const re = /^(export\s+)?(default\s+)?(async\s+)?(function\b|const\b|let\b|class\b)/;
  lines.forEach((l, i) => re.test(l) && starts.push(i));
  return starts.map((s, k) => {
    const body = lines.slice(s, starts[k + 1] ?? lines.length).join("\n");
    const m = /^(export\s+)?(default\s+)?(?:async\s+)?(?:function\*?|const|let|class)\s*([A-Za-z0-9_$]*)/.exec(lines[s]!)!;
    return { name: m[2] ? "default" : m[3]!, exported: Boolean(m[1]), body };
  });
}

const HANDLER = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
/** Un export est « actif » (fonction appelable depuis le client ou le routeur) : fonction, handler, ou const fléchée. */
const isCallable = (d: Decl) => /^export\s+(default\s+)?(async\s+)?function\b/.test(d.body) || HANDLER.test(d.name) || /^export\s+const\s+\w+\s*(:[^=]+)?=\s*(async\s*)?(\(|[A-Za-z_$]+\s*=>|withApi)/.test(d.body);

/** Retire les commentaires (bloc et ligne) : une garde « mentionnée » en commentaire ne compte pas. */
export function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

/** Retourne les violations de garde d'un fichier : « fichier::export » pour chaque export non gardé et non autorisé. */
export function findViolations(rel: string, src: string, allowed: Record<string, string> = ALLOWED_UNGUARDED): { violations: string[]; used: string[] } {
  const decls = topLevelDecls(stripComments(src));
  const violations: string[] = [];
  const used: string[] = [];
  const guardedHelpers = new Set(decls.filter((d) => !d.exported && GUARDING_HELPERS.includes(d.name) && GUARD.test(d.body)).map((d) => d.name));
  // Un assistant déclaré garde mais sans garde réelle est une faute en soi.
  for (const d of decls) if (!d.exported && GUARDING_HELPERS.includes(d.name) && !GUARD.test(d.body)) violations.push(`${rel}::${d.name} (assistant sans garde)`);
  // Les ré-exports masqueraient une fonction non vérifiée.
  if (/^export\s+(\*|\{[^}]*\}\s+from)/m.test(src)) violations.push(`${rel}::re-export (interdit : exporter la fonction ici pour qu'elle soit vérifiée)`);
  for (const d of decls) {
    if (!d.exported || !isCallable(d)) continue;
    const key = `${rel}::${d.name}`;
    if (key in allowed) {
      used.push(key);
      continue;
    }
    const viaHelper = [...guardedHelpers].some((h) => new RegExp(`\\b${h}\\s*\\(`).test(d.body));
    if (!GUARD.test(d.body) && !viaHelper) violations.push(key);
  }
  return { violations, used };
}

describe("dérive des gardes admin (audit I6)", () => {
  const files = SCAN_DIRS.flatMap(walk).filter((f) => TARGET.test(f.split(sep).pop()!));
  const rel = (f: string) => relative(ROOT, f).split(sep).join("/");

  it("trouve les fichiers à vérifier (le parcours n'est pas vide)", () => {
    expect(files.length).toBeGreaterThan(20);
    const names = files.map(rel);
    expect(names).toContain("admin/page.tsx");
    expect(names.some((n) => n.endsWith("/route.ts"))).toBe(true);
    expect(names.some((n) => /\/actions[^/]*\.ts$/.test(n))).toBe(true);
  });

  it("chaque page, route et action exportée appelle requireUser / requireRole (hors liste blanche commentée)", () => {
    const violations: string[] = [];
    const used = new Set<string>();
    for (const f of files) {
      const r = findViolations(rel(f), readFileSync(f, "utf8"));
      violations.push(...r.violations);
      r.used.forEach((u) => used.add(u));
    }
    expect(violations, `Gardes manquantes (ajouter requireUser()/requireRole() ou justifier dans ALLOWED_UNGUARDED) :\n${violations.join("\n")}`).toEqual([]);
    // Pas d'exception périmée.
    expect(Object.keys(ALLOWED_UNGUARDED).filter((k) => !used.has(k))).toEqual([]);
  });

  it("l'action de préférence de langue (setLocaleAction) est gardée et ne figure pas dans la liste blanche", () => {
    const src = readFileSync(join(ROOT, "admin", "actions.ts"), "utf8");
    expect(findViolations("admin/actions.ts", src).violations).toEqual([]);
    expect(Object.keys(ALLOWED_UNGUARDED)).not.toContain("admin/actions.ts::setLocaleAction");
    const decl = topLevelDecls(stripComments(src)).find((d) => d.name === "setLocaleAction");
    expect(decl?.exported).toBe(true);
    expect(decl?.body).toMatch(GUARD);
  });

  it("chaque exception de la liste blanche est justifiée", () => {
    for (const [k, why] of Object.entries(ALLOWED_UNGUARDED)) expect(why.length, k).toBeGreaterThan(20);
  });

  it("le détecteur échoue bien sur un fichier non gardé (garde-fou du test lui-même)", () => {
    const bad = `"use server";\nexport async function deleteAllAction(fd: FormData) {\n  await db.delete(x);\n}\n`;
    expect(findViolations("admin/x/actions.ts", bad).violations).toEqual(["admin/x/actions.ts::deleteAllAction"]);
    const page = `export default async function Page() {\n  return null;\n}\n`;
    expect(findViolations("admin/x/page.tsx", page).violations).toEqual(["admin/x/page.tsx::default"]);
    const route = `export async function GET() {\n  return new Response("x");\n}\nexport const POST = async () => new Response("y");\n`;
    expect(findViolations("admin/x/route.ts", route).violations).toEqual(["admin/x/route.ts::GET", "admin/x/route.ts::POST"]);
    const reexport = `export { a } from "./other";\n`;
    expect(findViolations("admin/x/actions.ts", reexport).violations).toHaveLength(1);
  });

  it("le détecteur accepte une garde directe ou via un assistant local gardé, et refuse un assistant sans garde", () => {
    const ok = `export async function a() {\n  await requireRole("owner");\n}\nexport default async function P() {\n  const u = await requireUser();\n}\n`;
    expect(findViolations("admin/x/actions.ts", ok).violations).toEqual([]);
    const helper = `async function guarded(fn: () => void) {\n  await requireUser();\n  fn();\n}\nexport async function b() {\n  return guarded(() => {});\n}\n`;
    expect(findViolations("admin/x/actions.ts", helper).violations).toEqual([]);
    const fakeHelper = `async function guarded(fn: () => void) {\n  fn();\n}\nexport async function b() {\n  return guarded(() => {});\n}\n`;
    expect(findViolations("admin/x/actions.ts", fakeHelper).violations.length).toBeGreaterThan(0);
  });

  it("une garde mentionnée seulement en commentaire ou dans un autre export ne compte pas", () => {
    const src = `export async function a() {\n  await requireUser();\n}\nexport async function b() {\n  // requireUser() viendra plus tard\n  await db.delete(x);\n}\n`;
    // Le commentaire de b contient « requireUser( » : les commentaires sont retirés avant l'analyse.
    expect(findViolations("admin/x/actions.ts", src).violations).toEqual(["admin/x/actions.ts::b"]);
  });
});
