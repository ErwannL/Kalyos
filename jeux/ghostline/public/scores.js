/* Pilotes (pseudos) et classements. Deux modes, choisis tout seuls :
   - seul : tout reste dans le navigateur ;
   - serveur : la page est servie par server.js, qui garde les pseudos et les temps de tout le monde.
   Une entrée : { id, who, t, b, date, rules, gen?, by? (IA : pseudo de la machine), w? (cerveau IA), r? (touches), d? (qualité du départ, -1 à 2 ; absent : départ normal), m? (1 : calculs identiques partout, voir Sim.fixer), p? (ancien tracé v2) } */
const RULES = 2;   // à augmenter si la physique change : les anciens replays ne seraient plus valables
const Scores = (() => {
  const TOP = 10, SEATS = 4, online = typeof document !== 'undefined' && document.documentElement.dataset.server === '1';
  const backend = { get(k) { try { return JSON.parse(localStorage.getItem('mcia:' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('mcia:' + k, JSON.stringify(v)); return true; } catch { return false; } } };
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
  const names = backend.get('names') || {}, old = backend.get('players');
  let seats = backend.get('seats');
  if (!Array.isArray(seats)) {   // reprise des Joueur 1 à 4 de la version précédente
    seats = []; if (Array.isArray(old)) for (const p of old) if (!/^Joueur \d$/.test(p.name) && !nameError(p.name)) { names[p.id] = clean(p.name); if (p.on) seats.push({ id: p.id, name: names[p.id], dev: p.dev }); }
  }
  const saveSeats = () => { backend.set('seats', seats); backend.set('names', names); };

  /* ---------- tableaux ---------- */
  const cache = {}; let onchange = () => {}, queue = online && backend.get('queue') || [], sending = false, state = online ? 'attente' : 'seul';
  const board = tr => cache[tr] ||= (() => { if (online) return {}; const b = backend.get('lb:' + tr); if (b) return b; const o = {}, pb = backend.get('pb:' + tr); if (pb && pb.t && pb.p) o.p1 = [{ id: uid(), who: 'p1', t: pb.t, b: 0, date: 0, rules: RULES, p: pb.p }]; return o; })();
  const list = (tr, who) => board(tr)[who] || [], all = tr => Object.values(board(tr)).flat().sort((a, b) => a.t - b.t);

  // Des temps faits avant les pseudos, sous « Joueur 1 » : ils reviennent au premier pseudo choisi
  const hasP1 = () => { try { return Object.keys(localStorage).some(k => k.startsWith('mcia:pb:') || k.startsWith('mcia:lb:') && JSON.parse(localStorage.getItem(k)).p1?.length); } catch { return false; } };

  async function api(path, body) {
    const r = await fetch('api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'Le serveur ne répond pas.'), { status: r.status, code: d.code }); return d;
  }
  // Va chercher le classement du circuit ; les replays ne viennent qu'au moment de courir
  async function sync(tr) {
    if (!online) return; try {
      const d = await api(`board?track=${encodeURIComponent(tr)}&who=${seats.map(s => encodeURIComponent(s.id)).join(',')}`), had = new Map(all(tr).map(e => [e.id, e])), o = {};
      Object.assign(names, d.names); for (const e of d.times) { const h = had.get(e.id); (o[e.who] ||= []).push(h ? { ...h, ...e } : e); } for (const q of queue) if (q.track === tr) insert(o[q.e.who] ||= [], q.e); cache[tr] = o; state = 'ok';
    } catch { state = 'coupé'; } onchange(tr);
  }
  // Envoie les temps en attente ; sans réseau ils restent ici et repartent plus tard
  async function flush() {
    if (!online || sending) return; sending = true; const seen = new Set();
    while (queue.length) {
      const { track, e } = queue[0], seat = seats.find(s => s.id === (e.who === 'ia' ? e.by : e.who)) || backend.get('codes')?.[e.who === 'ia' ? e.by : e.who];
      try { if (seat) await api('time', { track, who: e.who, by: e.by, code: seat.code, t: e.t, r: e.r, d: e.d || undefined, m: e.m, w: e.w, gen: e.gen, rules: e.rules }); } catch (x) { if (!x.status || x.status >= 500 || x.status === 429) { state = 'coupé'; break; } if (e.who !== 'ia') console.warn('Temps refusé par le serveur :', x.message); } /* une IA se rejoue parfois autrement ailleurs : son temps est simplement oublié */
      queue.shift(); backend.set('queue', queue); seen.add(track);
    } sending = false; for (const t of seen) await sync(t);
  }
  if (online) setInterval(flush, 20000);

  return {
    TOP, SEATS, RULES, backend, online, names, seats, uid, clean, key, nameError, insert, list, all, sync, flush, saveSeats,
    get state() { return state; }, set onchange(f) { onchange = f; }, get pending() { return queue.length; },
    // Installe un pilote sur une place. code : seulement pour reprendre un pseudo déjà créé ailleurs (mode serveur)
    async claim(i, name, code) {
      const bad = nameError(name); if (bad) throw new Error(bad); name = clean(name); let id = key(name), s;
      if (seats.some((p, k) => k !== i && key(p.name) === id)) throw new Error('Ce pilote est déjà sur cet écran.');
      if (online) { const mine = Object.values(backend.get('codes') || {}).find(c => c.id === id); s = await api('join', { name, code: code || mine?.code }); const codes = backend.get('codes') || {}; codes[s.id] = { id: s.id, code: s.code }; backend.set('codes', codes); }
      else { const known = Object.keys(names).find(k => key(names[k]) === id), legacy = !names.p1 && hasP1(); s = { id: known || (legacy ? 'p1' : id), name: known ? names[known] : name }; }
      names[s.id] = s.name; seats[i] = { id: s.id, name: s.name, dev: seats[i]?.dev || 'auto', code: s.code }; saveSeats(); return seats[i];
    },
    leave(i) { seats.splice(i, 1); saveSeats(); },
    name: who => who === 'ia' ? 'IA' : names[who] || who.replace(/^p(\d)$/, 'Joueur $1'),
    best: tr => all(tr)[0] || null, get: (tr, id) => all(tr).find(e => e.id === id) || null,
    // Complète des temps venus du serveur avec leurs touches ou leur cerveau
    async need(tr, L) { await Promise.all(L.filter(e => e && !e.r && !e.w && !e.p && !e.brain).map(async e => { try { Object.assign(e, await api(`replay?track=${encodeURIComponent(tr)}&id=${encodeURIComponent(e.id)}`)); } catch { e.missing = true; } })); },
    add(tr, who, e) {
      const B = board(tr); e = { id: uid(), who, date: Date.now(), rules: RULES, ...e }; if (who === 'ia' && online) e.by = seats[0]?.id;
      const rank = insert(B[who] ||= [], e); let saved = true; if (rank) { if (!online) saved = backend.set('lb:' + tr, B); else if (who !== 'ia' || e.by) { queue.push({ track: tr, e }); saved = backend.set('queue', queue); flush(); } } return { rank, entry: e, saved };
    },
  };
})();
if (typeof module !== 'undefined') module.exports = { Scores, RULES };
