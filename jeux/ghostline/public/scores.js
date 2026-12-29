/* Pilotes (pseudos) et classements. Deux modes, choisis tout seuls :
   - seul : tout reste dans le navigateur ;
   - serveur : la page est servie par server.js, qui garde les pseudos et les temps de tout le monde.
   Une entrée : { id, who, t, b, date, rules, gen?, by? (IA : pseudo de la machine), w? (cerveau IA), r? (touches), d? (qualité du départ, -1 à 2 ; absent : départ normal), m? (1 : calculs identiques partout, voir Sim.fixer), l? (semaine de la ligue où il compte, voir ligue.js), p? (ancien tracé v2),
   t0? (temps d'avant la 9.8, quand les murs rendaient du temps, voir Race.murs), dit? (1 : corrigé, et le pilote en est prévenu) } */
const MURS = 'supprimer';   // anciens temps gonflés par les murs : 'supprimer', ou 'corriger' (gardés, avec le temps que le tour vaut sans les murs). Le serveur et avis.js lisent ce réglage ; avant la première ouverture en 9.9 seulement
const RULES = 2;   // à augmenter si la physique change : les anciens replays ne seraient plus valables
const Scores = (() => {
  const TOP = 10, SEATS = 4, online = typeof document !== 'undefined' && document.documentElement.dataset.server === '1';
  const backend = { get(k) { try { return JSON.parse(localStorage.getItem('mcia:' + k)); } catch { return null; } }, set(k, v) {
    const cle = 'mcia:' + k, s = JSON.stringify(v), ecrire = () => { try { localStorage.setItem(cle, s); return true; } catch { return false; } }; if (ecrire()) return true;
    // Stockage plein : un temps ou un profil vaut plus que l'entraînement gardé des IA, qui se refait
    if (!k.startsWith('t:')) try { for (const x of Object.keys(localStorage)) if (x.startsWith('mcia:t:')) { localStorage.removeItem(x); if (ecrire()) return true; } } catch { /* stockage interdit */ } return false;
  } };
  let n = 0; const uid = () => Date.now().toString(36) + (n++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

  /* ---------- règles communes au navigateur et au serveur ---------- */
  // Deux pseudos qui ne diffèrent que par la casse, les accents ou les espaces sont le même pilote
  const clean = s => String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').replace(/(\p{M}{3})\p{M}+/gu, '$1').trim().slice(0, 16).trim();
  const key = s => clean(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '');
  const RESERVED = new Set(['ia', 'boss', 'tous', 'joueurs']);
  const nameError = s => { const k = key(s); return k.length < 2 ? 'Il faut au moins 2 lettres ou chiffres.' : k.length > 40 ? 'Ce pseudo est trop long.' : RESERVED.has(k) || k in {} /* constructor, __proto__ : ils casseraient les tableaux rangés par pseudo */ ? 'Ce pseudo est réservé.' : ''; };
  // Range un temps dans un top 10 ; renvoie son rang (0 : hors du top 10)
  function insert(L, e) {
    // une IA progresse par miettes : sous 0,1 s d'écart, le nouveau temps remplace l'ancien
    if (e.who === 'ia' && L.some(o => Math.abs(o.t - e.t) < .005)) return 0; if (e.who === 'ia' && L[0] && e.t < L[0].t && L[0].t - e.t < .1) L.shift();
    L.push(e); L.sort((a, b) => a.t - b.t || a.date - b.date); if (L.length > TOP) L.length = TOP; return L.indexOf(e) + 1;
  }

  /* ---------- pilotes sur cet écran ---------- */
  const objet = o => !!o && typeof o === 'object' && !Array.isArray(o), lireNoms = () => { const o = backend.get('names'); return objet(o) ? Object.fromEntries(Object.entries(o).filter(x => typeof x[1] === 'string')) : {}; }; // une sauvegarde abîmée est nettoyée à la lecture
  const names = lireNoms(), old = backend.get('players');
  let seats = backend.get('seats');
  if (!Array.isArray(seats)) {   // reprise des Joueur 1 à 4 de la version précédente
    seats = []; if (Array.isArray(old)) for (const p of old) if (!/^Joueur \d$/.test(p.name) && !nameError(p.name)) { names[p.id] = clean(p.name); if (p.on) seats.push({ id: p.id, name: names[p.id], dev: p.dev }); }
  }
  const pris = new Set(); seats = seats.filter(p => { if (!objet(p) || typeof p.name !== 'string' || nameError(p.name)) return false; if (typeof p.id !== 'string' || !p.id) p.id = key(p.name); if (!/^(zqsd|fleches|pad[0-3])$/.test(p.dev)) p.dev = 'auto'; return !pris.has(p.id) && pris.add(p.id); }).slice(0, SEATS);
  const saveSeats = () => { backend.set('seats', seats); backend.set('names', names); };

  /* ---------- tableaux ---------- */
  const cache = {}; let onchange = () => {}, queue = [online && backend.get('queue') || []].flat().filter(q => objet(q) && q.track && objet(q.e)), sending = false, state = online ? 'attente' : 'seul';
  const propre = b => { const o = {}; for (const w in b) { const L = (Array.isArray(b[w]) ? b[w] : []).filter(e => objet(e) && Number.isFinite(e.t) && e.t > 0).map(e => ({ ...e, id: e.id || uid(), who: w })); if (L.length) o[w] = L.sort((a, c) => a.t - c.t); } return o; };
  const board = tr => cache[tr] ||= (() => { if (online) return {}; const b = backend.get('lb:' + tr); if (objet(b)) return propre(b); const o = {}, pb = backend.get('pb:' + tr); if (pb && pb.t && pb.p) o.p1 = [{ id: uid(), who: 'p1', t: pb.t, b: 0, date: 0, rules: RULES, p: pb.p }]; return o; })();
  const list = (tr, who) => board(tr)[who] || [], all = tr => Object.values(board(tr)).flat().sort((a, b) => a.t - b.t);

  // Des temps faits avant les pseudos, sous « Joueur 1 » : ils reviennent au premier pseudo choisi
  const hasP1 = () => { try { return Object.keys(localStorage).some(k => k.startsWith('mcia:pb:') || k.startsWith('mcia:lb:') && JSON.parse(localStorage.getItem(k)).p1?.length); } catch { return false; } };

  async function api(path, body) {
    const r = await fetch('api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'Le serveur ne répond pas.'), { status: r.status, code: d.code, jeu: !!d.error }); return d;
  }
  // Va chercher le classement du circuit ; les replays ne viennent qu'au moment de courir
  async function sync(tr) {
    if (!online) return; try {
      const d = await api(`board?track=${encodeURIComponent(tr)}&who=${seats.map(s => encodeURIComponent(s.id)).join(',')}`), had = new Map(all(tr).map(e => [e.id, e])), o = {};
      Object.assign(names, d.names); for (const e of d.times) { const h = had.get(e.id); (o[e.who] ||= []).push(h ? { ...h, ...e } : e); } for (const q of queue) if (q.track === tr) insert(o[q.e.who] ||= [], q.e); cache[tr] = o; state = 'ok';
    } catch { state = 'coupé'; } onchange(tr);
  }
  // Range une piste de joueur sur le serveur. e : un tour terminé dessus, que le serveur rejoue avant d'accepter
  async function piste(id, e, seat) { const r = await api('piste', { d: Pistes.donnee(id) || e.donnee, who: seat.id, code: seat.code, t: e.t, r: e.r, dep: e.d || undefined, m: e.m, rules: e.rules || RULES }); Pistes.noter(id, { srv: 1 }); return r; }
  // Envoie les temps en attente ; sans réseau ils restent ici et repartent plus tard
  async function flush() {
    if (!online || sending) return; sending = true; const seen = new Set();
    for (let n = queue.length; n > 0 && queue.length; n--) {
      const { track, e } = queue[0], seat = seats.find(s => s.id === (e.who === 'ia' ? e.by : e.who)) || backend.get('codes')?.[e.who === 'ia' ? e.by : e.who];
      try { if (seat && typeof Pistes !== 'undefined' && Pistes.est(track) && !Pistes.infos(track)?.srv) { if (e.who === 'ia') { queue.shift(); backend.set('queue', queue); continue; } await piste(track, e, seat); } // piste venue d'un code : le serveur la reçoit avec le premier tour
        if (seat) await api('time', { track, who: e.who, by: e.by, code: seat.code, t: e.t, r: e.r, d: e.d || undefined, m: e.m, w: e.w, gen: e.gen, rules: e.rules, ligue: e.l }); } catch (x) {
        // réponse d'un proxy ou d'une page d'attente, pas du jeu : le temps reste ici. Refus du disque ou de l'arbitre : on passe au suivant, il repart plus tard
        if (!x.status || !x.jeu && x.status !== 413 || x.status === 429 || x.status === 503) { state = 'coupé'; break; } if (x.status >= 500) { state = 'coupé'; const q = queue.shift(); if ((q.ratees = (q.ratees || 0) + 1) < 200) queue.push(q); backend.set('queue', queue); continue; } if (e.who !== 'ia') console.warn('Temps refusé par le serveur :', x.message); } /* une IA se rejoue parfois autrement ailleurs : son temps est simplement oublié */
      queue.shift(); backend.set('queue', queue); seen.add(track);
    } sending = false; for (const t of seen) await sync(t); if (seen.size && typeof Ligue !== 'undefined') Ligue.sync();
  }
  if (online) setInterval(flush, 20000);
  // Un autre onglet a gardé un temps ou un pseudo : on relit au lieu de l'écraser à la prochaine sauvegarde
  if (typeof document !== 'undefined') addEventListener('storage', e => { if (!online && e.key?.startsWith('mcia:lb:')) { delete cache[e.key.slice(8)]; onchange(e.key.slice(8)); } else if (e.key === 'mcia:names') Object.assign(names, lireNoms()); });

  /* Une seule fois par navigateur : supprime (ou corrige, voir MURS) les anciens temps gonflés par les murs (Race.murs), y compris ceux que la 9.8 avait recalculés (t0).
     Un tour à la fois, seulement quand `libre()` : jamais pendant une course. Avec un serveur, c'est lui qui s'en charge.
     La liste des temps supprimés va dans « avis:<pilote> », montrée par avis.js. Les temps des IA sont recalculés et gardés. Rend le nombre de temps touchés. */
  async function nettoyer(libre = () => true) {
    if (online || backend.get('murs') >= 2) return 0; const pause = ms => new Promise(ok => setTimeout(ok, ms)); let n = 0, L = [];
    try { L = Object.keys(localStorage).filter(k => k.startsWith('mcia:lb:')).map(k => k.slice(8)); } catch { return 0; }
    for (const tr of L) {
      const o = Sim.TRACKS[tr]; if (o && (!o.drift || o.points) || typeof Circuits !== 'undefined' && !Circuits.valable(tr)) continue; const C = new Map(); let T = null;
      for (const e of all(tr)) { if (!e.r && !e.w || e.dit) continue; if (e.t0) { C.set(e.id, { t: e.t, b: e.b }); continue; } while (!libre()) await pause(1500); await pause(30); try { T ||= Sim.makeTrack(tr); if (!Race.rendTemps(T)) break; const x = Race.murs(T, e); if (x) C.set(e.id, x); } catch { /* replay abîmé : il reste tel quel */ } }
      if (!C.size) continue; while (!libre()) await pause(1500); const B = board(tr), auteur = typeof Pistes !== 'undefined' && Pistes.infos(tr); // relu maintenant : un temps a pu arriver entre-temps
      for (const w of Object.keys(B)) {
        const garde = [], partis = []; for (const e of B[w]) {
          const x = C.get(e.id); if (!x) { garde.push(e); continue; } const avant = e.t0 || e.t; if (auteur && (auteur.t === avant || auteur.t === e.t) && auteur.t !== x.t) Pistes.noter(tr, { t: x.t }); // temps de l'auteur : le même tour sans les murs
          if (w !== 'ia' && x.t - avant > .0005) { const corr = MURS === 'corriger'; partis.push({ id: e.id, c: tr, t: avant, e: e.t, ...(corr ? { n: x.t } : {}) }); if (corr) garde.push({ ...e, t0: avant, t: x.t, b: x.b, dit: 1 }); } else garde.push({ ...e, t0: avant, t: x.t, b: x.b });
        }
        if (partis.length) { // l'avis d'abord : coupé ici, le temps est encore là la prochaine fois
          const A = [backend.get('avis:' + w) || []].flat(), N = partis.filter(p => !A.some(a => a.id === p.id)).map(({ e, ...p }) => p); if (N.length && !backend.set('avis:' + w, [...A, ...N])) return n;
          if (typeof Ligue !== 'undefined') for (const p of partis) Ligue.retirer?.(tr, w, [p.t, p.e], p.n); n += partis.length;
        }
        if (garde.length) B[w] = garde.sort((a, b) => a.t - b.t); else delete B[w];
      }
      if (!backend.set('lb:' + tr, B)) return n; onchange(tr);
    } backend.set('murs', 2); return n;
  }

  return {
    MURS, nettoyer, TOP, SEATS, RULES, backend, api, piste, online, names, seats, uid, clean, key, nameError, insert, list, all, sync, flush, saveSeats,
    get state() { return state; }, set onchange(f) { onchange = f; }, get pending() { return queue.length; },
    // Installe un pilote sur une place. code : seulement pour reprendre un pseudo déjà créé ailleurs (mode serveur)
    async claim(i, name, code) {
      const bad = nameError(name); if (bad) throw new Error(bad); name = clean(name); let id = key(name), s;
      if (seats.some((p, k) => k !== i && key(p.name) === id)) throw new Error('Ce pilote est déjà sur cet écran.');
      if (online) { const mine = Object.values(backend.get('codes') || {}).find(c => c.id === id); s = await api('join', { name, code: code || mine?.code }); const codes = backend.get('codes') || {}; codes[s.id] = { id: s.id, code: s.code }; backend.set('codes', codes); }
      else { const known = Object.keys(names).find(k => key(names[k]) === id), legacy = !names.p1 && hasP1(); s = { id: known || (legacy ? 'p1' : id), name: known && known !== seats[i]?.id ? names[known] : name }; /* son propre pseudo peut changer d'accent ou de casse */ }
      names[s.id] = s.name; seats[i] = { id: s.id, name: s.name, dev: seats[i]?.dev || 'auto', code: s.code }; saveSeats(); return seats[i];
    },
    leave(i) { seats.splice(i, 1); saveSeats(); },
    name: who => who === 'ia' ? 'IA' : names[who] || who.replace(/^p(\d)$/, 'Joueur $1'),
    best: tr => all(tr)[0] || null, get: (tr, id) => all(tr).find(e => e.id === id) || null,
    // Complète des temps venus du serveur avec leurs touches ou leur cerveau
    async need(tr, L) { await Promise.all(L.filter(e => e && !e.r && !e.w && !e.p && !e.brain).map(async e => { try { Object.assign(e, await api(`replay?track=${encodeURIComponent(tr)}&id=${encodeURIComponent(e.id)}`)); } catch { e.missing = true; } })); },
    add(tr, who, e) {
      const B = board(tr); e = { id: uid(), who, date: Date.now(), rules: RULES, ...e }; if (who === 'ia' && online) e.by = seats[0]?.id;
      const rank = insert(B[who] ||= [], e); let saved = true; if (rank || online && e.l) { if (!online) saved = backend.set('lb:' + tr, B); else if (who !== 'ia' || e.by) { queue.push({ track: tr, e }); saved = backend.set('queue', queue); flush(); } } return { rank, entry: e, saved };
    },
  };
})();
if (typeof module !== 'undefined') module.exports = { Scores, RULES, MURS };
