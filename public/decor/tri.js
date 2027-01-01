/* Ce que le relief et les immeubles cachent (qualités 2 et 3). Autour de la caméra, pour 512 directions et 9 distances : la pente au-dessous de laquelle on ne voit rien.
   Un objet dont la sphère entière passe sous cette pente, dans toutes ses directions, n'est pas dessiné. Tout est arrondi du côté prudent. */
const Masque = (() => {
  'use strict';
  const PARALLAXE = 1.1; // mètres parcourus au plus avant le prochain tri
  const NB = 512, AN = [16, 26, 40, 60, 85, 120, 170, 240, 340], NA = AN.length, TAU = Math.PI * 2, PASB = TAU / NB;
  // Vrai si la sphère (x, z, rayon r), dont le sommet est à `top`, est entièrement cachée
  function cache(v, x, z, r, top) {
    const T = v.masque; if (!T) return false; const { p } = v, dx = x - p.x, dz = z - p.z, D = Math.sqrt(dx * dx + dz * dz), n = D - r - 1; if (n < AN[0]) return false; let k = NA - 1; while (AN[k] > n) k--;
    const s = (top - p.y + .4) / (top > p.y ? n : D + r), a = Math.atan2(dz, dx), e = Math.asin(Math.min(1, r / D)) + 1.2 / D; for (let i = Math.floor((a - e) / PASB), f = Math.floor((a + e) / PASB); i <= f; i++) if (T[(i % NB + NB) % NB * NA + k] < s) return false; return true;
  }
  // sol(x, z) : altitude du terrain (repère de three), ou null ; blocs : immeubles { x, y, h, w, d, H }
  const creer = function (sol, blocs) {
    const PAS = 6, G = new Map(), haut = (i, j) => { const k = i * 65536 + j; let v = G.get(k); if (v === undefined) { v = sol(i * PAS, j * PAS); if (!(v > -1e4)) v = -1e4; if (G.size > 200000) G.clear(); G.set(k, v); } return v; };
    const B = (blocs || []).filter(b => b.H > 9 && b.w > 5 && b.d > 5).map(b => { const c = Math.cos(b.h), s = Math.sin(b.h), e = /gradins|courbe/.test(b.st) ? [.4, .5] : [.44, .82], u = b.w * e[0], v = b.d * e[0]; return { x: b.x, z: -b.y, top: b.H * e[1], R: Math.hypot(b.w, b.d) / 2, P: [[u, v], [u, -v], [-u, v], [-u, -v]].map(([p, q]) => [b.x + c * p - s * q, -(b.y + s * p + c * q)]) }; });
    // v : { p, q, f } ; remplit v.masque
    const reserve = [], d = new THREE.Vector3(), rayons = new Float64Array(80); let nr = 0; for (let t = 9; t < 335; t *= 1.09) rayons[nr++] = t;
    function calculer(v, cam, rangVue) { // un tableau par caméra, gardé d'une image à l'autre
      const T = v.masque = reserve[rangVue] ||= new Float32Array(NB * NA); T.fill(-1e3); const { p } = v; cam.getWorldDirection(d); const a0 = Math.atan2(d.z, d.x), demi = Math.min(Math.PI, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .35);
      if (Math.abs(d.y) > .5) { v.masque = null; return; } // vue plongeante : rien à cacher
      if (sol) for (let i = -Math.ceil(demi / PASB); i <= demi / PASB; i++) { const b = Math.floor((a0 + i * PASB) / PASB), a = (b + .5) * PASB, co = Math.cos(a), si = Math.sin(a), o = (b % NB + NB) % NB * NA; let k = 0; for (let j = 0; j < nr; j++) {
        const t = rayons[j], x = (p.x + co * t) / PAS, z = (p.z + si * t) / PAS, u = Math.floor(x), w = Math.floor(z), s = (Math.min(haut(u, w), haut(u + 1, w), haut(u, w + 1), haut(u + 1, w + 1)) - 1.2 - p.y) / t; while (AN[k] < t + 4) k++; if (s > T[o + k]) T[o + k] = s; } }
      for (const b of B) {
        const dx = b.x - p.x, dz = b.z - p.z, D = Math.sqrt(dx * dx + dz * dz); if (D > 330 || D < b.R + 2 || dx * d.x + dz * d.z < -b.R) continue; const c = Math.atan2(dz, dx); let g = 0, h = 0, f = 0;
        for (let j = 0; j < 4; j++) { const x = b.P[j][0], z = b.P[j][1]; let a = Math.atan2(z - p.z, x - p.x) - c; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; const l = Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2), e = PARALLAXE / l; if (a + e < g) g = a + e; if (a - e > h) h = a - e; if (l > f) f = l; } // coins rognés : ce qui va sortir de derrière l'immeuble est déjà dessiné
        let k = 0; while (k < NA && AN[k] < f) k++; if (k === NA) continue; const s = (b.top - p.y - 1) / f; for (let i = Math.ceil((c + g) / PASB); i + 1 <= (c + h) / PASB; i++) { const o = (i % NB + NB) % NB * NA + k; if (s > T[o]) T[o] = s; }
      }
      for (let o = 0; o < T.length; o += NA) for (let k = 1; k < NA; k++) if (T[o + k - 1] > T[o + k]) T[o + k] = T[o + k - 1];
    }
    return { calculer, cache };
  };
  creer.cache = cache; return creer;
})();

/* Tri des instances : seules celles que les caméras voient partent à la carte graphique.
   Concerne les gros lots immobiles et sans ombre. Un lot qu'un décor se met à bouger (setMatrixAt) quitte le tri tout seul. */
const Tri = (() => {
  'use strict';
  const MARGE = .17, S = new THREE.Vector3(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), M = new THREE.Matrix4();
  const instancies = g => Object.values(g.attributes).filter(a => a.isInstancedBufferAttribute);

  return function (grp, brume = 1e9, fin = 0, masque = null) { // brume : distance où tout ce qui y est sensible a disparu ; fin : taille apparente minimale (qualités 0 et 1), 0 = comme aux qualités hautes
    let plus = null; // tranches et doublures des qualités 2 et 3
    const PROCHE = 16; /* mètres : rien ne s'éclaircit plus près */ const PORTEE = fin ? 2 / fin : 270, PAS = fin ? 6 : 1.2, PLUS = fin ? 2 : 0;
    const lots = [], usage = new Map(); let vues = [], finesse = 1, total = 0; const DENSE = fin > .01 ? 20 : 34; // végétation lointaine : pleine densité jusqu'à DENSE fois le rayon d'un pied, puis de plus en plus claire
    grp.traverse(m => { if (m.geometry) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1); });
    grp.traverse(m => {
      if (!m.isInstancedMesh || m.castShadow || m.count < (fin ? 2 : 12) || m.userData.mobile || m.instanceMatrix.usage === THREE.DynamicDrawUsage) return;
      const g = m.geometry, extra = instancies(g), sommets = g.index ? g.index.count : g.attributes.position.count; if ((!fin && sommets / 3 * m.count < 12000) || (extra.length && usage.get(g) > 1) || extra.some(a => a.usage === THREE.DynamicDrawUsage)) return;
      if (!g.boundingSphere) g.computeBoundingSphere(); const n = m.userData.full || m.count, b = g.boundingSphere, sph = new Float32Array(n * 4);
      const listes = [m.instanceMatrix, m.instanceColor, ...extra].filter(Boolean).map(a => ({ a, src: a.array.slice(), k: a.itemSize }));
      for (let i = 0; i < n; i++) { M.fromArray(listes[0].src, i * 16); M.decompose(V, Q, S); V.copy(b.center).applyMatrix4(M); sph.set([V.x, V.y, V.z, b.radius * Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) + (m.userData.debord || 1.5) + PLUS], i * 4); }
      const part = (() => { let q = m; while (q.parent && q.parent !== grp) q = q.parent; return q.userData.part || m.userData.part; })(), lot = { m, n, tri: sommets / 3, clair: fin && n > 60 && /^(flore|horizon|decor|terrain|moments|ciel|boue)$/.test(part) ? Float32Array.from({ length: n }, (_, i) => DENSE / (.12 + .88 * (i * .6180339887 % 1))) : null, max: m.material.fog === false ? 1e9 : brume, bord: (m.userData.debord || 1.5) + PLUS, lim: m.count, mur: m.userData.mur ? Float32Array.from({ length: n * 2 }, (_, i) => { const o = (i >> 1) * 16, A = listes[0].src, l = Math.hypot(A[o + 8], A[o + 10]); return m.userData.mur.includes(A[o + 3]) || !l ? 0 : A[o + 8 + (i & 1) * 2] / l; }) : null, sph, listes, vus: new Int32Array(n).fill(-1), nb: -1 }; lots.push(lot); m.userData.tri = lot; jumeau(lot, sommets / 3);
      m.setMatrixAt = function (i, mat) { sortir(lot); this.setMatrixAt(i, mat); };
    });
    // Qualités 0 et 1 : au-delà de `loin` mètres, un modèle bien plus simple prend le relais (un appel de plus, beaucoup de triangles en moins)
    function jumeau(lot, t) {
      if (t < 44 || t * lot.n < 14000 || typeof Allege === 'undefined' || lot.m.material.transparent || lot.m.material.alphaTest || lot.m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return; const { m, n } = lot, loin = !fin ? 60 : fin > .01 ? 34 : 60, k = fin || .0009; let e = 0; for (let i = 0; i < n; i++) { M.fromArray(lot.listes[0].src, i * 16); e = Math.max(e, M.getMaxScaleOnAxis()); }
      const second = lot.f, loinB = second ? loin * 2.8 : loin, tA = second ? lot.triF : t, g = Allege.simplifier(m.geometry, loinB * k * .9 / (e || 1)), tB = (g.index ? g.index.count : g.attributes.position.count) / 3; if (second && (tB > tA * .6 || (tA - tB) * n < 160000 || fin > .01)) return; if (!second && ((g.index ? g.index.count : g.attributes.position.count) / 3 > t * .6 || (t - (g.index ? g.index.count : g.attributes.position.count) / 3) * n < 45000)) return;
      const q = new THREE.BufferGeometry(); for (const k in g.attributes) if (!m.geometry.attributes[k] || !m.geometry.attributes[k].isInstancedBufferAttribute) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); const f = new THREE.InstancedMesh(q, m.material, 1), L = [], copie = a => { const b = new a.constructor(a.array.slice(), a.itemSize, a.normalized); b.usage = a.usage; L.push(b); return b; };
      f.instanceMatrix = copie(m.instanceMatrix); if (m.instanceColor) f.instanceColor = copie(m.instanceColor); for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; if (a.isInstancedBufferAttribute) q.setAttribute(k, copie(a)); } f.instanceMatrix.usage = THREE.StaticDrawUsage;
      f.frustumCulled = false; f.receiveShadow = m.receiveShadow; f.renderOrder = m.renderOrder; f.name = (m.name || '') + ' loin'; f.userData = { part: m.userData.part, reflet: m.userData.reflet, mobile: true }; f.count = 0; f.matrixAutoUpdate = false; f.matrix.copy(m.matrix); (m.parent || grp).add(f); const doublure = { f, tri: tB, L, vus: new Int32Array(n).fill(-1), k: 0, change: false, d2: loinB * loinB }; if (second) { lot.loins.push(doublure); return; }
      lot.f = f; lot.triF = tB; lot.loins = [doublure]; jumeau(lot, t); // les plus lourds ont droit à une troisième version, pour le fond
    }
    function sortir(lot) { const { m } = lot, i = lots.indexOf(lot); if (i < 0) return; if (lot.f) for (const { f } of lot.loins) { f.count = 0; f.visible = false; } lots.splice(i, 1); delete m.setMatrixAt; delete m.userData.tri; for (const l of lot.listes) { l.a.array.set(l.src); l.a.updateRange.count = -1; l.a.needsUpdate = true; } m.count = lot.lim; }

    // Pour chaque caméra : les deux plans de côté, un peu écartés, et leur image dans le miroir de la route
    function plans(cam) {
      const a = Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect * (cam.view && cam.view.enabled ? 1.7 : 1)) + MARGE), p = cam.position, L = [];
      for (const s of [1, -1]) { const v = new THREE.Vector3(s * Math.cos(a), 0, -Math.sin(a)).applyQuaternion(cam.quaternion); L.push([v.x, v.y, v.z, -(v.x * p.x + v.y * p.y + v.z * p.z)]); }
      return { p: p.clone(), q: cam.quaternion.clone(), f: cam.fov * cam.aspect, L };
    }
    // Copie les exemplaires retenus dans les tableaux envoyés à la carte. V : rang x 8 + taille (7 = entière, moins = il s'efface au bout de sa portée ; listes[0] est la matrice)
    function envoyer(l, L, V, k) { for (let p = 0; p < L.length; p++) { const a = L[p].a || L[p], { src, k: t } = l.listes[p], d = a.array; for (let i = 0; i < k; i++) { const q = V[i], u = (q >> 3) * t, w = i * t; for (let j = 0; j < t; j++) d[w + j] = src[u + j]; if (!p && (q & 7) < 7) { const e = ((q & 7) + 1) / 8; for (let j = 0; j < 11; j++) if (j % 4 < 3) d[w + j] *= e; } /* la dernière ligne sert parfois à ranger des réglages */ } a.updateRange.count = Math.max(1, k * t); a.needsUpdate = true; } }
    const bouge = (v, c) => v.p.distanceToSquared(c.position) > PAS || Math.abs(v.q.dot(c.quaternion)) < .9996 || Math.abs(v.f - c.fov * c.aspect) > 3;
    return {
      lots, limite(m, n) { const l = m.userData.tri; if (!l || typeof l !== 'object') return false; l.lim = n; vues = []; return true; },
      get total() { return total; }, // triangles envoyés par les lots triés
      get plus() { return plus; }, brancher(x) { plus = x; vues = []; },
      // f : finesse (1 = normale, moins = on allège plus près), voir world.js
      maj(cams, miroir, f = 1) {
        if (vues.length === cams.length && Math.abs(f - finesse) < .03 && !cams.some((c, i) => bouge(vues[i], c))) { if (plus) plus.maj(vues, false, miroir); return null; } vues = cams.map(plans); if (masque) for (let i = 0; i < vues.length; i++) masque.calculer(vues[i], cams[i], i); finesse = f; total = 0;
        for (const l of lots) {
          const { sph, vus } = l; let k = 0, change = false; const F = l.loins; if (F) for (const q of F) { q.k = 0; q.change = false; }
          for (let i = 0; i < l.lim; i++) {
            const o = i * 4, x = sph[o], y = sph[o + 1], z = sph[o + 2], r = -sph[o + 3]; let ok = false, dm = 1e12; const vrai = -r - l.bord, portee = Math.min(l.max + vrai, vrai * PORTEE * f, l.clair ? Math.max(PROCHE, vrai * l.clair[i] * f) : 1e9), fondu = portee < l.max, p2 = portee * portee; // plus loin, il ferait moins de deux points à l'écran
            for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1], q2 = (p.x - x) ** 2 + (p.z - z) ** 2; if (q2 > p2) continue; if (l.mur && q2 > 100) { const e = l.mur[i * 2] * (p.x - x) + l.mur[i * 2 + 1] * (p.z - z); if (e < 0 && e * e > q2 * .12) continue; } /* mur vu de dos */ if (q2 < dm) dm = q2; if ((a[0] * x + a[1] * y + a[2] * z + a[3] > r && b[0] * x + b[1] * y + b[2] * z + b[3] > r) || (miroir && a[0] * x - a[1] * y + a[2] * z + a[3] > r && b[0] * x - b[1] * y + b[2] * z + b[3] > r)) { if (masque && masque.cache(vues[v], x, z, -r, y - r)) continue; ok = true; break; } }
            if (!ok) continue; const c = i * 8 + (fondu && dm > p2 * .64 ? Math.max(0, Math.min(7, (1 - Math.sqrt(dm / p2)) * 40 | 0)) : 7); if (F && dm > F[0].d2 * f * f) { const q = F[1] && dm > F[1].d2 * f * f ? F[1] : F[0]; if (q.vus[q.k] !== c) { q.vus[q.k] = c; q.change = true; } q.k++; } else { if (vus[k] !== c) { vus[k] = c; change = true; } k++; }
          }
          if (change) envoyer(l, l.listes, vus, k); l.m.count = k; l.m.userData.vide = !k; if (F) for (const q of F) { if (q.change) envoyer(l, q.L, q.vus, q.k); q.f.count = q.k; q.f.visible = q.k > 0; total += q.k * q.tri; } total += k * l.tri;
        }
        if (plus) plus.maj(vues, true, miroir); return vues;
      },
    };
  };
})();

/* Allègement pour les téléphones et les machines modestes (qualités 0 et 1). Jamais appelé aux qualités 2 et 3.
   1. simplification : les sommets trop proches pour être distingués depuis la route sont réunis (tolérance = distance à la route x k) ;
   2. fusion : les pièces immobiles d'une même matière partent en un seul appel. Le lot est rangé par cases de terrain et par
      taille de pièce : seules les cases dans le champ, et les pièces qui font plus de quelques points à l'écran, sont dessinées ;
   3. ombres : toutes les pièces fixes proches de la route forment un seul maillage, dessiné uniquement dans la carte d'ombre. */
