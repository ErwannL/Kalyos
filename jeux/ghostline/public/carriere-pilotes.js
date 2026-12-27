/* Carrière solo : les pilotes rivaux (qui ils sont, leur voiture, leur façon de conduire) et le conducteur qui joue leur style.
   Aucun affichage ici. Les écrans et la progression sont dans carriere.js.

   Un rival ne triche jamais : c'est un vrai tour, conduit en touches avec la même voiture que le joueur, sans aide ni frein caché.
   Son style vient de `pilote` (freinage, trajectoire, glisse, façon de prendre les tas). Son rythme vient d'un seul nombre, l'audace,
   cherché d'avance pour chaque circuit et chaque rythme (outils/regler-carriere.js écrit la table AUDACES en bas de ce fichier).
   À relancer si sim.js, les fiches des circuits ou un rival changent. Sans la bonne valeur, le jeu la cherche lui-même (une demi-seconde). */
const Rivaux = (() => {
  const Q = 16, arrondi = v => Math.round(Math.max(-1, Math.min(1, v)) * Q) / Q, TOUR = Math.PI * 2;

  /* ---------- les bandes et leurs pilotes ----------
     circuits : un seul = une course ; trois = deux manches gagnantes ; cinq = trois manches gagnantes.
     traits : de 1 à 5, pour la fiche [vitesse, virages, glisse, risque].
     livree : ce que porte la voiture, et ce que le joueur gagne (voir GAINS dans carriere.js). `nom` : le nom de la peinture, propre au rival.
     pilote : { frein : courage au freinage ; serre : à quel point la corde est prise ; vise, loin : regard, court = nerveux ; angle : glisse voulue ; tas : 'evite' | 'malin' | 'fonce' ;
                droit : `serre` là où l'on ne glisse pas ; score : réglages des circuits de drift au score, un seul ou un par rythme } */
  const BANDES = [
    { id: 'stade', nom: 'L\'Écurie', monde: 'stade' }, { id: 'tokyo', nom: 'Les Néons', monde: 'tokyo' }, { id: 'touge', nom: 'Les Lacets', monde: 'touge' },
    { id: 'canyon', nom: 'Les Brûlés', monde: 'canyon' }, { id: 'boue', nom: 'La Meute', monde: 'boue' }, { id: 'finale', nom: 'Finale', monde: 'stade' },
  ];
  const LISTE = [
    { id: 'bielle', nom: 'Bielle', bande: 'stade', circuits: ['stade'], numero: 11, traits: [2, 2, 1, 1], style: 'Prudence', mot: 'Freine tôt, reste loin des murs et ne fait jamais de cadeau aux distraits.',
      defi: 'Pas de précipitation. Le mur, lui, ne bouge pas.', gagne: 'Tu vois ? Doucement, on arrive avant.', perd: 'Bon. Je note : tu sais tourner.',
      livree: { nom: 'Bleu atelier', peinture: '#2f6f9f', accent: '#ffd200', finition: 'brillant', motif: 'bandes', jantes: 'argent', neon: 'aucun', aileron: 'sport' }, pilote: { frein: 26, serre: .45, vise: 11 } },
    { id: 'fusee', nom: 'Fusée', bande: 'stade', circuits: ['vitesse'], numero: 3, traits: [5, 2, 1, 4], style: 'Freine tard', mot: 'Plein gaz jusqu\'au dernier panneau. Les virages, on verra après.',
      defi: 'Les freins, c\'est pour se garer.', gagne: 'Tu as levé le pied. J\'ai entendu.', perd: 'J\'ai freiné trop tard. Encore.',
      livree: { nom: 'Rouge décollage', peinture: '#ff2a12', accent: '#f5f7f8', finition: 'brillant', motif: 'flammes', jantes: 'lave', neon: 'aucun', aileron: 'cygne' }, pilote: { frein: 62, serre: .55, vise: 7 } },
    { id: 'volt', nom: 'Volt', bande: 'stade', chef: 1, circuits: ['epingles', 'tremplins', 'ligne'], numero: 77, traits: [4, 4, 1, 3], style: 'Précision', mot: 'Chaque corde au centimètre. Tient le Stade depuis trois saisons.',
      defi: 'Deux manches. Je n\'ai jamais eu besoin de la troisième.', gagne: 'Repasse quand tu auras trouvé la corde.', perd: 'Le Stade est à toi. Mes couleurs aussi.',
      livree: { nom: 'Vert haute tension', peinture: '#b6ff00', accent: '#0d0f13', finition: 'nacre', motif: 'eclats', jantes: 'citron', neon: 'citron', aileron: 'enorme', chapeau: 'eclair' }, pilote: { frein: 42, serre: .95, vise: 8 } },

    { id: 'ondee', nom: 'Ondée', bande: 'tokyo', circuits: ['tokyo'], numero: 20, traits: [2, 4, 1, 1], style: 'Tout en douceur', mot: 'Roule sous la pluie comme sur des rails. Aucune glisse, aucun geste de trop.',
      defi: 'Écoute la pluie. Elle te dira quand freiner.', gagne: 'Tu as glissé là où il fallait rouler.', perd: 'Jolie course. Même la pluie s\'est arrêtée.',
      livree: { nom: 'Gris averse', peinture: '#5d7fa3', accent: '#12c4f2', finition: 'metal', motif: 'degrade', jantes: 'glace', neon: 'cyan', aileron: 'aucun' }, pilote: { frein: 28, serre: .85, vise: 10 } },
    { id: 'laser', nom: 'Laser', bande: 'tokyo', circuits: ['port'], numero: 8, traits: [5, 3, 2, 3], style: 'Lignes droites', mot: 'L\'autoroute du port, la nuit, à fond. Sort de chaque virage déjà lancé.',
      defi: 'Tu verras mes feux arrière. Longtemps.', gagne: 'Rien ne va plus vite que la lumière.', perd: 'Tu étais où ? Ah. Devant.',
      livree: { nom: 'Violet laser', peinture: '#7a14ff', accent: '#ff2d95', finition: 'metal', motif: 'circuit', jantes: 'violet', neon: 'violet', aileron: 'cygne' }, pilote: { frein: 48, serre: .95, vise: 9, loin: .42 } },
    { id: 'nova', nom: 'Nova', bande: 'tokyo', chef: 1, circuits: ['barrages', 'derive', 'marche'], numero: 21, traits: [3, 4, 5, 4], style: 'Drift', mot: 'Toujours de travers, toujours à deux doigts du mur. La ville entière connaît ce rose.',
      defi: 'La deuxième manche se joue au score. Prépare tes pneus.', gagne: 'Tu roules droit. C\'est mignon.', perd: 'Tokyo change de couleur ce soir.',
      livree: { nom: 'Rose supernova', peinture: '#ff1f8f', accent: '#12c4f2', finition: 'cameleon', motif: 'eclats', jantes: 'blanc', neon: 'arc', aileron: 'enorme', chapeau: 'etoile' }, pilote: { frein: 38, serre: .2, angle: .5, tas: 'evite', score: { vise: 14, angle: .29, frein: 41, loin: .55 } } },

    { id: 'lacet', nom: 'Lacet', bande: 'touge', circuits: ['touge'], numero: 24, traits: [2, 3, 4, 2], style: 'Petites glisses', mot: 'Connaît chaque épingle du col et passe la moitié du temps en travers.',
      defi: 'Je descends ce col tous les soirs. Et toi ?', gagne: 'Il te manque encore quelques nuits ici.', perd: 'Même mes pneus sont surpris.',
      livree: { nom: 'Blanc givre', peinture: '#dfeef5', accent: '#d81420', finition: 'brillant', motif: 'damier', jantes: 'noir', neon: 'aucun', aileron: 'aucun' }, pilote: { frein: 40, serre: .2, angle: .45 } },
    { id: 'silex', nom: 'Silex', bande: 'touge', circuits: ['montee'], numero: 42, traits: [4, 3, 1, 3], style: 'Force brute', mot: 'Monte tout droit, freine fort, repart plus fort. Les glisses, très peu.',
      defi: 'La montagne ne donne rien. Moi non plus.', gagne: 'Dur comme la pierre.', perd: 'Tu as fait une étincelle.',
      livree: { nom: 'Gris silex', peinture: '#4a4640', accent: '#ff7a1a', finition: 'mat', motif: 'camouflage', jantes: 'bronze', neon: 'orange', aileron: 'sport' }, pilote: { frein: 54, serre: .8, vise: 8 } },
    { id: 'kaze', nom: 'Kaze', bande: 'touge', chef: 1, circuits: ['descente', 'derivecol', 'bonshommes'], numero: 86, traits: [4, 5, 5, 4], style: 'Drift en descente', mot: 'Le vent du col. Personne n\'a jamais tenu ses feux arrière jusqu\'en bas.',
      defi: 'En descente, le moteur ne compte plus.', gagne: 'Le vent ne se rattrape pas.', perd: 'Le col a un nouveau vent.',
      livree: { nom: 'Bleu rafale', peinture: '#00b7e8', accent: '#f5f7f8', finition: 'nacre', motif: 'degrade', jantes: 'turquoise', neon: 'glace', aileron: 'cygne', chapeau: 'manche' }, pilote: { frein: 28, serre: .2, angle: .55, tas: 'evite', score: [{ vise: 23, angle: .26, frein: 18, loin: .33 }, { vise: 23, angle: .26, frein: 18, loin: .33 }, { vise: 15, angle: .35, frein: 11, loin: .57 }] } },

    { id: 'vautour', nom: 'Vautour', bande: 'canyon', circuits: ['desert'], numero: 13, traits: [4, 2, 1, 2], style: 'Patience', mot: 'Attend la faute de l\'autre. Le désert est long, il y en aura une.',
      defi: 'Prends ton temps. Moi, j\'attends.', gagne: 'Il suffisait d\'attendre.', perd: 'Aucune faute. C\'est rare, par ici.',
      livree: { nom: 'Noir charbon', peinture: '#1c1a1f', accent: '#d8bf94', finition: 'mat', motif: 'raid', jantes: 'cuivre', neon: 'aucun', aileron: 'sport' }, pilote: { frein: 24, serre: .9, vise: 11, loin: .42 } },
    { id: 'mirage', nom: 'Mirage', bande: 'canyon', circuits: ['canyon'], numero: 55, traits: [3, 4, 4, 3], style: 'Grandes courbes', mot: 'Une longue glisse d\'un bord à l\'autre du canyon, puis plus personne.',
      defi: 'Tu crois me voir. Regarde mieux.', gagne: 'J\'étais déjà passé.', perd: 'Cette fois, le mirage, c\'était toi.',
      livree: { nom: 'Turquoise mirage', peinture: '#1fb5a2', accent: '#ff9a1a', finition: 'cameleon', motif: 'uni', jantes: 'turquoise', neon: 'menthe', aileron: 'aucun' }, pilote: { frein: 40, serre: .2, angle: .55 } },
    { id: 'sable', nom: 'Sable', bande: 'canyon', chef: 1, circuits: ['convoi', 'cascade', 'mesa'], numero: 100, traits: [5, 4, 2, 5], style: 'Prend tous les risques', mot: 'Fonce dans les tas, saute les épaves, ne contourne rien.',
      defi: 'Contourner ? Je ne connais pas ce mot.', gagne: 'La poussière te va bien.', perd: 'Le canyon s\'en souviendra.',
      livree: { nom: 'Orange tempête', peinture: '#ff8a1c', accent: '#6b0f20', finition: 'metal', motif: 'flammes', jantes: 'cuivre', neon: 'lave', aileron: 'enorme', chapeau: 'cornes' }, pilote: { frein: 58, serre: .9, tas: 'fonce' } },

    { id: 'racine', nom: 'Racine', bande: 'boue', circuits: ['fondrieres'], numero: 5, traits: [2, 3, 1, 1], style: 'Chemin sec', mot: 'Lit la boue comme une carte et ne salit jamais sa voiture.',
      defi: 'Le chemin sec est toujours le plus court.', gagne: 'Tu as de la boue jusqu\'au toit.', perd: 'Tu as trouvé un chemin que je ne connaissais pas.',
      livree: { nom: 'Vert mousse', peinture: '#5f7a2c', accent: '#f1ede2', finition: 'mat', motif: 'relief', jantes: 'bronze', neon: 'aucun', aileron: 'cygne' }, pilote: { frein: 26, vise: 10, tas: 'evite' } },
    { id: 'grizzli', nom: 'Grizzli', bande: 'boue', circuits: ['scierie'], numero: 66, traits: [4, 2, 1, 5], style: 'Traverse tout', mot: 'Un tas de bois sur la route ? Quel tas de bois ?',
      defi: 'Reste derrière. Je fais le chemin.', gagne: 'Il ne reste rien. Même pas toi.', perd: 'Grrr. Bien joué.',
      livree: { nom: 'Brun grizzli', peinture: '#6d3f1f', accent: '#ff9a1a', finition: 'carbone', motif: 'raid', jantes: 'lave', neon: 'orange', aileron: 'enorme' }, pilote: { frein: 50, vise: 8, tas: 'fonce' } },
    { id: 'brume', nom: 'Brume', bande: 'boue', chef: 1, circuits: ['foret', 'b4', 'carriere'], numero: 0, traits: [4, 5, 2, 3], style: 'Sans un bruit', mot: 'Apparaît dans tes rétros, disparaît devant. Personne ne sait par où.',
      defi: 'La forêt est grande. Ne me perds pas des yeux.', gagne: 'Tu m\'as cherché longtemps ?', perd: 'La brume se lève. La route est à toi.',
      livree: { nom: 'Lilas brouillard', peinture: '#c3b8f5', accent: '#33383f', finition: 'nacre', motif: 'degrade', jantes: 'glace', neon: 'glace', aileron: 'enorme', chapeau: 'lanterne' }, pilote: { frein: 38, vise: 9, tas: 'malin' } },

    { id: 'zero', nom: 'Zéro', bande: 'finale', chef: 1, circuits: ['epingles', 'tokyo', 'touge', 'canyon', 'fondrieres'], numero: 0, traits: [5, 5, 4, 4], style: 'Aucune faute', mot: 'Le temps que personne n\'a jamais battu. Cinq mondes, trois manches à gagner.',
      defi: '', gagne: 'Zéro faute.', perd: 'Un. Tu es le premier.',
      livree: { nom: 'Blanc absolu', peinture: '#ffffff', accent: '#19d3ff', finition: 'chrome', motif: 'circuit', jantes: 'chrome', neon: 'arc', aileron: 'enorme', chapeau: 'fantome' }, pilote: { frein: 40, serre: .2, angle: .55, droit: .95 } },
  ];
  LISTE.forEach((r, i) => { r.rang = i; });
  const de = id => LISTE.find(r => r.id === id) || null;

  /* ---------- rythme ----------
     Temps visé = repère du circuit (Circuits.fiche) fois `x`. Bronze 1,3, argent 1,12, or 1,02, platine 0,93.
     Le premier rival tourne un peu au-dessus de l'argent, le dernier sous l'or. Au score : points visés = score repère fois `p`. */
  const ALLURES = [{ id: 'tranquille', nom: 'Tranquille', mot: 'Tous les rivaux prennent leur temps.', x: 1.14, p: .45 }, { id: 'normal', nom: 'Normal', mot: 'Le vrai duel. Gagne pour prendre leurs pièces.', x: 1, p: .85 }, { id: 'serieux', nom: 'Sérieux', mot: 'Leur meilleur jour. Il faut viser l\'or, et plus.', x: .93, p: 1.25 }];
  const facteur = (r, a) => (1.145 - .009 * r.rang - (r.chef ? .012 : 0)) * ALLURES[a].x, facteurPts = (r, a) => (.9 + .03 * r.rang) * ALLURES[a].p;
  const but = (f, r, a) => f.points ? Sim.cleDe(Sim.ptsDe(f.repere) * facteurPts(r, a)) : f.repere * facteur(r, a);

  /* ---------- trajectoire ----------
     La ligne la plus tendue entre les bords (même méthode que Race.voieTas, sans les tas). `serre` dose ensuite l'écart avec l'axe de la route. */
  const lignes = new WeakMap();
  function corde(T) {
    let V = lignes.get(T); if (V) return V; const n = Math.floor(T.N / 5), h = T.N / n, h2 = h * h, K = new Float64Array(n), v = new Float64Array(n), m = T.hw - 2, ici = i => (Math.round(i * h) + T.N) % T.N; V = new Float32Array(T.N);
    for (let i = 0; i < n; i++) for (let d = -2; d <= 2; d++) K[i] += T.K[(ici(i) + d + T.N) % T.N] / 5;
    const c = i => (v[(i + 1) % n] - 2 * v[(i + n) % n] + v[(i + n - 1) % n]) / h2 + K[(i + n) % n];
    for (let k = 0; k < 700; k++) for (let j = 0; j < n; j++) { const i = k & 1 ? n - 1 - j : j; v[i] = Math.max(-m, Math.min(m, v[i] - 1.5 * h2 * (c(i - 1) - 2 * c(i) + c(i + 1)) / 6)); }
    for (let q = 0; q < T.N; q++) { const x = q / h, i = Math.floor(x), u = x - i, w = u * u * (3 - 2 * u); V[q] = v[i % n] * (1 - w) + v[(i + 1) % n] * w; }
    lignes.set(T, V); return V;
  }
  const tasDe = (T, genre) => genre === 'fonce' ? T.tas.map((_, k) => k).sort((a, b) => Math.abs(T.tas[a].off) - Math.abs(T.tas[b].off)) : genre === 'malin' ? Race.tasPayants(T) : [];

  /* ---------- conducteur ----------
     Rend un tour en touches, comme un joueur : { t, b, r, m: 1 }. `k` : audace, ce que le pilote croit que les pneus tiennent. */
  const tensions = new WeakMap(); // trajectoire et courbure déjà calculées, par circuit et par style
  function tendre(T, P) {
    const L = tensions.get(T) || {}, cle = P.serre + (P.tas || ''); tensions.set(T, L); if (L[cle]) return L[cle]; const N = T.N; let V = null, s = 1;
    if (!T.points) { V = T.tas ? Race.voieTas(T, tasDe(T, P.tas)) : T.voie || null; if (!V) { V = corde(T); s = P.serre; } }
    const K = new Float32Array(N), O = new Float32Array(N); for (let i = 0; i < N; i++) { K[i] = Math.max(.002, Math.abs(T.K[i] + (V ? s * (V[(i + 7) % N] - 2 * V[i] + V[(i + N - 7) % N]) / 49 : 0))); O[i] = V ? V[i] * s : 0; }
    return L[cle] = { K, O };
  }
  // Réglages du pilote sur ce circuit. Dans la boue et sur les circuits sans drift, une glisse ne rapporte rien : il roule droit
  const reglages = (T, P) => { const glisse = T.drift && T.theme !== 'boue'; return T.points ? { angle: .35, vise: 14, loin: .4, frein: 33, main: .5, ...P.score } : { vise: 8, loin: .38, frein: 38, main: .15, ...P, angle: glisse ? P.angle || 0 : 0, serre: (glisse ? P.serre : P.droit ?? P.serre) ?? .7 }; };
  function rouler(T, pilote, k) {
    const P = reglages(T, pilote);
    const N = T.N, c = Sim.fixer(T, Sim.newCar(T)), a = [], base = T.phy ? T.phy.grip * .66 : T.drift ? 17 : 19, { K, O } = tendre(T, P), replie = x => x - Math.round(x / TOUR) * TOUR;
    const adh = T.points ? 30 * k : base * k, { frein, vise, loin, angle, main } = P; let sens = 1, n = 0;
    while (!c.done && c.t < T.max) {
      const v = c.vf, i = (c.idx + Math.round(vise + v * loin)) % N, o = O[i], cap = Math.atan2(T.Y[i] + T.TX[i] * o - c.y, T.X[i] - T.TY[i] * o - c.x); let g = 1, h = 0, st, tourne = 0;
      for (let d = 2; d < 26; d += 4) tourne += T.K[(c.idx + d) % N] / 6; for (let d = 0; d < 130; d += 2) if (v * v > adh / K[(c.idx + d) % N] + frein * d) { g = -1; break; }
      if (angle && v > 11 && (T.points || Math.abs(tourne) > .02)) { // glisse : la voiture vise la route avec sa vitesse, pas avec son nez, et le frein à main la met en travers
        if (Math.abs(tourne) > .006) sens = Math.sign(tourne); const f = sens * angle + Math.atan2(c.vl, v); st = replie(cap - Math.atan2(c.vy, c.vx)) * 4.8 + f * 1.8; h = f * sens > main ? 1 : 0;
      } else st = replie(cap - (angle && v > 5 && Math.abs(c.vl) > 1.5 ? Math.atan2(c.vy, c.vx) : c.h)) * 4;
      st = arrondi(st); const S = Math.round(st * Q), G = g * Q; if (n && a[n - 3] === S && a[n - 2] === G && a[n - 1] === h) a[n - 4]++; else { a.push(1, S, G, h); n += 4; }
      Sim.step(T, c, st, g, true, h);
    }
    return c.done ? { t: c.time, b: c.bonus, r: a, m: 1, touche: c.hits } : null;
  }
  // Écart au temps voulu (en part), plus une petite peine par choc : à temps égal, on garde le tour le plus propre
  const valeur = (T, t) => T.points ? Sim.ptsDe(t) : t, ecart = (T, e, b) => Math.abs(valeur(T, e.t) / valeur(T, b) - 1), note = (T, e, b) => ecart(T, e, b) + Math.min(60, e.touche) * .0006;
  // Cherche l'audace qui donne le temps `b`. `fin` : pas de la recherche
  function chercher(T, P, b, pas = .07) {
    let m = null; const essaie = k => { const e = rouler(T, P, k); if (e && (!m || note(T, e, b) < note(T, m.e, b))) m = { k, e }; };
    for (let k = .27; k < 2.6; k *= 1 + pas) essaie(k); if (m) { const k0 = m.k; for (const u of [-.6, -.4, -.2, -.1, .1, .2, .4, .6]) essaie(k0 * (1 + pas * u)); } return m;
  }
  // Le tour du rival r sur le circuit chargé T, au rythme a ; f : la fiche du circuit
  const piloteDe = (r, a) => Array.isArray(r.pilote.score) ? { ...r.pilote, score: r.pilote.score[a] } : r.pilote;
  const faits = new WeakMap();
  function tour(T, f, r, a) {
    const L = faits.get(T) || {}, cle = r.id + a; faits.set(T, L); if (L[cle]) return L[cle]; const b = but(f, r, a), P = piloteDe(r, a), k = AUDACES[r.id]?.[T.id]?.[a], tol = T.points ? .3 : .05; let e = k ? rouler(T, P, k) : null;
    if (!e || ecart(T, e, b) > tol) { const m = chercher(T, P, b, .16); if (m && (!e || ecart(T, m.e, b) < ecart(T, e, b))) e = m.e; }
    if (!e || ecart(T, e, b) > tol * 2) e = Race.fantome(T, b) || e; // dernier recours : le pilote d'essai du jeu, au bon rythme mais sans style
    return L[cle] = e;
  }

  // Écrit par outils/regler-carriere.js : AUDACES[rival][circuit] = [tranquille, normal, sérieux]
  const AUDACES = /*<audaces>*/{bielle:{stade:[0.4,0.5539,0.6749]},
    fusee:{vitesse:[0.3623,0.5069,0.6192]},
    volt:{epingles:[0.4316,0.6129,0.7541],tremplins:[0.3595,0.5748,0.7827],ligne:[0.3193,0.449,0.592]},
    ondee:{tokyo:[0.4458,0.6238,0.7563]},
    laser:{port:[0.3552,0.5056,0.68]},
    nova:{barrages:[0.6041,0.8923,1.1007],derive:[0.8556,0.9873,1.2361],marche:[0.5486,0.6885,0.7752]},
    lacet:{touge:[0.4945,0.6883,0.7713]},
    silex:{montee:[0.4921,0.697,0.8535]},
    kaze:{descente:[0.5208,0.6883,0.8365],derivecol:[0.9187,1.245,1.1761],bonshommes:[0.5511,0.7579,0.9099]},
    vautour:{desert:[0.4546,0.6953,0.9609]},
    mirage:{canyon:[0.5082,0.7005,0.8727]},
    sable:{convoi:[0.5222,0.7563,0.9421],cascade:[0.5513,0.9445,1.2761],mesa:[0.512,0.7023,0.8429]},
    racine:{fondrieres:[0.4469,0.7023,0.9609]},
    grizzli:{scierie:[0.497,0.7127,0.8814]},
    brume:{foret:[0.4458,0.7544,1.0898],b4:[0.4491,0.9445,2.5233],carriere:[0.4079,0.6315,0.8514]},
    zero:{epingles:[0.579,0.8493,1.0789],tokyo:[0.736,1.0898,2.5994],touge:[0.582,0.7506,1.4584],canyon:[0.5793,0.8223,1.0953],fondrieres:[0.5018,0.8225,1.1766]}}/*</audaces>*/;
  return { BANDES, LISTE, ALLURES, AUDACES, de, but, facteur, piloteDe, rouler, chercher, ecart, tour };
})();
if (typeof module !== 'undefined') module.exports = Rivaux;
