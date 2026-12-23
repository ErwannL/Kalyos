/* Tri des instances : seules celles que les caméras voient partent à la carte graphique.
   Concerne les gros lots immobiles et sans ombre. Un lot qu'un décor se met à bouger (setMatrixAt) quitte le tri tout seul. */
const Tri = (() => {
  'use strict';
  const MARGE = .17, S = new THREE.Vector3(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), M = new THREE.Matrix4();
  const instancies = g => Object.values(g.attributes).filter(a => a.isInstancedBufferAttribute);

  return function (grp, brume = 1e9, fin = 0) { // brume : distance où tout ce qui y est sensible a disparu ; fin : taille apparente minimale (qualités 0 et 1), 0 = comme aux qualités hautes
    const PORTEE = fin ? 2 / fin : 340, PAS = fin ? 6 : 1.2, PLUS = fin ? 2 : 0;
    const lots = [], usage = new Map(); let vues = [], finesse = 1, total = 0; const DENSE = fin > .01 ? 20 : 34; // végétation lointaine : pleine densité jusqu'à DENSE fois le rayon d'un pied, puis de plus en plus claire
    grp.traverse(m => { if (m.geometry) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1); });
    grp.traverse(m => {
      if (!m.isInstancedMesh || m.castShadow || m.count < (fin ? 2 : 12) || m.userData.mobile || m.instanceMatrix.usage === THREE.DynamicDrawUsage) return;
      const g = m.geometry, extra = instancies(g), sommets = g.index ? g.index.count : g.attributes.position.count; if ((!fin && sommets / 3 * m.count < 12000) || (extra.length && usage.get(g) > 1) || extra.some(a => a.usage === THREE.DynamicDrawUsage)) return;
      if (!g.boundingSphere) g.computeBoundingSphere(); const n = m.userData.full || m.count, b = g.boundingSphere, sph = new Float32Array(n * 4);
      const listes = [m.instanceMatrix, m.instanceColor, ...extra].filter(Boolean).map(a => ({ a, src: a.array.slice(), k: a.itemSize }));
      for (let i = 0; i < n; i++) { M.fromArray(listes[0].src, i * 16); M.decompose(V, Q, S); V.copy(b.center).applyMatrix4(M); sph.set([V.x, V.y, V.z, b.radius * Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) + (m.userData.debord || 1.5) + PLUS], i * 4); }
      const part = (() => { let q = m; while (q.parent && q.parent !== grp) q = q.parent; return q.userData.part || m.userData.part; })(), lot = { m, n, tri: sommets / 3, clair: fin && n > 60 && /^(flore|horizon|decor|terrain|moments|ciel|boue)$/.test(part) ? Float32Array.from({ length: n }, (_, i) => DENSE / (.12 + .88 * (i * .6180339887 % 1))) : null, max: m.material.fog === false ? 1e9 : brume, bord: (m.userData.debord || 1.5) + PLUS, lim: m.count, sph, listes, vus: new Int32Array(n).fill(-1), nb: -1 }; lots.push(lot); m.userData.tri = lot; if (fin) jumeau(lot, sommets / 3);
      m.setMatrixAt = function (i, mat) { sortir(lot); this.setMatrixAt(i, mat); };
    });
    // Qualités 0 et 1 : au-delà de `loin` mètres, un modèle bien plus simple prend le relais (un appel de plus, beaucoup de triangles en moins)
    function jumeau(lot, t) {
      if (t < 44 || t * lot.n < 14000 || typeof Allege === 'undefined' || lot.m.material.transparent || lot.m.material.alphaTest || lot.m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return; const { m, n } = lot, loin = fin > .01 ? 34 : 60; let e = 0; for (let i = 0; i < n; i++) { M.fromArray(lot.listes[0].src, i * 16); e = Math.max(e, M.getMaxScaleOnAxis()); }
      const g = Allege.simplifier(m.geometry, loin * fin * .9 / (e || 1)); if ((g.index ? g.index.count : g.attributes.position.count) / 3 > t * .6 || (t - (g.index ? g.index.count : g.attributes.position.count) / 3) * n < 45000) return;
      const q = new THREE.BufferGeometry(); for (const k in g.attributes) if (!m.geometry.attributes[k] || !m.geometry.attributes[k].isInstancedBufferAttribute) q.setAttribute(k, g.attributes[k]); q.setIndex(g.index); const f = new THREE.InstancedMesh(q, m.material, 1), L = [], copie = a => { const b = new a.constructor(a.array.slice(), a.itemSize, a.normalized); b.usage = a.usage; L.push(b); return b; };
      f.instanceMatrix = copie(m.instanceMatrix); if (m.instanceColor) f.instanceColor = copie(m.instanceColor); for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; if (a.isInstancedBufferAttribute) q.setAttribute(k, copie(a)); } f.instanceMatrix.usage = THREE.StaticDrawUsage;
      f.frustumCulled = false; f.receiveShadow = m.receiveShadow; f.renderOrder = m.renderOrder; f.name = (m.name || '') + ' loin'; f.userData = { part: m.userData.part, reflet: m.userData.reflet, mobile: true }; f.count = 0; f.matrixAutoUpdate = false; f.matrix.copy(m.matrix); (m.parent || grp).add(f); lot.f = f; lot.triF = q.index.count / 3; lot.listesF = L; lot.vusF = new Int32Array(n).fill(-1); lot.d2 = loin * loin;
    }
    function sortir(lot) { const { m } = lot, i = lots.indexOf(lot); if (i < 0) return; if (lot.f) { lot.f.count = 0; lot.f.visible = false; } lots.splice(i, 1); delete m.setMatrixAt; delete m.userData.tri; for (const l of lot.listes) { l.a.array.set(l.src); l.a.updateRange.count = -1; l.a.needsUpdate = true; } m.count = lot.lim; }

    // Pour chaque caméra : les deux plans de côté, un peu écartés, et leur image dans le miroir de la route
    function plans(cam) {
      const a = Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect * (cam.view && cam.view.enabled ? 1.7 : 1)) + MARGE), p = cam.position, L = [];
      for (const s of [1, -1]) { const v = new THREE.Vector3(s * Math.cos(a), 0, -Math.sin(a)).applyQuaternion(cam.quaternion); L.push([v.x, v.y, v.z, -(v.x * p.x + v.y * p.y + v.z * p.z)]); }
      return { p: p.clone(), q: cam.quaternion.clone(), f: cam.fov * cam.aspect, L };
    }
    const bouge = (v, c) => v.p.distanceToSquared(c.position) > PAS || Math.abs(v.q.dot(c.quaternion)) < .9996 || Math.abs(v.f - c.fov * c.aspect) > 3;
    return {
      lots, limite(m, n) { const l = m.userData.tri; if (!l) return false; l.lim = n; vues = []; return true; },
      get total() { return total; }, // triangles envoyés par les lots triés
      // f : finesse (1 = normale, moins = on allège plus près), voir world.js
      maj(cams, miroir, f = 1) {
        if (vues.length === cams.length && Math.abs(f - finesse) < .03 && !cams.some((c, i) => bouge(vues[i], c))) return null; vues = cams.map(plans); finesse = f; total = 0;
        for (const l of lots) {
          const { sph, vus } = l; let k = 0, change = false, kF = 0, changeF = false;
          for (let i = 0; i < l.lim; i++) {
            const o = i * 4, x = sph[o], y = sph[o + 1], z = sph[o + 2], r = -sph[o + 3]; let ok = false, dm = 1e12; const vrai = -r - l.bord, portee = Math.min(l.max + vrai, vrai * PORTEE * f, l.clair ? vrai * l.clair[i] * f : 1e9), p2 = portee * portee; // plus loin, il ferait moins de deux points à l'écran
            for (const { p, L: [a, b] } of vues) { const q2 = (p.x - x) ** 2 + (p.z - z) ** 2; if (q2 > p2) continue; if (q2 < dm) dm = q2; if ((a[0] * x + a[1] * y + a[2] * z + a[3] > r && b[0] * x + b[1] * y + b[2] * z + b[3] > r) || (miroir && a[0] * x - a[1] * y + a[2] * z + a[3] > r && b[0] * x - b[1] * y + b[2] * z + b[3] > r)) { ok = true; break; } }
            if (ok && l.f && dm > l.d2 * f * f) { if (l.vusF[kF] !== i) { l.vusF[kF] = i; changeF = true; } kF++; } else if (ok) { if (vus[k] !== i) { vus[k] = i; change = true; } k++; }
          }
          const envoyer = (L, V, k) => { for (let p = 0; p < L.length; p++) { const a = L[p].a || L[p], { src, k: t } = l.listes[p], d = a.array; for (let i = 0; i < k; i++) { const u = V[i] * t, w = i * t; for (let j = 0; j < t; j++) d[w + j] = src[u + j]; } a.updateRange.count = Math.max(1, k * t); a.needsUpdate = true; } };
          if (change) envoyer(l.listes, vus, k); l.m.count = k; l.m.userData.vide = !k; if (l.f) { if (changeF) envoyer(l.listesF, l.vusF, kF); l.f.count = kF; l.f.visible = kF > 0; } total += k * l.tri + kF * (l.triF || 0);
        }
        return vues;
      },
    };
  };
})();