const AtelierAllege = () => { // fonction autonome : son texte part aussi dans l'atelier (voir kit.js)
  'use strict';
  const PAGE = typeof document !== 'undefined', RIEN = PAGE ? THREE.Object3D.prototype.onBeforeRender : null, APRES = PAGE ? THREE.Object3D.prototype.onAfterRender : null, CONNUS = /^(position|normal|color|aux|lim|wind|uv|uv2)$/, V = new THREE.Vector3(), M = new THREE.Matrix4(), S = new THREE.Vector3(), Q = new THREE.Quaternion();
  // Matières dont le shader ne dépend pas du repère de l'objet : leurs exemplaires peuvent être écrits directement dans le monde
  const SURES = /^(matter|ciel-vivante|tribune-structure|canyon\{|rue|clairLune)/;
  const TAILLES = [.3, 1, 4, 1e9]; // classes de taille des pièces, en mètres
  const vide = new THREE.BufferGeometry(); vide.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)); vide.setIndex([]); vide.boundingSphere = new THREE.Sphere(new THREE.Vector3(), .001);

  /* ---------- distance à la route, sur une grille ---------- */
  function champ(T) {
    const C = 8, m = 160, [x0, y0, x1, y1] = T.box, bx = x0 - m, by = y0 - m, W = Math.ceil((x1 - x0 + 2 * m) / C), H = Math.ceil((y1 - y0 + 2 * m) / C), D = new Float32Array(W * H).fill(1e4), A = new Float32Array(W * H).fill(-1e4), d2 = C * Math.SQRT2;
    for (let i = 0; i < T.N; i++) { const a = (T.X[i] - bx) / C | 0, b = (T.Y[i] - by) / C | 0; D[b * W + a] = 0; for (let v = Math.max(0, b - 2); v <= Math.min(H - 1, b + 2); v++) for (let u = Math.max(0, a - 2); u <= Math.min(W - 1, a + 2); u++) A[v * W + u] = Math.max(A[v * W + u], T.Z ? T.Z[i] : 0); }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i; let d = D[o]; if (i) d = Math.min(d, D[o - 1] + C); if (j) { d = Math.min(d, D[o - W] + C); if (i) d = Math.min(d, D[o - W - 1] + d2); if (i < W - 1) d = Math.min(d, D[o - W + 1] + d2); } D[o] = d; }
    for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const o = j * W + i; let d = D[o]; if (i < W - 1) d = Math.min(d, D[o + 1] + C); if (j < H - 1) { d = Math.min(d, D[o + W] + C); if (i < W - 1) d = Math.min(d, D[o + W + 1] + d2); if (i) d = Math.min(d, D[o + W - 1] + d2); } D[o] = d; }
    const f = (x, z) => { const u = (x - bx) / C, v = (-z - by) / C, i = u < 0 ? 0 : u >= W ? W - 1 : u | 0, j = v < 0 ? 0 : v >= H ? H - 1 : v | 0; const r = D[j * W + i] - C, dx = u < 0 ? -u : u > W ? u - W : 0, dy = v < 0 ? -v : v > H ? v - H : 0; return (r > 0 ? r : 0) + (dx || dy ? Math.sqrt(dx * dx + dy * dy) * C : 0); };
    f.haut = (x, z) => { const i = (x - bx) / C | 0, j = (-z - by) / C | 0; return i < 0 || j < 0 || i >= W || j >= H ? -1e4 : A[j * W + i]; }; // altitude de la route autour d'ici
    return f;
  }

  /* ---------- table de hachage à adresses ouvertes : (a, b, c, d) entiers -> numéro ---------- */
  function table(n) { // s'agrandit au besoin
    let t = 1024; while (t < n * 1.6) t *= 2; let idx = new Int32Array(t).fill(-1), K = new Int32Array(n * 4 + 4), m = t - 1, nb = 0;
    const melange = (a, b, c, d) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 50331653); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return h ^ h >>> 13; };
    function grandir() { t *= 2; m = t - 1; idx = new Int32Array(t).fill(-1); const k = new Int32Array(K.length * 2); k.set(K); K = k; for (let e = 0; e < nb; e++) { let i = melange(K[e * 4], K[e * 4 + 1], K[e * 4 + 2], K[e * 4 + 3]) & m; while (idx[i] >= 0) i = (i + 1) & m; idx[i] = e; } }
    return { get nb() { return nb; }, id(a, b, c, d) { for (let i = melange(a, b, c, d) & m; ; i = (i + 1) & m) { const e = idx[i]; if (e < 0) { if (nb * 4 + 4 > K.length || nb * 1.3 > t) { grandir(); return this.id(a, b, c, d); } idx[i] = nb; const o = nb * 4; K[o] = a; K[o + 1] = b; K[o + 2] = c; K[o + 3] = d; return nb++; } const o = e * 4; if (K[o] === a && K[o + 1] === b && K[o + 2] === c && K[o + 3] === d) return e; } } };
  }
  const INV = Float64Array.from({ length: 120 }, (_, i) => 2 ** ((40 - i) / 2)); // inverse des tailles de case, par demi-puissances de deux
  const bitsF = new Float32Array(1), bitsI = new Int32Array(bitsF.buffer), demiPuissance = e => { bitsF[0] = e * e; return (bitsI[0] >> 23) - 127; }; // partie entière de 2 log2(e), lue dans l'exposant
  const demi = v => v === 0 ? 0 : v === 1 ? 15360 : THREE.DataUtils.toHalfFloat(Math.max(-60000, Math.min(60000, v)));
  const entier = h => { const e = h >> 10 & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); }; // demi-flottant -> nombre
  const lus = new WeakMap(), lire = a => { let r = lus.get(a); if (!r) lus.set(a, r = lire1(a)); return r; }; // une même géométrie est relue pour chacun de ses exemplaires
  const lire1 = a => { if (a.isInterleavedBufferAttribute) { const r = new Float32Array(a.count * a.itemSize), g = [a.getX, a.getY, a.getZ, a.getW]; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) r[i * a.itemSize + k] = g[k].call(a, i); return r; } if (a.isFloat16BufferAttribute) { const b = new Float32Array(a.array.length); for (let i = 0; i < b.length; i++) b[i] = entier(a.array[i]); return b; } if (!a.normalized || a.array instanceof Float32Array) return a.array; const f = a.array instanceof Uint8Array ? 1 / 255 : a.array instanceof Uint16Array ? 1 / 65535 : a.array instanceof Int8Array ? 1 / 127 : 1 / 32767; const b = new Float32Array(a.array.length); for (let i = 0; i < b.length; i++) b[i] = a.array[i] * f; return b; };

  /* Réunit les sommets. src : { P, I, n, at: { nom: { a: tableau, k } } } ; tol(x, y, z) : taille de case (0 = garder tel quel ; négatif = à plat, la hauteur ne change pas).
     Rend { nv, P, at, I, rep (point de chaque sommet), np } */
  function reunir(src, tol, uvs = false) {
    const { P, I, n, at } = src, N = at.normal && at.normal.a, C = at.color && at.color.a, ck = C ? at.color.k : 0, tp = table(n), ts = table(n), pt = new Int32Array(n), so = new Int32Array(n), rp = new Int32Array(n), rs = new Int32Array(n), sn = new Float64Array(N ? n * 3 : 0), ka = new Int32Array(n);
    for (const k in at) { // empreinte des réglages par sommet (lumière, mouvement, repérage d'image) : deux sommets différents ne se confondent pas
      if (k === 'normal' || k === 'color' || k === 'uv2' || (k === 'uv' && !uvs)) continue; const { a, k: t } = at[k], m = n * t; for (let o = 0, i = 0; o < m; i++) { let h = ka[i]; for (let j = 0; j < t; j++, o++) h = Math.imul(h, 31) + Math.round(a[o] * 24) | 0; ka[i] = h; }
    }
    let nr = 0, ns = 0;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], t0 = tol(x, y, z), plat = t0 < 0, e0 = plat ? -t0 : t0, fin = e0 < .012, l = fin ? -99 : demiPuissance(e0), f = fin ? 500 : INV[l + 40], p = tp.id(Math.floor(x * f + .5), plat ? Math.round(y * 200) : Math.floor(y * f + .5), Math.floor(z * f + .5), plat ? l + 500 : l); if (p === nr) rp[nr++] = i; pt[i] = p;
      let kn = 0, kc = 0;
      if (N) { const a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2]; if (fin) kn = (Math.round(a * 20) + 32) * 4096 + (Math.round(b * 20) + 32) * 64 + Math.round(c * 20) + 32; else { const A = Math.abs(a), B = Math.abs(b), D = Math.abs(c); kn = A > B && A > D ? (a > 0 ? 1 : 2) : B > D ? (b > 0 ? 3 : 4) : c > 0 ? 5 : 6; } }
      if (C) { const q = fin ? 40 : 7, u = C[i * ck], v = C[i * ck + 1], w = C[i * ck + 2]; kc = Math.round(Math.sqrt(u > 0 ? u : 0) * q) + Math.round(Math.sqrt(v > 0 ? v : 0) * q) * 512 + Math.round(Math.sqrt(w > 0 ? w : 0) * q) * 262144 | 0; }
      const s = ts.id(p, kn, kc, ka[i]); so[i] = s; if (s === ns) rs[ns++] = i; if (N) { sn[s * 3] += N[i * 3]; sn[s * 3 + 1] += N[i * 3 + 1]; sn[s * 3 + 2] += N[i * 3 + 2]; }
    }
    const nt = I ? I.length : n, J = new Uint32Array(nt), vus = table(nt / 3 | 0 || 1); let q = 0;
    for (let i = 0; i + 2 < nt; i += 3) { const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2, u = pt[a], v = pt[b], w = pt[c]; if (u === v || v === w || u === w) continue; const m = u < v ? u < w ? u : w : v < w ? v : w, av = vus.nb; if ((m === u ? vus.id(m, v, w, 0) : m === v ? vus.id(m, w, u, 0) : vus.id(m, u, v, 0)) !== av) continue; J[q++] = so[a]; J[q++] = so[b]; J[q++] = so[c]; }
    const nv = ns, P2 = new Float32Array(nv * 3), rep = new Int32Array(nv), at2 = {};
    for (let s = 0; s < nv; s++) { const i = rs[s], p = rp[rep[s] = pt[i]] * 3; P2[s * 3] = P[p]; P2[s * 3 + 1] = P[p + 1]; P2[s * 3 + 2] = P[p + 2]; }
    for (const k in at) { const { a, k: t } = at[k], b = new Float32Array(nv * t); for (let s = 0, o = 0; s < nv; s++) for (let j = 0, i = rs[s] * t; j < t; j++) b[o++] = a[i + j]; at2[k] = { a: b, k: t }; }
    if (N) { const b = at2.normal.a; for (let s = 0; s < nv; s++) { const x = sn[s * 3], y = sn[s * 3 + 1], z = sn[s * 3 + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > 1e-4) { b[s * 3] = x / l; b[s * 3 + 1] = y / l; b[s * 3 + 2] = z / l; } } }
    return { n: nv, P: P2, at: at2, I: J.subarray(0, q), rep, np: nr };
  }

  /* ---------- écriture compacte pour la carte graphique ---------- */
  const oublier = a => { a.onUpload(function () { this.array = new this.array.constructor(0); }); return a; }; // la copie en mémoire centrale ne sert plus une fois envoyée
  function compacter(g, src, garder) {
    const { P, at, n } = src, pose = (k, a) => g.setAttribute(k, garder ? a : oublier(a)); pose('position', new THREE.BufferAttribute(P, 3));
    for (const k in at) {
      const { a, k: t } = at[k];
      if (k === 'normal') { const b = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 4 + j] = Math.round(a[i * 3 + j] * 127); pose(k, new THREE.BufferAttribute(b, 4, true)); }
      else if (k === 'color' && t === 3 && !a.some(v => v > 1 || v < 0)) { const b = new Uint16Array(n * 3); for (let i = 0; i < b.length; i++) b[i] = Math.round(a[i] * 65535); pose(k, new THREE.BufferAttribute(b, 3, true)); }
      else if (k === 'aux' || k === 'lim' || k === 'wind' || k === 'teinte') { const b = new Uint16Array(n * t); let nul = true; for (let i = 0; i < b.length; i++) { if (a[i]) nul = false; b[i] = demi(a[i]); } if (!(nul && (k === 'lim' || k === 'wind'))) pose(k, new THREE.Float16BufferAttribute(b, t)); }
      else pose(k, new THREE.BufferAttribute(a, t));
    }
  }
  const index = (n, I) => n > 65535 ? new Uint32Array(I) : new Uint16Array(I);

  // Mouvements (lim, wind) nuls partout : inutile de les traîner jusqu'à la carte graphique
  const nuls = new WeakMap(), nul = a => { let r = nuls.get(a); if (r === undefined) { r = true; const b = a.array; for (let i = 0; i < b.length && r; i++) if (b[i]) r = false; nuls.set(a, r); } return r; };
  // Lit une géométrie, avec changement de repère et couleur d'instance facultatifs
  function source(g, mat, inst, matiere, tout) { // tout : garder aussi les mouvements nuls (géométrie que d'autres fichiers relisent)
    const p = g.attributes.position, n = p.count, at = {}, P0 = lire(p), P = mat || !(P0 instanceof Float32Array) ? new Float32Array(n * 3) : P0;
    for (const k in g.attributes) { const a = g.attributes[k]; if (k === 'position' || a.isInstancedBufferAttribute || (a.isInterleavedBufferAttribute && a.data.isInstancedInterleavedBuffer) || (!tout && (k === 'lim' || k === 'wind') && !a.isInterleavedBufferAttribute && nul(a))) continue; at[k] = { a: lire(a), k: a.itemSize }; }
    if (at.normal && at.normal.k === 4) { const b = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 3 + j] = at.normal.a[i * 4 + j]; at.normal = { a: b, k: 3 }; }
    if (mat) {
      const e = mat.elements, sx = 1 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2), sy = 1 / (e[4] ** 2 + e[5] ** 2 + e[6] ** 2), sz = 1 / (e[8] ** 2 + e[9] ** 2 + e[10] ** 2), pk = p.itemSize;
      for (let i = 0; i < n; i++) { const x = P0[i * pk], y = P0[i * pk + 1], z = P0[i * pk + 2]; P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      if (at.normal) { const a = at.normal.a, b = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = a[i * 3] * sx, y = a[i * 3 + 1] * sy, z = a[i * 3 + 2] * sz, X = e[0] * x + e[4] * y + e[8] * z, Y = e[1] * x + e[5] * y + e[9] * z, Z = e[2] * x + e[6] * y + e[10] * z, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); b[i * 3] = X * l; b[i * 3 + 1] = Y * l; b[i * 3 + 2] = Z * l; } at.normal = { a: b, k: 3 }; }
    }
    if (inst && at.teinte) { const b = new Float32Array(at.teinte.a); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 4 + j] *= 1 + (inst[j] - 1) * b[i * 4 + 3]; at.teinte = { a: b, k: 4 }; }
    if (inst && at.color) { const c = at.color, b = new Float32Array(c.a), x = matiere && at.aux; for (let i = 0; i < n; i++) { const t = x ? at.aux.a[i * 4 + 1] : 1; for (let j = 0; j < 3; j++) b[i * c.k + j] *= 1 + (inst[j] - 1) * t; } at.color = { a: b, k: c.k }; }
    let I = g.index ? g.index.array : null; const f = g.drawRange.count; if (f < Infinity) I = I ? I.subarray(g.drawRange.start, g.drawRange.start + f) : Uint32Array.from({ length: Math.min(f, n - g.drawRange.start) }, (_, i) => i + g.drawRange.start);
    return { P, I, n, at };
  }
  const triangles = g => (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;

  /* ---------- lots : un maillage, un index refait selon la vue ----------
     pieces : [[proche, moyen, loin, très loin], ...] ; chacun { n, P, at, I, rep, np } déjà réuni, en repère du monde (moyen et loin facultatifs) */
  const CASE = 28, NIV = 4, G4 = NIV * 4;
  // Morceaux d'un seul tenant : leur taille dit jusqu'où ils se voient. Rend la classe de taille de chaque triangle
  function classer({ I, rep, np, n, P: X }) {
    const pere = new Int32Array(np), B = new Float32Array(np * 6).fill(1e9), taille = new Int8Array(np).fill(-1), cl = new Uint8Array(I.length / 3); for (let i = 0; i < np; i++) pere[i] = i; const rac = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; };
    for (let i = 0; i < I.length; i += 3) { const a = rac(rep[I[i]]), b = rac(rep[I[i + 1]]); if (a !== b) pere[b] = a; const c = rac(rep[I[i + 2]]); if (a !== c) pere[c] = a; }
    for (let i = 0; i < n; i++) { const r = rac(rep[i]) * 6; for (let j = 0; j < 3; j++) { const v = X[i * 3 + j]; if (v < B[r + j]) B[r + j] = v; if (-v < B[r + 3 + j]) B[r + 3 + j] = -v; } }
    for (let i = 0; i < I.length; i += 3) { const r = rac(rep[I[i]]); if (taille[r] < 0) { const o = r * 6, x = B[o] + B[o + 3], y = B[o + 1] + B[o + 4], z = B[o + 2] + B[o + 5], s = Math.sqrt(x * x + y * y + z * z); let c = 0; while (s > TAILLES[c]) c++; taille[r] = c; } cl[i / 3] = taille[r]; }
    return cl;
  }
  function lot(pieces, d) { // d(x, z) : distance à la route ; loin d'elle, les cases sont plus grandes
    let nv = 0, ni = 0; const noms = {}; for (const q of pieces) for (const p of q) { nv += p.n; ni += p.I.length; for (const a in p.at) noms[a] = p.at[a].k; }
    const P = new Float32Array(nv * 3), at = {}; for (const a in noms) at[a] = { a: new Float32Array(nv * noms[a]), k: noms[a] };
    const T = ni / 3, tv = new Uint32Array(ni), rang = new Int32Array(T), seuls = [], cases = table(4096); let v0 = 0, t0 = 0, proches = 0, nSeuls = 0, bords = new Int32Array(4096), nb = 0, boites = new Float64Array(6 * 1024).fill(1e9), nBoites = 0; // boîte d'une case : minimums, puis minimums des opposés
    const numero = (u, w, e) => { const id = cases.id(u, w, e, 0); if (id >= nBoites) { nBoites = id + 1; if (nBoites * 6 > boites.length) { const b = new Float64Array(boites.length * 2).fill(1e9); b.set(boites); boites = b; } } return id; };
    const elargir = (id, X, o) => { id *= 6; for (let h = 0; h < 3; h++) { const v = X[o + h]; if (v < boites[id + h]) boites[id + h] = v; if (-v < boites[id + 3 + h]) boites[id + 3 + h] = -v; } };
    // nappes : un triangle à cheval sur deux cases est rangé dans les deux, sinon un trou s'ouvre entre deux cases de finesse différente
    const aCheval = (p, niv) => {
      const { I, P: X, n } = p, cs = new Int32Array(n).fill(-1), de = o => { if (cs[o] < 0) { const x = X[o * 3], z = X[o * 3 + 2], e = d(x, z) > 140 ? 9 : 1; cs[o] = numero(Math.floor(x / CASE / e), Math.floor(z / CASE / e), e); } return cs[o]; };
      for (let i = 0; i < I.length; i += 3) { const a = de(I[i]), b = de(I[i + 1]), c = de(I[i + 2]); if (a === b && a === c) continue; for (let k = 0; k < 2; k++) { const id = k ? c : b; if (id === a || (k && c === b)) continue; if (nb + 2 > bords.length) { const q = new Int32Array(bords.length * 2); q.set(bords); bords = q; } bords[nb++] = (id * NIV + niv) * 4; bords[nb++] = t0 + i / 3; for (let j = 0; j < 3; j++) elargir(id, X, I[i + j] * 3); } }
    };
    for (const q of pieces) for (let niv = 0; niv < q.length; niv++) {
      const p = q[niv], { I, P: X } = p, n3 = I.length; P.set(X, v0 * 3); for (const a in p.at) at[a].a.set(p.at[a].a, v0 * noms[a]); if (!niv) proches += n3;
      if (!p.cl && p.ref) p.cl = p.ref.cl; if (!p.cl) { p.cl = classer(p); if (p.ref) p.ref.cl = p.cl; } if (p.nappe && niv) aCheval(p, niv);
      const cl = p.cl; let u0 = NaN, w0 = NaN, e0 = 0, id = 0; for (let i = 0; i < n3; i += 3) {
        const a = I[i] * 3, x = X[a], z = X[a + 2], e = d(x, z) > 140 ? 9 : 1, u = Math.floor(x / CASE / e), w = Math.floor(z / CASE / e), t = t0 + i / 3; if (u !== u0 || w !== w0 || e !== e0) { id = numero(u, w, e); u0 = u; w0 = w; e0 = e; } rang[t] = (id * NIV + niv) * 4 + 3 - cl[i / 3];
        for (let j = 0; j < 3; j++) { const o = I[i + j]; tv[t * 3 + j] = o + v0; elargir(id, X, o * 3); }
      }
      if (q.length === 1) { seuls.push(t0, t0 + n3 / 3); nSeuls += n3 / 3; } // pas de version simplifiée : la même sert à toute distance
      v0 += p.n; t0 += n3 / 3;
    }
    const nc = cases.nb, G = nc * G4, deb = new Uint32Array(G + 1); for (let t = 0; t < T; t++) deb[rang[t] + 1]++; for (let i = 0; i < nb; i += 2) deb[bords[i] + 1]++; for (let k = 0; k < seuls.length; k += 2) for (let t = seuls[k]; t < seuls[k + 1]; t++) { deb[rang[t] + 5]++; deb[rang[t] + 9]++; deb[rang[t] + 13]++; } for (let i = 0; i < G; i++) deb[i + 1] += deb[i];
    const pos = deb.slice(), src = index(nv, ni + (nb / 2 + nSeuls * 3) * 3), poser = (g, t) => { const o = pos[g]++ * 3; src[o] = tv[t * 3]; src[o + 1] = tv[t * 3 + 1]; src[o + 2] = tv[t * 3 + 2]; }; for (let t = 0; t < T; t++) poser(rang[t], t); for (let i = 0; i < nb; i += 2) poser(bords[i], bords[i + 1]); for (let k = 0; k < seuls.length; k += 2) for (let t = seuls[k]; t < seuls[k + 1]; t++) { poser(rang[t] + 4, t); poser(rang[t] + 8, t); poser(rang[t] + 12, t); }
    const g = new THREE.BufferGeometry(); compacter(g, { P, at, n: nv }, false); const dyn = new THREE.BufferAttribute(new src.constructor(proches), 1); dyn.setUsage(THREE.DynamicDrawUsage); g.setIndex(dyn); g.drawRange.count = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const sph = new Float32Array(nc * 4), haut = new Float32Array(nc); for (let i = 0; i < nc; i++) { const o = i * 6, b = boites, x = b[o] + b[o + 3], y = b[o + 1] + b[o + 4], z = b[o + 2] + b[o + 5]; haut[i] = -b[o + 4]; sph.set([(b[o] - b[o + 3]) / 2, (b[o + 1] - b[o + 4]) / 2, (b[o + 2] - b[o + 5]) / 2, Math.sqrt(x * x + y * y + z * z) / 2], i * 4); }
    return { haut, g, dyn, src, deb, sph, nc, n: proches, cle: 0, niv: new Uint8Array(nc) };
  }
  // Copie dans l'index les morceaux retenus. voit(case) -> 0 (rien) ou niveau * 8 + nombre de classes à dessiner (1 à 4, les grandes d'abord)
  function remplir(l, voit) {
    const { src, deb, dyn, nc } = l, D = dyn.array; let o = 0, a = -1, b = -1, h = 0; const pousser = () => { if (b > a) { D.set(src.subarray(a, b), o); o += b - a; } };
    for (let c = 0; c < nc; c++) { const k = voit(c); if (!k) continue; const r = c * G4 + (k >> 3) * 4, u = deb[r] * 3, v = deb[r + (k & 7)] * 3; if (u === v || o + b - a + v - u > D.length) continue; h = Math.imul(h, 31) + c * 32 + k | 0; if (u === b) b = v; else { pousser(); a = u; b = v; } } pousser();
    if (o === l.g.drawRange.count && h === l.cle) return; l.cle = h; l.g.drawRange.count = o; dyn.updateRange.offset = 0; dyn.updateRange.count = Math.max(3, o); dyn.needsUpdate = true;
  }

  // Une géométrie seule (voitures) : sommets réunis à `tol` mètres près
  const simples = new WeakMap();
  function simplifier(g, tol) {
    if (triangles(g) < 40) return g; let L = simples.get(g); if (!L) simples.set(g, L = {}); if (L[tol]) return L[tol]; const s = reunir(source(g, null, null, false, true), () => tol, true); if (s.I.length < 12) return L[tol] = g;
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(s.P, 3)); for (const k in s.at) f.setAttribute(k, new THREE.BufferAttribute(s.at[k].a, s.at[k].k)); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); return L[tol] = f;
  }

  simplifier.pret = (g, tol) => { const L = simples.get(g); return triangles(g) < 40 || !!L && tol in L; }; // déjà calculée, ou en route
  simplifier.garder = (g, tol, q) => { let L = simples.get(g); if (!L) simples.set(g, L = {}); L[tol] = q; };

  /* o : { T, HW, niveau (0 ou 1), brume, bouger() : fait vivre les animations un instant, pour repérer ce qui bouge } */
  /* Tri, simplification et fusion des pièces : calcul pur, fait sur place ou dans l'atelier.
     F : une fiche par maillage (voir fiche()) ; rien n'y est modifié. Rend { actes: [[rang, géométrie ou null si la pièce part dans un lot, sa copie en mémoire est inutile une fois envoyée]], lots: [[rang de la première pièce, lot]], sol, bilan }. */
  function* fondre(F, { T, niveau }) { // chaque `yield` peut rendre la main à la page
    const K = [.011, .0058][niveau], PRES = 8, d = champ(T), tol0 = (x, y, z) => { const e = d(x, z) - 3; return e < 0 ? 0 : (e + PRES) * K; };
    const LOIN = [[24, 75, 210], [45, 130, 340]][niveau]; let resteLot = [330000, 640000][niveau]; const bilan = { avant: 0, apres: 0, lots: 0, fusionnes: 0 }, neuves = new Map(), partis = new Set();
    // Distance à la route, altitude comprise : ballons, avions, dirigeables
    const cime = T.Z ? Math.max(...T.Z) + 4 : 4, loinDe = (x, y, z) => { const a = d(x, z), h = Math.max(0, y - cime); return h ? Math.sqrt(a * a + h * h) : a; };
    // Ce qui bouge : distance à la route la plus courte observée, avec une bonne marge
    const ecart = m => { const n = Math.min(m.instanceMatrix.count, 300); if (m.userData.mobile || m.instanceMatrix.count > 300) return PRES; let e = 1e9; for (let i = 0; i < n; i++) { M.fromArray(m.instanceMatrix.array, i * 16); if (M.elements[0] || M.elements[2]) e = Math.min(e, loinDe(M.elements[12], M.elements[13], M.elements[14])); } return e > 1e8 ? PRES : Math.max(PRES, e * .5); };
    const usage = new Map(); for (const m of F) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1);
    const familles = new Map(), ombres = [], deja = new Map(), W = new THREE.Matrix4(), monde = m => W.fromArray(m.mat), identite = m => { const e = m.mat, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; return I.every((v, i) => Math.abs(e[i] - v) < 1e-5); };
    const ranger = (m, p) => { const a = m.material, c = a.uuid + (niveau && m.receiveShadow ? 'r' : '') + m.renderOrder; /* pas de reflets à ces qualités, pas d'ombres à la qualité 0 : ces deux réglages ne séparent plus les lots */ let f = familles.get(c); if (!f) familles.set(c, f = { m, p: [] }); f.p.push(p); };
    let resteOmbre = 160000;
    let fait = 0; for (const m of F) {
      if (fait > 25000) { fait = 0; yield; }
      const a = m.material, g = m.geometry; if (m.exclu) continue; const inst = m.isInstancedMesh, nt = triangles(g) * (inst ? m.count : 1); bilan.avant += nt; fait += nt;
      if (m.castShadow && !m.profondeur && !m.touche && !m.userData.mobile && m.montre) ombres.push(m); // relu plus bas, avant que la géométrie ne parte
      const { part } = m, { texture, opaque, matiere } = a;
      const bouge = m.touche, fixe = !bouge && !m.userData.mobile && m.montre, libre = m.rendu && !m.profondeur && opaque && !a.wireframe && a.cotes, simple = a.base && (matiere || !a.branchee || a.brute && !!m.userData.aFondre);
      const anime = g.attributes.lim && lire(g.attributes.lim).some((v, i) => i % 4 === 2 && v !== 0), extra = Object.values(g.attributes).some(x => x.isInstancedBufferAttribute || (x.isInterleavedBufferAttribute && x.data.isInstancedInterleavedBuffer)), { decoupe } = a, taire = part === 'flore' || part === 'route' || decoupe || a.voile;
      if (inst) {
        // tolérance : celle de l'instance la plus proche de la route
        if (!m.count && !m.userData.mobile && !bouge) continue; const n = m.instanceMatrix.count; let g2 = g, t2 = triangles(g);
        if (!taire && t2 > 24 && m.userData.aFondre !== true) {
          let t = 1e9; if (m.userData.mobile || m.userData.loin || m.instanceMatrix.usage === THREE.DynamicDrawUsage) t = (m.userData.loin || ecart(m)) * K; else { if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere.radius + g.boundingSphere.center.length(); for (let i = 0; i < m.count; i++) { M.fromArray(m.instanceMatrix.array, i * 16); M.decompose(V, Q, S); const s = Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) || 1; t = Math.min(t, (Math.max(0, d(V.x, V.z) - r * s) * (bouge ? .5 : 1) + PRES) * K / s); if (t <= PRES * K * .8) break; } }
          const r = g.boundingSphere ? g.boundingSphere.radius : 1e9; t = Math.min(t, r * .3); const c = g.uuid + t.toFixed(3); let f = deja.get(c);
          if (!f) { const s = reunir(source(g), () => t, texture); f = new THREE.BufferGeometry(); compacter(f, s, true); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); f.userData.src = s; deja.set(c, f); }
          if (f.index.count > 0 && f.index.count / 3 < t2 * .97) { g2 = f; t2 = f.index.count / 3; if (extra) { g2 = new THREE.BufferGeometry(); for (const k in f.attributes) g2.setAttribute(k, f.attributes[k]); g2.setIndex(f.index); for (const k in g.attributes) { const x = g.attributes[k]; if (x.isInstancedBufferAttribute || (x.data && x.data.isInstancedInterleavedBuffer)) g2.setAttribute(k, x); } } }
        }
        if (fixe && libre && simple && !anime && !extra && (matiere || a.vertexColors && a.type !== 'MeshBasicMaterial') && (m.userData.aFondre || t2 * m.count <= Math.min(resteLot, [60000, 110000][niveau]))) { // peu nombreux : ils rejoignent le lot de leur matière
          if (!m.userData.aFondre) resteLot -= t2 * m.count; const niv = [g2], brut = !g2.userData.src; for (const l of [...(brut ? [0] : []), ...(t2 > 40 ? LOIN : [])]) { M.fromArray(m.instanceMatrix.array, 0); const t = Math.min(l * K / (M.getMaxScaleOnAxis() || 1), 1e3), c = g.uuid + 'n' + t.toFixed(3); let f = deja.get(c); if (!f) { const s = reunir(source(niv[niv.length - 1]), () => t, texture); f = { userData: { src: s } }; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(s.P, 3)); for (const k in s.at) q.setAttribute(k, new THREE.BufferAttribute(s.at[k].a, s.at[k].k)); q.setIndex(new THREE.BufferAttribute(s.I, 1)); q.userData.src = s; f = q; deja.set(c, f); } niv.push(f); } if (brut) niv.shift();
          for (let i = 0; i < m.count; i++) { M.fromArray(m.instanceMatrix.array, i * 16).premultiply(monde(m)); const c = m.instanceColor ? m.instanceColor.array.subarray(i * 3, i * 3 + 3) : null; ranger(m, niv.map(q => { const s = source(q, M, c, matiere), s0 = q.userData.src; if (!s0) return reunir(s, () => 0); s.rep = s0.rep; s.np = s0.np; s.ref = s0; return s; })); }
          cacher(m); continue;
        }
        if (g2 !== g) neuves.set(m, [g2, false]); bilan.apres += t2 * m.count; continue;
      }
      if (nt < 1) continue; const peutLot = fixe && libre && (simple && !anime || identite(m)) && usage.get(g) === 1;
      // vole au loin (dirigeable, ballon, train) : simplifié selon la moitié de sa distance
      if (bouge && !taire && opaque && nt > 1500 && !m.deforme && !g.attributes.skinIndex) {
        const e = monde(m), k = e.getMaxScaleOnAxis() || 1; if (!g.boundingSphere) g.computeBoundingSphere(); V.setFromMatrixPosition(e); const t = (Math.max(0, loinDe(V.x, V.y, V.z) * .5 - g.boundingSphere.radius * k) + PRES) * K / k; if (t * k > .1) { const s = reunir(source(g), () => t, texture); if (s.I.length > 30 && s.I.length / 3 < nt * .9) { const f = new THREE.BufferGeometry(); compacter(f, s, false); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); f.boundingSphere = g.boundingSphere; neuves.set(m, [f, true]); bilan.apres += s.I.length / 3; continue; } }
      }
      if (!peutLot) { if (!taire && !bouge && nt > 3000 && opaque) { const e = monde(m), id = identite(m), s = reunir(source(g), (x, y, z) => { if (id) return tol0(x, y, z); V.set(x, y, z).applyMatrix4(e); return tol0(V.x, V.y, V.z) / (e.getMaxScaleOnAxis() || 1); }, texture); if (s.I.length / 3 < nt * .9) { const f = new THREE.BufferGeometry(); compacter(f, s, false); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); f.boundingSphere = g.boundingSphere; if (!f.boundingSphere) { g.computeBoundingSphere(); f.boundingSphere = g.boundingSphere; } neuves.set(m, [f, true]); bilan.apres += s.I.length / 3; continue; } } bilan.apres += nt; continue; }
      // une grande nappe de terrain est lisse : ses mailles peuvent grandir bien plus vite que celles d'un objet
      const nappe = /^(terrain|horizon)$/.test(part) && !texture && nt > 15000 ? 5 : 1, tolS = nappe > 1 ? (x, y, z) => { const e = d(x, z) - 12; return e < 0 ? 0 : (e + 4) * K * nappe; } : tol0;
      const id = identite(m), s0 = reunir(source(g, id ? null : monde(m)), taire ? () => 0 : tolS, texture), niv = [s0]; if (!taire && s0.I.length > 300) for (const l of LOIN) niv.push(reunir(niv[niv.length - 1], (x, y, z) => Math.max(l * K * (nappe > 1 ? 9 : 1), tolS(x, y, z)), texture)); if (nappe > 1) for (const q of niv) q.nappe = true;
      // glissières et murets : simplifiés au loin, sauf au ras du sol où la chaussée et ses peintures se touchent presque
      if (part === 'route' && !decoupe && !texture && s0.I.length > 3000) for (const l of LOIN) niv.push(reunir(niv[niv.length - 1], (x, y, z) => y > d.haut(x, z) + .3 ? l * K : T.Z ? 0 : -l * K, texture));
      ranger(m, niv); cacher(m);
    }
    function cacher(m) { partis.add(m); bilan.fusionnes++; }

    /* ombre portée des pièces fixes : un seul maillage, plus grossier */
    let sol = null; if (niveau) {
      const L = []; for (const m of ombres) {
        yield;
        const g = neuves.has(m) ? neuves.get(m)[0] : m.geometry, n = m.isInstancedMesh ? m.count : 1;
        if (m.isInstancedMesh && n > 1) { // une seule réduction, recopiée à chaque place
          M.fromArray(m.instanceMatrix.array, 0); const e = M.getMaxScaleOnAxis() || 1, base = reunir(source({ attributes: { position: g.attributes.position }, index: g.index, drawRange: g.drawRange }), () => .16 / e);
          for (let i = 0; i < n && resteOmbre > 0; i++) { M.fromArray(m.instanceMatrix.array, i * 16).premultiply(monde(m)); if (!base.I.length || d(M.elements[12], M.elements[14]) > 40) continue; const E = M.elements, A = base.P, B = new Float32Array(A.length); for (let o = 0; o < A.length; o += 3) { const x = A[o], y = A[o + 1], z = A[o + 2]; B[o] = E[0] * x + E[4] * y + E[8] * z + E[12]; B[o + 1] = E[1] * x + E[5] * y + E[9] * z + E[13]; B[o + 2] = E[2] * x + E[6] * y + E[10] * z + E[14]; } L.push([{ n: base.n, P: B, at: {}, I: base.I, rep: base.rep, np: base.np, ref: base }]); resteOmbre -= base.I.length / 3; }
          continue;
        }
        for (let i = 0; i < n && resteOmbre > 0; i++) { if (m.isInstancedMesh) M.fromArray(m.instanceMatrix.array, i * 16).premultiply(monde(m)); else M.copy(monde(m)); if (m.isInstancedMesh && d(M.elements[12], M.elements[14]) > 40) continue; const nu = { attributes: { position: g.attributes.position }, index: g.index, drawRange: g.drawRange }, s = reunir(source(nu, M), () => .16), J = []; if (m.isInstancedMesh) { for (const v of s.I) J.push(v); } else for (let t = 0; t < s.I.length; t += 3) { const v = s.I[t] * 3; if (d(s.P[v], s.P[v + 2]) < 40) J.push(s.I[t], s.I[t + 1], s.I[t + 2]); } if (J.length) { s.I = Uint32Array.from(J); L.push([s]); resteOmbre -= J.length / 3; } }
      }
      if (L.length) sol = lot(L, d);
    }

    const lots = []; for (const f of familles.values()) { const l = lot(f.p, d); f.p = null; lots.push([f.m.i, l]); bilan.apres += l.n / 3; bilan.lots++; yield; }
    for (const f of deja.values()) f.userData.src = null;
    const actes = []; for (const m of F) if (partis.has(m)) actes.push([m.i, null]); else if (neuves.has(m)) actes.push([m.i, ...neuves.get(m)]);
    return { actes, lots, sol, bilan };
  }
  const fini = g => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };
  // Ce que fondre() doit savoir d'un maillage. legers : géométries déjà vues, sans leurs mouvements nuls
  function fiche(m, i, { touche, montres, deforme, partOf, legers, matieres }) {
    const g = m.geometry, a = Array.isArray(m.material) ? null : m.material, inst = !!m.isInstancedMesh; let l = legers.get(g), q = matieres.get(a);
    if (!l) { l = new THREE.BufferGeometry(); for (const k in g.attributes) { const x = g.attributes[k]; if (x.isInterleavedBufferAttribute || !((k === 'lim' || k === 'wind') && nul(x))) l.attributes[k] = x; } l.index = g.index; l.drawRange = g.drawRange; l.boundingSphere = g.boundingSphere; l.groups = g.groups; l.special = !!g.isInstancedBufferGeometry || g.groups.length > 0; legers.set(g, l); }
    if (a && !q) matieres.set(a, q = { uuid: a.uuid, texture: !!(a.map || a.normalMap || a.emissiveMap || a.roughnessMap), opaque: !a.transparent && a.depthWrite !== false, matiere: !!a.isMeshStandardMaterial && Object.prototype.hasOwnProperty.call(a, 'customProgramCacheKey') && SURES.test(String(a.customProgramCacheKey())), brute: Object.prototype.hasOwnProperty.call(a, 'customProgramCacheKey') && /^brute/.test(String(a.customProgramCacheKey())), wireframe: !!a.wireframe, cotes: a.side !== undefined, base: !!(a.isMeshStandardMaterial || a.isMeshBasicMaterial), branchee: Object.prototype.hasOwnProperty.call(a, 'onBeforeCompile'), decoupe: !!(a.alphaTest || a.alphaMap), voile: !!(a.isShaderMaterial && a.transparent), vertexColors: !!a.vertexColors, type: a.type });
    return { i, geometry: l, exclu: !a || !!m.isReflector || !g.attributes.position || l.special || !!m.userData.entier, material: q || null, isInstancedMesh: inst, count: inst ? m.count : 1, instanceMatrix: inst ? { array: m.instanceMatrix.array, count: m.instanceMatrix.count, usage: m.instanceMatrix.usage } : null, instanceColor: inst && m.instanceColor ? { array: m.instanceColor.array } : null,
      mat: Array.from(m.matrixWorld.elements), castShadow: !!m.castShadow, receiveShadow: !!m.receiveShadow, renderOrder: m.renderOrder, touche: touche.has(m), montre: montres.has(m), deforme: deforme.has(m), part: partOf(m), profondeur: !!m.customDepthMaterial, rendu: m.onBeforeRender === RIEN || /iroir/.test(String(m.onBeforeRender)) && !/count/.test(String(m.onBeforeRender)), userData: { mobile: !!m.userData.mobile, loin: m.userData.loin || 0, aFondre: m.userData.aFondre } };
  }

  function* alleger(grp, o) { // chaque `yield` peut rendre la main à la page ; o.souple : le gros du calcul part dans l'atelier, `yield` rend alors une promesse
    const { T, HW, niveau } = o, K = [.011, .0058][niveau], d = champ(T), seuil = [.0135, .0068][niveau], LOIN = [[24, 75, 210], [45, 130, 340]][niveau], metres = [];
    grp.updateMatrixWorld(true); grp.traverse(m => { if (m.isMesh) metres.push(m); });
    // Ce qui bouge, change de forme ou s'allume et s'éteint reste à part
    const etat = m => { let s = m.instanceMatrix ? m.instanceMatrix.version + ':' + m.count : ''; const e = m.matrixWorld.elements; for (const i of [0, 2, 5, 8, 12, 13, 14]) s += ',' + e[i].toFixed(3); for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; s += ';' + (a.version ?? a.data.version); } return s; };
    // Lots que le décor trie lui-même (canyon) : si, une fois en marche, chaque exemplaire est resté à sa place, la pièce est en fait immobile et peut être fondue
    const maison = T.theme !== 'canyon' ? [] : metres.filter(m => m.isInstancedMesh && m.userData.mobile && m.instanceColor && (m.userData.source || m.count === m.instanceMatrix.count) && m.instanceMatrix.usage === THREE.DynamicDrawUsage && SURES.test(m.material.customProgramCacheKey ? String(m.material.customProgramCacheKey()) : '') && triangles(m.geometry) * m.instanceMatrix.count < [70000, 130000][niveau]).map(m => ({ m, src: m.userData.source ? m.userData.source.src : m.instanceMatrix.array.slice(), col: m.userData.source ? m.userData.source.col : m.instanceColor.array.slice(), n: m.instanceMatrix.count, ombre: m.castShadow }));
    const poses = (A, n) => { const L = []; for (let i = 0; i < n; i++) L.push([0, 2, 5, 12, 13, 14].map(k => A[i * 16 + k].toFixed(3)).join()); return L; };
    const forme = m => { let s = ''; for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; s += ';' + (a.version ?? a.data.version); } return s; }, formes = metres.map(forme), deforme = new Set();
    const avant = metres.map(etat), touche = new Set(metres.filter(m => m.isInstancedMesh && m.instanceMatrix.usage === THREE.DynamicDrawUsage)), montres = new Set(metres.filter(m => m.visible)); // certains décors éteignent eux-mêmes ce qui est loin : les lots s'en chargent mieux
    yield* o.bouger(); grp.updateMatrixWorld(true); metres.forEach((m, i) => { if (m.visible) montres.add(m); if (etat(m) !== avant[i]) touche.add(m); if (forme(m) !== formes[i]) deforme.add(m); });
    for (const { m, src, col, n, ombre } of maison) {
      const S0 = new Set(poses(src, n)); if (S0.size < 1 || src[0] === 0 && src[2] === 0 || !poses(m.instanceMatrix.array, m.count).every(q => S0.has(q))) continue;
      m.instanceMatrix.array.set(src); m.instanceColor.array.set(col); m.count = n; m.visible = true; m.castShadow = ombre; m.instanceMatrix.usage = THREE.StaticDrawUsage; m.userData.mobile = false; m.userData.aFondre = 2; touche.delete(m); montres.add(m);
    }

    const partOf = m => { let r = m; while (r.parent && r.parent !== grp) r = r.parent; return r.userData.part || m.userData.part || ''; }, vues = { touche, montres, deforme, partOf, legers: new Map(), matieres: new Map() }, F = metres.map((m, i) => fiche(m, i, vues));
    const donnees = { T: { box: T.box, N: T.N, X: T.X, Y: T.Y, Z: T.Z, theme: T.theme }, niveau }, entrelace = [...vues.legers.values()].some(l => Object.values(l.attributes).some(x => x.isInterleavedBufferAttribute)); let R = null;
    if (o.souple && !entrelace) R = yield Decor.confier('alleger', [F, donnees]).then(R => { for (const l of [...R.lots.map(q => q[1]), R.sol]) if (l) { l.dyn = l.g.index.setUsage(THREE.DynamicDrawUsage); for (const k in l.g.attributes) oublier(l.g.attributes[k]); } for (const [, g, o] of R.actes) if (g && o) for (const k in g.attributes) oublier(g.attributes[k]); return R; }, e => { console.warn('allègement sur place :', e.message); return null; });
    if (!R) R = yield* fondre(F, donnees);
    const { bilan, sol } = R, jeter = new Set(); for (const [i, g] of R.actes) {
      const m = metres[i], v = m.geometry; jeter.add(v); if (!g) { m.layers.mask = 0; m.userData.fondu = true; continue; }
      for (const k in v.attributes) { const x = v.attributes[k]; if (x.isInstancedBufferAttribute || x.data && x.data.isInstancedInterleavedBuffer) g.setAttribute(k, x); } m.geometry = g;
    }
    if (sol) { const m = new THREE.Mesh(sol.g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.name = 'ombre fixe'; m.castShadow = true; m.frustumCulled = false; m.userData.part = 'allege'; let c = 0; m.onBeforeRender = () => { c = sol.g.drawRange.count; sol.g.drawRange.count = 0; }; m.onAfterRender = () => { sol.g.drawRange.count = c; }; grp.add(m); }

    for (const m of metres) m.castShadow = false; // seule « ombre fixe » se dessine dans la carte d'ombre d'un téléphone
    // three r128 refait les réglages d'une matière chaque fois qu'elle passe d'un maillage simple à des instances : chaque lot reçoit la sienne, qui suit l'originale en tout
    let idM = 1e6; const J = new Map(), jumelle = a => { let c = J.get(a); if (!c) { c = Object.create(a); Object.defineProperty(c, 'id', { value: idM++ }); J.set(a, c); } return c; }, partagees = new Set(); for (const m of metres) if (m.isInstancedMesh && !m.userData.fondu) partagees.add(m.material); for (const m of metres) if (!m.isInstancedMesh && !m.userData.fondu && partagees.has(m.material)) m.material = jumelle(m.material);
    const lots = []; for (const [i, l] of R.lots) { const f = metres[i]; l.m = new THREE.Mesh(l.g, partagees.has(f.material) ? jumelle(f.material) : f.material); l.m.receiveShadow = f.receiveShadow; l.m.renderOrder = f.renderOrder; l.m.frustumCulled = false; l.m.name = 'lot'; l.m.userData.part = 'allege'; if (f.userData.reflet === false) l.m.userData.reflet = false; l.max = f.material.fog === false || f.material.isShaderMaterial ? 1e9 : o.brume; grp.add(l.m); lots.push(l); }
    // Les pièces rangées dans un lot ne gardent rien en mémoire
    const servies = new Set(); grp.traverse(m => { if (m.geometry && !m.userData.fondu) servies.add(m.geometry); }); for (const m of metres) if (m.userData.fondu) m.geometry = vide; for (const g of jeter) if (!servies.has(g)) g.dispose();
    for (const m of metres) if (m.userData.fondu && !m.children.length && m.parent) m.parent.remove(m); else if (!touche.has(m)) { m.updateMatrix(); m.matrixAutoUpdate = false; }

    // Objets en mouvement, nombreux ou détaillés (circulation, enseignes tournantes, engins volants) : l'original n'est plus dessiné. À chaque image, ses exemplaires visibles
    // sont recopiés dans un ou deux doublures : modèle normal de près, simplifié au loin.
    const suivis = []; for (const m of touche) {
      const t = triangles(m.geometry), n = m.instanceMatrix && m.instanceMatrix.count, a = m.material; if (!m.isInstancedMesh || m.userData.fondu || m.userData.mobile || n > 260 || n < 2 || t * n < 7000 || Array.isArray(a) || a.transparent || deforme.has(m) || m.onBeforeRender !== RIEN || m.onAfterRender !== APRES || partOf(m) === 'flore' || m.matrixWorld.elements.some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-4) /* maillage posé dans un groupe déplacé : la grande roue */ || Object.values(m.geometry.attributes).some(x => x.isInstancedBufferAttribute || x.isInterleavedBufferAttribute)) continue;
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const pas = [50, 90][niveau]; let e = 1; for (let i = 0; i < n; i++) { M.fromArray(m.instanceMatrix.array, i * 16); e = Math.max(e, Math.min(20, M.getMaxScaleOnAxis())); }
      let g2 = t > 150 ? simplifier(g, +(pas * K / e).toPrecision(2)) : g; if (triangles(g2) > t * .7) g2 = g;
      const D = (g2 === g ? [g] : [g, g2]).map((h, k) => { const q = new THREE.InstancedMesh(h, a, n); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); q.instanceColor.setUsage(THREE.DynamicDrawUsage); q.count = 0; q.visible = false; q.frustumCulled = false; q.matrixAutoUpdate = false; q.receiveShadow = m.receiveShadow && !k; q.renderOrder = m.renderOrder; q.userData = { part: 'allege', mobile: true }; q.name = 'suivi'; grp.add(q); return q; });
      m.userData.fondu = 2; m.userData.couche = m.layers.mask; m.layers.mask = 0; suivis.push({ m, D, pas, r: g.boundingSphere.radius + g.boundingSphere.center.length() });
    }
    function suivre(vues, finesse = 1) {
      for (const { m, D, pas, r } of suivis) {
        let n0 = 0, n1 = 0; if (m.visible) { const A = m.instanceMatrix.array, C = m.instanceColor && m.instanceColor.array, L = pas * finesse;
          for (let i = 0; i < m.count; i++) {
            const o = i * 16, R = r * Math.max(Math.abs(A[o]) + Math.abs(A[o + 2]), Math.abs(A[o + 5]), Math.abs(A[o + 1])), x = A[o + 12], y = A[o + 13], z = A[o + 14]; if (!R) continue; let d = 1e9; for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1], e = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) - R; if (e < d && e * seuil * .5 < R && a[0] * x + a[1] * y + a[2] * z + a[3] > -R && b[0] * x + b[1] * y + b[2] * z + b[3] > -R) d = e; } if (d > 1e8) continue;
            const q = D[1] && d > L ? D[1] : D[0], k = q === D[1] ? n1++ : n0++; const B = q.instanceMatrix.array, w = k * 16; for (let j = 0; j < 16; j++) if (B[w + j] !== A[o + j]) { B[w + j] = A[o + j]; q.change = true; } if (C) { const E = q.instanceColor.array; for (let j = 0; j < 3; j++) if (E[k * 3 + j] !== C[i * 3 + j]) { E[k * 3 + j] = C[i * 3 + j]; q.change = true; } }
          } }
        for (let k = 0; k < D.length; k++) { const q = D[k], n = k ? n1 : n0; if (n > q.count) q.change = true; q.count = n; q.visible = n > 0; if (n && q.change) { q.change = false; q.instanceMatrix.updateRange.count = n * 16; q.instanceMatrix.needsUpdate = true; if (m.instanceColor) { q.instanceColor.updateRange.count = n * 3; q.instanceColor.needsUpdate = true; } } } // rien n'a bougé : rien à renvoyer
      }
    }

    // Petits groupes qui bougent : l'appel de dessin entier est évité quand aucun n'est dans le champ
    const mouvants = []; for (const m of touche) if (m.isInstancedMesh && !m.userData.fondu && !m.frustumCulled && m.instanceMatrix.count <= 200) { const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); mouvants.push({ m, c: g.boundingSphere.center.length() + g.boundingSphere.radius, couche: m.layers.mask }); }
    const MARGE = 7;
    function voir(vues) {
      for (const o of mouvants) {
        const { m } = o, D = m.instanceMatrix.array; let ok = false;
        if (m.visible) for (let i = 0; i < m.count && !ok; i++) { const k = i * 16, x = D[k + 12], y = D[k + 13], z = D[k + 14], r = o.c * Math.max(Math.sqrt(D[k] * D[k] + D[k + 1] * D[k + 1] + D[k + 2] * D[k + 2]), Math.abs(D[k + 5])) + 5; for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1]; if (a[0] * x + a[1] * y + a[2] * z + a[3] > -r && b[0] * x + b[1] * y + b[2] * z + b[3] > -r && Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2) * seuil * .5 < r) { ok = true; break; } } }
        m.layers.mask = ok ? o.couche : 0;
      }
    }
    // Les fonctions rendues gardent en vie tout ce qui les entoure : on lâche les géométries d'origine et les fiches (90 Mo à Tokyo)
    vues.legers.clear(); vues.matieres.clear(); F.length = metres.length = maison.length = formes.length = avant.length = 0; for (const s of [touche, montres, deforme, jeter, servies, partagees]) s.clear(); J.clear(); R = null;
    return {
      bilan, lots, suivre, total: 0, ombre: sol, tolerance: K, distance: d,
      // vues : [{ p, L: [plan gauche, plan droit] }] calculées par Tri
      maj(vues, finesse = 1) {
        voir(vues); this.total = 0; const L = LOIN.map(l => l * finesse), T2 = TAILLES.map(t => t / (seuil / finesse));
        for (const l of lots) { const { sph } = l; remplir(l, c => { const x = sph[c * 4], y = sph[c * 4 + 1], z = sph[c * 4 + 2], r = sph[c * 4 + 3] + MARGE; let k = 0, d0 = 1e9; for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1], e = Math.sqrt((p.x - x) ** 2 + (p.z - z) ** 2) - r; if (e > l.max || a[0] * x + a[1] * y + a[2] * z + a[3] < -r || b[0] * x + b[1] * y + b[2] * z + b[3] < -r || vues[v].masque && Masque.cache(vues[v], x, z, r - MARGE + 1, l.haut[c])) continue; const u = e < T2[0] ? 4 : e < T2[1] ? 3 : e < T2[2] ? 2 : 1; if (u > k) k = u; if (e < d0) d0 = e; } if (!k) return 0;
          let n = 0; while (n < 3 && d0 > L[n] * (l.niv[c] > n ? .9 : 1)) n++; l.niv[c] = n; return k + n * 8; }); // 10 % d'écart entre l'aller et le retour : un morceau à la limite ne change pas de finesse à chaque image
          this.total += l.g.drawRange.count / 3; }
      },
      majOmbre(x, z, R) { if (sol) remplir(sol, c => Math.hypot(sol.sph[c * 4] - x, sol.sph[c * 4 + 2] - z) < R + sol.sph[c * 4 + 3] ? 4 : 0); },
    };
  }
  // Attribut compact (octets, demi-flottants) rendu en flottants
  function flotter(a, nom) {
    const S = a.array; if (S instanceof Float32Array) return a; const t = nom === 'normal' ? 3 : a.itemSize, n = a.count, R = new Float32Array(n * t), h = v => { const e = v >> 10 & 31, m = v & 1023; return (v & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m / 1024 * 6.103515625e-5); }, oct = S instanceof Int8Array;
    for (let i = 0; i < n; i++) for (let j = 0; j < t; j++) { const v = S[i * a.itemSize + j]; R[i * t + j] = oct ? v / 127 : a.normalized ? v / 65535 : h(v); } return new THREE.BufferAttribute(R, t);
  }
  /* Objets animés du décor (véhicules, engins, animaux) : trop fins pour un petit écran. Les plus lourds perdent les triangles que l'on n'y voit pas (Garage.fondre).
     Calculé dans l'atelier : l'objet garde sa forme d'origine en attendant. */
  alleger.moderer = (grp, niveau) => {
    if (typeof Garage === 'undefined' || !Decor.tache) return; const cap = [900, 2600][niveau], L = new Map();
    grp.traverse(m => { if (!m.isInstancedMesh || !m.userData.mobile || m.userData.fondu || m.userData.tri || / loin$/.test(m.name)) return; const g = m.geometry, t = triangles(g); if (t > cap * 1.3 && Object.values(g.attributes).every(a => !a.isInterleavedBufferAttribute && (a.array instanceof Float32Array || a.array instanceof Uint16Array || a.array instanceof Int8Array))) (L.get(g) || L.set(g, []).get(g)).push(m); });
    if (!L.size) return; const G = [...L.keys()], args = G.map(g => { const q = new THREE.BufferGeometry(); for (const k in g.attributes) if (!g.attributes[k].isInstancedBufferAttribute) q.setAttribute(k, flotter(g.attributes[k], k)); q.setIndex(g.index); return [q, [Math.max(cap, triangles(g) * .3 | 0)], .08]; });
    Decor.tache('fonte', [args], () => args.map(([q, [n], tol]) => [Garage.fondre(q, n, tol)]), R => R.forEach(([q], i) => { const g = G[i]; if (!q || triangles(q) > triangles(g) * .85) return; if (World.log) alleger.moins = (alleger.moins || 0) + 1; for (const k in g.attributes) if (g.attributes[k].isInstancedBufferAttribute) q.setAttribute(k, g.attributes[k]); q.boundingSphere = g.boundingSphere; q.userData = g.userData; for (const m of L.get(g)) if (m.geometry === g) m.geometry = q; }));
  };
  alleger.simplifier = simplifier; alleger.calcul = (F, o) => fini(fondre(F, o)); return alleger;
};
const Allege = AtelierAllege(); Decor.noyau('alleger', () => `(${AtelierAllege})().calcul`); Decor.noyau('simplifier', () => `(${AtelierAllege})().simplifier`);

