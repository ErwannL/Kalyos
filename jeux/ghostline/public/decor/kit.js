/* Boîte à outils des décors : registre des morceaux, matière commune, modèles proches et lointains. */
const Decor = (() => {
  const parts = { stade: [], tokyo: [], touge: [], canyon: [], boue: [] };
  // f(ctx) construit un morceau du décor ; ordre croissant
  const part = (theme, name, order, f) => { parts[theme].push({ name, order, f }); parts[theme].sort((a, b) => a.order - b.order); };
  const time = { value: 0 };

  /* tint([[géométrie, couleur, options], ...]) : fusionne des pièces en une seule géométrie colorée.
     options : em (lumière émise, 0..n), tint (1 = prend la couleur de l'instance), rough, metal, crease,
     lim [x, y, amplitude rad, vitesse rad/s] : la pièce pivote autour de l'axe z passant par (x, y), wind (mètres d'oscillation au vent). */
  function tint(liste, crease = .55) {
    const L = []; let n = 0;
    for (const [geo, coul, o = {}] of liste) { const G = Array.isArray(geo) ? geo : [geo]; let m = 0; for (const g of G) m += g.index ? g.index.count : g.attributes.position.count; L.push([G, m, coul, o]); n += m; }
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), A = new Float32Array(n * 4), I = new Float32Array(n * 4), W = new Float32Array(n), c = new THREE.Color(); let b = 0;
    for (const [G, m, coul, o] of L) {
      let e = b * 3; for (const g of G) { const a = g.attributes.position.array; if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) { const k = ix[i] * 3; P[e++] = a[k]; P[e++] = a[k + 1]; P[e++] = a[k + 2]; } } else { P.set(a, e); e += a.length; } }
      lisser(P, N, b, m, o.crease ?? crease); c.set(coul).convertSRGBToLinear(); const em = o.em || 0, te = o.tint || 0, ru = o.rough ?? .8, me = o.metal || 0, w = o.wind || 0;
      for (let i = b; i < b + m; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; A[i * 4] = em; A[i * 4 + 1] = te; A[i * 4 + 2] = ru; A[i * 4 + 3] = me; W[i] = w; if (o.lim) I.set(o.lim, i * 4); } b += m;
    }
    return geometrie({ position: [P, 3], normal: [N, 3], color: [C, 3], aux: [A, 4], lim: [I, 4], wind: [W, 1] });
  }
  const geometrie = o => { const g = new THREE.BufferGeometry(); for (const k in o) g.setAttribute(k, new THREE.BufferAttribute(o[k][0], o[k][1])); return g; };
  // Normales lissées des m sommets à partir de b (triangles sans index), sauf sur les arêtes vives
  function lisser(P, N, b, m, crease) {
    const nt = m / 3 | 0, F = new Float64Array(m), U = new Float64Array(m), id = new Int32Array(m), K = new Int32Array(m * 3), o = b * 3; let t2 = 64; while (t2 < m * 2) t2 *= 2; const table = new Int32Array(t2).fill(-1), nb = new Int32Array(m + 1); let u = 0;
    for (let i = 0; i < m; i++) {
      const x = Math.round(P[o + i * 3] * 500) | 0, y = Math.round(P[o + i * 3 + 1] * 500) | 0, z = Math.round(P[o + i * 3 + 2] * 500) | 0; let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >>> 13) & t2 - 1; let e;
      while ((e = table[h]) >= 0 && (K[e * 3] !== x || K[e * 3 + 1] !== y || K[e * 3 + 2] !== z)) h = h + 1 & t2 - 1; if (e < 0) { e = table[h] = u++; K[e * 3] = x; K[e * 3 + 1] = y; K[e * 3 + 2] = z; } id[i] = e; nb[e + 1]++;
    }
    for (let i = 0; i < u; i++) nb[i + 1] += nb[i]; const ou = nb.slice(0, u), T = new Int32Array(m); for (let i = 0; i < nt * 3; i++) T[ou[id[i]]++] = (i / 3 | 0) * 3; // triangles qui touchent chaque point, dans l'ordre
    for (let k = 0; k < nt * 3; k += 3) {
      const i = o + k * 3, ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3] - ax, by = P[i + 4] - ay, bz = P[i + 5] - az, cx = P[i + 6] - ax, cy = P[i + 7] - ay, cz = P[i + 8] - az, x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx, l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      F[k] = x; F[k + 1] = y; F[k + 2] = z; U[k] = x * l; U[k + 1] = y * l; U[k + 2] = z * l;
    }
    for (let i = 0; i < nt * 3; i++) {
      const t = (i / 3 | 0) * 3, ux = U[t], uy = U[t + 1], uz = U[t + 2], e = id[i]; let x = 0, y = 0, z = 0; for (let q = nb[e]; q < nb[e + 1]; q++) { const v = T[q]; if (U[v] * ux + U[v + 1] * uy + U[v + 2] * uz > crease) { x += F[v]; y += F[v + 1]; z += F[v + 2]; } }
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1), j = o + i * 3; N[j] = x * l; N[j + 1] = y * l; N[j + 2] = z * l;
    }
  }
  // Cars.merge, au bit près, sans tableaux intermédiaires : 4 à 8 fois plus rapide. Tous les fichiers chargés après celui-ci en profitent
  function merge(list, crease = .72) {
    let n = 0; for (const g of list) n += g.index ? g.index.count : g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let e = 0;
    for (const g of list) { const a = g.attributes.position.array; if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) { const k = ix[i] * 3; P[e++] = a[k]; P[e++] = a[k + 1]; P[e++] = a[k + 2]; } } else { P.set(a, e); e += a.length; } }
    lisser(P, N, 0, n, crease); return geometrie({ position: [P, 3], normal: [N, 3] });
  }
  Cars.merge = merge;

  // Matière unique pour les géométries de tint() : couleur, rugosité, métal, lumière et mouvement par sommet
  const cache = {};
  function matter(o = {}) {
    const key = JSON.stringify(o); if (cache[key]) return cache[key];
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .6, ...o });
    m.onBeforeCompile = s => {
      s.uniforms.uT = time;
      s.vertexShader = 'attribute vec4 aux,lim;attribute float wind;uniform float uT;varying vec4 vAux;\n' + s.vertexShader
        .replace('#include <color_vertex>', 'vAux=aux;vColor=color;\n#ifdef USE_INSTANCING_COLOR\nvColor*=mix(vec3(1.),instanceColor,aux.y);\n#endif')
        .replace('#include <beginnormal_vertex>', 'float ph=0.;\n#ifdef USE_INSTANCING\nph=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;\n#endif\nfloat la=lim.z*sin(uT*lim.w+ph),lc=cos(la),ls=sin(la);\n#include <beginnormal_vertex>\nif(lim.z!=0.)objectNormal.xy=mat2(lc,ls,-ls,lc)*objectNormal.xy;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif(lim.z!=0.)transformed.xy=lim.xy+mat2(lc,ls,-ls,lc)*(transformed.xy-lim.xy);if(wind!=0.){transformed.x+=wind*sin(uT*1.7+ph+position.y*.7);transformed.z+=wind*.7*sin(uT*2.3+ph*1.3+position.x);}');
      s.fragmentShader = 'varying vec4 vAux;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*vAux.z;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*vAux.w;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vAux.x;');
    };
    m.customProgramCacheKey = () => 'matter' + key; return cache[key] = m;
  }

  /* Modèles proches / lointains. list : [{x, y, z, h, s, sy, c}] ; near et far : [[géométrie, matière, {cast, recv}], ...].
     Les `max` objets les plus proches des caméras (à moins de `dist` m) prennent le modèle détaillé. */
  const poids = L => L.reduce((s, [g]) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
  function lod(ctx, list, near, far, dist = 60, max = 24) {
    if (ctx.garde) list = list.filter(ctx.garde); // routes en l'air (ponts.js)
    if (far.length || near.length) (ctx.grp.userData.lods = ctx.grp.userData.lods || []).push([list, far.length ? far : near]); // relu par gens.js, qui cherche où tenir debout
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(), white = new THREE.Color(1, 1, 1);
    const mk = (defs, n) => defs.map(([g, m, o = {}]) => { const q = new THREE.InstancedMesh(g, m, Math.max(1, n)); q.frustumCulled = false; q.userData.mobile = true; q.castShadow = !!o.cast; q.receiveShadow = o.recv !== false; for (let i = 0; i < q.count; i++) q.setColorAt(i, white); q.count = 0; ctx.grp.add(q); return q; });
    /* Qualités 0 et 1 : une seule version, posée une fois pour toutes. L'allègement (tri.js) la range dans le lot de sa matière, avec ses propres finesses : aucun appel de dessin en plus. */
    const legere = ctx.level() < 2 && list.length && (far.length && (ctx.level() < 1 || poids(near) * list.length > 60000) ? far : near), sures = Object.values(cache), sure = m => sures.includes(m) || !!m.customProgramCacheKey && /^brute/.test(String(m.customProgramCacheKey())); // brute : bords de route, calculés dans le repère du monde
    if (legere && legere.every(q => sure(q[1])) && poids(legere) * list.length < [45000, 90000][ctx.level()]) {
      const L = legere.map(([g, m, o = {}]) => { const q = new THREE.InstancedMesh(g, m, list.length); q.receiveShadow = o.recv !== false; q.castShadow = !!o.cast; q.frustumCulled = false; list.forEach((p, i) => { q.setMatrixAt(i, M.compose(V.set(p.x, p.z || 0, -p.y), Q.setFromAxisAngle(Y, p.h || 0), S.set(p.s || 1, p.sy || p.s || 1, p.s || 1))); q.setColorAt(i, p.c || white); }); q.userData.aFondre = 2; ctx.grp.add(q); return q; }); return { near: [], far: L, refresh() {} };
    }
    const A = mk(near, max), B = mk(far, list.length), mats = list.map(q => new THREE.Matrix4().compose(V.set(q.x, q.z || 0, -q.y), Q.setFromAxisAngle(Y, q.h || 0), S.set(q.s || 1, q.sy || q.s || 1, q.s || 1)));
    const voir = ctx.vu && !far.some(q => q[2] && q[2].cast), haut = voir ? Math.max(0, ...far.map(([g]) => { if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere.center.length() + g.boundingSphere.radius; })) : 0; let next = 0, sig = '';
    const run = force => {
      const lv = ctx.level(), D = dist * [0, .5, 1, 1.4][lv], cap = Math.floor(max * [0, .4, .75, 1][lv]), keep = Math.floor(list.length * [.35, .65, 1, 1][lv]), cams = ctx.cameras(), petit = lv < 2 && list.length > 100 ? .5 : 1; // foules d'objets : cachées deux fois plus tôt sur téléphone
      const near = []; if (cap) for (let i = 0; i < keep; i++) { const q = list[i]; let d = 1e9; for (const c of cams) d = Math.min(d, Math.hypot(c.x - q.x, -c.z - q.y)); if (d < D) near.push([d, i]); }
      near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, cap); const hd = new Set(near.map(q => q[1])), s = lv + ':' + (voir ? ctx.cap() + ':' + cams.map(c => `${c.x / 6 | 0},${c.z / 6 | 0}`).join() + ':' : '') + [...hd].sort((a, b) => a - b).join(); if (s === sig && !force) return; sig = s;
      const fill = (L, ids) => { for (const m of L) { ids.forEach((i, k) => { m.setMatrixAt(k, mats[i]); m.setColorAt(k, list[i].c || white); }); m.count = ids.length; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } };
      const lo = []; for (let i = 0; i < keep; i++) if (!hd.has(i) && (!voir || ctx.loinOk(list[i].x, list[i].y, petit * haut * Math.max(list[i].s || 1, list[i].sy || 1)) && ctx.vu(list[i].x, list[i].y, haut * Math.max(list[i].s || 1, list[i].sy || 1) + 2))) lo.push(i); fill(A, [...hd]); fill(B, lo);
    };
    ctx.tick((t, dt) => { if (t > next || t < next - 1) { next = t + (next ? .15 : .15 * Math.random()); run(); } /* chaque lot à son tour, pas tous à la même image */ }); run(true); return { near: A, far: B, refresh: () => run(true) };
  }
  // Neige, couleurs, flocons et feuilles de la saison : voir saison.js. Doit passer après les autres morceaux.
  if (typeof Saison !== 'undefined') for (const th in parts) part(th, 'saison', 95, ctx => Saison.habiller(ctx));
  /* ---------- atelier : calculs lourds hors du fil principal ----------
     noyau(nom, () => texte) déclare une fonction pure par le texte de son expression (fonction.toString()), avant le premier appel à l'atelier.
     confier(nom, [arguments]) la lance dans un worker et rend une promesse. Géométries et tableaux typés voyagent (la fonction ne doit pas les modifier) ;
     tout autre objet (matière...) y devient un jeton et revient tel quel, comme une géométrie rendue sans changement.
     Workers interdits ou en panne : la promesse est rejetée, et l'appelant refait le calcul sur place. */
  const noyaux = {}, noyau = (nom, texte) => { noyaux[nom] = texte; };
  // Ce qu'il faut de THREE dans le worker, avec les mêmes formules que three r128
  function etabli() {
    const THREE = self.THREE = {
      BufferAttribute: class { constructor(a, k, z) { this.array = a; this.itemSize = k; this.count = a.length / k; this.normalized = z === true; this.isBufferAttribute = true; this.version = 0; this.usage = 35044; this.updateRange = { offset: 0, count: -1 }; } setUsage(u) { this.usage = u; return this; } onUpload() { return this; } getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; } getW(i) { return this.array[i * this.itemSize + 3]; } },
      BufferGeometry: class {
        constructor() { this.attributes = {}; this.index = null; this.isBufferGeometry = true; this.groups = []; this.drawRange = { start: 0, count: Infinity }; this.userData = {}; this.boundingSphere = null; }
        setAttribute(n, a) { this.attributes[n] = a; return this; } setIndex(i) { this.index = i; return this; } dispose() { }
        clone() { const g = new THREE.BufferGeometry(); for (const k in this.attributes) { const a = this.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(a.array.slice(), a.itemSize, a.normalized)); } if (this.index) g.setIndex(new THREE.BufferAttribute(this.index.array.slice(), 1)); g.userData = this.userData; g.drawRange = { ...this.drawRange }; return g; }
        computeBoundingSphere() {
          const p = this.attributes.position, s = [1 / 0, 1 / 0, 1 / 0, -1 / 0, -1 / 0, -1 / 0]; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)]; for (let j = 0; j < 3; j++) { s[j] = Math.min(s[j], v[j]); s[j + 3] = Math.max(s[j + 3], v[j]); } }
          const c = p.count ? new THREE.Vector3((s[0] + s[3]) * .5, (s[1] + s[4]) * .5, (s[2] + s[5]) * .5) : new THREE.Vector3(0, 0, 0); let r = 0; for (let i = 0; i < p.count; i++) { const x = c.x - p.getX(i), y = c.y - p.getY(i), z = c.z - p.getZ(i); r = Math.max(r, x * x + y * y + z * z); } this.boundingSphere = new THREE.Sphere(c, Math.sqrt(r));
        }
      },
      Sphere: class { constructor(c = new THREE.Vector3(), r = -1) { this.center = c; this.radius = r; } },
      Vector3: class {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } length() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
        applyMatrix4(m) { const { x, y, z } = this, e = m.elements, w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; return this; }
        setFromMatrixPosition(m) { const e = m.elements; this.x = e[12]; this.y = e[13]; this.z = e[14]; return this; }
      },
      Quaternion: class { },
      Matrix4: class {
        constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; this.isMatrix4 = true; } fromArray(a, o = 0) { for (let i = 0; i < 16; i++) this.elements[i] = a[i + o]; return this; } copy(m) { return this.fromArray(m.elements); }
        premultiply(m) { const a = m.elements, b = this.elements, r = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) r[j * 4 + i] = a[i] * b[j * 4] + a[i + 4] * b[j * 4 + 1] + a[i + 8] * b[j * 4 + 2] + a[i + 12] * b[j * 4 + 3]; this.elements = r; return this; }
        getMaxScaleOnAxis() { const e = this.elements; return Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); }
        renverse() { const e = this.elements; return e[0] * (e[5] * e[10] - e[9] * e[6]) - e[4] * (e[1] * e[10] - e[9] * e[2]) + e[8] * (e[1] * e[6] - e[5] * e[2]) < 0; }
        decompose(p, q, s) { const e = this.elements; let x = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]); const y = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), z = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]); if (this.renverse()) x = -x; p.x = e[12]; p.y = e[13]; p.z = e[14]; s.x = x; s.y = y; s.z = z; return this; } // sans la rotation
      },
      DataUtils: { toHalfFloat: v => demiF(v) },
    };
    THREE.InstancedBufferAttribute = class extends THREE.BufferAttribute { constructor(...a) { super(...a); this.isInstancedBufferAttribute = true; } }; THREE.Float16BufferAttribute = class extends THREE.BufferAttribute { constructor(a, k, z) { super(a instanceof Uint16Array ? a : new Uint16Array(a), k, z); this.isFloat16BufferAttribute = true; } }; THREE.Float32BufferAttribute = class extends THREE.BufferAttribute { constructor(a, k, z) { super(a instanceof Float32Array ? a : new Float32Array(a), k, z); } };
    THREE.StaticDrawUsage = 35044; THREE.DynamicDrawUsage = 35048;
    const fl = new Float32Array(1), en = new Int32Array(fl.buffer); // comme DataUtils.toHalfFloat de three r128
    const demiF = v => { fl[0] = v; const x = en[0]; let b = x >> 16 & 0x8000, m = x >> 12 & 0x07ff; const e = x >> 23 & 0xff; if (e < 103) return b; if (e > 142) { b |= 0x7c00; b |= (e == 255 ? 0 : 1) && x & 0x007fffff; return b; } if (e < 113) { m |= 0x0800; b |= (m >> 114 - e) + (m >> 113 - e & 1); return b; } b |= e - 112 << 10 | m >> 1; b += m & 1; return b; };
    // arguments et résultats : voir plier() et ouvrir() côté page
    const ouvrir = (v, vus) => {
      if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v; if (vus.has(v)) return vus.get(v); if (Array.isArray(v)) { const L = []; vus.set(v, L); for (const q of v) L.push(ouvrir(q, vus)); return L; }
      if (v.$g) { const g = new THREE.BufferGeometry(); vus.set(v, g); g.numero = v.n; g.uuid = 'g' + v.n; for (const k in v.$g) { const q = v.$g[k], a = q.t === 2 ? new THREE.Float16BufferAttribute(q.a, q.k, q.z) : q.t === 1 ? new THREE.InstancedBufferAttribute(q.a, q.k, q.z) : new THREE.BufferAttribute(q.a, q.k, q.z); a.usage = q.u; g.attributes[k] = a; } if (v.i) g.setIndex(new THREE.BufferAttribute(v.i, 1)); if (v.d) g.drawRange = { start: v.d[0], count: v.d[1] }; if (v.s) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(v.s[0], v.s[1], v.s[2]), v.s[3]); return g; }
      const o = {}; vus.set(v, o); for (const k in v) o[k] = ouvrir(v[k], vus); return o; };
    const plier = (v, vus, T) => {
      if (ArrayBuffer.isView(v)) { T.add(v.buffer); return v; } if (!v || typeof v !== 'object') return v; if (v.$r !== undefined || v.numero !== undefined) return { $r: v.$r ?? v.numero }; if (vus.has(v)) return vus.get(v); if (Array.isArray(v)) { const L = []; vus.set(v, L); for (const q of v) L.push(plier(q, vus, T)); return L; }
      if (v.isBufferGeometry) { const g = {}, o = { $g: g }; vus.set(v, o); for (const k in v.attributes) { const a = v.attributes[k]; T.add(a.array.buffer); g[k] = { a: a.array, k: a.itemSize, z: a.normalized, t: a.isInstancedBufferAttribute ? 1 : a.isFloat16BufferAttribute ? 2 : 0, u: a.usage }; } if (v.index) { o.i = v.index.array; T.add(o.i.buffer); } if (v.drawRange.count < Infinity) o.d = [v.drawRange.start, v.drawRange.count]; if (v.boundingSphere) { const { center: c, radius: r } = v.boundingSphere; o.s = [c.x, c.y, c.z, r]; } return o; }
      const o = {}; vus.set(v, o); for (const k in v) if (typeof v[k] !== 'function') o[k] = plier(v[k], vus, T); return o; };
    self.onmessage = e => { const { id, nom, args } = e.data; try { const T = new Set(), r = plier(NOYAUX[nom](...ouvrir(args, new Map())), new Map(), T); self.postMessage({ id, r }, [...T].filter(b => b.byteLength)); } catch (x) { self.postMessage({ id, erreur: String(x && x.stack || x) }); } };
  }
  const plier = (v, vus, table) => {
    if (!v || ArrayBuffer.isView(v) || typeof v !== 'object' && typeof v !== 'function') return v; if (vus.has(v)) return vus.get(v); if (Array.isArray(v)) { const L = []; vus.set(v, L); for (const q of v) L.push(plier(q, vus, table)); return L; }
    if (v.isBufferGeometry) { const g = {}, o = { $g: g, n: table.push(v) - 1 }; vus.set(v, o); for (const k in v.attributes) { const a = v.attributes[k]; if (!a.isInterleavedBufferAttribute) g[k] = { a: a.array, k: a.itemSize, z: a.normalized, t: a.isInstancedBufferAttribute ? 1 : a.isFloat16BufferAttribute ? 2 : 0, u: a.usage }; } if (v.index) o.i = v.index.array; if (v.drawRange.count < Infinity) o.d = [v.drawRange.start, v.drawRange.count]; if (v.boundingSphere) { const { center: c, radius: r } = v.boundingSphere; o.s = [c.x, c.y, c.z, r]; } return o; }
    if (Object.getPrototypeOf(v) !== Object.prototype) { const o = { $r: table.push(v) - 1 }; vus.set(v, o); return o; } const o = {}; vus.set(v, o); for (const k in v) o[k] = plier(v[k], vus, table); return o; };
  const ouvrir = (v, vus, table) => {
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v; if (v.$r !== undefined) return table[v.$r]; if (vus.has(v)) return vus.get(v); if (Array.isArray(v)) { const L = []; vus.set(v, L); for (const q of v) L.push(ouvrir(q, vus, table)); return L; }
    if (v.$g) { const g = new THREE.BufferGeometry(); vus.set(v, g); for (const k in v.$g) { const q = v.$g[k], a = new THREE[q.t === 2 ? 'Float16BufferAttribute' : q.t === 1 ? 'InstancedBufferAttribute' : 'BufferAttribute'](q.a, q.k, q.z); a.array = q.a; a.usage = q.u; g.setAttribute(k, a); } if (v.i) g.setIndex(new THREE.BufferAttribute(v.i, 1)); if (v.d) g.setDrawRange(...v.d); if (v.s) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(v.s[0], v.s[1], v.s[2]), v.s[3]); return g; }
    const o = {}; vus.set(v, o); for (const k in v) o[k] = ouvrir(v[k], vus, table); return o; };
  /* tache(nom, arguments, surPlace, poser) : même calcul dans l'atelier si le chargement est souple (Decor.souple, réglé par world.charger), sinon tout de suite.
     poser(résultat) est appelé quand c'est prêt ; world.charger attend Decor.enCours avant de montrer le circuit. */
  const enCours = [];
  function tache(nom, args, surPlace, poser) { if (!etat.souple) return poser(surPlace()); const p = confier(nom, args).catch(surPlace).then(poser).catch(e => console.error('décor, tâche ' + nom, e)).then(() => { const i = enCours.indexOf(p); if (i >= 0) enCours.splice(i, 1); }); enCours.push(p); }
  const etat = { souple: false, debut: 1e18 };
  // Un morceau écrit en générateur fait `if (Decor.souffle()) yield;` aux bons endroits : la page reprend la main toutes les 26 ms environ, seulement en chargement souple
  const souffle = () => performance.now() - etat.debut > 26;
  const fini = g => { let e = g.next(); while (!e.done) e = g.next(); return e.value; }; // un générateur mené au bout d'une traite
  // Mène un générateur au bout en tâche de fond, par tranches de 26 ms, en attendant les promesses qu'il rend
  async function mener(g) {
    let v = await new Promise(ok => setTimeout(ok, 0)); for (;;) { const s = etat.souple, d = etat.debut; let e; etat.souple = true; etat.debut = performance.now(); try { e = g.next(v); } finally { etat.souple = s; etat.debut = d; } if (e.done) return e.value; v = e.value && e.value.then ? await e.value : await new Promise(ok => setTimeout(ok, 0)); }
  }
  let equipe = null, panne = typeof Worker === 'undefined', tours = 0; const attente = new Map();
  function embaucher() {
    const code = `'use strict';const NOYAUX={};\n(${etabli})();\n` + Object.keys(noyaux).map(n => `NOYAUX[${JSON.stringify(n)}]=(${noyaux[n]()});`).join('\n'), u = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    equipe = Array.from({ length: Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, () => { const w = new Worker(u); w.charge = 0; w.onmessage = e => { const { id, r, erreur } = e.data, a = attente.get(id); if (!a) return; attente.delete(id); w.charge--; if (erreur) a.non(new Error(erreur)); else a.ok(ouvrir(r, new Map(), a.table)); }; w.onerror = e => { e.preventDefault?.(); licencier(e.message || 'worker refusé'); }; return w; });
  }
  function licencier(raison) { panne = true; for (const w of equipe || []) w.terminate(); equipe = null; for (const a of attente.values()) a.non(new Error(raison)); attente.clear(); console.warn('atelier fermé :', raison); }
  function confier(nom, args) {
    if (panne) return Promise.reject(new Error('pas d\'atelier')); try { if (!equipe) embaucher(); } catch (e) { licencier(e.message); return Promise.reject(e); }
    return new Promise((ok, non) => { const id = ++tours, table = [], w = equipe.reduce((a, b) => b.charge < a.charge ? b : a); attente.set(id, { ok, non, table }); w.charge++; try { w.postMessage({ id, nom, args: plier(args, new Map(), table) }); } catch (e) { attente.delete(id); w.charge--; non(e); } });
  }
  /* Mètre s du circuit (T.S, comme Sim : départ des tremplins, zones, accélérateurs) -> rang dans T.X, avec sa partie décimale. Les points ne sont pas tout à fait
     espacés d'un mètre : jusqu'à 6 m d'écart en fin de tour. Confondre les deux dessinait les tremplins à côté de l'endroit où les voitures montent. */
  const rang = (T, s) => { const N = T.N, S = T.S; s = ((s % T.L) + T.L) % T.L; let a = 0, b = N; while (b - a > 1) { const m = a + b >> 1; if (S[m] <= s) a = m; else b = m; } const fin = a + 1 < N ? S[a + 1] : T.L; return a + (fin > S[a] ? Math.min(.9999, (s - S[a]) / (fin - S[a])) : 0); };
  /* Ce qui vole (hélicoptères, ballons, dirigeables, oiseaux) passe au-dessus de tout le décor. Carte des hauteurs par cases de 12 m, remplie peu à peu
     pendant les premières images. min(x, y, marge, r) : altitude à garder en (x, y) pour un engin de rayon r ; elle monte et descend en pente douce autour des obstacles. */
  const volant = m => { m.userData.vole = true; return m; };
  function survol(ctx) {
    const { grp, T, tick } = ctx; if (grp.userData.survol) return grp.userData.survol; const C = 12, B = 240, [bx0, by0, bx1, by1] = T.box, x0 = bx0 - B, y0 = by0 - B, W = Math.ceil((bx1 - bx0 + 2 * B) / C), H = Math.ceil((by1 - by0 + 2 * B) / C), h = new Float32Array(W * H).fill(-1e4);
    const mettre = (x, y, z) => { const a = Math.floor((x - x0) / C), b = Math.floor((y - y0) / C); if (a >= 0 && b >= 0 && a < W && b < H && z > h[b * W + a]) h[b * W + a] = z; };
    const Z = T.dessus || T.Z; for (let i = 0; i < T.N; i += 2) for (const o of [-T.hw, 0, T.hw]) mettre(T.X[i] - T.TY[i] * o, T.Y[i] + T.TX[i] * o, (Z ? Z[i] : 0) + 1.2);
    /* Colonnes témoins : pour ce qui vole entre les façades (drones). Colonne {x, y, h, a, b} : demi-longueur a, demi-largeur b ; elle reçoit dans `pris` un bit par tranche de 1 m
       occupée entre 5 et 29 m au-dessus de z0. Chaque triangle voisin est découpé par les quatre côtés de la colonne. */
    let col = null; const G = 8, cle = (a, b) => a * 65536 + b; const coupe = (P, f) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], d = f(p), e = f(q); if (d <= 0) o.push(p); if (d < 0 && e > 0 || d > 0 && e < 0) { const t = d / (d - e); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); } } return o; };
    const triangle = (A, B, D) => {
      const u0 = Math.min(A[0], B[0], D[0]), u1 = Math.max(A[0], B[0], D[0]), v0 = Math.min(A[1], B[1], D[1]), v1 = Math.max(A[1], B[1], D[1]), z0 = Math.min(A[2], B[2], D[2]), z1 = Math.max(A[2], B[2], D[2]); if (z1 < col.bas + 5 || z0 > col.haut + 29) return;
      const a1 = Math.min(Math.floor((u1 - x0) / G), col.W), b1 = Math.min(Math.floor((v1 - y0) / G), col.H); for (let a = Math.max(0, Math.floor((u0 - x0) / G)); a <= a1; a++) for (let b = Math.max(0, Math.floor((v0 - y0) / G)); b <= b1; b++) { const L = col.cases.get(cle(a, b)); if (L) for (const c of L) {
        if (c.x + c.R < u0 || c.x - c.R > u1 || c.y + c.R < v0 || c.y - c.R > v1) continue; const X = Math.cos(c.h), Y = Math.sin(c.h); let P = [A, B, D]; for (const s of [1, -1]) { P = coupe(P, p => s * ((p[0] - c.x) * X + (p[1] - c.y) * Y) - c.a); P = coupe(P, p => s * ((p[1] - c.y) * X - (p[0] - c.x) * Y) - c.b); }
        if (P.length) { let m = 1e9, n = -1e9; for (const p of P) { m = Math.min(m, p[2]); n = Math.max(n, p[2]); } for (let k = Math.max(5, Math.floor(m - c.z0)); k <= Math.min(29, Math.floor(n - c.z0)); k++) c.pris |= 1 << k; } } }
    };
    function* temoins(L) { // triangles de tout ce qui est posé, colonnes comprises
      const P = [[], [], []], V = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), S = new THREE.Sphere(), pres = (x, y, r) => { const a0 = Math.floor((x - r - x0) / G), a1 = Math.floor((x + r - x0) / G), b0 = Math.floor((y - r - y0) / G), b1 = Math.floor((y + r - y0) / G); if ((a1 - a0) * (b1 - b0) > 400) return true; for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) if (col.cases.has(cle(a, b))) return true; return false; }; let n = 0;
      const mail = function* (g, M) { const p = g.attributes.position, X = g.index, nt = X ? X.count : p.count; for (let t = 0; t + 2 < nt; t += 3) { for (let k = 0; k < 3; k++) { V.fromBufferAttribute(p, X ? X.getX(t + k) : t + k).applyMatrix4(M); P[k][0] = V.x; P[k][1] = -V.z; P[k][2] = V.y; } triangle(...P); if (!(++n % 3000)) yield; } };
      for (const m of L) { const g = m.geometry, s = m.userData.source, nb = s ? s.src.length / 16 : m.isInstancedMesh ? m.count : 1; for (let k = 0; k < nb; k++) { M.copy(m.matrixWorld); if (m.isInstancedMesh) { if (s) I.fromArray(s.src, k * 16); else m.getMatrixAt(k, I); I.elements[3] = I.elements[7] = I.elements[11] = 0; I.elements[15] = 1; M.multiply(I); } S.copy(g.boundingSphere).applyMatrix4(M); if (S.center.y + S.radius > col.bas + 5 && pres(S.center.x, -S.center.z, S.radius)) yield* mail(g, M); if (!(k % 500) && k) yield; } }
      for (const [L, F] of grp.userData.lods || []) for (const [g] of F) { if (!g.boundingSphere) g.computeBoundingSphere(); for (const q of L) { const s = q.s || 1; M.makeRotationY(q.h || 0).scale(V.set(s, q.sy || s, s)).setPosition(q.x, q.z || 0, -q.y); S.copy(g.boundingSphere).applyMatrix4(M); if (S.center.y + S.radius > col.bas + 5 && pres(q.x, q.y, S.radius)) yield* mail(g, M); } yield; }
    }
    let pieces = null; const saisir = () => { // relevé avant l'allègement (tri.js), qui découpe et fond les maillages
      const L = []; grp.updateMatrixWorld(true); grp.traverse(m => { if (!m.isMesh || !m.geometry.attributes.position) return; const mt = Array.isArray(m.material) ? m.material[0] : m.material; for (let q = m; q; q = q.parent) if (q.userData.vole || q.userData.ciel) return; if (m.userData.mobile && !m.userData.source && !m.userData.liste || mt.blending === THREE.AdditiveBlending || mt.side === THREE.BackSide || mt.transparent && !mt.depthWrite || m.renderOrder < 0) return; const A = m.isInstancedMesh && m.instanceMatrix.array; const g = m.geometry; L.push({ geometry: { index: g.index, attributes: { position: g.attributes.position }, boundingSphere: g.boundingSphere, boundingBox: g.boundingBox, computeBoundingSphere() { if (!g.boundingSphere) g.computeBoundingSphere(); this.boundingSphere = g.boundingSphere; }, computeBoundingBox() { this.boundingBox = new THREE.Box3().setFromBufferAttribute(g.attributes.position); } }, matrixWorld: m.matrixWorld.clone(), isInstancedMesh: m.isInstancedMesh, count: m.count, userData: { source: m.userData.source, liste: m.userData.liste }, getMatrixAt: (k, I) => I.fromArray(A, k * 16) }); }); return L; };
    function* remplir() {
      const L = pieces || saisir(); pieces = null;
      const M = new THREE.Matrix4(), I = new THREE.Matrix4(), V = new THREE.Vector3(), D = new THREE.Vector3();
      for (const m of L) {
        const g = m.geometry, S = m.userData.source, Q = m.userData.liste; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > 1e4) continue;
        if (Q) { const s = g.boundingSphere.center.y + g.boundingSphere.radius; for (const q of Q) mettre(q.x, q.y, (q.z || 0) + s * (q.sy || q.s || 1)); yield; continue; }
        if (!m.isInstancedMesh) { const p = g.attributes.position, pas = p.count > 6e4 ? 3 : 1; for (let i = 0; i < p.count; i += pas) { V.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); mettre(V.x, -V.z, V.y); if (!(i % 12000) && i) yield; } yield; continue; }
        if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, n = S ? S.src.length / 16 : m.count; for (let k = 0; k < n; k++) { if (S) I.fromArray(S.src, k * 16); else m.getMatrixAt(k, I); I.elements[3] = I.elements[7] = I.elements[11] = 0; I.elements[15] = 1; M.multiplyMatrices(m.matrixWorld, I); const nx = Math.min(12, Math.ceil((b.max.x - b.min.x) * M.getMaxScaleOnAxis() / 10) || 1), nz = Math.min(12, Math.ceil((b.max.z - b.min.z) * M.getMaxScaleOnAxis() / 10) || 1);
          for (let u = 0; u <= nx; u++) for (let v = 0; v <= nz; v++) { V.set(b.min.x + (b.max.x - b.min.x) * u / nx, b.max.y, b.min.z + (b.max.z - b.min.z) * v / nz).applyMatrix4(M); mettre(V.x, -V.z, V.y); } if (!(k % 500) && k) yield; } yield;
      }
      for (const [L, F] of grp.userData.lods || []) { let s = 0; for (const [g] of F) { if (!g.boundingBox) g.computeBoundingBox(); s = Math.max(s, g.boundingBox.max.y); } for (const q of L) mettre(q.x, q.y, (q.z || 0) + s * (q.sy || q.s || 1)); yield; }
      if (col) yield* temoins(L);
    }
    let suite = null; const S = grp.userData.survol = { pret: false, saisir() { pieces = saisir(); }, colonnes(L) { col = { cases: new Map(), bas: 1e9, haut: -1e9, W: Math.ceil(W * C / G), H: Math.ceil(H * C / G) }; for (const c of L) { c.pris = 0; c.R = Math.hypot(c.a, c.b); col.bas = Math.min(col.bas, c.z0); col.haut = Math.max(col.haut, c.z0); for (let a = Math.floor((c.x - c.R - x0) / G); a <= Math.floor((c.x + c.R - x0) / G); a++) for (let b = Math.floor((c.y - c.R - y0) / G); b <= Math.floor((c.y + c.R - y0) / G); b++) { const k = cle(a, b); if (!col.cases.has(k)) col.cases.set(k, []); col.cases.get(k).push(c); } } }, min(x, y, marge = 10, r = 0) { const R = 13, a0 = Math.floor((x - x0) / C), b0 = Math.floor((y - y0) / C); let z = -1e4; for (let b = Math.max(0, b0 - R); b <= Math.min(H - 1, b0 + R); b++) for (let a = Math.max(0, a0 - R); a <= Math.min(W - 1, a0 + R); a++) { const v = h[b * W + a]; if (v + marge <= z) continue; const d = Math.hypot(x0 + (a + .5) * C - x, y0 + (b + .5) * C - y); z = Math.max(z, v + marge - Math.max(0, d - 10 - r) * .55); } return z; } };
    tick(() => { if (S.pret) return; suite = suite || remplir(); const t0 = performance.now(); do if (suite.next().done) { S.pret = true; suite = null; return; } while (performance.now() - t0 < 2.5); }); return S;
  }
  const memoRangs = new WeakMap(), enRangs = (T, L) => { if (!L) return []; let R = memoRangs.get(L); if (!R || R.length !== L.length) memoRangs.set(L, R = L.map(z => { const a = rang(T, z.s), b = rang(T, z.s + (z.len || 0)); return { ...z, s: a, len: b >= a ? b - a : b + T.N - a }; })); return R; }; // sauts, zones : mètres de sim.js -> rangs
  return { rang, enRangs, survol, volant, part, parts, noyau, confier, tache, enCours, etat, souffle, fini, mener, tint, merge, lisser, matter, lod, time };
})();
