#!/usr/bin/env node
/* Serveur de « Ghostline ». Aucune dépendance : Node 18 ou plus suffit.
   Il sert le jeu et range des données (pseudos, temps, replays) ; les courses tournent chez les joueurs.
   Chaque temps reçu est rejoué ici avant d'être accepté.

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
    else { const r = b.r, steps = Math.ceil(T.max / Sim.DT); if (!Array.isArray(r) || !r.length || r.length % 4 || r.length > 4 * steps || !r.every((v, i) => Number.isInteger(v) && (i % 4 === 0 ? v > 0 && v <= steps : i % 4 === 3 ? v === 0 || v === 1 : Math.abs(v) <= 16))) throw new Refus(400, 'Replay illisible.'); e.r = r; }
    // tolérance : deux navigateurs peuvent arrondir un calcul autrement, sans que ce soit de la triche
    const R = Race.run(T, e); if (!R.time || Math.abs(R.time - e.t) > .05) throw new Refus(422, 'Ce tour rejoué ne donne pas ce temps.');
    const f = path.join(DT, b.track, file(ia ? 'ia' : p.id)), L = read(f) || [], n = { id: crypto.randomBytes(9).toString('base64url'), who: ia ? 'ia' : p.id, t: R.time, b: R.bonus, date: Date.now(), rules: RULES, ...(ia ? { gen: Math.max(1, Math.min(1e7, b.gen | 0)), by: p.id, w: e.w } : { r: e.r }) };
    if (L.some(o => o.t === n.t)) return { rank: 0 }; const rank = Scores.insert(L, n); if (rank) { write(f, L); if (!boards.has(b.track)) boards.set(b.track, new Map()); boards.get(b.track).set(n.who, L.map(strip)); } return { rank, id: n.id };
  },
};

/* ---------- fichiers du jeu ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' }, files = new Map();
(function scan(d, u) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) scan(p, u + f.name + '/'); else { const type = TYPES[path.extname(f.name)]; if (!type) continue; const raw = fs.readFileSync(p), v = { type, raw, gz: f.name.endsWith('.woff2') ? null : zlib.gzipSync(raw), tag: `"${sha(raw).slice(0, 20)}"` }; files.set(u + f.name, v); if (u + f.name === '/index.html') files.set('/', v); } } })(PUBLIC, '/');
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'" };

async function handle(req, res) {
  let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400, { ...SAFE, 'content-type': 'text/plain; charset=utf-8' }); res.end('Adresse illisible'); return; } // « GET // »
  const send = (s, o) => { const d = JSON.stringify(o), z = d.length > 1400 && /gzip/.test(req.headers['accept-encoding'] || ''); res.writeHead(s, { ...SAFE, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(z ? zlib.gzipSync(d) : d); };
  if (u.pathname.startsWith('/api/')) {
    try {
      const f = Object.hasOwn(API, `${req.method} ${u.pathname.slice(5)}`) && API[`${req.method} ${u.pathname.slice(5)}`]; if (!f) throw new Refus(404, 'Adresse inconnue.');
      const ip = PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress; limit(ip, 'tout', 600); let b = {};
      if (req.method === 'POST') { if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Refus(415, 'JSON attendu.'); const L = []; let n = 0; for await (const c of req) { if ((n += c.length) > MAX_BODY) throw new Refus(413, 'Envoi trop gros.'); L.push(c); } try { b = JSON.parse(Buffer.concat(L)); } catch { throw new Refus(400, 'JSON illisible.'); } if (!b || typeof b !== 'object') throw new Refus(400, 'JSON illisible.'); }
      send(200, await f(u.searchParams, b, ip));
    } catch (e) { if (!(e instanceof Refus)) log('Erreur', req.method, u.pathname, e.stack); send(e.status || 500, { error: e instanceof Refus ? e.message : 'Erreur du serveur.', code: e.code instanceof Object ? undefined : e instanceof Refus ? e.code : undefined }); } return;
  }
  const f = files.get(u.pathname); if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(f ? 405 : 404, { ...SAFE, 'content-type': 'text/plain; charset=utf-8' }); res.end(f ? 'Méthode refusée' : 'Page introuvable'); return; }
  const h = { ...SAFE, 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': u.pathname.startsWith('/lib/') ? 'public, max-age=604800' : 'no-cache' }; if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, h); res.end(); return; }
  const z = f.gz && /gzip/.test(req.headers['accept-encoding'] || ''), d = z ? f.gz : f.raw; res.writeHead(200, { ...h, 'content-length': d.length, ...(z ? { 'content-encoding': 'gzip' } : {}) }); res.end(req.method === 'HEAD' ? undefined : d);
}

/* ---------- démarrage, ou commande d'administration ---------- */
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'pilotes') { boot(); for (const p of pilots.values()) console.log(p.name, new Date(p.date).toLocaleString('fr-FR')); }
else if (cmd === 'supprimer' || cmd === 'nouveau-code') {
  boot(); const id = Scores.key(arg), p = pilots.get(id); if (!p) { console.error('Pseudo inconnu :', arg); process.exit(1); }
  if (cmd === 'supprimer') { forget(id); console.log(`${p.name} et ses temps sont supprimés. Redémarre le serveur.`); } else { const c = newCode(); write(path.join(DP, file(id)), { ...p, hash: sha(c.replace('-', '')) }); console.log(`Nouveau code de ${p.name} : ${c}. Redémarre le serveur.`); }
} else if (cmd) { console.error('Commandes : pilotes, supprimer <pseudo>, nouveau-code <pseudo>'); process.exit(1); }
else { boot(); const s = http.createServer((q, r) => handle(q, r).catch(e => { log(e.stack); r.destroy(); })); s.requestTimeout = 20e3; s.on('error', e => { log('Démarrage impossible :', e.message); process.exit(1); }); s.listen(PORT, HOST, () => log(`Jeu ouvert sur http://${HOST}:${PORT}`)); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(() => process.exit(0)); s.closeIdleConnections?.(); setTimeout(() => process.exit(0), 3000).unref(); }); }
