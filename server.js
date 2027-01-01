#!/usr/bin/env node
/* Serveur de « Ghostline ». Aucune dépendance : Node 18 ou plus suffit.
   Il sert le jeu et range des données (pseudos, temps, replays) ; les courses tournent chez les joueurs.
   Les salons entre amis passent par un WebSocket (/ws) : le serveur relaie l'état de chacun, rien de plus.
   Chaque temps reçu est rejoué ici avant d'être accepté.

   Données : DATA/pilotes/<id>.json et DATA/temps/<circuit>/<id>.json, un petit fichier par pilote et par circuit. La ligue : DATA/ligue (voir ligue.js).
   DATA/regles.json : changements de règle déjà appliqués aux anciens temps.
   Pistes dessinées par les joueurs : DATA/pistes/<id>.json. L'identifiant est calculé sur la piste, elle ne change donc jamais. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib'), { Worker, isMainThread, parentPort } = require('worker_threads');
const PUBLIC = path.join(__dirname, 'public'), DATA = path.resolve(process.env.DATA || path.join(__dirname, 'data')), PORT = +(process.env.PORT || 8080), HOST = process.env.HOST || '0.0.0.0', PROXY = process.env.TRUST_PROXY === '1';
globalThis.Sim = require(path.join(PUBLIC, 'sim.js')); const Race = require(path.join(PUBLIC, 'race.js')), Chasse = require(path.join(PUBLIC, 'chasse.js')), { Scores, RULES, MURS } = require(path.join(PUBLIC, 'scores.js')), Ligue = require(path.join(PUBLIC, 'ligue.js')), Pistes = require(path.join(PUBLIC, 'pistes.js'));
// Tailles de cerveau acceptées : première génération, première génération avec frein à main, deuxième génération
const CERVEAUX = new Set([Sim.NW, Sim.NW + Sim.NH + 1, Sim.NW2]);
const commande = process.argv[2] || '';
if (!isMainThread) return arbitre(); // ce même fichier sert aussi d'arbitre, dans son propre fil (voir plus bas)
const TOP_BOARD = 200, MAX_BODY = 900e3, MAX_TOUCHES = 192000 /* le plus long circuit dure 713 s au plus : 60 changements par seconde, 4 nombres chacun */, DISQUE = +(process.env.DISQUE_MO || 2000) * 1e6, log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- version ----------
   Le numéro vient de package.json, l'empreinte de la page construite par build.py. Les fichiers du jeu ont une adresse propre à chaque version. */
const VERSION = (() => { try { return String(JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version); } catch { return '0.0.0'; } })();
const BUILD = (fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').match(/<html[^>]* data-build="([\w.-]+)"/) || [])[1] || '';

/* ---------- données ---------- */
// L'identifiant (lettres de tout alphabet) devient un nom de fichier sûr
const file = id => Buffer.from(id).toString('hex') + '.json', DP = path.join(DATA, 'pilotes'), DT = path.join(DATA, 'temps'), DC = path.join(DATA, 'pistes');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('Fichier illisible, ignoré :', f, e.message); return null; } };
// Écriture complète ou pas du tout, même si la machine s'arrête au milieu
let place = 0; const taille = f => { try { return fs.statSync(f).size; } catch { return 0; } };
function write(f, v) {
  const b = Buffer.from(JSON.stringify(v)), avant = taille(f); if (place - avant + b.length > DISQUE) { log('Données pleines : augmente DISQUE_MO ou fais du ménage'); throw new Refus(507, 'Le serveur n\'a plus de place pour ranger ce temps.'); }
  const t = f + '.' + process.pid + '.tmp';
  try { fs.mkdirSync(path.dirname(f), { recursive: true }); const d = fs.openSync(t, 'w', 0o640); try { fs.writeFileSync(d, b); fs.fsyncSync(d); } finally { fs.closeSync(d); } fs.renameSync(t, f); }
  catch (e) { try { fs.rmSync(t, { force: true }); } catch { /* disque en panne */ } if (!['ENOSPC', 'EDQUOT', 'EROFS', 'EIO'].includes(e.code)) throw e; log('Écriture impossible :', f, e.message); throw new Refus(507, 'Le serveur ne peut rien ranger en ce moment, on réessaiera.'); }
  place += b.length - avant;
}
const tempsSur = (e, who) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.who === 'string' && (!who || e.who === who) && Number.isFinite(e.t);
// Les temps d'un pilote sur un circuit. Un fichier abîmé est mis de côté, jamais écrasé : l'administrateur peut le reprendre
function lireTemps(f) {
  const L = read(f); if (L === null && !fs.existsSync(f)) return []; const bon = Array.isArray(L) ? L.filter((e, i) => tempsSur(e, L[0]?.who)) : []; if (Array.isArray(L) && bon.length === L.length) return bon;
  if (!commande) try { fs.copyFileSync(f, f + '.abime'); log('Temps abîmés, copie gardée :', f + '.abime', `(${bon.length} temps repris)`); } catch (e) { log('Copie impossible', e.message); } return bon;
}
const pistes = new Map(), PISTES_MAX = +(process.env.PISTES || 5000), PISTES_PILOTE = 100; // pistes gardées en tout, et par pilote
const pilots = new Map(), boards = new Map(), strip = ({ r, w, ...e }) => e, sha = s => crypto.createHash('sha256').update(s).digest('hex');
function boot() {
  fs.mkdirSync(DP, { recursive: true }); fs.mkdirSync(DT, { recursive: true }); let n = 0;
  const lister = d => { let L = []; try { L = fs.readdirSync(d); } catch (e) { log('Dossier illisible, ignoré :', d, e.message); } return L.filter(f => { if (!commande && /\.\d+\.tmp$/.test(f)) try { fs.rmSync(path.join(d, f), { force: true }); } catch { /* sans importance */ } return f.endsWith('.json'); }); }; // reste d'une écriture coupée : effacé
  for (const f of lister(DP)) {
    const q = path.join(DP, f), p = read(q), id = Buffer.from(f.slice(0, -5), 'hex').toString(); place += taille(q);
    if (p && p.id === id && typeof p.name === 'string' && /^[0-9a-f]{64}$/.test(p.hash)) pilots.set(id, p);
    else if (id && file(id) === f) { log('Pseudo au fichier abîmé, réservé :', id, '(nouveau-code le répare)'); pilots.set(id, { id, name: id, hash: '', date: 0 }); } // surtout pas libre : un autre prendrait ses temps
  }
  fs.mkdirSync(DC, { recursive: true }); for (const f of lister(DC)) { const q = path.join(DC, f), p = read(q), id = f.slice(0, -5), plan = p && Pistes.lire(p.d); place += taille(q); if (p?.par && !p.who) { p.who = p.par; delete p.par; } /* pistes rangées par le serveur de Kalyos */ if (plan && Pistes.idDe(p.d) === id) { Pistes.ranger(p.d, plan); pistes.set(id, p); } else log('Piste illisible, ignorée :', f); } // avant les temps : un temps sans sa piste ne sert à rien
  for (const t of fs.readdirSync(DT)) if (TRACK.test(t) || pistes.has(t)) { const B = new Map(); for (const f of lister(path.join(DT, t))) { const q = path.join(DT, t, f), L = lireTemps(q); place += taille(q); if (L.length && file(L[0].who) === f) { B.set(L[0].who, L.map(strip)); n += L.length; } } boards.set(t, B); }
  for (const id of pilots.keys()) sosies.add(sosie(id)); ligue.boot(); log(`${pilots.size} pilotes, ${n} temps, ${pistes.size} pistes de joueurs dans ${DATA}`);
}
// La ligue de la semaine : ses temps sont rangés à part, dans DATA/ligue (voir ligue.js)
const ligue = Ligue.serveur({ dossier: path.join(DATA, 'ligue'), lire: read, ecrire: write, compter: (f, n = 1) => { place += n * taille(f); }, nomDe: id => pilots.get(id)?.name, log, fiches: require(path.join(PUBLIC, 'fiches.js')) });
const TRACK = new RegExp(`^(${Object.keys(Sim.TRACKS).join('|')}|[rncb][1-9]\\d{0,3})$`), circuit = t => { if (typeof t !== 'string' || !TRACK.test(t) && !pistes.has(t)) throw new Refus(400, 'Circuit inconnu.'); return t; };

