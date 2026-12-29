// Essai d'un serveur Ghostline en marche, sans navigateur :
//   node smoke.mjs <url> <dossier du jeu> [pseudo]
// Vérifie la page et ses fichiers, crée un pseudo, fait un vrai tour avec un pilote automatique, l'envoie, le relit dans le
// classement et contrôle qu'un temps truqué ou un mauvais code sont refusés. Fait aussi courir deux joueurs dans un salon en
// direct (WebSocket, Node 22 ou plus). À lancer sur un serveur d'essai uniquement :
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
globalThis.Sim = Sim; // pistes.js et ligue.js s'en servent comme dans la page
const Pistes = require(path.resolve(dir, "public/pistes.js"));
const { regles: Ligue } = require(path.resolve(dir, "public/ligue.js"));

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
function drive(id, pilotAt, start = 0) {
  const track = Sim.makeTrack(id);
  const car = Sim.lancer(Sim.fixer(track, Sim.newCar(track)), start); // comme le jeu : calculs identiques partout (m: 1) ; qualité du départ : -1 moteur noyé, 0 normal, 1 bon, 2 parfait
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
  return { lap: { track: id, who: pilot.id, code: pilot.code, rules: RULES, t: car.time, r: keys, m: 1 }, time: car.time, keys };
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
assert.equal((await api("time", { ...drift.lap, t: 1000 })).status, 422, "aucun point : rien à classer");
const driftSent = await api("time", drift.lap);
assert.deepEqual([driftSent.status, driftSent.data.rank], [200, 1], `${scored}, ${points} points : ${JSON.stringify(driftSent.data)}`);

// 5. Le classement et le replay.
const board = await api("board?track=stade");
const mine = board.data.times.find((e) => e.id === sent.data.id);
assert.ok(mine && Math.abs(mine.t - time) < 0.05, "temps présent au classement");
assert.ok(!("d" in mine), "départ normal : rien de plus au classement");
assert.equal(board.data.names[pilot.id], pseudo);
assert.deepEqual((await api(`replay?track=stade&id=${sent.data.id}`)).data.r, keys);

// 6. Données personnelles : page lisible, copie et effacement réservés à qui a le code, rien ne reste au classement.
const { version, build } = (await api("version")).data;
assert.equal(version, require(path.resolve(dir, "package.json")).version, "version servie");
const legal = await (await get("confidentialite.html")).text();
for (const [, a] of legal.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"#]+)"/g)) assert.equal((await get(a)).status, 200, a);
// Un script demandé sans l'empreinte de la version (page d'avant restée ouverte) : un petit script qui recharge la page, jamais deux versions mêlées.
assert.match(await (await get("sim.js")).text(), /location\.reload/);
assert.match(await (await get(`v/${build}/sim.js`)).text(), /const Sim\b/);
const other = (await api("join", { name: `${pseudo} 2` })).data;
const theirs = { name: other.name, code: other.code };
// Un départ parfait fait gagner un peu : le temps n'est accepté qu'avec la qualité de ce départ, gardée au classement.
const quick = drive("stade", cruise(24), 2);
const perfect = { ...quick.lap, who: other.id, code: other.code, d: 2 };
assert.ok(quick.time < time, "un départ parfait est plus rapide");
assert.equal((await api("time", { ...perfect, d: undefined })).status, 422, "départ parfait non déclaré refusé");
const quickSent = await api("time", perfect);
assert.deepEqual([quickSent.status, quickSent.data.rank], [200, 1], `départ parfait, ${quick.time} s : ${JSON.stringify(quickSent.data)}`);
assert.equal((await api("board?track=stade")).data.times[0].d, 2, "qualité du départ au classement");
assert.equal((await api("export", { ...theirs, code: "AAAA-AAAA" })).status, 403);
assert.equal((await api("avis", { who: other.id, code: "AAAA-AAAA" })).status, 403);
assert.deepEqual((await api("avis", { who: other.id, code: other.code })).data, { avis: [] }, "aucun temps supprimé à annoncer");
assert.equal((await api("supprimer", { ...theirs, code: "AAAA-AAAA" })).status, 403);
const copy = (await api("export", theirs)).data;
assert.deepEqual([copy.pseudo, copy.temps.stade.length, Array.isArray(copy.temps.stade[0].r)], [other.name, 1, true]);
assert.equal(copy.temps.stade[0].d, 2);
assert.doesNotMatch(JSON.stringify(copy), /hash/);
assert.equal((await api("supprimer", theirs)).status, 200);
const after = (await api("board?track=stade")).data;
assert.ok(!after.times.some((e) => e.who === other.id) && !(other.id in after.names), "pseudo effacé du classement");
assert.ok(after.times.some((e) => e.who === pilot.id), "les autres pilotes restent");
assert.equal((await api("export", theirs)).status, 403);

