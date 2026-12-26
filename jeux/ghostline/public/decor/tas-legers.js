/* Tas légers et bonshommes : modèles entiers (trois niveaux de détail) et morceaux de l'éclatement.
   Genres : 'feuilles' (peaux feuilles, petales, herbe, poudreuse, foin, cartons) et 'bonhomme' (peaux neige, epouvantail, gonflable).
   Repère : y vers le haut, +x dans le sens de la course ; les bonshommes regardent la voiture qui arrive (-x).
   o = { r, haut, peau, monde, saison, graine, niveau } ; niveau 0 : de près, 1 : moyen, 2 : au loin.
   Morceau : { geo, mat, x, y, z, masse, rebond, roule } et, en plus : rx, ry, rz, s (échelle), c (teinte), r (rayon posé au sol),
   air (0 lourd, 1 plume : freinage de l'air), plane (balancement de feuille morte), capot (peut rester un instant sur la voiture). */
const TasLegers = (() => {
  const { sin, cos, PI, min, max, abs, floor, pow, sqrt } = Math, TOUR = PI * 2;
  const melange = (a, b, k) => a + (b - a) * k, borne = (v, a, b) => max(a, min(b, v));
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const matiere = () => Decor.matter({ side: THREE.DoubleSide });
  // Petit bruit doux et reproductible
  const bruit = (x, y, z, g = 0) => (sin(x * 2.1 + g + sin(y * 1.7 + g * 2)) + sin(y * 2.7 - g + sin(z * 2.3 + g)) + sin(z * 1.9 + g * 3 + sin(x * 2.9))) / 3;

  /* ---------- toile : reçoit des triangles et des pièces, rend une seule géométrie pour Decor.matter() ---------- */
  function Toile() {
    const P = [], N = [], C = [], A = [], I = [], W = [], pieces = [];
    const sommet = (p, n, c, o) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(c.r, c.g, c.b); A.push(o.em || 0, o.tint || 0, o.rough ?? .85, o.metal || 0); I.push(0, 0, 0, 0); W.push(o.wind || 0); };
    return {
      tri(a, b, c, na, nb, nc, ca, cb, cc, o = {}) { sommet(a, na, ca, o); sommet(b, nb, cb, o); sommet(c, nc, cc, o); },
      peindre(liste, crease) {
        const froides = liste.filter(q => q[2] && q[2].neige); if (froides.length) { liste = liste.filter(q => !froides.includes(q)); for (const q of froides) { const g = Decor.tint([q], crease), C = g.attributes.color.array, N = g.attributes.normal.array, P = g.attributes.position.array; for (let i = 0; i < C.length; i += 3) { const u = borne(.5 - N[i + 1] * .62 + .22 * bruit(P[i] * 7, P[i + 1] * 7, P[i + 2] * 7, 2), 0, 1); C[i] *= (1 - .4 * u) * clarte; C[i + 1] *= (1 - .22 * u) * clarte; C[i + 2] *= (1 - .02 * u) * clarte; } pieces.push(g); } }
        liste = liste.filter(q => !Array.isArray(q[0]) || q[0].length); if (liste.length) pieces.push(Decor.tint(liste, crease)); },
      ajouter(geo) { pieces.push(geo); },
      fin() {
        const noms = { position: [P, 3], normal: [N, 3], color: [C, 3], aux: [A, 4], lim: [I, 4], wind: [W, 1] }, g = new THREE.BufferGeometry();
        for (const n in noms) { const [t, k] = noms[n]; let m = t.length; for (const q of pieces) m += q.attributes[n].array.length; const F = new Float32Array(m); F.set(t); let e = t.length; for (const q of pieces) { F.set(q.attributes[n].array, e); e += q.attributes[n].array.length; } g.setAttribute(n, new THREE.BufferAttribute(F, k)); }
        g.computeBoundingSphere(); return g;
      },
    };
  }

  /* ---------- feuilles ---------- */
  // Demi-contours (x de côté, y vers la pointe) : trois finesses pour chaque forme
  const FORMES = {
    erable: [[[0, -.3], [.36, -.42], [.3, -.2], [.72, -.02], [.56, .1], [.64, .32], [.26, .18], [.32, .5], [.16, .46], [0, .84]], [[0, -.3], [.38, -.4], [.28, -.14], [.7, .14], [.22, .2], [0, .84]], [[0, -.4], [.6, .1], [0, .8]]],
    chene: [[[0, -.62], [.09, -.44], [.25, -.34], [.14, -.2], [.36, -.04], [.18, .1], [.38, .3], [.2, .42], [.2, .62], [0, .74]], [[0, -.62], [.26, -.32], [.14, -.18], [.36, .02], [.2, .14], [.3, .42], [0, .74]], [[0, -.6], [.34, .05], [0, .74]]],
    petale: [[[0, -.44], [.2, -.2], [.32, .12], [.2, .42], [0, .34]], [[0, -.44], [.32, .1], [0, .4]], [[0, -.44], [.32, .1], [0, .4]]],
    brin: [[[0, -.8], [.06, -.3], [.065, .2], [0, .9]], [[0, -.8], [.06, .1], [0, .9]], [[0, -.8], [.09, .1], [0, .9]]],
  };
  const TEINTES = {
    feuilles: ['#d8431f', '#e8692a', '#f09a2c', '#f4c23c', '#b8321c', '#c9772c', '#9c5a2a', '#e0a83a', '#8a8a34', '#d9551f'],
    petales: ['#f7b3cb', '#f29dbd', '#f9cfdd', '#ec84aa', '#f6dbe4', '#e26f9a'],
    herbe: ['#6fae3a', '#8cc044', '#5b9a34', '#a9c558', '#c3c86a', '#4d8a30'],
    foin: ['#e6c25c', '#d09c38', '#f2da8a', '#b5832e', '#dcb860', '#98702a'],
  };
  const v0 = new THREE.Vector3(), n0 = new THREE.Vector3();
  /* Une feuille : M place le plan de la feuille (z = dessus). courbe : enroulement ; dessus : normale du tas, mêlée à celle de la feuille */
  function feuille(t, M, forme, fin, coul, o = {}) {
    const D = FORMES[forme][fin], c = o.courbe ?? .3, pli = o.pli ?? .18, z = (x, y) => c * (x * x + y * y * .7) - pli * abs(x) * (1 - abs(y) * .4);
    const pt = (x, y) => { v0.set(x, y, z(x, y)).applyMatrix4(M); return [v0.x, v0.y, v0.z]; }, base = coul.isColor ? coul : lin(coul), nerf = base.clone().multiplyScalar(1.22), bord = base.clone().multiplyScalar(.78), op = { rough: .72, em: o.em, tint: o.tint, wind: o.wind };
    const nor = (x, y) => { n0.set(-2 * c * x + pli * Math.sign(x), -1.4 * c * y, 1).transformDirection(M); if (o.dessus) { if (n0.dot(o.dessus) < 0) n0.negate(); n0.lerp(o.dessus, .45).normalize(); } return [n0.x, n0.y, n0.z]; };
    const m = [pt(0, .04), nor(0, .04)];
    for (const s of [1, -1]) for (let i = 0; i < D.length - 1; i++) { const a = D[i], b = D[i + 1], A = [pt(a[0] * s, a[1]), nor(a[0] * s + s * .01, a[1])], B = [pt(b[0] * s, b[1]), nor(b[0] * s + s * .01, b[1])], [U, V] = s > 0 ? [A, B] : [B, A]; t.tri(m[0], U[0], V[0], m[1], U[1], V[1], nerf, bord, bord, op); }
    if (fin < 1 && (forme === 'erable' || forme === 'chene')) { const y = D[0][1], a = pt(-.022, y), b = pt(.022, y), q = pt(.05, y - .42), n = nor(0, y), k = base.clone().multiplyScalar(.5); t.tri(a, b, q, n, n, n, k, k, k, op); }
  }
  // Silhouette d'un tas : rayon selon l'angle, hauteur selon la distance au centre
  function profilTas(r, haut, g, penche = .5) {
    const R = a => r * (.9 + .1 * sin(a * 2 + g) * .6 + .07 * sin(a * 3 + g * 2.3) + .05 * sin(a * 5 + g * 4.1));
    const H = (a, q) => q >= 1 ? 0 : haut * pow(1 - pow(q, 1.75), 1.25) * (1 + .07 * sin(a * 3 + g + q * 4) * q) * (1 - .1 * sin(a - g * penche) * q);
    const pos = (a, q) => [cos(a) * q * R(a), H(a, q), sin(a) * q * R(a)];
    const normale = (a, q) => { const e = .04, p = pos(a, q), d = pos(a + e, q), c = pos(a, q + e), U = new THREE.Vector3(d[0] - p[0], d[1] - p[1], d[2] - p[2]), V = new THREE.Vector3(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (q < .05) return new THREE.Vector3(0, 1, 0); U.cross(V).normalize(); if (U.y < 0) U.negate(); return U; };
    return { R, H, pos, normale };
  }
  // Le corps du tas, sous les feuilles
  function dome(t, F, na, nq, couleur, o = {}) {
    for (let i = 0; i < na; i++) for (let j = 0; j < nq; j++) {
      const a0 = i / na * TOUR, a1 = (i + 1) / na * TOUR, q0 = j / nq, q1 = (j + 1) / nq, S = [[a0, q0], [a1, q0], [a1, q1], [a0, q1]].map(([a, q]) => { const p = F.pos(a, q), n = F.normale(a, min(q, .97)); return [p, [n.x, n.y, n.z], couleur(p, a, q)]; });
      const face = (A, B, C) => t.tri(A[0], B[0], C[0], A[1], B[1], C[1], A[2], B[2], C[2], o); if (j) face(S[0], S[1], S[2]); face(S[0], S[2], S[3]);
    }
  }
  const MB = new THREE.Matrix4(), MQ = new THREE.Quaternion(), MQ2 = new THREE.Quaternion(), MV = new THREE.Vector3(), MS = new THREE.Vector3(), AZ = new THREE.Vector3(0, 0, 1);
  // Matrice d'une feuille posée en p, face tournée vers n, inclinée au hasard
  function poser(p, n, tour, incline, taille, h) { MQ.setFromUnitVectors(AZ, n); MQ.multiply(MQ2.setFromEuler(new THREE.Euler((h() - .5) * incline, (h() - .5) * incline, tour))); return MB.compose(MV.set(...p), MQ, MS.set(taille, taille, taille)); }

  // Pièces plantées dans les tas : elles donnent l'échelle et se voient de loin
  const { rod, box, cyl, round } = Cars;
  const incliner = (L, z, x, dx, dy, dz) => L.map(([g, c, o]) => [(Array.isArray(g) ? g : [g]).map(q => q.rotateZ(z).rotateX(x).translate(dx, dy, dz)), c, o]);
  function rateau(k = 1) {
    const dents = []; for (let i = -4; i <= 4; i++) dents.push(rod([0, 1.3 * k, 0], [-.02, 1.66 * k, i * .055 * k], .008), rod([-.02, 1.66 * k, i * .055 * k], [-.11, 1.7 * k, i * .058 * k], .008));
    return [[[rod([0, -.2, 0], [0, 1.32 * k, 0], .02)], '#c98f4c'], [dents, '#d6402b', { rough: .4, em: .12 }], [[rod([0, 1.56 * k, -.17 * k], [0, 1.56 * k, .17 * k], .012), rod([0, 1.22 * k, 0], [0, 1.36 * k, 0], .032)], '#b8bec4', { rough: .35, metal: .7 }], [[rod([0, .9 * k, 0], [0, 1.12 * k, 0], .026)], '#2f7fd0', { rough: .6 }]];
  }
  function fourche(k = 1) {
    const d = []; for (const z of [-.12, 0, .12]) d.push(rod([0, 1.38 * k, z * k], [.02, 1.74 * k, z * k], .011)); d.push(rod([0, 1.38 * k, -.12 * k], [0, 1.38 * k, .12 * k], .014));
    return [[[rod([0, -.2, 0], [0, 1.38 * k, 0], .021)], '#b9793e'], [d, '#aab2ba', { rough: .32, metal: .8 }], [[rod([0, 1.22 * k, 0], [0, 1.38 * k, 0], .03)], '#e0402c', { em: .1 }]];
  }
  function pelle(k = 1) {
    const f = new THREE.BoxGeometry(.03, .42, .4, 1, 4, 4).translate(0, 1.42, 0), p = f.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - .5 * pow(p.getZ(i), 2) * 2 - .3 * pow(p.getY(i) - 1.42, 2)); f.scale(k, k, k);
    return [[[rod([0, -.2, 0], [0, 1.24 * k, 0], .02)], '#d9a05a'], [[f], '#e2261c', { rough: .35, em: .14 }], [[rod([0, 1.1 * k, 0], [0, 1.3 * k, 0], .034)], '#20242a']];
  }

  /* Tas de feuilles, de pétales ou d'herbe coupée */
  const GENRES = {
    feuilles: { formes: ['erable', 'erable', 'chene'], taille: [.13, .22], n: [840, 330, 150], sol: .2, incline: 1.7, outil: rateau },
    petales: { formes: ['petale'], taille: [.1, .17], n: [900, 380, 130], sol: .72, incline: 1.2, outil: null },
    herbe: { formes: ['brin'], taille: [.17, .32], n: [1500, 560, 170], sol: .3, incline: 2.1, outil: fourche },
  };
  function tasVegetal(o) {
    const { r, haut, niveau: k, graine } = o, G = GENRES[o.peau], T = TEINTES[o.peau].map(lin), h = Sim.rng(graine * 97 + 11), t = Toile(), F = profilTas(r, haut * .93, graine), em = o.em;
    const teinte = () => { const c = T[floor(h() * T.length)].clone().multiplyScalar(.8 + h() * .36); return c; };
    dome(t, F, [30, 18, 11][k], [9, 6, 4][k], (p, a, q) => { const c = T[floor(abs(bruit(p[0] * 9, p[1] * 11, p[2] * 9, graine)) * 97) % T.length].clone(); return c.multiplyScalar(melange(G.sol * 1.3, G.sol * .55, q)); }, { rough: .95, em });
    const N = floor(G.n[k] * borne(r * r / 2.2, .7, 2)), gros = [1, 1.45, o.peau === 'feuilles' ? 1.85 : 2.3][k];
    for (let i = 0; i < N; i++) {
      const a = i * 2.39996 + h() * .5, q = sqrt((i + .5) / N) * .99, p = F.pos(a, q), n = F.normale(a, q), s = melange(...G.taille, h()) * gros; p[1] += s * (.05 + h() * .16);
      feuille(t, poser(p, n, h() * TOUR, G.incline * (.4 + h() * .6), s, h), G.formes[floor(h() * G.formes.length)], o.peau === 'feuilles' ? min(k, 1) : k, teinte(), { courbe: (h() - .25) * .9, pli: h() * .35, dessus: n, em, wind: q > .3 && h() < .16 ? .012 : 0 });
    }
    // feuilles tombées autour : le bord du tas n'est jamais net
    for (let i = 0; i < N * [.2, .16, .1][k]; i++) { const a = h() * TOUR, q = 1 + pow(h(), 2) * .3, R = F.R(a) * q, s = melange(...G.taille, h()) * melange(1, gros, .6); feuille(t, poser([cos(a) * R, .02 + s * .06, sin(a) * R], new THREE.Vector3(0, 1, 0), h() * TOUR, .5, s, h), G.formes[floor(h() * G.formes.length)], max(1, k), teinte(), { courbe: h() * .4, dessus: new THREE.Vector3(0, 1, 0), em }); }
    // quelques-unes que le vent soulève
    if (k < 2) for (let i = 0; i < 9; i++) { const a = h() * TOUR, q = .3 + h() * .9, s = melange(...G.taille, h()) * gros; feuille(t, poser([cos(a) * q * r, haut * (.75 + h() * .55), sin(a) * q * r], new THREE.Vector3(h() - .5, .7, h() - .5).normalize(), h() * TOUR, 2, s, h), G.formes[0], max(k, 1), teinte(), { courbe: .5, em, wind: .16 + h() * .2 }); }
    if (o.outil && G.outil) t.peindre(incliner(G.outil(), -.24, .16, r * .12, haut * .62, -r * .2));
    if (o.peau === 'petales' && k < 2) t.peindre([[rameau(r, haut, h), '#5a3d38'], [boutons(r, haut, h, k), '#ffb0cc', { rough: .7, em }]]);
    if (o.peau === 'herbe' && k < 2) { const P = [], C = []; for (let i = 0; i < 26; i++) { const a = h() * TOUR, q = .2 + h() * .7, p = F.pos(a, q), n = F.normale(a, q), m = poser([p[0] + n.x * .06, p[1] + n.y * .06, p[2] + n.z * .06], n, h() * 6, .5, 1, h).clone(); for (let j = 0; j < 7; j++) P.push(new THREE.CircleGeometry(.028, 5).scale(.62, 1.2, 1).translate(0, .042, 0).rotateZ(j / 7 * TOUR).applyMatrix4(m)); C.push(new THREE.SphereGeometry(.02, 6, 4).applyMatrix4(m)); } t.peindre([[P, '#fdfdf6', { em }], [C, '#ffc62e', { em }]]); }
    return t.fin();
  }
  // Une branche de cerisier tombée sur le tas
  const NOEUDS = [[-.72, .2, .34], [-.34, .84, .2], [.08, 1.14, .02], [.44, 1.2, -.2], [.7, 1.36, -.36], [.3, 1.5, .24], [-.12, 1.42, -.32]];
  function rameau(r, haut) { const P = NOEUDS.map(q => [q[0] * r, q[1] * haut, q[2] * r]), L = [[0, 1, .026], [1, 2, .022], [2, 3, .018], [3, 4, .012], [2, 5, .012], [1, 6, .012]]; return L.map(([a, b, e]) => rod(P[a], P[b], e)); }
  function boutons(r, haut, h, k) { const L = []; for (const q of NOEUDS.slice(2)) for (let i = 0; i < [14, 6][k]; i++) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(h() * 6, h() * 6, 0)).setPosition(q[0] * r + (h() - .5) * .22, q[1] * haut + (h() - .5) * .18, q[2] * r + (h() - .5) * .22); for (let j = 0; j < 5; j++) L.push(new THREE.CircleGeometry(.032, 4).scale(.8, 1.1, 1).translate(0, .034, 0).rotateX(.5).rotateZ(j / 5 * TOUR).applyMatrix4(m)); } return L; }

  /* ---------- neige ---------- */
  let clarte = 1; // la nuit, la neige est assombrie : les phares la brûleraient
  const NEIGE = { rough: .6, neige: 1 };
  // Boule ou bloc déformé : relief doux, facettes si `dur`
  function bloc(r, det, g, ampli = .16, sx = 1, sy = 1, sz = 1, traces = 0) {
    const q = new THREE.IcosahedronGeometry(r, det), p = q.attributes.position; for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r; let k = 1 + ampli * bruit(x * 1.6, y * 1.6, z * 1.6, g) + ampli * .25 * bruit(x * 6, y * 6, z * 6, g * 3);
      if (traces) { const u = x * .86 + z * .5, v = y; k += traces * (abs(sin(u * 9 + sin(v * 3 + g) * .7)) - .5) * (1 - abs(u) * .5); } // sillons laissés en roulant la boule
      p.setXYZ(i, x * r * k * sx, y * r * k * sy, z * r * k * sz);
    } return q;
  }
  function congere(o) {
    const { r, haut, niveau: k, graine } = o, t = Toile(), h = Sim.rng(graine * 71 + 5), F = profilTas(r, haut * .95, graine, 1), blanc = lin('#f4f8ff'), ombre = lin('#8fb0e0'), em = o.em;
    const pos0 = F.pos; F.pos = (a, q) => { const p = pos0(a, q), c = 1 - q; p[0] += p[1] * .22 * c; p[1] *= 1 + .1 * bruit(p[0] * 3, 0, p[2] * 3, graine) + .035 * sin(p[0] * 11 + p[2] * 4 + sin(p[2] * 6)) * (1 - c * .5); return p; };
    dome(t, F, [40, 24, 13][k], [14, 8, 4][k], (p, a, q) => ombre.clone().lerp(blanc, borne(.25 + p[1] / haut * 1.15 + .12 * sin(p[0] * 11 + p[2] * 4), 0, 1)).multiplyScalar(clarte), { rough: .55, em });
    const L = [], M = []; for (let i = 0; i < [22, 10, 5][k]; i++) { const a = h() * TOUR, q = .62 + h() * .42, p = F.pos(a, min(q, .98)), s = .07 + h() * .13; (i % 3 ? L : M).push(bloc(s, k ? 0 : 1, i, .3, 1.1, .8, 1).translate(p[0] * max(1, q), p[1] + s * .3, p[2] * max(1, q))); }
    t.peindre([[L, '#ffffff', { ...NEIGE, em }], [M, '#c4d8f4', { ...NEIGE, em }]], .4);
    if (!k) { const E = []; for (let i = 0; i < 46; i++) { const a = h() * TOUR, q = h() * .9, p = F.pos(a, q); E.push(new THREE.TetrahedronGeometry(.009).translate(p[0], p[1] + .006, p[2])); } t.peindre([[E, '#ffffff', { em: 1.6 }]]); }
    if (o.outil !== false) t.peindre(incliner(pelle(), .2, -.2, -r * .05, haut * .55, r * .18));
    // jalon orange et blanc : une congère blanche sur la neige doit se voir de loin
    const J = [], B = []; for (let i = 0; i < 6; i++) (i % 2 ? B : J).push(cyl(.026, .16, 0, 0, 0, 8).rotateX(PI / 2).translate(0, .08 + i * .16, 0)); t.peindre(incliner([[J, '#ff6a10', { em: .5, rough: .5 }], [B, '#ffffff', { em: .3, rough: .5 }]], -.12, -.1, -r * .3, haut * .72, -r * .34));
    return t.fin();
  }

  /* ---------- foin ---------- */
  function botte(t, M, k, h, l = .82, e = .4, w = .46, em = 0) {
    const n = [6, 3, 1][k], g = new THREE.BoxGeometry(l, e, w, n * 2, n, n), p = g.attributes.position; if (k < 2) for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), c = 1 - .07 * pow(abs(x) / l * 2, 6) - .035 * (abs(abs(x) - l * .24) < l * .06 ? 1 : 0), b = 1 + .05 * bruit(x * 8, y * 9, z * 9, h() * .01); p.setXYZ(i, x * b, y * c * b, z * c * b); }
    const L = [[[g.applyMatrix4(M)], '#c08f38', { rough: .95, em }]], fic = [-1, 1].map(s => new THREE.BoxGeometry(.018, e * 1.015, w * 1.015).translate(s * l * .24, 0, 0).applyMatrix4(M)); L.push([fic, '#e2571c', { rough: .7, em }]); t.peindre(L, .5);
    const T = TEINTES.foin.map(lin), N = [430, 110, 22][k], q = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) { // brins qui dépassent des six faces
      const f = floor(h() * 6), s = f % 2 ? 1 : -1, a = floor(f / 2); q.set((h() - .5) * l, (h() - .5) * e, (h() - .5) * w); d.set(0, 0, 0); if (a === 0) { q.x = s * l / 2; d.x = s; } else if (a === 1) { q.y = s * e / 2; d.y = s; } else { q.z = s * w / 2; d.z = s; }
      MQ.setFromUnitVectors(AZ, d); MQ.multiply(MQ2.setFromEuler(new THREE.Euler((h() - .5) * 1.5, (h() - .5) * 1.5, h() * TOUR))); const v = [.11, .17, .26][k] * (.6 + h() * .7); m.compose(q, MQ, MS.set(v * [1, 1.3, 2][k], v, v)).premultiply(M); feuille(t, m, 'brin', min(2, k + 1), T[floor(h() * 6)], { courbe: .3, pli: 0, em, dessus: d.clone().transformDirection(M) });
    }
  }
  const bottesDe = (r, haut) => { const e = haut / 2.12, l = r * .98, w = r * .56, y = e * .5, L = [[0, y, -w * .56, .04], [.02, y, w * .56, -.06], [-r * .7, y, 0, PI / 2 + .1], [r * .7, y, .03, PI / 2 - .08], [-.08, e * 1.52, -.05, .5], [r * .36, e * 1.4, r * .26, -1.0]]; return { e: e * .98, l, w, L }; };
  function foin(o) {
    const { r, haut, niveau: k, graine, em } = o, t = Toile(), h = Sim.rng(graine * 53 + 3), { e, l, w, L } = bottesDe(r, haut); for (const [x, y, z, a] of L) botte(t, new THREE.Matrix4().makeRotationY(a + (h() - .5) * .12).setPosition(x, y, z), k, h, l, e, w, o.em);
    const T = TEINTES.foin.map(lin); for (let i = 0; i < [260, 90, 20][k]; i++) { const a = h() * TOUR, R = r * (.72 + pow(h(), 1.6) * .55), s = .16 + h() * .16; feuille(t, poser([cos(a) * R, .02 + h() * .06 * max(0, 1.4 - R / r), sin(a) * R], new THREE.Vector3(0, 1, 0), h() * TOUR, .5, s * (k ? 1.6 : 1), h), 'brin', max(1, k), T[floor(h() * 6)], { courbe: .3, em }); }
    if (o.outil) t.peindre(incliner(fourche(.8), .3, .1, -r * .12, haut * .6, r * .05)); return t.fin();
  }

  /* ---------- cartons et sacs ---------- */
  const CARTON = ['#c99a62', '#b98850', '#d6ab74', '#a87a48'];
  function carton(l, e, w, k, c, em = 0, ouvert = true) { // centré ; quatre rabats, ruban adhésif, flèches imprimées
    const dedans = lin(c).multiplyScalar(.5).convertLinearToSRGB(), coul = '#' + dedans.getHexString(), L = [], ep = .012, rab = [], enc = [];
    if (k > 1) return [[[box(l, e, w, 0, 0, 0)], c, { rough: .9, em }], [[box(l * 1.01, e * 1.01, .06, 0, 0, 0)], '#efe3c4', { em: em * 2 }]];
    L.push([[box(l, e, ep, 0, 0, w / 2), box(l, e, ep, 0, 0, -w / 2), box(ep, e, w, l / 2, 0, 0), box(ep, e, w, -l / 2, 0, 0), box(l, ep, w, 0, -e / 2, 0)], c, { rough: .92, em }]);
    if (ouvert) { L.push([[box(l * .97, ep, w * .97, 0, e * .2, 0)], coul, { rough: 1 }]); for (const [s, a] of [[1, 1.0], [-1, .5]]) { rab.push(box(l, ep, w * .48, 0, 0, w * .24 * s).rotateX(s * (a - .3)).translate(0, e / 2, w / 2 * s)); rab.push(box(l * .4, ep, w, l * .2 * s, 0, 0).rotateZ(-s * a).translate(l / 2 * s, e / 2, 0)); } L.push([rab, c, { rough: .92, em }]); }
    else L.push([[box(l, ep, w, 0, e / 2, 0)], c, { rough: .9, em }], [[box(l * 1.012, .004, .07, 0, e / 2 + ep / 2 + .002, 0), box(.004, e * .4, .07, l / 2 + .009, e * .3, 0), box(.004, e * .4, .07, -l / 2 - .009, e * .3, 0)], '#f2e6c6', { rough: .3, em: em * 3 }]);
    for (const s of [1, -1]) for (const x of [-.12, .12]) { const f = new THREE.Shape(); f.moveTo(-.02, -.09); f.lineTo(.02, -.09); f.lineTo(.02, .01); f.lineTo(.055, .01); f.lineTo(0, .085); f.lineTo(-.055, .01); f.lineTo(-.02, .01); const q = new THREE.ShapeGeometry(f).scale(l * 1.6, l * 1.6, 1).translate(x * l * 1.7 + l * .16, 0, w / 2 + .009); if (s < 0) q.rotateY(PI); enc.push(q); }
    if (!k) for (const s of [1, -1]) { const q = [box(.003, .13, .2, s * (l / 2 + .009), -e * .16, w * .16)]; L.push([q, s > 0 ? '#e23b2c' : '#ffffff', { em: em * 2, rough: .5 }]); } L.push([enc, '#5a2f1c', { em }]); return L;
  }
  function sac(s, k, g) { // sac poubelle noué : plis qui montent vers le nœud
    const q = new THREE.SphereGeometry(s, [22, 12, 7][k], [16, 9, 5][k]), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / s, y = p.getY(i) / s, z = p.getZ(i) / s, a = Math.atan2(z, x), u = max(0, y), e = 1 + .09 * bruit(x * 2, y * 2, z * 2, g) + .07 * sin(a * 9 + g + y * 2) * (.25 + u) - .5 * pow(u, 2.4); p.setXYZ(i, x * e * s, (y < -.55 ? -.55 - (abs(y) - .55) * .25 : y * .95 + pow(u, 4) * .3) * s, z * e * s); }
    const n = [q, new THREE.ConeGeometry(s * .26, s * .34, k ? 5 : 9, 1, true).rotateX(PI).translate(0, s * 1.3, 0)]; return n;
  }
  const RANGS = [[-.36, 0, -.32, .62, .5, .5, .15, 0], [.36, 0, -.3, .56, .42, .48, -.2, 1], [-.02, 0, .4, .66, .46, .46, .06, 2], [.02, .5, -.16, .52, .4, .44, .5, 1], [-.44, .0, .32, .36, .34, .34, .8, 0], [.18, .46, .3, .4, .3, .34, -.5, 0]];
  const SACS = [[.62, .24, .34, '#20262c', 1], [-.7, .24, -.02, '#e8eef2', 2], [.08, .82, .02, '#2a3340', 3]];
  function cartons(o) {
    const { r, haut, niveau: k, graine } = o, t = Toile(), kh = haut / 1.12, em = o.em; RANGS.forEach(([x, y, z, l, e, w, a, f], i) => { const E = e * kh; t.peindre(carton(l * r, E, w * r, k, CARTON[(i + graine) % 4], em, f === 0).map(([g, c, q]) => [g.map(v => v.rotateY(a).translate(x * r, y * kh + E / 2, z * r)), c, q]), .5); });
    SACS.forEach(([x, y, z, c, g]) => { const s = .27 * r, [corps, noeud] = sac(s, k, g + graine); t.peindre([[[corps, noeud].map(q => q.translate(x * r, y * kh + (y > .5 ? .1 : -.06), z * r)), c, { rough: .22, em: c === '#e8eef2' ? em * 1.5 : em }]], .3); });
    if (o.saison === 'hiver') { const N = []; RANGS.forEach(([x, y, z, l, e, w, a, f]) => { if (f) N.push(bloc(.5, k ? 1 : 2, x * 9, .12, l * r * 1.02, .16, w * r * 1.02).rotateY(a).translate(x * r, (y + e) * kh + .03, z * r)); }); t.peindre([[N, '#f2f7ff', { ...NEIGE, em }]]); }
    return t.fin();
  }

  /* ---------- bonhomme de neige ---------- */
  // Repères du bonhomme à l'échelle 1 (2,3 m de haut, coiffé) : boule du bas, ventre, tête
  const B = { bas: [.6, .5], ventre: [.44, 1.2], tete: [.32, 1.76] };
  const VIFS = ['#e02a1e', '#1f6fe0', '#2fa85a', '#f2b01e', '#8a4bd8', '#ff5a1f'];
  const CHAPEAUX = { stade: 'casque', tokyo: 'casquette', touge: 'bonnet', canyon: 'paille', boue: 'paille' };
  // Coiffes : posées sur l'origine (sommet du crâne), visage vers -x
  function coiffe(type, k, coul) {
    const sg = [20, 12, 7][k], dm = (r, a, y = 0) => new THREE.SphereGeometry(r, sg, sg / 2 | 0, 0, TOUR, 0, a).translate(0, y, 0);
    if (type === 'casque') return [[[dm(.35, PI * .56, -.12).rotateZ(-.32)], coul, { rough: .18 }], [[new THREE.TorusGeometry(.351, .012, 6, sg * 2, PI).scale(1, 1, 4.4).translate(0, -.12, 0).rotateZ(-.32)], '#ffffff', { rough: .2, em: .1 }],
      [[new THREE.CylinderGeometry(.33, .36, .03, sg, 1, false, PI * 1.12, PI * .76).scale(1.35, 1, 1).rotateZ(-.2).translate(.02, .07, 0)], '#15181d', { rough: .3 }], [[-1, 1].map(s => cyl(.05, .03, 0, -.13, s * .345, 12)), '#c9ced4', { rough: .3, metal: .8 }]].map(q => [q[0].flat(), q[1], q[2]]);
    if (type === 'casquette') { const v = new THREE.CylinderGeometry(.27, .29, .022, sg, 1, false, PI, PI).scale(1.15, 1, .95).rotateZ(.14).translate(-.17, -.02, 0); return [[[dm(.315, PI * .5, -.03).scale(1.03, .92, 1.02)], coul, { rough: .8 }], [[v], '#1b2130', { rough: .7 }], [[new THREE.SphereGeometry(.03, 8, 6).translate(0, .27, 0), box(.012, .11, .15, -.3, .11, 0).rotateZ(-.12)], '#ffffff', { em: .1 }]]; }
    if (type === 'bonnet') { const c = [new THREE.TorusGeometry(.3, .062, [9, 6, 4][k], sg).rotateX(PI / 2).scale(1, 1.25, 1).translate(0, .02, 0)]; return [[[dm(.305, PI * .5, -.02).scale(1, 1.18, 1)], coul, { rough: .95 }], [[...c, new THREE.TorusGeometry(.262, .02, 5, sg).rotateX(PI / 2).translate(0, .16, 0)], '#fff4dc', { rough: .95 }], [[bloc(.1, k ? 1 : 2, 3, .3).translate(0, .42, 0)], '#fff4dc', { rough: 1 }]]; }
    // chapeau de paille, bord ondulé
    const w = new THREE.CylinderGeometry(.6, .28, .03, sg * 1.5 | 0, k ? 1 : 3), p = w.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = sqrt(x * x + z * z), a = Math.atan2(z, x); p.setY(i, p.getY(i) + (d > .3 ? .05 * sin(a * 3 + 1) + .05 * cos(a * 2) - .04 : 0)); }
    return [[[w, dm(.29, PI * .5, 0).scale(1, .95, 1)], '#e6bd62', { rough: .95, crease: .4 }], [[new THREE.CylinderGeometry(.297, .3, .075, sg, 1, true).translate(0, .06, 0)], coul, { rough: .8 }], k ? [[], '#c99a3c'] : [[.36, .46, .55].map(q => new THREE.TorusGeometry(q, .006, 4, 30).rotateX(PI / 2).translate(0, .012, 0)), '#b98a38']];
  }
  const charbon = (x, y, z, s, i) => new THREE.DodecahedronGeometry(s, 0).rotateX(i).rotateY(i * 1.7).translate(x, y, z);
  // La tête complète, sans coiffe, centrée sur l'origine. ahuri : sourcils levés, bouche ronde (il a vu la voiture)
  function tete(k, g) {
    const r = B.tete[0], y = [], bouche = [], face = (a, b, d = 1) => [-cos(a) * cos(b) * r * d, sin(b) * r * d, sin(a) * cos(b) * r * d];
    const s1 = [[bloc(r, [4, 2, 1][k], g, .035, 1, .97, 1, k ? 0 : .03)], '#f6f9ff', NEIGE]; for (const s of [-1, 1]) y.push(charbon(...face(s * .36, .26, 1.0), .052, s));
    const n = [7, 5, 0][k]; for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1; bouche.push(charbon(...face(u * .55 + .05, -.52 + .24 * u * u, 1.0), .024, i)); }
    const nez = new THREE.ConeGeometry(.062, .44, [12, 7, 5][k], k ? 1 : 6), p = nez.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + .22; p.setX(i, p.getX(i) * (1 + .1 * sin(v * 60)) + .16 * v * v); } nez.rotateZ(PI / 2 + .06).translate(-r - .17, .02, 0);
    const L = [s1, [[...y, ...bouche], '#15171b', { rough: .42 }], [[nez], '#ff7a14', { rough: .7, em: .12 }]]; if (k < 2) { L.push([[-1, 1].map(s => new THREE.SphereGeometry(.013, 6, 4).translate(...face(s * .36 + .06, .33, 1.17))), '#ffffff', { em: .9 }]); const A = face(-.52, .5, 1.04), C = face(-.2, .56, 1.05), D = face(.2, .68, 1.05), E = face(.52, .56, 1.04); L.push([[rod(A, C, .013), rod(D, E, .013)], '#4a3020']); L.push([[-1, 1].map(s => new THREE.SphereGeometry(.05, 8, 5).scale(.35, .7, 1).rotateY(s * .75).translate(...face(s * .72, -.12, .985))), '#ffb3b0', { rough: .8 }]); }
    return L;
  }
  function bras(s, k) { // branche fourchue, moufle au bout ; épaule à l'origine
    const L = [rod([0, 0, 0], [-.08, .16, s * .34], .026), rod([-.08, .16, s * .34], [-.1, .44, s * .6], .02)]; if (k < 2) L.push(rod([-.08, .16, s * .34], [.02, .2, s * .56], .012), rod([-.1, .44, s * .6], [-.02, .62, s * .62], .012), rod([-.1, .44, s * .6], [-.16, .6, s * .74], .012), rod([-.095, .34, s * .5], [-.2, .42, s * .54], .01)); return L;
  }
  const moufle = (s, k) => [ballon(.085, .11, .075, -.1, .5, s * .62, k), ballon(.035, .06, .035, -.17, .49, s * .56, k)], ballon = (a, b, c, x, y, z, k = 0) => new THREE.SphereGeometry(1, [14, 8, 6][k], [10, 6, 4][k]).scale(a, b, c).translate(x, y, z);
  function echarpe(k, libre) { // autour du cou ; libre : déroulée, pour l'envol
    const sg = [24, 14, 8][k], pan = (x, z, a, l) => { const g = new THREE.BoxGeometry(.035, l, .15, 1, [8, 4, 1][k], 1).translate(0, -l / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = -p.getY(i) / l; p.setX(i, p.getX(i) + .05 * sin(v * 7 + a) - .1 * v); } return g.rotateX(a).translate(x, 0, z); }, raies = [], fr = [];
    if (libre) { const g = new THREE.BoxGeometry(1.35, .03, .17, 26, 1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + .13 * sin(x * 6)); p.setZ(i, p.getZ(i) + .06 * sin(x * 4 + 1)); } const L = [[[g], '#ffffff', { tint: 1, rough: .95, wind: .03 }]]; for (const x of [-.56, -.4, .4, .56]) raies.push(box(.05, .036, .175, x, .13 * sin(x * 6), .06 * sin(x * 4 + 1))); L.push([raies, '#fff4dc', { rough: .95, wind: .03 }]); return L; }
    const c = new THREE.TorusGeometry(.3, .085, [9, 6, 4][k], sg).rotateX(PI / 2).scale(1, 1.05, 1), L = [[[c, pan(-.3, .14, .16, .56), pan(-.27, .23, -.1, .42)], '#ffffff', { tint: 1, rough: .95 }]];
    if (k < 2) { for (const [x, z, a, l] of [[-.3, .14, .16, .56], [-.27, .23, -.1, .42]]) { for (const v of [.55, .8]) { const xx = x + .05 * sin(v * 7 + a) - .1 * v; raies.push(box(.042, .05, .156, 0, -l * v, 0).rotateX(a).translate(xx, 0, z)); } for (let i = 0; i < 5; i++) fr.push(box(.02, .07, .014, x + .05 * sin(7 + a) - .1 - (x) * 0, 0, 0).translate(0, -l - .03, (i - 2) * .034).rotateX(a).translate(0, 0, z)); } L.push([[...raies, ...fr], '#fff4dc', { rough: .95 }]); } return L;
  }
  const deplacer = (L, x, y, z, k = 1) => L.map(([g, c, o]) => [(Array.isArray(g) ? g : [g]).map(q => q.scale(k, k, k).translate(x, y, z)), c, o]);
  function neige(o) {
    const { niveau: k, graine: g, monde } = o, t = Toile(), em = o.em, lum = L => L.map(([a, c, q = {}]) => [a, c, { ...q, em: max(q.em || 0, em * .7) }]), c = coul(o), ombre = '#dbe7fa';
    t.peindre(lum([[[bloc(B.bas[0], [5, 3, 1][k], g, .06, 1.32, .92, 1.32, k ? 0 : .045).translate(0, B.bas[1], 0)], '#eef4ff', NEIGE], [[bloc(B.ventre[0], [5, 2, 1][k], g + 2, .05, 1.27, .97, 1.3, k ? 0 : .04).translate(.02, B.ventre[1], .02)], '#f3f7ff', NEIGE]]), .3);
    t.peindre(deplacer(lum(tete(k, g)), 0, B.tete[1], 0), .3); t.peindre(deplacer(lum(coiffe(CHAPEAUX[monde] || 'bonnet', k, c)), .03, B.tete[1] + .27, 0));
    t.peindre(deplacer(lum(echarpe(k)), -.04, 1.485, 0, 1.12).map(([a, q, w]) => [a, w.tint ? VIFS[(g + 2) % 6] : q, { ...w, tint: 0 }]));
    const P = [charbon(-.52, 1.32, .0, .044, 1), charbon(-.565, 1.14, .01, .044, 2)]; if (k < 2) P.push(charbon(-.735, .72, 0, .046, 3)); t.peindre([[P, '#15171b', { rough: .45 }]]);
    for (const s of [-1, 1]) { t.peindre([[bras(s, k).map(q => q.translate(0, 1.28, s * .5)), '#5a3a22', { em }], [moufle(s, k).map(q => q.translate(0, 1.28, s * .5)), c, { rough: .95, em }]]); }
    // talus de neige large comme le contact réel, blocs au bord
    { const R = o.r / o.k, F = profilTas(R, .34, g), L = [], q = Sim.rng(g + 3), bl = lin('#ffffff'), om = lin('#b3c8ea'); dome(t, F, [30, 18, 10][k], [6, 4, 2][k], p => om.clone().lerp(bl, borne(p[1] / .2, 0, 1)).multiplyScalar(clarte), { rough: .6, em }); for (let i = 0; i < [18, 9, 4][k]; i++) { const a = q() * TOUR, d = R * (.7 + q() * .26), s = .07 + q() * .13; L.push(bloc(s, k ? 0 : 1, i, .3, 1.2, .8, 1).translate(cos(a) * d, .06 + s * .4, sin(a) * d)); } t.peindre([[L, '#ffffff', { ...NEIGE, em }]], .4); }
    // couronne de neige grattée au pied, et brindilles ramassées en roulant
    const pied = [], br = []; const h = Sim.rng(g + 40); for (let i = 0; i < [14, 8, 4][k]; i++) { const a = i / [14, 8, 4][k] * TOUR + h() * .3, s = .1 + h() * .11; pied.push(bloc(s, k ? 0 : 1, i, .25, 1.2, .7, 1.2).translate(cos(a) * .74, s * .3 + .12, sin(a) * .74)); } if (!k) for (let i = 0; i < 7; i++) { const a = h() * TOUR, b = (h() - .3) * 1.2, u = [cos(a) * cos(b), sin(b) * .93, sin(a) * cos(b)], q = v => [u[0] * v * 1.32, u[1] * v + .5, u[2] * v * 1.32]; const A = q(.6), C = q(.63); C[1] += .06; br.push(rod(A, C, .006)); } t.peindre([[pied, ombre, { ...NEIGE, em }], [br, '#6a4a2c']], .3);
    return t.fin();
  }

  /* ---------- épouvantail ---------- */
  const PAILLE = ['#e6c25c', '#f0d47c', '#c99a3c'];
  function gerbe(x, y, z, dir, n, l, h) { const L = [[], [], []], d = new THREE.Vector3(...dir).normalize(); for (let i = 0; i < n; i++) { const v = d.clone().add(new THREE.Vector3(h() - .5, h() - .5, h() - .5).multiplyScalar(.95)).normalize().multiplyScalar(l * (.6 + h() * .6)), o = [(h() - .5) * .1, (h() - .5) * .1, (h() - .5) * .1]; L[i % 3].push(rod([x + o[0], y + o[1], z + o[2]], [x + v.x, y + v.y, z + v.z], .008)); } return L.map((g, i) => [g, PAILLE[i], { rough: .95 }]); }
  function torse(k, c, h) { // chemise à carreaux bourrée de paille, centrée sur le ventre
    const g = new THREE.CylinderGeometry(.24, .33, .74, [18, 12, 7][k], k > 1 ? 1 : 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + .07 * bruit(x * 7, y * 7, z * 7, 2) + .1 * cos(y * 4); p.setXYZ(i, x * q * .82, y, z * q * 1.15); }
    const L = [[[g], c, { rough: .95 }]], R = [], V = []; if (k < 2) { for (const y of [-.26, -.08, .1, .26]) R.push(new THREE.CylinderGeometry(.24 + (.37 - y) * .122 + .018, .24 + (.4 - y) * .122 + .018, .045, 18, 1, true).scale(.82 * (1 + .1 * cos(y * 4)), 1, 1.15 * (1 + .1 * cos(y * 4))).translate(0, y, 0)); for (let i = 0; i < 9; i++) { const a = i / 9 * TOUR + .2, q = y => { const d = (.24 + (.37 - y) * .122 + .012) * (1 + .1 * cos(y * 4)); return [cos(a) * d * .82, y, sin(a) * d * 1.15]; }; for (const [u, v] of [[-.36, -.1], [-.1, .12], [.12, .36]]) R.push(rod(q(u), q(v), .017)); } L.push([R, '#2a2430', { rough: .95 }]); V.push(box(.012, .14, .15, -.3, -.12, .13), box(.012, .1, .1, -.29, .12, -.12)); L.push([V, '#e8b23a', { rough: .95 }]); L.push([[box(.03, .05, .2, 0, 0, 0)].map(q => q.translate(-.03, -.35, 0)), '#6a4326']); }
    return L;
  }
  function teteSac(k, h) { // sac de jute cousu : grand sourire, un œil bouton et une croix
    const s = .27, g = bloc(s, [4, 2, 1][k], 5, .05, .95, 1.05, 1), L = [[[g], '#d9b98a', { rough: 1 }]], F = (a, b, d = 1.02) => [-cos(a) * cos(b) * s * d, sin(b) * s * 1.05 * d, sin(a) * cos(b) * s * d], N = [], j = [];
    N.push(ballon(.02, .05, .05, ...F(-.38, .22, 1.0), k)); if (k < 2) { N.push(rod(F(.24, .36, 1.03), F(.52, .08, 1.03), .012), rod(F(.24, .08, 1.03), F(.52, .36, 1.03), .012)); let av = null; const n = 9; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, q = F(u * .72, -.5 + .3 * u * u, 1.03); if (av) N.push(rod(av, q, .009)); if (i && i < n) { const A = F(u * .72, -.42 + .3 * u * u, 1.04), C = F(u * .72, -.58 + .3 * u * u, 1.04); N.push(rod(A, C, .007)); } av = q; } j.push(-1, 1); }
    L.push([N, '#2a1c16', { rough: .6 }]); L.push([[new THREE.ConeGeometry(.045, .1, 3).rotateZ(PI / 2).translate(-s - .03, -.01, 0)], '#e2571c', { rough: .9 }]); if (j.length) L.push([j.map(v => ballon(.014, .04, .055, ...F(v * .75, -.1, 1), k)), '#e88a70', { rough: 1 }]); L.push([[new THREE.CylinderGeometry(.13, .2, .1, [14, 9, 6][k], 1, true).translate(0, -s - .01, 0), new THREE.TorusGeometry(.14, .02, 5, [16, 10, 6][k]).rotateX(PI / 2).translate(0, -s + .02, 0)], '#b98a52', { rough: 1 }]); return L;
  }
  function manche(s, k, c, h) { const g = new THREE.CylinderGeometry(.095, .12, .5, [12, 8, 5][k], 1).rotateX(PI / 2).translate(0, 0, s * .25); return [[[g], c, { rough: .95 }], ...(k < 2 ? [[[new THREE.CylinderGeometry(.115, .115, .04, 12, 1, true).rotateX(PI / 2).translate(0, 0, s * .14), new THREE.CylinderGeometry(.106, .106, .04, 12, 1, true).rotateX(PI / 2).translate(0, 0, s * .34)], '#2a2430', { rough: .95 }]] : []), ...gerbe(0, 0, s * .48, [0, -.25, s], [26, 12, 5][k], .24, h)]; }
  function corbeau(k) { const ai = s => { const g = ballon(.13, .025, .06, .03, .01, s * .065, k); return g.rotateX(s * -.5); }; return [[[ballon(.13, .075, .07, 0, 0, 0, k), ballon(.055, .055, .05, -.13, .07, 0, k), ai(1), ai(-1), box(.14, .015, .07, .17, -.01, 0)], '#1a1d28', { rough: .4 }], [[new THREE.ConeGeometry(.02, .08, 6).rotateZ(PI / 2).translate(-.21, .065, 0), rod([0, -.06, .03], [0, -.13, .03], .007), rod([0, -.06, -.03], [0, -.13, -.03], .007)], '#f0a020'], [[-1, 1].map(s => ballon(.012, .012, .008, -.155, .085, s * .042, 2)), '#ffffff', { em: .6 }]]; }
  const pantalon = k => { const L = [new THREE.CylinderGeometry(.27, .23, .24, [16, 10, 6][k]).scale(.8, 1, 1.1)]; for (const s of [-1, 1]) L.push(new THREE.CylinderGeometry(.14, .125, .52, [12, 8, 5][k]).rotateX(s * -.14).translate(0, -.34, s * .16)); return [[L, '#3f64a0', { rough: .95 }], ...(k < 2 ? [[[box(.01, .13, .13, -.145, -.36, .18)], '#d8493a', { rough: .95 }]] : [])]; };
  function epouvantail(o) {
    const { niveau: k, graine: g } = o, t = Toile(), h = Sim.rng(g + 9), c = coul(o), em = o.em, lum = L => L.map(([a, q, w = {}]) => [a, q, { ...w, em: max(w.em || 0, em) }]), met = (L, x, y, z) => t.peindre(deplacer(lum(L), x, y, z), .45);
    met([[[rod([.06, 0, 0], [.06, 1.75, 0], .04), rod([.05, 1.42, -.86], [.05, 1.42, .86], .03)], '#7a5230']], 0, 0, 0); met(pantalon(k), 0, .72, 0); met(torse(k, c, h), 0, 1.16, 0); for (const s of [-1, 1]) { met(manche(s, k, c, h), 0, 1.42, s * .24); met(gerbe(0, 0, 0, [-.1, -1, 0], [22, 10, 4][k], .2, h), 0, .14, s * .23); }
    met(teteSac(k, h), 0, 1.82, 0); met(coiffe('paille', k, VIFS[(g + 1) % 6]), 0, 2.03, 0); met(gerbe(0, 0, 0, [0, -1, 0], [20, 10, 0][k], .16, h), -.02, 1.56, 0);
    if (k < 2) met(corbeau(k), .05, 1.56, .72); // il monte la garde sur le bras
    // litière de paille, large comme le contact réel
    const R = o.r / o.k, F = profilTas(R, .36, g), T = TEINTES.foin.map(lin); dome(t, F, [28, 16, 10][k], [6, 4, 2][k], (p, a, q) => T[floor(abs(bruit(p[0] * 8, p[1], p[2] * 8)) * 91) % 6].clone().multiplyScalar(.75 - q * .3), { rough: 1, em });
    for (let i = 0; i < [520, 190, 60][k]; i++) { const a = i * 2.39996 + h(), q = sqrt((i + .5) / [520, 190, 60][k]) * 1.08, p = F.pos(a, min(q, .99)), n = F.normale(a, min(q, .95)); p[0] *= max(1, q); p[1] += .02; p[2] *= max(1, q); feuille(t, poser(p, n, h() * TOUR, 1.3, [.2, .28, .42][k] * (.6 + h() * .7), h), 'brin', min(2, k + 1), T[floor(h() * 6)], { courbe: .3, pli: 0, em, dessus: n }); }
    return t.fin();
  }

  /* ---------- bonhomme gonflable ---------- */
  const DANSE = y => .2 * pow(max(0, y - .3) / 1.9, 1.5);
  function tube(k, a = 1) { // tuyau de toile, de y = .3 à 2,02 : bourrelets et coutures
    const g = new THREE.CylinderGeometry(.27, .27, 1.62, [22, 14, 8][k], [22, 10, 5][k], true).translate(0, 1.13, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + .06 * abs(sin((y - .3) * 7.8)) - .1 * borne((.5 - y) * 4, 0, 1); p.setXYZ(i, x * q, y, z * q); } return g;
  }
  function gonflable(o) {
    const { niveau: k, graine: g } = o, t = Toile(), c = coul(o), em = max(.16, o.em * 1.6), corps = tube(k), D = new THREE.SphereGeometry(.275, [22, 14, 8][k], 6, 0, TOUR, 0, PI / 2).scale(1, .8, 1).translate(0, 1.94, 0), clair = '#ffe14a';
    // couleurs par bandes, et souplesse qui grandit avec la hauteur (posée sommet par sommet)
    const S = [], ajoute = (L, b = 0) => { const q = Decor.tint(L, .3), P = q.attributes.position, W = q.attributes.wind; for (let i = 0; i < W.count; i++) W.array[i] = DANSE(P.getY(i)); S.push(q); };
    ajoute([[[corps, D], c, { rough: .38, em }]]);
    if (k < 2) { ajoute([[[.72, 1.1].map(y => new THREE.CylinderGeometry(.3, .3, .13, 20, 2, true).translate(0, y, 0)), clair, { rough: .38, em }]]); }
    const f = (a, y, d = .3) => [-cos(a) * d, y, sin(a) * d], yeux = [], pup = [], dents = [], b = [];
    for (const s of [-1, 1]) { yeux.push(ballon(.06, .105, .085, ...f(s * .42, 1.8, .255), k)); pup.push(ballon(.03, .05, .036, ...f(s * .36, 1.79 + s * .02, .305), k)); } b.push(ballon(.05, .1, .15, ...f(0, 1.5, .262), k)); dents.push(box(.03, .03, .16, -.305, 1.565, 0));
    ajoute([[yeux, '#ffffff', { rough: .3, em: .35 }], [pup, '#12141a', { rough: .2 }], [b, '#7a1020', { rough: .5 }], [dents, '#ffffff', { em: .3 }]]);
    // cheveux en rubans et bras qui battent
    const r1 = []; for (let i = 0; i < [11, 7, 4][k]; i++) { const a = i / [11, 7, 4][k] * TOUR; r1.push(box(.02, .3, .05, 0, .15, 0).rotateZ(-.6 - .3 * sin(i * 3)).rotateY(a).translate(cos(a) * .07, 2.13, -sin(a) * .07)); } ajoute([[r1, clair, { em, rough: .5 }]]);
    for (const s of [-1, 1]) { const L = []; { const c = new THREE.CatmullRomCurve3([[0, 1.3, .2], [-.02, 1.27, .46], [-.06, 1.5, .62 + s * .05], [.02, 1.72, .74], [.0, 1.86 + s * .06, .9]].map(q => new THREE.Vector3(q[0], q[1], q[2] * s))), tg = [18, 9, 5][k], g = new THREE.TubeGeometry(c, tg, .088, [10, 7, 5][k]); L.push(g, ballon(.092, .092, .092, .0, 1.86 + s * .06, s * .9, k)); } const dg = []; for (let i = 0; i < 4; i++) dg.push(box(.014, .26, .05, 0, .13, 0).rotateX((i - 1.5) * .42).translate(0, 1.92 + s * .06, s * .9)); ajoute([[L, c, { rough: .38, em }], [dg, clair, { em }]]); }
    for (const q of S) { const P = q.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), u = max(0, y - .35); P.setZ(i, P.getZ(i) + .13 * sin(u * 3.4)); P.setX(i, P.getX(i) + .1 * sin(u * 2.6 + 1.2) - .093); } t.ajouter(q); }
    // sacs de lest et sangles, au bord du contact réel
    if (!o.sansSouffleur) { const R = o.r / o.k - .2, sacs = [], sang = [], poi = []; for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * TOUR, x = cos(a) * R, z = sin(a) * R; sacs.push(ballon(.2, .13, .3, 0, .12, 0, k).rotateY(-a).translate(x, 0, z)); sang.push(rod([x * .93, .22, z * .93], [cos(a) * .27, .62, sin(a) * .27], .016)); poi.push(box(.42, .05, .09, 0, .13, 0).rotateY(-a).translate(x, 0, z)); } t.peindre([[sacs, '#ff6a1a', { rough: .8, em }], [sang, '#ffe14a', { em }], [poi, '#ffffff', { em: em * 1.4 }]]); }
    // souffleur au pied
    if (!o.sansSouffleur) t.peindre([[[cyl(.3, .34, 0, .2, 0, [22, 14, 8][k]), box(.5, .06, .4, 0, .03, 0)], '#22262e', { rough: .5 }], [[-1, 1].map(s => new THREE.TorusGeometry(.2, .02, 5, [20, 12, 8][k]).translate(0, .2, s * .175)), '#ffb300', { em: .25, rough: .4 }], [[new THREE.CylinderGeometry(.255, .28, .12, [20, 12, 8][k], 1, true).translate(0, .38, 0)], '#ffb300', { em: .1, rough: .5 }]]);
    return t.fin();
  }

  const coul = o => VIFS[(o.graine * 5 + (o.monde || 'x').length) % 6];
  /* ---------- modèle entier ---------- */
  const FABRIQUES = { feuilles: tasVegetal, petales: tasVegetal, herbe: tasVegetal, poudreuse: congere, foin, cartons, neige, epouvantail, gonflable };
  const BONHOMMES = { neige: 1, epouvantail: 1, gonflable: 1 }, HAUT = 2.3; // les bonshommes sont dessinés à l'échelle 1, puis ramenés à la hauteur du contrat
  let graines = 0;
  function preparer(o) {
    clarte = o.nuit ? .55 : 1; const p = o.peau, g = o.graine ?? { stade: 3, tokyo: 1, touge: 2, canyon: 4, boue: 5 }[o.th] ?? ++graines;
    return { ...o, peau: p, monde: o.th, graine: g, niveau: o.niveau ?? [2, 1, 1, 0][o.qualite ?? 3], em: (o.nuit ? .16 : .04) * (/petales|neige|poudreuse/.test(p) ? .5 : 1), outil: true, k: BONHOMMES[p] ? o.haut / HAUT : 1 };
  }
  function entier(o0) {
    const o = preparer(o0), g = (FABRIQUES[o.peau] || tasVegetal)(o); if (o.k !== 1) { g.scale(o.k, o.k, o.k); const W = g.attributes.wind.array; for (let i = 0; i < W.length; i++) W[i] *= o.k; } g.computeBoundingSphere(); return g;
  }

  /* ---------- morceaux ---------- */
  // Bouquet : quelques feuilles qui partent ensemble ; chacune frémit de son côté
  function bouquet(peauV, n, etendue, h, em, taille = 1) {
    const G = GENRES[peauV] || { formes: ['brin'], taille: [.2, .34] }, T = TEINTES[peauV].map(lin), t = Toile(), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const s = melange(...G.taille, h()) * taille, x = (h() - .5) * etendue, z = (h() - .5) * etendue, y = (h() - .5) * .1; for (const face of [1, -1]) { m.makeRotationFromEuler(new THREE.Euler(-PI / 2 * face + (i % 3 - 1) * .3, (i % 2 - .5) * .4 * face, i * 2.4)).setPosition(x, y, z).scale(v0.set(s, s, s)); feuille(t, m, G.formes[i % G.formes.length], 1, T[(i * 3 + n) % T.length].clone().multiplyScalar(face > 0 ? 1 : .8), { courbe: .35, em }); } }
    return t.fin();
  }
  const seul = (L, x = 0, y = 0, z = 0, k = 1) => { const t = Toile(); t.peindre(L.map(([g, c, q]) => [(Array.isArray(g) ? g : [g]).map(v => v.translate(-x, -y, -z).scale(k, k, k)), c, q]), .4); return t.fin(); };
  // n places dans le volume du tas, les plus hautes et les plus centrales d'abord
  function semis(n, o, h, f) { const L = [], F = profilTas(o.r * .85, o.haut, 1); for (let i = 0; i < n; i++) { const a = i * 2.39996 + h() * .6, q = sqrt((i + .5) / n), H = F.H(a, q); L.push(f(cos(a) * q * o.r * .85, .08 + H * (.25 + .7 * h()), sin(a) * q * o.r * .85, i)); } return L; }
  const tourne = h => ({ rx: h() * 6, ry: h() * 6, rz: h() * 6 });
  function morceaux(o0) {
    const o = preparer(o0), h = Sim.rng(o.graine * 13 + 1), em = o.em, k = o.k, p = o.peau, { r, haut } = o, L = [], lum = Q => Q.map(([g, c, q = {}]) => [g, c, { ...q, em: max(q.em || 0, em) }]);
    const outil = (f, x, y, z, a) => L.push({ geo: seul(lum(f), 0, .8, 0), x, y, z, rz: a, masse: 2, rebond: .35, roule: .1, forme: 'boite' });
    if (GENRES[p]) {
      const V = [bouquet(p, 5, .42, h, em), bouquet(p, 7, .55, h, em), bouquet(p, 3, .24, h, em, 1.15)]; if (p === 'feuilles') outil(rateau(), r * .12, haut * .9, -r * .2, -.24); if (p === 'herbe') outil(fourche(), r * .12, haut * .9, -r * .2, -.24);
      L.push(...semis(134, o, h, (x, y, z, i) => ({ geo: V[i % 3], x, y, z, ry: h() * 6, rx: (h() - .5) * 1.4, rz: (h() - .5) * 1.4, masse: .06, rebond: .02, roule: 0, vole: melange(.55, 1, h()), forme: 'plume', s: .8 + h() * .5 })));
    } else if (p === 'poudreuse') {
      const G = [bloc(.2, 1, 3, .34, 1.25, .8, 1), bloc(.2, 1, 8, .3, 1, .9, 1.1), bloc(.2, 0, 5, .3)].map((g, i) => seul([[[g], ['#ffffff', '#dfeafc', '#f6f9ff'][i], { ...NEIGE, em }]])); outil(pelle(), 0, haut * .8, r * .18, .2);
      const J = [0, 1, 2, 3, 4, 5].map(i => cyl(.026, .16, 0, 0, 0, 8).rotateX(PI / 2).translate(0, .88 - .5 + i * .16 - .4, 0)); L.push({ geo: seul([[J.filter((q, i) => i % 2 === 0), '#ff6a10', { em: .5 }], [J.filter((q, i) => i % 2), '#ffffff', { em: .3 }]]), x: -r * .3, y: haut, z: -r * .34, masse: .8, rebond: .5, roule: .2, forme: 'boite' });
      L.push(...semis(110, o, h, (x, y, z, i) => ({ geo: G[i % 3], x, y, z, ...tourne(h), masse: 3, rebond: .12, roule: .35, s: melange(1.35, .3, pow(i / 110, .6)) * (.8 + h() * .4), vie: 3 + h() * 5, forme: 'boite' })));
    } else if (p === 'foin') {
      const { e, l, w, L: B } = bottesDe(r, haut), t = Toile(); botte(t, new THREE.Matrix4(), max(1, o.niveau), h, l, e, w, em); const G = t.fin(), V = [bouquet('foin', 11, .5, h, em, .85), bouquet('foin', 8, .4, h, em, 1)];
      for (const [x, y, z, a] of [...B].reverse()) L.push({ geo: G, x, y, z, ry: a, s: .72, masse: 45, rebond: .2, roule: .25, forme: 'boite' });
      L.push(...semis(120, o, h, (x, y, z, i) => ({ geo: V[i % 2], x, y, z, ...tourne(h), masse: .08, rebond: .02, roule: 0, vole: melange(.45, .9, h()), forme: 'plume', s: .8 + h() * .6 })));
    } else if (p === 'cartons') {
      const G = [[.62, .5, .5, true], [.56, .42, .48, false], [.4, .34, .34, false]].map(([l, e, w, f], i) => seul(carton(l * r, e * haut / 1.12, w * r, min(1, o.niveau), CARTON[(i + o.graine) % 4], em, f))), kh = haut / 1.12;
      const [c, n] = sac(.27 * r, min(1, o.niveau), 1), S = seul([[[c, n], '#2b3340', { rough: .22, em }]]), feuilleP = seul([[[box(.3, .008, .22, 0, 0, 0)], '#f6f1e4', { em }], [[box(.2, .012, .02, 0, 0, .05), box(.2, .012, .02, 0, 0, 0), box(.12, .012, .02, -.04, 0, -.05)], '#3a4a8a', { em }]]);
      RANGS.slice().reverse().forEach(([x, y, z, l, e, w, a, f], i) => L.push({ geo: G[f === 0 ? (l < .45 ? 2 : 0) : l < .45 ? 2 : 1], x: x * r, y: (y + e / 2) * kh, z: z * r, ry: a, masse: 1.1, rebond: .34, roule: .12, vole: .12, forme: 'boite' })); SACS.forEach(([x, y, z]) => L.push({ geo: S, x: x * r, y: y * kh, z: z * r, masse: 2.4, rebond: .12, roule: .3, forme: 'boite' }));
      L.push(...semis(44, o, h, (x, y, z, i) => i % 4 === 3 ? { geo: G[2], x, y, z, ...tourne(h), s: .55 + h() * .3, masse: .5, rebond: .4, roule: .15, vole: .2, forme: 'boite' } : { geo: feuilleP, x, y: y + .2, z, ...tourne(h), masse: .05, rebond: .02, roule: 0, vole: .75 + h() * .25, forme: 'plume', s: .8 + h() * .5 }));
    } else if (p === 'neige') {
      const c = coul(o), S = Q => seul(lum(Q), 0, 0, 0, k), T0 = tete(min(1, o.niveau), o.graine), nez = T0.splice(2, 1)[0]; nez[0].forEach(g => g.translate(B.tete[0] + .17, 0, 0));
      L.push({ geo: S(T0), x: 0, y: B.tete[1] * k, z: 0, masse: 9, rebond: .42, roule: 1, forme: 'boule' }, { mat: matiere(), geo: S(coiffe(CHAPEAUX[o.monde] || 'bonnet', min(1, o.niveau), c)), x: 0, y: (B.tete[1] + .25) * k, z: 0, masse: .35, rebond: .4, roule: .4, vole: .3, forme: 'boite' }, { geo: S(echarpe(1, true).map(([g, q, w]) => [g, w.tint ? VIFS[(o.graine + 2) % 6] : q, { ...w, tint: 0 }])), x: 0, y: 1.6 * k, z: 0, ry: 1.5, masse: .1, rebond: .02, roule: 0, vole: .8, forme: 'plume' });
      L.push({ geo: S([nez]), x: -.5 * k, y: B.tete[1] * k, z: 0, masse: .3, rebond: .5, roule: .3, forme: 'boite' }); const br = s => [bras(s, 1).map(q => q.translate(.08, -.28, -s * .34)), moufle(s, 1).map(q => q.translate(.08, -.28, -s * .34))], b1 = br(1), Gb = S([[b1[0], '#5a3a22'], [b1[1], c, { rough: .95 }]]); for (const s of [1, -1]) L.push({ geo: Gb, x: 0, y: 1.4 * k, z: s * .75 * k, ry: s > 0 ? 0 : PI, masse: .7, rebond: .35, roule: .15, forme: 'boite' });
      const G = [bloc(.2, 1, 3, .32, 1.2, .85, 1), bloc(.2, 1, 7, .28)].map((g, i) => seul([[[g], ['#ffffff', '#e2ecfd'][i], { ...NEIGE, em }]])), charb = seul([[[charbon(0, 0, 0, .045, 1)], '#15171b', { rough: .45 }]]);
      for (let i = 0; i < 84; i++) { const ventre = i % 5 < 2, [R, Y] = ventre ? B.ventre : B.bas, a = h() * TOUR, b = Math.asin(h() * 2 - 1), q = pow(h(), .5) * .72 * R * k; L.push({ geo: G[i % 2], x: cos(a) * cos(b) * q * 1.35, y: max(.1, Y * k + sin(b) * q), z: sin(a) * cos(b) * q * 1.35, ...tourne(h), s: melange(1.5, .3, pow(i / 84, .55)) * k * (.85 + h() * .3), masse: melange(9, 1, i / 84), rebond: .14, roule: .45, vie: i < 14 ? 0 : 4 + h() * 5, forme: 'boite' }); if (i % 16 === 3) L.push({ geo: charb, x: -.4 * k, y: (.8 + i * .01) * k, z: 0, masse: .3, rebond: .5, roule: .6 }); }
    } else if (p === 'epouvantail') {
      const c = coul(o), n = min(1, o.niveau), S = (Q, x, y, z) => seul(lum(Q), x, y, z, k), T1 = teteSac(n, h);
      L.push({ geo: S(T1), x: 0, y: 1.82 * k, z: 0, masse: 1.6, rebond: .45, roule: .95, forme: 'boule' }, { mat: matiere(), geo: S(coiffe('paille', n, VIFS[(o.graine + 1) % 6])), x: 0, y: 2.05 * k, z: 0, masse: .2, rebond: .25, roule: .3, vole: .5, forme: 'boite' }, { geo: S(torse(n, c, h)), x: 0, y: 1.16 * k, z: 0, masse: 3, rebond: .15, roule: .3, forme: 'boite' }, { geo: S(pantalon(n), 0, -.2, 0), x: 0, y: .5 * k, z: 0, masse: 2.4, rebond: .12, roule: .2, forme: 'boite' });
      const G = S(manche(1, n, c, h), 0, 0, .3); for (const s of [1, -1]) L.push({ geo: G, x: 0, y: 1.42 * k, z: s * .55 * k, ry: s > 0 ? 0 : PI, masse: .7, rebond: .15, roule: .2, vole: .15, forme: 'boite' });
      const V = [bouquet('foin', 10, .46, h, em, .8), bouquet('foin', 7, .36, h, em, .95)]; for (let i = 0; i < 96; i++) { const a = h() * TOUR, q = h() * .4; L.push({ geo: V[i % 2], x: cos(a) * q, y: (.15 + h() * 1.7) * k, z: sin(a) * q, ...tourne(h), masse: .06, rebond: .02, roule: 0, vole: melange(.5, .95, h()), forme: 'plume', s: .8 + h() * .5 }); }
    } else { // gonflable : la toile elle-même est animée plus bas (degonfler) ; ici le souffleur et les lambeaux
      const c = coul(o), S = Q => seul(lum(Q), 0, 0, 0, k), e1 = .3; L.push({ geo: S([[[cyl(.3, .34, 0, 0, 0, 20), box(.5, .06, .4, 0, -.2, 0)], '#22262e', { rough: .5 }], [[-1, 1].map(s => new THREE.TorusGeometry(.2, .02, 5, 18).translate(0, 0, s * .175)), '#ffb300', { em: .25 }]]), x: 0, y: .22 * k, z: 0, masse: 12, rebond: .3, roule: .55, forme: 'boite' });
      const R = [c, '#ffe14a', '#ffffff'].map(q => S([[(() => { const g = new THREE.BoxGeometry(.5, .012, .1, 10, 1, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + .05 * sin(P.getX(i) * 14)); return [g]; })(), q, { em: e1, rough: .4 }]])); for (let i = 0; i < 42; i++) { const a = h() * TOUR; L.push({ geo: R[i % 3], x: cos(a) * .25, y: (.4 + h() * 1.7) * k, z: sin(a) * .25, ...tourne(h), masse: .05, rebond: .02, roule: 0, vole: melange(.6, 1, h()), forme: 'plume', s: .6 + h() * .7 }); }
    }
    return L;
  }

  /* ---------- nuage : des centaines de feuilles ou de flocons calculés par la carte graphique ----------
     Chaque élément connaît son départ, sa vitesse et la hauteur du sol où il se posera : aucun calcul par image. */
  const NUAGE = { // n éléments, traînée de l'air, vitesse de chute, tourbillon, durée au sol
    feuilles: { n: 460, air: 1.7, chute: 1.15, tourne: 1, dure: 9, forme: 'erable' }, petales: { n: 620, air: 2.1, chute: .7, tourne: 1.2, dure: 9, forme: 'petale' }, herbe: { n: 520, air: 1.8, chute: 1.3, tourne: .8, dure: 8, forme: 'brin' }, foin: { n: 380, air: 1.8, chute: 1.4, tourne: .7, dure: 9, forme: 'brin' }, epouvantail: { n: 260, air: 1.8, chute: 1.4, tourne: .7, dure: 9, forme: 'brin', teintes: 'foin' },
  }, SOUFFLES = { poudreuse: ['#dfeaff', 40, .95, .26], neige: ['#dfeaff', 34, .9, .25], foin: ['#e4c98a', 26, 1, .3], feuilles: ['#b99a72', 20, .9, .22], epouvantail: ['#e4c98a', 16, .8, .24], cartons: ['#c9b698', 16, .8, .2] }, NB = 3; // NB éclatements gardés à la fois
  const heure = { value: 0 }; let nuage = null, poudre = null, mat1 = null, mat2 = null;
  const attr = (g, n, a, k) => { const b = new THREE.InstancedBufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; };
  const COMMUN = 'attribute vec4 aDe,aVi,aSol;uniform float uH;varying float vVie;'; // aDe : départ, heure ; aVi : vitesse, hasard ; aSol : sol à l'arrivée, traînée, chute, taille
  function matNuage() {
    if (mat1) return mat1; mat1 = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }); mat1.onBeforeCompile = s => {
      s.uniforms.uH = heure; s.vertexShader = COMMUN + `attribute vec3 aCo;attribute vec4 aTo;mat3 tourner(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.y*a.z*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}\n` + s.vertexShader
        .replace('#include <color_vertex>', 'vColor=color*aCo;')
        .replace('#include <beginnormal_vertex>', `float t=max(0.,uH-aDe.w),dure=aTo.y,k=max(aSol.y,.01),vt=aSol.z,ex=(1.-exp(-k*t))/k;vec3 c=aDe.xyz+aVi.xyz*ex;c.y=aDe.y+(aVi.y+vt)*ex-vt*t;
          float sol=mix(aDe.y,aSol.x,min(1.,ex*k*1.2)),h=max(0.,c.y-aSol.x),libre=smoothstep(0.,.5,h),q=aVi.w*6.283;
          c.x+=(sin(t*2.3+q)*.34+sin(t*1.1+q*3.)*.4)*aTo.x*libre*min(1.,t*2.);c.z+=(cos(t*2.1+q*2.)*.34+cos(t*1.3+q)*.4)*aTo.x*libre*min(1.,t*2.);c.y+=sin(t*4.6+q)*.07*libre;
          float vieux=t-dure,pose=1.-smoothstep(0.,.22,h);c.y=max(c.y,aSol.x+.025+aVi.w*.03);
          vec3 axe=normalize(vec3(sin(q*7.),.35,cos(q*5.)));mat3 vol=tourner(axe,q+t*(3.+aVi.w*5.)*(1.-pose)+t*.0),plat=tourner(vec3(0.,1.,0.),q);
          mat3 R=mat3(mix(vol[0],plat[0],pose),mix(vol[1],plat[1],pose),mix(vol[2],plat[2],pose));float ech=aSol.w*smoothstep(1.2,3.8,distance(cameraPosition,c))*(uH<aDe.w||aDe.w<=0.?0.:1.)*(1.-smoothstep(0.,1.5,vieux));
          vec3 objectNormal=normalize(R*normal+vec3(0.,.35,0.));`)
        .replace('#include <begin_vertex>', 'vec3 transformed=c+R*position*ech;');
    }; mat1.customProgramCacheKey = () => 'nuage-tas'; return mat1;
  }
  function matPoudre() {
    if (mat2) return mat2; mat2 = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, vertexColors: true }); mat2.onBeforeCompile = s => {
      s.uniforms.uH = heure; s.vertexShader = COMMUN + 'attribute vec3 aCo;attribute vec4 aTo;varying vec2 vQ;\n' + s.vertexShader.replace('#include <color_vertex>', 'vColor=aCo;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
        .replace('#include <begin_vertex>', `float t=max(0.,uH-aDe.w),k=max(aSol.y,.01),ex=(1.-exp(-k*t))/k,u=t/max(aTo.y,.01),a=aVi.w*6.28+t*(aVi.w-.5);vec3 c=aDe.xyz+aVi.xyz*ex;c.y=max(c.y-aSol.z*t*t*.5,aSol.x+.12);vQ=position.xy;vVie=aDe.w<=0.||uH<aDe.w||u>1.?0.:aTo.x*pow(max(0.,1.-u),1.6)*min(1.,t*14.);
          vec2 p=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*aSol.w*(.45+1.5*sqrt(u))*(vVie>0.?1.:0.);vec3 D=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x),U=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);vVie*=smoothstep(1.2,4.5,distance(cameraPosition,c));vec3 transformed=c+D*p.x+U*p.y;`);
      s.fragmentShader = 'varying float vVie;varying vec2 vQ;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat ra=length(vQ),gr=.5+.5*sin(vQ.x*7.+sin(vQ.y*6.+vVie*3.)*1.5)*cos(vQ.y*8.+vQ.x*3.);diffuseColor.a*=vVie*smoothstep(1.,.15,ra+gr*.28);if(diffuseColor.a<.004)discard;');
    }; mat2.customProgramCacheKey = () => 'poudre-tas'; return mat2;
  }
  function lotGPU(geo, mat, n, scene) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal); if (geo.attributes.color) g.setAttribute('color', geo.attributes.color); g.setIndex(geo.index); g.instanceCount = 0;
    const N = n * NB, A = { de: attr(g, 'aDe', new Float32Array(N * 4), 4), vi: attr(g, 'aVi', new Float32Array(N * 4), 4), sol: attr(g, 'aSol', new Float32Array(N * 4), 4), co: attr(g, 'aCo', new Float32Array(N * 3), 3), to: attr(g, 'aTo', new Float32Array(N * 4), 4) }, m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = false; m.visible = false; m.userData.mobile = true; m.userData.part = 'tas'; scene.add(m); return { m, g, A, n, rang: 0, fin: 0 };
  }

  /* ---------- scène : tout ce qui bouge en dehors des solides de decor/tas.js ---------- */
  let sc = null; // { T, ctx, groupe, peaux par genre, gags en cours }
  const FAUSSE_FEUILLE = (forme, tint = 0) => { const t = Toile(), b = new THREE.Color(1, 1, 1); feuille(t, new THREE.Matrix4().makeRotationX(-PI / 2), forme, 1, b, { courbe: .35, tint }); return t.fin(); };
  const solEn = (x, y) => { const z = sc.T.Z ? Sim.zAt(sc.T, x, y) : 0; if (z !== null && z === z) return z; const g = sc.ctx.ground(x, y); return g === g && g !== undefined ? g : 0; };
  function demonter() { if (!sc) return; sc.groupe.parent && sc.groupe.parent.remove(sc.groupe); sc.groupe.traverse(m => { if (m.isMesh) { m.geometry.dispose(); if (m.dispose) m.dispose(); } }); sc = nuage = poudre = null; }
  function monter(T, ctx, qualite, saison) {
    demonter(); if (!T || !T.tas || !T.tas.length || !ctx) return; const groupe = new THREE.Group(); groupe.name = 'tas-legers'; ctx.scene.add(groupe); const peaux = {}; for (const q of T.tas) if (!peaux[q.genre] && q.genre !== 'pneus') peaux[q.genre] = { peau: Tas.peau(q.genre), q };
    sc = { T, ctx, groupe, peaux, saison, qualite, gags: [], nuit: T.theme === 'tokyo' || T.theme === 'touge', h: Sim.rng(77), capot: null, chauffe: 3 }; heure.value = 1;
    const P = Object.values(peaux).map(v => v.peau), nu = P.map(p => NUAGE[p]).filter(Boolean), part = [.2, .4, .8, 1][qualite] ?? 1; sc.part = part;
    if (nu.length) { const n = floor(max(...nu.map(q => q.n)) * part); nuage = lotGPU(FAUSSE_FEUILLE(nu[0].forme), matNuage(), n, groupe); if (nu.length > 1 && nu[1].forme !== nu[0].forme) { nuage.autre = lotGPU(FAUSSE_FEUILLE(nu[1].forme), matNuage(), n, groupe); nuage.autre.forme = nu[1].forme; } nuage.forme = nu[0].forme; }
    if (P.some(p => SOUFFLES[p])) poudre = lotGPU(new THREE.PlaneGeometry(2, 2), matPoudre(), floor(80 * max(.35, part)), groupe);
    for (const { peau: p, q } of Object.values(peaux)) { const o = preparer({ genre: q.genre, peau: p, th: T.theme, saison, qualite, nuit: sc.nuit, r: q.r, haut: q.haut }); if (p === 'gonflable') sc.toile = toile(o, groupe); if (p === 'epouvantail') sc.oiseau = oiseau(o, groupe); if (GENRES[p]) { const F = GENRES[p].formes[0], m = new THREE.InstancedMesh(FAUSSE_FEUILLE(F, 1), matiere(), 7), T2 = TEINTES[p].map(lin); m.frustumCulled = false; m.userData.mobile = true; for (let i = 0; i < 7; i++) m.setColorAt(i, T2[(i * 3) % T2.length]); m.count = 0; groupe.add(m); sc.capot = { m, t: -1, taille: GENRES[p].taille[1] }; } }
  }
  function semer(l, n, f, dure) {
    n = min(n, l.n); const b = l.rang++ % NB * l.n; for (let i = 0; i < l.n; i++) { const j = b + i; if (i >= n) { l.A.de.array[j * 4 + 3] = 0; continue; } const q = f(i); l.A.de.array.set([q.x, q.y, q.z, heure.value + (q.retard || .0001)], j * 4); l.A.vi.array.set([q.vx, q.vy, q.vz, q.g], j * 4); l.A.sol.array.set([q.sol, q.air, q.chute, q.s], j * 4); l.A.co.array.set([q.c.r, q.c.g, q.c.b], j * 3); l.A.to.array.set([q.k, q.dure, 0, 0], j * 4); }
    for (const k in l.A) l.A[k].needsUpdate = true; l.g.instanceCount = max(l.g.instanceCount, b + l.n); l.fin = heure.value + dure; l.m.visible = true;
  }
  function eclater(k, c, force = .7) {
    if (!sc || !c) return; const q = sc.T.tas.find((v, i) => (v.k === undefined ? i : v.k) === k); if (!q || !sc.peaux[q.genre]) return; const { peau: p } = sc.peaux[q.genre], h = sc.h, X = q.x, Z = -q.y, y0 = solEn(q.x, q.y), vx = c.vx || 0, vz = -(c.vy || 0), v = min(70, sqrt(vx * vx + vz * vz)), dx = v > 1 ? vx / sqrt(vx * vx + vz * vz) : 1, dz = v > 1 ? vz / sqrt(vx * vx + vz * vz) : 0, F = borne(force || 0, .25, 1), N = NUAGE[p], S = SOUFFLES[p];
    const depart = () => { const a = h() * TOUR, u = sqrt(h()) * q.r * .9; return [cos(a) * u, h() * q.haut * (1 - u / q.r * .7), sin(a) * u]; };
    if (N && nuage) { const l = nuage.forme === N.forme ? nuage : nuage.autre, T2 = TEINTES[N.teintes || p].map(lin), G = GENRES[p] || { taille: [.2, .32] }; semer(l, floor(N.n * sc.part), () => {
      const [x, y, z] = depart(), lat = -x * dz + z * dx, s = lat < 0 ? -1 : 1, u = h(), av = v * (.15 + .75 * u * u) * (.5 + .5 * F), co = s * (1 + h() * 4.5) * (.6 + F * .6), air = N.air * (.75 + h() * .6), VX = dx * av - dz * co, VZ = dz * av + dx * co, bx = X + x + VX / air, bz = Z + z + VZ / air;
      return { x: X + x, y: y0 + y + .05, z: Z + z, vx: VX, vy: (2.2 + h() * 6.5) * (.55 + F * .6), vz: VZ, g: h(), sol: solEn(bx, -bz), air, chute: N.chute * (.7 + h() * .7), s: melange(...G.taille, h()) * 1.05, c: T2[floor(h() * T2.length)].clone().multiplyScalar(.85 + h() * .4), k: N.tourne, dure: N.dure * (.7 + h() * .5) }; }, N.dure * 1.3 + 2); }
    if (S && poudre) { const C1 = lin(S[0]); semer(poudre, floor(S[1] * max(.35, sc.part)), () => { const [x, y, z] = depart(), lat = -x * dz + z * dx, s = lat < 0 ? -1 : 1, u = h(), av = v * (.05 + .5 * u) * (.4 + .6 * F), co = s * h() * 5, air = 1.6 + h() * 1.1, VX = dx * av - dz * co, VZ = dz * av + dx * co; return { x: X + x, y: y0 + y + .15, z: Z + z, vx: VX, vy: 1 + h() * 5.5 * (.4 + F * .6), vz: VZ, g: h(), sol: solEn(X + x + VX / air, -(Z + z + VZ / air)), air, chute: .5 + h() * .5, s: S[2] * (.6 + h() * .8), c: C1, k: S[3] * (.6 + h() * .5), dure: .9 + h() * 1.5 }; }, 3); }
    if (sc.capot && GENRES[p]) { const V = sc.ctx.voitures(); let m = 64, b = null; for (const w of V) { const e = w.x - c.x, f = w.y - c.y, d = e * e + f * f; if (d < m && !w.garee) { m = d; b = w; } } if (b) { sc.capot.t = 0; sc.capot.ref = b.ref; sc.capot.v = b; } }
    if (p === 'gonflable' && sc.toile) sc.toile.partir(X, y0, Z, dx, dz, v, F); if (p === 'epouvantail' && sc.oiseau) sc.oiseau.partir(X, y0, Z, dx, dz, q);
  }
  // Feuilles restées sur le capot : elles tremblent, remontent vers le pare-brise et s'envolent une par une
  const HAUTEURS = { stade: .72, tokyo: .84, touge: .92, canyon: 1.07, boue: 1.41 }, m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  function surCapot(dt) {
    const C = sc.capot; if (!C || C.t < 0) return; C.t += dt; if (C.t > 3.4) { C.t = -1; C.m.count = 0; return; } let v = null; for (const w of sc.ctx.voitures()) if (C.ref ? w.ref === C.ref : v === null) v = w; if (!v) { C.m.count = 0; return; } let n = 0; const co = cos(v.h), si = sin(v.h), sol = solEn(v.x, v.y) + (v.alt || 0), H = HAUTEURS[sc.T.theme];
    for (let i = 0; i < 7; i++) { const lache = .7 + i * .33, u = max(0, C.t - lache), monteF = pow(min(1, C.t / lache), 2), x = 1.55 + abs(v.vf ?? v.v ?? 0) * dt - (i % 3) * .28 - monteF * .5 - u * 9, z = ((i * .37) % 1 - .5) * (sc.T.theme === 'stade' ? .42 : 1.25) + sin(C.t * 5 + i) * .015 + u * u * (i % 2 ? 1.6 : -1.6), y = H + ((i % 3) * .28 + monteF * .5) * .1 + .015 + u * 2.6 - u * u * 1.2; if (u > .6) continue; const s = C.taille * (1 - u / .6); q4.setFromEuler(e4.set(u * 7 + sin(C.t * 31 + i) * .12, v.h + i * 1.3, u * 9 + .06 + abs(sin(C.t * 27 + i * 2)) * .16)); C.m.setMatrixAt(n++, m4.compose(p4.set(v.x + co * x + si * z, sol + y, -v.y - si * x + co * z), q4, s4.set(s, s, s))); }
    C.m.count = n; C.m.instanceMatrix.needsUpdate = true;
  }
  // Le corbeau de l'épouvantail s'envole, vexé
  function oiseau(o, groupe) {
    const k = o.k * 1.05, g = new THREE.Group(), tr = L => L.map(([a, c, q]) => [a, c, q]), M1 = matiere(), C0 = corbeau(1), corps = [C0[0][0][0], C0[0][0][1], C0[0][0][4]], ailes = [1, -1].map(s => { const f = new THREE.Shape(); f.moveTo(-.1, 0); f.lineTo(-.06, .2); f.lineTo(.02, .4); f.lineTo(.05, .33); f.lineTo(.09, .36); f.lineTo(.1, .27); f.lineTo(.14, .28); f.lineTo(.12, 0); const m = new THREE.Mesh(seul([[[new THREE.ShapeGeometry(f).rotateX(s * PI / 2)], '#20242f', { rough: .4, em: o.em }]]), M1); return m; }); g.add(new THREE.Mesh(seul([[corps, '#1a1d28', { rough: .4, em: o.em }], C0[1], C0[2]]), M1), ...ailes); g.visible = false; g.children.forEach(m => { m.frustumCulled = false; }); groupe.add(g); let t = -1, x0, y0, z0, a, base; tr([]);
    return { partir(X, Y, Z, dx, dz, q) { const h = q.h || 0; t = 0; x0 = X + sin(h) * .72 * o.k; z0 = Z + cos(h) * .72 * o.k; y0 = Y + 1.56 * o.k; a = Math.atan2(-dz, dx) - .7; base = [cos(a), -sin(a)]; g.visible = true; g.scale.setScalar(k); }, pas(dt) { if (t < 0) return; t += dt; if (t > 5) { t = -1; g.visible = false; return; } const u = 1.2 * t + 2.1 * t * t, b = sin(t * 26) * .95; g.position.set(x0 + base[0] * u, y0 + .9 * t + .95 * t * t + .06 * sin(t * 26), z0 + base[1] * u + sin(t * 3) * .4); g.rotation.set(0, a + PI, -.3); ailes[0].rotation.x = -b - .15; ailes[1].rotation.x = b + .15; }, fin() { t = -1; g.visible = false; } };
  }
  // Le gonflable : la toile percée part en zigzag comme un ballon, se tord, s'aplatit et retombe
  function toile(o, groupe) {
    const geo = gonflable({ ...o, niveau: max(1, o.niveau), sansSouffleur: true }), P0 = geo.attributes.position.array.slice(), N0 = geo.attributes.normal.array.slice(), P = geo.attributes.position, N = geo.attributes.normal, m = new THREE.Mesh(geo, matiere()); geo.attributes.wind.array.fill(0); m.frustumCulled = false; m.castShadow = o.qualite > 1; m.visible = false; groupe.add(m); let t = -1, e = null; const DUREE = 2.6;
    return {
      partir(X, Y, Z, dx, dz, v, F) { t = 0; const cote = sc.h() < .5 ? -1 : 1; e = { x: X, y: Y + .25, z: Z, vx: dx * v * .8 - dz * cote * 5, vz: dz * v * .8 + dx * cote * 5, vy: 3.4 + 1.6 * F, a: Math.atan2(-dz, dx), sol: Y, roulis: 0 }; m.visible = true; },
      pas(dt) {
        if (t < 0 || t > 12) { m.visible = m.visible && t >= 0 && t <= 12; return; } const avant = t; t += dt; if (avant > DUREE + 1.4 && t < 9) return; const f = borne(1 - t / DUREE, 0, 1), souffle = pow(f, .7), k = o.k;
        const fr = Math.exp(-dt * 1.5); e.vx *= fr; e.vz *= fr; e.vy -= (6.5 + 3 * (e.y - e.sol > 2.4 ? 1 : 0) - 6 * souffle * (.7 + .5 * sin(t * 9))) * dt; const zig = 15 * souffle; e.vx += sin(t * 11) * zig * dt * -sin(e.a); e.vz += sin(t * 11) * zig * dt * -cos(e.a); e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.sol = solEn(e.x, -e.z); if (e.y < e.sol + .1) { e.y = e.sol + .1; e.vy = abs(e.vy) * .2; e.vx *= .9; e.vz *= .9; }
        // la toile suit une ligne qui ondule ; de debout à couchée
        const couche = pow(1 - f, 1.4), amp = (.16 + .5 * (1 - couche)) * min(1, t * 5) * (couche >= 1 ? .5 : 1), gros = melange(.34, 1.12, souffle) + .1 * sin(t * 30) * souffle, L = 2.1 * k; let fond = t > 9 ? 1 - (t - 9) / 1.2 : 1; if (fond > 0) for (const c of sc.ctx.cameras()) { const d = Math.hypot(c.x - e.x, c.y - e.y - 1, c.z - e.z); fond *= borne((d - 2.2) / 4, .001, 1); } // jamais devant la vue
         if (fond <= 0) { t = -1; m.visible = false; return; }
        for (let i = 0; i < P.count; i++) {
          const j = i * 3, u = P0[j + 1] / L, w = u * 5 - t * 13 * (couche < 1 ? 1 : 0) - couche * 2, oy = (sin(w) - sin(w - u * 5)) * amp * k * u, oz = cos(w * .8 + 1) * amp * .7 * k * u, pen = couche * PI * .5 + sin(t * 8) * .35 * souffle, x = P0[j] * gros + oy, y = P0[j + 1], z = P0[j + 2] * gros * (1 + couche * .5) + oz, cp = cos(pen), sp = sin(pen); let X = x * cp + y * sp, Y = -x * sp * (1 - couche * .86) + y * cp; Y = Y * (1 - couche * .55) + couche * (.05 + .07 * abs(sin(u * 17 + t * 0))); const ca = cos(e.a), sa = sin(e.a);
          const wy = e.y + Y * fond; P.array[j] = e.x + (X * ca + z * sa) * fond; P.array[j + 1] = max(e.sol + .02 + (P0[j] > 0 ? .02 : 0), wy); P.array[j + 2] = e.z + (-X * sa + z * ca) * fond; const nx = N0[j] * cp + N0[j + 1] * sp, ny = -N0[j] * sp + N0[j + 1] * cp + couche * .8, nz = N0[j + 2]; N.array[j] = nx * ca + nz * sa; N.array[j + 1] = ny; N.array[j + 2] = -nx * sa + nz * ca;
        } P.needsUpdate = N.needsUpdate = true;
      }, fin() { t = -1; m.visible = false; }, perdre() { if (t >= 0 && t < 9) t = 9; },
    };
  }
  function pas(dt) {
    if (!sc) return; dt = min(.05, dt > 0 ? dt : 0); heure.value += dt; surCapot(dt); if (sc.toile) sc.toile.pas(dt); if (sc.oiseau) sc.oiseau.pas(dt);
    for (const l of [nuage, nuage && nuage.autre, poudre]) if (l) { if (sc.chauffe > 0) { l.m.visible = true; l.g.instanceCount = max(1, l.g.instanceCount); } else if (heure.value > l.fin) { l.m.visible = false; l.g.instanceCount = 0; l.rang = 0; } } if (sc.chauffe > 0) sc.chauffe--;
  }
  function vider() { if (!sc) return; for (const l of [nuage, nuage && nuage.autre, poudre]) if (l) { l.A.de.array.fill(0); l.A.de.needsUpdate = true; l.fin = 0; } if (sc.toile) sc.toile.fin(); if (sc.oiseau) sc.oiseau.fin(); if (sc.capot) { sc.capot.t = -1; sc.capot.m.count = 0; } }
  /* Suit la vie des tas de decor/tas.js : chaque appel à Tas est prolongé ici, sans rien changer à ce qu'il fait */
  function brancher(T) {
    const suivre = (nom, f) => { const avant = T[nom]; T[nom] = (...a) => { const r = avant(...a); try { f(...a); } catch (e) { console.error('tas-legers ' + nom, e); } return r; }; };
    suivre('monter', monter); suivre('demonter', demonter); suivre('pas', pas); suivre('reset', vider);
    const ecl = T.eclater; T.eclater = (k, c, f, d) => { const t = T.tas.find(v => v.k === k), neuf = t && !(t.etat === 1 && t.age < 1.2); ecl(k, c, f, d); try { if (neuf) eclater(k, c, f); } catch (e) { console.error('tas-legers', e); } };
  }
  if (typeof Tas !== 'undefined') brancher(Tas); else console.warn('tas-legers.js doit être chargé après tas.js : nuages et gags absents');
  const modele = { entier, morceaux };
  return { modeles: { feuilles: modele, bonhomme: modele }, FABRIQUES, preparer, get scene() { return sc; } };
})();