/* Découpe des grands maillages en cases de terrain, avec leurs versions lointaines. Calcul pur, autonome : fait dans l'atelier pendant un chargement souple (voir kit.js). */
const AtelierTranches = () => {
  'use strict';
  // Sommets voisins réunis : chaque sommet est remplacé par le premier de sa case (même direction, même couleur, mêmes réglages)
  function reduire(W, n, t, I0, tol, N, autres, U) {
    let tm = 1024; while (tm < n * 1.6) tm *= 2; const rep = new Int32Array(n), T = new Int32Array(tm).fill(-1), H1 = new Int32Array(n), H2 = new Int32Array(n), f = 1 / tol;
    const NA = N && N.a, ns = N && N.k, ne = N ? N.z ? 1.6 / (NA.BYTES_PER_ELEMENT === 1 ? 127 : 32767) : 1.6 : 0;
    for (let i = 0; i < n; i++) {
      const x = Math.round(W[i * 3] * f), y = Math.round(W[i * 3 + 1] * f), z = Math.round(W[i * 3 + 2] * f);
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791), h2 = Math.imul(x, 2654435) + Math.imul(y, 40503) + z | 0;
      if (N) { const q = Math.round(NA[i * ns] * ne) * 25 + Math.round(NA[i * ns + 1] * ne) * 5 + Math.round(NA[i * ns + 2] * ne); h = Math.imul(h ^ q, 0x2c1b3c6d); h2 = Math.imul(h2, 31) + q | 0; }
      H1[i] = h; H2[i] = h2;
    }
    for (const { a: A, k: s, z } of autres) { const ech = z ? 7 / (A.BYTES_PER_ELEMENT === 1 ? 255 : 65535) : 7; for (let i = 0, o = 0; i < n; i++) { let h = H1[i], h2 = H2[i]; for (let j = 0; j < s; j++) { const q = Math.round(A[o++] * ech); h = Math.imul(h ^ q, 0x01000193); h2 = Math.imul(h2, 31) + q | 0; } H1[i] = h; H2[i] = h2; } }
    if (U) for (let i = 0; i < n; i++) { const q = Math.floor(U.a[i * U.k]) * 7919 + Math.floor(U.a[i * U.k + 1]); H1[i] = Math.imul(H1[i] ^ q, 0x01000193); H2[i] = H2[i] * 31 + q | 0; } // case de texture : pas trop d'étirement
    for (let i = 0; i < n; i++) { const h = H1[i], h2 = H2[i]; let q = (h ^ h >>> 15) & tm - 1, r; while ((r = T[q]) >= 0 && (H1[r] !== h || H2[r] !== h2)) q = q + 1 & tm - 1; if (r < 0) T[q] = r = i; rep[i] = r; }
    const J = new Uint32Array(t * 3), garde = new Uint8Array(t); let nb = 0;
    for (let k = 0, o = 0; k < t; k++, o += 3) { const a = rep[I0 ? I0[o] : o], b = rep[I0 ? I0[o + 1] : o + 1], c = rep[I0 ? I0[o + 2] : o + 2]; if (a === b || b === c || a === c) continue; garde[k] = 1; J[o] = a; J[o + 1] = b; J[o + 2] = c; nb += 3; }
    return { J, garde, nb };
  }
  // o : voir candidat() dans Tranches. Rend { nc, sph, haut, N: [{ src, deb, d }] }, ou null si la découpe n'apporte rien
  function decouper({ P, N, U, autres, I, t, e, C, marge, loin, K }) {
    const p = P.a, pk = P.k, n = p.length / pk | 0, W = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = p[i * pk], y = p[i * pk + 1], z = p[i * pk + 2]; for (let j = 0; j < 3; j++) W[i * 3 + j] = e[j] * x + e[4 + j] * y + e[8 + j] * z + e[12 + j]; }
    const cases = new Map(), de = new Uint16Array(t); let B = new Float64Array(6 * 512).fill(1e9), cle0 = NaN, id = 0; // boîte d'une case : minimums, puis minimums des opposés
    for (let k = 0; k < t; k++) {
      const a = (I ? I[k * 3] : k * 3) * 3, b = (I ? I[k * 3 + 1] : k * 3 + 1) * 3, c = (I ? I[k * 3 + 2] : k * 3 + 2) * 3, cle = Math.floor((W[a] + W[b] + W[c]) / 3 / C) * 8192 + Math.floor((W[a + 2] + W[b + 2] + W[c + 2]) / 3 / C);
      if (cle !== cle0) { cle0 = cle; id = cases.get(cle); if (id === undefined) { id = cases.size; if (id > 60000) return null; cases.set(cle, id); if (id * 6 + 6 > B.length) { const G = new Float64Array(B.length * 2).fill(1e9); G.set(B); B = G; } } }
      de[k] = id; const o = id * 6; for (let j = 0; j < 3; j++) { const u = W[a + j], v = W[b + j], w = W[c + j], mi = u < v ? u < w ? u : w : v < w ? v : w, ma = u > v ? u > w ? u : w : v > w ? v : w; if (mi < B[o + j]) B[o + j] = mi; if (-ma < B[o + 3 + j]) B[o + 3 + j] = -ma; }
    }
    const nc = cases.size; if (nc < 3) return null; const sph = new Float32Array(nc * 4), haut = new Float32Array(nc);
    for (let i = 0; i < nc; i++) { const o = i * 6, dx = -B[o + 3] - B[o], dy = -B[o + 4] - B[o + 1], dz = -B[o + 5] - B[o + 2]; sph[i * 4] = B[o] + dx / 2; sph[i * 4 + 1] = B[o + 1] + dy / 2; sph[i * 4 + 2] = B[o + 2] + dz / 2; sph[i * 4 + 3] = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2 + marge; haut[i] = -B[o + 4]; }
    const Type = n > 65535 ? Uint32Array : Uint16Array, ranger = (J, garde) => { // triangles rangés par case
      const deb = new Uint32Array(nc + 1); let q = 0; for (let k = 0; k < t; k++) if (!garde || garde[k]) { deb[de[k] + 1] += 3; q += 3; } for (let i = 0; i < nc; i++) deb[i + 1] += deb[i]; const pos = deb.slice(), src = new Type(q);
      for (let k = 0; k < t; k++) if (!garde || garde[k]) { const o = pos[de[k]], u = k * 3; pos[de[k]] += 3; if (J) { src[o] = J[u]; src[o + 1] = J[u + 1]; src[o + 2] = J[u + 2]; } else { src[o] = u; src[o + 1] = u + 1; src[o + 2] = u + 2; } } return { src, deb }; };
    const L = [ranger(I, null)]; let nb = t * 3; for (const d of loin) { const F = reduire(W, n, t, I, d * K, N, autres, U); if (F.nb < nb * .72) { const r = ranger(F.J, F.garde); r.d = d; nb = F.nb; L.push(r); } }
    return { nc, sph, haut, N: L };
  }
  return { decouper };
};
const Decoupe = AtelierTranches(); Decor.noyau('decouper', () => `(${AtelierTranches})().decouper`);