/* Allègement pour les téléphones et les machines modestes (qualités 0 et 1). Jamais appelé aux qualités 2 et 3.
   1. simplification : les sommets trop proches pour être distingués depuis la route sont réunis (tolérance = distance à la route x k) ;
   2. fusion : les pièces immobiles d'une même matière partent en un seul appel. Le lot est rangé par cases de terrain et par
      taille de pièce : seules les cases dans le champ, et les pièces qui font plus de quelques points à l'écran, sont dessinées ;
   3. ombres : toutes les pièces fixes proches de la route forment un seul maillage, dessiné uniquement dans la carte d'ombre. */
const Allege = (() => {
  'use strict';
  const RIEN = THREE.Object3D.prototype.onBeforeRender, CONNUS = /^(position|normal|color|aux|lim|wind|uv|uv2)$/, V = new THREE.Vector3(), M = new THREE.Matrix4(), S = new THREE.Vector3(), Q = new THREE.Quaternion();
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
    const f = (x, z) => { const u = (x - bx) / C, v = (-z - by) / C, i = u < 0 ? 0 : u >= W ? W - 1 : u | 0, j = v < 0 ? 0 : v >= H ? H - 1 : v | 0; return Math.max(0, D[j * W + i] - C) + Math.hypot(u - Math.max(0, Math.min(W, u)), v - Math.max(0, Math.min(H, v))) * C; };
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
  const demi = v => THREE.DataUtils.toHalfFloat(Math.max(-60000, Math.min(60000, v)));
  const entier = h => { const e = h >> 10 & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); }; // demi-flottant -> nombre
  const lus = new WeakMap(), lire = a => { let r = lus.get(a); if (!r) lus.set(a, r = lire1(a)); return r; }; // une même géométrie est relue pour chacun de ses exemplaires
  const lire1 = a => { if (a.isInterleavedBufferAttribute) { const r = new Float32Array(a.count * a.itemSize), g = [a.getX, a.getY, a.getZ, a.getW]; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) r[i * a.itemSize + k] = g[k].call(a, i); return r; } if (a.isFloat16BufferAttribute) { const b = new Float32Array(a.array.length); for (let i = 0; i < b.length; i++) b[i] = entier(a.array[i]); return b; } if (!a.normalized || a.array instanceof Float32Array) return a.array; const f = a.array instanceof Uint8Array ? 1 / 255 : a.array instanceof Uint16Array ? 1 / 65535 : a.array instanceof Int8Array ? 1 / 127 : 1 / 32767; const b = new Float32Array(a.array.length); for (let i = 0; i < b.length; i++) b[i] = a.array[i] * f; return b; };

  /* Réunit les sommets. src : { P, I, n, at: { nom: { a: tableau, k } } } ; tol(x, y, z) : taille de case (0 = garder tel quel ; négatif = à plat, la hauteur ne change pas).
     Rend { nv, P, at, I, rep (point de chaque sommet), np } */
  function reunir(src, tol, uvs = false) {
    const { P, I, n, at } = src, N = at.normal && at.normal.a, C = at.color && at.color.a, ck = C ? at.color.k : 0, autres = Object.keys(at).filter(k => k !== 'normal' && k !== 'color' && k !== 'uv2' && (k !== 'uv' || uvs)), tp = table(n), ts = table(n), pt = new Int32Array(n), so = new Int32Array(n), rp = [], rs = [], sn = [];
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], t0 = tol(x, y, z), plat = t0 < 0, e0 = Math.abs(t0), l = e0 < .012 ? -99 : Math.floor(Math.log2(e0) * 2), f = l < -90 ? 500 : INV[l + 40], p = tp.id(Math.floor(x * f + .5), plat ? Math.round(y * 200) : Math.floor(y * f + .5), Math.floor(z * f + .5), plat ? l + 500 : l); if (p === rp.length) rp.push(i); pt[i] = p;
      let kn = 0, kc = 0, ka = 0; const fin = l < -90;
      if (N) { const a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2]; if (fin) kn = (Math.round(a * 20) + 32) * 4096 + (Math.round(b * 20) + 32) * 64 + Math.round(c * 20) + 32; else { const A = Math.abs(a), B = Math.abs(b), D = Math.abs(c); kn = A > B && A > D ? (a > 0 ? 1 : 2) : B > D ? (b > 0 ? 3 : 4) : c > 0 ? 5 : 6; } }
      if (C) { const q = fin ? 40 : 7, r = v => Math.round(Math.sqrt(v > 0 ? v : 0) * q); kc = r(C[i * ck]) + r(C[i * ck + 1]) * 512 + r(C[i * ck + 2]) * 262144; }
      for (const k of autres) { const { a, k: t } = at[k]; for (let j = 0; j < t; j++) ka = Math.imul(ka, 31) + Math.round(a[i * t + j] * 24) | 0; }
      const s = ts.id(p, kn, kc, ka); so[i] = s; if (s === rs.length) { rs.push(i); sn.push(0, 0, 0); } if (N) { sn[s * 3] += N[i * 3]; sn[s * 3 + 1] += N[i * 3 + 1]; sn[s * 3 + 2] += N[i * 3 + 2]; }
    }
    const nt = I ? I.length : n, J = new Uint32Array(nt), vus = table(nt / 3 | 0 || 1); let q = 0;
    for (let i = 0; i + 2 < nt; i += 3) { const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2, u = pt[a], v = pt[b], w = pt[c]; if (u === v || v === w || u === w) continue; const m = Math.min(u, v, w), t = m === u ? [v, w] : m === v ? [w, u] : [u, v], av = vus.nb; if (vus.id(m, t[0], t[1], 0) !== av) continue; J[q++] = so[a]; J[q++] = so[b]; J[q++] = so[c]; }
    const nv = rs.length, P2 = new Float32Array(nv * 3), rep = new Int32Array(nv), at2 = {}; for (const k in at) at2[k] = { a: new Float32Array(nv * at[k].k), k: at[k].k };
    for (let s = 0; s < nv; s++) { const i = rs[s], p = rp[pt[i]]; rep[s] = pt[i]; P2[s * 3] = P[p * 3]; P2[s * 3 + 1] = P[p * 3 + 1]; P2[s * 3 + 2] = P[p * 3 + 2]; for (const k in at) { const { a, k: t } = at[k], b = at2[k].a; for (let j = 0; j < t; j++) b[s * t + j] = a[i * t + j]; } if (N) { const x = sn[s * 3], y = sn[s * 3 + 1], z = sn[s * 3 + 2], l = Math.hypot(x, y, z); if (l > 1e-4) { const b = at2.normal.a; b[s * 3] = x / l; b[s * 3 + 1] = y / l; b[s * 3 + 2] = z / l; } } }
    return { n: nv, P: P2, at: at2, I: J.subarray(0, q), rep, np: rp.length };
  }

  /* ---------- écriture compacte pour la carte graphique ---------- */
  const oublier = a => { a.onUpload(function () { this.array = this.array.subarray(0, 0); }); return a; }; // la copie en mémoire centrale ne sert plus une fois envoyée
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

  // Lit une géométrie, avec changement de repère et couleur d'instance facultatifs
  function source(g, mat, inst, matiere) {
    const p = g.attributes.position, n = p.count, at = {}, P0 = lire(p), P = mat || !(P0 instanceof Float32Array) ? new Float32Array(n * 3) : P0;
    for (const k in g.attributes) { const a = g.attributes[k]; if (k === 'position' || a.isInstancedBufferAttribute || (a.isInterleavedBufferAttribute && a.data.isInstancedInterleavedBuffer)) continue; at[k] = { a: lire(a), k: a.itemSize }; }
    if (at.normal && at.normal.k === 4) { const b = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 3 + j] = at.normal.a[i * 4 + j]; at.normal = { a: b, k: 3 }; }
    if (mat) {
      const e = mat.elements, sx = 1 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2), sy = 1 / (e[4] ** 2 + e[5] ** 2 + e[6] ** 2), sz = 1 / (e[8] ** 2 + e[9] ** 2 + e[10] ** 2), pk = p.itemSize;
      for (let i = 0; i < n; i++) { const x = P0[i * pk], y = P0[i * pk + 1], z = P0[i * pk + 2]; P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      if (at.normal) { const a = at.normal.a, b = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = a[i * 3] * sx, y = a[i * 3 + 1] * sy, z = a[i * 3 + 2] * sz, X = e[0] * x + e[4] * y + e[8] * z, Y = e[1] * x + e[5] * y + e[9] * z, Z = e[2] * x + e[6] * y + e[10] * z, l = 1 / (Math.hypot(X, Y, Z) || 1); b[i * 3] = X * l; b[i * 3 + 1] = Y * l; b[i * 3 + 2] = Z * l; } at.normal = { a: b, k: 3 }; }
    }
    if (inst && at.teinte) { const b = new Float32Array(at.teinte.a); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) b[i * 4 + j] *= 1 + (inst[j] - 1) * b[i * 4 + 3]; at.teinte = { a: b, k: 4 }; }
    if (inst && at.color) { const c = at.color, b = new Float32Array(c.a), x = matiere && at.aux; for (let i = 0; i < n; i++) { const t = x ? at.aux.a[i * 4 + 1] : 1; for (let j = 0; j < 3; j++) b[i * c.k + j] *= 1 + (inst[j] - 1) * t; } at.color = { a: b, k: c.k }; }
    let I = g.index ? g.index.array : null; const f = g.drawRange.count; if (f < Infinity) I = I ? I.subarray(g.drawRange.start, g.drawRange.start + f) : Uint32Array.from({ length: Math.min(f, n - g.drawRange.start) }, (_, i) => i + g.drawRange.start);
    return { P, I, n, at };
  }
  const triangles = g => (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;

  /* ---------- lots : un maillage, un index refait selon la vue ----------
     pieces : [[proche, moyen, loin], ...] ; chacun { n, P, at, I, rep, np } déjà réuni, en repère du monde (moyen et loin facultatifs) */
  const CASE = 28, NIV = 3, G4 = NIV * 4;
  function lot(pieces, d) { // d(x, z) : distance à la route ; loin d'elle, les cases sont plus grandes
    let nv = 0, ni = 0; const noms = {}; for (const q of pieces) for (const p of q) { nv += p.n; ni += p.I.length; for (const a in p.at) noms[a] = p.at[a].k; }
    const P = new Float32Array(nv * 3), at = {}; for (const a in noms) at[a] = { a: new Float32Array(nv * noms[a]), k: noms[a] }; const T = ni / 3, tv = new Uint32Array(ni), rang = new Int32Array(T), bords = [], seuls = [], cases = table(4096), boites = []; let v0 = 0, t0 = 0, proches = 0;
    for (const q of pieces) q.forEach((p, niv) => {
      P.set(p.P, v0 * 3); for (const a in p.at) at[a].a.set(p.at[a].a, v0 * noms[a]); const { I, rep, np, P: X } = p; if (!niv) proches += I.length;
      // morceaux d'un seul tenant : leur taille dit jusqu'où ils se voient
      if (!p.cl && p.ref) p.cl = p.ref.cl; if (!p.cl) {
        const pere = new Int32Array(np); for (let i = 0; i < np; i++) pere[i] = i; const rac = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; };
        for (let i = 0; i < I.length; i += 3) { const a = rac(rep[I[i]]), b = rac(rep[I[i + 1]]), c = rac(rep[I[i + 2]]); if (a !== b) pere[b] = a; if (a !== c && rac(c) !== a) pere[rac(c)] = a; }
        const B = new Float32Array(np * 6).fill(1e9); for (let i = 0; i < p.n; i++) { const r = rac(rep[i]) * 6; for (let j = 0; j < 3; j++) { const v = X[i * 3 + j]; if (v < B[r + j]) B[r + j] = v; if (-v < B[r + 3 + j]) B[r + 3 + j] = -v; } }
        const cl = p.cl = new Uint8Array(I.length / 3); for (let i = 0; i < I.length; i += 3) { const r = rac(rep[I[i]]) * 6, s = Math.hypot(B[r] + B[r + 3], B[r + 1] + B[r + 4], B[r + 2] + B[r + 5]); let c = 0; while (s > TAILLES[c]) c++; cl[i / 3] = c; } if (p.ref) p.ref.cl = cl;
      }
      // nappes : un triangle à cheval sur deux cases est rangé dans les deux, sinon un trou s'ouvre entre deux cases de finesse différente
      if (p.nappe && niv) for (let i = 0; i < I.length; i += 3) { const D = []; for (let j = 0; j < 3; j++) { const a = I[i + j] * 3, e = d(X[a], X[a + 2]) > 140 ? 9 : 1, c = [Math.floor(X[a] / CASE / e), Math.floor(X[a + 2] / CASE / e), e]; if (!D.some(q => q[0] === c[0] && q[1] === c[1] && q[2] === e)) D.push(c); } for (let k = 1; k < D.length; k++) bords.push([t0 + i / 3, D[k], niv]); }
      let u0 = NaN, w0 = NaN, e0 = 0, id = 0; for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3, e = d(X[a], X[a + 2]) > 140 ? 9 : 1, u = Math.floor(X[a] / CASE / e), w = Math.floor(X[a + 2] / CASE / e), t = t0 + i / 3; if (u !== u0 || w !== w0 || e !== e0) { id = cases.id(u, w, e, 0); u0 = u; w0 = w; e0 = e; } rang[t] = (id * NIV + niv) * 4 + 3 - p.cl[i / 3]; const b = boites[id] || (boites[id] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
        for (let j = 0; j < 3; j++) { const o = I[i + j]; tv[t * 3 + j] = o + v0; for (let h = 0; h < 3; h++) { const v = X[o * 3 + h]; if (v < b[h]) b[h] = v; if (v > b[h + 3]) b[h + 3] = v; } }
      }
      if (q.length === 1) for (let i = t0; i < t0 + I.length / 3; i++) seuls.push(i); // pas de version simplifiée : la même sert à toute distance
      v0 += p.n; t0 += I.length / 3;
    });
    const plus = []; for (const [t, [x, z, e], niv] of bords) { const n = cases.nb, id = cases.id(x, z, e, 0); if (id === n) { boites[id] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let j = 0; j < 3; j++) for (let h = 0; h < 3; h++) { const v = P[tv[t * 3 + j] * 3 + h]; boites[id][h] = Math.min(boites[id][h], v); boites[id][h + 3] = Math.max(boites[id][h + 3], v); } } plus.push([(id * NIV + niv) * 4, t]); }
    for (const t of seuls) plus.push([rang[t] + 4, t], [rang[t] + 8, t]);
    const nc = cases.nb, G = nc * G4, deb = new Uint32Array(G + 1); for (let t = 0; t < T; t++) deb[rang[t] + 1]++; for (const [g] of plus) deb[g + 1]++; for (let i = 0; i < G; i++) deb[i + 1] += deb[i]; const pos = deb.slice(), src = index(nv, ni + plus.length * 3), poser = (g, t) => { const o = pos[g]++ * 3; src[o] = tv[t * 3]; src[o + 1] = tv[t * 3 + 1]; src[o + 2] = tv[t * 3 + 2]; }; for (let t = 0; t < T; t++) poser(rang[t], t); for (const [g, t] of plus) poser(g, t);
    const g = new THREE.BufferGeometry(); compacter(g, { P, at, n: nv }, false); const dyn = new THREE.BufferAttribute(new src.constructor(proches), 1); dyn.setUsage(THREE.DynamicDrawUsage); g.setIndex(dyn); g.drawRange.count = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const sph = new Float32Array(nc * 4); boites.forEach((b, i) => sph.set([(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2], i * 4));
    return { g, dyn, src, deb, sph, nc, n: proches, cle: 0 };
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
    if (triangles(g) < 40) return g; let L = simples.get(g); if (!L) simples.set(g, L = {}); if (L[tol]) return L[tol]; const s = reunir(source(g), () => tol, true); if (s.I.length < 12) return L[tol] = g;
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(s.P, 3)); for (const k in s.at) f.setAttribute(k, new THREE.BufferAttribute(s.at[k].a, s.at[k].k)); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); return L[tol] = f;
  }

  /* o : { T, HW, niveau (0 ou 1), brume, bouger() : fait vivre les animations un instant, pour repérer ce qui bouge } */
  function* alleger(grp, o) { // chaque `yield` peut rendre la main à la page
    const { T, HW, niveau } = o, K = [.011, .0058][niveau], PRES = 8, d = champ(T), seuil = [.0135, .0068][niveau], tol0 = (x, y, z) => { const e = d(x, z) - 3; return e < 0 ? 0 : (e + PRES) * K; };
    const LOIN = [[24, 75], [45, 130]][niveau]; let resteLot = [330000, 640000][niveau]; const bilan = { avant: 0, apres: 0, lots: 0, fusionnes: 0 }, metres = [];
    grp.updateMatrixWorld(true); grp.traverse(m => { if (m.isMesh) metres.push(m); });
    // Ce qui bouge, change de forme ou s'allume et s'éteint reste à part
    const etat = m => { let s = m.instanceMatrix ? m.instanceMatrix.version + ':' + m.count : ''; const e = m.matrixWorld.elements; for (const i of [0, 2, 5, 8, 12, 13, 14]) s += ',' + e[i].toFixed(3); for (const k in m.geometry.attributes) { const a = m.geometry.attributes[k]; s += ';' + (a.version ?? a.data.version); } return s; };
    const avant = metres.map(etat), touche = new Set(metres.filter(m => m.isInstancedMesh && m.instanceMatrix.usage === THREE.DynamicDrawUsage)), montres = new Set(metres.filter(m => m.visible)); // certains décors éteignent eux-mêmes ce qui est loin : les lots s'en chargent mieux
    try { o.bouger(); } catch (e) { console.error('allègement', e); } grp.updateMatrixWorld(true); metres.forEach((m, i) => { if (m.visible) montres.add(m); if (etat(m) !== avant[i]) touche.add(m); });

    // Ce qui bouge : distance à la route la plus courte observée, avec une bonne marge
    const ecart = m => { const n = Math.min(m.instanceMatrix.count, 300); if (m.userData.mobile || m.instanceMatrix.count > 300) return PRES; let e = 1e9; for (let i = 0; i < n; i++) { M.fromArray(m.instanceMatrix.array, i * 16); if (M.elements[0] || M.elements[2]) e = Math.min(e, d(M.elements[12], M.elements[14])); } return e > 1e8 ? PRES : Math.max(PRES, e * .5); };
    const usage = new Map(), partOf = m => { let r = m; while (r.parent && r.parent !== grp) r = r.parent; return r.userData.part || m.userData.part || ''; }; for (const m of metres) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1);
    const familles = new Map(), ombres = [], deja = new Map(), jeter = new Set(), identite = m => { const e = m.matrixWorld.elements, I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; return I.every((v, i) => Math.abs(e[i] - v) < 1e-5); };
    const ranger = (m, p) => { const a = m.material, c = a.uuid + (m.receiveShadow ? 'r' : '') + m.renderOrder + (m.userData.reflet === false ? 'n' : ''); let f = familles.get(c); if (!f) familles.set(c, f = { m, p: [] }); f.p.push(p); };
    let resteOmbre = 160000;
    let fait = 0; for (const m of metres) {
      if (fait > 25000) { fait = 0; yield; }
      const a = m.material, g = m.geometry; if (Array.isArray(a) || m.isReflector || !g.attributes.position || g.isInstancedBufferGeometry || g.groups.length || m.userData.entier) continue; const inst = m.isInstancedMesh, nt = triangles(g) * (inst ? m.count : 1); bilan.avant += nt; fait += nt;
      if (m.castShadow && !m.customDepthMaterial && !touche.has(m) && !m.userData.mobile && montres.has(m)) ombres.push(m); // relu plus bas, avant que la géométrie ne parte
      const part = partOf(m), texture = !!(a.map || a.normalMap || a.emissiveMap || a.roughnessMap), opaque = !a.transparent && a.depthWrite !== false, matiere = a.isMeshStandardMaterial && Object.prototype.hasOwnProperty.call(a, 'customProgramCacheKey') && SURES.test(String(a.customProgramCacheKey()));
      const bouge = touche.has(m), fixe = !bouge && !m.userData.mobile && montres.has(m), libre = (m.onBeforeRender === RIEN || /iroir/.test(String(m.onBeforeRender)) && !/count/.test(String(m.onBeforeRender))) && !m.customDepthMaterial && opaque && !a.wireframe && a.side !== undefined, simple = (a.isMeshStandardMaterial || a.isMeshBasicMaterial) && (matiere || !Object.prototype.hasOwnProperty.call(a, 'onBeforeCompile'));
      const anime = g.attributes.lim && lire(g.attributes.lim).some((v, i) => i % 4 === 2 && v !== 0), extra = Object.values(g.attributes).some(x => x.isInstancedBufferAttribute || (x.isInterleavedBufferAttribute && x.data.isInstancedInterleavedBuffer)), decoupe = a.alphaTest || a.alphaMap, taire = part === 'flore' || part === 'route' || decoupe || a.isShaderMaterial && a.transparent;
      if (inst) {
        // tolérance : celle de l'instance la plus proche de la route
        if (!m.count && !m.userData.mobile && !bouge) continue; const n = m.instanceMatrix.count; let g2 = g, t2 = triangles(g);
        if (!taire && t2 > 24) {
          let t = 1e9; if (m.userData.mobile || m.userData.loin || m.instanceMatrix.usage === THREE.DynamicDrawUsage) t = (m.userData.loin || ecart(m)) * K; else { if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere.radius + g.boundingSphere.center.length(); for (let i = 0; i < m.count; i++) { M.fromArray(m.instanceMatrix.array, i * 16); M.decompose(V, Q, S); const s = Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) || 1; t = Math.min(t, (Math.max(0, d(V.x, V.z) - r * s) * (bouge ? .5 : 1) + PRES) * K / s); if (t <= PRES * K * .8) break; } }
          const r = g.boundingSphere ? g.boundingSphere.radius : 1e9; t = Math.min(t, r * .3); const c = g.uuid + t.toFixed(3); let f = deja.get(c);
          if (!f) { const s = reunir(source(g), () => t, texture); f = new THREE.BufferGeometry(); compacter(f, s, true); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); f.userData.src = s; deja.set(c, f); }
          if (f.index.count > 0 && f.index.count / 3 < t2 * .97) { g2 = f; t2 = f.index.count / 3; if (extra) { g2 = new THREE.BufferGeometry(); for (const k in f.attributes) g2.setAttribute(k, f.attributes[k]); g2.setIndex(f.index); for (const k in g.attributes) { const x = g.attributes[k]; if (x.isInstancedBufferAttribute || (x.data && x.data.isInstancedInterleavedBuffer)) g2.setAttribute(k, x); } } }
        }
        if (fixe && libre && simple && !anime && !extra && (matiere || a.vertexColors && a.type !== 'MeshBasicMaterial') && t2 * m.count <= Math.min(resteLot, [60000, 110000][niveau])) { // peu nombreux : ils rejoignent le lot de leur matière
          resteLot -= t2 * m.count; const niv = [g2], brut = !g2.userData.src; for (const l of [...(brut ? [0] : []), ...(t2 > 40 ? LOIN : [])]) { M.fromArray(m.instanceMatrix.array, 0); const t = Math.min(l * K / (M.getMaxScaleOnAxis() || 1), 1e3), c = g.uuid + 'n' + t.toFixed(3); let f = deja.get(c); if (!f) { const s = reunir(source(niv[niv.length - 1]), () => t, texture); f = { userData: { src: s } }; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(s.P, 3)); for (const k in s.at) q.setAttribute(k, new THREE.BufferAttribute(s.at[k].a, s.at[k].k)); q.setIndex(new THREE.BufferAttribute(s.I, 1)); q.userData.src = s; f = q; deja.set(c, f); } niv.push(f); } if (brut) niv.shift();
          for (let i = 0; i < m.count; i++) { M.fromArray(m.instanceMatrix.array, i * 16).premultiply(m.matrixWorld); const c = m.instanceColor ? m.instanceColor.array.subarray(i * 3, i * 3 + 3) : null; ranger(m, niv.map(q => { const s = source(q, M, c, matiere), s0 = q.userData.src; if (!s0) return reunir(s, () => 0); s.rep = s0.rep; s.np = s0.np; s.ref = s0; return s; })); }
          cacher(m); continue;
        }
        if (g2 !== g) { jeter.add(g); m.geometry = g2; } bilan.apres += t2 * m.count; continue;
      }
      if (nt < 1) continue; const peutLot = fixe && libre && (simple && !anime || identite(m)) && usage.get(g) === 1;
      if (!peutLot) { if (!taire && !bouge && nt > 3000 && opaque) { const e = m.matrixWorld, id = identite(m), s = reunir(source(g), (x, y, z) => { if (id) return tol0(x, y, z); V.set(x, y, z).applyMatrix4(e); return tol0(V.x, V.y, V.z) / (e.getMaxScaleOnAxis() || 1); }, texture); if (s.I.length / 3 < nt * .9) { const f = new THREE.BufferGeometry(); compacter(f, s, false); f.setIndex(new THREE.BufferAttribute(index(s.n, s.I), 1)); f.boundingSphere = g.boundingSphere; if (!f.boundingSphere) { g.computeBoundingSphere(); f.boundingSphere = g.boundingSphere; } jeter.add(g); m.geometry = f; bilan.apres += s.I.length / 3; continue; } } bilan.apres += nt; continue; }
      // une grande nappe de terrain est lisse : ses mailles peuvent grandir bien plus vite que celles d'un objet
      const nappe = /^(terrain|horizon)$/.test(part) && !texture && nt > 15000 ? 5 : 1, tolS = nappe > 1 ? (x, y, z) => { const e = d(x, z) - 12; return e < 0 ? 0 : (e + 4) * K * nappe; } : tol0;
      const id = identite(m), s0 = reunir(source(g, id ? null : m.matrixWorld), taire ? () => 0 : tolS, texture), niv = [s0]; if (!taire && s0.I.length > 300) for (const l of LOIN) niv.push(reunir(niv[niv.length - 1], (x, y, z) => Math.max(l * K * (nappe > 1 ? 9 : 1), tolS(x, y, z)), texture)); if (nappe > 1) for (const q of niv) q.nappe = true;
      // glissières et murets : simplifiés au loin, sauf au ras du sol où la chaussée et ses peintures se touchent presque
      if (part === 'route' && !decoupe && !texture && s0.I.length > 3000) for (const l of LOIN) niv.push(reunir(niv[niv.length - 1], (x, y, z) => y > d.haut(x, z) + .3 ? l * K : T.Z ? 0 : -l * K, texture));
      ranger(m, niv); cacher(m);
    }
    function cacher(m) { m.layers.mask = 0; m.userData.fondu = true; bilan.fusionnes++; jeter.add(m.geometry); }

    /* ombre portée des pièces fixes : un seul maillage, plus grossier */
    let sol = null; if (niveau) {
      const L = []; for (const m of ombres) {
        yield;
        const g = m.geometry, n = m.isInstancedMesh ? m.count : 1, id = deja.size; let src = null;
        for (let i = 0; i < n && resteOmbre > 0; i++) { if (m.isInstancedMesh) M.fromArray(m.instanceMatrix.array, i * 16).premultiply(m.matrixWorld); else M.copy(m.matrixWorld); if (m.isInstancedMesh && d(M.elements[12], M.elements[14]) > 40) continue; const nu = { attributes: { position: g.attributes.position }, index: g.index, drawRange: g.drawRange }, s = reunir(source(nu, M), () => .16), J = []; if (m.isInstancedMesh) { for (const v of s.I) J.push(v); } else for (let t = 0; t < s.I.length; t += 3) { const v = s.I[t] * 3; if (d(s.P[v], s.P[v + 2]) < 40) J.push(s.I[t], s.I[t + 1], s.I[t + 2]); } if (J.length) { s.I = Uint32Array.from(J); L.push([s]); resteOmbre -= J.length / 3; } }
        m.castShadow = false;
      }
      if (L.length) { sol = lot(L, d); const m = new THREE.Mesh(sol.g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.name = 'ombre fixe'; m.castShadow = true; m.frustumCulled = false; m.userData.part = 'allege'; let c = 0; m.onBeforeRender = () => { c = sol.g.drawRange.count; sol.g.drawRange.count = 0; }; m.onAfterRender = () => { sol.g.drawRange.count = c; }; grp.add(m); }
    } else for (const m of ombres) m.castShadow = false;

    for (const m of metres) m.castShadow = false; // seule « ombre fixe » se dessine dans la carte d'ombre d'un téléphone
    // three r128 refait les réglages d'une matière chaque fois qu'elle passe d'un maillage simple à des instances : chaque lot reçoit la sienne, qui suit l'originale en tout
    let idM = 1e6; const J = new Map(), jumelle = a => { let c = J.get(a); if (!c) { c = Object.create(a); Object.defineProperty(c, 'id', { value: idM++ }); J.set(a, c); } return c; }, partagees = new Set(); for (const m of metres) if (m.isInstancedMesh && !m.userData.fondu) partagees.add(m.material); for (const m of metres) if (!m.isInstancedMesh && !m.userData.fondu && partagees.has(m.material)) m.material = jumelle(m.material);
    const lots = []; for (const f of familles.values()) { const l = lot(f.p, d); f.p = null; l.m = new THREE.Mesh(l.g, partagees.has(f.m.material) ? jumelle(f.m.material) : f.m.material); l.m.receiveShadow = f.m.receiveShadow; l.m.renderOrder = f.m.renderOrder; l.m.frustumCulled = false; l.m.name = 'lot'; l.m.userData.part = 'allege'; if (f.m.userData.reflet === false) l.m.userData.reflet = false; l.max = f.m.material.fog === false || f.m.material.isShaderMaterial ? 1e9 : o.brume; grp.add(l.m); lots.push(l); bilan.apres += l.n / 3; bilan.lots++; yield; }
    // Les pièces rangées dans un lot ne gardent rien en mémoire
    const servies = new Set(); grp.traverse(m => { if (m.geometry && !m.userData.fondu) servies.add(m.geometry); }); for (const m of metres) if (m.userData.fondu) m.geometry = vide; for (const f of deja.values()) f.userData.src = null; for (const g of jeter) if (!servies.has(g)) g.dispose();
    for (const m of metres) if (m.userData.fondu && !m.children.length && m.parent) m.parent.remove(m); else if (!touche.has(m)) { m.updateMatrix(); m.matrixAutoUpdate = false; }

    // Petits groupes qui bougent : l'appel de dessin entier est évité quand aucun n'est dans le champ
    const mouvants = []; for (const m of touche) if (m.isInstancedMesh && !m.userData.fondu && !m.frustumCulled && m.instanceMatrix.count <= 200) { const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); mouvants.push({ m, c: g.boundingSphere.center.length() + g.boundingSphere.radius, couche: m.layers.mask }); }
    const MARGE = 7;
    function voir(vues) {
      for (const o of mouvants) {
        const { m } = o, D = m.instanceMatrix.array; let ok = false;
        if (m.visible) for (let i = 0; i < m.count && !ok; i++) { const k = i * 16, x = D[k + 12], y = D[k + 13], z = D[k + 14], r = o.c * Math.max(Math.hypot(D[k], D[k + 1], D[k + 2]), Math.abs(D[k + 5])) + 5; for (const { p, L: [a, b] } of vues) if (a[0] * x + a[1] * y + a[2] * z + a[3] > -r && b[0] * x + b[1] * y + b[2] * z + b[3] > -r && Math.hypot(p.x - x, p.z - z) * seuil * .5 < r) { ok = true; break; } }
        m.layers.mask = ok ? o.couche : 0;
      }
    }
    return {
      bilan, lots, total: 0, ombre: sol, tolerance: K, distance: d,
      // vues : [{ p, L: [plan gauche, plan droit] }] calculées par Tri
      maj(vues, finesse = 1) {
        voir(vues); this.total = 0; const L0 = LOIN[0] * finesse, L1 = LOIN[1] * finesse, T2 = TAILLES.map(t => t / (seuil / finesse));
        for (const l of lots) { const { sph } = l; remplir(l, c => { const x = sph[c * 4], y = sph[c * 4 + 1], z = sph[c * 4 + 2], r = sph[c * 4 + 3] + MARGE; let k = 0, d0 = 1e9; for (const { p, L: [a, b] } of vues) { const e = Math.hypot(p.x - x, p.z - z) - r; if (e > l.max || a[0] * x + a[1] * y + a[2] * z + a[3] < -r || b[0] * x + b[1] * y + b[2] * z + b[3] < -r) continue; k = Math.max(k, e < T2[0] ? 4 : e < T2[1] ? 3 : e < T2[2] ? 2 : 1); if (e < d0) d0 = e; } return k && k + (d0 > L1 ? 16 : d0 > L0 ? 8 : 0); }); this.total += l.g.drawRange.count / 3; }
      },
      majOmbre(x, z, R) { if (sol) remplir(sol, c => Math.hypot(sol.sph[c * 4] - x, sol.sph[c * 4 + 2] - z) < R + sol.sph[c * 4 + 3] ? 4 : 0); },
    };
  }
  alleger.simplifier = simplifier; return alleger;
})();

