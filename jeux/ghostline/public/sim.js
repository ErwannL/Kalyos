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
    /* Circuits longs. `fin` : numéro du point d'arrivée d'une course en ligne (le reste de la boucle est une route de liaison fermée). `laps` : nombre de tours. */
    ligne: { name: 'Ligne Rouge', pts: [[0,0],[250,0],[500,0],[750,0],[960,0],[1070,26],[1115,95],[1085,170],[1000,200],[880,196],[800,170],[720,176],[640,212],[520,222],[300,222],[80,222],[-140,222],[-330,222],[-430,196],[-470,118],[-430,34],[-330,2],[-160,0]] },
    prix: { name: 'Grand Prix', laps: 3, pts: [[0,0],[96,0],[200,0],[296,3],[342,25],[346,68],[314,93],[259,90],[222,108],[216,151],[241,185],[293,194],[326,222],[314,263],[259,280],[170,275],[111,252],[95,207],[68,176],[22,172],[-15,194],[-44,229],[-96,235],[-133,204],[-130,155],[-93,126],[-81,86],[-118,56],[-130,21],[-96,0],[-52,0]] },
    traversee: { name: 'La Traversée', fin: 27, pts: [[0,0],[120,0],[250,6],[350,48],[380,130],[440,190],[540,196],[610,148],[640,66],[710,14],[800,20],[850,84],[850,180],[890,262],[980,290],[1080,262],[1130,180],[1160,90],[1240,44],[1340,56],[1400,130],[1400,230],[1450,310],[1550,336],[1680,336],[1810,336],[1920,336],[2030,336],[2150,336],[2260,370],[2280,450],[2220,520],[2080,540],[1700,540],[1200,540],[700,540],[200,520],[-180,470],[-300,360],[-320,200],[-270,60],[-150,2]] },
    port: { name: 'Autoroute du Port', theme: 'tokyo', drift: true, fin: 26, pts: [[0,0],[150,0],[320,0],[490,0],[610,14],[668,70],[676,150],[720,214],[810,230],[960,230],[1130,230],[1290,230],[1378,204],[1404,130],[1440,58],[1530,32],[1640,60],[1690,140],[1690,240],[1690,360],[1690,480],[1690,600],[1690,720],[1650,810],[1560,840],[1300,840],[900,840],[500,840],[100,820],[-120,740],[-190,560],[-190,300],[-180,90],[-110,8]] },
    neons: { name: 'Boucle des Néons', theme: 'tokyo', drift: true, laps: 3, pts: [[0,0],[90,0],[180,0],[262,2],[292,32],[290,86],[258,112],[200,112],[172,138],[176,190],[210,220],[212,270],[178,298],[110,300],[72,272],[72,216],[42,186],[-20,186],[-72,206],[-124,190],[-140,140],[-118,98],[-126,46],[-104,8],[-60,0]] },
    descente: { name: 'La Descente', theme: 'touge', drift: true, hw: 6, ks: 1.7, fin: 41, z: [[0,230],[.02,229],[.58,6],[.64,0],[.7,2],[.97,230],[1,230]],
      pts: [[0,0],[100,4],[200,-4],[280,14],[302,52],[272,82],[190,80],[100,86],[62,116],[84,150],[160,156],[250,150],[330,162],[362,200],[336,236],[260,240],[180,238],[140,266],[156,304],[230,316],[330,308],[420,300],[500,316],[528,358],[498,394],[420,398],[330,402],[290,434],[310,474],[390,484],[480,478],[570,482],[640,520],[650,580],[600,620],[520,624],[440,640],[420,684],[460,722],[550,730],[660,730],[770,730],[870,716],[930,640],[930,480],[900,300],[850,120],[760,-60],[600,-160],[380,-190],[120,-170],[-60,-120],[-130,-60],[-90,-10]] },
    montee: { name: 'Montée au Sommet', theme: 'touge', drift: true, hw: 6, ks: 1.7, fin: 35, z: [[0,0],[.04,1],[.58,128],[.64,131],[.7,130],[.96,0],[1,0]],
      pts: [[0,0],[110,0],[210,14],[276,60],[290,130],[340,180],[420,180],[500,150],[580,160],[616,204],[590,248],[510,256],[420,262],[376,300],[396,342],[470,350],[560,340],[650,350],[690,394],[664,436],[580,442],[480,440],[380,446],[300,430],[240,380],[180,340],[100,340],[50,376],[56,430],[110,466],[200,480],[280,510],[300,560],[270,604],[190,616],[90,616],[-20,610],[-120,570],[-190,480],[-230,360],[-240,220],[-220,90],[-150,14],[-80,0]] },
    canyon: { name: 'Canyon Rouge', theme: 'canyon', drift: true, hw: 7, ks: 2.2, z: [[0,14],[.1,14],[.32,46],[.44,44],[.62,10],[.8,8],[.95,14],[1,14]],
      pts: [[0,0],[160,0],[330,0],[470,16],[540,76],[532,156],[470,200],[380,204],[320,244],[330,310],[400,344],[500,350],[580,392],[590,470],[530,524],[430,530],[330,520],[240,470],[190,390],[130,340],[50,330],[-40,360],[-130,360],[-190,306],[-190,226],[-130,180],[-60,150],[-60,92],[-130,70],[-170,36],[-120,2]] },
    desert: { name: 'Route du Désert', theme: 'canyon', drift: true, hw: 7, ks: 2.2, fin: 27, z: [[0,40],[.04,40],[.16,34],[.28,14],[.4,8],[.5,30],[.6,34],[.66,34],[.96,40],[1,40]],
      pts: [[0,0],[200,0],[420,0],[640,0],[860,0],[990,30],[1040,110],[1020,200],[1060,290],[1160,320],[1330,316],[1500,316],[1590,280],[1620,190],[1680,110],[1790,90],[1890,140],[1920,240],[1900,340],[1940,430],[2040,470],[2200,470],[2370,470],[2540,470],[2700,470],[2860,470],[3010,470],[3150,470],[3290,470],[3420,510],[3450,620],[3370,710],[3200,740],[2700,740],[2100,740],[1500,740],[900,730],[300,700],[-60,620],[-260,470],[-320,280],[-280,100],[-160,8]] },
    mesa: { name: 'Anneau de la Mesa', theme: 'canyon', drift: true, hw: 7, ks: 2.2, laps: 3, z: [[0,20],[.12,20],[.34,38],[.5,36],[.72,14],[.92,20],[1,20]],
      pts: [[0,0],[90,0],[189,0],[262,15],[289,62],[261,105],[197,115],[164,148],[180,194],[236,218],[251,267],[210,305],[139,305],[82,279],[49,230],[0,205],[-57,210],[-107,180],[-112,123],[-74,87],[-74,49],[-115,30],[-107,2],[-57,0]] },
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

  const APRES = 190, AVANT = 70;
  function buildTrack(id, name, pts, o = {}) {
    const HW = o.hw || Sim_HW;
    const P = resample(pts), NB = P.length, F64 = n => new Float64Array(n); let fin = 0;
    let X = F64(NB), Y = F64(NB), TX = F64(NB), TY = F64(NB), K = F64(NB), Z = o.z && F64(NB), G = o.z && F64(NB);
    P.forEach((p, i) => { X[i] = p[0]; Y[i] = p[1]; });
    for (let i = 0; i < NB; i++) { const a = (i + NB - 1) % NB, b = (i + 1) % NB, l = Math.hypot(X[b] - X[a], Y[b] - Y[a]); TX[i] = (X[b] - X[a]) / l; TY[i] = (Y[b] - Y[a]) / l; }
    for (let i = 0; i < NB; i++) { const a = (i + NB - 4) % NB, b = (i + 4) % NB; let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]); d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; K[i] = d / 8; }
    // Altitude le long de l'axe (cosinus entre les repères) et pente
    if (o.z) {
      const S = F64(NB + 1); for (let i = 0; i < NB; i++) S[i + 1] = S[i] + Math.hypot(X[(i + 1) % NB] - X[i], Y[(i + 1) % NB] - Y[i]);
      for (let i = 0; i < NB; i++) { const u = S[i] / S[NB]; let k = 0; while (o.z[k + 1][0] < u) k++; const [a, b] = [o.z[k], o.z[k + 1]], f = (u - a[0]) / (b[0] - a[0]); Z[i] = a[1] + (b[1] - a[1]) * f; }
      for (let it = 0; it < 500; it++) { let p = Z[NB - 1]; const z0 = Z[0]; for (let i = 0; i < NB; i++) { const c = Z[i]; Z[i] = (p + 2 * c + (i + 1 < NB ? Z[i + 1] : z0)) / 4; p = c; } }
      for (let i = 0; i < NB; i++) G[i] = (Z[(i + 1) % NB] - Z[(i + NB - 1) % NB]) / 2;
    }
    // Course en ligne (`fin` : point d'arrivée) : on ne garde que la route utile, plus APRES mètres pour freiner et AVANT mètres derrière la grille.
    // Entre les échantillons `coupe` et `coupe + 1`, la route s'arrête : les deux bouts sont loin l'un de l'autre.
    let coupe = -1;
    if (o.fin) {
      let bd = 1e9; const [fx, fy] = pts[o.fin]; for (let i = 0; i < NB; i++) { const d = Math.hypot(X[i] - fx, Y[i] - fy); if (d < bd) { bd = d; fin = i; } }
      const cut = a => { if (!a) return a; const r = F64(fin + APRES + AVANT); r.set(a.subarray(0, fin + APRES)); r.set(a.subarray(NB - AVANT), fin + APRES); return r; };
      [X, Y, TX, TY, K, Z, G] = [X, Y, TX, TY, K, Z, G].map(cut); coupe = fin + APRES - 1;
    }
    const N = X.length, S = F64(N + 1), SEG = F64(N);
    for (let i = 0; i < N; i++) { const b = (i + 1) % N; SEG[i] = i === coupe ? 1 : Math.hypot(X[b] - X[i], Y[b] - Y[i]); S[i + 1] = S[i] + SEG[i]; }
    const M = HW + 4, x0 = Math.min(...X) - M - 2, y0 = Math.min(...Y) - M - 2, x1 = Math.max(...X) + M + 2, y1 = Math.max(...Y) + M + 2;
    const W = Math.ceil(x1 - x0) + 1, H = Math.ceil(y1 - y0) + 1;
    const D = new Float32Array(W * H).fill(HW + 6), I = new Int32Array(W * H).fill(-1);
    for (let i = 0; i < N; i++) {
      if (i === coupe) continue; const b = (i + 1) % N, ex = X[b] - X[i], ey = Y[b] - Y[i], L2 = ex * ex + ey * ey;
      const cx = Math.round(X[i] - x0), cy = Math.round(Y[i] - y0), R = Math.ceil(M);
      for (let gy = Math.max(0, cy - R); gy <= Math.min(H - 1, cy + R); gy++) for (let gx = Math.max(0, cx - R); gx <= Math.min(W - 1, cx + R); gx++) {
        const px = gx + x0 - X[i], py = gy + y0 - Y[i], t = Math.max(0, Math.min(1, (px * ex + py * ey) / L2)), d = Math.hypot(px - t * ex, py - t * ey), g = gy * W + gx;
        if (d < D[g]) { D[g] = d; I[g] = i; }
      }
    }
    const t = { id, name, hw: HW, theme: o.theme || 'stade', drift: !!o.drift, ks: o.ks || 2.2, nw: o.drift ? NWD : NW, X, Y, TX, TY, K, S, N, L: S[N], laps: o.laps || 1, open: false, fin: 0, coupe, LR: S[N] * (o.laps || 1), D, I, W, H, x0, y0, box: [x0, y0, x1, y1] };
    if (o.fin) { t.open = true; t.fin = fin; t.LR = S[fin]; }
    t.max = Math.max(200, t.LR / 7); // durée maximale d'une course (s)
    if (Z) { t.Z = Z; t.G = G; }
    // Accélérateurs : milieu des deux plus longues lignes droites (hors départ)
    const flat = []; let run = 0;
    const NP = t.open ? t.fin - 60 : N; for (let i = 30; i < NP; i++) { if (Math.abs(K[i]) < 0.006) run++; else { if (run > 25) flat.push([run, i - run]); run = 0; } }
    if (run > 25) flat.push([run, NP - run]);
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
  function randomTrack(seed, genre) {
    const drift = genre !== 'r', canyon = genre === 'c';
    for (let k = 0; k < 400; k++) {
      const r = rng(seed * 1000 + k), n = 10 + Math.floor(r() * 5), pts = [];
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i + (r() - .5) * .5) / n * 2 * Math.PI, d = .5 + r() * .65; pts.push([Math.cos(a) * 190 * d, Math.sin(a) * 135 * d]); }
      const p = pts.map(q => q.slice()), t0 = resample(p);
      // départ sur la portion la plus droite
      let best = 0, bv = 1e9; const N = t0.length;
      for (let i = 0; i < N; i += 5) { let v = 0; for (let j = -10; j < 60; j += 5) { const a = t0[(i + j + N) % N], b = t0[(i + j + 5 + N) % N], c = t0[(i + j + 10 + N) % N]; v += Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])); } if (v < bv) { bv = v; best = i; } }
      const q = []; const m = Math.floor(N / 12); for (let i = 0; i < m; i++) q.push(t0[(best + Math.round(i * N / m)) % N]);
      const t = buildTrack(genre + seed, (canyon ? 'Canyon surprise ' : drift ? 'Tokyo surprise ' : 'Circuit surprise ') + seed, canyon ? q.map(p => [p[0] * 1.7, p[1] * 1.7]) : q, canyon ? { theme: 'canyon', drift: true, hw: 7, z: [[0, 16], [.12, 16], [.4, 40], [.55, 38], [.8, 12], [.95, 16], [1, 16]] } : drift ? { theme: 'tokyo', drift: true } : {}); if (valid(t)) return t;
    }
    return makeTrack('stade');
  }
  // Temps de référence d'un circuit : un pilote simple, toujours le même, qui suit l'axe de la route. Les médailles en découlent.
  function repere(t) {
    if (t.rep) return t.rep; const c = newCar(t), adh = t.drift ? 17 : 19;
    while (!c.done && c.t < t.max) { const v = c.vf, i = (c.idx + Math.round(8 + v * .38)) % t.N; let e = Math.atan2(t.Y[i] - c.y, t.X[i] - c.x) - c.h, g = 1; e -= Math.round(e / 2 / Math.PI) * 2 * Math.PI; for (let d = 0; d < 130; d += 2) { const k = Math.abs(t.K[(c.idx + d) % t.N]); if (v * v > adh / Math.max(k, .002) + 38 * d) { g = -1; break; } } step(t, c, Math.max(-1, Math.min(1, e * 4)), g, true, 0); }
    return t.rep = c.done ? c.time : t.LR / 28;
  }
  const medailles = t => { const r = repere(t); return { bronze: r * 1.3, argent: r * 1.12, or: r * 1.02, platine: r * .93 }; };
  const cache = {};
  function makeTrack(id) { return cache[id] ||= TRACKS[id] ? buildTrack(id, TRACKS[id].name, TRACKS[id].pts, TRACKS[id]) : randomTrack(+id.slice(1) || 1, id[0]); }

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
    if (!c.done && c.s >= t.LR) { c.done = true; c.time = c.t - DT * (c.s - t.LR) / Math.max(1e-6, c.s - prev) - c.bonus; }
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
      const neuf = () => { const w = new Float32Array(NW); for (let i = 0; i < NW; i++) w[i] = gauss(this.r) * .7; return w; };
      // `bases` : champions d'autres circuits. Les IA gardent leur expérience : deux tiers partent d'eux, un tiers de zéro.
      const bases = (o.bases || []).filter(w => w.length === NW), cousin = i => { const b = bases[i % bases.length], w = b.slice(); if (i >= bases.length) { const sig = .02 * 12 ** this.r(); for (let k = 0; k < NW; k++) if (this.r() < .4) w[k] += gauss(this.r) * sig; } return w; };
      this.pop = o.pop || Array.from({ length: this.n }, (_, i) => bases.length && i < this.n * .67 ? cousin(i) : neuf());
      this.hist = o.hist || []; this.records = o.records || []; this.champ = o.champ || null; this.champFit = o.champFit ?? -1e9; this.spawn();
    }
    get record() { return this.records.length ? this.records[this.records.length - 1] : null; }
    spawn() {
    // Tant que personne n'a bouclé un tour, une génération sur deux part d'un endroit au hasard :
    // les IA apprennent à piloter en général au lieu de rester bloquées sur un seul virage.
    this.away = !this.record && this.gen % 2 === 0; const at = this.away ? Math.floor(this.r() * (this.track.open ? this.track.fin - 80 : this.track.N)) : undefined;
    this.cars = this.pop.map(() => newCar(this.track, at)); this.alive = this.n; this.t = 0; this.max = this.record ? this.record.time * 1.35 + 2 : this.track.LR / 7; }
    step() {
      let alive = 0;
      for (let i = 0; i < this.n; i++) { const c = this.cars[i]; if (c.dead || c.done) continue; drive(this.track, c, this.pop[i], false); if (c.t - c.bestT > 2.5 || this.away && this.track.open && c.idx > this.track.fin) c.dead = true; if (!c.dead && !c.done) alive++; }
      this.alive = alive; this.t += DT; if (!alive || this.t > this.max) { this.next(); return true; } return false;
    }
    fit(c) { return c.done ? this.track.LR + 2000 - c.time * 10 : c.s + c.bonus * 8; }
    next() {
      const NW = this.nw;
      const F = this.cars.map(c => this.fit(c)), ord = F.map((_, i) => i).sort((a, b) => F[b] - F[a]).filter((x, i, o) => !i || F[x] !== F[o[i - 1]]) /* sans clones */, b = ord[0], bc = this.cars[b];
      if (!this.away && F[b] > this.champFit) { this.champFit = F[b]; this.champ = this.pop[b].slice(); if (bc.done) this.records.push({ gen: this.gen, time: bc.time, w: this.champ }); if (this.records.length > 40) this.records.splice(1 + Math.floor(this.records.length / 2), 1); }
      if (!this.away) this.hist.push([this.gen, Math.min(1, Math.max(0, bc.s / this.track.LR)), bc.done ? bc.time : 0, this.cars.filter(c => c.done).length]);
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
  function lap(t, w, max = t.max) {
    const c = newCar(t), path = [], split = []; let m = 0;
    while (!c.done && !c.dead && c.t < max) { drive(t, c, w, true); if (c.t - c.bestT > 4) break; while (m <= c.s) split[m++] = c.t - c.bonus; if (c.tick % 4 === 0) path.push([c.x, c.y, c.vf, c.gas, c.slip]); }
    return { path, split, time: c.done ? c.time : 0, s: c.s, hits: c.hits, bonus: c.bonus, raw: c.done ? c.time + c.bonus : 0 };
  }
  return { repere, medailles, forget: id => { delete cache[id]; }, HW, DT, zAt, RAYS, RANGE, NW, NI, NH, TRACKS, makeTrack, valid, newCar, step, sense, drive, ray, dist, lap, Trainer, rng };
})();
if (typeof module !== 'undefined') module.exports = Sim;
