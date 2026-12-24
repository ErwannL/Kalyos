/* Départs lancés : burn-out pendant le compte à rebours, feux de dragster au bord de la grille et à l'écran, jauge de régime, sortie en travers.
   La règle du jeu (régime, zone verte, moteur noyé, niveau -1 à 2) est dans Race.Allumage et son effet dans Sim.lancer.
   Ici, tout n'est qu'image et commandes : rien ne change la course. game.js appelle :
     Depart.debut(race, track, vite)   nouvelle course ; règle la durée du compte à rebours
     Depart.lire(dev)                  commandes d'un joueur pendant l'attente
     Depart.pas(race)                  un pas de simulation de l'attente
     Depart.partez(race)               passage au vert ; renvoie pour chaque joueur le texte à annoncer
     Depart.placer(c, p) habiller(c, p, dt) coup(c) son(c)   pose des voitures, élan de la caméra, moteur
     Depart.hud(v, race) image(race, dt) fin()                jauge, feux, ménage */
const Depart = (() => {
  const A = Race.Allumage, borne = (v, a, b) => Math.max(a, Math.min(b, v)), douce = (a, b, x) => { const u = borne((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  let env = null, piste = null, cours = null, feux = null, aider = false; const etats = new WeakMap();

  /* ---------- voitures ---------- */
  // Hasard propre à chaque fantôme : toujours le même burn-out pour le même nom
  const graine = s => { let h = 7; for (const c of String(s)) h = h * 31 + c.charCodeAt(0) >>> 0; return Sim.rng(h % 99991 + 1); };
  /* Une voiture à mettre en scène. a : cap de l'arrière qui danse, w : sa vitesse ; t : temps depuis le vert, -1 avant ; sens : côté de la sortie en travers. */
  function inscrire(o, i, joueur) {
    const r = graine(o.name + i), e = { o, i, joueur, dep: joueur || o.reseau ? o.dep : new A(), // ami du salon : salon.js range dans o.dep ce qu'il reçoit
      a: 0, w: 0, spin: 0, t: -1, d: 0, sens: 1, phase: r() * 6, force: 0, repos: 0,
      moment: .15 + r() * .3, haut: .62 + r() * .3, cote: r() < .5 ? 1 : -1, rythme: 2.2 + r() * 2.5 }; etats.set(o.c, e); return e;
  }
  // Les fantômes tiennent leur régime comme de vrais pilotes, chacun son moment, avec quelques coups de gaz avant
  function piloter(e, reste, duree) {
    const u = 1 - reste / duree, lance = u > e.moment, onde = Math.sin(e.dep.t * e.rythme * 2 + e.phase), but = lance ? e.haut + onde * .07 : onde > .55 ? .5 : 0;
    e.dep.pas(lance ? Math.sin(e.dep.t * e.rythme + e.phase) * .8 : 0, e.dep.regime < but ? 1 : 0, 1);
  }
  // Côté vers lequel la voiture part en travers : le volant du joueur, sinon le premier virage
  const premierVirage = T => { for (let i = 0; i < Math.min(T.N, 600); i++) if (Math.abs(T.K[i]) > .011) return Math.sign(T.K[i]); return 1; };
  // Couloirs des adversaires sur la grille : à côté et un peu devant, jamais dans l'axe du joueur
  function couloir(e, T) {
    const large = T.hw - 1.6, n = cours ? cours.humans.length : 1, s = e.i % 2 ? -1 : 1, k = e.i >> 1, pres = Math.min(3.3, large * .62); if (n > 1) return [s * pres, k % 2 ? -8 - k * 3 : 7 + k * 3.5];
    return [[s * pres, .8], [s * large, 5.4], [s * pres, -6.5], [s * large, 11.5], [s * large, -4]][k % 5];
  }
  // Tout le monde part du même point : au départ seulement, on écarte l'image des adversaires (pas la simulation)
  function placer(c, p) {
    const e = etats.get(c); if (!e || e.joueur || !piste || cours?.salon) return p; // dans un salon, salon.js range la grille
    const k = borne(1 - c.s / 90, 0, 1); if (!k || c.done) return p; const f = k * k * (3 - 2 * k), [l, a] = couloir(e, piste), i = c.idx, tx = piste.TX[i], ty = piste.TY[i];
    p.x += (tx * a - ty * l) * f; p.y += (ty * a + tx * l) * f; return p;
  }
  /* Pose affichée. Avant le vert : les roues avant tiennent la voiture, l'arrière danse. Après : sortie en travers, ample sur les circuits de drift.
     Renvoie null quand il n'y a plus rien à changer, sinon { p, ...champs pour world.put, n : fumée de glisse }. */
  function habiller(c, p, dt) {
    const e = etats.get(c); if (!e || !piste) return null; const D = e.dep, attente = e.t < 0, boue = piste.theme === 'boue'; let n = 0, roulis = 0;
    if (!attente) { e.t = c.t; if (e.t > 3.2 || c.done || c.t < .001 && e.o.res) { etats.delete(c); return null; } }
    if (attente) { // ressort : le volant pousse l'arrière, la gomme le fait trembler
      const b = D.brule, but = b * (D.volant * .2 * (D.frein ? 1.35 : 1) + Math.sin(D.t * 3.1 + e.phase) * .055 + Math.sin(D.t * 7.7) * .018); for (let k = 0; k < 2; k++) { e.w += ((but - e.a) * 46 - e.w * 6.5) * dt / 2; e.a += e.w * dt / 2; }
      e.spin = (e.spin - D.regime * b * 52 * dt) % 6.2832; e.force = b; roulis = (Math.random() - .5) * .012 * D.regime * (D.gaz ? 1 : .3) - e.w * .035;
    } else {
      const t = e.t, ample = piste.drift ? [.42, .62, .8][e.d] ?? .06 : [.05, .1, .15][e.d] ?? .02, gene = 1 - borne((Math.abs(c.vl) - 1.5) / 3, 0, 1), bute = c.bump > 1 || c.gas <= 0 ? 0 : 1; e.gene = (e.gene ?? 1) + (Math.min(gene, bute) - (e.gene ?? 1)) * Math.min(1, dt * 7);
      // un grand coup d'arrière, puis un contre-balancement plus petit, et la voiture se remet droite
      e.a = e.sens * ample * douce(0, .24, t) * Math.exp(-t * .75) * Math.cos(Math.max(0, t - .22) * 1.8) * (1 - douce(1.8, 2.7, t)) * e.gene + e.a0 * Math.max(0, 1 - t * 5);
      n = borne(Math.abs(e.a) / .3, 0, 1) * (e.d < 0 ? .3 : 1); e.force = Math.max(0, e.force - dt * (e.d === 2 ? .85 : 1.5)); roulis = -e.a * .09;
      e.spin = (e.spin - e.force * 30 * dt) % 6.2832; if (e.d < 0) roulis += Math.sin(t * 34) * .012 * Math.exp(-t * 3);
    }
    const q = { ...p }; if (Math.abs(e.a) > 1e-4) { const h = p.h + e.a, R = attente ? 1.3 : .6; q.h = h; q.x += (Math.cos(p.h) - Math.cos(h)) * R; q.y += (Math.sin(p.h) - Math.sin(h)) * R; }
    const r = { p: q, h: q.h, x: q.x, y: q.y, n, roll: roulis + borne(c.r * c.vf * .0024, -.1, .1), spinAr: e.spin, fumee: e.force };
    if (attente) Object.assign(r, { regime: D.regime, brake: true, steer: borne(D.volant * .34 - e.a * 1.4, -.55, .55), dive: -.022 * e.force + (Math.random() - .5) * .006 * D.regime, ecrase: .025 * e.force });
    else if (Math.abs(e.a) > .01) r.steer = borne(c.st * .3 - e.a * .95, -.62, .62);
    e.p = q; return r;
  }
  // Fumée, gomme, flammes ou boue de cette image, une fois la voiture posée
  function fumer(c, r, dt) {
    const e = etats.get(c); const FX = typeof Effets !== 'undefined' && Effets.actif; if (!e || !(dt > 0) || !FX) return; const D = e.dep, noie = e.joueur && D.noye > 0 || e.d < 0 && e.t < .7;
    if (e.force > .02 || noie) FX.patiner(c, r.p, e.force, dt, { chaleur: D.chaleur, rupteur: D.rupteur, noie, loin: !e.joueur, frein: D.frein, attente: e.t < 0 }); D.rupteur = false;
  }
  // Coup de fouet : la caméra croit un instant la voiture plus rapide, donc le champ s'élargit et la caméra recule
  const coup = c => { const e = etats.get(c); if (!e || e.t < 0 || e.d < 1 || env.calme()) return 0; return (e.d === 2 ? 46 : 22) * douce(0, .16, e.t) * Math.exp(-Math.max(0, e.t - .16) * 2.1); };
  const son = c => { const e = etats.get(c); return e && e.t < 0 ? { depart: e.dep.regime, gaz: e.dep.gaz, brule: e.dep.brule, noie: e.dep.noye > 0 } : e && e.force > .05 ? { brule: e.force } : null; };

  /* ---------- compte à rebours ---------- */
  function debut(race, track, vite) {
    fin(); cours = race; piste = track; race.humans.forEach((h, i) => { inscrire(h, i, true); h.prep = () => lire(h.dev); }); race.rivals.forEach((r, i) => inscrire(r, i, false));
    aider = !vite && !env.store.get('aideDepart'); race.pas = vite ? .5 : aider ? 1.4 : .9; race.wait = race.pas * 3 - Sim.DT; duree = race.wait; planter();
  }
  let duree = 2.7;
  // Rejouer une course : sans attente, mais avec la même sortie en travers. À rappeler si les voitures changent.
  function revoir(rivaux, track) { cours = null; piste = track; rivaux.forEach((r, i) => { const e = inscrire(r, i, true); e.dep = new A(); allumer(e, Race.qualite(r.entry.d)); e.force = .8; }); }
  function allumer(e, d) { const v = e.dep.volant; e.t = 0; e.d = d; e.a0 = e.a; e.sens = Math.abs(v) > .3 ? Math.sign(v) : premierVirage(piste); }
  function pas(race) {
    for (const o of race.rivals) { const e = etats.get(o.c); if (e && !e.joueur && !o.reseau) piloter(e, race.wait, duree); }
    race.humans.forEach((h, i) => {
      const e = etats.get(h.c), D = h.dep; if (!e) return; if (D.brule > .05 && !env.calme()) env.world.bump(.02 + .05 * D.brule + (D.rupteur ? .05 : 0), i);
      const vert = D.niveau() > 0; if (vert && !e.vert) env.vibrer(.35, 60, i); e.vert = vert; if (D.noyades > (e.noyades || 0)) { e.noyades = D.noyades; env.jouer('noye'); env.vibrer(.8, 260, i); }
      if (D.brule > .1 && D.t > (e.vib || 0)) { e.vib = D.t + .11; env.vibrer(.08 + D.brule * .3, 120, i, true); }
    });
  }
  const TITRES = { 2: ['Départ parfait !', 'parfait'], 1: ['Bon départ', 'bon'], 0: ['Partez', ''], '-1': ['Moteur noyé', 'noye'] };
  function partez(race) {
    if (aider) { env.store.set('aideDepart', 1); aider = false; }
    race.rivals.forEach(o => { const e = etats.get(o.c); if (e) allumer(e, o.d || (!o.reseau && e.dep.niveau() > 0 ? 1 : 0)); }); let max = 0;
    const L = race.humans.map((h, i) => { const e = etats.get(h.c); if (e) allumer(e, h.d); max = Math.max(max, h.d); if (h.d > 0) { if (typeof Effets !== 'undefined') Effets.actif?.fouetter(h.c, h.d === 2 ? 1 : .5); env.vibrer(h.d === 2 ? 1 : .6, h.d === 2 ? 320 : 180, i); } const [titre, cls] = TITRES[h.d]; return { titre, cls: 'go ' + cls, sous: h.d < 0 ? 'Lâche les gaz avant le rouge' : '' }; });
    if (max > 0) env.jouer('fouet', { force: max / 2 }); return L;
  }

  /* Commandes pendant l'attente. Au téléphone, l'accélérateur automatique est coupé jusqu'au vert et un vrai bouton Gaz prend la place
     du frein (Input.Tactile.o.avant, posé par mobile.js) : on appuie et on relâche comme au clavier. */
  const lire = dev => { const v = Input.read(dev); return [v[0], Math.max(0, v[1]), v[2]]; };

  /* ---------- jauge et feux à l'écran ---------- */
  const R = 82, angle = r => Math.PI * (1 - borne(r, 0, 1.02) / 1.02), pt = (r, k = R) => `${(100 + Math.cos(angle(r)) * k).toFixed(1)} ${(100 - Math.sin(angle(r)) * k).toFixed(1)}`, arc = (a, b, k = R) => `M${pt(a, k)}A${k} ${k} 0 0 1 ${pt(b, k)}`;
  const CADRAN = () => `<div class="dfeux"><i></i><i></i><i></i><i></i></div><div class="dcad"><svg viewBox="0 0 200 112" aria-hidden="true"><path class="fond" d="M8 108V100A92 92 0 0 1 192 100V108Z"/><path class="z" d="${arc(.01, .585)}"/><path class="z v" d="${arc(...A.VERT)}"/><path class="z p" d="${arc(...A.PARFAIT)}"/><path class="z r" d="${arc(A.ROUGE, 1.01)}"/>${[0, .1, .2, .3, .4, .5].map(r => `<path class="t" d="M${pt(r + .02, 74)}L${pt(r + .02, 64)}"/>`).join('')}<g class="ai"><path d="M97.500 100L99 22H101L102.500 100Z"/><circle cx="100" cy="100" r="9"/></g></svg><b class="dn"></b></div><small class="dmot"></small><small class="dai"></small>`;
  const aide = dev => dev === 'tout' && Input.Tactile.o.actif ? 'Tiens Gaz : aiguille dans le vert au feu vert' : `${{ zqsd: 'Tiens Z', fleches: 'Tiens la flèche du haut' }[dev] || (dev.startsWith('pad') ? 'Tiens la gâchette droite' : Input.pads().length ? 'Accélère' : 'Tiens la flèche du haut')} : aiguille dans le vert au feu vert`;
  function hud(v, race) {
    const el = v.q.dep; if (!el) return; const h = v.h, D = h.dep, on = race.wait > 0, reste = race.wait > 0 ? Math.ceil(race.wait / race.pas) : 0, vert = !on && h.c.t < 1.1; if (!el.firstChild) { el.innerHTML = CADRAN(); v.dep = { ai: el.querySelector('.ai'), n: el.querySelector('.dn'), mot: el.querySelector('.dmot'), l: [...el.querySelectorAll('.dfeux i')] }; const a = el.querySelector('.dai'); a.textContent = aider ? aide(h.dev) : ''; }
    const cl = `dep${on ? ' on' : vert ? ' on parti' : ''}${D.noye > 0 && on ? ' noye' : on && D.niveau() === 2 ? ' vert parf' : on && D.niveau() === 1 ? ' vert' : on && D.regime > A.ROUGE ? ' trop' : ''}`; if (el.className !== cl) el.className = cl; if (!on && !vert) return;
    const Q = v.dep; if (on) { const t = D.regime + (D.gaz && !D.noye ? Math.sin(D.t * 61) * .006 : 0); v.rpm = D.regime; v.q.rpm.style.setProperty('--r', D.regime.toFixed(3)); Q.ai.style.transform = `rotate(${((borne(t, 0, 1.02) / 1.02 - .5) * 180).toFixed(1)}deg)`; }
    const n = on ? String(reste) : ''; if (Q.n.textContent !== n) Q.n.textContent = n; const m = !on ? '' : D.noye > 0 ? 'Moteur noyé' : D.niveau() > 0 ? 'Garde-le là' : D.regime > A.ROUGE ? 'Trop haut' : ''; if (Q.mot.textContent !== m) Q.mot.textContent = m;
    Q.l.forEach((i, k) => { const c = k < 3 ? on && reste <= 3 - k ? 'o' : '' : vert ? 'g' : ''; if (i.className !== c) i.className = c; });
  }

  /* ---------- feux de dragster, au bord de la grille ----------
     Un seul modèle de lampes, cinq mâts : aluminium et damier au stade, néons à Tokyo, lanterne de bois au col, enseigne rouillée au canyon, rondins en forêt.
     Lampes, de haut en bas : deux petites bleues (voiture en place), trois orange, une verte, une rouge (moteur noyé). Deux colonnes. */
  const LAMPES = []; for (const z of [-.33, .33]) { LAMPES.push([4.62, z - .13, .085, 'b'], [4.62, z + .13, .085, 'b']); [[4.17, 'o0'], [3.6, 'o1'], [3.03, 'o2'], [2.46, 'v'], [1.89, 'r']].forEach(([y, k]) => LAMPES.push([y, z, .215, k])); }
  const COUL = { b: [.25, .8, 3.2], o: [3.4, 1.35, .08], v: [.12, 3.4, .5], r: [3.6, .12, .06] }, ETEINT = { b: [.02, .04, .08], o: [.13, .065, .015], v: [.015, .09, .03], r: [.1, .015, .012] };
  function mat(th) {
    const B = (l, h, w, x, y, z) => new THREE.BoxGeometry(l, h, w).translate(x, y, z), C = (r, h, x, y, z, s = 14, r2 = r) => new THREE.CylinderGeometry(r2, r, h, s).translate(x, y, z), tubeZ = (r, w, x, y, z, s = 12) => new THREE.CylinderGeometry(r, r, w, s).rotateX(Math.PI / 2).translate(x, y, z), L = [], met = (g, c, o) => L.push([g, c, o]);
    const P = { stade: ['#eef1f4', '#16181c', '#e03a1c'], tokyo: ['#14161f', '#0b0c12', '#19e6ff'], touge: ['#3a2417', '#17100b', '#d9b45a'], canyon: ['#7a4227', '#1c1512', '#e8d3a0'], boue: ['#6b4a2c', '#1a1712', '#ffd21f'] }[th], metal = th === 'stade' || th === 'tokyo';
    const corps = { rough: metal ? .35 : .85, metal: metal ? .6 : 0 }, noir = { rough: .55, metal: .3 };
    // socle, mât, caisson
    met(B(.95, .22, 1.7, 0, .11, 0), P[1], noir); met(B(.7, .16, 1.3, 0, .3, 0), P[0], corps);
    if (th === 'boue') { for (const z of [-.72, .72]) met(C(.13, 5.1, .1, 2.55, z, 10, .11), P[0], corps); for (const y of [1.25, 4.98]) met(tubeZ(.1, 1.9, .1, y, 0, 10), P[0], corps); for (const z of [-.72, .72]) for (const y of [1.25, 4.98]) met(new THREE.TorusGeometry(.145, .028, 6, 14).rotateY(Math.PI / 2).translate(.1, y, z), '#c9b48a', { rough: 1 }); }
    else if (th === 'touge') { met(B(.24, 1.2, .24, .05, .95, 0), P[0], corps); for (const z of [-.68, .68]) met(B(.14, 3.6, .14, .02, 3.2, z), P[0], corps); }
    else if (th === 'canyon') { for (const z of [-.42, .42]) { met(B(.2, 1.2, .06, .05, .95, z), P[0], corps); met(B(.05, 1.2, .2, .05, .95, z), P[0], corps); } met(new THREE.BoxGeometry(.06, 1.35, .06).rotateX(.65).translate(.05, .95, 0), P[0], corps); }
    else { met(C(.13, 1.2, .05, .95, -.4), P[0], corps); met(C(.13, 1.2, .05, .95, .4), P[0], corps); }
    met(B(.3, 3.35, 1.28, .06, 3.2, 0), P[1], noir); met(B(.06, 3.45, 1.4, .22, 3.2, 0), P[0], corps); for (const s of [-1, 1]) { met(B(.34, 3.42, .05, .05, 3.2, s * .67), P[0], corps); met(B(.34, .05, 1.38, .05, 3.2 + s * 1.7, 0), P[0], corps); } met(B(.06, 3.1, .035, -.1, 3.05, 0), P[0], corps);
    // visières et collerettes des lampes
    for (const [y, z, r] of LAMPES) { met(new THREE.TorusGeometry(r + .02, r * .13, 6, 22).rotateY(Math.PI / 2).translate(-.1, y, z), '#2b2e34', noir); const v = new THREE.CylinderGeometry(r + .035, r + .035, r * 1.15, 18, 1, true, -.25, Math.PI + .5); v.rotateZ(Math.PI / 2).translate(-.1 - r * .5, y, z); met(v, '#0d0e11', { rough: .9 }); }
    // ce qui fait le monde
    if (th === 'stade') { for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) met(B(.36, .14, .14, .05, 5.03 + j * .14, -.63 + i * .14), (i + j) % 2 ? '#f5f5f5' : '#111317', { rough: .5 }); met(B(.4, .07, 1.5, .05, 5.27, 0), P[2], { rough: .4 }); for (const z of [-.76, .76]) met(B(.36, .5, .06, .05, 1.75, z), P[2], { rough: .4 }); met(B(.74, .05, 1.34, 0, .4, 0), P[2], { rough: .4 }); }
    if (th === 'tokyo') { for (const s of [-1, 1]) { met(C(.03, 3.5, -.13, 3.2, s * .74, 8), s > 0 ? '#19e6ff' : '#ff2d95', { em: 3 }); met(B(.7, .04, .04, 0, .4, s * .66), s > 0 ? '#19e6ff' : '#ff2d95', { em: 2.4 }); } met(tubeZ(.03, 1.5, -.13, 4.97, 0, 8), '#b45cff', { em: 3 }); met(B(.5, .3, .9, .1, 5.18, 0), '#1b1e2a', corps); for (let i = 0; i < 4; i++) met(B(.02, .035, .12 + i * .16, -.16, 5.08 + i * .06, 0), '#19e6ff', { em: 1.6 }); met(C(.012, .9, .2, 5.7, .3, 6), '#8a8f9c', corps); met(new THREE.SphereGeometry(.045, 8, 6).translate(.2, 6.15, .3), '#ff3030', { em: 3 }); }
    if (th === 'touge') { for (const s of [-1, 1]) met(new THREE.BoxGeometry(.95, .07, 1.15).rotateX(s * .42).translate(.05, 5.2, s * .5), '#241712', { rough: .8 }); met(tubeZ(.05, 0.02, .05, 5.44, 0), P[2]); met(B(1.02, .1, .1, .05, 5.44, 0), P[2], { rough: .4, metal: .5 }); for (const s of [-1, 1]) { met(new THREE.SphereGeometry(.2, 14, 10).scale(1, 1.25, 1).translate(-.05, 4.55, s * .98), '#ffb45a', { em: 1.3 }); for (const y of [4.31, 4.79]) met(C(.1, .05, -.05, y, s * .98, 12), '#17100b', noir); met(B(.05, .05, .4, -.05, 4.92, s * .86), P[0], corps); for (const k of [-.12, 0, .12]) met(new THREE.TorusGeometry(.2 * Math.sqrt(1 - (k / .27) ** 2) + .002, .006, 4, 16).rotateX(Math.PI / 2).translate(-.05, 4.55 + k, s * .98), '#a8431e', { rough: 1 }); } }
    if (th === 'canyon') { for (let i = 0; i < 40; i++) { const u = i / 40 * 9.9, [y, z] = u < 3.5 ? [1.45 + u, -.72] : u < 4.95 ? [4.95, -.72 + u - 3.5] : u < 8.45 ? [4.95 - (u - 4.95), .72] : [1.45, .72 - (u - 8.45)]; met(new THREE.SphereGeometry(.042, 7, 5).translate(-.13, y, z), '#ffc774', { em: i % 3 ? 2.2 : .5 }); } met(new THREE.CylinderGeometry(.34, .34, .06, 5).rotateZ(Math.PI / 2).translate(0, 5.35, 0), P[2], { rough: .6 }); met(B(.06, .4, .1, .05, 5.05, 0), P[0], corps); met(B(.04, .7, .5, -.12, .95, 0), P[2], { rough: .9 }); }
    if (th === 'boue') { for (let i = 0; i < 9; i++) met(new THREE.BoxGeometry(.04, .13, .2).rotateX(.6).translate(-.02, 1.25, -.6 + i * .15), i % 2 ? '#14120f' : P[2], { rough: .7 }); for (const s of [-1, 1]) { met(C(.17, .1, .1, 5.15, s * .72, 12, .13), '#2b2e34', noir); met(C(.12, .16, .1, 5.28, s * .72, 12, .1), '#ff9a1f', { em: 1.6 }); } let r = Sim.rng(5); for (let i = 0; i < 26; i++) met(new THREE.SphereGeometry(.03 + r() * .06, 6, 4).scale(.35, 1, 1).translate(-.12, .4 + r() * r() * 3, (r() - .5) * 1.4), '#3b2b1c', { rough: 1 }); }
    return Decor.tint(L);
  }
  let rayon = null; // halo doux, dessiné une fois
  function halo() { if (rayon) return rayon; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, '#fff'); d.addColorStop(.25, '#ffffff70'); d.addColorStop(1, '#fff0'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); return rayon = new THREE.CanvasTexture(c); }
  function planter() {
    const S = env.world.scene; if (!S || !env.world.at || typeof Decor === 'undefined' || typeof THREE === 'undefined') return; const T = piste, th = T.theme, a = env.world.at(8, -(T.hw + 1.15)), n = LAMPES.length, G = new THREE.Group(), m4 = new THREE.Matrix4();
    const corps = new THREE.Mesh(mat(th), Decor.matter()); corps.castShadow = env.world.level > 1; corps.receiveShadow = true;
    const verre = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(Math.PI / 2).scale(.45, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), n), lueur = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }), n);
    LAMPES.forEach(([y, z, r], i) => { verre.setMatrixAt(i, m4.makeScale(r, r, r).setPosition(-.1, y, z)); lueur.setMatrixAt(i, m4.makeScale(1, r * 4.5, r * 4.5).setPosition(-.42, y, z)); }); verre.frustumCulled = lueur.frustumCulled = false; lueur.renderOrder = 7; G.add(corps, verre, lueur);
    G.position.set(a.x, a.z, -a.y); G.rotation.y = a.h - .22; G.scale.setScalar(1.15); S.add(G); feux = { G, S, verre, lueur, sig: null, ou: a }; eclairer('');
  }
  const teinte = new THREE.Color();
  // La fumée prend la couleur des feux : orange de plus en plus fort, puis vert franc
  function eclairerFumee(on) {
    const FX = typeof Effets !== 'undefined' && Effets.actif; if (!FX || !FX.allumer) return; const nuit = piste.theme === 'tokyo' || piste.theme === 'touge', k = nuit ? 1 : 1.7, a = feux.ou, n = on.filter(q => q[0] === 'o').length;
    const c = on.includes('v') ? [.03, 1.6, .28] : on.includes('r') ? [1.5, .1, .05] : n ? [.55 * n, .24 * n, .03 * n] : null;
    FX.allumer(a.x, a.y, a.z + 3.6, c && c.map(q => q * (nuit || n ? k : .95)), .014);
  }
  function eclairer(sig) {
    if (!feux || feux.sig === sig) return; feux.sig = sig; const on = sig.split(','); eclairerFumee(on);
    LAMPES.forEach(([, , , k], i) => { const f = k[0], v = on.includes(k) ? COUL[f] : null; feux.verre.setColorAt(i, teinte.setRGB(...(v || ETEINT[f]))); feux.lueur.setColorAt(i, teinte.setRGB(...(v ? v.map(x => x * .16) : [0, 0, 0]))); }); feux.verre.instanceColor.needsUpdate = feux.lueur.instanceColor.needsUpdate = true;
  }
  // Une image : allume les bonnes lampes
  function image(race) {
    if (race !== cours || !race) return; const on = race.wait > 0, reste = on ? Math.ceil(race.wait / race.pas) : 0, noye = race.humans.some(h => on ? h.dep.noye > 0 : h.d < 0), tete = Math.max(...race.humans.map(h => h.c.s));
    if (feux) { feux.G.visible = tete < 45 || piste.laps > 1 && tete % piste.L > piste.L - 220; if (feux.G.visible) eclairer(on ? 'b' + (reste <= 3 ? ',o0' : '') + (reste <= 2 ? ',o1' : '') + (reste <= 1 ? ',o2' : '') + (noye ? ',r' : '') : tete < 60 && race.humans[0].c.t < 6 ? 'v' + (noye ? ',r' : '') : 'b'); }
  }
  function fin() { if (feux) { eclairerFumee([]); feux.S.remove(feux.G); for (const m of feux.G.children) { m.geometry.dispose(); if (m.isInstancedMesh) { m.dispose(); m.material.dispose(); } } feux = null; } cours = null; }

  /* ---------- style ---------- */
  const CSS = `.dep{position:absolute;left:50%;top:6.6em;transform:translateX(-50%);display:grid;grid-template-columns:auto auto;gap:.1em .9em;align-items:end;justify-content:center;opacity:0;pointer-events:none;text-shadow:0 .06em .3em #000b}.dep.on{opacity:1}
.dep .dcad{position:relative;width:17em}.dep svg{display:block;width:100%;overflow:visible}.dep .fond{fill:#0a0c12d9}.dep path.z{fill:none;stroke:#ffffff38;stroke-width:9}.dep path.v{stroke:#16a34a;stroke-width:17}.dep path.p{stroke:#5cff8a;stroke-width:22}.dep path.r{stroke:#ff3b2f;stroke-width:12}.dep .t{stroke:#ffffff80;stroke-width:2}
.dep .ai{transform-origin:100px 100px;transform:rotate(-70deg);fill:#fff;filter:drop-shadow(0 1px 2px #000)}.dep.vert .ai{fill:#8dffae}.dep.noye .ai,.dep.trop .ai{fill:#ff6a5c}.dep.vert .fond{fill:#07331aeb}.dep.parf .p{stroke:#d5ffe2}.dep.noye .fond{fill:#3a0c08eb}
.dep .dn{position:absolute;left:0;right:0;bottom:.02em;text-align:center;font:italic 800 3.5em/1 var(--titre);text-shadow:.04em .05em 0 #0a0c12,0 0 .3em #000}
.dep .dfeux{display:grid;justify-self:end;gap:.38em;background:#0a0c12d9;padding:.55em .5em;align-self:stretch;align-content:space-between}.dep .dfeux i{width:1.75em;height:1.75em;border-radius:50%;background:#ffffff1c;box-shadow:inset 0 0 0 .12em #ffffff30}.dep .dfeux i.o{background:#ffab1f;box-shadow:0 0 1em #ff9a1f,inset 0 0 0 .14em #ffe0a0}.dep .dfeux i.g{background:#35ff74;box-shadow:0 0 1.6em .2em #35ff74,inset 0 0 0 .14em #d5ffe2}
.dep .dmot{grid-column:1/-1;justify-self:center;min-height:1.35em;font:italic 800 1.6em/1.25 var(--titre)!important;padding:0 .7em;background:#0a0c12d9;transform:skewX(-6deg);margin-top:.15em}.dep .dmot:empty{background:none}.dep.vert .dmot{color:#8dffae}.dep.noye .dmot,.dep.trop .dmot{color:#ff8a7e}.dep .dai{grid-column:1/-1;justify-self:center;background:#0a0c12d9;padding:.35em 1em;font-size:1.15em!important;font-weight:600;white-space:nowrap}.dep .dai:empty,.dep.parti :is(.dcad,.dmot,.dai){display:none}
.dep.parti{animation:depfin 1.1s forwards}@keyframes depfin{70%{opacity:1}to{opacity:0}}
.ann.go.parfait{--t:#5cff8a}.ann.go.parfait::before{background:#0f9f4a}.ann.go.parfait b{color:#fff}.ann.go.bon::before{background:#0a0c12d9}.ann.go.bon b{color:#8dffae}.ann.go.noye::before{background:#7d1a12}.ann.go.noye b{color:#fff}.vh .ann.go{top:15%;height:5.6em}.vh .ann.go b{font-size:3.7em}.vh.etroit .ann.go b{font-size:3em}
.etroit .dep .dcad{width:14em}.etroit .dep .dai{white-space:normal;max-width:22em;text-align:center}.plat .dep{top:4.6em}.plat .dep .dcad{width:14em}.plat .dep .dfeux i{width:1.35em;height:1.35em}.dep.on~.obj{visibility:hidden}
@media(orientation:portrait){.doigt .dep{top:15.5em}}`;
  function init(e) { env = { calme: () => false, vibrer() {}, jouer() {}, ...e }; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  return { init, debut, revoir, pas, partez, lire, placer, habiller, fumer, coup, son, hud, image, fin, etat: c => etats.get(c) };
})();
