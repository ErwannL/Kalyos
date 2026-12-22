// Pose la carte « Ghostline » sur l'accueil de Kalyos, directement dans sa base :
//   node kalyos-card.mjs <kalyos.db>
// Lancé une fois par install.sh, en dernier : la carte n'apparaît qu'une fois le jeu en ligne, jamais avec un lien mort.
//  - Ghostline déjà présent : rien n'est touché (les modifications faites dans l'admin sont gardées) ;
//  - « Projet 3 » encore provisoire : il devient Ghostline, à la même place (même id, même ordre) ;
//  - sinon : ajout à la fin de la liste.
// Mêmes textes que src/content/games.ts (vérifié par src/content/ghostline-card.test.ts).
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const CARD = {
  slug: "ghostline",
  name: "Ghostline",
  pitch: "Course en 3D contre des IA qui apprennent à piloter sous vos yeux. Seul ou jusqu'à quatre en écran partagé.",
  status: "sorti",
  genre: "Jeu de course",
  accent_color: "#ff6a3d",
  external_url: "https://games.unicorn-geological.ts.net:10000",
};

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error(`kalyos-card : base introuvable (${file ?? "chemin manquant"})`);
  process.exit(1);
}
const db = new DatabaseSync(file);
db.exec("PRAGMA busy_timeout = 10000");
db.exec("BEGIN IMMEDIATE");
const values = { ...CARD, description: CARD.pitch, updated_at: Date.now() };
let message;
if (db.prepare("SELECT 1 FROM games WHERE slug = ?").get(CARD.slug)) {
  message = "Ghostline est déjà sur Kalyos, rien à changer";
} else {
  const free = db.prepare("SELECT id FROM games WHERE slug = 'projet-3' AND name = 'Projet 3' AND placeholder = 1").get();
  if (free) {
    const cols = Object.keys(values);
    db.prepare(`UPDATE games SET ${cols.map((c) => `${c} = ?`).join(", ")}, placeholder = 0, published = 1 WHERE id = ?`).run(...Object.values(values), free.id);
    message = "Ghostline remplace « Projet 3 »";
  } else {
    const { next } = db.prepare("SELECT coalesce(max(sort_order), -1) + 1 AS next FROM games").get();
    const row = { id: randomUUID(), ...values, placeholder: 0, published: 1, sort_order: next };
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO games (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...Object.values(row));
    message = "Ghostline ajouté à la fin de la liste";
  }
}
db.exec("COMMIT");
db.close();
console.log(`kalyos-card : ${message}.`);
