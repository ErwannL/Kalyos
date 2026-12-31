/* Paddock du stade : portique de départ, stands, tour de contrôle, camions, podium, mâts d'éclairage,
   pneus, panneaux publicitaires, drapeaux, postes de commissaires.
   Convention des modèles : +x le long de la piste, +y vers le haut, +z vers la piste. */
(() => {
  const BLANC = '#e3e8eb', CLAIR = '#c3ccd2', ACIER = '#98a3ab', SOMBRE = '#22282e', NOIR = '#101316';
  const ROUGE = '#e03a1c', JAUNE = '#ffd200', BLEU = '#1573c9', VERT = '#1d7a4c', ORANGE = '#ff7a1a', NUIT = '#14212e';
  const EQUIPES = [ROUGE, BLEU, JAUNE, '#1f9d6b', '#f2f4f5', '#7b3fc4', ORANGE, '#18b5c9'];
  const METAL = { metal: .7, rough: .38 }, MAT = { rough: .95 }, LAQUE = { rough: .3 }, TINTE = { tint: 1, rough: .35 };

  /* ---------- Atelier : assemble des pièces dans une seule géométrie pour Decor.matter() ----------
     Contrairement à Decor.tint(), garde les normales des pièces : bien plus rapide pour de gros modèles. */
  class Atelier {
    constructor(leger = 0) { this.leger = leger; /* modèle lointain : deux fois moins de facettes */ this.p = []; this.n = []; this.c = []; this.a = []; this.l = []; this.w = []; this.id = []; this.m = new THREE.Matrix4(); this.col = new THREE.Color(); }

    f(n, m = 5) { return this.leger ? Math.max(m, Math.ceil(n / 2)) : n; }
    // Ajoute une géométrie de couleur `col` ; o : em, tint, rough, metal, lim (voir Decor.tint)
    put(geo, col, o = {}) {
      const P = geo.attributes.position, N = geo.attributes.normal, base = this.p.length / 3, e = this.m.elements, v = new THREE.Vector3();
      const c = this.col.set(col).convertSRGBToLinear(), lim = o.lim || [0, 0, 0, 0];
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z);
        const x = N.getX(i), y = N.getY(i), z = N.getZ(i);
        v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z).normalize(); this.n.push(v.x, v.y, v.z);
        this.c.push(c.r, c.g, c.b); this.a.push(o.em || 0, o.tint || 0, o.rough ?? .75, o.metal || 0); this.l.push(lim[0], lim[1], lim[2], lim[3]); this.w.push(0);
      }
      if (geo.index) for (const i of geo.index.array) this.id.push(base + i); else for (let i = 0; i < P.count; i++) this.id.push(base + i);
      return this;
    }

    // Exécute f avec un repère déplacé en (x, y, z), tourné de ry, puis rz, puis rx, agrandi de s
    dans(x, y, z, r, f, s = 1) {
      const [ry, rz = 0, rx = 0] = Array.isArray(r) ? r : [r], old = this.m;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YZX'));
      this.m = old.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s))); f(this); this.m = old; return this;
    }

    // Boîte aux arêtes chanfreinées (o.b = largeur du chanfrein, 0 = arêtes vives)
    boite(l, h, w, x, y, z, col, o = {}) {
      const b = o.b ?? 0; return this.put((b ? chanfrein(l, h, w, b) : new THREE.BoxGeometry(l, h, w)).translate(x, y, z), col, o);
    }

    // Cylindre ou cône ; o.axe : 'x', 'y' (défaut) ou 'z' ; o.r2 : rayon du haut ; o.seg : facettes ; o.ouvert
    cyl(r, h, x, y, z, col, o = {}) {
      const g = new THREE.CylinderGeometry(o.r2 ?? r, r, h, this.f(o.seg || 12), 1, !!o.ouvert);
      if (o.axe === 'x') g.rotateZ(-Math.PI / 2); if (o.axe === 'z') g.rotateX(Math.PI / 2); return this.put(g.translate(x, y, z), col, o);
    }

    // Tube droit entre deux points
    tige(a, b, r, col, o = {}) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), o.seg || 6, 1, true);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return this.put(g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1))), col, o);
    }

    // Tuyau souple passant par des points
    tuyau(pts, r, col, o = {}) { return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), this.f(o.pas || 20), r, this.f(o.seg || 6, 4)), col, o); }

    // Profil [x, y] extrudé sur la largeur w, centré sur z
    profil(pts, w, x, y, z, col, o = {}) { return this.put(Cars.ext(Cars.poly(pts), w, o.b ?? .03).translate(x, y, z), col, o); }

    // Pièce de révolution, profil [rayon, hauteur]
    tour(pts, x, y, z, col, o = {}) {
      const g = new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), this.f(o.seg || 16)); if (o.axe === 'z') g.rotateX(Math.PI / 2); return this.put(g.translate(x, y, z), col, o);
    }

    bille(r, x, y, z, col, o = {}) { const g = new THREE.SphereGeometry(1, this.f(o.seg || 12), this.f(o.seg2 || 8, 4)); return this.put((Array.isArray(r) ? g.scale(...r) : g.scale(r, r, r)).translate(x, y, z), col, o); }

    fin() {
      const g = new THREE.BufferGeometry(), set = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
      set('position', this.p, 3); set('normal', this.n, 3); set('color', this.c, 3); set('aux', this.a, 4); set('lim', this.l, 4); set('wind', this.w, 1); g.setIndex(this.id); return g;
    }
  }

  // Boîte à arêtes et coins cassés : 44 triangles, accroche bien la lumière
  function chanfrein(l, h, w, b) {
    const H = [l / 2, h / 2, w / 2]; b = Math.min(b, H[0] * .9, H[1] * .9, H[2] * .9); const p = [], n = [], id = [];
    const pt = (s, a) => s.map((v, k) => v * (k === a ? H[k] : H[k] - b));
    const face = q => {
      const [A, B, D] = q, u = B.map((v, k) => v - A[k]), v = D.map((e, k) => e - A[k]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const s = Math.sign(N[0] * A[0] + N[1] * A[1] + N[2] * A[2]), L = Math.hypot(...N) * s, i = p.length / 3;
      for (const c of q) { p.push(...c); n.push(N[0] / L, N[1] / L, N[2] / L); }
      for (let k = 1; k < q.length - 1; k++) s > 0 ? id.push(i, i + k, i + k + 1) : id.push(i, i + k + 1, i + k);
    };
    const S = [-1, 1], mk = (a, sa, b2, sb, c, sc) => { const s = [0, 0, 0]; s[a] = sa; s[b2] = sb; s[c] = sc; return s; };
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const s of S) face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => pt(mk(a, s, u, i, v, j), a)));
      for (const s of S) for (const t of S) face([pt(mk(a, s, u, t, v, -1), a), pt(mk(a, s, u, t, v, 1), a), pt(mk(a, s, u, t, v, 1), u), pt(mk(a, s, u, t, v, -1), u)]);
    }
    for (const x of S) for (const y of S) for (const z of S) face([0, 1, 2].map(a => pt([x, y, z], a)));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(id); return g;
  }

  /* ---------- Alphabet en relief : chaque lettre est faite de traits épais aux angles coupés ---------- */
  const C1 = [[1, .83], [1, .86], [.72, 1], [.28, 1], [0, .86], [0, .14], [.28, 0], [.72, 0], [1, .14]], ROND = [[.28, 1], [0, .86], [0, .14], [.28, 0], [.72, 0], [1, .14], [1, .86], [.72, 1]];
  const E1 = [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, .5], [.8, .5]]], P1 = [[0, 0], [0, 1], [.72, 1], [1, .86], [1, .6], [.72, .46], [0, .46]];
  // un trait : liste de points ; trait.libre = extrémités non prolongées ; trait.boucle = anneau fermé
  const libre = t => Object.assign(t, { libre: 1 }), boucle = t => Object.assign([...t], { boucle: 1 }); // sens antihoraire
  const LETTRES = {
    A: [[[0, 0], [0, .8], [.3, 1], [.7, 1], [1, .8], [1, 0]], libre([[0, .4], [1, .4]])], B: [boucle([[.74, 0], [1, .14], [1, .86], [.74, 1], [0, 1], [0, 0]]), libre([[0, .52], [1, .52]])],
    C: [[...C1, [1, .17]]], D: [boucle([[.66, 0], [1, .16], [1, .84], [.66, 1], [0, 1], [0, 0]])], E: E1, É: [...E1, libre([[.36, 1.3], [.76, 1.46]])], G: [[...C1, [1, .4], [.62, .4]]],
    H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], libre([[0, .5], [1, .5]])], I: [[[.5, 0], [.5, 1]]], L: [[[0, 1], [0, 0], [1, 0]]], N: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], libre([[0, 1], [1, 0]])],
    K: [[[0, 0], [0, 1]], libre([[1, 1.06], [.1, .5], [1, -.06]])], M: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], libre([[0, 1], [.5, .45], [1, 1]])], O: [boucle(ROND)], P: [P1], R: [P1, libre([[.45, .46], [1, -.06]])],
    S: [[[1, .74], [1, .86], [.72, 1], [.28, 1], [0, .86], [0, .64], [.28, .5], [.72, .5], [1, .36], [1, .14], [.72, 0], [.28, 0], [0, .14], [0, .26]]], T: [[[-.05, 1], [1.05, 1]], [[.5, .9], [.5, 0]]],
    U: [[[0, 1], [0, .14], [.28, 0], [.72, 0], [1, .14], [1, 1]]], V: [[[0, 1], [0, .55], [.5, 0], [1, .55], [1, 1]]], X: [libre([[-.04, 1.06], [1.04, -.06]]), libre([[1.04, 1.06], [-.04, -.06]])], Y: [libre([[0, 1.06], [.5, .5], [1, 1.06]]), [[.5, .45], [.5, 0]]],
    '+': [[[.1, .5], [.9, .5]], [[.5, .25], [.5, .75]]], 0: [boucle(ROND)], 1: [[[.15, .84], [.55, 1], [.55, 0]]], 2: [[[0, .78], [0, .86], [.28, 1], [.72, 1], [1, .86], [1, .62], [0, .1], [0, 0], [1, 0]]],
    3: [[[0, 1], [1, 1], [1, .58], [.8, .5], [1, .42], [1, .14], [.72, 0], [0, 0]], libre([[.3, .5], [.85, .5]])], 4: [[[.25, 1], [0, .32], [1, .32]], [[.75, .6], [.75, 0]]], 5: [[[1, 1], [0, 1], [0, .56], [.72, .56], [1, .42], [1, .14], [.72, 0], [0, 0]]],
    6: [[[1, .86], [.72, 1], [.28, 1], [0, .86], [0, .14], [.28, 0], [.72, 0], [1, .14], [1, .42], [.72, .54], [0, .54]]], 7: [[[0, 1], [1, 1], [1, .84], [.4, 0]]],
    8: [boucle(ROND), libre([[0, .52], [1, .52]])], 9: [[[0, .14], [.28, 0], [.72, 0], [1, .14], [1, .86], [.72, 1], [.28, 1], [0, .86], [0, .58], [.28, .46], [1, .46]]],
  };
  const LARGE = { I: .24, M: .8, '+': .56, 1: .42 }, TRAIT = .092;
  // Contour décalé de `d` le long d'un trait (angles en onglet)
  function decale(P, d, ferme) {
    const n = P.length, dir = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    return P.map((q, i) => {
      const a = i || ferme ? dir(P[(i + n - 1) % n], q) : null, b = i < n - 1 || ferme ? dir(q, P[(i + 1) % n]) : null, u = a || b, v = b || a;
      const nx = -(u[1] + v[1]), ny = u[0] + v[0], k = 2 * d / Math.max(.5, nx * nx + ny * ny); return [q[0] + nx * k, q[1] + ny * k];
    });
  }
  const moules = {};
  function lettre(ch) {
    if (moules[ch]) return moules[ch]; const L = LARGE[ch] || .6, w = TRAIT;
    return moules[ch] = (LETTRES[ch] || []).map(t => {
      let P = t.map(([a, b]) => [w + a * (L - 2 * w), w + b * (1 - 2 * w)]); if (ch === 'I') P = t.map(([, b]) => [L / 2, w + b * (1 - 2 * w)]);
      if (t.boucle) { const s = Cars.poly(decale(P, -w, 1)), h = new THREE.Path(); decale(P, w, 1).forEach((q, i) => i ? h.lineTo(...q) : h.moveTo(...q)); s.holes.push(h); return s; }
      if (!t.libre) for (const [i, j] of [[0, 1], [P.length - 1, P.length - 2]]) { const x = P[i][0] - P[j][0], y = P[i][1] - P[j][1], l = Math.hypot(x, y); P[i] = [P[i][0] + x / l * w, P[i][1] + y / l * w]; }
      return Cars.poly([...decale(P, w), ...decale(P, -w).reverse()]);
    });
  }
  const largeur = (s, h) => [...s].reduce((t, c) => t + (c === ' ' ? .34 : (LARGE[c] || .6) + .13), -.13) * h;
  // Texte en relief centré sur x, posé à y, sortant de z vers +z ; h = hauteur, ep = épaisseur
  function texte(A, s, h, x, y, z, ep, col, o = {}) {
    let u = x - largeur(s, h) / 2;
    for (const c of s) {
      if (c === ' ') { u += .34 * h; continue; }
      for (const f of lettre(c)) A.put(new THREE.ExtrudeGeometry(f, { depth: ep / h, bevelEnabled: !!o.biseau, bevelSize: .012, bevelThickness: .02, bevelSegments: 1, curveSegments: 1 }).scale(h, h, h).translate(u, y, z), col, o);
      u += ((LARGE[c] || .6) + .13) * h;
    }
  }

  /* ---------- Petites pièces réutilisées ---------- */
  // Poutre en treillis à 4 membrures entre deux points de l'axe x (ou y si vertical)
  function treillis(A, long, c, col, o = {}) {
    const n = Math.max(1, Math.round(long / (o.pas || c * 1.3))), k = c / 2, R = o.r || .05, P = (i, a, b) => [-long / 2 + i * long / n, a * k, b * k];
    const coins = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of coins) A.tige(P(0, a, b), P(n, a, b), R, col, { ...METAL, seg: 8 });
    for (let i = 0; i <= n; i++) coins.forEach(([a, b], j) => {
      const [d, e] = coins[(j + 1) % 4]; A.tige(P(i, a, b), P(i, d, e), R * .6, col, { ...METAL, seg: 5 });
      if (i < n) A.tige(P(i, a, b), P(i + 1, d, e), R * .55, col, { ...METAL, seg: 5 });
    });
  }
  // Roue complète, face extérieure vers +z si s = 1
  function roue(A, x, y, z, r, w, s = 1, o = {}) {
    const R = r * .62, seg = o.seg || 18;
    A.tour([[R, -w / 2], [r * .92, -w / 2], [r, -w * .36], [r, w * .36], [r * .92, w / 2], [R, w / 2]], x, y, z, '#17181b', { ...MAT, seg, axe: 'z' });
    if (o.bande) A.put(new THREE.TorusGeometry(r * .8, .012, 4, seg).translate(x, y, z + s * w * .5), o.bande, MAT);
    A.cyl(R, w * .5, x, y, z + s * w * .06, '#5d656c', { ...METAL, axe: 'z', seg }); A.cyl(r * .2, .06, x, y, z + s * w * .34, CLAIR, { ...METAL, axe: 'z', seg: 8 });
    for (let k = 0; k < (o.rayons || 6); k++) { const a = k / (o.rayons || 6) * 6.283; A.tige([x + Math.cos(a) * r * .15, y + Math.sin(a) * r * .15, z + s * w * .36], [x + Math.cos(a) * R, y + Math.sin(a) * R, z + s * w * .42], r * .055, CLAIR, METAL); }
    A.put(new THREE.TorusGeometry(R, r * .035, 5, seg).translate(x, y, z + s * w * .46), CLAIR, METAL);
  }
  // Extincteur rouge posé au sol
  function extincteur(A, x, y, z) {
    A.tour([[0, 0], [.09, 0], [.095, .04], [.095, .42], [.05, .5], [.03, .52], [.03, .57]], x, y, z, '#d11f12', { ...LAQUE, seg: 12 }); A.boite(.16, .03, .05, x + .02, y + .58, z, NOIR); A.tuyau([[x, y + .56, z], [x + .14, y + .5, z], [x + .15, y + .3, z], [x + .11, y + .14, z]], .014, NOIR, { pas: 8, seg: 5 });
    A.boite(.12, .14, .01, x, y + .26, z + .095, BLANC);
  }
  // Écran allumé avec courbes et chronos en relief, face vers +z
  function ecran(A, w, h, x, y, z, k = 0) {
    A.boite(w, h, .05, x, y, z, NOIR, { b: .012, rough: .4 }); A.boite(w - .06, h - .06, .012, x, y, z + .024, ['#0d2b45', '#10261c', '#2b1220'][k % 3], { em: 1.2, rough: .2 });
    for (let i = 0; i < 5; i++) A.boite((w - .16) * (.35 + (i * 37 + k * 23) % 60 / 100), h * .05, .008, x - w * .02 * (i % 3), y + h * (.3 - i * .15), z + .033, [JAUNE, '#3fe0a0', '#4db5ff', '#ffffff', '#ff5a3c'][(i + k) % 5], { em: 1.6 });
  }
  // Garde-corps en tube le long de x
  function garde(A, long, x, y, z, ry = 0) {
    A.dans(x, y, z, ry, () => { const n = Math.max(1, Math.round(long / 1.4)); for (let i = 0; i <= n; i++) A.tige([-long / 2 + i * long / n, 0, 0], [-long / 2 + i * long / n, 1.05, 0], .025, CLAIR, METAL); for (const h of [.38, .72, 1.05]) A.tige([-long / 2, h, 0], [long / 2, h, 0], h > 1 ? .032 : .016, CLAIR, METAL); });
  }
  // Escalier droit montant vers +x
  function escalier(A, haut, larg, x, y, z, ry = 0) {
    A.dans(x, y, z, ry, () => {
      const n = Math.round(haut / .19), g = .27; for (let i = 0; i < n; i++) A.boite(.3, .045, larg, i * g, (i + 1) * haut / n, 0, ACIER, METAL);
      for (const s of [1, -1]) { A.tige([0, 0, s * larg / 2], [n * g, haut, s * larg / 2], .06, SOMBRE, METAL); A.tige([0, 1.05, s * larg / 2], [n * g, haut + 1.05, s * larg / 2], .028, CLAIR, METAL); for (let i = 0; i <= n; i += 4) A.tige([i * g, i * haut / n, s * larg / 2], [i * g, i * haut / n + 1.05, s * larg / 2], .02, CLAIR, METAL); }
    });
  }

  /* ---------- Portique de départ ---------- */
  function portique(HW) {
    const A = new Atelier(), X = HW + 2.05, Y = 7.7;
    for (const s of [1, -1]) {
      A.boite(2, .5, 2, 0, .2, s * X, '#b9bfc3', { b: .06, ...MAT }); A.boite(1.5, .08, 1.5, 0, .49, s * X, SOMBRE, METAL);
      A.dans(0, 4.75, s * X, [0, Math.PI / 2], () => treillis(A, 8.5, 1.05, BLANC, { r: .07 }));
      A.boite(1.5, .16, 1.5, 0, 9.05, s * X, ROUGE, { b: .04, ...LAQUE });
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { A.cyl(.05, .1, a * .62, .56, s * X + b * .62, CLAIR, { ...METAL, seg: 6 }); A.tige([a * .52, .5, s * X + b * .52], [a * .52, 1.1, s * X + b * .52], .1, ACIER, METAL); }
      // habillage du pied : coffret électrique et bande damier
      A.boite(.5, .8, .3, .1, 1.5, s * (X + .66), '#59646c', { b: .03 }); A.tuyau([[.1, 1.9, s * (X + .66)], [.2, 3.5, s * (X + .6)], [.1, 6, s * (X + .6)]], .03, NOIR, { pas: 8 });
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const f of [1, -1]) A.boite(.06, .3, .3, f * .6, 3.4 + i * .3, s * X - .45 + j * .3, (i + j) % 2 ? NOIR : BLANC);
      A.dans(0, 9.1, s * X, 0, () => { A.tige([0, 0, 0], [0, 2.4, 0], .04, CLAIR, METAL); A.bille(.09, 0, 2.45, 0, JAUNE, METAL); });
    }
    A.dans(0, Y, 0, Math.PI / 2, () => treillis(A, X * 2, 1.25, BLANC, { r: .075, pas: 1.55 }));
    // caisson épais avec lettres en relief des deux côtés
    for (const f of [1, -1]) A.dans(f * .82, Y + .25, 0, f * Math.PI / 2, () => {
      A.boite(12.5, 2.1, .36, 0, 0, 0, ROUGE, { b: .07, ...LAQUE }); A.boite(12.7, .1, .46, 0, 1.08, 0, BLANC, { b: .03 }); A.boite(12.7, .1, .46, 0, -1.08, 0, BLANC, { b: .03 });
      texte(A, 'GHOSTLINE', 1.42, 0, -.71, .17, .2, '#ffffff', { em: .3, rough: .35, biseau: 1 });
      for (const s of [1, -1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) A.boite(.42, .42, .1, s * (4.76 + i * .42), -.63 + j * .42, .19, (i + j) % 2 ? NOIR : BLANC, { b: .02, rough: .5 });
      for (let i = 0; i < 5; i++) { const x = -4.8 + i * 2.4; A.tige([x, 1.1, 0], [x, 1.45, .75], .025, SOMBRE, METAL); A.boite(.5, .12, .2, x, 1.45, .8, SOMBRE, { b: .03 }); A.boite(.44, .03, .14, x, 1.38, .8, '#fff4d8', { em: 1.5 }); }
    });
    // feux de départ : cinq blocs suspendus face aux voitures
    A.dans(-.95, 6.55, 0, -Math.PI / 2, () => {
      A.boite(5.9, .1, .2, 0, .3, .25, SOMBRE, { b: .02, ...METAL });
      for (let i = 0; i < 5; i++) { const x = -2.3 + i * 1.15; A.boite(.94, .52, .34, x, 0, .2, NOIR, { b: .06, rough: .5 }); for (const u of [-.22, .22]) { A.cyl(.17, .05, x + u, 0, .38, u < 0 ? '#ff2a1a' : '#063a1c', { axe: 'z', seg: 18, em: u < 0 ? 1.6 : .3, rough: .25 }); A.put(new THREE.CylinderGeometry(.2, .2, .22, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x + u, 0, .47), '#1c2126'); A.put(new THREE.TorusGeometry(.185, .02, 5, 18).translate(x + u, 0, .38), ACIER, METAL); } }
    });
    for (const z of [-5.6, 0, 5.6]) A.dans(z ? -.2 : .5, 8.45, z, z ? Math.PI : 0, () => camera(A));
    // horloge sur chaque pilier
    for (const s of [1, -1]) A.dans(-.62, 6.1, s * X, -Math.PI / 2, () => { A.boite(1.25, .62, .16, 0, 0, 0, NOIR, { b: .03 }); texte(A, s > 0 ? '03' : '60', .4, 0, -.2, .07, .03, '#ffb21a', { em: 2 }); });
    return A.fin();
  }
  // Caméra de télévision, objectif vers +x
  function camera(A) {
    A.boite(.1, .4, .1, 0, .05, 0, SOMBRE, METAL); A.boite(.62, .3, .26, 0, .4, 0, '#2b3238', { b: .04, rough: .5 }); A.boite(.3, .16, .16, -.32, .43, 0, NOIR, { b: .03 }); A.cyl(.1, .34, .46, .41, 0, NOIR, { axe: 'x', r2: .13, seg: 14 }); A.cyl(.1, .02, .635, .41, 0, '#1d4f8a', { axe: 'x', seg: 14, rough: .05, metal: .6 });
    A.boite(.22, .02, .3, .58, .57, 0, NOIR); A.boite(.04, .04, .04, .28, .58, 0, '#ff2a1a', { em: 2.5 }); A.tige([-.1, .55, 0], [.18, .55, 0], .025, ACIER, METAL);
  }

  /* ---------- Bâtiment des stands : n garages de 7 m, façade en z = 0, fond en z = -9 ---------- */
  const PAS = 7, FOND = -9.2;
  function batiment(n) {
    const A = new Atelier(), G = new Atelier(), L = n * PAS, h = L / 2, tx = h - 4.2; // A : opaque, G : vitrages
    // rez-de-chaussée
    A.boite(L, .12, -FOND, 0, 0, FOND / 2, '#6f7980', { rough: .3 }); A.boite(L + .3, 4.3, .25, 0, 2.15, FOND - .1, '#8f9aa1');
    for (let i = 0; i <= n; i++) {
      const x = -h + i * PAS; A.boite(i % n ? .16 : .3, 4.1, -FOND - .3, x, 2.1, FOND / 2 - .15, '#a4aeb4');
      A.boite(.62, 4.15, .5, x, 2.08, -.05, '#d6dce0', { b: .05 }); A.boite(.7, .5, .6, x, .28, -.05, SOMBRE, { b: .05 }); A.boite(.12, 3, .06, x, 2.3, .22, '#fff1cf', { em: .9 });
      A.cyl(.05, 4, x + .36, 2, .1, ACIER, { ...METAL, seg: 6 });
    }
    for (let i = 0; i < n; i++) {
      const x = -h + (i + .5) * PAS, c = EQUIPES[i % 8], fermé = i % 5 === 3 ? 13 : 1 + (i * 7) % 4;
      A.boite(PAS - .62, .95, .3, x, 3.95, 0, c, { b: .04, ...LAQUE }); A.boite(PAS - .62, .06, .36, x, 3.46, 0, SOMBRE, METAL);
      const enc = c === JAUNE || c === '#f2f4f5' ? NUIT : BLANC; texte(A, String(i + 1), .66, x - 2.55, 3.63, .15, .07, enc); texte(A, ['GHOSTLINE', 'APEX', 'NEURO', 'CAPTEUR 9', 'TURBO', 'GÉNÉRATION', 'CERVEAUX', 'CIRCUIT'][i % 8], .46, x + .35, 3.72, .15, .06, enc);
      // porte roulante : lames articulées, coffre d'enroulement et rails
      for (let k = 0; k < fermé; k++) A.boite(PAS - .72, .275, .05, x, 3.34 - k * .25, -.32 - (k % 2) * .012, '#a8b2b9', { b: .02, ...METAL });
      A.boite(PAS - .72, .1, .09, x, 3.22 - fermé * .25 + .06, -.32, SOMBRE, { b: .02 }); A.cyl(.26, PAS - .7, x, 3.72, -.5, '#8b959c', { axe: 'x', seg: 12, ...METAL });
      for (const s of [1, -1]) A.boite(.07, 3.5, .14, x + s * (PAS / 2 - .34), 1.75, -.32, ACIER, METAL);
      for (const [z, k] of [[-2.2, 1], [-4.4, 1], [-6.6, 1]]) { A.boite(5.2, .07, .26, x, 4.02, z, CLAIR, METAL); A.boite(5, .04, .16, x, 3.965, z, '#fffbea', { em: 2.1 * k }); }
      A.boite(PAS - .8, .02, .3, x, .075, -.5, c); A.boite(1.1, 2.1, .08, x + 2.3, 1.1, FOND + .1, '#6b767e', { b: .02 }); A.boite(.4, .5, .03, x + 2.3, 1.6, FOND + .15, '#bfe4ff', { em: .9 });
    }
    // dalle, casquette et sous-face éclairée
    A.boite(L + .8, .34, -FOND + 1.9, 0, 4.42, FOND / 2 + .85, '#dfe5e8', { b: .04, em: .06 }); A.boite(L + .9, .5, .14, 0, 4.42, 1.84, BLANC, { b: .04 }); A.boite(L + .92, .1, .05, 0, 4.3, 1.92, ROUGE, LAQUE);
    for (let i = 0; i < n * 2; i++) A.cyl(.14, .04, -h + (i + .5) * PAS / 2, 4.23, 1.1, '#fff6dd', { em: 1.6, seg: 12 });
    // premier étage : salon vitré en retrait, terrasse devant
    const zV = -3.6; A.boite(L, 3.2, .22, 0, 6.1, FOND, BLANC); A.boite(L, .06, FOND * -1 + zV, 0, 4.62, (FOND + zV) / 2, '#8a6a4a', { rough: .5 }); A.boite(L, .06, 4.9, 0, 4.62, -1.1, '#b58a5e', { rough: .7 });
    for (let k = 0; k < 14; k++) A.boite(L, .012, .03, 0, 4.655, -3.3 + k * .36, '#7d5c3c');
    G.boite(L - .2, 2.9, .06, 0, 6.12, zV, '#7fa6bd', { rough: .05, metal: .5 }); for (const s of [1, -1]) G.boite(.06, 2.9, -FOND + zV, s * (h - .08), 6.12, (FOND + zV) / 2, '#7fa6bd', { rough: .05, metal: .5 });
    for (let i = 0; i <= n * 4; i++) A.boite(.08, 3, .16, -h + .1 + i * (L - .2) / (n * 4), 6.12, zV, i % 4 ? '#46525b' : BLANC, { b: 0, ...METAL }); A.boite(L, .1, .2, 0, 6.9, zV, '#46525b', METAL);
    for (let i = 0; i < n; i++) { // intérieur du salon : cloisons, bar, canapés, lustres
      const x = -h + (i + .5) * PAS, c = EQUIPES[i % 8]; A.boite(PAS - 1.4, 1.7, .06, x, 6.2, FOND + .16, c, { em: .35 }); A.boite(1.2, 1, .02, x - 1.6, 6.3, FOND + .22, '#cfeaff', { em: 1.1 });
      A.boite(2.4, .42, .8, x, 4.9, -7.4, '#e8e2d6', { b: .1 }); A.boite(2.4, .5, .22, x, 5.25, -7.75, '#e8e2d6', { b: .08 }); A.boite(.9, .36, .5, x, 4.85, -6.4, NOIR, { b: .03 });
      A.boite(1.8, 1.05, .5, x + 2, 5.15, -5.2, '#6d4a30', { b: .04 }); A.boite(1.95, .06, .62, x + 2, 5.7, -5.2, BLANC, { b: .02 }); for (const u of [-1.6, 0, 1.6]) { A.tige([x + u, 7.6, -5.6], [x + u, 7, -5.6], .01, NOIR); A.bille(.16, x + u, 6.9, -5.6, '#ffe6b0', { em: 1.6, seg: 8, seg2: 6 }); }
    }
    // garde-corps vitré de la terrasse
    A.tige([-h, 5.75, 1.6], [h, 5.75, 1.6], .035, CLAIR, METAL); for (let i = 0; i <= n * 3; i++) A.boite(.05, 1.15, .07, -h + i * L / (n * 3), 5.18, 1.6, CLAIR, METAL); G.boite(L, .95, .03, 0, 5.18, 1.6, '#9cc3d6', { rough: .04, metal: .3 });
    for (const s of [1, -1]) garde(A, 5, s * h, 4.65, -.9, Math.PI / 2);
    // toit du premier étage avec l'enseigne en grandes lettres autoportées
    A.boite(L + .5, .36, -FOND - zV * .35, 0, 7.85, FOND / 2 + .1, '#e4e9ec', { b: .05 }); A.boite(L + .6, .7, .16, 0, 7.95, -.1 + zV * .32, ROUGE, { b: .04, ...LAQUE });
    const zT = zV * .32 - .4, xT = n > 5 ? h * .32 : 0, larg = largeur('GHOSTLINE', 1.9); texte(A, 'GHOSTLINE', 1.9, xT, 8.5, zT, .34, ROUGE, { em: .12, rough: .3, biseau: 1 });
    A.tige([xT - larg / 2, 8.45, zT + .1], [xT + larg / 2, 8.45, zT + .1], .06, SOMBRE, METAL); A.tige([xT - larg / 2, 9.6, zT - .1], [xT + larg / 2, 9.6, zT - .1], .05, SOMBRE, METAL); for (let i = 0; i <= 8; i++) { const x = xT - larg / 2 + i * larg / 8; A.tige([x, 8, zT - 1.3], [x, 9.6, zT - .1], .035, SOMBRE, METAL); A.tige([x, 8, zT], [x, 9.6, zT - .1], .035, SOMBRE, METAL); }
    // deuxième étage : direction de course, avec brise-soleil verticaux
    const l3 = Math.max(PAS * 2, L * .42), x3 = -h + l3 / 2 + .3; A.boite(l3, 2.9, .2, x3, 9.45, FOND + .3, BLANC); G.boite(l3 - .1, 2.4, .06, x3, 9.3, -4.6, '#6f97b0', { rough: .05, metal: .5 }); A.boite(l3 + 1, .34, 7.2, x3, 10.95, -5.7, BLANC, { b: .06 }); A.boite(l3 + 1.04, .12, 7.24, x3, 10.82, -5.7, ROUGE, LAQUE);
    for (const s of [1, -1]) A.boite(.2, 2.9, 4.4, x3 + s * l3 / 2, 9.45, -6.8, CLAIR); A.boite(l3 - .4, .8, .5, x3, 8.6, -5.3, SOMBRE, { b: .04 }); A.boite(l3 - 1, .04, .2, x3, 10.7, -6.5, '#fff', { em: 1.6 });
    for (let i = 0; i * 1.1 < l3 - 2; i++) ecran(A, .9, .55, x3 - l3 / 2 + 1.4 + i * 1.1, 9.3, -5.35, i); for (let i = 0; i <= Math.round(l3 / .8); i++) A.boite(.05, 2.6, .42, x3 - l3 / 2 + i * l3 / Math.round(l3 / .8), 9.4, -4.2, i % 6 ? '#dfe5e8' : ROUGE, { b: 0 });
    // machineries de toiture
    for (let i = 0; i < n - 3; i++) { const x = h - 9 - i * 4.4; if (x < x3 + l3 / 2 + 1.5) break; A.boite(2, 1.1, 1.5, x, 8.6, -7, '#c5cdd2', { b: .05 }); A.cyl(.55, .1, x, 9.2, -7, SOMBRE, { seg: 16 }); for (let k = 0; k < 4; k++) A.boite(1, .03, .12, x, 9.27, -7.4 + k * .26, ACIER, METAL); for (let k = 0; k < 6; k++) A.boite(1.7, .05, .03, x, 8.25 + k * .13, -6.23, ACIER, METAL); }
    for (let i = 0; i < 3; i++) { const x = x3 - 3 + i * 3; A.tour([[0, 0], [.35, .04], [.6, .16], [.72, .3]], x, 11.6, -7, BLANC, { seg: 16, axe: 'z' }); A.tige([x, 11.1, -7.1], [x, 11.7, -7.05], .05, ACIER, METAL); A.tige([x, 11.6, -7], [x, 11.6, -6.4], .015, ACIER, METAL); }
    for (let i = 0; i < n; i++) { // façade arrière : portes, fenêtres, descentes d'eau, bandeaux
      const x = -h + (i + .5) * PAS, z = FOND - .24; A.boite(PAS - .5, 1.1, .08, x, 3.4, z, EQUIPES[i % 8], { b: .02, ...LAQUE }); A.boite(2.6, 2.7, .1, x - 1.3, 1.4, z, '#7d8990', { b: .02 }); for (let k = 0; k < 9; k++) A.boite(2.5, .04, .04, x - 1.3, .3 + k * .28, z - .06, '#5d686f');
      A.boite(1.1, 2.15, .1, x + 1.7, 1.1, z, SOMBRE, { b: .02 }); A.boite(1.5, .08, .7, x + 1.7, 2.4, z - .3, CLAIR, { b: .02 }); A.tige([x + PAS / 2, 0, z - .02], [x + PAS / 2, 7.8, z - .02], .06, ACIER, METAL);
      for (const u of [-1.9, 0, 1.9]) { A.boite(1.5, 1.5, .1, x + u, 6.2, z + .06, '#24404f', { b: .02, rough: .06, metal: .6 }); A.boite(1.66, .1, .2, x + u, 5.4, z + .04, CLAIR); A.boite(.05, 1.5, .14, x + u, 6.2, z + .04, CLAIR); }
      A.boite(.7, .5, .45, x + 3, 2.6, z - .2, '#c5cdd2', { b: .03 }); A.cyl(.17, .03, x + 3, 2.6, z - .44, SOMBRE, { axe: 'z', seg: 12 });
    }
    for (const s of [1, -1]) { // flancs : grand logo et panneaux
      A.dans(s * (h + .14), 0, FOND / 2, s * Math.PI / 2, () => { A.boite(-FOND - .4, 4, .08, 0, 2.1, 0, CLAIR, { b: .02 }); A.boite(-FOND - .4, .5, .06, 0, .5, .04, ROUGE); if (s > 0) texte(A, 'GHOSTLINE', 1.05, 0, 1.75, .05, .1, NUIT); else for (const u of [-3, -1, 1, 3]) { A.boite(1.5, 1, .08, u, 3, .03, '#24404f', { b: .02, rough: .06, metal: .6 }); A.boite(1.6, .08, .16, u, 2.46, .05, BLANC); } for (let k = 0; k < 6; k++) A.boite(.03, 4, .03, -3.75 + k * 1.5, 2.1, .04, ACIER); });
    }
    escalier(A, 4.5, 1.5, -h - 5.7, 0, -5.5); A.boite(1.4, .1, 1.8, -h - .2, 4.5, -5.5, ACIER, METAL); tour(A, G, tx); return { A, G, L, tx };
  }
  // Tour de contrôle octogonale au bout du bâtiment
  function tour(A, G, x) {
    const z = -6.4; A.boite(4.6, 8, 4.6, x, 11.8, z, BLANC, { b: .12 }); A.boite(1.5, 7.6, .1, x, 11.9, z + 2.34, '#2c4e66', { rough: .08, metal: .7 }); for (let k = 0; k < 7; k++) A.boite(1.6, .06, .16, x, 8.6 + k * 1.1, z + 2.36, CLAIR, METAL);
    for (const s of [1, -1]) { A.boite(.35, 8, .14, x + s * 1.5, 11.8, z + 2.36, ROUGE, LAQUE); for (let k = 0; k < 3; k++) A.boite(.1, .9, 1.2, x + s * 2.33, 9.6 + k * 2.2, z, '#2c4e66', { rough: .08, metal: .7 }); }
    A.dans(x, 0, z, Math.PI / 8, () => {
      A.cyl(3, .9, 0, 15.75, 0, CLAIR, { r2: 4.2, seg: 8 }); A.cyl(4.35, .3, 0, 16.3, 0, ROUGE, { seg: 8, ...LAQUE }); A.cyl(3.9, .06, 0, 16.5, 0, SOMBRE, { seg: 8 }); G.m = A.m; G.cyl(3.85, 2.5, 0, 17.7, 0, '#6f9fbe', { r2: 4.5, seg: 8, ouvert: 1, rough: .04, metal: .5 }); G.m = new THREE.Matrix4();
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, s = Math.sin(a), c = Math.cos(a); A.tige([s * 3.85, 16.4, c * 3.85], [s * 4.5, 18.95, c * 4.5], .07, BLANC, METAL); }
      A.cyl(4.7, .35, 0, 19.1, 0, BLANC, { r2: 4.9, seg: 8 }); A.cyl(4.3, .3, 0, 19.4, 0, CLAIR, { r2: 3.2, seg: 8 }); A.cyl(3.4, .05, 0, 18.9, 0, '#fff7e2', { em: .8, seg: 8 }); A.cyl(1, 1, 0, 17, 0, '#4a555d', { seg: 8 });
      for (let k = 0; k < 8; k++) A.dans(0, 0, 0, (k + .5) * Math.PI / 4, () => { A.boite(2.4, .7, .6, 0, 16.85, 3.05, SOMBRE, { b: .04 }); ecran(A, .8, .45, -.45, 17.4, 3.05, k); ecran(A, .8, .45, .45, 17.4, 3.05, k + 1); });
    });
    A.tige([x, 19.5, z], [x, 24, z], .07, BLANC, METAL); for (let k = 0; k < 3; k++) A.tige([x - .7 + k * .15, 21 + k * .9, z], [x + .7 - k * .15, 21 + k * .9, z], .03, CLAIR, METAL); A.bille(.16, x, 24.1, z, '#ff2a1a', { em: 3 }); A.boite(1.6, .3, .2, x + 1.6, 20.3, z, SOMBRE, { b: .05 }); A.tige([x + 1.6, 19.5, z], [x + 1.6, 20.3, z], .06, ACIER, METAL);
  }

  /* ---------- Intérieur d'un garage ; la couleur de l'instance est celle de l'équipe ---------- */
  function garage() {
    const A = new Atelier(), zf = FOND + .05;
    A.boite(6.6, .02, .16, 0, .08, -1.1, '#ffffff', TINTE); for (const s of [1, -1]) { A.boite(.12, .02, 5.4, s * 1.7, .08, -4.4, '#ffffff', TINTE); A.boite(.05, .7, 8.2, s * 3.36, 3.2, -4.8, '#ffffff', { ...TINTE, em: .15 }); A.boite(.06, .1, 8.2, s * 3.34, 2.8, -4.8, SOMBRE); }
    A.boite(4.3, 1.5, .08, -1, 3, zf + .14, '#ffffff', { ...TINTE, em: .2, b: .02 }); for (let k = 0; k < 3; k++) A.profil([[0, 0], [.3, 0], [.75, .55], [.3, 1.1], [0, 1.1], [.45, .55]], .06, -2.4 + k * .8, 2.45, zf + .2, '#ffffff', { em: .4, b: .01 });
    // établi du fond : placards, tiroirs, plan de travail, écrans
    for (let k = 0; k < 4; k++) { const x = -2.75 + k * 1.1; A.boite(1.06, .85, .62, x, .5, zf + .42, k % 2 ? '#39434b' : '#ffffff', k % 2 ? { b: .025 } : { ...TINTE, b: .025 }); for (let i = 0; i < 3; i++) { A.boite(.94, .22, .02, x, .24 + i * .27, zf + .74, '#cfd6da', { rough: .4 }); A.boite(.4, .025, .03, x, .31 + i * .27, zf + .765, NOIR, METAL); } }
    A.boite(4.5, .06, .72, -1.1, .96, zf + .44, '#b5bec4', { b: .015, ...METAL }); for (let k = 0; k < 3; k++) { ecran(A, .74, .46, -2.6 + k * .9, 1.38, zf + .3, k); A.boite(.08, .2, .06, -2.6 + k * .9, 1.08, zf + .28, NOIR); A.boite(.42, .025, .15, -2.6 + k * .9, 1.01, zf + .62, NOIR); }
    A.boite(.36, .2, .3, .55, 1.09, zf + .4, ROUGE, { b: .03 }); A.cyl(.07, .26, .9, 1.12, zf + .45, '#2f6db5', { seg: 10 }); A.cyl(.07, .26, 1.05, 1.12, zf + .35, ORANGE, { seg: 10 });
    // panneau à outils du mur gauche : clés, marteaux, scies
    A.boite(.06, 1.25, 3.3, -3.28, 1.85, -5.6, '#5b666e'); for (let k = 0; k < 14; k++) {
      const z = -7.1 + k * .23, l = .22 + k * 7 % 5 * .08; A.tige([-3.22, 2.32, z], [-3.22, 2.32 - l, z], .013, CLAIR, METAL); A.boite(.025, .07, .07, -3.22, 2.34, z, CLAIR, METAL); A.boite(.03, .12, .04, -3.21, 1.62 - k % 3 * .04, z, [ROUGE, JAUNE, BLEU][k % 3]); A.tige([-3.22, 1.56, z], [-3.22, 1.36, z], .011, ACIER, METAL); }
    A.boite(.75, .07, 3.2, -2.92, .92, -5.6, '#a7734a', { b: .015 }); for (const z of [-7, -5.6, -4.2]) for (const x of [-3.2, -2.65]) A.boite(.07, .9, .07, x, .45, z, SOMBRE, METAL); A.boite(.7, .04, 3, -2.92, .3, -5.6, SOMBRE);
    for (let k = 0; k < 4; k++) A.boite(.45, .3, .5, -2.95, .48, -6.7 + k * .72, [BLEU, SOMBRE, JAUNE, ROUGE][k], { b: .03 }); // bacs
    A.boite(.22, .16, .16, -2.75, 1.04, -4.5, '#2f5f8f', { b: .02, ...METAL }); A.boite(.07, .16, .2, -2.62, 1.15, -4.5, '#2f5f8f', METAL); A.tige([-2.6, 1.08, -4.5], [-2.35, 1.08, -4.5], .02, CLAIR, METAL); // étau
    // servantes à outils
    for (const [x, z, a] of [[-2.7, -2.6, 1.5], [2.75, -7.7, 0]]) A.dans(x, 0, z, a, () => {
      A.boite(.86, .82, .5, 0, .6, 0, '#ffffff', { ...TINTE, b: .03 }); for (let k = 0; k < 5; k++) { A.boite(.76, .13, .02, 0, .3 + k * .15, .255, '#343d44', { rough: .4 }); A.boite(.6, .02, .03, 0, .345 + k * .15, .275, CLAIR, METAL); }
      A.boite(.9, .04, .54, 0, 1.03, 0, NOIR, { b: .01 }); for (let k = 0; k < 5; k++) A.tige([-.3 + k * .14, 1.07, -.15], [-.26 + k * .14, 1.07, .16], .014, CLAIR, METAL); for (const s of [1, -1]) for (const t of [1, -1]) A.cyl(.08, .05, s * .34, .1, t * .18, NOIR, { axe: 'z', seg: 10 }); A.tige([.46, .8, -.2], [.46, .8, .2], .02, CLAIR, METAL);
    });
    // rayonnage de pneus à droite
    for (const z of [-3.1, -6.6]) for (const x of [3.2, 2.62]) A.tige([x, .06, z], [x, 2.3, z], .025, CLAIR, METAL); for (const y of [.42, 1.4]) { for (const x of [3.16, 2.66]) A.tige([x, y, -3.1], [x, y, -6.6], .022, CLAIR, METAL); for (let k = 0; k < 7; k++) A.tour([[.2, -.17], [.36, -.17], [.4, -.12], [.4, .12], [.36, .17], [.2, .17], [.2, -.17]], 2.91, y + .33, -3.35 - k * .5, '#191a1d', { ...MAT, axe: 'z', seg: 14 }); for (let k = 0; k < 7; k++) A.put(new THREE.TorusGeometry(.3, .015, 4, 14).translate(2.91, y + .33, -3.17 - k * .5), k % 2 ? JAUNE : '#ff4a30'); }
    // perche d'écrans au plafond, face à la piste
    A.tige([0, 4, -1.7], [0, 3.15, -1.7], .04, ACIER, METAL); A.boite(1.9, .06, .08, 0, 3.12, -1.7, SOMBRE, METAL); ecran(A, .85, .5, -.46, 2.84, -1.62, 1); ecran(A, .85, .5, .46, 2.84, -1.62, 2);
    // rampe lumineuse autour de la voiture
    for (const s of [1, -1]) { A.boite(.12, .1, 5.2, s * 1.75, 3.5, -4.6, SOMBRE); A.boite(.08, .03, 5, s * 1.75, 3.44, -4.6, '#f3fbff', { em: 2.6 }); } for (const z of [-2, -7.2]) { A.boite(3.4, .1, .12, 0, 3.5, z, SOMBRE); A.boite(3.2, .03, .08, 0, 3.44, z, '#f3fbff', { em: 2.6 }); }
    // enrouleur et tuyau d'air comprimé
    A.cyl(.26, .16, -1.75, 3.2, -2.9, ORANGE, { axe: 'z', seg: 16 }); A.cyl(.1, .2, -1.75, 3.2, -2.9, NOIR, { axe: 'z', seg: 10 }); A.tuyau([[-1.75, 3, -2.9], [-1.8, 1.9, -2.85], [-1.65, .9, -2.8], [-1.75, .15, -2.4], [-1.3, .1, -1.9], [-.9, .1, -2.2], [-1.1, .1, -2.6]], .022, ORANGE, { pas: 30 }); A.tuyau([[3.2, 3.3, -7.9], [3, 2.2, -7.8], [2.9, 1.1, -7.6]], .02, BLEU, { pas: 10 });
    // cric, bidon, compresseur, extincteur, ventilateur
    A.boite(1.5, .07, .16, .2, .16, -1.75, ROUGE, { b: .02 }); A.tige([.9, .2, -1.75], [1.7, .95, -1.75], .025, CLAIR, METAL); for (const s of [1, -1]) A.cyl(.09, .05, .1, .1, -1.75 + s * .16, NOIR, { axe: 'z', seg: 10 });
    A.cyl(.24, .8, 1.9, .5, zf + .5, BLEU, { seg: 14, ...LAQUE }); for (const y of [.3, .5, .7]) A.put(new THREE.TorusGeometry(.245, .014, 4, 14).rotateX(Math.PI / 2).translate(1.9, y, zf + .5), '#0f5596'); A.cyl(.2, .8, 2.95, .45, -2.4, ROUGE, { axe: 'z', seg: 12, ...LAQUE }); A.boite(.3, .26, .4, 2.95, .76, -2.4, SOMBRE, { b: .04 }); extincteur(A, -3.1, .06, -1.1);
    return A.fin();
  }

  // Monoplace simplifiée sur chandelles, train avant démonté ; avant = +x
  function monoplace(A, o = {}) {
    const loft = Cars.loft, piece = (S, a, b, col, m) => A.put(Cars.merge([loft(S, a, b)], .5), col, m), y0 = o.leve || 0;
    A.dans(0, y0, 0, 0, () => {
      piece([[2.3, .34, 0, .08, .05, 2.4], [1.75, .43, 0, .175, .115, 2.8], [1.15, .5, 0, .255, .175, 3], [.62, .53, 0, .34, .235, 3], [.15, .54, 0, .37, .26, 3], [-.45, .56, 0, .35, .3, 2.8], [-1, .55, 0, .27, .29, 2.6], [-1.6, .5, 0, .16, .18, 2.4], [-2.05, .47, 0, .08, .09, 2.2]], 18, 14, '#ffffff', TINTE);
      piece([[-.34, .98, 0, .135, .17, 2.3], [-.6, .96, 0, .15, .2, 2.3], [-1.05, .86, 0, .1, .2, 2.1], [-1.6, .7, 0, .045, .16, 2], [-2, .6, 0, .02, .1, 2]], 8, 10, '#ffffff', TINTE); for (const z of [1, -1]) piece([[.62, .5, z * .6, .2, .16, 3.6], [-.3, .46, z * .57, .235, .185, 3], [-.95, .4, z * .46, .17, .14, 2.6], [-1.55, .34, z * .33, .07, .08, 2.2]], 10, 12, '#ffffff', TINTE);
      A.boite(2.7, .05, 1.42, -.35, .16, 0, NOIR); A.boite(.4, .03, 1.9, 2.3, .22, 0, '#ffffff', TINTE); A.boite(.2, .025, 1.8, 2.1, .3, 0, BLANC); A.boite(.34, .04, 1.34, -2.12, 1.12, 0, '#ffffff', TINTE); A.boite(.14, .03, 1.34, -2.3, 1.24, 0, BLANC); for (const z of [1, -1]) { A.boite(.6, .3, .03, 2.2, .3, z * .96, BLANC, { b: .01 }); A.boite(.62, .62, .03, -2.12, 1, z * .69, BLANC, { b: .01 }); } A.tige([-2.05, .5, 0], [-2.1, 1.1, 0], .04, NOIR);
      piece([[.52, .765, 0, .12, .03, 2.4], [0, .815, 0, .27, .05, 2.8], [-.3, .84, 0, .2, .06, 2.6]], 5, 12, NOIR, MAT); A.put(new THREE.TorusGeometry(.32, .03, 6, 14, Math.PI).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).scale(1.9, 1, .9).translate(-.15, 1.02, 0), NOIR);
      for (const z of [1, -1]) for (const [x, X] of [[1.35, 1.35], [-1.35, -1.3]]) { for (const [d, y] of [[.2, .55], [-.2, .55], [.2, .32], [-.2, .32]]) A.tige([x + d, y, z * .22], [X, y > .4 ? .53 : .3, z * .8], .02, NOIR); A.cyl(.17, .05, X, .42, z * .8, ACIER, { axe: 'z', seg: 14, ...METAL }); A.cyl(.07, .2, X, .42, z * .82, SOMBRE, { axe: 'z', seg: 8 }); }
      for (const z of [1, -1]) { roue(A, -1.35, .42, z * .95, .42, .4, z, { bande: JAUNE }); if (!o.demonte) roue(A, 1.35, .42, z * .93, .42, .36, z, { bande: JAUNE }); }
    });
    if (y0) for (const x of [1, -1.05]) for (const z of [.35, -.35]) { A.cyl(.14, .3 + y0 - .16, x, (.14 + y0) / 2 + .05, z, ROUGE, { r2: .06, seg: 6 }); A.boite(.3, .03, .3, x, .08, z, SOMBRE); }
    if (o.demonte) { for (const z of [1, -1]) A.dans(1.5, .24, z * 1.55, [z * .4, 0, Math.PI / 2], () => roue(A, 0, 0, 0, .42, .36, 1, { bande: JAUNE })); }
    return A;
  }

  /* ---------- Voie des stands ---------- */
  // Poste de commandement posé contre le muret ; l'équipage regarde la piste (+z)
  function poste() {
    const A = new Atelier(); A.boite(5, .3, 1.9, 0, .15, 0, '#4b565e', { b: .04 }); A.boite(4.9, .03, 1.8, 0, .31, 0, '#6f7b83', METAL); A.boite(5, .06, .1, 0, .3, -.96, JAUNE);
    A.boite(4.7, .75, .12, 0, .7, .72, '#ffffff', { ...TINTE, b: .03 }); A.boite(4.4, .4, .03, 0, .87, .79, NUIT); texte(A, 'GHOSTLINE', .28, 0, .73, .8, .035, BLANC); A.boite(4.7, .06, .62, 0, 1.1, .45, NOIR, { b: .02 });
    for (let k = 0; k < 6; k++) A.dans(-1.95 + k * .78, 1.42, .55, [Math.PI, 0, -.12], () => ecran(A, .7, .44, 0, 0, 0, k)); for (let k = 0; k < 5; k++) A.dans(-1.6 + k * .8, 1.93, .6, [Math.PI, 0, .16], () => ecran(A, .74, .42, 0, 0, 0, k + 2));
    for (const s of [1, -1]) { A.boite(.12, 2.2, .14, s * 2.4, 1.4, .66, SOMBRE, { b: .02, ...METAL }); A.boite(.1, .12, 1.7, s * 2.4, 2.5, -.02, SOMBRE, { b: .02 }); A.boite(.05, 1.3, .9, s * 2.44, .95, .1, '#ffffff', { ...TINTE, b: .015 }); }
    A.boite(5.3, .12, 2.1, 0, 2.62, -.05, '#ffffff', { ...TINTE, b: .05 }); A.boite(5.34, .05, 2.14, 0, 2.55, -.05, BLANC); A.boite(4.4, .03, .1, 0, 2.52, -.2, '#fff8e8', { em: 2 });
    for (let k = 0; k < 4; k++) { const x = -1.65 + k * 1.1; A.cyl(.2, .04, x, .35, -.35, SOMBRE, { seg: 12 }); A.tige([x, .35, -.35], [x, .92, -.35], .03, CLAIR, METAL); A.boite(.4, .09, .38, x, .96, -.35, NOIR, { b: .03 }); A.boite(.38, .42, .07, x, 1.22, -.54, NOIR, { b: .03 }); A.boite(.36, .03, .1, x, .55, -.2, ACIER, METAL); }
    for (const [x, h] of [[-2, 1.1], [-1.4, .7], [1.9, 1.4]]) { A.tige([x, 2.65, .2], [x, 2.65 + h, .2], .015, CLAIR, METAL); A.cyl(.03, .16, x, 2.7 + h, .2, BLANC, { seg: 6 }); } A.tour([[0, 0], [.18, .02], [.32, .1], [.36, .2]], 1.2, 2.72, 0, BLANC, { seg: 14 }); return A.fin();
  }
  // Pile de quatre pneus lisses avec bandes de couleur
  function pilePneus() {
    const A = new Atelier(); for (let k = 0; k < 4; k++) { const y = .19 + k * .37, x = Math.sin(k * 5) * .015; A.tour([[.25, -.17], [.38, -.17], [.42, -.12], [.42, .12], [.38, .17], [.25, .17], [.23, 0], [.25, -.17]], x, y, 0, '#1a1b1e', { ...MAT, seg: 20 }); A.put(new THREE.TorusGeometry(.33, .012, 4, 20).rotateX(Math.PI / 2).translate(x, y + .172, 0), '#ffffff', { tint: 1 }); }
    A.cyl(.22, .03, 0, 1.44, 0, ACIER, { ...METAL, seg: 12 }); return A.fin();
  }
  // Table haute, quatre chaises, parasol
  function table() {
    const A = new Atelier(); A.cyl(.55, .045, 0, .75, 0, BLANC, { seg: 20, rough: .4 }); A.cyl(.04, .74, 0, .38, 0, CLAIR, { ...METAL, seg: 8 }); A.cyl(.3, .03, 0, .02, 0, SOMBRE, { seg: 14 });
    for (let k = 0; k < 4; k++) A.dans(0, 0, 0, k * Math.PI / 2 + .5, () => { A.boite(.42, .04, .42, .92, .46, 0, '#ffffff', { ...TINTE, b: .015 }); A.boite(.04, .42, .4, 1.12, .72, 0, '#ffffff', { ...TINTE, b: .015 }); for (const u of [.75, 1.1]) for (const v of [-.17, .17]) A.tige([u, 0, v], [u, .46, v], .014, CLAIR, { ...METAL, seg: 5 }); });
    A.tige([0, .7, 0], [0, 2.75, 0], .03, BLANC, METAL); // toile à huit pans tendue
    const p = [], n = 8, R = 1.6; for (let k = 0; k < n; k++) { const a = k / n * 6.283, b = (k + 1) / n * 6.283, P = (t, r, y) => [Math.cos(t) * r, y, -Math.sin(t) * r], T = [0, 2.8, 0], U = P(a, R * .55, 2.58), V = P(b, R * .55, 2.58), W = P(a, R, 2.25), X = P(b, R, 2.25), Y = P(a, R, 2.08), Z = P(b, R, 2.08); p.push([[...T, ...U, ...V], [...U, ...W, ...X, ...U, ...X, ...V], [...W, ...Y, ...Z, ...W, ...Z, ...X]].flat()); }
    p.forEach((q, k) => { const g = new THREE.BufferGeometry(), dos = []; for (let i = 0; i < q.length; i += 9) dos.push(...q.slice(i, i + 3), ...q.slice(i + 6, i + 9), ...q.slice(i + 3, i + 6)); g.setAttribute('position', new THREE.Float32BufferAttribute([...q, ...dos], 3)); g.computeVertexNormals(); A.put(g, k % 2 ? BLANC : '#ffffff', k % 2 ? {} : { tint: 1 }); });
    A.bille(.05, 0, 2.84, 0, CLAIR, METAL); A.cyl(.035, .11, .2, .83, .1, '#ffb347', { seg: 8 }); A.cyl(.035, .11, -.15, .83, -.2, '#e8f2f6', { seg: 8 }); return A.fin();
  }
  // Plot de chantier
  function plot() { const A = new Atelier(); A.boite(.4, .04, .4, 0, .02, 0, NOIR, { b: .01 }); A.cyl(.15, .22, 0, .15, 0, ORANGE, { r2: .115, seg: 14 }); A.cyl(.117, .13, 0, .325, 0, BLANC, { r2: .083, seg: 14 }); A.cyl(.083, .12, 0, .45, 0, ORANGE, { r2: .05, seg: 14 }); A.cyl(.052, .07, 0, .545, 0, BLANC, { r2: .034, seg: 14 }); A.cyl(.034, .05, 0, .605, 0, ORANGE, { r2: .024, seg: 14 }); return A.fin(); }
  // Barrière métallique de 2,3 m
  function barriere() { const A = new Atelier(), t = (a, b, r = .02) => A.tige(a, b, r, '#aeb8bf', METAL); t([-1.12, .15, 0], [-1.12, 1.1, 0]); t([1.12, .15, 0], [1.12, 1.1, 0]); t([-1.12, 1.1, 0], [1.12, 1.1, 0]); t([-1.12, .25, 0], [1.12, .25, 0]); for (let k = 1; k < 15; k++) t([-1.12 + k * .149, .25, 0], [-1.12 + k * .149, 1.1, 0], .009); for (const s of [1, -1]) { t([s * .9, .02, -.32], [s * .9, .02, .32]); t([s * .9, .02, 0], [s * .9, .25, 0]); } A.boite(1.3, .42, .02, 0, .72, 0, '#ffffff', { ...TINTE, b: .006 }); return A.fin(); }

  /* ---------- Véhicules du paddock ---------- */
  // Semi-remorque d'écurie, avant vers +x
  function camion() {
    const A = new Atelier(), R = .5;
    // remorque
    A.boite(12.6, 2.75, 2.5, -2.4, 2.55, 0, '#ffffff', { ...TINTE, b: .07 }); A.boite(12.7, .12, 2.56, -2.4, 1.2, 0, CLAIR, METAL); A.boite(12.7, .1, 2.56, -2.4, 3.92, 0, CLAIR, METAL);
    for (const s of [1, -1]) {
      A.profil([[-6, -.9], [-2.6, -.9], [1.2, .95], [-1.6, .95]], .03, -2.4, 2.5, s * 1.255, BLANC, { b: .008 }); A.profil([[-1.9, -.9], [-1.1, -.9], [2.7, .95], [1.9, .95]], .03, -2.4, 2.5, s * 1.255, NUIT, { b: .008 }); A.dans(1.3, 1.85, s * 1.25, s > 0 ? 0 : Math.PI, () => texte(A, 'GHOSTLINE', .72, 0, 0, 0, .04, BLANC));
      A.boite(6.2, .72, .06, -1.7, .78, s * 1.2, '#dfe4e7', { b: .02 }); for (let k = 0; k < 9; k++) A.boite(.12, .06, .04, -8.4 + k * 1.5, 1.3, s * 1.28, '#ffa21f', { em: .6 });
      for (const x of [-7.4, -6.15, -4.9]) roue(A, x, R, s * 1.03, R, .38, s, { seg: 16, rayons: 5 }); for (const [x, w] of [[2.6, .56], [5.35, .34]]) roue(A, x, R, s * (1.24 - w / 2), R, w, s, { seg: 16, rayons: 5 });
      A.put(new THREE.CylinderGeometry(R + .12, R + .12, .5, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(5.35, R, s * 1.02), SOMBRE); A.cyl(.3, 1.1, 3.95, .72, s * .95, CLAIR, { axe: 'x', seg: 14, ...METAL });
    }
    A.boite(.08, 2.4, 1.18, -8.73, 2.55, .61, BLANC, { b: .02 }); A.boite(.08, 2.4, 1.18, -8.73, 2.55, -.61, BLANC, { b: .02 }); for (const z of [.3, -.3]) A.tige([-8.8, 1.4, z], [-8.8, 3.75, z], .02, ACIER, METAL); for (const z of [1, -1]) A.boite(.06, .16, .5, -8.76, 1.05, z * .9, '#c2150a', { em: .7 }); A.boite(.1, .14, 2.3, -8.6, .62, 0, SOMBRE);
    A.boite(9, .22, .9, -4, 1, 0, SOMBRE); A.boite(4.4, .24, .9, 4.2, .85, 0, SOMBRE);
    // tracteur
    A.profil([[4.5, .75], [6.72, .75], [6.78, 1.5], [6.62, 2.5], [6.2, 3.35], [4.5, 3.5]], 2.42, 0, 0, 0, '#ffffff', { ...TINTE, b: .08 }); A.profil([[4.4, 3.4], [6, 3.4], [5.3, 4], [4.4, 4.05]], 2.2, 0, 0, 0, '#ffffff', { ...TINTE, b: .08 });
    A.dans(6.5, 2.72, 0, [0, .2], () => { A.boite(.12, .98, 2.2, 0, 0, 0, '#16242f', { b: .04, rough: .06, metal: .5 }); A.boite(.4, .06, 2.3, .16, .58, 0, NOIR, { b: .02 }); }); for (const s of [1, -1]) { A.profil([[5.1, 2.1], [6.35, 2.1], [6.15, 2.95], [5.1, 3.02]], .04, 0, 0, s * 1.22, '#16242f', { b: .01, rough: .06, metal: .5 }); A.tige([6.5, 2.9, s * 1.2], [6.62, 2.8, s * 1.5], .025, NOIR); A.boite(.12, .62, .26, 6.62, 2.55, s * 1.5, NOIR, { b: .04 }); A.boite(.4, .05, .06, 5.35, 1.95, s * 1.24, NOIR); A.boite(.1, .24, .5, 6.78, 1.02, s * .88, '#f6fbff', { em: .9, b: .03 }); A.boite(.5, .1, .5, 5.9, .55, s * 1.05, SOMBRE); }
    for (let k = 0; k < 5; k++) A.boite(.08, .09, 1.7, 6.79, 1.3 + k * .16, 0, NOIR, { b: .02 }); A.boite(.25, .4, 2.44, 6.75, .72, 0, SOMBRE, { b: .06 }); for (let k = 0; k < 5; k++) A.boite(.14, .08, .16, 5.85, 3.62, -.8 + k * .4, '#ffb033', { em: .8 }); A.tige([4.35, 1, 1], [4.35, 3.9, 1], .08, CLAIR, METAL); return A.fin();
  }
  // Réceptif à deux étages : salon vitré, terrasse sur le toit, auvent ; façade vers +z
  function motorhome() {
    const A = new Atelier(), l = 12; A.boite(l, .5, 5, 0, .3, 0, SOMBRE, { b: .05 }); A.boite(l, 2.7, 5, 0, 1.9, 0, '#ffffff', { ...TINTE, b: .1 }); A.boite(l - 1.4, 1.9, .06, -.2, 1.85, 2.5, '#1c3646', { rough: .05, metal: .6 }); for (let k = 0; k <= 7; k++) A.boite(.07, 1.95, .1, -5.5 + k * 1.52, 1.85, 2.53, CLAIR, METAL); A.boite(1.2, 2.1, .1, 4.1, 1.65, 2.55, '#3a5b70', { b: .02, rough: .06, metal: .5 }); A.boite(.06, .5, .08, 3.65, 1.6, 2.63, CLAIR, METAL);
    A.boite(l + .3, .2, 5.3, 0, 3.32, 0, BLANC, { b: .06 }); A.boite(l * .55, 2.4, 3.8, -2.5, 4.6, -.5, '#ffffff', { ...TINTE, b: .1 }); A.boite(l * .5, 1.4, .06, -2.5, 4.6, 1.42, '#1c3646', { rough: .05, metal: .6 }); A.boite(l * .58, .18, 4.4, -2.5, 5.88, -.3, BLANC, { b: .05 }); texte(A, 'GHOSTLINE', .5, -2.5, 5.3, 1.42, .07, BLANC);
    garde(A, l, 0, 3.4, 2.5); garde(A, 5, 6, 3.4, 0, Math.PI / 2); // auvent rayé
    for (let k = 0; k < 10; k++) A.dans(-4.95 + k * 1.1, 3, 3.35, [0, 0, .2], () => A.boite(1.1, .05, 1.8, 0, 0, 0, '#ffffff', k % 2 ? {} : { tint: 1 })); for (const s of [1, -1]) A.tige([s * 5.4, 0, 4.15], [s * 5.4, 2.82, 4.15], .035, CLAIR, METAL); for (let k = 0; k < 3; k++) A.boite(1.6, .16, .35, 4.1, .1 + k * .14, 3.3 - k * .3, ACIER, METAL);
    for (let k = 0; k < 5; k++) { A.boite(1.5, .9, .06, -4.7 + k * 2.2, 2.2, -2.5, '#1c3646', { b: .02, rough: .05, metal: .6 }); A.boite(1.6, .06, .14, -4.7 + k * 2.2, 1.7, -2.5, CLAIR); } A.boite(l * .5, .9, .06, -2.5, 4.7, -2.4, '#1c3646', { rough: .05, metal: .6 }); for (const s of [1, -1]) A.boite(.06, 1.2, 3, s * 6, 2.1, 0, '#1c3646', { b: .02, rough: .05, metal: .6 }); A.boite(l + .06, .35, 5.06, 0, 1, 0, BLANC, { b: .04 });
    A.boite(1.2, .5, 1, 2.8, 3.7, -1.4, CLAIR, { b: .05 }); A.dans(2, 3.42, .6, 0, () => { A.cyl(.45, .04, 0, .7, 0, BLANC, { seg: 14 }); A.cyl(.04, .7, 0, .35, 0, CLAIR, METAL); }); for (const s of [1, -1]) roue(A, s * 4.2, .42, 2.36, .42, .3, 1, { seg: 14, rayons: 5 }); return A.fin();
  }
  // Ambulance : fourgon blanc à bandes ; avant +x
  function ambulance(A) {
    A.profil([[-2.9, .42], [2.75, .42], [2.9, .8], [2.8, 1.2], [1.95, 1.5], [1.25, 2.4], [1, 2.65], [-2.85, 2.68]], 2.05, 0, 0, 0, BLANC, { b: .09, ...LAQUE }); A.dans(1.66, 1.98, 0, [0, .66], () => A.boite(.05, 1.06, 1.8, .06, 0, 0, '#14222d', { b: .02, rough: .05, metal: .6 }));
    for (const s of [1, -1]) { A.profil([[.35, 1.5], [1.75, 1.5], [1.2, 2.28], [.35, 2.32]], .04, 0, 0, s * 1.02, '#14222d', { b: .01, rough: .05, metal: .6 }); for (let k = 0; k < 10; k++) for (let j = 0; j < 2; j++) A.boite(.54, .26, .03, -2.5 + k * .54, .86 + j * .26, s * 1.03, (k + j) % 2 ? '#ff6a13' : '#d8f23c', { em: .15 }); A.dans(-1.3, 1.62, s * 1.02, s > 0 ? 0 : Math.PI, () => texte(A, 'SECOURS', .4, 0, 0, 0, .025, '#c5200f')); for (const x of [-1.75, 1.75]) roue(A, x, .38, s * .9, .38, .26, s, { seg: 16, rayons: 5 }); A.boite(.08, .22, .4, 2.86, .95, s * .75, '#fbfdff', { em: .9, b: .03 }); A.boite(.05, .5, .16, -2.92, 1.1, s * .9, '#c2150a', { em: .6 }); A.boite(.16, .26, .1, 1.7, 1.5, s * 1.16, NOIR, { b: .03 }); }
    for (const s of [1, -1]) { for (const x of [.3, -.75, -2.1]) A.boite(.015, 1.7, .02, x, 1.55, s * 1.03, '#8e979d'); A.boite(2.9, .05, .04, -1.2, 2.45, s * 1.02, '#8e979d', METAL); A.boite(.16, .04, .04, .15, 1.45, s * 1.05, NOIR); for (const x of [-1.75, 1.75]) A.put(new THREE.TorusGeometry(.45, .05, 5, 14, Math.PI).translate(x, .4, s * 1.02), SOMBRE); A.boite(.03, .72, .74, -2.93, 2.05, s * .45, '#14222d', { b: .01, rough: .05, metal: .6 }); A.boite(.03, .5, .8, -2.92, 1, s * .46, s > 0 ? '#ff6a13' : '#d8f23c', { em: .15 }); A.boite(.05, .3, .04, -2.95, 1.5, s * .08, NOIR); } A.boite(.02, 2, .02, -2.94, 1.55, 0, '#59646c'); A.boite(.3, .1, 1.9, -2.98, .45, 0, SOMBRE, { b: .02 });
    A.boite(.36, .14, 1.7, .75, 2.76, 0, '#1a56ff', { em: 2.2, b: .04 }); A.boite(.2, .14, 1.4, -2.65, 2.76, 0, '#1a56ff', { em: 2.2, b: .04 }); A.boite(.08, .3, 1.3, 2.88, .68, 0, NOIR); A.boite(.9, .12, 1.2, -.8, 2.76, 0, CLAIR, { b: .03 });
  }
  // Grue mobile de levage, flèche télescopique
  function grue(A) {
    A.boite(9, .5, 2.4, 0, 1.05, 0, '#f2b705', { b: .06, ...LAQUE }); for (const s of [1, -1]) { for (const x of [-3.2, -1.9, 1.9, 3.3]) roue(A, x, .55, s * 1, .55, .42, s, { seg: 16, rayons: 5 }); for (const x of [-4.2, .1]) { A.boite(.28, .24, 1.6, x, .85, s * 1.9, SOMBRE, METAL); A.tige([x, 1, s * 2.6], [x, .1, s * 2.6], .09, CLAIR, METAL); A.boite(.7, .08, .7, x, .06, s * 2.6, SOMBRE); } }
    A.profil([[3.5, 1.2], [5.1, 1.2], [5.1, 1.9], [4.7, 2.6], [3.5, 2.6]], 2.2, 0, 0, 0, '#f2b705', { b: .06, ...LAQUE }); A.dans(4.95, 2.22, 0, [0, .52], () => A.boite(.05, .75, 2, 0, 0, 0, '#14222d', { rough: .05, metal: .6 })); A.cyl(1, .3, -1.6, 1.45, 0, SOMBRE, { seg: 20 });
    A.dans(-1.6, 1.6, 0, .5, () => {
      A.boite(3.4, .9, 2.1, -.5, .5, 0, '#f2b705', { b: .08, ...LAQUE }); A.boite(1, 1.2, 2.2, -2.3, .65, 0, SOMBRE, { b: .08 }); A.profil([[.2, 0], [1.6, 0], [1.75, .7], [1.4, 1.6], [.2, 1.6]], .9, 0, .5, 1, '#1d3442', { b: .05, rough: .08, metal: .5 }); for (let k = 0; k < 5; k++) A.boite(.03, .5, .3, -2.82, .65, -.8 + k * .4, k % 2 ? JAUNE : NOIR);
      A.dans(-1.2, 1.2, -.3, [0, .98], () => { [[8, .7, 4], [7, .55, 10.6], [6, .42, 16.2]].forEach(([l, e, x], k) => { A.boite(l, e, e * .8, x, 0, 0, k % 2 ? BLANC : '#f2b705', { b: .06, ...LAQUE }); A.boite(.3, e + .14, e * .8 + .14, x + l / 2, 0, 0, SOMBRE, { b: .03 }); }); }); A.tige([.4, .8, -.3], [1.6, 5.2, -.3], .13, CLAIR, METAL);
      const x = -1.2 + Math.cos(.98) * 19.3, y = 1.2 + Math.sin(.98) * 19.3; A.tige([x, y, -.3], [x, 9, -.3], .02, NOIR); A.boite(.4, .6, .3, x, 8.8, -.3, JAUNE, { b: .05 }); A.put(new THREE.TorusGeometry(.2, .05, 6, 12, 4.4).translate(x, 8.25, -.3), SOMBRE, METAL);
    });
  }
  // Podium : trois marches, arche, mur en relief, coupes ; face +z
  function podium(A) {
    A.boite(10.4, .7, 4.6, 0, .35, 0, '#2a333b', { b: .06 }); A.boite(10.5, .08, 4.7, 0, .74, 0, ROUGE, { b: .02 }); for (let k = 0; k < 22; k++) A.boite(.4, .34, .05, -4.6 + k * .44, .3, 2.32, k % 2 ? BLANC : NOIR);
    [[0, 1.1, 1], [-2.4, .75, 2], [2.4, .5, 3]].forEach(([x, h, n], k) => { A.boite(2.3, h, 1.7, x, .78 + h / 2, .3, BLANC, { b: .05 }); A.boite(2.36, .06, 1.76, x, .8 + h, .3, ['#e8b923', '#c8d0d6', '#b87333'][k], { ...METAL, b: .02 }); texte(A, String(n), Math.min(.8, h * .8), x, .8 + h * .1, 1.15, .06, ['#d9a400', '#8d979e', '#a5622a'][k], METAL); });
    A.boite(10, 4.2, .3, 0, 2.9, -1.9, NUIT, { b: .05 }); texte(A, 'GHOSTLINE', 1.05, 0, 3.55, -1.75, .16, '#ffffff', { em: .35, biseau: 1 }); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) texte(A, (i + j) % 2 ? 'APEX' : 'NEURO', .26, -4 + i * 1.6, 1.35 + j * .9, -1.75, .03, (i + j) % 2 ? '#ff5a3c' : JAUNE);
    for (const s of [1, -1]) { A.dans(s * 5.25, 3.3, -1.7, [0, Math.PI / 2], () => treillis(A, 5.2, .55, CLAIR, { r: .045 })); escalier(A, .74, 1.4, s * 7, 0, .4, s > 0 ? Math.PI : 0); A.cyl(.12, 1, s * 4.3, 1.25, 1.4, NOIR, { r2: .16, seg: 10 }); A.tour([[.02, 0], [.12, .02], [.03, .1], [.03, .25], [.13, .36], [.17, .6], [.15, .6], [.1, .38]], s * 4.3, 1.75, 1.4, '#f3c12b', { metal: .9, rough: .22, seg: 14 }); }
    A.dans(0, 5.9, -1.7, 0, () => treillis(A, 11, .55, CLAIR, { r: .045 })); for (let k = 0; k < 6; k++) { const x = -4.2 + k * 1.7; A.dans(x, 5.45, -1.35, [0, 0, .6], () => { A.cyl(.16, .34, 0, 0, 0, NOIR, { seg: 12 }); A.cyl(.14, .03, 0, -.18, 0, '#fff3cf', { em: 2, seg: 12 }); }); }
  }

  /* ---------- Le long du circuit ---------- */
  // Mât de 18 m : fût, échelle, passerelle, grappe de 12 projecteurs tournés vers la piste (+z)
  function mat(simple) {
    const A = new Atelier(), H = 17; A.boite(1.5, .5, 1.5, 0, .2, 0, '#b3babf', { b: .08, ...MAT }); A.cyl(.34, H, 0, H / 2, 0, '#b4bec5', { r2: .17, seg: simple ? 8 : 14, ...METAL }); A.cyl(.44, .12, 0, .5, 0, ACIER, { seg: 12, ...METAL }); A.boite(.32, .8, .1, 0, 1.4, .31, '#6c7880', { b: .02 });
    if (!simple) { for (let k = 0; k < 8; k++) A.cyl(.04, .14, Math.cos(k * .785) * .4, .6, Math.sin(k * .785) * .4, SOMBRE, { seg: 6 }); for (const s of [1, -1]) A.tige([s * .19, 2.6, -.48], [s * .19, H, -.3], .02, ACIER, { ...METAL, seg: 5 }); for (let y = 2.8; y < H; y += .42) A.tige([-.19, y, -.48 + (y - 2.6) * .0125], [.19, y, -.48 + (y - 2.6) * .0125], .014, ACIER, { ...METAL, seg: 4 }); }
    A.boite(4.4, .07, 1, 0, H - 1, .1, ACIER, METAL); if (!simple) { garde(A, 4.4, 0, H - 1, -.4); garde(A, 1, 2.2, H - 1, .1, Math.PI / 2); garde(A, 1, -2.2, H - 1, .1, Math.PI / 2); }
    for (let j = 0; j < 3; j++) { const y = H + .1 + j * .92, z = .55 - j * .12; A.boite(4.3, .11, .11, 0, y - .1, z - .4, ACIER, METAL); for (let i = 0; i < 4; i++) A.dans(-1.62 + i * 1.08, y + .12, z, [(i - 1.5) * -.12, 0, .5], () => {
      A.boite(.86, .7, .16, 0, 0, .08, '#cdd6db', { b: .04, ...METAL }); A.boite(.6, .5, .2, 0, 0, -.08, '#8d989f', { b: .06, ...METAL }); A.boite(.74, .58, .03, 0, 0, .165, '#fbfdff', { em: .9, rough: .1 }); if (simple) return;
      for (let k = 0; k < 5; k++) A.boite(.5, .035, .1, 0, -.2 + k * .1, -.2, '#6c777e'); A.boite(.88, .025, .3, 0, .36, .26, '#59646c'); for (const s of [1, -1]) { A.boite(.03, .5, .06, s * .46, -.05, 0, SOMBRE); A.boite(.025, .68, .22, s * .43, 0, .24, '#59646c'); } }); }
    for (const s of [1, -1]) A.tige([s * 1.4, H - 1, -.05], [s * 1.4, H + 2, -.05], .05, ACIER, METAL); A.tige([0, H, -.1], [0, H + 3.2, -.1], .025, CLAIR, METAL); return A.fin();
  }
  // Module de 2 m de pneus empilés et sanglés, avec bande de protection côté piste (+z)
  function murPneus(simple) {
    const A = new Atelier(), seg = simple ? 8 : 18, bas = simple ? [[.2, 1.42], [.36, 1.41], [.4, 1.27], [.365, 1.14], [.4, .99], [.365, .85], [.4, .7], [.4, .1]] : null;
    for (const [x, z] of [[-.75, 0], [0, .02], [.75, 0], [-.38, -.66], [.38, -.66]]) {
      if (simple) A.tour([...bas].reverse(), x, 0, z, '#1d1e22', { ...MAT, seg });
      else for (let k = 0; k < 5; k++) A.tour([[.21, .02], [.33, 0], [.385, .04], [.4, .1], [.4, .18], [.385, .24], [.33, .28], [.21, .26]], x + Math.sin(x * 9 + k * 4) * .02, .005 + k * .283, z + Math.cos(z * 7 + k * 3) * .02, k % 2 ? '#1b1c1f' : '#222327', { ...MAT, seg });
    }
    A.boite(1.98, .5, .05, 0, 1.12, .43, '#ffffff', { tint: 1, b: .02, rough: .6 }); A.boite(1.98, .06, .06, 0, .9, .435, NOIR); A.boite(1.98, .06, .06, 0, 1.34, .435, NOIR);
    if (!simple) { for (const x of [-.5, .5]) { A.boite(.07, .02, 1.5, x, 1.43, -.3, ORANGE); A.boite(.07, 1.42, .02, x, .71, .47, ORANGE); A.boite(.13, .1, .04, x, 1.12, .49, CLAIR, METAL); } for (const x of [-.95, 0, .95]) for (const y of [.95, 1.29]) A.cyl(.025, .03, x, y, .47, CLAIR, { axe: 'z', seg: 6, ...METAL }); }
    return A.fin();
  }
  // Panneau publicitaire de 9 m, au-dessus du muret : caisson à trois lés, cadre boulonné, bâche imprimée (pubs.js), objet géant, lettres sur entretoises, projecteurs
  const PUB = { l: 9, h: 1.7, y: 2.05 };
  function publicite([nom, fond, encre, objet, ex = 1], simple = 0) {
    const A = new Atelier(simple), { l, h, y } = PUB, GALVA = { metal: .75, rough: .45 }, bas = y - h / 2, haut = y + h / 2;
    A.boite(l, h, .2, 0, y, -.02, SOMBRE, { b: .02, ...METAL }); // caisson
    for (const s of [1, -1]) { A.boite(l + .3, .13, .34, 0, y + s * (h / 2 + .04), .02, CLAIR, { b: .03, ...METAL }); A.boite(.13, h + .2, .34, s * (l / 2 + .07), y, .02, CLAIR, { b: .03, ...METAL }); for (const t of [1, -1]) { A.boite(.3, .3, .03, s * (l / 2 - .02), y + t * (h / 2 - .02), .2, ACIER, { b: simple ? 0 : .01, ...METAL }); if (!simple) for (const [a, b] of [[0, 0], [-.09, .0], [0, -.09]]) A.cyl(.02, .03, s * (l / 2 + .04 + a), y + t * (h / 2 + .04 + b), .22, SOMBRE, { axe: 'z', seg: 6, ...METAL }); } }
    if (!simple) for (let i = -8; i <= 8; i++) for (const s of [1, -1]) A.cyl(.018, .03, i * .52, y + s * (h / 2 + .04), .195, SOMBRE, { axe: 'z', seg: 6, ...METAL }); // boulons
    for (const x of [-l / 6, l / 6]) A.boite(.05, h, .03, x, y, .1, ACIER, METAL); // joints des trois lés, sous la bâche
    for (const x of [-3.7, -1.25, 1.25, 3.7]) { for (const s of [1, -1]) A.boite(.11, haut + .1, .025, x, (haut + .1) / 2, -.2 + s * .06, ACIER, GALVA); A.boite(.025, haut + .1, .12, x, (haut + .1) / 2, -.2, ACIER, GALVA); A.tige([x, haut - .3, -.25], [x, .1, -1.35], .035, ACIER, GALVA); A.tige([x, bas, -.25], [x, .75, -.85], .025, ACIER, GALVA); A.boite(.4, .05, 1.6, x, .03, -.75, SOMBRE, METAL); A.boite(.62, .34, .5, x, .2, -1.3, '#a9aba6', { b: simple ? 0 : .05, ...MAT }); if (!simple) A.tuyau([[x - .12, .36, -1.3], [x - .1, .46, -1.3], [x + .1, .46, -1.3], [x + .12, .36, -1.3]], .015, SOMBRE, { pas: 6, seg: 4 }); }
    for (const v of [bas + .25, haut - .25]) A.boite(l - .2, .08, .06, 0, v, -.15, ACIER, GALVA);
    // projecteurs sur bras, câble qui les relie
    for (const x of [-3, 0, 3]) { A.tuyau([[x, haut + .05, -.05], [x, haut + .42, .1], [x, haut + .5, .6], [x, haut + .42, .95]], .025, SOMBRE, { pas: 10, seg: 6 }); A.dans(x, haut + .38, 1, [0, 0, .75], () => { A.boite(.5, .14, .24, 0, 0, 0, SOMBRE, { b: .04, ...METAL }); A.boite(.44, .02, .18, 0, -.075, 0, '#fff3d0', { em: 1.5 }); if (!simple) for (let i = 0; i < 6; i++) A.boite(.015, .07, .2, -.18 + i * .072, .1, 0, NOIR); }); if (x < 3 && !simple) A.tuyau([[x, haut + .1, -.12], [x + 1.5, haut + .03, -.16], [x + 3, haut + .1, -.12]], .012, NOIR, { pas: 8, seg: 4 }); }
    // objet géant, qui déborde du cadre, tenu par deux bras
    A.dans(-l / 2 + 1.55, y + .16, .16, 0, () => { for (const s of [1, -1]) A.boite(.1, .1, .3, s * .3, 0, .05, ACIER, METAL); Pubs.O[objet](A); }, ex);
    // lettres sur entretoises : âme sombre puis face laquée biseautée
    const long = l - 3.35, H = Math.min(.92, long / largeur(nom, 1)), x = -l / 2 + 3 + long / 2, b = y + .12 - H / 2 - (nom.includes('É') ? .07 : 0); if (!simple) texte(A, nom, H, x + .035, b - .035, .16, .06, fond === '#ffffff' ? '#5a0f06' : '#0a0d11', { rough: .6 }); texte(A, nom, H, x, b, .22, .09, encre, { rough: .22, biseau: !simple });
    return A.fin();
  }
  // Poste de commissaire : plateforme, toit, drapeaux rangés, panneau lumineux, extincteurs ; face +z
  function commissaire() {
    const A = new Atelier(), h = 1.5; for (const x of [-1.2, 1.2]) for (const z of [-.8, .8]) { A.tige([x, 0, z], [x, 3.9, z], .05, ORANGE, { ...LAQUE, seg: 8 }); A.boite(.3, .05, .3, x, .02, z, SOMBRE); } for (const s of [1, -1]) { A.tige([-1.2, .1, s * .8], [1.2, h, s * .8], .025, ACIER, METAL); A.tige([s * 1.2, .1, -.8], [s * 1.2, h, .8], .025, ACIER, METAL); }
    A.boite(2.7, .1, 1.9, 0, h, 0, ACIER, { ...METAL, b: .02 }); for (let k = 0; k < 9; k++) A.boite(2.6, .02, .05, 0, h + .06, -.8 + k * .2, SOMBRE); A.boite(2.5, .75, .06, 0, h + .5, .84, ORANGE, { b: .02, ...LAQUE }); texte(A, 'POSTE', .4, 0, h + .3, .87, .04, BLANC); garde(A, 1.6, 1.2, h, 0, Math.PI / 2); A.tige([-1.2, h + 1, -.8], [1.2, h + 1, -.8], .025, CLAIR, METAL);
    A.dans(0, 3.98, 0, [0, 0, .1], () => { A.boite(3.1, .09, 2.4, 0, 0, 0, BLANC, { b: .03 }); for (let k = 0; k < 12; k++) A.boite(.05, .05, 2.36, -1.45 + k * .264, .06, 0, CLAIR); A.boite(3.14, .16, .06, 0, -.02, 1.2, ORANGE); });
    escalier(A, h, .8, -2.9, 0, -.3); // drapeaux enroulés sur leur râtelier
    [JAUNE, '#1fa84f', ROUGE, BLEU, BLANC].forEach((c, k) => { const x = -.1 + k * .24; A.tige([x, h + .1, -.72], [x - .1, h + 1.5, -.66], .014, '#c9a06a'); A.dans(x - .07, h + 1.15, -.67, [0, .07], () => A.tour([[.015, -.38], [.06, -.3], [.075, 0], [.05, .3], [.015, .36]], 0, 0, 0, c, { seg: 8 })); });
    A.boite(1.1, 1.1, .16, 2.1, 2.5, .5, NOIR, { b: .04 }); A.tige([2.1, 0, .45], [2.1, 2, .45], .05, SOMBRE, METAL); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) A.boite(.11, .11, .03, 1.7 + i * .16, 2.1 + j * .16, .59, (i + j) % 2 ? '#25ff6e' : '#0f7a35', { em: (i + j) % 2 ? 1.7 : .7 });
    extincteur(A, 1.7, 0, -.4); extincteur(A, 1.95, 0, -.4); extincteur(A, .9, h + .06, .5); A.boite(.7, .5, .4, -.7, h + .3, -.5, '#3b6b3f', { b: .04 }); A.boite(.5, .75, .5, 2.7, .38, -.5, '#d8d0b8', { b: .05 }); A.boite(.12, .3, .1, -1.1, h + 1.2, .78, NOIR, { b: .02 }); return A.fin();
  }
  // Tour de télévision en échafaudage
  function tourTele() {
    const A = new Atelier(), h = 4.2; for (const x of [-1, 1]) for (const z of [-1, 1]) A.tige([x, 0, z], [x, h + 1.1, z], .035, CLAIR, { ...METAL, seg: 7 }); for (let k = 0; k < 3; k++) { const y = .25 + k * 1.95; for (const s of [1, -1]) { if (y < h) { A.tige([-1, y, s], [1, y, s], .028, CLAIR, METAL); A.tige([s, y, -1], [s, y, 1], .028, CLAIR, METAL); } if (k < 2) { A.tige([-1, y, s], [1, y + 1.95, s], .02, ACIER, METAL); A.tige([s, y, 1], [s, y + 1.95, -1], .02, ACIER, METAL); } } }
    A.boite(2.3, .08, 2.3, 0, h, 0, '#a98255', { b: .015 }); for (const s of [1, -1]) garde(A, 2, s, h, 0, Math.PI / 2); garde(A, 2, 0, h, -1); garde(A, 2, 0, h, 1); A.boite(2.1, .8, .03, 0, h + .5, 1.05, BLEU, { b: .01 }); texte(A, 'DIRECT', .42, 0, h + .3, 1.06, .03, BLANC); for (const s of [1, -1]) A.tige([-.25 + s * .22, 0, -1.08], [-.25 + s * .22, h + 1, -1.08], .02, ACIER, METAL); for (let y = .3; y < h; y += .35) A.tige([-.47, y, -1.08], [-.03, y, -1.08], .014, ACIER, { ...METAL, seg: 5 });
    A.dans(.25, h + 1.05, .55, -Math.PI / 2, () => camera(A), 1.35); for (let k = 0; k < 3; k++) { const a = k * 2.09; A.tige([.25, h + 1.05, .55], [.25 + Math.cos(a) * .45, h + .05, .55 + Math.sin(a) * .4], .022, NOIR); } A.boite(2.5, .1, 2.5, 0, .05, 0, '#8e979d', MAT); return A.fin();
  }

  // Drapeaux : tissu souple, plis animés dans le nuanceur, normales recalculées
  let tissu = null;
  function matiereTissu() {
    if (tissu) return tissu; tissu = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .75, metalness: 0, envMapIntensity: .5 });
    tissu.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time; s.vertexShader = 'attribute float pan;uniform float uT;\n' + s.vertexShader
        .replace('#include <color_vertex>', 'vColor=color;\n#ifdef USE_INSTANCING_COLOR\nvColor*=mix(vec3(1.),instanceColor,pan);\n#endif')
        .replace('#include <beginnormal_vertex>', `float ph=0.;
#ifdef USE_INSTANCING
ph=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;
#endif
float fu=position.x,fa=fu*fu/(fu+.7),fp=fu*2.7-uT*6.2+ph+position.y*.5,fq=fu*4.9-uT*9.1+ph*1.7-position.y*.9;
float fz=(sin(fp)*.17+sin(fq)*.06)*fa,fd=(cos(fp)*2.7*.17+cos(fq)*4.9*.06)*fa+(sin(fp)*.17+sin(fq)*.06)*.8,fy=(cos(fp)*.5*.17-cos(fq)*.9*.06)*fa;
vec3 objectNormal=normalize(vec3(-fd,-fy,1.));`)
        .replace('#include <begin_vertex>', 'vec3 transformed=vec3(position.x*.97,position.y-fa*(.07+.03*sin(uT*1.3+ph)),fz);');
    };
    tissu.customProgramCacheKey = () => 'tissu-stade'; return tissu;
  }
  // toile de 2,6 x 1,6 m attachée en x = 0 ; motif 0 : bandes, 1 : damier, 2 : chevron
  function drapeau(motif) {
    const g = new THREE.PlaneGeometry(2.6, 1.6, 24, 8).translate(1.3, 0, 0).toNonIndexed(), P = g.attributes.position, c = [], pan = [];
    for (let i = 0; i < P.count; i += 3) {
      const x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3; let teinte = 0, v = 1;
      if (motif === 0) teinte = Math.abs(y) > .2 ? 1 : 0; if (motif === 1) v = (Math.floor(x / .433) + Math.floor((y + .8) / .4)) % 2 ? .02 : 1; if (motif === 2) teinte = x > .3 + (.8 - Math.abs(y)) * 1.1 ? 1 : 0;
      for (let k = 0; k < 3; k++) { c.push(v, v, v); pan.push(teinte); }
    }
    g.translate(0, 7.1, 0); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('pan', new THREE.Float32BufferAttribute(pan, 1)); return g;
  }
  function hampe() { const A = new Atelier(); A.cyl(.26, .22, 0, .08, 0, '#aab2b7', { seg: 10, r2: .2 }); A.cyl(.065, 8, 0, 4.1, 0, '#e3e9ec', { r2: .038, seg: 10, ...METAL }); A.bille(.09, 0, 8.14, 0, '#f0c02c', { metal: .8, rough: .25 }); for (const y of [6.38, 7.82]) A.put(new THREE.TorusGeometry(.055, .012, 4, 10).rotateX(Math.PI / 2).translate(0, y, 0), SOMBRE, METAL); A.tige([.07, .6, 0], [.05, 7.9, 0], .007, BLANC, { seg: 4 }); return A.fin(); }

  Decor.stade = { Atelier, podium, camion, texte }; // modèles repris par les grands moments (stade-ciel.js)

  Decor.part('stade', 'paddock', 20, function* (ctx) {
    const { T, HW, r, S, grp, at, clear, detail, add, curve, std, lin, TX, cameras, tick, occupy, libre } = ctx, matiere = Decor.matter(), verre = Decor.matter({ transparent: true, opacity: .36, depthWrite: false, envMapIntensity: 1.8 });
    // la matière partagée exige une couleur sur chaque instance (sinon three r128 échoue)
    const uni = new THREE.Color(1, 1, 1), many = (g, m, L, o) => !L.length ? new THREE.Object3D() : ctx.many(g, m, L.map(q => ({ ...q, c: q.c || uni })), o);
    const tour = Math.PI, dist = (x, y) => { let d = 1e9; for (let i = 0; i < T.N; i++) d = Math.min(d, (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2); return Math.sqrt(d); };
    const gens = (x, y, z, h, kind, c) => S.people.push({ x, y, z, h, kind, c: c && lin(c) });
    const maillage = (A, o = {}) => add(A.fin ? A.fin() : A, matiere, { cast: 1, ...o });
    // pose un maillage construit dans un repère local (cap h, origine en x, y)
    const poser = (m, p, h) => { m.position.set(p.x, 0, -p.y); m.rotation.y = h; return m; };

    const SOL = -.11; // hauteur de l'herbe, un peu sous la piste
    // Le bord de piste au mètre i, côté s, est-il laissé libre par les grands moments (tunnel, portiques...) ?
    const bord = (i, s) => !S.bord || !S.bord[s > 0 ? 0 : 1][((Math.round(i) % T.N) + T.N) % T.N];
    const bornes = []; // panneaux de distance : les publicités les évitent
    ligneDepart(); if (Decor.souffle()) yield; paddock(); if (Decor.souffle()) yield; mats(); if (Decor.souffle()) yield; pneus(); if (Decor.souffle()) yield; distances(); publicites(); if (Decor.souffle()) yield; drapeaux(); postes();

    function ligneDepart() {
      const a = at(0), A = new Atelier(), n = Math.round(HW * 2 / .5), dalle = (l, w, x, y, z, c) => A.put(new THREE.PlaneGeometry(l, w).rotateX(-Math.PI / 2).translate(x, y, z), c, { rough: .8 });
      for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) dalle(.5, HW * 2 / n, -.75 + j * .5, .04, -HW + (i + .5) * HW * 2 / n, (i + j) % 2 ? '#15171a' : '#f4f6f7'); poser(add(portique(HW), matiere, { cast: 1 }), a, a.h);
      for (let k = 0; k < 8; k++) { const p = at(-5 - k * 7, k % 2 ? 2.4 : -2.4), c = Math.cos(p.h - a.h), s = Math.sin(p.h - a.h), dx = p.x - a.x, dy = p.y - a.y, X = dx * Math.cos(a.h) + dy * Math.sin(a.h), Z = dx * Math.sin(a.h) - dy * Math.cos(a.h); A.dans(X, 0, Z, p.h - a.h, () => { dalle(.16, 2.6, 2.6, .036, 0, '#f4f6f7'); for (const u of [1, -1]) dalle(1.6, .14, 1.87, .036, u * 1.23, '#f4f6f7'); }); }
      poser(add(A.fin(), Decor.matter({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), {}), a, a.h); for (const s of [1, -1]) { const p = at(0, s * (HW + 2)); occupy(p.x, p.y, 1.6); }
    }

    function paddock() {
      // cherche le tronçon droit le plus proche du départ, assez large et libre
      let s0 = 0, n = 0, D = 0; const essai = (s, k) => {
        const a = at(s), L = k * PAS / 2 + 7, c = Math.cos(a.h), q = Math.sin(a.h); let bord = 1e9;
        for (let x = -L; x <= L; x += 4) { let lo = 0; for (let i = -4; i <= 4; i++) { const p = at(s + x + i), dx = p.x - a.x, dy = p.y - a.y; if (Math.abs(dx * c + dy * q - x) < 1) lo = Math.max(lo, dy * c - dx * q); } bord = Math.min(bord, -lo); }
        const d = HW + 12.1 - bord; if (d > HW + 16) return 0; for (let x = -L; x <= L; x += 7) for (const e of [d, d + 6, d + 12]) { const X = a.x + x * c - e * q, Y = a.y + x * q + e * c; if (!clear(X, Y, Math.min(e, HW + 9) - 1) || !libre(X, Y, 1)) return 0; } return d;
      };
      boucle: for (const k of [8, 7, 6, 5, 4]) for (let e = 0; e <= 34; e += 4) for (const s of [48 + e, 48 - e]) { const d = essai(s, k); if (d) { s0 = s; n = k; D = d; break boucle; } } if (!n) return;
      const P = at(s0, D), h = P.h, co = Math.cos(h), si = Math.sin(h), W = (x, z, y = 0, dh = 0) => ({ x: P.x + x * co + z * si, y: P.y + x * si - z * co, z: y, h: h + dh }), { A, G, L, tx } = batiment(n), H = L / 2, moteur = r;
      for (let x = -H - 6; x <= H + 6; x += 7) for (const z of [7, -1, -8, -15]) { const p = W(x, z); occupy(p.x, p.y, 5); }
      const garages = Array.from({ length: n }, (_, i) => i), xg = i => -H + (i + .5) * PAS, proches = [], pres = m => { m.userData.gere = 1; proches.push(m); return m; };
      // sol : bitume, bandes et places peintes
      const sols = [[L + 16, 22, 0, -.2]], dalle = (l, w, x, z) => { for (const u of [-.5, 0, .5]) for (const v of [-.5, 0, .5]) { const p = W(x + u * l, z + v * w); if (dist(p.x, p.y) < HW + 3) return; } sols.push([l, w, x, z]); };
      const B = new Atelier(), ligne = (l, w, x, z, c) => B.boite(l, .02, w, x, .034, z, c, MAT); ligne(L + 14, .16, 0, 9.1, BLANC); ligne(L + 14, .16, 0, 3.4, BLANC); ligne(L + 14, .1, 0, 3.7, BLEU); for (let k = 0; k < (L + 12) / 4; k++) ligne(1.8, .12, -H - 5 + k * 4, 6.3, BLANC);
      for (const i of garages) { const x = xg(i), c = EQUIPES[i % 8]; for (const s of [1, -1]) { ligne(.12, 2.6, x + s * 2.7, 1.9, c); ligne(.7, .3, x + s * 1.05, 2.8, BLANC); ligne(.7, .3, x + s * 1.05, 1, BLANC); } ligne(5.4, .12, x, .6, c); ligne(.5, 1.2, x, 2, JAUNE); }
      for (const s of [1, -1]) for (let k = 0; k < 7; k++) ligne(.7, .32, s * (H + 5.4), 3.9 + k * .75, k % 2 ? JAUNE : SOMBRE); const xs = H + 4.6; for (let k = 0; k < 2; k++) for (const g of [B]) g.dans(k ? xs - 2.6 : -xs + 2.6, .03, 6.3, [Math.PI / 2, 0], () => g.dans(0, 0, 0, [0, 0, -Math.PI / 2], () => texte(g, '60', 2, 0, -1, 0, .015, BLANC, MAT)));
      // muret bas entre voie et piste, avec main courante
      for (let x = -H - 4; x < H + 5; x += 2.5) B.boite(2.46, .8, .28, x, .4, 9.9, Math.round(x / 2.5) % 2 ? BLANC : '#dfe4e7', { b: .05 }); B.boite(L + 11, .06, .34, .2, .83, 9.9, ROUGE, LAQUE);
      // podium, ambulance et grue : seulement là où la piste laisse la place (rayon de sécurité)
      const loin = (x, z, ray) => { const p = W(x, z), ok = dist(p.x, p.y) > HW + ray; if (ok) occupy(p.x, p.y, 7); return ok; };
      const aPodium = loin(H + 14.5, -2, 6.5); if (aPodium) B.dans(H + 14.5, 0, -2, 0, () => podium(B));
      if (loin(-H - 10.5, 1.5, 4)) B.dans(-H - 10.5, .03, 1.5, .25, () => ambulance(B)); if (loin(-H - 19, -9, 7)) B.dans(-H - 19, 0, -9, .2, () => grue(B));
      poser(maillage(A, {}), P, h); poser(maillage(B), P, h); const gl = poser(add(G.fin(), verre, { noRecv: 1 }), P, h); gl.renderOrder = 2;
      // intérieurs, voitures et matériel
      pres(many(garage(), matiere, garages.map(i => ({ ...W(xg(i), 0, .03), c: lin(EQUIPES[i % 8]) })), { recv: 1 }));
      pres(many(monoplace(new Atelier(), { leve: .3, demonte: 1 }).fin(), matiere, garages.filter(i => i % 5 !== 3).map(i => ({ ...W(xg(i), -4.6, .07, -tour / 2), c: lin(EQUIPES[i % 8]) })), { recv: 1, cast: 0 }));
      const sortie = garages.filter(i => i % 3 === 1); pres(many(monoplace(new Atelier()).fin(), matiere, sortie.map(i => ({ ...W(xg(i), 2, .04), c: lin(EQUIPES[i % 8]) })), { recv: 1, cast: 0 }));
      const murets = garages.filter(i => i % 2 === 0).map(i => ({ ...W(xg(i) + 1.5, 8.35, .03), c: lin(EQUIPES[i % 8]) })); pres(many(poste(), matiere, murets, { recv: 1 }));
      const piles = []; for (const i of garages) for (let k = 0; k < 3; k++) if (k < 2 || i % 2) piles.push({ ...W(xg(i) - 3.1 + (k === 1 ? 6.2 : k * .46), k === 2 ? 1.55 : .75, .03, k), c: lin(['#ff4a30', JAUNE, '#f4f6f7'][(i + k) % 3]) }); pres(many(pilePneus(), matiere, piles, { recv: 1 }));
      const tables = []; for (let x = -H + 2.4; x < H - 2; x += 3.9) tables.push({ ...W(x, -.7 + (tables.length % 2) * .5, 4.65, x), c: lin([ROUGE, BLEU, JAUNE][tables.length % 3]) }); pres(many(table(), matiere, tables, { cast: 0, recv: 1 }));
      // camions derrière et aux bouts, réceptifs
      const libreA = (x, z, ray) => { const p = W(x, z); return dist(p.x, p.y) > HW + ray + 2 && dist(p.x, p.y) > ray + HW ; }, camions = [], recept = []; const pal = [ROUGE, BLEU, NUIT, '#1f9d6b', '#7b3fc4', ORANGE];
      for (let k = 0; k < 6; k++) { const x = -H + 4 + k * 4.6; if (x < H - 14 && libreA(x, -22, 9)) camions.push({ ...W(x, -22, 0, -tour / 2), c: lin(pal[k]) }); } for (let k = 0; k < 2; k++) if (libreA(H + 27 + k * 1.5, -7 - k * 4.4, 9)) camions.push({ ...W(H + 27 + k * 1.5, -7 - k * 4.4, 0, tour), c: lin(pal[k + 1]) });
      for (let k = 0; k < 3; k++) { const x = H - 7 + k * 14; if (libreA(x, -17.5, 7)) recept.push({ ...W(x, -17.5), c: lin([ROUGE, NUIT, BLEU][k]) }); } for (const q of [...camions, ...recept]) occupy(q.x, q.y, 8); pres(many(camion(), matiere, camions, { cast: 0, recv: 1 })); pres(many(motorhome(), matiere, recept, { cast: 1, recv: 1 }));
      dalle(L - 4, 21, 2, -21.4); dalle(20, 15, H + 17.8, -3.6); dalle(17, 12.5, H + 27, -9.5); for (const k of [0, 1, 2]) dalle(15, 9.6, H - 7 + k * 14, -18.6); dalle(16, 9, -H - 15.8, 0); dalle(16, 9, -H - 19, -9);
      { const p = [], q = [], u = [], id = []; for (const [l, w, x, z] of sols) { const g = new THREE.BoxGeometry(l, .2, w).translate(x, -.075, z), b = p.length / 3, P = g.attributes.position; for (let i = 0; i < P.count; i++) { p.push(P.getX(i), P.getY(i) - sols.findIndex(o => o[2] === x && o[0] === l) * .006, P.getZ(i)); u.push(P.getX(i) / 14, P.getZ(i) / 14); } q.push(...g.attributes.normal.array); for (const i of g.index.array) id.push(b + i); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(id); poser(add(g, std({ map: TX.road, normalMap: TX.nRoad, color: 0xbfc4c8, roughness: .85, envMapIntensity: .3 })), P, h); }
      const plots = [], bar = []; for (const s of [1, -1]) for (let k = 0; k < 8; k++) plots.push(W(s * (H + 6.6), 3.6 + k * .75, .03)); for (const i of garages) for (const s of [1, -1]) plots.push(W(xg(i) + s * 2.7, 3.05, .03)); for (let k = 0; k < 4; k++) bar.push({ ...W(H + 9.5 + k * 2.4, 3.4), c: lin([ROUGE, BLANC][k % 2]) }, { ...W(-H - 7 - k * 2.4, 4.4), c: lin([BLEU, BLANC][k % 2]) });
      const okRoute = q => dist(q.x, q.y) > HW + 1.2; many(plot(), matiere, plots.filter(okRoute), { recv: 1 }); many(barriere(), matiere, bar.filter(okRoute), {});
      // personnages : mécanos, équipes au muret, terrasse, podium, direction de course
      const pers = (x, z, y, dh, kind, c) => { const p = W(x, z, y, dh); gens(p.x, p.y, p.z, p.h, kind, c); }, haut = tour / 2; let quota = 46; const p2 = (...a) => { if (quota-- > 0) pers(...a); };
      for (const i of sortie) { const c = EQUIPES[i % 8]; for (const [u, v, a] of [[1.35, 3.35, haut * -1 + 3.14], [-1.35, 3.35, 1.57], [1.35, .62, -1.57 + 3.14], [2.9, 2, 3.14]]) p2(xg(i) + u, v, .04, v > 2.2 ? haut : v < 1 ? -haut : tour, 'mecano', c); }
      for (const i of garages) if (i % 5 !== 3) { p2(xg(i) - 2, -4 - i % 3, .06, 0, 'mecano', EQUIPES[i % 8]); if (i % 2) p2(xg(i) + 1.9, -2.4, .06, 2.6, 'mecano', EQUIPES[i % 8]); } murets.forEach((q, k) => { p2(xg(k * 2) + .4, 7.15, .03, -haut, 'mecano', EQUIPES[k * 2 % 8]); });
      for (let k = 0; k < 9; k++) p2(-H + 4.3 + k * 5.6 % (L - 6), 1.05 - k % 3 * .5, 4.65, -haut + (moteur() - .5), k % 4 === 2 ? 'serveur' : 'debout'); if (aPodium) [[0, 1.9], [-2.4, 1.55], [2.4, 1.3]].forEach(([x, y], k) => p2(H + 14.5 + x, -1.7, y, -haut, 'debout', [ROUGE, BLEU, JAUNE][k])); for (let k = 0; k < 3; k++) p2(tx - 1.2 + k * 1.2, -4.4, 16.53, -haut, 'commissaire'); p2(-H - 8.4, 3.4, 0, -haut, 'commissaire');
      // au loin, on n'affiche plus que les volumes principaux
      const cx = P.x, cy = P.y; let vu = -1; tick(t => { if (t < vu && t > vu - 1) return; vu = t + .3; const v = cameras().some(c => Math.hypot(c.x - cx, -c.z - cy) < 190); for (const m of proches) m.visible = v; });
    }

    function mats() {
      const L = []; for (let i = 24, k = 0; i < T.N - 12; i += 74, k++) for (const s of k % 2 ? [1, -1] : [-1, 1]) { const a = at(i, s * (HW + 5.6)); if (bord(i, s) && clear(a.x, a.y, HW + 4.8) && libre(a.x, a.y, 1.5)) { occupy(a.x, a.y, 1.6); L.push({ x: a.x, y: a.y, z: SOL, h: a.h + (s > 0 ? 0 : tour) }); break; } }
      Decor.lod(ctx, L, [[mat(), matiere, {}]], [[mat(1), matiere, {}]], 110, 6);
    }

    function pneus() {
      const L = []; for (const s of [1, -1]) for (let i = 0, k = 0, long = 9, pas = 1; i < T.N; i++) { const c = curve(i); pas = 1 + Math.abs(T.K[i]) * (HW + 1.7); long = Math.min(long + pas, 2.02 + pas); if (Math.abs(c) < .026 || (c > 0 ? -1 : 1) !== s || long < 2.02) continue; long -= 2.02;
        const b = at(i, s * (HW + 1.45)), e = at(i - 1, s * (HW + 1.45)), t = Math.min(1, long / pas), a = { x: b.x + (e.x - b.x) * t, y: b.y + (e.y - b.y) * t, h: b.h }; if (bord(i, s) && clear(a.x, a.y, HW + 1.2)) L.push({ x: a.x, y: a.y, z: SOL, h: a.h + (s > 0 ? 0 : tour), c: lin(k++ % 2 ? BLANC : [ROUGE, BLEU, JAUNE, VERT, '#7b3fc4', ORANGE][Math.floor(i / 90) % 6]) }); }
      Decor.lod(ctx, L, [[murPneus(), matiere, {}]], [[murPneus(1), matiere, {}]], 55, 26);
    }

    function publicites() {
      const NOMS = [['GHOSTLINE', NUIT, JAUNE, 'fantome', .92], ['NEURO PNEUS', JAUNE, NUIT, 'pneu', .84], ['APEX', ROUGE, BLANC, 'cone', .95], ['60 CERVEAUX', BLEU, BLANC, 'cerveau'], ['GÉNÉRATION +1', '#ffffff', ROUGE, 'plus1', .92], ['CAPTEUR 9', VERT, BLANC, 'radar', .92]], P = NOMS.map(() => []);
      for (let i = 14, k = 0; i < T.N - 8; i += 10, k++) { if (k % 7 > 4) continue; for (const s of [1, -1]) { const m = at(i, s * (HW + 2.5)); if (!bord(i - 4, s) || !bord(i, s) || !bord(i + 4, s) || Math.abs(curve(m.i)) > .018 || !clear(m.x, m.y, HW + 2.1) || [-1, 1].some(e => !clear(m.x + Math.cos(m.h) * e * PUB.l * .53, m.y + Math.sin(m.h) * e * PUB.l * .53, HW + 1.2))) continue; if (s > 0 && !libre(m.x, m.y, .5) || bornes.some(b => Math.hypot(b.x - m.x, b.y - m.y) < 6)) continue; P[(k + (s > 0 ? 3 : 0)) % 6].push({ x: m.x, y: m.y, z: SOL, h: m.h + (s > 0 ? 0 : tour) }); } }
      NOMS.forEach((q, k) => { if (P[k].length) Decor.lod(ctx, P[k], [[publicite(q), matiere]], [[publicite(q, 1), matiere]], 48, 5); });
      if (World.log) World.pubs = P.flatMap((L, k) => L.slice(0, 1).map(q => ({ ...q, k })));
      const o = Pubs.baches(ctx, P.flatMap((L, k) => L.map(q => ({ ...q, k }))), PUB.l, PUB.h, PUB.y, .14); if (o) ctx.grp.add(o);
    }

    function drapeaux() {
      const L = []; for (let i = 8; i < T.N; i += 23) for (const s of [1, -1]) { const a = at(i, s * (HW + 4.4)); if ((i + s) % 3 && bord(i, s) && clear(a.x, a.y, HW + 4) && libre(a.x, a.y, .8)) { occupy(a.x, a.y, .5); L.push({ x: a.x, y: a.y, z: SOL, h: .5 + r() * .5, c: lin([ROUGE, JAUNE, BLEU, '#1f9d6b', ORANGE][L.length % 5]) }); } }
      for (const k of [0, 1, 2]) many(drapeau(k), matiereTissu(), L.filter((q, i) => i % 3 === k)); many(hampe(), matiere, L.map(q => ({ ...q, c: uni })));
    }

    function postes() {
      const L = [], C = []; let marche = 12; for (let i = 60; i < T.N - 20; i += 8) { const c = curve(i), avant = curve((i + T.N - 24) % T.N); if (Math.abs(c) < .012 || Math.abs(avant) > .012) continue; const s = c > 0 ? -1 : 1, a = at(i, s * (HW + 5.2)); if (!bord(i, s) || !clear(a.x, a.y, HW + 4.4) || !libre(a.x, a.y, 3)) continue; occupy(a.x, a.y, 3.4); const h = a.h + (s > 0 ? 0 : tour); L.push({ x: a.x, y: a.y, z: SOL, h }); if (marche-- > 0) gens(a.x - Math.sin(h) * -.35, a.y - Math.cos(h) * .35, 1.57 + SOL, h - tour / 2, 'commissaire', ORANGE); i += 24; const b = at(i + 6, s * (HW + 6.5)); if (C.length < 6 && clear(b.x, b.y, HW + 5.4) && libre(b.x, b.y, 2)) { occupy(b.x, b.y, 2.2); C.push({ x: b.x, y: b.y, z: SOL, h: b.h + (s > 0 ? 0 : tour) }); } }
      many(commissaire(), matiere, L, { recv: 1 }); many(tourTele(), matiere, C, { recv: 1 });
    }

    // Panneaux 150, 100 et 50 avant chaque freinage
    function distances() {
      const A = new Atelier(); let der = -200; for (let i = 100; i < T.N; i++) { const c = T.K[i]; if (Math.abs(c) < .02 || i - der < 130) { if (Math.abs(c) >= .02) der = Math.max(der, i - 60); continue; } let droit = 1; for (let k = 20; k < 70; k += 5) if (Math.abs(T.K[(i - k + T.N) % T.N]) > .012) droit = 0; der = i; if (!droit) continue; const s = c > 0 ? -1 : 1;
        [150, 100, 50].forEach((d, k) => { const a = at(i - d * .6, s * (HW + 1.5)); if (!bord(i - d * .6, s) || !clear(a.x, a.y, HW + 1.2)) return; bornes.push(a); A.dans(a.x, SOL, -a.y, a.h - Math.PI / 2, () => { for (const x of [-.55, .55]) { A.tige([x, 0, 0], [x, 2.5, 0], .04, SOMBRE, METAL); A.boite(.24, .06, .4, x, .02, 0, SOMBRE); } A.boite(1.7, 1.25, .1, 0, 2.05, .03, BLANC, { b: .03 }); A.boite(1.76, .07, .14, 0, 2.68, .03, ROUGE); A.boite(1.76, .07, .14, 0, 1.42, .03, ROUGE); texte(A, String(d), .62, 0, 1.88, .08, .05, NOIR); for (let j = 0; j < 3 - k; j++) A.dans((j - (2 - k) / 2) * .42, 1.64, .085, [0, .9], () => A.boite(.4, .1, .04, 0, 0, 0, ROUGE)); }); }); }
      if (A.p.length) add(A.fin(), matiere, { cast: 1 });
    }
  });
})();
