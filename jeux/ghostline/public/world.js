/* Rendu 3D. Repère : sim (x, y, altitude z) -> three (x, z, -y). Trois ambiances : stade, tokyo, touge. */
const World = (canvas) => {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); // l'écran ne reçoit que la passe finale : l'anticrénelage se fait avant
  const profil = Appareil.lire(R.getContext()), small = profil.mobile || Math.min(innerWidth, innerHeight) < 600; Appareil.legerete(); const garde = Appareil.garder(R); Garage.paliers = garde.parallele; Appareil.instances(R);
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  // Carte d'ombre : seulement les tranches et les objets de la zone du soleil (voir Tranches dans tri.js)
  const brancherOmbres = () => { const S = R.shadowMap, rendre = S.render; S.render = function (L, sc, c) { const p = sc === scene && tri && tri.plus; if (!p || !L.length || !S.enabled || !S.autoUpdate && !S.needsUpdate) return rendre.call(S, L, sc, c); p.ombres(sun); rendre.call(S, L, sc, c); p.rendre(); }; }; brancherOmbres(); // à refaire après une perte du contexte : three repart d'une carte d'ombre neuve
  const scene = new THREE.Scene(), _c = 0;
  const lin = h => new THREE.Color(h).convertSRGBToLinear(), JP = '"Dela Gothic One","Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif';
  const tex = (w, h, f, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = profil.mobile ? 2 : 8; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.redraw = () => { g.clearRect(0, 0, w, h); f(g, w, h); t.needsUpdate = true; }; return t; };
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
  const std = o => new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, ...o }), glow = (hex, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: lin(hex).multiplyScalar(k), ...o });
  const { merge, box, ext, poly } = Cars;
  // Relief : une image en niveaux de gris (hauteur) devient une carte de normales
  function relief(size, k, f) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, size, size); f(g, size, size); const s = g.getImageData(0, 0, size, size).data, o = g.createImageData(size, size), h = (x, y) => s[(((y + size) % size) * size + (x + size) % size) * 4] / 255; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const dx = (h(x - 1, y) - h(x + 1, y)) * k, dy = (h(x, y + 1) - h(x, y - 1)) * k, l = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4; o.data[i] = (dx * l * .5 + .5) * 255; o.data[i + 1] = (dy * l * .5 + .5) * 255; o.data[i + 2] = (l * .5 + .5) * 255; o.data[i + 3] = 255; } g.putImageData(o, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = profil.mobile ? 2 : 8; return t; }
  // Cartes de feuillage : deux faces, normales gonflées depuis le centre pour un éclairage doux
  function cards(list) { const p = [], n = [], u = []; for (const [m, w, h, c] of list) { const P = (a, b) => m.clone().addScaledVector(w, a).addScaledVector(h, b), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [P(a, b), (a + 1) / 2, (b + 1) / 2]); for (const t of [[0, 1, 2], [0, 2, 3], [0, 2, 1], [0, 3, 2]]) for (const i of t) { const [v, s, r] = q[i], d = v.clone().sub(c).normalize(); p.push(v.x, v.y, v.z); n.push(d.x, d.y, d.z); u.push(s, r); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g; }
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  const THEMES = {
    stade: { night: 0, fog: [0xbfe4f8, 350, 1700], sky: ['#1267bd', '#58b1ea', '#d4edfa'], hemi: [0xdff1ff, 0x6b8a4c, .75], sun: [0xfff0d0, 1.9], dir: [70, 120, 55], bloom: [.18, .5, 1.05], expo: .92, smoke: [1, 1, 1, .5] },
    tokyo: { night: 1, fog: [0x1a1038, 60, 620], sky: ['#05040f', '#1b0f3d', '#5a2060'], hemi: [0x8f86ff, 0x3a2050, .55], sun: [0xc9c4ff, .55], dir: [25, 120, 20], bloom: [.62, .65, .82], expo: 1.15, smoke: [.85, .62, 1, .42] },
    touge: { night: 1, fog: [0x0f1c33, 50, 760], sky: ['#030713', '#0d1f42', '#33507a'], hemi: [0x7d9ae0, 0x101a1c, .34], sun: [0xa9c2ff, .5], dir: [-80, 110, -50], bloom: [.5, .6, .85], expo: 1.15, smoke: [.82, .88, 1, .4] },
    // désert au coucher du soleil
    canyon: { night: 0, fog: [0xf0b48a, 220, 2600], sky: ['#2b3f86', '#e88a5a', '#ffd9a0'], hemi: [0xffd9c0, 0xa8552e, .86], sun: [0xffc98a, 2.1], dir: [-110, 62, 60], bloom: [.24, .5, 1], expo: .98, smoke: [.86, .62, .44, .6] },
    // forêt détrempée, soleil qui perce après la pluie
    boue: { night: 0, fog: [0xa3b4b0, 60, 860], sky: ['#4f7391', '#9db4bd', '#dcdccb'], hemi: [0xc3d6de, 0x3d3f26, .58], sun: [0xffdf9e, 1.85], dir: [66, 74, -72], bloom: [.22, .5, 1], expo: .98, smoke: [.45, .34, .22, .6] },
  };
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1), sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 400 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
  const beam = new THREE.SpotLight(0xfff0d0, 0, 95, .52, .7, 1.1); scene.add(hemi, sun, sun.target, beam, beam.target);

  /* ---------- ciel ---------- */
  const skyM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: C }, b: { value: C }, c: { value: C } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 a,b,c;void main(){float h=normalize(d).y;vec3 k=h<.22?mix(c,b,smoothstep(-.02,.22,h)):mix(b,a,smoothstep(.22,.8,h));gl_FragColor=vec4(k,1.);\n#include <encodings_fragment>\n}' });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), skyM); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  let pm = new THREE.PMREMGenerator(R), envs = {}; const probe = new THREE.LightProbe(), probes = {}; // probe : même lumière que l'image d'ambiance, en 9 couleurs (qualités 0 et 1)
  function env(th, blanc) {
    const cle = th + Saison.actuelle, froid = Saison.actuelle === 'hiver'; if (envs[cle]) return envs[cle]; const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyM); s.add(m); const add = (c, k, x, y, z, w, h) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(c, k, { side: THREE.DoubleSide })); q.position.set(x, y, z); q.lookAt(0, 0, 0); s.add(q); };
    const g = new THREE.Mesh(new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2), glow(froid ? { stade: '#b9c6d8', canyon: '#a58c90', boue: '#8f9aa6', touge: '#26344f', tokyo: '#1d2036' }[th] : th === 'canyon' ? '#8a4a2a' : th === 'boue' ? '#2c2f1c' : th === 'stade' ? '#59803a' : '#0b0d16')); g.position.y = -3; s.add(g);
    if (th === 'stade') add('#fff6df', 14, 18, 30, 12, 12, 12);
    if (th === 'tokyo') { const c = ['#ff2d95', '#19d3ff', '#ffb52e', '#8a4bff', '#ff4538', '#2dffb3']; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; add(c[i % 6], 5, Math.cos(a) * 24, 5 + (i * 7 % 11), Math.sin(a) * 24, 4, 9); } add('#dfe6ff', 6, 0, 26, 0, 22, 3); }
    if (th === 'canyon') { add('#ffd9a0', 16, -26, 14, 14, 10, 10); add('#ffb072', 3, 20, 8, -20, 30, 8); }
    if (th === 'boue') add('#ffe3ac', 11, 20, 24, -22, 9, 9);
    if (th === 'touge') { add('#dbe7ff', 16, -20, 26, -12, 7, 7); add('#ffd9a0', 4, 16, 12, 6, 5, 3); }
    probes[cle] = Appareil.harmoniques(s, skyM); if (blanc) return garde.blanc(() => pm.fromScene(s, .03)).dispose(); return envs[cle] = pm.fromScene(s, .03).texture;
  }

  /* ---------- voitures ---------- */
  // Peinture, accent, miroirs, pièces multicolores : voir garage.js (finitions, motifs, cadrans)
  const MAX = 84, mats = Garage.matieres({
    glass: std({ color: 0x05070a, roughness: .06, metalness: .7, envMapIntensity: 1.3 }), dark: std({ color: lin('#15171b'), roughness: .55 }), chrome: std({ color: 0xcfd4da, roughness: .22, metalness: 1 }), front: glow('#fff2cf', 5), rear: glow('#ffffff', 1), tyre: std({ color: lin('#141518'), roughness: .9 }), rim: std({ color: 0xd9dde2, roughness: .25, metalness: .9 }), disc: std({ color: 0x6d7075, roughness: .4, metalness: .8 }),
    // matières des modèles détaillés
    glassy: new THREE.MeshPhysicalMaterial({ color: 0x0a0e12, roughness: .04, metalness: .1, transparent: true, opacity: .34, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide }), lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, metalness: 0, transparent: true, opacity: .22, envMapIntensity: 2, depthWrite: false }), carbon: new THREE.MeshPhysicalMaterial({ color: lin('#101114'), roughness: .38, metalness: .3, clearcoat: .8, clearcoatRoughness: .1 }), mirror: std({ color: 0xffffff, roughness: .02, metalness: 1, envMapIntensity: 1.4 }) });
  /* Modèle : { body: [[géo, matière, { tint, head }]], wheel: [[géo, matière]], hub: [[géo, matière]], steer: { parts, at, tilt }, at: [[x, z, directrice]], r, l, eye, pipes }.
     matière = nom dans `mats` ou matériau. L'extérieur de la roue regarde +z ; les roues de droite sont retournées.
     Trois niveaux : near (détaillé), mid (allégé, environ 25 000 triangles), model (lointain). */
  // Qualités 0 et 1 : voitures en un ou deux appels de dessin (car-leger.js). Nul sans WebGL2
  const flotte = typeof Flotte === 'undefined' || World.sansFlotte ? null : Flotte({ R, scene, mats, max: MAX }), leste = () => flotte && level < 2;
  const models = {}; let model = null, near = null, mid = null, queue = [], cockpits = [], vivantes = []; // vivantes : voitures de la dernière image, pour les feuilles et les traces
  function old(d) { const b = [['paint', 1], ['shell', 1], ['accent'], ['glass'], ['dark'], ['chrome'], ['front'], ['rear']].filter(([k]) => d[k]).map(([k, t]) => [d[k], k === 'shell' ? Garage.peau(skin(d.tex)) : k, { tint: t }]); return { ...d, body: b, wheel: [[d.wheel.tyre, 'tyre'], [d.wheel.rim, 'rim'], [d.wheel.disc, 'disc']], eye: d.eye || [-.1, 1.05, 0] }; }
  const skin = t => new THREE.MeshPhysicalMaterial({ map: t.map, roughnessMap: t.orm, metalnessMap: t.orm, normalMap: t.normal || null, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.15, alphaTest: .5, side: THREE.DoubleSide });
  /* Réglages par voiture, 20 nombres : iAcc, iSty, iEtat, iFeu, iSale (voir garage.js). k = instances par voiture (4 pour les roues) */
  const lotInst = (max, k) => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 20), 20, k); b.setUsage(THREE.DynamicDrawUsage); return { b, k, n: 0, attrs: ['iAcc', 'iSty', 'iEtat', 'iFeu', 'iSale'].map((nom, i) => [nom, new THREE.InterleavedBufferAttribute(b, 4, i * 4)]) }; };
  /* Qualités 0 et 1 : moins d'appels de dessin par voiture. Les pièces simples (dessous, chromes, pneus, jantes, disques) deviennent des pièces multicolores 'prop',
     et tout ce qui partage une matière part ensemble. PIECE : [couleur, rugosité, métal, code de garage.js] */
  const PIECE = { dark: [lin('#15171b'), .55, 0, 0], chrome: [new THREE.Color(0xcfd4da), .22, 1, 0], tyre: [lin('#141518'), .9, 0, 6], rim: [new THREE.Color(0xd9dde2), .25, .9, 2], disc: [new THREE.Color(0x6d7075), .4, .8, 4] };
  function grouper(defs, tol) {
    const G = new Map(); for (let [g, mat, o = {}] of defs) {
      if (tol) g = Allege.simplifier(g, tol); const q = PIECE[mat], n = g.attributes.position.count;
      if (q) { const p = new THREE.BufferGeometry(), C = new Float32Array(n * 3), A = new Float32Array(n * 4); for (let i = 0; i < n; i++) { C.set([q[0].r, q[0].g, q[0].b], i * 3); A.set([0, q[3], q[1], q[2]], i * 4); } p.setAttribute('position', g.attributes.position); p.setAttribute('normal', g.attributes.normal); p.setIndex(g.index); for (const [k, a, t] of [['color', C, 3], ['aux', A, 4], ['lim', new Float32Array(n * 4), 4], ['wind', new Float32Array(n), 1]]) p.setAttribute(k, new THREE.BufferAttribute(a, t)); g = p; mat = 'prop'; o = o.head ? { head: o.head } : {}; }
      if (mat === 'prop' && !q) { const p = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'aux', 'lim', 'wind']) { const a = g.attributes[k], t = k === 'wind' ? 1 : /aux|lim/.test(k) ? 4 : 3; p.setAttribute(k, a && a.array instanceof Float32Array && !a.isInterleavedBufferAttribute ? a : new THREE.BufferAttribute(new Float32Array(n * t).map((_, i) => a ? a[['getX', 'getY', 'getZ', 'getW'][i % t]](i / t | 0) : 0), t)); } p.setIndex(g.index); g = p; o = o.head ? { head: o.head } : {}; }
      const at = Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize + g.attributes[k].array.constructor.name + (g.attributes[k].isInterleavedBufferAttribute ? Math.random() : '')).join(), cle = (typeof mat === 'string' ? mat : mat.uuid) + JSON.stringify(o) + at, l = G.get(cle); if (l) l.g.push(g); else G.set(cle, { g: [g], mat, o });
    }
    return [...G.values()].map(({ g: L, mat, o }) => {
      if (L.length < 2) return [L[0], mat, o]; const g = new THREE.BufferGeometry(), nv = L.reduce((s, q) => s + q.attributes.position.count, 0), I = []; let b = 0; for (const q of L) { const n = q.attributes.position.count; if (q.index) for (const i of q.index.array) I.push(i + b); else for (let i = 0; i < n; i++) I.push(i + b); b += n; }
      for (const k in L[0].attributes) { const a = L[0].attributes[k], A = new a.array.constructor(nv * a.itemSize); let e = 0; for (const q of L) { A.set(q.attributes[k].array, e); e += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(A, a.itemSize, a.normalized)); }
      g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); return [g, mat, o]; });
  }
  function build(d, max, simple, tol = 0) { // tol : simplification (m), qualités 0 et 1
    const g = new THREE.Group(), L = [], lots = { corps: lotInst(max, 1), roue: lotInst(max, 4), moyeu: lotInst(max, 4), volant: lotInst(max, 1) };
    const mk = (defs, kind, k, lot) => (simple && level < 2 ? grouper(defs || [], d.net ? 0 : tol) : defs || []).forEach(([geo, mat, o = {}]) => {
      const q = new THREE.BufferGeometry(); for (const n in geo.attributes) q.setAttribute(n, geo.attributes[n]); q.setIndex(geo.index); for (const [n, a] of lot.attrs) q.setAttribute(n, a);
      if (mat === 'mirror') Garage.orienterMiroirs(q, d.eye);
      const m = new THREE.InstancedMesh(q, Regard.tramer(typeof mat === 'string' ? mats[mat] : mat), max * k); m.frustumCulled = false; m.castShadow = !/^(front|rear|glassy|lens|mirror)$/.test(mat); m.receiveShadow = !simple && /^(prop|paint|accent|verni)$/.test(mat); if (/^(glassy|lens)$/.test(mat)) m.renderOrder = 3;
      for (let i = 0; i < max * k; i++) m.setColorAt(i, C.set(0xffffff)); g.add(m); L.push({ m, kind, k, lot, rear: mat === 'rear', front: mat === 'front', tint: o.tint || /^(prop|verni|paint|accent)$/.test(mat), head: o.head });
    });
    mk(d.body, 'body', 1, lots.corps); mk(d.wheel, 'wheel', 4, lots.roue); mk(d.hub, 'hub', 4, lots.moyeu); if (d.steer) mk(d.steer.parts, 'steer', 1, lots.volant);
    // ponts rigides (un par essieu) et liens tendus entre la caisse et les ponts : combinés, bras, arbres
    if (d.ponts) { lots.pont = lotInst(max, 2); mk(d.ponts, 'pont', 2, lots.pont); } (d.liens || []).forEach((q, i) => { const n = 'lien' + i; lots[n] = lotInst(max, q.pts.length); mk(q.parts, n, q.pts.length, lots[n]); });
    const ailes = Garage.ailerons(d, simple); for (const id in ailes) { lots[id] = lotInst(max, 1); mk([[ailes[id], 'verni', { tint: 1 }]], id, 1, lots[id]); }
    scene.add(g); return { d, g, L, lots, max };
  }
  const montrer = (m, v) => { for (const k of ['lo', 'mi', 'hd']) if (m[k]) m[k].g.visible = v; };
  let fiche = null; // description du modèle courant : roues, œil du pilote, échappements
  function detaille(oui) { if (leste()) return; const m = models[th]; if (m && oui && !m.hd && m.d) { m.hd = build(m.d, 6); if (model) for (const l of m.hd.L) blanchir(l.m); } near = m ? m.hd : null; }
  Decor.noyau('moyen', () => `(()=>{const tris=${Garage.tris};const fondre=${Garage.fondre};return ${Garage.moyen}})()`);
  // Modèle intermédiaire : simplifié dans l'atelier pendant que le décor se construit (souple), ou tout de suite
  function moyenne(m, souple) {
    const cible = [9000, 13000][level], poser = d => { if (m.mi || models[m.th] !== m) return; m.attend = null; m.mi = build(d, 14, true); m.mi.g.visible = m.th === th; if (m.th === th) mid = m.mi; };
    if (!souple) return poser(Garage.moyen(m.d, cible)); const { body, wheel, hub, steer, ponts, liens, roueMoyenne, cible: but } = m.d;
    m.attend = Decor.confier('moyen', [{ body, wheel, hub, steer, ponts, liens, roueMoyenne, cible: but }, cible]).then(d => ({ ...m.d, ...d }), () => Garage.moyen(m.d, cible)).then(poser);
  }
  // Générateur : la voiture se fabrique en plusieurs tranches. enModele : voiture en travaux, rien à dessiner
  let enModele = false, modeleLeger = null; const seul = f => f && (f.etapes ? f.etapes() : (function* () { return f(); })());
  function* useModel(th, souple) {
    enModele = true; do { modeleLeger = !!leste(); yield* choisirModele(th, souple); } while (modeleLeger !== !!leste()); enModele = false; // la qualité a changé de famille pendant les travaux : on refait la bonne, sinon plus rien ne se dessine
  }
  function* choisirModele(th, souple) {
    for (const k in models) montrer(models[k], false); if (flotte) flotte.groupe.visible = leste();
    if (leste()) { for (const k in models) { for (const n of ['lo', 'mi', 'hd']) if (models[k][n]) { scene.remove(models[k][n].g); models[k][n].L.forEach(l => l.m.geometry.dispose()); } delete models[k]; } model = mid = near = null; fiche = yield* flotte.modele(th, level); Garage.ambiance(th, TH, T.hw); etats.length = 0; return; }
    if (models[th] && models[th].leger && level > 1) { for (const n of ['lo', 'mi', 'hd']) if (models[th][n]) { scene.remove(models[th][n].g); models[th][n].L.forEach(l => l.m.geometry.dispose()); } delete models[th]; } // bâti en version légère
    if (!models[th]) { const f = (Cars.hd || {})[th], d = f && (yield* seul(f)); if (Decor.souffle()) yield; const loin = Cars.loin && Cars.loin[th] ? Cars.loin[th]() : old((Cars[th] || Cars.touge)()); if (Decor.souffle()) yield; models[th] = { th, d, leger: level < 2, lo: build(loin, MAX, true, [.12, .075, 0, 0][level]), hd: null, mi: null }; if (Decor.souffle()) yield; if (d) moyenne(models[th], souple); } else if (models[th].attend && !souple) moyenne(models[th]);
    detaille(level > 1); for (const k in models) if (k !== th && level < 2) for (const n of ['lo', 'mi', 'hd']) if (models[k][n]) models[k][n].L.forEach(l => l.m.geometry.dispose());
    model = models[th].lo; mid = models[th].mi; fiche = models[th].d || model.d; montrer(models[th], true); Garage.ambiance(th, TH, T.hw); etats.length = 0;
  }
  const radial = tex(128, 128, (g, w) => { const a = g.createRadialGradient(64, 64, 0, 64, 64, 64); a.addColorStop(0, '#fff'); a.addColorStop(.35, '#999'); a.addColorStop(1, '#000'); g.fillStyle = a; g.fillRect(0, 0, w, w); });
  const cone = tex(128, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(7px)'; for (const x of [44, 84]) { const a = g.createLinearGradient(0, h, 0, 0); a.addColorStop(0, '#fff'); a.addColorStop(.25, '#bbb'); a.addColorStop(1, '#000'); g.fillStyle = a; g.globalCompositeOperation = 'lighter'; g.beginPath(); g.moveTo(x - 5, h - 8); g.lineTo(x + 5, h - 8); g.lineTo(x + 34, 10); g.lineTo(x - 34, 10); g.fill(); } g.filter = 'none'; });
  const addM = (map, k = 1) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const inst = (geo, mat, n, col) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; if (col) for (let i = 0; i < n; i++) m.setColorAt(i, C.set(0xffffff)); scene.add(m); return m; };
  // Néon : lueur au sol autour d'un rectangle arrondi, et tubes sous les bas de caisse
  const under = inst(new THREE.PlaneGeometry(7.4, 5).rotateX(-Math.PI / 2).translate(0, .06, 0), new THREE.ShaderMaterial({ uniforms: { k: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec2 v;varying vec3 c;void main(){v=position.xz;c=instanceColor;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 v;varying vec3 c;uniform float k;void main(){vec2 q=abs(v)-vec2(1.55,.5);float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.25;float bord=min(smoothstep(3.7,2.6,abs(v.x)),smoothstep(2.5,1.7,abs(v.y)));float a=d<0.?exp(d*2.2)*.9:exp(-d*2.5)*.9+.35*exp(-d*9.);gl_FragColor=vec4(c*a*bord*k,1.);}' }), MAX, true);
  const tubes = inst(merge([1, -1].flatMap(s => [box(2.1, .022, .022, 0, .135, s), new THREE.BoxGeometry(.022, .022, 1.1).translate(s * 1.62, .135, 0)])), Regard.tramer(new THREE.MeshBasicMaterial()), MAX, true);
  const shade = inst(new THREE.PlaneGeometry(5, 2.6).rotateX(-Math.PI / 2).translate(0, .035, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;void main(){vec2 d=max(abs(v)-vec2(.55,.35),0.)/vec2(.45,.65);gl_FragColor=vec4(0.,0.,0.,.78*pow(max(0.,1.-length(d)),1.6));}' }), MAX), lamps = inst(new THREE.PlaneGeometry(9, 20).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(11.6, .07, 0), addM(cone, .38), MAX);
  // Qualités 0 et 1, le jour : l'ombre portée de la voiture est calculée (boîte arrondie étirée à l'opposé du soleil), sans carte d'ombre
  const shadeM = shade.material, shadeL = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { L: { value: new THREE.Vector3(0, 1, 0) }, D: { value: new THREE.Vector2(2, .8) }, R: { value: new THREE.Vector3(1.3, .8, .2) }, nuit: { value: 0 }, haut: { value: 0 } }, // haut : sur une route bombée, l'ombre passe un peu au-dessus
    vertexShader: 'uniform vec3 L;uniform float haut;varying vec2 v;varying vec2 o;void main(){vec3 p=position;p.y+=haut;p.xz*=1.9;v=p.xz;vec2 l=vec2(dot(normalize(instanceMatrix[0].xyz),L),dot(normalize(instanceMatrix[2].xyz),L));o=-l/max(.35,L.y)*1.05;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}',
    // ombre portée (sauf la nuit), creux sous la caisse, contact des quatre pneus
    fragmentShader: `uniform vec2 D;uniform vec3 R;uniform float nuit;varying vec2 v;varying vec2 o;void main(){float e=9.; // cinq coupes de la voiture, du bas de caisse (large) au toit (étroit) : la silhouette s'affine et s'adoucit en s'éloignant
      for(int i=0;i<5;i++){float t=float(i)*.25;vec2 d=abs(v-o*t)-D*mix(vec2(.97),vec2(.36,.52),t);e=min(e,(length(max(d,0.))+min(max(d.x,d.y),0.))/(1.+1.3*t));}
      float port=.68*(1.-smoothstep(-.08,.2,e))*(1.-nuit);
      vec2 c=abs(v)-D*vec2(.93,.86);float b=length(max(c,0.))+min(max(c.x,c.y),0.),creux=1.-(1.-.93*(1.-smoothstep(-.3,.2,b)))*(1.-.5*exp(-max(b,0.)*3.2)*smoothstep(1.3,.5,b));vec2 p=(abs(v)-R.xy)/vec2(.3,R.z);float pn=.9*exp(-dot(p,p)*1.3);
      gl_FragColor=vec4(0.,0.,.008,1.-(1.-port)*(1.-creux)*(1.-pn));}` }), PLANS = [shade, under, tubes, lamps];
  for (const m of [shadeM, shadeL, under.material]) Regard.tramer(m); // l'ombre et le néon s'effacent avec la voiture
  const zT = (x, y) => { const z = Tv.Z ? Sim.zAt(Tv, x, y) : 0; return z === null ? ground(x, y) : z; };
  /* c : { x, y, h, roll, steer, spin, brake } et, facultatifs : v (m/s), regime (0 à 1), rapport (-1 à 8), dive, frein (chaleur 0 à 1), aero (0 à 1), recul.
     style : '#hex', 'panda' ou { peinture, accent, finition, motif, jantes, neon, aileron, numero } ; off : voiture garée, phares éteints */
  function put(c, style, off) { let as = null; if (c.dive && model?.d && !model.d.suspension) c.dive = -c.dive; /* dive > 0 : le nez plonge ; ces modèles comptent dans l'autre sens */ if (queue.length < MAX) { const d = views.reduce((d, v) => Math.min(d, Math.hypot(v.cam.position.x - c.x, v.cam.position.z + c.y)), 1e9), f = fiche || model?.d; queue.push({ c, s: Garage.style(style, th), off, d, as: as = f ? assiette(queue.length, c, f, d > 700) : null }); } return as; }
  /* Mémoire par voiture (même rang dans la file d'une image à l'autre) : vitesse, freins chauds, aileron mobile... quand le jeu ne les donne pas */
  const etats = [], VITESSES = [0, 15, 25, 35, 45, 56, 68, 82, 98]; let tFlush = 0, dtF = .016;
  function etat(i, c) {
    let e = etats[i]; const co = Math.cos(c.h), si = Math.sin(c.h);
    if (!e || Math.hypot(c.x - e.x, c.y - e.y) > 12) e = etats[i] = { x: c.x, y: c.y, v: c.v || 0, a: 0, frein: 0, aero: 0, stop: 0, neuf: 1, s: 0 };
    const v = c.v !== undefined ? c.v : dtF > .004 ? e.v + (((c.x - e.x) * co + (c.y - e.y) * si) / dtF - e.v) * Math.min(1, dtF * 8) : e.v, k = Math.min(1, dtF * 6);
    e.a += (Math.max(-14, Math.min(14, dtF > .004 ? (v - e.v) / dtF : 0)) - e.a) * k; e.v = v; e.x = c.x; e.y = c.y; const f = c.brake && v > 4 ? Math.min(1, v / 45) : 0;
    e.frein += (f - e.frein) * Math.min(1, dtF * (f > e.frein ? 1.6 : .45)); e.aero += ((c.aero !== undefined ? c.aero : v > 63.9 && !c.brake ? 1 : 0) - e.aero) * Math.min(1, dtF * 9);
    let g = 1; while (g < 8 && v > VITESSES[g]) g++; e.rapport = c.rapport !== undefined ? c.rapport : v < -.5 ? -1 : v < .5 ? 0 : g; e.regime = c.regime !== undefined ? c.regime : Math.max(.1, Math.min(1, v / VITESSES[g])); return e;
  }
  // Petites bosses de la route sous un point, en mètres
  const bosse = (x, y) => Math.sin(x * 1.9 + y * 1.3) * .5 + Math.sin(x * 3.7 - y * 4.3) * .3 + Math.sin(x * 7.1 + y * 6.7) * .2;
  // Ce que montrent les rétroviseurs du premier cockpit : tracé de la route derrière (parabole) et voitures qui suivent
  function retros() {
    const o = cockpits[0], U = Garage.uni; if (!o || !T) return; let k = 0, best = 1e9; for (let i = 0; i < T.N; i++) { const d = (T.X[i] - o.x) ** 2 + (T.Y[i] - o.y) ** 2; if (d < best) { best = d; k = i; } }
    const co = Math.cos(o.h), si = Math.sin(o.h), loc = (x, y) => [(x - o.x) * co + (y - o.y) * si, (x - o.x) * si - (y - o.y) * co], P = [0, 24, 55].map(n => { const i = ((k - n) % T.N + T.N) % T.N, q = loc(T.X[i], T.Y[i]); return [-q[0], q[1]]; });
    if (P.some(q => Math.abs(q[0]) > 200) || P[2][0] < 20 || P[1][0] < 8) U.gRoute.value.set(P[0][1], 0, 0, k); else { const [a, b, c] = P, m1 = (b[1] - a[1]) / (b[0] - a[0]), m2 = (c[1] - b[1]) / (c[0] - b[0]), q = Math.max(-.02, Math.min(.02, (m2 - m1) / (c[0] - a[0]))), l = m1 - q * (a[0] + b[0]); U.gRoute.value.set(a[1] - l * a[0] - q * a[0] * a[0], l, q, k + (o.x - T.X[k]) * T.TX[k] + (o.y - T.Y[k]) * T.TY[k]); }
    U.gPiste.value.forEach((v, i) => { const n = (i - 3) * 12, j = T.open ? Math.max(0, Math.min(T.N - 1, k + n)) : ((k + n) % T.N + T.N) % T.N; v.set(...loc(T.X[j], T.Y[j])); }); U.gCarte.value.set(o.x, o.y, 0, 0);
    const D = queue.map(q => [loc(q.c.x, q.c.y), q]).filter(([p]) => p[0] < -2.5 && p[0] > -120).sort((a, b) => a[0][0] - b[0][0]).slice(-4), z = zT(o.x, o.y); // le plus proche en dernier, donc par-dessus
    U.gDer.value.forEach((v, i) => { const q = D[i]; if (!q) return v.set(0, 0, 0, 0); v.set(q[0][0], zT(q[1].c.x, q[1].c.y) - z, q[0][1], 1); U.gDerC.value[i].copy(q[1].s.peinture); });
  }
  /* Salissure (0 à 1), gardée pour chaque voiture du jeu : la boue et les zones détrempées salissent, les gués rincent.
     Plus légère ailleurs : poussière au canyon, neige en hiver. */
  const saletes = new WeakMap();
  function salir(e, c, garee) {
    if (c.sale !== undefined) return c.sale; const m = c.ref ? saletes.get(c.ref) || (saletes.set(c.ref, { s: 0 }), saletes.get(c.ref)) : e; m.s = m.s || 0; if (garee) return th === 'boue' ? .22 : 0;
    const v = Math.min(1, Math.abs(e.v) / 24), neige = Saison.actuelle === 'hiver', [pas, haut] = th === 'boue' ? [.0085, .78] : th === 'canyon' ? [.006, neige ? .5 : .55] : neige && th !== 'tokyo' ? [.005, .42] : [0, 0];
    if (c.sol === 'eau') m.s += (.12 - m.s) * Math.min(1, dtF * (.5 + v)); else if (c.sol === 'boue') m.s += (1 - m.s) * Math.min(1, dtF * v * .42); else if (m.s < haut && !c.air) m.s += pas * v * dtF; return m.s;
  }
  // Hauteur du sol sous un point : route, tremplins et bosses. e.idx : dernier rang connu sur le circuit
  function solSous(e, x, y) {
    let h = zT(x, y); if (!T.sauts || !T.sauts.length) return h; const d = i => (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; let k = e.idx, best;
    if (k === undefined || k >= T.N || d(k) > 400) { k = 0; best = 1e9; for (let i = 0; i < T.N; i++) { const q = d(i); if (q < best) { best = q; k = i; } } } else { best = d(k); for (let j = -8; j <= 8; j++) { const i = (e.idx + j + T.N) % T.N, q = d(i); if (q < best) { best = q; k = i; } } }
    e.idx = k; const a = x - T.X[k], b = y - T.Y[k]; return h + Sim.rampe(T, T.S[k] + a * T.TX[k] + b * T.TY[k], b * T.TX[k] - a * T.TY[k]);
  }
  /* Assiette de chaque voiture affichée (joueur, fantômes, amis, garées), la même pour toutes les qualités : rien ne passe sous le sol.
     Au sol : posée sur ses quatre roues, avec la pente et le dévers, soulevée s'il le faut pour que le ventre et le nez restent dehors.
     En vol : l'angle voulu par le jeu, tant que ni le nez ni la queue ne touchent. Affichage seulement : la physique n'en sait rien.
     Rend { x, y, z, tang, roulis, H (sol sous chaque roue), B (écart de chaque roue), h (hauteur au-dessus du sol), gz (sol sous la voiture), pente } */
  const assis = [], pointE = { s: 0, o: 0 };
  function sousPoint(e, x, y) { // hauteur de la route seule ; le rang et l'écart restent dans pointE
    if (T.sauts && T.sauts.length || T.etages) { let k = e.idx, best = 1e9; const d = i => (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (k === undefined || k >= T.N || d(k) > 900) { for (let i = 0; i < T.N; i++) { const q = d(i); if (q < best) { best = q; k = i; } } e.idx = k; } else { const k0 = k; for (let j = -9; j <= 9; j++) { const i = (k0 + j + T.N) % T.N, q = d(i); if (q < best) { best = q; k = i; } } } const a = x - T.X[k], b = y - T.Y[k]; pointE.s = T.S[k] + a * T.TX[k] + b * T.TY[k]; pointE.o = b * T.TX[k] - a * T.TY[k]; if (T.etages) T.ici = k; }
    return zT(x, y);
  }
  function assiette(n, c, d, loin) {
    const e = assis[n] || (assis[n] = { x: 1e9, th: 0, ph: 0, dec: 0, t: 0, H: [0, 0, 0, 0], B: [0, 0, 0, 0], as: {} }), t = performance.now(), dt = Math.min(.1, Math.max(0, (t - e.t) / 1000)), neuf = Math.hypot(c.x - e.x, c.y - e.y) > 12, as = e.as, H = e.H, B = e.B, haut = c.alt || 0, sauts = T.sauts && T.sauts.length ? T.sauts : null; e.x = c.x; e.y = c.y; e.t = t;
    as.x = c.x; as.y = c.y; as.H = as.B = null; as.roulis = 0; as.pente = 0; as.h = haut; as.tang = c.tang || 0; as.air = !!c.air; if (T.etages) T.ici = c.idx ?? 0;
    if (!T.Z && !sauts) { as.gz = 0; as.z = .03 + haut; return as; }
    if (c.idx !== undefined) e.idx = c.idx; const co = Math.cos(c.h), si = Math.sin(c.h), X = Math.abs(d.at[0][0]), W = Math.abs(d.at[0][1]), z0 = sousPoint(e, c.x, c.y), sc = pointE.s, oc = pointE.o, rc = sauts ? Sim.rampe(T, sc, oc) : 0, gc = z0 + rc;
    const pente = T.Z ? Math.atan2(zT(c.x + co * 1.3, c.y + si * 1.3) - zT(c.x - co * 1.3, c.y - si * 1.3), 2.6) : 0; as.gz = gc; as.pente = pente; as.h = Math.max(0, z0 + haut - gc);
    if (loin) { as.z = z0 + haut + .03; as.tang = pente + (c.tang || 0); return as; }
    const L = T.L || 1e9, ecart = (a, b) => { let u = a - b; if (!T.open) u -= Math.round(u / L) * L; return u; }, air = c.air === undefined ? as.h > .12 : !!c.air; as.air = air;
    // tremplin sous la voiture : une roue qui dépasse du bord se tient à hauteur du plan incliné, elle ne tombe pas dans le vide
    let j0 = null; if (sauts && !air) for (const j of sauts) { const u = ecart(sc, j.s); if (!j.bosse && u >= 0 && u < j.len && Math.abs(oc - j.off) <= j.w) { j0 = j; break; } }
    let mur = 0, cx = 0; const sol = (x, w) => { const z = sousPoint(e, c.x + co * x + si * w, c.y + si * x - co * w); if (!sauts) return z; const s = pointE.s, o = pointE.o; if (air) return z + Sim.rampe(T, s, o);
      if (j0) { const u = ecart(s, j0.s), q = Math.max(0, Math.min(j0.len - .01, u)), h = j0.h * (q / j0.len) ** 1.25; return z + Math.max(u > 0 && u < j0.len ? h : u <= 0 ? 0 : h + (u - q) * 1.25 * j0.h / j0.len, 0); }
      return z + (flanc ? 0 : Sim.rampe(T, s, o)); };
    // tremplin juste à côté : la voiture affichée s'en écarte à l'avance, sinon ses roues entrent dans le flanc
    let flanc = 0; if (sauts && !air && !j0 && rc === 0) for (const j of sauts) { if (j.bosse || j.plein) continue; const u = ecart(sc, j.s), F = j.len + (j.dos || 0), g = Math.abs(oc - j.off) - j.w; if (u < -16 || u > F + 16 || g < 0 || g > W + .55) continue; const k = u < 0 ? Math.min(1, (u + 16) / 11) : u > F ? Math.min(1, (F + 16 - u) / 11) : 1; mur = (W + .55 - g) * k * k * (3 - 2 * k); cx = Math.sign(oc - j.off); flanc = 1; }
    const N = d.at.length; for (let k = 0; k < N; k++) H[k] = sol(d.at[k][0], d.at[k][1]); const bout = d.l * .96, av = sol(bout, 0), ar = sol(-bout, 0);
    let but, z = z0 + haut + .03, ph = 0; const vite = neuf ? 1e9 : 7 * dt;
    if (air) but = pente + (c.tang || 0); else { but = Math.atan2(H[0] + H[1] - H[2] - H[3], 4 * X); ph = -Math.atan2(H[0] + H[2] - H[1] - H[3], 4 * W) * (d.at[0][1] > 0 ? 1 : -1); z = (H[0] + H[1] + H[2] + H[3]) / 4 + .03; }
    if (air) { let lo = -1.2, hi = 1.2; const borner = (x, g) => { const v = Math.max(-.95, Math.min(.95, (z - g) / Math.abs(x))); if (x > 0) lo = Math.max(lo, -Math.asin(v)); else hi = Math.min(hi, Math.asin(v)); }; for (let k = 0; k < N; k++) borner(d.at[k][0], H[k] + .02); borner(bout, av - .06); borner(-bout, ar - .06); but = lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, but)); }
    e.th += Math.max(-vite, Math.min(vite, but - e.th)); e.ph += Math.max(-vite, Math.min(vite, ph - e.ph)); const st = Math.sin(e.th), sp = Math.cos(e.th) * Math.sin(e.ph), jeu = d.suspension ? d.suspension.haut * .8 : .05;
    let leve = Math.max(0, gc + .0 - z, av - .06 - z - st * bout, ar - .06 - z + st * bout); for (let k = 0; k < N; k++) leve = Math.max(leve, H[k] + .03 - (z + st * d.at[k][0] - sp * d.at[k][1]) - jeu); z += leve;
    for (let k = 0; k < N; k++) B[k] = Math.max(air ? -(d.chute || .07) : -.09, Math.min(jeu, H[k] + .03 - (z + st * d.at[k][0] - sp * d.at[k][1])));
    if (mur && views.some(v => v.bord && Math.hypot(v.cam.position.x - c.x, v.cam.position.z + c.y) < 4)) mur = 0; e.dec += ((mur ? mur * cx : 0) - e.dec) * (neuf ? 1 : 1 - Math.exp(-14 * dt)); if (Math.abs(e.dec) > .004) { const k = e.idx; as.x -= T.TY[k] * e.dec; as.y += T.TX[k] * e.dec; }
    if (T.etages) T.ici = c.idx ?? 0; as.z = z; as.tang = e.th; as.roulis = e.ph; as.H = H; as.B = B; return as;
  }
  /* Grand débattement (modèles avec `suspension`) : chaque roue suit le sol ou pend en vol, la caisse flotte dessus (ressorts et amortisseurs).
     Renvoie { roues: [écart de chaque roue], y, roulis, tangage } par rapport à l'assiette du jeu */
  const LIMITE = (v, a, b) => v < a ? a : v > b ? b : v;
  function suspendre(e, c, d, base, as, vib) {
    const S = d.suspension, B = [], inv = base.elements, co = Math.cos(c.h), si = Math.sin(c.h), gros = c.sol === 'boue' ? 2.6 : c.sol === 'eau' ? 1.6 : 1; let my = 0, mr = 0, mt = 0;
    d.at.forEach(([x, w], k) => {
      let b = -S.bas; if (!as.air) { const X = c.x + co * x + si * w, Y = c.y + si * x - co * w, plan = inv[13] - .03 + inv[1] * x + inv[9] * w; b = LIMITE((as.H ? as.H[k] : solSous(e, X, Y)) - plan + bosse(X * .62, Y * .62) * .024 * vib * gros, -S.bas, S.haut); }
      const o = e.rb && e.rb[k] !== undefined ? e.rb[k] : b; B[k] = o + (b - o) * Math.min(1, dtF * (c.air ? 9 : 26) + (e.neuf ? 1 : 0)); my += B[k] / 4; mr += B[k] * Math.sign(w) / 4; mt += B[k] * Math.sign(x) / 4;
    }); e.rb = B;
    // cible : moyenne des roues, dévers et pente du sol, plus les appuis (virage, freinage, réception)
    const but = [c.air ? 0 : my - (c.ecrase || 0) * 1.05, (c.air ? 0 : -mr / Math.abs(d.at[0][1]) * .85) + (c.roll || 0) * 1.5, (c.air ? 0 : mt / Math.abs(d.at[0][0]) * .85) + (c.dive !== undefined ? c.dive * -1.6 : e.a * .0035)];
    if (!e.sus || e.neuf) e.sus = but.map(v => [v, 0]); else for (let n = 0; n < 3; n++) { const q = e.sus[n], k = [150, 120, 110][n], a = [11, 10, 10][n], h = dtF / 3; for (let i = 0; i < 3; i++) { q[1] += ((but[n] - q[0]) * k - q[1] * a) * h; q[0] += q[1] * h; } q[0] = LIMITE(q[0], n ? -.16 : -.17, n ? .16 : .12); }
    e.neuf = 0; const y = e.sus[0][0]; for (let k = 0; k < 4; k++) B[k] = LIMITE(B[k], y - S.bas - .03, y + S.haut + .02); return { roues: B, y, roulis: e.sus[1][0], tangage: e.sus[2][0] };
  }
  // Pièce de longueur 1 selon y, tendue de A à B
  const tendu = (A, B, R) => { const y = B.clone().sub(A), l = y.length() || 1, X = V3(1, 0, 0); y.divideScalar(l); if (Math.abs(y.x) > .9) X.set(0, 0, 1); const z = X.cross(y).normalize(), x = y.clone().cross(z); return R.makeBasis(x, y.multiplyScalar(l), z).setPosition(A); };
  /* Voitures des qualités 0 et 1 : la flotte pose ses matrices, puis les plans au sol (ombre, néon, phares) */
  const aide = { etat, salir, suspendre, assiette, bosse, zT: (x, y) => zT(x, y), etage: c => { if (T.etages) T.ici = c.idx ?? 0; }, relief: false, t: 0, sol(i, m, q) { shade.setMatrixAt(i, m); lamps.setMatrixAt(i, q.off || q.as.h > .6 ? NUL : m); if (!q.off) aide.lit++; }, lit: 0 }, NUL = new THREE.Matrix4().makeScale(0, 0, 0), ETIRE = new THREE.Vector3();
  function flushLeger(t) {
    const n = queue.length, d = fiche; aide.relief = !!T.Z; aide.t = t / 1000; aide.lit = 0; let nNeon = 0;
    for (const q of queue) { q.inside = false; for (const o of cockpits) if (Math.hypot(q.c.x - o.x, q.c.y - o.y) < .6) q.inside = true; } if (cockpits.length) retros(); flotte.dessiner(queue, aide);
    for (const q of queue) if (q.neon) { M2.copy(q.caisse).elements[13] -= T.Z ? .02 : .055; under.setMatrixAt(nNeon, M2); /* au ras du sol : plus haut, la lueur recouvrait le bas des pneus */ under.setColorAt(nNeon, q.neon); tubes.setMatrixAt(nNeon, M2.copy(q.caisse).scale(ETIRE.set(d.l * .5, 1, Math.abs(d.at[0][1]) * .92))); tubes.setColorAt(nNeon++, C.copy(q.neon).multiplyScalar(TH.night ? 3 : 1.6)); }
    under.material.uniforms.k.value = (TH.night ? .85 : .3) * Math.min(1, 5 / Math.max(1, nNeon)); lamps.material.color.setScalar(.38 * Math.min(1, 4 / Math.max(1, aide.lit)));
    shade.material = shadeL; const u = shadeL.uniforms; u.L.value.set(TH.dir[0], TH.dir[1], TH.dir[2]).normalize(); u.D.value.set(d.l - .15, Math.abs(d.at[0][1]) + .1); u.R.value.set(d.at[0][0], Math.abs(d.at[0][1]), d.r * .55); u.nuit.value = TH.night; u.haut.value = T.Z ? .06 : 0;
    shade.count = n; under.count = tubes.count = nNeon; lamps.count = TH.night ? n : 0; for (const m of PLANS) { m.visible = m.count > 0; if (!m.visible) continue; m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) { m.instanceColor.updateRange.count = m.count * 3; m.instanceColor.needsUpdate = true; } } queue = [];
  }
  function flush() {
    if (enModele) { queue = []; return; }
    if (leste()) { vivantes.length = queue.length; for (let i = 0; i < queue.length; i++) { const q = queue[i], g = !!q.off; let v = vivantes[i]; if (!v || v.garee !== g) v = vivantes[i] = {}; Object.assign(v, q.c); v.garee = g; v.d = q.d; } } // mêmes objets d'une image à l'autre : rien à ramasser en mémoire
    else vivantes = queue.map(q => ({ ...q.c, garee: !!q.off, d: q.d }));
    const t = performance.now(); dtF = Math.max(0, Math.min(.1, (t - tFlush) / 1000)); tFlush = t; Garage.uni.gGen.value.w = t / 1000 % 1000; if (leste()) { flushLeger(t); return; } retros();
    // répartition entre les trois niveaux, les plus proches d'abord
    const ordre = queue.slice().sort((a, b) => a.d - b.d), hd = new Set(), mi = new Set(), leger = level < 2; if (cockpits.length && !near) detaille(true); const capH = near ? leger ? cockpits.length : Math.max([0, 1, 3, 5][level], cockpits.length) : 0, capM = mid ? [1, 2, 8, 14][level] : 0;
    for (const q of ordre) { q.inside = cockpits.some(o => Math.hypot(q.c.x - o.x, q.c.y - o.y) < .6); if (near && hd.size < capH && (q.d < 20 || q.inside)) hd.add(q); else if (mi.size < capM && q.d < (leger ? 16 : 65)) mi.add(q); }
    const turn = new THREE.Matrix4().makeRotationY(Math.PI), nil = new THREE.Matrix4().makeScale(0, 0, 0), S = new THREE.Vector3(), niveaux = [model, mid, near].filter(Boolean); let nLit = 0, nNeon = 0;
    for (const B of niveaux) for (const k in B.lots) B.lots[k].n = 0;
    queue.forEach((q, i) => {
      if (T.etages) T.ici = q.c.idx ?? 0; const { c, s, off, inside } = q, B = hd.has(q) ? near : mi.has(q) ? mid : model, d = B.d, co = Math.cos(c.h), si = Math.sin(c.h), as = q.as || (q.as = assiette(i, c, d)), e = etat(i, c), vib = as.air ? 0 : Math.min(1, Math.abs(e.v) / 25), roulis = c.roll || 0, haut = as.h, tang = as.tang, sol = as.air || haut > .05 ? M.compose(V.set(as.x, as.gz + .03, -as.y), Q.setFromEuler(E.set(0, c.h, as.pente, 'YZX')), ONE).clone() : null;
      const base = M.compose(V.set(as.x, as.z, -as.y), Q.setFromEuler(E.set(as.roulis, c.h, tang, 'YZX')), ONE).clone(), W = [], sus = d.suspension ? suspendre(e, c, d, base, as, vib) : null; let pompe = -(c.ecrase || 0) * 2; // ecrase : suspension tassée à la réception (m)
      d.at.forEach(([x, w, st], k) => { // chaque roue suit sa bosse et prend du carrossage en appui
        const v = sus ? 0 : bosse(c.x + co * x + si * w, c.y + si * x - co * w) * .009 * vib, b = sus ? sus.roues[k] : v + (as.B ? as.B[k] : 0); pompe += v / 4;
        const a = new THREE.Matrix4().compose(V.set(x, d.r + b, w), Q.setFromEuler(E.set(sus ? Math.atan2(sus.roues[k ^ 1] - b, Math.abs(w) * 2) * Math.sign(w) : roulis * .4 - Math.sign(w) * .012, st ? c.steer || 0 : 0, 0)), ONE).premultiply(base); if (w < 0) a.multiply(turn); W.push([a, a.clone().multiply(M.makeRotationZ(-((st ? c.spinAv ?? c.spin : c.spin) || 0) * (w < 0 ? -1 : 1)))]); });
      if (sus) q.d2 = [sus.y, sus.roulis, sus.tangage]; const doux = inside ? .45 : 1, tilt = sus ? base.clone().multiply(M2.compose(V.set(0, sus.y * doux, 0), Q.setFromEuler(E.set(sus.roulis * doux, 0, sus.tangage * doux)), ONE)) : base.clone().multiply(M2.compose(V.set(0, Math.max(-.045, pompe * .5) - .008 * Math.min(1.4, Math.abs(e.v) / 50), 0), Q.setFromEuler(E.set(roulis, 0, c.dive !== undefined ? c.dive : e.a * .0016)), ONE));
      const neon = s.neon === 'arc' ? Garage.arc(t / 1000 + i * .7) : s.neon, recul = c.recul || e.rapport < 0 ? 1 : 0, stop = c.brake ? 1 : 0;
      const sale = salir(e, c, off), penche = [as.roulis + roulis + (sus ? sus.roulis : 0), tang + (sus ? sus.tangage : 0)]; q.sale = sale;
      const ecrire = (lot, acc, sombre, roue) => { const j = lot.n++, a = lot.b.array, o = j * 20; a[o + 16] = sale + (roue ? 2 : 0); a[o + 17] = penche[0]; a[o + 18] = penche[1]; a[o + 19] = c.h; if (acc) { a[o] = acc[0]; a[o + 1] = acc[1]; a[o + 2] = acc[2]; a[o + 3] = acc[3]; } else { a[o] = s.accent.r; a[o + 1] = s.accent.g; a[o + 2] = s.accent.b; a[o + 3] = 0; } a[o + 4] = s.finition; a[o + 5] = s.motif; a[o + 6] = s.gabarit; a[o + 7] = s.numero; a[o + 8] = Math.abs(e.v) * 3.6; a[o + 9] = e.regime; a[o + 10] = e.rapport; a[o + 11] = c.frein !== undefined ? c.frein : e.frein; a[o + 12] = stop; a[o + 13] = recul; a[o + 14] = e.aero; a[o + 15] = sombre ? -1 : Garage.paquet(neon); return j; };
      const j = ecrire(B.lots.corps); ecrire(B.lots.roue, s.jante, false, true); ecrire(B.lots.moyeu, null, true, true); ecrire(B.lots.volant, null, true); const ja = B.lots[s.aileron] ? ecrire(B.lots[s.aileron]) : -1, b = stop ? 7 : 1.6;
      // ponts : posés entre leurs deux roues ; liens : de la caisse au pont
      const pieces = {}; if (d.ponts && B.lots.pont) {
        ecrire(B.lots.pont, null, true, true); const b = k => sus ? sus.roues[k] : 0, P = pieces.pont = [0, 1].map(n => { const k = n * 2, [x, w] = d.at[k]; return new THREE.Matrix4().compose(V.set(x, d.r + (b(k) + b(k + 1)) / 2, 0), Q.setFromEuler(E.set(-Math.atan2(b(k) - b(k + 1), Math.abs(w) * 2), 0, 0)), ONE).premultiply(base); });
        (d.liens || []).forEach((g, n) => { ecrire(B.lots['lien' + n], null, true, true); pieces['lien' + n] = g.pts.map(([k, A, D]) => tendu(V3(...A).applyMatrix4(tilt), V3(...D).applyMatrix4(P[k]), new THREE.Matrix4())); }); P[0].multiply(turn); // le nez du pont avant regarde l'arrière
      }
      for (const l of B.L) {
        if (pieces[l.kind]) { const n = B.lots.corps.n - 1; pieces[l.kind].forEach((m, k) => { l.m.setMatrixAt(n * l.k + k, m); if (l.tint) l.m.setColorAt(n * l.k + k, s.peinture); }); }
        else if (l.k === 1) {
          const n = l.lot === B.lots.corps || l.kind === 'steer' ? j : l.kind === s.aileron ? ja : -1; if (n < 0) continue; let m = tilt;
          if (l.kind === 'steer') { const v = d.steer; m = tilt.clone().multiply(M2.compose(V.set(...v.at), Q.setFromEuler(E.set(0, 0, v.tilt || 0)), ONE)).multiply(M.makeRotationX(-(c.steer || 0) * 2.6)); }
          l.m.setMatrixAt(n, l.head && inside ? nil : m); if (l.rear) l.m.setColorAt(n, C.setRGB(b, b * .035, b * .03)); else if (l.front) l.m.setColorAt(n, C.setScalar(off ? .12 : 1)); else if (l.tint) l.m.setColorAt(n, s.peinture);
        } else for (let k = 0; k < 4; k++) { l.m.setMatrixAt(j * 4 + k, W[k][l.kind === 'wheel' ? 1 : 0]); if (l.tint) l.m.setColorAt(j * 4 + k, s.peinture); }
      }
      if (neon) { under.setMatrixAt(nNeon, base); under.setColorAt(nNeon, neon); tubes.setMatrixAt(nNeon, M2.copy(tilt).scale(S.set(d.l * .5, 1, Math.abs(d.at[0][1]) * .92))); tubes.setColorAt(nNeon++, C.copy(neon).multiplyScalar(TH.night ? 3 : 1.6)); }
      shade.setMatrixAt(i, sol ? sol.scale(S.setScalar(1 + haut * .12)) : base); if (!off) nLit++; lamps.setMatrixAt(i, off || haut > .6 ? nil : base);
    });
    for (const B of niveaux) { for (const k in B.lots) if (B.lots[k].n) B.lots[k].b.needsUpdate = true; for (const l of B.L) { l.m.count = l.lot.n * l.k; l.m.visible = l.m.count > 0; if (!l.m.visible) continue; if (l.ombre === undefined) l.ombre = l.m.castShadow; l.m.castShadow = l.ombre && !leger; l.m.instanceMatrix.needsUpdate = true; l.m.instanceColor.needsUpdate = true; } }
    const n = queue.length; under.material.uniforms.k.value = (TH.night ? .85 : .3) * Math.min(1, 5 / Math.max(1, nNeon)); lamps.material.color.setScalar(.38 * Math.min(1, 4 / Math.max(1, nLit))); // un peloton serré ne doit pas éblouir
    shade.material = leger && !TH.night ? shadeL : shadeM; if (leger) { shadeL.uniforms.L.value.set(TH.dir[0], TH.dir[1], TH.dir[2]).normalize(); const g = model.d; if (g) shadeL.uniforms.D.value.set(g.l - .15, Math.abs(g.at[0][1]) + .1); } shade.count = n; under.count = tubes.count = nNeon; lamps.count = TH.night ? n : 0; for (const m of [shade, under, tubes, lamps]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } queue = [];
  }
  const FX = Effets({ scene, small, zT: (x, y) => zT(x, y), model: () => fiche, theme: () => th, level: () => level });

  /* ---------- textures ---------- */
  const noise = (g, w, h, n, a, b, sx = 2, sy = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = Math.random() < .5 ? a : b; g.fillRect(Math.random() * w, Math.random() * h, sx, sy); } };
  const TX = {
    grass: tex(512, 512, (g, w, h) => { g.fillStyle = '#5f9c33'; g.fillRect(0, 0, w, h); g.fillStyle = '#568f2d'; g.fillRect(0, 0, w / 2, h); noise(g, w, h, 9000, '#ffffff10', '#00000014', 2, 5); }, true), road: tex(512, 512, (g, w, h) => { g.fillStyle = '#5d6168'; g.fillRect(0, 0, w, h); noise(g, w, h, 26000, '#ffffff12', '#0000001c'); g.fillStyle = '#0000000f'; g.fillRect(w * .2, 0, w * .12, h); g.fillRect(w * .68, 0, w * .12, h); }, true),
    wild: tex(256, 256, (g, w, h) => { g.fillStyle = '#34482f'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, '#ffffff12', '#00000024', 3, 3); }, true), side: tex(256, 256, (g, w, h) => { g.fillStyle = '#6a6a78'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4c4c5a'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.strokeRect(i * 32, -5, 32, h + 10); g.strokeRect(-5, i * 32, w + 10, 32); } noise(g, w, h, 2500, '#ffffff10', '#00000018'); }, true),
    win: tex(512, 1024, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const c = ['#ffe2a8', '#fff3d6', '#cfe4ff', '#ffd08a', '#a9d4ff', '#ffc4e4']; for (let y = 0; y < 16; y++) { const on = Math.random(); for (let x = 0; x < 8; x++) if (Math.random() < .18 + on * .5) { g.globalAlpha = .25 + Math.random() * .75; { const q = c[Math.floor(Math.random() * 6)], X = x * 64 + 7, Y = y * 64 + 11; g.fillStyle = q; g.fillRect(X, Y, 50, 40); g.globalAlpha *= .75; g.fillStyle = '#000'; const k = Math.random(); if (k < .3) g.fillRect(X, Y, 14 + Math.random() * 18, 40); else if (k < .5) for (let i = 0; i < 8; i++) g.fillRect(X, Y + i * 5, 50, 2); else if (k < .7) { g.fillRect(X + 10 + Math.random() * 20, Y + 16, 9, 24); g.beginPath(); g.arc(X + 24, Y + 14, 5, 0, 7); g.fill(); } g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(X + 24, Y, 2, 40); } } } g.globalAlpha = 1; }, true),
    curtain: tex(512, 1024, (g, w, h) => { g.fillStyle = '#39455c'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = 50 + Math.random() * 34; g.fillStyle = `rgb(${v * .8},${v},${v * 1.35})`; g.fillRect(x * 32 + 1, y * 64 + 3, 30, 47); g.fillStyle = '#20283a'; g.fillRect(x * 32 + 1, y * 64 + 52, 30, 10); } }, true),
    curtainE: tex(512, 1024, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) { const on = Math.random(), c = ['#dcebff', '#fff0cc', '#bfe0ff'][Math.floor(Math.random() * 3)]; for (let x = 0; x < 16; x++) if (Math.random() < on * .8) { g.globalAlpha = .3 + Math.random() * .6; g.fillStyle = c; g.fillRect(x * 32 + 1, y * 64 + 3, 30, 47); g.fillStyle = '#fff'; g.fillRect(x * 32 + 4, y * 64 + 6, 24, 3); g.fillStyle = '#000'; g.fillRect(x * 32 + 1, y * 64 + 34 + Math.random() * 8, 30, 14); } } g.globalAlpha = 1; }, true),
    leaf: tex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 230; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 104, s = 9 + Math.random() * 11; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(Math.random() * 6.283); const l = 150 + Math.random() * 105; g.fillStyle = `rgb(${l},${l},${l * .86})`; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * .72, s, 0); g.quadraticCurveTo(0, s * .72, -s, 0); g.fill(); g.restore(); } }),
    fir: tex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const y = 250 - i * 9.4, s = (1 - i / 28) * 112 + 8; for (const d of [-1, 1]) { g.strokeStyle = '#7d7d70'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + d * s * .6, y - 5, 128 + d * s, y - 24); g.stroke(); for (let k = 2; k < s / 4.6; k++) { const x = k * 4.6, yy = y - 24 * (x / s) ** 2, c = 135 + Math.random() * 110; g.strokeStyle = `rgb(${c},${c},${c})`; g.lineWidth = 3.4; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(128 + d * x, yy); g.lineTo(128 + d * (x + 5), yy + e * (8 + Math.random() * 6)); g.stroke(); } } } } }),
    blade: tex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const x = 8 + Math.random() * 112, t = 20 + Math.random() * 70, b = (Math.random() - .5) * 44, l = 150 + Math.random() * 100, a = g.createLinearGradient(0, 128, 0, t); a.addColorStop(0, `rgb(${l * .5},${l * .5},${l * .42})`); a.addColorStop(1, `rgb(${l},${l},${l * .8})`); g.fillStyle = a; g.beginPath(); g.moveTo(x - 4, 128); g.quadraticCurveTo(x + b * .2, (t + 128) / 2, x + b, t); g.quadraticCurveTo(x + b * .2 + 5, (t + 128) / 2, x + 4, 128); g.fill(); } }),
    nRoad: relief(512, 2.6, (g, w, h) => { for (let i = 0; i < 9000; i++) { const v = 90 + Math.random() * 90, s = 1.5 + Math.random() * 3; g.fillStyle = `rgba(${v},${v},${v},.8)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, s, 0, 7); g.fill(); } g.strokeStyle = '#3a3a3a'; g.lineWidth = 1.6; for (let i = 0; i < 5; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 16; k++) g.lineTo(x += (Math.random() - .5) * 34, y += Math.random() * 16); g.stroke(); } }),
    nSide: relief(512, 2.2, (g, w, h) => { noise(g, w, h, 7000, '#ffffff22', '#00000022'); g.strokeStyle = '#303030'; g.lineWidth = 5; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } }),
    nWild: relief(256, 3, (g, w, h) => { for (let i = 0; i < 2600; i++) { const v = 60 + Math.random() * 140; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 3 + Math.random() * 7); } }),
    nConc: relief(256, 1.6, (g, w, h) => { noise(g, w, h, 6000, '#ffffff1c', '#0000001c', 3, 3); g.strokeStyle = '#202020'; g.lineWidth = 4; g.strokeRect(0, 0, w, h); g.fillStyle = '#404040'; for (const x of [50, 206]) for (const y of [60, 196]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } }),
    conc: tex(256, 256, (g, w, h) => { g.fillStyle = '#8d9093'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, '#ffffff14', '#00000018', 3, 3); for (let i = 0; i < 22; i++) { const x = Math.random() * w, a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#00000040'); a.addColorStop(1, '#00000000'); g.fillStyle = a; g.fillRect(x, 0, 2 + Math.random() * 10, h * (.4 + Math.random() * .6)); } g.fillStyle = '#4d6a3030'; g.fillRect(0, h * .8, w, h * .2); }, true),
    wall: tex(512, 1024, (g, w, h) => { g.fillStyle = '#b9b6c4'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, '#ffffff12', '#00000014', 2, 6); for (let y = 0; y < 16; y++) { g.fillStyle = '#8f8c9c'; g.fillRect(0, y * 64 + 56, w, 8); g.fillStyle = '#d6d3df'; g.fillRect(0, y * 64 + 54, w, 2); for (let x = 0; x < 8; x++) { g.fillStyle = '#23242e'; g.fillRect(x * 64 + 6, y * 64 + 10, 52, 42); g.fillStyle = '#565867'; g.fillRect(x * 64 + 31, y * 64 + 10, 2, 42); g.fillStyle = '#dedbe6'; g.fillRect(x * 64 + 4, y * 64 + 52, 56, 3); } } }, true),
    nWall: relief(1024, 2.4, (g, w, h) => { for (let y = 0; y < 16; y++) { g.fillStyle = '#b8b8b8'; g.fillRect(0, y * 64 + 55, w, 8); for (let x = 0; x < 16; x++) { g.fillStyle = '#404040'; g.fillRect(x * 64 + 6, y * 64 + 10, 52, 42); g.fillStyle = '#909090'; g.fillRect(x * 64 + 30, y * 64 + 10, 4, 42); } } }),
    chev: tex(128, 128, (g, w, h) => { g.fillStyle = '#d81818'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(20, 8); g.lineTo(66, 8); g.lineTo(112, 64); g.lineTo(66, 120); g.lineTo(20, 120); g.lineTo(66, 64); g.fill(); }),
  };
  const banT = {
    stade: tex(1024, 128, (g, a, b) => { g.fillStyle = '#e03a1c'; g.fillRect(0, 0, a, b); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 16, j * 16, 16, 16); g.fillRect(a - 128 + i * 16, j * 16, 16, 16); } g.fillStyle = '#fff'; g.font = '800 92px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GHOSTLINE', a / 2, b / 2 + 6); }),
    tokyo: tex(1024, 192, (g, a, b) => { g.fillStyle = '#0a6b4f'; g.fillRect(0, 0, a, b); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(12, 12, a - 24, b - 24); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `74px ${JP}`; g.fillText('夜都高  月谷  星宿', a / 2, 72); g.font = '800 52px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('GHOSTLINE', a / 2, 146); }),
    touge: tex(512, 160, (g, a, b) => { g.fillStyle = '#1a1412'; g.fillRect(0, 0, a, b); g.strokeStyle = '#d9b45a'; g.lineWidth = 8; g.strokeRect(8, 8, a - 16, b - 16); g.fillStyle = '#ffe3a0'; g.font = `96px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('峠  最速', a / 2, b / 2 + 4); }),
  };
  if (document.fonts) document.fonts.load('60px "Dela Gothic One"', '夜都高月谷星宿峠最速').then(() => { banT.tokyo.redraw(); banT.touge.redraw(); banT.stade.redraw(); }).catch(() => {});

  /* ---------- circuit ---------- */
  // Disques rangés par cases de `pas` mètres : trouver ce qui touche un point sans tout relire
  function grille(pas) {
    let cases = new Map(), tout = [], grands = []; const c = v => Math.floor(v / pas), cle = (i, j) => i * 65536 + j;
    return {
      vider() { cases = new Map(); tout = []; grands = []; },
      poser(x, y, r, o) { tout.push(o); if (!(r >= 0 && r < pas * 8)) { grands.push(o); return; } for (let i = c(x - r), a = c(x + r); i <= a; i++) for (let j = c(y - r), b = c(y + r); j <= b; j++) { const k = cle(i, j), L = cases.get(k); if (L) L.push(o); else cases.set(k, [o]); } },
      chercher(x, y, r, f) { // vrai si f(objet) l'est pour un des disques à moins de r du point
        if (!(r >= 0 && r < pas * 8)) return tout.some(f); if (grands.some(f)) return true;
        for (let i = c(x - r), a = c(x + r); i <= a; i++) for (let j = c(y - r), b = c(y + r); j <= b; j++) { const L = cases.get(cle(i, j)); if (L) for (let k = 0; k < L.length; k++) if (f(L[k])) return true; } return false; },
    };
  }
  let grp = null, line = null, T = null, Tv = null /* le circuit que le décor regarde : vu du sol pour ce qui reste en bas */, th = 'stade', TH = THEMES.stade, ground = () => 0, roadM = null;
  const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = !o.noRecv; m.castShadow = !!o.cast; grp.add(m); return m; };
  function band(a, b, color, mat, o = {}) {
    const p = [], c = [], u = [], N = T.N, z = i => T.Z ? T.Z[i] : 0;
    for (let i = 0; i < N; i++) { const col = color(i); if (!col) continue; const j = (i + 1) % N, q = (k, f) => { const [o, y] = f(k); return [T.X[k] - T.TY[k] * o, y + z(k), -(T.Y[k] + T.TX[k] * o)]; }, A = q(i, a), B = q(i, b), D = q(j, a), F = q(j, b); p.push(...A, ...B, ...D, ...B, ...F, ...D); for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b); const s = i / 14, e = (i + 1) / 14; u.push(0, s, 1, s, 0, e, 1, s, 1, e, 0, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals();
    if (o.flat) { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) if (n[i + 1] < 0) { n[i] *= -1; n[i + 1] *= -1; n[i + 2] *= -1; } }
    return add(g, mat, o);
  }
  const at = (s, off = 0) => { const i = ((Math.round(s) % T.N) + T.N) % T.N; return { i, x: T.X[i] - T.TY[i] * off, y: T.Y[i] + T.TX[i] * off, h: Math.atan2(T.TY[i], T.TX[i]), z: Tv.Z ? Tv.Z[i] : 0 }; };
  const semis = grille(20); let semisT = null; // un point de l'axe sur trois, rangé par cases de 20 m
  const clear = (x, y, d) => {
    if (semisT !== T) { semisT = T; semis.vider(); for (let i = 0; i < T.N; i += 3) semis.poser(T.X[i], T.Y[i], 0, i); }
    const q = d * d; return !semis.chercher(x, y, Math.abs(d), i => { const a = T.X[i] - x, b = T.Y[i] - y; return a * a + b * b < q; }); };
  const quads = (list, mat, o) => { // list : [centre, demi-largeur (vec), demi-hauteur (vec), u0, v0, u1, v1, couleur]
    const p = [], u = [], c = []; for (const [m, w, h, u0, v0, u1, v1, k = [1, 1, 1]] of list) { const P = (a, b) => [m[0] + w[0] * a + h[0] * b, m[1] + w[1] * a + h[1] * b, m[2] + w[2] * a + h[2] * b], A = P(-1, -1), B = P(1, -1), D = P(1, 1), F = P(-1, 1); p.push(...A, ...B, ...D, ...A, ...D, ...F); u.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1); for (let i = 0; i < 6; i++) c.push(...k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return add(g, mat, o); };
  /* Témoins : jamais visibles, ils font compiler au chargement les matières posées plus tard, au départ d'une course (feux de depart.js). */
  let temoin; { const g = new THREE.Group(), t = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) t.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(9), 3)); g.visible = false; const deux = m => { const q = new THREE.InstancedMesh(t, m, 1); q.setColorAt(0, C.set(0xffffff)); return q; };
    const corps = new THREE.Mesh(t, Decor.matter()); corps.receiveShadow = true; g.add(corps, new THREE.Mesh(t, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true })) /* trajectoire */, deux(new THREE.MeshBasicMaterial({ toneMapped: false, fog: false })), deux(new THREE.MeshBasicMaterial({ map: Object.assign(radial.clone(), { encoding: THREE.LinearEncoding, needsUpdate: true }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }))); scene.add(g);
    temoin = deux(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); temoin.castShadow = true; temoin.frustumCulled = false; temoin.userData = { reste: 0, reflet: false }; } // celui-ci est dessiné trois images après un chargement : matière d'ombre des objets en série
  // Un point du sol est-il dans le champ d'une caméra ? (marge large : les décors ne se remettent à jour que quelques fois par seconde)
  const vu = (x, y, r) => { for (let i = 0; i < views.length; i++) if (vuPar(views[i].cam, x, y, r)) return true; return false; }, vuPar = (c, x, y, r) => { const q = c.quaternion, dx = -2 * (q.x * q.z + q.w * q.y), dz = 2 * (q.x * q.x + q.y * q.y) - 1, l = Math.sqrt(dx * dx + dz * dz); if (l < .75 || (c.view && c.view.enabled)) return true; const a = Math.min(1.57, Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect) + .3), u = x - c.position.x, w = -y - c.position.z, av = (u * dx + w * dz) / l, lat = Math.abs(u * dz - w * dx) / l; return av * Math.sin(a) - lat * Math.cos(a) > -r; };
  // Positions et caps des caméras, rendus par les mêmes objets tant que rien ne change : lus plusieurs fois par image par tout le décor
  const oeils = [], yeux = () => { oeils.length = views.length; for (let i = 0; i < views.length; i++) oeils[i] = views[i].cam.position; return oeils; }, caps = []; let capT = '';
  const cap = () => { let neuf = caps.length !== views.length; caps.length = views.length; for (let i = 0; i < views.length; i++) { const q = views[i].cam.quaternion, a = Math.round(Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)) * 7) * 2 + (Math.abs(q.x) > .35 ? 1 : 0); if (caps[i] !== a) { caps[i] = a; neuf = true; } } return neuf ? capT = caps.join() : capT; };
  let extras = [], tri = null, jeton = 0, allege = null, construit = 3, ombreA = null; // construit : qualité pour laquelle le décor a été bâti
  const detail = m => { m.userData.full = m.count; extras.push(m); return m; }, applyDetail = () => { for (const m of extras) { if (m.isInstancedMesh) { const n = Math.floor(m.userData.full * [.3, .6, 1, 1][level]); if (!tri || !tri.limite(m, n)) m.count = n; } else m.visible = level > 0; } };
  const BLANC = new THREE.Color(1, 1, 1);
  // three r128 confond, pour une même matière, les instances avec et sans couleur : on en donne une à toutes
  const blanchir = m => { if (m.isInstancedMesh && !m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3); };
  const many = (geo, mat, list, o = {}) => { if (ctx && ctx.garde) list = list.filter(ctx.garde); const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((q, i) => { m.setMatrixAt(i, M.compose(V.set(q.x, q.z || 0, -q.y), Q.setFromEuler(E.set(0, q.h || 0, 0)), new THREE.Vector3(q.s || 1, q.sy || q.s || 1, q.s || 1))); m.setColorAt(i, q.c || BLANC); }); if (!list.length) m.setColorAt(0, BLANC); m.count = list.length; m.frustumCulled = false; m.castShadow = !!o.cast; m.receiveShadow = !!o.recv; grp.add(m); return m; };
  const curve = i => { let k = 0; for (let j = -8; j <= 8; j += 4) { const v = T.K[(i + j + T.N) % T.N]; if (Math.abs(v) > Math.abs(k)) k = v; } return k; };

  // Rend tout ce que tenait l'ancien décor. Les liens entre objets sont coupés : un seul maillage encore cité quelque part (matière, géométrie gardée) retenait sinon le décor entier.
  function demolir(vieux) {
    if (ctx) { for (const k in ctx) if (!ctx.cles.has(k) || k === 'grp' || k === 'T') ctx[k] = null; ctx.S = { people: [], trees: [], B: [] }; } // matières et textures gardées d'un circuit à l'autre citent encore ce contexte
    scene.remove(vieux); const L = []; vieux.traverse(o => L.push(o));
    for (const o of L) { if (o.geometry) { o.geometry.dispose(); o.geometry.liaisons = null; } if (o.isInstancedMesh) o.dispose(); }
    for (const o of L) { o.parent = null; o.children = []; if (o.isMesh) o.userData = {}; }
  }

  /* Contexte donné à chaque morceau du décor (dossier decor/) */
  let ctx = null, ticks = [], sonde = null;
  function* batir(t, souple) { // chaque `yield` est un moment où l'on peut rendre la main à la page
    T = Tv = t; th = t.theme; TH = Saison.themes(th, THEMES[th]); const HW = t.hw; if (ctx && ctx.mirror) ctx.mirror.getRenderTarget().dispose(); ancien = level < 2 || souple ? Appareil.inventaire(scene, R) : null; if (ancien && level > 1) ancien.M.clear(); /* qualités 2 et 3 : on rend les images du monde quitté (elles s'empilaient : 640 Mo après cinq mondes), les matières restent compilées */ allege = null; ombreA = null; construit = level;
    if (typeof Tas !== 'undefined') Tas.demonter(); if (grp) demolir(grp); grp = new THREE.Group(); scene.add(grp); budget = [.5, .75, 1, 1][level]; setLine(null); FX.clear(); if (souple) yield; yield* useModel(th, souple); if (souple) yield; extras = []; ticks = []; tri = null;
    [skyM.uniforms.a.value, skyM.uniforms.b.value, skyM.uniforms.c.value] = TH.sky.map(lin); if (souple) yield; if (souple && garde.parallele && !Object.keys(envs).length) { env(th, true); yield garde.tous(); } scene.environment = env(th); if (souple) yield; probe.sh.coefficients = probes[th + Saison.actuelle]; if (level < 2) scene.add(probe); else scene.remove(probe);
    scene.fog = new THREE.Fog(lin(TH.fog[0]), TH.fog[1], TH.fog[2]); hemi.color.set(TH.hemi[0]); hemi.groundColor.set(TH.hemi[1]); hemi.intensity = TH.hemi[2]; sun.color.set(TH.sun[0]); sun.intensity = TH.sun[1]; beam.intensity = TH.night ? 5 : 0; FX.setTheme(TH); ground = () => 0;
    const pris = grille(16), base = { T, th, TH, HW, grp, at, clear, ground: (x, y) => ground(x, y), zT, band, quads, many, detail, add, curve, tex, relief, noise, std, glow, lin, TX, JP, cards, M, M2, Q, E, V, C, ONE, V3, small, addM, radial, merge, box, ext, poly, pools, portal, banT, scene, R, flatV: std({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: .35, roughness: .6 }),
      S: { people: [], trees: [], B: [] }, level: () => level, finesse: () => level < 2 ? rythme.finesse * budget : 1, cameras: () => sonde || yeux(), vu: (x, y, r) => sonde ? true : vu(x, y, r), loinOk: (x, y, r) => { const d = Math.min(TH.fog[2] * 1.05 + r, r * [130, 240, 340, 340][level] * base.finesse()); return sonde ? true : views.some(v => (v.cam.position.x - x) ** 2 + (v.cam.position.z + y) ** 2 < d * d); }, cap, tick: f => ticks.push(f), saison: Saison.actuelle, voitures: () => vivantes, setGround: f => { ground = f; }, occupy: (x, y, r) => pris.poser(x, y, r, [x, y, r]), libre: (x, y, r) => !pris.chercher(x, y, r, q => !((q[0] - x) ** 2 + (q[1] - y) ** 2 > (q[2] + r) ** 2)) }; base.cles = new Set([...Object.keys(base), 'cles']); ctx = base; const etages = Ponts.preparer(T); // routes qui se croisent : le décor se construit sur le sol, la route monte (decor/ponts.js)
    const only = World.only; let rang = 0; for (const p of Decor.parts[th] || []) { const i = /^(saison|traces|feuilles)$/.test(p.name) ? 90 : rang++; if (only && !only.includes(p.name)) continue; yield; const t0 = performance.now(); base.r = Sim.rng(9 + i * 31 + p.order); if (etages) { const route = /^(route|sauts|objets|traces)$/.test(p.name); Tv = base.T = route ? T : etages.Td; base.garde = route ? null : etages.garde; } const n0 = grp.children.length; try { const g = p.f(base); if (g && g.next) yield* g; /* morceau long : il rend lui-même la main */ } catch (e) { console.error('décor ' + p.name, e); } for (const m of grp.children.slice(n0)) m.userData.part = p.name; if (World.log) console.warn('décor', p.name, (performance.now() - t0 | 0) + ' ms'); } if (etages) { Tv = base.T = T; base.garde = null; const t0 = performance.now(); if (!only || only.includes('ponts')) yield* Ponts.construire(base, etages, Decor.souffle); yield* Ponts.nettoyer(grp, etages, Decor.souffle); if (World.log) console.warn('ponts', performance.now() - t0 | 0, 'ms'); } yield; if (T.coupe >= 0) couper(); grp.traverse(blanchir); applyDetail(); for (const m of [].concat(base.S.sansReflet || [])) m.userData.reflet = false;
    if (level < 2 && !World.sansAllege) { yield; const t0 = performance.now(); allege = yield* Allege(grp, { T, HW, souple, niveau: level, brume: TH.fog[2] * 1.05, bouger: function* () { const S = []; for (let i = 0; i < T.N; i += 70) S.push(V3(T.X[i], (T.Z ? T.Z[i] : 0) + 2, -T.Y[i])); for (const d of [.5, 1.7, 4.3]) for (const f of ticks) { if (Decor.souffle()) yield; sonde = d > 4 ? S : null; try { f(clock + d, .016); } catch (e) { console.error('allègement', e); } finally { sonde = null; } } } }); // sonde : des yeux tout le long du circuit, pour voir s'allumer tout ce qui peut l'être
      grp.traverse(blanchir); if (World.log) console.warn('allègement', performance.now() - t0 | 0, 'ms', JSON.stringify(allege.bilan)); }
    if (level < 2 && !World.sansAllege && Allege.moderer) Allege.moderer(grp, level);
    if (models[th] && models[th].attend) yield models[th].attend; if (souple && Decor.enCours.length) yield Promise.all(Decor.enCours); // travaux confiés à l'atelier
    libres = lots = null; const masque = (level > 1 || th === 'tokyo') && !World.sansMasque && (T.Z || base.S.B.length) ? Masque(T.Z ? (x, z) => ground(x, -z) : null, base.S.B) : null; if (grp.userData.survol) grp.userData.survol.saisir(); tri = World.sansTri ? null : Tri(grp, TH.fog[2] * 1.05, level < 2 && [.0135, .0068][level], masque); if (tri && level > 1 && !World.sansTranches) { yield; const n = tri, t0 = performance.now(); n.brancher(yield* Tranches(grp, level, TH.fog[2] * 1.05, masque)); yield; yield* n.plus.autos(scene, !!ctx.mirror); if (World.log) console.warn('tranches', performance.now() - t0 | 0, 'ms', n.plus.fixes.length, 'fixes', n.plus.series.length, 'séries'); const q = ctx.mirror; if (q) { const f = q.onBeforeRender; q.onBeforeRender = function (g, sc, c, ...a) { n.plus.miroir(c.position); f.call(q, g, sc, c, ...a); n.plus.rendre(); }; } }
    if (typeof Tas !== 'undefined' && T.tas && T.tas.length && (!only || only.includes('tas'))) { yield; Tas.monter(etages ? etages.Td : T, base, level, Saison.actuelle); ticks.push((t, dt) => Tas.pas(dt * (typeof Coups !== 'undefined' ? Coups.rythme : 1))); /* ralenti, pause */ } // obstacles qui éclatent (decor/tas.js) : hors du groupe du décor, ni triés ni fondus
  }

  const setTrack = t => { jeton++; chauffe = Decor.etat.souple = false; const b = batir(t); while (!b.next().done); if (ancien) { camera('circuit', null, 0, true); R.compile(scene, views[0].cam); menage(); } };
  let ancien = null; const menage = () => { if (ancien) Appareil.liberer(ancien, scene, R, profil.mobile); ancien = null; };

  // Course en ligne : la route s'arrête entre `coupe` et `coupe + 1`. Les rubans du décor sont fermés, donc on retire les triangles tendus d'un bout à l'autre.
  function couper() {
    const n = T.N, a = T.coupe, b = (a + 1) % n, R2 = 90 * 90, bout = (x, z) => (x - T.X[a]) ** 2 + (z + T.Y[a]) ** 2 < R2 ? 1 : (x - T.X[b]) ** 2 + (z + T.Y[b]) ** 2 < R2 ? 2 : 0;
    grp.traverse(m => {
      if (!m.isMesh || m.isInstancedMesh || m.isReflector) return; const g = m.geometry, p = g.attributes.position; if (!p || p.count < 3) return; m.updateWorldMatrix(true, false);
      const B = new Uint8Array(p.count), e = m.matrixWorld.elements, A = p.isInterleavedBufferAttribute || p.itemSize !== 3 ? null : p.array; let un = 0, deux = 0; for (let i = 0; i < p.count; i++) { const x = A ? A[i * 3] : p.getX(i), y = A ? A[i * 3 + 1] : p.getY(i), z = A ? A[i * 3 + 2] : p.getZ(i); B[i] = bout(e[0] * x + e[4] * y + e[8] * z + e[12], e[2] * x + e[6] * y + e[10] * z + e[14]); if (B[i] === 1) un++; else if (B[i] === 2) deux++; } if (!un || !deux) return;
      const I = g.index ? g.index.array : null, t = I ? I.length : p.count, K = []; let retire = 0; for (let i = 0; i < t; i += 3) { const [x, y, z] = I ? [I[i], I[i + 1], I[i + 2]] : [i, i + 1, i + 2], u = B[x] | B[y] | B[z]; if (u === 3) retire++; else K.push(x, y, z); }
      if (retire) g.setIndex(new THREE.BufferAttribute(p.count > 65535 ? new Uint32Array(K) : new Uint16Array(K), 1));
    });
  }

  function portal(HW, map, y, h, w, post, lit) { const s = at(0), G = new THREE.Group(); G.position.set(s.x, s.z, -s.y); G.rotation.y = s.h; const chk = tex(256, 32, g => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 8, j * 8, 8, 8); } }), l0 = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), std({ map: chk })); l0.position.y = .04; l0.receiveShadow = true; G.add(l0); const face = lit ? glow('#ffffff', lit, { map }) : std({ map }), m = new THREE.Mesh(new THREE.BoxGeometry(.5, h, w), [face, post]); m.geometry.clearGroups(); m.geometry.addGroup(0, 12, 0); m.geometry.addGroup(12, 24, 1); /* deux appels de dessin au lieu de six */ m.position.y = y; m.castShadow = true; G.add(m); grp.add(G); return G; }
  // Taches de lumière des lampadaires, plaquées sur le relief de la route
  function pools(list, size, color, k) {
    const p = [], u = [], n = T.Z ? 7 : 1, w = 1 / n; for (const c of list) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { const s = (i + a) * w, t = (j + b) * w, x = c.x + (s - .5) * size, y = c.y + (t - .5) * size; p.push(x, zT(x, y) + .06, -y); u.push(s, t); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); add(g, Object.assign(addM(radial, 1), { color: lin(color).multiplyScalar(k), side: THREE.DoubleSide }), { noRecv: 1 });
  }

  /* ---------- trajectoire + capteurs ---------- */
  function setLine(path) {
    if (line) { scene.remove(line); line.geometry.dispose(); line = null; } if (!path || path.length < 3) return;
    const p = [], c = [], a = lin('#ff2a10'), b = lin('#ffffff'), v = lin('#ff2d95');
    if (T.etages) T.ici = 0; for (let i = 1; i < path.length; i++) { if (T.etages) T.ici = Sim.rang(T, path[i][0], path[i][1], T.ici); const [x, y, , g, sl] = path[i], [u, w] = path[i - 1], l = Math.hypot(x - u, y - w) || 1, nx = -(y - w) / l * .22, ny = (x - u) / l * .22, z0 = zT(u, w) + .06, z1 = zT(x, y) + .06, q = (X, Y, Z, s) => [X + nx * s, Z, -(Y + ny * s)]; const A = q(u, w, z0, 1), B = q(u, w, z0, -1), D = q(x, y, z1, 1), F = q(x, y, z1, -1); p.push(...A, ...B, ...D, ...B, ...F, ...D); const k = Math.abs(sl) > .15 ? v : g < -.1 ? a : b; for (let j = 0; j < 6; j++) c.push(k.r, k.g, k.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); line = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: TH.night ? .55 : .8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); scene.add(line);
  }
  const NR = Sim.RAYS.length, rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3));
  const rays = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xffe14a })), hits = new THREE.InstancedMesh(new THREE.SphereGeometry(.22, 10, 8), glow('#ffd200', 1.5), NR); rays.frustumCulled = hits.frustumCulled = false; scene.add(rays, hits);
  function showRays(c) {
    rays.visible = hits.visible = !!c; if (!c) return; if (T.etages) T.ici = c.idx; const a = rg.attributes.position.array, z = zT(c.x, c.y) + .55;
    Sim.RAYS.forEach((r, i) => { const d = Math.max(.1, Sim.ray(T, c.x, c.y, c.h + r, c.idx) - .1), x = c.x + Math.cos(c.h + r) * d, y = c.y + Math.sin(c.h + r) * d, w = zT(x, y) + .55; a.set([c.x, z, -c.y, x, w, -y], i * 6); hits.setMatrixAt(i, M.makeTranslation(x, w, -y)); }); rg.attributes.position.needsUpdate = hits.instanceMatrix.needsUpdate = true;
  }

  /* ---------- qualité : 3 maximum, 2 haute, 1 moyenne, 0 basse (rendu direct) ---------- */
  let approche = 0, devance = null; // baisse de qualité en préparation : voir descendre
  let modeCam = 'suivre', level = profil.conseil, comp = null, W = 0, H = 0, clock = 0, rythme = null;
  // differe : si le décor doit être refait, l'appelant s'en charge (quality rend alors vrai) ; sinon il est refait ici, d'un bloc
  function quality(l, differe) {
    approche++; if (belle) belle.vider(); if (devance) { devance.vider(); devance = null; }
    level = Math.max(0, Math.min(3, l)); const leger = level < 2, points = innerWidth * innerHeight, pr = Math.min(devicePixelRatio || 1, [1.15, profil.mobile ? 1.5 : 1.25, 2, 2][level], Math.max(1, Math.sqrt(4.6e6 / points))); // au-delà de 4,6 millions de points, le gain ne se voit plus
    R.setPixelRatio(pr); R.shadowMap.enabled = level > 0; R.shadowMap.autoUpdate = !leger; sun.castShadow = level > 0; W = 0; if (ctx && ctx.mirror) ctx.mirror.visible = level > 1; applyDetail(); ombreA = null;
    R.gammaFactor = leger ? 3 : 2; // sert d'interrupteur aux matières légères : voir Appareil.legerete
    const q = level > 2 ? 4096 : leger || small ? 1024 : 2048; if (sun.shadow.mapSize.x !== q) { sun.shadow.mapSize.set(q, q); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const b = leger ? 52 : 60; if (sun.shadow.camera.right !== b) { Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b }); sun.shadow.camera.updateProjectionMatrix(); }
    if (!comp) comp = Rendu({ R, scene, small, views: () => views, mode: () => modeCam, theme: () => th, plus: () => tri && tri.plus }); comp.quality(level); rythme = Appareil.rythme(profil, level, e => comp.echelle(e));
    if (leger) scene.add(probe); else scene.remove(probe); if (T && level > 1) detaille(true);
    R.outputEncoding = THREE.LinearEncoding; scene.traverse(o => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.needsUpdate = true); });
    if (T && differe && modeleLeger !== null && modeleLeger !== !!leste()) return true; /* l'autre famille de voitures : refaite avec le décor, morceau par morceau */ if (T && level > construit && construit < 2) { if (differe) return true; setTrack(T); } // le décor allégé ne contient plus tout : on le refait
    // Entre 2 et 1, les voitures changent de famille (détaillées, ou flotte légère). Sans ceci, la baisse automatique en course cherchait une flotte jamais préparée : erreur à chaque image, écran noir
    if (T && !enModele && modeleLeger !== null && modeleLeger !== !!leste()) { const s = Decor.etat.souple; Decor.etat.souple = false; try { Decor.fini(useModel(th)); } finally { Decor.etat.souple = s; enModele = false; } }
  }

  /* ---------- caméras : une par joueur ---------- */
  const calmSys = matchMedia('(prefers-reduced-motion:reduce)').matches, calm = () => calmSys || document.body.classList.contains('calme') /* du système ou du jeu */, t = new THREE.Vector3();
  const mkView = () => ({ r: [0, 0, 1, 1], cam: new THREE.PerspectiveCamera(60, 1, .4, 4000), cp: V3(0, 50, 50), ct: V3(0, 0, 0), shake: 0, setup() {} }), pool4 = [mkView(), mkView(), mkView(), mkView()]; let views = [pool4[0]];
  function setViews(R) { views = R.map((q, i) => { pool4[i].r = q; return pool4[i]; }); W = 0; }
  /* Sauts, caméra de poursuite. Le vol se lit dans la hauteur au-dessus du sol et des tremplins. Rend { k, loin, bas } :
     k (0 à 1, très doux) : recul et hausse ; loin : distance du point visé, pour garder la réception à l'image ; v0.tasse : petit écrasement à l'atterrissage (ressort). */
  function sauter(v0, f, dt, snap) {
    const e = v0.saut || (v0.saut = { k: 0, y: 0, v: 0, alt: 0, vz: 0, air: false, loin: 7, sol: {} }), alt = f.alt || 0; if (!T.sauts || !T.sauts.length) { e.k = e.y = 0; e.loin = 7; return e; }
    const h = zT(f.x, f.y) + alt - solSous(e.sol, f.x, f.y), air = f.air !== undefined ? !!f.air : h > (e.air ? .04 : .16); if (snap || !(dt > 0)) { if (snap) Object.assign(e, { k: air ? 1 : 0, y: 0, v: 0, alt, vz: 0, air, loin: 7 }); return e; }
    const pas = Math.min(dt, .05), vz = (alt - e.alt) / Math.max(dt, .004); if (e.air && !air) e.v -= calm() ? 0 : Math.min(2.2, Math.max(0, -e.vz - 1.5) * .3); e.vz = air ? e.vz + (vz - e.vz) * Math.min(1, dt * 20) : 0; e.alt = alt; e.air = air;
    e.k += ((air ? Math.min(1, .25 + h * .5) : 0) - e.k) * (1 - Math.exp(-dt * (air ? 3.2 : 2.4))); // petite bosse : la caméra bouge à peine
    const t = air ? (e.vz + Math.sqrt(Math.max(0, e.vz * e.vz + 19.6 * h))) / 9.81 : 0, but = air ? Math.max(7, Math.min(20, Math.max(0, f.vf) * t * .6)) : 7; e.loin += (but - e.loin) * (1 - Math.exp(-dt * 3));
    for (let i = 0; i < 2; i++) { e.v += (-110 * e.y - 15 * e.v) * pas / 2; e.y += e.v * pas / 2; } return e;
  }
  /* Glissade : la caméra part de sa pose actuelle et rejoint en douceur celle que le jeu lui donne ensuite, quelle qu'elle soit. La pose de départ suit la
     voiture, donc le mouvement reste juste même en roulant. Rend faux si le but (point `vers`, facultatif) est trop loin : il faut alors un volet. */
  const Q0 = new THREE.Quaternion();
  function glisser(ms, vers) {
    const v = views[0]; if (calm() || views.length > 1 || !T || vers && Math.hypot(v.cam.position.x - vers.x, v.cam.position.z + vers.y) > 40) return false;
    v.gl = { u: 0, d: ms / 1000, p: v.cam.position.clone(), q: v.cam.quaternion.clone(), fov: v.vu ?? v.cam.fov, f: null, dx: 0, dy: 0 }; return true;
  }
  function glissade(v, f, dt) {
    const g = v.gl, c = v.cam; if (g.f && f && Math.hypot(f.x - g.f.x, f.y - g.f.y) < 12) { g.dx += f.x - g.f.x; g.dy += f.y - g.f.y; } g.f = f && { x: f.x, y: f.y };
    g.p1 ||= g.p.distanceTo(c.position); if (g.p1 > 60) { v.gl = null; return; } // trop loin : on ne traverse pas le décor
    g.u = Math.min(1, g.u + Math.max(0, dt) / g.d); const u = g.u, e = u * u * u * (u * (6 * u - 15) + 10), fin = c.position, dx = g.p.x + g.dx, dz = g.p.z - g.dy, k = 4 * e * (1 - e) * Math.min(1.2, g.p1 * .05);
    // en tournant autour de la voiture, on garde la distance : pas de passage à travers la carrosserie
    let x = dx + (fin.x - dx) * e, z = dz + (fin.z - dz) * e; if (f) { const a = Math.hypot(dx - f.x, dz + f.y), b = Math.hypot(fin.x - f.x, fin.z + f.y), r = a + (b - a) * e, ici = Math.hypot(x - f.x, z + f.y); if (a < 14 && b < 14 && ici < r) { if (ici > .3) { x = f.x + (x - f.x) * r / ici; z = -f.y + (z + f.y) * r / ici; } } }
    const y = g.p.y + (fin.y - g.p.y) * e + k; c.position.set(x, Math.max(y, zT(x, -z) + .35), z); Q0.copy(c.quaternion); c.quaternion.copy(g.q).slerp(Q0, e); c.fov = g.fov + (c.fov - g.fov) * e; if (u >= 1) v.gl = null;
  }
  // Relire innerWidth à chaque image obligeait le navigateur à refaire toute la mise en page au milieu du calcul
  const ecran = { w: innerWidth, h: innerHeight }, mesurerEcran = () => { ecran.w = innerWidth; ecran.h = innerHeight; }; for (const n of ['resize', 'orientationchange', 'fullscreenchange', 'pageshow']) addEventListener(n, mesurerEcran);
  function camera(mode, f, dt, snap, inset = 0, low = 0, vi = 0) {
    const v0 = views[vi]; if (!v0) return; if (T.etages && f && f.idx !== undefined) T.ici = f.idx; const { cam, cp, ct } = v0, fw = ecran.w, fh = ecran.h; if (fw !== W || fh !== H) { W = fw; H = fh; R.setSize(fw, fh, false); if (comp) comp.setSize(fw, fh, R.getPixelRatio()); }
    const enVue = !!f && Regard.estVue(mode); if (enVue) Decor.etat.conduite = performance.now(); const bord = mode === 'capot' || mode === 'avant'; if (!vi) { cockpits = []; modeCam = enVue && mode !== 'capot' ? 'suivre' : mode; } cam.near = bord ? .12 : .4; v0.bord = bord; if (!enVue) v0.axe = null; const w = fw * v0.r[2], h = fh * v0.r[3], p = V; cam.aspect = w / h; const moi = f && bord ? (queue.find(q => q.as && Math.hypot(q.c.x - f.x, q.c.y - f.y) < .4) || {}).as : null, /* sa propre voiture : la vue embarquée suit son assiette */ fz = f ? moi ? moi.z - .03 : zT(f.x, f.y) + (f.alt || 0) * (bord ? 1 : .8) : 0, co = f ? Math.cos(f.h) : 1, si = f ? Math.sin(f.h) : 0; let k = 6, fov = 60, tasse = 0;
    if (mode === 'circuit' || !f) { const [x0, y0, x1, y1] = T.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, asp = Math.max(.3, (w - inset) / (h - low)), d = Math.max((x1 - x0) / asp * 1.12, (y1 - y0) * 1.5) * h / (h - low), z = T.Z ? 22 : 0; p.set(cx, d * .92 + z, -cy + d * .5); t.set(cx, z, -cy + d * .02); k = 3; fov = 55; }
    else if (mode === 'vitrine') { const a = clock * .32 + 2.4, b = 5.6 + Math.sin(clock * .21) * .9, X = f.x + Math.cos(a) * b, Y = f.y + Math.sin(a) * b; p.set(X, Math.max(fz + 1.3 + Math.sin(clock * .27) * .5, zT(X, Y) + .7), -Y); t.set(f.x, fz + .62, -f.y); k = 4; fov = 42; }
    else if (mode === 'libre') { p.set(...f.eye); t.set(...f.look); k = 99; fov = f.fov || 55; }
    else { // caméras de course : tout est dans camera.js
      const j = bord ? { k: 0, y: 0, loin: 7 } : sauter(v0, f, dt, snap), sz = T.Z ? zT(f.x, f.y) : 0, pente = T.Z ? (zT(f.x + co * 3, f.y + si * 3) - sz) / 3 : 0;
      const q = Regard.suivre(v0, vi, mode, f, dt, snap, { T, sol: (x, y) => T.Z ? ground(x, y) : 0, z: fz, aspect: w / h, saut: j, oeil: fiche.eye, pente, tang: moi ? moi.tang : undefined }); p.set(q.p[0], q.p[2], -q.p[1]); t.set(q.t[0], q.t[2], -q.t[1]); fov = q.fov; tasse = j.y * Regard.o.secousses; if (mode === 'capot') cockpits.push(f);
    }
    if (!Number.isFinite(p.x + p.y + p.z + t.x + t.y + t.z)) { if (Number.isFinite(cp.x + ct.x)) { p.copy(cp); t.copy(ct); } else { p.set(0, 60, 60); t.set(0, 0, 0); } } if (!Number.isFinite(cp.x + cp.y + cp.z + ct.x + ct.y + ct.z)) { cp.copy(p); ct.copy(t); } if (!Number.isFinite(fov)) fov = 60; if (!Number.isFinite(cam.fov)) cam.fov = fov; if (!Number.isFinite(v0.shake)) v0.shake = 0; // un calcul raté ne doit jamais éteindre l'image pour de bon
    const e = snap || enVue || mode === 'libre' ? 1 : 1 - Math.exp(-dt * k); if (mode === 'vitrine' && f && !snap) { cp.x += f.dx || 0; cp.z -= f.dy || 0; ct.x += f.dx || 0; ct.z -= f.dy || 0; }
    cp.lerp(p, e); ct.lerp(t, e); cam.position.copy(cp); cam.position.y += tasse; v0.shake *= Math.exp(-dt * 7); if (v0.shake > .01) cam.position.y += Math.sin(performance.now() * .07) * v0.shake * .25; if (tasse) { ct.y += tasse * .6; cam.lookAt(ct); ct.y -= tasse * .6; } else cam.lookAt(ct); cam.fov += (fov - cam.fov) * e; const but = cam.fov; if (v0.gl) glissade(v0, f, dt);
    // le cadrage à côté des panneaux glisse aussi, sauf en conduite ou sur une coupe
    if (!vi) { const net = snap || enVue && !v0.gl || v0.ins === undefined, j = net ? 1 : 1 - Math.exp(-dt * 9); v0.ins = net ? inset : v0.ins + (inset - v0.ins) * j; v0.bas = net ? low : v0.bas + (low - v0.bas) * j; if (Math.abs(v0.ins - inset) < .5) v0.ins = inset; if (Math.abs(v0.bas - low) < .5) v0.bas = low; inset = v0.ins; low = v0.bas; }
    if (inset || low) cam.setViewOffset(w, h, inset / 2, low / 2, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); v0.vu = cam.fov; cam.fov = but;
    // réglages propres à cette vue, appliqués juste avant son rendu
    v0.setup = () => {
      sky.position.copy(cam.position); FX.view(cam, h * R.getPixelRatio(), Regard.viser(v0, cam, enVue)); const rain = ctx && ctx.rain; if (rain) { rain.material.uniforms.o.value.copy(cam.position); rain.material.uniforms.t.value = clock % 720; }
      const s = f && mode !== 'circuit' ? f : { x: ct.x, y: -ct.z }, sz = f ? fz : 0; if (level > 1) { sun.target.position.set(s.x + co * 15, sz, -s.y - si * 15); sun.position.set(s.x + co * 15 + TH.dir[0], sz + TH.dir[1], -s.y - si * 15 + TH.dir[2]); }
      else { // décor seul dans la carte d'ombre : elle n'est refaite que tous les 14 m
        const x = s.x + co * 26, z = -s.y - si * 26; if (!ombreA || views.length > 1 || Math.hypot(x - ombreA.x, z - ombreA.z) > 14) { ombreA = { x, z }; sun.target.position.set(x, sz, z); sun.position.set(x + TH.dir[0], sz + TH.dir[1], z + TH.dir[2]); R.shadowMap.needsUpdate = true; if (allege) allege.majOmbre(x, z, 60); }
      }
      beam.intensity = TH.night && mode !== 'libre' && mode !== 'vitrine' ? 5 * (v0.gl ? v0.gl.u : 1) : 0; if (f && TH.night) { beam.position.set(f.x + co * 2.3, fz + .8, -f.y - si * 2.3); beam.target.position.set(f.x + co * 24, zT(f.x + co * 8, f.y + si * 8) * 2 - fz + .1, -f.y - si * 24); }
    };
    if (vi === 0) { clock += dt; Decor.time.value = clock; for (const q of ticks) q(clock, dt); if (comp) comp.frame(TH, enVue && mode !== 'helico' && !calm() && views.length === 1 ? Math.max(0, Math.min(1, (f.vf - 28) / 30)) : 0, views.length > 1, cam); }
  }
  /* Budget de triangles (qualités 0 et 1) : quand une vue est trop chargée, tout s'allège d'un peu plus près. Baisse vite, remonte doucement. */
  let lots = null; // vues des lots : mises à jour l'image d'après celle du tri, pour étaler le travail (sauf quand la caméra saute)
  let budget = 1, libres = null; const autres = () => { // le reste du décor : lots gérés par chaque morceau
    if (!libres) { libres = []; grp.traverse(m => { if (m.isMesh && !m.userData.tri && !m.userData.fondu && (m.userData.part !== 'allege' || m.name === 'suivi') && !/ loin$/.test(m.name)) { const g = m.geometry; libres.push([m, (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3]); } }); }
    let n = 0; for (const [m, t] of libres) if (m.visible && m.layers.mask) n += m.isInstancedMesh ? t * m.count : t * .3; return n;
  }; const doser = () => { const max = [220000, 440000][level], n = tri.total + (allege ? allege.total : 0) + autres(), vise = Math.max([.17, .17][level], Math.min(1, budget * (max / Math.max(1, n)) ** .8)); budget += (vise - budget) * (vise < budget ? .5 : .12); };
  function render() {
    if (S2.size && !belle && performance.now() > prochain) { prochain = performance.now() + 1500; embellir(); }
    if (perdu || chauffe || R.getContext().isContextLost()) return false; if (tri) { for (const v of views) v.cam.updateMatrixWorld(); const vues = tri.maj(views.map(v => v.cam), th === 'tokyo' && level > 1, level < 2 ? rythme.finesse * budget : 1); if (vues && allege) { const saut = !lots || lots.vues.length !== vues.length || vues.some((v, i) => v.p.distanceToSquared(lots.vues[i].p) > 60 || Math.abs(v.q.dot(lots.vues[i].q)) < .99); lots = { vues, faire: true, saut: saut || lots.faire }; } if (allege && lots && lots.faire && (lots.saut || !vues)) { allege.maj(lots.vues, rythme.finesse * budget); lots.faire = false; doser(); } if (allege && lots) allege.suivre(lots.vues, rythme.finesse * budget); }
    if (temoin.parent && --temoin.userData.reste < 0) scene.remove(temoin); comp.render(); return true;
  }

  /* ---------- téléphones : rythme, chargement, perte du contexte ---------- */
  // À appeler à chaque image avec la durée de l'image précédente (ms). Règle la résolution interne en continu ; rend la qualité conseillée si celle-ci est intenable.
  const saute = ecoule => !chauffe && !!rythme && rythme.saute(ecoule); // cadence régulière : image de l'écran à passer
  function adapter(ms) { return rythme ? rythme.image(ms, level) : level; }
  // Compile les matières sans bloquer la page, là où le navigateur sait le faire. À attendre pendant l'écran de chargement.
  let chauffe = false; const prechauffer = async progres => { const j = jeton; chauffe = true; try { await Appareil.prechauffer(R, scene, views[0].cam, progres, () => comp.repeter()); } finally { if (j === jeton) chauffe = false; } };
  /* Charge un circuit sans figer l'écran : le décor est bâti morceau par morceau (26 ms de travail d'affilée, soit deux images, puis la page reprend la main ; ce qui est confié à l'atelier est attendu), puis les matières sont compilées.
     progres(0 à 1). Un nouvel appel annule le précédent (la promesse rend alors faux). */
  async function charger(t, progres = () => {}) {
    const j = ++jeton, etapes = batir(t, true); chauffe = Decor.etat.souple = true; let fait = 0, t0 = Decor.etat.debut = performance.now(); const pause = () => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; /* port refermé aussitôt servi */ if (document.hidden) return c.port2.postMessage(0); requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(ok, 40); });
    try { for (let e; !(e = etapes.next(e)).done;) { Decor.etat.souple = false; Decor.etat.debut = 1e18; progres(.75 * (1 - Math.exp(-++fait / 30))); if (e.value && e.value.then) { e = await e.value; t0 = 0; } else e = undefined; if (performance.now() - t0 > 26) { await pause(); t0 = performance.now(); } if (j !== jeton) return false; Decor.etat.souple = true; Decor.etat.debut = t0; } // le chargement suivant prend le relais
    } catch (e) { Decor.etat.souple = false; if (j === jeton) chauffe = false; throw e; }
    camera('circuit', null, 0, true); await pause(); if (j !== jeton) return false; await prechauffer(k => progres(.75 + k * .25)); if (j !== jeton) return false; Decor.etat.souple = false; await Promise.all(Decor.enCours); menage(); temoin.userData.reste = 3; scene.add(temoin); R.shadowMap.needsUpdate = true; progres(1); return j === jeton;
  }
  /* Baisse de qualité en pleine course, sans figer l'image : flotte légère et programmes préparés pendant que la course continue à la qualité actuelle, puis bascule
     d'une image à l'autre. Un choix du joueur, un autre circuit ou un contexte perdu annule tout. Rend vrai si la qualité a changé ici. */
  async function descendre(l) {
    if (devance || l >= level || !T || chauffe || enModele) return false; const n = ++approche, j = jeton, ok = () => n === approche && j === jeton && !perdu && !chauffe; if (belle) belle.vider(); devance = { vider() {} }; let cible = null;
    try {
      if (l < 2 && level > 1 && flotte) { await Decor.mener(flotte.modele(th, l)); for (let k = 0; ok() && k < 80 && !flotte.prete(th, l); k++) await new Promise(r => setTimeout(r, 50)); if (!ok()) return false; }
      const objets = []; scene.traverse(o => { if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) objets.push(o); });
      cible = comp.essai(l); for (const [L, sc] of [[objets, scene], [comp.passes(l), null]]) {
        const d = devance = Appareil.devancer(R, sc || { traverseVisible() {}, environment: null, fog: null }, L, v => { const q = v ? l : level; R.gammaFactor = q < 2 ? 3 : 2; R.shadowMap.enabled = q > 0; sun.castShadow = q > 0; }, cible); await d.fait; if (!ok()) return false;
      }
      devance = null; quality(l); return true;
    } catch (e) { console.warn('baisse préparée', e.message); if (ok()) { quality(l); return true; } return false; } finally { if (cible) cible.dispose(); if (n === approche) devance = null; }
  }
  /* Voitures en deux temps (garage.js, etager) : la peinture simple a permis de partir sans attendre, la complète se prépare pendant qu'on joue, puis prend sa place.
     Une machine qui peine déjà garde la simple : elle est aussi plus légère à dessiner. */
  let prochain = 0, belle = null; const S2 = Garage.simples;
  async function embellir() {
    if (belle || devance || !S2.size || !T || chauffe || perdu || document.hidden || rythme && (rythme.moyenne > 45 || rythme.finesse < .9)) return; const j = jeton, n = approche, objets = [], L = new Set(); scene.traverse(o => { for (const m of [].concat(o.material || [])) if (S2.has(m) && (o.isInstancedMesh ? o.instanceMatrix : true)) { objets.push(o); L.add(m); } }); if (!L.size) { prochain = performance.now() + 5000; return; }
    const ok = () => j === jeton && n === approche && !perdu && !chauffe, poser = v => { for (const m of L) { m.userData.simple = v; m.needsUpdate = true; } }; let cible = null; const d = belle = { vider() {} };
    try {
      cible = comp.essai(level); const e = belle = Appareil.devancer(R, scene, objets, v => { for (const m of L) m.userData.simple = !v; }, cible); await e.fait; if (!ok()) return; poser(false);
      const avant = garde.sautes, image = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); await image(); await image();
      if (garde.sautes > avant && ok()) { poser(true); for (const p of [...garde.attente]) if (!await garde.attendre(p, () => !ok())) return; for (const p of [...garde.attente]) garde.finir(p); poser(false); } // une variante imprévue : on revient à la simple le temps qu'elle soit prête
      for (const m of L) S2.delete(m);
    } catch (e) { console.warn('belle peinture', e.message); poser(true); } finally { if (cible) cible.dispose(); belle = null; prochain = performance.now() + 1500; if (World.log) console.warn('belle peinture', L.size, S2.size, performance.now() | 0); }
  }
  let perdu = false, mort = false; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); perdu = true; }); // mort : une toile neuve a pris la suite (secours.js)
  canvas.addEventListener('webglcontextrestored', () => setTimeout(() => { // three a déjà refait son état : on refabrique tout ce qui vivait sur la carte graphique
    if (mort) return; perdu = false; pm = new THREE.PMREMGenerator(R); envs = {}; if (sun.shadow.map) { sun.shadow.map = null; } brancherOmbres(); comp.oublier(); if (api.auRetour) { chauffe = true; jeton++; api.auRetour(); /* le jeu refait le décor derrière un message, sans figer la page */ return; } quality(level); if (T) setTrack(T);
  }));
  quality(level);
  // Image noire sans perte du contexte : cibles, exposition, voiles et ombres refaits, chargement oublié débloqué
  function refaire() { chauffe = false; comp.oublier(); Rendu.actif?.fondu?.('#000000', 0, .02); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } ombreA = null; R.shadowMap.needsUpdate = true; W = 0; for (const v of pool4) { v.gl = null; if (!Number.isFinite(v.cp.x + v.cp.y + v.cp.z + v.ct.x + v.ct.y + v.ct.z)) { v.cp.set(0, 50, 50); v.ct.set(0, 0, 0); } } }
  const api = { auRetour: null, refaire, fiche: () => fiche || model?.d, zT: (x, y) => zT(x, y), mesurer: () => { if (innerWidth !== ecran.w || innerHeight !== ecran.h) mesurerEcran(); }, abandonner() { mort = perdu = true; jeton++; for (const k of ['resize', 'orientationchange', 'fullscreenchange', 'pageshow']) removeEventListener(k, mesurerEcran); }, get gl() { return R.getContext(); }, profil, adapter, saute, charger, prechauffer, get echelle() { return comp.echelle(); }, get perdu() { return perdu; }, setTrack, get allege() { return allege; }, setLine, showRays, put, slide: FX.slide, boost: FX.boost, fx: FX.fx, clearFx: FX.clear, choc: (x, y, z, k) => FX.choc(x, y, z, k), tas: (...a) => FX.tas?.(...a), fete: (x, y) => FX.fete(x, y, zT(x, y)), flush, camera, glisser, quality, descendre, get level() { return level; }, get budget() { return budget; }, bump: (v, i = 0) => { if (!calm()) pool4[i].shake = Math.max(pool4[i].shake, Math.min(1.2, v) * Regard.o.secousses); }, views: setViews, at: (s, o) => at(s, o), render, get info() { return R.info; }, scene, get tri() { return tri; } };
  return api;
};
