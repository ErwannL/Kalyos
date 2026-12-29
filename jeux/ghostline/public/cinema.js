/* Caméras de cinéma : présentation du circuit, retransmission, décor des menus, arrivée.
   Aucun rendu et aucune dépendance à three : chaque fonction rend { eye: [x, y, z], look: [x, y, z], fov } dans le repère
   three (x, altitude, -y), à donner telle quelle à world.camera('libre', ...).

   Cinema.intro(track, t)              présentation en trois plans, null une fois finie (Cinema.INTRO secondes)
   Cinema.tele(track, voiture, mem)    réalisation télé ; mem = objet vide gardé d'une image à l'autre, un par vue
   Cinema.menu(track, t)               plans lents en boucle ; champ `voile` 0..1 en plus : fondu conseillé entre deux plans
   Cinema.podium(track, voiture, t)    tour de la voiture à l'arrivée
   Le champ `coupe` vaut vrai sur la première image d'un nouveau plan.

   Circuits à sauts, gués, obstacles ou drift : la télé annonce ces moments et les filme de près (au ras du sol après un tremplin, au bord du
   gué, contre l'obstacle, en marche arrière devant une voiture en travers).
   mem.ralenti (1 = normal, 0,32 au plus fort) : vitesse conseillée du replay pendant le vol du plus gros saut.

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
  const sol = (T, x, y, i) => { const z = T.Z ? Sim.zAt(T, x, y, i === undefined ? T.ici : Math.round(i) % T.N) : 0; return z === null ? T.Z[i] : z; };
  const vue = (eye, look, fov) => ({ eye, look, fov });
  // Hauteur de caméra en (x, y) : au ras du sol, mais au-dessus des tremplins et des objets posés
  function degagerXY(T, x, y, i0) {
    let i = i0, b = 1e9; for (let k = -10; k <= 14; k++) { const j = (i0 + k + T.N) % T.N, d = (T.X[j] - x) ** 2 + (T.Y[j] - y) ** 2; if (d < b) { b = d; i = j; } } const off = -(x - T.X[i]) * T.TY[i] + (y - T.Y[i]) * T.TX[i];
    return sol(T, x, y, i) + (T.plus ? degager(T, i, off, .5)[1] : .5);
  }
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

  /* ---------- moments à filmer ---------- */
  // Tremplins, gués et obstacles, dans l'ordre du circuit, en indices : { genre, i, fin, off, cote } ; grand = le tremplin sur toute la largeur abordé le plus vite
  const spectacles = new WeakMap();
  function spectacle(T) {
    let q = spectacles.get(T); if (q) return q; q = { liste: [], grand: null }; spectacles.set(T, q); if (!T.plus) return q;
    const rang = s => { let i = Math.min(T.N - 1, Math.max(0, Math.round(s * T.N / T.L))); while (i < T.N - 1 && T.S[i] < s) i++; while (i > 0 && T.S[i] > s) i--; return i; };
    let elan = -1; for (const j of T.sauts || []) { if (j.bosse) continue; const i = rang(j.s), e = { genre: 'saut', i, fin: i + j.len, off: j.off, cote: j.off ? -Math.sign(j.off) : i % 2 ? 1 : -1, h: j.h }; q.liste.push(e); let n = 0; while (n < 300 && (T.open ? i - n > 0 : true) && Math.abs(T.K[(i - n + T.N) % T.N]) < .012) n++; const k = n + j.h * 40 + (j.plein ? 200 : 0); if (k > elan) { elan = k; q.grand = e; } }
    for (const z of T.zones || []) if (z.type === 'eau') { const i = rang(z.s); q.liste.push({ genre: 'gue', i, fin: i + z.len, off: z.off, cote: i % 2 ? 1 : -1 }); }
    let avant = -99; for (const o of T.objets || []) if (!o.saut && o.i - avant > 45) { avant = o.i; const v = T.voie ? T.voie[o.i] : 0; q.liste.push({ genre: 'obstacle', i: o.i, fin: o.i + 1, off: o.off, cote: Math.sign(v - o.off) || (o.off > 0 ? -1 : 1) }); }
    for (const o of T.tas || []) q.liste.push({ genre: 'tas', i: o.i, fin: o.i + 1, off: o.off, cote: Math.sign((T.voie ? T.voie[o.i] : 0) - o.off) || (o.off > 0 ? -1 : 1) }); // un tas : posté du côté du contournement
    q.liste.sort((a, b) => a.i - b.i); return q;
  }
  // Mètres entre l'indice i et l'indice j, en avant
  const devant = (T, i, j) => { const d = j - i; return T.open ? d : (d % T.N + T.N) % T.N; };
  // Plan court sur ce que le circuit a de particulier : u de 0 à 1 ; null si le circuit est ordinaire
  function moment(T, u, n = 0) {
    const L = largeur(T), q = spectacle(T), genres = ['tas', 'saut', 'gue', 'obstacle'].filter(g => q.liste.some(e => e.genre === g)), g = genres[n % Math.max(1, genres.length)], e = g === 'saut' ? q.grand : q.liste.find(e => e.genre === g);
    if (e && g === 'saut') return vue(point(T, e.fin + mix(27, 15, u), e.cote * L * mix(.85, .35, doux(u)), mix(.4, .75, u)), point(T, e.fin - 2, e.off, mix(1.6, 2.6, u)), mix(54, 62, u)); // au ras du sol, face au tremplin
    if (e && g === 'gue') return vue(point(T, mix(e.i - 9, e.fin - 3, u), e.off + e.cote * mix(2.4, .6, u), mix(1.1, .55, doux(u))), point(T, mix(e.i + 14, e.fin + 20, u), e.off, .5), 62); // la caméra rase l'eau
    if (e && g === 'tas') return vue(point(T, e.i - mix(26, 9, doux(u)), e.off + e.cote * mix(1.2, 2.6, u), mix(1, 1.5, u)), point(T, e.i, e.off, .8), mix(56, 48, u)); // droit sur le tas, puis on s'écarte
    if (e) { const s = mix(e.i - 34, e.i + 7, u), v = s => T.voie ? T.voie[Math.floor(indice(T, s)) % T.N] : 0, lisse = s => (v(s - 6) + v(s - 3) + v(s) + v(s + 3) + v(s + 6)) / 5; return vue(point(T, s, lisse(s), 1.05), point(T, s + 15, mix(lisse(s + 15), e.off, .35), .8), 66); } // la caméra se faufile
    if (T.points) { const [, m, c] = fiche(T).forts[n % fiche(T).forts.length]; return vue(point(T, mix(m - 20, m + 16, u), -c * L * mix(.9, .75, u), mix(1.5, .8, u)), point(T, mix(m - 2, m + 34, u), c * L * mix(0, .4, u), .9), 60); } // à l'extérieur du virage, là où passeront les roues arrière
    return null;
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
      const u = (t - 1.75) / 1.8; r = moment(T, u) || vue(point(T, mix(m - 52, m - 8, u), mix(-c, c, doux(u)) * largeur(T) * .55, mix(4.6, 2.4, doux(u))), point(T, mix(m - 18, m + 22, u), 0, .8), mix(62, 54, u));
    } else { // plongée depuis le ciel jusque derrière la grille
      const u = Math.min(1, pose((t - 3.55) / 2.05)), v = 1 - (1 - u) ** 1.7; r = vue(point(T, mix(-46, -14.5, v), 0, mix(74, 2.9, v)), point(T, mix(34, 4, v), 0, mix(0, 1.1, v)), mix(44, 60, u));
    }
    r.coupe = n !== dernier || t === 0; dernier = n; r.plan = n; return r;
  }

  /* ---------- retransmission ---------- */
  // La caméra voit-elle la voiture sans quitter le couloir de la route ? (marge : bas-côtés dégagés)
  function visible(T, x, y, a, b) { const l = Math.hypot(x - a, y - b), n = Math.ceil(l / 5); for (let i = 1; i < n; i++) if (Sim.dist(T, x + (a - x) * i / n, y + (b - y) * i / n, T.ici) > T.hw + 1.2) return false; return true; }
  const ORDRE = ['bas', 'moyen', 'embarque', 'grue', 'drone', 'bas', 'helico', 'moyen', 'bas', 'flanc', 'grue', 'drone', 'moyen', 'face'];
  const HAUTEUR = { bas: 1.15, moyen: 2.3, grue: 4.5 }, DUREE = { embarque: 2.6, flanc: 2.2, face: 1.9, helico: 4, drone: 3.4, grille: 1.7 };
  // Un tremplin, un gué ou un obstacle arrive : caméra fixe posée juste après, tout près du sol. Vrai si le plan est lancé.
  const POSTES = { saut: [21, .42], gue: [6, .55], obstacle: [10, .8], tas: [13, .9] };
  function guetter(T, v, m) {
    const portee = borne(v.vf * 1.7, 26, 85);
    for (const e of spectacle(T).liste) {
      const d = devant(T, v.idx, e.i); if (d < 5 || d > portee || m.vu === e || v.vf < 7) continue; m.vu = e; const [loin, h] = POSTES[e.genre];
      for (const [cote, k] of [[e.cote, 1], [-e.cote, 1], [e.cote, .7]]) { // d'abord du côté dégagé
        const p = point(T, e.fin + loin * k, cote * largeur(T), h); if (p[1] - sol(T, p[0], -p[2], e.i) > 1.6 || !visible(T, v.x, v.y, p[0], -p[2])) continue; // un objet occupe la place
        m.type = e.genre; m.eye = p; m.fin = m.t + 7; m.pres = 1e9; m.cache = 0; m.debut = m.t; return true;
      }
    } return false;
  }
  const travers = v => Math.atan2(v.vl || 0, Math.max(4, v.vf)); // angle entre le nez et la trajectoire
  /* Départ filmé en deux plans : au ras du pneu arrière qui fume, puis une caméra basse posée plus loin que la meute voit arriver.
     Vrai si le plan est lancé. */
  function departTele(T, v, m) {
    if (!(v.t < 1.5) || Math.abs(v.s || 0) > 40) return false; m.eye = null; m.type = 'grille'; m.fin = m.t - v.t + DUREE.grille; m.suite = true; return true;
  }
  function choisir(T, v, m) {
    if (departTele(T, v, m)) return;
    if (m.suite) { // la meute arrive : objectif long, au bord de la piste, du côté extérieur
      m.suite = false; const d = borne(v.vf * 2.1 + 14, 30, 62), k = T.K[Math.round(indice(T, v.idx + d)) % T.N], c = Math.abs(k) > .006 ? -Math.sign(k) : -1, e = point(T, v.idx + d, c * largeur(T), .6);
      if (visible(T, v.x, v.y, e[0], -e[2])) { m.type = 'bas'; m.eye = e; m.fin = m.t + 6; m.pres = 1e9; return; }
    }
    if (Math.abs(travers(v)) > .2 && v.vf > 8 && m.avantTravers !== true) { m.type = 'travers'; m.fin = m.t + 2.6; m.cap = undefined; m.avantTravers = true; return; } m.avantTravers = false;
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
      const d = Math.hypot(v.x - m.eye[0], v.y + m.eye[2]); m.pres = Math.min(m.pres, d); m.cache = visible(T, v.x, v.y, m.eye[0], -m.eye[2]) ? 0 : (m.cache || 0) + dt; if (d > m.pres + (POSTES[m.type] ? 17 : 38) || m.cache > .22) m.fin = Math.min(m.fin, t);
    }
    let coupe = false; if (T.plus && !saut && !(POSTES[m.type] && t < m.fin) && t - (m.debut ?? -9) > 1.1 && guetter(T, v, m)) coupe = true; // un moment fort passe devant tout le reste
    // glisse franche sur un circuit de drift : on se rapproche sans attendre la fin du plan
    else if (T.points && !POSTES[m.type] && m.type !== 'travers' && Math.abs(travers(v)) > .32 && v.vf > 10 && t - (m.debut ?? -9) > 3.6) { m.eye = null; m.avantTravers = false; choisir(T, v, m); m.debut = t; coupe = true; }
    else if (!m.type || t >= m.fin || saut) { m.eye = null; m.cache = 0; choisir(T, v, m); m.debut = t; coupe = true; }
    { const g = spectacle(T).grand, d = g ? devant(T, g.i, v.idx) : -1, vol = g && v.air && d >= 0 && d < 95, but = vol ? .32 : 1; m.ralenti = mix(m.ralenti ?? 1, but, 1 - Math.exp(-dt * (vol ? 26 : 9))); if (m.ralenti > .985) m.ralenti = 1; }
    const z = sol(T, v.x, v.y, v.idx) + (v.alt || 0) * .85;
    // point attaché à la voiture : a mètres devant, b à gauche, ramené dans la route
    const embarque = (a, b, h) => { let k = 1, x, y; do { x = v.x + (co * a - si * b) * k; y = v.y + (si * a + co * b) * k; k -= .12; } while (k > .4 && Sim.dist(T, x, y, T.ici) > T.hw + .3); return [x, sol(T, x, y, v.idx) + h, -y]; };
    let r; if (m.type === 'embarque') r = vue(embarque(-4.6, 1.5, 1.05), embarque(12, -.6, .9), 72);
    else if (m.type === 'grille') { // derrière la roue arrière, du côté libre ; recule et se lève pendant que la voiture s'arrache
      const u = borne((v.t || 0) / DUREE.grille, 0, 1); r = vue(embarque(-mix(4.2, 6.4, doux(u)), 2.3, mix(.5, 1.25, doux(u))), embarque(mix(3, 9, u), -.5, mix(.75, 1.1, u)), mix(58, 68, u));
    } else if (m.type === 'drone') { // suit de haut avec un léger retard : on lit le dérapage, la fumée et la route devant
      const cap = v.h + travers(v), e = m.vol === undefined || coupe ? 0 : cap - m.vol; m.vol = m.vol === undefined || coupe ? cap : m.vol + (e - Math.round(e / 6.2832) * 6.2832) * (1 - Math.exp(-dt * 2.6)); const u = 1 - (m.fin - t) / DUREE.drone, L = mix(9.5, 7.6, u), A = Math.cos(m.vol), B = Math.sin(m.vol); let k = 1, x, y;
      do { x = v.x - A * L * k; y = v.y - B * L * k; k -= .08; } while (k > .5 && Sim.dist(T, x, y, T.ici) > T.hw + .3); r = vue([x, Math.max(degagerXY(T, x, y, v.idx), sol(T, x, y, v.idx) + mix(4.3, 3.2, doux(u))), -y], [v.x + A * 5, z + .5, -v.y - B * 5], mix(56, 62, u));
    } else if (m.type === 'flanc') r = vue(embarque(-1.2, 2.5, .72), embarque(5, .2, .75), 66);
    else if (m.type === 'face') r = vue(embarque(5.4, -.9, .85), embarque(-2, .3, .75), 58);
    else if (m.type === 'travers') { // recule devant la voiture, dans l'axe de sa trajectoire : du côté opposé au nez, on voit tout le flanc
      const cap = v.h + travers(v), e = m.cap === undefined ? 0 : cap - m.cap; m.cap = m.cap === undefined ? cap : m.cap + (e - Math.round(e / 6.2832) * 6.2832) * (1 - Math.exp(-dt * 5)); const A = Math.cos(m.cap), B = Math.sin(m.cap), g = Math.sign(travers(v)) || 1; let k = 1, x, y;
      do { x = v.x + (A * 5.4 - B * g * 2.1) * k; y = v.y + (B * 5.4 + A * g * 2.1) * k; k -= .08; } while (k > .6 && Sim.dist(T, x, y, T.ici) > T.hw + .3); const p = degagerXY(T, x, y, v.idx); r = vue([x, p, -y], [v.x, z + .5, -v.y], 60);
    } else if (m.type === 'helico') { const u = 1 - (m.fin - t) / DUREE.helico; r = vue(point(T, v.idx - mix(20, 8, u), 0, HAUT + 4), point(T, v.idx + 9, 0, .5), mix(38, 26, doux(u))); }
    else {
      const e = m.eye, av = borne(v.vf * .05, 0, 2.6), look = [v.x + co * av, z + .65, -(v.y + si * av)], d = Math.hypot(v.x - e[0], v.y + e[2], z - e[1]), but = borne(2 * Math.atan((m.type === 'bas' ? 3.4 : m.type === 'saut' ? 6 : POSTES[m.type] ? 3.8 : 4.4) / Math.max(1, d)) * 57.3, m.type === 'saut' ? 27 : 13, 64);
      m.fov = coupe ? but * 1.12 : mix(m.fov, but, 1 - Math.exp(-dt * (but > m.fov ? 7 : 2.6))); // le cadreur zoome avec un léger retard
      const w = d * .0032; look[1] += Math.sin(t * 1.9) * w; look[0] += Math.sin(t * 1.3) * w; r = vue(e.slice(), look, m.fov);
    }
    r.coupe = coupe; r.type = m.type; return r;
  }

  /* ---------- décor des menus ---------- */
  function menu(T, t) {
    const F = fiche(T), n = Math.floor(t / PLAN), u = t / PLAN - n, plus = T.plus && moment(T, 0) ? 2 : 0, k = n % (7 + plus), V = i => F.forts[i % F.forts.length], L = largeur(T); let r;
    if (k > 6) r = moment(T, u, k - 7);
    else if (k === 0) r = vue(point(T, mix(-34, -20, u), mix(-3.4, -2.2, u), mix(1.1, 1.7, u)), point(T, 22, 1, 2.2), 52);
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
    let x = v.x + tx * c - ty * b, y = v.y + ty * c + tx * b, haut = 0; const e = doux(t / 3.5), z = sol(T, v.x, v.y, i);
    // jamais dans la falaise ni dans un tas : on revient vers la route, ou on passe au-dessus
    for (let k = .85; k > .3 && Sim.dist(T, x, y, T.ici) > T.hw + .8; k -= .12) { x = v.x + (tx * c - ty * b) * k; y = v.y + (ty * c + tx * b) * k; } if (Sim.dist(T, x, y, T.ici) > T.hw - .2) haut = 1.3; for (const o of T.tas || []) { const d = Math.hypot(x - o.x, y - o.y) - o.r; if (d < 2) haut = Math.max(haut, (o.haut + .3) * (1 - doux((d - .6) / 1.4))); }
    // caméra basse, regard un peu au-dessus du toit : la voiture en bas de l'image, le ciel, les papiers et les fusées en haut
    return Object.assign(vue([x, sol(T, x, y, i) + Math.max(haut, mix(.55, 1.05, e) + .25 * Math.sin(t * .45)), -y], [v.x, z + mix(1.55, 1.3, e), -v.y], mix(62, 56, e)), { coupe: t < .02 });
  }

  return { intro, tele, menu, podium, INTRO, PLAN };
})();
if (typeof module !== 'undefined') module.exports = Cinema;