/* ---------- l'arbitre : construire un circuit et rejouer un tour prend jusqu'à une demi-seconde ----------
   Il travaille donc dans un fil à part, un tour à la fois : pendant ce temps, les salons et les pages ne ralentissent pas. */
function arbitre() {
  const tracks = new Map(), track = id => { let t = tracks.get(id); if (t) tracks.delete(id); else t = Sim.makeTrack(id); tracks.set(id, t); if (tracks.size > 12) { const o = tracks.keys().next().value; tracks.delete(o); Sim.forget(o); } return t; };
  parentPort.on('message', ({ n, id, e, piste, murs }) => {
    let o; try { if (piste) Sim.PISTES[id] = piste; if (murs) return parentPort.postMessage({ n, o: { murs: Race.murs(track(id), e) } });
      const T = track(id), pas = e.r ? e.r.reduce((a, v, i) => i % 4 ? a : a + v, 0) : 0;
      // au score, `t` est une clé entre 1 et 1000 (Sim.cleDe) ; ailleurs, un temps en secondes
      if (!(T.points ? e.t >= 1 && e.t <= 1000 : e.t > 5 && e.t < T.max)) o = { status: 400, msg: 'Temps impossible.' };
      else if (pas * Sim.DT > T.max + 1) o = { status: 400, msg: 'Replay illisible.' };
      // tolérance pour les pages d'avant la version 8.1 : deux navigateurs peuvent arrondir un calcul autrement, sans que ce soit de la triche
      // une page restée ouverte avant la 9.8 compte encore le temps que les murs rendaient (R.mange) : le tour est bon, son temps est corrigé
      else { const R = Race.run(T, e); o = !R.time || Math.min(Math.abs(R.time - e.t), Race.rendTemps(T) ? Math.abs(R.time - R.mange - e.t) : 9) > .05 ? { status: 422, msg: 'Ce tour rejoué ne donne pas ce temps.' } : { time: R.time, bonus: R.bonus }; }
    } catch (x) { o = { status: 500, msg: 'Erreur du serveur.', pile: x.stack }; } parentPort.postMessage({ n, o });
  });
}
const FILE = 60, PATIENCE = 15e3; let juge = null, numero = 0; const attente = new Map(); // tours en attente ; au-delà, le jeu réessaie plus tard
function embaucher() {
  const w = juge = new Worker(__filename), fin = () => { if (juge !== w) return; juge = null; for (const a of [...attente.values()]) a({ status: 503, msg: 'Le serveur est occupé, réessaie dans un instant.' }); attente.clear(); };
  w.unref(); w.on('message', ({ n, o }) => attente.get(n)?.(o)); w.on('error', e => { log('Arbitre', e.stack); fin(); }); w.on('exit', fin); return w;
}
async function rejouer(id, e, murs) {
  if (attente.size >= FILE) throw new Refus(503, 'Le serveur est occupé, réessaie dans un instant.'); const n = ++numero, w = juge || embaucher();
  // une montre par tour, lancée quand il passe devant : attendre derrière un autre ne compte pas
  const o = await new Promise(ok => { const q = rendu => { clearTimeout(q.garde); attente.delete(n); ok(rendu); attente.values().next().value?.partir(); }; q.partir = () => { q.garde ||= setTimeout(() => { log('Rejeu trop long, abandonné :', id); q({ status: 422, msg: 'Ce tour est trop long à vérifier.' }); w.terminate(); }, PATIENCE); }; attente.set(n, q); if (attente.size === 1) q.partir(); w.postMessage({ n, id, e, murs, piste: Sim.PISTES[id] }); });
  if (o.pile) log('Arbitre', o.pile); if (o.status) throw new Refus(o.status, o.msg); return o;
}

/* Une seule fois, à la mise à jour 9.9 : supprime les anciens temps gonflés par les murs (voir Race.murs ; ou les corrige, voir MURS dans scores.js), y compris ceux que la 9.8 avait recalculés (t0).
   Les autres temps ne bougent pas. Chaque pilote concerné garde la liste de ses temps supprimés dans son fichier (avis), pour que la page le prévienne.
   Les temps des IA sont recalculés et gardés : ce sont des adversaires. Dans le fil de l'arbitre, un tour à la fois.
   Arrêté en route, il reprend au démarrage suivant. DATA/regles.json : murs 1, recalculés par la 9.8 ; murs 2, supprimés. */
