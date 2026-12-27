// Change l'adresse des jeux sur l'accueil de Kalyos, directement dans sa base (le seed n'est pas relancé en production) :
//   node liens.mjs <kalyos.db> nouvelle     les cartes mènent à https://kalyos.unicorn-geological.ts.net/<jeu>/
//   node liens.mjs <kalyos.db> ancienne     retour aux ports de games
//   ... [slug] [slug]                       ces projets seulement
// Lancé en dernier par install.sh, une fois les adresses vérifiées. Seul un lien resté tel quel est changé : un lien modifié
// dans l'admin n'est pas touché.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const JEUX = "https://kalyos.unicorn-geological.ts.net", GAMES = "https://games.unicorn-geological.ts.net:10000";
const LIENS = [
  { slug: "ghostline", ancienne: GAMES, nouvelle: `${JEUX}/ghostline/` },
  ...["deep-sweep", "octorail", "tuer-hier"].map((slug) => ({ slug, ancienne: `${GAMES}/${slug}/`, nouvelle: `${JEUX}/${slug}/` })),
  { slug: "lumiraw", ancienne: "https://games.unicorn-geological.ts.net:8443", nouvelle: `${JEUX}/lumiraw/` },
];

const [file, vers, ...slugs] = process.argv.slice(2);
if (!file || !existsSync(file) || !["nouvelle", "ancienne"].includes(vers) || slugs.some((s) => !LIENS.some((l) => l.slug === s))) {
  console.error("Usage : node liens.mjs <kalyos.db> nouvelle|ancienne [slug...]");
  process.exit(1);
}
const db = new DatabaseSync(file);
db.exec("PRAGMA busy_timeout = 10000");
db.exec("BEGIN IMMEDIATE");
// La barre finale est facultative dans l'admin : les deux formes désignent la même page.
const change = db.prepare("UPDATE games SET external_url = ?, updated_at = ? WHERE slug = ? AND rtrim(external_url, '/') = rtrim(?, '/')");
const read = db.prepare("SELECT external_url AS url FROM games WHERE slug = ?");
const lines = LIENS.filter((l) => !slugs.length || slugs.includes(l.slug)).map((l) => {
  const { changes } = change.run(l[vers], Date.now(), l.slug, l[vers === "nouvelle" ? "ancienne" : "nouvelle"]);
  return `  ${l.slug} : ${changes ? "" : "inchangé, "}${read.get(l.slug)?.url ?? "pas de carte"}`;
});
db.exec("COMMIT");
db.close();
console.log(lines.join("\n"));
