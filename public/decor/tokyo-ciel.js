/* Au-dessus et au loin de Tokyo : métro aérien, monuments, autoroute suspendue, engins volants, nuages.
   Le morceau 'couloir' passe avant les immeubles : il choisit les emplacements et les réserve avec S.couloir(x, y). */
{
  const RAIL = 10.9, VOIE = 1.95, WAGON = 18.6, HAUT = 236, TAU = Math.PI * 2;
  const cache = {}; // textures et matières gardées d'un circuit à l'autre
  const garde = (nom, f) => cache[nom] || (cache[nom] = f());
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- choix des emplacements ---------- */
  // Arc de cercle très ouvert : u = mètres depuis le milieu, v = mètres à gauche
  function arc(ox, oy, a, k) {
    const cx = ox - Math.sin(a) / k, cy = oy + Math.cos(a) / k, R = 1 / k;
    return {
      P(u, v = 0) { const h = a + k * u; return { x: cx + Math.sin(h) * (R - v), y: cy - Math.cos(h) * (R - v), h }; },
      // inverse : [u, v] du point (x, y)
      uv(x, y) { const dx = (x - cx) * Math.sign(R), dy = (y - cy) * Math.sign(R), h = Math.atan2(dx, -dy); let d = h - a; d -= TAU * Math.round(d / TAU); return [d / k, R - Math.hypot(dx, dy) * Math.sign(R)]; },
    };
  }

  // Tracé du métro : deux croisements francs avec la piste, loin du départ, à la sortie d'une ligne droite
  function traceMetro(ctx) {
    const { T, HW, clear } = ctx, plan = Tokyo.plan(ctx), [x0, y0, x1, y1] = plan.boite, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, taille = Math.min(x1 - x0, y1 - y0);
    let mieux = null;
    for (let n = 0; n < 18; n++) for (let e = -5; e <= 5; e++) for (const k of [1 / 800, -1 / 800, 1 / 1900, -1 / 1900]) {
      const a = n / 18 * Math.PI, o = e * taille * .085, A = arc(mx - Math.sin(a) * o, my + Math.cos(a) * o, a, k), croix = [];
      let longe = 0, avant = null, note = 0;
      for (let i = 0; i <= T.N; i += 3) {
        const j = i % T.N, [u, v] = A.uv(T.X[j], T.Y[j]); if (Math.abs(v) < 17) longe++;
        if (avant !== null && avant * v < 0 && Math.abs(v) < 40) {
          const h = a + k * u, sin = Math.abs(T.TX[j] * Math.sin(h) - T.TY[j] * Math.cos(h)); let vue = 0;
          for (let q = 10; q < 130; q += 10) { if (Math.abs(T.K[(j - q + T.N) % T.N]) < .006) vue++; else break; }
          croix.push({ u, i: j }); note += sin * 5 + vue * .28 - (sin < .72 ? 9 : 0) - (Math.min(j, T.N - j) < 55 ? 14 : 0);
        }
        avant = v;
      }
      if (!croix.length || croix.some(c => !plan.ville(c.i))) continue; // le métro reste en ville
      note = note / croix.length - longe * .09 - Math.abs(croix.length - 2) * 5;
      if (!mieux || note > mieux.note) mieux = { note, A, croix };
    }
    const { A, croix } = mieux, L = 480;
    // Piliers : tous les 24 m, décalés quand la route est dessous
    const libre = u => { const p = A.P(u); return clear(p.x, p.y, HW + 4.6); }, piliers = [];
    for (let u = -L; u < L;) { if (!libre(u)) { u += 2; continue; } piliers.push(u); let pas = 24; while (pas > 12 && !libre(u + pas)) pas -= 2; if (!libre(u + pas)) { pas = 26; while (pas < 90 && !libre(u + pas)) pas += 2; } u += pas; }
    const travees = []; for (let i = 1; i < piliers.length; i++) if (croix.some(c => c.u > piliers[i - 1] && c.u < piliers[i])) travees.push([piliers[i - 1], piliers[i]]);
    // Station : 66 m de quai, au plus près d'un croisement sans surplomber la piste ; l'escalier s'éloigne de la route
    let gare = null, sens = 1;
    for (let u = -330; u <= 330; u += 3) for (const s of [1, -1]) {
      const d = Math.min(...croix.map(c => Math.abs(c.u - u))); if (gare !== null && d >= gare.d) continue; let ok = true;
      for (let q = -36; q <= 60 && ok; q += 8) { const p = A.P(u + q * s); ok = clear(p.x, p.y, HW + 13); }
      if (ok) { gare = { u, d }; sens = s; }
    }
    return { ...A, L, croix, piliers, travees, gare: gare && gare.u, sens };
  }

  function* sites(ctx) {
    const { T, HW, clear, S, occupy } = ctx, metro = traceMetro(ctx), plan = Tokyo.plan(ctx), [x0, y0, x1, y1] = plan.boite, vus = new Float32Array(Math.ceil(T.N / 10));
    // Combien de fois un point est-il droit devant le pilote ?
    const regard = (x, y, f) => { for (let i = 0, n = 0; i < T.N; i += 10, n++) { const dx = x - T.X[i], dy = y - T.Y[i], d = Math.hypot(dx, dy), c = (dx * T.TX[i] + dy * T.TY[i]) / d; if (c < .9 || d < 90 || d > 560) continue; f(n, Math.exp(-(1 - c) * 45) * (1 - Math.abs(d - 270) / 420), i); } };
    const choisir = function* (marge, loin) {
      let m = null;
      for (let x = x0 - loin; x <= x1 + loin; x += 18) { if (Decor.souffle()) yield; for (let y = y0 - loin; y <= y1 + loin; y += 18) {
        let n = 0; regard(x, y, (k, w) => { n += w * (1 - vus[k]); }); if (m && n <= m.n) continue;
        const [u, v] = metro.uv(x, y); if (Math.abs(v) < marge && Math.abs(u) < metro.L + 20) continue;
        if (!plan.batir(x, y, marge) || !clear(x, y, HW + marge) || pris.some(p => Math.hypot(p.x - x, p.y - y) < marge + 60)) continue; m = { x, y, n };
      } }
      m = m || { x: x1 + loin, y: y1 + loin }; pris.push(m); let sx = 0, sy = 0; regard(m.x, m.y, (k, w, i) => { vus[k] = Math.min(1, vus[k] + w * 1.2); sx += T.TX[i] * w; sy += T.TY[i] * w; }); m.h = Math.atan2(sy, sx); return m;
    }, pris = [];
    const tour = yield* choisir(42, 170), mat = yield* choisir(30, 200), pont = yield* choisir(48, 210), nuee = yield* choisir(20, 200);
    pont.A = arc(pont.x, pont.y, pont.h + Math.PI / 2, 1 / 420); pont.L = 270;
    for (const p of [[tour, 32], [mat, 17]]) occupy(p[0].x, p[0].y, p[1]);
    for (const u of metro.piliers) { const p = metro.P(u); occupy(p.x, p.y, 2.6); }
    if (metro.gare !== null) for (let q = -36; q < 60; q += 9) { const p = metro.P(metro.gare + q * metro.sens); occupy(p.x, p.y, 8); }
    return { metro, tour, mat, pont, nuee };
  }
  const placer = ctx => ctx.S.sites || (ctx.S.sites = Decor.fini(sites(ctx)));

  Decor.part('tokyo', 'couloir', -10, function* (ctx) {
    const { metro, tour, mat, pont } = ctx.S.sites ||= yield* sites(ctx);
    // Vrai si (x, y) doit rester sans immeuble : métro (12 m, plus large à la station), pieds des tours, autoroute
    if (Decor.souffle()) yield; ctx.S.couloir = (x, y) => {
      if (Math.hypot(x - tour.x, y - tour.y) < 33 || Math.hypot(x - mat.x, y - mat.y) < 17) return true;
      const [u, v] = metro.uv(x, y); if (Math.abs(u) < metro.L + 10) { if (Math.abs(v) < 6) return true; const q = (u - metro.gare) * metro.sens; if (metro.gare !== null && Math.abs(v) < 9.5 && q > -38 && q < 60) return true; }
      const [a, b] = pont.A.uv(x, y); return Math.abs(a) < pont.L && Math.abs(b) < 12 || Tokyo.plan(ctx).reserve(x, y);
    };
  });

  /* ---------- outils de forme ---------- */
  // tint() accepte ici des listes de pièces imbriquées
  const tint = L => Decor.tint(L.map(([g, c, o]) => [[g].flat(9), c, o]));
  // Profil [[z, y], ...] tiré sur une longueur l le long de x
  const profil = (pts, l, x = 0) => new THREE.ExtrudeGeometry(Cars.poly(pts.map(([z, y]) => [-z, y])), { depth: l, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - l / 2, 0, 0);
  const tube = (r0, r1, h, x, y, z, n = 12) => new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z);
  const deux = f => [f(1), f(-1)];
  // Barre à section carrée entre deux points
  const barre = (a, b, w) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.BoxGeometry(w, d.length(), w); return g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); };
  // Silhouette de voyageur ; assis = plus bas
  const voyageur = (x, y, z, t = 1) => [new THREE.CylinderGeometry(.13, .2, .72 * t, 7).translate(x, y + .95 * t, z), new THREE.SphereGeometry(.115, 7, 6).translate(x, y + 1.47 * t, z), Cars.box(.24, .62 * t, .2, x, y + .32 * t, z)];

  /* ---------- métro ---------- */
  function modeleVoie() {
    const { box } = Cars, tablier = [[-4.75, 10.5], [-4.75, 10.18], [-2.5, 9.9], [-1.7, 9.12], [1.7, 9.12], [2.5, 9.9], [4.75, 10.18], [4.75, 10.5]];
    const base = tint([
      [profil(tablier, 12.06), '#74727c', { rough: .85, crease: .8 }],
      [deux(s => profil([[s * 4.42, 10.5], [s * 4.75, 10.18], [s * 4.8, 11.55], [s * 4.5, 11.55]], 12.06)), '#83818b', { rough: .8, crease: .8 }],
      [deux(s => box(12.06, .1, .46, 0, 11.6, s * 4.66)), '#a5a3ad', { rough: .6 }],
      [deux(s => box(12.06, .3, 2.5, 0, 10.6, s * VOIE)), '#3c3a42', { rough: 1 }],
      [deux(s => deux(q => box(12.06, .16, .07, 0, RAIL - .08, s * VOIE + q * .535))), '#b9bdc6', { rough: .25, metal: 1 }],
      [deux(s => box(12.06, .07, .06, 0, 10.3, s * 4.83)), '#6fe6ff', { em: 1.7 }],
    ]);
    const traverses = [], nervures = [], attaches = [], gaines = [], lampes = [];
    for (let i = 0; i < 16; i++) for (const s of [1, -1]) { traverses.push(box(.24, .14, 2, -5.62 + i * .75, 10.79, s * VOIE)); for (const q of [1, -1]) attaches.push(box(.16, .05, .3, -5.62 + i * .75, 10.88, s * VOIE + q * .535)); }
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) { nervures.push(profil([[s * 1.75, 9.16], [s * 2.52, 9.93], [s * 4.6, 10.2], [s * 4.6, 10.1], [s * 2.62, 9.5], [s * 1.75, 9.02]], .22, -4.5 + i * 3), box(.14, 1.1, .1, -4.5 + i * 3, 11, s * 4.84)); }
    for (const s of [1, -1]) { gaines.push(box(12.06, .22, .36, 0, 10.66, s * 4.1), box(12.06, .12, .12, 0, 9.72, s * 2.55), box(12.06, .08, .08, 0, 9.9, s * 2.85)); lampes.push(box(1.5, .07, .22, 0, 9.07, s * .9)); }
    const fin = tint([[traverses, '#5d564f', { rough: .95 }], [attaches, '#2b2c31', { metal: .6, rough: .5 }], [nervures, '#696772', { rough: .85 }], [gaines, '#4b5560', { rough: .6, metal: .4 }], [lampes, '#ffe2b0', { em: 3.2 }], [box(12.02, .3, .2, 0, 10.62, 0), '#53515b', {}]]);
    return { base, fin };
  }
  function modelePilier() {
    const { box } = Cars, bandes = []; for (let k = 0; k < 4; k++) bandes.push(tube(1.025, 1.025, .16, 0, 1.05 + k * .34, 0, 24));
    const bagues = [2.7, 4.6, 6.4].map(y => tube(1.02, 1.02, .07, 0, y, 0, 24));
    return tint([
      [[tube(1, 1, 7.6, 0, 0, 0, 28), profil([[-1, 7.1], [1, 7.1], [4.3, 8.5], [4.3, 9.14], [-4.3, 9.14], [-4.3, 8.5]], 2)], '#7a7882', { rough: .85, crease: .7 }],
      [tube(1.45, 1.35, .75, 0, 0, 0, 8), '#605e68', { rough: .9 }], [bagues, '#5f5d67', { rough: .9 }], [bandes, '#e8b81c', { rough: .5, em: .12 }],
      [deux(s => deux(q => box(.55, .16, .55, q * .55, 9.16, s * 1.2))), '#22232a', { rough: .5 }],
      [[Cars.rod([.2, .3, 1.1], [.2, 7.3, 1.1], .075), Cars.rod([.2, 7.3, 1.1], [.2, 9.6, 2.6], .075), box(.5, .75, .2, 0, 3.4, 1.08), box(.7, .4, .05, 0, 2.4, -1.02)], '#4b5058', { metal: .5, rough: .5 }],
      [deux(s => box(.5, .12, .26, 0, 7.9, s * 2.7)), '#ffd9a0', { em: 4 }],
    ]);
  }
  // Portique de caténaire en treillis
  function modeleCatenaire() {
    const { box, rod } = Cars, acier = [], iso = [];
    for (const s of [1, -1]) {
      acier.push(box(.24, .3, .24, 0, 11.65, s * 4.62)); for (const q of [-.1, .1]) acier.push(box(.06, 6.1, .06, 0, 14.6, s * 4.62 + q));
      for (let k = 0; k < 10; k++) acier.push(barre([0, 11.7 + k * .58, s * 4.62 - .1 * (k % 2 ? 1 : -1)], [0, 12.28 + k * .58, s * 4.62 + .1 * (k % 2 ? 1 : -1)], .035));
      acier.push(rod([0, 16.3, s * 3.6], [0, 15.75, s * VOIE], .035), rod([0, 17.2, s * 3.4], [0, 16.5, s * VOIE], .035)); for (const [y, z] of [[16.3, 3.6], [17.2, 3.4]]) for (let k = 0; k < 3; k++) iso.push(tube(.1, .06, .09, 0, y - .05 + k * .1, s * z, 8));
    }
    for (const y of [17.15, 17.6]) acier.push(box(.07, .07, 9.4, 0, y, 0));
    for (let k = 0; k < 16; k++) acier.push(barre([0, k % 2 ? 17.6 : 17.15, -4.6 + k * .575], [0, k % 2 ? 17.15 : 17.6, -4.6 + (k + 1) * .575], .035));
    return tint([[acier, '#8b93a3', { metal: .6, rough: .45 }], [iso, '#d9dde6', { rough: .3 }]]);
  }
  // Pont en arc au-dessus de la route, longueur l
  function modeleArc(l) {
    const { box } = Cars, H = 9.5, y0 = 10.2, f = t => y0 + H * (1 - t * t), n = 22, nerfs = [], leds = [], cables = [], haut = [], x = t => t * l / 2;
    for (const s of [1, -1]) {
      const z = s * 5.45;
      for (let k = 0; k < n; k++) { const a = -1 + k / n * 2, b = -1 + (k + 1) / n * 2, P = [x(a), f(a), z], Q = [x(b), f(b), z]; nerfs.push(barre(P, Q, .62)); leds.push(barre([P[0], P[1] + .02, z + s * .34], [Q[0], Q[1] + .02, z + s * .34], .09)); }
      for (let k = 1; k < 12; k++) { const a = -1 + k / 6; for (const d of [-.13, .13]) { const b = borne(a + d, -.97, .97); cables.push(Cars.rod([x(a), f(a) - .2, z], [x(b), 11.4, z], .045)); } }
      nerfs.push(box(l, 1.75, .22, 0, 10.35, z)); for (const y of [9.5, 11.2]) nerfs.push(box(l, .12, .62, 0, y, z)); for (let k = 0; k <= l / 2; k++) nerfs.push(box(.08, 1.7, .5, -l / 2 + k * 2, 10.35, z));
      leds.push(box(l, .06, .07, 0, 9.42, z + s * .1));
    }
    for (let k = -3; k <= 3; k++) { const a = k * .15; haut.push(box(.32, .4, 10.9, x(a), f(a), 0)); if (k < 3) { const b = (k + 1) * .15; haut.push(barre([x(a), f(a), -5.2], [x(b), f(b), 5.2], .16), barre([x(a), f(a), 5.2], [x(b), f(b), -5.2], .16)); } }
    for (let k = 0; k < l / 3; k++) haut.push(box(.25, .5, 10.8, -l / 2 + 1.5 + k * 3, 9.35, 0));
    return [[nerfs, '#1d7f8c', { rough: .4, metal: .3, em: .16 }], [haut, '#176874', { rough: .45, metal: .3, em: .1 }], [cables, '#dfeaf2', { em: .35, rough: .4 }], [leds, '#59f0ff', { em: 2.4 }]];
  }

  // Voiture de métro ; cabine = true ajoute un nez avec pare-brise et phares (la couleur d'instance teinte les phares)
  function modeleWagon(r, cabine) {
    const { box, round, cyl } = Cars, l = 18, m = l / 2, bas = [], vitre = [], portes = [], joints = [], gris = [], noir = [], gens = [[], [], []], sieges = [], barres = [], ciel = [], bande = [];
    const fin = cabine ? m - 2.6 : m, X0 = -m, corps = fin + m, cx = (fin - m) / 2;
    const px = [-6.6, -2.2, 2.2, 6.6].filter(x => x < fin - .8);
    for (const s of [1, -1]) {
      bas.push(profil([[s * 1.28, 1], [s * 1.4, 1.2], [s * 1.42, 1.98], [s * 1.35, 1.98], [s * 1.3, 1.2]], corps, cx), profil([[s * 1.41, 2.92], [s * 1.36, 3.24], [s * 1.28, 3.24], [s * 1.34, 2.92]], corps, cx));
      bande.push(box(corps, .13, .02, cx, 1.8, s * 1.43), box(corps, .06, .02, cx, 1.6, s * 1.43), box(corps, .1, .02, cx, 3.04, s * 1.412));
      // montants entre les fenêtres
      const bords = [X0, ...px.flatMap(x => [x - .72, x + .72]), fin];
      for (let k = 0; k < bords.length; k += 2) { const a = bords[k], b = bords[k + 1], n = Math.max(1, Math.round((b - a) / 1.5)); for (let q = 0; q <= n; q++) vitre.push(box(.13, .98, .08, a + (b - a) * q / n, 2.45, s * 1.375)); vitre.push(box(b - a, .05, .09, (a + b) / 2, 2.62, s * 1.37)); sieges.push(round(b - a - .3, .14, .5, (a + b) / 2, 1.58, s * 1.05, .04), round(b - a - .3, .5, .1, (a + b) / 2, 1.88, s * 1.28, .03)); }
      for (const x of px) { for (const q of [-1, 1]) { portes.push(box(.13, 1.94, .06, x + q * .64, 2.05, s * 1.4), box(.1, 1.94, .06, x + q * .07, 2.05, s * 1.4), box(.64, .78, .05, x + q * .35, 1.44, s * 1.4), box(.64, .26, .06, x + q * .35, 2.92, s * 1.4)); } joints.push(box(.025, 2, .07, x, 2.05, s * 1.402), box(1.5, .06, .1, x, 1.05, s * 1.42)); ciel.push(box(.5, .05, .03, x, 3.13, s * 1.38)); }
      barres.push(Cars.rod([X0 + .3, 2.82, s * .75], [fin - .3, 2.82, s * .75], .02));
    }
    for (const x of px) barres.push(Cars.rod([x, 1.2, 0], [x, 3.15, 0], .025));
    for (let x = X0 + .8; x < fin - .4; x += .52) { const q = r(); if (q < .3) continue; const s = r() < .5 ? 1 : -1; gens[Math.floor(r() * 3)].push(...(q < .72 ? voyageur(x, 1.18, s * 1.02, .78) : voyageur(x, 1.18, s * (.15 + r() * .5), .95 + r() * .12))); }
    // toit bombé, climatiseurs, dessous de caisse et bogies
    const toit = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI; toit.push([Math.cos(a) * 1.36, 3.22 + Math.sin(a) ** .8 * .34]); } bas.push(profil(toit, corps, cx));
    for (const x of cabine ? [-5, 1] : [-5, 5]) { gris.push(round(3.4, .32, 1.7, x, 3.68, 0, .06)); for (let k = 0; k < 5; k++) noir.push(box(.4, .03, 1.3, x - 1.2 + k * .6, 3.85, 0)); } gris.push(box(corps - .6, .06, .1, cx, 3.6, .8), box(corps - .6, .06, .1, cx, 3.6, -.8));
    noir.push(box(corps, .2, 2.5, cx, 1, 0)); for (const [x, w, z] of [[-2.3, 2, .7], [.2, 1.6, .75], [2.2, 1.4, .7], [-1.5, 1.8, -.72], [1.2, 2.4, -.72]]) gris.push(round(w, .5, .7, x, .7, z, .05));
    for (const x of [-6, 6]) { noir.push(...deux(s => round(3.1, .26, .16, x, .52, s * .86, .04)), box(.5, .3, 1.7, x, .6, 0)); for (const q of [-1, 1]) { for (const s of [1, -1]) gris.push(cyl(.42, .12, x + q * 1.05, .42, s * .53, 18), cyl(.12, .2, x + q * 1.05, .42, s * .9, 8), tube(.1, .1, .24, x + q * .5, .62, s * .86, 8)); gris.push(cyl(.07, 1.2, x + q * 1.05, .42, 0, 8)); } }
    noir.push(box(.35, 2, 1.3, X0 - .12, 2.1, 0)); for (const s of [1, -1]) bas.push(box(.08, 2.2, .7, X0 + .04, 2.15, s * 1)); bas.push(box(.08, .5, 2.6, X0 + .04, 3.1, 0));
    const L = [];
    if (cabine) {
      const nez = Cars.loft([[fin, 2.28, 0, 1.42, 1.3, 7], [fin + 1.2, 2.24, 0, 1.4, 1.25, 6], [fin + 2, 2.1, 0, 1.3, 1.1, 4.5], [fin + 2.45, 1.9, 0, 1.08, .86, 3.6], [fin + 2.62, 1.75, 0, .85, .62, 3]], 18, 32), pare = Cars.loft([[fin + 1.15, 2.62, 0, 1.24, .76, 5], [fin + 1.7, 2.55, 0, 1.23, .7, 4.5], [fin + 2.12, 2.36, 0, 1.1, .6, 4], [fin + 2.5, 2.12, 0, .8, .4, 3]], 14, 28);
      L.push([nez, '#d6dae2', { metal: .35, rough: .3 }], [pare.translate(.05, .05, 0), '#070a10', { rough: .06, metal: .5 }], [deux(s => Cars.ball(.1, .1, .22, fin + 2.42, 1.62, s * .86)), '#ffffff', { em: 9, tint: 1 }], [box(.05, .2, .95, fin + 1.98, 3.02, 0), '#ffab2e', { em: 3 }], [[box(.3, .16, 1.9, fin + 2.42, 1.2, 0), round(1.6, .5, 2.1, fin + 1.5, .8, 0, .1)], '#23252c', { rough: .6 }], [deux(s => box(1.2, .13, .02, fin + .6, 1.8, s * 1.425)), '#ff2d95', { em: .5 }]);
    } else { // pantographe
      const p = [[-7.6, 3.62], [-8.3, 4.15], [-7.5, 4.72]]; for (const s of [1, -1]) noir.push(Cars.rod([...p[0], s * .5], [...p[1], s * .4], .035), Cars.rod([...p[1], s * .4], [...p[2], s * .25], .03)); noir.push(box(.16, .05, 1.9, p[2][0], 4.76, 0), box(1.2, .1, 1.3, -7.7, 3.62, 0));
    }
    ciel.push(box(corps - .3, .05, .5, cx, 3.2, .5), box(corps - .3, .05, .5, cx, 3.2, -.5));
    return tint([...L, [bas, '#c3c8d2', { metal: .55, rough: .32, crease: .8 }], [bande, '#ff2d95', { em: .3 }], [[...vitre, ...portes], '#aeb4c0', { metal: .5, rough: .35 }], [joints, '#14161b', {}], [gris, '#7d828c', { metal: .4, rough: .5 }], [noir, '#1b1d23', { rough: .7 }],
      [box(corps - .1, .06, 2.6, cx, 1.14, 0), '#8f8a86', { em: .4 }], [box(corps - .1, .04, 2.6, cx, 3.23, 0), '#fff2dc', { em: .75 }], [ciel, '#fff6e4', { em: 2.6 }], [sieges, '#8c2f45', { em: .5 }], [barres, '#e8edf4', { em: .5 }],
      [gens[0], '#15131c', { em: .3 }], [gens[1], '#3a2433', { em: .35 }], [gens[2], '#20304a', { em: .35 }], [box(.05, 2, 2.5, fin - .05, 2.15, 0), '#d9cdb8', { em: .5 }]]);
  }

  // Travée de station (6 m) : quais, auvents, garde-corps vitrés, éclairage
  function modeleGare() {
    const { box, round, rod } = Cars, beton = [], acier = [], toit = [], lum = [], jaune = [], bancs = [], carreaux = [], verre = [], joints = [];
    for (const s of [1, -1]) {
      const z = v => s * v;
      beton.push(box(6.02, .4, 4.5, 0, 11.73, z(5.75))); carreaux.push(box(6.02, .03, 4.3, 0, 11.945, z(5.8))); for (let k = 0; k < 10; k++) joints.push(box(.025, .01, 4.3, -3 + k * .6, 11.963, z(5.8))); for (let k = 0; k < 6; k++) joints.push(box(6.02, .01, .025, 0, 11.963, z(4.9 + k * .6))); jaune.push(box(6.02, .025, .34, 0, 11.97, z(4.3))); lum.push(box(6.02, .06, .05, 0, 11.8, z(3.49)), box(6.02, .06, .06, 0, 11.62, z(8.02)));
      for (const x of [-1.5, 1.5]) acier.push(barre([x, 11.5, z(7.7)], [x, 10, z(4.4)], .2), box(.16, .26, 3.9, x, 11.45, z(5.8)));
      // auvent en aile, porté par des consoles
      acier.push(box(.22, 4.1, .26, 0, 14, z(7.2)), barre([0, 14.4, z(7.2)], [0, 15.6, z(4)], .16), barre([0, 14.9, z(7.2)], [0, 15.75, z(8.4)], .14));
      toit.push(profil([[z(2.95), 16], [z(2.95), 16.12], [z(7), 15.95], [z(8.7), 16.35], [z(8.7), 16.22], [z(7), 15.78]], 6.04)); for (const x of [-2, 0, 2]) acier.push(barre([x, 15.92, z(3)], [x, 15.74, z(7)], .12), barre([x, 15.74, z(7)], [x, 16.18, z(8.6)], .12)); acier.push(rod([-3, 15.68, z(7)], [3, 15.68, z(7)], .1));
      for (const q of [4.1, 6]) lum.push(box(4.6, .07, .16, 0, 15.62 + (6 - q) * .05, z(q))); for (const q of [4.1, 6]) acier.push(box(4.8, .06, .3, 0, 15.68 + (6 - q) * .05, z(q)));
      // garde-corps vitré
      acier.push(box(6.02, .5, .1, 0, 12.2, z(7.95)), box(6.02, .07, .12, 0, 14.1, z(7.95)), ...[-3, -1.5, 0, 1.5].map(x => box(.07, 2, .1, x, 13.05, z(7.95)))); verre.push(box(6, 1.5, .03, 0, 13.25, z(7.95)));
      bancs.push(round(2.2, .08, .5, 1.8, 12.42, z(7), .03), round(2.2, .5, .07, 1.8, 12.75, z(7.25), .03), ...[.9, 2.7].map(x => box(.08, .45, .4, x, 12.18, z(7))));
    }
    return tint([[beton, '#7f7d88', { rough: .85 }], [carreaux, '#6f6b74', { rough: .35, em: .06 }], [joints, '#3d3a44', {}], [jaune, '#ffc61a', { em: .45 }], [acier, '#5b6b7c', { metal: .5, rough: .4, em: .06 }], [toit, '#c9ced8', { rough: .5, em: .1 }], [lum, '#fff1d6', { em: 2.8 }], [bancs, '#e2574c', { em: .15, rough: .5 }], [verre, '#1b3a4a', { em: .25, rough: .08, metal: .7 }]]);
  }
  // Pièces uniques : piles, escaliers, distributeurs, quai fermé aux bouts. s = côté des escaliers le long de x
  function modeleGareUnique(s) {
    const { box, round } = Cars, beton = [], marches = [], rampe = [], rouge = [], bleu = [], lum = [], blanc = [];
    for (const x of [-27, -9, 9, 27]) { for (const q of [1, -1]) beton.push(tube(.62, .62, 10.4, x, 0, q * 6.1, 18), tube(.95, .85, .5, x, 0, q * 6.1, 8), box(1.5, .7, 1.7, x, 10.55, q * 6.1)); beton.push(box(1.1, .9, 14.4, x, 11 - .02, 0)); lum.push(...deux(q => tube(.66, .66, .08, x, 3.2, q * 6.1, 18))); }
    for (const q of [1, -1]) {
      const n = 60, long = 20, x0 = 33, z = q * 6.4; // escalier droit de 12 m de haut avec un palier
      for (let k = 0; k < n; k++) { const t = k / n, x = x0 + t * long; marches.push(box(long / n + .02, .1, 2.2, s * x, 11.9 - t * 11.9, z)); }
      for (const w of [1.18, -1.18]) { rampe.push(barre([s * x0, 11.6, z + w], [s * (x0 + long), -.2, z + w], .34), barre([s * x0, 13, z + w], [s * (x0 + long), 1.1, z + w], .08), barre([s * x0, 12.5, z + w], [s * (x0 + long), .6, z + w], .05)); for (let k = 0; k <= 12; k++) { const y = 11.9 - k / 12 * 11.9; rampe.push(box(.06, 1.2, .06, s * (x0 + k / 12 * long), y + .5, z + w)); } lum.push(barre([s * x0, 12.9, z + w * .95], [s * (x0 + long), 1, z + w * .95], .05)); }
      for (const k of [.33, .7]) beton.push(tube(.3, .3, 11.4 * (1 - k), s * (x0 + k * long), 0, z, 12));
      // toit de l'escalier et totem d'entrée
      for (const k of [0, .5, 1]) for (const w of [1.25, -1.25]) rampe.push(box(.09, 3, .09, s * (x0 + k * long), 11.9 * (1 - k) + 1.5, z + w)); blanc.push(barre([s * (x0 - .5), 15.05, z], [s * (x0 + long + .6), 2.9, z], .1).scale(1, 1, 1)); for (const w of [-1.2, -.6, .6, 1.2]) blanc.push(barre([s * (x0 - .5), 15.02, z + w], [s * (x0 + long + .6), 2.87, z + w], .07));
      rouge.push(round(.9, 1.9, .75, -s * 12, 12.9, q * 7.3, .05)); bleu.push(round(.9, 1.9, .75, -s * 10.9, 12.9, q * 7.3, .05)); lum.push(box(.7, .8, .03, -s * 12, 13.3, q * 6.91), box(.7, .8, .03, -s * 10.9, 13.3, q * 6.91));
      blanc.push(round(3.2, 2.5, 1.5, -s * 20, 13.2, q * 7, .08)); lum.push(box(2.4, .9, .04, -s * 20, 13.4, q * 6.23)); // kiosque
      blanc.push(box(.12, 2.2, 4.3, -s * 33, 13, q * 5.75));
    }
    return tint([[beton, '#7b7984', { rough: .85, crease: .7 }], [marches, '#8d8a92', { rough: .7, em: .12 }], [rampe, '#5b6b7c', { metal: .5, rough: .4, em: .08 }], [rouge, '#d3202e', { em: .3, rough: .4 }], [bleu, '#1d5fd6', { em: .3, rough: .4 }], [blanc, '#c9ced8', { rough: .5, em: .08 }], [lum, '#fff1d6', { em: 2.6 }]]);
  }

  /* ---------- images : panneaux et publicités (marques inventées) ---------- */
  const PUBS = [['ヨルコーラ', '#d90f3c', '#fff', 'O'], ['雷タイヤ', '#10131c', '#ffe14a', 'O'], ['猫ラーメン', '#ff8a1c', '#3a0d05', 'U'], ['月兎カフェ', '#2a1a5e', '#ffe9b0', 'C'], ['夢見ホテル', '#ff2d95', '#fff', '★'], ['幽線 TURBO', '#06232e', '#38f3ff', '▶'], ['夜光ソーダ', '#0fae8b', '#f7ffcf', '◆'], ['DRIFT NIGHT', '#ffffff', '#e01565', '◢']];
  function images(ctx) {
    const { tex, JP } = ctx, txt = (g, t, x, y, s, c, max) => { g.font = `${s}px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y, max); };
    const pub = garde('pub', () => tex(1024, 1024, g => PUBS.forEach(([t, fond, encre, signe], i) => {
      const x = i % 2 * 512, y = Math.floor(i / 2) * 256, d = g.createLinearGradient(x, y, x + 512, y + 256); d.addColorStop(0, fond); d.addColorStop(1, '#0a0614'); g.fillStyle = d; g.fillRect(x, y, 512, 256); g.fillStyle = fond; g.fillRect(x, y, 512, 176);
      g.globalAlpha = .16; txt(g, signe, x + 420, y + 110, 260, encre); g.globalAlpha = 1; txt(g, t, x + 256, y + 100, 92, encre, 470); g.fillStyle = encre; g.fillRect(x + 40, y + 176, 432, 6); txt(g, '今夜だけ  ・  24H', x + 256, y + 216, 36, '#fff', 430); g.strokeStyle = encre; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, 496, 240);
    })));
    const bande = garde('bande', () => tex(2048, 128, (g, w, h) => { g.fillStyle = '#05030c'; g.fillRect(0, 0, w, h); [['GHOSTLINE', '#ff2d95', 330], ['今夜のレース', '#38f3ff', 900], ['★ 最速 ★', '#ffe14a', 1370], ['DRIFT NIGHT', '#ffffff', 1800]].forEach(([t, c, x]) => txt(g, t, x, 68, 86, c, 480)); }, true));
    const gare = garde('gare', () => tex(1024, 256, (g, w, h) => { g.fillStyle = '#f6f8fb'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff2d95'; g.fillRect(0, 176, w, 34); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(530, 180); g.lineTo(556, 193); g.lineTo(530, 206); g.fill(); txt(g, '幽線町', 440, 72, 104, '#14161d'); txt(g, 'Yūsen-chō', 440, 146, 40, '#14161d'); g.fillStyle = '#ff2d95'; g.beginPath(); g.arc(120, 88, 60, 0, 7); g.fill(); txt(g, 'G7', 120, 92, 58, '#fff'); txt(g, '→ 月見坂', 840, 232, 32, '#14161d'); txt(g, '← 霧橋', 170, 232, 32, '#14161d'); txt(g, '1', 900, 92, 110, '#14161d'); }));
    if (document.fonts) document.fonts.load('60px "Dela Gothic One"', PUBS.map(p => p[0]).join('') + '今夜だけ幽線町月見坂霧橋最速のレース').then(() => { pub.redraw(); bande.redraw(); gare.redraw(); }).catch(() => {});
    return { pub, bande, gare };
  }

  // Sphère autour de toutes les instances d'un lot immobile : hors du champ, il n'est pas dessiné
  function cerner(q) { const g = q.geometry, B = new THREE.Box3(), V = new THREE.Vector3(), M = new THREE.Matrix4(); if (!g.boundingSphere) g.computeBoundingSphere(); const { center: c, radius: R } = g.boundingSphere; if (q.count > 11 && !q.castShadow) return q; for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, M); V.copy(c).applyMatrix4(M); B.expandByPoint(V.clone().addScalar(R)); B.expandByPoint(V.addScalar(-R)); } g.boundingSphere = B.getBoundingSphere(new THREE.Sphere()); q.frustumCulled = true; return q; }
  function metro(ctx, img) {
    const { S, r, grp, detail, quads, add, glow, tick, clear, HW, pools } = ctx, { matter } = Decor, m = placer(ctx).metro, P = m.P, mat = matter(), many = (...a) => cerner(ctx.many(...a));
    const dGare = u => m.gare === null ? 1e9 : (u - m.gare) * m.sens, dessus = (u, v, z) => ({ ...P(u, v), z });
    const voie = modeleVoie(), dalles = [], pres = [];
    for (let u = -m.L; u <= m.L; u += 12) { const p = dessus(u, 0, 0); dalles.push(p); p.d = Math.min(...m.croix.map(c => Math.abs(c.u - u))); if (!clear(p.x, p.y, 95)) pres.push(p); }
    many(voie.base, mat, dalles, { recv: true, cast: true }); detail(many(voie.fin, mat, pres.sort((a, b) => a.d - b.d), {}));
    const auGare = u => dGare(u) > -34 && dGare(u) < 34;
    many(modelePilier(), mat, m.piliers.filter(u => !auGare(u)).map(u => dessus(u, 0, 0)), { cast: true, recv: true });
    const poteaux = []; for (let u = -m.L; u <= m.L; u += 24) if (!auGare(u)) poteaux.push(dessus(u, 0, 0)); many(modeleCatenaire(), mat, poteaux);
    // caténaires : fil de contact droit, câble porteur en courbe, pendules
    const fil = [], pt = (u, v, z) => { const p = P(u, v); fil.push(p.x, z, -p.y); }, creux = f => 16.75 - 1.6 * f * (1 - f);
    for (let u = -m.L; u < m.L; u += 6) for (const s of [1, -1]) { const f = ((u + m.L) % 24) / 24, g = f + .25; pt(u, s * VOIE, 15.72); pt(u + 6, s * VOIE, 15.72); pt(u, s * VOIE, creux(f)); pt(u + 6, s * VOIE, creux(g)); pt(u + 3, s * VOIE, 15.72); pt(u + 3, s * VOIE, (creux(f) + creux(g)) / 2); pt(u, s * 4.62, 17.9 - .8 * f * (1 - f)); pt(u + 6, s * 4.62, 17.9 - .8 * g * (1 - g)); }
    const gf = new THREE.BufferGeometry(); gf.setAttribute('position', new THREE.Float32BufferAttribute(fil, 3)); grp.add(new THREE.LineSegments(gf, garde('fil', () => new THREE.LineBasicMaterial({ color: 0x2a2838 }))));
    // ponts en arc
    const pieces = []; for (const [a, b] of m.travees) { const p = P((a + b) / 2), R = new THREE.Matrix4().makeRotationY(p.h).setPosition(p.x, 0, -p.y); for (const [g, c, o] of modeleArc(b - a)) pieces.push([(Array.isArray(g) ? g : [g]).map(q => q.applyMatrix4(R)), c, o]); }
    if (pieces.length) add(tint(pieces), mat, { cast: true });
    pools(m.piliers.filter(u => !auGare(u) && m.croix.some(c => Math.abs(c.u - u) < 60)).map(u => P(u)), 17, '#ffc890', .5);
    // station
    if (m.gare !== null) {
      const baies = []; for (let k = -5; k <= 5; k++) baies.push(dessus(m.gare + k * 6, 0, 0)); many(modeleGare(), mat, baies, { recv: true });
      const g = P(m.gare), u = add(modeleGareUnique(m.sens), mat, { cast: true }); u.position.set(g.x, 0, -g.y); u.rotation.y = g.h;
      const Q = []; const pan = (u, v, z, w, h, long) => { const p = P(u, v), c = Math.cos(p.h), s = Math.sin(p.h), e = Math.sign(v) || 1; for (const f of long ? [e, -e] : [1, -1]) Q.push([[p.x - s * f * .05 * long + c * f * .05 * !long, z, -(p.y + c * f * .05 * long + s * f * .05 * !long)], long ? [-c * f * w, 0, s * f * w] : [-s * f * w, 0, -c * f * w], [0, h, 0], 0, 0, 1, 1]); };
      for (const s of [1, -1]) { for (const q of [-24, -3, 21]) pan(m.gare + q, s * 8.1, 13.35, 2.7, .68, 1); for (const q of [-15, 12]) pan(m.gare + q, s * 5.4, 14.9, 1.7, .42, 0); pan(m.gare + 20, s * 8.8, 17.1, 4.6, 1.1, 1); }
      quads(Q, garde('mGare', () => new THREE.MeshBasicMaterial({ map: img.gare, side: THREE.DoubleSide, color: new THREE.Color(.95, .95, .95) })), { noRecv: 1 });
      for (let k = 0; k < 20; k++) { const s = k % 2 ? 1 : -1, p = P(m.gare - 29 + r() * 58, s * (4.9 + r() * 1.6)); S.people.push({ x: p.x, y: p.y, z: 11.96, h: p.h + (r() < .6 ? -s * Math.PI / 2 : r() * TAU), kind: r() < .7 ? 'debout' : 'passant' }); }
    }
    // deux rames, une par voie : la première s'arrête à la station
    const inst = (g, n) => { const q = new THREE.InstancedMesh(g, mat, n), blanc = new THREE.Color(1, 1, 1); for (let i = 0; i < n; i++) q.setColorAt(i, blanc); q.frustumCulled = false; grp.add(q); return q; };
    const NV = 6, milieux = inst(modeleWagon(r, false), (NV - 2) * 2), bouts = inst(modeleWagon(r, true), 4), A = new THREE.Matrix4(), rouge = new THREE.Color(1, .03, .02), phare = new THREE.Color(1, .95, .8);
    for (let q = 0; q < 2; q++) { bouts.setColorAt(q * 2, phare); bouts.setColorAt(q * 2 + 1, rouge); }
    const pose = (mesh, i, u, v, d) => { const p = P(u, v); mesh.setMatrixAt(i, A.makeRotationY(p.h + (d < 0 ? Math.PI : 0)).setPosition(p.x, RAIL, -p.y)); };
    const course = m.L * 2 + 140, V = 25, freine = 90, arret = 7, tFrein = freine * 2 / V; // la rame ralentit sur 90 m, attend 7 s, repart
    const avance = (t, halte) => { const a = halte - freine; if (t * V < a) return t * V; t -= a / V; if (t < tFrein) return a + V * t - V * t * t / (2 * tFrein); t -= tFrein; if (t < arret) return halte; t -= arret; if (t < tFrein) return halte + V * t * t / (2 * tFrein); return halte + freine + (t - tFrein) * V; };
    const cycle = (course + freine * 2) / V + arret + 1.5, depart = m.croix[0].u;
    tick(t => {
      for (let q = 0; q < 2; q++) {
        const d = q ? -1 : 1, halte = (m.gare === null ? 0 : m.gare) * d + course / 2 + (NV * WAGON) / 2, tt = ((t + (q ? cycle * .55 : (course / 2 + depart) / V)) % cycle + cycle) % cycle, tete = -course / 2 + avance(tt, halte);
        for (let k = 0; k < NV; k++) { const u = (tete - WAGON * (k + .5)) * d, v = -d * VOIE; if (k === 0) pose(bouts, q * 2, u, v, d); else if (k === NV - 1) pose(bouts, q * 2 + 1, u, v, -d); else pose(milieux, q * (NV - 2) + k - 1, u, v, d); }
      }
      milieux.instanceMatrix.needsUpdate = bouts.instanceMatrix.needsUpdate = true;
    });
  }

  /* ---------- monuments et autoroute : toutes les barres dans un seul maillage instancié ---------- */
  const lineaire = (hex, k = 1) => { const c = new THREE.Color(hex).convertSRGBToLinear(); return [c.r * k, c.g * k, c.b * k]; };
  function barres() {
    const L = [];
    const pousse = (a, b, w, c) => L.push([a, b, w, c]);
    const mesh = mat => {
      const g = tint([[new THREE.BoxGeometry(1, 1, 1), '#ffffff', { em: 1, tint: 1, rough: .6 }]]), q = new THREE.InstancedMesh(g, mat, L.length), m = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), c = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
      L.forEach(([a, b, w, k], i) => { d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = d.length(); q.setMatrixAt(i, m.compose(c.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), Q.setFromUnitVectors(Y, d.divideScalar(l)), s.set(w, l, w))); q.setColorAt(i, col.setRGB(...k)); }); q.frustumCulled = false; return q;
    };
    return { pousse, mesh };
  }

  // Grande tour : quatre jambes en treillis, arches au pied, deux plateformes vitrées, escalier en hélice, double antenne
  function tour({ x, y, h: cap }, B, pieces, halos, cones) {
    const large = h => 24 * (1 - Math.min(h, 205) / 232) ** 2.15 + 1.5, X = x, Z = -y, c = Math.cos(cap + .5), s = Math.sin(cap + .5), W = (a, h, b) => [X + a * c - b * s, h, Z + a * s + b * c];
    const rouge = lineaire('#ff3a14'), blanc = lineaire('#ffe2bd'), eclat = h => .34 + .5 * Math.exp(-((h % 104) / 34)) + (h > 88 && h < 104 ? .3 : 0) + (h > 180 ? .2 : 0);
    const teinte = (h, k = 1) => (Math.floor(h / 23) % 2 ? blanc : rouge).map(v => v * eclat(h) * k), P = (a, b, w, k) => B.pousse(W(...a), W(...b), w, teinte((a[1] + b[1]) / 2, k));
    const coins = [[1, 1], [-1, 1], [-1, -1], [1, -1]], niveaux = [0]; while (niveaux[niveaux.length - 1] < 196) { const h = niveaux[niveaux.length - 1]; niveaux.push(h + Math.max(4.2, 8.6 - h * .027)); }
    for (let n = 1; n < niveaux.length; n++) {
      const h0 = niveaux[n - 1], h1 = niveaux[n], a = large(h0), b = large(h1), ja = Math.min(a * .8, a * .13 + 2.1), jb = Math.min(b * .8, b * .13 + 2.1), simple = a < 5.4;
      coins.forEach(([p, q], i) => {
        const [p2, q2] = coins[(i + 1) % 4], ext = simple ? [[0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]], bas = ext.map(([e, f]) => [p * (a - e * ja), h0, q * (a - f * ja)]), haut = ext.map(([e, f]) => [p * (b - e * jb), h1, q * (b - f * jb)]);
        bas.forEach((v, k) => P(v, haut[k], simple ? .5 : k ? .42 : .72));
        if (!simple) for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; P(bas[k], haut[j], .2, .8); P(bas[j], haut[k], .2, .8); P(haut[k], haut[j], .26, .9); }
        // entretoises entre deux jambes, au-dessus des arches
        if (h0 > 33) { const A = [p * a, h0, q * a], D = [p2 * a, h0, q2 * a], E = [p * b, h1, q * b], F = [p2 * b, h1, q2 * b], M = [(E[0] + F[0]) / 2, h1, (E[2] + F[2]) / 2], N = [(A[0] + D[0]) / 2, h0, (A[2] + D[2]) / 2]; P(E, F, .34); P(A, M, .24, .85); P(D, M, .24, .85); if (!simple) { P(E, N, .16, .7); P(F, N, .16, .7); const v = k => [k[0], k[1] - 1.1, k[2]]; P(v(E), v(F), .2, .8); for (let k = 0; k < 6; k++) { const t = k / 6, u = (k + 1) / 6, m = (t, d) => [E[0] + (F[0] - E[0]) * t, h1 - d, E[2] + (F[2] - E[2]) * t]; P(m(t, k % 2 ? 0 : 1.1), m(u, k % 2 ? 1.1 : 0), .12, .7); } } }
      });
      // cage d'ascenseur et escalier en hélice
      if (h0 < 165) for (let k = 0; k < 4; k++) { const [p, q] = coins[k], [e, f] = coins[(k + 1) % 4], w = 1.7; B.pousse(W(p * w, h0, q * w), W(p * w, h1, q * w), .3, lineaire('#ffd9a0', .5)); B.pousse(W(p * w, h0, q * w), W(e * w, h1, f * w), .12, lineaire('#ffd9a0', .35)); }
    }
    for (let k = 0; k < 150; k++) { const f = i => { const a = i * .3, h = 8 + i * .62; return [Math.cos(a) * 3.1, h, Math.sin(a) * 3.1]; }; B.pousse(W(...f(k)), W(...f(k + 1)), .22, lineaire('#8fefff', .8)); }
    // arches du pied : double nervure et montants
    for (let i = 0; i < 4; i++) {
      const [p, q] = coins[i], [p2, q2] = coins[(i + 1) % 4], n = 20, pt = (k, d) => { const t = -1 + k / n * 2, h = 3 + d + 27 * Math.sqrt(1 - Math.min(1, t * t) * .985), w = large(h), e = t * (large(3) - 5.2) / large(3) * (1 + .1 * (1 - Math.abs(t))); return [(p + p2) / 2 * w + (p2 - p) / 2 * large(3) * e, h, (q + q2) / 2 * w + (q2 - q) / 2 * large(3) * e]; };
      for (let k = 0; k < n; k++) { P(pt(k, 0), pt(k + 1, 0), .55, 1.25); P(pt(k, 3.2), pt(k + 1, 3.2), .4); P(pt(k, 0), pt(k + 1, 3.2), .18, .8); P(pt(k, 3.2), pt(k + 1, 0), .18, .8); P(pt(k, 0), pt(k, 3.2), .22); }
    }
    // plateformes, socles et antenne
    const R = new THREE.Matrix4().makeRotationY(-(cap + .5)).setPosition(X, 0, Z), O = (g, col, o) => pieces.push([(Array.isArray(g) ? g : [g]).map(q => q.applyMatrix4(R)), col, o]), octo = (r0, r1, h, y, n = 8) => tube(r0, r1, h, 0, y, 0, n).rotateY(Math.PI / n);
    const etage = (y, r0, hh, n) => {
      O([octo(r0 * .72, r0, 1.8, y - 1.8), octo(r0 * 1.04, r0 * 1.04, .5, y), octo(r0 * 1.06, r0 * 1.02, .6, y + hh), octo(r0 * .9, r0 * .6, 1.2, y + hh + .6)], '#c9c2c4', { em: .3, rough: .5, crease: .8 }); O(octo(r0 * .955, r0, hh - .5, y + .5), '#ffc67a', { em: 1.05, rough: .1, crease: .8 });
      const mont = [], gens = [], garde = [], ap = Math.cos(Math.PI / 8), cote = 2 * Math.sin(Math.PI / 8);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 , g = (o, w, h, d, yy) => new THREE.BoxGeometry(d, h, w).translate(r0 * ap * 1.0 + .06, yy, o).rotateY(a); for (let k = -n; k <= n; k++) { mont.push(g(k / n * r0 * cote / 2, .16, hh, .34, y + hh / 2 + .25)); if (k < n) gens.push(g((k + .3 + .4 * ((i * 7 + k * 3) % 5) / 5) / n * r0 * cote / 2, .5, 1.5, .1, y + 1.3)); } mont.push(g(0, r0 * cote, .14, .4, y + hh * .55)); garde.push(g(0, r0 * cote * 1.05, .08, .1, y + hh + 2.2)); }
      O(mont, '#5a1c12', { em: .25 }); O(gens, '#1a0f14', { em: .1 }); O(garde, '#ff5a2a', { em: .6 }); O([octo(r0 * 1.07, r0 * 1.07, .22, y - .1)], '#38f3ff', { em: 2 }); O([octo(r0 * .74, r0 * .74, .25, y - 1.95)], '#ff2d95', { em: 1.8 });
    };
    etage(100, 14.5, 4.2, 5); etage(106.6, 12, 3.4, 4); etage(166, 6.4, 3.4, 3);
    O(coins.flatMap(([p, q]) => [new THREE.BoxGeometry(8.5, 2.6, 8.5).translate(p * 22, 1.3, q * 22), new THREE.BoxGeometry(6.6, 1.4, 6.6).translate(p * 22, 3.2, q * 22)]), '#6d6a74', { em: .06 });
    O([new THREE.BoxGeometry(20, 5, 20).translate(0, 2.5, 0), new THREE.BoxGeometry(22, .5, 22).translate(0, 5.2, 0)], '#4d4a58', { em: .08 }); O([new THREE.BoxGeometry(20.2, 2.6, 17).translate(0, 2.2, 0), new THREE.BoxGeometry(17, 2.6, 20.2).translate(0, 2.2, 0)], '#ffd9a0', { em: .8 }); O([-9, -6, -3, 0, 3, 6, 9].flatMap(k => deux(q => [new THREE.BoxGeometry(.4, 3, .3).translate(k, 2.2, q * 10.15), new THREE.BoxGeometry(.3, 3, .4).translate(q * 10.15, 2.2, k)])).flat(), '#35323f', { em: .05 });
    O([tube(1.5, 1.2, 12, 0, 196, 0, 12), tube(.8, .6, 14, 0, 208, 0, 10), ...deux(q => tube(.2, .1, 15, q * .9, 221, 0, 8)), tube(1.5, 1.5, .5, 0, 208, 0, 12), tube(1.1, 1.1, .4, 0, 221.5, 0, 12)], '#ffe9d6', { em: .5 }); const dip = []; for (let k = 0; k < 9; k++) for (let i = 0; i < 4; i++) dip.push(new THREE.BoxGeometry(.9, .5, .14).translate(1.5, 199 + k * 2.1, 0).rotateY(i * Math.PI / 2)); O(dip, '#ff4a1c', { em: .7 });
    halos.push([W(.9, HAUT, 0), 5, '#ff2a1a', 1], [W(-.9, HAUT, 0), 5, '#ff2a1a', 1]); for (const [p, q] of coins) { halos.push([W(p * 6.2, 169, q * 6.2), 2.4, '#ff2a1a', 2], [W(p * 25, 4.5, q * 25), 6, '#ffb060', 0], [W(p * 9.4, 111.5, q * 9.4), 2.5, '#ffb060', 0]); cones.push({ p: W(p * 26, 3, q * 26), d: [(-p * 14 * c + q * 14 * s), 90, (-p * 14 * s - q * 14 * c)], l: 105, r: 11, c: lineaire('#ff9a4a', .1) }); }
  }

  // Mât de communication élancé : fût, exosquelette en losanges et couronnes lumineuses
  function mat({ x, y }, B, pieces, halos) {
    const X = x, Z = -y, ray = h => 2.6 + 8.5 * Math.max(0, 1 - h / 175) ** 2.3, H = 212, n = 10, col = h => { const t = h / H; return lineaire('#5a2bff', .5 * (1 - t)).map((v, i) => v + lineaire('#23d9ff', .75 * t)[i]); }, W = (a, h, k = 1) => [X + Math.cos(a) * ray(h) * k, h, Z + Math.sin(a) * ray(h) * k];
    for (let k = 0; k < 34; k++) { const h0 = k * H / 34, h1 = (k + 1) * H / 34; for (let i = 0; i < n; i++) { const a = (i + k / 2) / n * TAU, d = Math.PI / n; B.pousse(W(a, h0), W(a + d, h1), .42, col(h0)); B.pousse(W(a, h0), W(a - d, h1), .42, col(h0)); B.pousse(W(a, h0), W(a + 2 * d, h0), .2, col(h0).map(v => v * .7)); } }
    const O = (g, c, o) => pieces.push([(Array.isArray(g) ? g : [g]).map(q => q.translate(X, 0, Z)), c, o]), tours = f => new THREE.LatheGeometry(f.map(q => new THREE.Vector2(...q)), 28);
    O(tours([[7, 0], [4.4, 40], [2.4, 90], [1.7, 150], [1.5, 214]]), '#54506e', { em: .16, rough: .7 });
    for (const [h, R, k] of [[128, 9.5, 1], [141, 7.4, .8], [186, 6, .7]]) { O(tours([[2, h - 3.4 * k], [R * .7, h - 1.7 * k], [R, h], [R, h + .5]]), '#8f8ba8', { em: .22, rough: .4, metal: .3 }); O(tours([[R * .97, h + .5], [R * .93, h + 2.7 * k]]), '#bfeaff', { em: 1.15 }); O(tours([[R * 1.02, h + 2.7 * k], [R * .95, h + 3.3 * k], [2, h + 4.6 * k]]), '#6f6b88', { em: .2 }); O(tours([[R * 1.03, h - .1], [R * 1.05, h + .2], [R * 1.03, h + .5]]), '#ff2d95', { em: 2.2 }); const m = []; for (let i = 0; i < 28; i++) m.push(new THREE.BoxGeometry(.3, 2.4 * k, .16).translate(R * .97, h + 1.5 * k, 0).rotateY(i / 28 * TAU)); O(m, '#1b1830', {}); }
    O([tube(1.4, .9, 22, 0, 212, 0, 12), tube(.5, .16, 24, 0, 234, 0, 8)], '#d8ecff', { em: .6 }); halos.push([[X, 258, Z], 6, '#ff2a1a', 1], [[X, 190, Z + 6], 3, '#ffffff', 3], [[X + 6, 144, Z], 3, '#ff2a1a', 2]);
  }

  // Autoroute suspendue : tablier courbe en pente, deux pylônes, haubans, lampadaires, circulation
  function autoroute(ctx, site, B, pieces, halos, matiere) {
    const { r, clear, HW, grp, tick, level } = ctx, { A, L } = site, haut = u => 33 + u * .022 + 3 * Math.cos(u / 85), W = (u, v, z) => { const p = A.P(u, v); return [p.x, z, -p.y]; };
    // balayage d'un profil fermé [[v, dz], ...]
    const balaye = pr => { const p = [], n = 56, k = pr.length; for (let i = 0; i < n; i++) { const a = -L + i / n * 2 * L, b = -L + (i + 1) / n * 2 * L; for (let j = 0; j < k; j++) { const [v, z] = pr[j], [w, y] = pr[(j + 1) % k], q = [W(a, v, haut(a) + z), W(b, v, haut(b) + z), W(b, w, haut(b) + y), W(a, w, haut(a) + y)]; p.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; };
    const rect = (v0, v1, z0, z1) => [[v0, z0], [v0, z1], [v1, z1], [v1, z0]];
    pieces.push([balaye([[-9, -.1], [-9, -.7], [-5, -2.6], [5, -2.6], [9, -.7], [9, -.1]].reverse()), '#4c4860', { em: .16, rough: .8 }], [balaye(rect(-8.7, 8.7, -.12, 0).reverse()), '#2b2836', { em: .25 }], [[-8, -4.65, -1.2, 1.2, 4.65, 8].map(v => balaye(rect(v - .09, v + .09, -.05, .02).reverse())), '#e8e4f4', { em: .55 }], [[...deux(s => balaye(rect(s * 9 - .15, s * 9 + .15, -.2, 1.05).reverse())), balaye(rect(-.25, .25, 0, .9).reverse())], '#77728c', { em: .22 }], [deux(s => balaye(rect(s * 9.2 - .08, s * 9.2 + .08, -.5, -.28).reverse())), '#ff9a3c', { em: 2 }]);
    const gris = lineaire('#8a86b8', .3), cable = lineaire('#d9e4ff', .42), ambre = lineaire('#ffb35c', 3);
    // Les deux pieds de chaque pylône restent hors de la route : on le décale le long du tablier, et on s'en passe s'il n'a pas de place
    const pied = u => [13, -13].every(v => { const p = A.P(u, v); return clear(p.x, p.y, HW + 4.5); }), pylones = [];
    for (const u0 of [-88, 88]) for (let k = 0; k < 40; k++) { const u = u0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4; if (pied(u)) { pylones.push(u); break; } }
    for (const u of pylones) {
      const y = haut(u), top = y + 66, O = [W(u, 0, 0), W(u, 0, 0)]; for (const s of [1, -1]) { B.pousse(W(u, s * 13, 0), W(u, s * 11.6, y - 2), 3, gris.map(v => v * .7)); B.pousse(W(u, s * 11.6, y - 2), W(u, s * 1.6, y + 42), 2.3, gris); B.pousse(W(u, s * 1.4, y + 40), W(u, s * 1.4, top), 2, gris.map(v => v * 1.2)); B.pousse(W(u, s * 12.9, y - 2), W(u, s * 2.9, y + 42), .3, lineaire('#38f3ff', 1.6)); }
      for (const [z, w] of [[y - 3.6, 12], [y + 26, 5], [top - 1, 1.6]]) B.pousse(W(u, -w, z), W(u, w, z), 1.7, gris);
      for (let k = 1; k <= 11; k++) for (const e of [1, -1]) for (const s of [1, -1]) B.pousse(W(u, s * 1.4, y + 41 + k * 2.1), W(u + e * k * 7.4, s * 8.9, haut(u + e * k * 7.4) + .6), .2, cable);
      halos.push([W(u, 0, top + 1.5), 5, '#ff2a1a', 1]);
    }
    for (let u = -L + 10; u < L; u += 44) { if (pylones.some(q => Math.abs(q - u) < 22)) continue; const p = A.P(u); if (clear(p.x, p.y, HW + 6)) { B.pousse(W(u, 0, 0), W(u, 0, haut(u) - 4), 2.8, gris.map(v => v * .6)); B.pousse(W(u, -6.5, haut(u) - 3.2), W(u, 6.5, haut(u) - 3.2), 1.9, gris.map(v => v * .7)); } }
    for (let u = -L + 6; u < L; u += 22) { const y = haut(u); B.pousse(W(u, 0, y), W(u, 0, y + 9), .22, gris); B.pousse(W(u, -3, y + 9), W(u, 3, y + 9), .18, gris); for (const s of [1, -1]) B.pousse(W(u - .5, s * 3, y + 8.9), W(u + .5, s * 3, y + 8.9), .5, ambre); }
    // voitures : petites mais complètes (caisse, vitres, roues, phares)
    const { box, round, cyl } = Cars, voiture = tint([[[round(4.3, .62, 1.76, 0, .62, 0, .1), round(2.3, .5, 1.5, -.2, 1.12, 0, .16)], '#ffffff', { tint: 1, rough: .3, metal: .3, em: .12 }], [box(1.9, .34, 1.54, -.2, 1.14, 0), '#0b0f16', { rough: .1 }], [[-1.35, 1.35].flatMap(x => deux(s => cyl(.32, .22, x, .32, s * .78, 10))), '#101114', {}], [deux(s => box(.1, .24, .5, 2.16, .7, s * .6)), '#fff3d2', { em: 14 }], [deux(s => box(.1, .2, .55, -2.16, .75, s * .58)), '#ff1a0c', { em: 9 }]]);
    const N = 76, q = new THREE.InstancedMesh(voiture, matiere, N), autos = [], teintes = ['#e9ecef', '#22252c', '#b3122a', '#2456b8', '#c9a227', '#8d939c'], M = new THREE.Matrix4(); q.frustumCulled = false;
    for (let i = 0; i < N; i++) { const voie = i % 4, s = voie < 2 ? 1 : -1; autos.push({ u: (Math.floor(i / 4) + r() * .7) / (N / 4) * 2 * L, v: s * (voie % 2 ? 6.4 : 2.9), s, vit: voie % 2 ? 19 : 25 }); q.setColorAt(i, new THREE.Color(teintes[Math.floor(r() * 6)]).convertSRGBToLinear()); } grp.add(q);
    tick(t => { if (!level()) return; autos.forEach((a, i) => { const u = (((a.u + a.vit * t) % (2 * L)) - L) * a.s, p = A.P(u, a.v), y = haut(u); q.setMatrixAt(i, M.makeRotationY(p.h + (a.s < 0 ? Math.PI : 0)).setPosition(p.x, y, -p.y)); }); q.instanceMatrix.needsUpdate = true; }); { const f = autos; f.forEach((a, i) => { const u = (a.u - L) * a.s, p = A.P(u, a.v); q.setMatrixAt(i, M.makeRotationY(p.h).setPosition(p.x, haut(u), -p.y)); }); }
  }

  /* ---------- lumière en volume ---------- */
  // Cône ouvert : pointe en 0, axe +y, rayon et longueur 1. Bords doux quel que soit l'angle de vue.
  const matCone = () => garde('cone', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time },
    vertexShader: 'varying float k;varying vec3 n,c,w;void main(){k=position.y;vec4 p=instanceMatrix*vec4(position,1.);w=p.xyz;vec3 a=normalize(instanceMatrix[1].xyz);n=normalize(mat3(instanceMatrix)*vec3(position.x,0.,position.z));vec3 v=cameraPosition-p.xyz;v-=a*dot(v,a);n.x=dot(n,normalize(v));c=instanceColor;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: 'uniform float t;varying float k;varying vec3 n,c,w;void main(){float e=smoothstep(0.,.95,abs(n.x));float f=pow(1.-k,1.35)*smoothstep(0.,.015,k);float b=.82+.18*sin(w.x*.21+t*.6+sin(w.y*.17-t*.4)*2.)*sin(w.z*.19-t*.5);gl_FragColor=vec4(c*e*e*f*b,1.);\n#include <encodings_fragment>\n}' }));
  function faisceaux(ctx, fixes, mobiles) {
    const { grp, tick } = ctx, L = [...fixes, ...mobiles], g = new THREE.CylinderGeometry(1, .02, 1, 40, 6, true).translate(0, .5, 0), q = new THREE.InstancedMesh(g, matCone(), L.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const pose = (i, o) => { q.setMatrixAt(i, M.compose(p.set(...o.p), Q.setFromUnitVectors(Y, d.set(...o.d).normalize()), s.set(o.r, o.l, o.r))); };
    L.forEach((o, i) => { pose(i, o); q.setColorAt(i, new THREE.Color(...o.c)); }); q.frustumCulled = false; q.renderOrder = 4; grp.add(q);
    tick(t => { mobiles.forEach((o, i) => { if (o.bouge) o.bouge(t, o); pose(fixes.length + i, o); }); q.instanceMatrix.needsUpdate = true; });
  }
  Decor.faisceaux = faisceaux; // sert aussi à l'arrivée du port
  // Points lumineux ronds ; mode 0 fixe, 1 lent, 2 rapide, 3 éclair
  function balises(ctx, L) {
    const p = [], c = [], k = []; for (const [q, t, col, m] of L) { p.push(...q); c.push(...lineaire(col)); k.push(t, m); }
    const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); A('position', p, 3); A('color', c, 3); A('k', k, 2);
    const m = garde('balise', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time }, vertexShader: 'attribute vec3 color;attribute vec2 k;uniform float t;varying vec3 c;void main(){float b=k.y<.5?1.:k.y<1.5?.25+.75*smoothstep(-.2,.6,sin(t*2.4)):k.y<2.5?.2+.8*step(0.,sin(t*5.+position.x)):step(.93,fract(t*.8));c=color*b;vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(k.x*900./-m.z,2.,60.);}', fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);gl_FragColor=vec4(c*(a*a*1.1+smoothstep(.3,.12,d)*4.),1.);\n#include <encodings_fragment>\n}' }));
    const q = new THREE.Points(g, m); q.frustumCulled = false; q.renderOrder = 4; ctx.grp.add(q);
  }

  /* ---------- engins volants ---------- */
  function helicoptere(ctx, matiere, mobiles) {
    const { T, grp, tick, cameras, at, add } = ctx, { box, rod, ball, round, cyl, loft } = Cars, noir = [], bleu = [], metal = [];
    const caisse = loft([[2.7, 1.35, 0, .08, .08, 2], [2.35, 1.38, 0, .55, .42, 2.3], [1.5, 1.55, 0, .88, .8, 2.6], [.3, 1.68, 0, .95, .95, 3], [-1, 1.72, 0, .9, .9, 2.8], [-2, 1.95, 0, .5, .55, 2.3], [-3, 2.12, 0, .24, .26, 2]], 40, 30), queue = loft([[-2.2, 2, 0, .42, .46, 2], [-4.2, 2.2, 0, .27, .3, 2], [-6.6, 2.42, 0, .17, .2, 2]], 14, 16), verriere = loft([[2.52, 1.5, 0, .3, .22, 2.2], [2, 1.78, 0, .74, .5, 2.4], [1.2, 1.95, 0, .9, .6, 2.6], [.45, 1.98, 0, .93, .62, 3]], 20, 26);
    bleu.push(loft([[.6, 2.72, 0, .3, .1, 2.4], [0, 2.85, 0, .52, .32, 2.6], [-1.2, 2.85, 0, .5, .34, 2.6], [-2, 2.6, 0, .22, .16, 2]], 16, 20), Cars.ext(Cars.poly([[-6.1, 2.3], [-6.7, 2.4], [-7.2, 3.75], [-6.75, 3.75]]), .1, .03), Cars.ext(Cars.poly([[-6.2, 2.35], [-6.6, 2.35], [-6.9, 1.6], [-6.6, 1.6]]), .08, .02), box(.5, .05, 2.2, -5.3, 2.32, 0));
    for (const s of [1, -1]) { noir.push(rod([-1.7, .12, s * 1.05], [1.7, .12, s * 1.05], .055), rod([1.7, .12, s * 1.05], [2.2, .35, s * 1.05], .055)); for (const x of [-.9, .95]) noir.push(rod([x, .12, s * 1.05], [x, .95, s * .5], .045)); metal.push(cyl(.17, .5, -1.7, 2.8, s * .35, 12)); noir.push(box(.95, .02, .02, -.3, 1.05, s * .94), box(.02, 1.2, .02, .28, 1.6, s * .95), box(.8, .5, .02, -.4, 2, s * .935)); }
    noir.push(tube(.09, .07, .6, -.3, 3.05, 0, 10), tube(.2, .2, .14, -.3, 3.5, 0, 12), ball(.24, .22, .24, 1.9, .82, 0), round(.4, .3, .4, 1.1, .72, .45, .05));
    const corps = add(tint([[[caisse, queue], '#2c4c9c', { rough: .35, metal: .2, em: .28 }], [bleu, '#e8ecf3', { rough: .4, em: .06 }], [verriere, '#04070d', { rough: .05, metal: .6 }], [noir, '#15171c', { rough: .5 }], [metal, '#8b8f97', { metal: .9, rough: .3 }], [ball(.09, .09, .09, .3, 1.7, 1), '#ff2a1a', { em: 9 }], [ball(.09, .09, .09, .3, 1.7, -1), '#2dff6a', { em: 9 }], [[ball(.08, .08, .08, -7.15, 3.8, 0), ball(.16, .1, .16, 1.1, .55, .45)], '#ffffff', { em: 12 }]]), matiere, { noRecv: 1 });
    const pale = []; for (let k = 0; k < 4; k++) pale.push(box(4.6, .04, .26, 2.5, 0, 0).rotateX(.06).rotateY(k * Math.PI / 2)); pale.push(tube(.22, .16, .18, 0, -.06, 0, 12)); 
    const bouts = [0, 1, 2, 3].map(k => box(.3, .05, .27, 4.7, 0, 0).rotateY(k * Math.PI / 2)), rotor = new THREE.Mesh(tint([[pale, '#23252b', { rough: .5 }], [bouts, '#ffd23c', { em: .6 }]]), matiere);
    rotor.position.set(-.3, 3.68, 0); corps.add(rotor);
    const arr = new THREE.Mesh(tint([[[0, 1, 2].map(k => box(.13, .85, .03, 0, .42, 0).rotateZ(k * TAU / 3)), '#c9cdd4', { rough: .5 }]]), matiere); arr.position.set(-6.75, 3, .22); corps.add(arr);
    // L'hélicoptère précède la course et éclaire la piste devant la caméra
    const o = { p: [0, 40, 0], d: [0, -1, 0], l: 50, r: 6, c: lineaire('#cfe2ff', .5) }, pos = new THREE.Vector3(0, -999, 0), but = new THREE.Vector3(), sol = new THREE.Vector3(), vise = new THREE.Vector3(), avant = new THREE.Vector3(); mobiles.push(o); let prochain = 0, i0 = 0, cap = 0, vit = 0;
    const tache = add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), Object.assign(ctx.addM(ctx.radial, 1), { color: new THREE.Color(.3, .34, .42) }), { noRecv: 1 }); tache.renderOrder = 4; Decor.volant(corps); const survol = Decor.survol(ctx);
    let tPrec = 0; tick((t, dt) => {
      if (t > prochain || t < tPrec) { prochain = t + .2; const c = cameras()[0]; let m = 1e12; for (let i = 0; i < T.N; i += 4) { const d = (T.X[i] - c.x) ** 2 + (T.Y[i] + c.z) ** 2; if (d < m) { m = d; i0 = i; } } } tPrec = t;
      const a = at(i0 + 112, 7 * Math.sin(t * .31)), b = at(i0 + 66, 5.5 * Math.sin(t * .7) + 2 * Math.sin(t * 1.9)); but.set(a.x, 35 + 2.5 * Math.sin(t * .5), -a.y); vise.set(b.x, .1, -b.y);
      const loin = pos.distanceTo(but) > 170, k = loin ? 1 : 1 - Math.exp(-dt * 1.3); avant.copy(pos); pos.lerp(but, k); sol.lerp(vise, loin ? 1 : 1 - Math.exp(-dt * 2.2));
      let e = a.h - cap; e -= TAU * Math.round(e / TAU); cap += e * (loin ? 1 : 1 - Math.exp(-dt * 1.4)); vit += (borne(pos.distanceTo(avant) / Math.max(.004, dt), 0, 50) - vit) * Math.min(1, dt * 2);
      corps.position.copy(pos); corps.position.y = Math.max(pos.y, survol.min(pos.x, -pos.z, 11, 8)); corps.rotation.set(borne(-e, -.3, .3), cap, -.004 * (loin ? 0 : vit) - .03, 'YXZ'); rotor.rotation.y = t * 27; arr.rotation.z = t * 41;
      corps.updateMatrixWorld(); but.set(1.1, .55, .45).applyMatrix4(corps.matrixWorld); o.p = but.toArray(); o.d = [sol.x - but.x, -but.y, sol.z - but.z]; o.l = Math.hypot(...o.d) * 1.12; o.r = o.l * .1; tache.position.set(sol.x, .09, sol.z); tache.rotation.y = Math.atan2(-o.d[2], o.d[0]); tache.scale.set(o.l * .3, 1, o.l * .24);
    });
  }

  function dirigeable(ctx, matiere, img) {
    const { T, add, tick } = ctx, { box, round, rod, cyl, ball } = Cars, prof = []; for (let k = 0; k <= 26; k++) { const t = k / 26; prof.push(new THREE.Vector2(7.6 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (1.08 - .3 * (1 - t)) + .001, (t - .5) * 62)); }
    const env = new THREE.LatheGeometry(prof, 48).rotateZ(-Math.PI / 2), ner = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; for (let k = 2; k < 24; k += 2) { const p = q => [prof[q].y, Math.cos(a) * prof[q].x * 1.004, Math.sin(a) * prof[q].x * 1.004]; ner.push(barre(p(k), p(k + 2), .12)); } }
    const ail = [0, 1, 2, 3].map(k => Cars.ext(Cars.poly([[-29, 1.5], [-20, 5.6], [-21.5, 10.6], [-29.5, 11.2], [-31, 9]]), .5, .12).rotateX(k * Math.PI / 2 + Math.PI / 4)), nac = [round(11, 2.1, 2.7, 3, -8.7, 0, .5), box(7, .7, 1.6, 3, -7.5, 0)], mot = [], hub = [], cadre = [];
    for (const s of [1, -1]) { for (const x of [-1.5, -11]) { mot.push(ball(1.5, .62, .62, x, -7.3, s * 3.5)); hub.push(rod([x, -7.2, s * 3.4], [x, -5.6, s * 2.6], .16)); for (let k = 0; k < 3; k++) hub.push(box(.08, 3, .22, 0, 0, 0).rotateX(k * TAU / 6).translate(x - 1.5, -7.3, s * 3.5)); } cadre.push(box(27.4, .25, .3, 0, 3.35, s * 7.1), box(27.4, .25, .3, 0, -2.9, s * 7.6), ...[-13.6, 13.6].map(x => barre([x, 3.4, s * 7.05], [x, -2.9, s * 7.55], .28))); }
    const fen = deux(s => [-1, .6, 2.2, 3.8, 5.4, 7].map(x => box(1.1, .75, .06, x, -8.5, s * 1.36))).flat(), g = add(tint([[env, '#4b4470', { rough: .5, em: .32 }], [ner, '#ff2d95', { em: .8 }], [ail, '#7a2bd0', { rough: .5, em: .45 }], [nac, '#c8cbd6', { rough: .4, em: .15 }], [fen, '#ffdf9e', { em: 2.4 }], [mot, '#8a8f9c', { metal: .5, rough: .4, em: .1 }], [[...hub, ...cadre], '#1a1b22', { em: .1 }], [[ball(.4, .4, .4, 31, 0, 0), ball(.35, .35, .35, 0, -10, 0)], '#ff2a1a', { em: 9 }]]), matiere, { noRecv: 1 });
    // écrans LED défilants, épousant les flancs
    const p = [], uv = [], n = 24; for (const s of [1, -1]) for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const v = (a, b) => { const x = (a / n - .5) * 27, y = -2.8 + b / 5 * 6, t = x / 62 + .5, R = 7.6 * Math.sqrt(1 - (2 * t - 1) ** 2) * (1.08 - .3 * (1 - t)) + .14; return [[x, y, s * Math.sqrt(R * R - y * y)], [(s > 0 ? a / n : 1 - a / n) * .28, b / 5]]; }, q = [v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)]; for (const k of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { p.push(...q[k][0]); uv.push(...q[k][1]); } }
    const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); e.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.add(new THREE.Mesh(e, garde('led', () => new THREE.ShaderMaterial({ uniforms: { map: { value: img.bande }, t: Decor.time }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D map;uniform float t;varying vec2 v;void main(){vec2 g=vec2(v.x*560.,v.y*36.),q=(floor(g)+.5)/vec2(560.,36.);vec3 c=texture2D(map,vec2(fract(q.x+t*.035),q.y)).rgb;c=c*c;vec2 d=fract(g)-.5;float w=max(fwidth(g.x),fwidth(g.y));float p=mix(smoothstep(.5,.3,length(d))*1.6,1.,clamp(w,0.,1.));gl_FragColor=vec4(c*1.9*p+vec3(.012,.008,.03),1.);\n#include <encodings_fragment>\n}' }))));
    const [x0, y0, x1, y1] = T.box, a = (x1 - x0) * .42, b = (y1 - y0) * .42, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const survol = Decor.survol(ctx); Decor.volant(g); tick(t => { const q = t * .021 + .6; g.position.set(cx + Math.cos(q) * a, Math.max(104, survol.min(cx + Math.cos(q) * a, cy + Math.sin(q) * b, 24, 34)) + 3 * Math.sin(t * .13), -(cy + Math.sin(q) * b)); g.rotation.set(.03 * Math.sin(t * .2), Math.atan2(Math.cos(q) * b, -Math.sin(q) * a), .02 * Math.sin(t * .17)); });
  }

  // Drones à quatre rotors portant un écran, au-dessus des trottoirs
  function drones(ctx, matiere, img) {
    const { T, HW, r, at, grp, tick } = ctx, { box, round, rod, ball } = Cars, n = 10, bras = [], rot = [], led = [], disque = [];
    for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { bras.push(rod([a * .2, 0, c * .2], [a * .85, .12, c * 1.1], .05), tube(.1, .08, .22, a * .85, .06, c * 1.1, 10)); const g = new THREE.TorusGeometry(.56, .035, 6, 24).rotateX(Math.PI / 2).translate(a * .85, .3, c * 1.1); disque.push(g); for (const q of [.4, 2]) rot.push(box(1.04, .015, .09, 0, 0, 0).rotateY(q).translate(a * .85, .31, c * 1.1)); led.push(ball(.06, .06, .06, a * .85, 0, c * 1.1)); }
    const corps = tint([[[round(.8, .26, .5, 0, 0, 0, .08), ball(.13, .13, .13, .4, -.12, 0)], '#e6e9f0', { rough: .35, em: .1 }], [[...bras, ...rot], '#1a1c22', { rough: .5 }], [disque, '#38f3ff', { em: 1.6 }], [led, '#ff2d95', { em: 6 }], [[...deux(s => rod([0, -.1, s * .9], [0, -.75, s * .9], .03)), box(.16, 1.84, 3.4, 0, -1.6, 0)], '#14151b', { rough: .5 }]]);
    const q = new THREE.InstancedMesh(corps, matiere, n), e = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.24, 1.68).rotateY(Math.PI / 2).translate(.09, -1.6, 0), garde('ecran', () => { const m = new THREE.MeshBasicMaterial({ map: img.pub, color: new THREE.Color(1.15, 1.15, 1.15) }); m.onBeforeCompile = s => { s.uniforms.uT = Decor.time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nfloat k=mod(floor(uT*.16+instanceMatrix[3].y*0.)+float(gl_InstanceID)*3.,8.);vUv=(uv+vec2(mod(k,2.),floor(k*.5)))*vec2(.5,.25);'); }; return m; }), n), L = [], M = new THREE.Matrix4(), E = new THREE.Euler();
    for (let i = 0; i < n; i++) L.push({ s: (i + .3 + r() * .4) * T.N / n, c: i % 2 ? 1 : -1, z: 11.5 + r() * 5, f: r() * 6 }); for (const m of [q, e]) { m.frustumCulled = false; Decor.volant(m); grp.add(m); }
    // chacun cherche un couloir libre entre les façades, les enseignes et les ponts : d'abord près de sa place, à sa hauteur, puis plus bas, plus haut, ou sur un trajet plus court
    const survol = Decor.survol(ctx), PAS = 3, nc = Math.floor(T.N / PAS), D = [HW + 3.4, HW + 2.6, HW + 4.2], couloir = [1, -1].map(c => D.map(d => Array.from({ length: nc }, (_, k) => { const p = at(k * PAS, c * d); return { x: p.x, y: p.y, h: p.h, a: 3.4, b: 2.4, z0: 0 }; }))); survol.colonnes(couloir.flat(2)); let range = false;
    const ranger = () => { range = true; const libre = (o, s, z, A, d) => { let m = 0; for (let k = Math.floor((s - A) / PAS); k <= Math.ceil((s + A) / PAS); k++) m |= couloir[o.c > 0 ? 0 : 1][d][((k % nc) + nc) % nc].pris; for (let k = Math.floor(z - 3.2); k <= Math.floor(z + 1); k++) if (m >> k & 1) return false; return true; };
      for (const o of L) { let ok = false; for (const A of [14, 8, 3]) { for (let e = 0; e < T.N / 2 && e < 260 && !ok; e += PAS) for (const s of e ? [o.s + e, o.s - e] : [o.s]) { for (const z of [o.z, 11.5, 13, 14.5, 16, 18, 10]) { for (let d = 0; d < 3 && !ok; d++) if (!L.some(q => q !== o && q.vu && q.c === o.c && Math.abs(q.s - s) < 34) && libre(o, s, z, A, d)) { ok = o.vu = true; Object.assign(o, { s, z, A, d: D[d] }); } if (ok) break; } if (ok) break; } if (ok) break; } o.cache = !ok; } };
    tick(t => { if (survol.pret && !range) ranger(); L.forEach((o, i) => { const a = at(o.s + (o.A || 14) * Math.sin(t * .09 + o.f), o.c * ((o.d || HW + 3.4) + .5 * Math.sin(t * .4 + o.f))); M.makeRotationFromEuler(E.set(.05 * Math.sin(t * 1.3 + o.f), a.h + Math.PI + o.c * .22 + .12 * Math.sin(t * .5 + o.f), .04 * Math.sin(t + o.f), 'YXZ')).setPosition(a.x, (range && !o.cache ? 0 : -900) + o.z + .35 * Math.sin(t * .8 + o.f), -a.y); q.setMatrixAt(i, M); e.setMatrixAt(i, M); }); q.instanceMatrix.needsUpdate = e.instanceMatrix.needsUpdate = true; });
  }

  // Nuée de drones lumineux : trois figures dessinées dans le ciel, tour à tour
  function nuee(ctx, site) {
    const n = 420, figure = f => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.lineJoin = g.lineCap = 'round'; f(g); const d = g.getImageData(0, 0, 160, 90).data, L = []; for (let i = 0; i < 160 * 90; i++) if (d[i * 4 + 3] > 120) L.push([i % 160 - 80, 45 - Math.floor(i / 160)]); const o = []; for (let i = 0; i < n; i++) { const q = L[Math.floor((i + .5) / n * L.length)]; o.push(q[0] * .5, q[1] * .5); } return o; };
    const auto = g => { g.beginPath(); g.moveTo(8, 62); g.lineTo(10, 48); g.lineTo(38, 42); g.lineTo(58, 26); g.lineTo(98, 26); g.lineTo(116, 42); g.lineTo(148, 48); g.lineTo(152, 62); g.lineTo(134, 62); g.moveTo(106, 62); g.lineTo(56, 62); g.moveTo(28, 62); g.lineTo(8, 62); g.stroke(); for (const x of [42, 120]) { g.beginPath(); g.arc(x, 63, 11, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(20, 42); g.lineTo(8, 34); g.stroke(); }, spectre = g => { g.beginPath(); g.moveTo(50, 82); g.lineTo(50, 38); g.arc(80, 36, 30, Math.PI, 0); g.lineTo(110, 82); g.lineTo(100, 72); g.lineTo(90, 82); g.lineTo(80, 72); g.lineTo(70, 82); g.lineTo(60, 72); g.closePath(); g.stroke(); for (const x of [69, 91]) { g.beginPath(); g.arc(x, 38, 5, 0, 7); g.fill(); } }, mot = g => { g.font = '900 64px Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 2.4; g.strokeText('GO !', 80, 48); };
    const g = new THREE.BufferGeometry(), z = []; for (let i = 0; i < n; i++) z.push(site.x, 116, -site.y); g.setAttribute('position', new THREE.Float32BufferAttribute(z, 3)); [auto, spectre, mot].forEach((f, i) => g.setAttribute('f' + i, new THREE.Float32BufferAttribute(figure(f), 2)));
    const m = garde('nuee', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: Decor.time }, vertexShader: 'attribute vec2 f0,f1,f2;uniform float t;varying vec3 c;void main(){float q=mod(t/11.,3.),i=floor(q),f=smoothstep(.72,1.,fract(q)),h=fract(sin(dot(f0,vec2(12.9,78.2)))*43758.);vec2 a=i<.5?f0:i<1.5?f1:f2,b=i<.5?f1:i<1.5?f2:f0,p=mix(a,b,f)+vec2(sin(h*40.+t),cos(h*70.+t))*(.12+9.*f*(1.-f));vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 w=position+r*p.x+vec3(0.,p.y,0.);vec3 A=vec3(.1,1.6,2.),B=vec3(2.,.12,1.),D=vec3(2.,1.3,.2);c=mix(i<.5?A:i<1.5?B:D,i<.5?B:i<1.5?D:A,f)*(.8+.2*sin(t*3.+h*20.));vec4 m=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(1500./-m.z,2.5,14.);}', fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*smoothstep(1.,.2,d),1.);\n#include <encodings_fragment>\n}' }));
    const q = new THREE.Points(g, m); q.frustumCulled = false; q.renderOrder = 4; ctx.grp.add(q);
  }

  /* ---------- nuages bas en volume, éclairés d'en dessous par la ville, et lune voilée ---------- */
  function bruit() { // deux nappes de bruit fractal qui se raccordent : grandes masses (r) et détails (g)
    const n = 256, d = new Uint8Array(n * n * 4), rnd = Sim.rng(77), nappe = (f0, oct) => { const o = new Float32Array(n * n); let amp = 1, tot = 0; for (let k = 0; k < oct; k++) { const f = f0 << k, g = Float32Array.from({ length: f * f }, () => rnd()); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x * f / n, Y = y * f / n, i = X | 0, j = Y | 0, a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), i1 = (i + 1) % f, j1 = (j + 1) % f * f, j0 = j * f; o[y * n + x] += amp * ((g[j0 + i] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i] * (1 - u) + g[j1 + i1] * u) * v); } tot += amp; amp *= .52; } return o.map(v => v / tot); };
    const a = nappe(4, 6), b = nappe(8, 5); for (let i = 0; i < n * n; i++) { d[i * 4] = borne((a[i] - .2) / .6, 0, 1) * 255; d[i * 4 + 1] = borne((b[i] - .2) / .6, 0, 1) * 255; d[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  function ciel(ctx, lune) {
    const m = garde('ciel', () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: Decor.time, n: { value: bruit() }, L: { value: new THREE.Vector3() }, pas: { value: 14 } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*2800.,1.);}',
      fragmentShader: `uniform sampler2D n;uniform vec3 L;uniform float t,pas;varying vec3 d;
        // densité au point p, h = 0 en bas de la couche, 1 en haut
        float dens(vec3 p,float h){vec2 q=p.xz+vec2(t*5.,t*2.);float a=texture2D(n,q*.00042).r,b=texture2D(n,q*.0021+vec2(h*.21,h*.13)).g,c=texture2D(n,q*.0083-vec2(h*.35,t*.002)).g;
          return smoothstep(.0,.3,a*.72+b*.34+c*.13-.55-.42*pow(abs(h-.3)*1.35,1.6));}
        void main(){vec3 r=normalize(d);if(r.y<.004)discard;vec3 col=vec3(0.);float T=1.;
          float y0=185.,e=300.,t0=(y0-cameraPosition.y)/r.y,t1=(e-cameraPosition.y)/r.y,g=max(0.,dot(r,L));t1=min(t1,t0+900.);
          float dt=(t1-t0)/pas,j=.3+.45*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5),loin=exp(-t0*.00055);
          if(loin>.02)for(float i=0.;i<24.;i++){if(i>=pas||T<.03)break;vec3 p=cameraPosition+r*(t0+dt*(i+j));float h=(p.y-y0)/(e-y0),k=dens(p,h);if(k<.01)continue;
            float o=1.-exp(-k*dt*.02),z=texture2D(n,p.xz*.0011+.37).r;
            vec3 ville=mix(vec3(.30,.15,.07),mix(vec3(.23,.16,.11),vec3(.09,.12,.17),smoothstep(.45,.75,z)),smoothstep(.25,.6,z));
            vec3 c=ville*(.10+1.15*pow(max(0.,1.-h),2.2))*(1.15-.65*k)+vec3(.08,.10,.14)*h*.55+vec3(.75,.8,1.)*pow(g,40.)*(1.-k*.75)*.5;
            col+=T*o*c;T*=1.-o;}
          col=mix(vec3(.055,.042,.032)*(1.-T),col,loin);
          // lune : sphère ombrée avec mers, halo diffus
          vec3 u=normalize(cross(L,vec3(0.,1.,0.))),v=cross(u,L);vec2 q=vec2(dot(r,u),dot(r,v))/.032;float f=dot(q,q),a=0.;vec3 lu=vec3(0.);
          if(g>.9){float z=sqrt(max(0.,1.-f)),s=clamp(dot(vec3(q,z),normalize(vec3(-.5,.35,.8))),0.,1.),m=texture2D(n,q*.16+.3).r*.6+texture2D(n,q*.31).g*.4;a=smoothstep(1.,.93,f);lu=vec3(1.,.95,.84)*(.05+.62*s)*mix(.4,1.1,smoothstep(.35,.62,m))*a;}
          float voile=mix(T,1.,.22);lu=lu*voile+vec3(.36,.39,.46)*(pow(g,900.)*.16+pow(g,90.)*.09+pow(g,14.)*.03);
          gl_FragColor=vec4(col+lu,1.-T*(1.-a*.9*voile));
          #include <encodings_fragment>
        }` }));
    m.uniforms.L.value.set(...lune).normalize(); const q = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, TAU, 0, Math.PI / 2 + .02), m); q.frustumCulled = false; q.renderOrder = -9; ctx.grp.add(q); ctx.tick(() => { m.uniforms.pas.value = [5, 9, 14, 22][ctx.level()]; });
  }

  Decor.part('tokyo', 'ciel', 30, function* (ctx) {
    const { T, grp, add, r } = ctx, s = placer(ctx), img = images(ctx), loin = Decor.matter({ fog: false, envMapIntensity: .25 }), B = barres(), pieces = [], halos = [], fixes = [], mobiles = [], [x0, y0, x1, y1] = Tokyo.plan(ctx).boite;
    if (Decor.souffle()) yield; const n0 = grp.children.length; metro(ctx, img);
    if (Decor.souffle()) yield; tour(s.tour, B, pieces, halos, fixes); if (Decor.souffle()) yield; mat(s.mat, B, pieces, halos); if (Decor.souffle()) yield; autoroute(ctx, s.pont, B, pieces, halos, loin);
    if (Decor.souffle()) yield; grp.add(B.mesh(loin)); add(tint(pieces), loin, { noRecv: 1 }); balises(ctx, halos);
    helicoptere(ctx, Decor.matter(), mobiles); if (Decor.souffle()) yield; dirigeable(ctx, loin, img); if (Decor.souffle()) yield; drones(ctx, Decor.matter(), img); if (Decor.souffle()) yield; nuee(ctx, s.nuee);
    // projecteurs qui balaient le ciel, par groupes, depuis les toits lointains
    for (let g = 0; g < 5; g++) { const a = g / 5 * TAU + r(), X = (x0 + x1) / 2 + Math.cos(a) * ((x1 - x0) / 2 + 150), Y = (y0 + y1) / 2 + Math.sin(a) * ((y1 - y0) / 2 + 150), c = lineaire(['#cfe0ff', '#ffe2c0', '#e8eef8', '#bfe8f2', '#ffd9a0'][g], .12); for (let k = 0; k < 2; k++) { const f = r() * 6, v = .16 + r() * .12; mobiles.push({ p: [X + k * 9, 24, -Y], d: [0, 1, 0], l: 330, r: 13, c, bouge: (t, o) => { o.d = [.42 * Math.sin(t * v + f + k * 1.4), 1, .42 * Math.cos(t * v * .83 + f - k)]; } }); } }
    faisceaux(ctx, fixes, mobiles);
    // le reflet, flou, se passe des petites pièces
    for (const m of grp.children.slice(n0)) { const g = m.geometry, n = g ? (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.instanceMatrix.count : 1) : 0; if (n < 15000 || m.isPoints) m.userData.reflet = false; }
    // la lune se lève au bout de la plus longue ligne droite
    let droite = 0, best = 0; for (let i = 0, n = 0; i < T.N * 2; i++) { n = Math.abs(T.K[i % T.N]) < .004 ? n + 1 : 0; if (n > best) { best = n; droite = i % T.N; } } const h = Math.atan2(T.TY[droite], T.TX[droite]) - .13; ciel(ctx, [Math.cos(h), .31, -Math.sin(h)]);
  });
}
