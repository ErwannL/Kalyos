/* Sons de Ghostline : moteurs, pneus, vent, chocs, ambiances, menus. Tout est calculé, aucun fichier.
   Pas d'AudioWorklet : la CSP du serveur refuserait un Blob. Chaque moteur est une série de courtes boucles
   (cycles d'allumage simulés à sept régimes, avec et sans charge) lues en phase et fondues selon le régime. */
const Son = (() => {
  let x = null, O = null;                       // contexte audio, outils de Music
  let N = {};                                   // noeuds du mixage
  let voix = [], theme = null, amb = null, conduite = null, reactionFoule = 0;
  let minuterie = 0, derniere = 0, acc = 0, pause = false, cache = false, horsLigne = false, prochainEvt = 0, suiteXp = 0, tXp = -9, palier = 0, joueurs = 1;
  const volumes = { general: .8, musique: .6, moteurs: .7, effets: .8, menus: .7 };
  const dernierSon = {}, avant = new Map(), oreille = { x: 0, y: 0, vx: 0, vy: 0, pret: false };
  const TAU = 2 * Math.PI, borne = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const maintenant = () => x.currentTime;
  const monter = (a, b, v) => { const u = borne((v - a) / (b - a)); return u * u * (3 - 2 * u); };

  // Vise une valeur en douceur, sans encombrer le moteur audio quand rien ne bouge
  function viser(p, v, tau = .04) { if (!Number.isFinite(v)) return; const a = p.vise; if (a !== undefined && Math.abs(a - v) <= Math.abs(a) * .004 + 1e-5) return; p.vise = v; p.setTargetAtTime(v, maintenant(), tau); }
  const gain = (v, dst) => { const g = x.createGain(); g.gain.value = v; if (dst) g.connect(dst); return g; };
  const biquad = (type, f, q, dst, g = 0) => { const b = x.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; if (dst) b.connect(dst); return b; };

  /* ---------- mixage ---------- */
  function construire() {
    const c = maintenant();
    // sortie : compresseur doux, limiteur, puis écrêtage souple qui garantit |s| < 1
    const doux = x.createDynamicsCompressor(), lim = x.createDynamicsCompressor(), clip = x.createWaveShaper();
    doux.threshold.value = -20; doux.knee.value = 14; doux.ratio.value = 2.2; doux.attack.value = .012; doux.release.value = .22;
    lim.threshold.value = -7; lim.knee.value = 3; lim.ratio.value = 16; lim.attack.value = .002; lim.release.value = .09;
    clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = (i / 1024 - 1) * 2, a = Math.abs(v); return Math.sign(v) * (a < .8 ? a : .8 + .17 * Math.tanh((a - .8) / .17)); });
    N.general = gain(0, doux); doux.connect(lim); const av = gain(.5 * .78, clip); lim.connect(av); clip.connect(x.destination);
    // tout sauf les menus passe par le filtre de pause
    N.pauseG = gain(1, N.general); N.pauseF = biquad('lowpass', 19000, .5, N.pauseG);
    N.moteurs = gain(0, N.pauseF); N.effets = gain(0, N.pauseF); N.musiqueVol = gain(0, N.pauseF); N.musique = gain(1, N.musiqueVol); N.menus = gain(0, N.general);
    N.revDst = gain(1, N.pauseF); N.rev = gain(1); // envoi vers la réverbération du lieu
    N.moteursRev = gain(.12, N.rev); N.moteurs.connect(N.moteursRev);
    const rm = x.createConvolver(); rm.normalize = false; rm.buffer = O.impulsion(1.3, .4, [], .008, 3); rm.connect(gain(.55, N.menus)); N.menusRev = gain(.36, rm);
    N.menusSec = gain(.62, N.menus); N.menusSec.connect(N.menusRev);
    N.jeu = gain(1, N.effets); N.jeuRev = gain(.25, N.rev); N.jeuEnv = gain(1, N.jeuRev); N.effetsVol = N.jeuRev;
    N.ambiance = gain(0, N.effets);
    for (const k in volumes) appliquer(k, 0); N.general.gain.setValueAtTime(0, c); N.general.gain.linearRampToValueAtTime(volumes.general, c + .15); lieu('menu');
  }
  function appliquer(k, tau = .05) {
    const n = { general: N.general, musique: N.musiqueVol, moteurs: N.moteurs, effets: N.effets, menus: N.menus }[k], v = volumes[k] * (k === 'general' && cache ? 0 : 1); if (!n) return;
    if (tau) n.gain.setTargetAtTime(v, maintenant(), tau); else n.gain.value = v;
    if (k === 'effets') tau ? N.jeuRev.gain.setTargetAtTime(v * .3, maintenant(), tau) : N.jeuRev.gain.value = v * .3;
  }
  // La réverbération de chaque lieu : tribunes, rues, forêt et parois, canyon et ses échos lointains
  const LIEUX = { menu: [1.2, .4, [], .5], stade: [1.7, .42, [[.09, 9], [.17, 6]], .8], tokyo: [1.3, .3, [[.045, 10], [.08, 8], [.13, 5]], .85], touge: [1.5, .7, [[.36, 4]], .55], canyon: [2.7, .6, [[.29, 13], [.47, 10], [.78, 7], [1.15, 4]], .8] };
  function lieu(nom) {
    const [d, s, e, v] = LIEUX[nom] || LIEUX.menu, c = x.createConvolver(), g = gain(0, N.revDst), t = maintenant(); c.normalize = false; c.buffer = O.cher('lieu' + nom, () => O.impulsion(d, s, e, .014, nom.length)); c.connect(g); N.rev.connect(c); g.gain.setTargetAtTime(v, t, .15);
    const a = N.conv; if (a) { a.g.gain.setTargetAtTime(0, t, .15); N.rev.disconnect(a.c); if (!horsLigne) setTimeout(() => a.g.disconnect(), 4000); } N.conv = { c, g };
  }

  /* ---------- moteurs ---------- */
  /* feux : [angle vilebrequin sur 720°, banc 0/1]. allures : vitesse (m/s) au rouge pour chaque rapport.
     bancs : déséquilibre entre les deux bancs (donne la demi-harmonique grave).
     tuyau : longueur d'échappement (m) ; formants [Hz, Q, gain] ; dur : largeur d'impulsion (part de l'écart entre deux allumages) ; sat : saturation */
  const regulier = (n, bancs) => Array.from({ length: n }, (_, i) => [i * 720 / n, bancs[i % bancs.length]]);
  const MOTEURS = {
    stade: { nom: 'V10 atmosphérique', ralenti: 3900, rouge: 15800, allures: [17, 27, 37, 47, 57, 68, 80], passage: .045, feux: regulier(10, [0, 1]), ecart: .24, tuyau: .62, retour: .5, bancs: .38, formants: [[560, 1.3, 1.5], [1250, 2, .8], [2500, 2.2, .7], [4600, 2, .3]], dur: .34, sat: 2.2, souffle: .16, aigu: 8200, grave: 90, vol: .8, pets: 5, gravePet: 1.5, engrenage: .02, cockpit: [3600, 210, 5] },
    tokyo: { nom: '6 en ligne turbo', ralenti: 950, rouge: 8300, allures: [17, 28, 40, 53, 66, 80], passage: .13, feux: regulier(6, [0, 1]), ecart: .12, tuyau: 1.5, retour: .62, formants: [[210, 1.6, 1.2], [560, 2, .9], [1500, 2, .35]], dur: .4, sat: 2.4, souffle: .2, aigu: 5200, grave: 38, vol: .95, pets: 4, gravePet: .85, turbo: 1, engrenage: .008, cockpit: [1500, 125, 7] },
    touge: { nom: '4 cylindres 16 soupapes', ralenti: 900, rouge: 8100, allures: [15, 25, 36, 48, 62, 80], passage: .15, feux: regulier(4, [0, 0, 1, 1]), ecart: .2, tuyau: 1.05, retour: .55, formants: [[330, 1.6, 1.1], [980, 2.2, 1], [2350, 2.4, .55]], dur: .36, sat: 2.8, souffle: .26, aigu: 6400, grave: 45, vol: .95, pets: 3, gravePet: 1.1, engrenage: .01, cockpit: [1800, 150, 6] },
    canyon: { nom: 'V8 croisé', ralenti: 720, rouge: 6400, allures: [19, 31, 43, 55, 67, 80], passage: .17, feux: [[0, 0], [90, 1], [180, 1], [270, 0], [360, 1], [450, 0], [540, 0], [630, 1]], ecart: .3, tuyau: 1.9, retour: .66, formants: [[120, 1.4, 1.4], [340, 1.8, 1], [1150, 2, .4]], dur: .42, sat: 3, souffle: .22, aigu: 4300, grave: 28, vol: 1, pets: 6, gravePet: .62, engrenage: .006, cockpit: [1200, 95, 7] },
  };
  const NR = 7; // nombre de régimes calculés
  function rendreCycle(M, regime, charge, graine) {
    const sr = x.sampleRate, K = Math.max(2, Math.round(.62 * regime / 120)), n = Math.round(K * 120 / regime * sr), r = O.hasard(graine), bancs = [new Float32Array(n), new Float32Array(n)];
    const T = n / K, ecart = T / M.feux.length, cyl = M.feux.map(() => [1 + (r() - .5) * M.ecart * 2, (r() - .5) * .05 * ecart]);
    const large = ecart * M.dur * (charge ? 1 : 1.5) + sr * .00022, monteeP = large * (charge ? .16 : .4), porte = Math.round(large * 5);
    for (let k = 0; k < K; k++) M.feux.forEach(([deg, b], c) => {
      const t0 = (k + deg / 720) * T + cyl[c][1] + (r() - .5) * ecart * (charge ? .012 : .05), amp = cyl[c][0] * (1 + (r() - .5) * (charge ? .1 : .5)) * (charge || r() > .12 ? 1 : .25), i0 = Math.ceil(t0), B = bancs[b]; let nb = 0;
      for (let j = 0; j < porte; j++) { const u = i0 + j - t0, e = u < monteeP ? u / monteeP : Math.exp(-(u - monteeP) / large * 1.6); nb += ((r() * 2 - 1) - nb) * .55; B[((i0 + j) % n + n) % n] += amp * (e * (1 - .55 * u / large) + nb * e * M.souffle * (charge ? 1 : 1.6)); }
    });
    // échappement : onde qui revient dans le tuyau, résonances du silencieux, saturation. Deux passages pour une boucle sans couture.
    const sorties = bancs.map((B, b) => {
      const D = Math.max(4, Math.round(2 * M.tuyau * (b ? 1.07 : 1) / 420 * sr)), H = new Float32Array(D), F = M.formants.map(([f, q, g]) => [O.filtre('bande', f * (b ? 1.05 : 1), q), g]), hp = O.filtre('haut', M.grave, .7), out = new Float32Array(n); let w = 0, lp = 0;
      for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { lp += (H[w] - lp) * .42; const e = B[i] - lp * M.retour; H[w] = e; w = (w + 1) % D; let s = e * .4; for (const [f, g] of F) s += f(e) * g; out[i] = hp(s) * (b ? 1 - (M.bancs || .12) : 1); }
      return out;
    });
    const lpL = O.filtre('bas', charge ? M.aigu : M.aigu * .38, .8), lpR = O.filtre('bas', charge ? M.aigu : M.aigu * .38, .8), L = new Float32Array(n), R = new Float32Array(n); let e = 0;
    for (const s of sorties) for (const v of s) e += v * v; const g = (charge ? M.sat : M.sat * .5) * .42 / Math.sqrt(e / n / 2);
    for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { const a = sorties[0][i] * g, b = sorties[1][i] * g; L[i] = lpL(Math.tanh(a * .78 + b * .42 + .08)); R[i] = lpR(Math.tanh(a * .42 + b * .78 + .08)); }
    let m = 0, q = 0; for (let i = 0; i < n; i++) m += L[i] + R[i]; m /= 2 * n; for (let i = 0; i < n; i++) { L[i] -= m; R[i] -= m; q += L[i] * L[i] + R[i] * R[i]; } q = .2 / Math.sqrt(q / 2 / n);
    const buf = x.createBuffer(2, n, sr); buf.getChannelData(0).set(L.map(v => v * q)); buf.getChannelData(1).set(R.map(v => v * q)); return { buf, regime: K * 120 * sr / n };
  }
  // La banque d'un moteur : NR régimes, avec et sans charge. `plan` rend la liste des calculs au lieu de les faire.
  function banque(th, plan) {
    const M = MOTEURS[th], pas = (M.rouge * 1.03 / M.ralenti) ** (1 / (NR - 1)), un = (ch, i) => O.cher(`moteur ${th} ${ch} ${i}`, () => rendreCycle(M, M.ralenti * pas ** i, ch, 100 + i * 7 + ch)), I = [...Array(NR).keys()];
    return plan ? [1, 0].flatMap(ch => I.map(i => () => un(ch, i))) : [1, 0].map(ch => I.map(i => un(ch, i)));
  }

  class Voix {
    constructor(th, moi) {
      const M = this.M = MOTEURS[th], B = banque(th), t = maintenant() + .02; this.th = th; this.moi = moi; this.id = null; this.libre = true; this.sources = [];
      this.sortie = gain(0, N.moteurs); this.pan = x.createStereoPanner(); this.pan.connect(this.sortie); this.lp = biquad('lowpass', 16000, .6, this.pan); this.caisse = biquad('peaking', M.cockpit[1], 1.1, this.lp); this.entree = gain(1, this.caisse);
      // un seul signal règle la hauteur de toutes les boucles : elles restent en phase
      this.cents = x.createConstantSource(); this.cents.offset.value = 0; this.cents.start(t); this.sources.push(this.cents); this.ref = M.ralenti * 3;
      this.couches = B.map((liste, k) => { if (k && !moi) return null; const g = gain(0, this.entree); return { g, b: liste.filter((_, i) => moi || i % 2 === 0).map(({ buf, regime }) => { const s = x.createBufferSource(), w = gain(0, g); s.buffer = buf; s.loop = true; s.playbackRate.value = this.ref / regime; this.cents.connect(s.detune); s.connect(w); s.start(t); this.sources.push(s); return { w: w.gain, regime }; }) }; });
      if (moi) { // chant des engrenages et sifflement du turbo
        this.eng = x.createOscillator(); this.eng.type = 'triangle'; this.engG = gain(0, this.lp); this.eng.connect(this.engG); this.eng.start(t); this.sources.push(this.eng);
        if (M.turbo) { this.sif = x.createOscillator(); this.sifG = gain(0, this.pan); this.sif.connect(this.sifG); this.sif.start(t); this.sources.push(this.sif); const b = this.bruitT = x.createBufferSource(); b.buffer = boucle('bruit'); b.loop = true; this.bruitF = biquad('bandpass', 3000, 4, null); this.bruitG = gain(0, this.pan); b.connect(this.bruitF); this.bruitF.connect(this.bruitG); b.start(t); this.sources.push(b); }
      }
      this.raz();
    }
    raz() { Object.assign(this, { rapport: 0, regime: this.M.ralenti, charge: 0, passe: 0, attente: 0, turbo: 0, choc: 0, tChoc: 9, gazAvant: 0, tLimite: 0, pets: 0 }); }
    fermer() { this.sortie.gain.setTargetAtTime(0, maintenant(), .05); const s = this.sources, o = this.sortie; for (const q of s) q.stop(maintenant() + .4); s[s.length - 1].onended = () => o.disconnect(); }
    couper() { viser(this.sortie.gain, 0, .09); this.libre = true; }
    // v : voiture ; p : { g volume, pan, doppler, cockpit, sourd } vus de l'oreille
    maj(v, dt, p) {
      const M = this.M, t = maintenant(), V = Math.abs(v.vf || 0) * (1 + .16 * (v.drift || 0)), gaz = v.gaz || 0, G = M.allures; let c = Math.max(0, gaz);
      // boîte de vitesses
      this.attente -= dt; this.passe -= dt; const g = this.rapport, dernier = G.length - 1;
      if (this.attente <= 0 && this.passe <= 0) {
        if (g < dernier && V > G[g] * .955 && gaz > .05) this.changer(g + 1, t);
        else if (g > 0 && V < G[g - 1] * (gaz < -.1 ? .82 : .66)) this.changer(g - 1, t);
      }
      const R = M.rouge, lie = R * V / G[this.rapport]; let cible = lie;
      if (this.rapport === 0) { const lance = M.ralenti + c * (R * .62 - M.ralenti), emb = borne(1 - V / (G[0] * .6)); cible = Math.max(lie, M.ralenti + (lance - M.ralenti) * (emb ** .6)); if (V < .6 && c > .05) cible = M.ralenti + c * (R * 1.02 - M.ralenti); }
      if (v.hb && c > .1) cible = Math.max(cible, R * .8); if (v.pad) cible *= 1.05;
      cible = Math.max(M.ralenti, cible); if (this.passe > 0 && this.monte) { c = 0; }
      const vite = V < .6 && this.rapport === 0 ? (cible > this.regime ? .16 : .3) : .04; this.regime += (cible - this.regime) * (1 - Math.exp(-dt / vite));
      // rupteur
      this.tLimite -= dt; if (this.regime > R * .995 && (this.rapport < dernier || V < 1)) { if (this.tLimite < -.035) this.tLimite = .035; } if (this.tLimite > 0) { c = 0; this.regime *= .994; } this.regime = Math.min(this.regime, R * 1.03);
      this.tChoc += dt; const osc = this.choc * Math.exp(-this.tChoc * 9) * Math.sin(this.tChoc * 48);
      this.charge += (c - this.charge) * (1 - Math.exp(-dt / (c > this.charge ? .03 : .045)));
      const n = borne((this.regime - M.ralenti) / (R - M.ralenti)), tremble = n < .02 ? Math.sin(t * 13) * .012 + Math.sin(t * 7.3) * .01 : 0, regime = this.regime * (1 + osc + tremble), son = regime * p.doppler;
      viser(this.cents.offset, 1200 * Math.log2(son / this.ref), .012);
      const L = this.couches[0].b, pos = Math.log(regime / L[0].regime) / Math.log(L[1].regime / L[0].regime);
      const ch = this.charge, wc = this.moi ? Math.sqrt(ch) : .45 + .55 * ch, wd = Math.sqrt(1 - ch) * .75; viser(this.couches[0].g.gain, wc, .015); if (this.couches[1]) viser(this.couches[1].g.gain, wd, .02);
      for (const C of this.couches) if (C) C.b.forEach((b, i) => { const d = Math.abs((i === 0 && pos < 0 || i === L.length - 1 && pos > L.length - 1) ? 0 : pos - i); viser(b.w, d >= 1 ? 0 : Math.cos(d * Math.PI / 2) ** 1.4, .015); });
      const niveau = (.42 + .58 * n) * (.55 + .45 * ch) * M.vol * p.g * (v.mort ? 0 : 1); viser(this.sortie.gain, niveau, .03); viser(this.pan.pan, p.pan, .05);
      viser(this.lp.frequency, p.cockpit ? M.cockpit[0] * (.75 + .5 * ch) : p.sourd * (this.moi ? 5000 + 11000 * ch : 9000), .05); viser(this.caisse.gain, p.cockpit ? M.cockpit[2] : 0, .1);
      if (this.moi) {
        viser(this.eng.frequency, 180 + V * 34 + this.rapport * 60, .02); viser(this.engG.gain, M.engrenage * (p.cockpit ? 2.6 : 1) * borne(V / 30) * (.5 + .5 * Math.abs(gaz)), .05);
        if (M.turbo) {
          const pr = c * monter(.12, .55, n); this.turbo += (pr - this.turbo) * (1 - Math.exp(-dt / (pr > this.turbo ? .38 : .12)));
          const T = this.turbo; viser(this.sif.frequency, 2600 + 6200 * T + 700 * n, .03); viser(this.sifG.gain, .016 * T * T * (p.cockpit ? .7 : 1.1), .03); viser(this.bruitF.frequency, 1800 + 4200 * T, .04); viser(this.bruitG.gain, .09 * T * T, .03);
          if (this.gazAvant > .5 && gaz < .3 && T > .35) this.soupape(t, T);
        }
        // lâcher de gaz à haut régime : pétarades dans l'échappement
        if (this.gazAvant > .5 && gaz < .2 && n > .42) this.pets = Math.round(M.pets * (.6 + n)); 
        if (this.pets > 0 && Math.random() < dt * 13) { this.pets--; this.petard(t + Math.random() * .02, .25 + .5 * Math.random() * n); }
        this.gazAvant = this.gazAvant + (gaz - this.gazAvant) * Math.min(1, dt * 14); if (gaz > .5) { this.pets = 0; this.gazAvant = gaz; } if (gaz < .2) this.gazAvant = Math.min(this.gazAvant, .49);
      }
    }
    changer(g, t) {
      const M = this.M; this.monte = g > this.rapport; this.rapport = g; this.passe = this.monte ? M.passage : M.passage * .7; this.attente = this.monte ? .28 : .16; this.choc = this.monte ? .035 : .05; this.tChoc = -this.passe * .5;
      if (!this.moi || !this.audible) return; const n = borne((this.regime - M.ralenti) / (M.rouge - M.ralenti));
      jouerTampon(frapper('levier'), { t, v: .1, taux: M.passage < .1 ? 1.5 : 1 + Math.random() * .1, dst: this.pan });
      if (this.monte && n > .6 && this.charge > .6) { this.petard(t + M.passage * .5, .5 + .35 * Math.random()); if (M.turbo && this.turbo > .4) this.soupape(t, this.turbo * .7); }
    }
    petard(t, v) { if (this.audible) jouerTampon(frapper('petard' + (Math.random() * 4 | 0)), { t, v: v * .5, taux: this.M.gravePet * (.85 + Math.random() * .35), dst: this.entree }); }
    soupape(t, f) { if (t - (this.tSoup || -9) < .22) return; this.tSoup = t; if (this.audible) jouerTampon(frapper(f > .75 ? 'soupapeLongue' : 'soupape'), { t, v: .16 * f, taux: .92 + Math.random() * .16, dst: this.pan }); this.turbo *= .3; }
  }

  /* ---------- petites matières sonores ---------- */
  // Boucle de bruit sans couture : la queue est fondue dans le début
  function enBoucle(duree, voies, f, crete = .8) { // voies : 2, ou [0, 1] pour deux calculs séparés
    const sr = x.sampleRate, n = Math.round(duree * sr), k = Math.round(.25 * sr);
    const V = Array.from({ length: voies.length || 1 }, (_, c) => { const g = f(c), a = new Float32Array(n + k); for (let i = 0; i < n + k; i++) a[i] = g(i / sr, i); const b = a.slice(0, n); for (let i = 0; i < k; i++) { const u = i / k * Math.PI / 2; b[i] = a[i] * Math.sin(u) + a[n + i] * Math.cos(u); } return b; });
    if (voies === 2) { const d = Math.round(n * .437), a = V[0], b = new Float32Array(n); b.set(a.subarray(d)); b.set(a.subarray(0, d), n - d); V.push(b); } // l'autre oreille entend la même matière, décalée
    return O.tampon(V, crete);
  }
  // Courbe lente aléatoire, périodique
  function lente(r, points, duree) { const P = Array.from({ length: points }, r); return t => { const u = (t % duree) / duree * points, i = u | 0, f = u - i, s = f * f * (3 - 2 * f); return P[i % points] * (1 - s) + P[(i + 1) % points] * s; }; }
  const BOUCLES = {
    bruit: () => enBoucle(2, 2, c => { const r = O.hasard(c + 1); return () => r() * 2 - 1; }),
    // gomme : deux chants instables qui accrochent et relâchent, plus du bruit
    crissement: () => enBoucle(3, 2, c => {
      const r = O.hasard(40 + c), l1 = lente(r, 60, 3), l2 = lente(r, 47, 3), am = lente(r, 90, 3), b = O.filtre('bande', 1500, 1.2), h = O.filtre('haut', 420), res = O.filtre('cloche', 1150, 2, 8), sr = x.sampleRate; let p = 0, q = 0, n = 0;
      return t => { n += ((r() * 2 - 1) - n) * .08; p = (p + (690 + 170 * l1(t) + n * 420) / sr) % 1; q = (q + (1010 + 230 * l2(t) + n * 600) / sr) % 1; return h(res((O.scie(p, .015) * .5 + O.scie(q, .022) * .33) * (.45 + .55 * am(t)) + b(r() * 2 - 1) * .9)); };
    }),
    gravier: () => enBoucle(3, 2, c => { const r = O.hasard(50 + c), b = O.filtre('bande', 900, .6), b2 = O.filtre('bande', 2700, .8); let e = 0, s = 0, g = 0; return () => { if (r() < .012) e = Math.max(e, r()); if (r() < .0012) s = .5 + r(); e *= .994; s *= .9985; g += ((r() * 2 - 1) - g) * .05; const n = r() * 2 - 1; return b(n) * (.25 + e) + b2(n) * e * .9 + g * .9 + b2(n) * s * .5; }; }),
    gerbe: () => enBoucle(2, 2, c => { const r = O.hasard(60 + c), h = O.filtre('haut', 1700, .6), l = O.filtre('bas', 8200); let e = .5; return () => { e += (r() - e) * .002; return l(h(r() * 2 - 1)) * (.5 + e); }; }),
    roulement: () => enBoucle(2.5, 2, c => { const r = O.hasard(70 + c), l = O.filtre('bas', 260, .9), b = O.filtre('bande', 720, .7); return () => { const n = r() * 2 - 1; return l(n) * 1.6 + b(n) * .28; }; }),
    vent: () => enBoucle(4, 2, c => { const r = O.hasard(80 + c), u = lente(r, 11, 4); let a = 0, b = 0; return t => { const n = r() * 2 - 1; a += (n - a) * .3; b += (n - b) * .03; return (a * .5 + b * 1.6) * (.7 + .5 * u(t)); }; }),
    racle: () => enBoucle(2, 2, c => { const r = O.hasard(90 + c), A = [[420, 5, 1], [1900, 9, 1], [3350, 14, .8], [5100, 12, .4]].map(([f, q, g]) => [O.filtre('bande', f, q), g]), u = lente(r, 50, 2); return t => { const n = (r() * 2 - 1) * (r() < .3 ? 2.2 : .6) * (.35 + u(t)); let s = 0; for (const [f, g] of A) s += f(n) * g; return Math.tanh(s * 2.5); }; }),
    foule: () => enBoucle(5, 2, c => { const r = O.hasard(110 + c), B = [260, 430, 640, 900, 1350, 2100, 2900].map((f, k) => [O.filtre('bande', f, 2.4), lente(r, 22 + k * 3, 5), lente(r, 8 + k, 5), [1, 1.3, 1.2, .9, .55, .3, .14][k]]); return t => { let s = 0; const n = r() * 2 - 1; for (const [f, a, b, g] of B) s += f(n) * g * (.3 + .8 * a(t) * a(t) + .5 * b(t)); return s; }; }),
    pluie: () => enBoucle(4, 2, c => { const r = O.hasard(130 + c), h = O.filtre('haut', 1400, .5), l = O.filtre('bas', 7600, .6), g = []; let bas = 0; const sr = x.sampleRate; return () => { const n = r() * 2 - 1; if (r() < .0016) g.push([1300 + r() * 3800, 0, .12 + .4 * r() * r()]); let s = l(h(n)) * .3; bas += (n - bas) * .02; for (let k = g.length - 1; k >= 0; k--) { const q = g[k]; s += Math.sin(q[1]) * q[2]; q[1] += TAU * q[0] / sr; q[2] *= .992; if (q[2] < .003) g.splice(k, 1); } return s + bas * .35; }; }),
    ville: () => enBoucle(5, 2, c => { const r = O.hasard(140 + c), l = O.filtre('bas', 170, .8), b = O.filtre('bande', 420, .8), u = lente(r, 8, 5); return t => { const n = r() * 2 - 1; return l(n) * (1 + u(t)) + b(n) * .22 * (.5 + u(t)) + .012 * Math.sin(TAU * 100 * t) + .006 * Math.sin(TAU * 300 * t); }; }),
    // trois espèces d'insectes, chacune à sa place
    grillons: () => enBoucle(6, [0, 1], c => { const r = O.hasard(150), I = [[4350, 1.5, 3, .035, .8, .2], [4870, 2, 4, .026, .5, .85], [3650, .5, 9, .05, .5, .55], [5300, 1, 14, .018, .22, .1]].map(q => [...q, r()]); let br = 0; const rr = O.hasard(151 + c); return t => { let s = 0; for (const [f, par, imp, long, v, pan, ph] of I) { const u = ((t * par + ph) % 1) / par, k = Math.floor(u / long), w = u - k * long; if (k < imp && w < long * .62) s += Math.sin(TAU * f * t) * Math.sin(Math.PI * w / long / .62) ** 2 * v * (c ? pan : 1 - pan) * (.5 + .5 * Math.min(1, k / 2)); } br += ((rr() * 2 - 1) - br) * .04; return s * .5 + br * .3; }; }),
    desert: () => enBoucle(8, 2, c => { const r = O.hasard(160 + c), u = lente(r, 9, 8), v = lente(r, 7, 8); let a = 0, b = 0, y1 = 0, y2 = 0; const sr = x.sampleRate; return t => { const n = r() * 2 - 1; a += (n - a) * (.02 + .1 * u(t) * u(t)); const w = 2 * Math.sin(Math.PI * (380 + 420 * v(t)) / sr); y1 += w * y2; const h = n - y1 - .06 * y2; y2 += w * h; b = y2; return a * (.5 + 1.2 * u(t)) + b * .05 * u(t) ** 2; }; }),
  };
  const boucle = nom => O.cher('b:' + nom, BOUCLES[nom]);
  // corps métallique frappé : modes inharmoniques, coup sourd, tôle froissée, débris
  function choc(graine, f, long, lourd, debris) {
    const r = O.hasard(graine), modes = Array.from({ length: 14 }, (_, i) => [f * (1 + i * .73 + r() * .5), r() * .8 / (1 + i * .16), (5 + i * 1.6) / long, r() * 6]), a = Float32Array.from(O.partiels(69, long * 2.2, modes.map(([q, v, d, p]) => [q / 440, v, d, p]), .0006)), b = O.filtre('bande', 1300, .5), h = O.filtre('haut', 2600), sr = x.sampleRate; let ph = 0; const G = Array.from({ length: debris }, () => [.05 + r() * long * 1.5, .2 + r() * .5]);
    for (let i = 0; i < a.length; i++) { const t = i / sr, n = r() * 2 - 1; ph += (48 + 110 * Math.exp(-t * 26)) / sr; let e = 0; for (const [d, v] of G) if (t > d && t < d + .06) e += v * Math.exp(-(t - d) * 120); a[i] = Math.tanh(a[i] * .32 + lourd * 1.5 * Math.sin(TAU * ph) * Math.exp(-t * 11) + b(n) * 2.2 * Math.exp(-t * 20 / long) + h(n) * (.5 * Math.exp(-t * 45) + e * .6)); }
    return O.tampon(O.finir(a));
  }
  const petard = k => { const r = O.hasard(200 + k), l = O.filtre('bande', 420 + k * 130, .9), h = O.filtre('bande', 1800 + k * 300, .8); let ph = 0; return O.tampon(O.finir(O.calcul(.24, t => { const n = r() * 2 - 1; ph += (75 + 190 * Math.exp(-t * 70)) / x.sampleRate; return Math.tanh(3.2 * (l(n) * 1.6 * Math.exp(-t * 26) + h(n) * Math.exp(-t * 60) + .8 * Math.sin(TAU * ph) * Math.exp(-t * 24))); }))); };
  const soupape = (d, batt) => { const r = O.hasard(220 + batt), h = O.filtre('bande', 3400, .7), h2 = O.filtre('haut', 1500); return O.tampon(O.finir(O.calcul(d, t => h2(h(r() * 2 - 1)) * Math.min(1, t / .008) * Math.exp(-t * 3.4 / d) * (batt ? .35 + .65 * Math.max(0, Math.sin(TAU * (batt * t - 9 * t * t))) ** .6 : 1)))); };
  const FRAPPES = {
    petard0: () => petard(0), petard1: () => petard(1), petard2: () => petard(2), petard3: () => petard(3), soupape: () => soupape(.42, 0), soupapeLongue: () => soupape(.62, 21),
    levier: () => { const r = O.hasard(230), b = O.filtre('bande', 1900, 1.4); return O.tampon(O.finir(O.calcul(.12, t => b(r() * 2 - 1) * (Math.exp(-t * 130) + (t > .035 ? .8 * Math.exp(-(t - .035) * 90) : 0)) * 2 + .5 * Math.sin(TAU * 150 * t) * Math.exp(-t * 50)))); },
    chocLeger0: () => choc(1, 420, .16, .35, 0), chocLeger1: () => choc(2, 520, .14, .3, 1), chocMoyen0: () => choc(3, 260, .34, .8, 4), chocMoyen1: () => choc(4, 310, .3, .7, 3), chocLourd0: () => choc(5, 150, .6, 1.3, 10), chocLourd1: () => choc(6, 175, .55, 1.2, 12),
    // clameur : une trentaine de gorges sur la voyelle « a », qui montent puis retombent
    clameur: () => {
      const r = O.hasard(240), sr = x.sampleRate, n = Math.round(3 * sr); return O.tampon([0, 1].map(() => {
        const a = new Float32Array(n), F = [[760, 5, 1], [1250, 6, .8], [2650, 7, .3]].map(([f, q, g]) => [O.filtre('bande', f, q), g]);
        for (let v = 0; v < 12; v++) { const f = 170 * 2 ** (r() * 1.35), t0 = r() * .35, fin = 1.6 + r() * 1.6, vb = 4 + r() * 3, am = .5 + r() * .5; let p = r(); for (let i = Math.round(t0 * sr); i < Math.min(n, fin * sr); i++) { const u = (i / sr - t0) / (fin - t0), d = f * (.82 + .3 * Math.min(1, u * 4) - .22 * u + .012 * Math.sin(TAU * vb * i / sr)) / sr; p += d; if (p >= 1) p -= 1; a[i] += (2 * p - 1) * am * Math.min(1, u * 9) * (1 - u) ** .7; } }
        for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t * 5) * Math.exp(-t * .9), s = a[i] * .5 + (r() * 2 - 1) * 2.6 * e; let o = 0; for (const [f, g] of F) o += f(s) * g; a[i] = o; } return O.finir(a);
      }));
    },
    applaudir: () => { const r = O.hasard(250), sr = x.sampleRate, n = 3 * sr; return O.tampon([0, 1].map(() => { const a = new Float32Array(n), h = O.filtre('bande', 1500, .7); let e = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (r() < .0045 * Math.min(1, t * 3)) e = Math.max(e, .4 + r() * .6); e *= .9955; a[i] = h(r() * 2 - 1) * e * Math.exp(-t * .75); } return O.finir(a); })); },
    explosion: () => { const r = O.hasard(260), l = O.filtre('bas', 900), b = O.filtre('haut', 2600); let k = 0, ph = 0; return O.tampon(O.finir(O.calcul(2.4, t => { const n = r() * 2 - 1; k += (n - k) * (.35 * Math.exp(-t * 5) + .015); ph += (38 + 60 * Math.exp(-t * 12)) / x.sampleRate; return Math.tanh(1.8 * (l(k) * Math.exp(-t * 2.6) * 2 + .9 * Math.sin(TAU * ph) * Math.exp(-t * 4))) + (t > .25 && r() < .0032 * Math.exp(-(t - .25) * 1.6) ? b((r() - .5) * 26) : b(0)); }))); },
    scintille: () => { const r = O.hasard(270), sr = x.sampleRate, n = Math.round(1.6 * sr), L = new Float32Array(n), R = new Float32Array(n); for (let k = 0; k < 46; k++) { const i0 = Math.round(r() ** 1.4 * 1.1 * sr), w = TAU * (3200 + r() * 6200) / sr, p = r(), v = .3 + r() * .7; for (let i = 0; i < 9000 && i0 + i < n; i++) { const s = Math.sin(w * i) * v * Math.exp(-i / 1900); L[i0 + i] += s * (1 - p); R[i0 + i] += s * p; } } return O.tampon([O.finir(L), O.finir(R)]); },
  };
  const frapper = nom => O.cher('s:' + nom, FRAPPES[nom]);

  /* ---------- briques d'effets ---------- */
  function sortieDe(o) { const d = o.dst || N.menusSec; if (!o.pan) return d; const p = x.createStereoPanner(); p.pan.value = borne(o.pan, -1, 1); p.connect(d); if (d === N.jeu) p.connect(N.jeuEnv); return p; }
  // Branche un effet et le débranche dès qu'il est fini (sinon Chrome continue de calculer ses filtres)
  const relier = (n, o, s, f) => { const d = sortieDe(o); n.connect(d); if (d === N.jeu) n.connect(N.jeuEnv); s.onended = () => { n.disconnect(); f?.disconnect(); if (o.pan) d.disconnect(); }; };
  function jouerTampon(b, o) { const s = x.createBufferSource(), g = gain(o.v ?? 1), t = o.t ?? maintenant(); s.buffer = b; s.playbackRate.value = o.taux ?? 1; s.connect(g); if (o.fc) { const f = biquad('lowpass', o.fc, .6, null); g.connect(f); relier(f, o, s, g); } else relier(g, o, s); s.start(t); if (o.d) { g.gain.setTargetAtTime(0, t + o.d, .08); s.stop(t + o.d + .6); } }
  function ton(o) { const { t = maintenant(), f, f2, d = .1, v = .2, type = 'sine', a = .003 } = o, s = x.createOscillator(), g = gain(0); s.type = type; s.frequency.setValueAtTime(f, t); if (f2) s.frequency.exponentialRampToValueAtTime(f2, t + (o.df || d)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a + (o.tenue || 0), d / 3); s.connect(g); relier(g, o, s); s.start(t); s.stop(t + a + (o.tenue || 0) + d * 2.2); }
  function souffle(o) { const { t = maintenant(), f = 1000, f2 = f, q = 1, d = .3, v = .2, a = .01, type = 'bandpass' } = o, s = x.createBufferSource(), b = biquad(type, f, q, null), g = gain(0); s.buffer = boucle('bruit'); s.loop = true; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + a + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a, d / 3); s.connect(b); b.connect(g); relier(g, o, s, b); s.start(t, Math.random()); s.stop(t + a + d * 2.2); }
  function noteI(inst, m, o) { const I = O.instrument(inst, m), s = x.createBufferSource(), g = gain(0), { t = maintenant(), d = .3, v = .2, a = .004, r = .08 } = o; s.buffer = I.b; s.loop = !!I.boucle; s.playbackRate.value = I.taux; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + d, r); s.connect(g); relier(g, o, s); s.start(t, I.boucle ? Math.random() : 0); s.stop(t + d + r * 7); }
  // Gamme pentatonique majeure (relative du morceau en cours) : les jingles tombent toujours justes
  function gamme(k, base = 60) { let pc = (Music.tonique + (Music.majeur ? 0 : 3)) % 12; if (pc > 7) pc -= 12; return base + pc + [0, 2, 4, 7, 9][((k % 5) + 5) % 5] + 12 * Math.floor(k / 5); }
  const racine = (base = 60) => gamme(0, base);
  const accordI = (inst, notes, o) => notes.forEach((m, i) => noteI(inst, m, { ...o, t: (o.t ?? maintenant()) + i * (o.roule || 0) }));
  function creuser(force, duree) { const g = N.musique.gain, t = maintenant(); g.cancelScheduledValues(t); g.setTargetAtTime(force, t, .03); g.setTargetAtTime(1, t + duree, .35); }
  function foule(f, applaudir) { if (!amb || !['stade', 'tokyo'].includes(theme)) return; reactionFoule = Math.max(reactionFoule, f); const v = f * (theme === 'stade' ? .5 : .2); jouerTampon(frapper('clameur'), { v, taux: .94 + Math.random() * .14, dst: N.jeu, pan: (Math.random() - .5) * .5 }); if (applaudir) jouerTampon(frapper('applaudir'), { t: maintenant() + .3, v: v * .6, dst: N.jeu }); }

  /* ---------- effets nommés ---------- */
  const EFFETS = {
    survol(t) { noteI('pince', gamme(7, 72), { t, d: .02, r: .03, v: .13 }); ton({ t, f: 2600, d: .025, v: .025 }); },
    valider(t) { ton({ t, f: 150, f2: 70, d: .1, v: .3 }); noteI('pince', gamme(5), { t, d: .05, v: .26 }); noteI('pince', gamme(8), { t: t + .06, d: .14, v: .32 }); noteI('duo', gamme(8), { t: t + .06, d: .05, v: .07, r: .06 }); souffle({ t, f: 5200, f2: 9000, d: .06, v: .05 }); },
    retour(t) { noteI('pince', gamme(7), { t, d: .04, v: .22 }); noteI('pince', gamme(4), { t: t + .06, d: .1, v: .24 }); ton({ t, f: 120, f2: 60, d: .08, v: .18 }); },
    erreur(t) { for (const k of [0, .11]) { ton({ t: t + k, f: 138, d: .07, v: .13, type: 'sawtooth', tenue: .03 }); ton({ t: t + k, f: 146, d: .07, v: .13, type: 'square', tenue: .03 }); } },
    onglet(t) { souffle({ t, f: 900, f2: 4200, q: 1.4, d: .12, v: .12, a: .04 }); noteI('pince', gamme(6), { t: t + .03, d: .05, v: .2 }); },
    // décompte : le même coup trois fois, plus serré à chaque chiffre
    compte(t, { n = 3 }) { const r = racine(48), u = 3 - n; creuser(.45, .5); jouerTampon(O.frappe('kElec'), { t, v: .55, dst: N.jeu, taux: .8 }); accordI('scies', [r, r + 7, r + 12], { t, d: .13, v: .1 + u * .015, dst: N.jeu, r: .07 }); ton({ t, f: O.hz(r + 24), d: .2, v: .2, type: 'triangle', tenue: .08, dst: N.jeu }); ton({ t, f: O.hz(r + 36), d: .1, v: .06, dst: N.jeu }); souffle({ t: t + .45, f: 400, f2: 2600, d: .1, a: .4, v: .035 + u * .025, dst: N.jeu }); if (u === 2) foule(.35); },
    partez(t) { const r = racine(60); creuser(.6, .5); jouerTampon(O.frappe('chute'), { t, v: .55, dst: N.jeu }); jouerTampon(O.frappe('crash'), { t, v: .16, dst: N.jeu }); accordI('scies', [r - 12, r, r + 4, r + 7, r + 12], { t, d: .55, v: .085, dst: N.jeu, r: .2 }); ton({ t, f: O.hz(r + 24), d: .5, v: .15, type: 'triangle', tenue: .3, dst: N.jeu }); foule(1); },
    tour(t) { [5, 7, 9].forEach((k, i) => { noteI('vibra', gamme(k), { t: t + i * .07, d: .25, v: .3, dst: N.jeu }); noteI('pince', gamme(k), { t: t + i * .07, d: .1, v: .16, dst: N.jeu }); }); souffle({ t, f: 1500, f2: 6000, d: .3, v: .08, a: .05, dst: N.jeu }); foule(.6); },
    dernierTour(t) { creuser(.5, 1); const r = racine(60); [0, .15, .3, .4, .55, .7].forEach((k, i) => { const m = r + (i % 3 === 2 ? 12 : i % 3 * 7); noteI('scies', m, { t: t + k, d: .09, v: .13, dst: N.jeu }); noteI('cloche', m + 12, { t: t + k, d: .2, v: .13, dst: N.jeu }); }); jouerTampon(O.frappe('montee'), { t, v: .22, taux: 5, dst: N.jeu }); jouerTampon(O.frappe('crash'), { t: t + .8, v: .2, dst: N.jeu }); foule(.9, true); },
    secteur(t, { mieux }) { if (mieux) { noteI('vibra', gamme(7), { t, d: .15, v: .3, dst: N.jeu }); noteI('vibra', gamme(9), { t: t + .08, d: .3, v: .34, dst: N.jeu }); jouerTampon(frapper('scintille'), { t: t + .08, v: .05, taux: 1.2, d: .3, dst: N.jeu }); } else { noteI('vibra', gamme(6), { t, d: .1, v: .22, dst: N.jeu, r: .05 }); noteI('vibra', gamme(4), { t: t + .1, d: .2, v: .22, dst: N.jeu }); } },
    arrivee(t) { creuser(.3, 1.9); const r = racine(60), P = [[5, 9, 12], [7, 11, 14], [4, 7, 12, 16]]; [0, .19, .38].forEach((k, i) => { const l = i === 2; accordI('scies', P[i].map(d => r + d), { t: t + k, d: l ? .95 : .13, v: .1, dst: N.jeu, r: l ? .3 : .05 }); accordI('piano', P[i].map(d => r + d), { t: t + k, d: l ? 1.2 : .15, v: .12, dst: N.jeu }); noteI('duo', r - 24 + [5, 7, 0][i], { t: t + k, d: l ? .9 : .14, v: .22, dst: N.jeu }); jouerTampon(O.frappe('kElec'), { t: t + k, v: .5, dst: N.jeu }); jouerTampon(O.frappe('clap'), { t: t + k, v: .2, dst: N.jeu }); }); jouerTampon(O.frappe('crash'), { t: t + .38, v: .3, dst: N.jeu }); foule(1, true); },
    record(t) { creuser(.35, 1.7); for (let k = 0; k < 9; k++) noteI('pince', gamme(k + 4), { t: t + k * .055, d: .12, v: .16 + k * .012, pan: k % 2 ? .4 : -.4 }); const r = racine(60), u = t + .5; accordI('choeur', [r, r + 4, r + 7, r + 12], { t: u, d: .9, v: .11, a: .04, r: .35 }); accordI('vibra', [r + 12, r + 16, r + 19, r + 24], { t: u, d: .8, v: .15, roule: .03 }); noteI('duo', r - 24, { t: u, d: .7, v: .22, r: .2 }); jouerTampon(frapper('scintille'), { t: u, v: .16 }); jouerTampon(O.frappe('crash'), { t: u, v: .16 }); foule(1, true); },
    // rang 0 bronze, 1 argent, 2 or, 3 platine : de plus en plus riche
    medaille(t, { rang = 0 }) { const R = borne(rang | 0, 0, 3), r = racine(60); creuser(.45, 1 + R * .25); ton({ t, f: 90, f2: 48, d: .25, v: .4 }); jouerTampon(frapper('chocLeger0'), { t, v: .14, taux: 1.5 }); const n = 3 + R; for (let k = 0; k < n; k++) noteI('vibra', gamme(5 + k), { t: t + .05 + k * .075, d: .3, v: .26, pan: (k / n - .5) * .8 }); const u = t + .05 + n * .075; accordI(R > 1 ? 'scies' : 'duo', [r, r + 4, r + 7, r + 12].slice(0, 2 + R), { t: u, d: .4 + R * .2, v: .07 + R * .008, r: .2 }); if (R > 0) jouerTampon(frapper('scintille'), { t: u, v: .06 + R * .035 }); if (R > 2) accordI('choeur', [r + 7, r + 12, r + 16], { t: u, d: 1, v: .1, a: .05, r: .4 }); },
    niveau(t) { creuser(.3, 1.6); jouerTampon(O.frappe('montee'), { t, v: .26, taux: 7 }); const r = racine(60), u = t + .5; for (let k = 0; k < 6; k++) noteI('pince', gamme(2 + k), { t: t + .08 + k * .065, d: .07, v: .18 }); jouerTampon(O.frappe('kElec'), { t: u, v: .6, taux: .85 }); accordI('scies', [r - 12, r, r + 7, r + 12, r + 16], { t: u, d: .6, v: .085, r: .25 }); noteI('vibra', r + 24, { t: u, d: .6, v: .3 }); noteI('vibra', r + 31, { t: u + .13, d: .6, v: .3 }); jouerTampon(frapper('scintille'), { t: u, v: .15 }); },
    // points qui défilent : chaque appel rapproché monte d'une marche
    xp(t) { suiteXp = t - tXp < .5 ? Math.min(suiteXp + 1, 24) : 0; tXp = t; noteI('pince', gamme(2 + (suiteXp >> 1) + (suiteXp & 1) * 2, 72), { t, d: .025, r: .03, v: .14 }); },
    driftGagne(t, { force = .5 }) { const n = 2 + Math.round(force * 4), r = racine(60); for (let k = 0; k < n; k++) { noteI('pince', gamme(4 + k), { t: t + k * .05, d: .12, v: .22, dst: N.jeu }); noteI('cloche', gamme(4 + k), { t: t + k * .05, d: .2, v: .08, dst: N.jeu }); } const u = t + n * .05; accordI('scies', [r, r + 7, r + 12], { t: u, d: .12 + force * .3, v: .05 + .05 * force, dst: N.jeu }); souffle({ t, f: 900, f2: 5000, d: .25, a: .08, v: .1 * force, dst: N.jeu }); if (force > .6) { jouerTampon(frapper('scintille'), { t: u, v: .1 * force, dst: N.jeu }); foule(force * .7); } },
    driftRate(t) { noteI('duo', gamme(4, 48), { t, d: .06, v: .12, dst: N.jeu }); ton({ t, f: 330, f2: 95, d: .32, v: .14, type: 'triangle', dst: N.jeu }); ton({ t: t + .1, f: 90, f2: 45, d: .16, v: .25, dst: N.jeu }); },
    choc(t, { force = .5, pan = 0 }) { const f = borne(force), k = f < .3 ? 'chocLeger' : f < .65 ? 'chocMoyen' : 'chocLourd'; jouerTampon(frapper(k + (Math.random() * 2 | 0)), { t, v: .16 + .5 * f, taux: .88 + Math.random() * .26, pan, dst: N.jeu }); if (f > .5) { creuser(.55, .12); if (theme === 'canyon') souffle({ t, f: 1400, f2: 300, d: .7, v: .2, dst: N.jeu }); } if (f > .7) foule(.7); },
    turbo(t) { souffle({ t, f: 350, f2: 5200, q: .9, d: .8, a: .12, v: .3, dst: N.jeu }); ton({ t, f: 70, f2: 38, d: .5, v: .4, dst: N.jeu }); const r = racine(48); for (const d of [0, 12]) ton({ t, f: O.hz(r + d), f2: O.hz(r + d + 12), df: .45, d: .5, v: .055, type: 'sawtooth', a: .02, dst: N.jeu }); jouerTampon(frapper('soupape'), { t: t + .75, v: .07, dst: N.jeu }); },
    feuArtifice(t) { const pan = (Math.random() - .5) * 1.4, m = .55 + Math.random() * .3; ton({ t, f: 700, f2: 2300, df: m, d: .2, tenue: m - .15, a: .1, v: .03, pan, dst: N.jeu }); souffle({ t, f: 900, f2: 3000, q: 3, a: m - .1, d: .12, v: .05, pan, dst: N.jeu }); jouerTampon(frapper('explosion'), { t: t + m, v: .34, taux: .8 + Math.random() * .5, pan, dst: N.jeu }); },
    deblocage(t) { creuser(.35, 1.8); jouerTampon(frapper('levier'), { t, v: .4, taux: .8 }); jouerTampon(frapper('chocLeger1'), { t: t + .12, v: .16, taux: .8 }); souffle({ t: t + .15, f: 300, f2: 5000, a: .3, d: .1, v: .14 }); const r = racine(60), u = t + .5; accordI('choeur', [r, r + 7, r + 11, r + 14], { t: u, d: 1.1, v: .1, a: .05, r: .5 }); accordI('vibra', [r + 12, r + 14, r + 19, r + 23, r + 26], { t: u, d: .7, v: .16, roule: .07 }); accordI('scies', [r - 12, r + 4], { t: u, d: .9, v: .07, r: .4 }); jouerTampon(frapper('scintille'), { t: u, v: .16 }); jouerTampon(O.frappe('kElec'), { t: u, v: .5, taux: .8 }); },
    depassement(t, { pan = .6 }) { const s = x.createStereoPanner(), g = gain(1, s); s.connect(N.jeu); s.pan.setValueAtTime(-pan, t); s.pan.linearRampToValueAtTime(pan, t + .35); souffle({ t, f: 700, f2: 2600, q: .8, a: .13, d: .25, v: .2, dst: g }); noteI('vibra', gamme(7), { t: t + .06, d: .12, v: .2, dst: N.jeu }); noteI('vibra', gamme(10), { t: t + .13, d: .2, v: .22, dst: N.jeu }); foule(.35); },
  };
  const ECART = { survol: .035, xp: .03, choc: .13, turbo: .7, depassement: .4, feuArtifice: .05 };
  function jouer(nom, o = {}) {
    if (!x || !EFFETS[nom] || cache) return; const t = maintenant() + .004, a = dernierSon[nom];
    if (a && t - a.t < (ECART[nom] ?? .06) && !(nom === 'choc' && (o.force ?? .5) > a.f + .25)) return;
    dernierSon[nom] = { t, f: o.force ?? .5 }; EFFETS[nom](t, o || {});
  }

  /* ---------- ambiance et conduite ---------- */
  const AMBIANCES = { stade: [['foule', .3]], tokyo: [['pluie', .17], ['ville', .16]], touge: [['grillons', .12]], canyon: [['desert', .3]], neige: [['ville', .2]], nuit: [['desert', .14]] }; // neige et nuit : l'hiver, sans pluie ni grillons
  const hiver = () => typeof Saison !== 'undefined' && Saison.actuelle === 'hiver';
  function lancer(nom, dst, v = 0) { const s = x.createBufferSource(), g = gain(v, dst); s.buffer = boucle(nom); s.loop = true; s.connect(g); s.start(maintenant(), Math.random() * 1.5); return { s, g: g.gain, n: g }; }
  function changerTheme(th) {
    theme = MOTEURS[th] ? th : 'stade'; for (const v of voix) v.fermer(); voix = []; lieu(theme); const t = maintenant();
    if (amb) for (const a of amb) { a.n.gain.setTargetAtTime(0, t, .2); a.s.stop(t + 1.2); a.s.onended = () => a.n.disconnect(); } amb = (AMBIANCES[hiver() && theme === 'tokyo' ? 'neige' : hiver() && theme === 'touge' ? 'nuit' : theme]).map(([n, v]) => ({ ...lancer(n, N.ambiance), v }));
    prochainEvt = t + 3; if (!conduite) monterConduite();
  }
  function monterConduite() {
    const c = conduite = {}; c.ventF = biquad('lowpass', 500, .7, N.effets); c.vent = lancer('vent', c.ventF); c.roulF = biquad('lowpass', 900, .5, N.effets); c.roul = lancer('roulement', c.roulF);
    c.pan = x.createStereoPanner(); c.pan.connect(N.effets); c.pan.connect(N.jeuEnv); c.cris = lancer('crissement', c.pan); c.grav = lancer('gravier', c.pan); c.gerbe = lancer('gerbe', N.effets); c.racle = lancer('racle', c.pan);
  }
  // Petits événements lointains, au hasard
  const LOINTAINS = {
    stade: [() => { for (const k of [0, .28]) ton({ t: maintenant() + k, f: 2300, f2: 2900, df: .12, d: .15, tenue: .1, v: .022, pan: .7, dst: N.jeu }); }, () => { const p = Math.random() - .5; for (const f of [233, 294, 349]) ton({ f, d: .2, tenue: .5, v: .018, type: 'sawtooth', a: .03, pan: p, dst: N.jeu }); }, () => foule(.3), () => { const t = maintenant(); [0, .5, 1, 1.25, 1.5].forEach(k => jouerTampon(O.frappe('clap'), { t: t + k, v: .07, taux: .9, fc: 2500, pan: -.5, dst: N.jeu })); }],
    tokyo: [() => { const t = maintenant(), p = Math.random() * 1.6 - .8; for (let k = 0; k < 4; k++) ton({ t: t + k * .55, f: k % 2 ? 640 : 850, d: .15, tenue: .4, v: .009, a: .05, type: 'triangle', pan: p, dst: N.jeu }); }, () => souffle({ f: 160, f2: 90, type: 'lowpass', a: 1.4, d: 2.4, v: .14, pan: -.5, dst: N.jeu }), () => { for (let k = 0; k < 6; k++) ton({ t: maintenant() + k * .24, f: k % 2 ? 1180 : 1480, d: .08, v: .012, pan: .6, dst: N.jeu }); }, () => { for (const f of [392, 494]) ton({ f, d: .1, tenue: .18, v: .014, type: 'square', pan: .8, dst: N.jeu }); }],
    touge: [() => { const t = maintenant(), p = Math.random() * 1.6 - .8; [0, .42, .6].forEach((k, i) => ton({ t: t + k, f: 392, f2: 350, d: .25, tenue: i === 2 ? .22 : .08, v: .03, a: .05, pan: p, dst: N.jeu })); }, () => jouerTampon(O.frappe('bord'), { v: .07, taux: .32, pan: -.7, dst: N.jeu }), () => souffle({ f: 1300, f2: 2600, q: .6, a: 1.2, d: 1.8, v: .035, pan: .4, dst: N.jeu })],
    canyon: [() => { const t = maintenant(), p = Math.random() * 1.4 - .7; ton({ t, f: 2900, f2: 1700, df: .9, d: .3, tenue: .6, v: .02, a: .03, type: 'triangle', pan: p, dst: N.jeu }); souffle({ t, f: 3200, f2: 1900, q: 9, a: .05, d: 1, v: .05, pan: p, dst: N.jeu }); }, () => { for (let k = 0; k < 26; k++) jouerTampon(O.frappe('shaker'), { t: maintenant() + k * .038, v: .035 * Math.sin(k / 26 * Math.PI), taux: 1.3, pan: .7, dst: N.jeu }); }, () => souffle({ f: 420, f2: 760, q: 7, a: 1.6, d: 1.8, v: .1, pan: -.4, dst: N.jeu })],
  };

  function taire() { for (const v of voix) v.couper(); if (conduite) for (const k of ['vent', 'roul', 'cris', 'grav', 'gerbe', 'racle']) viser(conduite[k].g, 0, .1); if (N.ambiance) viser(N.ambiance.gain, 0, .5); }

  // drift peut arriver en 0..1 ou en vrai/faux : dans ce cas, l'angle de glisse donne la force
  const angle = v => v.drift === true ? borne(Math.abs(v.vl || 0) / (Math.abs(v.vf || 0) + 3) * 1.7, .2, 1) : +v.drift || 0;
  function image(e) {
    if (!x || !e) return; derniere = horsLigne ? 0 : performance.now(); Music.tension = e.tension || 0; acc += e.dt || 0; if (acc < .011) return; const dt = Math.min(.1, acc); acc = 0;
    const th = MOTEURS[e.theme] ? e.theme : 'stade'; if (th !== theme) changerTheme(th);
    const t = maintenant(), L = (e.voitures || []).map(v => ({ ...v, drift: angle(v) })), E = e.oreille || L.find(v => v.moi) || { x: 0, y: 0, h: 0 }, roule = !!e.course;
    if (!roule) { for (const v of voix) v.couper(); for (const k of ['vent', 'roul', 'cris', 'grav', 'gerbe', 'racle']) viser(conduite[k].g, 0, .12); }
    viser(N.ambiance.gain, pause ? .3 : roule ? 1 : .45, .6);
    reactionFoule *= Math.exp(-dt * .45); amb.forEach(a => viser(a.g, a.v * (th === 'stade' ? .75 + .5 * (e.tension || 0) + reactionFoule * .9 : 1) * (E.cockpit ? .6 : 1), .25));
    if (t > prochainEvt && !pause) { const l = LOINTAINS[th]; l[Math.random() * l.length | 0](); prochainEvt = t + 5 + Math.random() * 9; }
    if (!roule) { oreille.pret = false; return; }

    // vitesse de l'oreille, pour l'effet Doppler
    if (oreille.pret) { const vx = (E.x - oreille.x) / dt, vy = (E.y - oreille.y) / dt, k = Math.min(1, dt * 12); if (Math.hypot(vx, vy) < 130) { oreille.vx += (vx - oreille.vx) * k; oreille.vy += (vy - oreille.vy) * k; } } oreille.x = E.x; oreille.y = E.y; oreille.pret = true;
    const moi = L.filter(v => v.moi).sort((a, b) => a.moi - b.moi).slice(0, 4), autres = L.filter(v => !v.moi && !v.mort).map(v => ({ v, d: Math.hypot(v.x - E.x, v.y - E.y) })).filter(q => q.d < 130).sort((a, b) => a.d - b.d).slice(0, 6 - Math.max(1, moi.length));
    joueurs = Math.max(1, moi.length); const vus = new Set();
    const prendre = (id, m) => { let q = voix.find(v => v.id === id && v.moi === m && !v.pris); if (!q) { q = voix.find(v => v.libre && v.moi === m) || voix.find(v => v.moi === m && !voulus.has(v.id)); if (!q) { if (voix.filter(v => v.moi === m).length >= (m ? 4 : 5)) return null; q = new Voix(th, m); voix.push(q); } q.raz(); q.id = id; q.neuf = true; } q.libre = false; vus.add(q); return q; };
    const voulus = new Set([...moi.map(v => v.id), ...autres.map(q => q.v.id)]), ch = Math.cos(E.h || 0), sh = Math.sin(E.h || 0);
    moi.forEach((v, i) => {
      const q = prendre(v.id, true); if (!q) return; q.audible = !v.mort; const pan = joueurs > 1 ? (i / (joueurs - 1) - .5) * 1.1 : 0; if (q.neuf) { const V = Math.abs(v.vf || 0), G = q.M.allures; while (q.rapport < G.length - 1 && V > G[q.rapport] * .85) q.rapport++; q.neuf = false; }
      q.maj(v, dt, { g: .54 / Math.sqrt(joueurs), pan, doppler: 1, cockpit: !!E.cockpit, sourd: 1 });
    });
    for (const { v, d } of autres) {
      const q = prendre(v.id, false); if (!q) continue; const dx = (v.x - E.x) / Math.max(d, .5), dy = (v.y - E.y) / Math.max(d, .5), co = Math.cos(v.h), si = Math.sin(v.h), vx = v.vf * co - (v.vl || 0) * si, vy = v.vf * si + (v.vl || 0) * co;
      const s = vx * dx + vy * dy, o = oreille.vx * dx + oreille.vy * dy, dop = borne((343 + o * 1.4) / (343 + s * 1.4), .72, 1.4), droite = dx * sh - dy * ch, devant = dx * ch + dy * sh;
      if (q.neuf) { const V = Math.abs(v.vf || 0), G = q.M.allures; while (q.rapport < G.length - 1 && V > G[q.rapport] * .85) q.rapport++; q.neuf = false; }
      q.maj(v, dt, { g: .5 / (1 + (d / 8) ** 1.35), pan: borne(droite * Math.min(1, d / 5) * .85, -.9, .9), doppler: dop, cockpit: false, sourd: (devant < 0 ? .75 : 1) * (E.cockpit ? .4 : 1) / (1 + d / 60) });
      const p = avant.get(v.id); if (p !== undefined && p > 0 !== devant > 0 && d < 9 && Math.abs(s - o) + Math.hypot(vx - oreille.vx, vy - oreille.vy) > 9 && t - (q.tFrole || -9) > 1) { q.tFrole = t; souffle({ t, f: 1500, f2: 500, q: .7, a: .06, d: .28, v: .13, pan: borne(droite, -.9, .9), dst: N.jeu }); } avant.set(v.id, devant);
      if (v.bump > 3 && d < 45 && t - (q.tBump || -9) > .4) { q.tBump = t; jouerTampon(frapper('chocMoyen' + (Math.random() * 2 | 0)), { t, v: borne(v.bump / 14) * .3 / (1 + d / 10), pan: borne(droite, -.9, .9), dst: N.jeu }); }
    }
    for (const q of voix) if (!vus.has(q)) q.couper(); if (avant.size > 80) avant.clear();

    // pneus, vent, route : ce que vit la voiture du joueur (ou la plus rapide des deux)
    let V = 0, glisse = 0, bump = 0, combo = 0, gl = 0;
    for (const v of moi) { if (v.mort) continue; const a = Math.hypot(v.vf || 0, v.vl || 0), lat = monter(2.2, 11, Math.abs(v.vl || 0)), pat = v.gaz > .8 && a > .4 && a < 10 ? .45 * (1 - a / 10) : v.gaz < -.7 && a > 14 ? .22 : 0; V = Math.max(V, a); const g = Math.max(v.drift || 0, lat, v.hb && a > 8 ? .7 : 0) * monter(3, 13, a); gl = Math.max(gl, g, pat); bump = Math.max(bump, v.bump || 0); combo = Math.max(combo, v.combo || 0); glisse = Math.max(glisse, Math.sign(v.vl || 0) * g); 
      const id = 'pad' + v.id, p = avant.get(id); if (v.pad && !p) jouer('turbo'); avant.set(id, v.pad ? 1 : 0); }
    const c = conduite, u = borne(V / 75), ck = E.cockpit ? 1 : 0, sol = { stade: [1, 0, 0], tokyo: [.62, 0, 1], touge: [1, .12, 0], canyon: [.3, 1, 0] }[hiver() ? 'neige' : th] || [.22, .75, th === 'tokyo' ? .35 : 0]; // sur la neige : moins de crissement, plus de roulement
    viser(c.vent.g, .5 * u ** 1.9 * (ck ? .75 : 1), .08); viser(c.ventF.frequency, (260 + 3400 * u ** 1.5) * (ck ? .45 : 1), .1);
    viser(c.roul.g, .24 * u ** .8 * (th === 'canyon' ? 1.35 : 1) * (ck ? 1.35 : 1), .08); viser(c.roulF.frequency, 260 + 1500 * u, .1); viser(c.roul.s.playbackRate, .7 + .7 * u, .1);
    viser(c.cris.g, .36 * sol[0] * gl ** 1.3 * (ck ? .7 : 1), .045); viser(c.cris.s.playbackRate, .8 + .22 * gl + .22 * u, .06); viser(c.pan.pan, borne(glisse * .25, -.3, .3), .1);
    viser(c.grav.g, sol[1] * (.09 * u + .42 * gl), .05); viser(c.grav.s.playbackRate, .8 + .5 * u, .1); viser(c.gerbe.g, sol[2] * (.12 * u ** 1.3 + .16 * gl), .07); viser(c.racle.g, bump > .02 && V > 2 ? borne(.05 + bump * .03 + u * .16, 0, .3) : 0, bump > .02 ? .015 : .07);
    if (bump > 2.2) jouer('choc', { force: borne(bump / 16) });
    // chaque palier de drift fait monter une note : on a envie de tenir
    const pal = Math.floor(combo / .3); if (pal > palier && pal) { noteI('vibra', gamme(Math.min(4 + pal, 14)), { t, d: .06, v: .1 + Math.min(.1, pal * .012), r: .06, dst: N.jeu }); } palier = pal;
  }

  /* ---------- vie du module ---------- */
  function veiller() { if (!x || cache) return; if (theme && performance.now() - derniere > 350) taire(); }
  // Prépare tout ce qui est long, par petits morceaux, dès le premier geste
  function prechauffer() { const L = [...Object.keys(MOTEURS).flatMap(n => banque(n, true)), ...Object.keys(BOUCLES).map(n => () => boucle(n)), ...Object.keys(FRAPPES).map(n => () => frapper(n))], un = () => { const f = L.shift(); if (f && x) { f(); setTimeout(un, 25); } }; setTimeout(un, 250); }
  function reveiller(ctx) {
    try {
      if (!x) {
        if (ctx && typeof ctx.createGain !== 'function') ctx = null; horsLigne = !!ctx;
        x = ctx || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); O = Music.outils; const file = attente; attente = null;
        N = {}; voix = []; theme = null; amb = conduite = null; avant.clear(); for (const k in dernierSon) delete dernierSon[k];
        const e = gain(1); Music.brancher(x, e, !horsLigne); construire(); e.connect(N.musique); // Music fournit les outils, il faut donc le brancher avant de construire
        if (!horsLigne) { clearInterval(minuterie); minuterie = setInterval(veiller, 200); prechauffer(); }
        if (pause) Son.pause(true); if (file) Music.jouer(file);
      }
      if (!horsLigne && x.state !== 'running' && !cache) x.resume()?.catch?.(() => {});
    } catch (e) { x = null; console.warn('son indisponible', e); }
  }
  let attente = null; // musique demandée avant le premier geste

  return {
    reveiller, image, jouer, volumes,
    volume(quoi, v) { if (!(quoi in volumes) || !Number.isFinite(+v)) return; volumes[quoi] = borne(+v); if (x) appliquer(quoi); },
    musique(nom) { if (!x) { attente = nom; return; } Music.jouer(nom || null); },
    get tension() { return Music.tension; }, set tension(v) { Music.tension = v; },
    pause(oui) { pause = !!oui; if (!x) return; const t = maintenant(); N.pauseF.frequency.cancelScheduledValues(t); N.pauseF.frequency.setTargetAtTime(pause ? 420 : 19000, t, pause ? .06 : .1); N.pauseG.gain.setTargetAtTime(pause ? .6 : 1, t, .08); },
    silence(oui) { cache = !!oui; if (!x) return; appliquer('general', .03); if (horsLigne) return; if (cache) setTimeout(() => cache && x.suspend(), 160); else x.resume()?.catch?.(() => {}); },
    get pret() { return !!x; }, get contexte() { return x; },
    // pour les essais
    oublier() { clearInterval(minuterie); x = null; }, noms: Object.keys(EFFETS), cout: () => { const r = {}, T = (n, f) => { const t = performance.now(); f(); r[n] = Math.round(performance.now() - t); }; for (const n in BOUCLES) T(n, () => boucle(n)); for (const n in FRAPPES) T(n, () => frapper(n)); for (const n in MOTEURS) T(n, () => banque(n)); for (const n in LIEUX) T('lieu ' + n, () => lieu(n)); return r; }, etat: () => voix.filter(v => !v.libre).map(v => ({ id: v.id, regime: Math.round(v.regime), rapport: v.rapport + 1, charge: v.charge, turbo: v.turbo })),
  };
})();
