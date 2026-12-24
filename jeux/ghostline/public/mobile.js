/* Téléphone et tablette : plein écran couché, place des commandes, inclinaison, aide au pilotage, écran allumé, mini-guide, reprise.
   La lecture des doigts est dans input.js (Input.Tactile). Rien ici ne touche à la simulation : l'aide ne fait que corriger les commandes, avant leur enregistrement. */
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
    try { const v = await navigator.wakeLock.request('screen'); verrou = v; v.addEventListener('release', () => { if (verrou === v) verrou = null; }); if (!vouluAllume) veille(false); } catch { /* batterie faible ou interdit dans ce cadre */ }
  }

  /* ---------- inclinaison : le téléphone est le volant ---------- */
  const incline = { ok: false, essaye: false, brut: 0, centre: 0, somme: 0, n: 0 };
  let permissions = null, vuEvt = 0; const avecDelai = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);
  const sens = () => screen.orientation?.angle ?? window.orientation ?? 0;
  /* Le capteur donne la direction du haut du monde dans le repère du téléphone. Ramenée au repère de l'écran, sa part vers la gauche ou la droite
     est l'angle du volant, que le téléphone soit tenu droit ou presque à plat. */
  function orienter(e) {
    if (e.beta == null || e.gamma == null) return; vuEvt++; const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r, a = sens() * r;
    const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b); incline.brut = Math.asin(borne(x * Math.cos(a) - y * Math.sin(a), -1, 1)) / r;
    const max = 24 / (J?.REG.sens || 1), d = borne((incline.brut - incline.centre) / max, -1, 1), u = Math.abs(d); T.incliner(u < .06 ? 0 : Math.sign(d) * ((u - .06) / .94) ** 1.15);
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

  /* ---------- aide au pilotage ----------
     Elle rend de nouvelles commandes, comme si le joueur avait mieux dosé : le tour enregistré contient ces commandes et se rejoue donc à l'identique.
     1 (légère) : redresse quand le pouce est au repos, écarte du mur, contre-braque si la voiture part trop en travers. 2 (forte) : le double, et lève le pied avant les virages. */
  function aider([s, g, h], c, tr, niveau) {
    if (!niveau || !c || c.done || c.vf < 6 || c.air) return [s, g, h]; const fort = niveau > 1, v = c.vf, N = tr.N, repos = 1 - Math.min(1, Math.abs(s) / .6);
    // suivre la route sans changer de file
    const j = (c.idx + Math.round(6 + v * .32)) % N, o = borne(c.off, -tr.hw + 2, tr.hw - 2); let e = Math.atan2(tr.Y[j] + tr.TX[j] * o - c.y, tr.X[j] - tr.TY[j] * o - c.x) - Math.atan2(c.vy, c.vx); e -= Math.round(e / 6.283185) * 6.283185;
    let plus = h ? 0 : borne(e * 3, -1, 1) * repos * (fort ? .6 : .3);
    // mur : où sera la voiture dans une demi-seconde ?
    const i = c.idx, lat = -c.vx * tr.TY[i] + c.vy * tr.TX[i], futur = c.off + lat * .5, bord = tr.hw - 1.6; if (Math.abs(futur) > bord && lat * futur > 0) plus -= Math.sign(futur) * Math.min(fort ? .5 : .28, (Math.abs(futur) - bord) * .25);
    // trop en travers : contre-braquage
    if (tr.drift) { const sl = Math.atan2(c.vl, v), max = tr.points ? .62 : fort ? .34 : .44, trop = Math.abs(sl) - max; if (trop > 0) plus += Math.sign(sl) * trop * (fort ? 2.4 : 1.4); }
    if (fort && g > 0 && !h) { const a = tr.phy ? tr.phy.grip * .7 : tr.drift ? 19 : 21; for (let d = 0; d < 110; d += 3) { const m = a / Math.max(.002, Math.abs(tr.K[(i + d) % N])) + 36 * d; if (v * v > m) { g = v * v > m * 1.25 ? -.7 : 0; break; } } }
    return [borne(s + plus, -1, 1), g, h];
  }

  /* ---------- place des commandes ----------
     Tout est calculé ici pour un droitier, puis retourné pour un gaucher. Une place choisie par le joueur est gardée en part de la petite dimension
     de l'écran, depuis le bord le plus proche : elle reste sous le pouce si l'écran change de taille. */
  let edite = false;
  function marges() { const s = getComputedStyle($('sonde')), n = k => parseFloat(s[k]) || 0; return { g: n('paddingLeft'), d: n('paddingRight'), h: n('paddingTop'), b: n('paddingBottom') }; }
  const cle = () => REG().volant + (innerHeight > innerWidth ? ' debout' : '');
  function defauts() {
    const W = innerWidth, H = innerHeight, S = marges(), R = REG(), debout = H > W, b = borne(debout ? W * .19 : H * .19, 62, 96), m = 14, e = 10, drift = edite || !!J.track?.drift, manuel = !R.gazAuto, P = {};
    const g = Math.max(S.g, m), d = W - Math.max(S.d, m), bas = H - Math.max(S.b, 12), coin = (k, x, w, h, y = bas) => { P[k] = { x: x - w / 2, y: y - h / 2, w, h }; return x - w - e; }; // x : bord droit
    if (manuel) { const w = b * (debout ? 1.2 : 1.35), h = b * 1.6, x = coin('U', d, w, h); coin('D', x, b * (debout ? 1 : 1.15), drift && !debout ? b * .95 : b * 1.25); if (drift) debout ? coin('H', d, w, b * 1.05, bas - h - e) : coin('H', x, b * 1.15, b * .95, bas - b * .95 - e); }
    else if (R.volant === 'incline') { coin(drift ? 'H' : 'D', d, b * 1.6, b * 1.35); if (drift) coin('D', g + b * 1.6, b * 1.6, b * 1.35); }
    else if (drift) { const x = coin('H', d, b * (debout ? 1.35 : 1.6), b * 1.35); debout ? coin('D', d, b * 1.35, b, bas - b * 1.35 - e) : coin('D', x, b * 1.2, b * 1.1); }
    else coin('D', d, b * 1.6, b * 1.35);
    if (R.volant === 'incline' && manuel && drift) { delete P.D; coin('D', g + b * 1.6, b * 1.6, b * 1.35); }
    if (R.volant === 'boutons') { const w = b * (debout ? 1.05 : 1.3), h = b * 1.35; coin('L', g + w, w, h); coin('R', g + w * 2 + e, w, h); }
    if (R.volant === 'glisse') P.V = { x: g + b * (debout ? 1.15 : 1.5), y: bas - b * .75, w: borne(b * 1.75, 124, 170), h: 64 };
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
      z.style.setProperty('--rx', v.x - x0 + 'px'); z.style.setProperty('--ry', v.y - y0 + 'px'); z.style.setProperty('--lv', v.w * v.k + 'px'); T.o.course = v.k; z.querySelector('.pouce').classList.toggle('gau', v.x < W / 2);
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
      { k: 'D', t: REG().gazAuto ? 'Frein. Le gaz est automatique' : 'Frein, et Gaz juste à côté', fait: () => T.appuye('D') },
      tr.drift ? { k: 'H', t: 'Drift : tiens-le en entrant dans le virage', fait: () => T.appuye('H') } : { k: '', t: 'Glisse en haut de l\'écran : regarder autour', fait: () => vueLibre }];
    vueLibre = false; document.body.classList.add('guidage'); guide = { L, i: 0, fini: 0 }; $('guide').hidden = false; $('guL').innerHTML = L.map((x, i) => `<li><i>${i + 1}</i><span>${x.t}</span></li>`).join(''); montrer();
  }
  function montrer() { const x = guide?.L[guide.i]; [...$('guL').children].forEach((e, i) => { e.className = i < guide.i ? 'fait' : i === guide.i ? 'la' : ''; }); for (const b of [...$('pads').children, $('volant')]) b.classList.toggle('vise', !!x && (b.dataset.k || 'V') === x.k || x?.k === 'L' && b.dataset.k === 'R'); }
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
    if (guide) { if (guide.i < guide.L.length) { if (guide.L[guide.i].fait()) { guide.i++; montrer(); J.jouer('valider'); vibre(.3, 20); } } else if ((guide.fini += dt) > .5) fermerGuide(); }
    if (gele > 0) { gele -= dt; const n = Math.max(0, Math.ceil(gele / .6)); if (n !== dernier) { dernier = n; $('mCompte').textContent = n || ''; if (n) J.jouer('compte', { n }); } calibrer(); }
    if (race.wait > 0) calibrer(); if (REG().volant === 'incline') $('niveau').style.setProperty('--x', (-T.volant).toFixed(3));
  }

  /* ---------- retour dans la main ---------- */
  function vibre(force, ms) { if (REG().vib) try { navigator.vibrate?.(Math.round(borne(ms * (.25 + force * .5), 8, 180))); } catch { /* interdit dans ce cadre */ } }

  /* ---------- branchement ---------- */
  function init(j) {
    J = j; T.appuye ??= () => false; for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, change);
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
    $('guNon').onclick = () => fermerGuide(); $('bVue').onclick = () => { $('bCam').click(); }; $('tPlein').hidden = !(plein.possible && screen.orientation?.lock); $('tPlein').onclick = () => { refuse = false; plein.entrer(); };
    if (window.claude?.use) permissions = claude.use('permissions'); placer();
  }
  return { init, get pret() { return !!J; }, plein, placer, commandes, image, fige, reprise, aider, vibre, editer, choisirDirection, dire, incline, ORDRE, get guide() { return !!guide; }, get verrou() { return !!verrou; } };
})();
