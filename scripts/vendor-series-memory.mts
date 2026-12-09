/**
 * Copie figée de @manga/series-memory : `npm run vendor:series-memory -- <sha> [chemin-du-repo-manga]`.
 * Extrait packages/series-memory/{src,migrations,package.json,tsconfig.build.json} du commit donné (jamais du HEAD),
 * les écrit à l'identique dans vendor/series-memory/ et régénère VENDORED.md (SHA-256 de chaque fichier).
 * Le dépôt Manga n'est lu qu'en lecture seule (git archive / rev-parse).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

const SOURCE_URL = "https://github.com/ErwannL/Manga";
const PKG = "packages/series-memory";
const TESTS = ["consistency", "memory", "public-api"].map((t) => `test/${t}.test.ts`); // ni criterion (pipeline Manga) ni pg-store (Postgres)
const ENTRIES = ["src", "migrations", "package.json", "tsconfig.build.json", ...TESTS];

const root = join(import.meta.dirname, "..");
const dest = join(root, "vendor", "series-memory");
const [shaArg, repoArg] = process.argv.slice(2);
const repo = repoArg ?? process.env.MANGA_REPO;
if (!shaArg || !repo) {
  console.error("Usage : npm run vendor:series-memory -- <sha> <chemin-du-repo-manga>  (ou MANGA_REPO=...)");
  process.exit(1);
}

const sha = execFileSync("git", ["-C", repo, "rev-parse", "--verify", `${shaArg}^{commit}`], { encoding: "utf8" }).trim();
const tmp = mkdtempSync(join(tmpdir(), "series-memory-"));
try {
  const tar = execFileSync("git", ["-C", repo, "archive", sha, ...ENTRIES.map((e) => `${PKG}/${e}`)], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync("tar", ["-x", "-C", tmp], { input: tar });
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dirname(dest), { recursive: true });
  execFileSync("cp", ["-r", join(tmp, PKG), dest]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}
const files = walk(dest)
  .map((f) => relative(dest, f).split("\\").join("/"))
  .filter((f) => f !== "VENDORED.md")
  .sort();
const version = (JSON.parse(readFileSync(join(dest, "package.json"), "utf8")) as { version: string }).version;
const sums = files.map((f) => `- \`${f}\` : ${createHash("sha256").update(readFileSync(join(dest, f))).digest("hex")}`);

writeFileSync(
  join(dest, "VENDORED.md"),
  [
    "# @manga/series-memory (copie figée)",
    "",
    `- Source : ${SOURCE_URL}`,
    `- Version : ${version}`,
    `- Commit : ${sha}`,
    `- Date de copie : ${new Date().toISOString().slice(0, 10)}`,
    "- Modifications locales : aucune",
    "",
    "Ne jamais modifier ces fichiers : `npm test` recalcule les SHA-256 ci-dessous. Mise à jour : `npm run vendor:series-memory -- <sha>`.",
    "",
    "## Fichiers (SHA-256)",
    "",
    ...sums,
    "",
  ].join("\n"),
);
console.log(`vendor/series-memory : ${files.length} fichiers, commit ${sha}`);
