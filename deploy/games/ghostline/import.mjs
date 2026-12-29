// Reprend une version de Ghostline, page et serveur ensemble, depuis son dépôt (ErwannL/ghostline, branche main) :
//   node deploy/games/ghostline/import.mjs <clone du dépôt> <commit>
// jeux/ghostline devient la copie exacte de ce dépôt, plus SOURCE.json qui dit quel commit est ici. Rien n'est retouché : server.js,
// la page et ses fichiers vont ensemble, les adresses portent l'empreinte de la version (v/<empreinte>/...). S'arrête avant de rien
// écrire si un fichier ne correspond pas à empreintes.json, ou si le jeu demande quelque chose que son serveur refuserait.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [src, commit] = process.argv.slice(2);
if (!src || !/^[0-9a-f]{40}$/.test(commit ?? "")) {
  console.error("Usage : node import.mjs <clone du dépôt ErwannL/ghostline> <commit, 40 signes>");
  process.exit(1);
}
const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../jeux/ghostline");
const fail = (message) => {
  console.error(`import : ${message}`);
  process.exit(1);
};
const read = (f) => fs.readFileSync(path.join(src, f), "utf8");
const json = (f) => {
  try {
    return JSON.parse(read(f));
  } catch {
    return fail(`${f} absent ou illisible`);
  }
};

// 1. Les fichiers : ceux d'empreintes.json, entiers, et rien d'autre dans public/. À côté, ce qui sert à installer le jeu seul.
const TOOLS = [".dockerignore", "Dockerfile", "README.md", "docker-compose.yml", "empreintes.json", "install.sh", "maj.sh", "sonde.js"];
const { version, build, fichiers = {} } = json("empreintes.json");
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) fail(`version du jeu illisible : ${version}`);
if (json("package.json").version !== version) fail("package.json et empreintes.json n'ont pas la même version");
const listed = Object.keys(fichiers);
for (const f of ["server.js", "package.json", "public/index.html", "public/sim.js", "public/confidentialite.html"]) if (!listed.includes(f)) fail(`fichier manquant : ${f}`);
for (const f of listed) {
  if (!/^(server\.js|package\.json|public\/([\w-]+\/)*[\w.-]+\.(html|js|css|woff2|svg|txt))$/.test(f)) fail(`nom de fichier refusé : ${f}`);
  const full = path.join(src, f);
  if (!fs.lstatSync(full, { throwIfNoEntry: false })?.isFile()) fail(`fichier manquant : ${f}`);
  if (createHash("sha256").update(fs.readFileSync(full)).digest("hex") !== fichiers[f]) fail(`fichier différent de celui de la version : ${f}`);
}
const served = fs
  .readdirSync(path.join(src, "public"), { recursive: true, withFileTypes: true })
  .filter((f) => !f.isDirectory())
  .map((f) => path.relative(src, path.join(f.parentPath, f.name)).split(path.sep).join("/"));
for (const f of served) if (!listed.includes(f)) fail(`fichier absent d'empreintes.json : ${f}`);

// 2. Les pages : mode serveur, tout vient d'ici, rien que la CSP du serveur refuserait (script-src et connect-src 'self').
const pages = { "index.html": read("public/index.html"), "confidentialite.html": read("public/confidentialite.html") };
if (!pages["index.html"].includes(`data-server="1"`)) fail("la page n'est pas en mode serveur");
if (!pages["index.html"].includes(`data-build="${build}"`)) fail("la page ne porte pas l'empreinte de la version");
// Le serveur garde des pseudos et des temps : la page le dit là où on choisit son pseudo, à l'accueil et dans les réglages.
if (pages["index.html"].split('href="confidentialite.html"').length < 3) fail("lien vers la page de confidentialité absent (formulaire du pseudo, accueil et réglages)");
for (const [name, html] of Object.entries(pages)) {
  for (const [, url] of html.matchAll(/<(?:script|link|img|iframe|source|audio|video)\b[^>]*?\s(?:src|href)="([^"#]+)"/g)) {
    if (/^(https?:)?\/\//.test(url)) fail(`adresse extérieure dans ${name} : ${url}`);
    if (url.startsWith("/")) fail(`adresse absolue dans ${name}, le jeu est dans un sous-dossier : ${url}`);
    if (!listed.includes(`public/${url.replace(`v/${build}/`, "")}`)) fail(`fichier appelé par ${name} mais absent : ${url}`);
  }
  if (/<[^>]+\son[a-z]+=/i.test(html.replace(/<style[\s\S]*?<\/style>/g, ""))) fail(`gestionnaire onclick=… dans ${name}, refusé par la CSP`);
  if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html)) fail(`script écrit dans ${name}, refusé par la CSP`);
}

