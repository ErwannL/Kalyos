/* Progression des pilotes : circuits, médailles, XP, niveaux, succès, déblocages, coupes, défi du jour.
   Aucun affichage ici. Tout est gardé avec Scores.backend, sous la clé 'profil:<id du pilote>'. */

/* ---------- écriture des résultats ----------
   Un résultat est toujours un nombre dont le plus petit gagne : un temps en secondes, ou sur un circuit de drift au score, une clé (voir Sim.cleDe).
   `f` : la fiche ou le circuit ; seul f.points compte. Un écart négatif est toujours en faveur du premier. */
const Format = (() => {
  const sec = (t, d = 2) => (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(d).padStart(d ? 3 + d : 2, '0') : t.toFixed(d)).replace('.', ',');
  const nombre = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u202f'), pts = n => nombre(n) + '\u00a0pts';
  return {
    sec, nombre, pts,
    // « 45 230 pts » ou « 1:02,45 »
    valeur: (f, t, d = 2) => f?.points ? pts(Sim.ptsDe(t)) : sec(t, d),
    // Écart avec son signe : du temps en moins, ou des points en plus, est une avance
    signe: (f, d, n = 2) => !+(f?.points ? Math.abs(d * 1000) : Math.abs(d)).toFixed(f?.points ? 0 : n) ? f?.points ? '0' : sec(0, n) : f?.points ? (d <= 0 ? '+' : '−') + nombre(Math.abs(d) * 1000) : (d <= 0 ? '−' : '+') + sec(Math.abs(d), n),
    // Écart sans signe, avec son unité ; jamais nul
    ecart: (f, d) => f?.points ? pts(Math.max(1, Math.abs(d) * 1000)) : sec(Math.max(.01, Math.abs(d))) + '\u00a0s',
  };
})();

/* ---------- fiches des circuits (longueur, tracé, médailles) ---------- */
const Circuits = (() => {
  const MONDES = [
    { id: 'stade', nom: 'Stade', genre: 'r', ids: ['stade', 'vitesse', 'epingles', 'chicanes', 'tremplins', 'casse', 'huit', 'spirale', 'rosace', 'ligne', 'prix', 'traversee'] },
    { id: 'tokyo', nom: 'Tokyo', genre: 'n', ids: ['tokyo', 'derive', 'barrages', 'marche', 'parking', 'neons', 'port'] },
    { id: 'touge', nom: 'Col', genre: '', ids: ['touge', 'derivecol', 'bonshommes', 'tirebouchon', 'montee', 'descente'] },
    { id: 'canyon', nom: 'Canyon', genre: 'c', ids: ['canyon', 'derivemesa', 'cascade', 'convoi', 'noeud', 'mesa', 'desert'] },
    { id: 'boue', nom: 'Forêt', genre: 'b', ids: ['fondrieres', 'scierie', 'colimacon', 'foret', 'carriere'] },
  ].map(m => ({ ...m, ids: m.ids.filter(id => Sim.TRACKS[id]) }));
  const TAS = ['casse', 'marche', 'scierie', 'bonshommes', 'convoi'].filter(id => Sim.TRACKS[id]); // circuits à tas, « à double tranchant » (8.5)
  const CROIX = ['huit', 'spirale', 'rosace', 'parking', 'tirebouchon', 'noeud', 'colimacon'].filter(id => Sim.TRACKS[id]); // routes qui se croisent : ponts, étages, tunnels (9.4)
  const NIVEAU = { huit: 2, spirale: 3, rosace: 3, parking: 4, tirebouchon: 4, noeud: 3, colimacon: 3, stade: 1, vitesse: 2, epingles: 3, ligne: 2, prix: 3, traversee: 4, tokyo: 3, neons: 4, port: 4, touge: 4, montee: 4, descente: 5, canyon: 4, mesa: 3, desert: 3, chicanes: 2, tremplins: 2, barrages: 3, cascade: 4, derive: 3, derivecol: 4, derivemesa: 3, fondrieres: 2, foret: 4, carriere: 3, casse: 2, marche: 3, scierie: 3, bonshommes: 4, convoi: 3 };
  const TOUS = MONDES.flatMap(m => m.ids), fiches = {};
  const perso = id => /^u[0-9a-z]{10}$/.test(id); // piste dessinée par un joueur (pistes.js)
  const valable = id => TOUS.includes(id) || /^[rncb][1-9]\d{0,3}$/.test(id) || perso(id) && typeof Pistes !== 'undefined' && Pistes.connue(id);
  /* Médailles et rivaux des circuits à obstacles, à sauts, de boue et de drift au score : la référence de sim.js y est trop lente ou trop forte.
     Vitesse, ligne, port et prix : les meilleurs tours connus étaient à moins de 3 % du platine, on desserre un peu.
     Réglé pour que le platine soit entre 7 et 21 % du meilleur tour propre connu (IA entraînées, ou pilote d'essai bien réglé), comme sur les premiers circuits ; au score, à environ 75 % de leur score. */
  const JUSTE = { chicanes: .87, barrages: .88, cascade: .94, fondrieres: 1.04, foret: 1.045, carriere: 1.07, vitesse: 1.04, ligne: 1.04, port: 1.03, prix: 1.02, derive: .88, derivecol: 1.28, derivemesa: .8, casse: .829, marche: .868, bonshommes: .849, convoi: .84, scierie: .883, huit: .953, rosace: .882, parking: .625, tirebouchon: .75, noeud: .863 };
  // Ce qu'il faut réussir sur chaque nouveau circuit, en une phrase
  const OBJECTIFS = {
    chicanes: 'Slalome entre les obstacles sans lever le pied. Les flèches montrent le bon côté.', barrages: 'La rue est barrée : choisis ta file de loin et garde ta vitesse.', tremplins: 'Prends chaque tremplin bien droit : une réception propre garde l\'élan.',
    cascade: 'Saute les épaves, puis évite celles qui restent au milieu.', derive: 'Enchaîne les virages en glisse : le multiplicateur monte jusqu\'à 5.', derivecol: 'En descente, relie les épingles sans jamais te redresser.', derivemesa: 'Longs virages : une seule glisse peut tenir jusqu\'au suivant.',
    fondrieres: 'La boue freine. Vise les bords secs et passe les gués bien droit.', foret: 'D\'un bout à l\'autre de la forêt : économise ton élan dans la boue et les bosses.', carriere: 'Deux tours entre les troncs et les trous. Le chemin sec est le plus rapide.',
    casse: 'Contourne les tas, ou fonce au milieu.', marche: 'Le marché déborde : au milieu, ou autour.', scierie: 'Au milieu des tas, jamais de travers.',
    huit: 'Dessous, puis dessus : la route se croise elle-même.', spirale: 'Cinq tours à monter, puis le grand saut. Garde de l\'élan pour le tremplin.', rosace: 'Dix croisements, deux tunnels : ne quitte pas ta route des yeux.',
    parking: 'Six étages en glisse, sans toucher la rambarde.', tirebouchon: 'Une vrille en descente : freine avant d\'y entrer.', noeud: 'Trois boucles, trois ponts. Chaque passage change de hauteur.', colimacon: 'Le cercle se resserre en montant. Tout en haut, saute vers l\'arrivée.',
    bonshommes: 'Ils gardent la corde. Vise le milieu.', convoi: 'Bien visé, un tas raccourcit la route.',
  };
  // Construit le circuit une seule fois, en garde l'essentiel et libère le reste
  function fiche(id, garder) {
    if (fiches[id]) return fiches[id]; const P = typeof Fiches !== 'undefined' && !fiche.calculer && Fiches[id]; if (P) return fiches[id] = { id, ...P }; // calculées d'avance (faire-fiches.js) : 30 à 90 ms chacune, un à-coup dans les menus
    const t = Sim.makeTrack(id), fin = t.open ? t.fin : t.N, pas = Math.max(1, Math.round(fin / 160)), pts = [];
    for (let i = 0; i < fin; i += pas) pts.push([t.X[i], -t.Y[i]]);
    let virages = 0, dedans = false;
    for (let i = 0; i < fin; i++) { const v = Math.abs(t.K[i]) > .012; if (v && !dedans) virages++; dedans = v; }
    const f = { id, nom: t.name, monde: t.theme, drift: t.drift, tours: t.laps, ouvert: t.open, long: t.LR, virages: virages * t.laps, pts, medailles: Sim.medailles(t), repere: Sim.repere(t),
      points: !!t.points, limite: t.points ? t.limite : 0, obstacles: (t.objets || []).filter(o => !o.saut).length, tas: (t.tas || []).length, sauts: (t.sauts || []).filter(j => !j.bosse).length, boue: (t.zones || []).length, objectif: OBJECTIFS[id] || (t.points ? 'Le plus gros score gagne. Reste en travers.' : t.croix?.length ? 'La route se croise : regarde loin devant.' : t.theme === 'boue' ? 'Évite la boue, garde ton élan dans les bosses.' : '') };
    const juste = JUSTE[id] || 1, ajuste = t => f.points ? Sim.cleDe(Sim.ptsDe(t) * juste) : t * juste; f.repere = ajuste(f.repere); f.medailles = Object.fromEntries(Object.entries(f.medailles).map(([k, t]) => [k, ajuste(t)]));
    if (f.points) for (const k in f.medailles) f.medailles[k] = Sim.cleDe(Math.max(100, Math.round(Sim.ptsDe(f.medailles[k]) / 100) * 100)); // des scores ronds, faciles à retenir
    // Type d'épreuve : un circuit peut entrer dans plusieurs filtres
    f.genres = [f.points && 'drift', (f.obstacles || f.sauts) && 'cascade', f.tas && 'tas', t.croix?.length && 'croix', f.monde === 'boue' && 'terrain'].filter(Boolean); if (!f.genres.length) f.genres.push('course');
    f.etiquettes = [f.tas && 'Double tranchant', f.points && 'Drift au score', t.croix?.length && 'Croisements', (t.sauts || []).some(j => j.mega) && 'Méga saut', f.obstacles && 'Obstacles', f.sauts && !(t.sauts || []).some(j => j.mega) && 'Sauts', f.boue && 'Boue'].filter(Boolean);
    f.niveau = NIVEAU[id] || Math.max(1, Math.min(5, Math.round(virages / f.long * 1000 / 2.6)));
    f.type = t.open ? 'Départ et arrivée séparés' : t.laps > 1 ? t.laps + ' tours' : 'Boucle';
    if (!garder) Sim.forget(id);
    return fiches[id] = f;
  }
  const rang = (f, t) => { const m = f.medailles; return !t ? -1 : t <= m.platine ? 3 : t <= m.or ? 2 : t <= m.argent ? 1 : t <= m.bronze ? 0 : -1; };
  return { MONDES, TOUS, TAS, CROIX, fiches, perso, valable, fiche, connue: id => fiches[id] || null, rang, monde: id => MONDES.find(m => m.id === id) };
})();

