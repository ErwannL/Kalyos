/* Carrière solo : on bat des pilotes rivaux un par un, bande par bande, et on repart avec leurs peintures et leurs pièces.
   Les rivaux, leur style et leur rythme sont dans carriere-pilotes.js. Ici : la progression, les récompenses et les écrans.

   Progression, dans le profil du pilote : profil.carriere = { allure, r: { <rival>: { e: étoiles 0 à 3, n: essais, v: victoires } }, duel: { id, a, res: [1, 0] } }.
   Une étoile = battu en Tranquille, deux = en Normal, trois = en Sérieux. Gagner plus haut donne aussi les étoiles d'en dessous.
     1 étoile  : sa peinture, sa finition et son motif ;
     2 étoiles : ses pièces (jantes, néon, aileron, objet de toit) ;
     3 étoiles : une prime d'XP.
   Appelée par :
     profil.js : Carriere.acces(id, cat, option) ; null = règle habituelle
     game.js   : Carriere.adversaire(mission, track), Carriere.finir(id, mission, gagne, valable)
     menu.js   : Carriere.init(J), Carriere.accueil(id), .intro(m), .titre(R), .actions(R, b), .bilan(R), .pause
     chapeaux.js : Carriere.toits(...) */
const Carriere = (() => {
  const { BANDES, LISTE, ALLURES, de } = Rivaux, borne = (v, a, b) => Math.max(a, Math.min(b, v)), entier = v => Number.isFinite(+v) && +v > 0 ? Math.min(1e6, Math.floor(+v)) : 0;
  let J = null, U = null, sel = null;

  /* ---------- pièces propres aux rivaux : ajoutées au garage après les autres, sans toucher à l'ordre ni aux conditions d'avant ---------- */
  const PIECES = {
    jantes: [['lave', 'Rouge lave', ['#ff4a12', .3, .3]], ['citron', 'Jaune citron', ['#d4ff1f', .3, .2]], ['glace', 'Bleu glacé', ['#bfe8ff', .12, .9]], ['violet', 'Violet laser', ['#6a2bd8', .26, .6]], ['turquoise', 'Turquoise', ['#14c8b8', .28, .5]], ['cuivre', 'Cuivre poli', ['#c8703a', .18, .95]]],
    neon: [['citron', 'Citron', '#c8ff2a'], ['glace', 'Glacé', '#9fe8ff'], ['menthe', 'Menthe', '#3dffc0'], ['lave', 'Lave', '#ff4a12']],
    chapeau: [['eclair', 'Éclair de Volt'], ['etoile', 'Étoile de Nova'], ['manche', 'Manche à air de Kaze'], ['cornes', 'Cornes de Sable'], ['lanterne', 'Lanterne de Brume'], ['fantome', 'Petit fantôme de Zéro']],
  };
  const connues = c => Profil.OPTIONS[c].map(o => o.id), anciennes = Object.fromEntries(Profil.CATS.map(c => [c, new Set(connues(c))]));
  if (typeof Garage !== 'undefined') { for (const [id, , v] of PIECES.jantes) Garage.JANTES[id] ||= v; for (const [id, , v] of PIECES.neon) Garage.NEONS[id] ||= v; }
  for (const c in PIECES) for (const [id, nom] of PIECES[c]) if (!anciennes[c].has(id)) Profil.OPTIONS[c].push({ id, nom });
  for (const r of LISTE) Profil.OPTIONS.palette.push({ id: 'rival' + r.id, nom: r.livree.nom, hex: r.livree.peinture });
  // Ce qu'un rival donne à 1 puis 2 étoiles : [[catégorie, option], ...]
  const VIDE = ['aucun', 'origine', 'uni', 'brillant'], paires = (r, L) => L.filter(c => r.livree[c] && !VIDE.includes(r.livree[c])).map(c => [c, r.livree[c]]);
  const GAINS = Object.fromEntries(LISTE.map(r => [r.id, [[['palette', 'rival' + r.id], ...paires(r, ['finition', 'motif'])], paires(r, ['jantes', 'neon', 'aileron', 'chapeau'])]]));
  const DONNEURS = {}; for (const r of LISTE) GAINS[r.id].forEach((L, k) => L.forEach(([c, o]) => (DONNEURS[c + ':' + o] ||= []).push([r, k + 1])));
  const option = (c, o) => (typeof Garage !== 'undefined' && c === 'aileron' && J ? Garage.choix(c, J.track.theme) : Profil.OPTIONS[c]).find(x => x.id === o) || { id: o, nom: o }, nomGain = ([c, o]) => Profil.NOMCAT[c] + ' : ' + option(c, o).nom;
  // Droit de porter une option. null : la règle habituelle du garage s'applique (niveau, médailles...)
  function acces(id, cat, opt) {
    const D = DONNEURS[cat + ':' + opt]; if (!D) return null; if (D.some(([r, e]) => etoiles(id, r.id) >= e)) return { ok: true, texte: '' };
    if (anciennes[cat].has(opt)) return null; const [r, e] = D[0]; return { ok: false, type: 'r', texte: `Bats ${r.nom}${e > 1 ? ' en Normal' : ''}`, court: r.nom, reste: 1, part: 0 };
  }

  /* ---------- progression ---------- */
  // Une sauvegarde abîmée ne bloque jamais le jeu : chaque champ est relu avec ses bornes
  const vus = new WeakMap();
  function etat(id) {
    const d = Profil.lire(id), c = d.carriere; if (c && vus.has(c)) return c; const o = c && typeof c === 'object' && !Array.isArray(c) ? c : {}, R = {};
    for (const r of LISTE) { const x = o.r?.[r.id]; if (x && typeof x === 'object') R[r.id] = { e: Math.min(3, entier(x.e)), n: entier(x.n), v: entier(x.v), p: entier(x.p) }; }
    const u = o.duel, r = u && de(u.id), res = r && Array.isArray(u.res) ? u.res.map(v => v ? 1 : 0) : []; const n = { ...o, r: R, allure: [0, 1, 2].includes(o.allure) ? o.allure : null, duel: res.length && [0, 1, 2].includes(u.a) && !jugee(r, res) ? { id: r.id, a: u.a, res } : null };
    vus.set(n, 1); d.carriere = n; return n;
  }
  const besoin = r => Math.ceil(r.circuits.length / 2), points = res => [res.filter(Boolean).length, res.filter(x => !x).length], jugee = (r, res) => points(res).some(p => p >= besoin(r));
  const etoiles = (id, r) => etat(id).r[r]?.e || 0, battu = (id, r) => etoiles(id, r) > 0, total = id => LISTE.reduce((a, r) => a + etoiles(id, r.id), 0);
  const allure = id => etat(id).allure ?? { detente: 0, normal: 1 }[Profil.niveauAdv(id)] ?? 2; // au premier passage, comme les adversaires de la course rapide
  const deBande = b => LISTE.filter(r => r.bande === b), chefs = LISTE.filter(r => r.chef && r.bande !== 'finale');
  /* Une bande s'ouvre dès que le deuxième pilote de la précédente est battu : il reste toujours deux rivaux possibles, un chef trop fort ne bloque personne. */
  function bandeOuverte(id, b) { const i = BANDES.findIndex(x => x.id === b); return b === 'finale' ? chefs.every(r => battu(id, r.id)) : !i || battu(id, deBande(BANDES[i - 1].id)[1].id); }
  function ouvert(id, r) { if (battu(id, r.id)) return true; if (!bandeOuverte(id, r.bande)) return false; const L = deBande(r.bande), k = L.indexOf(r); return !k || battu(id, L[k - 1].id); }
  function cle(id, r) { // ce qu'il faut faire pour l'ouvrir
    if (!bandeOuverte(id, r.bande)) { if (r.bande === 'finale') { const n = chefs.filter(c => !battu(id, c.id)); return n.length > 1 ? `Bats encore ${n.length} chefs de bande` : `Bats ${n[0].nom}`; } return `Bats ${deBande(BANDES[BANDES.findIndex(x => x.id === r.bande) - 1].id)[1].nom}`; }
    const L = deBande(r.bande); return `Bats ${L[L.indexOf(r) - 1].nom}`;
  }
  // Le rival à défier : le duel commencé, sinon le premier ouvert pas encore battu, sinon le premier à qui il manque une étoile
  const prochain = id => { const u = etat(id).duel; return u ? de(u.id) : LISTE.find(r => ouvert(id, r) && !battu(id, r.id)) || LISTE.find(r => etoiles(id, r.id) < 3) || LISTE[0]; };

  /* ---------- un duel ---------- */
  function mission(id, r) { const u = etat(id).duel, c = u?.id === r.id ? u : { a: allure(id), res: [] }; return { type: 'carriere', rival: r, a: c.a, avant: [...c.res], manche: c.res.length, circuit: r.circuits[c.res.length] }; }
  // La voiture du rival, prête pour Race.Session
  function adversaire(m, T) { const r = m.rival, e = Rivaux.tour(T, Circuits.fiche(T.id, true), r, m.a); return e ? { name: r.nom, color: style(r), dot: r.livree.peinture, entry: { ...e, id: 'carriere:' + r.id + m.a }, tag: 'rival' } : null; }
  const style = r => { const { nom, ...l } = r.livree; return { jantes: 'origine', ...l, numero: r.numero }; };
  /* Fin d'une manche. Rejouer une manche remplace son résultat (comme en coupe) : on repart toujours de m.avant.
     `valable` faux : la voiture a roulé sans le joueur, la manche ne compte pas. */
  function finir(id, m, gagne, valable = true) {
    const E = etat(id), r = m.rival, x = E.r[r.id] ||= { e: 0, n: 0, v: 0, p: 0 }, res = [...m.avant, gagne ? 1 : 0], [g, p] = points(res), N = besoin(r), fini = valable && (g >= N || p >= N), victoire = fini && g >= N, avant = x.e, b = { rival: r, a: m.a, gagne, valable, res: valable ? res : m.avant, g, p, besoin: N, fini, victoire, gains: [], plus: null, propose: null };
    if (!valable) return b; const dispo = new Set(GAINS[r.id].flat().filter(([c, o]) => Profil.acces(id, c, o).ok).map(String)); x.n++;
    E.duel = fini ? null : { id: r.id, a: m.a, res };
    if (victoire) {
      x.v++; x.p = 0; x.e = Math.max(x.e, m.a + 1); b.neuves = x.e - avant; let xp = 0; for (let k = avant; k < x.e; k++) xp += [150, 200, 300][k] + r.rang * 15; b.plus = [`${r.nom} : ${b.neuves ? J.pluriel(b.neuves, 'étoile') : 'revanche gagnée'}`, xp || 40];
      for (let k = avant; k < Math.min(2, x.e); k++) for (const [c, o] of GAINS[r.id][k]) if (!dispo.has(c + ',' + o)) b.gains.push({ cat: c, id: o, nom: option(c, o).nom, hex: option(c, o).hex, texte: nomGain([c, o]) });
      b.premiere = !avant;
    } else if (fini) { x.p++; if (x.p >= 2 && m.a > 0) b.propose = m.a - 1; b.plus = null; }
    else if (gagne) b.plus = ['Manche gagnée', 60];
    Profil.garder(id); return b;
  }

  /* ---------- dessins ---------- */
  const esc = s => U.esc(s);
  // Casque du rival, à ses couleurs. Verrouillé : une ombre
  const DECORS = {
    bandes: a => `<path d="M20 9Q36 2 47 14L44 18Q34 8 22 14Z" fill="${a}"/><path d="M12 20Q14 14 18 11L21 16Q17 19 16 24Z" fill="${a}"/>`, flammes: a => `<path d="M8 34Q14 26 12 17Q20 22 19 12Q28 19 27 8Q35 15 31 24Q24 26 22 36L9 42Z" fill="${a}"/>`,
    eclats: a => `<path d="M8 30L30 7L22 21L38 11L20 30L24 42L10 44L16 34Z" fill="${a}"/>`, damier: a => [0, 1, 2, 3, 4, 5].map(i => `<path d="M${12 + i * 5} ${i % 2 ? 9 : 14}h5v5h-5z" fill="${a}"/>`).join('') + `<path d="M9 34h5v5h-5zM14 39h5v5h-5zM19 34h4v5h-4z" fill="${a}"/>`,
    degrade: a => `<path d="M7 34Q8 50 18 50H44L46 42L24 40Q22 30 26 24Q14 24 7 34Z" fill="${a}" opacity=".85"/>`, circuit: a => `<path d="M10 24H18L23 18H34M9 32H17L21 38V46M28 12L33 8" fill="none" stroke="${a}" stroke-width="2.400"/><circle cx="34" cy="18" r="2.400" fill="${a}"/><circle cx="21" cy="46" r="2.400" fill="${a}"/>`,
    camouflage: a => `<path d="M12 18L22 12L28 19L20 25ZM30 8L40 9L36 16ZM9 32L18 30L20 40L11 42Z" fill="${a}"/>`, raid: a => `<path d="M8 38L30 6H38L16 48H11Z" fill="${a}"/>`, relief: a => `<path d="M9 30Q20 16 38 14M10 36Q20 22 30 20M12 43Q17 32 22 30" fill="none" stroke="${a}" stroke-width="2.200"/>`,
  };
  function casque(r, vu = true, cls = '') {
    const p = vu ? r.livree.peinture : '#3a4256', a = vu ? r.livree.accent : '#2b3142';
    return `<svg class="casque ${cls}" viewBox="0 0 58 58" aria-hidden="true"><path d="M7 34Q5 6 31 6Q50 6 53 25L54 38Q53 52 44 52H18Q8 50 7 34Z" fill="${p}"/>${vu ? (DECORS[r.livree.motif] || (() => ''))(a) : ''}<path d="M12 20Q18 8 33 9Q22 13 18 24Z" fill="#fff" opacity=".28"/><path d="M25 23Q27 19 32 19H52L54 32Q53 36 48 36H32Q26 36 25 30Z" fill="#07090f"/><path d="M29 23H49L50 27H28Z" fill="${vu ? a : '#ffffff'}" opacity="${vu ? .75 : .08}"/><path d="M33 41H53L52 45H34Z" fill="#07090f" opacity=".55"/>${r.chef ? `<path d="M17 7L15 0L21 4L27 -1L32 4L39 0L37 8Z" transform="translate(0 1)" fill="${vu ? '#ffd84a' : '#4c556d'}"/>` : ''}</svg>`;
  }
  const etoile = on => `<svg class="et5 ${on ? 'on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500L15.300 8.600L23 9.500L17.300 14.800L18.800 22.500L12 18.600L5.200 22.500L6.700 14.800L1 9.500L8.700 8.600Z"/></svg>`, rangee = n => `<span class="et3" role="img" aria-label="${n} sur 3 étoiles">${[0, 1, 2].map(i => etoile(i < n)).join('')}</span>`;
  const pips = (r, res) => `<span class="pipsC" role="img" aria-label="${points(res).join(' à ')}">${r.circuits.map((_, i) => `<i class="${res[i] === undefined ? '' : res[i] ? 'g' : 'p'}"></i>`).join('')}</span>`;
  const format = r => r.circuits.length > 1 ? `${besoin(r)} manches gagnantes` : 'Une course', parole = t => t ? `<p class="parole">« ${esc(t)} »</p>` : '';

  /* ---------- écran ---------- */
  const ACCORD = { noir: 'noires', blanc: 'blanches', rouge: 'rouges', bleu: 'bleues', rose: 'roses', vert: 'vertes', argent: 'argentées', or: 'dorées' };
  const moi = () => Scores.seats[0]?.id, TRAITS = ['Vitesse', 'Virages', 'Glisse', 'Risque'];
  const vitre = () => { const c = etat(moi()).duel, r = sel; return r.circuits[c?.id === r.id ? c.res.length : 0]; }; // circuit montré : la prochaine manche
  let minuterie = 0;
  function montrer() { const c = vitre(); document.body.dataset.monde = Circuits.fiche(c, c === J.track.id).monde; clearTimeout(minuterie); if (J.track.id !== c) minuterie = setTimeout(() => { if (Menu.ecran === 'carriere' && vitre() === c) J.charger(c); }, 800); }
  function choisir(r) { sel = r; montrer(); Menu.maj(); }
  function ecran() {
    return {
      nom: 'Carrière', plateau: 'vitrine', parent: 'accueil', onglets: true, cadre: () => U.deux() ? [-.5 * U.rem(), 1 * U.rem()] : [0, innerHeight * .42],
      entre(a) { sel = de(a.id) || prochain(moi()); montrer(); }, sort() { clearTimeout(minuterie); },
      onglet(d) { const i = BANDES.findIndex(b => b.id === sel.bande); U.actions.bande(BANDES[(i + d + BANDES.length) % BANDES.length].id); },
      apercu: () => sel && ouvert(moi(), sel) ? style(sel) : { peinture: '#0d0f13', accent: '#0d0f13', finition: 'mat', motif: 'uni', jantes: 'noir', neon: 'aucun', aileron: 'aucun' },
      html() {
        const id = moi(), E = etat(id), r = sel, ok = ouvert(id, r), n = etoiles(id, r.id), duel = E.duel?.id === r.id ? E.duel : null, a = duel ? duel.a : allure(id), bande = BANDES.find(b => b.id === r.bande), autre = E.duel && !duel ? de(E.duel.id) : null;
        const onglets = `<div class="onglets">${BANDES.map(b => { const L = deBande(b.id), s = L.reduce((t, x) => t + etoiles(id, x.id), 0), lib = bandeOuverte(id, b.id); return `<button data-a="bande:${b.id}" data-k="bande:${b.id}" data-m="${b.id === 'finale' ? '' : b.monde}" class="ong ${lib ? '' : 'clos'}" aria-pressed="${b.id === r.bande}"><span>${esc(b.nom)} <small>${lib ? `${s}/${L.length * 3}` : 'fermé'}</small></span></button>`; }).join('')}</div>`;
        const liste = deBande(r.bande).map(x => { const o = ouvert(id, x), e = etoiles(id, x.id); return `<button class="rivalC ${o ? '' : 'clos'}" data-a="rival:${x.id}" data-k="rival:${x.id}" aria-pressed="${x === r}" style="--h:${o ? x.livree.peinture : '#2b3142'}">${casque(x, o)}<span><b>${esc(x.nom)}</b><small>${o ? (x.chef ? x.bande === 'finale' ? 'Le dernier rival' : 'Chef de bande' : x.style) : cle(id, x)}</small></span>${o ? rangee(e) : ''}</button>`; }).join('');
        const gagne = k => n > k, lot = (k, corps) => `<li class="${gagne(k) ? 'eu' : ''}">${etoile(gagne(k))}<span><small>${ALLURES[k].nom}</small><b>${corps}</b></span></li>`, G = GAINS[r.id];
        const lots = `<ol class="lots">${lot(0, `<i style="background:${r.livree.peinture}"></i>${esc([r.livree.nom, ...G[0].slice(1).map(([c, o]) => option(c, o).nom)].join(', '))}`)}${lot(1, esc(G[1].map(([c, o]) => c === 'chapeau' ? option(c, o).nom : Profil.NOMCAT[c] + ' ' + (c === 'jantes' && ACCORD[o] || option(c, o).nom.toLowerCase())).join(', ')) || 'Prime d\'XP')}${lot(2, `${300 + r.rang * 15} XP`)}</ol>`;
        const pistes = `<ol class="pistes">${r.circuits.map((c, i) => { const f = Circuits.fiche(c, c === J.track.id), v = duel?.res[i]; return `<li class="${v === undefined ? i === (duel?.res.length || 0) ? 'la' : '' : v ? 'g' : 'p'}">${esc(f.nom)}<small>${v === undefined ? f.points ? 'au score' : U.longueur(f) : v ? 'gagnée' : 'perdue'}</small></li>`; }).join('')}</ol>`;
        const fiche = !ok ? `<div class="tete">${casque(r, false, 'grand')}<div><h1>${esc(r.nom)}</h1><p class="mot">${esc(bande.nom)}</p></div></div><p class="mot">${cle(id, r)} pour ouvrir ce duel.</p>${U.b('Voir le prochain rival', 'rival:' + prochain(id).id, { c: 'fort', d: 1 })}`
          : `<div class="tete">${casque(r, true, 'grand')}<div><h1>${esc(r.nom)}</h1><p class="puces"><span class="et">${r.style}</span><span>${format(r)}</span></p>${n ? rangee(n) : ''}</div></div>
          ${n > 1 ? '' : `<p class="mot">${esc(r.mot)}</p>`}${parole(n ? r.perd : r.defi)}<dl class="traits">${TRAITS.map((t, i) => `<div><dt>${t}</dt><dd aria-label="${r.traits[i]} sur 5">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= r.traits[i] ? 'on' : ''}"></i>`).join('')}</dd></div>`).join('')}</dl>${pistes}${lots}
          <div class="bas">${duel ? `<p class="mot">Duel en ${ALLURES[a].nom}, ${points(duel.res).join(' à ')}.</p>` : U.cyc('Rythme du rival', ALLURES[a].nom, 'allure')}${U.b(duel ? `Manche ${duel.res.length + 1} : au départ` : n ? 'Revanche' : 'Défier', 'duel', { c: 'fort', d: 1 })}
          ${duel ? U.b('Abandonner ce duel', 'finDuel', { c: 'fin' }) : n > 1 ? U.b('Porter sa livrée', 'livree', { c: 'fin' }) : ''}${autre ? `<p class="mot fin">Un duel contre ${esc(autre.nom)} est en cours. Commencer ici l'abandonne.</p>` : ''}</div>`;
        return `${onglets}<section class="col g rivauxC"><h2>${esc(bande.nom)} <small>${r.bande === 'finale' ? 'Au bout de la route' : Circuits.monde(bande.monde).nom}</small></h2>${liste}<p class="mot fin">${total(id)} étoiles sur ${LISTE.length * 3}. Rythme ${ALLURES[a].nom.toLowerCase()} : ${ALLURES[a].mot.charAt(0).toLowerCase() + ALLURES[a].mot.slice(1)}</p></section><section class="col d ficheC">${fiche}</section>`;
      },
    };
  }

  /* ---------- morceaux des autres écrans ---------- */
  function accueil(id) { // sous le bouton de l'accueil
    const n = LISTE.filter(r => battu(id, r.id)).length, r = prochain(id), u = etat(id).duel; return u ? `Duel ${r.nom} : ${points(u.res).join(' à ')}` : !n ? 'Seize rivaux à battre' : n < LISTE.length ? `${n}/${LISTE.length}. Prochain : ${r.nom}` : `Tous battus, ${total(id)}/${LISTE.length * 3} étoiles`;
  }
  const intro = m => `<div class="face">${casque(m.rival, true, 'grand')}<div><p class="sur">Duel contre ${esc(m.rival.nom)}${m.rival.circuits.length > 1 ? `, manche ${m.manche + 1}` : ''}</p>${parole(m.manche ? '' : m.rival.defi)}${m.manche ? pips(m.rival, m.avant) : ''}</div></div>`;
  const titre = R => { const d = R.duel, n = d.rival.nom; return !d.valable ? 'Manche à refaire' : d.victoire ? `Tu as battu ${n}` : d.fini ? `${n} gagne le duel` : d.gagne ? 'Manche gagnée' : 'Manche perdue'; };
  function actions(R, b) { // boutons de l'écran des résultats
    const d = R.duel, re = (t, c) => b(t, 'rejouer', { ...c, s: J.tactile() ? '' : 'R' }), retour = b('La carrière', 'salon'); if (!d.valable) return re('Refaire la manche', { c: 'fort', d: 1 }) + retour;
    if (!d.fini) return b('Manche suivante', 'duelSuite', { c: 'fort', d: 1 }) + re('Rejouer la manche', {}) + retour;
    if (d.victoire) return b(LISTE.some(r => !battu(R.joueurs[0].id, r.id)) ? 'Rival suivant' : 'La carrière', 'rivalSuite', { c: 'fort', d: 1 }) + (d.a < 2 && etoiles(R.joueurs[0].id, d.rival.id) < 3 ? b('Revanche en ' + ALLURES[d.a + 1].nom, 'revanche:' + (d.a + 1), { c: 'deux', s: 'Une étoile de plus' }) : '') + re('Rejouer', {});
    return (d.rival.circuits.length > 1 ? b('Nouveau duel', 'revanche:' + d.a, { c: 'fort', d: 1 }) + re('Rejouer la manche', {}) : re('Revanche', { c: 'fort', d: 1 })) + (d.propose !== null ? b('Passer en ' + ALLURES[d.propose].nom, 'revanche:' + d.propose, { c: 'deux', s: 'Un rythme plus calme' }) : '') + retour;
  }
  function bilan(R) { // au-dessus du tableau d'arrivée
    const d = R.duel, r = d.rival, e = etoiles(R.joueurs[0].id, r.id); return `<div class="face">${casque(r)}<div><h2>${esc(r.nom)} <small>${ALLURES[d.a].nom}</small></h2>${d.fini ? parole(d.victoire ? r.perd : r.gagne) : ''}${r.circuits.length > 1 ? pips(r, d.res) : ''}${d.victoire ? rangee(e) : ''}</div></div>`;
  }

  /* ---------- objets de toit des chefs (chapeaux.js) ---------- */
  function toits(T, mat, piece, groupe) {
    const lueur = (c, k = 1.6) => new T.MeshBasicMaterial({ color: new T.Color(c).convertSRGBToLinear().multiplyScalar(k) }), noir = mat('#15161c', .5, .4), extrude = (P, e) => { const s = new T.Shape(); P.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: e, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 }); g.translate(0, 0, -e / 2); return g; };
    const socle = (r = .13) => piece(new T.CylinderGeometry(r, r * 1.25, .045, 20), noir, 0, .02), tour = P => new T.LatheGeometry(P.map(([x, y]) => new T.Vector2(x, y)), 22);
    const eclair = groupe(socle(), piece(extrude([[.02, .05], [.16, .3], [.05, .3], [.13, .56], [-.13, .24], [-.02, .24], [-.09, .05]], .06), lueur('#c8ff2a', 1.3)));
    const branches = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 + Math.PI / 2, d = i % 2 ? .115 : .27; return [Math.cos(a) * d, .34 + Math.sin(a) * d]; }), etoile = groupe(socle(), piece(new T.CylinderGeometry(.018, .018, .14, 8), noir, 0, .09), piece(extrude(branches, .07), lueur('#ff4fb0', 1.4)));
    const toile = ['#ff5a1f', '#f5f7f8'].map(c => { const m = mat(c, .85); m.side = T.DoubleSide; return m; }), manche = groupe(socle(.1), piece(new T.CylinderGeometry(.014, .014, .5, 8), mat('#c9ced4', .3, .8), 0, .27), piece(new T.TorusGeometry(.1, .012, 8, 22), mat('#c9ced4', .3, .8), -.02, .5, 0, 0, Math.PI / 2)); for (let i = 0; i < 5; i++) { const g = new T.CylinderGeometry(.1 - i * .012, .088 - i * .012, .12, 18, 1, true); manche.add(piece(g, toile[i % 2], -.08 - i * .118, .5 - i * i * .007, 0, 0, 0, -Math.PI / 2 - i * .035)); }
    const corne = s => { const c = new T.CatmullRomCurve3([[0, .04, .1], [.02, .1, .3], [.06, .24, .42], [.12, .42, .4]].map(([x, y, z]) => new T.Vector3(x, y, z * s))), g = new T.TubeGeometry(c, 22, .055, 12, false), p = g.attributes.position, q = new T.Vector3(); for (let i = 0; i <= 22; i++) { const o = c.getPointAt(i / 22), k = 1 - .9 * (i / 22) ** 1.3; for (let j = 0; j <= 12; j++) { const n = i * 13 + j; q.fromBufferAttribute(p, n).sub(o).multiplyScalar(k).add(o); p.setXYZ(n, q.x, q.y, q.z); } } g.computeVertexNormals(); return piece(g, mat('#efe2c4', .45)); };
    const cornes = groupe(piece(new T.CylinderGeometry(.075, .075, .3, 16).rotateX(Math.PI / 2), mat('#5b2a18', .8), 0, .05), corne(1), corne(-1));
    const lanterne = groupe(socle(.14), piece(new T.CylinderGeometry(.085, .085, .2, 16), lueur('#ffd58a', 1.7), 0, .15), piece(new T.ConeGeometry(.15, .1, 20), noir, 0, .31), piece(new T.TorusGeometry(.05, .01, 8, 20), noir, 0, .4)); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785; lanterne.add(piece(new T.CylinderGeometry(.009, .009, .22, 6), noir, Math.cos(a) * .105, .15, Math.sin(a) * .105)); }
    const drap = tour([[0, .52], [.07, .505], [.13, .46], [.165, .38], [.175, .28], [.19, .16], [.22, .06]]), P = drap.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), a = Math.atan2(P.getZ(i), P.getX(i)); if (y < .2) P.setY(i, y + Math.sin(a * 6) * .028 * (.2 - y) / .14); } drap.computeVertexNormals(); const voile = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .6, emissive: new T.Color('#7fd8ff').convertSRGBToLinear(), emissiveIntensity: .35, side: T.DoubleSide });
    const fantome = groupe(piece(drap, voile), ...[-1, 1].map(s => piece(new T.SphereGeometry(.03, 12, 10).scale(.6, 1.35, 1), noir, .152, .39, s * .055)), piece(new T.SphereGeometry(.024, 10, 8).scale(.6, 1, 1), noir, .17, .315));
    return { eclair, etoile, manche, cornes, lanterne, fantome };
  }

  /* ---------- branchement ---------- */
  const CSS = `
.casque{width:3.4rem;height:3.4rem;flex:none;overflow:visible}.casque.grand{width:6.2rem;height:6.2rem}.et3{display:inline-flex;gap:.15rem}.et5{width:1.25rem;height:1.25rem;fill:#ffffff26}.et5.on{fill:var(--rec)}.parole{font:italic 600 1.2rem/1.2 var(--titre);color:#fff;border-left:.25rem solid var(--acc);padding-left:.7rem}
.e-carriere>.onglets{position:absolute;left:2rem;top:4.8rem}.e-carriere .ong{font-size:1.2rem;min-height:2.7rem;background:var(--bande)}.e-carriere .ong[aria-pressed=true]{background:var(--acc)}.e-carriere .ong small{font:450 .85rem Saira,sans-serif;opacity:.8;margin-left:.2rem}.e-carriere .ong.clos:not([aria-pressed=true]){opacity:.65}
.e-carriere .col.g,.e-carriere .col.d{top:8.6rem;max-height:calc(100% - 12rem)}.e-carriere .col.g{width:23rem}.e-carriere .col.d{width:27rem;overflow:auto;scrollbar-width:thin;scrollbar-color:#ffffff50 transparent;gap:.6rem;padding-bottom:0}.e-carriere .col>*{flex:none}
.rivalC{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:.8rem;align-items:center;min-height:4.6rem;padding:.4rem .8rem;background:var(--creux);border-left:.4rem solid var(--h);text-align:left}.rivalC span{display:grid}.rivalC .et3{display:inline-flex}.rivalC b{font:italic 800 1.5rem/1 var(--titre)}.rivalC small{color:var(--mu);font:450 .92rem/1.2 Saira,sans-serif}.rivalC:hover{background:#2b3142}.rivalC[aria-pressed=true]{background:#323a50;box-shadow:inset 0 0 0 .13rem #ffffff70}.rivalC.clos b{color:var(--mu)}
[data-dev=clavier] .rivalC:focus,[data-dev=manette] .rivalC:focus{outline:.2rem solid #fff;outline-offset:.1rem}
.ficheC .tete,.face{display:flex;gap:1rem;align-items:center}.ficheC .tete>div,.face>div{display:grid;gap:.35rem;justify-items:start;min-width:0}.traits{display:grid;grid-template-columns:1fr 1fr;gap:.25rem 1.2rem}.traits div{display:flex;justify-content:space-between;align-items:center}.traits dt{font-size:.95rem;color:var(--mu)}.traits dd{display:flex;gap:.16rem}.traits i{width:.75rem;height:.8rem;background:#ffffff2b;transform:skewX(var(--pente))}.traits i.on{background:var(--acc)}
.pistes{display:flex;flex-wrap:wrap;gap:.3rem}.pistes li{flex:1 1 auto;display:grid;padding:.3rem .7rem;background:var(--creux);border-bottom:.18rem solid #ffffff30;font:600 1.02rem/1.15 var(--titre)}.pistes small{font:450 .82rem Saira,sans-serif;color:var(--mu)}.pistes .la{border-color:var(--acc)}.pistes .g{border-color:var(--bien)}.pistes .p{border-color:var(--mal)}
.lots{display:grid;gap:.25rem}.lots li{display:flex;gap:.7rem;align-items:center;opacity:.85}.lots .eu{opacity:1}.lots .et5{flex:none}.lots span{display:grid;grid-template-columns:4.6rem minmax(0,1fr);align-items:baseline}.lots small{font:450 .88rem/1.1 Saira,sans-serif;color:var(--mu)}.lots b{font:600 1.05rem/1.15 var(--titre)}.lots i{display:inline-block;width:1rem;height:1rem;margin-right:.4rem;vertical-align:-.15rem;border:1px solid #fff;transform:skewX(var(--pente))}
.ficheC .bas{position:sticky;bottom:0;display:grid;gap:.45rem;margin:0 -1.3rem 0 -2.3rem;padding:.6rem 1.3rem 1rem 2.3rem;background:#0d1018}
.pipsC{display:inline-flex;gap:.3rem}.pipsC i{width:1.7rem;height:.75rem;background:#ffffff30;transform:skewX(var(--pente))}.pipsC .g{background:var(--bien)}.pipsC .p{background:var(--mal)}.presente .face{background:#0a0c12c0;padding:.6rem 1.4rem .6rem .8rem}.presente .face .sur{font-size:1.4rem}.e-resultats .face{flex:none}
.e-carriere .col.d .casque.grand{width:5.2rem;height:5.2rem}
@media(max-height:480px){.e-accueil .pile.grand{gap:.3rem}.e-accueil .pile.grand>.b,.e-accueil .duo>.b{min-height:3.2rem!important;padding-top:0;padding-bottom:0}.e-accueil .pile.grand>.b b,.e-accueil .duo>.b b{font-size:1.4rem!important}.e-accueil .pile.grand>.b>span,.e-accueil .duo>.b>span{gap:.05rem}.e-accueil .rang>.b{min-height:3rem}.e-accueil .version{display:none}.rivauxC .fin{display:none}.ficheC .tete{order:-2}.ficheC .lots{order:-1}.ficheC .bas{grid-template-columns:1fr 1fr;gap:.35rem;padding:.5rem 1.3rem .6rem 2.3rem}.ficheC .bas>*{grid-column:1/-1}.ficheC .bas>.b.fort:has(+.b),.ficheC .bas>.b.fort+.b{grid-column:auto}.ficheC .bas>.b.fort b{font-size:1.35rem}.rivalC{gap:.6rem;padding:.3rem .6rem}.e-carriere .col.g,.e-carriere .col.d{top:7.4rem;max-height:calc(100% - 8rem)}.e-carriere .ong{min-height:2.4rem;padding:0 .7rem;font-size:1.05rem}.ficheC .tete h1{font-size:2rem}.e-carriere .col.d .casque.grand{width:3.6rem;height:3.6rem}.rivalC{min-height:3.6rem}.rivalC .casque{width:2.6rem;height:2.6rem}}
@media(max-width:1100px) and (min-width:761px){.e-carriere .col.g{width:19rem;left:.8rem}.e-carriere .col.d{width:24rem;right:.8rem}.rivalC .et5{width:.95rem;height:.95rem}}
@media(max-width:760px) and (min-height:481px){#ecran.e-carriere>.onglets{position:relative;left:0;top:0;margin:4.4rem .8rem 0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.e-carriere .ong{flex:none}#ecran.e-carriere>.col{top:auto;width:auto;max-height:none}#ecran.e-carriere>.g{margin-top:30vh;order:0}.ficheC .bas{margin:0 -1rem;padding:.6rem 1rem 1rem}}`;
  function init(j) {
    J = j; U = Menu.outils; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); U.ecrans.carriere = ecran();
    const partir = m => U.lancer(m.circuit, m);
    Object.assign(U.actions, {
      bande(b) { const L = deBande(b), id = moi(); J.jouer('onglet'); choisir(L.find(r => ouvert(id, r) && !battu(id, r.id)) || L[0]); },
      rival(r) { if (sel?.id === r && ouvert(moi(), sel) && document.body.dataset.dev !== 'souris' && document.body.dataset.dev !== 'tactile') { U.actions.duel(); return; } choisir(de(r)); },
      allure(_, d) { const E = etat(moi()); E.allure = (allure(moi()) + d + 3) % 3; Profil.garder(moi()); Menu.maj(); },
      duel(_, d, el) { const id = moi(), E = etat(id); if (!ouvert(id, sel)) { J.jouer('erreur'); return; } if (E.duel && E.duel.id !== sel.id) { if (el && !U.sur(el, 'Appuie encore : l\'autre duel sera perdu')) return; E.duel = null; Profil.garder(id); } partir(mission(id, sel)); },
      finDuel(_, d, el) { if (!U.sur(el, 'Appuie encore pour abandonner')) return; etat(moi()).duel = null; Profil.garder(moi()); Menu.maj(); },
      livree() { const id = moi(), l = style(sel), th = Circuits.fiche(sel.circuits[0]).monde; for (const c of ['peinture', 'accent', 'finition', 'motif', 'jantes', 'neon', 'aileron']) Profil.changerStyle(id, th, c, l[c]); if (l.chapeau) Profil.changerStyle(id, th, 'chapeau', l.chapeau); const e = document.querySelector('[data-a=livree] b'); if (e) e.textContent = 'C\'est fait : ta voiture porte ses couleurs'; },
      // Depuis les résultats
      duelSuite() { const r = J.res.duel.rival; J.quitter(); partir(mission(moi(), r)); },
      rivalSuite() { J.quitter(); Menu.aller('carriere'); },
      revanche(a) { const id = moi(), r = J.res.duel.rival, E = etat(id); E.allure = borne(+a, 0, 2); E.duel = null; Profil.garder(id); J.quitter(); partir(mission(id, r)); },
    });
  }
  return { init, etat, acces, etoiles, battu, ouvert, bandeOuverte, prochain, mission, adversaire, style, finir, accueil, intro, titre, actions, bilan, toits, GAINS, LISTE, get choisi() { return sel; } };
})();
