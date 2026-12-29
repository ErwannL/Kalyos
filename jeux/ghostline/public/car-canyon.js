/* Modèle détaillé de la voiture « canyon » : muscle car moderne à compresseur, design original.
   Cars.hd.canyon = () => modèle complet ; Cars.loin.canyon = () => même format, très léger, pour les voitures lointaines.
   Matières à habiller par les livrées : 'paint' (couleur du joueur), 'accent' (bandes, coques de rétroviseurs), 'rim' (jantes).

   Principe : la carrosserie est une surface lisse décrite par une fonction (négative dedans, positive dehors).
   Chaque panneau est un contour dessiné en mètres, projeté sur cette surface, avec de vrais bords repliés.
   On construit une moitié (z > 0) puis on la recopie en miroir. Avant = +x, haut = +y, droite = +z (volant à gauche). */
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
  const L2 = 2.25, ESSIEU = 1.3, RAYON = .345, LARGE = .3, VOIE = .818, PILOTE = -.36;
  let LEGER = false; // vrai pendant la construction du modèle lointain : peu de points, pas de bords ni de trous
  const cloche = (x, c, l) => Math.exp(-(((x - c) / l) ** 4));
  const pont = courbe([[-2.35, .945], [-2.1, .965], [-1.7, .975], [-1.2, .962], [-.5, .925], [.3, .908], [.8, .912], [1.3, .908], [1.7, .888], [1.98, .852], [2.15, .818], [2.35, .765]]);
  const plan = courbe([[-2.35, .845], [-2, .885], [-1.6, .9], [-1.1, .888], [-.4, .868], [.4, .868], [1.1, .89], [1.6, .892], [2, .868], [2.35, .82]]);
  const galbe = courbe([[.1, -.075], [.2, -.035], [.32, -.008], [.48, .006], [.64, .008], [.76, -.004], [.86, -.045], [.96, -.11], [1.06, -.18]]);
  const nezY = courbe([[.1, -.09], [.2, -.035], [.3, -.012], [.42, -.004], [.52, -.014], [.6, -.018], [.68, -.002], [.75, .034], [.785, .036], [.84, -.02], [.95, -.2]]);
  const queueY = courbe([[.1, .13], [.25, .05], [.4, .005], [.54, 0], [.62, .03], [.74, .046], [.86, .03], [.95, .012], [1.05, .01]]);
  const ligneY = courbe([[-2.35, .8], [-1.6, .8], [-1, .772], [-.4, .722], [.4, .7], [1.2, .712], [2.3, .7]]); // pli qui remonte sur la hanche
  const hanche = (x, y) => (.05 * cloche(x, ESSIEU, .54) + .062 * cloche(x, -ESSIEU, .56)) * pas(.14, .34, y) * (1 - pas(.72, .92, y));
  const dessus = (x, z) => {
    const c = z / .85, b = (z - .73) / .16;
    let y = pont(x) - .034 * c * c + (.022 * cloche(x, ESSIEU, .55) + .036 * cloche(x, -ESSIEU - .05, .6)) * Math.exp(-b * b);
    if (x > .75) y += (.034 * (1 - pas(.33, .4, z)) - .006 * (1 - pas(.4, .5, z))) * pas(.78, 1.05, x) * (1 - pas(1.72, 2.12, x)); // bosse du capot
    if (x < -1.6) y -= .012 * (1 - pas(.3, .42, z)) * pas(-1.7, -1.85, x); // creux du coffre
    return y;
  };
  // flanc taillé : la porte se creuse vers le bas, puis repart d'un coup sur le bas de caisse
  const taille = (x, y) => .034 * pas(.67, .39, y) * pas(.285, .355, y) * pas(-1.0, -.55, x) * (1 - pas(.6, 1.0, x));
  const largeur = (x, y) => {
    const l = ligneY(x);
    return plan(x) + galbe(y) + hanche(x, y) - taille(x, y) - .02 * pas(l + .007, l - .011, y) * pas(.4, .62, y) * pas(-2.1, -1.5, x) * (1 - pas(1.3, 1.8, x));
  };
  const avant = (z, y) => L2 + nezY(y) - .2 * (z / .88) ** 2.8;
  const arriere = (z, y) => -L2 + queueY(y) + .11 * (z / .88) ** 3;
  // Carrosserie basse
  function corps(x, y, z) {
    z = abs(z); const f = doux(y - dessus(x, z), z - largeur(x, y), .085);
    return x > 0 ? doux(f, (x - avant(z, y)) * .85, .075) : doux(f, arriere(z, y) - x, .06);
  }
  // Pavillon bas et reculé : pare-brise, toit, lunette et vitres latérales
  const toit = courbe([[-2.05, .84], [-1.75, .97], [-1.35, 1.13], [-1.0, 1.236], [-.7, 1.29], [-.4, 1.31], [-.1, 1.297], [.1, 1.252], [.4, 1.102], [.74, .918], [.98, .79]]);
  const flanc = courbe([[-1.95, .6], [-1.45, .7], [-1, .742], [-.5, .757], [.15, .757], [.55, .735], [.98, .68]]);
  function cabine(x, y, z) {
    z = abs(z); const t = x + .2 * z * z * Math.tanh((x + .45) / .5);
    return doux(y - toit(t) + .07 * z * z, z - flanc(x) + .4 * (y - .9), .07);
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
    constructor(genre) { this.genre = genre; this.P = []; this.N = []; this.C = []; this.A = []; this.I = []; }
    // o : couleur et options de matière (em, tint, rough, metal) ; m = -1 pour le miroir
    poser(P, N, I, o = {}, m = 1) {
      const b = this.P.length / 3, c = lire(o.c || '#ffffff');
      for (let i = 0; i < P.length; i++) {
        const p = P[i], n = N[i]; this.P.push(p[0], p[1], p[2] * m); this.N.push(n[0], n[1], n[2] * m);
        if (this.genre === 'prop') { this.C.push(c[0], c[1], c[2]); this.A.push(o.em || 0, o.tint || 0, o.rough ?? .7, o.metal || 0); }
      }
      for (let i = 0; i < I.length; i += 3) if (m > 0) this.I.push(b + I[i], b + I[i + 1], b + I[i + 2]); else this.I.push(b + I[i], b + I[i + 2], b + I[i + 1]);
    }
    // Ajoute une géométrie three ; miroir : 1 = la recopie de l'autre côté
    add(g, o = {}, miroir = 0) {
      const p = g.attributes.position, n = g.attributes.normal, P = [], N = [];
      for (let i = 0; i < p.count; i++) { P.push([p.getX(i), p.getY(i), p.getZ(i)]); N.push([n.getX(i), n.getY(i), n.getZ(i)]); }
      const I = g.index ? g.index.array : suite(p.count, i => i);
      this.poser(P, N, I, o); if (miroir) this.poser(P, N, I, o, -1);
    }
    // Reprend tous les triangles d'un autre tas du même genre
    joindre(t) { const b = this.P.length / 3; for (const k of ['P', 'N', 'C', 'A']) for (const v of t[k]) this[k].push(v); for (const i of t.I) this.I.push(b + i); }
    fin() {
      const g = new THREE.BufferGeometry(), n = this.P.length / 3, set = (k, a, d) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), d));
      set('position', this.P, 3); set('normal', this.N, 3);
      if (this.genre === 'prop') { set('color', this.C, 3); set('aux', this.A, 4); set('lim', new Float32Array(n * 4), 4); set('wind', new Float32Array(n), 1); }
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
    const jeu = o.jeu ?? (Cars.net ? 0 : .0032), /* Cars.net : version téléphone, joints dessinés par la matière (car-leger.js) */ maille = o.maille || .05, trous = (o.trous || []).map(t => t.pts ? t : { pts: t });
    const boucles = [preparer(o.contour, false, o.fin || .055, jeu), ...trous.map(t => preparer(t.pts, true, t.fin || o.fin || .03, t.pts.jeu ?? Math.min(jeu, .0022)))];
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
  const facettes = (r, n) => min(n, r < .006 ? 5 : r < .012 ? 7 : r < .025 ? 10 : r < .06 ? 18 : 32);
  const cyl = (r, h, n = 16, r2 = r, ouvert = false) => new THREE.CylinderGeometry(r2, r, h, facettes(r, n), 1, ouvert);
  const boite = (l, h, w, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  const tore = (R, r, n = 28, m = 8) => new THREE.TorusGeometry(R, r, min(m, r < .007 ? 4 : 8), min(n, R < .06 ? 18 : 28));
  const boule = (a, b, c, x = 0, y = 0, z = 0, n = 14, m = 10) => new THREE.SphereGeometry(1, max(a, b, c) < .015 ? 6 : max(a, b, c) < .05 ? min(n, 11) : n, max(a, b, c) < .015 ? 4 : max(a, b, c) < .05 ? min(m, 7) : m).applyMatrix4(new THREE.Matrix4().makeScale(a, b, c)).translate(x, y, z);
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
    C: '4606 0600 0040', M: '0006 0623 2346 4640', P: '0006 0646 4643 4303', U: '0600 0040 4046', X: '0046 0640', Y: '0623 4623 2320', W: '0600 0023 2340 4046',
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
  const { tan } = Math, ARC = .388, noir = { c: '#0b0c0f', rough: .32, metal: .1 }, mat = { c: '#101114', rough: .75 }, alu = { c: '#c9ced4', rough: .28, metal: 1 }, acier = { c: '#8d939b', rough: .35, metal: 1 }, joint = { c: '#08090b', rough: .55 };
  const CUIR = '#8f4a20', AMBRE = '#ffb14a', FEUR = '#ff4a12';
  const pt = (F, carte, a, b) => toucher(F, CARTES[carte].rayon(a, b));
  const angle = y => Math.asin((y - RAYON) / ARC) * 180 / PI; // angle de l'arche à la hauteur y
  const arcRoue = (cx, a0, a1, n = 18) => suite(n + 1, i => { const a = mix(a0, a1, i / n) * PI / 180; return pt(corps, 'cote', cx + ARC * cos(a), RAYON + ARC * sin(a)); });
  const A25 = angle(.25), A50 = angle(.5), A18 = angle(.185);
  // Contour complet à partir de sa moitié z > 0, dessinée du milieu bas au milieu haut
  const entier = P => [...P, ...P.slice().reverse().filter(p => abs(p[0]) > 1e-6).map(p => [-p[0], p[1], p[2]])];
  const entierD = P => [...P, ...P.slice().reverse().filter(p => abs(p[1]) > 1e-6).map(p => [p[0], -p[1], p[2]])];
  const inverse = g => { const h = g.clone(), n = h.attributes.normal, I = Array.from(h.index ? h.index.array : suite(n.count, i => i)); for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; h.setIndex(I); return h; };
  const vers = (carte, P) => P.map(CARTES[carte].vers);
  const retourne = P => P.map(q => [-q[0], q[1]]), retourneD = P => P.map(q => [q[0], -q[1]]);
  const ligneCapot = courbe([[.72, .7], [1.3, .69], [1.95, .64]]);
  const boutCapot = z => 2.13 - .16 * (abs(z) / .64) ** 2.4;
  const boutCoffre = z => -2.15 + .05 * (z / .62) ** 2;
  const ligneToit = courbe([[-1.78, .5], [-1.4, .53], [-.95, .53], [-.3, .54], [.13, .54], [.45, .595], [.72, .645]]);
  const baseVitre = z => .735 - .075 * (z / .64) ** 2, hautVitre = z => .115 - .035 * (z / .53) ** 2, hautLunette = z => -.99 + .04 * (z / .53) ** 2, baseLunette = z => -1.735 + .05 * (z / .5) ** 2;
  // contours dessinés sur le nez (angle, hauteur)
  const PHARE = arrondir([[.45, .588], [.6, .584], [.8, .606], [.868, .645], [.872, .715], [.66, .693], [.47, .65]], .012);
  const CALANDRE = arrondir(entier([[0, .553], [.35, .556], [.408, .59], [.43, .655], [.41, .69], [0, .702]]), .014);
  const BANDEAU = arrondir(entier([[0, .533], [.4, .536], [.62, .56], [.84, .586], [.9, .635], [.905, .735], [.68, .713], [.42, .712], [0, .722]]), .02);
  const BOUCHE = arrondir(entier([[0, .212], [.42, .212], [.52, .262], [.49, .39], [.44, .432], [0, .432]]), .03);
  const CONDUIT = arrondir([[.63, .25], [.87, .27], [.875, .43], [.72, .455], [.655, .4]], .022);
  // dessus : trou du compresseur, ouïes du capot
  const TROU = arrondir(entierD([[1.03, 0], [1.03, .2], [1.68, .2], [1.7, 0]]).filter((p, i, L) => p[1] !== 0 || i === 0 || i === 3), .05);
  const OUIE = arrondir([[1.12, .47], [1.56, .455], [1.5, .585], [1.18, .595]], .025);
  // vitres et détails du flanc
  const VITRE1 = arrondir([[.5, .944], [.06, 1.163], [-.2, 1.205], [-.585, 1.207], [-.62, .938]], .028), VITRE2 = arrondir([[-.715, .942], [-.69, 1.202], [-.98, 1.163], [-1.29, 1.035], [-1.41, .975]], .028);
  const POIGNEE = arrondir([[-.52, .765], [-.335, .755], [-.335, .793], [-.52, .803]], .012);
  const BRANCHIES = [0, 1, 2].map(k => arrondir([[.69 + k * .068, .47], [.725 + k * .068, .47], [.76 + k * .062, .66], [.725 + k * .062, .66]], .01));
  const ECOPE = arrondir([[-.7, .54], [-.84, .6], [-.905, .712], [-.71, .698]], .02);
  const REJET = arrondir([[.74, .3], [.84, .3], [.93, .5], [.8, .505]], .02);
  const TRAPPE = rond(-1.3, .868, .05, 20);
  // feux arrière : trois barres horizontales par côté, en escalier vers le centre
  const BARRES = [0, 1, 2].map(k => arrondir([[.25 + k * .075, .684 + k * .065], [.722 + k * .008, .684 + k * .065], [.732 + k * .008, .728 + k * .065], [.285 + k * .075, .728 + k * .065]], .01));

  function* carrosserie(A) {
    // trait dessiné dans une projection, découpé finement : deux panneaux voisins partagent exactement les mêmes points
    const p3 = (carte, L, n = 4) => L.flatMap((q, i) => i < L.length - 1 ? suite(n, k => pt(corps, carte, mix(q[0], L[i + 1][0], k / n), mix(q[1], L[i + 1][1], k / n))) : [pt(corps, carte, q[0], q[1])]);
    if (souffle()) yield; const capotCote = suite(13, i => { const x = mix(.72, 1.95, i / 12); return [x, ligneCapot(x)]; });
    const coin = pt(corps, 'dessus', 1.95, .64), couture = p3('nez', [CARTES.nez.vers(coin), [.83, .775], [.915, .73], [.985, .62], [1.04, .55], CARTES.nez.vers(arcRoue(ESSIEU, A50, A50, 1)[0])]).slice(0, -1);
    if (souffle()) yield; const pli = vers('flanc', [.0085, -.0125, -.002].flatMap(d => suite(98, i => { const x = -2 + i * .0406; return pt(corps, 'cote', x, ligneY(x) + d); })));
    const epaule = vers('flanc', [.737, .757, .795, .828].flatMap((z, k) => suite(64, i => pt(corps, 'dessus', -2.02 + i * .062 + k % 2 * .031, z)))), sculpte = vers('flanc', [.285, .32, .355, .39].flatMap(y => suite(40, i => pt(corps, 'cote', -.95 + i * .049, y)))), lignes = [pli, epaule, sculpte];
    if (souffle()) yield; const bosses = [.33, .355, .38, .4, .44].flatMap(z => suite(30, i => [.8 + i * .045, z])), creux = [.3, .33, .36, .39].flatMap(z => suite(12, i => [-1.72 - i * .035, z]));

    // capot bombé : trou du compresseur et ouïes d'extraction
    yield* panneau(A, corps, 'dessus', { contour: entierD([[.772, 0], [.764, .35], ...capotCote.map((q, i) => i ? q : [.727, ligneCapot(.727)]), ...suite(9, i => { const z = .64 * (1 - (i + 1) / 9); return [boutCapot(z), z]; })]), lignes: [bosses, retourneD(bosses)], maille: .05, seul: 1,
      trous: [{ pts: TROU, tunnel: [0, -.09, 0], c: '#15171b', metal: .5, rough: .4 }, ...[OUIE, retourneD(OUIE)].map(pts => ({ pts, tunnel: [-.03, -.07, 0] }))] });
    // auvent noir sous les essuie-glaces
    if (souffle()) yield; yield* panneau(A, corps, 'dessus', { tas: 'prop', mat, contour: entierD([[.56, 0], [.54, .3], [.5, .66], [.72, .7], [.758, .35], [.768, 0]]), sansBord: 1, d: -.012, seul: 1 });
    // aile avant et ses branchies
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('dessus', [[.6, .712], ...capotCote]), ...couture.slice(1), ...arcRoue(ESSIEU, A50, 180 - A25), ...p3('cote', [[.605, .25], [.605, .5]])]), lignes, trous: BRANCHIES.map(P => ({ pts: vers('flanc', p3('cote', P, 1).slice(0, -1)), tunnel: [.05, 0, -.05], fin: .02 })) });
    // porte, avec le creux de la poignée
    if (souffle()) yield; const bordPorte = [[-.635, .7], [-.64, .5], [-.59, .27], [-.57, .25]];
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('dessus', [[-.635, .712], [0, .72], [.6, .712]]), ...p3('cote', [[.605, .5], [.6, .275], [.585, .25], ...bordPorte.slice().reverse()])]), trous: [{ pts: vers('flanc', p3('cote', POIGNEE, 1).slice(0, -1)), tunnel: [0, 0, -.025], fin: .012 }], lignes });
    // aile arrière : écope d'air et trappe à essence
    if (souffle()) yield; const trappe = vers('flanc', p3('cote', TRAPPE, 1)), coinA = CARTES.queue.vers(pt(corps, 'dessus', boutCoffre(.62), .62)), coutH = p3('queue', [coinA, [.755, .905], [.785, .75], [.79, .585]]), coutB = p3('queue', [[.79, .585], [.9, .575], [1.03, .55], CARTES.queue.vers(arcRoue(-ESSIEU, 180 - A50, 180 - A50, 1)[0])]).slice(0, -1), coffreCote = suite(6, i => { const x = mix(-1.7, boutCoffre(.62), i / 5); return [x, .645 - .025 * i / 5]; });
    if (souffle()) yield; yield* panneau(A, corps, 'flanc', { contour: vers('flanc', [...p3('cote', bordPorte), ...arcRoue(-ESSIEU, A25, 180 - A50), ...coutB.slice().reverse(), ...coutH.slice(0, -1).reverse(), ...p3('dessus', [...coffreCote.slice(0, -1).reverse(), [-1.55, .665], [-1.2, .7], [-.8, .712], [-.635, .712]])]), lignes,
      trous: [{ pts: trappe, fin: .012 }, { pts: vers('flanc', p3('cote', ECOPE, 1).slice(0, -1)), tunnel: [-.1, 0, -.09], fin: .02 }] });
    if (souffle()) yield; if (!LEGER) yield* panneau(A, corps, 'flanc', { contour: trappe, fin: .012 });
    // bas de caisse
    yield* panneau(A, corps, 'flanc', { contour: vers('flanc', p3('cote', [[.945, .172], [.919, .25], [.5, .25], [-.4, .25], [-.919, .25], [-.945, .172]])), bord: .01 });
    // coffre
    yield* panneau(A, corps, 'dessus', { contour: entierD([...suite(11, i => [boutCoffre(.62 * i / 11), .62 * i / 11]), ...coffreCote.slice().reverse(), [-1.71, .35], [-1.71, 0]]), seul: 1, lignes: [creux, retourneD(creux)] });
    // pare-chocs avant : calandre et phares creusés en un seul bandeau, grande bouche, conduits de frein
    if (souffle()) yield; const prof = [-.1, 0, 0], arcAv = vers('nez', arcRoue(ESSIEU, A18, A50, 8)), front = [.735, .755, .775, .79].flatMap(y => suite(28, i => [-.75 + i * .0555, y]));
    yield* panneau(A, corps, 'nez', { contour: entier([[0, .185], [.5, .18], ...arcAv, ...vers('nez', couture).slice().reverse(), ...suite(9, i => { const z = .64 * (1 - (i + 1) / 9); return CARTES.nez.vers(pt(corps, 'dessus', boutCapot(z), z)); })]), seul: 1, maille: .045, lignes: [front],
      trous: [{ pts: BOUCHE, tunnel: prof }, { pts: CALANDRE, tunnel: [-.12, 0, 0], fin: .018 }, ...[CONDUIT, retourne(CONDUIT)].map(pts => ({ pts, tunnel: prof })), ...[PHARE, retourne(PHARE)].map(pts => ({ pts, tunnel: [-.12, -.002, 0], fin: .014 }))] });
    // face arrière et ses barres lumineuses en creux
    if (souffle()) yield; const haut = suite(12, i => { const z = .62 * (1 - i / 11); return CARTES.queue.vers(pt(corps, 'dessus', boutCoffre(z), z)); });
    yield* panneau(A, corps, 'queue', { contour: entier([[0, .585], ...vers('queue', coutH).reverse(), ...haut.slice(1)]), trous: Cars.net ? [] : BARRES.flatMap(P => [P, retourne(P)]).map(pts => ({ pts, tunnel: [.055, 0, 0], c: '#1b0506', rough: .3, fin: .02 })), seul: 1, lignes: [.88, .9, .92].map(y => suite(24, i => [-.66 + i * .057, y])) });
    // pare-chocs arrière
    if (souffle()) yield; const arcAr = vers('queue', arcRoue(-ESSIEU, 180 - A50, 180 - A18, 8)).reverse();
    yield* panneau(A, corps, 'queue', { contour: entier([[0, .345], [.44, .345], [.52, .31], [.58, .2], [.8, .18], ...arcAr, ...vers('queue', coutB).reverse(), [0, .585]]), seul: 1, maille: .038, fin: .034, trous: [{ pts: arrondir(entier([[0, .415], [.215, .415], [.215, .54], [0, .54]]), .015), tunnel: [.035, 0, 0], c: '#101216' }, ...[REJET, retourne(REJET)].map(pts => ({ pts, tunnel: [.08, 0, 0], fin: .025 }))] });

    /* pavillon */
    if (souffle()) yield; const revers = { c: '#1b1a1a', rough: .95 }, cR = p => pt(cabine, p[0], p[1], p[2]), rive = suite(34, i => { const x = mix(.7, -1.74, i / 33); return [x, ligneToit(x)]; });
    const bas = suite(12, i => cR(['cote', mix(-1.74, .7, i / 11), .88]));
    const fen = P => vers('montant', P.map(q => cR(['cote', ...q])));
    // rangées de points serrées le long du congé du toit, pour des reflets nets
    if (souffle()) yield; const filR = [.012, .034, .062].flatMap((d, k) => suite(52, i => { const x = mix(.66, -1.68, (i + k % 2 * .5) / 51), q = CARTES.montant.vers(cR(['dessus', x, ligneToit(x)])); return [x, q[1] - d]; }));
    yield* panneau(A, cabine, 'montant', { maille: .06, fin: .03, lignes: [filR], contour: vers('montant', [...rive.map(q => cR(['dessus', ...q])), ...bas]), trous: [VITRE1, VITRE2].map(P => ({ pts: fen(P), fin: .018 })), doublure: revers, bord: .02, sansFond: 1, epais: .02 });
    if (souffle()) yield; const riveToit = rive.filter(q => q[0] < hautVitre(.53) - .02 && q[0] > hautLunette(.52) + .02);
    yield* panneau(A, cabine, 'dessus', { contour: entierD([[hautVitre(0), 0], [hautVitre(.3), .3], [hautVitre(.53), ligneToit(hautVitre(.53))], ...riveToit, [hautLunette(.525), ligneToit(hautLunette(.525))], [hautLunette(.3), .3], [hautLunette(0), 0]]), doublure: revers, bord: .02, seul: 1, epais: .02 });
    // vitres
    if (souffle()) yield; const verre = { tas: 'verre', d: -.004, sansBord: 1, maille: .08, jeu: 0 }, coteV = (h, b) => rive.filter(q => q[0] < b - .02 && q[0] > h + .02);
    yield* panneau(A, cabine, 'dessus', { ...verre, seul: 1, contour: entierD([[baseVitre(0), 0], [baseVitre(.35), .35], [baseVitre(.635), .637], ...coteV(hautVitre(.53), baseVitre(.635)), [hautVitre(.53), ligneToit(.08)], [hautVitre(.3), .3], [hautVitre(0), 0]]) });
    if (souffle()) yield; yield* panneau(A, cabine, 'dessus', { ...verre, seul: 1, contour: entierD([[hautLunette(0), 0], [hautLunette(.3), .3], [hautLunette(.525), .53], ...coteV(baseLunette(.5), hautLunette(.525)), [baseLunette(.5), .503], [baseLunette(.3), .3], [baseLunette(0), 0]]) });
    for (const P of [VITRE1, VITRE2]) { if (souffle()) yield; yield* panneau(A, cabine, 'montant', { ...verre, contour: fen(P), ...(LEGER ? { d: .003 } : {}) }); }
    // bandes de course en relief léger, de part et d'autre du compresseur
    if (souffle()) yield; const ruban = (F, x0, x1, a, b, n, seul) => Decor.fini(panneau(A, F, 'dessus', { tas: 'accent', d: .003, jeu: 0, sansBord: 1, seul, maille: .045, contour: [...suite(n, i => [mix(x0(a), x1(a), i / (n - 1)), a]), ...suite(n, i => [mix(x1(b), x0(b), i / (n - 1)), b])] }));
    for (const [a, b] of Cars.net ? [] : LEGER ? [[.215, .32]] : [[.215, .305], [.317, .33]]) {
      if (souffle()) yield; ruban(corps, () => .78, z => boutCapot(z) - .006, a, b, 14); ruban(cabine, z => hautLunette(z) + .012, z => hautVitre(z) - .012, a, b, 12); ruban(corps, z => boutCoffre(z) + .012, () => -1.725, a, b, 6);
      if (!LEGER) yield* panneau(A, corps, 'nez', { tas: 'accent', d: .005, jeu: 0, sansBord: 1, maille: .016, fin: .02, contour: [...suite(6, i => { const z = mix(a, b, i / 5); const q = CARTES.nez.vers(pt(corps, 'dessus', boutCapot(z) + .007, z)); return q; }), ...suite(5, i => { const z = b, y = mix(.79, .728, i / 4); return [atan2(z, 1.055), y]; }), ...suite(5, i => { const y = mix(.728, .79, i / 4); return [atan2(a, 1.055), y]; })] });
    }
    if (souffle()) yield; if (LEGER) return;
    // joints en caoutchouc
    const trait3 = (carte, L, d = 0) => L.map(q => sur(cabine, carte, q[0], q[1], d));
    for (const P of [VITRE1, VITRE2]) A.prop.add(cordon(trait3('cote', P), .01, .004), joint, 1);
    A.prop.add(cordon(trait3('dessus', rive), Cars.net ? .008 : .0115, .005, false), joint, 1);
    if (souffle()) yield; for (const f of [hautVitre, hautLunette, baseVitre]) A.prop.add(cordon(trait3('dessus', suite(17, i => { const z = mix(-.53, .53, i / 16); return [f(z), z]; })), .011, .004, false), joint);
    // bande sérigraphiée noire en haut du pare-brise
    yield* panneau(A, cabine, 'dessus', { tas: 'prop', mat: { c: '#08090c', rough: .2 }, d: -.0025, sansBord: 1, jeu: 0, maille: .06, seul: 1, contour: entierD([[hautVitre(0) + .06, 0], [hautVitre(.53) + .055, .535], [hautVitre(.53), .535], [hautVitre(0), 0]]) });
  }

  /* ---------- lèvres d'aile, passages de roue, dessous ---------- */
  function* passages(A) {
    // profil de la lèvre : [rayon, part du bord (0 = tôle, 1 = bout), z du bout, avancée]
    const PR = [[.43, 0, 0, .001], [.429, 0, 0, .006], [.421, 0, 0, .009], [.41, .3, .962, .003], [.397, .85, .968, 0], [.384, 1, .97, 0], [.375, 1, .966, 0], [.371, 1, .956, 0], [.371, 1, .9, 0], [.376, 1, .8, 0]];
    if (souffle()) yield; for (const cx of [ESSIEU, -ESSIEU]) {
      if (souffle()) yield; const n = LEGER ? 8 : 26, a0 = A18 + 1, a1 = 179 - A18, R = suite(n + 1, i => {
        const a = mix(a0, a1, i / n) * PI / 180, bout = pas(0, .06, min(i, n - i) / n);
        return PR.map(([r, t, z, d]) => {
          const x = cx + r * cos(a), y = RAYON + r * sin(a), s = sur(corps, 'cote', x, min(y, dessus(x, .8) - .012), d);
          return t ? [mix(s.p[0], x, t), mix(s.p[1], y, t), mix(s.p[2], mix(min(z, s.p[2] + .008), z, mix(.5, 1, bout)), t)] : s.p;
        });
      });
      if (souffle()) yield; if (LEGER) { A.prop.add(anneaux(R.map(q => [q[0], q[4], q[7]]), { ferme: false, vers: [0, .4, 1] }), mat, 1); A.prop.add(new THREE.CircleGeometry(.46, 10).translate(cx, RAYON, .6), { c: '#060708', rough: 1 }, 1); continue; }
      A.carbone.add(anneaux(R, { ferme: false, vers: [0, .4, 1] }), {}, 1);
      for (const q of [R[0], R[n]]) A.carbone.add(anneaux([q.slice(0, 9), q.slice(0, 9).map(() => [q[8][0], q[8][1], q[8][2] - .06])], { ferme: false, vers: [0, -1, 0] }), {}, 1);
      if (souffle()) yield; const voute = suite(19, i => { const a = mix(-20, 200, i / 18) * PI / 180; return [[cx + .395 * cos(a), RAYON + .395 * sin(a), .92], [cx + .395 * cos(a), RAYON + .395 * sin(a), .46]]; });
      A.prop.add(anneaux(voute, { ferme: false, vers: [0, -1, 0] }), { c: '#0a0a0b', rough: .95 }, 1);
      A.prop.add(new THREE.CircleGeometry(.42, 28).translate(cx, RAYON, .47), { c: '#070708', rough: 1 }, 1);
    }
    if (souffle()) yield; if (LEGER) { A.prop.add(boite(4, .04, 1.2, 0, .17, 0), { c: '#0a0b0d', rough: .9 }); return; }
    const T = A.prop, sombre = { c: '#0c0c0e', rough: .9 };
    for (const [x0, x1, z0, z1] of [[-1.95, 2, 0, .48], [-.93, .93, .47, .84], [1.7, 1.95, .47, .76], [-2, -1.71, .47, .8]]) T.add(boite(x1 - x0, .02, z1 - z0, (x0 + x1) / 2, .172, (z0 + z1) / 2), sombre, 1);
    // longerons, carter, boîte, arbre de transmission, pont arrière et triangles
    if (souffle()) yield; T.add(Cars.round(2.6, .05, .07, 0, .155, .42, .01), { c: '#1d1e21', rough: .7, metal: .3 }, 1);
    T.add(Cars.round(.5, .07, .3, 1.35, .15, 0, .02), acier); for (let k = 0; k < 7; k++) T.add(boite(.012, .012, .28, 1.17 + k * .06, .112, 0), acier);
    T.add(anneaux([[1.08, .17, .06], [.9, .12, .055], [.5, .08, .045], [.3, .055, .04]].map(([x, a, b]) => section(x, .165, 0, a, b, 2.6)), { bouts: 1 }), { c: '#7e838a', rough: .45, metal: .9 });
    if (souffle()) yield; T.add(barre([.3, .165, 0], [-1.12, .19, 0], .034, 14), { c: '#aab0b6', rough: .3, metal: 1 }); for (const x of [.28, -1.1]) T.add(boule(.05, .05, .05, x, .17, 0), acier);
    T.add(boule(.15, .13, .15, -ESSIEU, .26, 0, 18, 12), { c: '#3a3c40', rough: .5, metal: .7 }); T.add(barre([-ESSIEU, .3, -.6], [-ESSIEU, .3, .6], .045, 12), { c: '#3a3c40', rough: .5, metal: .7 });
    if (souffle()) yield; for (const [a, b] of [[[ESSIEU, .22, .64], [1.12, .19, .3]], [[ESSIEU, .22, .64], [1.55, .19, .32]], [[-ESSIEU, .22, .62], [-.8, .19, .42]], [[-ESSIEU, .22, .62], [-1.1, .19, .2]]]) T.add(barre(a, b, .018, 8), acier, 1);
    T.add(Cars.round(.4, .06, .8, -1.82, .18, 0, .02), { c: '#17181a', rough: .6 });
  }

  /* ---------- optiques ---------- */
  function* phares(A) {
    const T = A.prop, recule = d => (x, y, z) => corps(x + d, y, z);
    if (LEGER) {
      const sombre = { tas: 'prop', mat: noir, d: .022, maille2: .1, seul: 1 }, ligne = (a, b, y, n) => suite(n, i => [mix(a, b, i / (n - 1)), y]);
      yield* panneau(A, corps, 'nez', { ...sombre, contour: [...ligne(-.84, .84, .56, 9), [.9, .635], [.905, .735], ...ligne(.68, -.68, .712, 7), [-.905, .735], [-.9, .635]] });
      if (souffle()) yield; yield* panneau(A, corps, 'nez', { ...sombre, contour: [...ligne(-.46, .46, .22, 7), [.52, .27], ...ligne(.45, -.45, .43, 7), [-.52, .27]] }); yield* panneau(A, corps, 'nez', { ...sombre, seul: 0, d: .03, contour: CONDUIT });
      yield* panneau(A, corps, 'nez', { tas: 'phare', d: .032, maille2: .1, contour: [[.47, .592], [.62, .592], [.8, .612], [.85, .645], [.85, .665], [.78, .635], [.62, .612], [.47, .61]] });
      if (souffle()) yield; yield* panneau(A, corps, 'queue', { ...sombre, contour: [...ligne(-.7, .7, .655, 7), [.755, .7], [.75, .88], ...ligne(.6, -.6, .885, 6), [-.75, .88], [-.755, .7]] });
      for (const P of BARRES) { if (souffle()) yield; yield* panneau(A, corps, 'queue', { tas: 'feu', d: .034, fin2: .12, contour: P }); }
      return;
    }
    // fond du bandeau, vitre fumée
    if (souffle()) yield; yield* panneau(A, recule(.115), 'nez', { tas: 'prop', mat: { c: '#0b0c0f', rough: .35, metal: .4 }, contour: arrondir([[.4, .56], [.88, .57], [.93, .63], [.93, .72], [.4, .71]], .01), sansBord: 1, jeu: 0 });
    yield* panneau(A, corps, 'nez', { tas: 'verre', contour: PHARE, d: -.002, sansBord: 1, jeu: .001, fin: .02 });
    if (souffle()) yield; const sNez = (s, y, d) => { const p = pt(corps, 'nez', s, y), n = unit([1, 0, tan(s) * .45]); return { p: plus(p, n, -d), n }; };
    const poseN = (g, s, y, d) => { const q = sNez(s, y, d); return orienter(g, q.p, q.n, [0, 1, 0]); }; // x de la pièce vers le haut, y vers l'avant
    yield* panneau(A, corps, 'nez', { tas: 'prop', mat: noir, d: Cars.net ? .014 : .005, jeu: 0, bord: .006, sansFond: 1, seul: 1, contour: BANDEAU, trous: [CALANDRE, PHARE, retourne(PHARE)] }); // masque noir d'une aile à l'autre
    // trois projecteurs carrés, chacun dans sa cuvette chromée
    if (souffle()) yield; const carre = (y, a, e = 5) => suite(20, k => { const t = (k + .5) / 20 * 2 * PI, c = cos(t), s = sin(t); return [a * sign(c) * abs(c) ** (2 / e), y, a * sign(s) * abs(s) ** (2 / e)]; });
    [[.545, .636, .0235], [.655, .643, .0235], [.76, .652, .0235]].forEach(([s, y, a]) => {
      T.add(poseN(anneaux([carre(.004, a * 1.22), carre(.012, a * 1.16), carre(.01, a * 1.02), carre(-.03, a * .62)], { ferme: true, vers: [0, 1, 0] }), s, y, .055), { c: '#d5dae0', rough: .14, metal: 1 }, 1);
      T.add(poseN(anneaux([carre(.004, a * 1.22), carre(-.05, a * 1.22)], {}), s, y, .055), { c: '#17191d', rough: .4, metal: .5 }, 1);
      A.phare.add(poseN(anneaux([carre(-.022, a * .74), carre(-.014, a * .6)], { bouts: 1 }), s, y, .055), {}, 1);
      A.verre.add(poseN(anneaux([carre(.006, a * 1.05), carre(.013, a * .7)], { bouts: 1 }), s, y, .052), {}, 1);
    });
    // signature : lame de lumière basse qui remonte en crochet vers l'aile
    if (souffle()) yield; const lame = [[.45, .607], [.52, .6], [.62, .6], [.72, .608], [.8, .62], [.838, .643], [.838, .678]].map(([s, y]) => sNez(s, y, .022).p);
    A.phare.add(tube(lame, .0038, 5, 18), {}, 1); T.add(tube(lame.map(p => [p[0] - .008, p[1] - .001, p[2]]), .0085, 5, 18), { c: '#1a1c20', rough: .3, metal: .7 }, 1);
    // sourcil : clignotant ambre et ailettes
    if (souffle()) yield; for (let k = 0; k < 9; k++) { if (souffle()) yield; const s = .5 + k * .036, q = sNez(s, .679 + (s - .5) * .03, .04); T.add(orienter(boite(.007, .03, .02), q.p, q.n, [0, 1, 0]), { c: '#ff8a1c', em: .5, rough: .3 }, 1); }

    // feux arrière : trois barres par côté
    yield* panneau(A, corps, 'queue', { tas: 'prop', mat: noir, d: Cars.net ? .018 : .004, jeu: 0, bord: .005, sansFond: 1, seul: 1, contour: arrondir(entier([[0, .655], [.705, .655], [.758, .69], [.752, .872], [.7, .888], [0, .888]]), .016), trous: Cars.net ? [] : BARRES.flatMap(P => [P, retourne(P)]) });
    if (souffle()) yield; for (const P of BARRES) {
      if (souffle()) yield; const c = [0, 1].map(j => P.reduce((s, q) => s + q[j], 0) / P.length), x0 = min(...P.map(q => q[0])) + .012, x1 = max(...P.map(q => q[0])) - .012, F = d => (x, y, z) => corps(x - d, y, z);
      if (Cars.net) { yield* panneau(A, F(-.03), 'queue', { tas: 'feu', contour: P, sansBord: 1, jeu: 0, maille: .1 }); continue; } // téléphone : barre pleine, à fleur
      yield* panneau(A, F(.045), 'queue', { tas: 'prop', mat: { c: '#3c0406', em: .2, rough: .35, metal: .2 }, contour: P, sansBord: 1, jeu: -.004, maille: .1 });
      if (souffle()) yield; yield* panneau(A, F(.02), 'queue', { tas: 'feu', contour: arrondir([[x0 + .012, c[1] - .011], [x1 - .006, c[1] - .011], [x1 - .002, c[1] + .011], [x0 + .026, c[1] + .011]], .006), sansBord: 1, jeu: 0, maille: .05 }); // ruban lumineux
      for (let k = 0; k < 11; k++) { if (souffle()) yield; const s = mix(x0 + .03, x1 - .01, k / 10), a = pt(corps, 'queue', s - .008, c[1] - .02), b = pt(corps, 'queue', s + .008, c[1] + .02); T.add(barre([a[0] + .014, a[1], a[2]], [b[0] + .014, b[1], b[2]], .003, 4), { c: '#7a0d10', em: .3, rough: .2 }, 1); }
      T.add(cordon(P.filter((_, i) => i % 6 !== 1 && i % 6 !== 4).flatMap((q, i, L) => { const n = L[(i + 1) % L.length], m = max(1, ceil(hypot(n[0] - q[0], n[1] - q[1]) / .06)); return suite(m, k => [mix(q[0], n[0], k / m), mix(q[1], n[1], k / m)]); }).map(q => sur(corps, 'queue', q[0], q[1], .003)), .0032, .003), { c: '#9aa0a7', rough: .2, metal: 1 }, 1);
    }
    // nom en relief au centre
    if (souffle()) yield; T.add(lettres('GHOSTLINE', .034, .0036, .006, (u, v, h) => { const p = pt(corps, 'queue', u / 1.05, .772 + v); return [p[0] - .004 - h, p[1], u]; }), { c: '#d9dde2', rough: .16, metal: 1 });
    for (const y of [.7, .714, .83, .844]) { if (souffle()) yield; T.add(tube(suite(9, i => { const s = mix(-.17, .17, i / 8), p = pt(corps, 'queue', s, y); return [p[0] - .006, p[1], p[2]]; }), .0028, 5, 12), { c: '#2a2d32', rough: .3, metal: .7 }); }
  }

  /* ---------- compresseur et moteur dans l'ouverture du capot ---------- */
  function* moteur(A) {
    const T = A.prop, brosse = { c: '#c4c9cf', rough: .3, metal: 1 }, poli = { c: '#e3e7eb', rough: .12, metal: 1 }, fonte = { c: '#2a2c30', rough: .6, metal: .5 }, rouge = { c: '#c8301a', rough: .3, metal: .35 };
    if (LEGER) { T.add(boite(.44, .16, .28, 1.33, .93, 0), brosse); T.add(anneaux([section(1.14, 1.05, 0, .1, .03, 4, 8), section(1.36, 1.06, 0, .14, .045, 4, 8), section(1.52, 1.065, 0, .15, .045, 4, 8)], { bouts: 1 }), alu); if (souffle()) yield; return; }
    T.add(boite(.74, .01, .5, 1.36, .66, 0), { c: '#08090b', rough: 1 });
    T.add(boite(.6, .16, .2, 1.34, .74, 0), fonte);
    for (const m of [1, -1]) { // couvre-culasses nervurés, bougies et faisceau
      if (souffle()) yield; const cc = g => g.rotateX(m * .5).translate(1.34, .79, m * .15);
      T.add(cc(Cars.round(.56, .06, .1, 0, 0, 0, .014)), rouge); for (let k = 0; k < 9; k++) T.add(cc(boite(.012, .008, .08, -.2 + k * .05, .033, 0)), brosse);
      for (const x of [-.24, .24]) T.add(cc(cyl(.008, .012, 8).translate(x, .034, 0)), poli);
      for (let k = 0; k < 4; k++) T.add(tube([[1.14 + k * .13, .76, m * .195], [1.15 + k * .13, .83, m * .19], [1.13 + k * .1, .845, m * .14]], .006, 6, 8), { c: '#ff7a1a', rough: .4 });
    }
    // carter du compresseur : corps nervuré, flasques boulonnés
    if (souffle()) yield; const corpsC = []; for (let k = 0; k <= 10; k++) { const x = 1.13 + k * .04; if (k) corpsC.push([x - .026, .108], [x - .022, .118], [x - .012, .118], [x - .008, .108]); }
    T.add(anneaux([[1.128, .108], ...corpsC, [1.532, .108]].map(([x, a]) => section(x, .905, 0, a + .012, a * .72, 3.2, 20)), { bouts: 1 }), brosse);
    if (souffle()) yield; for (const x of [1.122, 1.542]) { if (souffle()) yield; T.add(anneaux([section(x - .009, .905, 0, .136, .094, 3.4, 22), section(x + .009, .905, 0, .136, .094, 3.4, 22)], { bouts: 1 }), poli); for (let k = 0; k < 10; k++) { if (souffle()) yield; const a = k / 10 * 2 * PI + .3; T.add(cyl(.0055, .008, 6).rotateZ(PI / 2).translate(x + (x > 1.3 ? .012 : -.012), .905 + .08 * sin(a), .118 * cos(a)), acier); } }
    // poulies et courroie crantée
    const poulie = (x, y, r, l) => { T.add(cyl(r, l, 28).rotateZ(PI / 2).translate(x, y, 0), brosse); T.add(cyl(r * 1.1, .005, 28).rotateZ(PI / 2).translate(x + l / 2, y, 0), poli); T.add(cyl(r * 1.1, .005, 28).rotateZ(PI / 2).translate(x - l / 2, y, 0), poli); T.add(cyl(r * .4, .02, 16).rotateZ(PI / 2).translate(x + l / 2 + .006, y, 0), rouge); for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * PI; T.add(cyl(.005, .008, 6).rotateZ(PI / 2).translate(x + l / 2 + .005, y + r * .68 * sin(a), r * .68 * cos(a)), acier); } };
    if (souffle()) yield; poulie(1.6, .915, .058, .05); poulie(1.6, .72, .075, .05);
    const tourC = [...suite(12, i => { const a = PI * i / 11; return [.915 + .062 * sin(a), .062 * cos(a)]; }), ...suite(12, i => { const a = PI + PI * i / 11; return [.72 + .079 * sin(a), .079 * cos(a)]; })]; tourC.push(tourC[0]);
    T.add(anneaux(tourC.map(([y, z], i) => { const y0 = i < 12 || i === 24 ? .915 : .72, n = unit([0, y - y0, z]); return [[1.578, y, z], [1.622, y, z], [1.622, y + n[1] * .006, z + n[2] * .006], [1.578, y + n[1] * .006, z + n[2] * .006]]; })), { c: '#0b0b0c', rough: .85 });
    if (souffle()) yield; for (let k = 1; k < 23; k++) { const [y, z] = tourC[k]; T.add(boite(.046, .003, .003, 1.6, y, z), { c: '#1c1c1e', rough: .8 }); }
    // embase puis boîte à air à trois papillons, ouverte vers l'avant
    T.add(Cars.round(.36, .022, .24, 1.33, .99, 0, .006), poli); T.add(anneaux([section(1.17, 1.012, 0, .085, .014, 4), section(1.49, 1.012, 0, .115, .014, 4)], { bouts: 1 }), brosse);
    if (souffle()) yield; const S = [[1.12, 1.035, .05, .014], [1.15, 1.045, .09, .028], [1.22, 1.055, .12, .038], [1.34, 1.064, .142, .045], [1.45, 1.068, .152, .049], [1.535, 1.07, .156, .051]], bouche = 1.56;
    T.add(anneaux([...S.map(([x, y, a, b]) => section(x, y, 0, a, b, 4.2, 28)), section(bouche - .006, 1.07, 0, .16, .055, 4.2, 28), section(bouche, 1.07, 0, .158, .053, 4.2, 28), section(bouche - .002, 1.07, 0, .149, .044, 4.2, 28), section(1.47, 1.068, 0, .143, .04, 4.2, 28)], {}), { c: '#d3d8dd', rough: .2, metal: 1 });
    if (souffle()) yield; T.add(anneaux([section(1.12, 1.035, 0, .05, .014, 4.2, 28), section(1.119, 1.035, 0, .02, .006, 4.2, 28)], { bouts: 1 }), brosse);
    T.add(boite(.006, .088, .29, 1.475, 1.068, 0), { c: '#090a0b', rough: .8 });
    for (const z of [-.096, 0, .096]) { if (souffle()) yield; T.add(tore(.036, .005, 22, 6).rotateY(PI / 2).translate(1.505, 1.069, z), poli); T.add(cyl(.034, .003, 22).rotateZ(PI / 2 - .5).translate(1.505, 1.069, z), { c: '#e0a13a', rough: .25, metal: 1 }); for (const d of [-.014, .014]) T.add(boule(.003, .003, .003, 1.514, 1.07, z + d, 5, 3), acier); }
    T.add(barre([1.506, 1.069, -.147], [1.506, 1.069, .147], .0035, 6), acier);
    if (souffle()) yield; for (const m of [1, -1]) { // nervures du dessus, tringlerie, durites
      if (souffle()) yield; for (const z of [.035, .085]) { if (souffle()) yield; T.add(anneaux(S.slice(1).map(([x, y, a, b]) => { const w = z * a / .152, t = y + b * (1 - (w / a) ** 4.2) ** (1 / 4.2); return [[x, t - .003, m * w - .004], [x, t + .005, m * w - .0025], [x, t + .005, m * w + .0025], [x, t - .003, m * w + .004]]; }), { bouts: 1 }), brosse); }
      T.add(tube([[1.5, 1.0, m * .16], [1.4, .985, m * .175], [1.2, .95, m * .17], [1.1, .86, m * .16]], .009, 8, 16), { c: '#8f959c', rough: .35, metal: .9 }); if (souffle()) yield; for (const [x, y, z] of [[1.47, .995, .165], [1.22, .955, .171]]) T.add(boule(.013, .013, .013, x, y, m * z, 8, 6), { c: '#2a56e8', rough: .3, metal: .7 });
      T.add(barre([1.18, .99, m * .115], [1.18, 1.03, m * .1], .005, 6), poli);
    }
    T.add(barre([1.506, 1.069, -.165], [1.506, 1.03, -.165], .004, 6), poli); T.add(barre([1.506, 1.03, -.165], [1.24, 1.01, -.15], .003, 6), poli); for (const z of [-1, 1]) T.add(cyl(.009, .012, 10).rotateX(PI / 2).translate(1.506, 1.069, z * .162), poli);
  }

  /* ---------- grilles, plaques et accessoires ---------- */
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
    A.prop.add(Cars.ext(Cars.poly(arrondir([[-larg / 2, -haut / 2], [larg / 2, -haut / 2], [larg / 2, haut / 2], [-larg / 2, haut / 2]], .012)), .01, .002).rotateY(sens * PI / 2).translate(...p), { c: '#f0c26a', rough: .4 });
    const pl = (u, v, h) => [p[0] + sens * (.005 + h), p[1] + v, p[2] - sens * u];
    A.prop.add(lettres('GL 808', haut * .46, .0045, .003, (u, v, h) => pl(u, v - haut * .09, h)), { c: '#4a1d10', rough: .5 });
    A.prop.add(lettres('CANYON', haut * .15, .0016, .002, (u, v, h) => pl(u, v + haut * .35, h)), { c: '#b8371a', rough: .5 });
    for (const q of [-1, 1]) A.prop.add(orienter(cyl(.006, .004, 8), pl(q * larg * .4, haut * .36, .001), [sens, 0, 0]), alu);
  };
  const profilAile = (c, e, cam) => { const h = [], b = []; for (let k = 0; k <= 10; k++) { const t = k / 10, m = -cam * c * 4 * t * (1 - t), q = e * 2.6 * (.95 * Math.sqrt(t) - .78 * t - .17 * t * t) + .0012; h.push([c * (.5 - t), m + q]); b.unshift([c * (.5 - t), m - q * .55]); } return [...h, ...b]; };

  // Béquet en queue de canard, moulé dans le bord du coffre
  function* bequet(A) {
    const n = LEGER ? 7 : 31;
    A.paint.add(anneaux(suite(n, i => {
      const z = mix(-.79, .79, i / (n - 1)), a = abs(z), x = boutCoffre(min(a, .62)) + .05 * pas(.62, .79, a), k = 1 - .85 * pas(.6, .79, a), y = X => dessus(X, a);
      return [[x + .17, y(x + .17) - .006, z], [x + .11, y(x + .11) + .008 * k, z], [x + .04, y(x + .04) + .032 * k, z], [x - .03, y(x) + .068 * k, z], [x - .062, y(x) + .085 * k, z], [x - .071, y(x) + .083 * k, z], [x - .068, y(x) + .072 * k, z], [x - .035, y(x) + .03 * k, z], [x - .012, y(x) - .02, z], [x + .03, y(x) - .035, z]];
    }), { bouts: 1 }), {});
    if (souffle()) yield; if (LEGER) return;
    A.carbone.add(anneaux(suite(31, i => { const z = mix(-.6, .6, i / 30), a = abs(z), x = boutCoffre(a) - .062, y = dessus(x + .06, a) + .085; return [[x + .03, y - .012, z], [x + .012, y + .006, z], [x - .022, y + .02, z], [x - .026, y + .017, z], [x - .01, y - .002, z]]; }), { bouts: 1 }));
    if (souffle()) yield; A.feu.add(tube(suite(9, i => { const z = mix(-.2, .2, i / 8); return [boutCoffre(z) - .049, dessus(-2.13, abs(z)) + .048, z]; }), .005, 5, 12));
  }

  function* facades(A) {
    const T = A.prop, brut = { c: '#0f1012', rough: .62 }, surNez = d => (a, b) => { const p = pt(corps, 'nez', a, b); return [p[0] - d, p[1], p[2]]; }, grille = { c: '#26282c', rough: .35, metal: .8 };
    // radiateur derrière la bouche
    const xE = 2.05, zE = .5; T.add(boite(.05, .25, zE * 2, xE - .045, .32, 0), { c: '#4b4e54', rough: .6, metal: .8 });
    if (souffle()) yield; for (let k = 0; k < 9; k++) T.add(boite(.03, .012, zE * 2, xE - .012, .22 + k * .025, 0), { c: '#5d6269', rough: .45, metal: .8 });
    for (let k = 0; k < 8; k++) for (let i = 0; i < 32; i++) { if (souffle()) yield; T.add(new THREE.PlaneGeometry(.022, .0135).rotateY(PI / 2 + (i % 2 ? .75 : -.75)).translate(xE - .012, .2325 + k * .025, -zE + .015 + i * .0313), { c: '#4e5258', rough: .5, metal: .8 }); }
    if (souffle()) yield; yield* panneau(A, (x, y, z) => corps(x + .2, y, z), 'nez', { tas: 'prop', mat: { c: '#050506', rough: 1 }, contour: entier([[0, .18], [.62, .18], [.62, .47], [0, .47]]), jeu: 0, sansBord: 1, seul: 1 });
    // bouche : lames horizontales et montants ; calandre : nid d'abeille et jonc
    for (const y of [.262, .312, .362, .408]) { if (souffle()) yield; const l = y > .4 ? .455 : y < .27 ? .5 : .485; T.add(anneaux(suite(11, i => { const s = mix(-l, l, i / 10), p = surNez(.03)(s, y); return [[p[0] + .014, p[1] - .001, p[2]], [p[0] + .01, p[1] + .005, p[2]], [p[0] - .03, p[1] + .009, p[2]], [p[0] - .03, p[1] + .003, p[2]]]; }), { bouts: 1 }), { c: '#1b1d20', rough: .35, metal: .4 }); }
    if (souffle()) yield; treillis(T, CALANDRE, .03, .0021, (a, b, d) => surNez(.034 + d * .002)(a, b), grille); treillis(T, CONDUIT, .026, .0018, surNez(.024), grille, 1);
    yield* panneau(A, (x, y, z) => corps(x + .1, y, z), 'nez', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: CALANDRE, jeu: -.02, sansBord: 1, seul: 1 }); yield* panneau(A, (x, y, z) => corps(x + .095, y, z), 'nez', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: CONDUIT, jeu: -.02, sansBord: 1 });
    if (souffle()) yield; T.add(cordon(CALANDRE.map(q => sur(corps, 'nez', q[0], q[1], .001)), .0045, .004), { c: '#8e949b', rough: .18, metal: 1 }); T.add(cordon(PHARE.map(q => sur(corps, 'nez', q[0], q[1], .001)), .0035, .003), noir, 1);
    // feux additionnels ronds dans la calandre, dans l'esprit rallye du désert
    for (const s of [.225]) { if (souffle()) yield; const p = surNez(.012)(s, .627), pose = g => orienter(g, p, [1, 0, .06]); T.add(pose(cyl(.053, .05, 26, .046).translate(0, -.03, 0)), { c: '#15171a', rough: .4, metal: .4 }, 1); T.add(pose(inverse(new THREE.LatheGeometry([[.008, -.022], [.025, -.018], [.042, -.004], [.047, .004]].map(q => new THREE.Vector2(...q)), 24))), { c: '#f0d9a0', rough: .12, metal: 1 }, 1); if (souffle()) yield; T.add(pose(tore(.05, .0045, 26, 6).rotateX(PI / 2).translate(0, .004, 0)), { c: '#d9dde2', rough: .15, metal: 1 }, 1); A.phare.add(pose(boule(.017, .008, .017, 0, -.01, 0, 12, 6)), {}, 1); A.verre.add(pose(new THREE.SphereGeometry(.07, 20, 4, 0, 2 * PI, 0, .74).translate(0, -.047, 0)), {}, 1); for (let k = -2; k < 3; k++) T.add(pose(boite(.0018, .002, .09, k * .017, .006, 0)), { c: '#20242a', rough: .5 }, 1); }
    // emblème : chevron stylisé au centre
    if (souffle()) yield; { const p = surNez(-.004)(0, .627), ch = (o, c, e) => T.add(plaque([[-.052, .03 - o], [-.034, .03 - o], [0, -.012 - o], [.034, .03 - o], [.052, .03 - o], [0, -.034 - o]], e, .002).rotateY(PI / 2).translate(p[0] - .012, p[1] + .006, 0), c); ch(0, { c: '#e3e7eb', rough: .14, metal: 1 }, .014); ch(-.02, { c: '#ff4a12', rough: .3, metal: .4 }, .01); if (souffle()) yield; T.add(boite(.03, .012, .05, p[0] - .035, p[1], 0), noir); }
    { const p = pt(corps, 'nez', 0, .495); plaqueImmat(A, [p[0] + .01, .492, 0], 1, .3, .085); } { const p = pt(corps, 'queue', 0, .475); T.add(boite(.008, .15, .46, p[0] + (Cars.net ? .026 : .034), .4775, 0), mat); plaqueImmat(A, [p[0] + .02, .47, 0], -1, .33, .105); for (const m of [1, -1]) T.add(boite(.018, .008, .05, p[0] + .014, .533, m * .09), { c: '#fff6e0', em: 1.6 }); }

    // lame avant, dérives et tirants
    if (souffle()) yield; const bordNez = (s, d) => { const p = pt(corps, 'nez', s, .2), k = [cos(s) * .8 + .2, sin(s)]; return [p[0] + k[0] * d, p[2] + k[1] * d * .8]; };
    const demi = [...suite(15, i => bordNez(i / 14 * .97, .07 - .015 * i / 14)), [1.72, .945], [1.68, .85], [1.68, .1], [1.68, 0]];
    T.add(plaque([...demi, ...demi.slice(1, -1).reverse().map(q => [q[0], -q[1]])], .016, .004).rotateX(PI / 2).translate(0, .165, 0), brut);
    if (souffle()) yield; A.accent.add(tube([...demi.slice(0, 15).reverse().map(q => [q[0] + .001, .165, -q[1]]), ...demi.slice(1, 15).map(q => [q[0] + .001, .165, q[1]])], .0055, 5, 36));
    for (const s of [.24, .5]) { if (souffle()) yield; const a = pt(corps, 'nez', s, .3), b = bordNez(s, .05); T.add(barre([a[0] - .004, .3, a[2]], [b[0], .172, b[1]], .0045, 8), alu, 1); for (const q of [[a[0], .3, a[2]], [b[0], .174, b[1]]]) T.add(boule(.009, .009, .009, ...q, 6, 4), { c: FEUR, rough: .3, metal: .7 }, 1); }
    A.carbone.add(plaque([[-.15, 0], [.13, 0], [.1, .06], [-.1, .13], [-.15, .12]], .009, .002).rotateY(.42).translate(1.85, .16, .885), {}, 1);

    // jupes latérales et échappements latéraux sous la porte
    if (souffle()) yield; T.add(plaque([[-.9, .8], [.9, .8], [.92, .93], [.84, .945], [-.82, .945], [-.92, .93]], .012, .003).rotateX(PI / 2).translate(0, .15, 0), brut, 1);
    const inox = { c: '#b9b3ab', rough: .24, metal: 1 }, bleui = { c: '#8a6f8c', rough: .24, metal: 1 }, Y = .212, Z = .898;
    const ligne = [[.92, .24, .8], [.86, .225, .86], [.78, Y, Z], [.4, Y, Z], [-.4, Y, Z], [-.7, Y, Z + .005], [-.8, Y + .002, Z + .022], [-.855, Y + .004, Z + .04]];
    if (souffle()) yield; T.add(tube(ligne, .038, 12, 24), inox, 1); T.add(tube([[-.62, Y, Z + .002], [-.7, Y, Z + .005], [-.76, Y + .001, Z + .014]], .0388, 14, 8), bleui, 1);
    { const e = unit([-.8, .02, .32]), bout = [-.86, Y + .004, Z + .042], P = [[.036, -.05], [.036, .02], [.04, .034], [.045, .034], [.046, .025], [.042, -.05]].map(q => new THREE.Vector2(...q)); if (souffle()) yield; const g = orienter(new THREE.LatheGeometry(P, 20), bout, e); T.add(inverse(g), { c: '#cfd3d8', rough: .16, metal: 1 }, 1); T.add(g, { c: '#2a2524', rough: .7, metal: .5 }, 1); T.add(orienter(new THREE.CircleGeometry(.037, 18).rotateX(-PI / 2), plus(bout, e, -.03), e), { c: '#050505', rough: 1 }, 1); }
    if (souffle()) yield; { // bouclier thermique ajouré
      const Dx = [-.56, .66], trou = Cars.poly(arrondir([[Dx[0], -.05], [Dx[1], -.05], [Dx[1] - .03, .05], [Dx[0] + .03, .05]], .02, 3));
      for (let k = 0; k < 15; k++) { if (souffle()) yield; const x = Dx[0] + .09 + k * .074, h = new THREE.Path(); [[-.021, -.026], [.009, -.026], [.021, .026], [-.009, .026]].reverse().forEach(([a, b], i) => i ? h.lineTo(x + a, b) : h.moveTo(x + a, b)); trou.holes.push(h); }
      const g = new THREE.ExtrudeGeometry(trou, { depth: .003, bevelEnabled: false, steps: 1 }), a = g.attributes.position; // enroulé autour du tube
      if (souffle()) yield; for (let i = 0; i < a.count; i++) { const t = a.getY(i) / .047, r = .047 + a.getZ(i); a.setXYZ(i, a.getX(i), Y + r * sin(t), Z + r * cos(t)); } g.computeVertexNormals(); T.add(g, { c: '#2b2d31', rough: .35, metal: .8 }, 1);
      for (const x of [-.5, .05, .6]) T.add(tore(.0425, .005, 16, 4).rotateY(PI / 2).translate(x, Y, Z), alu, 1);
      if (souffle()) yield; for (const x of [.86, .8]) T.add(tore(.04, .005, 20, 5).rotateY(PI / 2 - .7).translate(x, x > .82 ? .224 : .214, x > .82 ? .86 : .888), alu, 1);
    }

    // diffuseur
    A.carbone.add(anneaux(suite(9, i => { const t = i / 8, x = mix(-1.74, -2.24, t), y = .17 + .15 * t ** 1.5; return [[x, y + .012, -.52], [x, y + .012, .52], [x, y, .52], [x, y, -.52]]; }), { bouts: 1 }));
    if (souffle()) yield; for (let k = -3; k <= 3; k++) A.carbone.add(plaque([[-1.78, .17], [-1.92, .14], [-2.23, .15], [-2.27, .19], [-2.25, .32]], .008, .002).translate(0, 0, k * .155));
    T.add(boite(.2, .18, 1.5, -2.0, .275, 0), { c: '#0a0b0d', rough: .9 });
    T.add(Cars.round(.02, .03, .09, -2.262, .31, 0, .006), { c: '#7a0c10', em: .5, rough: .25 });

    // ouïes du pare-chocs arrière : lamelles, catadioptre, feux de recul dans le diffuseur
    if (souffle()) yield; for (let k = 0; k < 5; k++) { if (souffle()) yield; const y = .325 + k * .038, d = (y - .3) * .4, a = pt(corps, 'queue', .75 + d, y), b = pt(corps, 'queue', .845 + d, y); T.add(barre([a[0] + .02, a[1], a[2]], [b[0] + .02, b[1], b[2]], .006, 5), noir, 1); }
    yield* panneau(A, (x, y, z) => corps(x - .078, y, z), 'queue', { tas: 'prop', mat: { c: '#050507', rough: 1 }, contour: REJET, jeu: -.02, sansBord: 1 });
    if (souffle()) yield; { const p = pt(corps, 'queue', .43, .4); T.add(Cars.round(.012, .022, .16, p[0] - .001, .4, p[2], .004).rotateY(0), { c: '#9a9ea4', rough: .2, tint: 5 }, 1); }
    // crochets de remorquage
    for (const [x, z, y, n] of Cars.net ? [] : [[2.27, .56, .2, 1], [-2.3, .5, .25, -1]]) { if (souffle()) yield; T.add(tore(.03, .008, 24, 8).translate(x, y, z), { c: FEUR, rough: .35, metal: .3 }); T.add(boite(.12, .014, .022, x - n * .085, y, z), { c: FEUR, rough: .35, metal: .3 }); }

    // ouïes du capot : lamelles et chaleur du moteur dessous
    for (let k = 0; k < 6; k++) { if (souffle()) yield; A.paint.add(plaque([[-.028, -.016], [.02, .004], [.022, .01], [-.029, -.009]], .126, .001).translate(1.18 + k * .064, dessus(1.18 + k * .064, .52) - .01, .525), {}, 1); }
    if (souffle()) yield; T.add(boite(.46, .01, .2, 1.34, .76, .52), { c: '#08090b', rough: 1 }, 1);
    // attaches de capot
    { const s = sur(corps, 'dessus', 2.0, .47); T.add(orienter(cyl(.021, .004, 20), plus(s.p, s.n, .001), s.n), { c: '#1b1e23', rough: .4, metal: .6 }, 1); T.add(orienter(cyl(.006, .03, 10), plus(s.p, s.n, .012), s.n), alu, 1); T.add(barre(plus(plus(s.p, s.n, .017), [0, 0, 1], -.022), plus(plus(s.p, s.n, .017), [0, 0, 1], .022), .0025, 6), { c: FEUR, rough: .3, metal: .6 }, 1); }

    // poignées, trappe à carburant façon course, fonds des branchies et de l'écope
    if (souffle()) yield; { const a = pt(corps, 'cote', -.5, .786), b = pt(corps, 'cote', -.355, .776); T.add(boite(.2, .06, .004, -.43, .78, a[2] - .026), { c: '#08090b', rough: .8 }, 1); T.add(sangle([[a[0] - .012, a[1], a[2] - .004], [a[0] + .03, .785, a[2] + .008], [b[0] - .03, .779, b[2] + .008], [b[0] + .012, b[1], b[2] - .004]], .01, .004, [0, 1, 0]), { c: '#cfd3d8', rough: .2, metal: 1 }, 1); }
    if (souffle()) yield; { const s = sur(corps, 'cote', -1.3, .868); T.add(orienter(tore(.046, .005, 22, 5).rotateX(PI / 2), s.p, s.n), { c: '#cfd3d8', rough: .2, metal: 1 }, 1); T.add(orienter(cyl(.022, .012, 18, .018), plus(s.p, s.n, .004), s.n), alu, 1); for (let k = 0; k < 6; k++) { if (souffle()) yield; const a = k / 6 * 2 * PI, q = sur(corps, 'cote', -1.3 + .034 * cos(a), .868 + .034 * sin(a)); T.add(orienter(boule(.005, .003, .005, 0, 0, 0, 8, 4), q.p, q.n), acier, 1); } }
    for (let k = 0; k < 3; k++) { const p = pt(corps, 'cote', .71 + k * .066, .565); T.add(orienter(boite(.004, .2, .03), [p[0] + .02, p[1], p[2] - .03], [.45, .9, 0], [1, 0, .6]), noir, 1); }
    if (souffle()) yield; for (let k = 0; k < 4; k++) { if (souffle()) yield; const y = .59 + k * .033, p = pt(corps, 'cote', -.8, y); T.add(sangle([[-.71, y, p[2] - .012], [-.8, y + .006, p[2] - .022], [-.9, y + .014, p[2] - .016]], .012, .002, [.5, 0, .8]), { c: '#1b1d20', rough: .35, metal: .5 }, 1); }
    // cylindrée en relief sur l'aile
    T.add(lettres('V8', .05, .0055, .005, (u, v, h) => { const p = pt(corps, 'cote', .795 + u + v * .25, .765 + v); return [p[0], p[1], p[2] + h]; }), { c: '#e3e7eb', rough: .14, metal: 1 }); T.add(lettres('V8', .05, .0055, .005, (u, v, h) => { const p = pt(corps, 'cote', .795 - u + v * .25, .765 + v); return [p[0], p[1], -p[2] - h]; }), { c: '#e3e7eb', rough: .14, metal: 1 });

    // rétroviseurs
    if (souffle()) yield; { const cz = .935, cy = .985, x = .42, R = [[-.05, .066, .038], [-.045, .086, .05], [-.02, .094, .056], [.02, .084, .05], [.055, .05, .034], [.072, .016, .012]].map(([d, a, b]) => section(x + d, cy, cz + d * .1, a, b, 3.6, 18)); A.accent.add(anneaux(R, { bouts: 1 }), {}, 1);
      T.add(anneaux([section(x - .048, cy, cz, .077, .042, 3.6, 18), section(x - .054, cy, cz, .079, .044, 3.6, 18), section(x - .055, cy, cz, .071, .037, 3.6, 18), section(x - .046, cy, cz, .069, .035, 3.6, 18)]), noir, 1);
      if (souffle()) yield; const G = section(x - .049, cy, cz, .071, .037, 3.6, 18).reverse(); A.miroir.add(anneaux([G, G.map(p => [p[0] + .002, cy, cz])], { ferme: true, vers: [-1, 0, 0] }), {}, 1);
      const a = pt(corps, 'dessus', .44, .78); T.add(anneaux([[.45, a[1] - .01, .775, .012, .034], [.435, .93, .81, .01, .028], [.425, .965, .87, .012, .026]].map(([X, y, z, h, l]) => suite(12, k => { const t = k / 12 * 2 * PI; return [X + l * cos(t), y + h * sin(t) * .6, z + h * sin(t) * -.8]; })), { bouts: 1 }), noir, 1);
      if (souffle()) yield; T.add(boite(.008, .008, .075, x + .052, cy, cz + .012), { c: '#ff8a1c', em: .5 }, 1); }

    // essuie-glaces
    for (const [z0, z1, x1] of [[-.14, -.5, .57], [.44, .02, .56]]) { if (souffle()) yield; const a = pt(corps, 'dessus', .725, z0), s = sur(cabine, 'dessus', x1, z1, .016), m = sur(cabine, 'dessus', .65, mix(z0, z1, .25), .024); T.add(orienter(cyl(.014, .03, 12), [a[0], a[1] + .008, a[2]], [0, 1, 0]), noir); T.add(tube([[a[0], a[1] + .02, a[2]], m.p, s.p], .0055, 6, 12), noir);
      const B = suite(9, i => { const t = i / 8 - .5; return sur(cabine, 'dessus', x1 + .035 + t * .05 - .12 * t * t, z1 + .06 + t * .46, .007); }); if (souffle()) yield; T.add(tube(B.map(q => q.p), .0045, 5, 14), joint); T.add(tube(B.filter((_, i) => i % 4 === 0).map(q => plus(q.p, q.n, .009)), .0032, 5, 8), noir); }

    // persiennes sur la lunette, ailettes sur les petites vitres
    if (Cars.net) { // téléphone : une seule nappe en marches d'escalier, sans fentes qui scintillent
      const L = []; for (let k = 0; k < 7; k++) { const x = -1.06 - k * .093; for (const [dx, h] of [[0, .012], [-.088, .036]]) L.push(suite(9, i => { const l = ligneToit(x - .04) - .02, a = sur(cabine, 'dessus', x + dx, mix(-l, l, i / 8), h); return a.p; })); }
      T.add(anneaux(L, { ferme: false, vers: [-.4, 1, 0] }), brut);
      const F = []; for (let k = 4; k >= 0; k--) { const y = .972 + k * .046, x0 = -.722 + (y - .942) * .07, x1 = [-1.4, -1.3, -1.19, -1.07, -.955][k]; for (const [dy, h] of [[.016, .004], [-.026, .026]]) F.push(suite(6, i => sur(cabine, 'cote', mix(x0, x1, i / 5), y + dy, h).p)); }
      T.add(anneaux(F, { ferme: false, vers: [0, .3, 1] }), brut, 1);
    }
    for (let k = 0; k < (Cars.net ? 0 : 7); k++) { if (souffle()) yield; const x = -1.06 - k * .093, l = ligneToit(x - .04) - .035; T.add(anneaux(suite(15, i => { const z = mix(-l, l, i / 14), a = sur(cabine, 'dessus', x, z, .01), b = sur(cabine, 'dessus', x - .095, z, .034); return [plus(a.p, a.n, .004), plus(b.p, b.n, .003), plus(b.p, b.n, -.003), plus(b.p, [1, .4, 0], .012), plus(a.p, a.n, -.004)]; }), { bouts: 1 }), brut); }
    if (souffle()) yield; for (const m of Cars.net ? [] : [1, -1]) for (const z of [.2, .44]) { if (souffle()) yield; T.add(sangle(suite(6, i => { const x = mix(-1.02, -1.72, i / 5), q = sur(cabine, 'dessus', x, m * min(z, ligneToit(x) - .05), .012); return q.p; }), .009, .007, [0, 0, 1]), brut); }
    for (let k = 0; k < (Cars.net ? 0 : 5); k++) { // ailettes horizontales, de plus en plus courtes vers le haut
      if (souffle()) yield; const y = .972 + k * .046, x0 = -.722 + (y - .942) * .07, x1 = [-1.4, -1.3, -1.19, -1.07, -.955][k];
      T.add(anneaux(suite(8, i => { const x = mix(x0, x1, i / 7), a = sur(cabine, 'cote', x, y + .012, .003), b = sur(cabine, 'cote', x - .006, y - .026, .024); return [plus(a.p, a.n, .003), plus(b.p, b.n, .003), plus(b.p, b.n, -.003), plus(a.p, a.n, -.004)]; }), { bouts: 1 }), brut, 1);
    }

    // antenne sur le toit
    if (souffle()) yield; { const s = sur(cabine, 'dessus', -.9, 0); T.add(boule(.05, .02, .016, s.p[0], s.p[1], 0), noir); T.add(boule(.03, .022, .006, s.p[0] - .02, s.p[1] + .012, 0), noir); }
  }

  /* ---------- habitacle ---------- */
  const VOLANT = [.06, .828, PILOTE], INCLINE = -.32, RV = .172;
  // Cadran à fond crème, aiguille orange, tourné vers le pilote (-x) et incliné de `inc`
  function cadran(tas, c, r, aiguille, inc, rougeDes = 10) {
    const pose = g => g.rotateY(-PI / 2).rotateZ(-inc).translate(...c), n = 13;
    tas.add(pose(cyl(r * 1.08, .03, 18, r * 1.08, true).rotateX(PI / 2).translate(0, 0, -.017)), { c: '#101114', rough: .5 });
    tas.add(pose(new THREE.CircleGeometry(r, 26)), { c: '#f1e2c0', em: .22, rough: .6 });
    tas.add(pose(tore(r * 1.03, r * .08, r > .05 ? 24 : 16, 5)), { c: '#d3d8dd', rough: .16, metal: 1 });
    for (let k = 0; k < n; k++) { const a = mix(225, -45, k / (n - 1)) * PI / 180, g = k % 2 ? .12 : .2; tas.add(pose(new THREE.PlaneGeometry(r * g, r * (k % 2 ? .035 : .06)).translate(r * (.92 - g / 2), 0, .001).rotateZ(a)), { c: k > rougeDes ? '#d3200c' : '#16120e', em: k > rougeDes ? .5 : 0, rough: .7 }); }
    if (r > .05) for (let k = 0; k < 7; k++) { const a = mix(225, -45, k / 6) * PI / 180; tas.add(pose(lettres('' + k, r * .15, r * .013, .0008, (u, v, h) => [u + r * .58 * cos(a) + r * .02, v + r * .58 * sin(a), .001 + h])), { c: '#16120e', rough: .7 }); }
    tas.add(pose(Cars.box(r * .85, r * .055, .002, r * .3, 0, .005).rotateZ(aiguille)), { c: FEUR, em: .9 });
    tas.add(pose(cyl(r * .14, .008, 14).rotateX(PI / 2).translate(0, 0, .005)), { c: '#1b1714', rough: .4 });
  }
  function* habitacle(A) {
    const T = A.prop, moquette = { c: '#17161a', rough: .97 }, tole = { c: '#2a2a2d', rough: .7, metal: .3 }, dur = { c: '#1b1a1b', rough: .72 }, cuir = { c: CUIR, rough: .62 }, pique = { c: '#d9a066', rough: .8 }, cage = { c: '#5a5e64', rough: .32, metal: .75 }, brosse = { c: '#b9bec4', rough: .34, metal: .95 }, P = PILOTE;
    if (souffle()) yield; if (LEGER) { T.add(boite(1.7, .02, 1.4, -.2, .3, 0), moquette); T.add(boite(.4, .2, 1.36, .4, .78, 0), dur); for (const m of [1, -1]) T.add(boite(.16, .66, .44, -.62, .72, m * .36).rotateZ(-.03), cuir); return; }
    // plancher, tunnel, tablier, cloison, plage arrière
    T.add(boite(1.75, .02, 1.5, -.12, .205, 0), moquette); T.add(anneaux([[-1.1], [.72]].map(([x]) => arrondir([[-.14, .2], [-.11, .37], [.11, .37], [.14, .2]], .03).map(q => [x, q[1], q[0]])), { ferme: false, vers: [0, 1, 0] }), moquette);
    if (souffle()) yield; T.add(boite(.02, .7, 1.5, .735, .55, 0), moquette); T.add(boite(.02, .66, 1.46, -1.1, .54, 0), tole);
    T.add(anneaux([[-1.09, .86], [-1.35, .88], [-1.76, .915]].map(([x, y]) => [[x, y, -.7 + (-1.09 - x) * .17], [x, y, .7 - (-1.09 - x) * .17]]), { ferme: false, vers: [0, 1, 0] }), moquette);
    // contre-portes garnies de cuir, sangle, poignée et haut-parleur
    if (souffle()) yield; for (const m of [1, -1]) {
      if (souffle()) yield; T.add(boite(1.3, .66, .02, .05, .56, m * .737), dur); T.add(boite(.5, .66, .02, -.85, .56, m * .725), tole);
      T.add(Cars.round(1.26, .03, .075, .03, .905, m * .712, .012), { c: '#201f20', rough: .6 });
      T.add(Cars.round(1.0, .17, .022, .02, .775, m * .724, .008), cuir); for (const y of [.7, .85]) T.add(barre([-.47, y, m * .712], [.51, y, m * .712], .0022, 5), pique);
      if (souffle()) yield; T.add(anneaux([[-.42, .6, .02], [-.36, .625, .045], [.1, .62, .05], [.3, .64, .045], [.38, .66, .015]].map(([x, y, a]) => section(x, y, m * .7, a, .026, 3, 12)), { bouts: 1 }), cuir);
      T.add(boite(1.0, .02, .012, .02, .682, m * .722), brosse); T.add(tube([[.2, .76, m * .712], [.22, .76, m * .675], [.34, .765, m * .675], [.36, .765, m * .712]], .008, 8, 14), brosse);
      if (souffle()) yield; T.add(cyl(.085, .014, 28).rotateX(PI / 2).translate(.4, .42, m * .725), { c: '#0d0d0f', rough: .6 }); T.add(tore(.085, .006, 28, 6).translate(.4, .42, m * .716), brosse); for (let k = -4; k <= 4; k++) T.add(boite(2 * Math.sqrt(.0064 - (k * .017) ** 2), .004, .004, .4, .42 + k * .017, m * .716), tole);
    }
    // planche de bord : profil tendu d'une porte à l'autre, dessus en cuir noir surpiqué
    if (souffle()) yield; const profil = arrondir([[.2, .808], [.3, .878], [.7, .888], [.725, .5], [.36, .54], [.29, .68], [.212, .74]], .03, 4), planche = suite(13, i => { const z = mix(-.72, .72, i / 12), u = abs(z) / .72; return profil.map(([x, y]) => [x + .015 * u * u, y - .012 * u ** 3, z]); });
    T.add(anneaux(planche, { bouts: 1 }), { c: '#1a191b', rough: .85 });
    if (souffle()) yield; for (const x of [.335, .345]) T.add(tube(suite(9, i => { const z = mix(-.68, .68, i / 8); return [x, .8815 - .012 * (abs(z) / .72) ** 3, z]; }), .0014, 4, 16), pique);
    // bandeau en aluminium brossé côté passager et au centre
    const bandeau = (z0, z1, o, d = 0) => T.add(anneaux(suite(7, i => { const z = mix(z0, z1, i / 6), u = (z / .72) ** 2 * .015; return [[.199 + u - d, .802, z], [.204 + u, .806, z], [.217 + u, .742, z], [.21 + u - d, .74, z]]; }), { bouts: 1 }), o);
    if (souffle()) yield; bandeau(-.115, .69, brosse, .002); for (const y of [.8075, .737]) T.add(tube([[y > .8 ? .2 : .211, y, -.115], [y > .8 ? .2 : .211, y, .3], [y > .8 ? .212 : .223, y, .69]], .0035, 6, 12), { c: '#2a2524', rough: .4 });
    T.add(lettres('GHOSTLINE', .026, .0024, .003, (u, v, h) => [.202 - h + v * -.18 + ((.44 + u) / .72) ** 2 * .015, .771 + v, .44 + u]), { c: '#26211e', rough: .4, metal: .3 });
    if (souffle()) yield; for (const z of [-.105, .16, .68]) for (const y of [.795, .75]) T.add(cyl(.0045, .004, 8).rotateZ(PI / 2).translate(mix(.21, .199, (y - .74) / .065) + (z / .72) ** 2 * .015 - .002, y, z), acier);
    // poignée de maintien du passager
    T.add(tube([[.25, .7, .25], [.19, .695, .27], [.185, .69, .43], [.19, .695, .59], [.255, .7, .61]], .012, 9, 26), cuir);
    // casquette du combiné, large et basse
    if (souffle()) yield; const BX = .165, BY = .853, arche = (x, a, b, y0 = .79) => suite(17, k => { const t = k / 16 * PI, c = cos(t), s = sin(t); return [x, y0 + b * s ** .5, P + a * sign(c) * abs(c) ** .5]; });
    T.add(anneaux([arche(.105, .206, .15), arche(.098, .213, .158), arche(.11, .218, .163), arche(.25, .212, .15), arche(.42, .19, .1), arche(.52, .18, .085)], { ferme: false, vers: [0, 1, 0] }), { c: '#1d1c1e', rough: .82 });
    if (souffle()) yield; T.add(anneaux([arche(.105, .206, .15), arche(.22, .202, .143)], { ferme: false, vers: [0, -1, 0] }), { c: '#0c0b0c', rough: .9 });
    T.add(tube(arche(.112, .2145, .16).slice(1, -1), .0016, 4, 40), pique);
    T.add(boite(.01, .15, .4, 0, 0, 0).rotateZ(-.26).translate(BX + .016, BY - .022, P), { c: '#b0793e', rough: .32, metal: .9 }); // tôle cuivrée derrière les cadrans
    if (souffle()) yield; cadran(T, [BX, BY, P - .07], .059, .4, .26, 9); cadran(T, [BX, BY, P + .07], .059, 1.5, .26, 20);
    for (const [d, a] of [[-.169, 2.2], [.169, .9]]) for (const h of [.027, -.034]) cadran(T, [BX - h * .27, BY + h, P + d], .024, a + h * 20, .26);
    for (let k = 0; k < 7; k++) T.add(boule(.0055, .0055, .0055, .1, .957, P + (k - 3) * .019, 6, 4), { c: k < 3 ? '#38ff7a' : k < 5 ? '#ffc21a' : '#ff2030', em: k < 5 ? 1.3 : .3 });
    if (souffle()) yield; for (const [z, c, e] of [[-.02, '#38a0ff', 1], [0, '#ff3b2e', .3], [.02, '#38ff7a', 1]]) T.add(boule(.0045, .0045, .0045, BX - .02, BY + .055, P + z, 6, 4), { c, em: e });
    // buses de désembuage
    for (const m of [1, -1]) for (let k = 0; k < 14; k++) T.add(boite(.03, .004, .006, .6, .886, m * (.1 + k * .032)), { c: '#050607', rough: 1 });
    // trois manomètres dans le bandeau, façon aviation
    if (souffle()) yield; for (let k = 0; k < 3; k++) cadran(T, [.19, .772, -.072 + k * .078], .029, 2.5 - k * .8, -.15);
    // pression du compresseur sur le montant
    T.add(anneaux([section(.4, .985, -.628, .042, .042, 2, 18), section(.37, .985, -.628, .046, .046, 2, 18), section(.345, .985, -.628, .046, .046, 2, 18)], { bouts: 1 }), dur); cadran(T, [.336, .985, -.628], .037, .9, .05, 9); T.add(barre([.4, .95, -.63], [.44, .87, -.65], .012, 8), dur);
    // aérateurs ronds
    if (souffle()) yield; for (const z of [-.635, .6]) { if (souffle()) yield; T.add(tore(.036, .007, 24, 7).rotateY(PI / 2).translate(.213, .79, z), brosse); T.add(new THREE.CircleGeometry(.036, 20).rotateY(-PI / 2).translate(.218, .79, z), { c: '#08080a', rough: 1 }); for (let k = -1; k < 2; k++) T.add(boite(.01, .003, .064, .211, .79 + k * .016, z), dur); T.add(boule(.009, .009, .009, .208, .79, z, 8, 6), brosse); }
    // console centrale : plaque d'interrupteurs sous capots, démarrage, coupe-circuit
    if (souffle()) yield; T.add(anneaux([[.36, .56, .12], [.27, .7, .125], [.21, .735, .125]].map(([x, y, a]) => [[x, y, -a + .02], [x, y, a + .02], [x + .06, y - .02, a + .02], [x + .06, y - .02, -a + .02]]), { bouts: 1 }), dur);
    const pan = (u, v, h) => { const a = .575; return [.268 + v * sin(a) * -1 - h * cos(a), .665 + v * cos(a) - h * -sin(a) * 1, .02 + u]; }, poser3 = (g, u, v, h) => { const p = pan(u, v, h); return orienter(g, p, [-cos(.575), sin(.575), 0], [0, 1, 0]); };
    if (souffle()) yield; T.add(poser3(Cars.round(.13, .004, .23, 0, 0, 0, .0015), 0, -.005, .004), { c: '#34363a', rough: .55, metal: .5 });
    for (let k = 0; k < 5; k++) { if (souffle()) yield; const u = -.084 + k * .042; T.add(poser3(cyl(.007, .006, 10), u, .028, .008), acier); const a = pan(u, .028, .01), b = pan(u, .028 + (k % 2 ? .012 : -.01), .032); T.add(barre(a, b, .0032, 6), alu); for (const d of [-.014, .014]) T.add(poser3(Cars.round(.03, .026, .002, 0, 0, 0, .0008), u + d, .028, .016), { c: FEUR, rough: .4, metal: .3 }); if (souffle()) yield; T.add(poser3(boule(.004, .003, .004), u, .053, .007), { c: k % 2 ? '#38ff7a' : '#ff2030', em: 1.4 }); }
    T.add(poser3(cyl(.019, .008, 22), -.06, -.032, .008), alu); T.add(poser3(cyl(.0145, .012, 20), -.06, -.032, .011), { c: '#e01a10', em: .25, rough: .35 });
    for (const u of [0, .045, .09]) { if (souffle()) yield; T.add(poser3(cyl(.013, .016, 18, .011), u - .005, -.032, .012), dur); T.add(poser3(boite(.018, .002, .002), u - .005, -.032, .021), { c: '#f1e2c0', em: .4 }); }
    // tunnel : levier à poignée pistolet, grille, frein à main
    T.add(Cars.round(.6, .06, .22, -.02, .385, 0, .02), dur); T.add(Cars.round(.2, .006, .13, .06, .419, .0, .002), { c: '#6a6e74', rough: .55, metal: .5 }); for (const [a, b] of [[[.0, -.04], [.12, -.04]], [[.0, 0], [.12, 0]], [[.0, .04], [.12, .04]], [[.06, -.04], [.06, .04]]]) T.add(boite(max(.007, b[0] - a[0]), .002, max(.007, b[1] - a[1]), (a[0] + b[0]) / 2, .4225, (a[1] + b[1]) / 2), { c: '#050505', rough: 1 });
    if (souffle()) yield; T.add(tube([[.06, .42, 0], [.05, .5, -.005], [.0, .61, -.02], [-.012, .67, -.022]], .0095, 9, 14), alu);
    T.add(anneaux([[-.004, .655, .015, .013], [-.014, .675, .021, .017], [-.022, .705, .021, .018], [-.036, .735, .019, .019], [-.056, .757, .017, .018], [-.078, .765, .012, .012]].map(([x, y, a, b]) => suite(12, k => { const t = k / 12 * 2 * PI; return [x + a * cos(t), y + a * .35 * cos(t), -.022 + b * sin(t)]; })), { bouts: 1 }), { c: '#6e3414', rough: .3 }); T.add(barre([-.02, .7, -.043], [-.02, .7, -.001], .0045, 8), alu);
    if (souffle()) yield; T.add(tube([[-.42, .42, .06], [-.3, .45, .06], [-.2, .485, .06]], .011, 8, 8), alu); T.add(barre([-.26, .465, .06], [-.13, .508, .06], .017, 12), cuir); T.add(cyl(.008, .016, 10).rotateZ(PI / 2 + .3).translate(-.122, .511, .06), { c: '#e01a10', rough: .4 });
    // pédalier
    for (const [z, h] of [[-.46, .1], [-.35, .1], [-.24, .16]]) { if (souffle()) yield; T.add(Cars.round(.012, h, .065, .56, .34, z, .004).rotateZ(0), alu); for (let k = -1; k < 2; k++) for (const d of [-.018, .018]) T.add(cyl(.005, .008, 8).rotateZ(PI / 2).translate(.552, .34 + k * h * .3, z + d), dur); T.add(barre([.57, .37, z], [.68, .55, z], .008, 6), tole); }
    // colonne et commodos
    if (souffle()) yield; T.add(barre([.1, .814, P], [.5, .68, P], .036, 14), dur); for (const m of [1, -1]) T.add(barre([.15, .8, P + m * .03], [.115, .825, P + m * .155], .0065, 6), { c: '#0d0d0f', rough: .4 });

    // arceau complet, habillé de mousse en cuir près du pilote
    const arc = [[-.9, .22, .66], [-.9, .85, .665], [-.9, 1.05, .61], [-.9, 1.165, .52], [-.9, 1.205, .4], [-.9, 1.212, 0]];
    if (souffle()) yield; T.add(tube([...arc, ...arc.slice(0, -1).reverse().map(p => [p[0], p[1], -p[2]])], .02, 9, 40), cage);
    for (const m of [1, -1]) {
      if (souffle()) yield; T.add(tube([[-.9, 1.165, m * .515], [-.5, 1.222, m * .515], [-.1, 1.21, m * .52], [.06, 1.165, m * .54], [.3, 1.05, m * .585], [.54, .925, m * .65], [.585, .7, m * .685], [.585, .22, m * .685]], .018, 9, 34), cage);
      T.add(barre([-.9, 1.13, m * .54], [-1.62, .9, m * .42], .018, 8), cage); T.add(barre([-.88, .72, m * .675], [.57, .4, m * .69], .017, 8), cage); if (souffle()) yield; T.add(barre([-.88, .4, m * .675], [.57, .6, m * .69], .017, 8), cage);
      T.add(boule(.028, .028, .028, -.13, .535, m * .684, 10, 8), cage); T.add(barre([-.72, 1.203, m * .515], [-.24, 1.222, m * .517], .03, 12), cuir);
    }
    T.add(tube([[.055, 1.162, -.54], [.075, 1.2, -.3], [.08, 1.21, 0], [.075, 1.2, .3], [.055, 1.162, .54]], .016, 8, 14), cage);
    if (souffle()) yield; T.add(barre([-.9, .87, -.66], [-.9, .87, .66], .018, 8), cage); T.add(barre([-.9, 1.19, .44], [-.9, .3, -.64], .017, 8), cage); T.add(barre([-1.58, .91, -.42], [-.92, 1.18, .46], .015, 8), cage); T.add(barre([-1.58, .91, .42], [-.92, 1.18, -.46], .015, 8), cage);

    // sièges baquets en cuir piqué, harnais
    if (souffle()) yield; const DX = -.17;
    for (const z0 of [P, -P]) {
      if (souffle()) yield; const S = [[.1, .36, .17, .05, .3], [.02, .372, .2, .075, .15], [-.15, .345, .205, .1, -.05], [-.32, .33, .2, .115, -.1], [-.42, .36, .195, .12, -.8], [-.475, .46, .195, .13, -1.33], [-.51, .62, .215, .125, -1.36], [-.545, .78, .235, .1, -1.36], [-.57, .87, .215, .07, -1.38], [-.585, .93, .15, .085, -1.4], [-.6, 1.0, .135, .095, -1.42], [-.612, 1.06, .115, .06, -1.45], [-.615, 1.075, .09, .03, -1.45]];
      if (souffle()) yield; const coupe = (s, Q) => { const [x, y, w, b, a] = s, N = [-sin(a), cos(a)]; return Q(w, b).map(([u, v]) => [x + DX + N[0] * v, y + N[1] * v, z0 + u]); };
      const coque = (w, b) => [[-w, b], [-w * .93, b * .55], [-w * .8, .012], [-w * .4, 0], [0, -.003], [w * .4, 0], [w * .8, .012], [w * .93, b * .55], [w, b], [w + .014, b * .98], [w + .008, b * .3], [w * .9, -.02], [w * .4, -.032], [-w * .4, -.032], [-w * .9, -.02], [-w - .008, b * .3], [-w - .014, b * .98]];
      if (souffle()) yield; const mousse = (w, b) => [[-w * .9, b * .5], [-w * .8, .03], [-w * .66, .036], [-w * .6, .028], [-w * .2, .032], [0, .034], [w * .2, .032], [w * .6, .028], [w * .66, .036], [w * .8, .03], [w * .9, b * .5], [w * .8, .008], [0, -.002], [-w * .8, .008]];
      const cote5 = [0, 1, 2, 3, 4].map(k => courbe(S.map((s, i) => [i, s[k]]))), fin = (Q, a, b, n) => anneaux(suite(n, i => coupe(cote5.map(f => f(mix(a, b, i / (n - 1)))), Q)), { bouts: 1 });
      if (souffle()) yield; T.add(fin(coque, 0, 12, 15), { c: '#161517', rough: .4 }); T.add(fin(mousse, .3, 3.4, 9), cuir); T.add(fin(mousse, 4.3, 7.9, 8), cuir); T.add(fin(mousse, 9, 10.6, 3), cuir);
      const boudin = (w, b) => suite(8, k => { const t = k / 8 * 2 * PI; return [w * .56 * cos(t), .036 + .009 * sin(t)]; }); // coutures en boudins
      for (const t of [.7, 1.15, 1.6, 2.05, 2.5, 2.95, 4.9, 5.3, 5.7, 6.1, 6.5, 6.9, 7.3]) T.add(fin(boudin, t - .17, t + .17, 3), { c: '#a4582a', rough: .6 });
      if (souffle()) yield; for (const m of [1, -1]) T.add(boite(.5, .06, .012, -.2 + DX, .26, z0 + m * .19), alu);
      if (z0 > 0) for (const m of [1, -1]) { T.add(sangle([[-.9, .87, z0 + m * .06], [-.75, .9, z0 + m * .07], [-.67, .8, z0 + m * .075], [-.6, .55, z0 + m * .05], [-.53, .4, z0 + m * .02]], .024, .002, [0, 0, 1]), { c: '#d23a12', rough: .8 }); T.add(sangle([[-.57, .33, z0 + m * .2], [-.53, .42, z0 + m * .15], [-.5, .4, z0 + m * .03]], .022, .002, [0, 1, 0]), { c: '#d23a12', rough: .8 }); T.add(Cars.round(.03, .04, .055, -.63, .62, z0 + m * .056, .005), alu); }
      if (souffle()) yield; if (z0 > 0) T.add(cyl(.028, .018, 16).rotateZ(1).translate(-.515, .405, z0), alu);
    }
    // extincteur côté passager, roue de secours et bidon derrière les sièges
    T.add(cyl(.052, .3, 18).rotateX(PI / 2).translate(.1, .28, .36), { c: '#d61c12', rough: .3 }); for (const m of [1, -1]) T.add(boule(.052, .052, .03, .1, .28, .36 + m * .15, 14, 8), { c: '#d61c12', rough: .3 }); T.add(cyl(.018, .06, 10).rotateX(PI / 2).translate(.1, .28, .55), alu);
    if (souffle()) yield; T.add(tore(.21, .075, 20, 6).rotateX(PI / 2).translate(-1.38, .94, -.2), { c: '#151516', rough: .9 }); T.add(cyl(.15, .05, 24).translate(-1.38, .95, -.2), tole); T.add(Cars.round(.28, .16, .3, -1.35, .96, .28, .03), { c: '#b8391b', rough: .5 }); T.add(tube([[-1.44, 1.04, .22], [-1.44, 1.07, .28], [-1.44, 1.04, .34]], .009, 6, 8), { c: '#8d2a13', rough: .5 });
    // rétroviseur intérieur, attache, dés suspendus
    if (souffle()) yield; const mx = .0, my = 1.158; T.add(anneaux([-.135, -.125, -.07, 0, .07, .125, .135].map(z => section(mx + z * z * .4, my, z, .012, abs(z) > .13 ? .016 : .03, 3, 12).map(p => [p[0] + (p[2] - z), p[1], z])), { bouts: 1 }), dur);
    { const g = new THREE.PlaneGeometry(.25, .047, 8, 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, -(a.getX(i) ** 2) * .4); if (souffle()) yield; A.miroir.add(g.rotateY(-PI / 2).translate(mx - .0135, my, 0), {}); T.add(barre([.01, my + .01, 0], [.05, 1.235, 0], .008, 8), dur); }
    for (const [z, y, r] of [[-.02, 1.03, .3], [.022, 1.005, .8]]) { if (souffle()) yield; T.add(barre([.0, my - .02, z * .3], [.004, y + .02, z], .0012, 4), { c: '#f1e2c0', rough: .9 }); T.add(Cars.round(.028, .028, .028, 0, 0, 0, .005).rotateY(r).rotateX(.2).translate(.004, y, z), { c: '#d23a12', rough: .85 }); for (const [u, v] of [[0, 0], [.009, .009], [-.009, -.009], [.009, -.009], [-.009, .009]]) { if (souffle()) yield; T.add(new THREE.CircleGeometry(.0027, 7).rotateY(-PI / 2).translate(-.0146, v * .8, u * .8).rotateY(r).rotateX(.2).translate(.004, y, z), { c: '#f7efdd', rough: .8 }); } }
    // pare-soleil
    if (souffle()) yield; for (const m of [1, -1]) T.add(Cars.round(.14, .014, .38, -.06, 1.232, m * .27, .006), { c: '#232123', rough: .9 });
  }

  // Membre souple : tube de rayon variable le long de points [x, y, z, rayon]
  function membre(T, P, o, n = 10) {
    const c = new THREE.CatmullRomCurve3(P.map(V)), f = courbe(P.map((p, i) => [i / (P.length - 1), p[3]]));
    T.add(anneaux(suite(n, i => { const t = i / (n - 1), p = c.getPoint(t).toArray(), d = c.getTangent(t).toArray(), a = unit(croix(d, [0, .3, 1])), b = croix(d, a), r = f(t); return suite(10, k => { const w = k / 10 * 2 * PI; return plus(plus(p, a, r * cos(w)), b, r * sin(w)); }); }), { bouts: 1 }), o);
  }

  /* ---------- pilote (masqué en vue intérieure) ---------- */
  const COMBI = { c: '#cdbb9c', rough: .85 }, BANDE = { c: '#d23a12', rough: .8 };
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
    if (souffle()) yield; T.add(vrai(casque(.0025, -.12, .42, -1.25, 1.25, 14, 5)), { c: '#1a0d05', rough: .06, metal: .85 });
    T.add(vrai(casque(.004, .43, .47, -1.35, 1.35, 20, 1)), noir); T.add(vrai(casque(.004, -.17, -.12, -1.35, 1.35, 20, 1)), noir);
    T.add(vrai(casque(.0015, .48, 1.55, -.12, .12, 4, 10)), { c: '#f4ead2', rough: .3 }); T.add(vrai(casque(.0015, .3, 1.55, PI - .16, PI + .16, 4, 10)), { c: '#f4ead2', rough: .3 });
    if (souffle()) yield; T.add(anneaux([-1, -.6, 0, .6, 1].map(q => [[cx + .105, cy + .075, z + q * .098], [cx + .195 - .05 * q * q, cy + .098, z + q * .088], [cx + .195 - .05 * q * q, cy + .104, z + q * .088], [cx + .1, cy + .09, z + q * .095]]), { bouts: 1 }), noir);
    for (let k = 0; k < 3; k++) T.add(boite(.012, .008, .04, cx + .153, cy - .06 - k * .014, z), noir); for (const m of [1, -1]) T.add(cyl(.018, .008, 14).rotateX(PI / 2).translate(cx + .03, cy + .02, z + m * .119), alu);
    if (souffle()) yield; T.add(anneaux([el(-.43, .9, .07, .09), el(-.42, .93, .09, .1), el(-.4, .93, .06, .07)], {}), noir);
  }

  /* ---------- volant, mains gantées et avant-bras (ils tournent avec le volant) ---------- */
  function* volant() {
    const T = new Tas('prop'), R = RV, face = (r, a, d = 0) => [d, r * sin(a), r * cos(a)]; // plan (y, z), face vers -x
    T.add(new THREE.TorusGeometry(R, .0135, 7, 44).rotateY(PI / 2), { c: '#5d2a10', rough: .38 });
    for (let k = 0; k < 36; k++) T.add(new THREE.PlaneGeometry(.008, .0026).rotateY(-PI / 2).translate(-.0139, R - .001, 0).rotateX(k / 36 * 2 * PI), { c: '#e8c08a', rough: .8 }); // surpiqûre
    if (souffle()) yield; T.add(tube(suite(5, i => face(R, PI / 2 + mix(-.08, .08, i / 4))), .0148, 9, 5), { c: '#f4ead2', rough: .7 });
    for (const a of [.12, PI - .12, -PI / 2]) { // trois branches alu ajourées
      if (souffle()) yield; const b = [cos(a), sin(a)], s = [[.03, .021, .026], [.07, .017, .024], [.12, .013, .013], [.165, .016, .002]].map(([r, l, d]) => [[-.0022, -l], [-.0022, l], [.0022, l], [.0022, -l]].map(([e, u]) => [d + e, r * b[1] + u * b[0], r * b[0] - u * b[1]]));
      T.add(anneaux(s, { bouts: 1 }), { c: '#cfd3d8', rough: .22, metal: 1 }); for (const [r, t] of [[.072, .009], [.097, .0075], [.119, .006]]) T.add(cyl(t, .0062, 14).rotateZ(PI / 2).translate(.0235 - (r - .07) * .22, r * b[1], r * b[0]), { c: '#0a0a0b', rough: .9 });
    }
    if (souffle()) yield; T.add(cyl(.047, .014, 30).rotateZ(PI / 2).translate(.024, 0, 0), { c: '#cfd3d8', rough: .22, metal: 1 }); T.add(cyl(.036, .022, 28, .033).rotateZ(PI / 2).translate(.01, 0, 0), { c: '#161416', rough: .35 }); T.add(tore(.034, .0022, 28, 6).rotateY(PI / 2).translate(-.0005, 0, 0), { c: FEUR, rough: .3, metal: .5 });
    if (souffle()) yield; T.add(lettres('GL', .021, .002, .002, (u, v, h) => [-.001 - h, v, u]), { c: '#f4ead2', em: .15 });
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * PI + .5; T.add(cyl(.0036, .006, 8).rotateZ(PI / 2).translate(.015, .0415 * sin(a), .0415 * cos(a)), acier); }
    T.add(cyl(.026, .06, 16).rotateZ(PI / 2).translate(.06, 0, 0), { c: '#2a2a2d', rough: .4, metal: .6 });
    if (souffle()) yield; const gant = { c: '#6b3b1e', rough: .7 }, renfort = { c: '#d23a12', rough: .6 }, creme = { c: '#e9d9b8', rough: .75 };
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
  }
  const mix3 = (a, b, t) => plus(a, moins(b, a), t);

  /* ---------- roues ---------- */
  // Surface de révolution : 0 = face vers l'extérieur du profil, 1 = face visible vers le centre et le devant
  function sortant(g, creux) { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = x * n.getX(i) + y * n.getY(i); s += creux ? n.getZ(i) * .3 - a / (hypot(x, y) || 1) : a + p.getZ(i) * n.getZ(i); } return s < 0 ? inverse(g) : g; }
  const tour = (P, n) => new THREE.LatheGeometry(P.map(q => new THREE.Vector2(...q)), n).rotateX(PI / 2);
  // Rend [[géométrie, matière]] : pneu et mécanique en 'prop', jante en 'rim'
  function* roue() {
    const T = new Tas('prop'), J = new Tas('simple'), r = RAYON, R = .252, caout = { c: '#19191b', rough: .88, tint: 6 };
    if (LEGER) {
      T.add(sortant(tour([[R, .13], [r - .02, .145], [r, .12], [r, -.12], [r - .02, -.145], [R, -.13]], 14), 0), caout); J.add(sortant(tour([[R, .132], [R - .02, .12], [R - .03, .03], [.02, .05]], 10), 1), {});
      if (souffle()) yield; T.add(new THREE.CircleGeometry(R - .02, 10).translate(0, 0, .02), { c: '#141518', rough: .6 }); for (let k = 0; k < 5; k++) J.add(boite(R - .03, .055, .02, (R - .03) / 2, 0, .06).rotateZ(k / 5 * 2 * PI), {});
      return [[T.fin(), 'prop'], [J.fin(), 'rim']];
    }
    // pneu large : flanc galbé, épaule, rainures
    if (souffle()) yield; const rain = [[r - .001, .114]]; for (const z of [.08, .028, -.028, -.08]) rain.push([r, z + .009], [r - .009, z], [r, z - .009]); rain.push([r - .001, -.114]);
    T.add(sortant(tour([[R - .012, .126], [R + .012, .146], [R + .03, .15], [R + .06, .149], [r - .012, .137], ...rain, [r - .018, -.142], [R - .012, -.126]], 36), 0), caout);
    if (souffle()) yield; for (let k = 0; k < 40; k++) T.add(new THREE.PlaneGeometry(.022, .03).rotateX(-PI / 2 + .62).translate(0, r - .0085, .1325).rotateZ(k / 40 * 2 * PI), { c: '#26262a', rough: .9 }); // pavés d'épaule
    for (let k = 0; k < 40; k++) for (const z of [.054, -.054]) { if (souffle()) yield; T.add(new THREE.PlaneGeometry(.006, .034).rotateX(-PI / 2).rotateY(z > 0 ? .5 : -.5).translate(0, r + .0006, z).rotateZ((k + (z > 0 ? .25 : 0)) / 40 * 2 * PI), { c: '#050506', rough: 1 }); }
    // grosses lettres crème en relief et filet sur le flanc
    if (souffle()) yield; const texte = (t, a0, h, c, g = .1) => T.add(lettres(t, h, h * g, .0016, (u, v, e) => { const a = a0 - u / .3, q = .3 + v; return [q * cos(a), q * sin(a), .1502 - abs(v) * .05 + e]; }), c), craie = { c: '#efe6d0', rough: .7 };
    texte('GHOSTLINE', PI / 2, .032, craie); texte('GHOSTLINE', -PI / 2, .032, craie); texte('305-30', 0, .014, { c: '#47484c', rough: .8 }, .075); texte('CANYON', PI, .014, { c: '#47484c', rough: .8 }, .075);
    if (souffle()) yield; T.add(tour([[R + .0135, .1462], [R + .019, .1478]], 40), { c: '#d23a12', rough: .7 });
    // bord profond poli, fût sombre
    J.add(sortant(tour([[R - .006, .13], [R + .004, .141], [R + .002, .147], [R - .006, .146], [R - .012, .136], [R - .015, .11], [R - .02, .05], [R - .03, .044], [R - .032, .034]], 40), 1), {});
    if (souffle()) yield; T.add(sortant(tour([[R - .024, .046], [R - .026, .02], [R - .04, -.02], [R - .03, -.11], [R - .012, -.136]], 24), 1), { c: '#33353a', rough: .45, metal: .7 });
    // cinq branches larges et creusées, chacune fendue par un sillon
    for (let k = 0; k < 5; k++) {
      if (souffle()) yield; const S = suite(7, i => { const t = i / 6, q = mix(.045, R - .017, t), z = .034 + .05 * (1 - t) ** 1.5 - .004 * sin(t * PI) + .008 * pas(.7, 1, t), l = .031 - .006 * sin(t * PI) + .01 * pas(.6, 1, t), h = mix(.045, .024, t), s = .013 * pas(.08, .3, t) * (1 - pas(.88, 1, t)), e = .0085;
        return [[-l, z - h], [l, z - h], [l + .001, z - .008], [l - .004, z], [e + .004, z + .001], [e, z - s], [-e, z - s], [-e - .004, z + .001], [-l + .004, z], [-l - .001, z - .008]].map(([u, w]) => [q, u, w]); });
      if (souffle()) yield; J.add(anneaux(S).rotateZ(k / 5 * 2 * PI + PI / 10), {});
      for (const m of [1, -1]) T.add(cyl(.006, .008, 6).rotateX(PI / 2).translate(R - .03, m * .026, .048).rotateZ(k / 5 * 2 * PI + PI / 10), acier);
    }
    for (let k = 0; k < 20; k++) { if (souffle()) yield; const a = (k + .5) / 20 * 2 * PI; T.add(cyl(.0042, .006, 5, .0042, false).rotateX(PI / 2).translate((R - .0245) * cos(a), (R - .0245) * sin(a), .05), acier); }
    // moyeu, écrou central, écrous
    J.add(sortant(tour([[.001, .088], [.034, .088], [.058, .084], [.067, .074], [.068, .03], [.06, .01]], 30), 0), {});
    if (souffle()) yield; T.add(cyl(.024, .03, 6, .021).rotateX(PI / 2).translate(0, 0, .102), { c: '#d23a12', rough: .28, metal: .8 }); T.add(cyl(.03, .008, 26).rotateX(PI / 2).translate(0, 0, .09), { c: '#17181b', rough: .4, metal: .5 }); T.add(cyl(.013, .006, 16).rotateX(PI / 2).translate(0, 0, .118), alu);
    for (let k = 0; k < 5; k++) { if (souffle()) yield; const a = k / 5 * 2 * PI + PI / 10; T.add(cyl(.0115, .003, 12).rotateX(PI / 2).translate(.047 * cos(a), .047 * sin(a), .0875), { c: '#101113', rough: .7 }); T.add(cyl(.0075, .022, 6, .0065).rotateX(PI / 2).translate(.047 * cos(a), .047 * sin(a), .096), alu); }
    T.add(barre([R - .034, .02, .055], [R - .05, .02, .085], .0035, 6), acier);
    // disque ventilé, percé et rainuré
    if (souffle()) yield; const D = new THREE.Shape(); D.absarc(0, 0, .19, 0, 2 * PI, false); const H = new THREE.Path(); H.absarc(0, 0, .1, 0, 2 * PI, true); D.holes.push(H);
    for (let k = 0; k < 20; k++) { if (souffle()) yield; const a = k / 20 * 2 * PI, q = [.125, .15, .172, .137][k % 4], h = new THREE.Path(), n = 5; suite(n, i => { const t = -i / n * 2 * PI, x = q * cos(a) + .0047 * cos(t), y = q * sin(a) + .0047 * sin(t); i ? h.lineTo(x, y) : h.moveTo(x, y); }); D.holes.push(h); }
    const fonte = { c: '#a3a5a8', rough: .28, metal: .9, tint: 4 }; T.add(new THREE.ExtrudeGeometry(D, { depth: .008, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -.034), fonte); T.add(cyl(.19, .008, 26, .19, true).rotateX(PI / 2).translate(0, 0, -.05), fonte);
    if (souffle()) yield; T.add(cyl(.183, .012, 24, .183, true).rotateX(PI / 2).translate(0, 0, -.04), { c: '#1a1b1e', rough: .8 }); for (let k = 0; k < 10; k++) T.add(boite(.075, .0025, .001, .145, 0, -.0257).rotateZ(.35).rotateZ(k / 10 * 2 * PI), { c: '#3a3b3e', rough: .8 });
    T.add(cyl(.1, .03, 26, .09).rotateX(PI / 2).translate(0, 0, -.024), { c: '#23262b', rough: .5, metal: .6 }); T.add(cyl(.06, .12, 14).rotateX(PI / 2).translate(0, 0, -.1), { c: '#101114', rough: .7 });
    if (souffle()) yield; return [[T.fin(), 'prop'], [J.fin(), 'rim']];
  }
  // Étrier fixe à six pistons, combiné ressort et bras de suspension
  function* moyeu() {
    const T = new Tas('prop'), c = { c: '#e0480f', rough: .3, metal: .2 }, arcE = (r, a) => [r * sin(a), r * cos(a)], dir = -PI / 2 + .1;
    const S = suite(13, i => { const a = mix(-.62, .62, i / 12), e = .75 + .25 * cos(a * 2.2); return [[.122, -.076], [.212 * (.94 + .06 * e), -.076], [.213, -.06], [.213, -.01], [.205, .006 * e], [.128, .006 * e], [.118, -.01]].map(([r, z]) => [...arcE(r, a), z]); });
    if (souffle()) yield; T.add(anneaux(S, { bouts: 1 }).rotateZ(dir), c); for (const a of [-.38, 0, .38]) { if (souffle()) yield; T.add(cyl(.019, .006, 18).rotateX(PI / 2).translate(...arcE(.167, a), .008).rotateZ(dir), { c: '#c8ccd2', rough: .3, metal: 1 }); T.add(cyl(.008, .008, 6).rotateX(PI / 2).translate(...arcE(.167, a), .009).rotateZ(dir), acier); }
    for (const a of [-.19, .19]) T.add(boite(.014, .07, .004, ...arcE(.167, a), .007).rotateZ(dir - 0), { c: '#b8380a', rough: .4 });
    if (souffle()) yield; T.add(tube([[.2 * cos(.75), .2 * sin(.75), -.03], [.24, .06, -.02], [.225, -.02, -.01]].map(p => [-p[0], p[1], p[2]]), .004, 6, 10), acier);
    // porte-fusée, triangles, combiné ressort amortisseur
    T.add(Cars.round(.07, .3, .05, 0, .02, -.11, .015), { c: '#6d7278', rough: .45, metal: .8 }); T.add(barre([0, -.1, -.11], [0, -.12, -.33], .017, 8), { c: '#3a3c40', rough: .5, metal: .6 }); T.add(barre([0, .14, -.11], [.02, .16, -.33], .014, 8), acier);
    if (souffle()) yield; T.add(barre([.03, -.06, -.17], [.03, .36, -.24], .017, 10), { c: '#e2b52e', rough: .35, metal: .4 }); T.add(tube(suite(37, i => { const t = i / 36, a = t * 6 * 2 * PI; return [.03 + .037 * cos(a), .06 + t * .26, -.19 - t * .045 + .037 * sin(a)]; }), .0062, 4, 42), { c: '#d23a12', rough: .4 });
    T.add(tube([[.1, .1, -.07], [.06, .2, -.12], [.03, .28, -.2]], .006, 6, 10), { c: '#c8ccd2', rough: .4, metal: .8 });
    if (souffle()) yield; return T.fin();
  }

  /* ---------- assemblage ---------- */
  function* modele(leger) {
    LEGER = leger;
    const A = {}; for (const k of ['paint', 'accent', 'verre', 'phare', 'feu', 'carbone', 'miroir']) A[k] = new Tas('simple'); A.prop = new Tas('prop');
    yield* carrosserie(A); yield* passages(A); yield* phares(A); yield* moteur(A); yield* bequet(A); yield* habitacle(A);
    if (!leger) yield* facades(A); else yield* lointain(A);
    if (souffle()) yield; const P = new Tas('prop'); yield* pilote(P); if (leger) A.prop.joindre(P);
    const body = [['paint', 'paint', { tint: 1 }], ['accent', 'accent'], ['prop', 'prop'], ['carbone', 'carbon'], ['miroir', 'mirror'], ['phare', 'front'], ['feu', 'rear'], ['verre', leger ? 'glass' : 'glassy']].filter(([k]) => A[k].P.length).map(([k, m, o]) => [A[k].fin(), m, o || {}]);
    if (souffle()) yield; if (!leger) body.push([P.fin(), 'prop', { head: 1 }]);
    const d = {
      body, wheel: (yield* roue()), hub: leger ? [] : [[(yield* moyeu()), 'prop']], steer: leger ? null : { parts: [[(yield* volant()), 'prop']], at: VOLANT, tilt: INCLINE },
      at: [[ESSIEU, VOIE, 1], [ESSIEU, -VOIE, 1], [-ESSIEU, VOIE + .004, 0], [-ESSIEU, -VOIE - .004, 0]], r: RAYON, l: L2, ancrage: { x: -1.95, y: .955, z: .45, demi: .82 }, eye: [-.33, 1.09, PILOTE], pipes: [[-.9, .216, .955], [-.9, .216, -.955]],
    };
    if (souffle()) yield; LEGER = false; return d;
  }
  // Accessoires simplifiés du modèle lointain
  function* lointain(A) {
    for (const m of [1, -1]) { A.accent.add(boite(.11, .09, .17, .42, .985, m * .935), {}); A.prop.add(boite(1.6, .08, .08, 0, .212, m * .9), { c: '#8d8781', rough: .3, metal: 1 }); }
    A.prop.add(anneaux(suite(9, i => { const s = mix(-.95, .95, i / 8), p = pt(corps, 'nez', s, .2), k = cos(s) * .06; return [[p[0] - .1, .172, p[2]], [p[0] + k, .172, p[2] * 1.03], [p[0] + k, .155, p[2] * 1.03], [p[0] - .1, .155, p[2]]]; }), { bouts: 1 }), mat); A.prop.add(boite(.4, .12, 1.1, -2.05, .26, 0), mat); A.prop.add(boite(.01, .1, .32, -L2 - .005, .47, 0), { c: '#f0c26a', rough: .4 });
    if (souffle()) yield; for (let k = 0; k < 5; k++) { if (souffle()) yield; const x = -1.08 - k * .13, l = ligneToit(x) - .05; A.prop.add(anneaux(suite(5, i => { const z = mix(-l, l, i / 4), a = sur(cabine, 'dessus', x, z, .012).p, b = sur(cabine, 'dessus', x - .12, z, .045).p; return [a, b, plus(b, [0, -.01, 0]), plus(a, [0, -.01, 0])]; }), { bouts: 1 }), mat); }
  }
  Cars.hd = Cars.hd || {}; Cars.hd.canyon = () => Decor.fini(modele(false)); Cars.hd.canyon.etapes = () => modele(false); // etapes : la même chose, en rendant la main à la page
  Cars.loin = Cars.loin || {}; Cars.loin.canyon = () => Decor.fini(modele(true));
})();
