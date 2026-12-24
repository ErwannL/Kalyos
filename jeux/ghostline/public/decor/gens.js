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
  const FIXE = 0, PEAU = 1, HAUT = 2, BAS = 3, CHEV = 4, ACC = 5;
  // Membres du squelette
  const TORSE = 0, TETE = 1, BRAS = 2, JAMBE = 3, JUPE = 4, MAIN_D = 5, MAIN_G = 6;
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
    constructor(q) { this.q = q; this.P = []; this.N = []; this.C = []; this.O = []; this.A = []; this.I = []; }
    n(pres, loin) { return this.q ? pres : loin; }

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
        this.O.push(...o.os(p, u, v)); this.A.push(o.m.teinte, o.m.r, o.m.l || -o.m.k, o.m.t);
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
    const peau = mat(PEAU, { r: .55 }), nu = F.n(30, 7), nv = F.n(24, 5);
    // la grille est resserrée autour du visage
    const serre = F.q ? .2 : .1;
    F.grille(nu, nv, (u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1; return posTete(visage(PI * (a - serre * Math.sin(PI * a)), PI / 2 * (b - serre * Math.sin(PI * b)), t));
    }, {
      m: peau, os: auCrane, ombre: p => {
        const y = p[1] - CRANE, Z = Math.abs(p[2]); if (p[0] < .02 || !F.q) return y < -.07 ? .8 : 1;
        const levre = t.f ? 1 : .8, l = borne(cloche(y + .0635, .0068) * cloche(p[2], .017) * 1.35 - .15) * levre, joue = cloche(y + .024, .017) * cloche(Z - .042, .017) * .16;
        const creux = 1 - .3 * cloche(y - .016, .011) * cloche(Z - .031, .015) - .5 * cloche(y + .0637, .0017) * cloche(p[2], .019) - .32 * cloche(y + .044, .004) * cloche(Z - .007, .005);
        const barbe = t.barbe ? .25 * doux(-.03, -.06, y) : 0;
        return [creux * (1 - .15 * l - barbe), creux * (1 - .52 * l - joue - barbe), creux * (1 - .48 * l - joue - barbe)];
      },
    });
    F.tube([[1.4, -.012, 0, .062, .066], [1.44, -.012, 0, .05, .054], [1.5, -.006, 0, .047, .05], [1.56, .0, 0, .05, .05]], F.n(14, 6), F.n(5, 1), { m: peau, os: auCou, ombre: p => mixe(.92, .55, doux(1.46, 1.54, p[1])) });
    if (F.q) for (const s of [1, -1]) { yeux(F, t, s); oreille(F, s, peau); }
    else { // de loin : deux regards et une bouche suffisent
      const trait = (x, y, z, l, h, c) => F.grille(1, 1, (u, v) => [x, CRANE + y + (v - .5) * h, z + (u - .5) * l], { ouvert: 1, m: mat(FIXE, { c }), os: auCrane, sens: 1 });
      for (const s of [1, -1]) trait(.0885, .018, s * .031, .026, .02, '#1a120e'); if (!t.barbe) trait(.0945, -.062, 0, .036, .009, '#7a3a30');
    }
    if (t.barbe) barbe(F, t);
  }
  function yeux(F, t, s) {
    const o = [.0665, CRANE + .0125, s * .031], R = .0142, ang = [0, .2, .22, .46, .5, .56, 1.1, 1.7], iris = t.iris || '#4a2f1c', cols = ['#050505', '#050505', iris, iris, '#20160f', '#e9e4de', '#e9e4de', '#b9aca4'].map(lineaire);
    F.grille(10, 7, (u, v) => { const a = ang[Math.round(v * 7)], b = u * TAU; return [o[0] + Math.cos(a) * R, o[1] + Math.sin(a) * Math.cos(b) * R, o[2] + Math.sin(a) * Math.sin(b) * R]; }, { m: mat(FIXE, { r: .12 }), os: auCrane, sens: -1, ombre: (p, u, v) => cols[Math.round(v * 7)] });
    // paupières : deux calottes de peau, bord supérieur sombre (cils)
    for (const [bas, haut, cil] of [[t.f ? .36 : .28, 1.5, t.f ? .08 : .22], [-.55, -1.5, .7]]) F.grille(6, 2, (u, v) => {
      const el = mixe(bas, haut, v), az = (u - .5) * 2.7, k = R * (1.1 + .1 * v), c = Math.cos(el * Math.cos(az * .55)); return [o[0] + c * Math.cos(az) * k, o[1] + Math.sin(el * Math.cos(az * .5)) * k, o[2] + c * Math.sin(az) * k];
    }, { ouvert: 1, m: mat(PEAU, { r: .6 }), os: auCrane, ombre: (p, u, v) => v < .01 ? cil : .86 });
    // sourcil
    const h = t.f ? .0385 : .0355, ep = t.f ? .0024 : .0037; F.boyau([.013, .024, .036, .05].map((z, i) => [[.0905, .0905, .0835, .0665][i], CRANE + h + [-.001, .002, .003, -.002][i], s * z, ep * [.8, 1.15, 1, .3][i]]), 4, 4, { m: mat(CHEV, { c: '#c8c8c8' }), os: auCrane });
  }
  function oreille(F, s, peau) {
    F.grille(8, 4, (u, v) => {
      const a = u * TAU, r = [1.02, .98, .8, .45, 0][Math.min(4, Math.floor(v * 4.01))] || 0, h = [0, .011, .0125, .006, .005][Math.round(v * 4)] ?? .005;
      return [-.006 + Math.cos(a) * .0165 * r - Math.sin(a) * .004, CRANE - .004 + Math.sin(a) * .031 * r * (1 - .12 * Math.sin(a + 2)), s * (.0715 + h - Math.cos(a) * .005 * r)];
    }, { m: peau, os: auCrane, sens: 1, ombre: (p, u, v) => v > .55 ? [.62, .5, .47] : [1, .9, .88] });
  }
  function barbe(F, t) {
    F.grille(F.n(22, 6), F.n(7, 2), (u, v) => {
      const az = (u - .5) * 2.9, haut = mixe(-.5, -.02, Math.pow(Math.abs(u - .5) * 2, 1.5)), el = mixe(-1.25, haut, v), p = visage(az, el, t, true), e = .0085 * Math.sin(borne(v * 1.05) * PI * .93 + .05) + .001;
      return posTete([p[0] + Math.cos(el) * Math.cos(az) * e + .004 * borne(Math.cos(az)), p[1] - .004, p[2] + Math.sin(az) * e]);
    }, { ouvert: 1, m: mat(CHEV), os: auCrane, ombre: (p, u, v) => .7 + .25 * Math.sin(u * 90) * Math.sin(v * 9) });
    if (F.q) F.boyau([[.078, CRANE - .058, -.027, .003], [.0985, CRANE - .0505, -.012, .0045], [.102, CRANE - .049, 0, .0035], [.0985, CRANE - .0505, .012, .0045], [.078, CRANE - .058, .027, .003]], 5, 10, { m: mat(CHEV, { c: '#d0d0d0' }), os: auCrane });
  }

  // Rideau de cheveux autour de la nuque, du bord bas de la coque jusqu'à y = bas
  function rideau(F, bas, large, ouvre) {
    F.grille(F.n(28, 7), F.n(8, 2), (u, v) => {
      const az = ouvre + u * (TAU - 2 * ouvre), y = mixe(.045, bas, v), c = Math.cos(az), s = Math.sin(az), k = 1 + .03 * Math.sin(az * 14 + v * 2) * v, dos = -.012 - .02 * doux(.02, -.14, y) * (bas < -.15 ? 1 : 0);
      const r = mixe(1, large, doux(0, 1, v)) * k, pointe = 1 - .1 * doux(.75, 1, v); return posTete([dos + c * .1 * r * pointe, y + .012 * Math.sin(az * 9) * v, s * .0885 * r * pointe]);
    }, { ouvert: 1, m: mat(CHEV, { r: .42 }), os: p => [TETE, doux(1.3, 1.52, p[1]) * .8 + .2, 0, 0], ombre: (p, u, v) => meches(u * TAU, v) * mixe(1, .75, v) });
  }
  function cheveux(F, t) {
    const m = mat(CHEV, { r: .45 }), k = t.ch, nu = F.n(28, 7), nv = F.n(8, 2), ombre = (p, u, v) => meches(u * TAU, v); if (!k || k === 'rase' && !F.q) return;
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
    const k = t.tete, nu = F.n(24, 7), nv = F.n(6, 2), ac = mat(ACC, { t: 1 }); if (!k) return;
    const visiere = (m, long, y0, chute) => F.grille(F.n(16, 4), F.n(5, 1), (u, v) => {
      const a = (u - .5) * 2.1, r = 1 + v * long * Math.pow(Math.cos((u - .5) * PI * .96), .55); return posTete([Math.cos(a) * .102 * (1 + (r - 1) * 1.05), y0 - v * chute - .014 * (Math.sin(a) ** 2) * (.3 + v), Math.sin(a) * .083 * (1 + (r - 1) * .32)]);
    }, { ouvert: 1, m, os: auCrane, ombre: (p, u, v) => v > .97 ? .8 : 1 });
    if (k === 'casquette') {
      coque(F, t, nu, nv, az => .58 - .3 * borne(-Math.cos(az)), (az, el, v) => .0125 + .009 * doux(1.2, 1.5, el) + (F.q ? .0012 * Math.abs(Math.sin(az * 3)) : 0), ac, (p, u, v) => v < .1 ? .8 : .86 + .14 * Math.min(1, Math.abs(Math.sin(u * TAU * 3)) * 6)); visiere(ac, .78, .07, .02);
      if (F.q) F.bloc([-.004, CRANE + .1445, 0], [.008, .005, .008], 8, 4, { m: ac, os: auCrane });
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
      const cotes = az => .0016 * Math.sin(az * 26) * F.q; coque(F, t, F.n(52, 9), nv, az => .42 - .32 * borne(-Math.cos(az) + .2), (az, el) => .015 + .013 * doux(1, 1.5, el) + cotes(az), ac, (p, u) => .86 + .14 * Math.sin(u * TAU * 26));
      coque(F, t, F.n(52, 9), 2, az => .4 - .32 * borne(-Math.cos(az) + .2), (az, el, v) => v > .6 ? .01 : .0225 + cotes(az), ac, (p, u, v) => v > .4 ? .7 : .9); F.bloc([-.004, CRANE + .165, 0], [.026, .024, .026], F.n(10, 5), F.n(7, 3), { m: ac, os: auCrane, ombre: (p, u, v) => .8 + .25 * Math.sin(u * 40) * Math.sin(v * 20) });
    }
    if (k === 'bandeau') { F.tube([[CRANE + .046, -.002, 0, .1035, .0865], [CRANE + .06, -.002, 0, .1065, .088], [CRANE + .078, -.002, 0, .101, .084]], nu, F.n(3, 1), { m: mat(ACC, { t: 1 }), os: auCrane, ombre: (p, u) => .9 + .1 * Math.sin(u * 50) }); if (F.q) for (const s of [1, -1]) F.boyau([[-.108, CRANE + .06, 0, .009], [-.125, CRANE + .055, s * .02, .012], [-.13, CRANE + .03, s * .034, .005]], 6, 5, { m: mat(ACC, { t: 1 }), os: auCrane }); }
    if (k === 'capuche') {
      const m = mat(HAUT); F.grille(F.n(26, 8), F.n(12, 3), (u, v) => { // du bord du visage vers la nuque
        const a = u * TAU, f = v * PI * .5, r = Math.cos(f * .94), dos = Math.sin(f); return posTete([.052 - dos * .175 - .012 * Math.cos(a) * (1 - v), -.012 + Math.cos(a) * .137 * r + .012 * (1 - v), Math.sin(a) * .108 * r * (1 - .1 * borne(-Math.cos(a)))]);
      }, { m, os: p => [TETE, doux(1.42, 1.58, p[1]) * .7 + .3, 0, 0], ombre: (p, u, v) => v < .09 ? .45 : .94 + .06 * Math.sin(u * 30 + v * 6) });
    }
    if (k === 'casque') {
      const m = mat(ACC, { r: .18 }), noir = mat(FIXE, { c: '#0a0d12', r: .08, k: .4 }), c = CRANE + .002;
      F.grille(F.n(30, 9), F.n(16, 5), (u, v) => { const a = u * TAU, e = mixe(-1.02, PI / 2, v), men = .016 * borne(Math.cos(a)) * borne(-Math.sin(e)); return [Math.cos(e) * Math.cos(a) * .137 - .004 + men, c + Math.sin(e) * .15 + .006, Math.cos(e) * Math.sin(a) * .119]; }, { m, os: auCrane, ombre: p => p[1] < CRANE - .11 ? .5 : 1 });
      F.grille(F.n(18, 4), F.n(6, 1), (u, v) => { const a = (u - .5) * 2.35, e = mixe(-.27, .42, v); return [Math.cos(e) * Math.cos(a) * .1405 - .003, c + Math.sin(e) * .154 + .006, Math.cos(e) * Math.sin(a) * .1225]; }, { ouvert: 1, m: noir, os: auCrane });
      if (F.q) { for (const s of [1, -1]) F.bloc([.012, c + .012, s * .121], [.017, .017, .007], 12, 5, { m: noir, os: auCrane }); F.boyau([[.108, c + .1, 0, .004], [.03, c + .148, 0, .012], [-.06, c + .14, 0, .012], [-.115, c + .09, 0, .004]], 8, 8, { m: mat(FIXE, { c: '#ffffff', r: .2 }), os: auCrane }); }
    }
  }
  function lunettes(F, t) {
    if (!t.lunettes || !F.q) return; const soleil = t.lunettes === 'soleil', noir = mat(FIXE, { c: '#0c0c0e', r: .3 });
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
    const H = [[.86, 0, .118, .163], [.96, 0, .113, .158], [1.06, .002, .108, .15], [1.17, .004, .114, .163], [1.28, .002, .116, .177], [1.36, -.004, .109, .19], [1.41, -.008, .092, .182], [1.438, -.012, .074, .14], [1.455, -.013, .063, .094], [1.47, -.012, .055, .062]];
    const D = [[.86, 0, .12, .167], [.96, 0, .108, .15], [1.06, .002, .091, .123], [1.17, .004, .099, .134], [1.28, .004, .106, .147], [1.36, -.004, .095, .163], [1.41, -.008, .081, .156], [1.438, -.012, .066, .118], [1.455, -.013, .057, .078], [1.47, -.012, .051, .057]];
    return (t.f ? D : H).filter(q => q[0] >= bas - .001).map(([y, x, a, b]) => { const k = y > 1.43 ? .45 : 1; return [y, x, 0, a + g * k, b + g * k * .9, 2.35]; });
  };
  const poitrine = t => (a, v, y) => t.f ? .026 * cloche(y - 1.255, .042) * (cloche(a - .5, .3) + cloche(a > PI ? a - TAU + .5 : a + .5, .3)) : .007 * cloche(y - 1.3, .05) * borne(Math.cos(a));
  const ombreBuste = (p) => 1 - .32 * doux(.12, .17, Math.abs(p[2])) * doux(1.12, 1.24, p[1]) * doux(1.42, 1.34, p[1]) - .18 * doux(.92, .86, p[1]);

  const zEpaule = t => t.f ? .15 : .174;
  // Un bras : manche (jusqu'à y = fin) puis peau, et main
  function bras(F, t, s, manche) {
    const z = s * zEpaule(t), e = t.f ? .86 : 1, os = auBras(z), nu = F.n(10, 4), g = manche.g || 0, peau = mat(PEAU, { r: .55 }), fin = manche.fin;
    const R = [[EPAULE + .05, .002], [EPAULE + .04, .034], [EPAULE + .012, .051], [EPAULE - .05, .051], [EPAULE - .15, .046], [COUDE + .03, .041], [COUDE - .03, .0405], [COUDE - .1, .039], [POIGNET + .06, .031], [POIGNET, .0265]].map(([y, r]) => [y, r * e]);
    const rayon = y => { for (let i = 1; i < R.length; i++) if (y >= R[i][0]) { const k = (y - R[i][0]) / (R[i - 1][0] - R[i][0]); return mixe(R[i][1], R[i - 1][1], k); } return R[R.length - 1][1]; };
    const large = y => rayon(y) + g * doux(EPAULE + .05, EPAULE, y) + (manche.evase || 0) * doux(EPAULE - .05, fin, y);
    const cles = R.filter(q => q[0] > fin + .012).map(q => q[0]).concat(fin).map(y => [y, -.005, z - s * .03 * doux(EPAULE + .01, EPAULE + .055, y), large(y), large(y) * (y > EPAULE ? 1.12 : 1)]);
    const cotes = manche.boudin ? (a, v, y) => .009 * Math.abs(Math.sin((y - fin) * 46)) - .003 : somme(plis(.004, COUDE, .06, 85), plis(.0025, fin + .05, .05, 95));
    F.tube(cles, nu, F.n(fin < 1 ? 14 : 7, fin < 1 ? 3 : 2), { m: manche.m || mat(HAUT), os, pli: F.q ? cotes : null, ombre: p => (.8 + .2 * doux(-.03, .03, (p[2] - z) * s)) * (p[1] < fin + .012 ? .82 : 1) });
    if (F.q && fin < 1 && !manche.sansPoignet) F.tube([[fin + .035, -.005, z, large(fin) * .98, large(fin) * .98], [fin + .02, -.005, z, large(fin) * 1.1 + .002, large(fin) * 1.1 + .002], [fin - .004, -.005, z, large(fin) * 1.02, large(fin) * 1.02]], nu, 3, { m: manche.poignet || manche.m || mat(HAUT), os, ombre: () => .84 });
    if (fin > .9) F.tube([[fin + .03, -.005, z, rayon(fin + .03), rayon(fin + .03)], ...R.filter(q => q[0] < fin + .01).map(([y, r]) => [y, -.005, z, r * 1.04, r * .97]), [POIGNET - .02, -.004, z, .028 * e, .021 * e]], nu, F.n(8, 2), { m: peau, os, ombre: p => p[1] > fin - .02 ? .7 : 1 });
    main(F, t, s, z, e, fin > .9 ? peau : manche.gant || peau, manche.poing && s > 0);
  }
  function main(F, t, s, z, e, m, poing) {
    const os = auPoignet(z), y = POIGNET - .005, dir = -s; // la paume regarde la hanche
    if (!F.q) { F.bloc([.004, y - .06, z], [.03, .078, .02], 3, 2, { m, os }); return; }
    F.tube([[y + .02, -.004, z, .027 * e, .02 * e], [y - .015, -.002, z, .032 * e, .0175 * e], [y - .05, .002, z, .041 * e, .0165 * e], [y - .08, .002, z, .04 * e, .0145 * e], [y - .092, .002, z, .032 * e, .004]], 8, 5, { m, os });
    const L = [.062, .074, .07, .054];
    for (let k = 0; k < 4; k++) {
      const x = (.031 - k * .0195) * e, r = .0091 * e, l = L[k] * e, c = poing ? 1 : .22 + k * .05, y0 = y - .082, d = dir * l;
      const pts = poing ? [[x, y0 + .006, z, r], [x, y0 - .02, z + dir * .012, r], [x, y0 - .017, z + dir * .034, r], [x, y0 + .008, z + dir * .036, r * .9], [x, y0 + .013, z + dir * .026, r * .3]] : [[x, y0 + .008, z, r], [x * 1.04, y0 - l * .42, z + d * c * .14, r], [x * 1.05, y0 - l * .8, z + d * c * .5, r * .9], [x * 1.05, y0 - l * .97, z + d * c * .72, r * .35]];
      F.boyau(pts, 4, poing ? 5 : 3, { m, os, ombre: (p, u, v) => .86 + .14 * v });
    }
    F.boyau(poing ? [[.028 * e, y - .03, z + dir * .004, .012], [.044 * e, y - .062, z + dir * .02, .0105], [.03 * e, y - .083, z + dir * .042, .0095], [.012 * e, y - .087, z + dir * .044, .004]] : [[.024 * e, y - .02, z + dir * .004, .012 * e], [.043 * e, y - .05, z + dir * .013, .0105 * e], [.052 * e, y - .078, z + dir * .018, .0095 * e], [.053 * e, y - .096, z + dir * .02, .004]], 5, 4, { m, os });
  }

  // Jambes : pantalon, short ou jambe nue, puis chaussure
  function jambe(F, t, s) {
    const z = s * (t.f ? .085 : .087), os = aJambe(z), nu = F.n(12, 4), k = t.bas, f = t.f ? .95 : 1, nue = /short|jupe|plissee|robe/.test(k), peau = k === 'plissee' && t.bas2 ? t.bas2 : mat(PEAU, { r: .55 });
    const inter = p => .66 + .34 * doux(-.035, .045, (p[2] - z) * s);
    if (nue) F.tube([[.8, 0, z, .078, .078], [.65, .002, z, .067, .066], [.55, .003, z, .055, .054], [.5, .006, z, .053, .05], [.44, 0, z, .05, .048], [.34, -.01, z, .054, .05], [.2, -.006, z, .038, .036], [.11, -.004, z, .031, .031], [.05, -.004, z, .034, .032]].map(q => q.map((v, i) => i > 2 ? v * f : v)), nu, F.n(12, 3), { m: peau, os, ombre: inter });
    if (/jean|droit|legging|short/.test(k)) {
      const g = { jean: 0, droit: t.combi ? .02 : .006, legging: -.008, short: .008 }[k], S = k === 'short', bas = S ? .5 : k === 'legging' ? .12 : .055;
      const C = [[1.0, 0, z, .012, .012], [.985, 0, z, .055, .055], [.94, 0, z, .084, .08], [.86, .0, z, .09, .084], [.74, .002, z, .083, .078], [.62, .003, z, .072, .068]].concat(S ? [[.54, .002, z, .076, .073], [.5, .002, z, .078, .075]] : [[.5, .005, z, .062, .06], [.38, -.006, z, .062, .057], [.22, -.004, z, .053, .05], [bas + .05, -.002, z, .052, .05], [bas, .003, z, .054, .052]]);
      F.tube(C.map(q => [q[0], q[1], q[2], q[3] * f + g, q[4] * f + g]), nu, F.n(S ? 7 : 16, S ? 2 : 4), {
        m: t.mBas || mat(BAS), os, pli: F.q ? somme(plis(.0035, .52, .06, 80), plis(k === 'legging' ? 0 : .0055, .13, .05, 105), plis(.003, .86, .05, 65)) : null, ombre: p => inter(p) * (p[1] < bas + .012 ? .78 : 1),
      });
    }
    chaussure(F, t, s, z);
  }
  function chaussure(F, t, s, z) {
    const os = auPied(z), type = t.chaus || 'basket', m = type === 'basket' ? mat(t.teinteChaus ?? ACC, { c: '#ffffff', r: .6 }) : mat(FIXE, { c: type === 'botte' ? '#1b1512' : '#15110f', r: type === 'ville' ? .22 : .45 }), nu = F.n(10, 4), k = t.f ? .92 : 1;
    // profil : [x, dessus, demi-largeur]
    const c = courbe([[-.077, .055, .014], [-.068, .088, .03], [-.03, .108, .037], [.03, .1, .037], [.08, .072, .043], [.13, .056, .046], [.168, .043, .037], [.19, .03, .012]]), dehors = x => s * .006 * doux(.02, .16, x);
    const coupe = (b, h, g) => (u, v) => { const [x, y, w] = c(v), a = u * TAU, S = Math.sin(a), C = Math.cos(a), H = h ? h : y; return [x * k + (v > .5 ? g : -g) * .6, S > 0 ? b + (H - b) * Math.pow(S, .75) : b + S * .004, z + dehors(x) + Math.sign(C) * Math.pow(Math.abs(C), .7) * (w + g) * k * (S > 0 ? 1 - .3 * S * doux(.1, .0, x) : 1)]; };
    F.grille(nu, F.n(9, 2), coupe(.016, 0, 0), { m, os, ombre: p => p[1] > .085 ? .6 : 1 });
    if (F.q) {
      F.grille(10, 8, coupe(.004, .025, .004), { m: mat(FIXE, { c: type === 'basket' ? '#eeeeea' : '#0b0a0a', r: .7 }), os });
      if (type === 'basket') for (let i = 0; i < 3; i++) F.boyau([[(.045 + i * .017) * k, .093 - i * .0085, z - .019, .0028], [(.05 + i * .017) * k, .0995 - i * .0095, z, .0032], [(.045 + i * .017) * k, .093 - i * .0085, z + .019, .0028]], 3, 2, { m: mat(FIXE, { c: '#f4f4f0' }), os });
    }
    if (type === 'botte') F.tube([[.4, -.006, z, .066, .062], [.39, -.006, z, .063, .059], [.3, -.01, z, .064, .059], [.18, -.006, z, .048, .044], [.1, -.002, z, .05, .042], [.06, 0, z, .055, .04]], nu, F.n(9, 2), { m, os: p => [JAMBE, 1, doux(.16, .07, p[1]), z], pli: plis(.003, .14, .05, 110), ombre: p => p[1] > .392 ? .6 : 1 });
  }
  // Jupes et bas de robe : t.ourlet = hauteur du bas
  function jupe(F, t) {
    const b = t.ourlet || .54, plisse = t.bas === 'plissee', n = plisse ? 18 : 7, amp = plisse ? .008 : .007;
    F.tube([[1.035, .002, 0, .1, .131, 2.2], [.98, 0, 0, .113, .152, 2.2], [.9, 0, 0, .117, .16, 2.2], [.82, 0, 0, .131, .18, 2.2], [mixe(.82, b, .5), .002, 0, .148 + (plisse ? .02 : 0), .2, 2.1], [b, .004, 0, .165 + (plisse ? .04 : .012), .222, 2]], F.n(plisse ? 54 : 30, 7), F.n(7, 2), {
      m: t.mJupe || mat(t.bas === 'robe' ? HAUT : BAS), os: aJupe, pli: F.q ? (a, v) => amp * Math.sin(a * n + (plisse ? 0 : Math.sin(v * 4))) * doux(.1, .8, v) : null, ombre: (p, u, v) => (F.q ? .84 + .16 * Math.sin(u * TAU * n) * doux(.1, .6, v) : 1) * (v > .97 ? .8 : 1),
    });
  }

  // Cols
  function col(F, t, k, m) {
    if (!F.q) return;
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
    const k = t.haut, nu = F.n(22, 7), nv = F.n(17, 4), H = mat(HAUT), blanc = mat(FIXE, { c: t.chemise || '#e9edf1', t: 1 }), P = poitrine(t), metal = mat(FIXE, { c: '#b8bcc2', r: .3, k: .8 }), noir = mat(FIXE, { c: '#141518', r: .5 });
    const corps = (g, bas, m, o, rangs = nv) => F.tube(buste(t, g, bas), nu, rangs, { m, os: aJupe, pli: F.q ? somme(P, plis(.0045, .98, .07, 58), plis(.003, 1.14, .05, 70), (o && o.pli) || (() => 0)) : P, ombre: ombreBuste });
    const deuxBras = o => { for (const s of [1, -1]) bras(F, t, s, { ...o, poing: t.poing }); };
    // veste ouverte devant : fente = demi-angle de l'ouverture ; bas = hauteur de l'ourlet
    const ouverte = (g, bas, fente, m) => {
      const c = buste(t, g, .86); if (bas < .86) c.unshift([bas, .0, 0, .14 + g, .19 + g, 2.2], [mixe(bas, .86, .55), 0, 0, .13 + g, .177 + g, 2.3]);
      F.tube(c, nu, nv + (bas < .8 ? F.n(6, 1) : 0), { de: fente, a: TAU - fente, ouvert: 1, m, os: aJupe, sens: 0, pli: F.q ? somme(P, plis(.004, 1.02, .08, 55), (a, v, y) => .008 * Math.sin(a * 5 + 1) * doux(.85, .6, y)) : P, ombre: (p, u) => ombreBuste(p) * (Math.abs(u - .5) > .485 ? .8 : 1) });
    };
    const revers = (g, y0, y1, fente, m) => { if (!F.q) return; const d = devant(t, g); for (const s of [1, -1]) F.grille(4, 8, (u, v) => { const y = mixe(y0, y1, v), l = .008 + .05 * Math.sin(Math.pow(v, 1.6) * PI * .86) + .006, z = s * (mixe(.012, .046, v * v) + u * l); return [d(y, z) + .009 * (1 - Math.pow(u * 2 - 1, 2)) + .006, y, z]; }, { ouvert: 1, m, os: auTorse, sens: s, ombre: (p, u) => u > .9 ? .72 : 1 }); };
    if (k === 'tshirt') { corps(.006, .86, H); deuxBras({ fin: 1.19, g: .006, evase: .01 }); col(F, t, 'rond', H); }
    if (k === 'polo') { corps(.006, .86, H); deuxBras({ fin: 1.2, g: .005, evase: .006 }); col(F, t, 'chemise', mat(ACC, { t: 1 })); if (F.q) { bande(F, t, .006, 1.3, 1.455, .026, H); boutons(F, t, .008, [1.33, 1.38, 1.43], blanc); } }
    if (k === 'debardeur') { corps(.003, .86, H); for (const s of [1, -1]) bras(F, t, s, { fin: 1.36, g: .002 }); col(F, t, 'rond', H); }
    if (k === 'sweat') {
      corps(.018, .86, H); deuxBras({ fin: .885, g: .011 }); if (t.tete !== 'capuche') col(F, t, 'capuche', H); else col(F, t, 'rond', H);
      if (F.q) { F.tube([[.9, 0, 0, .137, .18, 2.35], [.87, 0, 0, .141, .184, 2.35], [.845, 0, 0, .131, .174, 2.35]], 40, 3, { m: H, os: auTorse, ombre: (p, u) => .76 + .12 * Math.sin(u * TAU * 40) }); const d = devant(t, .018); F.grille(8, 4, (u, v) => { const y = mixe(.925, 1.045, v), z = (u - .5) * mixe(.25, .15, v); return [d(y, z) + .01 * Math.sin(PI * borne(v * 1.15)) + .004, y, z]; }, { ouvert: 1, m: H, os: auTorse, sens: 1, ombre: (p, u, v) => u < .05 || u > .95 || v > .95 ? .6 : .93 }); }
    }
    if (k === 'veste' || k === 'cuir') {
      const m = k === 'cuir' ? mat(HAUT, { r: .34 }) : H, dessous = mat(FIXE, { c: k === 'cuir' ? '#cfcac0' : '#e4e2dc', t: 1 }); corps(.002, .86, dessous, 0, F.n(8, 3)); ouverte(.017, .86, .42, m); deuxBras({ fin: .88, g: .01, m }); col(F, t, 'montant', m); col(F, t, 'rond', dessous);
      if (F.q) { const d = devant(t, .019); for (const s of [1, -1]) { F.boyau([.87, 1.05, 1.25, 1.4].map(y => [d(y, .062) + .002, y, s * .06, .0032]), 3, 7, { m: metal, os: auTorse }); F.grille(5, 1, (u, v) => { const y = 1.0 + u * .06 + v * .012, z = s * (.085 + u * .035 - v * .004); return [d(y, z) + .005, y, z]; }, { ouvert: 1, m: noir, os: auTorse, sens: s }); } F.tube([[.895, 0, 0, .134, .178, 2.35], [.868, 0, 0, .138, .182, 2.35], [.845, 0, 0, .13, .172, 2.35]], 40, 3, { de: .42, a: TAU - .42, ouvert: 1, m, os: auTorse, ombre: (p, u) => .72 + .1 * Math.sin(u * 220) }); }
    }
    if (k === 'costume') {
      corps(-.001, .86, blanc, 0, F.n(8, 3)); ouverte(.014, .76, .16, H); deuxBras({ fin: .885, g: .006, poignet: blanc }); col(F, t, 'chemise', blanc); revers(.014, 1.06, 1.43, .16, mat(HAUT, { c: '#d8d8d8' }));
      if (F.q) { const d = devant(t, .004); F.grille(2, 9, (u, v) => { const y = mixe(1.07, 1.462, v), l = v > .9 ? .017 : mixe(.036, .017, v * 1.1), z = (u - .5) * l; return [d(y) + .006 + (v > .88 ? .005 : 0), y, z]; }, { ouvert: 1, m: mat(ACC, { r: .5, t: 1 }), os: auTorse, sens: 1 }); boutons(F, t, .017, [1.0, .92], noir, .006); }
    }
    if (k === 'manteau') {
      ouverte(.022, t.long || .5, .02, H); deuxBras({ fin: .885, g: .013 }); if (t.tete !== 'capuche') { col(F, t, 'montant', H); revers(.022, 1.2, 1.43, .1, H); if (F.q) col(F, t, 'rond', mat(ACC, { t: 1 })); } else col(F, t, 'rond', H);
      if (F.q) { bande(F, t, .024, .86, 1.24, .04, mat(HAUT, { c: '#dddddd' })); boutons(F, t, .027, [.9, 1, 1.1, 1.2], noir, .004); if (t.ceinture) { F.tube([[1.03, .002, 0, .131, .168, 2.35], [1.05, .002, 0, .136, .172, 2.35], [1.07, .002, 0, .131, .168, 2.35]], 28, 2, { m: mat(HAUT, { c: '#b0b0b0' }), os: auTorse }); F.bloc([.14, 1.05, .01], [.008, .024, .026], 8, 4, { m: metal, os: auTorse }, 5); } }
    }
    if (k === 'doudoune') { const boud = (a, v, y) => .014 * Math.abs(Math.sin((y - .86) * 38)) - .004; corps(.032, .86, mat(HAUT, { r: .4 }), { pli: boud }); deuxBras({ fin: .88, g: .02, boudin: 1, m: mat(HAUT, { r: .4 }) }); col(F, t, 'montant', H); if (F.q) bande(F, t, .043, .87, 1.44, .012, metal); }
    if (k === 'gilet') { corps(0, .86, blanc, 0, F.n(8, 3)); ouverte(.008, .9, .24, H); deuxBras({ fin: .885, g: .005, m: blanc }); col(F, t, 'chemise', blanc); if (F.q) { bande(F, t, .01, .9, 1.24, .05, H); boutons(F, t, .013, [.95, 1.03, 1.11, 1.19], metal); for (const s of [1, -1]) F.bloc([.052, 1.462, s * .02], [.008, .013, .019], 8, 5, { m: noir, os: auTorse }, 2.6); F.bloc([.057, 1.462, 0], [.007, .008, .007], 6, 4, { m: noir, os: auTorse }); } }
    if (k === 'happi') { corps(0, .86, mat(FIXE, { c: '#17181c', t: 1 })); ouverte(.02, .78, .3, H); deuxBras({ fin: 1.0, g: .012, evase: .022, sansPoignet: 1 }); if (F.q) { const d = devant(t, .02); for (const s of [1, -1]) F.grille(2, 14, (u, v) => { const y = mixe(.88, 1.45, v), z = s * (mixe(.036, .045, v) + u * .034) * (v > .85 ? 1.1 : 1); return [d(y, z) + .007, y, z]; }, { ouvert: 1, m: mat(ACC, { t: 1 }), os: auTorse, sens: s }); } }
    if (k === 'combi' || k === 'chasuble') {
      const C = k === 'chasuble'; corps(.008, .87, H); deuxBras({ fin: .885, g: .009, gant: C ? 0 : mat(FIXE, { c: '#20242a', r: .7 }) }); col(F, t, 'montant', H); const clair = mat(FIXE, { c: '#dfe6ea', r: .25, l: .1 }), bandeau = C ? clair : mat(ACC, { t: 1 });
      const tour = (y, h, g) => F.tube([y - h, y + h].map(Y => { const q = buste(t, g, .8), i = Math.max(1, q.findIndex(e => e[0] >= Y)), a = q[i - 1], b = q[i], f = borne((Y - a[0]) / (b[0] - a[0])); return a.map((v, j) => mixe(v, b[j], f)); }), nu, 1, { m: bandeau, os: auTorse, pli: P });
      if (C) { tour(1.0, .022, .0195); tour(1.16, .022, .0185); if (F.q) for (const s of [1, -1]) for (const [y, r] of [[1.2, .061], [1.0, .054]]) F.tube([[y + .02, -.005, s * zEpaule(t), r, r], [y - .02, -.005, s * zEpaule(t), r, r]], 12, 1, { m: clair, os: auBras(s * zEpaule(t)) }); }
      else { tour(1.02, .019, .0165); if (F.q) { F.bloc([.137, 1.02, 0], [.007, .02, .026], 8, 4, { m: metal, os: auTorse }, 5); bande(F, t, .013, 1.05, 1.45, .009, metal); F.bloc([.126, 1.3, -.075], [.006, .02, .034], 8, 4, { m: mat(FIXE, { c: '#ffffff' }), os: auTorse, rz: .1 }, 5); for (const s of [1, -1]) F.tube([[EPAULE - .02, -.005, s * zEpaule(t), .0655, .0655], [EPAULE - .06, -.005, s * zEpaule(t), .065, .065]], 12, 1, { m: bandeau, os: auBras(s * zEpaule(t)) }); } }
    }
  }
  function bassin(F, t) {
    if (/jupe|plissee|robe/.test(t.bas)) { jupe(F, t); return; }
    F.tube([[.8, 0, 0, .02, .02], [.815, 0, 0, .06, .07], [.86, 0, 0, .1, .135], [.93, -.003, 0, .112, .157], [1.0, 0, 0, .106, .15], [1.03, 0, 0, .1, .142]].map(q => [q[0], q[1], q[2], q[3] + (t.combi ? .012 : 0), q[4] + (t.combi ? .012 : 0), 2.3]), F.n(16, 6), F.n(5, 2), { m: t.mBas || mat(BAS), os: auTorse, ombre: p => mixe(.55, 1, doux(.8, .9, p[1])) });
  }

  /* Accessoires. MAIN_D et MAIN_G : repère local, origine dans la main, vertical quoi que fasse le bras. */
  const enMain = (m, w = 0) => () => [m, w, 0, 0];
  const objets = {
    parapluie(F, t) {
      const os = enMain(MAIN_D), noir = mat(FIXE, { c: '#16171b', r: .35, k: .5 }), H = .86, R = .54, dome = (a, r) => { const b = 8 * a / TAU, f = Math.abs(b - Math.round(b)) * 2; return [Math.cos(a) * r * R * (1 - .075 * f * r), H - .2 * Math.pow(r, 2.1) + .018 * f * r * r, Math.sin(a) * r * R * (1 - .075 * f * r)]; };
      F.grille(F.n(32, 8), F.n(7, 2), (u, v) => dome(u * TAU, .02 + v * .98), { m: mat(ACC, { r: .28, l: .05 }), os, sens: 0, ombre: (p, u, v) => { const b = u * 8; return (F.q && Math.abs(b - Math.round(b)) < .02 ? .72 : 1) * (v > .97 ? .8 : 1); } });
      F.boyau([[0, -.1, 0, .0055], [0, .3, 0, .0055], [0, H + .06, 0, .004]], F.n(6, 3), F.n(3, 1), { m: noir, os }); if (!F.q) return;
      F.boyau([[0, .05, 0, .011], [0, -.1, 0, .012], [.004, -.135, 0, .012], [.028, -.155, 0, .012], [.05, -.135, 0, .011], [.052, -.115, 0, .007]], 7, 9, { m: mat(FIXE, { c: '#4a2c17', r: .35 }), os });
      for (let k = 0; k < 8; k++) { const a = k * TAU / 8, q = r => { const p = dome(a, r); return [p[0], p[1] - .006, p[2], .0025]; }; F.boyau([q(.03), q(.4), q(.7), q(1.01)], 3, 4, { m: noir, os }); const p = q(.48); F.boyau([[0, H - .27, 0, .002], [p[0] / 2, (p[1] + H - .27) / 2, p[2] / 2, .002], p], 3, 2, { m: noir, os }); }
    },
    telephone(F) { const os = enMain(MAIN_D); F.bloc([.018, .03, -.02], [.0045, .073, .036], F.n(8, 4), F.n(4, 2), { m: mat(FIXE, { c: '#101216', r: .2 }), os }, 6); F.grille(1, 1, (u, v) => [.0125, .03 + (v - .5) * .128, -.02 + (u - .5) * .06], { ouvert: 1, m: mat(FIXE, { c: '#bfe0ff', l: 1.5 }), os, sens: 1 }); },
    drapeau(F) {
      const os = enMain(MAIN_D); F.boyau([[0, -.14, 0, .009], [0, .4, 0, .009], [0, 1.02, 0, .008]], F.n(7, 3), 2, { m: mat(FIXE, { c: '#e8e2d4', r: .4 }), os }); if (F.q) F.bloc([0, 1.03, 0], [.015, .015, .015], 8, 5, { m: mat(FIXE, { c: '#d9a520', r: .3, k: .7 }), os });
      F.grille(F.n(16, 4), F.n(8, 2), (u, v) => [0, .5 + v * .5, u * .72], { ouvert: 1, m: mat(ACC, { t: 1, r: .7 }), sens: 1, os: p => [MAIN_D, p[2] / .72, 0, 0], ombre: (p, u, v) => v > .32 && v < .68 ? [1.6, 1.6, 1.6] : 1 });
    },
    plateau(F) {
      const os = enMain(MAIN_G), v = mat(FIXE, { c: '#cfe3ea', r: .06, k: .2 }); F.tube([[.028, 0, 0, .005, .005], [.028, 0, 0, .17, .17], [.045, 0, 0, .185, .185], [.045, 0, 0, .178, .178], [.034, 0, 0, .165, .165], [.034, 0, 0, .003, .003]], F.n(28, 8), F.n(10, 3), { m: mat(FIXE, { c: '#aeb4ba', r: .25, k: .8 }), os });
      [[.06, .05, '#e0a93a'], [-.07, .06, '#d8452e'], [.0, -.08, '#eef4f6'], [.1, -.05, '#e0a93a']].slice(0, F.n(4, 2)).forEach(([x, z, c]) => { F.tube([[.036, x, z, .026, .026], [.16, x, z, .034, .034]], F.n(12, 4), 1, { m: v, os }); F.tube([[.13, x, z, .03, .03], [.171, x, z, .032, .032], [.171, x, z, .001, .001]], F.n(12, 4), 2, { m: mat(FIXE, { c, r: .3 }), os }); });
    },
    mallette(F) { const os = enMain(MAIN_G), c = mat(FIXE, { c: '#2a1a12', r: .32 }); F.bloc([0, -.2, 0], [.19, .135, .042], F.n(16, 4), F.n(8, 3), { m: c, os, ombre: p => Math.abs(p[1] + .15) < .02 ? .6 : 1 }, 7); if (F.q) { F.boyau([[.06, -.075, 0, .007], [.05, -.02, 0, .009], [-.05, -.02, 0, .009], [-.06, -.075, 0, .007]], 7, 9, { m: c, os }); for (const x of [.1, -.1]) F.bloc([x, -.14, .043], [.014, .016, .004], 6, 4, { m: mat(FIXE, { c: '#caa24a', r: .3, k: .9 }), os }, 5); } },
    cabas(F) { const os = enMain(MAIN_G), c = mat(ACC, { t: 1, r: .7 }); F.tube([[-.52, 0, 0, .002, .002, 6], [-.52, 0, 0, .14, .045, 6], [-.35, 0, 0, .152, .06, 5], [-.2, 0, 0, .16, .05, 4], [-.19, 0, 0, .15, .042, 4], [-.24, 0, 0, .14, .03, 4]], F.n(16, 6), F.n(7, 3), { m: c, os, ombre: (p, u, v) => v > .75 ? .5 : .94 + .06 * Math.sin(p[1] * 40) }); if (F.q) for (const s of [1, -1]) F.boyau([[.08, -.2, s * .046, .005], [.055, -.05, s * .02, .006], [0, .008, s * .008, .006], [-.055, -.05, s * .02, .006], [-.08, -.2, s * .046, .005]], 4, 8, { m: c, os }); },
    sacdos(F, t) {
      const m = mat(ACC, { t: 1, r: .6 }), n = mat(FIXE, { c: '#17181b', t: 1 }); F.bloc([-.205, 1.2, 0], [.075, .2, .14], F.n(18, 6), F.n(12, 4), { m, os: auTorse, ombre: p => Math.abs(p[1] - 1.3) < .012 ? .55 : 1 }, 3.6); if (!F.q) return;
      F.bloc([-.275, 1.11, 0], [.032, .085, .105], 14, 8, { m, os: auTorse }, 4); F.boyau([[-.2, 1.4, .02, .006], [-.215, 1.43, 0, .008], [-.2, 1.4, -.02, .006]], 6, 5, { m: n, os: auTorse });
      for (const s of [1, -1]) F.boyau([[-.145, 1.39, s * .085, .017], [-.06, 1.462, s * .095, .017], [.055, 1.425, s * .098, .017], [.137, 1.31, s * .1, .017], [.137, 1.18, s * .115, .016], [.05, 1.06, s * .172, .009], [-.13, 1.03, s * .135, .009]], 4, 14, { m: n, os: auTorse, plat: .38, haut: [0, 0, 1] });
    },
    echarpe(F) { const m = mat(ACC, { t: 1, r: .95 }), rai = (p, u, v) => Math.floor(v * 22) % 2 ? 1 : .55; F.grille(F.n(26, 8), F.n(8, 3), (u, v) => { const a = u * TAU, b = v * TAU, r = .027 + .005 * Math.sin(a * 3 + b); return [-.01 + Math.cos(a) * (.075 + Math.cos(b) * r), 1.475 - .018 * Math.cos(a) + Math.sin(b) * r * 1.15, Math.sin(a) * (.08 + Math.cos(b) * r)]; }, { m, os: auTorse, ombre: (p, u) => Math.floor(u * 16) % 2 ? 1 : .55 }); for (const [z, y] of F.q ? [[.045, 1.1], [-.03, 1.18]] : [[.03, 1.12]]) F.boyau([[.082, 1.46, z, .03], [.142, 1.38, z, .037], [.158, 1.25, z, .038], [.15, y, z, .038]], F.n(8, 4), F.n(12, 2), { m, os: auTorse, plat: .25, haut: [0, 0, 1], ombre: rai }); },
    bandouliere(F) { const m = mat(FIXE, { c: '#5a3520', r: .45 }); F.bloc([.02, .93, -.2], [.1, .075, .036], F.n(14, 5), F.n(8, 3), { m, os: auTorse, ombre: p => Math.abs(p[1] - .94) < .01 ? .6 : 1 }, 4.5); if (F.q) F.boyau([[.03, .99, -.19, .009], [.14, 1.15, -.09, .009], [.14, 1.32, .05, .009], [.04, 1.452, .1, .009], [-.09, 1.4, .06, .009], [-.135, 1.2, -.06, .009], [-.05, .99, -.19, .009]], 4, 18, { m, os: auTorse, plat: .45, haut: [0, 0, 1] }); },
    audio(F) { if (!F.q) return; const m = mat(ACC, { r: .25 }), n = mat(FIXE, { c: '#111216', r: .6 }); F.boyau([-1.45, -.7, 0, .7, 1.45].map(a => [-.006, CRANE + .012 + Math.cos(a) * .136, Math.sin(a) * .1, .0075]), 7, 14, { m, os: auCrane }); for (const s of [1, -1]) { F.bloc([-.006, CRANE - .002, s * .099], [.036, .043, .014], 14, 7, { m, os: auCrane }, 2.6); F.bloc([-.006, CRANE - .002, s * .084], [.034, .04, .012], 12, 6, { m: n, os: auCrane }, 2.6); } },
    tablier(F, t) { const d = devant(t, .02), m = mat(FIXE, { c: '#16181d', t: 1 }); F.grille(F.n(10, 3), F.n(9, 3), (u, v) => { const y = mixe(1.03, .55, v), z = (u - .5) * .3; return [(y > .86 ? d(y, z) : d(.86, z) + .012) + .008 + .004 * Math.sin(u * 14) * v, y, z]; }, { ouvert: 1, m, os: aJupe, sens: 1 }); },
  };

  /* Garde-robe. haut, bas, ch (coiffure), tete (coiffe), acc (accessoires) ; f = femme. gestes : voir le mouvement plus bas. */
  const MODELES = {
    // stade
    gradin1: { haut: 'tshirt', bas: 'jean', ch: 'court', fin: .3, nez: 1.05 },
    gradin2: { haut: 'sweat', bas: 'jean', ch: 'court', tete: 'casquette', fin: .26, nez: 1.15, barbe: 1 },
    gradin3: { f: 1, haut: 'debardeur', bas: 'short', ch: 'queue', fin: .4, nez: .8, iris: '#3f6a4a' },
    gradin4: { f: 1, haut: 'debardeur', bas: 'robe', ch: 'long', tete: 'paille', fin: .38, nez: .82, ourlet: .5, chaus: 'basket', lunettes: 'soleil' },
    gradin5: { haut: 'veste', bas: 'jean', ch: 'meche', lunettes: 'soleil', fin: .32, nez: 1.1 },
    gradin6: { haut: 'polo', bas: 'short', ch: 'court', tete: 'bob', fin: .24, nez: 1.2 },
    gradin7: { f: 1, haut: 'tshirt', bas: 'jean', ch: 'carre', acc: ['echarpe'], fin: .4, nez: .85, iris: '#46648a' },
    fan: { haut: 'tshirt', bas: 'jean', ch: 'boucle', barbe: 1, acc: ['drapeau'], poing: 1, fin: .28, nez: 1.2 },
    mecano: { haut: 'combi', bas: 'droit', tete: 'casque', chaus: 'botteBasse', fin: .3, nez: 1, combi: 1 },
    commissaire: { haut: 'chasuble', bas: 'droit', ch: 'court', tete: 'casquette', acc: ['drapeau'], poing: 1, chaus: 'ville', fin: .28, nez: 1.1, combi: 1 },
    serveur: { haut: 'gilet', bas: 'droit', ch: 'meche', acc: ['plateau', 'tablier'], chaus: 'ville', fin: .33, nez: 1 },
    // tokyo et col
    bureau: { haut: 'costume', bas: 'droit', ch: 'court', acc: ['parapluie', 'mallette'], poing: 1, chaus: 'ville', fin: .33, nez: .9, lunettes: 'vue' },
    trench: { f: 1, haut: 'manteau', long: .52, ceinture: 1, bas: 'legging', ch: 'long', acc: ['parapluie', 'bandouliere'], poing: 1, chaus: 'botte', fin: .4, nez: .75 },
    lyceen: { haut: 'sweat', bas: 'jean', tete: 'capuche', ch: 'court', acc: ['sacdos', 'telephone'], fin: .36, nez: .85 },
    bomber: { haut: 'veste', bas: 'jean', ch: 'court', tete: 'casquette', acc: ['telephone', 'audio'], fin: .33, nez: .95 },
    plissee: { f: 1, haut: 'cuir', bas: 'plissee', ourlet: .56, ch: 'carre', acc: ['parapluie', 'cabas'], poing: 1, chaus: 'ville', fin: .41, nez: .75 },
    hiver: { haut: 'doudoune', bas: 'droit', ch: 'court', tete: 'bonnet', acc: ['echarpe', 'telephone'], fin: .3, nez: 1 },
    cire: { haut: 'manteau', long: .58, bas: 'legging', tete: 'capuche', ch: 'court', chaus: 'botte', fin: .32, nez: .95 },
    cuir: { f: 1, haut: 'cuir', bas: 'legging', ch: 'queue', acc: ['cabas', 'telephone'], chaus: 'botte', fin: .4, nez: .78 },
    cuisine: { haut: 'happi', bas: 'droit', ch: 'court', tete: 'bandeau', acc: ['plateau', 'tablier'], fin: .3, nez: 1 },
    pardessus: { haut: 'manteau', long: .6, bas: 'droit', ch: 'meche', lunettes: 'vue', acc: ['parapluie'], poing: 1, chaus: 'ville', fin: .3, nez: 1, barbe: 1 },
    // canyon : cow-boys, fans et mécanos du désert
    cowboy: { haut: 'gilet', bas: 'jean', ch: 'court', tete: 'stetson', chaus: 'botte', barbe: 1, fin: .3, nez: 1.15, poing: 1 },
    cowgirl: { f: 1, haut: 'cuir', bas: 'jean', ch: 'long', tete: 'stetson', chaus: 'botte', fin: .39, nez: .8 },
    ranch: { haut: 'polo', bas: 'jean', ch: 'meche', tete: 'stetson', chaus: 'botte', lunettes: 'soleil', fin: .31, nez: 1.05 },
    desert: { f: 1, haut: 'debardeur', bas: 'short', ch: 'queue', tete: 'casquette', chaus: 'botteBasse', lunettes: 'soleil', fin: .4, nez: .82 },
    routard: { haut: 'cuir', bas: 'jean', ch: 'boucle', tete: 'bandeau', barbe: 1, lunettes: 'soleil', chaus: 'botte', fin: .28, nez: 1.2 },
    filme: { haut: 'tshirt', bas: 'jean', ch: 'meche', acc: ['telephone', 'sacdos'], fin: .33, nez: 1 },
    chignon: { f: 1, haut: 'sweat', bas: 'legging', ch: 'chignon', acc: ['telephone', 'bandouliere'], fin: .39, nez: .8 },
  };
  const bati = {}; // géométries déjà construites, gardées d'un circuit à l'autre
  function modele(nom, q) {
    const cle = nom + q; if (bati[cle]) return bati[cle]; const t = MODELES[nom], F = new Forme(q); if (t.combi) t.mBas = mat(HAUT); if (t.haut === 'debardeur' && t.bas === 'robe') t.mJupe = mat(HAUT);
    tete(F, t); cheveux(F, t); coiffe(F, t); lunettes(F, t); haut(F, t); bassin(F, t); for (const s of [1, -1]) jambe(F, t, s); for (const a of t.acc || []) objets[a](F, t);
    return bati[cle] = F.fini();
  }

  /* ---------- 3. Mouvement ---------- */
  // Jambes : 0 debout, 1 marche, 2 assis, 3 saute, 4 accroupi
  // Bras : 0 ballants, 1 sur les cuisses, 2 applaudit, 3 bras levés, 4 salue, 5 drapeau, 6 parapluie, 7 téléphone, 8 plateau, 9 hanches, 10 croisés, 11 poches, 12 travaille, 13 poing levé
  const AU_REPOS = 0, MARCHE = 1, ASSIS = 2, SAUTE = 3, ACCROUPI = 4, geste = (jambes, bras) => jambes * 16 + bras;
  // iCol : peau, haut, bas, cheveux (couleurs sur 24 bits). iAct : geste, phase, vivacité, place dans la ola (ou phase de marche). iExt : accent, motif, taille de tête, carrure
  const SQUELETTE = `
    attribute vec4 os, aux, iCol, iAct, iExt; uniform float uT;
    void tr(inout vec2 p, inout vec2 n, vec2 c, float a) { float s = sin(a), k = cos(a); mat2 m = mat2(k, s, -s, k); p = c + m * (p - c); n = m * n; }
    float portee(float h, float k, float a) { float pied = h - k + a; return .42 * cos(h) + .415 * cos(h - k) + .085 + .12 * max(0., -pied) + .05 * max(0., pied); }
    vec3 couleur(float f) { vec3 c = vec3(floor(f / 65536.), mod(floor(f / 256.), 256.), mod(f, 256.)) / 255.; return pow(c, vec3(2.2)); }
    // bras : a = (balancement avant, écart, coude, rotation vers l'intérieur)
    void plieBras(inout vec3 p, inout vec3 n, vec4 a, float zj, float coude) {
      float s = sign(zj); tr(p.xy, n.xy, vec2(-.005, 1.125), a.z * coude); tr(p.zx, n.zx, vec2(zj, -.005), s * a.w);
      tr(p.xy, n.xy, vec2(-.005, 1.405), a.x); tr(p.yz, n.yz, vec2(1.405, zj), -s * a.y);
    }
    void anime(inout vec3 p, inout vec3 n) {
      float jambes = floor(iAct.x / 16.), bras = mod(iAct.x, 16.), ph = iAct.y, viv = iAct.z, t = uT * (.8 + .4 * fract(ph * 7.3)) + ph, corp = iExt.w;
      float penche = .015 + .012 * sin(t * .9), vrille = 0., monte = 0., avance = 0., genouSol = 0.;
      vec2 hg = vec2(0.), hd = vec2(0.); vec2 ch = vec2(0.); // hanche et genou, gauche et droite ; chevilles
      vec4 L = vec4(-.02, .11, .2, .1), D = L; float lacet = .35 * sin(t * .41) + .25 * sin(t * .173 + ph), tangage = .04 + .05 * sin(t * .53);
      float appui = sin(t * .37); hg = vec2(.05 + .05 * appui, .04 + .1 * max(0., appui)); hd = vec2(.05 - .05 * appui, .04 + .1 * max(0., -appui));
      if (jambes == 1.) {
        float f = iAct.w, g = f + 3.14159; hd = vec2(.42 * cos(f) + .05, .1 + .95 * pow(max(0., -sin(f + .45)), 1.4) + .12 * max(0., sin(f)));
        hg = vec2(.42 * cos(g) + .05, .1 + .95 * pow(max(0., -sin(g + .45)), 1.4) + .12 * max(0., sin(g))); hd = mix(vec2(.03, .05), hd, viv); hg = mix(vec2(.03, .05), hg, viv);
        ch = -.55 * vec2((hg.x - hg.y) * max(0., sin(g)), (hd.x - hd.y) * max(0., sin(f))); vrille = -.09 * cos(f) * viv; penche = .05 * viv + .01;
        D = vec4(-.38 * cos(f) * viv, .09, .25 + .22 * viv * max(0., -cos(f)), .12); L = vec4(.38 * cos(f) * viv, .09, .25 + .22 * viv * max(0., cos(f)), .12); lacet *= .55;
      }
      if (jambes == 3.) { float s = fract(t * 1.15), v = max(0., 4. * s * (1. - s) * 1.4 - .4) ; float pl = 1. - smoothstep(0., .22, min(s, 1. - s)); monte = v * .2 * viv; hg = hd = vec2(.12 + .3 * pl, .2 + .55 * pl); ch = vec2(.12); ch = mix(vec2(-.5), ch, pl); }
      if (jambes == 4.) { hg = vec2(1.62, 1.75); hd = vec2(.12, 1.72); ch = vec2(.13, -.0); genouSol = 1.; penche = .38 + .04 * sin(t * 1.3); lacet *= .4; tangage = .25; }
      vec4 GL = L, GD = D; float force = 1.; // geste demandé, dosé par force
      if (bras == 1.) { GL = GD = vec4(.3, .1, .75, .22); }
      if (bras == 2.) { float b = .5 + .5 * sin(t * (9. + viv * 2.)); GL = GD = vec4(.5, .05, 1.42, .5 + .24 * b); GL.x += .05; force = smoothstep(-.35, .1, sin(t * .31)); }
      if (bras == 3.) { float b = sin(t * 5.3); float v1 = fract(ph * 5.7), v2 = fract(ph * 9.1), pousse = max(0., sin(t * 5.3 + 1.)); // chacun lève les bras à sa façon
        GL = vec4(2.2 + .6 * v1 + .22 * pousse, -.34 - .14 * b - .2 * v2, .95 - .75 * v1 - .35 * pousse, .1 + .25 * v2); GD = vec4(2.35 + .5 * v2 + .22 * pousse, -.30 + .12 * b - .2 * v1, .85 - .6 * v2 - .35 * pousse, .1 + .2 * v1); tangage -= .15; }
      if (bras == 4.) { GD = vec4(2.55, -.12 - .38 * sin(t * 6.), .35, 0.); force = smoothstep(-.3, .1, sin(t * .45)); }
      if (bras == 5.) { GD = vec4(2.05 + .2 * sin(t * 3.4 + 1.), .05 - .25 * sin(t * 3.4), .6, -.55); }
      if (bras == 6.) { GD = vec4(.16, .02, 2.05, .42); }
      if (bras == 7.) { GD = vec4(.42, .02, 1.62, .55); GL = jambes == 1. ? L : vec4(.4, .02, 1.6, .75); tangage = .36; lacet *= .3; }
      if (bras == 8.) { GL = vec4(.35, .12, 1.85, .1); }
      if (bras == 9.) { GL = GD = vec4(-.42, .72, 1.45, 1.35); }
      if (bras == 10.) { GL = vec4(.42, .0, 1.5, 1.22); GD = vec4(.52, .0, 1.38, 1.12); }
      if (bras == 11.) { GL = GD = vec4(-.2, .2, .48, .35); }
      if (bras == 12.) { GD = vec4(.95 + .1 * sin(t * 3.1), .0, .75 + .15 * sin(t * 3.1), .3); GL = vec4(1.05, .0, .55, .35); }
      if (bras == 13.) { float b = max(0., sin(t * 5.)); GD = vec4(2.2 + .5 * b, -.08, 1.1 - .7 * b, .1); GL = vec4(.2, .15, 1.2, .3); force = smoothstep(-.3, .1, sin(t * .5)); }
      if (bras == 14.) { float b = sin(t * 4.2); GL = vec4(1.5 + 1.25 * b, -.1, .5, .1); GD = vec4(1.5 - 1.25 * b, -.1, .5, .1); vrille = .22 * sin(t * 4.2); tangage -= .08; } // danse, un bras après l'autre
      if (bras == 15.) { GD = vec4(1.75 + .04 * sin(t * .8), .02, .75, .3); GL = vec4(.3 + .2 * sin(t * 5.), .1, 1.6, .3); lacet *= .35; tangage = -.06; } // filme, téléphone levé
      if (jambes == 2.) {
        // la ola parcourt la tribune : chacun se lève quand le front passe à sa place
        float w = fract((uT * 15. - iAct.w) / 190.) * 190. / 24., o = w < 1. ? smoothstep(0., .34, w) * smoothstep(1., .62, w) * smoothstep(.12, .3, viv) : 0.;
        vec4 repos = vec4(.3, .1, .78, .2); float jeu = bras == 3. ? smoothstep(.1, .4, sin(t * .37)) : force, ec = .08 + .09 * fract(ph * 3.1);
        L = mix(repos, GL, jeu); D = mix(repos, GD, jeu); L = mix(L, vec4(2.9, -.22, .2, .1), o); D = mix(D, vec4(2.9, -.22, .2, .1), o);
        hg = mix(vec2(1.5, 1.42 + .25 * sin(ph * 9.)), vec2(.1, .15), o); hd = mix(vec2(1.5, 1.42 + .25 * sin(ph * 5.)), vec2(.1, .15), o); ch = vec2(hg.y - hg.x, hd.y - hd.x) * .9;
        monte = mix(-.92 + .098, -.5, o); avance = .16 * o; penche = mix(.1 + .1 * sin(ph * 4.) + .03 * sin(t * .7) + .06 * jeu, -.03, o); lacet = mix(.55 * sin(t * .33) + .2 * sin(t * .13 + ph), 0., o); tangage = mix(.06 + .05 * sin(t * .6), -.2, o);
      } else { L = mix(L, GL, force); D = mix(D, GD, force); monte -= .92 - max(max(portee(hg.x, hg.y, ch.x), portee(hd.x, hd.y, ch.y)), genouSol * (.42 * cos(hd.x) + .065)); }
      L.y += corp * .55; D.y += corp * .55;
      // appui sur une jambe : le bassin glisse de côté, le buste compense ; petits réajustements irréguliers
      float hanche = jambes == 2. ? 0. : jambes == 1. ? .022 * sin(iAct.w) * viv : .034 * appui, flanc = jambes == 2. ? .05 * sin(t * .29 + ph) : -hanche * 1.5; vrille += .05 * sin(t * .31 + ph * 3.) + .02 * sin(t * 1.17);
      L.z += .16 * fract(ph * 4.7); D.z += .16 * fract(ph * 8.3); L.x += .05 * sin(t * .83 + ph); D.x += .05 * sin(t * .71);
      float m = os.x, w = 1., y0 = p.y;
      if (m == 0.) { w = smoothstep(.93, 1.24, p.y); float g = smoothstep(.8, .95, p.y) * smoothstep(1.42, 1.2, p.y); p.x *= 1. + corp * g * (p.x > 0. ? 1.5 : .8); p.z *= 1. + corp * g; }
      else if (m == 1.) { vec3 c = vec3(-.012, 1.47, 0.); p = c + (p - c) * mix(1., iExt.z, os.y); tr(p.xy, n.xy, vec2(-.008, 1.5), -tangage * os.y); tr(p.zx, n.zx, vec2(0., -.01), lacet * os.y); }
      else if (m == 2.) plieBras(p, n, os.w > 0. ? D : L, os.w, os.y);
      else if (m == 3.) {
        bool d = os.w > 0.; vec2 q = d ? hd : hg; tr(p.xy, n.xy, vec2(0., .085), (d ? ch.y : ch.x) * os.z); tr(p.xy, n.xy, vec2(0., .5), -q.y * os.y); tr(p.xy, n.xy, vec2(0., .92), q.x);
        tr(p.yz, n.yz, vec2(.92, os.w), -sign(os.w) * (jambes == 2. ? .05 : .035)); w = 0.;
      } else if (m == 4.) { float k = smoothstep(-.1, .1, p.z), a = mix(hg.x, hd.x, k); float kn = mix(hg.y, hd.y, k); tr(p.xy, n.xy, vec2(0., .5), -kn * os.z * .6); tr(p.xy, n.xy, vec2(0., .92), a * os.y * (jambes == 2. ? 1. : .85)); w = 0.; }
      else {
        // objet tenu : reste vertical dans la main
        bool d = m == 5.; vec4 A = d ? D : L; float zj = d ? .17 : -.17; vec3 h = vec3(.004, .795, zj), nn = vec3(0.); plieBras(h, nn, A, zj, 1.);
        if (d && bras < 5. || d && bras > 7. && bras < 15.) p *= 0.;
        if (!d && bras == 8.) { h.y += .03; }
        if (d && bras == 5.) { float o = os.y; p.x += o * .11 * sin(uT * 8. - o * 6. + ph); p.y -= o * o * .06; float a = .75 * sin(t * 3.4); tr(p.yz, n.yz, vec2(0.), a + .15); tr(p.xy, n.xy, vec2(0.), -.3); }
        if (d && bras == 6.) { tr(p.xy, n.xy, vec2(0.), .24 + .02 * sin(t)); tr(p.yz, n.yz, vec2(0.), -.09); }
        if (d && bras == 7.) tr(p.xy, n.xy, vec2(0.), -.62);
        if (!d && bras != 8.) tr(p.xy, n.xy, vec2(0.), (jambes == 1. ? .16 * cos(iAct.w) * viv : .02 * sin(t)));
        p += h;
      }
      tr(p.yz, n.yz, vec2(.97, 0.), flanc * w); p.z += hanche * smoothstep(.05, .9, m == 3. ? p.y : 1.);
      tr(p.zx, n.zx, vec2(0.), vrille * w); tr(p.xy, n.xy, vec2(0., .97), -penche * w); p.y += monte; p.x += avance;
    }`;

  const temps = Decor.time, nuit = { value: 0 }, matieres = {};
  function matiere(pres) {
    if (matieres[pres]) return matieres[pres];
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .75, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.uniforms.uT = temps; s.uniforms.uNuit = nuit;
      s.vertexShader = 'varying vec4 vAux; varying vec3 vPos; varying float vMotif;\n' + SQUELETTE + '\n' + s.vertexShader
        .replace('#include <color_vertex>', `vAux = aux; vPos = position; vMotif = iExt.y; float te = aux.x;
          vColor = color * (te < .5 ? vec3(1.) : couleur(te < 1.5 ? iCol.x : te < 2.5 ? iCol.y : te < 3.5 ? iCol.z : te < 4.5 ? iCol.w : iExt.x));
          if (te > 1.5) vColor = mix(vColor, vec3(dot(vColor, vec3(.3, .6, .1))), .22) * (.84 + .3 * fract(iAct.y * 13.7)); // tissus lavés, moins criards
          vColor *= mix(.62, 1., smoothstep(.0, .55, position.y)) * mix(.8, 1., smoothstep(.02, .10, abs(position.z) + max(0., position.y - .95)));`)
        .replace('#include <beginnormal_vertex>', 'vec3 posA = position, objectNormal = normal; anime(posA, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = posA;');
      const relief = pres ? `#include <normal_fragment_maps>
        if (vAux.w > .5) { // froissé du tissu, en relief
          float h = froisse(vPos) * .0068; vec3 a = dFdx(-vViewPosition), b = dFdy(-vViewPosition), ca = cross(b, normal), cb = cross(normal, a); float det = dot(a, ca);
          vec3 g = sign(det) * (dFdx(h) * ca + dFdy(h) * cb); normal = normalize(abs(det) * normal - g);
        }` : '#include <normal_fragment_maps>';
      s.fragmentShader = `varying vec4 vAux; varying vec3 vPos; varying float vMotif; uniform float uNuit;
        float gr(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float bruit(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(gr(i), gr(i + vec3(1, 0, 0)), f.x), mix(gr(i + vec3(0, 1, 0)), gr(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(gr(i + vec3(0, 0, 1)), gr(i + vec3(1, 0, 1)), f.x), mix(gr(i + vec3(0, 1, 1)), gr(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        float froisse(vec3 p) { p.y += p.x * .5 + p.z * .3; return bruit(p * vec3(16., 26., 16.)) + .45 * bruit(p * vec3(34., 60., 34.)); }\n` + s.fragmentShader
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
          float bord = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.); // liseré : lumière de la ville la nuit, duvet du tissu le jour
          totalEmissiveRadiance += diffuseColor.rgb * (max(0., vAux.z) + (vAux.x > .5 && vAux.x < 1.5 ? vec3(.07, .025, .015) : vec3(0.)) + uNuit * .05) + bord * mix(diffuseColor.rgb * .12, vec3(.075, .035, .12), uNuit);`);
    };
    m.customProgramCacheKey = () => 'gens' + pres; return matieres[pres] = m;
  }
  // Silhouette qui ne sert qu'à porter l'ombre des personnages proches : une forme simple au lieu du modèle complet
  function matiereOmbre() {
    if (matieres.o) return matieres.o; const vu = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), prof = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    for (const m of [vu, prof]) { m.onBeforeCompile = s => { s.uniforms.uT = temps; s.vertexShader = SQUELETTE + '\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, nOmbre = vec3(0.); anime(transformed, nOmbre);'); }; m.customProgramCacheKey = () => 'gensOmbre'; }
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
  // Qui peut jouer quel rôle, selon le lieu ; puis gestes possibles [jambes, bras]
  const ROLES = {
    stade: { assis: ['gradin1', 'gradin2', 'gradin3', 'gradin4', 'gradin5', 'gradin6', 'gradin7'], debout: ['fan', 'gradin1', 'gradin3', 'gradin7', 'gradin2'], passant: ['gradin5', 'gradin3', 'gradin6', 'gradin4', 'gradin1', 'gradin7', 'gradin2', 'fan'] },
    tokyo: { assis: ['bomber', 'cuir', 'hiver', 'chignon', 'lyceen', 'plissee'], debout: ['bomber', 'cuir', 'hiver', 'chignon'], passant: ['bureau', 'trench', 'lyceen', 'bomber', 'plissee', 'hiver', 'cire', 'cuir', 'pardessus', 'chignon'], serveur: ['cuisine'] },
    touge: { assis: ['bomber', 'chignon', 'hiver', 'cuir'], debout: ['bomber', 'cuir', 'hiver', 'chignon'], passant: ['bomber', 'cuir', 'hiver', 'chignon', 'lyceen'], serveur: ['cuisine'] },
  };
  ROLES.canyon = { assis: ['gradin1', 'cowboy', 'desert', 'ranch', 'gradin5', 'cowgirl'], debout: ['cowboy', 'fan', 'desert', 'ranch', 'filme', 'cowgirl', 'routard', 'gradin1'], passant: ['ranch', 'cowgirl', 'routard', 'cowboy', 'gradin5', 'desert'] };
  // boue : public de rallye sous la pluie, cirés, bottes et parapluies
  VETEMENTS.boue = { haut: ['#e0b21e', '#d8642a', '#2f6a4a', '#3a6f96', '#b5382c', '#5a6b3a', '#26323e', '#e8dcc0', '#7a4a2c', '#4a3f5e'], bas: ['#2f3a48', '#3f4a38', '#23262c', '#5a4a36', '#4a5666'], acc: ['#d8321f', '#f1c21b', '#1f7a48', '#e8e2d2', '#1c62b5', '#23272e'] };
  ROLES.boue = { assis: ['cire', 'hiver', 'bomber', 'gradin1', 'chignon'], debout: ['cire', 'fan', 'hiver', 'pardessus', 'bomber', 'trench', 'filme', 'chignon', 'cire'], passant: ['pardessus', 'trench', 'cire', 'hiver', 'bureau', 'bomber', 'plissee'], serveur: ['serveur'] };
  // Foule de l'arrivée : ceux qui filment, dansent, sautent et agitent des drapeaux
  const FETE = { stade: ['fan', 'filme', 'gradin1', 'gradin3', 'gradin7', 'gradin2', 'fan'], tokyo: ['fan', 'lyceen', 'bomber', 'chignon', 'filme', 'hiver', 'fan', 'cuir'], touge: ['fan', 'bomber', 'chignon', 'filme', 'cuir', 'hiver'], canyon: ['cowboy', 'fan', 'filme', 'desert', 'cowgirl', 'ranch', 'fan', 'routard'], boue: ['cire', 'fan', 'filme', 'hiver', 'fan', 'cire', 'bomber', 'chignon'] }, VIFS = [3, 14, 13, 15, 3, 2, 14, 4];
  const SEULS = { mecano: ['mecano'], commissaire: ['commissaire'], serveur: ['serveur'] };
  const GESTES = { assis: [1, 2, 2, 3, 1, 10, 13, 4], debout: [3, 3, 13, 4, 2, 5], passant: [0, 11, 9, 10, 7], mecano: [12, 9, 10, 0, 11], commissaire: [5], serveur: [8] };

  // En ville on attend, au col on encourage un peu
  const CALMES = { tokyo: [0, 11, 10, 7, 9, 7], touge: [0, 11, 10, 9, 4, 13, 3, 7], canyon: [3, 13, 4, 2, 15, 9, 14], boue: [3, 13, 4, 2, 11, 15, 14, 9] };

  function* foule(ctx) {
    const { T, HW, S, r, grp, clear, libre, level, cameras, tick, th } = ctx, choix = L => L[Math.floor(r() * L.length)], V = VETEMENTS[th];
    if (!S.people.length) return; nuit.value = ctx.TH.night ? 1 : 0;
    const code = hex => typeof hex === 'number' ? hex : new THREE.Color(hex).getHex(), teinte = (hex, d = .07) => { const c = new THREE.Color(hex); c.offsetHSL((r() - .5) * .03, (r() - .5) * .1, (r() - .5) * d); return c.getHex(); };
    const tourne = {}; // chaque modèle passe à son tour pour éviter les jumeaux voisins
    // Autour de la ligne d'arrivée, les gens debout font la fête (ou partout où le décor demande fete: 1)
    const arr = T.open ? T.fin : 0, ax = T.X[arr], ay = T.Y[arr];
    for (const q of S.people) if (q.kind === 'debout' && q.fete === undefined && (q.x - ax) ** 2 + (q.y - ay) ** 2 < 55 * 55) q.fete = 1;
    const P = S.people.map(q => habille({ ...q, kind: GESTES[q.kind] ? q.kind : 'passant' }));

    function habille(q) {
      const k = q.kind, roles = q.fete ? FETE[th] : ROLES[th][k] || SEULS[k]; let i = tourne[k] = (tourne[k] ?? -1) + 1 + (r() < .4 ? 1 : 0); if (r() < .15) i = Math.floor(r() * roles.length);
      q.nom = roles[i % roles.length]; const t = MODELES[q.nom], acc = t.acc || [], assis = k === 'assis', enfant = th === 'stade' && (assis || k === 'debout') && !t.barbe && r() < .11;
      let bras = choix(q.fete ? VIFS : k === 'debout' ? CALMES[th] || GESTES.debout : GESTES[k]); if (k === 'debout' && acc.includes('drapeau')) bras = r() < .75 ? 5 : 3; else if (bras === 5 && !acc.includes('drapeau')) bras = 3; if (q.fete && acc.includes('telephone') && r() < .6) bras = 15; if ((bras === 7 || bras === 15) && !acc.includes('telephone')) bras = q.fete ? 14 : 11;
      if (k === 'passant' && acc.includes('parapluie')) bras = 6; if (acc.includes('mallette') && bras !== 6 && !assis || acc.includes('cabas') && /^(3|9|10|11|13|14)$/.test(bras)) bras = 0;
      q.jambes = assis ? ASSIS : k === 'debout' && (bras === 3 || bras === 13 || bras === 14) && r() < .6 ? SAUTE : k === 'mecano' && bras === 12 && r() < .5 ? ACCROUPI : AU_REPOS; q.bras = bras;
      const asie = th !== 'stade' && th !== 'canyon' && th !== 'boue', peau = PEAUX[Math.floor(Math.pow(r(), asie ? 2.6 : 1.35) * PEAUX.length)], sombre = PEAUX.indexOf(peau) > 3; let hautC = q.c ? q.c.clone().convertLinearToSRGB().getHex() : teinte(choix(V.haut)), bas = teinte(choix(V.bas)), ac = teinte(choix(V.acc), .04), motif = 0;
      if (/tshirt|polo|sweat|debardeur/.test(t.haut) && r() < .36) motif = 1 + Math.floor(r() * 4); if (t.f && motif === 4) motif = 1;
      if (q.nom === 'bureau') { hautC = teinte(choix(['#1d222c', '#2a2f3a', '#33353b', '#27303f'])); bas = hautC; } if (q.nom === 'trench') hautC = teinte(choix(['#b79a6e', '#8d7a63', '#7d2f35', '#c9c0b2', '#2f3b46'])); if (q.nom === 'cire') hautC = teinte(choix(['#e0b21e', '#d06a24', '#2c6b8a', '#4d7a4a'])); if (q.nom === 'pardessus') hautC = teinte(choix(['#2a2c31', '#4a3f36', '#3a4350'])); if (q.nom === 'cuir') hautC = teinte(choix(['#17171a', '#3a1c18', '#5a2a22'])); if (q.nom === 'cowgirl') hautC = teinte(choix(['#8a5a34', '#5a3420', '#b98a5c'])); if (q.nom === 'cowboy') hautC = teinte(choix(['#4a2f1e', '#6b4a2e', '#2a2320', '#7a3a26'])); if (th === 'canyon' && t.tete === 'stetson') ac = teinte(choix(['#8a6238', '#d9c39a', '#3a2a1e', '#e8dcc2', '#b98b52']));
      if (k === 'commissaire') { hautC = code('#f0641a'); ac = choix([code('#f4c81a'), code('#f0641a'), code('#2f9a4a')]); } if (k === 'mecano') { if (!q.c) hautC = choix(['#c8321f', '#1f5fae', '#e8e8e4', '#23272e', '#e0a81c'].map(code)); ac = choix(['#f2f2ee', '#d8321f', '#20242b', '#f0c21c'].map(code)); if (ac === hautC) ac = code('#8d949c'); } if (q.nom === 'serveur') { hautC = code('#1b1d23'); bas = code('#17181c'); } if (q.nom === 'cuisine') { hautC = choix(['#24467e', '#a32a24', '#2a2c34'].map(code)); ac = code('#ece8df'); bas = code('#1c1d22'); }
      const cheveux = choix(sombre ? CHEVEUX.slice(0, 2) : asie ? r() < .8 ? CHEVEUX.slice(0, 3) : CHEVEUX : CHEVEUX);
      q.taille = (enfant ? .7 + r() * .1 : t.f ? .92 + r() * .07 : .97 + r() * .08) * (q.s || 1); q.ext = [ac, motif, enfant ? 1.2 : .99 + r() * .05, enfant ? 0 : Math.pow(r(), 3) * .24 - .02];
      q.col = [teinte(peau, .03), hautC, bas, teinte(cheveux, .03)]; q.phase = r() * 90; q.vif = r(); q.ola = -(q.x * Math.sin(q.h || 0) - q.y * Math.cos(q.h || 0)); return q;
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
        Object.assign(q, { off: essai.off, s: s0, a, b, sens, tour: sens > 0 ? 0 : PI, v: (1.02 + r() * .45) * q.taille, pas: r() * TAU, allure: 1, jambes: MARCHE, couloir: cote * c }); if (![0, 6, 7].includes(q.bras)) q.bras = 0; if (q.bras === 7 && r() < .6) q.bras = 0; place(q, q.s); q.h = q.cap + q.tour; promeneurs.push(q); return;
      }
    }
    // la place réservée par quelqu'un qui part se promener redevient libre
    const partent = th === 'tokyo' ? P.filter(q => q.kind === 'passant' && !(q.z > .5) && r() < .85) : [], partants = partent.map(q => [q.x, q.y]); partent.forEach(promene);
    // d'autres promeneurs, répartis tout le long de la rue
    if (Decor.souffle()) yield; if (th === 'tokyo') for (let k = 0, n = 0; k < 400 && promeneurs.length < 90; k++) {
      const s = (k * 61.8) % (T.open ? plan.fin : T.N), i = Math.floor(s), c = r() < .5 ? 1 : -1, o = c * (HW + 5.9), x = T.X[i] - T.TY[i] * o, y = T.Y[i] + T.TX[i] * o; if (promeneurs.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 5)) continue;
      n = promeneurs.length; const q = habille({ x, y, z: 0, h: 0, kind: 'passant' }); promene(q); if (promeneurs.length > n) P.push(q);
    }

    /* Dessin : un maillage proche et un lointain par modèle, plus une silhouette d'ombre commune */
    if (Decor.souffle()) yield; const MAX_PRES = th === 'tokyo' ? 18 : 40, noms = [...new Set(P.map(q => q.nom))], nombre = {}; for (const q of P) nombre[q.nom] = (nombre[q.nom] || 0) + 1;
    // À Tokyo, les silhouettes lointaines se partagent quatre modèles, les plus portés : autant d'appels de dessin en moins
    const types = th === 'tokyo' ? noms.slice().sort((a, b) => nombre[b] - nombre[a]).slice(0, 4) : noms, deLoin = {}, nLoin = {}; noms.forEach((n, i) => { deLoin[n] = types.includes(n) ? n : types[i % types.length]; }); for (const n of noms) nLoin[deLoin[n]] = (nLoin[deLoin[n]] || 0) + nombre[n];
    const maillage = (g, m, n) => {
      const G = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'os', 'aux']) G.setAttribute(k, g[k]); G.setIndex(g.index); const a = {}; for (const k of ['iCol', 'iAct', 'iExt']) { a[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); G.setAttribute(k, a[k]); }
      const q = new THREE.InstancedMesh(G, m, n); q.count = 0; q.visible = false; q.frustumCulled = false; q.receiveShadow = true; a.iAct.setUsage(THREE.DynamicDrawUsage); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(q); return { q, ...a, ids: [], sale: false };
    };
    const pres = {}, loin = {}; for (const n of noms) { if (Decor.souffle()) yield; pres[n] = maillage(modele(n, 1), matiere(1), Math.min(MAX_PRES, nombre[n])); } if (Decor.souffle()) yield; for (const n of types) { loin[n] = maillage(modele(n, 0), matiere(0), nLoin[n]); loin[n].q.userData.loin = 20; }
    const om = matiereOmbre(), ombre = maillage(modele('gradin1', 0), om.vu, Math.min(MAX_PRES, P.length)); ombre.q.customDepthMaterial = om.prof; ombre.q.castShadow = true; ombre.q.receiveShadow = false;

    const matrice = (B, i, q) => { const c = Math.cos(q.h || 0) * q.taille, s = Math.sin(q.h || 0) * q.taille; B.q.instanceMatrix.array.set([c, 0, -s, 0, 0, q.taille, 0, 0, s, 0, c, 0, q.x, q.z || 0, -q.y, 1], i * 16); B.iAct.array.set([geste(q.jambes, q.bras), q.phase, q.jambes === MARCHE ? q.allure : q.vif, q.jambes === MARCHE ? q.pas : q.ola], i * 4); };
    const remplit = (B, ids) => { B.ids = ids; ids.forEach((id, i) => { const q = P[id]; matrice(B, i, q); B.iCol.array.set(q.col, i * 4); B.iExt.array.set(q.ext, i * 4); }); B.q.count = ids.length; B.q.visible = ids.length > 0; for (const a of [B.q.instanceMatrix, B.iAct, B.iCol, B.iExt]) a.needsUpdate = true; };
    let prochain = 0, signature = '';
    function trie() {
      const lv = level(), cap = Math.floor(MAX_PRES * [0, .15, .7, 1][lv]), D = [0, 16, 48, 70][lv], fin = [24, 40, 1e9, 1e9][lv], garde = Math.floor(P.length * [.35, .6, 1, 1][lv]), cams = cameras(), L = [];
      if (cap) for (let i = 0; i < garde; i++) { const q = P[i]; let d = 1e9; for (const c of cams) d = Math.min(d, Math.hypot(c.x - q.x, -c.z - q.y)); if (d < D) L.push([d - (q.pres ? 1.5 : 0), i]); }
      L.sort((a, b) => a[0] - b[0]); L.length = Math.min(L.length, cap); const gros = new Set(L.map(q => q[1])), sig = lv + ':' + ctx.cap() + cams.map(c => `${c.x / 5 | 0},${c.z / 5 | 0}`).join() + ':' + [...gros].sort((a, b) => a - b).join(); if (sig === signature) return; signature = sig;
      const A = {}, B = {}; for (const n of noms) { A[n] = []; B[n] = []; } for (let i = 0; i < garde; i++) { P[i].pres = gros.has(i); if (ctx.vu(P[i].x, P[i].y, 4) && (lv > 1 || cams.some(c => Math.hypot(c.x - P[i].x, -c.z - P[i].y) < fin * Math.max(.6, ctx.finesse()) / (.25 + .75 * (i * .618034 % 1))))) gros.has(i) ? A[P[i].nom].push(i) : B[deLoin[P[i].nom]].push(i); } for (const n of noms) remplit(pres[n], A[n]); for (const n of types) remplit(loin[n], B[n]); remplit(ombre, [...gros]);
    }
    const mobiles = [...Object.values(pres), ...Object.values(loin), ombre];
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
    tick((t, dt) => { if (promeneurs.length) avance(Math.min(dt, .1)); if (t > prochain || t < prochain - 1) { prochain = t + .15; espace(); trie(); } });
    trie(); if (Decor.souffle()) yield; if (World.log) window.gensEssai = P; if (World.log) console.warn('gens :', P.length, 'personnes,', promeneurs.length, 'promeneurs sur', partent.length, promeneurs.length ? 'tronçon moyen ' + (promeneurs.reduce((s, q) => s + q.b - q.a, 0) / promeneurs.length | 0) + ' m,' : '', noms.map(n => n + ' ' + modele(n, 1).triangles + '/' + modele(n, 0).triangles).join(', '));
  }
  for (const th of ['stade', 'tokyo', 'touge', 'canyon', 'boue']) Decor.part(th, 'gens', 90, foule);
})();
