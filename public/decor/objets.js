/* Sur la piste des circuits étendus (T.plus) : obstacles solides, balisage et voie libre fléchée.
   Position, cap et taille viennent de sim.js (T.objets, T.voie) : ce qu'on voit est exactement ce qu'on touche.
   Objets.modeles[type](o, th, r, variante) -> { pieces: [[géométrie(s), couleur, options], ...], lampes: [[x, y, z], ...] }
   Repère d'un modèle : x = longueur, y = haut, z = largeur, centré, posé sur y = 0. Chaque modèle est ramené à o.L x o.haut x o.l.
   Options d'une pièce, en plus de celles de Decor.tint : p = peinture par sommet, hors = pièce légère qui peut dépasser (non mesurée),
   libre = pièce posée après coup, déjà à la bonne taille. */
const Objets = (() => {
  'use strict';
  const PI = Math.PI, V = THREE.Vector3, VARIANTES = 3;
  const doux = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const mel = (a, b, k) => a + (b - a) * k;
  const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  /* ================= bruit lisse ================= */
  const hache = (x, y, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
    h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967295;
  };
  const brasse = h => { h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
  function bruit(x, y, z) { // de -1 à 1
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const X = Math.imul(i, 374761393), X1 = Math.imul(i + 1, 374761393), Y = Math.imul(j, 668265263), Y1 = Math.imul(j + 1, 668265263), Z = Math.imul(k, 1274126177), Z1 = Math.imul(k + 1, 1274126177);
    return mel(mel(mel(brasse(X ^ Y ^ Z), brasse(X1 ^ Y ^ Z), u), mel(brasse(X ^ Y1 ^ Z), brasse(X1 ^ Y1 ^ Z), u), v), mel(mel(brasse(X ^ Y ^ Z1), brasse(X1 ^ Y ^ Z1), u), mel(brasse(X ^ Y1 ^ Z1), brasse(X1 ^ Y1 ^ Z1), u), v), w) * 2 - 1;
  }
  const fbm = (x, y, z, n = 3) => { let s = 0, a = .55; for (let i = 0; i < n; i++) { s += a * bruit(x, y, z); x = x * 2.1 + 7; y = y * 2.1 + 3; z = z * 2.1 + 5; a *= .5; } return s; };

  /* ================= formes ================= */
  const brute = P => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const deform = (g, f) => { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const q = f(a[i], a[i + 1], a[i + 2]); a[i] = q[0]; a[i + 1] = q[1]; a[i + 2] = q[2]; } return g; };
  const tourne = (g, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  const seul = g => { if (!g.index) return g; const a = g.attributes.position.array, I = g.index.array, P = new Float32Array(I.length * 3); for (let i = 0, o = 0; i < I.length; i++) { const k = I[i] * 3; P[o++] = a[k]; P[o++] = a[k + 1]; P[o++] = a[k + 2]; } return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P, 3)); }; // positions seules : teindre() refait le reste
  // Bloc aux arêtes arrondies ; n = [nx, ny, nz] découpe les faces pour pouvoir les cabosser
  function pave(l, h, w, x, y, z, b = .02, n) {
    const D = [l / 2, h / 2, w / 2]; b = Math.min(b, D[0] * .9, D[1] * .9, D[2] * .9); const g = new THREE.BoxGeometry(l, h, w, ...(n || [3, 3, 3]));
    const a = g.attributes.position.array, E = [D[0] - b, D[1] - b, D[2] - b], q = [0, 0, 0], d = [0, 0, 0];
    for (let i = 0; i < a.length; i += 3) {
      let s = 0; for (let k = 0; k < 3; k++) { let v = a[i + k]; if (!n && Math.abs(v) < D[k] - 1e-4) v = Math.sign(v) * E[k]; q[k] = Math.max(-E[k], Math.min(E[k], v)); d[k] = v - q[k]; s += d[k] * d[k]; }
      const e = Math.sqrt(s); for (let k = 0; k < 3; k++) a[i + k] = e > 1e-6 ? q[k] + d[k] / e * b : q[k] + d[k];
    }
    return g.translate(x, y, z);
  }
  const boite = (l, h, w, x, y, z) => new THREE.BoxGeometry(l, h, w).translate(x, y, z); // 12 triangles : petites pièces et choses cachées
  function barre(a, b, r, n = 6, r2 = r) { // cylindre entre deux points
    const A = new V(...a), B = new V(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), n);
    return g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize()))).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  const tuyau = (P, r, n = 6, k = 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.map(p => new V(...p))), P.length * k, r, n);
  const tour = (P, n = 20) => new THREE.LatheGeometry(P.map(p => new THREE.Vector2(...p)), n);
  const disque = (r, x, y, z, n = 16) => new THREE.CircleGeometry(r, n).rotateX(-PI / 2).translate(x, y, z);
  // Surface f(u, v) -> [x, y, z], u et v de 0 à 1 ; c : point que la surface doit regarder dans le dos (elle se tourne vers l'extérieur)
  function nappe(f, nu, nv, c) {
    const G = [], P = []; for (let i = 0; i <= nu; i++) G.push(suite(nv + 1, j => f(i / nu, j / nv)));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const [a, b, d] of [[G[i][j], G[i + 1][j], G[i + 1][j + 1]], [G[i][j], G[i + 1][j + 1], G[i][j + 1]]]) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
      const q = typeof c === 'function' ? c(a) : c, s = q ? nx * (a[0] - q[0]) + ny * (a[1] - q[1]) + nz * (a[2] - q[2]) : 1; const e = s < 0 ? d : b, h = s < 0 ? b : d; P.push(a[0], a[1], a[2], e[0], e[1], e[2], h[0], h[1], h[2]);
    }
    return brute(P);
  }
  const envers = g => { g = seul(g); const a = g.attributes.position.array, P = []; for (let i = 0; i < a.length; i += 9) P.push(a[i], a[i + 1], a[i + 2], a[i + 6], a[i + 7], a[i + 8], a[i + 3], a[i + 4], a[i + 5]); return brute(P); };
  const deuxFaces = g => [g, envers(g)];
  // Plaque dessinée par ses coins, visible des deux côtés
  const plaque = (...q) => { const P = []; for (let i = 1; i < q.length - 1; i++) P.push(...q[0], ...q[i], ...q[i + 1], ...q[0], ...q[i + 1], ...q[i]); return brute(P); };
  const recule = (L, e) => L.map(([g, c, p]) => [[].concat(g).map(q => q.clone().translate(...e)), c, p]);

  // Chiffres à barres pour plaques et marquages : pose(u, v) donne le point du support, u vers la droite, v vers le haut
  const BARRES = ['1110111', '0010010', '1011101', '1011011', '0111010', '1101011', '1101111', '1010010', '1111111', '1111011'];
  function chiffres(texte, h, pose) {
    const w = h * .55, e = h * .15, L = [], r = (x, y, l, t) => L.push(plaque(pose(x, y), pose(x + l, y), pose(x + l, y + t), pose(x, y + t))), W = texte.length * h * .75; let x = -W / 2;
    for (const c of texte) {
      const B = BARRES[+c]; if (B) { const m = h / 2; [[0, h - e, w, e], [0, m, e, m], [w - e, m, e, m], [0, m - e / 2, w, e], [0, 0, e, m], [w - e, 0, e, m], [0, 0, w, e]].forEach((q, i) => B[i] === '1' && r(x + q[0], q[1], q[2], q[3])); }
      else if (c === '-') r(x, h * .45, w, e); else if (c !== ' ') { r(x, 0, e, h); r(x + w - e, 0, e, h); r(x, h * (c > 'M' ? .85 : .45), w, e); }
      x += h * .75;
    }
    return L;
  }

  /* ================= assemblage ================= */
  // Sommets confondus (au millimètre) : numéro de chacun, et liste chaînée des coins de triangle qui s'y touchent
  function reunis(p, m) {
    let t = 64; while (t < m * 2) t *= 2; const table = new Int32Array(t).fill(-1), id = new Int32Array(m), suiv = new Int32Array(m), tete = new Int32Array(m), X = new Int32Array(m), Y = new Int32Array(m), Z = new Int32Array(m); let nb = 0;
    for (let i = 0; i < m; i++) {
      const x = Math.round(p[i * 3] * 900) | 0, y = Math.round(p[i * 3 + 1] * 900) | 0, z = Math.round(p[i * 3 + 2] * 900) | 0; let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ h >>> 13) & t - 1;
      while (table[h] >= 0 && (X[table[h]] !== x || Y[table[h]] !== y || Z[table[h]] !== z)) h = h + 1 & t - 1; let e = table[h]; if (e < 0) { e = table[h] = nb++; tete[e] = -1; X[e] = x; Y[e] = y; Z[e] = z; } id[i] = e; suiv[i] = tete[e]; tete[e] = i;
    }
    return { id, suiv, tete, nb };
  }
  // Comme Decor.tint, plus rapide, avec la peinture par sommet p(x, y, z, nx, ny, nz, couleur [r, v, b], aux [lumière, teinte, rugosité, métal])
  function teindre(liste) {
    const L = []; let n = 0; for (const [G, coul, o = {}] of liste) for (let g of [].concat(G)) { g = seul(g); const p = g.attributes.position.array; L.push([p, coul, o]); n += p.length / 3; }
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), A = new Float32Array(n * 4), I = new Float32Array(n * 4), W = new Float32Array(n), k0 = new THREE.Color(), c = [0, 0, 0], a = [0, 0, 0, 0]; let b = 0;
    for (const [p, coul, o] of L) {
      const m = p.length / 3, nt = m / 3, { id, tete, suiv, nb } = reunis(p, m), F = new Float32Array(m), lg = new Float32Array(nt), seuil = o.crease ?? .6, vu = new Int32Array(nb).fill(-1), lim = o.lim, vent = o.wind || 0;
      for (let t = 0; t < nt; t++) {
        const i = t * 9, k = t * 3, ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
        F[k] = uy * vz - uz * vy; F[k + 1] = uz * vx - ux * vz; F[k + 2] = ux * vy - uy * vx; lg[t] = Math.sqrt(F[k] * F[k] + F[k + 1] * F[k + 1] + F[k + 2] * F[k + 2]) || 1e-9;
      }
      k0.set(coul).convertSRGBToLinear();
      for (let i = 0; i < m; i++) {
        const t = i / 3 | 0, fx = F[t * 3] / lg[t], fy = F[t * 3 + 1] / lg[t], fz = F[t * 3 + 2] / lg[t], j = b + i, j3 = j * 3, j4 = j * 4; let x = 0, y = 0, z = 0;
        for (let q = tete[id[i]]; q >= 0; q = suiv[q]) { const u = q / 3 | 0, w = u * 3; if (F[w] * fx + F[w + 1] * fy + F[w + 2] * fz > seuil * lg[u]) { x += F[w]; y += F[w + 1]; z += F[w + 2]; } }
        const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; P[j3] = p[i * 3]; P[j3 + 1] = p[i * 3 + 1]; P[j3 + 2] = p[i * 3 + 2]; N[j3] = x; N[j3 + 1] = y; N[j3 + 2] = z; W[j] = vent; if (lim) { I[j4] = lim[0]; I[j4 + 1] = lim[1]; I[j4 + 2] = lim[2]; I[j4 + 3] = lim[3]; }
        const d = vu[id[i]]; // même point et même normale : la peinture est déjà calculée
        if (d >= 0 && Math.abs(N[d * 3] - x) + Math.abs(N[d * 3 + 1] - y) + Math.abs(N[d * 3 + 2] - z) < .002) { const d3 = d * 3, d4 = d * 4; C[j3] = C[d3]; C[j3 + 1] = C[d3 + 1]; C[j3 + 2] = C[d3 + 2]; A[j4] = A[d4]; A[j4 + 1] = A[d4 + 1]; A[j4 + 2] = A[d4 + 2]; A[j4 + 3] = A[d4 + 3]; continue; }
        vu[id[i]] = j; c[0] = k0.r; c[1] = k0.g; c[2] = k0.b; a[0] = o.em || 0; a[1] = o.tint || 0; a[2] = o.rough ?? .8; a[3] = o.metal || 0; if (o.p) o.p(P[j3], P[j3 + 1], P[j3 + 2], x, y, z, c, a); C[j3] = c[0]; C[j3 + 1] = c[1]; C[j3 + 2] = c[2]; A[j4] = a[0]; A[j4 + 1] = a[1]; A[j4 + 2] = a[2]; A[j4 + 3] = a[3];
      }
      b += m;
    }
    const g = new THREE.BufferGeometry(); for (const [nom, a, k] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aux', A, 4], ['lim', I, 4], ['wind', W, 1]]) g.setAttribute(nom, new THREE.BufferAttribute(a, k)); return g;
  }
  // Réunit des géométries déjà teintées, chacune avec sa matrice ; suit(x, y, z) -> hauteur du sol à ajouter (facultatif)
  function assembler(liste) {
    const noms = [['position', 3], ['normal', 3], ['color', 3], ['aux', 4], ['lim', 4], ['wind', 1]], n = liste.reduce((s, q) => s + q[0].attributes.position.count, 0), R = noms.map(([, k]) => new Float32Array(n * k)); let b = 0;
    for (const [g, M, suit] of liste) {
      const m = g.attributes.position.count; noms.forEach(([nom, k], i) => R[i].set(g.attributes[nom].array, b * k));
      const e = M.elements, P = R[0], N = R[1];
      for (let i = b * 3; i < (b + m) * 3; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], c = N[i + 1], d = N[i + 2], X = e[0] * x + e[4] * y + e[8] * z + e[12], Z = e[2] * x + e[6] * y + e[10] * z + e[14], Y = e[1] * x + e[5] * y + e[9] * z + e[13], nx = e[0] * a + e[4] * c + e[8] * d, ny = e[1] * a + e[5] * c + e[9] * d, nz = e[2] * a + e[6] * c + e[10] * d, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        P[i] = X; P[i + 1] = suit ? Y + suit(X, Z) : Y; P[i + 2] = Z; N[i] = nx * l; N[i + 1] = ny * l; N[i + 2] = nz * l;
      } b += m;
    }
    const g = new THREE.BufferGeometry(); noms.forEach(([nom, k], i) => g.setAttribute(nom, new THREE.BufferAttribute(R[i], k))); return g;
  }
  // Ramène l'ensemble à la taille exacte de l'obstacle
  function ajuster(L, o) {
    const b = new THREE.Box3(), vus = new Set(); for (const [G, , p = {}] of L) if (!p.hors && !p.libre) for (const g of [].concat(G)) { g.computeBoundingBox(); b.union(g.boundingBox); }
    const t = b.getSize(new V()), s = [o.L / t.x, o.haut / t.y, o.l / t.z], M = new THREE.Matrix4().makeScale(...s).multiply(new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2));
    for (const [G, , p = {}] of L) if (!p.libre) for (const g of [].concat(G)) if (!vus.has(g)) { vus.add(g); g.applyMatrix4(M); g.boundingBox = null; }
    return L;
  }

  /* ================= peintures par sommet ================= */
  const fonce = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; };
  const vers = (c, d, k) => { for (let i = 0; i < 3; i++) c[i] = mel(c[i], d[i], k); };
  const lus = {}, lin = h => lus[h] || (lus[h] = new THREE.Color(h).convertSRGBToLinear().toArray());
  const ROUILLE = lin('#6e3a1c'), ROUILLE2 = lin('#3a2015'), BOUE = lin('#4a3a28'), MOUSSE = lin('#4d6a24'), SUIE = lin('#141210'), POUSSIERE = lin('#8d8272');
  // Saleté : plus sombre et terreux vers le bas, taches ; k = force
  const sale = (k = 1, e = 0) => (x, y, z, nx, ny, nz, c) => { fonce(c, 1 - .22 * k * Math.max(0, fbm(x * 2.3 + e, y * 2.3, z * 2.3) + .25)); vers(c, BOUE, k * .5 * doux(.55, .02, y + bruit(x * 4, 1, z * 4) * .15)); };
  // Peinture écaillée : taches de rouille, plus nombreuses en bas et dans les creux du bruit
  const rouille = (k = .5, e = 0) => (x, y, z, nx, ny, nz, c, a) => {
    const f = fbm(x * 2.6 + e, y * 2.6, z * 2.6, 4) + doux(.7, 0, y) * .3 * k, t = doux(.42 - k * .35, .5 - k * .3, f); fonce(c, .9 + .1 * bruit(x * 7, y * 3, z * 7));
    if (t > 0) { vers(c, bruit(x * 9, y * 9, z * 9) > 0 ? ROUILLE : ROUILLE2, t); a[2] = mel(a[2], .95, t); a[3] *= 1 - t * .7; a[1] *= 1 - t; } vers(c, BOUE, .4 * doux(.4, 0, y));
  };

  /* ================= balisage commun ================= */
  let nuit = 1; // force des surfaces réfléchissantes : 1 la nuit, moins en plein jour
  const BLANC = '#f3f2ec', ROUGE = '#e0261a', AMBRE = '#ff9410', NOIR = '#15161a', GOMME = '#17181a', ACIER = '#9aa0a6';
  const refl = (k = 1) => ({ em: k * mel(.12, 1.5, nuit), rough: .4 });
  // Bande rouge et blanche tendue autour de l'objet, à la hauteur y : suit son contour convexe
  function ruban(L, y, h = .13, pas = .24, c1 = BLANC, c2 = ROUGE) {
    const Q = []; for (const [G, , p = {}] of L) if (!p.hors) for (const g of [].concat(G)) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 1] - y) < .28) Q.push([a[i], a[i + 2]]); }
    if (Q.length < 3) return []; Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const demi = S => { const H = []; for (const p of S) { while (H.length > 1 && croix(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); } H.pop(); return H; }, H = [...demi(Q), ...demi(Q.slice().reverse())];
    const S = [[], []]; let d = 0; H.forEach((a, i) => {
      const b = H[(i + 1) % H.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) return; let u = 0;
      while (u < l - 1e-4) { const k = Math.floor((d + u) / pas + 1e-6), v = Math.min(l, (k + 1) * pas - d), p = (t, yy) => { const x = a[0] + (b[0] - a[0]) * t / l, z = a[1] + (b[1] - a[1]) * t / l, q = 1 + .016 / (Math.hypot(x, z) || 1); return [x * q, yy + .02 * Math.sin((d + t) * 3), z * q]; }; S[k % 2].push(...p(u, y - h / 2), ...p(v, y + h / 2), ...p(v, y - h / 2), ...p(u, y - h / 2), ...p(u, y + h / 2), ...p(v, y + h / 2)); u = v; } d += l;
    });
    return S.filter(s => s.length).map((s, i) => [brute(s), i ? c2 : c1, { ...refl(), libre: 1 }]);
  }
  const catadioptres = (L, c = AMBRE) => [[L.map(([x, y, z, s = .11]) => pave(s, s, s, x, y, z, .03)), c, { ...refl(2), libre: 1 }]];
  // Feu clignotant : la demi-boule allumée monte et redescend dans son boîtier (mouvement `lim`). Une instance par feu, un seul appel pour tout le circuit
  const feu = () => { const r = .085, dome = (a, b) => new THREE.SphereGeometry(r, 12, 4, 0, PI * 2, a, b); return teindre([
    [tour([[r * 1.35, -.14], [r * 1.35, -.03], [r * 1.08, 0], [r * .9, .005]], 12), '#e8a81a', { rough: .5 }], [tour([[r * 1.6, -.15], [r * 1.6, -.12], [r * 1.3, -.12]], 12), NOIR, { rough: .6 }],
    [dome(0, PI / 2), '#ffa21a', { em: 9, lim: [0, 0, PI, 4.2], rough: .3 }], [dome(PI / 2, PI / 2), '#7a3c08', { em: .25, lim: [0, 0, PI, 4.2], rough: .3 }]]); };

  /* ================= modèles : béton, pneus, caisses, barils ================= */
  const PROFIL = [[.45, 0], [.45, .09], [.35, .23], [.255, .37], [.225, .56], [.2, .76], [.175, .95], [.14, 1]];
  const flanc = y => { for (let i = 1; i < PROFIL.length; i++) if (y <= PROFIL[i][1]) { const [a, b] = [PROFIL[i - 1], PROFIL[i]]; return mel(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1)); } return .14; };
  function beton(o, th, r, v) {
    const L = 4, X = L / 2, g0 = r() * 50, G = [], R = [[], []], lampes = v === 1 ? [[-1.7, 1.12, 0], [1.7, 1.12, 0]] : [[-1.6, 1.13, 0], [1.6 - (v === 2 ? .7 : 0), 1.13, 0]];
    const gris = (x, y, z, nx, ny, nz, c) => { fonce(c, .84 + .3 * fbm(x * 3 + g0, y * 3, z * 3) + (bruit(x * 24, y * 24, z * 24) > .55 ? -.16 : 0)); fonce(c, 1 - .28 * doux(.1, .7, bruit(x * 7 + g0, y * .7, 4))); vers(c, SUIE, .5 * doux(.05, .5, bruit(x * 1.3, y * 9, g0)) * doux(.5, .25, Math.abs(y - .34))); vers(c, BOUE, .5 * doux(.2, 0, y)); if (ny > .6 && y > .5 && th !== 'stade') vers(c, MOUSSE, .5 * doux(.1, .5, fbm(x * 3, 1, z * 5 + g0))); };
    if (v === 1) { // blocs empilés à plots
      const bloc = (l, x, y, rz) => { G.push(deform(pave(l - .02, .49, .9, 0, 0, 0, .035, [Math.round(l * 7), 4, 6]), (a, b, c) => { const e = .006 * bruit(a * 9 + x * 5, b * 9 + y, c * 9), k = bruit(a * 3 + x * 7, b * 3, c * 3 + y * 5) > .35 && Math.abs(a) > l / 2 - .12 && Math.abs(b) > .16 ? .93 : 1; return [a * k + e, b * k + e, c * k + e]; }).translate(x, y, rz)); };
      bloc(2, -1, .245, 0); bloc(2, 1, .245, 0); bloc(1, -1.5, .74, 0); bloc(2, 0, .74, .012); bloc(1, 1.5, .74, 0);
      for (const x of [-1.75, -1.25, -.75, -.25, .25, .75, 1.25, 1.75]) for (const z of [-.23, .23]) G.push(tour([[.11, .98], [.095, 1.035], [0, 1.035]], 12).translate(x, 0, z));
      const face = [[], []]; for (const s of [-1, 1]) for (let k = -8; k < 8; k++) { const x = k * .25, p = (a, y) => [Math.max(-.97, Math.min(.97, a)), y, s * .467]; face[(k + 40) % 2].push(plaque(p(x, .55), p(x + .25, .55), p(x + .5, .93), p(x + .25, .93))); }
      const P = [[G, '#b3b0a6', { p: gris, rough: .92, crease: .55 }], [face[0], '#ffc414', refl()], [face[1], NOIR, { rough: .6 }], [[-1.5, 0, 1.5].map(x => tuyau([[x - .1, 1, 0], [x - .08, 1.06, 0], [x + .08, 1.06, 0], [x + .1, 1, 0]], .013, 6, 3)), '#6a4a36', { metal: .6, rough: .6 }]];
      return { pieces: P, lampes, reflets: [-1.95, 1.95].flatMap(x => [[x, .3, .42], [x, .3, -.42]]) };
    }
    const casse = v === 2, bord = (y, z) => X - (casse ? doux(.38, 1, y) * .75 + .16 * Math.max(0, bruit(y * 6, z * 7, g0)) * doux(.3, .5, y) : 0), S = [...PROFIL, ...PROFIL.slice().reverse().map(([a, b]) => [-a, b])], n = S.length - 1;
    const sur = (u, w) => { const k = Math.min(n - 1, Math.floor(w * n + 1e-6)), t = w * n - k, z = mel(S[k][0], S[k + 1][0], t), y = mel(S[k][1], S[k + 1][1], t), x = mel(-X, bord(y, z), u), e = bruit(x * 5 + g0, y * 6, z * 6) > .48 && (y > .9 || Math.abs(x) > X - .15) ? .035 : 0; return [x - Math.sign(x) * e * .5, y - e, z * (1 - e) + .004 * bruit(x * 8, y * 8, z * 8)]; };
    G.push(nappe(sur, 30, n, a => [a[0], .35, 0]));
    for (const s of [0, 1]) G.push(nappe((u, w) => { const p = sur(s, w), q = [p[0], .35 + (p[1] - .35) * u, p[2] * u]; if (casse && s) q[0] = bord(q[1], q[2]) + .05 * bruit(q[1] * 9, q[2] * 9, 3) * (1 - u); return q; }, casse && s ? 5 : 2, n, [0, .35, 0]));
    // bandes obliques sur les deux flancs
    for (const s of [-1, 1]) for (let k = 0; k < 11; k++) { const x = -X + .1 + k * .345, p = (a, y) => [Math.min(bord(y, .2) - .03, a), y, s * (flanc(y) + .007)], q = (y0, y1) => plaque(p(x + (y0 - .5) * .5, y0), p(x + .345 + (y0 - .5) * .5, y0), p(x + .345 + (y1 - .5) * .5, y1), p(x + (y1 - .5) * .5, y1)); R[k % 2].push(q(.5, .7), q(.7, .9)); }
    const fers = casse ? [[.62, .07], [.62, -.07], [.82, .05], [.82, -.05], [.47, .1]].map(([y, z], i) => tuyau([[bord(y, z) - .1, y, z], [X - .3 + r() * .1, y + .02, z], [X - .06 - r() * .12, y + (r() - .3) * .2, z + (r() - .5) * .14]], .011, 5, 4)) : [];
    const boucles = [-1, casse ? 0 : 1].filter(Boolean).flatMap(s => [.3, .7].map(y => tuyau([[s * (X - .02), y, .06], [s * (X + .0), y, .04], [s * (X + .0), y, -.04], [s * (X - .02), y, -.06]], .012, 5, 3)));
    const usee = (x, y, z, nx, ny, nz, c, a) => { const t = doux(.12, .4, fbm(x * 5 + g0, y * 5, z)); vers(c, lin('#8d8a82'), t * .8); a[0] *= 1 - t * .8; fonce(c, .9 + .1 * bruit(x * 9, y * 9, z)); };
    return { pieces: [[G, '#b9b6ac', { p: gris, rough: .92, crease: .93 }], [R[0], BLANC, { ...refl(.9), p: usee }], [R[1], ROUGE, { ...refl(.9), p: usee }], [[...fers, ...boucles], '#7a4528', { metal: .5, rough: .7 }],
      [[-1, 1].flatMap(s => [-1.1, 1.1].map(x => boite(.3, .1, .012, x, .075, s * .447))), '#0c0c0d', { rough: 1 }]], lampes, reflets: [-1.85, -.6, .6, casse ? 1.1 : 1.85].flatMap(x => [[x, .44, .235], [x, .44, -.235]]) };
  }

  function pneus(o, th, r, v) {
    const R = .3667, h = .2167, L = [], C = [[ROUGE, BLANC], ['#ffc414', NOIR], ['#1d62d8', BLANC]][v], motif = [[R * .55, .012], [R * .82, 0], [R * .95, .03], [R, .065], [R, h - .065], [R * .95, h - .03], [R * .82, h], [R * .55, h - .012]];
    const un = g => deform(tour(motif, 18), (x, y, z) => { const q = Math.hypot(x, z), a = Math.atan2(z, x), k = q > R * .97 ? 1 - .035 * (Math.round(a / PI * 9) & 1) : 1; return [x * k, y, z * k]; });
    const usee = e => (x, y, z, nx, ny, nz, c, a) => { const t = doux(.05, .32, fbm(x * 6 + e, y * 8, z * 6)) * .85 + (bruit(x * 30, y * 30, z * 30) > .7 ? .15 : 0); vers(c, lin(GOMME), t); a[0] *= 1 - t; fonce(c, .92 + .08 * bruit(x * 12, y * 12, z * 12)); vers(c, BOUE, .5 * doux(.22, 0, y)); };
    const piles = [[0, 0], ...suite(6, k => [Math.cos(k * PI / 3) * R * 2, Math.sin(k * PI / 3) * R * 2])];
    piles.forEach(([x, z], i) => { for (let k = i ? 0 : 5; k < 6; k++) { const c = v === 1 ? C[k & 1] : v === 2 ? C[(i + k) & 1] : C[i & 1]; L.push([un().rotateY(r() * 6).translate(x + (i ? (r() - .5) * .018 : 0), k * h, z + (i ? (r() - .5) * .018 : 0)), c, { p: usee(i * 3 + k * 7), ...(c === NOIR ? { rough: .9 } : { ...refl(.55), rough: .75 }), crease: .5 }]); } L.push([disque(R * .6, x, 1.13, z, 10), '#08080a', { rough: 1 }]); });
    // sangles et boulons qui tiennent les piles
    const boulons = suite(12, k => { const a = (k + .5) * PI / 6; return pave(.05, .05, .05, Math.cos(a) * 1.02, k & 1 ? .98 : .34, Math.sin(a) * 1.02, .012); }); L.push([boulons, ACIER, { metal: .8, rough: .35, libre: 1 }]);
    ajuster(L, o); L.push(...ruban(L, .33, .1, .3, v === 1 ? '#ffc414' : BLANC, v === 1 ? NOIR : v ? '#1d62d8' : ROUGE), ...ruban(L, .98, .1, .3, v === 1 ? NOIR : v ? '#1d62d8' : ROUGE, v === 1 ? '#ffc414' : BLANC));
    return { pieces: L, pret: 1, lampes: [[0, 1.42, 0]], reflets: suite(6, k => { const a = k * PI / 3; return [Math.cos(a) * 1.09, .66, Math.sin(a) * 1.09]; }) };
  }

  const BOIS = ['#a57c46', '#94703f', '#b58b54', '#87643a'];
  // Caisse à claire-voie : panneaux de planches, cadre, écharpes, équerres et pochoirs
  function caisseBois(l, h, w, r) {
    const P = BOIS.map(() => []), cadre = [], fer = [], noir = [], e = .035, pl = (g, k) => P[(r() * 4 | 0)].push(g);
    for (const [L, W, tourner] of [[l, w, 0], [w, l, 1]]) for (const s of [-1, 1]) {
      const n = Math.max(3, Math.round(L / .2)), p = L / n, F = []; for (let k = 0; k < n; k++) F.push([pave(p - .014, h - .1, e, (k + .5 - n / 2) * p, h / 2, s * (W / 2 - .06 - r() * .008), .007), 0]);
      for (const y of [.08, h - .08]) F.push([pave(L - .02, .14, .045, 0, y, s * (W / 2 - .0225), .01), 1]); for (const x of [-1, 1]) F.push([pave(.13, h - .3, .045, x * (L / 2 - .085), h / 2, s * (W / 2 - .024), .01), 1]);
      const a = Math.atan2(h - .3, L - .28), d = Math.hypot(h - .3, L - .28); F.push([tourne(pave(d - .1, .12, .035, 0, 0, 0, .01), 0, 0, s * a).translate(0, h / 2, s * (W / 2 - .026)), 1]);
      for (const x of [-1, 1]) for (const y of [.08, h - .08]) { F.push([pave(.16, .16, .012, x * (L / 2 - .08), y, s * (W / 2 + .002), .004), 2]); F.push([boite(.025, .025, .012, x * (L / 2 - .05), y + .03, s * (W / 2 + .01)), 3]); }
      const q = h * .11, X = L * .2, Y = h * .67, z = s * (W / 2 - .034); for (const u of [-1, 1]) F.push([plaque([X + u * q * .9 - q * .5, Y - q, z], [X + u * q * .9 + q * .5, Y - q, z], [X + u * q * .9 + q * .5, Y, z], [X + u * q * .9 - q * .5, Y, z]), 3], [plaque([X + u * q * .9 - q * .8, Y, z], [X + u * q * .9 + q * .8, Y, z], [X + u * q * .9, Y + q, z]), 3]);
      for (const [g, t] of F) { if (tourner) g.rotateY(PI / 2); t === 0 ? pl(g) : (t === 1 ? cadre : t === 2 ? fer : noir).push(g); }
    }
    const n = Math.round(l / .2); for (let k = 0; k < n; k++) pl(pave(l / n - .012, e, w - .1, (k + .5 - n / 2) * l / n, h - .03, 0, .007)); for (const s of [-1, 1]) cadre.push(pave(l - .02, .03, .13, 0, h - .015, s * (w / 2 - .1), .008));
    const grain = (x, y, z, nx, ny, nz, c) => { fonce(c, .86 + .2 * bruit(x * 11, y * 1.5, z * 11)); vers(c, BOUE, .45 * doux(.3, 0, y)); };
    return [...P.map((g, i) => [g, BOIS[i], { p: grain, rough: .88 }]), [cadre, '#bd945a', { p: grain, rough: .85 }], [fer, '#4c4f55', { metal: .7, rough: .45 }], [noir, '#1b1712', { rough: .9 }], [boite(l - .16, h - .12, w - .16, 0, h / 2, 0), '#1d150c', { rough: 1 }]].filter(q => [].concat(q[0]).length);
  }
  function carton(l, h, w, x, y, z, ry, L) {
    const p = g => tourne(g, 0, ry).translate(x, y, z), G = deform(pave(l, h, w, 0, h / 2, 0, .012, [2, 2, 2]), (a, b, c) => { const e = .02 * bruit(a * 4 + x * 9, b * 4 + y * 9, c * 4 + z * 9); return [a * (1 - Math.abs(e)), b + e * .5 * (b > h * .5), c + e * Math.sign(c) * .6]; });
    L[0].push(p(G)); L[1].push(p(boite(l * 1.003, h * .5, .06, 0, h * .752, 0)), p(boite(l * .98, .004, .06, 0, h + .004, 0))); for (const s of [-1, 1]) L[2].push(p(plaque([-l * .1, h * .3, s * (w / 2 + .006)], [l * .3, h * .3, s * (w / 2 + .006)], [l * .3, h * .62, s * (w / 2 + .006)], [-l * .1, h * .62, s * (w / 2 + .006)])));
    L[3].push(...[-1, 1].flatMap(s => suite(3, k => p(boite(l * (.3 - k * .06), .012, .002, l * .08, h * (.56 - k * .08), s * (w / 2 + .008))))));
  }
  const cartons = L => [[L[0], '#b98a55', { p: (x, y, z, nx, ny, nz, c) => fonce(c, .82 + .3 * bruit(x * 3.1, y * 3.3, z * 3.7)), rough: .9 }], [L[1], '#d9c08a', { rough: .35 }], [L[2], '#ecebe4', { rough: .6 }], [L[3], '#26262a', { rough: .7 }]].filter(q => q[0].length);
  function palette(l, w, y) { const G = []; for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) G.push(boite(.12, .085, .1, x * (l / 2 - .06), y + .062, z * (w / 2 - .05))); for (const z of [-1, 0, 1]) G.push(boite(l, .02, .1, 0, y + .01, z * (w / 2 - .05))); for (let k = 0; k < 7; k++) G.push(boite(l / 7 - .035, .022, w, (k - 3) * l / 7 * .985, y + .116, 0)); return G; }
  function caisse(o, th, r, v) {
    if (v === 0) { const L = ajuster(caisseBois(1.8, 1.7, 1.8, r), o); return { pieces: [...L, ...ruban(L, 1.02, .13, .25)], pret: 1, lampes: [[-.75, 1.83, -.75], [.75, 1.83, .75]], reflets: coins(.86, .16) }; }
    if (v === 1) { // palette de cartons cerclés
      const L = [[], [], [], []]; for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) carton(.575 - r() * .02, .51, .86 - r() * .03, (i - 1) * .59, .13 + k * .515, (j - .5) * .885, (r() - .5) * .05, L);
      const P = [...cartons(L), [palette(1.8, 1.8, 0), '#a37b48', { rough: .9, p: sale(.8) }], [[-.59, .59].flatMap(z => [boite(1.79, .006, .03, 0, 1.692, z), ...[-1, 1].map(s => boite(.006, 1.58, .03, s * .893, .9, z))]), '#20242c', { rough: .4 }], [[-1, 1].flatMap(s => [-1, 1].map(t => pave(.07, 1.56, .07, s * .87, .91, t * .87, .01))), '#d8d4c6', { rough: .6 }]];
      ajuster(P, o); return { pieces: [...P, ...ruban(P, .92, .14, .25)], pret: 1, lampes: [[-.75, 1.83, -.75], [.75, 1.83, .75]], reflets: coins(.87, .28) };
    }
    // cage en fil d'acier remplie de bouteilles de gaz et de bidons
    const fil = [], cadre = [], H = 1.7, X = .87; for (const s of [-1, 1]) for (let k = 1; k < 10; k++) { const t = -X + k * .174, y = .16 + k * .15; fil.push(barre([t, .14, s * X], [t, H - .03, s * X], .007, 3), barre([s * X, .14, t], [s * X, H - .03, t], .007, 3), barre([-X, y, s * X], [X, y, s * X], .007, 3), barre([s * X, y, -X], [s * X, y, X], .007, 3)); }
    for (const s of [-1, 1]) for (const t of [-1, 1]) cadre.push(pave(.06, H, .06, s * X, H / 2, t * X, .01)); for (const y of [.13, .92, H - .03]) for (const s of [-1, 1]) cadre.push(pave(X * 2, .05, .05, 0, y, s * X, .01), pave(.05, .05, X * 2, s * X, y, 0, .01)); cadre.push(boite(X * 2, .03, X * 2, 0, .13, 0));
    const bout = [[], [], []], col = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = (i - 1.5) * .41 + (r() - .5) * .02, z = (j - 1.5) * .41 + (r() - .5) * .02, h = .98 + r() * .16; bout[(i * 3 + j * 2 + (r() * 2 | 0)) % 3].push(tour([[.17, .15], [.185, .19], [.185, h], [.15, h + .1], [.06, h + .16], [.05, h + .2]], 12).translate(x, 0, z)); col.push(tour([[.085, h + .16], [.095, h + .2], [.095, h + .3], [.08, h + .33], [0, h + .33]], 8).translate(x, 0, z)); }
    const P = [[fil, '#aab0b5', { metal: .8, rough: .4 }], [cadre, '#d8a018', { p: rouille(.35, 3), rough: .5, metal: .2 }], [bout[0], '#c8401e', { p: rouille(.3), rough: .45, metal: .3 }], [bout[1], '#2a6b8e', { p: rouille(.3, 5), rough: .45, metal: .3 }], [bout[2], '#d9d6c8', { p: rouille(.4, 8), rough: .45, metal: .3 }], [col, '#3a3c40', { metal: .5, rough: .5 }]].filter(q => q[0].length);
    ajuster(P, o); return { pieces: [...P, ...ruban(P, .92, .15, .25)], pret: 1, lampes: [[-.8, 1.83, -.8], [.8, 1.83, .8]], reflets: coins(.88, .2) };
  }
  const coins = (d, y) => [-1, 1].flatMap(s => [-1, 1].map(t => [s * d, y, t * d]));

  function baril(o, th, r, v) {
    const R = .45, g0 = r() * 40, arc = (y0, y1, rr, a0 = 0, a1 = 2 * PI, n = 28) => nappe((u, w) => { const a = mel(a0, a1, u); return [Math.cos(a) * mel(rr[0], rr[1], w), mel(y0, y1, w), Math.sin(a) * mel(rr[0], rr[1], w)]; }, n, 1, a => [0, a[1], 0]);
    if (v === 1) { // balise de chantier en plastique
      const ray = y => mel(.405, .3, y / 1.02), S = [[.45, 0], [.45, .07], [.42, .1], [.405, .12]]; for (let k = 0; k < 5; k++) { const a = .14 + k * .18; S.push([ray(a), a], [ray(a + .15), a + .15], [ray(a + .165) - .014, a + .16], [ray(a + .17) - .014, a + .175]); } S.push([.29, 1.05], [.2, 1.07], [0, 1.07]);
      const bandes = suite(5, k => arc(.15 + k * .18, .285 + k * .18, [ray(.15 + k * .18) + .006, ray(.285 + k * .18) + .006]));
      return { pieces: [[tour(S, 28), '#f0560e', { rough: .5, p: sale(.7, g0), crease: .55 }], [bandes.filter((_, i) => i & 1), BLANC, refl(1.2)], [bandes.filter((_, i) => !(i & 1)), '#ff5a10', refl(1.1)], [tour([[.45, 0], [.452, .05], [.45, .075]], 28), GOMME, { rough: .9 }], [tuyau([[-.16, 1.06, 0], [-.13, 1.095, 0], [.13, 1.095, 0], [.16, 1.06, 0]], .018, 6, 4), '#d84a08', { rough: .5 }]], lampes: [[0, 1.24, 0]], reflets: [] };
    }
    const S = [[0, .03], [.42, .03], [.43, 0], [.45, 0], [.45, .03], [.435, .045]]; for (const y of [.36, .72]) S.push([.435, y - .18], [.435, y - .045], [.45, y - .015], [.45, y + .015], [.435, y + .045]); S.push([.435, .9], [.435, 1.05], [.45, 1.07], [.45, 1.1], [.43, 1.1]);
    const bosse = g => deform(g, (x, y, z) => { const a = Math.atan2(z, x), q = Math.hypot(x, z), k = q > .4 ? 1 - .13 * Math.exp(-(((a - 1) / .5) ** 2) - ((y - .56) / .16) ** 2) - .09 * Math.exp(-(((a + 1.9) / .4) ** 2) - ((y - .25) / .13) ** 2) + .008 * bruit(x * 6 + g0, y * 6, z * 6) : 1; return [x * k, y, z * k]; });
    if (v === 2) { // brasero : fût percé, braises et flammes
      const trous = [], P = tour([...S, [.415, 1.06], [.41, .5]], 32); for (const [y, n, d] of [[.2, 9, 0], [.5, 9, .35], [.84, 9, 0]]) for (let k = 0; k < n; k++) { const a = k / n * 2 * PI + d; trous.push(tourne(new THREE.CircleGeometry(.045, 10).scale(.8, 1.25, 1), 0, PI / 2 - a).translate(Math.cos(a) * .441, y, Math.sin(a) * .441)); }
      const braise = deform(disque(.41, 0, .93, 0, 20), (x, y, z) => [x, y + .05 * bruit(x * 9, 1, z * 9), z]), flamme = suite(7, k => { const a = k * .9, q = k ? .2 : 0, h = .3 + r() * .28; return deform(new THREE.ConeGeometry(.1, h, 7, 4), (x, y, z) => [x * (y < 0 ? 1.1 : .9) + .05 * Math.sin(y * 9 + k), y, z + .04 * Math.cos(y * 8 + k)]).translate(Math.cos(a) * q, .93 + h / 2, Math.sin(a) * q); });
      return { pieces: [[P, '#4a3a32', { p: rouille(1, g0), metal: .4, rough: .7 }], [trous, '#ff7a1a', { em: 5 }], [braise, '#ff4a10', { em: 3.5 }], [suite(6, k => barre([Math.cos(k * 2) * .3, .84, Math.sin(k * 2) * .3], [-Math.cos(k * 2 + 1) * .25, 1.09, -Math.sin(k * 2 + 1) * .25], .035, 6)), '#1c1512', { p: (x, y, z, nx, ny, nz, c, a) => { if (bruit(x * 9, y * 9, z * 9) > .2) { c[0] = 1; c[1] = .12; c[2] = .02; a[0] = 2; } }, rough: 1 }],
        [flamme.filter((_, i) => i & 1), '#ff8a1e', { em: 4, wind: .05, hors: 1 }], [flamme.filter((_, i) => !(i & 1)), '#ffc24a', { em: 5, wind: .04, hors: 1 }], ...[.36, .72].map(y => [arc(y - .013, y + .013, [.457, .457]), BLANC, { ...refl(1.4), hors: 1 }])], lampes: [], reflets: [] };
    }
    const c = th === 'canyon' ? '#c9531c' : '#1f6fb0', los = (q, z) => { const p = (a, b) => [Math.cos(q + a) * (.447 + z), .54 + b, Math.sin(q + a) * (.447 + z)]; return p; }, L = [];
    for (const q of [PI, PI / 2, -PI / 2, 0]) { const p = los(q, .004), i = los(q, .008), n = los(q, .012); L.push([plaque(p(-.36, 0), p(0, -.155), p(.36, 0), p(0, .155)), NOIR, { rough: .5, hors: 1 }], [plaque(i(-.31, 0), i(0, -.133), i(.31, 0), i(0, .133)), '#ff8a1c', { ...refl(1.1), hors: 1 }], [plaque(n(-.11, -.03), n(0, -.07), n(.1, -.03), n(.06, .03), n(0, .085), n(-.05, .025)), NOIR, { hors: 1 }]); }
    return { pieces: [[bosse(tour(S, 32)), c, { p: rouille(.55, g0), rough: .42, metal: .35, crease: .5 }], [disque(.43, 0, 1.075, 0, 24), c, { p: rouille(.8, g0), rough: .5, metal: .35 }], [[tour([[.05, 1.075], [.05, 1.098], [0, 1.098]], 8).translate(.25, 0, .1), tour([[.03, 1.075], [.03, 1.095], [0, 1.095]], 8).translate(-.26, 0, -.12)], '#8b8f94', { metal: .8, rough: .4 }],
      ...[.27, .81].map((y, i) => [arc(y - .055, y + .055, [.446, .446]), BLANC, { ...refl(1.3), hors: 1 }]), ...L], lampes: [[0, 1.24, 0]], reflets: [] };
  }

  /* ================= modèles : rocher, tronc, arbre ================= */
  // Bloc taillé : boule coupée par des plans au hasard, puis grain et fissures ; strates > 0 : ressauts horizontaux
  function caillou(L, h, l, r, n = 12, strates = 0) {
    const g = new THREE.IcosahedronGeometry(1, n), e = r() * 60, plans = suite(15, () => { const a = r() * 2 * PI, y = r() * 1.7 - .7, q = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * q, y, Math.sin(a) * q, .68 + r() * .24]; });
    const deja = new Map(); return deform(g, (x, y, z) => { // chaque sommet revient cinq ou six fois : calculé une seule fois
      const cle = Math.round(x * 2000) * 1e8 + Math.round(y * 2000) * 1e4 + Math.round(z * 2000), vu = deja.get(cle); if (vu) return vu;
      for (const [a, b, c, d] of plans) { const k = x * a + y * b + z * c - d; if (k > 0) { x -= a * k * .93; y -= b * k * .93; z -= c * k * .93; } }
      let k = 1 + .09 * fbm(x * 2.2 + e, y * 2.2, z * 2.2, 4) - .05 * doux(.1, 0, Math.abs(bruit(x * 1.7, y * 1.7 + e, z * 1.7)));
      if (strates) { const s = (y * strates + .3 * bruit(x * 1.5, e, z * 1.5)) % 1; k *= 1 - .09 * doux(.25, .8, (s + 1) % 1) * doux(1, .8, (s + 1) % 1) + .06 * bruit(e, Math.floor(y * strates + .1) * 0, 1); }
      const q = [x * k * L / 2, Math.max(-.32, y * k) * h * .76 + h * .243, z * k * l / 2]; deja.set(cle, q); return q;
    });
  }
  const ROCHE = { canyon: ['#b0603a', '#8a3f24', '#d59468'], boue: ['#7c7a70', '#57564e', '#a09c8c'], touge: ['#777a80', '#53565c', '#a3a5a8'], stade: ['#8d8c88', '#66665f', '#b3b1a8'], tokyo: ['#777a80', '#53565c', '#a3a5a8'] };
  function rocher(o, th, r, v) {
    const [c0, c1, c2] = (ROCHE[th] || ROCHE.touge).map(lin), e = r() * 40, vert = th === 'boue' || th === 'touge';
    const p = (x, y, z, nx, ny, nz, c, a) => {
      const f = fbm(x * 1.6 + e, y * (th === 'canyon' ? 5 : 1.8), z * 1.6, 4); vers(c, f > 0 ? c2 : c1, Math.min(1, Math.abs(f) * 1.7)); fonce(c, .9 + .16 * bruit(x * 14, y * 14, z * 14)); fonce(c, 1 - .55 * doux(.05, 0, Math.abs(bruit(x * 1.9 + e, y * 1.9, z * 1.9)))); fonce(c, .72 + .28 * doux(-.5, .5, ny));
      const m = doux(.45, .85, ny + .35 * fbm(x * 3, y * 3, z * 3 + e)) * (vert ? .85 : .4); vers(c, vert ? MOUSSE : lin('#d8a878'), m); if (bruit(x * 6 + 20, y * 6, z * 6) > .62) vers(c, lin(vert ? '#a9ab7c' : '#c98a5e'), vert ? .5 : .3); vers(c, BOUE, .5 * doux(.35, 0, y)); a[2] = .93;
    };
    const G = []; if (v === 0) G.push(caillou(3, 2.2, 3, r, 14)); else if (v === 1) G.push(caillou(2.2, 2.2, 2.5, r, 11).translate(-.4, 0, -.25), caillou(1.7, 1.35, 1.8, r, 9).rotateY(1).translate(.66, 0, .6), caillou(1.1, .8, 1, r, 6).translate(.95, 0, -.85)); else G.push(caillou(3, 2.2, 3, r, 15, 3.4));
    for (let k = 0; k < 7; k++) { const a = k * .9 + r() * .5, s = .25 + r() * .32; G.push(caillou(s * 1.3, s * .8, s, r, 3).rotateY(r() * 6).translate(Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3)); }
    const L = [[G, '#888888', { p, crease: .8 }]]; if (vert) L.push([suite(26, k => { const a = k * 2.4, d = 1.28 + r() * .12; return new THREE.ConeGeometry(.03, .2 + r() * .16, 3, 1, true).rotateZ((r() - .5) * .7).translate(Math.cos(a) * d, .1, Math.sin(a) * d); }), '#5d7a2e', { rough: .9, wind: .012 }]);
    ajuster(L, o); const sommet = haut(L, .9); return { pieces: [...L, ...ruban(L, .95, .15, .27)], pret: 1, lampes: [[sommet[0], sommet[1] + .11, sommet[2]]], reflets: [] };
  }
  // Point le plus haut près du centre (pour y poser un feu)
  function haut(L, d) { let b = [0, 0, 0]; for (const [G, , p = {}] of L) if (!p.hors) for (const g of [].concat(G)) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (a[i + 1] > b[1] && Math.hypot(a[i], a[i + 2]) < d) b = [a[i], a[i + 1], a[i + 2]]; } return b; }

  /* Bille de bois couchée le long de x : écorce crevassée, moins épaisse que le rayon visible de près ; coupes avec cernes et fentes */
  function bille(L, R, r, o = {}) {
    const e = r() * 50, nu = o.nu || 54, nv = o.nv || 34, bouleau = o.bouleau, ray = (x, a) => { const c = Math.cos(a), s = Math.sin(a), b = Math.abs(bruit(c * R * 14 + e, s * R * 14, x * 1.6)); return R * (1 + .05 * bruit(x * .9 + e, c, s) + (o.evase || 0) * doux(.55, 1, x / L * 2) * (1 + .35 * Math.cos(a * 4 + e))) - (bouleau ? .006 : .034 * doux(.35, 0, b)); };
    const fin = (x, a) => o.casse && x > L / 2 - .001 ? -.5 * Math.abs(bruit(Math.cos(a) * 5, Math.sin(a) * 5, e)) - .1 : 0, courbe = x => .05 * Math.sin(x * 1.1 + e) * (o.courbe ?? 1), pt = (x, a, k = 1) => { const q = ray(x, a) * k; return [x + fin(x, a) * 1, Math.sin(a) * q + courbe(x), Math.cos(a) * q]; };
    const corps = nappe((u, w) => pt(mel(-L / 2, L / 2, u), w * 2 * PI), nu, nv, a => [a[0], courbe(a[0]), 0]), bouts = [-1, 1].map(s => nappe((u, w) => { const p = pt(s * L / 2, w * 2 * PI, .97 * u); if (o.casse && s > 0) p[0] = L / 2 - .1 - .5 * Math.abs(bruit(p[2] * 9, p[1] * 9, e)); return p; }, 11, 26, [0, 0, 0]));
    const ecorce = (x, y, z, nx, ny, nz, c, a) => {
      const q = Math.atan2(y, z), co = Math.cos(q), si = Math.sin(q), b = Math.abs(bruit(co * R * 14 + e, si * R * 14, x * 1.6));
      if (bouleau) { const t = bruit(x * 16, co * 1.7 + e, si * 1.7) > .42 || bruit(x * 2.2, co * 3, si * 3 + e) > .62; if (t) vers(c, SUIE, .85); fonce(c, .88 + .14 * bruit(x * 5, y * 9, z * 9)); } else { fonce(c, .45 + .8 * doux(.02, .4, b)); fonce(c, .9 + .2 * bruit(x * 6, y * 6, z * 6)); }
      const m = doux(.35, .8, ny + .5 * fbm(x * 1.8 + e, 1, z * 3)) * (o.mousse ?? .9); vers(c, lin(bruit(x * 9, y * 9, z * 9) > 0 ? '#5d7f2a' : '#3f5a1e'), m); a[2] = .95;
    };
    const cernes = (x, y, z, nx, ny, nz, c) => { const q = Math.hypot(y - courbe(x), z), a = Math.atan2(y, z), k = q / R; if (k > .9) { vers(c, lin('#4a3422'), .85); return; } fonce(c, .74 + .3 * Math.sin(k * 38 + 1.5 * bruit(a * 2, e, 1)) * .5 + (k < .4 ? -.12 : .06)); fonce(c, 1 - .7 * doux(.09, 0, Math.abs(Math.sin((a - e) * .5))) * doux(.95, .1, k)); };
    return { corps: [corps, bouleau ? '#dcd8cc' : '#6e5138', { p: ecorce, crease: .5 }], bouts: [bouts, '#cfa166', { p: cernes, rough: .8, crease: .7 }], ray };
  }
  function tronc(o, th, r, v) {
    const L = 6.5, P = [];
    if (v === 1) { // trois grumes tenues par des chaînes
      const R = .245; for (const [y, z, d] of [[R, -R, .1], [R, R, 0], [R * 2.73, 0, .15]]) { const b = bille(L - d, R, r, { nu: 40, nv: 20, mousse: .35, courbe: .25 }); for (const q of [b.corps, b.bouts]) P.push([[].concat(q[0]).map(g => g.rotateX(r() * 6).translate(0, y, z)), q[1], { ...q[2], p: decale(q[2].p, y, z) }]); }
      const ch = []; for (const x of [-1.9, 1.9]) { const H = [[0, -R * 2.05], [R * .9, -R * 2.05], [R * 2.9, -R * .95], [R * 3.78, 0], [R * 2.9, R * .95], [R * .9, R * 2.05], [0, R * 2.05]]; for (let i = 1; i < H.length; i++) { const [a, b] = [H[i - 1], H[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .062); for (let k = 0; k < n; k++) { const t = (k + .5) / n; ch.push(tourne(new THREE.TorusGeometry(.026, .009, 3, 6).scale(1, 1.5, 1), k & 1 ? PI / 4 : 0, k & 1 ? PI / 2 : 0).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.atan2(b[1] - a[1], b[0] - a[0]))).translate(x, mel(a[0], b[0], t), mel(a[1], b[1], t))); } } }
      P.push([ch, '#8d9298', { metal: .85, rough: .35, crease: .3 }]); ajuster(P, o);
    } else {
      const R = .4, b = bille(L, R, r, v === 2 ? { bouleau: 1, casse: 1, mousse: .3, courbe: .8 } : { evase: .12, mousse: .95 }); P.push(b.corps, b.bouts); const bris = [];
      if (v === 2) for (let k = 0; k < 22; k++) { const a = r() * 6.3, q = Math.sqrt(r()) * R * .85, l = .25 + r() * .5; bris.push(new THREE.ConeGeometry(.02 + r() * .035, l, 4).rotateZ(-PI / 2 + (r() - .5) * .25).translate(L / 2 - .45 + l / 2 + r() * .12, Math.sin(a) * q, Math.cos(a) * q)); }
      const br = [], bo = []; for (const [x, a] of [[-2.3, .7], [-1, 2.3], [.4, .9], [1.5, 1.9], [2.2, 2.7]]) { const q = R * .85, y = Math.sin(a), z = Math.cos(a), l = .12 + r() * .06; br.push(barre([x, y * q, z * q], [x + .09, y * (q + l), z * (q + l)], .085, 8, .055)); bo.push(barre([x + .09, y * (q + l), z * (q + l)], [x + .092, y * (q + l + .004), z * (q + l + .004)], .052, 8, .05)); }
      P.push([br, v === 2 ? '#cfcabd' : '#57402c', { rough: .95 }], [[...bo, ...bris], '#d3a76c', { rough: .85 }]);
      const ch = [], pied = [], mou = []; for (let k = 0; k < (v ? 5 : 12); k++) { const x = -2.8 + r() * 5.4, a = r() < .5 ? .3 + r() * .4 : PI - .3 - r() * .4, y = Math.sin(a) * R, z = Math.cos(a) * R, s = .05 + r() * .06; ch.push(new THREE.SphereGeometry(s, 9, 4, 0, 2 * PI, 0, PI / 2).scale(1, .5, 1).translate(x, y + .02, z * 1.02)); pied.push(new THREE.CylinderGeometry(s * .9, s * .5, .02, 9).translate(x, y + .012, z * 1.02)); }
      if (!v) for (let k = 0; k < 16; k++) { const x = -3 + r() * 6, a = .9 + r() * 1.4; mou.push(new THREE.IcosahedronGeometry(.1 + r() * .11, 2).scale(1.5, .4, 1).translate(x, Math.sin(a) * R * .99, Math.cos(a) * R)); }
      P.push([ch, '#d98a3c', { rough: .7 }], [pied, '#f0dcb8', { rough: .8 }]); if (mou.length) P.push([mou, '#55752a', { rough: 1, p: (x, y, z, nx, ny, nz, c) => fonce(c, .75 + .5 * bruit(x * 25, y * 25, z * 25)) }]); ajuster(P, o);
    }
    // anneaux réfléchissants et bouts peints
    const A = [[], []]; for (const x0 of [-2.75, 0, 2.55]) for (let k = 0; k < 4; k++) { const x = x0 + (k - 1.5) * .15, pts = contourX(P, x, .16); if (pts.length > 2) A[k & 1].push(nappe((u, w) => { const q = pts[Math.round(w * (pts.length - 1))]; return [x + (u - .5) * .145, q[0], q[1]]; }, 1, pts.length - 1, [x, .45, 0])); }
    return { pieces: [...P, [A[0], BLANC, { ...refl(1.2), libre: 1, crease: .3 }], [A[1], ROUGE, { ...refl(1.2), libre: 1, crease: .3 }]], pret: 1, lampes: [[-1.4, .96, 0], [1.35, .96, 0]], reflets: [] };
  }
  const decale = (p, y, z) => (a, b, c, nx, ny, nz, C, A) => p(a, b - y, c - z, nx, ny, nz, C, A);
  // Contour de la coupe en x (fermé, à 1,2 cm de la surface), dans le plan (y, z)
  function contourX(L, x, e) {
    const Q = []; for (const [G, , p = {}] of L) if (!p.hors) for (const g of [].concat(G)) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - x) < e) Q.push([a[i + 1], a[i + 2]]); } if (Q.length < 5) return [];
    const S = suite(26, k => { const t = k / 25 * 2 * PI, c = Math.cos(t), s = Math.sin(t); let m = 0; for (const [y, z] of Q) m = Math.max(m, (y - .42) * s + z * c); return [t, m]; });
    return S.map(([t], k) => { const a = S[k], b = S[(k + 1) % 25], d = b[0] - a[0] + (k >= 24 ? 2 * PI : 0) || .25, m = a[1] + .012, n = b[1] + .012, y = (m * Math.sin(a[0]) * 1 + (n - m * Math.cos(d)) / Math.sin(d) * Math.cos(a[0])), z = m * Math.cos(a[0]) - (n - m * Math.cos(d)) / Math.sin(d) * Math.sin(a[0]); return [Math.max(.004, y + .42), z]; });
  }

  function arbre(o, th, r, v) {
    const H = v === 2 ? 9 : 8.3, e = r() * 30, ray = (y, a) => (.27 + .23 * doux(1.1, 0, y) * (.8 + .35 * Math.cos(a * 5 + e)) + .17 * doux(3.4, .6, y)) * (1 - .6 * doux(2, 9, y)), dx = y => .1 * Math.sin(y * .55 + e) * doux(1.5, 5, y), dz = y => .1 * Math.cos(y * .5 + e) * doux(1.5, 5, y);
    const creux = (y, a) => Math.abs(bruit(Math.cos(a) * 5 + e, y * 1.5, Math.sin(a) * 5)), tige = nappe((u, w) => { const y = H * u ** 1.25, a = w * 2 * PI, q = ray(y, a) - .03 * doux(.35, 0, creux(y, a)); return [Math.cos(a) * q + dx(y), v === 2 && u === 1 ? y - .7 * Math.abs(bruit(a * 3, e, 2)) : y, Math.sin(a) * q + dz(y)]; }, 46, 26, a => [dx(a[1]), a[1], dz(a[1])]);
    const p = (x, y, z, nx, ny, nz, c) => { fonce(c, .45 + .85 * doux(.02, .4, creux(y, Math.atan2(z - dz(y), x - dx(y))))); vers(c, MOUSSE, .6 * doux(.2, .55, fbm(x * 2 + e, y * .8, z * 2) + .22 * doux(2, 0, y))); };
    const L = [[tige, v === 2 ? '#8a8073' : v ? '#75654f' : '#7b5236', { p, crease: .5, rough: .95 }]], br = [], feu = [[], [], []], coeur = [];
    const n = v === 2 ? 9 : 10; for (let k = 0; k < n; k++) { const a = k * 2.4 + e, y = 5.6 + k * (v === 2 ? .33 : .22), l = (v === 2 ? 1.5 : 1.75) * (1 - k * .05), A = [dx(y), y, dz(y)], B = [Math.cos(a) * l, y + .55 + (v === 2 ? .5 : 0), Math.sin(a) * l], M = [Math.cos(a) * l * .5, y + .38, Math.sin(a) * l * .5]; br.push(barre(A, M, .085 - k * .005, 6, .055), barre(M, B, .055, 6, .02));
      if (v === 2) { for (const t of [-.5, .5]) br.push(barre(M, [Math.cos(a + t) * l * .95, y + .75, Math.sin(a + t) * l * .95], .032, 5, .01)); continue; }
      const R = v ? 1 : .85; for (const [c, s] of [[B, R], [[Math.cos(a + .9) * l * .55, y + .85, Math.sin(a + .9) * l * .55], R * .9]]) { const cy = Math.min(c[1], 8.35), pl = v ? .75 : .5; coeur.push(deform(new THREE.IcosahedronGeometry(s * .62, 3), (x, y, z) => { const q = .8 + .35 * bruit(x * 5 + k, y * 5, z * 5); return [x * q, y * q * pl, z * q]; }).translate(c[0], cy, c[2]));
        for (let i = 0; i < 110; i++) { const u = r() * 2 - 1, t = r() * 2 * PI, q = Math.sqrt(1 - u * u), d = s * (.62 + r() * .4), P0 = [c[0] + Math.cos(t) * q * d, cy + u * d * pl, c[2] + Math.sin(t) * q * d], f = v ? .2 : .3, b = r() * 6.3, w = v ? .095 : .034, X = Math.cos(b), Z = Math.sin(b), y1 = (r() - .35) * .16; feu[(u > .3 ? 0 : u > -.3 ? 1 : 2)].push(P0[0] - Z * w, P0[1], P0[2] + X * w, P0[0] + X * f, P0[1] + y1, P0[2] + Z * f, P0[0] + Z * w, P0[1] + .02, P0[2] - X * w, P0[0] + Z * w, P0[1] + .02, P0[2] - X * w, P0[0] + X * f, P0[1] + y1, P0[2] + Z * f, P0[0] - Z * w, P0[1], P0[2] + X * w); } } }
    const vert = v ? ['#7f9c3a', '#5d7d2c', '#3d5820'] : ['#4f7d3c', '#37602c', '#24431f']; L.push([br, v === 2 ? '#8d8477' : '#5e4632', { rough: .95, hors: 1 }]); if (v !== 2) { feu.forEach((f, i) => L.push([brute(f), vert[i], { rough: .85, wind: .035, hors: 1, p: (x, y, z, nx, ny, nz, c) => fonce(c, .75 + .5 * bruit(x * 3, y * 3, z * 3)) }])); L.push([coeur, v ? '#4a6626' : '#2c5027', { rough: 1, wind: .03, hors: 1, crease: .2, p: (x, y, z, nx, ny, nz, c) => fonce(c, (.55 + .45 * doux(-.6, .7, ny)) * (.8 + .5 * bruit(x * 6, y * 6, z * 6))) }]); }
    else L.push([suite(9, k => new THREE.CylinderGeometry(.12 - k * .006, .09, .04, 10, 1, false, 0, PI).rotateY(k * 1.3).translate(Math.sin(k) * .2, 1.7 + k * .3, Math.cos(k) * .2)), '#d9b27a', { rough: .8, hors: 1 }]);
    // hauteur totale : le feuillage monte jusqu'à o.haut ; la largeur solide est celle du pied
    { const a = tige.attributes.position.array; let m = 0; for (let i = 0; i < a.length; i += 3) if (a[i + 1] < .3) m = Math.max(m, Math.hypot(a[i], a[i + 2])); const k = o.L / 2 / m; for (const [G] of L) for (const g of [].concat(G)) deform(g, (x, y, z) => { const q = mel(k, 1, doux(1, 5, y)); return [x * q, Math.min(o.haut, y), z * q]; }); }
    const B = []; for (const y of [1.0, 1.35, 1.7]) B.push(...ruban(L, y, .16, .3)); return { pieces: [...L, ...B], pret: 1, lampes: [[-.42, 2.05, 0], [.42, 2.05, 0]], reflets: [] };
  }

  /* ================= modèles : épave de voiture ================= */
  const courbe = P => x => { for (let i = 1; i < P.length; i++) if (x <= P[i][0]) return mel(P[i - 1][1], P[i][1], Math.max(0, (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]))); return P[P.length - 1][1]; };
  const roue = (R, w, plat, jante = 1) => { // pneu à plat : le bas s'écrase et s'élargit
    const P = [[R * .62, -w * .42], [R * .66, -w * .5], [R * .92, -w * .5], [R, -w * .36], [R, w * .36], [R * .92, w * .5], [R * .66, w * .5], [R * .62, w * .42]], ecrase = g => deform(g, (x, y, z) => { const k = doux(-R + plat * 2.2 + .001, -R, y); return [x * (1 + k * .12), Math.max(y, -R + plat), z * (1 + k * .35)]; });
    const pneu = ecrase(deform(tour(P, 24), (x, y, z) => { const q = Math.hypot(x, z), k = q > R * .98 ? 1 - .03 * (Math.round(Math.atan2(z, x) / PI * 12) & 1) : 1; return [x * k, y, z * k]; }).rotateX(PI / 2));
    const met = [tour([[R * .62, -w * .42], [R * .56, -w * .3], [R * .56, w * .3], [R * .62, w * .42]], 18).rotateX(PI / 2), ...[-1, 1].map(s => new THREE.CircleGeometry(R * .16, 10).rotateY(s < 0 ? PI : 0).translate(0, 0, s * w * .4))]; for (const s of [-1, 1]) for (let k = 0; k < 5; k++) met.push(boite(R * .5, R * .13, .03, R * .33, 0, s * w * .33).rotateZ(k * PI * .4));
    return { pneu: jante === 2 ? [] : [pneu], met, creux: [new THREE.CylinderGeometry(R * .55, R * .55, w * .4, 14).rotateX(PI / 2)] };
  };
  // Éclats restés dans un cadre de vitre : triangles plantés le long du segment a-b, pointés vers c
  const eclats = (a, b, c, n, r) => brute(suite(n, k => { const t0 = k / n, t1 = (k + 1) / n, f = .06 + r() ** 2 * .42, m = (t0 + t1) / 2 + (r() - .5) * .1, P = t => a.map((v, i) => mel(v, b[i], t)), q = P(m).map((v, i) => mel(v, c[i], f)); return [...P(t0), ...P(t1), ...q, ...P(t0), ...q, ...P(t1)]; }).flat());
  function voiture(o, th, r, v) {
    const brule = v === 2, X = 2.2, g0 = r() * 40, coul = { tokyo: ['#c9ccd2', '#c8291c'], canyon: ['#5f8f8a', '#c98a2a'] }[th] || ['#2f66a8', '#b8291c'], teinte = brule ? '#6a4632' : coul[v];
    const ceint = courbe([[-2.2, .72], [-2.12, .9], [-1.9, .955], [-1.2, .965], [.6, .93], [.95, .9], [1.8, .76], [2.08, .64], [2.2, .52]]), bas = x => .19 + .09 * doux(1.75, 2.2, Math.abs(x)), plan = x => .945 * (1 - .13 * doux(1.5, 2.2, Math.abs(x)) ** 2);
    const aile = x => .022 * (Math.exp(-(((x - 1.36) / .38) ** 2)) + Math.exp(-(((x + 1.34) / .38) ** 2)));
    // Froissement commun à toutes les pièces : avant enfoncé, capot plié, porte gauche pliée
    const choc = (x, y, z) => {
      const k = doux(.95, 2.25, x), p = Math.exp(-(((x + .15) / .55) ** 2) - ((y - .58) / .3) ** 2) * doux(.3, .9, z), e = bruit(x * 3 + g0, y * 3, z * 3);
      return [x - k * (.24 + .2 * z / .9 + .1 * e), y + k * (.05 * Math.sin(x * 15 + z * 2) + .05 * e) * doux(.3, .7, y) + .19 * Math.exp(-(((x - 1.42) / .22) ** 2)) * doux(.62, .75, y) * doux(1.05, .2, Math.abs(z)) - .05 * doux(1.2, 1.4, y) * (1 + e), z - p * .17 - k * .06 * z * (1 + e) + .008 * bruit(x * 8, y * 8, z * 8 + g0)];
    }, F = G => [].concat(G).map(g => deform(g, choc));
    const cote = (x, w) => { const b = bas(x), h = ceint(x), W = plan(x), S = [[b, .9], [b + .05, .965], [.34, .99], [.46, 1], [.6, .995], [h - .13, .985], [h - .05, .965], [h - .015, .935], [h, .89]], n = S.length - 1, k = Math.min(n - 1, Math.floor(w * n + 1e-6)), t = w * n - k; let y = mel(S[k][0], S[k + 1][0], t); const z = mel(S[k][1], S[k + 1][1], t) * W + aile(x) * doux(.95, .5, y); for (const c of [1.36, -1.34]) { const d = Math.abs(x - c); if (d < .39) y = Math.max(y, .32 + Math.sqrt(Math.max(0, .1521 - d * d)) * .98); } return [y, z]; };
    const xs = u => { const x = -X + 2 * X * u; return x; }, tole = [], noir = [], chrome = [], verre = [], sieges = [], rouge = [], blanc = [], joints = [];
    for (const s of [-1, 1]) { tole.push(nappe((u, w) => { const [y, z] = cote(xs(u), w); return [xs(u), y, s * z]; }, 60, 14, a => [a[0], a[1] > .3 ? .5 : .5, 0])); for (const c of [1.36, -1.34]) noir.push(nappe((u, w) => { const a = -.15 + u * (PI + .3); return [c + Math.cos(a) * .388, .32 + Math.sin(a) * .385, s * mel(.93, .55, w)]; }, 14, 1), nappe((u, w) => { const a = -.15 + u * (PI + .3); return [c + Math.cos(a) * .388 * w, .32 + Math.sin(a) * .385 * w, s * .56]; }, 12, 1, [c, .4, 0])); }
    const dessus = (a, b, n) => nappe((u, w) => { const x = mel(a, b, u), t = w * 2 - 1, h = ceint(x); return [x, h + .035 * (1 - t * t) - (Math.abs(Math.abs(t) - .55) < .1 ? .006 : 0), t * plan(x) * .89]; }, n, 10, [0, -5, 0]);
    tole.push(dessus(.88, X, 18), dessus(-X, -1.55, 8)); for (const s of [-1, 1]) tole.push(nappe((u, w) => { const [y, z] = cote(s * X, u); return [s * X + s * .05 * (1 - (w * 2 - 1) ** 2), y, z * (w * 2 - 1)]; }, 8, 8, [0, .4, 0]));
    // pavillon et montants
    const toit = (x, z) => 1.4 - .05 * (z / .62) ** 2 - .035 * ((x + .45) / .75) ** 2, pav = nappe((u, w) => { const x = mel(-1.2, .28, u), z = mel(-.63, .63, w); return [x, toit(x, z), z]; }, 12, 10, [0, 0, 0]); tole.push(pav); noir.push(envers(pav.clone().translate(0, -.03, 0)));
    const poutre = (a, b, l, w) => { const g = pave(l, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), w, 0, 0, 0, .012), M = new THREE.Matrix4(), y = new V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new V(1, 0, 0).addScaledVector(y, -y.x).normalize(); M.makeBasis(x, y, x.clone().cross(y)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g.applyMatrix4(M); };
    for (const s of [-1, 1]) tole.push(poutre([.93, .9, s * .8], [.26, 1.35, s * .62], .07, .05), poutre([-.32, .92, s * .82], [-.36, 1.36, s * .64], .09, .05), poutre([-1.68, .94, s * .78], [-1.16, 1.34, s * .62], .2, .05), poutre([-1.2, 1.345, s * .63], [.28, 1.345, s * .63], .05, .05), pave(2.5, .06, .06, -.35, .94, s * .83, .02));
    // vitres : pare-brise étoilé, vitres cassées, une vitre encore entière
    if (!brule) {
      const pb = (a, b) => [mel(.92, .27, b), mel(.925, 1.35, b) + .015, mel(-.77, -.6, b) * -a]; verre.push(...deuxFaces(nappe((u, w) => pb(u * 2 - 1, w), 6, 4)));
      for (const [cx, cy] of [[.45, .5], [-.35, .62]]) for (let k = 0; k < 13; k++) { const a = k / 13 * 2 * PI + r() * .3, l = .15 + r() * .4; let p = [cx, cy]; for (let j = 0; j < 3; j++) { const q = [p[0] + Math.cos(a + (r() - .5) * .5) * l * .5, p[1] + Math.sin(a + (r() - .5) * .5) * l * .7], c = (P, d) => { const g = pb(Math.max(-.97, Math.min(.97, P[0])), Math.max(.03, Math.min(.97, P[1] + d))); return [g[0] + .006, g[1] + .008, g[2]]; }; blanc.push(plaque(c(p, 0), c(q, 0), c(q, .012), c(p, .012))); p = q; } }
      for (const s of [-1, 1]) { const A = [.78, .96, s * .82], B = [-.26, .96, s * .83], C = [-.3, 1.33, s * .65], D = [.26, 1.33, s * .64], E = [-.4, .96, s * .83], G = [-1.45, .97, s * .8], H = [-1.1, 1.32, s * .64], I = [-.42, 1.33, s * .65]; if (s < 0) verre.push(plaque(E, G, H, I)); else verre.push(eclats(E, G, H, 9, r), eclats(H, I, G, 5, r)); verre.push(eclats(A, B, C, 10, r), eclats(D, C, B, 6, r)); }
      verre.push(eclats([-1.74, .96, -.7], [-1.74, .96, .7], [-1.2, 1.34, 0], 13, r), eclats([-1.2, 1.34, -.58], [-1.2, 1.34, .58], [-1.74, .96, 0], 9, r));
    }
    // habitacle
    noir.push(boite(2.5, .04, 1.5, -.35, .3, 0), ...[-1, 1].map(s => boite(2.5, .55, .03, -.35, .58, s * .7)), boite(.05, .5, 1.5, .9, .6, 0), boite(.05, .55, 1.5, -1.6, .62, 0)); const ph = tuyau(suite(17, k => { const a = k / 16 * 2 * PI; return [.42 + Math.sin(a) * .06, .93 + Math.sin(a) * .16, .38 + Math.cos(a) * .17]; }), .014, 5, 1); noir.push(ph, pave(.32, .2, 1.46, .72, .82, 0, .06));
    for (const s of [-1, 1]) sieges.push(pave(.5, .14, .48, .0, .48, s * .37, .05), pave(.13, .58, .46, 0, 0, 0, .05).rotateZ(.22).translate(-.29, .78, s * .37), pave(.09, .17, .24, -.37, 1.13, s * .37, .04)); sieges.push(pave(.46, .16, 1.3, -1.0, .48, 0, .05), pave(.12, .5, 1.3, 0, 0, 0, .05).rotateZ(.25).translate(-1.32, .76, 0));
    // faces avant et arrière, portes, détails
    const g2 = x => [-1, 1].map(s => s * x); noir.push(boite(.05, .16, .95, X + .02, .5, 0), ...suite(3, k => boite(.02, .012, .93, X + .055, .45 + k * .05, 0))); const pc = tourne(pave(.13, .2, 1.72, 0, 0, 0, .05, [2, 3, 9]), .09, 0, 0); noir.push(deform(pc, (x, y, z) => [x + X + .02 - .1 * z * z, y + .3 + .03 * Math.sin(z * 5), z]), pave(.12, .2, 1.74, -X + .02, .36, 0, .05));
    chrome.push(...g2(.66).map(z => pave(.05, .15, .34, X - .04, .58, z, .03)), ...g2(.62).map(z => pave(.09, .02, .02, .1, .74, z * 1.47, .006)), ...[-.62].flatMap(x => g2(.9).map(z => pave(.12, .025, .025, x, .76, z * 1.03, .008))), barre([-2.0, .23, .5], [-2.26, .23, .5], .035, 9)); rouge.push(...g2(.66).map(z => pave(.05, .13, .36, -X + .0, .74, z, .02)));
    const lignes = (x0, y0, y1) => { for (const s of [-1, 1]) joints.push(nappe((u, w) => { const y = mel(y0, y1, u); let best = [0, 1]; for (let k = 0; k <= 40; k++) { const q = cote(x0, k / 40); if (Math.abs(q[0] - y) < Math.abs(best[0] - y)) best = q; } return [x0 + (w - .5) * .016, y, s * (best[1] + .004)]; }, 6, 1, [x0, y0, 0])); }; for (const x of [.78, -.33, -1.2]) lignes(x, x === -1.2 ? .74 : .3, .88);
    for (const s of [-1, 1]) joints.push(boite(2.0, .012, .006, -.2, .285, s * .93)); const pl = [plaque([X + .1, .33, -.26], [X + .1, .33, .26], [X + .1, .45, .26], [X + .1, .45, -.26]), plaque([-X - .05, .5, -.26], [-X - .05, .5, .26], [-X - .05, .62, .26], [-X - .05, .62, -.26])], num = [...chiffres('27-418', .075, (a, b) => [X + .106, .352 + b, -a]), ...chiffres('27-418', .075, (a, b) => [-X - .056, .522 + b, a])];
    tole.push(pave(.2, .13, .1, .74, 1.0, -.95, .04)); noir.push(tuyau([[.74, .9, .9], [.76, .78, .96], [.75, .66, .95]], .012, 4, 3)); tole.push(tourne(pave(.2, .13, .1, 0, 0, 0, .04), 1.2, .2, 0).translate(.75, .62, .96));
    // dessous : plancher, ligne d'échappement, essieux
    noir.push(boite(3.6, .05, 1.35, -.1, .22, 0)); const sous = [boite(.5, .12, .5, 1.3, .22, 0), boite(.6, .14, .32, -1.75, .22, -.3), barre([1.36, .32, -.7], [1.36, .32, .7], .035), barre([-1.34, .32, -.7], [-1.34, .32, .7], .045), tuyau([[1.1, .17, .1], [.4, .16, .2], [-.9, .16, .2], [-1.2, .2, .45], [-2.0, .2, .5]], .035, 7, 4)];
    const R = [], M = [], T = []; for (const [i, [x, s]] of [[1.36, -1], [1.36, 1], [-1.34, -1], [-1.34, 1]].entries()) { const q = roue(.33, .21, brule ? 0 : [.075, .1, .04, .085][i], brule ? 2 : 1), pose = L => L.map(g => tourne(g, 0, i === 1 ? .45 : i ? 0 : .3, 0).translate(x - (i < 2 ? .06 : 0), .33 - (brule ? .1 : [.075, .1, .04, .085][i]), s * .82)); R.push(...pose(q.pneu)); M.push(...pose(q.met)); T.push(...pose(q.creux)); }
    const peint = brule ? (x, y, z, nx, ny, nz, c, a) => { const f = fbm(x * 2 + g0, y * 2, z * 2, 4); vers(c, SUIE, doux(-.05, .35, f)); vers(c, lin('#b3aca2'), .5 * doux(.15, .5, fbm(x * 4, y * 4 + g0, z * 4)) * doux(0, .6, ny)); fonce(c, .85 + .25 * bruit(x * 11, y * 11, z * 11)); a[1] = 0; } : (x, y, z, nx, ny, nz, c, a) => {
      const e = Math.max(doux(1.2, 2, x), Math.exp(-(((x + .15) / .6) ** 2)) * (z > .7 ? 1 : 0)), k = doux(.3, .5, fbm(x * 5 + g0, y * 5, z * 5) + e * .28); vers(c, k > .5 ? lin('#83868a') : ROUILLE, k * .85); a[2] = mel(a[2], .8, k); if (fbm(x * 1.4 + 9, y * 6, z * 1.4 + g0) > .3) { vers(c, POUSSIERE, .4); a[2] += .25; } vers(c, th === 'tokyo' ? SUIE : POUSSIERE, .6 * doux(.5, .2, y)); };
    const sieg = brule ? [boite(.4, .5, .4, 0, .6, -.4), boite(.4, .5, .4, 0, .6, .4)] : F(sieges), t = brule ? '#1d1815' : '#17181b', L = [[F(tole), teinte, { p: peint, rough: brule ? .95 : .3, metal: brule ? .25 : .4, crease: .72, tint: 1 }], [F(noir), t, { rough: .8 }], [sieg, brule ? '#38261c' : '#4a4038', { rough: .9 }], [F(sous), '#4b423b', { p: rouille(.9, 2), metal: .5, rough: .7 }], [R, GOMME, { p: sale(.9), rough: .9, crease: .5 }], [M, brule ? '#75604f' : '#a9aeb3', { p: rouille(brule ? .9 : .2), metal: .7, rough: .4 }], [T, '#191613', { rough: 1 }]].filter(q => q[0].length);
    if (!brule) L.push([F(verre), '#1b2b30', { rough: .06, metal: .45 }], [F(blanc), '#dfe8ea', { em: .25, hors: 1 }], [F(chrome), '#cfd4d8', { metal: .85, rough: .22 }], [F(rouge), '#d81a10', refl(1.3)], [F(joints), '#08090a', { rough: 1 }], [F(pl), '#ecece2', { ...refl(.35) }], [F(num), '#15233a', { rough: .6, hors: 1 }]);
    else L.push([suite(9, k => tourne(new THREE.CircleGeometry(.05 + r() * .07, 7), -PI / 2 + (r() - .5) * .6, 0, 0).translate(-1.2 + r() * 2.1, .4 + r() * .2, (r() - .5) * 1.1)), '#ff4a12', { em: 4, hors: 1 }]);
    if (v === 1) for (const [G] of L) for (const g of [].concat(G)) deform(g, (x, y, z) => [x, 1.4 - Math.min(y, 1.33 + .05 * bruit(x * 5, 1, z * 5)), -z]); // sur le toit
    ajuster(L, o); const y = v === 1 ? .9 : .56, bandes = v === 1 ? [] : [[], []]; if (bandes.length) for (const s of [-1, 1]) for (let k = 0; k < 7; k++) bandes[k & 1].push(plaque([-.95 + k * .26, .3, s * .955], [-.95 + k * .26 + .26, .3, s * .955], [-.95 + k * .26 + .26, .42, s * .955], [-.95 + k * .26, .42, s * .955]));
    if (v !== 1) L.push([bandes[0], BLANC, { ...refl(.9), libre: 1 }], [bandes[1], ROUGE, { ...refl(.9), libre: 1 }]); else L.push(...ruban(L, .82, .12, .25));
    const lampes = v === 1 ? [[-1.4, 1.52, 0], [1.4, 1.52, 0]] : [[-.45, 1.5, 0], [1.9, .82, -.6], [-2, .98, .6], [-2, .98, -.6]];
    return { pieces: L, pret: 1, lampes, reflets: [-1, 1].flatMap(s => [-1, 1].map(q => [s * 2.16, y, q * .72])) };
  }

  /* ================= modèles : bus ================= */
  function bus(o, th, r, v) {
    const X = 5.25, W = 1.3, H = 3, g0 = r() * 30, tole = [], noir = [], verre = [], alu = [], sieges = [], jaune = [], lum = [], rouge = [], bande = [], vert = [], couche = v === 1, c = th === 'canyon' || v === 2 ? '#e3a41c' : th === 'tokyo' ? '#dfe4e6' : '#e9e4d2', c2 = v === 2 ? '#1c1d20' : th === 'tokyo' ? '#1f8a5a' : '#c9361f';
    const choc = (x, y, z) => { const e = bruit(x * 1.7 + g0, y * 1.7, z * 1.7), k = doux(4.2, 5.3, x); return [x - k * .22 * (1 + e) * doux(2.6, .6, y), y + .02 * e, z - Math.sign(z) * (.05 * Math.max(0, e) + .16 * Math.exp(-(((x + 1.8) / .9) ** 2) - ((y - .9) / .4) ** 2) * (z > 0 ? 1 : 0))]; }, F = G => G.map(g => deform(g, choc));
    const rx = [-3.3, 3.2], bord = (x, y) => { for (const q of rx) { const d = Math.abs(x - q); if (d < .58) y = Math.max(y, .48 + Math.sqrt(Math.max(0, .3364 - d * d)) * .95); } return y; };
    for (const s of [-1, 1]) {
      tole.push(nappe((u, w) => { const x = mel(-X, X, u); return [x, bord(x, mel(.34, 1.2, w)), s * (W - .03 * doux(.7, .34, mel(.34, 1.2, w)))]; }, 60, 6, a => [a[0], a[1], 0]), nappe((u, w) => { const a = w * PI / 2; return [mel(-X, X, u), 2.42 + .56 * Math.min(1, w * 1.5) * .62 + .21 * Math.sin(a), s * (W - .42 * (1 - Math.cos(a)))]; }, 16, 6, a => [a[0], 1.5, 0]));
      bande.push(nappe((u, w) => { const x = mel(-X + .02, X - .3, u); return [x, bord(x, mel(.98, 1.14, w)), s * (W + .006)]; }, 40, 1, [0, 1, 0]), nappe((u, w) => [mel(-X + .02, X - .02, u), mel(2.44, 2.54, w), s * (W + .008)], 16, 1, [0, 2.4, 0]));
      for (let k = 0; k <= 8; k++) tole.push(pave(.1, 1.26, .06, -X + .1 + k * 1.29, 1.81, s * (W - .035), .015)); alu.push(pave(10.4, .05, .04, 0, 1.22, s * (W + .005), .01), pave(10.4, .05, .04, 0, 2.41, s * (W + .005), .01));
      for (let k = 0; k < 8; k++) { const a = -X + .17 + k * 1.29, b = a + 1.15, z = s * (W - .04), q = (r() * 4 | 0); if (s < 0 && k === 7) continue; if (q === 0) verre.push(plaque([a, 1.24, z], [b, 1.24, z], [b, 2.4, z], [a, 2.4, z])); else { verre.push(eclats([a, 1.24, z], [b, 1.24, z], [(a + b) / 2, 2.4, z], 9, r), eclats([a, 2.4, z], [b, 2.4, z], [(a + b) / 2, 1.24, z], 7, r)); if (q === 1) verre.push(plaque([a, 1.95, z], [b, 1.95, z], [b, 2.4, z], [a, 2.4, z])); } alu.push(pave(1.15, .03, .03, (a + b) / 2, 1.97, z, .008)); }
      for (const q of rx) { noir.push(nappe((u, w) => { const a = -.1 + u * (PI + .2); return [q + Math.cos(a) * .575, .48 + Math.sin(a) * .55, s * mel(W - .01, .8, w)]; }, 14, 1), nappe((u, w) => { const a = -.1 + u * (PI + .2); return [q + Math.cos(a) * .575 * w, .48 + Math.sin(a) * .55 * w, s * .8]; }, 12, 1, [q, .5, 0])); }
      for (let k = 0; k < 3; k++) alu.push(pave(1.1, .42, .02, -1.7 + k * 1.3, .66, s * (W + .006), .008)); for (let k = 0; k < 9; k++) vert.push(pave(.05, .05, .02, -4.9 + k * 1.2, .42, s * W, .01));
    }
    const plafond = nappe((u, w) => { const z = mel(-.9, .9, w); return [mel(-X, X, u), 2.965 + .035 * (1 - (z / .9) ** 2), z]; }, 18, 8, [0, 0, 0]); tole.push(plafond); lum.push(...[-1, 1].map(s => boite(9.6, .03, .12, 0, 2.72, s * .55))); noir.push(boite(10.3, .03, 2.3, 0, 2.76, 0));
    // faces avant et arrière
    for (const s of [-1, 1]) { tole.push(pave(.1, .9, 2.56, s * X * .995, .8, 0, .04, [2, 5, 10]), pave(.1, .5, 2.4, s * X * .995, 2.68, 0, .04, [2, 3, 8]), ...[-1, 1].map(t => pave(.1, 1.3, .12, s * X * .995, 1.82, t * 1.22, .03))); noir.push(pave(.16, .26, 2.58, s * (X - .01), .42, 0, .05, [2, 2, 8])); }
    verre.push(...[-1, 1].map(t => eclats([X, 1.26, t * 1.15], [X, 1.26, t * .05], [X, 2.4, t * .6], 10, r)), ...[-1, 1].map(t => plaque([X - .01, 1.7 + t * .1, t * 1.15], [X - .01, 1.5, t * .04], [X - .01, 2.42, t * .04], [X - .01, 2.42, t * 1.15])), plaque([-X, 1.26, -1.15], [-X, 1.26, 1.15], [-X, 2.42, 1.15], [-X, 2.42, -1.15])); noir.push(boite(.05, .28, 1.5, X + .03, 2.66, 0)); const ecr = chiffres('42-7', .17, (a, b) => [X + .06, 2.58 + b, -a * 1.1]);
    alu.push(...[-1, 1].flatMap(t => [tour([[.13, 0], [.13, .04], [0, .06]], 14).rotateZ(-PI / 2).translate(X + .03, .78, t * .85), tour([[.1, 0], [.1, .04], [0, .06]], 12).rotateZ(-PI / 2).translate(X + .03, .78, t * .58)])); rouge.push(...[-1, 1].flatMap(t => [pave(.05, .3, .13, -X - .04, .95, t * 1.08, .02), pave(.05, .1, .2, -X - .04, 2.62, t * 1, .02)])); noir.push(...[-1, 1].map(t => pave(.12, .38, .2, X - .08, 2.05, t * 1.2, .04)), pave(1.7, .16, 1.3, -2.4, 3.0 - .07, 0, .05));
    // intérieur : plancher, sièges, barres
    noir.push(boite(10.2, .05, 2.4, 0, .72, 0)); for (let k = 0; k < 10; k++) for (const s of [-1, 1]) { if (s < 0 && k > 8) continue; const x = -4.6 + k * .92; sieges.push(boite(.42, .1, .82, x, 1.16, s * .78), tourne(boite(.09, .72, .82, 0, 0, 0), 0, 0, .14).translate(x - .24, 1.52, s * .78)); noir.push(boite(.3, .36, .1, x, .92, s * .78)); if (k % 2) jaune.push(barre([x - .26, .75, s * .33], [x - .26, 2.72, s * .33], .02, 6)); } jaune.push(...[-1, 1].map(s => barre([-4.8, 2.5, s * .33], [4.2, 2.5, s * .33], .018, 6)), tuyau(suite(17, k => { const a = k / 16 * 2 * PI; return [4.55 + Math.sin(a) * .1, 1.55 + Math.sin(a) * .1, .7 + Math.cos(a) * .24]; }), .02, 5, 1)); noir.push(boite(.35, .75, 2.3, 4.95, 1.1, 0));
    // porte ouverte à droite, à l'avant
    alu.push(...[0, 1].map(k => pave(.05, 1.9, .5, 4.1 + k * .98, 1.45, -(W - .27), .015)));
    const sous = [boite(9, .2, .9, 0, .42, 0), ...rx.map(x => barre([x, .48, -1], [x, .48, 1], .09, 8)), boite(1.7, .5, 1.1, -4.2, .5, 0), tuyau([[-3.4, .33, .5], [-1, .3, .55], [1.5, .3, .55]], .06, 7, 4), pave(1.2, .42, .5, .6, .5, -.75, .06)], P = [], M = [], T = []; for (const x of rx) for (const s of [-1, 1]) { const pl = couche ? 0 : .06 + r() * .06, q = roue(.5, .29, pl), pose = L => L.map(g => g.translate(x, .5 - pl, s * 1.1)); P.push(...pose(q.pneu)); M.push(...pose(q.met)); T.push(...pose(q.creux)); }
    const pt = (x, y, z, nx, ny, nz, cc, a) => { rouille(.35, g0)(x, y, z, nx, ny, nz, cc, a); if (bruit(x * 1.1, y * 5, z + g0) > .25) vers(cc, POUSSIERE, .35); };
    const L = [[F(tole), c, { p: pt, rough: .4, metal: .25, tint: 1, crease: .7 }], [F(bande), c2, { p: pt, rough: .4, metal: .2 }], [F(noir), '#1a1b1e', { rough: .8 }], [F(verre), '#1d2f36', { rough: .06, metal: .45 }], [F(alu), '#b9bfc4', { metal: .7, rough: .35 }], [sieges, th === 'tokyo' ? '#2a5a9a' : '#8a3a34', { rough: .85, p: sale(.4) }], [jaune, '#f0b41a', { rough: .4, em: nuit * .15 }], [lum, '#fff0cc', { em: mel(1.2, 3.2, nuit) }], [F(rouge), '#e01a10', refl(1.6)], [F(vert), AMBRE, refl(1.8)], [F(ecr), '#ffa21a', { em: 3 }], [F(sous), '#40392f', { p: rouille(.9), metal: .5, rough: .7 }], [P, GOMME, { p: sale(.8), rough: .9, crease: .5 }], [M, '#a4a8ac', { p: rouille(.4), metal: .6, rough: .45 }], [T, '#141210', { rough: 1 }]];
    if (couche) for (const [G] of L) for (const g of G) deform(g, (x, y, z) => [x, z + W, -(y - H / 2)]); ajuster(L, o); const b = [[], []], z = o.l / 2 + .012; if (!couche) for (const s of [-1, 1]) for (let k = 0; k < 20; k++) { const x = -2.5 + k * .27, q = [[x, .8], [x + .27, .8], [x + .34, 1.0], [x + .07, 1.0]].map(p => [p[0], p[1], s * z]); b[k & 1].push(plaque(...q)); }
    if (!couche) L.push([b[0], BLANC, { ...refl(1.1), libre: 1 }], [b[1], ROUGE, { ...refl(1.1), libre: 1 }]); else L.push(...ruban(L, 1.1, .2, .4));
    return { pieces: L, pret: 1, lampes: [[-4.8, H + .14, -.7], [-4.8, H + .14, .7], [4.8, H + .14, -.7], [4.8, H + .14, .7]], reflets: [-1, 1].flatMap(s => [-1, 1].map(q => [s * (X + .0), .6, q * 1.05])) };
  }

  /* ================= modèles : conteneur ================= */
  function conteneur(o, th, r, v) {
    const X = 3.05, W = 1.25, H = 2.6, g0 = r() * 30, c = ['#b8371f', '#1f6a9c', '#2f7d50'][v], tole = [], cadre = [], alu = [], marq = [], L = [], bois = [], lum = [];
    const cre = k => [0, 1, 1, 0][k % 4], crans = n => suite(n, k => [0, .12, .5, .62].map(q => (k + q) / n)).flat().concat(1), bosse = (a, y) => .1 * Math.max(0, fbm(a * .8 + g0, y * 1.1, 3)) * 1.2;
    const cote = (s, a = -X + .12, b = X - .12, n = 20) => { const U = crans(n), g = nappe((u, w) => { const k = Math.round(u * (U.length - 1)), x = mel(a, b, U[k]), y = mel(.16, H - .12, w); return [x, y, s * (W - .055 + .036 * cre(k) - bosse(x, y))]; }, U.length - 1, 5, a => [a[0], a[1], 0]); return [g, envers(g.clone().translate(0, 0, -s * .004))]; };
    for (const s of [-1, 1]) { if (v !== 1) tole.push(...cote(s)); for (const t of [-1, 1]) { cadre.push(pave(.15, H - .1, .15, s * (X - .075), H / 2, t * (W - .075), .02)); for (const y of [.09, H - .09]) { alu.push(pave(.2, .18, .18, s * (X - .1), y, t * (W - .09), .025)); marq.push(['n', tourne(new THREE.CircleGeometry(.045, 8).scale(1.4, 1, 1), 0, t < 0 ? PI : 0, 0).translate(s * (X - .1), y, t * (W + .002))]); } } cadre.push(pave(X * 2 - .3, .14, .1, 0, .09, s * (W - .05), .02), pave(X * 2 - .3, .1, .08, 0, H - .06, s * (W - .04), .02), pave(.12, .14, W * 2 - .3, s * (X - .06), .09, 0, .02), pave(.12, .12, W * 2 - .3, s * (X - .06), H - .06, 0, .02)); }
    const U = crans(18), toit = nappe((u, w) => { const k = Math.round(u * (U.length - 1)), x = mel(-X + .1, X - .1, U[k]); return [x, H - .05 + .025 * cre(k) - .06 * Math.max(0, bruit(x, 1, w * 3 + g0)), mel(-W + .06, W - .06, w)]; }, U.length - 1, 4, [0, 0, 0]); tole.push(toit, envers(toit.clone().translate(0, -.006, 0)), nappe((u, w) => [-X + .06 + .02 * (Math.round(u * 24) & 1), mel(.15, H - .1, w), mel(-W + .1, W - .1, u)], 24, 4, [0, 1, 0]), nappe((u, w) => [-X + .1, mel(.15, H - .1, w), mel(W - .1, -W + .1, u)], 2, 2, [-9, 1, 0]));
    bois.push(...suite(9, k => boite(X * 2 - .2, .04, W * 2 / 9 - .03, 0, .155, (k - 4) * (W * 2 - .16) / 9))); for (let k = 0; k < 9; k++) alu.push(boite(.08, .1, W * 2 - .25, -2.6 + k * .65, .08, 0));
    // portes : vantail nervuré, crémones et poignées
    const porte = () => { const w = W - .1, p = [pave(.05, H - .3, w, 0, H / 2, 0, .012), ...[.55, 1.3, 2.05].map(y => pave(.03, .1, w - .14, .03, y, 0, .01))], q = []; for (const z of [-.3, .28]) { q.push(barre([.075, .2, z], [.075, H - .2, z], .018, 7)); for (const y of [.25, .9, 1.7, H - .28]) q.push(pave(.05, .07, .09, .06, y, z, .01)); q.push(pave(.03, .035, .34, .1, 1.12, z + .1, .01)); } return [p, q]; };
    const poser = (s, f) => { const [p, q] = porte(); tole.push(...p.map(f)); alu.push(...q.map(f)); void s; };
    if (v === 0) for (const s of [-1, 1]) poser(s, g => (s > 0 ? g.rotateY(-PI / 2) : g.rotateY(PI / 2)).translate(X - .62, 0, s * (W + .035))); else for (const s of [-1, 1]) poser(s, g => g.translate(X - .1, 0, s * (W / 2 - .02)));
    // marchandises
    if (v !== 2) {
      const C = [[], [], [], []], fut = [[], []], P = []; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = -2.25 + i * 1.4, z = s * .58; P.push(...palette(1.15, .98, .175).map(g => g.translate(x, 0, z)));
        if ((i + (s > 0 ? 1 : 0)) % 3 === 2) for (const a of [-.27, .27]) for (const b of [-.24, .24]) fut[(i + (a > 0 ? 1 : 0)) & 1].push(tour([[0, .3], [.225, .3], [.225, .58], [.24, .6], [.225, .62], [.225, .86], [.24, .88], [.225, .9], [.225, 1.16], [.235, 1.18], [.21, 1.18], [.2, 1.16], [0, 1.16]], 12).translate(x + a, 0, z + b));
        else for (let k = 0; k < (v === 0 && i === 3 && s > 0 ? 2 : 4 - (i & 1)); k++) for (const a of [-.28, .28]) if (k < 2 || r() < .85) carton(.54, .45, .9 - r() * .06, x + a, .31 + k * .455, z, (r() - .5) * .08, C); }
      L.push(...cartons(C), [P, '#a37b48', { rough: .9 }], [fut[0], '#2a78b8', { rough: .4 }], [fut[1], '#d8d4c8', { rough: .5 }]); lum.push(boite(4.6, .03, .08, 0, H - .13, 0));
    }
    if (v === 1) for (const s of [-1, 1]) { for (const x of [-1, 1]) cadre.push(pave(.07, H - .3, .07, x, H / 2, s * (W - .05), .012)); for (const [x, n] of [[-X + .18, 0], [X - .18, 1]]) for (let k = 0; k < 2; k++) tole.push(pave(.035, H - .34, .3, x + (n ? -1 : 1) * k * .045, H / 2, s * (W - .16), .01)); for (const y of [.75, 1.5]) L.push([boite(X * 2 - .4, .05, .006, 0, y, s * (W - .02)), '#ff8a1c', refl(1)]); }
    // marquages : numéro, tare, bandes
    const N = []; for (const s of [-1, 1]) { const z = s * (W + .001), d = a => s * a; if (v !== 1) N.push(...chiffres('GHO 418273-5', .2, (a, b) => [d(a) + 1.1 * s, 2.12 + b, z]), ...suite(4, k => boite(.5 - k * .07, .035, .004, s * 1.75, 1.92 - k * .08, z))); } L.push([N, '#eeece2', { rough: .6, hors: 1, em: nuit * .3 }], [marq.map(q => q[1]), '#060607', { rough: 1, hors: 1 }]);
    const pt = (x, y, z, nx, ny, nz, cc, a) => { rouille(.5, g0)(x, y, z, nx, ny, nz, cc, a); const t = doux(.35, .6, bruit(x * 6, y * .5, z * 6 + g0)); vers(cc, ROUILLE, t * .4); };
    L.unshift([tole, c, { p: pt, rough: .6, metal: .25, tint: 1, crease: .7 }], [cadre, c, { p: (x, y, z, nx, ny, nz, cc, a) => { fonce(cc, .72); pt(x, y, z, nx, ny, nz, cc, a); }, rough: .55, metal: .3, tint: 1 }], [alu, '#7d8287', { p: rouille(.6, 4), metal: .6, rough: .45 }], [bois, '#7d5a34', { p: sale(.6), rough: .9 }]); if (lum.length) L.push([lum, '#fff2d4', { em: mel(1.5, 5, nuit) }]);
    ajuster(L, o); const b = [[], []], y0 = v === 1 ? .06 : .72; for (const s of [-1, 1]) for (let k = 0; k < 18; k++) { const x = -2.7 + k * .3, q = [[x, y0], [x + .3, y0], [x + (v === 1 ? .3 : .42), y0 + (v === 1 ? .12 : .24)], [x + (v === 1 ? 0 : .12), y0 + (v === 1 ? .12 : .24)]].map(p => [p[0], p[1], s * (o.l / 2 + .008)]); b[k & 1].push(plaque(...q)); }
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) b[k & 1].push(plaque([s * (X + .01), .55 + k * .3, s * W * .93], [s * (X + .01), .55 + k * .3, s * W * .8], [s * (X + .01), .85 + k * .3, s * W * .8], [s * (X + .01), .85 + k * .3, s * W * .93]));
    L.push([b[0], BLANC, { ...refl(1.1), libre: 1 }], [b[1], ROUGE, { ...refl(1.1), libre: 1 }]); return { pieces: L, pret: 1, lampes: [-1, 1].flatMap(s => [-1, 1].map(t => [s * 2.85, H + .14, t * 1.05])), reflets: [] };
  }
  const modeles = { beton, pneus, caisse, baril, rocher, tronc, arbre, voiture, bus, conteneur };

  /* ================= habillage au sol et au bord de la route (repère : +x = sens de la course, z = droite) ================= */
  const fleche = (z, y, s, e, sens) => [[-.5, .5], [0, 0], [-.5, -.5], [-.18, -.5], [.32, 0], [-.18, .5]].map(([a, b]) => [e, y + b * s, z + sens * a * s]);
  const flecheG = (z, y, s, e, sens) => { const q = fleche(z, y, s, e, sens); return [plaque(q[0], q[1], q[4], q[5]), plaque(q[1], q[2], q[3], q[4])]; };
  const ACCESSOIRES = {
    // balise à chevrons fixée devant l'obstacle ; sens : +1 passer à droite, -1 à gauche ; w largeur
    chevron: (sens, w) => { const n = Math.max(1, Math.round(w / .5)), p = w / n; return [[pave(.03, .52, w, 0, 0, 0, .012), '#ffcb12', { ...refl(.85) }], [pave(.034, .58, w + .06, .012, 0, 0, .014), '#2a2b2f', { rough: .6 }], [suite(n, k => flecheG((k + .5 - n / 2) * p, 0, .44, -.02, sens)).flat(), NOIR, { rough: .6 }]]; },
    pied: h => [[[barre([.03, 0, 0], [.03, h, 0], .022, 6)], '#777c82', { metal: .7, rough: .4 }]],
    // panneau de danger sur mât, avec son socle lesté
    danger: () => { const T = (s, e) => plaque([e, 2.05 + s * .62, 0], [e, 2.05 - s * .36, -s * .56], [e, 2.05 - s * .36, s * .56]); return [[barre([.03, 0, 0], [.03, 2.6, 0], .032, 7), '#8c9196', { metal: .7, rough: .4 }], [T(1.08, .008), '#2a2b2f', {}], [T(1.02, -.012), ROUGE, refl(1)], [T(.76, -.02), '#fff3c4', refl(.8)], [[plaque([-.027, 2.28, -.05], [-.027, 2.28, .05], [-.027, 1.98, .03], [-.027, 1.98, -.03]), plaque([-.027, 1.92, -.04], [-.027, 1.92, .04], [-.027, 1.84, .04], [-.027, 1.84, -.04])], NOIR, {}], [plaque([-.01, 1.62, -.42], [-.01, 1.62, .42], [-.01, 1.3, .42], [-.01, 1.3, -.42]), '#fff3c4', refl(.7)], [chiffres('100', .2, (a, b) => [-.018, 1.36 + b, a]), NOIR, {}], [[pave(.5, .12, .28, .03, .06, 0, .05), pave(.28, .12, .5, .03, .15, 0, .05)], '#c9b98a', { rough: .95 }]]; },
    // tableau à diodes : grande flèche de points lumineux
    tableau: sens => { const D = []; for (let k = -6; k <= 3; k++) D.push([k * .13, 0]); for (let k = 1; k <= 4; k++) D.push([.52 - k * .13, k * .115], [.52 - k * .13, -k * .115]); D.push([.52, 0]); return [[[barre([.05, 0, -.6], [.05, 1.5, -.6], .035, 6), barre([.05, 0, .6], [.05, 1.5, .6], .035, 6)], '#8c9196', { metal: .7, rough: .4 }], [pave(.1, 1.1, 2, .02, 2.0, 0, .03), '#101114', { rough: .5 }], [[pave(.06, .06, 2.1, -.02, 2.57, 0, .02), pave(.06, .06, 2.1, -.02, 1.43, 0, .02)], '#ffb414', refl(.8)], [D.map(([a, b]) => new THREE.CircleGeometry(.048, 8).rotateY(-PI / 2).translate(-.035, 2.0 + b, sens * a)), '#ffa414', { em: 8 }]]; },
    cone: () => [[tour([[.15, .035], [.13, .05], [.035, .68], [.02, .7], [0, .7]], 14), '#ff5312', { rough: .5 }], [[tour([[.107, .25], [.083, .4]], 14), tour([[.068, .48], [.05, .59]], 14)], BLANC, refl(1.2)], [pave(.38, .04, .38, 0, .02, 0, .015), '#26272b', { rough: .8 }]],
    torche: () => [[barre([0, .02, 0], [.24, .02, 0], .015, 6), '#b8261c', { rough: .6 }], [new THREE.SphereGeometry(.035, 8, 5).scale(1.5, .8, 1).translate(-.03, .025, 0), '#ff3a14', { em: 14 }], [new THREE.SphereGeometry(.016, 6, 4).translate(-.03, .035, 0), '#ffe2b0', { em: 14 }]],
  };
  // Débris plats, traces de pneus et taches : tout reste à moins de 3 cm de la route
  const DEBRIS = { beton: ['#a9a69c', '#8b8880'], pneus: ['#1a1b1e', '#d9d5cb'], caisse: ['#a57c46', '#d3a76c'], baril: ['#8b8f94', '#7a4528'], rocher: null, tronc: ['#5a4129', '#d3a76c'], arbre: ['#5a4129', '#4f7d3c'], voiture: ['#a9d4da', '#1b1c20', '#c8291c'], bus: ['#a9d4da', '#1b1c20', '#d9d5cb'], conteneur: ['#b98a55', '#8b8f94'] };
  function debris(type, th, r, R) {
    const C = DEBRIS[type] || (ROCHE[th] || ROCHE.touge), L = C.map(() => []), verre = type === 'voiture' || type === 'bus', long = type === 'tronc' || type === 'arbre' || type === 'caisse', P = [];
    for (let k = 0; k < 64; k++) { const a = r() * 2 * PI, d = R * (.85 + r() ** 1.6 * 1.1), s = .02 + r() ** 2 * .07, n = 3 + (r() * 3 | 0), h = .008 + r() * .014, y = .012, q = suite(n, i => { const b = i / n * 2 * PI + r() * .6, t = long ? .3 : 1; return [Math.cos(b) * s, Math.sin(b) * s * t]; }), t = r() * 6.3, x0 = Math.cos(a) * d, z0 = Math.sin(a) * d, p = (i, e) => { const [u, w] = q[i % n]; return [x0 + u * Math.cos(t) - w * Math.sin(t), y + e, z0 + u * Math.sin(t) + w * Math.cos(t)]; }, G = []; for (let i = 1; i < n - 1; i++) G.push(...p(0, h), ...p(i + 1, h), ...p(i, h)); for (let i = 0; i < n; i++) G.push(...p(i, 0), ...p(i, h), ...p(i + 1, h), ...p(i, 0), ...p(i + 1, h), ...p(i + 1, 0)); L[k % C.length].push(brute(G)); }
    C.forEach((c, i) => P.push([L[i], c, verre && !i ? { rough: .08, metal: .3, em: .25 } : { rough: .85 }]));
    const tache = (x, z, s, c, ro, y) => { const e = r() * 20, b = nappe((u, w) => { const a = u * 2 * PI, d = s * w * (.8 + .5 * bruit(Math.cos(a) * 1.6 + e, Math.sin(a) * 1.6, 1) + .2 * bruit(Math.cos(a) * 5 + e, Math.sin(a) * 5, 1)); return [x + Math.cos(a) * d * 1.3, y, z + Math.sin(a) * d]; }, 40, 1, [0, -9, 0]); P.push([b, c, { rough: ro, metal: ro < .2 ? .25 : 0 }]); };
    if (/voiture|bus|baril/.test(type) && th !== 'boue') { tache(-R * .5, .3, R * .42, '#0b0b0e', .07, .009); tache(-R * .95, -.5, .28, '#0b0b0e', .07, .009); tache(R * .8, .5, .35, '#0d0c0f', .09, .009); } else if (type === 'rocher' || type === 'tronc' || type === 'arbre') { tache(0, 0, R * (type === 'tronc' ? .6 : .95), th === 'canyon' ? '#8a4a2c' : '#3b2c1c', .97, .007); }
    return P;
  }
  function traces(L, r) { // freinage d'urgence : deux bandes noires qui s'écartent
    const G = []; for (const s of [-1, 1]) G.push(nappe((u, w) => { const x = -13 + u * 12.2; return [x, .006, s * .78 + (w - .5) * .19 * doux(0, .15, u) + .5 * L * u * u]; }, 12, 1, [0, -9, 0])); void r; return [[G, '#0e0e10', { rough: .75 }]];
  }

  /* ================= pose sur le circuit ================= */
  const reserve = new Map(); // modèles déjà construits, gardés d'un circuit à l'autre
  const garder = (cle, f) => { let g = reserve.get(cle); if (!g) reserve.set(cle, g = f()); return g; };
  const graine = t => [...t].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
  function modele(o, th, v, leger) { // { fin, simple, lampes }
    return garder([o.type, th, v, nuit].join(), () => {
      const r = Sim.rng(graine(o.type + v)), m = modeles[o.type](o, th, r, v), L = m.pret ? m.pieces : ajuster(m.pieces, o); if (m.reflets.length) L.push(...catadioptres(m.reflets));
      const fin = teindre(L); return { fin, lampes: m.lampes, simple: null };
    });
  }
  const simple = (m, tol) => m['s' + tol] || (m['s' + tol] = typeof Allege === 'undefined' ? m.fin : Allege.simplifier(m.fin, tol));

  function* obstacles(ctx) {
    const { T, th, TH } = ctx, r = ctx.r, hw = T.hw, leger = ctx.level() < 2, zT = (x, y) => ctx.zT(x, y) || 0, mat = Decor.matter(); if (!T.objets.length) { if (T.tas) voieLibre(ctx); return; } nuit = th === 'tokyo' || TH.night ? 1 : th === 'boue' ? .6 : .22;
    // repère posé sur la route en (x, y), cap h, incliné comme elle
    const repere = (x, y, h, e = 1.2) => { const c = Math.cos(h), s = Math.sin(h), z = (a, b) => zT(x + c * a - s * b, y + s * a + c * b), X = new V(c * 2 * e, z(e, 0) - z(-e, 0), -s * 2 * e).normalize(), G = new V(-s * 2 * e, z(0, e) - z(0, -e), -c * 2 * e).normalize(), Y = new V().crossVectors(G, X).negate().normalize(); if (Y.y < 0) Y.negate(); return new THREE.Matrix4().makeBasis(X, Y, new V().crossVectors(X, Y)).setPosition(x, (z(e, 0) + z(-e, 0)) / 2, -y); };
    const acc = (cle, f) => garder('acc' + nuit + cle, () => teindre(f())), feux = [], suivis = [], decal = (x, y, z, h = 0) => new THREE.Matrix4().makeRotationY(h).setPosition(x, y, z), lampe = (M, x, y, z, s = 1) => feux.push(M.clone().multiply(new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y, z)));
    const sac = {}, tirer = t => { let L = sac[t]; if (!L || !L.length) { L = sac[t] = suite(leger ? 2 : VARIANTES, i => i); for (let i = L.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [L[i], L[j]] = [L[j], L[i]]; } } return L.pop(); }; // chaque variante passe avant qu'une autre revienne
    const vus = [], taches = [];
    for (const o of T.objets) {
      if (Decor.souffle()) yield; let v = tirer(o.type); if (o.saut && o.type === 'baril' && v === 2) v = 0; const m = modele(o, th, v, leger), M = repere(o.x, o.y, o.h, Math.max(.6, o.L * .35)), cap = Math.atan2(T.TY[o.i], T.TX[o.i]), da = o.h - cap, ex = (Math.abs(o.L * Math.cos(da)) + Math.abs(o.l * Math.sin(da))) / 2, ez = (Math.abs(o.L * Math.sin(da)) + Math.abs(o.l * Math.cos(da))) / 2, sol = repere(o.x, o.y, cap), A = [];
      if (!o.saut || o.type === 'voiture') for (const [x, y, z] of m.lampes) lampe(M, x, y, z, o.type === 'bus' || o.type === 'conteneur' ? 1.5 : 1);
      A.push([acc('debris' + [o.type, th, v].join(), () => debris(o.type, th, Sim.rng(graine('d' + o.type + v)), Math.max(1, Math.min(3.2, (ex + ez) / 2)))), sol]);
      if (!o.saut) {
        const libre = T.voie[o.i] || 0, sens = libre > o.off ? -1 : 1, w = Math.max(.5, Math.round(Math.min(2, ez * 1.7) * 2) / 2), y = o.haut < 1.5 ? o.haut + .34 : Math.min(1.75, o.haut * .72), D = decal(-ex - .06, 0, 0).premultiply(sol), fixe = o.haut < 1.5 || /arbre|rocher|voiture/.test(o.type);
        A.push([acc('chevron' + sens + w, () => ACCESSOIRES.chevron(sens, w)), D.clone().multiply(decal(0, y, 0))]); if (fixe) for (const s of [-1, 1]) A.push([acc('pied' + y.toFixed(2), () => ACCESSOIRES.pied(y + .2)), D.clone().multiply(decal(0, 0, s * w * .36))]);
        if (/voiture|bus|conteneur/.test(o.type) && T.theme !== 'boue') A.push([acc('traces' + (sens > 0 ? 1 : 0), () => traces(sens, r)), decal(-ex, 0, 0).premultiply(sol)]);
        // torches couchées sur la route, en biais du bord vers l'obstacle
        if (!vus.some(q => Math.abs(q - o.i) < 4)) {
          vus.push(o.i); const cote = -sens, bord = cote * hw; // cote : +1 = droite
          for (let k = 0; k < 5; k++) { const s = o.s - ex - 3 - k * 5, t = Math.min(1, (k + .4) / 5), off = mel(o.off - cote * 0, -bord * .93, t), q = ctx.at(s, off); if (s < 3) continue; A.push([acc('torche', ACCESSOIRES.torche), repere(q.x, q.y, q.h + r() * 6, .4)]); taches.push({ x: q.x, y: q.y }); }
          const poser = (cle, f, s, off) => { if (s < 2 && T.open) return null; const q = ctx.at(s, off); if (!ctx.clear(q.x, q.y, hw + .5)) return null; const N = decal(q.x, zT(q.x, q.y), -q.y, q.h); A.push([acc(cle, f), N]); return N; };
          const N = poser('tableau' + sens, () => ACCESSOIRES.tableau(sens), o.s - 38, -cote * (hw + 1.75)); if (N) { lampe(N, 0, 2.76, -.85, 1.3); lampe(N, 0, 2.76, .85, 1.3); }
          for (const s of [-1, 1]) { const D = poser('danger', ACCESSOIRES.danger, o.s - 100, s * (hw + 1.45)); if (D) lampe(D, .03, 2.84, 0, 1.2); }
          if (th === 'boue' || th === 'canyon') for (let k = 0; k < 5; k++) poser('cone', ACCESSOIRES.cone, o.s - 28 + k * 6, -cote * (hw + .75));
        }
      }
      // qualités 0 et 1 : tout est écrit dans le monde et rejoint le lot commun ; ailleurs, un modèle partagé et sa version simple au loin
      if (leger) { ctx.add(assembler([[simple(m, .045), M], ...A].map(([g, N]) => [g.index ? g.toNonIndexed() : g, N])), mat, { cast: true }); continue; }
      const G = [simple(m, .1), m.fin].map(g => { const q = ctx.add(g, mat, { cast: true }); q.matrixAutoUpdate = false; q.matrix.copy(M); q.matrixWorldNeedsUpdate = true; return q; }), a = ctx.add(assembler(A), mat, {}); a.geometry.computeBoundingSphere(); suivis.push({ x: o.x, y: o.y, loin: G[0], pres: G[1], a, d: o.haut > 4 ? 110 : 70 });
    }
    if (feux.length) { const F = new THREE.InstancedMesh(garder('feu', feu), mat, feux.length); feux.forEach((M, i) => F.setMatrixAt(i, M)); F.frustumCulled = false; F.name = 'feux'; ctx.grp.add(F); }
    if (taches.length && nuit > .5) ctx.pools(taches, 5, '#ff4a1c', .5);
    if (suivis.length) { let t0 = 0; const trier = () => { const C = ctx.cameras(); for (const q of suivis) { let d = 1e9; for (const c of C) d = Math.min(d, Math.hypot(c.x - q.x, -c.z - q.y)); q.pres.visible = d < q.d; q.loin.visible = !q.pres.visible && d < 700; q.a.visible = d < 420; } }; trier(); ctx.tick(t => { if (t > t0 || t < t0 - 1) { t0 = t + .12; trier(); } }); }
    voieLibre(ctx);
  }

  /* Voie libre : chevrons verts peints sur la route, qui s'allument l'un après l'autre dans le sens de la course */
  let peinture = null;
  function voieLibre(ctx) {
    const { T } = ctx, PAS = 4.5, S = new Set(), P = [], U = [], z = (x, y) => (ctx.zT(x, y) || 0) + .045; for (const o of T.objets) if (!o.saut) for (let k = Math.ceil((o.s - 50) / PAS); k <= (o.s + 1) / PAS; k++) if (k * PAS > 6) S.add(k);
    for (const q of T.tas || []) for (let k = Math.ceil((q.s - 32) / PAS); k <= (q.s + 1) / PAS; k++) if (k * PAS > 6) S.add(k); // tas : le contournement, plus court
    if (!S.size) return; const point = (s, off) => { const k = ((s % T.N) + T.N) % T.N, i = Math.floor(k), f = k - i, j = (i + 1) % T.N, x = mel(T.X[i], T.X[j], f) - T.TY[i] * off, y = mel(T.Y[i], T.Y[j], f) + T.TX[i] * off; return [x, z(x, y), -y]; }, v = s => T.voie[((Math.round(s) % T.N) + T.N) % T.N];
    for (const k of S) { const s = k * PAS, c = v(s), p = (v(s + 4) - v(s - 4)) / 8, q = (a, b) => point(s + a - p * b, c + b + p * a), F = (E, W, a0, b0, e) => { for (const d of [-1, 1]) { const A = [q(a0, 0), q(a0 + e, 0), q(b0 + e, d * W), q(b0, d * W)], t = d > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const i of t) { P.push(A[i][0], A[i][1] + E * .008, A[i][2]); U.push(k, E); } } }; F(0, 1.12, .5, -.9, .84); F(1, 1.0, .6, -.68, .58); }
    const g = brute(P); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeBoundingSphere();
    if (!peinture) { peinture = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); peinture.name = 'voie libre'; peinture.defines = { USE_UV: '' };
      peinture.onBeforeCompile = s => { s.uniforms.uT = Decor.time; s.vertexShader = 'varying vec2 vV;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvV=uv;'); s.fragmentShader = 'varying vec2 vV;uniform float uT;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat on=pow(1.-fract(vV.x*.2-uT*1.6),2.);diffuseColor=vV.y>.5?vec4(vec3(.05,1.,.32)*(.7+1.5*on),.92):vec4(0.,.02,.01,.6);'); }; peinture.customProgramCacheKey = () => 'voie-libre'; }
    const m = ctx.add(g, peinture, { noRecv: true }); m.name = 'voie libre'; m.renderOrder = 2;
  }

  function* construire(ctx) { if (ctx.T.plus) yield* obstacles(ctx); }
  for (const th in Decor.parts) Decor.part(th, 'objets', 92, construire);
  return { modeles, construire, modele, teindre, ajuster, simple, feu, ACCESSOIRES, debris };
})();
