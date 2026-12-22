/* Simulation partagée : circuit, physique, capteurs, réseau de neurones, évolution.
   Aucun rendu ici : le même fichier tourne dans la page et dans Node (tests, entraînement). */
const Sim = (() => {
  const HW = 7.5, Sim_HW = HW; // demi-largeur de piste par défaut (m)
  const CAR = 1.15;          // marge carrosserie / mur (m)
  const DT = 1 / 60;
  const GRIP = 27, ENGINE = 17, BRAKE = 32, VMAX = 82, PAD = 34;
  const RAYS = [-90, -55, -30, -14, 0, 14, 30, 55, 90].map(a => a * Math.PI / 180);
  const RANGE = 150;
  const NI = RAYS.length + 3, NH = 12, NO = 2;       // capteurs + vitesse, glisse, rotation
  const NW = (NI + 1) * NH + (NH + 1) * NO, NWD = NW + NH + 1;   // NWD : une sortie de plus, le frein à main (circuits de drift)
  const DGRIP = 25, SLIDE = 22, BONUS = .6;                      // adhérence, adhérence en glisse, secondes rendues par seconde de drift

  /* ---------- circuits ---------- */
  const TRACKS = {
    stade: { name: 'Le Stade', pts: [[0,0],[90,-4],[175,0],[225,35],[215,90],[160,105],[120,80],[75,75],[50,115],[80,160],[70,205],[10,215],[-50,190],[-65,130],[-110,95],[-120,35],[-70,2]] },
    epingles: { name: 'Les Épingles', pts: [[0,0],[100,0],[190,5],[222,38],[190,68],[110,62],[50,66],[30,98],[62,126],[140,122],[215,126],[245,162],[212,198],[120,196],[20,200],[-60,190],[-92,140],[-80,70],[-70,20]] },
    tokyo: { name: 'Tokyo, la nuit', theme: 'tokyo', drift: true, pts: [[0,0],[90,0],[165,0],[192,22],[194,75],[172,98],[120,100],[98,122],[98,170],[74,194],[10,196],[-60,196],[-84,172],[-84,132],[-62,108],[-18,104],[4,84],[0,58],[-24,46],[-90,48],[-150,46],[-172,24],[-152,2],[-80,0]] },
    touge: { name: 'Col de montagne', theme: 'touge', drift: true, hw: 6, ks: 1.7, pts: [[0,0],[70,4],[140,-4],[205,2],[232,24],[205,46],[130,40],[60,50],[34,72],[60,94],[130,88],[200,98],[226,120],[200,142],[130,136],[50,148],[-20,140],[-50,164],[-30,192],[10,214],[-20,246],[-90,240],[-140,205],[-165,150],[-140,95],[-155,40],[-110,2],[-60,-6]],
      z: [[0,46],[.06,45],[.62,2],[.68,0],[.97,45],[1,46]] },
    vitesse: { name: 'Grande Vitesse', pts: [[0,0],[130,0],[260,8],[340,60],[350,140],[290,190],[210,170],[150,190],[90,240],[0,250],[-90,215],[-120,150],[-85,105],[-110,50],[-70,8]] },
  };

  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Spline fermée puis rééchantillonnage tous les ~1 m
  function resample(pts) {
    const n = pts.length, raw = [];
    for (let i = 0; i < n; i++) {
      const p = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
      const T = [0]; for (let k = 1; k < 4; k++) T[k] = T[k - 1] + Math.sqrt(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      for (let j = 0; j < 60; j++) {
        const t = T[1] + (T[2] - T[1]) * j / 60, q = [0, 1].map(d => {
          const L = (a, b, ta, tb) => a + (b - a) * (t - ta) / (tb - ta);
          const a1 = L(p[0][d], p[1][d], T[0], T[1]), a2 = L(p[1][d], p[2][d], T[1], T[2]), a3 = L(p[2][d], p[3][d], T[2], T[3]);
          return L(L(a1, a2, T[0], T[2]), L(a2, a3, T[1], T[3]), T[1], T[2]);
        });
        raw.push(q);
      }
    }
    const cum = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; cum[i] = cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const total = cum[raw.length], N = Math.round(total); let k = 0; const out = [];
    for (let i = 0; i < N; i++) {
      const s = total * i / N; while (cum[k + 1] < s) k++;
      const f = (s - cum[k]) / (cum[k + 1] - cum[k]), a = raw[k], b = raw[(k + 1) % raw.length];
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    // lissage léger
    for (let it = 0; it < 30; it++) { const c = out.map(p => p.slice()); for (let i = 0; i < N; i++) for (let d = 0; d < 2; d++) out[i][d] = (c[(i + N - 1) % N][d] + 2 * c[i][d] + c[(i + 1) % N][d]) / 4; }
    return out;
  }

  function buildTrack(id, name, pts, o = {}) {
    const HW = o.hw || Sim_HW;
    const P = resample(pts), N = P.length;
    const X = new Float64Array(N), Y = new Float64Array(N), TX = new Float64Array(N), TY = new Float64Array(N), K = new Float64Array(N), S = new Float64Array(N + 1), SEG = new Float64Array(N);
    P.forEach((p, i) => { X[i] = p[0]; Y[i] = p[1]; });
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N, l = Math.hypot(X[b] - X[a], Y[b] - Y[a]); TX[i] = (X[b] - X[a]) / l; TY[i] = (Y[b] - Y[a]) / l;
      SEG[i] = Math.hypot(X[b] - X[i], Y[b] - Y[i]); S[i + 1] = S[i] + SEG[i];
    }
    for (let i = 0; i < N; i++) { const a = (i + N - 4) % N, b = (i + 4) % N; let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]); d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; K[i] = d / 8; }
    const M = HW + 4, x0 = Math.min(...X) - M - 2, y0 = Math.min(...Y) - M - 2, x1 = Math.max(...X) + M + 2, y1 = Math.max(...Y) + M + 2;
    const W = Math.ceil(x1 - x0) + 1, H = Math.ceil(y1 - y0) + 1;
    const D = new Float32Array(W * H).fill(HW + 6), I = new Int32Array(W * H).fill(-1);
    for (let i = 0; i < N; i++) {
      const b = (i + 1) % N, ex = X[b] - X[i], ey = Y[b] - Y[i], L2 = ex * ex + ey * ey;
      const cx = Math.round(X[i] - x0), cy = Math.round(Y[i] - y0), R = Math.ceil(M);
      for (let gy = Math.max(0, cy - R); gy <= Math.min(H - 1, cy + R); gy++) for (let gx = Math.max(0, cx - R); gx <= Math.min(W - 1, cx + R); gx++) {
        const px = gx + x0 - X[i], py = gy + y0 - Y[i], t = Math.max(0, Math.min(1, (px * ex + py * ey) / L2)), d = Math.hypot(px - t * ex, py - t * ey), g = gy * W + gx;
        if (d < D[g]) { D[g] = d; I[g] = i; }
      }
    }
    const t = { id, name, hw: HW, theme: o.theme || 'stade', drift: !!o.drift, ks: o.ks || 2.2, nw: o.drift ? NWD : NW, X, Y, TX, TY, K, S, N, L: S[N], D, I, W, H, x0, y0, box: [x0, y0, x1, y1] };
    // Altitude le long de l'axe (cosinus entre les repères) et pente
    if (o.z) {
      const Z = new Float64Array(N), G = new Float64Array(N);
      for (let i = 0; i < N; i++) { const u = S[i] / S[N]; let k = 0; while (o.z[k + 1][0] < u) k++; const [a, b] = [o.z[k], o.z[k + 1]], f = (u - a[0]) / (b[0] - a[0]); Z[i] = a[1] + (b[1] - a[1]) * f; }
      for (let it = 0; it < 500; it++) { let p = Z[N - 1]; const z0 = Z[0]; for (let i = 0; i < N; i++) { const c = Z[i]; Z[i] = (p + 2 * c + (i + 1 < N ? Z[i + 1] : z0)) / 4; p = c; } }
      for (let i = 0; i < N; i++) G[i] = (Z[(i + 1) % N] - Z[(i + N - 1) % N]) / 2;
      t.Z = Z; t.G = G;
    }
    // Accélérateurs : milieu des deux plus longues lignes droites (hors départ)
    const flat = []; let run = 0;
    for (let i = 30; i < N; i++) { if (Math.abs(K[i]) < 0.006) run++; else { if (run > 25) flat.push([run, i - run]); run = 0; } }
    if (run > 25) flat.push([run, N - run]);
    flat.sort((a, b) => b[0] - a[0]);
    t.pads = o.drift ? [] : flat.slice(0, 3).map(([r, s], k) => ({ s: s + r * 0.3, len: 9, off: k % 2 ? -3 : 3, w: 2.6 }));
    return t;
  }

  // Le circuit se croise-t-il / virages trop serrés ?
  function valid(t) {
    let kmax = 0; for (const k of t.K) kmax = Math.max(kmax, Math.abs(k)); if (kmax > 1 / (t.hw + (t.drift ? 2.8 : 5.5))) return false;
    for (let i = 0; i < t.N; i += 4) for (let j = i + 45; j < t.N; j += 4) { if (t.N - j + i < 45) break; if (Math.hypot(t.X[i] - t.X[j], t.Y[i] - t.Y[j]) < t.hw * 2 + 6) return false; }
    return true;
  }
  function randomTrack(seed, drift) {
    for (let k = 0; k < 400; k++) {
      const r = rng(seed * 1000 + k), n = 10 + Math.floor(r() * 5), pts = [];
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i + (r() - .5) * .5) / n * 2 * Math.PI, d = .5 + r() * .65; pts.push([Math.cos(a) * 190 * d, Math.sin(a) * 135 * d]); }
      const p = pts.map(q => q.slice()), t0 = resample(p);
      // départ sur la portion la plus droite
      let best = 0, bv = 1e9; const N = t0.length;
      for (let i = 0; i < N; i += 5) { let v = 0; for (let j = -10; j < 60; j += 5) { const a = t0[(i + j + N) % N], b = t0[(i + j + 5 + N) % N], c = t0[(i + j + 10 + N) % N]; v += Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])); } if (v < bv) { bv = v; best = i; } }
      const q = []; const m = Math.floor(N / 12); for (let i = 0; i < m; i++) q.push(t0[(best + Math.round(i * N / m)) % N]);
      const t = buildTrack((drift ? 'n' : 'r') + seed, (drift ? 'Tokyo surprise ' : 'Circuit surprise ') + seed, q, drift ? { theme: 'tokyo', drift: true } : {}); if (valid(t)) return t;
    }
    return makeTrack('stade');
  }
  const cache = {};
  function makeTrack(id) { return cache[id] ||= TRACKS[id] ? buildTrack(id, TRACKS[id].name, TRACKS[id].pts, TRACKS[id]) : randomTrack(+id.slice(1) || 1, id[0] === 'n'); }

  // Distance à l'axe de la piste, interpolée
  function dist(t, x, y) {
    const fx = x - t.x0, fy = y - t.y0, ix = fx | 0, iy = fy | 0;
    if (fx < 0 || fy < 0 || ix >= t.W - 1 || iy >= t.H - 1) return HW + 6;
    const u = fx - ix, v = fy - iy, g = iy * t.W + ix, D = t.D;
    return (D[g] * (1 - u) + D[g + 1] * u) * (1 - v) + (D[g + t.W] * (1 - u) + D[g + t.W + 1] * u) * v;
  }
  // Altitude de la route au point (x, y)
  function zAt(t, x, y) {
    if (!t.Z) return 0; const ix = Math.round(x - t.x0), iy = Math.round(y - t.y0); if (ix < 0 || iy < 0 || ix >= t.W || iy >= t.H) return null;
    const i = t.I[iy * t.W + ix]; if (i < 0) return null; const d = (x - t.X[i]) * t.TX[i] + (y - t.Y[i]) * t.TY[i], f = Math.max(-3, Math.min(3, d)), j = i + Math.floor(f), u = f - Math.floor(f), a = (j + t.N) % t.N; return t.Z[a] + (t.Z[(a + 1) % t.N] - t.Z[a]) * u;
  }
  function ray(t, x, y, a) {
    const HW = t.hw;
    const c = Math.cos(a), s = Math.sin(a); let d = 0;
    for (let k = 0; k < 70 && d < RANGE; k++) { const h = HW - dist(t, x + c * d, y + s * d); if (h < .06) break; d += h < .35 ? .35 : h; }
    return d < RANGE ? d : RANGE;
  }

  /* ---------- voiture ---------- */
  function newCar(t, at) {
    const i = at ?? t.N - 6, h = Math.atan2(t.TY[i], t.TX[i]);
    return { x: t.X[i], y: t.Y[i], h, vx: 0, vy: 0, vf: 0, vl: 0, r: 0, st: 0, gas: 0, tst: 0, idx: i, i0: i, off: 0, s: at == null ? t.S[i] - t.L : 0, t: 0, tick: 0, dead: false, done: false, time: 0, best: -9, s0: t.S[i], hb: 0, slip: 0, bonus: 0, combo: 0, bestT: 0, hits: 0, pad: false, inp: new Float32Array(NI), hid: new Float32Array(NH) };
  }
  // solid : true = le mur freine et repousse (course) ; false = le mur élimine (entraînement)
  function step(t, c, steer, gas, solid, hb = 0) {
    if (c.dead) return; const HW = t.hw;
    c.st += Math.max(-7 * DT, Math.min(7 * DT, steer - c.st)); c.gas = gas;
    const v = c.vf, k = c.st / (8.5 + v * v / (t.drift ? 25 * t.ks : GRIP * 1.22));
    // Drift : le frein à main décroche l'arrière ; en glisse, la voiture pivote plus et accroche moins
    const sl = t.drift && v > 5 ? Math.atan2(c.vl, v) : 0, sliding = Math.abs(sl) > .13; hb = t.drift && hb ? 1 : 0; c.hb = hb;
    let rt = v * k; if (t.drift) { rt *= hb ? 1.6 : sliding ? 1.15 : 1; if (rt * sl < 0 && Math.abs(sl) > .75) rt *= Math.max(0, 1 - (Math.abs(sl) - .75) * 4); }
    c.r += (rt - c.r) * Math.min(1, DT * 11); c.h += c.r * DT;
    const co = Math.cos(c.h), si = Math.sin(c.h); let vf = c.vx * co + c.vy * si, vl = -c.vx * si + c.vy * co;
    let a = gas > 0 ? gas * ENGINE * (1 - vf / VMAX) : vf > .5 ? gas * BRAKE : vf > -9 ? gas * 9 : 0;
    c.pad = false; for (const p of t.pads) if (c.s0 >= p.s && c.s0 < p.s + p.len && Math.abs(c.off - p.off) < p.w) { c.pad = true; a += PAD; }
    if (hb) a = vf > 1 ? -7 : 0; if (t.G) a -= 9.81 * t.G[c.idx] * (co * t.TX[c.idx] + si * t.TY[c.idx]);
    vf += (a - vf * .03) * DT; if (gas === 0 && Math.abs(vf) < .05) vf = 0;
    const e = Math.min(.9, Math.abs(c.pad ? 0 : a) / 36), g = (t.drift ? (hb ? 11 : sliding ? SLIDE : DGRIP * Math.sqrt(1 - e * e)) : GRIP * Math.sqrt(1 - e * e)) * DT;
    vl -= Math.max(-g, Math.min(g, vl));
    c.vf = vf; c.vl = vl; c.vx = vf * co - vl * si; c.vy = vf * si + vl * co;
    c.x += c.vx * DT; c.y += c.vy * DT; c.t += DT; c.tick++;
    if (t.drift) { // chaque seconde de drift rend du temps
      c.slip = vf > 9 ? Math.atan2(vl, vf) : 0; const q = Math.abs(c.slip);
      if (q > .12 && !c.done) { const b = BONUS * Math.min(1, (q - .08) / .4) * DT; c.bonus += b; c.combo += b; c.hold = .45; } else if ((c.hold -= DT) <= 0) c.combo = 0;
    }
    const d = dist(t, c.x, c.y);
    if (d > HW - CAR - (solid ? 0 : .3)) { // marge en plus à l'entraînement : évite les lignes trop fragiles
      c.hits++;
      if (!solid) { c.dead = true; return; }
      const nx = (dist(t, c.x + .5, c.y) - dist(t, c.x - .5, c.y)), ny = (dist(t, c.x, c.y + .5) - dist(t, c.x, c.y - .5)), l = Math.hypot(nx, ny) || 1, vn = (c.vx * nx + c.vy * ny) / l;
      c.x -= nx / l * (d - HW + CAR + .02); c.y -= ny / l * (d - HW + CAR + .02);
      if (vn > 0) { c.vx = (c.vx - nx / l * vn * 1.25) * (1 - Math.min(.35, vn * .02)) * .994; c.vy = (c.vy - ny / l * vn * 1.25) * (1 - Math.min(.35, vn * .02)) * .994; c.vf = c.vx * co + c.vy * si; c.vl = -c.vx * si + c.vy * co; }
      c.bump = Math.max(0, vn); if (vn > 1.5) c.combo = 0;
    } else c.bump = 0;
    // position sur le circuit : recherche locale autour du dernier point
    let i = c.idx, bd = 1e9, bi = i;
    for (let j = -3; j <= 4; j++) { const q = (i + j + t.N) % t.N, dx = c.x - t.X[q], dy = c.y - t.Y[q], m = dx * dx + dy * dy; if (m < bd) { bd = m; bi = q; } }
    c.idx = bi; const dx = c.x - t.X[bi], dy = c.y - t.Y[bi];
    c.off = -dx * t.TY[bi] + dy * t.TX[bi];
    let s = t.S[bi] + dx * t.TX[bi] + dy * t.TY[bi]; c.s0 = s < 0 ? s + t.L : s >= t.L ? s - t.L : s;
    let ds = s - (c.sr ?? t.S[c.i0 ?? bi]); ds -= Math.round(ds / t.L) * t.L; const prev = c.s; c.s += ds; c.sr = s;
    if (!c.done && c.s >= t.L) { c.done = true; c.time = c.t - DT * (c.s - t.L) / Math.max(1e-6, c.s - prev) - c.bonus; }
    if (c.s > c.best + 5) { c.best = c.s; c.bestT = c.t; }
  }
  function sense(t, c) {
    const I = c.inp; for (let i = 0; i < RAYS.length; i++) I[i] = Math.sqrt(ray(t, c.x, c.y, c.h + RAYS[i]) / RANGE);
    I[RAYS.length] = c.vf / 60; I[RAYS.length + 1] = c.vl / 10; I[RAYS.length + 2] = c.r / 2;
  }
  function think(w, c) {
    let p = 0; const I = c.inp, H = c.hid;
    for (let h = 0; h < NH; h++) { let a = w[p++]; for (let i = 0; i < NI; i++) a += w[p++] * I[i]; H[h] = Math.tanh(a); }
    let a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.tst = Math.tanh(a);
    a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.tgas = Math.tanh(a);
    if (w.length > NW) { a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.thb = a > .5; }
  }
  // Un pas de pilotage IA : capteurs -> réseau -> commandes, 20 décisions par seconde
  function drive(t, c, w, solid) { if (c.dead) return; if (c.tick % 3 === 0) { sense(t, c); think(w, c); } step(t, c, c.tst, c.tgas, solid, c.thb); }

  /* ---------- évolution ---------- */
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  class Trainer {
    constructor(track, o = {}) {
      const NW = this.nw = track.nw;
      this.track = track; this.n = o.n || 60; this.r = o.seed ? rng(o.seed) : Math.random; this.gen = o.gen || 1;
      this.pop = o.pop || Array.from({ length: this.n }, () => { const w = new Float32Array(NW); for (let i = 0; i < NW; i++) w[i] = gauss(this.r) * .7; return w; });
      this.hist = o.hist || []; this.records = o.records || []; this.champ = o.champ || null; this.champFit = o.champFit ?? -1e9; this.spawn();
    }
    get record() { return this.records.length ? this.records[this.records.length - 1] : null; }
    spawn() {
    // Tant que personne n'a bouclé un tour, une génération sur deux part d'un endroit au hasard :
    // les IA apprennent à piloter en général au lieu de rester bloquées sur un seul virage.
    this.away = !this.record && this.gen % 2 === 0; const at = this.away ? Math.floor(this.r() * this.track.N) : undefined;
    this.cars = this.pop.map(() => newCar(this.track, at)); this.alive = this.n; this.t = 0; this.max = this.record ? this.record.time * 1.35 + 2 : this.track.L / 7; }
    step() {
      let alive = 0;
      for (let i = 0; i < this.n; i++) { const c = this.cars[i]; if (c.dead || c.done) continue; drive(this.track, c, this.pop[i], false); if (c.t - c.bestT > 2.5) c.dead = true; if (!c.dead && !c.done) alive++; }
      this.alive = alive; this.t += DT; if (!alive || this.t > this.max) { this.next(); return true; } return false;
    }
    fit(c) { return c.done ? this.track.L + 2000 - c.time * 10 : c.s + c.bonus * 8; }
    next() {
      const NW = this.nw;
      const F = this.cars.map(c => this.fit(c)), ord = F.map((_, i) => i).sort((a, b) => F[b] - F[a]).filter((x, i, o) => !i || F[x] !== F[o[i - 1]]) /* sans clones */, b = ord[0], bc = this.cars[b];
      if (!this.away && F[b] > this.champFit) { this.champFit = F[b]; this.champ = this.pop[b].slice(); if (bc.done) this.records.push({ gen: this.gen, time: bc.time, w: this.champ }); if (this.records.length > 40) this.records.splice(1 + Math.floor(this.records.length / 2), 1); }
      if (!this.away) this.hist.push([this.gen, Math.min(1, Math.max(0, bc.s / this.track.L)), bc.done ? bc.time : 0, this.cars.filter(c => c.done).length]);
      if (this.hist.length > 400) this.hist = this.hist.filter((_, i) => i % 2 || i > 390);
      const elite = 4, top = Math.min(ord.length, Math.floor(this.n * .22)), r = this.r, pick = () => this.pop[ord[Math.floor(r() * r() * top)]], out = [this.champ.slice()];
      for (let i = 0; i < Math.min(ord.length, elite - 1); i++) out.push(this.pop[ord[i]].slice());
      while (out.length < this.n) {
        if (!this.record && out.length > this.n - 5) { const w = new Float32Array(NW); for (let i = 0; i < NW; i++) w[i] = gauss(r) * .7; out.push(w); continue; }
        const a = pick(), c = a.slice(); if (r() < .4) { const m = pick(), f = r() * 1.2; for (let i = 0; i < NW; i++) c[i] += (m[i] - a[i]) * f; }
        const sig = Math.exp(Math.log(.008) + r() * Math.log(60)), dens = r() < .5 ? 1 : .15;
        for (let i = 0; i < NW; i++) if (r() < dens) c[i] += gauss(r) * sig;
        out.push(c);
      }
      this.pop = out; this.gen++; this.spawn();
    }
  }
  // Rejoue un tour : ligne suivie + temps de passage tous les mètres
  function lap(t, w, max = 200) {
    const c = newCar(t), path = [], split = []; let m = 0;
    while (!c.done && !c.dead && c.t < max) { drive(t, c, w, true); if (c.t - c.bestT > 4) break; while (m <= c.s) split[m++] = c.t - c.bonus; if (c.tick % 4 === 0) path.push([c.x, c.y, c.vf, c.gas, c.slip]); }
    return { path, split, time: c.done ? c.time : 0, s: c.s, hits: c.hits, bonus: c.bonus, raw: c.done ? c.time + c.bonus : 0 };
  }
  return { forget: id => { delete cache[id]; }, HW, DT, zAt, RAYS, RANGE, NW, NI, NH, TRACKS, makeTrack, valid, newCar, step, sense, drive, ray, dist, lap, Trainer, rng };
})();
if (typeof module !== 'undefined') module.exports = Sim;