async function supprimerMurs() {
  const f = path.join(DATA, 'regles.json'), R = read(f) || {}; if (R.murs >= 2) return; let n = 0, ratees = 0; const prevenus = new Set(), corr = MURS === 'corriger';
  // Copie de sécurité d'abord : DATA/avant-murs garde les temps, les pistes et la ligue tels qu'ils étaient. Celle de la 9.8 est gardée. Sans copie, on ne touche à rien.
  const copie = path.join(DATA, 'avant-murs'), tmp = copie + '.tmp';
  if (!fs.existsSync(copie)) { await fs.promises.rm(tmp, { recursive: true, force: true }); await fs.promises.mkdir(tmp, { recursive: true }); for (const d of ['temps', 'pistes', 'ligue']) if (fs.existsSync(path.join(DATA, d))) await fs.promises.cp(path.join(DATA, d), path.join(tmp, d), { recursive: true }); await fs.promises.rename(tmp, copie); }
  // Rend { t, b } sans les murs, ou null si ce temps n'en profitait pas
  const revoir = async (t, e) => { if (e.t0) return { t: e.t, b: e.b }; for (let k = 0; k < 3; k++) { while (attente.size > 5) await new Promise(ok => setTimeout(ok, 500)); try { return (await rejouer(t, e, true)).murs; } catch (x) { if (x.status !== 503) break; await new Promise(ok => setTimeout(ok, 1000)); } } ratees++; return null; };
  // Noté avant la suppression : coupé entre les deux, le temps est encore là au démarrage suivant, et l'identifiant évite de le noter deux fois
  const noter = (who, L) => { const p = pilots.get(who); if (!p || !p.hash) return; const A = Array.isArray(p.avis) ? p.avis : [], N = L.filter(x => !A.some(a => a.id === x.id)); if (!N.length) return; const q = { ...p, avis: [...A, ...N] }; write(path.join(DP, file(who)), q); pilots.set(who, q); prevenus.add(who); };
  for (const t of [...boards.keys()]) {
    const o = Sim.TRACKS[t]; if (!boards.has(t) || o && (!o.drift || o.points)) continue;
    for (const who of [...boards.get(t).keys()]) {
      const q = path.join(DT, t, file(who)), C = new Map(); for (const e of lireTemps(q)) if ((e.r || e.w) && !e.dit) { const x = await revoir(t, e); if (x) C.set(e.id, x); } if (!C.size || !boards.has(t) /* piste effacée entre-temps */) continue;
      const garde = [], partis = []; for (const e of lireTemps(q)) { // relu : un temps a pu arriver entre-temps
        const x = C.get(e.id); if (!x) { garde.push(e); continue; } const avant = e.t0 || e.t, p = pistes.get(t);
        if (p && p.who === who && p.t === e.t && p.t !== x.t) { p.t = x.t; write(path.join(DC, t + '.json'), p); } // temps de l'auteur : le même tour sans les murs, la piste reste jouable
        if (who !== 'ia' && x.t - avant > SEUIL) { partis.push({ id: e.id, c: t, t: avant, ...(corr ? { n: x.t } : {}) }); if (corr) garde.push({ ...e, t0: avant, t: x.t, b: x.b, dit: 1 }); } else garde.push({ ...e, t0: avant, t: x.t, b: x.b });
      }
      if (partis.length) noter(who, partis); n += partis.length; garde.sort((a, b) => a.t - b.t || a.date - b.date);
      if (garde.length) { write(q, garde); boards.get(t).set(who, garde.map(strip)); } else { place -= taille(q); fs.rmSync(q, { force: true }); boards.get(t).delete(who); }
    }
  }
  for (const { track, who, e } of ligue.aRevoir()) { if (e.dit) continue; const x = await revoir(track, e), avant = e.t0 || e.t; if (x && x.t - avant > SEUIL) { noter(who, [{ id: e.id, c: track, t: avant, ...(corr ? { n: x.t } : {}) }]); if (corr) ligue.corriger(track, who, e.id, x); else ligue.retirer(track, who, e.id); } }
  if (!ratees) write(f, { ...R, murs: 2, le: Date.now() }); log(`Règle des murs : ${n} anciens temps ${corr ? 'corrigés' : 'supprimés'}, ${prevenus.size} pilotes à prévenir${ratees ? `, ${ratees} à revoir au prochain démarrage` : ''}`);
}
/* La copie d'avant la suppression ne reste pas pour toujours : effacée 30 jours après (regles.json : le), vérifié au démarrage puis une fois par jour. Jamais tant que la suppression n'est pas finie.
   Renommée d'abord : une copie à moitié effacée n'est jamais prise pour la vraie. */
const GARDE = 30 * 864e5;
async function finirCopie() {
  const f = path.join(DATA, 'regles.json'), R = read(f), C = path.join(DATA, 'avant-murs'), fin = C + '.fin', jeter = d => fs.promises.rm(d, { recursive: true, force: true, maxRetries: 3 });
  await jeter(fin); if (!(R?.murs >= 2) || !fs.existsSync(C)) return; const t = Date.now();
  if (!Number.isFinite(R.le) || R.le > t) { write(f, { ...R, le: t }); return; } // passé par la 9.9.0, sans date, ou horloge reculée : on compte à partir d'aujourd'hui
  if (t - R.le < GARDE) return; fs.renameSync(C, fin); await jeter(fin); log('Copie de sécurité avant-murs effacée, 30 jours après la suppression');
}
let triFini = false; // avant la fin, les avis ne partent pas : le joueur reçoit un seul message, complet
const SEUIL = .0005; // sous un demi-millième, l'écart ne se voit pas : le temps reste