// 7. Une piste dessinée par un joueur : refusée si elle enfreint les règles ou sans vrai tour, puis visible, avec son classement.
const ring = (cx, r) => Array.from({ length: 12 }, (_, i) => [Math.round(cx + r * Math.sin((i * Math.PI) / 6)), Math.round(-r * Math.cos((i * Math.PI) / 6)), 0]);
const oval = [[0, 0, 0], [30, 0, 0], [60, 0, 0], [90, 0, 0], [112, 10, 0], [122, 32, 0], [112, 54, 0], [90, 64, 0], [30, 64, 0], [-30, 64, 0], [-52, 54, 0], [-62, 32, 0], [-52, 10, 0], [-30, 0, 0]];
const drawn = Pistes.coder({ nom: `Piste <b>${pseudo}</b>`, monde: 0, tours: 1, pts: oval, poses: [] });
assert.ok(Pistes.juger(drawn), `piste d'essai jouable : ${JSON.stringify(Pistes.verifier(Pistes.lire(drawn)))}`);
const pid = Pistes.ranger(drawn);
const first = drive(pid, cruise(18));
const publish = { d: drawn, who: pilot.id, code: pilot.code, rules: RULES, t: first.time, r: first.keys, m: 1 };
assert.deepEqual((await api(`board?track=${pid}`)).data.times, [], "piste pas encore publiée : classement vide");
assert.equal((await api("time", first.lap)).status, 400, "aucun temps sur une piste inconnue du serveur");
assert.equal((await api("piste", { ...publish, d: Pistes.coder({ nom: "Trop serrée", monde: 0, tours: 1, pts: ring(0, 12), poses: [] }) })).status, 400, "piste contraire aux règles refusée");
assert.equal((await api("piste", { ...publish, d: `${drawn}A` })).status, 400, "code de piste abîmé refusé");
assert.equal((await api("piste", { ...publish, t: first.time - 3 })).status, 422, "piste sans vrai tour refusée");
assert.equal((await api("piste", { ...publish, code: "AAAA-AAAA" })).status, 403);
assert.equal((await api(`piste?id=${pid}`)).status, 404, "rien n'est gardé d'une piste refusée");
const published = await api("piste", publish);
assert.deepEqual([published.status, published.data.id], [200, pid], JSON.stringify(published.data));
assert.equal((await api("time", first.lap)).data.rank, 1, "la page envoie le tour juste après");
assert.equal((await api("piste", publish)).data.deja, true, "publier deux fois la même piste ne change rien");
const shown = (await api(`piste?id=${pid}`)).data;
assert.deepEqual([shown.d, shown.a, shown.n], [drawn, pseudo, 1]);
assert.ok((await api("pistes")).data.pistes.some((x) => x.id === pid));
assert.doesNotMatch(Pistes.lire(shown.d).nom, /[<>]/);
assert.equal((await api(`board?track=${pid}`)).data.times.length, 1);
// Un autre pilote la court plus vite, et l'auteur l'apprend.
const rival = (await api("join", { name: `${pseudo} 3` })).data;
const faster = drive(pid, cruise(23));
assert.ok(faster.time < first.time);
assert.equal((await api("time", { ...faster.lap, who: rival.id, code: rival.code })).data.rank, 1);
const hunt = (await api(`chasse?who=${pilot.id}`)).data;
assert.deepEqual([hunt.proies[0]?.c, hunt.proies[0]?.who, hunt.names[rival.id]], [pid, rival.id, rival.name]);
assert.ok(hunt.proies[0].d > 0, "doublé, avec la date");

