/* La chasse aux potes : quand un autre pilote bat ton temps, le jeu te le dit au lancement et te met face à son fantôme.
   Rien de nouveau n'est enregistré avec les temps : tout se déduit de leurs dates. Sur le serveur, `calculer` tourne dans server.js (GET chasse) ;
   sans serveur, sur les temps des autres pilotes de ce navigateur.
   Une proie : { c circuit, who, id, t (son temps), moi (le mien), d (date où il m'a doublé, 0 s'il était déjà devant) }.
   Une notification par circuit, déduite de la liste : « Venge-toi de Zed » si un seul pilote m'y a doublé, « Tu t'es fait battre » s'ils sont plusieurs.
   Elle ne se ferme pas : elle part quand je suis repassé devant tous ceux qui m'ont doublé là.
   Clé gardée : 'chasse:<id du pilote>' = { vu: { 'circuit|pilote': date } }, les dépassements déjà annoncés en grand au lancement. */
const Chasse = (() => {
  const LIMITE = 400;

  /* ---------- calcul, commun au navigateur et au serveur ---------- */
  // Rejoue l'histoire de deux pilotes sur un circuit, temps après temps. Rend la date où `lui` est passé devant pour de bon, 0 s'il l'a toujours été.
  function double(moi, lui) {
    const H = [...moi.map(e => [e.date || 0, 0, e.t]), ...lui.map(e => [e.date || 0, 1, e.t])].sort((a, b) => a[0] - b[0] || a[1] - b[1]), m = [Infinity, Infinity]; let tete = -1, d = 0;
    for (const [date, q, t] of H) { if (t < m[q]) m[q] = t; if (m[q] < m[1 - q] && tete !== q) { d = q && !tete ? date : 0; tete = q; } }
    return d;
  }
  // tableaux : [[circuit, { pilote: [temps triés] }], ...]. Tous ceux qui m'ont doublé, et sur chaque circuit celui qui est juste devant moi.
  function calculer(tableaux, moi) {
    const L = [];
    for (const [c, B] of tableaux) {
      const M = B[moi]; if (!M?.length) continue; let proche = null;
      for (const who of Object.keys(B)) {
        const E = B[who]; if (who === moi || who === 'ia' || !E.length || !(E[0].t < M[0].t)) continue;
        const p = { c, who, id: E[0].id, t: E[0].t, moi: M[0].t, d: double(M, E) }; if (p.d) L.push(p); else if (!proche || p.t > proche.t) proche = p;
      }
      if (proche) L.push(proche);
    }
    return L.sort((a, b) => b.d - a.d || (a.moi - a.t) / a.moi - (b.moi - b.t) / b.moi).slice(0, LIMITE);
  }
  if (typeof document === 'undefined') return { calculer };

  /* ---------- la liste du joueur ---------- */
  const ROSE = '#ff4fa0', ROSES = [ROSE, '#ffb13d', '#5fd4ff', '#b48cff'], FRAIS = 60e3; let J, U, b, esc, brut = [], pour = '', luA = -1e9, lecture = null, occupe = false;
  const moi = () => Scores.seats[0]?.id, nom = p => Scores.name(p.who), cle = p => p.c + '|' + p.who, fiche = p => Circuits.fiche(p.c, p.c === J.track.id);
  const memoire = () => { const m = Scores.backend.get('chasse:' + moi()); return m && typeof m === 'object' && m.vu && typeof m.vu === 'object' ? m : { vu: {} }; };
  const correct = p => p && typeof p.c === 'string' && Circuits.valable(p.c) && typeof p.who === 'string' && typeof p.id === 'string' && [p.t, p.moi, p.d].every(Number.isFinite);
  function locales() {
    let L = []; try { L = Object.keys(localStorage).filter(k => k.startsWith('mcia:lb:')).map(k => k.slice(8)).filter(Circuits.valable); } catch { /* stockage interdit */ }
    return L.map(c => { const B = {}; for (const e of Scores.all(c)) (B[e.who] ||= []).push(e); return [c, B]; });
  }
  // Relit la liste. Un vieux serveur ou une panne ne se voit pas : on garde ce qu'on savait
  function relire(force) {
    const id = moi(); if (!id) return Promise.resolve(); if (id !== pour) { brut = []; pour = id; force = true; lecture = null; }
    if (lecture) return lecture; if (!force && performance.now() - luA < FRAIS) return Promise.resolve(); luA = performance.now();
    if (!Scores.online) { brut = calculer(locales(), id); return Promise.resolve(); }
    const l = lecture = (async () => {
      try {
        const r = await fetch('api/chasse?who=' + encodeURIComponent(id), { cache: 'no-store' }); if (!r.ok) return; const d = await r.json(); if (id !== moi()) return;
        for (const k in d.names) if (typeof d.names[k] === 'string') Scores.names[k] = d.names[k]; brut = (Array.isArray(d.proies) ? d.proies : []).filter(correct);
      } catch { /* serveur muet */ } finally { if (lecture === l) lecture = null; }
    })(); return l;
  }
  // Un temps fait depuis la dernière lecture compte tout de suite : la proie rattrapée disparaît
  const liste = () => moi() !== pour ? [] : brut.map(p => { const e = Scores.list(p.c, moi())[0]; return e && e.t < p.moi ? { ...p, moi: e.t } : p; }).filter(p => p.t < p.moi);
  const doubles = () => liste().filter(p => p.d), nouvelles = () => { const v = memoire().vu; return doubles().filter(p => !(v[cle(p)] >= p.d)); };
  // Les notifications, la plus récente d'abord : { c, L (ceux qui m'ont doublé là, du plus proche au plus rapide), d }
  function avis(P = doubles()) { const G = new Map(); for (const p of P) { if (!G.has(p.c)) G.set(p.c, { c: p.c, L: [], d: 0 }); const g = G.get(p.c); g.L.push(p); g.d = Math.max(g.d, p.d); } for (const g of G.values()) g.L.sort((a, b) => b.t - a.t); return [...G.values()].sort((a, b) => b.d - a.d); }
  const texte = g => g.L.length > 1 ? 'Tu t\'es fait battre' : `Venge-toi ${J.de(nom(g.L[0]))}`, combien = g => J.pluriel(g.L.length, 'pilote');
  function marquer(L) { if (!L.length) return; const m = memoire(), v = {}; for (const p of doubles()) if (m.vu[cle(p)]) v[cle(p)] = m.vu[cle(p)]; for (const p of L) v[cle(p)] = p.d; Scores.backend.set('chasse:' + moi(), { vu: v }); }

  /* ---------- face au fantôme ---------- */
  const attends = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]).catch(() => {});
  // A : ceux à passer sur ce circuit [{ p, e (son dernier temps) }], du plus proche au plus rapide ; F : ceux dont le fantôme court (quatre au plus, la piste reste lisible)
  function mission(A, F) {
    const p = A[0].p, f = fiche(p), n = A.length, qui = nom(p), chef = A[n - 1].e, dit = d => Format.ecart(f, Math.abs(d));
    return {
      type: 'chasse', solo: true, ecran: 'chasse', retour: 'Retour à la chasse', bouton: 'La chasse', titre: n > 1 ? `Revanche contre ${n} pilotes` : `Revanche contre ${qui}`, consigne: n > 1 ? `Bats-les tous : ${Format.valeur(f, chef.t)}` : `Bats ${qui} : ${Format.valeur(f, chef.t)}`,
      adversaires: () => F.map((x, i) => ({ name: nom(x.p), color: ROSES[i], entry: x.e, tag: 'pote' })),
      // une seule fois par pilote : au tour suivant, l'ancien record est déjà devant lui
      prime(h) { const k = h.recordPerso ? A.filter(x => h.res < x.e.t && !(h.old <= x.e.t)).length : 0; return k ? [k > 1 ? `${k} revanches prises` : 'Revanche prise', 60 * Math.min(k, 4)] : null; },
      bilan(j) {
        if (!(j.t < 1e8)) return { titre: n > 1 ? 'Ils restent devant' : `${qui} reste devant`, puces: [], suite: '' };
        // Mon meilleur temps compte, pas seulement ce tour : rejouer moins bien ne rend pas la place
        const nul = j.seul || !j.add?.rank && !(j.old <= j.t), mien = nul ? j.t : Math.min(j.t, j.old || Infinity), reste = A.filter(x => !(mien < x.e.t)), pris = n - reste.length, deja = !nul && j.old < chef.t && j.t >= chef.t, vise = reste[0];
        const titre = nul ? 'Tour non classé' : n === 1 ? deja ? `Tu restes devant ${qui}` : pris ? `Tu passes devant ${qui}` : `${qui} reste devant` : !reste.length ? deja ? 'Tu restes devant eux' : 'Circuit repris' : pris ? `${pris} sur ${n} derrière toi` : 'Ils restent devant';
        const puce = vise ? `Encore ${dit(mien - vise.e.t)} pour passer ${nom(vise.p)}` : deja ? `Ce tour : ${dit(j.t - chef.t)} de retard sur ${nom(A[n - 1].p)}` : `${dit(j.t - chef.t)} de mieux que ${nom(A[n - 1].p)}`;
        return { titre, or: !nul && !reste.length && !deja, puces: [puce], suite: !nul && !reste.length ? suivante(p) : '' };
      },
    };
  }
  // Circuit repris : la notification suivante, sinon celui qui est juste devant ailleurs
  const suivante = p => {
    const g = avis().find(x => x.c !== p.c); if (g) { const f = fiche(g); return b(texteH(g), 'chasser:' + esc(g.c), { s: g.L.length > 1 ? `${esc(f.nom)}, par ${combien(g)}` : `${esc(f.nom)}, à ${ecart(g.L[0])}`, c: 'deux' }); }
    const x = liste().find(x => x.c !== p.c); return x ? b(`Au tour de ${esc(nom(x))}`, 'chasser:' + esc(cle(x)), { s: `${esc(fiche(x).nom)}, à ${ecart(x)}`, c: 'deux' }) : '';
  };
  // k : 'circuit' pour tous ceux qui m'y ont doublé, 'circuit|pilote' pour un seul
  async function chasser(k) {
    if (occupe) return; const P = k.includes('|') ? liste().filter(x => cle(x) === k) : avis().find(g => g.c === k)?.L || []; if (!P.length) { Menu.maj(); return; } occupe = true; const ici = Menu.ecran, seul = P.length === 1, c = P[0].c, rate = t => { J.jouer('erreur'); Mobile.dire(t, 4000); };
    try {
      Mobile.dire(seul ? `On appelle le fantôme ${J.de(nom(P[0]))}` : 'On appelle leurs fantômes', 6000); await attends(Scores.sync(c), 5000); // classement à jour : leurs derniers temps, et mon record
      const A = P.map(p => { const e = Scores.list(c, p.who)[0]; return { p, e: !e || e.t > p.t + 1e-9 ? { id: p.id, who: p.who, t: p.t, b: 0 } : e }; }).sort((a, b) => b.e.t - a.e.t);
      let F = A.length > ROSES.length ? [...A.slice(0, ROSES.length - 1), A.at(-1)] : A; if (Scores.online) await attends(Scores.need(c, F.map(x => x.e)), 6000);
      if (Menu.ecran !== ici) return; F = F.filter(x => x.e.r || x.e.p || x.e.w); if (!F.length) { relire(true); rate(seul ? `Le fantôme ${J.de(nom(P[0]))} n'est pas arrivé. Réessaie dans un instant.` : 'Leurs fantômes ne sont pas arrivés. Réessaie dans un instant.'); return; }
      Mobile.dire('', 1); if (J.race) { J.quitter(); Menu.aller('chasse'); } await U.lancer(c, mission(A, F));
    } finally { occupe = false; }
  }

  /* ---------- écrans ---------- */
  const depuis = d => { const m = Math.max(0, Date.now() - d) / 60e3; return m < 2 ? 'à l\'instant' : m < 60 ? `il y a ${Math.round(m)} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : m < 2880 ? 'hier' : `il y a ${Math.floor(m / 1440)} jours`; };
  const ecart = p => Format.ecart(fiche(p), p.moi - p.t);
  const texteH = g => esc(texte(g));
  // Une ligne pour un circuit perdu, ou pour un pilote juste devant
  const rangee = (f, a, k, chaud, t, s, e, es, d, cl = 'proie') => `<button class="${cl} ${chaud ? 'chaud' : ''}" data-m="${f.monde}" data-a="chasser:${esc(a)}" data-k="${k}:${esc(a)}" ${d ? 'data-d' : ''}>${U.trace(f)}<span><b>${t}</b><small>${s}</small></span><em>${e}<small>${es}</small></em></button>`;
  const noms = g => { const N = g.L.map(nom), q = N.length > 3 ? [...N.slice(0, 2), `${N.length - 2} autres`] : N; return q.length > 1 ? q.slice(0, -1).join(', ') + ' et ' + q.at(-1) : q[0]; };
  const ligneC = (g, i) => { const f = fiche(g), n = g.L.length > 1; return rangee(f, g.c, 'ch', 1, texteH(g), `${esc(f.nom)}, ${n ? 'par ' + esc(noms(g)) : depuis(g.d)}`, ecart(g.L.at(-1)), 'à reprendre', !i); };
  const ligne = (p, i) => { const f = fiche(p); return rangee(f, cle(p), 'ch', 0, esc(nom(p)), esc(f.nom), ecart(p), 'devant toi', !i); };
  const ECRANS = {
    // Au lancement : le dernier affront, en grand. Les notifications, elles, restent dans les menus
    double: {
      nom: 'Tu t\'es fait doubler', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-26 * U.rem(), 0] : [0, innerHeight * .4],
      entre() { const N = nouvelles(); ECRANS.double.C = avis(N).map(g => g.c); marquer(N); }, C: [],
      html() {
        const L = avis().filter(g => ECRANS.double.C.includes(g.c)), g = L[0]; if (!g) return `<section class="col g large"><h1>Revanche prise</h1><p class="mot">Plus personne ne t'est passé devant.</p>${b('Continuer', 'va:accueil', { c: 'fort', d: 1 })}</section>`;
        const f = fiche(g), n = g.L.length, p = g.L[n - 1], reste = avis().length - 1;
        return `<section class="col g large affront" data-m="${f.monde}"><p class="sur">${depuis(g.d)}, ${esc(f.nom)}</p><h1>${n > 1 ? 'Tu t\'es fait battre' : `${esc(nom(p))} t'a doublé`}</h1><div class="duel">${U.trace(f)}<dl><div class="lui"><dt>${n > 1 ? combien(g) : esc(nom(p))}</dt><dd>${Format.valeur(f, p.t)}</dd></div><div><dt>Toi</dt><dd>${Format.valeur(f, p.moi)}</dd></div></dl></div>
          ${b(n > 1 ? 'Revanche' : texteH(g), 'chasser:' + esc(g.c), { c: 'fort', d: 1, s: `${ecart(p)} à reprendre` })}${reste ? b(reste === 1 ? '1 autre circuit perdu' : `${reste} autres circuits perdus`, 'va:chasse', { s: 'Choisis ta revanche' }) : ''}${b('Plus tard', 'va:accueil', { c: 'fin' })}</section>`;
      },
    },
    chasse: {
      nom: 'Chasse aux potes', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-26 * U.rem(), 0] : [0, innerHeight * .4],
      entre() { marquer(nouvelles()); relire().then(() => { if (Menu.ecran === 'chasse') { marquer(nouvelles()); Menu.maj(); } }); },
      html() {
        const D = avis(), A = liste().filter(p => !p.d), n = D.length + A.length;
        return `<section class="col g large chasse" data-defile><h1>Chasse aux potes</h1><p class="mot">${D.length ? 'Un circuit reste ici tant que tu n\'as pas repris ta place.' : n ? 'Choisis ta proie : tu cours seul contre son fantôme.' : Scores.online ? 'Personne devant toi sur tes circuits. Dès qu\'un autre pilote bat un de tes temps, le jeu te prévient ici.' : 'Personne devant toi. Ici, seuls les pilotes de ce navigateur comptent : ajoute un pseudo en écran partagé, ou jouez sur le même serveur.'}</p>
          ${D.length ? `<h2>Tes revanches</h2><div class="proies">${D.map(ligneC).join('')}</div>` : ''}${A.length ? `<h2>Juste devant toi</h2><div class="proies">${A.map((p, i) => ligne(p, i + D.length)).join('')}</div>` : ''}${n ? '' : b('Choisir un circuit', 'va:circuits', { c: 'fort', d: 1 })}</section>`;
      },
    },
  };
  const STYLE = `.proies{display:grid;gap:.35rem}.proie{display:grid;grid-template-columns:4.2rem minmax(0,1fr) auto;gap:.9rem;align-items:center;width:100%;min-height:3.6rem;padding:.35rem .9rem;background:var(--creux);border-left:.35rem solid #ffffff30;text-align:left}.proie.chaud{border-color:var(--acc)}.proie:hover{background:#2b3142}.proie .trace{width:4.2rem;height:2.7rem}.proie span{display:grid;min-width:0}.proie b{font-size:1.3rem;line-height:1.1;overflow-wrap:anywhere}.proie small{color:var(--mu);font:450 .95rem/1.2 Saira,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.proie em{display:grid;justify-items:end;font:italic 800 1.35rem/1.1 var(--titre);white-space:nowrap}
.proie:focus{outline:.2rem solid #fff;outline-offset:-.1rem}[data-dev=souris] .proie:focus,[data-dev=tactile] .proie:focus{outline:none}.chasse{overflow:auto!important}.chasse>*{flex:none}
.affront h1{overflow-wrap:anywhere}.duel{display:grid;grid-template-columns:9rem minmax(0,1fr);gap:1.2rem;align-items:center}.duel .trace{width:9rem;height:6.5rem}.duel dl{display:grid;gap:.3rem}.duel dl div{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;color:var(--mu)}.duel dt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.duel dd{font:italic 800 1.7rem/1.1 var(--titre);white-space:nowrap}.duel .lui{color:#fff}.duel .lui dd{font-size:2.4rem;color:var(--acc)}
@media(max-height:480px){.affront{gap:.4rem!important;padding-top:.7rem!important}.affront h1{font-size:2.2rem}.affront .b{min-height:44px}.duel{grid-template-columns:6rem minmax(0,1fr)}.duel .trace{width:6rem;height:4rem}.duel .lui dd{font-size:1.9rem}}@media(max-width:760px) and (min-height:481px){#ecran.e-double>.g,#ecran.e-chasse>.g{margin-top:30vh}}
#fiche .cloche{padding:0 .9rem;gap:.45rem;color:#fff;justify-content:center}#fiche .cloche::before{background:#c81e6c}#fiche .cloche:hover::before{background:#e0307f}#fiche .cloche svg{width:1.5rem;height:1.5rem;flex:none}#fiche .cloche b{font:italic 800 1.5rem/1 var(--titre)}.cloche.neuf svg{animation:cloche .5s ease-in-out 4;transform-origin:50% 10%}@keyframes cloche{0%,100%{rotate:0deg}25%{rotate:18deg}75%{rotate:-18deg}}
.notifs{position:absolute;right:1.8rem;top:5.6rem;width:23rem;display:grid;gap:.45rem}.notif{display:grid;grid-template-columns:3.2rem minmax(0,1fr) auto;gap:.7rem;align-items:center;min-height:max(3.5rem,48px);padding:.3rem 1rem;position:relative;isolation:isolate;text-align:left}.notif::before{content:'';position:absolute;inset:0;z-index:-1;background:var(--bande);border-left:.4rem solid #ff4fa0;transform:skewX(var(--pente))}.notif:hover::before{background:#2c2233}.notif .trace{width:3.2rem;height:2.3rem}.notif span{display:grid;min-width:0}.notif b{font-size:1.3rem;line-height:1.05;overflow-wrap:anywhere}.notif small{color:var(--mu);font:450 .95rem/1.2 Saira,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.notif em{font:italic 800 1.2rem/1 var(--titre);white-space:nowrap}.notif em small{display:none}.notif.tout{grid-template-columns:1fr;min-height:44px;text-align:center}[data-dev=clavier] .notif:focus,[data-dev=manette] .notif:focus{outline:.2rem solid #fff;outline-offset:.1rem}#ecran.entre>.notifs{animation-name:entreD}
.carte .perdu{position:absolute;left:1rem;bottom:2.45rem;max-width:calc(100% - 2rem);padding:.18rem .6rem;background:#c81e6c;color:#fff;font:italic 800 1rem/1.15 var(--titre);transform:skewX(-6deg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-height:480px){#fiche .cloche{min-height:44px}#ecran:has(.notifs)>.pile.grand{width:calc(62% - 1.7rem)}#ecran:has(.notifs) .duo.cree .b{padding:0 .3rem 0 .9rem}#ecran:has(.notifs) .duo.cree small{font-size:.82rem;letter-spacing:-.01em}.carte:has(.perdu) .trace{translate:3.9rem}.carte .perdu{max-width:7.8rem;bottom:2.6rem}.notifs{top:4.3rem;right:calc(1.3rem);width:calc(38% - 2.4rem);gap:.4rem}.notif{padding:.25rem .8rem;gap:.6rem;grid-template-columns:2.4rem minmax(0,1fr) auto}.notif .trace{width:2.4rem;height:2rem}.notif b{font-size:1.2rem}}
@media(max-width:760px) and (min-height:481px){#fiche .cloche{padding:0 .8rem;min-height:44px}#fiche:has(.cloche) .nm{display:none}#haut:has(.cloche) .petitlogo{font-size:min(1.3rem,4.1vw)}#ecran.e-accueil:has(.notifs)>.pile.grand{margin-top:max(36vh,17rem)}#ecran>.notifs{position:absolute;left:1.2rem;right:.9rem;top:4.5rem}}@media(max-height:480px) and (max-width:720px){#ecran:has(.notifs) .duo.cree small{display:none}}`;

  /* ---------- branchements : menu.js et salon.js ---------- */
  // Premier écran du joueur : l'affront s'il y en a un nouveau, sinon rien de spécial
  const accueil = () => nouvelles().length ? 'double' : '';
  // Dans l'accueil : une notification par circuit perdu, jusqu'à la revanche
  function notifs() {
    const L = avis(); if (!L.length) return ''; const V = L.length > 3 ? L.slice(0, 2) : L;
    return `<section class="notifs" aria-label="Tes revanches">${V.map(g => { const f = fiche(g), n = g.L.length > 1; return rangee(f, g.c, 'nt', 0, texteH(g), n ? `${esc(f.nom)}, par ${combien(g)}` : esc(f.nom), ecart(g.L.at(-1)), '', 0, 'notif'); }).join('')}${L.length > V.length ? `<button class="notif tout" data-a="va:chasse" data-k="nt+"><b>${L.length - V.length} autres circuits à reprendre</b></button>` : ''}</section>`;
  }
  // En haut de tous les menus : la cloche et le nombre de circuits à reprendre. Pas pendant un salon, elle en ferait sortir
  let sonne = 0; function cloche() {
    const n = Menu.ecran === 'chasse' || typeof Salon !== 'undefined' && Salon.actif() ? 0 : avis().length, neuf = n > sonne; if (Menu.ecran !== 'chasse') sonne = n; const t = J.pluriel(n, 'circuit') + ' à reprendre';
    return n ? `<button class="cloche ${neuf ? 'neuf' : ''}" data-a="va:chasse" data-hors aria-label="${t}" title="${t}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v4.6L3.4 17.4h17.2l-2.1-3.8V9A6.5 6.5 0 0 0 12 2.5zM9.4 19a2.7 2.7 0 0 0 5.2 0z" fill="currentColor"/></svg><b>${n}</b></button>` : '';
  }
  // Sur la carte d'un circuit
  let carnet = null; const marque = c => { if (!carnet) { carnet = avis(); Promise.resolve().then(() => { carnet = null; }); } /* un seul calcul pour toute la bande */ const g = carnet.find(x => x.c === c); return g ? `<i class="perdu">${texteH(g)}</i>` : ''; };
  // Dans « À ta portée », quand personne ne m'a doublé : celui qui est juste devant
  function carte() {
    const p = doubles().length ? null : liste()[0]; if (!p) return ''; const f = fiche(p);
    return `<button class="but" data-a="chasser:${esc(cle(p))}" data-k="butC"><i class="pastille" style="background:${ROSE}"></i><span><small>${esc(f.nom)}, ${ecart(p)}</small><b>Rattrape ${esc(nom(p))}</b></span></button>`;
  }
  // Dans « Jouer avec des amis », sur les écrans bas où « À ta portée » n'est pas affiché
  const bouton = () => { if (innerHeight > 480) return ''; const n = avis().length, L = liste(); return b('Chasse aux potes', 'va:chasse', { s: n ? `${J.pluriel(n, 'circuit')} à reprendre` : L.length ? `${esc(nom(L[0]))} est juste devant toi` : 'Leurs fantômes, quand ils te doublent' }); };
  // Après n'importe quelle course : les potes qu'on vient de passer sans le chercher
  const passes = (j, f) => !j.record || !j.old ? [] : brut.filter(p => p.c === f.id && pour === j.id && p.t < j.old && j.t < p.t).slice(0, 2).map(p => `Tu passes devant ${nom(p)}`);
  // La liste a changé pendant qu'on est dans les menus : la cloche et l'accueil suivent tout de suite
  let vue = ''; function montrer() { const v = JSON.stringify(avis().map(g => [g.c, g.L.map(p => p.who)])); if (v === vue || !Menu.ecran || J.race) return; vue = v; if (Menu.ecran === 'accueil') Menu.maj(); else Menu.tete(); }
  // Un dépassement appris pendant que le jeu est ouvert : un mot dans les menus, jamais en course
  let dits = new Set(); async function veiller() {
    if (!J || document.hidden || !moi() || J.race) return; await relire(); if (!Menu.ecran || J.race || Menu.ecran === 'titre' || /^amis|^double$/.test(Menu.ecran)) return;
    montrer(); const N = nouvelles().filter(x => !dits.has(cle(x) + x.d)); if (!N.length) return; for (const x of N) dits.add(cle(x) + x.d); if (Menu.ecran === 'chasse') return;
    const g = avis().find(g => g.c === N[0].c); Mobile.dire(g.L.length > 1 ? `Tu t'es fait battre : ${fiche(g).nom}.` : `${nom(g.L[0])} vient de te doubler : ${fiche(g).nom}.`, 6000);
  }
  function init(j) {
    J = j; U = Menu.outils; ({ b, esc } = U); Object.assign(U.ecrans, ECRANS); U.actions.chasser = k => chasser(k); const s = document.createElement('style'); s.textContent = STYLE; document.head.append(s);
    setTimeout(() => relire().then(montrer), 0); setInterval(veiller, 20e3); document.addEventListener('visibilitychange', veiller);
  }
  return { calculer, init, relire, liste, avis, nouvelles, accueil, notifs, cloche, marque, carte, bouton, passes, veiller };
})();
if (typeof module !== 'undefined') module.exports = Chasse;
