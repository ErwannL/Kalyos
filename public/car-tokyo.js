/* Modèle détaillé de la voiture « tokyo » : coupé de drift japonais, design original.
   Cars.hd.tokyo = () => ({ body, wheel, hub, steer, at, r, l, eye, pipes }). Voir build() dans world.js.

   Principe : la carrosserie est une surface lisse décrite par une fonction (négative dedans, positive dehors).
   Chaque panneau (capot, aile, porte...) est un contour dessiné en mètres, projeté sur cette surface,
   avec de vrais bords repliés : les joints, les vitres et les entrées d'air sont donc de vrais trous.
   On construit une moitié (z > 0) puis on la recopie en miroir. Avant = +x, haut = +y, droite = +z. */
(() => {
  const { sin, cos, abs, max, min, hypot, atan2, sign, PI, floor, ceil, round: arrondi } = Math;

  /* ---------- petites maths ---------- */
  const souffle = () => typeof Decor !== 'undefined' && Decor.souffle(); // chargement souple : la page reprend la main entre deux pièces
  const mix = (a, b, t) => a + (b - a) * t;
  const pas = (a, b, x) => { x = max(0, min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const moins = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const pointe = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  // Courbe passant par des points [x, valeur], à courbure continue (spline cubique) : les reflets restent fluides
  function courbe(P) {
    const n = P.length, h = [], c = new Array(n).fill(0), m = new Array(n).fill(0), q = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) h.push(P[i + 1][0] - P[i][0]);
    for (let i = 1; i < n - 1; i++) { // système tridiagonal des dérivées secondes
      const d = 2 * (h[i - 1] + h[i]) - h[i - 1] * m[i - 1], s = 6 * ((P[i + 1][1] - P[i][1]) / h[i] - (P[i][1] - P[i - 1][1]) / h[i - 1]);
      m[i] = h[i] / d; q[i] = (s - h[i - 1] * q[i - 1]) / d;
    }
    for (let i = n - 2; i > 0; i--) c[i] = q[i] - m[i] * c[i + 1];
    return x => {
      if (x <= P[0][0]) return P[0][1];
      if (x >= P[n - 1][0]) return P[n - 1][1];
      let i = 1; while (P[i][0] < x) i++;
      const k = h[i - 1], a = (P[i][0] - x) / k, b = 1 - a;
      return a * P[i - 1][1] + b * P[i][1] + ((a * a * a - a) * c[i - 1] + (b * b * b - b) * c[i]) * k * k / 6;
    };
  }
  // Maximum arrondi : l'arête entre deux surfaces devient un congé
  const doux = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * h * k / 6; };

  /* ---------- formes de la voiture ---------- */
  const L2 = 2.21, ESSIEU = 1.3, RAYON = .335, LARGE = .27, VOIE = .806, PILOTE = .36;
  const pont = courbe([[-2.3, .87], [-2.05, .895], [-1.7, .9], [-1.2, .893], [-.5, .872], [.3, .86], [.95, .858], [1.3, .832], [1.65, .778], [1.95, .706], [2.12, .655], [2.3, .59]]);
  const plan = courbe([[-2.3, .8], [-2, .852], [-1.6, .885], [-1.1, .896], [-.4, .884], [.4, .882], [1.1, .888], [1.6, .876], [2, .83], [2.3, .76]]);
  const galbe = courbe([[.1, -.05], [.2, -.03], [.32, -.008], [.48, .002], [.66, .004], [.78, -.02], [.9, -.075], [1, -.13]]);
  const nezY = courbe([[.1, -.07], [.2, -.022], [.3, -.002], [.42, 0], [.52, -.012], [.6, -.045], [.68, -.115], [.8, -.28]]);
  const queueY = courbe([[.1, .1], [.25, .03], [.4, 0], [.56, .002], [.64, .02], [.78, .03], [.9, .055], [1, .09]]);
  const ligneY = x => .655 - .012 * x; // pli qui court le long de la voiture
  const dessus = (x, z) => {
    const c = z / .85, av = (x - ESSIEU) / .42, ar = (x + ESSIEU + .05) / .5, b = (z - .72) / .17;
    let y = pont(x) - .038 * c * c + (.03 * Math.exp(-av * av) + .022 * Math.exp(-ar * ar)) * Math.exp(-b * b);
    if (x > .95) y += .016 * (1 - pas(.23, .3, z)) * pas(1.02, 1.3, x) * (1 - pas(1.75, 2.1, x)); // bossage du capot
    return y;
  };
  const largeur = (x, y) => {
    const l = ligneY(x);
    return plan(x) + galbe(y) - .016 * pas(l + .008, l - .012, y) * pas(.4, .6, y) * pas(-1.9, -1, x) * (1 - pas(1.4, 1.9, x));
  };
  const avant = (z, y) => L2 + nezY(y) - .3 * (z / .88) ** 2.6;
  const arriere = (z, y) => -L2 + queueY(y) + .15 * (z / .88) ** 3;
  // Carrosserie basse
  function corps(x, y, z) {
    z = abs(z); const f = doux(y - dessus(x, z), z - largeur(x, y), .1);
    return x > 0 ? doux(f, (x - avant(z, y)) * .85, .1) : doux(f, arriere(z, y) - x, .08);
  }
  // Pavillon : pare-brise, toit, lunette et vitres latérales
  const toit = courbe([[-1.95, .74], [-1.7, .885], [-1.3, 1.06], [-.97, 1.172], [-.65, 1.228], [-.3, 1.246], [0, 1.234], [.22, 1.196], [.6, 1.045], [.98, .866], [1.2, .75]]);
  const flanc = courbe([[-1.8, .6], [-1.4, .69], [-1, .742], [-.5, .768], [.2, .768], [.65, .742], [1.05, .69]]);
  function cabine(x, y, z) {
    z = abs(z); const t = x + .2 * z * z * Math.tanh((x + .35) / .5);
    return doux(y - toit(t) + .07 * z * z, z - flanc(x) + .42 * (y - .87), .075);
  }

  /* ---------- projections : un point du dessin (a, b) devient un rayon qui touche la surface ---------- */
  const CARTES = {
    cote: { rayon: (x, y) => [x, y, .15, 0, 0, 1], vers: p => [p[0], p[1]] },
    dessus: { rayon: (x, z) => [x, .5, z, 0, 1, 0], vers: p => [p[0], p[2]] },
    // flancs : rayons en éventail autour d'un axe longitudinal, pour couvrir d'un seul panneau le côté et l'épaule
    flanc: { rayon: (x, b) => [x, .5, .35, 0, sin(b / .5), cos(b / .5)], vers: p => [p[0], .5 * atan2(p[1] - .5, p[2] - .35)] },
    montant: { rayon: (x, b) => [x, .8, .3, 0, sin(b / .45), cos(b / .45)], vers: p => [p[0], .45 * atan2(p[1] - .8, p[2] - .3)] },
    nez: { rayon: (s, y) => [1.2, y, 0, cos(s), 0, sin(s)], vers: p => [atan2(p[2], p[0] - 1.2), p[1]] },
    queue: { rayon: (s, y) => [-1.2, y, 0, -cos(s), 0, sin(s)], vers: p => [atan2(p[2], -1.2 - p[0]), p[1]] },
  };
  function toucher(F, r) {
    let a = 0, b = 1.35, fa = F(r[0], r[1], r[2]), fb = F(r[0] + r[3] * b, r[1] + r[4] * b, r[2] + r[5] * b), t = 0;
    for (let i = 0; i < 24; i++) {
      t = i % 4 === 3 ? (a + b) / 2 : a - fa * (b - a) / (fb - fa);
      const f = F(r[0] + r[3] * t, r[1] + r[4] * t, r[2] + r[5] * t);
      if (abs(f) < 1e-6) break;
      if (f > 0) { b = t; fb = f; } else { a = t; fa = f; }
    }
    return [r[0] + r[3] * t, r[1] + r[4] * t, r[2] + r[5] * t];
  }
  const normale = (F, p) => { const e = 6e-4, f = F(p[0], p[1], p[2]); return unit([F(p[0] + e, p[1], p[2]) - f, F(p[0], p[1] + e, p[2]) - f, abs(p[2]) < e ? 0 : F(p[0], p[1], p[2] + e) - f]); };
  // Point sur une surface, éventuellement décalé vers l'extérieur
  const sur = (F, carte, a, b, d = 0) => { const p = toucher(F, CARTES[carte].rayon(a, b)), n = normale(F, p); return { p: plus(p, n, d), n }; };
  /* ---------- triangulation de Delaunay (insertion et bascule d'arêtes) ---------- */
  function delaunay(pts) {
    const n = pts.length, X = new Float64Array(n + 3), Y = new Float64Array(n + 3); let g = 12345;
    const h = () => ((g = g * 16807 % 2147483647) / 2147483647 - .5) * 2e-6;
    pts.forEach((p, i) => { X[i] = p[0] + h(); Y[i] = p[1] + h(); });
    [[-3000, -2000], [3000, -2000], [0, 4000]].forEach((p, i) => { X[n + i] = p[0]; Y[n + i] = p[1]; });
    const v = [n, n + 1, n + 2], w = [-1, -1, -1]; let last = 0; // w[3t+k] : voisin en face du sommet k
    const cote = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
    const dedans = (a, b, c, d) => { const ax = X[a] - X[d], ay = Y[a] - Y[d], bx = X[b] - X[d], by = Y[b] - Y[d], cx = X[c] - X[d], cy = Y[c] - Y[d]; return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 0; };
    const relie = (t, de, a) => { if (t >= 0) for (let k = 0; k < 3; k++) if (w[t * 3 + k] === de) { w[t * 3 + k] = a; return; } };
    const pile = [];
    for (let i = 0; i < n; i++) {
      let t = last;
      for (let tour = 0; tour < 5000; tour++) { let k = 0; for (; k < 3; k++) if (cote(v[t * 3 + (k + 1) % 3], v[t * 3 + (k + 2) % 3], i) < 0) break; if (k === 3) break; t = w[t * 3 + k]; }
      const [a, b, c] = [v[t * 3], v[t * 3 + 1], v[t * 3 + 2]], [wa, wb, wc] = [w[t * 3], w[t * 3 + 1], w[t * 3 + 2]], t1 = v.length / 3, t2 = t1 + 1;
      v[t * 3 + 2] = i; w[t * 3] = t1; w[t * 3 + 1] = t2; w[t * 3 + 2] = wc; // (a, b, i)
      v.push(b, c, i, c, a, i); w.push(t2, t, wa, t, t1, wb); relie(wa, t, t1); relie(wb, t, t2);
      pile.push(t, t1, t2); last = t;
      while (pile.length) {
        const q = pile.pop(), o = w[q * 3 + 2]; if (o < 0) continue; // le nouveau point est toujours le sommet 2
        let k = 0; while (w[o * 3 + k] !== q) k++;
        const d = v[o * 3 + k], A = v[q * 3], B = v[q * 3 + 1]; if (!dedans(A, B, i, d)) continue;
        const wBi = w[q * 3], wiA = w[q * 3 + 1], e = v[o * 3 + (k + 1) % 3] === B ? 1 : 2, wdA = w[o * 3 + (k + e) % 3], wBd = w[o * 3 + (k + 3 - e) % 3];
        v[q * 3] = A; v[q * 3 + 1] = d; v[q * 3 + 2] = i; w[q * 3] = o; w[q * 3 + 1] = wiA; w[q * 3 + 2] = wdA;
        v[o * 3] = d; v[o * 3 + 1] = B; v[o * 3 + 2] = i; w[o * 3] = wBi; w[o * 3 + 1] = q; w[o * 3 + 2] = wBd;
        relie(wdA, o, q); relie(wBi, q, o); pile.push(q, o);
      }
    }
    const T = []; for (let t = 0; t < v.length; t += 3) if (v[t] < n && v[t + 1] < n && v[t + 2] < n) T.push([v[t], v[t + 1], v[t + 2]]);
    return T;
  }

  /* ---------- tas de triangles ---------- */
  const rgb = {}, lire = h => rgb[h] || (rgb[h] = (c => [c.r, c.g, c.b])(new THREE.Color(h).convertSRGBToLinear()));
  class Tas {
    constructor(genre) { this.genre = genre; this.P = []; this.N = []; this.U = []; this.C = []; this.A = []; this.K = []; this.I = []; }
    // o : couleur et options de matière (em, tint, rough, metal) ; m = -1 pour le miroir
    poser(P, N, U, I, o = {}, m = 1) {
      const b = this.P.length / 3, c = lire(o.c || '#ffffff');
      for (let i = 0; i < P.length; i++) {
        const p = P[i], n = N[i]; this.P.push(p[0], p[1], p[2] * m); this.N.push(n[0], n[1], n[2] * m);
        if (this.genre === 'peau') this.U.push(U[i][0], U[i][1]);
        if (this.genre === 'prop') { this.C.push(c[0], c[1], c[2]); this.A.push(o.em || 0, o.tint || 0, o.rough ?? .7, o.metal || 0); o.code ? this.K.push(U[i][0] * 2 - 1, U[i][1] * 2 - 1, o.val || 0, o.code) : this.K.push(0, 0, 0, 0); }
      }
      for (let i = 0; i < I.length; i += 3) if (m > 0) this.I.push(b + I[i], b + I[i + 1], b + I[i + 2]); else this.I.push(b + I[i], b + I[i + 2], b + I[i + 1]);
    }
    // Ajoute une géométrie three ; miroir : 1 = la recopie de l'autre côté
    add(g, o = {}, miroir = 0) {
      const p = g.attributes.position, n = g.attributes.normal, P = [], N = [];
      for (let i = 0; i < p.count; i++) { P.push([p.getX(i), p.getY(i), p.getZ(i)]); N.push([n.getX(i), n.getY(i), n.getZ(i)]); }
      const I = g.index ? g.index.array : suite(p.count, i => i), W = o.code && suite(p.count, i => [g.attributes.uv.getX(i), g.attributes.uv.getY(i)]); // code : cadran ou écran (garage.js)
      this.poser(P, N, W, I, o); if (miroir) this.poser(P, N, null, I, o, -1);
    }
    fin() {
      const g = new THREE.BufferGeometry(), n = this.P.length / 3, set = (k, a, d) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), d));
      set('position', this.P, 3); set('normal', this.N, 3);
      if (this.genre === 'peau') set('uv', this.U, 2);
      if (this.genre === 'prop') { set('color', this.C, 3); set('aux', this.A, 4); set('lim', this.K, 4); set('wind', new Float32Array(n), 1); }
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); return g;
    }
  }

  /* ---------- atlas de peinture (2048²) ---------- */
  const deplie = b => { const t = b / .5; return .5 + .53 * Math.tan(min(t, .45)) + max(0, t - .45) * .35; };
  const PX = 420, uvPeau = {
    flanc: (x, b, m) => uvPeau.cote(x, deplie(b), m), montant: (x, b, m) => uvPeau.dessus(x, .84 - b * .5, m),
    cote: (x, y, m) => m > 0 ? [1024 + x * PX, (.97 - y) * PX] : [1024 - x * PX, 384 + (.97 - y) * PX],
    dessus: (x, z, m) => [1024 + x * PX, 1184 + z * m * PX], nez: (s, y, m) => [512 - s * m * PX, 1582 + (.97 - y) * PX], queue: (s, y, m) => [1536 + s * m * PX, 1582 + (.97 - y) * PX],
  };

  /* ---------- contours ---------- */
  // Arrondit les coins d'un polygone [[a, b, rayon?]]
  function arrondir(P, r = .02, n = 5) {
    const o = [], k = P.length;
    P.forEach((q, i) => {
      const a = P[(i + k - 1) % k], b = P[(i + 1) % k], R = q[2] ?? r, da = hypot(a[0] - q[0], a[1] - q[1]), db = hypot(b[0] - q[0], b[1] - q[1]), d = min(R * 1.4, da * .48, db * .48);
      if (R < 1e-4) { o.push([q[0], q[1]]); return; }
      const A = [q[0] + (a[0] - q[0]) / da * d, q[1] + (a[1] - q[1]) / da * d], B = [q[0] + (b[0] - q[0]) / db * d, q[1] + (b[1] - q[1]) / db * d];
      for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; o.push([u * u * A[0] + 2 * u * t * q[0] + t * t * B[0], u * u * A[1] + 2 * u * t * q[1] + t * t * B[1]]); }
    });
    return o;
  }
  const rond = (x, y, r, n = 20) => suite(n, i => [x + r * cos(i / n * 2 * PI), y + r * sin(i / n * 2 * PI)]);
  const aire = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  // Oriente, découpe finement et rentre un contour. Le 3e nombre d'un point marque l'arête suivante : 1 = soudée (ni jeu ni bord).
  function preparer(P, trou, finesse, jeu) {
    if (aire(P) > 0 === trou) { const n = P.length, R = P.slice().reverse(); P = R.map((p, i) => [p[0], p[1], R[(i + 1) % n][2]]); }
    const o = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], d = hypot(q[0] - p[0], q[1] - p[1]); if (d < 1e-5) return; const n = max(1, ceil(d / finesse - .01)); for (let k = 0; k < n; k++) o.push([mix(p[0], q[0], k / n), mix(p[1], q[1], k / n), p[2] || 0]); });
    const n = o.length, N = o.map((p, i) => { const q = o[(i + 1) % n], d = hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / d, (q[0] - p[0]) / d, p[2] ? 0 : jeu]; });
    return o.map((p, i) => {
      const a = N[(i + n - 1) % n], b = N[i], det = a[0] * b[1] - a[1] * b[0]; let x, y;
      if (abs(det) < .25) { const m = max(a[2], b[2]); x = (a[0] + b[0]) / 2 * m; y = (a[1] + b[1]) / 2 * m; } else { x = (a[2] * b[1] - b[2] * a[1]) / det; y = (a[0] * b[2] - b[0] * a[2]) / det; }
      return [p[0] + x, p[1] + y, p[2]];
    });
  }
  const interieur = (B, x, y) => { let c = false; for (const P of B) for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const loin = (B, x, y, d) => { for (const P of B) for (let i = 0; i < P.length; i++) { const u = P[i][0] - x, v = P[i][1] - y; if (u * u + v * v < d * d) return false; } return true; };

  /* Panneau : contour projeté sur la surface F.
     o : { tas, mat, contour, trous: [[points] ou { pts, tunnel: [dx, dy, dz], c }], maille, jeu, bord, d (décalage), lignes (points forcés), doublure (matière du revers), sans } */
  function* panneau(A, F, carte, o) {
    const jeu = o.jeu ?? (Cars.net ? .0006 : .003), /* Cars.net : version téléphone, joints dessinés par la matière (car-leger.js) */ maille = o.maille || .05, trous = (o.trous || []).map(t => t.pts ? t : { pts: t });
    const boucles = [preparer(o.contour, false, o.fin || .045, jeu), ...trous.map(t => preparer(t.pts, true, t.fin || o.fin || .024, t.pts.jeu ?? Math.min(jeu, .0022)))];
    const pts = boucles.flat().map(p => [p[0], p[1]]), nb = pts.length, B = boucles[0];
    if (souffle()) yield; const x0 = min(...B.map(p => p[0])), x1 = max(...B.map(p => p[0])), y0 = min(...B.map(p => p[1])), y1 = max(...B.map(p => p[1])), marge = maille * .6;
    for (const l of o.lignes || []) for (const p of l) if (interieur(boucles, p[0], p[1]) && loin(boucles, p[0], p[1], .009)) pts.push(p);
    const forces = [pts.slice(nb)];
    if (souffle()) yield; for (let j = 1, y = y0 + maille * .8; y < y1; j++, y += maille * .87) for (let x = x0 + (j % 2 ? .5 : 1) * maille; x < x1; x += maille) if (interieur(boucles, x, y) && loin(boucles, x, y, marge) && loin(forces, x, y, marge)) pts.push([x, y]);
    const S = pts.map(p => { const q = toucher(F, CARTES[carte].rayon(p[0], p[1])); return { p: q, n: normale(F, q) }; }), I = []; let sens = 0;
    if (souffle()) yield; for (const [a, b, c] of delaunay(pts)) {
      if (!interieur(boucles, (pts[a][0] + pts[b][0] + pts[c][0]) / 3, (pts[a][1] + pts[b][1] + pts[c][1]) / 3)) continue;
      if (!sens) sens = pointe(croix(moins(S[b].p, S[a].p), moins(S[c].p, S[a].p)), S[a].n) > 0 ? 1 : -1;
      sens > 0 ? I.push(a, b, c) : I.push(a, c, b);
    }
    const P = S.map(s => o.d ? plus(s.p, s.n, o.d) : s.p), N = S.map(s => s.n), miroirs = o.seul ? [o.seul] : [1, -1];
    if (souffle()) yield; const uv = (i, m) => { const q = uvPeau[carte](pts[i][0], pts[i][1], m); return [q[0] / 2048, 1 - q[1] / 2048]; };
    const tas = A[o.tas || 'peau'];
    for (const m of miroirs) tas.poser(P, N, tas.genre === 'peau' ? pts.map((_, i) => uv(i, m)) : null, I, o.mat, m);
    if (o.doublure) { const R = []; for (let i = 0; i < I.length; i += 3) R.push(I[i], I[i + 2], I[i + 1]); if (souffle()) yield; for (const m of miroirs) A.prop.poser(S.map(s => plus(s.p, s.n, -(o.epais || .02))), N.map(n => [-n[0], -n[1], -n[2]]), null, R, o.doublure, m); }
    if (o.sansBord) return S;
    // Bords repliés
    let base = 0;
    boucles.forEach((L, b) => {
      const n = L.length, t = b ? trous[b - 1] : {}, R = suite(n, i => {
        const s = S[base + i], T = unit(moins(S[base + (i + 1) % n].p, S[base + (i + n - 1) % n].p)), w = unit(croix(T, s.n)).map(v => v * sens);
        return { p: P[base + i], n: s.n, w };
      }), e = .0016, c = o.bord ?? .008;
      const quads = [], bande = (TT, f0, f1, n0, n1, mat, decoupe) => {
        const Q = [], M = [], W = [], J = [];
        for (let i = 0; i < n; i++) { Q.push(f0(R[i]), f1(R[i])); M.push(n0(R[i]), n1(R[i])); W.push(i, i); }
        for (let i = 0; i < n; i++) { if (L[i][2]) continue; const a = i * 2, d = (i + 1) % n * 2; sens > 0 ? J.push(a, a + 1, d + 1, a, d + 1, d) : J.push(a, d + 1, a + 1, a, d, d + 1); }
        for (const m of miroirs) TT.poser(Q, M, TT.genre === 'peau' ? W.map(i => uv(base + i, m)) : null, J, mat, m);
      };
      const diag = r => unit(plus(r.n, r.w)), bas = r => plus(plus(r.p, r.w, e), r.n, -e);
      if (t.tunnel) { // conduit profond
        const v = t.tunnel, nv = r => unit(plus(r.w, v, -pointe(r.w, v) / pointe(v, v))), fond = r => plus(bas(r), v);
        bande(A.prop, r => r.p, fond, nv, nv, { c: t.c || '#0c0d10', rough: t.rough ?? .5, metal: t.metal || 0 });
      } else {
        const f = r => plus(plus(r.p, r.w, e), r.n, -c), g = r => plus(plus(r.p, r.w, .008), r.n, -max(c + .004, .014));
        bande(tas, r => r.p, f, diag, r => r.w, o.mat);
        if (!o.sansFond && !t.sansFond) { const noir = { c: '#030304', rough: 1 }; bande(A.prop, f, g, r => unit(plus(r.w, r.n)), r => unit(plus(r.w, r.n)), noir); }
      }
      base += n;
    });
    if (souffle()) yield; return S;
  }

  /* ---------- volumes libres ---------- */
  // Surface tendue entre des anneaux de points 3D. o : ferme (anneau fermé), bouts (bouchons), vers (direction de la face visible pour une surface ouverte)
  function anneaux(R, o = {}) {
    const n = R[0].length, ferme = o.ferme !== false, P = R.flat(2), I = [], m = ferme ? n : n - 1, g = new THREE.BufferGeometry();
    for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < m; k++) { const a = i * n + k, b = i * n + (k + 1) % n, c = a + n, d = b + n; I.push(a, b, d, a, d, c); }
    if (o.bouts) for (const q of [0, R.length - 1]) { // sommets doublés : arête vive au bord du bouchon
      const b = P.length / 3; for (const p of R[q]) P.push(...p); P.push(...[0, 1, 2].map(j => R[q].reduce((s, p) => s + p[j], 0) / n));
      for (let k = 0; k < n; k++) q ? I.push(b + k, b + (k + 1) % n, b + n) : I.push(b + (k + 1) % n, b + k, b + n);
    }
    let v = 0; const at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], c0 = R.flat().reduce((s, p) => plus(s, p, 1 / (n * R.length)), [0, 0, 0]);
    for (let i = 0; i < I.length; i += 3) { const a = moins(at(I[i]), c0), b = moins(at(I[i + 1]), c0), c = moins(at(I[i + 2]), c0); v += o.vers ? pointe(croix(moins(b, a), moins(c, a)), o.vers) : pointe(croix(a, b), c); }
    if (v < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  // Section carrée adoucie autour d'un centre : demi-tailles a (z) et b (y), exposant e
  const section = (x, y, z, a, b, e = 2.4, n = 16) => suite(n, k => { const t = (k + .5) / n * 2 * PI, c = cos(t), s = sin(t); return [x, y + b * sign(s) * abs(s) ** (2 / e), z + a * sign(c) * abs(c) ** (2 / e)]; });
  const V = p => new THREE.Vector3(p[0], p[1], p[2]);
  const cyl = (r, h, n = 16, r2 = r, ouvert = false) => new THREE.CylinderGeometry(r2, r, h, n, 1, ouvert);
  const boite = (l, h, w, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  const tore = (R, r, n = 28, m = 8) => new THREE.TorusGeometry(R, r, m, n);
  const boule = (a, b, c, x = 0, y = 0, z = 0, n = 14, m = 10) => new THREE.SphereGeometry(1, n, m).applyMatrix4(new THREE.Matrix4().makeScale(a, b, c)).translate(x, y, z);
  const tube = (pts, r, n = 10, seg = 0, tension = .5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal', tension), seg || (pts.length - 1) * 6, r, n);
  // Barre droite entre deux points
  const barre = (a, b, r, n = 8) => { const A = V(a), D = V(b).sub(A), h = D.length(); return cyl(r, h, n).applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(D, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.divideScalar(h)), new THREE.Vector3(1, 1, 1))); };
  const orienter = (g, p, n, haut) => { // l'axe y de la pièce suit la normale n ; haut fixe l'axe x
    const y = unit(n), h = haut || (abs(y[0]) < .9 ? [1, 0, 0] : [0, 0, 1]), z = unit(croix(h, y)), x = croix(y, z);
    return g.applyMatrix4(new THREE.Matrix4().makeBasis(V(x), V(y), V(z)).setPosition(p[0], p[1], p[2]));
  };
  const plaque = (pts, ep, bis = .004) => Cars.ext(Cars.poly(pts), ep, min(bis, ep * .45)); // épaisseur selon z, centrée
  // Ruban plat le long d'un chemin : largeur selon `l`, épaisseur e
  function sangle(pts, demi, e, l) {
    const c = new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal'), n = (pts.length - 1) * 5;
    return anneaux(suite(n + 1, i => { const p = c.getPoint(i / n).toArray(), t = c.getTangent(i / n).toArray(), w = unit(l), h = unit(croix(t, w)); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => plus(plus(p, w, a * demi), h, b * e)); }), { bouts: 1 });
  }
  // Cordon posé sur une surface (joints de vitres) : points { p, n }
  function cordon(S, w, h, ferme = true) {
    if (Cars.net) { w *= 1.5; h *= 1.6; } // téléphone : assez large pour rester un trait plein
    const n = S.length, R = S.map((s, i) => { const a = S[ferme ? (i + n - 1) % n : max(0, i - 1)].p, b = S[ferme ? (i + 1) % n : min(n - 1, i + 1)].p, c = unit(croix(moins(b, a), s.n)); return [[-w, -.004], [-w * .7, h], [w * .7, h], [w, -.004]].map(([u, v]) => plus(plus(s.p, c, u), s.n, v)); });
    if (ferme) R.push(R[0]); return anneaux(R, { ferme: false, vers: S[0].n });
  }

  /* ---------- lettres en relief, faites de traits ---------- */
  const TRAITS = {
    A: '0004 0426 2644 4440 0242', D: '0006 0626 2644 4442 4220 2000', E: '4000 0006 0646 0333', F: '0006 0646 0333', G: '4606 0600 0040 4043 4323', H: '0006 4046 0343', I: '2026', K: '0006 0346 0340', L: '0600 0040', N: '0006 0640 4046',
    O: '0006 0646 4640 4000', R: '0006 0646 4643 4303 0340', S: '4606 0603 0343 4340 4000', T: '0646 2620', V: '0620 2046', 0: '0006 0646 4640 4000', 1: '2026 0426', 2: '0646 4643 4303 0300 0040', 3: '0646 4640 4000 0343', 4: '0603 0343 4640', 5: '4606 0603 0343 4340 4000', 6: '4606 0600 0040 4043 4303', 7: '0646 4610', 8: '0006 0646 4640 4000 0343', 9: '4303 0306 0646 4640 4000', '-': '1333',
  };
  // place(u, v, h) -> point 3D ; u et v en hauteurs de lettre x taille
  function lettres(texte, taille, gras, relief, place) {
    const P = [], g = new THREE.BufferGeometry(), k = taille / 6, larg = 5.7 * k, x0 = -(texte.length * larg - 1.7 * k) / 2;
    [...texte].forEach((c, i) => (TRAITS[c] || '').split(' ').filter(Boolean).forEach(t => {
      const a = [x0 + i * larg + t[0] * k, t[1] * k - taille / 2], b = [x0 + i * larg + t[2] * k, t[3] * k - taille / 2], d = hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / d * gras, (b[1] - a[1]) / d * gras];
      const q = [[a[0] - u[0] + u[1], a[1] - u[1] - u[0]], [b[0] + u[0] + u[1], b[1] + u[1] - u[0]], [b[0] + u[0] - u[1], b[1] + u[1] + u[0]], [a[0] - u[0] - u[1], a[1] - u[1] + u[0]]];
      const h = q.map(p => place(p[0], p[1], relief)), s = q.map(p => place(p[0], p[1], 0)), tri = (...l) => l.forEach(p => P.push(...p));
      tri(h[0], h[1], h[2], h[0], h[2], h[3]); for (let j = 0; j < 4; j++) { const n = (j + 1) % 4; tri(s[j], s[n], h[n], s[j], h[n], h[j]); }
    }));
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }

  /* ---------- carrosserie ---------- */
  const ARC = .385, noir = { c: '#0b0c0f', rough: .32, metal: .1 }, mat = { c: '#101216', rough: .75 }, alu = { c: '#c9ced4', rough: .28, metal: 1 }, acier = { c: '#8d939b', rough: .35, metal: 1 }, joint = { c: '#08090b', rough: .55 };
  const pt = (F, carte, a, b) => toucher(F, CARTES[carte].rayon(a, b));
  const arcRoue = (cx, a0, a1, n = 18) => suite(n + 1, i => { const a = mix(a0, a1, i / n) * PI / 180; return pt(corps, 'cote', cx + ARC * cos(a), RAYON + ARC * sin(a)); });
  // Contour complet à partir de sa moitié z > 0, dessinée du milieu bas au milieu haut
  const entier = P => [...P, ...P.slice().reverse().filter(p => abs(p[0]) > 1e-6).map(p => [-p[0], p[1], p[2]])];
  const entierD = P => [...P, ...P.slice().reverse().filter(p => abs(p[1]) > 1e-6).map(p => [p[0], -p[1], p[2]])];
  const vers = (carte, P) => P.map(CARTES[carte].vers);
  const ligneCapot = courbe([[.95, .668], [1.4, .655], [1.9, .6]]);
  const boutCapot = z => 2.06 - .16 * (abs(z) / .6) ** 2.4;
  const boutCoffre = z => -2.125 + .05 * (z / .62) ** 2;
  const ligneToit = courbe([[-1.75, .5], [-1.4, .535], [-.95, .56], [-.3, .58], [.22, .575], [.6, .605], [.95, .64]]);
  const baseVitre = z => 1.0 - .075 * (z / .64) ** 2, hautVitre = z => .235 - .035 * (z / .57) ** 2, hautLunette = z => -1.0 + .04 * (z / .56) ** 2, baseLunette = z => -1.735 + .05 * (z / .5) ** 2;
  const PHARE = arrondir([[.4, .55], [.56, .547], [.78, .578], [.875, .622], [.865, .65], [.62, .655], [.42, .632]], .02);
  const BOUCHE = arrondir(entier([[0, .21], [.42, .21], [.5, .25], [.475, .405], [.42, .435], [0, .435]]), .03);
  const FENTE = arrondir(entier([[0, .572], [.3, .575], [.345, .59], [.32, .62], [0, .618]]), .012);
  const CONDUIT = arrondir([[.62, .245], [.82, .265], [.81, .395], [.655, .415]], .025);
  const OUIE = arrondir([[1.26, .33], [1.6, .32], [1.565, .5], [1.31, .53]], .03);
  const VITRE1 = arrondir([[.665, .9], [.2, 1.108], [-.06, 1.146], [-.425, 1.15], [-.45, .895]], .028), VITRE2 = arrondir([[-.545, .897], [-.52, 1.147], [-.82, 1.118], [-1.2, .985], [-1.29, .915]], .028);
  const POIGNEE = arrondir([[-.42, .715], [-.235, .712], [-.235, .755], [-.42, .758]], .014);
  const TRAPPE = rond(-1.06, .785, .062, 24), FEUX = [[.655, .683], [.5, .683]], RFEU = .062;

  function* carrosserie(A) {
    // trait dessiné dans une projection, découpé finement : deux panneaux voisins partagent exactement les mêmes points
    const p3 = (carte, L, n = 4) => L.flatMap((q, i) => i < L.length - 1 ? suite(n, k => pt(corps, carte, mix(q[0], L[i + 1][0], k / n), mix(q[1], L[i + 1][1], k / n))) : [pt(corps, carte, q[0], q[1])]);
    if (souffle()) yield; const capotCote = suite(12, i => { const x = mix(.98, 1.9, i / 11); return [x, ligneCapot(x)]; });
    const coin = pt(corps, 'dessus', 1.9, .6), couture = p3('nez', [CARTES.nez.vers(coin), [.8, .692], [.9, .668], [.985, .6], [1.03, .54], CARTES.nez.vers(arcRoue(ESSIEU, 25.4, 25.4, 1)[0])]).slice(0, -1);
    if (souffle()) yield; const pliC = [[0, .008], [0, -.012], [0, -.002]].flatMap(([, d]) => suite(90, i => { const x = -1.9 + i * .042; return pt(corps, 'cote', x, ligneY(x) + d); })), pli = vers('flanc', pliC);
    const bossage = [.23, .265, .3].flatMap(z => suite(26, i => [1.06 + i * .038, z])), bosses = [...bossage, ...bossage.map(q => [q[0], -q[1]])];

    // capot et ses ouïes d'extraction
    if (souffle()) yield; yield* panneau(A, corps, 'dessus', { contour: entierD([[1.03, 0], [1.02, .35], ...capotCote.map((q, i) => i ? q : [.985, ligneCapot(.985)]), ...suite(9, i => { const z = .6 * (1 - (i + 1) / 9); return [boutCapot(z), z]; })]), trous: [OUIE, OUIE.map(q => [q[0], -q[1]])].map(pts => ({ pts, tunnel: [-.02, -.07, 0] })), lignes: [bosses], maille: .05, seul: 1 });
    // auvent noir sous les essuie-glaces
    if (souffle()) yield; yield* panneau(A, corps, 'dessus', { tas: 'prop', mat, contour: entierD([[.84, 0], [.82, .3], [.78, .66], [.98, .668], [1.018, .35], [1.026, 0]]), sansBord: 1, d: -.012, seul: 1 });
    // aile avant
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('dessus', [[.765, .7], [.9, .69], ...capotCote]), ...couture.slice(1), ...arcRoue(ESSIEU, 25.4, 192.8), ...p3('cote', [[.765, .25], [.765, .5]])]), lignes: [pli] });
    // porte, avec le creux de la poignée
    if (souffle()) yield; const bordPorte = [[-.5, .7], [-.505, .5], [-.44, .27], [-.42, .25]];
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('dessus', [[-.5, .7], [.13, .715], [.765, .7]]), ...p3('cote', [[.765, .5], [.765, .275], [.75, .25], ...bordPorte.slice().reverse()])]), trous: [{ pts: vers('flanc', p3('cote', POIGNEE, 1).slice(0, -1)), tunnel: [0, 0, -.025], fin: .012 }], lignes: [pli] });
    // aile arrière, avec la trappe à essence
    if (souffle()) yield; const trappe = vers('flanc', p3('cote', TRAPPE, 1)), coinA = CARTES.queue.vers(pt(corps, 'dessus', boutCoffre(.62), .62)), coutH = p3('queue', [coinA, [.8, .84], [.805, .7], [.81, .585]]), coutB = p3('queue', [[.81, .585], [.93, .575], [1.03, .55], CARTES.queue.vers(arcRoue(-ESSIEU, 154.6, 154.6, 1)[0])]).slice(0, -1), coffreCote = suite(6, i => { const x = mix(-1.69, boutCoffre(.62), i / 5); return [x, .645 - .025 * i / 5]; });
    if (souffle()) yield; yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('cote', bordPorte), ...arcRoue(-ESSIEU, -12.8, 154.6), ...coutB.slice().reverse(), ...coutH.slice(0, -1).reverse(), ...p3('dessus', [...coffreCote.slice(0, -1).reverse(), [-1.55, .66], [-1.2, .69], [-.8, .7], [-.5, .7]])]), trous: [{ pts: trappe, fin: .012 }], lignes: [pli] });
    if (souffle()) yield; yield* panneau(A, corps, 'flanc', { contour: trappe, fin: .012 });
    // bas de caisse
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', p3('cote', [[.945, .172], [.92, .25], [.5, .25], [-.4, .25], [-.92, .25], [-.945, .172]])), bord: .01 });
    // coffre
    yield* panneau(A, corps, 'dessus', { contour: entierD([...suite(11, i => [boutCoffre(.62 * i / 11), .62 * i / 11]), ...coffreCote.slice().reverse(), [-1.7, .35], [-1.7, 0]]), seul: 1 });
    // pare-chocs avant : grande bouche, fente entre les phares, conduits de frein, phares
    if (souffle()) yield; const m = P => P.map(q => [-q[0], q[1]]), prof = [-.09, 0, 0], arcAv = vers('nez', arcRoue(ESSIEU, -23, 25.4, 8));
    yield* panneau(A, corps, 'nez', { contour: entier([[0, .185], [.5, .18], ...arcAv, ...vers('nez', couture).slice().reverse(), ...suite(9, i => { const z = .6 * (1 - (i + 1) / 9); return CARTES.nez.vers(pt(corps, 'dessus', boutCapot(z), z)); })]), seul: 1,
      trous: [{ pts: BOUCHE, tunnel: prof }, { pts: FENTE, tunnel: [-.05, 0, 0], fin: .014 }, ...[CONDUIT, m(CONDUIT)].map(pts => ({ pts, tunnel: prof })), ...[PHARE, m(PHARE)].map(pts => ({ pts, tunnel: [-.1, -.004, 0], fin: .014 }))] });
    // face arrière et ses feux ronds en creux
    if (souffle()) yield; const haut = suite(12, i => { const z = .62 * (1 - i / 11); return CARTES.queue.vers(pt(corps, 'dessus', boutCoffre(z), z)); });
    const ronds = FEUX.flatMap(([s, y]) => [rond(s, y, RFEU, 26), rond(-s, y, RFEU, 26)]);
    yield* panneau(A, corps, 'queue', { contour: entier([[0, .585], ...vers('queue', coutH).reverse(), ...haut.slice(1)]), trous: ronds.map(pts => ({ pts, tunnel: [.06, 0, 0], c: '#1b0506', rough: .3, fin: .014 })), seul: 1, lignes: [.725, .75, .775].flatMap(a => [a, -a]).map((a, k) => suite(12, i => [a, .6 + i * .021 + (k >> 1) % 2 * .01])) });
    // pare-chocs arrière
    if (souffle()) yield; const arcAr = vers('queue', arcRoue(-ESSIEU, 154.6, 203, 8)).reverse();
    yield* panneau(A, corps, 'queue', { contour: entier([[0, .325], [.46, .325], [.54, .3], [.6, .2], [.8, .18], ...arcAr, ...vers('queue', coutB).reverse(), [0, .585]]), seul: 1, maille: .038, fin: .034, trous: [{ pts: arrondir(entier([[0, .4], [.215, .4], [.215, .525], [0, .525]]), .015), tunnel: [.035, 0, 0], c: '#101216' }] });

    /* pavillon */
    if (souffle()) yield; const revers = { c: '#17191e', rough: .95 }, cR = p => pt(cabine, p[0], p[1], p[2]), rive = suite(34, i => { const x = mix(.95, -1.72, i / 33); return [x, ligneToit(x)]; });
    const bas = suite(12, i => cR(['cote', mix(-1.72, .95, i / 11), .845]));
    const fen = P => vers('montant', P.map(q => cR(['cote', ...q])));
    // rangées de points serrées le long du congé du toit, pour des reflets nets
    if (souffle()) yield; const filR = [.011, .026, .046].flatMap((d, k) => suite(86, i => { const x = mix(.9, -1.66, (i + k % 2 * .5) / 85), q = CARTES.montant.vers(cR(['dessus', x, ligneToit(x)])); return [x, q[1] - d]; }));
    yield* panneau(A, cabine, 'montant', { maille: .06, fin: .03, lignes: [filR], contour: vers('montant', [...rive.map(q => cR(['dessus', ...q])), ...bas]), trous: [VITRE1, VITRE2].map(P => ({ pts: fen(P), fin: .018 })), doublure: revers, bord: .02, sansFond: 1, epais: .02 });
    if (souffle()) yield; const riveToit = rive.filter(q => q[0] < hautVitre(.57) - .02 && q[0] > hautLunette(.55) + .02);
    yield* panneau(A, cabine, 'dessus', { contour: entierD([[hautVitre(0), 0], [hautVitre(.3), .3], [hautVitre(.57), ligneToit(hautVitre(.57))], ...riveToit, [hautLunette(.555), ligneToit(hautLunette(.555))], [hautLunette(.3), .3], [hautLunette(0), 0]]), doublure: revers, bord: .02, seul: 1, epais: .02 });
    // vitres
    if (souffle()) yield; const verre = { tas: 'verre', d: -.004, sansBord: 1, maille: .08, jeu: 0 }, coteV = (h, b) => rive.filter(q => q[0] < b - .02 && q[0] > h + .02);
    yield* panneau(A, cabine, 'dessus', { ...verre, seul: 1, contour: entierD([[baseVitre(0), 0], [baseVitre(.35), .35], [baseVitre(.635), .637], ...coteV(hautVitre(.57), baseVitre(.635)), [hautVitre(.57), ligneToit(.2)], [hautVitre(.3), .3], [hautVitre(0), 0]]) });
    if (souffle()) yield; yield* panneau(A, cabine, 'dessus', { ...verre, seul: 1, contour: entierD([[hautLunette(0), 0], [hautLunette(.3), .3], [hautLunette(.555), .56], ...coteV(baseLunette(.5), hautLunette(.555)), [baseLunette(.5), .503], [baseLunette(.3), .3], [baseLunette(0), 0]]) });
    for (const P of [VITRE1, VITRE2]) { if (souffle()) yield; yield* panneau(A, cabine, 'montant', { ...verre, contour: fen(P) }); }
    // joints en caoutchouc
    if (souffle()) yield; const trait3 = (carte, L, d = 0) => L.map(q => sur(cabine, carte, q[0], q[1], d)), dense = (L, n = 3) => L.flatMap((q, i) => i < L.length - 1 ? suite(n, k => [mix(q[0], L[i + 1][0], k / n), mix(q[1], L[i + 1][1], k / n)]) : [q]);
    for (const P of [VITRE1, VITRE2]) A.prop.add(cordon(trait3('cote', P), .009, .004), joint, 1);
    if (souffle()) yield; A.prop.add(cordon(trait3('dessus', rive), Cars.net ? .009 : .012, .006, false), joint, 1);
    for (const f of [hautVitre, hautLunette, baseVitre]) A.prop.add(cordon(trait3('dessus', suite(17, i => { const z = mix(-.57, .57, i / 16); return [f(z), z]; })), .011, .004, false), joint);
    // bande sérigraphiée noire en haut du pare-brise
    if (souffle()) yield; yield* panneau(A, cabine, 'dessus', { tas: 'prop', mat: { c: '#08090c', rough: .2 }, d: -.0025, sansBord: 1, jeu: 0, maille: .06, seul: 1, contour: entierD([[hautVitre(0) + .085, 0], [hautVitre(.57) + .08, .572], [hautVitre(.57), .572], [hautVitre(0), 0]]) });
  }

  /* ---------- ailes élargies boulonnées, passages de roue ---------- */
  function* elargisseurs(A) {
    // profil : [rayon, part de la surface (0) ou du bord (1), z du bord, avancée]
    const PR = [[.468, 0, 0, .001], [.466, 0, 0, .007], [.44, 0, 0, .008], [.432, .12, .95, .008], [.42, .55, .95, .004], [.402, .93, .955, 0], [.388, 1, .962, 0], [.373, 1, .962, 0], [.367, 1, .956, 0], [.367, 1, .9, 0], [.372, 1, .8, 0]];
    if (souffle()) yield; for (const cx of [ESSIEU, -ESSIEU]) {
      if (souffle()) yield; const a0 = -24, a1 = 204, n = 34, R = suite(n + 1, i => {
        const a = mix(a0, a1, i / n) * PI / 180, bout = pas(0, .07, min(i, n - i) / n);
        return PR.map(([r, t, z, d]) => {
          const x = cx + r * cos(a), y = RAYON + r * sin(a), s = sur(corps, 'cote', x, min(y, dessus(x, .8) - .012), d);
          return t ? [mix(s.p[0], x, t), mix(s.p[1], y, t), mix(s.p[2], mix(s.p[2] + .012, z, mix(.55, 1, bout)), t)] : s.p;
        });
      });
      if (souffle()) yield; A.peau2.add(anneaux(R, { ferme: false, vers: [0, .4, 1] }), {}, 1);
      for (const q of [R[0], R[n]]) A.peau2.add(anneaux([q.slice(0, 9), q.slice(0, 9).map(() => [q[8][0], q[8][1], q[8][2] - .06])], { ferme: false, vers: [0, -1, 0] }), {}, 1);
      // vis tout autour
      for (let k = 0; k < 13; k++) { if (souffle()) yield; const a = mix(-8, 188, k / 12) * PI / 180, x = cx + .4535 * cos(a), s = sur(corps, 'cote', x, min(RAYON + .4535 * sin(a), dessus(x, .8) - .02), .008); A.prop.add(orienter(boule(.0075, .006, .0075, 0, 0, 0, 7, 4), s.p, s.n), { c: '#e7ebef', rough: .2, metal: 1 }, 1); }
      // passage de roue : voûte et joue intérieure
      const voute = suite(23, i => { const a = mix(-35, 215, i / 22) * PI / 180; return [[cx + .392 * cos(a), RAYON + .392 * sin(a), .9], [cx + .392 * cos(a), RAYON + .392 * sin(a), .5]]; });
      if (souffle()) yield; A.prop.add(anneaux(voute, { ferme: false, vers: [0, -1, 0] }), { c: '#08090b', rough: .95 }, 1);
      const joue = new THREE.CircleGeometry(.4, 28).translate(cx, RAYON, .505); A.prop.add(joue, { c: '#060708', rough: 1 }, 1);
    }
    // soubassement
    for (const [x0, x1, z0, z1] of [[-1.98, 1.96, 0, .51], [-.93, .93, .5, .85], [1.68, 1.92, .5, .76], [-1.98, -1.7, .5, .8]]) A.prop.add(boite(x1 - x0, .02, z1 - z0, (x0 + x1) / 2, .165, (z0 + z1) / 2), { c: '#0a0b0d', rough: .9 }, 1);
  }

  /* ---------- optiques ---------- */
  function* phares(A) {
    const ombre = (d, F = corps) => (x, y, z) => F(x + d, y, z);
    yield* panneau(A, ombre(.095), 'nez', { tas: 'prop', mat: { c: '#0c0e12', rough: .3, metal: .4 }, contour: arrondir([[.37, .52], [.86, .52], [.93, .6], [.93, .68], [.37, .67]], .01), sansBord: 1, jeu: 0 });
    // glace du phare
    yield* panneau(A, corps, 'nez', { tas: 'verre', contour: PHARE, d: -.001, sansBord: 1, jeu: .001, fin: .02 });
    if (souffle()) yield; const place = (g, s, y, d) => { const p = pt(corps, 'nez', s, y); return orienter(g, [p[0] - d, p[1], p[2]], [1, .04, .12]); };
    for (const [s, y, r] of [[.515, .6, .041], [.665, .611, .038]]) {
      if (souffle()) yield; const bol = new THREE.LatheGeometry([[r * .45, -.03], [r * .6, -.022], [r * .85, -.008], [r, .012], [r * 1.12, .014], [r * 1.15, .006], [r * 1.12, -.03]].map(q => new THREE.Vector2(...q)), 20); 
      const g = place(bol, s, y, .055);
      A.prop.add(inverse(g), { c: '#dfe4ea', rough: .12, metal: 1 }, 1);
      A.prop.add(place(tore(r * 1.12, .0035, 25, 3).rotateX(PI / 2), s, y, .043), { c: '#19d3ff', em: .8, rough: .3 }, 1);
      if (souffle()) yield; A.phare.add(place(boule(r * .52, .012, r * .52, 0, 0, 0, 12, 6), s, y, .073), {}, 1);
      A.verre.add(place(new THREE.SphereGeometry(r * 1.02, 18, 6, 0, 2 * PI, 0, PI * .42).scale(1, .62, 1), s, y, .062), {}, 1);
    }
    // feux de jour : filet lumineux le long du bas, clignotant orange, ailettes
    if (souffle()) yield; const filet = suite(12, i => { const s = mix(.43, .8, i / 11), p = pt(corps, 'nez', s, .562 + .06 * pas(.5, .95, (s - .3) * 1.5) * .9); return [p[0] - .022, p[1], p[2]]; });
    A.phare.add(tube(filet, .0036, 5, 16), {}, 1);
    A.prop.add(tube(filet.map(p => [p[0] - .006, p[1] - .001, p[2]]), .0075, 5, 16), { c: '#1a1d22', rough: .3, metal: .6 }, 1);
    if (souffle()) yield; for (let k = 0; k < 4; k++) { const p = pt(corps, 'nez', .765 + k * .022, .628); A.prop.add(boite(.03, .03, .012, p[0] - .05, p[1], p[2]), { c: '#ff7a10', em: .55, rough: .3 }, 1); }
    // feux arrière ronds
    FEUX.forEach(([s, y], i) => {
      const p = pt(corps, 'queue', s, y), n = [-1, 0, .1], pose = (g, d) => orienter(g, [p[0] + d, p[1], p[2] + 0], n);
      A.prop.add(pose(new THREE.CircleGeometry(RFEU + .01, 28).rotateX(-PI / 2), .052), { c: '#2a0508', rough: .35, metal: .2 }, 1);
      A.prop.add(pose(tore(RFEU - .001, .0045, 26, 3).rotateX(PI / 2), -.001), { c: '#b9bec5', rough: .2, metal: 1 }, 1);
      A.feu.add(pose(tore(.043, .0065, 26, 5).rotateX(PI / 2), .026), {}, 1);
      A.prop.add(pose(tore(.0535, .004, 28, 4).rotateX(PI / 2), .034), { c: '#8c0d14', rough: .2, metal: .5 }, 1);
      const cone = new THREE.LatheGeometry([[.036, .004], [.03, -.006], [.024, .004], [.018, -.004], [.0001, .002]].map(q => new THREE.Vector2(...q)).reverse(), 24);
      A.prop.add(pose(cone, .038), i ? { c: '#e9edf2', rough: .15, metal: .9 } : { c: '#a60f18', rough: .2, metal: .4 }, 1);
      A.feu.add(pose(boule(.013, .008, .013, 0, 0, 0, 12, 8), .03), {}, 1);
      A.verre.add(pose(new THREE.SphereGeometry(.09, 18, 4, 0, 2 * PI, 0, .74).translate(0, -.0655, 0), .002), {}, 1);
    });
    // bandeau noir en relief entre les feux
    if (souffle()) yield; yield* panneau(A, corps, 'queue', { tas: 'prop', mat: noir, d: .0035, jeu: 0, bord: .004, sansFond: 1, seul: 1, contour: arrondir(entier([[0, .607], [.7, .607], [.755, .683], [.7, .76], [0, .76]]), .03), trous: FEUX.flatMap(([s, y]) => [rond(s, y, RFEU + .003, 26), rond(-s, y, RFEU + .003, 26)]) });
  }
  // Feux de recul : deux petits blocs blancs sous le pare-chocs
  function* recul(A) { for (const s of [.27]) { if (souffle()) yield; const p = pt(corps, 'queue', s, .4); A.prop.add(Cars.round(.02, .035, .09, p[0] + .004, .4, p[2], .005), { c: '#c9ccd0', tint: 5, rough: .2 }, 1); A.prop.add(boite(.03, .047, .102, p[0] + .012, .4, p[2]), noir, 1); } }
  const inverse = g => { const h = g.clone(), n = h.attributes.normal, I = Array.from(h.index.array); for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; h.setIndex(I); return h; };

  /* ---------- grilles, échangeur, capot, accessoires ---------- */
  // Treillis en losange découpé par un contour ; place(a, b) -> point 3D
  function treillis(tas, contour, e, r, place, o, miroir) {
    const x0 = min(...contour.map(p => p[0])), x1 = max(...contour.map(p => p[0])), y0 = min(...contour.map(p => p[1])), y1 = max(...contour.map(p => p[1])), h = y1 - y0;
    for (const d of [1, -1]) for (let c = x0 - h; c < x1 + h; c += e) {
      const A = [c, d > 0 ? y0 : y1], D = [h, d * h], T = [];
      contour.forEach((p, i) => { const q = contour[(i + 1) % contour.length], ex = q[0] - p[0], ey = q[1] - p[1], det = D[0] * ey - D[1] * ex; if (abs(det) < 1e-9) return; const t = ((p[0] - A[0]) * ey - (p[1] - A[1]) * ex) / det, u = ((p[0] - A[0]) * D[1] - (p[1] - A[1]) * D[0]) / det; if (u >= 0 && u < 1) T.push(t); });
      T.sort((a, b) => a - b); for (let i = 0; i + 1 < T.length; i += 2) if (T[i + 1] - T[i] > .03) tas.add(barre(place(A[0] + D[0] * T[i], A[1] + D[1] * T[i], d), place(A[0] + D[0] * T[i + 1], A[1] + D[1] * T[i + 1], d), r, 3), o, miroir);
    }
  }
  const plaqueImmat = (A, p, sens, larg, haut) => { // sens : 1 = vers l'avant, -1 = vers l'arrière
    A.prop.add(Cars.ext(Cars.poly(arrondir([[-larg / 2, -haut / 2], [larg / 2, -haut / 2], [larg / 2, haut / 2], [-larg / 2, haut / 2]], .01)), .01, .002).rotateY(sens * PI / 2).translate(...p), { c: '#e9edf0', rough: .4 });
    const pl = (u, v, h) => [p[0] + sens * (.005 + h), p[1] + v, p[2] - sens * u];
    A.prop.add(lettres('34-12', haut * .5, .0042, .003, (u, v, h) => pl(u + .012, v - haut * .1, h)), { c: '#12643a', rough: .5 });
    A.prop.add(lettres('GL 500', haut * .16, .0016, .002, (u, v, h) => pl(u, v + haut * .34, h)), { c: '#12643a', rough: .5 });
    for (const q of [-1, 1]) A.prop.add(orienter(cyl(.006, .004, 8), pl(q * larg * .38, haut * .34, .001), [sens, 0, 0]), alu);
  };
  function* facades(A) {
    // échangeur d'air derrière la bouche
    const xE = 2.03, zE = .47; A.prop.add(boite(.05, .24, zE * 2, xE - .045, .32, 0), { c: '#565b62', rough: .6, metal: .8 });
    for (let k = 0; k < 9; k++) A.prop.add(Cars.round(.03, .012, zE * 2, xE - .012, .222 + k * .0245, 0, .004), { c: '#c3c8ce', rough: .32, metal: 1 });
    if (souffle()) yield; for (let k = 0; k < 8; k++) for (let i = 0; i < 46; i++) { if (souffle()) yield; A.prop.add(new THREE.PlaneGeometry(.016, .0135).rotateY(PI / 2 + (i % 2 ? .75 : -.75)).translate(xE - .012, .2345 + k * .0245, -zE + .012 + i * .0205), { c: '#a9afb6', rough: .4, metal: .9 }); }
    for (const m of [1, -1]) A.prop.add(boule(.05, .125, .05, xE - .05, .325, m * (zE + .01)), alu);
    if (souffle()) yield; A.prop.add(tube([[xE - .05, .4, zE], [xE - .06, .44, zE + .05], [xE - .2, .45, zE + .06]], .028, 10), { c: '#1c6fd8', rough: .35 }, 1);
    const surNez = d => (a, b) => { const p = pt(corps, 'nez', a, b); return [p[0] - d, p[1], p[2]]; }, grille = { c: '#24282e', rough: .35, metal: .8 };
    treillis(A.prop, BOUCHE, .034, .0022, (a, b, d) => surNez(.028 + d * .002)(a, b), grille);
    if (souffle()) yield; treillis(A.prop, FENTE, .02, .0016, surNez(.018), grille); treillis(A.prop, CONDUIT, .024, .0018, surNez(.02), grille, 1);
    const fondN = (C, d) => Decor.fini(panneau(A, (x, y, z) => corps(x + d, y, z), 'nez', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: C, jeu: -.02, sansBord: 1, seul: C === FENTE ? 1 : 0 })); fondN(FENTE, .048); fondN(CONDUIT, .085);
    if (souffle()) yield; { const p = pt(corps, 'nez', 0, .5); plaqueImmat(A, [p[0] + .012, .5, 0], 1, .33, .095); } { const p = pt(corps, 'queue', 0, .46); A.prop.add(boite(.008, .15, .46, p[0] + .034, .4625, 0), mat); plaqueImmat(A, [p[0] + .02, .455, 0], -1, .33, .1); for (const m of [1, -1]) A.prop.add(boite(.018, .008, .05, p[0] + .014, .518, m * .09), { c: '#fff6e0', em: 1.6 }); }

    // lame avant, tirants et équerres
    if (souffle()) yield; const bordNez = (s, d) => { const p = pt(corps, 'nez', s, .2), k = [cos(s) * .8 + .2, sin(s)]; return [p[0] + k[0] * d, p[2] + k[1] * d * .8]; };
    const demi = [...suite(15, i => bordNez(i / 14 * .97, .075 - .02 * i / 14)), [1.7, .925], [1.66, .84], [1.68, .1], [1.68, 0]];
    A.carbone.add(plaque([...demi, ...demi.slice(1, -1).reverse().map(q => [q[0], -q[1]])], .014, .004).rotateX(PI / 2).translate(0, .163, 0));
    if (souffle()) yield; for (const s of [.2, .47]) { if (souffle()) yield; const a = pt(corps, 'nez', s, .3), b = bordNez(s, .055); A.prop.add(barre([a[0] - .004, .3, a[2]], [b[0], .17, b[1]], .0045, 8), alu, 1); for (const q of [[a[0], .3, a[2]], [b[0], .172, b[1]]]) A.prop.add(boule(.009, .009, .009, ...q, 6, 4), { c: '#ff2d95', rough: .3, metal: .7 }, 1); }
    A.carbone.add(plaque([[-.13, 0], [.12, 0], [.1, .05], [-.09, .115], [-.13, .11]], .008, .002).rotateY(.4).translate(1.83, .158, .885), {}, 1);
    // canards
    if (souffle()) yield; for (const [y, l, s0] of [[.35, .075, .8], [.455, .06, .83]]) { if (souffle()) yield; A.carbone.add(anneaux(suite(9, i => { const t = i / 8, s = mix(s0, 1.02, t), p = sur(corps, 'nez', s, y + .05 * t * t), w = l * (.25 + .75 * t), h = unit([p.n[0], 0, p.n[2]]), b = plus(p.p, h, -.01), c = plus(plus(p.p, h, w), [0, 1, 0], .018 * t), e = [0, .003, 0]; return [plus(b, e), plus(plus(c, e), h, -.004), plus(plus(c, [0, .012, 0]), h, 0), moins(c, e), moins(b, e)]; }), { bouts: 1 }), {}, 1); }

    // jupes latérales
    if (souffle()) yield; A.carbone.add(plaque([[-.93, .84], [.93, .84], [.95, .955], [.86, .972], [-.84, .972], [-.95, .955]], .012, .003).rotateX(PI / 2).translate(0, .158, 0), {}, 1);
    for (const x of [.84, -.84]) A.carbone.add(plaque([[-.09, 0], [.09, 0], [.05, .1], [-.06, .115]], .006, .002).translate(x, .158, .962), {}, 1);
    if (souffle()) yield; for (let k = 0; k < 9; k++) A.prop.add(boule(.007, .004, .007, -.78 + k * .195, .166, .93, 6, 3), acier, 1);

    // diffuseur et échappements
    A.carbone.add(anneaux(suite(9, i => { const t = i / 8, x = mix(-1.72, -2.215, t), y = .165 + .135 * t ** 1.5; return [[x, y + .012, -.5], [x, y + .012, .5], [x, y, .5], [x, y, -.5]]; }), { bouts: 1 }));
    if (souffle()) yield; for (let k = -3; k <= 3; k++) A.carbone.add(plaque(arrondir([[-1.76, .17], [-1.9, .14], [-2.2, .15], [-2.235, .185], [-2.215, .3]], .02, 2), .008, .002).translate(0, 0, k * .15));
    for (const m of [1, -1]) A.carbone.add(plaque([[-1.72, .15], [-2.1, .15], [-2.12, .2], [-1.72, .2]], .01, .002).translate(0, 0, m * .62));
    if (souffle()) yield; const tuyau = new THREE.LatheGeometry([[.038, .16], [.041, -.02], [.043, -.1], [.047, -.108], [.052, -.106], [.053, -.09], [.05, .02], [.046, .17]].map(q => new THREE.Vector2(...q)), 20);
    { const z = .375, g = tuyau.clone().rotateZ(-PI / 2 - .06).translate(-2.17, .262, z); A.prop.add(inverse(g), { c: '#b8b2c8', rough: .22, metal: 1 }, 1); if (souffle()) yield; A.prop.add(g, { c: '#77727f', rough: .3, metal: 1 }, 1); A.prop.add(tore(.049, .0045, 20, 5).rotateY(PI / 2).translate(-2.275, .268, z), { c: '#6a5bd6', rough: .2, metal: 1 }, 1); A.prop.add(new THREE.CircleGeometry(.05, 20).rotateY(-PI / 2).translate(-2.04, .255, z), { c: '#020202', rough: 1 }, 1); }
    if (souffle()) yield; A.prop.add(boite(.2, .17, 1.46, -1.97, .265, 0), { c: '#0a0b0d', rough: .9 });

    // crochets de remorquage
    for (const [x, z, y, n] of Cars.net ? [] : [[2.27, -.34, .215, 1], [-2.27, -.52, .235, -1]]) { if (souffle()) yield; A.prop.add(tore(.03, .008, 24, 8).translate(x, y, z), { c: '#ff1f3c', rough: .35, metal: .3 }); A.prop.add(boite(.12, .014, .022, x - n * .085, y, z), { c: '#ff1f3c', rough: .35, metal: .3 }); }

    // ouïes du capot : lamelles et moteur deviné dessous
    for (let k = 0; k < 5; k++) { if (souffle()) yield; A.peau2.add(plaque([[-.026, -.014], [.018, .004], [.02, .01], [-.027, -.007]], .176, .001).translate(1.33 + k * .049, dessus(1.33 + k * .049, .42) - .009, .422), {}, 1); }
    if (souffle()) yield; A.prop.add(boite(.4, .01, .28, 1.43, .7, .42), { c: '#08090b', rough: 1 }, 1);
    // attaches de capot
    for (const [x, z] of [[1.9, .42]]) { if (souffle()) yield; const s = sur(corps, 'dessus', x, z); A.prop.add(orienter(cyl(.021, .004, 20), plus(s.p, s.n, .001), s.n), { c: '#1b1e23', rough: .4, metal: .6 }, 1); A.prop.add(orienter(cyl(.006, .03, 10), plus(s.p, s.n, .012), s.n), alu, 1); A.prop.add(barre(plus(plus(s.p, s.n, .017), [0, 0, 1], -.022), plus(plus(s.p, s.n, .017), [0, 0, 1], .022), .0025, 6), { c: '#ff2d95', rough: .3, metal: .6 }, 1); }

    // poignées de porte
    if (souffle()) yield; { const a = pt(corps, 'cote', -.4, .737), b = pt(corps, 'cote', -.255, .734); A.prop.add(boite(.2, .06, .004, -.33, .735, a[2] - .026), { c: '#08090b', rough: .8 }, 1); A.prop.add(sangle([[a[0] - .012, a[1], a[2] - .004], [a[0] + .03, .738, a[2] + .008], [b[0] - .03, .737, b[2] + .008], [b[0] + .012, b[1], b[2] - .004]], .01, .004, [0, 1, 0]), noir, 1); }
    // trappe : vis
    if (souffle()) yield; for (let k = 0; k < 6; k++) { if (souffle()) yield; const a = k / 6 * 2 * PI, s = sur(corps, 'cote', -1.06 + .046 * cos(a), .785 + .046 * sin(a)); A.prop.add(orienter(boule(.005, .003, .005, 0, 0, 0, 8, 4), s.p, s.n), alu, 1); }

    // rétroviseurs
    { const cz = .935, cy = .945, x = .6, R = [[-.05, .066, .038], [-.045, .083, .052], [-.02, .09, .058], [.02, .08, .052], [.05, .05, .034], [.064, .016, .012]].map(([d, a, b]) => section(x + d, cy, cz + d * .1, a, b, 3, 18)); if (souffle()) yield; A.peau2.add(anneaux(R, { bouts: 1 }), {}, 1);
      A.prop.add(anneaux([section(x - .048, cy, cz, .074, .044, 3, 18), section(x - .054, cy, cz, .076, .046, 3, 18), section(x - .055, cy, cz, .068, .039, 3, 18), section(x - .046, cy, cz, .066, .037, 3, 18)]), noir, 1);
      const G = section(x - .049, cy, cz, .068, .039, 3, 18).reverse(); if (souffle()) yield; A.miroir.add(anneaux([G, G.map(p => [p[0] + .002, cy, cz])], { ferme: true, vers: [-1, 0, 0] }), {}, 1);
      const a = pt(corps, 'dessus', .62, .79); A.prop.add(anneaux([[.62, a[1] - .01, .79, .012, .03], [.615, .885, .82, .01, .026], [.605, .92, .87, .012, .024]].map(([X, y, z, h, l]) => suite(12, k => { const t = k / 12 * 2 * PI; return [X + l * cos(t), y + h * sin(t) * .6, z + h * sin(t) * -.8]; })), { bouts: 1 }), noir, 1);
      if (souffle()) yield; A.prop.add(boite(.008, .008, .075, x + .046, cy, cz + .012), { c: '#ff7a10', em: .5 }, 1); }

    // essuie-glaces
    for (const [z0, z1, x1] of [[.14, .5, .83], [-.44, -.02, .82]]) { if (souffle()) yield; const a = pt(corps, 'dessus', .985, z0), s = sur(cabine, 'dessus', x1, z1, .016), m = sur(cabine, 'dessus', .91, mix(z0, z1, .25), .024); A.prop.add(orienter(cyl(.014, .03, 12), [a[0], a[1] + .008, a[2]], [0, 1, 0]), noir); A.prop.add(tube([[a[0], a[1] + .02, a[2]], m.p, s.p], .0055, 6, 12), noir);
      const B = suite(9, i => { const t = i / 8 - .5; return sur(cabine, 'dessus', x1 + .035 - t * .05 - .12 * t * t, z1 - .06 + t * .46, .007); }); if (souffle()) yield; A.prop.add(tube(B.map(q => q.p), .0045, 5, 14), joint); A.prop.add(tube(B.filter((_, i) => i % 4 === 0).map(q => plus(q.p, q.n, .009)), .0032, 5, 8), noir); }

    // antenne sur le toit
    { const s = sur(cabine, 'dessus', -.86, 0); A.prop.add(boule(.045, .018, .018, s.p[0], s.p[1], 0), noir); A.prop.add(tube([[s.p[0] + .01, s.p[1] + .012, 0], [s.p[0] - .06, s.p[1] + .11, 0], [s.p[0] - .16, s.p[1] + .24, 0]], .0028, 6, 10), noir); if (souffle()) yield; A.prop.add(boule(.005, .005, .005, s.p[0] - .16, s.p[1] + .24, 0, 6, 4), noir); }
  }

  /* ---------- gros aileron sur pieds ---------- */
  function aileron() {
    // une seule géométrie, choisie par le garage : 7 carbone, 1 peinture, 8 feu stop
    const T = new Tas('prop'), vers = o => ({ add: (g, _, m) => T.add(g, o, m) }), A = { prop: T, carbone: vers({ c: '#15161a', tint: 7, rough: .36, metal: .3 }), peau2: vers({ tint: 1, rough: .3, metal: .2 }), feu: vers({ c: '#5a0508', tint: 8, rough: .3 }) };
    const profil = (c, e, cam) => { const h = [], b = []; for (let k = 0; k <= 12; k++) { const t = k / 12, m = -cam * c * 4 * t * (1 - t), q = e * 2.6 * (.95 * Math.sqrt(t) - .78 * t - .17 * t * t) + .0012; h.push([c * (.5 - t), m + q]); b.unshift([c * (.5 - t), m - q * .55]); } return [...h, ...b]; };
    const lame = (P, demi, x, y, inc) => anneaux(suite(13, i => { const z = mix(-demi, demi, i / 12), u = abs(z) / demi, k = 1 - .1 * u ** 4; return P.map(([a, b]) => [x - .03 * u * u + (a * cos(inc) - b * sin(inc)) * k, y + .02 * (1 - u * u) + a * sin(inc) + b * cos(inc), z]); }), { bouts: 1 });
    A.carbone.add(lame(profil(.3, .03, .1), .83, -2.02, 1.2, .1)); A.carbone.add(lame(profil(.11, .016, .14), .83, -2.185, 1.262, .55));
    for (const m of [1, -1]) {
      A.peau2.add(plaque(arrondir([[-2.27, 1.12], [-1.89, 1.12], [-1.845, 1.16], [-1.87, 1.225], [-2.08, 1.25], [-2.2, 1.315], [-2.275, 1.325]], .025), .012, .003).translate(0, 0, m * .838));
      const trou = Cars.poly(arrondir([[-1.9, .885], [-2.075, .885], [-2.13, 1.02], [-2.1, 1.2], [-1.98, 1.2], [-2.0, 1.04]], .02, 3)); // pied ajouré
      for (const [x, y, r] of [[-2.0, .935, .022], [-2.035, 1.0, .018], [-2.055, 1.06, .015], [-2.05, 1.11, .012]]) { const h = new THREE.Path(); h.absarc(x, y, r, 0, 2 * PI, true); trou.holes.push(h); }
      A.prop.add(new THREE.ExtrudeGeometry(trou, { depth: .008, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, m * .43 - .004), { c: '#aeb4bb', rough: .3, metal: 1 });
      A.prop.add(boite(.2, .008, .05, -1.985, .894, m * .43), noir); for (const x of [-1.91, -2.06]) for (const d of [-.014, .014]) A.prop.add(boule(.007, .006, .007, x, .9, m * .43 + d, 6, 3), acier);
      for (const [x, y] of [[-1.93, 1.17], [-2.1, 1.18], [-2.2, 1.26]]) A.prop.add(cyl(.009, .008, 10).rotateX(PI / 2).translate(x, y, m * .847), acier);
    }
    A.feu.add(boite(.008, .012, .36, -2.178, 1.222, 0)); // troisième feu stop
    return T.fin();
  }
  // Petite lèvre toujours présente
  function* levre(A) {
    // petite lèvre au bord du coffre
    A.carbone.add(anneaux(suite(21, i => { const z = mix(-.6, .6, i / 20), x = boutCoffre(z) + .035, y = dessus(x + .06, abs(z)); return [[x + .09, y + .001, z], [x + .01, y + .022, z], [x - .035, y + .038, z], [x - .04, y + .034, z], [x - .004, y - .012, z]]; }), { bouts: 1 }));
  }
  /* ---------- habitacle ---------- */
  const VOLANT = [.225, .8, PILOTE], INCLINE = -.32;
  // Cadran à aiguille, tourné vers le pilote (-x), incliné de `inc`
  function cadran(tas, c, r, code, inc, teinte, val) {
    const pose = g => g.rotateY(-PI / 2).rotateZ(-inc).translate(...c), n = 13;
    tas.add(pose(cyl(r * 1.06, .03, 24).rotateX(PI / 2).translate(0, 0, -.017)), { c: '#101216', rough: .5 });
    tas.add(pose(new THREE.CircleGeometry(r, 30)), { c: '#07080c', rough: .5, code, val }); // aiguille et chiffres : garage.js
    tas.add(pose(tore(r * 1.03, r * .07, 24, 5)), { c: '#aab0b8', rough: .2, metal: 1 });
    for (let k = 0; k < n; k++) { const a = mix(225, -45, k / (n - 1)) * PI / 180, g = k % 2 ? .1 : .18; tas.add(pose(new THREE.PlaneGeometry(r * g, r * .045).translate(r * (.88 - g / 2), 0, .001).rotateZ(a)), { c: k > 9 ? '#ff2030' : '#e8fbff', em: 1.1 }); }
    tas.add(pose(new THREE.RingGeometry(r * .9, r * .94, 30, 1, -PI / 4, PI * 1.5).translate(0, 0, .001)), { c: teinte, em: .9 });
  }
  function* habitacle(A) {
    const T = A.prop, moquette = { c: '#131418', rough: .95 }, tole = { c: '#26292f', rough: .7, metal: .3 }, dur = { c: '#191b20', rough: .7 }, cage = { c: '#e9ecef', rough: .35, metal: .2 }, cyan = '#19d3ff', rose = '#ff2d95';
    // plancher, tunnel, tablier, cloison, plage arrière
    T.add(boite(1.85, .02, 1.5, .02, .2, 0), moquette); T.add(anneaux([[-.95], [.88]].map(([x]) => arrondir([[-.13, .2], [-.1, .36], [.1, .36], [.13, .2]], .03).map(q => [x, q[1], q[0]])), { ferme: false, vers: [0, 1, 0] }), tole);
    if (souffle()) yield; T.add(boite(.02, .68, 1.5, .9, .53, 0), moquette); T.add(boite(.02, .62, 1.46, -.98, .5, 0), tole);
    T.add(anneaux([[-.97, .8], [-1.3, .82], [-1.74, .845]].map(([x, y]) => [[x, y, -.7 + (-.97 - x) * .16], [x, y, .7 - (-.97 - x) * .16]]), { ferme: false, vers: [0, 1, 0] }), moquette);
    // contre-portes et garnitures
    if (souffle()) yield; for (const m of [1, -1]) {
      if (souffle()) yield; T.add(boite(1.4, .62, .02, .22, .54, m * .735), dur); T.add(boite(.55, .62, .02, -.72, .54, m * .725), tole);
      T.add(boite(1.36, .02, .07, .22, .858, m * .715), { c: '#1d2026', rough: .55 });
      T.add(Cars.round(1.05, .22, .02, .2, .66, m * .722, .008), { c: '#24272e', rough: .85 }); T.add(Cars.round(.42, .045, .05, .12, .6, m * .7, .012), dur);
      if (souffle()) yield; T.add(sangle([[-.12, .72, m * .705], [-.03, .7, m * .675], [.06, .72, m * .705]], .013, .002, [0, 1, 0]), { c: rose, rough: .8 });
      T.add(boule(.03, .006, .03, .4, .8, m * .705, 8, 4), alu);
    }
    // planche de bord : profil tendu d'une porte à l'autre
    const profil = arrondir([[.36, .81], [.5, .872], [.86, .872], [.88, .5], [.5, .53], [.44, .68], [.375, .745]], .03, 4), planche = suite(11, i => { const z = mix(-.715, .715, i / 10), u = abs(z) / .715; return profil.map(([x, y]) => [x + .02 * u * u, y - .02 * u ** 3 - (y > .8 ? .012 * pas(.3, 0, abs(z)) : 0), z]); });
    if (souffle()) yield; T.add(anneaux(planche, { bouts: 1 }), { c: '#16181c', rough: .88 });
    for (const [a, b] of [[-.7, -.2], [.14, .7]]) T.add(tube(suite(6, i => { const z = mix(a, b, i / 5); return [.368 + .02 * (z / .7) ** 2, .782, z]; }), .005, 6, 10), { c: cyan, em: .35, rough: .4 });
    // casquette et combiné du pilote
    if (souffle()) yield; const arche = (x, a, b) => suite(13, k => { const t = mix(-.04, 1.04, k / 12) * PI; return [x, .8 + b * Math.max(0, sin(t)) ** .8, PILOTE + a * cos(t)]; }), BX = .35, BY = .84;
    T.add(anneaux([arche(.3, .2, .118), arche(.295, .206, .126), arche(.31, .211, .13), arche(.45, .2, .11), arche(.62, .16, .06), arche(.7, .14, .03)], { ferme: false, vers: [0, 1, 0] }), { c: '#1a1c21', rough: .9 });
    if (souffle()) yield; T.add(anneaux([arche(.3, .2, .118), arche(.4, .196, .112)], { ferme: false, vers: [0, -1, 0] }), { c: '#0b0c0f', rough: .9 });
    T.add(boite(.01, .16, .4, 0, 0, 0).rotateZ(-.28).translate(BX + .012, BY, PILOTE), { c: '#0d0e12', rough: .6 });
    cadran(T, [BX, BY, PILOTE], .06, 10, .28, cyan); cadran(T, [BX, BY - .004, PILOTE - .115], .047, 11, .28, rose); cadran(T, [BX, BY - .006, PILOTE + .112], .04, 12, .28, rose, .52);
    if (souffle()) yield; for (let k = 0; k < 9; k++) T.add(boule(.0055, .0055, .0055, .3, .9135 - .0016 * abs(k - 4) ** 1.5, PILOTE + (k - 4) * .02, 6, 4), { c: '#000000', code: 13, val: k / 8 });
    // buses de désembuage et couture du dessus de planche
    for (const m of [1, -1]) for (let k = 0; k < 14; k++) T.add(boite(.03, .004, .006, .8, .873, m * (.1 + k * .03)), { c: '#050607', rough: 1 });
    if (souffle()) yield; T.add(tube(suite(6, i => { const z = mix(-.66, .66, i / 5); return [.62, .8715 - .019 * (abs(z) / .715) ** 3 - .012 * pas(.3, 0, abs(z)), z]; }), .002, 4, 14), { c: rose, rough: .7 });
    // trois manomètres au milieu
    for (let k = 0; k < 3; k++) cadran(T, [.49, .905, -.115 + k * .088], .034, 12, .1, k === 1 ? cyan : '#ffb52e', .35 + k * .12);
    if (souffle()) yield; T.add(Cars.round(.09, .03, .3, .515, .868, -.027, .01), dur);
    // écran central : dessiné à plat (u, v, relief) puis incliné vers le pilote
    const ecran = (g, o) => T.add(g.rotateY(-PI / 2).rotateZ(-.3).translate(.34, .765, -.03), o), pave = (u, v, l, h, z) => new THREE.PlaneGeometry(l, h).translate(u, v, z);
    if (souffle()) yield; ecran(Cars.round(.31, .135, .03, 0, 0, -.008, .008), { c: '#0b0c10', rough: .35 }); ecran(pave(0, 0, .285, .11, .0082), { c: '#000000', code: 15, rough: .2 });
    // interrupteurs à capuchon, boutons, aérateurs
    for (let k = 0; k < 6; k++) { if (souffle()) yield; const z = .1 - k * .052; T.add(boite(.014, .03, .036, .452, .665, z), tole); T.add(barre([.445, .665, z], [.42, .678, z], .0035, 6), alu); T.add(boule(.004, .004, .004, .444, .69, z, 5, 3), { c: k % 2 ? '#22ff7a' : '#ff2030', em: 1.4 }); }
    for (const z of [-.6, .62]) { if (souffle()) yield; T.add(tore(.034, .006, 22, 7).rotateY(PI / 2).translate(.375, .79, z), alu); for (let k = -1; k < 2; k++) T.add(boite(.01, .003, .06, .374, .79 + k * .014, z), dur); }
    // console : levier de vitesses, frein à main hydraulique vertical, tirettes
    T.add(boite(.62, .06, .2, .1, .385, 0), dur); T.add(anneaux([[.05, .415, .05], [.055, .45, .036], [.06, .48, .02], [.062, .5, .01]].map(([x, y, a]) => section(x, y, 0, a, a, 2).map((p, k) => { const t = (k + .5) / 16 * 2 * PI; return [x + a * cos(t), y, a * sin(t)]; })), {}), { c: '#101114', rough: .95 });
    if (souffle()) yield; T.add(tube([[.06, .46, 0], [.05, .56, .01], [.03, .66, .02]], .009, 8, 8), alu); T.add(boule(.027, .027, .027, .028, .678, .021, 16, 12), { c: '#eef1f4', rough: .15 });
    T.add(boite(.13, .03, .05, .2, .43, .075), alu); T.add(tube([[.22, .43, .075], [.2, .58, .08], [.15, .76, .095]], .011, 10, 10), { c: '#30343b', rough: .4, metal: .8 }); T.add(anneaux([[.18, .655], [.176, .67], [.15, .77], [.145, .785]].map(([x, y], i) => suite(12, k => { const t = k / 12 * 2 * PI, r = i % 3 ? .019 : .014; return [x + r * cos(t), y, .087 + .001 * i + r * sin(t)]; })), { bouts: 1 }), { c: rose, rough: .55 });
    if (souffle()) yield; T.add(cyl(.018, .1, 12).rotateZ(PI / 2).translate(.31, .44, .075), alu); T.add(tube([[.36, .44, .075], [.5, .45, .09], [.6, .4, .1]], .006, 6, 10), { c: cyan, rough: .4 });
    for (let k = 0; k < 3; k++) T.add(cyl(.013, .02, 12).translate(-.08 - k * .05, .425, .045), { c: [rose, cyan, '#ffb52e'][k], rough: .4, metal: .4 });
    // pédalier et repose-pied
    if (souffle()) yield; for (const [z, h] of [[.23, .1], [.35, .1], [.47, .15]]) { T.add(Cars.round(.012, h, .06, .7, .34, z, .004).rotateZ(0), alu); T.add(barre([.71, .36, z], [.82, .5, z], .008, 6), tole); }
    // colonne de direction et commodos
    T.add(barre([.27, .787, PILOTE], [.6, .67, PILOTE], .034, 14), dur); for (const m of [1, -1]) T.add(barre([.33, .77, PILOTE + m * .03], [.29, .8, PILOTE + m * .15], .007, 6), dur);

    // arceau complet
    if (souffle()) yield; const r = .02, arc = [[-.72, .22, .66], [-.72, .8, .665], [-.72, 1.02, .615], [-.72, 1.135, .52], [-.72, 1.165, .4], [-.72, 1.17, 0]];
    T.add(tube([...arc, ...arc.slice(0, -1).reverse().map(p => [p[0], p[1], -p[2]])], r, 8, 40), cage);
    for (const m of [1, -1]) {
      if (souffle()) yield; T.add(tube([[-.72, 1.13, m * .52], [-.3, 1.172, m * .545], [.08, 1.155, m * .55], [.24, 1.1, m * .565], [.5, .99, m * .6], [.76, .855, m * .655], [.79, .6, m * .68], [.79, .22, m * .68]], .018, 8, 32), cage);
      T.add(barre([-.72, 1.1, m * .55], [-1.55, .85, m * .42], .018, 7), cage); T.add(barre([-.7, .74, m * .675], [.78, .36, m * .69], .016, 7), cage); if (souffle()) yield; T.add(barre([-.7, .34, m * .675], [.78, .6, m * .69], .016, 7), cage);
      T.add(boule(.028, .028, .028, .04, .55, m * .682, 10, 8), cage);
      for (const [a, b] of [[[-.69, .85, m * .66], [-.5, .845, m * .675]]]) T.add(barre(a, b, .014, 8), cage);
    }
    T.add(tube([[.215, 1.115, -.56], [.23, 1.148, -.3], [.235, 1.158, 0], [.23, 1.148, .3], [.215, 1.115, .56]], .016, 8, 14), cage);
    if (souffle()) yield; T.add(barre([-.72, .84, -.66], [-.72, .84, .66], .018, 7), cage); T.add(barre([-.72, 1.15, -.44], [-.72, .3, .64], .017, 7), cage); T.add(barre([-1.5, .86, -.42], [-.74, 1.14, .46], .015, 8), cage); T.add(barre([-1.5, .86, .42], [-.74, 1.14, -.46], .015, 8), cage);
    // manchons de mousse près du pilote
    if (souffle()) yield; T.add(barre([-.6, 1.146, .527], [-.1, 1.172, .548], .031, 12), { c: rose, rough: .95 });

    // sièges baquets et harnais
    for (const z0 of [PILOTE, -PILOTE]) {
      if (souffle()) yield; const S = [[.1, .36, .17, .05, .3], [.02, .372, .2, .075, .15], [-.15, .345, .205, .1, -.05], [-.32, .33, .2, .115, -.1], [-.42, .36, .195, .12, -.8], [-.475, .46, .195, .13, -1.33], [-.51, .62, .215, .125, -1.36], [-.545, .78, .235, .1, -1.36], [-.57, .87, .215, .07, -1.38], [-.585, .93, .15, .085, -1.4], [-.6, 1.0, .135, .095, -1.42], [-.612, 1.06, .115, .06, -1.45], [-.615, 1.075, .09, .03, -1.45]];
      if (souffle()) yield; const coupe = (s, P) => { const [x, y, w, b, a] = s, N = [-sin(a), cos(a)]; return P(w, b).map(([u, v]) => [x + N[0] * v, y + N[1] * v, z0 + u]); };
      const coque = (w, b) => [[-w, b], [-w * .93, b * .55], [-w * .8, .012], [-w * .4, 0], [0, -.003], [w * .4, 0], [w * .8, .012], [w * .93, b * .55], [w, b], [w + .014, b * .98], [w + .008, b * .3], [w * .9, -.02], [w * .4, -.032], [-w * .4, -.032], [-w * .9, -.02], [-w - .008, b * .3], [-w - .014, b * .98]];
      if (souffle()) yield; const mousse = (w, b) => [[-w * .9, b * .5], [-w * .8, .03], [-w * .66, .036], [-w * .6, .028], [-w * .2, .032], [0, .034], [w * .2, .032], [w * .6, .028], [w * .66, .036], [w * .8, .03], [w * .9, b * .5], [w * .8, .008], [0, -.002], [-w * .8, .008]];
      const fin = (P, a, b, n) => { const c = [0, 1, 2, 3, 4].map(k => courbe(S.map((s, i) => [i, s[k]]))); return anneaux(suite(n, i => { const t = mix(a, b, i / (n - 1)); return coupe(c.map(f => f(t)), P); }), { bouts: 1 }); };
      if (souffle()) yield; T.add(fin(coque, 0, 12, 18), { c: '#17191d', rough: .35 }); T.add(fin(mousse, .3, 3.4, 9), { c: '#7a1030', rough: .95 }); T.add(fin(mousse, 4.3, 7.9, 8), { c: '#7a1030', rough: .95 }); T.add(fin(mousse, 9, 10.6, 3), { c: '#1f2127', rough: .95 });
      for (const m of [1, -1]) { T.add(boite(.5, .06, .012, -.2, .26, z0 + m * .19), alu); }
      if (souffle()) yield; const rg = { c: '#1f6fff', rough: .8 }, occ = z0 > 0;
      if (!occ) { // harnais posé sur le siège vide
        for (const m of [1, -1]) { if (souffle()) yield; T.add(sangle([[-.72, .84, z0 + m * .06], [-.58, .885, z0 + m * .07], [-.5, .8, z0 + m * .075], [-.44, .55, z0 + m * .05], [-.36, .4, z0 + m * .02]], .024, .002, [0, 0, 1]), rg); T.add(sangle([[-.4, .33, z0 + m * .2], [-.36, .42, z0 + m * .15], [-.33, .4, z0 + m * .03]], .022, .002, [0, 1, 0]), rg); T.add(Cars.round(.03, .04, .055, -.462, .62, z0 + m * .056, .005), alu); }
        if (souffle()) yield; T.add(cyl(.028, .018, 16).rotateZ(1).translate(-.345, .405, z0), alu); T.add(cyl(.02, .02, 16).rotateZ(1).translate(-.34, .41, z0), { c: '#ff2030', rough: .4 });
      }
    }
    // extincteur, réservoir d'azote, batterie, filet
    T.add(cyl(.05, .3, 18).rotateX(PI / 2).translate(.28, .28, -.36), { c: '#e01424', rough: .3 }); T.add(boule(.05, .05, .03, .28, .28, -.51, 14, 8), { c: '#e01424', rough: .3 }); T.add(cyl(.018, .06, 10).rotateX(PI / 2).translate(.28, .28, -.55), alu);
    if (souffle()) yield; for (const z of [.12, -.12]) { if (souffle()) yield; T.add(cyl(.075, .36, 14).rotateZ(PI / 2).translate(-1.24, .91, z), { c: '#2a56e8', rough: .28, metal: .3 }); for (const x of [-1.42, -1.06]) T.add(boule(.035, .075, .075, x, .91, z, 12, 6), { c: '#2a56e8', rough: .28, metal: .3 }); T.add(cyl(.02, .05, 10).rotateZ(PI / 2).translate(-1.47, .91, z), alu); for (const x of [-1.33, -1.15]) T.add(tore(.077, .005, 14, 4).rotateY(PI / 2).translate(x, .91, z), alu); }
    // rétroviseur intérieur large
    if (souffle()) yield; T.add(anneaux([-.19, -.18, -.1, 0, .1, .18, .19].map(z => section(.16 + z * z * .6, 1.115, z, .012, abs(z) > .185 ? .018 : .028, 3, 10).map(p => [p[0] + (p[2] - z), p[1], z + .05])), { bouts: 1 }), dur);
    { const g = new THREE.PlaneGeometry(.35, .044, 8, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, -(a.getX(i) ** 2) * .6); if (souffle()) yield; A.miroir.add(g.rotateY(-PI / 2).translate(.146, 1.115, .05)); T.add(barre([.17, 1.125, .05], [.2, 1.175, .05], .008, 6), dur); }
  }

  /* ---------- pilote (masqué en vue intérieure) ---------- */
  function* pilote(T) {
    const z = PILOTE, tissu = { c: '#20242c', rough: .85 }, rouge = { c: '#ff2d95', rough: .8 }, blanc = { c: '#eef1f4', rough: .8 }, el = (x, y, a, b, n = 20, zz = z) => suite(n, k => { const t = k / n * 2 * PI; return [x + a * cos(t), y, zz + b * sin(t)]; });
    T.add(anneaux([[-.36, .34, .11, .16], [-.375, .42, .12, .165], [-.4, .56, .115, .165], [-.42, .7, .115, .185], [-.435, .79, .1, .19], [-.44, .84, .08, .15], [-.435, .875, .06, .08], [-.42, .91, .05, .055]].map(q => el(...q)), { bouts: 1 }), tissu);
    if (souffle()) yield; for (const m of [1, -1]) {
      if (souffle()) yield; const membre = (P, o) => { const c = new THREE.CatmullRomCurve3(P.map(V)), f = courbe(P.map((p, i) => [i / (P.length - 1), p[3]])); T.add(anneaux(suite(10, i => { const t = i / 9, p = c.getPoint(t).toArray(), d = c.getTangent(t).toArray(), a = unit(croix(d, [0, .3, 1])), b = croix(d, a), r = f(t); return suite(9, k => { const w = k / 9 * 2 * PI; return plus(plus(p, a, r * cos(w)), b, r * sin(w)); }); }), { bouts: 1 }), o); };
      if (souffle()) yield; membre([[-.425, .8, z + m * .17, .06], [-.33, .69, z + m * .235, .052], [-.2, .625, z + m * .25, .047]], tissu); // l'avant-bras et la main restent visibles : voir avantBras() et volant()
      membre([[-.4, .735, z + m * .205, .057], [-.37, .715, z + m * .22, .056]], rouge);
      membre([[-.33, .38, z + m * .09, .085], [-.05, .46, z + m * .1, .075], [.14, .47, z + m * .1, .06], [.4, .37, z + m * .1, .05], [.62, .28, z + m * .1, .042]], tissu);
      if (souffle()) yield; T.add(boule(.09, .035, .042, .67, .28, z + m * .1, 12, 8), blanc);
      T.add(sangle([[-.72, .84, z + m * .05], [-.56, .9, z + m * .07], [-.45, .862, z + m * .08], [-.36, .8, z + m * .08], [-.3, .66, z + m * .06], [-.27, .48, z + m * .02]], .025, .003, [0, 0, 1]), { c: '#1f6fff', rough: .7 });
      T.add(sangle([[-.44, .36, z + m * .19], [-.33, .44, z + m * .165], [-.265, .46, z + m * .03]], .024, .003, [0, 1, 0]), { c: '#1f6fff', rough: .7 }); if (souffle()) yield; T.add(Cars.round(.012, .05, .058, -.318, .71, z + m * .066, .004), alu);
    }
    T.add(cyl(.032, .02, 16).rotateZ(PI / 2 - .2).translate(-.262, .47, z), alu);
    // casque intégral : coque, écran, mentonnière, filets
    const cx = -.36, cy = 1.02, casque = (e, t0, t1, p0, p1, n, m) => { const P = suite(m + 1, j => suite(n + 1, i => { const t = mix(t0, t1, j / m), p = mix(p0, p1, i / n), c = cos(p), menton = .02 * pas(-.1, -.7, sin(t)) * max(0, c); return [cx + (.138 + e) * cos(t) * c + menton * 1.6, cy + (.142 + e) * sin(t) * (sin(t) < 0 ? .92 : 1), z + (.118 + e) * cos(t) * sin(p)]; })); return anneaux(P, { ferme: false }); };
    if (souffle()) yield; const vrai = g => { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) s += (p.getX(i) - cx) * n.getX(i) + (p.getY(i) - cy) * n.getY(i) + (p.getZ(i) - z) * n.getZ(i); return s < 0 ? inverse(g) : g; };
    T.add(vrai(casque(0, -1.05, 1.57, 0, 2 * PI, 26, 14)), { c: '#ffffff', tint: 1, rough: .18 });
    if (souffle()) yield; T.add(vrai(casque(.0025, -.12, .42, -1.25, 1.25, 14, 5)), { c: '#0a0d16', rough: .06, metal: .8 });
    T.add(vrai(casque(.004, .43, .47, -1.35, 1.35, 20, 1)), noir); T.add(vrai(casque(.004, -.17, -.12, -1.35, 1.35, 20, 1)), noir);
    for (const d of [-.16, .16]) T.add(vrai(casque(.0015, .6, 1.5, PI + d - .06, PI + d + .06, 3, 10)), noir); for (const d of [-.14, .14]) T.add(vrai(casque(.0015, .5, 1.5, d - .05, d + .05, 3, 10)), noir);
    if (souffle()) yield; for (let k = 0; k < 3; k++) T.add(boite(.012, .008, .04, cx + .148, cy - .06 - k * .014, z), noir); for (const m of [1, -1]) T.add(cyl(.018, .008, 14).rotateX(PI / 2).translate(cx + .03, cy + .02, z + m * .119), alu);
    T.add(anneaux([el(-.43, .9, .07, .09), el(-.42, .93, .09, .1), el(-.4, .93, .06, .07)], {}), noir);
  }

  // Avant-bras : visibles aussi depuis le siège
  function* avantBras(T) {
    const z = PILOTE, manche = { c: '#20242c', rough: .85 }, filet = { tint: 3, rough: .7 };
    for (const m of [1, -1]) {
      if (souffle()) yield; const membre = (P, o) => { const c = new THREE.CatmullRomCurve3(P.map(V)), f = courbe(P.map((p, i) => [i / (P.length - 1), p[3]])); T.add(anneaux(suite(10, i => { const t = i / 9, p = c.getPoint(t).toArray(), d = c.getTangent(t).toArray(), a = unit(croix(d, [0, .3, 1])), b = croix(d, a), r = f(t); return suite(9, k => { const w = k / 9 * 2 * PI; return plus(plus(p, a, r * cos(w)), b, r * sin(w)); }); }), { bouts: 1 }), o); };
      if (souffle()) yield; membre([[-.21, .625, z + m * .25, .047], [-.13, .632, z + m * .246, .045], [.03, .71, z + m * .208, .038], [.15, .785, z + m * .178, .031]], manche);
      membre([[.1, .753, z + m * .19, .036], [.13, .772, z + m * .183, .0355]], filet);
    }
  }

  /* ---------- volant ---------- */
  function* volant() {
    const T = new Tas('prop'), R = .168; // plan (y, z), face vers -x
    const face = (r, a, d = 0) => [d, r * sin(a), r * cos(a)];
    T.add(new THREE.TorusGeometry(R, .0145, 9, 48).rotateY(PI / 2), { c: '#15161a', rough: .85 });
    for (const m of [1, -1]) T.add(tube(suite(9, i => face(R, PI / 2 + m * (PI / 2 + mix(-.45, .45, i / 8)), 0)), .0168, 9, 10), { c: '#1c1e24', rough: .95 });
    if (souffle()) yield; T.add(tube(suite(5, i => face(R, PI / 2 + mix(-.09, .09, i / 4))), .0158, 9, 5), { c: '#ff2d95', rough: .7 });
    for (const a of [0, PI, -PI / 2]) {
      if (souffle()) yield; const b = [cos(a), sin(a)], S = [[.04, .03, .026], [.07, .021, .024], [.12, .017, .012], [.16, .02, .002]].map(([r, l, d]) => [[-.0025, -l], [-.0025, l], [.0025, l], [.0025, -l]].map(([e, u]) => [d + e, r * b[1] + u * b[0], r * b[0] - u * b[1]]));
      T.add(anneaux(S, { bouts: 1 }), { c: '#b9bfc6', rough: .3, metal: 1 }); for (const r of [.085, .105, .125]) T.add(cyl(.0065, .008, 12).rotateZ(PI / 2).translate(.017 - (r - .085) * .2, r * b[1], r * b[0]), { c: '#090a0c', rough: .8 });
    }
    if (souffle()) yield; T.add(cyl(.05, .014, 28).rotateZ(PI / 2).translate(.022, 0, 0), { c: '#2a2d33', rough: .35, metal: .7 }); T.add(cyl(.032, .02, 24).rotateZ(PI / 2).translate(.012, 0, 0), { c: '#101115', rough: .4 }); T.add(tore(.032, .003, 24, 6).rotateY(PI / 2).translate(.002, 0, 0), { c: '#19d3ff', rough: .3, metal: .6 });
    if (souffle()) yield; T.add(lettres('GL', .02, .0018, .002, (u, v, h) => [.002 - h, v, u]), { c: '#ffffff', em: .3 });
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * PI + .5; T.add(cyl(.004, .006, 8).rotateZ(PI / 2).translate(.014, .042 * sin(a), .042 * cos(a)), alu); }
    for (const [y, z, c] of [[.03, .062, '#ff2030'], [.03, -.062, '#22ff7a'], [-.03, .062, '#ffb52e'], [-.03, -.062, '#19d3ff']]) { if (souffle()) yield; T.add(cyl(.011, .012, 14).rotateZ(PI / 2).translate(.014, y, z), noir); T.add(cyl(.0085, .015, 14).rotateZ(PI / 2).translate(.012, y, z), { c, em: .5, rough: .4 }); }
    T.add(cyl(.024, .05, 16).rotateZ(PI / 2).translate(.05, 0, 0), { c: '#c23ad8', rough: .3, metal: .8 });
    for (const m of [1, -1]) { // mains gantées, à neuf heures et quart
      if (souffle()) yield; T.add(boule(.024, .046, .03, -.026, .004, m * (R + .012), 14, 10), { c: '#15171b', rough: .75 }); T.add(boule(.016, .03, .022, -.043, .008, m * (R + .013), 10, 8), { tint: 3, rough: .6 });
      for (let k = 0; k < 4; k++) { if (souffle()) yield; const y = .036 - k * .021; T.add(tube([[-.016, y, m * (R + .034)], [.016, y, m * (R + .026)], [.024, y, m * (R + .002)], [.012, y, m * (R - .019)], [-.004, y, m * (R - .02)]], .0098, 8, 12), { c: k % 2 ? '#1b1e23' : '#15171b', rough: .8 }); }
      T.add(tube([[-.03, .034, m * (R + .012)], [-.026, .058, m * (R - .004)], [-.014, .068, m * (R - .022)]], .0112, 8, 10), { c: '#15171b', rough: .8 }); if (souffle()) yield; T.add(barre([-.03, -.02, m * (R + .016)], [-.075, -.05, m * (R + .014)], .029, 12), { c: '#15171b', rough: .8 });
    }
    return T.fin();
  }

  /* ---------- roues ---------- */
  function* roue() {
    const T = new Tas('prop'), w = LARGE, r = RAYON, R = .243, caout = { c: '#17181b', rough: .88, tint: 6 }, tour = (P, n) => { const g = new THREE.LatheGeometry(P.map(q => new THREE.Vector2(...q)), n); return g.rotateX(PI / 2); };
    // pneu : flanc galbé, épaule, bande de roulement à rainures
    if (souffle()) yield; const rain = [[r - .001, .1]]; for (const z of [.072, .025, -.025, -.072]) rain.push([r, z + .008], [r - .009, z + .005], [r - .009, z - .005], [r, z - .008]); rain.push([r - .001, -.1]);
    const flancP = [[R - .012, .112], [R + .012, .131], [R + .016, .1295], [R + .034, .135], [R + .062, .134], [r - .02, .128], [r - .008, .117]];
    if (souffle()) yield; const P = [...flancP, ...rain, [r - .02, -.128], [R + .05, -.135], [R - .012, -.112]]; T.add(sortant(tour(P, 44), 0), caout);
    for (let k = 0; k < 44; k++) T.add(boite(.0105, .0065, .036, 0, r - .0055, .1115).rotateZ(k / 44 * 2 * PI), caout); // pavés d'épaule
    for (let k = 0; k < 44; k++) for (const z of [.0485, -.0485]) { if (souffle()) yield; T.add(new THREE.PlaneGeometry(.006, .03).rotateX(-PI / 2).rotateY(z > 0 ? .5 : -.5).translate(0, r + .0006, z).rotateZ((k + (z > 0 ? .25 : 0)) / 44 * 2 * PI), { c: '#050506', rough: 1 }); }
    // lettrage en relief sur le flanc extérieur
    if (souffle()) yield; const texte = (t, a0, h, c) => T.add(lettres(t, h, h * .075, .0016, (u, v, e) => { const a = a0 - u / .291, q = .291 + v; return [q * cos(a), q * sin(a), .1352 - abs(v) * .05 + e]; }), c);
    const craie = { c: '#e9edf0', rough: .7 }; texte('GHOSTLINE', PI / 2, .026, craie); texte('GHOSTLINE', -PI / 2, .026, craie); texte('265-35', 0, .015, { c: '#3a3c41', rough: .8 }); texte('DRIFT', PI, .015, { c: '#3a3c41', rough: .8 });
    // jante : grand bord poli, voile creux, dix branches doubles
    if (souffle()) yield; const poli = { c: '#dfe3e8', rough: .14, metal: 1 }, blanc = { c: '#dfe3e8', rough: .24, metal: .72, tint: 2 };
    T.add(sortant(tour([[R - .006, .118], [R + .003, .127], [R + .001, .132], [R - .006, .131], [R - .011, .122], [R - .014, .1], [R - .018, .05], [R - .028, .044], [R - .03, .035]], 46), 1), poli);
    if (souffle()) yield; T.add(sortant(tour([[R - .024, .045], [R - .026, .02], [R - .04, -.02], [R - .03, -.1], [R - .012, -.122]], 30), 1), { c: '#555a61', rough: .4, metal: .8 });
    T.add(tour([[R - .008, .1155], [R - .004, .1165]], 46), { c: '#ffffff', tint: 1, rough: .3 });
    for (let k = 0; k < 10; k++) for (const d of [-.075, .075]) {
      if (souffle()) yield; const S = suite(5, i => { const t = i / 4, q = mix(.05, R - .014, t), z = .012 + .04 * t ** 1.6 + .006 * sin(t * PI), l = mix(.0085, .0072, t) + .004 * pas(.8, 1, t), h = mix(.024, .014, t), a = d * mix(.55, 1.35, t); const X = q * cos(a), Y = q * sin(a); return [[-l, z - h], [l, z - h], [l, z - .003], [l * .55, z], [-l * .55, z], [-l, z - .003]].map(([u, e]) => [X, Y + u, e]); });
      if (souffle()) yield; T.add(anneaux(S).rotateZ(k / 10 * 2 * PI), blanc);
    }
    T.add(sortant(tour([[.001, .016], [.03, .016], [.056, .02], [.066, .014], [.068, -.02], [.06, -.03]], 26), 0), blanc);
    T.add(cyl(.026, .024, 24, .023).rotateX(PI / 2).translate(0, 0, .026), { c: '#16181c', rough: .3, metal: .5 }); T.add(tore(.0225, .0022, 24, 6).translate(0, 0, .038), { c: '#19d3ff', rough: .3, metal: .7 });
    if (souffle()) yield; for (let k = 0; k < 5; k++) { if (souffle()) yield; const a = k / 5 * 2 * PI + .3; T.add(cyl(.0105, .004, 12).rotateX(PI / 2).translate(.046 * cos(a), .046 * sin(a), .0205), acier); T.add(cyl(.0075, .036, 6, .006).rotateX(PI / 2).translate(.046 * cos(a), .046 * sin(a), .036), { c: '#ff2d95', rough: .28, metal: .8 }); }
    T.add(barre([R - .034, 0, .06], [R - .05, 0, .085], .0035, 6), { c: '#19d3ff', rough: .3, metal: .7 }); for (let k = 0; k < 20; k++) T.add(boule(.0032, .0032, .003, (R - .023) * cos((k + .5) / 20 * 2 * PI), (R - .023) * sin((k + .5) / 20 * 2 * PI), .048, 5, 3), acier);
    // disque ventilé et percé
    if (souffle()) yield; const D = new THREE.Shape(); D.absarc(0, 0, .176, 0, 2 * PI, false); const H = new THREE.Path(); H.absarc(0, 0, .095, 0, 2 * PI, true); D.holes.push(H);
    for (let k = 0; k < 24; k++) { if (souffle()) yield; const a = k / 24 * 2 * PI, q = [.115, .137, .158][k % 3], h = new THREE.Path(), n = 6; suite(n, i => { const t = -i / n * 2 * PI, x = q * cos(a) + .0045 * cos(t), y = q * sin(a) + .0045 * sin(t); i ? h.lineTo(x, y) : h.moveTo(x, y); }); D.holes.push(h); }
    const fonte = { c: '#9a9ea4', rough: .3, metal: .9, tint: 4 }; T.add(new THREE.ExtrudeGeometry(D, { depth: .008, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -.032), fonte); T.add(cyl(.176, .008, 30).rotateX(PI / 2).translate(0, 0, -.048), fonte);
    if (souffle()) yield; T.add(cyl(.17, .012, 30).rotateX(PI / 2).translate(0, 0, -.038), { c: '#1a1b1e', rough: .8 }); T.add(cyl(.096, .03, 24, .088).rotateX(PI / 2).translate(0, 0, -.022), { c: '#23262b', rough: .5, metal: .6 }); T.add(cyl(.06, .12, 14).rotateX(PI / 2).translate(0, 0, -.1), { c: '#101114', rough: .7 });
    if (souffle()) yield; return T.fin();
  }
  // Surface de révolution : 0 = face vers l'extérieur du profil, 1 = face visible vers le centre et le devant
  function sortant(g, creux) { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) { const q = hypot(p.getX(i), p.getY(i)) || 1; s += creux ? n.getZ(i) * .3 - (p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i)) / q : (p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i)) / q * p.count * 0 + (p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)); } return s < 0 ? inverse(g) : g; }
  // Étrier fixe et bras de suspension
  function* moyeu() {
    const T = new Tas('prop'), c = { c: '#ff2d95', rough: .3, metal: .2, tint: 3 }, arcE = (r, a) => [r * sin(a), r * cos(a)], S = suite(11, i => { const a = mix(-.5, .5, i / 10), e = .75 + .25 * cos(a * 2.6); return [[.115, -.07], [.2 * (.94 + .06 * e), -.07], [.2, -.056], [.2, -.012], [.193, .002 * e], [.12, .002 * e], [.112, -.01]].map(([r, z]) => [...arcE(r, a), z]); });
    if (souffle()) yield; const g = anneaux(S, { bouts: 1 }).rotateZ(-PI / 2 + .1); T.add(g, c);
    for (const a of [-.27, .27]) T.add(cyl(.021, .006, 16).rotateX(PI / 2).translate(...arcE(.157, a), .004).rotateZ(-PI / 2 + .1), { c: '#c8ccd2', rough: .3, metal: 1 });
    T.add(lettres('GL', .022, .002, .002, (u, v, h) => [.157 + v * .9, -u * .9, .003 + h]).rotateZ(.1), { c: '#ffffff', rough: .5 });
    if (souffle()) yield; T.add(barre([0, -.05, -.1], [0, -.09, -.3], .016, 8), { c: '#2a56e8', rough: .4, metal: .5 }); T.add(barre([0, .05, -.1], [.02, .3, -.2], .014, 8), acier); T.add(new THREE.TorusGeometry(.04, .008, 6, 18).rotateX(PI / 2).translate(.012, .18, -.155), { c: '#ff2d95', rough: .4 }); T.add(tube([[.1, .1, -.07], [.06, .2, -.12], [.03, .28, -.2]], .006, 6, 10), { c: '#c8ccd2', rough: .4, metal: .8 });
    if (souffle()) yield; return T.fin();
  }

  /* ---------- livrée peinte ---------- */
  function* livree() {
    const toile = () => { const c = document.createElement('canvas'); c.width = c.height = 2048; return c; }, A = toile(), B = toile(), a = A.getContext('2d'), b = B.getContext('2d');
    const FIN = { noir: ['#0a0b10', 'rgb(0,70,40)'], blanc: ['#f2f4f6', 'rgb(0,70,20)'], cyan: ['#ffffff', 'rgb(0,72,255)'], rose: ['#ffffff', 'rgb(0,72,255)'], teinte: ['#ffffff', 'rgb(255,72,60)'], ombre: ['#5a5a5e', 'rgb(255,72,60)'], mat: ['#0d0e11', 'rgb(0,130,20)'] };
    if (souffle()) yield; const forme = (vue, pts, m, k = 1) => { for (const [g, s] of [[a, FIN[k][0]], [b, FIN[k][1]]]) { g.fillStyle = s; g.beginPath(); pts.forEach((p, i) => { const q = uvPeau[vue](p[0], p[1], m); i ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); g.fill(); } };
    const texte = (vue, x, y, t, taille, k, m, angle = 0, penche = 0, police = '"Dela Gothic One","Saira Condensed","Arial Black",sans-serif') => { const [u, v] = uvPeau[vue](x, y, m); for (const [g, s] of [[a, FIN[k][0]], [b, FIN[k][1]]]) { g.save(); g.translate(u, v); g.rotate(angle); g.transform(1, 0, penche, 1, 0, 0); g.font = `900 ${taille * PX}px ${police}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = s; g.fillText(t, 0, 0); g.restore(); } };
    function peindre() {
      for (const [g, s] of [[a, FIN.teinte[0]], [b, FIN.teinte[1]]]) { g.fillStyle = s; g.fillRect(0, 0, 2048, 2048); }
      for (const m of [1, -1]) {
        const f = (P, k) => forme('cote', P, m, k), biais = (x, l, y0 = .1, y1 = 1, p = .62) => [[x, y0], [x + l, y0], [x + l + (y1 - y0) * p, y1], [x + (y1 - y0) * p, y1]];
        // arrière sombre, entaillé de griffes, puis filets de couleur
        f([[-2.27, .1], [-1.02, .1], [-.46, 1], [-1.71, 1]], 'noir'); for (const [x, l] of [[-2.35, .045], [-2.42, .025]]) f(biais(x, l), 'noir'); f([[-2.4, .1], [-1.7, .1], [-1.7, .36], [-2.4, .36]], 'noir'); f(biais(-2.3, .012), 'cyan'); for (const [x, l] of [[-.96, .1], [-.8, .055], [-.7, .028]]) f(biais(x, l), 'noir');
        f(biais(-1.09, .035), 'rose'); f(biais(-.665, .012), 'cyan');
        // éclair le long de la porte
        f([[-.52, .33], [1.02, .3], [1.62, .3], [1.7, .335], [.98, .36], [-.47, .4]], 'noir'); f([[-.44, .415], [.98, .372], [1.75, .345], [1.75, .352], [.98, .385], [-.42, .432]], 'cyan');
        f([[1.42, .1], [2.4, .1], [2.4, .38], [1.78, .42]], 'noir'); f(biais(1.5, .022, .1, 1, .55), 'rose');
        texte('cote', .3, .53, 'GHOSTLINE', .13, 'blanc', m, 0, -.25); texte('cote', -1.74, .745, '34', .15, 'blanc', m, 0, -.25); texte('cote', .84, .72, '流', .1, 'noir', m);
        for (const [x, t] of [[.62, 'NEON OIL'], [.3, 'YORU TUNING'], [-.05, 'KAGE TYRE']]) texte('cote', x, .285, t, .038, 'blanc', m, 0, -.2);
        // dessus : bandes de capot décalées, de part et d'autre
        const d = (P, k) => forme('dessus', P, m, k); d([[.9, .06], [2.2, .03], [2.2, .13], [.9, .2]], 'noir'); d([[.9, .215], [2.2, .14], [2.2, .15], [.9, .232]], 'cyan');
        d([[-1.05, .07], [.28, .06], [.28, .2], [-1.05, .22]], 'noir'); d([[-1.05, .235], [.28, .215], [.28, .23], [-1.05, .252]], 'cyan');
        d([[-2.3, .07], [-1.6, .07], [-1.6, .22], [-2.3, .22]], 'noir'); d([[-2.3, .235], [-1.6, .235], [-1.6, .25], [-2.3, .25]], 'cyan');
        // pare-chocs
        const n = (P, k) => forme('nez', P, m, k), q = (P, k) => forme('queue', P, m, k); n([[0, .1], [.52, .1], [.6, .44], [.36, .47], [0, .47]], 'noir'); n([[.62, .43], [1.1, .4], [1.1, .1], [.55, .1]], 'noir'); n([[.62, .438], [1.1, .408], [1.1, .42], [.62, .452]], 'cyan');
        q([[0, .1], [1.2, .1], [1.2, .36], [0, .36]], 'noir'); q([[0, .38], [.3, .38], [.24, .55], [0, .55]], 'noir'); q([[0, .355], [1.2, .335], [1.2, .348], [0, .37]], 'rose');
      }
      texte('dessus', -.36, 0, '34', .62, 'blanc', 1, -PI / 2); texte('queue', 0, .545, 'GHOSTLINE', .036, 'blanc', 1, 0, -.2); 
    }
    if (souffle()) yield; peindre(); const T = c => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; }, map = T(A), orm = T(B); map.encoding = THREE.sRGBEncoding;
    if (document.fonts) document.fonts.load('60px "Dela Gothic One"', 'GHOSTLINE34流夜走').then(f => { if (f.length) { peindre(); map.needsUpdate = orm.needsUpdate = true; } }).catch(() => {});
    // 2e image : rouge = part de la couleur du joueur, bleu à fond = couleur d'accent. Les autres motifs du garage remplacent toute la livrée
    if (souffle()) yield; const m = new THREE.MeshPhysicalMaterial({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.1 });
    Garage.habiller(m, 'livree-tokyo', `vec4 gT=texture2D(roughnessMap,vUv);
      if(gSty.y<.5){float ac=smoothstep(.45,.9,gT.b);diffuseColor.rgb*=mix(vec3(1.),gTeinte,gT.r);diffuseColor.rgb=mix(diffuseColor.rgb,gAcc.rgb,ac);gM=max(gT.r,ac);gA=step(.5,ac);}
      else{diffuseColor.rgb=gDecor(gTeinte);gM=1.;}`, s => { s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif(gM>.5){roughnessFactor=.28;metalnessFactor=.22;}'); });
    if (souffle()) yield; return m;
  }

  /* ---------- assemblage ---------- */
  function* modele() {
    const A = { peau: new Tas('peau') }; for (const k of ['peau2', 'verre', 'phare', 'feu', 'carbone', 'miroir']) A[k] = new Tas('simple'); A.prop = new Tas('prop');
    yield* carrosserie(A); yield* elargisseurs(A); yield* phares(A); yield* recul(A); yield* facades(A); yield* levre(A); yield* habitacle(A); yield* avantBras(A.prop); const P = new Tas('prop'); yield* pilote(P);
    return {
      body: [[A.peau.fin(), (yield* livree()), { tint: 1 }], [A.peau2.fin(), 'paint', { tint: 1 }], [A.prop.fin(), 'prop'], [P.fin(), 'prop', { head: 1 }], [A.carbone.fin(), 'carbon'], [A.miroir.fin(), 'mirror'], [A.phare.fin(), 'front'], [A.feu.fin(), 'rear'], [A.verre.fin(), 'glassy']],
      wheel: [[(yield* roue()), 'prop']], hub: [[(yield* moyeu()), 'prop']], steer: { parts: [[(yield* volant()), 'prop']], at: VOLANT, tilt: INCLINE },
      at: [[ESSIEU, VOIE, 1], [ESSIEU, -VOIE, 1], [-ESSIEU, VOIE, 0], [-ESSIEU, -VOIE, 0]], r: RAYON, l: L2, eye: [-.17, 1.045, PILOTE], ailerons: { sport: aileron() }, ancrage: { x: -1.95, y: .892, z: .43, demi: .83 }, pipes: [[-2.3, .262, .375], [-2.3, .262, -.375]],
    };
  }
  Cars.hd.tokyo = () => Decor.fini(modele()); Cars.hd.tokyo.etapes = modele; // etapes : la même chose, en rendant la main à la page
})();
