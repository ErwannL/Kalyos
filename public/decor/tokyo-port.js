/* Grands décors de Tokyo : plan des zones, départ, arrivée et secteurs, « Autoroute du Port », « Boucle des Néons ».
   1. Tokyo.plan(ctx) : zones le long de la course, terrains constructibles (lu par tokyo-immeubles, tokyo-rue, tokyo-ciel et gens)
   2. outils communs   3. port : terre, eau, voie rapide, tunnel, pont, terminaux, raffinerie, parc, arrivée
   4. néons : croisement, écrans en relief, robot, salle d'arcade, passerelles, lanternes   5. repères de course
   Repère des modèles : x = avance le long de la route, y = haut, z = côté (vers la droite de la route si h = cap de la route). */

/* ================= 1. PLAN ================= */
const Tokyo = (() => {
  // zones : [nom, début, fin] en fraction de la longueur de la course. Un circuit absent d'ici est en ville partout.
  const ZONES = {
    port: [['ville', 0, .193], ['rapide', .193, .272], ['tunnel', .272, .415], ['conteneurs', .415, .578], ['pont', .578, .742], ['raffinerie', .742, .836], ['quais', .836, .944], ['arrivee', .944, 1.06]],
  };
  // Places réservées aux grands décors : s = mètre, a..b = écart à l'axe, l = demi-longueur
  const PLACES = {
    neons: { croisement: { s: 122, a: 8, b: 88, l: 15 }, esplanade: { s: 122, a: -78, b: -8, l: 19 }, chat: { s: 146, a: 8, b: 30, l: 9 }, vague: { s: 151, a: -30, b: -8, l: 9 }, arcade: { s: 58, a: -36, b: -8, l: 19 }, dragon: { s: 726, a: -34, b: -8, l: 12 } },
  };
  const dansPoly = (P, x, y) => { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [c, e] = P[j]; if (b > y !== e > y && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; };
  const auBord = (P, x, y) => { let m = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[j], [c, d] = P[i], u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v))); m = Math.min(m, Math.hypot(x - a - u * t, y - b - v * t)); } return m; };

  function plan(ctx) {
    if (ctx.S.plan) return ctx.S.plan;
    const { T, HW, at } = ctx, fin = T.open ? T.fin : T.N, Z = ZONES[T.id], P = PLACES[T.id] || {}, tout = { nom: 'ville', a: 0, b: T.N };
    const zones = Z ? Z.map(([nom, a, b]) => ({ nom, a: Math.round(a * fin), b: Math.round(b * fin) })) : [tout], parNom = Object.fromEntries(zones.map(z => [z.nom, z]));
    const zone = i => { i = ((Math.round(i) % T.N) + T.N) % T.N; if (Z && i > T.coupe) return zones[0]; return zones.find(z => i >= z.a && i < z.b) || zones[zones.length - 1]; };
    const ville = i => zone(i).nom === 'ville';
    let boite = T.box; if (Z) { boite = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < T.N; i++) if (ville(i)) { boite[0] = Math.min(boite[0], T.X[i]); boite[1] = Math.min(boite[1], T.Y[i]); boite[2] = Math.max(boite[2], T.X[i]); boite[3] = Math.max(boite[3], T.Y[i]); } }
    const places = Object.entries(P).map(([nom, q]) => { const c = at(q.s, (q.a + q.b) / 2); return { nom, ...q, x: c.x, y: c.y, h: c.h, d: (q.b - q.a) / 2 }; });
    const reserve = (x, y, r = 0) => places.some(q => { const dx = x - q.x, dy = y - q.y, c = Math.cos(q.h), s = Math.sin(q.h); return Math.abs(dx * c + dy * s) < q.l + r && Math.abs(dy * c - dx * s) < q.d + r; });
    const terres = Z ? terrainsPort(ctx, parNom) : null;
    return ctx.S.plan = {
      id: T.id, fin, zones, zone, ville, boite, places: Object.fromEntries(places.map(q => [q.nom, q])), z: parNom, terres, reserve, haut: T.id === 'neons' ? 1.3 : 1, cerisiers: T.id === 'neons' ? 26 : T.id === 'port' ? 34 : 40,
      est: (i, ...noms) => noms.includes(zone(i).nom),
      // un bâtiment de rayon r tient-il ici ?
      batir: (x, y, r) => !reserve(x, y, r * .72) && (!terres || dansPoly(terres.ville, x, y) && auBord(terres.ville, x, y) > r * .8 + 4),
      terre: (x, y, r = 0) => !terres || Object.values(terres).some(t => dansPoly(t, x, y) && auBord(t, x, y) > r),
      trottoir: a => a.i === undefined || ville(a.i),
      panneaux: T.id === 'port' ? [560, 905, 1470, 2620, 3130] : [Math.round(T.N * .56), Math.round(T.N * .17)],
    };
  }
  // Côtes de l'« Autoroute du Port », tracées à partir de la route elle-même
  function terrainsPort({ at, HW, T }, z) {
    const bord = (a, b, off, pas) => { const L = []; for (let i = a; pas > 0 ? i <= b : i >= b; i += pas) { const q = at(i, off); L.push([q.x, q.y]); } return L; };
    const R = z.rapide, tu = z.tunnel, po = z.pont, m = HW + 11.5, w = HW + 21, e = at(tu.a + 30), f = at(tu.b - 6), g = at(po.a + 12), h = at(po.b - 14), fin = at(T.coupe);
    return {
      // la route longe la mer (à droite), puis part sur une digue vers le tunnel
      ville: [[-1500, -1500], [at(560).x + 96, -1500], [at(560).x + 90, at(560).y - 90], ...bord(R.a - 60, R.b - 90, -m, 12), ...bord(R.b - 90, R.b - 90, m + 30, -12), [at(R.b - 130).x - 60, at(R.b - 90).y + 46], [330, 330], [-1500, 380]],
      digue: [...bord(R.b - 120, tu.a + 40, -m, 12), ...bord(tu.a + 40, R.b - 120, m, -12)],
      ile: [[e.x, e.y - 40], [e.x + 60, e.y - 58], [f.x - 90, f.y - 50], [f.x + 14, f.y - 30], [f.x + 14, f.y + 44], [f.x - 120, f.y + 62], [e.x + 40, e.y + 50], [e.x, e.y + 34]],
      terminal: [[f.x - 40, f.y + 70], [f.x - 40, f.y - 80], [f.x - 90, f.y - 130], [f.x - 90, -420], [g.x + 330, -420], [g.x + 330, g.y - 6], [g.x + 40, g.y], [g.x - 40, g.y], [g.x - 190, g.y + 24], [f.x + 170, f.y + 70]],
      nord: [[fin.x - 60, fin.y - HW - 36], [h.x - 160, fin.y - HW - 36], [h.x - 60, h.y + 60], [h.x - 40, h.y], [h.x + 40, h.y], [h.x + 330, h.y + 10], [h.x + 330, 1700], [fin.x - 60, 1700]],
      parc: Array.from({ length: 14 }, (_, k) => { const a = k / 14 * 6.283, r = 88 + 10 * Math.sin(k * 2.3); return [g.x - 370 + Math.cos(a) * r, (g.y + h.y) / 2 + 70 + Math.sin(a) * r]; }),
    };
  }
  return { plan, dansPoly, auBord };
})();

