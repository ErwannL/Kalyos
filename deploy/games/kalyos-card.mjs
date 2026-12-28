// Pose la carte d'un jeu sur l'accueil de Kalyos, directement dans sa base (le seed n'est pas relancé en production) :
//   node kalyos-card.mjs <kalyos.db> <slug>     slug : ghostline, deep-sweep, octorail ou tuer-hier
// Lancé par l'install.sh de chaque jeu, en dernier : la carte n'apparaît qu'une fois le jeu en ligne, jamais avec un lien mort.
//  - jeu déjà présent : rien n'est touché (les modifications faites dans l'admin sont gardées) ;
//  - sa carte « Projet N » encore provisoire : elle devient ce jeu, à la même place (même id, même ordre) ;
//  - sinon : ajout à la fin de la liste.
// Mêmes textes que src/content/games.ts (vérifié par src/content/kalyos-card.test.ts).
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

// `replaces` : numéro de la carte provisoire à remplacer (slug « projet-N », nom « Projet N »).
const CARDS = [
  {
    replaces: 3,
    card: {
      slug: "ghostline",
      name: "Ghostline",
      pitch: "Course en 3D contre des IA qui apprennent à piloter sous vos yeux. Seul ou jusqu'à quatre en écran partagé.",
      status: "sorti",
      genre: "Jeu de course",
      accent_color: "#ff6a3d",
      external_url: "https://kalyos.unicorn-geological.ts.net/ghostline/",
    },
  },
  {
    replaces: 4,
    card: {
      slug: "deep-sweep",
      name: "Deep Sweep",
      pitch: "Nettoyez le fond de l'océan à l'aspirateur, du lagon à la fosse abyssale. Seul ou jusqu'à quatre sur le même écran.",
      status: "sorti",
      genre: "Jeu de nettoyage en coop",
      accent_color: "#3fd0c9",
      external_url: "https://kalyos.unicorn-geological.ts.net/deep-sweep/",
    },
  },
  {
    replaces: 5,
    card: {
      slug: "octorail",
      name: "Octorail",
      pitch: "Huit voies, huit mondes, un seul réseau à rallumer. Prenez les commandes de votre train, seul ou jusqu'à huit. Gratuit, pour Windows.",
      status: "sorti",
      genre: "Aventure ferroviaire",
      accent_color: "#e2b45a",
      external_url: "https://kalyos.unicorn-geological.ts.net/octorail/",
    },
  },
  {
    replaces: 6,
    card: {
      slug: "tuer-hier",
      name: "Tuer Hier",
      pitch: "Tuez la cible. Remontez le temps. Battez celui que vous étiez hier. Seul ou jusqu'à huit, sur ordinateur ou téléphone.",
      status: "en-cours",
      genre: "Action 3D contre la montre",
      accent_color: "#ff4b1f",
      external_url: "https://kalyos.unicorn-geological.ts.net/tuer-hier/",
    },
  },
];

const fail = (message) => {
  console.error(`kalyos-card : ${message}`);
  process.exit(1);
};

const [file, slug] = process.argv.slice(2);
if (!file || !existsSync(file)) fail(`base introuvable (${file ?? "chemin manquant"})`);
const found = CARDS.find((c) => c.card.slug === slug);
if (!found) fail(`jeu inconnu (${slug ?? "slug manquant"}), attendu : ${new Intl.ListFormat("fr", { type: "disjunction" }).format(CARDS.map((c) => c.card.slug))}`);
const { card, replaces } = found;
const old = { slug: `projet-${replaces}`, name: `Projet ${replaces}` };

const db = new DatabaseSync(file);
db.exec("PRAGMA busy_timeout = 10000");
db.exec("BEGIN IMMEDIATE");
const values = { ...card, description: card.pitch, updated_at: Date.now() };
let message;
if (db.prepare("SELECT 1 FROM games WHERE slug = ?").get(card.slug)) {
  message = `${card.name} est déjà sur Kalyos, rien à changer`;
} else {
  const free = db.prepare("SELECT id FROM games WHERE slug = ? AND name = ? AND placeholder = 1").get(old.slug, old.name);
  if (free) {
    const cols = Object.keys(values);
    db.prepare(`UPDATE games SET ${cols.map((c) => `${c} = ?`).join(", ")}, placeholder = 0, published = 1 WHERE id = ?`).run(...Object.values(values), free.id);
    message = `${card.name} remplace « ${old.name} »`;
  } else {
    const { next } = db.prepare("SELECT coalesce(max(sort_order), -1) + 1 AS next FROM games").get();
    const row = { id: randomUUID(), ...values, placeholder: 0, published: 1, sort_order: next };
    const cols = Object.keys(row);
    db.prepare(`INSERT INTO games (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...Object.values(row));
    message = `${card.name} ajouté à la fin de la liste`;
  }
}
db.exec("COMMIT");
db.close();
console.log(`kalyos-card : ${message}.`);
