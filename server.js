#!/usr/bin/env node
/* Serveur de « Ghostline ». Aucune dépendance : Node 18 ou plus suffit.
   Il sert le jeu et range des données (pseudos, temps, replays) ; les courses tournent chez les joueurs.
   Chaque temps reçu est rejoué ici avant d'être accepté. En direct entre amis (WebSocket /ws), il ne fait que passer les nouvelles d'un joueur aux autres.

   Données : DATA/pilotes/<id>.json et DATA/temps/<circuit>/<id>.json, un petit fichier par pilote et par circuit. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PUBLIC = path.join(__dirname, 'public'), DATA = path.resolve(process.env.DATA || path.join(__dirname, 'data')), PORT = +(process.env.PORT || 8080), HOST = process.env.HOST || '0.0.0.0', PROXY = process.env.TRUST_PROXY === '1';
globalThis.Sim = require(path.join(PUBLIC, 'sim.js')); const Race = require(path.join(PUBLIC, 'race.js')), { Scores, RULES } = require(path.join(PUBLIC, 'scores.js'));
const NWD = Sim.NW + Sim.NH + 1; // cerveau des IA de drift d'avant la 5.1 : elles roulent encore
const TOP_BOARD = 200, MAX_BODY = 500e3, log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- données ---------- */
// L'identifiant (lettres de tout alphabet) devient un nom de fichier sûr
const file = id => Buffer.from(id).toString('hex') + '.json', DP = path.join(DATA, 'pilotes'), DT = path.join(DATA, 'temps');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') log('Fichier illisible, ignoré :', f, e.message); return null; } };
// Écriture complète ou pas du tout, même si la machine s'arrête au milieu
function write(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.' + process.pid + '.tmp', d = fs.openSync(t, 'w', 0o640); try { fs.writeSync(d, JSON.stringify(v)); fs.fsyncSync(d); } finally { fs.closeSync(d); } fs.renameSync(t, f); }
const pilots = new Map(), boards = new Map(), strip = ({ r, w, ...e }) => e, sha = s => crypto.createHash('sha256').update(s).digest('hex');
function boot() {
  fs.mkdirSync(DP, { recursive: true }); fs.mkdirSync(DT, { recursive: true }); let n = 0;
  for (const f of fs.readdirSync(DP)) if (f.endsWith('.json')) { const p = read(path.join(DP, f)); if (p) pilots.set(p.id, p); }
  for (const t of fs.readdirSync(DT)) if (TRACK.test(t)) { const B = new Map(); for (const f of fs.readdirSync(path.join(DT, t))) if (f.endsWith('.json')) { const L = read(path.join(DT, t, f)); if (Array.isArray(L) && L.length) { B.set(L[0].who, L.map(strip)); n += L.length; } } boards.set(t, B); }
  log(`${pilots.size} pilotes, ${n} temps dans ${DATA}`);
}
// Circuits du jeu (Sim.TRACKS), plus les tracés au hasard : r stade, n Tokyo, c canyon, b forêt
const TRACK = new RegExp(`^(${Object.keys(Sim.TRACKS).join('|')}|[rncb][1-9]\\d{0,3})$`), tracks = new Map();
function track(id) { let t = tracks.get(id); if (!t) { t = Sim.makeTrack(id); tracks.set(id, t); if (tracks.size > 24) { const o = tracks.keys().next().value; tracks.delete(o); Sim.forget(o); } } return t; }

/* ---------- API ---------- */
class Refus extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }
const buckets = new Map(); setInterval(() => buckets.clear(), 60e3).unref();
function limit(ip, what, max) { const k = what + ip, n = (buckets.get(k) || 0) + 1; buckets.set(k, n); if (n > max) throw new Refus(429, 'Trop de demandes, réessaie dans une minute.'); }
const adresse = req => PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
const same = (p, code) => typeof code === 'string' && crypto.timingSafeEqual(Buffer.from(sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))), Buffer.from(p.hash));
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', newCode = () => Array.from(crypto.randomBytes(8), b => ABC[b % 32]).join('').replace(/^(.{4})/, '$1-');
// Le pilote qui demande quelque chose sur ses données : pseudo et code obligatoires
function owner(b, ip) { limit(ip, 'compte', 12); const p = pilots.get(Scores.key(b.name)); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.'); return p; }
// Efface un pilote et ses temps. Les IA entraînées chez lui restent, mais sans son nom.
function forget(id) {
  for (const [t, B] of boards) {
    fs.rmSync(path.join(DT, t, file(id)), { force: true }); B.delete(id);
    const f = path.join(DT, t, file('ia')), L = read(f); if (L?.some(e => e.by === id)) { for (const e of L) if (e.by === id) delete e.by; write(f, L); B.set('ia', L.map(strip)); }
  }
  fs.rmSync(path.join(DP, file(id)), { force: true }); pilots.delete(id);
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
    const t = q.get('track'); if (!TRACK.test(t || '')) throw new Refus(400, 'Circuit inconnu.'); const B = boards.get(t) || new Map(), who = new Set((q.get('who') || '').split(',').slice(0, 8)), rows = [...B.values()].flat().sort((a, c) => a.t - c.t);
    const firsts = new Set([...B.values()].map(L => L[0]).sort((a, c) => a.t - c.t).slice(0, TOP_BOARD)), times = rows.filter((e, i) => i < TOP_BOARD || firsts.has(e) || e.who === 'ia' || who.has(e.who)), names = {}; for (const e of times) for (const k of [e.who, e.by]) if (pilots.has(k)) names[k] = pilots.get(k).name; return { times, names };
  },
  'GET replay'(q) {
    const t = q.get('track'), id = q.get('id'); if (!TRACK.test(t || '')) throw new Refus(400, 'Circuit inconnu.'); for (const [who, L] of boards.get(t) || []) if (L.some(e => e.id === id)) { const e = (read(path.join(DT, t, file(who))) || []).find(x => x.id === id); if (e) return e.r ? { r: e.r } : { w: e.w }; } throw new Refus(404, 'Ce temps n\'existe plus.');
  },
  // Données personnelles : copie complète, ou effacement
  'POST export'(q, b, ip) {
    const p = owner(b, ip), temps = {}, ia = {}; for (const t of boards.keys()) { const L = read(path.join(DT, t, file(p.id))), A = (read(path.join(DT, t, file('ia'))) || []).filter(e => e.by === p.id); if (L?.length) temps[t] = L; if (A.length) ia[t] = A; }
    return { jeu: 'Ghostline', pseudo: p.name, creation: new Date(p.date).toISOString(), temps, ia };
  },
  'POST supprimer'(q, b, ip) { forget(owner(b, ip).id); return { ok: true }; },
  // Un temps : on le rejoue, et c'est le résultat du serveur qui compte
  'POST time'(q, b, ip) {
    limit(ip, 'time', 60); if (!TRACK.test(b.track || '')) throw new Refus(400, 'Circuit inconnu.'); if (b.rules !== RULES) throw new Refus(409, 'La page est trop vieille : recharge-la.');
    const ia = b.who === 'ia', p = pilots.get(ia ? b.by : b.who); if (!p || !same(p, b.code)) throw new Refus(403, 'Pseudo ou code incorrect.');
    const T = track(b.track), e = { t: +b.t }; // au score de drift, le « temps » est une clé entre 1 et 1000 (Sim.cleDe) : 1000 veut dire aucun point
    if (!(T.points ? e.t >= 1 && e.t < 1000 : e.t > 5 && e.t < T.max)) throw new Refus(400, T.points ? 'Score impossible.' : 'Temps impossible.');
    if (ia) { let w; try { w = Race.f32(b.w); } catch { w = []; } if (w.length !== T.nw && !(T.drift && w.length === NWD) || !w.every(Number.isFinite)) throw new Refus(400, 'IA illisible.'); e.w = b.w; }
    else { const r = b.r, steps = Math.ceil(T.max / Sim.DT); if (!Array.isArray(r) || !r.length || r.length % 4 || r.length > 4 * steps || !r.every((v, i) => Number.isInteger(v) && (i % 4 === 0 ? v > 0 && v <= steps : i % 4 === 3 ? v === 0 || v === 1 : Math.abs(v) <= 16))) throw new Refus(400, 'Replay illisible.'); e.r = r; e.d = Race.qualite(b.d); if (b.m === 1) e.m = 1; } // m : tour couru avec les calculs identiques partout (Sim.fixer)
    // tolérance : deux navigateurs peuvent arrondir un calcul autrement, sans que ce soit de la triche
    const R = Race.run(T, e); if (!R.time || Math.abs(R.time - e.t) > .05) { log('Tour refusé :', b.track, 'annoncé', e.t, 'rejoué', R.time, 'départ', e.d || 0, 'calculs', e.m || 0); throw new Refus(422, 'Ce tour rejoué ne donne pas ce temps.'); }
    const f = path.join(DT, b.track, file(ia ? 'ia' : p.id)), L = read(f) || [], n = { id: crypto.randomBytes(9).toString('base64url'), who: ia ? 'ia' : p.id, t: R.time, b: R.bonus, date: Date.now(), rules: RULES, ...(ia ? { gen: Math.max(1, Math.min(1e7, b.gen | 0)), by: p.id, w: e.w } : { r: e.r, ...(e.d ? { d: e.d } : {}), ...(e.m ? { m: 1 } : {}) }) };
    if (L.some(o => o.t === n.t)) return { rank: 0 }; const rank = Scores.insert(L, n); if (rank) { write(f, L); if (!boards.has(b.track)) boards.set(b.track, new Map()); boards.get(b.track).set(n.who, L.map(strip)); } return { rank, id: n.id };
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
else if (cmd === 'supprimer' || cmd === 'nouveau-code') {
  boot(); const id = Scores.key(arg), p = pilots.get(id); if (!p) { console.error('Pseudo inconnu :', arg); process.exit(1); }
  if (cmd === 'supprimer') { forget(id); console.log(`${p.name} et ses temps sont supprimés. Redémarre le serveur.`); } else { const c = newCode(); write(path.join(DP, file(id)), { ...p, hash: sha(c.replace('-', '')) }); console.log(`Nouveau code de ${p.name} : ${c}. Redémarre le serveur.`); }
} else if (cmd) { console.error('Commandes : pilotes, supprimer <pseudo>, nouveau-code <pseudo>'); process.exit(1); }
else { boot(); const s = http.createServer((q, r) => handle(q, r).catch(e => { log(e.stack); r.destroy(); })); s.requestTimeout = 20e3; s.on('upgrade', accueillir); s.on('error', e => { log('Démarrage impossible :', e.message); process.exit(1); }); s.listen(PORT, HOST, () => log(`Jeu ouvert sur http://${HOST}:${PORT}`)); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(() => process.exit(0)); for (const l of liens) l.fermer(1012); /* les salons reprennent tout seuls au redémarrage */ s.closeIdleConnections?.(); setTimeout(() => process.exit(0), 3000).unref(); }); }
