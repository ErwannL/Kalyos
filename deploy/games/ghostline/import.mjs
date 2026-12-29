// Reprend une version du jeu faite sur claude.ai (l'artifact « Ghostline ») et l'adapte au serveur :
//   node deploy/games/ghostline/import.mjs <dossier des fichiers de l'artifact> <version de l'artifact> [version du jeu]
// Remplace tout jeux/ghostline/public sauf lib/ et la page de confidentialité, qui n'existent que sur le serveur. L'artifact charge three.js et ses polices sur des CDN : ici tout vient de
// lib/, et <html data-server="1"> branche le classement commun. S'arrête avant de rien écrire si le jeu demande quelque
// chose que le serveur ne fournit pas (nouvelle bibliothèque, fichier manquant, code refusé par la CSP).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [src, artifactVersion, wanted] = process.argv.slice(2);
if (!src || !artifactVersion) {
  console.error("Usage : node import.mjs <dossier de l'artifact> <version de l'artifact> [version du jeu]");
  process.exit(1);
}
const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../jeux/ghostline");
const PUBLIC = path.join(GAME, "public");
const fail = (message) => {
  console.error(`import : ${message}`);
  process.exit(1);
};

const OURS = ["lib", "confidentialite.html", "confidentialite.js"];

// 1. Les fichiers du jeu : une page, des scripts, rien d'autre que ce que server.js sait servir.
const files = fs
  .readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((f) => !f.isDirectory())
  .map((f) => path.relative(src, path.join(f.parentPath, f.name)).split(path.sep).join("/"))
  .sort();
if (!files.includes("index.html")) fail("index.html manque");
for (const f of files) {
  if (!/^[\w/-]+\.(html|js|css|woff2|txt)$/.test(f)) fail(`type de fichier que server.js ne sert pas : ${f}`);
  if (OURS.includes(f.split("/")[0])) fail(`nom réservé aux fichiers du serveur : ${f}`);
}

// 2. La page : CDN remplacés par lib/, mode serveur.
const once = (text, from, to, what) => {
  const parts = text.split(from);
  if (parts.length !== 2) fail(`${what} : ${parts.length - 1} occurrence(s) dans index.html au lieu d'une`);
  return parts.join(to);
};
let html = fs.readFileSync(path.join(src, "index.html"), "utf8");
html = once(html, '<html lang="fr">', '<html lang="fr" data-server="1">', "balise html");
const FONTS = /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?([^"]+)">/;
const fonts = html.match(FONTS)?.[1] ?? fail("lien des polices introuvable");
const css = fs.readFileSync(path.join(PUBLIC, "lib/polices.css"), "utf8");
for (const [, family] of fonts.matchAll(/family=([^:&]+)/g)) {
  if (!css.includes(`'${family.replaceAll("+", " ")}'`)) fail(`police absente de lib/polices.css : ${family}`);
}
html = html.replace(FONTS, '<link rel="stylesheet" href="lib/polices.css">');
const THREE = "r128"; // version de lib/three.min.js et des modules qui vont avec (three@0.128.0)
html = html.replace(/<script src="(https:\/\/[^"]+)">/g, (_, url) => {
  const name = path.basename(new URL(url).pathname);
  if (!/three(\.js\/r128|@0\.128\.0)\//.test(url)) fail(`bibliothèque inconnue ou autre que three ${THREE} : ${url}`);
  if (!fs.existsSync(path.join(PUBLIC, "lib", name))) fail(`bibliothèque absente de lib/ : ${name}`);
  return `<script src="lib/${name}">`;
});

// Le serveur garde des pseudos et des temps : la page le dit là où on choisit son pseudo, à l'accueil et dans les réglages.
const LINK = 'href="confidentialite.html" target="_blank" rel="noopener"';
html = once(html, "</style>", `#nForm a{color:inherit}#conf{position:fixed;left:1.6rem;bottom:.9rem;z-index:6;color:var(--mu);font-size:.95rem;display:none}#conf:hover,#conf:focus-visible{color:#fff}body:is([data-ecran=titre],[data-ecran=reglages]) #conf{display:block}\n</style>`, "fin des styles");
html = once(html, '<p id="nErr" role="alert"></p>', `<p>Ton pseudo et tes temps sont gardés sur le serveur et visibles par les autres joueurs. <a ${LINK} tabindex="0">Données et confidentialité</a></p><p id="nErr" role="alert"></p>`, "formulaire du pseudo");
html = once(html, '<footer id="aide"', `<a id="conf" ${LINK}>Données et confidentialité</a>\n<footer id="aide"`, "pied de page");

