/* Tas lourds : la pile de pneus. Pneus de route, gros pneus de camion et de 4x4, roues abandonnées avec leur jante, retenus par un filet
   de corde qui lâche au choc. Le tas entier est cuit à partir des mêmes morceaux, à la même place : l'éclatement se fait sans saut.
   Forme attendue par decor/tas.js : TasLourds.modeles.pneus = { entier(o), morceaux(o) } (voir l'en-tête de tas.js). */
const TasLourds = (() => {
  'use strict';
  const PI = Math.PI, TAU = PI * 2, mel = (a, b, k) => a + (b - a) * k, borne = (v, a, b) => v < a ? a : v > b ? b : v;
  const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  // Bruit lisse, grossier, pour l'usure et les salissures
  const bruit = (x, y, z) => Math.sin(x * 5.1 + y * 3.7) * Math.sin(y * 6.3 - z * 4.9 + 1.3) * .5 + Math.sin(z * 7.7 + x * 2.9 + 4) * Math.sin(x * 9.1 - y * 8.3) * .35 + Math.sin(x * 19 + z * 23 + y * 17) * .15;
  const geometrie = P => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3));

  // Surface de révolution autour de z. prof : [[rayon, z], ...] ; n : divisions, ou liste d'angles ; creux(i, j) : retrait du rayon au point i du profil, à l'angle j
  function anneau(prof, n, creux) {
    const angles = Array.isArray(n) ? n : null; if (angles) n = angles.length;
    const G = suite(n, j => prof.map(([r, z], i) => { const a = angles ? angles[j] : j / n * TAU, q = r - (creux ? creux(i, j) : 0); return [Math.cos(a) * q, Math.sin(a) * q, z]; })), P = [];
    for (let j = 0; j < n; j++) for (let i = 0; i + 1 < prof.length; i++) { const a = G[j][i], b = G[(j + 1) % n][i], c = G[(j + 1) % n][i + 1], d = G[j][i + 1]; P.push(...a, ...b, ...c, ...a, ...c, ...d); }
    return geometrie(P);
  }
  const pave = (l, h, e, x, y, z, a) => new THREE.BoxGeometry(l, h, e).translate(x, y, z).rotateZ(a);

  /* Un pneu d'axe z, de rayon R et de largeur w. gros : sculptures à barrettes. n : divisions du tour ; fin : 0 à 2 */
  function pneu(R, w, n, fin, gros) {
    const e = w / 2, b = gros ? .58 : .64, prof = R * (gros ? .075 : .042), L = [];
    // bande de roulement et épaules : les rainures en travers sont décalées d'un flanc à l'autre
    const T = fin ? [[.9, -1], [.965, -.93], [1, -.76], [1, -.36], [.955, -.33], [.955, -.23], [1, -.2], [1, .2], [.955, .23], [.955, .33], [1, .36], [1, .76], [.965, .93], [.9, 1]] : [[.9, -1], [1, -.8], [1, .8], [.9, 1]];
    // chaque pavé : quatre colonnes serrées par rainure, donc de vraies marches
    const K = fin > 1 ? gros ? 13 : 13 : fin && gros ? 8 : 0, m = T.length - 1, A = K ? [].concat(...suite(K * 2, k => { const a = k / (K * 2) * TAU, l = gros ? .1 : .035; return [a - l, a - l * .8, a + l * .8, a + l]; })) : n;
    L.push([anneau(T.map(([r, z]) => [R * r, z * e]), A, K && ((i, j) => { const cote = T[i][1] > 0 ? 1 : 0, c = j % 4; return i > 0 && i < m && ((j >> 2) + cote) % 2 === 0 && (c === 1 || c === 2) && Math.abs(T[i][1]) > (gros ? .15 : .34) ? prof : 0; })), '#ffffff', { tint: 1, rough: .88, crease: .93 }]);
    // flancs bombés, talon, puis l'intérieur creux
    const F = [[.9, 1], [.83, 1.1], [.74, 1.07], [.7, .99], [b, .84]], flanc = s => { const Q = F.map(([r, z]) => [R * r, z * e * s]); return anneau(s > 0 ? Q : Q.reverse(), n); };
    L.push([[flanc(1), flanc(-1)], '#ffffff', { tint: 1, rough: .72, crease: .7 }]);
    L.push([anneau([[b * R, .84 * e], [(b + .02) * R, .7 * e], [.86 * R, .72 * e], [.88 * R, 0], [.86 * R, -.72 * e], [(b + .02) * R, -.7 * e], [b * R, -.84 * e]], n), '#0b0b0d', { rough: .95 }]);
    if (fin > 1) for (const s of [1, -1]) { // filet en relief et inscriptions moulées (de simples blocs, aucune marque)
      const z = 1.1 * e * s, M = []; let a = 0; for (let g = 0; g < 2; g++) { a = g * PI + .5; for (let k = 0; k < 7; k++) { const l = [.13, .07, .1, .13, .05, .11, .09][(k * 3 + g) % 7]; M.push(pave(R * .085, R * l, .012, R * .79, 0, z, a + l / 2)); a += l + .06; } }
      L.push([M, gros ? '#4a4b4e' : '#8d8f92', { rough: .7 }]); L.push([new THREE.TorusGeometry(R * .705, R * .012, 4, n).translate(0, 0, e * 1.02 * s), '#36373a', { rough: .6 }]);
    }
    return L;
  }
  // Jante en tôle ou à branches, posée dans le pneu
  function jante(R, w, n, fin, rouille) {
    const e = w / 2, A = rouille ? '#7a4a2c' : '#a9aeb4', o = { rough: rouille ? .8 : .38, metal: rouille ? .35 : .8, crease: .6 }, L = [[anneau([[R * .69, e * .98], [R * .64, e * .98], [R * .6, e * .55], [R * .57, -e * .5], [R * .64, -e * .98], [R * .69, -e * .98]], n), A, o]], B = [];
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; for (const q of fin > 1 ? [-.13, .13] : [0]) B.push(pave(R * .5, R * (fin > 1 ? .08 : .17), e * .22, R * .34, 0, e * .42, a + q)); }
    L.push([B, A, o]); L.push([new THREE.CylinderGeometry(R * .17, R * .2, e * .5, fin ? 12 : 7).rotateX(PI / 2).translate(0, 0, e * .38), A, o]);
    if (fin) L.push([suite(5, k => new THREE.CylinderGeometry(R * .03, R * .03, e * .1, 5).rotateX(PI / 2).translate(Math.cos(k / 5 * TAU + .6) * R * .12, Math.sin(k / 5 * TAU + .6) * R * .12, e * .66)), '#2b2c2f', { rough: .5, metal: .5 }]);
    return L;
  }

  /* Usure et saison : mord la peinture, puis dépose neige, sable ou boue sur ce qui regarde vers le haut (haut = direction du ciel dans le repère du modèle) */
  const DEPOT = { neige: ['#eef4fb', .75, .34, 1], sable: ['#c98a56', .95, .5, .75], boue: ['#4b3521', .55, .4, .9], poussiere: ['#77756e', .95, .62, .3] };
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  function patiner(g, depot, repere) {
    const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, X = g.attributes.aux, [col, ru, seuil, fort] = DEPOT[depot], c = lin(col);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), b = bruit(x * 1.3, y * 1.3, z * 1.3), u = X.getY(i) > .5 ? .8 + .2 * borne(b * 3 + 1.2, 0, 1) : 1; let r = K.getX(i) * u, v = K.getY(i) * u, d = K.getZ(i) * u;
      const ciel = repere ? N.getY(i) : Math.abs(N.getZ(i)) * .75 + .1, sol = depot === 'boue' && repere ? borne(1 - y * 2, 0, 1) * .75 : depot === 'boue' ? .12 : 0, k = borne((ciel * .8 + sol + b * .5 - seuil) * 3.2, 0, 1) * fort;
      r = mel(r, c.r, k); v = mel(v, c.g, k); d = mel(d, c.b, k); K.setXYZ(i, r, v, d); X.setX(i, X.getX(i) * (1 - k)); X.setY(i, X.getY(i) * (1 - k)); X.setZ(i, mel(X.getZ(i), ru, k)); if (k > .2) X.setW(i, X.getW(i) * (1 - k));
    }
    return g;
  }

  /* ---------- le tas ---------- */
  const NOIRS = ['#1b1c1f', '#222326', '#18191b', '#28292b'], recents = new WeakMap();
  function composer(o) {
    if (recents.has(o)) return recents.get(o); const r = Math.max(.8, o.r), h = Math.max(.6, o.haut), q = o.qualite, al = Sim.rng(8191), au = (a, b) => a + (b - a) * al(), fin = q > 2 ? 2 : q > 0 ? 1 : 0, n = [10, 14, 24, 32][q] || 32;
    const depot = o.saison === 'hiver' && o.th !== 'tokyo' ? 'neige' : { canyon: 'sable', boue: 'boue' }[o.th] || 'poussiere';
    const blanc = o.nuit ? '#ffffff' : '#ecebe4', rouge = o.nuit ? '#ff2a20' : '#d3271e', jaune = '#f2b705', vif = { stade: [blanc, rouge], tokyo: [blanc, '#ff5a00'], touge: [blanc, blanc], canyon: [jaune, blanc], boue: [blanc, rouge] }[o.th] || [blanc, rouge];
    const Rp = q > 1 ? .36 : .44, wp = q > 1 ? .24 : .29, Rg = .48, wg = .3, brille = o.nuit ? .55 : .06, lueur = L => L.map(([g, c, k]) => [g, c, k && k.tint ? { ...k, em: brille } : k]);
    const bati = (m, fin) => ({ // mêmes pièces, plus ou moins fines : m divisions
      route: patiner(Decor.tint(lueur(pneu(Rp, wp, m, fin, false))), depot, false), gros: patiner(Decor.tint(lueur(pneu(Rg, wg, m + (m % 4), fin, true))), depot, false),
      roue: patiner(Decor.tint([...lueur(pneu(Rp * 1.04, wp * .95, m, Math.min(fin, 1), false)), ...jante(Rp * 1.04, wp * .95, Math.min(m, 24), fin, o.th === 'boue' || o.th === 'canyon')]), depot, false) });
    const F = bati(n, fin), M = [], met = (geo, x, y, z, incl, vers, c, ou = 0) => M.push({ geo, x, y, z, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), vers)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), incl)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ou)), c });
    // une couche de gros pneus, puis des couches de plus en plus étroites ; une sur deux est peinte, comme au bord d'un circuit. Le cœur, invisible, reste creux
    const noir = () => NOIRS[al() * 4 | 0], nl = Math.max(2, Math.round((h - wg - .04) / wp));
    const ng = Math.floor(TAU * (r - Rg - .08) / (Rg * 2 + .02)); for (let i = 0; i < ng; i++) { const a = i / ng * TAU, d = r - Rg - .08; met('gros', Math.cos(a) * d, wg / 2, Math.sin(a) * d, PI / 2 + au(-.03, .03), au(0, TAU), noir(), au(0, TAU)); }
    for (let l = 0; l < nl; l++) {
      const u = (l + 1) / nl, a = (r - Rp - .16) * (1 - u * u * .84), y = wg + wp * (l + .5), peint = l % 2 === 0 || l === nl - 1, c0 = vif[(l >> 1) % 2], m = a < .24 ? 1 : a < Rp * 1.05 ? 2 : Math.max(3, Math.floor(TAU * a / (Rp * 2 + .015))), d = m === 1 ? 0 : a;
      for (let i = 0; i < m; i++) { const g = i / m * TAU + l * .55; met(i % 5 === 3 ? 'roue' : 'route', Math.cos(g) * d + au(-.04, .04), y + au(0, .012), Math.sin(g) * d + au(-.04, .04), PI / 2 + au(-.08, .08) * (.5 + u), au(0, TAU), peint && al() < .88 ? c0 : noir(), au(0, TAU)); }
      if (l === nl - 2 && a > Rp * 1.3) met('route', 0, y, 0, PI / 2, 0, noir());
    }
    // pneus appuyés tout autour, dont quelques gros : ce sont eux qu'on reconnaît de loin
    const na = q > 1 ? Math.round(r * 4.4) : 4; for (let i = 0; i < na; i++) { const a = i / na * TAU + .42, big = i % 3 === 1, R = big ? Rg : Rp, t = au(.3, .42), d = r + .1; met(big ? 'gros' : i % 4 === 2 ? 'roue' : 'route', Math.cos(a) * (d - Math.sin(t) * R), R * Math.cos(t) + (big ? wg : wp) * .5 * Math.sin(t), Math.sin(a) * (d - Math.sin(t) * R), -t, PI / 2 - a, i % 2 ? noir() : vif[(i >> 1) % 2], au(0, TAU)); M[M.length - 1].beau = true; }
    const res = { M, F, Rp, wp, o, depot, n, fin, bati, al, nl, r, h }; recents.set(o, res); return res;
  }

  // Le filet : cordes posées sur les pneus, tendues de bosse en bosse, nouées à deux cerceaux
  function filet(K) {
    const { r, h, o, M } = K, c = o.th === 'tokyo' ? '#38d6ff' : '#ff7a1a', L = [], beau = o.qualite > 1, nr = beau ? 5 : 3, cote = beau ? 5 : 3, V = (x, y, z) => new THREE.Vector3(x, y, z), axe = new THREE.Vector3();
    // chaque pneu vu d'en haut : une galette penchée de rayon R et d'épaisseur w
    const G = M.map(d => { axe.set(0, 0, 1).applyQuaternion(d.q); if (axe.y < 0) axe.negate(); const R = d.geo === 'gros' ? .48 : K.Rp + .005, w = d.geo === 'gros' ? .16 : K.wp / 2 + .01; return { x: d.x, y: d.y, z: d.z, a: axe.x, b: axe.y, c: axe.z, R, w }; });
    const haut = (x, z) => { let m = 0; for (const g of G) { const u = x - g.x, v = z - g.z, e = u * u + v * v; if (e > (g.R + .16) ** 2) continue; let y; if (g.b > .8) y = e < g.R * g.R ? g.y + g.w / g.b - (u * g.a + v * g.c) / g.b : 0; else { const k = Math.hypot(g.a, g.c) || 1, le = (u * g.c - v * g.a) / k, pr = (u * g.a + v * g.c) / k; if (Math.abs(le) > g.R) continue; const t = Math.sqrt(g.R * g.R - le * le); if (Math.abs(pr) > g.w + t * g.b + .02) continue; y = g.y + t * k * borne(1 - Math.max(0, Math.abs(pr) - g.w) / (t * g.b + .05), 0, 1); } if (y > m) m = y; } return m; };
    const tendre = (P, k) => { for (let e = 0; e < k; e++) for (let i = 1; i + 1 < P.length; i++) P[i][1] = Math.max(P[i][1], (P[i - 1][1] + P[i + 1][1]) / 2 - .003); return P; }, tube = (P, ferme) => L.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.map(q => V(q[0], q[1] + .012, q[2])), ferme, 'centripetal'), P.length * (beau ? 2 : 1), .013, cote, ferme));
    const m = beau ? 31 : 17; for (let i = 0; i < nr; i++) { const a = i / nr * PI + .2, co = Math.cos(a), si = Math.sin(a); tube(tendre(suite(m, j => { const d = (j / (m - 1) * 2 - 1) * r * 1.12, x = co * d, z = si * d; return [x, j % (m - 1) ? haut(x, z) : .01, z]; }), 60), false); }
    for (const f of [.42, .8]) { const n = beau ? 40 : 18, P = suite(n, j => { const a = j / n * TAU, x = Math.cos(a) * r * f, z = Math.sin(a) * r * f; return [x, haut(x, z), z]; }); for (let e = 0; e < 40; e++) for (let i = 0; i < n; i++) P[i][1] = Math.max(P[i][1], (P[(i + n - 1) % n][1] + P[(i + 1) % n][1]) / 2 - .004); tube(P, true); }
    return [[L, c, { rough: .8, em: o.nuit ? .5 : .06 }]];
  }

  function entier(o) {
    const K = composer(o), B = o.qualite > 1 ? K.bati(o.qualite > 2 ? 21 : 15, 1) : K.F, X = [Decor.tint(filet(K))], m = new THREE.Matrix4(), un = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const d of K.M) { const g = (d.beau && o.qualite > 2 ? K.F : B)[d.geo].clone().applyMatrix4(m.compose(p.set(d.x, d.y, d.z), d.q, un)), c = lin(d.c), k = g.attributes.color, x = g.attributes.aux; for (let i = 0; i < k.count; i++) { const t = x.getY(i); k.setXYZ(i, k.getX(i) * mel(1, c.r, t), k.getY(i) * mel(1, c.g, t), k.getZ(i) * mel(1, c.b, t)); x.setY(i, 0); } X.push(g); }
    const n = X.reduce((s, g) => s + g.attributes.position.count, 0), R = new THREE.BufferGeometry(); for (const nom of ['position', 'normal', 'color', 'aux', 'lim', 'wind']) { const t = X[0].attributes[nom].itemSize, A = new Float32Array(n * t); let e = 0; for (const g of X) { A.set(g.attributes[nom].array, e); e += g.attributes[nom].array.length; } R.setAttribute(nom, new THREE.BufferAttribute(A, t)); }
    if (K.depot !== 'poussiere') patiner(R, K.depot, true); return R;
  }

  function morceaux(o) {
    const K = composer(o), al = K.al, L = [], e = new THREE.Euler(), poids = { route: 9, roue: 17, gros: 34 };
    // dehors d'abord : aux qualités basses, ce sont ceux qu'on voit partir
    const M = K.M.slice().sort((a, b) => Math.hypot(b.x, b.z) + b.y - Math.hypot(a.x, a.z) - a.y); for (const d of M) { e.setFromQuaternion(d.q); L.push({ geo: K.F[d.geo], x: d.x, y: d.y, z: d.z, rx: e.x, ry: e.y, rz: e.z, c: d.c, masse: poids[d.geo], rebond: d.geo === 'gros' ? .5 : d.geo === 'roue' ? .42 : .6, roule: .92, forme: 'roue' }); }
    // bouts de corde du filet
    const corde = Decor.tint([[new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.32, 0, .05], [-.12, .03, -.08], [.1, 0, .07], [.34, .02, -.04]].map(q => new THREE.Vector3(...q))), 9, .015, 4), o.th === 'tokyo' ? '#38d6ff' : '#ff7a1a', { rough: .8, em: o.nuit ? .5 : .08 }]]);
    const divers = []; for (let i = 0; i < 12; i++) { const a = al() * TAU, d = Math.sqrt(al()) * K.r; divers.push({ geo: corde, x: Math.cos(a) * d, y: K.h * (1.02 - .5 * d / K.r), z: Math.sin(a) * d, ry: al() * TAU, masse: .3, rebond: .05, roule: 0, vole: .35, forme: 'boite', s: .7 + al() * .6 }); }
    // mottes : gomme, boue, neige ou sable tassé
    const motte = Decor.tint([[new THREE.IcosahedronGeometry(.075, o.qualite > 1 ? 1 : 0).scale(1.25, .75, 1), { neige: '#f1f6fc', sable: '#c98a56', boue: '#4b3521', poussiere: '#1d1e20' }[K.depot], { rough: .95, crease: .3 }]]);
    for (let i = 0; i < 26; i++) { const a = al() * TAU, d = Math.sqrt(al()) * K.r; divers.push({ geo: motte, x: Math.cos(a) * d, y: .1 + al() * K.h * .9, z: Math.sin(a) * d, rx: al() * 6, masse: .4, rebond: .25, roule: .3, forme: 'boite', s: .4 + al() * al() * 1.3, vie: 5 + al() * 5 }); }
    const S = []; let j = 0; L.forEach((d, i) => { S.push(d); if (i % 2 === 1 && j < divers.length) S.push(divers[j++]); }); while (j < divers.length) S.push(divers[j++]); return S; // un débris menu pour deux pneus
  }
  return { modeles: { pneus: { entier, morceaux } } };
})();
