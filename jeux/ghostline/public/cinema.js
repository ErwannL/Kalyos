/* Caméras de cinéma : présentation du circuit, retransmission, décor des menus, arrivée.
   Aucun rendu et aucune dépendance à three : chaque fonction rend { eye: [x, y, z], look: [x, y, z], fov } dans le repère
   three (x, altitude, -y), à donner telle quelle à world.camera('libre', ...).

   Cinema.intro(track, t)              présentation en trois plans, null une fois finie (Cinema.INTRO secondes)
   Cinema.tele(track, voiture, mem)    réalisation télé ; mem = objet vide gardé d'une image à l'autre, un par vue
   Cinema.menu(track, t)               plans lents en boucle ; champ `voile` 0..1 en plus : fondu conseillé entre deux plans
   Cinema.podium(track, voiture, t)    tour de la voiture à l'arrivée
   Le champ `coupe` vaut vrai sur la première image d'un nouveau plan.

   Règle de sécurité : une caméra est soit dans le couloir de la route (sous 4,8 m : sous les portiques, câbles et viaducs),
   soit à plus de 45 m à la verticale de l'axe. Elle ne peut donc jamais entrer dans un mur, un immeuble ou une falaise. */
const Cinema = (() => {
  const INTRO = 5.6, PLAN = 7, HAUT = 50;
  const borne = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, doux = t => { t = borne(t, 0, 1); return t * t * (3 - 2 * t); };
  // Départ et arrivée très adoucis : la caméra se pose
  const pose = t => { t = borne(t, 0, 1); return Math.min(1, t * t * t * (t * (6 * t - 15) + 10)); };

  /* ---------- la route ---------- */
  // Position du mètre s ramenée sur la route existante (une course en ligne a deux bouts)
  function indice(T, s) { const n = T.N; if (!T.open) return (s % n + n) % n; if (s > n / 2 && s > T.coupe) s -= n; s = borne(s, -(n - 1 - T.coupe) + 3, T.coupe - 3); return s < 0 ? s + n : s; }
  // Au-dessus d'un tremplin ou d'un obstacle, la caméra monte assez pour ne jamais entrer dedans ; elle contourne les arbres
  function degager(T, i, off, h) {
    if (h > 6) return [off, h]; const s = T.S[i]; let b = h + Sim.rampe(T, s, off);
    for (const o of T.objets) { if (Math.abs(o.i - i) > o.L / 2 + 3 || Math.abs(o.off - off) > o.L / 2 + 1.2) continue; if (o.haut > 4) off = o.off + (o.off > 0 ? -1 : 1) * 3.2; else b = Math.max(b, o.haut + .9); } return [off, b];
  }
  // Point à l'écart `off` (gauche positive) et à la hauteur h au-dessus de la route
  function point(T, s, off, h) {
    const u = indice(T, s), i = Math.floor(u) % T.N, f = u - Math.floor(u), j = (i + 1) % T.N; if (T.plus) [off, h] = degager(T, i, off, h); const k = (a, b) => a + (b - a) * f, tx = k(T.TX[i], T.TX[j]), ty = k(T.TY[i], T.TY[j]);
    return [k(T.X[i], T.X[j]) - ty * off, (T.Z ? k(T.Z[i], T.Z[j]) : 0) + h, -(k(T.Y[i], T.Y[j]) + tx * off)];
  }
  const sol = (T, x, y, i) => { const z = T.Z ? Sim.zAt(T, x, y) : 0; return z === null ? T.Z[i] : z; };
  const vue = (eye, look, fov) => ({ eye, look, fov });
  const largeur = T => T.hw - .25; // écart maximal des caméras de bord de piste

  /* ---------- repérage, une fois par circuit ---------- */
  const fiches = new WeakMap();
  function fiche(T) {
    let f = fiches.get(T); if (f) return f;
    const fin = T.open ? T.fin : T.N, a = Math.min(90, fin * .1), b = fin - (T.open ? 30 : 90), virage = i => { let k = 0; for (let j = -14; j <= 14; j += 2) k += T.K[Math.round(indice(T, i + j))]; return k / 15; };
    // moment fort : le virage le plus serré, avec un bonus au relief ; s'y ajoutent d'autres virages bien espacés et la plus longue ligne droite
    const notes = []; for (let i = a; i < b; i += 5) { const k = virage(i), p = T.G ? Math.abs(T.G[Math.round(i)]) : 0; notes.push([Math.abs(k) + p * .12 + (T.sauts?.some(j => !j.bosse && Math.abs(j.s + 12 - T.S[Math.round(i)]) < 3) ? .06 : 0), i, Math.sign(k) || 1]); } notes.sort((p, q) => q[0] - p[0]);
    const forts = []; for (const n of notes) if (forts.length < 4 && forts.every(q => Math.abs(q[1] - n[1]) > fin * .14)) forts.push(n);
    let droite = 0, long = 0, run = 0; for (let i = 0; i < fin; i++) { if (Math.abs(T.K[i]) < .004) run++; else run = 0; if (run > long) { long = run; droite = i - run / 2; } }
    f = { fin, forts: forts.length ? forts : [[0, fin * .4, 1]], droite: Math.round(droite) }; fiches.set(T, f); return f;
  }

  /* ---------- présentation avant le départ ---------- */
  let dernier = -1;
  function intro(T, t) {
    if (t >= INTRO) { dernier = -1; return null; } const F = fiche(T), [, m, c] = F.forts[0], n = t < 1.75 ? 0 : t < 3.55 ? 1 : 2; let r;
    if (n === 0 && (T.theme === 'tokyo' || T.theme === 'touge')) { // la nuit, de l'arrière de la grille : de face, les phares éblouissent sur la route mouillée
      const u = t / 1.75, e = u * .75 + doux(u) * .25; r = vue(point(T, mix(-33, -19, e), mix(4.6, 3.9, e), mix(.8, 1.5, e)), point(T, mix(-7, 4, e), mix(-.6, .6, e), mix(1.1, 1.7, e)), mix(44, 52, e));
    } else if (n === 0) { // la grille vue de face, au ras du sol
      const u = t / 1.75, e = u * .75 + doux(u) * .25; r = vue(point(T, mix(25, 13, e), mix(4.2, 2.6, e), mix(.75, 1.35, e)), point(T, mix(-12, -7, e), mix(-1, .4, e), .9), mix(46, 38, e));
    } else if (n === 1) { // le moment fort, à bonne vitesse, de l'intérieur vers l'extérieur du virage
      const u = (t - 1.75) / 1.8; r = vue(point(T, mix(m - 52, m - 8, u), mix(-c, c, doux(u)) * largeur(T) * .55, mix(4.6, 2.4, doux(u))), point(T, mix(m - 18, m + 22, u), 0, .8), mix(62, 54, u));
    } else { // plongée depuis le ciel jusque derrière la grille
      const u = Math.min(1, pose((t - 3.55) / 2.05)), v = 1 - (1 - u) ** 1.7; r = vue(point(T, mix(-46, -14.5, v), 0, mix(74, 2.9, v)), point(T, mix(34, 4, v), 0, mix(0, 1.1, v)), mix(44, 60, u));
    }
    r.coupe = n !== dernier || t === 0; dernier = n; r.plan = n; return r;
  }

  /* ---------- retransmission ---------- */
  // La caméra voit-elle la voiture sans quitter le couloir de la route ? (marge : bas-côtés dégagés)
  function visible(T, x, y, a, b) { const l = Math.hypot(x - a, y - b), n = Math.ceil(l / 5); for (let i = 1; i < n; i++) if (Sim.dist(T, x + (a - x) * i / n, y + (b - y) * i / n) > T.hw + 1.2) return false; return true; }
  const ORDRE = ['bas', 'moyen', 'embarque', 'grue', 'bas', 'helico', 'moyen', 'bas', 'flanc', 'grue', 'moyen', 'face'];
  const HAUTEUR = { bas: 1.15, moyen: 2.3, grue: 4.5 }, DUREE = { embarque: 2.6, flanc: 2.2, face: 1.9, helico: 4 };
  function choisir(T, v, m) {
    for (let essai = 0; essai < 4; essai++) {
      const type = ORDRE[m.n++ % ORDRE.length];
      if (DUREE[type]) { if (type === 'helico' || v.vf > 9) { m.type = type; m.fin = m.t + DUREE[type]; return; } continue; }
      const loin = borne(v.vf * 2, 42, 115);
      for (let d = loin; d > 24; d -= 9) {
        const s = v.idx + d; if (T.open && s < T.N - (T.N - 1 - T.coupe) && s > T.fin + 165) continue;
        const k = T.K[Math.round(indice(T, s)) % T.N], cote = Math.abs(k) > .006 ? -Math.sign(k) : (m.n % 2 ? 1 : -1), e = point(T, s, cote * largeur(T), HAUTEUR[type]);
        if (visible(T, v.x, v.y, e[0], -e[2])) { m.type = type; m.eye = e; m.fin = m.t + 9; m.pres = 1e9; return; }
      }
    }
    m.type = 'embarque'; m.fin = m.t + 2;
  }
  function tele(T, v, m) {
    const t = v.t ?? performance.now() / 1000; if (m.t === undefined || t < m.t - .5) { m.n = m.n || 0; m.t = t; m.type = null; } const dt = Math.min(.1, Math.max(0, t - m.t)); m.t = t;
    const co = Math.cos(v.h), si = Math.sin(v.h), saut = m.x !== undefined && Math.hypot(v.x - m.x, v.y - m.y) > 25; m.x = v.x; m.y = v.y;
    if (m.type && m.eye) { // caméra fixe : on la garde tant que la voiture reste visible et proche
      const d = Math.hypot(v.x - m.eye[0], v.y + m.eye[2]); m.pres = Math.min(m.pres, d); m.cache = visible(T, v.x, v.y, m.eye[0], -m.eye[2]) ? 0 : (m.cache || 0) + dt; if (d > m.pres + 38 || m.cache > .22) m.fin = Math.min(m.fin, t);
    }
    let coupe = false; if (!m.type || t >= m.fin || saut) { m.eye = null; m.cache = 0; choisir(T, v, m); coupe = true; }
    const z = sol(T, v.x, v.y, v.idx) + (v.alt || 0) * .85;
    // point attaché à la voiture : a mètres devant, b à gauche, ramené dans la route
    const embarque = (a, b, h) => { let k = 1, x, y; do { x = v.x + (co * a - si * b) * k; y = v.y + (si * a + co * b) * k; k -= .12; } while (k > .4 && Sim.dist(T, x, y) > T.hw + .3); return [x, sol(T, x, y, v.idx) + h, -y]; };
    let r; if (m.type === 'embarque') r = vue(embarque(-4.6, 1.5, 1.05), embarque(12, -.6, .9), 72);
    else if (m.type === 'flanc') r = vue(embarque(-1.2, 2.5, .72), embarque(5, .2, .75), 66);
    else if (m.type === 'face') r = vue(embarque(5.4, -.9, .85), embarque(-2, .3, .75), 58);
    else if (m.type === 'helico') { const u = 1 - (m.fin - t) / DUREE.helico; r = vue(point(T, v.idx - mix(20, 8, u), 0, HAUT + 4), point(T, v.idx + 9, 0, .5), mix(38, 26, doux(u))); }
    else {
      const e = m.eye, av = borne(v.vf * .05, 0, 2.6), look = [v.x + co * av, z + .65, -(v.y + si * av)], d = Math.hypot(v.x - e[0], v.y + e[2], z - e[1]), but = borne(2 * Math.atan((m.type === 'bas' ? 3.4 : 4.4) / Math.max(1, d)) * 57.3, 13, 64);
      m.fov = coupe ? but * 1.12 : mix(m.fov, but, 1 - Math.exp(-dt * (but > m.fov ? 7 : 2.6))); // le cadreur zoome avec un léger retard
      const w = d * .0032; look[1] += Math.sin(t * 1.9) * w; look[0] += Math.sin(t * 1.3) * w; r = vue(e.slice(), look, m.fov);
    }
    r.coupe = coupe; r.type = m.type; return r;
  }

  /* ---------- décor des menus ---------- */
  function menu(T, t) {
    const F = fiche(T), n = Math.floor(t / PLAN), u = t / PLAN - n, k = n % 7, V = i => F.forts[i % F.forts.length], L = largeur(T); let r;
    if (k === 0) r = vue(point(T, mix(-34, -20, u), mix(-3.4, -2.2, u), mix(1.1, 1.7, u)), point(T, 22, 1, 2.2), 52);
    else if (k === 1) { const s = V(0)[1]; r = vue(point(T, mix(s - 70, s - 34, u), 0, HAUT + 6), point(T, mix(s + 4, s + 16, u), 0, 0), 48); }
    else if (k === 2) r = vue(point(T, F.droite - 20, mix(-L, L, doux(u)) * .9, 1.4), point(T, F.droite + 45, 0, 3.2), 44);
    else if (k === 3) { const [, s, c] = V(1); r = vue(point(T, mix(s + 26, s + 17, u), -c * L * .7, mix(1.2, 3, u)), point(T, s - 14, 0, 1.6), 50); }
    else if (k === 4) r = vue(point(T, mix(50, 34, u), 0, HAUT + 14), point(T, mix(-6, -2, u), 0, 0), mix(46, 40, u));
    else if (k === 5) { const s = V(2)[1]; r = vue(point(T, mix(s - 40, s - 16, u), 0, mix(4.4, 2.8, u)), point(T, s + 12, 0, 1.4), 58); }
    else { const s = F.fin - (T.open ? 0 : 60); r = vue(point(T, mix(s - 42, s - 26, u), mix(2.5, -1.5, u), mix(1, 2.4, u)), point(T, s + 8, 0, 3), 46); }
    r.plan = k; r.voile = 1 - Math.min(1, Math.min(u, 1 - u) * PLAN / .45); r.coupe = u * PLAN < .02; return r;
  }

  /* ---------- arrivée ---------- */
  function podium(T, v, t) {
    // on tourne sur une ellipse dans le repère de la route, resserrée du côté du mur le plus proche
    const i = v.idx, tx = T.TX[i], ty = T.TY[i], off = -(v.x - T.X[i]) * ty + (v.y - T.Y[i]) * tx, a = .5 + t * .3 + .5 * (1 - Math.exp(-t * .8)), c = Math.cos(a) * 5.7, s = Math.sin(a), b = s * borne(T.hw + .4 - Math.sign(s) * off, 1.9, 4.9);
    const x = v.x + tx * c - ty * b, y = v.y + ty * c + tx * b, e = doux(t / 3.5), z = sol(T, v.x, v.y, i);
    return Object.assign(vue([x, sol(T, x, y, i) + mix(.7, 1.45, e) + .35 * Math.sin(t * .45), -y], [v.x, z + mix(.85, .65, e), -v.y], mix(56, 44, e)), { coupe: t < .02 });
  }

  return { intro, tele, menu, podium, INTRO, PLAN };
})();
if (typeof module !== 'undefined') module.exports = Cinema;
