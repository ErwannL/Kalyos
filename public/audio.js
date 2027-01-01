/* Sons de Ghostline : moteurs, pneus, vent, chocs, ambiances, menus. Tout est calculé, aucun fichier.
   Les calculs longs se font dans un Web Worker qui relit ce même fichier (voir « Atelier ») : la page ne les sent pas.
   S'il est refusé, tout se calcule ici par petits morceaux, comme avant, avec des matières un peu plus simples.
   Pas d'AudioWorklet : la CSP du serveur refuserait un Blob. Chaque moteur est une série de courtes boucles
   (cycles d'allumage simulés à plusieurs régimes, avec et sans charge) lues en phase et fondues selon le régime.

   Son.image({ dt, theme, course, tension, oreille: { x, y, h, cockpit }, objets, voitures: [...] }), à chaque image.
     final : vrai dans la dernière partie de la course (la musique passe au grand final)
     objets : T.objets du circuit (facultatif) : frôlements, et matière du choc selon ce qu'on touche
     voitures, champs de toujours : id, moi (0, ou 1 à 4), x, y, h, vf, vl, gaz (-1..1), hb, pad, bump, mort, drift (0..1), combo
     voitures, nouveaux champs (tous facultatifs) :
       sol    'boue' | 'eau' | rien (la zone c.sol entière est acceptée aussi)
       air    en vol ; vol : durée du vol (s) ; alt : hauteur (m)
       choc   vitesse verticale à la réception (m/s). Comme bump, ne dure qu'un pas de physique :
              game.js doit garder le plus grand depuis l'image précédente (sinon il est estimé d'après la durée du vol)
       pts, mult (1..5), chaine, hold (s avant de perdre la chaîne) : mode drift au score
       fini   course terminée pour cette voiture
   Son.tas(genre, peau, force 0..1, pan -1..1, distance en m) : tas percuté ; distance 0 : la voiture du joueur. Peaux : Son.peaux.
     piste  T, le circuit (facultatif) : tunnels (T.toits), vibreurs (T.K), murs (T.hw). voitures[].idx et .off : c.idx et c.off
   Son.leger(true | false | 'auto') : version téléphone. Son.leger() dit si elle est active. */
