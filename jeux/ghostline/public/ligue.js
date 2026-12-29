/* La ligue de la semaine : trois circuits imposés, un classement qui repart à zéro chaque lundi, six divisions du bronze à la légende.
   Trois parties, dans cet ordre :
   - Ligue.regles : calculs purs, les mêmes dans la page et sur le serveur (semaine, circuits, points, classement, montées) ;
   - Ligue.serveur : rangement sur le disque, appelé par server.js ;
   - la page : garde la semaine de ce navigateur, ou va la chercher sur le serveur. L'affichage est dans ligue-ecran.js.
   Les temps de la ligue sont rangés à part. Les classements et les fantômes déjà enregistrés ne sont jamais touchés. */
const Ligue = (() => {
  const HEURE = 3600e3, JOUR = 24 * HEURE;

  /* ---------- la semaine : du lundi 0 h au dimanche minuit, heure de Paris, pour que tout le monde joue la même ---------- */
  // Heure d'été en Europe : du dernier dimanche de mars au dernier dimanche d'octobre, à 1 h en temps universel
  const dernierDimanche = (an, mois) => { const d = new Date(Date.UTC(an, mois + 1, 0, 1)); return d.getTime() - d.getUTCDay() * JOUR; };
  const decalage = t => { const an = new Date(t).getUTCFullYear(); return t >= dernierDimanche(an, 2) && t < dernierDimanche(an, 9) ? 2 * HEURE : HEURE; };
  const cle = t => new Date(t).toISOString().slice(0, 10), minuit = s => Date.parse(s + 'T00:00:00Z');
  // Une semaine porte la date de son lundi : « 2026-12-28 »
  const semaine = t => { const local = t + decalage(t), jour = Math.floor(local / JOUR); return cle((jour - (jour + 3) % 7) * JOUR); };
  const decaler = (s, n) => cle(minuit(s) + 7 * n * JOUR);
  const debut = s => minuit(s) - decalage(minuit(s)), fin = s => debut(decaler(s, 1));
  const numero = s => Math.round((minuit(s) - minuit('2026-12-21')) / (7 * JOUR));
  const valable = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(minuit(s)) && new Date(minuit(s)).getUTCDay() === 1;

  /* ---------- hasard reproductible, sans dépendre de sim.js : les semaines ne changent pas si le jeu change ---------- */
  const graine = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const hasard = s => { let a = graine(s); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

  /* ---------- les trois circuits ----------
     Un de vitesse, un de glisse, un à pièges. Chaque liste est parcourue en entier, dans un ordre tiré au sort, avant de recommencer.
     Ne pas modifier ces listes en cours de semaine : les circuits imposés changeraient pour tout le monde. */
  const POTS = [
    ['vitesse', ['stade', 'vitesse', 'canyon', 'ligne', 'desert', 'epingles', 'traversee', 'prix', 'mesa']],
    ['glisse', ['tokyo', 'touge', 'port', 'derive', 'montee', 'derivecol', 'descente', 'neons', 'derivemesa']],
    ['pièges', ['tremplins', 'chicanes', 'barrages', 'fondrieres', 'casse', 'cascade', 'scierie', 'marche', 'carriere', 'convoi', 'bonshommes', 'foret']],
  ];
  // Circuits qui se croisent : ils entrent dans les listes à partir de cette semaine-là, celles d'avant ne bougent pas
  const CROIX_DES = '2027-01-11', CROIX = [['huit', 'spirale', 'rosace'], ['parking', 'tirebouchon', 'noeud'], ['colimacon']];
  const melange = (L, s) => { const r = hasard(s), M = [...L]; for (let i = M.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [M[i], M[j]] = [M[j], M[i]]; } return M; };
  function circuits(s) {
    const n = numero(s); return POTS.map(([nom, L0], k) => {
      const L = s < CROIX_DES ? L0 : [...L0, ...CROIX[k]];
      const tour = Math.floor(n / L.length), M = melange(L, `${nom}:${tour}`), avant = melange(L, `${nom}:${tour - 1}`);
      if (M[0] === avant[L.length - 1]) [M[0], M[1]] = [M[1], M[0]]; // jamais deux semaines de suite le même
      return M[n - tour * L.length];
    });
  }

  /* ---------- les points : d'un temps, ou d'un score de drift, à un nombre qui se compare d'un circuit à l'autre ----------
     Les médailles servent de repères : 250 au bronze, 450 à l'argent, 700 à l'or, 1000 au platine. Au-delà du platine, ça continue. */
  const PALIERS = [['bronze', 250], ['argent', 450], ['or', 700], ['platine', 1000]], PLANCHER = 40;
  const score = t => (1000 - t) * 1000; // comme Sim.ptsDe : au score, un résultat est une clé dont la plus petite gagne
  const niveaux = f => PALIERS.map(([k, p]) => [f.points ? score(f.medailles[k]) : f.medailles[k], p]); // [valeur, points], du bronze au platine
  const pente = f => { const N = niveaux(f); return 300 / (N[3][0] - N[2][0]) * (f.points ? .9 : 1); }; // points par seconde, ou par point de drift, passé le platine
  function points(f, t) {
    if (!(t > 0)) return 0; const v = f.points ? score(t) : t, N = niveaux(f), mieux = (a, b) => f.points ? a >= b : a <= b;
    if (mieux(v, N[3][0])) return Math.round(Math.min(2000, 1000 + (v - N[3][0]) * pente(f)));
    for (let k = 2; k >= 0; k--) if (mieux(v, N[k][0])) return Math.floor(N[k][1] + (v - N[k][0]) / (N[k + 1][0] - N[k][0]) * (N[k + 1][1] - N[k][1]));
    return Math.max(PLANCHER, Math.floor(f.points ? 250 * v / N[0][0] : 250 - (v / N[0][0] - 1) * 500));
  }
  // Le résultat qui rapporte `p` points : sert aux pilotes du jeu
  function resultat(f, p) {
    const N = niveaux(f); let v; if (p >= 1000) v = N[3][0] + (p - 1000) / pente(f); else if (p < 250) v = f.points ? N[0][0] * p / 250 : N[0][0] * (1 + (250 - p) / 500);
    else { const k = p >= 700 ? 2 : p >= 450 ? 1 : 0; v = N[k][0] + (p - N[k][1]) / (N[k + 1][1] - N[k][1]) * (N[k + 1][0] - N[k][0]); }
    return f.points ? 1000 - Math.round(v) / 1000 : Math.round(v * 100) / 100;
  }

  /* ---------- divisions ----------
     `forces` : points par circuit visés par les six pilotes du jeu de la division, du plus fort au plus faible. */
  const DIVISIONS = [
    { id: 'bronze', nom: 'Bronze', c: '#e39a5f', o: '#8a4a20', forces: [470, 390, 310, 240, 170, 110] },
    { id: 'argent', nom: 'Argent', c: '#e8eef4', o: '#7d8a98', forces: [640, 550, 460, 380, 300, 220] },
    { id: 'or', nom: 'Or', c: '#ffd84a', o: '#b57a00', forces: [810, 720, 630, 540, 450, 360] },
    { id: 'platine', nom: 'Platine', c: '#c9fff4', o: '#3aa79b', forces: [960, 880, 800, 710, 620, 520] },
    { id: 'diamant', nom: 'Diamant', c: '#8fc4ff', o: '#2f5fd0', forces: [1070, 1000, 930, 850, 770, 680] },
    { id: 'legende', nom: 'Légende', c: '#ff7ad1', o: '#7a2bd6', forces: [1150, 1100, 1040, 970, 890, 800] },
  ];
  const ROBOTS = [['Mistral', '#7fd6ff'], ['Comète', '#ffe27a'], ['Rafale', '#ff8a5c'], ['Orage', '#9f8bff'], ['Silex', '#b9c0c9'], ['Braise', '#ff5f6d'], ['Cobalt', '#4f8dff'], ['Menthe', '#7ff0b8'], ['Vertigo', '#d98aff'], ['Dune', '#e6b566'], ['Écho', '#a8f0ff'], ['Piment', '#ff6a3d']];
  /* Les six pilotes du jeu d'une division : tirés au sort chaque semaine, connus d'avance, les mêmes pour tout le monde.
     Chacun court une première fois en début de semaine, puis améliore son temps avant dimanche soir. */
  const equipes = new Map();
  function robots(s, div, fiche) {
    const k = s + ':' + div; if (equipes.has(k)) return equipes.get(k); const r = hasard('robots:' + k), noms = melange(ROBOTS, 'noms:' + k), C = circuits(s), t0 = debut(s);
    const L = DIVISIONS[div].forces.map((force, i) => ({ who: 'bot:' + i, nom: noms[i][0], c: noms[i][1], robot: true, essais: Object.fromEntries(C.map(c => {
      const but = force * (.92 + r() * .16), f = fiche(c), premier = t0 + (.2 + r() * 2.3) * JOUR, second = t0 + (3 + r() * 3.7) * JOUR;
      return [c, [{ t: resultat(f, but * .86), date: Math.round(premier) }, { t: resultat(f, but), date: Math.round(second) }]];
    })) }));
    if (equipes.size > 40) equipes.clear(); equipes.set(k, L); return L;
  }
  const montent = n => Math.max(3, Math.ceil(n * .3)), descendent = n => Math.max(2, Math.floor(n * .2)), DERNIERE = DIVISIONS.length - 1;
  // Total qui aurait suffi à monter depuis cette division, face aux pilotes du jeu
  const seuil = div => DIVISIONS[div].forces[2] * 3;
  // La division de la semaine suivante. Un pilote bien trop fort pour sa division en saute plusieurs d'un coup
  function suivante(div, rang, n, pts) {
    if (!pts) return div; if (rang <= montent(n)) { let d = Math.min(DERNIERE, div + 1); while (d < DERNIERE && d > div && pts >= seuil(d)) d++; return d; }
    return rang > n - descendent(n) ? Math.max(0, div - 1) : div;
  }
  /* Le classement d'une division à un instant donné. `pilotes` : [{ who, nom, temps: { circuit: { t, date, id } } }]
     Rend des lignes triées : { who, nom, robot, pts, par: { circuit: { t, pts, date, id } }, faits, date, rang, vers }. */
  function classer(s, div, instant, pilotes, fiche) {
    const C = circuits(s), ligne = (p, temps) => {
      const par = {}; let pts = 0, date = 0; for (const c of C) { const e = temps[c]; if (!e || !(e.t > 0)) continue; const n = points(fiche(c), e.t); par[c] = { ...e, pts: n }; pts += n; date = Math.max(date, e.date || 0); }
      return { who: p.who, nom: p.nom, c: p.c, robot: !!p.robot, par, pts, date, faits: Object.keys(par).length };
    };
    const L = pilotes.map(p => ligne(p, p.temps || {})); if (div !== null) for (const p of robots(s, div, fiche)) L.push(ligne(p, Object.fromEntries(C.map(c => [c, p.essais[c].filter(e => e.date <= instant).pop()]))));
    L.sort((a, b) => b.pts - a.pts || a.date - b.date || (a.robot ? 1 : 0) - (b.robot ? 1 : 0) || (a.who < b.who ? -1 : 1)); // à égalité, le premier arrivé garde sa place
    L.forEach((x, i) => { x.rang = i + 1; x.vers = div === null ? null : suivante(div, i + 1, L.length, x.pts); }); return L;
  }

  /* ---------- le lundi : chacun monte, reste ou descend ----------
     etats : { pilote: { div, sem (semaine en cours pour lui), abs (semaines sans courir), hist } }, temps(semaine) : { pilote: { circuit: temps } }.
     Une semaine sans courir fait descendre d'une division, mais une seule fois : après de longues vacances, on n'est pas ramené au bronze.
     Rend les pilotes dont l'état a changé. */
  const GARDE = 12; // semaines gardées dans l'historique d'un pilote
  function cloturer(etats, temps, courante, fiche) {
    const change = new Set(), ouverts = () => Object.keys(etats).filter(w => etats[w].sem < courante);
    for (let L = ouverts(); L.length; L = ouverts()) {
      const s = L.reduce((a, w) => etats[w].sem < a ? etats[w].sem : a, courante), T = temps(s) || {}, ici = L.filter(w => etats[w].sem === s), apres = decaler(s, 1);
      const court = w => T[w] && circuits(s).some(c => T[w][c]?.t > 0), places = {};
      for (const div of new Set(ici.map(w => etats[w].div))) { // tout est calculé avec les divisions de la semaine finie, avant de déplacer qui que ce soit
        const R = classer(s, div, fin(s) - 1, ici.filter(w => etats[w].div === div && court(w)).map(w => ({ who: w, temps: T[w] })), fiche);
        for (const x of R) if (!x.robot) places[x.who] = { s, div, rang: x.rang, sur: R.length, pts: x.pts, vers: x.vers };
      }
      for (const w of ici) {
        const e = etats[w]; change.add(w); e.sem = apres;
        if (places[w]) { noter(e, places[w]); e.abs = 0; } else { if (!e.abs && e.div > 0) noter(e, { s, div: e.div, absent: 1, vers: e.div - 1 }); e.abs = (e.abs || 0) + 1; }
      }
    } return change;
  }
  const noter = (e, h) => { e.div = h.vers; e.hist = [h, ...(e.hist || [])].slice(0, GARDE); };
  // Un état lu dans une sauvegarde : jamais de quoi bloquer le jeu
  const sain = (e, courante) => ({ div: Number.isInteger(e?.div) && e.div >= 0 && e.div <= DERNIERE ? e.div : 0, sem: valable(e?.sem) && e.sem <= courante && numero(courante) - numero(e.sem) < 520 ? e.sem : courante, abs: e?.abs > 0 ? Math.floor(e.abs) : 0, hist: (Array.isArray(e?.hist) ? e.hist : []).filter(h => h && valable(h.s) && DIVISIONS[h.div] && DIVISIONS[h.vers]).slice(0, GARDE) });
  // Prime du lundi, en XP : la place compte, la division aussi
  const prime = h => h.absent || !h.pts ? 0 : Math.round(([500, 350, 250][h.rang - 1] || 120) * (1 + h.div * .25) / 10) * 10 + (h.vers > h.div ? 150 * (h.vers - h.div) : 0);

  const regles = { semaine, decaler, debut, fin, numero, valable, circuits, points, resultat, DIVISIONS, robots, montent, descendent, seuil, suivante, classer, cloturer, sain, prime, POTS };

  /* ---------- le serveur ----------
     DATA/ligue/pilotes/<id>.json : { id, div, sem, abs, hist } ; DATA/ligue/semaines/<lundi>/<id>.json : { id, temps: { circuit: temps avec ses touches } }.
     Le tour a déjà été rejoué par l'arbitre de server.js quand il arrive ici. */
  function serveur({ dossier, lire, ecrire, compter, nomDe, log, maintenant = Date.now, fiches }) {
    const fs = require('fs'), path = require('path'), DP = path.join(dossier, 'pilotes'), DS = path.join(dossier, 'semaines'), fichier = id => Buffer.from(id).toString('hex') + '.json', fiche = c => fiches[c];
    const etats = Object.create(null), temps = new Map(), nu = ({ r, d, m, ...e }) => e, objet = o => !!o && typeof o === 'object' && !Array.isArray(o); // en mémoire : tout sauf les touches
    const noms = d => { try { return fs.readdirSync(d); } catch { return []; } }, GARDEES = 4; let vue = '';
    const de = s => { let T = temps.get(s); if (!T) temps.set(s, T = {}); return T; };
    function boot() {
      const cur = semaine(maintenant());
      for (const f of noms(DP)) if (f.endsWith('.json')) { const e = lire(path.join(DP, f)); if (objet(e) && typeof e.id === 'string' && fichier(e.id) === f && nomDe(e.id)) { etats[e.id] = sain(e, cur); compter(path.join(DP, f)); } }
      for (const s of noms(DS)) if (valable(s)) for (const f of noms(path.join(DS, s))) if (f.endsWith('.json')) {
        const e = lire(path.join(DS, s, f)); if (!objet(e) || typeof e.id !== 'string' || fichier(e.id) !== f || !objet(e.temps) || !nomDe(e.id)) continue; compter(path.join(DS, s, f));
        de(s)[e.id] = Object.fromEntries(Object.entries(e.temps).filter(([c, x]) => fiches[c] && objet(x) && x.t > 0).map(([c, x]) => [c, nu(x)])); etats[e.id] ||= sain({ sem: s }, cur);
      }
      tourner();
    }
    const garder = w => ecrire(path.join(DP, fichier(w)), { id: w, ...etats[w] });
    // Appelé avant chaque réponse : au changement de semaine, les divisions sont recalculées une fois, et les vieux temps effacés
    function tourner() {
      const cur = semaine(maintenant()); if (vue === cur) return cur; const C = cloturer(etats, s => temps.get(s), cur, fiche); for (const w of C) try { garder(w); } catch (e) { log('Ligue : division non gardée,', w, e.message); /* recalculée au prochain démarrage */ }
      if (C.size) log(`Ligue : semaine du ${cur}, ${C.size} pilotes reclassés`);
      for (const s of new Set([...temps.keys(), ...noms(DS).filter(valable)])) if (numero(cur) - numero(s) > GARDEES) { temps.delete(s); try { for (const f of noms(path.join(DS, s))) compter(path.join(DS, s, f), -1); fs.rmSync(path.join(DS, s), { recursive: true, force: true }); } catch (e) { log('Ligue : ménage impossible,', s, e.message); } }
      vue = cur; return cur;
    }
    return {
      boot,
      // Un tour vérifié entre dans la ligue s'il améliore la semaine du pilote. `deja` : ses temps gardés ailleurs, avec leur date : un vieux tour renvoyé ne compte pas
      poser(track, n, s, deja) {
        const cur = tourner(); if (s !== cur || !circuits(cur).includes(track)) return null; const T = de(cur), a = T[n.who]?.[track], avant = temps.get(decaler(cur, -1))?.[n.who]?.[track];
        if (a && a.t <= n.t || deja.some(o => o.t === n.t && o.date < debut(cur)) || avant?.t === n.t) return null;
        const f = path.join(DS, cur, fichier(n.who)), g = lire(f), e = { id: n.id, t: n.t, b: n.b, date: n.date, r: n.r, ...(n.d ? { d: n.d } : {}), ...(n.m ? { m: n.m } : {}) };
        ecrire(f, { id: n.who, temps: { ...(objet(g?.temps) ? g.temps : {}), [track]: e } }); (T[n.who] ||= {})[track] = nu(e);
        if (!etats[n.who]) { etats[n.who] = sain({}, cur); garder(n.who); } return { id: n.id };
      },
      // Les touches d'un temps de la semaine, pour en faire un fantôme
      replay(track, id) { for (const [s, T] of temps) for (const w in T) if (T[w][track]?.id === id) { const e = lire(path.join(DS, s, fichier(w)))?.temps?.[track]; if (e?.id === id) return { r: e.r, d: e.d, m: e.m }; } return null; },
      // La semaine en cours : ceux qui ont couru (les 300 meilleurs), et les pilotes demandés avec leur historique
      etat(who) {
        const cur = tourner(), T = de(cur), W = who.filter(w => nomDe(w)).slice(0, 8), total = w => circuits(cur).reduce((a, c) => a + (T[w][c] ? points(fiche(c), T[w][c].t) : 0), 0);
        const actifs = Object.keys(T).map(w => [w, total(w)]).sort((a, b) => b[1] - a[1]).slice(0, 300).map(x => x[0]), tous = new Set([...actifs, ...W.filter(w => etats[w])]), P = {};
        for (const w of tous) P[w] = { nom: nomDe(w), div: etats[w].div, temps: T[w] || {}, ...(W.includes(w) ? { hist: etats[w].hist, abs: etats[w].abs } : {}) };
        return { semaine: cur, maintenant: maintenant(), pilotes: P };
      },
      // Les temps de la semaine en cours, avec leurs touches ; et la suppression de l'un d'eux (changement de règle)
      aRevoir() { const cur = tourner(), T = de(cur), L = []; for (const who in T) { const G = lire(path.join(DS, cur, fichier(who)))?.temps; for (const track in T[who]) if (G?.[track]) L.push({ track, who, e: G[track] }); } return L; },
      corriger(track, who, id, x) { const cur = tourner(), f = path.join(DS, cur, fichier(who)), g = lire(f), e = g?.temps?.[track]; if (!e || e.id !== id) return; Object.assign(e, { t0: e.t0 || e.t, t: x.t, b: x.b, dit: 1 }); ecrire(f, g); de(cur)[who][track] = nu(e); },
      retirer(track, who, id) { const cur = tourner(), T = de(cur), f = path.join(DS, cur, fichier(who)), g = lire(f); if (g?.temps?.[track]?.id !== id) return; delete g.temps[track]; if (Object.keys(g.temps).length) ecrire(f, g); else { compter(f, -1); fs.rmSync(f, { force: true }); } delete T[who]?.[track]; if (T[who] && !Object.keys(T[who]).length) delete T[who]; },
      oublier(id) { const L = [path.join(DP, fichier(id)), ...noms(DS).map(s => path.join(DS, s, fichier(id)))]; for (const f of L) if (fs.existsSync(f)) { compter(f, -1); fs.rmSync(f, { force: true }); } delete etats[id]; for (const T of temps.values()) delete T[id]; },
      // Tout ce que la ligue garde d'un pilote, pour la copie de ses données
      donnees(id) { const S = {}; for (const s of noms(DS)) { const e = lire(path.join(DS, s, fichier(id))); if (e) S[s] = e.temps; } return { ...lire(path.join(DP, fichier(id))), semaines: S }; },
    };
  }

  if (typeof document === 'undefined' || typeof Scores === 'undefined') return { regles, serveur };

  /* ---------- la page ----------
     Seul : { etats, temps: { lundi: { pilote: { circuit: { t, date } } } } } dans ce navigateur, clé « ligue ».
     Avec un serveur : c'est lui qui compte ; on garde seulement sa dernière réponse, et les temps qui attendent d'être envoyés. */
  const store = Scores.backend, fiche = c => Circuits.fiche(c), objet = o => !!o && typeof o === 'object' && !Array.isArray(o); let ecart = 0, recu = null, etat = Scores.online ? 'attente' : 'seul', change = () => {};
  const maintenant = () => Date.now() + ecart, courante = () => semaine(maintenant());
  function lireLocal() {
    const o = store.get('ligue'), cur = courante(), G = { etats: {}, temps: {} }; if (!objet(o)) return G;
    for (const s in objet(o.temps) ? o.temps : {}) if (valable(s) && objet(o.temps[s]) && numero(cur) - numero(s) <= 4) { const T = G.temps[s] = {}; for (const w in o.temps[s]) if (objet(o.temps[s][w])) T[w] = Object.fromEntries(Object.entries(o.temps[s][w]).filter(([, e]) => objet(e) && e.t > 0)); }
    for (const w in objet(o.etats) ? o.etats : {}) G.etats[w] = sain(o.etats[w], cur); return G;
  }
  let local = Scores.online ? null : lireLocal();
  const garder = () => store.set('ligue', local);
  if (local) addEventListener('storage', e => { if (e.key === 'mcia:ligue') { local = lireLocal(); change(); } }); // un autre onglet a couru
  function aJour() { if (local && cloturer(local.etats, s => local.temps[s], courante(), fiche).size) garder(); }
  // Temps posés ici et pas encore confirmés par le serveur : montrés tout de suite
  const poses = {};
  const divisionDe = who => (local ? local.etats[who] : recu?.pilotes[who])?.div || 0;
  function pilotes() {
    const s = courante(), P = {}; if (local) for (const w in local.temps[s] || {}) P[w] = { who: w, nom: Scores.name(w), div: divisionDe(w), temps: local.temps[s][w] };
    else { if (recu?.semaine === s) for (const w in recu.pilotes) { const p = recu.pilotes[w]; if (Object.keys(p.temps).length) P[w] = { who: w, nom: p.nom, div: p.div, temps: { ...p.temps } }; }
      for (const w in poses[s] || {}) { const p = P[w] ||= { who: w, nom: Scores.name(w), div: divisionDe(w), temps: {} }; for (const c in poses[s][w]) if (!p.temps[c] || poses[s][w][c].t < p.temps[c].t) p.temps[c] = poses[s][w][c]; } }
    return P;
  }
  const page = {
    get semaine() { return courante(); }, get circuits() { return circuits(courante()); }, get etat() { return etat; }, get reste() { return fin(courante()) - maintenant(); }, maintenant,
    set onchange(f) { change = f; },
    division: who => { aJour(); return divisionDe(who); }, historique: who => { aJour(); return (local ? local.etats[who] : recu?.pilotes[who])?.hist || []; },
    // Le classement de la division d'un pilote ; il y est toujours, même sans temps. `div` null : tous les vrais pilotes, toutes divisions
    classement(who, div = divisionDe(who)) {
      aJour(); const P = pilotes(), L = Object.values(P).filter(p => div === null || p.div === div); if (who && !P[who]) L.push({ who, nom: Scores.name(who), temps: {} }); const R = classer(courante(), div, maintenant(), L, fiche);
      if (div === null) for (const x of R) x.div = divisionDe(x.who); return R;
    },
    // Un ancien temps supprimé (Scores.nettoyer) quitte aussi la semaine en cours ; avec `n`, il y devient n
    retirer(track, who, t, n) { const S = local?.temps[courante()], e = S?.[who]?.[track]; if (!e || !t.includes(e.t)) return; if (n) { e.t = n; garder(); change(); return; } delete S[who][track]; if (!Object.keys(S[who]).length) delete S[who]; garder(); change(); },
    async sync() {
      if (local) { aJour(); return; } const vide = !Scores.pending; try { const d = await (await fetch('api/ligue?who=' + Scores.seats.map(s => encodeURIComponent(s.id)).join(','), { cache: 'no-store' })).json(); if (!valable(d.semaine) || !objet(d.pilotes)) throw 0; ecart = d.maintenant - Date.now(); if (Math.abs(ecart) < 2000) ecart = 0; recu = d; etat = 'ok'; if (vide) for (const s in poses) delete poses[s]; /* tout était envoyé : le serveur a le dernier mot */ } catch { etat = 'coupé'; } change();
    },
    /* Un tour valable vient de finir. Rend ce qu'il a changé dans la ligue, ou null si ce circuit n'est pas de la semaine.
       Avec un serveur, `e.l` part avec le temps : Scores l'envoie même hors du top 10 du pilote. */
    arrivee(track, who, e) {
      const s = courante(); if (!circuits(s).includes(track)) return null; aJour(); const avant = page.classement(who), a = avant.find(x => x.who === who), vieux = a.par[track], mieux = !vieux || e.t < vieux.t, f = fiche(track), pts = points(f, e.t);
      if (mieux) {
        const n = { t: e.t, date: maintenant() }; if (local) { ((local.temps[s] ||= {})[who] ||= {})[track] = n; local.etats[who] ||= sain({}, s); garder(); } else { ((poses[s] ||= {})[who] ||= {})[track] = n; e.l = s; }
      }
      const L = page.classement(who), b = L.find(x => x.who === who), devant = L[b.rang - 2];
      return { pts, mieux, gagnes: b.pts - a.pts, total: b.pts, rang: b.rang, avant: a.pts ? a.rang : 0, sur: L.length, div: divisionDe(who), vers: b.vers, faits: b.faits, devant: devant ? { nom: devant.nom, d: devant.pts - b.pts } : null, manque: vieux && !mieux ? vieux.pts - pts : 0 };
    },
    /* Les fantômes à affronter sur un circuit : les trois de la division juste devant soi, ou les trois plus lents si l'on n'a pas encore couru, avec au moins un vrai pilote s'il y en a un.
       `piste` : le circuit chargé, pour qu'un pilote d'essai tienne le rythme d'un pilote du jeu. */
    adversaires(who, piste) {
      const c = piste.id, f = fiche(c), div = divisionDe(who), L = page.classement(who, div), moi = L.find(x => x.who === who)?.par[c], R = robots(courante(), div, fiche);
      const T = L.filter(x => x.who !== who).map(x => x.par[c] ? { ...x, e: x.par[c] } : x.robot ? { ...x, e: R.find(r => r.who === x.who).essais[c][0] } : null).filter(Boolean).sort((a, b) => a.e.t - b.e.t);
      const devant = moi ? T.filter(x => x.e.t < moi.t) : T, choix = devant.slice(-3); for (const x of T) if (moi && choix.length < 3 && x.e.t >= moi.t) choix.push(x);
      const vrais = T.filter(x => !x.robot), ami = devant.filter(x => !x.robot).pop() || vrais[0]; if (ami && !choix.some(x => !x.robot)) choix.splice(0, choix.length > 2 ? 1 : 0, ami); // un vrai pilote de la division est toujours de la partie
      const pris = new Set();
      return choix.map(x => {
        if (!x.robot) { const g = Scores.list(c, x.who).find(o => o.t === x.e.t); const entry = g || (x.e.id ? { id: x.e.id, who: x.who, t: x.e.t, b: x.e.b } : null); return entry && { name: x.nom, color: x.c, entry, tag: 'ligue' }; }
        const g = Race.fantome(piste, x.e.t, pris); if (!g) return null; pris.add(g.r); return { name: x.nom, color: x.c, entry: { ...g, id: 'ligue:' + x.who }, tag: 'ligue' };
      }).filter(Boolean);
    },
    // Une semaine finie attend d'être regardée
    aVoir(who) { const h = page.historique(who)[0], vue = Profil.lire(who).ligueVue; return h && !(typeof vue === 'string' && vue >= h.s) ? h : null; },
    // Son résultat, une seule fois par pilote : { ...h, xp }, ou null. L'XP est donnée ici
    bilan(who) {
      const h = page.aVoir(who), d = Profil.lire(who); if (!h) return null;
      d.ligueVue = h.s; const xp = prime(h); d.xp += xp; Profil.garder(who); return { ...h, xp };
    },
    // Ceux qui sont passés devant depuis la dernière visite : [nom]
    doubles(who, noter) {
      const s = courante(), L = page.classement(who), k = L.findIndex(x => x.who === who), devant = L.slice(0, k).map(x => x.who), v = store.get('ligueVu:' + who), pts = L[k].pts;
      const R = pts && objet(v) && v.s === s && Array.isArray(v.derriere) ? L.slice(0, k).filter(x => v.derriere.includes(x.who)).map(x => x.nom) : []; if (noter) store.set('ligueVu:' + who, { s, derriere: pts ? L.filter(x => !devant.includes(x.who) && x.who !== who).map(x => x.who) : [] }); return R;
    },
  };
  return Object.assign(page, { regles, serveur });
})();
if (typeof module !== 'undefined') module.exports = Ligue;
