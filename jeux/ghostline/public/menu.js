/* Écrans du jeu et navigation (clavier, manette, souris, tactile). Aucune règle de course ici : tout passe par J, l'objet que game.js donne à Menu.init. */
const Menu = (() => {
  const $ = id => document.getElementById(id), store = Scores.backend;
  let J, ecran = null, arg = {}, dev = 'clavier', pilote = 0, minuterie = 0, horloge = 0, apercu = null, ouvert = 0;
  const esc = s => J.esc(s), moi = () => Scores.seats[pilote]?.id || Scores.seats[0]?.id;

  /* ---------- petits dessins ---------- */
  const METAL = [['#e39a5f', '#8a4a20', 'Bronze'], ['#e8eef4', '#7d8a98', 'Argent'], ['#ffd84a', '#b57a00', 'Or'], ['#c9fff4', '#3aa79b', 'Platine']];
  // Médaille : un écrou incliné, avec un chevron de plus à chaque rang
  function medaille(r, cls = '') {
    const [a, b, nom] = METAL[r] || ['#ffffff14', '#ffffff40', 'Pas de médaille'], n = r + 1, y0 = 25 - (n - 1) * 3.4;
    const ch = r < 0 ? '' : Array.from({ length: n }, (_, i) => `<path d="M14 ${y0 + i * 6.8 + 3}L24 ${y0 + i * 6.8 - 4}L34 ${y0 + i * 6.8 + 3}" fill="none" stroke="#14120f" stroke-width="3.6"/>`).join('');
    return `<svg class="med ${cls} ${r < 0 ? 'vide' : ''}" viewBox="0 0 48 48" role="img" aria-label="${nom}"><path d="M15 3H39L46 24L33 45H9L2 24Z" fill="${b}"/><path d="M16.500 6.500H37L42.500 24L31.500 41.500H11L5.500 24Z" fill="${r < 0 ? '#0b0e15' : a}"/>${r < 0 ? '' : '<path d="M16.500 6.500H37L39 13L8.500 33L5.500 24Z" fill="#fff" opacity=".35"/>'}${ch}</svg>`;
  }
  // Tracé du circuit en SVG
  function trace(f, cls = '') {
    if (!f) return '<svg class="trace"></svg>'; const X = f.pts.map(p => p[0]), Y = f.pts.map(p => p[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, h = Math.max(...Y) - y0, m = Math.max(w / 1.7, h) * .1, e = Math.max(w / 1.7, h);
    const d = f.pts.map((p, i) => (i ? 'L' : 'M') + (p[0] - x0).toFixed(0) + ' ' + (p[1] - y0).toFixed(0)).join('') + (f.ouvert ? '' : 'Z'), pt = (p, c) => `<circle cx="${(p[0] - x0).toFixed(0)}" cy="${(p[1] - y0).toFixed(0)}" r="${(e * .055).toFixed(1)}" fill="${c}" stroke="#07090f" stroke-width="${(e * .022).toFixed(1)}"/>`;
    return `<svg class="trace ${cls}" viewBox="${-m} ${-m} ${w + 2 * m} ${h + 2 * m}" aria-hidden="true"><path class="t0" d="${d}"/><path class="t1" pathLength="100" d="${d}"/>${f.ouvert ? pt(f.pts[f.pts.length - 1], 'var(--acc)') : ''}${pt(f.pts[0], '#fff')}</svg>`;
  }
  const coupeSvg = r => { const [a, b] = METAL[r === 1 ? 2 : r === 2 ? 1 : r === 3 ? 0 : -1] || ['#ffffff12', '#ffffff33']; return `<svg class="coupe" viewBox="0 0 64 64" aria-hidden="true"><path d="M8 10H18V18Q18 30 22 34Q8 32 8 16ZM56 10H46V18Q46 30 42 34Q56 32 56 16Z" fill="none" stroke="${b}" stroke-width="4"/><path d="M16 6H48V20Q48 40 32 42Q16 40 16 20Z" fill="${a}"/><path d="M16 6H25V34Q16 30 16 20Z" fill="#fff" opacity=".3"/><path d="M28 41H36L38 52H26Z" fill="${b}"/><path d="M20 52H44L47 60H17Z" fill="${a}"/></svg>`; };
  const niveauDe = f => `<span class="dif" aria-label="Difficulté ${f.niveau} sur 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= f.niveau ? 'on' : ''}"></i>`).join('')}</span>`;
  const longueur = f => f.long >= 1000 ? (f.long / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(f.long) + ' m';
  const resume = (f, n = 9) => [...f.etiquettes.slice(0, 2), f.ouvert ? 'Aller simple' : f.type, longueur(f)].slice(0, n).map((x, i) => i ? x.toLowerCase() : x).join(', '); // « Obstacles, boucle, 2,1 km »
  const rangE = n => n + (n > 1 ? 'e' : 'er');

  /* ---------- briques ---------- */
  // Bouton : a = action « nom:valeur » exécutée par ACTIONS
  const b = (txt, a, o = {}) => `<button data-a="${a}" data-k="${o.k || a}" class="b ${o.c || ''}" ${o.d ? 'data-d' : ''} ${o.off ? 'aria-disabled="true"' : ''} ${o.on !== undefined ? `aria-pressed="${!!o.on}"` : ''}><span>${o.i || ''}<b>${txt}</b>${o.s ? `<small>${o.s}</small>` : ''}</span></button>`;
  // Réglage à plusieurs valeurs : gauche et droite changent la valeur
  const cyc = (nom, val, a, o = {}) => `<button data-a="${a}" data-k="${o.k || a}" data-cyc class="choix ${o.c || ''}" ${o.d ? 'data-d' : ''} aria-label="${nom} : ${String(val).replace(/<[^>]*>/g, '')}"><span class="n">${nom}</span><span class="v"><i>‹</i><b>${val}</b><i>›</i></span></button>`;
  const onglets = (L, actif, a) => `<div class="onglets">${L.map(([k, n]) => `<button data-a="${a}:${k}" data-k="${a}:${k}" data-onglet class="ong" aria-pressed="${k === actif}"><span>${n}</span></button>`).join('')}</div>`;

  /* ---------- écrans ---------- */
  const debout = matchMedia('(max-width:760px) and (min-height:481px)'), deux = () => !debout.matches; // assez large pour deux colonnes, téléphone couché compris
  const val = (t, d) => Format.valeur(J.track, t, d);   // temps ou points, selon le circuit chargé
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
  const gauche = w => () => deux() ? [-w * rem(), 0] : [0, innerHeight * .42];
  const S = {};

  S.titre = {
    plateau: 'vitrine', cadre: () => deux() ? [-26 * rem(), 0] : [0, -innerHeight * .1], tete: false,
    html: () => `<div class="ouverture">${LOGO}<button data-a="entrer" data-d class="appui"><span>${typeof Salon !== 'undefined' && Salon.attendu ? 'Rejoindre le salon ' + Salon.attendu : 'Appuie pour jouer'}</span></button></div>`,
    retour: () => {},
  };

  S.accueil = {
    nom: 'Accueil', plateau: 'vitrine', cadre: gauche(30), parent: 'titre',
    html() {
      const f = Circuits.fiche(J.track.id, true), d = Profil.defi(), s = Profil.serie(moi()), c = Profil.lire(moi()).coupe, cp = c && Profil.COUPES.find(x => x.id === c.id);
      return `<nav class="pile grand">
        ${b('Course rapide', 'rapide', { s: `${esc(f.nom)}. Adversaires : ${Profil.NIVEAUX[Profil.niveauAdv(moi())].nom}`, d: 1, c: 'fort' })}
        ${typeof Editeur !== 'undefined' ? `<div class="duo cree">${b('Circuits', 'va:circuits', { s: 'Cinq mondes' })}${b('Créer', 'va:pistes', { s: 'Dessine ta piste' })}</div>` : b('Circuits', 'va:circuits', { s: 'Cinq mondes, des sauts, de la boue et du drift' })}
        ${typeof Carriere !== 'undefined' ? '<div class="duo">' + b('Carrière', 'va:carriere', { s: esc(Carriere.accueil(moi())) }) : ''}${b('Championnat', 'va:championnat', { s: cp ? c.res.length < cp.circuits.length ? `${cp.nom}, manche ${c.res.length + 1} sur ${cp.circuits.length}` : `${cp.nom} terminée : va voir le podium` : `${['Six', 'Sept', 'Huit', 'Neuf', 'Dix'][Profil.COUPES.length - 6] || Profil.COUPES.length} coupes à gagner` })}${typeof Carriere !== 'undefined' ? '</div>' : ''}
        ${typeof LigueEcran !== 'undefined' ? '<div class="duo">' + LigueEcran.accueil() : ''}${b('Défi du jour', 'va:defi', { s: s.fait ? `Réussi. Série : ${J.pluriel(s.n, 'jour')}` : esc(d.fiche.nom) + (s.n ? `. Série : ${s.n}` : '') })}${typeof LigueEcran !== 'undefined' ? '</div>' : ''}
        ${typeof Salon !== 'undefined' ? b('Jouer avec des amis', 'va:amis', { s: 'En direct, avec un code à partager' }) : ''}
        ${b('Écran partagé', 'va:multi', { s: Scores.online ? 'De 2 à 4 sur cet écran, fantômes du serveur' : 'De 2 à 4 sur cet écran' })}
        ${b('Laboratoire des IA', 'va:labo', { s: '60 pilotes apprennent à conduire' })}
        <div class="rang">${b('Garage', 'va:garage')}${b('Profil', 'va:profil')}${b('Réglages', 'va:reglages')}${typeof Ecole !== 'undefined' ? b('École', 'va:ecole') : ''}</div></nav>${typeof Chasse !== 'undefined' ? Chasse.notifs() : ''}${buts()}${typeof Version !== 'undefined' ? `<p class="version">Version ${Version.nom}</p>` : ''}`;
    },
  };
  // Part qui manque encore pour la médaille visée
  const effort = q => q.f.points ? q.d * 1000 / Sim.ptsDe(q.f.medailles[Profil.NOMS[q.r]]) * .4 : q.d / q.f.repere;
  // Ce qui est à portée de main : médaille proche, déblocage, défi
  function buts() {
    const id = moi(), L = [], proche = Circuits.TOUS.map(Circuits.connue).filter(Boolean).map(f => { const e = Scores.list(f.id, id)[0], r = Profil.medaille(id, f.id); return e && r < 3 ? { f, r: r + 1, d: e.t - f.medailles[Profil.NOMS[r + 1]] } : null; }).filter(Boolean).sort((a, b) => effort(a) - effort(b))[0];
    if (proche) L.push(`<button class="but" data-a="circuit:${proche.f.id}" data-k="but0">${medaille(proche.r)}<span><small>${esc(proche.f.nom)}</small><b>Encore ${Format.ecart(proche.f, proche.d)} pour ${NOMMED[proche.r]}</b></span></button>`);
    else L.push(`<button class="but" data-a="rapide" data-k="but0">${medaille(0)}<span><small>${esc(J.track.name)}</small><b>Gagne ta première médaille</b></span></button>`);
    if (typeof Version !== 'undefined' && Version.neuve) L.unshift(`<button class="but" data-a="recharger" data-k="butV"><i class="pastille" style="background:var(--acc)"></i><span><small>${esc(Version.texte)}</small><b>Recharger la page</b></span></button>`);
    if (typeof Chasse !== 'undefined') L.unshift(Chasse.carte()); if (typeof Envie !== 'undefined') L.push(Envie.carte()); const p = Profil.prochain(id); if (p) L.push(`<button class="but" data-a="va:garage" data-k="but1"><i class="pastille" style="background:${p.hex || 'var(--acc)'}"></i><span><small>${esc(p.texte)}</small><b>${esc(p.nom)} à débloquer</b></span></button>`);
    return `<aside class="buts"><h2>À ta portée</h2>${L.join('')}</aside>`;
  }
  const NOMMED = ['le bronze', "l'argent", "l'or", 'le platine'];

  /* Toute première course : un seul écran entre le pseudo et la piste */
  S.premiere = {
    nom: 'Première course', plateau: 'vitrine', parent: 'accueil', cadre: gauche(26), fil: false, tete: false,
    html() {
      const f = Circuits.fiche(J.track.id, true), t = (k, v) => `<div><kbd>${k}</kbd><span>${v}</span></div>`, doigt = dev === 'tactile' || dev !== 'manette' && J.tactile(), drift = f.drift;
      const L = doigt ? [['Pouce gauche', 'Diriger'], ['Gaz', 'Automatique'], ['Frein', 'Bouton de droite']] : dev === 'manette' ? [['Stick gauche', 'Diriger'], ['RT', 'Accélérer'], ['LT', 'Freiner'], ...(drift ? [['B', 'Drift']] : []), ['Select', 'Recommencer']] : [['Flèches ou ZQSD', 'Conduire'], ...(drift ? [['Espace', 'Drift']] : []), ['R', 'Recommencer'], ['C', 'Changer de vue']];
      return `<section class="col g large"><h1>Ta première course</h1><p class="mot">${esc(f.nom)}, ${longueur(f)}. Trois pilotes tranquilles t'attendent sur la grille.</p><div class="cmds">${L.map(x => t(...x)).join('')}</div>${b('En piste', 'premiere', { c: 'fort', d: 1 })}${typeof Ecole !== 'undefined' && !Ecole.dejaVue() ? b('École de conduite', 'va:ecole', { c: 'fin', s: 'Trois leçons, 1 min 30' }) : ''}${b('Voir le menu', 'va:accueil', { c: 'fin' })}</section>`;
    },
  };

  /* Circuits */
  const C = { monde: null, sel: null, filtre: 'tous', genre: 'tous', hasard: { b: 1 + Math.floor(Math.random() * 999), r: 1 + Math.floor(Math.random() * 999), n: 1 + Math.floor(Math.random() * 999), c: 1 + Math.floor(Math.random() * 999) } };
  const GENRES = [['tous', 'Par monde'], ['course', 'Course'], ['drift', 'Drift au score'], ['cascade', 'Cascades'], ...(Circuits.TAS.length ? [['tas', 'Tas']] : []), ...(Circuits.CROIX.length ? [['croix', 'Croisements']] : []), ['terrain', 'Tout-terrain']], parMonde = () => C.filtre === 'tous' && C.genre === 'tous';
  const FILTRES = { tous: ['Tous les tracés', () => true], boucle: ['Boucles', f => !f.ouvert && f.tours === 1], tours: ['Plusieurs tours', f => f.tours > 1], ouvert: ['Départ et arrivée séparés', f => f.ouvert], long: ['Plus d\'une minute', f => f.repere > 58], or: ['Il me manque l\'or', f => Profil.medaille(moi(), f.id) < 2] };
  const listeC = () => { if (!parMonde()) return Circuits.TOUS.map(id => Circuits.fiche(id)).filter(FILTRES[C.filtre][1]).filter(f => C.genre === 'tous' || f.genres.includes(C.genre)).map(f => f.id); const m = Circuits.monde(C.monde); return m.genre ? [...m.ids, m.genre + C.hasard[m.genre]] : m.ids; };
  function carteC(id) {
    const f = Circuits.fiche(id, id === J.track.id), e = Scores.list(id, moi())[0], alea = !Circuits.TOUS.includes(id);
    return `<button class="carte ${alea ? 'alea' : ''}" data-a="carte:${id}" data-k="carte${alea ? '?' : ':' + id}" data-id="${id}" data-m="${f.monde}" aria-pressed="${id === C.sel}">${typeof Chasse !== 'undefined' ? Chasse.marque(id) : ''}<span class="cn">${alea ? 'Au hasard : ' + id : esc(f.nom)}</span>${trace(f)}<span class="cp">${medaille(Profil.medaille(moi(), id))}<em>${e ? Format.valeur(f, e.t) : 'À courir'}</em><i>${f.tas ? 'Tas' : f.points ? 'Score' : f.ouvert ? 'A → B' : f.tours > 1 ? f.tours + ' tours' : 'Boucle'}</i></span></button>`;
  }
  // Une phrase quand l'épreuve ne se gagne pas au chrono, ou qu'il y a de quoi se cogner
  const but = f => f.objectif ? `<p class="mot cap">${esc(f.objectif)}</p>` : '';
  const regle = f => f.points ? `<p class="mot">Le plus gros score de drift gagne. Temps limite\u00a0: ${J.sec(f.limite, 0)}.</p>` : f.tas ? `<p class="mot">${f.tas} tas sur la route. Les flèches font le tour, les chevrons orange foncent dedans.</p>` : f.obstacles || f.sauts > 2 ? `<p class="mot">${[f.sauts && J.pluriel(f.sauts, 'tremplin'), f.obstacles && J.pluriel(f.obstacles, 'obstacle')].filter(Boolean).join(' et ')} sur la route. Suis les panneaux.</p>` : '';
  function detailC() {
    const f = Circuits.fiche(C.sel, C.sel === J.track.id), mine = Scores.list(f.id, moi())[0], best = Scores.best(f.id), r = Profil.medaille(moi(), f.id), alea = !Circuits.TOUS.includes(f.id);
    return `<h1>${esc(f.nom)}</h1><p class="puces">${f.etiquettes.map(e => `<span class="et">${e}</span>`).join('')}<span>${f.type}</span><span>${longueur(f)}</span><span>${J.pluriel(f.virages, 'virage')}</span></p>
      ${but(f)}${regle(f)}<div class="faits"><div><small>Difficulté</small>${niveauDe(f)}</div><div><small>Ton record</small><b>${mine ? Format.valeur(f, mine.t) : 'Aucun'}</b></div><div><small>À battre</small><b>${best ? Format.valeur(f, best.t) : 'Personne'}</b></div></div>
      <div class="barreme">${[0, 1, 2, 3].map(k => `<div class="${r >= k ? 'eu' : ''}">${medaille(k)}<b>${f.points ? Format.nombre(Sim.ptsDe(f.medailles[Profil.NOMS[k]])) : J.sec(f.medailles[Profil.NOMS[k]], 1)}</b></div>`).join('')}</div>
      ${alea ? `<form class="code" id="fCode"><label for="iCode">Code à partager</label><input id="iCode" data-k="iCode" value="${f.id}" maxlength="5" spellcheck="false" autocapitalize="off"><button class="b" data-a="tirer" type="button" data-k="tirer"><span><b>Un autre</b></span></button><p id="eCode" role="alert"></p></form>` : ''}
      ${b(arg.but === 'labo' ? 'Entraîner les IA ici' : arg.but === 'amis' ? 'Choisir ce circuit' : 'Courir ici', 'courir', { c: 'fort', k: 'courir' })}`;
  }
  S.circuits = {
    nom: 'Circuits', plateau: 'decor', parent: 'accueil', onglets: true, cadre: () => [0, deux() ? 9 * rem() : 0],
    entre(a) { if (!a.garder || !C.sel) { C.sel = a.id || J.track.id; C.monde = Circuits.fiche(C.sel, C.sel === J.track.id).monde; if (Circuits.perso(C.sel)) C.sel = Circuits.monde(C.monde).ids[0]; /* les pistes des joueurs ont leur écran */ const L = listeC(); /* le filtre choisi reste en place au retour d'une course ; on ne le lève que si un circuit précis, demandé ailleurs, n'y figure pas */ if (!parMonde() && !L.includes(C.sel)) { if (a.id && !a.retour || !L.length) C.filtre = C.genre = 'tous'; else C.sel = L[0]; C.monde = Circuits.fiche(C.sel, C.sel === J.track.id).monde; } } const g = C.sel.match(/^([rncb])(\d+)$/); if (g && !Circuits.TOUS.includes(C.sel)) C.hasard[g[1]] = +g[2]; monde(C.monde); },
    html: () => `${onglets(Circuits.MONDES.map(m => [m.id, m.nom]), parMonde() ? C.monde : '', 'monde')}<div class="filtre">${onglets(GENRES, C.genre, 'genre')}${cyc('Tracé', FILTRES[C.filtre][0], 'filtre')}</div><section class="detail">${detailC()}</section><div class="bande" data-defile>${listeC().map(carteC).join('') || '<p>Aucun circuit ne correspond à ces deux choix.</p>'}</div>`,
    apres() { const s = document.querySelector(`.carte[data-id="${C.sel}"]`); s?.setAttribute('data-d', ''); tasser(); const fc = $('fCode'); if (fc) fc.onsubmit = e => { e.preventDefault(); code($('iCode').value); }; },
    onglet(d) { const L = Circuits.MONDES.map(m => m.id); ACTIONS.monde(L[(L.indexOf(C.monde) + d + L.length) % L.length]); },
    sort() { clearTimeout(minuterie); },
  };
  // Fenêtre basse : la fiche se resserre par étapes jusqu'à ce que « Courir ici » tienne au-dessus des cartes
  function tasser() {
    const D = document.querySelector('.e-circuits .detail'), B = document.querySelector('.e-circuits .bande'); if (!D || !B) return; D.className = 'detail';
    if (getComputedStyle(D).position !== 'absolute') return; const haut = Math.min(B.getBoundingClientRect().top, ...[...B.children].map(e => e.offsetTop - B.scrollTop + B.getBoundingClientRect().top));
    for (let k = 1; k < 5 && D.offsetTop + D.offsetHeight > haut - 4; k++) D.classList.add('t' + k);
  }
  const retailler = () => { if (ecran === 'circuits') tasser(); if (ecran) rentrer(); }; addEventListener('resize', retailler); document.fonts?.ready.then(retailler);
  function code(v) { v = v.trim().toLowerCase(); if (!/^[rncb][1-9]\d{0,3}$/.test(v)) { J.jouer('erreur'); $('eCode').textContent = 'Un code, c\'est r (stade), n (Tokyo), c (canyon) ou b (forêt), puis un numéro de 1 à 9999.'; return; } C.hasard[v[0]] = +v.slice(1); C.filtre = C.genre = 'tous'; C.monde = Circuits.fiche(v).monde; choisir(v, true); maj(true); }
  // Le décor 3D ne se charge que si le joueur s'arrête sur un circuit
  function choisir(id, force) {
    if (C.sel === id && !force) return; C.sel = id; const f = Circuits.fiche(id, id === J.track.id); C.monde = f.monde; monde(f.monde); const D = document.querySelector('.detail'); if (D) { D.innerHTML = detailC(); S.circuits.apres(); }
    for (const c of document.querySelectorAll('.carte')) { c.setAttribute('aria-pressed', c.dataset.id === id); c.toggleAttribute('data-d', c.dataset.id === id); } for (const o of document.querySelectorAll('.e-circuits>.onglets .ong')) o.setAttribute('aria-pressed', parMonde() && o.dataset.a === 'monde:' + C.monde);
    clearTimeout(minuterie); if (J.track.id !== id) minuterie = setTimeout(() => { if (ecran === 'circuits' && C.sel === id) J.charger(id); }, 950);
  }
  const monde = m => { document.body.dataset.monde = m; };

  /* Salon */
  S.salon = {
    nom: 'Grille de départ', plateau: 'grille', get parent() { return Circuits.perso(J.track.id) && typeof Editeur !== 'undefined' ? 'pistes' : 'circuits'; }, cadre: () => deux() ? [2 * rem(), 3 * rem()] : [0, innerHeight * .42], onglets: true,
    onglet(d) { const L = filtresSalon(), i = L.findIndex(x => x[0] === J.filter); ACTIONS.classe(L[(i + d + L.length) % L.length][0]); },
    html() {
      const T = J.track, f = Circuits.fiche(T.id, true), best = Scores.best(T.id), L = J.rowsOf(), riv = J.rivals(true), n = Scores.seats.length, r = !J.T.uni && J.T.record, u = J.universelle();
      const niv = J.picked.has('niveau') && Profil.NIVEAUX[Profil.niveauAdv(Scores.seats[0]?.id)], mine = Scores.seats.map(p => Scores.list(T.id, p.id)[0]).filter(Boolean), sauf = Scores.seats.map(p => p.id);
      const fb = J.fantomeBut(), base = [...(fb ? [['but', ['#e39a5f', '#dfe6ee', '#ffd84a', '#a8f5e6'][fb.rang], 'Fantôme ' + ['de bronze', 'd\'argent', 'd\'or', 'de platine'][fb.rang], `${val(fb.t)}. Bats-le et la médaille est à toi`, true]] : []), ['boss', J.BOSS, 'Le boss', best ? `${esc(J.label(best))}, ${val(best.t)}` : `Le premier ${T.points ? 'score' : 'temps'} le devient`, best], ['moi', '#8fb3c9', n > 1 ? 'Nos records' : 'Mon record', mine.length ? mine.map(e => val(e.t)).join(' et ') : `Aucun ${T.points ? 'score' : 'temps'} pour le moment`, mine.length], ['live', J.AI, 'L\'IA du moment', r ? `Génération ${r.gen}, ${val(r.time)}` : J.T.uni ? 'Au repos, l\'universelle s\'entraîne' : `Génération ${J.T.gen}, encore débutante`, !J.T.uni], ['univ', J.UNI, 'L\'IA universelle', u.t ? `Un cerveau pour tous les circuits, ${val(u.t)}${u.regle ? ', réglée ici' : ''}` : 'Un cerveau pour tous les circuits', true]];
      return `<section class="col g"><h2>Contre qui</h2><div class="rivaux">${cyc('Adversaires', niv ? niv.nom : 'Aucun', 'niveau')}<p class="mot" id="nivMot">${niv ? niv.mot : 'Seul contre le chrono et les fantômes cochés.'}</p>${base.map(([k, c, nom, s, ok]) => `<button class="coche ${ok ? '' : 'off'}" data-a="contre:${k}" data-k="contre:${k}" aria-pressed="${J.picked.has(k)}"><i style="background:${c}"></i><span><b>${nom}</b><small>${s}</small></span></button>`).join('')}</div><h2>Pilotes</h2><div class="pilotes">${pilotes()}</div></section>
      <section class="col d"><h2>Classement <small>${Scores.online ? Scores.state === 'coupé' ? 'serveur injoignable' : 'du serveur' : 'de ce navigateur'}</small></h2>${onglets(filtresSalon(), J.filter, 'classe')}
        <div class="temps" data-defile>${L.map((e, i) => `<button class="coche ligne ${e === best ? 'top' : ''} ${sauf.includes(e.who) ? 'moi' : ''}" data-a="contre:${esc(e.id)}" data-k="t:${esc(e.id)}" aria-pressed="${J.picked.has(e.id)}"><em>${i + 1}</em><i style="background:${J.colorOf(e.who)}"></i><span>${esc(J.label(e))}${T.drift && e.b ? `<small>drift −${J.sec(e.b)}</small>` : ''}</span><b>${val(e.t)}</b></button>`).join('') || `<p>Aucun ${T.points ? 'score' : 'temps'} ici. Le premier est pour toi.</p>`}</div>
        <div class="rang">${b(L.length && L.every(e => J.picked.has(e.id)) ? 'Tout retirer' : 'Tout cocher', 'touscocher', { off: !L.length })}${b('Par défaut', 'defauts')}</div></section>
      <section class="pret"><p><b>${esc(f.nom)}</b><span>${f.objectif ? esc(f.objectif) : `${f.type}, ${longueur(f)}`}</span></p>${b(occupe || 'Prêt', 'pret', { c: 'fort enorme', d: 1, s: occupe ? '' : `${J.pluriel(n, 'pilote')}, ${J.pluriel(riv.length, 'adversaire')}` })}${b('Changer de circuit', 'va:' + S.salon.parent, { c: 'fin' })}</section>`;
    },
    retour() { J.quitter(); aller(arg.de || S.salon.parent, { id: J.track.id, retour: true }); },
  };
  let occupe = '';
  const filtresSalon = () => { const A = Scores.all(J.track.id), hum = Scores.seats, autres = Scores.online ? [...new Set(A.map(e => e.who))].filter(w => w !== 'ia' && !hum.some(p => p.id === w)).slice(0, 3) : [...new Set(A.map(e => e.who))].filter(w => w !== 'ia' && !hum.some(p => p.id === w)).slice(0, 6), L = [['tous', 'Tous'], ['pilotes', 'Un par pilote'], ['ia', 'IA'], ...hum.map(p => [p.id, esc(p.name)]), ...autres.map(w => [w, esc(Scores.name(w))])]; if (!L.some(x => x[0] === J.filter)) J.filter = 'tous'; return L; };
  function pilotes() {
    const act = Scores.seats, D = Input.assign(act);
    return act.map((p, i) => `<div class="pilote" style="--c:${J.PLACES[i]}"><button class="nom" data-a="nommer:${i}" data-k="nommer:${i}" aria-label="Changer le pseudo de ${esc(p.name)}"><b>${esc(p.name)}</b><small>Niveau ${Profil.bilan(p.id).niveau}</small></button>${cyc('Commandes', p.dev === 'auto' ? (act.length > 1 ? Input.NAMES[D[i]] : innerWidth < 900 ? 'Toutes' : 'Clavier, manette, tactile') : Input.NAMES[p.dev], 'dev:' + i)}<button class="mini" data-a="garage:${i}" data-k="garage:${i}" aria-label="Voiture de ${esc(p.name)}">Voiture</button>${act.length > 1 ? `<button class="mini" data-a="retirer:${i}" data-k="retirer:${i}" aria-label="Retirer ${esc(p.name)}">Retirer</button>` : ''}</div>`).join('') + (act.length < Scores.SEATS ? `<button class="ajout" data-a="nommer:${act.length}" data-k="ajout">Ajouter un pilote sur cet écran</button>` : '');
  }

  /* Multijoueur */
  S.multi = {
    nom: 'Écran partagé', plateau: 'grille', parent: 'accueil', cadre: () => deux() ? [Scores.online ? 2 * rem() : -30 * rem(), 0] : [0, innerHeight * .4], entre() { Scores.sync(J.track.id); },
    html() {
      const n = Scores.seats.length, D = Input.assign(Scores.seats), L = [], vu = new Set(); for (const e of Scores.all(J.track.id)) if (!vu.has(e.who)) { vu.add(e.who); L.push(e); }
      return `<section class="col g"><h2>Écran partagé</h2><p class="mot">${n < 2 ? 'De 2 à 4 pilotes sur le même écran. Ajoute quelqu\'un, puis choisissez un circuit.' : `Vous êtes ${n}. Chacun sa vue, tout le monde part en même temps.`}</p><div class="pilotes">${pilotes()}</div><p class="mot fin">Branche des manettes : chacune prend une place libre.</p>${b(n < 2 ? 'Ajouter le pilote 2' : 'Choisir un circuit', n < 2 ? 'nommer:' + n : 'va:circuits', { c: 'fort', d: 1, k: 'multiGo' })}</section>
      ${Scores.online ? `<section class="col d"><h2>Fantômes du serveur <small>${esc(J.track.name)}</small></h2><p class="mot">Ici, on ne court pas en direct : tu affrontes les vrais tours des autres, rejoués par leur voiture.</p><div class="temps" data-defile>${L.slice(0, 20).map((e, i) => `<button class="coche ligne" data-a="affronter:${esc(e.id)}" data-k="af:${esc(e.id)}"><em>${i + 1}</em><i style="background:${J.colorOf(e.who)}"></i><span>${esc(J.label(e))}</span><b>${val(e.t)}</b></button>`).join('') || '<p>Aucun temps sur ce circuit. Pose le premier.</p>'}</div><p class="mot fin">${Scores.state === 'coupé' ? 'Le serveur ne répond pas. Tes temps partiront dès son retour.' : 'Choisis un temps pour l\'affronter.'}</p></section>` : ''}`;
    },
  };

  /* Championnat */
  S.championnat = {
    nom: 'Championnat', plateau: 'decor', parent: 'accueil', cadre: () => [0, 0],
    html() {
      const d = Profil.lire(moi());
      return `<div class="page bas"><h1>Championnat</h1><p class="mot">Cinq rivaux, des points à chaque manche : ${Profil.POINTS.join(', ')}. Le total décide du trophée.</p><div class="coupes">${Profil.COUPES.map((c, i) => { const g = d.coupes[c.id], cours = d.coupe?.id === c.id; return `<button class="cp" data-a="coupe:${c.id}" data-k="coupe:${c.id}" data-m="${c.monde}" ${cours || !d.coupe && !i ? 'data-d' : ''}>${coupeSvg(g?.rang)}<b>${c.nom}</b><small>${c.mot}</small><em>${cours ? d.coupe.res.length < c.circuits.length ? `En cours : manche ${d.coupe.res.length + 1} sur ${c.circuits.length}` : 'Terminée : va voir le podium' : g ? `${rangE(g.rang)}, ${g.pts} points` : J.pluriel(c.circuits.length, 'manche')}</em></button>`; }).join('')}</div></div>`;
    },
  };
  const tableCoupe = L => `<ol class="tab">${L.map((p, i) => `<li class="${p.moi ? 'moi' : ''}"><em>${i + 1}</em><i style="background:${p.moi ? J.PLACES[0] : p.c}"></i><span>${esc(p.nom)}</span>${p.dernier ? `<small>+${p.dernier}</small>` : ''}<b>${p.pts}</b></li>`).join('')}</ol>`;
  // Toutes les manches sont courues : le trophée, même si l'on revient plus tard ou depuis la pause d'une manche rejouée
  function podiumCoupe(c) {
    const e = Profil.lire(moi()).coupe; if (e?.id !== c.id || e.res.length < c.circuits.length) return false; const classement = Profil.classement(moi(), c, e.res), rang = classement.findIndex(p => p.moi) + 1, gain = e.prime || 0;
    J.quitter(); Profil.finirCoupe(moi()); aller('trophee', { coupe: c, classement, rang, gain }); J.jouer(rang <= 3 ? 'feuArtifice' : 'valider'); return true;
  }
  const laCoupe = c => (/^Coupe/.test(c.nom) ? 'la ' : 'le ') + esc(c.nom);
  S.coupe = {
    nom: 'Coupe', plateau: 'decor', parent: 'championnat', cadre: () => [0, 0], titre: () => Profil.COUPES.find(c => c.id === arg.id).nom,
    html() {
      const c = Profil.COUPES.find(x => x.id === arg.id), d = Profil.lire(moi()), e = d.coupe?.id === c.id ? d.coupe : { res: [] }, k = e.res.length, autre = d.coupe && d.coupe.id !== c.id && Profil.COUPES.find(x => x.id === d.coupe.id && d.coupe.res.length && d.coupe.res.length < x.circuits.length), g = d.coupes[c.id];
      return `<section class="col g large"><h1>${c.nom}</h1><p class="mot">${c.mot}</p><ol class="manches">${c.circuits.map((id, i) => { const f = Circuits.fiche(id, id === J.track.id), t = e.res[i]?.[0]; return `<li class="${i === k ? 'la' : i < k ? 'fait' : ''}" data-m="${f.monde}"><em>${i + 1}</em>${trace(f)}<span><b>${esc(f.nom)}</b><small>${resume(f, 3)}</small></span><b>${t ? Format.valeur(f, t) : ''}</b></li>`; }).join('')}</ol>${b(k >= c.circuits.length ? 'Voir le podium' : k ? `Manche ${k + 1} : au départ` : 'Commencer la coupe', 'manche:' + c.id, { c: 'fort', d: 1 })}${k && k < c.circuits.length ? b('Abandonner cette coupe', 'abandon', { c: 'fin' }) : ''}${autre ? `<p class="mot fin">Commencer ici abandonne ${laCoupe(autre)} en cours.</p>` : ''}</section>
      <section class="col d"><h2>${k ? 'Classement' : 'Tes rivaux'}</h2>${tableCoupe(Profil.classement(moi(), c, e.res))}<p class="mot fin">Les rivaux courent avec de vrais temps du classement quand il y en a. Sinon, un pilote d'essai tient leur rythme en piste.${c.circuits.some(id => Circuits.fiche(id, id === J.track.id).points) ? ' Au score, les plus gros résultats sont calculés.' : ''}</p>${g ? `<p class="mot">Meilleur résultat : ${rangE(g.rang)} avec ${g.pts} points.</p>` : ''}</section>`;
    },
  };
  S.trophee = {
    nom: 'Podium', plateau: 'vitrine', parent: 'championnat', cadre: () => deux() ? [16 * rem(), 0] : [0, innerHeight * .5], fil: false,
    html: () => `<section class="podium">${coupeSvg(arg.rang)}<h1>${arg.rang === 1 ? 'Champion' : rangE(arg.rang) + ' de la coupe'}</h1><p class="mot">${arg.coupe.nom}, ${arg.classement[arg.rang - 1].pts} points${arg.gain ? `, ${arg.gain} XP` : ''}</p></section><section class="col d"><h2>Classement final</h2>${tableCoupe(arg.classement)}${b(arg.rang === 1 ? 'Coupe suivante' : 'Retenter la coupe', arg.rang === 1 ? 'va:championnat' : 'coupe:' + arg.coupe.id, { c: 'fort', d: 1 })}${b('Accueil', 'accueil')}</section>`,
  };

  /* Défi du jour */
  const OBJ = d => d.fiche.points ? `Marque au moins ${Format.valeur(d.fiche, d.but)}${d.type === 'propre' ? ' sans toucher un mur' : ''}` : d.type === 'drift' ? `Gagne au moins ${J.sec(d.but, 1)} s en drift` : d.type === 'propre' ? `Finis sous ${J.sec(d.but)} sans ${d.fiche.obstacles ? 'rien toucher' : 'toucher un mur'}` : `Finis sous ${J.sec(d.but)}`;
  S.defi = {
    nom: 'Défi du jour', plateau: 'decor', parent: 'accueil', cadre: gauche(24), entre() { const d = Profil.defi(); monde(d.fiche.monde); clearTimeout(minuterie); minuterie = setTimeout(() => ecran === 'defi' && J.charger(d.circuit), 700); }, sort() { clearTimeout(minuterie); },
    html() {
      const d = Profil.defi(), s = Profil.serie(moi()), n = s.n, prix = 200 + Math.min(7, s.fait ? n : n + 1) * 50, dd = new Date();
      return `<section class="col g large"><p class="sur">${dd.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>${OBJ(d)}</h1><div class="defi">${trace(d.fiche)}<div><b>${esc(d.fiche.nom)}</b><small>${resume(d.fiche)}</small>${niveauDe(d.fiche)}</div></div>
      <div class="serie"><h2>Série : ${J.pluriel(n, 'jour')}</h2><div>${[1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i <= Math.min(7, n) ? 'on' : i === n + 1 && !s.fait ? 'la' : ''}">${i}</i>`).join('')}</div><p class="mot">${s.fait ? 'Réussi pour aujourd\'hui. Reviens demain pour garder ta série.' : `À gagner : ${prix} XP. Un jour sauté remet la série à zéro.`}</p></div>${b(s.fait ? 'Rejouer le défi' : 'Relever le défi', 'defi', { c: 'fort', d: 1 })}${typeof Envie !== 'undefined' ? Envie.bouton() : ''}</section>`;
    },
  };

  /* Laboratoire : panneau vivant dans index.html */
  S.labo = { nom: 'Laboratoire des IA', parent: 'accueil', plateau: 'labo', racine: () => [$('panel'), $('tools')], html: () => '', entre: () => J.labo(true), sort: () => J.labo(false) };

  /* Garage */
  const G = { cat: 'palette' };
  const listeG = cat => J.garage?.choix?.(cat, J.track.theme) || Profil.OPTIONS[cat]; // le 4x4 a ses propres équipements de toit
  const catsG = () => [['palette', 'Peinture'], ['accent', 'Accent'], ...Profil.CATS.slice(1).filter(c => Profil.OPTIONS[c].length).map(c => [c, c === 'aileron' && J.track.theme === 'boue' ? 'Toit' : Profil.NOMCAT[c]])].filter(c => c[0] !== 'accent' || J.garage);
  const champ = c => c === 'palette' ? 'peinture' : c;
  S.garage = {
    nom: 'Garage', plateau: 'garage', parent: 'accueil', onglets: true, cadre: gauche(26), entre(a) { pilote = a.pilote || 0; J.orbite.a = .75; J.orbite.h = 1.15; J.son('musique', 'garage'); }, sort() { pilote = 0; apercu = null; J.son('musique', 'menu'); },
    onglet(d) { const L = catsG(), i = L.findIndex(c => c[0] === G.cat); ACTIONS.cat(L[(i + d + L.length) % L.length][0]); },
    html() {
      const id = moi(), st = Profil.style(id, J.track.theme), cat = G.cat === 'accent' ? 'palette' : G.cat, L = listeG(cat), a = st[champ(G.cat)], bl = Profil.bilan(id), nb = L.filter(o => Profil.acces(id, cat, o.id, bl).ok).length;
      return `<section class="col g large"><h1>Garage</h1>${Scores.seats.length > 1 ? cyc('Pilote', esc(Scores.seats[pilote].name), 'gpilote') : ''}${cyc('Voiture', Circuits.monde(J.track.theme).nom, 'gvoiture')}${onglets(catsG(), G.cat, 'cat')}
      <div class="options ${cat === 'palette' ? 'nuancier' : ''}" data-defile>${L.map((o, i) => { const ac = Profil.acces(id, cat, o.id, bl), on = cat === 'palette' ? (a || '').toLowerCase() === o.hex.toLowerCase() : (a || 'aucun') === o.id; return `<button class="opt ${ac.ok ? '' : 'ferme'}" data-a="opt:${o.id}" data-k="opt:${o.id}" data-opt="${o.id}" aria-pressed="${on}" ${on || !i ? 'data-d' : ''} ${o.hex ? `style="--h:${o.hex}"` : ''} aria-label="${esc(o.nom)}${ac.ok ? '' : ', ' + ac.texte}">${o.hex ? '<i></i>' : `<b>${esc(o.nom)}</b>`}${ac.ok ? '' : `<small>${o.hex ? ac.court : ac.texte}</small>`}</button>`; }).join('')}</div><p class="mot" id="gInfo">${nb} sur ${L.length} débloqués</p>${b('Mettre sur les cinq voitures', 'partout', { c: 'fin' })}</section><p class="astuce">Glisse sur la voiture, ou stick droit, pour tourner autour.</p>`;
    },
    apres() { const d = document.querySelectorAll('.opt[data-d]'); if (d.length > 1) d[0].removeAttribute('data-d'); },
    retour() { aller(arg.de || 'accueil'); },
  };
  function essayer(o) {
    const id = moi(), cat = G.cat === 'accent' ? 'palette' : G.cat, opt = listeG(cat).find(x => x.id === o); if (!opt) return; const ac = Profil.acces(id, cat, o), st = { ...Profil.style(id, J.track.theme), [champ(G.cat)]: cat === 'palette' ? opt.hex : o };
    const neuf = J.garage ? st : st.peinture; if (JSON.stringify(neuf) !== JSON.stringify(apercu || Profil.style(id, J.track.theme))) Passage.reflet(); apercu = neuf; const i = $('gInfo'); if (i) i.textContent = ac.ok ? opt.nom : `${opt.nom} : ${ac.texte.toLowerCase()} pour débloquer`;
  }

  /* Profil */
  const P = { ong: 'stats' };
  S.profil = {
    nom: 'Profil', plateau: 'decor', parent: 'accueil', onglets: true, cadre: () => [0, 0], sort() { pilote = 0; },
    onglet(d) { const L = ['stats', 'medailles', 'succes']; P.ong = L[(L.indexOf(P.ong) + d + 3) % 3]; J.jouer('onglet'); maj(); },
    html() {
      const id = moi(), d = Profil.lire(id), n = Profil.niveau(d.xp), bl = Profil.bilan(id), p = Scores.seats[pilote] || Scores.seats[0], duree = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : Math.round(s) + ' s';
      const st = [['Courses', d.courses], ['Victoires', d.victoires], ['Kilomètres', d.km.toFixed(1).replace('.', ',')], ['Temps de course', duree(d.temps)], ['Temps en drift', duree(d.drift)], ['Meilleur drift', J.sec(d.combo) + ' s'], ['Plus grosse chaîne', Format.pts(d.chaine)], ['Plus long saut', J.sec(d.vol) + ' s'], ['Sauts', d.sauts], ['Obstacles frôlés', d.froles], ['Boue traversée', d.boue >= 1000 ? (d.boue / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d.boue) + ' m'], ['Vitesse maximale', d.vmax + ' km/h'], ['Courses sans toucher un mur', d.propres], ['Boss battus', d.boss], ['Coupes gagnées', bl.coupes], ['Défis réussis', d.defi.total], ['Meilleure série', J.pluriel(d.defi.max, 'jour')]];
      const corps = P.ong === 'stats' ? `<dl class="stats">${st.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : P.ong === 'medailles' ? `<div class="mc" data-defile>${Circuits.TOUS.map(c => { const f = Circuits.fiche(c, c === J.track.id), e = Scores.list(c, id)[0]; return `<button data-a="circuit:${c}" data-k="mc:${c}" data-m="${f.monde}">${medaille(Profil.medaille(id, c))}<span><b>${esc(f.nom)}</b><small>${e ? Format.valeur(f, e.t) : 'Pas encore couru'}</small></span></button>`; }).join('')}</div>` : `<div class="succes" data-defile>${Profil.SUCCES.map(s => `<div class="${d.succes[s.id] ? 'eu' : ''}" tabindex="0" data-k="s:${s.id}"><b>${s.nom}</b><small>${s.texte}</small></div>`).join('')}</div>`;
      return `<div class="page"><header class="carteId"><div class="ecusson">${n.n}</div><div><h1>${esc(p.name)}</h1><div class="xp"><i style="--r:${n.dans / n.besoin}"></i></div><small>${n.n >= Profil.MAXI ? 'Niveau maximum' : `${n.dans} sur ${n.besoin} XP avant le niveau ${n.n + 1}`}</small></div><div class="mm">${[3, 2, 1, 0].map(k => `<span>${medaille(k)}<b>${bl.detail[k]}</b></span>`).join('')}</div>${b('Changer de pseudo', 'nommer:' + pilote, { c: 'fin' })}${Scores.seats.length > 1 ? cyc('Pilote', esc(p.name), 'ppilote') : ''}</header>${p.code ? `<p class="mot">Code pour reprendre ce pseudo ailleurs : <b class="sel">${esc(p.code)}</b></p>` : ''}${onglets([['stats', 'Statistiques'], ['medailles', 'Médailles'], ['succes', `Succès ${bl.succes}/${Profil.SUCCES.length}`]], P.ong, 'pong')}${corps}</div>`;
    },
  };

  /* Réglages */
  const QN = { auto: 'Automatique', 3: 'Maximum', 2: 'Haute', 1: 'Moyenne', 0: 'Basse' }, CN = Object.fromEntries(Object.entries(Regard.VUES).filter(([k]) => k !== 'circuit')), HN = { .85: 'Petit', 1: 'Normal', 1.2: 'Grand' }, VN = { general: 'Volume général', musique: 'Musique', moteurs: 'Moteurs', effets: 'Effets', menus: 'Menus' };
  const SN = { auto: 'Du moment', ...Saison.NOMS };
  // Conduite au doigt : seulement là où l'écran est tactile
  const VOLANT = { glisse: 'Volant glissant', boutons: 'Deux boutons', incline: 'Incliner le téléphone' }, SENS = { .7: 'Douce', 1: 'Normale', 1.4: 'Vive' }, nomNiveau = () => Mobile.PREREGLAGES[Mobile.niveau]?.nom || 'Sur mesure';
  const tactileOuSouris = R => J.tactile() || matchMedia('(any-pointer:coarse)').matches ? `<h2>Conduite au doigt</h2>${cyc('Direction', VOLANT[R.volant], 'reg:volant', { d: J.tactile() })}${cyc('Conduite', nomNiveau(), 'reg:niveau')}<p class="mot fin">${Mobile.PREREGLAGES[Mobile.niveau]?.mot || 'Tes propres réglages.'}</p>${b('Essayer tout de suite', 'essaiDoigt', { c: 'fin' })}${cyc('Sensibilité', SENS[R.sens], 'reg:sens')}${cyc('La voiture suit la route', { 0: 'Non', .4: 'Un peu', .75: 'Beaucoup' }[R.doigt.guidage], 'reg:guidage')}${cyc('Freinage automatique', ['Non', 'Grosses erreurs', 'Chaque virage'][R.doigt.frein], 'reg:frein')}${cyc('Gaz automatique', oui(R.gazAuto), 'reg:gazAuto')}${cyc('Main du volant', R.gaucher ? 'Droite (gaucher)' : 'Gauche', 'reg:gaucher')}${b('Placer les commandes', 'placer', { c: 'fin' })}${cyc('Conseil de tourner le téléphone', oui(R.tourne), 'reg:tourne')}${b('Revoir les trois gestes', 'guide', { c: 'fin', s: 'à la prochaine course' })}` : '';
  // Clavier et manette : l'assistance de pilotage.js. En écran partagé, chaque pilote a la sienne
  const MOTAIDE = { arcade: 'La voiture suit la route quand tu lâches et évite les grosses fautes.', normale: 'La direction se dose selon la vitesse, et la glisse se tient.', aucune: 'Commandes directes, sans filet.' };
  function conduiteReg(R) {
    const L = Scores.seats.length > 1 ? Scores.seats : [null], deux = L.length > 1, sensDe = v => SENS[v] || 'Normale';
    return `<h2>Conduite${J.tactile() ? ' au clavier ou à la manette' : ''}</h2>${L.map((p, i) => { const a = i && Pilotage.AIDES[p?.aide] ? p.aide : R.aide, s = i && p?.sens || R.sens, q = deux ? ' : ' + esc(p.name) : ''; return cyc((deux ? 'Assistance' : 'Assistance de conduite') + q, Pilotage.AIDES[a], 'aide:' + i) + (deux ? '' : `<p class="mot fin">${MOTAIDE[a]}</p>`) + (a === 'aucune' || J.tactile() && !deux ? '' : cyc((deux ? 'Sensibilité' : 'Sensibilité de la direction') + q, sensDe(s), 'sensDir:' + i)); }).join('')}`;
  }
  const oui = v => v ? 'Oui' : 'Non', niv = v => `<span class="vol" style="--r:${v / 100}"></span>${v}`;
  S.reglages = {
    nom: 'Réglages', plateau: 'decor', parent: 'accueil', cadre: gauche(30), retour() { aller(arg.de || 'accueil'); },
    html() {
      const R = J.REG, t = (k, v) => `<div><kbd>${k}</kbd><span>${v}</span></div>`;
      return `<section class="col g large reg" data-defile><h1>Réglages</h1>${J.tactile() ? tactileOuSouris(R) : ''}<h2>Image</h2>${cyc('Qualité', QN[J.qualite], 'reg:q', { d: !J.tactile() })}${cyc('Taille de l\'affichage en course', HN[R.hud], 'reg:hud')}${cyc('Saison', Saison.choix === 'auto' ? `Du moment (${Saison.nom.toLowerCase()})` : SN[Saison.choix], 'reg:saison')}${cyc('Réduire les mouvements', oui(R.calme), 'reg:calme')}${J.plein.possible ? cyc('Plein écran', oui(J.plein.actif), 'reg:plein') : ''}${J.tactile() ? '' : tactileOuSouris(R)}
      ${conduiteReg(R)}<h2>Course</h2>${b('Caméra', 'regCamera')}${cyc('Présentation du circuit', oui(R.intro), 'reg:intro')}${typeof Envie !== 'undefined' ? cyc('Virages gagnés, en direct', oui(R.virages !== false), 'reg:virages') : ''}${J.tactile() ? '' : cyc('Rappel des touches', oui(R.touches), 'reg:touches')}${cyc(J.tactile() ? 'Vibrations' : 'Vibrations de la manette', oui(R.vib), 'reg:vib')}
      ${Equipe.possible ? cyc('Entraîner les IA plus vite', oui(R.equipe), 'reg:equipe') : ''}
      <h2>Son</h2>${cyc('Son', R.muet ? 'Coupé' : 'Oui', 'reg:muet')}${Object.keys(VN).map(k => cyc(VN[k], niv(R.vol[k]), 'vol:' + k)).join('')}${typeof Son !== 'undefined' && Son.iphone ? cyc('Téléphone en silencieux', R.silencieux ? 'Son quand même' : 'Pas de son', 'reg:silencieux') : ''}
      ${J.tactile() ? '' : `<h2>Commandes</h2><div class="cmds">${t('Flèches ou ZQSD', 'Conduire')}${t('Espace', 'Frein à main, pour le drift')}${t('Accélérateur au décompte', 'Chauffer les pneus, aiguille dans le vert')}${t('R', 'Recommencer')}${t('C', 'Changer de vue')}${t('A, E, X', 'Regarder à gauche, à droite, derrière')}${t('V', 'Verrouiller la caméra')}${t('Échap', 'Pause')}${t('M', 'Couper le son')}${t('Stick gauche', 'Diriger')}${t('RT, A', 'Accélérer')}${t('LT', 'Freiner')}${t('B, X, RB', 'Frein à main')}${t('Y', 'Changer de vue')}${t('Stick droit, LB', 'Regarder autour, derrière')}${t('Start, Select', 'Pause, recommencer')}${typeof Salon !== 'undefined' ? t('1 à 5', 'Mots rapides, avec des amis') : ''}</div>`}${typeof Secours !== 'undefined' ? `<h2>Un souci d'image ?</h2>${b('Copier le rapport de bug', 'rapport')}<p class="mot fin">${Secours.nombre ? Secours.nombre + (Secours.nombre > 1 ? ' incidents notés' : ' incident noté') : 'Aucun incident noté'} sur cet appareil. Rien n'est envoyé.</p><pre class="rapport">${esc(Secours.rapport())}</pre>` : ''}</section>`;
    },
  };

  // Caméra : peu de réglages, avec la voiture en aperçu à l'entrée d'un virage (ou la course en pause derrière)
  const CAMR = { dist: ['Distance', { .8: 'Courte', 1: 'Normale', 1.25: 'Longue', 1.55: 'Très longue' }], haut: ['Hauteur', { .75: 'Basse', 1: 'Normale', 1.35: 'Haute' }], champ: ['Champ de vision', { '-6': 'Étroit', 0: 'Normal', 8: 'Large', 15: 'Très large' }], antici: ['Regarder vers le virage', { 0: 'Non', .6: 'Un peu', 1: 'Normal', 1.35: 'Beaucoup' }], regard: ['Tourner la caméra', { retour: 'Libre, revient au centre', garde: 'Libre, garde l\'angle', verrou: 'Verrouillée' }], inverse: ['Inverser haut et bas', { false: 'Non', true: 'Oui' }], transp: ['Fumée et voitures transparentes', { 0: 'Non', .6: 'Un peu', 1: 'Oui' }], secousses: ['Secousses', { 0: 'Non', .5: 'Légères', 1: 'Normales' }], copilote: ['Flèche du prochain virage', { true: 'Oui', false: 'Non' }] };
  const clesCam = k => Object.keys(CAMR[k][1]).sort((a, b) => a - b || 0), valeur = s => s === 'true' ? true : s === 'false' ? false : s !== '' && !isNaN(s) ? +s : s;
  S.camera = {
    nom: 'Caméra', plateau: 'camera', parent: 'reglages', cadre: gauche(30), retour() { aller('reglages', { de: arg.de }); },
    html() {
      const R = J.REG, C = R.camera, t = (k, v) => `<div><kbd>${k}</kbd><span>${v}</span></div>`;
      return `<section class="col g large reg" data-defile><h1>Caméra</h1>${cyc('Vue', CN[R.cam], 'reg:cam', { d: 1 })}${Object.entries(CAMR).map(([k, [nom, L]]) => cyc(nom, L[C[k]] ?? L[Regard.DEFAUT[k]], 'camera:' + k)).join('')}${b('Remettre d\'origine', 'cameraDefaut')}
      <h2>Regarder autour</h2><div class="cmds">${J.tactile() ? t('Bouton appareil photo', 'Changer de vue') + t('Deux appuis rapides', 'Remettre au centre') : `${t('Souris', 'Glisser pour tourner, molette pour la distance')}${t('A, E', 'À gauche, à droite')}${t('X', 'Derrière')}${t('Suppr, Page bas, Fin', 'Pareil, côté flèches')}${t('V', 'Verrouiller ou libérer')}${t('Stick droit', 'Tourner')}${t('LB', 'Derrière')}`}${t('Au doigt', 'Glisser dans le vide, pincer pour la distance')}</div></section>`;
    },
  };

  /* Pendant la course */
  S.pause = {
    nom: 'Pause', plateau: '', cadre: () => [0, 0], fil: false, retour: () => J.reprendre(),
    html() { if (J.race?.salon) return Salon.pauseHtml(); const R = J.REG; return `<section class="pause"><h1>Pause</h1><p class="mot">${esc(J.track.name)}</p><nav class="pile">${b('Reprendre', 'reprendre', { d: 1, c: 'fort' })}${b('Recommencer', 'rejouer')}${J.tactile() ? cyc('Conduite', nomNiveau(), 'reg:niveau') : ''}${cyc('Son', R.muet ? 'Coupé' : 'Oui', 'reg:muet')}${b('Réglages', 'reglagesPause')}${J.plein.possible && J.tactile() ? b(J.plein.actif ? 'Quitter le plein écran' : 'Plein écran', 'reg:plein') : ''}${typeof Ecole !== 'undefined' && Ecole.actif || essaiPiste() ? '' : b(coupeEnCours() ? 'Retour à la coupe' : duelEnCours() ? 'Retour à la carrière' : derniereMission ? derniereMission.retour || 'Retour au défi' : 'Changer d\'adversaires', 'salon')}${b(typeof Ecole !== 'undefined' && Ecole.actif ? 'Quitter la leçon' : essaiPiste() ? 'Revenir à l\'éditeur' : 'Quitter la course', 'accueil')}</nav></section>`; },
  };
  let derniereMission = null; const coupeEnCours = () => derniereMission?.type === 'coupe', essaiPiste = () => derniereMission?.type === 'piste', duelEnCours = () => derniereMission?.type === 'carriere';
  S.intro = { plateau: '', cadre: () => [0, 0], fil: false, tete: false, retour: () => J.passer(), html() { const f = Circuits.fiche(J.track.id, true), r = Profil.medaille(moi(), f.id), k = Math.min(3, r + 1), m = derniereMission; return `<section class="presente">${m?.type === 'carriere' ? Carriere.intro(m) : ''}<p class="sur">${m?.type === 'coupe' ? `${m.coupe.nom}, manche ${m.manche + 1} sur ${m.coupe.circuits.length}` : m?.type === 'defi' ? 'Défi du jour : ' + OBJ(m.defi) : m?.titre ? esc(m.titre) : Circuits.monde(f.monde).nom}</p><h1>${esc(f.nom)}</h1><p class="puces"><span>${f.type}</span><span>${longueur(f)}</span>${f.etiquettes.map(e => `<span class="et">${e}</span>`).join('')}<span class="vise">${medaille(k)} ${Format.valeur(f, f.medailles[Profil.NOMS[k]])}</span></p>${f.objectif ? `<p class="consigne">${f.points ? 'Le plus gros score gagne. ' : ''}${esc(f.objectif)}</p>` : ''}${b('Passer', 'passer', { d: 1, c: 'fin' })}</section>`; } };

  /* Résultats */
  S.resultats = {
    apres() { const t = document.querySelector('.e-resultats .tab'), m = t?.querySelector('.moi'); if (m) t.scrollTop = m.offsetTop - t.offsetTop - t.clientHeight / 2; }, nom: 'Résultats', plateau: '', fil: false, cadre: () => deux() ? [-2 * rem(), 0] : [0, innerHeight * .6], retour: () => ACTIONS.salon(),
    entre(a) { J.son('musique', J.res?.joueurs?.some(j => j.place === 1 && j.sur > 1 || j.trone) ? 'victoire' : 'resultats'); anim = a.deja ? { t: 9, sons: new Set(['med', 'xp', 'deb']) } : { t: 0, sons: new Set() }; }, // au retour du replay, l'XP est déjà comptée
    html() {
      const R = J.res, A = R.joueurs, seul = A.length === 1, h = seul ? A[0] : [...A].sort((a, c) => a.t - c.t)[0], f = R.circuit, k = Math.min(3, h.rang + 1), but = f.medailles[Profil.NOMS[k]], man = A[0].manche, bm = seul && R.mission?.bilan?.(h, R);
      const titre = R.duel ? Carriere.titre(R) : bm ? esc(bm.titre) : seul ? h.defi ? (h.defi.ok ? 'Défi réussi' : 'Défi manqué') : h.trone ? 'Tu es le nouveau boss' : h.sur > 1 ? h.place === 1 ? 'Victoire' : `${rangE(h.place)} sur ${h.sur}` : R.premier ? f.points ? 'Premier score posé' : 'Premier temps posé' : h.record ? 'Record battu' : 'Course terminée' : `Victoire ${esc(J.de(h.nom))}`;
      const puces = [...(bm ? bm.puces : seul && typeof Chasse !== 'undefined' ? Chasse.passes(h, f) : []).map(esc), h.record ? h.old ? `Record battu de ${Format.ecart(f, h.old - h.t)}` : 'Premier record' : h.old ? h.t - h.old < (f.points ? 5e-4 : .005) ? 'Record égalé' : `À ${Format.ecart(f, h.t - h.old)} de ton record` : '', h.propre ? f.obstacles ? 'Rien touché' : 'Aucun mur touché' : '', h.chaine > 500 ? `Plus grosse chaîne : ${Format.pts(h.chaine)}` : '', h.froles ? J.pluriel(h.froles, 'frôlement') : '', h.tas ? h.tas.n ? `${h.tas.n} tas traversé${h.tas.n > 1 ? 's' : ''}` : 'Tous les tas contournés' : '', h.tas?.n ? h.tas.gain ? `Meilleur coup : ${J.sec(h.tas.gain)} s gagnées` : h.tas.centre ? `Meilleur coup : ${h.tas.centre > 1 ? h.tas.centre + ' fois ' : ''}plein centre` : '' : '', h.sauts ? `Plus long saut : ${J.sec(h.vol)} s` : '', h.bonus > .01 ? `Drift −${J.sec(h.bonus)} s` : '', h.seul ? 'Non classé : la voiture a roulé sans toi' : '', !h.add || h.add.saved ? '' : 'Stockage plein : temps non gardé', h.suite > 1 ? `${h.suite} victoires de suite` : '', h.essai > 1 && !h.record && h.avant > h.t ? `Essai ${h.essai} : ${Format.ecart(f, h.avant - h.t)} de mieux que le précédent` : ''].filter(Boolean);
      const pres = h.rang < 3 && !(h.defi && !h.defi.ok) && effort({ f, r: k, d: h.t - but }) < .012; // la médaille suivante est à portée de la prochaine course
      const suite = R.duel ? Carriere.actions(R, b) : man ? b(man.finie ? 'Voir le podium' : 'Manche suivante', 'suiteCoupe', { c: 'fort', d: 1 }) + b('Rejouer la manche', 'rejouer', { s: 'R' }) : b('Encore une', 'rejouer', { c: 'fort', d: 1, s: J.tactile() ? '' : dev === 'manette' ? 'Select' : 'R' }) + (R.mission?.type === 'defi' ? '' : bm?.suite || b('Circuit suivant', 'suivant', { s: esc(nomCircuit(Profil.suivant(moi(), f.id))), c: 'deux' })) + (R.propose ? b(`Passer en ${Profil.NIVEAUX[R.propose].nom}`, 'proposer:' + R.propose, { s: Profil.ORDREN.indexOf(R.propose) < Profil.ORDREN.indexOf(Profil.niveauAdv(h.id)) ? 'Un peu moins rapides' : 'Tu gagnes sans forcer', c: 'deux' }) : '');
      return `<section class="bilan"><h1 class="${h.trone || h.defi?.ok || bm?.or ? 'or' : ''}">${titre}</h1><div class="score">${medaille(h.rang, h.p.nouvelle ? 'neuve' : 'grande')}<div><b class="chrono ${f.points ? 'enpts' : ''}">${f.points ? Format.nombre(Sim.ptsDe(h.t)) + '<small>pts</small>' : J.sec(h.t)}</b><span class="encore ${pres ? 'pres' : ''}">${h.defi && !h.defi.ok ? OBJ(R.mission.defi) : h.rang >= 3 ? 'Platine : rien au-dessus' : `${pres ? 'Tout près ! ' : ''}Encore ${Format.ecart(f, h.t - but)} pour ${NOMMED[k]}`}</span></div></div>
        <div class="sect">${h.secs.map((s, i) => `<span data-s="${h.etats[i] || ''}"><small>S${i + 1}</small>${f.points ? Format.nombre(Sim.ptsDe(s)) : J.sec(s)}</span>`).join('')}</div>${typeof Envie !== 'undefined' ? Envie.bilan(R) : ''}<p class="puces">${puces.map(p => `<span>${p}</span>`).join('')}</p>
        <div class="actions">${suite}${b('Revoir la course', 'revoir')}${R.propose || R.duel ? '' : b(man ? 'La coupe' : R.mission?.bouton || (R.mission?.type === 'defi' ? 'Le défi' : 'Adversaires'), 'salon')}</div></section>
      <section class="col d">${R.duel ? Carriere.bilan(R) : ''}${man ? `<h2>${R.mission.coupe.nom} <small>après la manche ${R.mission.manche + 1}</small></h2>${cumul(man.classement, R)}` : `<h2>${f.points ? 'Scores' : 'Arrivée'}</h2><ol class="tab" data-defile>${R.rows.map((x, i) => `<li class="${x.human ? 'moi' : ''}"><em>${repere(x) ? '–' : R.rows.slice(0, i + 1).filter(y => !repere(y)).length}</em><i style="background:${x.color === 'panda' ? '#fff' : typeof x.color === 'string' ? x.color : x.color?.peinture}"></i><span>${esc(x.name)}</span><b>${!x.t ? 'abandon' : f.points ? Format.valeur(f, x.t) : x.t === R.tete ? J.sec(x.t) : Format.signe(f, x.t - R.tete)}</b></li>`).join('')}</ol>`}${typeof LigueEcran !== 'undefined' ? LigueEcran.resultat(h.ligue) : ''}<div class="gains">${A.map((a, i) => `<div class="gain" data-g="${i}">${seul ? '' : `<b class="qui">${esc(a.nom)}</b>`}<div class="lig"><span class="ecusson petit">${a.p.avant.niveau.n}</span><div class="xp"><i></i></div><b class="plusxp">+0 XP</b></div>${bientot(a.id)}${seul ? `<ul>${a.p.gains.map(([n, x]) => `<li><span>${esc(n)}</span><b>+${x}</b></li>`).join('')}</ul>` : ''}</div>`).join('')}</div>
        ${typeof Envie !== 'undefined' ? Envie.contratsBilan(A) : ''}${neufs(A)}</section>`;
    },
  };
  const repere = x => x.tag === 'but' || x.tag === 'moi', nomCircuit = id => Circuits.connue(id)?.nom || Sim.TRACKS[id]?.name || '';
  // La prochaine récompense, toujours sous la barre d'XP
  const bientot = id => { const p = Profil.prochain(id); return p ? `<p class="mot bientot">${p.xp ? `Encore ${Format.nombre(p.xp)} XP` : esc(p.texte)} pour débloquer : <b>${esc(p.nom)}</b></p>` : ''; };
  // Coupe : temps de la manche, points gagnés et total dans un seul tableau
  const cumul = (L, R) => `<ol class="tab cumul">${L.map((p, i) => { const x = R.rows.find(r => p.moi ? r.human : r.name === p.nom); return `<li class="${p.moi ? 'moi' : ''}"><em>${i + 1}</em><i style="background:${p.c}"></i><span>${esc(p.nom)}${x?.ref ? '<small>référence</small>' : ''}</span><u>${x ? Format.valeur(R.circuit, x.t) : ''}</u><small>+${p.dernier}</small><b>${p.pts}</b></li>`; }).join('')}</ol>${R.rows.some(r => r.ref) ? '<p class="mot fin">Référence : résultat calculé, sans voiture en piste.</p>' : ''}`;
  const neufs = A => { const L = A.flatMap(a => [...a.p.succes.map(s => ['Succès', s.nom, s.texte]), ...a.p.deblocages.map(o => ['Débloqué', o.texte, '', o.hex])]); return L.length ? `<div class="neufs">${L.slice(0, 4).map(([t, n, s, h]) => `<div><i style="background:${h || 'var(--acc)'}"></i><span><small>${t}</small><b>${esc(n)}</b></span></div>`).join('')}${L.length > 4 ? `<p class="mot">et ${L.length - 4} de plus dans ton profil</p>` : ''}</div>` : ''; };
  let anim = null;
  // XP qui monte, niveau après niveau
  function animer(dt) {
    if (!anim || ecran !== 'resultats' || !J.res) return; const t0 = anim.t; anim.t += dt; const A = J.res.joueurs, u = Math.max(0, Math.min(1, (anim.t - .5) / 1.6)), e = 1 - (1 - u) ** 3, dit = (k, nom, o) => { if (!anim.sons.has(k)) { anim.sons.add(k); J.jouer(nom, o); } };
    A.forEach((a, i) => { const el = document.querySelector(`.gain[data-g="${i}"]`); if (!el) return; const g = a.p.apres.xp - a.p.avant.xp, n = Profil.niveau(a.p.avant.xp + g * e), av = +el.querySelector('.ecusson').textContent; el.querySelector('.xp i').style.setProperty('--r', n.dans / n.besoin); el.querySelector('.plusxp').textContent = `+${Math.round(g * e)} XP`; if (n.n !== av) { el.querySelector('.ecusson').textContent = n.n; el.classList.remove('monte'); void el.offsetWidth; el.classList.add('monte'); J.jouer('niveau'); } });
    if (A[0].p.nouvelle && anim.t > .25) dit('med', 'medaille', { rang: A[0].rang }); if (anim.t > .5) dit('xp', 'xp'); if (anim.t > 2.2 && A.some(a => a.p.deblocages.length)) dit('deb', 'deblocage'); if (t0 < 2.4 && anim.t >= 2.4) tete();
  }
  S.revoir = { nom: 'Revoir', plateau: '', fil: false, tete: false, cadre: () => [0, 0], retour: () => J.finRevoir(), html: () => `<section class="magneto"><p><i></i><b>Ralenti et caméras de bord de piste</b><span>${esc(J.track.name)}</span></p><div class="rang">${b(J.replay?.vite === 1 ? 'Ralenti' : 'Vitesse normale', 'ralenti', { d: 1 })}${b('Voiture : ' + esc((J.replay?.S.rivals[J.replay.cible]?.name || '').split(',')[0]), 'cible')}${b('Retour aux résultats', 'finRevoir', { c: 'fort' })}</div></section>` };

  if (typeof Ecole !== 'undefined') S.ecole = { nom: 'École de conduite', plateau: 'vitrine', parent: 'accueil', cadre: gauche(26), html: () => Ecole.html(b, !Profil.lire(moi()).courses) };
  const LOGO = `<div class="logo" role="img" aria-label="Ghostline"><i>Ghostline</i><i>Ghostline</i><i>Ghostline</i><b>Ghostline</b><svg viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 46C90 46 120 12 210 12S330 50 410 40S520 6 600 6" fill="none" stroke="var(--acc)" stroke-width="9"/></svg></div>`;

  /* ---------- actions ---------- */
  const tourne = (L, v, d) => L[(L.indexOf(v) + d + L.length) % L.length];
  const jouerCircuit = async id => { await J.charger(id); };
  // Un chargement dure : si le joueur est parti sur un autre écran, ou vers un autre circuit, la suite n'a plus lieu
  const reste = id => { const e = ecran, a = arg; return () => ecran === e && arg === a && J.track.id === id; };
  async function salon(id) { derniereMission = null; const la = reste(id); await jouerCircuit(id); if (la()) J.openGrid(); }
  // L'écran de chargement ne s'ouvre qu'une fois la course prête : on ne revoit jamais l'écran d'avant entre les deux
  let lance = false; // une course se prépare : grand écran de chargement
  async function lancer(id, mission) { const charge = J.track.id !== id, la = reste(id); lance = true; try { await J.charger(id, true); } finally { lance = false; } try { if (la()) { derniereMission = mission; await J.startRace({ mission, intro: mission?.type !== 'piste' }); } } finally { if (charge && !J.enCharge) chargement(null); } }
  // Choix qui efface une progression : le premier appui prévient, le second, dans les trois secondes, le fait
  function sur(el, texte) {
    if (!el || el.dataset.sur) return true; const t = el.querySelector('b'), avant = t.textContent; el.dataset.sur = 1; t.textContent = texte;
    setTimeout(() => { delete el.dataset.sur; t.textContent = avant; }, 3000); return false;
  }
  const ACTIONS = {
    entrer() { J.reveiller(); const suite = () => { const c = typeof Salon !== 'undefined' && Salon.invite(), pi = !c && typeof Editeur !== 'undefined' && Editeur.invite(); /* lien vers une piste */ aller(c ? 'amis' : pi ? 'pistes' : Profil.lire(moi()).courses ? typeof Chasse !== 'undefined' && Chasse.accueil() || 'accueil' : 'premiere', c || pi ? { code: c || pi } : {}); }; if (!Scores.seats.length) J.askName(0, suite); else suite(); },
    va: n => aller(n), accueil() { const lecon = typeof Ecole !== 'undefined' && Ecole.actif; J.quitter(); if (essaiPiste()) { derniereMission = null; aller('editeur'); return; } aller(lecon ? 'ecole' : 'accueil'); if (lecon) Ecole.rendre(); }, lecon: n => Ecole.lancer(+n), rapide() { salon(J.track.id); }, circuit: id => aller('circuits', { id }),
    genre(g) { C.genre = g; J.jouer('onglet'); const L = listeC(); if (L.length && !L.includes(C.sel)) choisir(L[0], true); maj(true); },
    monde(m) { C.filtre = C.genre = 'tous'; const L = Circuits.monde(m).ids; C.monde = m; choisir(L.includes(J.track.id) ? J.track.id : L[0], true); J.jouer('onglet'); maj(true); },
    filtre(_, d) { C.filtre = tourne(Object.keys(FILTRES), C.filtre, d); const L = listeC(); if (L.length && !L.includes(C.sel)) choisir(L[0], true); maj(); },
    carte(id) { if ((dev === 'souris' || dev === 'tactile') && avantSel !== id) return; ACTIONS.courir(); }, tirer() { const g = C.sel[0]; C.hasard[g] = 1 + Math.floor(Math.random() * 9999); choisir(g + C.hasard[g], true); maj(); },
    async courir() { clearTimeout(minuterie); if (arg.but === 'amis') { Salon.choisirCircuit(C.sel); return; } if (arg.but === 'labo') { const la = reste(C.sel); await J.charger(C.sel); if (la()) aller('labo'); } else salon(C.sel); },
    pret() { if (occupe) return; derniereMission = null; J.startRace({ mission: null, intro: true }); },
    premiere() { derniereMission = null; J.startRace({ mission: null, intro: false }); },
    niveau(_, d) { const L = [...Profil.ORDREN, 'aucun'], id = Scores.seats[0].id, n = tourne(L, J.picked.has('niveau') ? Profil.niveauAdv(id) : 'aucun', d); if (n === 'aucun') J.picked.delete('niveau'); else { J.picked.add('niveau'); Profil.changerNiveau(id, n); } maj(); },
    proposer(n) { Profil.changerNiveau(J.res.joueurs[0].id, n); J.res.propose = null; maj(); },
    contre(k) { J.picked.has(k) ? J.picked.delete(k) : J.picked.add(k); maj(); }, classe(k) { J.filter = k; J.jouer('onglet'); maj(); }, touscocher() { const L = J.rowsOf(), tout = L.every(e => J.picked.has(e.id)); for (const e of L) tout ? J.picked.delete(e.id) : J.picked.add(e.id); maj(); }, defauts() { J.picked = J.deBase(); maj(); },
    affronter(id) { J.openGrid(); J.picked = new Set([id]); maj(); },
    nommer(i) { J.askName(+i); }, retirer(i) { Scores.leave(+i); maj(); }, garage: i => aller('garage', { pilote: +i, de: ecran }),
    dev(i, d) { const L = ['auto', 'zqsd', 'fleches', 'pad0', 'pad1', 'pad2', 'pad3'], p = Scores.seats[i]; p.dev = tourne(L, p.dev || 'auto', d); Scores.saveSeats(); maj(); },
    coupe: id => aller('coupe', { id }), manche(id, d, el) { const c = Profil.COUPES.find(x => x.id === id); if (podiumCoupe(c)) return; const av = Profil.lire(moi()).coupe; if (av && av.id !== id && av.res.length && av.res.length < Profil.COUPES.find(x => x.id === av.id).circuits.length && !sur(el, 'Appuie encore : l\'autre sera perdue')) return; const e = Profil.ouvrirCoupe(moi(), c); lancer(c.circuits[e.res.length], { type: 'coupe', coupe: c, manche: e.res.length }); }, abandon(_, d, el) { if (!sur(el, 'Appuie encore pour abandonner')) return; Profil.finirCoupe(moi()); maj(); },
    suiteCoupe() { const c = (J.res?.mission || derniereMission).coupe; if (!podiumCoupe(c)) { J.quitter(); ACTIONS.manche(c.id); } },
    defi() { const d = Profil.defi(); lancer(d.circuit, { type: 'defi', defi: d }); },
    cat(c) { G.cat = c; apercu = null; J.jouer('onglet'); maj(true); }, opt(o) { const id = moi(), cat = G.cat === 'accent' ? 'palette' : G.cat, ac = Profil.acces(id, cat, o); if (!ac.ok) { J.jouer('erreur'); essayer(o); const e = document.querySelector(`[data-opt="${o}"]`); e?.classList.remove('non'); void e?.offsetWidth; e?.classList.add('non'); return; } Profil.changerStyle(id, J.track.theme, champ(G.cat), cat === 'palette' ? Profil.OPTIONS.palette.find(x => x.id === o).hex : o); apercu = null; maj(); },
    partout() { const id = moi(), s = Profil.style(id, J.track.theme); for (const k in s) Profil.changerStyle(id, null, k, s[k]); const i = $('gInfo'); if (i) i.textContent = 'C\'est fait : tes cinq voitures se ressemblent.'; },
    gpilote(_, d) { pilote = (pilote + d + Scores.seats.length) % Scores.seats.length; apercu = null; maj(); }, ppilote(_, d) { ACTIONS.gpilote(_, d); }, async gvoiture(_, d) { const L = Circuits.MONDES.map(m => m.id), m = tourne(L, J.track.theme, d); apercu = null; await J.charger(Circuits.monde(m).ids[0]); if (ecran === 'garage') { J.son('musique', 'garage'); maj(); } },
    pong(o) { P.ong = o; J.jouer('onglet'); maj(); },
    reg(k, d) { const R = J.REG; if (k === 'saison') { J.saison(tourne(Object.keys(SN), Saison.choix, d)); maj(); return; } if (k === 'q') { J.choisirQ(tourne(['auto', '3', '2', '1', '0'], J.qualite, d)); maj(); return; } else if (k === 'hud') R.hud = tourne([.85, 1, 1.2], R.hud, d); else if (k === 'plein') { J.plein.basculer(); return; } else if (k === 'volant') { Mobile.choisirDirection(tourne(Object.keys(VOLANT), R.volant, d)); maj(); return; } else if (k === 'niveau') Mobile.choisirNiveau(tourne(Object.keys(Mobile.PREREGLAGES), Mobile.niveau || 'pro', d)); else if (k === 'guidage') R.doigt.guidage = tourne([0, .4, .75], R.doigt.guidage, d); else if (k === 'frein') R.doigt.frein = tourne([0, 1, 2], R.doigt.frein, d); else if (k === 'sens') R.sens = tourne([.7, 1, 1.4], R.sens, d); else if (k === 'cam') R.cam = tourne(Object.keys(CN), R.cam, d); else R[k] = k === 'virages' ? R[k] === false : !R[k]; J.appliquer(); maj(); },
    recharger: () => Version.recharger(),
    async rapport() { // rien ne part tout seul : le texte va dans le presse-papiers, ou se sélectionne à la main
      const t = Secours.rapport(), p = document.querySelector('.rapport'); if (p) p.textContent = t; let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { if (p) { const s = getSelection(); s.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(p); s.addRange(r); try { ok = document.execCommand('copy'); } catch { /* interdit ici */ } } }
      J.jouer(ok ? 'onglet' : 'erreur'); Mobile.dire(ok ? 'Rapport copié. Colle-le où tu veux.' : 'Copie refusée : le texte est sélectionné, copie-le à la main.', 3000);
    },
    aide(i, d) { const R = J.REG, p = Scores.seats[+i], o = +i ? p : R; o.aide = tourne(Object.keys(Pilotage.AIDES), Pilotage.AIDES[o.aide] ? o.aide : R.aide, d); if (+i) Scores.saveSeats(); else J.appliquer(); maj(); },
    sensDir(i, d) { const R = J.REG, o = +i ? Scores.seats[+i] : R; o.sens = tourne([.7, 1, 1.4], o.sens || R.sens, d); if (+i) Scores.saveSeats(); else J.appliquer(); maj(); },
    vol(k, d) { const R = J.REG.vol; R[k] = Math.max(0, Math.min(100, R[k] + d * 10)); J.appliquer(); maj(); },
    essaiDoigt() { if (J.race && arg.de === 'pause') J.reprendre(); else J.startRace({ mission: null, intro: false, vite: true }); }, placer() { Mobile.editer(true); }, guide() { J.REG.guide = false; J.appliquer(); Mobile.dire('Les trois gestes reviendront à la prochaine course.'); },
    reprendre: () => J.reprendre(), rejouer: () => J.startRace({ vite: true }), reglagesPause: () => aller('reglages', { de: 'pause' }), regCamera: () => aller('camera', { de: arg.de }), cameraDefaut() { Object.assign(J.REG.camera, Regard.DEFAUT); J.appliquer(); maj(); },
    camera(k, d) { const C = J.REG.camera, L = clesCam(k), v = String(C[k]); C[k] = valeur(tourne(L, L.includes(v) ? v : String(Regard.DEFAUT[k]), d)); J.appliquer(); maj(); }, passer: () => J.passer(), revoir: () => J.revoir(), finRevoir: () => J.finRevoir(), ralenti() { J.replay.vite = J.replay.vite === 1 ? .35 : 1; maj(); }, cible() { const r = J.replay; r.cible = (r.cible + 1) % r.S.rivals.length; maj(); },
    salon() { if (coupeEnCours()) { const id = derniereMission.coupe.id, fini = Profil.lire(moi()).coupe?.res.length >= derniereMission.coupe.circuits.length; if (fini) return ACTIONS.suiteCoupe(); J.quitter(); aller('coupe', { id }); } else if (duelEnCours()) { const id = derniereMission.rival.id; J.quitter(); aller('carriere', { id }); } else if (derniereMission) { const m = derniereMission; J.quitter(); aller(m.ecran || 'defi'); } else J.openGrid(); },
    suivant() { salon(Profil.suivant(moi(), J.track.id)); },
    retour: () => retour(),
  };
  function agir(el, d) { const a = el.dataset.a; if (!a) return; const i = a.indexOf(':'), nom = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1); if (el.getAttribute('aria-disabled')) { J.jouer('erreur'); return; } if (!['monde', 'genre', 'classe', 'cat', 'pong', 'opt'].includes(nom)) J.jouer(d && el.dataset.cyc !== undefined ? 'survol' : 'valider'); if (nom === 'opt') J.jouer('valider'); ACTIONS[nom](v, d || 1, el); }

  /* ---------- changement d'écran ---------- */
  // Un pseudo de 16 lettres rétrécit pour tenir en entier, au lieu de finir par des points
  function rentrer() {
    const L = [...document.querySelectorAll('#ecran :is(.pilote .nom b,.ligne>span,.tab span,.amisL b,.amisPod b,.liste span,.choix .v b),#fiche .qui b')].filter(e => e.offsetParent); for (const e of L) if (e.style.fontSize) e.style.fontSize = '';
    const M = L.map(e => [e, e.clientWidth, e.scrollWidth]).filter(x => x[1] > 0 && x[2] > x[1]).map(x => [...x, parseFloat(getComputedStyle(x[0]).fontSize)]); for (const [e, l, v, t] of M) e.style.fontSize = Math.max(8, Math.floor(t * l / v * 9.7) / 10) + 'px';
  }
  function aller(nom, a = {}) {
    const e = S[nom]; if (!e) return;
    // Depuis les résultats : le profil s'ouvre par-dessus et y ramène ; tout autre écran quitte vraiment la course
    if (J.phase === 'fin' && J.race && !J.race.salon) { if (nom === 'profil') a = { de: 'resultats', ...a }; else if (nom === 'resultats') a = { deja: ecran === 'profil', ...a }; else if (nom !== 'edFin') J.quitter(); }
    if (typeof Salon !== 'undefined') Salon.ecran(nom); const avant = ecran; if (avant && avant !== nom) Passage.quitterEcran($('ecran'), avant); if (ecran && S[ecran].sort) S[ecran].sort(nom); ecran = nom; arg = a; ouvert = performance.now(); retenues = new Set(Object.keys(bas).filter(k => bas[k])); e.entre?.(a);
    if (!['circuits', 'defi', 'carriere'].includes(nom)) monde(J.track.theme); Passage.voile(() => { document.body.dataset.ecran = nom; }); const M = $('ecran'), nu = $('haut').hidden; M.hidden = false; M.className = 'e-' + nom; M.innerHTML = e.html(); e.apres?.(); if (avant !== nom) { clearTimeout(entreT); M.classList.add('entre'); if (a.deja) M.classList.add('deja'); entreT = setTimeout(() => M.classList.remove('entre', 'deja'), nom === 'resultats' && !a.deja ? 1300 : 420); } tete(); rentrer(); $('haut').classList.toggle('arrive', nu); aide(); viser(M.querySelector('[data-d]') || focusables()[0]);
  }
  let entreT = 0; function fermer() { Passage.quitterEcran($('ecran'), ecran); if (ecran && S[ecran].sort) S[ecran].sort(null); ecran = null; anim = null; Passage.voile(() => { delete document.body.dataset.ecran; }); $('ecran').hidden = true; $('ecran').innerHTML = ''; $('haut').hidden = $('aide').hidden = true; }
  // Redessine l'écran en gardant le focus et les défilements
  function maj(entier) {
    if (!ecran || S[ecran].racine) { if (ecran) { tete(); rentrer(); } return; } const M = $('ecran'), k = document.activeElement?.dataset?.k; M.classList.remove('entre', 'deja'); const D = [...M.querySelectorAll('[data-defile]')].map(x => [x.scrollTop, x.scrollLeft]); M.innerHTML = S[ecran].html(); S[ecran].apres?.();
    M.querySelectorAll('[data-defile]').forEach((x, i) => { if (D[i]) [x.scrollTop, x.scrollLeft] = D[i]; }); tete(); rentrer(); if (!$('who').hidden) return; const c = k && M.querySelector(`[data-k="${CSS.escape(k)}"]`); viser(c || M.querySelector('[data-d]') || focusables()[0], !!c && !entier);
  }
  const parentDe = n => n === ecran && arg.de && S[arg.de] ? arg.de : S[n].parent;
  function tete() {
    const e = S[ecran] || {}, id = Scores.seats[0]?.id, H = $('haut'); H.hidden = e.tete === false; if (H.hidden) return; const L = []; if (e.fil !== false) for (let n = ecran; n && n !== 'titre' && L.length < 5; n = parentDe(n)) L.unshift(n);
    $('fil').innerHTML = L.length > 1 || ecran === 'labo' ? `<button class="ret" data-a="retour" data-hors aria-label="Retour">‹</button>` + L.map((n, i) => i < L.length - 1 ? `<button data-a="${n === 'salon' ? 'salon' : 'va:' + n}" data-hors>${S[n].nom}</button>` : `<b>${S[n].titre?.() || S[n].nom}</b>`).join('<i>/</i>') : '<span class="petitlogo">Ghostline</span>';
    if (id) { const n = Profil.niveau(Profil.lire(id).xp), bl = Profil.bilan(id); $('fiche').innerHTML = `<button data-a="va:profil" data-hors aria-label="Ton profil"><span class="ecusson petit">${n.n}</span><span class="qui"><b>${esc(Scores.seats[0].name)}</b><span class="xp"><i style="--r:${n.dans / n.besoin}"></i></span></span><span class="nm">${medaille(3)}<b>${bl.detail[3]}</b></span><span class="nm">${medaille(2)}<b>${bl.detail[2]}</b></span><span class="nm">${medaille(1)}<b>${bl.detail[1]}</b></span><span class="nm">${medaille(0)}<b>${bl.detail[0]}</b></span></button>`; } else $('fiche').innerHTML = '';
    const pe = J.plein.possible && J.tactile() && !J.plein.actif && ecran === 'accueil' ? '<button class="plein" data-a="reg:plein" data-hors aria-label="Plein écran"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" fill="none" stroke="currentColor" stroke-width="2.6"/></svg></button>' : ''; if (pe) $('fiche').insertAdjacentHTML('afterbegin', pe); if (id && typeof Chasse !== 'undefined') $('fiche').insertAdjacentHTML('afterbegin', Chasse.cloche());
    $('fiche').hidden = ['resultats', 'pause', 'trophee'].includes(ecran) && ecran !== 'resultats' || J.phase === 'pause';
  }
  function aide() {
    const e = S[ecran], A = $('aide'); A.hidden = !e || ecran === 'intro' || dev === 'tactile'; if (A.hidden) return; const p = dev === 'manette', L = [[p ? 'Croix' : 'Flèches', 'Choisir'], [p ? 'A' : 'Entrée', 'Valider']]; if (e.parent && ecran !== 'titre' || e.retour && ecran !== 'titre') L.push([p ? 'B' : 'Échap', ecran === 'pause' ? 'Reprendre' : 'Retour']); if (e.onglets) L.push([p ? 'LT RT' : 'A E', 'Onglets']);
    if (ecran === "garage" && p) L.push(['Stick droit', 'Tourner']); if (ecran === 'resultats') L.push([p ? 'Select' : 'R', 'Encore une']); if (ecran === 'labo') L.push(['C', 'Caméra']); A.innerHTML = L.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
  }
  function retour() { const e = S[ecran]; if (!e) return; J.jouer('retour'); if (e.retour) e.retour(); else if (e.parent) aller(parentDe(ecran)); }

  /* ---------- focus et navigation dans l'espace ---------- */
  const racines = () => !$('who').hidden ? [$('nForm')] : S[ecran]?.racine ? S[ecran].racine() : [$('ecran')];
  const focusables = () => racines().flatMap(r => [...r.querySelectorAll('button,input,summary,[tabindex="0"]')]).filter(e => !e.disabled && e.dataset.hors === undefined && e.offsetParent !== null && !e.closest('[hidden]') && (e.tagName === 'SUMMARY' || !e.closest('details:not([open])')));
  function viser(e, muet) { if (!e) return; const doux = !muet && !document.body.classList.contains('calme'); e.focus({ preventScroll: true }); const d = e.closest('[data-defile],#panel') || $('ecran'); if (d && d.contains(e)) { const a = d.getBoundingClientRect(), r = e.getBoundingClientRect(), m = 12, y = r.top < a.top + m ? r.top - a.top - m : r.bottom > a.bottom - m ? r.bottom - a.bottom + m : 0, x = r.left < a.left + m ? r.left - a.left - m * 4 : r.right > a.right - m ? r.right - a.right + m * 4 : 0; if (x || y) d.scrollBy({ left: x, top: y, behavior: doux && ecran === 'circuits' ? 'smooth' : 'auto' }); } }
  const colle = e => { for (let x = e; x && x.id !== 'ecran' && x !== document.body; x = x.parentElement) if (getComputedStyle(x).position === 'sticky') return true; return false; };
  function bouger(dx, dy) {
    const a = document.activeElement, F = focusables(); if (!F.length) return; if (!F.includes(a)) { viser($('ecran').querySelector('[data-d]') || F[0]); return; }
    if (dx && a.dataset.cyc !== undefined) { agir(a, dx); return; }
    const r = a.getBoundingClientRect(); let m = null, mv = 1e9; for (const e of F) { if (e === a) continue; const q = e.getBoundingClientRect(), p = dx ? dx > 0 ? q.left - r.right : r.left - q.right : dy > 0 ? q.top - r.bottom : r.top - q.bottom, avance = dx ? dx * (q.left + q.width / 2 - r.left - r.width / 2) : dy * (q.top + q.height / 2 - r.top - r.height / 2); if (p < -Math.min(dx ? r.width : r.height, dx ? q.width : q.height) * .5 || avance < 3) continue; const c = dx ? Math.max(0, q.top - r.bottom, r.top - q.bottom) : Math.max(0, q.left - r.right, r.left - q.right), centre = dx ? Math.abs(q.top + q.height / 2 - r.top - r.height / 2) : Math.abs(q.left + Math.min(q.width, 80) / 2 - r.left - Math.min(r.width, 80) / 2), v = Math.max(0, p) + c * (dx ? 4 : 2.2) + centre * .12 - (dx && !c && e.parentElement === a.parentElement ? 400 : 0); /* à gauche et à droite, d'abord le voisin de la même rangée */ if (v < mv) { mv = v; m = e; } }
    if (m && dy > 0 && colle(m) && !colle(a)) { const q = m.getBoundingClientRect(); for (const e of F) { if (e === a || colle(e)) continue; const t = e.getBoundingClientRect(); if (t.top >= r.bottom - 3 && t.top < q.bottom && t.left < r.right && t.right > r.left) { m = e; break; } } } // la barre du bas recouvre la suite de la liste : la suite d'abord
    if (m) { J.jouer('survol'); viser(m); } else if (dy) { const d = a.closest('[data-defile]'); d?.scrollBy(0, dy * 80); }
  }
  function appareil(d) { if (dev === d) return; dev = d; document.body.dataset.dev = d; if (ecran) aide(); }
  const bas = {}; let retenues = new Set();
  // Clavier : vrai si la touche a servi à un menu
  function touche(e) {
    bas[e.code] = true; const nom = !$('who').hidden; if (!ecran && !nom) return false; if (!$('load').hidden && !$('load').classList.contains('mini')) { e.preventDefault(); return true; } const champ = e.target.matches?.('input'); if (!champ || /^(Arrow(Up|Down)|Enter|Escape)$/.test(e.code)) appareil('clavier');
    if (e.repeat && retenues.has(e.code)) { e.preventDefault(); return true; } if (['resultats', 'intro'].includes(ecran) && performance.now() - ouvert < 350 && e.code !== 'KeyR') { e.preventDefault(); return true; }
    if (!nom && S[ecran]?.touche?.(e)) { e.preventDefault(); return true; }
    const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (D && !(champ && D[0])) { e.preventDefault(); bouger(...D); return true; }
    if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) nom ? J.fermerNom() : retour(); return true; } if (champ) return true; if (nom) return false;
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) valider(); return true; }
    if (/^(KeyQ|PageUp)$/.test(e.code)) { S[ecran].onglet?.(-1); return true; } if (/^(KeyE|PageDown)$/.test(e.code)) { S[ecran].onglet?.(1); return true; }
    if (e.code === 'KeyR' && ecran === 'resultats' && !e.repeat) { ACTIONS.rejouer(); return true; } if (ecran === 'titre' && e.key?.length === 1) { ACTIONS.entrer(); return true; } if (e.code === 'KeyP' && ecran === 'pause') { J.reprendre(); return true; }
    return e.code !== 'KeyC' && e.code !== 'Tab';
  }
  addEventListener('keyup', e => { bas[e.code] = false; retenues.delete(e.code); });
  const valider = () => { const F = focusables(), a = document.activeElement; const c = F.includes(a) ? a : $('ecran').querySelector('[data-d]') || F[0]; if (!c) return; if (c.id === 'nIn' || c.id === 'nCode') { $('nOk').click(); return; } if (c.id === 'iCode') { code(c.value); return; } if (c.dataset.cyc !== undefined) agir(c, 1); else c.click(); };

  /* Manette : croix ou stick avec répétition, A valide, B revient, LB/RB et LT/RT changent d'onglet */
  const etat = {}; let repete = 0, dirAv = '';
  function manettes(now) {
    let dir = ''; for (const p of Input.pads()) {
      const E = etat[p.index] ||= {}, x = p.axes[0] || 0, y = p.axes[1] || 0; p.buttons.forEach((bt, i) => { const on = bt.pressed || bt.value > .6; if (on && !E[i]) { E[i] = true; bouton(i); } else if (!on) E[i] = false; });
      if (ecran || !$('who').hidden) { if (p.buttons[12]?.pressed || y < -.55) dir = 'h'; else if (p.buttons[13]?.pressed || y > .55) dir = 'b'; else if (p.buttons[14]?.pressed || x < -.55) dir = 'g'; else if (p.buttons[15]?.pressed || x > .55) dir = 'd'; }
      if (ecran === 'garage' && p.mapping !== '') { const a = p.axes[2] || 0, c = p.axes[3] || 0; if (Math.abs(a) > .15) { J.orbite.a += a * .04; J.orbite.main = 3; } if (Math.abs(c) > .15) { J.orbite.h = Math.max(.5, Math.min(3, J.orbite.h + c * .03)); J.orbite.main = 3; } }
    }
    if (!dir) { dirAv = ''; return; } if (ecran && performance.now() - ouvert < 350 && ecran === 'resultats') return; if (dir !== dirAv || now > repete) { repete = now + (dir !== dirAv ? 380 : 110); dirAv = dir; appareil('manette'); bouger(...{ h: [0, -1], b: [0, 1], g: [-1, 0], d: [1, 0] }[dir]); }
  }
  function bouton(i) {
    if (!$('who').hidden) { appareil('manette'); if (i === 0) { const a = document.activeElement; if (a?.id === 'nIn') $('nIn').value.trim() ? $('nOk').click() : $('nDe').click(); else a?.click?.(); } if (i === 1) J.fermerNom(); return; }
    J.bouton(i); if (!ecran || (!$('load').hidden && !$('load').classList.contains('mini'))) return; appareil('manette'); J.reveiller(); if (['resultats', 'intro'].includes(ecran) && performance.now() - ouvert < 500) return;
    if (i === 0) valider(); else if (i === 1) retour(); else if (i === 9) { if (ecran === 'pause') { if (performance.now() - ouvert > 100) J.reprendre(); } else valider(); } else if (i === 8 && ecran === 'resultats') ACTIONS.rejouer(); else if (i === 4 || i === 6) S[ecran].onglet?.(-1); else if (i === 5 || i === 7) S[ecran].onglet?.(1);
  }

  /* Souris et tactile */
  let avantSel = null;
  addEventListener('pointerdown', e => { avantSel = C.sel; appareil(e.pointerType === 'mouse' ? 'souris' : 'tactile'); }, true); addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) appareil('souris'); });
  addEventListener('click', e => { const c = e.target.closest?.('[data-a]'); if (!c || !(c.closest('#ecran') || c.closest('#haut'))) return; let d = 0; if (c.dataset.cyc !== undefined) { const r = c.getBoundingClientRect(), v = c.querySelector('.v').getBoundingClientRect(); d = e.detail && e.clientX > r.left && e.clientX < v.left + v.width * .4 && e.clientX > v.left ? -1 : 1; } agir(c, d); });
  addEventListener('focusin', e => { const c = e.target.closest?.('.carte'); if (c && ecran === 'circuits') choisir(c.dataset.id); const o = e.target.closest?.('.opt'); if (o && ecran === 'garage') essayer(o.dataset.opt); });
  addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const o = e.target.closest?.('.opt'); if (o && ecran === 'garage') essayer(o.dataset.opt); });

  /* ---------- chargement ---------- */
  const ASTUCES = ['Ralentis avant le virage, accélère dedans : tu sors plus vite.', 'Un drift long rapporte plus que trois petits. Toucher un mur annule tout.', 'Drift au score : enchaîne les glisses sans te redresser, le multiplicateur monte jusqu\'à 5.', 'Drift au score : le premier arrivé ne gagne rien. Prends ton temps, mais reste en travers.', 'Avant un tremplin, mets la voiture bien droite : en l\'air, le volant ne sert à rien.', 'La boue freine et fait glisser. Cherche le côté sec, les panneaux te le montrent.', 'Sur la grille de départ, coche ton propre record : c\'est le meilleur professeur.', 'Le fantôme de médaille finit juste à temps : passe devant lui et elle est à toi.', 'Frôle les obstacles sans les toucher : chaque passage de justesse rapporte de l\'XP.', 'Le trait au sol est la trajectoire de la meilleure IA. Rouge veut dire freiner.', 'Les IA continuent d\'apprendre pendant que tu cours.', 'R relance la course tout de suite, sans attendre.', 'Partage un circuit au hasard avec son code, par exemple n42.', 'Réussis le défi du jour plusieurs jours de suite : la prime monte.', 'Les accélérateurs sont au milieu des lignes droites, un peu décalés.', 'En drift, contre-braque doucement au lieu de lâcher les gaz.', ...(Circuits.TAS.length ? ['Un tas sur la route ? Le contourner est sûr. Foncer au milieu coûte un peu de vitesse, mais raccourcit le virage.', 'Ne prends jamais un tas de travers : la voiture part de l\'autre côté.'] : [])];
  let nA = Math.floor(Math.random() * ASTUCES.length);
  function chargement(id, premier) {
    const L = $('load'); if (!id) { Passage.rideau(null); Passage.lever(L); if (ecran && !['circuits', 'defi', 'carriere'].includes(ecran)) monde(J.track.theme); if (ecran === 'circuits' && document.activeElement?.id !== 'iCode') maj(); /* on n'efface pas un code en cours de frappe */ return; } const f = Circuits.fiche(id, true), m = !premier && ecran === 'circuits' || ecran === 'defi' || ecran === 'carriere' && !lance || ecran === 'garage' || ecran === 'amisSalon' || ecran === 'amisFin' || ecran === 'reglages'; monde(f.monde); L.classList.toggle('mini', !!m); L.classList.toggle('premier', !!premier); Passage.couvrir(L); if (m) Passage.rideau(trace(f, 'dessine'));
    L.innerHTML = m ? `<p><i></i><span>Chargement du décor<b>${esc(f.nom)}</b></span></p>` : `<div class="lf"></div><div class="lb"></div>${premier ? LOGO : ''}<div class="lc">${trace(f, 'dessine')}<div><h1>${esc(f.nom)}</h1><p class="puces"><span>${Circuits.monde(f.monde).nom}</span><span>${f.type}</span><span>${longueur(f)}</span></p></div></div><p class="conseil">${ASTUCES[nA++ % ASTUCES.length]}</p><div class="lt"><i></i></div>`;
  }

  // Avancement du chargement, de 0 à 1 ; sans nouvelles, la barre tourne en boucle
  function progres(p) { const b = document.querySelector('#load .lt i'); if (b) { b.classList.add('sait'); b.style.width = Math.round(p * 100) + '%'; } }

  let vuJour = 0, leJour = Profil.jour();
  const api = {
    init(j) { J = j; document.body.dataset.dev = dev; if (typeof Editeur !== 'undefined') Editeur.init(j); if (typeof Salon !== 'undefined') Salon.init(j); if (typeof Ecole !== 'undefined') Ecole.init(j); if (typeof Chasse !== 'undefined') Chasse.init(j); if (typeof Avis !== 'undefined') Avis.init(j); if (typeof Envie !== 'undefined') Envie.init(); if (typeof LigueEcran !== 'undefined') LigueEcran.init(j); if (typeof Carriere !== 'undefined') Carriere.init(j); }, aller,
    outils: { salon, ecrans: S, actions: ACTIONS, lancer, sur, b, cyc, onglets, trace, medaille, coupeSvg, longueur, deux, rem, esc }, fermer, maj, tete: () => { if (ecran) tete(); }, touche, retour, medaille, chargement, progres,
    occupe(t) { occupe = t; if (ecran === 'salon') maj(); }, fiche(id, xp) { if (xp && ecran && ecran !== 'resultats') tete(); if (ecran === 'accueil' && id === Circuits.TOUS[Circuits.TOUS.length - 1]) maj(); },
    image(now, dt) { manettes(now); animer(dt); if (now - vuJour > 2000) { vuJour = now; const j = Profil.jour(); if (j !== leJour) { leJour = j; if (ecran === 'defi') aller('defi', arg); else if (ecran === 'accueil') maj(); } } }, /* minuit passé : le nouveau défi s'affiche */ cadre() { return S[ecran]?.cadre?.() || [0, 0]; },
    get ecran() { return ecran; }, get plateau() { return S[ecran]?.plateau || 'vitrine'; }, get pilote() { return pilote; }, get apercu() { return S[ecran]?.apercu ? S[ecran].apercu() : apercu; },
  };
  return api;
})();
