/* Commandes : clavier (deux moitiés), jusqu'à quatre manettes, tactile (volant glissant, boutons ou inclinaison, pédales). */
const Input = (() => {
  const down = {}, KB = { zqsd: { L: ['KeyA'], R: ['KeyD'], U: ['KeyW'], D: ['KeyS'], H: ['Space', 'ShiftLeft'] }, fleches: { L: ['ArrowLeft'], R: ['ArrowRight'], U: ['ArrowUp'], D: ['ArrowDown'], H: ['ShiftRight', 'ControlRight', 'Numpad0'] } };
  const NAMES = { zqsd: 'ZQSD + Espace', fleches: 'Flèches + Maj droite', tout: 'Tout (clavier, manette, tactile)', pad0: 'Manette 1', pad1: 'Manette 2', pad2: 'Manette 3', pad3: 'Manette 4' };
  const USED = new Set(Object.values(KB).flatMap(k => Object.values(k).flat()));
  /* Manettes. rangs[k] : numéro donné par le navigateur à la « Manette k+1 ». Il est gardé quand elle se débranche : les autres joueurs ne changent pas de manette,
     et elle retrouve sa place au rebranchement. vive : la dernière dont on s'est servi ; c'est elle qui conduit quand le joueur prend tous les périphériques. */
  let rangs = [], vive = -1, auPad = false; const appuis = {};
  function places() {
    let L = []; try { L = [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected !== false); } catch { /* interdit dans ce cadre */ }
    for (const g of L) {
      if (!rangs.includes(g.index)) { const k = rangs.findIndex(i => !L.some(p => p.index === i)); rangs[k < 0 ? rangs.length : k] = g.index; }
      const a = g.buttons.some(b => b.pressed || b.value > .5) || Math.abs(g.axes[0]) > .5; if (a && !appuis[g.index]) { vive = g.index; auPad = true; } appuis[g.index] = a;
    }
    return rangs.map(i => L.find(p => p.index === i) || null);
  }
  const pads = () => places().filter(Boolean), manette = (dev = 'tout') => { const P = places(); if (dev.startsWith('pad')) return P[+dev[3]] || null; return dev === 'tout' ? P.find(p => p && p.index === vive) || P.find(Boolean) || null : null; };
  const tient = (dev, index) => dev.startsWith('pad') ? rangs[+dev[3]] === index : dev === 'tout' && auPad && vive === index; // ce joueur conduisait-il avec cette manette ?
  /* `fin` : vrai pour pilotage.js (stick recentré plus tôt et à fond avant la butée, gâchettes progressives), faux pour les commandes d'origine.
     Le résultat porte aussi `source` : 'clavier', 'manette' ou 'tactile'. */
  const lacherTouches = () => { for (const k in down) down[k] = false; for (const k in bref) bref[k] = 0; };
  // Mac : une touche relâchée pendant que Cmd est tenue ne prévient jamais. Windows : de deux touches Maj tenues, une seule annonce son relâchement.
  addEventListener('keyup', e => { if (e.key === 'Meta' || /^(Meta|OS)/.test(e.code || '')) lacherTouches(); else if (e.key === 'Shift' && !e.shiftKey) down.ShiftLeft = down.ShiftRight = false; });
  addEventListener('keydown', () => { auPad = false; });
  const bref = {}; addEventListener('keydown', e => { if (!e.repeat && USED.has(e.code)) bref[e.code] = 3; }); // une touche tapée et relâchée entre deux images compte quand même (trois pas de course)
  const kb = (m, k) => { let n = 0; for (const c of m[k]) if (down[c]) { bref[c] = 0; n = 1; } else if (bref[c] > 0) { bref[c]--; n = 1; } return n; };
  const de = (v, source) => { v.source = source; return v; }, signe = v => v < 0 ? -1 : 1;
  const JEU = .08, BUTEE = .96;                          // usure courante d'un stick, et sticks qui n'atteignent pas tout à fait le bord
  const appui = b => b ? b.value > 0 ? Math.min(1, b.value) : b.pressed ? 1 : 0 : 0; // gâchette sans course : certains navigateurs ne donnent que « pressed »
  function pad(g, fin) {
    if (!g) return de([0, 0, 0], 'manette'); const x = +g.axes[0] || 0, u = Math.abs(x), croix = (g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0), mort = fin ? JEU : .12, dz = u > mort ? signe(x) * Math.min(1, (u - mort) / ((fin ? BUTEE : 1) - mort)) : croix;
    let rt = appui(g.buttons[7]), lt = appui(g.buttons[6]); if (fin) { rt = Math.min(1, Math.max(0, (rt - .04) / .88)); lt = Math.min(1, Math.max(0, (lt - .04) / .9)) ** 1.35; }
    return de([-dz, g.buttons[0]?.pressed ? 1 : rt - lt, g.buttons[1]?.pressed || g.buttons[2]?.pressed || g.buttons[5]?.pressed ? 1 : 0], croix && u <= mort ? 'clavier' : 'manette');
  }
  function keyb(m) { const d = kb(m, 'D'); return de([kb(m, 'L') - kb(m, 'R'), d ? -1 : kb(m, 'U'), kb(m, 'H')], 'clavier'); }
  function read(dev, fin) {
    if (KB[dev]) return keyb(KB[dev]); if (dev.startsWith('pad')) return pad(manette(dev), fin);
    const a = [keyb(KB.zqsd), keyb(KB.fleches), pad(manette(), fin), de(Tactile.lire(), 'tactile')], big = k => a.reduce((m, v) => Math.abs(v[k]) > Math.abs(m[k]) ? v : m, a[Tactile.o.actif ? 3 : 0]), dir = big(0);
    return de([dir[0], a.some(v => v[1] < 0) ? Math.min(...a.map(v => v[1])) : big(1)[1], big(2)[2]], dir.source);
  }

  /* ---------- tactile ----------
     Trois façons de diriger :
     - glisse : le pouce se pose n'importe où dans une grande zone ; l'écart avec le point de départ donne l'angle du volant, et lâcher remet droit en douceur.
       La course est comptée en millimètres : le geste est le même sur un petit téléphone et sur une tablette. Si le doigt va trop loin, le point de départ le suit :
       le retour est donc toujours immédiat ;
     - boutons : gauche et droite, qui montent en un cinquième de seconde ; un petit coup braque peu ;
     - incline : le téléphone se tourne comme un volant (mobile.js donne l'angle avec `incliner`).
     Les pédales sont communes : on peut glisser de l'une à l'autre sans lever le doigt. Les places à l'écran sont décidées par mobile.js.
     `lire` est appelé juste avant chaque pas de la course : la position la plus fraîche du doigt sert tout de suite. */
  const Tactile = (() => {
    const o = { mode: 'glisse', sens: 1, gaz: true, vib: true, actif: false, avant: false, course: 1, large: 90, mm: 6.3 }; // avant : compte à rebours, on chauffe les pneus au doigt ; mm : pixels par millimètre ; large : demi-largeur du volant dessiné
    const COURSE = 11, NEUTRE = .7, PRES = 9;            // millimètres : écart pour braquer à fond, jeu au centre, distance où un appui raté compte pour le bouton voisin
    const doigts = new Map();
    let volant = 0, montee = 0, pente = 0, relire = null, zone = null, bouton = null, pads = null, surAppui = null;
    const appuye = k => { for (const d of doigts.values()) if (d.k === k) return true; return false; };

    /* Lissage du tremblement (filtre « 1 euro ») : fort quand le doigt est posé, presque nul dès qu'il bouge pour de vrai. t en millisecondes. */
    const LENT = 3.2, VIF = .03, RAPIDE = 2 * Math.PI / 1000;
    const lisseur = x => ({ x, brut: x, v: 0, t: 0 });
    function lisser(f, x, t, unite = 1) { // unite : pixels par millimètre, pour que la vitesse ait le même sens partout
      const dt = f.t ? Math.max(1, Math.min(60, t - f.t)) : 8; f.t = t; const part = hz => { const k = RAPIDE * hz * dt; return k / (1 + k); };
      f.v += ((x - f.brut) / dt * 1000 / unite - f.v) * part(6); f.brut = x; return f.x += (x - f.x) * part(LENT + VIF * Math.abs(f.v) * 3);
    }

    // L'angle suit l'écart du doigt en ligne droite : la douceur au centre, plus forte à grande vitesse, vient de pilotage.js. `ecart` est le chemin inverse, en pixels.
    const maxi = () => COURSE * o.mm * o.course / o.sens, jeu = () => NEUTRE * o.mm;
    const ecart = c => { const a = Math.abs(c); return a < .01 ? 0 : Math.sign(c) * (jeu() + (maxi() - jeu()) * a); };

    function direction() {
      if (o.mode === 'incline') { relire?.(); return pente; }
      if (o.mode === 'glisse') { finir(performance.now()); if (!tenu()) volant = Math.abs(volant) < .03 ? 0 : volant * .72; return volant; } // doigt levé : retour en moins d'un dixième de seconde
      const but = (appuye('L') ? 1 : 0) - (appuye('R') ? 1 : 0); // un pas de la course à la fois : la montée ne dépend pas de la vitesse d'affichage
      if (!but) montee = Math.abs(montee) < .05 ? 0 : montee * .6; else montee = montee * but <= 0 ? but * .3 : but * Math.min(1, Math.abs(montee) + .06 * o.sens); return montee;
    }
    const tenu = () => { for (const d of doigts.values()) if (d.volant) return true; return false; };
    function lire() {
      if (!o.actif) return [0, 0, 0];
      return [direction(), appuye('D') ? -1 : appuye('U') || o.gaz && !o.avant ? 1 : 0, appuye('H') ? 1 : 0];
    }
    function dessiner() {
      if (bouton) bouton.style.setProperty('--x', (-volant).toFixed(3));
      if (pads) for (const b of pads.querySelectorAll('[data-k]')) b.classList.toggle('on', appuye(b.dataset.k));
    }
    // Bouton sous le doigt, ou le plus proche : un pouce tombe souvent à côté. Celui déjà tenu garde un petit avantage, pour ne pas hésiter entre deux.
    function pedale(x, y, tenue) {
      let m = null, mv = PRES * o.mm; for (const b of pads.querySelectorAll('[data-k]')) { const r = b.getBoundingClientRect(); if (!r.width) continue; const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) + Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) * .001 /* cadres penchés qui se recouvrent aux coins : le plus proche */ - (b.dataset.k === tenue ? 1.5 * o.mm : 0); if (d < mv) { mv = d; m = b.dataset.k; } } return m;
    }
    // Un doigt qui s'arrête net n'envoie plus rien : le lissage continue sans lui, sinon le volant resterait en retard sur le doigt
    function finir(t) { for (const d of doigts.values()) if (d.volant && t - d.f.t > 8 && Math.abs(d.f.x - d.f.brut) > .05) braquer(d, d.f.brut, t, true); }
    function braquer(d, x, t, fixe) {
      x = lisser(d.f, x, t, o.mm); const max = maxi(), j = jeu(); let e = x - d.x0;
      if (Math.abs(e) > max) { d.x0 = x - Math.sign(e) * max; e = Math.sign(e) * max; }
      else if (!fixe && Math.abs(e) < j * 1.6) d.x0 += e * .012;   // pouce au repos qui glisse petit à petit : le centre le suit
      const u = Math.max(0, (Math.abs(e) - j) / (max - j)); volant = -Math.sign(e) * Math.min(1, u);
    }
    const tic = () => { if (o.vib) try { navigator.vibrate?.(9); } catch { /* interdit dans ce cadre */ } };
    function poser(e, cote) {
      e.preventDefault(); if (!o.actif || e.pointerType === 'mouse' && e.button) return; try { cote.setPointerCapture(e.pointerId); } catch { /* doigt déjà parti */ }
      if (cote === zone) {
        if (tenu()) return; const f = lisseur(e.clientX); f.t = e.timeStamp; doigts.set(e.pointerId, { volant: true, x0: e.clientX, f }); volant = 0;
        const r = zone.getBoundingClientRect(); bouton.style.left = Math.max(o.large, Math.min(r.width - o.large, e.clientX - r.left)) + 'px'; bouton.style.top = Math.max(40, Math.min(r.height - 40, e.clientY - r.top)) + 'px'; zone.classList.add('pris');
      } else { const k = pedale(e.clientX, e.clientY); doigts.set(e.pointerId, { k, depart: o.avant && k === 'U' }); if (k) tic(); }
      surAppui?.(doigts.get(e.pointerId)); dessiner();
    }
    function glisser(e) {
      const d = doigts.get(e.pointerId); if (!d) return; e.preventDefault();
      if (d.volant) { // le navigateur regroupe plusieurs positions par image : toutes servent au lissage, la dernière donne le volant
        const L = e.getCoalescedEvents?.() || []; for (const q of L) if (q.timeStamp > d.f.t) braquer(d, q.clientX, q.timeStamp); if (!L.length || e.timeStamp > d.f.t) braquer(d, e.clientX, e.timeStamp); dessiner(); return;
      }
      if (d.depart) return;                              // le gaz tenu au départ reste du gaz, même si le bouton Frein prend sa place
      const k = pedale(e.clientX, e.clientY, d.k); if (k === d.k) return; d.k = k; if (k) tic(); surAppui?.(d); dessiner();
    }
    const relacher = () => { zone.classList.remove('pris'); bouton.style.left = bouton.style.top = ''; bouton.style.setProperty('--x', 0); };
    function lever(e) { const d = doigts.get(e.pointerId); if (!d) return; doigts.delete(e.pointerId); if (d.volant) relacher(); else dessiner(); }
    function lacher() { doigts.clear(); volant = montee = 0; if (zone) { relacher(); dessiner(); } }
    // Appel, notification, geste du système : un doigt peut partir sans prévenir. Le compte réel des doigts posés fait foi.
    function compter(e) { const n = e.touches?.length ?? 99; if (!n) { if (doigts.size) { for (const [i, d] of doigts) { doigts.delete(i); if (d.volant) relacher(); } dessiner(); } return; } while (doigts.size > n) { const [i, d] = doigts.entries().next().value; doigts.delete(i); if (d.volant) relacher(); dessiner(); } }
    function brancher() {
      zone = document.getElementById('volant'); bouton = zone.querySelector('.pouce'); pads = document.getElementById('pads');
      for (const c of [zone, pads]) {
        c.addEventListener('pointerdown', e => poser(e, c)); c.addEventListener('pointermove', glisser); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, lever);
        // iPhone : sans cela, deux appuis rapprochés zooment et un appui long sélectionne
        for (const n of ['touchstart', 'touchmove', 'touchend']) c.addEventListener(n, e => e.cancelable && e.preventDefault(), { passive: false });
      }
      for (const n of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(n, compter, { capture: true, passive: true }); document.addEventListener('visibilitychange', () => { if (document.hidden) lacher(); });
      for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
      document.addEventListener('contextmenu', e => { if (document.body.classList.contains('tactile') && !e.target.closest?.('input')) e.preventDefault(); });
    }
    return { o, lire, lacher, brancher, appuye, ecart, courseMax: k => COURSE * o.mm * k / o.sens, lisseur, lisser, PRES, incliner: v => { pente = v; }, set relire(f) { relire = f; }, set surAppui(f) { surAppui = f; }, get volant() { return o.mode === 'glisse' ? volant : o.mode === 'incline' ? pente : montee; } };
  })();

  /* Vibration d'un choc contre un tas : un motif par genre. feuilles : frôlement léger ; bonhomme : un coup mou puis des miettes ; pneus : coup sec et rebonds qui s'éteignent.
     dev : périphérique du joueur ; doigt : vrai si le téléphone doit vibrer. Rend la durée en ms (la vibration continue de la route doit attendre). */
  const MOTIFS = { feuilles: [[0, 150, 0, .5], [170, 110, 0, .28]], bonhomme: [[0, 120, .75, .35], [150, 70, .3, .15], [260, 60, .18, .1]], pneus: [[0, 90, 1, .8], [130, 70, .6, .3], [250, 60, .4, .2], [370, 50, .22, .1]] }; // [départ, durée, moteur fort, moteur fin]
  const TELEPHONE = { feuilles: [14, 26, 10, 26, 8, 30, 6], bonhomme: [55, 50, 16, 60, 10], pneus: [70, 45, 34, 65, 20, 85, 12] };
  let suite = []; const pulser = (n, ms, F, f) => { try { manette(n)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: F, weakMagnitude: f })?.catch?.(() => {}); } catch { /* manette sans vibration */ } };
  function heurter(genre, force = .5, dev = 'tout', doigt = false) {
    const M = MOTIFS[genre] || MOTIFS.feuilles, k = .4 + .6 * Math.max(0, Math.min(1, +force || 0)), n = dev; if (!Tactile.o.vib) return 0;
    if (doigt) try { navigator.vibrate?.((TELEPHONE[genre] || TELEPHONE.feuilles).map((v, i) => i % 2 ? v : Math.max(6, Math.round(v * k)))); } catch { /* interdit dans ce cadre */ }
    if (manette(dev)) { suite = suite.filter(q => q.n !== n || (clearTimeout(q.t), false)); for (const [t, ms, F, f] of M) if (t) suite.push({ n, t: setTimeout(pulser, t, n, ms, F * k, f * k) }); else pulser(n, ms, F * k, f * k); }
    const [t, ms] = M[M.length - 1]; return t + ms;
  }

  // Périphérique de chaque joueur actif, sans conflit
  function assign(players) { const P = places(); rangs = rangs.filter((i, k) => P[k]); /* hors course : les places vides se libèrent */ if (players.length === 1) return [players[0].dev === 'auto' ? 'tout' : players[0].dev]; const used = new Set(players.map(p => p.dev).filter(d => d !== 'auto')), pool = ['zqsd', 'fleches', 'pad0', 'pad1', 'pad2', 'pad3'].filter(d => !used.has(d)); return players.map(p => p.dev !== 'auto' ? p.dev : pool.shift() || 'zqsd'); }
  return { down, read, assign, heurter, NAMES, Tactile, uses: c => USED.has(c), pads, manette, tient, clear() { lacherTouches(); Tactile.lacher(); } };
})();
