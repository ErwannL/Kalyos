/* Modèle détaillé du 4x4 du monde « boue » : tout-terrain de rallye-raid court et haut, design original.
   Cars.hd.boue = () => modèle complet ; Cars.loin.boue = () => même format, très léger, pour les voitures lointaines.
   Matières à habiller par les livrées : 'paint' (couleur du joueur), 'accent' (toit, bandes, coques de rétroviseurs), 'rim' (jantes).

   Même principe que car-canyon.js : la carrosserie est une surface lisse décrite par une fonction (négative dedans, positive dehors),
   chaque panneau est un contour projeté sur cette surface, avec de vrais bords repliés. Avant = +x, haut = +y, droite = +z (volant à gauche).

   En plus des autres modèles :
     suspension : réglages du grand débattement (voir flush dans world.js)
     ponts : essieux rigides, deux par voiture, posés entre leurs deux roues
     liens : pièces tendues entre un point de la caisse et un point d'un pont (combinés, bras, arbres), géométrie de longueur 1 selon y
   Lumière émise des pièces 'prop' (aux.x) : +100 = dehors (prend la boue), +200 = dedans (toujours propre) ; voir garage.js. */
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

  const { tan } = Math;
  // Arête arrondie entre deux volumes réunis (le contraire de doux)
  const uni = (a, b, k) => -doux(-a, -b, k);

  /* ---------- formes de la voiture ---------- */
  const L2 = 2.02, ESSIEU = 1.26, RAYON = .42, VOIE = .835, PILOTE = -.36, ARC = .525;
  let LEGER = false; // vrai pendant la construction du modèle lointain : peu de points, pas de bords ni de trous
  const pont = courbe([[-2.2, 1.14], [-1.9, 1.145], [-1, 1.148], [.4, 1.15], [.75, 1.158], [1.2, 1.142], [1.6, 1.108], [1.85, 1.07], [2.1, 1.01]]);
  const plan = courbe([[-2.2, .745], [-1.9, .775], [-1.3, .795], [-.4, .805], [.5, .803], [1.2, .79], [1.7, .768], [2.1, .735]]);
  const galbe = courbe([[.35, -.07], [.5, -.035], [.62, -.008], [.8, .006], [.95, .004], [1.06, -.01], [1.16, -.034], [1.32, -.075]]);
  const dessus = (x, z) => {
    let y = pont(x) - .026 * (z / .8) ** 2;
    if (x > .6) y += .036 * (1 - pas(.33, .4, z)) * pas(.74, .92, x) * (1 - pas(1.5, 1.78, x)); // bosse du capot
    return y;
  };
  // flancs : bas de porte rentré sous un pli franc
  const largeur = (x, y) => plan(x) + galbe(y) - .02 * pas(.842, .824, y);
  // Ailes élargies, en trapèze, avec un méplat sur le dessus
  function ailes(x, y, z) {
    const t = ESSIEU - abs(x), d = .5; // t > 0 : vers la porte ; de l'autre côté l'aile file jusqu'au bout de la caisse
    return doux(doux((t - d - (1.03 - y) * .5 + 1.15 * (z - .82)) * .7, y - 1.045 + .16 * (z - .76) + .016 * (t / .5) ** 2, .09), z - .936 + .05 * pas(.82, 1.05, y) + .035 * pas(-.35, -.75, t), .08);
  }
  const avant = (z, y) => 1.915 - .035 * pas(.72, 1.08, y) - .06 * (z / .88) ** 4;
  const arriere = (z, y) => -1.93 + .02 * pas(.7, 1.1, y) + .03 * (z / .88) ** 4;
  function corps(x, y, z) {
    z = abs(z); const f = uni(doux(y - dessus(x, z), z - largeur(x, y), .055), ailes(x, y, z), .05);
    return x > 0 ? doux(f, x - avant(z, y), .055) : doux(f, arriere(z, y) - x, .055);
  }
  // Pavillon droit et court : pare-brise relevé, toit presque plat, hayon incliné
  const toit = courbe([[-2.1, 1.63], [-1.7, 1.692], [-1.1, 1.728], [-.4, 1.738], [0, 1.73], [.3, 1.705], [.6, 1.66]]);
  const PENTE = .8; // recul du pare-brise par mètre de hauteur
  function cabine(x, y, z) {
    z = abs(z);
    const h = y - 1.12, cote = doux(y - toit(x) + .05 * z * z, z - .74 + .17 * h + .02 * ((x + .6) / 1.1) ** 4, .075);
    return doux(cote, max((x - .7 + PENTE * h + .1 * z * z) * .78, (-1.86 + .4 * h + .06 * z * z - x) * .92), .05);
  }

  /* ---------- projections : un point du dessin (a, b) devient un rayon qui touche la surface ---------- */
  const CARTES = {
    cote: { rayon: (x, y) => [x, y, .15, 0, 0, 1], vers: p => [p[0], p[1]] },
    dessus: { rayon: (x, z) => [x, .65, z, 0, 1, 0], vers: p => [p[0], p[2]] },
    toit: { rayon: (x, z) => [x, 1.2, z, 0, 1, 0], vers: p => [p[0], p[2]] },
    // flancs : rayons en éventail autour d'un axe longitudinal, pour couvrir d'un seul panneau le côté et l'épaule
    flanc: { rayon: (x, b) => [x, .7, .3, 0, sin(b / .5), cos(b / .5)], vers: p => [p[0], .5 * atan2(p[1] - .7, p[2] - .3)] },
    montant: { rayon: (x, b) => [x, 1.2, .25, 0, sin(b / .45), cos(b / .45)], vers: p => [p[0], .45 * atan2(p[1] - 1.2, p[2] - .25)] },
    // faces presque planes, vues de l'avant ou de l'arrière : (z, hauteur)
    face: { rayon: (z, y) => [1, y, z, 1, 0, 0], vers: p => [p[2], p[1]] },
    dos: { rayon: (z, y) => [-1.1, y, z, -1, 0, 0], vers: p => [p[2], p[1]] },
    pare: { rayon: (z, y) => [-.4, y, z, 1, 0, 0], vers: p => [p[2], p[1]] },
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
    // expo : 1 = pièces exposées à la boue, -1 = intérieur
    constructor(genre, expo = 1) { this.genre = genre; this.expo = expo; this.P = []; this.N = []; this.C = []; this.A = []; this.L = []; this.I = []; }
    // o : couleur et options de matière (em, tint, rough, metal, expo) ; m = -1 pour le miroir ; lim : attribut des cadrans et des pièces mobiles
    poser(P, N, I, o = {}, m = 1, lim = null) {
      const b = this.P.length / 3, c = lire(o.c || '#ffffff');
      for (let i = 0; i < P.length; i++) {
        const p = P[i], n = N[i]; this.P.push(p[0], p[1], p[2] * m); this.N.push(n[0], n[1], n[2] * m);
        if (this.genre === 'prop') { this.C.push(c[0], c[1], c[2]); this.A.push((o.em || 0) + ((o.expo ?? this.expo) > 0 ? 100 : 200), o.tint || 0, o.rough ?? .7, o.metal || 0); if (lim) this.L.push(lim[i * 4], lim[i * 4 + 1], lim[i * 4 + 2], lim[i * 4 + 3]); else if (o.lim) this.L.push(...o.lim); else this.L.push(0, 0, 0, 0); }
      }
      for (let i = 0; i < I.length; i += 3) if (m > 0) this.I.push(b + I[i], b + I[i + 1], b + I[i + 2]); else this.I.push(b + I[i], b + I[i + 2], b + I[i + 1]);
    }
    // Ajoute une géométrie three ; miroir : 1 = la recopie de l'autre côté
    add(g, o = {}, miroir = 0) {
      const p = g.attributes.position, n = g.attributes.normal, l = g.attributes.lim, P = [], N = [];
      for (let i = 0; i < p.count; i++) { P.push([p.getX(i), p.getY(i), p.getZ(i)]); N.push([n.getX(i), n.getY(i), n.getZ(i)]); }
      const I = g.index ? g.index.array : suite(p.count, i => i);
      this.poser(P, N, I, o, 1, l && l.array); if (miroir) this.poser(P, N, I, o, -1, l && l.array);
    }
    // Reprend tous les triangles d'un autre tas du même genre, décalés de d
    joindre(t, d = [0, 0, 0]) { const b = this.P.length / 3; t.P.forEach((v, i) => this.P.push(v + d[i % 3])); for (const k of ['N', 'C', 'A', 'L']) for (const v of t[k]) this[k].push(v); for (const i of t.I) this.I.push(b + i); }
    fin() {
      const g = new THREE.BufferGeometry(), n = this.P.length / 3, set = (k, a, d) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), d));
      set('position', this.P, 3); set('normal', this.N, 3);
      if (this.genre === 'prop') { set('color', this.C, 3); set('aux', this.A, 4); set('lim', this.L, 4); }
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); return g;
    }
  }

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

  // Modèle lointain : retire les points presque alignés tant que l'arête reste plus courte que `d`
  const eclaircir = (P, d) => { let k = 0; return P.filter((p, i) => {
    const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]], lu = hypot(...u), lw = hypot(...w);
    k += lu; if (lu < 1e-5 || lw < 1e-5) return lu >= 1e-5;
    if ((u[0] * w[0] + u[1] * w[1]) / lu / lw > .8 && k + lw < d) return false;
    k = 0; return true;
  }); };

  /* Panneau : contour projeté sur la surface F.
     o : { tas, mat, contour, trous: [[points] ou { pts, tunnel: [dx, dy, dz], c }], maille, jeu, bord, d (décalage), lignes (points forcés), doublure (matière du revers), sans } */
  function* panneau(A, F, carte, o) {
    if (LEGER) o = { ...o, contour: eclaircir(o.contour, .1), trous: [], lignes: [], maille: o.maille2 || .135, fin: o.fin2 || .4, jeu: 0, sansBord: 1, doublure: null };
    const jeu = o.jeu ?? (Cars.net ? 0 : .0022), /* Cars.net : version téléphone, joints dessinés par la matière (car-leger.js) */ maille = o.maille || .05, trous = (o.trous || []).map(t => t.pts ? t : { pts: t });
    const boucles = [preparer(o.contour, false, o.fin || .055, jeu), ...trous.map(t => preparer(t.pts, true, t.fin || o.fin || .03, t.pts.jeu ?? jeu))];
    if (souffle()) yield; const pts = boucles.flat().map(p => [p[0], p[1]]), nb = pts.length, B = boucles[0];
    const x0 = min(...B.map(p => p[0])), x1 = max(...B.map(p => p[0])), y0 = min(...B.map(p => p[1])), y1 = max(...B.map(p => p[1])), marge = maille * .6;
    for (const l of o.lignes || []) for (const p of l) if (interieur(boucles, p[0], p[1]) && loin(boucles, p[0], p[1], .009)) pts.push(p);
    if (souffle()) yield; const forces = [pts.slice(nb)];
    for (let j = 1, y = y0 + maille * .8; y < y1; j++, y += maille * .87) for (let x = x0 + (j % 2 ? .5 : 1) * maille; x < x1; x += maille) if (interieur(boucles, x, y) && loin(boucles, x, y, marge) && loin(forces, x, y, marge)) pts.push([x, y]);
    const S = pts.map(p => { const q = toucher(F, CARTES[carte].rayon(p[0], p[1])); return { p: q, n: normale(F, q) }; }), I = []; let sens = 0;
    if (souffle()) yield; for (const [a, b, c] of delaunay(pts)) {
      if (!interieur(boucles, (pts[a][0] + pts[b][0] + pts[c][0]) / 3, (pts[a][1] + pts[b][1] + pts[c][1]) / 3)) continue;
      if (!sens) sens = pointe(croix(moins(S[b].p, S[a].p), moins(S[c].p, S[a].p)), S[a].n) > 0 ? 1 : -1;
      sens > 0 ? I.push(a, b, c) : I.push(a, c, b);
    }
    const P = S.map(s => o.d ? plus(s.p, s.n, o.d) : s.p), N = S.map(s => s.n), miroirs = o.seul ? [o.seul] : [1, -1];
    if (souffle()) yield; const tas = A[o.tas || 'paint'];
    for (const m of miroirs) tas.poser(P, N, I, o.mat, m);
    if (o.doublure) { const R = []; for (let i = 0; i < I.length; i += 3) R.push(I[i], I[i + 2], I[i + 1]); for (const m of miroirs) A.prop.poser(S.map(s => plus(s.p, s.n, -(o.epais || .02))), N.map(n => [-n[0], -n[1], -n[2]]), R, o.doublure, m); }
    if (souffle()) yield; if (o.sansBord) return S;
    // Bords repliés
    let base = 0;
    boucles.forEach((L, b) => {
      const n = L.length, t = b ? trous[b - 1] : {}, R = suite(n, i => {
        const s = S[base + i], T = unit(moins(S[base + (i + 1) % n].p, S[base + (i + n - 1) % n].p)), w = unit(croix(T, s.n)).map(v => v * sens);
        return { p: P[base + i], n: s.n, w };
      }), e = .0016, c = o.bord ?? .008;
      const quads = [], bande = (TT, f0, f1, n0, n1, mat, decoupe) => {
        const Q = [], M = [], J = [];
        for (let i = 0; i < n; i++) { Q.push(f0(R[i]), f1(R[i])); M.push(n0(R[i]), n1(R[i])); }
        for (let i = 0; i < n; i++) { if (L[i][2]) continue; const a = i * 2, d = (i + 1) % n * 2; sens > 0 ? J.push(a, a + 1, d + 1, a, d + 1, d) : J.push(a, d + 1, a + 1, a, d, d + 1); }
        for (const m of miroirs) TT.poser(Q, M, J, mat, m);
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
  // facettes proportionnées à la taille : les petites pièces restent légères
  const facettes = (r, n) => min(n, r < .006 ? 4 : r < .012 ? 6 : r < .025 ? 8 : r < .06 ? 14 : 24);
  const cyl = (r, h, n = 16, r2 = r, ouvert = false) => new THREE.CylinderGeometry(r2, r, h, facettes(r, n), 1, ouvert);
  const boite = (l, h, w, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  const tore = (R, r, n = 28, m = 8) => new THREE.TorusGeometry(R, r, min(m, r < .007 ? 4 : 6), min(n, R < .06 ? 14 : 26));
  const boule = (a, b, c, x = 0, y = 0, z = 0, n = 14, m = 10) => new THREE.SphereGeometry(1, max(a, b, c) < .015 ? 6 : max(a, b, c) < .05 ? min(n, 9) : min(n, 16), max(a, b, c) < .015 ? 4 : max(a, b, c) < .05 ? min(m, 6) : min(m, 10)).applyMatrix4(new THREE.Matrix4().makeScale(a, b, c)).translate(x, y, z);
  const tube = (pts, r, n = 10, seg = 0, tension = .5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal', tension), seg || (pts.length - 1) * 5, r, facettes(r, n) + (r < .006 ? 0 : -1));
  // Barre droite entre deux points (les plus fines n'ont pas de bouchons)
  const barre = (a, b, r, n = 8) => { const A = V(a), D = V(b).sub(A), h = D.length(); return cyl(r, h, n, r, r < .02).applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(D, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.divideScalar(h)), new THREE.Vector3(1, 1, 1))); };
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
    B: '0006 0646 4640 4000 0343', C: '4606 0600 0040', M: '0006 0623 2346 4640', P: '0006 0646 4643 4303', U: '0600 0040 4046', X: '0046 0640', Y: '0623 4623 2320', W: '0600 0023 2340 4046',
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

  /* ---------- matières courantes ---------- */
  const noir = { c: '#0b0c0e', rough: .4, metal: .1 }, mat = { c: '#141517', rough: .82 }, plast = { c: '#191a1c', rough: .72 }, poudre = { c: '#121315', rough: .5, metal: .35 }, alu = { c: '#c6cbd1', rough: .3, metal: 1 }, acier = { c: '#878d95', rough: .38, metal: 1 }, brut = { c: '#9a9d9f', rough: .5, metal: .9 }, joint = { c: '#08090b', rough: .55 }, zingue = { c: '#b9a26a', rough: .38, metal: .9 };
  // Arêtes vives pour les pièces en tôle pliée
  const plie = (g, a = .8) => Cars.merge([g], a);
  const VIF = '#ff5a14', MINIUM = { c: '#d63a16', rough: .45, metal: .2 };

  /* ---------- carrosserie ---------- */
  const pt = (F, carte, a, b) => toucher(F, CARTES[carte].rayon(a, b));
  // Point d'une arête : rayon oblique depuis l'intérieur
  const arete = (F, p, d) => toucher(F, [...p, ...unit(d)]);
  const angle = y => Math.asin((y - RAYON) / ARC) * 180 / PI; // angle de l'arche à la hauteur y
  const arcRoue = (cx, a0, a1, n = 20) => suite(n + 1, i => { const a = mix(a0, a1, i / n) * PI / 180; return pt(corps, 'cote', cx + ARC * cos(a), RAYON + ARC * sin(a)); });
  // Contour complet à partir de sa moitié z > 0, dessinée du milieu bas au milieu haut
  const entier = P => [...P, ...P.slice().reverse().filter(p => abs(p[0]) > 1e-6).map(p => [-p[0], p[1], p[2]])];
  const entierD = P => [...P, ...P.slice().reverse().filter(p => abs(p[1]) > 1e-6).map(p => [p[0], -p[1], p[2]])];
  const inverse = g => { const h = g.clone(), n = h.attributes.normal, I = Array.from(h.index ? h.index.array : suite(n.count, i => i)); for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; h.setIndex(I); return h; };
  const vers = (carte, P) => P.map(CARTES[carte].vers);
  const retourne = P => P.map(q => [-q[0], q[1]]), retourneD = P => P.map(q => [q[0], -q[1]]);
  const boutCapot = z => 1.835 - .035 * (abs(z) / .64) ** 3, BAS = .545, ACOTE = angle(BAS), AAV = angle(.6);
  const LCAPOT = .635; // demi-largeur du capot
  const mix3 = (a, b, t) => plus(a, moins(b, a), t);

  // contours dessinés de face (z, hauteur)
  const OPTIQUE = [.565, .905], RPHARE = .118;
  const CALANDRE = arrondir(entier([[0, .8], [.4, .8], [.418, .83], [.418, .985], [.395, 1.012], [0, 1.012]]), .014);
  const PRISE = arrondir(entier([[0, .665], [.52, .665], [.55, .69], [.53, .745], [0, .745]]), .012);
  // capot : ouïes d'extraction de part et d'autre de la bosse
  const OUIE = arrondir([[1.02, .435], [1.5, .425], [1.46, .555], [1.06, .565]], .022);
  // flanc
  const VITRE1 = arrondir([[.545, 1.2], [.205, 1.628], [-.44, 1.642], [-.44, 1.2]], .03), VITRE2 = arrondir([[-.56, 1.2], [-.56, 1.642], [-1.47, 1.612], [-1.655, 1.23], [-1.6, 1.2]], .035);
  const PAREBRISE = arrondir(entier([[0, 1.178], [.625, 1.19], [.572, 1.625], [.3, 1.648], [0, 1.652]]), .035), LUNETTE = arrondir(entier([[0, 1.21], [.59, 1.215], [.535, 1.585], [0, 1.6]]), .04);
  const POIGNEE = arrondir([[-.42, .985], [-.2, .985], [-.2, 1.035], [-.42, 1.035]], .012);
  const ECOPE = arrondir([[-.62, .985], [-.8, .99], [-.86, 1.075], [-.62, 1.08]], .018);
  const FEUX = arrondir([[.6, .8], [.715, .8], [.715, 1.055], [.6, 1.055]], .02);

  function* carrosserie(A) {
    // trait dessiné dans une projection, découpé finement : deux panneaux voisins partagent exactement les mêmes points
    const p3 = (F, carte, L, n = 4) => L.flatMap((q, i) => i < L.length - 1 ? suite(n, k => pt(F, carte, mix(q[0], L[i + 1][0], k / n), mix(q[1], L[i + 1][1], k / n))) : [pt(F, carte, q[0], q[1])]);
    if (souffle()) yield; const coinAv = suite(9, i => arete(corps, [1.45, mix(1.0, .6, i / 8), .46], [1, 0, 1])), coinAr = suite(10, i => arete(corps, [-1.5, mix(1.02, .6, i / 9), .46], [-1, 0, 1]));
    // arêtes du dessus, à l'avant et à l'arrière : communes aux ailes et aux faces
    const crete = (s, x0, x1, z) => { const y = pt(corps, 'dessus', s * x1, z)[1]; return arete(corps, [s * x0, .75, z], [s * (x1 + .055 - x0), y - .765, 0]); };
    if (souffle()) yield; const creteAv = suite(6, i => crete(1, 1.45, 1.82, mix(.865, .69, i / 5))), creteAr = suite(6, i => crete(-1, 1.5, 1.85, mix(.865, .69, i / 5)));
    const bordCapot = suite(12, i => [mix(.74, boutCapot(LCAPOT), i / 11), LCAPOT]);
    // points forcés le long des plis et des congés, pour des reflets nets
    if (souffle()) yield; const seuil = a => a[2] > .3, fil = (n, f) => suite(n, f).filter(Boolean);
    const plis = vers('flanc', [.851, .842, .824, .815].flatMap((y, k) => fil(90, i => pt(corps, 'cote', -1.95 + i * .0435 + k % 2 * .02, y))));
    const epaule = vers('flanc', [.7, .725, .745].flatMap((z, k) => fil(70, i => pt(corps, 'dessus', -1.9 + i * .053 + k % 2 * .026, z))));
    // congés des ailes : arête supérieure et raccords avec la caisse
    if (souffle()) yield; const conges = [1, -1].flatMap(s => vers('flanc', [.765, .785, .81, .838, .862, .884, .905].flatMap((z, k) => suite(24, i => pt(corps, 'dessus', s * (ESSIEU - .56 + i * .049 + k % 2 * .024), z)))));
    const rampes = [ESSIEU, -ESSIEU].flatMap(cx => vers('flanc', suite(16, i => .56 + i * .031).flatMap(y => [-.15, -.12, -.09, -.06, -.03, 0, .03].map(d => pt(corps, 'cote', cx - sign(cx) * (.5 + (1.03 - y) * .5 + d), y)))));
    if (souffle()) yield; const lignes = [plis, epaule, conges, rampes];

    // capot : bosse centrale et ouïes
    const bosses = [.31, .335, .36, .385, .41].flatMap(z => suite(26, i => [.78 + i * .04, z]));
    yield* panneau(A, corps, 'dessus', { seul: 1, maille: .055, lignes: [bosses, retourneD(bosses)], contour: entierD([[.748, 0], [.744, .35], ...bordCapot, ...suite(9, i => { const z = LCAPOT * (1 - (i + 1) / 9); return [boutCapot(z), z]; })]), trous: [OUIE, retourneD(OUIE)].map(pts => ({ pts, tunnel: [-.03, -.07, 0] })) });
    // auvent noir au pied du pare-brise
    if (souffle()) yield; yield* panneau(A, corps, 'dessus', { tas: 'prop', mat: plast, contour: entierD([[.56, 0], [.54, .4], [.5, .7], [.735, .69], [.735, .4], [.74, 0]]), sansBord: 1, d: -.01, seul: 1 });
    // aile avant
    yield* panneau(A, corps, 'flanc', { lignes, maille: .042, contour: vers('flanc', [...p3(corps, 'dessus', [[.62, .7], [.74, LCAPOT]]), ...bordCapot.slice(1).map(q => pt(corps, 'dessus', ...q)), ...creteAv.slice().reverse(), ...coinAv, ...arcRoue(ESSIEU, AAV, 180 - ACOTE), ...p3(corps, 'cote', [[.62, BAS], [.62, .85], [.62, 1.05]])]) });
    // porte et creux de la poignée
    if (souffle()) yield; yield* panneau(A, corps, 'flanc', { lignes, maille: .042, contour: vers('flanc', [...p3(corps, 'dessus', [[-.5, .7], [.62, .7]], 8), ...p3(corps, 'cote', [[.62, 1.05], [.62, .85], [.62, BAS], [-.5, BAS], [-.5, .85], [-.5, 1.05]])]), trous: [{ pts: vers('flanc', p3(corps, 'cote', POIGNEE, 1).slice(0, -1)), tunnel: [0, 0, -.03], fin: .014 }] });
    // aile arrière, écope d'air et trappe à carburant
    if (souffle()) yield; const trappe = vers('flanc', p3(corps, 'cote', rond(-1.62, 1.0, .052, 22), 1));
    yield* panneau(A, corps, 'flanc', { lignes, maille: .042, contour: vers('flanc', [...p3(corps, 'cote', [[-.5, 1.05], [-.5, .85], [-.5, BAS]]), ...arcRoue(-ESSIEU, ACOTE, 180 - AAV), ...coinAr.slice().reverse(), ...creteAr, ...p3(corps, 'dessus', [[-1.8, .7], [-1.2, .7], [-.5, .7]], 8)]), trous: [{ pts: trappe, fin: .014 }, { pts: vers('flanc', p3(corps, 'cote', ECOPE, 1).slice(0, -1)), tunnel: [-.09, 0, -.08], fin: .02 }] });
    if (souffle()) yield; if (!LEGER) yield* panneau(A, corps, 'flanc', { contour: trappe, fin: .014 });
    // bas de caisse en plastique
    if (!LEGER) A.prop.add(boite(1.66, .12, .1, 0, .535, .74), plast, 1); yield* panneau(A, corps, 'cote', { tas: 'prop', mat: plast, contour: [[.77, BAS], [.8, .46], [-.8, .46], [-.77, BAS]], bord: .01 });
    // face avant : calandre, phares ronds et prise d'air basse
    if (souffle()) yield; const haut = suite(10, i => { const z = LCAPOT * i / 9; return CARTES.face.vers(pt(corps, 'dessus', boutCapot(z), z)); }).reverse(), prof = [-.1, 0, 0];
    const phare = rond(OPTIQUE[0], OPTIQUE[1], RPHARE, 34);
    yield* panneau(A, corps, 'face', { seul: 1, maille: .05, contour: entier([[0, .6], [.4, .6], ...vers('face', coinAv).reverse(), ...vers('face', creteAv), ...haut]), trous: [{ pts: CALANDRE, tunnel: prof }, { pts: PRISE, tunnel: prof }, ...[phare, retourne(phare)].map(pts => ({ pts, tunnel: [-.1, 0, 0], fin: .025 }))] });
    // hayon
    if (souffle()) yield; const hautH = suite(8, i => { const z = .69 * (1 - i / 7); return CARTES.dos.vers(crete(-1, 1.5, 1.85, z)); }).slice(1);
    yield* panneau(A, corps, 'dos', { seul: 1, maille: .055, contour: entier([[0, .6], [.4, .6], ...vers('dos', coinAr).reverse(), ...vers('dos', creteAr), ...hautH]), trous: [FEUX, retourne(FEUX)].map(pts => ({ pts, tunnel: [.07, 0, 0], c: '#1b0506', rough: .3, fin: .02 })) });

    /* pavillon : montants, toit (couleur d'accent), vitres */
    if (souffle()) yield; const revers = { c: '#26272a', rough: .92, expo: -1 }, H = suite(10, i => mix(1.075, 1.6, i / 9)), xAv = y => .7 - PENTE * (y - 1.12), xAr = y => -1.86 + .4 * (y - 1.12), zCo = y => .712 - .17 * (y - 1.12);
    const montAv = H.map(y => arete(cabine, [xAv(y) - .43, y, zCo(y) - .38], [1, 0, 1])), montAr = H.map(y => arete(cabine, [xAr(y) + .41, y, zCo(y) - .38], [-1, 0, 1]));
    if (souffle()) yield; const coinToit = arete(cabine, [-.05, 1.42, .35], [1, 1, 1]), coinToitAr = arete(cabine, [-1.35, 1.42, .35], [-1, 1, 1]);
    const rive = suite(22, i => { const x = mix(coinToit[0], coinToitAr[0], i / 21); return i === 0 ? coinToit : i === 21 ? coinToitAr : arete(cabine, [x, 1.42, .35], [0, 1, 1]); });
    if (souffle()) yield; const frise = suite(9, i => { const z = coinToit[2] * i / 8; return i === 8 ? coinToit : arete(cabine, [-.05, 1.42, z], [1, 1, 0]); }), friseAr = suite(9, i => { const z = coinToitAr[2] * i / 8; return i === 8 ? coinToitAr : arete(cabine, [-1.35, 1.42, z], [-1, 1, 0]); });
    const bas = p3(cabine, 'cote', [[-1.82, 1.075], [.66, 1.075]], 12).slice(1, -1), fen = P => vers('montant', P.map(q => pt(cabine, 'cote', ...q)));
    if (souffle()) yield; const congeT = vers('montant', [[1, .75], [1, 1.35]].flatMap(d => suite(40, i => arete(cabine, [mix(.15, -1.5, i / 39), 1.42, .35], [0, d[1], d[0]]))));
    const cadre = { doublure: revers, bord: .02, sansFond: 1, epais: .025, fin: .035 };
    yield* panneau(A, cabine, 'montant', { ...cadre, maille: .07, lignes: [congeT], contour: vers('montant', [...montAv, ...rive, ...montAr.slice().reverse(), ...bas]), trous: [VITRE1, VITRE2].map(P => ({ pts: fen(P), fin: .02 })) });
    if (souffle()) yield; const face = (carte, mont, fr, trou) => Decor.fini(panneau(A, cabine, carte, { ...cadre, seul: 1, maille: .07, contour: entier([[0, 1.075], [.4, 1.075], ...vers(carte, mont), ...vers(carte, fr).reverse()]), trous: [{ pts: trou, fin: .022 }] }));
    face('pare', montAv, frise, PAREBRISE); face('dos', montAr, friseAr, LUNETTE);
    // toit et ses quatre nervures
    if (souffle()) yield; const nerv = [.16, .4].flatMap(z => [-.028, -.014, 0, .014, .028].flatMap(d => suite(20, i => [mix(.02, -1.42, i / 19), z + d]))), toitN = (x, y, z) => { const a = abs(z), g = d => Math.exp(-(((a - d) / .018) ** 4)); return cabine(x, y - .008 * (g(.16) + g(.4)) * pas(.1, .02, x) * pas(-1.5, -1.42, x), z); };
    if (souffle()) yield; yield* panneau(A, toitN, 'toit', { tas: 'accent', seul: 1, maille: .08, lignes: LEGER ? [] : [nerv, retourneD(nerv)], doublure: revers, bord: .015, epais: .025, contour: entierD(vers('toit', [...frise, ...rive.slice(1), ...friseAr.slice(0, -1).reverse()])) });
    const verre = { tas: 'verre', d: LEGER ? .004 : -.005, sansBord: 1, maille: .09, jeu: 0 };
    if (souffle()) yield; yield* panneau(A, cabine, 'pare', { ...verre, seul: 1, contour: PAREBRISE }); yield* panneau(A, cabine, 'dos', { ...verre, seul: 1, contour: LUNETTE });
    for (const P of [VITRE1, VITRE2]) { if (souffle()) yield; yield* panneau(A, cabine, 'montant', { ...verre, contour: fen(P) }); }
    // bandes : deux filets sur le capot, large bande en biseau sur les portes
    if (souffle()) yield; const bande = (F, carte, contour, o = {}) => Decor.fini(panneau(A, F, carte, { tas: 'accent', d: .0025, jeu: 0, sansBord: 1, maille: .06, contour, ...o }));
    if (!LEGER && !Cars.net) { bande(corps, 'dessus', [[.76, .06], [.76, .17], [1.79, .17], [1.79, .06]]); bande(corps, 'dessus', [[.76, .19], [.76, .205], [1.78, .205], [1.78, .19]]); }
    if (souffle()) yield; const flanc = P => vers('flanc', P.map(q => pt(corps, 'cote', ...q)));
    bande(corps, 'flanc', flanc([[.6, .875], [-.03, .875], [-.13, .955], [.6, .955]])); if (!LEGER) { bande(corps, 'flanc', flanc([[-.07, .875], [-.13, .875], [-.23, .955], [-.17, .955]])); bande(corps, 'flanc', flanc([[-.17, .875], [-.2, .875], [-.3, .955], [-.27, .955]])); }
    if (souffle()) yield; if (LEGER) return;
    // joints de vitres et gouttière
    const traitC = (carte, L, d = 0) => L.map(q => sur(cabine, carte, q[0], q[1], d));
    for (const P of [VITRE1, VITRE2]) A.prop.add(cordon(traitC('cote', P), .011, .005), joint, 1);
    A.prop.add(cordon(traitC('pare', PAREBRISE), .012, .005), joint); A.prop.add(cordon(traitC('dos', LUNETTE), .012, .005), joint);
    if (souffle()) yield; A.prop.add(tube(rive.map(p => plus(p, [0, .3, 1], .006)), .0065, 6, 40), joint, 1);
    // bande pare-soleil sérigraphiée
    yield* panneau(A, cabine, 'pare', { tas: 'prop', mat: { c: '#08090c', rough: .25 }, doublure: { c: '#0a0b0d', rough: .8, expo: -1 }, epais: .008, d: -.0035, sansBord: 1, jeu: 0, maille: .08, seul: 1, contour: entier([[0, 1.59], [.576, 1.572], [.572, 1.625], [.3, 1.648], [0, 1.652]]) });
    if (souffle()) yield; A.prop.add(lettres('GHOSTLINE', .034, .004, .0015, (u, v, h) => { const p = pt(cabine, 'pare', u, 1.612 + v); return [p[0] + .002 + h, p[1], -p[2]]; }), { c: '#e9e6da', rough: .5 });
  }

  /* ---------- élargisseurs, passages de roue, châssis ---------- */
  function* passages(A) {
    // profil : [rayon, z] du raccord sur l'aile jusqu'à l'intérieur ; z null = posé sur la tôle
    const PR = [[ARC + .075, null, .001], [ARC + .073, null, .012], [ARC + .06, null, .018], [ARC + .03, .968, 0], [ARC + .006, .985, 0], [ARC - .012, .987, 0], [ARC - .018, .98, 0], [ARC - .02, .93, 0], [ARC - .016, .8, 0]];
    if (souffle()) yield; for (const cx of [ESSIEU, -ESSIEU]) {
      if (souffle()) yield; const n = LEGER ? 7 : 30, a0 = cx > 0 ? AAV - 3 : ACOTE - 5, a1 = 180 - (cx > 0 ? ACOTE - 5 : AAV - 3), R = suite(n + 1, i => {
        const a = mix(a0, a1, i / n) * PI / 180;
        return PR.map(([r, z, d]) => { const x = cx + r * cos(a), y = RAYON + r * sin(a); if (z !== null) return [x, y, z]; const s = sur(corps, 'cote', x, min(y, .99), d); return y > .99 ? [x, y, min(s.p[2], .955 - (y - .99) * .3)] : s.p; });
      });
      if (souffle()) yield; if (LEGER) { A.prop.add(anneaux(R.map(q => [q[0], q[4], q[8]]), { ferme: false, vers: [0, .4, 1] }), plast, 1); A.prop.add(new THREE.CircleGeometry(.56, 8, 0, PI).translate(cx, RAYON, .55), { c: '#060708', rough: 1 }, 1); continue; }
      A.prop.add(anneaux(R, { ferme: false, vers: [0, .4, 1] }), plast, 1);
      for (const [q, s] of [[R[0], cx > 0 ? 1 : 1], [R[n], -1]]) A.prop.add(anneaux([q, q.map(p => [p[0] - s * .004, p[1] - .012, p[2] - .012])], { ferme: false, vers: [0, -1, .2] }), plast, 1);
      if (souffle()) yield; for (let i = 1; i < 12; i++) { if (souffle()) yield; const a = mix(a0, a1, i / 12) * PI / 180, r = ARC + .047, x = cx + r * cos(a), y = RAYON + r * sin(a), p = [x, y, .962 - max(0, y - .99) * .1]; A.prop.add(orienter(cyl(.0105, .009, 6), p, [cos(a) * .45, sin(a) * .45, 1]), acier, 1); }
      // passage de roue : tôle peinte en noir mat, avec ses nervures
      const voute = suite(21, i => { const a = mix(9, 171, i / 20) * PI / 180, r = ARC + .012; return [[cx + r * cos(a), RAYON + r * sin(a), .95], [cx + r * cos(a), RAYON + r * sin(a), .36]]; });
      if (souffle()) yield; A.prop.add(anneaux(voute, { ferme: false, vers: [0, -1, 0] }), { c: '#0c0c0d', rough: .95 }, 1); A.prop.add(new THREE.ShapeGeometry(Cars.poly(suite(22, i => { const a = mix(14, 166, i / 21) * PI / 180; return [(ARC + .02) * cos(a), (ARC + .02) * sin(a)]; }))).translate(cx, RAYON, .365), { c: '#080809', rough: 1 }, 1);
      // bavette
      if (souffle()) yield; const xb = cx - (cx > 0 ? .5 : .53); A.prop.add(plaque([[-.004, -.27], [.004, -.27], [.006, .02], [-.006, .02]], .27, .001).translate(xb, .5, .84), { c: '#17181a', rough: .85 }, 1); A.prop.add(boite(.014, .03, .27, xb, .505, .84), acier, 1);
      if (cx < 0) for (const m of [1, -1]) A.prop.add(lettres('4X4', .06, .006, .002, (u, v, h) => [xb - .005 - h, .36 + v, m * .84 + u]), { c: '#e9e6da', rough: .6 });
    }
    if (souffle()) yield; if (LEGER) { A.prop.add(boite(3.6, .1, 1.2, 0, .5, 0), { c: '#0a0b0d', rough: .9 }); return; }
    const T = A.prop, sombre = { c: '#101113', rough: .88 }, chassis = { c: '#1c1d20', rough: .6, metal: .4 };
    // plancher et châssis échelle
    T.add(boite(1.5, .025, 1.5, 0, .53, 0), sombre); T.add(boite(1.2, .025, .72, 1.3, .56, 0), sombre); T.add(boite(1.2, .025, .72, -1.3, .66, 0), sombre);
    if (souffle()) yield; T.add(tube([[1.95, .6, .4], [1.7, .6, .4], [1.3, .64, .39], [.85, .5, .4], [.3, .47, .41], [-.5, .47, .41], [-.85, .5, .4], [-1.25, .66, .39], [-1.65, .6, .4], [-1.92, .6, .4]], .042, 6, 40), chassis, 1);
    for (const [x, y] of [[1.72, .6], [.55, .47], [-.1, .47], [-.62, .47], [-1.7, .6]]) T.add(barre([x, y, -.4], [x, y, .4], .03, 10), chassis);
    // carter, boîte de transfert, réservoir, protections
    if (souffle()) yield; T.add(anneaux([[1.45, .16, .1], [1.0, .17, .12], [.7, .13, .1], [.3, .1, .09], [.02, .09, .08]].map(([x, a, b]) => section(x, .53, 0, a, b, 2.8)), { bouts: 1 }), { c: '#7c8086', rough: .5, metal: .85 }); T.add(Cars.round(.28, .16, .34, -.06, .5, .04, .03), { c: '#7c8086', rough: .5, metal: .85 });
    if (souffle()) yield; T.add(anneaux([[1.98, .62], [1.8, .52], [1.62, .49], [1.5, .5]].map(([x, y]) => [[x, y, -.36], [x, y, .36], [x - .01, y + .012, .36], [x - .01, y + .012, -.36]]), { bouts: 1 }), brut);
    for (let k = -3; k <= 3; k++) { if (souffle()) yield; if (k) T.add(anneaux([[1.94, .597], [1.8, .513], [1.64, .487]].map(([x, y]) => [[x, y, k * .09 - .012], [x, y, k * .09 + .012], [x - .003, y - .003, k * .09]]), { bouts: 1 }), { c: '#3a3c3f', rough: .7, metal: .5 }); }
    if (souffle()) yield; T.add(Cars.round(.6, .014, .6, -.02, .4, 0, .004), brut); T.add(Cars.round(.5, .2, .74, -.72, .5, 0, .04), { c: '#222326', rough: .7 });
    // échappement : ligne, silencieux, sortie relevée à droite derrière la roue
    const inox = { c: '#a79f95', rough: .34, metal: 1 }, L = [[1.1, .5, .22], [.7, .46, .25], [-.2, .46, .28], [-.9, .5, .3], [-1.15, .72, .3], [-1.45, .66, .4], [-1.6, .6, .5]]; T.add(tube(L, .03, 10, 40), inox);
    if (souffle()) yield; T.add(anneaux([[-1.52, .02], [-1.54, .085], [-1.56, .095], [-1.82, .095], [-1.84, .085], [-1.86, .02]].map(([x, r]) => section(x, .62, .3, r * 1.3, r, 2.4, 18)), { bouts: 1 }), inox);
    { const b = [-1.99, .6, .62]; T.add(tube([[-1.8, .6, .4], [-1.88, .6, .55], b], .034, 12, 12), inox); T.add(orienter(cyl(.043, .11, 20, .043, true), b, [-.9, -.1, .4]), { c: '#cfd3d8', rough: .2, metal: 1 }); if (souffle()) yield; T.add(inverse(orienter(cyl(.038, .11, 20, .038, true), b, [-.9, -.1, .4])), { c: '#0d0c0b', rough: 1 }); }
    // tourelles de suspension sur la caisse
    for (const cx of [ESSIEU, -ESSIEU]) { if (souffle()) yield; T.add(Cars.round(.16, .05, .15, cx - sign(cx) * .05, .955, .5, .012), chassis, 1); T.add(barre([cx - sign(cx) * .05, .93, .5], [cx - sign(cx) * .18, .6, .4], .02, 8), chassis, 1); }
  }

  /* ---------- optiques ---------- */
  const revol = (P, n = 24) => new THREE.LatheGeometry(P.map(q => new THREE.Vector2(...q)), n);
  // Projecteur rond tourné vers l'avant : p centre, r rayon ; grille : croisillon de protection
  function projecteur(A, p, r, o = {}) {
    const T = A.prop, dir = o.dir || [1, 0, 0], pose = g => orienter(g, p, dir, [0, 1, 0]), m = o.miroir ? 1 : 0;
    T.add(pose(revol([[.012, -r * .75], [r * .5, -r * .72], [r * .85, -r * .4], [r, -r * .12], [r * 1.03, r * .08], [r * 1.03, r * .18], [r * .97, r * .2], [r * .95, r * .1]], 26)), { c: o.coque || '#17181b', rough: .42, metal: .4 }, m);
    T.add(pose(inverse(revol([[r * .14, -r * .42], [r * .45, -r * .36], [r * .8, -r * .12], [r * .94, r * .1]], 26))), { c: '#dfe3e8', rough: .1, metal: 1 }, m);
    A.phare.add(pose(boule(r * .3, r * .16, r * .3, 0, -r * .3, 0, 14, 8)), {}, m);
    if (o.anneau) A.phare.add(pose(tore(r * .84, r * .05, 30, 6).rotateX(PI / 2).translate(0, r * .06, 0)), {}, m);
    A.verre.add(pose(new THREE.SphereGeometry(r * 1.6, 20, 4, 0, 2 * PI, 0, .64).translate(0, -r * 1.12, 0)), {}, m);
    if (o.grille) { for (const d of [-.42, 0, .42]) { const l = r * 2 * Math.sqrt(1 - d * d); T.add(pose(boite(.004, .006, l, r * d, r * .3, 0)), noir, m); } for (const d of [-.3, .3]) T.add(pose(boite(r * 1.9, .006, .004, 0, r * .31, r * d)), noir, m); }
  }
  function* phares(A) {
    const T = A.prop, recule = d => (x, y, z) => corps(x + d, y, z), avance = d => (x, y, z) => corps(x - d, y, z);
    if (LEGER) {
      for (const [P, d] of [[entier([[0, .8], [.7, .79], [.72, .9], [.68, 1.02], [0, 1.015]]), .012], [PRISE, .012]]) { if (souffle()) yield; yield* panneau(A, corps, 'face', { tas: 'prop', mat: noir, d, maille2: .2, seul: 1, contour: P }); }
      if (souffle()) yield; for (const m of [1, -1]) { if (souffle()) yield; A.phare.add(new THREE.CircleGeometry(.105, 10).rotateY(PI / 2).translate(1.945, OPTIQUE[1], m * OPTIQUE[0]), {}); A.feu.add(boite(.02, .24, .1, -1.93, .93, m * .66), {}); }
      return;
    }
    // masque noir autour de la calandre et des phares
    const phare = rond(OPTIQUE[0], OPTIQUE[1], RPHARE + .002, 34);
    if (souffle()) yield; yield* panneau(A, corps, 'face', { tas: 'prop', mat: { c: '#101114', rough: .38, metal: .2 }, d: .006, jeu: 0, bord: .007, sansFond: 1, seul: 1, contour: arrondir(entier([[0, .776], [.46, .776], [.54, .762], [.7, .775], [.712, .9], [.69, 1.0], [.6, 1.036], [.45, 1.036], [0, 1.036]]), .03), trous: [CALANDRE, phare, retourne(phare)] });
    if (souffle()) yield; for (const d of [.09]) { if (souffle()) yield; yield* panneau(A, recule(d), 'face', { tas: 'prop', mat: { c: '#08090b', rough: .8 }, contour: arrondir([[.42, .77], [.71, .77], [.71, 1.04], [.42, 1.04]], .01), sansBord: 1, jeu: 0 }); }
    const P = pt(corps, 'face', ...OPTIQUE);
    projecteur(A, [P[0] - .025, P[1], P[2]], RPHARE * .86, { miroir: 1, anneau: 1, dir: [1, 0, .03] });
    if (souffle()) yield; T.add(orienter(tore(RPHARE * .97, .01, 34, 6).rotateX(PI / 2), [P[0] - .002, P[1], P[2]], [1, 0, .03]), { c: '#2b2d31', rough: .3, metal: .7 }, 1);
    // barre lumineuse en travers du phare, comme un sourcil
    A.phare.add(boite(.006, .012, RPHARE * 1.5, P[0] - .012, P[1] + .012, P[2]), {}, 1); T.add(boite(.01, .026, RPHARE * 1.62, P[0] - .018, P[1] + .012, P[2]), noir, 1);
    // clignotants sur l'aile et feux de position
    if (souffle()) yield; { const s = sur(corps, 'cote', 1.83, .965); T.add(orienter(Cars.round(.1, .014, .035, 0, 0, 0, .005), plus(s.p, s.n, .004), s.n, [1, 0, 0]), { c: '#ff8412', em: .45, rough: .25 }, 1); T.add(orienter(Cars.round(.115, .008, .05, 0, 0, 0, .003), s.p, s.n, [1, 0, 0]), noir, 1); }
    // calandre : fond, nid d'abeille, nom en relief
    if (souffle()) yield; yield* panneau(A, recule(.085), 'face', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: entier([[0, .78], [.44, .78], [.44, 1.03], [0, 1.03]]), jeu: 0, sansBord: 1, seul: 1 }); yield* panneau(A, recule(.085), 'face', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: entier([[0, .65], [.57, .65], [.57, .76], [0, .76]]), jeu: 0, sansBord: 1, seul: 1 });
    if (souffle()) yield; const dansCal = (z, y) => interieur([CALANDRE], z, y), e = .036; for (let j = 0; j < 8; j++) for (let i = -13; i <= 13; i++) { if (souffle()) yield; const z = (i + (j % 2) * .5) * e, y = .812 + j * e * .866; if (abs(z) > .43 || (y > .868 && y < .95 && abs(z) < .3)) continue; if (!dansCal(z, y)) continue; const p = pt(corps, 'face', z, y); T.add(inverse(new THREE.CylinderGeometry(e * .52, e * .56, .03, 6, 1, true).rotateY(PI / 6).rotateZ(-PI / 2).translate(p[0] - .03, y, z)), { c: '#2c2e32', rough: .4, metal: .6 }); }
    if (souffle()) yield; { const p = pt(corps, 'face', 0, .908); T.add(Cars.round(.022, .078, .62, p[0] - .026, .909, 0, .008), { c: '#141518', rough: .4, metal: .4 }); T.add(lettres('GHOSTLINE', .046, .0052, .008, (u, v, h) => [p[0] - .015 + h, .909 + v, -u]), { c: '#dfe3e8', rough: .2, metal: 1 }); }
    for (let k = 0; k < 4; k++) T.add(boite(.02, .006, 1.06, 1.87, .68 + k * .018, 0), { c: '#1b1c1f', rough: .5, metal: .3 });
    // feux arrière : trois pavés lumineux dans leur bac
    if (souffle()) yield; { const z0 = .6575; yield* panneau(A, (x, y, z) => corps(x - .045, y, z), 'dos', { tas: 'prop', mat: { c: '#2a0305', em: .12, rough: .4 }, contour: FEUX, sansBord: 1, jeu: -.004, maille: .1 });
      for (const [y, h] of [[.985, .075], [.89, .075]]) { if (souffle()) yield; const q = pt(corps, 'dos', z0, y); A.feu.add(anneaux([.034, .026].map((w, i) => suite(20, k => { const t = (k + .5) / 20 * 2 * PI, c = cos(t), s = sin(t); return [q[0] + .02 - i * .012, y + h * .48 * sign(s) * abs(s) ** .4, z0 + (w + .008) * sign(c) * abs(c) ** .4]; })), { bouts: 1 }), {}, 1); T.add(orienter(tore(.034, .004, 20, 5).rotateX(PI / 2).applyMatrix4(new THREE.Matrix4().makeScale(1.12, 1, 1.15)), [q[0] + .012, y, z0], [-1, 0, 0], [0, 1, 0]), { c: '#9aa0a7', rough: .2, metal: 1 }, 1); }
      if (souffle()) yield; const q = pt(corps, 'dos', z0, .825); T.add(Cars.round(.02, .035, .08, q[0] + .02, .825, z0, .006), { c: '#aeb2b8', rough: .2, tint: 5 }, 1);
      T.add(cordon(FEUX.map(p => sur(corps, 'dos', p[0], p[1], .001)), .006, .005), noir, 1); }
  }

  /* ---------- équipement extérieur ---------- */
  // Câble toronné : âme et deux torons
  const cable = (T, L, r, o) => { const c = new THREE.CatmullRomCurve3(L.map(V)), n = L.length * 5; T.add(tube(L, r, 6, n), o); for (const d of [0, PI]) T.add(tube(suite(n + 1, i => { const p = c.getPoint(i / n), a = i * 1.7 + d; return [p.x + r * .7 * cos(a), p.y + r * .7 * sin(a), p.z + r * .7 * cos(a + 1)]; }), r * .5, 4, n), { ...o, c: '#a9adb2' }); };
  function manille(T, p, dir) { if (Cars.net) return; // trop petit pour un téléphone
    // anneau de remorquage : p, plan vertical dans la direction dir (1 avant, -1 arrière)
    T.add(new THREE.TorusGeometry(.032, .0105, 7, 18, PI * 1.35).rotateZ(-PI * .675).rotateY(dir > 0 ? 0 : PI).translate(p[0] + dir * .045, p[1], p[2]), MINIUM); T.add(barre([p[0] + dir * .018, p[1], p[2] - .034], [p[0] + dir * .018, p[1], p[2] + .034], .01, 8), zingue);
    T.add(plaque([[-.05, -.035], [.03, -.03], [.03, .03], [-.05, .035]], .018, .002).translate(p[0] - dir * .01, p[1], p[2]), poudre);
  }
  function* parechocs(A) {
    const T = A.prop, tb = { c: '#121315', rough: .42, metal: .45 };
    // section du pare-chocs avant : tôle pliée, remontée vers les bouts pour l'angle d'attaque
    const sec = z => { const u = abs(z), b = pas(.3, .84, u), x = 2.03 - .012 * u - .15 * b * b, y0 = .5 + .115 * b, y1 = .735 + .01 * b; return [[x - .2, y1 - .005, z], [x - .045, y1, z], [x, y1 - .035, z], [x + .004, mix(y0, y1, .45), z], [x - .035, y0 + .01, z], [x - .19, y0, z]]; };
    if (souffle()) yield; if (LEGER) { T.add(anneaux([-.86, -.5, 0, .5, .86].map(sec), { bouts: 1 }), poudre); T.add(tube([[1.99, .73, -.3], [2.03, 1.1, -.27], [2.03, 1.1, .27], [1.99, .73, .3]], .025, 4, 5), tb); T.add(boite(.16, .16, 1.6, -1.98, .56, 0), poudre); return; }
    for (const m of [1, -1]) T.add(plie(anneaux(suite(12, i => sec(m * mix(.235, .87, i / 11))), { bouts: 1 })), poudre);
    // berceau central du treuil
    if (souffle()) yield; T.add(anneaux([-.24, .24].map(z => [[1.8, .5, z], [2.03, .5, z], [2.03, .545, z], [1.8, .545, z]]), { bouts: 1 }), poudre); T.add(boite(.012, .19, .48, 1.845, .63, 0), poudre);
    const xt = 1.93, yt = .635; // treuil : tambour, moteur, réducteur, tirants
    T.add(cyl(.05, .19, 22).rotateX(PI / 2).translate(xt, yt, 0), { c: '#3a3d41', rough: .5, metal: .6 }); for (let k = 0; k < 13; k++) T.add(tore(.0535, .0068, 24, 6).translate(xt, yt, -.084 + k * .014), { c: k % 2 ? '#a4a8ad' : '#8d9298', rough: .35, metal: .9 });
    if (souffle()) yield; for (const m of [1, -1]) { if (souffle()) yield; T.add(cyl(.074, .012, 26).rotateX(PI / 2).translate(xt, yt, m * .098), alu); T.add(anneaux([[.105, .068], [.115, .072], [.2, .07], [.215, .058], [.222, .03]].map(([z, r]) => suite(20, k => [xt + r * cos(k / 20 * 2 * PI), yt + r * sin(k / 20 * 2 * PI), m * z])), { bouts: 1 }), { c: '#1d1f22', rough: .4, metal: .5 }); for (let k = 0; k < 6; k++) T.add(cyl(.006, .008, 6).rotateX(PI / 2).translate(xt + .05 * cos(k * PI / 3), yt + .05 * sin(k * PI / 3), m * .221), acier); if (souffle()) yield; for (let k = 0; k < 4; k++) T.add(tore(.0705, .0035, 22, 4).translate(xt, yt, m * (.128 + k * .016)), noir); }
    for (const [x, y] of [[.045, .07], [-.06, .06]]) T.add(barre([xt + x, yt + y, -.2], [xt + x, yt + y, .2], .008, 8), acier);
    T.add(Cars.round(.09, .06, .2, xt - .01, yt + .105, 0, .012), { c: '#1d1f22', rough: .4, metal: .4 }); T.add(lettres('4500', .022, .0026, .002, (u, v, h) => [xt + .035 + h, yt + .105 + v, -u]), { c: VIF, em: .15 }); cable(T, [[xt - .02, yt + .1, .1], [xt - .02, yt + .09, .15], [xt + .01, yt + .06, .17]], .006, { c: '#c4180f', rough: .5 });
    // écubier, crochet ouvert et câble ramené sur le pare-buffle
    if (souffle()) yield; T.add(Cars.round(.022, .085, .3, 2.04, .59, 0, .008), alu); T.add(Cars.round(.03, .03, .2, 2.046, .59, 0, .008), { c: '#050505', rough: .9 }); for (const m of [1, -1]) T.add(orienter(cyl(.009, .01, 6), [2.053, .59, m * .125], [1, 0, 0]), acier);
    cable(T, [[1.98, .625, .02], [2.04, .592, .02], [2.075, .6, .06], [2.085, .655, .13], [2.07, .705, .19]], .0062, acier);
    if (souffle()) yield; { const h = [2.062, .735, .22]; T.add(new THREE.TorusGeometry(.03, .0095, 8, 18, PI * 1.45).rotateZ(-PI * .95).rotateY(-.7).translate(...h), MINIUM); T.add(cyl(.013, .05, 10).rotateX(.9).translate(h[0] + .003, h[1] - .028, h[2] - .025), MINIUM); T.add(sangle([[h[0], h[1] - .03, h[2]], [h[0] + .02, h[1] - .075, h[2] + .01], [h[0] + .01, h[1] - .12, h[2] + .012]], .013, .0018, [0, .1, 1]), { c: '#d01a10', rough: .85 }); }
    // pare-buffle : cadre central incliné, protections de phares, renforts
    if (souffle()) yield; const tuyau = (L, r = .024, m = 1, n = 11) => T.add(tube(L, r, n, (L.length - 1) * 7), tb, m);
    T.add(tube([[1.955, .72, -.33], [2.035, .8, -.33], [2.055, 1.02, -.315], [2.045, 1.1, -.27], [2.043, 1.118, -.17], [2.045, 1.12, 0], [2.043, 1.118, .17], [2.045, 1.1, .27], [2.055, 1.02, .315], [2.035, .8, .33], [1.955, .72, .33]], .027, 13, 64), tb);
    if (souffle()) yield; tuyau([[2.05, .97, .322], [2.035, 1.035, .45], [2.0, 1.055, .62], [1.955, 1.04, .75], [1.93, .98, .805], [1.915, .86, .815], [1.9, .74, .8]], .021);
    T.add(barre([2.049, .955, -.32], [2.049, .955, .32], .018, 11), tb); tuyau([[2.04, .82, .33], [2.02, .815, .5], [1.97, .8, .68], [1.915, .8, .812]], .016);
    if (souffle()) yield; for (const z of [.33]) T.add(Cars.round(.11, .012, .1, 1.965, .737, z, .003), poudre, 1);
    for (const z of [-.15, .15]) { if (souffle()) yield; T.add(plaque([[-.02, 0], [.02, 0], [.012, .05], [-.012, .05]], .02, .002).translate(2.05, .968, z), poudre); projecteur(A, [2.052, 1.035, z], .062, { coque: '#0f1012', grille: 1 }); }
    for (const z of [-.5, .5]) manille(T, [2.02, .6, z], 1);
    for (const [z, y] of [[.33, .68], [.62, .69], [.45, .56], [.7, .62]]) { const s = sec(z)[2]; if (souffle()) yield; T.add(orienter(cyl(.01, .008, 6), [s[0] + .003, y, z], [1, .1, .1]), acier, 1); }
    // plaque d'immatriculation, décalée pour laisser passer le câble
    plaqueImmat(A, [2.037, .655, -.42], 1, .26, .08);

    // pare-chocs arrière, marchepied antidérapant, attelage
    const secA = z => { const u = abs(z), b = pas(.45, .86, u), x = -2.035 + .13 * b * b, y0 = .5 + .09 * b; return [[x + .2, .665, z], [x + .02, .665, z], [x, .645, z], [x, y0 + .03, z], [x + .03, y0, z], [x + .2, y0, z]]; };
    if (souffle()) yield; T.add(plie(anneaux(suite(23, i => secA(mix(-.86, .86, i / 22))), { bouts: 1 })), poudre);
    for (let i = -5; i <= 5; i++) for (let j = 0; j < 3; j++) T.add(boite(.012, .004, .05, -1.985 + j * .035, .667, i * .115 + (j % 2) * .05).rotateY(0), { c: '#4a4c50', rough: .6, metal: .6 });
    T.add(Cars.round(.16, .07, .07, -2.06, .53, 0, .006), poudre); T.add(Cars.round(.14, .018, .06, -2.16, .5, 0, .005), acier); T.add(cyl(.016, .05, 12).translate(-2.2, .53, 0), alu); T.add(boule(.027, .027, .027, -2.2, .57, 0, 14, 10), alu); T.add(barre([-2.08, .53, -.05], [-2.08, .53, .05], .008, 8), zingue);
    if (souffle()) yield; T.add(cyl(.028, .02, 14).rotateZ(PI / 2).translate(-2.045, .6, .17), plast); for (const z of [-.42, .42]) manille(T, [-2.03, .575, z], -1);
    plaqueImmat(A, [-2.041, .605, -.28], -1, .28, .09); T.add(boite(.02, .01, .06, -2.045, .656, -.28), { c: '#fff6e0', em: 1.4 });
  }
  const plaqueImmat = (A, p, sens, larg, haut) => { // sens : 1 = vers l'avant, -1 = vers l'arrière
    A.prop.add(Cars.ext(Cars.poly(arrondir([[-larg / 2, -haut / 2], [larg / 2, -haut / 2], [larg / 2, haut / 2], [-larg / 2, haut / 2]], .01)), .008, .002).rotateY(sens * PI / 2).translate(...p), { c: '#eceade', rough: .45 });
    A.prop.add(lettres('GL 4X4', haut * .52, .0045, .003, (u, v, h) => [p[0] + sens * (.004 + h), p[1] + v, p[2] - sens * u]), { c: '#15181c', rough: .5 });
    for (const q of [-1, 1]) A.prop.add(orienter(cyl(.005, .004, 8), [p[0] + sens * .005, p[1] + haut * .36, p[2] + q * larg * .45], [sens, 0, 0]), alu);
  };
  // Jerrican : p centre, debout, face large selon z
  function jerrican(T, p, c = '#5a6137', k = 1) {
    const l = .33 * k, h = .42 * k, w = .15 * k, o = { c, rough: .5, metal: .15 }, P = arrondir([[-l / 2, -h / 2], [l / 2, -h / 2], [l / 2, h * .36], [l * .3, h / 2], [-l / 2, h / 2]], .03 * k, 4), t = g => g.translate(...p);
    T.add(t(plaque(P, w, .016)), o); T.add(t(plaque(P.map(q => [q[0] * 1.012, q[1] * 1.012]), .012, .003)), o);
    for (const m of [1, -1]) for (const s of [1, -1]) T.add(t(barre([-l * .34, -s * h * .33, m * w * .5], [l * .34, s * h * .3, m * w * .5], .011 * k, 6)), o);
    for (const z of [-.045, 0, .045]) T.add(t(tube([[-l * .36, h * .48, z * k], [-l * .32, h * .6, z * k], [l * .02, h * .6, z * k], [l * .06, h * .48, z * k]], .01 * k, 7, 14)), o);
    T.add(t(cyl(.032 * k, .05 * k, 14).rotateZ(-.7).translate(l * .4, h * .47, 0)), noir); T.add(t(boite(.06 * k, .012, .04, l * .4, h * .55, 0).rotateZ(0)), acier);
  }
  // Pelle repliable : le long de x, p milieu
  function pelle(T, p) {
    const bois = { c: '#b98a4e', rough: .7 }, fer = { c: '#24262a', rough: .45, metal: .7 };
    T.add(barre([p[0] - .42, p[1], p[2]], [p[0] + .22, p[1], p[2]], .0155, 10), bois); T.add(barre([p[0] + .17, p[1], p[2]], [p[0] + .34, p[1], p[2]], .02, 10), fer);
    T.add(tube([[p[0] - .42, p[1], p[2]], [p[0] - .46, p[1] + .045, p[2]], [p[0] - .54, p[1] + .05, p[2]], [p[0] - .56, p[1], p[2]], [p[0] - .54, p[1] - .05, p[2]], [p[0] - .46, p[1] - .045, p[2]], [p[0] - .42, p[1], p[2]]], .0095, 7, 26), noir);
    T.add(anneaux(suite(9, i => { const t = i / 8, x = p[0] + .3 + t * .27, w = .095 * Math.sqrt(1 - pas(.45, 1, t) * .96) * mix(.85, 1, pas(0, .2, t)); return suite(9, k => { const u = k / 4 - 1; return [x, p[1] + u * w, p[2] + .02 * (1 - u * u) - .012]; }).concat(suite(9, k => { const u = 1 - k / 4; return [x, p[1] + u * w, p[2] + .02 * (1 - u * u) - .008]; })); }), { bouts: 1 }), fer);
  }
  function* equipement(A) {
    const T = A.prop, tb = { c: '#121315', rough: .42, metal: .45 };
    // marchepieds tubulaires et leurs platines ajourées
    if (LEGER) {
      for (const m of [1, -1]) { T.add(barre([.68, .44, m * .9], [-.66, .44, m * .9], .035, 5), tb); A.accent.add(boite(.09, .15, .13, .5, 1.27, m * .96), {}); }
      T.add(tube([[1.05, 1.05, .8], [.8, 1.2, .84], [.62, 1.3, .8], [.2, 1.76, .71], [.18, 1.86, .7]], .04, 5, 8), plast); if (souffle()) yield; return;
    }
    T.add(tube([[.76, .5, .72], [.75, .45, .86], [.68, .435, .905], [.4, .432, .91], [-.4, .432, .91], [-.64, .435, .905], [-.71, .45, .86], [-.72, .5, .72]], .03, 12, 44), tb, 1);
    T.add(tube([[.62, .44, .8], [.3, .438, .8], [-.6, .44, .8]], .018, 9, 12), tb, 1); for (const x of [.5, .16, -.18, -.52]) { T.add(barre([x, .455, .46], [x, .436, .9], .019, 9), tb, 1); }
    if (souffle()) yield; for (const [x0, x1] of [[.44, .02], [-.1, -.5]]) { if (souffle()) yield; T.add(boite(x0 - x1, .008, .085, (x0 + x1) / 2, .457, .853), brut, 1); for (let k = 0; k < 6; k++) for (const z of [.835, .87]) { if (souffle()) yield; T.add(cyl(.013, .003, 9, .0105, true).translate(mix(x0, x1, (k + .5 + (z > .85 ? .25 : -.1)) / 6), .463, z), alu, 1); T.add(new THREE.CircleGeometry(.0105, 8).rotateX(-PI / 2).translate(mix(x0, x1, (k + .5 + (z > .85 ? .25 : -.1)) / 6), .4622, z), { c: '#0a0a0b', rough: 1 }, 1); } }

    // schnorkel à droite : prise sur l'aile, conduit le long du montant, tête orientée vers l'avant
    if (souffle()) yield; const sn = [[1.12, .985, .8, .075, .045], [1.0, 1.06, .815, .075, .045], [.84, 1.13, .825, .06, .042], [.7, 1.2, .815, .046, .042], [.5, 1.36, .79, .042, .042], [.3, 1.52, .764, .042, .042], [.14, 1.66, .742, .043, .043], [.08, 1.75, .735, .046, .046], [.07, 1.84, .735, .048, .048]];
    { const c = new THREE.CatmullRomCurve3(sn.map(q => V(q)), false, 'centripetal'), ra = courbe(sn.map((q, i) => [i / (sn.length - 1), q[3]])), rb = courbe(sn.map((q, i) => [i / (sn.length - 1), q[4]])), n = 34;
      if (souffle()) yield; T.add(anneaux(suite(n + 1, i => { const t = i / n, p = c.getPoint(t).toArray(), d = c.getTangent(t).toArray(), w = [0, 0, 1], h = unit(croix(w, d)); return suite(16, k => { const a = (k + .5) / 16 * 2 * PI, C = cos(a), S = sin(a); return plus(plus(p, h, ra(t) * sign(S) * abs(S) ** .7), w, rb(t) * sign(C) * abs(C) ** .7); }); }), { bouts: 1 }), plast);
      if (souffle()) yield; const tx = .07, ty = 1.89, tz = .735; T.add(anneaux([[-.075, .03, .035], [-.06, .055, .05], [-.01, .07, .06], [.05, .078, .064], [.085, .08, .066]].map(([x, b, a]) => section(tx + x, ty + b * .15, tz, a, b, 3.4, 20)), { bouts: 0 }), plast); T.add(anneaux([section(tx - .075, ty + .004, tz, .035, .03, 3.4, 20), section(tx - .079, ty + .004, tz, .01, .01, 3.4, 20)], { bouts: 1 }), plast);
      if (souffle()) yield; T.add(boite(.004, .15, .125, tx + .06, ty + .012, tz), { c: '#050506', rough: 1 }); for (let k = 0; k < 6; k++) T.add(boite(.014, .005, .125, tx + .078, ty - .045 + k * .023, tz), plast); for (let k = -2; k <= 2; k++) T.add(boite(.01, .14, .004, tx + .072, ty + .012, tz + k * .022), plast);
      T.add(tore(.047, .006, 20, 6).rotateX(PI / 2).translate(tx + .003, 1.8, tz), acier);
      if (souffle()) yield; for (const [x, y, z] of [[.42, 1.42, .775], [.2, 1.6, .748]]) { T.add(boite(.05, .02, .07, x - .02, y, z - .03), acier); T.add(orienter(cyl(.008, .01, 6), [x - .01, y, z + .045], [0, 0, 1]), acier); }
      for (const [x, y] of [[1.08, .98], [.98, .995], [.9, 1.05]]) T.add(orienter(cyl(.008, .008, 6), [x, y + .02, .858], [0, .2, 1]), acier); }

    // rétroviseurs sur bras tubulaires
    if (souffle()) yield; { const x = .5, y = 1.275, z = .965, S = [[-.05, .066, .088], [-.04, .078, .1], [-.01, .082, .104], [.03, .074, .094], [.055, .05, .068], [.066, .02, .03]].map(([d, a, b]) => section(x + d, y, z, a, b, 3.8, 20)); A.accent.add(anneaux(S, { bouts: 1 }), {}, 1);
      T.add(anneaux([section(x - .046, y, z, .072, .094, 3.8, 20), section(x - .055, y, z, .074, .096, 3.8, 20), section(x - .056, y, z, .066, .088, 3.8, 20), section(x - .047, y, z, .064, .086, 3.8, 20)]), noir, 1);
      if (souffle()) yield; const G = section(x - .05, y, z, .066, .088, 3.8, 20).reverse(); A.miroir.add(anneaux([G, G.map(() => [x - .048, y, z])], { ferme: true, vers: [-1, 0, 0] }), {}, 1);
      T.add(tube([[.52, 1.12, .765], [.53, 1.17, .82], [.52, 1.2, .885], [.51, 1.22, .92]], .012, 8, 14), tb, 1); T.add(tube([[.44, 1.12, .765], [.46, 1.17, .82], [.49, 1.2, .885], [.5, 1.22, .92]], .01, 8, 14), tb, 1); if (souffle()) yield; T.add(boite(.13, .02, .03, .48, 1.118, .765), noir, 1); }

    // poignées, charnières apparentes, trappe à carburant
    { const a = pt(corps, 'cote', -.31, 1.01); T.add(boite(.23, .06, .004, -.31, 1.01, a[2] - .032), { c: '#08090b', rough: .8 }, 1); T.add(Cars.round(.2, .026, .016, -.31, 1.012, a[2] + .008, .006), noir, 1); T.add(cyl(.009, .006, 12).rotateX(PI / 2).translate(-.225, .965, a[2] + .012), alu, 1); }
    if (souffle()) yield; for (const y of [.72, 1.0]) { if (souffle()) yield; const p = pt(corps, 'cote', .62, y); T.add(barre([.622, y - .035, p[2] + .012], [.622, y + .035, p[2] + .012], .0105, 9), noir, 1); T.add(Cars.round(.09, .045, .01, .585, y, p[2] + .004, .003), noir, 1); T.add(Cars.round(.06, .045, .01, .655, y, pt(corps, 'cote', .67, y)[2] + .004, .003), noir, 1); for (const x of [.555, .61]) T.add(orienter(cyl(.006, .005, 6), [x, y, p[2] + .01], [0, 0, 1]), acier, 1); }
    if (souffle()) yield; { const s = sur(corps, 'cote', -1.62, 1.0); T.add(orienter(tore(.047, .005, 24, 5).rotateX(PI / 2), s.p, s.n), noir, 1); T.add(orienter(cyl(.024, .014, 18, .02), plus(s.p, s.n, .005), s.n), alu, 1); for (let k = 0; k < 6; k++) { if (souffle()) yield; const a = k / 6 * 2 * PI, q = sur(corps, 'cote', -1.62 + .036 * cos(a), 1.0 + .036 * sin(a)); T.add(orienter(boule(.005, .003, .005, 0, 0, 0, 8, 4), q.p, q.n), acier, 1); } }
    for (let k = 0; k < 4; k++) { if (souffle()) yield; const y = 1.005 + k * .019, p = pt(corps, 'cote', -.72, y); T.add(sangle([[-.62, y, p[2] - .014], [-.72, y, p[2] - .012], [-.84, y + .004, p[2] - .012]], .009, .002, [.5, 0, .8]), plast, 1); }
    // capot : lamelles des ouïes, attaches, ancrages
    for (let k = 0; k < 6; k++) { if (souffle()) yield; T.add(plaque([[-.03, -.014], [.022, .004], [.024, .01], [-.031, -.007]], .118, .001).translate(1.08 + k * .066, dessus(1.08 + k * .066, .5) - .006, .495), plast, 1); } T.add(boite(.5, .01, .2, 1.26, 1.03, .5), { c: '#08090b', rough: 1 }, 1);
    if (souffle()) yield; for (const [x, z] of [[1.7, .5], [.86, .56]]) { if (souffle()) yield; const s = sur(corps, 'dessus', x, z); T.add(orienter(cyl(.024, .004, 20), plus(s.p, s.n, .001), s.n), noir, 1); T.add(orienter(cyl(.0065, .03, 10), plus(s.p, s.n, .013), s.n), alu, 1); T.add(barre(plus(plus(s.p, s.n, .02), [1, 0, 0], -.024), plus(plus(s.p, s.n, .02), [1, 0, 0], .024), .0028, 6), { c: VIF, rough: .3, metal: .5 }, 1); if (souffle()) yield; T.add(tube([plus(plus(s.p, s.n, .02), [1, 0, 0], -.024), plus(plus(s.p, s.n, .012), [-.03, 0, .03]), plus(s.p, [-.02, .004, .07])], .0018, 4, 8), acier, 1); }

    // essuie-glaces : pièces mobiles (code -8, voir garage.js)
    for (const [z0, sens] of [[-.5, 1], [.1, 1]]) {
      if (souffle()) yield; const s0 = sur(cabine, 'pare', z0, 1.175, .02), lim = [s0.p[0], s0.p[1], s0.p[2], -8], N = s0.n, u = unit(croix(N, [0, 0, 1])), haut = u[1] > 0 ? u : u.map(v => -v), pz = (a, b, d) => plus(plus(plus(s0.p, [0, 0, 1], a), haut, b), N, d);
      const o = { ...noir, lim }; T.add(orienter(cyl(.016, .035, 12), plus(s0.p, N, -.005), N), noir); if (souffle()) yield; T.add(tube([pz(0, 0, .016), pz(.12, .012, .02), pz(.36, .02, .008)], .0068, 6, 12), o); T.add(orienter(cyl(.013, .014, 12), pz(0, 0, .016), N), o);
      T.add(tube(suite(7, i => pz(mix(.12, .52, i / 6), .024, .004 - .006 * sin(i / 6 * PI))), .0048, 5, 12), { ...joint, lim }); T.add(tube(suite(5, i => pz(mix(.18, .47, i / 4), .024, .008 + .008 * sin(i / 4 * PI))), .0042, 5, 10), o);
    }
    // gicleurs, antenne fouet, balise orange
    if (souffle()) yield; for (const z of [-.25, .25]) T.add(boule(.012, .007, .016, .77, dessus(.77, abs(z)) + .004, z, 8, 5), noir);
    { const p = pt(corps, 'dessus', .8, -.68); T.add(cyl(.016, .02, 12).translate(p[0], p[1] + .008, p[2]), noir); T.add(tube([[p[0], p[1], p[2]], [p[0] - .03, p[1] + .3, p[2] - .005], [p[0] - .14, p[1] + .75, p[2] - .02]], .0026, 5, 12), noir); if (souffle()) yield; T.add(cyl(.006, .06, 8).translate(p[0], p[1] + .045, p[2]), acier); }
    // hayon : charnières, poignée, nom, essuie-glace, porte-jerrican et échelle
    { const x = y => pt(corps, 'dos', 0, y)[0]; T.add(Cars.round(.02, .05, .2, x(.99) - .006, .99, .12, .006), noir); T.add(Cars.round(.012, .025, .14, x(.99) - .018, .985, .12, .004), alu);
      if (souffle()) yield; T.add(lettres('GHOSTLINE', .05, .006, .007, (u, v, h) => { const p = pt(corps, 'dos', u + .1, 1.075 + v); return [p[0] - h, p[1], p[2]]; }), { c: '#dfe3e8', rough: .2, metal: 1 });
      // support de jerrican sanglé, à droite du hayon
      for (const y of [.71, 1.0]) T.add(boite(.03, .025, .42, x(y) - .02, y, .3), poudre); T.add(boite(.18, .014, .4, x(.71) - .1, .7, .3), poudre); if (souffle()) yield; T.add(boite(.012, .07, .4, x(.71) - .19, .73, .3), poudre); for (const m of [1, -1]) T.add(boite(.18, .07, .012, x(.71) - .1, .73, .3 + m * .2), poudre);
      { const J = new Tas('prop'); jerrican(J, [0, 0, 0], '#c22a16', .92); const g = J.fin(); g.rotateY(PI / 2); const c = J; for (let i = 0; i < c.P.length; i += 3) { const [a, b] = [c.P[i], c.P[i + 2]]; if (souffle()) yield; c.P[i] = b; c.P[i + 2] = -a; const [e, f] = [c.N[i], c.N[i + 2]]; c.N[i] = f; c.N[i + 2] = -e; } T.joindre(c, [x(.9) - .1, .905, .3]); }
      T.add(sangle([[x(.93) - .005, .93, .1], [x(.93) - .1, .93, .125], [x(.93) - .182, .93, .15], [x(.93) - .186, .93, .3], [x(.93) - .182, .93, .45], [x(.93) - .1, .93, .475], [x(.93) - .005, .93, .5]], .016, .002, [0, 1, 0]), { c: '#1a1a1c', rough: .85 }); if (souffle()) yield; T.add(Cars.round(.012, .044, .05, x(.93) - .19, .93, .3, .004), alu);
      // échelle à gauche, du pare-chocs au toit
      const xl = y => y < 1.12 ? x(min(y, 1.05)) - .05 : -1.91 + .4 * (y - 1.12) - .02; for (const z of [-.24, -.5]) { if (souffle()) yield; T.add(tube([[-1.93, .69, z], [xl(.72), .72, z], [xl(1.0), 1.0, z], [xl(1.15), 1.15, z], [xl(1.6), 1.6, z], [xl(1.6) + .05, 1.72, z], [xl(1.6) + .14, 1.735, z]], .013, 9, 34), tb); } if (souffle()) yield; for (const y of [.82, 1.02, 1.22, 1.42, 1.6]) { T.add(barre([xl(y), y, -.24], [xl(y), y, -.5], .012, 9), tb); T.add(boite(.03, .004, .2, xl(y), y + .012, -.37), { c: '#3a3c40', rough: .7, metal: .4 }); }
    }
  }

  /* ---------- habitacle : aménagement de rallye-raid ---------- */
  const VOLANT = [.075, 1.155, PILOTE], INCLINE = -.34, RV = .175, SOL = .33; // SOL : hauteur du plancher par rapport à une voiture basse
  // Cadran vivant (codes de garage.js) : disque ou rectangle porteur de l'attribut lim, posé face au pilote et incliné de inc
  function vivant(T, c, w, h, code, inc, val = 0, disque = true) {
    const g = disque ? new THREE.CircleGeometry(w, 30) : new THREE.PlaneGeometry(w * 2, h * 2), p = g.attributes.position, L = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) L.set([p.getX(i) / w, p.getY(i) / (disque ? w : h), val, code], i * 4);
    g.setAttribute('lim', new THREE.BufferAttribute(L, 4)); const pose = q => q.rotateY(-PI / 2).rotateZ(-inc).translate(...c); T.add(pose(g), { c: '#050505' }); return pose;
  }
  function cadran(T, c, r, code, inc, val = 0) {
    const pose = vivant(T, c, r, r, code, inc, val);
    T.add(pose(cyl(r * 1.1, .03, 20, r * 1.1, true).rotateX(PI / 2).translate(0, 0, -.012)), { c: '#101114', rough: .5 }); T.add(pose(tore(r * 1.05, r * .09, r > .04 ? 28 : 18, 5).translate(0, 0, .003)), { c: '#25272b', rough: .4, metal: .5 });
  }
  function* habitacle(A) {
    const T = A.dedans, sol = { c: '#1c1d1f', rough: .9 }, tole = { c: '#8f9092', rough: .55, metal: .6 }, dur = { c: '#161719', rough: .8 }, cage = { c: '#c9ccd0', rough: .35, metal: .35 }, mousse = { c: '#131315', rough: .95 }, carb = { c: '#1b1d20', rough: .42, metal: .25 }, cuir = { c: '#1d1e21', rough: .9 }, pique = { c: '#e8590c', rough: .8 }, P = PILOTE;
    if (souffle()) yield; if (LEGER) { T.add(boite(1.9, .02, 1.3, -.3, .7, 0), sol); T.add(boite(.4, .2, 1.4, .42, 1.06, 0), dur); for (const m of [1, -1]) T.add(boite(.16, .66, .44, -.6, 1.05, m * .36).rotateZ(-.03), cuir); return; }
    // plancher en tôle larmée, tunnel, tablier, cloison, coffre
    T.add(boite(1.45, .02, 1.46, -.05, .55, 0), sol); for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) for (const m of [1, -1]) T.add(boite(.035, .003, .008, .55 - i * .13, .562, m * (.24 + j * .11)).rotateY(0), { c: '#77797c', rough: .5, metal: .7 });
    if (souffle()) yield; T.add(anneaux([[-.85], [.68]].map(([x]) => arrondir([[-.15, .55], [-.12, .73], [.12, .73], [.15, .55]], .03).map(q => [x, q[1], q[0]])), { ferme: false, vers: [0, 1, 0] }), sol);
    T.add(boite(.02, .56, 1.5, .7, .82, 0), sol); T.add(boite(.02, .4, 1.46, -.86, .74, 0), tole); T.add(boite(1.0, .02, 1.02, -1.38, .92, 0), sol); T.add(boite(.9, .16, .02, -1.33, .97, .66), tole, 1); T.add(boite(.02, .36, 1.3, -1.8, .86, 0), tole);
    // contre-portes : tôle nue, vide-poche en filet, tirette
    if (souffle()) yield; for (const m of [1, -1]) {
      if (souffle()) yield; T.add(boite(1.1, .48, .02, .06, .81, m * .752), tole); T.add(boite(.4, .48, .02, -.68, .81, m * .752), tole); T.add(Cars.round(1.3, .075, .085, .0, 1.105, m * .683, .014), mousse);
      T.add(Cars.round(.94, .3, .014, .06, .93, m * .738, .005), carb); for (const [x, y] of [[-.38, 1.05], [.5, 1.05], [-.38, .81], [.5, .81]]) T.add(cyl(.008, .006, 8).rotateX(PI / 2).translate(x, y, m * .728), alu);
      if (souffle()) yield; T.add(sangle([[-.05, 1.02, m * .728], [-.12, 1.02, m * .7], [-.24, 1.0, m * .7], [-.3, .99, m * .728]], .014, .0025, [0, 1, 0]), { c: '#d01a10', rough: .8 }); T.add(tube([[.42, .74, m * .73], [.38, .72, m * .66], [0, .72, m * .655], [-.3, .72, m * .66], [-.34, .74, m * .73]], .006, 6, 24), noir); for (let k = 0; k < 9; k++) T.add(barre([-.3 + k * .085, .72, m * .657], [-.3 + k * .085, .62, m * .735], .0022, 4), noir);
    }
    // planche de bord : caisson simple en composite noir mat, casquette antireflet
    if (souffle()) yield; const profil = arrondir([[.33, 1.1], [.36, 1.15], [.68, 1.165], [.69, .84], [.42, .86], [.36, .96]], .02, 3), planche = suite(9, i => { const z = mix(-.735, .735, i / 8); return profil.map(([x, y]) => [x, y, z]); });
    T.add(anneaux(planche, { bouts: 1 }), { c: '#1b1c1f', rough: .95 });
    // combiné du pilote : compte-tours, vitesse, petits cadrans, diodes de régime
    if (souffle()) yield; const arche = (x, a, b, y0 = 1.1) => suite(17, k => { const t = k / 16 * PI, c = cos(t), s = sin(t); return [x, y0 + b * s ** .5, P + a * sign(c) * abs(c) ** .5]; });
    T.add(anneaux([arche(.215, .19, .165), arche(.205, .197, .172), arche(.22, .2, .176), arche(.42, .19, .15), arche(.5, .17, .06)], { ferme: false, vers: [0, 1, 0] }), { c: '#17181a', rough: .95 }); T.add(anneaux([arche(.215, .19, .165), arche(.32, .186, .155)], { ferme: false, vers: [0, -1, 0] }), { c: '#0c0b0c', rough: .9 });
    if (souffle()) yield; const BX = .285, BY = 1.17; T.add(boite(.01, .18, .38, 0, 0, 0).rotateZ(-.24).translate(BX + .012, BY - .015, P), carb);
    cadran(T, [BX, BY, P - .068], .058, 10, .24); cadran(T, [BX, BY, P + .068], .058, 11, .24);
    [[-.155, .03, .45], [-.155, -.035, .6], [.155, .03, .55], [.155, -.035, .4]].forEach(([d, h, v]) => cadran(T, [BX - h * .24, BY + h, P + d], .022, 12, .24, v));
    if (souffle()) yield; for (let k = 0; k < 9; k++) vivant(T, [.212, 1.268 - ((k - 4) / 4) ** 2 * .008, P + (k - 4) * .022], .0062, 0, 13, .2, k / 8);
    // tableau central : tablette GPS sur bras, rampe d'interrupteurs, boussole, inclinomètre
    { const c = [.3, 1.235, .02], pose = vivant(T, c, .118, .074, 17, .2, 0, false); T.add(pose(Cars.round(.262, .174, .018, 0, 0, -.011, .008)), { c: '#101113', rough: .6 }); if (souffle()) yield; T.add(pose(Cars.box(.25, .162, .002, 0, 0, -.0012)), { c: '#050506', rough: .3 }); for (const m of [1, -1]) for (let k = 0; k < 3; k++) T.add(pose(boite(.006, .014, .008, m * .124, .03 - k * .03, 0)), { c: '#3a3c40', rough: .7 }); T.add(barre([.32, 1.22, .02], [.42, 1.15, .02], .012, 10), alu); T.add(boule(.018, .018, .018, .33, 1.215, .02), noir); }
    if (souffle()) yield; cadran(T, [.3, 1.21, .235], .043, 19, .2); T.add(barre([.31, 1.17, .235], [.36, 1.15, .235], .012, 8), noir);
    { const c = [.4, 1.215, -.115 + .0]; T.add(boule(.03, .03, .03, c[0] + .02, 1.18, .345, 18, 12), { c: '#0b0c0e', rough: .1, metal: .3 }); cadran(T, [.395, 1.2, .345], .036, 18, .3); T.add(cyl(.024, .03, 14).translate(.415, 1.16, .345), noir); }
    // bandeau d'aluminium brossé : interrupteurs à capot rouge, voyants, coupe-circuit, fusibles
    if (souffle()) yield; const pan = (u, v, h = 0) => [.35 + v * .08 - h, 1.03 + v, .06 + u], pose3 = (g, u, v, h) => orienter(g, pan(u, v, h), [-1, .08, 0], [0, 1, 0]);
    T.add(pose3(Cars.round(.135, .006, .52, 0, 0, 0, .002), 0, 0, .012), { c: '#a9adb1', rough: .42, metal: .9 }); for (const u of [-.25, .25]) for (const v of [-.058, .058]) T.add(pose3(cyl(.005, .004, 8), u, v, .016), acier);
    if (souffle()) yield; for (let k = 0; k < 9; k++) { if (souffle()) yield; const u = -.222 + k * .0555, on = [1, 1, 0, 1, 0, 1, 1, 0, 1][k]; T.add(pose3(cyl(.0085, .008, 12), u, .02, .018), acier); T.add(barre(pan(u, .02, .02), pan(u, .02 + (on ? .013 : -.013), .044), .0038, 7), alu); for (const d of [-.016, .016]) T.add(pose3(Cars.round(.034, .024, .002, 0, 0, 0, .0008), u + d, .02, .025), { c: '#c8180e', rough: .4 }); if (souffle()) yield; T.add(pose3(boule(.0052, .004, .0052), u, .05, .017), { c: ['#38ff7a', '#ffb52e', '#38a0ff'][k % 3], em: on ? 1.5 : .1 }); T.add(pose3(boite(.007, .001, .026), u, -.012, .016), { c: '#15171a', rough: .7 }); }
    T.add(pose3(cyl(.023, .008, 22), -.2, -.04, .018), { c: '#f2c200', rough: .5 }); T.add(pose3(cyl(.016, .016, 20), -.2, -.04, .024), { c: '#e01a10', em: .2, rough: .35 }); for (const u of [-.13, -.08, -.03]) { T.add(pose3(cyl(.014, .018, 16, .012), u, -.04, .023), noir); if (souffle()) yield; T.add(pose3(boite(.018, .002, .003), u, -.04, .033), { c: '#ffffff', em: .3 }); }
    vivant(T, pan(.125, -.036, .0165), .095, .017, 16, -.08, 0, false);
    // roadbook du copilote : boîtier à rouleaux, papier annoté
    { const c = [.31, 1.2, .53], g = q => q.rotateZ(-.45).translate(...c); T.add(g(Cars.round(.05, .14, .21, .02, 0, 0, .008)), { c: '#26282b', rough: .5, metal: .4 }); if (souffle()) yield; T.add(g(boite(.002, .11, .165, -.007, 0, 0)), { c: '#f1ecdc', em: .12, rough: .9 }); for (const y of [-.062, .062]) T.add(g(cyl(.01, .19, 10).rotateX(PI / 2).translate(-.004, y, 0)), { c: '#e4dfce', rough: .8 }); for (let k = 0; k < 3; k++) { if (souffle()) yield; T.add(g(boite(.0008, .0016, .165, -.0084, -.037 + k * .037, 0)), noir); const y = -.02 + k * .037 - .017; T.add(g(boite(.0008, .02, .0026, -.0084, y, -.02)), noir); T.add(g(boite(.0008, .003, .014, -.0084, y + [.006, -.004, .002][k], -.013)), noir); T.add(g(boite(.0008, .006, .03, -.0084, y + .006, -.06)), noir); T.add(g(boite(.0008, .005, .036, -.0084, y, .045)), { c: k === 1 ? '#d01a10' : '#22252a' }); } if (souffle()) yield; for (const z of [-.112, .112]) T.add(g(cyl(.014, .014, 12).rotateX(PI / 2).translate(-.002, .062, z)), noir); }
    // tunnel : trois leviers, frein à main hydraulique, console
    T.add(Cars.round(.66, .06, .24, .02, .745, 0, .02), carb);
    for (const [x, z, h, inc, c] of [[.18, -.03, .3, .1, '#0d0d0f'], [.02, .035, .2, .15, '#e8590c'], [-.04, -.04, .17, .1, '#e2b52e']]) { if (souffle()) yield; T.add(cyl(.034, .03, 16, .02).translate(x, .785, z), mousse); T.add(tube([[x, .78, z], [x - h * inc, .78 + h * .6, z], [x - h * inc * 1.6, .78 + h, z]], .0085, 8, 10), alu); T.add(boule(.024, .027, .024, x - h * inc * 1.6, .795 + h, z, 14, 10), { c, rough: .3 }); }
    T.add(barre([-.18, .77, -.05], [-.13, 1.05, -.05], .012, 10), alu); T.add(barre([-.155, .92, -.05], [-.128, 1.06, -.05], .017, 12), { c: '#d01a10', rough: .7 }); T.add(cyl(.018, .07, 14).rotateZ(1.3).translate(-.12, .81, -.05), { c: '#c9a227', rough: .3, metal: .8 });
    // pédalier et repose-pieds
    if (souffle()) yield; for (const [z, h] of [[-.46, .1], [-.35, .1], [-.24, .16]]) { if (souffle()) yield; T.add(Cars.round(.012, h, .065, .56, .68, z, .004), alu); for (let k = -1; k < 2; k++) for (const d of [-.018, .018]) T.add(cyl(.005, .008, 8).rotateZ(PI / 2).translate(.552, .68 + k * h * .3, z + d), noir); T.add(barre([.57, .71, z], [.68, .87, z], .008, 6), noir); }
    T.add(boite(.3, .012, .5, .52, .62, .36).rotateZ(0), brut);
    if (souffle()) yield; T.add(barre([.12, 1.14, P], [.5, 1.02, P], .034, 14), dur); for (const m of [1, -1]) T.add(barre([.17, 1.125, P + m * .03], [.13, 1.15, P + m * .155], .0065, 6), noir);

    // arceau : arc principal, longerons de pavillon, montants, croix de portes et de toit, mousses
    const AX = -.72, arc = [[AX, .56, .7], [AX, 1.15, .69], [AX, 1.5, .62], [AX, 1.63, .56], [AX, 1.665, .46], [AX, 1.672, 0]], te = (L, r = .021, m = 0, n = 9) => T.add(tube(L, r, n, (L.length - 1) * 5), cage, m);
    if (souffle()) yield; te([...arc, ...arc.slice(0, -1).reverse().map(p => [p[0], p[1], -p[2]])], .023);
    te([[AX, 1.655, .52], [-.3, 1.668, .54], [.0, 1.655, .55], [.12, 1.6, .56], [.3, 1.4, .605], [.46, 1.2, .64], [.52, 1.05, .67], [.55, .56, .69]], .021, 1);
    te([[.04, 1.64, -.555], [.055, 1.66, -.4], [.06, 1.664, 0], [.055, 1.66, .4], [.04, 1.64, .555]], .019);
    if (souffle()) yield; for (const m of [1, -1]) {
      if (souffle()) yield; for (const [a, b] of [[[AX + .02, 1.02, m * .7], [.62, .68, m * .7]], [[AX + .02, .68, m * .7], [.62, 1.0, m * .7]], [[AX, 1.62, m * .54], [-1.7, 1.0, m * .56]], [[-.38, 1.664, m * .54], [.05, 1.66, -m * .02]]]) T.add(barre(a, b, .019, 10), cage);
      T.add(boule(.028, .028, .028, -.04, .85, m * .7, 10, 8), cage); T.add(barre([-.62, 1.655, m * .52], [-.02, 1.66, m * .553], .034, 12), mousse); if (souffle()) yield; T.add(barre([.165, 1.55, m * .572], [.37, 1.31, m * .622], .032, 12), mousse);
    }
    T.add(barre([AX, 1.2, -.68], [AX, 1.2, .68], .019, 10), cage); T.add(barre([AX, 1.64, .5], [AX, .6, -.68], .019, 10), cage); T.add(barre([AX, 1.64, -.5], [AX, .6, .68], .019, 10), cage); T.add(barre([-1.68, 1.0, -.55], [AX, 1.64, .5], .016, 9), cage); T.add(barre([-1.68, 1.0, .55], [AX, 1.64, -.5], .016, 9), cage);

    if (souffle()) yield; T.add(Cars.round(.2, .03, 1.1, .125, 1.674, 0, .01), { c: '#26272a', rough: .92 }); // habillage au-dessus du pare-brise
    // baquets et harnais, écrits pour une voiture basse puis remontés
    const S = new Tas('prop', -1); yield* sieges(S, cuir, { c: '#9a9da2', rough: .4, metal: .6 }); T.joindre(S, [.02, SOL, 0]);
    // coffre : bidon, caisse à outils, compresseur, sac sanglé, seconde roue
    if (souffle()) yield; T.add(Cars.round(.4, .22, .5, -1.32, 1.045, .28, .015), { c: '#2b2e33', rough: .6, metal: .3 }); for (const z of [.12, .44]) T.add(boite(.012, .05, .05, -1.11, 1.09, z), alu); T.add(Cars.round(.41, .012, .51, -1.32, 1.1, .28, .004), noir);
    T.add(anneaux([[-.62, .06], [-.6, .13], [-.5, .15], [-.3, .15], [-.2, .13], [-.18, .06]].map(([z, r]) => suite(16, k => { const t = k / 16 * 2 * PI; return [-1.35 + r * 1.2 * cos(t), 1.06 + r * sin(t), z]; })), { bouts: 1 }), { c: '#5d5a3c', rough: .95 }); for (const z of [-.5, -.3]) T.add(new THREE.TorusGeometry(.152, .008, 5, 24).applyMatrix4(new THREE.Matrix4().makeScale(1.2, 1, 2)).translate(-1.35, 1.06, z), { c: '#17181a', rough: .8 });
    if (souffle()) yield; T.add(cyl(.055, .34, 18).rotateX(PI / 2).translate(.14, .63, .36), { c: '#d61c12', rough: .3 }); for (const m of [1, -1]) T.add(boule(.055, .055, .03, .14, .63, .36 + m * .17, 14, 8), { c: '#d61c12', rough: .3 }); for (const z of [.26, .46]) T.add(tore(.058, .005, 20, 5).translate(.14, .63, z), alu);
    // rétroviseur intérieur panoramique, plafonnier de lecture, radio, filet
    if (souffle()) yield; const my = 1.575, mx = .05; T.add(anneaux([-.17, -.16, -.08, 0, .08, .16, .17].map(z => section(mx + z * z * .4, my, z, .011, abs(z) > .165 ? .016 : .032, 3, 12).map(p => [p[0] + (p[2] - z), p[1], z])), { bouts: 1 }), dur);
    { const g = new THREE.PlaneGeometry(.31, .05, 8, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, -(a.getX(i) ** 2) * .4); if (souffle()) yield; A.miroir.add(g.rotateY(-PI / 2).translate(mx - .0125, my, 0), {}); T.add(barre([mx + .01, my + .02, 0], [.06, 1.66, 0], .008, 8), dur); }
    T.add(Cars.round(.13, .05, .19, -.16, 1.655, 0, .008), dur); T.add(lettres('CH 07', .016, .0018, .001, (u, v, h) => [-.227 - h, 1.657 + v, u]), { c: '#ffb52e', em: 1.4 }); T.add(tube([[-.2, 1.64, .08], [-.24, 1.55, .12], [-.2, 1.47, .1], [-.16, 1.52, .05], [-.12, 1.6, .06]], .005, 6, 22), noir);
    if (souffle()) yield; T.add(tube([[.13, 1.63, .2], [.1, 1.55, .22], [.13, 1.47, .25], [.2, 1.42, .27]], .0055, 6, 16), noir); T.add(cyl(.012, .03, 12, .018).rotateZ(-.9).translate(.21, 1.415, .272), noir);
  }
  function* sieges(T, cuir, alu) {
    const DX = -.17;
    for (const z0 of [PILOTE, -PILOTE]) {
      if (souffle()) yield; const S = [[.1, .36, .17, .05, .3], [.02, .372, .2, .075, .15], [-.15, .345, .205, .1, -.05], [-.32, .33, .2, .115, -.1], [-.42, .36, .195, .12, -.8], [-.475, .46, .195, .13, -1.33], [-.51, .62, .215, .125, -1.36], [-.545, .78, .235, .1, -1.36], [-.57, .87, .215, .07, -1.38], [-.585, .93, .15, .085, -1.4], [-.6, 1.0, .135, .095, -1.42], [-.612, 1.06, .115, .06, -1.45], [-.615, 1.075, .09, .03, -1.45]];
      if (souffle()) yield; const coupe = (s, Q) => { const [x, y, w, b, a] = s, N = [-sin(a), cos(a)]; return Q(w, b).map(([u, v]) => [x + DX + N[0] * v, y + N[1] * v, z0 + u]); };
      const coque = (w, b) => [[-w, b], [-w * .93, b * .55], [-w * .8, .012], [-w * .4, 0], [0, -.003], [w * .4, 0], [w * .8, .012], [w * .93, b * .55], [w, b], [w + .014, b * .98], [w + .008, b * .3], [w * .9, -.02], [w * .4, -.032], [-w * .4, -.032], [-w * .9, -.02], [-w - .008, b * .3], [-w - .014, b * .98]];
      if (souffle()) yield; const mousse = (w, b) => [[-w * .9, b * .5], [-w * .8, .03], [-w * .66, .036], [-w * .6, .028], [-w * .2, .032], [0, .034], [w * .2, .032], [w * .6, .028], [w * .66, .036], [w * .8, .03], [w * .9, b * .5], [w * .8, .008], [0, -.002], [-w * .8, .008]];
      const cote5 = [0, 1, 2, 3, 4].map(k => courbe(S.map((s, i) => [i, s[k]]))), fin = (Q, a, b, n) => anneaux(suite(n, i => coupe(cote5.map(f => f(mix(a, b, i / (n - 1)))), Q)), { bouts: 1 });
      if (souffle()) yield; T.add(fin(coque, 0, 12, 15), { c: '#161517', rough: .4 }); T.add(fin(mousse, .3, 3.4, 9), cuir); T.add(fin(mousse, 4.3, 7.9, 8), cuir); T.add(fin(mousse, 9, 10.6, 3), cuir);
      const boudin = (w, b) => suite(8, k => { const t = k / 8 * 2 * PI; return [w * .56 * cos(t), .036 + .009 * sin(t)]; }); // coutures en boudins
      for (const t of [.7, 1.15, 1.6, 2.05, 2.5, 2.95, 4.9, 5.3, 5.7, 6.1, 6.5, 6.9, 7.3]) T.add(fin(boudin, t - .17, t + .17, 3), { c: '#3a3d42', rough: .85 });
      if (souffle()) yield; for (const m of [1, -1]) T.add(boite(.5, .06, .012, -.2 + DX, .26, z0 + m * .19), alu);
      if (z0 > 0) for (const m of [1, -1]) { T.add(sangle([[-.9, .87, z0 + m * .06], [-.75, .9, z0 + m * .07], [-.67, .8, z0 + m * .075], [-.6, .55, z0 + m * .05], [-.53, .4, z0 + m * .02]], .024, .002, [0, 0, 1]), { c: '#e8590c', rough: .8 }); T.add(sangle([[-.57, .33, z0 + m * .2], [-.53, .42, z0 + m * .15], [-.5, .4, z0 + m * .03]], .022, .002, [0, 1, 0]), { c: '#e8590c', rough: .8 }); T.add(Cars.round(.03, .04, .055, -.63, .62, z0 + m * .056, .005), alu); }
      if (souffle()) yield; if (z0 > 0) T.add(cyl(.028, .018, 16).rotateZ(1).translate(-.515, .405, z0), alu);
    }  }
  function membre(T, P, o, n = 10) {
    const c = new THREE.CatmullRomCurve3(P.map(V)), f = courbe(P.map((p, i) => [i / (P.length - 1), p[3]]));
    T.add(anneaux(suite(n, i => { const t = i / (n - 1), p = c.getPoint(t).toArray(), d = c.getTangent(t).toArray(), a = unit(croix(d, [0, .3, 1])), b = croix(d, a), r = f(t); return suite(10, k => { const w = k / 10 * 2 * PI; return plus(plus(p, a, r * cos(w)), b, r * sin(w)); }); }), { bouts: 1 }), o);
  }


  /* ---------- pilote (masqué en vue intérieure) ---------- */
  const COMBI = { c: '#30343b', rough: .85 }, BANDE = { c: '#e8590c', rough: .8 }, FEUR = VIF;
  function* pilote(T) {
    const z = PILOTE, dx = -.17, el = (x, y, a, b, n = 20) => suite(n, k => { const t = k / n * 2 * PI; return [x + dx + a * cos(t), y, z + b * sin(t)]; });
    if (LEGER) { T.add(anneaux([el(-.38, .4, .12, .16, 6), el(-.42, .78, .11, .19, 6), el(-.42, .9, .05, .06, 6)], { bouts: 1 }), COMBI); T.add(boule(.14, .15, .125, -.37 + dx, 1.03, z, 8, 6), { c: '#ffffff', tint: 1, rough: .2 }); if (souffle()) yield; return; }
    T.add(anneaux([[-.36, .34, .11, .16], [-.375, .42, .12, .165], [-.4, .56, .115, .165], [-.42, .7, .115, .185], [-.435, .79, .1, .19], [-.44, .84, .08, .15], [-.435, .875, .06, .08], [-.42, .91, .05, .055]].map(q => el(...q)), { bouts: 1 }), COMBI);
    for (const m of [1, -1]) {
      if (souffle()) yield; membre(T, [[-.6, .8, z + m * .17, .06], [-.5, .74, z + m * .215, .054], [-.37, .71, z + m * .24, .049], [-.255, .725, z + m * .24, .045]], COMBI); T.add(boule(.05, .05, .049, -.25, .727, z + m * .24, 12, 8), COMBI);
      membre(T, [[-.575, .765, z + m * .195, .0585], [-.54, .745, z + m * .208, .057]], BANDE, 4);
      membre(T, [[-.5, .38, z + m * .09, .085], [-.22, .46, z + m * .1, .075], [-.02, .47, z + m * .1, .06], [.25, .37, z + m * .1, .05], [.47, .28, z + m * .1, .042]], COMBI);
      if (souffle()) yield; T.add(boule(.09, .035, .042, .52, .28, z + m * .1, 12, 8), { c: '#2a1c14', rough: .7 });
      T.add(sangle([[-.9, .87, z + m * .05], [-.73, .905, z + m * .07], [-.62, .862, z + m * .08], [-.53, .8, z + m * .08], [-.47, .66, z + m * .06], [-.44, .48, z + m * .02]], .025, .003, [0, 0, 1]), { c: '#1a1a1c', rough: .7 });
      T.add(sangle([[-.61, .36, z + m * .19], [-.5, .44, z + m * .165], [-.435, .46, z + m * .03]], .024, .003, [0, 1, 0]), { c: '#1a1a1c', rough: .7 }); if (souffle()) yield; T.add(Cars.round(.012, .05, .058, -.488, .71, z + m * .066, .004), alu);
    }
    T.add(cyl(.032, .02, 16).rotateZ(PI / 2 - .2).translate(-.432, .47, z), alu);
    // casque intégral à visière : coque à la couleur du joueur, écran fumé, casquette
    const cx = -.36 + dx, cy = 1.02, casque = (e, t0, t1, p0, p1, n, m) => anneaux(suite(m + 1, j => suite(n + 1, i => { const t = mix(t0, t1, j / m), p = mix(p0, p1, i / n), c = cos(p), menton = .024 * pas(-.1, -.7, sin(t)) * max(0, c); return [cx + (.138 + e) * cos(t) * c + menton * 1.6, cy + (.142 + e) * sin(t) * (sin(t) < 0 ? .92 : 1), z + (.118 + e) * cos(t) * sin(p)]; })), { ferme: false });
    if (souffle()) yield; const vrai = g => { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) s += (p.getX(i) - cx) * n.getX(i) + (p.getY(i) - cy) * n.getY(i) + (p.getZ(i) - z) * n.getZ(i); return s < 0 ? inverse(g) : g; };
    T.add(vrai(casque(0, -1.05, 1.57, 0, 2 * PI, 26, 14)), { c: '#ffffff', tint: 1, rough: .18 });
    if (souffle()) yield; T.add(vrai(casque(.0025, -.12, .42, -1.25, 1.25, 14, 5)), { c: '#2a1a08', rough: .07, metal: .85 });
    T.add(vrai(casque(.004, .43, .47, -1.35, 1.35, 20, 1)), noir); T.add(vrai(casque(.004, -.17, -.12, -1.35, 1.35, 20, 1)), noir);
    T.add(vrai(casque(.0015, .48, 1.55, -.12, .12, 4, 10)), { c: '#17191d', rough: .3 }); T.add(vrai(casque(.0015, .3, 1.55, PI - .16, PI + .16, 4, 10)), { c: '#17191d', rough: .3 });
    if (souffle()) yield; T.add(anneaux([-1, -.6, 0, .6, 1].map(q => [[cx + .105, cy + .075, z + q * .098], [cx + .195 - .05 * q * q, cy + .098, z + q * .088], [cx + .195 - .05 * q * q, cy + .104, z + q * .088], [cx + .1, cy + .09, z + q * .095]]), { bouts: 1 }), noir);
    for (let k = 0; k < 3; k++) T.add(boite(.012, .008, .04, cx + .153, cy - .06 - k * .014, z), noir); for (const m of [1, -1]) T.add(cyl(.018, .008, 14).rotateX(PI / 2).translate(cx + .03, cy + .02, z + m * .119), alu);
    if (souffle()) yield; T.add(anneaux([el(-.43, .9, .07, .09), el(-.42, .93, .09, .1), el(-.4, .93, .06, .07)], {}), noir);
  }

  /* ---------- volant, mains gantées et avant-bras (ils tournent avec le volant) ---------- */
  function* volant() {
    const T = new Tas('prop', -1), R = RV, face = (r, a, d = 0) => [d, r * sin(a), r * cos(a)]; // plan (y, z), face vers -x
    T.add(new THREE.TorusGeometry(R, .0135, 7, 44).rotateY(PI / 2), { c: '#1b1b1d', rough: .85 });
    for (let k = 0; k < 36; k++) T.add(new THREE.PlaneGeometry(.008, .0026).rotateY(-PI / 2).translate(-.0139, R - .001, 0).rotateX(k / 36 * 2 * PI), { c: '#e8590c', rough: .8 }); // surpiqûre
    if (souffle()) yield; T.add(tube(suite(5, i => face(R, PI / 2 + mix(-.08, .08, i / 4))), .0148, 9, 5), { c: '#e8590c', rough: .7 });
    for (const a of [.12, PI - .12, -PI / 2]) { // trois branches alu ajourées
      if (souffle()) yield; const b = [cos(a), sin(a)], s = [[.03, .021, .026], [.07, .017, .024], [.12, .013, .013], [.165, .016, .002]].map(([r, l, d]) => [[-.0022, -l], [-.0022, l], [.0022, l], [.0022, -l]].map(([e, u]) => [d + e, r * b[1] + u * b[0], r * b[0] - u * b[1]]));
      T.add(anneaux(s, { bouts: 1 }), { c: '#cfd3d8', rough: .22, metal: 1 }); for (const [r, t] of [[.072, .009], [.097, .0075], [.119, .006]]) T.add(cyl(t, .0062, 14).rotateZ(PI / 2).translate(.0235 - (r - .07) * .22, r * b[1], r * b[0]), { c: '#0a0a0b', rough: .9 });
    }
    if (souffle()) yield; T.add(cyl(.047, .014, 30).rotateZ(PI / 2).translate(.024, 0, 0), { c: '#cfd3d8', rough: .22, metal: 1 }); T.add(cyl(.036, .022, 28, .033).rotateZ(PI / 2).translate(.01, 0, 0), { c: '#161416', rough: .35 }); T.add(tore(.034, .0022, 28, 6).rotateY(PI / 2).translate(-.0005, 0, 0), { c: FEUR, rough: .3, metal: .5 });
    if (souffle()) yield; T.add(lettres('GL', .021, .002, .002, (u, v, h) => [-.001 - h, v, u]), { c: '#f4ead2', em: .15 });
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * PI + .5; T.add(cyl(.0036, .006, 8).rotateZ(PI / 2).translate(.015, .0415 * sin(a), .0415 * cos(a)), acier); }
    T.add(cyl(.026, .06, 16).rotateZ(PI / 2).translate(.06, 0, 0), { c: '#2a2a2d', rough: .4, metal: .6 });
    if (souffle()) yield; const gant = { c: '#26282c', rough: .7 }, renfort = { c: '#d23a12', rough: .6 }, creme = { c: '#e8590c', rough: .75 };
    for (const m of [1, -1]) { // main droite puis gauche
      if (souffle()) yield; const base = m > 0 ? .1 : PI - .1, pt3 = (t, r, x) => { const a = base + m * t / R; return [x, (R + r) * sin(a), (R + r) * cos(a)]; };
      // quatre doigts enroulés autour de la jante : phalanges, articulations gainées, bout vers l'intérieur
      for (let k = 0; k < 4; k++) {
        if (souffle()) yield; const t = .036 - k * .0215, g = .0118 - (k === 3 ? .0014 : 0), a = k === 0 || k === 3 ? .0245 : .0262;
        T.add(tube([-2.2, -1.2, -.2, .8, 1.8, 2.6].map(f => pt3(t, a * cos(f), a * sin(f))), g, 7, 11), gant); T.add(boule(g, g, g, ...pt3(t, a * cos(2.6), a * sin(2.6)), 7, 5), gant);
        T.add(tube([-1.5, -1.05, -.6].map(f => pt3(t, (a + .0045) * cos(f), (a + .0045) * sin(f))), g * .8, 6, 4), renfort);
      }
      // paume, pouce posé sur la branche, manchette et manche
      if (souffle()) yield; const paume = pt3(-.002, .024, -.036), poignet = pt3(-.03, .036, -.078); T.add(orienter(boule(.021, .036, .044, 0, 0, 0, 12, 8), paume, unit(moins(poignet, paume)), [1, 0, 0]), gant);
      T.add(orienter(Cars.round(.006, .034, .05, -.019, .002, 0, .002), paume, unit(moins(poignet, paume)), [1, 0, 0]), renfort);
      membre(T, [[...pt3(.014, .014, -.036), .015], [...pt3(.04, .002, -.027), .0135], [...pt3(.06, -.004, -.019), .012], [...pt3(.071, -.006, -.016), .008]], gant, 8);
      if (souffle()) yield; const coude = [-.27, -.2, m * .24]; membre(T, [[...paume, .027], [...poignet, .027], [...mix3(poignet, coude, .16), .033]], gant, 7); membre(T, [[...mix3(poignet, coude, .1), .035], [...mix3(poignet, coude, .16), .036]], creme, 3);
      membre(T, [[...mix3(poignet, coude, .15), .034], [...mix3(poignet, coude, .4), .04], [...mix3(poignet, coude, .75), .044], [...coude, .044]], COMBI, 10); if (souffle()) yield; T.add(boule(.044, .044, .044, ...coude, 11, 7), COMBI); membre(T, [[...mix3(poignet, coude, .3), .0395], [...mix3(poignet, coude, .4), .042]], BANDE, 3);
    }
    return T.fin();
  }  /* ---------- roues à crampons ---------- */
  // Surface de révolution : 0 = face vers l'extérieur du profil, 1 = face visible vers le centre et le devant
  function sortant(g, creux) { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = x * n.getX(i) + y * n.getY(i); s += creux ? n.getZ(i) * .3 - a / (hypot(x, y) || 1) : a + p.getZ(i) * n.getZ(i); } return s < 0 ? inverse(g) : g; }
  const tour = (P, n) => new THREE.LatheGeometry(P.map(q => new THREE.Vector2(...q)), n).rotateX(PI / 2);
  // Pavé de gomme : contour [[arc en m, z]], de la carcasse (rayon r0) au sommet (r1), un peu plus petit en haut
  function pave(T, P, r0, r1, a0, o, k = .86) {
    const n = P.length, c = [0, 1].map(j => P.reduce((s, p) => s + p[j], 0) / n), en = (t, z, r) => { const a = a0 + t / RAYON; return [r * cos(a), r * sin(a), z]; }, rr = z => r1 - .1 * max(0, abs(z) - .085) ** 1.35;
    const bas = P.map(p => en(p[0], p[1], r0(p[1]))), h = P.map(p => en(c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, rr(p[1]))), X = [], tri = (...l) => l.forEach(p => X.push(...p)); let v = 0;
    for (let i = 0; i < n; i++) v += P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1];
    const s = v < 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s ? tri(bas[i], h[i], h[j], bas[i], h[j], bas[j]) : tri(bas[i], h[j], h[i], bas[i], bas[j], h[j]); if (i > 1) s ? tri(h[0], h[i], h[i - 1]) : tri(h[0], h[i - 1], h[i]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(X, 3)); g.computeVertexNormals();
    T.add(g, o);
  }
  // Rend [[géométrie, matière]] : pneu et mécanique en 'prop', jante en 'rim'
  // Roue du modèle intermédiaire : même silhouette, crampons en simples blocs
  function roueMoyenne() {
    const T = new Tas('prop'), J = new Tas('simple'), r = RAYON, R = .218, caout = { c: '#1a1a1c', rough: .9, tint: 6 };
    T.add(sortant(tour([[R, .134], [R + .03, .145], [r - .06, .151], [r - .024, .13], [r - .024, -.13], [r - .06, -.151], [R, -.134]], 18), 0), caout);
    for (let k = 0; k < 18; k++) for (const m of [1, -1]) T.add(boite(.03, .072, .125, r - .015, 0, m * .085).rotateX(m * .25).rotateZ((k + (m > 0 ? 0 : .5)) / 18 * 2 * PI), caout);
    J.add(sortant(tour([[R - .012, .118], [R + .004, .146], [R - .024, .149], [R - .03, .12], [R - .045, .045]], 18), 1), {}); T.add(new THREE.CircleGeometry(.18, 16).translate(0, 0, .01), { c: '#26282c', rough: .7 });
    for (let k = 0; k < 8; k++) J.add(boite(.15, .036, .02, .115, 0, .068).rotateZ(k / 8 * 2 * PI), {}); T.add(cyl(.04, .05, 10).rotateX(PI / 2).translate(0, 0, .075), noir); return [[T.fin(), 'prop'], [J.fin(), 'rim']];
  }
  function* roue(leger = LEGER, secours = 0) { // secours : roue du toit, sans marquage ni disque
    const T = new Tas('prop'), J = new Tas('simple'), r = RAYON, R = .218, caout = { c: '#1a1a1c', rough: .9, tint: 6 };
    if (leger) {
      T.add(sortant(tour([[R, .13], [r - .06, .152], [r - .012, .14], [r - .012, -.14], [r - .06, -.152], [R, -.13]], 12), 0), caout); for (let k = 0; k < 11; k++) T.add(boite(.024, .09, .27, r - .012, 0, 0).rotateZ(k / 11 * 2 * PI), caout);
      if (souffle()) yield; J.add(sortant(tour([[R, .125], [R - .02, .115], [R - .03, .05], [.06, .03], [.02, .06]], 10), 1), {}); for (let k = 0; k < 6; k++) T.add(boite(.07, .045, .012, .135, 0, .055).rotateZ(k / 6 * 2 * PI), { c: '#0d0e10', rough: .8 });
      return [[T.fin(), 'prop'], [J.fin(), 'rim']];
    }
    // carcasse haute, talon et bourrelet de jante
    if (souffle()) yield; const r0 = z => r - .028 - 1.6 * max(0, abs(z) - .1) ** 1.6; T.add(sortant(tour([[R - .012, .118], [R + .006, .134], [R + .03, .143], [R + .09, .154], [r - .06, .15], [r0(.13), .132], [r0(.1), .1], [r0(0), 0], [r0(.1), -.1], [r0(.13), -.132], [r - .06, -.15], [R + .09, -.154], [R + .03, -.143], [R - .012, -.118]], 36), 0), caout);
    // sculpture : crochets centraux emboîtés, pavés d'épaule alternés, crampons de flanc
    if (souffle()) yield; const N = 20, p = 2 * PI * r / N; for (let k = 0; k < N; k++) for (const m of [1, -1]) {
      if (souffle()) yield; const a = (k + (m > 0 ? 0 : .5)) / N * 2 * PI, q = L => L.map(([t, z]) => [t * m, z * m]);
      pave(T, q([[-.042, -.012], [-.012, -.03], [.03, .008], [.05, .042], [.022, .072], [-.006, .066], [.004, .036], [-.03, .024]].map(([t, z]) => [t * .92, z + .004])), r0, r, a, caout, .88);
      const L = k % 2 ? .158 : .15; pave(T, q([[-.05, .05], [-.028, .046], [-.016, .076], [.006, .09], [.008, L], [-.046, L]]), r0, r - .001, a, caout, .9);
      if (souffle()) yield; pave(T, q([[.03, .092], [.056, .088], [.06, L - .006], [.022, L - .006]]), r0, r - .001, a, caout, .88);
      // crampon de flanc
      const l = k % 2 ? .062 : .044; T.add(boite(l, .034, .014, r - .03 - l / 2, 0, m * .1505).rotateZ(a - .018 * m), caout);
    }
    // marquage du flanc
    if (!secours) {
    const texte = (t, a0, h, c, g = .1) => T.add(lettres(t, h, h * g, .0014, (u, v, e) => { const a = a0 - u / .295, q = .29 + v; return [q * cos(a), q * sin(a), .1535 - abs(q - .3) * .03 + e]; }), c), craie = { c: '#dcd8cc', rough: .75 };
    if (souffle()) yield; texte('GHOSTLINE', PI / 2, .03, craie); texte('BOUE MT', -PI / 2, .026, craie, .09);
    }
    for (const q of [.335]) T.add(tore(q, .0022, 28, 3).translate(0, 0, q > .3 ? .1525 : .145), caout);
    // jante : cercle anti-déjantage boulonné, fût, huit bras
    J.add(sortant(tour([[R - .012, .118], [R + .004, .138], [R + .006, .146], [R - .004, .15], [R - .024, .149], [R - .028, .143], [R - .03, .12], [R - .04, .07], [R - .045, .045]], 32), 1), {});
    if (souffle()) yield; for (let k = 0; k < 16; k++) { const a = (k + .5) / 16 * 2 * PI, q = R - .013; T.add(cyl(.0062, .007, 6).rotateX(PI / 2).translate(q * cos(a), q * sin(a), .1525), k % 4 ? acier : MINIUM); }
    T.add(sortant(tour([[R - .03, .05], [R - .034, .02], [R - .045, -.03], [R - .034, -.1], [R - .012, -.13]], 26), 1), { c: '#2a2c30', rough: .5, metal: .6 });
    if (souffle()) yield; for (let k = 0; k < 8; k++) {
      if (souffle()) yield; const S = suite(6, i => { const t = i / 5, q = mix(.05, R - .03, t), z = .05 + .028 * sin(t * PI * .85) + .022 * t, l = mix(.0175, .026, t * t) - .003 * sin(t * PI), h = .024; return [[-l, z - h], [l, z - h], [l, z - .006], [l - .005, z], [-l + .005, z], [-l, z - .006]].map(([u, w]) => [q, u, w]); });
      J.add(anneaux(S).rotateZ(k / 8 * 2 * PI), {}); if (souffle()) yield; T.add(boite(.07, .012, .003, .125, 0, .0775).rotateZ(k / 8 * 2 * PI), { c: '#0e0f11', rough: .8 });
    }
    // moyeu bloquant, écrous
    J.add(sortant(tour([[.001, .062], [.05, .064], [.07, .058], [.076, .045], [.078, .02]], 30), 0), {});
    T.add(anneaux([[.05, .034], [.075, .034], [.092, .028], [.097, .02]].map(([z, q]) => suite(20, k => [q * cos(k / 20 * 2 * PI), q * sin(k / 20 * 2 * PI), z])), { bouts: 1 }), { c: '#1a1b1e', rough: .4, metal: .6 }); T.add(boite(.036, .009, .012, 0, 0, .1), MINIUM); T.add(cyl(.026, .004, 20).rotateX(PI / 2).translate(0, 0, .0965), { c: '#c2c6cb', rough: .3, metal: 1 });
    if (souffle()) yield; for (let k = 0; k < 6; k++) { const a = (k + .5) / 6 * 2 * PI; T.add(cyl(.0095, .022, 6, .008).rotateX(PI / 2).translate(.054 * cos(a), .054 * sin(a), .073), alu); }
    T.add(barre([R - .05, .03, .075], [R - .07, .03, .105], .0035, 6), noir);
    if (secours) return [[T.fin(), 'prop'], [J.fin(), 'rim']];
    // disque ventilé
    if (souffle()) yield; const D = new THREE.Shape(); D.absarc(0, 0, .172, 0, 2 * PI, false); const H = new THREE.Path(); H.absarc(0, 0, .09, 0, 2 * PI, true); D.holes.push(H);
    for (let k = 0; k < 9; k++) { if (souffle()) yield; const a = k / 9 * 2 * PI, q = [.115, .14, .157][k % 3], h = new THREE.Path(); suite(5, i => { const t = -i / 5 * 2 * PI, x = q * cos(a) + .005 * cos(t), y = q * sin(a) + .005 * sin(t); i ? h.lineTo(x, y) : h.moveTo(x, y); }); D.holes.push(h); }
    const fonte = { c: '#9a9da0', rough: .32, metal: .9, tint: 4 }; T.add(new THREE.ExtrudeGeometry(D, { depth: .008, bevelEnabled: false, curveSegments: 9 }).translate(0, 0, -.03), fonte); T.add(cyl(.172, .02, 26, .172, true).rotateX(PI / 2).translate(0, 0, -.036), { c: '#1a1b1e', rough: .8 }); T.add(new THREE.CircleGeometry(.172, 26).rotateY(PI).translate(0, 0, -.046), fonte);
    if (souffle()) yield; T.add(cyl(.09, .04, 24, .08).rotateX(PI / 2).translate(0, 0, -.02), { c: '#23262b', rough: .5, metal: .6 });
    return [[T.fin(), 'prop'], [J.fin(), 'rim']];
  }
  // Étrier, fusée et support ; le reste de la suspension est dessiné par les ponts et les liens
  function* moyeu() {
    const T = new Tas('prop'), c = { c: '#d63a16', rough: .4, metal: .2 }, arcE = (r, a) => [r * sin(a), r * cos(a)], dir = -PI / 2 + .25;
    T.add(anneaux(suite(11, i => { const a = mix(-.6, .6, i / 10), e = .75 + .25 * cos(a * 2.2); return [[.112, -.068], [.19 * (.94 + .06 * e), -.068], [.19, .0], [.182, .012 * e], [.118, .012 * e], [.108, -.006]].map(([r, z]) => [...arcE(r, a), z]); }), { bouts: 1 }).rotateZ(dir), c);
    if (souffle()) yield; for (const a of [-.3, .3]) T.add(cyl(.018, .006, 16).rotateX(PI / 2).translate(...arcE(.15, a), .013).rotateZ(dir), alu);
    T.add(Cars.round(.1, .22, .06, 0, 0, -.1, .02), { c: '#33363b', rough: .55, metal: .5 }); for (const y of [.1, -.1]) T.add(cyl(.03, .03, 14).translate(0, y, -.13), acier); T.add(cyl(.062, .1, 18).rotateX(PI / 2).translate(0, 0, -.13), { c: '#26282c', rough: .6, metal: .4 });
    if (souffle()) yield; T.add(tube([[.12, .06, -.05], [.1, .16, -.1], [.04, .3, -.2]], .007, 6, 10), noir);
    return T.fin();
  }
  // Pont rigide, centré entre les deux roues : trompettes, nez de différentiel, coupelles, chapes
  function essieu() {
    const T = new Tas('prop'), c = { c: '#2a2d31', rough: .6, metal: .45 }, rouge = { c: '#c4321a', rough: .5, metal: .3 };
    T.add(barre([0, 0, -.66], [0, 0, .66], .042, 16), c); T.add(boule(.125, .13, .135, 0, 0, 0, 20, 14), c); T.add(cyl(.118, .02, 24).rotateZ(PI / 2).translate(-.105, 0, 0), rouge); T.add(boule(.05, .095, .095, -.11, 0, 0, 16, 10), rouge); for (let k = 0; k < 10; k++) T.add(cyl(.007, .01, 6).rotateZ(PI / 2).translate(-.118, .106 * cos(k / 10 * 2 * PI), .106 * sin(k / 10 * 2 * PI)), acier);
    T.add(barre([.08, .01, 0], [.19, .02, 0], .045, 14), c);
    for (const m of [1, -1]) { T.add(barre([0, 0, m * .15], [0, 0, m * .26], .06, 14), c); T.add(cyl(.07, .014, 20).translate(0, .06, m * .5), c); T.add(boite(.1, .1, .05, 0, -.02, m * .44), c); T.add(plaque([[-.09, -.045], [.09, -.045], [.05, .03], [-.05, .03]], .012, .002).translate(0, -.03, m * .5), c); }
    T.add(barre([-.1, .05, -.62], [-.1, .05, .62], .014, 9), acier); T.add(barre([-.13, .1, -.4], [-.13, .1, .12], .022, 10), { c: VIF, rough: .35, metal: .3 }); T.add(barre([-.13, .1, .1], [-.13, .1, .4], .01, 8), alu);
    return T.fin();
  }
  // Pièces de longueur 1 le long de y, étirées entre leurs deux attaches (de la caisse vers le pont)
  function combine() { // ressort et amortisseur à bonbonne
    const T = new Tas('prop'); T.add(cyl(.024, .5, 12).translate(0, .72, 0), { c: '#d8dbe0', rough: .2, metal: 1 }); T.add(cyl(.036, .52, 14).translate(0, .3, 0), { c: '#2a62c8', rough: .35, metal: .5 }); T.add(cyl(.05, .02, 16).translate(0, .04, 0), noir); T.add(cyl(.054, .025, 16).translate(0, .95, 0), noir);
    T.add(tube(suite(57, i => { const t = i / 56, a = t * 7 * 2 * PI; return [.056 * cos(a), .06 + t * .87, .056 * sin(a)]; }), .0095, 6, 100), { c: '#e8590c', rough: .45, metal: .1 });
    return T.fin();
  }
  function bras() { const T = new Tas('prop'); T.add(cyl(.026, .9, 12).translate(0, .5, 0), { c: '#1c1d20', rough: .5, metal: .5 }); for (const y of [.02, .98]) { T.add(cyl(.036, .07, 14).rotateZ(PI / 2).translate(0, y, 0), { c: '#3a3c40', rough: .5, metal: .6 }); T.add(cyl(.018, .09, 10).rotateZ(PI / 2).translate(0, y, 0), zingue); } return T.fin(); }
  function arbre() { const T = new Tas('prop'), o = { c: '#9ba0a6', rough: .35, metal: .9 }; T.add(cyl(.034, .76, 16).translate(0, .5, 0), o); for (const y of [.06, .94]) { T.add(boule(.042, .05, .042, 0, y, 0, 12, 8), o); T.add(cyl(.05, .02, 16).translate(0, y < .5 ? .01 : .99, 0), noir); } return T.fin(); }

  /* ---------- équipement de toit, au choix dans le garage (repère de la caisse) ---------- */
  function lampeToit(T, x, y, z, r) { // projecteur rond de rallye : code 9 = optique allumée
    const p = [x, y, z], pose = g => orienter(g, p, [1, -.05, 0], [0, 1, 0]);
    T.add(pose(revol([[.01, -r * .8], [r * .55, -r * .75], [r * .9, -r * .35], [r * 1.02, r * .02], [r * 1.02, r * .16], [r * .93, r * .18], [r * .92, r * .05]], 18)), { c: '#101114', rough: .4 });
    T.add(pose(inverse(revol([[r * .1, -r * .3], [r * .5, -r * .24], [r * .92, r * .06]], 16))), { c: '#d5d9de', rough: .12, metal: .9 }); T.add(pose(boule(r * .34, r * .16, r * .34, 0, -r * .2, 0, 14, 8)), { c: '#fff3d0', tint: 9 }); T.add(pose(tore(r * .8, r * .055, 18, 4).rotateX(PI / 2).translate(0, r * .04, 0)), { c: '#fff3d0', tint: 9 });
    for (const d of [-.36, .36]) { T.add(pose(boite(.004, .005, r * 1.86, r * d, r * .2, 0)), { c: '#101114', rough: .5 }); T.add(pose(boite(r * 1.86, .005, .004, 0, r * .21, r * d)), { c: '#101114', rough: .5 }); }
    T.add(barre([x - r * .3, y - r * .85, z], [x - r * .3, y - r * 1.25, z], .008, 8), { c: '#8d939b', rough: .4, metal: 1 });
  }
  function rampePhares(T, leger) {
    const x = .16, y = 1.835, tb = { c: '#121316', rough: .45, metal: .4 };
    if (leger) { T.add(boite(.07, .13, 1.0, x, y, 0), tb); for (const z of [-.42, -.15, .15, .42]) T.add(new THREE.CircleGeometry(.055, 7).rotateY(PI / 2).translate(x + .037, y, z), { c: '#fff3d0', tint: 9 }); return; }
    T.add(barre([x - .03, y - .1, -.58], [x - .03, y - .1, .58], .017, 10), tb); for (const m of [1, -1]) { T.add(tube([[x - .03, y - .1, m * .57], [x - .035, y - .1, m * .62], [x - .06, y - .14, m * .645]], .015, 9, 10), tb); T.add(boite(.07, .014, .05, x - .06, y - .148, m * .635), tb); }
    for (const z of [-.42, -.15, .15, .42]) lampeToit(T, x, y, z, .078);
    T.add(tube([[x - .06, y - .06, -.42], [x - .08, y - .08, 0], [x - .06, y - .06, .42], [x - .1, y - .12, .56]], .005, 5, 24), { c: '#0b0b0c', rough: .6 });
  }
  function plaquesSable(T, z, leger) { // deux plaques de désensablage ajourées, plaquées sur le flanc de la galerie
    for (let j = 0; j < (leger ? 1 : 2); j++) {
      const c = { c: j ? '#17191c' : '#ff6a12', rough: .55, tint: j ? 0 : 0 }, x0 = -1.34, x1 = -.2, y = 1.862, h = .135; if (leger) { T.add(boite(x1 - x0, h * 2, .03, (x0 + x1) / 2, y, z), c); continue; }
      const s = Cars.poly(arrondir([[x0, y - h], [x1, y - h], [x1 + .04, y], [x1, y + h], [x0, y + h], [x0 - .04, y]], .03, 3)); for (let i = 0; i < (j ? 9 : 0); i++) for (const v of [-.066, .066]) { const X = x0 + .075 + i * .124, H = new THREE.Path(), r = .037; suite(6, k => { const a = -k / 6 * 2 * PI + .5; k ? H.lineTo(X + r * 1.15 * cos(a), y + v + r * sin(a)) : H.moveTo(X + r * 1.15 * cos(a), y + v + r * sin(a)); }); s.holes.push(H); }
      T.add(new THREE.ExtrudeGeometry(s, { depth: .008, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, z + j * .02), c); if (!j) continue; for (let i = 0; i < 10; i++) for (const v of [-.125, -.005, .115]) T.add(boite(.03, .012, .01, x0 + .013 + i * .124, y + v, z + .034), c);
    }
  }
  function galerie(T, leger) {
    const tb = { c: '#17181b', rough: .5, metal: .35 }, y0 = 1.785, y1 = 1.875, x0 = .04, x1 = -1.5, Z = .6;
    if (leger) { for (const m of [1, -1]) T.add(boite(1.54, .09, .025, (x0 + x1) / 2, 1.83, m * Z), tb); T.add(boite(1.5, .015, 1.15, (x0 + x1) / 2, y0, 0), tb); T.add(boite(.025, .09, 1.2, x1, 1.83, 0), tb); return; }
    const cadre = (y, r) => T.add(tube([...arrondir([[x0, -Z], [x0, Z], [x1, Z], [x1, -Z]], .1, 5), [x0, -Z + .1], [x0, -Z + .16]].map(([x, z]) => [x, y, z]), r, 7, 44), tb); cadre(y1, .0145); cadre(y0, .0125);
    for (let i = 0; i <= 6; i++) for (const m of [1, -1]) T.add(barre([mix(x0 - .1, x1 + .1, i / 6), y0, m * Z], [mix(x0 - .1, x1 + .1, i / 6), y1, m * Z], .0085, 7), tb); for (const z of [-.35, 0, .35]) for (const x of [x0, x1]) T.add(barre([x, y0, z], [x, y1, z], .0085, 7), tb);
    for (let i = 0; i < 11; i++) T.add(Cars.round(.06, .012, Z * 2 - .02, mix(x0 - .08, x1 + .08, i / 10), y0 + .004, 0, .003), { c: '#2a2c30', rough: .55, metal: .5 });
    for (const x of [-.08, -.75, -1.4]) for (const m of [1, -1]) { T.add(plaque([[-.045, -.058], [.045, -.058], [.02, .012], [-.02, .012]], .008, .002).translate(x, y0 - .005, m * (Z + .012)), tb); T.add(cyl(.008, .012, 6).rotateX(PI / 2).translate(x, y0 - .03, m * (Z + .02)), acier); }
  }
  // Géométries { sport, cygne, enorme } : rampe de phares, galerie légère, galerie d'expédition
  function* toits(leger) {
    const neuf = function* (f) { const T = new Tas('prop'); if (souffle()) yield; yield* f(T); if (souffle()) yield; return T.fin(); }, extra = T => { plaquesSable(T, .625, leger); };
    return {
      sport: yield* neuf(function* (T) { rampePhares(T, leger); }), cygne: yield* neuf(function* (T) { rampePhares(T, leger); if (souffle()) yield; galerie(T, leger); extra(T); }),
      enorme: yield* neuf(function* (T) {
        rampePhares(T, leger); if (souffle()) yield; galerie(T, leger); extra(T); if (souffle()) yield;
        if (leger) { T.add(cyl(.4, .26, 12).translate(-1.02, 1.93, -.1), { c: '#17171a', rough: .9 }); T.add(boite(.36, .16, .6, -.33, 1.87, -.05), { c: '#5a6137', rough: .6 }); return; }
        // roue de secours à plat, sanglée
        for (const [g, m] of yield* roue(false, 1)) { if (souffle()) yield; const G = g.clone().rotateX(-PI / 2).translate(-1.03, 1.945, -.08); if (m === 'rim') { delete G.attributes.lim; T.add(G, { c: '#b9bec5', rough: .35, metal: .8 }); } else T.joindre(depuis(G)); }
        T.add(sangle([[-1.03, 1.8, -.56], [-1.03, 1.98, -.51], [-1.03, 2.092, -.36], [-1.03, 2.06, -.08], [-1.03, 2.092, .2], [-1.03, 1.98, .35], [-1.03, 1.8, .4]], .02, .0022, [1, 0, 0]), { c: '#e8590c', rough: .85 }); T.add(sangle([[-1.5, 1.8, -.08], [-1.46, 1.98, -.08], [-1.31, 2.092, -.08], [-1.03, 2.066, -.08], [-.75, 2.092, -.08], [-.6, 1.98, -.08], [-.58, 1.8, -.08]], .02, .0022, [0, 0, 1]), { c: '#e8590c', rough: .85 });
        // deux jerricans couchés
        for (const [z, c] of [[-.33, '#59613a'], [.13, '#59613a']]) { if (souffle()) yield; const J = new Tas('prop'); jerrican(J, [0, 0, 0], c, .95); for (let i = 0; i < J.P.length; i += 3) for (const k of ['P', 'N']) { const [a, b, d] = [J[k][i], J[k][i + 1], J[k][i + 2]]; J[k][i] = a; J[k][i + 1] = d; J[k][i + 2] = -b; } T.joindre(J, [-.36, 1.872, z]); }
        for (const x of [-.44, -.27]) T.add(sangle([[x, 1.8, -.56], [x, 1.93, -.53], [x, 1.948, -.35], [x, 1.948, .3], [x, 1.93, .37], [x, 1.8, .4]], .014, .002, [1, 0, 0]), { c: '#1a1a1c', rough: .85 });
        // pelle le long du flanc gauche, sac étanche roulé
        pelle(T, [-.72, 1.86, -.642]); for (const x of [-1.05, -.45]) T.add(boite(.03, .05, .04, x, 1.86, -.625), noir);
        T.add(anneaux([[-.05, .02], [-.07, .075], [-.2, .085], [-.95, .085], [-1.08, .075], [-1.1, .02]].map(([x, r]) => suite(14, k => { const t = k / 14 * 2 * PI; return [x - .2, 1.875 + r * .95 * sin(t), .485 + r * cos(t)]; })), { bouts: 1 }), { c: '#3f5a5e', rough: .7 }); for (const x of [-.45, -1.1]) T.add(new THREE.TorusGeometry(.087, .006, 5, 20).rotateY(PI / 2).translate(x, 1.875, .485), { c: '#17181a', rough: .8 });
      }),
    };
  }
  // Refait un tas à partir d'une géométrie terminée (garde couleurs et matières)
  function depuis(g) { const T = new Tas('prop'), A = g.attributes; for (const [k, a] of [['P', A.position], ['N', A.normal], ['C', A.color], ['A', A.aux], ['L', A.lim]]) T[k] = Array.from(a.array); T.I = Array.from(g.index.array); return T; }

  /* ---------- assemblage ---------- */
  function* modele(leger) {
    LEGER = leger;
    const A = {}; for (const k of ['paint', 'accent', 'verre', 'phare', 'feu', 'miroir']) A[k] = new Tas('simple'); A.prop = new Tas('prop'); A.dedans = new Tas('prop', -1);
    yield* carrosserie(A); yield* passages(A); yield* phares(A); yield* parechocs(A); yield* equipement(A); yield* habitacle(A);
    const P = new Tas('prop', -1), Q = new Tas('prop', -1); yield* pilote(P); if (leger) for (let i = 0; i < P.P.length; i += 3) { P.P[i] += .02; P.P[i + 1] += SOL; } else Q.joindre(P, [.02, SOL, 0]);
    if (souffle()) yield; A.prop.joindre(A.dedans); if (leger) A.prop.joindre(P);
    const body = [['paint', 'paint', { tint: 1 }], ['accent', 'accent'], ['prop', 'prop'], ['miroir', 'mirror'], ['phare', 'front'], ['feu', 'rear'], ['verre', leger ? 'glass' : 'glassy']].filter(([k]) => A[k].P.length).map(([k, m, o]) => [A[k].fin(), m, o || {}]);
    if (souffle()) yield; if (!leger) body.push([Q.fin(), 'prop', { head: 1 }]);
    const E = ESSIEU, d = {
      body, wheel: (yield* roue()), hub: leger ? [] : [[(yield* moyeu()), 'prop']], steer: leger ? null : { parts: [[(yield* volant()), 'prop']], at: VOLANT, tilt: INCLINE },
      at: [[E, VOIE, 1], [E, -VOIE, 1], [-E, VOIE, 0], [-E, -VOIE, 0]], r: RAYON, l: L2, ailerons: (yield* toits(leger)), eye: [-.29, 1.425, PILOTE], pipes: [[-2.05, .6, .64]],
      cible: 15000, leger, roueMoyenne: leger ? null : roueMoyenne(), suspension: { haut: .1, bas: .19 }, chute: .19,
      ponts: leger ? null : [[essieu(), 'prop']],
      // [rang du pont, point sur la caisse, point sur le pont (repère du pont)]
      liens: leger ? null : [
        { parts: [[combine(), 'prop']], pts: [[0, [E - .05, .935, .5], [0, .06, .5]], [0, [E - .05, .935, -.5], [0, .06, -.5]], [1, [-E + .05, .935, .5], [0, .06, .5]], [1, [-E + .05, .935, -.5], [0, .06, -.5]]] },
        { parts: [[bras(), 'prop']], pts: [[0, [.42, .47, .42], [-.02, -.05, .44]], [0, [.42, .47, -.42], [-.02, -.05, -.44]], [1, [-.42, .47, .42], [.02, -.05, .44]], [1, [-.42, .47, -.42], [.02, -.05, -.44]]] },
        { parts: [[arbre(), 'prop']], pts: [[0, [.1, .5, .04], [-.17, .02, 0]], [1, [-.2, .5, .04], [.19, .02, 0]]] },
      ],
    };
    if (souffle()) yield; LEGER = false; return d;
  }
  // Retire les triangles qui ne se voient pas (Garage.fondre garde silhouettes et bords)
  function svelte(d, max, toit) {
    d.body = d.body.map(([g, m, o]) => [max[m] && !(o && o.head) ? Garage.fondre(g, max[m]) : g, m, o]);
    if (toit) for (const k in d.ailerons) d.ailerons[k] = Garage.fondre(d.ailerons[k], toit); return d;
  }
  Cars.hd = Cars.hd || {}; const FIN = { prop: 49000, paint: 14000, accent: 2300 }; Cars.hd.boue = () => svelte(Decor.fini(modele(false)), FIN, 11500);
  // La même chose, en rendant la main à la page : pièces en plusieurs tranches, simplification dans l'atelier (decor/kit.js)
  Cars.hd.boue.etapes = function* () {
    const d = yield* modele(false); if (!Decor.etat.souple) return svelte(d, FIN, 11500);
    const L = d.body.filter(([, m, o]) => FIN[m] && !(o && o.head)).map(q => [q, 0, FIN[q[1]]]); for (const k in d.ailerons) L.push([d.ailerons, k, 11500]);
    const F = yield Decor.confier('fonte', [L.map(([q, k, max]) => [q[k], [max]])]).catch(() => null);
    if (F) L.forEach(([q, k], i) => { q[k] = F[i][0]; }); else for (const [q, k, max] of L) { if (souffle()) yield; q[k] = Garage.fondre(q[k], max); }
    return d;
  };
  Cars.loin = Cars.loin || {}; Cars.loin.boue = () => { const d = svelte(Decor.fini(modele(true)), { paint: 720, accent: 160, prop: 330, glass: 130 }); d.wheel = d.wheel.map(([g, m, o]) => [Garage.fondre(g, 130 / d.wheel.length), m, o]); d.net = true; return d; };
})();
