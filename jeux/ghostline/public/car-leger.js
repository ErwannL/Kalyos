/* Voitures des qualités 0 et 1 (téléphones, machines modestes) : belles de près, 1 ou 2 appels de dessin pour tout un niveau de détail.

   Principe :
   1. le modèle détaillé (Cars.hd) est photographié sous 16 angles, avec un numéro par triangle : on sait donc ce qui se voit, et dans quelle
      mesure chaque recoin est à l'ombre (occlusion ambiante, rangée par sommet) ;
   2. ce qui ne se voit jamais est retiré, le reste est simplifié d'un seul tenant (Garage.fondre) : les triangles vont là où la forme en a besoin ;
   3. carrosserie, roues, étriers, volant, ailerons, ponts : tout est dans un seul maillage. Chaque sommet porte le numéro de son « os » ;
      les matrices des os de chaque voiture sont lues dans une petite image flottante (une ligne par voiture) ;
   4. une seule matière sait tout faire : peinture et motifs du garage, vernis, jantes, pneus, feux, cadrans, vitres, salissure.

   Niveaux : pres (la voiture du joueur), moyen (adversaires proches), loin, et cabine (vue intérieure).
   Usage : F = Flotte({ R, scene, mats, max }) ; F.modele(th, niveau) ; F.dessiner(file, aide). Demande WebGL2 : sinon Flotte rend null
   et world.js garde l'ancien chemin. */