/* Qualités 2 et 3 : la même image avec moins de triangles.
   - tranches : les grands maillages fixes (chaussée, terrain, glissières) sont rangés par cases de terrain ; seules les cases vues partent à la carte,
     et les cases lointaines utilisent une version où les sommets distants de moins d'un point à l'écran sont réunis (mêmes sommets, index plus court) ;
   - doublures : les objets en série que chaque décor gère lui-même gardent leur maillage d'origine, qui n'est plus dessiné. Ses exemplaires visibles sont
     recopiés dans une doublure proche et une ou deux doublures simplifiées. Les petites plantes s'éclaircissent au loin en rapetissant : rien n'apparaît d'un coup ;
   - ombres, reflets et sonde ont leurs propres listes : les cases et objets de leur zone seulement. */
const Tranches = (() => {
  'use strict';
  const M = new THREE.Matrix4(), V = new THREE.Vector3(), RIEN = THREE.Object3D.prototype.onBeforeRender, APRES = THREE.Object3D.prototype.onAfterRender;
  const nbTri = g => (g.index ? g.index.count : g.attributes.position.count) / 3, identite = m => m.matrixWorld.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-4);
  const enSerie = g => Object.values(g.attributes).some(a => a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute);
  const PLANTES = /^(flore|plantes|bord|bords)$/, MARGE = 3;

  // Générateur : `yield` rend la main à la page pendant un chargement souple
  return function* (grp, niveau, brume, masque) {
    const K = niveau > 2 ? .0008 : .0011, LOIN = niveau > 2 ? [55, 170] : [42, 130], fixes = [], series = [], usage = new Map(); let total = 0, vues = [], miroir = false;
    grp.updateMatrixWorld(true); grp.traverse(m => { if (m.geometry) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1); });
    const metres = []; grp.traverse(m => { if (m.isMesh && !m.isReflector && !Array.isArray(m.material) && !/^(gens|traces|feuilles|allege)$/.test(m.userData.part) && m.geometry.attributes.position && !m.material.wireframe) metres.push(m); });
    /* ---------- grands maillages fixes ---------- */
    // Ce qu'il faut savoir d'un maillage pour le découper, ou null s'il doit rester entier
    function candidat(m) {
      const g = m.geometry, p = g.attributes.position, t = nbTri(g); if (m.userData.indexPropre) return null; /* ce maillage change lui-même d'index : le découper laisserait des trous */ if (t < 2500 || usage.get(g) > 1 || g.groups.length || g.drawRange.count < Infinity || p.isInterleavedBufferAttribute || p.usage === THREE.DynamicDrawUsage || enSerie(g) || g.morphAttributes.position || !(m.material.isMeshStandardMaterial || m.material.isMeshBasicMaterial || m.material.isMeshLambertMaterial) || m.material.transparent || m.onAfterRender !== APRES) return null;
      if (!g.boundingSphere) g.computeBoundingSphere(); const R = g.boundingSphere.radius * m.matrixWorld.getMaxScaleOnAxis(); if (R < 45) return null;
      const lire = k => { const a = g.attributes[k]; return a && { a: a.array, k: a.itemSize, z: a.normalized }; }, alpha = m.material.alphaTest || m.material.alphaMap, loin = !alpha && t > 6000;
      const autres = loin ? Object.keys(g.attributes).filter(k => k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'uv2').map(lire) : [];
      return { P: lire('position'), N: loin ? lire('normal') : null, U: loin && (m.material.map || m.material.normalMap) ? lire('uv') : null, autres, I: g.index ? g.index.array : null, t, e: Array.from(m.matrixWorld.elements), C: R > 2200 ? 110 : R > 350 ? 38 : 30, marge: MARGE, loin: loin ? LOIN : [], K };
    }
    function tranche(m, r) { // r : le découpage calculé par AtelierTranches
      if (!r) return null; const g = m.geometry, n = g.attributes.position.count;
      const lot = { haut: r.haut, lourd: partOf(m) === 'rue' && nbTri(g) > 38000, m, g, N: r.N, nc: r.nc, sph: r.sph, origine: g.index, max: m.material.fog === false ? 1e9 : brume, mat: m.matrixWorld.clone(), Type: n > 65535 ? Uint32Array : Uint16Array, nI: nbTri(g) * 3 | 0, listes: {}, avant: null, frustum: m.frustumCulled }; m.frustumCulled = false; lot.vue = liste(lot, 'vue'); g.setIndex(lot.vue.a); return lot;
    }
    const liste = (l, nom) => l.listes[nom] ||= (() => { const a = new THREE.BufferAttribute(new l.Type(nom === 'vue' ? l.nI : 3), 1); a.setUsage(THREE.DynamicDrawUsage); return { a, niv: new Uint8Array(l.nc), cle: 0, n: 0 }; })();
    // voit(case) : 0 rien, sinon 1 + finesse voulue
    function remplir(l, nom, voit) {
      const q = liste(l, nom), { N, nc } = l; let cle = 7, n = 0; for (let c = 0; c < nc; c++) { const k = Math.min(voit(c, q.niv[c]), N.length); q.niv[c] = k; if (k) { cle = Math.imul(cle, 31) + c * 4 + k | 0; n += N[k - 1].deb[c + 1] - N[k - 1].deb[c]; } }
      if (cle === q.cle) return q; q.cle = cle; q.n = n; if (n > q.a.array.length) { const a = new THREE.BufferAttribute(new l.Type(Math.min(l.nI, Math.ceil(n * 1.5))), 1); a.setUsage(THREE.DynamicDrawUsage); perimes.push(q.a); q.a = a; if (nom === 'vue') l.g.setIndex(a); } const D = q.a.array; let o = 0;
      for (let c = 0; c < nc; c++) { const k = q.niv[c]; if (!k) continue; let { src, deb } = N[k - 1], a = deb[c], b = deb[c + 1]; while (c + 1 < nc && q.niv[c + 1] === k) b = deb[++c + 1]; if (b > a) { D.set(src.subarray(a, b), o); o += b - a; } } // cases voisines : une seule copie
      if (n) { q.a.updateRange.count = n; q.a.needsUpdate = true; } return q;
    }
    const perimes = [];
    const niveauDe = (l, d, avant) => { let k = 1; while (k < l.N.length && d > l.N[k].d * (avant > k ? .93 : 1)) k++; return k; };

    /* ---------- objets en série ---------- */
    function preparer(m) { // versions simplifiées à fabriquer pour ce lot, ou null s'il garde son propre affichage
      const g = m.geometry, t = nbTri(g), cap = m.instanceMatrix.count, a = m.material; if (m.userData.tri || t * cap < 5000 || cap < 2 || m.layers.mask !== 1 || a.transparent || enSerie(g) || m.onBeforeRender !== RIEN || m.onAfterRender !== APRES || !identite(m) || /^(saut feux)$/.test(m.name)) return null;
      if (!g.boundingSphere) g.computeBoundingSphere(); let e = 0; const A = m.instanceMatrix.array; for (let i = 0; i < cap; i++) { M.fromArray(A, i * 16); if (A[i * 16 + 15]) e = Math.max(e, M.getMaxScaleOnAxis()); } if (!(e > 0)) e = 1.6; e = Math.min(e, 12);
      const coupe = a.alphaTest || a.alphaMap || a.map; return !coupe && t >= 60 && t * cap > 30000 ? (t * cap > 60000 ? LOIN : [LOIN[0] * 1.3]).map(d => [d, +(d * K / e).toPrecision(2)]) : [];
    }
    function serie(m, L) {
      const g = m.geometry, t = nbTri(g), cap = m.instanceMatrix.count, a = m.material, G = [g], D = [0]; let tA = t; for (const [d, tol] of L) { const s = Allege.simplifier(g, tol), ts = nbTri(s); if (ts < tA * .66 && (tA - ts) * cap > 6000) { G.push(s); D.push(d); tA = ts; } }
      const part = partOf(m), poids = t * cap, muet = m.userData.reflet === false || part === 'flore' && poids > 90000 || part === 'rue' && poids > 38000 || part === 'ciel' && poids > 30000;
      const creer = (h, nom) => { const q = new THREE.InstancedMesh(h, a, 1); q.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (m.instanceColor) { q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); q.instanceColor.setUsage(THREE.DynamicDrawUsage); } q.count = 0; q.visible = false; q.frustumCulled = false; q.matrixAutoUpdate = false; q.receiveShadow = m.receiveShadow; q.renderOrder = m.renderOrder; q.name = nom; q.userData = { part, mobile: true }; if (muet) q.userData.reflet = false; q.customDepthMaterial = m.customDepthMaterial; q.vus = new Float64Array(cap).fill(-1); (m.parent || grp).add(q); return q; };
      const F = G.map((h, i) => creer(h, (m.name || part) + (i ? ' loin' : ' pres'))), s = { m, F, D, t: G.map(nbTri), c: g.boundingSphere.center.length() + g.boundingSphere.radius, creer, G, O: null, version: -1, nb: -1, vu: false, clair: PLANTES.test(part) && cap > 250 && t < 700 ? (niveau > 2 ? 62 : 46) : 0, max: a.fog === false ? 1e9 : brume, cle: -1 };
      m.layers.mask = 0; m.userData.double = s; return s;
    }
    function partOf(m) { let q = m; while (q.parent && q.parent !== grp) q = q.parent; return q.userData.part || m.userData.part || ''; }
    const rayon = (A, o, c) => c * Math.sqrt(Math.max(A[o] * A[o] + A[o + 1] * A[o + 1] + A[o + 2] * A[o + 2], A[o + 4] * A[o + 4] + A[o + 5] * A[o + 5] + A[o + 6] * A[o + 6], A[o + 8] * A[o + 8] + A[o + 9] * A[o + 9] + A[o + 10] * A[o + 10]));
    // Pose l'exemplaire i de la source au rang k ; f : taille (1, ou moins quand il s'efface)
    function copier(q, k, A, C, i, f, neuf) { const v = i + (f < 1 ? f * .5 : .75); if (!neuf && q.vus[k] === v) return; q.vus[k] = v; q.change = true; const o = i * 16, w = k * 16, B = q.instanceMatrix.array; for (let j = 0; j < 16; j++) B[w + j] = A[o + j]; if (f < 1) for (let j = 0; j < 11; j++) if (j % 4 < 3) B[w + j] *= f; if (C) { const E = q.instanceColor.array; E[k * 3] = C[i * 3]; E[k * 3 + 1] = C[i * 3 + 1]; E[k * 3 + 2] = C[i * 3 + 2]; } }
    function envoyer(q, n, couleur) { q.count = n; q.visible = n > 0; if (n && q.change) { q.instanceMatrix.updateRange.count = n * 16; q.instanceMatrix.needsUpdate = true; if (couleur) { q.instanceColor.updateRange.count = n * 3; q.instanceColor.needsUpdate = true; } } q.change = false; }
    const rangs = [0, 0, 0], cachee = (x, z, r, top) => { for (let v = 0; v < vues.length; v++) if (!masque.cache(vues[v], x, z, r, top)) return false; return vues.length > 0; };
    function suivre(s, bouge) {
      const { m, F, D } = s, ver = m.instanceMatrix.version + (m.instanceColor ? m.instanceColor.version : 0), neuf = ver !== s.version; if (!m.visible || !m.count) { for (const q of F) { q.visible = false; q.count = 0; } s.nb = -1; s.version = -1; return; } if (!neuf && !bouge && s.nb === m.count) return; s.version = ver; s.nb = m.count;
      const A = m.instanceMatrix.array, C = m.instanceColor && m.instanceColor.array, R0 = s.c, nv = F.length; rangs[0] = rangs[1] = rangs[2] = 0;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16, x = A[o + 12], y = A[o + 13], z = A[o + 14], r = rayon(A, o, R0); if (!r) continue; const R = r + 1.2; let d = 1e12;
        for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1], q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < d && (a[0] * x + a[1] * y + a[2] * z + a[3] > -R && b[0] * x + b[1] * y + b[2] * z + b[3] > -R || miroir && a[0] * x - a[1] * y + a[2] * z + a[3] > -R && b[0] * x - b[1] * y + b[2] * z + b[3] > -R)) d = q; }
        if (d > 1e11) continue; d = Math.sqrt(d); let fin = Math.min(s.max + r, r * 270); if (s.clair) { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; fin = Math.min(fin, Math.max(26, Math.min(r, 1.6) * s.clair / (.16 + .84 * (h - Math.floor(h))))); }
        if (d > fin) continue; if (masque && cachee(x, z, r, y + r)) continue; const f = d > fin * .8 && fin < s.max ? Math.max(.125, Math.min(1, Math.ceil((1 - d / fin) * 40) / 8)) : 1; let k = 0; while (k + 1 < nv && d - r > D[k + 1]) k++; copier(F[k], rangs[k]++, A, C, i, f, neuf);
      }
      for (let k = 0; k < nv; k++) { envoyer(F[k], rangs[k], C); }
    }

    /* ---------- voitures et arbres dans l'ombre et le reflet ----------
       Ombre : toutes les pièces d'une voiture qui bougent ensemble forment un seul volume, simplifié à la finesse de la carte d'ombre. Reflet : pièces simplifiées, sans vitres. */
    const autos = [], nu = g => { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); if (g.drawRange.count < Infinity) q.setDrawRange(g.drawRange.start, g.drawRange.count); return q; };
    const reunis = L => { let n = 0, k = 0; for (const g of L) { n += g.attributes.position.count; k += nbTri(g) * 3; } const P = new Float32Array(n * 3), I = new Uint32Array(k); let b = 0, o = 0; for (const g of L) { const p = g.attributes.position, c = p.count; for (let i = 0; i < c; i++) { P[(b + i) * 3] = p.getX(i); P[(b + i) * 3 + 1] = p.getY(i); P[(b + i) * 3 + 2] = p.getZ(i); } const m = nbTri(g) * 3, A = g.index && g.index.array; for (let i = 0; i < m; i++) I[o++] = (A ? A[i] : i) + b; b += c; } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setIndex(new THREE.BufferAttribute(I, 1)); return q; };
    // Simplifie dans l'atelier si le chargement est souple (l'original sert en attendant), sinon tout de suite ; poser(résultat)
    let envoyes = []; const simplifie = (g, tol, poser) => { if (Decor.etat.souple) envoyes.push(Decor.confier('simplifier', [g, tol]).catch(() => Allege.simplifier(g, tol)).then(poser)); else poser(Allege.simplifier(g, tol)); }, tous = () => { const L = envoyes; envoyes = []; return Promise.all(L); };
    function* preparerAutos(scene) {
      for (const G of scene.children) { if (!G.isGroup || G === grp) continue; const L = G.children.filter(m => m.isInstancedMesh && m.geometry.attributes.iSty); if (!L.length) continue; const lots = new Map(); for (const m of L) { const k = m.geometry.attributes.iSty.data; (lots.get(k) || lots.set(k, []).get(k)).push(m); }
        for (const A of lots.values()) { if (Decor.souffle()) yield; const garde = A[0].userData.auto; if (garde) { autos.push(garde); continue; } const C = A.filter(m => m.castShadow || m.userData.ombre), chef = C.reduce((a, m) => !a || nbTri(m.geometry) > nbTri(a.geometry) ? m : a, null), o = { A, C, chef, g: null, refl: null }; A[0].userData.auto = o; autos.push(o); if (C.length) simplifie(reunis(C.map(m => m.geometry)), .035, q => { o.g = q; });
          if (miroirVoulu) o.refl = A.map((m, i) => { const g = m.geometry, t = nbTri(g); if (m.material.transparent || t < 900) return m.material.transparent ? 0 : g; if (Decor.souffle && m.geometry.attributes.uv && m.material.map) return g; let R = g; simplifie(socle(g), .045, q => { if (nbTri(q) > t * .75) return; for (const k in g.attributes) if (!q.attributes[k]) q.setAttribute(k, g.attributes[k]); R = q; if (o.refl) o.refl[i] = q; }); return R; }); } }
      if (envoyes.length) yield tous();
    }
    const socle = g => { const q = new THREE.BufferGeometry(), n = g.attributes.position.count; for (const k in g.attributes) { const a = g.attributes[k]; if (a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.count !== n) continue; q.setAttribute(k, a); } q.setIndex(g.index); return q; };
    let miroirVoulu = false; const change = []; const troquer = (m, g) => { change.push(m, m.geometry, m.visible); if (g) m.geometry = g; else m.visible = false; };
    const defaire = () => { for (let i = 0; i < change.length; i += 3) { change[i].geometry = change[i + 1]; change[i].visible = change[i + 2]; } change.length = 0; };
    const autosOmbre = () => { for (const o of autos) if (o.g && o.chef.visible && o.chef.parent.visible && o.chef.castShadow) for (const m of o.C) troquer(m, m === o.chef ? o.g : null); for (const q of arbres) if (q.m.visible) troquer(q.m, q.g); };
    const arbres = [];

    /* ---------- passes à part : ombre du soleil, reflet de la route, sonde des carrosseries ---------- */
    const axeX = new THREE.Vector3(), axeY = new THREE.Vector3(), but = new THREE.Vector3();
    function ombres(soleil) {
      autosOmbre();
      const n = V.copy(soleil.position).sub(but.copy(soleil.target.position)).normalize(), c = soleil.shadow.camera.right; axeX.set(0, 1, 0).cross(n).normalize(); axeY.copy(n).cross(axeX);
      const u0 = but.dot(axeX), v0 = but.dot(axeY), dedans = (x, y, z, r) => Math.abs(x * axeX.x + y * axeX.y + z * axeX.z - u0) < c + r && Math.abs(x * axeY.x + y * axeY.y + z * axeY.z - v0) < c + r;
      for (const l of fixes) if (l.m.castShadow && l.m.visible) { const { sph } = l; poser(l, remplir(l, 'ombre', k => dedans(sph[k * 4], sph[k * 4 + 1], sph[k * 4 + 2], sph[k * 4 + 3]) ? 2 : 0)); }
      const cle = Math.round(u0) + ':' + Math.round(v0);
      for (const s of series) {
        const { m } = s; if (!m.castShadow || !m.visible || !m.count) { if (s.O) s.O.visible = false; continue; } const q = s.O ||= Object.assign(s.creer(s.G[Math.min(1, s.G.length - 1)], 'ombre'), { castShadow: true }), ver = m.instanceMatrix.version + ':' + m.count; if (q.cle === cle && q.ver === ver) { q.visible = q.count > 0; continue; } const neuf = q.ver !== ver; q.cle = cle; q.ver = ver;
        const A = m.instanceMatrix.array; let k = 0; for (let i = 0; i < m.count; i++) { const o = i * 16, r = rayon(A, o, s.c); if (r && dedans(A[o + 12], A[o + 13], A[o + 14], r + 1)) copier(q, k++, A, null, i, 1, neuf); } envoyer(q, k, null);
      }
    }
    const poser = (l, q) => { if (!l.pose) { l.pose = true; l.garde = l.m.visible; } l.g.setIndex(q.a); l.g.setDrawRange(0, q.n); if (!q.n) l.m.visible = false; };
    const autour = (p, R, k0) => { for (const l of fixes) if (l.m.visible && l.m.userData.reflet !== false) { const { sph } = l; poser(l, remplir(l, k0, k => { const d = Math.hypot(sph[k * 4] - p.x, sph[k * 4 + 2] - p.z) - sph[k * 4 + 3]; return d > R ? 0 : niveauDe(l, d * 2.5, 0); })); } };
    const rendre = () => { defaire(); for (const l of fixes) if (l.pose) { l.pose = false; l.m.visible = l.garde; l.g.setIndex(l.vue.a); l.g.setDrawRange(0, l.vue.n); } for (const s of series) if (s.O) s.O.visible = false; };
    const sortir = l => { l.g.setIndex(l.origine); l.g.setDrawRange(0, Infinity); l.m.frustumCulled = l.frustum; fixes.splice(fixes.indexOf(l), 1); };
    // Fusion : les maillages fixes d'une même matière et de mêmes réglages partent en un seul appel (chaussée et bords, rue, terrain)
    const boue = metres.some(m => partOf(m) === 'bords'), familles = new Map(); for (const m of metres) { // boue : les morceaux de terrain s'allument et s'éteignent un à un
      const g = m.geometry, p = g.attributes.position; if (m.isInstancedMesh || !(boue ? /^(route|rue)$/ : /^(route|rue|terrain)$/).test(partOf(m)) || !m.visible || m.children.length || m.parent !== grp || m.customDepthMaterial || m.material.transparent || !m.material.isMeshStandardMaterial || m.onBeforeRender !== RIEN || m.onAfterRender !== APRES || !identite(m) || usage.get(g) > 1 || g.groups.length || g.drawRange.count < Infinity || enSerie(g) || p.usage === THREE.DynamicDrawUsage || g.morphAttributes.position || m.layers.mask !== 1) continue;
      const cle = [partOf(m), m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, m.userData.reflet === false, partOf(m) === 'rue' && nbTri(g) > 38000, ...Object.keys(g.attributes).sort().map(k => { const a = g.attributes[k]; return k + a.itemSize + a.array.constructor.name + a.normalized; })].join(); (familles.get(cle) || familles.set(cle, []).get(cle)).push(m);
    }
    for (const L of familles.values()) {
      if (L.length < 2) continue; if (Decor.souffle()) yield; const g = new THREE.BufferGeometry(), a0 = L[0].geometry.attributes; let nv = 0, ni = 0; for (const m of L) { nv += m.geometry.attributes.position.count; ni += nbTri(m.geometry) * 3; }
      for (const k in a0) { const A = new a0[k].array.constructor(nv * a0[k].itemSize); let e = 0; for (const m of L) { A.set(m.geometry.attributes[k].array, e); e += m.geometry.attributes[k].array.length; } g.setAttribute(k, a0[k].isFloat16BufferAttribute ? new THREE.Float16BufferAttribute(A, a0[k].itemSize, a0[k].normalized) : new THREE.BufferAttribute(A, a0[k].itemSize, a0[k].normalized)); }
      const I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); let b = 0, o = 0; for (const m of L) { const q = m.geometry, n = nbTri(q) * 3, A = q.index && q.index.array; for (let i = 0; i < n; i++) I[o++] = (A ? A[i] : i) + b; b += q.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1));
      const f = new THREE.Mesh(g, L[0].material); f.castShadow = L[0].castShadow; f.receiveShadow = L[0].receiveShadow; f.renderOrder = L[0].renderOrder; f.name = 'fusion'; f.userData = { part: partOf(L[0]), reflet: L[0].userData.reflet }; grp.add(f); f.updateMatrixWorld(true); usage.set(g, 1); for (const m of L) { m.layers.mask = 0; m.userData.fondu = true; metres.splice(metres.indexOf(m), 1); } metres.push(f);
    }
    // Les calculs lourds partent dans l'atelier quand le chargement est souple ; sinon, ou s'il est en panne, tout est fait ici
    const aSerier = [], aCouper = [], jobs = [], souple = Decor.etat.souple; for (const m of metres) {
      if (m.isInstancedMesh) { const L = preparer(m); if (L) { aSerier.push([m, L]); if (souple) for (const [, tol] of L) if (!Allege.simplifier.pret(m.geometry, tol)) { jobs.push(Decor.confier('simplifier', [m.geometry, tol]).then(q => Allege.simplifier.garder(m.geometry, tol, q), () => {})); Allege.simplifier.garder(m.geometry, tol, null); } } }
      else { const o = candidat(m); if (o) { const c = { m, o, r: undefined }; aCouper.push(c); if (souple) jobs.push(Decor.confier('decouper', [o]).then(r => { c.r = r; }, () => {})); } }
    }
    if (jobs.length) yield Promise.all(jobs);
    for (const c of aCouper) { if (Decor.souffle()) yield; if (c.r === undefined) c.r = Decoupe.decouper(c.o); const t = tranche(c.m, c.r); c.o = c.r = null; if (t) fixes.push(t); }
    for (const [m, L] of aSerier) { if (Decor.souffle()) yield; const s = serie(m, L); series.push(s); }
    for (const m of metres) if (m.isInstancedMesh && m.castShadow && !m.material.alphaTest && !m.material.alphaMap && !m.customDepthMaterial && !m.userData.tri && !m.userData.double && nbTri(m.geometry) > 900) { let e = 0; const A = m.instanceMatrix.array; for (let i = 0; i < m.instanceMatrix.count; i++) { M.fromArray(A, i * 16); e = Math.max(e, M.getMaxScaleOnAxis()); } if (Decor.souffle()) yield; simplifie(reunis([m.geometry]), +(.06 / Math.max(.8, Math.min(e || 1.5, 8))).toPrecision(2), g => { if (nbTri(g) < nbTri(m.geometry) * .75) arbres.push({ m, g }); }); }
    if (envoyes.length) yield tous();
    const api = {
      autos: function* (scene, reflet) { miroirVoulu = reflet; autos.length = 0; yield* preparerAutos(scene); },
      fixes, series, get total() { return total; }, ombres, rendre, autour, sonde: p => autour(p, 190, 'sonde'), miroir: p => { autour(p, 120, 'miroir'); for (const o of autos) if (o.refl) o.A.forEach((m, i) => { if (m.visible && o.refl[i] !== m.geometry) troquer(m, o.refl[i] || null); }); for (const l of fixes) if (l.lourd && l.m.visible) { if (!l.pose) poser(l, l.vue); l.m.visible = false; } }, // un décor de rue très détaillé ne se voit pas dans un reflet flou
      // vues : calculées par Tri ; bouge : la caméra a changé depuis la dernière fois
      maj(vs, bouge, mir) {
        vues = vs; miroir = mir; if (perimes.length) perimes.length = 0;
        for (const s of series) suivre(s, bouge); if (!bouge) return;
        for (let i = fixes.length - 1; i >= 0; i--) if (!fixes[i].m.matrixWorld.equals(fixes[i].mat)) sortir(fixes[i]); // posé dans un groupe qui bouge
        for (const l of fixes) { if (!l.m.visible) continue; const { sph } = l, q = remplir(l, 'vue', (c, av) => { const x = sph[c * 4], y = sph[c * 4 + 1], z = sph[c * 4 + 2], r = sph[c * 4 + 3]; let d = 1e9; for (let v = 0; v < vues.length; v++) { const p = vues[v].p, a = vues[v].L[0], b = vues[v].L[1]; if (a[0] * x + a[1] * y + a[2] * z + a[3] < -r || b[0] * x + b[1] * y + b[2] * z + b[3] < -r) continue; const e = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) - r; if (e < d) d = e; } return d > l.max || masque && d > 16 && cachee(x, z, r, l.haut[c]) ? 0 : niveauDe(l, d, av); }); l.g.setDrawRange(0, q.n); }
      },
    };
    return api;
  };
})();

