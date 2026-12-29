/* Modes à plusieurs du salon : élimination, chat et souris, relais en équipe.
   Les règles sont ici, l'affichage aussi ; salon.js n'a que des appels courts (Modes.xxx), sans rien changer à la course normale.

   Toujours sans serveur arbitre : chacun publie `mt`, ses temps de passage, sur l'horloge commune de la course.
     élimination : [n, passage à la porte 0, porte 1, ...]
     chat et souris : [n, passage au repère 0, dérapage du secteur (centièmes de s), passage au repère 1, ...]
     relais : [n, départ, arrivée (-1 tant qu'il roule), dernier tronçon couru]
   L'hôte seul tranche, et écrit le verdict dans `partie.md` : { nb, el } élimination ; { g, h } duels et nombre de fois souris ; { e, r } équipes et tronçons.
   Les circuits rallongés (`base` présent) ne comptent ni pour les records, ni pour les médailles : les temps et fantômes enregistrés ne changent pas. */
const Modes = (() => {
  const NOMS = { course: 'Course', elim: 'Élimination', chat: 'Chat et souris', relais: 'Relais en équipe' }, LISTE = Object.keys(NOMS);
  const MOTS = {
    course: 'Le premier à l\'arrivée gagne.',
    elim: 'Le dernier à chaque passage est éliminé. Le dernier en piste gagne.',
    chat: 'La souris part devant et doit semer le chat. Le chat doit rester collé. Les dérapages rapportent aussi, puis on échange les rôles.',
    relais: 'Deux équipes. Chacun court son tronçon, puis passe le relais lancé à son équipier.',
  };
  const EQUIPES = [['Rouges', '#ff5546'], ['Bleus', '#3aa0ff']], REPERES = 8, AVANCE = 1, ATTENTE_PORTE = 20000, SILENCE = 20000 /* un appareil lent peut se taire dix secondes au départ : il n'est pas parti */, PENALITE = 1.15;
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), nombre = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  const idSur = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v), ordinal = i => i + (i > 1 ? 'e' : 'er');
  const propre = m => LISTE.includes(m) ? m : 'course';

  /* ---------- circuits et tracés ---------- */
  const fiche = id => Sim.TRACKS[id] || Sim.PISTES?.[id]; // circuits du jeu, puis pistes dessinées par les joueurs
  const convient = (mode, id) => {
    if (mode === 'course' || id === '?' || id === '?+') return true; const t = fiche(id);
    if (!t) return mode !== 'chat' || /^[nc]/.test(id); // tracés au hasard : seuls Tokyo et le canyon dérapent
    return !t.points && (mode !== 'chat' || !!t.drift && t.theme !== 'boue');
  };
  const circuits = (mode, L) => L.filter(id => convient(mode, id)), genres = mode => mode === 'chat' ? 'nc' : 'rncb';
  const tourDe = T => Sim.repere(T) / T.laps;

  // Le point le plus droit et le plus dégagé à moins de 70 m de `s` : on y passe le relais, on y pose une porte
  function degage(T, s) {
    let mieux = s, note = 1e9; const gene = i => {
      const p = T.S[i]; return (T.objets || []).some(o => Math.abs(o.s - p) < 16) || (T.tas || []).some(o => Math.abs(o.s - p) < 16)
        || (T.sauts || []).some(o => p > o.s - 25 && p < o.s + o.len + 45) || (T.zones || []).some(o => p > o.s - 12 && p < o.s + o.len + 12);
    };
    for (let d = -70; d <= 70; d += 5) {
      const i = indice(T, s + d); let k = 0; for (let j = -20; j <= 30; j += 5) k = Math.max(k, Math.abs(T.K[(i + j + T.N) % T.N]));
      const n = k * 1000 + Math.abs(d) * .05 + (gene(i) ? 500 : 0); if (n < note) { note = n; mieux = s + d; }
    }
    return mieux;
  }
  // Numéro de l'échantillon à la distance s du départ, tours compris
  function indice(T, s) {
    const u = T.open ? borne(s, 0, T.LR) : (s % T.L + T.L) % T.L; let a = 0, b = T.N - 1;
    while (a < b) { const m = a + b + 1 >> 1; if (T.S[m] <= u) a = m; else b = m - 1; } return a;
  }
  /* Tracé d'une manche. Sur une boucle, le nombre de tours suit le nombre de passages ; une route ouverte est coupée en parts égales.
     `nb` : pilotes au départ (élimination) ou nombre de tronçons (relais). */
  const traces = new WeakMap();
  function trace(mode, T, nb) {
    T = T.base || T; const cle = mode + nb; let M = traces.get(T); if (!M) traces.set(T, M = new Map()); if (M.has(cle)) return M.get(cle);
    let P = T, portes; const n = mode === 'elim' ? Math.max(1, nb - 1) : nb;
    if (mode === 'chat') portes = Array.from({ length: REPERES }, (_, k) => T.LR * (k + 1) / REPERES);
    else {
      P = { ...T, base: T, rep: 0 }; const long = mode === 'elim' ? 180 : 160 /* durée visée (s) */, part = T.open ? 0 : [2, 1, .5, .25].find(p => n * p * tourDe(T) <= long) || .25;
      if (!T.open) { P.laps = Math.ceil(n * part); P.LR = P.laps * T.L; P.max = Math.max(200, P.LR / 7); }
      const pas = T.open ? T.LR / n : part * T.L;
      portes = Array.from({ length: n }, (_, k) => { const s = P.LR - (n - 1 - k) * pas; return k === n - 1 || !T.open && Math.abs(s / T.L - Math.round(s / T.L)) < 1e-6 ? s : degage(P, s); });
    }
    const r = { T: P, portes }; M.set(cle, r); return r;
  }

  /* ---------- élimination ---------- */
  /* Qui sort à cette porte ? X : pilotes en course, { id, perdu, t (passage, ou null), h (son horloge), s }.
     Un pilote perdu sort d'abord. Sinon le dernier : le seul à ne pas être passé alors que son horloge a dépassé celle des autres, ou le plus lent.
     `vieux` : on attend cette porte depuis trop longtemps, le moins avancé sort. */
  function dernier(X, vieux) {
    const perdu = X.filter(x => x.perdu).sort((a, b) => a.s - b.s)[0]; if (perdu) return perdu.id;
    const passes = X.filter(x => x.t !== null), reste = X.filter(x => x.t === null); if (!passes.length) return null;
    if (!reste.length) return [...X].sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : -1))[0].id;
    if (reste.length === 1 && reste[0].h > Math.max(...passes.map(x => x.t)) + .05) return reste[0].id;
    return vieux ? [...reste].sort((a, b) => a.s - b.s)[0].id : null;
  }
  // Ordre final : le survivant, puis les sortis, du dernier au premier
  const placesElim = (ids, el) => [...ids.filter(id => !el.some(x => x[0] === id)), ...[...el].reverse().map(x => x[0]).filter(id => ids.includes(id))];

  /* ---------- chat et souris ---------- */
  // Points d'un secteur : l'écart au repère, puis le style. g : retard du chat sur la souris (s) ; négatif, il est devant
  const pointsChat = g => g <= 0 ? 30 : g < .5 ? 20 : g < 1 ? 12 : g < 1.6 ? 5 : 0, pointsSouris = g => g >= 3 ? 30 : g >= 2.2 ? 20 : g >= 1.6 ? 10 : g >= 1 ? 4 : 0;
  const style = d => Math.min(10, Math.round((d || 0) / 25));
  // Lit les passages publiés : [{ t, d }]
  const passages = mt => { const L = []; if (mt) for (let i = 1; i + 1 < mt.length && L.length < REPERES; i += 2) L.push({ t: mt[i], d: mt[i + 1] }); return L; };
  /* Duel entre une souris et un chat. `fini` : plus rien n'arrivera, un repère manquant compte comme jamais atteint.
     Rend les secteurs connus et le total de chacun. */
  function duel(souris, chat, fini) {
    const S = passages(souris), C = passages(chat), L = []; let s = 0, c = 0;
    for (let k = 0; k < REPERES; k++) {
      const a = S[k], b = C[k]; if (!fini && !(a && b) || !a && !b) break; const g = !a ? -9 : !b ? 9 : b.t - a.t;
      const x = { g, s: pointsSouris(g) + style(a?.d), c: pointsChat(g) + style(b?.d) }; s += x.s; c += x.c; L.push(x);
    }
    return { L, s, c };
  }
  /* Rôles de la prochaine manche : la souris est celle qui l'a été le moins souvent. On rejoue d'abord contre le même, rôles échangés.
     À trois, une souris et deux chats. h : [[pilote, fois souris]], avant : duels de la manche d'avant. */
  function roles(l, h, avant) {
    const H = new Map(h), fois = id => H.get(id) || 0, ordre = [...l].sort((a, b) => fois(a) - fois(b) || l.indexOf(a) - l.indexOf(b));
    const n = Math.floor(l.length / 2), S = ordre.slice(0, n), C = ordre.slice(n), g = S.map(s => {
      const ex = avant.find(x => x.includes(s)), i = Math.max(0, C.findIndex(c => ex?.includes(c))); return [s, ...C.splice(i, 1)];
    });
    if (C.length && g.length) g[g.length - 1].push(C[0]); return { g, h: l.map(id => [id, fois(id) + (S.includes(id) ? 1 : 0)]) };
  }

  /* ---------- relais ---------- */
  // Partage les pilotes en deux équipes : d'abord les choix, puis l'équipe la moins nombreuse. À un ou deux, tout le monde ensemble contre l'ordinateur.
  function partager(L) {
    const e = [[], []]; for (const j of L) if (j.eq === 0 || j.eq === 1) e[j.eq].push(j.id);
    for (const j of L) if (j.eq !== 0 && j.eq !== 1) (L.length < 3 && e[0].length + e[1].length ? e[0].length ? e[0] : e[1] : L.length < 3 ? e[0] : e[0].length <= e[1].length ? e[0] : e[1]).push(j.id);
    return e;
  }
  const troncons = e => Math.max(2, e[0].length, e[1].length);
  // Qui court le tronçon j d'une équipe : des tronçons qui se suivent, pour ne jamais changer une voiture de place
  const coureur = (E, j, r) => E[Math.floor(j * E.length / r)];
  /* Temps officiel d'une équipe : la somme des tronçons courus. Le délai du réseau au passage du relais n'est donc pas compté.
     lus : pilote -> mt. Un tronçon jamais terminé (pilote parti) compte au moins `ref` secondes et 15 %. null : pas arrivée. */
  function tempsEquipe(E, r, lus, ref) {
    let j = 0, total = 0, fin = 0; while (j < r) {
      const id = coureur(E, j, r), m = lus(id); if (m && m[2] >= 0) { total += m[2] - m[1]; fin = m[2]; j = Math.max(j, m[3]) + 1; continue; }
      let k = j + 1; while (k < r && (coureur(E, k, r) === id || !(lus(coureur(E, k, r))?.[1] > 0))) k++; if (k >= r) return null;
      const d = lus(coureur(E, k, r))[1]; total += Math.max(d - fin, ref * (k - j) * PENALITE); fin = d; j = k;
    }
    return total;
  }

  /* ---------- lecture prudente ---------- */
  function lireMt(v, n) { return Array.isArray(v) && v.length < 40 && v[0] === n && v.every(x => nombre(x, -1, 6000)) ? v : null; }
  /* Les données de la manche voyagent avec des numéros de place dans `l` au lieu des identifiants : l'état d'un joueur est limité à 4 Ko. */
  function ecrireMd(mode, m, l = []) {
    m = lireMd(mode, m, l); /* vide, ou resté d'un autre mode : remis en forme */
    const n = id => { const i = l.indexOf(id); return i < 0 ? id : i; };
    if (mode === 'elim') return { nb: m.nb, el: m.el.map(x => [n(x[0]), x[1]]) }; if (mode === 'chat') return { g: m.g.map(g => g.map(n)), h: m.h.map(x => [n(x[0]), x[1]]) };
    return mode === 'relais' ? { e: m.e.map(E => E.map(n)), r: m.r } : undefined;
  }
  function lireMd(mode, m, l = []) {
    if (!m || typeof m !== 'object') m = {}; const id = v => Number.isInteger(v) ? l[v] : v, bon = v => idSur(id(v)), liste = (v, max, f) => Array.isArray(v) ? v.slice(0, max).filter(f) : [];
    if (mode === 'elim') return { nb: Number.isInteger(m.nb) ? borne(m.nb, 2, 11) : 2, el: liste(m.el, 11, x => Array.isArray(x) && bon(x[0]) && nombre(x[1], 0, 11)).map(x => [id(x[0]), x[1]]) };
    if (mode === 'chat') return { g: liste(m.g, 4, x => Array.isArray(x) && x.length > 1 && x.length < 4 && x.every(bon)).map(g => g.map(id)), h: liste(m.h, 16, x => Array.isArray(x) && bon(x[0]) && Number.isInteger(x[1]) && nombre(x[1], 0, 99)).map(x => [id(x[0]), x[1]]) };
    if (mode === 'relais') return { e: [0, 1].map(i => liste(m.e?.[i], 8, bon).map(id)), r: Number.isInteger(m.r) ? borne(m.r, 2, 8) : 2 };
    return null;
  }

  /* ======================================================================
     La partie en direct. X, donné par salon.js : { J, partie, sal, joueurs(), noms, publier(p), maintenant(), perdu(id, ms), toast(...), esc }
     ====================================================================== */
  let X = null; const brancher = x => { X = x; };
  const mode = () => propre(X?.partie?.regl.mode), special = () => mode() !== 'course', md = () => X.partie.md || {};
  const moi = () => X.sal?.moi, nom = id => X.noms[id] || iaNom(id) || 'Pilote', iaNom = id => X.J.race?.rivals.find(o => o.cle === id)?.name || (/^ia\d$/.test(id) ? 'IA' : '');
  const idsIa = P => P.regl.mode === 'relais' ? P.md.e.some(E => !E.length) ? ['ia1'] : [] : P.regl.mode === 'chat' ? [] : [[], ['ia1'], ['ia0', 'ia2'], ['ia0', 'ia1', 'ia2']][P.regl.ia];
  const equipeDe = id => /^ia/.test(id) ? md().e.findIndex(E => !E.length) : md().e.findIndex(E => E.includes(id)), duelDe = id => md().g?.find(g => g.includes(id));
  const enJeu = R => !!R?.mode && R.salon.n === X.partie?.n && R.mode.m === mode();
  const etatDe = id => X.sal?.pairs().find(p => p.id === id)?.etat, mtDe = id => lireMt(etatDe(id)?.mt, X.partie.n);

  /* ---------- réglages du salon ---------- */
  // Ce qui empêche de lancer, ou ''
  function refus(P, L) {
    const m = P.regl.mode, vieux = m !== 'course' && L.find(j => !j.mv); if (vieux) return `${vieux.nom} a une ancienne version du jeu : il faut recharger sa page.`;
    if (m === 'chat' && L.length < 2) return 'Le chat et la souris se joue à deux au moins.'; if (m === 'elim' && L.length + P.regl.ia < 2) return 'L\'élimination se joue à deux au moins. Ajoute une IA ou invite un ami.'; return '';
  }
  // Données de la manche qui commence, tirées par l'hôte. `neuf` : nouvelle partie
  function tirage(P, L, neuf) {
    const m = P.regl.mode, l = L.map(j => j.id); if (m === 'elim') return { nb: l.length + P.regl.ia, el: [] };
    if (m === 'chat') return roles(l, neuf ? [] : P.md?.h || [], neuf ? [] : P.md?.g || []); if (m === 'relais') { const e = partager(L); return { e, r: troncons(e) }; } return null;
  }
  // Au chat et à la souris, on garde le circuit tant que chacun n'a pas été souris autant de fois
  const garderCircuit = P => P.regl.mode === 'chat' && !!P.md?.h.length && P.md.h.some(x => x[1] !== P.md.h[0][1]);
  // Nombre de manches possible : des passages pour que chacun tienne tous les rôles
  const manches = (m, L, n) => m !== 'chat' ? L : L.filter(v => n === 3 ? v % 3 === 0 : v % 2 === 0);
  const nbManches = (P, n, L) => { const M = manches(P.regl.mode, L, n); return M.includes(P.regl.nb) ? P.regl.nb : M.find(v => v >= P.regl.nb) || M[M.length - 1]; };

  // Tracé de la manche en cours, null en course normale
  function piste(P, T) { const m = propre(P?.regl.mode); return m === 'course' || !P.md ? null : trace(m, T, m === 'elim' ? P.md.nb : m === 'relais' ? P.md.r : 0); }
  // Ce que je dois faire, dit pendant le chargement
  function consigne(P) {
    const m = propre(P.regl.mode), id = moi(); if (!P.l.includes(id) || !P.md) return m === 'course' ? '' : MOTS[m];
    if (m === 'elim') return `${P.md.nb} pilotes au départ. À chaque passage, le dernier sort.`;
    if (m === 'chat') { const g = duelDe(id); if (!g) return MOTS.chat; return g[0] === id ? `Tu es la souris. Sème ${g.slice(1).map(nom).join(' et ')}.` : `Tu es le chat. Reste collé à ${nom(g[0])}, qui part ${AVANCE} s avant toi.`; }
    if (m === 'relais') { const e = equipeDe(id), E = P.md.e[e], i = E.indexOf(id), avant = E[i - 1], apres = E[i + 1]; return `Équipe des ${EQUIPES[e][0]}. ${avant ? `${nom(avant)} te passe le relais` : 'Tu pars en premier'}${apres ? `, puis tu le passes à ${nom(apres)}.` : avant ? ' et tu finis la course.' : ' et tu fais toute la course.'}`; } return '';
  }
  const couleur = id => { if (mode() !== 'relais' || !X.partie || X.partie.ph === 'salon') return null; const e = equipeDe(id); return e < 0 ? null : EQUIPES[e][1]; };

  /* ---------- pendant la course ---------- */
  // Course créée : pose chacun à sa place et prépare le suivi
  function debut(R) {
    if (!special() || !R?.salon || R.salon.n !== X.partie?.n || !X.partie.md) return; const m = mode(), { portes } = piste(X.partie, R.track), h = R.humans[0], id = moi(), spec = !!R.salon.spectateur;
    R.mode = { m, portes, mien: [], vus: 0, dit: 0, derape: 0, sorti: false, rendu: false, attend: false, t0: 0 }; R.order = o => ordre(R, o);
    for (const o of R.rivals) { o.portes = []; if (!o.reseau) { const go = o.go; o.go = c => { go(c); noterPassages(o, portes); }; } }
    if (spec) { cacherAutres(R); return; } h.cle = id;
    if (m === 'chat') { const g = duelDe(id); if (g && g[0] !== id) { const lire = h.read; h.read = function () { return this.c.t < AVANCE ? [0, 0, 0] : lire.call(this); }; } cacherAutres(R); }
    if (m === 'relais') { const E = md().e[equipeDe(id)], r = md().r, a = [...Array(r).keys()].findIndex(j => coureur(E, j, r) === id); let b = a; while (b + 1 < r && coureur(E, b + 1, r) === id) b++; Object.assign(R.mode, { E, a, b }); if (a > 0) attendre(R, h); }
  }
  // Au chat et à la souris, on ne voit que son duel ; les autres reviennent quand le sien est fini
  function cacherAutres(R) { const g = R.mode.m === 'chat' && !R.salon.spectateur && duelDe(moi()); for (const o of R.rivals) o.ailleurs = !!g && !g.includes(o.cle) && !R.over; }
  const noterPassages = (o, portes) => { const c = o.c; while (o.portes.length < portes.length && c.s >= portes[o.portes.length]) o.portes.push(c.t - (c.s - portes[o.portes.length]) / Math.max(1, Math.abs(c.vf))); };

  // Relais : ma voiture attend juste avant la ligne de passage, moteur en main
  function attendre(R, h) {
    const T = R.track, s = R.mode.portes[R.mode.a - 1] - 6, i = indice(T, s), n = Sim.newCar(T, i); Object.assign(h.c, n); Sim.fixer(T, h.c); h.c.s = s - (T.open ? s : (s % T.L + T.L) % T.L) + T.S[i]; h.c.px = h.c.x; h.c.py = h.c.y; h.c.ph = h.c.h; h.c.pz = 0;
    h.dep = new Race.Allumage(); R.mode.attend = true; R.mode.depuis = h.c.s;
    h.auto = c => { c.t += Sim.DT; c.tick++; const v = (h.prep || h.read).call(h); h.dep.pas(v[0], v[1], v[2]); };
  }
  // Celui qui me passe le relais, et où il en est
  const avantMoi = R => { const M = R.mode, id = coureur(M.E, M.a - 1, md().r); return { id, o: R.rivals.find(o => o.cle === id) }; };
  function relayer(R, h) {
    const M = R.mode, c = h.c, { id, o } = avantMoi(R), porte = M.portes[M.a - 1], m = mtDe(id), donne = m && m[2] >= 0 && m[3] === M.a - 1;
    if (m && m[2] < 0 && o && !o.cache && o.c.s > porte + 90 || m && m[3] >= M.a) { M.rendu = true; M.remplace = true; sortir(h); X.J.annoncer('Remplacé', `${nom(id)} a continué sans toi`, 'mal'); return; }
    const perdu = X.perdu(id, SILENCE) && R.parti, la = o && !o.cache && o.c.s >= porte - .5 && o.c.t > 1; if (!donne && !la && !perdu) return;
    // l'élan dépend du régime au moment du passage : pied levé, on repart presque arrêté
    const d = h.dep.niveau(), v = borne((o && !perdu ? Math.max(o.c.vf, 14) : 14) * ({ '-1': .3, 0: .5, 1: .72, 2: .88 })[d], 6, 46); c.vf = v; c.vl = 0; c.vx = v * Math.cos(c.h); c.vy = v * Math.sin(c.h);
    h.auto = null; M.attend = false; M.t0 = c.t; M.mien = [arrondi(c.t), -1, M.b]; dire(R); X.J.jouer('partez'); X.J.annoncer(['Moteur noyé', 'À toi', 'Bon relais', 'Relais parfait'][d + 1], perdu ? `${nom(id)} n'est plus là` : `${nom(id)} te passe le relais`, d > 0 ? 'go bien' : 'go');
  }
  const arrondi = v => Math.round(v * 1000) / 1000, dire = R => X.publier({ mt: [R.salon.n, ...R.mode.mien] });
  const sortir = h => { h.hors = true; h.c.done = true; h.c.time = h.c.t - h.c.bonus; }; // le chrono reste affiché, sans temps classé

  // Un pas de course
  function pas(R) {
    if (!enJeu(R)) return; const M = R.mode, h = R.humans[0], c = h.c, spec = R.salon.spectateur;
    if (!spec && R.parti) {
      if (M.m === 'elim' && !M.sorti) { h.portes ||= []; const n = h.portes.length; noterPassages(h, M.portes); if (h.portes.length > n) { M.mien = h.portes.map(arrondi); dire(R); } }
      if (M.m === 'chat') { h.portes ||= []; if (Math.abs(c.slip) > .14 && Math.abs(c.vf) > 9 && !c.done) M.derape += Sim.DT; const n = h.portes.length; noterPassages(h, M.portes); for (let k = n; k < h.portes.length; k++) { M.mien.push(arrondi(h.portes[k]), Math.round(M.derape * 100)); M.derape = 0; } if (h.portes.length > n) dire(R); }
      if (M.m === 'relais') suivreRelais(R, h);
    }
    if (M.m === 'elim') appliquerSorties(R, h); if (M.m === 'chat') { cacherAutres(R); annoncerDuel(R); }
    if (M.m === 'relais') for (const o of R.rivals) if (o.reseau && !o.c.done) { const m = mtDe(o.cle); if (m && m[2] >= 0) { o.c.done = true; o.hors = true; o.sorti = X.maintenant(); } }
  }
  function suivreRelais(R, h) {
    const M = R.mode, c = h.c; if (M.rendu || h.hors) return; if (M.attend) return relayer(R, h); if (!M.mien.length) { M.mien = [arrondi(M.t0), -1, M.b]; dire(R); }
    const fin = M.portes[M.b]; if (c.s < fin && !c.done) return; const r = md().r, t = c.t - Math.max(0, c.s - fin) / Math.max(1, Math.abs(c.vf));
    // personne pour prendre le relais : je continue
    if (M.b + 1 < r) { const id = coureur(M.E, M.b + 1, r); if (X.perdu(id, 5000)) { let b = M.b + 1; while (b + 1 < r && coureur(M.E, b + 1, r) === id) b++; M.b = b; M.mien[2] = b; dire(R); X.J.annoncer('Continue', `${nom(id)} n'est plus là`, 'der'); return; } }
    M.mien = [M.mien[0], arrondi(t), M.b]; M.rendu = true; dire(R); if (M.b + 1 < r) { sortir(h); X.J.annoncer('Relais donné', `À ${nom(coureur(M.E, M.b + 1, r))} de jouer`, 'fin'); X.J.jouer('tour'); }
  }
  // Élimination : applique le verdict de l'hôte
  function appliquerSorties(R, h) {
    const M = R.mode, el = md().el, id = moi(), nb = md().nb; for (; M.vus < el.length; M.vus++) {
      const [qui] = el[M.vus], reste = nb - M.vus - 1; if (qui === id && !R.salon.spectateur) { M.sorti = true; if (!h.hors) { sortir(h); X.J.annoncer('Éliminé', `${reste + 1}e sur ${nb}`, 'fin'); X.J.jouer('driftRate', { force: 1 }); } continue; }
      const o = R.rivals.find(x => x.cle === qui); if (o) { o.hors = true; o.c.done = true; o.sorti = X.maintenant(); } if (reste > 1 || M.sorti) X.J.annoncer(`${nom(qui)} est éliminé`, `Encore ${reste} en course`, 'dep');
    }
    if (el.length >= nb - 1 && !M.sorti && !M.gagne && !R.salon.spectateur) { M.gagne = true; if (!h.res) sortir(h); X.J.annoncer('Victoire', 'Tu es le dernier en piste', 'fin'); X.J.jouer('record'); }
  }
  // Chat et souris : ce que vaut chaque secteur, dès que les deux voitures y sont passées
  const mots = { chat: g => g <= 0 ? 'Doublée !' : g < .5 ? 'Collé !' : g < 1 ? 'Dans l\'aspiration' : g < 1.6 ? 'Elle s\'échappe' : 'Trop loin', souris: g => g >= 3 ? 'Semé !' : g >= 1.6 ? 'Tu t\'échappes' : g > 0 ? 'Il te colle' : 'Il est passé' };
  // Score d'un pilote dans son duel ; à trois, la souris est jugée sur le chat qui l'a le mieux suivie
  function duelsDe(g, fini) { return g.slice(1).map(id => { const d = duel(mtDe(g[0]), mtDe(id), fini); return { id, L: d.L, souris: d.s, chat: d.c }; }); }
  function score(id, fini) {
    const g = duelDe(id); if (!g) return null; const D = duelsDe(g, fini), chat = g[0] !== id, d = chat ? D.find(x => x.id === id) : [...D].sort((a, b) => a.souris - b.souris)[0];
    return { chat, autre: chat ? g[0] : d.id, L: d.L, moi: chat ? d.chat : d.souris, lui: chat ? d.souris : d.chat };
  }
  function annoncerDuel(R) {
    if (R.salon.spectateur || R.humans[0].c.tick % 6) return; const s = score(moi()), M = R.mode; if (!s || s.L.length <= M.dit) return; const x = s.L[s.L.length - 1]; M.dit = s.L.length; if (R.over) return;
    const p = s.chat ? x.c : x.s, q = s.chat ? x.s : x.c; X.J.annoncer(mots[s.chat ? 'chat' : 'souris'](x.g), `+${p} pour toi, +${q} pour ${nom(s.autre)}`, p >= q ? 'bien' : 'mal');
  }

  /* ---------- l'hôte tranche ---------- */
  // null : la règle ordinaire s'applique. Sinon : la manche est-elle finie ?
  let porteVue = { cle: '', t: 0 };
  function juger(ecrire) {
    const P = X.partie, R = X.J.race, t = X.maintenant(); if (!special() || mode() === 'chat' || !P.md) return null; const ici = R?.mode && R.salon.n === P.n ? R : null, ia = id => ici?.rivals.find(o => o.cle === id);
    if (mode() === 'relais') return P.md.e.every((E, e) => { if (!E.length) return true; /* l'ordinateur : son temps est connu d'avance */ return tempsDe(P, E, ici) !== null || E.every(id => X.perdu(id, SILENCE) || (mtDe(id)?.[2] ?? -1) >= 0); });
    const ids = [...P.l, ...idsIa(P)], el = P.md.el.slice(); let change = false; for (;;) {
      const vivants = ids.filter(id => !el.some(x => x[0] === id)), k = el.length; if (vivants.length < 2 || k >= P.md.nb - 1) break;
      const L = vivants.map(id => { if (/^ia\d$/.test(id)) { const o = ia(id); return { id, perdu: !!ici && !o, t: o?.portes[k] ?? null, h: o?.c.t || 0, s: o?.c.s || 0 }; } const v = etatDe(id)?.v, w = Array.isArray(v) && v[0] === P.n && !(v[8] & 64); return { id, perdu: X.perdu(id, SILENCE), t: mtDe(id)?.[k + 1] ?? null, h: w && nombre(v[1], 0, 4e6) ? v[1] / 1000 : 0, s: w && nombre(v[10], -400, 1e5) ? v[10] : 0 }; });
      const cle = P.n + ':' + k; if (L.some(x => x.t !== null) && porteVue.cle !== cle) porteVue = { cle, t }; const qui = dernier(L, porteVue.cle === cle && t - porteVue.t > ATTENTE_PORTE); if (!qui) break; el.push([qui, k]); change = true;
    }
    if (change) ecrire({ md: { ...P.md, el } }); return el.length >= P.md.nb - 1 || ids.length - el.length < 2;
  }
  const tempsDe = (P, E, R) => tempsEquipe(E, P.md.r, mtDe, Sim.repere(piste(P, X.J.track).T) / P.md.r);
  // Classement de la manche : [[id, nom, temps, points]], du premier au dernier
  function resultats(P) {
    const m = mode(), ids = [...P.l, ...idsIa(P)], PTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1, 1], R = X.J.race?.salon?.n === P.n ? X.J.race : null;
    if (m === 'elim') return placesElim(ids, P.md.el).map((id, i) => [id, nom(id), 0, PTS[i] || 1]);
    if (m === 'chat') return ids.map(id => { const s = score(id, true); return [id, nom(id), 0, s ? s.moi : 0]; }).sort((a, b) => b[3] - a[3]);
    const T = P.md.e.map(E => E.length ? tempsDe(P, E, R) : R?.rivals.find(o => o.cle === 'ia1')?.entry.t || null), rang = e => T[e] === null ? 3 : T[1 - e] === null || T[e] <= T[1 - e] ? 1 : 2, pts = [0, 10, 6, 0];
    return ids.map(id => { const e = equipeDe(id); return [id, nom(id), T[e] || 0, e < 0 ? 0 : pts[rang(e)]]; }).sort((a, b) => b[3] - a[3] || (a[2] || 1e9) - (b[2] || 1e9));
  }

  /* ---------- classement en direct, caméra, noms ---------- */
  const avance = o => o.c.s + (o.c.av || 0), idDe = o => o.human ? moi() : o.cle;
  function ordre(R, vu) {
    const tous = R.all.filter(o => !(o.human && R.salon.spectateur)), M = R.mode; vu ||= tous[0]; if (!enJeu(R)) return tous;
    if (M.m === 'elim') { const el = md().el.map(x => x[0]), sorti = o => el.indexOf(idDe(o)); return tous.sort((a, b) => sorti(b) < 0 !== sorti(a) < 0 ? sorti(a) < 0 ? -1 : 1 : sorti(a) >= 0 ? sorti(b) - sorti(a) : avance(b) - avance(a)); }
    if (M.m === 'chat') { const g = duelDe(idDe(vu)) || md().g[0] || []; return tous.filter(o => g.includes(idDe(o)) || o === vu).sort((a, b) => avance(b) - avance(a)); }
    // une ligne par équipe : celui qu'on regarde pour la sienne, le coureur en piste pour l'autre
    const T = [0, 1].map(e => { const L = tous.filter(o => equipeDe(idDe(o)) === e), c = L.find(o => court(R, o)) || L.sort((a, b) => avance(b) - avance(a))[0]; return c && { o: L.includes(vu) ? vu : c, s: L.length ? Math.max(...L.filter(o => !enAttente(R, o)).map(avance), -99) : -99 }; }).filter(Boolean);
    return T.sort((a, b) => b.s - a.s).map(x => x.o);
  }
  const enAttente = (R, o) => { if (R.mode?.m !== 'relais' || !o.reseau && !o.human) return false; if (o.human) return R.mode.attend; const E = md().e[equipeDe(o.cle)]; return !!E && coureur(E, 0, md().r) !== o.cle && !mtDe(o.cle); };
  const court = (R, o) => !o.c.done && !o.cache && !enAttente(R, o);
  // Ne pas suivre une voiture garée qui attend son relais
  const visible = o => !enJeu(X.J.race) || !o.ailleurs && !enAttente(X.J.race, o);
  // En attendant le relais, la caméra suit l'équipier, puis revient à temps pour préparer le départ
  function regard(R) {
    if (!enJeu(R)) return undefined; const M = R.mode; if (M.m !== 'relais' || !M.attend || !R.parti) return undefined; const e = equipeDe(moi()), o = R.rivals.find(x => equipeDe(x.cle) === e && court(R, x) && x.aff);
    if (!o) return null; const reste = M.portes[M.a - 1] - o.c.s; M.pres = reste < Math.max(110, o.c.vf * 4.5) || M.pres && reste < 260; return M.pres ? null : o;
  }
  // Relais donné : la caméra suit d'abord l'équipier qui court, pas l'adversaire. L : voitures qu'on peut regarder
  const equipier = (R, L) => { if (!enJeu(R) || R.mode.m !== 'relais' || R.salon.spectateur) return null; const e = equipeDe(moi()); return L.find(o => equipeDe(o.cle) === e) || null; };
  const etiquette = o => !enJeu(X.J.race) ? '' : o.sorti ? X.J.race.mode.m === 'elim' ? 'éliminé' : 'relais donné' : enAttente(X.J.race, o) ? 'attend le relais' : X.J.race.mode.m === 'chat' && duelDe(o.cle)?.[0] === o.cle ? 'souris' : X.J.race.mode.m === 'chat' ? 'chat' : '';
  // Voiture à ne plus dessiner : sortie depuis un moment, ou d'un autre duel
  const effacer = o => { if (o.ailleurs || o.sorti && X.maintenant() - o.sorti > 2600) o.cache = true; };
  // Grille : au relais, l'écart entre les deux équipes part de l'endroit où chacun attend. Rend [place, distance parcourue depuis son départ]
  function placer(o, R) { if (!enJeu(R) || R.mode.m !== 'relais') return null; const id = idDe(o), e = equipeDe(id); if (e < 0) return null; let s0 = 0; if (o.human) s0 = R.mode.depuis || 0; else if (o.reseau) { const E = md().e[e], r = md().r, a = [...Array(r).keys()].findIndex(j => coureur(E, j, r) === id); s0 = a > 0 ? R.mode.portes[a - 1] : 0; } return [e, Math.max(0, o.c.s - s0)]; }

  /* ---------- fin de ma course ---------- */
  // true : ce mode a déjà dit au joueur ce qui se passe, et l'hôte sait
  const arrivee = R => !!R.mode && (R.mode.m === 'elim' && (R.mode.sorti || R.mode.gagne || !!R.humans[0].res) || R.mode.m === 'relais' && R.mode.rendu && !R.humans[0].res);
  function attente(R) {
    if (!enJeu(R)) return null; const M = R.mode, reste = R.rivals.filter(o => !o.hors && !o.c.done).map(o => X.esc(o.name));
    if (M.m === 'elim') return M.gagne ? '<b>Victoire</b><span>Dernier en piste</span>' : M.sorti ? `<b>Éliminé, ${ordinal(placesElim([...X.partie.l, ...idsIa(X.partie)], md().el).indexOf(moi()) + 1)} sur ${md().nb}</b><span>En course : ${reste.join(', ')}</span>` : null;
    if (M.m === 'chat') { const s = score(moi()); return s ? `<b>${s.moi} à ${s.lui}</b><span>${s.L.length < REPERES ? `${X.esc(nom(s.autre))} n'a pas fini` : 'Les autres duels se terminent'}</span>` : null; }
    const e = equipeDe(moi()), o = R.rivals.find(x => equipeDe(x.cle) === e && court(R, x)); return M.rendu ? `<b>${R.humans[0].res ? 'Course finie' : 'Relais donné'}</b><span>${o ? `${X.esc(o.name)} court pour les ${EQUIPES[e][0]}` : 'L\'autre équipe court encore'}</span>` : null;
  }

  /* ---------- résultats ---------- */
  // Colonne du milieu du tableau, ou null pour l'affichage ordinaire
  function mention(P, x) {
    const m = propre(P.regl.mode); if (m === 'course' || !P.md) return null; const id = x[0]; if (m === 'elim') { const s = P.md.el.find(y => y[0] === id); return s ? `passage ${s[1] + 1}` : 'en piste'; }
    if (m === 'chat') return duelDe(id)?.[0] === id ? 'souris' : 'chat'; const e = equipeDe(id); return e < 0 ? '' : x[2] ? X.J.sec(x[2]) : 'pas arrivés';
  }
  function titre(P, i) {
    const m = propre(P.regl.mode), id = moi(); if (m === 'course' || i < 0 || !P.md) return null; if (m === 'elim') return i ? `${i + 1}e sur ${P.res.length}` : 'Victoire';
    if (m === 'chat') { const g = duelDe(id), p = P.res[i][3], q = Math.max(0, ...P.res.filter(x => x[0] !== id && g?.includes(x[0]) && (g[0] === id || x[0] === g[0])).map(x => x[3])); return p > q ? 'Duel gagné' : p === q ? 'Égalité' : 'Duel perdu'; }
    return P.res[i][3] === 10 ? `Victoire des ${EQUIPES[equipeDe(id)][0]}` : P.res[i][2] ? 'Deuxièmes' : 'Pas arrivés';
  }
  const place = (P, i) => propre(P.regl.mode) === 'relais' ? P.res[i][3] === 10 ? 1 : 2 : i + 1;

  /* ---------- affichage en course ---------- */
  if (typeof document !== 'undefined' && document.head?.insertAdjacentHTML) {
    document.head.insertAdjacentHTML('beforeend', `<style>
#modeHud{position:fixed;left:50%;top:calc(4.3rem*var(--hud) + env(safe-area-inset-top));transform:translateX(-50%);z-index:3;pointer-events:none;background:var(--bande);border-top:.25rem solid var(--c,#fff);padding:.25rem 1.2rem .35rem;text-align:center;width:max-content;min-width:13rem;max-width:min(94vw,34rem);font-size:calc(.92rem*var(--hud))}.amisVoit #modeHud{top:calc(5.8rem + env(safe-area-inset-top))}.amisCourse:has(#modeHud:not([hidden])) #amisAttente.court{top:calc(10.4rem*var(--hud))}
#modeHud[hidden],body[data-ecran] #modeHud{display:none}#modeHud b{display:block;white-space:nowrap;font:italic 800 1.5em/1.1 var(--titre)}#modeHud span{color:var(--mu);font-size:.95em;white-space:nowrap}#modeHud.alerte{background:#c8231ae8}#modeHud.alerte span{color:#fff}
#modeHud .pts{display:flex;gap:.8em;justify-content:center;align-items:baseline;font:800 1.7em/1 var(--titre)}#modeHud .pts i{font:600 .6em var(--titre);color:var(--mu)}
#modeHud .cran{display:flex;gap:.2em;justify-content:center;margin:.25em 0 .1em}#modeHud .cran i{width:1.5em;height:.35em;background:#ffffff30}#modeHud .cran i.m{background:var(--bien,#4fe08a)}#modeHud .cran i.l{background:#ff6a5c}#modeHud .cran i.e{background:#ffd84a}
#modeHud .jau{position:relative;height:.8em;background:#ffffff25;margin:.35em 0 .1em}#modeHud .jau u{position:absolute;top:0;bottom:0;background:#2fd36b90}#modeHud .jau u+u{background:#2fd36b}#modeHud .jau i{position:absolute;top:-.2em;bottom:-.2em;width:.25em;background:#fff}
.tactile #modeHud{padding:.15rem 1rem .25rem;font-size:calc(.82rem*var(--hud))}
body.amisCourse:has(#modeHud:not([hidden])) .vh .ann:not(.go,.fin){top:max(27%,calc(9.8rem*var(--hud) + env(safe-area-inset-top)))}
body.tactile.amisCourse:has(#modeHud:not([hidden])) .vh .ann{top:calc(9.4rem*var(--hud) + env(safe-area-inset-top))}
.horsclasse .vh :is(.secs,.obj,.vise,.ecart),.horsclasse .drf small,.horsclasse .drift span{display:none}
.amisL .modeEq{font:600 .95rem/1 var(--titre);padding:.18rem .45rem;margin-left:.5rem;color:#0a0c12;background:var(--e)}
</style>`); document.body.insertAdjacentHTML('beforeend', '<div id="modeHud" hidden></div>');
  }
  let texte = '', quand = 0; const el = () => document.getElementById('modeHud');
  function poser(h, c, alerte) { const E = el(); E.hidden = !h; if (h !== texte) { texte = h; E.innerHTML = h; } E.style.setProperty('--c', c || '#fff'); E.classList.toggle('alerte', !!alerte); }
  const metres = d => Math.max(0, Math.round(d / 10) * 10) + ' m';
  function image(world) {
    const R = X?.J?.race, la = enJeu(R) && ['course', 'pause'].includes(X.J.phase); if (typeof document === 'undefined') return; document.body.classList.toggle('horsclasse', !!(R?.track?.base && R.salon)); portiques(la ? R : null, world); if (!la) { if (texte) poser(''); return; }
    const t = X.maintenant(); if (t - quand < 90) return; quand = t; const M = R.mode, esc = X.esc, h = R.humans[0], vu = R.salon.regarde || null;
    if (M.m === 'elim') {
      if (h.c.done && !vu) return poser(''); const o = vu || h, L = ordre(R, o).filter(x => !x.hors), k = md().el.length, i = L.indexOf(o), d = (M.portes[k] ?? R.track.LR) - o.c.s, der = i === L.length - 1 && L.length > 1 && R.parti && o.c.t > 2;
      return poser(`<b>${der ? vu ? 'Dernier' : 'Tu es dernier !' : `${L.length} en course`}</b><span>${d > 0 ? `${der ? 'Double avant la porte' : 'Le dernier sort'} dans ${metres(d)}` : 'Porte passée'}</span>`, o.dot, der && !vu);
    }
    if (M.m === 'chat') {
      const id = vu ? vu.cle : moi(), s = score(id); if (!s || h.c.done && !vu) return poser(''); const a = R.all.find(x => idDe(x) === id), b = R.all.find(x => idDe(x) === s.autre), e = a && b ? (avance(b) - avance(a)) / Math.max(8, Math.abs((s.chat ? a : b).c.vf)) * (s.chat ? 1 : -1) : 0;
      const debut = !vu && s.chat && h.c.t < AVANCE && R.parti; return poser(`<div class="pts"><i>${s.chat ? 'Chat' : 'Souris'}</i>${s.moi} <i>à</i> ${s.lui}<i>${esc(nom(s.autre))}</i></div><div class="cran">${Array.from({ length: REPERES }, (_, k) => { const x = s.L[k], p = x && (s.chat ? x.c - x.s : x.s - x.c); return `<i class="${!x ? '' : p > 0 ? 'm' : p < 0 ? 'l' : 'e'}"></i>`; }).join('')}</div><span>${debut ? 'La souris part devant…' : !b || b.cache ? 'Rival hors de vue' : e <= 0 ? 'Le chat est devant' : `Écart ${e.toFixed(1).replace('.', ',')} s`}</span>`, a?.dot);
    }
    const e = equipeDe(vu ? vu.cle : moi()), c = EQUIPES[e]?.[1], r = md().r; if (M.attend) {
      const { id, o } = avantMoi(R), d = M.portes[M.a - 1] - (o?.c.s || 0), A = Race.Allumage, pc = v => (v * 100).toFixed(1) + '%', mien = coureur(M.E, M.a - 1, r) === id && o && court(R, o); return poser(`<b>${mien ? `${esc(nom(id))} arrive, ${metres(d)}` : 'Attends ton relais'}</b><div class="jau"><u style="left:${pc(A.VERT[0])};width:${pc(A.VERT[1] - A.VERT[0])}"></u><u style="left:${pc(A.PARFAIT[0])};width:${pc(A.PARFAIT[1] - A.PARFAIT[0])}"></u><i style="left:${pc(borne(h.dep.regime, 0, .99))}"></i></div><span>Garde l'aiguille dans le vert</span>`, c, h.dep.noye > 0);
    }
    const o = vu || h, L = [0, 1].map(k => R.all.filter(x => equipeDe(idDe(x)) === k && !(x.human && R.salon.spectateur))), s = L.map(l => Math.max(-99, ...l.filter(x => !enAttente(R, x)).map(avance))), k = M.portes.findIndex(p => p > o.c.s), ec = s[e] - s[1 - e];
    if (h.c.done && !vu) return poser(''); const suite = k >= 0 && md().e[e]?.length ? coureur(md().e[e], k + 1, r) : null; poser(`<b>${EQUIPES[e]?.[0] || ''} ${ec >= 0 ? 'devant' : 'derrière'}${Math.abs(ec) > 3 ? ' de ' + metres(Math.abs(ec)) : ''}</b><span>${k < 0 ? 'Arrivée' : k >= r - 1 || !suite || suite === idDe(o) ? `Arrivée dans ${metres(R.track.LR - o.c.s)}` : `Relais à ${esc(nom(suite))} dans ${metres(M.portes[k] - o.c.s)}`}</span>`, c);
  }

  /* ---------- portiques posés sur la route, là où il n'y a pas déjà la ligne d'arrivée ---------- */
  let scene = null, pose = null, pour = null, matieres = null;
  function portiques(R, world) {
    if (pour === R) return; if (pose) { scene.remove(pose); pose.traverse(o => o.geometry?.dispose()); pose = null; } pour = R; if (!R || !world?.scene || R.mode.m === 'chat') return; const T = R.track; scene = world.scene;
    matieres ||= { montant: new THREE.MeshBasicMaterial({ color: '#12151d' }), elim: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, .35, .18) }), relais: new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, 1.9, .7) }) }; pose = new THREE.Group(); const vif = matieres[R.mode.m], vus = new Set();
    for (const s of R.mode.portes) {
      if (s >= T.LR - 1 || !T.open && Math.abs(s / T.L - Math.round(s / T.L)) < 1e-6) continue; const i = indice(T, s); if (vus.has(i)) continue; vus.add(i); const g = new THREE.Group(), l = T.hw + 1.2, boite = (x, y, z, w, h, d, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); };
      for (const c of [-1, 1]) { boite(0, 3.6, c * l, .5, 7.2, .5, matieres.montant); boite(-.28, 3.4, c * l, .08, 6, .22, vif); } boite(0, 7.3, 0, .6, .7, l * 2 + .5, matieres.montant); boite(-.34, 7.3, 0, .08, .34, l * 2, vif); boite(0, .03, 0, .5, .02, T.hw * 2, vif);
      g.position.set(T.X[i], Sim.zAt(T, T.X[i], T.Y[i], i) || 0, -T.Y[i]); g.rotation.y = Math.atan2(T.TY[i], T.TX[i]); pose.add(g);
    }
    scene.add(pose);
  }

  return { NOMS, LISTE, MOTS, EQUIPES, REPERES, propre, convient, circuits, genres, trace, indice, dernier, placesElim, duel, roles, partager, troncons, coureur, tempsEquipe, lireMt, lireMd, ecrireMd, /* règles, pour les essais */
    brancher, special, mode, refus, tirage, garderCircuit, manches, nbManches, piste, consigne, couleur, idsIa, debut, pas, juger, resultats, visible, regard, equipier, etiquette, effacer, placer, arrivee, attente, mention, titre, place, image, equipeDe };
})();
if (typeof module !== 'undefined') module.exports = Modes;