// Retouches pour téléphone : après les styles de la page, pour passer devant à égalité.
html = once(html, "</head>", '<link rel="stylesheet" href="lib/mobile.css">\n</head>', "fin de l'en-tête");

if (!html.includes('rel="icon"')) html = once(html, "<title>Ghostline</title>", '<link rel="icon" href="lib/icone.svg" type="image/svg+xml">\n<title>Ghostline</title>', "titre");

// 3. Rien ne doit partir ailleurs, ni demander plus que la CSP du serveur (script-src et connect-src 'self').
for (const [, url] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (/^(https?:)?\/\//.test(url)) fail(`adresse extérieure dans la page : ${url}`);
  if (!files.includes(url) && !fs.existsSync(path.join(PUBLIC, url))) fail(`fichier appelé par la page mais absent : ${url}`);
}
if (/<[^>]+\son[a-z]+=/i.test(html.replace(/<style[\s\S]*?<\/style>/g, ""))) fail("gestionnaire onclick=… dans la page, refusé par la CSP");
if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(html)) fail("script écrit dans la page, refusé par la CSP");
// Relu à la main (23 déc. 2026) : equipe.js entraîne les IA dans un worker ouvert sur son propre fichier, qui charge sim.js.
// La CSP accepte les deux, puisqu'ils viennent du même serveur ; tout autre script qui ouvre un worker reste à regarder.
// Relu le 24 déc. 2026 : reseau.js n'ouvre qu'un WebSocket, vers /ws du serveur qui a donné la page (salons de server.js).
// decor/kit.js prépare le décor dans un worker fait d'un blob, avec le seul code du jeu : worker-src l'autorise dans server.js.
// Relu le 29 déc. 2026 : audio.js se relit lui-même, avec music.js, dans un worker qui calcule les sons hors de la page (« Atelier »).
const REVIEWED = { "equipe.js": ["new Worker(", "importScripts("], "audio.js": ["new Worker(", "importScripts("], "decor/kit.js": ["new Worker("], "reseau.js": ["new WebSocket("] };
for (const f of files.filter((n) => n.endsWith(".js"))) {
  const full = path.join(src, f);
  const check = spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
  if (check.status !== 0) fail(`${f} ne se lit pas : ${check.stderr.trim().split("\n").at(-1)}`);
  const found = fs.readFileSync(full, "utf8").match(/\bnew (?:Shared)?Worker\(|\bnew Function\(|\beval\(|\bimportScripts\(|\bnew WebSocket\(|\bWebAssembly\.|\bfetch\(\s*[`'"]https?:/g) ?? [];
  const bad = found.find((code) => !REVIEWED[f]?.includes(code));
  if (bad) fail(`${f} : « ${bad} » serait refusé par la CSP du serveur, à regarder à la main`);
}

// Les enseignes en japonais : un caractère hors des tranches de lib/polices.css s'affiche avec une police du système.
const ranges = [...css.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].map(([, a, b]) => [parseInt(a, 16), parseInt(b ?? a, 16)]);
const signs = new Set(files.flatMap((f) => (/\.(html|js)$/.test(f) ? (fs.readFileSync(path.join(src, f), "utf8").match(/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/g) ?? []) : [])));
const missing = [...signs].filter((c) => !ranges.some(([a, b]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b));
if (missing.length) console.warn(`import : caractères sans police dans lib/polices.css : ${missing.join("")}`);

// 4. Écriture : la version du jeu monte d'un cran si elle n'est pas donnée.
const pkgPath = path.join(GAME, "package.json");
const pkgText = fs.readFileSync(pkgPath, "utf8");
const current = JSON.parse(pkgText).version;
const next = wanted ?? current.replace(/(\d+)\.\d+$/, (_, minor) => `${+minor + 1}.0`);
if (!/^\d+\.\d+\.\d+$/.test(next)) fail(`version du jeu illisible : ${next}`);
for (const f of fs.readdirSync(PUBLIC)) if (!OURS.includes(f)) fs.rmSync(path.join(PUBLIC, f), { recursive: true });
for (const f of files) {
  const to = path.join(PUBLIC, f);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (f === "index.html") fs.writeFileSync(to, html);
  else fs.copyFileSync(path.join(src, f), to);
}
fs.writeFileSync(pkgPath, pkgText.replace(`"version": "${current}"`, `"version": "${next}"`));
fs.writeFileSync(path.join(GAME, "SOURCE.json"), `${JSON.stringify({ artifact: artifactVersion, version: next }, null, 2)}\n`);
console.log(`import : Ghostline ${current} -> ${next}, ${files.length} fichiers, artifact ${artifactVersion}`);