/* L'appareil du joueur : ce qu'il peut tenir, matières légères, résolution variable, préparation des shaders, ménage en mémoire. */
const Appareil = (() => {
  'use strict';
  const dit = q => typeof matchMedia === 'function' && matchMedia(q).matches;

  /* ---------- profil ---------- */
  // conseil : qualité de départ, 0 à 3. Se fie au doigt, à la mémoire, aux cœurs et au nom de la carte graphique (quand le navigateur le donne)
  function lire(gl) {
    const n = navigator, i = gl.getExtension('WEBGL_debug_renderer_info'), carte = String((i && gl.getParameter(i.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''), memoire = n.deviceMemory || 0, coeurs = n.hardwareConcurrency || 4;
    const trouble = !!n.brave || !i; /* Brave et consorts tirent au sort le nombre de cœurs et la mémoire : ces deux nombres ne disent rien */ const doigt = dit('(pointer: coarse)') && !dit('(any-pointer: fine)'), mobile = doigt || /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1), num = r => { const m = carte.match(r); return m ? +m[1] : 0; }, adreno = num(/Adreno\D*(\d{3})/i), mali = num(/Mali-G(\d+)/i);
    const vieux = (adreno && adreno < 610) || /Mali-(4|T)|PowerVR.*(GE|SGX|Rogue G6)|Adreno.*3\d\d/i.test(carte) || (mali && mali < 57 && mali > 9), fort = adreno >= 730 || (mali >= 710 && mali < 1000) || /Apple/i.test(carte) || /Immortalis|Xclipse/i.test(carte), faible = vieux || !trouble && ((memoire && memoire <= 2) || coeurs <= 2);
    const conseil = mobile ? faible ? 0 : 1 : faible && memoire && memoire <= 2 ? 1 : /Intel.*(HD|UHD) Graphics|Mali|Adreno|PowerVR|VideoCore/i.test(carte) ? 2 : 3;
    return ajuster({ mobile, conseil, fort, faible, carte, memoire, coeurs, trouble });
  }
  /* Première visite : courte mesure réelle (moins de 0,2 s), gardée ensuite pour cet appareil. Elle corrige la qualité devinée au nom de la carte.
     carte : ms pour ombrer 262 144 points avec un calcul lourd (environ 0,7 milliard d'opérations) ; processeur : ms pour un calcul de matrices. */
  const CLE = 'mcia:mesure';
  function ajuster(p) {
    let m = null; try { m = JSON.parse(localStorage.getItem(CLE)); } catch (e) { } if (!m || m.v !== 1 || m.nom !== p.carte) { m = /SwiftShader|llvmpipe|softpipe/i.test(p.carte) && !Appareil.essai ? null : mesurer(); if (m) { m.v = 1; m.nom = p.carte; try { localStorage.setItem(CLE, JSON.stringify(m)); } catch (e) { } } } // rendu logiciel : machines d'essai seulement
    p.mesure = m; if (!m) { p.conseil = Math.min(p.conseil, 2); return p; } // pas de mesure : on ne promet pas la qualité 3
    const lent = m.processeur > 30, g = m.carte, plein = g * Math.max(1, innerWidth * innerHeight * Math.min(devicePixelRatio || 1, 2) ** 2 / 2.1e6); // plein : coût ramené aux points de cet écran, 1920 x 1080 au moins
    if (p.mobile) { p.conseil = lent || g > 15 || p.faible && g > 8 ? 0 : 1; p.fort = g < 4 && m.processeur < 14; } else p.conseil = Math.min(p.conseil, g > 24 ? 0 : plein > 9 || lent ? 1 : plein > 1.2 || m.processeur > 18 || p.coeurs < 6 && !p.trouble ? 2 : 3); return p;
  }
  function mesurer() {
    const debut = performance.now(); let carte = 0, gl = null;
    const A = new Float32Array(16).map((_, i) => Math.sin(i) * .5), B = new Float32Array(A), C = new Float32Array(16), calcul = n => { const t = performance.now(); for (; n--;) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + i] * B[j * 4 + k]; C[j * 4 + i] = s; } B[n & 15] = C[n & 15] * .5 + .1; } return performance.now() - t; }; calcul(6000); let processeur = 1e9; for (let i = 0; i < 3; i++) processeur = Math.min(processeur, calcul(60000));
    try {
      const c = document.createElement('canvas'); c.width = c.height = 512; gl = c.getContext('webgl', { antialias: false, alpha: false, depth: false }); if (!gl) return null;
      const prog = n => { const q = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'], [gl.FRAGMENT_SHADER, `precision highp float;uniform float g;void main(){vec4 a=vec4(gl_FragCoord.xy*.01,g,1.),b=a.wzyx;for(int i=0;i<${n};i++){a=a*b.yzwx+b;b=fract(b*a.zwxy+a)*1.7-.4;a=max(a.yxwz*.6,b*a-.2);b=mix(a,b,.37)+g;}gl_FragColor=a*.5+b;}`]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(q, h); } gl.bindAttribLocation(q, 0, 'p'); gl.linkProgram(q); return [q, gl.getUniformLocation(q, 'g')]; };
      const court = prog(1), long = prog(96), px = new Uint8Array(4); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, 512, 512); let k = 0;
      const passe = ([q, u]) => { gl.useProgram(q); gl.uniform1f(u, .1 + ++k * .01); const t = performance.now(); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(9, 9, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
      passe(court); passe(long); let a = 1e9, b = 1e9; for (let i = 0; i < 8 && (i < 2 || performance.now() - debut < 160); i++) { a = Math.min(a, passe(court)); b = Math.min(b, passe(long)); } carte = Math.max(.01, b - a); // le minimum : la carte met un moment à se réveiller
    } catch (e) { return null; } finally { if (gl) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }
    return { carte: Math.round(carte * 100) / 100, processeur: Math.round(processeur * 100) / 100, duree: Math.round(performance.now() - debut) };
  }

  /* ---------- matières légères (qualités 0 et 1) ----------
     Dans les shaders, GAMMA_FACTOR vaut 3 aux qualités 0 et 1 et 2 ailleurs (R.gammaFactor, sans autre usage ici) : aux qualités 2 et 3, le code reste
     exactement celui d'avant. Lectures de texture par point et par matière éclairée : ombre 16 -> 4 ; image d'ambiance 12 -> 0 (surfaces mates) ou 4 (lisses). */
  let fait = false;
  function legerete() {
    if (fait) return; fait = true; const K = THREE.ShaderChunk, change = (nom, a, b) => { if (!K[nom].includes(a)) return console.warn('Appareil : morceau introuvable dans ' + nom); K[nom] = K[nom].replace(a, b); }, si = (leger, plein) => `\n#if GAMMA_FACTOR == 3\n${leger}\n#else\n${plein}\n#endif\n`;
    K.shadowmap_pars_fragment += `
#if defined( USE_SHADOWMAP ) && GAMMA_FACTOR == 3
  float ombreLegere(sampler2D t,vec2 taille,float biais,float rayon,vec4 c){
    vec3 p=c.xyz/c.w;p.z+=biais;vec2 b=abs(p.xy-.5);if(max(b.x,b.y)>.5||p.z>1.)return 1.;
    vec2 u=p.xy*taille-.5,f=fract(u),e=1./taille;u=(floor(u)+.5)*e;
    vec4 d=step(vec4(p.z),vec4(unpackRGBAToDepth(texture2D(t,u)),unpackRGBAToDepth(texture2D(t,u+vec2(e.x,0.))),unpackRGBAToDepth(texture2D(t,u+vec2(0.,e.y))),unpackRGBAToDepth(texture2D(t,u+e))));
    vec2 m=mix(d.xz,d.yw,f.x);return mix(mix(m.x,m.y,f.y),1.,smoothstep(.42,.5,max(b.x,b.y)));}
  #define getShadow ombreLegere
#endif
`;
    change('lights_fragment_begin', 'irradiance += getLightProbeIrradiance( lightProbe, geometry );', si('', 'irradiance += getLightProbeIrradiance( lightProbe, geometry );'));
    change('lights_fragment_maps', 'iblIrradiance += getLightProbeIndirectIrradiance( geometry, maxMipLevel );', si('iblIrradiance += max(vec3(0.),shGetIrradianceAt(inverseTransformDirection(geometry.normal,viewMatrix),lightProbe))*envMapIntensity;', 'iblIrradiance += getLightProbeIndirectIrradiance( geometry, maxMipLevel );'));
    change('lights_fragment_maps', 'radiance += getLightProbeIndirectRadiance( geometry.viewDir, geometry.normal, material.specularRoughness, maxMipLevel );', si(`if(material.specularRoughness>.5){vec3 rl=reflect(-geometry.viewDir,geometry.normal);rl=normalize(mix(rl,geometry.normal,material.specularRoughness*material.specularRoughness));
      radiance+=max(vec3(0.),shGetIrradianceAt(inverseTransformDirection(rl,viewMatrix),lightProbe))*RECIPROCAL_PI*envMapIntensity;}
    else radiance += getLightProbeIndirectRadiance( geometry.viewDir, geometry.normal, material.specularRoughness, maxMipLevel );`, 'radiance += getLightProbeIndirectRadiance( geometry.viewDir, geometry.normal, material.specularRoughness, maxMipLevel );'));
    // garde-fou : un seul point infini ou indéfini suffirait à noircir tout le ciel en passant dans le halo
    K.encodings_fragment += `\n#if GAMMA_FACTOR == 3\n  gl_FragColor.rgb = min( max( gl_FragColor.rgb, vec3( 0. ) ), vec3( 400. ) );\n#endif\n`;
    change('cube_uv_reflection_fragment', 'float mipF = fract( mip );', '#ifdef GAMMA_FACTOR' + si('return vec4( bilinearCubeUV( envMap, sampleDir, floor( mip + .5 ) ), 1.0 );', '') + '#endif\nfloat mipF = fract( mip );');
  }
  // Les 9 harmoniques de la scène d'ambiance : un ciel dégradé, un sol et quelques panneaux lumineux
  function harmoniques(scene, ciel) {
    const S = Array.from({ length: 9 }, () => new THREE.Vector3()), rai = new THREE.Raycaster(), O = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Vector3(), L = scene.children.filter(m => m.material !== ciel), U = ciel.uniforms, N = 1500, doux = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); }, mel = (a, b, k) => c.set(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
    scene.updateMatrixWorld(true); for (let i = 0; i < N; i++) {
      const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r; rai.set(O, d.set(x, y, z)); const h = rai.intersectObjects(L)[0]; if (h) { const k = h.object.material.color; c.set(k.r, k.g, k.b); } else if (y < .22) mel(U.c.value, U.b.value, doux(-.02, .22, y)); else mel(U.b.value, U.a.value, doux(.22, .8, y));
      [.282095, .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)].forEach((b, k) => S[k].addScaledVector(c, b * 4 * Math.PI / N));
    } return S;
  }

  /* ---------- résolution interne variable ----------
     image(ms) à chaque image, jugée par tranches d'une seconde sur la part d'images en retard (l'écran arrondit les durées : une moyenne seule tromperait).
     Baisse : d'un coup, de ce qu'il faut. Hausse : un petit pas après 6 s sans retard ; si elle coûte des images, on redescend et ce plafond tient une minute,
     puis deux, puis quatre : pas de va-et-vient. Si baisser la résolution ne gagne rien, c'est le processeur qui peine : on la rend et on allège le décor.
     En dernier recours, une image sur deux, à intervalles réguliers (saute), plus nette. Après 10 minutes de jeu sur un téléphone, on plafonne pour qu'il chauffe moins. */
  const MINI = .6, LONG = 600000; let joue = 0;
  function rythme(profil, niveau, appliquer) {
    const fixe = niveau > 1, tel = profil.mobile, r2 = v => Math.round(v * 100) / 100, bornes = (a, v, b) => Math.max(a, Math.min(b, v));
    let e = fixe ? 1 : tel ? profil.fort ? 1 : .85 : 1, finesse = 1, cible = 16.7, moy = 0, ecran = 16.7, t = 0;
    let n = 0, tard = 0, somme = 0, passe = 0, chaud = 2, propre = 0, mal = 0, plafond = 1, oubli = 0, peine = 30000, hausse = -1e9, essai = null, vain = false, retour = 90000, depuis = 0; appliquer(e);
    const poser = v => { v = r2(bornes(MINI, v, 1)); if (v === e) return false; e = v; appliquer(e); return true; };
    function juger(q) {
      const m = somme / n, part = tard / n, haut = tel && joue > LONG ? .85 : 1; n = tard = somme = 0; if (chaud > 0) { chaud--; return q; } // juste après un changement ou un chargement
      if (t > oubli) plafond = 1; if (e > haut) { poser(e - .05); return q; }
      if (part > .12 || m > cible * 1.12) {
        propre = 0; const trop = bornes(1.04, m / cible, 1.5);
        if (t - hausse < 5000) { plafond = Math.max(MINI, r2(e - .05)); peine = Math.min(240000, peine * 2); oubli = t + peine; hausse = -1e9; poser(plafond); chaud = 1; return q; }
        if (e > MINI) { if (!essai) essai = { e, m, part }; poser(Math.min(e - .04, e / Math.sqrt(1 + (trop - 1) * .8))); chaud = 1; mal = 0; return q; }
        // Tout en bas sans rien gagner : ce n'est pas la carte graphique qui peine. On rend de la netteté et on allège le décor.
        if (essai && !vain && m > essai.m * .955 && part > essai.part * .75) { vain = true; finesse = .55; poser(essai.e); essai = null; chaud = 1; return q; }
        if (finesse > .55) { finesse = Math.max(.55, r2(finesse - .2)); chaud = 1; return q; }
        if (cible < 20) { if (++mal >= 3) { cible = 33.4; mal = 0; depuis = t; vain = false; poser(.75); chaud = 2; essai = null; } return q; }
        if (m > 42 && ++mal >= 4 && q > 0) { mal = 0; return q - 1; } return q;
      }
      mal = 0; if (part > .03) { propre = 0; return q; } propre++; essai = null;
      if (cible > 20 && t - depuis > retour) { cible = 16.7; retour = Math.min(6e5, retour * 2); depuis = t; e > .65 && poser(.65); propre = 0; chaud = 1; return q; } // de temps en temps, on retente 60
      if (propre >= 6) { if (e < Math.min(plafond, haut) - .001) { poser(Math.min(plafond, haut, e + .05)); hausse = t; propre = 2; } else if (finesse < 1 && propre >= 20) { finesse = Math.min(1, r2(finesse + .1)); propre = 0; } } return q;
    }
    return {
      get echelle() { return e; }, get finesse() { return finesse; }, get moyenne() { return moy; }, get cible() { return cible; }, get plafond() { return plafond; }, repos() { chaud = 2; n = tard = somme = 0; },
      // vrai : cette image de l'écran est à passer. 30 régulières en dernier recours ; 60 suffisent sur un téléphone à 120 images par seconde.
      saute(ecoule) { const v = ecoule - passe; if (v > 5 && v < 40) ecran += (v - ecran) * (v < ecran ? .06 : .02); const oui = !fixe && (cible > 20 ? ecoule < 28 : tel && ecran < 9.5 && ecoule < 12); passe = oui ? ecoule : 0; return oui; },
      image(ms, q) {
        if (!(ms > 1) || ms > 250) return q; t += ms; joue += ms; moy = moy ? moy + (ms - moy) * .06 : ms; if (fixe) return q;
        n++; somme += ms; if (ms > cible * 1.4) tard++; return somme >= 1000 && n > 7 || !chaud && n > 7 && somme > 330 && tard > n * .75 && somme / n > cible * 1.55 ? juger(q) : q; // chute nette : on n'attend pas la fin de la seconde
      },
    };
  }

  /* ---------- compilation des shaders sans figer la page ----------
     1. toutes les compilations sont lancées d'un coup, sans rien demander au pilote (il travaille en parallèle) ;
     2. on attend qu'elles soient finies, puis on lit leurs paramètres un par un, en rendant la main toutes les 10 ms. */
  const pause = ms => new Promise(ok => setTimeout(ok, ms));
  /* Le garde : une matière dont le programme n'est pas prêt n'arrête jamais la page. Lire l'état d'un programme (ses réglages, ses attributs, son succès) ou s'en servir
     fait attendre sa compilation : jusqu'à 40 s sous Windows. Tant qu'il n'est pas prêt, three le croit donc sans réglages, et l'image de course (image(vrai)) saute ses dessins.
     Prêt, il est relu une bonne fois. Hors de l'image de course (passes finales, images fabriquées une fois), on attend comme avant : ces programmes sont petits. */
  const gardes = new WeakMap(), garder = R => gardes.get(R) || garde(R); let rangs = 1e6;
  function garde(R) {
    const gl = R.getContext(); let x = gl.getExtension('KHR_parallel_shader_compile'), souple = false, blanc = false, saute = null, sautes = 0; const attente = new Set(), lire = gl.getProgramParameter, lier = gl.linkProgram, user = gl.useProgram, jeter = gl.deleteProgram;
    { const s = new THREE.Scene(), g = new THREE.BufferGeometry(), m = new THREE.MeshBasicMaterial(); s.add(new THREE.Mesh(g, m)); R.compile(s, new THREE.Camera()); const U = R.info.programs[0].getUniforms().constructor; // la classe des réglages n'est pas publique
      if (!U.garde) { U.garde = true; const choisir = U.seqWithValue, envoyer = U.upload; U.seqWithValue = (seq, v) => { const r = choisir(seq, v); if (!seq.length) r.source = seq; return r; }; U.upload = (g, seq, v, t) => { if (seq.source && seq.source.length) { seq.push(...choisir(seq.source, v)); seq.source = null; } envoyer(g, seq, v, t); }; }
      m.dispose(); g.dispose(); }
    R.debug.checkShaderErrors = false; // l'erreur est lue plus bas, une fois le programme prêt
    const pret = p => !attente.has(p) || !x || gl.isContextLost() || !!lire.call(gl, p, x.COMPLETION_STATUS_KHR);
    function finir(p) { // programme prêt (ou dont on ne peut plus se passer) : three relit tout
      if (!attente.delete(p) || gl.isContextLost()) return; if (saute === p) { user.call(gl, p); saute = null; } const T = R.info.programs.find(q => q.program === p); if (!lire.call(gl, p, gl.LINK_STATUS)) { console.error('shader', T && T.name, gl.getProgramInfoLog(p)); return; } if (!T) return;
      const u = T.getUniforms(); if (!u.seq.length) { const v = new u.constructor(gl, p); u.seq.push(...v.seq); u.map = v.map; }
      const a = T.getAttributes(); if (!Object.keys(a).length) for (let i = 0, n = lire.call(gl, p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const nom = gl.getActiveAttrib(p, i).name; a[nom] = gl.getAttribLocation(p, nom); } T.id = ++rangs; // nouveau numéro : les liaisons faites sans attributs sont oubliées
    }
    gl.linkProgram = p => { lier.call(gl, p); attente.add(p); };
    gl.deleteProgram = p => { attente.delete(p); if (saute === p) saute = null; jeter.call(gl, p); };
    gl.getProgramParameter = (p, n) => attente.has(p) && (n === gl.ACTIVE_UNIFORMS || n === gl.ACTIVE_ATTRIBUTES) ? 0 : lire.call(gl, p, n);
    gl.useProgram = p => { if (p && attente.has(p)) { if (souple && x) { saute = p; return; } finir(p); } saute = null; user.call(gl, p); };
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = gl[k]; if (f) gl[k] = (a, b, c, d, e) => { if (saute) { sautes++; return; } f.call(gl, a, b, c, d, e); }; }
    R.domElement.addEventListener('webglcontextlost', () => { attente.clear(); saute = null; }); R.domElement.addEventListener('webglcontextrestored', () => { x = gl.getExtension('KHR_parallel_shader_compile'); });
    const G = {
      get parallele() { return !!x; }, attente, pret, finir, get sautes() { return sautes; },
      image(oui) { // avant et après le dessin du monde. Un seul programme interrogé par image : chaque question passe par la carte
        if (oui) { if (attente.size) { const p = attente.values().next().value; if (pret(p)) { finir(p); R.shadowMap.needsUpdate = true; } else { attente.delete(p); attente.add(p); } } } souple = oui || blanc;
      },
      // Passage à blanc : lance les programmes de f sans attendre (rien n'est dessiné) ; on refait f une fois tous() tenue. Sans compilation en parallèle, f est faite pour de bon.
      blanc(f) { const a = blanc, s = souple; blanc = souple = true; try { return f(); } finally { blanc = a; souple = s; } },
      async tous(progres) { const limite = performance.now() + 30000, L = [...attente]; let n = 0, t = performance.now(); for (const p of L) { if (!pret(p)) { await G.attendre(p, () => performance.now() > limite); t = performance.now(); } if (gl.isContextLost() || t > limite) return; finir(p); progres?.(++n / L.length); if (performance.now() - t > 10) { await pause(0); t = performance.now(); } } },
      async attendre(p, fini = () => false) { let n = 0; while (!fini() && !gl.isContextLost() && !pret(p)) { await pause(n++ < 40 ? 8 : 40); } return !fini() && !gl.isContextLost(); },
    }; gardes.set(R, G); return G;
  }

  async function prechauffer(R, scene, cam, progres = () => {}, passes = null) {
    const G = garder(R), gl = R.getContext(); cam.updateMatrixWorld(); R.compile(scene, cam); if (G.parallele && passes) G.blanc(passes); const L = [...G.attente]; let t = performance.now(), n = 0; const limite = t + 90000;
    for (const p of L) {
      if (G.parallele && !G.pret(p)) { await G.attendre(p, () => performance.now() > limite); t = performance.now(); } if (gl.isContextLost()) return; if (t > limite) break; // le reste apparaîtra pendant la course
      G.finir(p); progres(++n / L.length); if (performance.now() - t > 10) { await pause(0); t = performance.now(); }
    }
    if (G.parallele && passes) for (let k = 0; k < 3 && !gl.isContextLost(); k++) { G.blanc(passes); if (!G.attente.size) break; await G.tous(); } // variantes que seul un vrai dessin révèle
  }

  /* Le même travail en pleine course, avant une baisse de qualité : les programmes de la qualité visée, par tranches de 8 ms, pendant que l'image continue avec
     les siens, puis un premier dessin de chacun dans une cible minuscule de même format (cible) : beaucoup de pilotes, dont Metal, ne finissent la compilation qu'à ce
     moment-là. regler(vrai) met le rendu à la qualité visée, regler(faux) le remet. Rend { fait : promesse, vider() : finit tout de suite ce qui est lancé }. */
  function devancer(R, scene, objets, regler, cible) {
    const gl = R.getContext(), G = garder(R), vus = new Set(), file = [], tirs = [], neufs = [], lampes = [], ombre = new THREE.PerspectiveCamera(); let fini = false, i = 0;
    ombre.layers.enableAll(); scene.traverseVisible(o => { if (o.isLight) lampes.push(o); });
    for (const o of objets) for (const m of [].concat(o.material || [])) { const c = o.geometry && o.geometry.attributes.color, k = [m.uuid, o.isInstancedMesh ? 1 : 0, o.instanceColor ? 1 : 0, o.receiveShadow ? 1 : 0, c ? c.itemSize : 0].join(); if (!vus.has(k)) { vus.add(k); file.push([o, m]); } }
    let lot = []; const faux = { isScene: true, environment: scene.environment, fog: scene.fog, traverseVisible: f => lampes.forEach(f), traverse: f => lot.forEach(f) };
    function lancer() {
      const t = performance.now(), avant = new Set(G.attente), faits = []; regler(true);
      try { do { lot = file.slice(i, i += 4).map(([o, m]) => { const q = Object.create(o); Object.defineProperty(q, 'material', { value: m }); faits.push(m); return q; }); R.compile(faux, ombre); for (const q of lot) { const m = q.material, p = R.properties.get(m).currentProgram, A = q.geometry ? q.geometry.attributes : {}, k = [p && p.id, m.transparent, m.blending, m.blendSrc, m.blendDst, m.side, m.depthWrite, m.depthTest, m.colorWrite, m.polygonOffset, m.alphaToCoverage, ...Object.keys(A).map(n => A[n].itemSize + (A[n].normalized ? 'n' : '') + (A[n].array ? A[n].array.constructor.name : ''))].join(); if (!vus.has(k)) { vus.add(k); if (q.geometry) tirs.push([q, m]); } } } while (i < file.length && performance.now() - t < 8); } finally { regler(false); for (const m of faits) m.needsUpdate = true; /* l'image suivante reprend son propre programme */ }
      for (const p of G.attente) if (!avant.has(p)) neufs.push(p);
    }
    const decor = new THREE.Scene(), oeil = new THREE.PerspectiveCamera(60, 1, .4, 4000), rien = () => {}; decor.autoUpdate = false; decor.environment = faux.environment; decor.fog = faux.fog; oeil.layers.enableAll(); oeil.position.set(0, 60, 0); oeil.updateMatrixWorld();
    function tirer(L) { // premier dessin : un exemplaire de chaque, invisible pour le joueur
      const a = { rt: R.getRenderTarget(), clear: R.autoClear, auto: R.shadowMap.autoUpdate, maj: R.shadowMap.needsUpdate }; decor.children = [...lampes, ...L.map(([q]) => { for (const [k, v] of Object.entries({ visible: true, frustumCulled: false, children: [], onBeforeRender: rien, onAfterRender: rien, ...(q.isInstancedMesh && { count: 1 }) })) Object.defineProperty(q, k, { value: v, writable: true }); return q; })];
      regler(true); R.shadowMap.autoUpdate = R.shadowMap.needsUpdate = false; for (const [, m] of L) m.needsUpdate = true; try { R.setRenderTarget(cible); R.autoClear = false; const f = () => R.render(decor, oeil); if (G.parallele) G.blanc(f); else f(); } finally { decor.children = []; regler(false); R.setRenderTarget(a.rt); R.autoClear = a.clear; R.shadowMap.autoUpdate = a.auto; R.shadowMap.needsUpdate = a.maj; for (const [, m] of L) m.needsUpdate = true; }
    }
    async function attendre() { const f = gl.fenceSync && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); do await pause(4); while (f && !gl.isContextLost() && !fini && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED); if (f) gl.deleteSync(f); } // interroger une carte occupée bloquerait la page
    return {
      vider() { fini = true; }, // ce qui est lancé finit tout seul, sans qu'on l'attende
      fait: (async () => {
        while (i < file.length && !fini && !gl.isContextLost()) { lancer(); await pause(0); } await attendre(); let t = performance.now();
        while (neufs.length && !fini && !gl.isContextLost()) { const p = neufs[0]; if (G.parallele && !G.pret(p)) { if (!await G.attendre(p, () => fini)) return; t = performance.now(); } neufs.shift(); G.finir(p); if (performance.now() - t > 8) { await attendre(); t = performance.now(); } } if (fini) return;
        if (typeof World !== "undefined" && World.log) console.warn("décor devancer", file.length, tirs.length, neufs.length, performance.now() | 0); for (let k = 0; cible && k < tirs.length && !fini && !gl.isContextLost(); k += 2) { const L = tirs.slice(k, k + 2); for (let n = 0; n < 3 && !fini; n++) { const a = G.sautes; tirer(L); await attendre(); if (G.sautes === a) break; for (const p of [...G.attente]) { if (!await G.attendre(p, () => fini)) return; G.finir(p); } } }
        fini = true;
      })(),
    };
  }

  /* ---------- instances : liaisons gardées d'une image à l'autre ----------
     three r128 relie de nouveau tous les attributs (une dizaine d'appels WebGL) à chaque dessin d'un InstancedMesh, même quand rien n'a changé, à cause du test
     `isInstancedMesh === true`. On répond 1 au lieu de true, à ce test-là seulement, quand le même objet a déjà été relié pour ce programme. */
  function instances(R) {
    let ici = false, g = null, mat = null; const direct = R.renderBufferDirect;
    const suivre = () => { const regler = R.state.setMaterial; R.state.setMaterial = (m, f) => { regler(m, f); ici = true; }; }; suivre(); R.domElement.addEventListener('webglcontextrestored', suivre); // le test visé est la première lecture après ce réglage
    R.renderBufferDirect = (c, s, geo, m, o, gr) => { ici = false; g = geo; mat = m; direct(c, s, geo, m, o, gr); ici = false; };
    Object.defineProperty(THREE.InstancedMesh.prototype, 'isInstancedMesh', { configurable: true, get() {
      if (!ici) return true; ici = false; const p = R.properties.get(mat).currentProgram; if (!p || !g) return true; const L = g.liaisons || (g.liaisons = new Map()), e = L.get(p.id);
      if (e && e.o === this && e.m === this.instanceMatrix && e.c === this.instanceColor && e.f === mat.wireframe) return 1; if (e) { e.o = this; e.m = this.instanceMatrix; e.c = this.instanceColor; e.f = mat.wireframe; } else L.set(p.id, { o: this, m: this.instanceMatrix, c: this.instanceColor, f: mat.wireframe }); return true;
    } });
  }

  /* ---------- mémoire ---------- */
  const image = t => t && t.isTexture && t.image && (t.image.data || t.image.getContext || t.image.src); // pas les cibles de rendu
  function inventaire(scene, R) { // textures et matières de la scène, y compris celles que seuls les shaders connaissent (une fois compilés)
    const T = new Set(), M = new Set(), voir = U => { for (const k in U) { const v = U[k] && U[k].value; if (image(v)) T.add(v); } };
    scene.traverse(o => { for (const m of [].concat(o.material || [])) { if (M.has(m)) continue; M.add(m); for (const k in m) if (image(m[k])) T.add(m[k]); if (m.uniforms) voir(m.uniforms); voir(R.properties.get(m).uniforms); } }); return { T, M };
  }
  // À appeler une fois le nouveau décor compilé. Rend à la carte graphique ce qu'il n'utilise plus ; tout revient tout seul si on y retourne.
  // petit : grandes images ramenées à 1024 points, avant leur premier envoi
  function liberer(avant, scene, R, petit) {
    const { T, M } = inventaire(scene, R); for (const t of avant.T) if (!T.has(t)) t.dispose(); for (const m of avant.M) if (!M.has(m)) m.dispose(); if (petit) for (const t of T) reduire(t);
  }
  function reduire(t) {
    const i = t.image; let w = i.width, h = i.height; if (!(Math.max(w, h) > 1024) || t.isCompressedTexture) return;
    if (i.getContext) { while (Math.max(w, h) > 1024) { w >>= 1; h >>= 1; } const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, w, h); t.dispose(); t.image = c; t.needsUpdate = true; return; }
    let d = i.data; const k = d.length / (w * h); if (!(d instanceof Uint8Array || d instanceof Uint8ClampedArray) || k % 1) return;
    while (Math.max(w, h) > 1024) { const W = w >> 1, H = h >> 1, e = new Uint8Array(W * H * k); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < k; j++) { const o = (y * 2 * w + x * 2) * k + j; e[(y * W + x) * k + j] = (d[o] + d[o + k] + d[o + w * k] + d[o + w * k + k] + 2) >> 2; } d = e; w = W; h = H; }
    t.dispose(); t.image = { data: d, width: w, height: h }; t.needsUpdate = true;
  }
  return { lire, mesurer, legerete, harmoniques, rythme, garder, prechauffer, devancer, inventaire, liberer, instances };
})();
