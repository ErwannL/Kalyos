/* Une course, sans aucun affichage : la même classe pourra tourner sur un serveur.
   Les voitures ne se touchent pas, donc chaque tour est entièrement décrit par ses touches :
   le rejouer redonne exactement le même temps, ce qui sert de fantôme et de contrôle anti-triche. */
const Race = (() => {
  const Q = 16, q = v => Math.round(Math.max(-1, Math.min(1, v)) * Q) / Q;
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const f32 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
  // Enregistre les touches par paquets [durée, volant, gaz, frein à main, ...]
  class Recorder { constructor() { this.a = []; } push(s, g, h) { const a = this.a, n = a.length; s = Math.round(s * Q); g = Math.round(g * Q); if (n && a[n - 3] === s && a[n - 2] === g && a[n - 1] === h) a[n - 4]++; else a.push(1, s, g, h); } }
  /* Mise en route pendant le compte à rebours : le régime monte avec l'accélérateur, redescend sans lui.
     Au « Partez », il doit être dans la zone verte. Trop haut trop longtemps, le moteur se noie : il faut attendre un peu qu'il reprenne.
     La même classe sert aux joueurs (Session) et aux fantômes, dont le burn-out n'est qu'une image. */
  class Allumage {
    constructor() { Object.assign(this, { regime: Allumage.RALENTI, gaz: 0, volant: 0, frein: 0, trop: 0, noye: 0, noyades: 0, rupteur: false, chaleur: 0, brule: 0, t: 0 }); }
    pas(volant, gaz, frein = 0) {
      const D = Sim.DT, A = Allumage; this.t += D; this.volant = volant; this.gaz = gaz = Math.max(0, gaz); this.frein = frein; this.rupteur = false;
      if (this.noye > 0) { this.noye -= D; this.regime = Math.max(0, this.regime - D * 1.6); } // il tousse et ne répond plus
      else {
        this.regime = Math.max(A.RALENTI, this.regime + (gaz * A.MONTE - (1 - gaz) * A.TOMBE) * D); if (this.regime > 1) { this.regime = .955; this.rupteur = true; }
        this.trop = this.regime > A.ROUGE ? this.trop + D : Math.max(0, this.trop - D * .6); if (this.trop > A.PATIENCE) { this.noye = A.NOYE; this.noyades++; this.trop = 0; }
      }
      const b = gaz > .05 && !this.noye ? Math.max(0, Math.min(1, (this.regime - .24) / .5)) : 0; this.brule += (b - this.brule) * Math.min(1, D * 9); this.chaleur = Math.max(0, Math.min(1, this.chaleur + (this.brule * .75 - .16) * D));
    }
    niveau() { const r = this.regime, A = Allumage; return this.noye > 0 ? -1 : r >= A.PARFAIT[0] && r <= A.PARFAIT[1] ? 2 : r >= A.VERT[0] && r <= A.VERT[1] ? 1 : 0; }
  }
  Object.assign(Allumage, { RALENTI: .12, MONTE: .9, TOMBE: .75, VERT: [.6, .86], PARFAIT: [.67, .79], ROUGE: .88, PATIENCE: .8, NOYE: 1.2 });
  const qualite = d => d === -1 || d === 1 || d === 2 ? d : 0;
  // Pilote d'un adversaire : cerveau, replay de touches (avec la qualité de son départ), ou ancien tracé de la v2
  function driver(track, e) {
    const d = e.r ? qualite(e.d) : 0, m = e.r && e.m === 1; if (!d && !m) return conduire(track, e); let f = null;
    return c => { if (!f) { f = conduire(track, e); if (m) Sim.fixer(track, c); if (d) Sim.lancer(c, d); } f(c); };
  }
  function conduire(track, e) {
    if (e.brain || e.w) { const w = e.brain || f32(e.w); return c => Sim.drive(track, c, w, true); }
    if (e.r) { let i = 0, k = 0; const a = e.r; return c => { if (i >= a.length) return Sim.step(track, c, 0, c.vf > 1 ? -.5 : 0, true); Sim.step(track, c, a[i + 1] / Q, a[i + 2] / Q, true, a[i + 3]); if (++k >= a[i]) { i += 4; k = 0; } }; }
    const p = e.p; return c => { c.tick++; c.t += Sim.DT; const f = c.tick / 3, i = Math.floor(f) * 3; if (i + 5 >= p.length) { if (!c.done) { c.done = true; c.time = e.t; c.s = track.LR; } c.vf *= .96; return; } const u = f % 1, x = p[i] + (p[i + 3] - p[i]) * u, y = p[i + 1] + (p[i + 4] - p[i + 1]) * u; c.vf = Math.hypot(x - c.x, y - c.y) / Sim.DT; c.x = x; c.y = y; c.h = p[i + 2] + (p[i + 5] - p[i + 2]) * u; const g = Math.round(y - track.y0) * track.W + Math.round(x - track.x0), n = track.I[g]; if (n >= 0) { let s = track.S[n]; if (c.t < 5 && s > track.L / 2) s -= track.L; c.s = s; } };
  }
  // Refait une course entière. `split` : pour chaque mètre, le temps déjà couru, ou les points déjà marqués en mode drift au score
  function run(track, e, max = track.max) {
    const c = Sim.newCar(track), d = driver(track, e), split = [], tas = [], touches = e.r && !e.w && !e.brain ? e.r.reduce((a, v, i) => i % 4 ? a : a + v, 0) * Sim.DT : 0; let m = 0, still = 0;
    // une voiture arrêtée longtemps ne repartira pas, sauf si le joueur a encore des touches à jouer
    while (!c.done && !c.dead && c.t < max) { d(c); if (c.tasN > tas.length) tas.push([c.tasK, Math.floor(c.s / track.L)]); while (m <= c.s) split[m++] = track.points ? c.pts : c.t - c.bonus; still = Math.abs(c.vf) < .5 && c.t > Math.max(5, touches) ? still + 1 : 0; if (still > 240) break; }
    return { time: c.done ? c.time : 0, pts: c.pts, bonus: c.bonus, mange: c.mange, split, tas };
  }
  /* Trajectoire de course : la plus tendue possible entre les bords, qui passe au milieu des tas `L` (numéros) et contourne les autres du côté de la voie conseillée.
     On écarte le moins possible la courbure de zéro (somme des carrés), un point tous les PASV mètres, chacun corrigé à son tour. */
  const PASV = 5;
  function voieTas(T, L = []) {
    if (!T.tas) return T.voie; const n = Math.floor(T.N / PASV), h = T.N / n, h2 = h * h, bas = new Float64Array(n), haut = new Float64Array(n), K = new Float64Array(n), v = new Float64Array(n), V = new Float32Array(T.N), W = T.voie || V, at = i => (Math.round(i * h) + T.N) % T.N;
    for (let i = 0; i < n; i++) { for (let d = -2; d <= 2; d++) K[i] += T.K[(at(i) + d + T.N) % T.N] / 5; bas[i] = 2.1 - T.hw; haut[i] = T.hw - 2.1; v[i] = W[at(i)]; }
    const pris = new Map(), front = q => T.tas.filter(p => Math.abs(p.i - q.i) < 9).reduce((a, p) => Math.min(a, p.i), 1e9); for (const k of L) if (!pris.has(front(T.tas[k]))) pris.set(front(T.tas[k]), k); // un seul par rangée : le premier de la liste
    T.tas.forEach((q, k) => { const c = Math.round(q.i / h), z = pris.get(front(q)), ici = z === undefined ? W[q.i] : T.tas[z].off, m = q.r + 1.7; for (let d = -1; d <= 1; d++) { const i = (c + d + n) % n; if (z !== undefined) { if (z === k && !d) bas[i] = haut[i] = Math.max(1.7 - T.hw, Math.min(T.hw - 1.7, q.off)); } else if (ici < q.off) haut[i] = Math.min(haut[i], q.off - m); else bas[i] = Math.max(bas[i], q.off + m); } });
    for (let i = 0; i < n; i++) if (bas[i] > haut[i]) bas[i] = haut[i] = (bas[i] + haut[i]) / 2;
    const c = i => (v[(i + 1) % n] - 2 * v[(i + n) % n] + v[(i + n - 1) % n]) / h2 + K[(i + n) % n]; // courbure de la trajectoire
    for (let it = 0; it < 900; it++) for (let j = 0; j < n; j++) { const i = it & 1 ? n - 1 - j : j; v[i] = Math.max(bas[i], Math.min(haut[i], v[i] - 1.5 * h2 * (c(i - 1) - 2 * c(i) + c(i + 1)) / 6)); }
    for (let q = 0; q < T.N; q++) { const x = q / h, i = Math.floor(x), u = x - i, w = u * u * (3 - 2 * u); V[q] = v[i % n] * (1 - w) + v[(i + 1) % n] * w; }
    for (let it = 0; it < 6; it++) for (let q = 0; q < T.N; q++) V[q] = (V[(q + T.N - 1) % T.N] + 2 * V[q] + V[(q + 1) % T.N]) / 4; return V;
  }
  // Tas qui font gagner du temps quand on les prend bien au milieu, du plus payant au moins payant (un pilote rapide les essaie un par un, une seule fois par circuit)
  // PAYANTS : réponses déjà calculées (node verif-tas.js casse,... table), valables tant que la pose du circuit n'a pas changé ; sinon on recalcule (2 s).
  const payants = new WeakMap(), pose = T => T.tas.reduce((a, q) => (a * 31 + q.i * 7 + Math.round(q.off * 10) + q.genre.length) % 1000003, 7), PAYANTS = {
    casse: [293860, [13, 9, 5, 10, 6, 14, 7, 11, 15, 2, 3, 8, 4, 1, 16]],
    marche: [433165, [2, 1, 4, 12, 5, 8, 9, 6, 3, 13, 10, 14, 16, 17, 15, 7, 0]],
    bonshommes: [742139, [4, 9, 1, 16, 10, 15, 2, 6, 17, 5, 14, 3, 12, 11, 13]],
    convoi: [493897, [2, 14, 5, 15, 6, 12, 3, 16, 7, 13, 11]],
    scierie: [962978, [5, 12, 6, 13, 1, 2, 9, 11, 15, 16, 17, 10, 3, 7]],
  };
  function tasPayants(T) {
    if (!T.tas || !T.tas.length) return []; let L = payants.get(T); if (L) return L; const su = PAYANTS[T.id]; if (su && su[0] === pose(T)) { payants.set(T, L = su[1]); return L; } const o = { adh: (T.phy ? T.phy.grip * .66 : T.drift ? 17 : 19) * 1.3 }, a = essai(T, { ...o, tas: [] }); L = [];
    if (a) T.tas.forEach((q, k) => { const e = essai(T, { ...o, tas: [k] }); if (e && a.t - e.t > .03) L.push([k, a.t - e.t]); }); L = L.sort((x, y) => y[1] - x[1]).map(x => x[0]); payants.set(T, L); return L;
  }
  /* Pilote d'essai : un conducteur simple et régulier, écrit à la main, qui rend un tour en touches comme un joueur.
     Il donne un adversaire dès la première course, avant que les IA sachent conduire. `r.adh` : courage en virage ; les autres réglages ont une bonne valeur par défaut. */
  function essai(track, r = {}) {
    const T = track, N = T.N, c = Sim.newCar(T), rec = new Recorder(), V = r.tas ? voieTas(T, r.tas) : T.voie, P = T.points, F = T.phy, X = T.X, Y = T.Y;
    const { adh = P ? 40 : F ? F.grip * .66 : T.drift ? 17 : 19, frein = P ? 33 : F?.frein < 30 ? 30 : 38, vise = P ? 14 : 8, loin = P ? .4 : .38, angle = .42, vmax = 99 } = r; let sens = 1;
    // courbure à venir, avec les écarts demandés par les obstacles
    const K = new Float32Array(N); if (r.tas) for (let q = 0; q < N; q++) K[q] = Math.max(.002, Math.abs(T.K[q] + (V[(q + 7) % N] - 2 * V[q] + V[(q + N - 7) % N]) / 49)); // vraie courbure de la trajectoire
    else for (let q = 0; q < N; q++) K[q] = Math.max(.002, Math.abs(T.K[q]) + (V && !P ? Math.abs(V[(q + 6) % N] - 2 * V[q] + V[(q + N - 6) % N]) / 36 : 0));
    while (!c.done && c.t < T.max) {
      const v = c.vf; let loin1 = Math.round(vise + v * loin); if (T.tas && !r.tas) for (const q of T.tas) { const m = (q.i - c.idx + N) % N; loin1 = Math.min(loin1, Math.max(14, m + 9)); } // le prudent ne coupe pas devant un tas
      const i = (c.idx + loin1) % N, o = V && !P ? V[i] : 0; let e = Math.atan2(Y[i] + T.TX[i] * o - c.y, X[i] - T.TY[i] * o - c.x) - (P ? Math.atan2(c.vy, c.vx) : c.h), g = v > vmax ? 0 : 1, st, h = 0;
      e -= Math.round(e / 2 / Math.PI) * 2 * Math.PI; for (let d = 0; d < 130; d += 2) if (v * v > adh / K[(c.idx + d) % N] + frein * d) { g = -1; break; }
      if (P) { let k = 0; for (let d = 5; d < 30; d += 5) k += T.K[(c.idx + d) % N]; if (Math.abs(k) > .03) sens = Math.sign(k); const f = sens * angle + (v > 5 ? Math.atan2(c.vl, v) : 0); st = e * 4.8 + f * 1.8; h = v > 12 && f * sens > .5 ? 1 : 0; } else st = e * 4;
      st = q(st); rec.push(st, g, h); Sim.step(T, c, st, g, true, h);
    }
    return c.done ? { t: c.time, b: c.bonus, r: rec.a, touche: c.hits } : null;
  }
  /* Fantôme de niveau choisi : le pilote d'essai réglé pour finir tout près de `but` (un temps, ou une clé de score). Renvoie null s'il n'y arrive pas à 3 % près (15 % au score).
     Les essais déjà faits sur un circuit resservent pour les demandes suivantes. */
  const essais = new WeakMap(), ECART = .03;
  const audace = (T, k, style = 'malin') => { const b = T.phy ? T.phy.grip * .66 : T.drift ? 17 : 19; return { k, adh: b * k, frein: Math.max(12, 38 * (k < 1 ? k : 1 + (k - 1) * .35)), vmax: k < .7 ? 20 + 60 * k : 99, vise: T.objets?.length > 12 ? 14 : 8, ...(T.tas ? STYLES[style](T) : {}) }; };
  /* Sur les circuits à tas, trois façons de rouler, pour que les adversaires ne se ressemblent pas : le malin ne prend que les tas qui paient,
     le prudent suit la voie qui les contourne tous, le casse-cou fonce dans chacun. */
  const STYLES = { malin: T => ({ tas: tasPayants(T) }), prudent: () => ({}), cassecou: T => ({ tas: T.tas.map((_, k) => k).sort((a, b) => Math.abs(T.tas[a].off) - Math.abs(T.tas[b].off)) }) }, ORDRE = Object.keys(STYLES);
  function fantome(track, but, sauf) { // sauf : tours déjà pris par d'autres
    const T = track, P = T.points, val = e => P ? Sim.ptsDe(e.t) : e.t, V = P ? Sim.ptsDe(but) : but, mieux = e => P ? val(e) >= V : val(e) <= V, ecart = e => sauf?.has(e.r) ? 9 : Math.abs(val(e) / V - 1) + (mieux(e) ? 0 : ECART / 4);
    const style = T.tas ? ORDRE[(sauf?.size || 0) % 3] : undefined; // le deuxième adversaire est prudent, le troisième casse-cou
    let L = essais.get(T); const ajoute = r => { const e = essai(T, r); if (e) L.push({ ...e, k: r.k, style }); return e; }, siens = () => T.tas ? L.filter(e => e.style === style) : L;
    if (!L) { essais.set(T, L = []); if (P) for (const [vise, angle, adh, frein, loin] of [[14, .42, 40], [16, .5, 34], [12, .34, 48], [14, .29, 42, 41, .55], [15, .35, 36, 11, .57], [23, .26, 38, 18, .33], [14, .2, 30], [9.7, .37, 38.7, 15.3, .66], [13.2, .29, 39, 15.9, .68], [24.3, .32, 45.5, 18, .3], [14, .17, 24]]) ajoute({ k: angle, vise, angle, adh, frein, loin }); else if (!T.tas) for (const k of [.45, .8, 1.15, 1.7]) ajoute(audace(T, k)); }
    if (T.tas && !siens().length) for (const k of style === 'prudent' ? [.45, .8, 1.15, 1.7] : [.3, .6, 1, 1.3]) ajoute(audace(T, k, style));
    if (P) { L.reste ||= [[15, .35, 28, 11, .57], [14, .29, 32, 41, .55], [23, .26, 30, 18, .33], [14, .42, 32], [16, .2, 30], [15, .35, 24, 11, .57], [14, .29, 26, 41, .55], [16, .2, 26], [23, .26, 24, 18, .33]]; while (L.reste.length && !L.some(e => ecart(e) < .15)) { const [vise, angle, adh, frein, loin] = L.reste.shift(); ajoute({ k: 0, vise, angle, adh, frein, loin }); } } // score modeste : les mêmes pilotes, plus prudents
    if (!P) for (let n = 0; n < 4; n++) { // on resserre entre le plus lent des plus rapides et le plus rapide des plus lents
      const F = siens(); if (F.some(e => ecart(e) < .006)) break; const S = F.filter(e => !mieux(e)).sort((a, b) => a.t - b.t)[0], R = F.filter(e => mieux(e)).sort((a, b) => b.t - a.t)[0], k = S && R ? S.k + (R.k - S.k) * Math.max(.1, Math.min(.9, (S.t - V * .997) / (S.t - R.t))) : R ? R.k * .8 : S ? S.k * 1.3 : 0; if (!k || k > 4 || k < .2 || F.some(e => Math.abs(e.k - k) < .002)) break; if (!ajoute(audace(T, k, style))) break;
    }
    const proche = X => [...X].sort((a, b) => ecart(a) - ecart(b))[0]; let e = proche(siens()); if (T.tas && !(e && ecart(e) < ECART)) e = proche(L); return e && ecart(e) < 9 && Math.abs(val(e) / V - 1) < (P ? .15 : ECART) ? { t: e.t, b: e.b, r: e.r } : null;
  }
  // Tours du pilote d'essai déjà connus sur ce circuit, du meilleur au moins bon. `pousser` : on lui demande d'abord de prendre tous les risques.
  function essaisDe(track, pousser) {
    if (!essais.has(track)) fantome(track, track.points ? Sim.cleDe(Sim.ptsDe(Sim.repere(track))) : Sim.repere(track)); const L = essais.get(track);
    if (pousser && !track.points && !L.pousse) { L.pousse = true; if (track.tas) for (const [k, style] of [[1.15, 'malin'], [1.4, 'malin'], [1.25, 'cassecou'], [1.9, 'prudent']]) { const e = essai(track, audace(track, k, style)); if (e) L.push({ ...e, k, style }); } else for (const k of [1.3, 2.2, 2.6]) { const e = essai(track, audace(track, k)); if (e) L.push({ ...e, k }); } }
    return [...L].sort((a, b) => a.t - b.t);
  }
  // Un temps de joueur est valable si ses touches redonnent bien ce temps
  /* Jusqu'à la 9.7, glisser contre un mur rendait du temps comme un vrai drift. La conduite n'a pas changé : on rejoue l'ancien tour et on retire ce que les murs avaient donné.
     Rend { t, b } corrigés, ou null si ce temps n'a rien à corriger (déjà bon, ou rejoué autrement sur cette machine). */
  const rendTemps = T => !!T.drift && !T.points && T.bonus !== 0;
  function murs(track, e) {
    if (!rendTemps(track) || !e.r && !e.w || e.t0) return null; const r = run(track, e); if (!r.time || r.mange < 1e-9) return null;
    const vieux = Math.abs(r.time - r.mange - e.t); return vieux > .05 || vieux > Math.abs(r.time - e.t) ? null : { t: vieux < 1e-6 ? r.time : e.t + r.mange, b: Math.max(0, (e.b || 0) - r.mange) };
  }
  const verify = (track, e) => { const r = run(track, e); return !!r.time && Math.abs(r.time - e.t) < 1e-6; };

  const ARRET = 720; // écran partagé : pas de course (12 s) sans toucher aux commandes, à l'arrêt, avant l'abandon
  const PAS = 12; // les points sont notés tous les 12 m, pour comparer deux pilotes au même endroit
  class Session {
    // humans : [{ id, name, color, read() -> [volant, gaz, frein à main] }] ; rivals : [{ name, color, entry, tag }]
    constructor(track, humans, rivals, ref) {
      this.track = track; this.wait = 1.8; this.parti = false; this.ref = ref || null; this.over = false; this.events = [];
      const mk = o => ({ ...o, c: Sim.newCar(track), res: 0, jal: [], d: 0, dep: new Allumage() }); this.humans = humans.map(h => ({ ...mk(h), human: true, rec: new Recorder() })); for (const h of this.humans) Sim.fixer(track, h.c); // l'entrée enregistrée porte alors m: 1
      this.rivals = rivals.map(r => ({ ...mk(r), go: r.go || driver(track, r.entry) })); this.all = [...this.humans, ...this.rivals];
    }
    // Compte à rebours : les joueurs font patiner leurs pneus sur place. `prep` lit leurs commandes pendant l'attente, si elles diffèrent de `read`.
    chauffer() { this.wait -= Sim.DT; for (const h of this.humans) if (!h.auto) h.dep.pas(...(h.prep || h.read)()); if (this.wait <= 0) this.partir(); }
    partir() { this.parti = true; for (const h of this.humans) { h.d = h.auto ? 0 : h.dep.niveau(); Sim.lancer(h.c, h.d); } for (const r of this.rivals) r.d = qualite(r.entry.d); }
    tick() {
      if (this.wait > 0) return this.chauffer(); if (!this.parti) this.partir(); const T = this.track;
      for (const r of this.all) {
        const c = r.c; c.px = c.x; c.py = c.y; c.ph = c.h; c.pz = c.alt;
        if (r.reseau) r.go(c, this, r); /* ami en direct : salon.js place sa voiture */
        else if (r.human && !c.done) { if (r.auto) r.auto(c); else { const [a, b, h] = r.read(), s = q(a), g = q(b), k = h ? 1 : 0; r.rec.push(s, g, k); Sim.step(T, c, s, g, true, k); r.arret = s || g > 0 || k || Math.abs(c.vf) > 1 ? 0 : (r.arret || 0) + 1; } }
        else if (r.human || c.done && T.open || c.done && !r.entry.p && (r.entry.r || c.vf < 30) /* ligne passée : ses touches s'arrêtent là, il freine en suivant la route comme en course */) Sim.step(T, c, Math.max(-1, Math.min(1, -c.off * .08)), c.vf > 1 ? -.6 : 0, true); else r.go(c);
        if (T.points && !c.done) { const k = Math.floor(c.s / PAS); if (k >= 0 && r.jal[k] === undefined) r.jal[k] = c.pts; }
        if (c.done && !r.res && !r.hors) { r.res = c.time; r.bonus = c.bonus; this.events.push(r); }
      }
      // Un pilote parti boire un verre ne retient pas les autres : dès qu'un joueur est arrivé, une voiture immobile et sans commande abandonne (pas de temps, donc rien au classement)
      const H = this.humans; if (H.length > 1 && !this.over && H.some(h => h.res)) for (const h of H) if (!this.sursis) h.arret = Math.min(h.arret || 0, ARRET - 301); /* au moins cinq secondes pour repartir, le temps de l'annoncer */ else if (!h.c.done && !h.auto && h.arret > ARRET) h.c.done = h.abandon = h.hors = true;
      if (H.some(h => h.res)) this.sursis = true; if (!this.over && H.every(h => h.c.done)) this.over = true;
    }
    // Points d'un pilote au même endroit du parcours que `moi` (ou à l'endroit où il en est, s'il est derrière) : écart en points, + = devant moi
    avance(o, moi) {
      if (o === moi) return 0; if (o.c.done && moi.c.done) return o.c.pts - moi.c.pts;
      let k = Math.min(o.c.done ? 1e9 : Math.floor(o.c.s / PAS), moi.c.done ? 1e9 : Math.floor(moi.c.s / PAS)); while (k > 0 && (o.jal[k] === undefined || moi.jal[k] === undefined)) k--;
      return k < 0 ? 0 : (o.jal[k] || 0) - (moi.jal[k] || 0);
    }
    // Classement en direct, vu par `moi`. Au score : les points au même endroit. Sinon : temps d'arrivée, puis distance (en comptant le bonus de drift)
    order(moi = this.humans[0] || this.all[0]) {
      if (this.track.points) { const E = new Map(this.all.map(o => [o, this.avance(o, moi)])); return [...this.all].sort((a, b) => E.get(b) - E.get(a) || b.c.s - a.c.s); }
      return [...this.all].sort((a, b) => a.res && b.res ? a.res - b.res : a.res ? -1 : b.res ? 1 : (b.c.s + (b.c.av || 0) + b.c.bonus * 28) - (a.c.s + (a.c.av || 0) + a.c.bonus * 28));
    }
  }
  return { Session, ARRET, Allumage, qualite, driver, run, murs, rendTemps, verify, essai, voieTas, tasPayants, poseTas: pose, essaisDe, fantome, b64, f32 };
})();
if (typeof module !== 'undefined') module.exports = Race;
