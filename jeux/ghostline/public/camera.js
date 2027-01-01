/* Regard : caméras de course. Logique seule (positions, angles, commandes du regard) ; world.js pose la caméra, game.js lit les commandes.
   Repère du circuit : x, y, altitude z ; un angle positif tourne à gauche. Règle générale : la voiture peut être de travers, le regard reste vers la route. */
const Regard = (() => {
  const borne = (x, a, b) => Math.max(a, Math.min(b, x)), tourne = a => Math.atan2(Math.sin(a), Math.cos(a)), ecart = (a, b) => tourne(a - b);
  const vers = (v, but, k, dt) => v + (but - v) * (1 - Math.exp(-k * dt));
  // Réglages (clé `camera` des réglages du jeu)
  const DEFAUT = { dist: 1, haut: 1, champ: 0, antici: 1, regard: 'retour', inverse: false, secousses: 1, transp: 1, copilote: true };
  const o = { ...DEFAUT }, regler = r => Object.assign(o, DEFAUT, r);
  const VUES = { suivre: 'Poursuite', proche: 'Poursuite proche', haute: 'Poursuite haute', avant: 'Capot', capot: 'Cockpit', helico: 'Hélico bas', circuit: 'Circuit entier' };
  // Vues de poursuite : recul, hauteur, garde au sol, champ de vision, et point visé devant la voiture
  const POURSUITE = { suivre: [6.7, 2.5, 1.7, 60, 1], proche: [5.1, 1.75, 1.2, 63, .95], haute: [10.4, 4.7, 2.6, 57, 1] };
  // Ce que chaque décor pose au bord de la route : [hauteur, sortie permise à la caméra au-delà du bord, herbes et buissons plus loin]
  const BORDS = { stade: [1, 1.2, .3], tokyo: [1.15, .3, 0], touge: [.95, .5, 1.1], canyon: [.7, .6, .5], boue: [.7, .8, 1.2] };

  /* Cadre : zone de l'image où ma voiture entière doit tenir, en parts de demi-image depuis le centre (g : gauche, d : droite, b : bas).
     Sur ordinateur, elle s'écarte peu du centre. Au doigt, mobile.js donne la place libre entre les commandes, au-dessus du compteur. */
  const CADRE = { g: -.44, d: .44, b: -.9 }, cadre = { ...CADRE }, cadrer = z => Object.assign(cadre, CADRE, z);
  const doux = (x, m) => m > .01 ? m * Math.tanh(x / m) : 0; // borne sans cassure
  // Les quatre coins de la voiture au sol et au toit, vus de P : [avant, côté droit, hauteur] pour un regard de cap A
  function coins(P, A, f, z) {
    const L = [], ca = Math.cos(A), sa = Math.sin(A), ch = Math.cos(f.h), sh = Math.sin(f.h);
    for (const a of [-2.15, 2.15]) for (const b of [-.95, .95]) { const x = f.x + ch * a - sh * b - P[0], y = f.y + sh * a + ch * b - P[1], av = x * ca + y * sa, cote = x * sa - y * ca; L.push([av, cote, z - P[2]], [av, cote, z + 1.15 - P[2]]); } return L;
  }
  // De combien tourner le regard pour que la voiture tienne entre les bords gauche et droit du cadre
  function recadrer(P, A, f, z, tang, th) {
    let plus = 0; for (let n = 0; n < 2; n++) {
      let x0 = 9, x1 = -9; for (const [av, cote, h] of coins(P, A + plus, f, z)) { const x = cote / Math.max(.5, av * Math.cos(tang) + h * Math.sin(tang)) / th; if (x < x0) x0 = x; if (x > x1) x1 = x; }
      const g = Math.max(0, cadre.g - x0), d = Math.max(0, x1 - cadre.d), dep = g && d ? (g - d) / 2 : g - d; if (Math.abs(dep) < .002) break; const m = (x0 + x1) / 2; plus += dep * th / (1 + m * m * th * th);
    } return borne(plus, -.6, .6);
  }

  /* ---------- commandes du regard, une par joueur ---------- */
  // u, q : lacet et hauteur demandés ; du, dq : part posée à la souris ou au doigt ; zoom : distance ; libre : secondes avant le retour
  const joueurs = [0, 1, 2, 3].map(() => ({ u: 0, q: 0, du: 0, dq: 0, zoom: 1, repos: 9, tenu: 0, derriere: false, hT: 9, hR: 0, hS: 0, hC: 0 }));
  const touches = {}, GAUCHE = { zqsd: 'KeyQ', fleches: 'Delete' }, DROITE = { zqsd: 'KeyE', fleches: 'PageDown' }, ARRIERE = { zqsd: 'KeyX', fleches: 'End' };
  const TOUCHES = new Set([GAUCHE, DROITE, ARRIERE].flatMap(Object.values)), COTE = 1.15;
  const presse = (K, dev) => ['zqsd', 'fleches'].some(k => (dev === k || dev === 'tout') && touches[K[k]]);
  const zoneMorte = v => Math.abs(v) < .16 ? 0 : Math.sign(v) * (Math.abs(v) - .16) / .84;
  function lire(i, dev, dt, pads) { // pads : liste, ou fonction qui rend la manette d'un périphérique
    const j = joueurs[i]; if (!j) return; const g = typeof pads === 'function' ? pads(dev) : dev === 'tout' ? pads[0] : dev && dev.startsWith('pad') ? pads[+dev[3]] : null, fige = o.regard === 'verrou';
    let u = (presse(GAUCHE, dev) ? COTE : 0) - (presse(DROITE, dev) ? COTE : 0), q = 0;
    if (g && !fige && g.mapping !== '') { /* sans plan standard, l'axe 2 est souvent une gâchette, à -1 au repos */ const x = zoneMorte(g.axes[2] || 0), y = zoneMorte(g.axes[3] || 0); if (x) u = -x * Math.abs(x) * 2.1; q = y * .8 * (o.inverse ? -1 : 1); }
    j.derriere = presse(ARRIERE, dev) || !!g?.buttons[11]?.pressed || !!g?.buttons[4]?.pressed;
    if (fige) j.du = j.dq = 0; else if (!j.tenu) { j.repos += dt; if (o.regard === 'retour' && j.repos > .8) { j.du = vers(tourne(j.du), 0, 2.6, dt); j.dq = vers(j.dq, 0, 2.6, dt); } }
    j.u = vers(j.u, u, u ? 9 : 6, dt); j.q = vers(j.q, q, 7, dt);
  }
  const bouger = (i, dx, dy) => { const j = joueurs[i]; if (!j || o.regard === 'verrou') return; j.du = borne(j.du - dx, -3.1, 3.1); j.dq = borne(j.dq + dy * (o.inverse ? -1 : 1), -.35, 1.1); j.repos = 0; };
  const zoomer = (i, k) => { const j = joueurs[i]; if (j) j.zoom = borne(j.zoom * k, .62, 1.9); };
  const centrer = i => { const j = joueurs[i]; if (j) { j.du = j.dq = 0; j.zoom = 1; } }, relacher = () => { for (const k in touches) touches[k] = false; for (const j of joueurs) { j.tenu = 0; j.derriere = false; } };
  const remettre = () => { relacher(); for (const j of joueurs) Object.assign(j, { u: 0, q: 0, du: 0, dq: 0, hT: 9 }); };
  /* Choc contre un tas : la caméra recule un instant, le champ s'ouvre, l'image tremble brièvement. Rien ne ralentit la course. i : rang du joueur ; cote -1..1 : décalage du choc. */
  const HEURTS = { feuilles: [.35, .3], bonhomme: [.7, .75], pneus: [1, 1] };
  function heurter(i, force = .5, genre = 'feuilles', cote = 0) {
    const j = joueurs[i]; if (!j) return; const [r, s] = HEURTS[genre] || HEURTS.feuilles, f = .35 + .65 * (Number.isFinite(force) ? borne(force, 0, 1) : .5), calme = typeof document !== 'undefined' && document.body.classList.contains('calme') || typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
    j.hT = 0; j.hR = r * f * (calme ? .25 : 1); j.hS = calme ? 0 : s * f * o.secousses; j.hC = Number.isFinite(cote) ? borne(cote, -1, 1) : 0;
  }
  /* Souris et doigts sur l'image nue du jeu : le volant et les pédales sont d'autres éléments, ils gardent leurs doigts.
     actif() : vrai pendant la conduite ; vue(x, y) : rang du joueur dont l'écran est touché. */
  function brancher(toile, actif, vue) {
    const doigts = new Map(); let pince = 0; const tenir = () => { for (let i = 0; i < 4; i++) joueurs[i].tenu = [...doigts.values()].filter(d => d.i === i).length; };
    toile.addEventListener('pointerdown', e => { if (!actif()) return; const i = vue(e.clientX, e.clientY), t = e.timeStamp, j = joueurs[i]; if (!j) return; if (t - (j.clic || 0) < 320 && !doigts.size) centrer(i); j.clic = t; doigts.set(e.pointerId, { i, x: e.clientX, y: e.clientY, souris: e.pointerType === 'mouse' }); try { toile.setPointerCapture(e.pointerId); } catch { /* doigt déjà parti */ } pince = 0; tenir(); });
    toile.addEventListener('pointermove', e => {
      const d = doigts.get(e.pointerId); if (!d) return; if (d.souris && !e.buttons) { doigts.delete(e.pointerId); tenir(); return; } /* bouton relâché hors de la page, ou sur un menu du navigateur */ const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; if (!actif()) return; const L = [...doigts.values()].filter(q => q.i === d.i);
      if (L.length > 1) { const n = Math.hypot(L[0].x - L[1].x, L[0].y - L[1].y); if (pince) zoomer(d.i, borne(pince / Math.max(20, n), .8, 1.25)); pince = n; return; } // deux doigts : distance
      const k = d.souris ? .0052 : 2.6 / Math.max(320, Math.min(innerWidth, innerHeight)); bouger(d.i, dx * k, dy * k * .7);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) toile.addEventListener(n, e => { if (doigts.delete(e.pointerId)) { pince = 0; tenir(); } });
    toile.addEventListener('wheel', e => { if (!actif()) return; e.preventDefault(); zoomer(vue(e.clientX, e.clientY), Math.exp(borne(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * .0011)); }, { passive: false });
    addEventListener('keydown', e => { if (TOUCHES.has(e.code) && actif() && !(e.ctrlKey && !(typeof Input !== 'undefined' && Input.down.ControlRight)) && !e.metaKey && !e.altKey) { touches[e.code] = true; e.preventDefault(); } }); addEventListener('keyup', e => { touches[e.code] = false; if (e.key === 'Meta') relacher(); }); addEventListener('blur', () => { doigts.clear(); pince = 0; relacher(); });
  }

  /* ---------- lecture du circuit ---------- */
  // Rang de la route sous (x, y), cherché autour du dernier connu
  function rang(T, x, y, depart, avant = 10, arriere = 10) {
    let k = 0, best = 1e9; const n = depart === undefined ? T.N : arriere + avant + 1; for (let j = 0; j < n; j++) { const i = depart === undefined ? j : borneRang(T, depart - arriere + j), d = (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (d < best) { best = d; k = i; } } return best > 900 && depart !== undefined ? rang(T, x, y) : k;
  }
  // Circuit ouvert : la route s'arrête aux deux bouts (coupe) au lieu de boucler
  function borneRang(T, i) { i = (i % T.N + T.N) % T.N; return i; }
  function plusLoin(T, i, d) { if (!T.open) return borneRang(T, i + Math.round(d)); const c = T.coupe ?? T.N - 1, k = (i - c - 1 + T.N * 2) % T.N; return borneRang(T, c + 1 + Math.min(T.N - 1, k + Math.round(d))); }
  // Tunnels et galeries annoncés par les décors (T.toits : [début, fin, hauteur]) : hauteur permise à la caméra au rang r, qui descend doucement avant l'entrée
  // Sur les circuits à étages, la route du dessus est aussi un plafond : dessous du tablier à 1,1 m sous la chaussée
  const tabliers = new WeakMap();
  function tablier(T, r) {
    if (!T.etages) return 1e9; let H = tabliers.get(T); if (!H) {
      const N = T.N, C = 12, G = new Map(), R = T.hw + 5; H = new Float32Array(N).fill(1e9); tabliers.set(T, H); for (let i = 0; i < N; i += 2) { const k = Math.floor(T.X[i] / C) + ',' + Math.floor(T.Y[i] / C); if (!G.has(k)) G.set(k, []); G.get(k).push(i); }
      const n = Math.ceil(R / C); for (let i = 0; i < N; i++) { const a = Math.floor(T.X[i] / C), b = Math.floor(T.Y[i] / C); for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (const j of G.get((a + x) + ',' + (b + y)) || []) { const d = T.Z[j] - T.Z[i]; if (d > 3.5 && d < 30 && (T.X[j] - T.X[i]) ** 2 + (T.Y[j] - T.Y[i]) ** 2 < R * R) H[i] = Math.min(H[i], d - 2); } }
      for (let q = 0; q < 2 * N; q++) { const i = q % N, p = (i + N - 1) % N; H[i] = Math.min(H[i], H[p] + .17); } for (let q = 2 * N - 1; q >= 0; q--) { const i = q % N, p = (i + 1) % N; H[i] = Math.min(H[i], H[p] + .17); }
    } return H[r];
  }
  function plafond(T, r) { let h = tablier(T, r); for (const s of [0, T.open ? T.fin : T.N]) { const l = Math.abs(((r - s) % T.N + T.N * 1.5) % T.N - T.N / 2); h = Math.min(h, 4.8 + Math.max(0, l - 5) * .17); } /* portique de la ligne : partout, même non annoncé */ for (const n in T.toits) { const [a, b, z] = T.toits[n], c = (a + b) / 2, l = Math.abs(((r - c) % T.N + T.N * 1.5) % T.N - T.N / 2) - (b - a) / 2; h = Math.min(h, z - 1.1 + Math.max(0, l - 5) * .17); } return h; }
  // Parois que l'altitude du sol ne connaît pas (falaises du canyon) : circuit -> f(x, y), distance à la plus proche. Hors de T, qui part dans l'atelier
  const parois = new WeakMap(), colonnes = new WeakMap();
  // Colonnes des ponts : la caméra s'en écarte peu à peu, vers la route, au lieu de les frôler. Rend [x, y]
  function contourner(T, X, Y, z, r) {
    const L = colonnes.get(T); if (!L) return [X, Y]; const tx = T.TX[r], ty = T.TY[r], off = (Y - T.Y[r]) * tx - (X - T.X[r]) * ty; let o = off;
    for (const p of L) { const dx = p.x - X, dy = p.y - Y; if (dx * dx + dy * dy > 144 || z > p.haut + 1 || z < p.bas) continue; const l = Math.abs(dx * tx + dy * ty), op = off + dy * tx - dx * ty, s = Math.sign(op) || 1, reste = s * (op - off); if (reste < -p.r - .3) continue; // déjà de l'autre côté
      const large = p.r + 2.1, k = 1 - Math.min(1, Math.max(0, (l - 2) / 7)), kk = k * k * (3 - 2 * k), max = Math.abs(op) - large; if (s * o > max) o += (s * max - o) * kk; }
    X -= ty * (o - off); Y += tx * (o - off); for (const p of L) { if (z > p.haut + 1 || z < p.bas) continue; const dx = X - p.x, dy = Y - p.y, d = Math.hypot(dx, dy) || 1, m = p.r + 1.7; if (d < m) { X += dx / d * (m - d); Y += dy / d * (m - d); } }
    return [X, Y];
  }
  const altitude = (T, i) => T.Z ? T.Z[i] : 0;
  // Hauteur de ce qui peut cacher la vue en (x, y) : route, tremplin, bord de route ou terrain
  function relief(T, x, y, sol) {
    const g = Math.round(y - T.y0) * T.W + Math.round(x - T.x0), dedans = x > T.x0 && y > T.y0 && x < T.x0 + T.W - 1 && y < T.y0 + T.H - 1, i = !dedans ? -1 : T.etages && T.ici !== undefined ? Sim.rang(T, x, y, T.ici) : T.I[g]; if (i < 0 || i === undefined) return sol(x, y) + BORDS[T.theme][2];
    const a = x - T.X[i], b = y - T.Y[i], off = b * T.TX[i] - a * T.TY[i], z = altitude(T, i), d = Math.abs(off); if (d < T.hw + .2) return z + (T.sauts?.length ? Sim.rampe(T, T.S[i] + a * T.TX[i] + b * T.TY[i], off) : 0);
    return d < T.hw + 1.4 ? z + BORDS[T.theme][0] : Math.max(z - 3, sol(x, y)) + BORDS[T.theme][2];
  }
  // De combien monter pour voir la route en Q depuis P ? Rend 0 si elle est déjà visible ou si monter ne suffirait pas
  function lever(T, P, Q, sol, max) {
    let m = 0; for (let k = 1; k < 13; k++) { const t = k / 13.5, x = P[0] + (Q[0] - P[0]) * t, y = P[1] + (Q[1] - P[1]) * t, z = P[2] + (Q[2] - P[2]) * t, r = (relief(T, x, y, sol) + .2 - z) / (1 - t); if (r > m) m = r; if (m > max * 1.6) return 0; } return Math.min(m, max);
  }

  /* ---------- caméras ----------
     v0 : la vue (garde son état dans v0.regard) ; f : voiture affichée { x, y, h, vf, vl, alt } ; env : { T, sol(x, y), z, aspect, saut, oeil, calme, pente }.
     Rend { p, t, fov, haut } en repère du circuit, et règle v0.axe pour la transparence. */
  function suivre(v0, rangVue, mode, f, dt, snap, env) {
    const T = env.T, e = v0.regard || (v0.regard = {}), j = joueurs[rangVue] || joueurs[0], v = Math.max(0, f.vf || 0), neuf = snap || e.T !== T || e.mode !== mode; e.T = T; e.mode = mode; if (dt > .1) dt = .1;
    const i = e.i = rang(T, f.x, f.y, T.etages && f.idx !== undefined ? f.idx : neuf ? undefined : e.i), k = Math.min(1, v / 12), route = Math.atan2(T.TY[i], T.TX[i]), endroit = Math.cos(ecart(route, f.h)) > -.2 ? 1 : 0;
    // Cap de base : là où la voiture va vraiment, tiré vers la route
    let cap = f.h + Math.atan2(f.vl || 0, Math.max(8, v)) * (T.drift ? .82 : .5) * Math.min(1, v / 15); cap += borne(ecart(route, cap), -.7, .7) * .42 * k * endroit * Math.min(1, o.antici);
    // Virage à venir : deux points de la route, à environ une et deux secondes
    const i1 = plusLoin(T, i, 13 + v * .55), i2 = plusLoin(T, i, 24 + v * 1.1), a1 = Math.atan2(T.Y[i1] - f.y, T.X[i1] - f.x), a2 = Math.atan2(T.Y[i2] - f.y, T.X[i2] - f.x), d1 = ecart(a1, cap), d2 = d1 + ecart(a2, a1);
    const but = endroit * o.antici * Math.min(1, .3 + v / 22) * borne(d1 * .4 + d2 * .6, -.82, .82);
    if (neuf) { e.cap = cap; e.d = but; e.dv = 0; e.z = env.z; e.haut = 0; e.tete = 0; e.pt = undefined; e.n = 0; } else {
      const da = ecart(cap, e.cap), vifCap = 3 + 6 * Math.min(1, Math.abs(da) / .09); e.cap += da * (1 - Math.exp(-vifCap * dt)); /* petites corrections du volant : la voiture bouge à l'écran, pas la caméra */ const w = 4.6, n = dt > .04 ? 3 : 1; for (let q = 0; q < n; q++) { const h = dt / n; e.dv += ((but - e.d) * w * w - 2 * w * e.dv) * h; e.d += e.dv * h; }
      const vz = (env.z - e.zb) / Math.max(dt, .004); e.vz = Math.abs(vz) < 14 ? vers(e.vz || 0, vz, 8, dt) : e.vz || 0; e.z = vers(e.z + e.vz * dt, env.z, 9, dt); e.z = borne(e.z, env.z - 1.2, env.z + 1.2); }
    e.zb = env.z; const u = j.derriere ? Math.PI : tourne(j.u + j.du), q = borne(j.derriere ? 0 : j.q + j.dq, -.35, 1.15), coin = j.derriere ? 0 : 1 - Math.min(1, Math.abs(u) / .7);
    const vue = Math.abs(v0.derriere === undefined ? 0 : v0.derriere - (j.derriere ? 1 : 0)); v0.derriere = j.derriere ? 1 : 0; if (vue) e.pt = undefined; // vue arrière : coupe franche
    const cos = Math.cos, sin = Math.sin, debout = Math.max(0, Math.atan(.38 / env.aspect) * 360 / Math.PI - 60), /* écran debout : champ plus haut, pour garder les côtés de la route */ demi = Math.atan(Math.tan((60 + debout + o.champ) * Math.PI / 360) * env.aspect), rate = (60 + o.champ + v * .1);
    let P, A, tang, fov;
    if (mode === 'capot' || mode === 'avant') {
      // À bord : la tête tourne vers la sortie du virage, sans quitter le pare-brise
      const tete = endroit * borne((ecart(e.cap, f.h) + e.d * .75) * .62, -.5, .5) * Math.min(1, o.antici); e.tete = neuf ? tete : vers(e.tete, tete, 5, dt);
      const [ex, ey, ez = 0] = env.oeil, large = Math.abs(u) > 1.9, dehors = large ? [-2.35, ey + .25, 0] : mode === 'avant' ? [ex + 1.05, ey + (T.theme === 'canyon' ? .3 : .12), 0] : [ex, ey, ez], co = cos(f.h), si = sin(f.h);
      P = [f.x + co * dehors[0] + si * dehors[2], f.y + si * dehors[0] - co * dehors[2], e.z + dehors[1] + env.pente * dehors[0]]; A = f.h + e.tete * coin + (large || mode === 'avant' ? u : borne(u, -1.9, 1.9));
      const c = cos(A - f.h); tang = (env.tang ?? Math.atan(env.pente + (f.tang || 0))) * c - (mode === 'avant' ? .085 : .07) - q * .5; fov = mode === 'avant' ? 70 : 74; if (o.champ) fov += o.champ * .7; e.haut = 0;
    } else {
      const helico = mode === 'helico', [recul, hausse, garde, champ, vise] = POURSUITE[mode] || [13.5, 9.5, 5, 56, 0], S = env.saut, d = e.d * coin, flanc = .23 * 1.03 / Math.tan(demi) * 6.7 / recul, limite = Math.atan(Math.max(.04, (d > 0 ? cadre.d : -cadre.g) - flanc) * Math.tan(demi)), rel = doux(d * .52, limite), orbite = e.cap + d - rel + u;
      let b = (recul * (1 + debout * .008) * o.dist * j.zoom + v * .03 + S.k * 2.1) * cos(Math.max(0, q)), h = (hausse + borne(env.oeil[1] - 1.1, 0, .8) * 1.4) * o.haut * (.55 + .45 * j.zoom * o.dist) + v * .012 + S.k * .85 + sin(q) * recul * o.dist * j.zoom;
      // Reste au-dessus de la route : ni dans un mur, ni dans un talus
      let X = f.x - cos(orbite) * b, Y = f.y - sin(orbite) * b; if (!helico) {
        const r = rang(T, X, Y, i, 14, 30), a = X - T.X[r], c = Y - T.Y[r], off = c * T.TX[r] - a * T.TY[r], lim = T.hw + BORDS[T.theme][1], trop = borne(off, -lim, lim) - off; if (trop) { X -= T.TY[r] * trop; Y += T.TX[r] * trop; }
        if (T.open && (r === T.coupe || r === T.coupe + 1)) { const s = r === T.coupe ? 1 : -1, l = s * (a * T.TX[r] + c * T.TY[r]) - T.hw - 4.6; if (l > 0) { X -= s * l * T.TX[r]; Y -= s * l * T.TY[r]; } } // bout de route : passe au-dessus des barrières basses, reste devant ce qui est haut
        for (const m of T.objets || []) { const x = X - m.x, y = Y - m.y; if (x * x + y * y > 90 || m.haut + .4 < h) continue; const cm = cos(m.h), sm = sin(m.h), l = x * cm + y * sm, w = y * cm - x * sm, L = m.L / 2 + .7, W = m.l / 2 + .7; if (Math.abs(l) < L && Math.abs(w) < W) h = Math.max(h, m.haut + .5 - .8 * Math.max(0, Math.max(Math.abs(l) / L, Math.abs(w) / W) - .6)); }
        const pres = Math.hypot(X - f.x, Y - f.y); if (pres < 4.4) h += (4.4 - pres) * .55;
      }
      if (helico) { // falaise, talus ou butte entre la voiture et l'hélico : on se rapproche au lieu d'entrer dedans
        let k = 1; const x = X - f.x, y = Y - f.y, mur = parois.get(T); for (let q = 1; q < 13; q++) if (relief(T, f.x + x * q / 9, f.y + y * q / 9, env.sol) > e.z + h - 3.5 || mur && mur(f.x + x * q / 9, f.y + y * q / 9) < 2.8 && env.sol(f.x + x * q / 9, f.y + y * q / 9) > e.z - 4) { k = Math.max(.1, (q - 3) / 9); break; }
        e.pres = neuf ? k : vers(e.pres ?? 1, k, k < e.pres ? 14 : 2, dt); X = f.x + x * e.pres; Y = f.y + y * e.pres;
      }
      let toit = 1e9, rc = i; { rc = rang(T, X, Y, i, 14, 34); e.toit = neuf || e.toit === undefined ? Math.min(14, plafond(T, rc) + altitude(T, rc) - e.z) : vers(e.toit, Math.min(14, plafond(T, rc) + altitude(T, rc) - e.z), 12, dt); toit = e.toit > 13.5 ? 1e9 : e.toit + e.z - (helico ? .9 : 0);
        if (helico) { const g = borne((13 - e.toit) / 5, 0, 1), a = X - T.X[rc], c = Y - T.Y[rc], off = c * T.TX[rc] - a * T.TY[rc], trop = (borne(off, -T.hw - .4, T.hw + .4) - off) * g; X -= T.TY[rc] * trop; Y += T.TX[rc] * trop; } } // l'hélico descend et se glisse sous le toit
      [X, Y] = contourner(T, X, Y, e.z + h, rc);
      const plancher = relief(T, X, Y, env.sol), sous = Math.abs(plancher - e.z) < 9 ? plancher + (plancher > e.z + 1.2 ? .8 : garde) : -1e9; const appui = Math.max(0, sous - e.z - h); e.appui = neuf ? appui : vers(e.appui || 0, appui, appui > e.appui ? 14 : 3, dt); let z = e.z + h + e.appui; // un tremplin sous la caméra la soulève sans à-coup
      // Crête, talus, rambarde ou tremplin devant : on monte juste ce qu'il faut
      if (!helico && dt > 0 && (e.n = (e.n || 0) + 1) % 3 === 0 || neuf) { let m = 0; if (coin > .5 && o.antici) for (const loin of [38, 66, 92]) { const r = plusLoin(T, i, loin); m = Math.max(m, lever(T, [X, Y, z], [T.X[r], T.Y[r], altitude(T, r) + .3], env.sol, 2.6)); } e.monte = m * Math.min(1, o.antici) * coin; }
      e.haut = neuf ? e.monte || 0 : vers(e.haut, e.monte || 0, (e.monte || 0) > e.haut ? 2.2 : 1.1, dt); z = Math.min(z + e.haut, toit); P = [X, Y, z];
      // Regard : la voiture sur le côté, la sortie du virage au milieu. Le point visé garde l'assiette de la route
      A = orbite + rel; const loin = helico ? 10 + v * .35 : S.loin * vise, tx = f.x + cos(A) * loin, ty = f.y + sin(A) * loin, part = helico ? .5 : .4 + .32 * Math.min(1, (f.alt || 0) / .8) - .2 * S.k, i3 = plusLoin(T, i, loin), zv = e.z * part + (coin > .3 ? altitude(T, i3) : e.z) * (1 - part) + (helico ? 0 : 1);
      const pres = Math.atan2(zv - z, Math.hypot(tx - X, ty - Y)), iv = plusLoin(T, i, 30 + v * .5), fond = Math.atan2(altitude(T, iv) + .5 - z, Math.hypot(T.X[iv] - X, T.Y[iv] - Y)), part2 = helico ? 0 : .42 * coin * Math.min(1, o.antici); tang = pres * (1 - part2) + borne(fond, pres - .3, pres + .2) * part2 - q * .12; fov = champ + debout + o.champ + v * .24 + S.k * 3;
    }
    // Ma voiture reste entière dans le cadre : d'abord en largeur, puis au-dessus du compteur
    if (mode !== 'capot' && mode !== 'avant') {
      const part = Math.min(1, coin * 2), tv = Math.tan((e.fov || fov) * Math.PI / 360), plus = part ? recadrer(P, A, f, e.z, e.pt ?? tang, tv * env.aspect) * part : 0; e.plus = neuf ? plus : vers(e.plus || 0, plus, 12, dt); A += e.plus;
      if (part) { let bas = 9; for (const [av, , h] of coins(P, A, f, e.z)) bas = Math.min(bas, Math.atan2(h, Math.max(.5, av))); const max = bas + Math.atan(-cadre.b * tv); if (tang > max) tang += (max - tang) * part; }
    }
    // Tangage doux et borné : jamais de hochement
    if (e.pt === undefined || neuf || mode === 'capot' || mode === 'avant') e.pt = tang; else e.pt += borne((tang - e.pt) * (1 - Math.exp(-6 * dt)), -.7 * dt, .7 * dt);
    e.fov = neuf ? fov : vers(e.fov, fov, 9, dt); const ct = cos(e.pt);
    // Ligne du regard à dégager : voiture, puis deux points de la route
    const n1 = plusLoin(T, i, 20 + v * .25), n2 = plusLoin(T, i, 46 + v * .6), fort = Math.min(1, Math.abs(e.d) * 2.4 + (e.haut || 0) * .4); // Corde du prochain virage : bord intérieur, là où la route tourne le plus. C'est elle que les voitures de devant ne doivent pas cacher
    let kc = 0, nc = -1; for (let q = 12; q < 34 + v * 1.1; q += 3) { const r = plusLoin(T, i, q), c = Math.abs(T.K[r]); if (c > kc * 1.05) { kc = c; nc = r; } else if (kc > .012 && c < kc * .5) break; } if (kc < .008) nc = n1; const bc = kc < .008 ? 0 : Math.sign(T.K[nc]) * T.hw * .85, C = [T.X[nc] - T.TY[nc] * bc, T.Y[nc] + T.TX[nc] * bc, altitude(T, nc) + .4]; e.c = neuf || !e.c ? C : e.c.map((q, k) => vers(q, C[k], 5, dt)); e.vir = vers(neuf ? 0 : e.vir || 0, Math.max(fort, Math.min(1, kc * 40)) * endroit, 6, dt);
    v0.axe = { force: o.transp, vir: e.vir, corde: e.c, moi: f, z: env.z, a: [T.X[n1], T.Y[n1], altitude(T, n1) + .5], b: [T.X[n2], T.Y[n2], altitude(T, n2) + .5] };
    // Choc contre un tas : recul bref (plus fort à 0,1 s, fini en une demi-seconde) et tremblement amorti
    let ouvre = 0, incl = 0; if (j.hT < .8) { if (neuf) j.hT = 9; else { const t = j.hT += dt, r = j.hR * t / .1 * Math.exp(1 - t / .1), s = j.hS * Math.exp(-9 * t), bord = mode === 'capot' || mode === 'avant'; ouvre = r * 2.6; incl = s * .0075 * sin(t * 84); A += s * (.006 * sin(t * 61) - .008 * j.hC * Math.exp(-6 * t)); if (!bord && mode !== 'helico') { P[0] -= cos(A) * r * .75; P[1] -= sin(A) * r * .75; P[2] += r * .1; } } }
    const cp = incl ? cos(e.pt + incl) : ct, sp = sin(e.pt + incl);
    return { p: P, t: [P[0] + cos(A) * cp * 10, P[1] + sin(A) * cp * 10, P[2] + sp * 10], fov: borne(e.fov + ouvre, 30, 100) };
  }

  /* ---------- voitures transparentes ----------
     Tramage par points : une voiture entre la caméra et la mienne, ou sur la ligne du virage à voir, perd une partie de ses pixels. Aucun tri, marche en instances.
     Le calcul se fait par voiture (centre de l'instance) et par vue : rA caméra + force, rB ma voiture + cos, rC route à voir + poids du virage, rD sin, demi-longueur, demi-largeur. */
  const V4 = () => ({ value: typeof THREE !== 'undefined' ? new THREE.Vector4() : null }), uni = { rA: V4(), rB: V4(), rC: V4(), rD: V4() };
  const VS = `uniform vec4 rA,rB,rC,rD;varying float vTrame;
    float trameDe(vec3 o){
      vec3 m=o-rB.xyz;if(abs(m.x*rB.w-m.z*rD.x)<rD.y&&abs(m.x*rD.x+m.z*rB.w)<rD.z&&abs(m.y)<6.)return 1.;o.y+=.55;
      vec3 A=rA.xyz,q=o-A,a=rB.xyz+vec3(0.,.6,0.)-A,c=rC.xyz-A;float l=length(q),
      d=length(q-a*clamp(dot(q,a)/dot(a,a),0.,.8)),f=mix(.1,1.,smoothstep(1.1,2.1,d)*smoothstep(1.8,4.2,l)),
      e=length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.)),g=1.-rC.w*.72*(1.-smoothstep(1.4,3.2,e))*(1.-smoothstep(30.,50.,l));
      return mix(1.,min(f,g),rA.w);
    }
    `, FS = `varying float vTrame;float trame2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}
    `;
  const faits = new WeakSet();
  function tramer(m) {
    if (!m || faits.has(m)) return m; faits.add(m); const avant = m.onBeforeCompile, propre = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : () => String(avant);
    m.onBeforeCompile = function (s, r) {
      avant.call(m, s, r); Object.assign(s.uniforms, uni);
      s.vertexShader = VS + s.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/, `void main(){
        #ifdef USE_INSTANCING
        vTrame=rA.w>.01?trameDe((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz):1.;
        #else
        vTrame=1.;
        #endif
        `);
      s.fragmentShader = FS + s.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main(){if(vTrame<.98&&trame2(gl_FragCoord.xy*.5)*.25+trame2(gl_FragCoord.xy)+.03>vTrame)discard;\n');
    };
    m.customProgramCacheKey = function () { return propre.call(m) + '|trame'; }; m.needsUpdate = true; return m;
  }
  // À appeler avant de dessiner une vue. taille : [demi-longueur, demi-largeur] de la zone de ma voiture
  function viser(v0, cam, voit) {
    const a = voit ? v0.axe : null; uni.rA.value.set(cam.position.x, cam.position.y, cam.position.z, a ? a.force : 0); if (!a) return null;
    uni.rB.value.set(a.moi.x, a.z, -a.moi.y, Math.cos(a.moi.h)); uni.rC.value.set(a.corde[0], a.corde[2], -a.corde[1], a.vir); uni.rD.value.set(Math.sin(a.moi.h), 1.9, 1.02, 0); return a;
  }

  /* ---------- copilote ---------- */
  // Sévérité d'un virage, lue comme un carnet de rallye : [note, mot] ; 1 = épingle, 6 = à fond
  const NOTES = [[.055, 1, 'Épingle'], [.04, 2, 'Très serré'], [.028, 3, 'Serré'], [.02, 4, 'Moyen'], [.014, 5, 'Rapide'], [0, 6, 'À fond']];
  const note = v => { const n = NOTES.find(q => v.k >= q[0]); return v.angle > 2.1 && n[1] > 1 && v.k > .035 ? NOTES[0] : n; };

  return { o, DEFAUT, regler, cadrer, get cadre() { return cadre; }, VUES, suivre, lire, brancher, heurter, centrer, remettre, relacher, joueurs, tramer, viser, uni, note, parois, colonnes, TOUCHES, estVue: m => m !== 'circuit' && m in VUES };
})();
if (typeof module !== 'undefined') module.exports = Regard;
