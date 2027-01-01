/* Tous les personnages. S.people : {x, y, z, h, kind, c} ; h = direction du regard (avant = +x). Dessinés ici, en dernier.
   1. Forme     : petit constructeur de surfaces (grilles, tubes, blocs) avec os, teinte et ombrage par sommet.
   2. Modèles   : corps, visages, coiffures, vêtements et accessoires, en version proche (q = 1) et lointaine (q = 0).
   3. Mouvement : squelette calculé par la carte graphique (marche, assise, applaudissements, ola, drapeaux...).
   4. Foule     : choix des modèles, couleurs, promenades le long des trottoirs, versions proches et lointaines. */
(() => {
  const PI = Math.PI, TAU = PI * 2;
  const borne = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const doux = (a, b, x) => { const t = borne((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const cloche = (x, s) => Math.exp(-x * x / (2 * s * s));
  const mixe = (a, b, t) => a + (b - a) * t;

  /* ---------- 1. Constructeur ---------- */
  // Teintes choisies par personne : le sommet dit seulement laquelle il prend
  const FIXE = 0, PEAU = 1, HAUT = 2, BAS = 3, CHEV = 4, ACC = 5, CHAUS = 6;
  // Membres du squelette
  const TORSE = 0, TETE = 1, BRAS = 2, JAMBE = 3, JUPE = 4, MAIN_D = 5, MAIN_G = 6, DEUX_MAINS = 7;
  // Articulations, en mètres, pour une personne de 1,75 m
  const HANCHE = .92, GENOU = .5, CHEVILLE = .085, EPAULE = 1.405, COUDE = 1.125, POIGNET = .875, COU = 1.49, CRANE = 1.617;

  const lineaire = (() => { const k = {}; return hex => k[hex] || (k[hex] = new THREE.Color(hex).convertSRGBToLinear().toArray()); })();
  // Matière : m(teinte, { c: couleur ou facteur, r: rugosité, t: tissu, l: lumière, k: métal })
  const mat = (teinte, o = {}) => ({ teinte, c: o.c || '#ffffff', r: o.r ?? .85, t: o.t ?? (teinte === HAUT || teinte === BAS ? 1 : 0), l: o.l || 0, k: o.k || 0 });

  // Courbe douce passant par des clés [paramètre croissant, a, b, c...]
  function courbe(cles) {
    const n = cles.length - 1;
    return t => {
      const f = borne(t) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
      const A = cles[Math.max(0, i - 1)], B = cles[i], D = cles[i + 1], F = cles[Math.min(n, i + 2)];
      return B.map((b, k) => .5 * (2 * b + (D[k] - A[k]) * u + (2 * A[k] - 5 * b + 4 * D[k] - F[k]) * u * u + (3 * b - A[k] - 3 * D[k] + F[k]) * u * u * u));
    };
  }

  class Forme {
    constructor(q) { this.q = q; this.fin = q === 1; this.choix = 0; this.P = []; this.N = []; this.C = []; this.O = []; this.A = []; this.I = []; }
    // nombre de divisions : de près, de loin, et entre les deux
    n(pres, loin, moyen) { return this.fin ? pres : this.q ? moyen ?? Math.max(loin, Math.round(loin + (pres - loin) * .3)) : loin; }
    // Pièces facultatives : visibles si le bit n° `k` de la personne vaut 1 (ou 0 si k > 8)
    option(k, f) { const a = this.choix; this.choix = k; f(); this.choix = a; }

    /* Surface f(u, v) -> [x, y, z]. o : ouvert (u ne boucle pas), m (matière), os (p, u, v) -> [membre, poids, poids2, z du joint],
       ombre (p, u, v) -> facteur ou [r, v, b] */
    grille(nu, nv, f, o) {
      const base = this.P.length / 3, w = o.ouvert ? nu + 1 : nu, N = new Float32Array(w * (nv + 1) * 3), pts = [];
      const col = lineaire(o.m.c), milieu = [];
      for (let j = 0; j <= nv; j++) {
        const c = [0, 0, 0];
        for (let i = 0; i < w; i++) { const p = f(i / nu, j / nv); pts.push(p); for (let k = 0; k < 3; k++) c[k] += p[k] / w; }
        milieu.push(c);
      }
      const tri = []; let sens = 0;
      const ajoute = (a, b, c, j) => {
        const A = pts[a], B = pts[b], D = pts[c], x1 = B[0] - A[0], y1 = B[1] - A[1], z1 = B[2] - A[2], x2 = D[0] - A[0], y2 = D[1] - A[1], z2 = D[2] - A[2];
        const n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2], l = Math.hypot(...n); if (l < 1e-9) return;
        for (const i of [a, b, c]) for (let k = 0; k < 3; k++) N[i * 3 + k] += n[k];
        const m = milieu[j]; sens += n[0] * (A[0] - m[0]) + n[1] * (A[1] - m[1]) + n[2] * (A[2] - m[2]); tri.push(a, b, c);
      };
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = j * w + i, b = j * w + (i + 1) % w, c = a + w, d = b + w; ajoute(a, b, d, j); ajoute(a, d, c, j);
      }
      const s = (o.sens || sens) < 0 ? -1 : 1;
      pts.forEach((p, i) => {
        const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], l = s / (Math.hypot(x, y, z) || 1), u = (i % w) / nu, v = Math.floor(i / w) / nv;
        const h = o.ombre ? o.ombre(p, u, v) : 1, e = Array.isArray(h) ? h : [h, h, h];
        this.P.push(...p); this.N.push(x * l, y * l, z * l); this.C.push(col[0] * e[0], col[1] * e[1], col[2] * e[2]);
        this.O.push(...o.os(p, u, v)); this.A.push(o.m.teinte, o.m.r, o.m.l || -o.m.k, o.m.t + 2 * this.choix);
      });
      for (let i = 0; i < tri.length; i += 3) this.I.push(base + tri[i], base + tri[i + (s < 0 ? 2 : 1)], base + tri[i + (s < 0 ? 1 : 2)]);
      return this;
    }
    // Tube vertical ; clés [y, x, z, rayon x, rayon z, carrure (2 = ellipse)] ; o.pli(a, v, y) déplace la surface
    tube(cles, nu, nv, o) {
      const c = courbe(cles);
      return this.grille(nu, nv, (u, v) => {
        const [y, x, z, rx, rz, e = 2] = c(v), a = (o.de ?? 0) + u * ((o.a ?? TAU) - (o.de ?? 0)), C = Math.cos(a), S = Math.sin(a);
        const k = Math.pow(Math.pow(Math.abs(C), e) + Math.pow(Math.abs(S), e), -1 / e), d = o.pli ? o.pli(a, v, y) : 0;
        return [x + C * k * (Math.max(0, rx) + d), y, z + S * k * (Math.max(0, rz) + d)];
      }, o);
    }
    // Boyau le long d'une suite de points [x, y, z, rayon]
    boyau(points, nu, nv, o) {
      const c = courbe(points), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), plat = o.plat || 1;
      return this.grille(nu, nv, (u, v) => {
        const p = c(v), a = c(Math.max(0, v - .02)), b = c(Math.min(1, v + .02)); A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        B.set(...(o.haut || (Math.abs(A.y) > .8 ? [1, 0, 0] : [0, 1, 0]))).cross(A).normalize(); D.crossVectors(A, B);
        const C = Math.cos(u * TAU) * p[3], S = Math.sin(u * TAU) * p[3] * plat;
        return [p[0] + B.x * C + D.x * S, p[1] + B.y * C + D.y * S, p[2] + B.z * C + D.z * S];
      }, o);
    }
    // Bloc arrondi : e = 2 donne un ellipsoïde, plus grand donne une boîte adoucie
    bloc([x, y, z], [a, b, c], nu, nv, o, e = 2) {
      const s = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), 2 / k);
      return this.grille(nu, nv, (u, v) => {
        const t = u * TAU + PI / nu, f = (v - .5) * PI, C = Math.cos(f); let X = s(Math.cos(t), e) * s(C, e) * a, Y = s(Math.sin(f), e) * b; const Z = s(Math.sin(t), e) * s(C, e) * c;
        if (o.rz) { const k = Math.cos(o.rz), q = Math.sin(o.rz); [X, Y] = [X * k - Y * q, X * q + Y * k]; }
        return [x + X, y + Y, z + Z];
      }, o);
    }
    fini() { const t = (a, k) => new THREE.Float32BufferAttribute(a, k); return { position: t(this.P, 3), normal: t(this.N, 3), color: t(this.C, 3), os: t(this.O, 4), aux: t(this.A, 4), index: new THREE.Uint16BufferAttribute(this.I, 1), triangles: this.I.length / 3 }; }
  }

  // Attaches au squelette
  const auTorse = () => [TORSE, 0, 0, 0];
  const auCrane = () => [TETE, 1, 0, 0];
  const auCou = p => [TETE, doux(1.4, 1.53, p[1]), 0, 0];
  const auBras = z => p => [BRAS, doux(COUDE + .055, COUDE - .055, p[1]), 0, z];
  const auPoignet = z => () => [BRAS, 1, 0, z];
  const aJambe = z => p => [JAMBE, doux(GENOU + .07, GENOU - .07, p[1]), 0, z];
  const auPied = z => () => [JAMBE, 1, 1, z];
  const aJupe = p => p[1] > HANCHE ? [TORSE, 0, 0, 0] : [JUPE, doux(HANCHE, .74, p[1]), doux(.56, .4, p[1]), 0];

  /* ---------- 2. Modèles ---------- */
  // Surface de la tête : az = 0 devant, el = hauteur ; relatif au centre du crâne
  function visage(az, el, t, lisse) {
    const dx = Math.cos(el) * Math.cos(az), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(az);
    let x = .093 * dx, y = .123 * dy, z = .0755 * dz; const bas = borne(-dy), av = borne(dx * 1.4);
    if (dx < 0) x *= 1.1 - .42 * bas;
    z *= 1 - t.fin * Math.pow(bas, 1.6) + .05 * borne(dy) * borne(-dx + .4);
    x += av * bas * bas * .017;
    if (lisse || dx < 0) return [x, y, z];
    const Z = Math.abs(z);
    x += av * (.0045 * cloche(y - .034, .009) * cloche(Z - .024, .022) - .0105 * cloche(y - .013, .0105) * cloche(Z - .031, .013));
    x += av * .004 * cloche(y + .018, .018) * cloche(Z - .044, .014);
    const nez = y > -.03 ? mixe(.0045, .0215, borne((.026 - y) / .056) ** 1.25) * doux(.045, .02, y) : .0215 * doux(-.0455, -.03, y);
    x += nez * t.nez * cloche(z, mixe(.0072, .0112, borne((.026 - y) / .056)));
    x += av * .0045 * (cloche(y + .0585, .0042) + 1.1 * cloche(y + .069, .0048)) * cloche(z, .017);
    x += av * .0065 * cloche(y + .1, .013) * cloche(z, .02);
    return [x, y, z];
  }
  const posTete = p => [p[0], p[1] + CRANE, p[2]];
  // Coque posée sur la tête (cheveux, bonnet, casque) : bord(az) = limite basse, ep(az, el, v) = épaisseur
  function coque(F, t, nu, nv, bord, ep, m, ombre) {
    F.grille(nu, nv, (u, v) => {
      const az = u * TAU - PI, b = bord(az), el = mixe(b, PI / 2, v), p = visage(az, el, t, true), e = ep(az, el, v);
      return posTete([p[0] + Math.cos(el) * Math.cos(az) * e, p[1] + Math.sin(el) * e, p[2] + Math.cos(el) * Math.sin(az) * e]);
    }, { m, os: auCrane, ombre });
  }
  const meches = (az, v) => .82 + .2 * Math.sin(az * 23 + Math.sin(v * 5) * 2) + .12 * Math.sin(az * 41 + v * 3);
  // Implantation des cheveux : front, tempes, nuque
  const implantation = (() => { const c = courbe([[.72], [.7], [.62], [.12], [-.12], [-.5], [-.72], [-.8]]); return (az, front = 0) => c(Math.abs(az) / PI)[0] - front * cloche(az, .55); })();

  function tete(F, t) {
    const peau = mat(PEAU, { r: .55 }), nu = F.n(28, 7, 14), nv = F.n(22, 5, 11);
    // la grille est resserrée autour du visage
    const serre = F.fin ? .2 : .1;
    F.grille(nu, nv, (u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1; return posTete(visage(PI * (a - serre * Math.sin(PI * a)), PI / 2 * (b - serre * Math.sin(PI * b)), t));
    }, {
      m: peau, os: auCrane, ombre: p => {
        const y = p[1] - CRANE, Z = Math.abs(p[2]); if (p[0] < .02 || !F.q) return y < -.07 ? .74 : 1;
        const levre = t.f ? 1 : .6, l = borne(cloche(y + .0635, .0075) * cloche(p[2], .02) * 1.35 - .15) * levre, joue = cloche(y + .024, .02) * cloche(Z - .042, .02) * .24;
        const creux = 1 - .3 * cloche(y - .016, .011) * cloche(Z - .031, .015) - .32 * cloche(y + .044, .004) * cloche(Z - .007, .005);
        const barbe = t.barbe ? .25 * doux(-.03, -.06, y) : 0;
        return [creux * (1 - .15 * l - barbe), creux * (1 - .52 * l - joue - barbe), creux * (1 - .48 * l - joue - barbe)];
      },
    });
    F.tube([[1.4, -.012, 0, .07, .08], [1.44, -.012, 0, .056, .062], [1.5, -.006, 0, .05, .054], [1.56, .0, 0, .052, .053]], F.n(14, 6), F.n(5, 1), { m: peau, os: auCou, ombre: p => mixe(.92, .55, doux(1.46, 1.54, p[1])) });
    if (F.fin) for (const s of [1, -1]) { yeux(F, t, s); oreille(F, s, peau); }
    else { // à quelques mètres, le blanc de l'œil, la pupille et le sourcil suffisent ; de loin, deux regards
      const trait = (x, y, z, l, h, c, pente = 0) => F.grille(1, 1, (u, v) => [x - Math.abs(z + (u - .5) * l) * .18, CRANE + y + (v - .5) * h + (u - .5) * pente, z + (u - .5) * l], { ouvert: 1, m: mat(FIXE, { c, r: .5 }), os: auCrane, sens: 1 });
      for (const s of [1, -1]) {
        if (F.q) { trait(.0915, .012, s * .031, .031, .017, '#e6dfd6'); trait(.0925, .0125, s * .0305, .013, .016, t.iris ? '#33475a' : '#1c120c'); F.grille(1, 1, (u, v) => [.0935 - Math.abs(s * .031 + (u - .5) * .036) * .15, CRANE + .036 + (v - .5) * .008 - Math.abs(u - .5) * .008, s * .031 + (u - .5) * .036], { ouvert: 1, m: mat(CHEV, { c: '#b0b0b0' }), os: auCrane, sens: 1 }); oreille(F, s, peau); }
        else trait(.0945, .016, s * .031, .03, .022, '#1a120e');
      }
    }
    bouche(F, t);
    if (t.barbe) barbe(F, t);
  }
  /* Bouche : fermée, c'est un trait souriant ; le mouvement l'ouvre en grand (os.z = 1 : la hauteur suit l'enthousiasme, voir `ouvre`). */
  function bouche(F, t) {
    const os = () => [TETE, 1, 1, 0], n = F.n(12, 2, 6), L = F.q ? .0235 : .025, y0 = CRANE - .0625, avant = (z, y) => visage(Math.atan2(z / .0755, .9), Math.asin(borne((y - CRANE) / .123, -1, 1)), t, true)[0], coin = u => .0045 * Math.pow(Math.abs(u * 2 - 1), 2);
    const x = z => avant(z, y0) + (F.fin ? .0075 : .009) - Math.pow(Math.abs(z) / .024, 2.2) * .0055, H = u => .0165 * Math.sqrt(Math.max(0, 1 - Math.pow(u * 2 - 1, 2))) + .0012;
    F.grille(n, F.n(4, 1, 2), (u, v) => { const z = (u - .5) * 2 * L; return [x(z) - (F.fin ? .004 * Math.sin(v * PI) : 0), y0 + coin(u) + (v - .62) * 2 * H(u), z]; }, { ouvert: 1, m: mat(FIXE, { c: '#4a1412', r: .6 }), os, sens: 1, ombre: (p, u, v) => mixe(1.15, .45, v) });
    if (F.q) F.grille(n, 1, (u, v) => { const w = .12 + u * .76, z = (w - .5) * 2 * L; return [x(z) + .0012, y0 + coin(w) + ((v ? .92 : .56) - .62) * 2 * H(w), z]; }, { ouvert: 1, m: mat(FIXE, { c: '#efe9de', r: .3 }), os, sens: 1 }); // dents du haut
    if (F.fin) for (const h of [1, -1]) F.boyau(Array.from({ length: 7 }, (_, i) => { const u = i / 6, z = (u - .5) * 2.1 * L; return [x(z) + .0012, y0 + coin(u) + ((h > 0 ? 1 : 0) - .62) * 2 * H(borne(u, .02, .98)), z, (h > 0 ? .0026 : .0034) * (.35 + .65 * Math.sin(PI * borne(u, .06, .94)))]; }), 4, 8, { m: mat(PEAU, { c: t.f ? '#e58a86' : '#d79a90', r: .4 }), os });
  }
  function yeux(F, t, s) {
    const o = [.0668, CRANE + .0125, s * .031], R = .0152, ang = [0, .2, .22, .46, .5, .56, 1.1, 1.7], iris = t.iris || '#4a2f1c', cols = ['#050505', '#050505', iris, iris, '#20160f', '#e9e4de', '#e9e4de', '#b9aca4'].map(lineaire);
    F.grille(10, 7, (u, v) => { const a = ang[Math.round(v * 7)], b = u * TAU; return [o[0] + Math.cos(a) * R, o[1] + Math.sin(a) * Math.cos(b) * R, o[2] + Math.sin(a) * Math.sin(b) * R]; }, { m: mat(FIXE, { r: .12 }), os: auCrane, sens: -1, ombre: (p, u, v) => cols[Math.round(v * 7)] });
    // paupières : deux calottes de peau, bord supérieur sombre (cils)
    for (const [bas, haut, cil] of [[t.f ? .36 : .28, 1.5, t.f ? .08 : .22], [-.55, -1.5, .7]]) F.grille(6, 2, (u, v) => {
      const el = mixe(bas, haut, v), az = (u - .5) * 2.7, k = R * (1.1 + .1 * v), c = Math.cos(el * Math.cos(az * .55)); return [o[0] + c * Math.cos(az) * k, o[1] + Math.sin(el * Math.cos(az * .5)) * k, o[2] + c * Math.sin(az) * k];
    }, { ouvert: 1, m: mat(PEAU, { r: .6 }), os: auCrane, ombre: (p, u, v) => v < .01 ? cil : .86 });
    // sourcil
    const h = t.f ? .0385 : .0355, ep = t.f ? .0024 : .0037; F.boyau([.013, .024, .036, .05].map((z, i) => [[.0905, .0905, .0835, .0665][i], CRANE + h + [-.001, .002, .003, -.002][i], s * z, ep * [.8, 1.15, 1, .3][i]]), 4, 4, { m: mat(CHEV, { c: '#c8c8c8' }), os: auCrane });
  }
  function oreille(F, s, peau) {
    F.grille(F.n(8, 5, 5), 4, (u, v) => {
      const a = u * TAU, r = [1.02, .98, .8, .45, 0][Math.min(4, Math.floor(v * 4.01))] || 0, h = [0, .011, .0125, .006, .005][Math.round(v * 4)] ?? .005;
      return [-.006 + Math.cos(a) * .0165 * r - Math.sin(a) * .004, CRANE - .004 + Math.sin(a) * .031 * r * (1 - .12 * Math.sin(a + 2)), s * (.0715 + h - Math.cos(a) * .005 * r)];
    }, { m: peau, os: auCrane, sens: 1, ombre: (p, u, v) => v > .55 ? [.62, .5, .47] : [1, .9, .88] });
  }
  function barbe(F, t) {
    F.grille(F.n(20, 6, 10), F.n(7, 2, 4), (u, v) => {
      const az = (u - .5) * 2.9, haut = mixe(-.5, -.02, Math.pow(Math.abs(u - .5) * 2, 1.5)), el = mixe(-1.25, haut, v), p = visage(az, el, t, true), e = .0085 * Math.sin(borne(v * 1.05) * PI * .93 + .05) + .001;
      return posTete([p[0] + Math.cos(el) * Math.cos(az) * e + .004 * borne(Math.cos(az)), p[1] - .004, p[2] + Math.sin(az) * e]);
    }, { ouvert: 1, m: mat(CHEV), os: auCrane, ombre: (p, u, v) => .7 + .25 * Math.sin(u * 90) * Math.sin(v * 9) });
    if (F.fin) F.boyau([[.08, CRANE - .054, -.027, .003], [.1, CRANE - .0455, -.012, .0046], [.104, CRANE - .044, 0, .0036], [.1, CRANE - .0455, .012, .0046], [.08, CRANE - .054, .027, .003]], 5, 10, { m: mat(CHEV, { c: '#d0d0d0' }), os: auCrane });
  }

  // Rideau de cheveux autour de la nuque, du bord bas de la coque jusqu'à y = bas
  function rideau(F, bas, large, ouvre) {
    F.grille(F.n(28, 7), F.n(8, 2), (u, v) => {
      const az = ouvre + u * (TAU - 2 * ouvre), y = mixe(.045, bas, v), c = Math.cos(az), s = Math.sin(az), k = 1 + .03 * Math.sin(az * 14 + v * 2) * v, dos = -.012 - .02 * doux(.02, -.14, y) * (bas < -.15 ? 1 : 0);
      const r = mixe(1, large, doux(0, 1, v)) * k, pointe = 1 - .1 * doux(.75, 1, v); return posTete([dos + c * .1 * r * pointe, y + .012 * Math.sin(az * 9) * v, s * .0885 * r * pointe]);
    }, { ouvert: 1, m: mat(CHEV, { r: .42 }), os: p => [TETE, doux(1.3, 1.52, p[1]) * .8 + .2, 0, 0], ombre: (p, u, v) => meches(u * TAU, v) * mixe(1, .75, v) });
  }
  function cheveux(F, t) {
    const m = mat(CHEV, { r: .45 }), k = t.ch, nu = F.n(28, 7, 14), nv = F.n(8, 2, 4), ombre = (p, u, v) => meches(u * TAU, v); if (!k || k === 'rase' && !F.fin) return;
    const base = k === 'boucle' ? .03 : k === 'rase' ? .003 : t.f ? .014 : .011, chapeau = !!t.tete;
    const front = { court: .02, meche: -.05, carre: .32, long: .02, queue: -.04, chignon: 0, boucle: .1, rase: 0 }[k];
    coque(F, t, nu, nv, az => implantation(az, chapeau ? .1 : front) + .035 * Math.sin(az * 14), (az, el, v) => {
      const bord = doux(0, .16, v) , pole = Math.min(1, Math.cos(el) * 2.2); if (chapeau) return .001 + .006 * bord;
      let e = base * bord - .001 + .0022 * Math.sin(az * 23 + Math.sin(v * 5) * 2) * bord * pole;
      if (k === 'meche') e += pole * .021 * cloche(az - .25, .75) * doux(.5, 1, el) * doux(1.6, 1.1, el) + .006 * doux(.6, 1.1, el);
      if (k === 'court') e += .008 * doux(.4, .9, el) + .003 * Math.sin(az * 9 + el * 14) * bord * pole;
      if (k === 'boucle') e += .0075 * Math.sin(az * 9 + el * 3) * Math.sin(el * 13 + az * 2) * bord;
      return e;
    }, m, ombre);
    if (k === 'carre') rideau(F, -.1, 1.06, .98);
    if (k === 'long') rideau(F, -.29, 1.02, 1.12);
    if (k === 'queue') F.boyau([[-.09, .055, 0, .018], [-.135, .06, 0, .026], [-.158, .0, 0, .031], [-.15, -.09, 0, .027], [-.138, -.17, 0, .007]].map(([x, y, z, r]) => [x, y + CRANE - (chapeau ? .03 : 0), z, r]), F.n(12, 5), F.n(12, 3), { m, os: p => [TETE, .5 + .5 * doux(1.4, 1.6, p[1]), 0, 0], ombre: (p, u, v) => meches(u * TAU, v) });
    if (k === 'chignon') F.bloc([-.075, CRANE + .105, 0], [.038, .034, .04], F.n(14, 6), F.n(9, 3), { m, os: auCrane, ombre: (p, u, v) => meches(u * 9, v * 3) });
  }

  // Chapeaux et coiffes
  function coiffe(F, t) {
    const k = t.tete, nu = F.n(24, 7, 12), nv = F.n(6, 2, 3), ac = mat(ACC, { t: 1 }); if (!k) return;
    const visiere = (m, long, y0, chute) => F.grille(F.n(16, 4), F.n(5, 1), (u, v) => {
      const a = (u - .5) * 2.1, r = 1 + v * long * Math.pow(Math.cos((u - .5) * PI * .96), .55); return posTete([Math.cos(a) * .102 * (1 + (r - 1) * 1.05), y0 - v * chute - .014 * (Math.sin(a) ** 2) * (.3 + v), Math.sin(a) * .083 * (1 + (r - 1) * .32)]);
    }, { ouvert: 1, m, os: auCrane, ombre: (p, u, v) => v > .97 ? .8 : 1 });
    if (k === 'casquette') {
      coque(F, t, nu, nv, az => .58 - .3 * borne(-Math.cos(az)), (az, el, v) => .0125 + .009 * doux(1.2, 1.5, el) + (F.fin ? .0012 * Math.abs(Math.sin(az * 3)) : 0), ac, (p, u, v) => v < .1 ? .8 : F.fin ? .86 + .14 * Math.min(1, Math.abs(Math.sin(u * TAU * 3)) * 6) : 1); visiere(ac, .78, .07, .02);
      if (F.fin) F.bloc([-.004, CRANE + .1445, 0], [.008, .005, .008], 8, 4, { m: ac, os: auCrane });
    }
    if (k === 'bob' || k === 'paille') {
      const P = k === 'paille', m = P ? mat(FIXE, { c: '#e2c27c', r: .9 }) : ac, l = P ? .11 : .052; coque(F, t, nu, nv, () => .52, (az, el) => .014 + (P ? .01 : .006) * doux(.6, 1.1, el), m, (p, u, v) => P ? .84 + .16 * Math.sin(v * 60) : v < .12 ? .8 : 1);
      F.grille(nu, F.n(5, 1), (u, v) => { const a = u * TAU, d = v * l; return posTete([Math.cos(a) * (.1 + d), .066 - d * (P ? .16 : .62) + (P ? .012 * Math.sin(a * 2 + 1) * v : 0), Math.sin(a) * (.084 + d)]); }, { m, os: auCrane, sens: 1, ombre: (p, u, v) => P ? .82 + .18 * Math.sin(v * 24) : .92 });
      if (P) F.tube([[CRANE + .066, 0, 0, .106, .089], [CRANE + .088, 0, 0, .1, .084]], nu, 1, { m: ac, os: auCrane });
    }
    if (k === 'stetson') { // chapeau de cow-boy : calotte pincée, large bord relevé sur les côtés
      const m = mat(ACC, { t: 1, r: .8 }), n = F.n(30, 10); coque(F, t, n, F.n(9, 3), () => .5, (az, el) => .016 + .052 * doux(.55, 1.2, el) - .03 * doux(1.2, 1.55, el) * (1 - Math.abs(Math.cos(az)) * .4), m, (p, u, v) => v < .1 ? .75 : 1);
      F.grille(n, F.n(6, 2), (u, v) => { const a = u * TAU, d = v * .125, c = Math.abs(Math.sin(a)); return posTete([Math.cos(a) * (.102 + d * 1.05), .064 - v * v * .03 * (1 - c) + v * v * .066 * c * c, Math.sin(a) * (.086 + d * .82)]); }, { m, os: auCrane, sens: 1, ombre: (p, u, v) => v > .94 ? .75 : 1 });
      F.tube([[CRANE + .064, 0, 0, .108, .091], [CRANE + .09, 0, 0, .107, .09]], n, 1, { m: mat(FIXE, { c: '#2a1a10', r: .5 }), os: auCrane });
    }
    if (k === 'bonnet') {
      const cotes = az => .0016 * Math.sin(az * 26) * (F.fin ? 1 : 0); coque(F, t, F.n(52, 9, 14), nv, az => .42 - .32 * borne(-Math.cos(az) + .2), (az, el) => .015 + .013 * doux(1, 1.5, el) + cotes(az), ac, (p, u) => .86 + .14 * Math.sin(u * TAU * 26));
      coque(F, t, F.n(52, 9, 14), 2, az => .4 - .32 * borne(-Math.cos(az) + .2), (az, el, v) => v > .6 ? .01 : .0225 + cotes(az), ac, (p, u, v) => v > .4 ? .7 : .9); F.bloc([-.004, CRANE + .165, 0], [.026, .024, .026], F.n(10, 5), F.n(7, 3), { m: ac, os: auCrane, ombre: (p, u, v) => .8 + .25 * Math.sin(u * 40) * Math.sin(v * 20) });
    }
    if (k === 'bandeau') { F.tube([[CRANE + .046, -.002, 0, .1035, .0865], [CRANE + .06, -.002, 0, .1065, .088], [CRANE + .078, -.002, 0, .101, .084]], nu, F.n(3, 1), { m: mat(ACC, { t: 1 }), os: auCrane, ombre: (p, u) => .9 + .1 * Math.sin(u * 50) }); if (F.fin) for (const s of [1, -1]) F.boyau([[-.108, CRANE + .06, 0, .009], [-.125, CRANE + .055, s * .02, .012], [-.13, CRANE + .03, s * .034, .005]], 6, 5, { m: mat(ACC, { t: 1 }), os: auCrane }); }
    if (k === 'capuche') {
      const m = mat(HAUT); F.grille(F.n(26, 8), F.n(12, 3), (u, v) => { // du bord du visage vers la nuque
        const a = u * TAU, f = v * PI * .5, r = Math.cos(f * .94), dos = Math.sin(f); return posTete([.064 - dos * .187 - .012 * Math.cos(a) * (1 - v), -.012 + Math.cos(a) * .137 * r + .012 * (1 - v), Math.sin(a) * .108 * r * (1 - .1 * borne(-Math.cos(a)))]);
      }, { m, os: p => [TETE, doux(1.42, 1.58, p[1]) * .7 + .3, 0, 0], ombre: (p, u, v) => v < .09 ? .45 : .94 + .06 * Math.sin(u * 30 + v * 6) });
    }
    if (k === 'casque') {
      const m = mat(ACC, { r: .18 }), noir = mat(FIXE, { c: '#0a0d12', r: .08, k: .4 }), c = CRANE + .002;
      F.grille(F.n(30, 9), F.n(16, 5), (u, v) => { const a = u * TAU, e = mixe(-1.02, PI / 2, v), men = .016 * borne(Math.cos(a)) * borne(-Math.sin(e)); return [Math.cos(e) * Math.cos(a) * .137 - .004 + men, c + Math.sin(e) * .15 + .006, Math.cos(e) * Math.sin(a) * .119]; }, { m, os: auCrane, ombre: p => p[1] < CRANE - .11 ? .5 : 1 });
      F.grille(F.n(18, 4), F.n(6, 1), (u, v) => { const a = (u - .5) * 2.35, e = mixe(-.27, .42, v); return [Math.cos(e) * Math.cos(a) * .1405 - .003, c + Math.sin(e) * .154 + .006, Math.cos(e) * Math.sin(a) * .1225]; }, { ouvert: 1, m: noir, os: auCrane });
      if (F.fin) { for (const s of [1, -1]) F.bloc([.012, c + .012, s * .121], [.017, .017, .007], 12, 5, { m: noir, os: auCrane }); F.boyau([[.108, c + .1, 0, .004], [.03, c + .148, 0, .012], [-.06, c + .14, 0, .012], [-.115, c + .09, 0, .004]], 8, 8, { m: mat(FIXE, { c: '#ffffff', r: .2 }), os: auCrane }); }
    }
  }
  function lunettes(F, t) {
    if (!t.lunettes || !F.q) return; if (!F.fin) { if (t.lunettes === 'soleil') for (const s of [1, -1]) F.grille(1, 1, (u, v) => [.0965 - Math.abs(.0315 + (u - .5) * .038) * .16, CRANE + .012 + (v - .5) * .031, s * (.0315 + (u - .5) * .038)], { ouvert: 1, m: mat(FIXE, { c: '#15100c', r: .08 }), os: auCrane, sens: 1 }); return; } const soleil = t.lunettes === 'soleil', noir = mat(FIXE, { c: '#0c0c0e', r: .3 });
    for (const s of [1, -1]) {
      const o = z => [.0935 - Math.max(0, z - .031) * .35, CRANE + .0115]; F.grille(16, 1, (u, v) => { const a = u * TAU, r = v ? .0165 : .0195, z = .0315 + Math.cos(a) * r * 1.16, [x, y] = o(z); return [x + .001, y + Math.sin(a) * r * .92, s * z]; }, { m: noir, os: auCrane, sens: 1 });
      if (soleil) F.grille(12, 1, (u, v) => { const a = u * TAU, r = v ? 0 : .018, z = .0315 + Math.cos(a) * r * 1.16, [x, y] = o(z); return [x, y + Math.sin(a) * r * .92, s * z]; }, { m: mat(FIXE, { c: '#15100c', r: .05, k: .5 }), os: auCrane, sens: 1 });
      F.boyau([[.086, CRANE + .017, s * .053, .0018], [.05, CRANE + .017, s * .0755, .0018], [-.008, CRANE + .013, s * .0815, .0018]], 4, 5, { m: noir, os: auCrane });
    }
    F.boyau([[.0945, CRANE + .0145, -.012, .0017], [.099, CRANE + .0165, 0, .0017], [.0945, CRANE + .0145, .012, .0017]], 4, 4, { m: noir, os: auCrane });
  }

  // Plis de tissu : petites vagues obliques, plus fortes près de y0
  const plis = (amp, y0, larg, f = 60) => (a, v, y) => amp * cloche(y - y0, larg) * Math.sin(y * f + Math.sin(a * 2 + y0 * 9) * 1.7 + a);
  const somme = (...f) => (a, v, y) => f.reduce((s, g) => s + g(a, v, y), 0);

  // Gabarit du buste : [y, x, rayon x, rayon z] ; g = ampleur ajoutée par le vêtement
  const buste = (t, g, bas) => {
    const H = [[.86, 0, .122, .168], [.96, .003, .12, .163], [1.06, .006, .117, .158], [1.17, .006, .12, .172], [1.28, .002, .121, .184], [1.35, -.006, .114, .194], [1.39, -.01, .1, .184], [1.425, -.013, .082, .148], [1.452, -.014, .068, .105], [1.474, -.012, .058, .066]];
    const D = [[.86, 0, .124, .172], [.96, 0, .112, .156], [1.06, .003, .096, .13], [1.17, .004, .102, .14], [1.28, .004, .108, .153], [1.35, -.005, .098, .163], [1.39, -.009, .087, .155], [1.425, -.012, .072, .123], [1.452, -.013, .06, .086], [1.474, -.012, .053, .06]];
    return (t.f ? D : H).filter(q => q[0] >= bas - .001).map(([y, x, a, b]) => { const k = y > 1.43 ? .45 : 1; return [y, x, 0, a + g * k, b + g * k * .9, 2.35]; });
  };
  const poitrine = t => (a, v, y) => t.f ? .026 * cloche(y - 1.255, .042) * (cloche(a - .5, .3) + cloche(a > PI ? a - TAU + .5 : a + .5, .3)) : .007 * cloche(y - 1.3, .05) * borne(Math.cos(a));
  const ombreBuste = p => (1 - .36 * doux(.12, .18, Math.abs(p[2])) * doux(1.08, 1.24, p[1]) * doux(1.42, 1.34, p[1]) - .2 * doux(.92, .86, p[1])) * (1 - .13 * doux(.1, 1, Math.sin(p[1] * 34 + Math.sin(p[2] * 13 + 1) * 1.7 + p[2] * 7)) * doux(1.3, 1.1, p[1]));

  const zEpaule = t => t.f ? .15 : .177;
  // Un bras : manche (jusqu'à y = fin) puis peau, et main
  function bras(F, t, s, manche) {
    const z = s * zEpaule(t), e = t.f ? .93 : 1.1, os = auBras(z), nu = F.n(10, 4, 6), g = manche.g || 0, peau = mat(PEAU, { r: .55 }), fin = manche.fin;
    const R = [[EPAULE + .026, .002], [EPAULE + .018, .028], [EPAULE - .004, .044], [EPAULE - .05, .05], [EPAULE - .15, .046], [COUDE + .03, .041], [COUDE - .03, .0405], [COUDE - .1, .039], [POIGNET + .06, .031], [POIGNET, .0265]].map(([y, r]) => [y, r * e]);
    const rayon = y => { for (let i = 1; i < R.length; i++) if (y >= R[i][0]) { const k = (y - R[i][0]) / (R[i - 1][0] - R[i][0]); return mixe(R[i][1], R[i - 1][1], k); } return R[R.length - 1][1]; };
    const large = y => rayon(y) + g * doux(EPAULE + .03, EPAULE - .08, y) + (manche.evase || 0) * doux(EPAULE - .05, fin, y);
    const cles = R.filter(q => q[0] > fin + .012).map(q => q[0]).concat(fin).map(y => [y, -.005, z - s * .03 * doux(EPAULE - .04, EPAULE + .03, y), large(y), large(y)]);
    const cotes = manche.boudin ? (a, v, y) => .009 * Math.abs(Math.sin((y - fin) * 46)) - .003 : somme(plis(.006, COUDE, .07, 62), plis(.0045, fin + .05, .055, 75));
    F.tube(cles, nu, F.n(fin < 1 ? 14 : 7, fin < 1 ? 3 : 2, fin < 1 ? 6 : 4), { m: manche.m || mat(HAUT), os, pli: F.q ? cotes : null, ombre: p => (.76 + .24 * doux(-.035, .035, (p[2] - z) * s)) * (p[1] < fin + .012 ? .72 : 1) * (1 - .22 * cloche(p[1] - COUDE - .01, .02) * borne(p[0] * 30)) });
    if (F.fin && fin < 1 && !manche.sansPoignet) F.tube([[fin + .035, -.005, z, large(fin) * .98, large(fin) * .98], [fin + .02, -.005, z, large(fin) * 1.1 + .002, large(fin) * 1.1 + .002], [fin - .004, -.005, z, large(fin) * 1.02, large(fin) * 1.02]], nu, 3, { m: manche.poignet || manche.m || mat(HAUT), os, ombre: () => .84 });
    if (fin > .9) F.tube([[fin + .03, -.005, z, rayon(fin + .03), rayon(fin + .03)], ...R.filter(q => q[0] < fin + .01).map(([y, r]) => [y, -.005, z, r * 1.04, r * .97]), [POIGNET - .02, -.004, z, .028 * e, .021 * e]], nu, F.n(8, 2, 4), { m: peau, os, ombre: p => p[1] > fin - .02 ? .6 : 1 });
    main(F, t, s, z, e, fin > .9 ? peau : manche.gant || peau, manche.poing && s > 0);
  }
  function main(F, t, s, z, e0, m, poing) {
    const e = e0 * 1.06, os = auPoignet(z), y = POIGNET - .005, dir = -s; // la paume regarde la hanche
    if (!F.fin) { F.bloc([.004, y - .062, z], poing ? [.042, .056, .034] : [.038, .088, .019], F.n(3, 3, 5), F.n(2, 2, 3), { m, os }); if (F.q) F.bloc([.04, y - .046, z + dir * .012], [.012, .034, .011], 4, 2, { m, os, rz: .35 }); return; }
    F.tube([[y + .02, -.004, z, .027 * e, .02 * e], [y - .015, -.002, z, .032 * e, .0175 * e], [y - .05, .002, z, .041 * e, .0165 * e], [y - .08, .002, z, .04 * e, .0145 * e], [y - .092, .002, z, .032 * e, .004]], 8, 5, { m, os });
    const L = [.062, .074, .07, .054];
    for (let k = 0; k < 4; k++) {
      const x = (.031 - k * .0195) * e, r = .0091 * e, l = L[k] * e, c = poing ? 1 : .22 + k * .05, y0 = y - .082, d = dir * l;
      const pts = poing ? [[x, y0 + .006, z, r], [x, y0 - .02, z + dir * .012, r], [x, y0 - .017, z + dir * .034, r], [x, y0 + .008, z + dir * .036, r * .9], [x, y0 + .013, z + dir * .026, r * .3]] : [[x, y0 + .008, z, r], [x * 1.04, y0 - l * .42, z + d * c * .14, r], [x * 1.05, y0 - l * .8, z + d * c * .5, r * .9], [x * 1.05, y0 - l * .97, z + d * c * .72, r * .35]];
      F.boyau(pts, 4, poing ? 4 : 3, { m, os, ombre: (p, u, v) => .86 + .14 * v });
    }
    F.boyau(poing ? [[.028 * e, y - .03, z + dir * .004, .012], [.044 * e, y - .062, z + dir * .02, .0105], [.03 * e, y - .083, z + dir * .042, .0095], [.012 * e, y - .087, z + dir * .044, .004]] : [[.024 * e, y - .02, z + dir * .004, .012 * e], [.043 * e, y - .05, z + dir * .013, .0105 * e], [.052 * e, y - .078, z + dir * .018, .0095 * e], [.053 * e, y - .096, z + dir * .02, .004]], 5, 4, { m, os });
  }

  // Jambes : pantalon, short ou jambe nue, puis chaussure
  function jambe(F, t, s) {
    const z = s * (t.f ? .085 : .087), os = aJambe(z), nu = F.n(12, 4, 6), k = t.bas, f = t.f ? .98 : 1.05, nue = /short|jupe|plissee|robe/.test(k), peau = k === 'plissee' && t.bas2 ? t.bas2 : mat(PEAU, { r: .55 });
    const inter = p => .66 + .34 * doux(-.035, .045, (p[2] - z) * s);
    if (nue) F.tube([[.8, 0, z, .078, .078], [.65, .002, z, .067, .066], [.55, .003, z, .055, .054], [.5, .006, z, .053, .05], [.44, 0, z, .05, .048], [.34, -.01, z, .054, .05], [.2, -.006, z, .038, .036], [.11, -.004, z, .031, .031], [.05, -.004, z, .034, .032]].map(q => q.map((v, i) => i > 2 ? v * f : v)), nu, F.n(12, 3, 6), { m: peau, os, ombre: inter });
    if (/jean|droit|legging|short/.test(k)) {
      const g = { jean: .004, droit: t.combi ? .024 : .014, legging: -.006, short: .016 }[k], S = k === 'short', bas = S ? .5 : k === 'legging' ? .12 : .055;
      const C = [[1.0, 0, z, .012, .012], [.985, 0, z, .055, .055], [.94, 0, z, .084, .08], [.86, .0, z, .09, .084], [.74, .002, z, .083, .078], [.62, .003, z, .072, .068]].concat(S ? [[.54, .002, z, .076, .073], [.5, .002, z, .078, .075]] : [[.5, .005, z, .062, .06], [.38, -.006, z, .062, .057], [.22, -.004, z, .053, .05], [bas + .05, -.002, z, .052, .05], [bas, .003, z, .054, .052]]);
      F.tube(C.map(q => [q[0], q[1], q[2], q[3] * f + g, q[4] * f + g]), nu, F.n(S ? 7 : 16, S ? 2 : 4, S ? 3 : 7), {
        m: t.mBas || mat(BAS), os, pli: F.q ? somme(plis(.005, .52, .06, 55), plis(k === 'legging' ? 0 : .008, .13, .05, 85), plis(.004, .84, .06, 45)) : null,
        ombre: p => inter(p) * (p[1] < bas + .012 ? .7 : 1) * (1 - .16 * cloche(p[1] - .5, .03) * borne(-p[0] * 40)) * (k === 'legging' ? 1 : 1 - .2 * doux(.3, .9, Math.sin(p[1] * 85 + (p[2] - z) * 30)) * cloche(p[1] - .13, .06)),
      });
    }
    chaussure(F, t, s, z);
  }
  function chaussure(F, t, s, z) {
    const os = auPied(z), type = t.chaus || 'basket', m = type === 'basket' ? mat(CHAUS, { r: .6 }) : mat(FIXE, { c: t.cuirChaus || (type === 'botte' ? '#1b1512' : '#15110f'), r: type === 'ville' ? .22 : .45 }), nu = F.n(10, 4, 6), k = t.f ? .94 : 1.04;
    // profil : [x, dessus, demi-largeur]
    const c = courbe([[-.077, .055, .014], [-.068, .088, .03], [-.03, .108, .037], [.03, .1, .037], [.08, .072, .043], [.13, .056, .046], [.168, .043, .037], [.19, .03, .012]]), dehors = x => s * .006 * doux(.02, .16, x);
    const coupe = (b, h, g) => (u, v) => { const [x, y, w] = c(v), a = u * TAU, S = Math.sin(a), C = Math.cos(a), H = h ? h : y; return [x * k + (v > .5 ? g : -g) * .6, S > 0 ? b + (H - b) * Math.pow(S, .75) : b + S * .004, z + dehors(x) + Math.sign(C) * Math.pow(Math.abs(C), .7) * (w + g) * k * (S > 0 ? 1 - .3 * S * doux(.1, .0, x) : 1)]; };
    F.grille(nu, F.n(9, 2, 5), coupe(.016, 0, 0), { m, os, ombre: p => p[1] > .085 ? .6 : 1 });
    if (F.fin) {
      F.grille(10, 8, coupe(.004, .025, .004), { m: mat(FIXE, { c: type === 'basket' ? '#eeeeea' : '#0b0a0a', r: .7 }), os });
      if (type === 'basket') for (let i = 0; i < 3; i++) F.boyau([[(.045 + i * .017) * k, .093 - i * .0085, z - .019, .0028], [(.05 + i * .017) * k, .0995 - i * .0095, z, .0032], [(.045 + i * .017) * k, .093 - i * .0085, z + .019, .0028]], 3, 2, { m: mat(FIXE, { c: '#f4f4f0' }), os });
    }
    if (type === 'botte') F.tube([[.4, -.006, z, .066, .062], [.39, -.006, z, .063, .059], [.3, -.01, z, .064, .059], [.18, -.006, z, .048, .044], [.1, -.002, z, .05, .042], [.06, 0, z, .055, .04]], nu, F.n(9, 2, 4), { m, os: p => [JAMBE, 1, doux(.16, .07, p[1]), z], pli: plis(.003, .14, .05, 110), ombre: p => p[1] > .392 ? .6 : 1 });
  }
  // Jupes et bas de robe : t.ourlet = hauteur du bas
  function jupe(F, t) {
    const b = t.ourlet || .54, plisse = t.bas === 'plissee', n = plisse ? 18 : 7, amp = plisse ? .008 : .007;
    F.tube([[1.035, .002, 0, .1, .131, 2.2], [.98, 0, 0, .113, .152, 2.2], [.9, 0, 0, .117, .16, 2.2], [.82, 0, 0, .131, .18, 2.2], [mixe(.82, b, .5), .002, 0, .148 + (plisse ? .02 : 0), .2, 2.1], [b, .004, 0, .165 + (plisse ? .04 : .012), .222, 2]], F.n(plisse ? 54 : 30, 7, plisse ? 18 : 12), F.n(7, 2, 4), {
      m: t.mJupe || mat(t.bas === 'robe' ? HAUT : BAS), os: aJupe, pli: F.q ? (a, v) => amp * Math.sin(a * n + (plisse ? 0 : Math.sin(v * 4))) * doux(.1, .8, v) : null, ombre: (p, u, v) => (F.fin ? .84 + .16 * Math.sin(u * TAU * n) * doux(.1, .6, v) : 1) * (v > .97 ? .8 : 1),
    });
  }

  // Cols
  function col(F, t, k, m) {
    if (!F.fin) return;
    const bord = (cles, de, a, nv = 3, o = {}) => F.tube(cles, 20, nv, { de, a, ouvert: de ? 1 : 0, m, os: p => [TETE, .15 * doux(1.44, 1.5, p[1]), 0, 0], ...o });
    if (k === 'rond') bord([[1.452, -.012, 0, .063, .078], [1.468, -.012, 0, .0605, .068], [1.476, -.012, 0, .053, .057]], 0, TAU, 3, { ombre: () => .82 });
    if (k === 'montant') bord([[1.44, -.012, 0, .07, .083], [1.48, -.012, 0, .067, .071], [1.525, -.014, 0, .068, .069], [1.528, -.014, 0, .061, .062], [1.47, -.012, 0, .058, .06]], .34, TAU - .34, 6, { ombre: (p, u, v) => v > .7 ? .5 : .95 });
    if (k === 'chemise') { bord([[1.462, -.012, 0, .056, .06], [1.505, -.013, 0, .057, .059], [1.51, -.013, 0, .062, .064], [1.462, -.014, 0, .079, .092]], .2, TAU - .2, 6, { ombre: (p, u, v) => v > .55 ? 1 : .8 }); }
    if (k === 'capuche') { // capuche rabattue dans le dos
      F.grille(18, 7, (u, v) => { const a = .55 + u * (TAU - 1.1), d = borne(-Math.cos(a)), b = v * TAU, r = .02 + .026 * d; return [-.012 + Math.cos(a) * (.07 + .028 * d) + Math.cos(b) * Math.cos(a) * r, 1.468 - .005 * d + Math.sin(b) * r * .95 - .03 * d * borne(Math.cos(b)), Math.sin(a) * (.079 + .014 * d) + Math.cos(b) * Math.sin(a) * r]; }, { ouvert: 1, m, os: auTorse, ombre: (p, u, v) => .85 + .15 * Math.sin(v * TAU) });
      for (const s of [1, -1]) F.boyau([[.06, 1.448, s * .035, .003], [.101, 1.4, s * .034, .003], [.122, 1.32, s * .036, .003], [.124, 1.285, s * .036, .0045]], 5, 6, { m: mat(FIXE, { c: '#e8e6e0' }), os: auTorse });
    }
  }
  // Fermeture ou patte de boutonnage devant ; suit la surface du buste
  const devant = (t, g) => { const c = buste(t, g, .8); return (y, z = 0) => { for (let i = 1; i < c.length; i++) if (y <= c[i][0]) { const k = (y - c[i - 1][0]) / (c[i][0] - c[i - 1][0]), rx = mixe(c[i - 1][3], c[i][3], k), rz = mixe(c[i - 1][4], c[i][4], k); return mixe(c[i - 1][1], c[i][1], k) + rx * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z / rz), 2.35)), 1 / 2.35) + poitrine(t)(Math.atan2(z / rz, 1), 0, y); } return .06; }; };
  const bande = (F, t, g, y0, y1, l, m, dz = 0) => { const d = devant(t, g); F.grille(2, 12, (u, v) => { const y = mixe(y0, y1, v), z = dz + (u - .5) * l; return [d(y, z) + .0035, y, z]; }, { ouvert: 1, m, os: aJupe, sens: 1 }); };
  const boutons = (F, t, g, ys, m, dz = 0) => { const d = devant(t, g); for (const y of ys) F.bloc([d(y, dz) + .004, y, dz], [.004, .0065, .0065], 8, 4, { m, os: aJupe }); };

  // Buste complet selon le vêtement
  function haut(F, t) {
    const k = t.haut, nu = F.n(22, 7, 12), nv = F.n(17, 4, 8), H = mat(HAUT), blanc = mat(FIXE, { c: t.chemise || '#e9edf1', t: 1 }), P = poitrine(t), metal = mat(FIXE, { c: '#b8bcc2', r: .3, k: .8 }), noir = mat(FIXE, { c: '#141518', r: .5 });
    const corps = (g, bas, m, o, rangs = nv) => F.tube(buste(t, g, bas), nu, rangs, { m, os: aJupe, pli: F.q ? somme(P, plis(.0075, .97, .09, 38), plis(.005, 1.15, .07, 46), (o && o.pli) || (() => 0)) : P, ombre: ombreBuste });
    const deuxBras = o => { for (const s of [1, -1]) bras(F, t, s, { ...o, poing: t.poing }); };
    // veste ouverte devant : fente = demi-angle de l'ouverture ; bas = hauteur de l'ourlet
    const ouverte = (g, bas, fente, m) => {
      const c = buste(t, g, .86); if (bas < .86) c.unshift([bas, .0, 0, .14 + g, .19 + g, 2.2], [mixe(bas, .86, .55), 0, 0, .13 + g, .177 + g, 2.3]);
      F.tube(c, nu, nv + (bas < .8 ? F.n(6, 1) : 0), { de: fente, a: TAU - fente, ouvert: 1, m, os: aJupe, sens: 0, pli: F.fin ? somme(P, plis(.004, 1.02, .08, 55), (a, v, y) => .008 * Math.sin(a * 5 + 1) * doux(.85, .6, y)) : P, ombre: (p, u) => ombreBuste(p) * (Math.abs(u - .5) > .485 ? .7 : 1) });
    };
    const revers = (g, y0, y1, fente, m) => { if (!F.fin) return; const d = devant(t, g); for (const s of [1, -1]) F.grille(4, 8, (u, v) => { const y = mixe(y0, y1, v), l = .008 + .05 * Math.sin(Math.pow(v, 1.6) * PI * .86) + .006, z = s * (mixe(.012, .046, v * v) + u * l); return [d(y, z) + .009 * (1 - Math.pow(u * 2 - 1, 2)) + .006, y, z]; }, { ouvert: 1, m, os: auTorse, sens: s, ombre: (p, u) => u > .9 ? .72 : 1 }); };
    const ourlet = (a, v, y) => .012 * doux(1.0, .85, y) * (1 + .5 * Math.sin(a * 5 + 1)); // le bas du t-shirt flotte
    if (k === 'tshirt') { corps(.015, .84, H, { pli: ourlet }); deuxBras({ fin: 1.175, g: .01, evase: .016 }); col(F, t, 'rond', H); }
    if (k === 'polo') { corps(.013, .84, H, { pli: ourlet }); deuxBras({ fin: 1.185, g: .009, evase: .012 }); col(F, t, 'chemise', mat(ACC, { t: 1 })); if (F.fin) { bande(F, t, .013, 1.3, 1.455, .026, H); boutons(F, t, .015, [1.33, 1.38, 1.43], blanc); } }
    if (k === 'debardeur') { corps(.01, .86, H, { pli: ourlet }); for (const s of [1, -1]) bras(F, t, s, { fin: 1.36, g: .002 }); col(F, t, 'rond', H); }
    if (k === 'sweat') {
      corps(.024, .86, H); deuxBras({ fin: .885, g: .015 }); if (t.tete !== 'capuche') col(F, t, 'capuche', H); else col(F, t, 'rond', H);
      if (F.fin) { F.tube([[.9, 0, 0, .147, .192, 2.35], [.87, 0, 0, .15, .195, 2.35], [.845, 0, 0, .14, .185, 2.35]], 40, 3, { m: H, os: auTorse, ombre: (p, u) => .76 + .12 * Math.sin(u * TAU * 40) }); const d = devant(t, .024); F.grille(8, 4, (u, v) => { const y = mixe(.925, 1.045, v), z = (u - .5) * mixe(.25, .15, v); return [d(y, z) + .01 * Math.sin(PI * borne(v * 1.15)) + .004, y, z]; }, { ouvert: 1, m: H, os: auTorse, sens: 1, ombre: (p, u, v) => u < .05 || u > .95 || v > .95 ? .6 : .93 }); }
    }
    if (k === 'veste' || k === 'cuir') {
      const m = k === 'cuir' ? mat(HAUT, { r: .34 }) : H, dessous = mat(FIXE, { c: k === 'cuir' ? '#cfcac0' : '#e4e2dc', t: 1 }); corps(.002, .86, dessous, 0, F.n(8, 3)); ouverte(.02, .86, .42, m); deuxBras({ fin: .88, g: .013, m }); col(F, t, 'montant', m); col(F, t, 'rond', dessous);
      if (F.fin) { const d = devant(t, .022); for (const s of [1, -1]) { F.boyau([.87, 1.05, 1.25, 1.4].map(y => [d(y, .062) + .002, y, s * .06, .0032]), 3, 7, { m: metal, os: auTorse }); F.grille(5, 1, (u, v) => { const y = 1.0 + u * .06 + v * .012, z = s * (.085 + u * .035 - v * .004); return [d(y, z) + .005, y, z]; }, { ouvert: 1, m: noir, os: auTorse, sens: s }); } F.tube([[.895, 0, 0, .143, .188, 2.35], [.868, 0, 0, .147, .192, 2.35], [.845, 0, 0, .138, .182, 2.35]], 40, 3, { de: .42, a: TAU - .42, ouvert: 1, m, os: auTorse, ombre: (p, u) => .72 + .1 * Math.sin(u * 220) }); }
    }
    if (k === 'costume') {
      corps(-.001, .86, blanc, 0, F.n(8, 3)); ouverte(.014, .76, .16, H); deuxBras({ fin: .885, g: .006, poignet: blanc }); col(F, t, 'chemise', blanc); revers(.014, 1.06, 1.43, .16, mat(HAUT, { c: '#d8d8d8' }));
      if (F.fin) { const d = devant(t, .004); F.grille(2, 9, (u, v) => { const y = mixe(1.07, 1.462, v), l = v > .9 ? .017 : mixe(.036, .017, v * 1.1), z = (u - .5) * l; return [d(y) + .006 + (v > .88 ? .005 : 0), y, z]; }, { ouvert: 1, m: mat(ACC, { r: .5, t: 1 }), os: auTorse, sens: 1 }); boutons(F, t, .017, [1.0, .92], noir, .006); }
    }
    if (k === 'manteau') {
      ouverte(.028, t.long || .5, .02, H); deuxBras({ fin: .885, g: .017, gant: t.gant && mat(FIXE, { c: t.gant, t: 1 }) }); if (t.tete !== 'capuche') { col(F, t, 'montant', H); revers(.022, 1.2, 1.43, .1, H); if (F.fin) col(F, t, 'rond', mat(ACC, { t: 1 })); } else col(F, t, 'rond', H);
      if (F.fin) { bande(F, t, .03, .86, 1.24, .04, mat(HAUT, { c: '#dddddd' })); boutons(F, t, .033, [.9, 1, 1.1, 1.2], noir, .004); if (t.ceinture) { F.tube([[1.03, .003, 0, .136, .174, 2.35], [1.05, .003, 0, .141, .178, 2.35], [1.07, .003, 0, .136, .174, 2.35]], 28, 2, { m: mat(HAUT, { c: '#b0b0b0' }), os: auTorse }); F.bloc([.14, 1.05, .01], [.008, .024, .026], 8, 4, { m: metal, os: auTorse }, 5); } }
    }
    if (k === 'doudoune') { const boud = (a, v, y) => .014 * Math.abs(Math.sin((y - .86) * 38)) - .004; const D = mat(HAUT, { r: .5, t: 0 }), creux = p => ombreBuste(p) * (.62 + .38 * doux(0, .35, Math.abs(Math.sin((p[1] - .86) * 38)))); const dc = buste(t, .036, .86); if (t.long) dc.unshift([t.long, 0, 0, .152, .202, 2.3], [mixe(t.long, .86, .6), 0, 0, .158, .205, 2.3]); F.tube(dc, nu, F.n(26, 5, 15), { m: D, os: aJupe, pli: somme(P, boud), ombre: creux }); deuxBras({ fin: .88, g: .026, boudin: 1, m: D, gant: t.gant && mat(FIXE, { c: t.gant, t: 1 }) }); col(F, t, 'montant', H); if (F.fin) bande(F, t, .047, .87, 1.44, .012, metal); }
    if (k === 'gilet') { corps(0, .86, blanc, 0, F.n(8, 3)); ouverte(.008, .9, .24, H); deuxBras({ fin: .885, g: .005, m: blanc }); col(F, t, 'chemise', blanc); if (F.fin) { bande(F, t, .01, .9, 1.24, .05, H); boutons(F, t, .013, [.95, 1.03, 1.11, 1.19], metal); for (const s of [1, -1]) F.bloc([.052, 1.462, s * .02], [.008, .013, .019], 8, 5, { m: noir, os: auTorse }, 2.6); F.bloc([.057, 1.462, 0], [.007, .008, .007], 6, 4, { m: noir, os: auTorse }); } }
    if (k === 'happi') { corps(0, .86, mat(FIXE, { c: '#17181c', t: 1 })); ouverte(.02, .78, .3, H); deuxBras({ fin: 1.0, g: .012, evase: .022, sansPoignet: 1 }); if (F.fin) { const d = devant(t, .02); for (const s of [1, -1]) F.grille(2, 14, (u, v) => { const y = mixe(.88, 1.45, v), z = s * (mixe(.036, .045, v) + u * .034) * (v > .85 ? 1.1 : 1); return [d(y, z) + .007, y, z]; }, { ouvert: 1, m: mat(ACC, { t: 1 }), os: auTorse, sens: s }); } }
    if (k === 'combi' || k === 'chasuble') {
      const C = k === 'chasuble'; corps(.008, .87, H); deuxBras({ fin: .885, g: .009, gant: C ? 0 : mat(FIXE, { c: '#20242a', r: .7 }) }); col(F, t, 'montant', H); const clair = mat(FIXE, { c: '#dfe6ea', r: .25, l: .1 }), bandeau = C ? clair : mat(ACC, { t: 1 });
      const tour = (y, h, g) => F.tube([y - h, y + h].map(Y => { const q = buste(t, g, .8), i = Math.max(1, q.findIndex(e => e[0] >= Y)), a = q[i - 1], b = q[i], f = borne((Y - a[0]) / (b[0] - a[0])); return a.map((v, j) => mixe(v, b[j], f)); }), nu, 1, { m: bandeau, os: auTorse, pli: P });
      if (C) { tour(1.0, .022, .0195); tour(1.16, .022, .0185); if (F.fin) for (const s of [1, -1]) for (const [y, r] of [[1.2, .061], [1.0, .054]]) F.tube([[y + .02, -.005, s * zEpaule(t), r, r], [y - .02, -.005, s * zEpaule(t), r, r]], 12, 1, { m: clair, os: auBras(s * zEpaule(t)) }); }
      else { tour(1.02, .019, .0165); if (F.fin) { F.bloc([.137, 1.02, 0], [.007, .02, .026], 8, 4, { m: metal, os: auTorse }, 5); bande(F, t, .013, 1.05, 1.45, .009, metal); F.bloc([.126, 1.3, -.075], [.006, .02, .034], 8, 4, { m: mat(FIXE, { c: '#ffffff' }), os: auTorse, rz: .1 }, 5); for (const s of [1, -1]) F.tube([[EPAULE - .02, -.005, s * zEpaule(t), .0655, .0655], [EPAULE - .06, -.005, s * zEpaule(t), .065, .065]], 12, 1, { m: bandeau, os: auBras(s * zEpaule(t)) }); } }
    }
  }
  function bassin(F, t) {
    if (/jupe|plissee|robe/.test(t.bas)) { jupe(F, t); return; }
    F.tube([[.8, 0, 0, .02, .02], [.815, 0, 0, .06, .07], [.86, 0, 0, .1, .135], [.93, -.003, 0, .112, .157], [1.0, 0, 0, .106, .15], [1.03, 0, 0, .1, .142]].map(q => [q[0], q[1], q[2], q[3] + (t.combi ? .012 : 0), q[4] + (t.combi ? .012 : 0), 2.3]), F.n(16, 6), F.n(5, 2), { m: t.mBas || mat(BAS), os: auTorse, ombre: p => mixe(.55, 1, doux(.8, .9, p[1])) });
  }

  /* Accessoires. MAIN_D et MAIN_G : repère local, origine dans la main, vertical quoi que fasse le bras. */
  // id : numéro d'objet (voir OBJET) ; il n'apparaît que chez ceux qui le tiennent. 0 = toujours là
  const enMain = (m, id = 0) => () => [m, 0, id, 0];
  const OBJET = { drapeau: 5, parapluie: 6, telephone: 7, jumelles: 17, appareil: 18, corne: 19, gobelet: 20, mousse: 21, tendue: 23, fanion: 24 };
  const objets = {
    parapluie(F, t) {
      const os = enMain(MAIN_D, OBJET.parapluie), noir = mat(FIXE, { c: '#16171b', r: .6 }), H = .86, R = .54, dome = (a, r) => { const b = 8 * a / TAU, f = Math.abs(b - Math.round(b)) * 2; return [Math.cos(a) * r * R * (1 - .075 * f * r), H - .2 * Math.pow(r, 2.1) + .018 * f * r * r, Math.sin(a) * r * R * (1 - .075 * f * r)]; };
      F.grille(F.n(32, 8, 16), F.n(7, 2, 3), (u, v) => dome(u * TAU, .02 + v * .98), { m: mat(ACC, { r: .28, l: .05 }), os, sens: 0, ombre: (p, u, v) => { const b = u * 8; return (F.fin && Math.abs(b - Math.round(b)) < .02 ? .72 : 1) * (v > .97 ? .8 : 1); } });
      F.boyau([[0, -.1, 0, .0055], [0, .3, 0, .0055], [0, H + .06, 0, .004]], F.n(6, 3), F.n(3, 1), { m: noir, os }); if (!F.fin) return;
      F.boyau([[0, .05, 0, .011], [0, -.1, 0, .012], [.004, -.135, 0, .012], [.028, -.155, 0, .012], [.05, -.135, 0, .011], [.052, -.115, 0, .007]], 7, 9, { m: mat(FIXE, { c: '#4a2c17', r: .35 }), os });
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8, q = r => { const p = dome(a, r); return [p[0], p[1] - .006, p[2], .0025]; }; F.boyau([q(.03), q(.4), q(.7), q(1.01)], 3, 4, { m: noir, os }); const p = q(.48); F.boyau([[0, H - .27, 0, .002], [p[0] / 2, (p[1] + H - .27) / 2, p[2] / 2, .002], p], 3, 2, { m: noir, os }); }
    },
    telephone(F) { // écran allumé : il éclaire un peu, même de loin
      const os = enMain(MAIN_D, OBJET.telephone); F.bloc([.018, .035, -.02], [.0055, .08, .04], F.n(8, 4, 4), F.n(4, 2, 2), { m: mat(FIXE, { c: '#101216', r: .2 }), os }, 6);
      F.grille(1, 3, (u, v) => [.0115, .035 + (v - .5) * .142, -.02 + (u - .5) * .068], { ouvert: 1, m: mat(FIXE, { c: '#cfe6ff', l: 1.4 }), os, sens: -1, ombre: (p, u, v) => v > .3 && v < .7 ? [.55, .75, .9] : [.9, 1, 1.05] });
      if (F.q) F.bloc([.0245, .088, -.036], [.002, .014, .014], 6, 2, { m: mat(FIXE, { c: '#fff2d8', l: 1.1 }), os }, 5);
    },
    drapeau(F) {
      const id = OBJET.drapeau, os = enMain(MAIN_D, id); F.boyau([[0, -.14, 0, .011], [0, .4, 0, .011], [0, 1.12, 0, .009]], F.n(7, 3), 2, { m: mat(FIXE, { c: '#e8e2d4', r: .4 }), os }); if (F.fin) F.bloc([0, 1.13, 0], [.017, .017, .017], 8, 5, { m: mat(FIXE, { c: '#d9a520', r: .3, k: .7 }), os });
      F.grille(F.n(18, 4, 9), F.n(8, 2, 3), (u, v) => [0, .5 + v * .6, u * .88], { ouvert: 1, m: mat(ACC, { t: 1, r: .7 }), sens: 1, os: p => [MAIN_D, p[2] / .88, id, 0], ombre: (p, u, v) => (v > .32 && v < .68 ? [1.6, 1.6, 1.6] : [1, 1, 1]).map(c => c * (.86 + .14 * Math.cos(u * 14))) });
    },
    fanion(F) { // petit drapeau de papier qu'on secoue
      const id = OBJET.fanion, os = enMain(MAIN_D, id); F.boyau([[0, -.06, 0, .006], [0, .46, 0, .005]], F.n(6, 3), 1, { m: mat(FIXE, { c: '#f0ece2', r: .5 }), os });
      F.grille(F.n(8, 2, 4), 2, (u, v) => [0, .23 + v * .22, u * .33], { ouvert: 1, m: mat(ACC, { t: 1, r: .7 }), sens: 1, os: p => [MAIN_D, p[2] / .6, id, 0], ombre: (p, u) => u < .45 ? [1.5, 1.5, 1.5] : 1 });
    },
    gobelet(F) { const os = enMain(MAIN_D, OBJET.gobelet); F.tube([[-.045, .012, 0, .001, .001], [-.045, .012, 0, .027, .027], [.075, .012, 0, .037, .037], [.078, .012, 0, .034, .034], [.055, .012, 0, .03, .03], [.055, .012, 0, .001, .001]], F.n(12, 5, 7), F.n(6, 3, 5), { m: mat(ACC, { r: .5 }), os, ombre: (p, u, v) => v > .75 ? [.5, .3, .1] : p[1] > .0 && p[1] < .03 ? [1.6, 1.6, 1.6] : 1 }); },
    jumelles(F) { const os = enMain(DEUX_MAINS, OBJET.jumelles), m = mat(FIXE, { c: '#15171b', r: .4 }); for (const s of [1, -1]) { F.boyau([[-.045, .01, s * .031, .021], [.03, .01, s * .033, .023], [.035, .01, s * .034, .031], [.095, .01, s * .036, .033]], F.n(12, 4, 6), F.n(6, 2, 3), { m, os }); F.grille(F.n(10, 4, 6), 1, (u, v) => [.096, .01 + Math.sin(u * TAU) * .031 * (1 - v), s * .036 + Math.cos(u * TAU) * .031 * (1 - v)], { m: mat(FIXE, { c: '#4a6a9a', r: .05, k: .5 }), os, sens: 1 }); } F.bloc([.01, .012, 0], [.03, .014, .018], F.n(8, 4), F.n(4, 2), { m, os }, 4); },
    appareil(F) { // reflex et long téléobjectif blanc
      const os = enMain(DEUX_MAINS, OBJET.appareil), m = mat(FIXE, { c: '#16181c', r: .45 }), b = mat(FIXE, { c: '#e6e2d8', r: .45 }); F.bloc([-.01, .02, 0], [.036, .05, .072], F.n(12, 4, 6), F.n(6, 2, 3), { m, os }, 5); F.bloc([-.012, .073, 0], [.03, .022, .03], F.n(8, 4), F.n(4, 2), { m, os }, 3.5);
      F.boyau([[.02, .02, 0, .036], [.1, .02, 0, .038], [.13, .02, 0, .045], [.25, .02, 0, .047]], F.n(14, 5, 7), F.n(8, 2, 4), { m: b, os }); F.boyau([[.245, .02, 0, .05], [.33, .02, 0, .056]], F.n(14, 5, 7), 1, { m, os }); F.grille(F.n(12, 5, 7), 1, (u, v) => [.31, .02 + Math.sin(u * TAU) * .05 * (1 - v), Math.cos(u * TAU) * .05 * (1 - v)], { m: mat(FIXE, { c: '#3a5a8a', r: .05, k: .6 }), os, sens: 1 });
      if (F.fin) F.boyau([[.11, .02, .04, .004], [.11, .022, 0, .042], [.11, .02, -.04, .004]], 4, 2, { m: mat(FIXE, { c: '#c22a1c' }), os });
    },
    corne(F) { const os = enMain(MAIN_D, OBJET.corne), m = mat(ACC, { r: .3 }); F.tube([[-.07, 0, 0, .001, .001], [-.07, 0, 0, .026, .026], [.055, 0, 0, .026, .026], [.06, 0, 0, .012, .012]], F.n(12, 5, 7), F.n(4, 3), { m: mat(FIXE, { c: '#d9dde2', r: .3, k: .4 }), os }); F.boyau([[-.02, .075, 0, .012], [.05, .08, 0, .014], [.12, .085, 0, .026], [.175, .088, 0, .06]], F.n(12, 5, 7), F.n(7, 2, 3), { m, os }); },
    mousse(F) { // main géante en mousse, un doigt levé
      const os = enMain(MAIN_D, OBJET.mousse), m = mat(ACC, { r: .9 }); F.bloc([0, .11, 0], [.045, .15, .12], F.n(12, 5, 7), F.n(8, 3, 4), { m, os }, 3); F.bloc([0, .33, -.045], [.038, .17, .04], F.n(10, 4, 5), F.n(7, 2, 3), { m, os }, 2.6); F.bloc([0, .13, .13], [.034, .035, .06], F.n(8, 4), F.n(5, 2), { m, os }, 2.5);
    },
    tendue(F) { // écharpe de supporter tendue à deux mains
      const id = OBJET.tendue; F.grille(F.n(18, 6, 10), 3, (u, v) => { const z = (u - .5) * 1.02, a = Math.abs(z); return [.02 + .012 * Math.sin(u * 20), (v - .5) * .17 - (a > .33 ? (a - .33) * 1.1 : .05 * Math.cos(z * 4.7)), a > .33 ? Math.sign(z) * (.33 + (a - .33) * .45) : z]; }, { ouvert: 1, m: mat(ACC, { t: 1, r: .95 }), sens: 1, os: enMain(DEUX_MAINS, id), ombre: (p, u, v) => v > .3 && v < .7 ? [1.7, 1.7, 1.7] : Math.floor(u * 12) % 2 ? 1 : .6 });
    },
    plateau(F) {
      const os = enMain(MAIN_G), v = mat(FIXE, { c: '#cfe3ea', r: .06, k: .2 }); F.tube([[.028, 0, 0, .005, .005], [.028, 0, 0, .17, .17], [.045, 0, 0, .185, .185], [.045, 0, 0, .178, .178], [.034, 0, 0, .165, .165], [.034, 0, 0, .003, .003]], F.n(28, 8), F.n(10, 3), { m: mat(FIXE, { c: '#aeb4ba', r: .25, k: .8 }), os });
      [[.06, .05, '#e0a93a'], [-.07, .06, '#d8452e'], [.0, -.08, '#eef4f6'], [.1, -.05, '#e0a93a']].slice(0, F.n(4, 2)).forEach(([x, z, c]) => { F.tube([[.036, x, z, .026, .026], [.16, x, z, .034, .034]], F.n(12, 4), 1, { m: v, os }); F.tube([[.13, x, z, .03, .03], [.171, x, z, .032, .032], [.171, x, z, .001, .001]], F.n(12, 4), 2, { m: mat(FIXE, { c, r: .3 }), os }); });
    },
    mallette(F) { const os = enMain(MAIN_G), c = mat(FIXE, { c: '#2a1a12', r: .32 }); F.bloc([0, -.2, 0], [.19, .135, .042], F.n(16, 4), F.n(8, 3), { m: c, os, ombre: p => Math.abs(p[1] + .15) < .02 ? .6 : 1 }, 7); if (F.fin) { F.boyau([[.06, -.075, 0, .007], [.05, -.02, 0, .009], [-.05, -.02, 0, .009], [-.06, -.075, 0, .007]], 7, 9, { m: c, os }); for (const x of [.1, -.1]) F.bloc([x, -.14, .043], [.014, .016, .004], 6, 4, { m: mat(FIXE, { c: '#caa24a', r: .3, k: .9 }), os }, 5); } },
    cabas(F) { const os = enMain(MAIN_G), c = mat(ACC, { t: 1, r: .7 }); F.tube([[-.52, 0, 0, .002, .002, 6], [-.52, 0, 0, .14, .045, 6], [-.35, 0, 0, .152, .06, 5], [-.2, 0, 0, .16, .05, 4], [-.19, 0, 0, .15, .042, 4], [-.24, 0, 0, .14, .03, 4]], F.n(16, 6), F.n(7, 3), { m: c, os, ombre: (p, u, v) => v > .75 ? .5 : .94 + .06 * Math.sin(p[1] * 40) }); if (F.fin) for (const s of [1, -1]) F.boyau([[.08, -.2, s * .046, .005], [.055, -.05, s * .02, .006], [0, .008, s * .008, .006], [-.055, -.05, s * .02, .006], [-.08, -.2, s * .046, .005]], 4, 8, { m: c, os }); },
    sacdos(F, t) {
      const m = mat(ACC, { t: 1, r: .6 }), n = mat(FIXE, { c: '#17181b', t: 1 }); F.bloc([-.205, 1.2, 0], [.075, .2, .14], F.n(18, 6), F.n(12, 4), { m, os: auTorse, ombre: p => Math.abs(p[1] - 1.3) < .012 ? .55 : 1 }, 3.6); if (!F.fin) return;
      F.bloc([-.275, 1.11, 0], [.032, .085, .105], 14, 8, { m, os: auTorse }, 4); F.boyau([[-.2, 1.4, .02, .006], [-.215, 1.43, 0, .008], [-.2, 1.4, -.02, .006]], 6, 5, { m: n, os: auTorse });
      for (const s of [1, -1]) F.boyau([[-.145, 1.39, s * .085, .017], [-.06, 1.462, s * .095, .017], [.055, 1.425, s * .098, .017], [.137, 1.31, s * .1, .017], [.137, 1.18, s * .115, .016], [.05, 1.06, s * .172, .009], [-.13, 1.03, s * .135, .009]], 4, 14, { m: n, os: auTorse, plat: .38, haut: [0, 0, 1] });
    },
    echarpe(F) { const m = mat(ACC, { t: 1, r: .95 }), rai = (p, u, v) => Math.floor(v * 22) % 2 ? 1 : .55; F.grille(F.n(26, 8), F.n(8, 3), (u, v) => { const a = u * TAU, b = v * TAU, r = .027 + .005 * Math.sin(a * 3 + b); return [-.01 + Math.cos(a) * (.075 + Math.cos(b) * r), 1.475 - .018 * Math.cos(a) + Math.sin(b) * r * 1.15, Math.sin(a) * (.08 + Math.cos(b) * r)]; }, { m, os: auTorse, ombre: (p, u) => Math.floor(u * 16) % 2 ? 1 : .55 }); for (const [z, y] of F.fin ? [[.045, 1.1], [-.03, 1.18]] : [[.03, 1.12]]) F.boyau([[.082, 1.46, z, .03], [.142, 1.38, z, .037], [.158, 1.25, z, .038], [.15, y, z, .038]], F.n(8, 4), F.n(12, 2), { m, os: auTorse, plat: .25, haut: [0, 0, 1], ombre: rai }); },
    bandouliere(F) { const m = mat(FIXE, { c: '#5a3520', r: .45 }); F.bloc([.02, .93, -.2], [.1, .075, .036], F.n(14, 5), F.n(8, 3), { m, os: auTorse, ombre: p => Math.abs(p[1] - .94) < .01 ? .6 : 1 }, 4.5); if (F.fin) F.boyau([[.03, .99, -.19, .009], [.14, 1.15, -.09, .009], [.14, 1.32, .05, .009], [.04, 1.452, .1, .009], [-.09, 1.4, .06, .009], [-.135, 1.2, -.06, .009], [-.05, .99, -.19, .009]], 4, 18, { m, os: auTorse, plat: .45, haut: [0, 0, 1] }); },
    audio(F) { if (!F.fin) return; const m = mat(ACC, { r: .25 }), n = mat(FIXE, { c: '#111216', r: .6 }); F.boyau([-1.45, -.7, 0, .7, 1.45].map(a => [-.006, CRANE + .012 + Math.cos(a) * .136, Math.sin(a) * .1, .0075]), 7, 14, { m, os: auCrane }); for (const s of [1, -1]) { F.bloc([-.006, CRANE - .002, s * .099], [.036, .043, .014], 14, 7, { m, os: auCrane }, 2.6); F.bloc([-.006, CRANE - .002, s * .084], [.034, .04, .012], 12, 6, { m: n, os: auCrane }, 2.6); } },
    tablier(F, t) { const d = devant(t, .02), m = mat(FIXE, { c: '#16181d', t: 1 }); F.grille(F.n(10, 3), F.n(9, 3), (u, v) => { const y = mixe(1.03, .55, v), z = (u - .5) * .3; return [(y > .86 ? d(y, z) : d(.86, z) + .012) + .008 + .004 * Math.sin(u * 14) * v, y, z]; }, { ouvert: 1, m, os: aJupe, sens: 1 }); },
  };

  /* Garde-robe. haut, bas, ch (coiffure), tete (coiffe), acc (accessoires toujours portés), tient (objets possibles dans la main droite) ; f = femme.
     Chances, tirées pour chaque personne : pTete (coiffe), pEch (écharpe), pLun (lunettes), pSac (sac à dos). vieux : cheveux gris. */
  const CIEL = '#46648a', VERT = '#3f6a4a', TOUS = ['fanion', 'gobelet', 'telephone'];
  const MODELES = {
    // stade, beaux jours
    gradin1: { haut: 'tshirt', bas: 'jean', ch: 'court', tete: 'casquette', pTete: .35, fin: .3, nez: 1.05, pLun: .3, lunettes: 'soleil', tient: ['fanion', 'gobelet', 'telephone', 'mousse'] },
    gradin2: { haut: 'sweat', bas: 'jean', ch: 'court', tete: 'casquette', pTete: .6, fin: .26, nez: 1.15, barbe: 1, tient: ['corne', 'gobelet'] },
    gradin3: { f: 1, haut: 'debardeur', bas: 'short', ch: 'queue', fin: .4, nez: .8, iris: VERT, pLun: .4, lunettes: 'soleil', tient: ['fanion', 'telephone', 'gobelet'] },
    gradin4: { f: 1, haut: 'debardeur', bas: 'robe', ch: 'long', tete: 'paille', pTete: .5, fin: .38, nez: .82, ourlet: .5, chaus: 'basket', lunettes: 'soleil', pLun: .6, tient: ['fanion'] },
    gradin5: { haut: 'veste', bas: 'jean', ch: 'meche', lunettes: 'soleil', pLun: .5, fin: .32, nez: 1.1, tient: ['jumelles', 'telephone'] },
    gradin6: { haut: 'polo', bas: 'short', ch: 'court', tete: 'bob', pTete: .6, fin: .24, nez: 1.2, vieux: .45, lunettes: 'vue', pLun: .4, tient: ['jumelles', 'gobelet'] },
    gradin7: { f: 1, haut: 'tshirt', bas: 'jean', ch: 'carre', acc: ['echarpe'], pEch: .4, fin: .4, nez: .85, iris: CIEL, tient: ['tendue', 'telephone'] },
    fan: { haut: 'tshirt', bas: 'jean', ch: 'boucle', barbe: 1, tient: ['drapeau'], poing: 1, fin: .28, nez: 1.2 },
    fanF: { f: 1, haut: 'tshirt', bas: 'short', ch: 'queue', tete: 'casquette', pTete: .4, acc: ['echarpe'], pEch: .5, tient: ['drapeau', 'fanion', 'mousse'], poing: 1, fin: .4, nez: .8 },
    ancien: { haut: 'gilet', bas: 'droit', ch: 'court', tete: 'bob', pTete: .5, vieux: 1, barbe: 1, chaus: 'ville', lunettes: 'vue', pLun: .7, fin: .26, nez: 1.25, tient: ['jumelles'] },
    mecano: { haut: 'combi', bas: 'droit', tete: 'casque', chaus: 'botteBasse', fin: .3, nez: 1, combi: 1 },
    commissaire: { haut: 'chasuble', bas: 'droit', ch: 'court', tete: 'casquette', tient: ['drapeau'], poing: 1, chaus: 'ville', fin: .28, nez: 1.1, combi: 1 },
    photographe: { haut: 'chasuble', bas: 'jean', ch: 'meche', tete: 'casquette', pTete: .5, acc: ['sacdos'], pSac: .7, tient: ['appareil'], chaus: 'botteBasse', fin: .3, nez: 1.1 },
    serveur: { haut: 'gilet', bas: 'droit', ch: 'meche', acc: ['plateau', 'tablier'], chaus: 'ville', fin: .33, nez: 1 },
    // Tokyo et col
    bureau: { haut: 'costume', bas: 'droit', ch: 'court', acc: ['mallette'], tient: ['parapluie'], poing: 1, chaus: 'ville', fin: .33, nez: .9, lunettes: 'vue', pLun: .5, vieux: .2 },
    trench: { f: 1, haut: 'manteau', long: .52, ceinture: 1, bas: 'legging', ch: 'long', acc: ['bandouliere', 'echarpe'], pEch: .3, tient: ['parapluie', 'telephone'], poing: 1, chaus: 'botte', fin: .4, nez: .75 },
    lyceen: { haut: 'sweat', bas: 'jean', tete: 'capuche', pTete: .6, ch: 'court', acc: ['sacdos'], pSac: .7, tient: ['telephone'], fin: .36, nez: .85 },
    bomber: { haut: 'veste', bas: 'jean', ch: 'court', tete: 'casquette', pTete: .5, tient: ['telephone', 'gobelet', 'fanion'], fin: .33, nez: .95 },
    plissee: { f: 1, haut: 'cuir', bas: 'plissee', ourlet: .56, ch: 'carre', acc: ['cabas'], tient: ['parapluie'], poing: 1, chaus: 'ville', fin: .41, nez: .75 },
    hiver: { haut: 'doudoune', bas: 'droit', ch: 'court', tete: 'bonnet', pTete: .75, acc: ['echarpe'], pEch: .6, gant: '#2a2c33', tient: ['telephone', 'drapeau', 'gobelet'], fin: .3, nez: 1 },
    cire: { haut: 'manteau', long: .58, bas: 'legging', tete: 'capuche', pTete: .85, ch: 'court', chaus: 'botte', cuirChaus: '#2f5a3a', fin: .32, nez: .95, tient: ['fanion', 'telephone', 'corne'] },
    cuir: { f: 1, haut: 'cuir', bas: 'legging', ch: 'queue', acc: ['echarpe'], pEch: .4, tient: ['telephone', 'gobelet'], chaus: 'botte', fin: .4, nez: .78 },
    cuisine: { haut: 'happi', bas: 'droit', ch: 'court', tete: 'bandeau', acc: ['plateau', 'tablier'], fin: .3, nez: 1 },
    pardessus: { haut: 'manteau', long: .6, bas: 'droit', ch: 'meche', lunettes: 'vue', pLun: .6, acc: ['echarpe'], pEch: .4, tient: ['parapluie', 'jumelles'], poing: 1, chaus: 'ville', fin: .3, nez: 1, barbe: 1, vieux: .5 },
    chignon: { f: 1, haut: 'sweat', bas: 'legging', ch: 'chignon', acc: ['bandouliere'], tient: ['telephone', 'fanion'], fin: .39, nez: .8 },
    // canyon : cow-boys, fans et mécanos du désert
    cowboy: { haut: 'gilet', bas: 'jean', ch: 'court', tete: 'stetson', pTete: .9, chaus: 'botte', cuirChaus: '#5a351c', barbe: 1, fin: .3, nez: 1.15, tient: ['gobelet', 'jumelles'] },
    cowgirl: { f: 1, haut: 'cuir', bas: 'jean', ch: 'long', tete: 'stetson', pTete: .75, chaus: 'botte', cuirChaus: '#6b3f22', fin: .39, nez: .8, tient: ['telephone', 'fanion'] },
    ranch: { haut: 'polo', bas: 'jean', ch: 'meche', tete: 'stetson', pTete: .7, chaus: 'botte', cuirChaus: '#4a2c18', lunettes: 'soleil', pLun: .5, fin: .31, nez: 1.05, vieux: .3, tient: ['gobelet', 'corne'] },
    desert: { f: 1, haut: 'debardeur', bas: 'short', ch: 'queue', tete: 'casquette', pTete: .7, chaus: 'botteBasse', lunettes: 'soleil', pLun: .7, fin: .4, nez: .82, tient: ['fanion', 'telephone'] },
    routard: { haut: 'cuir', bas: 'jean', ch: 'boucle', tete: 'bandeau', pTete: .7, barbe: 1, lunettes: 'soleil', pLun: .6, chaus: 'botte', fin: .28, nez: 1.2, vieux: .4, tient: ['gobelet', 'corne'] },
    filme: { haut: 'tshirt', bas: 'jean', ch: 'meche', acc: ['sacdos'], pSac: .6, tient: ['telephone'], fin: .33, nez: 1 },
    // grand froid
    parka: { haut: 'doudoune', long: .68, bas: 'jean', tete: 'bonnet', pTete: .8, ch: 'court', acc: ['echarpe'], pEch: .7, gant: '#7a2a24', barbe: 1, chaus: 'botte', cuirChaus: '#3a2a1e', fin: .28, nez: 1.1, tient: ['gobelet', 'corne', 'drapeau'] },
    hiverF: { f: 1, haut: 'doudoune', bas: 'legging', tete: 'bonnet', pTete: .8, ch: 'long', acc: ['echarpe'], pEch: .8, gant: '#e8e2d6', chaus: 'botte', cuirChaus: '#6b4a30', fin: .4, nez: .8, tient: ['telephone', 'gobelet', 'tendue', 'fanion'] },
    laine: { f: 1, haut: 'manteau', long: .5, bas: 'legging', ch: 'carre', tete: 'bonnet', pTete: .5, acc: ['echarpe'], pEch: .9, gant: '#23252b', chaus: 'botte', fin: .4, nez: .8, tient: ['telephone', 'gobelet'] },
    caban: { haut: 'manteau', long: .66, bas: 'jean', ch: 'court', tete: 'bonnet', pTete: .6, acc: ['echarpe'], pEch: .8, gant: '#2a2622', lunettes: 'vue', pLun: .4, vieux: .4, barbe: 1, chaus: 'botteBasse', fin: .29, nez: 1.1, tient: ['jumelles', 'gobelet', 'tendue'] },
  };
  /* Silhouette de masse : une seule forme légère (200 triangles) pour tous ceux qui sont loin. Mêmes couleurs, mêmes gestes, mêmes drapeaux.
     Le chapeau est la pièce facultative 5 ; `longues` : manches longues. */
  function masse(longues) {
    const cle = 'masse' + longues; if (bati[cle]) return bati[cle]; const F = new Forme(0), H = mat(HAUT), B = mat(BAS), P = mat(PEAU, { r: .6 });
    F.tube([[.84, 0, 0, .1, .15], [1.1, .004, 0, .112, .152], [1.33, -.004, 0, .115, .186], [1.47, -.012, 0, .05, .06]], 6, 3, { m: H, os: auTorse, ombre: ombreBuste });
    F.tube([[1.42, -.01, 0, .05, .054], [1.53, .006, 0, .062, .058], [1.63, .008, 0, .1, .077], [1.71, -.004, 0, .07, .055]], 6, 3, { m: P, os: p => [TETE, p[1] < 1.45 ? 0 : 1, 0, 0] });
    F.grille(6, 2, (u, v) => { const a = u * TAU, d = Math.cos(a); return [-.012 + d * .108 * (1 - v), CRANE + mixe(.045 + .05 * d - (d < 0 ? .05 : 0), .14, v), Math.sin(a) * .088 * (1 - v)]; }, { m: mat(CHEV), os: auCrane, sens: 1 });
    F.option(5, () => F.grille(6, 2, (u, v) => { const a = u * TAU, d = Math.cos(a), k = v < .3 ? 1 : v < .8 ? .98 : 0; return [d * (v < .3 ? .15 : .116) * k, CRANE + [.055, .085, .165][Math.round(v * 2)], Math.sin(a) * (v < .3 ? .115 : .096) * k]; }, { m: mat(ACC, { t: 1 }), os: auCrane, sens: 1 }));
    for (const s of [1, -1]) {
      const z = s * .172, c = s * .087, os = auBras(z); F.tube([[COUDE - .03, -.004, z, .046, .045], [EPAULE + .01, -.004, z - s * .02, .049, .046]], 4, 1, { m: H, os, ombre: () => .9 });
      F.tube([[longues ? POIGNET : POIGNET - .13, -.004, z, .03, .024], [COUDE + .02, -.004, z, .044, .043]], 4, 1, { m: longues ? H : P, os }); if (longues) F.tube([[POIGNET - .13, 0, z, .026, .018], [POIGNET + .01, 0, z, .034, .026]], 3, 1, { m: P, os });
      F.tube([[.07, 0, c, .05, .046], [GENOU, .004, c, .06, .056], [.93, 0, c, .088, .08]], 4, 2, { m: B, os: aJambe(c) }); F.bloc([.05, .045, c], [.13, .045, .045], 4, 2, { m: mat(CHAUS), os: auPied(c) });
    }
    const hampe = (os, a, b, e) => F.grille(1, 1, (u, v) => [0, mixe(a, b, v), (u - .5) * e], { ouvert: 1, m: mat(FIXE, { c: '#e8e2d4', r: .5 }), os, sens: 1 }), toile = (id, y, h, l, n, k) => F.grille(n, 1, (u, v) => [0, y + v * h, u * l], { ouvert: 1, m: mat(ACC, { t: 1, r: .7 }), sens: 1, os: p => [MAIN_D, p[2] / k, id, 0], ombre: (p, u) => .86 + .14 * Math.cos(u * 14) });
    hampe(enMain(MAIN_D, OBJET.drapeau), -.14, 1.12, .024); toile(OBJET.drapeau, .5, .6, .88, 4, .88); hampe(enMain(MAIN_D, OBJET.fanion), -.06, .46, .014); toile(OBJET.fanion, .23, .22, .33, 2, .6);
    F.grille(1, 1, (u, v) => [.0115, .035 + (v - .5) * .142, -.02 + (u - .5) * .068], { ouvert: 1, m: mat(FIXE, { c: '#cfe6ff', l: 1.4 }), os: enMain(MAIN_D, OBJET.telephone), sens: -1 });
    F.grille(6, 1, (u, v) => { const a = u * TAU, r = .52 * v; return [Math.cos(a) * r, .87 - .2 * v, Math.sin(a) * r]; }, { m: mat(ACC, { r: .28, l: .05 }), os: enMain(MAIN_D, OBJET.parapluie), sens: 1 });
    return bati[cle] = F.fini();
  }
  /* Silhouette du fond des tribunes : une cinquantaine de triangles, rubans pour les membres. Même squelette, donc mêmes vagues et mêmes bras levés. */
  function silhouette(longues) {
    const cle = 'silhouette' + longues; if (bati[cle]) return bati[cle]; const F = new Forme(0), H = mat(HAUT), B = mat(BAS), P = mat(PEAU, { r: .6 });
    F.tube([[.84, 0, 0, .1, .15], [1.34, 0, 0, .12, .2], [1.47, -.012, 0, .04, .06]], 4, 2, { m: H, os: auTorse, ombre: ombreBuste }); F.bloc([0, 1.6, 0], [.1, .125, .085], 4, 2, { m: P, os: auCrane }); F.grille(4, 1, (u, v) => { const a = u * TAU, d = Math.cos(a); return [-.015 + d * .12 * (1 - v), CRANE + mixe(.03 + .06 * d, .15, v), Math.sin(a) * .1 * (1 - v)]; }, { m: mat(CHEV), os: auCrane, sens: 1 });
    const ruban = (cles, m, os) => F.grille(1, cles.length - 1, (u, v) => { const [y, z, l] = cles[Math.round(v * (cles.length - 1))]; return [0, y, z + (u - .5) * l]; }, { ouvert: 1, m, os, sens: -1 });
    for (const s of [1, -1]) { const z = s * .172, c = s * .087, os = auBras(z); ruban([[COUDE, z, .09], [EPAULE + .03, z - s * .02, .1]], H, os); ruban([[POIGNET - .13, z, .06], [COUDE, z, .085]], longues ? H : P, os); ruban([[.03, c, .11], [GENOU, c, .12], [.94, c, .16]], B, aJambe(c)); }
    F.grille(1, 1, (u, v) => [0, mixe(-.1, 1.14, v), (u - .5) * .04], { ouvert: 1, m: mat(FIXE, { c: '#e8e2d4', r: .5 }), os: enMain(MAIN_D, OBJET.drapeau), sens: 1 }); F.grille(2, 1, (u, v) => [0, .48 + v * .64, u * .94], { ouvert: 1, m: mat(ACC, { t: 1, r: .7 }), sens: 1, os: p => [MAIN_D, p[2] / .94, OBJET.drapeau, 0] });
    return bati[cle] = F.fini();
  }
  const bati = {}; // géométries déjà construites, gardées d'un circuit à l'autre
  function modele(nom, q) {
    const cle = nom + q; if (bati[cle]) return bati[cle]; const t = MODELES[nom], F = new Forme(q); if (t.combi) t.mBas = mat(HAUT); if (t.haut === 'debardeur' && t.bas === 'robe') t.mJupe = mat(HAUT);
    const n = { ...t, tete: 0 }, facultatif = (p, k, f) => p === undefined || p >= 1 ? f() : F.option(k, f), casque = t.tete === 'casque';
    tete(F, t); // deux coiffures quand le chapeau est facultatif : libre, ou tassée dessous
    if (t.tete && t.pTete !== undefined && F.q) { F.option(1, () => { cheveux(F, t.tete === 'capuche' ? { ...t, ch: t.f ? 'carre' : 'court' } : t); coiffe(F, t); }); F.option(9, () => cheveux(F, n)); }
    else if (t.tete && t.pTete !== undefined) { cheveux(F, n); F.option(1, () => coiffe(F, t)); }
    else { if (!casque) cheveux(F, t); coiffe(F, t); }
    if (t.lunettes) F.option(3, () => lunettes(F, t)); haut(F, t); bassin(F, t); for (const s of [1, -1]) jambe(F, t, s);
    for (const a of t.acc || []) facultatif({ echarpe: t.pEch, sacdos: t.pSac }[a], { echarpe: 2, sacdos: 4 }[a], () => objets[a](F, t)); for (const a of t.tient || []) objets[a](F, t);
    return bati[cle] = F.fini();
  }

  /* ---------- 3. Mouvement ---------- */
  /* Chaque personne a deux conduites : au repos (bras) et quand elle s'enflamme (fete). La carte graphique passe en douceur de l'une à l'autre
     selon ce qui arrive : voiture qui approche, dérapage, saut, départ parfait, arrivée. Personne ne réagit tout à fait en même temps.
     Jambes : 0 debout, 1 marche, 2 assis, 3 (libre), 4 accroupi.
     Bras : 0 ballants, 1 sur les cuisses, 2 applaudit, 3 bras en V, 4 salue, 5 drapeau, 6 parapluie, 7 lit son téléphone, 8 plateau, 9 hanches, 10 croisés,
     11 poches, 12 travaille, 13 poing levé, 14 danse, 15 filme, 16 parle avec les mains, 17 jumelles, 18 photographie, 19 corne, 20 gobelet, 21 accoudé,
     22 mains en porte-voix, 23 écharpe tendue, 24 petit drapeau, 25 porte un enfant, 26 enfant porté, 27 poings aux épaules, 28 applaudit en l'air, 29 main géante, 30 mains sur la tête */
  const AU_REPOS = 0, MARCHE = 1, ASSIS = 2, ACCROUPI = 4, geste = (jambes, bras, fete = bras) => bras + 32 * jambes + 256 * fete;
  /* iCol : peau, haut, bas, cheveux (couleurs sur 24 bits). iAct : geste, phase, vivacité, place dans la ola (ou phase de marche).
     iExt : accent, motif + 8 x objet tenu + 256 x pièces facultatives, taille de tête, carrure.
     uAuto : voitures proches (x, z, agitation, poids). uEv : événements (x, z, heure, force). */
  const N_AUTOS = 4, N_EV = 4, SQUELETTE = `
    attribute vec4 os, aux, iCol, iAct, iExt; uniform float uT; uniform vec4 uAuto[${N_AUTOS}], uEv[${N_EV}];
    void tr(inout vec2 p, inout vec2 n, vec2 c, float a) { float s = sin(a), k = cos(a); mat2 m = mat2(k, s, -s, k); p = c + m * (p - c); n = m * n; }
    float portee(float h, float k, float a) { float pied = h - k + a; return .42 * cos(h) + .415 * cos(h - k) + .085 + .12 * max(0., -pied) + .05 * max(0., pied); }
    vec3 couleur(float f) { vec3 c = vec3(floor(f / 65536.), mod(floor(f / 256.), 256.), mod(f, 256.)) / 255.; return pow(c, vec3(2.2)); }
    float baskets(float a) { return a < .3 ? 14737112. : a < .52 ? 2368553. : a < .7 ? 7105903. : a < .8 ? 12088115. : a < .9 ? 3164795. : 9072474.; }
    // bras : a = (vers l'avant, écart, coude, rotation vers l'intérieur) ; l'épaule monte avec le bras
    void plieBras(inout vec3 p, inout vec3 n, vec4 a, float zj, float coude) {
      float s = sign(zj), leve = smoothstep(1.1, 2.6, max(a.x, a.y * 1.3)); tr(p.xy, n.xy, vec2(-.005, 1.125), a.z * coude); tr(p.zx, n.zx, vec2(zj, -.005), s * a.w);
      tr(p.xy, n.xy, vec2(-.005, 1.39), a.x); tr(p.yz, n.yz, vec2(1.39, zj), -s * a.y); p.y += .045 * leve; p.z -= s * .028 * leve;
    }
    // Une conduite des bras. k = enthousiasme 0..1 ; rend aussi la tête (tang), le buste (pen), la bouche, les sauts et la torsion
    void pose(float b, float t, float ph, float viv, float k, bool assis, inout vec4 L, inout vec4 D, inout float tang, inout float pen, inout float bouche, inout float saut, inout float tord) {
      float a1 = fract(ph * 5.7), a2 = fract(ph * 9.1), a3 = fract(ph * 2.3), souple = sin(t * 1.1 + ph) * .5 + sin(t * .47) * .5; vec4 L0 = L, D0 = D; float f = 1.;
      if (b < .5) return;
      if (b < 1.5) { L = vec4(.34, .12, .72, .3); D = vec4(.3, .1, .8, .24); if (a1 > .6) { L = vec4(.62, .14, .95, .55); D = vec4(.58, .12, 1., .6); pen += .3; tang -= .22; } return; }
      if (b < 2.5) { float w = t * (8.5 + 3. * a1), c = .5 + .5 * sin(w); c *= c; float h = .35 + .75 * a2 + .3 * k; L = vec4(h + .07 * c, .07, 1.5 - .3 * a2, .3 + .36 * c); D = vec4(h - .06 * c, .07, 1.46 - .25 * a2, .32 + .34 * c); bouche = .25 + .4 * k; f = mix(smoothstep(-.35, .1, sin(t * .31)), 1., k); tord += .04 * sin(w * .5); }
      else if (b < 3.5) { float w = t * (3.6 + 1.6 * a1), q = sin(w), h = .5 + .5 * sin(w + a2 * 2.); // les deux bras en V, coudes souples, chacun à sa hauteur
        L = vec4(2.05 + .4 * a1 + .3 * h, -.42 + .2 * a2 - .1 * q, .75 - .45 * h + .3 * a2, .25 * a1); D = vec4(2.15 + .35 * a2 + .28 * q * .5, -.38 + .2 * a1 + .1 * q, .7 - .35 * q * .6 + .25 * a1, .2 * a2); tang -= .16; bouche = .7 + .3 * h; saut = 1.; tord += .1 * sin(w * .5); }
      else if (b < 4.5) { float w = t * (4.6 + 1.8 * a1); D = vec4(2.3 + .25 * a2, -.2 - .3 * sin(w), .55 + .25 * sin(w + .8), -.1); f = mix(smoothstep(-.3, .1, sin(t * .45)), 1., k); bouche = .35; tord -= .05 * sin(w) * f; }
      else if (b < 5.5) { float w = t * (2.4 + 1. * k + .6 * a1); D = vec4(1.95 + .22 * sin(w + 1.), .02 - .3 * sin(w), .75 - .25 * sin(w + .5), -.45); L = mix(L, vec4(1.7 + .4 * sin(w * 1.7), -.2, 1.2, .1), k * step(.5, a2)); tord -= .14 * sin(w); bouche = .2 + .6 * k; saut = .5; }
      else if (b < 6.5) { D = vec4(.2 + .03 * souple, .03, 2.02, .42); L = mix(L, vec4(1.95 + .4 * sin(t * 4.4), -.2, .9 + .4 * sin(t * 4.4 + .7), .1), k * step(.35, a2)); bouche = .5 * k; }
      else if (b < 7.5) { D = vec4(.45, .03, 1.65, .5); L = mix(L, vec4(.42, .04, 1.62, .72), step(.5, a3)); tang += .42; pen += .03; }
      else if (b < 8.5) { L = vec4(.35, .12, 1.85, .1); }
      else if (b < 9.5) { L = D = vec4(-.42, .72, 1.45, 1.35); if (a1 > .55) L = L0; }
      else if (b < 10.5) { L = vec4(.42, .02, 1.5, 1.2); D = vec4(.52, .02, 1.38, 1.1); pen -= .03; }
      else if (b < 11.5) { L = D = vec4(-.2, .2, .48, .35); pen += .03 * souple; }
      else if (b < 12.5) { D = vec4(.95 + .1 * sin(t * 3.1), .0, .75 + .15 * sin(t * 3.1), .3); L = vec4(1.05, .0, .55, .35); }
      else if (b < 13.5) { float w = t * (4.2 + 1.8 * a1), c = max(0., sin(w)); D = vec4(1.75 + .85 * c, -.1, 1.55 - 1.15 * c, .15); L = vec4(.45 + .25 * c, .3, 1.7, .3); f = mix(smoothstep(-.3, .1, sin(t * .5)), 1., k); tord += (.1 - .22 * c) * f; bouche = .3 + .7 * c; saut = .6; }
      else if (b < 14.5) { float w = t * (3.4 + 1.2 * a1), q = sin(w); L = vec4(1.35 + .75 * q, .15, 1.25 - .5 * q, .2); D = vec4(1.35 - .75 * q, .15, 1.25 + .5 * q, .2); tord += .24 * q; tang += .05 * sin(w * 2.); bouche = .45; saut = .35; }
      else if (b < 15.5) { D = vec4(1.5 + .02 * souple, .02, .82, .42); L = mix(vec4(1.42, .02, .95, .62), mix(L0, vec4(1.9 + .3 * sin(t * 5.), -.25, .9, .1), k), step(.45, a2)); tang -= .03; bouche = .3 * k; }
      else if (b < 16.5) { // explique, montre la piste, hausse les épaules
        float g = smoothstep(-.1, .5, sin(t * .52 + ph)), m = sin(t * 2.7) + .5 * sin(t * 4.3 + 1.); D = mix(D, vec4(.55 + .22 * m, .18, 1.35 + .25 * sin(t * 3.3), -.1 + .25 * m), g); float h = smoothstep(.1, .6, sin(t * .37 + ph * 2.)); L = mix(L, vec4(.45 + .18 * sin(t * 2.2), .2, 1.4 + .2 * m, .1), h * g); bouche = g * (.22 + .22 * sin(t * 9.) * sin(t * 2.3)); tang += .05 * m * g; }
      else if (b < 18.5) { float bas = b < 17.5 ? smoothstep(.55, .8, sin(t * .23 + ph)) * (1. - k) : 0.; L = D = mix(vec4(.98, .08, 2.22, .8), vec4(.45, .05, 1.65, .72), bas); tang = mix(tang * .2, tang, bas); pen += .04; }
      else if (b < 19.5) { float c = smoothstep(-.1, .1, sin(t * 1.3)); D = mix(vec4(.5, .1, 1.5, .3), vec4(2.35, -.12, .5, .1), max(k, .0) * (.75 + .25 * c)); L = mix(L, vec4(1.15, .75, 2.35, .3), k * c); bouche = .5 * k; saut = .3; }
      else if (b < 20.5) { float g = smoothstep(.82, .97, sin(t * .33 + ph)) * (1. - k); D = mix(mix(vec4(.32, .07, 1.55, .35), vec4(1.05, .15, 1.95, .55), g), vec4(1.9 + .15 * sin(t * 4.), -.15, .8, 0.), k * .9); L = mix(L, vec4(2.1 + .3 * sin(t * 4.6), -.3, .7, .1), k); tang -= .12 * g; bouche = .6 * k; }
      else if (b < 21.5) { L = vec4(.78, .22, 1.15, .75); D = vec4(.8, .2, 1.1, .8); pen += .2; tang -= .16; }
      else if (b < 22.5) { L = D = vec4(1.08, .24, 2.42, .74); f = mix(smoothstep(-.2, .15, sin(t * .6)), 1., k); pen += .08 * f; bouche = f * (.65 + .35 * sin(t * 5.)); }
      else if (b < 23.5) { float w = sin(t * 1.7); L = vec4(2.42 + .1 * w, -.14, .5, .1); D = vec4(2.42 - .1 * w, -.14, .5, .1); if (k < .5 && a2 > .4) { L = D = vec4(1.2 + .05 * w, -.05, .75, .1); } tord += .1 * w; bouche = .3 + .6 * k; saut = .4; }
      else if (b < 24.5) { float w = t * (6. + 2. * a1); D = mix(vec4(.7, .12, 1.7 + .1 * sin(w * .4), .2), vec4(2.05 + .1 * sin(w * .5), -.1 - .16 * sin(w), .7 + .3 * sin(w + .6), 0.), .25 + .75 * k); L = mix(L, vec4(1.9, -.3, .8 + .3 * sin(w * .6), .1), k * step(.6, a2)); bouche = .2 + .6 * k; saut = .6; }
      else if (b < 25.5) { L = D = vec4(.05, .2, 2.25, .3); }
      else if (b < 26.5) { L = D = vec4(.75, .1, 1.1, .4); bouche = .3; }
      else if (b < 27.5) { float w = t * (3.8 + 1.4 * a1), c = .5 + .5 * sin(w); L = vec4(.35 + .3 * a2, 1.05 + .35 * c, 1.75 - .5 * c, -1.1); D = vec4(.3 + .3 * a3, 1.1 + .3 * c, 1.7 - .45 * c, -1.15); tang -= .1; pen -= .04; bouche = 1.; saut = .5; }
      else if (b < 28.5) { float c = .5 + .5 * sin(t * (7. + 2. * a1)); c *= c; L = vec4(2.4, -.02 + .11 * c, .62, .35); D = vec4(2.45, -.02 + .11 * c, .6, .35); tang -= .14; bouche = .6; saut = .4; }
      else if (b < 29.5) { float w = t * (2.6 + a1); D = vec4(mix(1.1, 2.55, .3 + .7 * k), -.05 - .3 * sin(w), .45, 0.); tord -= .1 * sin(w); bouche = .3 + .5 * k; saut = .4; }
      else { float w = sin(t * 2.3), q = smoothstep(-.45, .1, sin(t * .8 + a2 * 6.)); /* n'en revient pas, puis lève les bras */ L = mix(vec4(.15, 1.72 + .05 * w, 2.2, -1.35), vec4(2.2 + .2 * w, -.35, .6, .1), q); D = mix(vec4(.12, 1.78 - .05 * w, 2.15, -1.35), vec4(2.3 - .2 * w, -.32, .55, .1), q); tang += .04 + .06 * w * (1. - q); tord += .09 * sin(t * 1.1); bouche = .75; pen += .05; }
      L = mix(L0, L, f); D = mix(D0, D, f);
    }
    void anime(inout vec3 p, inout vec3 n) {
      float code = floor(iAct.x + .5), bras = mod(code, 32.), jambes = mod(floor(code / 32.), 8.), fete = floor(code / 256.), ph = iAct.y, viv = iAct.z, a1 = fract(ph * 7.3), a2 = fract(ph * 3.71), a3 = fract(ph * 5.13), t = uT * (.8 + .4 * a1) + ph * 3., corp = iExt.w;
      float extra = floor(iExt.y + .5), objet = mod(floor(extra / 8.), 32.), pieces = floor(extra / 256.), choix = floor(aux.w * .5 + .01);
      if (choix > .5) { bool la = mod(floor(pieces / exp2(mod(choix, 8.))), 2.) > .5; if (choix > 7.5 ? la : !la) { p = vec3(0., 1.3, 0.); return; } } // pièce facultative que cette personne ne porte pas
      if (os.x > 4.5 && os.z > .5 && abs(os.z - objet) > .5) { p = vec3(0., 1.1, 0.); return; }

      /* ce qui se passe autour : direction des voitures (repère de la personne), envie de s'enflammer, peur */
      vec2 ici = instanceMatrix[3].xz, av = instanceMatrix[0].xz / max(length(instanceMatrix[0].xz), 1e-6), vers = vec2(0.); float tot = 0., envie = 0., peur = 0., gens = jambes == 1. ? 0. : 1.;
      for (int i = 0; i < ${N_AUTOS}; i++) { vec2 d = uAuto[i].xy - ici; float l = length(d) + .01, g = uAuto[i].z, w = uAuto[i].w * smoothstep(105., 60., l), u = w / (1. + l * l * .012); vers += u * vec2(dot(d, av), dot(d, vec2(-av.y, av.x))) / l; tot += u; envie = max(envie, w * (smoothstep(.02, .13, g) * (.42 * smoothstep(95., 50., l) + .3 * smoothstep(34., 9., l)) + 1.3 * g * smoothstep(42., 9., l))); peur = max(peur, w * smoothstep(7.5 + 5. * g, 4. + 2.4 * g, l) * smoothstep(.12, .6, g)); }
      for (int i = 0; i < ${N_EV}; i++) { float l = distance(uEv[i].xy, ici), dt = uT - uEv[i].z - l * .016 - .55 * a2; envie = max(envie, uEv[i].w * smoothstep(0., .4, dt) * exp(-max(0., dt) * (.24 + .16 * a3)) * smoothstep(95., 45., l) * 1.35); }
      float voit = clamp(tot * 6., 0., 1.); vers /= max(tot, .0001); float cap = clamp(atan(-vers.y, vers.x + .0001), -1.75, 1.75); voit *= smoothstep(-.85, -.2, vers.x) * gens;
      float seul = .8 * smoothstep(.45, .95, sin(t * .21 + ph) * .6 + sin(t * .083 + a2 * 6.) * .5) * viv, seuil = .16 + .42 * a3 * (1.25 - viv), k = smoothstep(seuil, seuil + .34, envie + seul * .5) * gens; peur *= gens * (.55 + .45 * a1);

      float respire = sin(t * 1.35), penche = .015 + .007 * respire + .012 * sin(t * .43), vrille = 0., monte = 0., avance = 0., genouSol = 0., bouche = .04, saut = 0.;
      vec2 hg, hd, ch = vec2(0.); // hanche et genou, gauche et droite ; chevilles
      vec4 L = vec4(-.03 + .05 * sin(t * .5), .1 + .03 * a2, .22, .12), D = vec4(-.02 + .05 * sin(t * .43 + 1.), .1 + .03 * a1, .24, .12); float lacet = .38 * sin(t * .41) * smoothstep(-.3, .3, sin(t * .17)) + .25 * sin(t * .173 + ph), tangage = .03 + .05 * sin(t * .53);
      float appui = clamp(1.6 * sin(t * .29 + ph), -1., 1.) * (bras == 25. ? .15 : 1.); hg = vec2(.05 + .05 * appui, .04 + .13 * max(0., appui)); hd = vec2(.05 - .05 * appui, .04 + .13 * max(0., -appui));
      if (jambes == 1.) {
        float f = iAct.w, g = f + 3.14159; hd = vec2(.42 * cos(f) + .05, .1 + .95 * pow(max(0., -sin(f + .45)), 1.4) + .12 * max(0., sin(f)));
        hg = vec2(.42 * cos(g) + .05, .1 + .95 * pow(max(0., -sin(g + .45)), 1.4) + .12 * max(0., sin(g))); hd = mix(vec2(.03, .05), hd, viv); hg = mix(vec2(.03, .05), hg, viv);
        ch = -.55 * vec2((hg.x - hg.y) * max(0., sin(g)), (hd.x - hd.y) * max(0., sin(f))); vrille = -.09 * cos(f) * viv; penche = .05 * viv + .01;
        D = vec4(-.38 * cos(f) * viv, .09, .25 + .22 * viv * max(0., -cos(f)), .12); L = vec4(.38 * cos(f) * viv, .09, .25 + .22 * viv * max(0., cos(f)), .12); lacet *= .55;
      }
      if (jambes == 4.) { hg = vec2(1.62, 1.75); hd = vec2(.12, 1.72); ch = vec2(.13, -.0); genouSol = 1.; penche = .3 + .02 * sin(t * 1.3); lacet *= .4; tangage = .12; }

      bool assis = jambes == 2.; vec4 L1 = L, D1 = D, L2 = L, D2 = D; float tg1 = tangage, tg2 = tangage, pe1 = penche, pe2 = penche, b1 = bouche, b2 = bouche, s1 = 0., s2 = 0., v1 = vrille, v2 = vrille;
      pose(bras, t, ph, viv, k, assis, L1, D1, tg1, pe1, b1, s1, v1); if (fete != bras && k > 0.) { pose(fete, t, ph, viv, k, assis, L2, D2, tg2, pe2, b2, s2, v2); L1 = mix(L1, L2, k); D1 = mix(D1, D2, k); tg1 = mix(tg1, tg2, k); pe1 = mix(pe1, pe2, k); b1 = mix(b1, b2, k); s1 = mix(0., s2, k); v1 = mix(v1, v2, k); } else s1 *= k;
      L = L1; D = D1; tangage = tg1; penche = pe1; bouche = b1; vrille = v1; saut = bras == 25. || jambes == 4. ? 0. : s1;

      // regarde passer la voiture : la tête d'abord, puis les épaules ; on se penche pour voir venir
      lacet = mix(lacet, clamp(cap * .72, -1.15, 1.15), voit); vrille += cap * .3 * voit * (jambes == 4. ? .5 : 1.); float cote = clamp(vers.y, -1., 1.) * voit;
      float flanc = 0., hanche = 0.; if (!assis) { flanc = -.034 * appui * 1.4 + .13 * cote * (1. - peur) * (.5 + a2); hanche = .034 * appui; penche += .13 * abs(cote) * (1. - k) * a1; } else { flanc = .05 * sin(t * .29 + ph) + .1 * cote; }
      if (jambes == 1.) { hanche = .022 * sin(iAct.w) * viv; flanc = -hanche * 1.5; }
      vrille += .05 * sin(t * .31 + ph * 3.) + .02 * sin(t * 1.17);

      // petits bonds : seulement par rafales, chacun à son rythme
      if (saut > .01 && !assis) {
        saut *= smoothstep(-.35, .25, sin(t * .6 + ph)) * step(.3, a3 + .25 * viv); float s = fract(t * (.95 + .5 * a2)), v = max(0., 5.6 * s * (1. - s) - .4), pl = 1. - smoothstep(0., .24, min(s, 1. - s)); monte = v * (.1 + .16 * a1) * saut;
        hg = mix(hg, vec2(.1 + .26 * pl, .16 + .5 * pl), saut); hd = mix(hd, vec2(.12 + .28 * pl, .24 + .5 * pl), saut); ch = mix(ch, mix(vec2(-.5), vec2(.12), pl), saut); penche += .05 * pl * saut;
      }
      // recule d'un pas, bras devant, quand ça passe trop près
      if (peur > .01 && !assis) { avance -= .34 * peur; penche -= .2 * peur; monte += .24 * peur * (1. - peur); L = mix(L, vec4(.95, .25, 1.75, .25), peur * .85); if (objet < .5) D = mix(D, vec4(1.05, .3, 1.7, .25), peur * .85); bouche = max(bouche, .8 * peur); hd = mix(hd, vec2(-.1, .3), peur); hg = mix(hg, vec2(.22, .3), peur); }

      if (assis) {
        // la ola parcourt la tribune ; les plus vifs se lèvent aussi quand ça chauffe
        float w = fract((uT * 15. - iAct.w) / 190.) * 190. / 24., vague = bras == 26. || w >= 1. ? 0. : smoothstep(0., .34, w) * smoothstep(1., .62, w) * smoothstep(.12, .3, viv), debout = bras == 26. ? 0. : smoothstep(.35, .95, k) * step(.42, a2 * .6 + viv * .4), o = max(vague, debout), tr = bras == 26. ? 1. : 0.;
        L = mix(L, vec4(2.7 - .3 * a1, -.24, .35, .1), vague); D = mix(D, vec4(2.75 - .3 * a3, -.24, .3, .1), vague); bouche = max(bouche, vague);
        float croise = step(.78, a1) * (1. - o); hg = mix(vec2(1.5, 1.3 + .3 * a3), vec2(.08, .12), o); hd = mix(vec2(1.5 + .2 * croise, 1.3 + .35 * a2 - .2 * croise), vec2(.1, .15), o); ch = vec2(hg.y - hg.x, hd.y - hd.x) * .9 * (1. - tr);
        monte = mix(-.92 + .098, -.5, o); avance = .16 * o; penche = mix(penche + .06 + .1 * sin(ph * 4.) * (1. - tr) + .1 * k, -.02, o); tangage = mix(tangage, -.12, o * .6); flanc *= 1. - .6 * o;
        if (o > .5) { float s = fract(t * (.95 + .5 * a2)); monte += .12 * debout * saut * max(0., 5.6 * s * (1. - s) - .4); }
      } else {
        // la ola passe aussi derrière les barrières : bras levés et petit bond, de proche en proche
        if (jambes < .5 && objet < .5 && bras != 25.) { float w = fract((uT * 15. - iAct.w) / 190.) * 190. / 20., vague = w >= 1. ? 0. : smoothstep(0., .3, w) * smoothstep(1., .6, w) * smoothstep(.2, .4, viv); L = mix(L, vec4(2.7 - .3 * a1, -.24, .3, .1), vague); D = mix(D, vec4(2.75 - .3 * a3, -.24, .3, .1), vague); monte += .13 * vague * a2; bouche = max(bouche, vague); }
        monte -= .92 - max(max(portee(hg.x, hg.y, ch.x), portee(hd.x, hd.y, ch.y)), genouSol * (.42 * cos(hd.x) + .065)); }
      L.y += corp * .55; D.y += corp * .55; L.z += .12 * a2; D.z += .12 * a3; L.x += .04 * sin(t * .83 + ph); D.x += .04 * sin(t * .71);

      float m = os.x, w = 1., ouverture = assis ? .06 + .16 * a3 : jambes == 1. ? .02 : jambes == 4. ? .08 : .022 + .05 * a2;
      if (m == 0.) { w = smoothstep(.93, 1.24, p.y); float g = smoothstep(.8, .95, p.y) * smoothstep(1.42, 1.2, p.y); p.x *= 1. + corp * g * (p.x > 0. ? 1.45 : .7); p.z *= 1. + corp * g; p.x += .006 * respire * smoothstep(1.1, 1.3, p.y) * step(0., p.x); }
      else if (m == 1.) { if (os.z > .5) { float ligne = 1.5548 + 8. * p.z * p.z; p.y = mix(ligne, p.y, clamp(bouche, .1, 1.)); } vec3 c = vec3(-.012, 1.47, 0.); p = c + (p - c) * mix(1., iExt.z, os.y); tr(p.xy, n.xy, vec2(-.008, 1.5), -tangage * os.y); tr(p.zx, n.zx, vec2(0., -.01), lacet * os.y); }
      else if (m == 2.) { plieBras(p, n, os.w > 0. ? D : L, os.w, os.y); }
      else if (m == 3.) {
        bool d = os.w > 0.; vec2 q = d ? hd : hg; float sg = sign(os.w); tr(p.xy, n.xy, vec2(0., .085), (d ? ch.y : ch.x) * os.z); tr(p.yz, n.yz, vec2(.085, os.w), sg * ouverture * os.z * (assis ? 0. : 1.)); tr(p.xy, n.xy, vec2(0., .5), -q.y * os.y);
        tr(p.zx, n.zx, vec2(os.w, 0.), -sg * (jambes == 1. ? .08 : .1 + .22 * (d ? a1 : a3))); tr(p.xy, n.xy, vec2(0., .92), q.x); tr(p.yz, n.yz, vec2(.92, os.w), -sg * ouverture); w = 0.;
      } else if (m == 4.) { float k2 = smoothstep(-.1, .1, p.z), a = mix(hg.x, hd.x, k2), kn = mix(hg.y, hd.y, k2); tr(p.xy, n.xy, vec2(0., .5), -kn * os.z * .6); tr(p.xy, n.xy, vec2(0., .92), a * os.y * (assis ? 1. : .85)); p.z *= 1. + ouverture * 1.5 * os.y; w = 0.; }
      else {
        // objet tenu : reste d'aplomb dans la main
        vec3 nn = vec3(0.), hD = vec3(.004, .79, .175), hG = vec3(.004, .79, -.175), h; plieBras(hD, nn, D, .175, 1.); plieBras(hG, nn, L, -.175, 1.); h = m == 5. ? hD : m == 6. ? hG : .5 * (hD + hG); float id = os.z;
        if (id == 5.) { float o = os.y, w5 = t * (2.4 + 1. * k + .6 * a1); p.x += o * .13 * sin(uT * 8. - o * 6. + ph); p.y -= o * o * .08; tr(p.yz, n.yz, vec2(0.), .1 + (.55 + .35 * k) * sin(w5)); tr(p.xy, n.xy, vec2(0.), -.3); }
        else if (id == 24.) { p.x += os.y * .05 * sin(uT * 13. - os.y * 9. + ph); tr(p.yz, n.yz, vec2(0.), .1 + .45 * k * sin(t * (6. + 2. * fract(ph * 5.7)))); tr(p.xy, n.xy, vec2(0.), -.25); }
        else if (id == 6.) { tr(p.xy, n.xy, vec2(0.), .2 + .03 * sin(t)); tr(p.yz, n.yz, vec2(0.), -.12 + .03 * sin(t * .7)); }
        else if (id == 7.) { float lit = (bras == 7. ? 1. : 0.) * (fete == 15. ? 1. - k : 1.), libre = bras == 7. || bras == 15. || fete == 15. ? 0. : 1.; tr(p.xy, n.xy, vec2(0.), -.62 * lit - 1.2 * libre); if (fete == 15. || bras == 15.) { float e = 1. - lit; tr(p.yz, n.yz, vec2(.0, .0), 1.5708 * e * step(.35, a3)); } }
        else if (id == 17. || id == 18.) { h.y += id == 17. ? .035 : .075; h.x += id == 17. ? -.045 : -.04; tr(p.xy, n.xy, vec2(0.), -tangage * .5); }
        else if (id == 19.) tr(p.xy, n.xy, vec2(0.), .25);
        else if (id == 29. || id == 21.) tr(p.yz, n.yz, vec2(0.), .25 * sin(t * (2.6 + fract(ph * 5.7))));
        else if (id == 0. && m == 6.) { if (bras == 8.) h.y += .03; else tr(p.xy, n.xy, vec2(0.), jambes == 1. ? .16 * cos(iAct.w) * viv : .02 * sin(t)); }
        p += h;
      }
      tr(p.yz, n.yz, vec2(.97, 0.), flanc * w); p.z += hanche * smoothstep(.05, .9, m == 3. ? p.y : 1.);
      tr(p.zx, n.zx, vec2(0.), vrille * w); tr(p.xy, n.xy, vec2(0., .97), -penche * w); p.y += monte; p.x += avance;
    }`;

  const temps = Decor.time, nuit = { value: 0 }, matieres = {}, vecteurs = n => ({ value: Array.from({ length: n }, () => new THREE.Vector4(0, 0, -1e4, 0)) }), autos = vecteurs(N_AUTOS), evenements = vecteurs(N_EV);
  const relier = s => { s.uniforms.uT = temps; s.uniforms.uAuto = autos; s.uniforms.uEv = evenements; };
  function matiere(pres) {
    if (matieres[pres]) return matieres[pres];
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .75, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      relier(s); s.uniforms.uNuit = nuit;
      s.vertexShader = 'varying vec4 vAux; varying vec3 vPos; varying float vMotif, vLum; uniform float uNuit;\n' + SQUELETTE + '\n' + s.vertexShader
        .replace('#include <color_vertex>', `vAux = aux; vAux.w = mod(floor(aux.w + .5), 2.); vPos = position; vMotif = mod(floor(iExt.y + .5), 8.);
          vLum = step(.5, mod(floor(floor(iExt.y + .5) / 16384.), 2.)) * mix(.13, .3, uNuit); if (uNuit > .5) { float ph = 0.; for (int i = 0; i < ${N_AUTOS}; i++) ph = max(ph, uAuto[i].w * smoothstep(46., 8., distance(uAuto[i].xy, instanceMatrix[3].xz))); vLum += .3 * ph; } float te = aux.x;
          vColor = color * (te < .5 ? vec3(1.) : couleur(te < 1.5 ? iCol.x : te < 2.5 ? iCol.y : te < 3.5 ? iCol.z : te < 4.5 ? iCol.w : te < 5.5 ? iExt.x : baskets(fract(iAct.y * 3.37))));
          if (te > 1.5) vColor = mix(vColor, vec3(dot(vColor, vec3(.3, .6, .1))), .16) * (.86 + .26 * fract(iAct.y * 13.7)); // tissus lavés, moins criards
          vColor *= mix(.62, 1., smoothstep(.0, .55, position.y)) * mix(.8, 1., smoothstep(.02, .10, abs(position.z) + max(0., position.y - .95)));`)
        .replace('#include <beginnormal_vertex>', 'vec3 posA = position, objectNormal = normal; anime(posA, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = posA;');
      const relief = pres ? `#include <normal_fragment_maps>
        if (vAux.w > .5) { // froissé du tissu, en relief
          float fr = froisse(vPos), dv = length(vViewPosition), h = fr * .0068 * smoothstep(16., 5., dv); diffuseColor.rgb *= mix(1., .66 + .52 * fr, smoothstep(34., 10., dv)); // creux des plis plus sombres
          vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition), ca = cross(b, normal), cb = cross(normal, a); float det = dot(a, ca);
          vec3 g = sign(det) * (dFdx(h) * ca + dFdy(h) * cb); normal = normalize((abs(det) + 1e-12) * normal - g);
        }` : '#include <normal_fragment_maps>';
      s.fragmentShader = `varying vec4 vAux; varying vec3 vPos; varying float vMotif, vLum; uniform float uNuit;
        float gr(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float bruit(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(gr(i), gr(i + vec3(1, 0, 0)), f.x), mix(gr(i + vec3(0, 1, 0)), gr(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(gr(i + vec3(0, 0, 1)), gr(i + vec3(1, 0, 1)), f.x), mix(gr(i + vec3(0, 1, 1)), gr(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        float froisse(vec3 p) { p.y += p.x * .5 + p.z * .3; return bruit(p * vec3(13., 15., 13.)) + .3 * bruit(p * vec3(30., 38., 30.)); }\n` + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (abs(vAux.x - 2.) < .3 && vMotif > .5) { // motifs du haut : rayures, carreaux, bloc, écusson
            vec3 autre = mix(vec3(.86), vec3(.05), step(.35, dot(vColor, vec3(.3, .6, .1)))); float e = 0.;
            if (vMotif < 1.5) e = smoothstep(.0, .12, abs(fract(vPos.y * 17.) - .5) - .22);
            else if (vMotif < 2.5) { vec2 q = abs(fract(vec2(vPos.y, vPos.z + vPos.x * .4) * 15.) - .5); e = .38 * (step(.27, q.x) + step(.27, q.y)); }
            else if (vMotif < 3.5) e = smoothstep(1.205, 1.21, vPos.y) * smoothstep(1.315, 1.31, vPos.y);
            else if (vPos.x > 0.) { vec2 q = vec2(vPos.z, vPos.y - 1.25); float r = length(q); e = smoothstep(.066, .063, r) - smoothstep(.05, .047, r) + step(abs(q.x * .7 + q.y), .011) * step(r, .048); }
            diffuseColor.rgb = mix(diffuseColor.rgb, autre * vColor.g / max(vColor.g, .001), e * .9);
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vAux.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * max(0., -vAux.z);')
        .replace('#include <normal_fragment_maps>', relief)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float bord = pow(max(0., 1. - abs(dot(normal, normalize(vViewPosition)))), 3.); // liseré : lumière de la ville la nuit, duvet du tissu le jour
          totalEmissiveRadiance += diffuseColor.rgb * (max(0., vAux.z) + (vAux.x > .5 && vAux.x < 1.5 ? vec3(.07, .025, .015) : vec3(0.)) + uNuit * .05) + diffuseColor.rgb * mix(vec3(1.), vec3(1., .76, .5), uNuit) * vLum * (.55 + .45 * dot(normal, (viewMatrix * vec4(.0, 1., 0., 0.)).xyz)) + bord * mix(diffuseColor.rgb * .12, vec3(.075, .035, .12), uNuit);`);
    };
    m.customProgramCacheKey = () => 'gensB' + pres; return matieres[pres] = m;
  }
  // Silhouette qui ne sert qu'à porter l'ombre des personnages proches : une forme simple au lieu du modèle complet
  function matiereOmbre() {
    if (matieres.o) return matieres.o; const vu = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), prof = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    for (const m of [vu, prof]) { m.onBeforeCompile = s => { relier(s); s.vertexShader = SQUELETTE + '\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nOmbre = vec3(0.); anime(transformed, nOmbre);'); }; m.customProgramCacheKey = () => 'gensOmbre'; }
    return matieres.o = { vu, prof };
  }

  /* ---------- 4. Foule ---------- */
  const PEAUX = ['#e9bb98', '#e0aa84', '#d49a72', '#c98d63', '#ab7048', '#8a5535', '#6a3f28', '#4d2d1e'], CHEVEUX = ['#17120f', '#241811', '#3a2416', '#5a3820', '#8a5a2c', '#c49a5a', '#8e3b1e', '#9a9894'];
  const VETEMENTS = {
    stade: { haut: ['#e8e6e0', '#c9402c', '#2f6aa8', '#e2b23a', '#35443f', '#7fa7c4', '#d98a6a', '#4f7f56', '#f0ede6', '#24303f', '#b24a5c', '#8c8f95', '#e07a2e', '#5c4b7a'], bas: ['#2f4058', '#3f5674', '#5b7493', '#23262c', '#b9a47e', '#6b6355', '#8a8d90'], acc: ['#d8321f', '#1c62b5', '#f1c21b', '#f2f2ee', '#1f7a48', '#23272e', '#e8792b'] },
    tokyo: { haut: ['#23262f', '#2c3548', '#5a4632', '#8a7a5e', '#6e2f38', '#46505c', '#c3bdb0', '#2f4a44', '#b05a35', '#3c3350', '#99a3ad', '#c9a23a'], bas: ['#1a1c22', '#262c3a', '#33405a', '#3b3632', '#4d4f56'], acc: ['#d8344a', '#e9e7ea', '#2a7fd0', '#20232b', '#f0b429', '#7a3fc0', '#2f9d86', '#e8759a'] },
  };
  VETEMENTS.touge = VETEMENTS.tokyo;
  VETEMENTS.canyon = { haut: ['#c9b48e', '#a5452c', '#5b7a94', '#e6dcc6', '#7a4a2c', '#3c5a5c', '#d08a3c', '#8f3b34', '#f0e6d2', '#4a4038'], bas: ['#3d5674', '#2f4058', '#5b7493', '#6a5236', '#2a2622'], acc: ['#8a6238', '#d9c39a', '#3a2a1e', '#b98b52', '#e8dcc2', '#7a2f22'] };
  VETEMENTS.boue = { haut: ['#e0b21e', '#d8642a', '#2f6a4a', '#3a6f96', '#b5382c', '#5a6b3a', '#26323e', '#e8dcc0', '#7a4a2c', '#4a3f5e'], bas: ['#2f3a48', '#3f4a38', '#23262c', '#5a4a36', '#4a5666'], acc: ['#d8321f', '#f1c21b', '#1f7a48', '#e8e2d2', '#1c62b5', '#23272e'] };
  // l'hiver, manteaux sombres et anoraks vifs mêlés
  const FROID = { haut: ['#2b3442', '#7a2f35', '#3c5a4a', '#c8452c', '#2f6aa8', '#e2a92a', '#6b5a48', '#1f2329', '#8c94a0', '#b98d5a', '#5a3f66', '#d9d3c6'], bas: ['#23262c', '#2f3a4a', '#4a4238', '#3a3f48'], acc: ['#c9322a', '#e9e4da', '#2f6aa8', '#e2b23a', '#3f7a55', '#7a3a4a', '#2a2e36'] };
  // Qui peut jouer quel rôle, selon le lieu et la saison
  const ROLES = {
    stade: { assis: ['gradin1', 'gradin2', 'gradin3', 'gradin4', 'gradin5', 'gradin6', 'gradin7', 'ancien'], debout: ['fan', 'gradin1', 'gradin3', 'gradin7', 'gradin2', 'fanF', 'gradin6', 'filme'], passant: ['gradin5', 'gradin3', 'gradin6', 'gradin4', 'gradin1', 'gradin7', 'gradin2', 'ancien'] },
    tokyo: { assis: ['bomber', 'cuir', 'hiver', 'chignon', 'lyceen', 'plissee'], debout: ['bomber', 'cuir', 'cire', 'trench', 'chignon', 'pardessus', 'lyceen', 'bureau'], passant: ['bureau', 'trench', 'lyceen', 'bomber', 'plissee', 'cire', 'cuir', 'pardessus', 'chignon'], serveur: ['cuisine'] },
    touge: { assis: ['bomber', 'chignon', 'hiver', 'cuir'], debout: ['bomber', 'cuir', 'lyceen', 'chignon', 'hiver', 'filme'], passant: ['bomber', 'cuir', 'hiver', 'chignon', 'lyceen'], serveur: ['cuisine'] },
    canyon: { assis: ['gradin1', 'cowboy', 'desert', 'ranch', 'gradin5', 'cowgirl'], debout: ['cowboy', 'fan', 'desert', 'ranch', 'filme', 'cowgirl', 'routard', 'gradin1'], passant: ['ranch', 'cowgirl', 'routard', 'cowboy', 'gradin5', 'desert'] },
    // boue : public de rallye après la pluie, cirés, bottes et parapluies
    boue: { assis: ['cire', 'hiver', 'bomber', 'chignon'], debout: ['cire', 'fan', 'hiver', 'pardessus', 'bomber', 'trench', 'filme', 'chignon', 'cire'], passant: ['pardessus', 'trench', 'cire', 'hiver', 'bomber'], serveur: ['serveur'] },
  };
  const COUVERTS = ['hiver', 'hiverF', 'parka', 'laine', 'caban'], HIVER = { stade: COUVERTS, tokyo: ['hiver', 'hiverF', 'laine', 'caban', 'pardessus', 'trench'], touge: COUVERTS, canyon: ['hiver', 'hiverF', 'parka', 'laine', 'cowboy', 'cowgirl'], boue: ['parka', 'hiverF', 'hiver', 'laine', 'caban'] };
  const SEULS = { mecano: ['mecano'], commissaire: ['commissaire'], serveur: ['serveur'], photographe: ['photographe'] };
  // Gestes de repos par rôle, puis gestes d'enthousiasme
  const REPOS = { assis: [1, 1, 1, 10, 1, 2, 16, 4, 28], debout: [0, 9, 10, 11, 16, 2, 16, 13, 4, 0], passant: [0, 11, 9, 10, 16], mecano: [12, 9, 10, 0, 11, 16], commissaire: [0, 9], photographe: [18], serveur: [8] };
  const FETE = { assis: [3, 2, 13, 28, 27, 4, 22, 30], debout: [3, 13, 27, 28, 14, 22, 2, 3, 13, 30, 4], passant: [4, 2, 13, 28, 0], mecano: [13, 27, 28, 2], commissaire: [0, 4], photographe: [18], serveur: [8] };
  // Objet tenu -> [gestes de repos possibles], geste quand ça s'enflamme, chance qu'on le sorte
  const TENU = { drapeau: [[5], 5, .8], parapluie: [[6], 6, .8], telephone: [[7, 15, 15], 15, .5], jumelles: [[17], 17, .35], appareil: [[18], 18, 1], corne: [[19], 19, .3], gobelet: [[20], 20, .4], mousse: [[29], 29, .3], tendue: [[23], 23, .5], fanion: [[24], 24, .5] };

  /* ---------- Public au bord de la route ----------
     Des groupes serrés là où il se passe quelque chose (départ, épingles, réception des sauts, arrivée), des petits groupes ailleurs, plus des photographes
     et des commissaires. On ne devine pas la place libre : on la mesure, en rangeant dans des cases de 0,5 m tout ce qui est déjà construit au bord. */
  const BORDS = { // marge et fond : écarts mini et maxi au bord de la route ; total : nombre de personnes ; plancher : hauteur du premier gradin au-dessus de la route (on voit par-dessus les murets)
    stade: { marge: 1.6, fond: 13, total: 1500, colle: 4.2, plancher: .85, acier: 1 }, tokyo: { marge: 2.4, fond: 10, total: 720, colle: 5, plancher: .6, acier: 1 }, touge: { marge: 1.3, fond: 12, total: 1100, colle: 5, plancher: .5 },
    canyon: { marge: 2.2, fond: 13, total: 1050, colle: 5, plancher: .45 }, boue: { marge: 2, fond: 12, total: 1050, colle: 5, plancher: .5 },
  }, LARGE = 2.42, PROF = .78, MARCHE_H = .36; // un gradin mobile : largeur, profondeur et hauteur d'une marche
  const CASE = .5, HAUT_ROUTE = 1.3;
  // Gradins mobiles : marches en tôle ou en planches sur pieds, garde-corps devant, bâches à messages. x le long de la piste, +z vers la route, y = 0 au premier plancher
  function gradinsMobiles(ctx, B, L, r) {
    if (!L.length) return; const { many, tex, th } = ctx, tube = (a, b, e, n = 5) => { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), l = D.length(), g = new THREE.CylinderGeometry(e, e, l, n, 1, true); return g.applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(D, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()), new THREE.Vector3(1, 1, 1))); }, pave = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const l = LARGE - .06, C = B.acier ? { plan: th === 'tokyo' ? '#4a4f5a' : '#aab2ba', nez: th === 'tokyo' ? '#ffb52e' : '#ffd21a', pied: '#8d959e', o: { rough: .5, metal: .55 }, garde: '#c9ced4' } : { plan: th === 'boue' ? '#8d7048' : th === 'canyon' ? '#b08a5c' : '#7d6243', nez: '#6b4c2c', pied: '#5c4327', o: { rough: .85 }, garde: '#a07c50' };
    const gradin = n => {
      const plan = [], nez = [], pied = []; for (let t = 0; t < n; t++) {
        const y = t * MARCHE_H, z = -(t + .5) * PROF; if (B.acier) plan.push(pave(l, .05, PROF + .02, 0, y, z)); else for (let k = 0; k < 3; k++) plan.push(pave(l, .045, PROF / 3 - .02, 0, y, z + (k - 1) * PROF / 3));
        nez.push(pave(l, .06, .035, 0, y, z + PROF / 2)); if (t) plan.push(pave(l, .12, .02, 0, y - MARCHE_H / 2, z + PROF / 2 - .01));
        for (const x of [-1.1, 0, 1.1]) pied.push(tube([x, y, z], [x, -3.2, z], .028, 4)); pied.push(tube([-1.1, y - .1, z], [1.1, -.55, z], .016, 3));
      }
      const haut = (n - 1) * MARCHE_H, d = -n * PROF; for (const x of [-1.14, 1.14]) pied.push(tube([x, 0, 0], [x, .92, 0], .022), tube([x, haut, d], [x, haut + 1.02, d], .022), tube([x, .92, 0], [x, haut + 1.02, d], .02), tube([x, .5, 0], [x, haut + .55, d], .015, 4)); pied.push(tube([-1.14, haut + 1.02, d], [1.14, haut + 1.02, d], .022), tube([-1.14, haut + .55, d], [1.14, haut + .55, d], .016, 4));
      const garde = [tube([-1.14, .92, 0], [1.14, .92, 0], .024), tube([-1.14, .12, 0], [1.14, .12, 0], .016, 4)]; if (B.acier) for (let k = -7; k <= 7; k++) garde.push(tube([k * .15, .12, 0], [k * .15, .92, 0], .009, 3)); else garde.push(pave(l, .12, .03, 0, .5, 0));
      return Decor.tint([[plan, C.plan, C.o], [nez, C.nez, th === 'tokyo' ? { em: 1.1 } : { rough: .6 }], [pied, C.pied, C.o], [garde, C.garde, C.o]]);
    };
    for (let n = 1; n <= 4; n++) { const G = L.filter(q => q.n === n); if (G.length) many(gradin(n), Decor.matter(), G.map(q => ({ x: q.x, y: q.y, z: q.z, h: q.h })), { recv: 1 }); }
    /* Bâches accrochées, à messages : un seul maillage, une image pour tout */
    const MOTS = { stade: ['ALLEZ !', 'PLUS VITE', 'À FOND', 'GHOSTLINE', 'ON EST LÀ', 'GAZ !'], tokyo: ['最速', '頑張れ！', 'GHOSTLINE', 'DRIFT 命', '夜の王者', 'いけ！'], canyon: ['GO GO GO', 'YEEHAW', 'GHOSTLINE', 'FULL GAZ', 'EL FUEGO', 'PLEIN OUEST'], boue: ['PLUS DE BOUE', 'À FOND', 'GHOSTLINE', 'ALLEZ !', 'ÇA GLISSE', 'GAZ !'] }[th]; if (!MOTS) return;
    const COUL = [['#d8281c', '#fff4d8'], ['#f4f1ea', '#1d2430'], ['#1c56a8', '#ffffff'], ['#ffd21a', '#1d2430'], ['#17191e', '#ffd21a'], ['#1f8a5a', '#ffffff']], t = tex(1024, 512, (g, w, h) => MOTS.forEach((m, i) => { const x = i % 2 * w / 2, y = Math.floor(i / 2) * h / 3, L = w / 2, H = h / 3; g.fillStyle = COUL[i][0]; g.fillRect(x, y, L, H); g.fillStyle = COUL[i][1]; g.globalAlpha = .9; g.fillRect(x, y + 6, L, 5); g.fillRect(x, y + H - 11, L, 5); g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; let f = 104; do g.font = `900 ${f}px ${ctx.JP}`; while (g.measureText(m).width > L * .88 && (f -= 6) > 20); g.fillText(m, x + L / 2, y + H / 2 + 4); }));
    const p = [], n = [], uv = [], E = 1.12; L.forEach((q, i) => { // une bâche sous le plancher (elle cache les pieds), parfois une autre au garde-corps
      for (const [y0, y1, chance] of [[-.62, -.06, .8], [.16, .88, .28]]) { if (r() > chance) continue; const k = Math.floor(r() * MOTS.length), u0 = k % 2 * .5 + .004, u1 = u0 + .492, v1 = 1 - Math.floor(k / 2) / 3 - .004, v0 = v1 - 1 / 3 + .008, c = Math.cos(q.h), s2 = Math.sin(q.h), nx = -s2, ny = c, D = -.04; // devant, côté piste
      for (let a = 0; a < 6; a++) for (const [f, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const w = (a + f) / 6, X = (w * 2 - 1) * E, pli = .012 * Math.sin(w * 21 + i), d = D - pli, y = mixe(y0, y1, b) - .02 * Math.sin(w * PI) * b; p.push(q.x + c * X + nx * d, q.z + y, -(q.y + s2 * X + ny * d)); n.push(-nx, 0, ny); uv.push(mixe(u0, u1, w), mixe(v0, v1, b)); } }
    });
    if (!p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ctx.add(g, new THREE.MeshStandardMaterial({ map: t, roughness: .7, side: THREE.DoubleSide, envMapIntensity: .5 }), { cast: 0 });
  }
  function* bordures(ctx) {
    const { T, HW, S, r, th, clear, ground } = ctx, B = BORDS[th], N = T.N, fin = T.open ? T.fin : N; if (!B || World.sansBordures) return; if (Decor.enCours.length) yield Promise.all(Decor.enCours);
    /* 1. Les lieux : [mètre du centre, demi-longueur, côté (+ gauche), personnes] */
    const Z = [], courbure = i => { let k = 0; for (let j = -10; j <= 10; j += 2) k += T.K[(i + j + N) % N]; return k / 11; }, dans = i => T.open ? i > 4 && i < Math.min(fin + 85, N - 8) : true;
    const poser = (i, l, c, n, genre) => { i = Math.round(i); if (dans(i)) Z.push({ i: (i + N) % N, l, c, n, genre }); };
    for (const c of [1, -1]) { poser(T.open ? 26 : 14, 28, c, 62, 'depart'); if (T.open) { poser(fin - 4, 32, c, 70, 'arrivee'); poser(fin + 58, 18, c, 22, 'arrivee'); } else poser(54, 18, c, 22, 'arrivee'); } // au-delà de la ligne : là où l'on s'arrête, derrière la voiture du podium
    const virages = []; for (let i = 30; i < fin - 30; i += 4) virages.push([Math.abs(courbure(i)), i, courbure(i) > 0 ? -1 : 1]); virages.sort((a, b) => b[0] - a[0]); const forts = []; for (const v of virages) if (v[0] > .013 && forts.length < (T.drift ? 11 : 9) && forts.every(q => Math.abs(q[1] - v[1]) > 55)) forts.push(v);
    forts.forEach(([k, i, dehors], n) => { const m = Math.round(24 + 34 * Math.min(1, k / .055)); poser(i + 4, 28, dehors, m * 1.9, 'virage'); if (n < 5) poser(i - 2, 11, -dehors, m * .5, 'virage'); });
    for (const j of Decor.enRangs(T, T.sauts)) if (!j.bosse && Z.length < 34) for (const c of [1, -1]) poser(j.s + j.len + 20, 15, c, 36, 'saut');
    for (let i = 70, c = 1; i < fin - 40; i += (th === 'touge' ? 44 : 62) + r() * (th === 'touge' ? 34 : 50), c = r() < .6 ? -c : c) if (Z.every(z => Math.abs(z.i - i) > z.l + 16)) poser(i, th === 'touge' ? 9 : 5, c, 5 + r() * 6, 'droite');
    if (Decor.souffle()) yield;

    const t1 = performance.now();
    /* 2. Relevé : pour chaque case du bord, plein (1 : bas, on voit par-dessus ; 2 : haut) et hauteur du sol sous les pieds */
    // Cases rangées par blocs de 8 x 8 (4 m), créés seulement là où il y a un lieu : un tableau de blocs, puis des tableaux simples
    const nl = Math.ceil((B.fond + 1.5) / CASE), X0 = Math.min(...T.X) - 40, Y0 = Math.min(...T.Y) - 40, LB = Math.ceil((Math.max(...T.X) + 40 - X0) / 4) + 1, HB = Math.ceil((Math.max(...T.Y) + 40 - Y0) / 4) + 1, blocs = new Int32Array(LB * HB).fill(-1); let nBlocs = 0;
    const point = (s, off) => { const f = ((s % N) + N) % N, i = Math.floor(f), j = (i + 1) % N, k = f - i, tx = mixe(T.TX[i], T.TX[j], k), ty = mixe(T.TY[i], T.TY[j], k), l = 1 / Math.hypot(tx, ty); return { x: mixe(T.X[i], T.X[j], k) - ty * l * off, y: mixe(T.Y[i], T.Y[j], k) + tx * l * off, zr: T.Z ? mixe(T.Z[i], T.Z[j], k) : 0, h: Math.atan2(ty, tx) }; };
    const bloc = (x, y) => { const a = Math.floor((x - X0) / 4), b = Math.floor((y - Y0) / 4); return a < 0 || b < 0 || a >= LB || b >= HB ? -1 : b * LB + a; }, semis = [];
    for (const z of Z) for (let u = -z.l - 1; u <= z.l + 1; u += CASE * .8) for (let k = 0; k < nl; k++) { const p = point(z.i + u, z.c * (HW + .3 + k * CASE)), b = bloc(p.x, p.y); if (b < 0) continue; if (blocs[b] < 0) blocs[b] = nBlocs++; semis.push(p.x, p.y); }
    const aDegager = th === 'tokyo' ? [] : S.people.filter(q => (q.kind === 'debout' || q.kind === 'passant') && !clear(q.x, q.y, HW + 26));
    for (const q of aDegager) for (let a = -2; a <= 2; a += CASE) for (let b = -2; b <= 2; b += CASE) { const e = bloc(q.x + a, q.y + b); if (e < 0) continue; if (blocs[e] < 0) blocs[e] = -2; semis.push(q.x + a, q.y + b); }
    for (let i = 0; i < blocs.length; i++) if (blocs[i] === -2) blocs[i] = nBlocs++;
    const sol = new Float32Array(nBlocs * 64).fill(1e9), pied = new Float32Array(nBlocs * 64).fill(-9), haut = new Uint8Array(nBlocs * 64), loinDesRoutes = new Uint8Array(nBlocs * 64), plafond = new Float32Array(nBlocs).fill(-1e9), fond = new Float32Array(nBlocs).fill(1e9);
    const cle = (x, y) => { const a = (x - X0) * 2, b = (y - Y0) * 2; if (!(a >= 0 && b >= 0)) return -1; const ia = a | 0, ib = b | 0; if (ia >> 3 >= LB || ib >> 3 >= HB) return -1; const k = blocs[(ib >> 3) * LB + (ia >> 3)]; return k < 0 ? -1 : k * 64 + (ib & 7) * 8 + (ia & 7); };
    for (let i = 0; i < semis.length; i += 2) { const k = cle(semis[i], semis[i + 1]); if (k < 0 || sol[k] < 1e8) continue; const h = sol[k] = ground(semis[i], semis[i + 1]), b = k >> 6; if (h > plafond[b]) plafond[b] = h; if (h < fond[b]) fond[b] = h; }
    // un lieu à portée ? (bas, haut : tranche de hauteur occupée par l'objet)
    const touches = (x, y, Q, bas, dessus) => { const a0 = Math.max(0, Math.floor((x - Q - X0) / 4)), a1 = Math.min(LB - 1, Math.floor((x + Q - X0) / 4)), b1 = Math.min(HB - 1, Math.floor((y + Q - Y0) / 4)); for (let b = Math.max(0, Math.floor((y - Q - Y0) / 4)); b <= b1; b++) for (let a = a0; a <= a1; a++) { const k = blocs[b * LB + a]; if (k >= 0 && bas < plafond[k] + 2.3 && dessus > fond[k] - .5) return true; } return false; };
    const M = new THREE.Matrix4(), I = new THREE.Matrix4(), V = new THREE.Vector3(), W = new Float32Array(9), marque = (k, h) => { h -= sol[k]; if (h > .38) { if (h < HAUT_ROUTE) haut[k] |= 1; else if (h < 2.3) haut[k] |= 2; } else if (h > pied[k]) pied[k] = h; };
    const releve = () => { // un triangle : à plat, case par case ; debout, échantillonné tous les 40 cm
      const ax = W[0], ay = -W[2], az = W[1], bx = W[3] - ax, by = -W[5] - ay, bz = W[4] - az, cx = W[6] - ax, cy = -W[8] - ay, cz = W[7] - az, x0 = ax + Math.min(0, bx, cx), x1 = ax + Math.max(0, bx, cx), y0 = ay + Math.min(0, by, cy), y1 = ay + Math.max(0, by, cy), large = Math.max(x1 - x0, y1 - y0);
      if (large < .4 && Math.abs(bz) + Math.abs(cz) < .8) { const k = cle(ax + (bx + cx) / 3, ay + (by + cy) / 3); if (k >= 0) marque(k, az + (bz + cz) / 3); return; } if (!touches((x0 + x1) / 2, (y0 + y1) / 2, large / 2, az + Math.min(0, bz, cz), az + Math.max(0, bz, cz))) return;
      const d = bx * cy - by * cx; if (large > .8 && Math.abs(d) > .12 * large) { for (let y = Math.max(Y0, y0) + .25; y <= y1; y += CASE) for (let x = Math.max(X0, x0) + .25; x <= x1; x += CASE) { const k = cle(x, y); if (k < 0) { x += CASE * (7 - ((x - X0) * 2 & 7)); continue; } const u = ((x - ax) * cy - (y - ay) * cx) / d, v = (bx * (y - ay) - by * (x - ax)) / d; if (u >= -.02 && v >= -.02 && u + v <= 1.04) marque(k, az + u * bz + v * cz); } if (Math.abs(bz) + Math.abs(cz) < .3) return; }
      const l = Math.max(Math.hypot(bx, by, bz), Math.hypot(cx, cy, cz), Math.hypot(cx - bx, cy - by, cz - bz)), n = Math.min(48, Math.max(1, Math.ceil(l / .4))); for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const u = a / n, v = b / n, k = cle(ax + u * bx + v * cx, ay + u * by + v * cy); if (k >= 0) marque(k, az + u * bz + v * cz); }
    };
    // le ciel, l'horizon et la chaussée ne gênent personne (ailleurs qu'au stade, la route porte trottoirs et glissières)
    const maillages = []; ctx.grp.updateMatrixWorld(true); for (const m0 of ctx.grp.children) if (!/^(ciel|horizon|traces)$/.test(m0.userData.part) && (th !== 'stade' || m0.userData.part !== 'route')) m0.traverse(m => { if (m.isMesh && m.geometry.attributes.position && !m.isReflector && !m.userData.mobile) maillages.push(m); });
    for (const [liste, G] of ctx.grp.userData.lods || []) for (const [g, mt] of G) maillages.push({ geometry: g, material: mt, liste, isInstancedMesh: true, matrixWorld: ctx.grp.matrixWorld });
    for (const m of maillages) {
      const g = m.geometry, P = g.attributes.position, X = g.index, n = X ? X.count : P.count, mt = Array.isArray(m.material) ? m.material[0] : m.material; if (n < 3 || !mt || P.isInterleavedBufferAttribute || mt.transparent && mt.opacity < .99 || mt.blending === THREE.AdditiveBlending || mt.isShaderMaterial) continue; if (!g.boundingSphere) g.computeBoundingSphere();
      const c = g.boundingSphere, nb = m.liste ? m.liste.length : m.isInstancedMesh ? m.instanceMatrix.count : 1, A = P.array, terrain = nb === 1 && n > 300000; if (terrain) continue; const seul = nb === 1;
      for (let k = 0; k < nb; k++) {
        if (seul && !m.isInstancedMesh) M.copy(m.matrixWorld); else if (m.liste) { const q = m.liste[k], v = q.s || 1; M.makeRotationY(q.h || 0).scale(V.set(v, q.sy || v, v)).setPosition(q.x, q.z || 0, -q.y); } else { I.fromArray(m.instanceMatrix.array, k * 16); I.elements[3] = I.elements[7] = I.elements[11] = 0; I.elements[15] = 1; M.multiplyMatrices(m.matrixWorld, I); } const e = M.elements, x = e[0] * c.center.x + e[4] * c.center.y + e[8] * c.center.z + e[12], y = e[1] * c.center.x + e[5] * c.center.y + e[9] * c.center.z + e[13], z = e[2] * c.center.x + e[6] * c.center.y + e[10] * c.center.z + e[14], Q = c.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])); if (!(Q > .26)) continue;
        if (Q < 60 && !touches(x, -z, Q, y - Q, y + Q) || Q >= 60 && !seul) continue; if ((k & 31) === 0 && Decor.souffle()) yield;
        if (Q < 2.2 && !seul && n > 30) { // petit objet répété : sa boîte suffit
          if (!g.boundingBox) g.computeBoundingBox(); const b0 = g.boundingBox.min, b1 = g.boundingBox.max, bas = e[13] + b0.y * e[5], h = e[13] + b1.y * e[5] - .04, L = Math.hypot(e[0], e[2]) || 1, na = Math.ceil((b1.x - b0.x) * L / .42) + 1, nz = Math.ceil((b1.z - b0.z) * L / .42) + 1;
          for (let a = 0; a <= na; a++) for (let b = 0; b <= nz; b++) { const lx = mixe(b0.x, b1.x, a / na), lz = mixe(b0.z, b1.z, b / nz), q = cle(e[0] * lx + e[8] * lz + e[12], -(e[2] * lx + e[10] * lz + e[14])); if (q < 0 || bas - sol[q] > 2.2) continue; if (h - sol[q] > HAUT_ROUTE) haut[q] |= 3; else if (h - sol[q] > .42) haut[q] |= 1; } continue;
        }
        let pres = null; /* grand maillage : on écarte d'abord les sommets loin de tout lieu */ if (seul && n > 1500) {
          pres = new Uint8Array(P.count); for (let v = 0, o = 0; v < P.count; v++, o += 3) { const a = A[o], b = A[o + 1], d = A[o + 2], u = (e[0] * a + e[4] * b + e[8] * d + e[12] - X0) * .25, w = (-e[2] * a - e[6] * b - e[10] * d - e[14] - Y0) * .25; if (u >= 0 && w >= 0 && u < LB && w < HB) { const c = blocs[(w | 0) * LB + (u | 0)]; if (c >= 0) { const h = e[1] * a + e[5] * b + e[9] * d + e[13]; if (h < plafond[c] + 2.4 && h > fond[c] - 4) pres[v] = 1; } } } if (Decor.souffle()) yield;
        }
        const court = 3.9 / (Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[8] * e[8] + e[9] * e[9] + e[10] * e[10], e[4] * e[4] + e[5] * e[5] + e[6] * e[6])) || 1), xa = X && X.array;
        for (let t = 0; t < n; t += 3) {
          if (pres) { const a = xa ? xa[t] : t, b = xa ? xa[t + 1] : t + 1, d = xa ? xa[t + 2] : t + 2; if (!(pres[a] | pres[b] | pres[d])) { const p = a * 3, q = b * 3, w = d * 3; if (Math.abs(A[p] - A[q]) + Math.abs(A[p + 1] - A[q + 1]) + Math.abs(A[p + 2] - A[q + 2]) < court && Math.abs(A[p] - A[w]) + Math.abs(A[p + 1] - A[w + 1]) + Math.abs(A[p + 2] - A[w + 2]) < court) continue; } }
          for (let j = 0; j < 3; j++) { const o = (X ? X.array[t + j] : t + j) * 3, a = A[o], b = A[o + 1], d = A[o + 2]; W[j * 3] = e[0] * a + e[4] * b + e[8] * d + e[12]; W[j * 3 + 1] = e[1] * a + e[5] * b + e[9] * d + e[13]; W[j * 3 + 2] = e[2] * a + e[6] * b + e[10] * d + e[14]; }
          if (pres) { let ras = 0; while (ras < 9) { const k = cle(W[ras], -W[ras + 2]); if (k < 0 || W[ras + 1] - sol[k] > .06) break; ras += 3; } if (ras === 9) continue; } // au ras du sol : rien à noter
          releve(); if ((t & 8191) === 0 && Decor.souffle()) yield;
        }
      }
    }
    /* Ceux que le décor a placés avant que poussent plantes et barrières : un pas de côté vers la case libre la plus proche, sinon ils restent chez eux */
    const prises = new Set(aDegager.map(q => cle(q.x, q.y))), partis = new Set();
    for (const q of aDegager) {
      const k = cle(q.x, q.y); if (k < 0 || Math.abs((q.z || 0) - sol[k]) > .3) continue; const gene = (x, y) => { for (const [a, b] of [[0, 0], [.2, 0], [-.2, 0], [0, .2], [0, -.2]]) { const c = cle(x + a, y + b); if (c < 0 || haut[c]) return true; } return false; }; if (!gene(q.x, q.y)) continue;
      let mieux = null, md = 9; for (let a = -1.75; a <= 1.76; a += .25) for (let b = -1.75; b <= 1.76; b += .25) { const d = a * a + b * b, x = q.x + a, y = q.y + b, c = cle(x, y); if (d < md && c >= 0 && pied[c] > -9 && Math.abs(sol[c] + Math.max(0, pied[c]) - (q.z || 0)) < .3 && !prises.has(c) && !gene(x, y) && clear(x, y, HW + 1.3)) { md = d; mieux = [x, y, c]; } }
      if (mieux) { [q.x, q.y] = mieux; q.z = sol[mieux[2]] + Math.max(0, pied[mieux[2]] > -.5 ? pied[mieux[2]] : 0); prises.add(mieux[2]); } else if (haut[k]) partis.add(q);
    }
    if (partis.size) S.people = S.people.filter(q => !partis.has(q));
    const t2 = performance.now(); if (Decor.souffle()) yield;

    /* 3. Placement : par tranche de 50 cm, le premier rang se met au plus près de la route où il y a la place et la vue */
    const deja = new Map(), voisinage = (x, y, d) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of deja.get(Math.floor(x) + a + (Math.floor(y) + b) * 131071) || []) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < d * d) return true; return false; }, note = (x, y) => { const k = Math.floor(x) + Math.floor(y) * 131071; (deja.get(k) || deja.set(k, []).get(k)).push([x, y]); };
    for (const q of S.people) note(q.x, q.y); const total = Math.round(B.total * (T.open ? 1.25 : 1)); let poses = 0, demande = Z.reduce((a, z) => a + z.n, 0); const dose = Math.min(1.5, total / demande);
    const libreIci = (s, off, c, large = .3) => { for (const [a, b] of [[0, 0], [large, 0], [-large, 0], [0, large], [0, -large]]) { const p = point(s + a, c * (off + b)), q = cle(p.x, p.y); if (q < 0 || haut[q]) return null; } const p = point(s, c * off), q = cle(p.x, p.y); if (!clear(p.x, p.y, HW + 1.3) || Math.abs(sol[q] - p.zr) > 2.4) return null; p.z = sol[q] + (pied[q] > -.5 ? Math.max(0, pied[q]) : 0); return p; };
    const vueLibre = (s, off, c) => { for (let o = HW + 1; o < off - .6; o += CASE) { const p = point(s, c * o), q = cle(p.x, p.y); if (q >= 0 && haut[q] & 2) return false; } return true; };
    const FAM = r() * 9;
    // Une personne du public ; t = rang (0 : contre la barrière). De temps en temps deux voisins se parlent, un adulte porte un enfant
    function personne(z, p, t) {
      const versDepart = z.c * (.2 + .4 * r()) * (r() < .8 ? 1 : -1), pair = r() < .16, q = { x: p.x, y: p.y, z: p.z, h: p.h + versDepart * .7 + (pair ? (r() < .5 ? .8 : -.8) : 0), kind: 'debout', source: 'bord', appui: t === 0 ? 1 : 0, fete: z.genre === 'depart' || z.genre === 'arrivee' || r() < .45 ? 1 : 0, enfant: t === 0 && r() < .16, ecart: (p.o || 0) - HW };
      if (r() < .07) { q.nom = ctx.saison === 'hiver' || th === 'tokyo' || th === 'touge' ? 'hiver' : 'fan'; q.tenu = 'drapeau'; q.enfant = 0; q.fete = 1; }
      if (t > 0 && !q.tenu && !ctx.TH.night && r() < .08) { q.porteur = 1; q.phase = r() * 90; q.enfantPorte = { ...q, porteur: 0, porte: 1, enfant: 1 }; } S.people.push(q); poses++; if (!q.porteur && !q.enfant && (!z.fond || t >= z.fond.rang)) { q.rang = t; z.fond = q; }
    }
    // Gradin mobile de `n` marches dont le devant est à l'écart o : toutes ses cases doivent être vides, et son sol plus bas que le plancher
    const estrade = (z, u, o, n) => {
      const m = point(z.i + u, z.c * o), h = m.h + (z.c > 0 ? 0 : PI), ax = Math.cos(h), ay = Math.sin(h), bas = m.zr + B.plancher, E = { x: m.x, y: m.y, h, n, z: bas }; let creux = 9;
      for (let a = -1.2; a <= 1.21; a += .4) for (let b = -.35; b <= n * PROF + .1; b += .4) { const x = m.x + ax * a - ay * b, y = m.y + ay * a + ax * b, q = cle(x, y); if (q < 0 || haut[q] || sol[q] > bas + (b > 1 ? .3 : 0) || sol[q] < bas - 3 ) return null; if (!loinDesRoutes[q]) loinDesRoutes[q] = clear(x, y, HW + 1.2) && !occupe(x, y) ? 1 : 2; if (loinDesRoutes[q] > 1) return null; creux = Math.min(creux, sol[q]); }
      E.creux = creux; return E;
    };
    const estrades = [], habitants = S.people.map(q => [q.x, q.y]), pris = new Set(); for (const [x, y] of habitants) for (const a of [-.45, 0, .45]) for (const b of [-.45, 0, .45]) { const q = cle(x + a, y + b); if (q >= 0) pris.add(q); } const occupe = (x, y) => pris.has(cle(x, y));
    for (const z of Z) {
      let reste = Math.round(z.n * dose); if (reste < 1) continue; const dernier = [], marches = z.genre === 'droite' ? (reste < 6 ? 1 : 2) : z.genre === 'virage' && z.l < 12 ? 3 : 4; let prec = 0, avant = null; const mods = [], auSol = reste < 5 || z.genre === 'droite'; // une poignée de gens n'a pas besoin de gradin
      if (!auSol) for (let u = -z.l; u <= z.l; u += .3) {
        const essais = prec ? [prec, prec + .5, prec - .5, prec + 1, prec - 1] : []; for (let o = HW + B.marge; o <= HW + B.marge + B.colle; o += CASE) essais.push(o); let E = null;
        for (let n = marches; n >= (z.genre === 'droite' ? 1 : 2) && !E; n--) for (const o of essais) { if (o < HW + B.marge || o > HW + B.marge + B.colle) continue; if (avant) { const p = point(z.i + u, z.c * o); if (Math.hypot(p.x - avant.x, p.y - avant.y) < LARGE) continue; } E = estrade(z, u, o, n); if (E && vueLibre(z.i + u, o, z.c)) { E.o = o; break; } E = null; }
        if (E) { E.u = u; prec = E.o; avant = E; mods.push(E); u += 1.5; }
      }
      // un gradin tout seul fait perdu dans l'herbe : il en faut au moins deux côte à côte
      for (let i = mods.length - 1; i >= 0; i--) { const E = mods[i], voisin = q => q && Math.hypot(q.x - E.x, q.y - E.y) < LARGE + 1.2; E.seul = !voisin(mods[i - 1]) && !voisin(mods[i + 1]); } for (let i = mods.length - 1; i >= 0; i--) if (mods[i].seul) mods.splice(i, 1);
      if (Decor.souffle()) yield; // les gens montent d'abord au centre, au premier rang et par grappes
      for (const E of mods) for (let a = -1.3; a <= 1.31; a += .4) for (let b = -.1; b <= E.n * PROF + .15; b += .4) { const q = cle(E.x + Math.cos(E.h) * a - Math.sin(E.h) * b, E.y + Math.sin(E.h) * a + Math.cos(E.h) * b); if (q >= 0) haut[q] |= 1; }
      const places = []; mods.sort((a, b) => Math.abs(a.u) - Math.abs(b.u)); if (mods.length * 14 > reste) mods.length = Math.max(Math.min(2, mods.length), Math.ceil(reste * .8 / 14));
      for (const E of mods) { estrades.push(E); for (let t = 0; t < E.n; t++) for (let k = 0; k < 4; k++) places.push([t * .3 + Math.abs(E.u) / z.l * .8 - .5 * Math.sin(E.u * 1.3 + k * .55 + FAM) + r() * .9, E, t, k]); } places.sort((a, b) => a[0] - b[0]);
      for (const [, E, t, k] of places) {
        if (reste <= 0 || poses >= total) break; const a = (k - 1.5) * .565 + (r() - .5) * .14, b = (t + .52) * PROF + (t ? (r() - .5) * .2 : -.06 + r() * .16), x = E.x + Math.cos(E.h) * a - Math.sin(E.h) * b, y = E.y + Math.sin(E.h) * a + Math.cos(E.h) * b; note(x, y);
        personne(z, { x, y, z: E.z + t * MARCHE_H + .03, o: E.o + b, h: E.h - PI / 2 }, t); reste--;
      }
      // là où rien ne tient, on reste debout dans l'herbe, le trottoir ou le talus
      // au ras de la barrière, devant et à côté des gradins : des rangs serrés, plus épais au milieu du groupe
      if (reste > 0) {
        const pas = .66, rangs = Math.max(2, Math.min(5, Math.ceil(reste * pas / z.l))), C = []; for (let k = 0; k < rangs; k++) for (let u = -z.l; u <= z.l; u += pas) C.push([k * .42 + Math.abs(u) / z.l * .9 + r() * .55 - .3 * Math.sin(u * .5 + FAM), u + (r() - .5) * .3]); C.sort((a, b) => a[0] - b[0]);
        for (const [, u] of C) { if (reste <= 0 || poses >= total) break; for (let o = HW + B.marge + r() * .3, t = 0; o < HW + B.marge + B.colle; o += CASE) { const p = libreIci(z.i + u, o, z.c, .25); if (!p) continue; if (voisinage(p.x, p.y, .58)) { t++; continue; } if (p.z < p.zr - .9 || !vueLibre(z.i + u, o, z.c)) break; note(p.x, p.y); ctx.occupy(p.x, p.y, .4); for (const a of [-.25, .25]) for (const b of [-.25, .25]) pris.add(cle(p.x + a, p.y + b)); personne(z, { ...p, o, h: p.h - z.c * PI / 2 }, Math.max(1, t)); reste--; break; } if ((C.length & 15) === 0 && Decor.souffle()) yield; }
      }
      // un photographe accroupi ou debout devant le premier rang, un commissaire à l'entrée du virage
      if (z.genre !== 'droite' || r() < .5) for (const [kind, u] of z.genre === 'virage' || z.genre === 'saut' ? [['photographe', -z.l * .3 + r() * 3], ['commissaire', -z.l - .3], ['photographe', z.l * .55]] : [['photographe', (r() - .5) * z.l]]) {
        for (let o = HW + Math.max(1.5, B.marge - 1.4), ok = 0; o < HW + B.fond && !ok; o += CASE) for (const d of [0, 1.2, -1.2, 2.4]) { const p = libreIci(z.i + u + d, o, z.c, .3); if (!p || voisinage(p.x, p.y, .75) || !vueLibre(z.i + u + d, o, z.c)) continue; note(p.x, p.y); ctx.occupy(p.x, p.y, .5); S.people.push({ x: p.x, y: p.y, z: p.z, h: p.h - z.c * (PI / 2) + z.c * .65, kind, source: 'bord' }); ok = 1; break; }
      }
      if (Decor.souffle()) yield;
    }
    // Un fumigène par grand groupe, tenu au dernier rang
    const FUM = [[1, .25, .12], [.16, .5, 1], [1, .72, .1], [.2, .85, .4], [.85, .25, .85]].map(c => c.map(x => x * x)); let nf = 0; for (const z of Z) if (z.fond && z.genre !== 'droite' && z.l > 12 && nf < 7) { z.fond.torche = FUM[nf++ % 5]; z.fond.tenu = null; z.fond.nom = undefined; z.fond.bras = z.fond.feteBras = 5; }
    if (ctx.TH.night) {
      const bords = S.people.filter(q => q.source === 'bord'), public5 = (x, y) => bords.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 14); // pas de lampions là où il n'y a personne
      const G = []; for (const z of Z) if (z.genre !== 'droite' && z.l > 8 && G.length < 60) for (let u = -z.l + 2.5; u < z.l; u += 5.05) {
        for (let o = HW + B.marge + 1.5; o < HW + B.marge + B.colle + 3; o += CASE) { const s = z.i + u, bon = d => { const p = point(s + d, z.c * o), q = cle(p.x, p.y); return q >= 0 && !(haut[q] & 2) && clear(p.x, p.y, HW + 2) && !voisinage(p.x, p.y, .35) && sol[q] < p.zr + 2.2 && sol[q] > p.zr - 1.8 ? sol[q] : null; }, a = bon(-2.5), b = bon(2.5); if (a === null || b === null || Math.abs(a - b) > .9) continue; const m = point(s, z.c * o); if (!voisinage(m.x, m.y, 1) && !public5(m.x, m.y)) break; G.push({ x: m.x, y: m.y, z: Math.max(a, b), h: m.h }); break; }
      } lampions(ctx, G); if (World.log) console.warn('public : lampions', G.length);
    }
    if (World.log) console.warn('public : lieux', Z.map(z => z.genre[0] + z.i + (z.c > 0 ? 'g' : 'd')).join(' '), 'écart médian', (() => { const L = S.people.filter(q => q.source === 'bord').map(q => q.ecart || 0).sort((a, b) => a - b); return [.1, .5, .9].map(k => (L[Math.floor(L.length * k)] || 0).toFixed(1)).join('/'); })(), 'gradins', estrades.map(e => (e.o - HW).toFixed(1)).join(' '));
    gradinsMobiles(ctx, B, estrades, r); if (World.log) console.warn('public au bord :', poses, 'personnes,', Z.length, 'lieux,', estrades.length, 'gradins mobiles,', 'relevé', t2 - t1 | 0, 'ms, placement', performance.now() - t2 | 0, 'ms');
  }
  /* ---------- Lumières et fumées du public ---------- */
  /* Flashs d'appareils photo et téléphones allumés : un seul nuage de points. k = (phase, sorte) ; sorte 0 : flash (plus fréquent quand une voiture passe
     ou quand ça s'enflamme), 1 : téléphone allumé la nuit, 2 : torche d'un fumigène. */
  const hauteurVue = { value: 360 }; let matEclats = null, matFumee = null;
  function eclats(ctx, P) {
    const L = [], { r } = ctx, nuitIci = ctx.TH.night, blanc = [1, .97, .9], tel = [.72, .86, 1];
    for (const q of P) {
      if (q.jambes === MARCHE || q.porte) continue; const c = Math.cos(q.h || 0), s = Math.sin(q.h || 0), y = (q.z || 0) + (q.jambes === ASSIS ? .72 : 1.52) * q.taille, met = (a, h, col, k) => L.push([q.x + c * a, y + h, -(q.y + s * a), ...col, r() * 9, k]);
      if (q.torche) met(.12, .62 * q.taille, q.torche, 2); else if (q.kind === 'photographe') met(.3, 0, blanc, 0); else if (nuitIci && r() < (q.source === 'bord' ? .3 : .16)) met(.3, .12 + r() * .4, r() < .25 ? [1, .82, .6] : tel, 1); else if (r() < (q.jambes === ASSIS ? .2 : .14)) met(.25, .02, blanc, 0);
    }
    if (!L.length || !nuitIci && ctx.level() < 1) return null; for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    const g = new THREE.BufferGeometry(), A = (n, a, b) => g.setAttribute(n, new THREE.Float32BufferAttribute(L.flatMap(q => q.slice(a, b)), b - a)); A('position', 0, 3); A('teinte', 3, 6); A('k', 6, 8);
    matEclats = matEclats || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: temps, uAuto: autos, uEv: evenements, uNuit: nuit, uH: hauteurVue }, vertexShader: `attribute vec3 teinte; attribute vec2 k; uniform float uT, uNuit, uH; uniform vec4 uAuto[${N_AUTOS}], uEv[${N_EV}]; varying vec3 vC;
      void main() {
        vec3 p = position; float e = 1., t = .16;
        if (k.y < .5) { float n = uT * 8. + k.x * 31., c = floor(n), h = fract(sin(c * 12.9898 + k.x * 78.233) * 43758.5453), v = 0.; for (int i = 0; i < ${N_AUTOS}; i++) v = max(v, uAuto[i].w * smoothstep(75., 15., distance(uAuto[i].xy, p.xz))); for (int i = 0; i < ${N_EV}; i++) v = max(v, uEv[i].w * smoothstep(90., 30., distance(uEv[i].xy, p.xz)) * exp(-max(0., uT - uEv[i].z) * .5) * 1.6); e = step(h, .004 + .017 * v) * exp(-fract(n) * 3.) * mix(2.6, 3.4, uNuit); t = .52; }
        else if (k.y < 1.5) { p.x += .09 * sin(uT * 1.3 + k.x * 5.); p.y += .07 * sin(uT * 1.7 + k.x * 3.); e = (.75 + .25 * sin(uT * .6 + k.x * 7.)) * 1.5; t = .13; }
        else { e = 2.1 + .7 * sin(uT * 23. + k.x) * sin(uT * 37.); t = .75; }
        vec4 m = viewMatrix * vec4(p, 1.); vC = teinte * e; gl_Position = e < .02 ? vec4(2., 2., 2., 1.) : projectionMatrix * m; gl_PointSize = clamp(t * projectionMatrix[1][1] * uH / max(.5, -m.z), 1.6, uH * .09);
      }`, fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2., a = max(0., 1. - d); gl_FragColor = vec4(vC * (a * a * .55 + smoothstep(.34, .1, d) * 1.6), 1.);\n#include <sortie_saine>\n}' });
    const q = new THREE.Points(g, matEclats); q.frustumCulled = false; q.renderOrder = 4; q.userData.mobile = true; ctx.grp.add(q); ctx.tick(() => { hauteurVue.value = innerHeight * .5 * Math.min(devicePixelRatio || 1, 1.5); }); return q;
  }
  // Fumigènes tenus à bout de bras au dernier rang : peu de bouffées, transparentes, poussées vers l'extérieur de la piste et effacées de tout près
  function fumigenes(ctx, P) {
    const L = P.filter(q => q.torche); if (!L.length || ctx.level() < 2) return; const nb = 9, g = new THREE.InstancedBufferGeometry(), pos = [], col = [], k = []; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const q of L) for (let i = 0; i < nb; i++) { const c = Math.cos(q.h), s = Math.sin(q.h); pos.push(q.x + c * .1, (q.z || 0) + 2.15 * q.taille, -(q.y + s * .1)); col.push(...q.torche); k.push(i / nb + q.phase, ctx.r() * 6.28, -c, s); }
    const A = (n, a, t) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a), t)); A('iP', pos, 3); A('iC', col, 3); A('iK', k, 4); g.instanceCount = k.length / 4;
    matFumee = matFumee || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: temps, uNuit: nuit }, vertexShader: `attribute vec3 iP, iC; attribute vec4 iK; uniform float uT, uNuit; varying vec2 vQ; varying vec4 vC;
      void main() { float a = fract(uT * .17 + iK.x); vec3 p = iP + vec3(iK.z, 0., iK.w) * (.2 + 3.4 * a * a) + vec3(sin(iK.y + a * 4.), 0., cos(iK.y + a * 3.)) * .45 * a; p.y += 3.1 * a - .9 * a * a; vec4 m = viewMatrix * vec4(p, 1.); float t = .22 + 1.35 * a, c = cos(iK.y + a), s = sin(iK.y + a), d = -m.z; m.xy += position.xy * t; vQ = mat2(c, s, -s, c) * position.xy;
        vC = vec4(mix(iC, vec3(dot(iC, vec3(.33))), .25 + .3 * a) * mix(.95, .42, uNuit), .34 * smoothstep(0., .08, a) * (1. - a) * (1. - .55 * a) * smoothstep(4., 15., d) * smoothstep(260., 120., d)); gl_Position = projectionMatrix * m; }`,
      fragmentShader: 'varying vec2 vQ; varying vec4 vC; void main() { float r = length(vQ), n = .75 + .25 * sin(vQ.x * 5. + sin(vQ.y * 4.)) * sin(vQ.y * 6. + 1.); gl_FragColor = vec4(vC.rgb * (.85 + .2 * vQ.y), vC.a * smoothstep(1., .15, r) * n);\n#include <sortie_saine>\n}' });
    const m = new THREE.Mesh(g, matFumee); m.frustumCulled = false; m.renderOrder = 5; m.userData.mobile = true; m.userData.reflet = false; ctx.grp.add(m);
  }
  // Lampions de papier tendus entre des piquets, derrière les groupes : la nuit, ce sont eux qui éclairent les visages
  function lampions(ctx, L) {
    if (!L.length) return; const cyl = (a, b, h, x, y, z, n = 5) => new THREE.CylinderGeometry(a, b, h, n, 1, true).translate(x, y, z), boule = (x, y) => new THREE.SphereGeometry(.15, 7, 5).scale(1, 1.12, 1).translate(x, y, 0), fil = [], rouge = [], creme = [], H = 4.2;
    const y = x => H - .42 * (1 - (x / 2.5) ** 2); for (let i = 0; i < 6; i++) { const a = -2.5 + i * 5 / 6, b = a + 5 / 6, g = new THREE.BoxGeometry(Math.hypot(b - a, y(b) - y(a)), .014, .014); g.rotateZ(Math.atan2(y(b) - y(a), b - a)).translate((a + b) / 2, (y(a) + y(b)) / 2, 0); fil.push(g); const x = (a + b) / 2; (i % 2 ? rouge : creme).push(boule(x, y(x) - .2)); }
    const mats = [-2.5, 2.5].map(x => cyl(.03, .04, H + 1, x, (H - 1) / 2, 0));
    ctx.many(Decor.tint([[fil, '#15161a', { rough: .8 }], [mats, '#4a3a2a', { rough: .8 }], [rouge, '#ff5a2a', { em: 2.1 }], [creme, '#ffc070', { em: 2.3 }]]), Decor.matter(), L, {});
  }
  function* foule(ctx) {
    const { T, HW, S, r, grp, clear, libre, level, cameras, tick, th } = ctx, choix = L => L[Math.floor(r() * L.length)];
    if (World.log && window.gensBanc) S.people = window.gensBanc(ctx); // banc d'essai (banc-gens.js)
    else yield* bordures(ctx);
    if (!S.people.length) return; nuit.value = ctx.TH.night ? 1 : 0;
    const code = hex => typeof hex === 'number' ? hex : new THREE.Color(hex).getHex(), teinte = (hex, d = .07) => { const c = new THREE.Color(hex); c.offsetHSL((r() - .5) * .03, (r() - .5) * .1, (r() - .5) * d); return c.getHex(); };
    const tourne = {}, froid = ctx.saison === 'hiver', pluie = th === 'tokyo' && !froid; // chaque modèle passe à son tour pour éviter les jumeaux voisins
    // Autour de la ligne d'arrivée, les gens debout sont plus vifs (ou partout où le décor demande fete: 1)
    const arr = T.open ? T.fin : 0, ax = T.X[arr], ay = T.Y[arr];
    for (const q of S.people) if (q.kind === 'debout' && q.fete === undefined && (q.x - ax) ** 2 + (q.y - ay) ** 2 < 55 * 55) q.fete = 1;
    // le bord de la route passe en premier : c'est lui qu'on garde quand la qualité baisse
    const ordre = [...S.people.filter(q => q.source === 'bord'), ...S.people.filter(q => q.source !== 'bord')], P = []; for (const q of ordre) { const p = habille({ ...q, kind: REPOS[q.kind] ? q.kind : 'passant' }); p.cle = P.length; P.push(p); if (q.enfantPorte) { const e = q.enfantPorte; P.push(habille({ ...e, source: q.source, cle: p.cle, z: p.z + 1.41 * p.taille, x: p.x - .05 * Math.cos(p.h), y: p.y - .05 * Math.sin(p.h), phase: p.phase })); } }

    function habille(q) {
      const k = q.kind, roles = SEULS[k] && !(ROLES[th][k]) ? SEULS[k] : k === 'serveur' ? ROLES[th].serveur || SEULS.serveur : froid ? HIVER[th] : ROLES[th][k]; let i = tourne[k] = (tourne[k] ?? -1) + 1 + (r() < .4 ? 1 : 0); if (r() < .15) i = Math.floor(r() * roles.length);
      q.nom = q.nom || roles[i % roles.length]; const t = MODELES[q.nom], acc = t.acc || [], assis = k === 'assis', debout = k === 'debout', enfant = q.enfant || !t.barbe && !t.vieux && (assis || debout) && !q.porteur && r() < (th === 'stade' ? .12 : th === 'tokyo' || th === 'touge' ? .03 : .08);
      // ce qu'on tient, puis comment on se tient
      let tenu = null; for (const o of t.tient || []) if (!tenu && !(o === 'parapluie' && !pluie && th !== 'boue') && !(assis && /drapeau|parapluie|mousse/.test(o)) && !(enfant && /corne|gobelet|jumelles/.test(o)) && r() < TENU[o][2] * (o === 'telephone' && (th === 'touge' || th === 'tokyo') ? 1.3 : o === 'parapluie' && th === 'boue' ? .45 : assis ? .6 : 1)) tenu = o;
      if (q.tenu !== undefined) tenu = q.tenu; if (acc.includes('cabas') && tenu !== 'parapluie') tenu = null;
      let bras = choix(REPOS[k]), fete = choix(FETE[k]); if (q.appui && !tenu && r() < .6) bras = 21; if (q.fete && debout && r() < .35) bras = choix([2, 14, 3, 13]); if (tenu) { bras = choix(TENU[tenu][0]); fete = TENU[tenu][1]; }
      if (q.nom === 'cuisine') { bras = fete = 8; } if ((acc.includes('mallette') || acc.includes('cabas')) && !tenu) { bras = 0; fete = 4; } if (q.porteur) { bras = fete = 25; tenu = null; } if (q.porte) { bras = 26; fete = choix([3, 27, 4]); tenu = null; }
      q.jambes = assis || q.porte ? ASSIS : k === 'mecano' && bras === 12 && r() < .5 || k === 'photographe' && r() < .45 ? ACCROUPI : AU_REPOS; q.bras = q.bras ?? bras; q.feteBras = q.feteBras ?? fete; q.objet = tenu ? OBJET[tenu] : 0;
      let pieces = 0; for (const [p, bit] of [[t.pTete, 1], [t.pEch, 2], [t.pLun, 3], [t.pSac, 4]]) if (r() < (p ?? 1) * (bit === 3 && t.lunettes === 'soleil' && ctx.TH.night ? 0 : bit === 1 && pluie && t.tete === 'capuche' ? 1.4 : 1)) pieces |= 1 << bit; if (enfant) pieces &= ~8; if (t.tete && (t.pTete === undefined || t.pTete >= 1 || pieces & 2)) pieces |= 32;
      const V = froid ? FROID : VETEMENTS[th], asie = th === 'tokyo' || th === 'touge', peau = PEAUX[Math.floor(Math.pow(r(), asie ? 2.6 : 1.35) * PEAUX.length)], sombre = PEAUX.indexOf(peau) > 3; let hautC = q.c ? q.c.clone().convertLinearToSRGB().getHex() : teinte(choix(V.haut)), bas = teinte(choix(V.bas)), ac = teinte(choix(V.acc), .04), motif = 0;
      if (/tshirt|polo|sweat|debardeur/.test(t.haut) && r() < .36) motif = 1 + Math.floor(r() * 4); if (t.f && motif === 4) motif = 1;
      if (q.nom === 'bureau') { hautC = teinte(choix(['#1d222c', '#2a2f3a', '#33353b', '#27303f'])); bas = hautC; } if (q.nom === 'trench') hautC = teinte(choix(['#b79a6e', '#8d7a63', '#7d2f35', '#c9c0b2', '#2f3b46'])); if (q.nom === 'cire') hautC = teinte(choix(['#e0b21e', '#d06a24', '#2c6b8a', '#4d7a4a', '#c9d2d8'])); if (q.nom === 'pardessus') hautC = teinte(choix(['#2a2c31', '#4a3f36', '#3a4350'])); if (q.nom === 'cuir') hautC = teinte(choix(['#17171a', '#3a1c18', '#5a2a22'])); if (q.nom === 'cowgirl') hautC = teinte(choix(['#8a5a34', '#5a3420', '#b98a5c'])); if (q.nom === 'cowboy') hautC = teinte(choix(['#4a2f1e', '#6b4a2e', '#2a2320', '#7a3a26'])); if (th === 'canyon' && t.tete === 'stetson') ac = teinte(choix(['#8a6238', '#d9c39a', '#3a2a1e', '#e8dcc2', '#b98b52']));
      if (tenu && /drapeau|fanion|tendue|mousse/.test(tenu)) ac = teinte(choix(['#d8321f', '#1c62b5', '#f1c21b', '#1f8a4c', '#e8792b', '#7a3fc0', '#e23a78']), .04);
      if (q.nom === 'ancien') hautC = teinte(choix(['#6b5a48', '#4a5a4a', '#5a4450', '#3f4a5c'])); if (k === 'photographe') { hautC = choix(['#3a4a5c', '#8a7a52', '#4a4f55'].map(code)); ac = code('#23272e'); }
      if (k === 'commissaire') { hautC = code('#f0641a'); ac = choix([code('#f4c81a'), code('#f0641a'), code('#2f9a4a')]); } if (k === 'mecano') { if (!q.c) hautC = choix(['#c8321f', '#1f5fae', '#e8e8e4', '#23272e', '#e0a81c'].map(code)); ac = choix(['#f2f2ee', '#d8321f', '#20242b', '#f0c21c'].map(code)); if (ac === hautC) ac = code('#8d949c'); } if (q.nom === 'serveur') { hautC = code('#1b1d23'); bas = code('#17181c'); } if (q.nom === 'cuisine') { hautC = choix(['#24467e', '#a32a24', '#2a2c34'].map(code)); ac = code('#ece8df'); bas = code('#1c1d22'); }
      const cheveux = !enfant && r() < (t.vieux || 0) ? choix(['#b9b6b0', '#8f8c88', '#dcd8d0']) : choix(sombre ? CHEVEUX.slice(0, 2) : asie ? r() < .8 ? CHEVEUX.slice(0, 3) : CHEVEUX : CHEVEUX), age = enfant ? r() : 0; if (q.source === 'bord' || q.eclaire) pieces |= 64; // lumière d'appoint
      q.taille = (enfant ? q.porte ? .56 : .6 + age * .22 : t.f ? .92 + r() * .08 : .97 + r() * .1) * (q.s || 1); q.ext = [ac, motif + 8 * q.objet + 256 * pieces, enfant ? 1.36 - age * .16 : 1.03 + r() * .06, enfant ? -.02 : Math.pow(r(), 2.2) * .26 - .03];
      q.col = [teinte(peau, .03), hautC, bas, teinte(cheveux, .03)]; q.phase = q.phase ?? r() * 90; q.vif = q.fete ? .55 + r() * .45 : r(); q.ola = -(q.x * Math.sin(q.h || 0) - q.y * Math.cos(q.h || 0)); return q;
    }

    // Promeneurs : chacun va et vient sur un tronçon de trottoir libre, à distance constante de l'axe
    if (Decor.souffle()) yield; const promeneurs = [], plan = th === 'tokyo' ? Tokyo.plan(ctx) : null;
    const place = (q, s) => { const N = T.N, f = ((s % N) + N) % N, i = Math.floor(f), j = (i + 1) % N, k = f - i, m = (a, b) => a + (b - a) * k, tx = m(T.TX[i], T.TX[j]), ty = m(T.TY[i], T.TY[j]), l = 1 / Math.hypot(tx, ty); q.x = m(T.X[i], T.X[j]) - ty * l * q.off; q.y = m(T.Y[i], T.Y[j]) + tx * l * q.off; q.cap = Math.atan2(ty, tx); q.serre = Math.max(.3, 1 - m(T.K[i], T.K[j]) * q.off); };
    function promene(q) {
      let s0 = 0, best = 1e9; for (let i = 0; i < T.N; i++) { const d = (T.X[i] - q.x) ** 2 + (T.Y[i] - q.y) ** 2; if (d < best) { best = d; s0 = i; } }
      const cote = (q.x - T.X[s0]) * -T.TY[s0] + (q.y - T.Y[s0]) * T.TX[s0] > 0 ? 1 : -1, sens = r() < .5 ? 1 : -1, essai = {};
      const permis = s => { place(essai, s); return plan.trottoir(essai) && plan.ville(Math.round(s)) && clear(essai.x, essai.y, HW + 4.6) && (libre(essai.x, essai.y, .28) || partants.some(p => (p[0] - essai.x) ** 2 + (p[1] - essai.y) ** 2 < .53)); };
      // chaque sens préfère un bord du trottoir ; les autres couloirs sont essayés si la voie est occupée
      const couloirs = [5.3, 5.55, 5.8, 6.05, 6.3, 6.55]; if (sens < 0) couloirs.reverse(); for (const c of couloirs) {
        essai.off = cote * (HW + c + (r() - .5) * .06); if (!permis(s0)) continue; let a = s0, b = s0; while (a > s0 - 45 && permis(a - .7)) a -= .7; while (b < s0 + 45 && permis(b + .7)) b += .7; if (b - a < 6) continue;
        Object.assign(q, { off: essai.off, s: s0, a, b, sens, tour: sens > 0 ? 0 : PI, v: (1.02 + r() * .45) * q.taille, pas: r() * TAU, allure: 1, jambes: MARCHE, couloir: cote * c }); if (![0, 6, 7].includes(q.bras)) { q.bras = 0; if (q.objet !== 6) { q.ext[1] -= 8 * q.objet; q.objet = 0; } } if (q.bras === 7 && r() < .6) { q.bras = 0; q.ext[1] -= 8 * q.objet; q.objet = 0; } q.feteBras = q.bras; place(q, q.s); q.h = q.cap + q.tour; promeneurs.push(q); return;
      }
    }
    // la place réservée par quelqu'un qui part se promener redevient libre
    const partent = th === 'tokyo' ? P.filter(q => q.kind === 'passant' && !(q.z > .5) && r() < .85) : [], partants = partent.map(q => [q.x, q.y]); partent.forEach(promene);
    // d'autres promeneurs, répartis tout le long de la rue
    if (Decor.souffle()) yield; if (th === 'tokyo') for (let k = 0, n = 0; k < 400 && promeneurs.length < 90; k++) {
      const s = (k * 61.8) % (T.open ? plan.fin : T.N), i = Math.floor(s), c = r() < .5 ? 1 : -1, o = c * (HW + 5.9), x = T.X[i] - T.TY[i] * o, y = T.Y[i] + T.TX[i] * o; if (promeneurs.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 5)) continue;
      n = promeneurs.length; const q = habille({ x, y, z: 0, h: 0, kind: 'passant' }); promene(q); if (promeneurs.length > n) P.push(q);
    }

    // Là où des routes se croisent, personne ne reste sur la chaussée d'un autre passage
    if (T.dessus) for (let k = P.length; k--;) { const q = P[k]; let m = 1e9, j = 0; for (let i = 0; i < T.N; i++) { const d = (T.X[i] - q.x) ** 2 + (T.Y[i] - q.y) ** 2; if (d < m && Math.abs((q.z || 0) - T.dessus[i]) < 2.6) { m = d; j = i; } } if (m < (HW + .45) ** 2) P.splice(k, 1); }

    /* Dessin : trois finesses par modèle (de près, à quelques mètres, de loin), plus une silhouette d'ombre commune */
    if (Decor.souffle()) yield; const MAX_PRES = th === 'tokyo' ? 14 : 20, MAX_MOYEN = th === 'tokyo' ? 40 : 72, noms = [...new Set(P.map(q => q.nom))], nombre = {}; for (const q of P) nombre[q.nom] = (nombre[q.nom] || 0) + 1;
    // Les silhouettes lointaines se partagent quelques modèles, les plus portés : autant d'appels de dessin en moins
    const types = noms.slice().sort((a, b) => nombre[b] - nombre[a]).slice(0, level() ? 3 : 1), deLoin = {}, nLoin = {}; noms.forEach((n, i) => { const f = !!MODELES[n].f, p = types.filter(x => !!MODELES[x].f === f && !!MODELES[x].combi === !!MODELES[n].combi); deLoin[n] = types.includes(n) ? n : (p.length ? p : types)[i % (p.length || types.length)]; }); for (const n of noms) nLoin[deLoin[n]] = (nLoin[deLoin[n]] || 0) + nombre[n];
    const maillage = (g, m, n) => {
      const G = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'os', 'aux']) G.setAttribute(k, g[k]); G.setIndex(g.index); const a = {}; for (const k of ['iCol', 'iAct', 'iExt']) { a[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); G.setAttribute(k, a[k]); }
      const q = new THREE.InstancedMesh(G, m, n); q.count = 0; q.visible = false; q.frustumCulled = false; q.receiveShadow = true; a.iAct.setUsage(THREE.DynamicDrawUsage); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(q); return { q, ...a, ids: [], sale: false };
    };
    const pres = {}, moyen = {}, loin = {}, fin3 = level() > 1; // qualités 0 et 1 : jamais le modèle complet
    for (const n of noms) { if (Decor.souffle()) yield; if (fin3) pres[n] = maillage(modele(n, 1), matiere(1), Math.min(MAX_PRES, nombre[n])); if (Decor.souffle()) yield; if (level() > 0) { moyen[n] = maillage(modele(n, .5), matiere(fin3 ? 1 : 0), Math.min(MAX_MOYEN, nombre[n])); moyen[n].q.userData.loin = 3; } }
    if (Decor.souffle()) yield; for (const n of types) { loin[n] = maillage(modele(n, 0), matiere(0), nLoin[n]); loin[n].q.userData.loin = [6, 9.5, 20, 20][level()]; }
    const longues = froid || th === 'tokyo' || th === 'touge' || th === 'boue' ? 1 : 0, tous = maillage(masse(longues), matiere(0), P.length); tous.q.userData.loin = [6, 9.5, 20, 20][level()]; const fond = maillage(silhouette(longues), matiere(0), P.length); fond.q.userData.loin = 40; const om = matiereOmbre(), MAX_OMBRE = 34, ombre = maillage(modele('gradin1', 0), om.vu, Math.min(MAX_OMBRE, P.length)); ombre.q.customDepthMaterial = om.prof; ombre.q.castShadow = true; ombre.q.receiveShadow = false;

    const matrice = (B, i, q) => { const c = Math.cos(q.h || 0) * q.taille, s = Math.sin(q.h || 0) * q.taille; B.q.instanceMatrix.array.set([c, 0, -s, 0, 0, q.taille, 0, 0, s, 0, c, 0, q.x, q.z || 0, -q.y, 1], i * 16); B.iAct.array.set([geste(q.jambes, q.bras, q.feteBras), q.phase, q.jambes === MARCHE ? q.allure : q.vif, q.jambes === MARCHE ? q.pas : q.ola], i * 4); };
    // Presque tout le monde reste à sa place : place, geste et couleurs sont calculés une fois, puis recopiés (28 nombres par personne)
    const fixes = new Float32Array(P.length * 28); { const un = { q: { instanceMatrix: { array: new Float32Array(16) } }, iAct: { array: new Float32Array(4) } }; P.forEach((q, i) => { matrice(un, 0, q); fixes.set(un.q.instanceMatrix.array, i * 28); fixes.set(un.iAct.array, i * 28 + 16); fixes.set(q.col, i * 28 + 20); fixes.set(q.ext, i * 28 + 24); }); }
    const remplit = (B, ids) => {
      if (!B || !ids.length && !B.q.count) return; B.ids = ids; const M = B.q.instanceMatrix.array, a = B.iAct.array, c = B.iCol.array, e = B.iExt.array;
      for (let i = 0; i < ids.length; i++) { const id = ids[i], o = id * 28; for (let k = 0, m = i * 16; k < 16; k++) M[m + k] = fixes[o + k]; for (let k = 0, m = i * 4; k < 4; k++) { a[m + k] = fixes[o + 16 + k]; c[m + k] = fixes[o + 20 + k]; e[m + k] = fixes[o + 24 + k]; } if (P[id].jambes === MARCHE) matrice(B, i, P[id]); } B.q.count = ids.length; B.q.visible = ids.length > 0; for (const a of [B.q.instanceMatrix, B.iAct, B.iCol, B.iExt]) a.needsUpdate = true; };
    const etincelles = eclats(ctx, P); fumigenes(ctx, P);
    let prochain = 0, auBord = 0; while (auBord < P.length && P[auBord].source === 'bord') auBord++; // le bord de la route est en tête de liste : il s'éclaircit à part, pour ne pas vider les tribunes
    // Listes gardées d'un tri à l'autre : rien n'est alloué, le ramasse-miettes n'a pas à passer en pleine course
    const ecart = new Float32Array(P.length), rang = new Uint8Array(P.length), rangAvant = new Uint8Array(P.length), candidats = [], ombres = [], enMasse = [], enFond = [], parPres = {}, parMoyen = {}, parLoin = {}, repere = []; for (const n of noms) { parPres[n] = []; parMoyen[n] = []; parLoin[n] = []; }
    const plusPres = (a, b) => ecart[a] - ecart[b], noter = (k, v) => { if (repere[k] === v) return false; repere[k] = v; return true; };
    function trie() {
      const lv = level(), cap = pres[noms[0]] ? Math.floor(MAX_PRES * [0, 0, .65, 1][lv]) : 0, capM = moyen[noms[0]] ? Math.floor(MAX_MOYEN * [0, .11, .55, 1][lv]) : 0, D = [0, 16, 42, 55][lv], fin = [62, 84, 1e9, 1e9][lv], taux = [.62, .8, 1, 1][lv], passage = [9, 0, 24, 32][lv], net = [9, 22, 44, 60][lv], cams = cameras(), seuil = lv > 1 ? 1e9 : 0, dansTribunes = (P.length - auBord) * taux;
      const garde = k => { const i = P[k].cle ?? k; return i < auBord ? i * .618034 % 1 < taux + .2 : i - auBord < dansTribunes; }, L = candidats; L.length = 0;
      if (capM) for (let i = 0; i < P.length; i++) { if (!garde(i)) continue; const q = P[i]; let d = 1e9; for (let v = 0; v < cams.length; v++) { const c = cams[v], x = c.x - q.x, y = -c.z - q.y, z = (c.y - (q.z || 0)) * .5; d = Math.min(d, x * x + y * y + z * z); } if (d < D * D && ctx.vu(q.x, q.y, 2)) { ecart[i] = Math.sqrt(d) - (q.rangLod ? 1.2 : 0); L.push(i); } }
      L.sort(plusPres); L.length = Math.min(L.length, cap + capM); rang.fill(0); for (let k = 0; k < L.length; k++) rang[L[k]] = ecart[L[k]] < 17 && k < cap ? 2 : 1;
      let change = noter(0, lv); change = noter(1, ctx.cap()) || change; change = noter(2, cams.length) || change; for (let v = 0; v < cams.length; v++) { change = noter(3 + v * 2, cams[v].x / 5 | 0) || change; change = noter(4 + v * 2, cams[v].z / 5 | 0) || change; }
      for (let i = 0; i < rang.length && !change; i++) if (rang[i] !== rangAvant[i]) change = true; if (!change) return; rangAvant.set(rang);
      const A = parPres, B = parMoyen, C = parLoin, E = enMasse, G = enFond, finesse = Math.max(.6, ctx.finesse()); E.length = G.length = 0; for (const n of noms) A[n].length = B[n].length = C[n].length = 0;
      for (let i = 0; i < P.length; i++) { if (!garde(i)) continue; const q = P[i], k = rang[i]; q.rangLod = k; if (k) { (k === 2 ? A : B)[q.nom].push(i); continue; } if (!ctx.vu(q.x, q.y, 4)) continue; let d = 1e9; for (let v = 0; v < cams.length; v++) { const x = cams[v].x - q.x, y = -cams[v].z - q.y; d = Math.min(d, x * x + y * y); } d = Math.sqrt(d);
        if (seuil || d < fin * finesse / (.25 + .75 * ((q.cle ?? i) * .618034 % 1))) d > net ? G.push(i) : d > passage ? E.push(i) : C[deLoin[q.nom]].push(i); }
      ombres.length = 0; if (lv > 1) for (let k = 0; k < L.length && k < MAX_OMBRE; k++) ombres.push(L[k]);
      for (const n of noms) { remplit(pres[n], A[n]); remplit(moyen[n], B[n]); } for (const n of types) remplit(loin[n], C[n]); remplit(tous, E); remplit(fond, G); if (etincelles) etincelles.geometry.setDrawRange(0, Math.ceil(etincelles.geometry.attributes.position.count * [.3, .6, 1, 1][lv])); remplit(ombre, ombres);
    }
    const mobiles = [...Object.values(pres), ...Object.values(moyen), ...Object.values(loin), tous, fond, ombre];
    // Personne ne rattrape celui qui marche devant lui dans le même couloir
    function espace() { const G = {}; for (const q of promeneurs) (G[q.couloir + ':' + q.sens] = G[q.couloir + ':' + q.sens] || []).push(q); for (const k in G) { const L = G[k].sort((a, b) => (a.s - b.s) * a.sens); L.forEach((q, i) => { const d = L[i + 1]; q.frein = d ? borne((Math.abs(d.s - q.s) - 1.0) / .6) : 1; }); } }
    function avance(dt) {
      for (const q of promeneurs) {
        const but = q.sens > 0 ? 0 : PI, reste = but - q.tour; let v = q.v * (q.frein ?? 1);
        if (Math.abs(reste) > .02) { q.tour += Math.sign(reste) * Math.min(Math.abs(reste), dt * 2.6); v *= .12; } // demi-tour sur place
        q.allure += (borne(Math.max(v / q.v, Math.abs(reste) > .02 ? .35 : 0)) - q.allure) * Math.min(1, dt * 6); q.s += q.sens * v * dt / q.serre; q.pas = (q.pas + (v + (Math.abs(reste) > .02 ? .5 : 0)) * dt * TAU / (1.4 * q.taille)) % (TAU * 50);
        if (q.sens > 0 && q.s > q.b || q.sens < 0 && q.s < q.a) q.sens *= -1; place(q, q.s); q.h = q.cap + q.tour;
      }
      for (const B of mobiles) { let bouge = false; for (let i = 0; i < B.ids.length; i++) { const q = P[B.ids[i]]; if (q.jambes === MARCHE) { matrice(B, i, q); bouge = true; } } if (bouge) B.q.instanceMatrix.needsUpdate = B.iAct.needsUpdate = true; }
    }
    tick((t, dt) => { suivre(ctx, dt); if (promeneurs.length) avance(Math.min(dt, .1)); if (t > prochain || t < prochain - 1) { prochain = t + .15; if (promeneurs.length) espace(); trie(); let n = 0; const c = cameras()[0]; if (c) for (let i = 0; i < P.length; i++) { const d = (P[i].x - c.x) ** 2 + (P[i].y + c.z) ** 2; if (d < 3600) n += 1 - d / 3600; } Decor.public.proche += (Math.min(1, n / 34) - Decor.public.proche) * .25; } });
    trie(); if (Decor.souffle()) yield; if (World.log) window.gensEssai = P; if (World.log) console.warn('gens :', P.length, 'personnes, masse', masse(longues).triangles, ',', promeneurs.length, 'promeneurs sur', partent.length, promeneurs.length ? 'tronçon moyen ' + (promeneurs.reduce((s, q) => s + q.b - q.a, 0) / promeneurs.length | 0) + ' m,' : '', noms.map(n => n + ' ' + (pres[n] ? modele(n, 1).triangles : '-') + '/' + (moyen[n] ? modele(n, .5).triangles : '-') + '/' + modele(n, 0).triangles).join(', '));
  }

  /* ---------- 5. Réactions ----------
     Decor.foule(nom, { x, y, force }) : la foule s'enflamme autour de (x, y), de proche en proche. noms : 'depart', 'drift', 'saut', 'arrivee', 'choc'...
     Les dérapages et les sauts sont repérés ici même, pour toutes les voitures. Decor.public.proche : 0..1, foule autour de la caméra (sons). */
  let tour = 0; const memoire = new WeakMap(); Decor.public = { proche: 0, reaction: null };
  Decor.foule = (nom, { x, y, force = 1 } = {}) => { const e = evenements.value[tour++ % N_EV]; e.set(x, -y, temps.value, borne(force, 0, 1.4)); if (Decor.public.reaction) Decor.public.reaction(nom, borne(force) * Decor.public.proche); };
  function suivre(ctx, dt) {
    const V = ctx.voitures().filter(v => !v.garee && v.d < 160).sort((a, b) => a.d - b.d); for (const e of evenements.value) if (e.z > temps.value + 1) e.w = 0; // l'horloge est repartie
    const libres = new Set(V.slice(0, N_AUTOS)); for (const u of autos.value) { let v = null; for (const q of libres) if (q.ref ? q.ref === u.ref : (q.x - u.x) ** 2 + (q.y + u.y) ** 2 < 36) { v = q; break; } if (v) { libres.delete(v); u.suit = v; } else u.suit = null; }
    for (const u of autos.value) {
      if (!u.suit && u.w < .05) for (const q of libres) { u.suit = q; u.ref = q.ref; libres.delete(q); u.z = 0; break; }
      const v = u.suit; if (!v) { u.w = Math.max(0, u.w - dt * 2.5); continue; }
      const vite = Math.abs(v.vf ?? v.v ?? 0), derive = borne((Math.abs(v.vl || 0) - 1.5) / 6), agit = Math.max(.26 * Math.min(1, vite / 28), derive * Math.min(1, vite / 12), v.air ? .9 : 0); u.x = v.x; u.y = -v.y; u.z += (agit - u.z) * Math.min(1, dt * 5); u.w = Math.min(1, u.w + dt * 2.5);
      const c = v.ref || u; let m = memoire.get(c); if (!m) memoire.set(c, m = { glisse: 0, vol: 0, repos: 0 }); m.repos -= dt;
      m.glisse = derive > .35 && vite > 8 ? m.glisse + dt : 0; if (m.glisse > .7 && m.repos < 0) { m.repos = 2.6; Decor.foule('drift', { x: v.x, y: v.y, force: .5 + .5 * derive }); }
      if (v.air) m.vol += dt; else { if (m.vol > .35) Decor.foule('saut', { x: v.x, y: v.y, force: borne(.45 + m.vol * .5) }); m.vol = 0; }
    }
  }
  for (const th of ['stade', 'tokyo', 'touge', 'canyon', 'boue']) Decor.part(th, 'gens', 90, foule);
})();
