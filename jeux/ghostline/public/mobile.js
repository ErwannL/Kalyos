/* Téléphone et tablette : plein écran couché, place des commandes, inclinaison, aide au pilotage, écran allumé, mini-guide, reprise.
   La lecture des doigts est dans input.js (Input.Tactile), le filtre commun à tous les joueurs dans pilotage.js. Rien ici ne touche à la simulation : l'aide ne fait que corriger les commandes, avant leur enregistrement. */
const Mobile = (() => {
  const $ = id => document.getElementById(id), T = Input.Tactile, borne = (v, a, b) => Math.max(a, Math.min(b, v));
  let J = null; const REG = () => J.REG;

  /* ---------- message court, en bas de l'écran ---------- */
  let finMsg = 0;
  function dire(t, ms = 4200) { const e = $('dire'); if (!e) return; e.textContent = t; e.hidden = false; clearTimeout(finMsg); finMsg = setTimeout(() => { e.hidden = true; }, ms); }

  /* ---------- plein écran et sens de l'écran ---------- */
  const racine = document.documentElement, demander = racine.requestFullscreen || racine.webkitRequestFullscreen;
  let refuse = false, parNous = false;                   // refuse : le joueur est sorti du plein écran, on ne le lui remet pas de force
  const plein = {
    possible: !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) && demander),
    get actif() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
    async entrer() {
      try { if (!plein.actif) await demander.call(racine, { navigationUI: 'hide' }); } catch { return false; }
      try { await screen.orientation?.lock?.('landscape'); } catch { /* iPhone, ordinateur ou cadre fermé : l'invitation à tourner prend le relais */ } return true;
    },
    async basculer() { if (!plein.actif) { refuse = false; await plein.entrer(); return; } parNous = true; try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch { /* déjà sorti */ } refuse = true; parNous = false; },
  };
  function change() { if (!plein.actif && !parNous) { refuse = true; if (J.tactile() && J.phase === 'course') J.pause(); } J.replacer(); }

  /* ---------- l'écran ne s'éteint pas pendant la course ---------- */
  let verrou = null, vouluAllume = false;
  async function veille(oui = vouluAllume) {
    vouluAllume = oui; if (!oui) { verrou?.release?.().catch?.(() => {}); verrou = null; return; } if (verrou || document.hidden || !navigator.wakeLock) return;
    try { const v = await navigator.wakeLock.request('screen'); if (verrou) { v.release(); return; } /* deux demandes de suite : un seul verrou, sinon l'écran reste allumé après la course */ verrou = v; v.addEventListener('release', () => { if (verrou === v) verrou = null; }); if (!vouluAllume) veille(false); } catch { /* batterie faible ou interdit dans ce cadre */ }
  }

  /* ---------- inclinaison : le téléphone est le volant ---------- */
  const incline = { ok: false, essaye: false, vu: 0, brut: 0, centre: 0, somme: 0, n: 0 };
  let permissions = null, vuEvt = 0; const avecDelai = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);
  const sens = () => screen.orientation?.angle ?? window.orientation ?? 0;
  /* Le capteur donne la direction du haut du monde dans le repère du téléphone. Ramenée au repère de l'écran, sa part vers la gauche ou la droite
     est l'angle du volant, que le téléphone soit tenu droit ou presque à plat. */
  function orienter(e) {
    if (e.beta == null || e.gamma == null) return; vuEvt++; const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r, a = sens() * r;
    const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b); incline.vu = Math.asin(borne(x * Math.cos(a) - y * Math.sin(a), -1, 1)) / r; suivreAngle(e.timeStamp || performance.now());
  }
  /* Le navigateur se tait dès que le téléphone ne bouge plus (moins de 0,1 degré) : le lissage doit continuer sans lui, sinon le volant reste bloqué avant l'angle tenu. */
  function suivreAngle(t) {
    const f = incline.f ||= T.lisseur(incline.vu); if (f.t && t - f.t < 4) return; incline.brut = T.lisser(f, incline.vu, t, .5);
    const max = 24 / (J?.REG.sens || 1), d = borne((incline.brut - incline.centre) / max, -1, 1), u = Math.abs(d); T.incliner(u < .05 ? 0 : Math.sign(d) * (u - .05) / .95);
  }
  function recentrer() { incline.somme = incline.n = 0; }
  // Pendant le décompte et à la reprise, la position tenue devient le centre (15 degrés au plus)
  function calibrer() { if (!incline.ok) return; incline.n++; incline.somme += incline.brut; incline.centre = borne(incline.somme / incline.n, -15, 15); }
  // À appeler depuis un appui. Renvoie vrai si le téléphone donne vraiment son inclinaison.
  async function activerIncline() {
    incline.essaye = true; const E = window.DeviceOrientationEvent; if (!E) return false;
    try {
      if (window.claude?.use) { permissions ??= claude.use('permissions'); const p = await avecDelai(permissions, 2500); if (p) { const e = await p.state?.('motion'); if (e === 'unavailable') return false; if (e !== 'granted') await p.request(['motion']); } }
      if (E.requestPermission && await E.requestPermission() !== 'granted') return false;
    } catch { return false; }
    removeEventListener('deviceorientation', orienter); addEventListener('deviceorientation', orienter); vuEvt = 0;
    for (let i = 0; i < 10 && !vuEvt; i++) await new Promise(r => setTimeout(r, 100));
    incline.ok = vuEvt > 0; if (!incline.ok) removeEventListener('deviceorientation', orienter); else { recentrer(); calibrer(); } return incline.ok;
  }
  async function choisirDirection(mode) {
    REG().volant = mode; J.appliquer(); if (mode !== 'incline' || incline.ok) return; const ok = await activerIncline();
    if (!ok && REG().volant === 'incline') { REG().volant = 'glisse'; J.appliquer(); J.redessiner(); dire('L\'inclinaison n\'est pas disponible ici. Tu gardes le volant glissant.'); }
    else if (ok) dire('Tiens ton téléphone comme un volant. Ta position au départ devient le centre.');
  }

  /* ---------- coup de main, avant pilotage.js ----------
     Le doigt donne une intention ; ici elle devient un volant raisonnable, puis pilotage.js le transforme en commandes. Rien ne touche à la physique :
     le tour enregistré contient les commandes finales et se rejoue donc à l'identique.
     guide (0 à 1) : la voiture suit la route, et le doigt choisit où passer sur sa largeur. À 0, le doigt fait tout.
     aide : le niveau demandé à pilotage.js, qui ajoute ses propres rattrapages.
     frein (0, 1, 2) : non ; seulement les grosses erreurs ; lève le pied et freine avant chaque virage trop rapide. */
  const PREREGLAGES = {
    facile: { nom: 'Facile', mot: 'La voiture suit la route et freine pour toi. Ton pouce choisit où passer.', doigt: { niveau: 'facile', guidage: .75, frein: 2, aide: 'arcade' } },
    normal: { nom: 'Normal', mot: 'Tu diriges. Le jeu redresse un peu et freine si tu arrives beaucoup trop vite.', doigt: { niveau: 'normal', guidage: .4, frein: 1, aide: 'arcade' } },
    pro: { nom: 'Pro', mot: 'Toi seul diriges et freines. Le gaz reste automatique, sauf si tu changes le réglage.', doigt: { niveau: 'pro', guidage: 0, frein: 0, aide: 'normale' } },
  };
  const tourAngle = a => a - Math.round(a / 6.283185307179586) * 6.283185307179586;
  const secours = { frein: 0, cote: 0, bloque: 0, recul: 0, repos: 0, seul: 0, pas: 0, voiture: null };                 // ce que le jeu fait à la place du joueur, pour le petit signe à l'écran
  /* Avec le guidage, la voiture ne court pas toute seule. Règle : cinq secondes de virages sans aucun geste, et elle s'arrête pour attendre le joueur (une ligne droite
     compte trois fois moins : on a le droit de ne rien y faire). Si elle a passé plus d'un cinquième de la course à attendre ainsi, le temps n'est pas classé (`merite`). */
  const PATIENCE = 300, SEUL = .2;
  function attendre(x, g, h, c, T, R) {
    if (secours.voiture !== c) Object.assign(secours, { voiture: c, repos: 0, seul: 0, pas: 0, bloque: 0, recul: 0 }); secours.pas++;
    if (!R.guidage || !REG().gazAuto || Math.abs(x) > .05 || h || g < 0) { secours.repos = 0; return false; }
    let vire = false; for (let d = 0; d < 45 && !vire; d += 5) vire = Math.abs(T.K[(c.idx + d) % T.N]) > .004;
    const avant = secours.repos; secours.repos += vire || avant > PATIENCE ? 1 : .3; if (secours.repos <= PATIENCE) return false; secours.seul++;
    if (avant <= PATIENCE || Math.floor(avant / 360) !== Math.floor(secours.repos / 360)) dire(REG().volant === 'incline' ? 'À toi de conduire : tourne le téléphone pour repartir.' : REG().volant === 'boutons' ? 'À toi de conduire : touche une flèche pour repartir.' : 'À toi de conduire : glisse le pouce pour repartir.');
    return true;
  }
  const merite = c => secours.voiture !== c || secours.seul <= secours.pas * SEUL;
  // Sur les circuits à tas : un petit geste nuance la voie conseillée, un geste franc mène jusqu'au bord de la route, donc au tas
  const ecart = (x, large) => { const u = Math.abs(x), k = borne((u - .4) / .5, 0, 1); return Math.sign(x) * (2 * u + (large * 1.4 - 2 * u) * k * k); };
  const LEVE = { marge: .85, dec: 10, fort: 1.05, g: -.8 };
  function guider([x, g, h], c, T, R, vise, pres, choc) { // vise : le tas que le joueur a choisi de prendre (Pilotage.choisirTas), ou null ; pres : le prochain tas debout, choisi ou non ; choc : un tas vient d'éclater, on aide un peu plus
    secours.frein = secours.cote = 0; if (!c || c.done || c.air) return [x, g, h]; const attend = attendre(x, g, h, c, T, R);
    // Coincé contre un mur : en Facile, la voiture recule toute seule en se remettant face à la route
    if (R.guidage > .5) {
      secours.bloque = attend || g <= 0 /* il freine ou recule lui-même */ || c.t < 2 || Math.abs(c.vf) > 2 || secours.recul ? 0 : secours.bloque + 1; if (secours.bloque > 35) { secours.recul = 75; secours.bloque = 0; } if (c.t < .1 || secours.recul && secours.recul < 50 && Math.abs(c.vf) < .5 /* un mur derrière */) secours.recul = 0;
      if (secours.recul > 0) { secours.recul--; return [borne(tourAngle(c.h - Math.atan2(T.TY[c.idx], T.TX[c.idx])) * 2, -1, 1), -1, 0]; }
    }
    if (attend) { const f = 1 - (secours.repos - PATIENCE) / 90; g = f > 0 ? Math.min(g, f) : c.vf > 1 ? -.5 : 0; secours.frein = g < 0 ? 1 : .5; h = 0; } // elle ralentit, s'arrête, et repart au premier geste
    if (c.vf < 5) return [x, g, h]; const v = c.vf, N = T.N, F = T.phy || { grip: T.drift ? 25 : 27, ks: T.drift ? 25 * T.ks : 33 }, adh = F.grip * (c.sol ? c.sol.g : 1), V = T.points ? null : T.voie;
    if (R.guidage) {
      const large = Math.max(.5, T.hw - 2.6), d = 6 + v * .42, j = (c.idx + Math.round(d)) % N, voie = V ? V[j] : 0;
      // un doigt en retard pousse souvent vers l'extérieur du virage qui arrive : plus la voiture va vite, moins on l'écoute de ce côté-là
      let q = 0; for (let n = 4; n < d * 1.5; n += 4) { const w = T.K[(c.idx + n) % N]; if (Math.abs(w) > Math.abs(q)) q = w; } if (x * q < 0 && !vise) x *= 1 - R.guidage * borne(v * v * Math.abs(q) / adh * 2.5, 0, 1);
      let cible = borne(voie + (T.tas ? ecart(x, large) : x * (V ? 2.2 : large)), -large, large), jx = j, dv = d;
      // Tas : le pouce tenu vers lui y mène. Une fois choisi, on le prend au milieu même si le pouce se relâche
      const p = vise || (T.tas ? pres : null), va = p && x * (p.q.off - T.voie[p.q.i]) > 0 && Math.abs(x) > .45; if (vise || va) { cible = p.q.off; if (va || Math.abs(x) > .45) { const o = T.voie[p.q.i] + ecart(x, large); for (const q of p.mur) if (Math.abs(q.off - o) < Math.abs(cible - o)) cible = q.off; } } // plusieurs tas de front : le pouce choisit lequel
      else if (p && p.m < d + 6) cible = borne(T.voie[p.q.i] + ecart(x, large), -large, large);
      if (p && p.m < d + 6) { dv = Math.max(5, Math.min(d, vise ? p.m : Math.max(13, p.m + 8))); jx = (c.idx + Math.round(dv)) % N; }
      const e = tourAngle(Math.atan2(T.Y[jx] + T.TX[jx] * cible - c.y, T.X[jx] - T.TY[jx] * cible - c.x) - Math.atan2(c.vy, c.vx));
      // rotation nécessaire, en part de ce que les pneus acceptent, ramenée au volant attendu par pilotage.js
      const max = Math.min(v / (8.5 + v * v / F.ks), adh * .93 / v), a = borne(2 * v * Math.sin(borne(e, -1.4, 1.4)) / dv / max, -1, 1), puis = 1.1 + .4 * borne((v - 10) / 45, 0, 1), route = Math.sign(a) * Math.abs(a) ** (1 / puis);
      const G = choc ? Math.max(R.guidage, .7) : R.guidage; x = borne(route * G + x * (1 - G), -1, 1);
    }
    /* Adhérence qu'il faudra pour ne pas toucher le bord vers lequel la voiture glisse : 1 = tout ce que les pneus peuvent donner. */
    const i = c.idx, lat = -c.vx * T.TY[i] + c.vy * T.TX[i], cote = Math.sign(lat), besoin = (lat * lat / 2 / Math.max(.4, T.hw - 1.5 - c.off * cote) - v * v * T.K[i] * cote) / adh;
    // Drift tenu : le jeu choisit le bon moment et le bon côté pour lancer, et rend la main si la glisse mène au mur
    if (h && T.drift && R.guidage) {
      let k = 0; for (let d = 2; d < 8 + v * .3; d += 3) { const q = T.K[(i + d) % N]; if (Math.abs(q) > Math.abs(k)) k = q; }
      const gl = -Math.atan2(c.vl, v) * Math.sign(k), lancee = gl > .13; secours.cote = Math.sign(k); if (v < 13 && !lancee || Math.abs(k) < .012 || besoin > (lancee ? .8 : .45) || gl < -.13) h = 0;
      else { // une glisse lente tourne plus serré que la route : on la termine avant le bord intérieur ; le doigt opposé l'ouvre sans la retourner
        // (un tiers de seconde pour raccrocher, puis la distance pour redresser)
        const sg = Math.sign(k), suit = v * v * T.K[i] * sg, tire = (F.glisse || 22) - suit, vite = lat * sg + tire * .35, dedans = c.off * sg + lat * sg * .35 + tire * .06 + (vite > 0 ? vite * vite / 2 / Math.max(6, 13 + suit) : 0); if (dedans > T.hw - (T.points ? 1.8 : 1) || T.points && !lancee && (v < 24 || v * v * Math.abs(k) < 8)) h = 0; else x = sg * Math.max(lancee ? -.5 : .45, x * sg);
      }
    }
    if (R.frein && g > 0) {
      const fort = R.frein > 1, marge = fort ? .65 : 1.15, dec = (F.frein || 32) * (fort ? .55 : .8); let trop = 0;
      for (let d = 0; d < 120; d += 3) { const i = (c.idx + d) % N, k = Math.abs(T.K[i]) + (V && !vise /* pas de frein devant un tas choisi */ ? Math.abs(V[(i + 6) % N] - 2 * V[i] + V[(i + N - 6) % N]) / 36 : 0); if (k < .004) continue; const m = adh * marge * (T.points ? 1.05 : 1) / k + 2 * dec * d; if (v * v > m) trop = Math.max(trop, v * v / m); }
      if (trop && h) { if (trop > 1.3) { h = 0; g = -.7; } else g = .06; secours.frein = .5; } // en glisse : un filet de gaz, car gaz coupé serre le frein à main
      else if (trop || !vise && besoin > .85 && lat * lat > 4) { g = trop < 1 && besoin < 1.3 ? 0 : trop < 1 ? -.5 : trop > 1.12 ? -.8 : 0; secours.frein = g < 0 ? 1 : .5; }
    }
    /* Sans aide au freinage, le pouce qui tient Drift ne peut pas aussi tenir Frein, et le gaz automatique pousserait la voiture dans le mur extérieur.
       Le gaz étant tenu par le jeu, c'est au jeu de le lâcher : il lève, puis freine un peu, si la glisse arrive trop vite pour le virage. */
    else if (h && T.drift && !T.points && g > 0 && REG().gazAuto) {
      const tient = (F.glisse || 22) * (c.sol ? c.sol.g : 1) * LEVE.marge; let trop = 0; for (let d = 0; d < 60; d += 3) { const k = Math.abs(T.K[(i + d) % N]); if (k > .008) trop = Math.max(trop, v * v / (tient / k + 2 * LEVE.dec * d)); }
      if (trop > 1) { g = trop > LEVE.fort ? LEVE.g : .06; secours.frein = g < 0 ? 1 : .5; }
    }
    return [x, g, h];
  }

  // Du doigt aux commandes de la voiture : coup de main, puis filtre commun. Un état du filtre par voiture.
  const etats = new WeakMap(); let vuFrein = 0;
  function piloter(brut, c, T) {
    const R = REG().doigt; if (typeof Pilotage === 'undefined' || !c) return guider(brut, c, T, R);
    let e = etats.get(c); if (!e) etats.set(c, e = Pilotage.etat()); const vise = Pilotage.choisirTas(brut[0], c, T, e, Sim.DT), v = guider(brut, c, T, R, vise, e.pres, e.choc > 0);
    if (v[2] && secours.cote && e.sens && e.sens !== secours.cote) v[2] = 0; // glisse du mauvais côté : on la termine avant de repartir dans le virage
    const s = Pilotage.filtrer(v, c, T, Sim.DT, { aide: R.aide, sens: 1, source: 'tactile' }, e);
    if (R.guidage > .5 && T.points && s[2] && c.vf < 18 && Math.abs(Math.atan2(c.vl, c.vf)) > .3) s[2] = 0; // déjà bien en travers et lente : serrer encore le frein à main l'arrêterait
    return s;
  }
  function choisirNiveau(k) { Object.assign(REG().doigt, PREREGLAGES[k].doigt); REG().gazAuto = true; J.appliquer(); }
  // Le nom du préréglage tant que rien n'a été changé à la main
  function niveau() { const d = REG().doigt, p = PREREGLAGES[d.niveau]; return p && REG().gazAuto && Object.keys(p.doigt).every(k => p.doigt[k] === d[k]) ? d.niveau : ''; }

  /* ---------- place des commandes ----------
     Tout est calculé ici pour un droitier, puis retourné pour un gaucher. Une place choisie par le joueur est gardée en part de la petite dimension
     de l'écran, depuis le bord le plus proche : elle reste sous le pouce si l'écran change de taille. */
  let edite = false;
  function marges() { const s = getComputedStyle($('sonde')), n = k => parseFloat(s[k]) || 0; return { g: n('paddingLeft'), d: n('paddingRight'), h: n('paddingTop'), b: n('paddingBottom') }; }
  const cle = () => REG().volant + (innerHeight > innerWidth ? ' debout' : '');
  function defauts() {
    const W = innerWidth, H = innerHeight, S = marges(), R = REG(), debout = H > W, mm = T.o.mm, b = borne(debout ? W * .19 : H * .19, 10 * mm, 15 * mm), m = 14, e = 2.4 * mm, // tailles pensées en millimètres : un pouce tombe à 5 ou 10 mm de ce qu'il vise
      drift = edite || !!J.track?.drift, manuel = !R.gazAuto, P = {};
    const g = Math.max(S.g, m), d = W - Math.max(S.d, m), bas = H - Math.max(S.b, 12), coin = (k, x, w, h, y = bas) => { P[k] = { x: x - w / 2, y: y - h / 2, w, h }; return x - w - e; }; // x : bord droit
    if (manuel && debout && R.volant === 'boutons' && d - g < b * 4.3 + e * 3) { let y = bas; for (const [k, h] of [['U', 1.5], ['D', 1], ['H', 1]]) if (k !== 'H' || drift) { coin(k, d, b * 1.2, b * h, y); y -= b * h + e; } } // écran très étroit (pliable fermé) : quatre boutons de front ne tiennent pas, les pédales s'empilent
    else if (manuel) { const w = b * (debout ? 1.2 : 1.35), h = b * 1.6, x = coin('U', d, w, h); coin('D', x, b * (debout ? 1 : 1.15), drift && !debout ? b * .95 : b * 1.25); if (drift) debout ? coin('H', d, w, b * 1.05, bas - h - e) : coin('H', x, b * 1.15, b * .95, bas - b * .95 - e); }
    else if (R.volant === 'incline') { coin(drift ? 'H' : 'D', d, b * 1.6, b * 1.35); if (drift) coin('D', g + b * 1.6, b * 1.6, b * 1.35); }
    else if (drift) { const x = coin('H', d, b * (debout ? 1.35 : 1.6), b * 1.35); debout ? coin('D', d, b * 1.35, b, bas - b * 1.35 - e) : coin('D', x, b * 1.2, b * 1.1); }
    else coin('D', d, b * 1.6, b * 1.35);
    if (R.volant === 'incline' && manuel && drift) { delete P.D; coin('D', g + b * 1.6, b * 1.6, b * 1.35); }
    if (R.volant === 'boutons') { const w = b * (debout ? 1.05 : 1.45), h = b * 1.45; coin('L', g + w, w, h); coin('R', g + w * 2 + e, w, h); }
    if (R.volant === 'glisse') { const w = borne(2 * T.courseMax(1) + 40, 124, debout ? W * .46 : W * .27); P.V = { x: g + Math.max(w / 2, b * (debout ? 1.15 : 1.5)), y: bas - b * .75, w, h: 64 }; } // le rond dessiné suit le pouce, un pour un
    return P;
  }
  function places() {
    const P = defauts(), R = REG(), W = innerWidth, H = innerHeight, u = Math.min(W, H), perso = R.pads?.[cle()] || {};
    for (const k in P) { const p = P[k], q = perso[k]; p.k = 1; if (q) { p.k = borne(+q.k || 1, .7, 1.7); if (k !== 'V') { p.w *= p.k; p.h *= p.k; } p.x = q.c === 'd' ? W - q.x * u : q.x * u; p.y = H - q.y * u; } p.x = borne(p.x, p.w / 2 + 2, W - p.w / 2 - 2); p.y = borne(p.y, p.h / 2 + 2, H - p.h / 2 - 2); }
    if (T.o.avant && R.gazAuto && P.D && !edite) { P.U = P.D; delete P.D; } // au décompte, le gaz prend la place du frein
    if (R.gaucher) { for (const k in P) P[k].x = W - P[k].x; if (P.L) [P.L.x, P.R.x] = [P.R.x, P.L.x]; } return P;
  }
  function placer() {
    if (!J || !$('pads')) return; const P = places(), W = innerWidth, H = innerHeight;
    for (const b of $('pads').children) { const p = P[b.dataset.k]; b.hidden = !p; if (p) Object.assign(b.style, { left: p.x - p.w / 2 + 'px', top: p.y - p.h / 2 + 'px', width: p.w + 'px', height: p.h + 'px', fontSize: borne(p.h * .27, 17, 30) + 'px' }); b.classList.toggle('gau', p?.x < W / 2); }
    const v = P.V, z = $('volant'); if (v) { // la zone du pouce déborde largement autour du volant dessiné
      const x0 = v.x < W / 2 ? 0 : Math.min(W * .56, v.x - 110), x1 = v.x < W / 2 ? Math.max(W * .44, v.x + 110) : W, y0 = Math.min(H * (H > W ? .55 : .36), v.y - 90); Object.assign(z.style, { left: x0 + 'px', width: x1 - x0 + 'px', top: y0 + 'px', height: H - y0 + 'px' });
      z.style.setProperty('--rx', v.x - x0 + 'px'); z.style.setProperty('--ry', v.y - y0 + 'px'); z.style.setProperty('--lv', v.w * v.k + 'px'); T.o.course = v.k; T.o.large = v.w * v.k / 2; z.querySelector('.pouce').classList.toggle('gau', v.x < W / 2);
    }
    // le compteur se range entre les commandes
    const L = Object.values(P), gau = Math.max(0, ...L.filter(p => p.x < W / 2).map(p => p.x + p.w / 2)), dro = Math.min(W, ...L.filter(p => p.x >= W / 2).map(p => p.x - p.w / 2)); racine.style.setProperty('--milieu', (H > W ? W / 2 : borne((gau + dro) / 2, W * .3, W * .7)) + 'px'); cadrer(L, gau, dro);
  }
  /* La caméra garde la voiture dans la place libre : entre les commandes si l'écran est couché, au-dessus d'elles s'il est debout, et toujours au-dessus du compteur. */
  function cadrer(L, gau, dro) {
    if (typeof Regard === 'undefined' || !Regard.cadrer) return; if (!T.o.actif) { Regard.cadrer(null); return; } const W = innerWidth, H = innerHeight, S = marges(), c = $('vhs')?.querySelector('.cpt')?.getBoundingClientRect(), n = (v, t) => v / t * 2 - 1;
    const compteur = c?.height ? c.top : H - S.b - (H > W ? H * .25 : 56), haut = Math.min(H, ...L.map(p => p.y - p.h / 2)), bas = Math.min(compteur, H > W ? haut : H) - Math.max(8, H * .03);
    const g = H > W ? W * .06 : gau + 8, d = H > W ? W * .94 : dro - 8, serre = d - g < W * .24; // commandes très écartées vers le milieu : on garde le centre, la voiture passera derrière
    Regard.cadrer({ g: serre ? -.3 : borne(n(g, W), -.85, -.18), d: serre ? .3 : borne(n(d, W), .18, .85), b: borne(-n(bas, H), -.9, -.15) });
  }
  // Appelé par game.js quand les commandes doivent apparaître ou disparaître
  function commandes(actif) { const g = REG().volant === 'glisse'; $('pads').hidden = !actif && !edite; $('volant').hidden = !(actif || edite) || !g; $('niveau').hidden = !actif || REG().volant !== 'incline'; placer(); veille(!!J.race && J.tactile()); }

  /* ---------- placer les commandes soi-même ---------- */
  let prise = null; const ORDRE = { L: 'Gauche', R: 'Droite', D: 'Frein', H: 'Drift', U: 'Gaz', V: 'Volant' };
  function editer(oui = true) {
    edite = oui; T.o.avant = false; document.body.classList.toggle('poser', oui); $('poser').hidden = !oui; commandes(false); if (oui) { $('poGau').querySelector('b').textContent = REG().gaucher ? 'Gaucher' : 'Droitier'; } else { J.appliquer(); J.redessiner(); }
  }
  function garder(k, p) { const R = REG(), W = innerWidth, H = innerHeight, u = Math.min(W, H), P = R.pads ||= {}, x = R.gaucher ? W - p.x : p.x, q = (P[cle()] ||= {}); if (R.gaucher && (k === 'L' || k === 'R')) k = k === 'L' ? 'R' : 'L'; const d = x > W / 2; q[k] = { c: d ? 'd' : 'g', x: +((d ? W - x : x) / u).toFixed(3), y: +((H - p.y) / u).toFixed(3), k: +p.k.toFixed(2) }; }
  function editPoser(e) {
    if (!edite) return; e.preventDefault(); const el = e.target.closest('.pouce,[data-k]'); if (!el) return; const k = el.dataset.k || 'V', p = places()[k], r = el.getBoundingClientRect(), dehors = p.x < innerWidth / 2 ? r.right : r.left, taille = Math.hypot(e.clientX - dehors, e.clientY - r.top) < 40;
    prise = { id: e.pointerId, k, p, dx: e.clientX - p.x, dy: e.clientY - p.y, d0: Math.max(20, Math.hypot(e.clientX - p.x, e.clientY - p.y)), k0: p.k, taille }; try { el.setPointerCapture(e.pointerId); } catch { /* doigt parti */ }
  }
  function editGlisser(e) { const q = prise; if (!q || e.pointerId !== q.id) return; if (q.taille) q.p.k = borne(q.k0 * Math.hypot(e.clientX - q.p.x, e.clientY - q.p.y) / q.d0, .7, 1.7); else { q.p.x = borne(e.clientX - q.dx, 30, innerWidth - 30); q.p.y = borne(e.clientY - q.dy, 60, innerHeight - 24); } garder(q.k, q.p); placer(); }

  /* ---------- première partie : trois gestes, une seule fois ---------- */
  let guide = null, vueLibre = false;
  function ouvrirGuide() {
    const m = REG().volant, tr = J.track, g = REG().gaucher ? 'droit' : 'gauche', L = [
      { k: m === 'boutons' ? 'L' : 'V', t: m === 'incline' ? 'Tourne le téléphone comme un volant' : m === 'boutons' ? 'Flèches : tourner' : `Glisse le pouce ${g} : tourner`, fait: () => Math.abs(T.volant) > .4 },
      { k: 'D', t: REG().gazAuto ? 'Frein. Il s\'allume quand le jeu freine pour toi' : 'Frein, et Gaz juste à côté', fait: () => T.appuye('D') },
      tr.drift ? { k: 'H', t: 'Drift : tiens-le dans le virage, lâche à la sortie', fait: () => T.appuye('H') } : { k: '', t: 'Glisse en haut de l\'écran : regarder autour', fait: () => vueLibre }];
    vueLibre = false; document.body.classList.add('guidage'); guide = { L, i: 0, fini: 0, choix: true }; $('guide').hidden = false; $('guChoix').innerHTML = Object.entries(PREREGLAGES).map(([k, p]) => `<button data-n="${k}" class="b ${k === 'facile' ? 'fort' : ''}"><span><b>${p.nom}</b></span><small>${p.mot}</small></button>`).join(''); $('guChoix').hidden = false; $('guL').hidden = $('guNon').hidden = true;
    $('guL').innerHTML = L.map((x, i) => `<li><i>${i + 1}</i><span>${x.t}</span></li>`).join(''); montrer();
  }
  function niveauChoisi(k) { if (!guide?.choix) return; choisirNiveau(k); REG().doigt.dit = true; guide.choix = false; $('guChoix').hidden = true; $('guL').hidden = $('guNon').hidden = false; J.jouer('valider'); montrer(); }
  function montrer() { const x = guide?.choix ? null : guide?.L[guide.i]; [...$('guL').children].forEach((e, i) => { e.className = i < guide.i ? 'fait' : i === guide.i ? 'la' : ''; }); for (const b of [...$('pads').children, $('volant')]) b.classList.toggle('vise', !!x && (b.dataset.k || 'V') === x.k || x?.k === 'L' && b.dataset.k === 'R'); }
  function cacherGuide() { guide = null; $('guide').hidden = true; document.body.classList.remove('guidage'); for (const b of [...$('pads').children, $('volant')]) b.classList.remove('vise'); }
  function fermerGuide() { if (!guide) return; cacherGuide(); REG().guide = true; J.appliquer(); }

  /* ---------- à chaque image de la course ---------- */
  let gele = 0, dernier = 0;
  function reprise(s = 1.8) { if (J.race?.salon) return; gele = s; dernier = 0; recentrer(); }
  const fige = () => !!guide || gele > 0;
  function image(dt, attendTour) {
    const race = J.race, actif = T.o.actif && J.phase === 'course' && !attendTour, avant = actif && race.wait > 0 && (REG().guide || race.salon) && typeof Depart !== 'undefined'; if (avant !== T.o.avant) { T.o.avant = avant; placer(); }
    if (!actif) { if (guide && J.phase !== 'course') cacherGuide(); return; }
    if (!REG().guide && !guide && race.wait > 0 && !race.salon) ouvrirGuide(); // entre amis, la course n'attend personne
    if (REG().guide && !REG().doigt.dit && race.wait > 0) { REG().doigt.dit = true; J.appliquer(); dire(`Conduite : ${PREREGLAGES[niveau()]?.nom || 'sur mesure'}. Tu peux la changer en pause.`); }
    if (guide?.choix) { /* on attend le choix */ } else if (guide) { if (guide.i < guide.L.length) { if (guide.L[guide.i].fait()) { guide.i++; montrer(); J.jouer('valider'); vibre(.3, 20); } } else if ((guide.fini += dt) > .5) fermerGuide(); }
    if (gele > 0) { gele -= dt; const n = Math.max(0, Math.ceil(gele / .6)); if (n !== dernier) { dernier = n; $('mCompte').textContent = n || ''; if (n) J.jouer('compte', { n }); } calibrer(); }
    // le bouton Frein s'allume quand le jeu lève le pied ou freine à la place du joueur
    vuFrein = secours.frein && race.wait <= 0 && !attendTour ? .22 : Math.max(0, vuFrein - dt); const fr = $('pads').querySelector('[data-k=D]'); if (fr) { fr.classList.toggle('auto', vuFrein > 0); }
    if (race.wait > 0) calibrer(); if (REG().volant === 'incline') $('niveau').style.setProperty('--x', (-T.volant).toFixed(3));
  }

  /* ---------- retour dans la main ---------- */
  function vibre(force, ms) { if (REG().vib) try { navigator.vibrate?.(Math.round(borne(ms * (.25 + force * .5), 8, 180))); } catch { /* interdit dans ce cadre */ } }

  /* ---------- branchement ---------- */
  function init(j) {
    J = j; T.relire = () => { if (incline.ok) suivreAngle(performance.now()); }; REG().doigt = { ...PREREGLAGES.facile.doigt, ...REG().doigt }; T.o.mm = /iPad|Macintosh/.test(navigator.userAgent) ? 5.2 : 6.3; // un pixel CSS : 0,19 mm sur iPad, 0,16 mm sur un téléphone
    for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, change);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) veille(); });
    // Premiers vrais appuis : les navigateurs n'accordent le plein écran et l'inclinaison qu'à ce moment-là
    document.addEventListener('click', e => {
      if (!J.tactile()) return; const jouer = e.target.closest?.('[data-a=entrer],[data-a=pret],[data-a=reprendre],[data-a=rejouer]'); if (!jouer) return;
      if (REG().plein !== false && plein.possible && !plein.actif && !refuse && Math.min(screen.width, screen.height) < 1100) plein.entrer(); if (REG().volant === 'incline' && !incline.essaye) choisirDirection('incline');
    }, true);
    $('view').addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') vueLibre = true; });
    for (const c of [$('pads'), $('volant')]) { c.addEventListener('pointerdown', editPoser); c.addEventListener('pointermove', editGlisser); for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { prise = null; }); }
    $('poOk').onclick = () => { J.jouer('valider'); editer(false); }; $('poZero').onclick = () => { if (REG().pads) delete REG().pads[cle()]; J.jouer('valider'); placer(); }; $('poGau').onclick = () => { REG().gaucher = !REG().gaucher; J.jouer('valider'); editer(true); };
    addEventListener('keydown', e => { if (edite && e.code === 'Escape') { e.stopImmediatePropagation(); editer(false); } }, true);
    $('guChoix').onclick = e => { const k = e.target.closest?.('[data-n]')?.dataset.n; if (k) niveauChoisi(k); }; $('guNon').onclick = () => fermerGuide(); $('bVue').onclick = () => { $('bCam').click(); }; $('tPlein').hidden = !(plein.possible && screen.orientation?.lock); $('tPlein').onclick = () => { refuse = false; plein.entrer(); };
    if (window.claude?.use) permissions = claude.use('permissions'); placer();
  }
  return { init, get pret() { return !!J; }, plein, placer, commandes, image, fige, reprise, guider, piloter, merite, choisirNiveau, get niveau() { return niveau(); }, PREREGLAGES, secours, vibre, editer, choisirDirection, dire, incline, LEVE, ORDRE, get guide() { return !!guide; }, get verrou() { return !!verrou; } };
})();
