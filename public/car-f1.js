/* Voiture « stade » détaillée : monoplace de course entièrement générée par le code.
   Cars.hd.stade = () => ({ body, wheel, hub, steer, at, r, l, eye, pipes }), voir build() dans world.js.
   Repère : avant = +x, haut = +y, droite = +z. Unités : mètres. */
(() => {
  const PI = Math.PI, sin = Math.sin, cos = Math.cos, abs = Math.abs, hyp = Math.hypot;
  const mix = (a, b, t) => a + (b - a) * t;
  const borne = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const doux = (a, b, x) => { x = borne((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const serie = (n, f) => Array.from({ length: n }, (_, i) => f(i));

  /* ================= 1. Maillages : { p: [x, y, z...], t: [a, b, c...] } ================= */

  // Peau tendue entre des rangées de points ; `ferme` : chaque rangée est une boucle ; bouts : [début, fin] bouchés
  const souffle = () => typeof Decor !== 'undefined' && Decor.souffle(); // chargement souple : la page reprend la main entre deux pièces
  function peau(rangs, ferme, bouts = [0, 0]) {
    const p = [], t = [], n = rangs[0].length, m = ferme ? n : n - 1;
    for (const r of rangs) for (const q of r) p.push(q[0], q[1], q[2]);
    for (let i = 0; i < rangs.length - 1; i++) for (let k = 0; k < m; k++) {
      const a = i * n + k, b = i * n + (k + 1) % n, c = a + n, d = b + n; t.push(a, b, d, a, d, c);
    }
    [[0, 0], [rangs.length - 1, 1]].forEach(([i, fin]) => {
      if (!bouts[fin]) return;
      const c = p.length / 3, m = [0, 0, 0]; for (const q of rangs[i]) for (let k = 0; k < 3; k++) m[k] += q[k] / n; p.push(...m);
      for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + (k + 1) % n; fin ? t.push(c, a, b) : t.push(c, b, a); }
    });
    return { p, t };
  }
  const depuis = g => { // géométrie three -> maillage
    const a = g.attributes.position.array, p = Array.from(a);
    return { p, t: g.index ? Array.from(g.index.array) : serie(p.length / 3, i => i) };
  };
  const union = L => { const p = [], t = []; for (const m of L) { const o = p.length / 3; for (const v of m.p) p.push(v); for (const i of m.t) t.push(i + o); } return { p, t }; };
  const bouge = (m, f) => { const p = new Array(m.p.length); for (let i = 0; i < p.length; i += 3) { const q = f(m.p[i], m.p[i + 1], m.p[i + 2]); p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2]; } return { p, t: m.t }; };
  const pose = (m, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
    const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)), e = M.elements;
    return bouge(m, (a, b, c) => [e[0] * a + e[4] * b + e[8] * c + e[12], e[1] * a + e[5] * b + e[9] * c + e[13], e[2] * a + e[6] * b + e[10] * c + e[14]]);
  };
  const miroir = m => bouge(m, (x, y, z) => [x, y, -z]);
  const paire = m => [m, miroir(m)];

  // Interpolation douce d'une liste de n-uplets, répartie selon la distance parcourue ; renvoie f(t), t de 0 à 1
  function guide(S) {
    const d = [0]; for (let i = 1; i < S.length; i++) d.push(d[i - 1] + Math.max(.004, hyp(...S[i].slice(0, 5).map((v, k) => v - S[i - 1][k]))));
    const L = d[d.length - 1], n = S.length, pente = (i, k) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); return (S[b][k] - S[a][k]) / (d[b] - d[a]); };
    return t => {
      const s = borne(t) * L; let i = 1; while (i < n - 1 && s > d[i]) i++;
      const h = d[i] - d[i - 1], u = (s - d[i - 1]) / h, u2 = u * u, u3 = u2 * u;
      return S[i].map((v, k) => S[i - 1][k] * (2 * u3 - 3 * u2 + 1) + pente(i - 1, k) * h * (u3 - 2 * u2 + u) + v * (3 * u2 - 2 * u3) + pente(i, k) * h * (u3 - u2));
    };
  }
  // Surface à sections arrondies [x, y, z, demi-largeur, demi-hauteur, carré, inclinaison] : renvoie f(t, angle)
  function volume(S, def) {
    const G = guide(S.map(s => [...s, 0].slice(0, 7)));
    return (t, a) => {
      const [x, y, z, w, h, e, inc] = G(t), c = cos(a), s = sin(a), u = Math.sign(c) * abs(c) ** (2 / e), v = Math.sign(s) * abs(s) ** (2 / e);
      const q = [x + inc * h * v, y + h * v, z + w * u]; return def ? def(q, u, v, x) : q;
    };
  }
  const tendre = (f, nt, na, bouts, t0 = 0, t1 = 1) => peau(serie(nt + 1, i => serie(na, k => f(mix(t0, t1, i / nt), k / na * PI * 2))), true, bouts);
  const fuseau = (S, nt = 20, na = 24, bouts = [1, 1], def) => tendre(volume(S, def), nt, na, bouts);

  // Tôle épaisse suivant une surface f(u, v) ; e = épaisseur
  function tole(f, nu, nv, e) {
    const P = serie(nu + 1, i => serie(nv + 1, k => f(i / nu, k / nv))), A = [], B = [];
    for (let i = 0; i <= nu; i++) { A.push([]); B.push([]); for (let k = 0; k <= nv; k++) {
      const a = P[Math.max(0, i - 1)][k], b = P[Math.min(nu, i + 1)][k], c = P[i][Math.max(0, k - 1)], d = P[i][Math.min(nv, k + 1)], q = P[i][k];
      const U = b.map((v, j) => v - a[j]), W = d.map((v, j) => v - c[j]), n = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]], l = (hyp(...n) || 1) * 2 / e;
      A[i].push(q.map((v, j) => v + n[j] / l)); B[i].push(q.map((v, j) => v - n[j] / l));
    } }
    return peau(A.map((r, i) => [...r, ...B[i].slice().reverse()]), true, [0, 0]).p.length ? union([peau(A.map((r, i) => [...r, ...B[i].slice().reverse()]), true), bord(A[0], B[0], 0), bord(A[nu], B[nu], 1)]) : null;
  }
  const bord = (a, b, fin) => { const m = peau([a, b]); if (!fin) for (let i = 0; i < m.t.length; i += 3) [m.t[i], m.t[i + 1]] = [m.t[i + 1], m.t[i]]; return m; };
  // Tôle plane découpée (contour et trous dans le plan x, y), épaisseur e centrée en z = 0
  function decoupe(pts, e, trous = [], bis = .003) {
    const S = Cars.poly(pts); for (const q of trous) S.holes.push(new THREE.Path(q.map(v => new THREE.Vector2(...v))));
    return depuis(new THREE.ExtrudeGeometry(S, { depth: e - bis * 2, bevelEnabled: bis > 0, bevelSize: bis, bevelThickness: bis, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -e / 2 + bis));
  }
  // Tube le long d'un chemin lissé ; r : rayon ou [rayon dans le plan horizontal, rayon vertical]
  function tube(pts, r, { n = 16, seg = 10, ferme = 0, bouts = [1, 1] } = {}) {
    const G = guide(ferme ? [...pts, pts[0]] : pts), [ra, rb] = Array.isArray(r) ? r : [r, r], R = []; let avant = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, c = G(t), a = G(ferme ? (t - .01 + 1) % 1 : Math.max(0, t - .01)), b = G(ferme ? (t + .01) % 1 : Math.min(1, t + .01));
      const T = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), H = new THREE.Vector3(0, 1, 0); if (abs(T.y) > .97) H.set(1, 0, 0);
      const N = avant ? avant.clone().addScaledVector(T, -avant.dot(T)).normalize() : T.clone().cross(H).normalize(); avant = N; const B = N.clone().cross(T); R.push(serie(seg, k => { const q = k / seg * PI * 2, u = cos(q) * ra, v = sin(q) * rb; return [c[0] + N.x * u + B.x * v, c[1] + N.y * u + B.y * v, c[2] + N.z * u + B.z * v]; }));
    }
    return peau(R, true, ferme ? [0, 0] : bouts);
  }
  // Bras de suspension profilé (goutte d'eau, corde dans le sens de la marche)
  function bras(a, b, corde = .05, ep = .013) {
    const D = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), X = new THREE.Vector3(1, 0, 0).addScaledVector(D, -D.x).normalize(), Y = D.clone().cross(X), P = [[.5, 0], [.42, .65], [.15, 1], [-.2, .7], [-.5, .06]], prof = [...P, ...P.slice(1).reverse().map(q => [q[0], -q[1]])];
    return peau(serie(5, i => { const t = [0, .14, .5, .86, 1][i], k = 1 + .5 * (doux(.14, 0, t) + doux(.86, 1, t)), c = [0, 1, 2].map(j => mix(a[j], b[j], t)); return prof.map(([u, v]) => { u *= corde * (2 - k * .9); v *= ep * k; return [c[0] + X.x * u + Y.x * v, c[1] + X.y * u + Y.y * v, c[2] + X.z * u + Y.z * v]; }); }), true, [1, 1]);
  }
  // Élément d'aile : f(z) -> { x, y (bord d'attaque), c (corde), a (angle), m (cambrure), e (épaisseur) }
  function aile(f, z0, z1, nz = 14, np = 10) {
    return peau(serie(nz + 1, i => {
      const z = mix(z0, z1, i / nz), { x, y, c, a, m = .1, e = .1 } = f(z), H = [], B = [];
      for (let k = 0; k <= np; k++) { const t = (k / np) ** 1.6, ca = -m * c * 4 * t * (1 - t), h = c * e * (2.2 * Math.sqrt(t) - 1.7 * t - .5 * t * t) * .62 + .0015; H.push([t * c, ca + h]); if (k) B.unshift([t * c, ca - h * .75]); }
      return [...H, ...B].map(([u, v]) => [x - u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a) * 1, z]);
    }), true, [1, 1]);
  }
  const boite = (l, h, w, x = 0, y = 0, z = 0) => depuis(new THREE.BoxGeometry(l, h, w).translate(x, y, z));
  const pave = (l, h, w, x = 0, y = 0, z = 0, b = .004) => { const s = (k, d) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, c]) => { const Y = a * (h / 2 - d), Z = c * (w / 2 - d); return a * c > 0 ? [[k, y + Y, z + Z - c * b], [k, y + Y - a * b, z + Z]].map((q, i, A) => q) : [[k, y + Y - a * b, z + Z], [k, y + Y, z + Z - c * b]]; }); return peau([s(x - l / 2, b), s(x - l / 2 + b, 0), s(x + l / 2 - b, 0), s(x + l / 2, b)], true, [1, 1]); };
  // Révolution autour de l'axe z (roues) ou x : profil [[rayon, position]]
  const tour = (P, seg = 32, a0 = 0, a1 = PI * 2) => { const plein = a1 - a0 > 6.28, n = plein ? seg : seg + 1; return peau(P.map(([r, z]) => serie(n, k => { const a = mix(a0, a1, k / seg); return [cos(a) * r, sin(a) * r, z]; })), plein); };
  const disque = (r, e, x, y, z, seg = 12) => pose(tour([[0, -e / 2], [r * .9, -e / 2], [r, -e * .3], [r, e * .3], [r * .9, e / 2], [0, e / 2]], seg), x, y, z);
  const versX = m => bouge(m, (x, y, z) => [z, y, -x]), versY = m => bouge(m, (x, y, z) => [x, z, -y]);
  const VIS = union([tour([[0, .004], [.0045, .0035], [.0065, 0]], 6)]);
  const vis = (x, y, z, dir, s = 1) => pose(dir === 'y' ? versY(VIS) : dir === 'x' ? versX(VIS) : dir === '-x' ? bouge(versX(VIS), (a, b, c) => [-a, b, -c]) : VIS, x, y, z, 0, 0, 0, s);
  const boule = (a, b, c, x, y, z, n = 14) => depuis(new THREE.SphereGeometry(1, n, Math.round(n * .7)).scale(a, b, c).translate(x, y, z));

  /* ================= 2. Lot : assemble des pièces de styles différents en une géométrie indexée =================
     style : { c, lim ([4] ou fonction : volet mobile, cadrans, voir garage.js), tint (1 peinture, 2 jante, 3 accent, 4 disque, 6 pneu), rough, metal, em, decor, fibre, vif (seuil d'arête), dedans, ton: (x, y, z) => ombre peinte 0..1 } */
  class Lot {
    constructor() { this.P = []; this.N = []; this.C = []; this.A = []; this.F = []; this.K = []; this.I = []; this.sortes = new Map(); }
    pose(m, st = {}) { for (const q of Array.isArray(m) ? m : [m]) this.un(q, st); return this; }
    un({ p, t }, st) {
      const nv = p.length / 3, id = new Int32Array(nv), W = [], vu = new Map(); let n = 0;
      for (let i = 0; i < nv; i++) { const k = (Math.round(p[i * 3] * 4000) + 32768) * 4294967296 + (Math.round(p[i * 3 + 1] * 4000) + 32768) * 65536 + Math.round(p[i * 3 + 2] * 4000) + 32768; let j = vu.get(k); if (j === undefined) { j = n++; vu.set(k, j); W.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } id[i] = j; }
      const T = []; for (let i = 0; i < t.length; i += 3) { const a = id[t[i]], b = id[t[i + 1]], c = id[t[i + 2]]; if (a !== b && b !== c && a !== c) T.push(a, b, c); }
      // orientation : vers l'extérieur du volume (ou l'intérieur avec dedans)
      let gx = 0, gy = 0, gz = 0, vol = 0; for (let i = 0; i < n; i++) { gx += W[i * 3] / n; gy += W[i * 3 + 1] / n; gz += W[i * 3 + 2] / n; }
      const nf = T.length / 3, fn = new Float32Array(nf * 3), un = new Float32Array(nf * 3), tete = new Int32Array(n).fill(-1), suite = new Int32Array(T.length);
      for (let f = 0; f < nf; f++) {
        const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, ux = W[b] - W[a], uy = W[b + 1] - W[a + 1], uz = W[b + 2] - W[a + 2], vx = W[c] - W[a], vy = W[c + 1] - W[a + 1], vz = W[c + 2] - W[a + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1; const o = f * 3; fn[o] = x; fn[o + 1] = y; fn[o + 2] = z; un[o] = x / l; un[o + 1] = y / l; un[o + 2] = z / l; vol += x * (W[a] - gx) + y * (W[a + 1] - gy) + z * (W[a + 2] - gz);
        for (let k = 0; k < 3; k++) { const v = T[f * 3 + k]; suite[f * 3 + k] = tete[v]; tete[v] = f * 3 + k; }
      }
      const s = (vol < 0 ? -1 : 1) * (st.dedans ? -1 : 1), vif = st.vif ?? .6, col = new THREE.Color(st.c || '#ffffff').convertSRGBToLinear(), aux = [st.decor || st.em || 0, st.tint || 0, st.rough ?? .5, st.metal || 0], sorties = new Array(n);
      for (let f = 0; f < nf; f++) { const id3 = [0, 0, 0]; for (let k = 0; k < 3; k++) {
        const v = T[f * 3 + k]; let x = 0, y = 0, z = 0; const a = un[f * 3], b = un[f * 3 + 1], c = un[f * 3 + 2];
        for (let e = tete[v]; e >= 0; e = suite[e]) { const g = (e / 3 | 0) * 3; if (un[g] * a + un[g + 1] * b + un[g + 2] * c > vif) { x += fn[g]; y += fn[g + 1]; z += fn[g + 2]; } }
        const l = s / (Math.sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l; let j = -1;
        for (const o of sorties[v] || (sorties[v] = [])) if (this.N[o * 3] * x + this.N[o * 3 + 1] * y + this.N[o * 3 + 2] * z > .999) { j = o; break; }
        if (j < 0) { j = this.P.length / 3; sorties[v].push(j); const X = W[v * 3], Y = W[v * 3 + 1], Z = W[v * 3 + 2], o = st.ton ? st.ton(X, Y, Z) : 1; this.P.push(X, Y, Z); this.N.push(x, y, z); this.C.push(col.r * o, col.g * o, col.b * o); this.A.push(aux[0], aux[1], aux[2], aux[3]); this.F.push(st.fibre || 0); this.K.push(...(typeof st.lim === 'function' ? st.lim(X, Y, Z) : st.lim || [0, 0, 0, 0])); }
        id3[k] = j;
      } s > 0 ? this.I.push(id3[0], id3[1], id3[2]) : this.I.push(id3[0], id3[2], id3[1]); }
    }
    fin() {
      const g = new THREE.BufferGeometry(), n = this.P.length / 3, set = (k, a, d) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, d));
      set('position', this.P, 3); set('normal', this.N, 3); set('color', this.C, 3); set('aux', this.A, 4); set('fibre', this.F, 1); set('lim', this.K, 4); set('wind', new Float32Array(n), 1); g.setIndex(this.I); return g;
    }
  }

  /* ================= 3. Vernis : peinture du joueur, livrée, carbone tressé, visière et miroirs en une matière ================= */
  const PXM = 390, TAILLE = 2048; // pixels par mètre de la planche de décoration
  // Planche : rouge = blanc, vert = noir, bleu = teinte foncée. Lignes : flanc droit, flanc gauche, dessus, numéros.
  function* planche() {
    const c = document.createElement('canvas'); c.width = c.height = TAILLE; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, TAILLE, TAILLE); g.globalCompositeOperation = 'source-over';
    const BLANC = '#f00', NOIR = '#0f0', FONCE = '#00f', POLICE = '"Arial Black","Saira Condensed",Impact,"DejaVu Sans",sans-serif';
    if (souffle()) yield; const forme = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
    const trait = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w * PXM; g.lineJoin = 'round'; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); };
    if (souffle()) yield; for (const [ligne, s] of [[0, 1], [1, -1]]) {
      if (souffle()) yield; const q = ([x, y]) => [TAILLE / 2 + s * x * PXM, 500 + ligne * 512 - y * PXM], F = (P, col) => forme(P.map(q), col), L = (P, w = .004, col = '#bb0') => trait(P.map(q), w, col);
      const mot = (x, y, h, t, col, inc = 0) => { g.save(); g.beginPath(); g.rect(0, ligne * 512, TAILLE, 512); g.clip(); g.translate(...q([x, y])); g.rotate(-inc * s); g.font = `italic 900 ${h * PXM}px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, 0, 0); g.restore(); };
      // pontons : bande sombre, éclair blanc, filet
      if (souffle()) yield; F([[.75, .0], [.75, .42], [.1, .4], [-.9, .3], [-2.1, .33], [-2.1, 0]], FONCE); F([[.68, .425], [.1, .405], [-.9, .305], [-2.0, .335], [-2.0, .36], [-.9, .335], [.1, .445], [.68, .465]], BLANC);
      F([[-1.02, .62], [-1.3, .62], [-1.62, 1.3], [-1.34, 1.3]], FONCE); F([[-1.34, .62], [-1.42, .62], [-1.74, 1.3], [-1.66, 1.3]], BLANC); if (souffle()) yield; F([[-1.46, .62], [-1.49, .62], [-1.81, 1.3], [-1.78, 1.3]], BLANC);
      mot(-.17, .518, .092, 'GHOSTLINE', BLANC, .02);
      // nez : flèche blanche et filet noir
      F([[2.6, .3], [2.6, .37], [1.2, .52], [.72, .54], [.72, .5], [1.2, .47]], BLANC); F([[2.6, .285], [2.6, .293], [1.2, .46], [.72, .49], [.72, .48], [1.2, .445]], NOIR); if (souffle()) yield; mot(1.02, .6, .055, 'GL-01', BLANC, -.05);
      // joints de panneaux
      L([[1.98, .2], [1.99, .6]]); L([[.7, .55], [.72, .8]]); L([[-.52, .5], [-.5, .9], [-.62, 1.3]]); L([[-1.02, .3], [-1.0, .75]]); L([[-.52, .66], [-1.0, .64], [-1.7, .52]]);
      // dérives : damier
      for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) { if (souffle()) yield; if ((i + k) % 2) F([[-2.36 + i * .06, .62 + k * .05], [-2.3 + i * .06, .62 + k * .05], [-2.3 + i * .06, .67 + k * .05], [-2.36 + i * .06, .67 + k * .05]], NOIR); else F([[-2.36 + i * .06, .62 + k * .05], [-2.3 + i * .06, .62 + k * .05], [-2.3 + i * .06, .67 + k * .05], [-2.36 + i * .06, .67 + k * .05]], BLANC); }
    }
    if (souffle()) yield; { // dessus : z de -1 à 1
      const q = ([x, z]) => [TAILLE / 2 + x * PXM, 1424 + z * PXM], F = (P, col) => forme(P.map(q), col), L = (P, w = .004, col = '#bb0') => trait(P.map(q), w, col);
      F([[2.6, -.05], [1.7, -.075], [.6, -.13], [.6, .13], [1.7, .075], [2.6, .05]], BLANC); F([[1.62, -.045], [.62, -.09], [.62, .09], [1.62, .045]], NOIR);
      if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; F([[2.6, s * .062], [1.7, s * .087], [.6, s * .143], [.6, s * .156], [1.7, s * .097], [2.6, s * .07]], FONCE); F([[.7, s * .52], [.7, s * .9], [-.1, s * .9], [-.95, s * .66], [-1.9, s * .4], [-1.9, s * .33], [-.95, s * .56], [-.1, s * .73]], FONCE); F([[.7, s * .49], [.7, s * .505], [-.1, s * .71], [-.95, s * .545], [-1.9, s * .32], [-1.9, s * .3], [-.95, s * .52], [-.1, s * .67]], BLANC); if (souffle()) yield; L([[.55, s * .38], [.55, s * .9]]); L([[-.5, s * .2], [-.52, s * .8]]); }
      L([[1.98, -.3], [1.98, .3]]); L([[.72, -.4], [.72, .4]]); L([[1.05, -.12], [1.05, .12], [.82, .13], [.82, -.13], [1.05, -.12]], .003);
    }
    // huit numéros : la couleur de la voiture choisit le sien
    ['7', '12', '23', '31', '44', '58', '76', '99'].forEach((t, i) => { g.font = `italic 900 178px ${POLICE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(128 + i * 256, 1936); g.scale(t.length > 1 ? .82 : 1, 1); g.lineWidth = 26; g.lineJoin = 'round'; g.strokeStyle = NOIR; g.strokeText(t, 0, 4); g.fillStyle = BLANC; g.fillText(t, 0, 4); g.restore(); });
    if (souffle()) yield; const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
  }
  let vernisM = null;
  function* vernis() {
    if (vernisM) return vernisM;
    const m = vernisM = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.05 }), deco = { value: (yield* planche()) };
    // lim.w = -7 : pièce du volet arrière mobile, pivot (lim.x, lim.y), angle lim.z quand l'aileron est ouvert
    if (souffle()) yield; m.userData.livree = { uDeco: deco, PXM }; // pour la version téléphone (car-leger.js)
    const couleur = `// le halo se dissout tout près de la caméra au lieu d'être tranché net
          if(vPos.y>1.02&&fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))>(vViewPosition.z/vPres-1.)*4.)discard;
          bool peint=vAux.y>.5&&vAux.y<1.5;diffuseColor.rgb*=vColor;if(vAux.y>2.5&&vAux.y<3.5){diffuseColor.rgb=gAcc.rgb*vColor;gM=1.;gA=1.;}
          float ombre=max(vColor.r,max(vColor.g,vColor.b));vec3 clair=gAcc.rgb;float rugo=vAux.z;vec3 nn=normalize(vNor);int motif=int(gSty.y+.5);
          if(peint){gM=1.;vec3 t=gTeinte;
            if(motif>0&&vAux.x<1.5)t=gDecor(t);
            if(vAux.x>.5&&vAux.x<1.5){vec3 d;float f=nn.z<0.?-1.:1.;
              bool haut=nn.y>.62&&vAux.x<1.1;if(haut)d=texture2D(uDeco,vec2(.5+vPos.x*PXU,1.-(1424.+vPos.z*PXM.)/2048.)).rgb;
              else d=texture2D(uDeco,vec2(.5+f*vPos.x*PXU,1.-((f>0.?500.:1012.)-vPos.y*PXM.)/2048.)).rgb;
              float ok=step(-.82,nn.y)*step(abs(nn.x),vPos.x>2.2?2.:.86);
              if(motif==0){
                vec3 n=haut?numero(vec2(-vPos.z,-vPos.x),vec2(0.,-1.86),vec2(.085,.085)):max(numero(vec2(f*vPos.x,vPos.y),vec2(f*-2.1,.87),vec2(.17,.13)),numero(vec2(f*vPos.x,vPos.y),vec2(f*-.8,.9),vec2(.14,.12)));
                if(max(n.r,n.g)>.02)d=mix(d,vec3(n.r,n.g,0.),max(n.r,n.g));
                d*=ok;t=mix(t,t*.16,d.b);t=mix(t,clair,d.r);t=mix(t,vec3(.008),d.g);
              }else t*=1.-.85*ok*smoothstep(.45,.7,min(d.r,d.g)); // livrées du garage : seuls les joints de panneaux restent
            }
            if(vAux.x>1.5){vec3 h=vPos-vec3(-.13,.95,0.);float a=h.y+.35*h.x,b=abs(h.z);float w=.0012; // casque
              float bl=smoothstep(w,-w,abs(b-.045-.12*max(0.,-h.x))-.013),no=smoothstep(w,-w,abs(a+.035)-.02),b2=smoothstep(w,-w,abs(a+.064)-.005);
              t=mix(t,vec3(.01),no);t=mix(t,clair,max(bl*(1.-no),b2));}
            diffuseColor.rgb=t*vColor;}
          if(vFib>.01){ // carbone sergé 2x2, effacé quand il devient plus fin qu'un pixel
            vec2 q=(abs(nn.y)>.6?vPos.xz:abs(nn.x)>.6?vPos.zy:vPos.xy)*230.;vec2 fw=fwidth(q);float net=1.-smoothstep(.25,.8,max(fw.x,fw.y));vec2 i=floor(q),r=fract(q)-.5;float s=step(1.,mod(i.x+i.y,4.)-.999);float fil=s>.5?1.-abs(r.y)*1.1:1.-abs(r.x)*1.1;float ton=mix(.75,mix(.45,1.,s)*fil*1.25,net);
            diffuseColor.rgb*=mix(1.,ton,vFib);rugo*=mix(1.,mix(1.15,.8,s*net),vFib);}`.replace(/PXU/g, (PXM / TAILLE).toFixed(5)).replace(/PXM/g, PXM);
    if (souffle()) yield; Garage.habiller(m, 'vernis-f1', couleur, s => {
      s.uniforms.uDeco = deco;
      s.vertexShader = 'attribute vec4 aux,lim;attribute float fibre;varying vec4 vAux;varying float vFib,vNum,vPres;varying vec3 vPos,vNor;\n' + s.vertexShader.replace('#include <color_vertex>', `vAux=aux;vAux.w=aux.w-2.*floor(aux.w*.5);vFib=fibre;vColor=color;vPos=position;vNor=normal;vPres=projectionMatrix[3][2]/(projectionMatrix[2][2]-1.);
        vNum=floor(fract(dot(instanceColor,vec3(3.17,5.71,9.13)))*7.99);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        if(lim.w<-6.5){float ga=lim.z*iFeu.z,gc=cos(ga),gs=sin(ga);transformed.xy=lim.xy+mat2(gc,gs,-gs,gc)*(transformed.xy-lim.xy);}`);
      s.fragmentShader = `varying vec4 vAux;varying float vFib,vNum,vPres;varying vec3 vPos,vNor;uniform sampler2D uDeco;
        // numéro posé dans un rectangle de centre c et de demi-taille d ; q : position locale
        vec3 numero(vec2 q,vec2 c,vec2 d){vec2 k=(q-c)/d*.5+.5;vec3 n=texture2D(uDeco,vec2((vNum+clamp(k.x,.02,.98))/8.,.0+clamp(k.y,.02,.98)*.109)).rgb;return n*step(abs(k.x-.5),.48)*step(abs(k.y-.5),.48);}
        ` + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rugo;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAux.w;')
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/receiveShadow/g, 'true')); // la carrosserie reçoit les ombres du halo et des ailes
    }); return m;
  }

  /* ================= 4. Styles ================= */
  const PEINT = { tint: 1, decor: 1, rough: .3, metal: .22 }, UNI = { ...PEINT, decor: 0 }, CARB = { c: '#1f2125', fibre: 1, rough: .45, metal: .1 }, BLANC = { c: '#eef0f2', rough: .3, metal: .05 };
  const NOIR = { c: '#0c0d0f', rough: .85 }, MAT = { c: '#1b1d21', rough: .7 }, METAL = { c: '#c3c8ce', rough: .28, metal: 1 }, ACIER = { c: '#7d838b', rough: .38, metal: 1 }, TITANE = { c: '#8e7f74', rough: .3, metal: 1 }, OR = { c: '#d9a441', rough: .3, metal: 1 }, ROUGE = { c: '#d5202b', rough: .4 };
  const VISX = { ...METAL, vif: .8 };

  /* ================= 5. Caisse ================= */
  // Châssis, du bout du nez à la boîte de vitesses : [x, y, z, demi-largeur, demi-hauteur, carré]
  const CHASSIS = [[2.43, .33, 0, .03, .016, 2.2], [2.405, .332, 0, .078, .04, 2.4], [2.34, .337, 0, .112, .06, 2.5], [2.15, .357, 0, .138, .082, 2.6], [1.75, .415, 0, .165, .118, 2.8], [1.35, .472, 0, .21, .165, 3], [1, .512, 0, .265, .21, 3.2], [.62, .532, 0, .33, .243, 3.4], [.2, .54, 0, .37, .252, 3.6], [-.3, .54, 0, .37, .25, 3.4], [-.7, .52, 0, .33, .25, 3], [-1.3, .45, 0, .2, .2, 2.7], [-1.75, .42, 0, .11, .12, 2.6], [-2.12, .42, 0, .065, .075, 2.6]];
  const TROU = { x0: -.37, x1: .545, w: .272 }; // ouverture du cockpit
  const largeurTrou = x => { const c = (TROU.x0 + TROU.x1) / 2, a = (TROU.x1 - TROU.x0) / 2, u = borne(abs(x - c) / a); return TROU.w * Math.max(0, 1 - u ** 3) ** .5 * mix(1, .86, doux(.1, .5, x)); };
  const fChassis = [0, 1, 2, 3, 4, 5].map(k => Cars.curve(CHASSIS.map(s => [s[0], s[k]]).sort((a, b) => a[0] - b[0])));
  // Demi-section du châssis en x, du dessous jusqu'au bord de l'ouverture
  function demiSection(x, n) {
    const [, y, , w, h, e] = fChassis.map(f => f(x)), fin = Math.acos(borne(largeurTrou(x) / w) ** (e / 2));
    return serie(n + 1, k => { const a = mix(-PI / 2, fin, k / n), c = cos(a), s = sin(a); return [x, y + h * Math.sign(s) * abs(s) ** (2 / e), w * Math.max(0, c) ** (2 / e)]; });
  }
  const bordTrou = x => demiSection(x, 1)[1];

  // Ponton droit : superellipse creusée en bas (contre-dépouille) et tombante vers l'extérieur
  const PONTON = [[.67, .53, .605, .205, .118, 4.2, .1], [.64, .528, .605, .219, .132, 4, .1], [.5, .518, .602, .232, .158, 3.8], [.15, .49, .59, .242, .185, 3.4], [-.3, .455, .555, .23, .19, 3], [-.75, .405, .47, .19, .17, 2.8], [-1.2, .355, .36, .145, .13, 2.6], [-1.65, .32, .25, .1, .095, 2.4], [-1.98, .315, .175, .056, .06, 2.2], [-2.06, .315, .168, .034, .036, 2.1], [-2.09, .315, .165, .012, .012, 2]];
  const creux = Cars.curve([[-2.1, 0], [-1.6, .02], [-1, .05], [-.4, .1], [.3, .135], [.7, .12]]);
  const fPonton = volume(PONTON, (q, u, v, x) => { const b = doux(.35, -.95, v), o = doux(-.3, .9, u); q[2] -= creux(x) * b * b * (.35 + .65 * o); q[1] -= o * .035 * doux(-.4, .4, v); return q; });
  // Capot moteur et prise d'air de l'arceau
  const CAPOT = [[-.37, 1.105, 0, .108, .092, 2.7, -.35], [-.4, 1.095, 0, .124, .112, 2.7, -.3], [-.5, 1.03, 0, .15, .195, 2.6, -.12], [-.66, .97, 0, .178, .265, 2.5], [-1, .85, 0, .185, .3, 2.3], [-1.4, .7, 0, .145, .265, 2.2], [-1.8, .555, 0, .088, .175, 2.1], [-2.08, .47, 0, .058, .1, 2.1]];
  const fCapot = volume(CAPOT, (q, u, v, x) => { const k = doux(-.42, -.75, x); q[2] *= 1 - .3 * k * v; return q; });

  function* caisse(L, D) {
    // --- châssis percé
    const xs = []; for (let i = 0; i <= 8; i++) xs.push(2.43 - .28 * (1 - cos(i / 8 * PI / 2))); for (let i = 1; i <= 14; i++) xs.push(mix(2.15, TROU.x1 + .012, i / 14)); for (let i = 0; i <= 20; i++) xs.push(mix(TROU.x1, TROU.x0, (1 - cos(i / 20 * PI)) / 2)); for (let i = 1; i <= 13; i++) xs.push(mix(TROU.x0 - .01, -2.12, i / 13));
    if (souffle()) yield; L.pose(paire(peau(xs.map(x => demiSection(x, 12)))), { ...PEINT, vif: .4, ton: (x, y) => mix(.35, 1, doux(.2, .42, y + (x > 1.6 ? .15 : 0))) });
    L.pose(peau([demiSection(2.43, 12), demiSection(2.43, 12).map(q => [2.434, .33, 0])]), BLANC); L.pose(paire(peau([demiSection(2.43, 8), serie(9, () => [2.436, .33, 0])])), BLANC);
    // --- baquet creux : bord, garniture et fond
    if (souffle()) yield; const tourX = serie(21, i => mix(TROU.x1, TROU.x0, (1 - cos(i / 20 * PI)) / 2)), droite = tourX.map(bordTrou), boucle = [...droite, ...droite.slice(1, -1).reverse().map(q => [q[0], q[1], -q[2]])];
    const rentre = (d, y, k = 1) => boucle.map(([x, h, z]) => { const cx = .09, l = hyp(x - cx, z) || 1, f = 1 - d / l; return [cx + (x - cx) * f, mix(h, .52, 1 - k) - y, z * f]; });
    if (souffle()) yield; D.pose(peau([boucle, rentre(.008, -.004), rentre(.02, .004), rentre(.03, .04), rentre(.036, .16, .6), rentre(.06, .26, .2), rentre(.12, .3, 0)], true, [0, 1]), { ...MAT, c: '#22252a', dedans: 1, vif: .3, ton: (x, y) => mix(.25, 1, doux(.45, .78, y)) });
    L.pose(tube(boucle.map(q => [q[0], q[1] + .001, q[2]]), .0085, { n: 60, seg: 7, ferme: 1 }), CARB);
    if (souffle()) yield; for (let i = 3; i < 19; i += 2) for (const s of [1, -1]) { const q = droite[i], l = hyp(q[0] - .09, q[2]); D.pose(vis(q[0] + (q[0] - .09) / l * .024, q[1] - .004, s * (q[2] + q[2] / l * .022), 'y', .9), VISX); }
    // --- appuie-tête en fer à cheval, avec coutures
    const fer = (dx, y) => serie(15, i => { const a = mix(-.32, PI + .32, i / 14); return [-.03 - sin(a) * (.3 + dx) + (abs(cos(a)) > .75 ? .1 : 0), y + .035 * sin(a), cos(a) * (.232 + dx)]; });
    if (souffle()) yield; D.pose(tube(fer(0, .81), [.036, .062], { n: 22, seg: 10 }), { c: '#1d2025', rough: .92 }); D.pose(tube(fer(-.0315, .845), [.0035, .0035], { n: 26, seg: 4 }), { c: '#e8e8e8', rough: .8 }); D.pose(tube(fer(.003, .872), [.024, .004], { n: 26, seg: 6 }), { tint: 1, rough: .7 });
    // --- pontons : lèvre, entrée d'air creuse, radiateur
    if (souffle()) yield; const pont = tendre(fPonton, 28, 28, [0, 1]); L.pose(paire(pont), { ...PEINT, vif: .35, ton: (x, y, z) => mix(.45, 1, doux(.18, .4, y)) });
    const E = PONTON[0], conduit = volume([[.67, E[1], E[2], E[3], E[4], 4.2, .1], [.681, E[1], E[2], E[3] - .008, E[4] - .007, 4.2, .1], [.67, E[1], E[2], E[3] - .017, E[4] - .015, 4.2, .1], [.55, .515, .6, .16, .09, 3.6], [.36, .5, .58, .14, .085, 3.4]], (q, u, v, x) => { const b = doux(.35, -.95, v), o = doux(-.3, .9, u); q[2] -= creux(.67) * b * b * (.35 + .65 * o) * (x > .6 ? 1 : .7); q[1] -= o * .035 * doux(-.4, .4, v); return q; });
    if (souffle()) yield; L.pose(paire(tendre(conduit, 4, 30, [0, 0], 0, .09)), CARB); D.pose(paire(tendre(conduit, 5, 30, [0, 1], .09, 1)), { ...NOIR, dedans: 1, ton: x => mix(.3, 1.6, doux(.36, .66, x)) });
    for (const s of [1, -1]) { if (souffle()) yield; for (let i = 0; i < 13; i++) D.pose(boite(.004, .16, .003, .385, .505, s * (.46 + i * .02)), ACIER); for (let i = 0; i < 9; i++) D.pose(boite(.003, .0022, .26, .392, .44 + i * .017, s * .58), { ...ACIER, c: '#555b63' }); D.pose(decoupe([[.36, .4], [.655, .41], [.655, .64], [.36, .59]], .006), MAT); D.pose(pose(decoupe([[.4, -.09], [.66, -.09], [.66, .105], [.4, .08]], .006), 0, .52, s * .6), CARB); }
    // --- capot moteur, prise d'air de l'arceau
    if (souffle()) yield; L.pose(tendre(fCapot, 32, 30, [0, 1]), { ...PEINT, decor: 1.2, vif: .35 });
    const C0 = CAPOT[0], air = volume([[...C0], [-.36, 1.105, 0, .103, .087, 2.7, -.35], [-.375, 1.105, 0, .097, .08, 2.7, -.35], [-.5, 1.09, 0, .08, .066, 2.6, -.2], [-.72, 1.03, 0, .06, .055, 2.4]]);
    L.pose(tendre(air, 3, 30, [0, 0], 0, .07), CARB); D.pose(tendre(air, 5, 30, [0, 1], .07, 1), { ...NOIR, dedans: 1, ton: x => mix(.2, 1.7, doux(-.72, -.38, x)) }); L.pose(tole((u, v) => [-.4 - v * .25, mix(1.02, 1.18, u) - v * .03, 0], 2, 4, .008), CARB);
    if (souffle()) yield; for (const s of [1, -1]) L.pose(bras([-.42, 1.02, s * .09], [-.36, .8, s * .15], .05, .014), CARB);
    // aileron de requin et ses renforts
    L.pose(decoupe([[-.72, 1.14], [-.86, 1.18], [-1.2, 1.185], [-1.72, 1.16], [-1.8, 1.13], [-1.84, 1.0], [-1.86, .62], [-1.5, .66], [-1.0, .9]], .013, [], .004), { ...PEINT, vif: .8 }); L.pose(decoupe([[-1.8, 1.14], [-1.822, 1.142], [-1.885, .66], [-1.86, .62]], .009), CARB); for (let i = 0; i < 6; i++) for (const s of [1, -1]) D.pose(vis(-1.25 - i * .1, .93 - i * .055, s * .0065, 'z', .7), VISX);
    // ouïes : lamelles soulevées au-dessus d'une fente sombre
    if (souffle()) yield; const ouies = (f, t0, t1, a0, a1, n, haut) => { for (let i = 0; i < n; i++) { const t = mix(t0, t1, i / n), dt = (t1 - t0) / n, sur = (u, v, h) => { const a = mix(a0, a1, v), q = f(t + dt * u, a), k = f(t + dt * u, a + .02), o = f(t + dt * u + .004, a), A = k.map((x, j) => x - q[j]), B = o.map((x, j) => x - q[j]), N = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = hyp(...N) * (N[1] < 0 ? -1 : 1); return q.map((x, j) => x + N[j] / l * h); }; const bordV = v => doux(0, .12, v) * doux(1, .88, v);
      const lame = tole((u, v) => sur(u * .8, v, .002 + haut * u * bordV(v)), 1, 6, .0025), fond = tole((u, v) => sur(.12 + u * .86, .03 + v * .94, .0008), 1, 2, .0016); L.pose(paire(lame), { ...CARB, vif: .3 }); D.pose(paire(fond), { ...NOIR, c: '#050506' }); } };
    if (souffle()) yield; ouies(fPonton, .43, .62, 1.0, 1.85, 8, .016); ouies(fCapot, .5, .68, .1, .62, 6, .012);
    // trappes, attaches rapides, bouchon de carburant
    for (const s of [1, -1]) { if (souffle()) yield; for (const t of [.2, .35, .5, .7, .85]) { const q = fPonton(t, .55); D.pose(vis(q[0], q[1] + .001, s * q[2], 'y', 1), VISX); } for (const [x, z] of [[1.04, .1], [.84, .12], [1.94, .08], [2.02, .08]]) { const y = fChassis[1](x) + fChassis[4](x) * .995; D.pose(vis(x, y - .002, s * z, 'y', .9), VISX); } }
    if (souffle()) yield; D.pose(pose(disque(.032, .008, 0, 0, 0, 20), -.62, .62, .335, 0, .3, 0), ACIER);
  }

  /* ================= 6. Aérodynamique ================= */
  function* plancher(L, D) {
    // plancher à bords découpés
    const X = [[1.02, .2], [.95, .3], [.74, .42], [.62, .7], [.3, .745], [-.62, .745], [-.78, .73], [-.88, .665], [-1.3, .655], [-1.75, .62]], bord = Cars.curve(X.slice().reverse()), haut = x => .1 + .012 * doux(-1.1, -1.75, x);
    const xs = serie(41, i => mix(1.02, -1.75, i / 40)); L.pose(peau(xs.map(x => { const w = bord(x), y = haut(x); return [[x, y, -w], [x, y + .018, -w + .008], [x, y + .022, -w * .5], [x, y + .022, w * .5], [x, y + .018, w - .008], [x, y, w], [x, y - .004, w * .5], [x, y - .004, -w * .5]]; }), true, [1, 1]), { ...CARB, vif: .75 });
    if (souffle()) yield; D.pose(pave(2.7, .03, .3, -.42, .085, 0, .008), { c: '#6b5238', rough: .8 }); for (const x of [.75, .1, -.7, -1.5]) for (const s of [1, -1]) D.pose(disque(.022, .034, 0, 0, 0, 12), {}) && 0;
    for (const s of [1, -1]) {
      // aileron de bord : bande relevée et ses fentes
      if (souffle()) yield; L.pose(tole((u, v) => [mix(.55, -.72, u), .128 + .045 * doux(.0, .3, u) * v + .02 * v, s * (.755 + .025 * v * sin(u * PI) - .02 * (1 - v))], 18, 2, .005), { ...CARB, vif: .4 });
      for (let i = 0; i < 9; i++) L.pose(tole((u, v) => [.38 - i * .125 - u * .06, .118 + v * .055, s * (.7 + u * .045)], 1, 2, .004), CARB);
      for (let i = 0; i < 3; i++) L.pose(tole((u, v) => [-.8 - i * .06 - u * .1, .12 + v * (.075 - i * .012) * sin(mix(.6, 2.2, u)), s * (.7 - i * .05 - u * .06)], 4, 1, .004), CARB);
      if (souffle()) yield; D.pose(tube([[-.35, .43, s * .6], [-.38, .3, s * .72], [-.4, .13, s * .74]], .003, { n: 6, seg: 6 }), METAL); D.pose(tube([[-.05, .43, s * .62], [-.05, .3, s * .73], [-.05, .13, s * .74]], .003, { n: 6, seg: 6 }), METAL);
      // déflecteurs latéraux verticaux, échelonnés
      for (let i = 0; i < 4; i++) { if (souffle()) yield; L.pose(tole((u, v) => { const x = mix(1.1 - i * .07, .7 - i * .035, u); return [x + v * .03, .12 + v * (.36 - i * .035) * (.55 + .45 * sin(mix(.25, 1.9, u))), s * (.33 + i * .062 + .2 * u * u * (1 - i * .1) + .035 * v * v)]; }, 8, 4, .005), { ...(i === 3 ? { ...UNI } : CARB), vif: .4 }); }
      if (souffle()) yield; for (let i = 0; i < 3; i++) L.pose(aile(z => ({ x: .97 - i * .02 - abs(z) * .25, y: .2 + i * .075, c: .1, a: .25, e: .07, m: .08 }), s * .3, s * .56, 4, 6), CARB);
      // aileron avant de ponton
      L.pose(tole((u, v) => { // du plancher, montée verticale, puis retour au-dessus de l'entrée d'air
        const m = doux(0, .62, u), k = doux(.55, 1, u); return [.64 + .12 * m - .03 * k - v * .034, mix(.125, .7, borne(u / .75) ** .9) + .015 * sin(k * PI), s * (.735 + .115 * doux(0, .5, u) - .42 * k)]; }, 16, 2, .006), { ...UNI, vif: .3 });
      // chaussons entre châssis et roues arrière
      if (souffle()) yield; L.pose(tole((u, v) => [-1.0 - u * .5, .13 + v * .12 * (1 - u * .5), s * (.63 + .03 * v)], 8, 2, .005), CARB);
    }
    // diffuseur : rampe, parois et dérives
    const ramp = u => [mix(-1.62, -2.3, u), .1 + .24 * u ** 1.35];
    L.pose(tole((u, v) => { const [x, y] = ramp(u), z = mix(-1, 1, v) * mix(.6, .52, u); return [x, y + .035 * (1 - abs(z) / .55) * u, z]; }, 9, 14, .009), { ...CARB, vif: .4 });
    if (souffle()) yield; for (let i = -4; i <= 4; i++) { if (souffle()) yield; if (!i) continue; const z = i * .125; L.pose(tole((u, v) => { const [x, y] = ramp(u); return [x - v * .015, y + .01 - v * (y - .085) * (abs(i) === 4 ? .62 : .4), z * mix(.94, 1.04, u)]; }, 7, 2, abs(i) === 4 ? .009 : .006), { ...CARB, vif: .5 }); }
    L.pose(aile(z => ({ x: -2.26, y: .355 + .035 * (1 - abs(z) / .55), c: .065, a: .75, e: .09 }), -.52, .52, 12, 6), { ...UNI, vif: .4 });
  }

  function* aileronAvant(L, D) {
    const COR = [.23, .135, .12, .1], ANG = [.03, .24, .44, .62], elem = k => z => { // bord d'attaque enchaîné d'un élément au suivant
      const u = borne((abs(z) - .12) / .81), lev = .055 * doux(.45, 1, u) - .012 * sin(u * PI), fl = 2.475 - .15 * u ** 1.7; let x = fl, y = .125 + lev; const co = mix(1, .74, u), an = mix(1, .62, doux(.3, 1, u));
      for (let j = 0; j < k; j++) { const c = COR[j] * co, a = ANG[j] * an; x += -c * cos(a) + .016; y += c * sin(a) + .012; } return { x, y, c: COR[k] * co, a: ANG[k] * an, m: .09, e: .1 };
    };
    if (souffle()) yield; L.pose(aile(elem(0), -.94, .94, 28, 9), { ...CARB, vif: .3 });
    for (const s of [1, -1]) {
      if (souffle()) yield; for (let k = 1; k < 4; k++) L.pose(aile(elem(k), s * .16, s * .94, 10, 7), { ...(k === 2 ? { ...BLANC } : k === 3 ? UNI : CARB), vif: .3 });
      // embouts, réglages de volet, charnières
      for (const z of [.3, .52, .74]) for (let k = 0; k < 3; k++) { if (souffle()) yield; const a = elem(k)(z), xe = a.x - a.c * cos(a.a), ye = a.y + a.c * sin(a.a); L.pose(pose(decoupe([[-.035, -.004], [.03, -.012], [.036, .004], [0, .018], [-.04, .022]], .005, [], .001), xe, ye, s * z, 0, 0, -.2), ACIER); }
      // dérive galbée, semelle et petites ailettes
      L.pose(tole((u, v) => [mix(2.36, 1.93, u) - v * .02, .085 + v * mix(.1, .25, doux(0, .75, u) ** .8), s * (.945 + .035 * u * u - .035 * v * v + .02 * sin(u * PI))], 14, 6, .008), { ...PEINT, decor: 0, vif: .4 });
      if (souffle()) yield; L.pose(tole((u, v) => [mix(2.38, 1.91, u), .085 + .012 * sin(v * PI), s * mix(.93, 1.0 + .02 * u, v)], 12, 4, .007), CARB); L.pose(tole((u, v) => [mix(2.3, 1.95, u), .24 + .07 * u * u, s * (.965 + .055 * v * sin(mix(.5, 2.6, u)) + .02 * u)], 10, 3, .005), { ...BLANC, vif: .4 });
      // cascades : trois ailettes sur montant
      if (souffle()) yield; for (let i = 0; i < 3; i++) { if (souffle()) yield; L.pose(aile(z => ({ x: 2.23 - i * .055, y: .265 + i * .034 + .1 * (abs(z) - .7) ** 2, c: .1, a: .26 + i * .15, m: .1, e: .09 }), s * .68, s * .925, 4, 6), { ...(i === 1 ? UNI : CARB), vif: .3 }); }
      L.pose(tole((u, v) => [2.25 - u * .2, .16 + v * (.15 + u * .06), s * (.68 - .02 * v)], 6, 3, .005), CARB);
      // mâts reliant le nez au plan principal
      if (souffle()) yield; L.pose(pose(decoupe([[-.12, -.075], [.1, -.09], [.13, -.06], [.09, .05], [-.13, .06]], .012, [], .004), 2.28, .235, s * .062), { ...CARB, vif: .7 });
      D.pose([vis(2.32, .15, s * .072, 'z', .8), vis(2.24, .16, s * .072, 'z', .8)].map(m => m), VISX);
      for (let i = 0; i < 5; i++) D.pose(vis(2.3 - i * .075, .13, s * (.957 + i * .005), 'z', .7), VISX);
    }
  }

  const VOLET = [-2.33, 1.228, .56, -7]; // pivot du volet mobile, angle d'ouverture, code (voir garage.js)
  function* aileronArriere(L, D, R) {
    const bout = z => doux(.42, .68, abs(z));
    L.pose(aile(z => ({ x: -1.93, y: 1.055 + .012 * bout(z), c: .285, a: .2 - .1 * bout(z), m: .13, e: .11 }), -.682, .682, 16, 10), { ...CARB, vif: .3 });
    L.pose(aile(z => ({ x: -2.19, y: 1.122 - .008 * bout(z), c: .175, a: .66 - .12 * bout(z), m: .1, e: .1 }), -.678, .678, 16, 9), { ...UNI, vif: .3, lim: VOLET });
    // becquet et charnières du volet, actionneur central
    if (souffle()) yield; L.pose(peau([-.66, .66].map(z => [[-2.329, 1.222, z], [-2.335, 1.246, z], [-2.341, 1.246, z], [-2.337, 1.22, z]]), true, [1, 1]), { ...CARB, lim: VOLET });
    for (const s of [1, -1]) L.pose(pose(decoupe([[-.06, -.02], [.05, -.03], [.04, .0], [-.05, .055], [-.075, .05]], .008, [], .002), -2.2, 1.135, s * .3), { ...ACIER, lim: VOLET });
    if (souffle()) yield; L.pose(fuseau([[-1.98, 1.135, 0, .006, .006, 2], [-2.0, 1.138, 0, .02, .02, 2.2], [-2.1, 1.15, 0, .024, .026, 2.4], [-2.19, 1.165, 0, .02, .02, 2.2], [-2.22, 1.168, 0, .008, .008, 2]], 12, 14), { ...CARB, vif: .3 });
    D.pose(tube([[-2.2, 1.166, 0], [-2.27, 1.2, 0]], .0065, { n: 2, seg: 8 }), METAL); D.pose(pose(disque(.013, .03, 0, 0, 0, 12), -2.27, 1.2, 0), ACIER); D.pose(tube([[-2.0, 1.12, .012], [-2.03, 1.0, .06], [-2.03, .6, .075]], .004, { n: 12, seg: 6 }), { c: '#20242a', rough: .6 });
    // mâts en col de cygne
    if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; L.pose(tole((u, v) => { const y = mix(.44, 1.09, u), x = -2.07 + .07 * sin(u * PI) + .02 * u; return [x + .05 - v * mix(.13, .1, u), y, s * mix(.045, .1, u)]; }, 14, 4, .013), { ...CARB, vif: .4 }); }
    // dérives : contour découpé, persiennes traversantes, filets
    const fente = i => { const x = -1.93 - i * .055, y = 1.175 - i * .004; return [[x, y], [x - .022, y + .002], [x - .055, y - .1], [x - .033, y - .1]]; };
    if (souffle()) yield; for (const s of [1, -1]) {
      if (souffle()) yield; const ep = decoupe([[-1.845, 1.17], [-1.87, 1.235], [-1.95, 1.26], [-2.36, 1.26], [-2.4, 1.235], [-2.4, .8], [-2.33, .7], [-2.27, .5], [-2.05, .46], [-1.98, .56], [-1.93, .78], [-1.86, .92]], .014, [0, 1, 2, 3].map(fente), .004);
      L.pose(bouge(ep, (x, y, z) => [x, y, z + s * (.688 - .07 * doux(.8, .45, y))]), { ...PEINT, vif: .8 });
      if (souffle()) yield; for (let i = 0; i < 3; i++) L.pose(tole((u, v) => [-2.0 - i * .09 - v * .05 - u * .03, mix(.76, .56, u), s * (.692 - .07 * doux(.8, .45, mix(.76, .56, u)) + v * .022)], 5, 2, .004), CARB);
      for (const [x, y] of [[-1.98, 1.03], [-2.1, 1.0], [-2.22, 1.02], [-2.3, 1.18]]) D.pose(vis(x, y, s * .695, 'z', .9), VISX);
      R.push(pave(.012, .26, .009, -2.404, .98, s * .688, .002));
      // aile basse, deux éléments
      if (souffle()) yield; for (let i = 0; i < 2; i++) { if (souffle()) yield; L.pose(aile(z => ({ x: -2.03 - i * .1, y: .54 + i * .05 + .03 * abs(z), c: .13, a: .22 + i * .3, m: .1, e: .1 }), s * .05, s * .63, 5, 7), { ...CARB, vif: .3 }); }
    }
  }

  /* ================= 7. Train roulant côté caisse ================= */
  const AXE = [[1.35, .93], [-1.35, .95]];
  function* suspension(L, D) {
    for (const s of [1, -1]) {
      if (souffle()) yield; const B = (a, b, c, e) => L.pose(bras([a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], c, e), { ...CARB, vif: .3 });
      // avant : triangles, direction, poussoir
      B([1.56, .52, .17], [1.37, .555, .8], .058, .012); B([1.1, .57, .24], [1.33, .555, .8], .058, .012); B([1.58, .36, .17], [1.37, .27, .8], .06, .012); B([1.08, .36, .24], [1.33, .27, .8], .06, .012); if (souffle()) yield; B([1.47, .43, .18], [1.47, .4, .78], .05, .01); B([1.24, .62, .2], [1.35, .3, .78], .046, .014);
      // arrière
      B([-1.02, .6, .26], [-1.33, .56, .8], .058, .012); B([-1.66, .5, .1], [-1.38, .56, .8], .058, .012); B([-1.05, .33, .28], [-1.33, .27, .8], .06, .012); B([-1.7, .36, .1], [-1.38, .27, .8], .06, .012); B([-1.58, .44, .1], [-1.5, .4, .78], .048, .01); if (souffle()) yield; B([-1.2, .3, .24], [-1.35, .58, .78], .046, .013);
      D.pose(tube([[-1.35, .42, s * .12], [-1.35, .42, s * .3], [-1.35, .42, s * .78]], .021, { n: 6, seg: 12 }), ACIER); D.pose(tube([[-1.35, .42, s * .3], [-1.35, .42, s * .33], [-1.35, .42, s * .38]], .036, { n: 4, seg: 14 }), MAT);
      // chapes et rotules
      for (const [x, y, z] of [[1.56, .52, .175], [1.1, .57, .245], [1.58, .36, .175], [1.08, .36, .245], [-1.02, .6, .25], [-1.05, .33, .27]]) { L.pose(pose(boule(.045, .018, .022, 0, 0, 0, 10), x, y, s * z), CARB); }
      // flexibles de frein et capteurs
      if (souffle()) yield; D.pose(tube([[1.25, .55, s * .24], [1.3, .585, s * .5], [1.36, .58, s * .7], [1.38, .5, s * .8]], .0045, { n: 10, seg: 5 }), { c: '#c9202b', rough: .5 }); D.pose(tube([[1.54, .5, s * .2], [1.5, .53, s * .5], [1.42, .56, s * .74]], .003, { n: 10, seg: 5 }), { c: '#e3b51c', rough: .5 }); D.pose(tube([[-1.1, .62, s * .3], [-1.25, .59, s * .55], [-1.36, .52, s * .8]], .0045, { n: 9, seg: 5 }), { c: '#c9202b', rough: .5 });
      // écopes de frein creuses
      if (souffle()) yield; for (const [X, W, k] of [[1.35, .93, 1], [-1.35, .95, 1.1]]) {
        if (souffle()) yield; const zc = W - .262, S = [[X + .2 * k, .47, s * zc, .038 * k, .1 * k, 3.4, -.25], [X + .1, .46, s * (zc + .008), .043, .115, 3, -.1], [X, .44, s * (zc + .03), .04, .12, 2.6], [X - .1, .43, s * (zc + .05), .02, .09, 2.4]]; L.pose(fuseau(S, 6, 18, [0, 1]), { ...CARB, vif: .3 });
        const I = S[0]; L.pose(fuseau([I, [I[0] + .006, I[1], I[2], I[3] - .003, I[4] - .003, 3.4, -.25], [I[0] - .002, I[1], I[2], I[3] - .007, I[4] - .008, 3.4, -.25]], 2, 18, [0, 0]), CARB); if (souffle()) yield; D.pose(fuseau([[I[0] - .002, I[1], I[2], I[3] - .007, I[4] - .008, 3.4, -.25], [I[0] - .13, I[1] - .01, I[2] + s * .006, .026, .07, 3]], 2, 18, [0, 1]), { ...NOIR, dedans: 1 }); for (let i = -1; i < 2; i++) L.pose(boite(.09, .003, .06, I[0] - .055, I[1] + i * .045, I[2]), CARB);
        for (let i = 0; i < 4; i++) L.pose(tole((u, v) => [X + .13 - i * .02 - u * .24, .66 - i * .055 + .02 * sin(u * PI), s * (zc + .0 + v * .07)], 3, 1, .004), CARB); // ailettes de tambour
      }
    }
  }

  function* arriere(L, D, R) {
    // structure d'absorption, feu à LED
    L.pose(fuseau([[-1.95, .425, 0, .075, .085, 3], [-2.15, .43, 0, .05, .07, 3], [-2.37, .435, 0, .038, .058, 3.4], [-2.4, .435, 0, .034, .054, 3.4]], 12, 20), { ...CARB, vif: .5 }); D.pose(pave(.02, .125, .082, -2.405, .435, 0, .006), MAT);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) R.push(boite(.008, .0145, .0145, -2.417, .387 + i * .0193, (k - 1.5) * .0178));
    if (souffle()) yield; D.pose([[.056, .034], [.056, -.034], [-.056, .034], [-.056, -.034]].map(([y, z]) => vis(-2.415, .435 + y, z, '-x', .6)), VISX);
    // échappement creux et deux petites sorties de décharge
    const pot = (r, x0, x1, y, z) => { D.pose(pose(versX(tour([[r * .8, x0], [r * .98, mix(x0, x1, .5)], [r, x1], [r * .97, x1 - .004], [r * .9, x1], [r * .86, x0]], 20)), 0, y, z), { ...TITANE, vif: .4, ton: x => mix(.45, 1, doux(x1, x0, x)) }); D.pose(pose(versX(tour([[r * .88, x1 + .05], [0, x1 + .055]], 26)), 0, y, z), { ...NOIR, c: '#030303' }); D.pose(pose(versX(tour([[r * 1.0, x1 + .035], [r * 1.08, x1 + .033], [r * 1.08, x1 + .022], [r * 1.0, x1 + .02]], 20)), 0, y, z), ACIER); };
    if (souffle()) yield; pot(.062, -1.95, -2.2, .655, 0); pot(.024, -1.97, -2.16, .575, .062); pot(.024, -1.97, -2.16, .575, -.062);
    // cric arrière, durites, sangles
    D.pose(tube([[-2.2, .33, .05], [-2.28, .32, .05], [-2.3, .32, 0], [-2.28, .32, -.05], [-2.2, .33, -.05]], .008, { n: 14, seg: 8 }), METAL); for (const s of [1, -1]) { if (souffle()) yield; D.pose(tube([[-1.5, .56, s * .1], [-1.7, .52, s * .11], [-1.95, .47, s * .07]], .01, { n: 10, seg: 8 }), OR); D.pose(tube([[-1.75, .36, s * .1], [-1.95, .34, s * .09], [-2.1, .36, s * .06]], .007, { n: 8, seg: 7 }), { c: '#2a63c4', rough: .4, metal: .7 }); }
  }

  /* ================= 8. Poste de pilotage ================= */
  function* halo(L, D) {
    const arc = serie(17, i => { const a = PI * i / 16, k = sin(a); return [-.3 + k ** .8 * .79, 1.085 + k * .075, cos(a) * .262]; }), chemin = [[-.475, .785, .21], [-.45, .9, .24], [-.4, 1.02, .259], ...arc, [-.4, 1.02, -.259], [-.45, .9, -.24], [-.475, .785, -.21]];
    L.pose(tube(chemin, [.021, .026], { n: 44, seg: 10 }), { ...CARB, vif: .3 });
    if (souffle()) yield; L.pose(tole((u, v) => { const a = mix(.32, PI - .32, u), k = sin(a), d = mix(.018, -.034, v); return [-.3 + k ** .8 * (.79 + d), 1.115 + k * .075 + .012 * sin(v * PI), cos(a) * (.262 + d)]; }, 24, 3, .005), { ...UNI, vif: .3 }); // carénage coloré
    // montant central, lame fine vue de face
    L.pose(peau(serie(10, i => { const t = i / 9, x = mix(.478, .71, t ** 1.15), y = mix(1.15, .755, t), c = mix(.04, .052, t) * (1 + .6 * doux(.85, 1, t)), e = .0125 * (1 + .9 * doux(.8, 1, t) + .7 * doux(.15, 0, t)); return serie(14, k => { const a = k / 14 * PI * 2; return [x + cos(a) * c, y + cos(a) * c * .3, sin(a) * e * (1 - .25 * cos(a))]; }); }), true, [1, 1]), { ...CARB, vif: .3 });
    if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; L.pose(fuseau([[-.34, .79, s * .232, .012, .02, 2.2], [-.38, .81, s * .23, .034, .045, 2.4], [-.47, .825, s * .222, .042, .06, 2.4], [-.58, .81, s * .2, .026, .045, 2.2], [-.64, .79, s * .185, .008, .02, 2]], 10, 14), UNI); }
  }
  // Avant-bras et cuisses du pilote : restent visibles depuis le siège
  function* membres(D) {
    const T = { tint: 1, rough: .85, vif: .3 }, B = { c: '#e9ebee', rough: .85, vif: .3 }, N = { c: '#17191d', rough: .9, vif: .3 };
    for (const s of [1, -1]) {
      if (souffle()) yield; D.pose(tube([[-.02, .6, s * .2], [.1, .645, s * .2], [.22, .705, s * .178], [.31, .765, s * .16]], [.043, .046], { n: 14, seg: 14 }), T);
      D.pose(tube([[.0, .635, s * .222], [.1, .672, s * .222], [.2, .725, s * .2]], [.026, .03], { n: 8, seg: 10 }), B); D.pose(tube([[.29, .752, s * .164], [.325, .775, s * .157]], [.046, .049], { n: 3, seg: 14 }), N);
      if (souffle()) yield; D.pose(tube([[-.08, .47, s * .1], [.14, .56, s * .115], [.36, .585, s * .115], [.6, .52, s * .1]], [.074, .066], { n: 14, seg: 16 }), T); D.pose(tube([[-.02, .53, s * .155], [.16, .612, s * .158], [.34, .632, s * .152]], [.02, .03], { n: 10, seg: 8 }), B);
    }
  }
  function* retros(L, D, G) {
    const c = [.6, .895, .5]; // coque ouverte vers l'arrière, verre en retrait
    const coque = fuseau([[.055, 0, 0, .02, .008, 2.2], [.045, 0, 0, .06, .024, 2.5], [.015, 0, 0, .088, .036, 3], [-.03, 0, 0, .097, .041, 3.6], [-.036, 0, 0, .094, .038, 3.6], [-.03, 0, 0, .09, .034, 3.6], [-.018, 0, 0, .089, .033, 3.6]], 12, 22, [1, 0]), verre = fuseau([[-.02, 0, 0, .0895, .0335, 3.6], [-.022, 0, 0, .0885, .0325, 3.6]], 1, 22, [0, 1]);
    if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; const P = m => pose(m, c[0], c[1], s * c[2], 0, s * .14, 0); L.pose(P(coque), { ...UNI, vif: .3 }); G.pose(P(verre), {});
      L.pose(bras([.59, .87, s * .47], [.6, .725, s * .33], .04, .006), CARB); L.pose(bras([.6, .87, s * .54], [.58, .665, s * .62], .036, .005), CARB); }
  }
  function* capteurs(L, D) {
    // antennes, sonde de vitesse, caméras
    L.pose(pose(decoupe([[-.05, 0], [.035, 0], [-.02, .06], [-.045, .062]], .008), 1.22, .636, 0), CARB); D.pose(tube([[.93, .72, .07], [.91, .8, .072], [.9, .85, .072]], .0028, { n: 4, seg: 6 }), MAT); D.pose(boule(.005, .005, .005, .9, .852, .072, 8), ROUGE);
    if (souffle()) yield; D.pose(tube([[1.55, .54, 0], [1.56, .6, 0], [1.585, .615, 0], [1.64, .616, 0]], .0045, { n: 10, seg: 7 }), METAL);
    // caméra d'arceau
    L.pose(pose(decoupe([[-.05, 0], [.04, 0], [.03, .05], [-.045, .05]], .016), -.66, 1.225, 0), CARB); L.pose(aile(z => ({ x: -.6, y: 1.285, c: .12, a: 0, m: 0, e: .24 * (1 - (abs(z) / .12) ** 4 * .4) }), -.115, .115, 10, 8), { c: '#ffd21a', rough: .35, vif: .3 });
    if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; D.pose(pose(versX(disque(.0115, .012, 0, 0, 0, 14)), -.604, 1.287, s * .075), MAT); L.pose(pose(versX(disque(.0085, .014, 0, 0, 0, 12)), -.602, 1.287, s * .075), { c: '#10203a', metal: .9, rough: .05 }); L.pose(fuseau([[1.78, .47, s * .19, .012, .014, 2.2], [1.75, .47, s * .19, .02, .022, 2.4], [1.68, .47, s * .188, .016, .018, 2.2], [1.63, .47, s * .18, .006, .008, 2]], 8, 12), CARB); }
    if (souffle()) yield; D.pose(tube([[-.7, 1.21, .06], [-.72, 1.28, .062], [-.74, 1.34, .062]], .0025, { n: 4, seg: 6 }), MAT);
  }

  // Volant : centre en (0, 0, 0), face pilote vers -x
  function* volant() {
    const V = new Lot(), F = -.014; const plaque = bouge(decoupe([[-.092, .05], [-.075, .072], [.075, .072], [.092, .05], [.09, -.045], [.055, -.075], [-.055, -.075], [-.09, -.045]], .024, [], .005), (x, y, z) => [z, y, x]);
    V.pose(plaque, { c: '#202329', rough: .45, metal: .3, vif: .8 }); V.pose(bouge(decoupe([[-.084, .046], [-.07, .066], [.07, .066], [.084, .046], [.082, -.041], [.052, -.069], [-.052, -.069], [-.082, -.041]], .003, [], .001), (x, y, z) => [z + F + .001, y, x]), { c: '#0d0e11', rough: .6, vif: .8 });
    if (souffle()) yield; for (const s of [1, -1]) {
      if (souffle()) yield; V.pose(tube([[0, .062, s * .085], [-.004, .06, s * .112], [-.006, .035, s * .131], [-.006, 0, s * .134], [-.004, -.04, s * .128], [0, -.066, s * .106], [0, -.064, s * .08]], [.0135, .0165], { n: 16, seg: 9 }), { c: '#26282c', rough: .95 }); V.pose(tube([[-.02, .035, s * .131], [-.0215, 0, s * .1335], [-.019, -.04, s * .128]], .0016, { n: 10, seg: 5 }), { c: '#e0483a', rough: .8 });
      if (souffle()) yield; V.pose(pose(tole((u, v) => [.03 + .006 * sin(u * PI), mix(-.03, .035, u), s * mix(.05, .125, v)], 4, 4, .0035), 0, 0, 0), { ...METAL, c: '#e9b33a' }); V.pose(tole((u, v) => [.036, mix(-.062, -.04, u), s * mix(.05, .11, v)], 2, 3, .0035), MAT); // palettes
    }
    // écran, liseré, chiffres
    V.pose(pave(.004, .064, .1, F - .002, .022, 0, .002), { c: '#030405', rough: .15 }); 
    // écran réel : rapport, vitesse, régime (dessiné par garage.js, code 14), puis les diodes de passage (code 13)
    if (souffle()) yield; V.pose(boite(.001, .056, .092, F - .0045, .022, 0), { c: '#000000', lim: (x, y, z) => [z / .046, (y - .022) / .028, 0, 14] });
    for (let i = 0; i < 13; i++) V.pose(boite(.003, .0052, .0062, F - .003, .0605, (i - 6) * .0087), { c: '#000000', lim: [0, 0, i / 12, 13] });
    // boutons, molettes, sélecteurs
    if (souffle()) yield; const bouton = (y, z, r, c) => { V.pose(pose(versX(tour([[r * 1.35, .002], [r * 1.35, -.003], [r * 1.12, -.004], [r * 1.1, -.001]], 10)), F, y, z), MAT); V.pose(pose(versX(tour([[r, 0], [r, -.006], [r * .75, -.008], [0, -.0085]], 10)), F, y, z), { c, rough: .4, em: .15 }); };
    [[.05, -.068, '#e0312f'], [.05, .068, '#26a8ff'], [.028, -.07, '#ffd21a'], [.028, .07, '#33d06a'], [.006, -.07, '#f1f1f1'], [.006, .07, '#ff8a1c'], [-.016, -.072, '#33d06a'], [-.016, .072, '#d94bd0'], [-.022, -.05, '#26a8ff'], [-.022, .05, '#e0312f']].forEach(([y, z, c]) => bouton(y, z, .0058, c));
    if (souffle()) yield; for (const [z, y, c] of [[-.034, -.043, '#e0312f'], [0, -.04, '#ffd21a'], [.034, -.043, '#26a8ff']]) { if (souffle()) yield; V.pose(pose(versX(tour([[.0155, 0], [.0155, -.003], [.011, -.004], [.0105, -.014], [.008, -.016], [0, -.016]], 18)), F, y, z), { c: '#33373e', rough: .4, metal: .5 }); V.pose(boite(.002, .009, .0022, F - .0165, y + .004, z), { c, em: .8 }); for (let i = 0; i < 9; i++) { const a = -2.2 + i * .55; V.pose(boite(.001, .002, .002, F - .0005, y + cos(a) * .0195, z + sin(a) * .0195), { c: '#ffffff', em: .4 }); } }
    if (souffle()) yield; V.pose(pose(versX(tour([[0, .1], [.02, .1], [.02, .04], [.03, .036], [.03, .012], [0, .012]], 18)), 0, 0, 0), ACIER); for (const [y, z] of [[.066, .05], [.066, -.05], [-.066, .04], [-.066, -.04]]) V.pose(vis(F, y, z, '-x', .7), VISX);
    // gants : paume, doigts enroulés, pouce, manchette
    for (const s of [1, -1]) {
      if (souffle()) yield; const g = { tint: 1, rough: .85 }, n = { c: '#17191d', rough: .9 }, y0 = .012; V.pose(fuseau([[.022, y0, s * .152, .018, .04, 2.6], [-.002, y0, s * .158, .021, .046, 2.8], [-.035, y0 - .008, s * .155, .023, .043, 2.6], [-.065, y0 - .02, s * .15, .025, .034, 2.4]], 10, 16), { ...g, vif: .3 });
      for (let i = 0; i < 4; i++) { if (souffle()) yield; const y = y0 + .031 - i * .0205; V.pose(tube([[-.002, y, s * .165], [.022, y + .001, s * .152], [.026, y + .001, s * .13], [.017, y, s * .112], [.004, y, s * .11]], [.0098, .0096], { n: 8, seg: 8 }), i % 2 ? g : { ...g, c: '#cccccc' }); V.pose(boule(.006, .0085, .012, .012, y, s * .1705, 8), n); }
      V.pose(tube([[-.03, y0 + .02, s * .15], [-.034, y0 + .042, s * .135], [-.026, y0 + .05, s * .115]], .0115, { n: 8, seg: 10 }), { ...g, vif: .3 }); if (souffle()) yield; V.pose(fuseau([[-.05, y0 - .015, s * .151, .027, .035, 2.3], [-.07, y0 - .022, s * .149, .029, .036, 2.3], [-.08, y0 - .026, s * .148, .026, .032, 2.2], [-.085, y0 - .028, s * .148, .014, .018, 2.1]], 5, 14), { ...n, vif: .3 }); V.pose(fuseau([[-.056, y0 - .018, s * .151, .0305, .0385, 2.3], [-.064, y0 - .021, s * .15, .0315, .0395, 2.3]], 2, 16, [0, 0]), BLANC);
    }
    if (souffle()) yield; return V.fin();
  }

  // Pilote : casque verni (H) et corps en tissu (P)
  function* pilote(H, P) {
    const O = [-.13, .95, 0]; // centre du casque
    const forme = (a, b, k = 1) => { // a : tour (0 = avant), b : hauteur
      const c = cos(a), s = sin(a), cb = cos(b), sb = sin(b), av = Math.max(0, c); let x = c * cb * (c > 0 ? .148 : .142), y = sb * (sb > 0 ? .142 : .15), z = s * cb * .122; x += av * av * .02 * doux(.15, -.6, sb); z *= 1 - .1 * doux(-.2, -.9, sb); return [O[0] + x * k, O[1] + y * k, O[2] + z * k];
    };
    // coque : calotte, mentonnière, avec l'ouverture des yeux
    if (souffle()) yield; const oeil = a => doux(1.3, 1.12, abs(a)), hautO = a => .04 + .3 * oeil(a), basO = a => .04 - .25 * oeil(a), tourA = serie(37, i => mix(-PI, PI, i / 36));
    const C = { tint: 1, decor: 2, rough: .28, metal: .15, vif: .3 }; H.pose(peau(serie(10, i => tourA.map(a => forme(a, mix(hautO(a), PI / 2, i / 9)))) ), C); H.pose(peau(serie(7, i => tourA.map(a => forme(a, mix(basO(a), -1.05, i / 6))))), C); H.pose(peau(serie(3, i => tourA.map(a => forme(a, mix(-1.05, -1.25, i / 2), 1 - i * .06)))), NOIR);
    // joint d'ouverture et visière bombée
    if (souffle()) yield; const av = serie(29, i => mix(-1.3, 1.3, i / 28)); for (const f of [hautO, basO]) H.pose(tube(av.map(a => forme(a, f(a), 1.0)), .0045, { n: 28, seg: 5 }), NOIR); H.pose(tole((u, v) => { const a = mix(-1.27, 1.27, u); return forme(a, mix(basO(a) - .02, hautO(a) + .02, v), 1.022); }, 20, 6, .003), { c: '#8a5a1e', metal: 1, rough: .06, vif: .2 });
    if (souffle()) yield; H.pose(tole((u, v) => { const a = mix(-1.2, 1.2, u); return forme(a, mix(hautO(a) - .1, hautO(a) + .03, v), 1.034); }, 16, 1, .002), { ...BLANC, vif: .2 });
    for (const s of [1, -1]) { if (souffle()) yield; const q = forme(s * 1.42, .06, 1.02); H.pose(pose(disque(.021, .01, 0, 0, 0, 18), q[0], q[1], q[2]), CARB); H.pose(vis(q[0], q[1], q[2] + (s > 0 ? .004 : -.008), 'z', 1.1), METAL); H.pose(tole((u, v) => forme(mix(2.3, 2.95, u) * s, mix(.3, .75, v), 1.0 + .07 * u * sin(v * PI)), 6, 4, .003), { ...C, vif: .3 });
      for (let i = 0; i < 3; i++) H.pose(pose(pave(.01, .008, .026, 0, 0, 0, .003), ...forme(s * (.2 + i * .23), -.5, 1.005), 0, -s * (.2 + i * .23), 0), NOIR); if (souffle()) yield; for (let i = 0; i < 2; i++) H.pose(pose(pave(.03, .006, .012, 0, 0, 0, .002), ...forme(s * (.25 + i * .3), 1.0, 1.012), 0, 0, -.5), NOIR); }
    H.pose(tole((u, v) => { const a = mix(-.7, .7, u) + PI; return forme(a, mix(.42, .2, v), 1.0 + .13 * v); }, 14, 3, .004), { ...C, vif: .3 });
    // cagoule, cou, protège-nuque, épaules, harnais
    if (souffle()) yield; P.pose(fuseau([[-.15, .84, 0, .075, .0, 2], [-.15, .84, 0, .075, .05, 2]], 1, 4), NOIR); P.pose(pose(versY(tour([[.07, .02], [.075, -.03], [.095, -.09]], 20)), -.15, .85, 0), { c: '#e8e4da', rough: .9 });
    const T = { tint: 1, rough: .85, vif: .3 }, S = { c: '#1c1f25', rough: .9, vif: .3 }; P.pose(fuseau([[-.33, .63, 0, .19, .12, 2.8], [-.22, .64, 0, .225, .135, 2.8], [-.1, .62, 0, .22, .13, 2.8], [.02, .56, 0, .19, .11, 2.6], [.12, .5, 0, .15, .09, 2.4]], 12, 26), T);
    if (souffle()) yield; for (const s of [1, -1]) { if (souffle()) yield; P.pose(tube([[-.17, .7, s * .14], [-.12, .7, s * .215], [.0, .655, s * .225], [.1, .66, s * .21], [.22, .71, s * .19], [.32, .775, s * .165]], [.044, .048], { n: 16, seg: 12 }), T); P.pose(tube([[-.13, .725, s * .2], [-.0, .69, s * .235], [.1, .69, s * .222]], [.03, .032], { n: 10, seg: 10 }), BLANC);
      P.pose(tole((u, v) => [mix(-.3, .06, u), .765 - .55 * (u - .25) ** 2 + .012, s * (mix(.055, .115, v) - u * .03)], 12, 2, .006), { c: '#d3222c', rough: .8 }); if (souffle()) yield; P.pose(pave(.03, .012, .07, -.02, .755, s * .068, .003), METAL); P.pose(tube([[-.32, .8, s * .08], [-.2, .81, s * .1], [-.09, .785, s * .1]], [.026, .011], { n: 8, seg: 10 }), S); }
  }

  /* ================= 9. Roues ================= */
  const LETTRES = { G: [[1, 2, 0, 2, 0, 0, 1, 0, 1, 1, .5, 1]], H: [[0, 0, 0, 2], [1, 0, 1, 2], [0, 1, 1, 1]], O: [[0, 0, 0, 2, 1, 2, 1, 0, 0, 0]], S: [[1, 2, 0, 2, 0, 1, 1, 1, 1, 0, 0, 0]], T: [[0, 2, 1, 2], [.5, 0, .5, 2]], L: [[0, 2, 0, 0, 1, 0]], I: [[.5, 0, .5, 2]], N: [[0, 0, 0, 2, 1, 0, 1, 2]], E: [[1, 2, 0, 2, 0, 0, 1, 0], [0, 1, .8, 1]], '-': [[.1, 1, .9, 1]], R: [[0, 0, 0, 2, 1, 2, 1, 1, 0, 1, 1, 0]], C: [[1, 2, 0, 2, 0, 0, 1, 0]] };
  function* roue(r, w) {
    const G = new Lot(), R = r * .71, J = R - .004, GOMME = { c: '#1b1c1f', rough: .93, tint: 6 }, h = w / 2;
    // pneu : talon, flanc bombé avec nervures, épaulement, bande de roulement
    const demi = [[R - .006, h * .86], [R + .004, h * .955], [R + .014, h * .985], [R + .02, h], [R + .026, h * .988], [R + .05, h * 1.005], [r * .9, h], [r * .925, h * .978], [r * .93, h * .985], [r * .945, h * .965], [r * .968, h * .9], [r * .985, h * .82], [r * .995, h * .72], [r, h * .6]], prof = [...demi, [r + .0008, h * .25], [r + .001, 0], ...[13, 11, 9, 6, 4, 0].map(i => [demi[i][0], -demi[i][1]])]; prof.splice(15, 1, [r + .0008, h * .25], [r - .003, h * .245], [r - .003, h * .235], [r + .0008, h * .23], [r + .001, 0], [r + .0008, -h * .23], [r - .003, -h * .235], [r - .003, -h * .245], [r + .0008, -h * .25]);
    if (souffle()) yield; G.pose(tour(prof, 46), { ...GOMME, vif: .45, ton: (x, y, z) => hyp(x, y) > r * .99 ? 1.25 : 1 });
    // marquage en relief : filets colorés et lettres
    const flanc = (P, seg, a0, a1) => tour(P, seg, a0, a1), z1 = h * 1.004; for (const k of [0, 1]) { if (souffle()) yield; const a = k * PI + .5; for (const [ra, rb] of [[R + .064, R + .068], [R + .028, R + .031]]) G.pose(flanc([[ra, z1 - .002], [ra, z1 + .0015], [rb, z1 + .0013], [rb, z1 - .002]], 26, a, a + 2.14), { c: '#ffc21a', rough: .7 }); }
    const ecrit = (mot, a0, col, haut, larg) => { let u = -(mot.length * 1.45 - .45) / 2 * larg; for (const ch of mot) { for (const L of LETTRES[ch] || []) for (let i = 0; i + 3 < L.length; i += 2) { const [ua, va, ub, vb] = [L[i] * larg, L[i + 1] * haut / 2, L[i + 2] * larg, L[i + 3] * haut / 2], dx = ub - ua, dy = vb - va, l = hyp(dx, dy), m = pose(boite(l + .0055, .0058, .004), (ua + ub) / 2 + u, (va + vb) / 2, 0, 0, 0, Math.atan2(dy, dx)); G.pose(bouge(m, (x, y, z) => { const q = R + .034 + y, a = a0 - x / (R + .046); return [cos(a) * q, sin(a) * q, z1 + z]; }), { c: col, rough: .75 }); } u += larg * 1.45; } };
    if (souffle()) yield; ecrit('GHOSTLINE', PI / 2, '#f4f1e6', .026, .021); ecrit('GHOSTLINE', -PI / 2, '#f4f1e6', .026, .021);
    // jante : voile, rebord, gorge
    const JANTE = { c: '#50555d', rough: .3, metal: .85, tint: 2 }; G.pose(tour([[J - .022, h * .3], [J - .016, h * .72], [J - .008, h * .86], [J + .004, h * .955], [J + .007, h * .99], [J + .001, h * 1.0], [J - .008, h * .97], [J - .014, h * .88], [J - .024, h * .7], [J - .034, h * .3], [J - .036, -h * .5], [J - .02, -h * .9], [J - .004, -h * .985], [J + .006, -h * .97], [J, -h * .86], [J - .022, -h * .5], [J - .022, h * .3]], 38), { ...JANTE, vif: .5 });
    if (souffle()) yield; G.pose(tour([[J - .017, h * .9], [J - .0125, h * .975], [J - .006, h * 1.004], [J + .003, h * 1.012], [J + .008, h * .995]], 42), { tint: 1, rough: .3, metal: .2 });
    // dix bâtons doubles, galbés
    const Z0 = h * .5, Z1 = h * .8; for (let i = 0; i < 10; i++) for (const s of [1, -1]) { if (souffle()) yield; const a = i / 10 * PI * 2, S = serie(5, k => { const t = k / 4, q = mix(.052, J - .012, t), an = a + s * mix(.1, .115, t) * (1 - .55 * sin(t * PI)), z = mix(Z0, Z1, t ** 1.6) + .014 * sin(t * PI), l = mix(.0085, .006, t) * (1 + 1.6 * doux(.74, 1, t)), e = mix(.022, .015, t) * (1 + .5 * doux(.74, 1, t)); return [[-l, -e], [l, -e], [l * .8, e * .3], [l * .35, e * .55], [-l * .35, e * .55], [-l * .8, e * .3]].map(([u, v]) => [cos(an) * q - sin(an) * u, sin(an) * q + cos(an) * u, z + v]); }); if (souffle()) yield; G.pose(peau(S, true, [1, 1]), { c: '#aeb4bc', rough: .32, metal: .85, vif: .7, tint: 2 }); }
    // moyeu, écrou central à créneaux, goupilles, valve
    G.pose(tour([[.05, -.02], [.066, Z0 - .03], [.066, Z0 + .008], [.058, Z0 + .018], [.04, Z0 + .02]], 32), { ...JANTE, vif: .6 }); const CR = serie(32, k => k); G.pose(peau([[.044, Z0 + .012], [.044, Z0 + .024], [.036, Z0 + .03], [.034, Z0 + .05], [.03, Z0 + .054], [.018, Z0 + .054], [.017, Z0 + .03], [.002, Z0 + .03]].map(([q, z], j) => CR.map(k => { const a = k / 32 * PI * 2, d = j > 1 && j < 5 ? ((k >> 1) % 2 < 1 ? 1 : .86) : 1; return [cos(a) * q * d, sin(a) * q * d, z]; })), true), { c: '#e2303a', rough: .28, metal: .85, vif: .8 });
    if (souffle()) yield; for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 + PI / 10; G.pose(pose(disque(.0048, .012, 0, 0, 0, 8), cos(a) * .056, sin(a) * .056, Z0 + .016), METAL); } G.pose(pose(disque(.0055, .03, 0, 0, 0, 8), 0, J - .024, h * .82, .5), OR);
    // disque ventilé : deux pistes, aubes, perçages, bol
    if (souffle()) yield; const zd = .035, rd = .2, DIS = { c: '#5f6165', rough: .45, metal: .55, tint: 4 }; for (const s of [1, -1]) { if (souffle()) yield; G.pose(tour([[.1, zd + s * .006], [.1, zd + s * .016], [rd - .003, zd + s * .016], [rd, zd + s * .013], [rd, zd + s * .006], [.1, zd + s * .006]], 30), { ...DIS, vif: .7 }); }
    for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; if (souffle()) yield; G.pose(pose(boite(.05, .003, .013), cos(a) * (rd - .028), sin(a) * (rd - .028), zd, 0, 0, a + .35), DIS); } for (let i = 0; i < 36; i++) { if (souffle()) yield; const a = i / 36 * PI * 2, q = .125 + (i % 3) * .026; G.pose(pose(peau([serie(6, k => [cos(k * PI / 3) * .0036, sin(k * PI / 3) * .0036, 0])].concat([serie(6, () => [0, 0, .0004])]), true), cos(a) * q, sin(a) * q, zd + .0163), { c: '#08090a', rough: .9 }); }
    G.pose(tour([[.045, zd + .05], [.06, zd + .045], [.082, zd + .02], [.108, zd + .018], [.108, zd - .018], [.045, zd - .02]], 32), { c: '#2b2e33', rough: .4, metal: .8 }); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; if (souffle()) yield; G.pose(pose(VIS, cos(a) * .095, sin(a) * .095, zd + .018, 0, 0, 0, 1.1), OR); }
    return G.fin();
  }
  // Parties fixes de la roue : tambour, porte-moyeu, étrier à six pistons
  function* moyeu() {
    const H = new Lot(); H.pose(tour([[.06, -.2], [.2, -.205], [.238, -.195], [.25, -.17], [.25, -.03], [.246, -.026], [.24, -.03], [.24, -.16], [.06, -.17]], 32), { c: '#1c1e22', rough: .5, metal: .3, vif: .6 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; H.pose(pose(VIS, cos(a) * .225, sin(a) * .225, -.198, PI, 0, 0, 1.1), VISX); } H.pose(tour([[.0, -.215], [.045, -.215], [.055, -.2], [.055, .0], [0, .0]], 20), ACIER);
    if (souffle()) yield; const e = serie(15, k => mix(.55, PI - .55, k / 14)), arc = (ra, rb, z0, z1, c) => H.pose(peau(e.map((a, i) => { const b = i === 0 || i === 14 ? .006 : 0; return [[ra + b, z0 + b], [rb - b, z0 + b], [rb - b, z1 - b], [ra + b, z1 - b]].map(([q, z]) => [cos(a) * q, sin(a) * q, z]); }), true, [1, 1]), c), OR2 = { c: '#c8152a', rough: .35, metal: .4, vif: .7, tint: 3 };
    if (souffle()) yield; arc(.128, .232, .056, .088, OR2); arc(.128, .232, -.018, .014, OR2); arc(.206, .238, .01, .06, OR2);
    for (let i = 0; i < 3; i++) { if (souffle()) yield; const a = mix(.85, PI - .85, i / 2); H.pose(pose(tour([[.021, .086], [.021, .091], [.017, .094], [.015, .0915], [0, .0915]], 14), cos(a) * .176, sin(a) * .176, 0), { c: '#d8dbe0', rough: .3, metal: .9 }); } for (const a of [.62, 1.22, PI - 1.22, PI - .62]) H.pose(pose(disque(.007, .012, 0, 0, 0, 8), cos(a) * .218, sin(a) * .218, .09), METAL);
    if (souffle()) yield; H.pose(tube([[-.13, .19, .06], [-.15, .2, .02], [-.15, .16, -.06], [-.1, .1, -.16]], .005, { n: 12, seg: 6 }), METAL); return H.fin();
  }

  /* ================= 10. Assemblage ================= */
  function* modele() {
    const L = new Lot(), D = new Lot(), H = new Lot(), P = new Lot(), R = [], F = new Lot(), G = new Lot();
    yield* caisse(L, D); yield* plancher(L, D); yield* aileronAvant(L, D); yield* aileronArriere(L, D, R); yield* suspension(L, D); yield* arriere(L, D, R); yield* halo(L, D); yield* retros(L, D, G); yield* membres(D); yield* capteurs(L, D); yield* pilote(H, P); F.pose(R, { vif: .8 });
    if (souffle()) yield; const V = yield* vernis();
    return { body: [[L.fin(), V, { tint: 1 }], [D.fin(), 'prop'], [F.fin(), 'rear'], [G.fin(), 'mirror'], [H.fin(), V, { tint: 1, head: 1 }], [P.fin(), 'prop', { head: 1 }]], wheel: [[(yield* roue(.42, .42)), 'prop']], hub: [[(yield* moyeu()), 'prop']], steer: { parts: [[(yield* volant()), 'prop']], at: [.4, .81, 0], tilt: -.32 }, at: [[1.35, .93, 1], [1.35, -.93, 1], [-1.35, .95, 0], [-1.35, -.95, 0]], r: .42, l: 2.3, eye: [-.13, 1.0, 0], pipes: [[-2.2, .655, 0]], sansAileron: 1 };
  }
  Cars.hd.stade = () => Decor.fini(modele()); Cars.hd.stade.etapes = modele; // etapes : la même chose, en rendant la main à la page. Rien n'est gardé : car-leger.js vide le modèle qu'il reçoit
})();