/* L'appareil du joueur : ce qu'il peut tenir, matières légères, résolution variable, préparation des shaders, ménage en mémoire. */
const Appareil = (() => {
  'use strict';
  const dit = q => typeof matchMedia === 'function' && matchMedia(q).matches;

  /* ---------- profil ---------- */
  // conseil : qualité de départ, 0 à 3. Se fie au doigt, à la mémoire, aux cœurs et au nom de la carte graphique (quand le navigateur le donne)
  function lire(gl) {
    const n = navigator, i = gl.getExtension('WEBGL_debug_renderer_info'), carte = String((i && gl.getParameter(i.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''), memoire = n.deviceMemory || 0, coeurs = n.hardwareConcurrency || 4;
    const doigt = dit('(pointer: coarse)') && !dit('(any-pointer: fine)'), mobile = doigt || /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1), num = r => { const m = carte.match(r); return m ? +m[1] : 0; }, adreno = num(/Adreno\D*(\d{3})/i), mali = num(/Mali-G(\d+)/i);
    const vieux = (adreno && adreno < 610) || /Mali-(4|T)|PowerVR.*(GE|SGX|Rogue G6)|Adreno.*3\d\d/i.test(carte) || (mali && mali < 57 && mali > 9), fort = adreno >= 730 || (mali >= 710 && mali < 1000) || /Apple/i.test(carte) || /Immortalis|Xclipse/i.test(carte), faible = vieux || (memoire && memoire <= 2) || coeurs <= 2;
    const conseil = mobile ? faible ? 0 : 1 : faible && memoire && memoire <= 2 ? 1 : /Intel.*(HD|UHD) Graphics|Mali|Adreno|PowerVR|VideoCore/i.test(carte) ? 2 : 3;
    return { mobile, conseil, fort, faible, carte, memoire, coeurs };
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
     image(ms) à chaque image. Descend vite, remonte doucement, par pas de 2 % : invisible. Vise 60 images par seconde ; si même la plus petite
     taille n'y suffit pas, vise 30 régulières avec une image plus nette. Une hausse qui fait perdre des images n'est pas retentée avant 20 s. */
  const MINI = .6;
  function rythme(profil, niveau, appliquer) {
    const fixe = niveau > 1, max = 1; let e = fixe ? 1 : profil.mobile ? profil.fort ? 1 : .85 : 1, moy = 0, t = 0, pas = 0, bon = 0, cible = 16.7, plafond = max, oubli = 0, leve = -1e9, lent = 0, finesse = 1; appliquer(e);
    return {
      get echelle() { return e; }, get finesse() { return finesse; }, get moyenne() { return moy; }, get cible() { return cible; },
      image(ms, q) {
        if (!(ms > 1) || ms > 250) return q; t += ms; moy = moy ? moy + (ms - moy) * .06 : ms; if (fixe) return q; if (t - pas < 260) return q; pas = t; if (t < 1500) return q; if (t > oubli) plafond = max;
        const trop = moy / cible;
        if (trop > 1.12) {
          bon = 0; if (t - leve < 3500) { plafond = Math.max(MINI, e - .04); oubli = t + 20000; leve = -1e9; }
          if (e > MINI) { e = Math.max(MINI, e - Math.min(.06, .02 + (trop - 1.12) * .12)); appliquer(e); } else if (finesse > .6) finesse = .6; else if (cible < 20) { if ((lent += 260) > 1500) { cible = 33.4; lent = 0; } } else if (moy > 42 && (lent += 260) > 4000 && q > 0) { lent = 0; return q - 1; }
        } else { lent = 0; if (trop < 1.045 && (bon += 260) > 1800 && e < plafond) { e = Math.min(plafond, e + .02); appliquer(e); leve = t; bon = 1500; } if (cible > 20 && moy < 15) cible = 16.7; }
        return q;
      },
    };
  }

  /* ---------- compilation des shaders sans figer la page ----------
     1. toutes les compilations sont lancées d'un coup, sans rien demander au pilote (il travaille en parallèle) ;
     2. on attend qu'elles soient finies, puis on lit leurs paramètres un par un, en rendant la main toutes les 10 ms. */
  const pause = ms => new Promise(ok => setTimeout(ok, ms));
  async function prechauffer(R, scene, cam, progres = () => {}) {
    const gl = R.getContext(), x = gl.getExtension('KHR_parallel_shader_compile'), avant = new Set(R.info.programs), erreurs = R.debug.checkShaderErrors, lireParam = gl.getProgramParameter; let Uni = null;
    R.debug.checkShaderErrors = false; gl.getProgramParameter = function (p, n) { return n === gl.ACTIVE_UNIFORMS ? 0 : lireParam.call(gl, p, n); };
    try { cam.updateMatrixWorld(); R.compile(scene, cam); } finally { delete gl.getProgramParameter; R.debug.checkShaderErrors = erreurs; }
    const L = R.info.programs.filter(p => !avant.has(p)); let t = performance.now(), n = 0;
    for (const p of L) {
      if (x) for (let k = 0; k < 1500 && !gl.isContextLost() && !gl.getProgramParameter(p.program, x.COMPLETION_STATUS_KHR); k++) { await pause(8); t = performance.now(); }
      if (gl.isContextLost()) return; if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) console.error('shader', p.name, gl.getProgramInfoLog(p.program));
      const u = p.getUniforms(); Uni = u.constructor; const v = new Uni(gl, p.program); u.seq = v.seq; u.map = v.map; progres(++n / L.length); if (performance.now() - t > 10) { await pause(0); t = performance.now(); }
    }
    if (Uni) scene.traverse(o => { for (const m of [].concat(o.material || [])) { const q = R.properties.get(m); if (q.currentProgram && q.uniforms) q.uniformsList = Uni.seqWithValue(q.currentProgram.getUniforms().seq, q.uniforms); } });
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
  return { lire, legerete, harmoniques, rythme, prechauffer, inventaire, liberer, instances };
})();
