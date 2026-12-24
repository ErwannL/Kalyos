/* Les « tas » : obstacles qui éclatent (pneus, feuilles, bonshommes). Purement visuel : le choc lui-même est dans sim.js.
   Un tas est d'abord un modèle entier, en un appel de dessin par genre. Au choc il disparaît et ses morceaux prennent sa place :
   de vrais petits solides (poids, rebond, frottement, roulement, chute sur le flanc), sans aucun effet sur les voitures.

   Tas.monter(T, monde, qualite, saison)  pose tout ; monde = contexte du décor (world.js s'en charge à chaque circuit)
   Tas.eclater(k, { x, y, vx, vy }, force, decalage)  k = rang dans T.tas (ou T.tas[..].k) ; force 0 à 1 ; decalage -1 (droite) à 1 (gauche)
   Tas.reformer(k)      les débris fondent, le tas repousse en une demi-seconde
   Tas.surveiller(c)    à chaque image, par joueur : reforme ce qu'il n'a pas percuté ce tour-ci et qui arrive devant lui
   Tas.temps(t)         facultatif, temps de course : un retour en arrière (replay, recommencer) remet tout en place
   Tas.reset()          tout redevient entier, tout de suite
   Tas.pas(dt)          une image ; appelé par world.js, PAS par game.js
   Tas.peau(genre)      nom de l'habillage : feuilles, poudreuse, foin, petales, herbe, cartons, neige, epouvantail, gonflable, pneus

   MODÈLES : TasLourds.modeles[genre] et TasLegers.modeles[genre] = { entier(o) -> pièces, morceaux(o) -> liste }.
   o = { genre, peau, th, saison, qualite, nuit, r, haut, alea() } ; r = demi-largeur (m), haut = hauteur (m).
   Repère : +x vers l'avant de la route, +y en haut, +z à droite, posé sur y = 0, centré.
   pièces : liste de Decor.tint, [[géométrie(s), '#couleur', { em, rough, metal, tint... }], ...].
   morceau : { geo, x, y, z, masse, rebond, roule } et, facultatifs :
     geo    pièces (comme ci-dessus) ou géométrie déjà passée par Decor.tint. Les morceaux qui citent LE MÊME objet geo partent
            en un appel : 4 geo différentes au plus par genre. Géométrie centrée sur l'origine.
     mat    matière (Decor.matter() par défaut) ; c = '#couleur' de l'instance (pièces avec tint: 1) ; rx, ry, rz (angles), s (taille)
     forme  'roue' (axe z), 'boule', 'boite', 'plume' (plaque légère) ; par défaut selon roule. Mesures lues sur la géométrie.
     masse  kg ; rebond 0 à 1 ; roule 0 (s'arrête vite) à 1 ; vole 0 à 1 (freiné et porté par l'air) ; vie : secondes avant de fondre
   Les morceaux les plus importants d'abord : les qualités basses n'en prennent que le début. */