(() => {
  const TAU = Math.PI * 2, PI = Math.PI, A = () => Decor.atelier, st = (...a) => A().st(...a), M4 = THREE.Matrix4;
  const lisse = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cache = {}, garde = (n, f) => cache[n] || (cache[n] = f());

  /* ================= 2. OUTILS ================= */
  // Aspects courants
  const C = {}; const couleurs = () => { if (C.acier) return C; A().couleurs(); return Object.assign(C, {
    beton: st('#6f707c', { rough: .85 }), betonS: st('#454754', { rough: .9 }), acier: st('#6c7482', { rough: .4, metal: .7 }), acierS: st('#2d323d', { rough: .5, metal: .6 }), noir: st('#101218', { rough: .6 }), blanc: st('#dfe5ec', { rough: .35 }), email: st('#c9d6e6', { rough: .22, em: .05 }), jaune: st('#e8b01e', { rough: .5 }), rouge: st('#c02a22', { rough: .5 }), orange: st('#e8641c', { rough: .5 }), bitume: st('#24252c', { rough: .8 }), asphalte: st('#33353f', { rough: .85 }),
    ledB: st('#22d6ff', { em: 3 }), ledR: st('#ff2d95', { em: 3 }), ledV: st('#8a4bff', { em: 3 }), ledO: st('#ff9a2e', { em: 3 }), ledW: st('#eef4ff', { em: 3 }), ledG: st('#2dffa0', { em: 3 }), lampe: st('#ffe2b0', { em: 4 }), feu: st('#ff2414', { em: 5, anim: 4 }), sodium: st('#ffb35c', { em: 4 }),
  }); };
  // Les normales sont rangées sur 8 bits : applyMatrix4 de three les écraserait à zéro, d'où cette version
  function deplacer(M) { const p = this.attributes.position, n = this.attributes.normal, V = new THREE.Vector3(), K = new THREE.Matrix3().getNormalMatrix(M); for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(M); p.setXYZ(i, V.x, V.y, V.z); V.fromBufferAttribute(n, i).applyMatrix3(K).normalize().multiplyScalar(127); n.setXYZ(i, Math.round(V.x), Math.round(V.y), Math.round(V.z)); } this.boundingSphere = null; return this; }
  const mod = f => { const m = new (A().Modele)(); f(m); const g = m.sortie(); g.applyMatrix4 = deplacer; return g; };
  // Poutre à section rectangulaire de A à B (largeurs l, d au départ, l2, d2 à l'arrivée) ; faces planes
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Zv = new THREE.Vector3();
  function poutre(m, S, a, b, l, d = l, l2 = l, d2 = d, bouts = false) {
    X.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); Y.set(1, 0, 0); if (Math.abs(X.x) > .9) Y.set(0, 1, 0); Y.addScaledVector(X, -Y.dot(X)).normalize(); Zv.crossVectors(X, Y);
    const u = [Y.x, Y.y, Y.z], v = [Zv.x, Zv.y, Zv.z], P = (p, s, t, w, e) => [p[0] + u[0] * s * w / 2 + v[0] * t * e / 2, p[1] + u[1] * s * w / 2 + v[1] * t * e / 2, p[2] + u[2] * s * w / 2 + v[2] * t * e / 2], K = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) { const [s, t] = K[k], [q, r] = K[(k + 1) % 4], n = k % 2 ? u.map(c => c * s) : v.map(c => c * t); m.face(S, [P(a, s, t, l, d), P(a, q, r, l, d), P(b, q, r, l2, d2), P(b, s, t, l2, d2)], n); }
    if (bouts) for (const [p, w, e, s] of [[a, l, d, -1], [b, l2, d2, 1]]) m.face(S, K.map(([q, r]) => P(p, q, r, w, e)), [X.x * s, X.y * s, X.z * s]);
  }
  // Treillis plan entre deux membrures parallèles
  function treillis(m, S, a, b, a2, b2, n, e, e2 = e * .5) { const L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; poutre(m, S, a, b, e); poutre(m, S, a2, b2, e); for (let k = 0; k < n; k++) { poutre(m, S, k % 2 ? L(a, b, k / n) : L(a2, b2, k / n), k % 2 ? L(a2, b2, (k + 1) / n) : L(a, b, (k + 1) / n), e2); poutre(m, S, L(a, b, (k + 1) / n), L(a2, b2, (k + 1) / n), e2); } }

  // Atelier rattaché à un circuit
  function chantier(ctx) {
    const { T, HW, at, grp, S } = ctx, mats = { 0: A().matiere(0), 1: A().matiere(1), 2: A().matiere(2), 3: A().matiere(3) }, Q = new THREE.Quaternion(), H = new THREE.Vector3(0, 1, 0);
    const mat = (x, y, z, h, s = 1, sy = s, sz = s) => new M4().compose(new THREE.Vector3(x, z, -y), Q.setFromAxisAngle(H, h), new THREE.Vector3(s, sy, sz));
    // au-delà de la brume, un objet n'est plus dessiné
    const lointains = [], monuments = [], avant = T.id === 'port' ? at(Tokyo.plan(ctx).z.rapide.a - 250).x : -1e9; let suite = 0; ctx.tick(t => { if (t < suite && t > suite - 1) return; suite = t + .25; const C = ctx.cameras(), F = ctx.TH.fog[2] * 1.02, sorti = C.some(c => c.x > avant || c.y > 40); for (const q of monuments) q.visible = sorti; for (const q of lointains) { const b = q.geometry.boundingSphere; q.visible = C.some(c => b.center.distanceTo(c) - b.radius < F); } });
    // matrice au mètre s, écart off, hauteur z ; tour = rotation ajoutée
    const ici = (s, off = 0, z = 0, tour = 0, k = 1) => { const a = at(s, off); return mat(a.x, a.y, z, a.h + tour, k); };
    /* Petites pièces immobiles, sans ombre et sans reflet : réunies en un seul maillage par fondre(), pour économiser des appels de dessin.
       o.seul = pièce qui bougera, à garder à part */
    const vrac = {}, triangles = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
    const jeter = (geo, M, o) => { const k = (o.loin ? 2 : 0) + (o.recv ? 1 : 0); (vrac[k] || (vrac[k] = [])).push([geo, M]); return null; };
    function fondre() {
      for (const k in vrac) {
        const L = vrac[k]; let n = 0, ni = 0; for (const [g] of L) { n += g.attributes.position.count; ni += g.index.count; } const G = new THREE.BufferGeometry(), I = new Uint32Array(ni), V = new THREE.Vector3(), K = new THREE.Matrix3(), D = { position: new Float32Array(n * 3), normal: new Int8Array(n * 4), teinte: new Uint16Array(n * 4), aux: new Float32Array(n * 4) }; let o = 0, i = 0;
        for (const [g, M] of L) { const A = g.attributes, m = A.position.count; for (const q in D) D[q].set(A[q].array, o * (q === 'position' ? 3 : 4)); if (M) { K.getNormalMatrix(M); for (let j = o; j < o + m; j++) { V.fromArray(D.position, j * 3).applyMatrix4(M).toArray(D.position, j * 3); V.fromArray(D.normal, j * 4).applyMatrix3(K).normalize().multiplyScalar(127).round().toArray(D.normal, j * 4); } } for (const v of g.index.array) I[i++] = v + o; o += m; }
        G.setAttribute('position', new THREE.BufferAttribute(D.position, 3)); G.setAttribute('normal', new THREE.BufferAttribute(D.normal, 4, true)); G.setAttribute('teinte', new THREE.BufferAttribute(D.teinte, 4, true)); G.setAttribute('aux', new THREE.BufferAttribute(D.aux, 4)); G.setIndex(new THREE.BufferAttribute(I, 1));
        const q = new THREE.Mesh(G, mats[k & 2]); q.receiveShadow = !!(k & 1); q.userData.reflet = false; grp.add(q); delete vrac[k];
      }
    }
    const poser = (geo, o = {}) => { if (!o.cast && !o.seul && !o.reflet && triangles(geo) < 8000) return jeter(geo, null, o); const q = new THREE.Mesh(geo, mats[o.loin ? 2 : 0]); q.castShadow = !!o.cast; q.receiveShadow = !!o.recv; if (o.reflet === false || (geo.index ? geo.index.count : 0) < 24000 && !o.reflet) q.userData.reflet = false; geo.computeBoundingSphere(); (o.loin ? monuments : lointains).push(q); grp.add(q); return q; };
    // instances : L = [matrice] ou [{ m, c }]
    const semer = (geo, L, o = {}) => { if (!L.length) return null; if (!o.cast && !o.mobile && !o.reflet && !L[0].m && triangles(geo) * L.length < 6500) { for (const M of L) jeter(geo, M, o); return null; } const teinte = L[0].m ? 1 : 0, q = new THREE.InstancedMesh(geo, mats[(o.loin ? 2 : 0) + teinte], L.length); L.forEach((e, i) => { q.setMatrixAt(i, e.m || e); if (teinte) q.setColorAt(i, e.c); }); q.castShadow = !!o.cast; q.receiveShadow = !!o.recv; q.frustumCulled = false;
      // petit lot (ignoré par tri.js) : une sphère autour de toutes ses instances, pour ne pas le dessiner hors du champ ni au-delà de la brume
      const nt = (geo.index ? geo.index.count : geo.attributes.position.count) / 3; if (!o.mobile && (o.cast || L.length < 12 || nt * L.length < 12000)) {
        const g = q.geometry = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); if (!geo.boundingSphere) geo.computeBoundingSphere(); const B = new THREE.Box3(), V = new THREE.Vector3(), b = geo.boundingSphere;
        for (const e of L) { const m = e.m || e, k = m.getMaxScaleOnAxis() * b.radius; V.copy(b.center).applyMatrix4(m); B.expandByPoint(V.clone().addScalar(k)); B.expandByPoint(V.addScalar(-k)); } g.boundingSphere = B.getBoundingSphere(new THREE.Sphere()); q.frustumCulled = true; 
      }
      (o.loin ? monuments : q.geometry.boundingSphere && q.frustumCulled ? lointains : []).push(q);
      if (o.reflet === false || nt * L.length < 8000 && !o.reflet) q.userData.reflet = false; if (o.mobile) q.userData.mobile = true; grp.add(q); return q; };
    /* Profil [[écart depuis le bord de route, hauteur], ...] tiré de a à b (mètres) sur les côtés donnés ; les faces regardent à droite du sens de parcours du profil.
       a et b peuvent être négatifs. */
    function ruban(m, a, b, P, S, { cotes = [1, -1], pas = 6, axe = 0 } = {}) {
      const L = []; for (let s = a; s < b; s += pas) L.push(s); L.push(b);
      for (const c of cotes) { let av = null; for (const s of L) { const q = at(s), F = P.map(([o, y]) => { const f = c * (axe ? o : HW + o); return [q.x - T.TY[q.i] * f, y, -(q.y + T.TX[q.i] * f)]; }); if (av) for (let k = 0; k < P.length - 1; k++) { const dy = P[k + 1][1] - P[k][1], dz = P[k + 1][0] - P[k][0], l = Math.hypot(dy, dz) || 1, no = -dy / l * c, nh = dz / l; m.face(S, [av[k], F[k], F[k + 1], av[k + 1]], [-T.TY[q.i] * no, nh, -T.TX[q.i] * no]); } av = F; } }
    }
    return { mat, ici, poser, semer, fondre, ruban, mats };
  }

  // Points lumineux ronds : [x, y, z] three, taille, couleur, mode (0 fixe, 1 lent, 2 rapide, 3 éclair)
  function points(ctx, L) {
    if (!L.length) return; const p = [], c = [], k = [], col = new THREE.Color(); for (const [q, t, h, m = 0] of L) { p.push(...q); col.set(h).convertSRGBToLinear(); c.push(col.r, col.g, col.b); k.push(t, m); }
    const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); F('position', p, 3); F('color', c, 3); F('k', k, 2);
    const m = garde('points', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time }, vertexShader: 'attribute vec3 color;attribute vec2 k;uniform float t;varying vec3 c;void main(){float b=k.y<.5?1.:k.y<1.5?.2+.8*smoothstep(-.2,.6,sin(t*2.4+position.x)):k.y<2.5?.2+.8*step(0.,sin(t*5.+position.x)):step(.93,fract(t*.8+position.x*.13));vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float s=k.x*620./-m.z;c=color*b*min(1.,s*.5+.15);gl_PointSize=clamp(s,2.,54.);}', fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.,a=max(0.,1.-d);gl_FragColor=vec4(c*(a*a*.8+smoothstep(.35,.1,d)*3.),1.);\n#include <encodings_fragment>\n}' }));
    const q = new THREE.Points(g, m); q.frustumCulled = false; q.renderOrder = 4; ctx.grp.add(q); return q;
  }

  // Panneau d'image : canvas dessiné une fois, posé par quads
  const image = (ctx, nom, w, h, f) => garde('im' + nom, () => { const t = ctx.tex(w, h, f); if (document.fonts) document.fonts.load('60px "Dela Gothic One"', '波浜港始終点出口第区').then(() => t.redraw()).catch(() => {}); return t; });
  const ecrit = (g, JP, t, x, y, s, c, max, f) => { g.font = f || `${s}px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y, max); };
  const LAT = s => `800 ${s}px "Saira Condensed","Arial Narrow",sans-serif`;

  /* ================= 3. PORT ================= */
  const EAU = -5;

  // Avant la route : hors de la ville, aucune « ligne droite » n'est annoncée, donc aucun passage piéton n'y est peint (voir route.js)
  Decor.part('tokyo', 'zones', -20, ctx => {
    const plan = Tokyo.plan(ctx); if (!plan.terres) return; const vraie = ctx.curve;
    ctx.curve = i => { const k = vraie(i); return plan.ville(i) || Math.abs(k) > .0121 ? k : .0121; }; ctx.S.vraieCourbe = vraie;
  });

  // Case -> mètre de route le plus proche, pour trier vite de gros maillages
  function reperage(T) {
    const G = new Map(), P = 12, cle = (a, b) => a * 65536 + b; for (let i = 0; i < T.N; i += 2) { const k = cle(Math.floor(T.X[i] / P), Math.floor(T.Y[i] / P)); (G.get(k) || G.set(k, []).get(k)).push(i); }
    let a0 = NaN, b0 = NaN, L = []; // candidats de la dernière case : les triangles se suivent
    return (x, y) => {
      const a = Math.floor(x / P), b = Math.floor(y / P); if (a !== a0 || b !== b0) { a0 = a; b0 = b; L = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const q = G.get(cle(a + u, b + v)); if (q) for (const i of q) L.push(i); } }
      let m = 1e9, j = 0; for (let k = 0; k < L.length; k++) { const i = L[k], dx = T.X[i] - x, dy = T.Y[i] - y, d = dx * dx + dy * dy; if (d < m) { m = d; j = i; } } return j; };
  }
  /* Allège la route d'un circuit long : dalles de trottoir retirées hors de la ville ; bordures rangées par mètre, dessinées seulement près des caméras,
     avec au loin un simple ruban lumineux. */
  function allegerRoute(ctx, plan, Q) {
    const { T, HW, grp, tick, cameras } = ctx, ou = reperage(T), bords = [];
    for (const m of grp.children) {
      if (m.userData.part !== 'route' || !m.isMesh || m.isInstancedMesh || !m.geometry.attributes.aux || !m.geometry.index) continue;
      const p = m.geometry.attributes.position.array, I = m.geometry.index.array, n = I.length;
      if (!m.castShadow) { const K = []; for (let i = 0; i < n; i += 3) { const a = I[i] * 3; if (plan.ville(ou(p[a], -p[a + 2]))) K.push(I[i], I[i + 1], I[i + 2]); } m.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(K), 1)); if (!K.length) m.visible = false; continue; }
      const PAS = 16, B = []; for (let i = 0; i < n; i += 3) { const a = I[i] * 3, k = Math.floor(ou(p[a], -p[a + 2]) / PAS); (B[k] || (B[k] = [])).push(I[i], I[i + 1], I[i + 2]); }
      const R = new Uint32Array(n), deb = []; let o = 0; for (let k = 0; k < B.length; k++) { deb[k] = o; if (B[k]) { R.set(B[k], o); o += B[k].length; } } deb[B.length] = o; for (let k = 0; k < deb.length; k++) if (deb[k] === undefined) deb[k] = 0;
      m.geometry.setIndex(new THREE.BufferAttribute(R, 1)); bords.push({ g: m.geometry, deb, k0: B.findIndex(Boolean), k1: B.length, PAS, m });
    }
    if (!bords.length) return;
    // ruban lointain, logé à l'intérieur du vrai tube et du vrai muret
    const neons = [st('#ff2d95', { em: 2.4 }), st('#19d3ff', { em: 2.4 })], mur = [st('#ff2d95', { em: .18 }), st('#19d3ff', { em: .18 })], L = mod(m => { for (let k = 0; k * 24 < T.N; k++) for (const c of [1, -1]) { const a = k * 24, b = Math.min(T.N - 1, a + 24), g = Math.floor(k + (c > 0 ? 1 : 0)); if (T.coupe >= a && T.coupe < b) continue; Q.ruban(m, a, b, [[.13, .65], [.13, .675]], neons[g % 2], { cotes: [c], pas: 4 }); if (g % 4 !== 3) Q.ruban(m, a, b, [[.3, .02], [.3, .74], [.42, .74]], mur[g % 2], { cotes: [c], pas: 4 }); } });
    Q.poser(L); let pc = '';
    tick(() => {
      const cams = cameras(), s = cams.map(c => (c.x / 6 | 0) + ',' + (c.z / 6 | 0)).join(); if (s === pc) return; pc = s;
      const ks = cams.map(c => { let m = 1e9, j = 0; for (let i = 0; i < T.N; i += 4) { const d = (T.X[i] - c.x) ** 2 + (T.Y[i] + c.z) ** 2; if (d < m) { m = d; j = i; } } return [j, m]; });
      for (const b of bords) { let a = 1e9, z = -1; for (const [j, d] of ks) { if (d > 250000) { a = 0; z = 1e9; continue; } for (const w of [0, T.N, -T.N]) { const u = Math.max(b.k0, Math.floor((j + w - 190) / b.PAS)), v = Math.min(b.k1, Math.ceil((j + w + 190) / b.PAS)); if (v > u) { a = Math.min(a, u); z = Math.max(z, v); } } } if (z < 0) { b.m.visible = false; continue; } a = Math.max(a, b.k0); z = Math.min(z, b.k1); b.m.visible = true; b.g.setDrawRange(b.deb[a], b.deb[z] - b.deb[a]); }
    });
  }

  /* ---------- eau : reflet de la ville pris dans le miroir de la route, vagues, traînées ---------- */
  function eau(ctx, B) {
    const uni = RouteKit.bitume('tokyo').userData.uni, [x0, y0, x1, y1] = B, g = new THREE.PlaneGeometry(x1 - x0, y1 - y0, 1, 1).rotateX(-PI / 2).translate((x0 + x1) / 2, EAU, -(y0 + y1) / 2);
    const m = garde('eau', () => new THREE.ShaderMaterial({
      uniforms: { t: Decor.time, tMir: uni.tMir, uMir: uni.uMir, on: uni.uMirOn }, vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float t,on;uniform sampler2D tMir;uniform mat4 uMir;varying vec3 w;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float vague(vec2 p){return n(p*.11+vec2(t*.22,t*.1))*1.2+n(p*.37-vec2(t*.4,-t*.25))*.45+n(p*1.1+vec2(-t*.7,t*.5))*.16;}
        void main(){
          vec3 V=w-cameraPosition;float l=length(V),det=1./(1.+l*.018);vec2 e=vec2(.12+l*.003,0.);float a=vague(w.xz);
          vec2 p=vec2(vague(w.xz+e.xy)-a,vague(w.xz+e.yx)-a)/e.x*det*.55;vec3 N=normalize(vec3(-p.x,1.,-p.y));V/=l;
          float f=pow(1.-clamp(dot(-V,N),0.,1.),3.);vec3 c=vec3(.006,.013,.03);
          vec3 loin=mix(vec3(.10,.03,.13),vec3(.03,.02,.08),clamp(-V.y*3.,0.,1.));float mir=step(.5,on)*step(0.,cameraPosition.y);
          if(on>.5&&cameraPosition.y>0.){float k=cameraPosition.y/(cameraPosition.y-w.y);vec4 q=uMir*vec4(cameraPosition+(w-cameraPosition)*k*.9995,1.);vec2 u=q.xy/q.w;u.x+=p.x*.035;u.y+=p.y*.05;vec3 r=vec3(0.);
            for(int i=0;i<5;i++){float d=(float(i)-1.6)*.022;r+=texture2D(tMir,clamp(u+vec2(p.x*d,d),.002,.998),2.2).rgb;}loin=r/5.*1.25;}
          if(mir<.5){ // qualités basses, sans miroir : nuit bleue, clapot, et les lumières de l'autre rive étirées en colonnes
            loin=mix(vec3(.040,.034,.075),vec3(.010,.016,.040),clamp(-V.y*3.,0.,1.));
            float az=atan(V.x,V.z)*46.+p.x*2.2,co=floor(az),k=h(vec2(co,7.)),bande=1.-abs(fract(az)-.5)*2.,lg=smoothstep(.34*(.25+k),.0,-V.y);
            vec3 te=k<.5?vec3(1.,.62,.28):k<.72?vec3(.25,.75,1.):k<.88?vec3(1.,.25,.6):vec3(.8,.85,1.);
            loin+=te*step(.42,h(vec2(co,3.)))*bande*bande*lg*(.35+.9*smoothstep(.75,1.5,a))*.34;loin*=.8+.5*smoothstep(.5,1.5,a);}
          c+=loin*(.12+.88*f);c+=vec3(.5,.55,.8)*.05*smoothstep(1.35,1.65,a+.25*n(w.xz*3.))*det;
          c=mix(c,mir>.5?vec3(.022,.008,.045):vec3(.020,.014,.040),smoothstep(250.,1900.,l)*.9);
          gl_FragColor=vec4(c,1.);
          #include <encodings_fragment>
        }` }));
    const q = new THREE.Mesh(g, m); q.userData.reflet = false; q.renderOrder = -2; ctx.grp.add(q);
  }

  /* ---------- terre-pleins et murs de quai ---------- */
  function terrePleins(ctx, plan, Q, sol) {
    const c = couleurs();
    for (const k in plan.terres) { const P = plan.terres[k], g = new THREE.ShapeGeometry(Cars.poly(P)).rotateX(-PI / 2).translate(0, k === 'digue' ? -.1 : -.12, 0); const dalle = ctx.add(g, k === 'ville' ? sol.material : garde('quai', () => { const m = sol.material.clone(); m.onBeforeCompile = sol.material.onBeforeCompile; m.customProgramCacheKey = sol.material.customProgramCacheKey; m.extensions = sol.material.extensions; return m; }));  dalle.userData.reflet = false; }
    const def = [], g = mod(m => {
      for (const k in plan.terres) {
        const P = plan.terres[k]; let aire = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; aire += p[0] * q[1] - q[0] * p[1]; }); const s = Math.sign(aire);
        P.forEach((p, i) => { const q = P[(i + 1) % P.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < .5 || l > 900) return; const nx = dy / l * s, ny = -dx / l * s;
          m.face(c.betonS, [[p[0], -.12, -p[1]], [q[0], -.12, -q[1]], [q[0], EAU - .5, -q[1]], [p[0], EAU - .5, -p[1]]], [nx, 0, -ny]);
          const N = Math.max(1, Math.round(l / 12)), a = Math.atan2(dy, dx) + (s > 0 ? PI : 0); const libre = (x, y) => ctx.clear(x, y, ctx.HW + 2.5); // le bord s'arrête de chaque côté de la route
          { const K = Math.max(1, Math.round(l / 2)), pt = t => [p[0] + dx * t, .02, -(p[1] + dy * t)]; let d0 = -1; for (let j = 0; j <= K; j++) { const o = j < K && libre(p[0] + dx * (j + .5) / K, p[1] + dy * (j + .5) / K); if (o && d0 < 0) d0 = j; if (!o && d0 >= 0) { poutre(m, c.beton, pt(d0 / K), pt(j / K), .9, .5); d0 = -1; } } }
          m.face(k === 'parc' ? c.ledR : c.ledB, [[p[0] + nx * .48, -.5, -(p[1] + ny * .48)], [q[0] + nx * .48, -.5, -(q[1] + ny * .48)], [q[0] + nx * .48, -.6, -(q[1] + ny * .48)], [p[0] + nx * .48, -.6, -(p[1] + ny * .48)]], [nx, 0, -ny]);
          for (let j = 0; j < N; j++) { const t = (j + .5) / N, x = p[0] + dx * t, y = p[1] + dy * t; if (!ctx.clear(x, y, 170) && libre(x, y)) def.push(Q.mat(x, y, 0, a)); } });
      }
    }); Q.poser(g, { reflet: false });
    // défenses en caoutchouc et bittes d'amarrage
    Q.semer(mod(m => { for (const y of [-1.5, -2.9]) { m.tore(c.noir, .5, .2, 0, y, .75, 12, 6); } m.bloc(c.acierS, .3, 3, .25, 0, -2.2, .4); m.tour(c.jaune, [[.3, 0], [.2, .12], [.17, .45], [.34, .55], [.3, .68], [0, .7]], 3, .25, -.9, 10); }), def, { reflet: false });
  }

  /* ---------- voie rapide : accotements, garde-corps, lampadaires, écrans antibruit ---------- */
  function voieRapide(ctx, plan, Q) {
    const { T, HW, S } = ctx, c = couleurs(), z = plan.z, lampes = [], rails = [], ecrans = [], bandes = [];
    // la digue : route seule entre deux eaux
    const larg = i => plan.est(i, 'pont') ? 3.3 : 7.6;
    Q.poser(mod(m => {
      for (const q of plan.zones) { if (q.nom === 'ville' || q.nom === 'tunnel') continue; const b = Math.min(q.b, T.coupe), w = larg(q.a); Q.ruban(m, q.a, b, [[.5, .05], [w, .05]], c.asphalte, { pas: 5 }); Q.ruban(m, q.a, b, [[.72, .062], [.86, .062]], st('#c9cdd4', { em: .08 }), { pas: 6 }); if (q.nom !== 'pont') Q.ruban(m, q.a, b, [[w, .05], [w, .32], [w + .4, .32], [w + .4, -.2]], c.beton, { pas: 5 }); }
      // hachures jaunes sur l'accotement
    }), { recv: 1, reflet: false });
    const L = z.rapide; for (let s = L.a + 6; s < L.b; s += 8) { if (s > L.b - 110) rails.push(Q.ici(s, HW + 7.9, .3)); rails.push(Q.ici(s, -HW - 7.9, .3, PI)); if (s < L.b - 114) ecrans.push(Q.ici(s, HW + 7.8, .3)); }
    for (let s = L.a + 14; s < L.b - 10; s += 30) lampes.push(Q.ici(s, -HW - 7.2, 0, PI));
    for (const n of ['conteneurs', 'raffinerie', 'quais', 'arrivee']) { const q = z[n]; for (let s = q.a + 16; s < Math.min(q.b, T.coupe - 6); s += 36) { if (n === 'arrivee' && Math.abs(s - plan.fin) < 20) continue; const k = (s / 36 | 0) % 2 ? 1 : -1; lampes.push(Q.ici(s, k * (HW + 6.6), 0, k < 0 ? PI : 0)); } for (let s = q.a + 5; s < Math.min(q.b, T.coupe - 4); s += 8) for (const k of [1, -1]) if (n !== 'arrivee') rails.push(Q.ici(s, k * (HW + 7.8), .3, k < 0 ? PI : 0)); }
    // garde-corps : montants inclinés, trois lisses, filet lumineux ; z du modèle vers l'extérieur
    S.rail = garde('rail', () => mod(m => { for (let k = 0; k < 4; k++) { const x = -3 + k * 2; poutre(m, c.acier, [x, 0, 0], [x, 1.15, -.18], .1, .16, .07, .1); } for (const [y, zz] of [[.45, -.05], [.78, -.1]]) m.tige(c.acier, [-4.05, y, zz], [4.05, y, zz], .035, 5); m.bloc(c.acier, 8.1, .08, .16, 0, 1.17, -.18); m.bloc(st('#22d6ff', { em: 1.6 }), 8.1, .03, .03, 0, 1.11, -.1, 0, 'ra'); }));
    Q.semer(S.rail, rails, { reflet: false });
    // mât courbe à deux rubans lumineux, tête au-dessus de la voie
    Q.semer(garde('mat', () => mod(m => { const P = []; for (let k = 0; k <= 8; k++) { const t = k / 8; P.push([0, .2 + 9.6 * Math.sin(t * 1.35) / Math.sin(1.35), -4.6 * t * t * t]); } for (let k = 1; k < P.length; k++) { poutre(m, c.acier, P[k - 1], P[k], .26 - k * .016, .3 - k * .02, .26 - (k + 1) * .016, .3 - (k + 1) * .02); m.tige(st('#ffd9a0', { em: 2 }), [P[k - 1][0] + .13, P[k - 1][1], P[k - 1][2]], [P[k][0] + .13, P[k][1], P[k][2]], .02, 3); } m.bloc(c.betonS, .7, .5, .7, 0, .2, 0, .05); m.bloc(c.acierS, .4, .14, 1.7, 0, 9.74, -5.1, .03); m.dalle(c.lampe, .3, 1.5, 0, 9.66, -5.1, true); })), lampes);
    const taches = lampes.map(q => { const e = q.elements; return { x: e[12] - e[8] * 5, y: -(e[14] - e[10] * 5) }; }); ctx.pools(taches, 20, '#ffcf8a', .22);
    // écrans antibruit vitrés et cintrés
    Q.semer(mod(m => { const P = [[1, 0], [2.6, .05], [4, -.35], [5, -1.1]]; for (const x of [-4, 0]) for (let k = 0; k < 3; k++) poutre(m, c.acier, [x, k ? P[k - 1][0] : 0, k ? P[k - 1][1] + .2 : .2], [x, P[k][0], P[k][1] + .2], .12, .18); for (const x of [-4, 0]) poutre(m, c.acier, [x, 4, -.15], [x, 5, -.9], .12, .16); m.bloc(c.beton, 8.02, 1, .2, 0, .5, .2); for (let k = 0; k < 3; k++) for (const x of [-2, 2]) { const [a, u] = P[k], [b, v] = P[k + 1], S1 = st(k ? '#2a5f7a' : '#1f4058', { rough: .12, metal: .5, em: .12 }), n = Math.hypot(b - a, v - u); m.face(S1, [[x - 1.94, a + .04, u + .16], [x + 1.94, a + .04, u + .16], [x + 1.94, b - .04, v + .16], [x - 1.94, b - .04, v + .16]], [0, (v - u) / n, -(b - a) / n]); m.face(S1, [[x - 1.94, a + .04, u + .18], [x + 1.94, a + .04, u + .18], [x + 1.94, b - .04, v + .18], [x - 1.94, b - .04, v + .18]], [0, -(v - u) / n, (b - a) / n]); } m.bloc(c.ledR, 8.02, .05, .05, 0, 5.02, -.92); }), ecrans);
  }

  /* ---------- tunnel de la baie ---------- */
  function tunnel(ctx, plan, Q) {
    const { T, HW, at, tick, cameras, grp } = ctx, c = couleurs(), z = plan.z.tunnel, n = Math.floor((z.b - z.a) / 8), W = 9.7, HP = 3.5, HT = 8.5;
    (T.toits ||= {}).tunnel = [z.a - 2, z.b + 2, 7.9]; // plafond, pour les caméras
    // paroi intérieure : droite jusqu'à 3,5 m puis voûte surbaissée
    const V = k => { const t = k / 9 * PI / 2; return [W * Math.cos(t) ** .72, HP + (HT - HP) * Math.sin(t) ** .8]; }, tout = [], arcs = [], fans = [], niches = [], fleches = [], teintes = ['#19d3ff', '#3f6bff', '#8a4bff', '#ff2d95', '#ff5a3c', '#ffb52e', '#2dffb3'].map(h => ctx.lin(h));
    for (let k = 0; k < n; k++) { const s = z.a + 4 + k * 8, f = k / n * teintes.length, a = teintes[Math.floor(f) % 7], b = teintes[(Math.floor(f) + 1) % 7]; tout.push(Q.ici(s)); arcs.push({ m: Q.ici(s), c: a.clone().lerp(b, f % 1) }); if (k % 5 === 2) fans.push(Q.ici(s)); if (k % 6 === 3) niches.push(Q.ici(s, 0, 0, k % 12 === 3 ? 0 : PI)); if (k % 9 === 6) fleches.push(Q.ici(s)); }
    Q.semer(mod(m => {
      const voute = st('#262b3a', { rough: .55, em: .1 }), cote = st('#39405a', { rough: .5, em: .1 }), fil = i => st('#22d6ff', { em: 3.2, anim: 3 + (i % 8) / 8.01 });
      for (const s of [1, -1]) {
        // trottoir de service, caniveau technique, panneaux émaillés
        m.bloc(c.betonS, 8.04, .5, W - HW - .5, 0, .25, s * (W + HW + .5) / 2, 0, s > 0 ? 'hr' : 'ha'); m.face(c.noir, [[-4.02, 0, s * W], [4.02, 0, s * W], [4.02, HP, s * W], [-4.02, HP, s * W]], [0, 0, -s]);
        // carreaux émaillés, de plus en plus sales vers le bas : crasse des roues, coulures sous les joints, un carreau remplacé de temps en temps
        for (let k = 0; k < 4; k++) for (const [y0, y1, col, ru, em] of [[.56, .92, '#4f5660', .6, .05], [.93, 1.4, '#7d8b9b', .38, .09], [1.41, 1.95, '#98aabf', .24, .12], [2.0, 2.67, '#cbd5e2', .18, .17], [2.68, 3.36, '#dfe7f1', .16, .2]]) m.bloc(st((k * 3 + y0 * 7 + (s > 0 ? 1 : 0) | 0) % 9 === 4 ? '#b9b7a4' : col, { rough: ru, em }), 1.95, y1 - y0, .06, -3 + k * 2, (y0 + y1) / 2, s * (W - .05), .015, s > 0 ? 'rgdbh' : 'agdbh');
        { const J = st('#39424f', { rough: .7 }), zz = s * (W - .084), F = (S, x0, x1, y0, y1) => m.face(S, [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]], [0, 0, -s]);
          for (let k = 0; k < 4; k++) { for (const d of [-.33, .33]) F(J, -3 + k * 2 + d - .008, -3 + k * 2 + d + .008, .93, 3.36); for (const y of [1.16, 1.68, 2.33, 3.02]) F(J, -3.97 + k * 2, -2.03 + k * 2, y - .007, y + .007); }
          for (const [x, y, h, l] of [[-3.3, 3.36, .9, .05], [-2.7, 1.95, .7, .08], [-1.1, 3.36, 1.25, .04], [-.4, 1.95, .5, .06], [.9, 3.36, .7, .07], [1.7, 1.95, .8, .05], [2.6, 3.36, 1.1, .05], [3.4, 1.95, .6, .09]]) F(st(y > 2 ? '#b4bfcc' : '#76838f', { rough: .5, em: .13 }), s * x - l / 2, s * x + l / 2, y - h, y);
          // conduite d'incendie, colliers, gaine et boîtier au-dessus du trottoir
          m.tige(c.rouge, [-4.02, .74, s * (W - .2)], [4.02, .74, s * (W - .2)], .055, 6); for (const x of [-3, -1, 1, 3]) m.bloc(c.acierS, .06, .2, .2, x, .74, s * (W - .15), 0); m.tige(c.noir, [-4.02, 3.62, s * (W - .16)], [4.02, 3.62, s * (W - .16)], .03, 5); m.bloc(c.acierS, .34, .26, .14, 2.4, 3.66, s * (W - .16), .015); }
        for (let i = 0; i < 8; i++) { m.bloc(fil(s > 0 ? i : i), 1, .09, .06, -3.5 + i, 3.44, s * (W - .1), 0, 'rahb'); m.bloc(st('#ff2d95', { em: 2.4 }), 1, .05, .04, -3.5 + i, .54, s * (HW + .62), 0, 'hra'); }
        for (let k = 0; k < 9; k++) { const [a, u] = V(k), [b, v] = V(k + 1), l = Math.hypot(a - b, v - u); m.face(k < 2 ? cote : voute, [[-4.03, u, s * a], [4.03, u, s * a], [4.03, v, s * b], [-4.03, v, s * b]], [0, -(a - b) / l, -s * (v - u) / l]); }
        // nervures, chemins de câbles, luminaires en bandes
        for (const x of [-4, -1.33, 1.33]) for (let k = 0; k < 9; k++) { const [a, u] = V(k), [b, v] = V(k + 1); poutre(m, st('#1b2030', { rough: .4, metal: .4 }), [x, u, s * a], [x, v, s * b], x < -3 ? .34 : .16, x < -3 ? .3 : .16); }
        m.bloc(c.acierS, 8.04, .06, .5, 0, 7.05, s * 6.9); for (const d of [-.16, 0, .16]) m.tige(c.noir, [-4.02, 7.12, s * 6.9 + d], [4.02, 7.12, s * 6.9 + d], .05, 4); for (const x of [-2.7, 1.3]) poutre(m, c.acier, [x, 7.05, s * 6.9], [x, 7.9, s * 6.6], .05);
        for (const x of [-2, 2]) { m.bloc(c.acierS, 2.7, .1, .42, x, HT - .28, s * 3.1, .02); m.dalle(st('#f2f7ff', { em: 4 }), 2.5, .26, x, HT - .335, s * 3.1, true); }
      }
      m.bloc(c.acierS, 8.04, .12, .7, 0, HT - .16, 0); for (let i = 0; i < 8; i++) m.dalle(st('#ff2d95', { em: 2.4, anim: 3 + ((i * 3) % 8) / 8.01 }), .9, .1, -3.5 + i, HT - .225, 0, true);
    }), tout);
    // arceaux de lumière colorée
    Q.semer(mod(m => { const S = st('#ffffff', { em: 3.4, tint: 1 }), D = st('#ffffff', { em: .55, tint: 1 }); for (const s of [1, -1]) { m.bloc(S, .1, 2.86, .08, 0, 2, s * (W - .12), 0, 'gdra'); for (const x of [-1, 1]) m.bloc(D, .035, 2.8, .05, x * .16, 2, s * (W - .11), 0, 'gdra'); for (let k = 0; k < 9; k++) { const [a, u] = V(k), [b, v] = V(k + 1), q = .975; poutre(m, S, [0, u * q + .02, s * a * q], [0, v * q + .02, s * b * q], .1, .08); } } }), arcs);
    // accélérateurs d'air sous la voûte
    Q.semer(mod(m => { for (const s of [1, -1]) { const y = 7.42, zz = s * 1.35, R = .52; for (let k = 0; k < 18; k++) { const a = k / 18 * TAU, b = (k + 1) / 18 * TAU, P = (w, x, r) => [x, y + Math.sin(w) * r, zz + Math.cos(w) * r], e = (a + b) / 2; m.face(c.acier, [P(a, -1.5, R), P(b, -1.5, R), P(b, 1.5, R), P(a, 1.5, R)], [0, Math.sin(e), Math.cos(e)]); for (const x of [-1.5, 1.5]) { m.face(c.jaune, [P(a, x, R), P(b, x, R), P(b, x * .97, R * .84), P(a, x * .97, R * .84)], [Math.sign(x), 0, 0]); m.face(c.noir, [P(a, x * .8, R * .84), P(b, x * .8, R * .84), [x * .8, y, zz]], [Math.sign(x), 0, 0]); } } for (const x of [-1, 1]) poutre(m, c.acier, [x, y + R, zz], [x, HT, zz], .08); } }), fans, { reflet: false });
    // niches de secours : armoire, téléphone, issue verte
    Q.semer(mod(m => { const zz = W - .16; m.bloc(c.orange, 1.1, 1.5, .24, -1, 1.35, zz, .03); m.plaque(st('#ffffff', { em: 1.6 }), .8, .3, -1, 1.85, zz - .13, true); m.bloc(c.rouge, .4, .5, .06, -1, 1.2, zz - .14, .02); m.bloc(c.noir, 1.7, 2.5, .1, 1.4, 1.75, zz, .02); m.bloc(st('#0f8a52', { em: .5 }), 1.4, 2.2, .06, 1.4, 1.66, zz - .06, .02); m.bloc(st('#1cff8e', { em: 2 }), 1.9, .62, .22, 1.4, 3.35, zz - .1, .03); m.plaque(st('#f2fff8', { em: 2.4 }), .3, .34, .85, 3.35, zz - .22, true); m.plaque(st('#f2fff8', { em: 2.4 }), .8, .12, 1.6, 3.35, zz - .22, true); }), niches);
    // flèches d'affectation des voies
    Q.semer(mod(m => { m.bloc(c.acierS, .14, .1, 11, 0, 7.75, 0); for (const zz of [-4.4, 0, 4.4]) { m.bloc(c.noir, .16, .74, 1.5, -.06, 7.26, zz, .02); const x = -.16, S = zz ? c.ledG : st('#ffb52e', { em: 3, anim: 1 }), N = [-1, 0, 0]; m.face(S, [[x, 7.5, zz - .07], [x, 7.5, zz + .07], [x, 7.14, zz + .07], [x, 7.14, zz - .07]], N); m.face(S, [[x, 6.98, zz], [x, 7.2, zz - .24], [x, 7.2, zz + .24]], N); } }), fleches);
    // coque extérieure et têtes de tunnel
    Q.poser(mod(m => {
      Q.ruban(m, z.a, z.b, [[0, HT + 1.4], [W + 2.2, HT + 1], [W + 2.2, 5], [W + 6, 3.4], [W + 9, -.1]], st('#2f4a38', { rough: .95 }), { axe: 1, pas: 14 }); Q.ruban(m, z.a, z.b, [[W + 2.3, HT + 1.1], [W + 2.3, HT + .8]], c.ledB, { axe: 1, pas: 14 });
      for (const [s, d] of [[z.a, -1], [z.b, 1]]) { const q = at(s); m.avec(Q.mat(q.x, q.y, 0, q.h + (d > 0 ? PI : 0)), () => tete(m, c, V, W, HT)); }
    }), { recv: 1 });
    // enseigne des têtes
    const T1 = image(ctx, 'tunnel', 1024, 160, (g, w, h) => { g.fillStyle = '#0b1230'; g.fillRect(0, 0, w, h); g.strokeStyle = '#22d6ff'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); ecrit(g, ctx.JP, '波浜トンネル', 330, 84, 84, '#ffffff', 580); ecrit(g, ctx.JP, 'NAMIHAMA  490 m', 810, 84, 0, '#22d6ff', 380, LAT(64)); }), LQ = [];
    for (const [s, d] of [[z.a - 1.6, 1], [z.b + 1.6, -1]]) { const q = at(s); LQ.push([[at(s - d * .0).x - Math.cos(q.h) * d * .3, HT + 2.35, -q.y + Math.sin(q.h) * d * .3], [Math.sin(q.h) * 8.6 * d, 0, Math.cos(q.h) * 8.6 * d], [0, 1.25, 0], 0, 0, 1, 1]); } ctx.quads(LQ, garde('mTunnel', () => ctx.glow('#ffffff', 1.15, { map: T1 })), { noRecv: 1 });
    // pas de pluie sous la voûte
    let pluies = null; tick(() => { if (!ctx.rain) return; pluies = pluies || grp.children.filter(o => o.material && o.material.uniforms && o.material.uniforms.o === ctx.rain.material.uniforms.o); const cams = cameras(), dedans = cams.length && cams.every(p => { const i = Math.round((z.a + z.b) / 2); let m = 1e9, j = 0; if (Math.hypot(p.x - T.X[i], -p.z - T.Y[i]) > 280 || p.y > 9) return false; for (let k = z.a - 6; k <= z.b + 6; k += 3) { const d = (p.x - T.X[k]) ** 2 + (p.z + T.Y[k]) ** 2; if (d < m) { m = d; j = k; } } return m < 144 && j > z.a + 1 && j < z.b - 1; }); for (const q of pluies) q.visible = !dedans; });
  }
  // Tête de tunnel : façade à lames, cadre lumineux ; la route arrive par -x
  function tete(m, c, V, W, HT) {
    const S = st('#8d93a6', { rough: .7 }), D = st('#4a5064', { rough: .7 });
    for (const s of [1, -1]) {
      for (let k = 0; k < 9; k++) { const [a, u] = V(k), [b, v] = V(k + 1), P = [[-1.2, u, s * a], [-1.2, v, s * b], [-1.2, HT + 3.8, s * b], [-1.2, HT + 3.8, s * a]]; m.face(S, P, [-1, 0, 0]); poutre(m, k % 2 ? c.ledR : c.ledB, [-1.26, u, s * a], [-1.26, v, s * b], .16, .16); const l = Math.hypot(a - b, v - u); m.face(D, [[-1.2, u, s * a], [.2, u, s * a], [.2, v, s * b], [-1.2, v, s * b]], [0, -(a - b) / l, -s * (v - u) / l]); }
      m.bloc(c.ledB, .16, 3.5, .16, -1.26, 1.8, s * W); m.face(S, [[-1.2, -.1, s * W], [-1.2, HT + 3.8, s * W], [-1.2, HT + 3.8, s * 13], [-1.2, -.1, s * 16.5]], [-1, 0, 0]); m.face(D, [[-1.2, 0, s * W], [.2, 0, s * W], [.2, 3.5, s * W], [-1.2, 3.5, s * W]], [0, 0, -s]);
      for (let k = 0; k < 4; k++) poutre(m, D, [-1.5, 0, s * (10.6 + k * 1.4)], [-1.5, HT + 2.6 - k * 1.4, s * (10.3 + k * .75)], .24, .6);
      // murs en aile avec flèches lumineuses
      for (let k = 0; k < 5; k++) { const x = -3 - k * 3.4, h = 5.2 - k * .9, zz = s * (HW2 + 8.4 + k * .2); m.bloc(D, 3.3, h, .5, x, h / 2, zz, .03); m.bloc(c.ledR, 3.3, .06, .1, x, h + .03, zz - s * .2); }
      m.face(D, [[-1.2, HT + 3.8, s * 13], [-1.2, HT + 3.8, 0], [6, HT + 1.2, 0], [6, HT + 1.2, s * 12]], [.3, 1, 0]);
    }
    m.bloc(D, .5, .5, 27, -1.2, HT + 3.9, 0, .04); m.bloc(c.ledB, .1, .1, 26.6, -1.48, HT + 3.9, 0); m.bloc(D, .3, 2.7, 17.6, -1.2, HT + 2.35, 0, .04);
  }
  const HW2 = 7.5;

  /* ---------- pont de la baie : haubans, deux pylônes en losange ---------- */
  function pont(ctx, plan, Q) {
    const { HW, at, T } = ctx, c = couleurs(), z = plan.z.pont, L = z.b - z.a, py = [z.a + L * .27, z.a + L * .75].map(Math.round), rails = [], feux = [], bas = [], F = HW + 3.5;
    for (let s = z.a + 4; s < z.b; s += 8) for (const k of [1, -1]) rails.push(Q.ici(s, k * (HW + 3.25), .05, k < 0 ? PI : 0)); Q.semer(ctx.S.rail, rails, { reflet: false });
    // tablier : rives profilées, sous-face, filets lumineux
    Q.poser(mod(m => {
      Q.ruban(m, z.a - 2, z.b + 2, [[3.3, .05], [3.4, .3], [3.75, .3], [4.3, -.6], [1, -2.8], [-HW, -2.8]], st('#5d6478', { rough: .6 }), { pas: 10 }); Q.ruban(m, z.a, z.b, [[4.04, -.12], [4.1, -.22]], st('#22d6ff', { em: 3 }), { pas: 10 });
      for (let s = z.a + 6; s < z.b; s += 28) for (const k of [1, -1]) { const q = at(s, k * (HW + 4.1)); m.avec(Q.mat(q.x, q.y, 0, q.h), () => m.bloc(c.lampe, .5, .1, .1, 0, -.4, 0)); }
      for (const s of [z.a + 8, z.a + 60, z.b - 60, z.b - 8]) { const q = at(s); m.avec(Q.mat(q.x, q.y, 0, q.h), () => { for (const k of [1, -1]) poutre(m, c.beton, [0, EAU - 1, k * 5], [0, -2.6, k * 5], 2.4, 2.4); m.bloc(c.beton, 3, 1.4, 17, 0, -2.6, 0); }); }
    }));
    // pylônes et haubans : hors brume, pour qu'on les voie de tout le port
    const H = 94, tetes = (k) => 60 + k * 2.7, S1 = st('#aeb6cc', { rough: .5, em: .2 }), S2 = st('#7f88a4', { rough: .5, em: .16 });
    const g = mod(m => {
      for (const s of py) {
        const q = at(s); m.avec(Q.mat(q.x, q.y, 0, q.h), () => {
          for (const k of [1, -1]) {
            poutre(m, S2, [0, EAU - 1, k * (HW + 3.4)], [0, 2, k * (HW + 6.6)], 5, 3.4, 4.4, 2.8); poutre(m, S1, [0, 2, k * (HW + 6.6)], [0, 57, k * 1.7], 4.4, 2.8, 3.2, 2.1); poutre(m, S1, [0, 57, k * 1.45], [0, H, k * 1.05], 3.2, 1.9, 2.4, 1.5, true);
            // arêtes lumineuses
            for (const x of [-1, 1]) { const N = 12; for (let i = 0; i < N; i++) { const t = i / N, u = (i + 1) / N, P = t => [x * (2.2 - .6 * t) * 1.02, 2 + 55 * t, k * (HW + 6.6 + (1.7 - HW - 6.6) * t + 1.35 - .35 * t)]; poutre(m, st(i < 6 ? '#19d3ff' : '#8a4bff', { em: 2.8, anim: 3 + (i / N) * .99 }), P(t), P(u), .16); } }
            m.bloc(S2, 9, 3.4, 7, 0, EAU + .4, k * (HW + 3.5), .3); m.bloc(st('#ffb52e', { em: 2 }), 9.1, .16, 7.1, 0, EAU + 1.6, k * (HW + 3.5));
          }
          m.bloc(S1, 2.6, 2.6, 2 * HW + 9.4, 0, 14.2, 0, .1); m.bloc(st('#ff2d95', { em: 3 }), 2.7, .14, 2 * HW + 9.2, 0, 12.86, 0); m.bloc(S1, 2.2, 2, 9, 0, 40, 0, .1); for (let y = 60; y < H; y += 4) m.bloc(y % 8 ? S2 : st('#e6f0ff', { em: 1.6 }), 2, y % 8 ? 1 : .3, 2, 0, y, 0); m.bloc(c.acier, .2, 9, .2, 0, H + 4, 0);
          for (const x of [-1.32, 1.32]) [...'波浜大橋'].forEach((ch, i) => m.dans(x, 14.2, (1.5 - i) * 2.3 * Math.sign(x), x < 0 ? -PI / 2 : PI / 2, () => m.lettre(st('#ffffff', { em: 2.6 }), st('#ff2d95', { em: 1.4 }), ch, 1.9, .16, 0, 0, .04)));
        });
        feux.push([[q.x, H + 9, -q.y], 5, '#ff2a1a', 1], [[q.x, 58, -q.y], 3, '#ff2a1a', 1]);
        for (const e of [1, -1]) for (let k = 0; k < 12; k++) for (const w of [1, -1]) { // éventail de haubans, onde de lumière qui monte
          const p = at(s + e * (13 + k * 10.2), w * (HW + 3.05)), h = tetes(k), A0 = [p.x, .5, -p.y], B0 = [q.x - T.TY[q.i] * w * 1.2, h, -(q.y + T.TX[q.i] * w * 1.2)], N = 7;
          for (let i = 0; i < N; i++) { const t = i / N, u = (i + 1) / N, P = t => A0.map((v, j) => v + (B0[j] - v) * t); poutre(m, st(k % 3 ? '#cfe2ff' : '#7fe9ff', { em: .75, anim: 3 + (1 - (i + k * .35) / N % 1) * .98 }), P(t), P(u), .13); } m.tige(c.acierS, [A0[0], .1, A0[2]], [A0[0], 1.5, A0[2]], .16, 6);
        }
      }
    }); Q.poser(g, { loin: 1 }); return feux;
  }

  /* ---------- conteneurs : piles, matière ondulée ---------- */
  const TEINTES = ['#b8322a', '#1f5fa8', '#d8752a', '#2f8a5a', '#d9b13a', '#8a93a0', '#7a2f5a', '#1d8c9c', '#e6e2d8', '#3d4a66'];
  const matConteneur = () => garde('conteneur', () => { const m = new THREE.MeshStandardMaterial({ roughness: .55, metalness: .25, envMapIntensity: .5 }); m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 vO,vN0,vTg;varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vN0=normal;vTg=normalize(normalMatrix*mat3(instanceMatrix)*(abs(normal.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.)));vH=fract(instanceMatrix[3].x*.31+instanceMatrix[3].y*.77+instanceMatrix[3].z*.53);');
      s.fragmentShader = 'varying vec3 vO,vN0,vTg;varying float vH;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float bout=step(.5,abs(vN0.x)),dessus=step(.5,vN0.y),u=mix(vO.x,vO.z,bout),y=vO.y,pas=.28,fw=fwidth(u)/pas,vis=1.-smoothstep(.25,.7,fw);
          float cadre=max(step(2.44,y),step(y,.16));cadre=max(cadre,mix(step(5.95,abs(vO.x)),step(1.1,abs(vO.z)),bout));
          float porte=bout*step(0.,vN0.x),phi=u/pas*6.283,on=(1.-cadre)*(1.-porte)*vis;float creux=on*(.5-.5*cos(phi));
          diffuseColor.rgb*=1.-.35*creux;diffuseColor.rgb*=.75+.5*fract(sin(vH*91.7)*437.5);
          float barre=porte*(step(abs(abs(vO.z)-.55),.03)+step(abs(abs(vO.z)-.2),.03)+step(abs(vO.z),.012));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.35),min(1.,barre)*.7);
          float sale=fract(sin(floor(u*3.)*12.9+vH*70.)*4375.5);diffuseColor.rgb*=1.-.35*sale*smoothstep(2.6,.4,y)*(1.-dessus);
          // marque blanche : bloc de texte inventé
          vec2 q=vec2((vO.x+(vH>.5?2.6:-2.6))/3.2,(y-1.5)/.62);float z=step(abs(q.x),.5)*step(abs(q.y),.5)*(1.-bout)*(1.-dessus)*step(.35,fract(vH*7.));float lt=step(.22,fract(q.x*6.))*step(.18,fract(sin(floor(q.x*6.)*7.7+vH*50.+floor(q.y*3.+1.5)*3.1)*43.7)+step(.33,abs(q.y))*.35);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8),z*lt*.75);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal-vTg*on*sin(phi)*.7);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(.10+.12*smoothstep(9.,0.,vO.y));');
    }; m.customProgramCacheKey = () => 'conteneur'; return m; });
  // L : [{ x, y, z, h, c, k }] ; k = demi-longueur (6 m) si .5
  function conteneurs(ctx, L) {
    const { grp, r } = ctx, g = new THREE.BoxGeometry(12.1, 2.55, 2.42).translate(0, 1.29, 0), q = new THREE.InstancedMesh(g, matConteneur(), L.length), M = new M4(), Qt = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), U = new THREE.Vector3(1, 1, 1), t = TEINTES.map(ctx.lin);
    L.forEach((e, i) => { q.setMatrixAt(i, M.compose(V.set(e.x, e.z, -e.y), Qt.setFromAxisAngle(Yv, e.h), U)); q.setColorAt(i, t[e.c ?? Math.floor(r() * t.length)]); }); q.frustumCulled = false; grp.add(q); return q;
  }

  // Portique géant à cheval sur la route : x le long de la route, z en travers ; rien sous 7 m entre les pieds
  const goliath = c => mod(m => {
    const P = st('#e8641c', { rough: .45, em: .1 }), Z = 14.4, H = 21, b = st('#f2ead8', { rough: .5, em: .1 });
    for (const s of [1, -1]) { for (const x of [-7, 7]) { poutre(m, P, [x, 1.2, s * Z], [x * .55, H, s * (Z - .4)], 1.1, 1, .9, .8); for (const w of [-1.4, 1.4]) { m.bloc(c.noir, 1.7, .9, .8, x + w, .55, s * Z, .08); m.dans(x + w, .45, s * Z, 0, () => m.cyl(c.acier, .42, .5, 0, 0, 0, 10), { rx: PI / 2 }); } m.bloc(c.jaune, 4.6, .5, .9, x, 1.25, s * Z, .05); } treillis(m, P, [-7, 1.6, s * Z], [7, 1.6, s * Z], [-5.4, 9, s * (Z - .15)], [5.4, 9, s * (Z - .15)], 3, .5, .3); m.bloc(c.feu, .3, .3, .3, 0, H + 3.4, s * Z); m.tige(c.acier, [7.9, 1, s * Z], [5.2, H, s * Z], .05, 4);
      for (let k = 0; k < 14; k++) m.bloc(c.acier, .8, .05, .5, 7.7 - k * .16, 1.8 + k * 1.38, s * (Z + .4)); }
    for (const x of [-3.8, 3.8]) { m.bloc(P, 1.3, 2.4, 2 * Z + 9, x, H + 1.3, 0, .06); m.bloc(b, 1.36, .5, 2 * Z + 9.04, x, H + 1.3, 0); m.bloc(st('#ffd9a0', { em: 2 }), .1, .1, 2 * Z + 8, x * 1.19, H + .3, 0); m.tige(c.acier, [x * 1.35, H + 3.5, -Z - 4], [x * 1.35, H + 3.5, Z + 4], .05, 4); for (let k = 0; k < 9; k++) m.tige(c.acier, [x * 1.35, H + 2.5, -Z - 4 + k * 4.6], [x * 1.35, H + 3.5, -Z - 4 + k * 4.6], .04, 4); }
    for (const zz of [-Z - 3.5, Z + 3.5]) m.bloc(P, 8.4, 1.6, 1, 0, H + 1.3, zz, .05);
    // projecteurs vers la route
    for (const zz of [-9, -3, 3, 9]) for (const x of [-4.8, 4.8]) { m.bloc(c.noir, .3, .5, .9, x, H - .1, zz, .04); m.dalle(st('#fff4dc', { em: 9 }), .28, .8, x, H - .37, zz, true); }
    for (const x of [-1, 1]) [...'波浜港'].forEach((ch, i) => m.dans(x * 4.5, H + 1.3, (i - 1) * -2.6 * x, x < 0 ? -PI / 2 : PI / 2, () => m.lettre(st('#1b2440', { em: .3 }), null, ch, 1.8, .06, 0, 0, .02)));
  });
  // Chariot et conteneur suspendu ; origine sur le rail du haut
  const chariot = c => mod(m => { m.bloc(c.jaune, 6.4, 1.3, 3.4, 0, 1.2, 0, .1); m.bloc(st('#fff0c8', { em: 1.4 }), 1.4, 1.2, 1.4, 4, -1, 1.4); m.bloc(c.acierS, 1.6, .2, 1.6, 4, -.3, 1.4); for (const x of [-3, 3]) for (const zz of [-.9, .9]) m.tige(c.noir, [x * .6, .6, zz], [x, -8.4, zz], .04, 4); m.bloc(c.jaune, 12, .5, .6, 0, -8.6, 0, .04); for (const x of [-5.8, 5.8]) m.bloc(c.jaune, .5, .4, 2.4, x, -8.7, 0, .03); m.bloc(c.lampe, .4, .16, .4, 2, -8.95, .5); m.bloc(c.lampe, .4, .16, .4, -2, -8.95, -.5); });
  /* Grue de quai : rail côté terre en z = 0, rail côté mer en z = 20, flèche jusqu'à z = 62, contre-flèche au-dessus de la route jusqu'à z = -30. */
  const grueQuai = c => mod(m => {
    const P = st('#2f6fd8', { rough: .45, em: .16 }), W = st('#e4e9f2', { rough: .5, em: .14 }), H = 34;
    for (const x of [-8, 8]) { for (const z of [0, 20]) { poutre(m, P, [x, 1.4, z], [x * .8, H, z], 1.3, 1.5, 1, 1.2); for (const w of [-1.6, 1.6]) { m.bloc(c.noir, 2.2, .7, .9, x + w, .5, z, .06); } m.bloc(c.jaune, 5, .8, 1.2, x, 1.2, z, .06); } poutre(m, P, [x * .97, 9, 0], [x * .97, 9, 20], 1.1); poutre(m, P, [x * .97, 9.5, 0], [x * .82, H - 2, 20], .6); poutre(m, P, [x * .8, H, 20], [x * .3, H + 22, 15], .9, .9, .7, .7); poutre(m, P, [x * .8, H, 0], [x * .3, H + 22, 14], .7, .7, .5, .5); }
    for (const z of [0, 20]) { poutre(m, P, [-8, 9, z], [8, 9, z], 1.1); poutre(m, P, [-6.4, H, z], [6.4, H, z], 1.2); }
    for (const x of [-2.6, 2.6]) { treillis(m, W, [x, H + 1, -30], [x, H + 1, 62], [x, H + 3.4, -30], [x, H + 3.4, 62], 26, .5, .26); m.bloc(st('#ffe2b0', { em: 1.7 }), .1, .1, 92, x * 1.13, H + .7, 16); }
    for (let k = 0; k < 19; k++) poutre(m, W, [-2.6, H + 1, -30 + k * 5], [2.6, H + 1, -30 + k * 5], .22);
    for (const x of [-2.4, 2.4]) { for (const z of [60, 38]) m.tige(W, [x, H + 22, 15], [x, H + 3.4, z], .12, 4); m.tige(W, [x, H + 22, 14], [x, H + 3.4, -26], .12, 4); }
    m.bloc(W, 6.4, 4.6, 9, 0, H + 6, -17, .15); m.bloc(st('#ffd9a0', { em: 1.2 }), 6.5, .8, 6, 0, H + 6.8, -17); m.bloc(c.acierS, 5, 1, 1, 0, H + 22, 14.6, .1); m.bloc(c.feu, .5, .5, .5, 0, H + 23, 14.6); m.bloc(c.feu, .4, .4, .4, 0, H + 4, 62); m.bloc(c.feu, .4, .4, .4, 0, H + 4, -30);
    for (let k = 0; k < 8; k++) { const y = 2 + k * 4, a = k % 2 ? 1 : -1; poutre(m, c.acier, [7.8 - y * .045, y, a * 1.8], [7.8 - y * .045, y + 4, -a * 1.8], .5, .12); }
    for (const x of [-7, 7]) for (const z of [2, 18]) m.dalle(st('#fff4dc', { em: 8 }), .9, .5, x, H - .9, z, true); for (const z of [-24, -8, 30, 48]) m.dalle(st('#fff4dc', { em: 8 }), 1, .6, 0, H + .55, z, true);
  });

  // Porte-conteneurs : proue vers +x, pont à y = 9, coque posée sur l'eau ; longueur 190 m, largeur 29 m
  function cargo(c, teinte) {
    const LG = 95, B = 14.5, coupe = x => { const t = Math.max(0, (x - 48) / 47), u = Math.max(0, (-x - 78) / 17), w = B * (1 - t ** 2.1) * (1 - .35 * u * u); return [[EAU - 1, w * (1 - t * .55) * .82], [EAU + 1.2, w * .93], [2, w], [9 + 3 * t * t, w + 1.6 * t * (1 - t)]]; };
    return mod(m => {
      const S = [st('#7a241f', { rough: .7, em: .05 }), st(teinte, { rough: .5, em: .12 }), st(teinte, { rough: .5, em: .12 })], X = [-95, -90, -78, -50, -10, 30, 48, 58, 68, 76, 84, 90, 94.5];
      for (let i = 0; i < X.length - 1; i++) { const a = coupe(X[i]), b = coupe(X[i + 1]); for (const s of [1, -1]) { for (let k = 0; k < 3; k++) { const P = [[X[i], a[k][0], s * a[k][1]], [X[i + 1], b[k][0], s * b[k][1]], [X[i + 1], b[k + 1][0], s * b[k + 1][1]], [X[i], a[k + 1][0], s * a[k + 1][1]]], n = [-(b[k][1] - a[k][1]) / (X[i + 1] - X[i]), k < 1 ? -.5 : -.12, s]; m.face(S[k], P, n); } const y = a[3][0], y2 = b[3][0]; m.face(st('#e8ecf2', { em: .3 }), [[X[i], y - .5, s * (a[3][1] + .03)], [X[i + 1], y2 - .5, s * (b[3][1] + .03)], [X[i + 1], y2, s * (b[3][1] + .03)], [X[i], y, s * (a[3][1] + .03)]], [0, 0, s]); m.tige(c.acier, [X[i], y + 1.1, s * a[3][1] * .98], [X[i + 1], y2 + 1.1, s * b[3][1] * .98], .07, 4); } m.face(st('#5a2a24', { rough: .9, em: .1 }), [[X[i], a[3][0], a[3][1]], [X[i], a[3][0], -a[3][1]], [X[i + 1], b[3][0], -b[3][1]], [X[i + 1], b[3][0], b[3][1]]], [0, 1, 0]); }
      const a = coupe(-95); m.face(S[1], [[-95, 9, a[3][1]], [-95, 9, -a[3][1]], [-95, EAU, -a[1][1]], [-95, EAU, a[1][1]]], [-1, 0, 0]);
      // château : passerelle éclairée, ailerons, cheminée, mât
      const W = st('#e6ebf2', { rough: .5, em: .28 }); for (let k = 0; k < 7; k++) { m.bloc(W, 10 - (k > 5 ? 1 : 0), 2.8, k === 6 ? 27 : 22, -66, 10.4 + k * 2.95, 0, .08); for (const s of [1, -1]) for (let j = 0; j < 8; j++) if ((j * 7 + k * 3) % 5) m.plaque(st('#ffdc9c', { em: 1.7 }), .01, 1, 0, 0, 0), m.face(st('#ffdc9c', { em: 1.7 }), [[-66 + s * 5.04, 10.1 + k * 2.95, -9 + j * 2.5], [-66 + s * 5.04, 10.1 + k * 2.95, -7.8 + j * 2.5], [-66 + s * 5.04, 11.2 + k * 2.95, -7.8 + j * 2.5], [-66 + s * 5.04, 11.2 + k * 2.95, -9 + j * 2.5]], [s, 0, 0]); for (const s of [1, -1]) for (let j = 0; j < 3; j++) m.plaque(st('#ffdc9c', { em: 1.7 }), 1.1, 1, -69 + j * 3, 10.6 + k * 2.95, s * (k === 6 ? 13.55 : 11.05), s < 0); m.bloc(c.acier, 10.6, .12, 23.4, -66, 11.95 + k * 2.95, 0); }
      m.bloc(st('#bfe6ff', { em: .9 }), 8.4, 1.1, 27.2, -66, 28.7, 0); m.bloc(S[1], 6, 9, 7, -78, 15, 0, .3); m.bloc(st('#ffffff', { em: .5 }), 6.1, 1.6, 7.1, -78, 16.6, 0); m.tige(W, [-66, 30, 0], [-66, 42, 0], .35, 6, .15); m.tige(W, [-66, 37, -4], [-66, 37, 4], .12, 5); m.bloc(c.feu, .5, .5, .5, -66, 42.4, 0); m.tige(W, [78, 10, 0], [78, 24, 0], .3, 6, .15); m.bloc(st('#ffffff', { em: 6 }), .5, .5, .5, 78, 24.3, 0);
      for (let k = 0; k < 11; k++) for (const s of [1, -1]) { poutre(m, c.acier, [-50 + k * 12.6, 9, s * 14], [-50 + k * 12.6, 17, s * 14], .4); m.bloc(st('#ffe2b0', { em: 5 }), .3, .2, .3, -50 + k * 12.6, 17.1, s * 13.9); }
      m.bloc(c.ledB, 150, .12, .1, -5, 6.4, 0, 0, '');
      for (const s of [1, -1]) [...'GHOST LINE'].forEach((ch, i) => ch !== ' ' && m.dans((i - 4.5) * 4.4 * s, 3.4, s * 14.62, s > 0 ? 0 : PI, () => m.lettre(st('#ffffff', { em: .75 }), null, ch, 5, .04, 0, 0, .02)));
    });
  }
  // Conteneurs sur le pont d'un cargo placé par la matrice M (cap h)
  function charge(ctx, L, M, h) { const { r } = ctx, v = new THREE.Vector3(); for (let b = 0; b < 10; b++) { const x = -43.7 + b * 12.6, l = b > 8 ? 4 : 5, H = 2 + Math.floor(r() * 4); for (let k = -l; k <= l; k++) { const n = Math.max(1, H - (r() < .3 ? 1 : 0)); for (let j = 0; j < n; j++) if (j === n - 1 || Math.abs(k) === l || b % 9 === 0) { v.set(x, 9.3 + j * 2.6, k * 2.55).applyMatrix4(M); L.push({ x: v.x, y: -v.z, z: v.y, h }); } } } }

  // Flammes de torchères : panneaux tournés vers la caméra, bruit qui monte
  function flammes(ctx, L) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('g', new THREE.InstancedBufferAttribute(new Float32Array(L.flat()), 4)); g.instanceCount = L.length;
    const q = new THREE.Mesh(g, garde('flamme', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: Decor.time }, vertexShader: 'attribute vec4 g;varying vec2 q;varying float s;void main(){q=position.xy;s=g.x;vec3 v=normalize(vec3(cameraPosition.x-g.x,0.,cameraPosition.z-g.z)),d=vec3(v.z,0.,-v.x);vec3 p=g.xyz+d*q.x*g.w*.42+vec3(q.y*q.y*g.w*.35,q.y*g.w,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: 'uniform float t;varying vec2 q;varying float s;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}void main(){float y=q.y,b=n(vec2(q.x*2.2+s,y*2.6-t*3.4))*.65+n(vec2(q.x*5.,y*6.-t*6.))*.35;float w=mix(.32,.75,y)*(1.-y*y*.75);float d=abs(q.x+(b-.5)*.7*y)/w;float a=smoothstep(1.,.15,d)*smoothstep(1.,.35,y+b*.45)*smoothstep(0.,.04,y);vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.62,.16),a);c=mix(c,vec3(1.,.92,.7),smoothstep(.75,1.,a)*(1.-y));gl_FragColor=vec4(c*a*3.,1.);}' }))); q.frustumCulled = false; q.renderOrder = 5; ctx.grp.add(q);
  }

  // Colonnes et cuves de la raffinerie, hors brume
  function raffinerie(ctx, plan, Q, lum) {
    const { at, r } = ctx, c = couleurs(), z = plan.z.pont, b = at(z.b), ox = b.x, oy = b.y + 250, col = [], sph = [], cuv = [], fl = [], alu = st('#a9b2c2', { rough: .4, metal: .3, em: .14 });
    const lieu = (x, y, h = 0) => Q.mat(ox + x, oy + y, 0, h);
    Q.poser(mod(m => {
      const colonne = (x, y, R, H, k) => m.avec(lieu(x, y, k), () => { m.tour(k % 2 ? alu : st('#8f98aa', { rough: .45, metal: .3, em: .14 }), [[R, 0], [R, H * .62], [R * .72, H * .68], [R * .72, H * .96], [R * .3, H], [0, H]], 0, 0, 0, 14); for (let y2 = 8, i = 0; y2 < H; y2 += 7.5, i++) { const q = y2 < H * .62 ? R : R * .74; m.tour(c.acierS, [[q, -.15], [q + 1.3, -.15], [q + 1.3, 0], [q, 0]], 0, y2, 0, 12); m.tour(c.acier, [[q + 1.3, 1], [q + 1.3, 1.1]], 0, y2, 0, 12); for (const a of [0, 2.1, 4.2]) { m.bloc(c.sodium, .5, .3, .5, Math.cos(a + i) * (q + 1), y2 - .4, Math.sin(a + i) * (q + 1)); } } m.tige(alu, [R + .8, 0, .6], [R + .8, H * .9, .6], .35, 6); m.tige(alu, [R + .8, H * .9, .6], [0, H + .6, 0], .35, 6); m.bloc(c.acier, .7, H * .95, .12, 0, H * .47, R + .55); m.bloc(c.feu, .7, .7, .7, 0, H + .6, 0); lum.push([[ox + x, H + 1, -(oy + y)], 4, '#ff3a20', 1]); });
      let k = 0; for (const [x, y, R, H] of [[-34, -20, 3, 46], [-20, -28, 2.2, 34], [-6, -16, 3.6, 62], [12, -26, 2.4, 40], [26, -14, 3, 52], [44, -24, 2.2, 30], [60, -8, 3.4, 58], [-52, 4, 2.6, 38], [82, -20, 2.4, 44]]) colonne(x, y, R, H, k++);
      // réservoirs, sphères
      for (const [x, y, R, H] of [[-90, 0, 15, 14], [-90, 38, 15, 14], [-54, 44, 13, 12], [110, 20, 15, 13], [112, 58, 15, 13], [80, 62, 12, 12]]) m.avec(lieu(x, y), () => { m.tour(st('#c4ccd8', { rough: .5, em: .12 }), [[R, 0], [R, H], [R * .5, H + 1.6], [0, H + 2]], 0, 0, 0, 28); for (let i = 0; i < 18; i++) { const a = i / 18 * 4.4, y2 = i / 18 * H; m.bloc(c.acierS, .9, .12, 1.4, Math.cos(a) * (R + .6), y2, Math.sin(a) * (R + .6)); } m.tour(st('#ffb35c', { em: 1.6 }), [[R + .06, 0], [R + .06, .3]], 0, H - .8, 0, 28); });
      for (const [x, y] of [[-16, 20], [8, 24], [32, 20]]) m.avec(lieu(x, y), () => { m.boule(st('#dfe5ee', { rough: .35, em: .16 }), 8, 8, 8, 0, 11, 0, 20, 14); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; m.tige(c.acier, [Math.cos(a) * 7.6, 0, Math.sin(a) * 7.6], [Math.cos(a) * 7.6, 10, Math.sin(a) * 7.6], .35, 5); m.tige(c.acier, [Math.cos(a) * 7.6, .5, Math.sin(a) * 7.6], [Math.cos(a + .785) * 7.6, 8.5, Math.sin(a + .785) * 7.6], .1, 4); } m.tour(c.ledB, [[8.1, 0], [8.1, .25]], 0, 11, 0, 24); });
      // racks de tuyaux et charpentes éclairées
      for (const [x0, y0, x1, y1] of [[-60, -8, 90, -8], [-60, 10, 90, 10], [0, -34, 0, 50]]) { const l = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); m.avec(lieu(x0, y0, a), () => { for (let i = 0; i <= l; i += 10) { for (const s of [-2.6, 2.6]) poutre(m, c.acierS, [i, 0, s], [i, 11, s], .4); for (const y of [6, 8.5, 11]) poutre(m, c.acierS, [i, y, -2.6], [i, y, 2.6], .35); m.bloc(c.sodium, .5, .25, .5, i, 5.6, 0); } for (const y of [6.5, 9]) for (let s = -2; s <= 2; s++) m.tige(s % 2 ? alu : st('#c9a24a', { rough: .4, em: .12 }), [0, y, s], [l, y, s], .3, 6); }); }
      // cheminées rayées et torchères
      for (const [x, y, H] of [[-70, 24, 84], [96, 2, 92]]) m.avec(lieu(x, y), () => { for (let i = 0; i < 8; i++) m.tour(i % 2 ? st('#e9e6e2', { em: .16 }) : st('#c42a20', { em: .2 }), [[4 - i * .22, 0], [3.78 - i * .22, H / 8]], 0, i * H / 8, 0, 16); lum.push([[ox + x + 3, H - 1, -(oy + y)], 6, '#ff2a1a', 1], [[ox + x - 3, H * .6, -(oy + y)], 4, '#ff2a1a', 1]); });
      for (const [x, y, H, F] of [[-30, 74, 74, 26], [52, 86, 88, 32], [140, -6, 66, 20]]) { m.avec(lieu(x, y), () => { for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, a2 = (i + 1) / 3 * TAU, n = 9; for (let j = 0; j < n; j++) { const f = t => 5 * (1 - t) + .8, P = (w, t) => [Math.cos(w) * f(t), t * H, Math.sin(w) * f(t)]; poutre(m, c.acier, P(a, j / n), P(a, (j + 1) / n), .5); poutre(m, c.acier, P(a, j / n), P(a2, (j + 1) / n), .22); } } m.tige(alu, [0, 0, 0], [0, H + 2, 0], .7, 8); }); fl.push([ox + x, H + 2, -(oy + y), F]); lum.push([[ox + x, H + 8, -(oy + y)], 60, '#ff7a28', 0]); }
    }), { loin: 1 }); flammes(ctx, fl);
    for (let k = 0; k < 190; k++) lum.push([[ox - 90 + r() * 210, 3 + r() * r() * 46, -(oy - 34 + r() * 90)], 1.6 + r() * 1.4, r() < .75 ? '#ffb35c' : r() < .5 ? '#dff2ff' : '#7dffb0', 0]);
  }

  /* ---------- parc d'attractions sur son île ---------- */
  function parc(ctx, plan, Q, lum) {
    const { r, grp, tick, level } = ctx, P = plan.terres.parc, cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length, c = couleurs(), R = 46, HM = 54, cap = PI * .25; ctx.S.roue = { x: cx, y: cy };
    const axe = Q.mat(cx, cy, HM, cap + PI / 2), O = new THREE.Vector3().applyMatrix4(axe); // le disque est dans le plan xy du modèle ; il regarde vers le pont et vers l'arrivée
    const roue = Q.poser(mod(m => {
      const W = st('#dfe6f5', { rough: .4, em: .3 }); for (const zz of [-2.2, 2.2]) { for (let k = 0; k < 72; k++) { const a = k / 72 * TAU, b = (k + 1) / 72 * TAU; for (const q of [R, R - 4]) poutre(m, W, [Math.cos(a) * q, Math.sin(a) * q, zz], [Math.cos(b) * q, Math.sin(b) * q, zz], .5); poutre(m, W, [Math.cos(a) * R, Math.sin(a) * R, zz], [Math.cos(b) * (R - 4), Math.sin(b) * (R - 4), zz], .22); m.dans(Math.cos(a) * (R + .3), Math.sin(a) * (R + .3), zz * 1.12, 0, () => m.boule(st('#ffffff', { em: 3.4, anim: 5 + k / 72.01 }), .62, .62, .5, 0, 0, 0, 5, 4)); }
        for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; for (let i = 0; i < 6; i++) { const u = 5 + i * 6.1, v = u + 6.1; poutre(m, st('#ffffff', { em: 2.3, anim: 5 + (k / 24 + i * .09) % .99 }), [Math.cos(a) * u, Math.sin(a) * u, zz], [Math.cos(a) * v, Math.sin(a) * v, zz], .3); } } }
      for (let k = 0; k < 36; k++) { const a = k / 36 * TAU; poutre(m, W, [Math.cos(a) * R, Math.sin(a) * R, -2.2], [Math.cos(a) * R, Math.sin(a) * R, 2.2], .3); } m.dans(0, 0, -3.4, 0, () => m.cyl(st('#ff2d95', { em: 1.2 }), 4.6, 6.8, 0, 0, 0, 24), { rx: PI / 2 });
      for (let k = 0; k < 6; k++) m.dans(0, 0, 3.6, 0, () => m.tore(st('#ffffff', { em: 2.6, anim: 5 + k * .16 }), 6 + k * 2.3, .22, 0, 0, 0, 40, 4));
    }), { loin: 1 }); roue.matrixAutoUpdate = false; roue.matrix.copy(axe);
    // nacelles
    const N = 36, nac = Q.semer(mod(m => { m.tour(st('#ffffff', { tint: 1, em: .5, rough: .3 }), [[.4, -3.4], [1.5, -3], [1.6, -2]], 0, 0, 0, 10); m.tour(st('#fff0c8', { em: 1.4 }), [[1.55, -2], [1.55, -.9]], 0, 0, 0, 10); m.tour(st('#ffffff', { tint: 1, em: .5 }), [[1.65, -.9], [1.1, -.3], [0, -.1]], 0, 0, 0, 10); }), Array.from({ length: N }, (_, k) => ({ m: axe, c: ctx.lin(['#ff2d95', '#19d3ff', '#ffd23f', '#8a4bff', '#2dffa0', '#ff7a2a'][k % 6]) })), { loin: 1, mobile: 1 }), M = new M4(), V = new THREE.Vector3(), rot = new M4();
    const tourner = t => { const w = t * .045; roue.matrix.copy(axe).multiply(rot.makeRotationZ(w)); roue.matrixWorldNeedsUpdate = true; for (let k = 0; k < N; k++) { const a = k / N * TAU + w; V.set(Math.cos(a) * (R + 1.4), Math.sin(a) * (R + 1.4), 0).applyMatrix4(axe); nac.setMatrixAt(k, M.copy(axe).setPosition(V)); } nac.instanceMatrix.needsUpdate = true; }; tourner(0); tick(t => { if (level()) tourner(t); }); void O;
    // pieds de la roue, grand huit, tour de chute, chapiteaux, manège, sapins de lumière
    Q.poser(mod(m => {
      m.avec(Q.mat(cx, cy, 0, cap + PI / 2), () => { for (const zz of [-6, 6]) for (const x of [-19, 19]) { poutre(m, st('#cfd8ea', { em: .25, rough: .5 }), [x, 0, zz * 1.7], [x * .06, HM, zz * .72], 2.2, 2, 1.5, 1.4); poutre(m, st('#22d6ff', { em: 2.4 }), [x * 1.05, 1, zz * 1.7 + Math.sign(zz) * 1.1], [x * .08, HM, zz * .72 + Math.sign(zz) * .9], .24); } m.bloc(st('#3a2a58', { em: .3 }), 44, 5, 26, 0, 2.5, 0, .3); m.bloc(c.ledR, 44.4, .3, 26.4, 0, 5.1, 0); for (let k = 0; k < 14; k++) m.plaque(st('#ffe2b0', { em: 1.6 }), 2, 2.4, -19.5 + k * 3, 2.2, 13.05); for (let k = 0; k < 14; k++) m.plaque(st('#ffe2b0', { em: 1.6 }), 2, 2.4, -19.5 + k * 3, 2.2, -13.05, true); });
      // grand huit : rail en boucle autour de la roue, porté par des poteaux
      const f = u => { const a = u * TAU, q = 60 + 13 * Math.sin(a * 3 + .6); return [cx + Math.cos(a) * q, 12 + 9 * Math.sin(a * 5) + 7 * Math.sin(a * 2 + 1), -(cy + Math.sin(a) * q)]; }, NR = 150; for (let k = 0; k < NR; k++) { const a = f(k / NR), b = f((k + 1) / NR); for (const d of [-.6, .6]) poutre(m, st('#ff5a2a', { em: 1.1 }), [a[0] + d, a[1], a[2] + d], [b[0] + d, b[1], b[2] + d], .3); if (k % 5 === 0) { poutre(m, st('#d6deee', { em: .2 }), [a[0], -.1, a[2]], [a[0], a[1] - .3, a[2]], .5); lum.push([[a[0], a[1] + .8, a[2]], 2.4, k % 10 ? '#ffd23f' : '#19d3ff', 0]); } }
      // tour de chute
      m.avec(Q.mat(cx + 34, cy - 44, 0, 0), () => { treillis(m, st('#e6ecf6', { em: .3 }), [-1.6, 0, -1.6], [-1.6, 62, -1.6], [1.6, 0, -1.6], [1.6, 62, -1.6], 16, .4); treillis(m, st('#e6ecf6', { em: .3 }), [-1.6, 0, 1.6], [-1.6, 62, 1.6], [1.6, 0, 1.6], [1.6, 62, 1.6], 16, .4); m.tour(st('#ff2d95', { em: 1.6, anim: 4 }), [[2.4, 0], [4.6, 1.4], [4.6, 2.6], [2.4, 4]], 0, 38, 0, 16); m.boule(st('#ffffff', { em: 2, anim: 5 }), 3, 3, 3, 0, 65, 0, 14, 10); for (let k = 0; k < 20; k++) for (const s of [1, -1]) m.bloc(st('#19d3ff', { em: 2.8, anim: 3 + k / 20.1 }), .3, 2, .3, s * 2, 2 + k * 3, 2); });
      for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + .3, q = 74, x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q; m.avec(Q.mat(x, y, 0, a), () => { const h = 5 + k % 3 * 1.5, S = st(['#ff2d95', '#ffd23f', '#19d3ff'][k % 3], { em: .8 }), n = 12; for (let i = 0; i < n; i++) { const u = i / n * TAU, v = (i + 1) / n * TAU, e = (u + v) / 2, T2 = i % 2 ? S : st('#fff6e6', { em: .7 }); m.face(T2, [[Math.cos(u) * 6, h * .5, Math.sin(u) * 6], [Math.cos(v) * 6, h * .5, Math.sin(v) * 6], [0, h * 1.5, 0]], [Math.cos(e), .8, Math.sin(e)]); m.face(T2, [[Math.cos(u) * 6, 0, Math.sin(u) * 6], [Math.cos(v) * 6, 0, Math.sin(v) * 6], [Math.cos(v) * 6, h * .5, Math.sin(v) * 6], [Math.cos(u) * 6, h * .5, Math.sin(u) * 6]], [Math.cos(e), 0, Math.sin(e)]); } m.bloc(c.lampe, .5, .5, .5, 0, h * 1.5 + .3, 0); }); }
    }), { loin: 1 });
    for (let k = 0; k < 90; k++) { const a = r() * TAU, q = 20 + r() * 60; lum.push([[cx + Math.cos(a) * q, 3 + r() * 6, -(cy + Math.sin(a) * q)], 1.5 + r(), ['#ffd9a0', '#ff8ad0', '#8ff2ff', '#fff'][k % 4], k % 7 ? 0 : 2]); }
  }

  /* ---------- horizon : tours éclairées que l'on voit seulement de loin, à la place de la vraie ville noyée dans la brume ---------- */
  function horizon(ctx, plan, Q) {
    const { S, r, grp } = ctx, L = []; for (const b of S.B) if (b.H > 16) L.push([b.x, b.y, b.h, b.w, b.d, b.H, 0]);
    const [x0, y0, x1, y1] = ctx.T.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; for (let k = 0; k < 420; k++) { const a = r() * TAU, q = 1750 + r() * 700, g = Math.exp(-(((a * 3 / TAU) % 1 - .5) ** 2) * 14), x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q * .9; L.push([x, y, r() * 3, 26 + r() * 40, 26 + r() * 40, 24 + r() * 60 + g * r() * 190, 1]); }
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), q = new THREE.InstancedMesh(g, garde('horizon', () => new THREE.ShaderMaterial({ uniforms: { t: Decor.time }, extensions: { derivatives: true },
      vertexShader: `varying vec3 o,w;varying vec2 s;varying float k,d;void main(){vec3 e=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));o=position*e;s=abs(normal.x)>.5?vec2(o.z,o.y):vec2(o.x,o.y);k=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071);
        vec2 c=instanceMatrix[3].xz-cameraPosition.xz;d=length(c);vec4 p=instanceMatrix*vec4(position,1.);w=vec3(normal.y,p.y,e.y);if(d<560.)p.xyz=vec3(0.,-60.,0.);gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `uniform float t;varying vec3 o,w;varying vec2 s;varying float k,d;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){vec2 g=vec2(3.4+k*2.,3.6),u=s/g+floor(k*91.),i=floor(u),f=fract(u),fw=fwidth(u);float on=step(.52,h(i+k*17.))*step(.35,h(vec2(i.y,k*7.)));float a=step(.2,f.x)*step(f.x,.8)*step(.3,f.y)*step(f.y,.8),loin=smoothstep(.35,.9,max(fw.x,fw.y));
        vec3 lum=mix(vec3(1.,.72,.38),vec3(.6,.82,1.),step(.6,h(vec2(k*31.,floor(i.y*.2)))));lum=mix(lum,vec3(1.,.25,.6),step(.93,h(i*1.7)));vec3 c=vec3(.012,.009,.035)+lum*mix(on*a,.13,loin)*.8*(1.-step(.5,abs(w.x)));
        c+=mix(vec3(1.,.15,.55),vec3(.1,.6,1.),step(.5,k))*smoothstep(w.z-1.8,w.z-1.,w.y)*step(.55,fract(k*13.))*1.6;c+=vec3(.5,.12,.35)*exp(-w.y/16.)*.22;
        float br=smoothstep(560.,700.,d);c=mix(vec3(.05,.022,.1),c,br*mix(.95,.5,smoothstep(700.,2600.,d)));gl_FragColor=vec4(c,1.);
        #include <encodings_fragment>
      }` })), L.length), M = new M4(), E = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), U = new THREE.Vector3(); L.forEach(([x, y, h, w, d, H, b], i) => q.setMatrixAt(i, M.compose(V.set(x, b ? EAU : 0, -y), E.setFromAxisAngle(Yv, h), U.set(w, H, d)))); q.frustumCulled = false; q.renderOrder = -3; grp.add(q);
  }

  /* ---------- terminaux : piles, portiques, grues, cargos ---------- */
  function terminaux(ctx, plan, Q, lum) {
    const { at, HW, clear, r, S, tick, level, T } = ctx, c = couleurs(), z = plan.z, L = [], gol = [], gru = [], char = [], pt = z.pont;
    // cargos à quai, le long du dernier bord droit, et un au mouillage dans la baie
    const bateaux = [[z.quais.a + 118, HW + 37 + 15.5, '#17335e', 1], [plan.fin + 78, HW + 37 + 15.5, '#7c1f2a', 1]].map(([s, off, t]) => { const q = at(Math.min(s, T.coupe - 4), off); return { x: q.x, y: q.y, h: q.h + PI, t }; }); const mi = at(Math.round((pt.a + pt.b) / 2), -330); bateaux.push({ x: mi.x, y: mi.y, h: mi.h + .5, t: '#1f5a4a' });
    for (const [i, b] of bateaux.entries()) { const M = Q.mat(b.x, b.y, 0, b.h), g = cargo(c, b.t); g.applyMatrix4(M); Q.poser(g, { loin: i === 2 }); charge(ctx, L, M, b.h); ctx.occupy(b.x, b.y, 20); }
    // cours à conteneurs : grille droite, allées tous les quatre rangs
    const [bx0, by0, bx1, by1] = T.box, arr = at(plan.fin), pris = (x, y) => (S.reservePort || []).some(q => Math.hypot(q[0] - x, q[1] - y) < q[2]);
    for (let x = bx0; x < bx1 + 120; x += 13.4) for (let j = 0, y = by0 - 90; y < by1 + 90; j++, y += j % 5 ? 2.7 : 11) { if (!Tokyo.dansPoly(plan.terres.terminal, x, y) && !Tokyo.dansPoly(plan.terres.nord, x, y)) continue; if (clear(x, y, 92) || !clear(x, y, HW + 15.5) || !plan.terre(x, y, 9) || pris(x, y) || (Math.floor(x / 13.4) % 6 === 0)) continue; if (Math.abs(x - arr.x) < 175 && y > arr.y - 60 && y < arr.y + 46) continue; const n = Math.floor((.2 + .8 * Math.sin(x * .021 + y * .05) ** 2 + r() * .5) * 3.4); for (let k = 0; k < n; k++) L.push({ x: x + r() * .1, y: y + r() * .06, z: .02 + k * 2.6, h: 0 }); }
    conteneurs(ctx, L);
    // portiques à cheval sur la route
    for (const s of [z.conteneurs.a + 55, z.conteneurs.a + 190, z.conteneurs.a + 262, z.raffinerie.b - 60, z.quais.a + 60]) { const q = at(s), cou = Math.abs(ctx.curve(q.i)); if (cou > .03) continue; gol.push(Q.ici(s)); char.push({ s, off: 0, y: 20.4, a: 10, v: .16 + r() * .1, p: r() * 6, h: q.h, z: 1 }); }
    Q.semer(goliath(c), gol);
    for (const s of [z.quais.a + 70, z.quais.a + 128, z.quais.a + 186, plan.fin + 60, plan.fin + 128]) { gru.push(Q.ici(s, HW + 13.5, 0, PI)); char.push({ s, off: HW + 13.5, y: 34.4, a: 20, b: 26, v: .13 + r() * .08, p: r() * 6, quai: 1 }); const q = at(s, HW + 13.5); lum.push([[q.x, 58, -q.y], 5, '#ff2a1a', 1]); }
    const G = grueQuai(c); G.applyMatrix4(new M4().makeRotationY(0)); Q.semer(G, gru);
    // chariots qui vont et viennent, avec leur conteneur
    const nb = char.length, tr = Q.semer(chariot(c), char.map(() => Q.ici(0)), { mobile: 1 }), boites = new THREE.InstancedMesh(new THREE.BoxGeometry(12.1, 2.55, 2.42).translate(0, -10.2, 0), matConteneur(), nb), col = TEINTES.map(ctx.lin), M = new M4(); for (let i = 0; i < nb; i++) boites.setColorAt(i, col[i % 10]); boites.frustumCulled = false; boites.userData.mobile = true; ctx.grp.add(boites);
    const bouge = t => { char.forEach((q, i) => { const u = Math.sin(t * q.v + q.p), a = at(q.s), off = q.quai ? q.off + q.b + q.a * u : q.a * u; M.copy(Q.mat(a.x - T.TY[a.i] * off, a.y + T.TX[a.i] * off, q.y, a.h)); tr.setMatrixAt(i, M); boites.setMatrixAt(i, M); }); tr.instanceMatrix.needsUpdate = boites.instanceMatrix.needsUpdate = true; }; bouge(0); tick(t => { if (level()) bouge(t); });
    for (const n of ['conteneurs', 'raffinerie', 'quais']) { const q = z[n]; for (let s = q.a + 12; s < q.b; s += 58) for (const k of [1, -1]) { const p = at(s, k * (HW + 11.5)); if (!plan.terre(p.x, p.y, 3) || !clear(p.x, p.y, HW + 9)) continue; lum.push([[p.x, 25, -p.y], 8, '#fff0d0', 0]); (S.mats = S.mats || []).push(Q.ici(s, k * (HW + 11.5), 0, k > 0 ? 0 : PI)); } }
    // mâts d'éclairage du port, 25 m
    Q.semer(mod(m => { m.tige(c.acier, [0, 0, 0], [0, 25, 0], .38, 8, .2); m.bloc(c.betonS, 1.3, .8, 1.3, 0, .3, 0, .06); m.tour(c.acierS, [[1.6, 0], [1.6, .2]], 0, 24.4, 0, 12); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; m.bloc(st('#fff4dc', { em: 7 }), .6, .4, .5, Math.cos(a) * 1.7, 24.5, Math.sin(a) * 1.7, .04); } }), S.mats || []);
  }

  /* ---------- arrivée : tribunes, fosse, écrans, drapeaux, feux ---------- */
  function arrivee(ctx, plan, Q, lum) {
    const { T, HW, at, r, S } = ctx, c = couleurs(), F = plan.fin, trib = [], L8 = 12, rang = 7;
    // tribunes à droite : modules de 12 m, sept rangs, toit en aile
    for (let k = 0; k < 9; k++) { const s = F - 74 + k * L8; trib.push(Q.ici(s, -(HW + 7.9), 0, 0)); for (let j = 0; j < rang; j++) for (let i = 0; i < 9; i++) if (r() < (j < 5 ? .93 : .86)) { const p = at(s + (i - 4) * 1.26 + (r() - .5) * .3, -(HW + 7.9 + 1.2 + j * .95)); S.people.push({ x: p.x, y: p.y, z: 1.05 + j * .52, h: p.h + PI / 2 + (r() - .5) * .5, kind: r() < .55 ? 'debout' : 'assis', fete: 1 }); } }
    Q.semer(mod(m => {
      const B = st('#5b6175', { rough: .8, em: .05 }), D = st('#2a2f42', { rough: .7 }); m.bloc(D, 12.02, 1.05, .3, 0, .52, .1, .02); m.bloc(st('#ff2d95', { em: 2.4 }), 12.02, .08, .06, 0, 1.0, -.08); m.plaque(st('#19d3ff', { em: .5 }), 11.6, .62, 0, .5, -.06, true);
      for (let j = 0; j < rang; j++) { m.bloc(B, 12.02, .52, .95, 0, .79 + j * .52, .75 + j * .95 + .3, 0, 'hr'); for (let i = 0; i < 9; i++) { const x = (i - 4) * 1.26, y = 1.05 + j * .52, z = 1.32 + j * .95; m.bloc(st(['#ff2d95', '#19d3ff', '#8a4bff'][(i + j) % 3], { rough: .5, em: .12 }), .52, .08, .42, x, y + .42, z, .02); m.bloc(st(['#ff2d95', '#19d3ff', '#8a4bff'][(i + j) % 3], { rough: .5, em: .12 }), .52, .46, .07, x, y + .64, z + .22, .02); } m.bloc(st('#ffd9a0', { em: 1.6 }), .5, .03, .03, 5.7, 1.1 + j * .52, .72 + j * .95 + .1); }
      m.bloc(D, 12.02, 5, .3, 0, 5, .75 + rang * .95 + .4); m.bloc(B, 12.02, 4.6, 7, 0, 2.2, 4.6, 0, 'agd');
      for (const x of [-5.6, 0]) { poutre(m, c.acier, [x, 4, 7.7], [x, 10.4, 8.2], .4); poutre(m, c.acier, [x, 10.4, 8.6], [x, 9.4, -1.4], .34, .5, .2, .24); poutre(m, c.acier, [x, 6.5, 8], [x, 9.9, 3.4], .2); }
      m.face(st('#dfe6f5', { rough: .5, em: .16 }), [[-6.01, 10.75, 8.8], [6.01, 10.75, 8.8], [6.01, 9.7, -1.7], [-6.01, 9.7, -1.7]], [0, 1, -.1]); m.face(st('#8f98b4', { rough: .5, em: .3 }), [[-6.01, 10.7, 8.8], [6.01, 10.7, 8.8], [6.01, 9.65, -1.7], [-6.01, 9.65, -1.7]], [0, -1, .1]); m.bloc(c.ledB, 12.02, .14, .1, 0, 9.68, -1.74); for (const x of [-4, 0, 4]) m.dalle(st('#fff4dc', { em: 5 }), 1.6, .3, x, 9.76, 1, true);
    }), trib, { recv: 1 });
    // fosse à gauche : barrières, fans debout, scène et deux écrans géants
    const bar = [], ecr = [], drap = [], ref = [];
    for (let s = F - 76; s < F + 34; s += 2.6) { if (Math.abs(s - F) < 3) continue; bar.push(Q.ici(s, HW + 1.5, 0, 0)); const n = s < F + 24 ? 3 : 1; for (let j = 0; j < n; j++) if (r() < .72) { const p = at(s + (r() - .5) * 1.4, HW + 2.3 + j * 1.05 + r() * .4); S.people.push({ x: p.x, y: p.y, z: .05, h: p.h - PI / 2 + (r() - .5) * .9, kind: 'debout', fete: 1 }); } if (n > 1 && r() < .8) bar.push(Q.ici(s, HW + 6.4, 0, 0)); }
    Q.semer(mod(m => { for (const y of [.12, 1.08]) m.tige(c.acier, [-1.25, y, 0], [1.25, y, 0], .025, 5); for (let k = 0; k <= 10; k++) m.tige(c.acier, [-1.25 + k * .25, .12, 0], [-1.25 + k * .25, 1.08, 0], .012, 4); for (const x of [-1, 1]) m.bloc(c.acierS, .06, .04, .7, x, .04, 0); m.bloc(st('#ff2d95', { em: .5 }), 1.9, .5, .02, 0, .66, -.03); }), bar, { reflet: false });
    const cadres = mod(m => { for (const [s, c2, w, h] of [[F - 52, 1, 15, 8.4], [F + 40, 1, 15, 8.4], [F + 52, -1, 13, 7.3]]) { const a = at(s, c2 * (HW + 14.5)), hd = a.h + (c2 > 0 ? 0 : PI) + (c2 > 0 ? -.55 : .55), M = Q.mat(a.x, a.y, 0, hd); m.avec(M, () => { m.bloc(c.noir, w + .8, h + .8, .7, 0, 4.4 + h / 2, -.42, .08); m.cadre(st('#ff2d95', { em: 3 }), w + .3, h + .3, 0, 4.4 + h / 2, 0, .06, 5); for (const x of [-w / 2 + 1, w / 2 - 1]) { treillis(m, c.acier, [x - .5, 0, -.6], [x - .5, 6 + h, -.6], [x + .5, 0, -.6], [x + .5, 6 + h, -.6], 12, .12, .06); m.bloc(c.betonS, 2, .8, 2, x, .4, -.7, .06); } for (const x of [-w / 2 - 1.2, w / 2 + 1.2]) for (let k = 0; k < 6; k++) m.bloc(c.noir, 1.2, .78, .9, x, 5 + h - k * .84, -.2 + k * k * .02, .06); }); const v = new THREE.Vector3(0, 4.4 + h / 2, .02).applyMatrix4(M); ecr.push(new M4().compose(v, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hd), new THREE.Vector3(w, h, 1))); } }); Q.poser(cadres);
    const e = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), A().matEcran(ctx), ecr.length); ecr.forEach((m, i) => e.setMatrixAt(i, m)); e.frustumCulled = false; ctx.grp.add(e);
    // oriflammes au vent, vasques de feu, projecteurs
    const TD = ['#ff2d95', '#19d3ff', '#ffd23f', '#8a4bff'].map(ctx.lin); for (let s = F - 132, k = 0; s < F + 150; s += 11, k++) for (const d of [1, -1]) if (Math.abs(s - F) > 5) drap.push({ m: Q.ici(s, d * (HW + 1.15), 0, d > 0 ? 0 : PI), c: TD[(k + (d > 0 ? 0 : 2)) % 4] });
    Q.semer(mod(m => { m.tige(c.acier, [0, 0, 0], [0, 6, 0], .05, 6, .03); m.tige(c.acier, [0, 6, 0], [.75, 6.15, 0], .025, 5); m.bloc(c.betonS, .5, .2, .5, 0, .1, 0, .03); m.tissu(st('#ffffff', { tint: 1, em: .75, vent: 2 }), .8, 4.4, .46, 6.05, 0, .5, .06, 5, 8); m.tissu(st('#ffffff', { em: .8, vent: 2 }), .5, .5, .46, 4.6, .03, .5, .06, 2, 2); }), drap);
    const fl = []; for (const d of [1, -1]) for (const s of [F - 44, F - 22, F + 9, F + 30]) { const p = at(s, d * (HW + 1.3)); fl.push([p.x, 1.1, -p.y, d > 0 ? 3.4 : 3]); ref.push(Q.ici(s, d * (HW + 1.3))); lum.push([[p.x, 2.4, -p.y], 14, '#ff7a28', 0]); }
    Q.semer(mod(m => { m.tour(c.acierS, [[.18, 0], [.14, .6], [.42, 1], [.44, 1.16], [.36, 1.1], [0, 1.02]], 0, 0, 0, 12); m.bloc(st('#ff9a2e', { em: 3 }), .3, .06, .3, 0, 1.08, 0); }), ref); flammes(ctx, fl); ctx.pools(fl.map(p => ({ x: p[0], y: -p[2] })), 11, '#ff7a30', .3);
    if (Decor.faisceaux) { const M = []; for (let k = 0; k < 10; k++) { const p = at(F - 60 + (k >> 1) * 26, (k % 2 ? 1 : -1) * (HW + 19)), f = k * 1.7, co = ctx.lin(['#ff5ab0', '#59d9ff', '#ffd48a', '#a98aff'][k % 4]), v = .5 + (k % 3) * .14; M.push({ p: [p.x, 8, -p.y], d: [0, 1, 0], l: 130, r: 6, c: [co.r * .3, co.g * .3, co.b * .3], bouge: (t, o) => { o.d = [.55 * Math.sin(t * v + f), 1, .55 * Math.cos(t * v * .8 + f * 2)]; } }); } Decor.faisceaux(ctx, [], M); }
  }
  Decor.part('tokyo', 'port', 15, function* (ctx) {
    const plan = Tokyo.plan(ctx); if (ctx.S.vraieCourbe) ctx.curve = ctx.S.vraieCourbe; const Q = ctx.S.chantier = chantier(ctx); couleurs(); A().police(ctx.JP);
    if (ctx.T.N > 1300) allegerRoute(ctx, plan, Q); if (Decor.souffle()) yield; if (plan.id !== 'port') return Q.fondre();
    const sol = ctx.grp.children.find(m => m.userData.part === 'route' && m.geometry.type === 'PlaneGeometry' && m.geometry.parameters.width === 5000), lum = []; sol.visible = false;
    terrePleins(ctx, plan, Q, sol); if (Decor.souffle()) yield; const debut = ctx.grp.children.length; eau(ctx, [-900, -1300, 3000, 2500]); voieRapide(ctx, plan, Q); if (Decor.souffle()) yield; tunnel(ctx, plan, Q); if (Decor.souffle()) yield; lum.push(...pont(ctx, plan, Q));
    if (Decor.souffle()) yield; raffinerie(ctx, plan, Q, lum); if (Decor.souffle()) yield; parc(ctx, plan, Q, lum); if (Decor.souffle()) yield; horizon(ctx, plan, Q); terminaux(ctx, plan, Q, lum);
    if (Decor.souffle()) yield; arrivee(ctx, plan, Q, lum);
    if (Decor.souffle()) yield; points(ctx, lum); Q.fondre();
    // au cœur de la ville, les façades cachent tout le port : on ne le dessine qu'à l'approche du front de mer
    if (Decor.souffle()) yield; const tout = ctx.grp.children.slice(debut), avant = ctx.at(plan.z.rapide.a - 175).x; let cache = false;
    ctx.tick(() => { const dedans = ctx.cameras().every(c => c.x < avant && c.y < 40 && -c.z < 300); if (dedans) for (const m of tout) m.visible = false; else if (cache) for (const m of tout) m.visible = true; cache = dedans; });
  });

  /* ================= 4. BOUCLE DES NÉONS ================= */
  // Repère des morceaux : x = le long de la route, z = -d × écart à l'axe (d = 1 à gauche, -1 à droite)
  // Immeuble porteur et boîte lumineuse ouverte sur la route et sur ceux qui arrivent ; les personnages en débordent
  function boiteEcran(m, c, d, teinte, grille) {
    const Z = o => -d * o, N = st('#1c1f2c', { rough: .5, metal: .3 }), F = st('#2a2f42', { rough: .7 }), E = st(teinte, { em: 1.1 }), G = st(grille, { em: 1.9 }), W = st('#f4f8ff', { em: 2 }), fen = [st('#ffc98a', { em: .55 }), st('#7fb0ea', { em: .4 }), st('#0b0e18', { rough: .1, metal: .5 })];
    m.bloc(F, 17, 7.6, 13.4, .3, 3.8, Z(22.4), .1); m.bloc(F, 17, 9.8, 13.4, .3, 26.1, Z(22.4), .1); m.bloc(F, 17, 14, 9.8, .3, 14.4, Z(24.2)); m.bloc(F, 3.2, 14, 4, 7.2, 14.4, Z(17.7)); m.bloc(N, 17.4, .8, 13.8, .3, 31.2, Z(22.4), .1); m.bloc(E, 17.6, .16, 14, .3, 30.6, Z(22.4)); for (const [x, o] of [[-5, 19], [4, 25]]) m.bloc(N, 3, 2.4, 3, x, 32.6, Z(o), .1);
    // façade : bandeaux et fenêtres, au-dessus et derrière l'écran
    for (let k = 0; k < 9; k++) { const y = 4.6 + k * 3; if (y < 7 || y > 21.5) for (let i = 0; i < 6; i++) m.bloc(fen[(i * 3 + k * 5) % 3], 2.2, 1.7, .12, -6.2 + i * 2.7, y, Z(15.7)); for (let i = y > 7 && y < 21.5 ? 1 : 0; i < 4; i++) { m.bloc(fen[(i + k * 2) % 3], .12, 1.5, 2.1, -8.24, y, Z(18.4 + i * 3)); m.bloc(N, .3, .12, 2.5, -8.3, y - .84, Z(18.4 + i * 3)); } if (y < 7 || y > 21.5) m.bloc(N, 17.2, .22, .3, .3, y + 1.4, Z(15.6)); }
    // boîte : x -9.4..5, écart 12.6..19, hauteur 8.2..20.6
    const [x0, x1, o0, o1, y0, y1] = [-9.4, 5, 12.6, 19, 8.2, 20.6]; m.bloc(N, x1 - x0 + .8, .7, o1 - o0 + .7, (x0 + x1) / 2, y0 - .35, Z((o0 + o1) / 2), .05); m.bloc(N, x1 - x0 + .8, .7, o1 - o0 + .7, (x0 + x1) / 2, y1 + .35, Z((o0 + o1) / 2), .05);
    m.face(E, [[x0, y0, Z(o1 - .2)], [x1, y0, Z(o1 - .2)], [x1, y1, Z(o1 - .2)], [x0, y1, Z(o1 - .2)]], [0, 0, d]); m.face(E, [[x1, y0, Z(o0)], [x1, y0, Z(o1)], [x1, y1, Z(o1)], [x1, y1, Z(o0)]], [-1, 0, 0]); m.bloc(N, .5, y1 - y0, o1 - o0, x1 + .3, (y0 + y1) / 2, Z((o0 + o1) / 2)); m.dalle(E, x1 - x0, o1 - o0, (x0 + x1) / 2, y0 + .01, Z((o0 + o1) / 2)); m.dalle(E, x1 - x0, o1 - o0, (x0 + x1) / 2, y1 - .01, Z((o0 + o1) / 2), true);
    // quadrillage fuyant : c'est lui qui donne la profondeur
    for (let k = 0; k <= 8; k++) { const x = x0 + k * (x1 - x0) / 8; m.bloc(G, .07, .05, o1 - o0, x, y0 + .04, Z((o0 + o1) / 2)); m.bloc(G, .07, y1 - y0, .05, x, (y0 + y1) / 2, Z(o1 - .24)); m.bloc(G, .07, .05, o1 - o0, x, y1 - .04, Z((o0 + o1) / 2)); } for (let k = 0; k <= 6; k++) { const y = y0 + k * (y1 - y0) / 6, o = o0 + k * (o1 - o0) / 6; m.bloc(G, x1 - x0, .07, .05, (x0 + x1) / 2, y, Z(o1 - .24)); m.bloc(G, .05, .07, o1 - o0, x1 - .04, y, Z((o0 + o1) / 2)); m.bloc(G, x1 - x0, .05, .07, (x0 + x1) / 2, y0 + .04, Z(o)); }
    for (const y of [y0, y1]) { m.bloc(W, x1 - x0, .28, .28, (x0 + x1) / 2, y, Z(o0)); m.bloc(W, .28, .28, o1 - o0, x0, y, Z((o0 + o1) / 2)); } m.bloc(W, .28, y1 - y0, .28, x1, (y0 + y1) / 2, Z(o0)); m.bloc(W, .28, y1 - y0, .28, x0, (y0 + y1) / 2, Z(o1));
    // rez-de-chaussée : galerie marchande
    for (let i = 0; i < 5; i++) { m.bloc(st('#ffdcaa', { em: .7 }), 2.7, 2.6, .1, -6.4 + i * 3.35, 1.7, Z(15.64)); m.bloc(st(['#ff2d95', '#19d3ff', '#ffd23f', '#8a4bff', '#2dffa0'][i], { em: 1.6 }), 3, .5, .3, -6.4 + i * 3.35, 3.4, Z(15.5), .04); }
  }
  const chatTete = () => mod(m => {
    const P = st('#ff9d3c', { em: .62, rough: .7 }), B = st('#fff1dd', { em: .8, rough: .7 }), R = st('#c9601a', { em: .5, rough: .7 }), Y = st('#7dffb0', { em: 1.6 }), N = st('#0a0a10', { rough: .1 }), K = st('#ff8fae', { em: 1 });
    m.boule(P, 2.5, 2.15, 2.6, 0, 0, 0, 26, 18); m.boule(B, 1.05, .82, 1.35, -1.72, -.75, 0, 18, 12); for (const s of [1, -1]) { m.boule(B, .8, .62, .75, -2.05, -.62, s * .52, 14, 10); m.boule(Y, .42, .68, .56, -1.98, .38, s * 1.05, 16, 12); m.boule(N, .22, .56, .2, -2.28, .38, s * 1.1, 12, 10); m.boule(st('#ffffff', { em: 2.4 }), .09, .15, .13, -2.47, .62, s * 1.0, 8, 6);
      poutre(m, P, [0, 1.35, s * 1.5], [-.1, 3.25, s * 2.02], 1.7, 1, .08, .06); poutre(m, K, [-.36, 1.5, s * 1.5], [-.3, 2.8, s * 1.9], 1, .7, .06, .06); for (let k = 0; k < 3; k++) poutre(m, B, [-2.3, -.6 + k * .16, s * 1.0], [-2.7, -.95 + k * .5, s * 3.3], .06, .06, .02, .02); for (let k = 0; k < 3; k++) m.dans(-1 + k * .85, 1.85 - k * k * .06, 0, 0, () => m.bloc(R, .3, .3, 1.7 - k * .2, 0, .12, 0, .1)); }
    m.boule(K, .2, .16, .24, -2.74, -.28, 0, 10, 8); m.tore(st('#e0203c', { em: .7 }), 1.7, .2, .5, -2, 0, 22, 8);
  });
  const chatCorps = m => { const P = st('#ff9d3c', { em: .55, rough: .7 }), B = st('#fff1dd', { em: .75, rough: .7 }), R = st('#c9601a', { em: .45, rough: .7 }); m.boule(P, 3.6, 2.7, 2.5, 1.2, 2.5, 0, 26, 18); m.boule(B, 1.6, 2, 1.7, -1.7, 2.2, 0, 18, 12); for (let k = 0; k < 4; k++) m.tore(R, 2.36 - k * .12, .17, .2 + k * 1, 2.6, 0, 26, 6); for (const s of [1, -1]) { m.boule(P, 1, .8, .8, -2.4, .7, s * 1.2, 14, 10); m.boule(B, .75, .5, .72, -3.3, .5, s * 1.2, 14, 10); m.boule(P, 1.7, 1.2, .9, 2.8, 1.2, s * 1.9, 16, 10); } };
  const queue = () => mod(m => { const P = st('#ff9d3c', { em: .55, rough: .7 }), R = st('#c9601a', { em: .45, rough: .7 }); for (let k = 0; k < 16; k++) { const a = k / 15; m.boule(k % 4 === 3 ? R : P, .5 - a * .14, .5 - a * .14, .5 - a * .14, Math.sin(a * 3) * 1.1, a * 4.6, Math.sin(a * 2.4) * .8, 10, 8); } });
  // Vague : crête qui s'enroule, en lames de couleur, avec écume
  const vague = (d, k) => mod(m => {
    const C = ['#06328f', '#0b56c9', '#1486ec', '#35b9ff', '#8fe6ff', '#ffffff'].map((h, i) => st(h, { em: .5 + i * .06, rough: .25 })), n = 15, L = 11; const P = (t, x) => { const e = 1 - .35 * Math.abs(x / L * 2 + .1 * Math.sin(x)) ** 2, a = t * 4.35 - .55, r = (3.5 - t * 1.9) * e, h = 5.6 * e; return t < .32 ? [x, h * (t / .32) ** 1.5 * .62, -d * (3.6 - 2.2 * t / .32 * e)] : [x + .3 * Math.sin(x * 2 + k), h * .62 + Math.sin(a) * r * .95 + .4, d * (-1.4 - Math.cos(a) * r * .8 + .9)]; };
    for (let i = 0; i < 22; i++) for (let j = 0; j < n; j++) { const x = i * .5 - L / 2, A = P(j / n, x), B = P(j / n, x + .5), D = P((j + 1) / n, x), E = P((j + 1) / n, x + .5), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N) || 1, S = C[Math.min(5, Math.floor((j + (i * 7 % 3) * .4) / n * 6.2))]; m.face(S, [A, B, E, D], N.map(q => q / l)); m.face(S, [A, B, E, D], N.map(q => -q / l)); }
    for (let i = 0; i < 46; i++) { const x = (i / 45 - .5) * L, t = .92 + .08 * Math.sin(i * 3.1), q = P(Math.min(1, t), x), r = .18 + .26 * Math.abs(Math.sin(i * 1.7)); m.boule(C[5], r, r, r, q[0], q[1] - .1 + .3 * Math.sin(i * 2.3), q[2] + .35 * Math.sin(i * 5.1), 8, 6); }
  });
  // Robot inventé « Hoshi » : veilleur à visière, anneau dans le dos et bras gantés de lumière
  const TR = () => ({ B: st('#e9edf6', { rough: .3, metal: .25, em: .05 }), N: st('#1b2136', { rough: .35, metal: .5 }), G: st('#59637c', { rough: .35, metal: .8 }), O: st('#ff7a1f', { rough: .35, em: .22 }), V: st('#25f2ff', { em: 3.4 }), R: st('#ff2d95', { em: 3 }) });
  function robotTete(m, q) { const { B, N, G, O, V } = q; m.bloc(N, .9, .6, .9, 0, -.95, 0, .1); m.boule(B, 1.02, 1, .96, 0, 0, 0, 20, 14); m.bloc(N, .62, .56, 1.5, -.72, .02, 0, .16); m.bloc(V, .12, .2, 1.3, -1.05, .08, 0, .04); for (const s of [1, -1]) { m.dans(0, 0, s * .98, 0, () => { m.cyl(O, .42, .3, 0, -.1, 0, 14); m.cyl(G, .22, .4, 0, -.12, 0, 10); }, { rx: s * PI / 2 }); m.dans(.15, .75, s * 1.02, 0, () => { m.boule(B, .3, .62, .2, 0, .25, 0, 12, 10); m.boule(V, .12, .34, .1, -.22, .3, s * .06, 8, 6); }, { rx: s * .3 }); } poutre(m, O, [-.75, .75, 0], [.5, 1.55, 0], .22, .3, .1, .1); m.bloc(B, .5, .3, .7, -.8, -.55, 0, .08); }
  function robotTorse(m, q) { const { B, N, G, O, V, R } = q; m.bloc(B, 2.3, 2.1, 3.6, 0, 1.6, 0, .35); m.bloc(N, 1.8, 1.5, 2.3, 0, .1, 0, .2); m.bloc(G, 2, .5, 2.6, 0, -.7, 0, .1); for (const s of [1, -1]) { m.dans(-1.05, 1.75, s * .95, 0, () => m.bloc(O, .5, 1.1, 1.2, 0, 0, 0, .16), { rz: .16 }); for (let k = 0; k < 3; k++) m.bloc(N, .1, .1, .8, -1.34 + k * .05, 1.5 + k * .24, s * .95); m.bloc(G, .5, 1.4, .3, -.8, .1, s * .8, .06); } m.dans(-1.22, 1.6, 0, 0, () => { m.cyl(G, .46, .2, 0, 0, 0, 18); m.cyl(V, .33, .26, 0, 0, 0, 18); }, { rz: PI / 2 }); m.bloc(N, 1.1, 1.9, 2.4, 1.4, 1.6, 0, .15); m.dans(2.1, 2.2, 0, PI / 2, () => { m.tore(G, 3, .16, 0, 0, 0, 40, 8); m.tore(R, 3, .08, 0, 0, -.14, 40, 6); m.tore(R, 3, .08, 0, 0, .14, 40, 6); for (let k = 0; k < 12; k++) m.dans(Math.cos(k / 12 * TAU) * 3.35, Math.sin(k / 12 * TAU) * 3.35, 0, 0, () => m.bloc(B, .6, .2, .16, 0, 0, 0, .04), { rz: k / 12 * TAU }); }); }
  function robotBras(m, q, A, B2, C2) { const { B, N, G, O, V } = q; m.boule(N, .55, .55, .55, ...A, 12, 9); m.bloc(B, 1.5, 1.15, 1.15, A[0], A[1] + .2, A[2] + Math.sign(A[2]) * .3, .25); m.bloc(O, 1.56, .22, 1.2, A[0], A[1] - .2, A[2] + Math.sign(A[2]) * .3, .06); poutre(m, G, A, B2, .5, .5); m.boule(N, .5, .5, .5, ...B2, 12, 9); poutre(m, B, B2, C2, .72, .72, 1, 1, true); const f = t => B2.map((v, i) => v + (C2[i] - v) * t); poutre(m, V, f(.55), f(.68), 1.02, 1.02); m.bloc(N, .85, .85, .85, C2[0], C2[1], C2[2], .18); for (let k = -1; k <= 1; k++) m.bloc(G, .5, .3, .24, C2[0] - .4, C2[1] - .1, C2[2] + k * .28, .06); }
  function robotJambes(m, q) { const { B, N, G, O, V } = q; for (const s of [1, -1]) { const z = s * .95, k = s > 0 ? -.35 : .35; m.boule(N, .6, .6, .6, 0, 8.1, z, 12, 9); poutre(m, G, [0, 8, z], [-.2 + k * .4, 4.6, z * 1.15], .7, .7); m.dans(-.1 + k * .2, 6.4, z * 1.08, 0, () => m.bloc(B, 1.25, 2.4, 1.15, 0, 0, 0, .22)); m.boule(O, .62, .62, .62, -.3 + k * .4, 4.6, z * 1.15, 12, 9); poutre(m, B, [-.15 + k * .4, 4.4, z * 1.15], [k, .9, z * 1.3], 1, 1, 1.5, 1.4); m.bloc(V, .12, 1.5, .3, -.72 + k * .7, 2.7, z * 1.22, .03); m.bloc(N, 2.6, .9, 1.5, -.35 + k, .45, z * 1.3, .22); m.bloc(O, .7, .6, 1.56, -1.45 + k, .4, z * 1.3, .12); } m.bloc(B, 1.7, 1, 2.5, 0, 8.6, 0, .2); poutre(m, O, [-.85, 8.9, 0], [-.7, 7.5, 0], .3, 1, .2, .6); }

  // Passerelle piétonne couverte, 7 m au-dessus de la route
  function passerelle(m, c, HW, titre, col) {
    const Z = HW + 3.4, V = st('#7fb7d8', { rough: .1, em: .12 }), S = st('#3a4058', { rough: .5, metal: .5 }), L = st(col, { em: 3 }), W = st('#eef4ff', { em: 2.4 }); m.bloc(S, 3.6, .5, 2 * Z + 3, 0, 7.15, 0, .05); m.bloc(c.acier, 4, .16, 2 * Z + 3.4, 0, 10.5, 0, .05); m.bloc(st('#fff0cf', { em: 1.7 }), .3, .06, 2 * Z, 0, 10.38, 0);
    for (const x of [-1.8, 1.8]) { treillis(m, c.acier, [x, 7.5, -Z - 1.4], [x, 7.5, Z + 1.4], [x, 10.3, -Z - 1.4], [x, 10.3, Z + 1.4], 12, .16, .1); m.bloc(V, .04, 1.05, 2 * Z + 2.6, x * .97, 8.02, 0); m.bloc(L, .1, .14, 2 * Z + 3, x * 1.05, 6.96, 0); m.bloc(L, .1, .1, 2 * Z + 3.4, x * 1.13, 10.56, 0); }
    // bandeau à lettres, des deux côtés
    for (const x of [-1, 1]) m.dans(x * 1.98, 9.1, 0, x * PI / 2, () => { m.bloc(c.noir, 11, 1.5, .2, 0, 0, 0, .04); m.cadre(L, 10.8, 1.3, 0, 0, .12, .04, 5); [...titre].forEach((ch, i, T) => ch !== ' ' && m.lettre(W, null, ch, 1.02, .08, (i - (T.length - 1) / 2) * Math.min(1.15, 9.8 / T.length), 0, .11)); });
    for (const s of [1, -1]) { // tour d'escalier, volées parallèles à la route
      const z = s * (Z + .1); for (const x of [-1.5, 1.5]) m.bloc(S, .5, 7, .5, x, 3.5, z, .04); for (let k = 0; k < 24; k++) m.bloc(c.betonS, .36, .1, 1.7, 1.9 + k * .34, 7.2 - k * .3, z, 0, 'gdhb'); for (const w of [-.88, .88]) { poutre(m, c.acier, [1.8, 8.3, z + w], [10.1, 1.1, z + w], .07); poutre(m, S, [1.8, 7, z + w], [10.1, -.1, z + w], .1, .32); poutre(m, L, [1.8, 8.4, z + w], [10.1, 1.2, z + w], .05); for (let k = 0; k < 7; k++) m.tige(c.acier, [2.2 + k * 1.25, 6.9 - k * 1.1, z + w], [2.2 + k * 1.25, 8 - k * 1.1, z + w], .03, 5); }
    }
  }
  // Guirlande de lanternes en travers de la route
  const voute = HW => mod(m => { const Z = HW + 1.3, c = couleurs(), H = z => 7.35 + 1.5 * (z / Z) ** 2, T = ['#ff4a2a', '#ffb23c', '#ff5aa8', '#ffd98a']; for (const s of [1, -1]) { m.tige(st('#7a1f18', { rough: .6 }), [0, 0, s * Z], [0, 9.3, s * Z], .13, 8); m.bloc(st('#c9201c', { rough: .5, em: .2 }), 2.2, .24, .24, 0, 9.1, s * Z, .05); m.bloc(c.betonS, .6, .4, .6, 0, .2, s * Z, .05); m.boule(st('#ffcf7a', { em: 2 }), .2, .2, .2, 0, 9.5, s * Z, 8, 6); }
    for (const x of [-.8, .8]) { for (let k = 0; k < 14; k++) { const a = -Z + k * Z / 7, b = a + Z / 7; m.tige(c.noir, [x, H(a) + .5, a], [x, H(b) + .5, b], .025, 4); } for (let k = 0; k < 9; k++) { const z = (k - 4 + (x > 0 ? .5 : 0)) * Z / 4.9; if (Math.abs(z) > Z - .4) continue; const y = H(z) - .05, S = st(T[(k + (x > 0 ? 2 : 0)) % 4], { em: 1.7 }); m.tour(S, [[.14, -.42], [.33, -.26], [.4, 0], [.33, .26], [.14, .42]], x, y, z, 12); m.cyl(c.noir, .16, .07, x, y + .4, z, 10); m.cyl(c.noir, .16, .07, x, y - .46, z, 10); m.tige(st('#ffcf7a', { em: .8 }), [x, y - .45, z], [x, y - .75, z], .03, 4); } }
  });

  function salleArcade(m, c, HW) { // côté droit : z = +écart, la façade regarde -z
    const N = st('#171a2a', { rough: .4, metal: .3 }), P = ['#ff2d95', '#19d3ff', '#ffd23f', '#8a4bff', '#2dffa0'], E = (h, em, anim = 0) => st(h, { em, anim }), Z = 15.4; m.bloc(N, 35, 17, 15, 0, 8.5, Z + 7.5, .15);
    // façade vitrée : étages de bornes, colonnes lumineuses
    for (let e = 0; e < 3; e++) { const y = 1.9 + e * 4.4; m.plaque(E(['#ffd1ee', '#cfeaff', '#e6d5ff'][e], .5), 32, 3.6, 0, y + .1, Z - .03, true); for (let i = 0; i < 15; i++) { const x = -14.7 + i * 2.1, h = P[(i * 2 + e) % 5]; m.bloc(st(h, { em: .5 }), 1.1, 2.1, .5, x, y - .7, Z - .32, .06); m.bloc(E(h, 2.4, 2 + (i % 7) / 7.1), .86, .66, .06, x, y - .1, Z - .6); m.bloc(N, 1.1, .12, .4, x, y - .62, Z - .66, .02); } m.bloc(E(P[e], 3), 34.4, .22, .3, 0, y + 2.1, Z - .2); m.bloc(N, 35, .5, 1, 0, y + 2.45, Z - .3, .05); }
    for (let i = 0; i < 9; i++) for (let k = 0; k < 10; k++) m.bloc(E(P[(i + k) % 5], 2.6, 3 + (k % 10) / 10.1), .34, 1.1, .3, -16.8 + i * 4.2, .9 + k * 1.3, Z - .8, .05);
    // pignons : bandes de néon et borne géante dessinée en tubes
    for (const x of [-17.56, 17.56]) { for (let k = 0; k < 6; k++) m.bloc(E(P[k % 5], 2.4), .1, .16, 13.4 - k * 1.5, x, 1.6 + k * .42, Z + 7.5 + k * .5); for (let k = 0; k < 6; k++) for (let j = 0; j < 8; j++) if (['.##..##.', '########', '#.####.#', '########', '.######.', '..#..#..'][k][j] === '#') m.bloc(E(k < 2 ? '#ff2d95' : '#8a4bff', 1.4), .3, 1, 1, x, 13.4 - k * 1.1, Z + 3.7 + j * 1.1, .06); }
    // enseigne : grandes lettres sur caisson, points qui courent
    m.bloc(st('#2b0f3d', { rough: .4 }), 31, 4.2, .8, 0, 16.2, Z - .9, .15); m.dans(0, 16.2, Z - 1.32, PI, () => { m.cadre(E('#ffd23f', 3.4), 30.4, 3.8, 0, 0, .02, .08, 6); [...'ゲームセンター幽霊'].forEach((ch, i, T) => m.lettre(E('#ffffff', 2.4), E(P[i % 5], 1.6), ch, 2.7, .3, (i - (T.length - 1) / 2) * 3.2, 0, .04)); for (let k = 0; k < 44; k++) for (const y of [1.65, -1.65]) m.boule(E('#fff1c0', 5, 3 + (k % 11) / 11.1), .1, .1, .1, -14.9 + k * .693, y, .12, 6, 4); });
    // fantôme en pixels géant et manette sur le toit
    const G = ['..####..', '.######.', '##.##.##', '##.##.##', '########', '########', '########', '#.#..#.#']; G.forEach((l, j) => [...l].forEach((q, i) => q === '#' && m.bloc(E(j < 4 ? '#7df9ff' : '#19d3ff', 1.5), .95, .95, .95, 9 - i, 26 - j, Z + 2, .08))); for (const x of [6.1, 3.1]) m.bloc(E('#ff2d95', 3, 4), .8, .9, .5, x + .5, 23.5, Z + 1.6); for (const x of [2, 9]) poutre(m, c.acier, [x, 17, Z + 3], [x, 24, Z + 2.6], .4);
    m.dans(-8, 17, Z + 4, 0, () => { m.bloc(st('#e02040', { rough: .35, em: .3 }), 11, 1.6, 6, 0, .8, 0, .4); m.cyl(c.noir, 1.3, .3, -2.7, 1.55, 0, 20); m.tige(c.acier, [-2.7, 1.6, 0], [-3.2, 5, -.7], .3, 10); m.boule(st('#ff3355', { em: .9, rough: .15 }), 1.15, 1.15, 1.15, -3.3, 5.7, -.8, 20, 14); ['#ffd23f', '#19d3ff', '#2dffa0'].forEach((h, i) => { m.cyl(c.noir, .92, .2, 1 + i * 1.6, 1.6, -.8 + i % 2 * 1.7, 18); m.cyl(E(h, 1.6, 4 + i / 3.1), .74, .5, 1 + i * 1.6, 1.6, -.8 + i % 2 * 1.7, 18); }); });
    // marquise et entrée
    m.bloc(N, 10, .5, 3.4, 0, 4.1, Z - 1.7, .1); for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) m.boule(E('#fff1c0', 5, 3 + (i + j) % 5 / 5.1), .11, .08, .11, -4.4 + i * 1.1, 3.82, Z - 3 + j * 1.1, 6, 4); m.bloc(E('#ff2d95', 3), 10.1, .14, .1, 0, 4.1, Z - 3.44);
  }
  // Carpe hologramme : nage par ondulation, lignes de balayage
  function carpes(ctx, L) {
    const g = new THREE.SphereGeometry(1, 40, 20), p = g.attributes.position, V = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = (1 - x) / 2; const e = Math.sin(Math.PI * Math.min(1, .12 + t * .86)) ** .8; V.push(x * 5, p.getY(i) * 1.5 * (e + .08), p.getZ(i) * 1.1 * (e + .05)); } const I = [...g.index.array]; const T = (a, b, c) => { const n = V.length / 3; V.push(...a, ...b, ...c); I.push(n, n + 1, n + 2); }; // nageoires
    for (const s of [1, -1]) { T([-4.6, 0, 0], [-8, 2.3 * s, 0], [-6.6, .2, 0]); T([1.6, -.6, s * .9], [.2, -1.4, s * 3], [-.6, -.7, s * 1]); } T([1.4, 1.3, 0], [-.6, 2.6, 0], [-2.2, 1.1, 0]);
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); f.setIndex(I); f.computeVertexNormals();
    const m = garde('carpe', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time }, vertexShader: 'uniform float t;varying vec3 o,n,v;varying float s;void main(){o=position;s=instanceMatrix[3].x;vec3 p=position;float k=(5.-p.x)*.1;p.z+=sin(p.x*.6+t*2.6+s)*k*k*1.5;vec4 m=modelViewMatrix*instanceMatrix*vec4(p,1.);v=-m.xyz;n=normalMatrix*mat3(instanceMatrix)*normal;gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float t;varying vec3 o,n,v;varying float s;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}void main(){float r=pow(max(0.,1.-abs(dot(normalize(n),normalize(v)))),1.6),e=.5+.5*sin(o.x*5.)*sin(o.y*7.+o.x*2.),b=.55+.45*sin(o.y*26.-t*7.),q=smoothstep(.1,.5,sin(o.x*1.1+s)+sin(o.y*1.7+o.z*2.));vec3 c=mix(vec3(.1,.75,1.),vec3(1.,.22,.5),q);c*=(.16+r*1.5+e*.25)*b*(.9+.1*step(.1,h(vec2(floor(t*18.),1.))));gl_FragColor=vec4(c*.8,1.);\n#include <encodings_fragment>\n}' }));
    const q = new THREE.InstancedMesh(f, m, L.length), M = new M4(), O = new THREE.Vector3(1, 1, 1), Qt = new THREE.Quaternion(), H = new THREE.Vector3(0, 1, 0); q.frustumCulled = false; q.renderOrder = 4; q.userData.mobile = true; q.userData.reflet = false; ctx.grp.add(q);
    const pose = t => { L.forEach((e, i) => { const a = t * e.v + e.f; q.setMatrixAt(i, M.compose(new THREE.Vector3(e.x + Math.cos(a) * e.r, e.z + Math.sin(t * .5 + i) * 1.2, -e.y + Math.sin(a) * e.r), Qt.setFromAxisAngle(H, -a - PI / 2), O.setScalar(e.k))); }); q.instanceMatrix.needsUpdate = true; }; pose(0); ctx.tick(pose);
  }
  // Ballet de drones : quatre figures qui se transforment l'une en l'autre
  function ballet(ctx, x, y, z, cap) {
    const n = 420, r = Sim.rng(5), F = [[], [], [], []], pix = ['..####..', '.######.', '##.##.##', '##.##.##', '########', '########', '########', '#.#..#.#'], cel = []; pix.forEach((l, j) => [...l].forEach((q, i) => q === '#' && cel.push([i - 3.5, 3.5 - j])));
    for (let i = 0; i < n; i++) { const a = i / n * TAU; F[0].push(16 * Math.sin(a) ** 3 * 1.5, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 1.5, (i % 3 - 1) * 2); const c = cel[i % cel.length]; F[1].push((c[0] + (r() - .5) * .8) * 5.4, (c[1] + (r() - .5) * .8) * 5.4, (r() - .5) * 4); const k = i % 60 / 60, w = i % 7 / 7 * TAU; F[2].push(Math.cos(w + k * 2.4) * (6 + k * 22), Math.sin(w + k * 2.4) * (6 + k * 22), Math.sin(k * 9) * 3); const h = Math.acos(1 - 2 * (i + .5) / n), g = i * 2.39996; F[3].push(23 * Math.sin(h) * Math.cos(g), 23 * Math.cos(h), 23 * Math.sin(h) * Math.sin(g)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(F[0], 3)); for (let k = 1; k < 4; k++) g.setAttribute('p' + k, new THREE.Float32BufferAttribute(F[k], 3));
    const m = garde('ballet', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time }, vertexShader: 'attribute vec3 p1,p2,p3;uniform float t;varying vec3 c;vec3 f(float k){return k<.5?position:k<1.5?p1:k<2.5?p2:p3;}vec3 h(float k){return k<.5?vec3(1.,.15,.45):k<1.5?vec3(.2,.85,1.):k<2.5?vec3(1.,.7,.2):vec3(.5,.35,1.);}void main(){float s=t/9.,i=mod(floor(s),4.),j=mod(i+1.,4.),e=smoothstep(.62,1.,fract(s)+.0006*mod(position.x*77.,60.)),a=t*.22;vec3 p=mix(f(i),f(j),e);p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz*vec2(1.,1.);p+=sin(t+position.yzx*3.)*.25;c=mix(h(i),h(j),e);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(950./-m.z,3.,16.);}', fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.,a=max(0.,1.-d);gl_FragColor=vec4(c*(a*a*1.4+smoothstep(.4,.1,d)*2.4),1.);\n#include <encodings_fragment>\n}' }));
    const q = new THREE.Points(g, m); q.position.set(x, z, -y); q.rotation.y = cap + PI / 2; q.frustumCulled = false; q.renderOrder = 4; q.userData.reflet = false; ctx.grp.add(q);
  }

  Decor.part('tokyo', 'neons', 17, ctx => {
    const plan = Tokyo.plan(ctx); if (plan.id !== 'neons') return; const { HW, at, r, S, tick, grp } = ctx, Q = S.chantier, c = couleurs(), P = plan.places, K = P.croisement, lum = [];
    const gens = (s, off, h, kind = 'debout', z = .02) => { const p = at(s, off); S.people.push({ x: p.x, y: p.y, z, h: p.h + h, kind }); };
    const local = (s, f, o) => { const g = mod(f); g.applyMatrix4(Q.ici(s)); return Q.poser(g, o); };
    // carrefour : bitume des rues latérales, passages piétons croisés, foule qui attend
    const zeb = st('#646974', { rough: .5 });
    local(K.s, m => {
      for (const [a, b] of [[HW + 1.1, 88], [-78, -HW - 1.1]]) { m.dalle(c.bitume, 25, b - a, 0, .045, -(a + b) / 2); for (let k = 0; k < 12; k++) for (const z of [a > 0 ? 13 : -13]) m.dalle(c.blanc, 1, 3.6, -11 + k * 2, .06, -z); for (let k = 0; k < 9; k++) m.dalle(c.blanc, .16, 3, 0, .06, -(a > 0 ? 24 + k * 7 : -24 - k * 6)); }
      for (const x of [-13.5, 13.5]) for (let k = 0; k < 9; k++) m.dalle(zeb, 3.4, .85, x, .032, (k - 4) * 1.62); m.dans(0, 0, 0, Math.atan2(HW * 1.7, 19), () => { for (let k = 0; k < 11; k++) m.dalle(zeb, 1, 3, (k - 5) * 1.75, .031, 0); });
      for (const x of [-13.4, 13.4]) for (const s of [1, -1]) for (let k = 0; k < 5; k++) { const z = s * (HW + 2.4 + k * 2.2); m.cyl(c.acier, .07, .9, x * .97, 0, z, 8); m.cyl(c.ledB, .08, .07, x * .97, .76, z, 8); }
    }, { recv: 1, reflet: false });
    for (const s of [1, -1]) for (let k = 0; k < 74; k++) { const u = (r() - .5) * 24, o = HW + 1.7 + r() ** 1.6 * 13; gens(K.s + u, s * o, -s * PI / 2 + (r() - .5) * .9, r() < .8 ? 'debout' : 'passant', .06); } ctx.pools([at(K.s, 14), at(K.s, -14), at(K.s, 34)], 26, '#ffd9b0', .3);
    // écrans en relief
    for (const [n, d, t, g] of [['chat', 1, '#1a0b3a', '#8a4bff'], ['vague', -1, '#041530', '#19a8ff'], ['dragon', -1, '#200a2a', '#ff2d95']]) local(P[n].s, m => { boiteEcran(m, c, d, t, g); if (n === 'chat') m.dans(-1.6, 8.3, -16, .5, () => chatCorps(m)); }, { cast: 1 });
    const bouge = []; const mobile = (geo, s, off, z, f) => { const q = Q.poser(geo, { seul: 1, reflet: false }), a = at(s, off); q.position.set(a.x, z, -a.y); bouge.push([q, a, f]); return q; };
    mobile(chatTete(), P.chat.s - 7.2, 12.4, 14.1, (q, a, t) => { const u = Math.sin(t * .7), v = Math.max(0, Math.sin(t * .31)) ** 3; q.rotation.set(0, a.h + .45 + u * .4, .1 + v * .25, 'YXZ'); q.position.y = 14 + Math.sin(t * 1.4) * .16 - v * .8; });
    mobile(queue(), P.chat.s + 2.6, 15.4, 11, (q, a, t) => { q.rotation.set(Math.sin(t * 1.7) * .35, a.h, -.5 + Math.sin(t * 1.1) * .3, 'YXZ'); });
    for (let k = 0; k < 2; k++) mobile(vague(-1, k * 2), P.vague.s - 2.4, -(15.6 + k * 1.7), 8.3, (q, a, t) => { const u = Math.sin(t * .9 + k * 2); q.rotation.set(0, a.h, 0); q.position.set(a.x + Math.cos(a.h) * u * 1.3, 8.3, -a.y - Math.sin(a.h) * u * 1.3); q.scale.set(1.22, (k ? 1.6 : 1.3) + .14 * Math.sin(t * .9 + k * 2 + 1.2), 1); });
    const tr = TR(); mobile(mod(m => { m.dans(.4, 3.1, 0, 0, () => robotTorse(m, tr), { s: 1.15 }); robotBras(m, tr, [.4, 5.7, 2.5], [-.6, 3.6, 3.6], [-2.6, 5.2, 3]); m.dans(.1, 7.7, 0, 0, () => robotTete(m, tr), { s: 1.35 }); }), P.dragon.s - 3.4, -15.2, 8.6, (q, a, t) => { q.scale.setScalar(1.22); q.rotation.y = a.h - .35 + Math.sin(t * .5) * .2; q.position.y = 8.4 + Math.sin(t * 1.1) * .15; });
    mobile(mod(m => { m.bloc(tr.N, 1.9, 1.9, 1.9, 0, 0, 0, .4); for (let k = -1.5; k < 2; k++) { m.bloc(tr.B, .9, .62, .44, -1.15, .4, k * .47, .14); m.bloc(tr.G, .7, .6, .42, -1.05, -.3, k * .47, .12); } m.bloc(tr.O, 1, .5, .6, -.5, -.75, .75, .15); poutre(m, tr.V, [.95, 0, 0], [1.3, 0, 0], 2.1, 2.1); poutre(m, tr.B, [1.3, 0, 0], [6, -.6, .4], 1.9, 1.9, 1.1, 1.1); }), P.dragon.s - 8.8, -12.2, 13, (q, a, t) => { q.scale.setScalar(1.25); const u = Math.max(0, Math.sin(t * .8)) ** 4 * 2.4; q.rotation.y = a.h - .2; q.position.set(a.x - Math.cos(a.h) * u, 12.4, -a.y + Math.sin(a.h) * u); });
    tick(t => { for (const [q, a, f] of bouge) f(q, a, t); });
    // robot de 18 m sur l'esplanade
    const E = P.esplanade; const R = mod(m => { m.dans(0, 1.5, 0, 0, () => { robotJambes(m, tr); m.dans(0, 10.1, 0, 0, () => robotTorse(m, tr)); robotBras(m, tr, [0, 12.2, 2.35], [.3, 9.9, 3.1], [-1.2, 8.3, 2.9]); robotBras(m, tr, [0, 12.2, -2.35], [-.6, 10.3, -3.5], [-2.2, 11.9, -3.5]); poutre(m, tr.G, [-2.2, 1, -3.5], [-2.2, 17.4, -3.5], .26); poutre(m, tr.V, [-2.2, 14, -3.5], [-2.2, 19, -3.5], .5, .16, .06, .06); m.dans(0, 14.3, 0, 0, () => robotTete(m, tr), { s: 1.12 }); }); for (let k = 0; k < 3; k++) m.cyl(k % 2 ? tr.N : c.betonS, 5.6 - k * .6, .5, 0, k * .5, 0, 8); m.tore(tr.R, 5.05, .06, 0, 0, 0, 8, 4); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + .39; m.bloc(c.noir, .6, .5, .6, Math.cos(a) * 5, 1.2, Math.sin(a) * 5, .06); m.boule(c.lampe, .2, .12, .2, Math.cos(a) * 5, 1.5, Math.sin(a) * 5, 8, 6); lum.push([[0, 0, 0], 0, '#000000']); } }); lum.length = 0;
    R.applyMatrix4(Q.ici(E.s + 1, -23.5, 0, -.75)); Q.poser(R, { cast: 1 }); if (Decor.faisceaux) { const q = at(E.s + 1, -23.5), F = [0, 1, 2, 3].map(k => { const a = k / 4 * TAU; return { p: [q.x + Math.cos(a) * 7, .6, -q.y + Math.sin(a) * 7], d: [-Math.cos(a) * 3.5, 16, -Math.sin(a) * 3.5], l: 26, r: 4, c: k % 2 ? [.05, .24, .3] : [.3, .08, .2] }; }); Decor.faisceaux(ctx, F, []); }
    for (let k = 0; k < 26; k++) { const a = r() * TAU, d = 7.5 + r() * 3, p = at(E.s + 1, -23.5); S.people.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, z: .06, h: a + PI + (r() - .5) * .6, kind: r() < .7 ? 'debout' : 'passant' }); }
    // salle d'arcade
    local(P.arcade.s, m => salleArcade(m, c, HW), { cast: 1 }); ctx.pools([-12, 0, 12].map(x => at(P.arcade.s + x, -12.5)), 14, '#ff5ac0', .5); for (let k = 0; k < 16; k++) gens(P.arcade.s + (r() - .5) * 26, -(HW + 2.6 + r() * 3), (r() < .5 ? -1 : 1) * PI / 2 + r() - .5);
    // passerelles
    for (const [s, t, col] of [[296, '夜空橋', '#19d3ff'], [655, '月光通り', '#ff2d95']]) { local(s, m => passerelle(m, c, HW, t, col), { cast: 1 }); for (const k of [1, -1]) for (const x of [0, 3, 6, 9]) { const p = at(s + x, k * (HW + 3.5)); ctx.occupy(p.x, p.y, 2); } for (let k = 0; k < 9; k++) { const o = (r() - .5) * 18; gens(s - 1 + r() * 2, o, (r() < .5 ? 1 : -1) * PI / 2, r() < .6 ? 'debout' : 'passant', 7.42); } }
    // voûtes de lanternes
    const L = []; for (const [a, b] of [[440, 560], [880, 1000]]) for (let s = a; s <= b; s += 9) { L.push(Q.ici(s)); for (const k of [1, -1]) { const p = at(s, k * (HW + 1.3)); ctx.occupy(p.x, p.y, .5); } } Q.semer(voute(HW), L); ctx.pools(L.map((m, i) => ({ x: m.elements[12], y: -m.elements[14], i })).filter(q => q.i % 2 === 0), 17, '#ff8a4a', .3);
    const h = at(K.s, 0); carpes(ctx, [{ x: h.x, y: h.y, z: 21, r: 15, v: .32, f: 0, k: 1.25 }, { x: h.x, y: h.y, z: 25, r: 11, v: .32, f: 3.3, k: .95 }]); Q.fondre(); const v = at(250, 0); ballet(ctx, v.x + Math.cos(v.h) * 210, v.y + Math.sin(v.h) * 210, 96, v.h);
  });

  /* ================= 5. REPÈRES DE COURSE : départ, arrivée, secteurs, bouts de route ================= */
  // Grand portique : deux tours à lames, poutre-écran ; il se franchit par -x. titre = lettres en relief
  function grandPortique(m, c, HW, titre, col) {
    const Z = HW + 2.1, S = st('#1b2030', { rough: .4, metal: .4 }), G = st('#c9d2e2', { rough: .35, metal: .5 }), L1 = k => st(col, { em: 3.2, anim: 3 + (k % 10) / 10.1 }), B = st('#ffffff', { em: 1.1 });
    for (const s of [1, -1]) {
      m.bloc(st('#5b6070', { rough: .8 }), 3, .5, 2.4, 0, .2, s * (Z + .4), .08); poutre(m, S, [0, .4, s * (Z + .5)], [0, 12.6, s * (Z + .1)], 1.9, 1.5, 1.3, 1, true);
      for (const x of [-1, 1]) { poutre(m, G, [x * 1.02, .4, s * (Z + .4)], [x * .74, 13.6, s * Z], .16, 1.7, .12, .9); for (let k = 0; k < 10; k++) { const t = k / 10, u = (k + .86) / 10, P = q => [x * (1.13 - .3 * q), .6 + 12.6 * q, s * (Z - .36 + .02 * q)]; poutre(m, L1(k), P(t), P(u), .1, .16); } }
      for (let k = 0; k < 5; k++) m.bloc(k % 2 ? S : G, 2.3 - k * .1, .22, 2 - k * .08, 0, 1.4 + k * 2.3, s * (Z + .4 - k * .06), .03);
      m.boule(st(col, { em: 3, anim: 4 }), .32, .32, .32, 0, 14, s * Z, 10, 7); m.bloc(c.noir, .8, .5, .9, -1.6, .3, s * (Z - .5), .05); m.dalle(st('#fff4dc', { em: 5 }), .5, .6, -1.6, .56, s * (Z - .5));
    }
    // poutre : treillis haut et bas autour de l'écran
    for (const x of [-.8, .8]) { treillis(m, G, [x, 7.05, -Z], [x, 7.05, Z], [x, 7.55, -Z], [x, 7.55, Z], 22, .1, .05); treillis(m, G, [x, 11.15, -Z], [x, 11.15, Z], [x, 11.75, -Z], [x, 11.75, Z], 22, .1, .05); } m.bloc(S, 1.1, 3.5, 2 * Z - .4, 0, 9.35, 0, .06);
    for (const x of [-1, 1]) m.dans(x * .57, 9.35, 0, x < 0 ? -PI / 2 : PI / 2, () => {
      m.cadre(st(col, { em: 3.4 }), 2 * Z - .8, 3.3, 0, 0, .06, .05, 5); const n = 22, w = (2 * Z - 1.4) / n; for (let i = 0; i < n; i++) for (const y of [1.3, 1.02, -1.02, -1.3]) if ((i + (Math.abs(y) > 1.1 ? 1 : 0)) % 2) m.plaque(B, w, .28, -(2 * Z - 1.4) / 2 + (i + .5) * w, y, .02);
      const L = [...titre], pas = Math.min(1.75, (2 * Z - 2.6) / L.length); L.forEach((ch, i) => { if (ch === ' ') return; const S = st('#ffffff', { em: 1.7 }), x = (i - (L.length - 1) / 2) * pas; m.lettre(S, st(col, { em: 1.5 }), ch === 'É' ? 'E' : ch, 1.6, .2, x, -.12, .04); if (ch === 'É') poutre(m, S, [x - .16, .66, .14], [x + .22, .88, .14], .16, .2, .16, .2, true); });
    });
    for (let k = -3; k <= 3; k++) { m.bloc(c.noir, .7, .4, .5, -1.2, 11.9, k * 2.2, .04); m.face(st('#fff4dc', { em: 6 }), [[-1.56, 11.75, k * 2.2 - .2], [-1.56, 11.75, k * 2.2 + .2], [-1.56, 12.05, k * 2.2 + .2], [-1.56, 12.05, k * 2.2 - .2]], [-1, 0, 0]); }
  }
  // Porte de secteur : cadre fin de lumière et petit panneau
  function porteSecteur(m, c, HW, n) {
    const Z = HW + .98, G = st('#aab4c8', { rough: .35, metal: .6 }), L = k => st('#ffb52e', { em: 3, anim: 3 + (k % 8) / 8.1 }), P = [[Z, 0], [Z, 6.2], [Z - 1.5, 7.75], [0, 7.75]]; for (const s of [1, -1]) { m.bloc(st('#e8b01e', { rough: .5 }), .5, .9, .4, 0, .45, s * (Z + .1), .04); for (let i = 0; i < 3; i++) { const a = [0, P[i][1], s * P[i][0]], b = [0, P[i + 1][1], s * P[i + 1][0]], q = i === 1 ? 2 : 6; poutre(m, G, a, b, .26, .2); for (let k = 0; k < q; k++) { const f = t => [-.15, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; poutre(m, L(k + i * 3), f(k / q), f((k + .9) / q), .07, .12); } } }
    m.bloc(c.noir, .2, .76, 3.9, 0, 7.16, 0, .03); m.dans(-.11, 7.16, 0, -PI / 2, () => { m.cadre(st('#ffb52e', { em: 2.6 }), 3.8, .68, 0, 0, .02, .025, 4); [...('SECTEUR ' + n)].forEach((ch, i) => ch !== ' ' && m.lettre(st('#ffffff', { em: 2.4 }), null, ch, .5, .03, (i - 4) * .37, 0, .02)); });
  }
  // Camion porte-conteneur garé, avant vers +x
  const camion = c => mod(m => {
    const P = st('#ffffff', { tint: 1, rough: .35, metal: .2 }); m.bloc(P, 2.3, 2.5, 2.4, 6.6, 2.1, 0, .16); m.bloc(st('#0b1018', { rough: .08, metal: .5 }), .1, .95, 2.1, 7.76, 2.7, 0, .03); for (const s of [1, -1]) { m.plaque(st('#0b1018', { rough: .08 }), 1.1, .8, 6.9, 2.7, s * 1.21, s < 0); m.bloc(st('#fff2cf', { em: 5 }), .08, .24, .5, 7.78, 1.25, s * .8, .02); m.bloc(st('#ff9a2e', { em: 3, anim: 1 + (s > 0 ? .5 : 0) }), .3, .16, .3, 6.6, 3.45, s * .9, .03); } m.bloc(c.noir, 14, .3, .9, 0, 1.05, 0, .03); m.bloc(P, 12.1, 2.6, 2.44, -1.2, 2.55, 0, .04); for (let k = 0; k < 40; k++) for (const s of [1, -1]) m.bloc(P, .12, 2.3, .05, -7 + k * .3, 2.55, s * 1.24, 0, 'gdra');
    for (const x of [-6, -4.7, -3.4, 4, 6.7]) for (const s of [1, -1]) m.dans(x, .5, s * .98, 0, () => { m.cyl(c.noir, .5, .34, 0, -.17, 0, 14); m.cyl(c.acier, .26, .36, 0, -.18, 0, 8); }, { rx: PI / 2 }); m.bloc(st('#ff2414', { em: 4 }), .06, .18, .4, -7.3, 1.2, .9); m.bloc(st('#ff2414', { em: 4 }), .06, .18, .4, -7.3, 1.2, -.9); m.bloc(c.ledR, 12, .05, .03, -1.2, 1.2, 1.26); m.bloc(c.ledR, 12, .05, .03, -1.2, 1.2, -1.26);
  });
  // Barrage au bout de la route : murets, flèches, gyrophares ; d = +1 : on y arrive par -x
  function barrage(m, c, HW) {
    for (let k = -4; k <= 4; k++) { m.bloc(k % 2 ? st('#d8dce2', { rough: .6, em: .1 }) : st('#d02a20', { rough: .5, em: .2 }), .7, .95, 1.8, 0, .47, k * 1.86, .1); m.boule(st('#ff9a2e', { em: 5, anim: 1 + ((k + 4) % 4) / 4.1 }), .13, .13, .13, 0, 1.08, k * 1.86, 8, 6); }
    m.bloc(c.noir, .3, 2.2, 13, 3.8, 2.6, 0, .05); for (const s of [-5, 5]) m.bloc(c.acierS, .3, 1.7, .3, 3.9, .8, s); for (let k = 0; k < 6; k++) { const z = -5.2 + k * 2.08, S = st('#ffb52e', { em: 4, anim: 3 + k / 6.1 }); for (const s of [1, -1]) poutre(m, S, [3.62, 2.6, z + .5], [3.62, 2.6 + s * .75, z - .35], .12, .22); }
  }
  Decor.part('tokyo', 'reperes', 16, function* (ctx) {
    const { T, HW, at, S } = ctx, plan = Tokyo.plan(ctx), Q = ctx.S.chantier || chantier(ctx), c = couleurs(); A().police(ctx.JP);
    const damier = (m, s, n) => { const q = at(s); m.avec(Q.mat(q.x, q.y, 0, q.h), () => { for (let i = 0; i < n; i++) for (let j = 0; j < 30; j++) m.dalle((i + j) % 2 ? c.noir : st('#e8e6e0', { rough: .5 }), .5, HW / 15, (i - (n - 1) / 2) * .5, .03, -HW + (j + .5) * HW / 15); }); };
    Q.poser(mod(m => {
      if (T.open) { damier(m, plan.fin, 8); for (let k = 0; k < 6; k++) for (const s of [1, -1]) m.avec(Q.ici(-3.2 - k * 8, s * 2.6), () => { m.dalle(c.blanc, .14, 2.6, 0, .03, 0); for (const z of [-1.3, 1.3]) m.dalle(c.blanc, 1.2, .1, -.6, .03, z); }); m.avec(Q.ici(0), () => m.dalle(c.blanc, .4, HW * 2 - 1.2, 0, .03, 0)); } else damier(m, 0, 6);
    }), { recv: 1, reflet: false });
    const porte = (s, t, col) => { const q = at(s), g = mod(m => grandPortique(m, c, HW, t, col)); g.applyMatrix4(Q.mat(q.x, q.y, 0, q.h)); Q.poser(g, { cast: 1 }); for (const k of [1, -1]) { const p = at(s, k * (HW + 2.5)); ctx.occupy(p.x, p.y, 1.8); } ctx.pools([at(s - 2, 4), at(s - 2, -4)], 17, col, .22); };
    porte(0, T.open ? 'DÉPART' : 'GHOSTLINE', T.open ? '#2dffa0' : '#ff2d95'); if (Decor.souffle()) yield; if (T.open) porte(plan.fin, 'ARRIVÉE', '#ff2d95');
    // secteurs : au tiers et aux deux tiers de la course (du tour sur un circuit fermé), sur la portion droite la plus proche
    Q.poser(mod(m => { [1, 2].forEach(n => { let s = Math.round(plan.fin * n / 3), b = s, k0 = 1e9; for (let d = -16; d <= 16; d += 2) { const k = Math.abs(T.K[(s + d + T.N) % T.N]) + Math.abs(d) * 1e-4; if (k < k0) { k0 = k; b = s + d; } } S.secteurs = (S.secteurs || []).concat(b); m.avec(Q.ici(b), () => porteSecteur(m, c, HW, n)); }); }));
    if (Decor.souffle()) yield; if (!T.open) return Q.fondre();
    // bouts de route fermés : barrage, camions en travers, mur de conteneurs. Hors d'atteinte : les murs laissent dépasser la voiture d'une demi-largeur de route
    const RECUL = HW + 2.6, bouts = [[T.coupe, 1, RECUL], [T.coupe + 1, -1, -RECUL]], cam = [], L = []; Q.poser(mod(m => { for (const [i, d, e] of bouts) { const a = at(i), M = Q.mat(a.x + T.TX[a.i] * e, a.y + T.TY[a.i] * e, 0, a.h + (d > 0 ? 0 : PI)); m.avec(M, () => barrage(m, c, HW)); } }), { reflet: false });
    for (const [i, d] of bouts) { const a = at(i), u = d * 4.5, P = (x, y) => ({ x: a.x + T.TX[a.i] * x - T.TY[a.i] * y, y: a.y + T.TY[a.i] * x + T.TX[a.i] * y }); [[4.5, 5.6, .06], [4.8, -8.6, PI + .1]].forEach(([x, y, t], k) => { const p = P(d * (x + RECUL + 4.1), y); cam.push({ m: Q.mat(p.x, p.y, 0, a.h + PI / 2 + t), c: ctx.lin(k ? '#1f5fa8' : '#c8321f') }); }); void u; for (let k = -2; k <= 2; k++) for (let j = 0; j < 4 - Math.abs(k); j++) { const p = P(d * (13.6 + RECUL), k * 12.3); L.push({ x: p.x, y: p.y, z: j * 2.6, h: a.h + PI / 2 }); } }
    Q.semer(camion(c), cam, { cast: 1 }); conteneurs(ctx, L); Q.fondre();
  });
})();
