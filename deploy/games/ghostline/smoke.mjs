// Essai d'un serveur Ghostline en marche, sans navigateur :
//   node smoke.mjs <url> <dossier du jeu> [pseudo]
// Vérifie la page et ses fichiers, crée un pseudo, fait un vrai tour avec un pilote automatique, l'envoie, le relit dans le
// classement et contrôle qu'un temps truqué ou un mauvais code sont refusés. À lancer sur un serveur d'essai uniquement :
// il écrit un pseudo et un temps.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const [base, dir, pseudo = "Essai CI"] = process.argv.slice(2);
if (!base || !dir) {
  console.error("Usage : node smoke.mjs <url> <dossier du jeu> [pseudo]");
  process.exit(1);
}
const url = new URL(base.endsWith("/") ? base : `${base}/`);
const require = createRequire(import.meta.url);
const Sim = require(path.resolve(dir, "public/sim.js"));
const { RULES } = require(path.resolve(dir, "public/scores.js"));

const get = (p) => fetch(new URL(p, url));
async function api(p, body) {
  const res = await fetch(new URL(`api/${p}`, url), body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}

// 1. La page (mode serveur) et tous les fichiers qu'elle charge.
const page = await get("");
assert.equal(page.status, 200);
const html = await page.text();
assert.match(html, /<title>Ghostline<\/title>/);
assert.match(html, /data-server="1"/);
const assets = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
assert.ok(assets.length > 10, "la page charge ses scripts");
for (const a of assets) assert.equal((await get(a)).status, 200, a);
assert.equal((await get("server.js")).status, 404, "le code du serveur n'est pas servi");
assert.equal((await fetch(`${url.origin}//`)).status, 400, "une adresse illisible est refusée, sans arrêter le serveur");

// 2. Un pseudo : créé, puis protégé par son code.
assert.equal((await api("info")).data.ok, true);
const { status, data: pilot } = await api("join", { name: pseudo });
assert.equal(status, 200, JSON.stringify(pilot));
assert.equal((await api("join", { name: pseudo })).status, 409);
assert.equal((await api("join", { name: pseudo, code: "AAAA-AAAA" })).status, 403);
assert.equal((await api("join", { name: pseudo, code: pilot.code })).status, 200);

// 3. Tous les circuits du jeu, et les tracés au hasard, ont leur classement ; un circuit inconnu est refusé.
const ids = [...Object.keys(Sim.TRACKS), "r1", "n1", "c1", "b1"];
for (const id of ids) assert.equal((await api(`board?track=${id}`)).status, 200, `circuit ${id}`);
assert.equal((await api("board?track=inconnu")).status, 400);

// 4. Un tour par un pilote automatique, enregistré comme le fait la page : paquets [durée en pas, volant, gaz, frein à main],
// volant et gaz en seizièmes (race.js, Recorder).
const turn = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const toward = (track, car, ahead) => {
  const at = (car.idx + Math.round(ahead)) % track.N;
  return Math.atan2(track.Y[at] - car.y, track.X[at] - car.x);
};
// Suit l'axe de la route, vitesse limitée.
const cruise = (vmax) => (track, car) => [turn(toward(track, car, 6 + car.vf * 0.35) - car.h) * 2, car.vf > vmax ? 0 : 1, 0];
// Tient une glisse vers l'intérieur de chaque virage, au frein à main : de quoi marquer des points de drift.
const slide = () => {
  let side = 1;
  return (track, car) => {
    let bend = 0;
    for (let d = 5; d < 30; d += 5) bend += track.K[(car.idx + d) % track.N];
    if (Math.abs(bend) > 0.03) side = Math.sign(bend);
    const lack = side * 0.42 + (car.vf > 5 ? Math.atan2(car.vl, car.vf) : 0);
    const aim = turn(toward(track, car, 14 + car.vf * 0.4) - Math.atan2(car.vy, car.vx));
    let pedal = 1; // freine à temps pour le virage le plus serré des 130 mètres à venir
    for (let d = 0; d < 130; d += 2) if (car.vf ** 2 > 40 / Math.max(Math.abs(track.K[(car.idx + d) % track.N]), 0.002) + 33 * d) pedal = -1;
    return [aim * 4.8 + lack * 1.8, pedal, car.vf > 12 && lack * side > 0.5 ? 1 : 0];
  };
};
function drive(id, pilotAt) {
  const track = Sim.makeTrack(id);
  const car = Sim.newCar(track);
  const keys = [];
  const record = (steer, gas, brake) => {
    const n = keys.length;
    if (n && keys[n - 3] === steer && keys[n - 2] === gas && keys[n - 1] === brake) keys[n - 4]++;
    else keys.push(1, steer, gas, brake);
  };
  while (!car.done && car.t < track.max) {
    const [wheel, pedal, brake] = pilotAt(track, car);
    const steer = Math.round(Math.max(-1, Math.min(1, wheel)) * 16) | 0; // | 0 : jamais -0, que JSON ne garde pas
    const gas = pedal * 16;
    record(steer, gas, brake);
    Sim.step(track, car, steer / 16, gas / 16, true, brake);
  }
  assert.ok(car.done, `le pilote automatique finit ${id}`);
  return { lap: { track: id, who: pilot.id, code: pilot.code, rules: RULES, t: car.time, r: keys }, time: car.time, keys };
}
const { lap, time, keys } = drive("stade", cruise(24));
assert.equal((await api("time", { ...lap, t: time - 5 })).status, 422, "temps truqué refusé");
assert.equal((await api("time", { ...lap, code: "AAAA-AAAA" })).status, 403, "mauvais code refusé");
const t0 = performance.now();
const sent = await api("time", lap);
const ms = Math.round(performance.now() - t0);
assert.equal(sent.status, 200, JSON.stringify(sent.data));
assert.equal(sent.data.rank, 1);
// Le circuit le plus long, roulé lentement : le serveur doit accepter la durée que le jeu laisse au joueur.
const longest = Object.keys(Sim.TRACKS).sort((x, y) => Sim.makeTrack(y).LR - Sim.makeTrack(x).LR)[0];
const slow = drive(longest, cruise(20));
const slowSent = await api("time", slow.lap);
assert.equal(slowSent.status, 200, `${longest} en ${slow.time.toFixed(1)} s : ${JSON.stringify(slowSent.data)}`);
// Un circuit de drift au score : la clé envoyée est entre 1 et 1000 (Sim.cleDe), et un score gonflé est refusé.
const scored = Object.keys(Sim.TRACKS).find((id) => Sim.TRACKS[id].points);
const drift = drive(scored, slide());
const points = Sim.ptsDe(drift.time);
assert.ok(points > 1000, `le pilote automatique marque des points sur ${scored} : ${points}`);
assert.equal((await api("time", { ...drift.lap, t: Sim.cleDe(points * 3) })).status, 422, "score gonflé refusé");
assert.equal((await api("time", { ...drift.lap, t: 1000 })).status, 400, "aucun point : rien à classer");
const driftSent = await api("time", drift.lap);
assert.deepEqual([driftSent.status, driftSent.data.rank], [200, 1], `${scored}, ${points} points : ${JSON.stringify(driftSent.data)}`);

// 5. Le classement et le replay.
const board = await api("board?track=stade");
const mine = board.data.times.find((e) => e.id === sent.data.id);
assert.ok(mine && Math.abs(mine.t - time) < 0.05, "temps présent au classement");
assert.equal(board.data.names[pilot.id], pseudo);
assert.deepEqual((await api(`replay?track=stade&id=${sent.data.id}`)).data.r, keys);

// 6. Données personnelles : page lisible, copie et effacement réservés à qui a le code, rien ne reste au classement.
for (const p of ["confidentialite.html", "confidentialite.js"]) assert.equal((await get(p)).status, 200, p);
const other = (await api("join", { name: `${pseudo} 2` })).data;
const theirs = { name: other.name, code: other.code };
assert.equal((await api("time", { ...drive("stade", cruise(22)).lap, who: other.id, code: other.code })).status, 200);
assert.equal((await api("export", { ...theirs, code: "AAAA-AAAA" })).status, 403);
assert.equal((await api("supprimer", { ...theirs, code: "AAAA-AAAA" })).status, 403);
const copy = (await api("export", theirs)).data;
assert.deepEqual([copy.pseudo, copy.temps.stade.length, Array.isArray(copy.temps.stade[0].r)], [other.name, 1, true]);
assert.doesNotMatch(JSON.stringify(copy), /hash/);
assert.equal((await api("supprimer", theirs)).status, 200);
const after = (await api("board?track=stade")).data;
assert.ok(!after.times.some((e) => e.who === other.id) && !(other.id in after.names), "pseudo effacé du classement");
assert.ok(after.times.some((e) => e.who === pilot.id), "les autres pilotes restent");
assert.equal((await api("export", theirs)).status, 403);
console.log(`smoke : ${url} répond, ${assets.length} fichiers, ${ids.length} circuits, tour de ${time.toFixed(2)} s accepté (vérifié en ${ms} ms), ${longest} en ${slow.time.toFixed(0)} s accepté, ${scored} à ${points} points accepté.`);