// 8. La ligue de la semaine : un tour y compte pour la semaine en cours seulement.
const now = (await api(`ligue?who=${rival.id}`)).data;
assert.equal(now.semaine, Ligue.semaine(now.maintenant));
assert.deepEqual(now.pilotes, {}, "personne n'a encore couru pour la ligue");
const cup = Ligue.circuits(now.semaine)[0]; // le circuit de vitesse
const theRival = { who: rival.id, code: rival.code };
const run = drive(cup, cruise(22));
assert.equal((await api("time", { ...run.lap, ...theRival, ligue: Ligue.decaler(now.semaine, -1) })).status, 200, "semaine passée : le temps reste, pas la ligue");
assert.deepEqual((await api("ligue")).data.pilotes, {});
const cupLap = drive(cup, cruise(22.5));
assert.equal((await api("time", { ...cupLap.lap, ...theRival, ligue: now.semaine })).status, 200);
const league = (await api(`ligue?who=${rival.id}`)).data.pilotes[rival.id];
assert.deepEqual([league.nom, league.div, league.temps[cup]?.t], [rival.name, 0, cupLap.time]);
assert.deepEqual((await api(`replay?track=${cup}&id=${league.temps[cup].id}`)).data.r, cupLap.keys, "fantôme de la ligue");
assert.deepEqual((await api("export", { name: pseudo, code: pilot.code })).data.pistes.map((x) => x.id), [pid], "copie des données : piste");
assert.deepEqual(Object.keys((await api("export", { name: rival.name, code: rival.code })).data.ligue.semaines[now.semaine]), [cup], "copie des données : ligue");

// 9. Un auteur s'efface : sa piste reste pour celui qui a couru dessus, sans son nom ; sinon elle disparaît. Sa ligue s'efface aussi.
const author = (await api("join", { name: `${pseudo} 4` })).data;
const own = { who: author.id, code: author.code };
const pair = [2, 3].map((laps) => Pistes.coder({ nom: `Ovale ${laps}`, monde: 0, tours: laps, pts: oval, poses: [] }));
const [shared, alone] = pair.map((d) => Pistes.ranger(d));
for (const [i, id] of [shared, alone].entries()) {
  const solo = drive(id, cruise(20));
  assert.equal((await api("piste", { ...publish, ...own, d: pair[i], t: solo.time, r: solo.keys })).status, 200);
  if (id === shared) assert.equal((await api("time", { ...solo.lap, ...theRival })).data.rank, 1);
}
assert.equal((await api("time", { ...run.lap, ...own, ligue: now.semaine })).status, 409, "le tour d'un autre, touche pour touche, est refusé");
assert.equal((await api("time", { ...drive(cup, cruise(21.3)).lap, ...own, ligue: now.semaine })).status, 200);
assert.equal(Object.keys((await api("ligue")).data.pilotes).length, 2);
assert.equal((await api("supprimer", { name: author.name, code: author.code })).status, 200);
assert.equal((await api(`piste?id=${alone}`)).status, 404, "piste courue par personne d'autre : effacée avec son auteur");
assert.deepEqual([(await api(`piste?id=${shared}`)).data.a, (await api(`board?track=${shared}`)).data.times.map((e) => e.who)], ["", [rival.id]], "piste gardée sans auteur");
assert.deepEqual(Object.keys((await api("ligue")).data.pilotes), [rival.id], "effacé de la ligue");
assert.equal((await api("supprimer", { name: rival.name, code: rival.code })).status, 200); // test-install.sh ne veut retrouver que le premier pilote et ses temps
const left = (await api("pistes")).data.pistes.map((x) => x.id);
assert.ok(left.includes(pid) && !left.includes(alone), "la piste du premier pilote reste");

