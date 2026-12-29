/* Prévenir un joueur que des temps à lui ont été supprimés par un changement de règle du jeu. Un écran, une seule fois par joueur, à l'accueil.
   Seul : la liste est dans « avis:<pilote> » (Scores.nettoyer). Avec un serveur : POST avis, dans le fichier du pilote.
   Une entrée : { id du temps, c circuit, t temps supprimé, n? son nouveau temps (corrigé au lieu de supprimé, voir MURS dans scores.js) }. « avisVu:<pilote> » : ceux déjà lus que le serveur n'a pas encore rayés. */
const Avis = (() => {
  const MAXI = 6; let J, U, esc, attente = {}, lus = new Set(), montre = null, occupe = false, luA = -1e9; const store = Scores.backend;
  const lire = k => [store.get(k) || []].flat(), correct = a => a && typeof a.id === 'string' && Number.isFinite(a.t) && typeof a.c === 'string';
  // Relit les listes des pilotes assis devant cet écran. Un serveur muet ou plus ancien ne se voit pas : on réessaie plus tard
  async function voir(force) {
    if (occupe || !force && performance.now() - luA < 60e3) return; occupe = true; luA = performance.now(); const N = {};
    try {
      for (const s of [...Scores.seats]) {
        if (!Scores.online) { N[s.id] = store.get('murs') >= 2 ? lire('avis:' + s.id).filter(correct) : []; continue; } // pas avant la fin du tri : un seul message, complet
        const vu = lire('avisVu:' + s.id);
        try { const d = await Scores.api('avis', { who: s.id, code: s.code, vu }); store.set('avisVu:' + s.id, lire('avisVu:' + s.id).filter(x => !vu.includes(x))); N[s.id] = (Array.isArray(d.avis) ? d.avis : []).filter(a => correct(a) && !lire('avisVu:' + s.id).includes(a.id)); } catch { N[s.id] = (attente[s.id] || []).filter(a => !lire('avisVu:' + s.id).includes(a.id)); }
      } for (const w in N) N[w] = N[w].filter(a => !lus.has(a.id)); attente = N; // lu pendant que le serveur répondait : pas deux fois
    } finally { occupe = false; }
  }
  // L'écran a été quitté, par son bouton ou autrement : c'est lu
  function lu() { const M = montre; montre = null; for (const w in M) { const I = M[w].map(a => a.id); for (const i of I) lus.add(i); attente[w] = (attente[w] || []).filter(a => !I.includes(a.id)); if (Scores.online) store.set('avisVu:' + w, [...new Set([...lire('avisVu:' + w), ...I])]); else store.set('avis:' + w, lire('avis:' + w).filter(a => !I.includes(a?.id))); } if (Scores.online) voir(true); }
  let assis = '', depuis = 0; function veiller() {
    if (!J || document.hidden || J.race || !Menu.ecran) return; if (montre) { if (Menu.ecran !== 'avis') lu(); return; }
    const q = Scores.seats.map(s => s.id).join(); voir(q !== assis); assis = q; if (Menu.ecran !== 'accueil') { depuis = 0; return; }
    if (++depuis > 1 && Scores.seats.some(s => attente[s.id]?.length)) Menu.aller('avis');
  }
  // Par circuit : le meilleur temps supprimé, combien, et ce qu'il reste
  function lignes(w) {
    const P = {}; for (const a of montre?.[w] || []) (P[a.c] ||= []).push(a); const C = Object.keys(P), f = c => Circuits.valable(c) ? Circuits.fiche(c, c === J.track.id) : { nom: 'Piste d\'un joueur', monde: '' };
    return C.slice(0, MAXI).map(c => `<li data-m="${f(c).monde}"><span>${esc(f(c).nom)}</span><small>${P[c].length} temps</small><s>${Format.valeur(f(c), Math.min(...P[c].map(a => a.t)))}</s>${P[c].every(a => a.n) ? `<b>${Format.valeur(f(c), Math.min(...P[c].map(a => a.n)))}</b>` : ''}</li>`).join('') + (C.length > MAXI ? `<li><span>et ${C.length - MAXI > 1 ? C.length - MAXI + ' autres circuits' : '1 autre circuit'}</span></li>` : '');
  }
  const ECRANS = { avis: {
    nom: 'Changement de règle', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-26 * U.rem(), 0] : [0, innerHeight * .4],
    entre() { montre = Object.fromEntries(Scores.seats.filter(s => attente[s.id]?.length).map(s => [s.id, attente[s.id]])); },
    html() {
      const W = Object.keys(montre || {}), n = W.reduce((a, w) => a + montre[w].length, 0), un = n === 1, corr = W.every(w => montre[w].every(a => a.n)), quoi = corr ? 'corrigé' : 'supprimé';
      return `<section class="col g large avis" data-defile><h1>${un ? 'Un temps ' + quoi : `${n} temps ${quoi}s`}</h1><p class="mot">${un ? 'Tu avais un temps au classement, mais à cause d\'un bug de gameplay il n\'était plus réaliste' : `Tu avais ${n} temps au classement, mais à cause d'un bug de gameplay ils n'étaient plus réalistes`} : frotter les murs en drift faisait gagner du temps. Le bug est corrigé${corr ? un ? ', et ce temps vaut maintenant ce que ton tour donne sans les murs.' : ', et ces temps valent maintenant ce que tes tours donnent sans les murs.' : un ? ', donc ce temps a été retiré. À toi de le refaire !' : ', donc ces temps ont été retirés. À toi de les refaire !'} Tes autres temps et tes médailles ne changent pas.</p>
        ${W.map(w => `${W.length > 1 ? `<h2>${esc(Scores.name(w))}</h2>` : ''}<ul class="partis">${lignes(w)}</ul>`).join('')}${U.b('Compris', 'va:accueil', { c: 'fort', d: 1 })}</section>`;
    },
  } };
  const STYLE = `.avis{overflow:auto!important}.avis>*{flex:none}.partis{display:grid;gap:.35rem;margin:0;padding:0;list-style:none}.partis li{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:1rem;align-items:baseline;padding:.45rem .9rem;background:var(--creux);border-left:.35rem solid var(--acc)}.partis span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:1.15rem}.partis small{color:var(--mu);font-size:.95rem}.partis b{font:italic 800 1.3rem/1.1 var(--titre);white-space:nowrap}.partis s{font:italic 800 1.3rem/1.1 var(--titre);color:var(--mu);white-space:nowrap}
@media(max-height:480px){.avis{gap:.4rem!important;padding-top:.7rem!important}.avis h1{font-size:2.2rem}.avis .b{min-height:44px}}`;
  function init(j) { J = j; U = Menu.outils; ({ esc } = U); Object.assign(U.ecrans, ECRANS); const s = document.createElement('style'); s.textContent = STYLE; document.head.append(s); setInterval(veiller, 700); }
  return { init, voir, veiller, get attente() { return attente; } };
})();
