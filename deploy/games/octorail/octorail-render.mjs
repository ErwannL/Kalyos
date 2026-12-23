// Fabrique le site statique d'OCTORAIL à partir de site/ et release/ du dépôt du jeu (octorail-update) :
//   node octorail-render.mjs <dépôt extrait> <dossier du site, où OCTORAIL.exe est déjà>
// Mêmes remplacements que site/serveur.mjs du jeu, adresses rendues relatives (le site est sous /octorail/), puis
// contrôles. En cas de refus, la raison est la dernière ligne affichée. Node 22, sans dépendance.
import { createHash } from "node:crypto";
import { closeSync, copyFileSync, createReadStream, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [src, out] = process.argv.slice(2);
const MIN = Number(process.env.OCTORAIL_MIN_BYTES || 20e6);   // surchargé par test-install.sh seulement
const refuse = (why) => { console.error(why); process.exit(1); };
const isFile = (path) => { try { return lstatSync(path).isFile(); } catch { return false; } };
const copy = (from, to) => {
  if (!isFile(join(src, from))) refuse(`${from} n'est pas un fichier`);
  mkdirSync(dirname(join(out, to)), { recursive: true });
  copyFileSync(join(src, from), join(out, to));
};

const version = String(JSON.parse(readFileSync(join(src, "release/version.json"), "utf8")).version);
if (!/^\d+\.\d+\.\d+$/.test(version)) refuse("version au mauvais format dans release/version.json");

const exe = join(out, "OCTORAIL.exe");
if (!isFile(exe)) refuse("OCTORAIL.exe absent");
const start = Buffer.alloc(2);
const fd = openSync(exe, "r");
readSync(fd, start, 0, 2, 0);
closeSync(fd);
if (start.toString("latin1") !== "MZ") refuse("OCTORAIL.exe n'est pas un programme Windows");
const size = lstatSync(exe).size;
if (!(size > MIN)) refuse(`OCTORAIL.exe trop petit (${size} octets)`);
const hash = createHash("sha256");
for await (const chunk of createReadStream(exe)) hash.update(chunk);
const sha256 = hash.digest("hex");

copy("site/icone.png", "icone.png");
copy("release/LISEZ-MOI.txt", "LISEZ-MOI.txt");
let images = [];
try { images = readdirSync(join(src, "site/img")); } catch { /* page sans images */ }
for (const name of images) copy(`site/img/${name}`, `img/${name}`);
writeFileSync(join(out, "version.json"), JSON.stringify({ version, taille: size, sha256 }));

// « /x » devient « x » (et « / » devient « ./ ») ; une page déjà relative n'est pas modifiée.
const relative = (_, before, after) => before + (/^["'\s>)]/.test(after) ? "./" : "") + after;
const page = readFileSync(join(src, "site/page.html"), "utf8")
  .replaceAll("{{version}}", version).replaceAll("{{taille}}", String(Math.round(size / 1e6))).replaceAll("{{sha256}}", sha256)
  .replace(/(\s(?:href|src)\s*=\s*["']?)\/(?!\/)([^]?)/gi, relative)
  .replace(/(url\(\s*["']?)\/(?!\/)([^]?)/gi, relative);

if (/<script\b/i.test(page)) refuse("balise <script> dans la page, refusée par la CSP");
const marker = page.match(/\{\{[^{}]*\}\}/);
if (marker) refuse(`marqueur non remplacé : ${marker[0]}`);

// Chaque adresse de la page : relative et présente. Seul un lien <a> peut mener ailleurs.
const refs = [];
for (const [, tag, attributes] of page.matchAll(/<([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi))
  for (const [, , a, b, c] of attributes.matchAll(/\s(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) refs.push([tag.toLowerCase(), a ?? b ?? c]);
for (const [, a, b, c] of page.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi)) refs.push(["url", a ?? b ?? c]);
if (/\ssrcset\s*=/i.test(page)) refuse("srcset dans la page : non géré par octorail-render.mjs");
for (const [tag, ref] of refs) {
  if (ref.startsWith("#") || ref.startsWith("data:") || (tag === "a" && /^(https?:\/\/|mailto:)/i.test(ref))) continue;
  const path = ref.split(/[?#]/)[0].replace(/^(\.\/)+/, "");
  if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(ref) || path.split("/").includes("..")) refuse(`adresse non relative dans la page : ${ref}`);
  if (path && !isFile(join(out, path))) refuse(`${path}, appelé par la page, est absent`);
}
writeFileSync(join(out, "index.html"), page);
