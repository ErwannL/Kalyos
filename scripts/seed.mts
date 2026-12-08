import { getDb } from "../src/db/client";
import { seedContent } from "../src/db/seed";

// Idempotent : ne touche pas aux jeux et pages déjà présents.
const res = await seedContent(getDb());
console.log(`Seed : ${res.games} jeu(x) et ${res.pages} page(s) ajouté(s).`);
