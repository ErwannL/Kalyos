/* Objets géants et imprimés des panneaux publicitaires (stade et canyon).
   Les deux ateliers (stade-paddock.js, canyon-decor.js) partagent put, dans, boite, cyl, tige, tuyau, tour, bille :
   chaque objet se construit donc avec l'un ou l'autre. Repère : face vers +z, centre en 0, environ 2 m de haut. */
const Pubs = (() => {
  const { PI, sin, cos, abs } = Math, TAU = PI * 2, METAL = { metal: .7, rough: .38 }, LAQUE = { rough: .22 }, GOMME = { rough: .9 };
  const poly = pts => { const s = new THREE.Shape(); pts.forEach((q, i) => i ? s.lineTo(...q) : s.moveTo(...q)); return s; };
  // Plaque découpée, face avant à z + ep
  const plaque = (A, pts, ep, x, y, z, col, o = {}) => A.put(new THREE.ExtrudeGeometry(poly(pts), { depth: ep, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 1, curveSegments: 1 }).translate(x, y, z), col, o);
  const tore = (A, r, e, a, b, arc) => new THREE.TorusGeometry(r, e, A.leger ? 3 : a, A.leger ? Math.ceil(b / 2) : b, arc);
  const O = {
    fantome(A) {
      const pts = []; for (let i = 0; i <= 14; i++) { const a = PI - i / 14 * PI; pts.push([cos(a) * .82, .35 + sin(a) * .78]); } for (let i = 0; i <= 12; i++) { const x = .82 - i / 12 * 1.64; pts.push([x - .1 * sin(i), -.95 + (i % 4 < 2 ? .22 : 0)]); }
      A.put(new THREE.ExtrudeGeometry(poly(pts.reverse()), { depth: .3, bevelEnabled: true, bevelSize: .12, bevelThickness: .16, bevelSegments: 3, curveSegments: 1 }), '#eef6ff', { rough: .3, em: .12 });
      for (const s of [1, -1]) { A.bille([.17, .25, .1], s * .3 + .1, .42, .45, '#0d1a2c', { rough: .1, seg: 14 }); A.bille(.055, s * .3 + .15, .52, .54, '#fff', { em: .8, seg: 6, seg2: 5 }); }
      A.boite(1.98, .2, .56, 0, .9, .15, '#ff7a1a', { b: .06, ...LAQUE }); A.boite(.6, .3, .1, .1, .92, .46, '#ffd200', { b: .04, ...LAQUE });
      for (let i = 0; i < 4; i++) A.boite(1.1 - i * .18, .1, .1, -1.5 + i * .05, .55 - i * .42, .1, i % 2 ? '#ffd200' : '#7fe8ff', { b: .03, em: .5 });
    },
    pneu(A) {
      const r = 1.18, w = .62; A.tour([[.66, -w / 2], [r * .93, -w / 2], [r, -w * .36], [r, w * .36], [r * .93, w / 2], [.7, w / 2], [.66, w * .4]], 0, 0, .3, '#1b1c1f', { ...GOMME, seg: 36, axe: 'z' });
      if (!A.leger) for (let i = 0; i < 36; i++) for (const s of [1, -1]) A.dans(cos(i / 36 * TAU) * r, sin(i / 36 * TAU) * r, .3 + s * .15, [0, i / 36 * TAU, 0], B => B.boite(.07, .13, .26, 0, s * .03, 0, '#26272b', GOMME));
      A.put(tore(A, .98, .022, 5, 36).translate(0, 0, .3 + w / 2), '#ffd200', LAQUE); A.put(tore(A, .8, .014, 4, 36).translate(0, 0, .3 + w / 2), '#3a3b40', GOMME);
      A.tour([[.67, -.2], [.67, .28], [.62, .3], [.56, .2], [.2, .1], [.16, .2], [0, .2]], 0, 0, .3, '#c9ced3', { ...METAL, seg: 30, axe: 'z' });
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; A.tige([cos(a) * .16, sin(a) * .16, .5], [cos(a) * .6, sin(a) * .6, .56], .05, '#e4e8ea', { ...METAL, seg: 5 }); } A.cyl(.13, .1, 0, 0, .56, '#e03a1c', { axe: 'z', seg: 6, ...METAL });
    },
    cone(A) {
      A.dans(.1, -1, .45, [0, -.12], B => { B.boite(1.35, .14, 1, 0, .07, 0, '#1b1c1f', { b: .05, ...GOMME }); const R = y => .46 - y * .19; [[.12, .55, '#ff5a14'], [.55, 1, '#f3f5f6'], [1, 1.42, '#ff5a14'], [1.42, 1.75, '#f3f5f6'], [1.75, 2.1, '#ff5a14']].forEach(([a, b, c]) => B.cyl(R(a), b - a, 0, (a + b) / 2, 0, c, { r2: R(b), seg: 24, ...LAQUE })); });
      for (let i = 0; i < 9; i++) { const a = -2.75 + i * .235, q = 1.45; A.dans(cos(a) * q + .1, sin(a) * q * .55 - .1, .12, [0, (a + PI / 2) * .8], B => B.boite(.36, .22, .3, 0, 0, 0, i % 2 ? '#fff' : '#d4200f', { b: .05, ...LAQUE })); }
    },
    cerveau(A) {
      A.bille([1.02, .76, .5], 0, .05, .3, '#c9527a', { rough: .5, seg: 20, seg2: 12 });
      for (const s of [1, -1]) for (let k = 0; k < 6; k++) { const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14, la = -1.05 + k * .42 + .13 * sin(u * 17 + k * 2), lo = .1 + u * 1.45; pts.push([s * sin(lo) * cos(la) * 1.06, .05 + sin(la) * .82, .3 + cos(lo) * cos(la) * .56]); } A.tuyau(pts, .125, k % 2 ? '#ff9dbb' : '#f787ab', { rough: .32, seg: 6, pas: 28 }); }
      A.bille([.42, .28, .3], .62, -.68, .25, '#e06d95', { rough: .4, seg: 12 }); A.tuyau([[.3, -.6, .25], [.36, -.9, .25], [.5, -1.1, .2]], .13, '#e06d95', { rough: .4, pas: 6 });
      for (let i = 0; i < 6; i++) { const a = .35 + i * .49; A.tige([cos(a) * 1.05, .1 + sin(a) * .8, .25], [cos(a) * 1.4, .1 + sin(a) * 1.14, .25], .02, '#cfd6da', METAL); A.bille(.075, cos(a) * 1.43, .1 + sin(a) * 1.17, .25, '#7fe8ff', { em: 1.5, seg: 8, seg2: 6 }); }
    },
    plus1(A) {
      A.dans(0, 0, .1, [0, .06], B => { for (const [z, c, g] of [[0, '#7d1408', .07], [.22, '#ff3d1c', 0]]) { plaque(B, [[-.22 - g, -.72 - g], [.22 + g, -.72 - g], [.22 + g, -.22 - g], [.72 + g, -.22 - g], [.72 + g, .22 + g], [.22 + g, .22 + g], [.22 + g, .72 + g], [-.22 - g, .72 + g], [-.22 - g, .22 + g], [-.72 - g, .22 + g], [-.72 - g, -.22 - g], [-.22 - g, -.22 - g]], .24, -.62, -.05, z, c, LAQUE); plaque(B, [[-.3 - g, -1.15 - g], [.28 + g, -1.15 - g], [.28 + g, 1.2 + g], [-.12 - g, 1.2 + g], [-.62 - g, .78 + g], [-.62 - g, .3 - g], [-.3 - g, .52 - g]], .24, .75, 0, z, c, LAQUE); } });
      for (let i = 0; i < 5; i++) A.boite(.13, .13, .13, -1.3 + i * .14, -.95 + (i % 2) * .16, .3, '#14212e', { b: .02 });
    },
    radar(A) {
      A.dans(0, 0, .25, [0, 0, -.12], B => { B.tour([[0, -.22], [.5, -.16], [.95, .08], [1.12, .3], [1.08, .32], [.9, .13], [.48, -.08], [0, -.13]], 0, 0, 0, '#e6ecef', { ...LAQUE, seg: 32, axe: 'z' }); for (const [r, z] of [[.42, .0], [.78, .12], [1.1, .33]]) B.put(tore(A, r, .02, 5, 36).translate(0, 0, z), '#5dffa0', { em: 1.3 }); for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + .5; B.tige([cos(a) * .95, sin(a) * .95, .18], [0, 0, .85], .025, '#98a3ab', METAL); } B.bille(.16, 0, 0, .87, '#ff3d1c', { em: 1, seg: 12 }); });
      for (let i = 0; i < 9; i++) { const a = PI * (.08 + i * .105); A.tige([cos(a) * 1.2, sin(a) * 1.2, .2], [cos(a) * 1.52, sin(a) * 1.52, .2], .035, '#5dffa0', { em: 1.2, seg: 5 }); }
    },
    // --- canyon : posés sur le dessin de l'affiche
    bouteille(A) {
      A.dans(0, -.1, .35, [0, -.1], B => { B.tour([[0, -1.9], [.5, -1.9], [.58, -1.78], [.58, -.75], [.5, -.45], [.56, 0], [.56, .45], [.34, 1], [.21, 1.4], [.2, 1.95], [.24, 1.97], [.24, 2.08], [.18, 2.1]], 0, 0, 0, '#5a140c', { rough: .08, seg: 24 }); B.tour([[.575, -.62], [.575, .38]].map(([r, y]) => [r + .02, y]), 0, 0, 0, '#f7e6bd', { rough: .5, seg: 24 }); B.tour([[.6, -.36], [.6, .12]], 0, 0, 0, '#c93a26', { rough: .5, seg: 24 });
        B.tour([[.27, 2.04], [.27, 2.2], [.2, 2.26], [0, 2.27]], 0, 0, 0, '#e2bd48', { ...METAL, seg: 20 }); for (let i = 0; i < 26; i++) { const a = i * 2.4; B.bille(.035, cos(a) * .59, -1.7 + (i * .37 % .9), sin(a) * .59, '#ffd9c9', { rough: .05, seg: 5, seg2: 4 }); } });
      for (let i = 0; i < 5; i++) A.bille(.09 + .03 * (i % 3), -.75 + (i % 2) * .16, -.9 + i * .52, .35, '#ffe9c0', { rough: .1, seg: 9, seg2: 7, em: .2 });
    },
    burger(A) {
      const R = 1.5; A.dans(0, 0, .3, [0, .03, .1], B => { const disque = (k, y, h, c, o) => B.tour([[0, y], [R * k * .96, y], [R * k, y + h * .3], [R * k, y + h * .7], [R * k * .96, y + h], [0, y + h]], 0, 0, 0, c, { seg: 26, ...o });
        A.m.multiply(new THREE.Matrix4().makeScale(1, 1, .5)); disque(.95, -.85, .4, '#c98236', { rough: .55 }); disque(1.02, -.45, .32, '#4b2413', { rough: .85 }); disque(.99, .02, .13, '#d8321d', { rough: .25 });
        for (let i = 0; i < 22; i++) { const a = i / 22 * PI; B.bille([.22, .07, .22], cos(a) * R * 1.0, -.03 + .04 * sin(i * 4), sin(a) * R * 1.0, i % 2 ? '#69b53a' : '#4f9a2a', { rough: .5, seg: 7, seg2: 5 }); }
        for (let i = 0; i < 5; i++) { const a = .45 + i * .56; B.dans(cos(a) * R * .9, -.16, sin(a) * R * .9, [PI / 2 - a], D => D.boite(.62, .32, .3, 0, 0, 0, '#ffc62e', { rough: .35, b: .06 })); }
        B.tour([[0, 1.02], [.5, .98], [1, .8], [1.36, .5], [1.47, .25], [1.4, .15], [0, .15]].reverse(), 0, 0, 0, '#d68d3b', { rough: .38, seg: 28 }); for (let i = 0; i < 34; i++) { const a = (i * .618 % 1) * PI, q = .25 + (i * .37 % 1) * .95; B.bille([.055, .025, .035], cos(a) * q, .3 + .74 * Math.sqrt(Math.max(0, 1 - (q / 1.45) ** 2)) , sin(a) * q, '#fff0cf', { seg: 5, seg2: 4 }); } });
    },
    pneuserpent(A) {
      A.dans(0, 0, 0, 0, B => O.pneu(B), 1.35); const pts = []; for (let i = 0; i <= 22; i++) { const a = 2.6 - i * .33, q = 1.72 + .1 * sin(i); pts.push([cos(a) * q, sin(a) * q, .55 + .25 * cos(i * .8)]); } A.tuyau(pts, .15, '#4fae3e', { rough: .35, seg: 8, pas: 60 }); const e = pts[0]; A.bille([.27, .2, .2], e[0] - .02, e[1] + .14, e[2] + .06, '#4fae3e', { rough: .35, seg: 12 }); for (const s of [1, -1]) A.bille(.05, e[0] + s * .12, e[1] + .22, e[2] + .2, '#ffd23a', { em: .8, seg: 7, seg2: 5 }); A.tige([e[0], e[1] + .05, e[2] + .2], [e[0] - .05, e[1] - .1, e[2] + .5], .02, '#e0301c');
    },
    soucoupe(A) {
      A.dans(0, 0, .5, [0, .12, .22], B => { B.tour([[0, -.3], [.6, -.28], [1.5, -.06], [1.62, .02], [1.5, .1], [.72, .28], [0, .3]], 0, 0, 0, '#b9c4cc', { ...METAL, seg: 32 }); B.put(new THREE.SphereGeometry(.7, 20, 8, 0, TAU, 0, PI / 2).scale(1, .95, 1).translate(0, .24, 0), '#7dff9a', { rough: .05, em: .5 }); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; B.bille(.09, cos(a) * 1.42, .1, sin(a) * 1.42, i % 2 ? '#fff3a0' : '#7dff9a', { em: 1.8, seg: 7, seg2: 5 }); } B.cyl(.42, .12, 0, -.34, 0, '#d8ffe0', { em: 1.8, seg: 18 }); B.bille([.22, .3, .2], 0, .55, .2, '#4d9a5a', { seg: 10 }); });
    },
    piment(A) {
      const f = new THREE.CatmullRomCurve3([[-.95, 1.25, .3], [-.98, .55, .42], [-.7, -.3, .48], [0, -.95, .42], [.95, -1.2, .28], [1.5, -1.1, .22]].map(q => new THREE.Vector3(...q))), n = 26; let p = f.getPoint(0); const R = t => .44 * Math.sin(Math.min(1, t * 5 + .55) * PI / 2) * (1 - t) ** .62 + .02;
      for (let i = 1; i <= n; i++) { const q = f.getPoint(i / n); A.tige([p.x, p.y, p.z], [q.x, q.y, q.z], R((i - 1) / n), '#d4281a', { rough: .14, seg: 16, r2: R(i / n) }); p = q; }
      A.bille([.46, .2, .44], -.95, 1.28, .3, '#4d7a2a', { rough: .5, seg: 14 }); A.tuyau([[-.95, 1.3, .3], [-.9, 1.7, .32], [-.6, 1.95, .3]], .09, '#5d8c33', { pas: 8 });
      for (let i = 0; i < 5; i++) { const x = -1.55 + i * .62; A.dans(x, -1.75 + abs(i - 2) * .06, .22, [0, (i - 2) * -.1], B => { plaque(B, [[-.28, 0], [.28, 0], [.32, .4], [.08, .95 + (i % 2) * .25], [0, .55], [-.2, .75], [-.32, .35]], .08, 0, 0, 0, '#ff7a14', { em: .9 }); plaque(B, [[-.15, 0], [.15, 0], [.16, .28], [0, .55], [-.17, .25]], .06, 0, .03, .1, '#ffd23a', { em: 1.3 }); }); }
    },
    antenne(A) {
      const y0 = -2.1, y1 = 1.7, k = y => .72 - (y - y0) / (y1 - y0) * .6; const C = [[1, 1], [-1, 1], [-1, -.4], [1, -.4]]; for (const [a, b] of C) A.tige([a * k(y0), y0, .45 + b * k(y0) * .45], [a * k(y1), y1, .45 + b * k(y1) * .45], .05, '#d8dcde', METAL); for (let i = 0; i < 7; i++) { const a = y0 + i * (y1 - y0) / 7, b = a + (y1 - y0) / 7; for (const s of [1, -1]) A.tige([s * k(a), a, .45 + k(a) * .45], [-s * k(b), b, .45 + k(b) * .45], .028, i % 2 ? '#d4281a' : '#eef0f1', METAL); }
      A.bille(.14, 0, y1 + .14, .45, '#ff3d1c', { em: 2.2, seg: 10 }); for (const [r, w] of [[.5, .05], [.9, .06], [1.3, .07]]) for (const s of [0, PI]) A.put(tore(A, r, w, 6, 14, 1.3).rotateZ(s - .65).translate(0, y1 + .12, .45), '#b3281c', { em: .7, rough: .3 });
    },
    lune(A) {
      const p = []; for (let i = 0; i <= 18; i++) { const a = .75 + i / 18 * 4.8; p.push([cos(a) * .95, sin(a) * .95]); } for (let i = 18; i >= 0; i--) { const a = 1.0 + i / 18 * 4.28; p.push([.38 + cos(a) * .72, .02 + sin(a) * .78]); } A.put(new THREE.ExtrudeGeometry(poly(p), { depth: .3, bevelEnabled: true, bevelSize: .03, bevelThickness: .04, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, .1), '#ffd977', { em: .75, rough: .4 });
      for (let i = 0; i < 11; i++) { const a = 1.1 + i * .41; A.bille(.06, cos(a) * .84, sin(a) * .84, .48, '#fff6d0', { em: 2, seg: 7, seg2: 5 }); } for (const [x, y, s] of [[1.05, .75, .26], [.75, -.15, .18]]) { const q = []; for (let i = 0; i < 10; i++) { const a = PI / 2 + i * PI / 5, r = i % 2 ? s * .42 : s; q.push([cos(a) * r, sin(a) * r]); } plaque(A, q, .1, x, y, .25, '#7fe8ff', { em: 1.1 }); }
    },
    coupe(A) {
      A.tour([[.62, -1.5], [.62, -1.15], [.3, -1.05], [.13, -.7], [.16, -.35], [.55, -.05], [.78, .5], [.84, 1], [.76, 1], [.6, .4], [0, .1]], 0, 0, .75, '#f0c02c', { metal: .85, rough: .2, seg: 26 }); for (const s of [1, -1]) A.tuyau([[s * .8, .8, .75], [s * 1.25, .85, .75], [s * 1.2, .3, .75], [s * .62, .05, .75]], .07, '#f0c02c', { metal: .85, rough: .2, pas: 14 }); A.boite(1.5, .3, 1.2, 0, -1.65, .75, '#17171b', { b: .05 });
    }
  };

  // ---- Imprimés du stade : bâche tendue, dégradés, trame, raccords, coulures et poussière
  const IMP = [['GHOSTLINE', '#0c1826', '#27507a', '#ffd200', 'COURS APRÈS TON FANTÔME'], ['NEURO PNEUS', '#ffc400', '#ff8a00', '#14212e', 'ILS APPRENNENT TA TRAJECTOIRE'], ['APEX', '#b3190c', '#ff5a2a', '#ffffff', "L'ÉCOLE DU VIRAGE PARFAIT"], ['60 CERVEAUX', '#0d3f8a', '#2aa0e8', '#ffffff', 'UN SEUL VAINQUEUR'], ['GÉNÉRATION +1', '#eef2f4', '#b9cbd6', '#d4260f', 'CHAQUE ESSAI COMPTE'], ['CAPTEUR 9', '#0b4530', '#27a06a', '#ffffff', 'IL VOIT LE MUR AVANT TOI']];
  let mat = null;
  function dessin(g, W, H) {
    const w = 1024, h = 182, cx = W / 2 / w, cy = H / 3 / h; let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
    IMP.forEach(([nom, a, b, encre, slogan], k) => {
      g.save(); g.setTransform(cx, 0, 0, cy, (k % 2) * W / 2, Math.floor(k / 2) * H / 3); g.beginPath(); g.rect(0, 0, w, h); g.clip();
      let d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, b); d.addColorStop(.45, a); d.addColorStop(1, a); g.fillStyle = d; g.fillRect(0, 0, w, h);
      d = g.createRadialGradient(170, 90, 5, 170, 90, 250); d.addColorStop(0, '#ffffffb0'); d.addColorStop(1, '#ffffff00'); g.fillStyle = d; g.fillRect(0, 0, 430, h);
      g.globalAlpha = .16; g.fillStyle = b; for (let i = 0; i < 9; i++) { const x = 330 + i * 86; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 24 + i * 3, h); g.lineTo(x + 144 + i * 3, 0); g.lineTo(x + 120, 0); g.fill(); }
      g.globalAlpha = .3; g.fillStyle = encre; for (let y = 0; y < 17; y++) for (let x = 0; x < 34; x++) { const q = 4.4 * (1 - x / 34); g.beginPath(); g.arc(w - x * 10 - (y % 2) * 5, y * 11, q, 0, TAU); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = encre; g.fillRect(330, 138, 664, 3); g.font = '700 26px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; try { g.letterSpacing = '3px'; } catch (e) {} g.fillText(slogan, 332, 158); try { g.letterSpacing = '0px'; } catch (e) {}
      // usure : raccords des lés, coulures sous le cadre, poussière projetée par les voitures, traces de gomme
      for (const x of [341, 683]) { g.fillStyle = '#00000038'; g.fillRect(x - 1, 0, 2, h); g.fillStyle = '#ffffff30'; g.fillRect(x + 1, 0, 2, h); }
      for (let i = 0; i < 60; i++) { const x = r() * w, l = 10 + r() * 70; d = g.createLinearGradient(0, 0, 0, l); d.addColorStop(0, `rgba(30,24,16,${.06 + r() * .16})`); d.addColorStop(1, 'rgba(30,24,16,0)'); g.fillStyle = d; g.fillRect(x, 0, 1 + r() * 4, l); }
      d = g.createLinearGradient(0, h, 0, h - 70); d.addColorStop(0, 'rgba(74,62,46,.5)'); d.addColorStop(1, 'rgba(74,62,46,0)'); g.fillStyle = d; g.fillRect(0, h - 70, w, 70);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(28,24,20,${.1 + r() * .35})`; g.beginPath(); g.arc(r() * w, h - r() * r() * h * .9, .6 + r() * 1.8, 0, TAU); g.fill(); }
      for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(255,255,255,${.1 + r() * .16})`; g.lineWidth = 1; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + r() * 60, y + r() * 14 - 7); g.stroke(); }
      g.restore();
    });
  }
  function matiere(ctx) {
    if (mat) return mat; const p = ctx.level() ? 1 : .5, t = ctx.tex(2048 * p, 1024 * p, dessin); if (document.fonts) document.fonts.load('700 26px "Saira Condensed"').then(() => t.redraw()).catch(() => {});
    return mat = ctx.std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .16, roughness: .42, side: THREE.DoubleSide, envMapIntensity: .6 });
  }
  // Bâche légèrement gondolée, fixée sur ses bords : un seul maillage pour toutes les pubs du circuit
  function baches(ctx, L, l, h, y, z) {
    if (!L.length) return null; const nu = 36, nv = 4, p = [], u = [], id = [], M = new THREE.Matrix4(), v = new THREE.Vector3();
    L.forEach(({ x: X, y: Y, z: Z, h: a, k }, q) => { M.makeRotationY(a).setPosition(X, Z, -Y); const base = p.length / 3, u0 = (k % 2) / 2, v0 = 1 - Math.floor(k / 2) / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv, e = Math.min(1, 8 * Math.min(s, 1 - s)) * Math.min(1, 4 * t * (1 - t) + .15); v.set((s - .5) * l, y + (t - .5) * h, z + e * (.022 * sin(s * 41 + q * 2 + t * 2.2) + .016 * sin(s * 17 - t * 3 + q))).applyMatrix4(M); p.push(v.x, v.y, v.z); u.push(u0 + (.002 + s * .996) / 2, v0 - (1 - (.004 + t * .992)) / 3); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const A = base + j * (nu + 1) + i, B = A + nu + 1; id.push(A, A + 1, B, A + 1, B + 1, B); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(id); g.computeVertexNormals(); const o = new THREE.Mesh(g, matiere(ctx)); o.receiveShadow = true; return o;
  }
  return { O, baches };
})();
