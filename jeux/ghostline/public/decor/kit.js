/* Boîte à outils des décors : registre des morceaux, matière commune, modèles proches et lointains. */
const Decor = (() => {
  const parts = { stade: [], tokyo: [], touge: [], canyon: [], boue: [] };
  // f(ctx) construit un morceau du décor ; ordre croissant
  const part = (theme, name, order, f) => { parts[theme].push({ name, order, f }); parts[theme].sort((a, b) => a.order - b.order); };
  const time = { value: 0 };

  /* tint([[géométrie, couleur, options], ...]) : fusionne des pièces en une seule géométrie colorée.
     options : em (lumière émise, 0..n), tint (1 = prend la couleur de l'instance), rough, metal, crease,
     lim [x, y, amplitude rad, vitesse rad/s] : la pièce pivote autour de l'axe z passant par (x, y), wind (mètres d'oscillation au vent). */
  function tint(list, crease = .55) {
    const P = [], N = [], C = [], A = [], L = [], W = [], c = new THREE.Color();
    for (const [geo, col, o = {}] of list) {
      const g = Cars.merge(Array.isArray(geo) ? geo : [geo], o.crease ?? crease), p = g.attributes.position.array, n = g.attributes.normal.array, k = p.length / 3; c.set(col).convertSRGBToLinear();
      for (let i = 0; i < p.length; i++) { P.push(p[i]); N.push(n[i]); }
      const lim = o.lim || [0, 0, 0, 0], a = [o.em || 0, o.tint || 0, o.rough ?? .8, o.metal || 0], w = o.wind || 0;
      for (let i = 0; i < k; i++) { C.push(c.r, c.g, c.b); A.push(...a); L.push(...lim); W.push(w); }
    }
    const g = new THREE.BufferGeometry(), set = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); set('position', P, 3); set('normal', N, 3); set('color', C, 3); set('aux', A, 4); set('lim', L, 4); set('wind', W, 1); return g;
  }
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
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(), white = new THREE.Color(1, 1, 1);
    const mk = (defs, n) => defs.map(([g, m, o = {}]) => { const q = new THREE.InstancedMesh(g, m, Math.max(1, n)); q.frustumCulled = false; q.userData.mobile = true; q.castShadow = !!o.cast; q.receiveShadow = o.recv !== false; for (let i = 0; i < q.count; i++) q.setColorAt(i, white); q.count = 0; ctx.grp.add(q); return q; });
    /* Qualités 0 et 1 : une seule version, posée une fois pour toutes. L'allègement (tri.js) la range dans le lot de sa matière, avec ses propres finesses : aucun appel de dessin en plus. */
    const legere = ctx.level() < 2 && list.length && (far.length && (ctx.level() < 1 || poids(near) * list.length > 60000) ? far : near), sures = Object.values(cache);
    if (legere && legere.every(q => sures.includes(q[1])) && poids(legere) * list.length < [45000, 90000][ctx.level()]) {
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
    ctx.tick((t, dt) => { if (t > next || t < next - 1) { next = t + .15; run(); } }); run(true); return { near: A, far: B, refresh: () => run(true) };
  }
  // Neige, couleurs, flocons et feuilles de la saison : voir saison.js. Doit passer après les autres morceaux.
  if (typeof Saison !== 'undefined') for (const th in parts) part(th, 'saison', 95, ctx => Saison.habiller(ctx));
  return { part, parts, tint, matter, lod, time };
})();
