/* Écrans de la ligue de la semaine : le classement, les trois circuits, le résultat du lundi. Les règles et les temps sont dans ligue.js. */
const LigueEcran = (() => {
  let J, U, b, cyc, esc, place = 0, vue = 'division', passes = [], bilan = null; const D = Ligue.regles.DIVISIONS;
  const qui = () => (Scores.seats[place] || Scores.seats[place = 0])?.id, rang = n => n + (n > 1 ? 'e' : 'er'), pts = n => Format.nombre(n) + '\u00a0pts';
  // Blason d'une division : un écu incliné, un chevron de plus à chaque montée, une étoile pour la légende
  function blason(div) {
    const { c, o, nom } = D[div], n = Math.min(5, div + 1), y0 = 37 - (n - 1) * 3.6, ch = Array.from({ length: n }, (_, i) => `<path d="M17 ${y0 + i * 7.2 + 4}L30 ${y0 + i * 7.2 - 4}L43 ${y0 + i * 7.2 + 4}" fill="none" stroke="#14120f" stroke-width="4"/>`).join('');
    const etoile = `<path d="M30 14L34.500 25.500L47 26.300L37.300 34.200L40.500 46.300L30 39.500L19.500 46.300L22.700 34.200L13 26.300L25.500 25.500Z" fill="#14120f"/>`;
    return `<svg class="blason" viewBox="0 0 60 67" role="img" aria-label="Division ${nom}"><path d="M8 2H58L52 42L27 65L2 42Z" fill="${o}"/><path d="M11 6H53.500L48.500 40L27 59.500L6 40Z" fill="${c}"/><path d="M11 6H53.500L52 16L8 33Z" fill="#fff" opacity=".35"/>${div === D.length - 1 ? etoile : ch}</svg>`;
  }
  // « 2 j 4 h », puis « 3 h 20 » le dernier jour
  function reste() { const m = Math.max(0, Math.ceil(Ligue.reste / 60e3)), h = Math.floor(m / 60), j = Math.floor(h / 24); return j ? `${j} j ${h % 24} h` : h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; }
  const lundi = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er '); };

  /* ---------- la case de l'accueil ---------- */
  function accueil() {
    const id = Scores.seats[0]?.id; if (!id) return b('Ligue', 'va:ligue'); if (Ligue.aVoir(id)) return b('Ligue', 'va:ligue', { s: 'Tes résultats sont là', c: 'fort' });
    const L = Ligue.classement(id), x = L.find(p => p.who === id); return b('Ligue', 'va:ligue', { s: x.pts ? `${D[Ligue.division(id)].nom}, ${rang(x.rang)}. Reste ${reste()}` : 'Trois circuits à courir' });
  }

  /* ---------- le classement ---------- */
  function table(id) {
    const general = vue === 'tous', L = Ligue.classement(id, general ? null : undefined), n = L.length; let av = null;
    return `<ol class="tab ligue" data-defile>${L.filter(x => !general || x.pts || x.who === id).map(x => {
      const z = general || !x.pts ? 0 : Math.sign(x.vers - Ligue.division(id)), coupe = !general && av !== null && av !== z && (av > 0 || z < 0) ? '<li class="coupure" aria-hidden="true"></li>' : ''; av = z;
      const signe = general ? `<small>${D[x.div].nom}</small>` : `<small class="fl">${z > 0 ? '▲' : z < 0 ? '▼' : ''}</small>`;
      return `${coupe}<li class="${x.who === id ? 'moi' : ''} ${z > 0 ? 'up' : z < 0 ? 'dn' : ''}"><em>${x.pts ? x.rang : '–'}</em><i style="background:${x.c || J.colorOf(x.who)}"></i><span>${esc(x.nom)}${x.robot ? '<small>pilote du jeu</small>' : ''}</span>${signe}<b>${x.pts ? Format.nombre(x.pts) : '0'}</b></li>`;
    }).join('')}</ol>`;
  }
  // Ce qu'il reste à faire pour monter, en une phrase
  function but(id) {
    const L = Ligue.classement(id), div = Ligue.division(id), x = L.find(p => p.who === id), m = Ligue.regles.montent(L.length), haut = div === D.length - 1; if (!x.pts) return 'Un seul tour suffit pour entrer au classement.';
    if (x.vers > div) return x.vers > div + 1 ? `Tu montes de ${x.vers - div} divisions d'un coup si la semaine s'arrête là.` : 'Tu montes si la semaine s\'arrête là. Garde ta place.'; if (haut && x.rang <= m) return 'Tu es au sommet. Garde ta place.';
    const d = Math.max(1, L[m - 1].pts - x.pts + 1); return x.vers < div ? `Tu descends si la semaine s'arrête là. Il te manque ${pts(Math.max(1, L[L.length - Ligue.regles.descendent(L.length) - 1].pts - x.pts + 1))} pour rester.` : haut ? `Encore ${pts(d)} pour le podium.` : `Encore ${pts(d)} pour monter.`;
  }
  const ecran = {
    nom: 'Ligue de la semaine', plateau: 'decor', parent: 'accueil', onglets: Scores.online, cadre: () => [0, 0],
    entre() { place = Math.min(place, Math.max(0, Scores.seats.length - 1)); vue = 'division'; passes = qui() ? Ligue.doubles(qui(), true) : []; Ligue.sync(); },
    onglet() { if (!Scores.online) return; vue = vue === 'tous' ? 'division' : 'tous'; J.jouer('onglet'); Menu.maj(); },
    html() {
      const id = qui(); if (!id) return ''; const div = Ligue.division(id), L = Ligue.classement(id), moi = L.find(x => x.who === id), s = Ligue.semaine, aCourir = Ligue.circuits.find(c => !moi.par[c]) || [...Ligue.circuits].sort((x, y) => moi.par[x].pts - moi.par[y].pts)[0];
      const carte = c => {
        const f = Circuits.fiche(c), e = moi.par[c], prem = L.filter(x => x.par[c]).sort((x, y) => x.par[c].t - y.par[c].t)[0];
        return `<button class="lcarte" data-a="ligue:${c}" data-k="ligue:${c}" data-m="${f.monde}" ${c === aCourir ? 'data-d' : ''}>${U.trace(f)}<span><b>${esc(f.nom)}</b><small>${e ? `Ton ${f.points ? 'score' : 'temps'} : ${Format.valeur(f, e.t)}` : 'À courir'}</small><small>${prem ? prem.who === id ? 'Tu as le meilleur de la division' : `${esc(prem.nom)} : ${Format.valeur(f, prem.par[c].t)}` : 'Personne n\'a encore couru'}</small></span><em>${e ? Format.nombre(e.pts) : '–'}<small>pts</small></em></button>`;
      };
      const double = passes.length ? `<p class="mot"><b>${esc(passes.length > 2 ? passes.slice(0, 2).join(', ') + ' et ' + J.pluriel(passes.length - 2, 'autre') : passes.join(' et '))}</b> ${passes.length > 1 ? 'te sont passés' : 't\'est passé'} devant.</p>` : '';
      return `<section class="col g large"><div class="ltete">${blason(div)}<div><h1>Division ${D[div].nom}</h1><p class="mot">Semaine du ${lundi(s)}. Il reste <b>${reste()}</b>.</p></div></div>${Scores.seats.length > 1 ? cyc('Pilote', esc(Scores.name(id)), 'ligue:pilote', { k: 'ligue:pilote' }) : ''}
        <div class="lcircuits">${Ligue.circuits.map(carte).join('')}</div><p class="mot fin">Ton meilleur tour de la semaine compte, d'où que tu le lances. Plus tu vas vite, plus il rapporte.</p></section>
        <section class="col d"><h2>Classement <small>${pts(moi.pts)}</small></h2>${Scores.online ? U.onglets([['division', 'Ma division'], ['tous', 'Tous les pilotes']], vue, 'ligueVue') : ''}<p class="mot">${but(id)}</p>${double}${table(id)}
        <p class="mot fin">${Ligue.etat === 'coupé' ? 'Le serveur ne répond pas. Tes temps partiront dès son retour. ' : ''}Lundi à minuit, heure de Paris : les ${Ligue.regles.montent(L.length)} premiers montent, les ${Ligue.regles.descendent(L.length)} derniers descendent, tout le monde repart à zéro. Une semaine sans courir fait perdre une division.</p></section>`;
    },
  };

  /* ---------- le résultat du lundi ---------- */
  const ecranBilan = {
    nom: 'Résultat de la semaine', plateau: 'vitrine', parent: 'ligue', fil: false, cadre: () => U.deux() ? [16 * U.rem(), 0] : [0, innerHeight * .5], retour: () => Menu.aller('ligue'),
    html() {
      const h = bilan; if (!h) return ''; const d = h.vers - h.div, titre = d > 0 ? `Tu montes en ${D[h.vers].nom}` : d < 0 ? `Tu descends en ${D[h.vers].nom}` : `Tu restes en ${D[h.vers].nom}`;
      return `<section class="lbilan">${blason(h.vers)}<h1>${titre}</h1><p class="mot">${h.absent ? `Tu n'as pas couru la semaine du ${lundi(h.s)}.` : `Semaine du ${lundi(h.s)} : ${rang(h.rang)} sur ${h.sur}, ${pts(h.pts)}${h.xp ? `, +${h.xp} XP` : ''}`}</p>${b('Voir la nouvelle semaine', 'va:ligue', { c: 'fort', d: 1 })}</section>`;
    },
  };

  /* ---------- après une course ---------- */
  // Ce que le tour a rapporté, dans l'écran des résultats. `r` : ce que rend Ligue.arrivee, ou null
  function resultat(r) {
    if (!r) return ''; const monte = r.avant && r.rang < r.avant;
    const texte = !r.mieux ? `${pts(r.pts)}, ${r.manque ? pts(r.manque) + ' sous ton meilleur tour' : 'comme ton meilleur tour'}` : r.vers > r.div ? 'Tu es en place pour monter' : r.devant ? `${esc(r.devant.nom)} est à ${pts(Math.max(1, r.devant.d))}` : 'Personne devant toi';
    return `<div class="lres">${blason(r.div)}<span><small>Ligue : ${r.avant && r.avant !== r.rang ? `de la ${rang(r.avant).replace('er', 're')} à la ${rang(r.rang).replace('er', 're')} place` : `${rang(r.rang)} sur ${r.sur}`}</small><b>${texte}</b></span>${r.gagnes > 0 ? `<b class="${monte || !r.avant ? 'up' : ''}">+${Format.nombre(r.gagnes)}</b>` : '<b></b>'}</div>`;
  }

  /* ---------- départ ---------- */
  function courir(c) {
    const id = qui(); Menu.outils.lancer(c, { type: 'ligue', ecran: 'ligue', retour: 'Retour à la ligue', bouton: 'La ligue', titre: `Ligue de la semaine, division ${D[Ligue.division(id)].nom}`, adversaires: piste => Ligue.adversaires(id, piste) });
  }
  function init(j) {
    J = j; U = Menu.outils; ({ b, cyc, esc } = U); U.ecrans.ligue = ecran; U.ecrans.ligueBilan = ecranBilan;
    U.actions.ligue = (v, d) => { if (v === 'pilote') { place = (place + d + Scores.seats.length) % Scores.seats.length; passes = Ligue.doubles(qui(), true); if (!montrerBilan()) Menu.maj(); } else courir(v); };
    U.actions.ligueVue = v => { vue = v; J.jouer('onglet'); Menu.maj(); };
    const va = U.actions.va; U.actions.va = n => { if (n !== 'ligue' || !montrerBilan()) va(n); }; // une semaine finie se montre avant la nouvelle
    Ligue.onchange = () => { if (Menu.ecran === 'ligue' ? !montrerBilan() : Menu.ecran === 'accueil') Menu.maj(); };
    Ligue.sync(); let s = Ligue.semaine, t = Date.now(), r = '';
    setInterval(() => {
      if (document.hidden || !['ligue', 'accueil'].includes(Menu.ecran)) return; const neuve = Ligue.semaine !== s; s = Ligue.semaine; if (neuve || Scores.online && Date.now() - t > 60e3) { t = Date.now(); Ligue.sync(); }
      if (neuve || r !== reste()) { r = reste(); if (Menu.ecran === 'ligue') Menu.maj(); } // le temps qui reste, une fois par minute au plus
    }, 2000);
  }
  function montrerBilan() { const id = qui(), h = id && Ligue.bilan(id); if (!h) return false; bilan = h; Menu.aller('ligueBilan'); J.jouer(h.vers > h.div ? 'feuArtifice' : 'valider'); return true; }
  return { init, accueil, resultat, blason, reste };
})();
