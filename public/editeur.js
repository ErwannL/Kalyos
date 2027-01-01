/* Éditeur de pistes : dessiner, essayer, publier, partager par un code, et la liste des pistes des joueurs.
   Le format, les règles et les codes sont dans pistes.js ; ici, l'écran et ce qui aide la main (tracé libre arrangé, modèles).

   Trois écrans, ajoutés à ceux de menu.js :
     pistes   mes pistes, celles des amis, les brouillons, celles du serveur, et l'entrée d'un code
     editeur  le plan vu de dessus, sur toute la page ; la 3D s'arrête pendant ce temps (plateau « plan », voir game.js)
     edFin    après le tour d'essai : publier, refaire, ou revenir au plan
   Une piste se publie seulement avec un tour terminé dessus. Ce tour devient le premier temps de son classement.
     game.js : Editeur.arrivee(pilote, circuit, tour, fêter) à la fin du tour d'essai (mission « piste »)
     menu.js : Editeur.init(J), Editeur.invite() (lien ?piste=...) */
const Editeur = (() => {
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), PAS = Pistes.PAS, HAUT = Pistes.HAUT, COTE = Pistes.COTE, copie = o => JSON.parse(JSON.stringify(o));
  const VIDE = () => ({ nom: 'Ma piste', monde: 0, tours: 1, ouvert: false, points: false, large: false, pts: [], poses: [] });

  /* ---------- aide au tracé (sans affichage) ---------- */
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), assez = p => p.pts.length >= (p.ouvert ? 2 : 4);
  // Points régulièrement espacés le long d'un trait, en mètres
  function regulier(L, pas, boucle) {
    const P = boucle ? [...L, L[0]] : L, o = [P[0]]; let reste = pas; for (let i = 1; i < P.length; i++) { let a = P[i - 1]; const b = P[i]; let d = dist(a, b); while (d >= reste && d > 0) { const u = reste / d; a = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; o.push(a); d = dist(a, b); reste = pas; } reste -= d; }
    if (boucle && o.length > 3 && dist(o[o.length - 1], o[0]) < pas * .6) o.pop(); return o;
  }
  // Un trait dessiné à la main : tremblements lissés, puis le moins de points possible
  function simplifier(L, boucle, tol) {
    const n = L.length, garde = new Set(), couper = (a, b) => { let m = 0, k = -1; const A = L[a % n], B = L[b % n], l = dist(A, B) || 1; for (let i = a + 1; i < b; i++) { const p = L[i % n], d = l < 1.01 ? dist(p, A) : Math.abs((B[0] - A[0]) * (A[1] - p[1]) - (A[0] - p[0]) * (B[1] - A[1])) / l; if (d > m) { m = d; k = i; } } if (m > tol) { couper(a, k); garde.add(k % n); couper(k, b); } };
    if (boucle) { let k = 0, m = 0; L.forEach((p, i) => { const d = dist(p, L[0]); if (d > m) { m = d; k = i; } }); garde.add(0); garde.add(k); couper(0, k); couper(k, n); } else { garde.add(0); garde.add(n - 1); couper(0, n - 1); }
    const G = [...garde].sort((a, b) => a - b), o = []; G.forEach((a, j) => { const b = j + 1 < G.length ? G[j + 1] : boucle ? n + G[0] : a, k = Math.max(1, Math.ceil((b - a) * 4 / 95)); for (let u = 0; u < k; u++) o.push(L[Math.round(a + (b - a) * u / k) % n]); }); return o; // jamais plus de 95 m entre deux points
  }
  // Un trait qui se recoupe demande de la place pour ses ponts : on essaie plus grand, puis avec deux bouts séparés. Une demi-seconde au plus
  function depuisTrait(trait, base) {
    const t0 = Date.now(), sol = p => Pistes.verifier(p).filter(f => f.pose === undefined).length; let mieux = null, m = 1e9;
    for (const ouvert of [false, true]) for (const k of [1, 1.3, 1.7, 2.2]) { if (m && Date.now() - t0 > 450) return mieux; const p = duTrait(trait, base, k, ouvert); if (!p) return mieux; const n = sol(p); if (n < m) { mieux = p; m = n; } if (!n || !p.etages && !recoupe(trait)) return mieux; if (ouvert && k > 1.2) break; } return mieux;
  }
  function recoupe(L) { const n = L.length, s = Math.max(1, Math.floor(n / 160)), P = L.filter((_, i) => i % s === 0), cote = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (let i = 1; i < P.length; i++) for (let j = i + 2; j < P.length; j++) { const [a, b, c, d] = [P[i - 1], P[i], P[j - 1], P[j]]; if (cote(a, b, c) * cote(a, b, d) < 0 && cote(c, d, a) * cote(c, d, b) < 0) return true; } return false; }
  function duTrait(L, base, taille, ouvert) {
    let l = 0; for (let i = 1; i < L.length; i++) l += dist(L[i - 1], L[i]); if (l < 1 || L.length < 5) return null;
    const p = { ...copie(base), poses: [] }, k = Math.min(Math.max(1, 650 / l) * taille, 3700 / l), X = L.map(q => q[0]), Y = L.map(q => q[1]), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2; L = L.map(q => [cx + (q[0] - cx) * k, cy + (q[1] - cy) * k]); l *= k;
    p.ouvert = ouvert || dist(L[0], L[L.length - 1]) > Math.max(60, l * .16); if (p.ouvert) p.tours = 1; L = regulier(L, 4, !p.ouvert); const n = L.length;
    L = L.map((q, i) => { let x = 0, y = 0, w = 0; for (let j = -9; j <= 9; j++) { let m = i + j; if (p.ouvert) { if (m < 0 || m >= n) continue; } else m = (m + n) % n; const g = Math.exp(-j * j / 18); x += L[m][0] * g; y += L[m][1] * g; w += g; } return [x / w, y / w]; });
    let o, tol = 2.5; do { o = simplifier(L, !p.ouvert, tol); tol *= 1.5; } while (o.length > 80);
    p.pts = o.map(q => [q[0] / PAS, q[1] / PAS, 0]); delete p.etages; delete p.croix; return arranger(p);
  }
  // Ouvre les virages trop serrés, adoucit les pentes et met le départ en ligne droite. Le tracé choisi change le moins possible
  function arranger(plan) {
    const p = copie(plan), ferme = !p.ouvert; if (!assez(p)) return p; const drift = !!Pistes.MONDES[p.monde].o.drift, km = .93 / (Pistes.largeur(p) + (drift ? 2.8 : 5.5));
    const serres = () => {
      for (let tour = 0; tour < 70; tour++) {
        for (let j = 0; j < p.pts.length && p.pts.length > 5; j++) { const q = (j + 1) % p.pts.length; if (!ferme && !q) break; if (dist(p.pts[j], p.pts[q]) * PAS < 15) { const a = p.pts[j], b = p.pts[q]; p.pts[j] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; p.pts.splice(q, 1); j = -1; } }
        const T = Pistes.tracer(p, true), n = p.pts.length, mal = new Set(); let trop = 0; for (let i = 0; i < T.N; i++) { if (Math.abs(T.K[i]) <= km || p.ouvert && i > T.fin) continue; trop++; for (let j = 0; j < n; j++) { const d = Math.abs(T.ou[j] - i); if (Math.min(d, ferme ? T.N - d : d) < 24) mal.add(j); } } if (!trop) return true;
        if (!mal.size) return false; const N = p.pts.map(q => q.slice()); for (const j of mal) { if (!ferme && (!j || j === n - 1)) continue; const a = p.pts[(j + n - 1) % n], b = p.pts[(j + 1) % n], q = p.pts[j]; for (const c of [0, 1]) N[j][c] = q[c] + ((a[c] + b[c]) / 2 - q[c]) * .22; } p.pts = N;
      } return false;
    };
    serres(); if (ferme) { departDroit(p); const T = Pistes.tracer(p, true); for (let j = -24; j < 40; j++) if (Math.abs(T.K[(j + T.N) % T.N]) > .011) { departDroit(p, true); break; } } else { // le premier point au-delà de 60 m donne la direction du départ
      const a = p.pts[0]; let k = 1; while (k < p.pts.length - 1 && dist(a, p.pts[k]) * PAS < 60) k++; const c = p.pts[k], l = dist(a, c); if (l * PAS > 75) p.pts.splice(1, k - 1, [a[0] + (c[0] - a[0]) * 30 / l, a[1] + (c[1] - a[1]) * 30 / l, a[2]]); else p.pts.splice(1, k - 1);
    }
    const mega = p.poses.filter(q => Pistes.TYPES[q[0]].k === 'mega').map(q => q[1]); // la descente derrière un méga saut reste raide
    const T = Pistes.monte(p) && Pistes.tracer(p, true); if (T) for (let tour = 0; tour < 60; tour++) { const n = p.pts.length; let mal = 0; for (let j = 0; j < n; j++) { const q = (j + 1) % n; if (!ferme && !q) break; const l = (q ? T.ou[q] : T.N) - T.ou[j], h = (p.pts[q][2] - p.pts[j][2]) * HAUT, m = l * .13; if (mega.some(s => T.ou[j] > s - 40 && T.ou[j] < s + 230)) continue; if (Math.abs(h) > m) { mal++; const d = (Math.abs(h) - m) / HAUT / 2 * Math.sign(h); p.pts[j][2] += d; p.pts[q][2] -= d; } } if (!mal) break; }
    return elargir({ ...p, pts: Pistes.propre({ ...p, etages: true, poses: [] }).pts });
  }
  // Une route qui se croise a besoin de longueur pour monter sur ses ponts : on agrandit la piste juste assez
  function elargir(p) {
    const T = Pistes.regler(p), sol = q => Pistes.verifier(q).filter(f => f.pose === undefined).length; if (!T.croix?.length) return p; let mieux = p, m = sol(p); const x = T.X.reduce((a, b) => a + b) / T.N / PAS, y = T.Y.reduce((a, b) => a + b) / T.N / PAS;
    for (const k of [1.12, 1.25, 1.4, 1.6, 1.85, 2.1]) { if (!m || T.fin * k > 3900) break; const q = copie(p), va = (v, c) => Math.round(borne(c + (v - c) * k, -Pistes.MAX.coord, Pistes.MAX.coord)); q.pts = p.pts.map(a => [va(a[0], x), va(a[1], y), a[2]]); q.croix = (p.croix || []).map(a => [va(a[0], x), va(a[1], y), a[2], a[3]]); q.poses = p.poses.map(a => [a[0], Math.round(a[1] * k), a[2], a[3]]); Pistes.regler(q); const n = sol(q); if (n < m) { mieux = q; m = n; } } return mieux;
  }
  // Le départ demande 24 m de droite avant et 40 m après : la plus longue droite, sinon le bout le moins courbe, qu'on redresse
  function departDroit(p, force) {
    const T = Pistes.tracer(p, true), N = T.N, AV = 44, AP = 62, L = AV + AP; const pres = new Uint8Array(N); for (const c of Sim.croisements(T.X, T.Y, N, T.coupe, T.hw)) for (const m of [c.a, c.b]) for (let i = -70; i < 70; i++) pres[(m + i + N) % N] = 1; // loin des croisements : le départ reste au sol
    let run = 0, mieux = 0, fin = 0; for (let i = 0; i < N * 2; i++) { if (Math.abs(T.K[i % N]) < .006 && !pres[i % N]) { if (++run > mieux && run <= N) { mieux = run; fin = i; } } else run = 0; }
    const at = i => { i = (i % N + N) % N; return [T.X[i] / PAS, T.Y[i] / PAS]; }, hauteur = i => { i = (i % N + N) % N; const n = p.pts.length; for (let j = n - 1; j >= 0; j--) if (T.ou[j] <= i) { const a = p.pts[j], b = p.pts[(j + 1) % n], m = (j + 1 < n ? T.ou[j + 1] : N) - T.ou[j] || 1; return a[2] + (b[2] - a[2]) * (i - T.ou[j]) / m; } return p.pts[0][2]; };
    let s; const redresse = force || mieux < 100; if (!redresse) s = fin - mieux + 1 + Math.round(Math.min(mieux * .45, 90)); else { let som = 0, min = 1e9; const k = i => Math.abs(T.K[i % N]) + pres[i % N] * .008; for (let i = 0; i < L; i++) som += k(i); for (let i = 0; i < N; i++) { if (som < min) { min = som; s = i + AV; } som += k(i + L) - k(i); } }
    if (redresse) { // points alignés sur la corde : la courbe y reste droite
      const a = at(s - AV), b = at(s + AP), sur = m => [a[0] + (b[0] - a[0]) * (m + AV) / L, a[1] + (b[1] - a[1]) * (m + AV) / L, hauteur(s + m)], U = autour(AP + 14, AV + 14); p.pts = [sur(0), sur(42), sur(AP), ...U, sur(-AV), sur(-26)];
    } else p.pts = [[...at(s), hauteur(s)], ...autour(15, 15)];
    function autour(apres, avant) { return p.pts.map((q, j) => ({ q, s: ((T.ou[j] - s) % N + N) % N })).sort((x, y) => x.s - y.s).filter(x => x.s > apres && x.s < N - avant).map(x => x.q); }
  }
  const cercle = (f, n = 90) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2)).map(([r, a]) => [Math.cos(a) * r, Math.sin(a) * r]);
  const MODELES = {
    ovale: ['Ovale', () => { const L = []; for (let i = 0; i < 30; i++) L.push([-130 + i * 9, -80]); for (let i = 0; i < 24; i++) L.push([130 + Math.sin(i / 24 * Math.PI) * 80, -Math.cos(i / 24 * Math.PI) * 80]); for (let i = 0; i < 30; i++) L.push([130 - i * 9, 80]); for (let i = 0; i < 24; i++) L.push([-130 - Math.sin(i / 24 * Math.PI) * 80, Math.cos(i / 24 * Math.PI) * 80]); return L; }],
    haricot: ['Haricot', () => cercle(a => [150 + 60 * Math.cos(2 * a) + 28 * Math.sin(a) + 14 * Math.cos(3 * a), a])],
    trefle: ['Trèfle', () => cercle(a => [185 + 58 * Math.cos(3 * a), a])],
    bout: ['D\'un bout à l\'autre', () => Array.from({ length: 80 }, (_, i) => [i * 12 - 480, Math.sin(i / 80 * Math.PI * 4) * 70 * Math.min(1, i / 14)])],
  };
  // Circuits du jeu qui se croisent, repris point par point avec leurs hauteurs, leurs ponts et leur méga saut
  const PONTS = { huit: 'Le huit', spirale: 'Spirale et méga saut', rosace: 'Rosace', noeud: 'Nœud à trois ponts', tirebouchon: 'Tire-bouchon', colimacon: 'Colimaçon' };
  function duJeu(id, base) {
    const o = Sim.TRACKS[id], z0 = o.zp ? Math.min(...o.zp) : 0, n = o.fin === undefined ? o.pts.length : o.fin + 1, p = { ...copie(base), ouvert: o.fin !== undefined, tours: o.fin === undefined ? o.laps || 1 : 1, large: false, etages: true, pts: o.pts.slice(0, n).map((q, i) => [Math.round(q[0] / PAS), Math.round(q[1] / PAS), o.zp ? Math.round((o.zp[i] - z0) / HAUT) : 0]), poses: (o.pose || []).filter(q => q.k === 'mega').map(q => [Pistes.TYPES.findIndex(t => t.k === 'mega'), q.i, 0, 0]), croix: (o.croix || []).map(q => [Math.round(q[0] / PAS), Math.round(q[1] / PAS), q[2] ? 1 : 0, q[3] ? 1 : 0]) };
    Pistes.regler(p); return p;
  }
  const modele = (k, base) => PONTS[k] ? duJeu(k, base) : depuisTrait(MODELES[k][1](), base);
  function hasard(base, r = Math.random) {
    const t0 = Date.now(); let mieux = null; for (let essai = 0; essai < 30; essai++) {
      const n = 6 + Math.floor(r() * 6), R = 120 + r() * 130, f = 1 + r() * .7, P = Array.from({ length: n }, (_, i) => { const a = (i + (r() - .5) * .55) / n * Math.PI * 2, l = R * (.5 + r() * .75); return [Math.cos(a) * l * f, Math.sin(a) * l]; }), s = r() < .35 && Date.now() - t0 < 250 ? 2 + Math.floor(r() * 3) : 0, e = r() * 6.28, L = s ? Array.from({ length: 200 }, (_, i) => { const a = i / 200 * Math.PI * 2; return s === 2 ? [R * 1.4 * f * Math.sin(a), R * Math.sin(2 * a + e * .06)] : s === 3 ? [R * (Math.sin(a) + 1.6 * Math.sin(2 * a)) * f * .7, R * (Math.cos(a) - 1.6 * Math.cos(2 * a)) * .7] : [R * (1 + .75 * Math.cos(a + e)) * Math.cos(2 * a) * f, R * (1 + .75 * Math.cos(a + e)) * Math.sin(2 * a)]; }) : Sim.axe(P).filter((_, i) => i % 4 === 0), p = depuisTrait(L, { ...base, ouvert: false }); if (!p) continue;
      if (Pistes.relief(p)) { const h = p.pts.map(() => 0), a = r() * 6.28, m = 2 + r() * 5; p.pts.forEach((q, i) => { h[i] = Math.round(m + m * Math.sin(i / p.pts.length * Math.PI * 2 + a)); }); p.pts.forEach((q, i) => { q[2] = h[i]; }); }
      const q = Pistes.relief(p) ? arranger(p) : p, d = Pistes.verifier(q).length; if (!d) return q; if (!mieux || d < mieux.d) mieux = { d, q };
    } return mieux?.q || modele('haricot', base);
  }
  const outils = { depuisTrait, arranger, modele, MODELES, PONTS, hasard, VIDE }; if (typeof document === 'undefined') return outils;

  /* ---------- état ---------- */
  const $ = id => document.getElementById(id), store = Scores.backend; let J, U, b, cyc, esc;
  let plan = VIDE(), cle = '', T = null, defauts = [], choisi = null, outil = 'trace', type = -1, main = false, surPlan = false, hist = [], futur = [], vue = { x: 0, y: 0, k: 1 }, cadree = false;
  let fini = null, publiee = '', envoi = '';
  const relief = () => Pistes.monte(plan), vraies = t => (t?.croix || []).filter(c => c.d < t.hw && c.a1 - c.a0 < 200), // croisements qu'on peut régler : les tours empilés d'une hélice n'en sont pas
    base = () => Pistes.relief(plan) ? 10 : 0, quoi = f => Pistes.TYPES[f];

  /* ---------- brouillons ---------- */
  const lireB = () => { const L = store.get('brouillons'); return (Array.isArray(L) ? L : []).filter(x => x && typeof x.k === 'string' && typeof x.d === 'string' && Pistes.lire(x.d)).slice(0, 30); };
  let tGarde = 0; function garder(vite) { clearTimeout(tGarde); if (!vite) { tGarde = setTimeout(garder, 600, true); return; } if (!cle || !plan.pts.length) return; const L = lireB().filter(x => x.k !== cle); L.unshift({ k: cle, d: Pistes.coder(plan), date: Date.now() }); store.set('brouillons', L.slice(0, 30)); }
  const jeter = k => { if (k === cle) { clearTimeout(tGarde); cle = ''; } store.set('brouillons', lireB().filter(x => x.k !== k)); };
  function ouvrir(p, k) { plan = p; T = null; cle = k || Scores.uid(); hist = []; futur = []; choisi = null; type = -1; outil = 'trace'; main = !p.pts.length; cadree = false; fini = null; publiee = ''; calculer(); Menu.aller('editeur'); }

  /* ---------- modifier ---------- */
  const photo = () => JSON.stringify(plan);
  // Refait le tracé. Les choix faits à un croisement (dessus ou dessous, tunnel) le suivent quand il bouge ; `garde` : la même route reste dessus même si le sens ou le départ change
  function refaire(garde) {
    const A = T, V = vraies(A); T = assez(plan) ? Pistes.regler(plan) : null; if (!A || !T?.croix) return; const N = vraies(T), pris = new Set(), avant = JSON.stringify(plan.croix), nouv = [], pres = (L, x, y, r) => { let m = null, md = r * r; for (const c of L) { const d = (c.x - x) ** 2 + (c.y - y) ** 2; if (d < md && !pris.has(c)) { md = d; m = c; } } return m; };
    for (const c of V) { const n = pres(N, c.x, c.y, garde ? 25 : 90); if (!n) continue; pris.add(n); let inv = c.inverse; if (garde) { const f = (t, i, u, j) => Math.abs(t.TX[i] * u.TX[j] + t.TY[i] * u.TY[j]); inv = f(A, c.haut, T, n.haut) + .02 < f(A, c.haut, T, n.bas) ? !n.inverse : n.inverse; } if (inv || c.tunnel) nouv.push([Math.round(n.x / PAS), Math.round(n.y / PAS), inv ? 1 : 0, c.tunnel ? 1 : 0]); }
    for (const q of plan.croix) if (!V.some(c => dist([c.x, c.y], [q[0] * PAS, q[1] * PAS]) < 40)) { const n = pres(N, q[0] * PAS, q[1] * PAS, 40); if (n) nouv.push(q); } // choix d'un modèle ou d'un brouillon tout juste ouvert
    plan.croix = nouv; if (JSON.stringify(nouv) !== avant) T = Pistes.regler(plan);
  }
  function calculer(fait) { if (!fait) refaire(); if (choisi?.k === 'croix') { const c = vraies(T).sort((a, b) => dist([a.x, a.y], choisi.p) - dist([b.x, b.y], choisi.p))[0]; if (c && dist([c.x, c.y], choisi.p) < 90) choisi.p = [c.x, c.y]; else choisi = null; } defauts = plan.pts.length ? Pistes.verifier(plan, T || undefined) : []; dire(); peindre(); }
  // Où est chaque pièce entre deux points : elle suit la route quand on déplace un point
  function ancres() { if (!T) return null; const O = [...T.ou, plan.ouvert ? T.fin : T.N]; return plan.poses.map(q => { let j = O.length - 2; while (j > 0 && O[j] > q[1]) j--; return [j, (q[1] - O[j]) / Math.max(1, O[j + 1] - O[j])]; }); }
  function suivre(A) { if (!A || !T) return; const O = [...T.ou, plan.ouvert ? T.fin : T.N]; A.forEach(([j, u], i) => { if (j + 1 < O.length) plan.poses[i][1] = borne(Math.round(O[j] + (O[j + 1] - O[j]) * u), 0, T.fin); }); }
  const lieux = () => T ? plan.poses.map(q => { const i = Math.min(T.N - 1, q[1]); return [T.X[i], T.Y[i], T.TX[i], T.TY[i], T.Z?.[i]]; }) : null; // même chose par la place au sol, quand le nombre de points change
  function replacer(L) { if (!L || !T) return; plan.poses.forEach((q, i) => { const w = L[i]; if (!w) return; const n = proche(w[0], w[1], { z: w[4] }); if (w[2] * T.TX[n.i] + w[3] * T.TY[n.i] < 0) q[2] = -q[2] || 0; q[1] = n.i; }); }
  // Tout changement passe par ici : il se défait, se garde, et se vérifie. comment : 'bouge' (mêmes points), 'sol' (points en plus ou en moins) ou rien
  function changer(f, comment, muet) { const av = photo(), A = comment === 'bouge' ? ancres() : null, L = comment === 'sol' ? lieux() : null; if (f() === false) return; if (photo() === av) return; if (!muet) noter(av); refaire(comment === 'sol'); suivre(A); replacer(L); calculer(true); garder(); if (!muet) redessiner(); }
  function noter(av) { hist.push(av); if (hist.length > 80) hist.shift(); futur = []; }
  function defaire(sens) { const [A, B] = sens < 0 ? [hist, futur] : [futur, hist]; if (!A.length) return J.jouer('erreur'); B.push(photo()); plan = JSON.parse(A.pop()); T = null; choisi = null; main = !plan.pts.length; calculer(); garder(); redessiner(); J.jouer('onglet'); }
  const redessiner = () => { if (Menu.ecran === 'editeur') Menu.maj(); };
  function supprimer() { if (!choisi || choisi.k === 'croix') return; const { k, i } = choisi; if (k === 'pt' && plan.pts.length <= (plan.ouvert ? 2 : 4)) { J.jouer('erreur'); return; } J.jouer('retour'); choisi = null; changer(() => { (k === 'pt' ? plan.pts : plan.poses).splice(i, 1); }, k === 'pt' ? 'sol' : ''); }
  function commencer(p) { if (!p) { J.jouer('erreur'); return; } main = false; cadree = false; choisi = null; T = null; changer(() => { plan = { ...p, nom: plan.nom }; }); J.jouer('valider'); }

  /* ---------- l'écran du plan ---------- */
  const DESSINS = { mega: 'M2 35V28Q15 27 23 9H27V35ZM29 7Q36 8 38 18L34.5 17L32 23Q33 14 29 11Z', pont: 'M2 13H38V18H33V30H28V24Q20 14 12 24V30H7V18H2Z', turbo: 'M4 8L14 20L4 32H12L22 20L12 8ZM19 8L29 20L19 32H27L37 20L27 8Z', saut: 'M4 32H36V11Z', demi: 'M4 32H22V14ZM26 28H36V32H26Z', epave: 'M2 32H19V16ZM23 20H38V32H23Z', bosses: 'M3 31Q9 13 15 31Q21 13 27 31Q32 17 37 31Z', boue: 'M4 29Q8 21 13 25Q18 15 25 23Q34 19 36 29Q30 35 20 34Q8 35 4 29Z', gue: 'M3 19Q9 13 15 19T27 19T38 17V22Q32 27 26 23T14 23T3 24ZM3 29Q9 23 15 29T27 29T38 27V32Q32 37 26 33T14 33T3 34Z', baril: 'M11 6H29V13H31V16H29V24H31V27H29V34H11V27H9V24H11V16H9V13H11Z', rocher: 'M4 33L9 17L19 8L32 13L37 33Z', voiture: 'M3 28V20L9 18L14 11H28L33 18L37 20V28H32A4 4 0 0 0 24 28H16A4 4 0 0 0 8 28Z', bus: 'M3 9H37V30H32A3 3 0 0 0 26 30H14A3 3 0 0 0 8 30H3ZM7 13V20H33V13Z', conteneur: 'M3 11H37V31H3ZM8 15V27H11V15ZM15 15V27H18V15ZM22 15V27H25V15ZM29 15V27H32V15Z', tronc: 'M8 15H33A5 6 0 0 1 33 27H8A5 6 0 0 1 8 15ZM8 18V24H11V18Z', caisse: 'M6 6H34V34H6ZM11 11V29H29V11Z', beton: 'M13 11H27L33 31H7Z', pneus: 'M20 5A15 15 0 1 1 19.9 5ZM20 13A7 7 0 1 0 20.1 13Z', arbre: 'M20 3L31 19H25L34 31H22V37H18V31H6L15 19H9Z', feuilles: 'M3 33L11 21L15 24L20 9L26 22L30 19L37 33Z', bonhomme: 'M20 3A6 6 0 1 1 19.9 3ZM20 16A10 10 0 1 1 19.9 16Z', gomme: 'M8 7H32V14H8ZM6 16H34V24H6ZM8 26H32V33H8Z' };
  const signe = k => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="${DESSINS[k]}" fill="currentColor" fill-rule="evenodd"/></svg>`, chemins = Object.fromEntries(Object.entries(DESSINS).map(([k, d]) => [k, new Path2D(d)]));
  const ENCRE = { turbo: '#ffd21f', saut: '#ff8a3a', mega: '#ff4d8d', bosses: '#d9b27a', boue: '#a8703c', gue: '#4fb6ff', objet: '#ff6a5c', tas: '#ffb52e' }, encre = t => ENCRE[t.k] || ENCRE[t.genre] || '#fff';
  const SOLS = { stade: '#17251a', tokyo: '#141726', touge: '#1a2118', canyon: '#2b1d14', boue: '#1c2016' };
  const toile = document.createElement('canvas'), g = toile.getContext('2d'); toile.className = 'edToile'; toile.setAttribute('aria-label', 'Plan de la piste, vu de dessus');
  let W = 0, H = 0, avecBande = false, demande = 0, survol = null, trait = null; const X = x => W / 2 + (x - vue.x) * vue.k, Y = y => H / 2 - (y - vue.y) * vue.k, monX = x => vue.x + (x - W / 2) / vue.k, monY = y => vue.y - (y - H / 2) / vue.k;
  const peindre = () => { if (!demande) demande = requestAnimationFrame(() => { demande = 0; if (Menu.ecran === 'editeur') dessiner(); }); };
  // Partie du plan que rien ne recouvre : [gauche, haut, droite, bas]
  function libre() { const p = document.querySelector('.edPan')?.getBoundingClientRect(), z = document.querySelector('.edBas')?.getBoundingClientRect(), R = [0, 60, W, H]; if (p) { if (p.width > W * .75) { R[3] = p.top; R[1] = 108; } else R[0] = p.right; } if (z && z.top > H / 2) R[3] = Math.min(R[3], z.top); return R; }
  const bande = () => { if (outil !== 'trace' || !relief() || !T) return null; const [a, , c, d] = libre(), h = borne(H * .15, 56, 110); return c - a < 160 ? null : { x: a + 24, y: d - h - 6, w: c - a - 48, h }; }; // profil en hauteur, sous le plan
  const hMax = () => Math.max(12, ...plan.pts.map(q => q[2] + 4), T?.Z ? (T.Z.reduce((a, b) => Math.max(a, b), 0) - base()) / HAUT + 2 : 0), auMetre = s => { const n = T.N; s = (s % n + n) % n; return [T.X[s], T.Y[s]]; };
  function cadrer() {
    const L = plan.pts.map(q => [q[0] * PAS, q[1] * PAS]); if (T) for (let i = 0; i <= (plan.ouvert ? T.coupe : T.N - 1); i += 8) L.push([T.X[i], T.Y[i]]); const R = libre(), bas = bande(); if (bas) R[3] = bas.y; if (!L.length) L.push([-220, -140], [220, 140]);
    const x = L.map(q => q[0]), y = L.map(q => q[1]), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), k = borne(Math.min((R[2] - R[0] - 70) / Math.max(60, x1 - x0), (R[3] - R[1] - 70) / Math.max(60, y1 - y0)), .06, 6); vue.k = k; vue.x = (x0 + x1) / 2 - ((R[0] + R[2]) / 2 - W / 2) / k; vue.y = (y0 + y1) / 2 + ((R[1] + R[3]) / 2 - H / 2) / k; cadree = true; peindre();
  }
  function taille() { const c = $('edPlan'); if (!c) return; if (toile.parentNode !== c) c.append(toile); const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; if (W !== r.width || H !== r.height || toile.width !== Math.round(r.width * d)) { W = r.width; H = r.height; toile.width = Math.round(W * d); toile.height = Math.round(H * d); cadree = false; } const B = !!bande(); if (B !== avecBande) { avecBande = B; if (B) cadree = false; } if (!cadree) cadrer(); }

  function route(a, z, saut = 1) { const c = new Path2D(); for (let i = a; ; i = Math.min(z, i + saut)) { const [x, y] = auMetre(i); c.lineTo(X(x), Y(y)); if (i >= z) break; } return c; }
  function repere(i, off = 0) { const k = (i % T.N + T.N) % T.N; return { x: X(T.X[k] - T.TY[k] * off), y: Y(T.Y[k] + T.TX[k] * off), a: Math.atan2(-T.TY[k], T.TX[k]) }; }
  function dessiner() {
    if (!W) return; const d = toile.width / W, acc = getComputedStyle(document.body).getPropertyValue('--acc').trim() || '#ff5a26', gros = J.tactile() ? 1.35 : 1, monde = Pistes.MONDES[plan.monde].id; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = SOLS[monde]; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    // quadrillage de 50 m, traits forts tous les 200 m
    for (const [pas, c] of [[50, '#ffffff0c'], [200, '#ffffff1c']]) { if (pas * vue.k < 11) continue; g.strokeStyle = c; g.lineWidth = 1; g.beginPath(); for (let x = Math.ceil(monX(0) / pas) * pas; X(x) < W; x += pas) { g.moveTo(X(x), 0); g.lineTo(X(x), H); } for (let y = Math.ceil(monY(H) / pas) * pas; Y(y) > 0; y += pas) { g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); } g.stroke(); }
    if (T) {
      const l = Math.max(5, T.hw * 2 * vue.k), saut = Math.max(1, Math.floor(2 / vue.k)), corps = plan.ouvert ? route(0, T.fin, saut) : route(0, T.N, saut);
      if (plan.ouvert) { g.setLineDash([10, 9]); g.strokeStyle = '#ffffff40'; g.lineWidth = l * .5; g.stroke(route(T.fin, T.coupe, saut)); g.stroke(route(T.coupe + 1, T.N, saut)); g.setLineDash([]); }
      g.strokeStyle = '#f5f3ee'; g.lineWidth = l + 4; g.stroke(corps); g.strokeStyle = '#3a3f4c'; g.lineWidth = l; g.stroke(corps); if (T.Z) etages(l);
      for (const f of defauts) if (f.a !== undefined) { g.strokeStyle = '#ff3b2f'; g.lineWidth = l; g.stroke(route(f.a, Math.max(f.a + 1, f.b), 1)); if (f.b2 !== undefined) g.stroke(route(f.a2, f.b2, 1)); }
      // sens de la course
      g.strokeStyle = '#ffffffa0'; g.lineWidth = Math.max(1.5, l * .09); const e = Math.max(4, l * .2), entre = Math.max(40, 60 / vue.k); for (let s = entre / 2; s < T.fin; s += entre) { const r = repere(Math.round(s)); g.save(); g.translate(r.x, r.y); g.rotate(r.a); g.beginPath(); g.moveTo(-e * .5, -e); g.lineTo(e * .5, 0); g.lineTo(-e * .5, e); g.stroke(); g.restore(); }
      for (const [i, c, t] of plan.ouvert ? [[0, '#fff', 'Départ'], [T.fin, acc, 'Arrivée']] : [[0, '#fff', 'Départ']]) { const r = repere(i); g.save(); g.translate(r.x, r.y); g.rotate(r.a); g.fillStyle = '#0a0c12'; g.fillRect(-4, -l / 2 - 3, 8, l + 6); g.fillStyle = c; const n = 6; for (let k = 0; k < n; k++) g.fillRect(k % 2 ? 0 : -4, -l / 2 - 3 + k * (l + 6) / n, 4, (l + 6) / n); g.restore(); etiquette(t, r.x, r.y - l / 2 - 18); }
      plan.poses.forEach((q, i) => piece(q, i, l, acc, gros));
      if (survol && outil === 'trace' && !main) { const r = repere(survol.i); g.fillStyle = acc; g.beginPath(); g.arc(r.x, r.y, 8, 0, 7); g.fill(); g.strokeStyle = '#0a0c12'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(r.x - 4, r.y); g.lineTo(r.x + 4, r.y); g.moveTo(r.x, r.y - 4); g.lineTo(r.x, r.y + 4); g.stroke(); }
      if (survol && outil === 'pieces' && type >= 0) { const t = quoi(type), r = repere(survol.i, t.centre ? 0 : survol.off); g.globalAlpha = .6; pastille(t, r.x, r.y, 15); g.globalAlpha = 1; }
    }
    const mots = []; if (outil === 'trace' || !T) plan.pts.forEach((q, i) => { const on = choisi?.k === 'pt' && choisi.i === i, mal = defauts.some(f => f.pts?.includes(i) || f.pente?.includes(i)), x = X(q[0] * PAS), y = Y(q[1] * PAS), r = (on ? 10 : 7) * gros; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = on ? acc : mal ? '#ff3b2f' : '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#0a0c12'; g.stroke(); if (relief() && (on || q[2] && !mots.some(m => Math.abs(m[0] - x) < 36 && Math.abs(m[1] - y) < 15)) && mots.push([x, y])) etiquette(q[2] * HAUT + ' m', x, y + r + 12); });
    if (T && outil === 'trace' && !main) for (const c of vraies(T)) marque(c, acc, gros);
    if (trait) { g.strokeStyle = acc; g.lineWidth = 6; g.beginPath(); for (const q of trait) g.lineTo(X(q[0]), Y(q[1])); g.stroke(); }
    const B = bande(); if (B) profil(B, acc, gros);
    { const R = libre(), m = [10, 20, 50, 100, 200, 500, 1000].find(v => v * vue.k > 60) || 1000, x = R[2] - m * vue.k - 20, y = R[1] + 14; g.strokeStyle = '#ffffffb0'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y); g.lineTo(x + m * vue.k, y); g.lineTo(x + m * vue.k, y - 5); g.stroke(); g.fillStyle = '#ffffffb0'; g.font = '600 13px Saira,sans-serif'; g.textAlign = 'right'; g.fillText(m + ' m', x - 8, y + 2); }
  }
  // Piste à étages : la route est repeinte du bas vers le haut, plus claire en montant, avec une ombre sous les ponts
  function etages(l) {
    const L = [], pas = 14, b = base(), fin = T.fin; for (let i = 0; i < fin; i += pas) { const z = Math.min(fin, i + pas), h = T.Z[Math.min(T.N - 1, i + (z - i >> 1))]; L.push([i, z, h, h - (T.sol ? T.sol[i] : 0)]); } L.sort((p, q) => p[2] - q[2]); g.lineCap = 'butt';
    for (const [a, z, h, air] of L) { const r = route(Math.max(0, a - 1), z, 1), k = Math.round(Math.min(1, Math.max(0, h - b) / 60) * 70); if (air > 3) { g.strokeStyle = '#00000050'; g.lineWidth = l + 12; g.stroke(r); } g.strokeStyle = '#f5f3ee'; g.lineWidth = l + 4; g.stroke(r); g.strokeStyle = `rgb(${58 + k},${63 + k},${76 + k})`; g.lineWidth = l; g.stroke(route(Math.max(0, a - 2), Math.min(fin, z + 1), 1)); }
    for (const c of vraies(T)) if (c.tunnel) { g.strokeStyle = '#0a0c12c0'; g.setLineDash([4, 4]); g.lineWidth = 2; for (const s of [-1, 1]) { const p = new Path2D(); for (let i = c.bas - 24; i <= c.bas + 24; i += 4) { const r = repere(i, s * T.hw); p.lineTo(r.x, r.y); } g.stroke(p); } g.setLineDash([]); } g.lineCap = 'round';
  }
  const surCroix = c => [X(c.x), Y(c.y) - Math.max(5, T.hw * 2 * vue.k) * .7 - (J.tactile() ? 38 : 26)]; // le bouton d'un croisement est au-dessus de lui : un point peut être posé en plein milieu
  function marque(c, acc, gros) { const on = choisi?.k === 'croix' && dist([c.x, c.y], choisi.p) < 1, [x, y] = surCroix(c), r = 13 * gros; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(X(c.x), Y(c.y)); g.stroke(); g.fillStyle = on ? acc : '#0a0c12'; g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, 5); g.fill(); g.stroke(); g.save(); g.translate(x - r * .72, y - r * .72); g.scale(r * .036, r * .036); g.fillStyle = '#fff'; g.fill(chemins.pont, 'evenodd'); g.restore(); }
  function croixSous(x, y, r) { let m = null, md = r * r; for (const c of vraies(T)) { const [u, v] = surCroix(c), d = (u - x) ** 2 + (v - y) ** 2; if (d < md) { md = d; m = c; } } return m; }
  function etiquette(t, x, y) { g.font = '600 13px Saira,sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#0a0c12d0'; g.strokeText(t, x, y + 4); g.fillStyle = '#fff'; g.fillText(t, x, y + 4); }
  function pastille(t, x, y, r) { g.fillStyle = '#0a0c12'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.save(); g.translate(x - r * .72, y - r * .72); g.scale(r * .036, r * .036); g.fillStyle = encre(t); g.fill(chemins[t.k], 'evenodd'); g.restore(); }
  function piece(q, i, l, acc, gros) {
    const t = quoi(q[0]), o = Sim.OBJETS[t.k], on = choisi?.k === 'pose' && choisi.i === i, mal = defauts.some(f => f.pose === i), long = t.genre === 'objet' ? o[q[3] ? 1 : 0] : t.genre === 'tas' ? 4 : t.k === 'mega' ? Sim.MEGA.len : t.long || 15, large = t.genre === 'objet' ? o[q[3] ? 0 : 1] : t.genre === 'tas' ? 4 : t.genre === 'turbo' ? 5.2 : t.k === 'demi' ? T.hw : t.k === 'boue' ? T.hw * .9 : T.hw * 2, off = t.k === 'demi' ? Math.sign(q[2] || 1) * T.hw * .5 : q[2] * COTE;
    const r = repere(q[1] + (t.genre === 'objet' || t.genre === 'tas' ? 0 : Math.round(long / 2)), off), c = encre(t); g.save(); g.translate(r.x, r.y); g.rotate(r.a); g.globalAlpha = .75; g.fillStyle = c; g.fillRect(-long * vue.k / 2, -large * vue.k / 2, long * vue.k, large * vue.k); g.restore(); g.globalAlpha = 1; const R = 13 * gros; pastille(t, r.x, r.y, R); if (on || mal) { g.lineWidth = 3; g.strokeStyle = mal ? '#ff3b2f' : '#fff'; g.beginPath(); g.arc(r.x, r.y, R + 3, 0, 7); g.stroke(); } if (on) { g.lineWidth = 2; g.strokeStyle = acc; g.beginPath(); g.arc(r.x, r.y, R + 6, 0, 7); g.stroke(); }
  }
  const surBande = B => { const m = hMax(); return plan.pts.map((q, i) => [B.x + T.ou[i] / T.fin * B.w, B.y + B.h - 8 - q[2] / m * (B.h - 22)]); };
  function profil(B, acc, gros) {
    g.fillStyle = '#0a0c12d8'; g.fillRect(B.x - 14, B.y, B.w + 28, B.h); const L = surBande(B), bout = plan.ouvert ? [] : [[B.x + B.w, L[0][1]]]; g.beginPath(); g.moveTo(L[0][0], B.y + B.h - 8); for (const q of [...L, ...bout]) g.lineTo(...q); g.lineTo(plan.ouvert ? L[L.length - 1][0] : B.x + B.w, B.y + B.h - 8); g.closePath(); g.fillStyle = '#ffffff1f'; g.fill(); g.beginPath(); for (const q of [...L, ...bout]) g.lineTo(...q); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    if (T.Z) { const m = hMax(), y = i => B.y + B.h - 8 - (T.Z[i] - base()) / HAUT / m * (B.h - 22), p = new Path2D(), e = Math.max(1, T.fin >> 9); for (let i = 0; i < T.fin; i += e) p.lineTo(B.x + i / T.fin * B.w, y(i)); g.strokeStyle = acc; g.lineWidth = 2.5; g.stroke(p); for (const f of defauts) if (f.a !== undefined && /Pente|sol|hauteur/.test(f.t)) { const r = new Path2D(); for (let i = f.a; i <= Math.max(f.b, f.a + 12) && i < T.fin; i += 4) r.lineTo(B.x + i / T.fin * B.w, y(i)); g.strokeStyle = '#ff3b2f'; g.lineWidth = 4; g.stroke(r); } }
    for (const f of defauts) if (f.pente) { const a = L[f.pente[0]], z = f.pente[1] ? L[f.pente[1]] : bout[0]; g.strokeStyle = '#ff3b2f'; g.lineWidth = 4; g.beginPath(); g.moveTo(...a); g.lineTo(...z); g.stroke(); }
    L.forEach((q, i) => { const on = choisi?.k === 'pt' && choisi.i === i; g.beginPath(); g.arc(q[0], q[1], (on ? 7 : 5) * gros, 0, 7); g.fillStyle = on ? acc : '#fff'; g.fill(); }); g.font = '600 13px Saira,sans-serif'; g.textAlign = 'left'; g.fillStyle = '#ffffffb0'; g.fillText(T.Z ? 'Hauteurs : tire un point vers le haut. En couleur, la route avec ses ponts' : 'Hauteurs : tire un point vers le haut', B.x - 4, B.y + 15, B.w);
  }
  // Point de la route le plus proche : { i (mètre), off (mètres, + à gauche), d (distance) }
  // Là où la route se superpose : le passage à la hauteur z, le plus près du mètre `s`, ou à défaut celui du dessus
  function proche(x, y, o = {}) {
    let bi = 0, bd = 1e18; const n = plan.ouvert ? T.fin + 1 : T.N; for (let i = 0; i < n; i++) { const d = (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (d < bd) { bd = d; bi = i; } }
    if (T.croix?.length) { let m = 1e18; for (const [i, d] of passages(x, y, Math.sqrt(bd) + 3)) { const v = o.s !== undefined ? Math.abs(i - o.s) : o.z !== undefined ? Math.abs(T.Z[i] - o.z) : -T.Z[i]; if (v < m) { m = v; bi = i; bd = d; } } } return { i: bi, off: (T.X[bi] - x) * T.TY[bi] + (y - T.Y[bi]) * T.TX[bi], d: Math.sqrt(bd) };
  }
  // Un mètre par passage de la route à moins de r mètres de cette place : [[i, d²], ...]
  function passages(x, y, r) { const L = [], n = plan.ouvert ? T.fin + 1 : T.N; let der = -99; for (let i = 0; i < n; i++) { const d = (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (d > r * r) continue; if (i - der > 30) L.push([i, d]); else if (d < L[L.length - 1][1]) L[L.length - 1] = [i, d]; der = i; } return L; }

  /* ---------- la main sur le plan ---------- */
  const doigts = new Map(); let geste = null; // geste : { k: 'pt' | 'pose' | 'vue' | 'haut' | 'trait' | 'deux', av (pour défaire), A (ancres) }
  const ici = e => { const r = toile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function pointSous(x, y, r) { let m = -1, md = r * r; if (choisi?.k === 'pt') { const q = plan.pts[choisi.i]; if (q && (X(q[0] * PAS) - x) ** 2 + (Y(q[1] * PAS) - y) ** 2 < md * .4) return choisi.i; } plan.pts.forEach((q, i) => { const d = (X(q[0] * PAS) - x) ** 2 + (Y(q[1] * PAS) - y) ** 2; if (d < md) { md = d; m = i; } }); return m; }
  function pieceSous(x, y, r) { let m = -1, md = r * r; plan.poses.forEach((q, i) => { const t = quoi(q[0]), p = repere(q[1] + (t.genre === 'objet' || t.genre === 'tas' ? 0 : Math.round((t.long || 15) / 2)), t.k === 'demi' ? Math.sign(q[2] || 1) * T.hw * .5 : q[2] * COTE), d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < md) { md = d; m = i; } }); return m; }
  function calerPiece(q, n) { const t = quoi(q[0]); q[1] = borne(n.i - (t.genre === 'objet' || t.genre === 'tas' ? 0 : Math.round((t.long || 15) / 2)), 0, T.fin); q[2] = t.centre ? 0 : Math.round(borne(n.off, -T.hw, T.hw) / COTE); }
  function poserPiece(n) { if (plan.poses.length >= Pistes.MAX.poses) { J.jouer('erreur'); Mobile.dire(`${Pistes.MAX.poses} pièces au plus.`, 2500); return false; } const q = [type, 0, 0, 0]; calerPiece(q, n); plan.poses.push(q); choisi = { k: 'pose', i: plan.poses.length - 1 }; J.jouer('valider'); return true; }
  function insererPoint(n) {
    if (plan.pts.length >= Pistes.MAX.pts) { J.jouer('erreur'); Mobile.dire(`${Pistes.MAX.pts} points au plus.`, 2500); return -1; } let j = T.ou.length - 1; while (j > 0 && T.ou[j] > n.i) j--; const a = plan.pts[j], z = plan.pts[(j + 1) % plan.pts.length], fin = j + 1 < T.ou.length ? T.ou[j + 1] : T.N, u = (n.i - T.ou[j]) / Math.max(1, fin - T.ou[j]);
    plan.pts.splice(j + 1, 0, [Math.round(T.X[n.i] / PAS), Math.round(T.Y[n.i] / PAS), Math.round(a[2] + (z[2] - a[2]) * u)]); return j + 1;
  }
  toile.addEventListener('pointerdown', e => {
    if (e.button > 1) return; e.preventDefault(); document.activeElement?.blur?.(); surPlan = true; survol = null; const [x, y] = ici(e), doigt = e.pointerType !== 'mouse', r = doigt ? 26 : 14; try { toile.setPointerCapture(e.pointerId); } catch { /* pointeur déjà levé */ } doigts.set(e.pointerId, [x, y]);
    if (doigts.size === 2) { if (geste?.av && geste.bouge) { plan = JSON.parse(geste.av); T = null; calculer(); } trait = null; const [p, q] = [...doigts.values()]; geste = { k: 'deux', d: Math.hypot(p[0] - q[0], p[1] - q[1]), x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }; return; } if (doigts.size > 2) return;
    const av = photo(), depart = { x0: x, y0: y, vx: vue.x, vy: vue.y, av, avant: choisi, bouge: false }; if (e.button === 1) { geste = { ...depart, k: 'vue' }; return; }
    if (main) { trait = [[monX(x), monY(y)]]; geste = { ...depart, k: 'trait' }; peindre(); return; }
    const B = bande(); if (B && y > B.y && x > B.x - 20 && x < B.x + B.w + 20) { let m = -1, md = doigt ? 40 : 22; surBande(B).forEach((q, i) => { const d = Math.abs(q[0] - x); if (d < md) { md = d; m = i; } }); if (m >= 0) { choisi = { k: 'pt', i: m }; geste = { ...depart, k: 'haut', h0: plan.pts[m][2], m: hMax(), B }; } else geste = { ...depart, k: 'rien' }; peindre(); return; }
    if (outil === 'trace') {
      const cx = T && croixSous(x, y, r); let i = cx ? -1 : pointSous(x, y, r); if (cx) { choisi = { k: 'croix', p: [cx.x, cx.y] }; geste = { ...depart, k: 'rien' }; J.jouer('onglet'); peindre(); return; }
      const n = i < 0 && T ? proche(monX(x), monY(y)) : null; if (n && n.d < Math.max(T.hw, r * .8 / vue.k)) { const L = lieux(); i = insererPoint(n); if (i >= 0) { refaire(true); replacer(L); calculer(true); J.jouer('onglet'); } }
      if (i >= 0) { choisi = { k: 'pt', i }; geste = { ...depart, k: 'pt', A: ancres(), dx: X(plan.pts[i][0] * PAS) - x, dy: Y(plan.pts[i][1] * PAS) - y }; peindre(); return; }
    } else if (outil === 'pieces' && T) {
      let i = pieceSous(x, y, r); if (i < 0 && type >= 0) { const n = proche(monX(x), monY(y)); if (n.d < Math.max(T.hw + 2, r / vue.k) && poserPiece(n)) { i = plan.poses.length - 1; calculer(); } }
      if (i >= 0) { choisi = { k: 'pose', i }; geste = { ...depart, k: 'pose' }; peindre(); return; }
    } geste = { ...depart, k: 'vue' };
  });
  toile.addEventListener('pointermove', e => {
    const [x, y] = ici(e); if (doigts.has(e.pointerId)) doigts.set(e.pointerId, [x, y]); else { const n = T && !main && e.pointerType === 'mouse' ? proche(monX(x), monY(y)) : null, s = n && n.d < Math.max(T.hw, 11 / vue.k) && (outil === 'trace' ? pointSous(x, y, 14) < 0 : outil === 'pieces' && type >= 0 && pieceSous(x, y, 14) < 0) ? n : null; if (s || survol) { survol = s; peindre(); } toile.style.cursor = main ? 'crosshair' : s ? 'copy' : T && (outil === 'trace' ? pointSous(x, y, 14) : pieceSous(x, y, 14)) >= 0 ? 'move' : 'grab'; return; }
    if (!geste) return; const G = geste;
    if (G.k === 'deux') { const [p, q] = [...doigts.values()], d = Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1])), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, wx = monX(G.x), wy = monY(G.y); vue.k = borne(vue.k * d / Math.max(20, G.d), .06, 6); vue.x = wx - (mx - W / 2) / vue.k; vue.y = wy + (my - H / 2) / vue.k; Object.assign(G, { d, x: mx, y: my }); peindre(); return; }
    if (!G.bouge && Math.hypot(x - G.x0, y - G.y0) < 4) return; G.bouge = true;
    if (G.k === 'vue') { vue.x = G.vx - (x - G.x0) / vue.k; vue.y = G.vy + (y - G.y0) / vue.k; peindre(); }
    else if (G.k === 'trait') { const q = [monX(x), monY(y)], a = trait[trait.length - 1]; if (dist(q, a) * vue.k > 5) { trait.push(q); peindre(); } }
    else if (G.k === 'pt') { const q = plan.pts[choisi.i], m = Pistes.MAX.coord, nx = borne(Math.round(monX(x + G.dx) / PAS), -m, m), ny = borne(Math.round(monY(y + G.dy) / PAS), -m, m); if (nx !== q[0] || ny !== q[1]) { q[0] = nx; q[1] = ny; refaire(); suivre(G.A); calculer(true); } }
    else if (G.k === 'haut') { const q = plan.pts[choisi.i], h = borne(Math.round(G.h0 + (G.y0 - y) / (G.B.h - 22) * G.m), 0, Pistes.MAX.haut); if (h !== q[2]) { q[2] = h; calculer(); } }
    else if (G.k === 'pose') { const q = plan.poses[choisi.i]; calerPiece(q, proche(monX(x), monY(y), { s: q[1] })); calculer(); }
  });
  function lever(e) {
    if (!doigts.delete(e.pointerId)) return; const G = geste; if (doigts.size) { if (G?.k === 'deux') geste = { k: 'rien' }; return; } geste = null; if (!G || G.k === 'deux' || G.k === 'rien') { redessiner(); return; }
    if (G.k === 'trait') { const L = trait; trait = null; const p = e.type === 'pointerup' && depuisTrait(L, plan); if (p) { commencer(p); if (defauts.length) Mobile.dire('Les endroits rouges restent à corriger : tire les points.', 4000); } else peindre(); return; }
    if (G.k === 'vue' && !G.bouge) choisi = null; if (photo() !== G.av) { noter(G.av); garder(); } redessiner();
  }
  toile.addEventListener('pointerup', lever); toile.addEventListener('pointercancel', lever); toile.addEventListener('pointerleave', () => { if (survol) { survol = null; peindre(); } });
  function zoomer(f, x = W / 2, y = H / 2) { const wx = monX(x), wy = monY(y); vue.k = borne(vue.k * f, .06, 6); vue.x = wx - (x - W / 2) / vue.k; vue.y = wy + (y - H / 2) / vue.k; peindre(); }
  toile.addEventListener('wheel', e => { e.preventDefault(); zoomer(Math.exp(-borne(e.deltaY, -240, 240) * .0022), ...ici(e)); }, { passive: false }); toile.addEventListener('contextmenu', e => e.preventDefault());
  // Ctrl+Z et ses amis : game.js laisse passer toutes les touches prises avec Ctrl
  addEventListener('keydown', e => { if (Menu.ecran !== 'editeur' || !(e.ctrlKey || e.metaKey) || e.target.matches?.('input') || !$('who').hidden) return; const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); defaire(k === 'y' || e.shiftKey ? 1 : -1); } });
  addEventListener('resize', () => { if (Menu.ecran === 'editeur') { taille(); peindre(); } }); addEventListener('pagehide', () => { if (Menu.ecran === 'editeur') garder(true); });

  /* ---------- panneaux de l'éditeur ---------- */
  const longueur = l => l >= 1000 ? (l / 1000).toFixed(2).replace('.', ',') + ' km' : Math.round(l) + ' m', nomMonde = i => Circuits.monde(Pistes.MONDES[i].id).nom;
  function etat() { return main ? 'Trace la route d\'un seul trait, sur le plan. Elle peut se croiser.' : !plan.pts.length ? '' : defauts.length ? defauts[0].t + (defauts.length > 1 ? ` <small>et ${J.pluriel(defauts.length - 1, 'autre point')} à corriger</small>` : '') : `${longueur(T.fin * plan.tours)}.${vraies(T).length ? ' ' + J.pluriel(vraies(T).length, 'croisement') + '.' : ''} Prête : fais un tour pour la publier.`; }
  function dire() { const e = $('edEtat'); if (!e) return; const t = etat(); if (e.dataset.t !== t) { e.dataset.t = t; e.innerHTML = `<span>${t}</span>`; } e.classList.toggle('mal', !main && !!defauts.length); e.hidden = !t; const p = document.querySelector('[data-a="ed:essai"]'); if (p) defauts.length || !T ? p.setAttribute('aria-disabled', 'true') : p.removeAttribute('aria-disabled'); }
  function panneau() {
    if (!plan.pts.length || main) return `<h1>${plan.pts.length ? 'Redessiner' : 'Nouvelle piste'}</h1><p class="mot">Dessine la route au doigt ou à la souris. Si le trait revient à son début, c'est une boucle. Sinon, le départ et l'arrivée sont séparés. Si elle se croise, un pont se construit tout seul.</p>${cyc('Monde', nomMonde(plan.monde), 'ed:monde', { d: 1 })}<h2>Ou pars d'un modèle</h2><div class="edMod">${Object.entries(MODELES).map(([k, m]) => b(m[0], 'ed:modele-' + k, { c: 'fin' })).join('')}${b('Au hasard', 'ed:hasard', { c: 'fin' })}</div><h2>Avec des ponts</h2><div class="edMod">${Object.entries(PONTS).map(([k, m]) => k !== 'tirebouchon' || Pistes.relief(plan) ? b(m, 'ed:modele-' + k, { c: 'fin' }) : '').join('')}</div>${plan.pts.length ? b('Garder l\'ancien tracé', 'ed:main', { c: 'fin' }) : ''}`;
    const haut = U.onglets([['trace', 'Tracé'], ['pieces', 'Pièces'], ['reglages', 'Réglages']], outil, 'edOnglet'), q = choisi && (choisi.k === 'pt' ? plan.pts : plan.poses)[choisi.i];
    const cx = choisi?.k === 'croix' && vraies(T).find(c => dist([c.x, c.y], choisi.p) < 1); if (outil === 'trace' && cx) return `${haut}<h2>Croisement</h2><p class="mot">Le pont passe ${Math.round(cx.vide)} m au-dessus. Tire les points autour pour changer sa place.</p>${cyc('Dessous', cx.tunnel ? 'Tunnel' : 'Passage ouvert', 'ed:tunnel')}<div class="edMod">${b('Échanger dessus et dessous', 'ed:inverser', { c: 'fin' })}</div>`;
    if (outil === 'trace') return `${haut}<p class="mot">Tire un point pour le déplacer. Appuie sur la route pour en ajouter un.${vraies(T).length ? ' Appuie sur un croisement pour choisir qui passe dessus, ou mettre un tunnel.' : ' La route peut se croiser : un pont se construit tout seul.'}</p>${q && choisi.k === 'pt' ? `${cyc('Point', `${choisi.i + 1} sur ${plan.pts.length}`, 'ed:point')}${cyc('Hauteur', q[2] * HAUT + ' m', 'ed:haut')}<div class="edMod">${b('Supprimer', 'ed:suppr', { c: 'fin' })}${plan.ouvert || !choisi.i ? '' : b('Départ ici', 'ed:depart', { c: 'fin' })}</div>` : ''}<h2>Toute la piste</h2><div class="edMod">${b('Arranger', 'ed:arranger', { c: 'fin' })}${b('Changer de sens', 'ed:sens', { c: 'fin' })}${b('Redessiner', 'ed:main', { c: 'fin' })}</div>`;
    if (outil === 'pieces') return `${haut}<p class="mot">${type >= 0 ? quoi(type).k === 'mega' ? 'Méga saut : pose-le en haut d\'une ligne droite de 190 m, et fais descendre la route derrière pour voler loin.' : `${quoi(type).nom} : appuie sur la route pour la poser.` : 'Choisis une pièce, puis appuie sur la route. Une pièce posée se déplace en la tirant.'}</p>${q && choisi.k === 'pose' ? `<div class="edMod">${quoi(q[0]).genre === 'objet' ? b(q[3] ? 'Dans le sens' : 'En travers', 'ed:tourner', { c: 'fin' }) : ''}${T?.croix?.length && passages(T.X[q[1]], T.Y[q[1]], T.hw * 1.6).length > 1 ? b('Autre étage', 'ed:etage', { c: 'fin' }) : ''}${b(`Retirer`, 'ed:suppr', { c: 'fin' })}</div>` : ''}<div class="edTypes">${Pistes.TYPES.map((t, i) => [t, i]).sort((a, b) => (a[0].k === 'mega' ? 1.5 : a[1]) - (b[0].k === 'mega' ? 1.5 : b[1])).map(([t, i]) => Pistes.permis(i, plan.monde) ? `<button data-a="ed:type-${i}" data-k="ed:type-${i}" aria-pressed="${type === i}" style="--h:${encre(t)}">${signe(t.k)}<span>${t.nom}</span></button>` : '').join('')}</div>`;
    return `${haut}<div class="edNom"><label for="edNom">Nom de la piste</label><input id="edNom" data-k="edNom" maxlength="${Pistes.MAX.nom}" value="${esc(plan.nom)}" spellcheck="false" autocomplete="off"></div>${cyc('Monde', nomMonde(plan.monde), 'ed:monde')}${cyc('Type', plan.ouvert ? 'D\'un bout à l\'autre' : 'Boucle', 'ed:ouvert')}${plan.ouvert ? '' : cyc('Tours', plan.tours, 'ed:tours')}${cyc('Route', plan.large ? 'Large' : 'Normale', 'ed:large')}${Pistes.MONDES[plan.monde].o.drift ? cyc('Épreuve', plan.points ? 'Drift au score' : 'Chrono', 'ed:points') : ''}`;
  }
  const S = {};
  S.editeur = {
    nom: 'Éditeur', plateau: 'plan', parent: 'pistes', titre: () => esc(plan.nom), cadre: () => [0, 0], onglets: true,
    entre() { surPlan = false; if (!cle) cle = Scores.uid(); }, sort(n) { garder(true); liberer(n); },
    onglet(d) { const L = ['trace', 'pieces', 'reglages']; if (!main) U.actions.edOnglet(L[(L.indexOf(outil) + d + 3) % 3]); },
    html: () => `<div class="edPlan" id="edPlan"></div><p class="edEtat" id="edEtat" role="status"></p><section class="col g edPan" data-defile>${panneau()}</section>
      <div class="edBas"><div class="edZoom"><button data-a="ed:avant" data-k="ed:avant" aria-label="Annuler" ${hist.length ? '' : 'aria-disabled="true"'}><svg viewBox="0 0 24 24"><path d="M9 5L4 10L9 15M4 10H14A5 5 0 0 1 14 20H9"/></svg></button><button data-a="ed:apres" data-k="ed:apres" aria-label="Rétablir" ${futur.length ? '' : 'aria-disabled="true"'}><svg viewBox="0 0 24 24"><path d="M15 5L20 10L15 15M20 10H10A5 5 0 0 0 10 20H15"/></svg></button><button data-a="ed:moins" data-k="ed:moins" aria-label="Voir de plus loin"><svg viewBox="0 0 24 24"><path d="M5 12H19"/></svg></button><button data-a="ed:plus" data-k="ed:plus" aria-label="Voir de plus près"><svg viewBox="0 0 24 24"><path d="M5 12H19M12 5V19"/></svg></button><button data-a="ed:cadrer" data-k="ed:cadrer" aria-label="Voir toute la piste"><svg viewBox="0 0 24 24"><path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"/></svg></button></div>${plan.pts.length && !main ? b('Tester la piste', 'ed:essai', { c: 'fort', off: !!defauts.length || !T, d: 1 }) : ''}</div>`,
    apres() { document.body.dataset.monde = Pistes.MONDES[plan.monde].id; taille(); dire(); peindre(); const n = $('edNom'); if (n) n.oninput = () => { plan.nom = Pistes.nomPropre(n.value); garder(); }; },
    touche(e) {
      if (e.target.matches?.('input')) return false; const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.code]; if (e.code === 'Tab') surPlan = false;
      if ((e.code === 'Delete' || e.code === 'Backspace') && choisi) { supprimer(); return true; }
      if (D && surPlan && choisi?.k === 'pt') { changer(() => { const q = plan.pts[choisi.i]; q[0] += D[0]; q[1] += D[1]; }, 'bouge'); return true; }
      if (D && surPlan && choisi?.k === 'pose') { changer(() => { const q = plan.poses[choisi.i], t = quoi(q[0]); q[1] = borne(q[1] + (D[1] || 0) * 2, 0, T.fin); if (!t.centre) q[2] = borne(q[2] - D[0], -Pistes.MAX.off, Pistes.MAX.off); }); return true; }
      if (e.key === '+' || e.key === '=') { zoomer(1.25); return true; } if (e.key === '-') { zoomer(.8); return true; } return false;
    },
  };
  // Change le choix gardé pour le croisement choisi, ou en crée un
  function regleCroix(f) { const p = choisi?.p; if (!p || !T?.croix) return; changer(() => { let q = plan.croix.find(q => dist([q[0] * PAS, q[1] * PAS], p) < 40); if (!q) plan.croix.push(q = [Math.round(p[0] / PAS), Math.round(p[1] / PAS), 0, 0]); f(q); T = null; }); }
  const tourne = (L, v, d) => L[(L.indexOf(v) + d + L.length) % L.length];
  const AGIR = {
    neuf() { ouvrir({ ...VIDE(), monde: Math.max(0, Pistes.MONDES.findIndex(m => m.id === J.track.theme)) }); }, main() { if (main) { main = false; cadrer(); } else { main = true; choisi = null; } Menu.maj(true); }, hasard: () => commencer(hasard(plan)),
    avant: () => defaire(-1), apres: () => defaire(1), moins: () => zoomer(.75), plus: () => zoomer(1.33), cadrer, suppr: supprimer,
    arranger() { const q = arranger(plan), grand = T && plan.etages && Pistes.tracer(q, true).fin > T.fin * 1.08; choisi = null; if (grand) cadree = false; changer(() => { plan.pts = q.pts; if (grand) { plan.poses = q.poses; plan.croix = q.croix || []; T = null; } }, grand ? '' : 'sol'); if (defauts.length) Mobile.dire('Le reste se corrige à la main : ' + defauts[0].t.toLowerCase(), 4000); },
    sens() { choisi = null; changer(() => { const [a, ...r] = plan.pts; plan.pts = plan.ouvert ? plan.pts.reverse() : [a, ...r.reverse()]; }, 'sol'); }, depart() { const i = choisi.i; choisi = { k: 'pt', i: 0 }; changer(() => { plan.pts = [...plan.pts.slice(i), ...plan.pts.slice(0, i)]; }, 'sol'); },
    point(d) { choisi.i = (choisi.i + d + plan.pts.length) % plan.pts.length; Menu.maj(); peindre(); }, inverser: () => regleCroix(q => { q[2] ^= 1; }), tunnel: () => regleCroix(q => { q[3] ^= 1; }),
    etage() { changer(() => { const q = plan.poses[choisi.i], L = passages(T.X[q[1]], T.Y[q[1]], T.hw * 1.6).map(a => a[0]), k = L.findIndex(i => Math.abs(i - q[1]) < 30); q[1] = L[(k + 1) % L.length]; }); },
    haut(d) { changer(() => { const q = plan.pts[choisi.i]; q[2] = borne(q[2] + d, 0, Pistes.MAX.haut); }); }, tourner() { changer(() => { plan.poses[choisi.i][3] ^= 1; }); },
    monde(d) { changer(() => { plan.monde = (plan.monde + d + 5) % 5; if (!Pistes.relief(plan)) { const z = plan.pts[0]?.[2] || 0; for (const q of plan.pts) q[2] = plan.etages ? Math.max(0, q[2] - z) : 0; } plan.poses = plan.poses.filter(q => Pistes.permis(q[0], plan.monde)); if (!Pistes.MONDES[plan.monde].o.drift) plan.points = false; choisi = null; if (type >= 0 && !Pistes.permis(type, plan.monde)) type = -1; }); },
    ouvert() { choisi = null; changer(() => { plan.ouvert = !plan.ouvert; if (plan.ouvert) plan.tours = 1; }, 'sol'); }, tours(d) { changer(() => { plan.tours = tourne([1, 2, 3, 4, 5], plan.tours, d); }); }, large() { changer(() => { plan.large = !plan.large; }); }, points() { changer(() => { plan.points = !plan.points; }); },
    essai, publier, revenir() { Menu.aller('editeur'); },
    // liste des pistes
    code(d, el) { ouvrirCode($('edCode')?.value); }, courir() { const id = prendre(); if (!id) return; if (but === 'amis') Salon.choisirCircuit(id); else U.salon(id); }, copier() { const id = publiee || prendre(); if (id) partager(id); }, envoyer() { const id = publiee || prendre(); if (id) navigator.share({ title: 'Ghostline', text: `Bats mon temps sur « ${nomDe(id)} »${Scores.online ? '' : '. Code à coller dans Ghostline :\n' + texteCode(id)}`, ...(Scores.online ? { url: texteCode(id) } : {}) }).catch(() => {}); },
    modifier() { const s = laCarte(); if (!s) return; if (s.k) ouvrir(Pistes.lire(s.d), s.k); else { const p = Pistes.lire(s.d); ouvrir(p, null); Mobile.dire('Tu modifies une copie : la piste publiée ne change pas.', 3500); } },
    retirer() { const s = laCarte(); if (!s) return; if (Date.now() - sur > 3000) { sur = Date.now(); Menu.maj(); setTimeout(() => Menu.ecran === 'pistes' && Menu.maj(), 3050); return; } sur = 0; if (s.k) jeter(s.k); else Pistes.oublier(s.id); sel = ''; J.jouer('retour'); Menu.maj(true); }, courirPubliee() { U.salon(publiee); },
  };

  /* ---------- le tour d'essai ---------- */
  function essai() { if (!T || defauts.length) { J.jouer('erreur'); return; } garder(true); const d = Pistes.coder(plan), p = Pistes.juger(d); if (!p) { J.jouer('erreur'); Mobile.dire('Cette piste ne respecte pas encore toutes les règles.', 3000); return; } const id = Pistes.essayer(d, p); fini = null; publiee = ''; envoi = ''; Mobile.dire('Va au bout : ce tour prouve qu\'on peut finir ta piste.', 4500); U.lancer(id, { type: 'piste' }); }
  // Le tour est fini : il est rejoué ici comme un temps de classement. e : { t, b, r, m, d }
  function arrivee(h, track, e, feter) { const seul = h.dev === 'tout' && Input.Tactile.o.actif && !h.auto && !Mobile.merite(h.c); fini = { id: track.id, e, seul, nul: !!track.points && !(h.c.pts > 0), ok: false }; fini.ok = !seul && !fini.nul && Race.verify(track, e); feter(); }
  // En quittant l'éditeur, le jeu revient au dernier vrai circuit : une piste en essai n'a ni temps ni IA
  function liberer(n) { if (['editeur', 'edFin', null].includes(n)) return; setTimeout(() => { if (Menu.ecran && Pistes.brouillon(J.track.id)) { const l = store.get('last'), v = J.track.id; J.charger(Circuits.valable(l) ? l : 'stade').then(() => { if (J.track.id !== v) { Pistes.abandonner(v); delete Circuits.fiches[v]; } }); } }, 0); }
  S.edFin = {
    nom: 'Tour d\'essai', plateau: '', parent: 'editeur', fil: false, cadre: () => U.deux() ? [-2 * U.rem(), 0] : [0, innerHeight * .6], sort: liberer, retour: () => publiee ? Menu.aller('pistes') : Menu.aller('editeur'),
    html() {
      if (publiee) return `<section class="bilan edBilan"><h1 class="or">Piste publiée</h1><p class="mot">${Scores.online ? 'Donne ce lien ou ce code : tes amis courent dessus, et leurs temps arrivent dans le classement.' : 'Donne ce code à tes amis : ils le collent dans « Créer », puis courent sur ta piste.'}</p>${codeHtml(publiee)}${envoi ? `<p class="mot fin">${envoi}</p>` : ''}<div class="actions">${b('Courir dessus', 'ed:courirPubliee', { c: 'fort' })}${b('Mes pistes', 'va:pistes')}</div></section>`;
      const f = fini, F = Circuits.fiche(J.track.id, true), non = !f ? 'Ce tour n\'est pas allé au bout.' : f.seul ? 'La voiture a trop roulé toute seule. Dirige avec le pouce pour que le tour compte.' : f.nul ? 'Aucun point marqué. Fais au moins une glisse.' : f.ok ? '' : 'Ce tour n\'a pas pu être vérifié. Recommence.', deja = f && Pistes.connue(f.id);
      return `<section class="bilan edBilan"><h1>${non ? 'Tour à refaire' : 'Piste validée'}</h1>${f && !non ? `<div class="score"><div><b class="chrono ${F.points ? 'enpts' : ''}">${Format.valeur(F, f.e.t)}</b><span class="encore">Le premier ${F.points ? 'score' : 'temps'} à battre</span></div></div>` : ''}<p class="mot">${non || (deja ? 'Cette piste est déjà publiée, à l\'identique.' : `« ${esc(plan.nom)} » peut être publiée. Ensuite elle ne change plus : la modifier en crée une autre.`)}</p>${envoi && envoi !== '…' ? `<p class="edErr" role="alert">${envoi}</p>` : ''}
        <div class="actions">${non ? b('Refaire un tour', 'rejouer', { c: 'fort', d: 1, s: J.tactile() ? '' : 'R' }) : b(envoi === '…' ? 'Envoi…' : deja ? 'Voir son code' : 'Publier', 'ed:publier', { c: 'fort', d: 1, off: envoi === '…' }) + b('Refaire un tour', 'rejouer', { s: J.tactile() ? '' : 'R' })}${b('Revenir au plan', 'ed:revenir')}</div></section>`;
    },
    touche(e) { if (e.code === 'KeyR' && !publiee && !e.repeat) { U.actions.rejouer(); return true; } return false; },
  };
  async function publier() {
    const f = fini, seat = Scores.seats[0]; if (!f?.ok || envoi === '…' || !seat) return; const plan0 = plan, d = Pistes.coder(plan), k = cle; if (Pistes.idDe(d) !== f.id) return Menu.aller('editeur'); let srv = 0, mot = '';
    if (Scores.online) {
      envoi = '…'; Menu.maj(); try { await Scores.piste(f.id, { ...f.e, donnee: d }, seat); srv = 1; } catch (x) { if (x.jeu && x.status !== 429 && x.status < 500) { envoi = esc(x.message); if (Menu.ecran === 'edFin') Menu.maj(true); return; } mot = 'Le serveur ne répond pas pour le moment. Ta piste est gardée ici et partira toute seule dès son retour.'; }
      if (fini !== f || plan !== plan0) { envoi = ''; if (!srv) return; }
    }
    envoi = mot; const id = Pistes.recevoir(d, { a: seat.name, t: f.e.t, de: 'moi', srv }); if (!id) { envoi = 'Publication refusée.'; Menu.maj(true); return; } Scores.add(id, seat.id, f.e); Profil.rattraper(seat.id, Circuits.fiche(id, true)); if (k) jeter(k);
    if (Menu.ecran === 'edFin') { publiee = id; J.jouer('feuArtifice'); Menu.maj(true); }
  }

  /* ---------- partager ---------- */
  const nomDe = id => Sim.PISTES[id]?.name || 'Piste', texteCode = id => { const m = Pistes.infos(id) || {}; return Scores.online ? `${location.origin}${location.pathname}?piste=${id.slice(1)}` : Pistes.codeLong(Pistes.donnee(id), m.a, m.t); }; let copieA = 0;
  const codeHtml = id => `<div class="edPart">${Scores.online ? `<strong class="sel">${Pistes.codeCourt(id)}</strong>` : `<textarea readonly rows="3" id="edTexte" aria-label="Code de la piste">${esc(texteCode(id))}</textarea>`}<div class="rang">${b(Date.now() - copieA < 1600 ? 'Copié' : Scores.online ? 'Copier le lien' : 'Copier le code', 'ed:copier', { d: 1 })}${navigator.share ? b('Envoyer', 'ed:envoyer') : ''}</div></div>`;
  async function partager(id) {
    const t = texteCode(id); montre = id; Menu.maj(); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const z = $('edTexte'); if (z) { z.focus(); z.select(); z.setSelectionRange(0, t.length); try { ok = document.execCommand('copy'); } catch { /* interdit ici */ } } }
    if (ok) { copieA = Date.now(); setTimeout(() => /^(pistes|edFin)$/.test(Menu.ecran || '') && Menu.maj(), 1700); } else Mobile.dire('Copie refusée : sélectionne le code et copie-le à la main.', 3500); Menu.maj();
  }

  /* ---------- la liste des pistes ---------- */
  let but = '', liste = 'mes', sel = '', montre = '', saisie = '', erreur = '', cherche = false, sur = 0, serveur = null, attendue = ''; const vues = new Map();
  const vuePlan = d => { let v = vues.get(d); if (!v) { const p = Pistes.lire(d); if (!p) return null; let pts = p.pts.map(q => [q[0] * PAS, -q[1] * PAS]), long = 0; if (assez(p)) { const t = Pistes.tracer(p); long = t.fin * p.tours; pts = []; for (let i = 0; i < t.fin; i += Math.max(1, Math.round(t.fin / 130))) pts.push([t.X[i], -t.Y[i]]); } v = { p, long, f: pts.length ? { pts, ouvert: p.ouvert || !assez(p) } : null }; vues.set(d, v); if (vues.size > 300) vues.delete(vues.keys().next().value); } return v; };
  const miennes = () => Pistes.liste.map(id => ({ id, d: Pistes.donnee(id), ...Pistes.infos(id) })), cartes = () => liste === 'brouillons' ? lireB().map(x => ({ id: x.k, k: x.k, d: x.d })) : liste === 'serveur' ? serveur || [] : miennes().filter(x => (x.de === 'moi') === (liste === 'mes'));
  const laCarte = () => cartes().find(x => x.id === sel) || null;
  // Piste choisie, prête à courir. Celles du serveur ne sont rangées ici qu'à ce moment
  function prendre() { const s = laCarte(); if (!s || s.k) return ''; const id = Pistes.recevoir(s.d, { a: s.a, t: s.t, de: 'serveur', srv: 1 }, false); if (!id) { erreur = 'Cette piste n\'est pas jouable avec cette version du jeu.'; Menu.maj(); } return id; }
  async function charger() { if (!Scores.online) return; try { const r = await Scores.api('pistes'); serveur = (r.pistes || []).filter(x => typeof x.d === 'string' && Pistes.idDe(x.d) === x.id && vuePlan(x.d)).map(x => ({ id: x.id, d: x.d, a: Pistes.nomPropre(x.a).slice(0, 16), t: +x.t || 0, n: +x.n || 0 })); } catch { serveur ||= null; } if (Menu.ecran === 'pistes' && liste === 'serveur') Menu.maj(); }
  function carte(s) { const v = vuePlan(s.d); if (!v) return ''; const e = s.k ? null : Scores.list(s.id, Scores.seats[0]?.id)[0], f = { points: v.p.points }; return `<button class="carte" data-a="edCarte:${s.id}" data-k="edCarte:${s.id}" data-m="${Pistes.MONDES[v.p.monde].id}" aria-pressed="${s.id === sel}">${!s.k && typeof Chasse !== 'undefined' ? Chasse.marque(s.id) : ''}<span class="cn">${esc(v.p.nom)}</span>${U.trace(v.f)}<span class="cp"><em>${s.k ? 'Brouillon' : e ? Format.valeur(f, e.t) : 'À courir'}</em><i>${liste === 'mes' || s.k ? longueur(v.long) : esc(s.a || 'Inconnu')}</i></span></button>`; }
  function detail(s) {
    const v = vuePlan(s.d), p = v.p, f = { points: p.points }, e = s.k ? null : Scores.list(s.id, Scores.seats[0]?.id)[0], best = s.k ? 0 : Math.min(Scores.best(s.id)?.t || 1e9, s.t || 1e9);
    return `<h2>${esc(p.nom)}</h2><p class="puces"><span class="et">${nomMonde(p.monde)}</span>${p.points ? '<span class="et">Drift au score</span>' : ''}<span>${p.ouvert ? 'D\'un bout à l\'autre' : p.tours > 1 ? p.tours + ' tours' : 'Boucle'}</span><span>${longueur(v.long)}</span>${s.a ? `<span>Par ${esc(s.a)}</span>` : ''}</p>${s.k ? '' : `<div class="faits"><div><small>Ton record</small><b>${e ? Format.valeur(f, e.t) : 'Aucun'}</b></div><div><small>À battre</small><b>${best < 1e8 ? Format.valeur(f, best) : 'Personne'}</b></div></div>`}
      ${s.k ? b('Continuer', 'ed:modifier', { c: 'fort', d: 1 }) : b(but === 'amis' ? 'Choisir cette piste' : 'Courir ici', 'ed:courir', { c: 'fort', d: 1 })}${but === 'amis' ? '' : `${montre === s.id ? codeHtml(s.id) : ''}<div class="edMod">${s.k || montre === s.id ? '' : b('Partager', 'ed:copier', { c: 'fin' })}${s.k ? '' : b('Modifier une copie', 'ed:modifier', { c: 'fin' })}${liste === 'serveur' ? '' : b(Date.now() - sur < 3000 ? 'Appuie encore' : s.k ? 'Effacer' : 'Retirer', 'ed:retirer', { c: 'fin' })}</div>`}`;
  }
  const RIEN = { mes: 'Tu n\'as encore rien publié. Dessine ta piste, finis un tour dessus, et elle arrive ici.', amis: 'Les pistes de tes amis arrivent ici quand tu entres leur code, ou quand vous courez dessus au salon.', brouillons: 'Une piste commencée se garde ici toute seule.', serveur: 'Aucune piste publiée pour le moment.' };
  S.pistes = {
    nom: 'Pistes des joueurs', plateau: 'decor', parent: 'accueil', onglets: true, cadre: () => [0, 0], onglet(d) { const L = ongletsL().map(x => x[0]); U.actions.edListe(L[(L.indexOf(liste) + d + L.length) % L.length]); },
    entre(a) { but = a.but || ''; montre = ''; erreur = ''; sur = 0; if (a.id && Pistes.connue(a.id)) { liste = Pistes.infos(a.id)?.de === 'moi' ? 'mes' : Pistes.liste.includes(a.id) ? 'amis' : liste; sel = a.id; } else if (publiee) { liste = 'mes'; sel = publiee; } else if (!cartes().length) liste = ongletsL().map(x => x[0]).find(k => { const l = liste; liste = k; const n = cartes().length; liste = l; return n; }) || 'mes'; if (!laCarte()) sel = cartes()[0]?.id || ''; charger(); if (a.code) { const c = a.code; setTimeout(() => ouvrirCode(c), 0); } },
    html() { const L = cartes(), s = laCarte(); return `<section class="col g large edListe" data-defile>${s ? detail(s) : `<h1>Crée ta piste</h1><p class="mot">Dessine la route, pose des tremplins et des obstacles. Quand tu l'as finie une fois, tes amis peuvent la courir avec un code.</p>`}${but === 'amis' ? '' : b('Dessiner une piste', 'ed:neuf', { c: s ? '' : 'fort', d: s ? 0 : 1 })}<form class="code" id="fPiste"><label for="edCode">Code d'un ami</label><input id="edCode" data-k="edCode" value="${esc(saisie)}" maxlength="4000" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="${Scores.online ? 'XXXXX-XXXXX' : 'GL-…'}">${b(cherche ? 'Un instant…' : 'Ouvrir', 'ed:code', { c: 'fin' })}<p role="alert">${erreur}</p></form></section>
      <section class="edGrille">${U.onglets(ongletsL(), liste, 'edListe')}<div class="edCartes" data-defile>${L.map(carte).join('') || `<p class="mot">${liste === 'serveur' && !serveur ? Scores.state === 'coupé' ? 'Le serveur ne répond pas.' : 'Un instant…' : RIEN[liste]}</p>`}</div></section>`; },
    apres() { const f = $('fPiste'), i = $('edCode'); if (f) f.onsubmit = e => { e.preventDefault(); ouvrirCode(i.value); }; if (i) i.oninput = () => { saisie = i.value; }; },
    touche(e) { if (e.target.id === 'edCode' && /^(Numpad)?Enter$/.test(e.code)) { if (!e.repeat) ouvrirCode(e.target.value); return true; } return false; },
    retour() { if (but === 'amis') Menu.aller('amisSalon'); else Menu.aller('accueil'); },
  };
  const ongletsL = () => [['mes', 'Mes pistes'], ['amis', 'Reçues'], ...(but === 'amis' ? [] : [['brouillons', 'Brouillons']]), ...(Scores.online ? [['serveur', 'Du serveur']] : [])];
  async function ouvrirCode(brut) {
    if (cherche) return; saisie = String(brut || ''); const c = Pistes.lireCode(saisie), rate = t => { cherche = false; erreur = t; J.jouer('erreur'); if (Menu.ecran === 'pistes') Menu.maj(); }; if (c.erreur) return rate(saisie.trim() ? c.erreur : 'Colle ou tape un code.'); let id = '';
    if (c.d) { id = Pistes.recevoir(c.d, { a: c.a, t: c.t, de: 'code' }); if (!id) return rate('Cette piste n\'est pas jouable avec cette version du jeu.'); }
    else if (Pistes.connue(c.id)) id = Pistes.recevoir(Pistes.donnee(c.id)); else if (!Scores.online) return rate('Ce code court vient d\'un serveur Ghostline. Ici, demande le code long, celui qui commence par GL-.');
    else { cherche = true; erreur = ''; Menu.maj(); try { const r = await Scores.api('piste?id=' + c.id); id = Pistes.recevoir(r.d, { a: r.a, t: r.t, de: 'code', srv: 1 }); if (!id) return rate('Cette piste n\'est pas jouable avec cette version du jeu.'); } catch (x) { return rate(x.jeu ? esc(x.message) : 'Le serveur ne répond pas. Réessaie dans un instant.'); } cherche = false; }
    saisie = erreur = montre = ''; liste = Pistes.infos(id).de === 'moi' ? 'mes' : 'amis'; sel = id; J.jouer('valider'); if (Menu.ecran === 'pistes') Menu.maj(true);
  }

  function init(j) {
    J = j; U = Menu.outils; ({ b, cyc, esc } = U); Object.assign(U.ecrans, S);
    U.actions.ed = (v, d, el) => { if (v.startsWith('type-')) { const t = +v.slice(5); type = type === t ? -1 : t; choisi = null; Menu.maj(); } else if (v.startsWith('modele-')) commencer(modele(v.slice(7), plan)); else AGIR[v]?.(d, el); };
    U.actions.edOnglet = k => { outil = k; choisi = null; survol = null; J.jouer('onglet'); Menu.maj(true); }; U.actions.edListe = k => { liste = k; sel = cartes()[0]?.id || ''; montre = erreur = ''; J.jouer('onglet'); if (k === 'serveur') charger(); Menu.maj(true); }; U.actions.edCarte = id => { if (sel !== id) { sel = id; montre = ''; sur = 0; } Menu.maj(); };
    if (Scores.online) { const c = new URLSearchParams(location.search).get('piste'); if (c && !Pistes.lireCode(c).erreur) { attendue = c; const u = new URL(location.href); u.searchParams.delete('piste'); try { history.replaceState(null, '', u); } catch { /* page intégrée ailleurs */ } } }
  }
  return { ...outils, init, arrivee, invite() { const c = attendue; attendue = ''; return c; }, get plan() { return plan; }, get defauts() { return defauts; }, get trace() { return T; }, surCroix, ecran: (x, y) => [X(x), Y(y)], ouvrir };
})();
if (typeof module !== 'undefined') module.exports = Editeur;
