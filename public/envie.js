/* L'envie d'en refaire une. Quatre petites choses, sans mode en plus ni rien qui touche à la physique :
     1. le duel virage par virage : chaque virage gagné sur son propre record (ou sur le fantôme visé, tant qu'on n'en a pas) s'enchaîne avec le suivant.
        Le record suit le niveau du joueur : débutant ou expert, une série est toujours possible ;
     2. après la ligne : le virage qui a coûté le plus, et ce que donnent les meilleurs secteurs mis bout à bout. À la course d'après, ce virage est annoncé ;
     3. les contrats : trois objectifs courts, toujours en cours, sans date limite. Un contrat rempli est payé à la prochaine arrivée, puis remplacé ;
     4. à plusieurs : une mention par pilote en fin de manche, et le score de la soirée d'une revanche à l'autre.
   Rien ne s'achète, rien n'expire, et une récompense est toujours écrite avant d'être gagnée.
   Gardé dans le profil : `contrats` = { L: [{ id, n but, k avancée, x XP, r rang, m mondes vus }], faits, vus }. Le reste ne vit que le temps de la page. */
const Envie = (() => {
  let J, U, b, esc;
  const borne = (v, a, c) => Math.max(a, Math.min(c, v)), nb = v => typeof v === 'number' && Number.isFinite(v), pl = (n, m) => n + ' ' + m + (n > 1 ? 's' : '');

  /* ---------- 1. les virages ---------- */
  const AVANT = 35, GAGNE = -.02, PERDU = .06; // le freinage compte avec le virage ; entre les deux seuils, la série tient sans avancer
  /* Découpe la course en tronçons, un par virage : du freinage jusqu'au freinage du suivant. [{ i numéro du virage, a, b (mètres de course) }] */
  function decouper(T, tournants) {
    const L = [], n = tournants.length, tours = T.open ? 1 : T.laps || 1; if (!n) return L;
    const bord = tournants.map((v, i) => { const p = i ? tournants[i - 1].s1 : 0; return Math.max(i ? (p + v.s0) / 2 : Math.min(12, v.s0), v.s0 - AVANT); });
    for (let t = 0; t < tours; t++) for (let i = 0; i < n; i++) L.push({ i, a: t * T.L + bord[i] });
    L.forEach((p, k) => { p.b = k + 1 < L.length ? L[k + 1].a : T.LR; }); return L.filter(p => p.b > p.a);
  }
  // Valeur à la distance `s` : un temps, ou des points changés de signe. Le plus petit gagne toujours.
  const auRepere = (T, run, s) => { const v = s >= T.LR - 1 ? (T.points ? run.pts : run.time) : run.split[Math.floor(s)]; return v === undefined ? null : T.points ? -v / 1000 : v; };
  const auJoueur = (T, c) => T.points ? -c.pts / 1000 : c.done ? c.time : c.t - c.bonus;
  const NOMS = { 1: 'épingle', 2: 'très serré', 3: 'serré', 4: 'moyen', 5: 'rapide', 6: 'à fond' };
  const nomVirage = (v, i) => `virage ${i + 1}${v ? `, ${NOMS[Regard.note(v)[1]]} à ${v.sens > 0 ? 'gauche' : 'droite'}` : ''}`;

  let piste = null, virages = [], troncons = []; const aReprendre = new Map(); // circuit -> { i, d perdu, t mes temps par tronçon }
  function circuit(T, tournants) { piste = T; virages = tournants; troncons = decouper(T, tournants); }
  // Au départ de chaque course. Une course laissée en route rend d'abord ce qu'elle a fait avancer
  let derniere = null;
  function debut(race, T, mission) {
    for (const h of race.humans) recus.delete(h.id); quitter(derniere); derniere = race; const libre = !['ecole', 'piste'].includes(mission?.type) && !T.base && T.id === piste?.id;
    for (const h of race.humans) h.st.vg = { k: 0, de: null, serie: 0, max: 0, gagnes: 0, vus: 0, pertes: new Map(), temps: [], libre, compte: libre || !!T.base, cible: libre && race.humans.length === 1 ? aReprendre.get(T.id) || null : null, dit: false, remplis: new Set() };
  }
  function pas(h, v, T) {
    const g = h.st.vg, c = h.c; if (!g) return;
    if (g.compte && c.tick % 30 === 0 && !c.done) suivreContrats(h, v);
    if (!g.libre || g.k >= troncons.length) return;
    const p = troncons[g.k], s = c.s; if (g.de === null) { if (s >= p.a) g.de = auJoueur(T, c); else return annonce(h, v, T, p, s); }
    if (g.k + 1 < troncons.length) annonce(h, v, T, troncons[g.k + 1], s); if (s < p.b) return;
    const fin = auJoueur(T, c), moi = fin - g.de; g.temps[g.k++] = moi; g.de = fin;
    const face = r => { const a = r && auRepere(T, r, p.a), z = r && auRepere(T, r, p.b); return a == null || z == null ? null : moi - (z - a); }, vise = face(h.vise?.run);
    if (vise !== null) g.pertes.set(p.i, (g.pertes.get(p.i) || 0) + vise);
    const repris = g.cible && g.cible.i === p.i && g.k - 1 === g.cible.k ? g.cible.t[g.k - 1] - moi : 0;
    const d = h.rec0?.time ? face(h.rec0) : vise, P = T.points; if (d === null) return; g.vus++;
    if (d <= (P ? 0 : GAGNE)) {
      g.gagnes++; g.serie++; g.max = Math.max(g.max, g.serie); if (J.REG.virages === false) return;
      if (repris >= .03) { montrer(v, 'Virage repris', J.ecart(-repris), 'repris'); J.jouer('secteur', { mieux: true }); return; }
      montrer(v, g.serie > 1 ? `${g.serie} virages de suite` : 'Virage gagné', J.ecart(d), g.serie >= 5 ? 'feu' : g.serie >= 3 ? 'chaud' : ''); if (g.serie > 1 && !P) J.jouer('palier', { n: Math.min(8, g.serie - 1) });
    } else {
      if (J.REG.virages !== false) { if (repris >= .03) montrer(v, 'Virage repris', J.ecart(-repris), 'repris'); else if (d > PERDU && g.serie >= 3) montrer(v, `Série finie à ${g.serie}`, J.ecart(d), 'fin'); } if (d > (P ? 0 : PERDU)) g.serie = 0;
    }
  }
  // Ligne passée : ferme le dernier virage. Au score, le temps peut finir avant la ligne : on s'arrête là
  function ligne(h, v, T) { const g = h.st.vg; for (let k = -1; g?.libre && g.k !== k && g.k < troncons.length;) { k = g.k; pas(h, v, T); } }
  // Le virage qui a coûté le plus à la course d'avant : on le rappelle juste avant d'y arriver, une fois
  function annonce(h, v, T, p, s) {
    const g = h.st.vg, q = g.cible; if (!q || g.dit || p.i !== q.i || p.a - s > 20 + h.c.vf * 1.1) return; g.dit = true; if (J.REG.virages !== false) montrer(v, 'À reprendre ici', J.ecart(q.d).replace(/^[+−]/, '') + (T.points ? ' pts' : ' s'), 'la', 2600);
  }
  function montrer(v, titre, valeur, cls, ms = 1700) {
    if (!v) return; let e = v.suiteV; if (!e) { e = v.suiteV = document.createElement('div'); e.innerHTML = '<b></b><span></span>'; v.q.hc.append(e); }
    e.firstChild.textContent = titre; e.lastChild.textContent = valeur; e.className = 'suiteV on ' + cls; if (!CALME?.matches) e.animate?.([{ transform: 'skewX(var(--pente)) scale(.7)' }, {}], { duration: 200, easing: 'cubic-bezier(.2,1.7,.4,1)' }); /* pas de offsetWidth : il forcerait une mise en page en pleine course */ clearTimeout(v.suiteT); v.suiteT = setTimeout(() => { e.className = 'suiteV'; }, ms);
  }
  // Le virage à reprendre, dessiné sur la carte
  const point = h => { const q = h?.st.vg?.cible, v = q && virages[q.i], i = v && Math.round((v.s0 + v.s1) / 2) % piste.N; return v && h.st.vg.k <= q.k ? [piste.X[i], piste.Y[i], '#ffb52e', 5] : null; };

  /* ---------- 3. les contrats ---------- */
  /* n : but selon le rang (0 facile, 1 moyen, 2 costaud). vif(h) : ce que la course en cours apporte déjà ; fin(h, o) : ce qu'elle apporte une fois finie.
     max : seul le meilleur d'une même course compte. ou : circuits où il se remplit. */
  const avec = f => () => Circuits.TOUS.filter(id => { const x = Circuits.connue(id); return x && f(x); });
  const TYPES = {
    propre: { n: [1, 2, 3], t: n => n > 1 ? `Finis ${n} courses sans toucher un mur` : 'Finis une course sans toucher un mur', fin: h => h.res && h.c.hits === 0 ? 1 : 0 },
    virages: { n: [8, 20, 40], t: n => `Gagne ${n} virages sur ton record`, vif: h => h.st.vg?.gagnes || 0 },
    serie: { n: [3, 5, 7], max: 1, t: n => `Gagne ${n} virages de suite`, vif: h => h.st.vg?.max || 0 },
    frole: { n: [3, 6, 12], t: n => `Frôle ${n} obstacles sans les toucher`, vif: h => h.st.froles, ou: avec(f => f.obstacles > 4) },
    tas: { n: [4, 8, 15], t: n => `Traverse ${n} tas`, vif: h => h.st.tas?.n || 0, ou: () => Circuits.TAS },
    centre: { n: [1, 3, 6], t: n => n > 1 ? `Prends ${n} tas en plein centre` : 'Prends un tas en plein centre', vif: h => h.st.tas?.centre || 0, ou: () => Circuits.TAS },
    saut: { n: [3, 8, 16], t: n => `Réussis ${n} sauts`, vif: h => h.st.sauts, ou: avec(f => f.sauts > 2) },
    drift: { n: [12, 40, 90], u: ' s', t: n => `Passe ${n} secondes en drift`, vif: h => J.track.drift ? h.st.drift : 0, ou: avec(f => f.drift && f.monde !== 'boue') },
    chaine: { n: [800, 3000, 9000], max: 1, u: ' pts', t: n => `Marque ${Format.nombre(n)} points de drift en une chaîne`, vif: h => J.track.points ? h.st.chaine : 0, ou: avec(f => f.points) },
    boue: { n: [150, 500, 1500], u: ' m', t: n => `Roule ${n} m dans la boue ou l'eau`, vif: h => h.st.boue, ou: avec(f => f.boue > 2) },
    depart: { n: [1, 2, 4], t: n => n > 1 ? `Réussis ${n} départs parfaits` : 'Réussis un départ parfait', fin: h => h.d === 2 ? 1 : 0 },
    victoire: { n: [1, 2, 4], t: n => n > 1 ? `Gagne ${n} courses contre des adversaires` : 'Gagne une course contre des adversaires', fin: (h, o) => h.res && o.place === 1 && o.sur > 1 ? 1 : 0 },
    record: { n: [1, 2, 3], t: n => n > 1 ? `Bats ton record ${n} fois` : 'Bats ton record sur un circuit', fin: h => h.recordPerso && h.old ? 1 : 0, si: id => Circuits.TOUS.some(c => Scores.list(c, id)[0]) },
    neuf: { n: [1, 1, 1], t: () => 'Finis un circuit que tu n\'as jamais couru', fin: h => h.recordPerso && !h.old ? 1 : 0, si: id => jamais(id).length > 0, ou: id => jamais(id) },
    mondes: { n: [2, 3, 4], t: n => `Finis une course dans ${n} mondes différents`, fin: (h, o, c) => { if (!h.res || (c.m ||= []).includes(o.f.monde)) return 0; c.m.push(o.f.monde); return 1; } },
  };
  const jamais = id => Circuits.TOUS.filter(c => !Scores.list(c, id)[0]), PRIX = [120, 200, 320];
  // Lit les contrats d'un pilote. Une sauvegarde abîmée, ou d'une autre version, est réparée sans bloquer le jeu
  function etat(id) {
    const d = Profil.lire(id); let e = d.contrats; if (!e || typeof e !== 'object' || Array.isArray(e)) e = {}; if (e.sain && e === d.contrats) return e;
    const vu = new Set(), L = (Array.isArray(e.L) ? e.L : []).filter(c => c && Object.prototype.hasOwnProperty.call(TYPES, c.id) && !vu.has(c.id) && vu.add(c.id) && [0, 1, 2].includes(c.r)).slice(0, 3)
      .map(c => ({ id: c.id, r: c.r, n: TYPES[c.id].n[c.r], x: PRIX[c.r], k: nb(c.k) ? borne(c.k, 0, TYPES[c.id].n[c.r]) : 0, ...(Array.isArray(c.m) ? { m: c.m.filter(m => Circuits.monde(m)).slice(0, 5) } : {}) }));
    d.contrats = { L, faits: nb(e.faits) ? borne(Math.floor(e.faits), 0, 1e6) : 0, vus: (Array.isArray(e.vus) ? e.vus : []).filter(x => typeof x === 'string').slice(-5) };
    Object.defineProperty(d.contrats, 'sain', { value: true }); completer(id, d.contrats); if (payer(id, d.contrats)) Profil.garder(id); /* rempli mais jamais payé, avant la 9.11.1 */ return d.contrats;
  }
  function completer(id, e) {
    const niv = Profil.niveau(Profil.lire(id).xp).n, haut = niv < 6 ? 0 : niv < 18 ? 1 : 2;
    while (e.L.length < 3) {
      const pris = x => e.L.some(c => c.id === x), bons = Object.keys(TYPES).filter(x => !pris(x) && (!TYPES[x].si || TYPES[x].si(id))), frais = bons.filter(x => !e.vus.includes(x)), M = frais.length ? frais : bons;
      const x = M[Math.floor(Math.random() * M.length)], r = haut && !e.L.some(c => c.r < haut) ? haut - 1 : haut; // il y en a toujours un plus facile que les autres
      e.L.push({ id: x, r, n: TYPES[x].n[r], x: PRIX[r], k: 0 });
    }
  }
  /* Un contrat rempli est payé et remplacé tout de suite, même si la course est quittée : affiché « rempli », il avait l'air d'être à refaire.
     recus : ce qui a été payé hors des résultats, montré à l'accueil et dans les contrats jusqu'à la course suivante */
  const recus = new Map();
  function payer(id, e) {
    const L = e.L.filter(c => plein(c)); if (!L.length) return false; const r = recus.get(id) || { xp: 0, L: [], neufs: [] }; recus.set(id, r);
    for (const c of L) { solder(e, c); r.xp += c.x; r.L.push(texte(c)); } r.neufs.push(...Profil.crediter(id, L.reduce((a, c) => a + c.x, 0)).map(x => x.texte)); completer(id, e); return true;
  }
  const solder = (e, c) => { e.L.splice(e.L.indexOf(c), 1); e.faits++; e.vus = [...e.vus, c.id].slice(-5); };
  const avance = (c, h) => { const T = TYPES[c.id]; if (!T.vif || !h || h.st.vg?.banque) return c.k; const x = T.vif(h) || 0; return Math.min(c.n, T.max ? Math.max(c.k, x) : c.k + x); };
  const plein = (c, k = c.k) => k >= c.n - 1e-6, texte = c => TYPES[c.id].t(c.n);
  const compte = (c, k = c.k) => `${Format.nombre(Math.floor(k + 1e-6))}/${Format.nombre(c.n)}${TYPES[c.id].u || ''}`;
  // En course : le contrat qui vient d'être rempli se fête tout de suite
  function suivreContrats(h, v) {
    const g = h.st.vg; for (const c of etat(h.id).L) if (!plein(c) && !g.remplis.has(c.id) && plein(c, avance(c, h))) { g.remplis.add(c.id); J.annoncer(v, `Contrat rempli, +${c.x} XP`, esc(texte(c)), 'rec'); J.jouer('tour'); }
  }
  // Ce que la course a fait avancer entre dans le profil, une seule fois
  function encaisser(h, o) {
    const g = h.st?.vg; if (!g || g.banque || !g.compte) return []; const e = etat(h.id), L = e.L.map(c => { const T = TYPES[c.id], av = c.k; let k = avance(c, h); if (o && T.fin && !plein(c)) k = Math.min(c.n, c.k + T.fin(h, o, c)); c.k = k; return { c, avant: av }; });
    g.banque = true; return L;
  }
  // Course laissée en route : les frôlements, sauts et drifts faits comptent quand même, et un contrat rempli est payé
  function quitter(race) { if (race) for (const h of race.humans) if (h.st?.vg && !h.st.vg.banque && encaisser(h, null).some(x => x.c.k !== x.avant)) { payer(h.id, etat(h.id)); Profil.garder(h.id); } }

  /* ---------- 2. l'arrivée ---------- */
  // Avant Profil.course : rend les gains d'XP à ajouter. o : { f fiche, place, sur }
  function arrivee(h, o) {
    const g = h.st.vg; if (!g) return []; const extras = [], L = h.abandon ? encaisser(h, null) : encaisser(h, o), e = etat(h.id), bilan = [];
    for (const { c, avant } of L) {
      const fait = plein(c); bilan.push({ t: texte(c), k: compte(c), p: borne(c.k / c.n, 0, 1), bouge: c.k > avant, fait, x: c.x });
      if (fait) { solder(e, c); extras.push(['Contrat rempli', c.x]); }
    }
    const reste = new Set(e.L); completer(h.id, e); h.contrats = { bilan, neufs: e.L.filter(c => !reste.has(c)).map(texte) };
    if (g.gagnes && !h.abandon) extras.push([pl(g.gagnes, 'virage') + (g.gagnes > 1 ? ' gagnés' : ' gagné'), Math.min(90, g.gagnes * 6)]); return extras;
  }
  // Après Profil.course : ce qui manque, dit précisément
  function analyser(h, f, T) {
    const g = h.st.vg, r = { gagnes: g?.gagnes || 0, vus: g?.vus || 0, max: g?.max || 0, cible: null, ideal: null, contrats: h.contrats }; if (!g?.libre || h.abandon) return r;
    if (g.pertes.size) {
      const pire = [...g.pertes].sort((a, c) => c[1] - a[1])[0], k = troncons.findIndex(p => p.i === pire[0]);
      if (pire[1] >= (T.points ? .15 : .08)) { const q = { i: pire[0], k, d: pire[1], t: g.temps, nom: nomVirage(virages[pire[0]], pire[0]), face: h.vise.nom }; aReprendre.set(T.id, q); r.cible = q; } else aReprendre.delete(T.id);
    }
    const S = Profil.lire(h.id).secteurs[f.id], mieux = h.valid ? Math.min(h.res, h.old || 1e9) : h.old;
    if (mieux && S?.length === 3 && S.every(x => x > 0)) {
      const t = T.points ? Sim.cleDe(S.reduce((a, x) => a + Sim.ptsDe(x), 0)) : S[0] + S[1] + S[2], gain = mieux - t, avant = Circuits.rang(f, mieux), rang = Circuits.rang(f, t);
      if (gain >= (T.points ? .1 : .05)) r.ideal = { t, gain, rang: rang > avant ? rang : -1 };
    } return r;
  }

  /* ---------- 4. à plusieurs ---------- */
  // Ce que chacun publie en passant la ligne : [chocs, frôlements, km/h, secondes de drift, virages de suite]
  const mesures = h => [Math.min(999, h.c.hits || 0), h.st.froles || 0, Math.round(h.st.vmax || 0), Math.round((h.st.drift || 0) * 10) / 10, h.st.vg?.max || 0];
  const lireMesures = L => Array.isArray(L) && L.length === 5 && L.every((x, i) => nb(x) && x >= 0 && x <= [999, 999, 999, 9999, 999][i]) ? L : null;
  const TITRES = [
    ['Au millimètre', m => m[1], 2, m => pl(m[1], 'frôlement')], ['Roi de la glisse', m => m[3], 4, m => `${Math.round(m[3])} s en drift`], ['Métronome', m => m[4], 3, m => `${m[4]} virages gagnés de suite`],
    ['Fusée', m => m[2], 60, m => `${m[2]} km/h`], ['Mains propres', m => m[0] ? -1 : 1, 1, () => 'aucun choc'], ['Pare-chocs en or', m => m[0], 3, m => pl(m[0], 'choc')],
  ];
  /* Une mention au plus par pilote. pilotes : [{ nom, m }] dans l'ordre d'arrivée. On sert d'abord ceux qui n'en ont qu'une à leur portée,
     puis les derniers arrivés : le vainqueur a déjà sa victoire. À égalité, personne. */
  function mentions(pilotes) {
    const L = pilotes.map((p, i) => ({ ...p, i })).filter(p => p.m); if (L.length < 2) return []; const choix = L.map(p => ({ p, T: [] }));
    for (const T of TITRES) { const V = L.map(p => T[1](p.m)), haut = Math.max(...V); if (haut >= T[2] && V.filter(x => x === haut).length === 1) choix[V.indexOf(haut)].T.push(T); }
    return choix.filter(x => x.T.length).sort((a, c) => a.T.length - c.T.length || c.p.i - a.p.i).slice(0, 4).map(({ p, T }) => ({ nom: p.nom, titre: T[0][0], detail: T[0][3](p.m) }));
  }
  const mentionsHtml = L => L.length ? `<p class="puces mentions">${L.map(m => `<span><b>${m.titre}</b> ${esc(m.nom)}, ${m.detail}</span>`).join('')}</p>` : '';
  // Le score de la soirée : [[id, nom, victoires]]
  const scoreHtml = L => { const T = [...L].filter(x => x[2]).sort((a, c) => c[2] - a[2]); if (T.reduce((a, x) => a + x[2], 0) < 2) return ''; const seul = T.length < 2 || T[0][2] > T[1][2]; return `<p class="soiree"><small>La soirée</small>${T.slice(0, 4).map((x, i) => `<span class="${!i && seul ? 'tete' : ''}">${esc(x[1])} <b>${x[2]}</b></span>`).join('')}</p>`; };
  // Salon : l'hôte ajoute la victoire du premier au total, seulement s'il est seul en tête et que c'est un joueur
  const partieGagnee = (so, tot) => { const [a, c] = tot, L = so.map(x => [...x]); if (!a || !a[2] || /^ia\d$/.test(a[0]) || c && c[2] === a[2]) return L; const x = L.find(y => y[0] === a[0]); if (x) { x[1] = a[1]; x[2]++; } else L.push([a[0], a[1], 1]); return L.slice(-8); };
  let soiree = { cle: '', V: new Map() };
  function manche(joueurs) { // écran partagé : une victoire de plus, tant que les pilotes sont les mêmes
    const cle = joueurs.map(j => j.id).sort().join('|'); if (soiree.cle !== cle) soiree = { cle, V: new Map(joueurs.map(j => [j.id, [j.id, j.nom, 0]])) };
    const L = [...joueurs].sort((a, c) => a.t - c.t); if (L[0].t < 1e8 && L[0].t < L[1].t) soiree.V.get(L[0].id)[2]++; return [...soiree.V.values()].map(x => [...x]);
  }

  /* ---------- écrans ---------- */
  const NOMMED = ['le bronze', 'l\'argent', 'l\'or', 'le platine'];
  const perte = (f, d) => f.points ? `${Format.pts(d * 1000)} perdus` : `${Format.sec(d)}\u00a0s perdues`;
  // Sous le temps, à gauche des résultats
  function bilan(R) {
    const A = R.joueurs, f = R.circuit; if (A.length > 1) return `${scoreHtml(R.soiree || [])}${mentionsHtml(R.mentions || [])}`;
    const e = A[0].envie; if (!e) return ''; const L = [];
    if (e.cible) L.push(['À reprendre', `${e.cible.nom[0].toUpperCase() + e.cible.nom.slice(1)}`, `${perte(f, e.cible.d)} ${e.cible.face.replace(/^sur /, 'face à ').replace('à le ', 'au ')}`]);
    if (e.ideal) L.push(['Tes meilleurs secteurs, bout à bout', Format.valeur(f, e.ideal.t), e.ideal.rang >= 0 ? `c'est ${NOMMED[e.ideal.rang]}` : `${Format.ecart(f, e.ideal.gain)} de mieux`]);
    return L.length ? `<div class="envie">${L.map(([s, t, d], i) => `<div class="${i || !e.cible ? 'id' : ''}"><small>${s}</small><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>` : '';
  }
  // À droite, sous l'XP
  function contratsBilan(A) {
    if (A.length > 1) return ''; const C = A[0].envie?.contrats; if (!C) return ''; const L = [...C.bilan].sort((a, c) => c.fait - a.fait || c.bouge - a.bouge || c.p - a.p), vus = L.filter((c, i) => c.fait || c.bouge || !i);
    return `<div class="contrats">${vus.map(c => `<div class="ctr ${c.fait ? 'fait' : ''}"><span>${esc(c.t)}</span><b>${c.fait ? 'Rempli' : c.k}</b><i style="--r:${c.p.toFixed(3)}"></i></div>`).join('')}${C.neufs.slice(0, 1).map(t => `<p class="mot fin">Nouveau contrat : ${esc(t)}</p>`).join('')}</div>`;
  }
  const moi = () => Scores.seats[0]?.id, proche = id => [...etat(id).L].sort((a, c) => c.k / c.n - a.k / a.n || a.r - c.r)[0];
  // Dans « À ta portée », et dans le défi du jour sur les écrans où cette liste n'est pas affichée
  function carte() { const id = moi(); if (!id) return ''; const c = proche(id), r = recus.get(id); return `<button class="but" data-a="va:contrats" data-k="butK"><i class="pastille" style="background:var(--${r ? 'bien' : 'rec'})"></i><span><small>${r ? (r.L.length > 1 ? 'Contrats remplis et payés' : 'Contrat rempli et payé') : 'Contrat, ' + compte(c)}</small><b>${r ? `+${r.xp} XP reçus` : esc(texte(c))}</b></span></button>`; }
  const bouton = () => moi() ? b('Contrats', 'va:contrats', { c: 'fin', s: `${etat(moi()).faits ? pl(etat(moi()).faits, 'rempli') : 'Trois objectifs courts'}` }) : '';
  const lieu = (c, id) => { const T = TYPES[c.id]; if (!T.ou) return ''; const L = T.ou(id); return L.includes(J.track.id) ? J.track.id : Profil.PARCOURS.find(x => L.includes(x)) || L[0] || ''; };
  const ecran = {
    nom: 'Contrats', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-32 * U.rem(), 0] : [0, innerHeight * .42],
    html() {
      const id = moi(); if (!id) return ''; const e = etat(id), r = recus.get(id);
      return `<section class="col g large ctrs" data-defile><h1>Contrats</h1><p class="mot">Trois objectifs à la fois, sur n'importe quelle course. Aucune date limite : un contrat rempli est payé dès la fin de la course, même si tu la quittes, puis remplacé. Sur un circuit neuf, les virages se gagnent face au fantôme visé.</p>${r ? `<p class="mot payes"><b>+${r.xp} XP reçus.</b> ${r.L.map(t => `${esc(t)} : c'est fait.`).join(' ')}${r.neufs.length ? ` Débloqué : ${esc(r.neufs.join(', '))}.` : ''}</p>` : ''}
      ${e.L.map((c, i) => { const l = lieu(c, id), ici = !l || l === J.track.id; return `<div class="ctrC"><div class="ctr"><span>${esc(texte(c))}</span><b>${compte(c)}</b><i style="--r:${borne(c.k / c.n, 0, 1).toFixed(3)}"></i></div><div class="rang"><em>+${c.x} XP</em>${b(ici ? 'Courir ici' : esc(Circuits.fiche(l).nom), ici ? 'rapide' : 'circuit:' + l, { k: 'ctr' + i, d: i ? 0 : 1, c: 'fin' })}${b('Changer', 'contrat:' + i, { c: 'fin' })}</div></div>`; }).join('')}
      <p class="mot fin">${e.faits ? pl(e.faits, 'contrat') + (e.faits > 1 ? ' remplis' : ' rempli') + '. ' : ''}Changer un contrat efface son avancée.</p></section>`;
    },
  };
  function changer(i) { const id = moi(), e = etat(id), c = e.L[i]; if (!c) return; e.vus = [...e.vus, c.id].slice(-5); e.L.splice(i, 1); completer(id, e); e.L.splice(i, 0, e.L.pop()); Profil.garder(id); Menu.maj(); }

  const CALME = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion:reduce)') : null;
  const STYLE = `
.suiteV{position:absolute;top:100%;margin-top:.5em;display:flex;align-items:baseline;gap:.5em;white-space:nowrap;padding:.12em .9em .18em;background:var(--bien);color:#04140a;font:italic 800 1.25em/1.1 var(--titre);transform:skewX(var(--pente)) scale(.7);opacity:0;transition:opacity .12s,transform .2s cubic-bezier(.2,1.7,.4,1)}.suiteV>*{transform:skewX(12deg)}.suiteV span{font-variant-numeric:tabular-nums}
.suiteV.on{opacity:1;transform:skewX(var(--pente)) scale(1)}.suiteV.chaud{font-size:1.45em}.suiteV.feu{font-size:1.7em;background:var(--rec);color:#0a0c12}.suiteV.repris{font-size:1.45em;background:var(--rec);color:#0a0c12}.suiteV.la{background:#ffb52e;color:#0a0c12}.suiteV.fin{background:var(--bande);color:#fff}
.vh:has(.ann.on:not(.go),.volp.on,.obj.on,.drift.on) .suiteV{opacity:0}
.envie{display:grid;gap:.35rem;justify-items:start}.envie div{display:grid;grid-template-columns:auto auto;gap:0 .8rem;align-items:baseline;background:var(--bande);border-left:.35rem solid #ffb52e;padding:.35rem 1rem .4rem .8rem}.envie .id{border-color:var(--rec)}.envie small{grid-column:1/-1;color:var(--mu)}.envie b{font:italic 800 1.3rem/1.1 var(--titre)}.envie span{font-size:1rem}
.contrats{display:grid;gap:.35rem}.ctr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.25rem .8rem;align-items:baseline}.ctr span{line-height:1.2}.ctr b{font-variant-numeric:tabular-nums;white-space:nowrap}.ctr i{grid-column:1/-1;height:.35rem;background:linear-gradient(var(--rec),var(--rec)) 0/calc(var(--r)*100%) 100% no-repeat #ffffff2e;transform:skewX(var(--pente))}.fait .ctr b,.ctr.fait b{color:var(--rec)}
.ctrC{flex:none;display:grid;gap:.5rem;background:var(--creux);border-left:.35rem solid var(--rec);padding:.7rem 1rem}.ctrC .ctr span{font:italic 800 1.3rem/1.1 var(--titre)}.ctrC .ctr b{font-size:1.2rem}.ctrC .rang{align-items:center}.ctrC .rang .b{flex:0 1 auto}.ctrC em{flex:1;font:600 1.05rem var(--titre);color:var(--mu)}
.payes{border-left:.35rem solid var(--bien);background:var(--creux);padding:.5rem 1rem}.payes b{color:var(--bien)}
.soiree{display:flex;flex-wrap:wrap;align-items:baseline;gap:.2rem 1rem;background:var(--bande);padding:.4rem 1rem;font:600 1.15rem var(--titre)}.soiree small{color:var(--mu)}.soiree b{font-size:1.5rem;font-style:italic}.soiree .tete{color:var(--acc)}.mentions span b{font-weight:800}
.doigt .suiteV{margin-top:.25em}.amisCol .soiree{background:none;padding:0}
@media(max-width:760px) and (min-height:481px){#ecran.e-contrats>.g{margin-top:4.4rem}}
@media(max-height:480px){.envie div{padding:.15rem .8rem .2rem .6rem}.envie small{display:none}.envie b{font-size:1.1rem}.envie .id:nth-child(2){display:none}.ctrs{gap:.45rem!important}.ctrC{padding:.45rem .8rem;gap:.3rem}.ctrs>.mot:not(.fin,.payes){display:none}}`;
  // jeu : { REG, jouer, annoncer, ecart, track } venu de game.js
  function brancher(jeu) { J = jeu; const s = document.createElement('style'); s.textContent = STYLE; document.head.append(s); }
  function init() { U = Menu.outils; ({ b, esc } = U); U.ecrans.contrats = ecran; U.actions.contrat = i => { changer(+i); }; }
  return { circuit, decouper, debut, pas, ligne, point, quitter, arrivee, analyser, mesures, lireMesures, mentions, mentionsHtml, manche, partieGagnee, scoreHtml, bilan, contratsBilan, carte, bouton, etat, TYPES, brancher, init };
})();
if (typeof module !== 'undefined') module.exports = Envie;