/* ---------- API ---------- */
class Refus extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const buckets = new Map(); setInterval(() => buckets.clear(), 60e3).unref();
function limit(ip, what, max) { const k = what + ip, n = (buckets.get(k) || 0) + 1; buckets.set(k, n); if (n > max) throw new Refus(429, 'Trop de demandes, réessaie dans une minute.'); }
const texte = v => typeof v === 'string' ? v : '';
const same = (p, code) => typeof code === 'string' && !!p.hash && crypto.timingSafeEqual(Buffer.from(sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))), Buffer.from(p.hash));
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', newCode = () => Array.from(crypto.randomBytes(8), b => ABC[b % 32]).join('').replace(/^(.{4})/, '$1-');
// Des lettres grecques ou cyrilliques dessinées comme les nôtres : « Аlba » ne peut pas se faire passer pour « Alba »
const PAREIL = Object.fromEntries([...'аaеeоoрpсcуyхxіiјjѕsԁdһhԛqԝwɡgαaοoρpνvιiκkτtυuχxηnωwкkмmтtвbнhոnօoսu'].reduce((L, c, i, A) => i % 2 ? L : [...L, [c, A[i + 1]]], [])), sosie = id => [...id].map(c => PAREIL[c] || c).join(''), sosies = new Set();
// Compte effacé pendant que son tour était rejoué : on ne range plus rien à ce nom
function parti(p) { if (pilots.get(p.id)?.hash !== p.hash) throw new Refus(403, 'Ce pseudo vient d\'être effacé.'); }
// Un tour envoyé par un joueur : ses commandes, la qualité du départ, et la façon de calculer
function touches(e, r, d, m) {
  if (!Array.isArray(r) || !r.length || r.length % 4 || r.length > MAX_TOUCHES || !r.every((v, i) => Number.isInteger(v) && (i % 4 === 0 ? v > 0 && v < 13000 : i % 4 === 3 ? v === 0 || v === 1 : Math.abs(v) <= 16))) throw new Refus(400, 'Replay illisible.'); e.r = r;
  if (d != null) { if (!Number.isInteger(d) || d < -1 || d > 2) throw new Refus(400, 'Départ illisible.'); if (d) e.d = d; } // -1, 1 ou 2 ; rien pour un départ normal
  if (m != null) { if (m !== 1) throw new Refus(400, 'Replay illisible.'); e.m = 1; }
}
// Le pilote qui demande quelque chose sur ses données : pseudo et code obligatoires
function proprio(b, ip) { limit(ip, 'compte', 12); const p = pilots.get(Scores.key(texte(b.name).slice(0, 200))); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.'); return p; }
const oter = f => { if (!fs.existsSync(f)) return; place -= taille(f); fs.rmSync(f, { force: true }); }, dossiers = d => { try { return fs.readdirSync(d); } catch { return []; } };
/* Efface un pilote : son compte, ses temps, sa ligue, et ses pistes que personne d'autre n'a courues, et les pistes déjà sans auteur dont il était le dernier pilote. Les IA et les autres pistes restent, sans son nom. La copie de sécurité est nettoyée pareil. */
function effacer(id) {
  const couru = c => boards.get(c)?.has(id), autres = c => [...boards.get(c)?.keys() || []].some(w => w !== 'ia' && w !== id), vides = [...pistes].filter(([c, p]) => !autres(c) && (p.who === id || !p.who && couru(c))).map(x => x[0]);
  for (const t of boards.keys()) {
    oter(path.join(DT, t, file(id))); boards.get(t).delete(id);
    const f = path.join(DT, t, file('ia')), L = lireTemps(f); if (L.some(e => e.by === id)) { for (const e of L) if (e.by === id) delete e.by; write(f, L); boards.get(t).set('ia', L.map(strip)); }
  }
  for (const c of vides) retirer(c); for (const [c, p] of pistes) if (p.who === id) { delete p.who; write(path.join(DC, c + '.json'), p); }
  ligue.oublier(id); oter(path.join(DP, file(id))); pilots.delete(id); sosies.clear(); for (const p of pilots.keys()) sosies.add(sosie(p));
  const sans = f => { for (const x of ['', '.abime']) fs.rmSync(f + x, { force: true }); }; for (const t of dossiers(DT)) sans(path.join(DT, t, file(id)));
  for (const V of ['avant-murs', 'avant-murs.tmp'].map(d => path.join(DATA, d)).filter(d => fs.existsSync(d))) {
    for (const t of dossiers(path.join(V, 'temps'))) { sans(path.join(V, 'temps', t, file(id))); const f = path.join(V, 'temps', t, file('ia')), L = read(f); if (Array.isArray(L) && L.some(e => e?.by === id)) { for (const e of L) if (e?.by === id) delete e.by; write(f, L); } }
    for (const f of dossiers(path.join(V, 'pistes'))) { const q = path.join(V, 'pistes', f), p = read(q), parti = vides.includes(f.slice(0, -5)); if (!parti && p?.who !== id && p?.par !== id) continue; if (parti || !pistes.has(f.slice(0, -5))) { sans(q); fs.rmSync(path.join(V, 'temps', f.slice(0, -5)), { recursive: true, force: true }); } else { delete p.who; delete p.par; write(q, p); } }
    sans(path.join(V, 'ligue/pilotes', file(id))); for (const s of dossiers(path.join(V, 'ligue/semaines'))) sans(path.join(V, 'ligue/semaines', s, file(id)));
  }
}
function retirer(c) { for (const f of dossiers(path.join(DT, c))) oter(path.join(DT, c, f)); fs.rmSync(path.join(DT, c), { recursive: true, force: true }); oter(path.join(DC, c + '.json')); pistes.delete(c); boards.delete(c); delete Sim.PISTES[c]; }
const nomPilote = id => pilots.get(id)?.name || '', vuePiste = (id, p) => ({ id, d: p.d, a: nomPilote(p.who), t: p.t, date: p.date, n: [...(boards.get(id) || new Map()).keys()].filter(w => w !== 'ia').length });
const API = {
  'GET version': () => ({ version: VERSION, build: BUILD, enCourse: [...salons.values()].filter(joue).length }),
  'GET info': () => ({ ok: true, rules: RULES, pilotes: pilots.size, salons: salons.size }),
  // Crée un pseudo, ou le reprend avec son code
  'POST join'(q, b, ip) {
    b.name = texte(b.name).slice(0, 200); const bad = Scores.nameError(b.name); if (bad) throw new Refus(400, bad); limit(ip, 'join', 12); const name = Scores.clean(b.name), id = Scores.key(name), p = pilots.get(id);
    if (p && !p.hash) throw new Refus(409, 'Le fichier de ce pseudo est abîmé sur le serveur. Son administrateur peut te donner un nouveau code.', 'pris');
    if (p) { if (!b.code) throw new Refus(409, 'Ce pseudo est déjà pris. Si c\'est le tien, entre son code.', 'pris'); if (!same(p, b.code)) throw new Refus(403, 'Ce code ne correspond pas à ce pseudo.', 'pris'); return { id, name: p.name, code: b.code }; }
    if (sosies.has(sosie(id))) throw new Refus(409, 'Ce pseudo ressemble trop à celui d\'un autre pilote.', 'pris');
    const code = newCode(), n = { id, name, hash: sha(code.replace('-', '')), date: Date.now() }; write(path.join(DP, file(id)), n); pilots.set(id, n); sosies.add(sosie(id)); return { id, name, code };
  },
  // Les meilleurs temps du circuit, plus ceux des pilotes demandés
  'GET board'(q) {
    if (Pistes.est(q.get('track')) && !pistes.has(q.get('track'))) return { times: [], names: {} }; // piste reçue par un code, pas encore arrivée ici
    const t = circuit(q.get('track')), B = boards.get(t) || new Map(), who = new Set((q.get('who') || '').split(',').slice(0, 8)), rows = [...B.values()].flat().sort((a, c) => a.t - c.t);
    const firsts = new Set([...B.values()].map(L => L[0]).sort((a, c) => a.t - c.t).slice(0, TOP_BOARD)), times = rows.filter((e, i) => i < TOP_BOARD || firsts.has(e) || e.who === 'ia' || who.has(e.who)), names = {}; for (const e of times) for (const k of [e.who, e.by]) if (pilots.has(k)) names[k] = pilots.get(k).name; return { times, names };
  },
  // Temps supprimés d'un pilote par un changement de règle, tant qu'il ne les a pas vus (avis.js). vu : ceux qu'il vient de lire
  'POST avis'(q, b, ip) {
    limit(ip, 'avis', 60); let p = pilots.get(texte(b.who)); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.'); const A = Array.isArray(p.avis) ? p.avis : [], V = Array.isArray(b.vu) ? b.vu.slice(0, 5000) : [], L = A.filter(a => !V.includes(a.id));
    if (L.length < A.length) { const { avis, ...n } = p; p = L.length ? { ...n, avis: L } : n; write(path.join(DP, file(p.id)), p); pilots.set(p.id, p); } return { avis: triFini ? L : [] };
  },
  // La chasse aux potes : les pilotes passés devant celui-ci, et sur chaque circuit celui qui est juste devant lui (chasse.js)
  'GET chasse'(q, b, ip) {
    limit(ip, 'chasse', 60); const id = texte(q.get('who')); if (!pilots.has(id)) return { proies: [], names: {} }; const T = []; for (const [t, B] of boards) if (B.has(id)) T.push([t, Object.fromEntries(B)]);
    const proies = Chasse.calculer(T, id).filter(p => pilots.has(p.who)), names = {}; for (const p of proies) names[p.who] = pilots.get(p.who).name; return { proies, names };
  },
  'GET replay'(q) {
    const t = circuit(q.get('track')), id = q.get('id'); for (const [who, L] of boards.get(t) || []) if (L.some(e => e.id === id)) { const e = (read(path.join(DT, t, file(who))) || []).find(x => x.id === id); if (e) return e.r ? { r: e.r, d: e.d, m: e.m } : { w: e.w }; } const l = ligue.replay(t, id); if (l) return l; throw new Refus(404, 'Ce temps n\'existe plus.');
  },
  'GET ligue': q => ligue.etat((q.get('who') || '').split(',')),
  // Données personnelles : copie complète, ou effacement (page confidentialite.html)
  'POST export'(q, b, ip) {
    const p = proprio(b, ip), temps = {}, ia = {}; for (const t of boards.keys()) { const L = lireTemps(path.join(DT, t, file(p.id))), A = lireTemps(path.join(DT, t, file('ia'))).filter(e => e.by === p.id); if (L.length) temps[t] = L; if (A.length) ia[t] = A; }
    return { jeu: 'Ghostline', pseudo: p.name, creation: new Date(p.date).toISOString(), ...(p.avis ? { avis: p.avis } : {}), temps, ia, pistes: [...pistes].filter(x => x[1].who === p.id).map(([id, x]) => ({ id, ...x })), ligue: ligue.donnees(p.id) };
  },
  'POST supprimer'(q, b, ip) { effacer(proprio(b, ip).id); return { ok: true }; },
  // Pistes des joueurs : une seule par son code, ou les dernières publiées
  'GET piste'(q, b, ip) { limit(ip, 'cherche', 60); const id = q.get('id'), p = pistes.get(id); if (!p) throw new Refus(404, 'Aucune piste avec ce code. Vérifie les signes.', 'inconnu'); return vuePiste(id, p); },
  'GET pistes': () => ({ pistes: [...pistes].sort((a, c) => c[1].date - a[1].date).slice(0, 60).map(x => vuePiste(...x)) }),
  // Publier : la piste respecte les règles, et le tour envoyé avec prouve qu'on peut la finir
  async 'POST piste'(q, b, ip) {
    limit(ip, 'piste', 10); if (b.rules !== RULES) throw new Refus(409, 'La page est trop vieille : recharge-la.'); const p = pilots.get(texte(b.who)); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.');
    const plan = Pistes.juger(b.d); if (!plan) throw new Refus(400, 'Cette piste n\'est pas jouable.'); const id = Pistes.idDe(b.d); if (pistes.has(id)) return { id, deja: true };
    if (pistes.size >= PISTES_MAX) throw new Refus(507, 'Le serveur garde déjà le maximum de pistes.'); if ([...pistes.values()].filter(x => x.who === p.id).length >= PISTES_PILOTE) throw new Refus(409, `Tu as déjà publié ${PISTES_PILOTE} pistes, c'est le maximum.`, 'complet');
    const e = { t: b.t }; if (typeof e.t !== 'number' || !(e.t >= 1 && e.t <= 5000)) throw new Refus(400, 'Temps impossible.'); touches(e, b.r, b.dep, b.m);
    Pistes.ranger(b.d, plan); let R; try { R = await rejouer(id, e); } catch (x) { if (!pistes.has(id)) delete Sim.PISTES[id]; throw x; } parti(p); if (pistes.has(id)) return { id, deja: true };
    const n = { d: b.d, who: p.id, t: R.time, date: Date.now() }; write(path.join(DC, id + '.json'), n); pistes.set(id, n); return { id };
  },
  // Un temps : on le rejoue, et c'est le résultat du serveur qui compte
  async 'POST time'(q, b, ip) {
    limit(ip, 'time', 60); circuit(b.track); if (b.rules !== RULES) throw new Refus(409, 'La page est trop vieille : recharge-la.');
    const ia = b.who === 'ia', p = pilots.get(texte(ia ? b.by : b.who)); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.');
    const e = { t: b.t }; if (typeof e.t !== 'number' || !(e.t >= 1 && e.t <= 5000)) throw new Refus(400, 'Temps impossible.');
    if (ia) { let w; try { w = Race.f32(texte(b.w)); } catch { w = []; } if (!CERVEAUX.has(w.length) || !w.every(Number.isFinite)) throw new Refus(400, 'IA illisible.'); e.w = b.w; }
    else touches(e, b.r, b.d, b.m); // tour fait avec les calculs identiques partout (Sim.fixer) ; rien pour une vieille page
    const R = await rejouer(b.track, e); parti(p); circuit(b.track);
    // les tours des autres se téléchargent, pour servir de fantômes : le même tour, touche pour touche, n'entre pas sous un second nom
    if (!ia) for (const [who, L] of boards.get(b.track) || []) if (who !== 'ia' && who !== p.id) for (const o of L) if (o.t === R.time) { const x = (read(path.join(DT, b.track, file(who))) || []).find(y => y.id === o.id); if (x?.r?.length === e.r.length && x.r.every((v, i) => v === e.r[i])) throw new Refus(409, 'Ce tour est déjà au classement sous un autre nom.', 'copie'); }
    const f = path.join(DT, b.track, file(ia ? 'ia' : p.id)), L = lireTemps(f), n = { id: crypto.randomBytes(9).toString('base64url'), who: ia ? 'ia' : p.id, t: R.time, b: R.bonus || 0, date: Date.now(), rules: RULES, ...(ia ? { gen: Math.max(1, Math.min(1e7, b.gen | 0)), by: p.id, w: e.w } : { r: e.r, ...(e.d ? { d: e.d } : {}), ...(e.m ? { m: 1 } : {}) }) };
    if (!ia && b.ligue) ligue.poser(b.track, n, b.ligue, L); // il peut compter dans la ligue sans entrer dans le top 10 du pilote
    if (L.some(o => o.t === n.t)) return { rank: 0 }; const rank = Scores.insert(L, n); if (rank) { write(f, L); if (!boards.has(b.track)) boards.set(b.track, new Map()); boards.get(b.track).set(n.who, L.map(strip)); } return { rank, id: n.id };
  },
};

/* ---------- salons entre amis : WebSocket (RFC 6455), sans dépendance ----------
   Le serveur ne connaît rien aux courses : c'est une « salle à états ». Chaque joueur publie un petit objet, les autres le reçoivent.
   Rien n'est écrit sur le disque ; un salon vide disparaît tout seul.
   Client vers serveur : { t: 'entrer', code, creer, refaire, jeton }, { t: 'e', p: { champ: valeur ou null } }, { t: 'sortir' }.
   Serveur vers client : { t: 'ok', id, code, jeton, pairs }, { t: 'm', p: { id: champs changés } }, { t: '+', id }, { t: '-', id }, { t: 'a', id, a }, { t: 'refus', code, msg }. */
const SALLE = {
  places: 8, etat: 4096, message: 8192, champs: 24,                            // joueurs par salon, octets d'un état, octets d'un message, champs d'un état
  salons: +(process.env.SALONS || 400), liens: +(process.env.LIENS || 2000), parIp: +(process.env.LIENS_PAR_IP || 40),
  debit: 45, reserve: 120, octets: 24e3, avance: 96e3,                         // messages par seconde, avance permise ; octets par seconde (un pilote en envoie 3 000), avance permise
  retour: 150e3, vide: 180e3, vie: 12 * 3600e3,                                  // place gardée après une coupure, salon vide, durée maximale (ms)
  ping: 5e3, muet: 25e3, envoi: 25, bouchon: 256e3,                            // rythme des pings, silence toléré, envois groupés (ms), file d'attente maximale d'un lien lent
};
const LETTRES = 'ACDEFGHJKLMNPRTVWXY', CODE = new RegExp(`^[${LETTRES}]{5}$`), CHAMP = /^[a-z][a-zA-Z0-9]{0,11}$/; // ni I, O, Q, U, B, S, Z : rien à confondre
let arret = false; // le serveur s'arrête : personne n'annonce l'absence des autres, tout le monde va revenir
const salons = new Map(), liens = new Set(), ipLiens = new Map(), hasard = n => crypto.randomBytes(n).toString('base64url');
const codeLibre = () => { for (let k = 0; k < 50; k++) { const c = Array.from({ length: 5 }, () => LETTRES[crypto.randomInt(LETTRES.length)]).join(''); if (!salons.has(c)) return c; } throw new Refus(503, 'Trop de salons ouverts.', 'plein'); };

// Une trame envoyée par le serveur : jamais masquée, jamais découpée
function trame(op, d) {
  const n = d.length, h = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : Buffer.alloc(10);
  if (n >= 65536) { h[0] = 128 | op; h[1] = 127; h.writeUInt32BE(n, 6); } return Buffer.concat([h, d]);
}
class Coupe extends Error { constructor(code, msg) { super(msg); this.code = code; } }

class Lien {
  constructor(so, ip) {
    this.so = so; this.ip = ip; this.tampon = Buffer.alloc(0); this.morceaux = null; this.taille = 0; this.op = 0; this.vu = this.ne = Date.now(); this.jetons = SALLE.reserve; this.poids = SALLE.avance; this.quand = Date.now(); this.ferme = false; this.salon = null; this.membre = null;
    liens.add(this); ipLiens.set(ip, (ipLiens.get(ip) || 0) + 1);
    so.on('data', d => { try { this.recevoir(d); } catch (e) { if (!(e instanceof Coupe)) log('Salon', e.stack); this.fermer(e instanceof Coupe ? e.code : 1011, e instanceof Coupe ? e.message : 'erreur'); } });
    so.on('error', () => this.fini()); so.on('close', () => this.fini()); so.on('end', () => { so.destroy(); this.fini(); });
  }
  recevoir(d) {
    if (this.ferme) return; const now = Date.now(); this.vu = now;
    this.jetons = Math.min(SALLE.reserve, this.jetons + (now - this.quand) / 1000 * SALLE.debit); this.poids = Math.min(SALLE.avance, this.poids + (now - this.quand) / 1000 * SALLE.octets) - d.length; this.quand = now; if (this.poids < 0) throw new Coupe(1008, 'trop de données');
    this.tampon = this.tampon.length ? Buffer.concat([this.tampon, d]) : d;
    for (;;) {
      const b = this.tampon; if (b.length < 2) return; const fin = b[0] & 128, op = b[0] & 15, masque = b[1] & 128; let n = b[1] & 127, o = 2;
      if (b[0] & 112) throw new Coupe(1002, 'extension inconnue'); if (!masque) throw new Coupe(1002, 'trame sans masque'); if (![0, 1, 8, 9, 10].includes(op)) throw new Coupe(op === 2 ? 1003 : 1002, 'type de trame refusé');
      if (op > 7 && (!fin || n > 125)) throw new Coupe(1002, 'trame de contrôle invalide');
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); o = 4; if (n < 126) throw new Coupe(1002, 'longueur mal écrite'); } else if (n === 127) throw new Coupe(1009, 'message trop gros');
      if (n + (op < 8 ? this.taille : 0) > SALLE.message) throw new Coupe(1009, 'message trop gros'); if (b.length < o + 4 + n) return;
      const m = b.subarray(o, o + 4), q = Buffer.from(b.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) q[i] ^= m[i & 3]; this.tampon = b.subarray(o + 4 + n);
      if ((this.jetons -= 1) < 0) throw new Coupe(1008, 'trop de messages');
      if (op === 9) { this.ecrire(10, q); continue; } if (op === 10) continue;
      if (op === 8) { const c = n >= 2 ? q.readUInt16BE(0) : 1000; this.fermer(n === 1 || !(c >= 1000 && c <= 1003 || c >= 1007 && c <= 1014 || c >= 3000 && c < 5000) ? 1002 : c, ''); return; }
      if (op === 0 ? !this.morceaux : this.morceaux) throw new Coupe(1002, 'fragments dans le désordre');
      if (op) this.morceaux = []; this.morceaux.push(q); this.taille += n; if (this.morceaux.length > 64) throw new Coupe(1008, 'trop de fragments'); if (!fin) continue;
      const tout = Buffer.concat(this.morceaux); this.morceaux = null; this.taille = 0; let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(tout); } catch { throw new Coupe(1007, 'texte illisible'); }
      let j; try { j = JSON.parse(t); } catch { throw new Coupe(1007, 'JSON illisible'); } if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Coupe(1007, 'JSON illisible'); this.message(j); if (this.ferme) return;
    }
  }
  message(j) {
    if (j.t === 'e') { if (!this.membre) throw new Coupe(1008, 'pas de salon'); publier(this.salon, this.membre, j.p); }
    else if (j.t === 'entrer') { if (this.membre) throw new Coupe(1008, 'déjà dans un salon'); try { entrer(this, j); } catch (e) { if (!(e instanceof Refus)) throw e; this.dire({ t: 'refus', code: e.code || 'refus', msg: e.message }); this.fermer(4000, ''); } }
    else if (j.t === 'sortir') { sortir(this.salon, this.membre); this.salon = this.membre = null; this.fermer(1000, ''); }
    else throw new Coupe(1008, 'message inconnu');
  }
  ecrire(op, d) { if (this.so.destroyed || !this.so.writable) return; if (this.so.writableLength > SALLE.bouchon) { this.so.destroy(); return; } this.so.write(trame(op, d)); }
  dire(o) { if (!this.ferme) this.ecrire(1, Buffer.from(JSON.stringify(o))); }
  fermer(code, msg) { if (this.ferme) return; const m = Buffer.from(msg || '').subarray(0, 120), d = Buffer.alloc(2 + m.length); d.writeUInt16BE(code, 0); m.copy(d, 2); this.ecrire(8, d); this.ferme = true; this.so.end(); setTimeout(() => this.so.destroy(), 1500).unref(); this.fini(); }
  fini() {
    this.ferme = true; if (!liens.delete(this)) return; const n = ipLiens.get(this.ip) - 1; if (n > 0) ipLiens.set(this.ip, n); else ipLiens.delete(this.ip);
    const m = this.membre, s = this.salon; this.membre = this.salon = null; if (m && m.lien === this) { m.lien = null; m.parti = Date.now(); if (!arret) tous(s, { t: 'a', id: m.id, a: 1 }); if (![...s.membres.values()].some(x => x.lien)) s.vide = Date.now(); }
  }
}
// À tout le salon : la même trame pour chacun, préparée une fois
function tous(s, o, sauf) { const d = Buffer.from(JSON.stringify(o)); for (const m of s.membres.values()) if (m.lien && m !== sauf && !m.lien.ferme) m.lien.ecrire(1, d); }
function envoyer(s) { clearTimeout(s.minuterie); s.minuterie = null; if (!s.change.size) return; const p = Object.fromEntries(s.change); s.change.clear(); tous(s, { t: 'm', p }); }
function entrer(l, j) {
  if (j.code !== undefined && typeof j.code !== 'string' || j.jeton !== undefined && typeof j.jeton !== 'string') throw new Refus(400, 'Demande illisible.'); let code = String(j.code || '').toUpperCase(), s = salons.get(code); const refaire = !s && j.refaire === true && CODE.test(code);
  if (!s && (j.creer === true || refaire)) { limit(l.ip, 'salon', 30); if (salons.size >= SALLE.salons) throw new Refus(503, 'Trop de salons ouverts en ce moment. Réessaie plus tard.', 'plein'); if (!refaire) code = codeLibre(); s = { code, membres: new Map(), change: new Map(), minuterie: null, ne: Date.now(), vide: 0, refait: refaire }; salons.set(code, s); }
  // après une série de codes faux, l'adresse attend une minute : on ne devine pas un code au hasard
  if (!s) { limit(l.ip, 'code', 20); throw new Refus(404, 'Aucun salon avec ce code. Vérifie les lettres, ou demande si le salon est encore ouvert.', 'inconnu'); }
  let m = j.jeton && [...s.membres.values()].find(x => x.jeton === j.jeton); const connu = !!m;
  if (m) { if (m.lien) { const v = m.lien; m.lien = null; v.membre = v.salon = null; v.fermer(4001, 'ouvert ailleurs'); } } else {
    if (s.membres.size >= SALLE.places) { const vieux = [...s.membres.values()].filter(x => !x.lien).sort((a, b) => a.parti - b.parti)[0]; if (!vieux) throw new Refus(409, `Ce salon est complet : ${SALLE.places} pilotes au plus.`, 'complet'); sortir(s, vieux); if (!salons.has(code)) salons.set(code, s); }
    // le numéro découle du jeton, gardé secret : après un redémarrage du serveur, chacun retrouve sa place dans la course, et personne ne prend celle d'un autre
    const suite = refaire || s.refait, jeton = suite && /^[\w-]{24}$/.test(j.jeton || '') && !s.membres.has(numeroDe(j.jeton)) ? j.jeton : hasard(18);
    m = { id: numeroDe(jeton), jeton, etat: {}, poids: 2 }; s.membres.set(m.id, m);
  }
  envoyer(s); m.lien = l; m.parti = 0; s.vide = 0; l.salon = s; l.membre = m; l.dire({ t: 'ok', id: m.id, code, jeton: m.jeton, pairs: [...s.membres.values()].map(x => ({ id: x.id, etat: x.etat, absent: x.lien ? 0 : 1 })) }); tous(s, connu ? { t: 'a', id: m.id, a: 0 } : { t: '+', id: m.id }, m);
}
const numeroDe = jeton => crypto.createHash('sha256').update('place' + jeton).digest('base64url').slice(0, 8);
// Une course est lancée dans ce salon : la mise à jour automatique attend la fin de la manche
const joue = s => [...s.membres.values()].some(m => m.lien && ['charge', 'go'].includes(m.etat.partie?.ph));
function publier(s, m, p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Coupe(1008, 'état refusé'); const e = { ...m.etat }; for (const k of Object.keys(p)) { if (!CHAMP.test(k)) throw new Coupe(1008, 'champ refusé'); if (p[k] === null) delete e[k]; else e[k] = p[k]; }
  if (Object.keys(e).length > SALLE.champs || Buffer.byteLength(JSON.stringify(e)) > SALLE.etat) throw new Coupe(1009, 'état trop gros');
  m.etat = e; s.change.set(m.id, { ...s.change.get(m.id), ...p }); s.minuterie ||= setTimeout(envoyer, SALLE.envoi, s);
}
function sortir(s, m) { if (!s || !m || !s.membres.delete(m.id)) return; s.change.delete(m.id); tous(s, { t: '-', id: m.id }); if (!s.membres.size) { clearTimeout(s.minuterie); salons.delete(s.code); } else if (![...s.membres.values()].some(x => x.lien)) s.vide ||= Date.now(); }
setInterval(() => {
  const t = Date.now(); for (const l of [...liens]) { if (t - l.vu > SALLE.muet || !l.membre && t - l.ne > 10e3) l.so.destroy(); else l.ecrire(9, Buffer.alloc(0)); }
  for (const s of [...salons.values()]) { for (const m of [...s.membres.values()]) if (!m.lien && t - m.parti > SALLE.retour) sortir(s, m); if (s.vide && t - s.vide > SALLE.vide || t - s.ne > SALLE.vie) { for (const m of [...s.membres.values()]) { m.lien?.fermer(1001, 'salon fermé'); sortir(s, m); } salons.delete(s.code); } }
}, SALLE.ping).unref();
const adresse = req => foyer(PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '');
// Une box reçoit des milliards d'adresses IPv6 : on compte le réseau (les 64 premiers bits), pas l'adresse
function foyer(a) { a = a.replace(/^::ffff:(?=\d+\.)/i, '').slice(0, 64); if (!a.includes(':')) return a; const [d, f] = a.toLowerCase().split('%')[0].split('::'), g = d ? d.split(':') : []; if (f !== undefined) { const fin = f ? f.split(':') : []; while (g.length + fin.length < 8) g.push('0'); g.push(...fin); } return g.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::'; }
// Poignée de main : seule la page servie par ce serveur peut ouvrir un salon
function monter(req, so, tete) {
  const non = (s, m) => { so.on('error', () => {}); so.end(`HTTP/1.1 ${s} ${m}\r\nConnection: close\r\nContent-Length: 0\r\n${s === 426 ? 'Sec-WebSocket-Version: 13\r\n' : ''}\r\n`); setTimeout(() => so.destroy(), 1500).unref(); }, h = req.headers, cle = h['sec-websocket-key'];
  if (!/^\/ws(\?|$)/.test(req.url)) return non(404, 'Not Found'); if (req.method !== 'GET' || !/websocket/i.test(h.upgrade || '') || !/^[A-Za-z0-9+/]{22}==$/.test(cle || '')) return non(400, 'Bad Request'); if (h['sec-websocket-version'] !== '13') return non(426, 'Upgrade Required');
  if (h.origin) { let o = ''; try { o = new URL(h.origin).host; } catch { /* origine illisible */ } if (o !== h.host && !(PROXY && o === h['x-forwarded-host'])) return non(403, 'Forbidden'); }
  const ip = adresse(req); if (liens.size >= SALLE.liens) return non(503, 'Service Unavailable'); if ((ipLiens.get(ip) || 0) >= SALLE.parIp) return non(429, 'Too Many Requests'); try { limit(ip, 'ws', 120); } catch { return non(429, 'Too Many Requests'); }
  so.setNoDelay(true); so.setTimeout(0); so.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(cle + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  const l = new Lien(so, ip); if (tete?.length) so.unshift(tete);
}

/* ---------- fichiers du jeu ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' }, files = new Map();
(function scan(d, u) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) scan(p, u + f.name + '/'); else { const type = TYPES[path.extname(f.name)]; if (!type) continue; const raw = fs.readFileSync(p), v = { type, raw, gz: f.name.endsWith('.woff2') ? null : zlib.gzipSync(raw), tag: `"${sha(raw).slice(0, 20)}"` }; files.set(u + f.name, v); if (u + f.name === '/index.html') files.set('/', v); } } })(PUBLIC, '/');
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' };
// L'adresse du salon (ws ou wss, même hôte) est écrite en toutes lettres : d'anciens Safari ne la comptent pas dans 'self'
const entetes = req => { const h = PROXY && req.headers['x-forwarded-host'] || req.headers.host || '', ws = /^[\w.-]+(:\d+)?$|^\[[\da-f:]+\](:\d+)?$/i.test(h) ? ` ws://${h} wss://${h}` : ''; return { ...SAFE, 'content-security-policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'${ws}; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'` }; };

// Remplace un script d'une autre version. Trois essais au plus par minute, puis un message ; dans un worker, une erreur, que le jeu sait prendre
const RECHARGE = `(function(){'use strict';if(typeof document==='undefined')throw new Error('autre version');if(window.__maj)return;window.__maj=1;var k='ghostline:maj',n=/[?&]maj=/.test(location.search)?3:0,sur=0;try{var m=JSON.parse(sessionStorage.getItem(k))||{t:0,n:0};n=Date.now()-m.t<60000?m.n:0;sessionStorage.setItem(k,JSON.stringify({t:Date.now(),n:n+1}));sur=1}catch(e){}
if(n>2){document.body.insertAdjacentHTML('beforeend','<p style="position:fixed;inset:0;z-index:99;margin:0;display:grid;place-content:center;padding:2rem;text-align:center;background:#0a0c12;color:#fff;font:1.3rem sans-serif">Une nouvelle version du jeu est en place. Ferme cet onglet et rouvre le jeu.</p>');return}
if(sur&&!n){location.reload();return}var u=new URL(location.href);u.searchParams.set('maj',Date.now().toString(36));location.replace(u)})();`;
async function handle(req, res) {
  let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400, SAFE); return res.end(); }
  const SURE = entetes(req), send = (s, o) => { const d = JSON.stringify(o), z = d.length > 1400 && /gzip/.test(req.headers['accept-encoding'] || ''); res.writeHead(s, { ...SURE, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(s === 413 ? { connection: 'close' } : {}), ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(z ? zlib.gzipSync(d) : d); };
  if (u.pathname.startsWith('/api/')) {
    try {
      const f = Object.hasOwn(API, `${req.method} ${u.pathname.slice(5)}`) && API[`${req.method} ${u.pathname.slice(5)}`]; if (!f) throw new Refus(404, 'Adresse inconnue.');
      const ip = adresse(req); limit(ip, 'tout', 600); let b = {};
      if (req.method === 'POST') { if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Refus(415, 'JSON attendu.'); const L = []; let n = 0; for await (const c of req) { if ((n += c.length) > MAX_BODY) throw new Refus(413, 'Envoi trop gros.'); L.push(c); } try { b = JSON.parse(Buffer.concat(L)); } catch { throw new Refus(400, 'JSON illisible.'); } if (!b || typeof b !== 'object') throw new Refus(400, 'JSON illisible.'); }
      send(200, await f(u.searchParams, b, ip));
    } catch (e) { if (!(e instanceof Refus)) log('Erreur', req.method, u.pathname, e.stack); send(e.status || 500, { error: e instanceof Refus ? e.message : 'Erreur du serveur.', code: e.code instanceof Object ? undefined : e instanceof Refus ? e.code : undefined }); } return;
  }
  // /v/<version>/fichier : gardé un an par le navigateur, l'adresse change à chaque version. Une page d'une autre version (gardée en cache, ou en train de s'ouvrir
  // pendant une mise à jour) reçoit à la place un petit script qui la recharge : jamais deux versions mêlées.
  const vm = /^\/v\/([\w.-]{1,40})(\/.+)$/.exec(u.pathname), ici = !!vm && vm[1] === BUILD, nom = vm ? vm[2] : u.pathname;
  if (BUILD && !ici && nom.endsWith('.js') && files.has(nom)) { res.writeHead(200, { ...SURE, 'content-type': TYPES['.js'], 'cache-control': 'no-store' }); res.end(req.method === 'HEAD' ? undefined : RECHARGE); return; }
  const f = files.get(nom); if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(f ? 405 : 404, { ...SURE, 'content-type': 'text/plain; charset=utf-8' }); res.end(f ? 'Méthode refusée' : 'Page introuvable'); return; }
  const h = { ...SURE, 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': ici ? 'public, max-age=31536000, immutable' : 'no-cache' }; if ((req.headers['if-none-match'] || '').includes(f.tag)) { res.writeHead(304, h); res.end(); return; }
  const z = f.gz && /gzip/.test(req.headers['accept-encoding'] || ''), d = z ? f.gz : f.raw; res.writeHead(200, { ...h, 'content-length': d.length, ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(req.method === 'HEAD' ? undefined : d);
}

/* ---------- démarrage, ou commande d'administration ---------- */
// Effacer un pilote ou une piste vaut aussi pour la copie de sécurité faite avant le changement de règle
const COPIES = ['avant-murs', 'avant-murs.tmp'].map(d => path.join(DATA, d)), sousDossiers = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name); } catch { return []; } };
const cmd = commande, arg = process.argv[3] || '';
if (cmd === 'pilotes') { boot(); for (const p of pilots.values()) console.log(p.name, new Date(p.date).toLocaleString('fr-FR')); }
else if (cmd === 'supprimer' || cmd === 'nouveau-code') {
  boot(); const id = Scores.key(arg), p = pilots.get(id); if (!p) { console.error('Pseudo inconnu :', arg); process.exit(1); }
  if (cmd === 'supprimer') { 
effacer(id); console.log(`${p.name} et ses temps sont supprimés. Redémarre le serveur.`); } else { const c = newCode(); write(path.join(DP, file(id)), { ...p, date: p.date || Date.now(), hash: sha(c.replace('-', '')) }); console.log(`Nouveau code de ${p.name} : ${c}. Redémarre le serveur.`); }
} else if (cmd === 'supprimer-piste') { boot(); const id = Pistes.lireCode(arg).id, p = pistes.get(id); if (!p) { console.error('Piste inconnue :', arg); process.exit(1); } for (const d of [DATA, ...COPIES]) { fs.rmSync(path.join(d, 'pistes', id + '.json'), { force: true }); fs.rmSync(path.join(d, 'temps', id), { recursive: true, force: true }); } console.log(`La piste « ${Pistes.lire(p.d).nom} » et ses temps sont supprimés. Redémarre le serveur.`);
} else if (cmd) { console.error('Commandes : pilotes, supprimer <pseudo>, nouveau-code <pseudo>, supprimer-piste <code>'); process.exit(1); }
else { boot(); const s = http.createServer({ connectionsCheckingInterval: 5e3 }, (q, r) => handle(q, r).catch(e => { log(e.stack); r.destroy(); })); s.keepAliveTimeout = 125e3; /* plus long que les proxys (Go 90 s, Caddy 120 s) : sinon ils réutilisent une connexion que le serveur vient de fermer, et le joueur reçoit une erreur 502 */ s.requestTimeout = 20e3; s.headersTimeout = 10e3; s.maxConnections = SALLE.liens * 2 + 1000; s.on('upgrade', (q, so, tete) => { try { monter(q, so, tete); } catch (e) { log(e.stack); so.destroy(); } }); s.on('error', e => { log('Démarrage impossible :', e.message); process.exit(1); }); s.listen(PORT, HOST, () => { log(`Ghostline ${BUILD || VERSION} : jeu ouvert sur http://${HOST}:${PORT}`); setTimeout(() => supprimerMurs().catch(e => log('Règle des murs :', e.stack)).then(() => { triFini = true; const c = () => finirCopie().catch(e => log('Copie de sécurité :', e.stack)); c(); setInterval(c, 864e5).unref(); }), 3000); }); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { arret = true; for (const l of [...liens]) l.fermer(1001, 'arrêt'); s.close(() => process.exit(0)); s.closeIdleConnections?.(); setTimeout(() => process.exit(0), 3000).unref(); }); }
