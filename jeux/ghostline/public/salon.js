/* Salon entre amis : créer, rejoindre, régler la partie, courir en direct, enchaîner les manches, podium, revanche.
   Aucun arbitre : chacun simule sa voiture et publie son état par Reseau (reseau.js) ; les voitures ne se touchent pas.
   L'hôte est le plus ancien présent. Lui seul publie `partie` ; s'il part, le suivant reprend la dernière partie connue avec une époque de plus.

   État publié par un joueur (tout ce qui arrive des autres est vérifié par lireJoueur, lirePartie et lireVoiture) :
     n nom, st style, rg rang d'arrivée, b battement, ok prêt, ou 'garage' | 'circuits' | 'charge' | 'regarde' | '', pret n° de course chargée,
     q / qr / pg mesure du ping, re [réaction, compteur], v voiture en course, d [course, qualité du départ], fin résultat, ab course abandonnée, partie (hôte). */
const Salon = (() => {
  const COUL = ['#ff5a26', '#19b5ff', '#2fd36b', '#ff4fa0', '#ffd21f', '#a06bff', '#2ee6d6', '#f3f5f7'], IAS = [['Sable', '#e39a5f'], ['Kaze', '#dfe6ee'], ['Nova', '#ffd84a']], PTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1, 1];
  const MOTS = ['Bien joué !', 'Trop fort !', 'Attends-moi !', 'Désolé !', 'Encore une !'], MANCHES = [1, 2, 3, 4, 5, 6, 8, 10], SUITES = { hasard: 'Au hasard', ordre: 'Le suivant de la liste', meme: 'Le même circuit' }, PHASES = ['salon', 'charge', 'go', 'fin', 'podium'];
  const ABSENT = 9000, CHARGE = 20000, MOITIE = 10000, PERDU = 12000, RESTE = 30000, PAUSE = 14000;   // silence, attente du chargement, attente une fois la moitié prête, coupure au-delà de laquelle on n'attend plus un pilote, temps après le premier, entre deux manches (ms)
  const $ = id => document.getElementById(id), maintenant = () => performance.now(), borne = (v, a, b) => Math.max(a, Math.min(b, v));
  let J, U, b, cyc, esc;                                                        // jeu (game.js) et briques d'écran (menu.js)
  let sal = null, rang = 0, partie = null, hoteId = '', noms = {}, invite = '', memoire = {}, entree = null, message = '';
  let suivi = { n: -1, ph: '' }, phaseA = 0, prete = 0, enCours = 0, premier = 0, resolu = 0, battement = 0, compteurQ = 0, qEnvoi = 0, monPing = null, compteurR = 0, reactionA = 0, vuR = new Map(), publieA = 0, bilanXp = null, bilanN = -1, connecteA = 0, entreA = 0, sur = 0, coupeA = 0, tourA = 0, eveilA = -1e9, moitieA = 0, libreA = 0, gel = false, efface = false, veilleur = null;

  /* ---------- lecture prudente de ce qu'envoient les autres ---------- */
  const nb = (v, min, max, d = null) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : d, ent = (v, min, max, d = null) => Number.isInteger(v) && v >= min && v <= max ? v : d;
  const nomSur = v => (typeof v === 'string' ? Scores.clean(v.slice(0, 64)) : '') || 'Pilote', idSur = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null, circuitSur = v => typeof v === 'string' && v.length < 16 && Circuits.valable(v) ? v : null;
  const OPT = ['finition', 'motif', 'jantes', 'neon', 'aileron', 'chapeau'];
  function styleSur(s) {
    if (!s || typeof s !== 'object') return null; const o = {}; for (const c of ['peinture', 'accent']) if (typeof s[c] === 'string' && /^#[\da-f]{6}$/i.test(s[c])) o[c] = s[c].toLowerCase();
    for (const c of OPT) if (typeof s[c] === 'string' && /^[a-z0-9]{1,16}$/i.test(s[c]) && Profil.OPTIONS[c]?.some(x => x.id === s[c])) o[c] = s[c]; const n = ent(s.numero, 0, 99); if (n !== null) o.numero = n; return o.peinture ? o : null;
  }
  const lus = new WeakMap();
  function lirePartie(p) {
    if (!p || typeof p !== 'object') return null; if (lus.has(p)) return lus.get(p); if (typeof p.pi === 'string' && typeof Pistes !== 'undefined') Pistes.recevoir(p.pi, { de: 'salon' }, false); /* piste dessinée par un joueur : elle voyage avec la partie */ const R = p.regl || {}, L = (v, max, f) => Array.isArray(v) ? v.slice(0, max).map(f).filter(x => x !== null) : [], ligne = x => Array.isArray(x) && idSur(x[0]) ? x : null; let o = null;
    if (ent(p.ep, 1, 1e6) && ent(p.n, 0, 1e6) !== null && PHASES.includes(p.ph)) o = {
      ep: p.ep, n: p.n, ph: p.ph, choix: p.choix === '?' || p.choix === '?+' ? p.choix : circuitSur(p.choix) || '?', circuit: circuitSur(p.circuit), k: ent(p.k, 0, 20, 0), regl: { ia: ent(R.ia, 0, 3, 0), nb: MANCHES.includes(R.nb) ? R.nb : 3, mode: Modes.propre(R.mode), suite: typeof R.suite === 'string' && Object.prototype.hasOwnProperty.call(SUITES, R.suite) ? R.suite : 'hasard' },
      l: L(p.l, 8, idSur), joues: L(p.joues, 12, circuitSur), res: L(p.res, 11, x => ligne(x) && [x[0], nomSur(x[1]), nb(x[2], 0, 5000, 0), ent(x[3], 0, 999, 0)]), tot: L(p.tot, 24, x => ligne(x) && [x[0], nomSur(x[1]), ent(x[2], 0, 9999, 0)]),
      so: L(p.so, 8, x => ligne(x) && [x[0], nomSur(x[1]), ent(x[2], 0, 999, 0)]), // parties gagnées ce soir (envie.js)
    }; if (o) o.md = Modes.lireMd(o.regl.mode, p.md, o.l); lus.set(p, o); return o;
  }
  function lireJoueur(p) {
    const e = p.etat, f = Array.isArray(e.fin) ? e.fin : null; return { id: p.id, moi: p.moi, vu: p.vu, absent: !p.moi && (p.absent || maintenant() - p.vu > ABSENT), nom: nomSur(e.n), rg: ent(e.rg, 1, 1e6, 0), ok: e.ok === 1, ou: ['garage', 'circuits', 'charge', 'regarde'].includes(e.ou) ? e.ou : '', pret: ent(e.pret, 0, 1e6, 0), ab: ent(e.ab, 0, 1e6, 0), pg: ent(e.pg, 0, 9999), q: ent(e.q, 0, 1e9), mv: e.mv === 1, eq: ent(e.eq, 0, 1), st: e.st, brutPartie: e.partie,
      ms: typeof Envie !== 'undefined' && Array.isArray(e.ms) && ent(e.ms[0], 1, 1e6) ? { n: e.ms[0], m: Envie.lireMesures(e.ms.slice(1)) } : null,
      fin: f && ent(f[0], 1, 1e6) && nb(f[1], .5, 5000) ? { n: f[0], t: f[1], b: nb(f[2], 0, 600, 0), p: nb(f[3], 0, 1e7, 0), e: nb(f[4], 0, 5000, 0) } : null };
  }
  // Les pilotes installés, du plus ancien au plus récent ; huit au plus
  // Une place perdue depuis longtemps (page fermée) ne reste pas affichée, sauf si ce pilote est dans la course ; deux pilotes du même nom sont numérotés, pareil chez tous
  const joueurs = () => { if (!sal) return []; const t = maintenant(), N = new Map(), L = sal.pairs().map(lireJoueur).filter(j => j.rg && !(j.absent && t - j.vu > 45000 && !(partie && partie.ph !== 'salon' && partie.l.includes(j.id)))).sort((a, c) => a.rg - c.rg || (a.id < c.id ? -1 : 1)).slice(0, 8); for (const j of L) { const k = (N.get(j.nom) || 0) + 1; N.set(j.nom, k); if (k > 1) j.nom += ' ' + k; } return L; };
  const hote = () => !!sal && hoteId === sal.moi, actif = () => !!sal, moiJ = () => joueurs().find(j => j.moi);
  const monde = () => Circuits.fiche(partie?.circuit || J.track.id, true).monde;
  // Couleur d'un pilote : sa place dans la partie en cours, sinon dans le salon
  const couleur = id => { const m = Modes.couleur(id); if (m) return m; const L = partie && partie.ph !== 'salon' && partie.l.includes(id) ? partie.l : joueurs().map(j => j.id), i = L.indexOf(id); return COUL[(i < 0 ? 7 : i) % 8]; };
  const styles = new Map(); function style(j) { const c = couleur(j.id), cle = JSON.stringify([j.st ?? null, c, J.track.theme]), v = styles.get(j.id); if (v?.cle === cle) return v.s; const s = styleSur(j.st) || { ...(typeof Garage !== 'undefined' ? Garage.defaut?.(J.track.theme) : null), peinture: c }; styles.set(j.id, { cle, s }); return s; }
  // Le même objet sert d'une image à l'autre : le garage garde ses calculs
  const voitures = () => joueurs().filter(j => !j.absent).map(style);

  /* ---------- entrer, sortir ---------- */
  function publier(p) { try { sal?.publier(p); } catch (e) { console.warn('salon', e.message); } }
  const garder = () => { try { sal ? sessionStorage.setItem('ghostline:salon', JSON.stringify({ code: sal.code, jeton: memoire.jeton, t: Date.now() })) : sessionStorage.removeItem('ghostline:salon'); } catch { /* stockage refusé */ } };
  const souvenir = () => { try { const m = JSON.parse(sessionStorage.getItem('ghostline:salon')); return m && Date.now() - m.t < 6 * 3600e3 && Reseau.propre(m.code).length === Reseau.LONG ? m : null; } catch { return null; } };
  const adresseWeb = c => { if (!Reseau.serveur) return; try { const u = new URL(location.href); c ? u.searchParams.set('salon', c) : u.searchParams.delete('salon'); history.replaceState(null, '', u); } catch { /* sans importance */ } };
  async function entrer(code, creer) {
    if (entree) return; if (!Scores.seats.length) { J.askName(0, () => entrer(code, creer)); return; } if (sal) quitter(); const m = souvenir(), essai = entree = { creer }; memoire = !creer && m && m.code === Reseau.propre(code) ? { jeton: m.jeton } : {}; message = ''; Menu.maj();
    try {
      // un serveur qui redémarre ou un réseau qui hésite : deux autres essais avant de le dire
      let s = null; for (let k = 0; !s; k++) try { s = await Reseau.rejoindre(code, { creer, memoire }); } catch (e) { if (e.code !== 'reseau' || k > 1 || entree !== essai) throw e; await attends(900 * (k + 1)); if (entree !== essai) return; }
      if (entree !== essai) { s.quitter(); return; } installer(s, creer); } catch (e) { if (entree !== essai) return; message = e.msg || e.message || 'Le salon ne répond pas.'; J.jouer('erreur'); entree = null; if (!creer) { saisie = Reseau.propre(code); efface = e.code !== 'reseau'; } if (Menu.ecran === 'amis') Menu.maj(true); return; } entree = null;
    J.jouer('valider'); Menu.aller('amisSalon');
  }
  function installer(s, creer) {
    sal = s; rang = 0; partie = null; hoteId = ''; suivi = { n: -1, ph: '' }; phaseA = prete = enCours = premier = resolu = 0; bilanXp = null; bilanN = -1; monPing = null; vuR = new Map(); noms = {}; styles.clear(); entreA = connecteA = tourA = maintenant(); eveilA = -1e9; coupeA = moitieA = libreA = 0; sur = 0; gel = false; veiller(); const e = s.pairs().find(p => p.moi)?.etat || {}; compteurR = Array.isArray(e.re) ? ent(e.re[1], 0, 1e9, 0) : 0;
    if (creer) { rang = 1; partie = { ep: 1, n: 0, ph: 'salon', choix: J.track.id, circuit: J.track.id, k: 0, regl: { ia: 0, nb: 3, suite: 'hasard' }, l: [], joues: [], res: [], tot: [] }; } else rang = ent(e.rg, 1, 1e6, 0); // place retrouvée après une coupure
    s.surChangement(change); publier({ n: Scores.seats[0].name, ok: 0, ou: '', mv: 1, ...(rang ? { rg: rang } : {}), ...(creer ? { partie: avecPiste({ ...partie }) } : {}), b: 0 }); if (creer) hoteId = s.moi; garder(); adresseWeb(s.code); parole(); tictac();
  }
  function quitter(raison) {
    if (!sal) { entree = null; return; } const s = sal; sal = null; s.quitter(); garder(); adresseWeb(''); partie = null; hoteId = ''; prete = enCours = 0; gel = false; veiller(); attendre(''); parole(); noter(); if (raison) message = raison;
  }
  // Dans un salon, l'écran du téléphone ne s'éteint pas tout seul (là où le navigateur le permet)
  async function veiller() { try { if (!sal) { const v = veilleur; veilleur = null; await v?.release(); return; } if (document.hidden || veilleur && !veilleur.released) return; const v = await navigator.wakeLock?.request('screen'); if (sal) veilleur = v; else v?.release(); } catch { /* refusé : sans importance */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && sal) { veiller(); tictac(); } });
  function change(e) {
    if (!sal) return; if (e.fin) { const m = e.fin.msg || 'Le salon est fermé.'; quitter(m); toast('', m); if (J.race?.salon) { if (J.race.over) sortirCourse(); } else if (/^amis/.test(Menu.ecran || '')) Menu.aller('amis'); return; }
    if (e.connexion === false) { coupeA = maintenant(); toast('', J.race?.salon && !J.race.over ? 'Connexion coupée. Continue de rouler, on te reconnecte.' : 'Connexion coupée. On te ramène dans le salon.'); } if (e.connexion === true) { connecteA = maintenant(); if (coupeA) { coupeA = 0; toast('', 'Te revoilà dans le salon.'); garder(); } }
    recevoirVoitures(); recevoirRestes(); tictac();
  }
  // Course finie après la perte du salon : le menu dit ce qui s'est passé
  function sortirCourse() { J.quitter(); attendre(''); Menu.aller('amis'); }

  /* ---------- la partie : qui est l'hôte, et à quelle étape on en est ---------- */
  setInterval(() => { try { tictac(); } catch (e) { console.warn('salon', e); } }, 200);
  let dedans = false; function tictac() { if (!sal || dedans) return; dedans = true; try { etape(); } finally { dedans = false; } }
  function etape() {
    // un trou dans le temps : écran verrouillé ou page gelée. Mes nouvelles des autres sont vieilles, je ne décide de rien avant d'en avoir de fraîches
    const t = maintenant(); if (t - tourA > 2500) { eveilA = connecteA = t; } tourA = t; const L = joueurs(); if (t - battement > 2000) { battement = t; publier({ b: Math.floor(t) % 100000, st: monStyle() }); }
    if (!sal.connecte()) { rafraichir(); return; }
    // un rang de plus que les autres : l'ordre d'arrivée, sans horloge commune
    if (!rang && (L.length || t - entreA > 1500)) { rang = Math.min(1e6, Math.max(0, ...L.map(j => j.rg)) + 1); publier({ rg: rang }); return; } if (!rang) return;
    for (const j of L) noms[j.id] = j.nom; if (t - eveilA < 3500 && L.length > 1 && L.every(j => j.moi || j.absent)) { rafraichir(); return; }
    // la connexion de l'hôte vient de couper : quatre secondes pour revenir, avant de donner le salon à un autre
    const h = L.find(j => j.id === hoteId); if (!(h && h.absent && t - h.vu < 4000)) elire(L.filter(j => !j.absent), t); if (partie) { suivre(); compterPrets(L, t); if (hote()) mener(L); limite(L); } mesurer(L); rafraichir();
  }
  function elire(L, t) {
    let m = null; for (const j of L) { const p = lirePartie(j.brutPartie); if (p && (!m || p.ep > m.p.ep || p.ep === m.p.ep && (j.rg < m.j.rg || j.rg === m.j.rg && j.id < m.j.id))) m = { j, p }; }
    const avant = hoteId; if (m) { if (partie !== m.p) { partie = m.p; } hoteId = m.j.id; if (!m.j.moi && moiJ()?.brutPartie) { rang = Math.min(1e6, Math.max(...L.map(j => j.rg)) + 1); publier({ partie: null, rg: rang }); } /* un autre a pris la suite pendant notre absence */ }
    else if (L[0]?.moi && t - connecteA > (partie ? 6000 : 3000)) { /* serveur redémarré : l'hôte d'avant a le temps de revenir */ const p = partie || { ep: 0, n: 0, ph: 'salon', choix: J.track.id, circuit: J.track.id, k: 0, regl: { ia: 0, nb: 3, suite: 'hasard' }, l: [], joues: [], res: [], tot: [] }; hoteId = sal.moi; ecrire({ ...p, ep: p.ep + 1 }); }
    if (hoteId !== avant && avant && noms[hoteId]) toast('', hoteId === sal.moi ? 'Tu es maintenant l\'hôte' : `${noms[hoteId]} est maintenant l'hôte`);
  }
  // Une piste de joueur part avec la partie : les autres n'ont rien à télécharger
  function avecPiste(o) { const pi = typeof Pistes !== 'undefined' && [o.circuit, o.choix].find(Pistes.connue); return pi ? { ...o, pi: Pistes.donnee(pi) } : o; }
  function ecrire(p) { partie = { ...partie, ...p }; const brut = avecPiste({ ...partie }); if (brut.md) brut.md = Modes.ecrireMd(brut.regl.mode, brut.md, brut.l); publier({ partie: brut }); partie = lirePartie(brut) || partie; }
  // Départ au plus tard : 20 s, ou 10 s après que la moitié des pilotes est en place. Un téléphone lent ne fait pas attendre tout le monde
  function compterPrets(L, t) {
    if (partie.ph === 'charge') { const D = L.filter(j => partie.l.includes(j.id) && !j.absent), n = D.filter(j => j.pret === partie.n).length; if (n && n * 2 >= D.length) moitieA ||= t; }
    // un hôte qui ne répond plus à l'appel : un invité peut prendre la suite
    const attend = !hote() && (partie.ph === 'podium' || partie.ph === 'salon' && L.length > 1 && L.every(j => j.absent || j.id === hoteId || j.ok)); if (!attend) libreA = 0; else libreA ||= t;
  }
  const finCharge = () => Math.min(phaseA + CHARGE, moitieA ? moitieA + MOITIE : Infinity), repriseOk = () => libreA && maintenant() - libreA > 30000;
  // Chacun suit les étapes données par l'hôte
  function suivre() {
    const { n, ph } = partie; if (suivi.n === n && suivi.ph === ph) return; const avant = suivi; suivi = { n, ph }; phaseA = maintenant(); resolu = moitieA = libreA = 0; const dans = partie.l.includes(sal.moi);
    if (ph === 'charge' && n !== avant.n) { premier = 0; if (dans) preparer(n); else if (J.race) { J.quitter(); attendre(''); Menu.aller('amisSalon'); } }
    // arrivé (ou page rechargée) en pleine course : on la regarde, et on court la manche suivante
    else if (ph === 'go') { if (avant.n !== n) { premier = 0; if (dans) publier({ ab: n }); } else if (dans && prete === n) demarrer(n); if (!dans || avant.n !== n) setTimeout(() => regarder(n), 1500); }
    else if (ph === 'fin' || ph === 'podium') montrerFin(ph); else if (ph === 'salon') { publier({ ok: 0 }); if (J.race?.salon) { J.quitter(); attendre(''); } if (J.race === null && Menu.ecran !== 'garage' && avant.ph) Menu.aller('amisSalon'); }
  }
  // Un pilote qui ne finira pas : parti, abandon, ou silence de plus de `ms`
  const perdu = (id, ms = PERDU) => { const t = maintenant(), j = joueurs().find(x => x.id === id); return !j ? t - connecteA >= PERDU : j.ab === partie.n || j.absent && t - j.vu > ms; };
  // L'hôte fait avancer la partie
  function mener(L) {
    const t = maintenant(), P = partie, la = id => L.find(j => j.id === id), retour = t - connecteA < PERDU; // serveur redémarré : chacun revient à son rythme, un absent n'est pas encore perdu
    if (P.ph === 'charge') { const dedans = P.l.map(la).filter(j => j && !j.absent); if (dedans.length && dedans.every(j => j.pret === P.n) && !(retour && P.l.some(id => !la(id))) || t > finCharge()) ecrire({ ph: 'go' }); }
    else if (P.ph === 'go' && Modes.special() && P.regl.mode !== 'chat') { if (Modes.juger(ecrire)) resolu ||= t; else resolu = 0; if (resolu && t - resolu > 2600 || t - phaseA > duree() * 1000 + 15000) compter(L); }
    else if (P.ph === 'go') {
      const etats = P.l.map(id => { const j = la(id); return !j && retour ? 'court' : !j || j.ab === P.n ? 'perdu' : j.fin?.n === P.n ? 'fini' : j.absent && t - j.vu > PERDU ? 'perdu' : 'court'; }); if (!etats.includes('court')) resolu ||= t; else resolu = 0;
      const tard = premier && t - premier > RESTE + 2500 || t - phaseA > duree() * 1000 + 15000; if (resolu && t - resolu > (etats.includes('fini') ? 2600 : 600) || tard) compter(L);
    } else if (P.ph === 'fin' && t - phaseA > PAUSE) apres();
  }
  // Durée maximale d'une course, quoi qu'il arrive
  const duree = () => { const f = Circuits.fiche(partie.circuit, true); const p = J.track.id === partie.circuit && Modes.piste(partie, J.track); return f.points ? f.limite + 12 : p?.T.base ? Math.min(900, f.repere * p.T.LR / p.T.base.LR * 3 + 60) : Math.min(600, f.repere * 3 + 60); };
  // Résultat de la manche : places, points, total
  function compter(L) {
    const P = partie, R = P.l.map(id => { const j = L.find(x => x.id === id), f = j?.fin?.n === P.n ? j.fin : null; return [id, j?.nom || noms[id] || 'Pilote', f ? f.t : 0]; });
    for (const r of J.race?.salon?.n === P.n ? J.race.rivals : []) if (r.tag === 'ia') R.push([r.cle, r.name, r.entry.t]);
    R.sort((a, c) => (a[2] || 1e9) - (c[2] || 1e9)); const res = Modes.special() ? Modes.resultats(P) : R.map((x, i) => [...x, x[2] ? PTS[i] || 1 : 0]), T = new Map(P.tot.map(x => [x[0], x])); for (const [id, nom, , p] of res) T.set(id, [id, nom, (T.get(id)?.[2] || 0) + p]);
    const k = P.k + 1; ecrire({ ph: 'fin', k, res: res.map(([i, n, t, p]) => [i, n, Math.round(t * 1e4) / 1e4, p]), tot: [...T.values()].sort((a, c) => c[2] - a[2]).slice(0, 16), joues: [...P.joues, P.circuit].slice(-12), ...(k < P.regl.nb ? { circuit: prochain() } : {}) });
  }
  // Tire un circuit : jamais deux fois le même tant que la liste n'est pas finie
  function tirer(choix, joues = partie.joues) { const lettres = Modes.genres(partie.regl.mode), TOUS = Modes.circuits(partie.regl.mode, Circuits.TOUS); if (choix === '?+') return lettres[Math.floor(Math.random() * lettres.length)] + (1 + Math.floor(Math.random() * 999)); const L = TOUS.filter(id => !joues.includes(id)), T = L.length ? L : TOUS; return T[Math.floor(Math.random() * T.length)]; }
  const prochain = () => { const s = partie.regl.suite, c = partie.circuit, T = Modes.circuits(partie.regl.mode, Circuits.TOUS); if (s === 'meme' || Modes.garderCircuit(partie)) return c; if (s === 'ordre') return T[(T.indexOf(c) + 1) % T.length]; return tirer(partie.choix === '?+' ? '?+' : '?', [...partie.joues, c]); };
  const apres = () => partie.k >= partie.regl.nb || Modes.refus(partie, presents()) ? ecrire({ ph: 'podium', ...(typeof Envie !== 'undefined' && partie.k >= partie.regl.nb && partie.ph !== 'podium' ? { so: Envie.partieGagnee(partie.so || [], partie.tot) } : {}) }) : lancer(), presents = () => joueurs().filter(j => !j.absent);
  function lancer() {
    if (!hote() || !['salon', 'fin', 'podium'].includes(partie.ph)) return; const non = Modes.refus(partie, presents()); if (non) { J.jouer('erreur'); toast('', non); return; } const neuf = partie.k >= partie.regl.nb || partie.ph === 'podium', debut = neuf || !partie.k && partie.ph === 'salon', P = neuf ? { k: 0, tot: [], joues: [] } : {}, l = joueurs().filter(j => !j.absent).map(j => j.id);
    const c = debut ? partie.choix[0] === '?' ? tirer(partie.choix, neuf ? [] : partie.joues) : partie.choix : partie.circuit || tirer('?'); const regl = { ...partie.regl, nb: Modes.nbManches(partie, l.length, MANCHES) }; ecrire({ ...P, regl: debut ? regl : partie.regl, md: Modes.tirage(partie, presents(), debut), ph: 'charge', n: partie.n + 1, circuit: c, l, res: [] });
  }
  function regler(p) { if (hote() && partie.ph === 'salon') { ecrire(p); Menu.maj(); } }

  /* ---------- charger, partir, arriver ---------- */
  // Vers la manche suivante on avance : le volet part dans le sens de la route, pas en arrière
  function partirDe() { if (!J.race) return; try { Passage.volet({ ms: 420 }); } catch { /* passage sec */ } J.quitter(); }
  async function preparer(n) {
    const c = partie.circuit, valable = () => sal && partie?.n === n && ['charge', 'go'].includes(partie.ph); prete = 0; bilanXp = null; const direct = J.track.id === c && Menu.ecran === 'amisFin'; partirDe(); attendre(''); $('who').hidden = true; publier({ ok: 0, v: null, fin: null, ab: null, d: null, mt: null, ou: 'charge' });
    // circuit déjà prêt : on passe des résultats à la grille sans montrer l'écran d'attente, sauf si quelqu'un tarde
    if (direct) { gel = true; setTimeout(() => { gel = false; if (valable() && Menu.ecran === 'amisFin') Menu.aller('amisCharge'); }, 800); } else { gel = false; Menu.aller('amisCharge'); } J.jouer('valider'); if (!c) return;
    await J.charger(c); while (valable() && J.track.id !== c) { await new Promise(ok => setTimeout(ok, 100)); await J.charger(c); } if (!valable()) return; ias();
    try { const e = Scores.best(c), moi = Scores.list(c, Scores.seats[0].id)[0]; if (Scores.online) await Promise.race([Scores.need(c, [e, moi].filter(Boolean)), new Promise(ok => setTimeout(ok, 3000))]); } catch { /* sans référence, la course a lieu quand même */ }
    if (!valable()) return; prete = n; publier({ pret: n, ou: '', st: monStyle() }); if (partie.ph === 'go') demarrer(n); else Menu.maj();
  }
  // Adversaires de l'ordinateur : le pilote d'essai, réglé sur les médailles. Même calcul chez tout le monde, donc même course
  let iaCle = '', iaL = []; function ias() { const p = Modes.piste(partie, J.track)?.T, T = p?.base ? p : J.track, L = Modes.special() ? Modes.idsIa(partie).map(x => +x[2]) : [[], [1], [0, 2], [0, 1, 2]][partie.regl.ia], cle = J.track.id + L + '/' + T.LR; if (iaCle === cle) return iaL; iaCle = cle; const f = Circuits.fiche(J.track.id, true), pris = new Set(); iaL = []; for (const i of L) { let e = null; try { e = Race.fantome(T, f.medailles[['bronze', 'argent', 'or'][i]] * (T.base ? T.LR / T.base.LR : 1), pris); } catch (x) { console.warn('ia', x.message); } if (e) { pris.add(e.r); iaL.push({ cle: 'ia' + i, name: 'IA ' + IAS[i][0], color: IAS[i][1], dot: IAS[i][1], entry: { ...e, id: 'ia' + i }, tag: 'ia' }); } } return iaL; }
  const pisteLongue = () => { const T = Modes.piste(partie, J.track)?.T; return T?.base ? T : null; };
  function demarrer(n) {
    if (enCours === n || !sal) return; enCours = n; const L = joueurs(), autres = partie.l.filter(id => id !== sal.moi).map(id => { const j = L.find(x => x.id === id); return pilote(id, j, n); }), moi = moiJ();
    // l'heure de départ est celle du « go » : qui charge plus lentement part en retard, sans décaler les autres
    J.startRace({ salon: { n, t0: phaseA, piste: pisteLongue(), moi: partie.l.indexOf(sal.moi), nb: partie.l.length + partie.regl.ia, couleur: moi ? style(moi) : COUL[0], dot: couleur(sal.moi), rivaux: [...autres, ...ias().map((r, i) => ({ ...r, dot: Modes.couleur(r.cle) || r.dot, place: partie.l.length + i }))] }, vite: false, intro: false }); Modes.debut(J.race); parole();
  }
  /* Spectateur : la même course que les autres, avec une voiture à soi qui ne roule pas, n'est ni dessinée ni publiée. Elle donne seulement l'heure. */
  async function regarder(n) {
    const peut = () => sal && partie?.n === n && partie.ph === 'go' && !J.race && enCours !== n && Menu.ecran === 'amisSalon', c = partie?.circuit; if (!peut() || !c) return; publier({ ou: 'regarde' });
    await J.charger(c); while (peut() && J.track.id !== c) { await attends(100); await J.charger(c); } if (!peut()) return; const L = joueurs(), ia = ias(); if (!peut()) return; enCours = n;
    await J.startRace({ salon: { n, piste: pisteLongue(), spectateur: true, t0: maintenant(), finiA: -1e9, moi: -1, nb: partie.l.length + partie.regl.ia, couleur: COUL[0], dot: '#0000', rivaux: [...partie.l.filter(id => id !== sal.moi).map(id => pilote(id, L.find(x => x.id === id), n)), ...ia.map((r, i) => ({ ...r, dot: Modes.couleur(r.cle) || r.dot, place: partie.l.length + i }))] }, vite: true, intro: false }); Modes.debut(J.race);
    const R = J.race, h = R?.humans[0]; if (!R?.salon?.spectateur) return; h.hors = h.c.done = true; R.wait = 0; recevoirVoitures(); const t = Math.max(0, ...R.rivals.filter(o => o.reseau).flatMap(o => o.E.map(e => e.t))); avancer(R, t); parole(); J.commandes(false);
  }
  const attends = ms => new Promise(ok => setTimeout(ok, ms));
  // Met la course regardée à l'heure des autres ; les IA refont leur début de course
  function avancer(R, t) { const h = R.humans[0].c, k = Math.round((t - h.t) / Sim.DT); if (k <= 0) return; h.t += k * Sim.DT; for (const o of R.rivals) if (!o.reseau) for (let i = 0; i < k && !o.c.done; i++) o.go(o.c); R.salon.lu = maintenant(); }
  const enDirect = () => J.race?.salon && sal && partie?.n === J.race.salon.n;
  // Temps qui reste après le premier arrivé : chacun compte chez soi, depuis la nouvelle de l'arrivée. Au score, seule la durée du circuit compte.
  function limite(L) {
    if (partie.ph !== 'go') return; const t = maintenant(), f = Circuits.fiche(partie.circuit, true), fini = L.some(j => partie.l.includes(j.id) && j.fin?.n === partie.n); if (fini && !premier && !f.points && partie.regl.mode !== 'elim') premier = t; const R = J.race; if (!enDirect() || R.over) return;
    if (premier && t - premier > RESTE || t - phaseA > duree() * 1000) { for (const h of R.humans) if (!h.c.done) { h.hors = true; h.c.done = true; h.c.time = 0; } }
  }
  // Appelé par game.js quand ma course est finie (arrivée, ou temps écoulé)
  function arrivee(R) {
    if (R.salon.spectateur) return; const h = R.humans[0]; J.commandes(false); if (!sal || partie?.n !== R.salon.n) { if (!sal) setTimeout(() => J.race === R && sortirCourse(), 1800); return; }
    if (typeof Envie !== 'undefined') publier({ ms: [R.salon.n, ...Envie.mesures(h)] });
    if (Modes.arrivee(R)) { R.salon.finiA = maintenant(); tictac(); return; }
    if (h.res) publier({ fin: [R.salon.n, h.res, Math.round((h.bonus || 0) * 1e3) / 1e3, Math.round(h.c.pts || 0), Math.round(h.c.t * 1e3) / 1e3] }); else { publier({ ab: R.salon.n }); J.annoncer('Temps écoulé', 'Le premier est arrivé il y a 30 s', 'fin'); } R.salon.finiA = maintenant(); tictac();
  }
  function abandonner() { if (enDirect()) publier({ ab: partie.n }); if (sal) { const h = J.race?.humans[0]; if (h && !h.c.done) { h.hors = true; h.c.done = true; h.c.time = 0; } J.reprendre(); } else sortirCourse(); }
  function montrerFin(ph) {
    attendre(''); const R = J.race; if (ph === 'fin' && R?.salon && bilanN !== partie.n) { bilanN = partie.n; const h = R.humans[0], i = partie.res.findIndex(x => x[0] === sal.moi); bilanXp = null;
      const long = !!R.track.base; if ((h?.res || long && !R.salon.spectateur) && i >= 0) { const f = Circuits.fiche(J.track.id, true), s = partie.res[i + 1], extras = typeof Envie !== 'undefined' ? Envie.arrivee(h, { f, place: Modes.place(partie, i), sur: partie.res.length }) : []; bilanXp = Profil.course(h.id, { extras, suite: h.st.vg?.max || 0, circuit: f, t: long ? 1e9 : h.res /* tracé rallongé : ni médaille ni record */, propre: long ? h.c.hits === 0 : h.propre, drift: h.st.drift, combo: h.st.combo, vmax: h.st.vmax, tas: h.st.tas?.n || 0, tasPlein: h.st.tas?.centre || 0, tasGain: h.st.tas ? Coups.bilan(h.st).gain : 0, rivaux: partie.res.length - 1, place: Modes.place(partie, i), vol: h.st.vol, sauts: h.st.sauts, froles: h.st.froles, boue: h.st.boue, chaine: Math.round(h.st.chaine), avance: !Modes.special() && !f.points && !i && s?.[2] ? s[2] - h.res : 0, bossBattu: h.trone, record: h.recordPerso, secteurs: long ? [] : h.st.secs, pilotes: partie.l.length, temps: h.c.t }); bilanXp.record = h.recordPerso; } }
    if (Menu.ecran === 'garage' && !R) return; if (R?.salon) J.finSalon(); Menu.aller(ph === 'fin' ? 'amisFin' : 'amisPodium'); J.jouer(ph === 'podium' ? 'feuArtifice' : 'arrivee');
  }

  /* ---------- voitures des amis ---------- */
  const DRAP = { gaz: 1, frein: 2, main: 4, turbo: 8, vol: 16, fini: 32, attente: 64 };
  // Un état de voiture reçu : douze nombres bornés, ou rien
  function lireVoiture(v, n, T) {
    if (!Array.isArray(v) || v.length !== 12 || !v.every(x => typeof x === 'number' && Number.isFinite(x)) || v[0] !== n) return null; const [, t, x, y, h, vf, vl, st, f, alt, s, p] = v;
    if (t < 0 || t > 4e6 || x < T.x0 - 60 || x > T.x0 + T.W + 60 || y < T.y0 - 60 || y > T.y0 + T.H + 60 || Math.abs(h) > 1e4 || Math.abs(vf) > 140 || Math.abs(vl) > 90 || Math.abs(st) > 1.01 || !Number.isInteger(f) || f < 0 || f > 127 || alt < -2 || alt > 80 || s < -400 || s > T.LR + 1200 || p < 0 || p > 1e7) return null;
    return { t: t / 1000, x, y, h, vf: f & 64 ? 0 : vf, vl, st, f, alt, s: f & 64 ? T.S[T.N - 6] - T.L : s, p, regime: f & 64 ? borne(vf, 0, 1) : 0, reste: f & 64 ? Math.max(0, -s) : 0 };
  }
  function ecrireVoiture(R) {
    const h = R.humans[0], c = h.c, r = (v, k) => Math.round(v * k) / k, at = R.wait > 0, f = (c.gas > 0 ? 1 : 0) | (c.gas < 0 ? 2 : 0) | (c.hb ? 4 : 0) | (c.pad ? 8 : 0) | (c.air ? 16 : 0) | (c.done ? 32 : 0) | (at ? 64 : 0);
    return [R.salon.n, Math.round(c.t * 1000), r(c.x, 100), r(c.y, 100), r(c.h, 1000), at ? r(h.dep?.regime || 0, 100) : r(c.vf, 100), r(c.vl, 100), r(borne(c.st, -1, 1), 100), f, r(c.alt || 0, 100), at ? -r(R.wait, 1000) : r(c.s, 10), Math.round(at ? (h.dep?.brule || 0) * 100 : R.track.points ? c.pts : c.bonus * 1000)];
  }
  const angle = d => d - Math.round(d / 2 / Math.PI) * 2 * Math.PI, ALLER = (v, a, h) => { const co = Math.cos(a.h), si = Math.sin(a.h); return [a.vf * co - a.vl * si, a.vf * si + a.vl * co]; };
  function pilote(id, j, n) {
    const o = { cle: id, name: j?.nom || noms[id] || 'Pilote', color: j ? style(j) : couleur(id), dot: couleur(id), tag: 'ami', entry: {}, reseau: true, place: partie.l.indexOf(id), E: [], brut: null, recu: 0, te: 0, neuf: false, dx: 0, dy: 0, dh: 0, w: 0, cache: false, absent: false, fin: null };
    o.go = (c, R, moi) => { conduire(moi, c, R); Modes.effacer(moi); }; return o;
  }
  // Range l'état reçu dans l'adversaire que Race.Session a créé à partir de cette fiche
  function recevoirVoitures() {
    const R = J.race; if (!enDirect()) return; const T = R.track, t = maintenant(), P = new Map(sal.pairs().map(p => [p.id, p]));
    for (const o of R.rivals) { if (!o.reseau) continue; const p = P.get(o.cle); o.absent = !p || p.absent; if (!p) continue; const v = p.etat.v; if (v && v !== o.brut) { o.brut = v; const e = lireVoiture(v, R.salon.n, T), d = o.E[o.E.length - 1]; if (e && (!d || e.t > d.t + .004 && e.t < Math.max(R.humans[0].c.t, d.t) + 45)) { o.E.push(e); if (o.E.length > 90) o.E.shift(); o.recu = t; o.neuf = true; } else if (e && d && e.f & 64) { d.p = e.p; d.regime = e.regime; }
        if (R.salon.spectateur && e && e.t > R.humans[0].c.t + .8) avancer(R, e.t); // premières nouvelles reçues après l'ouverture
        // un « go » reçu en retard : on se cale sur le décompte le plus avancé, tant qu'il reste de quoi préparer son départ
        const reste = e && (e.f & 64 ? e.reste : -e.t); if (e && R.wait > 1 && reste < R.wait - .1) R.wait = Math.max(1, reste - .03); }
      if (!o.fin) { const j = lireJoueur(p); if (j.fin?.n === R.salon.n) o.fin = j.fin; } if (Array.isArray(p.etat.d) && p.etat.d[0] === R.salon.n) o.d = Race.qualite ? Race.qualite(p.etat.d[1]) : 0; }
  }
  // Position au temps t : courbe entre deux états reçus, ou prolongement prudent après le dernier
  function situer(o, t) {
    const E = o.E, z = E[E.length - 1]; let i = E.length - 1; while (i > 0 && E[i].t > t) i--; const a = E[i], c = E[i + 1];
    if (c && t >= a.t) { const D = c.t - a.t, u = borne((t - a.t) / D, 0, 1), [ax, ay] = ALLER(0, a), [cx, cy] = ALLER(0, c), u2 = u * u, u3 = u2 * u, m = Math.min(D, .6), h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2, L = (p, q) => p + (q - p) * u; return { x: h0 * a.x + h1 * m * ax + h2 * c.x + h3 * m * cx, y: h0 * a.y + h1 * m * ay + h2 * c.y + h3 * m * cy, h: a.h + angle(c.h - a.h) * u, vf: L(a.vf, c.vf), vl: L(a.vl, c.vl), st: L(a.st, c.st), alt: L(a.alt, c.alt), s: L(a.s, c.s), p: L(a.p, c.p), f: u < .5 ? a.f : c.f }; }
    if (t < a.t) return { ...a }; const d = Math.min(.55, t - z.t), y = E[E.length - 2], pres = y && z.t - y.t < .4, w = pres ? borne(angle(z.h - y.h) / (z.t - y.t), -2.5, 2.5) : 0, acc = pres ? borne((z.vf - y.vf) / (z.t - y.t), -32, 16) : 0, v = Math.max(Math.min(0, z.vf), z.vf + acc * d * .5), k = d > .25 ? 1 - (d - .25) : 1, hm = z.h + w * d * .5, [vx, vy] = ALLER(0, { ...z, vf: v, h: hm }); return { ...z, x: z.x + vx * d * k, y: z.y + vy * d * k, h: z.h + w * d, vf: v * 2 - z.vf, s: z.s + v * d * k };
  }
  /* Une image de plus pour la voiture d'un ami. Son horloge vise mon temps de course : à temps égal, à place égale.
     S'il est très en retard (réseau, page en arrière-plan), elle suit simplement ses dernières nouvelles. */
  const MARGE = .12; function conduire(o, c, R) {
    const D = Sim.DT, T = R.track, t = maintenant(), moi = R.humans[0].c.t; if (!o.E.length) { o.cache = o.absent; return; } const z = o.E[o.E.length - 1], age = Math.max(0, (t - o.recu) / 1000);
    // Son horloge vue d'ici : calée sur les nouvelles les plus rapides, elle avance sans à-coups même si les paquets arrivent en désordre ou par paquets. `gigue` : de combien les plus lentes tardent
    if (o.neuf) { const d = z.t - o.recu / 1000; if (o.hor === undefined || Math.abs(d - o.hor) > 1.2) { o.hor = d; o.gigue = 0; } else o.hor += (d - o.hor) * (d > o.hor ? .5 : .02); o.gigue = Math.max(o.hor - d, (o.gigue || 0) * .985); }
    const la = borne(t / 1000 + o.hor, z.t, z.t + .5), brut = Math.max(0, moi - la);
    // retard lissé ; on devine au plus 0,3 s de route, et de moins en moins si le retard est plus grand
    o.retard = o.retard === undefined || Math.abs(brut - o.retard) > 1 ? brut : o.retard + (brut - o.retard) * .04; const L = o.retard, but = Math.min(moi, la + (L < .3 ? L : .3 * Math.exp((.3 - L) * 2.5))) - borne(o.gigue + Math.min(L, .3) - MARGE, 0, .3); // réseau irrégulier : un peu moins de route à deviner
    const e = but - o.te, t0 = o.te; o.te += Math.abs(e) > 1.2 ? e : D * borne(1 + e * 2.2, .5, 1.6); o.te = Math.max(0, o.te); const p = situer(o, o.te); if (age > 5 || o.absent && age > 2.5) o.cache = !c.done; else o.cache = false;
    // un nouvel état corrige la trajectoire devinée : l'écart s'efface en douceur
    if (o.neuf) { o.neuf = false; if (o.x !== undefined) { const co = Math.cos(o.h), si = Math.sin(o.h); const dt = o.te - t0; let dx = o.x + (o.vf * co - o.vl * si) * dt - p.x, dy = o.y + (o.vf * si + o.vl * co) * dt - p.y; if (Math.hypot(dx, dy) > 16) dx = dy = 0; o.dx = dx; o.dy = dy; o.dh = borne(angle(o.h - p.h), -.6, .6); } } const q = Math.exp(-D * 9 / (1 + Math.hypot(o.dx, o.dy) * .5)); o.dx *= q; o.dy *= q; o.dh *= q;
    o.x = p.x + o.dx; o.y = p.y + o.dy; o.h = p.h + o.dh; o.vf = p.vf; o.vl = p.vl; const co = Math.cos(o.h), si = Math.sin(o.h), avantAir = c.air, avantV = c.vf, dh = angle(o.h - c.h);
    c.vz = (p.alt - (c.alt || 0)) / D; c.x = o.x; c.y = o.y; c.r += (borne(dh / D, -4, 4) - c.r) * .2; c.h += dh; c.vf = p.vf; c.vl = p.vl; c.vx = p.vf * co - p.vl * si; c.vy = p.vf * si + p.vl * co; c.st = p.st; c.alt = p.alt; c.hb = p.f & 4 ? 1 : 0; c.gas = p.f & 2 ? -1 : p.f & 1 ? 1 : 0; c.pad = !!(p.f & 8); c.air = !!(p.f & 16) && p.alt > .05; c.vol = c.air ? (c.vol || 0) + D : 0;
    c.choc = avantAir && !c.air ? Math.min(12, 2 + (o.chute || 0)) : 0; o.chute = c.air ? Math.max(0, -c.vz) : 0; c.bump = avantV - c.vf > 5 && !c.hb && c.gas >= 0 ? Math.min(14, avantV - c.vf) : 0; c.slip = c.vf > 7 ? Math.atan2(c.vl, c.vf) : 0; c.t = o.te; c.av = borne(moi - o.te, 0, 3) * Math.max(0, c.vf); /* en retard sur mon horloge : le classement compare au même temps de course */ c.tick++; c.s = p.s; c.s0 = (p.s % T.L + T.L) % T.L;
    if (T.points) { c.chaine = Math.abs(c.slip) > .14 && p.p > c.pts ? 900 : 0; c.pts = Math.max(c.pts, p.p); } else { c.combo = Math.abs(c.slip) > .12 && T.drift ? Math.min(2, (c.combo || 0) + D * .4) : 0; c.bonus = p.p / 1000; }
    const ix = Math.round(c.x - T.x0), iy = Math.round(c.y - T.y0), i = T.etages ? Sim.rang(T, c.x, c.y, Math.min(T.N - 1, Math.round(c.s0 / T.L * T.N))) : ix < 0 || iy < 0 || ix >= T.W || iy >= T.H ? -1 : T.I[iy * T.W + ix]; if (i >= 0) { c.idx = i; c.off = -(c.x - T.X[i]) * T.TY[i] + (c.y - T.Y[i]) * T.TX[i]; } if (T.tas && typeof Coups !== 'undefined' && !(p.f & 64)) Coups.ami(T, c); /* ses tas percutés, d'après son passage */ c.sol = c.air || !T.zones?.length ? null : T.zones.find(q => c.s0 >= q.s && c.s0 < q.s + q.len && Math.abs(c.off - q.off) < q.w) || null;
    if (o.fin && !c.done) { c.done = true; c.time = o.fin.t; c.bonus = o.fin.b; if (T.points) c.pts = o.fin.p; J.jouer('secteur', { mieux: false }); if (!R.over) J.annoncer(o.name, T.points ? 'a fini : ' + Format.nombre(o.fin.p) + ' points' : 'est à l\'arrivée', 'dep'); }
  }
  // Grille de départ décalée : seulement l'image. Tout le monde part du même point, l'écart fond dans la première ligne droite
  function grille(o, p, c, R) {
    const i0 = o.human ? R.salon.moi : o.place, m = Modes.placer(o, R), i = m ? m[0] : i0, k = borne(1 - Math.max(0, m ? m[1] : c.s) / 110, 0, 1); if (!(i >= 0) || !k) return p; const f = k * k * (3 - 2 * k), T = R.track, larg = Math.min(2.1, T.hw - 2.2), lat = (i % 2 ? -1 : 1) * larg * f, rec = (i * 3.6 + 1) * f, tx = T.TX[c.idx], ty = T.TY[c.idx];
    p.x -= tx * rec + ty * lat; p.y -= ty * rec - tx * lat; return p;
  }
  // Appelé à chaque pas de la course (60 fois par seconde de jeu) : publier, et animer les pneus des autres pendant le décompte
  function pas(R) {
    if (!enDirect()) return; Modes.pas(R); if (R.salon.spectateur) return; const t = maintenant(); if (R.wait > 0) for (const o of R.rivals) { if (!o.reseau || !o.dep) continue; const e = o.E[o.E.length - 1], f = e?.f & 64; o.dep.brule = f ? borne(e.p / 100, 0, 1) : 0; o.dep.regime = f ? e.regime : .12; o.dep.gaz = o.dep.brule > .05 ? 1 : 0; o.dep.chaleur = o.dep.brule; }
    if (R.parti && !R.salon.dit) { R.salon.dit = true; publier({ d: [R.salon.n, R.humans[0].d || 0] }); } if (t - publieA < 1000 / 15 - 6) return; publieA = t; publier({ v: ecrireVoiture(R) });
  }

  /* ---------- ping, réactions ---------- */
  // L'hôte renvoie le numéro de chacun ; on mesure l'aller et retour
  function mesurer(L) {
    const t = maintenant(); if (partie && partie.ph === 'go') return; if (hote()) { const r = {}; for (const j of L) if (!j.moi && j.q !== null) r[j.id] = j.q; const s = JSON.stringify(r); if (s !== mesurer.dit) { mesurer.dit = s; publier({ qr: r }); } if (monPing !== null) { monPing = null; publier({ pg: null }); } return; }
    const h = sal.pairs().find(p => p.id === hoteId), r = h?.etat.qr; if (qEnvoi && r && typeof r === 'object' && Object.prototype.hasOwnProperty.call(r, sal.moi) && r[sal.moi] === compteurQ) { const p = Math.min(9999, Math.round(t - qEnvoi)); qEnvoi = 0; mesurer.L = [...(monPing === null ? [] : mesurer.L), p].slice(-5); monPing = Math.min(...mesurer.L); publier({ pg: monPing }); mesurer.prochain = t + 2500; } if (!qEnvoi && t > (mesurer.prochain || 0) || qEnvoi && t - qEnvoi > 6000) { compteurQ = (compteurQ + 1) % 1e6; qEnvoi = t; publier({ q: compteurQ }); }
  }
  function reagir(k) { const t = maintenant(); if (!sal || !MOTS[k] || t - reactionA < 1200) return; reactionA = t; compteurR++; publier({ re: [k, compteurR] }); toast(moiJ()?.nom || '', MOTS[k], couleur(sal.moi)); J.jouer('valider'); $('amisMots').hidden = true; }
  function recevoirRestes() { if (!sal) return; for (const p of sal.pairs()) { if (p.moi) continue; const r = Array.isArray(p.etat.re) ? p.etat.re : null, k = r && ent(r[0], 0, MOTS.length - 1), n = r && ent(r[1], 0, 1e9); if (k === null || n === null) { if (!vuR.has(p.id)) vuR.set(p.id, { n: 0, t: 0 }); continue; } const v = vuR.get(p.id), t = maintenant(); if (!v) { vuR.set(p.id, { n, t: 0 }); continue; } if (n === v.n) continue; v.n = n; if (t - v.t < 900) continue; v.t = t; toast(nomSur(p.etat.n), MOTS[k], couleur(p.id)); J.jouer('survol'); } }

  /* ---------- petit affichage par-dessus la course et les menus ---------- */
  document.head.insertAdjacentHTML('beforeend', `<style>
#amisNoms{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2}#amisNoms div{position:absolute;left:0;top:0;will-change:transform;display:flex;align-items:center;gap:.35em;font:800 calc(1.02rem*var(--hud)) var(--titre);line-height:1;white-space:nowrap;color:#fff;text-shadow:0 0 .22em #000,0 0 .22em #000,0 .06em .1em #000;transition:opacity .15s}#amisNoms i{width:.32em;height:1em;background:var(--c);transform:skewX(var(--pente));box-shadow:0 0 0 .1em #07090fa0}#amisNoms small{font-size:.78em;font-weight:600;color:#ffd84a}
#amisToasts{position:fixed;left:50%;top:22%;transform:translateX(-50%);display:grid;gap:.35rem;justify-items:center;z-index:16;pointer-events:none}body[data-ecran] #amisToasts{top:5.4rem}#amisToasts p{background:var(--bande);padding:.35rem 1.2rem;transform:skewX(-6deg);border-left:.35rem solid var(--c,#fff);font-size:1.1rem;animation:amisT 3.2s both;white-space:nowrap;max-width:94vw;overflow:hidden;text-overflow:ellipsis}#amisToasts b{font-style:italic;font-weight:800;font-size:1.25rem;margin-left:.4rem}@keyframes amisT{0%{opacity:0;transform:skewX(-6deg) translateY(1rem)}7%,86%{opacity:1;transform:skewX(-6deg)}100%{opacity:0}}
#amisAttente{position:fixed;left:50%;bottom:20%;transform:translateX(-50%);z-index:3;background:var(--bande);padding:.7rem 2rem .8rem;text-align:center;pointer-events:none;clip-path:polygon(1rem 0,100% 0,calc(100% - 1rem) 100%,0 100%);max-width:92vw}#amisAttente b{display:block;font:italic 800 1.9rem/1.1 var(--titre)}#amisAttente.court{bottom:auto;top:calc(8.6rem*var(--hud));padding:.25rem 1.6rem .35rem;background:#d8281ae0}#amisAttente.court b{font-size:1.45rem}#amisAttente.court span{display:none}body[data-ecran] #amisAttente{display:none}
#amisParle{position:fixed;z-index:4;width:3.6rem;height:3.4rem;background:var(--bande);transform:skewX(var(--pente));display:grid;place-items:center;left:calc(.9rem + env(safe-area-inset-left));top:calc(11.8rem + env(safe-area-inset-top))}#amisParle svg{width:1.8rem}body[data-ecran] #amisParle{display:none}#amisMots{position:fixed;z-index:15;left:calc(5rem + env(safe-area-inset-left));top:calc(11.8rem + env(safe-area-inset-top));display:grid;gap:.3rem}#amisMots button{background:var(--bande);min-height:44px;padding:0 1.1rem;border-left:.3rem solid var(--acc)}
.amisCode{display:flex;align-items:center;gap:.8rem}.amisCode strong{font:800 3.3rem/1 var(--titre);letter-spacing:.14em;background:#f5f3ee;color:#0a0c12;padding:.1rem .1em .12rem .3em;user-select:all;-webkit-user-select:all}.amisCode .rang{flex:1;gap:.4rem;flex-direction:column}.amisCode .b{min-height:2.6rem;padding:0 1rem}.amisCode .b b{font-size:1.1rem}
.amisL{display:grid;gap:.28rem}.amisL li{display:grid;grid-template-columns:.45rem 2.6rem minmax(0,1fr) auto auto;gap:.7rem;align-items:center;min-height:2.9rem;padding:0 .8rem 0 0;background:var(--creux)}.amisL li>i{align-self:stretch;background:var(--c)}.amisL li.moi{background:#2f3648}.amisL li.loin{opacity:.5}.amisL .ca{width:2.6rem;height:1.5rem}.amisL b{font:800 1.3rem/1 var(--titre);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.amisL b small{font:450 .85rem Saira,sans-serif;color:var(--mu);margin-left:.5rem}.amisL .ho{font:600 .95rem/1 var(--titre);background:#ffd84a;color:#14120f;padding:.18rem .45rem;margin-left:.5rem;font-style:normal}.amisL em{font:600 1.05rem var(--titre);color:var(--mu);white-space:nowrap}.amisL em.oui{color:var(--bien)}.amisL u{text-decoration:none;font-size:.85rem;color:var(--mu);min-width:3.4rem;text-align:right;font-variant-numeric:tabular-nums}.amisL .libre{opacity:.4;min-height:1.9rem;grid-template-columns:.45rem 1fr;color:var(--mu)}
.amisMots{display:flex;flex-wrap:wrap;gap:.3rem}.amisMots button{flex:1 1 auto;text-align:center;background:var(--creux);min-height:2.3rem;padding:0 .6rem;font-size:1.02rem}.amisP .long b{font-size:1.75rem!important}.amisCol .rang .b>span{justify-content:center}.amisCol .rang .b{padding:0 .8rem}.amisMots button:hover{background:#2f3648}
.amisA,.amisB{display:grid;gap:.55rem;align-content:start;min-width:0}.amisCirc{display:grid;grid-template-columns:6.4rem minmax(0,1fr);gap:.9rem;align-items:center;background:var(--creux);padding:.6rem .9rem;border-left:.35rem solid var(--acc)}.amisCirc .trace{height:4.6rem}.amisCirc b{font:italic 800 1.6rem/1 var(--titre);display:block}.amisCirc small{color:var(--mu)}.amisCirc .q{font:italic 800 4rem/1 var(--titre);text-align:center;color:var(--acc)}
.amisCases{display:flex;gap:.6rem}.amisCases i{flex:1;max-width:4.6rem;height:5rem;display:grid;place-items:center;font:800 3.4rem/1 var(--titre);background:var(--creux);border-bottom:.3rem solid #ffffff50}.amisCases i.la{border-color:var(--acc)}.amisCases i.plein{background:#f5f3ee;color:#0a0c12;border-color:var(--acc)}.amisGrille{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem}.amisGrille button{background:var(--creux);min-height:3.1rem;text-align:center;font-size:1.6rem;font-weight:800}.amisGrille button:hover{background:#2f3648}.amisGrille .long{grid-column:span 2;font-size:1.1rem}.amisErr{color:#ff9a8f;font-weight:600}
#ecran .amisCol .b.fort{min-height:4rem}[data-dev=clavier] :is(.amisGrille,.amisMots) button:focus,[data-dev=manette] :is(.amisGrille,.amisMots) button:focus{outline:.2rem solid #fff;outline-offset:.1rem}
.amisTab li{grid-template-columns:1.6rem .4rem minmax(0,1fr) auto 3rem 3rem!important}.amisTab u{text-decoration:none;font:600 1.1rem var(--titre);color:var(--mu);font-variant-numeric:tabular-nums}.amisTab .moi u{color:inherit}.amisTab b{grid-column:6!important;text-align:right}.amisTab .plus{text-align:right}
body[data-ecran^="amis"] .ann{display:none}.amisPod{position:absolute;left:3rem;bottom:4rem;display:flex;align-items:flex-end;gap:.7rem}.amisPod div{width:11.5rem;text-align:center;display:grid;justify-items:center;gap:.3rem}.amisPod .coupe{width:6rem;height:6rem;animation:pose .5s cubic-bezier(.2,1.4,.4,1) backwards;animation-delay:var(--d)}.amisPod b{font:italic 800 1.8rem/1 var(--titre);text-shadow:0 .1rem .6rem #000;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 .2rem}.amisPod span{width:100%;height:var(--h);background:var(--c);color:#0a0c12;font:italic 800 3.4rem/1 var(--titre);padding-top:.6rem;transform-origin:50% 100%;animation:amisM .5s backwards;animation-delay:var(--d)}.amisPod small{font:800 1.2rem var(--titre);display:block}@keyframes amisM{from{transform:scaleY(0)}}
.amisProch{display:flex;align-items:center;gap:.8rem;background:var(--creux);padding:.4rem .8rem;border-left:.35rem solid var(--acc)}.amisProch .trace{width:5rem;height:3rem;flex:none}.amisProch small{display:block;color:var(--mu)}.amisProch b{font-size:1.25rem}
@media(max-width:760px) and (min-height:481px){#ecran.e-amisSalon>.g{margin-top:26vh}#ecran.e-amis>.g{margin-top:22vh}#ecran.e-amisCharge>.g,#ecran.e-amisFin>.g{margin-top:24vh}#ecran.e-amisPodium{display:flex;flex-direction:column}#ecran>.amisPod{position:relative;left:auto;bottom:auto;margin:16vh .8rem 0;gap:.3rem}.amisPod div{flex:1;width:auto}.amisPod b{font-size:1.2rem}.amisPod .coupe{width:3.6rem;height:3.6rem}.amisCode strong{font-size:3rem}.amisGrille button{min-height:46px}.pret.amisP p{display:none}#amisParle{top:calc(14.6rem + env(safe-area-inset-top))}#amisMots{top:calc(14.6rem + env(safe-area-inset-top))}}
@media(max-height:480px){.amisCode strong{font-size:2.6rem}.amisCases i{height:3.4rem;font-size:2.4rem}.amisCases{gap:.4rem}.amisGrille{grid-template-columns:repeat(11,minmax(0,1fr))}.amisGrille button{min-height:44px}#ecran:is(.e-amis,.e-amisFin)>.col{max-width:none;width:calc(100vw - 3.2rem)}#ecran:is(.e-amis,.e-amisFin)>.col:has(.amisB){display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:1.2rem;padding-right:3.4rem;align-content:start}#ecran.e-amisFin>.col:has(.amisB){grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}#ecran:is(.e-amis,.e-amisFin) h1{font-size:1.8rem}.e-amis .amisB h2,.e-amis .amisErr~.mot{display:none}#ecran .e-amis .amisGrille,#ecran.e-amis .amisGrille{grid-template-columns:repeat(8,minmax(0,1fr));gap:.25rem}#ecran.e-amis .amisCases i{height:2.8rem;font-size:2rem}#ecran.e-amisSalon>.d.regle{gap:.2rem}#ecran.e-amisSalon>.d.regle>:is(h2,.amisCirc){display:none}#ecran.e-amisSalon .d .rang .b{white-space:nowrap;font-size:.95rem;min-width:0}#ecran.e-amisPodium>.d{gap:.4rem;overflow:hidden;bottom:.8rem}#ecran.e-amisPodium>.d>*{flex:none}#ecran.e-amisPodium>.d>h1,#ecran.e-amisPodium>.d>h1+.mot{display:none}#ecran.e-amisPodium>.d>.amisTab{flex:0 1 auto;min-height:3rem;overflow:auto}#ecran.e-amisPodium .amisMots{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#ecran.e-amisPodium .amisMots button{flex:none;white-space:nowrap}#ecran.e-amis>.col.d{display:none}#ecran:is(.e-amisSalon)>:is(.g,.d){bottom:5.4rem;max-height:none;overflow:auto}#ecran.e-amisSalon>.g{display:flex;flex-direction:column;overflow:hidden}#ecran.e-amisSalon>.g>*{flex:none}#ecran.e-amisSalon>.g>.amisL{flex:1 1 0;min-height:2.6rem;overflow:auto;align-content:start}#ecran.e-amisSalon .amisL li{min-height:2.35rem}#ecran.e-amisSalon .amisMots{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#ecran.e-amisSalon .amisMots button{flex:none;white-space:nowrap}#ecran.e-amisSalon .amisCirc{padding:.3rem .7rem}#ecran.e-amisSalon .amisCirc .trace{height:3.2rem}#ecran.e-amisSalon .rang .b{padding:0 .4rem}.amisL .libre{display:none}body[data-ecran^="amis"] #aide{display:none}.amisPod{bottom:1rem;left:1.4rem;gap:.4rem}.amisPod div{width:min(8.6rem,calc((100vw - 26rem)/3))}.amisPod b{font-size:1.35rem}.amisPod .coupe{width:3.6rem;height:3.6rem}.amisPod span{height:max(5.2rem,calc(var(--h)*.55));font-size:2.2rem}#amisAttente{bottom:24%}#amisAttente.court{top:7rem}}
@media(max-height:480px) and (max-width:760px){.e-amis .amisA .b small,.e-amis .amisA .b span+span{display:none}}
#amisVue{position:fixed;left:50%;top:calc(.8rem + env(safe-area-inset-top));transform:translateX(-50%);z-index:4;display:flex;align-items:stretch;background:var(--bande);border-bottom:.3rem solid var(--c,#fff);max-width:94vw}#amisVue[hidden],body[data-ecran] #amisVue,#amisVue button[hidden]{display:none}#amisVue p{padding:.4rem 1.4rem .5rem;text-align:center;overflow:hidden}#amisVue span{color:var(--mu)}#amisVue b{font:italic 800 1.6rem/1.1 var(--titre)}#amisVue small{display:block;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#amisVue button{min-width:52px;min-height:48px;font:800 2.2rem/1 var(--titre);text-align:center;padding:0}#amisVue button:hover{background:#2f3648}.amisVoit #vhs,.amisCourse #bRefaire{visibility:hidden}.amisVoit #amisAttente:not(.court){bottom:auto;top:calc(5.6rem + env(safe-area-inset-top));padding:.25rem 1.6rem .35rem}.amisVoit #amisAttente:not(.court) b{font-size:1.25rem}
.tactile .amisMots button,.tactile .amisCode .b{min-height:44px}
</style>`);
  document.body.insertAdjacentHTML('beforeend', `<div id="amisNoms"></div><div id="amisAttente" hidden role="status"></div><div id="amisVue" hidden><button data-v="-1" aria-label="Pilote précédent">‹</button><p><span>Tu regardes</span> <b></b><small></small></p><button data-v="1" aria-label="Pilote suivant">›</button></div><button id="amisParle" hidden aria-label="Réagir"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4H21V16H11L6 21V16H3Z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M7 10H17" stroke="currentColor" stroke-width="2.4"/></svg></button><div id="amisMots" hidden>${MOTS.map((m, i) => `<button data-m="${i}">${m}</button>`).join('')}</div><div id="amisToasts" role="status"></div>`);
  $('amisVue').onclick = e => { const v = e.target.closest('button'); if (v) voisin(+v.dataset.v); }; $('amisParle').onclick = () => { $('amisMots').hidden = !$('amisMots').hidden; }; $('amisMots').onclick = e => { const m = e.target.closest('button'); if (m) reagir(+m.dataset.m); };
  function toast(qui, texte, c) { const p = document.createElement('p'); if (c) p.style.setProperty('--c', c); if (qui) { p.append(qui + ' '); const s = document.createElement('b'); s.textContent = texte; p.append(s); } else p.textContent = texte; const T = $('amisToasts'); T.append(p); while (T.children.length > 3) T.firstChild.remove(); setTimeout(() => p.remove(), 3200); }
  function parole() { $('amisParle').hidden = !(sal && J?.race?.salon && J.tactile()); if (!sal || !J?.race?.salon) $('amisMots').hidden = true; }
  let texteAttente = ''; function attendre(t, court) { const cle = t + !!court; if (cle === texteAttente) return; texteAttente = cle; const A = $('amisAttente'); A.hidden = !t; A.classList.toggle('court', !!court); A.innerHTML = t; }
  addEventListener('keydown', e => { if (!sal || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.matches?.('input')) return; const k = e.code.match(/^Digit([1-5])$/); if (k && (J.race?.salon || /^amis/.test(Menu.ecran || ''))) reagir(+k[1] - 1); if (!Menu.ecran && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) voisin(e.code === 'ArrowLeft' ? -1 : 1); });

  /* Noms au-dessus des voitures : du texte de la page, toujours net. L'oeil de la vue est pris au vol pendant le dessin de la scène. */
  let oeil = null, sonde = null; const etiq = new Map();
  function poserSonde(sc) { if (sonde?.parent === sc) return; sonde = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); sonde.frustumCulled = false; sonde.name = 'salon'; sonde.onBeforeRender = (r, s, cam) => { if (cam.isPerspectiveCamera && Math.abs(cam.aspect - innerWidth / innerHeight) < .02) oeil = cam; }; sc.add(sonde); } // les reflets ont un autre format d'image
  function noter() { for (const e of etiq.values()) e.remove(); etiq.clear(); }
  function image(world) {
    const R = J?.race; Modes.image(world); montrerVue(R); if (!R?.salon || !['course', 'pause'].includes(J.phase)) { if (etiq.size) noter(); if (!$('amisAttente').hidden) attendre(''); return; } if (world.scene) poserSonde(world.scene); decompte(R);
    if (!oeil || J.phase === 'pause') { if (J.phase === 'pause') for (const e of etiq.values()) e.style.opacity = 0; return; } const V = image.v ||= new THREE.Vector3(), W = innerWidth, Hh = innerHeight, pris = [], L = [];
    for (const o of R.rivals) { const p = o.aff; if (!p || !o.reseau) continue; const z = (Sim.zAt(R.track, p.x, p.y, o.c?.idx) || 0) + (p.alt || 0); V.set(p.x, z + 1.75, -p.y); const d = V.distanceTo(oeil.position); V.project(oeil); L.push({ o, d, x: (V.x + 1) / 2 * W, y: (1 - V.y) / 2 * Hh, vu: V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.1 && d < 420 && !(o.cache && !o.absent) }); }
    for (const q of L.sort((a, c) => a.d - c.d)) {
      let e = etiq.get(q.o); if (!e) { e = document.createElement('div'); e.style.setProperty('--c', q.o.dot); e.append(document.createElement('i'), document.createElement('span'), document.createElement('small')); e.children[1].textContent = q.o.name; $('amisNoms').append(e); etiq.set(q.o, e); }
      if (!q.vu || q.d < 4.5) { e.style.opacity = 0; continue; } const k = borne(1.18 - q.d / 170, .72, 1.1), l = e.offsetWidth * k, h = e.offsetHeight * k; let y = q.y - h - borne(30 / q.d * 8, 4, 40) * .4; for (let n = 0; n < 8; n++) { const u = pris.find(r => Math.abs(r.x - q.x) < (r.l + l) / 2 && Math.abs(r.y - y) < (r.h + h) / 2); if (!u) break; y = u.y - (u.h + h) / 2 - 2; } pris.push({ x: q.x, y, l, h });
      e.style.transform = `translate(${q.x.toFixed(1)}px,${y.toFixed(1)}px) scale(${k.toFixed(3)}) translateX(-50%)`; e.style.transformOrigin = '0 0'; e.style.opacity = q.o.absent ? .5 : borne(1.25 - q.d / 420, .55, .95); const t = q.o.absent ? 'connexion perdue' : Modes.etiquette(q.o) || (q.o.c.done ? 'arrivé' : ''); if (e.children[2].textContent !== t) e.children[2].textContent = t;
    }
  }
  // Temps qui reste après le premier arrivé, et l'attente des derniers quand on a fini
  function decompte(R) {
    if (!sal) { attendre(R.over ? '<b>Salon perdu</b>' : ''); return; } if (coupeA && maintenant() - coupeA > 1500) return attendre('<b>Reconnexion…</b>', true); if (partie?.n !== R.salon.n || partie.ph !== 'go') return attendre(''); if (R.salon.spectateur) return attendre(''); const reste = premier ? Math.max(0, Math.ceil((RESTE - (maintenant() - premier)) / 1000)) : null, h = R.humans[0];
    if (!h.c.done) return attendre(reste !== null ? `<b>Plus que ${reste} s</b>` : '', true); if (maintenant() - (R.salon.finiA || 0) < 2300) return attendre(''); const m = Modes.attente(R); if (m) return attendre(R.salon.regarde ? '' : m); const L = R.rivals.filter(o => o.reseau && !o.c.done && !o.absent).map(o => esc(o.name)), i = R.order(h).indexOf(h) + 1;
    attendre(`<b>${h.res ? `${i}${i > 1 ? 'e' : 'er'} pour le moment` : 'Pas classé'}</b><span>${L.length ? `En course : ${L.join(', ')}${reste !== null ? `. Encore ${reste} s` : ''}` : 'Calcul des résultats'}</span>`);
  }
  /* Une fois arrivé, ou entré en pleine course, on regarde ceux qui courent encore. Flèches, gâchettes hautes ou boutons : pilote suivant.
     Le spectateur reste sur le dernier pilote regardé quand plus personne ne court. */
  const visibles = R => R.rivals.filter(o => (o.reseau || o.tag === 'ia') && !o.c.done && !o.cache && o.aff && Modes.visible(o));
  function spectacle(R) {
    const m = sal ? Modes.regard(R) : undefined; if (m !== undefined) return m; // relais : l'équipier qui arrive
    if (!R.over || !sal || maintenant() - (R.salon.finiA || 1e12) < 3200) return null; const S = R.salon, L = visibles(R); if (S.vu && L.includes(S.vu)) return S.vu; if (S.vu && S.spectateur && maintenant() - (S.finVu ||= maintenant()) < 2500) return S.vu; S.finVu = 0;
    return S.vu = Modes.equipier(R, L) || R.order().find(o => L.includes(o) && o.reseau) || (S.spectateur ? S.vu || R.rivals.find(o => o.aff && !o.cache) || null : null);
  }
  function voisin(d) { const R = J.race; if (!R?.salon?.vu || $('amisVue').hidden) return false; const L = R.rivals.filter(o => visibles(R).includes(o) || o === R.salon.vu), i = L.indexOf(R.salon.vu); if (L.length > 1) { R.salon.vu = L[(i + d + L.length) % L.length]; J.jouer('survol'); } return true; }
  let vueTxt = null; function montrerVue(R) {
    const o = R?.salon && J.phase === 'course' ? R.salon.regarde : null, A = $('amisVue'); document.body.classList.toggle('amisVoit', !!o); document.body.classList.toggle('amisCourse', !!R?.salon); A.hidden = !o; if (!o) { vueTxt = null; return; } const C = R.order(o).filter(x => !x.hors), i = C.indexOf(o) + 1, reste = premier && partie?.ph === 'go' ? Math.max(0, Math.ceil((RESTE - (maintenant() - premier)) / 1000)) : null;
    const t = [o.name, `${o.c.done ? Modes.etiquette(o) || 'arrivé' : `${i}${i > 1 ? 'e' : 'er'} sur ${C.length}`}${R.salon.spectateur ? ', tu cours la manche suivante' : ''}${reste !== null && R.salon.spectateur ? `, encore ${reste} s` : ''}`]; if (t.join() === vueTxt) return; vueTxt = t.join(); A.style.setProperty('--c', o.dot); A.querySelector('b').textContent = t[0]; A.querySelector('small').textContent = t[1]; for (const b of A.querySelectorAll('button')) b.hidden = visibles(R).length < 2;
  }
  // Celui que la caméra entoure pendant les résultats
  const vainqueur = R => { const id = partie?.res[0]?.[0]; return R.all.find(o => o.human ? id === sal?.moi && !R.salon.spectateur : o.cle === id) || R.order().find(o => !o.hors) || R.all[0]; };

  /* ---------- écrans ---------- */
  let saisie = '', dispo = null, dernierHtml = '', dernierA = 0, copie = 0;
  const adresse = () => `${location.origin}${location.pathname}?salon=${sal.code}`, nomC = c => c === '?' ? 'Au hasard' : c === '?+' ? 'Au hasard, tracé inédit' : Circuits.fiche(c, c === J.track.id).nom;
  const monStyle = () => { const id = Scores.seats[0]?.id; if (!id) return null; return Profil.lire(id).style[monde()] ? styleSur(Profil.style(id, monde())) : null; };
  // N'écrit la page que si quelque chose a changé
  function rafraichir() { const e = Menu.ecran; if (!/^amis/.test(e || '') || !U || gel) return; const t = maintenant(); if (t - dernierA < 180) return; const h = U.ecrans[e].html(); if (h === dernierHtml) return; dernierHtml = h; dernierA = t; Menu.maj(); }
  const auto2 = st => { const a = st?.peinture || '#888', c = st?.accent || '#111'; return `<svg class="ca" viewBox="0 0 52 30" aria-hidden="true"><path d="M2 21L6 13L17 11L23 4H37L45 12L50 15V22H2Z" fill="${esc(a)}"/><path d="M24 6H35L41 12H20Z" fill="#0b0e15"/><path d="M3 17H50V19H3Z" fill="${esc(c)}"/><circle cx="13" cy="22" r="5.500" fill="#07090f"/><circle cx="40" cy="22" r="5.500" fill="#07090f"/><circle cx="13" cy="22" r="2.500" fill="#cfd4da"/><circle cx="40" cy="22" r="2.500" fill="#cfd4da"/></svg>`; };
  function ligneJ(j, charge) { const e = charge ? partie.l.includes(j.id) ? j.pret === partie.n ? ['En place', 1] : ['Charge le circuit', 0] : ['Regarde', 0] : partie?.ph === 'go' && !j.absent && (j.ou === 'regarde' || !partie.l.includes(j.id) || j.ab === partie.n) ? ['Regarde', 0] : partie?.ph === 'go' && partie.l.includes(j.id) ? [j.fin?.n === partie.n ? 'Arrivé' : 'En course', 1] : j.id === hoteId ? ['', 1] : j.ok ? ['Prêt', 1] : j.ou === 'garage' ? ['Au garage', 0] : ['Pas prêt', 0]; return `<li class="${j.moi ? 'moi' : ''} ${j.absent ? 'loin' : ''}" style="--c:${couleur(j.id)}"><i></i>${auto2(style(j))}<b>${esc(j.nom)}${j.id === hoteId ? '<span class="ho">Hôte</span>' : ''}${equipeHtml(j)}${j.moi ? '<small>toi</small>' : ''}</b><em class="${e[1] && !j.absent ? 'oui' : ''}">${j.absent ? 'Connexion perdue' : e[0]}</em><u>${!j.moi && j.id === hoteId || j.pg === null ? '' : j.pg + ' ms'}</u></li>`; }
  // Au relais, l'équipe de chacun s'affiche dès le salon
  function equipeHtml(j) { if (partie?.regl.mode !== 'relais') return ''; const e = (partie.ph === 'salon' ? Modes.partager(joueurs().filter(x => !x.absent)) : partie.md?.e || []).findIndex(E => E.includes(j.id)); return e < 0 ? '' : `<span class="modeEq" style="--e:${Modes.EQUIPES[e][1]}">${Modes.EQUIPES[e][0]}</span>`; }
  const motsHtml = () => `<div class="amisMots" data-defile>${MOTS.map((m, i) => `<button data-a="amis:mot${i}" data-k="amis:mot${i}">${m}</button>`).join('')}</div>`;
  const ligneC = c => { if (c[0] === '?') return `<div class="amisCirc"><span class="q">?</span><span><b>${nomC(c)}</b><small>${c === '?' ? 'Tiré au départ parmi tous les circuits' : 'Un circuit que personne n\'a jamais vu'}</small></span></div>`; const f = Circuits.fiche(c, c === J.track.id); return `<div class="amisCirc" data-m="${f.monde}">${U.trace(f)}<span><b>${esc(f.nom)}</b><small>${[Circuits.monde(f.monde).nom, ...f.etiquettes.slice(0, 2), f.type, U.longueur(f)].join(', ')}</small></span></div>`; };
  const cadreG = w => () => U.deux() ? [-w * U.rem(), 0] : [0, innerHeight * .34];

  const ECRANS = {
    amis: {
      nom: 'Jouer avec des amis', plateau: 'vitrine', parent: 'accueil', cadre: cadreG(30), get titre() { return null; },
      entre(a) { saisie = Reseau.propre(a.code || ''); efface = false; if (sal) quitter(); dispo = Reseau.serveur ? true : dispo; if (dispo === null) Reseau.possible().then(v => { dispo = v; Menu.ecran === 'amis' && Menu.maj(); }); if (saisie.length === Reseau.LONG && a.code) setTimeout(() => Menu.ecran === 'amis' && entrer(saisie), 0); },
      html() {
        const m = souvenir(), n = saisie.length, cases = Array.from({ length: Reseau.LONG }, (_, i) => `<i class="${i < n ? 'plein' : i === n ? 'la' : ''}">${saisie[i] || ''}</i>`).join('');
        if (dispo === false) return `<section class="col g large amisCol" data-defile><h1>Jouer avec des amis</h1><p class="mot">${Reseau.SANS}</p>${b('Jouer à plusieurs sur cet écran', 'va:multi', { c: 'fort', d: 1 })}${typeof Chasse !== 'undefined' ? Chasse.bouton() : ''}</section>`;
        if (entree) return `<section class="col g large amisCol" data-defile><h1>${entree.creer ? 'Création du salon' : 'Entrée dans le salon'}</h1><p class="mot">Un instant…</p>${b('Annuler', 'amis:annuler', { d: 1 })}</section>`;
        return `<section class="col g large amisCol" data-defile><div class="amisA"><h1>Jouer avec des amis</h1><p class="mot">De 2 à 8 pilotes, chacun sur son écran, en direct. Téléphone et ordinateur jouent ensemble.</p>${message ? `<p class="amisErr" role="alert">${esc(message)}</p>` : ''}${m && !saisie ? b('Revenir dans le salon ' + m.code, 'amis:revenir') : ''}${b('Créer un salon', 'amis:creer', { c: 'fort', d: n ? 0 : 1, s: 'Tu reçois un code à donner' })}${typeof Chasse !== 'undefined' ? Chasse.bouton() : ''}</div>
        <div class="amisB"><h2>Rejoindre <small>tape le code de ton ami</small></h2><div class="amisCases" aria-label="Code : ${saisie || 'vide'}" role="status">${cases}</div><div class="amisGrille">${[...Reseau.LETTRES].map(l => `<button data-a="amis:lettre${l}" data-k="amis:lettre${l}">${l}</button>`).join('')}<button class="long" data-a="amis:efface" data-k="amis:efface">Effacer</button>${navigator.clipboard?.readText ? '<button class="long" data-a="amis:coller" data-k="amis:coller">Coller</button>' : ''}</div>${b('Rejoindre', 'amis:rejoindre', { c: n === Reseau.LONG ? 'fort' : '', off: n < Reseau.LONG, d: n === Reseau.LONG ? 1 : 0 })}</div></section>`;
      },
      // au clavier, les lettres vont dans les cases ; Entrée valide un code complet
      touche(e) { if (entree || dispo === false || e.ctrlKey || e.metaKey) return false; if (e.key === 'Backspace') { AGIR.efface(); return true; } if (/^[a-z0-9]$/i.test(e.key)) { lettre(e.key); return true; } if (e.key === 'Enter' && saisie.length === Reseau.LONG && /^amis:lettre/.test(document.activeElement?.dataset.k || '')) { AGIR.rejoindre(); return true; } return false; },
    },
    amisSalon: {
      nom: 'Salon', plateau: 'amis', parent: 'amis', cadre: () => U.deux() ? [-1 * U.rem(), 0] : [0, innerHeight * .36], titre: () => sal ? 'Salon ' + sal.code : 'Salon',
      entre() { publier({ ou: '' }); sur = 0; if (!sal) setTimeout(() => Menu.aller('amis')); },
      html() {
        if (!sal) return ''; const L = joueurs(), P = partie, h = hote(), c = P?.choix || '?', moi = L.find(j => j.moi), course = P && P.ph !== 'salon', presents = L.filter(j => !j.absent), attend = presents.filter(j => j.id !== hoteId && !j.ok).length, milieu = P && P.k > 0 && P.k < P.regl.nb, L2 = ['?', '?+', ...Circuits.TOUS]; if (!P || !moi) return `<section class="col g" data-defile><h1>Salon ${sal.code}</h1><p class="mot">Connexion aux autres pilotes…</p></section>`;
        return `<section class="col g amisCol" data-defile><div class="amisCode"><strong>${sal.code}</strong><div class="rang">${b(maintenant() - copie < 1600 ? 'Copié' : Reseau.serveur ? 'Copier le lien' : 'Copier le code', 'amis:copier')}${navigator.share ? b('Partager', 'amis:partager') : ''}</div></div><h2>Pilotes <small>${L.length} sur 8${sal.connecte() ? '' : ', connexion coupée'}</small></h2><ol class="amisL" data-defile>${L.map(j => ligneJ(j)).join('')}${L.length < 2 ? '<li class="libre"><i></i><span>Donne le code à un ami : il apparaîtra ici.</span></li>' : ''}</ol>${motsHtml()}</section>
        <section class="col d amisCol${h && !course && !milieu ? ' regle' : ''}" data-defile><h2>La partie ${h ? '' : `<small>réglée par ${esc(noms[hoteId] || 'l\'hôte')}</small>`}</h2>${ligneC(milieu ? P.circuit : c)}${h && !course ? `${milieu ? '' : cyc('Mode', Modes.NOMS[P.regl.mode], 'amis:mode')}${milieu ? '' : cyc('Circuit', nomC(c), 'amis:circuit')}${cyc('Manches', milieu ? `${P.k} courue${P.k > 1 ? 's' : ''} sur ${P.regl.nb}` : P.regl.nb, 'amis:manches')}${P.regl.nb > 1 ? cyc('Circuits suivants', SUITES[P.regl.suite], 'amis:suite') : ''}${['chat', 'relais'].includes(P.regl.mode) ? '' : cyc('IA en plus', P.regl.ia || 'Aucune', 'amis:ia')}` : `<p class="puces">${P.regl.mode === 'course' ? '' : `<span class="et">${Modes.NOMS[P.regl.mode]}</span>`}<span>${J.pluriel(P.regl.nb, 'manche')}</span>${P.regl.nb > 1 ? `<span>Ensuite : ${SUITES[P.regl.suite].toLowerCase()}</span>` : ''}${['chat', 'relais'].includes(P.regl.mode) ? '' : `<span>${P.regl.ia ? `${P.regl.ia} IA en plus` : 'Sans IA'}</span>`}</p>`}${P.regl.mode === 'course' ? '' : `<p class="mot">${Modes.MOTS[P.regl.mode]}</p>`}${!course && P.regl.mode === 'relais' ? cyc('Mon équipe', moi.eq === null ? 'Peu importe' : Modes.EQUIPES[moi.eq][0], 'amis:equipe') : ''}${milieu ? tableau(P.tot.map(x => [x[0], x[1], null, 0, x[2]])) : ''}<div class="rang">${h && !course && !milieu ? b('Tous les circuits', 'amis:circuits', { c: 'fin' }) + (typeof Editeur !== 'undefined' ? b('Mes pistes', 'amis:pistes', { c: 'fin' }) : '') : ''}${b('Ma voiture', 'amis:garage', { c: 'fin' })}${b(maintenant() - sur < 3000 ? 'Appuie encore' : 'Quitter le salon', 'amis:sortir', { c: 'fin' })}</div>${!h && !course && repriseOk() ? b('Devenir l\'hôte', 'amis:hote', { c: 'fin' }) : ''}</section>
        <section class="pret amisP"><p><b>${course ? 'Course en cours' : milieu ? `Manche ${P.k + 1} sur ${P.regl.nb}` : ''}</b><span>${course ? 'Tu cours la manche suivante' : h && attend ? `${J.pluriel(attend, 'pilote')} pas encore ${attend > 1 ? 'prêts' : 'prêt'}` : ''}</span></p>${course ? P.ph === 'go' ? b('Regarder la course', 'amis:regarder', { c: 'fort enorme long', d: 1 }) : '' : h ? b(attend ? 'Partir sans attendre' : 'Lancer', 'amis:lancer', { c: 'fort enorme' + (attend ? ' long' : ''), d: 1, s: presents.length < 2 && !P.regl.ia ? 'Tu es seul pour le moment' : `${J.pluriel(presents.length, 'pilote')} sur la grille` }) : b(moi.ok ? 'Prêt' : 'Je suis prêt', 'amis:ok', { c: 'fort enorme', d: 1, on: moi.ok, s: moi.ok ? 'L\'hôte lance la course' : '' })}</section>`;
      },
      retour() { AGIR.sortir(); },
    },
    amisCharge: { nom: 'Salon', plateau: 'amis', fil: false, cadre: cadreG(24), retour() {}, html() { if (!partie) return ''; const L = joueurs(), P = partie; return `<section class="col g amisCol" data-defile><p class="sur">Manche ${P.k + 1} sur ${P.regl.nb}</p><h1>${P.circuit ? esc(nomC(P.circuit)) : ''}</h1><p class="mot">${Modes.consigne(P) ? esc(Modes.consigne(P)) : P.circuit ? esc(Circuits.fiche(P.circuit, true).objectif || 'Le premier à l\'arrivée gagne.') : ''}</p><ol class="amisL">${L.map(j => ligneJ(j, true)).join('')}</ol><p class="mot fin">${moitieA && L.some(j => P.l.includes(j.id) && !j.absent && j.pret !== P.n) ? `Départ dans ${Math.max(0, Math.ceil((finCharge() - maintenant()) / 1000))} s au plus tard` : 'Le départ est donné quand tout le monde est en place.'}</p></section>`; } },
    amisFin: {
      nom: 'Résultats', plateau: 'amis', fil: false, cadre: cadreG(26), retour() { sur = maintenant(); Menu.maj(); },
      html() {
        if (!partie || !sal) return ''; const P = partie, f = Circuits.fiche(P.joues[P.joues.length - 1] || J.track.id, true), i = P.res.findIndex(x => x[0] === sal.moi), moi = P.res[i], der = P.k >= P.regl.nb, T = new Map(P.tot.map(x => [x[0], x[2]])), tete = P.res[0]?.[2], reste = Math.max(0, Math.ceil((PAUSE - maintenant() + phaseA) / 1000)), h = hote();
        const temps = (t, k) => Modes.special() ? Modes.mention(P, P.res[k]) : !t ? 'abandon' : f.points ? Format.valeur(f, t) : k ? '+' + J.sec(t - tete) : J.sec(t);
        return `<section class="col g large amisCol" data-defile><div class="amisA"><p class="sur">${esc(f.nom)}, manche ${P.k} sur ${P.regl.nb}</p><h1>${Modes.titre(P, i) ? Modes.titre(P, i) : !moi ? 'Résultats' : !moi[2] ? 'Pas classé' : i ? `${i + 1}e sur ${P.res.length}` : 'Victoire'}</h1>${tableau(P.res.map((x, k) => [x[0], x[1], temps(x[2], k), x[3], T.get(x[0]) || 0]))}${bilanXp && bilanN === P.n ? `<p class="puces"><span>+${bilanXp.apres.xp - bilanXp.avant.xp} XP</span>${bilanXp.nouvelle ? `<span class="et">Médaille ${['de bronze', 'd\'argent', 'd\'or', 'de platine'][bilanXp.rang]}</span>` : ''}${bilanXp.record ? '<span>Record personnel</span>' : ''}${bilanXp.gains.filter(g => g[0] === 'Contrat rempli').map(() => '<span class="et">Contrat rempli</span>').join('')}</p>` : ''}${photo(P, f)}${mentionsS(P)}</div>
        <div class="amisB">${der ? '' : (g => `<div class="amisProch" data-m="${g.monde}">${U.trace(g)}<span><small>Manche ${P.k + 1}, dans ${reste} s</small><b>${esc(g.nom)}</b></span></div>`)(Circuits.fiche(P.circuit, true))}${h ? b(der ? 'Voir le podium' : 'Manche suivante', 'amis:suivante', { c: 'fort', d: 1, s: der ? reste + ' s' : '' }) + (der ? '' : b('Changer les réglages', 'amis:reglages', { c: 'fin' })) : `<p class="mot fin">${der ? `Podium dans ${reste} s` : 'La suite part toute seule.'}</p>`}${motsHtml()}${b(maintenant() - sur < 3000 ? 'Appuie encore pour quitter' : 'Quitter le salon', 'amis:sortir', { c: 'fin', d: h ? 0 : 1 })}</div></section>`;
      },
    },
    amisPodium: {
      nom: 'Podium', plateau: 'amis', fil: false, cadre: () => U.deux() ? [12 * U.rem(), 0] : [0, innerHeight * .4], retour() { sur = maintenant(); Menu.maj(); },
      html() {
        if (!partie || !sal) return ''; const T = partie.tot, h = hote(), i = T.findIndex(x => x[0] === sal.moi), bloc = (k, haut, d) => T[k] ? `<div style="--h:${haut}rem;--c:${T[k][0].startsWith('ia') ? IAS[+T[k][0][2]]?.[1] || '#ccc' : couleur(T[k][0])};--d:${d}s">${U.coupeSvg(k + 1)}<b>${esc(T[k][1])}</b><span>${k + 1}<small>${T[k][2]} points</small></span></div>` : '';
        return `<section class="amisPod">${bloc(1, 9, .35)}${bloc(0, 13, .7)}${bloc(2, 6.5, .1)}</section><section class="col d amisCol" data-defile><h1>${i === 0 ? 'Champion' : 'Podium'}</h1><p class="mot">${J.pluriel(partie.regl.nb, 'manche')}${T[0] ? `. ${i === 0 ? 'Tu gagnes' : esc(T[0][1]) + ' gagne'} la partie avec ${T[0][2]} points.` : ''}</p>${typeof Envie !== 'undefined' ? Envie.scoreHtml(partie.so || []) : ''}${tableau(T.map(x => [x[0], x[1], null, 0, x[2]]))}${h ? b('Revanche', 'amis:revanche', { c: 'fort', d: 1, s: 'Mêmes réglages' }) + b('Changer les réglages', 'amis:reglages') : `<p class="mot">${esc(noms[hoteId] || 'L\'hôte')} choisit la suite : revanche ou nouveaux réglages.</p>${repriseOk() ? b('Devenir l\'hôte', 'amis:hote', { c: 'fort', s: 'Pour lancer la suite toi-même' }) : ''}`}${motsHtml()}${b(maintenant() - sur < 3000 ? 'Appuie encore pour quitter' : 'Quitter le salon', 'amis:sortir', { c: 'fin', d: h ? 0 : 1 })}</section>`;
      },
    },
  };
  // Une mention par pilote (envie.js), dans l'ordre d'arrivée
  const mentionsS = P => { if (typeof Envie === 'undefined') return ''; const N = new Map(joueurs().map(j => [j.id, j])); return Envie.mentionsHtml(Envie.mentions(P.res.map(x => ({ nom: x[1], m: N.get(x[0])?.ms?.n === P.n ? N.get(x[0]).ms.m : null })))); };
  // Deux premiers à moins d'un dixième (ou 2 % de points) : on le dit
  const photo = (P, f) => { if (P.regl.mode !== 'course') return ''; const [a, c] = P.res; if (!a?.[2] || !c?.[2]) return ''; const pa = f.points && Sim.ptsDe(a[2]), pc = f.points && Sim.ptsDe(c[2]), serre = f.points ? pa > 500 && pa - pc <= pa * .02 : c[2] - a[2] < .1; return serre ? `<p class="puces"><span class="et">Photo finish</span><span>${esc(a[1])} devant ${esc(c[1])} pour ${f.points ? Format.nombre(pa - pc) + ' points' : (c[2] - a[2]).toFixed(3).replace('.', ',') + ' s'}</span></p>` : ''; };
  function tableau(L) { return `<ol class="tab amisTab" data-defile>${L.map((x, i) => { const ia = /^ia\d$/.test(x[0]); return `<li class="${x[0] === sal.moi ? 'moi' : ''}"><em>${i + 1}</em><i style="background:${ia ? IAS[+x[0][2]]?.[1] || '#ccc' : couleur(x[0])}"></i><span>${esc(x[1])}</span><u>${x[2] ?? ''}</u><small class="plus">${x[3] ? '+' + x[3] : ''}</small><b>${x[4]}</b></li>`; }).join('')}</ol>`; }
  // Ce que l'on confond le plus souvent avec un signe qui n'existe dans aucun code
  const PROCHE = { O: 'un D, un C ou un G', Q: 'un D, un C ou un G', 0: 'un D, un C ou un G', B: 'un R, un P ou un E', 8: 'un R, un P ou un E', S: 'un F ou un G', 5: 'un F ou un G', Z: 'un N', 2: 'un N' };
  function lettre(l) { const c = Reseau.propre(l), L = l.toUpperCase(); message = ''; if (!c) { J.jouer('erreur'); message = `Un code n'a jamais de ${L}.${PROCHE[L] ? ` C'est peut-être ${PROCHE[L]}.` : ''}`; Menu.maj(); return; } if (efface) { saisie = ''; efface = false; } if (saisie.length < Reseau.LONG) { saisie += c; J.jouer('survol'); } Menu.maj(saisie.length === Reseau.LONG); if (saisie.length === Reseau.LONG) document.querySelector('[data-k="amis:rejoindre"]')?.focus(); }
  async function copier(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const z = document.createElement('textarea'); z.value = t; z.readOnly = true; z.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(z); z.select(); z.setSelectionRange(0, t.length); let ok = false; try { ok = document.execCommand('copy'); } catch { /* refusé */ } z.remove(); return ok; } }
  const tourne = (L, v, d) => L[(L.indexOf(v) + d + L.length) % L.length], reglable = f => { if (hote() && partie.ph === 'salon') f(partie.regl); else J.jouer('erreur'); };
  const AGIR = {
    creer: () => entrer('', true), rejoindre: () => saisie.length === Reseau.LONG ? entrer(saisie) : J.jouer('erreur'), revenir() { const m = souvenir(); if (m) entrer(m.code); }, annuler() { entree = null; Menu.maj(true); }, efface() { saisie = saisie.slice(0, -1); efface = false; message = ''; Menu.maj(); }, hote() { if (sal && partie && !hote() && repriseOk()) { ecrire({ ep: partie.ep + 1 }); tictac(); Menu.maj(true); } },
    async coller() { try { efface = false; saisie = Reseau.propre(await navigator.clipboard.readText()); message = saisie.length === Reseau.LONG ? '' : 'Pas de code dans le presse-papiers.'; } catch { message = 'Le navigateur refuse de lire le presse-papiers.'; } Menu.maj(true); },
    async copier() { if (await copier(Reseau.serveur ? adresse() : sal.code)) { copie = maintenant(); setTimeout(() => /^amis/.test(Menu.ecran || '') && Menu.maj(), 1700); } else toast('', Reseau.serveur ? adresse() : `Code du salon : ${sal.code}`); Menu.maj(); },
    async partager() { try { await navigator.share({ title: 'Ghostline', text: `Rejoins-moi sur Ghostline, salon ${sal.code}`, ...(Reseau.serveur ? { url: adresse() } : {}) }); } catch { /* fermé sans partager */ } },
    regarder() { if (partie?.ph !== 'go') return; enCours = 0; regarder(partie.n); }, auSalon() { J.quitter(); attendre(''); publier({ ou: '' }); Menu.aller('amisSalon'); },
    ok() { const m = moiJ(); publier({ ok: m?.ok ? 0 : 1 }); Menu.maj(); }, lancer, suivante: () => hote() && apres(), revanche: lancer, reglages() { if (hote()) ecrire({ ph: 'salon', ...(partie.ph === 'podium' || partie.k >= partie.regl.nb ? { k: 0, tot: [], joues: [] } : {}), res: [], l: [] }); },
    mode: d => reglable(r => { const mode = tourne(Modes.LISTE, r.mode, d), va = Modes.convient(mode, partie.choix); regler({ regl: { ...r, mode }, ...(va ? {} : { choix: '?' }) }); }),
    equipe(d) { const L = [null, 0, 1]; publier({ eq: tourne(L, moiJ()?.eq ?? null, d) }); Menu.maj(); },
    circuit: d => reglable(() => { const L = ['?', '?+', ...Modes.circuits(partie.regl.mode, Circuits.TOUS)], c = tourne(L, L.includes(partie.choix) ? partie.choix : '?+', d); regler({ choix: c, circuit: c[0] === '?' ? partie.circuit : c }); precharger(); }), circuits: () => reglable(() => { publier({ ou: 'circuits' }); Menu.aller('circuits', { but: 'amis', de: 'amisSalon', id: partie.choix[0] === '?' ? J.track.id : partie.choix }); }),
    pistes: () => reglable(() => { publier({ ou: 'circuits' }); Menu.aller('pistes', { but: 'amis', de: 'amisSalon' }); }),
    manches: d => reglable(r => { let i = MANCHES.indexOf(r.nb) + d; i = (i + MANCHES.length) % MANCHES.length; if (MANCHES[i] <= partie.k) i = MANCHES.findIndex(n => n > partie.k); regler({ regl: { ...r, nb: MANCHES[i] } }); }), suite: d => reglable(r => regler({ regl: { ...r, suite: tourne(Object.keys(SUITES), r.suite, d) } })), ia: d => reglable(r => regler({ regl: { ...r, ia: (r.ia + d + 4) % 4 } })),
    garage() { publier({ ou: 'garage', ok: 0 }); Menu.aller('garage', { pilote: 0, de: 'amisSalon' }); },
    sortir() { const t = maintenant(); if (t - sur > 3000) { sur = t; Menu.maj(); setTimeout(() => /^amis/.test(Menu.ecran || '') && Menu.maj(), 3050); return; } if (J.race) J.quitter(); quitter(); Menu.aller('amis'); },
    abandon: abandonner, quitter() { J.quitter(); quitter(); Menu.aller('amis'); },
  };
  // Le décor du circuit choisi se charge pendant qu'on discute dans le salon
  let tPre = 0; function precharger() { clearTimeout(tPre); tPre = setTimeout(() => { if (sal && partie?.ph === 'salon' && partie.choix[0] !== '?' && Menu.ecran === 'amisSalon') J.charger(partie.choix); }, 1400); }
  /* Pendant les résultats, le circuit de la manche suivante se prépare : on repart sans écran d'attente. On laisse d'abord le temps de voir le vainqueur.
     Les voitures attendent alors sur la nouvelle grille, derrière le tableau des résultats. */
  const REGARD = 5000; setInterval(() => {
    if (!sal || partie?.ph !== 'fin' || partie.k >= partie.regl.nb || !partie.circuit || maintenant() - phaseA < REGARD || Menu.ecran !== 'amisFin') return; const c = partie.circuit, n = partie.n;
    if (J.track.id === c) { if (iaVu !== n && partie.regl.ia) { iaVu = n; if (!J.race) ias(); } return; } partirDe(); J.charger(c);
  }, 400); let iaVu = 0;
  // Page cachée : les minuteries tournent encore, au ralenti ; la course avance et les autres gardent de mes nouvelles
  setInterval(() => { if (document.hidden && J?.race?.salon) try { J.enFond(); } catch (e) { console.warn('salon', e); } }, 250);
  let choixVu = ''; setInterval(() => { if (!sal || partie?.ph !== 'salon' || partie.choix === choixVu) return; choixVu = partie.choix; precharger(); }, 500);
  function choisirCircuit(id) { if (!hote()) return Menu.aller('amisSalon'); if (!Modes.convient(partie.regl.mode, id)) { toast('', `Ce circuit ne va pas avec le mode ${Modes.NOMS[partie.regl.mode]}.`); return Menu.aller('amisSalon'); } if (partie.ph === 'salon') regler({ choix: id, circuit: id }); Menu.aller('amisSalon'); }
  // Ces écrans se visitent sans quitter le salon ; les autres en font sortir
  const visite = /^(amis.*|circuits|pistes|garage|reglages|pause)$/; function ecran(nom) { if (sal && !visite.test(nom)) quitter(); }
  const pauseHtml = () => `<section class="pause"><h1>${J.race.salon.spectateur ? 'Tu regardes' : 'En course'}</h1><p class="mot">La course continue pour tout le monde.</p><nav class="pile">${b('Reprendre', 'reprendre', { d: 1, c: 'fort' })}${J.race.salon.spectateur ? '' : J.tactile() ? cyc('Conduite', Mobile.PREREGLAGES[Mobile.niveau]?.nom || 'Sur mesure', 'reg:niveau') : cyc('Assistance', Pilotage.AIDES[J.REG.aide], 'aide:0')}${b('Réglages', 'reglagesPause')}${sal && J.race.salon.spectateur ? b('Revenir au salon', 'amis:auSalon') : sal && !J.race.over ? b('Abandonner cette manche', 'amis:abandon') : ''}${b('Quitter le salon', 'amis:quitter')}</nav></section>`;
  // Manette pendant la course : croix en haut et en bas pour réagir
  const bouton = n => { if ((n === 4 || n === 5 || n === 14 || n === 15) && voisin(n === 4 || n === 14 ? -1 : 1)) return true; if (n === 12) reagir(0); else if (n === 13) reagir(3); else return false; return true; };

  function init(j) {
    J = j; Modes.brancher({ get J() { return J; }, get partie() { return partie; }, get sal() { return sal; }, get noms() { return noms; }, joueurs, publier, maintenant, perdu, toast, esc: t => esc(t) }); U = Menu.outils; ({ b, cyc, esc } = U); Object.assign(U.ecrans, ECRANS); U.actions.amis = (v, d) => { if (v.startsWith('lettre')) lettre(v[6]); else if (v.startsWith('mot')) reagir(+v[3]); else AGIR[v]?.(d); };
    if (Reseau.serveur) { const c = new URLSearchParams(location.search).get('salon'); invite = Reseau.propre(c); if (invite.length !== Reseau.LONG) { invite = ''; if (c) { adresseWeb(''); setTimeout(() => toast('', 'Ce lien d\'invitation est incomplet. Demande le code à ton ami.'), 1500); } } }
    addEventListener('paste', e => { if (Menu.ecran !== 'amis' || entree || e.target.matches?.('input')) return; const c = Reseau.propre(e.clipboardData?.getData('text')); if (c) { saisie = c; efface = false; message = ''; Menu.maj(true); } }); addEventListener('pagehide', () => garder());
  }
  return { init, actif, vainqueur, voisin, regarder, image, pas, grille, arrivee, ecran, bouton, pauseHtml, choisirCircuit, spectacle, voitures, quitter, visite, entrer, reagir, MOTS, COUL, lirePartie, lireVoiture, styleSur, situer, conduire, ecrireVoiture, /* pour les essais */
    get attendu() { return invite; }, invite() { const c = invite; invite = ''; return c; }, get code() { return sal?.code || ''; }, get partie() { return partie; }, get hote() { return hote(); }, joueurs, get reseau() { return sal; } };
})();