const Son = (() => {
  /* x : contexte audio, ou un faux dans le worker */ let x = null, O = null;                       // contexte audio, outils de Music
  let N = {};                                   // noeuds du mixage
  let voix = [], theme = null, amb = null, conduite = null, reactionFoule = 0;
  let minuterie = 0, elan = 0, derniere = 0, acc = 0, pause = false, cache = false, horsLigne = false, prochainEvt = 0, ICI = typeof document === 'undefined' ? '' : document.currentScript?.src || '', suiteXp = 0, tXp = -9, palier = 0, joueurs = 1;
  const volumes = { general: .8, musique: .6, moteurs: .7, effets: .8, menus: .7 };
  const HOLD = .55;                             // temps de grâce d'une chaîne de drift (sim.js)
  const allege = { choix: 'auto', oui: false };
  const usine = typeof document === 'undefined' && typeof importScripts === 'function'; // vrai dans le worker
  const riche = () => usine || horsLigne;       // calcul hors de la page : on peut se permettre plus de voix et des boucles plus longues
  const dernierSon = {}, avant = new Map(), oreille = { x: 0, y: 0, vx: 0, vy: 0, pret: false };
  const TAU = 2 * Math.PI, borne = (v, a = 0, b = 1) => v > a ? v < b ? v : b : a /* une valeur illisible donne a, jamais NaN : un filtre qui en reçoit une se tait pour de bon */;
  const maintenant = () => x.currentTime;
  const monter = (a, b, v) => { const u = borne((v - a) / (b - a)); return u * u * (3 - 2 * u); };

  // Vise une valeur en douceur, sans encombrer le moteur audio quand rien ne bouge
  function viser(p, v, tau = .04) { if (!Number.isFinite(v)) return; const f = p.plafond; v = f ? borne(v, 20, f) : borne(v, Math.max(p.minValue, -1e5), Math.min(p.maxValue, 1e5)); const a = p.vise; if (a !== undefined && Math.abs(a - v) <= Math.abs(a) * .004 + 1e-5) return; p.vise = v; p.setTargetAtTime(v, maintenant(), tau); }
  const gain = (v, dst) => { const g = x.createGain(); g.gain.value = v; if (dst) g.connect(dst); return g; };
  const biquad = (type, f, q, dst, g = 0) => { const b = x.createBiquadFilter(), m = b.frequency.plafond = x.sampleRate * .46; b.type = type; b.frequency.value = Math.min(f, m); b.Q.value = q; b.gain.value = g; if (dst) b.connect(dst); return b; };

  /* ---------- mixage ---------- */
  function construire() {
    const c = maintenant();
    // sortie : compresseur doux, limiteur, puis écrêtage souple qui garantit |s| < 1
    const doux = x.createDynamicsCompressor(), lim = x.createDynamicsCompressor(), clip = x.createWaveShaper();
    doux.threshold.value = -15; doux.knee.value = 12; doux.ratio.value = 1.8; doux.attack.value = .02; doux.release.value = .3;
    // sur téléphone, un seul compresseur : le premier est court-circuité
    lim.threshold.value = -7; lim.knee.value = 3; lim.ratio.value = 16; lim.attack.value = .002; lim.release.value = .09;
    clip.curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = (i / 1024 - 1) * 2, a = Math.abs(v); return Math.sign(v) * (a < .8 ? a : .8 + .17 * Math.tanh((a - .8) / .17)); });
    N.general = gain(0, gain(.8, doux)); doux.connect(lim); const av = gain(.5 * .78, clip); if (allege.oui) { N.general.disconnect(); N.general.connect(gain(1.3, lim)); } lim.connect(av); clip.connect(x.destination); N.av = av; N.clip = clip;
    N.sonde = x.createAnalyser(); N.sonde.fftSize = 256; av.connect(N.sonde); // écoutée par soigner()
    // tout sauf les menus passe par le filtre de pause
    N.pauseG = gain(1, N.general); N.pauseF = biquad('lowpass', 19000, .5, N.pauseG);
    // un haut-parleur de téléphone ne rend rien sous 300 Hz : le moteur y est porté par son médium, la musique et le vent reculent
    N.moteurs = gain(0, allege.oui ? biquad('peaking', 850, .6, N.pauseF, 4) : N.pauseF); N.effets = gain(0, N.pauseF); N.musiqueVol = gain(0, N.pauseF); N.musique = gain(1, allege.oui ? gain(.84, N.musiqueVol) : biquad('peaking', 3000, .7, biquad('highshelf', 5200, .7, N.musiqueVol, -3.5), -2)); // la musique laisse l'aigu aux pneus et aux chocs : moins de fatigue
    N.menus = gain(0, N.general);
    N.revDst = gain(1, N.pauseF); N.rev = gain(1); // envoi vers la réverbération du lieu
    N.moteursRev = gain(.12, N.rev); N.moteurs.connect(N.moteursRev);
    if (allege.oui) N.menusRev = gain(.2, N.rev); else { const rm = x.createConvolver(); rm.normalize = false; rm.buffer = salleMenus(); rm.connect(gain(.55, N.menus)); N.menusRev = gain(.36, rm); }
    N.menusSec = gain(.62, N.menus); N.menusSec.connect(N.menusRev);
    N.jeu = gain(1, N.effets); N.jeuRev = gain(.25, N.rev); N.jeuEnv = gain(1, N.jeuRev); N.effetsVol = N.jeuRev;
    N.ambiance = gain(0, N.effets);
    if (!allege.oui) { // tunnel : parois proches et dures, échos serrés. Branché seulement quand on y roule, voir tunnel()
      N.tunE = gain(.8); N.moteurs.connect(N.tunE); N.effets.connect(N.tunE); N.tunG = gain(0, N.pauseF); N.tun = null; N.tunFin = 0;
    }
    for (const k in volumes) appliquer(k, 0); N.general.gain.setValueAtTime(0, c); N.general.gain.linearRampToValueAtTime(volumes.general, c + .15); lieu('menu');
  }
  function appliquer(k, tau = .05) {
    const n = { general: N.general, musique: N.musiqueVol, moteurs: N.moteurs, effets: N.effets, menus: N.menus }[k], v = volumes[k] * (k === 'general' && cache ? 0 : 1); if (!n) return;
    if (tau) n.gain.setTargetAtTime(v, maintenant(), tau); else n.gain.value = v;
    if (k === 'effets') tau ? N.jeuRev.gain.setTargetAtTime(v * .3, maintenant(), tau) : N.jeuRev.gain.value = v * .3;
  }
  // La réverbération de chaque lieu : tribunes, rues, forêt et parois, canyon et ses échos lointains
  const LIEUX = { menu: [1.2, .4, [], .5], stade: [1.7, .42, [[.09, 9], [.17, 6]], .8], tokyo: [1.3, .3, [[.045, 10], [.08, 8], [.13, 5]], .85], touge: [1.5, .7, [[.36, 4]], .55], canyon: [2.7, .6, [[.29, 13], [.47, 10], [.78, 7], [1.15, 4]], .8], boue: [1.6, .62, [[.11, 5], [.27, 4]], .6] };
  const salleMenus = () => O.cher('menus', () => O.impulsion(1.3, .4, [], .008, 3));
  const salle = nom => nom === 'menus' ? salleMenus() : nom === 'salle' ? Music.salle() : O.cher('lieu' + nom, () => nom === 'tunnel' ? O.reverbDe(1.5, .34, [[.023, 11], [.047, 8], [.072, 6], [.104, 4]], .007, 31) : (([d, s, e]) => O.reverbDe(d, s, allege.oui ? e.filter(q => q[0] < .5) : e, .014, nom.length))(LIEUX[nom]));
  function lieu(nom) {
    if (!LIEUX[nom]) nom = 'menu'; const v = LIEUX[nom][3], c = x.createConvolver(), g = gain(0, N.revDst), t = maintenant(); c.normalize = false; c.buffer = salle(nom); c.connect(g); N.rev.connect(c); g.gain.setTargetAtTime(v, t, .15);
    const a = N.conv; if (a) { a.g.gain.setTargetAtTime(0, t, .15); N.rev.disconnect(a.c); if (!horsLigne) setTimeout(() => a.g.disconnect(), 4000); } N.conv = { c, g };
  }

  // u : 0 à ciel ouvert, 1 au milieu d'un tunnel. La réverbération ne coûte du calcul que pendant la traversée.
  function tunnel(u, t) {
    if (!N.tunE) return; if (u > .01) { N.tunFin = 0; if (!N.tun && demander('l:tunnel')) { const c = N.tun = x.createConvolver(); c.normalize = false; c.buffer = salle('tunnel'); c.connect(N.tunG); N.tunE.connect(c); } } else if (N.tun) { N.tunFin ||= t; if (t - N.tunFin > 2.5) { N.tunE.disconnect(N.tun); N.tun.disconnect(); N.tun = null; } }
    viser(N.tunG.gain, .8 * u, .07);
  }

  /* ---------- moteurs ---------- */
  /* feux : [angle vilebrequin sur 720°, banc 0/1]. allures : vitesse (m/s) au rouge pour chaque rapport.
     bancs : déséquilibre entre les deux bancs (donne la demi-harmonique grave).
     coupure : hachures par seconde au rupteur ; gargouille : petites pétarades en frein moteur (par seconde) ; ring : souffle d'échappement [Hz, force], jamais deux fois pareil ; cogne : claquement diesel ; sifflet du turbo [grave, étendue, force] ; soupir : turbo sans soupape bruyante
     tuyau : longueur d'échappement (m) ; formants [Hz, Q, gain] ; dur : largeur d'impulsion (part de l'écart entre deux allumages) ; sat : saturation */
  const regulier = (n, bancs) => Array.from({ length: n }, (_, i) => [i * 720 / n, bancs[i % bancs.length]]);
  const MOTEURS = {
    // V10 : on l'entend hurler sans vriller l'oreille. Régime ramené à 12 600 tr/min, et un banc plus faible qui rend le grave
    stade: { nom: 'V10 atmosphérique', ralenti: 2900, rouge: 12600, allures: [17, 27, 37, 47, 57, 68, 80], passage: .045, feux: regulier(10, [0, 1]), ecart: .2, tuyau: .78, retour: .55, bancs: .5, formants: [[250, 1.1, 1.5], [520, 1.3, 1.7], [1150, 1.8, .7], [2300, 2, .32]], dur: .4, sat: 2, souffle: .18, aigu: 5600, grave: 80, vol: .84, pets: 5, gravePet: 1.35, gargouille: 0, coupure: 23, ring: [1900, .5], engrenage: .014, cockpit: [3000, 210, 5] },
    tokyo: { nom: '6 en ligne turbo', ralenti: 950, rouge: 8300, allures: [17, 28, 40, 53, 66, 80], passage: .13, feux: regulier(6, [0, 1]), ecart: .12, tuyau: 1.5, retour: .62, formants: [[210, 1.6, 1.2], [560, 2, .9], [1500, 2, .4]], dur: .4, sat: 2.4, souffle: .2, aigu: 5200, grave: 38, vol: 1.03, pets: 5, gravePet: .85, gargouille: 0, coupure: 15, ring: [900, .6], turbo: 1, sifflet: [2300, 4300, .012], engrenage: .008, cockpit: [1500, 125, 7] },
    // 4 cylindres : sec et râpeux, l'admission aboie entre 700 Hz et 2 kHz
    touge: { nom: '4 cylindres 16 soupapes', ralenti: 900, rouge: 8100, allures: [15, 25, 36, 48, 62, 80], passage: .15, feux: regulier(4, [0, 0, 1, 1]), ecart: .24, tuyau: .86, retour: .5, bancs: .2, formants: [[330, 1.6, .55], [820, 1.8, 1.5], [1750, 2.2, 1], [2900, 2.4, .3]], dur: .22, sat: 2.7, souffle: .34, aigu: 5200, grave: 60, vol: 1, pets: 4, gravePet: 1.15, gargouille: 5, coupure: 17, ring: [1300, 1], engrenage: .01, cockpit: [1800, 150, 6] },
    canyon: { nom: 'V8 croisé', ralenti: 720, rouge: 6400, allures: [19, 31, 43, 55, 67, 80], passage: .17, feux: [[0, 0], [90, 1], [180, 1], [270, 0], [360, 1], [450, 0], [540, 0], [630, 1]], ecart: .3, tuyau: 1.9, retour: .66, formants: [[120, 1.4, 1.4], [340, 1.8, 1], [1150, 2, .4]], dur: .42, sat: 3, souffle: .22, aigu: 4300, grave: 28, vol: 1.14, pets: 6, gravePet: .62, gargouille: 9, coupure: 12, ring: [520, .7], engrenage: .006, cockpit: [1200, 95, 7] },
    // 4x4 : gros V8 diesel à deux turbos. Lent, cogneur, il claque à chaque allumage ; la boîte et le pont sifflent plus fort que partout ailleurs
    boue: { nom: 'V8 diesel tout-terrain', ralenti: 560, rouge: 4100, allures: [9, 16.5, 26, 38, 55], passage: .22, feux: [[0, 0], [90, 1], [180, 0], [270, 1], [360, 1], [450, 0], [540, 1], [630, 0]], ecart: .3, tuyau: 2.5, retour: .62, bancs: .3, formants: [[88, 1.3, 1.5], [215, 1.7, 1.3], [520, 2, .8], [1350, 2, .3]], dur: .5, sat: 3.2, souffle: .3, cogne: .95, aigu: 3600, grave: 24, vol: 1.14, pets: 2, gravePet: .5, gargouille: 0, coupure: 9, ring: [420, .9], turbo: .8, sifflet: [1500, 2300, .02], soupir: 1, engrenage: .016, transfert: .012, cockpit: [1300, 85, 6] },
  };
  let NR = 7; // nombre de régimes calculés (5 sur téléphone)
  function rendreCycle(M, regime, charge, graine) {
    const sr = O.sr, K = Math.max(2, Math.round((allege.oui ? .42 : riche() ? .85 : .62) * regime / 120)), n = Math.round(K * 120 / regime * sr), r = O.hasard(graine), bancs = [new Float32Array(n), new Float32Array(n)], coq = M.cogne ? new Float32Array(n) : null;
    const T = n / K, ecart = T / M.feux.length, cyl = M.feux.map(() => [1 + (r() - .5) * M.ecart * 2, (r() - .5) * .05 * ecart]);
    const large = ecart * M.dur * (charge ? 1 : 1.5) + sr * .00022, monteeP = large * (charge ? .16 : .4), porte = Math.round(large * 5);
    for (let k = 0; k < K; k++) M.feux.forEach(([deg, b], c) => {
      const t0 = (k + deg / 720) * T + cyl[c][1] + (r() - .5) * ecart * (charge ? .008 : .024), amp = cyl[c][0] * (1 + (r() - .5) * (charge ? .06 : .2)), i0 = Math.ceil(t0), B = bancs[b]; let nb = 0; if (coq) for (let j = 0; j < .006 * sr; j++) coq[((i0 + j) % n + n) % n] += amp * (r() * 2 - 1) * Math.exp(-j / sr * 900);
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
    const cq = coq && [O.filtre('bande', 1750, 2.2), O.filtre('bande', 2700, 3)], gc = coq ? M.cogne * (charge ? .8 : 1.1) * (1 - .55 * (regime - M.ralenti) / (M.rouge - M.ralenti)) : 0;
    for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { const k = coq ? (cq[0](coq[i]) * 1.6 + cq[1](coq[i]) * .8) * gc : 0, a = sorties[0][i] * g + k, b = sorties[1][i] * g + k; L[i] = lpL(Math.tanh(a * .78 + b * .42 + .08)); R[i] = lpR(Math.tanh(a * .42 + b * .78 + .08)); }
    let m = 0, q = 0; for (let i = 0; i < n; i++) m += L[i] + R[i]; m /= 2 * n; for (let i = 0; i < n; i++) { L[i] -= m; R[i] -= m; q += L[i] * L[i] + R[i] * R[i]; } q = .2 / Math.sqrt(q / 2 / n);
    const buf = x.createBuffer(2, n, sr); buf.getChannelData(0).set(L.map(v => v * q)); buf.getChannelData(1).set(R.map(v => v * q)); return { buf, regime: K * 120 * sr / n };
  }
  // La banque d'un moteur : NR régimes, avec et sans charge. `plan` rend la liste des calculs au lieu de les faire.
  function banque(th, plan) {
    const M = MOTEURS[th], pas = (M.rouge * 1.03 / M.ralenti) ** (1 / (NR - 1)), un = (ch, i) => O.cher(`moteur ${th} ${ch} ${i}`, () => { let q = 0; const buf = O.alleger(() => { const c = rendreCycle(M, M.ralenti * pas ** i, ch, 100 + i * 7 + ch); q = c.regime; return c.buf; }); return { buf, regime: q }; }), I = [...Array(NR).keys()];
    return plan ? [1, 0].flatMap(ch => I.map(i => () => un(ch, i))) : [1, 0].map(ch => I.map(i => un(ch, i)));
  }

  const th0 = th => th === 'stade' || th === 'tokyo' || th === 'touge'; // bitume qui accroche
  class Voix {
    constructor(th, moi) {
      const M = this.M = MOTEURS[th], B = banque(th), t = maintenant() + .02; this.th = th; this.moi = moi; this.id = null; this.libre = true; this.sources = [];
      this.sortie = gain(0, N.moteurs); this.pan = x.createStereoPanner(); this.pan.connect(this.sortie); this.lp = biquad('lowpass', 16000, .6, this.pan); this.caisse = biquad('peaking', M.cockpit[1], 1.1, this.lp); this.bouche = moi && !allege.oui ? biquad('peaking', 500, 1.3, this.caisse) : null; this.entree = gain(1, this.bouche || this.caisse); this.hache = gain(1, this.entree);
      // un seul signal règle la hauteur de toutes les boucles : elles restent en phase
      this.cents = x.createConstantSource(); this.cents.offset.value = 0; this.cents.start(t); this.sources.push(this.cents); this.ref = M.ralenti * 3;
      this.couches = B.map((liste, k) => { if (k && !moi) return null; const g = gain(0, this.hache); return { g, b: liste.filter((_, i) => moi || i % 2 === 0).map(({ buf, regime }) => { const s = x.createBufferSource(), w = gain(0, g); s.buffer = buf; s.loop = true; s.playbackRate.value = this.ref / regime; this.cents.connect(s.detune); s.connect(w); s.start(t); this.sources.push(s); return { w: w.gain, regime }; }) }; });
      this.sig = moi ? 1 : .955 + Math.random() * .09; // deux rivaux au même régime ne battent pas ensemble
      if (moi && !allege.oui) { // souffle d'échappement : un bruit que le moteur lui-même ouvre et ferme. Il ne boucle jamais avec lui.
        const b = this.bruitR = x.createBufferSource(), a = gain(0), f = biquad('bandpass', M.ring[0], .7, this.entree); b.buffer = boucle('bruit'); b.loop = true; b.connect(a); a.connect(this.ringG = gain(0, f)); this.hache.connect(this.ringM = gain(1)); this.ringM.connect(a.gain); b.start(t, Math.random()); this.sources.push(b);
      }
      if (moi) { // chant des engrenages et sifflement du turbo
        this.eng = x.createOscillator(); this.eng.type = 'triangle'; this.engG = gain(0, this.lp); this.eng.connect(this.engG); this.eng.start(t); this.sources.push(this.eng);
        if (M.transfert) { this.tra = x.createOscillator(); this.tra.type = 'triangle'; this.traG = gain(0, this.lp); this.tra.connect(this.traG); this.tra.start(t); this.sources.push(this.tra); }
        if (M.turbo) { this.sif = x.createOscillator(); this.sifG = gain(0, this.pan); this.sif.connect(this.sifG); this.sif.start(t); this.sources.push(this.sif); const b = this.bruitT = x.createBufferSource(); b.buffer = boucle('bruit'); b.loop = true; this.bruitF = biquad('bandpass', 3000, 4, null); this.bruitG = gain(0, this.pan); b.connect(this.bruitF); this.bruitF.connect(this.bruitG); b.start(t); this.sources.push(b); }
      }
      this.raz();
    }
    raz() { Object.assign(this, { rapport: 0, regime: this.M.ralenti, charge: 0, passe: 0, attente: 0, turbo: 0, choc: 0, tChoc: 9, gazAvant: 0, tLimite: 0, pets: 0, force: 0, envol: 0, vie: 0, vie2: 0, souffleV: 0, tenu: 0, garg: 0 }); }
    fermer() { this.sortie.gain.setTargetAtTime(0, maintenant(), .13); const s = this.sources, o = this.sortie; for (const q of s) q.stop(maintenant() + .9); s[s.length - 1].onended = () => o.disconnect(); }
    couper() { viser(this.sortie.gain, 0, .16); this.libre = true; }
    // v : voiture ; p : { g volume, pan, doppler, cockpit, sourd } vus de l'oreille
    maj(v, dt, p) {
      // en vol, plus rien ne retient les roues ; dans la boue elles patinent et le moteur peine
      const sol = v.sol, envol = v.envol || 0; this.force += ((sol ? borne(Math.max(0, v.gaz || 0) * (sol === 'eau' ? .6 : .55 + .45 * (v.patine || 0))) * (1 - envol) : 0) - this.force) * Math.min(1, dt * 7); const F = this.force;
      this.enAir = envol > .1; const M = this.M, t = maintenant(), V = Math.abs(v.vf || 0) * (1 + .16 * (v.drift || 0)), gaz = v.gaz || 0, G = M.allures; let c = Math.max(0, gaz);
      // boîte de vitesses
      this.attente -= dt; this.passe -= dt; const g = this.rapport, dernier = G.length - 1;
      if (this.attente <= 0 && this.passe <= 0 && envol < .3) {
        if (g < dernier && V > G[g] * .955 && gaz > .05) this.changer(g + 1, t);
        else if (g > 0 && V < G[g - 1] * (gaz < -.1 ? .82 : .66)) this.changer(g - 1, t);
      }
      const R = M.rouge, lie = R * V / G[this.rapport]; let cible = lie;
      if (this.rapport === 0) { const lance = M.ralenti + c * (R * .62 - M.ralenti), emb = borne(1 - V / (G[0] * .6)); cible = Math.max(lie, M.ralenti + (lance - M.ralenti) * (emb ** .6)); if (V < .6 && c > .05) cible = M.ralenti + c * (R * 1.02 - M.ralenti); }
      if (v.depart !== undefined) cible = v.noie ? M.ralenti * (.55 + .5 * Math.abs(Math.sin(t * 11))) : M.ralenti + (v.depart - .12) / .88 * (R * 1.01 - M.ralenti); // burn-out : le moteur suit la jauge
      if (v.hb && c > .1) cible = Math.max(cible, R * .8); if (v.pad) cible *= 1.05;
      if (F > .02) cible = Math.max(cible * (1 + .2 * F), R * (.34 + .3 * F)) * (1 + F * (.045 * Math.sin(t * 9.1) + .035 * Math.sin(t * 5.3 + 1)));
      if (envol > .05) cible += ((c > .1 ? R * 1.02 : M.ralenti * 1.6) - cible) * envol * (c > .1 ? .9 : .4);
      cible = Math.max(M.ralenti, cible); if (this.passe > 0 && this.monte) { c = 0; }
      const vite = v.depart !== undefined ? .035 : V < .6 && this.rapport === 0 ? (cible > this.regime ? .16   : .3) : envol > .05 ? .13 : .04; this.regime += (cible - this.regime) * (1 - Math.exp(-dt / vite));
      // rupteur : l'allumage est coupé puis rendu, à un rythme propre à chaque moteur
      const hache = this.regime > R * .995 && (this.rapport < dernier || V < 1 || envol > .3); this.tLimite -= dt;
      if (hache && this.moi && this.tLimite <= 0) { const T = 1 / M.coupure, q = this.hache.gain; this.tLimite = T * (.92 + Math.random() * .16); if (t > (this.tHache || 0)) { q.setTargetAtTime(.16, t, .004); q.setTargetAtTime(1, t + T * .42, .006); this.tHache = t + T * .5; } if (Math.random() < .45) this.petard(t + T * .4, .3 + .3 * Math.random()); } if (hache) { this.regime *= .996; this.charge = Math.min(this.charge, .85); } this.regime = Math.min(this.regime, R * (hache ? 1.005 : 1.02));
      this.tChoc += dt; const osc = this.choc * Math.exp(-this.tChoc * 9) * Math.sin(this.tChoc * 48);
      this.charge += (c - this.charge) * (1 - Math.exp(-dt / (c > this.charge ? .03 : .045)));
      const n = borne((this.regime - M.ralenti) / (R - M.ralenti)), tremble = n < .02 ? Math.sin(t * 13) * .01 + Math.sin(t * 7.3) * .008 : 0;
      // un moteur n'est jamais parfaitement régulier : trois hasards lissés, sur la hauteur, la force et le souffle
      // (retour vers zéro en exponentielle : écrit « -= vie2 * dt * 26 », il s'emballait sous 13 images par seconde et rendait la hauteur infinie)
      this.vie = this.vie * Math.exp(-dt * 5) + (Math.random() - .5) * Math.sqrt(dt) * 2.2; this.vie2 = this.vie2 * Math.exp(-dt * 26) + (Math.random() - .5) * Math.sqrt(Math.min(dt, .04)) * 5; const regime = this.regime * (1 + osc + tremble + this.vie * .006 + this.vie2 * .003), son = regime * p.doppler * this.sig;
      // même rapport, plein gaz, longtemps : l'oreille s'habitue, le moteur recule un peu et laisse la musique passer
      this.tenu = c > .7 && this.passe <= 0 && v.depart === undefined && n > .6 ? this.tenu + dt : Math.max(0, this.tenu - dt * 6); const recul = 1 - .24 * monter(1.6, 7, this.tenu);
      viser(this.cents.offset, borne(1200 * Math.log2(son / this.ref), -6000, 6000), allege.oui ? .022 : .012);
      const L = this.couches[0].b, pos = Math.log(regime / L[0].regime) / Math.log(L[1].regime / L[0].regime);
      const ch = this.charge, wc = this.moi ? Math.sqrt(ch) : .45 + .55 * ch, wd = Math.sqrt(1 - ch) * .75; viser(this.couches[0].g.gain, wc, .015); if (this.couches[1]) viser(this.couches[1].g.gain, wd, .02);
      for (const C of this.couches) if (C) C.b.forEach((b, i) => { const d = Math.abs((i === 0 && pos < 0 || i === L.length - 1 && pos > L.length - 1) ? 0 : pos - i); viser(b.w, d >= 1 ? 0 : Math.cos(d * Math.PI / 2) ** 1.4, .015); });
      const niveau = (.62 + .38 * n) * (.62 + .38 * ch) * (1 + .22 * F) * (1 + this.vie * .05 + this.vie2 * .07) * recul * (v.depart !== undefined ? .8 : 1) * M.vol * p.g * (v.mort ? 0 : 1); if (this.ringG) viser(this.ringG.gain, M.ring[1] * (1.1 + 1.5 * ch) * (1 + this.vie2 * .3), .03); viser(this.sortie.gain, niveau, .03); viser(this.pan.pan, p.pan, .05);
      viser(this.lp.frequency, (sol === 'eau' ? .55 : 1) * (p.cockpit ? M.cockpit[0] * (.75 + .5 * ch) : p.sourd * (this.moi ? 5000 + 11000 * ch : 9000)), .05); viser(this.caisse.gain, (p.cockpit ? M.cockpit[2] : 0) + 4 * F, .1);
      // l'admission s'ouvre avec les gaz : sa résonance monte avec le régime, le moteur passe du « o » au « a »
      if (this.bouche) { viser(this.bouche.frequency, M.formants[1][0] * (.75 + 1.7 * n), .03); viser(this.bouche.gain, -2 + 7.5 * ch * (.45 + .55 * n), .04); }
      if (this.moi) {
        if (M.transfert) { viser(this.eng.frequency, regime * .31, .02); viser(this.tra.frequency, 120 + V * 27 * (1 + .3 * F), .03); viser(this.traG.gain, M.transfert * (p.cockpit ? 2.2 : 1) * borne(V / 18) * (gaz < 0 ? 1.3 : .8) * (1 - .6 * envol), .06); } else viser(this.eng.frequency, 180 + V * 34 + this.rapport * 60, .02); viser(this.engG.gain, M.engrenage * (p.cockpit ? 2.6 : 1) * borne(V / 30) * (.5 + .5 * Math.abs(gaz)), .05);
        if (M.turbo) {
          const pr = c * monter(.12, .55, n); this.turbo += (pr - this.turbo) * (1 - Math.exp(-dt / (pr > this.turbo ? .38 : .12)));
          const T = this.turbo, S = M.sifflet; viser(this.sif.frequency, S[0] + S[1] * T + 500 * n, .03); viser(this.sifG.gain, S[2] * T * T * (1 - .45 * T) * (p.cockpit ? .7 : 1.1) * (.7 + .3 * recul), .03); viser(this.bruitF.frequency, 1800 + 4200 * T, .04); viser(this.bruitG.gain, .075 * T * T * recul, .03);
          if (this.gazAvant > .5 && gaz < .3 && T > .35) this.soupape(t, T);
        }
        // lâcher de gaz à haut régime : pétarades dans l'échappement
        if (this.gazAvant > .5 && gaz < .2 && n > .42) this.pets = Math.round(M.pets * (.6 + n)); 
        if (M.gargouille && c < .1 && n > .22 && V > 6 && v.depart === undefined && this.pets <= 0 && Math.random() < dt * M.gargouille * (.4 + n)) this.petard(t + Math.random() * .015, .1 + .16 * Math.random() * n);
        if (this.pets > 0 && Math.random() < dt * 13) { this.pets--; this.petard(t + Math.random() * .02, .25 + .5 * Math.random() * n); }
        this.gazAvant = this.gazAvant + (gaz - this.gazAvant) * Math.min(1, dt * 14); if (gaz > .5) { this.pets = 0; this.gazAvant = gaz; } if (gaz < .2) this.gazAvant = Math.min(this.gazAvant, .49);
      }
    }
    changer(g, t) {
      const M = this.M; this.monte = g > this.rapport; this.rapport = g; this.passe = this.monte ? M.passage : M.passage * .7; this.attente = this.monte ? .28 : .16; this.choc = this.monte ? .035 : .05; this.tChoc = -this.passe * .5;
      if (!this.moi || !this.audible) return; const n = borne((this.regime - M.ralenti) / (M.rouge - M.ralenti));
      jouerTampon(frapper('levier'), { t, v: .1, taux: M.passage < .1 ? 1.5 : 1 + Math.random() * .1, dst: this.pan });
      if (this.monte && n > .6 && this.charge > .6) { this.petard(t + M.passage * .5, .5 + .35 * Math.random()); if (M.turbo && this.turbo > .4) this.soupape(t, this.turbo * .7); if (g <= 2 && !this.enAir && !hiver() && th0(this.th)) jouerTampon(frapper('couine'), { t: t + M.passage, v: .1 + .06 * Math.random(), taux: .85 + Math.random() * .25, dst: this.pan }); } // la motricité lâche un instant sur les premiers rapports
    }
    petard(t, v) { if (this.audible) jouerTampon(frapper('petard' + (Math.random() * 4 | 0)), { t, v: v * .5, taux: this.M.gravePet * (.85 + Math.random() * .35), dst: this.entree }); }
    soupape(t, f) { if (t - (this.tSoup || -9) < .22) return; this.tSoup = t; const s = this.M.soupir; if (this.audible) jouerTampon(frapper(f > .75 && !s ? 'soupapeLongue' : 'soupape'), { t, v: (s ? .09 : .15) * f, taux: (s ? .55 : .85) + Math.random() * .14, dst: this.pan }); this.turbo *= .3; }
  }

  /* ---------- petites matières sonores ---------- */
  // Boucle de bruit sans couture : la queue est fondue dans le début
  function enBoucle(duree, voies, f, crete = .8) { if (allege.oui) { duree = Math.max(1.6, duree * .6); if (voies === 2) voies = 1; } // voies : 2, ou [0, 1] pour deux calculs séparés
    const sr = O.sr, n = Math.round(duree * sr), k = Math.round(.25 * sr);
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
      const r = O.hasard(40 + c), l1 = lente(r, 60, 3), l2 = lente(r, 47, 3), am = lente(r, 90, 3), b = O.filtre('bande', 1500, 1.2), h = O.filtre('haut', 420), res = O.filtre('cloche', 1150, 2, 8), sr = O.sr; let p = 0, q = 0, n = 0;
      return t => { n += ((r() * 2 - 1) - n) * .08; p = (p + (690 + 170 * l1(t) + n * 420) / sr) % 1; q = (q + (1010 + 230 * l2(t) + n * 600) / sr) % 1; return h(res((O.scie(p, .015) * .5 + O.scie(q, .022) * .33) * (.45 + .55 * am(t)) + b(r() * 2 - 1) * .9)); };
    }),
    gravier: () => enBoucle(3, 2, c => { const r = O.hasard(50 + c), b = O.filtre('bande', 900, .6), b2 = O.filtre('bande', 2700, .8); let e = 0, s = 0, g = 0; return () => { if (r() < .012) e = Math.max(e, r()); if (r() < .0012) s = .5 + r(); e *= .994; s *= .9985; g += ((r() * 2 - 1) - g) * .05; const n = r() * 2 - 1; return b(n) * (.25 + e) + b2(n) * e * .9 + g * .9 + b2(n) * s * .5; }; }),
    gerbe: () => enBoucle(2, 2, c => { const r = O.hasard(60 + c), h = O.filtre('haut', 1700, .6), l = O.filtre('bas', 8200); let e = .5; return () => { e += (r() - e) * .002; return l(h(r() * 2 - 1)) * (.5 + e); }; }),
    roulement: () => enBoucle(2.5, 2, c => { const r = O.hasard(70 + c), l = O.filtre('bas', 260, .9), b = O.filtre('bande', 720, .7); return () => { const n = r() * 2 - 1; return l(n) * 1.6 + b(n) * .28; }; }),
    vent: () => enBoucle(4, 2, c => { const r = O.hasard(80 + c), u = lente(r, 11, 4); let a = 0, b = 0; return t => { const n = r() * 2 - 1; a += (n - a) * .3; b += (n - b) * .03; return (a * .5 + b * 1.6) * (.7 + .5 * u(t)); }; }),
    racle: () => enBoucle(2, 2, c => { const r = O.hasard(90 + c), A = [[420, 5, 1], [1900, 9, 1], [3350, 14, .8], [5100, 12, .4]].map(([f, q, g]) => [O.filtre('bande', f, q), g]), u = lente(r, 50, 2); return t => { const n = (r() * 2 - 1) * (r() < .3 ? 2.2 : .6) * (.35 + u(t)); let s = 0; for (const [f, g] of A) s += f(n) * g; return Math.tanh(s * 2.5); }; }),
    foule: () => enBoucle(5, 2, c => { const r = O.hasard(110 + c), B = [260, 430, 640, 900, 1350, 2100, 2900].map((f, k) => [O.filtre('bande', f, 2.4), lente(r, 22 + k * 3, 5), lente(r, 8 + k, 5), [1, 1.3, 1.2, .9, .55, .3, .14][k]]); return t => { let s = 0; const n = r() * 2 - 1; for (const [f, a, b, g] of B) s += f(n) * g * (.3 + .8 * a(t) * a(t) + .5 * b(t)); return s; }; }),
    pluie: () => enBoucle(4, 2, c => { const r = O.hasard(130 + c), h = O.filtre('haut', 1400, .5), l = O.filtre('bas', 7600, .6), g = []; let bas = 0; const sr = O.sr; return () => { const n = r() * 2 - 1; if (r() < .0016) g.push([1300 + r() * 3800, 0, .12 + .4 * r() * r()]); let s = l(h(n)) * .3; bas += (n - bas) * .02; for (let k = g.length - 1; k >= 0; k--) { const q = g[k]; s += Math.sin(q[1]) * q[2]; q[1] += TAU * q[0] / sr; q[2] *= .992; if (q[2] < .003) g.splice(k, 1); } return s + bas * .35; }; }),
    ville: () => enBoucle(5, 2, c => { const r = O.hasard(140 + c), l = O.filtre('bas', 170, .8), b = O.filtre('bande', 420, .8), u = lente(r, 8, 5); return t => { const n = r() * 2 - 1; return l(n) * (1 + u(t)) + b(n) * .22 * (.5 + u(t)) + .012 * Math.sin(TAU * 100 * t) + .006 * Math.sin(TAU * 300 * t); }; }),
    // trois espèces d'insectes, chacune à sa place
    grillons: () => enBoucle(6, [0, 1], c => { const r = O.hasard(150), I = [[4350, 1.5, 3, .035, .8, .2], [4870, 2, 4, .026, .5, .85], [3650, .5, 9, .05, .5, .55], [5300, 1, 14, .018, .22, .1]].map(q => [...q, r()]); let br = 0; const rr = O.hasard(151 + c); return t => { let s = 0; for (const [f, par, imp, long, v, pan, ph] of I) { const u = ((t * par + ph) % 1) / par, k = Math.floor(u / long), w = u - k * long; if (k < imp && w < long * .62) s += Math.sin(TAU * f * t) * Math.sin(Math.PI * w / long / .62) ** 2 * v * (c ? pan : 1 - pan) * (.5 + .5 * Math.min(1, k / 2)); } br += ((rr() * 2 - 1) - br) * .04; return s * .5 + br * .3; }; }),
    desert: () => enBoucle(8, 2, c => { const r = O.hasard(160 + c), u = lente(r, 9, 8), v = lente(r, 7, 8); let a = 0, b = 0, y1 = 0, y2 = 0; const sr = O.sr; return t => { const n = r() * 2 - 1; a += (n - a) * (.02 + .1 * u(t) * u(t)); const w = 2 * Math.sin(Math.PI * (380 + 420 * v(t)) / sr); y1 += w * y2; const h = n - y1 - .06 * y2; y2 += w * h; b = y2; return a * (.5 + 1.2 * u(t)) + b * .05 * u(t) ** 2; }; }),
  };
  // Bulles et gouttes : petits sinus qui montent en s'éteignant. parSec par seconde, monte en Hz/s
  function bulles(r, parSec, f0, f1, monte, vite) {
    const G = [], sr = O.sr; return () => { if (r() < parSec / sr) G.push([f0 + (f1 - f0) * r() * r(), 0, .25 + .75 * r()]); let s = 0; for (let k = G.length - 1; k >= 0; k--) { const q = G[k]; s += Math.sin(q[1]) * q[2]; q[1] += TAU * q[0] / sr; q[0] += monte / sr; q[2] *= 1 - vite / sr; if (q[2] < .004) G.splice(k, 1); } return s; };
  }
  // Paquets de bruit très courts et irréguliers (projections, gravillons)
  function crepite(r, parSec, vite) { let e = 0; const sr = O.sr; return () => { if (r() < parSec / sr) e = Math.max(e, .2 + .8 * r() * r()); e *= 1 - vite / sr; return e; }; }
  Object.assign(BOUCLES, {
    // neige : la croûte se tasse par petits paquets sourds, avec un couinement froid par moments
    neige: () => enBoucle(4, 2, c => { const r = O.hasard(380 + c), l = O.filtre('bas', 1500, .7), a = O.filtre('bande', 380, .9), b = O.filtre('bande', 1150, 2.4), k = crepite(r, 75, 95), q = crepite(r, 22, 32), u = lente(r, 26, 4); return t => { const n = r() * 2 - 1; return l(a(n) * (.5 + 2.4 * q()) + b(n) * k() * (.5 + 1.1 * u(t))); }; }),
    // boue : la gomme se décolle en claquant, la vase se referme derrière
    succion: () => enBoucle(4, 2, c => { const r = O.hasard(300 + c), b = bulles(r, 26, 85, 330, 900, 26), l = O.filtre('bas', 420, 1.1), m = O.filtre('bande', 760, 1.4), u = lente(r, 34, 4), k = crepite(r, 17, 42); return t => { const n = r() * 2 - 1; return b() * .5 + l(n) * (.5 + 1.1 * u(t)) + m(n) * k() * 2.6; }; }),
    eclabousse: () => enBoucle(3, 2, c => { const r = O.hasard(310 + c), a = O.filtre('bande', 950, .8), b = O.filtre('bande', 2600, .9), k = crepite(r, 60, 75), q = crepite(r, 24, 26), l = O.filtre('bas', 5200); return () => { const n = r() * 2 - 1; return l(a(n) * (.12 + 2 * q()) + b(n) * k() * 1.5); }; }),
    gue: () => enBoucle(3, 2, c => { const r = O.hasard(320 + c), l = O.filtre('bas', 3800, .6), b = O.filtre('bande', 480, .8), g = bulles(r, 45, 320, 1500, 1800, 38), u = lente(r, 26, 3); let a = 0; return t => { const n = r() * 2 - 1; a += (n - a) * .22; return l(n) * .55 * (.6 + .6 * u(t)) + a * .5 + b(n) * (.5 + .8 * u(t)) + g() * .22; }; }),
    // cailloux projetés sous le plancher : tôle qui résonne
    caillasse: () => enBoucle(4, 2, c => { const r = O.hasard(330 + c), k = crepite(r, 13, 420), A = [[185, 9, 2.4], [290, 11, 1.8], [640, 9, 1.2], [1750, 8, 1], [3300, 9, .7]].map(([f, q, g]) => [O.filtre('bande', f * (1 + c * .07), q), g]); return () => { const n = (r() * 2 - 1) * k(); let s = n * .25; for (const [f, g] of A) s += f(n) * g; return s; }; }),
    // crampons sur le dur : une suite de pavés presque réguliers, un tour de roue par boucle
    crampons: () => {
      const r = O.hasard(340), sr = O.sr, P = 44, n = Math.round(.55 * sr), a = new Float32Array(n), K = Array.from({ length: P }, () => [.7 + r() * .6, (r() - .5) * .16]), l = O.filtre('bas', 900, .8), b = O.filtre('bande', 330, 1.1);
      for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { const u = i / n * P, k = u | 0, [v, d] = K[k], w = u - k - .3 - d, e = w > 0 ? v * Math.exp(-w * 7) : 0, s = e * (1 + .5 * (r() * 2 - 1)); a[i] = l(s) + b(s) * 1.6; } let m = 0; for (const v of a) m += v / n; for (let i = 0; i < n; i++) a[i] -= m; return O.tampon(O.fondreBoucle(a), .8);
    },
    // longue glisse : la gomme gronde et broute au lieu de hurler
    gomme: () => enBoucle(5, 2, c => { const r = O.hasard(350 + c), a = O.filtre('bande', 300, 1.6), b = O.filtre('bande', 740, 2.2), d = O.filtre('bande', 1900, .8), u = lente(r, 31, 5), v = lente(r, 13, 5), sr = O.sr; let p = 0, e = 0; return t => { p += (31 + 13 * v(t)) / sr; if (p >= 1) { p -= 1; e = .6 + .8 * r(); } e *= 1 - 34 / sr; const n = r() * 2 - 1; return a(n) * (.7 + 1.5 * e) + b(n) * (.25 + 1.1 * e * u(t)) + d(n) * .22 * (.4 + u(t)); }; }),
    // forêt : le vent passe d'un arbre à l'autre, il goutte partout
    foret: () => enBoucle(9, 2, c => { const r = O.hasard(360 + c), a = O.filtre('bande', 1100, .6), b = O.filtre('haut', 3000, .6), u = lente(r, 9, 9), v = lente(r, 14, 9), g = bulles(r, 1.6, 900, 2400, -2600, 34), p = bulles(r, 3, 1900, 4200, 3000, 90); let k = 0; return t => { const n = r() * 2 - 1, w = .25 + u(t) * u(t) * 1.3; k += (n - k) * .02; return a(n) * .8 * w + b(n) * .3 * w * (.4 + v(t)) + k * .5 + g() * .2 + p() * .1; }; }),
    torrent: () => enBoucle(5, 2, c => { const r = O.hasard(370 + c), a = O.filtre('bande', 620, .7), b = O.filtre('bande', 1900, .7), g = bulles(r, 60, 380, 1300, 900, 46), u = lente(r, 40, 5); return t => { const n = r() * 2 - 1; return a(n) * .8 + b(n) * .35 * (.5 + u(t)) + g() * .2; }; }),
  });
  const tourne = (duree, f) => { const n = Math.round(duree * O.sr), a = new Float32Array(n), g = f(n); for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) a[i] = g(i / n, i); let m = 0; for (const v of a) m += v / n; for (let i = 0; i < n; i++) a[i] -= m; return O.tampon(O.fondreBoucle(a), .8); };
  Object.assign(BOUCLES, {
    // vibreur : trois dents par mètre, la jante et la caisse répondent. Une boucle = 16 m, soit 48 dents
    vibreur: () => tourne(1, () => { const r = O.hasard(600), P = 48, K = Array.from({ length: P }, () => .75 + r() * .5), a = O.filtre('bande', 95, 1.6), b = O.filtre('bande', 240, 2.2), c = O.filtre('bande', 780, 1.6), l = O.filtre('bas', 2600, .7); return u => { const k = u * P | 0, w = u * P - k, e = K[k] * Math.exp(-w * 6) * (1 + .7 * (r() * 2 - 1)); return Math.tanh(1.4 * l(a(e) * 2.4 + b(e) * 1.8 + c(e) * 1.1)); }; }),
    // murs et poteaux qui défilent tout près : l'air claque sur chacun. Une boucle = 16 passages
    bord: () => tourne(2, () => { const r = O.hasard(610), P = 16, K = Array.from({ length: P }, () => [.55 + r() * .75, .35 + r() * .3]), a = O.filtre('bande', 620, .6), b = O.filtre('bande', 2100, .7); return u => { const k = u * P | 0, w = u * P - k, [v, d] = K[k], e = .16 + v * Math.exp(-(((w - d) / .13) ** 2)), n = r() * 2 - 1; return a(n) * e * 1.3 + b(n) * e * e * .8; }; }),
    // plaquettes : la garniture frotte, le disque chante par moments
    plaquettes: () => enBoucle(4, 2, c => { const r = O.hasard(620 + c), a = O.filtre('bande', 2900, .8), b = O.filtre('bande', 900, .8), u = lente(r, 18, 4), v = lente(r, 11, 4), w = lente(r, 40, 4), sr = O.sr; let p = 0, q = 0; return t => { const n = r() * 2 - 1, s = Math.max(0, u(t) - .52) * 2; p += TAU * (2240 + 60 * w(t)) / sr; q += TAU * (3610 + 90 * v(t)) / sr; return a(n) * .5 + b(n) * .5 * (.6 + .5 * w(t)) + s * s * (.34 * Math.sin(p + .5 * Math.sin(q * .5)) + .16 * Math.sin(q)); }; }),
    // pluie sur la tôle du toit, entendue de l'intérieur
    pluieToit: () => enBoucle(4, 2, c => { const r = O.hasard(630 + c), A = [[310, 7, 1.4], [720, 8, 1.1], [1650, 6, .7]].map(([f, q, g]) => [O.filtre('bande', f * (1 + .06 * c), q), g]), k = crepite(r, 95, 520), l = O.filtre('bas', 1500, .7); return () => { const n = r() * 2 - 1, e = n * k(); let s = l(n) * .07 + e * .25; for (const [f, g] of A) s += f(e) * g; return s; }; }),
    // gradins tout proches : on distingue des voix, des mains, un sifflet
    gradins: () => enBoucle(7, 2, c => {
      const r = O.hasard(640 + c), sr = O.sr, F = [[480, 4, 1], [820, 5, 1], [1300, 5, .7], [2600, 6, .3]].map(([f, q, g]) => [O.filtre('bande', f, q), g]), G = Array.from({ length: riche() ? 16 : 6 }, () => ({ f: 130 * 2 ** (r() * 1.3), p: r(), e: 0, but: 0, d: 0, v: .4 + .6 * r() })), k = crepite(r, 26, 95), h = O.filtre('bande', 1500, .8), B = O.filtre('bande', 700, .7), u = lente(r, 20, 7); let sif = 0, ps = 0;
      return () => { let s = 0; for (const g of G) { if (--g.d < 0) { g.d = (.12 + .5 * r()) * sr; g.but = r() < .5 ? g.v : 0; g.h = g.f * (.9 + .5 * r()); } g.e += (g.but - g.e) * .0009; g.p += (g.h || g.f) / sr; if (g.p >= 1) g.p -= 1; s += (2 * g.p - 1) * g.e; } if (r() < .32 / sr) sif = 1; sif *= 1 - 3.2 / sr; ps += TAU * (2300 + 900 * Math.sin(Math.PI * (1 - sif))) / sr; const n = r() * 2 - 1, q = s * .33 + n * .5; let o = 0; for (const [f, g] of F) o += f(q) * g; return o + B(n) * .5 + h(n) * k() * .8 + .035 * Math.sin(ps) * (sif > .3 ? 1 : sif / .3); };
    }),
    // garage : ventilation, néon, compresseur au fond
    atelier: () => enBoucle(8, 2, c => { const r = O.hasard(650 + c), l = O.filtre('bas', 240, .8), b = O.filtre('bande', 1100, .6), u = lente(r, 9, 8); let ph = 0; return t => { const n = r() * 2 - 1, z = t > 3 && t < 6 ? Math.sin(Math.PI * (t - 3) / 3) ** .4 : 0; ph += 27.5 / O.sr; return l(n) * (1.1 + .4 * u(t)) + b(n) * .12 + .05 * Math.sin(TAU * 50 * t) + .014 * Math.sin(TAU * 200 * t) + z * .16 * Math.sin(TAU * ph + 1.5 * Math.sin(TAU * ph * 2)); }; }),
  });
  for (const n in BOUCLES) { const f = BOUCLES[n]; BOUCLES[n] = () => O.alleger(f); }
  const boucle = nom => O.cher('b:' + nom, BOUCLES[nom]);
  // corps métallique frappé : modes inharmoniques, coup sourd, tôle froissée, débris
  function choc(graine, f, long, lourd, debris) {
    const r = O.hasard(graine), modes = Array.from({ length: 14 }, (_, i) => [f * (1 + i * .73 + r() * .5), r() * .8 / (1 + i * .16), (5 + i * 1.6) / long, r() * 6]), a = Float32Array.from(O.partiels(69, long * 2.2, modes.map(([q, v, d, p]) => [q / 440, v, d, p]), .0006)), b = O.filtre('bande', 1300, .5), h = O.filtre('haut', 2600), sr = O.sr; let ph = 0; const G = Array.from({ length: debris }, () => [.05 + r() * long * 1.5, .2 + r() * .5]);
    for (let i = 0; i < a.length; i++) { const t = i / sr, n = r() * 2 - 1; ph += (48 + 110 * Math.exp(-t * 26)) / sr; let e = 0; for (const [d, v] of G) if (t > d && t < d + .06) e += v * Math.exp(-(t - d) * 120); a[i] = Math.tanh(a[i] * .32 + lourd * 1.5 * Math.sin(TAU * ph) * Math.exp(-t * 11) + b(n) * 2.2 * Math.exp(-t * 20 / long) + h(n) * (.5 * Math.exp(-t * 45) + e * .6)); }
    return O.tampon(O.finir(a));
  }
  const petard = k => { const r = O.hasard(200 + k), l = O.filtre('bande', 420 + k * 130, .9), h = O.filtre('bande', 1800 + k * 300, .8); let ph = 0; return O.tampon(O.finir(O.calcul(.24, t => { const n = r() * 2 - 1; ph += (75 + 190 * Math.exp(-t * 70)) / O.sr; return Math.tanh(3.2 * (l(n) * 1.6 * Math.exp(-t * 26) + h(n) * Math.exp(-t * 60) + .8 * Math.sin(TAU * ph) * Math.exp(-t * 24))); }))); };
  const soupape = (d, batt) => { const r = O.hasard(220 + batt), h = O.filtre('bande', 3400, .7), h2 = O.filtre('haut', 1500); return O.tampon(O.finir(O.calcul(d, t => h2(h(r() * 2 - 1)) * Math.min(1, t / .008) * Math.exp(-t * 3.4 / d) * (batt ? .35 + .65 * Math.max(0, Math.sin(TAU * (batt * t - 9 * t * t))) ** .6 : 1)))); };
  const FRAPPES = {
    petard0: () => petard(0), petard1: () => petard(1), petard2: () => petard(2), petard3: () => petard(3), soupape: () => soupape(.42, 0), soupapeLongue: () => soupape(.62, 21),
    levier: () => { const r = O.hasard(230), b = O.filtre('bande', 1900, 1.4); return O.tampon(O.finir(O.calcul(.12, t => b(r() * 2 - 1) * (Math.exp(-t * 130) + (t > .035 ? .8 * Math.exp(-(t - .035) * 90) : 0)) * 2 + .5 * Math.sin(TAU * 150 * t) * Math.exp(-t * 50)))); },
    chocLeger0: () => choc(1, 420, .16, .35, 0), chocLeger1: () => choc(2, 520, .14, .3, 1), chocMoyen0: () => choc(3, 260, .34, .8, 4), chocMoyen1: () => choc(4, 310, .3, .7, 3), chocLourd0: () => choc(5, 150, .6, 1.3, 10), chocLourd1: () => choc(6, 175, .55, 1.2, 12),
    // clameur : une trentaine de gorges sur la voyelle « a », qui montent puis retombent
    clameur: () => {
      const r = O.hasard(240), sr = O.sr, n = Math.round(3 * sr); return O.tampon((allege.oui ? [0] : [0, 1]).map(() => {
        const a = new Float32Array(n), F = [[760, 5, 1], [1250, 6, .8], [2650, 7, .3]].map(([f, q, g]) => [O.filtre('bande', f, q), g]);
        for (let v = 0; v < (riche() ? 30 : 12); v++) { const f = 170 * 2 ** (r() * 1.35), t0 = r() * .35, fin = 1.6 + r() * 1.6, vb = 4 + r() * 3, am = .5 + r() * .5; let p = r(); for (let i = Math.round(t0 * sr); i < Math.min(n, fin * sr); i++) { const u = (i / sr - t0) / (fin - t0), d = f * (.82 + .3 * Math.min(1, u * 4) - .22 * u + .012 * Math.sin(TAU * vb * i / sr)) / sr; p += d; if (p >= 1) p -= 1; a[i] += (2 * p - 1) * am * Math.min(1, u * 9) * (1 - u) ** .7; } }
        for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t * 5) * Math.exp(-t * .9), s = a[i] * .5 + (r() * 2 - 1) * 2.6 * e; let o = 0; for (const [f, g] of F) o += f(s) * g; a[i] = o; } return O.finir(a);
      }));
    },
    applaudir: () => { const r = O.hasard(250), sr = O.sr, n = 3 * sr; return O.tampon([0, 1].map(() => { const a = new Float32Array(n), h = O.filtre('bande', 1500, .7); let e = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (r() < .0045 * Math.min(1, t * 3)) e = Math.max(e, .4 + r() * .6); e *= .9955; a[i] = h(r() * 2 - 1) * e * Math.exp(-t * .75); } return O.finir(a); })); },
    explosion: () => { const r = O.hasard(260), l = O.filtre('bas', 900), b = O.filtre('haut', 2600); let k = 0, ph = 0; return O.tampon(O.finir(O.calcul(2.4, t => { const n = r() * 2 - 1; k += (n - k) * (.35 * Math.exp(-t * 5) + .015); ph += (38 + 60 * Math.exp(-t * 12)) / O.sr; return Math.tanh(1.8 * (l(k) * Math.exp(-t * 2.6) * 2 + .9 * Math.sin(TAU * ph) * Math.exp(-t * 4))) + (t > .25 && r() < .0032 * Math.exp(-(t - .25) * 1.6) ? b((r() - .5) * 26) : b(0)); }))); },
    scintille: () => { const r = O.hasard(270), sr = O.sr, n = Math.round(1.6 * sr), L = new Float32Array(n), R = new Float32Array(n); for (let k = 0; k < 46; k++) { const i0 = Math.round(r() ** 1.4 * 1.1 * sr), w = TAU * (3200 + r() * 6200) / sr, p = r(), v = .3 + r() * .7; for (let i = 0; i < 9000 && i0 + i < n; i++) { const s = Math.sin(w * i) * v * Math.exp(-i / 1900); L[i0 + i] += s * (1 - p); R[i0 + i] += s * p; } } return O.tampon([O.finir(L), O.finir(R)]); },
  };
  // Petit calcul d'une frappe : f(t, bruit) sur `d` secondes
  const coup = (graine, d, f) => { const r = O.hasard(graine), g = f(r); return O.tampon(O.finir(O.calcul(d, t => g(t, r() * 2 - 1)))); };
  Object.assign(FRAPPES, {
    // le bois craque puis se fend, la pierre est sèche et sourde, les pneus rebondissent, la grande tôle sonne creux
    chocBois0: () => coup(400, .7, r => { const A = [[210, 7], [390, 9], [720, 10], [1350, 8]].map(([f, q]) => O.filtre('bande', f, q)), k = crepite(r, 34, 260); let ph = 0; return (t, n) => { ph += (62 + 90 * Math.exp(-t * 30)) / O.sr; let s = 0; const e = n * (2.6 * Math.exp(-t * 34) + 1.5 * k() * Math.exp(-t * 7)); for (const f of A) s += f(e); return Math.tanh(s * 2.2 + Math.sin(TAU * ph) * Math.exp(-t * 15) * 1.1); }; }),
    chocBois1: () => coup(401, .6, r => { const A = [[260, 7], [470, 8], [910, 10], [1700, 8]].map(([f, q]) => O.filtre('bande', f, q)), k = crepite(r, 46, 300); let ph = 0; return (t, n) => { ph += (70 + 100 * Math.exp(-t * 32)) / O.sr; let s = 0; const e = n * (2.4 * Math.exp(-t * 40) + 1.6 * k() * Math.exp(-t * 8)); for (const f of A) s += f(e); return Math.tanh(s * 2.2 + Math.sin(TAU * ph) * Math.exp(-t * 17)); }; }),
    chocPierre: () => coup(402, .6, r => { const a = O.filtre('bande', 480, 1.1), b = O.filtre('haut', 2200), k = crepite(r, 60, 180); let ph = 0; return (t, n) => { ph += (46 + 120 * Math.exp(-t * 40)) / O.sr; return Math.tanh(2 * (a(n) * 2.4 * Math.exp(-t * 32) + 1.2 * Math.sin(TAU * ph) * Math.exp(-t * 13) + b(n) * (.7 * Math.exp(-t * 80) + .35 * k() * Math.exp(-t * 6)))); }; }),
    chocPneus: () => coup(403, .5, () => { const a = O.filtre('bande', 210, 2.5), b = O.filtre('bande', 620, 1.5); let ph = 0; return (t, n) => { ph += (74 + 60 * Math.exp(-t * 14)) / O.sr; const e = Math.exp(-t * 15) + .5 * Math.exp(-Math.max(0, t - .13) * 20) * (t > .13); return Math.tanh(1.7 * (Math.sin(TAU * ph) * e + a(n) * 2 * e + b(n) * Math.exp(-t * 40))); }; }),
    chocTole: () => choc(8, 92, .95, 1.1, 8),
    // réception : le poids tombe, les ressorts talonnent, tout ce qui est vissé cliquette
    reception: () => coup(410, .8, r => { const a = O.filtre('bande', 330, .9), b = O.filtre('bande', 1500, 1), k = crepite(r, 38, 210); let ph = 0; return (t, n) => { ph += (39 + 74 * Math.exp(-t * 20)) / O.sr; return Math.tanh(1.9 * (1.25 * Math.sin(TAU * ph) * Math.exp(-t * 9.5) + a(n) * 1.7 * Math.exp(-t * 24) + b(n) * (.5 * Math.exp(-t * 60) + .55 * k() * Math.exp(-t * 7)))); }; }),
    talon: () => { const r = O.hasard(411), a = Float32Array.from(O.partiels(69, .4, [[.41, 1, 17, 1], [.97, .7, 22, 2], [1.83, .5, 30], [3.1, .4, 44, 3], [5.6, .3, 60]], .0006)), h = O.filtre('bande', 900, .8); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(1.4 * a[i] + h(r() * 2 - 1) * 1.8 * Math.exp(-i / O.sr * 55)); return O.tampon(O.finir(a)); },
    // grande gerbe d'eau : claque, rideau qui monte, pluie qui retombe
    gerbeEau: () => { const v = c => { const r = O.hasard(420 + c), l = O.filtre('bas', 6200, .6), b = O.filtre('bande', 520, .8), g = bulles(r, 70, 500, 2600, 1500, 45); let ph = 0; return O.finir(O.calcul(1.7, t => { const n = r() * 2 - 1, m = Math.min(1, t / .012); ph += (52 + 70 * Math.exp(-t * 18)) / O.sr; return m * Math.tanh(1.5 * (l(n) * (.75 * Math.exp(-t * 5) + .3 * Math.exp(-Math.max(0, t - .35) * 3.4) * Math.min(1, t / .35)) + b(n) * 1.5 * Math.exp(-t * 7) + .8 * Math.sin(TAU * ph) * Math.exp(-t * 12) + g() * .22 * Math.min(1, t * 4) * Math.exp(-t * 2.4))); })); }; return O.tampon([v(0), v(1)]); },
    plouf: () => coup(430, .8, r => { const l = O.filtre('bas', 620, 1.3), b = O.filtre('bande', 1300, .8), k = crepite(r, 60, 55), g = bulles(r, 34, 90, 320, 900, 24); let ph = 0; return (t, n) => { ph += (54 + 60 * Math.exp(-t * 16)) / O.sr; return Math.tanh(1.8 * (l(n) * 1.8 * Math.exp(-t * 8) + b(n) * k() * 2 * Math.exp(-t * 5) + .9 * Math.sin(TAU * ph) * Math.exp(-t * 13) + g() * .5 * Math.exp(-t * 4))); }; }),
    goutte: () => coup(440, .16, () => { let ph = 0; return t => { ph += (760 + 5200 * t) / O.sr; return Math.sin(TAU * ph) * Math.exp(-t * 34); }; }),
    // cloche de supporter : tôle pliée, deux battements
    sonnaille: () => { const r = O.hasard(450), a = O.partiels(72, .7, [[1, 1, 8], [1.51, .8, 10, 1], [2.32, .6, 14, 2], [3.44, .5, 19], [5.1, .35, 30, 1], [7.3, .25, 45]], .0006), b = O.filtre('haut', 2600); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * 1.2 + b(r() * 2 - 1) * Math.exp(-i / O.sr * 130)); return O.tampon(O.finir(a)); },
    pivert: () => coup(460, .75, () => { const a = O.filtre('bande', 1150, 6), b = O.filtre('bande', 540, 5); return (t, n) => { const u = t * 19 % 1 / 19, e = t < .62 ? Math.exp(-u * 160) * (.5 + .5 * Math.sin(Math.PI * t / .62)) : 0; return a(n * e) * 3 + b(n * e) * 2; }; }),
  });
  // Tas qui éclatent (Son.tas) : grains secs, neige, carton, gomme
  const grains = (r, parSec, vite, n = 3) => { const G = new Float32Array(n), sr = O.sr; let k = 0; return u => { if (r() < parSec * u / sr) { G[k] = .15 + .85 * r() ** 3; k = (k + 1) % n; } let e = 0; for (let i = 0; i < n; i++) { e += G[i]; G[i] *= 1 - vite / sr; } return e; }; }; // u : densité du moment
  // feuilles sèches : une nappe de frottements très courts, dense puis clairsemée, plus deux ou trois craquements de brindilles
  const froisser = (g, d, bas, haut, dens) => () => coup(g, d, r => { const a = O.filtre('bande', bas, .8), b = O.filtre('bande', haut, .9), c = O.filtre('haut', 900), k = grains(r, dens, 420), m = grains(r, 9, 900, 2), v = lente(r, 14, d); return (t, n) => { const e = Math.min(1, t / .018) * Math.exp(-t * 2.9 / d) * (.55 + .7 * v(t)), q = n * k(e); return Math.tanh(1.5 * c(a(q) * 1.5 + b(q) * 1.1 + n * .1 * e) + b(n * m(e)) * .9); }; });
  // choc mou : un poids qui s'enfonce, sans claquement
  const pouf = (g, d, f, chute, bas) => () => coup(g, d, () => { const l = O.filtre('bas', bas, .7), h = O.filtre('haut', 40); let ph = 0; return (t, n) => { ph += (f + chute * Math.exp(-t * 22)) / O.sr; const a = Math.min(1, t / .006); return h(Math.tanh(a * (1.5 * Math.sin(TAU * ph) * Math.exp(-t * 5.2 / d) + l(n) * 2.4 * Math.exp(-t * 6.5 / d)))); }; });
  // gomme pleine : creux et sourd, l'air du pneu résonne puis la carcasse rebondit
  const pneu = (g, f, creux) => () => coup(g, .42, () => { const a = O.filtre('bande', creux, 5), b = O.filtre('bande', creux * 2.7, 3), l = O.filtre('bas', 1500, .7); let ph = 0; return (t, n) => { ph += (f + f * .9 * Math.exp(-t * 34)) / O.sr; const c = n * Math.exp(-t * 55); return l(Math.tanh(1.5 * (1.1 * Math.sin(TAU * ph) * Math.exp(-t * 12) + a(c) * 3.2 + b(c) * 2.4))); }; });
  const carton = (g, f) => () => coup(g, .5, r => { const A = [[f, 3], [f * 2.3, 2.5], [f * 4.9, 1.6]].map(([q, w]) => O.filtre('bande', q, w)), h = O.filtre('haut', 1700), k = grains(r, 85, 330), v = lente(r, 9, .5); return (t, n) => { const e = n * (1.7 * Math.exp(-t * 42) + (t > .07 ? .9 * Math.exp(-(t - .07) * 26) : 0) + 1.1 * k(Math.exp(-t * 4.5)) * (.4 + v(t))); let s = 0; for (const q of A) s += q(e); return Math.tanh(s * 1.8 + h(e) * .35); }; });
  Object.assign(FRAPPES, {
    tasFeuilles0: froisser(500, 1.1, 2300, 5200, 520), tasFeuilles1: froisser(501, .95, 2700, 6100, 460), tasFoin0: froisser(502, .8, 3300, 7400, 210), tasFoin1: froisser(503, .7, 2900, 6700, 240),
    tasPouf0: pouf(510, .55, 52, 60, 420), tasPouf1: pouf(511, .5, 60, 70, 520), tasBloc0: pouf(512, .2, 88, 70, 900), tasBloc1: pouf(513, .17, 112, 80, 1200),
    // neige tassée : paquets de grains serrés, avec le petit couinement froid
    tasCrisse: () => coup(514, .6, r => { const a = O.filtre('bande', 1250, 1.3), b = O.filtre('bande', 2600, 2), k = grains(r, 260, 300), v = lente(r, 16, .6); let ph = 0; return (t, n) => { const e = Math.min(1, t / .03) * Math.exp(-t * 5.5), g = k(e) * v(t); ph += (640 + 260 * v(t)) / O.sr; return Math.tanh(2 * (a(n * g) * 1.8 + b(n * g)) + .1 * Math.sin(TAU * ph) * g); }; }),
    tasCarton0: carton(520, 170), tasCarton1: carton(521, 215),
    // toile gonflée : la gomme accroche et couine en montant, puis l'air s'échappe en battant
    tasGonfle: () => coup(530, 1.1, () => { const a = O.filtre('bande', 1500, 2.4), b = O.filtre('bande', 2600, .8); let ph = 0; return (t, n) => { const u = Math.min(1, t / .26), f = 520 + 620 * u * u + 46 * Math.sin(TAU * 27 * t); ph = (ph + f / O.sr) % 1; const c = t < .3 ? Math.sin(Math.PI * t / .3) ** .5 : 0, w = Math.max(0, t - .12), e = Math.min(1, w / .05) * Math.exp(-w * 4); return Math.tanh(a(O.scie(ph, .02)) * .9 * c + b(n) * 1.5 * e * (.6 + .4 * Math.sin(TAU * (30 - 13 * w) * w))); }; }),
    tasPneu0: pneu(540, 66, 205), tasPneu1: pneu(541, 78, 250), tasPneu2: pneu(542, 92, 310),
    // corde de la pile qui lâche : sifflement bref puis claquement sec
    tasCorde: () => coup(550, .2, () => { const h = O.filtre('haut', 1900), b = O.filtre('bande', 2700, 2.5); return (t, n) => Math.tanh(t < .035 ? b(n) * 1.3 * (t / .035) ** 3 : h(n) * 2 * Math.exp(-(t - .035) * 110) + b(n) * 1.6 * Math.exp(-(t - .035) * 60)); }),
  });
  // Choeur de gorges qui part de `f0`, suit la courbe `melodie(u)` et passe par la voyelle donnée
  const gorges = (g, d, nb, F, melodie, env) => () => { const r = O.hasard(g), sr = O.sr, n = Math.round(d * sr); return O.tampon((allege.oui ? [0] : [0, 1]).map(() => { const a = new Float32Array(n), B = F.map(([f, q, v]) => [O.filtre('bande', f, q), v]); for (let v = 0; v < (riche() ? nb : 10); v++) { const f = 120 * 2 ** (r() * 1.4), t0 = r() * .22, am = .4 + .6 * r(), vb = 4 + 3 * r(); let p = r(); for (let i = Math.round(t0 * sr); i < n; i++) { const u = (i / sr - t0) / (d - t0); p += f * melodie(u) * (1 + .013 * Math.sin(TAU * vb * i / sr)) / sr; if (p >= 1) p -= 1; a[i] += (2 * p - 1) * am * env(u); } } for (let i = 0; i < n; i++) { const s = a[i] * .5 + (r() * 2 - 1) * env(i / n) * 1.6; let o = 0; for (const [f, v] of B) o += f(s) * v; a[i] = o; } return O.finir(a); })); };
  Object.assign(FRAPPES, {
    // un tour de gomme qui décroche, très bref
    couine: () => coup(700, .22, r => { const b = O.filtre('bande', 1500, 1.4), h = O.filtre('cloche', 1200, 2, 7); let p = 0, n1 = 0; return (t, n) => { n1 += (n - n1) * .1; const e = Math.min(1, t / .012) * Math.exp(-t * 15); p = (p + (930 - 900 * t + n1 * 500) / O.sr) % 1; return Math.tanh(h(O.scie(p, .02) * .5 + b(n) * .9) * e * 1.4); }; }),
    // choc lourd : le verre s'étoile, puis les morceaux de carrosserie retombent et roulent
    verre: () => coup(710, .9, r => { const h = O.filtre('haut', 3200), G = Array.from({ length: 34 }, () => [r() ** 2 * .5, 3100 + 6200 * r(), .15 + .6 * r(), 26 + 60 * r()]); return (t, n) => { let s = h(n) * 1.1 * Math.exp(-t * 55); for (const [d, f, v, k] of G) if (t > d && t < d + .2) s += Math.sin(TAU * f * (t - d)) * v * Math.exp(-(t - d) * k) * .3; return Math.tanh(s); }; }),
    debris: () => coup(720, 1.7, r => { const G = []; for (let k = 0; k < 6; k++) { let d = .12 + r() * .35, s = .12 + r() * .2; const f = 380 + 1500 * r(), v = .4 + .6 * r(); for (let j = 0; j < 8 && s > .018; j++) { G.push([d, f, v * .74 ** j]); d += s; s *= .68; } } const a = O.filtre('bande', 1700, .9); return (t, n) => { let e = 0, s = 0; for (const [d, f, v] of G) if (t > d && t < d + .09) { const u = t - d; e += v * Math.exp(-u * 210); s += v * Math.exp(-u * 60) * (Math.sin(TAU * f * u) + .6 * Math.sin(TAU * f * 2.71 * u)) * .35; } return Math.tanh(s + a(n) * e * 1.5); }; }),
    // démarreur : la couronne mouline contre la compression, puis les cylindres prennent
    demarreur: () => coup(730, .85, r => { const a = O.filtre('bande', 520, 2), b = O.filtre('bande', 1900, 2), k = O.filtre('bande', 150, 1.2); let p = 0, q = 0; return (t, n) => { const e = Math.min(1, t / .02) * (t > .66 ? Math.exp(-(t - .66) * 26) : 1), c = .5 + .5 * Math.sin(TAU * 9.5 * t); p = (p + (168 + 26 * c) / O.sr) % 1; q = (q + (610 + 90 * c) / O.sr) % 1; return Math.tanh(e * (a(O.scie(p, .01)) * 1.2 + b(O.scie(q, .03)) * .5 + k(n) * 2 * c + (t < .02 ? n * .5 : 0)) * 1.3); }; }),
    // frein à main : crans de la crémaillère ; purge d'air du camion ; clé à chocs du garage
    cliquet: () => coup(740, .2, () => { const b = O.filtre('bande', 2600, 3), c = O.filtre('bande', 1150, 4); return (t, n) => { const u = t % .027, e = t < .15 ? Math.exp(-u * 420) : 0; return b(n * e) * 2 + c(n * e) * 1.6; }; }),
    purge: () => coup(750, .75, () => { const h = O.filtre('haut', 1900), b = O.filtre('bande', 5200, .7); return (t, n) => (h(n) * .5 + b(n)) * (t < .01 ? t / .01 : Math.exp(-(t - .01) * 6)) ; }),
    visseuse: () => coup(760, .95, r => { const a = O.filtre('bande', 1900, 3), b = O.filtre('bande', 4300, 3), k = O.filtre('bande', 700, 2); let p = 0; return (t, n) => { const frap = t > .3 && t < .8, f = t < .3 ? 260 + 900 * t : 330; p = (p + f / O.sr) % 1; const u = (t * 29) % 1, e = frap ? Math.exp(-u * 9) : 0, g = Math.min(1, t / .02) * (t > .8 ? Math.exp(-(t - .8) * 30) : 1); return Math.tanh(g * (k(O.scie(p, .01)) * .7 + (a(n) * 2 + b(n) * 1.4) * e + n * .05)); }; }),
    outil: () => { const a = Float32Array.from(O.partiels(69, .8, [[4.1, 1, 9, 1], [6.7, .7, 12], [10.3, .5, 18, 2], [15.2, .3, 28]], .0006)), k = Math.round(.13 * O.sr), b = Float32Array.from(a); for (let i = k; i < a.length; i++) b[i] += a[i - k] * .5; return O.tampon(O.finir(b)); },
    // public : déception, « olé » de drift, sifflets
    ohhh: gorges(770, 1.9, 28, [[430, 5, 1], [800, 6, .8], [2500, 7, .16]], u => 1.22 - .42 * Math.min(1, u * 1.5), u => u < 0 ? 0 : Math.min(1, u * 9) * (1 - u) ** 1.3),
    ouais: gorges(780, 1.3, 28, [[620, 5, 1], [1450, 6, .9], [2600, 7, .35]], u => .95 + .5 * Math.sin(Math.PI * Math.min(1, u * 1.25)), u => u < 0 ? 0 : Math.min(1, u * 14) * (1 - u) ** .9),
    siffler: () => coup(790, .75, () => { let ph = 0; const b = O.filtre('bande', 2600, 3); return (t, n) => { const f = t < .22 ? 1900 + 5600 * t : t < .3 ? 0 : 3150 - 2300 * (t - .3), e = t < .22 ? Math.sin(Math.PI * t / .22) ** .5 : t < .3 ? 0 : Math.sin(Math.PI * (t - .3) / .45) ** .6; ph += (f || 2000) / O.sr; return (Math.sin(TAU * ph) + b(n) * .35) * e * .8; }; }),
    // lointains
    tonnerre: () => { const v = c => { const r = O.hasard(800 + c), l = O.filtre('bas', 190, .7), b = O.filtre('bande', 480, .6), G = Array.from({ length: 9 }, () => [r() ** 1.6 * 2.8, .35 + .65 * r(), 1.6 + 3 * r()]); return O.finir(O.calcul(5.5, t => { const n = r() * 2 - 1; let e = 0; for (const [d, q, k] of G) if (t > d) e += q * Math.min(1, (t - d) / .05) * Math.exp(-(t - d) * k); return Math.tanh(2.4 * l(n) * e + b(n) * e * e * .16); })); }; return O.tampon([v(0), v(1)]); },
    helico: () => coup(810, 7, () => { const l = O.filtre('bas', 420, .8), b = O.filtre('bande', 1300, .8); return (t, n) => { const u = t * 11.5 % 1, e = Math.exp(-u * 7), g = Math.sin(Math.PI * t / 7) ** 2; return g * Math.tanh(l(n) * e * 3 + b(n) * e * .5 + .3 * Math.sin(TAU * 23 * t) + .04 * Math.sin(TAU * 610 * t)); }; }),
    tronconneuse: () => coup(820, 5, r => { const a = O.filtre('bande', 900, 1), b = O.filtre('bas', 2400, .7), v = lente(r, 11, 5); let p = 0; return (t, n) => { p = (p + (95 + 70 * v(t)) / O.sr) % 1; return b(a(Math.tanh(4 * O.scie(p, .01) + n * .8))) * Math.sin(Math.PI * t / 5) ** .7; }; }),
    gong: () => O.tampon(O.finir(Float32Array.from(O.partiels(45, 6, [[1, 1, .55], [1.012, .6, .6, 1], [2.02, .5, 1], [2.74, .55, 1.5, 2], [4.1, .3, 2.4], [5.6, .2, 4]], .012)))),
    // rame de métro sur viaduc : deux coups par essieu, le souffle passe d'une oreille à l'autre
    metro: () => { const r = O.hasard(830), v = c => { const l = O.filtre('bas', 520, .7), b = O.filtre('bande', 1500, .7), m = O.filtre('bande', 260, 3); return O.finir(O.calcul(6.5, t => { const n = r() * 2 - 1, g = Math.exp(-(((t - (c ? 3.6 : 2.8)) / 1.35) ** 2)), u = t * 1.7 % 1, e = Math.exp(-u * 26) + (u > .17 ? .8 * Math.exp(-(u - .17) * 26) : 0); return g * Math.tanh(l(n) * 1.3 + b(n) * .28 + m(n) * e * 4); })); }; return O.tampon([v(0), v(1)]); },
  });
  const frapper = nom => O.cher('s:' + nom, () => ['clameur', 'applaudir', 'explosion', 'ohhh', 'ouais', 'tonnerre', 'helico', 'tronconneuse', 'metro'].includes(nom) ? O.alleger(FRAPPES[nom]) : FRAPPES[nom]());

  /* ---------- briques d'effets ---------- */
  function sortieDe(o) { const d = o.dst || N.menusSec; if (!o.pan) return d; const p = x.createStereoPanner(); p.pan.value = borne(o.pan, -1, 1); p.connect(d); if (d === N.jeu) p.connect(N.jeuEnv); return p; }
  // Branche un effet et le débranche dès qu'il est fini (sinon Chrome continue de calculer ses filtres)
  const relier = (n, o, s, f) => { const d = sortieDe(o); n.connect(d); if (d === N.jeu) n.connect(N.jeuEnv); s.onended = () => { n.disconnect(); f?.disconnect(); if (o.pan) d.disconnect(); }; };
  function jouerTampon(b, o) { const s = x.createBufferSource(), g = gain(o.v ?? 1), t = o.t ?? maintenant(); s.buffer = b; s.playbackRate.value = o.taux ?? 1; s.connect(g); if (o.fc) { const f = biquad('lowpass', o.fc, .6, null); g.connect(f); relier(f, o, s, g); } else relier(g, o, s); s.start(t); if (o.d) { g.gain.setTargetAtTime(0, t + o.d, .08); s.stop(t + o.d + .6); } }
  function ton(o) { const { t = maintenant(), f, f2, d = .1, v = .2, type = 'sine', a = .003 } = o, s = x.createOscillator(), g = gain(0); s.type = type; s.frequency.setValueAtTime(f, t); if (f2) s.frequency.exponentialRampToValueAtTime(f2, t + (o.df || d)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a + (o.tenue || 0), d / 3); s.connect(g); relier(g, o, s); s.start(t); s.stop(t + a + (o.tenue || 0) + d * 2.2); }
  function souffle(o) { const { t = maintenant(), f = 1000, f2 = f, q = 1, d = .3, v = .2, a = .01, type = 'bandpass' } = o, s = x.createBufferSource(), b = biquad(type, f, q, null), g = gain(0); s.buffer = boucle('bruit'); s.loop = true; { const m = b.frequency.plafond; b.frequency.setValueAtTime(Math.min(f, m), t); b.frequency.exponentialRampToValueAtTime(Math.min(f2, m), t + a + d); } g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + a, d / 3); s.connect(b); b.connect(g); relier(g, o, s, b); s.start(t, Math.random()); s.stop(t + a + d * 2.2); }
  function noteI(inst, m, o) { const I = O.instrument(inst, m), s = x.createBufferSource(), g = gain(0), { t = maintenant(), d = .3, v = .2, a = .004, r = .08 } = o; s.buffer = I.b; s.loop = !!I.boucle; s.playbackRate.value = I.taux; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + d, r); s.connect(g); relier(g, o, s); s.start(t, I.boucle ? Math.random() : 0); s.stop(t + d + r * 7); }
  // Gamme pentatonique majeure (relative du morceau en cours) : les jingles tombent toujours justes
  function gamme(k, base = 60) { let pc = (Music.tonique + (Music.majeur ? 0 : 3)) % 12; if (pc > 7) pc -= 12; return base + pc + [0, 2, 4, 7, 9][((k % 5) + 5) % 5] + 12 * Math.floor(k / 5); }
  const racine = (base = 60) => gamme(0, base);
  const accordI = (inst, notes, o) => notes.forEach((m, i) => noteI(inst, m, { ...o, t: (o.t ?? maintenant()) + i * (o.roule || 0) }));
  function creuser(force, duree) { const g = N.musique.gain, t = maintenant(); g.cancelScheduledValues(t); g.setTargetAtTime(force, t, .03); g.setTargetAtTime(1, t + duree, .35); }
  const monde = () => typeof Decor !== 'undefined' && Decor.public ? Decor.public.proche : .6; // 0..1 : public autour de la caméra (decor/gens.js)
  function foule(f, applaudir) { const k = { stade: .5, tokyo: .24, boue: .32, canyon: .2, touge: .14 }[theme]; if (!amb || !k) return; f *= .55 + .7 * monde(); tFoule = maintenant(); reactionFoule = Math.max(reactionFoule, f); const v = f * k; if (theme === 'boue') sonnailles(f); jouerTampon(frapper('clameur'), { v, taux: .94 + Math.random() * .14, dst: N.jeu, pan: (Math.random() - .5) * .5 }); if (f > .45 && Math.random() < .6) jouerTampon(frapper('siffler'), { t: maintenant() + .2 + Math.random() * .7, v: v * .16, taux: .85 + Math.random() * .3, pan: Math.random() * 1.4 - .7, dst: N.jeu }); if (applaudir) jouerTampon(frapper('applaudir'), { t: maintenant() + .3, v: v * .6, dst: N.jeu }); }

  // La foule retient son souffle devant un gros choc, ou siffle d'admiration
  function soupirer(f) { const k = { stade: .42, tokyo: .24, boue: .28, canyon: .18, touge: .14 }[theme]; if (!amb || !k || maintenant() - tOh < 3) return; tOh = maintenant(); jouerTampon(frapper('ohhh'), { t: tOh + .12, v: f * k * (.4 + .8 * monde()), taux: .94 + Math.random() * .12, pan: (Math.random() - .5) * .5, dst: N.jeu }); }
  let tOh = -9;
  // Supporters de rallye : cloches secouées et corne de brume
  function sonnailles(f, t = maintenant()) { const p = Math.random() * 1.2 - .6, n = 5 + Math.round(f * 9); for (let k = 0; k < n; k++) jouerTampon(frapper('sonnaille'), { t: t + .1 + k * .105 + Math.random() * .03, v: .05 * f * (k % 2 ? .6 : 1), taux: [.78, 1, 1.22][k % 3] * (.98 + Math.random() * .04), pan: p + (k % 3 - 1) * .3, fc: 5200, dst: N.jeu }); if (f > .55) corne(t + .35, .05 * f, -p); }
  function corne(t, v, pan) { for (const [f, d] of [[311, 0], [370, .02], [466, .03]]) ton({ t: t + d, f: f * .97, f2: f, df: .08, d: .22, tenue: .55, v: v * .4, type: 'sawtooth', a: .04, pan, dst: N.jeu }); }

  /* ---------- effets nommés ---------- */
  const EFFETS = {
    survol(t) { noteI('pince', gamme(7, 72), { t, d: .02, r: .03, v: .115 + Math.random() * .03 }); ton({ t, f: 2450 + Math.random() * 300, d: .025, v: .025 }); },
    valider(t) { ton({ t, f: 150, f2: 70, d: .1, v: .3 }); noteI('pince', gamme(5), { t, d: .05, v: .26 }); noteI('pince', gamme(8), { t: t + .06, d: .14, v: .32 }); noteI('duo', gamme(8), { t: t + .06, d: .05, v: .07, r: .06 }); souffle({ t, f: 5200, f2: 9000, d: .06, v: .05 }); },
    retour(t) { noteI('pince', gamme(7), { t, d: .04, v: .22 }); noteI('pince', gamme(4), { t: t + .06, d: .1, v: .24 }); ton({ t, f: 120, f2: 60, d: .08, v: .18 }); },
    erreur(t) { for (const k of [0, .11]) { ton({ t: t + k, f: 138, d: .07, v: .13, type: 'sawtooth', tenue: .03 }); ton({ t: t + k, f: 146, d: .07, v: .13, type: 'square', tenue: .03 }); } },
    onglet(t) { souffle({ t, f: 900, f2: 4200, q: 1.4, d: .12, v: .12, a: .04 }); noteI('pince', gamme(6), { t: t + .03, d: .05, v: .2 }); },
    // décompte : le même coup trois fois, plus serré à chaque chiffre
    compte(t, { n = 3 }) { const r = racine(48), u = 3 - n; Music.retenir(); creuser(.6, .4); jouerTampon(O.frappe('kElec'), { t, v: .55, dst: N.jeu, taux: .8 }); accordI('scies', [r, r + 7, r + 12], { t, d: .13, v: .1 + u * .015, dst: N.jeu, r: .07 }); ton({ t, f: O.hz(r + 24), d: .2, v: .2, type: 'triangle', tenue: .08, dst: N.jeu }); ton({ t, f: O.hz(r + 36), d: .1, v: .06, dst: N.jeu }); souffle({ t: t + .45, f: 400, f2: 2600, d: .1, a: .4, v: .035 + u * .025, dst: N.jeu }); if (u === 2) foule(.35); },
    partez(t) { const r = racine(60); Music.lancer(t); creuser(.7, .25); jouerTampon(O.frappe('chute'), { t, v: .55, dst: N.jeu }); jouerTampon(O.frappe('crash'), { t, v: .16, dst: N.jeu }); accordI('scies', [r - 12, r, r + 4, r + 7, r + 12], { t, d: .55, v: .085, dst: N.jeu, r: .2 }); ton({ t, f: O.hz(r + 24), d: .5, v: .15, type: 'triangle', tenue: .3, dst: N.jeu }); foule(1); },
    // coup de fouet d'un bon départ, et hoquets d'un moteur noyé
    fouet(t, { force = 1 }) { const f = borne(force); souffle({ t, f: 300, f2: 6200, q: .8, a: .05, d: .75, v: .16 + .2 * f, dst: N.jeu }); ton({ t, f: 82, f2: 36, d: .5, v: .22 + .24 * f, dst: N.jeu }); jouerTampon(frapper('petard1'), { t: t + .02, v: .2 + .22 * f, dst: N.jeu }); if (f > .7) { const r = racine(60); [0, 4, 7, 12, 16].forEach((d, k) => { noteI('pince', r + d + 12, { t: t + .04 + k * .045, d: .12, v: .2, dst: N.jeu }); noteI('vibra', r + d + 12, { t: t + .04 + k * .045, d: .25, v: .2, dst: N.jeu }); }); jouerTampon(frapper('scintille'), { t: t + .25, v: .12, dst: N.jeu }); foule(1); } },
    noye(t) { [0, .16, .27, .5].forEach((k, i) => { jouerTampon(frapper('petard' + i % 4), { t: t + k, v: .3 - i * .05, taux: .6 - i * .06, dst: N.jeu }); }); ton({ t, f: 150, f2: 46, d: .7, v: .16, type: 'sawtooth', dst: N.jeu }); jouerTampon(frapper('soupapeLongue'), { t: t + .05, v: .16, taux: .75, dst: N.jeu }); },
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
    driftGagne(t, { force = .5 }) { if (t - tBanque < .7) return; const n = 2 + Math.round(force * 4), r = racine(60); for (let k = 0; k < n; k++) { noteI('pince', gamme(4 + k), { t: t + k * .05, d: .12, v: .22, dst: N.jeu }); noteI('cloche', gamme(4 + k), { t: t + k * .05, d: .2, v: .08, dst: N.jeu }); } const u = t + n * .05; accordI('scies', [r, r + 7, r + 12], { t: u, d: .12 + force * .3, v: .05 + .05 * force, dst: N.jeu }); souffle({ t, f: 900, f2: 5000, d: .25, a: .08, v: .1 * force, dst: N.jeu }); if (force > .6) { jouerTampon(frapper('scintille'), { t: u, v: .1 * force, dst: N.jeu }); foule(force * .7); } },
    driftRate(t) { if (t - tBanque < .7) return; noteI('duo', gamme(4, 48), { t, d: .06, v: .12, dst: N.jeu }); ton({ t, f: 330, f2: 95, d: .32, v: .14, type: 'triangle', dst: N.jeu }); ton({ t: t + .1, f: 90, f2: 45, d: .16, v: .25, dst: N.jeu }); },
    // drift au score : un palier de multiplicateur (n de 1 à 8 pour x1,5 à x5), posé sur la grille du morceau
    palier(t, { n = 1 }) { const u = Math.min(t + .13, Music.grille(t)), k = 2 + n, d = Music.nom ? .055 : .06; for (let j = 0; j < 3; j++) noteI(n > 4 ? 'cloche' : 'pince', gamme(k + j * 2), { t: u + j * d, d: .1, v: (.12 + n * .012) * (n > 4 ? .8 : 1.15), pan: (j - 1) * .3, dst: N.jeu }); noteI('vibra', gamme(k + 5), { t: u + 3 * d, d: .16 + n * .02, v: .15 + n * .012, dst: N.jeu }); accordI('scies', [gamme(k - 5), gamme(k - 3), gamme(k)].slice(0, n > 3 ? 3 : 2), { t: u + 3 * d, d: .1 + n * .025, v: .026 + n * .005, r: .07, dst: N.jeu }); if (n > 1) souffle({ t, f: 700, f2: 2500 + n * 600, a: .12, d: .16, v: .02 + n * .008, dst: N.jeu }); if (n === 8) { jouerTampon(frapper('scintille'), { t: u + 3 * d, v: .12, dst: N.jeu }); jouerTampon(O.frappe('crash'), { t: u + 3 * d, v: .14, dst: N.jeu }); foule(.8); } else if (n > 4) foule(.25 + n * .05); },
    // chaîne validée : la caisse se remplit, puis l'accord de repos
    banque(t, { force = .5 }) { const f = borne(force), n = 2 + Math.round(f * 7), r = racine(60), pas = .042; for (let k = 0; k < n; k++) { noteI('pince', gamme(5 + k), { t: t + k * pas, d: .05, v: .15 + .06 * f, pan: k % 2 ? .3 : -.3, dst: N.jeu }); noteI('vibra', gamme(5 + k), { t: t + k * pas, d: .06, v: .1, r: .05, dst: N.jeu }); } const u = t + n * pas; ton({ t: u, f: 130, f2: 52, d: .16 + .1 * f, v: .2 + .22 * f, dst: N.jeu }); accordI('vibra', [r + 12, r + 16, r + 19, r + 24].slice(0, 2 + Math.round(f * 2)), { t: u, d: .25 + .4 * f, v: .13 + .05 * f, roule: .018, r: .15, dst: N.jeu }); if (f > .3) { accordI('scies', [r, r + 7, r + 12, r + 16], { t: u, d: .1 + .35 * f, v: .03 + .035 * f, r: .14, dst: N.jeu }); jouerTampon(frapper('scintille'), { t: u, v: .03 + .1 * f, dst: N.jeu }); } if (f > .55) { creuser(.6, .5); jouerTampon(O.frappe('clap'), { t: u, v: .16, dst: N.jeu }); foule(f * .9, f > .8); } },
    // chaîne perdue au choc : tout s'arrête net, deux notes fausses tombent
    cassure(t, { force = .5 }) { const f = borne(force), g = N.musique.gain; g.cancelScheduledValues(t); g.setTargetAtTime(.12, t, .006); g.setTargetAtTime(1, t + .16 + .16 * f, .16); jouerTampon(O.frappe('cElec'), { t, v: .2 + .15 * f, taux: .7, dst: N.jeu }); const r = racine(48); noteI('etouffe', r, { t, d: .12, v: .3, r: .02, dst: N.jeu }); noteI('duo', r + 6, { t, d: .07, v: .1, r: .02, dst: N.jeu }); noteI('duo', r - 1, { t: t + .12, d: .13, v: .1 + .05 * f, r: .03, dst: N.jeu }); ton({ t: t + .12, f: 190, f2: 48, d: .26, v: .22, dst: N.jeu }); },
    // roues dans l'eau, roues dans la boue
    gue(t, { force = .5, pan = 0 }) { const f = borne(force); jouerTampon(frapper('gerbeEau'), { t, v: .14 + .5 * f, taux: 1.18 - .32 * f, pan, dst: N.jeu }); if (f > .45) jouerTampon(frapper('gerbeEau'), { t: t + .11, v: .2 * f, taux: 1.35, pan: -pan, fc: 3200, dst: N.jeu }); },
    plouf(t, { force = .5, pan = 0 }) { const f = borne(force); jouerTampon(frapper('plouf'), { t, v: .16 + .42 * f, taux: (1.15 - .3 * f) * (.94 + Math.random() * .12), pan, dst: N.jeu }); },
    // sauts : envol, puis retour au sol d'autant plus lourd qu'on tombait vite
    envol(t, { force = .5 }) { souffle({ t, f: 260, f2: 1100, q: .7, a: .16, d: .3, v: .05 + .12 * borne(force), dst: N.jeu }); jouerTampon(frapper('talon'), { t, v: .06 + .06 * borne(force), taux: 1.5, dst: N.jeu }); },
    reception(t, { force = .5, sol = '', pan = 0 }) {
      const f = borne(force); jouerTampon(frapper('reception'), { t, v: .15 + .62 * f, taux: 1.22 - .36 * f, pan, dst: N.jeu }); if (f > .28) jouerTampon(frapper('talon'), { t: t + .035, v: .1 + .3 * f, taux: 1.15 - .3 * f, pan, dst: N.jeu }); if (f > .45) { jouerTampon(frapper('talon'), { t: t + .24, v: .1 * f, taux: 1.3, pan, dst: N.jeu }); creuser(.6, .14); }
      if (sol === 'eau') EFFETS.gue(t, { force: .3 + .7 * f, pan }); else if (sol === 'boue') EFFETS.plouf(t, { force: .3 + .7 * f, pan }); else if (theme === 'boue' || theme === 'canyon') jouerTampon(frapper('plouf'), { t: t + .02, v: .1 + .1 * f, taux: 1.9, pan, dst: N.jeu }); else souffle({ t: t + .02, f: 1500, f2: 800, q: 4, d: .16, v: .05 + .14 * f, pan, dst: N.jeu });
    },
    // obstacle frôlé : un souffle court, plus grave s'il est gros
    frole(t, { force = .5, gros = 0, pan = 0 }) { const f = borne(force); souffle({ t, f: gros ? 900 : 1700, f2: gros ? 260 : 620, q: .5, a: .05, d: .2 + .16 * gros, v: .4 + .8 * f, pan, dst: N.jeu }); if (gros) souffle({ t, f: 210, f2: 90, type: 'lowpass', a: .05, d: .24, v: 1.1 * f, pan, dst: N.jeu }); },
    choc(t, { force = .5, pan = 0, type = matiereProche() }) {
      const f = borne(force), k = f < .3 ? 'chocLeger' : f < .65 ? 'chocMoyen' : 'chocLourd', m = MATIERES[type] || 'metal', J = (n, v, taux) => jouerTampon(frapper(n), { t, v: v * (.16 + .5 * f), taux: taux * (.92 + Math.random() * .16), pan, dst: N.jeu }), h = Math.random() * 2 | 0;
      if (m === 'bois') { J('chocBois' + h, 1.15, 1.15 - .3 * f); if (f > .4) J(k + h, .4, .9); } else if (m === 'pierre') { J('chocPierre', 1.2, 1.15 - .3 * f); J(k + h, .5, 1); } else if (m === 'pneus') { J('chocPneus', 1.3, 1.1 - .2 * f); if (f > .5) J('chocLeger' + h, .5, .8); } else { J(k + h, 1, 1); if (m === 'tole') J('chocTole', .75, type === 'baril' ? 1.9 : 1.1 - .2 * f); } if (f > .5) { creuser(.55, .12); if (theme === 'canyon') souffle({ t, f: 1400, f2: 300, d: .7, v: .2, dst: N.jeu }); } if (f > .62) { if (m === 'metal' || m === 'tole') J('verre', .5, 1.05); J('debris', .55, 1); ton({ t, f: 64, f2: 31, d: .3, v: .3 * f, pan, dst: N.jeu }); } if (f > .55) soupirer(f); },
    departBon(t) { noteI('vibra', gamme(7), { t, d: .12, v: .24, dst: N.jeu }); noteI('vibra', gamme(9), { t: t + .07, d: .2, v: .26, dst: N.jeu }); foule(.4); },
    // on passe sous une passerelle ou un pylône : l'air se referme puis se rouvre
    sousPont(t, { force = .5 }) { const f = borne(force); souffle({ t, f: 1100, f2: 320, q: .6, a: .05, d: .16, v: .3 * f, dst: N.jeu }); ton({ t, f: 78, f2: 52, d: .14, v: .12 * f, dst: N.jeu }); },
    turbo(t) { souffle({ t, f: 350, f2: 5200, q: .9, d: .8, a: .12, v: .3, dst: N.jeu }); ton({ t, f: 70, f2: 38, d: .5, v: .4, dst: N.jeu }); const r = racine(48); for (const d of [0, 12]) ton({ t, f: O.hz(r + d), f2: O.hz(r + d + 12), df: .45, d: .5, v: .055, type: 'sawtooth', a: .02, dst: N.jeu }); jouerTampon(frapper('soupape'), { t: t + .75, v: .07, dst: N.jeu }); },
    feuArtifice(t) { const pan = (Math.random() - .5) * 1.4, m = .55 + Math.random() * .3; ton({ t, f: 700, f2: 2300, df: m, d: .2, tenue: m - .15, a: .1, v: .03, pan, dst: N.jeu }); souffle({ t, f: 900, f2: 3000, q: 3, a: m - .1, d: .12, v: .05, pan, dst: N.jeu }); jouerTampon(frapper('explosion'), { t: t + m, v: .34, taux: .8 + Math.random() * .5, pan, dst: N.jeu }); },
    deblocage(t) { creuser(.35, 1.8); jouerTampon(frapper('levier'), { t, v: .4, taux: .8 }); jouerTampon(frapper('chocLeger1'), { t: t + .12, v: .16, taux: .8 }); souffle({ t: t + .15, f: 300, f2: 5000, a: .3, d: .1, v: .14 }); const r = racine(60), u = t + .5; accordI('choeur', [r, r + 7, r + 11, r + 14], { t: u, d: 1.1, v: .1, a: .05, r: .5 }); accordI('vibra', [r + 12, r + 14, r + 19, r + 23, r + 26], { t: u, d: .7, v: .16, roule: .07 }); accordI('scies', [r - 12, r + 4], { t: u, d: .9, v: .07, r: .4 }); jouerTampon(frapper('scintille'), { t: u, v: .16 }); jouerTampon(O.frappe('kElec'), { t: u, v: .5, taux: .8 }); },
    depassement(t, { pan = .6 }) { const s = x.createStereoPanner(), g = gain(1, s); s.connect(N.jeu); s.pan.setValueAtTime(-pan, t); s.pan.linearRampToValueAtTime(pan, t + .35); souffle({ t, f: 700, f2: 2600, q: .8, a: .13, d: .25, v: .2, dst: g }); noteI('vibra', gamme(7), { t: t + .06, d: .12, v: .2, dst: N.jeu }); noteI('vibra', gamme(10), { t: t + .13, d: .2, v: .22, dst: N.jeu }); foule(.35); },
  };
  /* ---------- tas qui éclatent ----------
     v : force du son (déjà réduite par la distance), f : force du choc, br : brillance 0..1, j(nom, retard, volume, hauteur, écart de place) joue une frappe un peu différente à chaque fois. */
  const h2 = () => Math.random() < .5 ? '0' : '1', auHasard = (a, b) => a + Math.random() * (b - a);
  const TAS = {
    feuilles(t, f, S, j) { j('tasFeuilles' + h2(), 0, .5 + .4 * f, auHasard(.88, 1.14)); if (f > .3) j('tasFeuilles' + h2(), auHasard(.09, .2), .28 * f, auHasard(1.1, 1.35), .35); j('tasPouf1', 0, .16 + .2 * f, 1.25); S(t, 480, 1700, .8, .07, .28 + .15 * f, .1 + .16 * f); },
    petales(t, f, S, j) { j('tasFeuilles1', 0, .3 + .25 * f, auHasard(1.3, 1.5)); S(t, 900, 2800, .7, .06, .32, .1 + .13 * f); },
    herbe(t, f, S, j) { j('tasFeuilles0', 0, .4 + .3 * f, auHasard(.72, .84)); j('tasPouf1', 0, .2 + .2 * f, 1.1); S(t, 380, 1200, .8, .06, .3, .1 + .14 * f); },
    foin(t, f, S, j) { j('tasPouf1', 0, .3 + .32 * f, auHasard(.95, 1.12)); j('tasFoin' + h2(), 0, .42 + .36 * f, auHasard(.88, 1.12)); if (f > .35) j('tasFoin' + h2(), auHasard(.1, .19), .26 * f, auHasard(1.05, 1.25), .3); S(t, 700, 2300, .7, .05, .22, .06 + .1 * f); },
    poudreuse(t, f, S, j) { j('tasPouf0', 0, .5 + .42 * f, auHasard(.92, 1.1) * (1.12 - .2 * f)); j('tasCrisse', .02, .55 + .4 * f, auHasard(.9, 1.15)); S(t + .02, 1500, 420, .6, .05, .34 + .2 * f, .13 + .2 * f); },
    cartons(t, f, S, j) { const n = 2 + Math.round(f * 3); for (let k = 0; k < n; k++) j('tasCarton' + h2(), k ? k * .07 + auHasard(0, .05) : 0, (k ? .34 : .62) * (.55 + .45 * f), auHasard(.82, 1.22) * (k ? 1.1 : 1), (k % 3 - 1) * .3); j('tasPouf1', 0, .24 + .26 * f, 1.35); },
    neige(t, f, S, j, moi) { j('tasPouf0', 0, .62 + .38 * f, auHasard(1, 1.14) * (1.08 - .16 * f)); j('tasCrisse', 0, .5 + .4 * f, auHasard(.78, .95)); const n = 3 + Math.round(f * 3); let d = .15; for (let k = 0; k < n; k++) { j('tasBloc' + h2(), d, (.36 - k * .04) * (.5 + .5 * f), auHasard(.85, 1.25), auHasard(-.4, .4)); d += auHasard(.06, .15); } if (moi) S.note(t + .1, f); },
    epouvantail(t, f, S, j, moi) { j('tasFoin' + h2(), 0, .46 + .3 * f, auHasard(.85, 1)); j('chocBois' + h2(), 0, .12 + .22 * f, auHasard(1.25, 1.45)); j('tasPouf1', 0, .34 + .3 * f, 1.05); j('tasBloc0', auHasard(.24, .36), .2, 1.1, .3); if (moi) S.note(t + .1, f * .7); },
    gonflable(t, f, S, j) { j('tasPouf1', 0, .3 + .3 * f, 1.4); j('tasGonfle', .01, .34 + .24 * f, auHasard(.88, 1.16)); if (f > .5) j('tasPouf1', auHasard(.22, .3), .22 * f, 1.7, .3); S(t + .12, 2300, 800, .8, .06, .5, .05 + .09 * f); },
    pneus(t, f, S, j) { j('tasPneu0', 0, .7 + .4 * f, auHasard(.9, 1.06) * (1.06 - .14 * f)); j('tasPouf0', 0, .26 + .4 * f, .92); j('tasCorde', auHasard(.03, .07), .3 + .35 * f, auHasard(.88, 1.15), .2); const n = 3 + Math.round(f * 4); let d = .12, v = .5; for (let k = 0; k < n; k++) { j('tasPneu' + (Math.random() * 3 | 0), d, v * (.45 + .55 * f), auHasard(.92, 1.3), auHasard(-.5, .5)); d += auHasard(.07, .17); v *= .78; } },
  };
  const TAS_DEFAUT = { feuilles: 'feuilles', bonhomme: 'neige', pneus: 'pneus' }; let tTas = -9, tTasAutre = -9, tTasFoule = -9;
  function tas(genre, peau, force = .5, pan = 0, distance = 0) {
    if (!x || cache || !horsLigne && x.state !== 'running' && performance.now() - tReveil > 1500) return false;
    const F = Number.isFinite(force) ? borne(force) : .5, P = Number.isFinite(pan) ? borne(pan, -1, 1) : 0, d = Number.isFinite(distance) ? Math.max(0, distance) : 0, moi = d < .5, t = maintenant() + .004, k = Object.prototype.hasOwnProperty.call(TAS, peau) /* Object.hasOwn manque avant iOS 15.4 */ ? peau : TAS_DEFAUT[genre] || 'feuilles';
    // deux chocs du joueur sont toujours séparés ; les autres voitures ne peuvent pas s'empiler
    if (d > 95 || (moi ? t - tTas < .12 : t - tTasAutre < .16)) return false; if (moi) tTas = t; else tTasAutre = t;
    const loin = moi ? 1 : .62 / (1 + (d / 13) ** 1.5), v = loin * (.42 + .58 * F) * .95, fc = Math.min(15000, (1500 + 11500 * F ** 1.3) * (moi ? 1 : 1 / (1 + d / 45))), place = q => borne(P + q * (moi ? .8 : .3), -1, 1), lourd = !moi && d > 45;
    const j = (nom, retard, vol, taux, ecart = 0) => { if (lourd && retard > .1 || vol * v < .004) return; jouerTampon(frapper(nom), { t: t + retard, v: vol * v, taux: borne(taux, .3, 3), fc, pan: place(ecart), dst: N.jeu }); };
    const S = (q, f, f2, Q, a, D, vol) => { if (!lourd) souffle({ t: q, f, f2, q: Q, a, d: D, v: vol * v, pan: P, dst: N.jeu }); };
    // petite note comique, discrète : un « ou-ip » de sifflet à coulisse, dans la gamme du morceau
    S.note = (q, f) => { const m = O.hz(gamme(2 + (Math.random() * 3 | 0), 72)), b = .035 + .025 * f; ton({ t: q, f: m * .75, f2: m * 1.12, df: .13, d: .1, tenue: .08, v: b * v, type: 'triangle', a: .03, dst: N.jeu }); ton({ t: q + .2, f: m * 1.12, f2: m * .7, df: .16, d: .12, tenue: .05, v: b * .8 * v, type: 'triangle', a: .02, dst: N.jeu }); };
    TAS[k](t, F, S, j, moi);
    if (moi) { if (F > .35) creuser(genre === 'pneus' ? .62 : .78, .1 + .1 * F); if (t - tTasFoule > 2.2) { tTasFoule = t; foule((genre === 'feuilles' ? .3 : .45) + .4 * F, genre !== 'feuilles' && F > .75); } }
    return true;
  }

  const ECART = { palier: .1, banque: .3, cassure: .3, gue: .25, plouf: .25, reception: .12, frole: .16, envol: .3, sousPont: .25, survol: .035, xp: .03, choc: .13, turbo: .7, depassement: .4, feuArtifice: .05 };
  const LIMITES = { force: [0, 1], pan: [-1, 1], n: [0, 20], rang: [0, 3], gros: [0, 1] };
  function jouer(nom, options) {
    if (!x || !EFFETS[nom] || cache || !horsLigne && x.state !== 'running' && performance.now() - tReveil > 1500) return; const o = { ...options }; for (const k in LIMITES) if (o[k] !== undefined) { if (Number.isFinite(o[k])) o[k] = borne(o[k], ...LIMITES[k]); else delete o[k]; }
    const t = maintenant() + .004, a = dernierSon[nom];
    if (a && t - a.t < (ECART[nom] ?? .06) && !(nom === 'choc' && (o.force ?? .5) > a.f + .25)) return;
    dernierSon[nom] = { t, f: o.force ?? .5 }; EFFETS[nom](t, o);
  }

  /* ---------- ambiance et conduite ---------- */
  const AMBIANCES = { stade: [['foule', .31]], tokyo: [['pluie', .18], ['ville', .18]], touge: [['grillons', .075]], canyon: [['desert', .22]], boue: [['foret', .15], ['torrent', .05]], neige: [['ville', .17]], nuit: [['desert', .13]], garage: [['atelier', .2]] }; // neige et nuit : l'hiver, sans pluie ni grillons
  const hiver = () => typeof Saison !== 'undefined' && Saison.actuelle === 'hiver';
  /* Une boucle qui ne tourne que lorsqu'on l'entend : même muette, une source coûte du calcul.
     Si sa matière n'est pas encore calculée, elle entre dès qu'elle est prête. */
  class Lit {
    constructor(nom, dst) { this.nom = nom; this.g = gain(0, dst); this.s = null; this.repos = 0; }
    regler(v, tau = .06, taux = 0, tauT = .1) {
      const t = maintenant(); if (v > .0006) { this.repos = 0; if (!this.s && demander('b:' + this.nom)) { const s = this.s = x.createBufferSource(); s.buffer = boucle(this.nom); s.loop = true; if (taux) s.playbackRate.value = taux; s.connect(this.g); s.start(t, Math.random() * s.buffer.duration * .9); } } else { v = 0; if (this.s) { this.repos ||= t; if (t - this.repos > 1.5) this.arreter(); } }
      viser(this.g.gain, v, tau); if (taux && this.s) viser(this.s.playbackRate, taux, tauT);
    }
    arreter(d = 0) { if (!this.s) return; const s = this.s; this.s = null; s.stop(maintenant() + d); s.onended = () => s.disconnect(); }
    fermer() { this.g.gain.cancelScheduledValues(maintenant()); this.g.gain.setTargetAtTime(0, maintenant(), .2); const g = this.g, s = this.s; if (!s) return g.disconnect(); this.s = null; s.stop(maintenant() + 1.2); s.onended = () => g.disconnect(); }
  }
  function changerTheme(th) {
    theme = MOTEURS[th] ? th : 'stade'; for (const v of voix) v.fermer(); voix = []; lieu(theme); const t = maintenant();
    demander('m:' + theme); suivis.clear(); couvert = 0; ambiancer();
    prochainEvt = t + 3; if (!conduite) monterConduite();
  }
  // Ambiance du lieu, ou celle du garage. `pres` : public proche, entendu seulement devant les gradins et les grappes de spectateurs
  function ambiancer() {
    if (amb) for (const a of amb) a.l.fermer(); const L = auGarage ? AMBIANCES.garage : [...AMBIANCES[hiver() && theme === 'tokyo' ? 'neige' : hiver() && theme === 'touge' ? 'nuit' : theme], ['gradins', { stade: .26, tokyo: .15, touge: .12, canyon: .13, boue: .17 }[theme], 1]];
    amb = L.map(([n, v, pres]) => ({ l: new Lit(n, N.ambiance), v, pres, n }));
  }
  let auGarage = false, vitrine = null, tCourse = -99, couvert = 0, sous = null, joint = 0;
  /* Ce que dit le circuit autour du joueur : dans = 0..1 sous un long toit, vib = -1, 0 ou 1 (côté du vibreur), mur = 0..1 (proximité d'un bord) */
  function autour(T, v, V, t) {
    const R = { dans: 0, vib: 0, mur: 0, cote: 0 }; if (!T || !Number.isFinite(v.idx) || !T.N) return R; const i = v.idx, off = Number.isFinite(v.off) ? v.off : 0, hw = T.hw || 7.5; let pont = null;
    for (const k in T.toits || {}) { const [a, b] = T.toits[k], d = ((i - a) % T.N + T.N) % T.N, l = b - a; if (l > 14) { if (d <= l) R.dans = Math.max(R.dans, monter(0, 9, Math.min(d, l - d))); } else if (d <= l + 2) pont = k; }
    if (pont && pont !== sous && V > 14 && (v.alt || 0) < 3) jouer('sousPont', { force: borne(V / 55) }); sous = pont;
    R.cote = Math.sign(off); R.mur = v.alt > 1 ? 0 : monter(hw - 4.4, hw - 1.3, Math.abs(off)); if (theme === 'stade' && !v.air && Math.abs(off) > hw - 1.75 && Math.abs(T.K?.[i] || 0) > .012) R.vib = R.cote; // les roues mordent le bord intérieur
    // Tokyo : dalles de béton, un joint tous les 24 m, l'avant puis l'arrière
    if (theme === 'tokyo' && !v.air) { const q = Math.floor(i / 24); if (q !== joint) { joint = q; if (V > 6) for (const [d, a] of [[0, 1], [2.65 / V, .8]]) jouerTampon(frapper('tasBloc0'), { t: t + d, v: a * .13 * borne(V / 35), taux: .8 + Math.random() * .08, dst: N.effets }); } }
    return R;
  }
  /* Garage : on change de voiture, elle démarre, prend deux coups de gaz et se tait. Un vrai moteur du jeu, conduit par une petite partition. */
  function exposer(th) { finVitrine(); vitrine = { t: -.15, th, v: null, dem: false }; }
  function finVitrine() { if (vitrine?.v) { vitrine.v.audible = false; vitrine.v.couper(); vitrine.v.id = null; } vitrine = null; }
  function jouerVitrine(dt, t) {
    const q = vitrine; if (!q || pause) return; q.t += dt; if (!q.v) { if (q.t < 0 || !demander('m:' + q.th)) return; if (!q.dem) { q.dem = true; q.t = 0; jouerTampon(frapper('demarreur'), { t, v: .2, taux: DEMARREUR[q.th], dst: N.moteurs }); return; } if (q.t < .55) return; let v = voix.find(v => v.moi && v.th === q.th); if (!v) { v = new Voix(q.th, true); voix.push(v); } v.raz(); v.id = 'vitrine'; v.libre = false; v.audible = true; v.regime = v.M.ralenti * .6; q.v = v; }
    const u = q.t - .55, coup = (a, d, h) => u > a && u < a + d ? h : 0, j = Math.max(.12, coup(.06, .2, .4), coup(1, .32, .72), coup(1.75, .5, .95)); if (u > 4.2) return finVitrine();
    q.v.maj({ vf: 0, vl: 0, gaz: j > .12 ? 1 : 0, depart: j }, dt, { g: .46 * (1 - monter(2.9, 4.1, u)), pan: 0, doppler: 1, cockpit: false, sourd: 1 });
  }
  const DEMARREUR = { stade: 1.5, tokyo: 1.05, touge: 1.18, canyon: .9, boue: .72 };
  const DUR = ['vibreur', 'bord', 'plaq', 'toit', 'vent', 'roul', 'cris', 'gomme', 'grav', 'gerbe', 'racle', 'crampons', 'neige', 'autre', 'autreG'], MOU = ['succion', 'eclabousse', 'gue', 'caillasse'], LITS = [...DUR, ...MOU];
  function monterConduite() {
    const c = conduite = {}; c.ventF = biquad('lowpass', 500, .7, N.effets); c.vent = new Lit('vent', c.ventF); c.roulF = biquad('lowpass', 900, .5, N.effets); c.roul = new Lit('roulement', c.roulF);
    c.pan = x.createStereoPanner(); c.pan.connect(N.effets); c.pan.connect(N.jeuEnv); c.crisF = biquad('lowpass', 9000, .6, c.pan); c.cris = new Lit('crissement', c.crisF); for (const [k, n] of [['gomme'], ['grav', 'gravier'], ['racle']]) c[k] = new Lit(n || k, c.pan);
    c.autreP = x.createStereoPanner(); c.autreP.connect(biquad('lowpass', 4200, .5, N.effets)); c.autre = new Lit('crissement', c.autreP); c.autreG = new Lit('gravier', c.autreP);
    c.vibP = x.createStereoPanner(); c.vibP.connect(N.effets); c.vibreur = new Lit('vibreur', c.vibP); c.bord = new Lit('bord', c.vibP); c.plaq = new Lit('plaquettes', N.effets); c.toit = new Lit('pluieToit', N.effets); for (const k of ['gerbe', 'crampons', 'neige', ...MOU]) c[k] = new Lit(k, N.effets);
  }
  // Petits événements lointains, au hasard
  const LOINTAINS = {
    stade: [() => { for (const k of [0, .28]) ton({ t: maintenant() + k, f: 2300, f2: 2900, df: .12, d: .15, tenue: .1, v: .022, pan: .7, dst: N.jeu }); }, () => { const p = Math.random() - .5; for (const f of [233, 294, 349]) ton({ f, d: .2, tenue: .5, v: .018, type: 'sawtooth', a: .03, pan: p, dst: N.jeu }); }, () => foule(.3), () => { const t = maintenant(); [0, .5, 1, 1.25, 1.5].forEach(k => jouerTampon(O.frappe('clap'), { t: t + k, v: .07, taux: .9, fc: 2500, pan: -.5, dst: N.jeu })); }],
    tokyo: [() => { const t = maintenant(), p = Math.random() * 1.6 - .8; for (let k = 0; k < 4; k++) ton({ t: t + k * .55, f: k % 2 ? 640 : 850, d: .15, tenue: .4, v: .009, a: .05, type: 'triangle', pan: p, dst: N.jeu }); }, () => souffle({ f: 160, f2: 90, type: 'lowpass', a: 1.4, d: 2.4, v: .14, pan: -.5, dst: N.jeu }), () => { for (let k = 0; k < 6; k++) ton({ t: maintenant() + k * .24, f: k % 2 ? 1180 : 1480, d: .08, v: .012, pan: .6, dst: N.jeu }); }, () => { for (const f of [392, 494]) ton({ f, d: .1, tenue: .18, v: .014, type: 'square', pan: .8, dst: N.jeu }); }],
    touge: [() => { const t = maintenant(), p = Math.random() * 1.6 - .8; [0, .42, .6].forEach((k, i) => ton({ t: t + k, f: 392, f2: 350, d: .25, tenue: i === 2 ? .22 : .08, v: .03, a: .05, pan: p, dst: N.jeu })); }, () => jouerTampon(O.frappe('bord'), { v: .07, taux: .32, pan: -.7, dst: N.jeu }), () => souffle({ f: 1300, f2: 2600, q: .6, a: 1.2, d: 1.8, v: .035, pan: .4, dst: N.jeu })],
    canyon: [() => { const t = maintenant(), p = Math.random() * 1.4 - .7; ton({ t, f: 2900, f2: 1700, df: .9, d: .3, tenue: .6, v: .02, a: .03, type: 'triangle', pan: p, dst: N.jeu }); souffle({ t, f: 3200, f2: 1900, q: 9, a: .05, d: 1, v: .05, pan: p, dst: N.jeu }); }, () => { for (let k = 0; k < 26; k++) jouerTampon(O.frappe('shaker'), { t: maintenant() + k * .038, v: .035 * Math.sin(k / 26 * Math.PI), taux: 1.3, pan: .7, dst: N.jeu }); }, () => souffle({ f: 420, f2: 760, q: 7, a: 1.6, d: 1.8, v: .1, pan: -.4, dst: N.jeu })],
    // merle, coucou, pivert, corneille, gouttes, supporters au loin
    boue: [() => { const t = maintenant(), p = Math.random() * 1.6 - .8; let u = 0; for (let k = 0; k < 6; k++) { const f = 1700 + Math.random() * 1300, d = .07 + Math.random() * .1; ton({ t: t + u, f, f2: f * (.8 + Math.random() * .5), df: d, d: .06, tenue: d * .7, v: .016, a: .012, pan: p, dst: N.jeu }); u += d + .05 + Math.random() * .06; } }, () => { const t = maintenant(), p = Math.random() * 1.6 - .8; for (let k = 0; k < 3; k++) for (const [d, f] of [[0, 698], [.3, 554]]) ton({ t: t + k * 1.1 + d, f, d: .16, tenue: .1, v: .02, a: .02, pan: p, dst: N.jeu }); }, () => jouerTampon(frapper('pivert'), { v: .07, pan: -.6, fc: 3000, dst: N.jeu }),
      () => { const t = maintenant(); for (let k = 0; k < 3; k++) souffle({ t: t + k * .42, f: 1250, f2: 900, q: 5, a: .03, d: .2, v: .045, pan: .7, dst: N.jeu }); }, () => { const t = maintenant(); for (let k = 0; k < 7; k++) jouerTampon(frapper('goutte'), { t: t + Math.random() * 2.4, v: .02 + Math.random() * .04, taux: .7 + Math.random() * .9, pan: Math.random() * 1.6 - .8, dst: N.jeu }); }, () => sonnailles(.4), () => corne(maintenant(), .02, .6), () => foule(.3)],
  };

  const loin = (nom, v, o = {}) => () => { if (demander('s:' + nom)) jouerTampon(frapper(nom), { v, taux: .92 + Math.random() * .16, pan: Math.random() * 1.4 - .7, dst: N.jeu, ...o }); };
  LOINTAINS.stade.push(loin('helico', .1), loin('siffler', .035), loin('ouais', .1, { fc: 3000 })); LOINTAINS.tokyo.push(() => (hiver() ? loin('metro', .13) : loin('tonnerre', .3, { pan: 0 }))(), loin('metro', .15, { pan: 0 }));
  LOINTAINS.touge.push(loin('gong', .09), loin('tonnerre', .07, { fc: 260, pan: 0 })); LOINTAINS.canyon.push(loin('helico', .05, { fc: 900 })); LOINTAINS.boue.push(loin('tronconneuse', .035, { fc: 2200 }));
  LOINTAINS.garage = [loin('visseuse', .07), loin('visseuse', .05, { taux: .8 }), loin('outil', .05), loin('outil', .035, { taux: 1.4 }), loin('cliquet', .09, { taux: .75 }), loin('purge', .04)];

  function taire() { for (const v of voix) v.couper(); if (conduite) for (const k of LITS) conduite[k].regler(0, .1); finTension(); if (N.ambiance) viser(N.ambiance.gain, 0, .5); }

  // drift peut arriver en 0..1 ou en vrai/faux : dans ce cas, l'angle de glisse donne la force
  const angle = v => v.drift === true ? borne(Math.abs(v.vl || 0) / (Math.abs(v.vf || 0) + 3) * 1.7, .2, 1) : +v.drift || 0;
  /* ---------- sol, sauts, obstacles, drift au score ---------- */
  const suivis = new Map(), frolements = new WeakMap(), recus = new Map(); // mémoire par voiture ; côté de chaque objet ; chocs des images sautées
  const MATIERES = { baril: 'tole', bus: 'tole', conteneur: 'tole', voiture: 'metal', rocher: 'pierre', beton: 'pierre', tronc: 'bois', arbre: 'bois', caisse: 'bois', pneus: 'pneus', foret: 'bois' };
  let objets = [], moiPos = null, moiAvant = 0, tBanque = -9, tFoule = -9, tens = null;
  const typeSol = v => { const s = v.sol?.type || v.sol; return s === 'eau' || s === 'boue' ? s : ''; };
  // Ce que l'on vient de heurter : l'objet le plus proche, sinon le bord de la piste
  function matiereProche() {
    let best = 3.4, type = theme === 'boue' ? 'foret' : ''; if (moiPos) for (const o of objets) { const dx = moiPos.x - o.x, dy = moiPos.y - o.y; if (dx * dx + dy * dy > 200) continue; const c = Math.cos(o.h || 0), s = Math.sin(o.h || 0), d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - (o.L || 2) / 2), Math.max(0, Math.abs(dy * c - dx * s) - (o.l || 2) / 2)); if (d < best) { best = d; type = o.type; } } return type;
  }
  function froler(v, V, t, S) {
    const c = Math.cos(v.h), s = Math.sin(v.h); for (const o of objets) {
      const dx = o.x - v.x, dy = o.y - v.y; if (dx * dx + dy * dy > 196) continue; const lon = dx * c + dy * s, lat = dy * c - dx * s; let m = frolements.get(o); if (!m) frolements.set(o, m = {}); const av = m[v.id]; m[v.id] = lon; if (!(av > 0 && lon <= 0) || V < 11 || t - S.tBump < .35) continue;
      const a = (o.h || 0) - v.h, demi = Math.abs(Math.sin(a)) * (o.L || 2) / 2 + Math.abs(Math.cos(a)) * (o.l || 2) / 2, d = Math.abs(lat) - demi - .9; if (d < 2.6 && (v.alt || 0) < (o.haut || 1) + 1.5) jouer('frole', { force: borne(V / 45) * (1 - .6 * borne(d / 2.6)), gros: ['bus', 'conteneur', 'arbre', 'rocher'].includes(o.type) ? 1 : 0, pan: borne(-lat / 2.5, -.8, .8) });
    }
  }
  // Rend la mémoire d'une voiture, à jour : temps de vol, entrée dans une zone, réception. loin : { g, pan } pour les autres pilotes
  function suivre(v, dt, t, V, loin) {
    let S = suivis.get(v.id); if (!S) suivis.set(v.id, S = { vol: 0, sol: typeSol(v), tBump: -9, chaine: 0, idx: 0, pts: 0, base: 0, calme: 0, glisse: 0 }); const g = loin ? loin.g : 1, pan = loin ? loin.pan : 0; if (v.bump > 1.5) S.tBump = t;
    if (v.air) { const a = S.vol; S.vol = v.vol > 0 ? v.vol : S.vol + dt; if (!loin && a < .13 && S.vol >= .13 && V > 9) jouer('envol', { force: borne(V / 45) }); }
    else { const c = v.choc > 0 ? v.choc : S.vol > .14 ? S.vol * 4.9 : 0; if (c > 1.3 && V > 1 && g > .12) { const f = borne((c - 1) / 11); if (loin) jouerTampon(frapper('reception'), { t, v: (.15 + .5 * f) * g, taux: 1.2 - .3 * f, pan, dst: N.jeu }); else { jouer('reception', { force: f, sol: typeSol(v) }); if (S.vol > .5 && t - tFoule > 2) { tFoule = t; foule(borne(.35 + S.vol * .45), S.vol > 1.1); } } } S.vol = 0; }
    v.envol = v.air ? monter(.05, .22, S.vol) : 0; const sol = v.sol = v.air ? '' : typeSol(v);
    if (sol && sol !== S.sol && V > 3) { const n = sol === 'eau' ? 'gue' : 'plouf', f = borne(V / 30); if (!loin) jouer(n, { force: f }); else if (g > .15) jouerTampon(frapper(sol === 'eau' ? 'gerbeEau' : 'plouf'), { t, v: (.12 + .3 * f) * g, pan, dst: N.jeu }); } if (!v.air) S.sol = sol; v.patine = borne(1 - V / 22); return S;
  }
  /* Drift au score. Le multiplicateur monte : notes. Plus de glisse : la tension monte jusqu'à la fin du délai. Fin : banque ou cassure. */
  function compter(v, S, dt, t) {
    const ch = +v.chaine || 0, pts = +v.pts || 0; if (!ch && !S.chaine) { S.base = pts; return 0; } if (pts < S.pts - 1) { S.chaine = S.idx = S.calme = 0; S.base = S.pts = pts; return 0; } // nouvelle course
    const idx = Math.round(((+v.mult || 1) - 1) * 2), fin = !ch || ch < S.chaine * .5; if (S.close) { if (ch !== S.chaine) S.close = false; else return 0; }
    if (!v.air) S.calme = ch > S.chaine ? 0 : S.calme + dt; const fige = S.calme > 1.4 || v.fini;
    if (fin || fige) {
      const gain = Math.max(S.chaine, S.pts - S.base); if (S.chaine > 40 && t - S.tBump < .3) { tBanque = t; jouer('cassure', { force: borne(S.chaine / 3500) }); } else if (gain > 120) { tBanque = t; jouer('banque', { force: borne(Math.log2(1 + gain / 300) / 6) }); }
      S.chaine = ch; S.idx = 0; S.base = pts; S.calme = 0; S.pts = pts; S.close = fige && ch > 0; return 0;
    }
    if (idx > S.idx) jouer('palier', { n: Math.min(8, idx) }); S.idx = idx; S.chaine = ch; S.pts = pts; if (ch < 60 || v.air) return 0; return S.calme > .02 ? borne(Number.isFinite(v.hold) ? 1 - v.hold / HOLD : S.calme / HOLD) : 0;
  }
  // Chaîne en danger : note qui grimpe d'une quinte et battement de plus en plus serré
  function tendre(u, t) {
    if (u < .12) return finTension(); if (!tens) { const g = gain(0, N.jeu), f = biquad('lowpass', 900, 3, g), o = x.createOscillator(), p = x.createOscillator(); o.type = 'sawtooth'; p.type = 'triangle'; o.connect(f); p.connect(f); o.start(); p.start(); tens = { o, p, g, f, bat: 0, r: O.hz(racine(48)) }; }
    const T = tens, f = T.r * 2 ** (7 * u / 12); viser(T.o.frequency, f, .02); viser(T.p.frequency, f * 2.005, .02); viser(T.f.frequency, 500 + 3200 * u * u, .03); viser(T.g.gain, .012 + .075 * u ** 1.6, .03);
    if (t >= T.bat) { T.bat = t + .13 - .075 * u; ton({ t, f: O.hz(gamme(7) + Math.round(u * 7)), d: .035, v: .04 + .08 * u, type: 'triangle', dst: N.jeu }); }
  }
  function finTension() { if (!tens) return; const T = tens, t = maintenant(); tens = null; T.g.gain.cancelScheduledValues(t); T.g.gain.setTargetAtTime(0, t, .02); for (const o of [T.o, T.p]) o.stop(t + .15); T.o.onended = () => T.g.disconnect(); }

  // Ce qu'une voiture peut valoir au pire. Tout ce qui vient d'ailleurs (réseau, rejeu, physique en déroute) passe par ici.
  const BORNES = { x: [-1e5, 1e5], y: [-1e5, 1e5], h: [-1e4, 1e4], vf: [-150, 150], vl: [-100, 100], gaz: [-1, 1], bump: [0, 60], choc: [0, 60], drift: [0, 1], brule: [0, 1], depart: [0, 1.1], vol: [0, 30], alt: [-10, 200], combo: [0, 1e7], pts: [0, 1e9], mult: [1, 5], chaine: [0, 1e9], hold: [0, 10] };
  function borner(o) { for (const k in BORNES) if (o[k] !== undefined) { const v = +o[k], [a, b] = BORNES[k]; o[k] = Number.isFinite(v) ? borne(v, a, b) : borne(0, a, b); } return o; }

  function image(e) {
    if (!x || !e) return; if (!horsLigne && x.state !== 'running') { derniere = performance.now(); return; } // contexte suspendu : rien ne s'empile, rien n'éclate au retour
    derniere = horsLigne ? 0 : performance.now(); const tension = borne(e.tension); Music.tension = Math.max(tension, elan); if (e.course) Music.final = !!e.final; acc += borne(e.dt, 0, .25);
    if (acc < (allege.oui ? .024 : .011)) { for (const v of e.voitures || []) if (v.bump > 1 || v.choc > 0) { const r = recus.get(v.id) || recus.set(v.id, { bump: 0, choc: 0 }).get(v.id); r.bump = Math.max(r.bump, v.bump || 0); r.choc = Math.max(r.choc, v.choc || 0); } return; } const dt = Math.min(.1, acc); acc = 0;
    const th = MOTEURS[e.theme] ? e.theme : 'stade', gar = !e.course && Music.nom === 'garage', change = th !== theme; if (gar !== auGarage) { auGarage = gar; if (!gar) finVitrine(); if (!change) ambiancer(); } if (change) { vitrine = null; changerTheme(th); if (gar) exposer(th); }
    const t = maintenant(), L = (e.voitures || []).map(v => { const r = recus.get(v.id); const o = { ...v, drift: angle(v), bump: Math.max(v.bump || 0, r?.bump || 0), choc: Math.max(v.choc || 0, r?.choc || 0) }; return borner(o); }), E = borner({ x: 0, y: 0, h: 0, ...(e.oreille || L.find(v => v.moi)) }), roule = !!e.course; if (roule) { if (maintenant() - tCourse > 4 && !horsLigne) { const m = L.find(v => v.moi); if (m && Math.abs(m.vf || 0) < 1) jouerTampon(frapper('demarreur'), { v: .13, taux: DEMARREUR[th], dst: N.moteurs }); } tCourse = maintenant(); } recus.clear(); objets = e.objets || []; if (!roule) elan = 0;
    if (!roule) { for (const v of voix) if (v !== vitrine?.v) v.couper(); if (gar) jouerVitrine(dt, maintenant()); tunnel(0, maintenant()); for (const k of LITS) conduite[k].regler(0, .12); finTension(); suivis.clear(); }
    viser(N.ambiance.gain, pause ? .3 : roule ? 1 : .45, .6);
    if (typeof Decor !== 'undefined' && Decor.public && !Decor.public.reaction) Decor.public.reaction = (nom, f) => { if (amb && nom === 'drift' && f > .3 && maintenant() - tFoule > 3) foule(f * .7, f > .75); }; // un beau dérapage devant le public
    const pres = monde(); if (!roule) couvert = 0;
    const mv = allege.oui ? .72 : 1; // boucles sur une seule voie : elles s'ajoutent dans les deux oreilles
    reactionFoule *= Math.exp(-dt * .45); amb.forEach(a => a.l.regler(a.v * mv * (1 - .85 * couvert) * (a.pres ? (roule ? pres ** 1.5 * (.8 + .6 * reactionFoule) : 0) : a.n === 'foule' ? .5 + .35 * pres + .5 * tension + reactionFoule * .9 : 1) * (E.cockpit ? .6 : 1) * (roule ? 1 - .5 * borne((moiAvant - 8) / 40) : 1), .25)); // à grande vitesse, le vent couvre le lieu
    if (t > prochainEvt && !pause) { const l = LOINTAINS[gar ? 'garage' : th]; if (couvert < .3) l[Math.random() * l.length | 0](); prochainEvt = t + (gar ? 3 : 5) + Math.random() * 9; }
    if (!roule) { oreille.pret = false; moiAvant = 0; return; }

    // vitesse de l'oreille, pour l'effet Doppler
    if (oreille.pret) { const vx = (E.x - oreille.x) / dt, vy = (E.y - oreille.y) / dt, k = Math.min(1, dt * 12); if (Math.hypot(vx, vy) < 130) { oreille.vx += (vx - oreille.vx) * k; oreille.vy += (vy - oreille.vy) * k; } } oreille.x = E.x; oreille.y = E.y; oreille.pret = true;
    const moi = L.filter(v => v.moi).sort((a, b) => a.moi - b.moi).slice(0, 4), autres = L.filter(v => !v.moi && !v.mort).map(v => ({ v, d: Math.hypot(v.x - E.x, v.y - E.y) })).filter(q => q.d < 130).sort((a, b) => a.d - b.d).slice(0, allege.oui ? 3 - Math.min(2, moi.length) : 6 - Math.max(1, moi.length));
    joueurs = Math.max(1, moi.length); const vus = new Set();
    const prendre = (id, m) => { let q = voix.find(v => v.id === id && v.moi === m && !v.pris); if (!q) { q = voix.find(v => v.libre && v.moi === m) || voix.find(v => v.moi === m && !voulus.has(v.id)); if (!q) { if (!demander('m:' + th)) return null; if (voix.filter(v => v.moi === m).length >= (m ? 4 : 5)) return null; q = new Voix(th, m); voix.push(q); } q.raz(); q.id = id; q.neuf = true; } q.libre = false; vus.add(q); return q; };
    const voulus = new Set([...moi.map(v => v.id), ...autres.map(q => q.v.id)]), ch = Math.cos(E.h || 0), sh = Math.sin(E.h || 0);
    for (const v of moi) v.suivi = suivre(v, dt, t, Math.hypot(v.vf || 0, v.vl || 0)); moiPos = moi[0] && { x: moi[0].x, y: moi[0].y };
    moi.forEach((v, i) => {
      const q = prendre(v.id, true); if (!q) return; q.audible = !v.mort; const pan = joueurs > 1 ? (i / (joueurs - 1) - .5) * 1.1 : 0; if (q.neuf) { const V = Math.abs(v.vf || 0), G = q.M.allures; while (q.rapport < G.length - 1 && V > G[q.rapport] * .85) q.rapport++; q.neuf = false; }
      q.maj(v, dt, { g: .54 / Math.sqrt(joueurs), pan, doppler: 1, cockpit: !!E.cockpit, sourd: 1 });
    });
    for (const { v, d } of autres) {
      const q = prendre(v.id, false); if (!q) continue; const dx = (v.x - E.x) / Math.max(d, .5), dy = (v.y - E.y) / Math.max(d, .5), co = Math.cos(v.h), si = Math.sin(v.h), vx = v.vf * co - (v.vl || 0) * si, vy = v.vf * si + (v.vl || 0) * co;
      const s = vx * dx + vy * dy, o = oreille.vx * dx + oreille.vy * dy, dop = borne((343 + o * 1.4) / (343 + s * 1.4), .72, 1.4), droite = dx * sh - dy * ch, devant = dx * ch + dy * sh;
      suivre(v, dt, t, Math.abs(v.vf || 0), { g: 1 / (1 + (d / 9) ** 1.4), pan: borne(droite * Math.min(1, d / 5) * .85, -.9, .9) });
      if (q.neuf) { const V = Math.abs(v.vf || 0), G = q.M.allures; while (q.rapport < G.length - 1 && V > G[q.rapport] * .85) q.rapport++; q.neuf = false; }
      q.maj(v, dt, { g: .56 / (1 + (d / 9.5) ** 1.35), pan: borne(droite * Math.min(1, d / 5) * .85, -.9, .9), doppler: dop, cockpit: false, sourd: (devant < 0 ? .75 : 1) * (E.cockpit ? .4 : 1) / (1 + d / 60) });
      const p = avant.get(v.id); if (p !== undefined && p > 0 !== devant > 0 && d < 9 && Math.abs(s - o) + Math.hypot(vx - oreille.vx, vy - oreille.vy) > 9 && t - (q.tFrole || -9) > 1) { q.tFrole = t; souffle({ t, f: 1500, f2: 500, q: .7, a: .06, d: .28, v: .13, pan: borne(droite, -.9, .9), dst: N.jeu }); } avant.set(v.id, devant);
      if (v.bump > 3 && d < 45 && t - (q.tBump || -9) > .4) { q.tBump = t; jouerTampon(frapper('chocMoyen' + (Math.random() * 2 | 0)), { t, v: borne(v.bump / 14) * .3 / (1 + d / 10), pan: borne(droite, -.9, .9), dst: N.jeu }); }
    }
    // les pneus des autres : seul le dérapage le plus présent s'entend, à sa place
    let cg = 0, cp = 0, cs = 1; for (const { v, d } of autres) { if (v.air || d > 70) continue; const a = Math.hypot(v.vf || 0, v.vl || 0), q = Math.max(v.drift || 0, monter(2.5, 11, Math.abs(v.vl || 0)), (v.brule || 0) * 1.1) * (v.brule > .05 ? 1 : monter(4, 14, a)) / (1 + (d / 9) ** 1.5); if (q > cg) { cg = q; cp = borne(((v.x - E.x) * sh - (v.y - E.y) * ch) / Math.max(d, .5) * Math.min(1, d / 5) * .85, -.9, .9); cs = typeSol(v) ? 0 : 1; } }
    const dur = !hiver() && (th === 'stade' || th === 'tokyo' || th === 'touge'), aut = conduite; viser(aut.autreP.pan, cp, .06); aut.autre.regler(!allege.oui && dur && cs ? .2 * cg : 0, .07, .86 + .12 * cg); aut.autreG.regler(allege.oui || dur && cs ? 0 : .3 * cg, .07, .95);
    for (const q of voix) if (!vus.has(q)) q.couper(); if (avant.size > 80) avant.clear();

    // pneus, vent, route : ce que vit la voiture du joueur (ou la plus rapide des deux)
    let V = 0, Vsol = 0, glisse = 0, bump = 0, combo = 0, gl = 0, long = 0, serre = 0, vib = 0, mur = 0, cote = 0, dans = 0, boue = 0, eau = 0, vase = 0, haut = 0, danger = 0, multi = 0; elan = 0;
    for (const v of moi) {
      if (v.mort) continue; const S = v.suivi, a = Math.hypot(v.vf || 0, v.vl || 0), terre = 1 - v.envol, lat = monter(2.2, 11, Math.abs(v.vl || 0)), pat = v.gaz > .8 && a > .4 && a < 10 ? .45 * (1 - a / 10) : v.gaz < -.7 && a > 14 ? .22 : 0; V = Math.max(V, a); haut = Math.max(haut, v.envol * borne(a / 25)); bump = Math.max(bump, v.bump || 0);
      let g = Math.max(v.drift || 0, lat, v.hb && a > 8 ? .7 : 0) * monter(3, 13, a) * terre; if (v.brule > .05 && v.sol !== 'boue') g = Math.max(g, .32 + .5 * v.brule); S.glisse = g > .25 ? S.glisse + dt : Math.max(0, S.glisse - dt * 3); const roue = v.gaz > .3 ? v.gaz * (1 - borne(a / 26)) : 0;
      if (v.sol === 'boue') { boue = Math.max(boue, monter(.5, 24, a) * .75 + .25 * g, roue * .7); vase = Math.max(vase, g, roue); } else if (v.sol === 'eau') eau = Math.max(eau, monter(1, 24, a) * (.85 + .15 * g), roue * .3); else { Vsol = Math.max(Vsol, a * terre); gl = Math.max(gl, g, pat * terre); if (Math.sign(v.vl || 0) * g !== 0 && Math.abs(g) > Math.abs(glisse)) glisse = Math.sign(v.vl) * g; long = Math.max(long, S.glisse); }
      const A = autour(moi.indexOf(v) ? null : e.piste, v, a, t); dans = Math.max(dans, A.dans); if (A.mur > mur) { mur = A.mur; cote = A.cote; } if (A.vib) { vib = 1; cote = A.vib; }
      if (terre > .5 && v.sol !== 'boue') { const f = v.gaz < -.2 && (v.vf || 0) > 1.5 ? borne(-v.gaz) : 0; serre = Math.max(serre, f); S.serre = f > .3 && a > 12 ? S.serre + dt || dt : f > .3 ? S.serre || 0 : (S.serre > .5 && th === 'boue' && jouerTampon(frapper('purge'), { t, v: .09, dst: N.effets }), 0); } if (v.hb && !S.hb && a > 3) jouerTampon(frapper('cliquet'), { t, v: E.cockpit ? .2 : .1, dst: N.effets }); S.hb = !!v.hb;
      if (th === 'tokyo' && !hiver() && !v.air && a > 14 && dans < .2 && Math.random() < dt * a * .009) jouerTampon(frapper('gerbeEau'), { t, v: .035 + .06 * Math.random() * borne(a / 45), taux: 1.5 + Math.random() * .5, pan: Math.random() < .5 ? -.45 : .45, dst: N.effets }); // une flaque
      if (objets.length) froler(v, a, t, S); danger = Math.max(danger, compter(v, S, dt, t)); if (S.chaine) { multi = Math.max(multi, S.idx); elan = Math.max(elan, .4 + .6 * S.idx / 8); } else if (v.chaine === undefined || !v.chaine) combo = Math.max(combo, v.combo || 0);
      const id = 'pad' + v.id, p = avant.get(id); if (v.pad && !p) jouer('turbo'); avant.set(id, v.pad ? 1 : 0);
    }
    tendre(danger, t); moiAvant = V;
    const c = conduite, u = borne(V / 75), w = borne(Vsol / 75), ck = E.cockpit ? 1 : 0, froid = hiver(), piste = th === 'boue' ? [.03, froid ? .3 : .5, .1] : froid ? { stade: [.16, .16, .05], tokyo: [.2, .12, .22], touge: [.14, .18, 0], canyon: [.1, .3, 0] }[th] : { stade: [1, 0, 0], tokyo: [.6, 0, .85], touge: [1, .1, 0], canyon: [.3, .85, 0] }[th]; // [gomme qui crie, gravier, eau projetée]
    couvert += (dans - couvert) * Math.min(1, dt * 14); tunnel(couvert, t); viser(N.revDst.gain, 1 - .55 * couvert, .1);
    c.vibreur.regler(vib ? mv * .22 * monter(2, 14, V) * (ck ? 1.35 : 1) : 0, .025, borne(V / 16, .2, 4.5), .04); const pres2 = Math.max(mur, .5 * couvert); c.bord.regler(mv * .85 * pres2 * u ** 1.6 * (ck ? .55 : 1) * (th === 'boue' ? .6 : 1), .07, borne(V / 26, .35, 2.6), .06); viser(c.vibP.pan, borne(-cote * .5 * Math.max(vib, mur) * (1 - couvert * .5), -.6, .6), .08); // off > 0 : à gauche
    c.plaq.regler(serre * (.075 + .09 * (1 - u)) * (ck ? 1.3 : 1), serre ? .04 : .05, { stade: 1.22, tokyo: 1, touge: 1.05, canyon: .92, boue: .74 }[th] * (.9 + .16 * w)); c.toit.regler(ck && th === 'tokyo' && !froid ? .22 * (1 - couvert) : 0, .1);
    c.neige.regler(froid ? .2 * monter(1.5, 22, Vsol) + .34 * gl : 0, .06, .72 + .45 * w + .2 * gl);
    c.vent.regler(mv * .36 * u ** 1.9 * (ck ? .75 : 1) + mv * .2 * haut * (ck ? .6 : 1), .08); viser(c.ventF.frequency, (260 + 3400 * u ** 1.5 + 900 * haut) * (ck ? .45 : 1), .1);
    c.roul.regler(mv * .2 * w ** .8 * (th === 'canyon' ? 1.35 : 1) * (ck ? 1.35 : 1), .06, .7 + .7 * u); viser(c.roulF.frequency, 260 + 1500 * u, .1);
    // glisse longue : le cri s'efface au profit du grondement de la gomme, et ne tient jamais la même note
    const tenue = monter(.6, 2.2, long), vague = Math.sin(t * .83) * .5 + Math.sin(t * 2.17 + 1) * .3 + Math.sin(t * 5.3) * .2, cri = piste[0] * gl ** 1.3 * (ck ? .7 : 1);
    c.cris.regler(cri * .28 * (1 - .58 * tenue) * (1 + .22 * vague * tenue), .045, .8 + .22 * gl + .22 * u + .07 * vague * tenue - .1 * tenue, .08); viser(c.crisF.frequency, 9000 - 5600 * tenue, .15); c.gomme.regler((.12 + .34 * tenue) * cri, .07, .72 + .5 * u + .2 * gl + .06 * vague, .12); viser(c.pan.pan, borne(glisse * .25, -.3, .3), .1);
    c.grav.regler(piste[1] * (.08 * w + .32 * gl) * (th === 'boue' ? .8 : 1), .05, .8 + .5 * u); c.gerbe.regler(piste[2] * (.11 * w ** 1.3 + .13 * gl), .07); c.racle.regler(bump > .02 && V > 2 ? borne(.05 + bump * .03 + u * .16, 0, .3) : 0, bump > .02 ? .015 : .07);
    const terreux = th === 'boue' ? 1 : 0; c.crampons.regler(terreux * .17 * monter(2, 16, Vsol) * (1 - .4 * borne(Vsol / 50)) * (ck ? 1.4 : 1), .07, borne(Vsol / 10, .15, 5), .05); c.caillasse.regler((terreux * .13 * monter(5, 30, Vsol) + .1 * eau) * (1 + .8 * gl) * (ck ? 1.6 : 1), .08, .85 + .4 * u);
    c.succion.regler(.42 * boue * (ck ? .8 : 1), .06, .75 + .4 * borne(V / 30) + .25 * vase); c.eclabousse.regler(.24 * boue ** 1.2 * (.55 + .45 * vase) + .05 * eau, .05, .8 + .4 * borne(V / 30)); c.gue.regler(.4 * eau * (ck ? .7 : 1), .05, .75 + .45 * borne(V / 30));
    if (bump > 2.2) jouer('choc', { force: borne(bump / 16) });
    // hors du mode au score, chaque palier de drift fait monter une note : on a envie de tenir
    const pal = combo > 30 ? 0 : Math.floor(combo / .3); if (pal > palier && pal) { noteI('vibra', gamme(Math.min(4 + pal, 14)), { t, d: .06, v: .1 + Math.min(.1, pal * .012), r: .06, dst: N.jeu }); } palier = pal;
  }

  /* ---------- vie du module ---------- */
  /* Cinq fois par seconde. Outre le silence quand le jeu ne parle plus, elle guette deux pannes de l'iPhone : le contexte
     « interrupted » après un appel, Siri ou un réveil, et l'horloge qui reste figée alors que le contexte se dit en marche. */
  let montre = { t: -1, fige: 0, essai: 0 };
  function veiller() {
    if (!x || cache) return; if (x.state === 'closed') return renaitre(); if (x.state === 'running' && soigner()) return; if (theme && performance.now() - derniere > 350) taire(); const m = montre, t = performance.now();
    if (x.state !== 'running') { m.fige = 0; if (arme && dejaJoue && t - m.essai > 1500) { m.essai = t; x.resume()?.catch?.(() => {}); } return; }
    dejaJoue = true; if (x.currentTime !== m.t) { m.t = x.currentTime; m.fige = 0; return; } if (++m.fige === 8) { const c = x; c.suspend()?.then?.(() => c === x && !cache && c.resume()).catch?.(() => {}); } else if (m.fige >= 25) { m.fige = 0; renaitre(); }
  }
  let dejaJoue = false, tReveil = 0;
  /* Dernier filet. Une valeur non finie suffit à rendre muets pour de bon un filtre, une réverbération ou un compresseur.
     Dès que la sortie n'est plus lisible, tout le mixage est refait à neuf dans le même contexte : les sons calculés sont gardés,
     la musique reprend à sa place, les moteurs reviennent à l'image suivante. Si cela se répète, on repart d'un contexte neuf. */
  let soins = 0, tSoins = [], tampon = null;
  function soigner() {
    if (!x || !N.sonde) return false; tampon ||= new Float32Array(256); N.sonde.getFloatTimeDomainData(tampon); let s = 0; for (const v of tampon) s += v; if (Number.isFinite(s)) return false;
    const t = horsLigne ? x.currentTime * 1000 : performance.now(); tSoins = tSoins.filter(q => t - q < 10000); if (tSoins.length && t - tSoins[tSoins.length - 1] < 300) return false;
    soins++; tSoins.push(t); console.info('son : filtre en panne, mixage refait'); if (tSoins.length > 4 && !horsLigne) { tSoins = []; renaitre(); } else refaire(); return true;
  }
  function refaire() {
    const v = N, a = amb, c = conduite, L = voix; if (tens) for (const o of [tens.o, tens.p]) o.stop();
    v.av.disconnect(); v.clip.disconnect(); v.general.disconnect(); for (const q of L) for (const s of q.sources) try { s.stop(); } catch { /* pas commencée */ }
    for (const l of [...(a || []).map(q => q.l), ...(c ? LITS.map(k => c[k]) : [])]) l.arreter();
    N = {}; voix = []; theme = null; amb = conduite = tens = vitrine = null; const e = gain(1); Music.refaire(e); construire(); e.connect(N.musique); if (pause) Son.pause(true);
  }
  // Repart d'un contexte neuf, avec la même musique
  function renaitre() { const m = Music.nom, c = x; x = null; c.onstatechange = null; c.close()?.catch?.(() => {}); attente = m; montre = { t: -1, fige: 0, essai: 0 }; reveiller(); }
  /* iPhone et bouton silencieux : par défaut le jeu le respecte et laisse jouer la musique du téléphone, comme un jeu de l'App Store.
     Son.silencieux(true) : le son sort quand même. Depuis iOS 16.4 ; sans effet ailleurs. */
  let forcer = false; function seance() { try { if (typeof navigator !== 'undefined' && navigator.audioSession) navigator.audioSession.type = forcer ? 'playback' : 'ambient'; } catch { /* refusé */ } }
  /* Chantier : tout ce qui est long à calculer, par petits morceaux. Ce qui est demandé passe devant.
     demander('m:touge') ou demander('b:vent') : vrai si c'est prêt, sinon c'est mis en tête de file.
     Clés : m moteur, b boucle, s frappe, l lieu (réverbération), f et i batterie et instruments de la musique. */
  const faits = new Set(); let chantier = [], ouvrier = 0;
  const taches = cle => { const [g, n, m] = cle.split(':'); return g === 'm' ? banque(n, true) : [() => g === 'b' ? boucle(n) : g === 'l' ? salle(n) : g === 'f' ? O.frappe(n) : g === 'i' ? O.instrument(n, +m) : frapper(n)]; };
  const lancerOuvrier = ms => { if (!ouvrier) ouvrier = setTimeout(travailler, ms); };
  function demander(cle) { if (horsLigne || faits.has(cle)) return true; const i = chantier.findIndex(c => c.cle === cle); if (i < 0) { if (!enCours.has(cle)) chantier.unshift({ cle, T: taches(cle), presse: true }); } else if (!chantier[i].presse) { const [c] = chantier.splice(i, 1); c.presse = true; chantier.unshift(c); } if (atelier) distribuer(); else lancerOuvrier(5); return false; }
  function travailler() {
    ouvrier = 0; if (atelier) return distribuer(); const c = chantier[0]; if (!c || !x) return; if (!cache) { c.T.shift()?.(); if (!c.T.length) { faits.add(c.cle); chantier = chantier.filter(q => q !== c); } }
    if (chantier.length) ouvrier = setTimeout(travailler, cache ? 400 : c.presse ? 12 : allege.oui ? 70 : 25);
  }

  /* Atelier : un Web Worker relit audio.js et music.js et fait ces calculs sur un autre coeur. La page ne reçoit que des tableaux finis.
     Il ouvre dès le chargement et prépare le menu avant même le premier geste ; il ferme quand tout est prêt.
     Sans réponse ou refusé : `atelier` reste nul et travailler() fait tout ici. */
  const enCours = new Set(), avance = []; let atelier = null, lancee = 0;
  const cles = () => { const L = [...Music.cles(), ...['vent', 'roulement', 'crissement', 'gomme', 'bruit', 'gravier', 'racle'].map(n => 'b:' + n), ...Object.keys(FRAPPES).map(n => 's:' + n)]; if (!allege.oui) L.push(...Object.keys(MOTEURS).map(n => 'm:' + n), ...Object.keys(BOUCLES).map(n => 'b:' + n), 'l:tunnel'); return [...new Set(L)]; };
  function distribuer() { while (x && atelier && enCours.size < 2 && chantier.length) { const c = chantier.shift(); enCours.add(c.cle); atelier.w.postMessage({ k: 'fais', cle: c.cle, sr: x.sampleRate, leger: allege.oui, lancee }); } if (atelier && x && !allege.oui && !chantier.length && !enCours.size) { atelier.w.terminate(); atelier = null; ouvrirPlusTard = true; } }
  let ouvrirPlusTard = false;
  // une réverbération n'accepte que la cadence exacte du contexte : sinon elle est refaite ici
  function ranger(P) { for (const { cle, voies, sr, regime } of P) if (!Music.memo[cle]) Music.reserve.set(cle, () => { if (sr !== x.sampleRate && /^(lieu|menus$|salle$)/.test(cle)) return null; const b = x.createBuffer(voies.length, voies[0].length, sr); voies.forEach((v, k) => b.copyToChannel(v, k)); return regime ? { buf: b, regime } : b; }); }
  // Avant de brancher le contexte : ce que l'atelier a préparé pendant le chargement
  let avanceFaite = [], legerRange = null;
  function deballer() { avanceFaite = []; if (legerRange !== allege.oui) Music.reserve.clear(); legerRange = allege.oui; for (const m of avance) if (m.leger === allege.oui && !m.erreur) { ranger(m.P); avanceFaite.push(m.cle); } avance.length = 0; }
  function recevoir(m) {
    if (m.k !== 'fait') return; if (!x) { if (m.lancee === lancee) avance.push(m); return; } if (m.lancee !== lancee) return; enCours.delete(m.cle);
    try { if (m.erreur) throw Error(m.erreur); ranger(m.P); faits.add(m.cle); } catch (e) { console.warn('atelier du son', e.message); perdre(m.cle); return; } distribuer();
  }
  // L'atelier est tombé : ce qu'il faisait revient dans la page
  function perdre(cle) { try { atelier?.w.terminate(); } catch { /* déjà fermé */ } atelier = null; for (const c of new Set([...enCours, ...(cle ? [cle] : [])])) chantier.unshift({ cle: c, T: taches(c) }); enCours.clear(); if (x) lancerOuvrier(25); }
  async function embaucher() {
    if (usine || horsLigne || atelier || typeof Worker === 'undefined' || typeof document === 'undefined' || !ICI) return; const mus = document.querySelector('script[src*="music.js"]')?.src; if (!mus) return;
    const essayer = (source, charge) => new Promise(ok => { let w, fini = false; const rendre = v => { if (fini) return; fini = true; clearTimeout(d); if (!v) try { w?.terminate(); } catch { /* déjà fermé */ } ok(v); }, d = setTimeout(() => rendre(null), 6000); try { w = new Worker(source); w.onerror = q => { q.preventDefault?.(); rendre(null); }; w.onmessage = q => { if (q.data.k === 'pret') rendre(w); }; w.postMessage({ k: 'debut', mus: charge }); } catch { rendre(null); } });
    // comme l'équipe des IA : le fichier du site, un petit script qui le charge, ou tout le code recopié
    const bout = L => URL.createObjectURL(new Blob(L, { type: 'text/javascript' })); let w = await essayer(ICI, mus);
    if (!w) try { const u = bout([`importScripts(${JSON.stringify(ICI)})`]); w = await essayer(u, mus); URL.revokeObjectURL(u); } catch { /* refusé */ }
    if (!w) try { const L = await Promise.all([mus, ICI].map(a => fetch(a).then(r => { if (!r.ok) throw 0; return r.text(); }))), u = bout([L[0], '\n', L[1]]); w = await essayer(u, ''); URL.revokeObjectURL(u); } catch { /* refusé */ }
    if (!w) return; atelier = { w }; w.onmessage = q => recevoir(q.data); w.onerror = q => { q.preventDefault?.(); perdre(); };
    // pas encore de contexte : on prépare d'avance à 48 kHz. Un tampon porte sa propre cadence, il sera juste même si la carte son en a une autre.
    if (!x) { allege.oui = allege.choix === 'auto' ? telephone() : allege.choix; w.postMessage({ k: 'avance', cles: ['l:salle', 'l:menus', 'l:menu', ...cles()], sr: 48000, leger: allege.oui, lancee }); } else distribuer();
  }
  // Sur téléphone, on ne prépare que ce qui sert partout ; chaque monde se calcule à l'entrée
  function prechauffer() {
    faits.clear(); enCours.clear(); for (const c of avanceFaite) faits.add(c); avanceFaite = []; lancee++; atelier?.w.postMessage({ k: 'stop' });
    chantier = cles().filter(c => !faits.has(c)).map(cle => ({ cle, T: taches(cle) })); clearTimeout(ouvrier); ouvrier = 0; if (atelier) distribuer(); else { lancerOuvrier(250); if (ouvrirPlusTard) { ouvrirPlusTard = false; embaucher(); } }
  }

  /* Déverrouillage : iOS n'accepte le son que depuis la fin d'un toucher, un clic ou une touche, et le coupe
     après un appel ou une mise en veille. On écoute donc les gestes tant que le contexte ne tourne pas. */
  const GESTES = ['touchend', 'pointerup', 'click', 'keydown']; let arme = false;
  function armer() { if (arme || typeof document === 'undefined') return; arme = true; for (const g of GESTES) document.addEventListener(g, deverrouiller, { capture: true, passive: true }); }
  function desarmer() { if (!arme) return; arme = false; for (const g of GESTES) document.removeEventListener(g, deverrouiller, { capture: true }); }
  function deverrouiller() {
    if (!x || horsLigne || cache) return; if (x.state === 'running') return desarmer();
    try { const s = x.createBufferSource(); s.buffer = x.createBuffer(1, 1, 22050); s.connect(x.destination); s.start(0); } catch { /* contexte fermé */ } const c = x; c.resume()?.then?.(() => { if (c === x && c.state === 'running') desarmer(); }, () => {});
  }
  if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => Son.silence(document.hidden)); addEventListener('pagehide', () => { if (x && !horsLigne) { cache = true; appliquer('general', 0); x.suspend()?.catch?.(() => {}); } }); addEventListener('pageshow', () => { if (!document.hidden) Son.silence(false); }); addEventListener('focus', () => { if (x && !horsLigne && !document.hidden && x.state !== 'running') Son.silence(false); }); }
  function telephone() { if (typeof navigator === 'undefined') return false; const n = navigator; return !!n.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(n.userAgent || '') || n.maxTouchPoints > 1 && /Mac/.test(n.platform || ''); }

  function reveiller(ctx) {
    try {
      if (!x) {
        if (ctx && typeof ctx.createGain !== 'function') ctx = null; horsLigne = !!ctx; tReveil = performance.now(); allege.oui = allege.choix === 'auto' ? !horsLigne && telephone() : allege.choix; NR = allege.oui ? 5 : 7; Music.delegue = horsLigne ? null : () => true; if (horsLigne) Music.reserve.clear(); else deballer();
        if (!horsLigne) seance(); x = ctx || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: allege.oui ? 'balanced' : 'interactive' }); O = Music.outils; const file = attente; attente = null;
        N = {}; voix = []; theme = null; amb = conduite = tens = vitrine = null; auGarage = false; couvert = 0; sous = null; tCourse = tOh = -99; elan = 0; tBanque = tFoule = tTas = tTasAutre = tTasFoule = -9; palier = 0; acc = 0; avant.clear(); suivis.clear(); recus.clear(); for (const k in dernierSon) delete dernierSon[k];
        const e = gain(1); Music.brancher(x, e, !horsLigne, allege.oui); construire(); e.connect(N.musique); // Music fournit les outils, il faut donc le brancher avant de construire
        if (!horsLigne) { const c = x; c.onstatechange = () => { if (c === x && c.state !== 'running' && !cache) armer(); }; clearInterval(minuterie); minuterie = setInterval(veiller, 200); prechauffer(); }
        if (pause) Son.pause(true); if (file) Music.jouer(file);
      }
      if (!horsLigne && x.state !== 'running' && !cache) { armer(); deverrouiller(); }
    } catch (e) { x = null; console.warn('son indisponible', e); }
  }
  // Change de version ; si le son tourne déjà, tout est reconstruit et la musique reprend
  function leger(oui) {
    if (oui === undefined) return allege.oui; allege.choix = oui === 'auto' || oui === null ? 'auto' : !!oui; const v = allege.choix === 'auto' ? telephone() : allege.choix;
    if (!x || horsLigne || v === allege.oui) { if (!x) allege.oui = v; return v; } renaitre(); return allege.oui;
  }
  /* Dans le worker : calcule une clé et rend les tableaux nouveaux, avec leur nom de mémoire */
  function fabriquer(cle, sr, leg) {
    if (!x || x.sampleRate !== sr || allege.oui !== leg) { allege.oui = leg; NR = leg ? 5 : 7; O = Music.outils; x = { sampleRate: sr, createBuffer: (n, length, q) => { const V = Array.from({ length: n }, () => new Float32Array(length)); return { numberOfChannels: n, length, sampleRate: q, duration: length / q, getChannelData: k => V[k], copyToChannel: (a, k) => V[k].set(a), voies: V }; } }; Music.atelier(x, leg); }
    const M = Music.memo; for (const k in M) delete M[k]; for (const f of taches(cle)) f(); return Object.entries(M).map(([k, v]) => { const b = v.buf || v; return { cle: k, voies: b.voies, sr: b.sampleRate, regime: v.regime || 0 }; });
  }
  if (typeof document !== 'undefined') setTimeout(embaucher, 0);
  let attente = null; // musique demandée avant le premier geste

  return {
    reveiller, image, jouer, tas, peaux: Object.keys(TAS), volumes, leger, silencieux(oui) { if (oui !== undefined) { forcer = !!oui; seance(); } return forcer; }, get iphone() { return typeof navigator !== 'undefined' && !!navigator.audioSession; },
    volume(quoi, v) { if (!(quoi in volumes) || !Number.isFinite(+v)) return; volumes[quoi] = borne(+v); if (x) appliquer(quoi); },
    musique(nom) { if (!x) { attente = nom; return; } Music.jouer(nom || null); },
    get tension() { return Music.tension; }, set tension(v) { Music.tension = v; },
    // Passage d'une course à l'autre : les moteurs s'effacent un instant et un souffle suit les bandes (sens 1 : vers la gauche, -1 : vers la droite)
    passer(sens = 1) {
      if (!x || cache || horsLigne) return; const t = maintenant(), v = volumes.moteurs, g = N.moteurs.gain; g.cancelScheduledValues(t); g.setTargetAtTime(v * .12, t, .035); g.setTargetAtTime(v, t + .2, .1);
      try { souffle({ t, f: 500, f2: 2600, q: .7, a: .09, d: .26, v: .13, pan: -.35 * sens, dst: N.menus }); } catch { /* son facultatif */ }
    },
    pause(oui) { pause = !!oui; if (!x) return; const t = maintenant(); N.pauseF.frequency.cancelScheduledValues(t); N.pauseF.frequency.setTargetAtTime(pause ? 420 : 19000, t, pause ? .06 : .1); N.pauseG.gain.setTargetAtTime(pause ? .6 : 1, t, .08); },
    silence(oui) { cache = !!oui; if (!x) return; appliquer('general', cache ? .02 : .06); if (horsLigne) return; if (cache) setTimeout(() => cache && x?.suspend()?.catch?.(() => {}), 160); else { tReveil = performance.now(); armer(); deverrouiller(); } },
    get pret() { return !!x; }, get contexte() { return x; },
    // pour le worker et les essais
    fabriquer, get atelier() { return { ouvert: !!atelier, enCours: enCours.size, faits: faits.size, avance: avance.length }; },
    soigner, get soins() { return soins; }, get sortie() { return N.av; }, get noeuds() { return { ...N, voix, conduite, amb }; }, empoisonner() { const s = x.createBufferSource(), b = x.createBuffer(1, 128, x.sampleRate); b.getChannelData(0).fill(NaN); s.buffer = b; s.connect(biquad('lowpass', 900, 1, N.moteurs)); s.start(); },
    oublier() { finVitrine(); clearInterval(minuterie); clearTimeout(ouvrier); ouvrier = 0; x = null; }, noms: Object.keys(EFFETS), matieres: () => Object.fromEntries(Object.keys(BOUCLES).map(n => [n, boucle(n)])), chantier: () => chantier.length, lits: () => LITS.filter(k => conduite?.[k].s), cout: () => { const r = {}, T = (n, f) => { const t = performance.now(); f(); r[n] = Math.round(performance.now() - t); }; for (const n in BOUCLES) T(n, () => boucle(n)); for (const n in FRAPPES) T(n, () => frapper(n)); for (const n in MOTEURS) T(n, () => banque(n)); for (const n in LIEUX) T('lieu ' + n, () => lieu(n)); return r; }, etat: () => voix.filter(v => !v.libre).map(v => ({ id: v.id, regime: Math.round(v.regime), rapport: v.rapport + 1, charge: v.charge, turbo: v.turbo })),
  };
})();

/* ---------- dans le worker : voir « Atelier » ---------- */
if (typeof document === 'undefined' && typeof importScripts === 'function') {
  let file = [], tour = 0; const faire = m => { let r; try { const P = Son.fabriquer(m.cle, m.sr, m.leger); r = { k: 'fait', cle: m.cle, lancee: m.lancee, leger: m.leger, P }; } catch (e) { r = { k: 'fait', cle: m.cle, lancee: m.lancee, leger: m.leger, erreur: e.message || 'panne' }; } postMessage(r, r.P ? [...new Set(r.P.flatMap(p => p.voies.map(v => v.buffer)))] : []); };
  // les calculs d'avance laissent toujours passer une demande de la page
  const suite = () => { tour = 0; const m = file.shift(); if (m) faire(m); if (file.length) tour = setTimeout(suite, 0); };
  onmessage = ({ data: m }) => {
    if (m.k === 'debut') { if (m.mus && typeof Music === 'undefined') importScripts(m.mus); postMessage({ k: 'pret' }); }
    else if (m.k === 'avance') { file = m.cles.map(cle => ({ ...m, cle })); if (!tour) tour = setTimeout(suite, 0); }
    else if (m.k === 'stop') file = []; else if (m.k === 'fais') faire(m);
  };
}
