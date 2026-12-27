#!/usr/bin/env node
/* Serveur de « Ghostline ». Aucune dépendance : Node 18 ou plus suffit.
   Il sert le jeu et range des données (pseudos, temps, replays) ; les courses tournent chez les joueurs.
   Chaque temps reçu est rejoué ici avant d'être accepté. En direct entre amis (WebSocket /ws), il ne fait que passer les nouvelles d'un joueur aux autres.

   Données : DATA/pilotes/<id>.json et DATA/temps/<circuit>/<id>.json, un petit fichier par pilote et par circuit ;
   DATA/pistes/<id>.json, les pistes dessinées par les joueurs (public/pistes.js) ; DATA/ligue/, la ligue de la semaine (public/ligue.js). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PUBLIC = path.join(__dirname, 'public'), DATA = path.resolve(process.env.DATA || path.join(__dirname, 'data')), PORT = +(process.env.PORT || 8080), HOST = process.env.HOST || '0.0.0.0', PROXY = process.env.TRUST_PROXY === '1';
globalThis.Sim = require(path.join(PUBLIC, 'sim.js')); const Race = require(path.join(PUBLIC, 'race.js')), { Scores, RULES } = require(path.join(PUBLIC, 'scores.js'));
const Pistes = require(path.join(PUBLIC, 'pistes.js')), Ligue = require(path.join(PUBLIC, 'ligue.js')), Chasse = require(path.join(PUBLIC, 'chasse.js')), Fiches = require(path.join(PUBLIC, 'fiches.js'));
const NWD = Sim.NW + Sim.NH + 1; // cerveau des IA de drift d'avant la 5.1 : elles roulent encore
const TOP_BOARD = 200, MAX_BODY = 500e3, MAX_PISTES = 3000, PISTES_PILOTE = 100, LISTE_PISTES = 60, log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- données ---------- */
// L'identifiant (lettres de tout alphabet) devient un nom de fichier sûr
const file = id => Buffer.from(id).toString('hex') + '.json', DP = path.join(DATA, 'pilotes'), DT = path.join(DATA, 'temps'), DC = path.join(DATA, 'pistes'), DL = path.join(DATA, 'ligue');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('Fichier illisible, ignoré :', f, e.message); return null; } };
// Écriture complète ou pas du tout, même si la machine s'arrête au milieu
function write(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.' + process.pid + '.tmp', d = fs.openSync(t, 'w', 0o640); try { fs.writeSync(d, JSON.stringify(v)); fs.fsyncSync(d); } finally { fs.closeSync(d); } fs.renameSync(t, f); }
const pilots = new Map(), boards = new Map(), pistes = new Map(), strip = ({ r, w, ...e }) => e, sha = s => crypto.createHash('sha256').update(s).digest('hex');
function boot() {
  fs.mkdirSync(DP, { recursive: true }); fs.mkdirSync(DT, { recursive: true }); let n = 0;
  for (const f of fs.readdirSync(DP)) if (f.endsWith('.json')) { const p = read(path.join(DP, f)); if (p) pilots.set(p.id, p); }
  fs.mkdirSync(DC, { recursive: true }); for (const f of fs.readdirSync(DC)) if (f.endsWith('.json')) { const p = read(path.join(DC, f)); if (p && Pistes.est(p.id) && typeof p.d === 'string' && Pistes.idDe(p.d) === p.id && Pistes.lire(p.d)) pistes.set(p.id, p); }
  for (const t of fs.readdirSync(DT)) if (connu(t)) { const B = new Map(); for (const f of fs.readdirSync(path.join(DT, t))) if (f.endsWith('.json')) { const L = read(path.join(DT, t, f)); if (Array.isArray(L) && L.length) { B.set(L[0].who, L.map(strip)); n += L.length; } } boards.set(t, B); }
  reprendreLigue(); log(`${pilots.size} pilotes, ${n} temps, ${pistes.size} pistes de joueurs dans ${DATA}`);
}
// Circuits du jeu (Sim.TRACKS), plus les tracés au hasard : r stade, n Tokyo, c canyon, b forêt
const TRACK = new RegExp(`^(${Object.keys(Sim.TRACKS).join('|')}|[rncb][1-9]\\d{0,3})$`), tracks = new Map(), connu = id => TRACK.test(id || '') || pistes.has(id);
function track(id) { let t = tracks.get(id); if (!t) { if (pistes.has(id)) Pistes.ranger(pistes.get(id).d); t = Sim.makeTrack(id); tracks.set(id, t); if (tracks.size > 24) oublierTrace(tracks.keys().next().value); } return t; }
function oublierTrace(id) { tracks.delete(id); Sim.forget(id); delete Sim.PISTES[id]; }
// La ligue calcule et range elle-même ; elle garde en mémoire ce qu'elle a lu, d'où une ligue neuve quand un pilote s'efface
let ligue; function reprendreLigue() { ligue = Ligue.serveur({ dossier: DL, lire: read, ecrire: write, compter() {}, nomDe: id => pilots.get(id)?.name, log, fiches: Fiches }); ligue.boot(); }

/* ---------- API ---------- */
class Refus extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const buckets = new Map(); setInterval(() => buckets.clear(), 60e3).unref();
function limit(ip, what, max) { const k = what + ip, n = (buckets.get(k) || 0) + 1; buckets.set(k, n); if (n > max) throw new Refus(429, 'Trop de demandes, réessaie dans une minute.'); }
const adresse = req => PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
const same = (p, code) => typeof code === 'string' && crypto.timingSafeEqual(Buffer.from(sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))), Buffer.from(p.hash));
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', newCode = () => Array.from(crypto.randomBytes(8), b => ABC[b % 32]).join('').replace(/^(.{4})/, '$1-');
// Le pilote qui demande quelque chose sur ses données : pseudo et code obligatoires
function owner(b, ip) { limit(ip, 'compte', 12); const p = pilots.get(Scores.key(b.name)); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.'); return p; }
// Retire une piste de joueur et tous ses temps
function retirerPiste(id) { fs.rmSync(path.join(DC, id + '.json'), { force: true }); fs.rmSync(path.join(DT, id), { recursive: true, force: true }); pistes.delete(id); boards.delete(id); oublierTrace(id); }
// Efface un pilote et ses temps. Les IA entraînées chez lui restent, mais sans son nom ; ses pistes aussi, si d'autres ont couru dessus.
function forget(id) {
  for (const [t, B] of boards) {
    fs.rmSync(path.join(DT, t, file(id)), { force: true }); B.delete(id);
    const f = path.join(DT, t, file('ia')), L = read(f); if (L?.some(e => e.by === id)) { for (const e of L) if (e.by === id) delete e.by; write(f, L); B.set('ia', L.map(strip)); }
  }
  for (const [c, { par, ...reste }] of pistes) if (!par || par === id) { if (![...boards.get(c)?.keys() || []].some(w => w !== 'ia')) retirerPiste(c); else if (par) { write(path.join(DC, c + '.json'), reste); pistes.set(c, reste); } }
  fs.rmSync(path.join(DP, file(id)), { force: true }); pilots.delete(id); ligue.oublier(id); reprendreLigue();
}
// Le tour annoncé, rejoué ici : c'est le résultat du serveur qui compte
function rejouer(T, nom, e) {
  // tolérance : deux navigateurs peuvent arrondir un calcul autrement, sans que ce soit de la triche
  const R = Race.run(T, e); if (!R.time || Math.abs(R.time - e.t) > .05) { log('Tour refusé :', nom, 'annoncé', e.t, 'rejoué', R.time, 'départ', e.d || 0, 'calculs', e.m || 0); throw new Refus(422, 'Ce tour rejoué ne donne pas ce temps.'); } return R;
}
function tempsPossible(T, t) { // au score de drift, le « temps » est une clé entre 1 et 1000 (Sim.cleDe) : 1000 veut dire aucun point
  if (!(T.points ? t >= 1 && t < 1000 : t > 5 && t < T.max)) throw new Refus(400, T.points ? 'Score impossible.' : 'Temps impossible.'); return t;
}
// Les touches d'un tour. m : tour couru avec les calculs identiques partout (Sim.fixer) ; d : qualité du départ
function touches(T, r, d, m) {
  const steps = Math.ceil(T.max / Sim.DT); if (!Array.isArray(r) || !r.length || r.length % 4 || r.length > 4 * steps || !r.every((v, i) => Number.isInteger(v) && (i % 4 === 0 ? v > 0 && v <= steps : i % 4 === 3 ? v === 0 || v === 1 : Math.abs(v) <= 16))) throw new Refus(400, 'Replay illisible.');
  return { r, d: Race.qualite(d), ...(m === 1 ? { m: 1 } : {}) };
}
const tour = (p, R, e) => ({ id: crypto.randomBytes(9).toString('base64url'), who: p.id, t: R.time, b: R.bonus, date: Date.now(), rules: RULES, r: e.r, ...(e.d ? { d: e.d } : {}), ...(e.m ? { m: 1 } : {}) });
// Range un tour vérifié parmi les dix meilleurs de son pilote sur ce circuit ; son rang, 0 s'il n'y entre pas ou s'il y est déjà
function classer(c, n) {
  const f = path.join(DT, c, file(n.who)), L = read(f) || []; if (L.some(o => o.t === n.t)) return 0;
  const rank = Scores.insert(L, n); if (rank) { write(f, L); if (!boards.has(c)) boards.set(c, new Map()); boards.get(c).set(n.who, L.map(strip)); } return rank;
}
// Ce que la page montre d'une piste : son tracé, son auteur, son premier temps, le nombre de pilotes
const fichePiste = p => ({ id: p.id, d: p.d, a: pilots.get(p.par)?.name || '', t: p.t, n: [...boards.get(p.id)?.keys() || []].filter(w => w !== 'ia').length });
// Ce que la ligue garde d'un pilote : sa division, et ses tours des dernières semaines
function ligueDe(id) {
  const D = path.join(DL, 'semaines'), semaines = {}; for (const s of fs.existsSync(D) ? fs.readdirSync(D) : []) { const e = read(path.join(D, s, file(id))); if (e) semaines[s] = e.temps; } return { ...read(path.join(DL, 'pilotes', file(id))), semaines };
}
const API = {
  'GET info': () => ({ ok: true, rules: RULES, pilotes: pilots.size }),
  // Crée un pseudo, ou le reprend avec son code
  'POST join'(q, b, ip) {
    limit(ip, 'join', 12); const bad = Scores.nameError(b.name); if (bad) throw new Refus(400, bad); const name = Scores.clean(b.name), id = Scores.key(name), p = pilots.get(id);
    if (p) { if (!b.code) throw new Refus(409, 'Ce pseudo est déjà pris. Si c\'est le tien, entre son code.', 'pris'); if (!same(p, b.code)) throw new Refus(403, 'Ce code ne correspond pas à ce pseudo.', 'pris'); return { id, name: p.name, code: b.code }; }
    const code = newCode(), n = { id, name, hash: sha(code.replace('-', '')), date: Date.now() }; write(path.join(DP, file(id)), n); pilots.set(id, n); return { id, name, code };
  },
  // Les meilleurs temps du circuit, plus ceux des pilotes demandés
  'GET board'(q) {
    const t = q.get('track'); if (!connu(t) && !Pistes.est(t)) throw new Refus(400, 'Circuit inconnu.'); /* piste pas encore envoyée ici : classement vide */ const B = boards.get(t) || new Map(), who = new Set((q.get('who') || '').split(',').slice(0, 8)), rows = [...B.values()].flat().sort((a, c) => a.t - c.t);
    const firsts = new Set([...B.values()].map(L => L[0]).sort((a, c) => a.t - c.t).slice(0, TOP_BOARD)), times = rows.filter((e, i) => i < TOP_BOARD || firsts.has(e) || e.who === 'ia' || who.has(e.who)), names = {}; for (const e of times) for (const k of [e.who, e.by]) if (pilots.has(k)) names[k] = pilots.get(k).name; return { times, names };
  },
  'GET replay'(q) {
    const t = q.get('track'), id = q.get('id'); if (!connu(t)) throw new Refus(400, 'Circuit inconnu.'); for (const [who, L] of boards.get(t) || []) if (L.some(e => e.id === id)) { const e = (read(path.join(DT, t, file(who))) || []).find(x => x.id === id); if (e) return e.r ? { r: e.r } : { w: e.w }; } const l = ligue.replay(t, id); if (l) return l; throw new Refus(404, 'Ce temps n\'existe plus.');
  },
  // La ligue de la semaine : ceux qui ont couru, et les pilotes demandés avec leur historique
  'GET ligue': q => ligue.etat((q.get('who') || '').split(',')),
  // Les temps qui ont battu ceux d'un pilote
  'GET chasse'(q) {
    const id = q.get('who') || ''; if (!pilots.has(id)) return { proies: [], names: {} }; const T = []; for (const [c, B] of boards) if (B.has(id)) T.push([c, Object.fromEntries(B)]);
    const proies = Chasse.calculer(T, id), names = {}; for (const p of proies) if (pilots.has(p.who)) names[p.who] = pilots.get(p.who).name; return { proies, names };
  },
  // Pistes dessinées par les joueurs : les dernières publiées, une seule par son code, ou une nouvelle avec un tour terminé dessus
  'GET pistes': () => ({ pistes: [...pistes.values()].sort((a, b) => b.date - a.date).slice(0, LISTE_PISTES).map(fichePiste) }),
  'GET piste'(q) { const p = pistes.get(q.get('id')); if (!p) throw new Refus(404, 'Aucune piste avec ce code. Vérifie les lettres.'); return fichePiste(p); },
  'POST piste'(q, b, ip) {
    limit(ip, 'piste', 12); if (b.rules !== RULES) throw new Refus(409, 'La page est trop vieille : recharge-la.'); const p = pilots.get(b.who); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.');
    const plan = Pistes.juger(b.d); if (!plan) throw new Refus(400, 'Cette piste ne respecte pas les règles.'); const id = Pistes.idDe(b.d), ici = pistes.get(id); if (ici && ici.d !== b.d) throw new Refus(409, 'Change un détail de ta piste, puis publie-la de nouveau.');
    if (!ici && (pistes.size >= MAX_PISTES || [...pistes.values()].filter(x => x.par === p.id).length >= PISTES_PILOTE)) throw new Refus(409, pistes.size >= MAX_PISTES ? 'Le serveur est plein : il ne prend plus de nouvelles pistes.' : `Tu as déjà publié ${PISTES_PILOTE} pistes ici, le maximum.`);
    Pistes.ranger(b.d, plan); try {
      const T = track(id), e = { t: tempsPossible(T, +b.t), ...touches(T, b.r, b.dep, b.m) }, n = tour(p, rejouer(T, id, e), e);
      if (!ici) { const c = { id, d: b.d, par: p.id, t: n.t, date: n.date }; write(path.join(DC, id + '.json'), c); pistes.set(id, c); } return { id, rank: classer(id, n) };
    } finally { if (!pistes.has(id)) oublierTrace(id); }
  },
  // Données personnelles : copie complète, ou effacement
  'POST export'(q, b, ip) {
    const p = owner(b, ip), temps = {}, ia = {}; for (const t of boards.keys()) { const L = read(path.join(DT, t, file(p.id))), A = (read(path.join(DT, t, file('ia'))) || []).filter(e => e.by === p.id); if (L?.length) temps[t] = L; if (A.length) ia[t] = A; }
    return { jeu: 'Ghostline', pseudo: p.name, creation: new Date(p.date).toISOString(), temps, ia, pistes: [...pistes.values()].filter(x => x.par === p.id), ligue: ligueDe(p.id) };
  },
  'POST supprimer'(q, b, ip) { forget(owner(b, ip).id); return { ok: true }; },
  // Un temps, d'un pilote ou d'une IA
  'POST time'(q, b, ip) {
    limit(ip, 'time', 60); if (!connu(b.track)) throw new Refus(400, 'Circuit inconnu.'); if (b.rules !== RULES) throw new Refus(409, 'La page est trop vieille : recharge-la.');
    const ia = b.who === 'ia', p = pilots.get(ia ? b.by : b.who); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.'); const T = track(b.track), t = tempsPossible(T, +b.t);
    if (ia) {
      let w; try { w = Race.f32(b.w); } catch { w = []; } if (w.length !== T.nw && !(T.drift && w.length === NWD) || !w.every(Number.isFinite)) throw new Refus(400, 'IA illisible.');
      const R = rejouer(T, b.track, { t, w: b.w }), n = { id: crypto.randomBytes(9).toString('base64url'), who: 'ia', t: R.time, b: R.bonus, date: Date.now(), rules: RULES, gen: Math.max(1, Math.min(1e7, b.gen | 0)), by: p.id, w: b.w }, rank = classer(b.track, n); return rank ? { rank, id: n.id } : { rank };
    }
    const e = { t, ...touches(T, b.r, b.d, b.m) }, n = tour(p, rejouer(T, b.track, e), e), rank = classer(b.track, n);
    // La semaine de la ligue où ce tour a été couru : il y compte même hors des dix meilleurs. Une panne de la ligue ne fait pas perdre le temps.
    if (typeof b.ligue === 'string') try { ligue.poser(b.track, n, b.ligue, read(path.join(DT, b.track, file(p.id))) || []); } catch (x) { log('Ligue : temps non gardé,', p.id, x.message); }
    return rank ? { rank, id: n.id } : { rank };
  },
};

/* ---------- fichiers du jeu ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' }, files = new Map();
(function scan(d, u) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) scan(p, u + f.name + '/'); else { const type = TYPES[path.extname(f.name)]; if (!type) continue; const raw = fs.readFileSync(p), v = { type, raw, gz: f.name.endsWith('.woff2') ? null : zlib.gzipSync(raw), tag: `"${sha(raw).slice(0, 20)}"` }; files.set(u + f.name, v); if (u + f.name === '/index.html') files.set('/', v); } } })(PUBLIC, '/');
// worker-src : le jeu prépare ses décors dans un worker fait d'un blob. connect-src : les anciens Safari ne comptent pas wss: dans 'self'.
const csp = direct => `default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'${direct}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'`;
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': csp('') };

async function handle(req, res) {
  let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400, { ...SAFE, 'content-type': 'text/plain; charset=utf-8' }); res.end('Adresse illisible'); return; } // « GET // »
  const send = (s, o) => { const d = JSON.stringify(o), z = d.length > 1400 && /gzip/.test(req.headers['accept-encoding'] || ''); res.writeHead(s, { ...SAFE, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(z ? zlib.gzipSync(d) : d); };
  if (u.pathname.startsWith('/api/')) {
    try {
      const f = Object.hasOwn(API, `${req.method} ${u.pathname.slice(5)}`) && API[`${req.method} ${u.pathname.slice(5)}`]; if (!f) throw new Refus(404, 'Adresse inconnue.');
      const ip = adresse(req); limit(ip, 'tout', 600); let b = {};
      if (req.method === 'POST') { if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Refus(415, 'JSON attendu.'); const L = []; let n = 0; for await (const c of req) { if ((n += c.length) > MAX_BODY) throw new Refus(413, 'Envoi trop gros.'); L.push(c); } try { b = JSON.parse(Buffer.concat(L)); } catch { throw new Refus(400, 'JSON illisible.'); } if (!b || typeof b !== 'object') throw new Refus(400, 'JSON illisible.'); }
      send(200, await f(u.searchParams, b, ip));
    } catch (e) { if (!(e instanceof Refus)) log('Erreur', req.method, u.pathname, e.stack); send(e.status || 500, { error: e instanceof Refus ? e.message : 'Erreur du serveur.', code: e.code instanceof Object ? undefined : e instanceof Refus ? e.code : undefined }); } return;
  }
  const f = files.get(u.pathname); if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(f ? 405 : 404, { ...SAFE, 'content-type': 'text/plain; charset=utf-8' }); res.end(f ? 'Méthode refusée' : 'Page introuvable'); return; }
  const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : '', garde = u.pathname.startsWith('/lib/') && !u.pathname.endsWith('.css'); // les feuilles de lib/ changent avec le jeu
  const h = { ...SAFE, ...(host ? { 'content-security-policy': csp(` ws://${host} wss://${host}`) } : {}), 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': garde ? 'public, max-age=604800' : 'no-cache' }; if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); res.end(); return; }
  const z = f.gz && /gzip/.test(req.headers['accept-encoding'] || ''), d = z ? f.gz : f.raw; res.writeHead(200, { ...h, 'content-length': d.length, ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(req.method === 'HEAD' ? undefined : d);
}

/* ---------- salons : le jeu en direct entre amis (WebSocket /ws, voir public/reseau.js) ----------
   Un salon est une liste de places, en mémoire seulement. Chaque joueur publie un petit état ; le serveur le range et le redonne aux autres
   sans chercher à le comprendre : les pages vérifient tout ce qu'elles reçoivent. Une place reste gardée RETOUR ms après une coupure.
   Reçu : entrer { code?, creer?, refaire?, jeton? }, e { p: changements }, sortir.
   Envoyé : ok { code, id, jeton, pairs }, refus { code, msg }, m { p: { id: changements } }, + et - (entrée, sortie), a (absent ou de retour). */
const LETTRES = 'ACDEFGHJKLMNPRTVWXY', CODE = new RegExp(`^[${LETTRES}]{5}$`), JETON = /^[\w-]{22}$/, CLE = /^[a-z]{1,8}$/, PLACES = 8, RETOUR = 45e3, RYTHME = 25;
const ETAT = 4096, TRAME = 8192, SALONS = 100, LIENS = 300, PAR_IP = 24, SALONS_IP = 12, CLES = 64, RAFALE = 240, DEBIT = 45; // DEBIT : messages d'1 Ko au plus par seconde et par joueur, après une rafale ; un gros message compte double, triple…
const salons = new Map(), liens = new Set();

// Le strict nécessaire du protocole WebSocket (RFC 6455) : textes courts, ping, fermeture
class Lien {
  constructor(socket, ip) { Object.assign(this, { socket, ip, reste: Buffer.alloc(0), texte: null, place: null, fini: false, vu: Date.now(), ne: Date.now(), credit: RAFALE, compte: Date.now() }); liens.add(this); }
  // Un joueur qui ne lit plus est coupé : il reviendra et recevra tout l'état d'un coup
  trame(op, d) {
    if (this.socket.writableLength > 256e3) return this.socket.destroy(); const n = d.length, h = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10); h[0] = 128 | op; if (n < 126) h[1] = n; else if (n < 65536) { h[1] = 126; h.writeUInt16BE(n, 2); } else { h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    this.socket.write(Buffer.concat([h, d]));
  }
  dire(t) { if (!this.fini) this.trame(1, Buffer.from(t)); }
  fermer(code) { if (this.fini) return; this.fini = true; const d = Buffer.alloc(2); d.writeUInt16BE(code); this.trame(8, d); this.socket.end(); setTimeout(() => this.socket.destroy(), 1500).unref(); }
  lire(d) {
    this.reste = this.reste.length ? Buffer.concat([this.reste, d]) : d;
    while (!this.fini) {
      const b = this.reste; if (b.length < 2) return; const fin = b[0] & 128, op = b[0] & 15; let n = b[1] & 127, i = 2;
      if (b[0] & 112 || !(b[1] & 128)) return this.fermer(1002); if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); i = 4; }
      if (n > TRAME || (b[1] & 127) === 127 || op > 7 && (n > 125 || !fin)) return this.fermer(1009); if (b.length < i + 4 + n) return;
      const v = Buffer.from(b.subarray(i + 4, i + 4 + n)); for (let k = 0; k < n; k++) v[k] ^= b[i + (k & 3)]; this.reste = b.subarray(i + 4 + n);
      const t = this.vu = Date.now(); this.credit = Math.min(RAFALE, this.credit + (t - this.compte) / 1000 * DEBIT) - Math.max(1, n / 1024); this.compte = t; if (this.credit < 0) return this.fermer(1008);
      if (op === 8) return this.fermer(1000); if (op === 9) { this.trame(10, v); continue; } if (op === 10) continue;
      if (op === 1 ? this.texte : op ? true : !this.texte) return this.fermer(op === 2 ? 1003 : 1002); // un texte à la fois, éventuellement en morceaux
      const T = this.texte = this.texte ? Buffer.concat([this.texte, v]) : v; if (T.length > TRAME) return this.fermer(1009); if (!fin) continue; this.texte = null; recevoir(this, T);
    }
  }
}
function recevoir(lien, d) {
  let m; try { m = JSON.parse(d); } catch { return lien.fermer(1007); }
  try {
    const p = lien.place; if (m?.t === 'entrer' && !p) entrer(lien, m); else if (m?.t === 'e' && p) publier(p, m.p); else if (m?.t === 'sortir') { if (p) partir(p); lien.fermer(1000); }
  } catch (e) { if (!(e instanceof Refus)) log('Erreur salon', e.stack); lien.dire(JSON.stringify({ t: 'refus', code: e instanceof Refus ? e.code : 'erreur', msg: e instanceof Refus ? e.message : 'Erreur du serveur.' })); lien.fermer(1000); }
}
const annoncer = (S, o, sauf) => { const t = JSON.stringify(o); for (const p of S.places) if (p !== sauf) p.lien?.dire(t); };
function entrer(lien, m) {
  limit(lien.ip, 'salon', 40); let code = typeof m.code === 'string' ? m.code : '', S = salons.get(code);
  // Le jeton fait retrouver sa place ; le numéro public en découle, donc reste le même si le serveur redémarre en pleine partie
  const jeton = typeof m.jeton === 'string' && JETON.test(m.jeton) ? m.jeton : crypto.randomBytes(16).toString('base64url');
  if (!S) {
    if (m.creer && !code) do code = Array.from({ length: 5 }, () => LETTRES[crypto.randomInt(LETTRES.length)]).join(''); while (salons.has(code));
    else if (!m.refaire || !CODE.test(code)) throw new Refus(404, 'Aucun salon avec ce code. Vérifie les lettres, ou demande si le salon est encore ouvert.', 'inconnu');
    let siens = 0; for (const x of salons.values()) if (x.ip === lien.ip) siens++;
    if (salons.size >= SALONS || siens >= SALONS_IP) throw new Refus(503, 'Trop de salons ouverts en ce moment. Réessaie plus tard.', 'plein'); salons.set(code, S = { code, ip: lien.ip, places: [], attente: {}, minuteur: null, dernier: 0 });
  }
  let p = S.places.find(x => x.jeton === jeton);
  if (p) { clearTimeout(p.depart); const a = p.lien; p.lien = lien; if (a) { a.place = null; a.fermer(4001); } else annoncer(S, { t: 'a', id: p.id, a: 0 }, p); } // 4001 : ouvert dans une autre fenêtre
  else {
    if (S.places.length >= PLACES) throw new Refus(409, `Ce salon est complet : ${PLACES} pilotes au plus.`, 'complet');
    p = { id: sha(jeton).slice(0, 16), jeton, etat: {}, lien, salon: S, depart: null }; S.places.push(p); annoncer(S, { t: '+', id: p.id }, p);
  }
  lien.place = p; lien.dire(JSON.stringify({ t: 'ok', code, id: p.id, jeton, pairs: S.places.map(x => ({ id: x.id, etat: x.etat, absent: !x.lien })) }));
}
function publier(p, d) {
  if (!d || typeof d !== 'object') return; const S = p.salon, n = { ...p.etat }, a = { ...S.attente[p.id] }; for (const k of Object.keys(d)) if (CLE.test(k) && (d[k] !== null || Object.hasOwn(n, k))) { a[k] = d[k]; if (d[k] === null) delete n[k]; else n[k] = d[k]; }
  // CLES : les effacements comptent aussi, sinon un visiteur ferait grossir l'attente sans fin
  if (Object.keys(a).length > CLES || Buffer.byteLength(JSON.stringify(n)) > ETAT) return; p.etat = n; S.attente[p.id] = a;
  // Les nouvelles de tous partent ensemble, au plus 40 fois par seconde. Chacun reçoit aussi les siennes : la page sait ainsi que le lien vit.
  S.minuteur ||= setTimeout(() => { S.minuteur = null; S.dernier = Date.now(); const q = S.attente; S.attente = {}; try { annoncer(S, { t: 'm', p: q }); } catch (e) { log('Erreur salon', e.stack); } }, Math.max(0, S.dernier + RYTHME - Date.now()));
}
function partir(p) { const S = p.salon, i = S.places.indexOf(p); clearTimeout(p.depart); if (p.lien) p.lien.place = null; if (i < 0) return; S.places.splice(i, 1); delete S.attente[p.id]; if (S.places.length) annoncer(S, { t: '-', id: p.id }); else { clearTimeout(S.minuteur); salons.delete(S.code); } }
function couper(lien) { lien.fini = true; liens.delete(lien); const p = lien.place; if (!p) return; lien.place = null; p.lien = null; annoncer(p.salon, { t: 'a', id: p.id, a: 1 }); p.depart = setTimeout(partir, RETOUR, p); p.depart.unref(); }
setInterval(() => { const t = Date.now(); for (const l of liens) if (t - l.vu > 30e3 || !l.place && t - l.ne > 10e3) l.socket.destroy(); else if (!l.fini) l.trame(9, Buffer.alloc(0)); }, 10e3).unref();
function accueillir(req, socket, tete) {
  socket.on('error', () => socket.destroy()); const non = s => { socket.end(`HTTP/1.1 ${s} ${http.STATUS_CODES[s]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); setTimeout(() => socket.destroy(), 1500).unref(); }, h = req.headers, cle = h['sec-websocket-key'] || '';
  if (req.url.split('?')[0] !== '/ws') return non(404); if (req.method !== 'GET' || !/^websocket$/i.test(h.upgrade || '') || h['sec-websocket-version'] !== '13' || !/^[\w+/]{22}==$/.test(cle)) return non(400);
  // Seule la page du jeu ouvre un salon : un autre site ne peut pas se servir de ses visiteurs
  if (h.origin) { let o = ''; try { o = new URL(h.origin).hostname; } catch { /* « null » */ } if (o !== String(h.host).replace(/:\d+$/, '')) return non(403); }
  const ip = adresse(req); let n = 0; for (const l of liens) if (l.ip === ip) n++; if (n >= PAR_IP) return non(429); if (liens.size >= LIENS) return non(503);
  socket.setTimeout(0); socket.setNoDelay(true); socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(cle + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  const l = new Lien(socket, ip); socket.on('close', () => couper(l)); socket.on('end', () => socket.destroy()); socket.on('data', d => l.lire(d)); if (tete.length) l.lire(tete);
}

/* ---------- démarrage, ou commande d'administration ---------- */
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'pilotes') { boot(); for (const p of pilots.values()) console.log(p.name, new Date(p.date).toLocaleString('fr-FR')); }
else if (cmd === 'pistes') { boot(); for (const p of [...pistes.values()].sort((a, b) => a.date - b.date)) console.log(Pistes.codeCourt(p.id), new Date(p.date).toLocaleString('fr-FR'), pilots.get(p.par)?.name || '(effacé)', ':', Pistes.lire(p.d).nom); }
else if (cmd === 'retirer-piste') { boot(); const { id } = Pistes.lireCode(arg); if (!pistes.has(id)) { console.error('Piste inconnue :', arg); process.exit(1); } retirerPiste(id); console.log('Piste retirée, avec ses temps. Redémarre le serveur.'); }
else if (cmd === 'supprimer' || cmd === 'nouveau-code') {
  boot(); const id = Scores.key(arg), p = pilots.get(id); if (!p) { console.error('Pseudo inconnu :', arg); process.exit(1); }
  if (cmd === 'supprimer') { forget(id); console.log(`${p.name} et ses temps sont supprimés. Redémarre le serveur.`); } else { const c = newCode(); write(path.join(DP, file(id)), { ...p, hash: sha(c.replace('-', '')) }); console.log(`Nouveau code de ${p.name} : ${c}. Redémarre le serveur.`); }
} else if (cmd) { console.error('Commandes : pilotes, supprimer <pseudo>, nouveau-code <pseudo>, pistes, retirer-piste <code>'); process.exit(1); }
else { boot(); const s = http.createServer((q, r) => handle(q, r).catch(e => { log(e.stack); r.destroy(); })); s.requestTimeout = 20e3; s.on('upgrade', accueillir); s.on('error', e => { log('Démarrage impossible :', e.message); process.exit(1); }); s.listen(PORT, HOST, () => log(`Jeu ouvert sur http://${HOST}:${PORT}`)); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(() => process.exit(0)); for (const l of liens) l.fermer(1012); /* les salons reprennent tout seuls au redémarrage */ s.closeIdleConnections?.(); setTimeout(() => process.exit(0), 3000).unref(); }); }
