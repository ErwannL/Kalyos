/* Modèle détaillé de la voiture « touge » : petit coupé japonais trois portes des années 80, phares escamotables.
   Cars.hd.touge = () => ({ body, wheel, hub, steer, at, r, l, eye, pipes }). Voir build() dans world.js.
   Repère : avant = +x, haut = +y, droite = +z (volant à droite). Unités : mètres.
   La tôle est découpée panneau par panneau dans des surfaces continues : chaque joint est un vrai creux. */
Cars.hd.touge = (() => {
  const { poly, curve, box } = Cars;
  const PI = Math.PI, cos = Math.cos, sin = Math.sin, abs = Math.abs;
  const souffle = () => typeof Decor !== 'undefined' && Decor.souffle(); // chargement souple : la page reprend la main entre deux pièces
  const doux = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const suite = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  const deux = f => [f(1), f(-1)].flat();
  const v3 = p => new THREE.Vector3(...p);

  /* ---------- outils de surface ---------- */
  // Géométrie avec des normales déjà calculées (gardées par peindre())
  function brut(P, N) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.userData.lisse = true;
    return g;
  }
  // Symétrique gauche/droite
  function miroir(g) {
    if (g.index) g = g.toNonIndexed();
    const lit = n => g.attributes[n] && g.attributes[n].array, P = lit('position'), N = lit('normal'), p = [], n = [];
    for (let t = 0; t < P.length; t += 9) for (const k of [0, 6, 3]) {
      p.push(P[t + k], P[t + k + 1], -P[t + k + 2]);
      if (N) n.push(N[t + k], N[t + k + 1], -N[t + k + 2]);
    }
    const m = brut(p, n); m.userData.lisse = !!g.userData.lisse; return m;
  }
  const paire = g => [g, miroir(g)];
  // Normales lisses, sauf sur les arêtes vives (comme Cars.merge, en plus rapide)
  function lisser(g, crease) {
    if (g.index) g = g.toNonIndexed();
    const P = g.attributes.position.array, n = P.length / 9, F = new Float32Array(n * 3), U = new Float32Array(n * 3), N = new Float32Array(P.length), coins = new Map();
    const cle = i => ((Math.round(P[i] * 500) + 2048) * 4096 + Math.round(P[i + 1] * 500) + 2048) * 4096 + Math.round(P[i + 2] * 500) + 2048;
    for (let t = 0; t < n; t++) {
      const i = t * 9, a = P[i + 3] - P[i], b = P[i + 4] - P[i + 1], c = P[i + 5] - P[i + 2], d = P[i + 6] - P[i], e = P[i + 7] - P[i + 1], f = P[i + 8] - P[i + 2], m = [b * f - c * e, c * d - a * f, a * e - b * d], l = Math.hypot(...m) || 1;
      for (let k = 0; k < 3; k++) { F[t * 3 + k] = m[k]; U[t * 3 + k] = m[k] / l; const q = cle(i + k * 3), v = coins.get(q); v ? v.push(t) : coins.set(q, [t]); }
    }
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const i = t * 9 + k * 3, u = t * 3; let x = 0, y = 0, z = 0;
      for (const o of coins.get(cle(i))) { const w = o * 3; if (U[w] * U[u] + U[w + 1] * U[u + 1] + U[w + 2] * U[u + 2] > crease) { x += F[w]; y += F[w + 1]; z += F[w + 2]; } }
      const l = Math.hypot(x, y, z) || 1; N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l;
    }
    return brut(P, N);
  }
  // Assemble des géométries en gardant les normales fournies, sinon normales lisses
  function souder(list, crease) { return Decor.fini(souderG(list, crease)); }
  function* souderG(list, crease = .6) {
    const L = []; for (const g of list.flat(4)) { if (souffle()) yield; L.push(g.userData.lisse ? (g.index ? g.toNonIndexed() : g) : lisser(g, crease)); } const n = L.reduce((t, g) => t + g.attributes.position.array.length, 0), P = new Float32Array(n), N = new Float32Array(n);
    let i = 0; if (souffle()) yield; for (const g of L) { P.set(g.attributes.position.array, i); N.set(g.attributes.normal.array, i); i += g.attributes.position.array.length; }
    return brut(P, N);
  }
  // Decor.tint calcule les attributs de chaque pièce sur un triangle témoin ; ils sont ensuite étendus à toute la pièce
  function peindre(list) { return Decor.fini(peindreG(list)); }
  function* peindreG(list) {
    const temoin = new THREE.BufferGeometry(); temoin.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const L = []; for (const [g, , o] of list) L.push(yield* souderG([g], (o && o.crease) || .6)); const G = yield* souderG(L), A = Decor.tint(list.map(([, c, o]) => [temoin, c, o])).attributes, n = G.attributes.position.count;
    for (const nom in A) if (nom !== 'position' && nom !== 'normal') {
      const k = A[nom].itemSize, src = A[nom].array, out = new Float32Array(n * k); let i = 0;
      L.forEach((g, q) => { for (let v = g.attributes.position.count; v--;) for (let c = 0; c < k; c++) out[i++] = src[q * 3 * k + c]; });
      G.setAttribute(nom, new THREE.BufferAttribute(out, k));
    }
    // cadrans : position dans le disque (-1 à 1) et code, d'après les coordonnées de texture de la pièce (voir garage.js)
    let v0 = 0; list.forEach(([g, , o], q) => { const nv = L[q].attributes.position.count; if (o && o.code) { const u = (g.index ? g.toNonIndexed() : g).attributes.uv, l = G.attributes.lim; for (let i = 0; i < nv; i++) l.setXYZW(v0 + i, u.getX(i) * 2 - 1, u.getY(i) * 2 - 1, o.val || 0, o.code); } v0 += nv; });
    return G;
  }
  // Volume tendu entre des sections [x, hauteur, écart z, demi-largeur, demi-hauteur, carré], faces vers l'extérieur
  function loft(S, pas = 16, seg = 20) {
    const f = [1, 2, 3, 4, 5].map(k => curve(S.map(q => [q[0], q[k]]).sort((a, b) => a[0] - b[0]))), xs = S.map(q => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), P = [];
    const R = suite(x0, x1, pas).map(x => { const [y, z, w, h, e] = f.map(g => g(x)); return suite(0, 2 * PI, seg).slice(0, seg).map(a => [x, y + h * Math.sign(sin(a)) * abs(sin(a)) ** (2 / e), z + w * Math.sign(cos(a)) * abs(cos(a)) ** (2 / e)]); });
    for (let i = 0; i < pas; i++) for (let k = 0; k < seg; k++) { const n = (k + 1) % seg, a = R[i][k], b = R[i + 1][k], c = R[i + 1][n], d = R[i][n]; P.push(...a, ...b, ...c, ...a, ...c, ...d); }
    for (const [q, fin] of [[R[0], 0], [R[pas], 1]]) { const m = [0, 1, 2].map(k => q.reduce((t, v) => t + v[k], 0) / seg); for (let k = 0; k < seg; k++) { const a = q[k], b = q[(k + 1) % seg]; P.push(...m, ...(fin ? b : a), ...(fin ? a : b)); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g;
  }
  // Volumes économes : un seul chanfrein, peu de facettes sur les petites pièces
  const ext = (s, w, bev = .05) => new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -w / 2 + bev);
  const round = (l, h, w, x, y, z, b = .02) => Math.min(l, h, w) < .0125 ? box(l, h, w, x, y, z) : ext(poly([[-l / 2 + b, -h / 2 + b], [l / 2 - b, -h / 2 + b], [l / 2 - b, h / 2 - b], [-l / 2 + b, h / 2 - b]]), w, b).translate(x, y, z);
  const ball = (a, b, c, x, y, z) => { const k = Math.max(a, b, c); return new THREE.SphereGeometry(1, k > .06 ? 18 : k > .03 ? 12 : k > .012 ? 8 : 6, k > .06 ? 12 : k > .03 ? 8 : k > .012 ? 6 : 4).scale(a, b, c).translate(x, y, z); };
  const rod = (a, b, r = .018, plat = 1) => { const A = v3(a), B = v3(b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), r > .02 ? 12 : r > .006 ? 8 : 5).scale(plat, 1, 1); return g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); };

  // Contour resserré en points proches
  function serrer(C, pas) {
    const o = [];
    C.forEach((a, i) => { const b = C[(i + 1) % C.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / pas)); for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
    return o.filter((p, i) => { const q = o[(i + 1) % o.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; });
  }
  // Retire les points alignés trop rapprochés
  const alleger = (C, max) => { let k = 0; return C.filter((p, i) => { if (!i) return true; const a = C[i - 1], b = C[(i + 1) % C.length], u = Math.atan2(p[1] - a[1], p[0] - a[0]), w = Math.atan2(b[1] - p[1], b[0] - p[0]), d = Math.abs(Math.sin(w - u)) + (Math.cos(w - u) < 0 ? 1 : 0); k += Math.hypot(p[0] - a[0], p[1] - a[1]); if (d < .02 && k + Math.hypot(b[0] - p[0], b[1] - p[1]) < max) return false; k = 0; return true; }); };
  const aire = C => C.reduce((s, a, i) => { const b = C[(i + 1) % C.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  // Direction « hors de la matière » en chaque point du contour (matière à gauche)
  function dehors(C) {
    return C.map((p, i) => {
      const a = C[(i + C.length - 1) % C.length], b = C[(i + 1) % C.length], u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lw = Math.hypot(...w);
      const n1 = [u[1] / lu, -u[0] / lu], n2 = [w[1] / lw, -w[0] / lw], m = [n1[0] + n2[0], n1[1] + n2[1]], k = Math.max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [m[0] / k, m[1] / k];
    });
  }
  function couper(C, axe, v, s) { // garde la partie s*(coord - v) >= 0
    const o = [];
    for (let i = 0; i < C.length; i++) {
      const a = C[i], b = C[(i + 1) % C.length], da = s * (a[axe] - v), db = s * (b[axe] - v);
      if (da >= 0) o.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; q[axe] = v; o.push(q); }
    }
    return o;
  }
  const dedans = (C, x, y) => { let r = false; for (let i = 0, j = C.length - 1; i < C.length; j = i++) if ((C[i][1] > y) !== (C[j][1] > y) && x < (C[j][0] - C[i][0]) * (y - C[i][1]) / (C[j][1] - C[i][1]) + C[i][0]) r = !r; return r; };

  /* Découpe un panneau dans la surface F(u, v) -> [x, y, z].
     o : trous, pas (ou gu / gv), joint (retrait des bords), bord (profondeur du pli), ref (point intérieur), dos (doublure à cette distance)
     -> { peau, bord, dos } */
  function* panneau(F, contour, o = {}) {
    const { trous = [], pas = .045, joint = Cars.net ? .0006 : .0022, bord = .012, ref = [0, .45, 0], dos = 0 } = o;
    const boucles = [contour, ...trous].map((C, i) => { C = alleger(serrer(C, o.fin || .02), o.fin ? o.fin * 4 : .13); if (aire(C) > 0 === i > 0) C.reverse(); const d = dehors(C), k = i ? -joint * .5 : joint; return C.map((p, j) => [p[0] - d[j][0] * k, p[1] - d[j][1] * k]); });
    if (souffle()) yield; let C = boucles[0];
    for (const t of boucles.slice(1)) { // relie chaque trou au bord par une fente sans largeur
      if (souffle()) yield; let m = 1e9, a = 0, b = 0; C.forEach((p, i) => t.forEach((q, j) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < m) { m = d; a = i; b = j; } }));
      C = [...C.slice(0, a + 1), ...t.slice(b), ...t.slice(0, b + 1), ...C.slice(a)];
    }
    const xs = C.map(p => p[0]), ys = C.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (souffle()) yield; const grille = (g, a, b) => g ? [a - .001, ...g.filter(v => v > a + .001 && v < b - .001), b + .001] : suite(a - .001, b + .001, Math.max(1, Math.ceil((b - a) / pas)));
    const gu = grille(o.gu, x0, x1), gv = grille(o.gv, y0, y1), vif = new Set();
    C.forEach((a, i) => { const b = C[(i + 1) % C.length], ux = Math.min(a[0], b[0]), uX = Math.max(a[0], b[0]), vy = Math.min(a[1], b[1]), vY = Math.max(a[1], b[1]); for (let k = 0; k < gu.length - 1; k++) if (gu[k + 1] >= ux && gu[k] <= uX) for (let l = 0; l < gv.length - 1; l++) if (gv[l + 1] >= vy && gv[l] <= vY) vif.add(k * 1000 + l); });
    if (souffle()) yield; const e = 4e-4, memo = new Map();
    let sens = 0;
    const point = (u, v) => {
      const key = u.toFixed(6) + '_' + v.toFixed(6); if (memo.has(key)) return memo.get(key);
      const p = F(u, v), a = F(u + e, v), a2 = F(u - e, v), b = F(u, v + e), b2 = F(u, v - e), U = [a[0] - a2[0], a[1] - a2[1], a[2] - a2[2]], W = [b[0] - b2[0], b[1] - b2[1], b[2] - b2[2]];
      let n = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]]; const l = Math.hypot(...n) || 1;
      if (!sens) sens = n[0] * (p[0] - ref[0]) + n[1] * (p[1] - ref[1]) + n[2] * (p[2] - ref[2]) > 0 ? 1 : -1;
      n = n.map(q => q * sens / l); if (o.haut && v > .02 && n[1] < -.3) n = n.map(q => -q); // surface repliée dans un coin serré
      const r = { p, n }; memo.set(key, r); return r;
    };
    if (souffle()) yield; const P = [], N = [], D = [], DN = [];
    const tri = (a, b, c) => {
      const q = [a, b, c].map(k => point(...k)), [A, B, E] = q.map(k => k.p), g = [(B[1] - A[1]) * (E[2] - A[2]) - (B[2] - A[2]) * (E[1] - A[1]), (B[2] - A[2]) * (E[0] - A[0]) - (B[0] - A[0]) * (E[2] - A[2]), (B[0] - A[0]) * (E[1] - A[1]) - (B[1] - A[1]) * (E[0] - A[0])];
      if (Math.hypot(...g) < 1e-9) return; const n = q[0].n; if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) q.reverse();
      for (const k of q) { P.push(...k.p); N.push(...k.n); }
      if (dos) for (const k of [q[0], q[2], q[1]]) { D.push(...k.p.map((v, i) => v - k.n[i] * dos)); DN.push(...k.n.map(v => -v)); }
    };
    if (souffle()) yield; for (let k = 0; k < gu.length - 1; k++) for (let l = 0; l < gv.length - 1; l++) {
      if (souffle()) yield; const a = [gu[k], gv[l]], b = [gu[k + 1], gv[l]], c = [gu[k + 1], gv[l + 1]], d = [gu[k], gv[l + 1]];
      if (!vif.has(k * 1000 + l)) { if (dedans(C, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) { tri(a, b, c); tri(a, c, d); } continue; }
      let q = couper(couper(couper(couper(C, 0, a[0], 1), 0, c[0], -1), 1, a[1], 1), 1, c[1], -1);
      if (souffle()) yield; q = q.filter((p, i) => { const n = q[(i + 1) % q.length]; return abs(p[0] - n[0]) + abs(p[1] - n[1]) > 1e-7; });
      if (q.length < 3 || abs(aire(q)) < 1e-9) continue;
      const w = q.map(p => new THREE.Vector2(...p)); for (const f of THREE.ShapeUtils.triangulateShape(w, [])) tri(...f.map(i => q[i]));
    }
    // pli des bords : descend dans le joint puis repart sous le panneau voisin
    if (souffle()) yield; const L = [];
    if (bord) for (const B of boucles) {
      const d = dehors(B), plus = sens < 0, S = B.map((p, i) => { const { p: q, n } = point(...p), h = F(p[0] + d[i][0] * .004, p[1] + d[i][1] * .004), t = h.map((v, k) => v - q[k]), lt = Math.hypot(...t); if (lt > .007) t.forEach((v, k) => { t[k] = v * .007 / lt; }); return [q, q.map((v, k) => v - n[k] * bord), q.map((v, k) => v - n[k] * bord + t[k] * 1.6)]; });
      S.forEach((a, i) => { const b = S[(i + 1) % S.length]; for (let k = 0; k < 2; k++) if (plus) L.push([a[k], b[k], b[k + 1]], [a[k], b[k + 1], a[k + 1]]); else L.push([a[k], b[k + 1], b[k]], [a[k], a[k + 1], b[k + 1]]); });
    }
    if (souffle()) yield; const lb = L.flat(2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lb, 3)); g.computeVertexNormals(); g.userData.lisse = true;
    return { peau: brut(P, N), bord: g, dos: dos ? brut(D, DN) : null };
  }

  // Tire un profil [[écart, hauteur], ...] le long de points ; haut = direction « hauteur » (fixe ou par point)
  function bande(pts, profil, haut = [0, 1, 0], o = {}) {
    const n = pts.length, K = profil.length, P = [], R = pts.map((p, i) => {
      const a = v3(pts[Math.max(0, i - 1)]), b = v3(pts[Math.min(n - 1, i + 1)]); if (o.boucle) { a.set(...pts[(i + n - 1) % n]); b.set(...pts[(i + 1) % n]); }
      const t = b.sub(a).normalize(), h = v3(typeof haut === 'function' ? haut(i) : haut), s = t.clone().cross(h).normalize(), u = s.clone().cross(t).normalize();
      return profil.map(([x, y]) => v3(p).addScaledVector(s, x).addScaledVector(u, y).toArray());
    });
    const m = o.boucle ? n : n - 1, c = o.ouvert ? K - 1 : K;
    for (let i = 0; i < m; i++) for (let k = 0; k < c; k++) { const a = R[i][k], b = R[(i + 1) % n][k], d = R[(i + 1) % n][(k + 1) % K], e = R[i][(k + 1) % K]; P.push(...a, ...b, ...d, ...a, ...d, ...e); }
    if (!o.boucle && !o.ouvert) { const f = THREE.ShapeUtils.triangulateShape(profil.map(q => new THREE.Vector2(...q)), []); for (const t of f) { P.push(...R[0][t[0]], ...R[0][t[1]], ...R[0][t[2]], ...R[n - 1][t[2]], ...R[n - 1][t[1]], ...R[n - 1][t[0]]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    // profil décrit dans l'autre sens : on retourne les faces
    if ((aire(profil) < 0) !== !!o.inv) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } }
    return g;
  }
  const carre = (l, h, x = 0, y = 0, b = Math.min(l, h) * .25) => Math.min(l, h) < .0125 ? [[x - l / 2, y - h / 2], [x + l / 2, y - h / 2], [x + l / 2, y + h / 2], [x - l / 2, y + h / 2]] : [[x - l / 2 + b, y - h / 2], [x + l / 2 - b, y - h / 2], [x + l / 2, y - h / 2 + b], [x + l / 2, y + h / 2 - b], [x + l / 2 - b, y + h / 2], [x - l / 2 + b, y + h / 2], [x - l / 2, y + h / 2 - b], [x - l / 2, y - h / 2 + b]];
  const rondP = (r, n = 8) => suite(0, 2 * PI, n).slice(0, n).map(a => [cos(a) * r, sin(a) * r]);
  const tuyau = (pts, r, n = 6, haut = [.03, 1, .05]) => bande(pts, rondP(r, n), haut);
  const courbe3 = (pts, n) => new THREE.CatmullRomCurve3(pts.map(v3), false, 'centripetal').getPoints(n).map(p => p.toArray());
  // Pièces dessinées à plat (face vers +z) puis tournées vers l'avant ou vers l'arrière de la voiture
  const versAvant = (g, x, y, z) => g.rotateY(PI / 2).translate(x, y, z), versArriere = (g, x, y, z) => g.rotateY(-PI / 2).translate(x, y, z);
  const disque = (r, e, n = r > .05 ? 32 : r > .02 ? 20 : r > .008 ? 12 : 7) => new THREE.CylinderGeometry(r, r, e, n).rotateX(PI / 2), tore = (r, t, a = 6, b = 28) => new THREE.TorusGeometry(r, t, a, b);
  const plat = (l, h, e, b = .004) => round(l, h, e, 0, 0, 0, b);

  /* ---------- formes de la caisse ---------- */
  const XE = 2.06, W2 = .815, WX = 1.2, RR = .305, RA = .35;
  const ceinture = curve([[-2.06, .86], [-1.9, .885], [-1, .89], [.3, .88], [.85, .868], [1.5, .79], [1.93, .708], [2.06, .672]]);
  // demi-largeur de la caisse à la position x et à la hauteur y
  function flanc(x, y) {
    const h = ceinture(x), u = y - h, a = x > 0 ? .075 : .06;
    let z = W2 * (1 - a * doux(.55, XE, abs(x)) - .012 * doux(1.6, XE, abs(x)));
    z -= .011 * doux(-.178, -.158, u) + .05 * Math.max(0, u + .158) ** 1.3; // arête de ceinture
    z -= .16 * Math.max(0, .36 - y) ** 1.25 + .012 * ((y - .52) / .3) ** 2;
    const d = Math.hypot(abs(x) - WX, y - RR) - RA; if (y > .2) z += .02 * (1 - doux(.0, .075, d)); // ailes galbées
    return z;
  }
  const bordH = x => flanc(x, ceinture(x));
  const nervure = (x, z) => { const a = abs(z), t = doux(.95, 1.1, x) * (1 - doux(1.78, 1.95, x)), w = .33 - .1 * doux(.9, 1.95, x); return t * (.016 * (1 - doux(w - .035, w, a)) - .007 * (1 - doux(w - .15, w - .125, a)) + .008 * (1 - doux(0, .022, abs(a - .56 + .02 * x)))); };
  const dessus = (x, z) => ceinture(x) + .026 * (1 - (z / bordH(x)) ** 2) + (x > 0 ? nervure(x, z) : 0);
  // Section : u < 0 descend sur le flanc, u > 0 rentre sur le dessus, arrondi entre les deux
  const section = (haut, cote, top, R) => (x, u) => {
    const h = haut(x), w = cote(x, h); if (u <= -R) return [x, h + u, cote(x, h + u)]; if (u >= R) return [x, top(x, w - u), w - u];
    const t = (u + R) / (2 * R), a = [h - R, cote(x, h - R)], c = [top(x, w - R), w - R], k = (i, b) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b + t * t * c[i]; return [x, k(0, h), k(1, w)];
  };
  const caisse = section(ceinture, flanc, dessus, .02), bas = (x, y) => [x, y, flanc(x, y)];
  // Pavillon
  const rail = curve([[-2.02, .845], [-1.93, .888], [-1.45, 1.1], [-1.12, 1.226], [-.9, 1.266], [-.4, 1.283], [0, 1.275], [.19, 1.247], [.3, 1.193], [.5, 1.067], [.8, .868], [.92, .79]]);
  const vitreZ = (x, y) => .745 - .032 * doux(.1, .9, x) - .07 * doux(-.9, -1.95, x) - .012 * doux(-.4, .2, -abs(x)) - .4 * (y - .885) - .05 * (y - .885) ** 2;
  const bombe = x => .044 - .03 * doux(.3, .82, x) - .022 * doux(-1.1, -1.9, x);
  const toit = (x, z) => rail(x) + bombe(x) * (1 - Math.min(1, (z / vitreZ(x, rail(x))) ** 2));
  const pavillon = section(rail, vitreZ, toit, .022), toitF = (x, z) => [x, toit(x, z), z], capotF = (x, z) => [x, dessus(x, z), z];
  const zr = x => vitreZ(x, rail(x));

  // Tracé en plan du nez (s = 1) ou de la poupe (s = -1) : du centre vers le flanc, avec coin arrondi
  function trace(s) {
    const face = z => XE - .055 * (z / .75) ** 2 - .02 * (z / .75) ** 6, R = .1, zc = bordH(s * (XE - .1)), a = [face(zc - R), zc - R], q = XE - .075 - R, c = [q, bordH(s * q)], b = [face(zc), zc - .003], H = [];
    for (let i = 0; i <= 16; i++) { const z = a[1] * i / 16; H.push([face(z), z]); }
    for (let i = 1; i <= 10; i++) { const t = i / 10; H.push([(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1]]); }
    for (let x = q - .03; x > 1.45; x -= .03) H.push([x, bordH(s * x)]);
    const L = [0]; for (let i = 1; i < H.length; i++) L.push(L[i - 1] + Math.hypot(H[i][0] - H[i - 1][0], H[i][1] - H[i - 1][1]));
    const lire = d => { const g = Math.sign(d) || 1, e = abs(d); let i = 1; while (i < L.length - 1 && L[i] < e) i++; const t = (e - L[i - 1]) / (L[i] - L[i - 1]), A = H[i - 1], B = H[i]; return [s * (A[0] + (B[0] - A[0]) * t), g * (A[1] + (B[1] - A[1]) * t)]; };
    const at = d => { const p = lire(d), a = lire(d - .012), b = lire(d + .012), t = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...t); return { x: p[0], z: p[1], nx: s * t[1] / l, nz: -s * t[0] / l }; };
    const aX = x => { for (let i = 1; i < H.length; i++) if (H[i][0] <= x && i > 14) return L[i - 1] + (L[i] - L[i - 1]) * (H[i - 1][0] - x) / (H[i - 1][0] - H[i][0]); return L[L.length - 1]; };
    const aZ = z => { for (let i = 1; i < H.length; i++) if (H[i][1] >= z) return L[i - 1] + (L[i] - L[i - 1]) * (z - H[i - 1][1]) / (H[i][1] - H[i - 1][1]); return L[26]; };
    // points à distance `e` de la peau, hauteur y, entre les abscisses a et b
    const ligne = (a, b, y, e = 0, n = Math.ceil(abs(b - a) / .025)) => { let na = null, da = 0; return suite(a, b, n).filter((d, i) => { const q = at(d), t = Math.atan2(q.nz, q.nx); if (i && i < n && Math.abs(Math.sin(t - na)) < .07 && Math.abs(d - da) < .12) return false; na = t; da = d; return true; }).map(d => { const q = at(d); return [q.x + q.nx * e, y, q.z + q.nz * e]; }); };
    // surface d'écart variable e(y)
    const mur = e => (d, y) => { const q = at(d), k = e(y, d); return [q.x + q.nx * k, y, q.z + q.nz * k]; };
    // rebord : face verticale (v < 0) puis dessus (v > 0)
    const nez = (d, v) => { const q = at(d), R = .016, pt = k => [q.x - q.nx * k, q.z - q.nz * k], y0 = dessus(q.x, q.z); if (v <= -R) { const k = flanc(q.x, y0 + v) - flanc(q.x, y0 - R); return [q.x + q.nx * k, y0 + v, q.z + q.nz * k]; } const top = k => { const p = pt(k); return [p[0], dessus(p[0], p[1]), p[1]]; }; if (v >= R) return top(v); const t = (v + R) / (2 * R), A = [q.x, y0 - R, q.z], C = top(R), B = [q.x, y0, q.z]; return A.map((_, i) => (1 - t) ** 2 * A[i] + 2 * t * (1 - t) * B[i] + t * t * C[i]); };
    return { at, aX, aZ, ligne, mur, nez };
  }

  /* ---------- assemblage ---------- */
  const NOIR = '#101114', PLAST = '#1b1d20', GOMME = '#0b0c0d', INOX = '#c9ced4', GRIS = '#34373c';
  function* carrosserie(S) {
    const { paint, noir, prop, vitre, avant } = S, AV = trace(1), AR = trace(-1);
    const uy = (x, y) => [x, y - ceinture(x)], uz = (x, z) => [x, bordH(x) - z], lis = (a, b, n, f) => suite(a, b, n).map(f);
    const joints = [], double = [];
    const pose = (p, ou, sym = true) => { ou.push(sym ? paire(p.peau) : p.peau); joints.push(sym ? paire(p.bord) : p.bord); if (p.dos) double.push(sym ? paire(p.dos) : p.dos); };
    if (souffle()) yield; const arche = (c, y0, y1, n, f) => { const a0 = Math.asin((y0 - RR) / RA), a1 = PI - Math.asin((y1 - RR) / RA); return suite(a0, a1, n).map(a => f(c + RA * cos(a), RR + RA * sin(a))); };
    const gu = [...suite(-2, -1.62, 7), ...suite(-1.58, -.82, 18), ...suite(-.7, .7, 9), ...suite(.82, 1.58, 18), ...suite(1.62, 2, 7)];
    if (souffle()) yield; const gv = [-.4, -.32, -.24, -.19, -.178, -.168, -.158, -.14, -.08, -.02, -.007, .007, .02, .1];
    const C = { gu, gv, dos: 0, ref: [0, .5, 0] }, zc = .702;

    // ailes avant, portes, ailes arrière (partie haute, couleur du joueur)
    pose((yield* panneau(caisse, [...lis(1.9, .745, 40, x => uz(x, x > .95 ? zc : .7)), uy(.755, .5), ...arche(WX, .5, .5, 40, uy).reverse(), uy(1.9, .5)], C)), paint);
    if (souffle()) yield; pose((yield* panneau(caisse, [...lis(.745, -.42, 24, x => uz(x, .712)), uy(-.425, .5), ...lis(-.3, .755, 24, x => uy(x, .5))], { ...C, dos: 0 })), paint);
    pose((yield* panneau(caisse, [...lis(-.42, -1.885, 40, x => uz(x, .715 - .07 * doux(-.9, -1.9, x))), uy(-1.885, .5), ...arche(-WX, .5, .5, 40, uy).reverse(), uy(-.425, .5)], { ...C, dos: 0 })), paint);
    // partie basse noire
    if (souffle()) yield; const B = { gu, gv: suite(.15, .5, 12), ref: [0, .4, 0] }, arcBas = (c, y, s) => { const a = Math.asin((y - RR) / RA), b = Math.asin((.5 - RR) / RA); return suite(b, a, 12).map(t => [c + s * RA * cos(t), RR + RA * sin(t)]); };
    pose((yield* panneau(bas, [[.755, .5], ...arcBas(WX, .27, -1), [.745, .27]], B)), noir);
    if (souffle()) yield; pose((yield* panneau(bas, [[1.61, .5], ...arcBas(WX, .24, 1), [1.61, .24]], B)), noir);
    pose((yield* panneau(bas, [[.755, .5], [.745, .27], [-.33, .27], [-.42, .42], [-.425, .5]], B)), noir);
    pose((yield* panneau(bas, [[-.425, .5], [-.42, .42], [-.33, .27], ...arcBas(-WX, .27, 1).reverse()], B)), noir);
    pose((yield* panneau(bas, [[-1.61, .5], ...arcBas(-WX, .24, -1), [-1.61, .24]], B)), noir);
    if (souffle()) yield; pose((yield* panneau(bas, [[.848, .268], [.86, .17], [-.86, .17], [-.848, .268]], B)), noir);
    prop.push([paire(bande(suite(-.86, .86, 30).map(x => [x, .168, flanc(x, .17) - .012]), carre(.03, .022))), PLAST, { rough: .6 }]);

    // capot nervuré, avec les échancrures des phares
    const PH = { x0: 1.5, x1: 1.8, z0: .352, z1: .69 };
    if (souffle()) yield; const guC = [...suite(.93, 1.94, 20)], zs = [0, .05, .09, .105, .13, .155, .175, .19, .205, .22, .24, .26, .28, .295, .31, .325, .335, .36, .42, .48, .51, .52, .53, .54, .55, .56, .6, .65, .7], gvC = [...zs.slice(1).map(v => -v).reverse(), ...zs];
    const demiCapot = [[.945, 0], [.94, .3], [.925, .7], [PH.x0 - .012, .698], [PH.x0 - .012, PH.z0 - .012], [1.945, PH.z0 - .012], [1.952, .15]];
    if (souffle()) yield; pose((yield* panneau(capotF, [...demiCapot, [1.954, 0], ...demiCapot.slice(1).reverse().map(([x, z]) => [x, -z])], { gu: guC, gv: gvC, bord: .02, fin: .01 })), paint, false);
    pose((yield* panneau(capotF, [[PH.x1 + .008, PH.z0 - .01], [PH.x1 + .008, .698], [1.895, .698], [1.93, .66], [1.945, .55], [1.95, PH.z0 - .01]], { pas: .035 })), paint);
    if (souffle()) yield; const bord = (T, s, y) => { const q = T.at(s); return y - dessus(q.x, q.z); };
    // rebord du nez : épouse le coin et rejoint l'aile
    { const e = AV.aX(1.9), dv = s => { const q = AV.at(s); let k = .02; while (k < .2) { const x = q.x - q.nx * k, z = abs(q.z - q.nz * k); if (z < .698 ? x < 1.954 - .009 * doux(.15, .35, z) - .05 * doux(.55, .7, z) : x < 1.9) break; k += .002; } return k; };
      if (souffle()) yield; const h = suite(-e, e, 90).map(s => [s, Math.max(.017, Math.min(.11, dv(s)))]); for (let k = 1; k < 91; k++) { h[k][1] = Math.min(h[k][1], h[k - 1][1] + .02); h[90 - k][1] = Math.min(h[90 - k][1], h[91 - k][1] + .02); }
      pose((yield* panneau(AV.nez, [...h, ...suite(e, -e, 60).map(s => [s, bord(AV, s, .63)])], { gu: suite(-1, 1, 56), gv: [-.04, -.016, -.008, 0, .008, .016, .05, .08], fin: .012, haut: true })), paint, false); }

    // montants et encadrements de vitres : une pièce par côté, deux ouvertures
    if (souffle()) yield; const hR = (x, y) => [x, y - rail(x)], VP = serrer([[.575, .912], [.165, 1.212], [-.355, 1.232], [-.355, .912]], .03), VQ = serrer([[-.462, .912], [-.462, 1.231], [-.85, 1.214], [-1.31, 1.03], [-1.36, .935], [-1.33, .912]], .03);
    const gP = { gu: [...suite(-1.95, -.9, 18), ...suite(-.8, .1, 8), ...suite(.15, .82, 15)], gv: [...suite(-.4, -.04, 5), -.022, -.007, .007, .022, .06], dos: .024, bord: .025, ref: [0, .9, 0] };
    if (souffle()) yield; pose((yield* panneau(pavillon, [...lis(.79, -1.92, 90, x => [x, x > .27 ? .034 : x > -1 ? .05 : .042]), hR(-1.955, .872), hR(-1.9, .872), ...lis(-1.7, .79, 30, x => hR(x, .872)), hR(.8, .866)], { ...gP, trous: [VP.map(p => hR(...p)), VQ.map(p => hR(...p))] })), paint);
    // toit
    const guT = suite(-1, .3, 26), rT = x => zr(x) - .052;
    if (souffle()) yield; pose((yield* panneau(toitF, [...lis(.262, -.985, 30, x => [x, rT(x)]), ...lis(-.985, .262, 30, x => [x, -rT(x)])], { gu: guT, pas: .06, dos: .024, bord: .025 })), paint, false);
    // pare-brise : cadre puis verre
    const cadre = (x0, x1, m, n = 20) => [...lis(x0, x1, n, x => [x, zr(x) - m]), ...lis(x1, x0, n, x => [x, -zr(x) + m])];
    if (souffle()) yield; pose((yield* panneau(toitF, cadre(.268, .3, .05, 3), { pas: .05, dos: .024, bord: .025 })), paint, false);
    const verre = (F, c, o = {}) => Decor.fini(panneau(F, c, { pas: .08, joint: 0, bord: 0, ref: [0, .9, 0], ...o })).peau;
    S.pareBrise.push(verre(toitF, cadre(.302, .835, .036)));
    vitre.push(paire(verre((x, u) => { const p = pavillon(x, u); p[2] -= .006; return p; }, VP.map(p => hR(...p)))), paire(verre((x, u) => { const p = pavillon(x, u); p[2] -= .006; return p; }, VQ.map(p => hR(...p)))));
    // joints de vitres en caoutchouc
    if (souffle()) yield; const tour = (F, c, prof, d = .045, dy = [0, 0, 0]) => { const p = serrer(c, d).map(q => F(...q).map((v, i) => v + dy[i])), n = serrer(c, d).map(q => { const a = F(...q), b = F(q[0] + .001, q[1]), k = F(q[0], q[1] + .001), N = v3(b).sub(v3(a)).cross(v3(k).sub(v3(a))).normalize(); if (N.y < 0 || (abs(N.y) < .55 && N.z * a[2] < 0)) N.negate(); return N.toArray(); }); return bande(p, prof, i => n[i], { boucle: true }); };
    if (souffle()) yield; for (const c of [VP, VQ]) prop.push([paire(tour(pavillon, c.map(p => hR(...p)), Cars.net ? carre(.032, .018, 0, .001) : carre(.02, .012, 0, -.001))), GOMME, { rough: .5 }]);
    prop.push([tour(toitF, cadre(.302, .835, .036), Cars.net ? carre(.036, .016, 0, .002) : carre(.024, .01, 0, .001)), GOMME, { rough: .5 }]);
    // montant central noir et séparation de porte
    prop.push([paire(bande(suite(.9, 1.245, 8).map(y => { const p = pavillon(-.408, y - rail(-.408)); p[2] += .002; return p; }), carre(.07, .006), [0, 0, 1])), NOIR, { rough: .3 }]);
    if (souffle()) yield; prop.push([paire(bande(suite(.9, 1.24, 8).map(y => { const p = pavillon(-.408, y - rail(-.408)); p[2] += .0035; return p; }), carre(.006, .006), [0, 0, 1])), '#000000', { rough: 1 }]);
    // gouttières le long du toit, baguette chromée de ceinture
    S.cache.push([paire(bande(lis(.76, -1.0, 40, x => { const p = pavillon(x, -.012); p[2] += .004; return p; }), [[-.006, -.004], [.006, -.004], [.009, .006], [.005, .006], [.003, 0], [-.006, .003]], [0, .5, 1])), GOMME, { rough: .45 }]);
    if (souffle()) yield; S.cache.push([paire(bande(lis(.7, -.4, 24, x => { const p = caisse(x, bordH(x) - vitreZ(x, .89) - .012); p[1] += .006; return p; }), carre(.022, .014))), GOMME, { rough: .5 }]);
    prop.push([paire(bande(lis(-.43, -1.36, 20, x => { const p = caisse(x, bordH(x) - vitreZ(x, .89) - .008); p[1] += .004; return p; }), carre(.016, .01))), GOMME, { rough: .5 }]);

    // hayon : cadre peint, lunette, fils dégivrants
    if (souffle()) yield; const HV = cadre(-1.055, -1.8, .085);
    pose((yield* panneau(toitF, [...lis(-.992, -1.945, 34, x => [x, zr(x) - .044]), ...lis(-1.945, -.992, 34, x => [x, -zr(x) + .044])], { trous: [HV], gu: suite(-2, -.98, 26), pas: .06, dos: .02, bord: .021, ref: [0, .5, 0] })), paint, false);
    vitre.push(verre(toitF, HV)); prop.push([tour(toitF, HV, carre(.022, .012)), GOMME, { rough: .5 }]);
    if (souffle()) yield; const fils = []; for (let k = 0; k < 11; k++) { const x = -1.12 - k * .061, w = zr(x) - .13; fils.push(bande(suite(-w, w, 10).map(z => [x, toit(x, z) - .005, z]), carre(.0032, .0014, 0, 0, .0004))); }
    for (const s of [1, -1]) fils.push(bande(suite(-1.1, -1.75, 10).map(x => [x, toit(x, .5) - .005, s * (zr(x) - .125)]), carre(.009, .0016, 0, 0, .0004)));
    if (souffle()) yield; prop.push([fils, '#7a4a2c', { rough: .5, metal: .4 }]);
    // plage arrière sous le hayon et petit becquet
    pose((yield* panneau(capotF, [[-1.93, 0], ...lis(0, .655, 12, z => [-1.93, z]).slice(1), [-1.965, .655], [-1.985, .4], [-1.99, 0], [-1.985, -.4], [-1.965, -.655], ...lis(-.655, 0, 12, z => [-1.93, z]).slice(0, -1)], { pas: .05 })), paint, false);
    if (souffle()) yield; { const prof = [[-.075, -.012], [.04, -.012], [.052, .034], [.046, .042], [.02, .036], [-.07, .002]], z = suite(-.7, .7, 40);
      paint.push(bande(z.map(q => [-1.975 + .05 * (q / .7) ** 2 + .02 * (q / .7) ** 8, dessus(-1.95, q) + .012 - .012 * (abs(q) / .7) ** 6, q]), prof)); }
    { const e = AR.aX(1.885), c = AR.aZ(.722), P = [...suite(-e, e, 80).map(s => { const q = AR.at(s); return [s, abs(q.z) > .69 ? Math.max(.016, Math.min(.1, (abs(q.x) - 1.885) / Math.max(.2, abs(q.nx)))) : .075]; }), [e, -.33], [c, -.3], ...suite(c, -c, 40).map(s => [s, bord(AR, s, .805)]), [-c, -.3], [-e, -.33]];
      if (souffle()) yield; pose((yield* panneau(AR.nez, P, { gu: suite(-1, 1, 56), gv: [-.3, -.25, -.2, -.15, -.1, -.04, -.016, -.008, 0, .008, .016, .05], fin: .012, haut: true })), paint, false); }

    // passages de roues et liserés d'arches
    for (const c of [WX, -WX]) {
      if (souffle()) yield; const p = [], n = [], R = RA + .008, A = suite(-.42, PI + .42, 34), zI = .5;
      for (let i = 0; i < 34; i++) { if (souffle()) yield; const V = (a, z) => [c + R * cos(a), RR + R * sin(a), z], zE = a => flanc(c + R * cos(a), Math.max(.2, RR + R * sin(a))) - .006, a = A[i], b = A[i + 1], q = [V(a, zI), V(b, zI), V(b, zE(b)), V(a, zE(a))]; for (const k of [0, 2, 1, 0, 3, 2]) { p.push(...q[k]); const t = k === 1 || k === 2 ? b : a; n.push(-cos(t), -sin(t), 0); } p.push(c, RR, zI, ...V(b, zI), ...V(a, zI)); if (souffle()) yield; n.push(0, 0, 1, 0, 0, 1, 0, 0, 1); }
      for (let t = 0; t < p.length; t += 9) { if (souffle()) yield; const [a, b, d] = [0, 3, 6].map(k => new THREE.Vector3(p[t + k], p[t + k + 1], p[t + k + 2])), m = b.clone().sub(a).cross(d.clone().sub(a)); if (m.x * n[t] + m.y * n[t + 1] + m.z * n[t + 2] < 0) for (const T of [p, n]) for (let k = 0; k < 3; k++) { const w = T[t + 3 + k]; T[t + 3 + k] = T[t + 6 + k]; T[t + 6 + k] = w; } }
      prop.push([paire(brut(p, n)), '#090a0b', { rough: .95 }]);
      if (souffle()) yield; prop.push([paire(bande(suite(-.17, PI + .17, 32).map(a => { const x = c + RA * cos(a), y = RR + RA * sin(a); return [x, y, flanc(x, y) + .001]; }), carre(.012, .014), i => { const a = -.17 + (PI + .34) * i / 32; return [-cos(a), -sin(a), 0]; })), PLAST, { rough: .5 }]);
    }
    // baguettes latérales, une par panneau
    if (souffle()) yield; for (const [a, b] of [[.9, .7565], [.7525, -.4225], [-.4275, -.9]]) { if (souffle()) yield; prop.push([paire(bande(suite(a, b, abs(a - b) > .3 ? 10 : 3).map(x => [x, .505, flanc(x, .505) + .004]), [[-.008, -.02], [.004, -.019], [.012, -.01], [.012, .01], [.004, .019], [-.008, .02]].map(([x, y]) => [-x, y]))), PLAST, { rough: .55 }], [paire(bande(suite(a, b, abs(a - b) > .3 ? 10 : 3).map(x => [x, .505, flanc(x, .505) + .0165]), carre(.003, .005, 0, 0, .0008))), INOX, { rough: .2, metal: 1 }]); }
    // poignées encastrées et serrures, trappe à essence
    if (souffle()) yield; const poi = (dx, dy, dz = 0) => { const x = -.27 + dx, y = .775 + dy; return [x, y, flanc(x, y) + dz]; };
    prop.push([paire(bande(suite(-.075, .075, 6).map(d => poi(d, 0, .001)), carre(.007, .052))), NOIR, { rough: .5 }], [paire(bande(suite(-.066, .04, 6).map(d => poi(d, .008, .009)), carre(.008, .02, 0, 0, .003))), '#26282c', { rough: .3 }],
      [paire(disque(.011, .012, 16).translate(...poi(.115, 0, .003))), INOX, { metal: 1, rough: .2 }], [paire(box(.002, .012, .002, ...poi(.115, 0, .0095))), '#000000']);
    if (souffle()) yield; { const X = -1.5, Y = .755, c = [[X - .07, Y - .06], [X + .07, Y - .06], [X + .07, Y + .055], [X - .07, Y + .055]]; prop.push([bande(serrer(c, .02).map(([x, y]) => [x, y, flanc(x, y) - .0005]), carre(.005, .003, 0, 0, .0005), [0, 0, 1], { boucle: true }), '#050506', { rough: .9 }]); }

    // baie d'essuie-glaces
    if (souffle()) yield; const baie = (yield* panneau((x, z) => [x, dessus(.93, z) - .03 - .05 * (.93 - x), z], [[.955, 0], [.955, .3], [.94, .7], [.72, .7], [.77, .3], [.78, 0], [.77, -.3], [.72, -.7], [.94, -.7], [.955, -.3]], { pas: .06, bord: 0 }));
    prop.push([baie.peau, PLAST, { rough: .7 }]);
    for (let k = -14; k <= 14; k++) if (k % 5) prop.push([box(.05, .006, .012, .9, dessus(.93, k * .042) - .029, k * .042), '#050607', { rough: 1 }]);
    if (souffle()) yield; for (const [z0, z1, x1] of [[.5, .2, .73], [-.05, -.35, .73]]) essuie(prop, [.895, dessus(.93, z0) - .02, z0], z1, x1);

    /* ---- face avant ---- */
    const s0 = AV.aX(1.9), sB = AV.aX(1.556);
    prop.push([(yield* panneau(AV.mur(() => -.055), [[-s0, .5], [s0, .5], [s0, .665], [-s0, .665]], { pas: .06, bord: 0 })).peau, '#060708', { rough: .9 }]);
    if (souffle()) yield; for (const y of [.538, .553, .568, .583, .598, .613]) { if (souffle()) yield; prop.push([bande(AV.ligne(-.36, .36, y, -.014), [[-.012, -.003], [.012, -.0045], [.014, 0], [-.012, .003]].map(([a, b]) => [-a, b])), '#25282c', { rough: .35 }]); }
    for (let k = -5; k <= 5; k++) prop.push([box(.03, .095, .005, AV.at(k * .066).x - .022, .578, k * .066), '#15171a', { rough: .5 }]);
    if (souffle()) yield; prop.push([[bande(AV.ligne(-.365, .365, .623, -.002), carre(.012, .006)), bande(AV.ligne(-.365, .365, .534, -.002), carre(.012, .006))], INOX, { metal: 1, rough: .18 }]);
    // clignotants enveloppants : fond, ampoule, stries, verre
    const cl = (y0, y1, a, b, e) => Decor.fini(panneau(AV.mur(() => e), [[a, y0], [b, y0], [b, y1], [a, y1]], { pas: .04, joint: 0, bord: 0 })).peau;
    if (souffle()) yield; prop.push([paire(cl(.538, .618, .385, s0 - .004, -.02)), '#b85a10', { em: .22, rough: .3 }], [paire(cl(.545, .611, .4, .52, -.016)), '#ff9a30', { em: .9, rough: .3 }]);
    for (let s = .395; s < s0 - .01; s += .016) { if (souffle()) yield; const q = AV.at(s); for (const z of [1, -1]) { if (souffle()) yield; prop.push([rod([q.x - q.nx * .013, .54, z * (q.z - q.nz * .013)], [q.x - q.nx * .013, .616, z * (q.z - q.nz * .013)], .0032), '#e88224', { em: .3, rough: .15 }]); } }
    prop.push([paire(bande([...AV.ligne(.383, s0 - .003, .622, -.004), ...AV.ligne(s0 - .003, .383, .534, -.004)], carre(.02, .008), [0, 1, 0], { boucle: true })), NOIR, { rough: .4 }]);
    if (souffle()) yield; S.lentille.push(paire(cl(.536, .62, .383, s0 - .004, .003)));
    // pare-chocs avant : mousse noire, gorge, baguette
    const pc = (T, e, y0, y1, o = .044) => { const h = y1 - y0, P = [[-.05, y1 - .004], [o - .014, y1], [o - .004, y1 - .006], [o, y1 - .02], [o + .002, y0 + h * .62], [o - .008, y0 + h * .6], [o - .008, y0 + h * .5], [o + .002, y0 + h * .48], [o - .002, y0 + .03], [o - .016, y0 + .006], [o - .035, y0], [-.05, y0 + .004]].map(([a, y]) => [T === AV ? -a : a, y - y0]); return bande(T.ligne(-e, e, y0, 0), P); };
    if (souffle()) yield; prop.push([pc(AV, sB, .325, .53), '#1c1e21', { rough: .62 }], [bande(AV.ligne(-sB + .01, sB - .01, .44, .038), carre(.006, .014, 0, 0, .002)), '#2f3338', { rough: .3 }]);
    for (const s of [.62, -.62]) { const a = AV.ligne(s - .003, s + .003, .35, .042, 1); prop.push([bande(a, carre(.006, .165, 0, .09, .001)), '#050506', { rough: 1 }]); } // joints des embouts
    // jupe basse : prise d'air centrale et logements d'antibrouillards
    if (souffle()) yield; const zF = .55, trouF = suite(0, 2 * PI, 24).slice(0, 24).map(a => [zF + .07 * cos(a), .265 + .044 * sin(a)]), prise = [[-.4, .2], [.4, .2], [.44, .255], [.41, .305], [-.41, .305], [-.44, .255]];
    const jupe = (yield* panneau(AV.mur(y => .012 - .1 * Math.max(0, .34 - y)), [[-sB, .345], [sB, .345], [sB, .19], [AV.aX(1.85), .165], [.55, .155], [-.55, .155], [-AV.aX(1.85), .165], [-sB, .19]], { trous: [prise, trouF, trouF.map(([a, b]) => [-a, b])], gu: suite(-1.2, 1.2, 44), gv: suite(.1, .4, 6), joint: 0, bord: .035 }));
    if (souffle()) yield; noir.push(jupe.peau); joints.push(jupe.bord);
    prop.push([bande(AV.ligne(-.95, .95, .158, .004), carre(.05, .012, 0, 0, .004)), PLAST, { rough: .7 }]); // lame
    // radiateur visible derrière la prise d'air
    prop.push([box(.02, .13, .86, 1.93, .25, 0), '#0a0b0c', { rough: .8 }]); for (let k = -21; k <= 21; k++) prop.push([box(.01, .12, .003, 1.942, .25, k * .02), '#4a4e54', { rough: .5, metal: .6 }]);
    if (souffle()) yield; for (const y of [.225, .252, .279]) prop.push([bande(AV.ligne(-.41, .41, y, -.02), carre(.02, .006)), PLAST, { rough: .5 }]);
    for (const z of [1, -1]) { // antibrouillards
      if (souffle()) yield; const q = AV.at(zF), F = (g, d, k = 0) => g.rotateY(PI / 2 - Math.atan2(q.nz, q.nx) * 1).translate(q.x + q.nx * d, .265, q.z + q.nz * d), m = g => z > 0 ? g : miroir(g), T = s => new THREE.LatheGeometry(s.map(a => new THREE.Vector2(...a)), 26).rotateX(PI / 2);
      prop.push([m(F(T([[.001, -.03], [.02, -.028], [.03, -.018], [.037, 0], [.036, .003]]), -.02)), '#e8ecf0', { metal: 1, rough: .12 }], [m(F(T([[.036, .004], [.042, .004], [.043, -.02], [.03, -.045], [.001, -.05]]), -.02)), NOIR, { rough: .5 }]);
      if (souffle()) yield; avant.push(m(F(ball(.018, .018, .012, 0, 0, 0), -.034))); S.lentille.push(m(F(T([[.037, 0], [.025, .006], [.001, .009]]), -.018)));
      prop.push([m(F(T([[.0, .006], [.013, .0065]]).scale(1, 1, 1), -.0165)), '#ffd98a', { em: .8 }]);
    }
    plaque(prop, 1, XE + .052, .392); crochet(prop, 1.98, .165, .33); crochet(prop, -1.99, .19, -.3);

    /* ---- phares escamotables ---- */
    if (souffle()) yield; yield* phares(S, PH);

    /* ---- face arrière ---- */
    const r0 = AR.aZ(.722), rB = AR.aX(1.556);
    prop.push([(yield* panneau(AR.mur(() => -.035), [[-r0, .56], [r0, .56], [r0, .815], [-r0, .815]], { pas: .06, bord: 0 })).peau, '#08090a', { rough: .5 }]);
    prop.push([[bande(AR.ligne(-r0, r0, .798, -.01), carre(.04, .01)), bande(AR.ligne(-r0, r0, .612, -.008), carre(.05, .02))], NOIR, { rough: .4 }]);
    if (souffle()) yield; yield* feux(S, AR);
    prop.push([pc(AR, rB, .36, .598, .046), '#1c1e21', { rough: .62 }], [bande(AR.ligne(-rB + .01, rB - .01, .491, .04), carre(.006, .014, 0, 0, .002)), '#2f3338', { rough: .3 }]);
    for (const s of [.62, -.62]) prop.push([bande(AR.ligne(s - .003, s + .003, .385, .044, 1), carre(.006, .19, 0, .105, .001)), '#050506', { rough: 1 }]);
    if (souffle()) yield; const jupeR = (yield* panneau(AR.mur(y => .01 - .16 * Math.max(0, .37 - y)), [[-rB, .375], [rB, .375], [rB, .25], [.7, .215], [.52, .21], [.47, .285], [.33, .285], [.28, .21], [-.7, .215], [-rB, .25]], { gu: suite(-1.2, 1.2, 40), gv: suite(.1, .4, 5), joint: 0, bord: .03 }));
    noir.push(jupeR.peau); joints.push(jupeR.bord);
    if (souffle()) yield; plaque(prop, -1, -XE - .006, .705);
    prop.push([deux(z => round(.03, .014, .05, -XE - .012, .787, z * .09, .004)), NOIR, { rough: .4 }], [deux(z => box(.012, .002, .036, -XE - .012, .7792, z * .09)), '#fff1cf', { em: 2.2 }]);
    prop.push([versArriere(disque(.011, .012, 16), -XE - .003, .835, 0), INOX, { metal: 1, rough: .2 }]); // serrure du hayon
    // bavettes derrière les roues
    if (souffle()) yield; for (const c of [WX, -WX]) { if (souffle()) yield; prop.push([deux(z => ext(poly([[-.105, .0], [.105, 0], [.1, -.17], [-.1, -.17]]), .007, .002).rotateY(PI / 2).rotateZ(-.08).translate(c - RA + .015, .275, z * .715)), '#0f1012', { rough: .85 }], [deux(z => box(.012, .018, .19, c - RA + .013, .262, z * .715)), '#5b5f65', { metal: .8, rough: .4 }]); }
    if (souffle()) yield; yield* retroviseurs(S); antenne(prop);
    prop.push([joints, Cars.net ? '#26272a' : '#040405', { rough: 1 }], [double, '#77787a', { rough: .95 }]);
  }

  function essuie(prop, a, z1, x1) {
    const y = z => toit(x1, z) + .012, fin = [x1, y(z1), z1], mid = [(a[0] + fin[0]) / 2 + .005, (a[1] + fin[1]) / 2 + .03, (a[2] + fin[2]) / 2];
    // le balai repose au bas du pare-brise
    const lame = suite(-.24, .24, 12).map(t => { const z = z1 + t * .98, x = x1 + .05 - .03 * t / .24 * Math.sign(a[2] - z1); return [x, toit(x, z) + .007, z]; }), c = lame[6];
    prop.push([[tuyau([a, [a[0] - .02, a[1] + .03, a[2] + (c[2] - a[2]) * .12], [c[0] + .012, c[1] + .016, c[2]]], .0055, 6), disque(.014, .02, 14).rotateX(PI / 2).translate(...a), bande(lame.map(p => [p[0], p[1] + .009, p[2]]), carre(.009, .005)), box(.02, .014, .022, c[0] + .004, c[1] + .012, c[2])], '#17191b', { rough: .45 }], [bande(lame, carre(.0035, .013, 0, 0, .001)), '#050505', { rough: .9 }]);
  }

  // Plaque : tôle emboutie, chiffres en relief, vis et support. s = 1 avant, -1 arrière
  function plaque(prop, s, x, y) {
    const pose = g => s > 0 ? versAvant(g, x, y, 0) : versArriere(g, x, y, 0), trait = pts => bande(pts.map(p => [p[0], p[1], .0065]), carre(.0075, .003, 0, 0, .001), [0, 0, 1]);
    const arc = (cx, cy, rx, ry, a, b, n = 10) => suite(a, b, n).map(t => [cx + rx * cos(t), cy + ry * sin(t)]);
    const D = { 2: [[...arc(0, .018, .013, .013, PI * .95, -PI * .12), [-.013, -.03], [.014, -.03]]], 4: [[[.006, -.031], [.006, .031], [-.016, -.013], [.016, -.013]]], 6: [[[.008, .031], [-.008, .006], ...arc(0, -.015, .0135, .0155, PI * .85, -PI * 1.15, 18)]] };
    const N = []; [['2', -.108], ['4', -.066], ['2', .05], ['6', .098]].forEach(([c, u]) => D[c].forEach(t => N.push(pose(trait(t.map(([a, b]) => [u + a * 1.15, b * 1.15 - .014])))))); N.push(pose(plat(.022, .007, .004, .001).translate(-.01, -.014, .006)));
    for (const [u, w] of [[-.05, .012], [-.03, .02], [.0, .014], [.022, .02], [.045, .012]]) N.push(pose(plat(w, .012, .003, .001).translate(u, .05, .0065)));
    prop.push([pose(plat(.33, .135, .007, .006)), '#e9ece8', { rough: .35 }], [pose(bande(serrer([[-.158, -.0605], [.158, -.0605], [.158, .0605], [-.158, .0605]], .2).map(p => [...p, .004]), carre(.004, .003, 0, 0, .001), [0, 0, 1], { boucle: true })), '#d5d9d4', { rough: .3 }], [N, '#0f5a34', { rough: .4 }],
      [[-.1, .1].map(u => pose(disque(.007, .006, 12).translate(u, .05, .006))), INOX, { metal: 1, rough: .25 }], [pose(plat(.35, .15, .008, .006).translate(0, 0, -.006)), NOIR, { rough: .5 }]);
  }
  function crochet(prop, x, y, z) { if (Cars.net) return; /* trop petit pour un téléphone */ const t = new THREE.TorusGeometry(.026, .007, 8, 20).rotateX(PI / 2).scale(1.3, 1, 1).translate(x + Math.sign(x) * .05, y, z); prop.push([[t, box(.06, .014, .03, x, y, z)], '#c2281c', { rough: .4 }]); }
  function antenne(prop) { const x = .84, z = -.755, y = caisse(x, bordH(x) + z)[1]; prop.push([[new THREE.CylinderGeometry(.008, .012, .02, 12).translate(x, y + .006, z)], NOIR], [rod([x, y, z], [x - .16, y + .42, z + .045], .0016), INOX, { metal: 1, rough: .2 }], [ball(.004, .004, .004, x - .16, y + .42, z + .045), NOIR]); }

  function* phares(S, { x0, x1, z0, z1 }) {
    const zm = (z0 + z1) / 2, w = z1 - z0 - .022, yb = dessus(x0, zm), yf = dessus(x1, zm), H = .118, haut = yf + H, xf = x1 - .022, prop = S.prop;
    const L = []; // une seule tête, copiée de l'autre côté
    // puits sous le phare
    const puits = [[x0 - .01, z0 - .01], [x1 + .01, z0 - .01], [x1 + .01, z1 + .01], [x0 - .01, z1 + .01]];
    if (souffle()) yield; L.push([puits.map((a, i) => { const b = puits[(i + 1) % 4]; return bande([a, b].map(([x, z]) => [x, dessus(x, z) - .098, z]), carre(.006, .15, 0, 0, .001)); }), '#08090a', { rough: .9 }], [box(x1 - x0 + .02, .01, z1 - z0 + .02, (x0 + x1) / 2, yf - .1, zm), '#08090a', { rough: .9 }]);
    // couvercle à la couleur de la caisse, légèrement bombé, incliné depuis sa charnière
    if (souffle()) yield; const F = (u, v) => { const x = x0 + .004 + (xf + .012 - x0) * u, k = 1 - (2 * v / w) ** 2; return [x, yb + .006 + (haut - yb) * (u ** .92) + .006 * k * sin(PI * Math.min(1, u * 1.1 + .02)), zm + v]; };
    const bout = v => .985 + .015 * (1 - (2 * v / w) ** 4), cv = [...suite(-w / 2, w / 2, 12).map(v => [bout(v), v]), ...suite(w / 2, -w / 2, 12).map(v => [0, v])];
    if (souffle()) yield; const p = (yield* panneau(F, cv, { gu: suite(0, 1, 12), pas: .03, joint: 0, bord: .02, ref: [1.6, .5, zm], fin: .03 })); S.paint.push(paire(p.peau));
    const ch = suite(0, 1, 10).map(u => F(u, 0)); // retombée peinte autour du couvercle
    for (const s of [1, -1]) { if (souffle()) yield; S.paint.push(paire(bande(suite(0, 1, 10).map(u => { const q = F(u, s * w / 2); q[1] -= .012; q[2] -= s * .002; return q; }), carre(.006, .026, 0, 0, .002), [0, 1, 0]))); }
    if (souffle()) yield; S.paint.push(paire(bande(suite(-w / 2, w / 2, 10).map(v => { const q = F(1, v); q[1] -= .01; return q; }), carre(.012, .024, 0, 0, .004))));
    // boîtier latéral
    const cote = poly([[x0 + .03, yb - .05], [xf - .004, yf - .05], [xf - .004, haut - .012], [x0 + .03, yb + .004]]);
    L.push([ext(cote, w - .012, .003).translate(0, 0, zm), '#0c0d0f', { rough: .55 }]);
    // face avant : cadre, deux optiques carrées avec réflecteur, ampoule, verre strié
    if (souffle()) yield; const yc = haut - .012 - .056, cadreF = new THREE.Shape(); { const a = w / 2 - .003, b = .058; cadreF.moveTo(-a, -b); cadreF.lineTo(a, -b); cadreF.lineTo(a, b); cadreF.lineTo(-a, b); }
    const lg = .068, lh = .042, cy = .0; for (const u of [-.077, .077]) { if (souffle()) yield; const h = new THREE.Path(); h.moveTo(u - lg, cy - lh); h.lineTo(u - lg, cy + lh); h.lineTo(u + lg, cy + lh); h.lineTo(u + lg, cy - lh); cadreF.holes.push(h); }
    L.push([versAvant(new THREE.ExtrudeGeometry(cadreF, { depth: .026, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1 }), xf - .004, yc, zm), '#15171a', { rough: .4 }]);
    if (souffle()) yield; for (const u of [-.077, .077]) {
      if (souffle()) yield; const V = (g, d) => versAvant(g.translate(-u, cy, d), xf, yc, zm), bol = [], n = 24, m = 6, pt = (i, j) => { const a = j / n * 2 * PI, k = Math.sqrt(1 - i / m * .985), c = cos(a), s = sin(a), q = 1 / Math.max(abs(c) , abs(s)), e = 1 + (q - 1) * Math.min(1, k * k * 1.1); return [lg * k * c * e * 1.0, lh * k * s * e, -.034 * (i / m)]; };
      if (souffle()) yield; for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = pt(i, j), b = pt(i, j + 1), c = pt(i + 1, j + 1), d = pt(i + 1, j); bol.push(...a, ...b, ...c, ...a, ...c, ...d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bol, 3));
      L.push([V(g, .012), '#e9edf1', { metal: 1, rough: .1 }], [V(bande(serrer([[-lg, -lh], [lg, -lh], [lg, lh], [-lg, lh]], .2).map(q => [...q, 0]), carre(.007, .006, 0, 0, .002), [0, 0, 1], { boucle: true }), .021), INOX, { metal: 1, rough: .15 }], [V(disque(.017, .008, 18), -.004), INOX, { metal: 1, rough: .15 }]);
      if (souffle()) yield; for (let k = -5; k <= 5; k++) L.push([V(plat(.0025, lh * 1.92, .002, .0005).translate(k * .0118, 0, 0), .018), '#aeb9c4', { em: .1, rough: .1 }]);
      S.avant.push(paire(V(ball(.043, .029, .006, 0, 0, 0), .003))); S.lentille.push(paire(V(plat(lg * 2, lh * 2, .005, .001), .02)));
    }
    // bras de levée, moteur, vis de réglage
    if (souffle()) yield; L.push([[rod([x0 + .06, yb - .08, z0 + .03], [xf - .03, haut - .05, z0 + .03], .006), box(.05, .04, .05, x0 + .1, yf - .07, zm)], '#6b7078', { metal: .8, rough: .4 }]);
    for (const [g, c, o] of L) prop.push([[g].flat(2).map(q => paire(souder([q]))), c, o]);
  }

  function* feux(S, AR) {
    const { prop, arriere, lentille } = S, y0 = .632, y1 = .782;
    const seg = [[.285, .355, 'recul'], [.36, .468, 'r'], [.473, .581, 'r'], [.586, .708, 'orange']];
    for (const [a, b, k] of seg) {
      if (souffle()) yield; const sa = AR.aZ(a), sb = AR.aZ(b), mur = (e, m) => Decor.fini(panneau(AR.mur(() => e), [[sa + m, y0 + m], [sb - m, y0 + m], [sb - m, y1 - m], [sa + m, y1 - m]], { pas: .05, joint: 0, bord: 0 })).peau;
      // cuvelage puis source lumineuse, cannelures et verre
      prop.push([paire(bande(serrer([[sa, y0], [sb, y0], [sb, y1], [sa, y1]], .06).map(([s, y]) => { const q = AR.at(s); return [q.x - q.nx * .008, y, q.z - q.nz * .008]; }), carre(.005, .042, 0, 0, .001), [-1, 0, 0], { boucle: true })), '#0a0b0d', { rough: .35 }]);
      if (souffle()) yield; if (k === 'r') { arriere.push(paire(mur(-.02, .022))); prop.push([paire(mur(-.024, .003)), '#8e0d0d', { em: .5, rough: .25 }]); }
      else prop.push([paire(mur(-.022, .003)), k === 'recul' ? '#c9ccd0' : '#c25a12', { em: k === 'recul' ? .1 : .3, rough: .25, tint: k === 'recul' ? 5 : 0 }]);
      const teinte = k === 'r' ? '#d0201c' : k === 'recul' ? '#e4e8ec' : '#f08a2a';
      if (souffle()) yield; for (let y = y0 + .012; y < y1 - .006; y += .016) prop.push([paire(bande(AR.ligne(sa + .004, sb - .004, y, -.012, 4), carre(.004, .0035, 0, 0, .001))), teinte, { em: .22, rough: .15 }]);
      lentille.push(paire(mur(.006, .001)));
    }
    // jonc chromé autour du bloc, panneau central rainuré
    if (souffle()) yield; const a = AR.aZ(.28), b = AR.aZ(.713); prop.push([paire(bande(serrer([[a, y0 - .005], [b, y0 - .005], [b, y1 + .005], [a, y1 + .005]], .06).map(([s, y]) => { const q = AR.at(s); return [q.x + q.nx * .006, y, q.z + q.nz * .006]; }), carre(.005, .006, 0, 0, .001), [-1, 0, 0], { boucle: true })), INOX, { metal: 1, rough: .2 }]);
    if (souffle()) yield; for (let y = .64; y < .785; y += .016) prop.push([bande(AR.ligne(-.27, .27, y, -.018), carre(.012, .006)), '#17191c', { rough: .45 }]);
  }

  function* retroviseurs(S) {
    const x = .6, y = .965, z = .845, m = [];
    const coque = loft([[.075, 0, 0, .05, .028, 3], [.05, 0, 0, .078, .046, 3.6], [.0, 0, 0, .09, .056, 4.5], [-.035, 0, 0, .092, .058, 5]], 12, 28).rotateY(-.1).translate(x, y, z);
    S.paint.push(paire(souder([coque], .5)));
    S.prop.push([paire(souder([bande(serrer([[-.088, -.054], [.088, -.054], [.088, .054], [-.088, .054]], .03).map(([a, b]) => [x - .037, y + b, z + a]), carre(.01, .012, 0, 0, .003), [-1, 0, 0], { boucle: true })])), NOIR, { rough: .4 }], [paire(souder([ext(poly([[-.05, -.05], [.06, -.05], [.03, .035], [-.03, .035]]), .13, .006).rotateX(.0).translate(x - .01, .92, .735), rod([x, .925, .74], [x, .945, .79], .02, 1.6)])), NOIR, { rough: .4 }]);
    if (souffle()) yield; S.miroir.push(paire(souder([plat(.166, .1, .003, .001).rotateY(-PI / 2).rotateY(.06).translate(x - .041, y, z)])));
  }

  /* ---------- mécanique et dessous ---------- */
  function* dessous(prop) {
    const P = (g, c, o) => prop.push([g, c, o]), T = '#17181a', A = '#6f747b', am = { metal: .8, rough: .45 };
    P([box(1.72, .02, 1.36, 0, .185, 0), box(.6, .02, .94, 1.35, .2, 0), box(.36, .02, 1.3, 1.8, .19, 0), box(.75, .02, .94, -1.3, .24, 0), box(.36, .02, 1.3, -1.84, .3, 0)], T, { rough: .9 });
    if (souffle()) yield; P(deux(z => [round(3.3, .05, .07, 0, .17, z * .42, .01), round(1.6, .035, .05, 0, .168, z * .68, .008)]), '#1e2023', { rough: .8 }); // longerons
    for (let k = -6; k <= 6; k++) P(deux(z => box(.04, .008, .22, k * .12, .172, z * .55)), '#232528', { rough: .8 });
    // moteur, boîte, arbre, pont rigide
    if (souffle()) yield; P([round(.42, .12, .3, 1.28, .2, 0, .02), loft([[1.02, .24, 0, .15, .1, 3], [.8, .23, 0, .09, .07, 2.4], [.35, .22, 0, .06, .05, 2.2]], 10, 16)], '#54585e', am);
    P([rod([.35, .2, 0], [-1.06, .27, 0], .027), ball(.045, .045, .045, .33, .205, 0), ball(.045, .045, .045, -1.05, .27, 0)], A, am);
    if (souffle()) yield; P([ball(.13, .12, .13, -1.2, RR, 0), rod([-1.2, RR, -.6], [-1.2, RR, .6], .034)], '#303338', { metal: .5, rough: .5 });
    for (const z of [1, -1]) {
      if (souffle()) yield; P(rod([-1.22, RR - .05, z * .5], [-.68, .22, z * .46], .015), A, am); P(rod([1.2, .2, z * .62], [1.2, .22, z * .22], .017), A, am); P(rod([1.22, .19, z * .6], [1.55, .2, z * .36], .013), A, am); P(rod([1.05, .24, z * .58], [1.05, .25, z * .1], .01), A, am);
      ressort(prop, [1.2, .36, z * .565], [1.18, .62, z * .54], .05, '#c62f22'); if (souffle()) yield; ressort(prop, [-1.13, .34, z * .5], [-1.13, .56, z * .5], .052, '#c62f22');
      P([rod([1.2, .28, z * .575], [1.18, .62, z * .54], .021), rod([-1.3, .28, z * .5], [-1.26, .6, z * .48], .02)], '#d9b233', { metal: .3, rough: .4 });
    }
    P(tuyau([[1.5, .18, .12], [1.5, .165, -.12]], .012), A, am);
    // ligne d'échappement
    if (souffle()) yield; P([tuyau(courbe3([[1.15, .17, -.2], [.9, .15, -.22], [.3, .15, -.2], [-.6, .15, -.2], [-1.0, .17, -.3], [-1.3, .175, -.38], [-1.55, .19, -.38]], 26), .024, 8), loft([[-.05, .15, -.2, .03, .03, 2], [-.09, .15, -.2, .075, .045, 2.4], [-.42, .15, -.2, .075, .045, 2.4], [-.46, .15, -.2, .03, .03, 2]], 9, 14)], '#8a7f74', { metal: .9, rough: .35 });
    if (souffle()) yield; P(loft([[-1.53, .215, -.4, .04, .03, 2], [-1.57, .22, -.4, .15, .072, 2.6], [-1.87, .22, -.4, .15, .072, 2.6], [-1.91, .225, -.4, .03, .03, 2]], 10, 18), '#9aa0a6', { metal: .9, rough: .3 });
    const tube = (r0, r1, a, b) => new THREE.LatheGeometry([[r1, 0], [r1, b - a], [r0, b - a], [r0, 0]].map(q => new THREE.Vector2(...q)), 28).rotateZ(PI / 2).translate(-a, .252, -.4);
    if (souffle()) yield; P(tube(.047, .036, 1.9, 2.1), '#d5d9dd', { metal: 1, rough: .15 }); P(versArriere(disque(.037, .004), -1.98, .252, -.4), '#050505', { rough: 1 });
    // réservoir et roue de secours
    P([loft([[-1.5, .23, .3, .2, .06, 4], [-1.9, .24, .3, .2, .06, 4]], 6, 20)], '#1a1c1e', { rough: .6 });
  }
  function ressort(prop, a, b, r, c, n = 5) {
    const A = v3(a), d = v3(b).sub(A), p = suite(0, 1, n * 7).map(t => [A.x + d.x * t + r * cos(t * n * 2 * PI), A.y + d.y * t, A.z + d.z * t + r * sin(t * n * 2 * PI)]); prop.push([tuyau(p, .0068, 4), c, { rough: .4 }]);
  }

  /* ---------- habitacle ---------- */
  const TISSU = '#2c2e33', SKAI = '#1b1c1f', DB = '#202226', COND = .355;
  function* habitacle(S) {
    const { prop } = S, P = (g, c, o) => prop.push([g, c, { rough: .85, em: .12, ...o }]);
    // plancher, tunnel, tablier, seuils
    P([box(1.75, .012, 1.42, -.1, .208, 0), box(.02, .6, 1.34, .79, .52, 0), box(.62, .04, 1.3, -1.35, .52, 0), box(.02, .3, 1.3, -1.03, .4, 0), box(.02, .3, 1.36, -1.93, .68, 0)], '#26272a', { rough: 1 });
    if (souffle()) yield; P([ext(poly([[-1, .2], [.78, .2], [.78, .42], [.35, .36], [-1, .34]]), .2, .015), box(.55, .02, 1.28, -1.65, .535, 0)], '#2a2b2f', { rough: 1 });
    P(deux(z => [box(1.2, .06, .05, .15, .24, z * .73), round(.42, .24, .28, -1.2, .62, z * .6, .04)]), '#232427', { rough: .95 });
    P(deux(z => plat(.5, .42, .012, .02).rotateX(PI / 2).translate(.32, .22, z * .37)), '#17181a', { rough: 1 }); // tapis
    if (souffle()) yield; for (let k = 0; k < 7; k++) P(deux(z => box(.004, .006, .36, .16 + k * .05, .229, z * .37)), '#0c0d0e', { rough: 1 });
    P(deux(z => [box(1.83, .66, .01, -.135, .535, z * .752), box(.08, .6, .14, .82, .5, z * .67)]), '#1d1e21', { rough: 1 });
    // ciel de toit, pare-soleil, plafonnier, poignées
    if (souffle()) yield; P(deux(z => plat(.13, .4, .016, .02).rotateX(PI / 2).rotateZ(-.42).translate(.19, 1.225, z * .27)), '#4c4d50'); P(round(.09, .015, .07, -.1, 1.296, 0, .004), '#d8d8d2', { em: .1 });
    // rétroviseur intérieur
    P([round(.03, .055, .23, .27, 1.165, 0, .01), rod([.28, 1.185, 0], [.3, 1.24, 0], .008)], '#141517', { rough: .4 }); S.miroir.push(round(.004, .044, .212, .253, 1.165, 0, .001));

    if (souffle()) yield; yield* planche(S);
    // contre-portes : panneau, accoudoir, poignée, manivelle, haut-parleur
    for (const z of [1, -1]) {
      if (souffle()) yield; const w = z * .742;
      P(round(1.12, .56, .02, .17, .575, w, .02), DB); P(round(.9, .17, .014, .15, .66, w - z * .016, .02), TISSU, { rough: 1 }); P(ext(poly([[-.34, 0], [.22, 0], [.3, .05], [.24, .075], [-.34, .075]]), .065, .012).translate(.12, .5, w - z * .045), SKAI);
      P([round(.1, .032, .012, .43, .7, w - z * .025, .008)], '#0d0e10'); if (souffle()) yield; P(round(.07, .012, .012, .44, .702, w - z * .034, .003), INOX, { metal: 1, rough: .2 });
      P([rod([.33, .42, w - z * .02], [.33, .42, w - z * .05], .016), rod([.33, .42, w - z * .045], [.24, .45, w - z * .05], .007), rod([.24, .45, w - z * .045], [.24, .45, w - z * .085], .011)], '#101113', { rough: .4 });
      P(disque(.082, .012, 30).translate(.56, .4, w - z * .02), '#0d0e10'); if (souffle()) yield; for (let k = -5; k <= 5; k++) P(box(.0035, 2 * Math.sqrt(.075 ** 2 - (k * .013) ** 2), .004, .56 + k * .013, .4, w - z * .028), '#33363b');
      P(round(.6, .3, .02, -1.0, .72, z * .725, .03), DB);
      // ceinture de sécurité
      P(bande([[-.46, 1.12, z * .63], [-.5, .75, z * .66], [-.5, .3, z * .66]], carre(.046, .003, 0, 0, .001), [0, 0, 1]), '#1c2024'); if (souffle()) yield; P(round(.03, .05, .02, -.46, 1.13, z * .635, .006), '#2b2d31');
    }
    for (const z of [COND, -COND]) yield* siege(S, z);
    // banquette arrière
    P([loft([[-.62, .43, 0, .52, .06, 4], [-.72, .46, 0, .57, .085, 4.5], [-.98, .43, 0, .57, .08, 4.5]], 8, 28)], TISSU, { rough: 1 });
    P(deux(z => [0, 1, 2, 3].map(k => round(.3, .016, .1, -.84, .54, z * (.1 + k * .118), .006))), '#3a3d43', { rough: 1 });
    if (souffle()) yield; P(ext(poly([[-.06, 0], [.06, 0], [.05, .42], [-.03, .42]]), 1.12, .025).rotateZ(.34).translate(-1.04, .47, 0), TISSU, { rough: 1 }); P(deux(z => [0, 1, 2, 3].map(k => round(.014, .34, .1, -1.05, .68, z * (.1 + k * .118), .005).translate(1.05, -.68, 0).rotateZ(.34).translate(-1.042, .68, 0))), '#3a3d43', { rough: 1 });
    if (souffle()) yield; P(plat(1.1, .5, .02, .02).rotateY(PI / 2).rotateZ(PI / 2).translate(-1.6, .845, 0), '#1d1e21', { rough: 1 }); // tablette
    yield* pilote(S);
    // levier de vitesses, soufflet, frein à main, porte-gobelet garni
    P(new THREE.CylinderGeometry(.018, .06, .085, 4, 5).rotateY(PI / 4).translate(.14, .41, .0), SKAI); P(rod([.14, .43, 0], [.105, .575, 0], .0075), INOX, { metal: 1, rough: .2 }); P(ball(.024, .027, .024, .102, .592, 0), '#101113', { rough: .25 }); P(new THREE.CylinderGeometry(.013, .013, .003, 16).translate(.1, .619, 0), '#e8e8e4');
    if (souffle()) yield; P([rod([-.2, .4, .035], [.02, .47, .035], .013), round(.11, .03, .03, -.02, .458, .035, .012).translate(.02, -.458, -.035).rotateZ(.3).translate(-.02, .458, .035)], '#131416', { rough: .5 }); P(disque(.007, .012, 10).rotateY(PI / 2).translate(.045, .478, .035), INOX, { metal: 1, rough: .2 });
    P(round(.42, .07, .19, -.12, .37, 0, .015), '#1f2024');
    if (souffle()) yield; const gx = .385, gy = .7, gz = .075, L = (pts, n = 24) => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), n).translate(gx, gy, gz);
    P([L([[.04, 0], [.043, 0], [.043, .012], [.04, .012], [.04, 0]]), L([[0, -.055], [.036, -.055], [.036, -.05], [0, -.05]]), ...[0, 1, 2].map(k => rod([gx + .04 * cos(k * 2.1), gy + .004, gz + .04 * sin(k * 2.1)], [gx + .034 * cos(k * 2.1), gy - .053, gz + .034 * sin(k * 2.1)], .003)), rod([gx + .04, gy + .006, gz], [gx + .11, gy + .006, gz], .007)], '#0c0d0f', { rough: .4 });
    if (souffle()) yield; P(L([[0, -.05], [.03, -.05], [.0375, .062], [.039, .066], [.036, .066], [.034, .055], [0, .054]]), '#f2f0ea', { rough: .6 }); P(L([[.0335, -.0], [.0365, .03], [.0368, .036], [.034, .0]]), '#c8362b', { rough: .6 }); P(L([[0, .072], [.03, .072], [.034, .07], [.041, .07], [.041, .062], [.037, .062]]), '#e9ecee', { rough: .3 }); P(rod([gx + .01, gy + .06, gz], [gx + .025, gy + .15, gz + .008], .0035), '#d8443a', { rough: .3 });
    // pédales
    if (souffle()) yield; [[.24, .06], [.34, .06], [.44, .045]].forEach(([z, w], k) => { P(plat(w, k === 2 ? .14 : .06, .012, .006).rotateY(-PI / 2).rotateZ(-.5).translate(.62, .33, z), '#a9aeb4', { metal: .8, rough: .35 }); P(rod([.63, .34, z], [.72, .56, z], .007), '#2a2c30'); });
  }

  // Planche de bord anguleuse, combiné, console
  function* planche(S) {
    const { prop } = S, P = (g, c, o) => prop.push([g, c, { rough: .8, em: .16, ...o }]), A = (g, x, y, z) => versArriere(g, x, y, z);
    P(ext(poly([[.76, .5], [.76, .845], [.68, .882], [.46, .893], [.425, .872], [.425, .81], [.46, .79], [.5, .62], [.56, .56]]), 1.35, .008), DB);
    P(ext(poly([[.445, .797], [.418, .797], [.414, .765], [.44, .76], [.47, .76]]), 1.35, .004), '#2e3136'); // bourrelet
    if (souffle()) yield; P([box(.004, .003, .5, .432, .845, -.42)], '#050506'); P(bande(serrer([[-.63, .6], [-.2, .6], [-.2, .74], [-.63, .74]], .1).map(([z, y]) => [.5 - (y - .62) * .235 - .009, y, z]), carre(.005, .004, 0, 0, .001), [-1, 0, 0], { boucle: true }), '#050506'); P(round(.012, .02, .09, .47, .72, -.42, .004), '#0c0d0f', { rough: .4 }); // boîte à gants
    // casquette du combiné
    if (souffle()) yield; const z = COND, F = (g, dx, dy, dz) => A(g, .412 + dx, .862 + dy, z + dz);
    P(ext(poly([[.6, .885], [.6, .93], [.46, .952], [.39, .94], [.388, .932], [.46, .936], [.47, .925], [.47, .885]]), .43, .004).translate(0, 0, z), DB);
    P(deux(s => ext(poly([[.6, .8], [.6, .93], [.46, .952], [.385, .94], [.405, .79]]), .022, .005).translate(0, 0, z + s * .205)), DB); P(ext(poly([[.5, .785], [.4, .785], [.385, .805], [.4, .815], [.5, .82]]), .42, .004).translate(0, 0, z), DB);
    if (souffle()) yield; P(F(plat(.39, .14, .008, .004), .012, .01, 0), '#060708', { rough: .5 });
    const cadran = (u, v, r, n, val, gros) => { // gros : 2 compte-tours, 1 vitesse, 0 petit cadran (val)
      P(F(new THREE.CircleGeometry(r * .985, 36).translate(0, 0, .0046), 0, v, u), '#090b0d', { code: gros === 2 ? 10 : gros ? 11 : 12, val, em: 0 });
      P(F(disque(r, .004, 36).translate(0, 0, .002), 0, v, u), '#090b0d', { rough: .5 }); P(F(tore(r, .0028, 6, 40), 0, v, u), '#5c6066', { metal: .8, rough: .3 });
      for (let k = 0; k <= n; k++) { const a = -PI * .75 + PI * 1.5 * k / n, m = gros && k % 2 === 0; P(F(box(m ? .0034 : .002, m ? .011 : .007, .001, 0, r * .84, .0052).rotateZ(-a), 0, v, u), k > n * .8 && gros === 2 ? '#ff4a30' : '#ffc27a', { em: 1.5 }); }
    };
    if (souffle()) yield; cadran(-.07, .012, .055, 16, .62, 2); cadran(.06, .012, .055, 18, .45, 1); cadran(.15, .035, .026, 6, .4, 0); cadran(.15, -.026, .026, 6, .55, 0); cadran(-.155, .035, .024, 6, .6, 0);
    [['#38ff7a', 0], ['#ff3b2e', 1], ['#4a9bff', 2]].forEach(([c, k]) => P(F(plat(.01, .006, .002, .001).translate(-.17 + k * .015, -.03, .004), 0, 0, 0), c, { em: k === 1 ? .3 : 1.2 }));
    // interrupteurs de chaque côté du combiné
    if (souffle()) yield; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { if (souffle()) yield; P(round(.02, .02, .022, .392, .81 + k * .034, z + s * .232, .004), '#101114', { rough: .4 }); P(box(.002, .003, .012, .381, .81 + k * .034, z + s * .232), '#ffb45c', { em: 1 }); }
    // console centrale inclinée : aérateurs, montre, commandes, autoradio
    P(ext(poly([[.55, .3], [.36, .3], [.36, .42], [.41, .79], [.43, .895], [.55, .895]]), .28, .008).translate(0, 0, -.01), '#24262a');
    if (souffle()) yield; const X = y => .36 + .05 * (y - .42) / .37 - .009, bloc = (h, l, y, zz, c, o) => P(round(.014, h, l, X(y), y, zz, .004), c, o);
    for (const u of [-.075, .055]) { if (souffle()) yield; bloc(.062, .118, .845, u, '#0a0b0c'); for (let k = -2; k <= 2; k++) P(box(.012, .003, .106, X(.845) - .01, .845 + k * .011, u), '#34373c', { rough: .5 }); P(box(.012, .012, .008, X(.845) - .014, .845, u), '#85898f'); }
    for (const u of [-.6, .655]) { if (souffle()) yield; P(round(.014, .06, .11, .422, .842, u, .004), '#0a0b0c'); for (let k = -2; k <= 2; k++) P(box(.012, .003, .098, .413, .842 + k * .011, u), '#34373c', { rough: .5 }); }
    bloc(.03, .11, .785, -.01, '#050607', { rough: .2 }); chiffres(prop, '1026', X(.785) - .009, .785, -.01, .016, '#3dffb0');
    bloc(.05, .21, .625, -.01, '#0c0d0f', { rough: .4 }); P(box(.003, .02, .1, X(.625) - .008, .632, -.01), '#0b2a22', { em: 1.2 }); chiffres(prop, '806', X(.625) - .011, .632, .0, .013, '#5affc0'); P(box(.004, .005, .11, X(.625) - .009, .611, -.01), '#000000'); for (const u of [-.092, .072]) P(disque(.013, .016, 16).rotateY(PI / 2).translate(X(.625) - .014, .625, u), '#8d9298', { metal: .8, rough: .3 });
    if (souffle()) yield; bloc(.055, .21, .56, -.01, '#131517'); for (let k = 0; k < 3; k++) { if (souffle()) yield; P(box(.003, .004, .15, X(.56) - .008, .543 + k * .016, -.01), '#000000'); P(round(.014, .012, .01, X(.56) - .012, .543 + k * .016, -.06 + k * .045, .002), '#c9ccd0'); P(box(.002, .002, .15, X(.56) - .008, .549 + k * .016, -.01), k ? '#3f6bff' : '#ff6a3c', { em: .8 }); }
    for (let k = 0; k < 5; k++) { if (souffle()) yield; P(round(.012, .018, .032, X(.505) - .003, .505, -.09 + k * .04, .003), '#191b1e', { rough: .4 }); P(box(.002, .002, .018, X(.505) - .01, .51, -.09 + k * .04), '#ffb45c', { em: 1 }); }
    bloc(.05, .16, .45, -.01, '#101113'); // cendrier
    // colonne et commodos
    P([rod([.6, .67, z], [.33, .785, z], .034), round(.16, .09, .1, .42, .745, z, .02).translate(-.42, -.745, -z).rotateZ(-.4).translate(.42, .745, z)], '#17181b'); P([rod([.37, .79, z], [.345, .815, z - .15], .006), rod([.37, .79, z], [.345, .815, z + .15], .006)], '#0d0e10', { rough: .4 }); P(deux(s => rod([.35, .81, z + s * .125], [.342, .82, z + s * .165], .009)), '#0d0e10', { rough: .4 });
    // manomètre sur le montant
    if (souffle()) yield; P([loft([[.52, .925, .62, .026, .026, 2], [.47, .93, .62, .034, .034, 2]], 5, 18), box(.03, .03, .02, .51, .9, .62)], '#0f1012', { rough: .4 }); P(A(disque(.03, .002, 24), .468, .93, .62), '#0a0b0d'); for (let k = 0; k <= 10; k++) P(A(box(.0015, .006, .001, 0, .025, .002).rotateZ(PI * .75 - PI * 1.5 * k / 10), .468, .93, .62), k > 7 ? '#ff4a30' : '#dfe8ff', { em: 1.3 }); P(A(box(.0022, .024, .001, 0, .01, .003).rotateZ(.5), .468, .93, .62), '#ff5a26', { em: 2 });
  }
  // Chiffres à sept segments, tournés vers les passagers
  function chiffres(prop, t, x, y, z, h, c) {
    const S7 = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }, w = h * .55, G = [];
    [...t].forEach((n, i) => { const u = z + (i - (t.length - 1) / 2) * w * 1.6, q = { a: [0, 1, 1], b: [1, .5, 0], c: [1, -.5, 0], d: [0, -1, 1], e: [-1, -.5, 0], f: [-1, .5, 0], g: [0, 0, 1] }; for (const s of S7[n]) { const [a, b, k] = q[s]; G.push(box(.001, k ? h * .13 : h * .42, k ? w * .8 : h * .13, x, y + b * h / 2, u + a * w / 2)); } });
    prop.push([G, c, { em: 2.2 }]);
  }

  function* siege(S, z) {
    const P = (g, c, o) => S.prop.push([g, c, { rough: .95, ...o }]), x = -.28;
    const inc = g => g.rotateZ(.3).translate(x - .2, .42, z); // dossier construit debout puis incliné
    P(loft([[x + .27, .36, z, .22, .045, 3], [x + .22, .385, z, .235, .07, 3.4], [x, .375, z, .24, .075, 3.6], [x - .22, .36, z, .235, .075, 3.6]], 10, 24), SKAI);
    if (souffle()) yield; P([0, 1, 2, 3, 4].map(k => round(.36, .022, .058, x + .03, .444, z - .124 + k * .062, .01)), TISSU, { rough: 1 });
    P(deux(s => loft([[x + .24, .42, z + s * .2, .025, .03, 2.6], [x + .1, .445, z + s * .2, .038, .05, 2.6], [x - .22, .445, z + s * .2, .038, .06, 2.6]], 6, 10)), SKAI);
    const dos = loft([[0, 0, 0, .22, .05, 3], [.12, 0, 0, .24, .062, 3.4], [.38, 0, 0, .225, .058, 3.4], [.53, 0, 0, .165, .045, 3]], 10, 22).rotateZ(PI / 2);
    if (souffle()) yield; P(inc(dos), SKAI); P([0, 1, 2, 3, 4, 5].map(k => inc(round(.02, .066, .25, .056, .1 + k * .07, 0, .01))), TISSU, { rough: 1 });
    P(deux(s => inc(loft([[.03, -.045, s * .195, .03, .035, 2.6], [.2, -.06, s * .2, .04, .05, 2.6], [.42, -.045, s * .18, .035, .035, 2.6]], 6, 10).rotateZ(PI / 2))), SKAI);
    if (souffle()) yield; P(inc(round(.075, .13, .24, .015, .65, 0, .025)), SKAI); P(inc(round(.012, .09, .18, .055, .65, 0, .005)), TISSU); P(deux(s => inc(rod([0, .5, s * .06], [.01, .62, s * .06], .006))), INOX, { metal: 1, rough: .2 });
    P(deux(s => box(.5, .02, .03, x, .255, z + s * .18)), '#5b5f65', { metal: .8, rough: .4 }); P(box(.42, .05, .4, x, .29, z), '#111214');
  }

  function* pilote(S) {
    const z = COND, blouson = '#28344e', peau = '#d9a27e', jean = '#2b3a55', C = (g, c, o) => S.cache.push([g, c, { rough: .9, ...o }]), P = (g, c, o) => S.prop.push([g, c, { rough: .9, ...o }]);
    // tête, cheveux, buste : cachés en vue intérieure
    C([loft([[-.02, 1.075, z, .068, .098, 2.2], [-.09, 1.085, z, .076, .11, 2.2], [-.17, 1.09, z, .06, .09, 2.1]], 12, 20).translate(-.235, -.02, 0), rod([-.36, .9, z], [-.34, 1.0, z], .05), ball(.018, .02, .012, -.25, 1.05, z), deux(s => ball(.016, .025, .01, -.335, 1.06, z + s * .077))], peau, { rough: .7 });
    if (souffle()) yield; const meches = []; for (let k = 0; k < 26; k++) { if (souffle()) yield; const a = k * 2.4, h = k / 26, r = .075 * Math.sqrt(1 - (h * .92) ** 2); meches.push(ball(.03, .026, .029, -.342 + r * 1.08 * cos(a), 1.1 + h * .075, z + r * sin(a))); } C([meches, ball(.085, .085, .083, -.36, 1.095, z)], '#17130f', { rough: .8 });
    C(deux(s => [ball(.004, .008, .012, -.252, 1.075, z + s * .03), box(.006, .005, .03, -.25, 1.093, z + s * .03)]), '#17130f'); C(box(.004, .004, .034, -.249, 1.018, z), '#a8604c');
    if (souffle()) yield; C([loft([[.0, 0, 0, .15, .1, 2.6], [.2, .0, 0, .185, .115, 2.6], [.36, 0, 0, .19, .1, 2.6], [.43, 0, 0, .09, .07, 2.2]], 10, 18).rotateZ(PI / 2).rotateZ(.22).translate(-.37, .48, z)], blouson);
    C([tore(.062, .016, 8, 20).rotateX(PI / 2).translate(-.355, .925, z)], '#e8e6df');
    // jambes, bras et mains : visibles depuis le siège
    if (souffle()) yield; for (const s of [1, -1]) {
      if (souffle()) yield; P([loft([[-.36, .52, z + s * .09, .08, .08, 2.2], [-.05, .56, z + s * .1, .075, .075, 2.2], [.14, .545, z + s * .1, .062, .065, 2.1]], 7, 12), rod([.14, .545, z + s * .1], [.52, .33, z + s * .09], .05), ball(.062, .062, .06, .14, .545, z + s * .1)], jean); P(loft([[.48, .29, z + s * .09, .04, .045, 2.4], [.56, .285, z + s * .09, .045, .045, 2.4], [.68, .3, z + s * .09, .035, .025, 2.4]], 5, 10), '#e2e2de');
      if (souffle()) yield; const ep = [-.36, .84, z + s * .185], co = [-.0, .61, z + s * .25], ma = [.25, .835, z + s * .168];
      C([rod(ep, co, .05), ball(.062, .06, .058, ...ep)], blouson); P([rod(co, [.185, .775, z + s * .19], .038), ball(.05, .05, .05, ...co)], blouson); P(rod([.178, .769, z + s * .192], [.205, .795, z + s * .186], .034), '#1d273c');
      if (souffle()) yield; P([ball(.036, .036, .024, .222, .825, z + s * .176), [0, 1, 2, 3].map(k => tuyau([[.215, .85 - k * .017, z + s * .192], [.25, .853 - k * .017, z + s * .182], [.25, .85 - k * .017, z + s * .158], [.225, .846 - k * .017, z + s * .15]], .0095, 7)), tuyau([[.19, .845, z + s * .165], [.225, .87, z + s * .15]], .01, 7)], '#1a1b1e', { rough: .6 }); // gants
    }
  }

  // Volant trois branches, construit autour de l'axe x (face au conducteur : -x)
  function* volant() {
    const R = .17, L = [[[tore(R, .0145, 8, 40).rotateY(PI / 2)], '#141517', { rough: .55 }]], br = [];
    for (const a of [PI / 2 + PI, .12, PI - .12]) for (const e of [0]) { if (souffle()) yield; const g = ext(poly([[.035, -.02], [R - .005, -.013], [R - .005, .013], [.035, .02]]), .005, .001); br.push(g.rotateZ(a).rotateY(PI / 2).translate(.012, 0, 0)); L.push([[.07, .098, .126].map(d => disque(.0075, .0062, 14).translate(d, 0, 0).rotateZ(a).rotateY(PI / 2).translate(.012, 0, 0)), '#08090a', { rough: .9 }]); }
    if (souffle()) yield; L.push([br, '#8f959c', { metal: 1, rough: .28 }], [[new THREE.LatheGeometry([[0, .03], [.02, .029], [.031, .024], [.034, .014], [.036, 0], [.04, -.02], [.04, -.05], [0, -.05]].map(q => new THREE.Vector2(...q)), 28).rotateZ(PI / 2)], '#101113', { rough: .4 }], [tore(.024, .0016, 6, 28).rotateY(PI / 2).translate(-.0285, 0, 0), '#c62f22', { rough: .4 }]);
    if (souffle()) yield; L.push([suite(0, 2 * PI, 6).slice(1).map(a => disque(.0035, .004, 8).translate(.034, 0, 0).rotateZ(a).rotateY(PI / 2).translate(-.012, 0, 0)), INOX, { metal: 1, rough: .2 }]);
    L.push([bande(suite(-.05, .05, 4).map(a => [-.0, R * cos(a), R * sin(a)]), rondP(.0155, 9), [1, 0, 0]), '#c62f22', { rough: .6 }]); // repère du point milieu
    if (souffle()) yield; L.push([suite(0, 2 * PI, 40).slice(1).map(a => box(.003, .0022, .009, -.0145, R - .004, 0).rotateX(a)), '#3a3d42', { rough: .7 }]); // couture
    return peindre(L.map(([g, c, o]) => [g, c, { em: .2, ...o }]));
  }

  /* ---------- roues ---------- */
  function* roue() {
    const w = .2, r = RR, R = .2, L = [], tour = (pts, n = 22) => new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), n).rotateX(PI / 2);
    // pneu : bande de roulement à rainures, pavés d'épaule, flancs moulés
    const n = 48, prof = [[R - .004, -.082], [R + .012, -.0945], [R + .05, -.102], [r - .03, -.0985], [r - .013, -.091], [r - .004, -.079, 1], [r - .0012, -.062, 1], [r - .001, -.049], [r - .009, -.047], [r - .009, -.041], [r, -.039, 2], [r, -.02, 2], [r, -.018], [r - .009, -.016], [r - .009, -.01], [r, -.008], [r, .008], [r - .009, .01], [r - .009, .016], [r, .018], [r, .02, 2], [r, .039, 2], [r - .009, .041], [r - .009, .047], [r - .001, .049], [r - .0012, .062, 1], [r - .004, .079, 1], [r - .013, .091], [r - .03, .0985], [R + .053, .1], [R + .05, .102], [R + .034, .1015], [R + .03, .099], [R + .012, .0945], [R + .008, .094], [R - .004, .082]];
    if (souffle()) yield; const T = [], pt = (i, k) => { const [q, z, m] = prof[k], a = (i + (m === 1 ? 0 : z * 7)) / n * 2 * PI, c = (m === 1 && i % 3 === 0) || (m === 2 && i % 4 === 0) ? .006 : 0; return [(q - c) * cos(a), (q - c) * sin(a), z]; };
    for (let i = 0; i < n; i++) for (let k = 0; k < prof.length - 1; k++) { const a = pt(i, k), b = pt(i + 1, k), c = pt(i + 1, k + 1), d = pt(i, k + 1); if (souffle()) yield; T.push(...a, ...b, ...c, ...a, ...c, ...d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(T, 3)); L.push([g, '#17181a', { rough: .88, crease: .5, tint: 6 }]);
    const fl = []; for (let k = 0; k < 40; k += 2) if (k % 20 > 3) fl.push(box(.0022, .012, .002, 0, R + .042, .1025).rotateZ(k / 40 * 2 * PI)); L.push([fl, '#24262a', { rough: .8 }]);
    // jante : rebord poli, fût, fond noir
    if (souffle()) yield; L.push([tour([[R - .012, .074], [R - .008, .09], [R + .004, .097], [R + .006, .0935], [R - .001, .088], [R - .004, .07]].reverse(), 40), '#e2e6ea', { metal: 1, rough: .1 }], [tour([[R - .03, .036], [R - .02, .044], [R - .013, .07], [R - .011, .078]].reverse(), 36), '#d3d8dd', { metal: 1, rough: .16 }]);
    if (souffle()) yield; L.push([tour([[R - .03, .037], [R - .034, 0], [R - .036, -.05], [R - .02, -.07], [R - .008, -.09], [R + .004, -.094]].reverse()), '#1b1d20', { rough: .5, metal: .4, crease: .4 }], [tour([[R + .004, -.094], [R - .004, -.07], [R - .012, -.05], [R - .012, .06]].reverse()), '#1b1d20', { rough: .6 }]);
    // huit branches en relief, arête centrale, bord poli
    if (souffle()) yield; const br = [], ar = []; for (let k = 0; k < 8; k++) {
      if (souffle()) yield; const a = k * PI / 4, P = [], S = suite(0, 1, 5).map(t => { const d = .036 + t * (R - .064), l = .0205 - .006 * sin(t * PI) + .008 * t ** 4, z = .058 - .012 * t - .006 * sin(t * PI); return [[d, -l, z - .03], [d, -l, z - .006], [d, -l * .45, z + .004], [d, l * .45, z + .004], [d, l, z - .006], [d, l, z - .03]]; });
      for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) { const m = (j + 1) % 6, A = S[i][j], B = S[i + 1][j], C = S[i + 1][m], D = S[i][m]; if (souffle()) yield; P.push(...A, ...B, ...C, ...A, ...C, ...D); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); br.push(q.rotateZ(a)); ar.push(disque(.0042, .008, 10).translate(R - .02, 0, .054).rotateZ(a + PI / 8));
    }
    L.push([br, '#1f2125', { rough: .3, metal: .5, crease: .8, tint: 2 }], [ar, INOX, { metal: 1, rough: .2 }]);
    // moyeu, écrous, cache central, valve
    if (souffle()) yield; L.push([tour([[0, .062], [.03, .062], [.05, .058], [.056, .048], [.056, .02]].reverse(), 32), '#1f2125', { rough: .3, metal: .5 }], [tour([[0, .073], [.02, .072], [.026, .066], [.027, .06]].reverse(), 24), '#c9ced4', { metal: 1, rough: .18 }], [tour([[0, .0742], [.012, .074]].reverse(), 20), '#c62f22', { rough: .3 }]);
    if (souffle()) yield; const ec = []; for (let k = 0; k < 4; k++) { if (souffle()) yield; const a = k * PI / 2 + PI / 4; ec.push(new THREE.CylinderGeometry(.0082, .0095, .018, 6).rotateX(PI / 2).translate(.0405, 0, .066).rotateZ(a), ball(.0062, .0062, .004, .0405, 0, .0755).rotateZ(a)); } L.push([ec, '#d8dce0', { metal: 1, rough: .2 }]);
    L.push([rod([R - .03, .01, .05], [R - .045, .01, .078], .003), '#0b0c0d', { rough: .5 }], [box(.014, .03, .004, R - .034, -.05, .03), '#7e838a', { metal: .7, rough: .4 }]);
    // disque ventilé percé, tourne avec la roue
    if (souffle()) yield; L.push([tour([[.05, .012], [.128, .012], [.13, .01], [.13, .004], [.05, .004]].reverse(), 48), '#8b9096', { metal: .9, rough: .28, tint: 4 }], [tour([[.05, -.004], [.13, -.004], [.13, -.012], [.05, -.012]].reverse(), 48), '#8b9096', { metal: .9, rough: .28, tint: 4 }], [tour([[0, .034], [.045, .034], [.054, .024], [.054, .004]].reverse(), 28), '#5d6168', { metal: .7, rough: .45 }]);
    if (souffle()) yield; const tr = []; for (let k = 0; k < 24; k++) tr.push(disque(.0032, .0008, 6).translate(.076 + (k % 3) * .018, 0, .0124).rotateZ(k / 24 * 2 * PI)); L.push([tr, '#0a0b0c', { rough: 1 }]);
    const ai = []; for (let k = 0; k < 20; k++) ai.push(box(.05, .004, .008, .1, 0, 0).rotateZ(k / 20 * 2 * PI)); L.push([ai, '#4c5056', { metal: .7, rough: .5 }]);
    if (souffle()) yield; return yield* peindreG(L);
  }
  // Étrier, porte-fusée, flexible : ne tourne pas
  function* etrier() {
    const s = new THREE.Shape(); s.absarc(0, 0, .142, -.55, .55, false); s.absarc(0, 0, .088, .5, -.5, true); const c = new THREE.ExtrudeGeometry(s, { depth: .052, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, -.026).rotateZ(PI - .35);
    if (souffle()) yield; const p = a => [.115 * cos(a), .115 * sin(a)], q = [PI - .6, PI - .1].map(a => disque(.017, .008, 18).translate(...p(a), .032));
    return yield* peindreG([[c, '#c62f22', { rough: .35, metal: .2 }], [q, '#a3271c', { rough: .4 }], [[PI - .85, PI + .15].map(a => disque(.006, .07, 10).translate(...p(a), 0)), INOX, { metal: 1, rough: .3 }], [[disque(.05, .06, 24).translate(0, 0, -.055), box(.04, .2, .03, 0, .02, -.07)], '#3b3e43', { metal: .6, rough: .5 }], [tuyau(courbe3([[-.1, .06, -.03], [-.06, .12, -.09], [0, .15, -.13]], 10), .005, 6), '#0b0c0d'], [disque(.138, .003, 32).translate(0, 0, -.03), '#2a2c30', { metal: .6, rough: .6 }]]);
  }

  function* modele() {
    const S = { paint: [], noir: [], prop: [], vitre: [], pareBrise: [], lentille: [], avant: [], arriere: [], miroir: [], cache: [] };
    yield* carrosserie(S); yield* dessous(S.prop); yield* habitacle(S);
    const zR = .722;
    return {
      body: [[yield* souderG(S.paint), 'paint', { tint: 1 }], [yield* souderG(S.noir), 'accent'], [yield* peindreG(S.prop), 'prop'], [yield* peindreG(S.cache), 'prop', { head: 1 }], [yield* souderG(S.avant), 'front'], [yield* souderG(S.arriere), 'rear'], [yield* souderG(S.miroir), 'mirror'],
        [yield* souderG(S.lentille), 'lens'], [yield* souderG(S.vitre), 'glassy'], [yield* souderG(S.pareBrise), 'glassy', { head: 1 }]],
      wheel: [[(yield* roue()), 'prop']], hub: [[(yield* etrier()), 'prop']],
      steer: { parts: [[(yield* volant()), 'prop']], at: [.29, .815, COND], tilt: -.38 },
      at: [[WX, zR, 1], [WX, -zR, 1], [-WX, zR, 0], [-WX, -zR, 0]], r: RR, l: 2.1, eye: [-.3, 1.085, COND], ancrage: { x: -1.86, y: .895, z: .4, demi: .72 }, pipes: [[-2.17, .238, -.4]],
    };
  }
  return Object.assign(() => Decor.fini(modele()), { etapes: modele }); // etapes : la même chose, en rendant la main à la page
})();