// 10. Un salon en direct : entrer avec le code, recevoir les nouvelles des autres, retrouver sa place après une coupure, sortir.
const direct = new URL("ws", url);
direct.protocol = url.protocol === "https:" ? "wss:" : "ws:";
async function player(hello) {
  const ws = new WebSocket(direct);
  const box = [];
  const waiting = new Set();
  ws.onmessage = (e) => {
    box.push(JSON.parse(e.data));
    for (const look of waiting) look();
  };
  const closed = new Promise((done) => (ws.onclose = (e) => done(e.code)));
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = () => no(new Error("WebSocket /ws refusé"));
  });
  const send = (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m));
  // Le premier message, déjà reçu ou à venir, qui convient
  const next = (fits, what) =>
    new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error(`salon : rien reçu pour « ${what} »`)), 5000);
      const look = () => {
        const i = box.findIndex(fits);
        if (i < 0) return;
        clearTimeout(timer);
        waiting.delete(look);
        ok(box.splice(i, 1)[0]);
      };
      waiting.add(look);
      look();
    });
  send({ t: "entrer", ...hello });
  const first = await next((m) => m.t === "ok" || m.t === "refus", "entrée");
  return { ws, send, next, closed, first };
}
const anna = await player({ creer: true });
const { code } = anna.first;
assert.match(code, /^[ACDEFGHJKLMNPRTVWXY]{5}$/);
anna.send({ t: "e", p: { n: "Anna", rg: 1, ok: 1 } });
assert.deepEqual((await anna.next((m) => m.t === "m", "écho")).p, { [anna.first.id]: { n: "Anna", rg: 1, ok: 1 } });
const boris = await player({ code });
assert.deepEqual(boris.first.pairs.map((p) => [p.id, p.etat.n, !!p.absent]), [[anna.first.id, "Anna", false], [boris.first.id, undefined, false]]);
assert.equal((await anna.next((m) => m.t === "+", "arrivée")).id, boris.first.id);
boris.send({ t: "e", p: { n: "Boris", v: [1, 2.5, -3] } });
assert.deepEqual((await anna.next((m) => m.p?.[boris.first.id], "voiture")).p[boris.first.id], { n: "Boris", v: [1, 2.5, -3] });
anna.send({ t: "e", p: { ok: null, jamais: null } }); // effacer ce qui n'existe pas ne coûte rien à personne
assert.deepEqual((await boris.next((m) => m.p?.[anna.first.id], "effacement")).p[anna.first.id], { ok: null, jamais: null });
boris.ws.close();
assert.deepEqual(await anna.next((m) => m.t === "a", "absence"), { t: "a", id: boris.first.id, a: 1 });
const back = await player({ code, refaire: true, jeton: boris.first.jeton });
assert.equal(back.first.id, boris.first.id, "même place après une coupure");
assert.deepEqual(back.first.pairs.map((p) => p.etat), [{ n: "Anna", rg: 1 }, { n: "Boris", v: [1, 2.5, -3] }]);
assert.equal((await anna.next((m) => m.t === "a", "retour")).a, 0);
const twin = await player({ code, jeton: boris.first.jeton });
assert.equal(await back.closed, 4001, "la même place ouverte ailleurs ferme la première fenêtre");
const others = await Promise.all(Array.from({ length: 6 }, () => player({ code })));
const ninth = await player({ code });
assert.deepEqual([ninth.first.t, ninth.first.code], ["refus", "complet"]);
assert.equal((await player({ code: "AAAAA" })).first.code, "inconnu");
const noisy = others.pop();
noisy.send("pas du JSON");
assert.equal(await noisy.closed, 1007);
const huge = others.pop();
huge.send("x".repeat(9000));
assert.equal(await huge.closed, 1009);
const flood = others.pop();
for (let i = 0; i < 400; i++) flood.send({ t: "e", p: { b: i } });
assert.equal(await flood.closed, 1008);
const again = await player({ code: "AAAAA", refaire: true, jeton: "x".repeat(24) });
assert.deepEqual([again.first.code, again.first.pairs.length], ["AAAAA", 1], "un salon perdu au redémarrage se recrée");
again.send({ t: "sortir" });
twin.send({ t: "sortir" });
assert.equal((await anna.next((m) => m.t === "-", "sortie")).id, boris.first.id);
for (const p of [anna, ...others]) p.send({ t: "sortir" });
await anna.closed;
const foreign = new WebSocket(direct, { headers: { origin: "https://ailleurs.example" } });
assert.equal(await new Promise((done) => ((foreign.onopen = () => done("ouvert")), (foreign.onerror = () => done("refusé")))), "refusé", "la page d'un autre site n'entre pas");
const odd = (path, headers) => fetch(new URL(path, url), { headers }).then((r) => r.status);
assert.equal(await odd("ws", {}), 404, "/ws sans WebSocket");

console.log(`smoke : ${url} répond, ${assets.length} fichiers, ${ids.length} circuits, tour de ${time.toFixed(2)} s accepté (vérifié en ${ms} ms), ${longest} en ${slow.time.toFixed(0)} s accepté, ${scored} à ${points} points accepté, piste ${pid} publiée, ligue du ${now.semaine}, salon ${code} en direct.`);
process.exit(0); // les liens d'essai encore ouverts retiendraient Node