const Tas = (() => {
  'use strict';
  const PLAFOND = [60, 90, 140, 180], MAXI = 360, FORMES = { boule: 0, boite: 1, roue: 2, plume: 3 };
  const V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), E = new THREE.Euler(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  const borne = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- habillage ---------- */
  let th = 'stade', saison = 'ete';
  function peau(genre) {
    if (genre === 'pneus') return 'pneus'; const hiver = saison === 'hiver';
    if (genre === 'bonhomme') return hiver ? 'neige' : th === 'stade' || th === 'tokyo' ? 'gonflable' : 'epouvantail';
    if (th === 'tokyo') return 'cartons'; if (hiver) return 'poudreuse'; if (saison === 'automne' || th === 'boue') return 'feuilles';
    return th === 'canyon' ? 'foin' : saison === 'printemps' ? (th === 'touge' ? 'petales' : 'herbe') : 'foin';
  }
  // Modèle de secours, tant que le vrai manque
  const secours = {
    entier: o => [[new THREE.SphereGeometry(1, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(o.r, o.haut, o.r), { pneus: '#26272b', bonhomme: '#f2f5fa' }[o.genre] || '#b06a2c', {}]],
    morceaux: o => { const g = [[new THREE.IcosahedronGeometry(.2, 0), { pneus: '#26272b', bonhomme: '#f2f5fa' }[o.genre] || '#b06a2c', {}]]; return Array.from({ length: 40 }, () => { const a = o.alea() * 6.283, d = Math.sqrt(o.alea()) * o.r * .8; return { geo: g, x: Math.cos(a) * d, y: .2 + o.alea() * o.haut * .7, z: Math.sin(a) * d, masse: 4, rebond: .4, roule: .6 }; }); },
  };
  const modele = genre => { for (const L of [typeof TasLourds !== 'undefined' && TasLourds, typeof TasLegers !== 'undefined' && TasLegers]) if (L && L.modeles && L.modeles[genre]) return L.modeles[genre]; return secours; };

  /* ---------- état ---------- */
  let T = null, ctx = null, groupe = null, tas = [], genres = [], geos = [], rang = 0, vifs = 0, sale = false, chauffe = 0, bord = .5, dernierT = -1, alea = Math.random;
  // Morceaux : tableaux fixes, jamais refaits pendant la course
  const F = n => new Float32Array(MAXI * n), P = F(3), D = F(3), W = F(3), O = F(4), SOL = F(4), LAT = F(3), A = F(1), CALME = F(1), VIE = F(1), FOND = F(1), COUP = F(1), GEO = new Int16Array(MAXI), TASK = new Int16Array(MAXI), DEF = new Array(MAXI).fill(null), ETAT = new Uint8Array(MAXI); // ETAT : 0 libre, 1 en mouvement, 2 endormi
  const DEHORS = new Uint8Array(MAXI), bilan = { vifs: 0, poses: 0, ms: 0 };

  function demonter() {
    if (groupe) { groupe.parent && groupe.parent.remove(groupe); for (const m of groupe.children) { m.geometry.dispose(); m.dispose(); } }
    groupe = null; tas = []; genres = []; geos = []; T = ctx = null; ETAT.fill(0); DEF.fill(null); vifs = 0;
  }
  const lot = (geo, mat, n, ombre) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < n; i++) m.setColorAt(i, C.setRGB(1, 1, 1)); m.count = 0; m.frustumCulled = false; m.castShadow = ombre; m.receiveShadow = true; m.userData.mobile = true; m.userData.part = 'tas'; groupe.add(m); return m; };
  const geometrie = g => Array.isArray(g) ? Decor.tint(g) : g;

  function monter(piste, monde, qualite = 3, sais = 'ete') {
    demonter(); if (!piste || !piste.tas || !piste.tas.length || !monde) return; T = piste; ctx = monde; th = T.theme; saison = sais; alea = Sim.rng(4711); dernierT = -1;
    groupe = new THREE.Group(); groupe.name = 'tas'; monde.scene.add(groupe); bord = { stade: .5, tokyo: .3, touge: .3, canyon: .8, boue: .9 }[th] || .5;
    T.tas.forEach((q, n) => {
      const i = q.i, z = hauteur(q.x, q.y); let g = genres.find(g => g.nom === q.genre);
      if (!g) genres.push(g = { nom: q.genre, r: q.r, haut: q.haut, tas: [], L: [], m: null });
      const t = { n, k: q.k === undefined ? n : q.k, g, s: T.S ? T.S[i] : i, x: q.x, y: z, z: -q.y, h: q.h === undefined ? Math.atan2(T.TY[i], T.TX[i]) : q.h, kr: q.r / g.r, kh: q.haut / g.haut, taille: 1, etat: 0, age: 0, vu: false }; tas.push(t); g.tas.push(t);
    });
    for (const g of genres) {
      const o = { genre: g.nom, peau: peau(g.nom), th, saison, qualite, nuit: th === 'tokyo' || th === 'touge', r: g.r, haut: g.haut, alea }, ombre = qualite > 1; let mod = modele(g.nom), E0, L;
      try { E0 = mod.entier(o); L = mod.morceaux(o); } catch (e) { console.error('tas ' + g.nom, e); E0 = secours.entier(o); L = secours.morceaux(o); }
      g.m = lot(geometrie(E0), Decor.matter(), g.tas.length, ombre); const vus = new Map();
      for (const d of L) {
        let e = vus.get(d.geo); if (!e) { const geo = geometrie(d.geo); geo.computeBoundingBox(); const b = geo.boundingBox; vus.set(d.geo, e = { n: 0, i: geos.length, geo, mat: d.mat || Decor.matter(), a: [Math.max(-b.min.x, b.max.x), Math.max(-b.min.y, b.max.y), Math.max(-b.min.z, b.max.z)] }); geos.push(e); }
        e.n++; const s = d.s || 1, forme = FORMES[d.forme] ?? (d.roule > .5 ? 0 : d.vole > .4 ? 3 : 1), [a, b, c] = e.a.map(v => v * s), ray = forme === 0 ? (a + b + c) / 3 : forme === 2 ? Math.max(a, b) : Math.sqrt(a * a + b * b + c * c);
        Q.setFromEuler(E.set(d.rx || 0, d.ry || 0, d.rz || 0)); g.L.push({ geo: e.i, x: d.x, y: d.y, z: d.z, q: [Q.x, Q.y, Q.z, Q.w], s, c: d.c ? new THREE.Color(d.c).convertSRGBToLinear() : null, masse: d.masse || 1, rebond: d.rebond ?? .3, roule: d.roule ?? .3, vole: d.vole || 0, vie: d.vie || 0, forme, a, b, e: c, ray, inertie: (forme === 2 ? .7 : .42) * ray * ray });
      }
    }
    for (const e of geos) e.m = lot(e.geo, e.mat, Math.min(MAXI, Math.max(4, e.n * 3)), qualite > 1); chauffe = 3; poserEntiers(true); dessiner();
  }

  /* ---------- sol, pente et bord de la route ---------- */
  let hs = 0, off = 99, ir = -1;
  function hauteur(x, y) { // repère du circuit ; remplit ir (rang) et off (écart à l'axe)
    const ix = Math.round(x - T.x0), iy = Math.round(y - T.y0); ir = ix < 0 || iy < 0 || ix >= T.W || iy >= T.H || !T.I ? -1 : T.I[iy * T.W + ix]; off = 99; let z = null;
    if (ir >= 0) { const a = x - T.X[ir], b = y - T.Y[ir]; off = b * T.TX[ir] - a * T.TY[ir]; z = Sim.zAt(T, x, y); if (z !== null && T.sauts && T.sauts.length && Math.abs(off) < T.hw + 1) z += Sim.rampe(T, T.S[ir] + a * T.TX[ir] + b * T.TY[ir], off); }
    if (z === null || !T.Z && Math.abs(off) > T.hw + 1.5) { const g = ctx.ground(x, y); if (g === g && g !== undefined) z = g; } return z || 0;
  }
  function sonder(j) {
    const a = j * 3, x = P[a], y = -P[a + 2]; hs = hauteur(x, y) + .015; let nx = 0, ny = 1, nz = 0;
    if (ir >= 0) { LAT[a] = -T.TY[ir]; LAT[a + 1] = off; LAT[a + 2] = -T.TX[ir]; if (T.Z) { const p = (T.Z[(ir + 2) % T.N] - T.Z[(ir - 2 + T.N) % T.N]) / 4; if (Math.abs(p) < .6) { const l = 1 / Math.sqrt(1 + p * p); nx = -p * T.TX[ir] * l; ny = l; nz = p * T.TY[ir] * l; } } } else LAT[a + 1] = 99;
    const s = j * 4; SOL[s] = nx; SOL[s + 1] = ny; SOL[s + 2] = nz; SOL[s + 3] = nx * x + ny * hs + nz * P[a + 2]; // plan sous le morceau, valable pour toute l'image
  }

  /* ---------- un solide, un petit pas ---------- */
  function avancer(j, dt, temps) {
    const d = DEF[j], a = j * 3, o = j * 4, vol = d.vole; D[a + 1] -= 11 * dt;
    if (vol) { const f = Math.exp(-dt * vol * 3.2), n = j * 1.7 + temps * (2 + j % 5 * .5); D[a] = D[a] * f + Math.sin(n) * vol * 2.6 * dt; D[a + 1] = D[a + 1] * Math.exp(-dt * vol * 6); D[a + 2] = D[a + 2] * f + Math.cos(n * 1.3) * vol * 2.6 * dt; }
    P[a] += D[a] * dt; P[a + 1] += D[a + 1] * dt; P[a + 2] += D[a + 2] * dt;
    const tour = W[a] * W[a] + W[a + 1] * W[a + 1] + W[a + 2] * W[a + 2]; if (tour > 900) { const k = 30 / Math.sqrt(tour); W[a] *= k; W[a + 1] *= k; W[a + 2] *= k; }
    let x = O[o], y = O[o + 1], z = O[o + 2], w = O[o + 3]; const h = dt * .5, wx = W[a] * h, wy = W[a + 1] * h, wz = W[a + 2] * h;
    const x2 = x + wx * w + wy * z - wz * y, y2 = y + wy * w + wz * x - wx * z, z2 = z + wz * w + wx * y - wy * x, w2 = w - wx * x - wy * y - wz * z, l = 1 / Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2 + w2 * w2);
    x = O[o] = x2 * l; y = O[o + 1] = y2 * l; z = O[o + 2] = z2 * l; w = O[o + 3] = w2 * l;
    // point le plus bas du solide : direction du sol dans son repère, puis retour
    const nx = SOL[o], ny = SOL[o + 1], nz = SOL[o + 2], gx = -nx, gy = -ny, gz = -nz, haut = nx * P[a] + ny * P[a + 1] + nz * P[a + 2] - SOL[o + 3]; if (haut > d.ray) return;
    const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w), r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w), r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
    const lx = r00 * gx + r10 * gy + r20 * gz, ly = r01 * gx + r11 * gy + r21 * gz, lz = r02 * gx + r12 * gy + r22 * gz; let cx, cy, cz;
    if (d.forme === 0) { cx = lx * d.ray; cy = ly * d.ray; cz = lz * d.ray; }
    else if (d.forme === 2) { const q = Math.sqrt(lx * lx + ly * ly), k = q > .15 ? d.ray / q : d.ray / .15; cx = lx * k; cy = ly * k; cz = borne(lz * (D[a] * D[a] + D[a + 2] * D[a + 2] > 12 ? 9 : 1.6), -1, 1) * d.e; } // à plat, l'appui revient au centre : la roue ne tremble pas
    else { cx = borne(lx * 7, -1, 1) * d.a; cy = borne(ly * 7, -1, 1) * d.b; cz = borne(lz * 7, -1, 1) * d.e; }
    const rx = r00 * cx + r01 * cy + r02 * cz, ry = r10 * cx + r11 * cy + r12 * cz, rz = r20 * cx + r21 * cy + r22 * cz, enf = -(haut + rx * nx + ry * ny + rz * nz); if (enf < 0) return;
    P[a] += nx * enf * .5; P[a + 1] += ny * enf * .5; P[a + 2] += nz * enf * .5;
    let vx = D[a] + W[a + 1] * rz - W[a + 2] * ry, vy = D[a + 1] + W[a + 2] * rx - W[a] * rz, vz = D[a + 2] + W[a] * ry - W[a + 1] * rx; const vn = vx * nx + vy * ny + vz * nz, inv = 1 / d.inertie; let jn = 0;
    if (vn < 0) { const tx = ry * nz - rz * ny, ty = rz * nx - rx * nz, tz = rx * ny - ry * nx; jn = -(1 + (vn < -.9 ? d.rebond : 0)) * vn / (1 + (tx * tx + ty * ty + tz * tz) * inv); D[a] += nx * jn; D[a + 1] += ny * jn; D[a + 2] += nz * jn; W[a] += tx * jn * inv; W[a + 1] += ty * jn * inv; W[a + 2] += tz * jn * inv; }
    vx -= nx * vn; vy -= ny * vn; vz -= nz * vn; const vt = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (vt > 1e-4) { const ux = -vx / vt, uy = -vy / vt, uz = -vz / vt, tx = ry * uz - rz * uy, ty = rz * ux - rx * uz, tz = rx * uy - ry * ux, jt = Math.min((.75 - .2 * (vt > 4 ? 1 : 0)) * Math.max(jn, 11 * dt), vt / (1 + (tx * tx + ty * ty + tz * tz) * inv)); D[a] += ux * jt; D[a + 1] += uy * jt; D[a + 2] += uz * jt; W[a] += tx * jt * inv; W[a + 1] += ty * jt * inv; W[a + 2] += tz * jt * inv; }
    // résistance au roulement (triplée dans l'herbe), pivotement
    const v = Math.sqrt(D[a] * D[a] + D[a + 2] * D[a + 2]), roue = d.forme === 2, plat = roue && Math.abs(lz) > .75, freine = v > .01 ? Math.max(0, 1 - ((3.2 - d.roule) * (DEHORS[j] || Math.abs(LAT[a + 1]) > T.hw + 1 ? 3 : 1) / v + .22) * dt) : 0; D[a] *= freine; D[a + 2] *= freine;
    const f = (roue && !plat ? Math.max(freine, 1 - 2.5 * dt) : Math.exp(-dt * (plat ? 5 : .8 + (1 - d.roule) * 7))) * (roue ? 1 : Math.max(freine, .9)); W[a] *= f; W[a + 1] *= f * (1 - dt); W[a + 2] *= f;
    if (roue && Math.abs(lz) < .6) { // une roue penchée tourne du côté où elle penche ; quand elle ralentit, elle vacille et se couche
      const kx = r02, ky = r12, kz = r22; if (v > 1.5) { const droite = lz * (kz * D[a] - kx * D[a + 2]) / v; W[a + 1] += (borne(-9.8 * droite / v, -4, 4) - W[a + 1]) * Math.min(1, dt * 9); }
      const lent = 5 - v; if (lent > 0) { const s = (lz < 0 ? -1 : 1) * lent * 4 * dt; W[a] += (ky * gz - kz * gy) * s; W[a + 1] += (kz * gx - kx * gz) * s; W[a + 2] += (kx * gy - ky * gx) * s; }
    }
  }

  /* ---------- morceaux ---------- */
  function place() { // une case libre ; sinon le plus vieux débris endormi, sinon le plus vieux tout court
    let b = -1, m = -1; for (let j = 0; j < MAXI; j++) { if (!ETAT[j]) return j; const v = A[j] + (ETAT[j] === 2 ? 1000 : 0); if (v > m) { m = v; b = j; } } return b;
  }
  const qui = k => { for (const t of tas) if (t.k === k) return t; return null; };

  function eclater(k, c, force = .7, dec = 0) {
    const t = T && qui(k); if (!t || !c) return; force = borne(force || 0, .15, 1); dec = borne(dec || 0, -1, 1); const vx = c.vx || 0, vz = -(c.vy || 0), v = Math.sqrt(vx * vx + vz * vz), L = t.g.L, cap = PLAFOND[borne(ctx.level(), 0, 3)], co = Math.cos(t.h), si = Math.sin(t.h);
    const dx = v > 1 ? vx / v : co, dz = v > 1 ? vz / v : -si; // sens de la voiture
    if (t.etat === 1 && t.age < 1.2) { t.age = 0; return; } // déjà en l'air : la voiture pousse simplement ce qui reste (voir bousculer)
    let vivants = 0; for (let j = 0; j < MAXI; j++) if (ETAT[j] === 1) vivants++; const n = Math.min(L.length, Math.floor(cap * .75), Math.max(12, cap - vivants)); for (let trop = vivants + n - cap; trop > 0; trop--) { let b = -1; for (let j = 0; j < MAXI; j++) if (ETAT[j] === 1 && (b < 0 || A[j] > A[b])) b = j; if (b < 0) break; ETAT[b] = 0; }
    for (let i = 0; i < n; i++) {
      const d = L[i], j = place(), a = j * 3, o = j * 4, px = d.x * t.kr, py = d.y * t.kh, pz = d.z * t.kr, X = co * px + si * pz, Z = -si * px + co * pz;
      P[a] = t.x + X; P[a + 1] = t.y + py; P[a + 2] = t.z + Z; Q.set(d.q[0], d.q[1], d.q[2], d.q[3]).premultiply(Q2.setFromAxisAngle(Y, t.h)); O[o] = Q.x; O[o + 1] = Q.y; O[o + 2] = Q.z; O[o + 3] = Q.w;
      // écart à la trajectoire de la voiture : le cœur du choc part vite et devant, les bords s'écartent
      const lat = -(P[a] - c.x) * dz + (P[a + 2] + c.y) * dx, pres = Math.exp(-lat * lat / 1.6), lourd = 1 / Math.sqrt(1 + d.masse * .05), u = alea(), w = alea(), e = v * force * (.3 + .62 * pres * (.55 + .45 * u)), cote = (lat >= 0 ? 1 : -1) * (.35 + .65 * w) * (1.2 + v * .15) * (.55 + force * .6) + lat * 1.3, monte = (1.1 + v * .105 * force * (.35 + u)) * (.55 + .45 * lourd) * (.7 + .6 * py / t.g.haut);
      D[a] = dx * e - dz * cote; D[a + 1] = monte; D[a + 2] = dz * e + dx * cote; const tour = (v * .35 * force + 2) * (.4 + .8 * w) / Math.max(.35, d.ray * 2);
      W[a] = dz * tour + (alea() - .5) * tour * 1.1; W[a + 1] = (alea() - .5) * tour * 1.2; W[a + 2] = -dx * tour + (alea() - .5) * tour * 1.1;
      DEF[j] = d; GEO[j] = d.geo; TASK[j] = t.n; ETAT[j] = 1; A[j] = 0; CALME[j] = 0; FOND[j] = 1; VIE[j] = d.vie || 0; COUP[j] = .12; DEHORS[j] = 0;
    }
    t.etat = 1; t.taille = 0; t.age = 0; sale = true; poserEntiers(true);
  }
  function reformer(k) { const t = T && qui(k); if (!t || t.etat !== 1) return; t.etat = 2; t.age = 0; for (let j = 0; j < MAXI; j++) if (ETAT[j] && TASK[j] === t.n && !(VIE[j] && VIE[j] < A[j])) VIE[j] = A[j] + .01; }
  function reset() { dernierT = -1; if (!T) return; ETAT.fill(0); vifs = 0; for (const t of tas) { t.etat = 0; t.taille = 1; t.age = 0; } poserEntiers(true); dessiner(); }
  function temps(t) { if (t < dernierT - .25) reset(); dernierT = t; }
  // c : voiture d'un joueur local (sim.js). Ce qu'il n'a pas percuté doit être entier quand il arrive
  function surveiller(c, tour) {
    if (!T || !c) return; if (tour === undefined && Sim.tourDe) tour = Sim.tourDe(T, c); const L = T.open ? 1e9 : T.L || T.N, s = T.S ? T.S[c.idx] : c.idx;
    for (const t of tas) { if (t.etat !== 1 || t.age < .3) continue; let d = t.s - s; if (!T.open) d = ((d % L) + L) % L; if (d > 2 && d < 150 && !(c.tasTour && c.tasTour[t.k] === tour && tour !== undefined)) reformer(t.k); }
  }

  // Une voiture qui passe dans les débris les repousse devant elle et sur les côtés
  function bousculer(L, dt) {
    for (let n = 0; n < L.length; n++) {
      const c = L[n]; if (c.garee) continue; const v = c.vf !== undefined ? c.vf : c.v || 0; if (Math.abs(v) < .5) continue; const co = Math.cos(c.h), si = Math.sin(c.h), z = -c.y;
      for (let j = 0; j < MAXI; j++) {
        if (!ETAT[j] || COUP[j] > 0) continue; const a = j * 3, x = P[a] - c.x, y = P[a + 2] - z; if (x > 5 || x < -5 || y > 5 || y < -5) continue; const d = DEF[j], av = x * co - y * si, lat = x * si + y * co, r = d.ray * .6; // lat > 0 : à droite
        if (av > 2.3 + r || av < -2 || Math.abs(lat) > .92 + r) continue; const o = j * 4, bas = P[a + 1] - (SOL[o + 3] - SOL[o] * P[a] - SOL[o + 2] * P[a + 2]) / Math.max(.3, SOL[o + 1]) - (c.alt || 0); if (bas > 1.2 || bas < -.8) continue;
        const cote = lat >= 0 ? 1 : -1, av2 = D[a] * co - D[a + 2] * si; if (av2 > v * 1.02 && av > 1.5) continue; const u = alea(), f = Math.max(av2, v * (av > 1 ? .55 + .5 * u : .25 + .3 * u)), g = cote * (1 + Math.abs(v) * (.07 + .1 * alea()));
        D[a] = co * f + si * g; D[a + 2] = -si * f + co * g; D[a + 1] = Math.max(D[a + 1], .8 + Math.abs(v) * .05 * u / Math.sqrt(1 + d.masse * .05)); W[a + 1] += cote * (u - .3) * 6; W[a] -= si * f * .5; W[a + 2] -= co * f * .5; COUP[j] = .16; CALME[j] = 0; ETAT[j] = 1; sale = true;
      }
    }
  }
  // Les gros morceaux ne se traversent pas : on les écarte à plat
  const gros = new Int16Array(MAXI);
  function ecarter() {
    let n = 0; for (let j = 0; j < MAXI; j++) if (ETAT[j] && DEF[j].masse > 3 && DEF[j].ray > .2) gros[n++] = j; if (n > 90) n = 90;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const i = gros[p], j = gros[q]; if (ETAT[i] !== 1 && ETAT[j] !== 1 || A[i] < .25 && A[j] < .25) continue; const a = i * 3, b = j * 3, x = P[b] - P[a], z = P[b + 2] - P[a + 2], y = P[b + 1] - P[a + 1], R = (DEF[i].ray + DEF[j].ray) * .82, d2 = x * x + z * z + y * y * 2; if (d2 > R * R || d2 < 1e-6) continue;
      const l = Math.sqrt(x * x + z * z) + 1e-4, k = Math.min(.05, (R - Math.sqrt(d2)) * .25), ux = x / l, uz = z / l, vr = (D[b] - D[a]) * ux + (D[b + 2] - D[a + 2]) * uz, s = vr < 0 ? -vr * .65 : 0, mi = 2 * DEF[j].masse / (DEF[i].masse + DEF[j].masse), mj = 2 - mi;
      if (ETAT[i] === 1) { P[a] -= ux * k; P[a + 2] -= uz * k; D[a] -= ux * s * mi; D[a + 2] -= uz * s * mi; } else if (s > .8) { ETAT[i] = 1; CALME[i] = 0; D[a] = -ux * s; D[a + 2] = -uz * s; }
      if (ETAT[j] === 1) { P[b] += ux * k; P[b + 2] += uz * k; D[b] += ux * s * mj; D[b + 2] += uz * s * mj; } else if (s > .8) { ETAT[j] = 1; CALME[j] = 0; D[b] = ux * s; D[b + 2] = uz * s; }
    }
  }

  /* ---------- une image ---------- */
  let horloge = 0;
  function pas(dt) {
    if (!T) return; if (!(dt > 0)) dt = 0; dt = Math.min(dt, .05); horloge += dt; const t0 = bilan.mesure ? performance.now() : 0; if (chauffe > 0) { chauffe--; sale = true; }
    let bouge = false; const cams = ctx.cameras();
    for (let n = 0; n < tas.length; n++) {
      const t = tas[n]; if (!t.etat) continue; t.age += dt;
      if (t.etat === 1) { if (t.age > 14) { let loin = true; for (let i = 0; i < cams.length; i++) { const x = cams[i].x - t.x, z = cams[i].z - t.z; if (x * x + z * z < 32400) loin = false; } if (loin) reformer(t.k); } }
      else { const u = Math.min(1, t.age / .5); t.taille = u >= 1 ? 1 : 1 - Math.pow(1 - u, 3) * (1 - u * 2.6); if (u >= 1) t.etat = 0; bouge = true; }
    }
    poserEntiers(bouge);
    if (dt) {
      const voit = ctx.voitures(); let present = false; for (let j = 0; j < MAXI && !present; j++) if (ETAT[j]) present = true;
      if (present) {
        sale = false; bousculer(voit, dt); ecarter(); const m = dt > .012 ? dt > .03 ? 4 : 2 : 1, h = dt / m, lim = T.hw + bord; vifs = 0; let endormis = 0;
        for (let j = 0; j < MAXI; j++) {
          if (!ETAT[j]) continue; A[j] += dt; if (COUP[j] > 0) COUP[j] -= dt;
          if (VIE[j] && A[j] > VIE[j]) { FOND[j] -= dt * 1.8; sale = true; if (FOND[j] <= 0) { ETAT[j] = 0; continue; } }
          if (ETAT[j] === 2) { endormis++; if (!VIE[j] && A[j] > 7 && Math.abs(LAT[j * 3 + 1]) < T.hw - .6) VIE[j] = A[j]; continue; } // la chaussée se dégage, le bas-côté garde ses débris
          vifs++; sale = true; sonder(j); const a = j * 3, d = DEF[j], e = LAT[a + 1], abs = Math.abs(e);
          if (abs < 90) { // glissière ou bordure : on rebondit dessus, sauf en passant par-dessus
            const s = e < 0 ? -1 : 1, bas = SOL[j * 4] * P[a] + SOL[j * 4 + 1] * P[a + 1] + SOL[j * 4 + 2] * P[a + 2] - SOL[j * 4 + 3], sort = (D[a] * LAT[a] + D[a + 2] * LAT[a + 2]) * s, trop = abs + Math.min(d.ray, .3) - lim;
            if (!DEHORS[j] && trop > 0) { if (bas > .95 || trop > 2) DEHORS[j] = 1; else { const p = Math.min(trop, .4) * s; P[a] -= LAT[a] * p; P[a + 2] -= LAT[a + 2] * p; if (sort > 0) { const q = sort * (1 + d.rebond * .8) * s; D[a] -= LAT[a] * q; D[a + 2] -= LAT[a + 2] * q; W[a + 1] += (j % 2 ? 1 : -1) * sort * .5; } } }
          }
          for (let i = 0; i < m; i++) avancer(j, h, horloge); if (P[a + 1] < hs - 3) { ETAT[j] = 0; continue; }
          const vv = D[a] * D[a] + D[a + 1] * D[a + 1] + D[a + 2] * D[a + 2], ww = W[a] * W[a] + W[a + 1] * W[a + 1] + W[a + 2] * W[a + 2]; if (vv < .05 && ww < .5 && (d.forme !== 2 || A[j] > 9 || Math.abs(O[j * 4 + 1] * O[j * 4 + 2] - O[j * 4] * O[j * 4 + 3]) > .36)) { CALME[j] += dt; if (CALME[j] > .3) { ETAT[j] = 2; D[a] = D[a + 1] = D[a + 2] = W[a] = W[a + 1] = W[a + 2] = 0; } } else CALME[j] = Math.max(0, CALME[j] - dt); if (A[j] > 12 && ETAT[j] === 1 && !VIE[j]) VIE[j] = A[j];
        }
        bilan.vifs = vifs; bilan.poses = endormis;
      }
    }
    if (sale) { dessiner(); if (!vifs) sale = false; } if (bilan.mesure) bilan.ms = performance.now() - t0;
  }

  /* ---------- dessin ---------- */
  function poserEntiers(force) { // seulement les tas entiers et assez proches ; rien n'est renvoyé si rien n'a changé
    const cams = ctx.cameras(), D2 = [240, 340, 480, 620][borne(ctx.level(), 0, 3)] ** 2;
    for (let n = 0; n < genres.length; n++) {
      const g = genres[n]; let neuf = force; for (let i = 0; i < g.tas.length; i++) { const t = g.tas[i]; let v = chauffe > 0; for (let q = 0; q < cams.length && !v; q++) { const x = cams[q].x - t.x, z = cams[q].z - t.z; v = x * x + z * z < D2 && ctx.vu(t.x, -t.z, 4); } if (v !== t.vu) { t.vu = v; neuf = true; } } if (!neuf) continue;
      let k = 0; for (let i = 0; i < g.tas.length; i++) { const t = g.tas[i]; if (!t.vu || t.taille <= 0) continue; const s = t.taille; g.m.setMatrixAt(k++, M.compose(V.set(t.x, t.y, t.z), Q.setFromAxisAngle(Y, t.h), S.set(t.kr * (.6 + .4 * s), t.kh * s, t.kr * (.6 + .4 * s)))); }
      g.m.count = k; g.m.visible = k > 0; g.m.instanceMatrix.needsUpdate = true;
    }
  }
  function dessiner() {
    for (let i = 0; i < geos.length; i++) geos[i].m.count = 0; const cams = ctx.cameras();
    for (let j = 0; j < MAXI; j++) {
      if (!ETAT[j]) continue; const d = DEF[j], g = geos[GEO[j]].m, n = g.count; if (n >= g.instanceMatrix.count) continue; const a = j * 3, o = j * 4; let s = d.s * FOND[j];
      for (let i = 0; i < cams.length; i++) { const x = cams[i].x - P[a], y = cams[i].y - P[a + 1], z = cams[i].z - P[a + 2], q = x * x + y * y + z * z; if (q < 9) s *= borne((Math.sqrt(q) - .9) / 2.1, 0, 1); } // rien ne bouche la vue
      if (s <= .001) continue; M.compose(V.set(P[a], P[a + 1], P[a + 2]), Q.set(O[o], O[o + 1], O[o + 2], O[o + 3]), S.set(s, s, s)).toArray(g.instanceMatrix.array, n * 16); const c = d.c, k = n * 3, t = g.instanceColor.array; t[k] = c ? c.r : 1; t[k + 1] = c ? c.g : 1; t[k + 2] = c ? c.b : 1; g.count = n + 1;
    }
    for (let i = 0; i < geos.length; i++) { const m = geos[i].m; if (chauffe > 0 && !m.count) { m.setMatrixAt(0, M.makeScale(0, 0, 0)); m.count = 1; } m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.updateRange.count = m.count * 16; m.instanceMatrix.needsUpdate = true; m.instanceColor.updateRange.count = m.count * 3; m.instanceColor.needsUpdate = true; }
  }
  // Pour les essais : par forme, vitesse, rotation et inclinaison moyennes des morceaux en mouvement
  function etats() { const R = {}; for (let j = 0; j < MAXI; j++) { if (!ETAT[j]) continue; const a = j * 3, o = j * 4, r = R[DEF[j].forme + (ETAT[j] === 2 ? ' posé' : ' vif')] ||= { n: 0, v: 0, w: 0, axeY: 0, y: 0, off: 0 }; r.n++; r.v += Math.hypot(D[a], D[a + 1], D[a + 2]); r.w += Math.hypot(W[a], W[a + 1], W[a + 2]); r.axeY += Math.abs(2 * (O[o + 1] * O[o + 2] - O[o] * O[o + 3])); r.y += P[a + 1]; r.off += Math.abs(LAT[a + 1]); } for (const k in R) for (const q of ['v', 'w', 'axeY', 'y', 'off']) R[k][q] = +(R[k][q] / R[k].n).toFixed(2); return JSON.stringify(R); }
  return { monter, demonter, etats, eclater, reformer, surveiller, temps, reset, pas, peau, bilan, get tas() { return tas; }, get actifs() { return bilan.vifs; }, get groupe() { return groupe; } };
})();