const Profil = (() => {
  const store = Scores.backend, cache = {}, MAXI = 50;
  const neuf = () => ({ v: 1, xp: 0, courses: 0, km: 0, temps: 0, drift: 0, combo: 0, victoires: 0, boss: 0, propres: 0, vmax: 0, med: {}, succes: {}, secteurs: {}, mondes: {}, bossMondes: {}, coupes: {}, coupe: null, defi: { serie: 0, max: 0, total: 0, dernier: '' }, style: {}, vus: {},
    froles: 0, vol: 0, sauts: 0, boue: 0, chaine: 0, points: 0, tas: 0, tasPlein: 0 }); // tas percutés, dont en plein centre. // plus long saut (s), nombre de sauts, boue parcourue (m), plus grosse chaîne et total de points de drift
  // niv : niveau des adversaires. Un nouveau pilote commence en Détente ; un pilote d'avant ce réglage, en Normal. serieN : défaites larges (négatif) ou victoires faciles (positif) de suite
  // Une sauvegarde abîmée ou d'une autre version ne doit jamais bloquer le jeu : chaque champ garde son type et ses bornes, les champs inconnus restent
  const objet = o => !!o && typeof o === 'object' && !Array.isArray(o), nombre = v => typeof v !== 'object' && +v > 0 ? Math.min(1e9, +v) : 0, trier = (o, f) => Object.fromEntries(Object.entries(objet(o) ? o : {}).map(([k, v]) => [k, f(v)]).filter(x => x[1] !== undefined));
  function sain(s) {
    const d = { ...neuf(), ...s }, N = neuf(); for (const k in N) if (typeof N[k] === 'number') d[k] = nombre(d[k]); d.v = 1;
    d.med = trier(d.med, r => Number.isInteger(r) && r >= 0 ? Math.min(3, r) : undefined); for (const k of ['succes', 'mondes', 'bossMondes']) d[k] = trier(d[k], v => nombre(v) || undefined); if (!objet(d.vus)) d.vus = {};
    d.secteurs = trier(d.secteurs, L => Array.isArray(L) ? L.slice(0, 3).map(t => nombre(t) || null) : undefined); d.style = trier(d.style, o => objet(o) ? trier(o, v => typeof v === 'string' ? v : undefined) : undefined);
    d.coupes = trier(d.coupes, c => objet(c) && c.rang >= 1 && c.rang <= 6 ? { ...c, rang: Math.round(c.rang), pts: nombre(c.pts) } : undefined);
    const c = objet(d.coupe) && COUPES.find(x => x.id === d.coupe.id); if (c) { const L = Array.isArray(d.coupe.res) ? d.coupe.res : [], bon = m => Array.isArray(m) && m.length === RIVAUX.length + 1 && m.every(t => Number.isFinite(t) && t > 0), k = L.findIndex(m => !bon(m)); d.coupe = { ...d.coupe, res: L.slice(0, Math.min(k < 0 ? 99 : k, c.circuits.length)) }; } else d.coupe = null;
    const f = objet(d.defi) ? d.defi : {}; d.defi = { ...f, serie: nombre(f.serie), max: nombre(f.max), total: nombre(f.total), dernier: /^\d{4}-\d\d-\d\d$/.test(f.dernier) ? f.dernier : '' }; d.serieN = Number.isFinite(d.serieN) ? d.serieN : 0; return d;
  }
  function lire(id) { if (cache[id]) return cache[id]; let s = store.get('profil:' + id); if (!objet(s)) s = {}; return cache[id] = sain({ niv: s.courses ? 'normal' : 'detente', ...s }); }
  if (typeof document !== 'undefined') addEventListener('storage', e => { if (e.key?.startsWith('mcia:profil:')) delete cache[e.key.slice(12)]; }); // un autre onglet a joué : on relit au lieu d'écraser
  const garder = id => store.set('profil:' + id, lire(id));

  /* ---------- niveaux ---------- */
  const besoin = n => 500 + 90 * (n - 1);
  function niveau(xp) { let n = 1; while (n < MAXI && xp >= besoin(n)) xp -= besoin(n++); return { n, dans: n === MAXI ? besoin(n) : xp, besoin: besoin(n) }; }

  /* ---------- médailles ---------- */
  const NOMS = ['bronze', 'argent', 'or', 'platine'], XPMED = [150, 200, 300, 400];
  // Les temps déjà présents au classement comptent : médaille et XP sont donnés après coup
  function rattraper(id, f) {
    const d = lire(id), e = Scores.list(f.id, id)[0], r = e ? Circuits.rang(f, e.t) : -1, avant = d.med[f.id] ?? -1;
    if (r <= avant) return 0;
    let xp = 0; if (!Circuits.perso(f.id)) for (let k = avant + 1; k <= r; k++) xp += XPMED[k]; // une piste de joueur donne des médailles, mais ni XP ni succès : on pourrait en dessiner une exprès
    d.med[f.id] = r; d.xp += xp; garder(id); return xp;
  }
  const medaille = (id, circuit) => lire(id).med[circuit] ?? -1;
  function bilan(id) {
    const d = lire(id), R = Object.entries(d.med).filter(x => !Circuits.perso(x[0])).map(x => x[1]), n = k => R.filter(r => r >= k).length;
    return { niveau: niveau(d.xp).n, bronze: n(0), argent: n(1), or: n(2), platine: n(3), detail: [0, 1, 2, 3].map(k => R.filter(r => r === k).length), coupes: Object.values(d.coupes).filter(c => c.rang === 1).length, podiums: Object.values(d.coupes).filter(c => c.rang <= 3).length, tas: d.tas || 0, tranchant: d.coupes.tranchant?.rang === 1 ? 1 : 0, succes: SUCCES.filter(s => d.succes[s.id]).length };
  }

  /* ---------- succès ---------- */
  // f(d, b, c) : d = profil, b = bilan, c = course qui vient de finir (ou {})
  const rivaux = (d, e) => Object.values(d.carriere?.r || {}).filter(r => r?.e >= e).length; // rivaux de la carrière battus avec au moins e étoiles
  const fixes = d => Circuits.TOUS.map(t => d.med[t] ?? -1);
  const SUCCES = [
    ['depart', 'Premier départ', 'Termine une course', d => d.courses >= 1],
    ['c10', 'Habitué', 'Termine 10 courses', d => d.courses >= 10],
    ['c50', 'Accro', 'Termine 50 courses', d => d.courses >= 50],
    ['c200', 'Sans freins', 'Termine 200 courses', d => d.courses >= 200],
    ['m1', 'Métal', 'Gagne une médaille', (d, b) => b.bronze >= 1],
    ['o1', 'Doré', 'Gagne une médaille d\'or', (d, b) => b.or >= 1],
    ['o5', 'Chercheur d\'or', 'Gagne 5 médailles d\'or', (d, b) => b.or >= 5],
    ['o10', 'Coffre plein', 'Gagne 10 médailles d\'or', (d, b) => b.or >= 10],
    ['p1', 'Au-delà de l\'or', 'Gagne une médaille de platine', (d, b) => b.platine >= 1],
    ['p5', 'Pilote de platine', 'Gagne 5 médailles de platine', (d, b) => b.platine >= 5],
    ['tout', 'Grand voyage', 'Une médaille sur chaque circuit du jeu', d => fixes(d).every(r => r >= 0)],
    ['toutor', 'Tout ce qui brille', 'L\'or sur chaque circuit du jeu', d => fixes(d).every(r => r >= 2)],
    ['boss1', 'Coup d\'état', 'Bats le boss d\'un circuit', d => d.boss >= 1],
    ['boss10', 'Tyran', 'Bats 10 fois un boss', d => d.boss >= 10],
    ['boss4', 'Cinq couronnes', 'Bats un boss dans chaque monde', d => Object.keys(d.bossMondes).length >= 5],
    ['v1', 'Devant tout le monde', 'Gagne contre au moins un adversaire', d => d.victoires >= 1],
    ['v25', 'Machine à gagner', 'Gagne 25 courses', d => d.victoires >= 25],
    ['dr1', 'Ça glisse', 'Gagne 1 s dans un seul drift', d => d.combo >= 1],
    ['dr2', 'Roi du drift', 'Gagne 2 s dans un seul drift', d => d.combo >= 2],
    ['dr60', 'Fumeur de pneus', 'Passe 1 minute en drift', d => d.drift >= 60],
    ['dr600', 'De travers', 'Passe 10 minutes en drift', d => d.drift >= 600],
    ['propre', 'Sans une rayure', 'Termine une course sans toucher un mur', d => d.propres >= 1],
    ['propreor', 'Chirurgien', 'L\'or sans toucher un mur', (d, b, c) => c.propre && c.rang >= 2],
    ['v240', 'Plus de 240', 'Dépasse 240 km/h', d => d.vmax >= 240],
    ['v265', 'Mur du son', 'Dépasse 265 km/h', d => d.vmax >= 265],
    ['km10', 'Rodage', 'Parcours 10 km', d => d.km >= 10],
    ['km100', 'Longue route', 'Parcours 100 km', d => d.km >= 100],
    ['km500', 'Tour de France', 'Parcours 500 km', d => d.km >= 500],
    ['mondes', 'Globe-trotteur', 'Cours dans les cinq mondes', d => Object.keys(d.mondes).length >= 5],
    ['saut1', 'Décollage', 'Fais un saut de plus de 1 s', d => d.vol >= 1],
    ['saut2', 'Pilote de ligne', 'Fais un saut de plus de 1,8 s', d => d.vol >= 1.8],
    ['saut50', 'Ressorts neufs', 'Réussis 50 sauts', d => d.sauts >= 50],
    ['boue1', 'Bain de boue', 'Roule 1 km dans la boue ou l\'eau', d => d.boue >= 1000],
    ['boue10', 'Sanglier', 'Roule 10 km dans la boue ou l\'eau', d => d.boue >= 10000],
    ['ch1', 'Bien enchaîné', 'Marque 5 000 points dans une seule chaîne', d => d.chaine >= 5000],
    ['ch2', 'Légendaire', 'Marque 25 000 points dans une seule chaîne', d => d.chaine >= 25000],
    ['pts', 'Millionnaire', 'Marque 1 000 000 points de drift en tout', d => d.points >= 1e6],
    ['cascade', 'Pas une égratignure', 'Finis un circuit à obstacles sans rien toucher', (d, b, c) => c.propre && c.circuit?.obstacles > 0],
    ['frole', 'Au cheveu près', 'Frôle 5 obstacles dans la même course', (d, b, c) => c.froles >= 5],
    ['tas1', 'Boum', 'Traverse ton premier tas', d => d.tas >= 1],
    ['tasplein', 'Dans le mille', 'Traverse 20 tas en plein centre', d => d.tasPlein >= 20],
    ['pari', 'Pari gagné', 'Gagne 0,3 s en fonçant dans un tas', (d, b, c) => c.tasGain >= .3],
    ['long', 'Endurance', 'Termine une course de plus de 100 s', (d, b, c) => c.temps > 100],
    ['s3', 'Sans faute', 'Bats tes trois secteurs dans la même course', (d, b, c) => c.secteursBattus === 3],
    ['photo', 'Photo-finish', 'Gagne avec moins de 0,1 s d\'avance', (d, b, c) => c.avance > 0 && c.avance < .1],
    ['amis', 'Tous sur le canapé', 'Termine une course en écran partagé', (d, b, c) => c.pilotes > 1],
    ['coupe1', 'En lice', 'Termine une coupe', d => Object.keys(d.coupes).length >= 1],
    ['coupeor', 'Champion', 'Gagne une coupe', (d, b) => b.coupes >= 1],
    ['coupetout', 'Vitrine pleine', 'Gagne toutes les coupes', (d, b) => b.coupes >= COUPES.length],
    ['defi1', 'Rendez-vous', 'Réussis un défi du jour', d => d.defi.total >= 1],
    ['defi3', 'Régulier', 'Réussis le défi 3 jours de suite', d => d.defi.max >= 3],
    ['defi7', 'Une semaine parfaite', 'Réussis le défi 7 jours de suite', d => d.defi.max >= 7],
    ['rival1', 'Première cible', 'Bats un rival de la carrière', d => rivaux(d, 1) >= 1],
    ['chefs', 'Cinq chefs', 'Bats les cinq chefs de bande', d => ['volt', 'nova', 'kaze', 'sable', 'brume'].every(r => d.carriere?.r?.[r]?.e >= 1)],
    ['zero', 'Plus personne devant', 'Bats Zéro', d => d.carriere?.r?.zero?.e >= 1],
    ['etoiles', 'Leur meilleur jour', 'Bats les seize rivaux en Sérieux', d => rivaux(d, 3) >= 16],
    ['suite5', 'En rythme', 'Gagne 5 virages de suite', (d, b, c) => c.suite >= 5],
    ['ct1', 'Marché conclu', 'Remplis un contrat', d => d.contrats?.faits >= 1],
    ['ct25', 'Homme de parole', 'Remplis 25 contrats', d => d.contrats?.faits >= 25],
    ['n10', 'Niveau 10', 'Atteins le niveau 10', (d, b) => b.niveau >= 10],
    ['n25', 'Niveau 25', 'Atteins le niveau 25', (d, b) => b.niveau >= 25],
  ].map(([id, nom, texte, f]) => ({ id, nom, texte, f }));
  function verifier(id, c = {}) {
    const d = lire(id), b = bilan(id), neufs = SUCCES.filter(s => !d.succes[s.id] && s.f(d, b, c));
    for (const s of neufs) d.succes[s.id] = Date.now();
    return neufs;
  }

  /* ---------- garage : ce qui se débloque, et quand ---------- */
  const PALETTE = [['rouge', 'Rouge signal', '#f0401a'], ['orange', 'Orange vif', '#ff8a1f'], ['jaune', 'Jaune piste', '#ffd21f'], ['vert', 'Vert citron', '#8ddc2f'], ['bleu', 'Bleu course', '#1573f0'], ['blanc', 'Blanc nacré', '#f3f5f7'], ['noir', 'Noir profond', '#111318'], ['gris', 'Gris acier', '#8b949e'], ['rose', 'Rose néon', '#ff4f9a'], ['cyan', 'Cyan glacé', '#19d3ff'], ['violet', 'Prune', '#7a3bd1'], ['bronze', 'Bronze', '#a8672e']].map(([id, nom, hex]) => ({ id, nom, hex }));
  const G = typeof Garage !== 'undefined' ? Garage : null, CATS = ['palette', 'finition', 'motif', 'jantes', 'neon', 'aileron', 'chapeau'];
  // Récompenses des circuits à tas, posées sur le toit (chapeaux.js)
  const TOITS = [['aucun', 'Rien'], ['bonhomme', 'Chapeau du bonhomme'], ['pneu', 'Pneu porte-bonheur'], ['feuilles', 'Couronne de feuilles']].map(([id, nom]) => ({ id, nom }));
  const OPTIONS = Object.fromEntries(CATS.map(c => [c, G?.options?.[c] || (c === 'palette' ? PALETTE : c === 'chapeau' && Circuits.TAS.length ? TOITS : [])]));
  const LIBRES = { palette: 8, finition: 1, motif: 1, jantes: 1, neon: 1, aileron: 1, chapeau: 1 };
  // Conditions dans l'ordre des options payantes de chaque catégorie. n : niveau, o : médailles d'or, p : platine, c : coupes gagnées, s : succès, m : médailles
  const PALIERS = {
    palette: ['n2', 'n4', 'n6', 'n9', 'n11', 'n14', 'n17', 'o4', 'n21', 'n26', 's20', 'p3', 'n34', 'n42', 'p8', 'n50'],
    finition: ['n5', 'n12', 'o3', 'n22', 'p2', 'n36', 'c5'],
    motif: ['n3', 'm4', 'n8', 's10', 'n16', 'c1', 'n24', 'o8', 'n32', 'p6'],
    jantes: ['m2', 'n7', 'o2', 'n15', 's15', 'n23', 'n30', 'p4', 'n40'],
    neon: ['n4', 'm6', 'n10', 's8', 'n18', 'c2', 'n28', 'p5', 'n38'],
    aileron: ['m3', 'n6', 'o1', 'n13', 'c3', 'n20', 'n33', 'p10'],
    chapeau: ['t5', 't30', 'x1'],
  };
  const THEMES = Circuits.MONDES.map(m => m.id);
  const defauts = G ? THEMES.map(t => { try { return G.defaut(t) || {}; } catch { return {}; } }) : [];
  const deBase = (cat, o) => defauts.some(s => cat === 'palette' ? [s.peinture, s.accent].includes(o.hex) : s[cat] === o.id);
  const CONDS = Object.fromEntries(CATS.map(cat => { let k = 0, libres = LIBRES[cat]; const L = {}; for (const o of OPTIONS[cat]) { if (deBase(cat, o)) L[o.id] = ''; else if (libres > 0) { libres--; L[o.id] = ''; } else L[o.id] = PALIERS[cat][k++] || 'n' + Math.min(50, 40 + k); } return [cat, L]; }));
  const TEXTE = { n: v => 'Niveau ' + v, m: v => v + ' médailles', o: v => v > 1 ? v + ' médailles d\'or' : 'Une médaille d\'or', p: v => v + ' médailles de platine', c: v => v > 1 ? v + ' coupes gagnées' : 'Gagne une coupe', s: v => v + ' succès', t: v => v + ' tas traversés', x: () => 'Gagne la Coupe Double Tranchant' };
  const COURT = { n: v => 'Niv. ' + v, m: v => v + ' méd.', o: v => v + ' or', p: v => v + ' plat.', c: v => v + (v > 1 ? ' coupes' : ' coupe'), s: v => v + ' succ.', t: v => v + ' tas', x: () => 'Coupe' };
  const CHAMP = { n: 'niveau', m: 'bronze', o: 'or', p: 'platine', c: 'coupes', s: 'succes', t: 'tas', x: 'tranchant' };
  function acces(id, cat, opt, b = bilan(id)) { const r = typeof Carriere !== 'undefined' && Carriere.acces(id, cat, opt); if (r) return r; /* pièce ou peinture d'un rival */ const c = CONDS[cat]?.[opt]; if (!c) return { ok: true, texte: '' }; const v = +c.slice(1), a = b[CHAMP[c[0]]]; return { ok: a >= v, texte: TEXTE[c[0]](v), court: COURT[c[0]](v), reste: v - a, part: Math.min(1, a / v), type: c[0] }; }
  const ouverts = id => { const b = bilan(id), S = new Set(); for (const c of CATS) for (const o of OPTIONS[c]) if (acces(id, c, o.id, b).ok) S.add(c + ':' + o.id); return S; };
  const NOMCAT = { palette: 'Peinture', finition: 'Finition', motif: 'Motif', jantes: 'Jantes', neon: 'Néon', aileron: 'Aileron', chapeau: 'Chapeau' };
  const nouveaux = (id, avant) => CATS.flatMap(c => OPTIONS[c].filter(o => !avant.has(c + ':' + o.id) && acces(id, c, o.id).ok).map(o => ({ cat: c, id: o.id, nom: o.nom, hex: o.hex, texte: NOMCAT[c] + ' : ' + o.nom })));
  // Prochain déblocage de niveau, pour donner envie
  function prochain(id) { const b = bilan(id); let m = null; for (const c of CATS) for (const o of OPTIONS[c]) { const a = acces(id, c, o.id, b); if (!a.ok && a.type === 'n' && (!m || a.reste < m.reste)) m = { ...a, nom: NOMCAT[c] + ' ' + o.nom, hex: o.hex }; } if (!m) for (const c of CATS) for (const o of OPTIONS[c]) { const a = acces(id, c, o.id, b); if (!a.ok && (!m || a.part > m.part)) m = { ...a, nom: NOMCAT[c] + ' ' + o.nom, hex: o.hex }; }
    if (m?.type === 'n') { m.xp = -lire(id).xp; for (let n = 1; n < b.niveau + m.reste; n++) m.xp += besoin(n); } return m; }
  function style(id, theme) { const s = lire(id).style[theme], base = G ? { ...G.defaut(theme) } : { peinture: { stade: '#f0401a', tokyo: '#ff5a1f', touge: '#f3f5f7', canyon: '#1573f0', boue: '#e8b02a' }[theme] || '#f0401a', accent: '#111318' }; return s ? { ...base, ...s } : base; }
  function changerStyle(id, theme, champ, v) { const d = lire(id), T = theme ? [theme] : THEMES; for (const t of T) d.style[t] = { ...style(id, t), [champ]: v }; garder(id); }

  // XP reçue hors d'une fin de course (contrats, envie.js) : rend ce qui se débloque. À l'appelant de garder le profil
  function crediter(id, xp) { const libres = ouverts(id); lire(id).xp += xp; return nouveaux(id, libres); }

  /* ---------- fin de course ---------- */
  // c : { circuit (fiche), t, propre, drift (s), combo, vmax, rivaux, place, avance, bossBattu, record, secteurs, pilotes, temps }
  function course(id, c) {
    const d = lire(id), f = c.circuit, avant = { xp: d.xp, niveau: niveau(d.xp) }, libres = ouverts(id), gains = [], dit = (nom, xp) => { xp = Math.round(xp); if (xp > 0) { gains.push([nom, xp]); d.xp += xp; } };
    const m0 = medaille(id, f.id), rang = Circuits.rang(f, c.t);
    if (!c.abandon) { d.courses++; d.km += f.long / 1000; } d.temps += c.temps || c.t; d.drift += c.drift || 0; d.combo = Math.max(d.combo, c.combo || 0); d.vol = Math.max(d.vol, c.vol || 0); d.sauts += c.sauts || 0; d.froles += c.froles || 0; d.tas = (d.tas || 0) + (c.tas || 0); d.tasPlein = (d.tasPlein || 0) + (c.tasPlein || 0); d.boue += c.boue || 0; d.chaine = Math.max(d.chaine, c.chaine || 0); if (f.points) d.points += Sim.ptsDe(c.t);
    d.vmax = Math.max(d.vmax, Math.round(c.vmax || 0)); d.mondes[f.monde] = (d.mondes[f.monde] || 0) + 1;
    if (!c.abandon) dit('Course terminée', 60 + f.long / 1000 * 70);
    if (c.propre) { d.propres++; dit(f.obstacles ? 'Sans rien toucher' : 'Sans toucher un mur', 60 + f.long / 1000 * 15); }
    if (f.points) dit('Points de drift', Math.min(320, 160 * Sim.ptsDe(c.t) / Math.max(1, Sim.ptsDe(f.medailles.or)))); else if (f.drift && c.drift > 1) dit('Drift', Math.min(200, c.drift * 7));
    if (c.sauts) dit(c.sauts > 1 ? c.sauts + ' sauts' : 'Saut', Math.min(120, c.sauts * 15)); if (c.froles) dit(c.froles > 1 ? c.froles + ' obstacles frôlés' : 'Obstacle frôlé', Math.min(120, c.froles * 12)); if (c.tas) dit(c.tas > 1 ? c.tas + ' tas traversés' : 'Tas traversé', Math.min(80, c.tas * 8)); if (c.boue > 60) dit('Boue traversée', Math.min(100, c.boue / 8));
    if (c.record) dit('Record personnel', 120);
    let battus = 0; const S = d.secteurs[f.id] ||= []; (c.secteurs || []).forEach((s, i) => { if (s && (!S[i] || s < S[i])) { if (S[i]) battus++; S[i] = s; } }); if (battus) dit(battus > 1 ? battus + ' secteurs records' : 'Secteur record', battus * 30);
    if (c.rivaux) dit(c.rivaux + 1 - c.place > 1 ? 'Adversaires battus' : 'Adversaire battu', (c.rivaux + 1 - c.place) * 25); if (c.rivaux && c.place === 1) d.victoires++;
    if (c.bossBattu) { d.boss++; d.bossMondes[f.monde] = 1; dit('Boss battu', 250); }
    if (rang > m0) { let xp = 0; if (!Circuits.perso(f.id)) for (let k = m0 + 1; k <= rang; k++) xp += XPMED[k]; d.med[f.id] = rang; dit('Médaille ' + ["de bronze", "d'argent", "d'or", 'de platine'][rang], xp); }
    if (c.plus) dit(...c.plus); for (const x of c.extras || []) dit(...x); // contrats et virages gagnés (envie.js)
    const ctx = { ...c, rang: Circuits.perso(f.id) ? -1 : rang, secteursBattus: battus }; let succes = verifier(id, ctx); if (succes.length) { dit(succes.length > 1 ? succes.length + ' succès' : 'Succès', succes.length * 100); succes = succes.concat(verifier(id, ctx)); }
    const fin = { rang, nouvelle: rang > m0, avant, apres: { xp: d.xp, niveau: niveau(d.xp) }, gains, succes, deblocages: nouveaux(id, libres), battus, stocke: garder(id) }; return fin;
  }

  /* ---------- coupes ---------- */
  const COUPES = [
    { id: 'stade', monde: 'stade', nom: 'Coupe du Stade', force: 1.14, circuits: ['stade', 'epingles', 'vitesse', 'prix'], mot: 'Pour débuter. Quatre courses rapides au soleil.' },
    { id: 'tokyo', monde: 'tokyo', nom: 'Coupe des Néons', force: 1.07, circuits: ['tokyo', 'n7', 'port', 'neons'], mot: 'De nuit sous la pluie. Le drift fait la différence.' },
    { id: 'touge', monde: 'touge', nom: 'Coupe du Col', force: 1.02, circuits: ['touge', 'montee', 'touge', 'descente'], mot: 'Des épingles et du vide. Le col se court deux fois : à toi de progresser.' },
    { id: 'canyon', monde: 'canyon', nom: 'Coupe du Désert', force: 1.01, circuits: ['canyon', 'c5', 'mesa', 'desert'], mot: 'Longues lignes droites et grands virages rouges.' },
    { id: 'drift', monde: 'tokyo', nom: 'Championnat de Drift', force: 1.02, circuits: ['derive', 'derivemesa', 'derivecol'], mot: 'Pas de chrono : le plus gros score gagne. Reste en travers.' },
    { id: 'cascade', monde: 'canyon', nom: 'Coupe des Cascadeurs', force: 1.03, circuits: ['tremplins', 'chicanes', 'barrages', 'cascade'], mot: 'Tremplins, épaves et chicanes. Garde les yeux loin devant.' },
    { id: 'terrain', monde: 'boue', nom: 'Championnat Tout-terrain', force: 1.03, circuits: ['fondrieres', 'b4', 'carriere', 'foret'], mot: 'En 4x4 dans la boue, les gués et les bosses.' },
    { id: 'tranchant', monde: 'touge', nom: 'Coupe Double Tranchant', force: 1.04, circuits: ['casse', 'marche', 'scierie', 'bonshommes', 'convoi'], mot: 'Des tas plein la route. Contourne pour assurer, fonce pour tenter.' },
    { id: 'monde', monde: 'canyon', nom: 'Grand Tour Ghostline', force: .98, circuits: ['ligne', 'port', 'descente', 'foret', 'desert', 'mesa'], mot: 'Six longues courses dans les cinq mondes. La plus dure.' },
  ].filter(c => c.circuits.every(Circuits.valable));
  const POINTS = [15, 12, 10, 8, 6, 4];
  /* ---------- niveau des adversaires ----------
     Trois vrais pilotes en piste, choisis pour leur rythme : jamais d'aide ni de frein caché. `x` : leur temps par rapport au repère du circuit ; `p` : leur score par rapport au score repère.
     Sans pitié : les trois meilleurs tours connus, IA entraînées comprises. */
  const NIVEAUX = {
    detente: { nom: 'Détente', mot: 'Ils prennent leur temps. Pour apprendre.', x: [1.27, 1.36, 1.46], p: [.45, .32, .2] },
    normal: { nom: 'Normal', mot: 'Ils roulent propre et font peu d\'erreurs.', x: [1.06, 1.13, 1.2], p: [1.15, .8, .55] },
    rapide: { nom: 'Rapide', mot: 'Il faut viser l\'or pour les suivre.', x: [.97, 1.01, 1.05], p: [2.6, 1.8, 1.3] },
    sans: { nom: 'Sans pitié', mot: 'Les meilleurs tours connus. Bon courage.' },
  };
  const ORDREN = Object.keys(NIVEAUX);
  // Le rival numéro k d'un niveau. `ia` : cerveaux de l'entraînement en cours [{ time, w, gen }] ; `pris` : tours déjà utilisés ; `sauf` : pilotes à cet écran
  function adversaire(niv, k, f, piste, ia, sauf, pris) {
    const N = NIVEAUX[niv], P = f.points, val = t => P ? Sim.ptsDe(t) : t, rep = val(f.repere), libre = e => !pris.has(e.r || e.id);
    const vivier = [...Scores.all(f.id).filter(e => !sauf.includes(e.who)), ...ia.map(r => ({ id: 'ia' + r.gen, who: 'ia', gen: r.gen, t: r.time, brain: r.w }))].filter(e => e.t && libre(e)); let e;
    if (niv === 'sans') { const T = [...vivier, ...Race.essaisDe(piste, true).filter(libre)].sort((a, b) => a.t - b.t), dernier = pris.dernier || 0; e = T.find(x => !dernier || (P ? val(x.t) < dernier * .97 : x.t > dernier * 1.012)) || T[0]; }
    else { const but = rep * (P ? N.p : N.x)[k], ecart = x => Math.abs(val(x.t) / but - 1); e = vivier.filter(x => ecart(x) < (P ? .15 : .025)).sort((a, b) => ecart(a) - ecart(b))[0] || Race.fantome(piste, P ? Sim.cleDe(but) : but, pris) || [...vivier, ...Race.essaisDe(piste).filter(libre)].sort((a, b) => ecart(a) - ecart(b))[0]; }
    if (!e) return null; pris.add(e.r || e.id); pris.dernier = val(e.t); const v = RIVAUX[k]; return { nom: v.nom, c: v.c, entree: e.id ? e : { ...e, id: 'niv:' + k } };
  }
  const niveauAdv = id => NIVEAUX[lire(id).niv] ? lire(id).niv : 'normal';
  function changerNiveau(id, n) { const d = lire(id); d.niv = n; d.serieN = 0; garder(id); }
  /* Après une course contre eux : deux défaites larges de suite, ou trois victoires faciles, et on propose le niveau d'à côté.
     `t` : le résultat ; `rivaux` : les leurs. Renvoie le niveau proposé, ou null. Une proposition ignorée ne revient qu'après une nouvelle série. */
  function ajuster(id, f, t, rivaux) {
    const d = lire(id), i = ORDREN.indexOf(niveauAdv(id)), R = rivaux.filter(Boolean).sort((a, b) => a - b); if (!R.length) return null; const r = x => f.points ? Sim.ptsDe(x) / Math.max(1, Sim.ptsDe(t)) : t / x; // plus de 1 : il est devant
    const large = r(R[R.length - 1]) > (f.points ? 1.15 : 1.02) || r(R[0]) > (f.points ? 1.8 : 1.12), facile = r(R[0]) < (f.points ? .8 : .97); d.serieN = large ? Math.min(0, d.serieN || 0) - 1 : facile ? Math.max(0, d.serieN || 0) + 1 : 0;
    const n = d.serieN <= -2 ? ORDREN[i - 1] : d.serieN >= 3 ? ORDREN[i + 1] : null; if (n || Math.abs(d.serieN) > 3) d.serieN = 0; garder(id); return n || null;
  }
  // Ordre conseillé pour découvrir le jeu : on change de monde souvent, la difficulté monte doucement
  const PARCOURS = ['stade', 'tokyo', 'fondrieres', 'casse', 'huit', 'tremplins', 'desert', 'vitesse', 'spirale', 'derive', 'marche', 'touge', 'chicanes', 'canyon', 'noeud', 'scierie', 'ligne', 'epingles', 'barrages', 'port', 'colimacon', 'derivemesa', 'rosace', 'convoi', 'montee', 'carriere', 'traversee', 'cascade', 'parking', 'bonshommes', 'tirebouchon', 'mesa', 'prix', 'derivecol', 'descente', 'neons', 'foret'].filter(id => Sim.TRACKS[id]);
  // Circuit suivant : le premier du parcours encore sans médaille ni temps, puis le premier où il manque la médaille la plus basse
  function suivant(id, ici) { const L = PARCOURS.filter(c => c !== ici), vierge = L.find(c => !Scores.list(c, id)[0] && medaille(id, c) < 0); if (vierge) return vierge; const i = PARCOURS.indexOf(ici), T = [...PARCOURS.slice(i + 1), ...PARCOURS.slice(0, Math.max(0, i))], bas = Math.min(...T.map(c => medaille(id, c))); return T.find(c => medaille(id, c) === bas); }
  const RIVAUX = [{ nom: 'Nova', f: 1, c: '#ff5fa8' }, { nom: 'Kaze', f: 1.045, c: '#19d3ff' }, { nom: 'Volt', f: 1.09, c: '#c8f03a' }, { nom: 'Brume', f: 1.15, c: '#b9c4ff' }, { nom: 'Sable', f: 1.22, c: '#ffb45c' }];
  const graine = s => { let h = 7; for (const x of String(s)) h = (h * 31 + x.charCodeAt(0)) >>> 0; return h; };
  // Les cinq rivaux d'une manche : un vrai temps du classement s'il y en a un proche de leur niveau, sinon un temps de référence
  // `piste` : le circuit chargé. Il sert à mettre en piste un pilote d'essai au rythme voulu quand aucun vrai temps ne convient.
  function rivauxManche(coupe, k, f, moi, piste) {
    const r = Sim.rng(graine(coupe.id + k + f.id)), dispo = Scores.all(f.id).filter(e => e.who !== moi), pris = new Set();
    return RIVAUX.map(v => {
      // Au score, le niveau se lit dans l'autre sens : le meilleur rival marque à peu près le score de la médaille d'or
      const niv = v.f * coupe.force * (.965 + r() * .07), but = f.points ? Sim.cleDe(Sim.ptsDe(f.repere) * 2.6 / niv ** 7) : Math.round(f.repere * niv * 100) / 100, proche = x => f.points ? Math.abs(Sim.ptsDe(x.t) / Sim.ptsDe(but) - 1) < .15 : Math.abs(x.t / but - 1) < .05;
      const e = dispo.filter(x => !pris.has(x) && proche(x)).sort((a, b) => Math.abs(a.t - but) - Math.abs(b.t - but))[0]; if (e) pris.add(e); let x = e; if (!x && piste) { const g = Race.fantome(piste, but, pris); if (g) { pris.add(g.r); x = { ...g, id: 'rival:' + v.nom }; } }
      return { nom: v.nom, c: v.c, t: x ? x.t : but, entree: x || null };
    });
  }
  function ouvrirCoupe(id, coupe) { const d = lire(id); if (!d.coupe || d.coupe.id !== coupe.id) d.coupe = { id: coupe.id, res: [] }; garder(id); return d.coupe; }
  // Classement cumulé : [{ nom, c, moi, pts, dernier }]
  function classement(id, coupe, res = lire(id).coupe?.res || []) {
    const L = [{ nom: Scores.name(id), moi: true, c: '#fff' }, ...RIVAUX.map(v => ({ nom: v.nom, c: v.c }))].map(p => ({ ...p, pts: 0, dernier: 0, temps: 0 }));
    for (const m of res) { const O = m.map((t, i) => [t, i]).sort((a, b) => a[0] - b[0]); O.forEach(([t, i], k) => { L[i].pts += POINTS[k]; L[i].dernier = POINTS[k]; L[i].temps += t; }); }
    return L.sort((a, b) => b.pts - a.pts || a.temps - b.temps);
  }
  function mancheCoupe(id, coupe, k, temps) {
    const d = lire(id), c = d.coupe; c.res[k] = temps; const C = classement(id, coupe, c.res), rang = C.findIndex(p => p.moi) + 1, finie = c.res.length >= coupe.circuits.length;
    let gain = 0; if (finie) { const a = d.coupes[coupe.id]; const prime = [900, 600, 400, 200, 150, 100][rang - 1]; gain = Math.max(0, prime - (c.prime || 0)); /* manche rejouée : seulement ce qui manque */ c.prime = Math.max(prime, c.prime || 0); if (!a || rang < a.rang) d.coupes[coupe.id] = { rang, pts: C[rang - 1].pts, date: Date.now() }; }
    garder(id); return { classement: C, rang, finie, gain };
  }
  const finirCoupe = id => { lire(id).coupe = null; garder(id); };

  /* ---------- défi du jour ---------- */
  const jour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const veille = j => { const [a, m, d] = j.split('-').map(Number); return jour(new Date(a, m - 1, d - 1)); };
  // Les circuits à tas n'entrent dans le tirage qu'à partir du 25 décembre 2026 : les défis d'avant ne changent pas
  const ANCIENS = Circuits.TOUS.filter(id => !Circuits.TAS.includes(id) && !Circuits.CROIX.includes(id));
  function defi(j = jour()) {
    const TOUS = j < '2026-12-25' ? ANCIENS  : j < '2026-12-31' ? [...ANCIENS, ...Circuits.TAS] : [...ANCIENS, ...Circuits.TAS, ...Circuits.CROIX], r = Sim.rng(graine('defi' + j)), hasard = r() < .3, id = hasard ? 'rncb'[Math.floor(r() * 4)] + (1 + Math.floor(r() * 999)) : TOUS[Math.floor(r() * TOUS.length)], f = Circuits.fiche(id), m = f.medailles, k = r();
    const o = f.points ? { type: k < .3 ? 'propre' : 'temps', but: k < .3 ? m.bronze : k < .75 ? m.argent : Sim.cleDe((Sim.ptsDe(m.or) + Sim.ptsDe(m.argent)) / 2) } : f.drift && f.monde !== 'boue' && k < .34 ? { type: 'drift', but: Math.round(f.long / 1000 * 10) / 10 } : k < .6 ? { type: 'propre', but: m.bronze } : { type: 'temps', but: k < .8 ? m.argent : (m.or + m.argent) / 2 };
    return { jour: j, circuit: id, fiche: f, ...o };
  }
  const reussi = (d, c) => d.type === 'drift' ? c.bonus >= d.but : d.type === 'propre' ? c.propre && c.t <= d.but : c.t <= d.but;
  // Horloge reculée d'un jour (voyage vers l'ouest) : le défi de « demain » est déjà fait, celui d'aujourd'hui aussi
  const dejaFait = (d, j) => d.dernier === j || !!d.dernier && veille(d.dernier) === j;
  function serie(id) { const d = lire(id).defi, j = jour(), fait = dejaFait(d, j); return { n: fait || d.dernier === veille(j) ? d.serie : 0, fait, max: d.max, total: d.total }; }
  // j : le jour du défi relevé. Commencé avant minuit et fini après, il compte pour la veille
  function validerDefi(id, j = jour()) { const d = lire(id).defi; if (dejaFait(d, j)) return 0; d.serie = d.dernier === veille(j) ? d.serie + 1 : 1; d.dernier = j; d.total++; d.max = Math.max(d.max, d.serie); garder(id); return 200 + Math.min(7, d.serie) * 50; }

  return { lire, garder, niveau, besoin, NOMS, rattraper, medaille, bilan, SUCCES, verifier, OPTIONS, CATS, NOMCAT, acces, prochain, style, changerStyle, course, COUPES, POINTS, RIVAUX, NIVEAUX, ORDREN, PARCOURS, suivant, adversaire, niveauAdv, changerNiveau, ajuster, rivauxManche, ouvrirCoupe, classement, mancheCoupe, finirCoupe, defi, reussi, serie, validerDefi, jour, MAXI, crediter };
})();
