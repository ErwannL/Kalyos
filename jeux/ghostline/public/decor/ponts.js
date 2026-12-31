/* Routes qui se croisent : ponts, étages, piliers et tunnels, dans tous les mondes.
   sim.js décide des hauteurs (T.Z la route, T.sol le terrain dessous, T.croix les croisements). Ici, on ne fait que montrer :
   - preparer(T) : le même circuit vu du sol (Td), pour que le terrain, les arbres et les immeubles restent en bas ;
   - filtre : rien ne traverse une route en l'air, et les bas-côtés s'arrêtent au bord des ponts ;
   - construire : tablier, garde-corps, rampes pleines, piliers, bracons, tunnels, guirlandes de lumière.
   Rien de solide n'est ajouté dans la route : les murs restent ceux de sim.js. */
const Ponts = (() => {
  'use strict';
  const matiere = th => th === 'canyon' || th === 'boue' ? 'touge' : th; // la matière des bords de route n'existe qu'en trois versions
  const PLEIN = 2.6; // sous cette hauteur, la rampe est un mur plein ; au-dessus, un tablier sur piliers
  // cote : garde-corps à construire (les autres mondes ont déjà le leur au bord de la route) ; bande : couleurs du flanc ; lueur : ruban lumineux sous le bord
  const MONDES = {
    stade: { beton: '#8f9296', ombre: '#8b8e92', flanc: ['#b9372a', '#d8d6cf'], pile: '#a3a6a9', lueur: 0, bord: .56, bracon: '#c9ccd0' },
    tokyo: { beton: '#4c5058', ombre: '#2c2f35', flanc: ['#3d4149', '#3d4149'], pile: '#575c66', lueur: 2.4, neons: ['#ff2f7a', '#19c8e8', '#ffb347'], bord: .58, bracon: '#6a707c' },
    touge: { beton: '#6d6f70', ombre: '#46484a', flanc: ['#7b7d7c', '#6b6d6c'], pile: '#747675', lueur: .9, neons: ['#ffb765'], bord: .5, bracon: '#8f3324' },
    canyon: { beton: '#a4704e', ombre: '#6c4631', flanc: ['#b57c56', '#a06b49'], pile: '#ad7550', lueur: 0, bord: .55, bracon: '#7c4a30', cote: 'pierre' },
    boue: { beton: '#6b5138', ombre: '#42311f', flanc: ['#7a5d40', '#644a31'], pile: '#5f472f', lueur: 0, bord: .55, bracon: '#4f3a26', cote: 'bois' },
  };

  /* ---------- le circuit vu du sol, et ce qu'il y a en l'air ---------- */
  function preparer(T) {
    if (!T.croix || !T.Z) return null; const N = T.N, L = new Float32Array(N); let haut = 0; for (let i = 0; i < N; i++) { L[i] = T.Z[i] - (T.sol ? T.sol[i] : 0); if (L[i] > haut) haut = L[i]; }
    if (haut < .2) return null;
    const G = new Float64Array(N); if (T.sol) for (let i = 0; i < N; i++) G[i] = i === T.coupe || T.coupe >= 0 && i === T.coupe + 1 ? 0 : (T.sol[(i + 1) % N] - T.sol[(i + N - 1) % N]) / 2;
    const Td = Object.create(T, { Z: { value: T.sol || undefined }, G: { value: T.sol ? G : undefined }, etages: { value: null }, dessus: { value: T.Z }, enAir: { value: null, writable: true } }); // dessus : la vraie route, pour ce qui doit passer par-dessus tout
    // Le bord de la route du haut, vu du sol, peut tomber au milieu de celle du bas
    const dansBas = (x, y, z) => E.autour(x, y, T.hw + .3, i => double[i] && L[i] <= .2 && z > T.Z[i] + .3 && z < T.Z[i] + 6);
    const double = new Uint8Array(N); for (const c of T.croix) for (const p of c.C || []) for (const k of [p[0], p[1]]) for (let j = -4; j <= 4; j++) double[(k * 8 + j + N) % N] = 1; // mètres où deux passages se touchent
    // Tous les deux mètres, un nœud ; rangés par cases de 8 m
    const C = 8, cases = new Map(), cle = (a, b) => (a + 2000) * 8192 + b + 2000, leve = new Set(); for (let i = 0; i < N; i += 2) { const a = Math.floor(T.X[i] / C), b = Math.floor(T.Y[i] / C), k = cle(a, b); cases.has(k) ? cases.get(k).push(i) : cases.set(k, [i]); if (L[i] > .2 || double[i]) for (let u = -3; u < 4; u++) for (let v = -3; v < 4; v++) leve.add(cle(a + u, b + v)); }
    // Les cases à surveiller en grille : ce test passe sur chaque sommet du décor
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const k of leve) { const a = Math.floor(k / 8192) - 2000, b = k % 8192 - 2000; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const lb = b1 - b0 + 1, grille = new Uint8Array((a1 - a0 + 1) * lb); for (const k of leve) grille[(Math.floor(k / 8192) - 2000 - a0) * lb + k % 8192 - 2000 - b0] = 1;
    // Pour chaque case, entre quelles hauteurs un point peut gêner une route : le reste est écarté sans calcul
    const bas = new Float32Array(grille.length).fill(1e9), sommet = new Float32Array(grille.length).fill(-1e9); for (let i = 0; i < N; i++) { const h = L[i] > .2; if (!h && !double[i]) continue; const lo = T.Z[i] + (h ? -1.7 : .3), hi = T.Z[i] + 7, a = Math.floor(T.X[i] / C) - a0, b = Math.floor(T.Y[i] / C) - b0; for (let u = Math.max(0, a - 3); u <= Math.min(a1 - a0, a + 3); u++) for (let v = Math.max(0, b - 3); v <= Math.min(lb - 1, b + 3); v++) { const k = u * lb + v; if (lo < bas[k]) bas[k] = lo; if (hi > sommet[k]) sommet[k] = hi; } }
    const E = { T, Td, L, haut, HW: T.hw,
      peut(x, y, z) { const a = Math.floor(x / C) - a0, b = Math.floor(y / C) - b0; if (a < 0 || b < 0 || b >= lb || a > a1 - a0) return false; const k = a * lb + b; return grille[k] === 1 && z > bas[k] && z < sommet[k]; },
      boite(x0, x1, y0, y1, z0, z1) { const u1 = Math.min(a1 - a0, Math.floor(x1 / C) - a0), v1 = Math.min(lb - 1, Math.floor(y1 / C) - b0); for (let u = Math.max(0, Math.floor(x0 / C) - a0); u <= u1; u++) for (let v = Math.max(0, Math.floor(y0 / C) - b0); v <= v1; v++) { const k = u * lb + v; if (grille[k] && z1 > bas[k] && z0 < sommet[k]) return true; } return false; },
      pres(x, y) { const a = Math.floor(x / C) - a0, b = Math.floor(y / C) - b0; return a >= 0 && b >= 0 && b < lb && a <= a1 - a0 && grille[a * lb + b] === 1; },
      loin: (x, y, r) => x + r < a0 * C || y + r < b0 * C || x - r > (a1 + 1) * C || y - r > (b1 + 1) * C, // vrai si ce disque ne touche aucune case
      autour(x, y, r, f) { const R = Math.ceil(r / C), a = Math.floor(x / C), b = Math.floor(y / C); for (let u = -R; u <= R; u++) for (let v = -R; v <= R; v++) { const c = cases.get(cle(a + u, b + v)); if (c) for (const i of c) { const dx = x - T.X[i], dy = y - T.Y[i], d = dx * dx + dy * dy; if (d < r * r && f(i, d) === true) return true; } } return false; },
      // Passage le plus proche en tenant compte de la hauteur : { i, off }
      lieu(x, y, z, r) { let m = 1e9, k = -1; E.autour(x, y, r, (i, d) => { const e = z - T.Z[i], q = d + e * e * 6; if (q < m) { m = q; k = i; } }); if (k < 0) return null; const a = x - T.X[k], b = y - T.Y[k]; return { i: k, off: Math.abs(a * -T.TY[k] + b * T.TX[k]), dz: z - T.Z[k] }; },
      // Vrai si ce point gêne une route en l'air (dedans, ou juste au-dessus)
      gene: (x, y, z, m = 1.9) => E.pres(x, y) && E.autour(x, y, T.hw + m, i => L[i] > .2 && z > T.Z[i] - 1.7 && z < T.Z[i] + 7) || dansBas(x, y, z),
      // Un objet posé au sol : gardé seulement s'il ne monte pas dans une route
      garde: q => !E.pres(q.x, q.y) || !(E.gene(q.x, q.y, (q.z || 0) + .5) || E.gene(q.x, q.y, (q.z || 0) + 4 * (q.s || 1))) };
    // Mètres où rien ne doit enjamber la route en partant du sol : la route y est en l'air, ou une autre passe tout près au-dessus
    const air = Td.enAir = new Uint8Array(N); for (let i = 0; i < N; i++) if (L[i] > .2 || double[i] || i % 4 === 0 && E.pres(T.X[i], T.Y[i]) && E.autour(T.X[i], T.Y[i], T.hw * 2 + 6, j => L[j] > .2 && Math.min(Math.abs(i - j), N - Math.abs(i - j)) > 40)) for (let k = -4; k <= 4; k++) air[(i + k + N) % N] = 1;
    return E;
  }

  /* ---------- nettoyage du décor déjà bâti ---------- */
  const routier = m => /^(route|sauts|traces|ponts)$/.test(m.userData.part || '');
  function* nettoyer(grp, E, souffle) {
    const { T, L, HW } = E, marge = MONDES[T.theme || 'stade'].bord, V = new THREE.Vector3(), M = new THREE.Matrix4();
    const mauvais = (route, x, y, z) => { // y : au sens de sim.js
      if (!E.pres(x, y)) return 0; if (!route) return E.peut(x, y, z) && E.gene(x, y, z) ? 1 : 0;
      const q = E.lieu(x, y, z, HW + 9); return q && L[q.i] > .2 && q.off > HW + marge + .08 ? 1 : 0; };
    const L0 = []; grp.traverse(m => { if (m.isMesh && !m.isReflector && m.userData.part !== 'ponts' && !m.userData.ciel) L0.push(m); });
    for (const m of L0) {
      if (souffle()) yield; m.updateWorldMatrix(true, false); const g = m.geometry, p = g.attributes.position; if (!p) continue; const route = routier(m);
      if (m.isInstancedMesh) { if (m.userData.mobile) continue; if (!g.boundingSphere) g.computeBoundingSphere(); const genre = g.attributes.genre, ech1 = g.boundingSphere.radius > .6; let n = 0; const pasV = Math.max(1, Math.floor(p.count / 60)), dedans = () => { for (let v = 0; v < p.count; v += pasV) { V.fromBufferAttribute(p, v).applyMatrix4(M); if (mauvais(0, V.x, -V.z, V.y)) return true; } return false; }, e = M.elements, A = m.instanceMatrix.array, c = m.instanceColor && m.instanceColor.array; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); const x = e[12], z = e[13], y = -e[14], h = route ? 0 : 3 * e[5]; if (mauvais(route, x, y, z + .4) || !route && (mauvais(0, x, y, z + h) || ech1 && !genre && dedans())) continue; if (n !== i) { for (let k = 0; k < 16; k++) A[n * 16 + k] = A[i * 16 + k]; if (c) for (let k = 0; k < 3; k++) c[n * 3 + k] = c[i * 3 + k]; } n++; } if (n !== m.count) { m.count = n; m.instanceMatrix.needsUpdate = true; if (c) m.instanceColor.needsUpdate = true; } continue; }
      if (p.count < 3) continue; g.computeBoundingSphere(); if (g.boundingSphere.radius > 2000 && p.count < 9000) continue;
      const w = m.matrixWorld.elements, bs = g.boundingSphere, bc = bs.center, ech = m.matrixWorld.getMaxScaleOnAxis(); if (E.loin(w[0] * bc.x + w[4] * bc.y + w[8] * bc.z + w[12], -(w[2] * bc.x + w[6] * bc.y + w[10] * bc.z + w[14]), bs.radius * ech)) continue;
      const B = new Uint8Array(p.count); let un = 0; for (let i = 0; i < p.count; i++) { if (!(i & 8191) && i && souffle()) yield; const a = p.getX(i), b = p.getY(i), c = p.getZ(i), x = w[0] * a + w[4] * b + w[8] * c + w[12], z = w[1] * a + w[5] * b + w[9] * c + w[13], y = -(w[2] * a + w[6] * b + w[10] * c + w[14]); if (mauvais(route, x, y, z)) { B[i] = 1; un++; } } 
      // Un grand triangle peut couper la route sans y avoir un seul sommet
      const petit = bs.radius * ech < .8, P3 = [0, 1, 2].map(() => new THREE.Vector3()), traverse = (a, b, c) => { [a, b, c].forEach((q, k) => P3[k].fromBufferAttribute(p, q).applyMatrix4(m.matrixWorld)); const [A, D, F] = P3; if (!E.boite(Math.min(A.x, D.x, F.x), Math.max(A.x, D.x, F.x), -Math.max(A.z, D.z, F.z), -Math.min(A.z, D.z, F.z), Math.min(A.y, D.y, F.y), Math.max(A.y, D.y, F.y))) return false; const l = Math.max(P3[0].distanceTo(P3[1]), P3[1].distanceTo(P3[2]), P3[2].distanceTo(P3[0])); if (l < 1.6 || l > 200) return false; const n = Math.min(60, Math.ceil(l / 1.1)); for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) { const w = n - u - v; if (mauvais(0, (P3[0].x * u + P3[1].x * v + P3[2].x * w) / n, -(P3[0].z * u + P3[1].z * v + P3[2].z * w) / n, (P3[0].y * u + P3[1].y * v + P3[2].y * w) / n)) return true; } return false; };
      const I = g.index ? g.index.array : null, t = I ? I.length : p.count, K = []; for (let i = 0; i < t; i += 3) { const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2; if (B[a] | B[b] | B[c]) { un++; continue; } if (!(i % 24576) && i && souffle()) yield; if (!route && !petit && traverse(a, b, c)) { un++; continue; } K.push(a, b, c); } if (!un) continue;
      g.setIndex(new THREE.BufferAttribute(p.count > 65535 ? new Uint32Array(K) : new Uint16Array(K), 1));
    }
  }

  /* ---------- construction ---------- */
  function* construire(ctx, E, souffle) {
    const { T, L, HW } = E, th = T.theme || 'stade', C = MONDES[th], { lin, ground, box, level } = ctx, N = T.N, mat = RouteKit.brute(matiere(th)), CH = RouteKit.Chantier(ctx, 10), n0 = ctx.grp.children.length;
    const beton = lin(C.beton), ombre = lin(C.ombre), flanc = C.flanc.map(lin), pile = lin(C.pile), leve = (i, h = .2) => L[(i % N + N) % N] > h, B = C.bord, q3 = level() > 1;
    // épaisseur du tablier sous la route : pleine jusqu'au sol sur les rampes basses
    const h = u => { const a = Math.floor(u) % N, b = (a + 1) % N, f = u - Math.floor(u); return L[a] + (a === T.coupe ? 0 : (L[b] - L[a]) * f); }, sous = u => { const v = h(u); return v < PLEIN ? v + .5 : 1.15; };
    for (const s of [1, -1]) {
      if (souffle()) yield;
      // dessus du bord, flanc, puis dessous jusqu'au milieu. dy fait descendre le bas du flanc jusqu'au terrain
      CH.profil([[-.02, -.015], [B, -.015], [B + .06, -.12], [B + .06, -.62]], { nom: 'tablier', cote: s, pas: 2, si: i => leve(i), col: (i, k) => k === 2 ? flanc[Math.floor(i / 8) % 2] : beton, aux: [0, 0, .85, 0] });
      CH.profil([[B + .06, -.62], [B - .02, -.7], [B - .02, -1]], { nom: 'tablier', cote: s, pas: 2, si: i => leve(i), col: () => beton, aux: [0, 0, .92, 0], dy: (u, k) => k === 2 ? 1 - Math.max(.75, sous(u)) : 0 });
      CH.profil([[B - .02, -1.15], [-HW * .55, -1.3], [-HW, -1.3]], { nom: 'tablier', cote: s, pas: 2, si: i => leve(i, PLEIN - .3), col: () => ombre, aux: [0, 0, .95, 0] });
      if (C.neons) CH.profil(RouteKit.tube(B + .1, -.72, .045, 5), { nom: 'lueur', cote: s, pas: 2, doux: 1, si: i => leve(i, 1.2) && (th !== 'touge' || i % 12 < 3), col: i => lin(C.neons[Math.floor(i / 48) % C.neons.length]), aux: [C.lueur, 0, .4, 0] });
      if (C.cote) garde(CH, C, s, leve, lin, C.cote);
    }
    yield* piliers(ctx, E, CH, C, { pile, bracon: lin(C.bracon), beton }, souffle);
    for (const c of T.croix) if (c.tunnel) { if (souffle()) yield; tunnel(ctx, E, CH, c, C, lin); }
    CH.livre(mat, { tablier: { cast: true }, piles: { cast: true }, garde: { cast: true }, tunnel: { cast: true } });
    if (q3 && th === 'stade') fanions(ctx, E);
    for (const m of ctx.grp.children.slice(n0)) m.userData.part = 'ponts';
  }
  // Garde-corps des mondes qui n'ont pas de muret : pierre du canyon, rondins de la forêt
  function garde(CH, C, s, leve, lin, genre) {
    const si = i => leve(i), c = (genre === 'bois' ? ['#7c5c3c', '#6b4e32', '#8a6846'] : ['#b98460', '#a77250', '#c39069']).map(lin);
    if (genre === 'pierre') { CH.profil([[.08, 0], [.1, .74], [.16, .8], [.46, .8], [.5, .74], [.52, 0]], { nom: 'garde', cote: s, pas: 1, si, col: (i, k) => c[(Math.floor(i / 2) * 7 + k) % 3], aux: [0, 0, .95, 0] }); return; }
    const t = RouteKit.tube; for (const y of [.42, .86]) CH.profil(t(.24, y, .1, 6), { nom: 'garde', cote: s, pas: 2, doux: 1, si, col: i => c[(Math.floor(i / 6) + (y > .5 ? 1 : 0)) % 3], aux: [0, 0, .95, 0] });
    const p = Decor.tint([[new THREE.CylinderGeometry(.11, .13, 1.15, 7).translate(0, .52, .36), '#6b4e32', { rough: .95 }]]); for (let i = 1; i < CH.N; i += 4) if (si(i)) CH.pose(p, i, s * CH.HW, s, { nom: 'garde' });
  }
  /* Piliers : sous le tablier quand rien ne passe dessous, sinon de part et d'autre, avec un bracon vers chaque étage.
     Une spirale se retrouve ainsi dans une couronne de colonnes qui porte tous ses tours. */
  function* piliers(ctx, E, CH, C, K, souffle) {
    const { T, L, HW } = E, N = T.N, faits = [], libre = (x, y, bas, haut, m) => !E.autour(x, y, HW + m + 1, (i, d) => T.Z[i] > bas - 6 && T.Z[i] < haut - 2.4 && d < (HW + m) ** 2 + 1), th = T.theme || 'stade';
    const rangs = []; for (let i = 0; i < N; i += 2) if (L[i] > PLEIN) rangs.push(i); rangs.sort((a, b) => T.Z[b] - T.Z[a]); // le plus haut d'abord : sa colonne sert aux étages du dessous
    const sommet = (x, y, z, r, z0) => { faits.push([x, y, z]); colonne(ctx, x, y, z0, z, r, C, th, faits.L ||= []); };
    const pris = new Int8Array(N), PAS = th === 'boue' ? 12 : 18;
    for (const i of rangs) {
      if (pris[i]) continue; if (souffle()) yield; const p = q => { const a = CH.place(i, q); return a; }, haut = T.Z[i] - 1.2; let ok = 0;
      const deja = [1, -1].map(s => { const a = p(s * (HW + 1.35)); return faits.find(f => (f[0] - a.x) ** 2 + (f[1] - a.y) ** 2 < 4 && f[2] > haut); });
      const sous = [1, -1].map(s => p(s * (HW - 1.6))), centre = E.T.croix.length > 0 && [p(0), ...sous].some(a => !libre(a.x, a.y, ctx.ground(a.x, a.y), T.Z[i], .9)); // chaque colonne se vérifie : l'axe peut être dégagé et la colonne tomber dans la route du dessous
      if (!centre) { for (const s of [1, -1]) { const a = p(s * (HW - 1.6)); sommet(a.x, a.y, haut, .55, ctx.ground(a.x, a.y)); } ok = 1; CH.profil([[.2, -1.1], [.2, -1.95], [-HW, -1.95]], { nom: 'piles', cote: 1, si: j => j === i || j === (i + 1) % N, col: () => K.beton, aux: [0, 0, .9, 0] }); CH.profil([[.2, -1.1], [.2, -1.95], [-HW, -1.95]], { nom: 'piles', cote: -1, si: j => j === i || j === (i + 1) % N, col: () => K.beton, aux: [0, 0, .9, 0] }); }
      else for (const [k, s] of [1, -1].entries()) { const a = p(s * (HW + 1.35)), z0 = ctx.ground(a.x, a.y); if (deja[k]) { ok = 1; bracon(ctx, CH, i, s, HW, K); continue; } if (!libre(a.x, a.y, z0, T.Z[i], .75) || E.gene(a.x, a.y, T.Z[i] + 3, .7)) continue; sommet(a.x, a.y, T.Z[i] + (th === 'boue' ? 1.3 : .2), .6, z0); bracon(ctx, CH, i, s, HW, K); ok = 1; }
      const v = ok ? PAS : 4; for (let j = -v + 1; j < v; j++) pris[(i + j + N) % N] = 1;
    }
    poserColonnes(ctx, faits.L || [], C, th); if (typeof Regard !== 'undefined' && Regard.colonnes) Regard.colonnes.set(T.source || T, (faits.L || []).map(q => ({ x: q.x, y: q.y, r: q.s * 1.1, bas: q.z, haut: q.z + q.sy }))); // la caméra les contourne
  }
  const colonne = (ctx, x, y, z0, z1, r, C, th, L) => { if (z1 - z0 > .8) L.push({ x, y, z: z0 - .6, h: 0, s: r, sy: z1 - z0 + .6, c: ctx.lin(C.pile) }); };
  // Une colonne : fût d'un mètre de haut étiré (sy), pied et chapiteau à part
  function poserColonnes(ctx, L, C, th) {
    if (!L.length) return; const m = RouteKit.brute(matiere(th)), n = th === 'boue' ? 7 : th === 'canyon' ? 8 : 14, g = new THREE.CylinderGeometry(th === 'boue' ? .62 : 1, th === 'boue' ? .75 : 1.06, 1, n, 1, true).translate(0, .5, 0), f = Decor.tint([[g, '#ffffff', { rough: .9, tint: 1 }]]); ctx.many(f, m, L, { cast: 1, recv: 1 });
    const pied = Decor.tint([[new THREE.CylinderGeometry(1.35, 1.6, .7, n).translate(0, .35, 0), '#ffffff', { rough: .95, tint: 1 }]]); ctx.many(pied, m, L.map(q => ({ ...q, z: q.z + .25 - .35 * Math.min(1, q.s), sy: 1 })), { cast: 1, recv: 1 });
    if (C.neons && th === 'tokyo') { const an = Decor.tint([[new THREE.CylinderGeometry(1.05, 1.05, .16, n, 1, true), '#ffffff', { tint: 1, em: 2.2 }]]), A = []; for (const q of L) for (let z = 3; z < q.sy - 1; z += 8.4) A.push({ ...q, z: q.z + z, sy: 1, c: ctx.lin(C.neons[Math.round(z / 8.4) % 3]) }); if (A.length) ctx.many(an, m, A, {}); }
  }
  function bracon(ctx, CH, i, s, HW, K) { const b = Decor.tint([[ctx.box(.5, .7, 1.7, 0, -.95, .55), '#ffffff', { rough: .8, tint: 1 }], [ctx.box(.34, .34, 2.2, 0, 0, 0).rotateX(.55).translate(0, -1.75, .35), '#ffffff', { rough: .7, tint: 1 }]]); CH.pose(b, i, s * HW, s, { nom: 'piles', c: K.bracon }); }

  /* Tunnel : la route du bas passe dans une galerie éclairée, sous celle du haut. */
  function tunnel(ctx, E, CH, c, C, lin) {
    const { T, HW } = E, N = T.N, bas = c.bas, demi = Math.min(60, Math.round((HW + 7) / Math.max(.35, Math.abs(T.TX[c.a] * T.TY[c.b] - T.TY[c.a] * T.TX[c.b])))), dans = i => { let d = Math.abs(i - bas); d = Math.min(d, N - d); return d <= demi; }, H = Math.min(6, c.vide - 1.5), b = lin(C.beton), o = lin(C.ombre), clair = lin('#d9d5c8'), lum = lin('#ffe2ae');
    for (const s of [1, -1]) {
      CH.profil([[.66, 0], [.66, 1.5]], { nom: 'tunnel', cote: s, pas: 2, si: dans, col: () => o, aux: [0, 0, .8, 0] });
      CH.profil([[.66, 1.5], [.66, H - 1], [.1, H - .15], [-1.2, H], [-HW, H]], { nom: 'tunnel', cote: s, pas: 2, si: dans, col: (i, k) => k ? b : clair, aux: [0, 0, .6, 0] });
      CH.profil([[-HW, H + .45], [1.05, H + .45], [1.35, H + .1], [1.35, -.3]], { nom: 'tunnel', cote: -s, pas: 2, si: dans, col: () => b, aux: [0, 0, .9, 0] });
      CH.profil([[-1.5, H - .06], [-1.5, H - .14], [-1.8, H - .14], [-1.8, H - .06]], { nom: 'tunnel', cote: s, pas: 1, si: i => dans(i) && i % 6 < 3, col: () => lum, aux: [3.2, 0, .5, 0] });
      // portails : un cadre épais à chaque bouche
      for (const [d, x] of [[-demi, -.3], [demi, .3]]) { const g = Decor.tint([[[ctx.box(.9, H + 1.2, .75, 0, (H + 1.2) / 2 - .3, 1.05), ctx.box(.9, 1.2, HW + .7, 0, H + .55, -HW / 2 + .3)], '#ffffff', { tint: 1, rough: .85 }], [ctx.box(.1, .3, HW - .2, x * 1.7, H + .6, -HW / 2), '#ffd23a', { rough: .5, em: .5 }]]); CH.pose(g, bas + d, s * HW, s, { nom: 'tunnel', c: b }); }
    }
  }
  // Petits drapeaux le long des ponts du stade
  function fanions(ctx, E) {
    const { T, L, HW } = E, F = [], P = [], cols = ['#e8261c', '#ffffff', '#ffc814', '#1f6fb4'].map(ctx.lin); let n = 0;
    for (let i = 0; i < T.N; i += 10) if (L[i] > 3) for (const s of [1, -1]) { const a = ctx.at(i, s * (HW + .34)); P.push({ x: a.x, y: a.y, z: T.Z[i] + 1, h: a.h }); F.push({ x: a.x, y: a.y, z: T.Z[i] + 1, h: a.h + .4, c: cols[n++ % 4] }); }
    if (!P.length) return; ctx.many(Decor.tint([[new THREE.CylinderGeometry(.025, .03, 1.7, 6).translate(0, .85, 0), '#d5d9dc', { rough: .4, metal: .6 }]]), RouteKit.brute('stade'), P, {});
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.68, 0, 0, 1.12, 0, .85, 1.4, .05, 0, 1.68, -.01, .85, 1.4, .04, 0, 1.12, -.01], 3)); ctx.many(Decor.tint([[v, '#ffffff', { tint: 1, rough: .7, wind: .05 }]]), Decor.matter({ side: THREE.DoubleSide }), F, {});
  }
  return { preparer, nettoyer, construire, MONDES };
})();