// 3. Le code. Relu à la main : equipe.js entraîne les IA dans un worker ouvert sur son propre fichier, qui charge sim.js. audio.js se
// relit lui-même, avec music.js, dans un worker qui calcule les sons. decor/kit.js prépare le décor dans un worker fait d'un blob, avec
// le seul code du jeu. reseau.js n'ouvre qu'un WebSocket, vers /ws du serveur qui a donné la page (salons). Le reste est à regarder.
const REVIEWED = { "public/equipe.js": ["new Worker(", "importScripts("], "public/audio.js": ["new Worker(", "importScripts("], "public/decor/kit.js": ["new Worker("], "public/reseau.js": ["new WebSocket("] };
for (const f of listed.filter((n) => n.endsWith(".js"))) {
  const check = spawnSync(process.execPath, ["--check", path.join(src, f)], { encoding: "utf8" });
  if (check.status !== 0) fail(`${f} ne se lit pas : ${check.stderr.trim().split("\n").at(-1)}`);
  if (!f.startsWith("public/") || f.startsWith("public/lib/")) continue;
  const code = read(f);
  const found = code.match(/\bnew (?:Shared)?Worker\(|\bnew Function\(|\beval\(|\bimportScripts\(|\bnew WebSocket\(|\bWebAssembly\.|\bfetch\(\s*[`'"]https?:/g) ?? [];
  const bad = found.find((c) => !REVIEWED[f]?.includes(c));
  if (bad) fail(`${f} : « ${bad} » serait refusé par la CSP du serveur, à regarder à la main`);
  if (/[`'"]\/(?:api|v|lib)\//.test(code)) fail(`${f} : adresse absolue, le jeu est dans un sous-dossier`);
}

// Les enseignes en japonais : un caractère hors des tranches de lib/polices.css s'affiche avec une police du système.
const ranges = [...read("public/lib/polices.css").matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].map(([, a, b]) => [parseInt(a, 16), parseInt(b ?? a, 16)]);
const signs = new Set(listed.flatMap((f) => (/^public\/(?!lib\/).*\.(html|js)$/.test(f) ? (read(f).match(/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/g) ?? []) : [])));
const missing = [...signs].filter((c) => !ranges.some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b));
if (missing.length) console.warn(`import : caractères sans police dans lib/polices.css : ${missing.join("")}`);

// 4. Écriture : tout l'ancien dossier est remplacé.
const before = fs.existsSync(path.join(GAME, "package.json")) ? JSON.parse(fs.readFileSync(path.join(GAME, "package.json"), "utf8")).version : "rien";
fs.rmSync(GAME, { recursive: true, force: true });
for (const f of [...listed, ...TOOLS.filter((t) => fs.existsSync(path.join(src, t)))]) {
  fs.mkdirSync(path.dirname(path.join(GAME, f)), { recursive: true });
  fs.copyFileSync(path.join(src, f), path.join(GAME, f));
}
fs.writeFileSync(path.join(GAME, "SOURCE.json"), `${JSON.stringify({ depot: "ErwannL/ghostline", commit, version }, null, 2)}\n`);
console.log(`import : Ghostline ${before} -> ${version}, ${listed.length} fichiers, commit ${commit.slice(0, 7)}`);
