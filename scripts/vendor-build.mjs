/**
 * Postinstall : rend la copie figée vendor/series-memory consommable comme le paquet `@manga/series-memory`.
 *  1. compilation `tsc -p vendor/series-memory/tsconfig.build.json` vers vendor/series-memory/dist (ignoré par git) ;
 *  2. installation de package.json, dist/ et migrations/ dans node_modules/@manga/series-memory (équivalent d'un
 *     `file:`, sans que npm n'installe la devDependency `@manga/pipeline` du paquet, absente du registre). Le paquet
 *     doit vivre dans node_modules (pas un lien) pour que Next le charge via Node (serverExternalPackages).
 * Les fichiers de vendor/ ne sont jamais modifiés.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "vendor", "series-memory");
const link = join(root, "node_modules", "@manga", "series-memory");

const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
if (!existsSync(tsc)) {
  console.warn("vendor-build : typescript absent, dist/ non généré.");
  process.exit(0);
}
execFileSync(process.execPath, [tsc, "-p", join(pkg, "tsconfig.build.json")], { stdio: "inherit" });

rmSync(link, { recursive: true, force: true });
mkdirSync(link, { recursive: true });
for (const entry of ["package.json", "dist", "migrations"]) cpSync(join(pkg, entry), join(link, entry), { recursive: true });
