/* Petits souvenirs posés sur le toit (récompenses des circuits à tas, voir TOITS dans profil.js). Trois modèles légers, une copie par voiture affichée.
   Chapeaux.poser(piste, id, { x, y, h, alt, tang, roll }) à chaque image et par voiture, puis Chapeaux.fin() : le reste est caché. */
const Chapeaux = (() => {
  // Où les poser sur chaque voiture : avant (+), hauteur, taille
  const TOIT = { stade: [-.6, 1.13, .95], tokyo: [-.5, 1.24, 1], touge: [-.45, 1.27, 1], canyon: [-.6, 1.29, 1.05], boue: [-.2, 1.74, 1.15] };
  let W = null, modeles = null, E, Q, V, R; const pile = {}, n = {};
  function construire() {
    const T = THREE, mat = (c, r = .7, m = 0) => { const k = new T.MeshStandardMaterial({ color: new T.Color(c).convertSRGBToLinear(), roughness: r, metalness: m }); return k; }, piece = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; return o; }, groupe = (...L) => { const g = new T.Group(); g.add(...L); return g; };
    const noir = mat('#1b1c22', .55), rouge = mat('#d6281e', .6), vert = mat('#2f8a3a'), gomme = mat('#17181b', .9), jante = mat('#c9ced4', .35, .8);
    const haut = groupe(piece(new T.CylinderGeometry(.36, .36, .035, 28), noir, 0, .02), piece(new T.CylinderGeometry(.245, .22, .34, 28), noir, 0, .2), piece(new T.CylinderGeometry(.231, .226, .075, 28), rouge, 0, .075), piece(new T.SphereGeometry(.032, 10, 8), mat('#e8262a', .35), .2, .13, .11), piece(new T.ConeGeometry(.05, .15, 5), vert, .21, .15, .02, 0, 0, -.9), piece(new T.ConeGeometry(.05, .15, 5), vert, .2, .1, .17, 0, .6, -1.5)); haut.children.forEach(o => { o.position.applyAxisAngle(new T.Vector3(1, 0, 0), .1); o.rotation.x += .1; });
    const pneu = groupe(piece(new T.TorusGeometry(.25, .105, 14, 30), gomme, 0, .1, 0, Math.PI / 2), piece(new T.TorusGeometry(.162, .022, 8, 26), jante, 0, .15, 0, Math.PI / 2), piece(new T.TorusGeometry(.252, .012, 6, 30), mat('#ffb52e', .5), 0, .2, 0, Math.PI / 2));
    const F = new T.CircleGeometry(.085, 5), teintes = ['#d8531e', '#e8a020', '#b8301c', '#7d9a2c'].map(c => { const m = mat(c, .8); m.side = T.DoubleSide; return m; }), couronne = groupe(piece(new T.TorusGeometry(.27, .03, 6, 26), mat('#5b3d22', .9), 0, .06, 0, Math.PI / 2)); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, k = i * 7 % 5 / 5; couronne.add(piece(F, teintes[i * 3 % 4], Math.cos(a) * (.27 + .03 * k), .08 + .06 * k, Math.sin(a) * (.27 + .03 * k), .5 + k, -a, .7 - k)); }
    modeles = { bonhomme: haut, pneu, feuilles: couronne }; if (typeof Carriere !== 'undefined') Object.assign(modeles, Carriere.toits(T, mat, piece, groupe)); E = new T.Euler(); Q = new T.Quaternion(); V = new T.Vector3(); R = new T.Quaternion();
  }
  function poser(T, id, p) {
    if (!W?.scene || typeof THREE === 'undefined') return; if (!modeles) construire(); if (!modeles[id]) return; const L = pile[id] ||= [], i = n[id] = (n[id] || 0) + 1; let g = L[i - 1]; if (!g) { g = L[i - 1] = modeles[id].clone(); } if (g.parent !== W.scene) W.scene.add(g); /* scène neuve après une toile neuve */
    const [av, h, s] = TOIT[T.theme] || TOIT.tokyo, co = Math.cos(p.h), si = Math.sin(p.h), z = (a, b) => Sim.zAt(T, a, b) || 0, pente = T.Z ? Math.atan2(z(p.x + co * 1.3, p.y + si * 1.3) - z(p.x - co * 1.3, p.y - si * 1.3), 2.6) : 0;
    const as = p.as; Q.setFromEuler(E.set(as ? as.roulis : 0, p.h, as ? as.tang : pente + (p.tang || 0), 'YZX')); R.setFromEuler(E.set(p.roll || 0, 0, 0)); Q.multiply(R); V.set(av, h, 0).applyQuaternion(Q); if (as) g.position.set(as.x + V.x, as.z + V.y, -as.y + V.z); else g.position.set(p.x + V.x, z(p.x, p.y) + .03 + (p.alt || 0) + V.y, -p.y + V.z); g.quaternion.copy(Q); g.scale.setScalar(s); g.visible = true;
  }
  function fin() { for (const id in pile) { for (let i = n[id] || 0; i < pile[id].length; i++) pile[id][i].visible = false; n[id] = 0; } }
  return { init(o) { W = o.world; }, poser, fin };
})();