const Flotte = (() => {
  'use strict';
  /* ---------- budgets, en triangles : [qualité 0, qualité 1] ---------- */
  const BUDGET = {
    pres: { corps: [4300, 7600], feux: [360, 620], dedans: [0, 1500], roue: [625, 1180], moyeu: [60, 130], volant: [0, 160], verre: [280, 420], aile: [220, 420], pont: [90, 190], lien: [14, 36] },
    moyen: { corps: [1500, 2900], feux: [160, 300], dedans: [0, 0], roue: [200, 340], moyeu: [0, 40], volant: [0, 0], verre: [130, 190], aile: [110, 200], pont: [40, 70], lien: [0, 14] },
    loin: { corps: [760, 1250], feux: [60, 110], dedans: [0, 0], roue: [56, 84], moyeu: [0, 0], volant: [0, 0], verre: [64, 80], aile: [60, 90], pont: [0, 0], lien: [0, 0] },
    cabine: { corps: [2200, 3600], feux: [0, 0], dedans: [8000, 14000], roue: [60, 90], moyeu: [0, 0], volant: [1100, 2000], verre: [90, 160], aile: [60, 90], pont: [0, 0], lien: [0, 0] },
  };
  const ONCES = 7; // attributs d'instance (vec4)
  const AILES = ['sport', 'cygne', 'enorme'], OS = { corps: 0, roue: 1, moyeu: 5, volant: 9, pont: 10, lien: 12 };
  const lin = h => new THREE.Color(h).convertSRGBToLinear();

  /* ---------- lecture des pièces du modèle détaillé ----------
     Tout devient : position, normal, color, aux (lumière, sorte, rugosité, métal), os (os, aileron, fibre, exposition), lim, uv.
     sorte : 0 à 9 pièces 'prop' (voir garage.js) ; 20 peinture, 21 accent, 22 livrée à image, 23 carbone verni, 24 phare, 25 feu, 26 vitre, 27 miroir,
     29 accent nuancé ; 40 + code : pièce vernie. */
  const SIMPLES = { dark: ['#15171b', .55, 0, 0], tyre: ['#141518', .9, 0, 6], carbon: ['#101114', .38, .3, 23], front: ['#fff2cf', .3, 0, 24], rear: ['#ffffff', .3, 0, 25], glass: ['#05070a', .06, .1, 26], glassy: ['#05070a', .05, .1, 26], mirror: ['#e8ecf0', .04, 1, 27], accent: ['#ffffff', .33, .1, 21], paint: ['#ffffff', .32, .25, 20] };
  const BRUTES = { chrome: [.81, .83, .85, .22, 1, 0], rim: [.85, .87, .89, .25, .9, 2], disc: [.43, .44, .46, .4, .8, 4] };
  const souple = () => !!(Decor.etat && Decor.etat.souple);
  const souffle = () => typeof Decor !== 'undefined' && !!Decor.souffle && Decor.souffle(); // chargement souple : rendre la main à la page (world.charger)
  function lire([g, mat, o = {}], th, os, aile = 0) {
    const n = g.attributes.position.count, A = g.attributes, r = new THREE.BufferGeometry(), C = new Float32Array(n * 3), X = new Float32Array(n * 4), O = new Float32Array(n * 4), L = new Float32Array(n * 4), U = new Float32Array(n * 2);
    const prop = typeof mat === 'string' ? mat === 'prop' || mat === 'verni' : th === 'stade' && !!A.aux, s = SIMPLES[mat], b = BRUTES[mat], c = s ? lin(s[0]) : null, livree = typeof mat !== 'string';
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4; O[i4] = os; O[i4 + 1] = aile;
      if (prop) {
        const em = A.aux.getX(i), code = Math.round(A.aux.getY(i)); C[i3] = A.color.getX(i); C[i3 + 1] = A.color.getY(i); C[i3 + 2] = A.color.getZ(i); X[i4 + 2] = A.aux.getZ(i); X[i4 + 3] = A.aux.getW(i);
        X[i4] = em % 100; O[i4 + 3] = em > 150 ? 0 : em > 50 ? 2 : 1; X[i4 + 1] = mat === 'verni' ? 40 + code : livree ? code === 1 ? 22 : code === 3 ? 29 : 40 : code; if (A.fibre) O[i4 + 2] = A.fibre.getX(i);
        if (A.lim) { L[i4] = A.lim.getX(i); L[i4 + 1] = A.lim.getY(i); L[i4 + 2] = A.lim.getZ(i); L[i4 + 3] = A.lim.getW(i); }
      } else if (livree) { C[i3] = C[i3 + 1] = C[i3 + 2] = 1; X[i4 + 1] = 22; X[i4 + 2] = .28; X[i4 + 3] = .22; O[i4 + 3] = 2; U[i * 2] = A.uv.getX(i); U[i * 2 + 1] = A.uv.getY(i); }
      else if (b) { C[i3] = b[0]; C[i3 + 1] = b[1]; C[i3 + 2] = b[2]; X[i4 + 1] = b[5]; X[i4 + 2] = b[3]; X[i4 + 3] = b[4]; O[i4 + 3] = 1; }
      else { C[i3] = c.r; C[i3 + 1] = c.g; C[i3 + 2] = c.b; X[i4 + 1] = s[3]; X[i4 + 2] = s[1]; X[i4 + 3] = s[2]; O[i4 + 3] = 2; }
    }
    const pose = (k, a, t) => r.setAttribute(k, new THREE.BufferAttribute(a, t)); pose('position', A.position.array, 3); pose('normal', A.normal.array, 3); pose('color', C, 3); pose('aux', X, 4); pose('os', O, 4); pose('lim', L, 4); pose('uv', U, 2);
    if (g.index) r.setIndex(g.index); return r;
  }
  function joindre(L) {
    L = L.filter(g => g && g.attributes.position.count); if (!L.length) return null; const nv = L.reduce((s, g) => s + g.attributes.position.count, 0), ni = L.reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count), 0), r = new THREE.BufferGeometry(), I = new Uint32Array(ni); let b = 0, k = 0;
    for (const g of L) { const n = g.attributes.position.count; if (g.index) { const J = g.index.array; for (let i = 0; i < J.length; i++) I[k++] = J[i] + b; } else for (let i = 0; i < n; i++) I[k++] = i + b; b += n; }
    for (const nom in L[0].attributes) { const t = L[0].attributes[nom].itemSize, a = new Float32Array(nv * t); let e = 0; for (const g of L) { a.set(g.attributes[nom].array, e); e += g.attributes[nom].array.length; } r.setAttribute(nom, new THREE.BufferAttribute(a, t)); }
    r.setIndex(new THREE.BufferAttribute(I, 1)); return r;
  }

  /* ---------- ce qui se voit ----------
     Vues : [caméra, ...] d'une même taille. Rend { pixels par triangle, pixels attendus sans rien devant }. masque(t) : triangles à ignorer (vitres) */
  const TUILE = 512, COTE = 4;
  function* photographier(R, g, cams, ignorer) {
    if (souffle()) yield; const P = g.attributes.position.array, I = g.index.array, nt = I.length / 3, q = new Float32Array(nt * 9), c = new Uint8Array(nt * 12);
    for (let t = 0; t < nt; t++) { const n = t + 1; for (let k = 0; k < 3; k++) { const v = I[t * 3 + k] * 3, o = t * 9 + k * 3, u = t * 12 + k * 4; q[o] = P[v]; q[o + 1] = P[v + 1]; q[o + 2] = P[v + 2]; if (ignorer && ignorer(t)) q[o] = q[o + 1] = q[o + 2] = 0; c[u] = n & 255; c[u + 1] = n >> 8 & 255; c[u + 2] = n >> 16; c[u + 3] = 255; } }
    if (souffle()) yield; const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(q, 3)); m.setAttribute('num', new THREE.BufferAttribute(c, 4, true)); // les deux faces : un panneau vu de dos cache aussi
    const mat = photographier.matiere || (photographier.matiere = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'attribute vec4 num;flat varying vec4 v;void main(){v=num;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'.replace('flat varying', 'varying'), fragmentShader: 'varying vec4 v;void main(){gl_FragColor=v;}', blending: THREE.NoBlending, toneMapped: false, fog: false })); // une seule compilation pour toutes les photos
    const cote = TUILE * COTE, rt = new THREE.WebGLRenderTarget(cote, cote, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), sc = new THREE.Scene(), me = new THREE.Mesh(m, mat); me.frustumCulled = false; sc.add(me);
    if (!photographier.pret && Decor.etat && Decor.etat.souple) { photographier.pret = true; const G = Appareil.garder(R), a = R.getRenderTarget(); if (G.parallele) { R.setRenderTarget(rt); G.blanc(() => R.render(sc, cams[0])); R.setRenderTarget(a); yield G.tous(); } }
    const avant = { rt: R.getRenderTarget(), auto: R.autoClear, ombre: R.shadowMap.enabled, alpha: R.getClearAlpha(), coul: R.getClearColor(new THREE.Color()).clone() }; R.shadowMap.enabled = false; R.setClearColor(0, 0); R.setRenderTarget(rt); rt.scissorTest = false; R.clear(); R.autoClear = false;
    cams.forEach((cam, i) => { rt.viewport.set((i % COTE) * TUILE, (i / COTE | 0) * TUILE, TUILE, TUILE); rt.scissor.copy(rt.viewport); rt.scissorTest = true; R.setRenderTarget(rt); cam.updateMatrixWorld(true); R.render(sc, cam); });
    const remettre = () => { R.setRenderTarget(avant.rt); R.autoClear = avant.auto; R.shadowMap.enabled = avant.ombre; R.setClearColor(avant.coul, avant.alpha); }, buf = new Uint8Array(cote * cote * 4);
    if (Decor.etat && Decor.etat.souple) { remettre(); yield* relire(R, rt, cote, buf); } else { R.readRenderTargetPixels(rt, 0, 0, cote, cote, buf); remettre(); } rt.dispose(); m.dispose();
    const vus = new Uint32Array(nt); for (let i = 0; i < buf.length; i += 4) { if (!(i & 0xfffff) && souffle()) yield; const n = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16; if (n && n <= nt) vus[n - 1]++; } return vus;
  }
  // Relit une photo sans attendre la carte graphique : copie demandée, puis cherchée une fois prête, par bandes. Contexte perdu : photo vide, tout sera refait
  function* relire(R, rt, cote, buf) {
    const gl = R.getContext(), tampon = gl.createBuffer(), pause = () => new Promise(ok => setTimeout(ok, 4)); R.setRenderTarget(rt); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, tampon); gl.bufferData(gl.PIXEL_PACK_BUFFER, buf.length, gl.STREAM_READ);
    gl.readPixels(0, 0, cote, cote, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); R.setRenderTarget(null); const pret = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let k = 0; k < 2500 && pret && !gl.isContextLost() && gl.getSyncParameter(pret, gl.SYNC_STATUS) !== gl.SIGNALED; k++) yield pause();
    const pas = buf.length / 4; for (let o = 0; o < buf.length && !gl.isContextLost(); o += pas) { if (souffle()) yield; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, tampon); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, o, buf, o, pas); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); }
    if (pret) gl.deleteSync(pret); gl.deleteBuffer(tampon);
  }
  // Regards autour d'un objet de rayon r : [azimut, hauteur], en degrés
  const AUTOUR = [[0, 6], [45, 10], [90, 5], [135, 10], [180, 8], [225, 10], [270, 5], [315, 10], [180, 24], [150, 30], [210, 30], [20, 32], [340, 32], [90, 42], [270, 42], [0, 89]];
  const DEHORS = [[90, 0], [60, 12], [120, 12], [90, 25], [35, 6], [145, 6], [75, -14], [105, -14], [90, 48], [20, 20], [160, 20], [270, 12], [230, 20], [310, 20], [180, 5], [0, 5]]; // une roue seule, vue surtout de l'extérieur (+z)
  function regards(L, centre, r) { return L.map(([a, h]) => { const c = new THREE.OrthographicCamera(-r, r, r, -r, .1, 40), A = a * Math.PI / 180, H = h * Math.PI / 180, d = [Math.cos(A) * Math.cos(H), Math.sin(H), Math.sin(A) * Math.cos(H)]; c.position.set(centre[0] + d[0] * 15, centre[1] + d[1] * 15, centre[2] + d[2] * 15); c.up.set(h > 80 ? 1 : 0, h > 80 ? 0 : 1, 0); c.lookAt(centre[0], centre[1], centre[2]); c.d = d; return c; }); }
  function yeux(o) { return [[0, 0], [0, 38], [0, -38], [0, 80], [0, -80], [-24, 0], [-24, 45], [-24, -45], [-50, 0], [18, 0], [18, 60], [18, -60], [-10, 118], [-10, -118], [-55, 60], [-55, -60]].map(([h, a]) => { const c = new THREE.PerspectiveCamera(58, 1, .05, 30), A = a * Math.PI / 180, H = h * Math.PI / 180; c.position.set(...o); c.lookAt(o[0] + Math.cos(A) * Math.cos(H), o[1] + Math.sin(H), o[2] + Math.sin(A) * Math.cos(H)); return c; }); }

  /* Trie les triangles d'une géométrie : ne garde que ceux qui se voient (et leurs voisins), et range l'occlusion dans un attribut `ao`.
     vus : pixels par triangle ; cams + px : pour le nombre de pixels attendus (sans quoi, pas d'occlusion) */
  function* trier(g, vus, cams, px) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array, n = P.length / 3, nt = I.length / 3, cases = new Map(), de = new Int32Array(n); let nc = 0;
    for (let i = 0; i < n; i++) { if (!(i & 4095) && souffle()) yield; const k = ((Math.round(P[i * 3] / 8e-4) + 65536) * 131072 + Math.round(P[i * 3 + 1] / 8e-4) + 65536) * 65536 + Math.round(P[i * 3 + 2] / 8e-4) + 32768; let c = cases.get(k); if (c === undefined) cases.set(k, c = nc++); de[i] = c; }
    const vif = new Uint8Array(nc), num = new Float32Array(n), den = new Float32Array(n);
    for (let t = 0; t < nt; t++) { if (!(t & 4095) && souffle()) yield; 
      const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], v = vus[t]; if (v) vif[de[a]] = vif[de[b]] = vif[de[c]] = 1; if (!cams) continue;
      const A = a * 3, B = b * 3, D = c * 3, x1 = P[B] - P[A], y1 = P[B + 1] - P[A + 1], z1 = P[B + 2] - P[A + 2], x2 = P[D] - P[A], y2 = P[D + 1] - P[A + 1], z2 = P[D + 2] - P[A + 2], x = (y1 * z2 - z1 * y2) / 2, y = (z1 * x2 - x1 * z2) / 2, z = (x1 * y2 - y1 * x2) / 2; let e = 0; for (const { d } of cams) e += Math.max(0, x * d[0] + y * d[1] + z * d[2]); e *= px; for (const i of [a, b, c]) { num[i] += v; den[i] += e; }
    }
    const garde = new Uint8Array(nt), K = []; for (let t = 0; t < nt; t++) if (vus[t] || (vif[de[I[t * 3]]] + vif[de[I[t * 3 + 1]]] + vif[de[I[t * 3 + 2]]] > 1)) { garde[t] = 1; K.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); }
    const r = new THREE.BufferGeometry(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]); r.setIndex(K);
    if (cams) { // adoucie entre sommets confondus de même orientation
      const tete = new Int32Array(nc).fill(-1), suite = new Int32Array(n); for (let i = 0; i < n; i++) { if (!(i & 4095) && souffle()) yield; suite[i] = tete[de[i]]; tete[de[i]] = i; }
      const ao = new Float32Array(n); for (let i = 0; i < n; i++) { if (!(i & 4095) && souffle()) yield; let u = 0, d = 0; for (let j = tete[de[i]]; j >= 0; j = suite[j]) if (N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] > .6) { u += num[j]; d += den[j]; } ao[i] = d > .3 ? Math.min(1, u / d) : .6; } r.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    } else r.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); return r;
  }
  // Sépare les triangles selon f(triangle)
  function partager(g, f) { const A = [], B = [], I = g.index.array; for (let t = 0; t < I.length; t += 3) (f(t / 3) ? A : B).push(I[t], I[t + 1], I[t + 2]); return [A, B].map(L => { const r = new THREE.BufferGeometry(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]); r.setIndex(L); return r; }); }

  /* Écriture finale, compacte : normales et couleurs sur 8 bits */
  function* ecrire(L, th) {
    if (souffle()) yield; const g = joindre(L); if (!g) return null; if (souffle()) yield; const A = g.attributes, n = A.position.count, vus = new Int32Array(n).fill(-1), src = [], I = g.index.array, J = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { let v = vus[I[i]]; if (v < 0) { v = vus[I[i]] = src.length; src.push(I[i]); } J[i] = v; } // sommets utiles seulement
    const m = src.length, r = new THREE.InstancedBufferGeometry(), pos = new Float32Array(m * 3), nor = new Int8Array(m * 4), tei = new Uint8Array(m * 4), aux = new Uint8Array(m * 4), os = new Uint8Array(m * 4), lim = new Float32Array(m * 4), uv = new Float32Array(m * 2), b = v => Math.max(0, Math.min(255, Math.round(v))); let bouge = false;
    for (let k = 0; k < m; k++) { if (!(k & 4095) && souffle()) yield; const i = src[k];
      for (let j = 0; j < 3; j++) { pos[k * 3 + j] = A.position.array[i * 3 + j]; nor[k * 4 + j] = Math.round(A.normal.array[i * 3 + j] * 127); tei[k * 4 + j] = b(Math.sqrt(A.color.array[i * 3 + j]) * 255); }
      tei[k * 4 + 3] = b((A.ao ? A.ao.array[i] : 1) * 255); const X = A.aux.array, O = A.os.array, i4 = i * 4, k4 = k * 4; aux[k4] = b(X[i4] * 16); aux[k4 + 1] = b(X[i4 + 1]); aux[k4 + 2] = b(X[i4 + 2] * 255); aux[k4 + 3] = b(X[i4 + 3] * 255); os[k4] = O[i4]; os[k4 + 1] = O[i4 + 1]; os[k4 + 2] = b(O[i4 + 2] * 255); os[k4 + 3] = O[i4 + 3];
      for (let j = 0; j < 4; j++) if (lim[k4 + j] = A.lim.array[i4 + j]) bouge = true; uv[k * 2] = A.uv.array[i * 2]; uv[k * 2 + 1] = A.uv.array[i * 2 + 1]; }
    const pose = (k, a) => r.setAttribute(k, a); pose('position', new THREE.BufferAttribute(pos, 3)); pose('normal', new THREE.BufferAttribute(nor, 4, true)); pose('teint', new THREE.BufferAttribute(tei, 4, true)); pose('aux', new THREE.BufferAttribute(aux, 4)); pose('os', new THREE.BufferAttribute(os, 4)); pose('lim', new THREE.BufferAttribute(lim, 4)); if (th === 'tokyo') pose('uv', new THREE.BufferAttribute(uv, 2));
    r.setIndex(new THREE.BufferAttribute(m > 65535 ? J : new Uint16Array(J), 1)); return r;
  }
  const tris = g => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;

  /* ---------- niveaux de détail d'un modèle ---------- */
  function* preparer(R, th, q) { // une seule fois par modèle : pièces triées, encore détaillées
    // Cars.net n'est levé que pendant une tranche : un chargement annulé ou mené en parallèle ne doit pas voir ce drapeau
    const f = Cars.hd[th], pas = f.etapes ? f.etapes() : { next: () => ({ done: true, value: f() }) }, verre = [], corps = [], tete = []; let d, retour;
    for (;;) { let e; Cars.net = true; try { e = pas.next(retour); } finally { Cars.net = false; } if (e.done) { d = e.value; break; } retour = yield e.value; }
    for (const [, m] of d.body) if (typeof m !== 'string' && !creer.livrees[th]) creer.livrees[th] = m.userData.livree ? { uDeco: m.userData.livree.uDeco } : { uPeau: { value: m.map }, uFini: { value: m.roughnessMap } };
    for (const q of d.body) { const [, m, o = {}] = q; if (m === 'lens') continue; if (souffle()) yield; if (/^glass/.test(m)) verre.push(lire(q, th, 0)); else (o.head ? tete : corps).push(lire(q, th, 0)); }
    if (souffle()) yield; const G = joindre([...corps, ...tete]); if (souffle()) yield; const V = verre.length ? yield* dehorsVers(joindre(verre)) : null, nG = tris(G), nTete = tete.reduce((s, g) => s + tris(g), 0), tout = V ? joindre([G, V]) : G, r = 2.55, C = [0, .62, 0], px = (TUILE / (2 * r)) ** 2;
    const cams = regards(AUTOUR, C, r), nu = yield* photographier(R, tout, cams, V && (t => t >= nG)), vitre = V ? yield* photographier(R, tout, cams) : nu; // sans les vitres, puis avec
    if (souffle()) yield; const dehors = Uint8Array.from({ length: nG }, (_, t) => vitre[t] > 0 ? 1 : 0), garde = yield* trier(G, nu, cams, px); // les triangles gardés, dans le même ordre
    // à travers la vitre = dedans. Un voisin d'un triangle extérieur reste dehors.
    const rang = new Int32Array(nG).fill(-1); { const I = G.index.array, K = garde.index.array; let k = 0; for (let t = 0; t < nG && k * 3 < K.length; t++) if (I[t * 3] === K[k * 3] && I[t * 3 + 1] === K[k * 3 + 1] && I[t * 3 + 2] === K[k * 3 + 2]) rang[k++] = t; }
    if (souffle()) yield; const PG = G.attributes.position.array, IG = garde.index.array, [ext, int] = partager(garde, t => dehors[rang[t]] || !V || Math.abs(PG[IG[t * 3] * 3]) > 1.55 || PG[IG[t * 3] * 3 + 1] < .32);
    if (souffle()) yield; const roue = L => { const g = joindre(L.map(q => lire(q, th, 0))), w = d.r * 1.12, c = regards(DEHORS, [0, 0, 0], w); return { g, c, w }; }, W = roue(d.wheel), H = d.hub && d.hub.length ? joindre(d.hub.map(q => lire(q, th, 0))) : null, RW = joindre(H ? [W.g, H] : [W.g]), nW = tris(W.g), vw = yield* photographier(R, RW, W.c), tw = yield* trier(RW, vw, W.c, (TUILE / (2 * W.w)) ** 2);
    // séparer la roue (qui tourne) de l'étrier (fixe), et le pneu du reste
    const fin = W.g.attributes.position.count, idx = tw.index.array, [roues, moyeu] = partager(tw, t => idx[t * 3] < fin), ir = roues.index.array, X = roues.attributes.aux.array, [pneu, jante] = partager(roues, t => Math.round(X[ir[t * 3] * 4 + 1]) === 6);
    if (souffle()) yield; const seul = L => joindre(L.map(q => lire(q, th, 0)));
    if (souple()) yield; const ailes = Garage.ailerons(d, false); if (souple()) yield; const XF = G.attributes.aux.array, IE = ext.index.array, [feux, tole] = partager(ext, t => { const k = XF[IE[t * 3] * 4 + 1]; return k > 23.5 && k < 25.5 || k > 4.5 && k < 5.5; }); // les feux à part : ils ne doivent jamais fondre avec la tôle
    if (souffle()) yield; const trie = function* (g, t) { const e = yield* epurer(g, t); if (souffle()) yield; return e; }, S = { d, th, feux: tris(feux) ? feux : null, etoile: etoile(jante, pneu) };
    const nue = sansPlaques(tole, th); if (nue.plaques) S.plaques = nue.plaques;
    S.ext = yield* trie(nue.tole, th === 'stade' ? .07 : [.14, .1][q]); S.int = V ? yield* trie(int, .09) : null; S.verre = V; S.moyeu = H ? yield* trie(moyeu, .04) : null; S.pneu = pneu; S.jante = yield* trie(jante, .03); S.volant = d.steer ? yield* trie(un(seul(d.steer.parts)), .04) : null;
    S.ailes = []; for (const k of AILES) S.ailes.push(ailes[k] ? yield* trie(un(lire([ailes[k], 'verni'], th, 0)), .05) : null);
    S.pont = d.ponts ? seul(d.ponts) : null; S.liens = (d.liens || []).map(q => seul(q.parts)); S.corps = G; S.nTete = nTete;
    return S;
  }
  /* Plaques : la tôle emboutie est retirée du modèle (simplifiée avec la carrosserie, elle s'ébréchait) et remplacée par un rectangle propre,
     juste devant. Le texte est peint par la matière. */
  function sansPlaques(g, th) {
    const F = FICHES[th].plaque; if (!F) return { tole: g }; const A = g.attributes, P = A.position.array, C = A.color.array, X = A.aux.array, I = g.index.array, xs = [0, 0]; let modele = [-1, -1];
    const [, tole] = partager(g, t => { let s = -1; for (let k = 0; k < 3; k++) { const i = I[t * 3 + k], x = P[i * 3], j = x > 0 ? 0 : 1, [y, z, l, h] = F[3 + j]; if (Math.abs(x) < 1.7 || Math.abs(P[i * 3 + 2] - z) > l + .004 || Math.abs(P[i * 3 + 1] - y) > h + .004) return false; s = j; } const i = I[t * 3], c = i * 3; if (Math.round(X[i * 4 + 1]) !== 0 || Math.abs(xs[s] || P[c]) > 9) return false; const clair = C[c] + C[c + 1] + C[c + 2] > .9; if (clair) { if (Math.abs(P[c]) > Math.abs(xs[s])) xs[s] = P[c]; modele[s] = i; } return clair; });
    const L = []; for (let s = 0; s < 2; s++) { const i0 = modele[s]; if (i0 < 0) continue; const [y, z, l, h] = F[3 + s], d = s ? -1 : 1, x = xs[s] + d * .006, r = new THREE.BufferGeometry(), pos = [], nor = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y + b * h, z - d * a * l); nor.push(d, 0, 0); }
      r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); for (const k of ['color', 'aux', 'os', 'lim', 'uv']) { const t = A[k].itemSize, a = new Float32Array(4 * t); for (let i = 0; i < 4; i++) for (let j = 0; j < t; j++) a[i * t + j] = A[k].array[i0 * t + j]; r.setAttribute(k, new THREE.BufferAttribute(a, t)); } r.setIndex(new THREE.BufferAttribute(Uint32Array.of(0, 1, 2, 0, 2, 3), 1)); L.push(un(r)); }
    return { tole, plaques: L };
  }
  const un = g => { if (!g.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i), 1)); if (!g.attributes.ao) g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); return g; };
  // Les vitres regardent vers l'extérieur, quel que soit le sens où le modèle les a tournées
  function* dehorsVers(g) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index ? g.index.array : Uint32Array.from({ length: P.length / 3 }, (_, i) => i), hors = (i, x, y, z) => x * P[i * 3] + y * (P[i * 3 + 1] - .3) + z * P[i * 3 + 2];
    for (let i = 0; i < I.length; i += 3) { if (!(i % 12288) && souffle()) yield; const a = I[i], b = I[i + 1], c = I[i + 2], d = (i, j, k) => P[i * 3 + k] - P[j * 3 + k], ux = d(b, a, 0), uy = d(b, a, 1), uz = d(b, a, 2), vx = d(c, a, 0), vy = d(c, a, 1), vz = d(c, a, 2); if (hors(a, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 0) { I[i + 1] = c; I[i + 2] = b; } }
    for (let i = 0; i < P.length / 3; i++) if (hors(i, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) < 0) for (let k = 0; k < 3; k++) N[i * 3 + k] *= -1; g.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1)); return g;
  }
  // Ne garde que les sommets utilisés
  function* tasser(g) {
    const n = g.attributes.position.count, vus = new Int32Array(n).fill(-1), src = [], I = g.index.array, J = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { let v = vus[I[i]]; if (v < 0) { v = vus[I[i]] = src.length; src.push(I[i]); } J[i] = v; }
    const r = new THREE.BufferGeometry(); for (const k in g.attributes) { const A = g.attributes[k], t = A.itemSize, a = new Float32Array(src.length * t); for (let i = 0; i < src.length; i++) for (let j = 0; j < t; j++) a[i * t + j] = A.array[src[i] * t + j]; r.setAttribute(k, new THREE.BufferAttribute(a, t)); } r.setIndex(new THREE.BufferAttribute(J, 1)); return r;
  }
  // Retire les morceaux isolés plus petits que `taille` mètres (vis, lettres en relief) : simplifiés, ils ne seraient plus que des miettes
  function* epurer(g, taille) {
    const P = g.attributes.position.array, X = g.attributes.aux.array, I = g.index.array, n = P.length / 3, cases = new Map(), de = new Int32Array(n), pere = []; for (let i = 0; i < n; i++) { if (!(i & 4095) && souffle()) yield; const k = ((Math.round(P[i * 3] / 8e-4) + 65536) * 131072 + Math.round(P[i * 3 + 1] / 8e-4) + 65536) * 65536 + Math.round(P[i * 3 + 2] / 8e-4) + 32768; let c = cases.get(k); if (c === undefined) { cases.set(k, c = pere.length); pere.push(c); } de[i] = c; }
    const rac = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; }; for (let i = 0; i < I.length; i += 3) { if (!(i % 12288) && souffle()) yield; const a = rac(de[I[i]]), b = rac(de[I[i + 1]]); if (a !== b) pere[b] = a; const c = rac(de[I[i + 2]]); if (c !== a) pere[c] = a; }
    const B = new Float32Array(pere.length * 6).fill(1e9), lampe = new Uint8Array(pere.length); for (const i of I) { const r = rac(de[i]), o = r * 6; for (let j = 0; j < 3; j++) { const v = P[i * 3 + j]; B[o + j] = Math.min(B[o + j], v); B[o + 3 + j] = Math.min(B[o + 3 + j], -v); } const k = X[i * 4 + 1]; if (k > 23.5 && k < 25.5 || k > 7.5 && k < 9.5) lampe[r] = 1; }
    const K = []; for (let i = 0; i < I.length; i += 3) { if (!(i % 12288) && souffle()) yield; const r = rac(de[I[i]]), o = r * 6; if (lampe[r] || Math.hypot(B[o] + B[o + 3], B[o + 1] + B[o + 4], B[o + 2] + B[o + 5]) > taille) K.push(I[i], I[i + 1], I[i + 2]); } g.setIndex(K); return g;
  }
  /* Simplification en chaîne : chaque niveau part du précédent. Pure : tourne dans l'atelier (decor/kit.js) pendant que le décor se construit.
     travaux : [[géométrie, [budgets, du plus fin au plus grossier], tolérance]] ; 0 = pas de version */
  const fonte = fondre => travaux => travaux.map(([g, B, tol]) => B.map(b => { if (!g || !b) return null; return g = fondre(g, b, tol); }));
  if (typeof Decor !== 'undefined' && Decor.noyau) Decor.noyau('fonte', () => `(${fonte})(${Garage.fondre})`);
  const osDe = (g, os, aile = 0) => { if (!g) return null; const r = new THREE.BufferGeometry(), n = g.attributes.position.count, O = g.attributes.os.array.slice(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]); for (let i = 0; i < n; i++) { O[i * 4] = os; if (aile) O[i * 4 + 1] = aile; } r.setAttribute('os', new THREE.BufferAttribute(O, 4)); r.setIndex(g.index); return r; };
  /* Pneu : profil relevé sur le modèle détaillé, retourné régulièrement. Rond parfait, bien moins de triangles que n'importe quelle simplification */
  function pneuRond(g, seg, niv) {
    const P = g.attributes.position.array, A = g.attributes; let r1 = 0, r0 = 9, z0 = 9, z1 = -9; for (const i of g.index.array) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], r = Math.hypot(x, y); r1 = Math.max(r1, r); r0 = Math.min(r0, r); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const e = r1 - r0, prof = niv > 1 ? [[r0 + .004, z1 * .93], [r0 + e * .22, z1 * .995], [r0 + e * .62, z1], [r1 - e * .13, z1 * .93], [r1, z1 * .76], [r1, z0 * .76], [r1 - e * .16, z0 * .95], [r0 + e * .3, z0]] : [[r0 + .004, z1 * .94], [r0 + e * .5, z1], [r1 - e * .08, z1 * .88], [r1, z0 * .8], [r0 + e * .3, z0]];
    const L = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), seg); L.rotateX(Math.PI / 2); { // face vers l'extérieur
      const p = L.attributes.position, q = L.index.array; for (let i = 0; i < q.length; i += 3) { const a = q[i], b = q[i + 1], c = q[i + 2], U = new THREE.Vector3().fromBufferAttribute(p, a), V = new THREE.Vector3().fromBufferAttribute(p, b).sub(U), T = new THREE.Vector3().fromBufferAttribute(p, c).sub(U), n = V.cross(T), rr = (r0 + r1) / 2 - .02, h = Math.hypot(U.x, U.y) || 1, s = n.x * U.x * (1 - rr / h) + n.y * U.y * (1 - rr / h) + n.z * U.z; if (s < 0) { q[i + 1] = c; q[i + 2] = b; } } L.computeVertexNormals(); }
    // raccord des normales au tour complet
    const N = L.attributes.normal, k = prof.length; for (let j = 0; j < k; j++) { const a = j, b = seg * k + j; const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
    let i0 = g.index.array[0]; for (const i of g.index.array) if (Math.max(A.color.array[i * 3], A.color.array[i * 3 + 1]) > .001) { i0 = i; break; } const n = L.attributes.position.count, r = new THREE.BufferGeometry(); r.setAttribute('position', L.attributes.position); r.setAttribute('normal', L.attributes.normal); for (const nom of ['color', 'aux', 'os', 'lim', 'uv']) { const t = A[nom].itemSize, s = A[nom].array, a = new Float32Array(n * t); for (let i = 0; i < n; i++) for (let j = 0; j < t; j++) a[i * t + j] = s[i0 * t + j]; r.setAttribute(nom, new THREE.BufferAttribute(a, t)); }
    r.setIndex(L.index); return un(r);
  }
  // Jante vue de loin : fond sombre et dix branches, 40 triangles
  function etoile(jante, pneu) {
    const I = jante.index.array, A = jante.attributes, P = A.position.array, Q = pneu.attributes.position.array; let r0 = 9, z1 = 0, i0 = I[0], clair = -1; for (const i of pneu.index.array) { r0 = Math.min(r0, Math.hypot(Q[i * 3], Q[i * 3 + 1])); z1 = Math.max(z1, Q[i * 3 + 2]); }
    const compte = new Map(); for (const i of I) if (P[i * 3 + 2] > 0) { const c = A.color.array, k = Math.round(A.aux.array[i * 4 + 1]) * 1e3 + Math.round((c[i * 3] + c[i * 3 + 1] + c[i * 3 + 2]) * 30), n = (compte.get(k) || 0) + 1; compte.set(k, n); if (n > clair) { clair = n; i0 = i; } }
    const pos = [], nor = [], K = [], fond = [], v = (r, a, z, f, n) => { pos.push(r * Math.cos(a), r * Math.sin(a), z); nor.push(n * Math.cos(a), n * Math.sin(a), Math.sqrt(1 - n * n)); fond.push(f); return fond.length - 1; }, N = 20, c = v(0, 0, z1 * .3, 1, 0); r0 += .012;
    for (let i = 0; i < N; i++) { const p = Math.PI * 2 / N, a = v(r0, i * p, z1 * .3, 1, .1), b = v(r0, i * p + p, z1 * .3, 1, .1); K.push(c, a, b); }
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, w = .15, m = v(.02, a - 1.4, z1 * .72, 0, .3), n = v(r0, a + w * .6, z1 * .62, 0, .35); K.push(m, v(r0, a - w * .6, z1 * .62, 0, .35), n, m, n, v(.02, a + 1.4, z1 * .72, 0, .3)); }
    const r = new THREE.BufferGeometry(), n = fond.length; r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); for (const nom of ['color', 'aux', 'os', 'lim', 'uv']) { const t = A[nom].itemSize, s = A[nom].array, a = new Float32Array(n * t); for (let i = 0; i < n; i++) for (let j = 0; j < t; j++) a[i * t + j] = s[i0 * t + j] * (nom === 'color' && fond[i] ? .04 : 1); r.setAttribute(nom, new THREE.BufferAttribute(a, t)); } r.setIndex(new THREE.BufferAttribute(Uint32Array.from(K), 1)); return un(r);
  }
  const PRES = 0, MOYEN = 1, LOIN = 2, NOMS = ['pres', 'moyen', 'loin'];
  // Tout ce qu'il y a à simplifier pour une voiture ; noms : niveaux voulus
  function* travaux(S, noms, q) {
    const b = k => noms.map(n => BUDGET[n][k][q]), J = {}, met = function* (nom, g, B, tol = .06) { if (souffle()) yield; if (g && Math.max(...B)) J[nom] = [yield* tasser(un(g)), B, tol]; }, tp = noms.map(n => tris(pneuDe(S, n, q)));
    yield* met('ext', S.ext, b('corps').map((v, i) => noms[i] === 'loin' && S.th === 'stade' ? v * 1.35 | 0 : noms[i] === 'pres' && S.th === 'boue' ? v * .84 | 0 : v)); yield* met('feux', S.feux, b('feux'), .02); yield* met('int', S.int, b('dedans')); if (S.verre) { const P = S.verre.attributes.position.array, I = S.verre.index.array, [vitres, optiques] = partager(S.verre, t => { const x = P[I[t * 3] * 3]; return x < 1.35 && (x > -1.6 || P[I[t * 3] * 3 + 1] > .82); }); yield* met('verre', vitres, b('verre')); if (tris(optiques) && b('dedans')[0]) yield* met('optiques', optiques, [90, 0, 0]); } // devant les phares, le verre ne reste que s'il est transparent
    yield* met('jante', S.jante, b('roue').map((v, i) => Math.max(S.th === 'boue' ? [300, 100, 24][i] || 60 : 24, v - tp[i])), .02); yield* met('moyeu', S.moyeu, b('moyeu'), .03); yield* met('volant', S.volant, b('volant'));
    for (let i = 0; i < S.ailes.length; i++) yield* met('aile' + i, S.ailes[i], b('aile').map(v => S.th === 'boue' ? v * 1.6 | 0 : v)); yield* met('pont', S.pont, b('pont')); for (let i = 0; i < S.liens.length; i++) yield* met('lien' + i, S.liens[i], b('lien')); return J;
  }
  // Crampons du tout-terrain : deux rangées de blocs en quinconce, un dessus et deux flancs chacun
  function crampons(g, n) {
    const A = g.attributes, P = A.position.array, H = P.length / 3; let r = 0, z = 0; for (let i = 0; i < H; i++) { r = Math.max(r, Math.hypot(P[i * 3], P[i * 3 + 1])); z = Math.max(z, Math.abs(P[i * 3 + 2])); }
    const pos = [], nor = [], pas = Math.PI * 2 / n, pt = (a, d, w) => [d * Math.cos(a), d * Math.sin(a), w], face = (a, b, c, d, dehors) => { const u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]); let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...N) || 1, s = N[0] * dehors[0] + N[1] * dehors[1] + N[2] * dehors[2] < 0 ? -1 : 1; N = N.map(q => q * s / l); for (const q of s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { pos.push(...q); nor.push(...N); } };
    for (let i = 0; i < n; i++) for (const c of [1, -1]) { const a0 = (i + (c > 0 ? 0 : .5)) * pas, a1 = a0 + pas * .52, R1 = r + .012, w0 = c * z * .1, w1 = c * z * .93, b = pas * .16 * c, m = [Math.cos(a0 + pas * .26), Math.sin(a0 + pas * .26), 0], A0 = pt(a0, R1, w0), A1 = pt(a1, R1, w0), B0 = pt(a0 + b, R1 - .008, w1), B1 = pt(a1 + b, R1 - .008, w1), D0 = pt(a0 + b, r * .87, w1), D1 = pt(a1 + b, r * .87, w1), a0b = pt(a0, r - .03, w0), b0b = pt(a0 + b, r - .05, w1), a1b = pt(a1, r - .03, w0), b1b = pt(a1 + b, r - .05, w1), t = [-m[1], m[0], 0];
      face(A0, A1, B1, B0, m); face(B0, B1, D1, D0, [0, 0, c]); face(A0, B0, b0b, a0b, t.map(v => -v)); face(A1, B1, b1b, a1b, t); }
    const N0 = H, N1 = pos.length / 3, o = new THREE.BufferGeometry(); for (const k in A) { const t = A[k].itemSize, a = new Float32Array((N0 + N1) * t); a.set(A[k].array); for (let i = 0; i < N1; i++) for (let j = 0; j < t; j++) a[(N0 + i) * t + j] = k === 'position' ? pos[i * 3 + j] : k === 'normal' ? nor[i * 3 + j] : k === 'color' ? A[k].array[j] * 1.5 : A[k].array[j]; o.setAttribute(k, new THREE.BufferAttribute(a, t)); }
    const I = new Uint32Array(g.index.count + N1); I.set(g.index.array); for (let i = 0; i < N1; i++) I[g.index.count + i] = N0 + i; o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
  }
  const pneuDe = (S, nom, q) => { const k = nom + q, P = S.pneus || (S.pneus = {}); return P[k] || (P[k] = (S.th === 'boue' && nom === 'pres' ? g => crampons(g, [14, 18][q]) : g => g)(pneuRond(S.pneu, nom === 'pres' ? [18, 26][q] : nom === 'moyen' ? [14, 16][q] : 10, nom === 'pres' ? 2 : 1))); };
  // Assemble un niveau : g(nom) rend la pièce simplifiée
  function* niveau(S, nom, q, g) {
    const L = [], { d, th } = S, cabine = nom === 'cabine', opaque = cabine || !BUDGET[nom].dedans[q]; // vitres pleines quand on ne dessine pas l'intérieur
    L.push(g('ext'), g('feux'), g('int'), ...(cabine ? [] : S.plaques || [])); const verre = cabine ? null : g('verre'); const optiques = cabine ? null : g('optiques'); if (opaque && verre) L.push(verre); const pneu = pneuDe(S, nom, q), jante = nom === 'loin' || nom === 'moyen' && th === 'stade' ? S.etoile : g('jante'), my = g('moyeu');
    for (let k = 0; k < 4; k++) { L.push(osDe(pneu, OS.roue + k), osDe(jante, OS.roue + k)); if (my) L.push(osDe(my, OS.moyeu + k)); }
    L.push(osDe(g('volant'), OS.volant)); S.ailes.forEach((_, i) => L.push(osDe(g('aile' + i), 0, i + 1)));
    for (let k = 0; k < 2; k++) L.push(osDe(g('pont'), OS.pont + k)); let o = OS.lien; (d.liens || []).forEach((q2, i) => { for (let k = 0; k < q2.pts.length; k++, o++) L.push(osDe(g('lien' + i), o)); });
    return { opaque: yield* ecrire(L, th), verre: !opaque && verre ? yield* ecrire([verre, optiques], th) : null };
  }
  // Vue intérieure : ce que voit l'œil du pilote
  function* cabine(R, S, q) { // rend [travaux de simplification, assemblage]
    const g = S.corps, sans = tris(g) - S.nTete, vus = yield* photographier(R, g, yeux(S.d.eye), t => t >= sans), tout = yield* trier(g, vus), X = tout.attributes.aux.array, J0 = tout.index.array, t = partager(tout, k => Math.round(X[J0[k * 3] * 4 + 1]) !== 27)[0], P = t.attributes.position.array, I = t.index.array, o = S.d.eye;
    if (souffle()) yield; const [int, ext] = partager(t, k => { const v = I[k * 3] * 3; return Math.hypot(P[v] - o[0] - .4, (P[v + 1] - o[1]) * 1.2, P[v + 2] * .8) < 1.05; }), C = { ...S, ext, int, verre: null, feux: null, moyeu: null, pont: null, liens: [], corps: null }, J = yield* travaux(C, ['cabine'], q), noms = Object.keys(J);
    return [noms.map(n => J[n]), F => niveau(C, 'cabine', q, n => { const i = noms.indexOf(n); return i < 0 ? null : F[i][0]; })];
  }

  /* ================= Matière unique ================= */
  const TETE_VS = th => `attribute vec4 teint,aux,os,lim,iAcc,iSty,iEtat,iFeu,iSale,iTei,iJan;uniform highp sampler2D tOs;uniform float uT;
    varying vec3 gPos,gNor,gTeinte,gNeon;varying vec4 gAcc,gSty,gSal,vAux,vTe,gEtat,gFeu,gJan,gLim;varying vec3 gInfo;${th === 'tokyo' ? 'varying vec2 gUv;' : ''}
    vec3 gDepaq(float f){if(f<0.)return vec3(0.);vec3 c=vec3(floor(f/65536.),mod(floor(f/256.),256.),mod(f,256.))/255.;return c*c;}
    vec4 osL(int b,int l){return texelFetch(tOs,ivec2(b*3+l,int(iAcc.w+.5)),0);}
    `;
  const DEBUT_VS = th => `vec3 transformed=position;${Garage.GLSL.AILE_MOBILE}
    int bo=int(os.x+.5);vec4 o0=osL(bo,0),o1=osL(bo,1),o2=osL(bo,2);if(os.y>.5&&abs(os.y-mod(iTei.w,10.))>.5)transformed=vec3(0.,.3,0.);
    gPos=position;gNor=normal;gAcc=iAcc;gSty=iSty;gSal=iSale;if(bo>0&&bo!=9)gSal.x+=2.;gNeon=gDepaq(iFeu.w);gTeinte=iTei.rgb;gEtat=iEtat;gFeu=iFeu;gJan=iJan;gLim=lim;vAux=vec4(aux.x/16.,aux.y,aux.zw/255.);vTe=vec4(teint.rgb*teint.rgb,teint.a);gInfo=vec3(os.z/255.,os.w,floor(iTei.w*.1));${th === 'tokyo' ? 'gUv=uv;' : ''}
    transformed=vec3(dot(o0,vec4(transformed,1.)),dot(o1,vec4(transformed,1.)),dot(o2,vec4(transformed,1.)));`;
  // Livrées à image : monoplace (planche de décors projetée) et coupé de Tokyo (images dépliées)
  const LIVREES = {
    stade: { tete: `uniform sampler2D uDeco;
      vec3 numero(vec2 q,vec2 c,vec2 d,float num){vec2 k=(q-c)/d*.5+.5;vec3 n=texture2D(uDeco,vec2((num+clamp(k.x,.02,.98))/8.,clamp(k.y,.02,.98)*.109)).rgb;return n*step(abs(k.x-.5),.48)*step(abs(k.y-.5),.48);}`,
    code: `{float num=floor(fract(dot(gTeinte,vec3(3.17,5.71,9.13)))*7.99);vec3 nn=normalize(gNor),t=gTeinte,clair=gAcc.rgb;int motif=int(gSty.y+.5);if(motif>0&&vAux.x<1.5)t=gDecor(t);
      if(vAux.x>.5&&vAux.x<1.5){vec3 d;float f=nn.z<0.?-1.:1.;bool haut=nn.y>.62&&vAux.x<1.1;if(haut)d=texture2D(uDeco,vec2(.5+gPos.x*PXU,1.-(1424.+gPos.z*PXM.)/2048.)).rgb;else d=texture2D(uDeco,vec2(.5+f*gPos.x*PXU,1.-((f>0.?500.:1012.)-gPos.y*PXM.)/2048.)).rgb;
        float ok=step(-.82,nn.y)*step(abs(nn.x),gPos.x>2.2?2.:.86);
        if(motif==0){vec3 n=haut?numero(vec2(-gPos.z,-gPos.x),vec2(0.,-1.86),vec2(.085,.085),num):max(numero(vec2(f*gPos.x,gPos.y),vec2(f*-2.1,.87),vec2(.17,.13),num),numero(vec2(f*gPos.x,gPos.y),vec2(f*-.8,.9),vec2(.14,.12),num));
          if(max(n.r,n.g)>.02)d=mix(d,vec3(n.r,n.g,0.),max(n.r,n.g));d*=ok;t=mix(t,t*.16,d.b);t=mix(t,clair,d.r);t=mix(t,vec3(.008),d.g);}else t*=1.-.85*ok*smoothstep(.45,.7,min(d.r,d.g));}
      if(vAux.x>1.5){vec3 h=gPos-vec3(-.13,.95,0.);float a=h.y+.35*h.x,b=abs(h.z),w=.0012,bl=smoothstep(w,-w,abs(b-.045-.12*max(0.,-h.x))-.013),no=smoothstep(w,-w,abs(a+.035)-.02),b2=smoothstep(w,-w,abs(a+.064)-.005);t=mix(t,vec3(.01),no);t=mix(t,clair,max(bl*(1.-no),b2));}
      diffuseColor.rgb=t*vTe.rgb;gM=1.;}` },
    tokyo: { tete: 'uniform sampler2D uPeau,uFini;', code: `if(gSty.y<.5){vec4 gT=texture2D(uFini,gUv),k=texture2D(uPeau,gUv);k.rgb*=k.rgb;float ac=smoothstep(.45,.9,gT.b);diffuseColor.rgb=k.rgb*mix(vec3(1.),gTeinte,gT.r);diffuseColor.rgb=mix(diffuseColor.rgb,gAcc.rgb,ac);gM=max(gT.r,ac);gA=step(.5,ac);if(gM<.5){rugo=gT.g;meta=gT.b;}}
      else{diffuseColor.rgb=gDecor(gTeinte);gM=1.;}` },
  };
  /* Mesures de chaque voiture, pour ce que la matière dessine elle-même sur téléphone :
     plaques [texte, encre, fond, [avant : y, z, demi-largeur, demi-hauteur], [arrière : pareil]] ;
     joints [porte arrière en bas, en haut, porte avant, bas de porte, ceinture, capot x, capot z au fond, capot z au nez] ;
     habitacle [arrière, avant, ceinture, toit], tête du pilote [x, y, z, rayon] ; feux arrière [x, y, z, taille] pour la lueur du frein. */
  const FICHES = {
    stade: { feux: [-2.45, .4, 0, .3] },
    tokyo: { plaque: ['34-12', '#12643a', '#e9edf0', [.5, 0, .165, .0475], [.455, 0, .165, .05]], joints: [-.42, -.503, .765, .25, .9, 1.027, .67, .6], cabine: [-1.35, .8, .92, 1.21], tete: [-.13, 1.02, .36, .13], feux: [-2.24, .683, .58, .5] },
    touge: { plaque: ['24-26', '#0f5a34', '#e9ece8', [.392, 0, .165, .0675], [.705, 0, .165, .0675]], joints: [-.425, -.425, .75, .5, .89, .937, .702, .698], cabine: [-1.3, .6, .91, 1.21], tete: [-.13, 1.03, .36, .115], cheveux: 1, feux: [-2.08, .705, .6, .5] },
    canyon: { plaque: ['GL 808', '#4a1d10', '#f0c26a', [.492, 0, .15, .0425], [.47, 0, .165, .0525]], joints: [-.57, -.638, .602, .25, .92, .768, .7, .64], cabine: [-1.45, .52, .94, 1.21], tete: [-.3, 1.02, .37, .13], feux: [-2.36, .77, .5, .62] },
    boue: { plaque: ['GL 4X4', '#15181c', '#eceade', [.655, -.42, .13, .04], [.605, -.28, .14, .045]], joints: [-.5, -.5, .62, .545, 1.05, .745, .635, .635], cabine: [-1.95, .55, 1.07, 1.6], tete: [-.12, 1.36, .36, .14], feux: [-2.1, .86, .7, .4] },
  };
  // Une plaque par monde, écrite une fois dans une petite image avec ses réductions : nette de près, propre de loin
  const plaques = {};
  function plaqueImage(th) {
    if (plaques[th]) return plaques[th]; const c = document.createElement('canvas'), g = c.getContext('2d'), P = FICHES[th].plaque; c.width = 256; c.height = 128; const t = plaques[th] = new THREE.CanvasTexture(c); t.anisotropy = 4; if (!P) return t;
    const peindre = () => { g.fillStyle = P[2]; g.fillRect(0, 0, 256, 128); g.strokeStyle = g.fillStyle = P[1]; g.lineWidth = 5; g.strokeRect(7, 7, 242, 114); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 92px "Saira Condensed","Arial Narrow","DejaVu Sans Condensed",sans-serif'; g.save(); g.translate(128, 78); g.scale(Math.min(1.25, 214 / g.measureText(P[0]).width), .92); g.fillText(P[0], 0, 0); g.restore(); g.font = '700 22px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('GHOSTLINE', 128, 25); t.needsUpdate = true; };
    peindre(); if (document.fonts) document.fonts.load('800 92px "Saira Condensed"', '0').then(f => { if (f.length) peindre(); }).catch(() => {}); return t;
  }
  // Joints de tôle : traits de 6 mm, toujours lissés, qui pâlissent quand ils deviennent plus fins qu'un point de l'écran
  const JOINTS = th => { const J = FICHES[th].joints, f = v => v.toFixed(4); return J ? `if(gM>.5&&gA<1.5&&gSal.x<2.){vec3 jn=abs(normalize(gNor));vec2 jp=max(gFw.xy,vec2(1e-4));float jz=max(gFw.z,1e-4),jd=0.;
      if(jn.z>.45&&gPos.y<${f(J[4])}&&gPos.y>${f(J[3] - .004)}){float xa=mix(${f(J[0])},${f(J[1])},smoothstep(${f(J[3])},.5,gPos.y));float w=max(jp.x,.006);jd=max(1.-smoothstep(.5,1.,abs(gPos.x-xa)/w),1.-smoothstep(.5,1.,abs(gPos.x-${f(J[2])})/w))*min(1.,.006/jp.x);
        if(gPos.x>xa&&gPos.x<${f(J[2])}){float v=max(jp.y,.006);jd=max(jd,(1.-smoothstep(.5,1.,abs(gPos.y-${f(J[3])})/v))*min(1.,.006/jp.y));}}
      if(jn.y>.6&&gPos.x>${f(J[5] - .02)}&&gPos.y<1.2){float zc=mix(${f(J[6])},${f(J[7])},clamp((gPos.x-${f(J[5])})/1.1,0.,1.)),w=max(jz,.006),v=max(jp.x,.006);jd=max(jd,(1.-smoothstep(.5,1.,abs(abs(gPos.z)-zc)/w))*min(1.,.006/jz));if(abs(gPos.z)<zc)jd=max(jd,(1.-smoothstep(.5,1.,abs(gPos.x-${f(J[5])})/v))*min(1.,.006/jp.x));}
      diffuseColor.rgb*=1.-.86*jd;gCoat*=1.-jd;}` : ''; };
  const PLAQUE = th => { const P = FICHES[th].plaque, f = v => v.toFixed(4), v4 = L => `vec4(${L.map(f)})`; return P ? `if(gK==0&&gInfo.x<.01&&abs(gPos.x)>1.7&&dot(vTe.rgb,vec3(.4))>.3){vec4 pl=gPos.x>0.?${v4(P[3])}:${v4(P[4])};vec2 q=vec2((pl.y-gPos.z)*sign(gPos.x),gPos.y-pl.x)/pl.zw;if(max(abs(q.x),abs(q.y))<1.04){diffuseColor.rgb=texture2D(uPlaque,clamp(q*.5+.5,.01,.99)).rgb;diffuseColor.rgb*=diffuseColor.rgb;rugo=.42;meta=0.;if(gGen.y>.5)gLueur=diffuseColor.rgb*.32;}}` : ''; };
  /* Vitres pleines (qualité 0, adversaires) : l'habitacle est calculé le long du regard. Pilote casqué, dossiers, planche de bord,
     et le jour qui passe par la vitre d'en face. */
  const HABITACLE = th => { const C = FICHES[th].cabine, t = FICHES[th].tete, f = v => v.toFixed(4); return C ? `if(gK==26&&gPos.y>${f(C[2] - .09)}){
      int li=int(gAcc.w+.5);vec4 a0=texelFetch(tOs,ivec2(0,li),0),a1=texelFetch(tOs,ivec2(1,li),0),a2=texelFetch(tOs,ivec2(2,li),0);vec3 dc=cameraPosition-vec3(a0.w,a1.w,a2.w),oe=vec3(dot(vec3(a0.x,a1.x,a2.x),dc),dot(vec3(a0.y,a1.y,a2.y),dc),dot(vec3(a0.z,a1.z,a2.z),dc)),rd=normalize(gPos-oe),ro=gPos;
      float tz=((rd.z>0.?.62:-.62)-ro.z)/(abs(rd.z)<1e-3?1e-3:rd.z),tx=((rd.x>0.?${f(C[1])}:${f(C[0])})-ro.x)/(abs(rd.x)<1e-3?1e-3:rd.x),tt=max(0.,min(tz>0.?tz:9.,tx>0.?tx:9.));vec3 e=ro+rd*tt;
      float jour=smoothstep(${f(C[2])},${f(C[2] + .05)},e.y)*smoothstep(${f(C[3])},${f(C[3] - .06)},e.y);vec3 iv=vec3(.012,.013,.016)+gCiel[1]*.07,dehors=(gCiel[2]*.6+gCiel[1]*.3)*.55+.015;iv=mix(iv,dehors,jour*.85);
      for(int k=0;k<4;k++){vec3 c=k<2?vec3(${f(t[0])},${f(t[1])},${f(t[2])}):vec3(${f(t[0] - .16)},${f(t[1] - .22)},${f(t[2])}),r=k<2?vec3(${f(t[3])}):vec3(.08,.27,.19);if(k==1){c=vec3(${f(t[0] - .02)},${f(t[1] - .34)},${f(t[2])});r=vec3(.17,.22,.24);}if(k==3)c.z=-c.z;
        vec3 a=(ro-c)/r,b=rd/r;float A=dot(b,b),B=dot(a,b),D=B*B-A*(dot(a,a)-1.);if(D<=0.)continue;float h=(-B-sqrt(D))/A;if(h<0.)continue;vec3 n=normalize((a+b*h)/r);float lu=.35+.65*clamp(n.y*.6+.4,0.,1.);
        vec3 q=ro+rd*h;vec3 co=k==0?${FICHES[th].cheveux ? 'mix(vec3(.30,.17,.11),vec3(.012,.011,.012),step(.035,q.y-c.y-(q.x-c.x)*.35))' : 'mix(gTeinte*.8+.02,vec3(.02,.025,.035),step(.05,q.x-c.x)*step(abs(q.y-c.y),.05))'}:k==1?vec3(.035,.04,.055):vec3(.022);float bord=smoothstep(0.,.06*A,D);
        iv=mix(iv,co*lu*(gGen.y>.5?.3:.75),bord);if(k==0||bord>.9)break;}
      gLueur=iv*.75;diffuseColor.rgb=vec3(.004);}` : ''; };
  // Bandes de course de la livrée d'origine : peintes et lissées (en relief, elles perçaient la tôle simplifiée)
  const BANDES = {
    canyon: `if(gK==20&&int(gSty.y+.5)==0&&gPos.y>.727&&(gPos.x>-1.68||gPos.y>.86)){vec3 bn=abs(normalize(gNor));float bz=abs(gPos.z),bp=max(gFw.z,1e-4),b=gB(.045-abs(bz-.26),bp)+gB(.0065-abs(bz-.3235),bp)*min(1.,.013/bp);b*=step(bn.z,.55)*step(.3,bn.y+step(1.9,gPos.x));diffuseColor.rgb=mix(diffuseColor.rgb,gAcc.rgb,min(b,1.));}`,
    boue: `if(gK==20&&int(gSty.y+.5)==0&&gPos.x>.76&&gPos.x<1.79&&gPos.y<1.2){float bz=abs(gPos.z),bp=max(gFw.z,1e-4),b=gB(.055-abs(bz-.115),bp)+gB(.0075-abs(bz-.1975),bp)*min(1.,.015/bp);diffuseColor.rgb=mix(diffuseColor.rgb,gAcc.rgb,min(b,1.)*step(.6,abs(normalize(gNor).y)));}`,
  };
  const COULEUR = (th, simple) => `vec3 gLueur=vec3(0.);int gK=int(vAux.y+.5);float gC=0.,rugo=vAux.z,meta=vAux.w,gExpo=gInfo.y<.5?-1.:gInfo.y>1.5?1.:0.,gCoat=0.;diffuseColor.rgb=vTe.rgb;
    if(gK>=40){gCoat=1.-smoothstep(.52,.7,rugo);gK-=40;if(gK==1){diffuseColor.rgb*=gTeinte;gM=1.;}else if(gK==3){diffuseColor.rgb=gAcc.rgb;gM=1.;gA=1.;}else{gC=float(gK);if(gInfo.x>.01){vec3 nn=abs(gNor);vec2 q=(nn.y>.6?gPos.xz:nn.x>.6?gPos.zy:gPos.xy)*230.;vec2 fw=(nn.y>.6?gFw.xz:nn.x>.6?gFw.zy:gFw.xy)*230.;float net=1.-smoothstep(.25,.8,max(fw.x,fw.y));vec2 i=floor(q);diffuseColor.rgb*=mix(1.,mix(.78,mix(.5,1.2,step(1.5,mod(i.x+i.y,4.))),net),gInfo.x);}}}
    else if(gK>=20){
      if(gK==20||gK==21&&gSty.z>1.5&&gSty.z<2.5&&gSty.y>.5){diffuseColor.rgb=gDecor(gTeinte);gM=1.;gCoat=1.;}
      else if(gK==21){gM=1.;gCoat=1.;{diffuseColor.rgb=gAcc.rgb;gA=1.;}}
      else if(gK==22){gCoat=1.;${LIVREES[th] ? LIVREES[th].code : ''}}
      else if(gK==23)gCoat=.35;else if(gK==26)gCoat=1.;else if(gK==29){diffuseColor.rgb*=gAcc.rgb;gM=1.;gA=1.;gCoat=1.;}
    }else{gC=float(gK);if(gK==1)diffuseColor.rgb*=gTeinte;}
    ${BANDES[th] || ''}
    if(gM>.5){float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=max(vec3(0.),mix(vec3(l),diffuseColor.rgb,1.16));} // couleurs franches malgré l'étalonnage
    ${simple ? '' : JOINTS(th)}${simple ? '' : PLAQUE(th)}
    #ifdef PLEINES
    ${simple ? 'if(gK==26)diffuseColor.rgb=vec3(.004);' : HABITACLE(th)}
    #endif`;
  /* Vernis des téléphones : au lieu d'une deuxième couche complète, un seul reflet du décor (Garage.FOND), plus net,
     les panneaux lumineux de l'image d'ambiance et l'éclat serré du soleil. */
  const VERNIS = `
    {vec3 gW=inverse4g(viewMatrix,-vViewPosition);gFlo=gFlou(gRm,gW);float corps=gSal.x>=2.?0.:1.,ao=vTe.a,bas=mix(1.,mix(.5,1.,smoothstep(.06,.5,gPos.y)),corps)*mix(.32,1.,ao);
      reflectedLight.indirectDiffuse*=mix(.5,1.,ao)*mix(.75,1.,bas);reflectedLight.directDiffuse*=mix(.55,1.,ao);if(gM<.5&&corps>.5&&gPos.y<.52)reflectedLight.directSpecular*=.25; // le bas de caisse est à l'ombre de la voiture
     if(gInfo.x>.01||int(vAux.y+.5)==23)reflectedLight.indirectSpecular*=.4;reflectedLight.indirectSpecular*=bas*mix(.35,1.,smoothstep(-.35,.15,gRm.y));
      bool chrome=gM>.5&&int(gSty.x+.5)==5;float kk=gK*gVer*((vAux.y>25.5&&vAux.y<26.5?.1:gM>.5?.085:.045)+.9*gF)/(1.+min(3.,length(fwidth(gRm))*2.5));if(chrome)kk=.75; // un reflet plus serré qu'un point de l'écran scintillerait

      if(kk>.004){vec3 fo=gFond(gRm,gW,max(gPos.y,.05),0.);
        #ifdef ENVMAP_TYPE_CUBE_UV
        fo=mix(fo,textureCubeUV(envMap,gRm,.12).rgb,.38);
        #endif
        if(gGen.y>.5&&gRm.y>.04){vec2 q=(gW.xz+gRm.xz*(6.5/gRm.y))/vec2(15.);q=(fract(q)-.5)*15.;float l2=dot(q,q);fo+=vec3(1.,.8,.52)*(7.*exp(-l2*1.3)+.45*exp(-l2*.1))*smoothstep(.04,.3,gRm.y);} // la nuit, des lampadaires défilent dans le vernis
        #if NUM_DIR_LIGHTS > 0
        float so=max(dot(gRm,airSol.xyz),0.);fo+=directionalLights[0].color*(min(pow(so,700.)*26.,22.)+pow(so,60.)*.5)*gVer*(gM>.5||gK==26?1.:.2);
        #endif
        if(chrome)fo=mix(fo,vec3(dot(fo,vec3(.3,.55,.15))),.45)*mix(1.5,.75,smoothstep(.02,.3,abs(gRm.y)));
        totalEmissiveRadiance+=fo*kk*(chrome?diffuseColor.rgb*1.15:vec3(1.))*bas;}
      float nb=corps*smoothstep(.62,.12,gPos.y)*(.55+.45*clamp(-gNor.y+.3,0.,1.));totalEmissiveRadiance+=gNeon*nb*nb*(diffuseColor.rgb*.6+.03)*(gGen.y>.5?.5:.12);}`;
  // Salissure de la tôle et des pièces en une seule lecture (Garage.SALIR et SALIR_PIECE réunis)
  const SALIR = cab => `{bool tole=gM>.5||gCoat>.4;float ex=gSal.x>.004?1.:0.;if(!tole){if(gExpo<=-.5${cab ? '||gLim.w>=9.5' : ''})ex=0.;else if(gExpo<.5&&gSal.x<1.5){vec4 g=gGab(gSty.z);ex*=max(step(.88*g.y,abs(gPos.z)),step(.74*g.x,abs(gPos.x)))*step(gPos.y,.8*g.w);}}
      vec3 gk=vec3(0.);if(ex>.5)gk=gCrasse(gPos,normalize(gNor),gSal.x);float gkx=dFdx(gk.y),gky=dFdy(gk.y);if(!tole&&gC>5.5&&gC<6.5)gk.x*=.9;
      if(gk.x>.002){diffuseColor.rgb=mix(diffuseColor.rgb,gTerre(gk),gk.x);roughnessFactor=mix(roughnessFactor,gBoue.w>.5?.95:mix(.93,.38,gk.z*gk.z),gk.x);metalnessFactor*=1.-gk.x;if(tole){gVer*=1.-gk.x;gLum*=1.-gk.x;}else totalEmissiveRadiance*=1.-.8*gk.x;
        normal=normalize(mix(normal,gBosse(normal,gDx,gDy,gkx,gky,.007),gk.x));}}`;
  function matiere(th, genre, tOs, q) { // genre : 'opaque', 'verre' ou 'cabine'
    const G = Garage.GLSL, verre = genre === 'verre', cab = genre === 'cabine', m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: 1, transparent: verre, depthWrite: !verre, side: cab ? THREE.DoubleSide : THREE.FrontSide }), A = Garage.uni, liv = LIVREES[th], U = creer.livrees[th] || {};
    m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      const simple = m.userData.simple; Object.assign(s.uniforms, A, U, { tOs: { value: tOs }, uT: Decor.time, uPlaque: { value: plaqueImage(th) } });
      s.vertexShader = TETE_VS(th) + s.vertexShader.replace('#include <beginnormal_vertex>', `int bn=int(os.x+.5);vec3 objectNormal=normalize(vec3(dot(osL(bn,0).xyz,normal),dot(osL(bn,1).xyz,normal),dot(osL(bn,2).xyz,normal)));`).replace('#include <begin_vertex>', DEBUT_VS(th));
      const pieces = (simple ? G.PIECES.replace(/\/\/ pneu[\s\S]*?roughnessFactor=\.72;\}\}/, '\nroughnessFactor=.8;}') : G.PIECES).replace('float gC=vAux.y;', '').replace(/if\(gC>1\.5&&gC<2\.5\)\{[^\n]*\}\}/, 'if(gC>1.5&&gC<2.5){if(gJan.w>-.5){float L=dot(diffuseColor.rgb,vec3(.3,.6,.1));diffuseColor.rgb=gJan.rgb*clamp(.55+L*1.1,.6,1.15);roughnessFactor=floor(gJan.w+.001)*.01;metalnessFactor=fract(gJan.w+.001);}}').replace('vec3(1.,.035,.03)*(gFeu.x>.5?7.:1.4)','vec3(1.,.012,.01)*(gFeu.x>.5?(gGen.y>.5?4.5:2.8):gGen.y>.5?1.1:.5);if(gC>7.5&&gC<8.5)diffuseColor.rgb=vec3(.16,.003,.003)').replace(/if\(gLim\.w>9\.5\)\{[^}]*\}/, cab ? x => x : '');
      let f = s.fragmentShader.replace('#include <color_fragment>', COULEUR(th, simple)).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rugo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=meta;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(gK<20?vAux.x:0.);totalEmissiveRadiance+=gLueur;if(gK==24)totalEmissiveRadiance+=vTe.rgb*(gInfo.z>.5?.6:5.);else if(gK==25){float b=gFeu.x>.5?(gGen.y>.5?4.5:2.8):gGen.y>.5?1.1:.55;totalEmissiveRadiance+=vec3(b,b*.012,b*.01);diffuseColor.rgb=vec3(.16,.003,.003);}');
      f = f.replace('#include <lights_physical_fragment>', pieces + '\nfloat gVer,gVerR;' + G.FINITION_NUE.replace('float gVer=clearcoat,gVerR=clearcoatRoughness;', 'gVer=gCoat;gVerR=.05;').replace('gK=.55', 'gKv=1.').replace(/\bgK=/g, 'gKv=') + `\n${simple ? '' : SALIR(cab)}\nif(gC>8.5)totalEmissiveRadiance+=vec3(1.,.9,.68)*4.2;\n#include <lights_physical_fragment>`);
      f = f.replace('#include <aomap_fragment>', VERNIS.replace('gK*gVer', 'gKv*gVer') + (verre ? 'diffuseColor.a=clamp(.3+.6*gF+.5*max(0.,dot(totalEmissiveRadiance,vec3(.3))),0.,1.);' : ''));
      s.fragmentShader = (verre || cab ? '' : '#define PLEINES\n') + 'uniform highp sampler2D tOs;uniform sampler2D uPlaque;varying vec4 vAux,vTe,gEtat,gFeu,gJan,gLim;varying vec3 gInfo;' + (th === 'tokyo' ? 'varying vec2 gUv;' : '') + '\n' + G.FS_TETE + (liv ? liv.tete.replace(/PXU/g, '') : '') + (cab ? G.CADRANS : '') + '\n' + f.replace('void main() {', 'void main() {\n' + G.AMORCE).replace(/PXU/g, (390 / 2048).toFixed(5)).replace(/PXM/g, '390');
    };
    m.customProgramCacheKey = () => ['flotte', th, genre, q].join('-'); m.name = 'flotte ' + genre; Garage.etager(m);
    if (typeof Regard !== 'undefined' && Regard.tramer) { // voitures transparentes devant la route à voir (camera.js) : même calcul, centre de la voiture lu dans les os
      Regard.tramer(m); const f = m.onBeforeCompile; m.onBeforeCompile = function (s, r) { f.call(m, s, r); const v = s.vertexShader.replace(/#ifdef USE_INSTANCING\s+vTrame=[\s\S]*?#endif/, 'vTrame=rA.w>.01?trameDe(vec3(osL(0,0).w,osL(0,1).w,osL(0,2).w)):1.;'); if (v === s.vertexShader) console.warn('flotte : tramage non raccordé'); s.vertexShader = v; };
    }
    return m;
  }

  /* ================= Flotte ================= */
  const N_OS = 24, LARGEUR = N_OS * 3;
  function creer({ R, scene, mats, max }) {
    if (!R.capabilities.isWebGL2) return null; const gl = R.getContext(), donnees = new Float32Array(LARGEUR * 4 * max), tOs = new THREE.DataTexture(donnees, LARGEUR, max, THREE.RGBAFormat, THREE.FloatType); tOs.internalFormat = 'RGBA32F'; tOs.minFilter = tOs.magFilter = THREE.NearestFilter; tOs.generateMipmaps = false; tOs.needsUpdate = true;
    const groupe = new THREE.Group(); groupe.name = 'flotte'; scene.add(groupe); const sources = {}, prets = {}; let ici = null;
    /* Lueur du frein et du recul : deux halos sur les feux et la tache sur la route. Un appel de dessin pour toutes les voitures */
    const lueurs = (() => {
      const P = [], N = [], quad = (c, u, v, k) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { P.push(c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b); N.push(a, b, k); } }, g = new THREE.BufferGeometry();
      quad([0, 0, 1], [0, 0, 1], [0, 1, 0], 0); quad([0, 0, -1], [0, 0, 1], [0, 1, 0], 0); quad([-1, 0, 0], [0, 0, 1], [1, 0, 0], 1); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('coin', new THREE.Float32BufferAttribute(N, 3));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { F: { value: new THREE.Vector4() }, haut: { value: .02 } },
        vertexShader: 'attribute vec3 coin;uniform vec4 F;uniform float haut;varying vec3 v;varying vec3 c;void main(){v=coin;c=instanceColor;vec3 p;if(coin.z<.5){p=vec3(F.x-.04,F.y+coin.y*F.w*.8,(position.z-coin.x)*F.z+coin.x*F.w*1.25);}else p=vec3(F.x-.65+coin.y*1.4,haut,coin.x*1.7);vec4 q=modelViewMatrix*instanceMatrix*vec4(p,1.);if(coin.z<.5)q.xyz*=1.-.22/max(1.,length(q.xyz));gl_Position=projectionMatrix*q;}',
        fragmentShader: 'varying vec3 v;varying vec3 c;void main(){float r=max(0.,1.-length(v.xy)),a=v.z<.5?r*r*r*.3+pow(r,9.)*.3:pow(r,1.6)*.16;gl_FragColor=vec4(c*a,1.);\n#include <sortie_saine>\n}' }), q = new THREE.InstancedMesh(g, m, max);
      m.name = 'flotte lueurs'; q.setColorAt(0, new THREE.Color()); q.frustumCulled = false; q.matrixAutoUpdate = false; q.renderOrder = 4; q.visible = false; groupe.add(q); return q;
    })(), ROUGE = new THREE.Color(1, .02, .012), BLANC = new THREE.Color(.5, .5, .46);
    const lot = (geo, n) => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(n * ONCES * 4), ONCES * 4, 1); b.setUsage(THREE.DynamicDrawUsage); ['iAcc', 'iSty', 'iEtat', 'iFeu', 'iSale', 'iTei', 'iJan'].forEach((k, i) => { const a = new THREE.InterleavedBufferAttribute(b, 4, i * 4); for (const g of geo) if (g) g.setAttribute(k, a); }); return b; };
    const maille = (g, m, ordre = 0) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.matrixAutoUpdate = false; q.castShadow = false; q.receiveShadow = true; q.renderOrder = ordre; q.visible = false; groupe.add(q); return q; };
    function monter(nom, G, n, mo, mv) { return { nom, n: 0, cap: n, b: lot([G.opaque, G.verre], n), o: maille(G.opaque, mo), v: G.verre ? maille(G.verre, mv, 3) : null, G }; }
    // Prépare (ou retrouve) la voiture d'un monde pour une qualité
    function* modele(th, q) {
      const cle = th + q; for (const k in prets) if (k !== cle || prets[k].rate) { // raté : contexte perdu pendant la préparation
        const p = prets[k]; for (const n in p.N) { const l = p.N[n]; groupe.remove(l.o); l.o.geometry.dispose(); if (l.v) { groupe.remove(l.v); l.v.geometry.dispose(); } } for (const m of p.M) m.dispose(); for (const o of [p.glaces, p.essai]) if (o) { groupe.remove(o); o.geometry.dispose(); } delete prets[k]; }
      if (prets[cle]) { ici = prets[cle]; return ici.d; }
      const t0 = performance.now(), S = yield* preparer(R, th, q); if (souple()) yield; const J = yield* travaux(S, NOMS, q), noms = Object.keys(J), L = noms.map(n => J[n]), opaque = matiere(th, 'opaque', tOs, q); if (souple()) yield; const verre = matiere(th, 'verre', tOs, q), moi = ici = prets[cle] = { d: S.d, N: {}, M: [opaque, verre], th, q, S, bilan: {}, rate: gl.isContextLost() };
      const poser = function* (F) { if (prets[cle] !== moi) return; const N = {}; for (let i = 0; i < NOMS.length; i++) { const nom = NOMS[i], G = yield* niveau(S, nom, q, n => { const k = noms.indexOf(n); return k < 0 ? null : F[k][i]; }); if (prets[cle] !== moi) return; N[nom] = monter(nom, G, [4, 8, max][i], opaque, verre); moi.bilan[nom] = [tris(G.opaque), tris(G.verre)]; } Object.assign(moi.N, N); S.ext = S.feux = S.int = S.jante = S.moyeu = null; if (typeof World !== 'undefined' && World.log) console.warn('décor flotte', t1 - t0 | 0, '+', performance.now() - t1 | 0, 'ms', JSON.stringify(moi.bilan)); }, t1 = performance.now();
      const ici2 = () => fonte(Garage.fondre)(L); const mou = souple(); moi.M.push(moi.mCab = matiere(th, 'cabine', tOs, q)); glaces(moi);
      for (const k of ['body', 'wheel', 'hub', 'ponts']) if (S.d[k]) S.d[k] = S.d[k].length ? [] : S.d[k]; if (S.d.steer) S.d.steer.parts = null; for (const l of S.d.liens || []) l.parts = null; // le modèle détaillé ne sert plus : 20 à 40 Mo rendus
      { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); moi.essai = maille(g, moi.mCab); } // jamais dessinée : elle fait compiler la matière de la cabine au chargement
      if (souple()) yield; if (Decor.tache) Decor.tache('fonte', [L], ici2, F => mou ? Decor.mener(poser(F)) : Decor.fini(poser(F))); else Decor.fini(poser(ici2())); if (mou) creuser(moi); return S.d;
    }
    /* Cabine : préparée dans l'atelier pendant la fin du chargement, sans l'attendre (en cas d'urgence, tout de suite). La matière existe dès le départ, pour être compilée avec les autres. */
    function creuser(moi, attendre) {
      if (moi.creuse && !attendre) return; const m = moi.mCab, monte = G => { if (prets[moi.th + moi.q] !== moi || moi.N.cabine) return; moi.N.cabine = monter('cabine', G, 4, m); moi.bilan.cabine = [tris(G.opaque), 0]; moi.S = null; };
      moi.creuse = 1; const S = { ...moi.S }, vite = attendre || !Decor.confier, etapes = function* () { // copie : modele() vide S dès que les autres niveaux sont prêts
        const [L, finir] = yield* cabine(R, S, moi.q), sur = () => fonte(Garage.fondre)(L); if (gl.isContextLost()) moi.rate = true; if (!vite) yield; const F = vite ? sur() : yield Decor.confier('fonte', [L]).catch(sur); if (prets[moi.th + moi.q] === moi) monte(yield* finir(F)); };
      if (vite) Decor.fini(etapes()); else Decor.mener(etapes()).catch(e => console.warn('cabine', e.message));
    }
    function glaces(moi) { // rétroviseurs : la route derrière, matière de garage.js
      const L = moi.d.body.filter(q => q[1] === 'mirror').map(q => q[0]); if (!L.length || !mats.mirror) return; const P = [], N = []; for (const g of L) { const p = g.attributes.position, n = g.attributes.normal, I = g.index; for (let i = 0, k = I ? I.count : p.count; i < k; i++) { const v = I ? I.getX(i) : i; P.push(p.getX(v), p.getY(v), p.getZ(v)); N.push(n.getX(v), n.getY(v), n.getZ(v)); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); Garage.orienterMiroirs(g, moi.d.eye); const q = moi.glaces = new THREE.InstancedMesh(g, mats.mirror, 4); q.frustumCulled = false; q.matrixAutoUpdate = false; q.visible = false; q.count = 1; groupe.add(q);
    }

    /* ---------- une image ---------- */
    const Mb = new THREE.Matrix4(), Mt = new THREE.Matrix4(), A = new THREE.Matrix4(), B = new THREE.Matrix4(), W = Array.from({ length: 4 }, () => new THREE.Matrix4()), P = [new THREE.Matrix4(), new THREE.Matrix4()], V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), UN = new THREE.Vector3(1, 1, 1), DEMI = new THREE.Matrix4().makeRotationY(Math.PI);
    const deposer = (ligne, os, m) => { const e = m.elements, o = (ligne * LARGEUR + os * 3) * 4, d = donnees; for (let l = 0; l < 3; l++) { d[o + l * 4] = e[l]; d[o + l * 4 + 1] = e[4 + l]; d[o + l * 4 + 2] = e[8 + l]; d[o + l * 4 + 3] = e[12 + l]; } };
    function tendu(a, b, m) { Y.copy(b).sub(a); const l = Y.length() || 1; Y.divideScalar(l); X.set(1, 0, 0); if (Math.abs(Y.x) > .9) X.set(0, 0, 1); Z.copy(X).cross(Y).normalize(); X.copy(Y).cross(Z); return m.makeBasis(X, Y.multiplyScalar(l), Z).setPosition(a); }
    const parDistance = (a, b) => a.d - b.d, ordre = [];
    /* file : [{ c, s, off, d, inside }] ; H : { etat, salir, suspendre, bosse, zT, relief (altitudes ou nul), t, sol(i, base, q) appelé avec la matrice au sol } */
    function dessiner(file, H) {
      const { d, N } = ici, n = Math.min(max, file.length); if (!N.loin) return; ordre.length = 0; // sans niveaux : ils sont encore dans l'atelier
      for (let i = 0; i < n; i++) { ordre.push(file[i]); if (file[i].inside && !N.cabine && !ici.creuse) creuser(ici, true); } ordre.sort(parDistance); for (const k in N) N[k].n = 0; const gl4 = ici.glaces; let nG = 0; const capP = ici.q ? 2 : 1; let nP = 0, nM = 0, nL = 0;
      for (const q of ordre) if (creer.forcer) q.lot = N[creer.forcer]; else if (q.inside && N.cabine) q.lot = N.cabine; else if (nP < capP && q.d < 16) { nP++; q.lot = N.pres; } else if (nM < 6 && q.d < (ici.q ? 42 : 26)) { nM++; q.lot = N.moyen; } else q.lot = N.loin;
      for (let i = 0; i < n; i++) {
        const q = file[i], { c, s, off, inside } = q, L = q.lot; if (H.etage) H.etage(c); const co = Math.cos(c.h), si = Math.sin(c.h), z = H.zT(c.x, c.y), p = H.relief ? Math.atan2(H.zT(c.x + co * 1.3, c.y + si * 1.3) - H.zT(c.x - co * 1.3, c.y - si * 1.3), 2.6) : 0, e = H.etat(i, c), vib = c.air ? 0 : Math.min(1, Math.abs(e.v) / 25), roulis = c.roll || 0, haut = c.alt || 0, tang = p + (c.tang || 0);
        if (haut > .02 || c.tang) { E.set(0, c.h, p, 'YZX'); const g = 1 + haut * .12; H.sol(i, A.compose(V.set(c.x, z + .03, -c.y), Q.setFromEuler(E), V2.set(g, g, g)), q); }
        E.set(0, c.h, tang, 'YZX'); Mb.compose(V.set(c.x, z + .03 + haut, -c.y), Q.setFromEuler(E), UN); if (!(haut > .02 || c.tang)) H.sol(i, Mb, q); E.order = 'XYZ';
        const sus = d.suspension ? H.suspendre(e, c, d, Mb, haut, tang, vib) : null, dt = d.at; let pompe = -(c.ecrase || 0) * 2;
        for (let k = 0; k < 4; k++) { // chaque roue suit sa bosse et prend du carrossage en appui
          const x = dt[k][0], w = dt[k][1], b = sus ? sus.roues[k] : H.bosse(c.x + co * x + si * w, c.y + si * x - co * w) * .009 * vib; pompe += b / 4;
          E.set(sus ? Math.atan2(sus.roues[k ^ 1] - b, Math.abs(w) * 2) * Math.sign(w) : roulis * .4 - Math.sign(w) * .012, dt[k][2] ? c.steer || 0 : 0, 0); const m = W[k].compose(V.set(x, d.r + b - (c.air && !sus ? d.chute || .07 : 0), w), Q.setFromEuler(E), UN).premultiply(Mb); if (w < 0) m.multiply(DEMI); deposer(i, OS.moyeu + k, m); deposer(i, OS.roue + k, A.copy(m).multiply(B.makeRotationZ(-(c.spin || 0) * (w < 0 ? -1 : 1))));
        }
        const doux = inside ? .45 : 1; if (sus) { E.set(sus.roulis * doux, 0, sus.tangage * doux); V.set(0, sus.y * doux, 0); } else { E.set(roulis, 0, c.dive !== undefined ? c.dive : e.a * .0016); V.set(0, pompe * .5 - .008 * Math.min(1.4, Math.abs(e.v) / 50), 0); } Mt.compose(V, Q.setFromEuler(E), UN).premultiply(Mb); deposer(i, 0, Mt); q.caisse = q.caisse || new THREE.Matrix4(); q.caisse.copy(Mt); if (inside && gl4 && nG < 4) gl4.setMatrixAt(nG++, Mt);
        if (d.steer && L !== N.loin) { const v = d.steer; E.set(0, 0, v.tilt || 0); deposer(i, OS.volant, A.compose(V.set(v.at[0], v.at[1], v.at[2]), Q.setFromEuler(E), UN).premultiply(Mt).multiply(B.makeRotationX(-(c.steer || 0) * 2.6))); }
        if (d.ponts && L !== N.loin) {
          for (let k = 0; k < 2; k++) { const j = k * 2, b0 = sus ? sus.roues[j] : 0, b1 = sus ? sus.roues[j + 1] : 0; E.set(-Math.atan2(b0 - b1, Math.abs(dt[j][1]) * 2), 0, 0); P[k].compose(V.set(dt[j][0], d.r + (b0 + b1) / 2, 0), Q.setFromEuler(E), UN).premultiply(Mb); }
          let o = OS.lien; for (const g of d.liens || []) for (const [k, a, b] of g.pts) deposer(i, o++, tendu(V2.set(a[0], a[1], a[2]).applyMatrix4(Mt), V3.set(b[0], b[1], b[2]).applyMatrix4(P[k]), A)); P[0].multiply(DEMI); deposer(i, OS.pont, P[0]); deposer(i, OS.pont + 1, P[1]);
        }
        if ((c.brake || c.recul) && !off && !inside && q.d < 70) { lueurs.setMatrixAt(nL, Mt); lueurs.setColorAt(nL++, c.brake ? ROUGE : BLANC); }
        const neon = s.neon === 'arc' ? Garage.arc(H.t + i * .7) : s.neon, a = L.b.array, o = L.n++ * ONCES * 4, sale = q.sale = H.salir(e, c, off); q.neon = neon;
        a[o] = s.accent.r; a[o + 1] = s.accent.g; a[o + 2] = s.accent.b; a[o + 3] = i; a[o + 4] = s.finition; a[o + 5] = s.motif; a[o + 6] = s.gabarit; a[o + 7] = s.numero; a[o + 8] = Math.abs(e.v) * 3.6; a[o + 9] = e.regime; a[o + 10] = e.rapport; a[o + 11] = c.frein !== undefined ? c.frein : e.frein;
        a[o + 12] = c.brake ? 1 : 0; a[o + 13] = c.recul || e.rapport < 0 ? 1 : 0; a[o + 14] = e.aero; a[o + 15] = Garage.paquet(neon); a[o + 16] = sale; a[o + 17] = roulis + (sus ? sus.roulis : 0); a[o + 18] = tang + (sus ? sus.tangage : 0); a[o + 19] = c.h;
        a[o + 20] = s.peinture.r; a[o + 21] = s.peinture.g; a[o + 22] = s.peinture.b; a[o + 23] = 1 + AILES.indexOf(s.aileron) + (off ? 10 : 0); a[o + 24] = s.jante[0]; a[o + 25] = s.jante[1]; a[o + 26] = s.jante[2]; a[o + 27] = s.jante[3];
      }
      for (const k in N) { const l = N[k], v = l.n > 0; l.o.visible = v; if (l.v) l.v.visible = v; if (!v) continue; l.o.geometry.instanceCount = l.n; if (l.v) l.v.geometry.instanceCount = l.n; l.b.updateRange.count = l.n * ONCES * 4; l.b.needsUpdate = true; }
      lueurs.visible = nL > 0; if (nL) { lueurs.count = nL; lueurs.material.uniforms.F.value.fromArray(FICHES[ici.th].feux); lueurs.instanceMatrix.needsUpdate = lueurs.instanceColor.needsUpdate = true; }
      if (gl4) { gl4.visible = nG > 0; gl4.count = Math.max(1, nG); if (nG) gl4.instanceMatrix.needsUpdate = true; }
      const p = R.properties.get(tOs); if (p.__webglTexture && p.__version === tOs.version && n) { R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LARGEUR, n, gl.RGBA, gl.FLOAT, donnees); } else tOs.needsUpdate = true; // les lignes utiles seulement
    }
    return { modele, prete: (th, q) => { const p = prets[th + q]; return !!(p && p.N.loin && p.N.cabine); }, dessiner, groupe, get bilan() { return ici && ici.bilan; }, get mesures() { return ici && ici.d; }, cacher() { groupe.visible = false; }, montrer() { groupe.visible = true; }, oublier() { tOs.needsUpdate = true; } };
  }
  creer.livrees = {}; creer.BUDGET = BUDGET; return creer;
})();
