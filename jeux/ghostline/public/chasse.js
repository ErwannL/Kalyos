/* La chasse aux potes : quand un autre pilote bat ton temps, le jeu te le dit au lancement et te met face à son fantôme.
   Rien de nouveau n'est enregistré avec les temps : tout se déduit de leurs dates. Sur le serveur, `calculer` tourne dans server.js (GET chasse) ;
   sans serveur, sur les temps des autres pilotes de ce navigateur.
   Une proie : { c circuit, who, id, t (son temps), moi (le mien), d (date où il m'a doublé, 0 s'il était déjà devant) }.
   Clé gardée : 'chasse:<id du pilote>' = { vu: { 'circuit|pilote': date } }, les dépassements déjà annoncés. */
const Chasse = (() => {
  const LIMITE = 60;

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
  const ROSE = '#ff4fa0', FRAIS = 60e3; let J, U, b, esc, brut = [], pour = '', luA = -1e9, lecture = null, occupe = false;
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
  function marquer(L) { if (!L.length) return; const m = memoire(), v = {}; for (const p of doubles()) if (m.vu[cle(p)]) v[cle(p)] = m.vu[cle(p)]; for (const p of L) v[cle(p)] = p.d; Scores.backend.set('chasse:' + moi(), { vu: v }); }

  /* ---------- face au fantôme ---------- */
  const attends = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]).catch(() => {});
  function mission(p, e) {
    const f = fiche(p), qui = nom(p);
    return {
      type: 'chasse', solo: true, ecran: 'chasse', retour: 'Retour à la chasse', bouton: 'La chasse', titre: `Revanche contre ${qui}`, consigne: `Bats ${qui} : ${Format.valeur(f, e.t)}`,
      adversaires: () => [{ name: qui, color: ROSE, entry: e, tag: 'pote' }],
      // une seule fois : au tour suivant, l'ancien record est déjà devant
      prime: h => h.recordPerso && h.res < e.t && !(h.old <= e.t) ? ['Revanche prise', 60] : null,
      bilan(j) {
        if (!(j.t < 1e8)) return { titre: `${qui} reste devant`, puces: [], suite: '' }; const nul = j.seul || !j.add?.rank && !(j.old <= j.t), devant = j.t < e.t, d = Format.ecart(f, j.t - e.t);
        return { titre: nul ? 'Tour non classé' : devant ? `Tu passes devant ${qui}` : `${qui} reste devant`, or: devant && !nul, puces: [devant ? `${d} de mieux que ${qui}` : `Encore ${d} pour passer ${qui}`], suite: devant && !nul ? suivante(p) : '' };
      },
    };
  }
  const suivante = p => { const n = liste().find(x => cle(x) !== cle(p)); return n ? b(`Au tour de ${esc(nom(n))}`, 'chasser:' + cle(n), { s: `${esc(fiche(n).nom)}, à ${Format.ecart(fiche(n), n.moi - n.t)}`, c: 'deux' }) : ''; };
  async function chasser(k) {
    if (occupe) return; const p = liste().find(x => cle(x) === k); if (!p) { Menu.maj(); return; } occupe = true; const ici = Menu.ecran, rate = t => { J.jouer('erreur'); Mobile.dire(t, 4000); };
    try {
      Mobile.dire(`On appelle le fantôme ${J.de(nom(p))}`, 6000); await attends(Scores.sync(p.c), 5000); // classement à jour : son dernier temps, et mon record
      let e = Scores.list(p.c, p.who)[0]; if (!e || e.t > p.t + 1e-9) e = { id: p.id, who: p.who, t: p.t, b: 0 }; if (Scores.online) await attends(Scores.need(p.c, [e]), 6000);
      if (Menu.ecran !== ici) return; if (!(e.r || e.p || e.w)) { relire(true); rate(`Le fantôme ${J.de(nom(p))} n'est pas arrivé. Réessaie dans un instant.`); return; }
      Mobile.dire('', 1); if (J.race) { J.quitter(); Menu.aller('chasse'); } await U.lancer(p.c, mission(p, e));
    } finally { occupe = false; }
  }

  /* ---------- écrans ---------- */
  const depuis = d => { const m = Math.max(0, Date.now() - d) / 60e3; return m < 2 ? 'à l\'instant' : m < 60 ? `il y a ${Math.round(m)} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : m < 2880 ? 'hier' : `il y a ${Math.floor(m / 1440)} jours`; };
  const ecart = p => Format.ecart(fiche(p), p.moi - p.t);
  const ligne = (p, i) => { const f = fiche(p); return `<button class="proie ${p.d ? 'chaud' : ''}" data-m="${f.monde}" data-a="chasser:${esc(cle(p))}" data-k="ch:${esc(cle(p))}" ${i ? '' : 'data-d'}>${U.trace(f)}<span><b>${esc(nom(p))}</b><small>${esc(f.nom)}${p.d ? `, ${depuis(p.d)}` : ''}</small></span><em>${ecart(p)}<small>${p.d ? 'à reprendre' : 'devant toi'}</small></em></button>`; };
  const ECRANS = {
    // Au lancement : le dernier affront, en grand
    double: {
      nom: 'Tu t\'es fait doubler', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-26 * U.rem(), 0] : [0, innerHeight * .4],
      entre() { ECRANS.double.L = nouvelles(); marquer(ECRANS.double.L); }, L: [],
      html() {
        const L = ECRANS.double.L.filter(p => liste().some(x => cle(x) === cle(p))), p = L[0]; if (!p) return `<section class="col g large"><h1>Revanche prise</h1><p class="mot">Plus personne ne t'est passé devant.</p>${b('Continuer', 'va:accueil', { c: 'fort', d: 1 })}</section>`;
        const f = fiche(p), qui = [...new Set(L.slice(1).map(x => x.who))];
        return `<section class="col g large affront" data-m="${f.monde}"><p class="sur">${depuis(p.d)}, ${esc(f.nom)}</p><h1>${esc(nom(p))} t'a doublé</h1><div class="duel">${U.trace(f)}<dl><div class="lui"><dt>${esc(nom(p))}</dt><dd>${Format.valeur(f, p.t)}</dd></div><div><dt>Toi</dt><dd>${Format.valeur(f, p.moi)}</dd></div></dl></div>
          ${b('Revanche', 'chasser:' + esc(cle(p)), { c: 'fort', d: 1, s: `${ecart(p)} à reprendre` })}${L.length > 1 ? b(L.length === 2 ? '1 autre temps battu' : `${L.length - 1} autres temps battus`, 'va:chasse', { s: qui.length > 1 ? `par ${J.pluriel(qui.length, 'pilote')}` : 'par ' + esc(Scores.name(qui[0])) }) : ''}${b('Plus tard', 'va:accueil', { c: 'fin' })}</section>`;
      },
    },
    chasse: {
      nom: 'Chasse aux potes', plateau: 'vitrine', parent: 'accueil', cadre: () => U.deux() ? [-26 * U.rem(), 0] : [0, innerHeight * .4],
      entre() { marquer(nouvelles()); relire().then(() => { if (Menu.ecran === 'chasse') { marquer(nouvelles()); Menu.maj(); } }); },
      html() {
        const L = liste(), D = L.filter(p => p.d), A = L.filter(p => !p.d);
        return `<section class="col g large chasse" data-defile><h1>Chasse aux potes</h1><p class="mot">${L.length ? 'Choisis ta proie : tu cours seul contre son fantôme.' : Scores.online ? 'Personne devant toi sur tes circuits. Dès qu\'un autre pilote bat un de tes temps, le jeu te prévient ici.' : 'Personne devant toi. Ici, seuls les pilotes de ce navigateur comptent : ajoute un pseudo en écran partagé, ou jouez sur le même serveur.'}</p>
          ${D.length ? `<h2>Ils t'ont doublé</h2><div class="proies">${D.map((p, i) => ligne(p, i)).join('')}</div>` : ''}${A.length ? `<h2>Juste devant toi</h2><div class="proies">${A.map((p, i) => ligne(p, i + D.length)).join('')}</div>` : ''}${L.length ? '' : b('Choisir un circuit', 'va:circuits', { c: 'fort', d: 1 })}</section>`;
      },
    },
  };
  const STYLE = `.proies{display:grid;gap:.35rem}.proie{display:grid;grid-template-columns:4.2rem minmax(0,1fr) auto;gap:.9rem;align-items:center;width:100%;min-height:3.6rem;padding:.35rem .9rem;background:var(--creux);border-left:.35rem solid #ffffff30;text-align:left}.proie.chaud{border-color:var(--acc)}.proie:hover{background:#2b3142}.proie .trace{width:4.2rem;height:2.7rem}.proie span{display:grid;min-width:0}.proie b{font-size:1.3rem;line-height:1.1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.proie small{color:var(--mu);font:450 .95rem/1.2 Saira,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.proie em{display:grid;justify-items:end;font:italic 800 1.35rem/1.1 var(--titre);white-space:nowrap}
.proie:focus{outline:.2rem solid #fff;outline-offset:-.1rem}[data-dev=souris] .proie:focus,[data-dev=tactile] .proie:focus{outline:none}.chasse{overflow:auto!important}.chasse>*{flex:none}
.affront h1{overflow-wrap:anywhere}.duel{display:grid;grid-template-columns:9rem minmax(0,1fr);gap:1.2rem;align-items:center}.duel .trace{width:9rem;height:6.5rem}.duel dl{display:grid;gap:.3rem}.duel dl div{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;color:var(--mu)}.duel dt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.duel dd{font:italic 800 1.7rem/1.1 var(--titre);white-space:nowrap}.duel .lui{color:#fff}.duel .lui dd{font-size:2.4rem;color:var(--acc)}
@media(max-height:480px){.affront{gap:.4rem!important;padding-top:.7rem!important}.affront h1{font-size:2.2rem}.affront .b{min-height:44px}.duel{grid-template-columns:6rem minmax(0,1fr)}.duel .trace{width:6rem;height:4rem}.duel .lui dd{font-size:1.9rem}}@media(max-width:760px) and (min-height:481px){#ecran.e-double>.g,#ecran.e-chasse>.g{margin-top:30vh}}`;

  /* ---------- branchements : menu.js et salon.js ---------- */
  // Premier écran du joueur : l'affront s'il y en a un nouveau, sinon rien de spécial
  const accueil = () => nouvelles().length ? 'double' : '';
  // Dans « À ta portée »
  function carte() {
    const L = liste(), p = L[0]; if (!p) return ''; const n = L.filter(x => x.d).length, f = fiche(p);
    return `<button class="but" data-a="${n > 1 ? 'va:chasse' : 'chasser:' + esc(cle(p))}" data-k="butC"><i class="pastille" style="background:${ROSE}"></i><span><small>${esc(f.nom)}, ${ecart(p)}</small><b>${n > 1 ? `${n} temps à reprendre` : p.d ? `Prends ta revanche sur ${esc(nom(p))}` : `Rattrape ${esc(nom(p))}`}</b></span></button>`;
  }
  // Dans « Jouer avec des amis », sur les écrans bas où « À ta portée » n'est pas affiché
  const bouton = () => { if (innerHeight > 480) return ''; const n = doubles().length, L = liste(); return b('Chasse aux potes', 'va:chasse', { s: n ? `${n} temps à reprendre` : L.length ? `${esc(nom(L[0]))} est juste devant toi` : 'Leurs fantômes, quand ils te doublent' }); };
  // Après n'importe quelle course : les potes qu'on vient de passer sans le chercher
  const passes = (j, f) => !j.record || !j.old ? [] : brut.filter(p => p.c === f.id && pour === j.id && p.t < j.old && j.t < p.t).slice(0, 2).map(p => `Tu passes devant ${nom(p)}`);
  // Un dépassement appris pendant que le jeu est ouvert : un mot dans les menus, jamais en course
  let dits = new Set(); async function veiller() {
    if (!J || document.hidden || !moi() || J.race) return; await relire(); if (!Menu.ecran || J.race || Menu.ecran === 'titre' || /^amis|^double$/.test(Menu.ecran)) return;
    if (Menu.ecran === 'accueil' && brut !== vuBrut) { vuBrut = brut; Menu.maj(); } const p = nouvelles().find(x => !dits.has(cle(x) + x.d)); if (p) { for (const x of nouvelles()) dits.add(cle(x) + x.d); if (Menu.ecran !== 'chasse') Mobile.dire(`${nom(p)} vient de te doubler : ${fiche(p).nom}.`, 6000); }
  }
  let vuBrut = brut;
  function init(j) {
    J = j; U = Menu.outils; ({ b, esc } = U); Object.assign(U.ecrans, ECRANS); U.actions.chasser = k => chasser(k); const s = document.createElement('style'); s.textContent = STYLE; document.head.append(s);
    setTimeout(relire, 0); setInterval(veiller, 20e3); document.addEventListener('visibilitychange', veiller);
  }
  return { calculer, init, relire, liste, nouvelles, accueil, carte, bouton, passes, veiller };
})();
if (typeof module !== 'undefined') module.exports = Chasse;
