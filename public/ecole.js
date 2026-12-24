/* École de conduite : trois leçons jouables tout de suite, sur les circuits du jeu et avec la vraie course (Race.Session, sans adversaire).
     1. tourner et freiner : trois virages propres ;
     2. dérapage : trois glisses tenues au frein à main ;
     3. départ : deux fois, l'aiguille dans le vert au feu vert ;
     4. (facultative, à part) double tranchant : contourner un tas, puis foncer au milieu d'un autre.
   Rien n'est enregistré : une leçon n'a pas d'arrivée, et la voiture est remise en place avant la ligne.
   Appelée par :
     menu.js : Ecole.init(J), Ecole.html(b), Ecole.lancer(n), Ecole.dejaVue()
     game.js : Ecole.debut(race, mission), Ecole.pas(race) -> vrai si la voiture vient d'être replacée, Ecole.passer(), Ecole.fermer() */
const Ecole = (() => {
  const $ = id => document.getElementById(id), DT = Sim.DT, borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const LECONS = [
    { nom: 'Tourner et freiner', mot: 'Trois virages sans mur', circuit: 'stade', but: 3, depart: 105, reussi: 'Tu sais freiner avant de tourner' },
    { nom: 'Dérapage', mot: 'Trois belles glisses', circuit: 'tokyo', but: 3, depart: 70, reussi: 'Tu sais glisser' },
    { nom: 'Départ parfait', mot: 'Deux bons départs', circuit: null, but: 2, reussi: 'Tu sais partir fort' },
    ...(Sim.TRACKS.casse ? [{ nom: 'Double tranchant', mot: 'Contourne un tas, puis fonce dedans', circuit: 'casse', but: 2, reussi: 'À toi de choisir : sûr ou risqué' }] : [])], BASE = 3; // les trois premières s'enchaînent, la dernière se choisit au menu
  let J = null, el = null, e = null, origine = null, occupe = false, garde = 0; // e : la leçon en cours

  /* ---------- progression : retenue par le navigateur, à part du profil et des temps ---------- */
  const lu = () => { const v = Scores.backend.get('ecole'); return Array.isArray(v) ? v : []; };
  const fait = n => lu().includes(n), noter = n => { if (!fait(n)) Scores.backend.set('ecole', [...lu(), n]); };

  /* ---------- touches montrées, selon ce que le joueur a en main ---------- */
  const TOUCHES = {
    clavier: { gaz: '↑', frein: '↓', g: '←', d: '→', main: 'Espace', passer: 'Entrée' },
    manette: { gaz: 'RT', frein: 'LT', g: 'Stick ◀', d: 'Stick ▶', main: 'B', passer: 'Select' },
    doigt: { gaz: 'Gaz', frein: 'Frein', g: 'Pouce ◀', d: 'Pouce ▶', main: 'Drift', passer: '' } };
  function appareil(h) { if (J.tactile()) return 'doigt'; const s = h?.c.conduite?.source; return s === 'manette' || document.body.dataset.dev === 'manette' && s !== 'clavier' ? 'manette' : 'clavier'; }
  // Au doigt, le vrai bouton (ou le volant) clignote aussi
  function designer(L) { const K = { gaz: 'U', frein: 'D', main: 'H' }, on = e && appareil(e.h) === 'doigt' ? L : []; for (const b of $('pads').children) b.classList.toggle('vise', on.some(k => K[k] === b.dataset.k || k === 'g' && b.dataset.k === 'L' || k === 'd' && b.dataset.k === 'R')); $('volant').classList.toggle('vise', on.includes('g') || on.includes('d')); }

  /* ---------- bandeau ---------- */
  function monter() {
    if (el) return; const st = document.createElement('style'); st.textContent = `
#ecole{position:fixed;z-index:4;left:50%;top:1rem;transform:translateX(-50%);width:min(30rem,calc(100vw - 1rem));display:grid;gap:.45rem;justify-items:center;pointer-events:none;text-align:center}#ecole[hidden],body[data-ecran] #ecole{display:none}
#ecole .t{display:flex;gap:.8rem;align-items:center;background:var(--bande);padding:.25rem .4rem .25rem 1rem;font:600 1.05rem var(--titre);transform:skewX(var(--pente))}#ecole .t>*{transform:skewX(12deg)}#ecole .t .pips{display:flex;gap:.3rem;transform:none}#ecole .pips i{width:1.5rem;height:.7rem;background:#ffffff30}#ecole .pips i.on{background:var(--bien)}#ecole .pips i.la{background:linear-gradient(90deg,var(--acc) var(--r,0%),#ffffff30 0)}
#ecole .t button{pointer-events:auto;min-height:2.3rem;padding:0 .9rem;background:var(--creux);color:#fff;font:600 1.05rem var(--titre)}#ecole .t button kbd{margin-left:.45rem;font-size:.8rem}#ecole .t button:hover{background:#2b3142}
#ecole .c{display:flex;gap:.6rem;align-items:center;justify-content:center;background:#0a0c12d9;padding:.55rem 1.3rem;font:italic 800 1.9rem/1.05 var(--titre);min-height:3.4rem;border-bottom:.25rem solid var(--acc)}#ecole .c kbd{font:800 1.5rem/1 var(--titre);padding:.35rem .7rem;box-shadow:0 .2rem 0 #9a968c}#ecole .c kbd:empty{display:none}
#ecole.bien .c{border-color:var(--bien)}#ecole.bien .c span{color:var(--bien)}#ecole.mal .c{border-color:var(--mal)}#ecole.gagne .c{background:var(--bien);color:#04140a;border-color:#fff}#ecole.gagne .c span{color:inherit}
body.lecon .vh :is(.hc,.hg,.hd,.drf,.obj,.keys,.vir),body.lecon :is(#map,#bVue){display:none!important}body.lecon .vh :is(.drift,.ann){visibility:hidden}body.lecon .vh .dep{translate:0 4.6rem}body.lecon .vh :is(.dmot,.dai){display:none}
@media(max-height:480px){#ecole{top:.5rem;width:min(25rem,calc(100vw - 20rem))}#ecole .c{font-size:1.35rem;min-height:2.6rem;padding:.35rem .9rem}#ecole .c kbd{font-size:1.15rem}body.lecon .vh .dep{translate:0 3.4rem}#ecole .t{font-size:.95rem;gap:.5rem}#ecole .t>span{white-space:nowrap}}
@media(max-width:760px) and (min-height:481px){#ecole{top:4.2rem}#ecole .c{font-size:1.45rem}}`;
    document.head.append(st); el = document.createElement('section'); el.id = 'ecole'; el.hidden = true; el.innerHTML = '<div class="t"><span class="n"></span><div class="pips"></div><button type="button"></button></div><div class="c" role="status"><kbd></kbd><kbd></kbd><span></span></div>';
    $('hud').after(el); el.querySelector('button').onclick = ev => { ev.currentTarget.blur(); passer(); };
    // Entrée passe la leçon ; à la manette, game.js appelle passer() avec Select
    addEventListener('keydown', ev => { if (e && J.phase === 'course' && !ev.repeat && /^(Enter|NumpadEnter)$/.test(ev.code)) { ev.preventDefault(); passer(); } });
  }
  // Une consigne reste au moins un tiers de seconde, sauf si elle répond à ce que le joueur vient de faire
  function dire(txt, L = [], cls = '', vite) {
    const T = TOUCHES[appareil(e.h)], cle = txt + L.map(k => T[k]) + cls; if (cle === e.dit || !vite && e.t - e.tDit < .35) return; e.dit = cle; e.tDit = e.t;
    const K = el.querySelectorAll('.c kbd'); K.forEach((k, i) => { k.textContent = L[i] ? T[L[i]] : ''; }); el.querySelector('.c span').textContent = txt; el.className = cls; designer(L);
    const b = el.querySelector('button'), p = e.n < BASE - 1 ? 'Passer' : 'Finir'; b.innerHTML = p + (T.passer ? `<kbd>${T.passer}</kbd>` : ''); b.setAttribute('aria-label', p + ' la leçon');
  }
  function pips(part = 0) {
    const cle = e.ok + '|' + Math.round(part * 10); if (cle === e.pips) return; e.pips = cle;
    el.querySelector('.pips').innerHTML = Array.from({ length: LECONS[e.n].but }, (_, i) => `<i class="${i < e.ok ? 'on' : i === e.ok ? 'la' : ''}" style="--r:${Math.round(part * 10) * 10}%"></i>`).join('');
  }

  /* ---------- virages du circuit : où ils commencent, finissent, de quel côté, et la vitesse où l'on peut entrer ---------- */
  function virages(T) {
    const L = []; for (let i = 0; i < T.N; i++) { if (Math.abs(T.K[i]) < .012) continue; const s = Math.sign(T.K[i]); let j = i, m = 0; while (j < T.N && T.K[j] * s > .008) m = Math.max(m, Math.abs(T.K[j++])); if (j - i > 24 && m > .026) L.push({ a: i, b: j, s, v: Math.sqrt((T.phy?.grip || (T.drift ? 25 : 27)) * .92 / m) }); i = j; }
    return L;
  }

  /* ---------- déroulement ---------- */
  function poser(h, T, i) { const c = Sim.fixer(T, Sim.newCar(T, i % T.N)); h.c = c; h.res = 0; h.st.k = 3; h.chocs = 0; e.v = null; e.fuite = 0; return true; }
  function debut(race, mission) {
    if (mission?.type !== 'ecole') { fermer(); return; } monter(); const n = mission.n, h = race.humans[0], T = race.track;
    e = { n, h, T, t: 0, tDit: -9, dit: '', ok: garde, freine: 0, v: null, rate: 0, glisse: 0, fin: 0, fuite: 0, L: n < 2 ? virages(T) : [], c0: n > 2 ? departTas(T) : LECONS[n].depart || 0, tasN: 0, tas: null }; h.st.k = 3; document.body.classList.add('lecon'); el.hidden = false;
    el.querySelector('.n').textContent = n < BASE ? `Leçon ${n + 1} : ${LECONS[n].nom}` : LECONS[n].nom; garde = 0; pips(); if (n !== 2) { race.wait = 0; race.parti = true; poser(h, T, e.c0); dire(LECONS[n].mot, [], '', true); e.tDit = 1.3; } else dire(LECONS[n].mot, ['gaz'], '', true);
  }
  function gagner(mot) { e.ok = LECONS[e.n].but; pips(); e.fin = 2; noter(e.n); if (!e.n && J.tactile() && !J.REG.guide) { J.REG.guide = true; J.appliquer(); } /* la leçon vaut le petit guide des gestes */ J.jouer('departBon'); J.jouer('fouet', { force: .8 }); dire(mot || LECONS[e.n].reussi, [], 'gagne', true); }
  function point(mot) { e.ok++; J.jouer('valider'); if (e.ok >= LECONS[e.n].but) gagner(); else { dire(mot, [], 'bien', true); e.tDit = e.t + .5; } }

  // Un pas de course, après la simulation. Vrai si la voiture vient d'être replacée.
  function pas(race) {
    if (!e || race.humans[0] !== e.h) return false; e.t += DT; const h = e.h, c = h.c, T = e.T;
    if (e.fin) { if ((e.fin -= DT) <= 0) { e.fin = 1e9; suite(); } if (c.idx > T.N - 60) return poser(h, T, e.c0); return false; }
    if (e.n === 2) return depart(race);
    // à l'envers, coincé contre un mur, ou bientôt sur la ligne : on repart du début
    const face = Math.cos(c.h) * T.TX[c.idx] + Math.sin(c.h) * T.TY[c.idx]; e.fuite = face < -.2 || c.bump > 0 && Math.abs(c.vf) < 3 ? e.fuite + DT : Math.max(0, e.fuite - DT * .5);
    if (e.fuite > 1.6 || c.idx > T.N - 60) { const mal = e.fuite > 1.6; poser(h, T, e.c0); e.tasN = 0; e.tas = null; if (mal) { dire('On reprend au début', [], 'mal', true); e.tDit = e.t + .8; } return true; }
    if (e.n === 3) { trancher(c, T, Math.max(0, c.vf)); return false; }
    const v = Math.max(0, c.vf), w = e.L.find(q => q.b > c.idx); if (!w) { dire('Accélère', ['gaz']); return false; } const cote = w.s > 0 ? 'g' : 'd', dist = w.a - c.idx, dans = dist <= 0; if (c.gas < 0 && v > 8) e.freine += DT;
    if (w !== e.v) { e.v = w; e.rate = 0; e.glisse = 0; e.vu = false; e.lent = 0; } if (c.bump > 1.5 && dist < 25) { if (e.rate !== 1) e.heurt = e.t; e.rate = 1; } if (dans && !e.vu) { e.vu = true; if (c.idx > w.a + 12) e.rate = 2; }
    const trop = e.trop = v > w.v * (e.trop ? .98 : dans ? 1.2 : 1.06) && dist < Math.max(0, v * v - w.v * w.v) / 52 + v * .6; // il faut commencer à freiner
    return (e.n ? glisser : tourner)(c, w, v, cote, dist, dans, trop), false;
  }
  function tourner(c, w, v, cote, dist, dans, trop) {
    pips(dans && !e.rate ? borne(-dist / (w.b - w.a), 0, 1) : 0);
    if (dans && c.idx >= w.b - 4 && !e.compte) { e.compte = w; if (e.rate === 1) { dire('Mur touché : freine plus tôt', ['frein'], 'mal', true); e.tDit = e.t + .9; } else if (!e.rate) { if (e.ok === LECONS[0].but - 1 && e.freine < .15) { dire('Il te reste à freiner avant un virage', ['frein'], 'mal', true); e.tDit = e.t + 1; } else point(['Virage propre', 'Encore un'][e.ok]); } return; }
    if (e.compte && e.compte !== w) e.compte = null; if (e.compte) return;
    if (trop) dire(dans ? 'Trop vite : freine' : 'Freine avant le virage', ['frein'], '', true); else if (dans || dist < v * .25) dire(w.s > 0 ? 'Tourne à gauche' : 'Tourne à droite', [cote]); else if (dist < v * .9 && v > 12) dire(w.s > 0 ? 'Virage à gauche' : 'Virage à droite', [cote]); else dire('Accélère', ['gaz']);
  }
  const TENUE = .8; // secondes de glisse à tenir dans un même virage
  function glisser(c, w, v, cote, dist, dans, trop) {
    const a = Math.abs(c.slip); if (a > .2 && dist < 12) e.glisse += DT; if (e.rate === 1) e.glisse = 0; pips(e.compte === w ? 0 : borne(e.glisse / TENUE, 0, 1));
    if (e.compte !== w && e.glisse >= TENUE) { e.compte = w; point('Belle glisse ! Lâche tout pour te redresser'); e.tDit = e.t + 1; return; }
    if (e.compte === w) { if (e.t > e.tDit) dire(a > .2 ? 'Lâche tout pour te redresser' : 'Encore une au prochain virage'); return; }
    if (e.rate === 1 && dans) { if (e.t - e.heurt < 1.2) dire('Mur touché : arrive moins vite', [], 'mal', true); else dire(trop ? 'Freine un peu' : v > 12 ? 'Suis la route' : 'Repars', trop ? ['frein'] : v > 12 ? [cote] : ['gaz', cote]); return; } // le conseil est bref : l'élève doit pouvoir ressortir du mur
    if (v < 13) { dire('Accélère', ['gaz']); return; }
    if (a > .2 && dans) dire('Garde les deux touches', ['main', cote], 'bien'); else if (trop) dire('Freine un peu', ['frein']); else if (dans && c.idx < w.b - 18 || !dans && dist < v * .26) dire(w.s > 0 ? 'Tiens les deux : glisse à gauche' : 'Tiens les deux : glisse à droite', ['main', cote], '', true); else if (dist < v * 1.1 && v > 12) dire(w.s > 0 ? 'Glisse à gauche dans un instant' : 'Glisse à droite dans un instant', ['main', cote]); else dire('Accélère', ['gaz']);
  }
  /* Double tranchant : d'abord passer à côté d'un tas, puis en traverser un par le milieu */
  const departTas = T => { const q = T.tas?.[0]; return q ? Math.max(4, q.i - 95) : 4; };
  function trancher(c, T, v) {
    if (c.tasN > e.tasN) { e.tasN = c.tasN; const b = Math.abs(c.tasE); e.tas = T.tas[c.tasK]; if (!e.ok) { dire('Touché : passe plus large', [], 'mal', true); e.tDit = e.t + 1; } else if (b < .4) point(); else { dire('De travers : vise bien le milieu', [], 'mal', true); e.tDit = e.t + 1.1; } return; }
    const q = T.tas.find(q => q.i > c.idx - 7); if (e.vise && e.vise !== q && c.idx > e.vise.i) { const p = e.vise; e.vise = null; if (e.tas !== p) { if (!e.ok) { point('Bien contourné. Au prochain, fonce au milieu'); e.tDit = e.t + 1.4; return; } dire('Raté : au prochain, vise le tas', [], 'mal', true); e.tDit = e.t + .9; return; } }
    if (!q) { dire('Continue, un tas arrive', ['gaz']); return; } e.vise = q; const d = q.i - c.idx, but = e.ok ? q.off : T.voie[q.i], ec = but - c.off; pips(borne(1 - d / 90, 0, .9)); // off > 0 : à gauche
    if (d > 80 + v) dire(e.ok ? 'Un tas arrive : prépare-toi à foncer' : 'Un tas arrive : prépare-toi à le contourner', ['gaz']); else if (Math.abs(ec) > (e.ok ? .7 : 1.1)) dire(e.ok ? 'Vise le milieu du tas' : ec > 0 ? 'Contourne par la gauche' : 'Contourne par la droite', [ec > 0 ? 'g' : 'd']); else dire(e.ok ? 'Tout droit, dedans !' : 'C\'est bon, garde ce côté', ['gaz'], 'bien');
  }
  function depart(race) {
    const D = e.h.dep; if (race.wait > 0) {
      if (D.noye > 0) dire('Moteur noyé : relâche et attends', [], 'mal', true); else if (D.regime > Race.Allumage.ROUGE) dire('Trop haut : relâche un peu', [], 'mal', true); else if (D.niveau() > 0) dire('Garde-la dans le vert', ['gaz'], 'bien', true); else dire('Appuie : monte l\'aiguille dans le vert', ['gaz']); return false; }
    if (!e.juge) { e.juge = 1; const d = e.h.d; if (d > 0) { const mot = d === 2 ? 'Départ parfait !' : 'Bon départ ! Le cœur du vert donne le parfait'; e.ok++; if (e.ok >= LECONS[2].but) { gagner(mot); return false; } J.jouer('valider'); pips(); dire(mot, [], 'bien', true); } else dire(d < 0 ? 'Moteur noyé : relâche avant le rouge' : D.regime > .86 ? 'Trop haut au feu vert' : 'Trop bas au feu vert : appuie plus', [], 'mal', true); e.retour = 1.9; }
    if ((e.retour -= DT) <= 0) { e.retour = 1e9; garde = e.ok; setTimeout(() => e && lancer(2, true), 0); } return false;
  }

  /* ---------- enchaînement ---------- */
  function fermer() { if (!e) return; designer([]); e = null; if (el) el.hidden = true; document.body.classList.remove('lecon'); }
  const suite = () => { const n = e.n; setTimeout(() => { if (e?.n === n) n < BASE - 1 ? lancer(n + 1) : finir(); }, 0); };
  function passer() { if (!e || e.t < .4 || occupe || e.fin > 1e8) return; J.jouer('valider'); e.fin = 1e9; suite(); }
  async function lancer(n, vite) {
    if (occupe) return; occupe = true; try {
      const id = LECONS[n].circuit || J.track.id, charge = id !== J.track.id; if (!e || !origine) origine = J.track.id; if (charge) { if (J.race) J.quitter(); await J.charger(id, true); }
      try { await J.startRace({ mission: { type: 'ecole', n }, intro: false, vite: !!vite }); } finally { if (charge) Menu.chargement(null); } } finally { occupe = false; }
  }
  // Retour au circuit que le joueur avait choisi, puis l'écran de l'école
  async function finir() { const o = origine; origine = null; J.quitter(); if (o && o !== J.track.id) await J.charger(o); Menu.aller('ecole'); }
  // Leçon quittée depuis la pause : on rend aussi le circuit
  function rendre() { const o = origine; origine = null; if (o && o !== J.track.id) J.charger(o); }

  // Écran de l'école ; b : le bouton de menu.js
  function html(b, nouveau) {
    const n = LECONS.findIndex((_, i) => i < BASE && !fait(i)), tout = n < 0;
    return `<section class="col g large"><h1>École de conduite</h1><p class="mot">${tout ? 'Les trois leçons sont réussies. À toi de jouer.' : 'Trois leçons courtes, une minute et demie en tout. Tu peux passer quand tu veux.'}</p><nav class="pile">${LECONS.map((l, i) => b(`${i < BASE ? i + 1 + '. ' : ''}${l.nom}${fait(i) ? ' ✓' : ''}`, 'lecon:' + i, { s: (i < BASE ? '' : 'En plus : ') + (i < BASE ? l.mot : l.mot.toLowerCase()), d: i === n, c: i === n ? 'fort' : '' })).join('')}</nav>${nouveau ? b('Ta première course', 'va:premiere', { c: tout ? 'fort' : 'fin', d: tout }) : b('Course rapide', 'rapide', { c: tout ? 'fort' : 'fin', d: tout })}</section>`;
  }
  return { init(j) { J = j; }, html, lancer, debut, pas, passer, fermer, rendre, dejaVue: () => LECONS.every((_, i) => i >= BASE || fait(i)), get actif() { return !!e; }, get etat() { return e; } };
})();
