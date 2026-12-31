/* Boucle de jeu : circuit, entraînement des IA, course, affichage tête haute, caméras, sons, sauvegarde.
   Les écrans sont dans menu.js, la progression dans profil.js. */
{
  const $ = id => document.getElementById(id), DT = Sim.DT, AI = '#ffd21f', BOSS = '#b45cff';
  const store = Scores.backend, { b64, f32 } = Race;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), pluriel = (n, m) => n + ' ' + m + (n > 1 ? 's' : '');
  // Résultats du circuit chargé : des temps, ou des points en mode drift au score (voir Format dans profil.js)
  const { sec, nombre } = Format, val = (t, d) => Format.valeur(track, t, d), signe = (d, n) => Format.signe(track, d, n);
  const de = n => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(n) ? 'd\'' : 'de ') + n;
  // Modules facultatifs : le jeu tourne aussi sans eux
  const SON = typeof Son !== 'undefined' ? Son : null, CINE = typeof Cinema !== 'undefined' ? Cinema : null, GAR = typeof Garage !== 'undefined' ? Garage : null, AMIS = typeof Salon !== 'undefined' ? Salon : null, DEP = typeof Depart !== 'undefined' ? Depart : null, ECOLE = typeof Ecole !== 'undefined' ? Ecole : null, COUP = typeof Coups !== 'undefined' ? Coups : null, CHAP = typeof Chapeaux !== 'undefined' ? Chapeaux : null, SEC = typeof Secours !== 'undefined' ? Secours : null, LIGUE = typeof Ligue !== 'undefined' ? Ligue : null, ENVIE = typeof Envie !== 'undefined' ? Envie : null;
  const son = (f, ...a) => { try { SON?.[f]?.(...a); } catch (e) { console.warn('son', e.message); } }, jouer = (nom, o) => son('jouer', nom, o);

  let world;
  try { world = World($('view')); } catch (e) { console.error(e); $('err').hidden = false; $('load').hidden = true; throw e; }

  /* ---------- réglages ---------- */
  const REG = Object.assign({ cam: 'suivre', vib: true, hud: 1, calme: false, touches: true, intro: true, equipe: true, volant: 'glisse', sens: 1, gazAuto: true, tourne: true, aide: 'normale', gaucher: false, pads: {}, guide: false, vol: {} }, (r => r && typeof r === 'object' && !Array.isArray(r) ? r : {})(store.get('reglages')));
  // Réglages abîmés : retour à la valeur d'origine
  { const ok = (k, L, d) => { if (!L.includes(REG[k])) REG[k] = d; }; ok('hud', [.85, 1, 1.2], 1); ok('sens', [.7, 1, 1.4], 1); ok('volant', ['glisse', 'boutons', 'incline'], 'glisse'); for (const k of ['camera', 'pads', 'vol', 'doigt']) if (typeof REG[k] !== 'object' || Array.isArray(REG[k])) REG[k] = {}; for (const k in REG.vol) REG.vol[k] = Number.isFinite(REG.vol[k]) ? Math.max(0, Math.min(100, REG.vol[k])) : undefined; REG.vol = JSON.parse(JSON.stringify(REG.vol || {})); }
  if (!Pilotage.AIDES[REG.aide]) REG.aide = 'normale'; // avant la 8.2 : 0, 1 ou 2, pour le doigt seulement
  REG.camera = { ...Regard.DEFAUT, ...REG.camera }; if (!Regard.VUES[REG.cam]) REG.cam = 'suivre';
  REG.muet = !!REG.muet; REG.vol = { general: 80, musique: 70, moteurs: 80, effets: 85, menus: 70, ...REG.vol };
  // Téléphone ou tablette : vrai dès le départ si l'écran est tactile, puis suit ce que le joueur utilise vraiment
  let tactile = matchMedia('(pointer:coarse)').matches; const etroit = matchMedia('(max-width:760px) and (min-height:481px)');
  function modeTactile(v) { if (tactile === v && document.body.classList.contains('tactile') === v) return; tactile = v; document.body.classList.toggle('tactile', v); commandes(); layout(); }
  const calmeSys = matchMedia('(prefers-reduced-motion:reduce)').matches, calme = () => REG.calme || calmeSys;
  Passage.init({ world, vue: $('view'), calme, son: (f, ...a) => son(f, ...a) });
  const glisser = (ms, vers) => !calme() && !!world.glisser?.(ms, vers); // glissade de caméra, ou faux : il faut alors un volet
  let auto = /^([0-3]|auto)$/.test(store.get('q')) ? store.get('q') : 'auto', slow = 0, simMs = 0, wasSet = false;
  function setQ(q) { auto = q; slow = 0; store.set('q', q); if (q !== 'auto') world.quality(+q); else if (wasSet) world.quality(world.profil?.conseil ?? (tactile || innerWidth < 800 ? 1 : 3)); wasSet = true; }
  // Qualité changée au menu : le choix s'affiche tout de suite, l'image se refait une fois le choix posé, derrière le rideau
  let qualiteT = 0;
  function choisirQ(q) {
    auto = q; slow = 0; store.set('q', q); clearTimeout(qualiteT); qualiteT = setTimeout(() => {
      if (enCharge || chantier) { qualiteT = setTimeout(() => choisirQ(auto), 400); return; }
      const q = auto === 'auto' ? world.profil?.conseil ?? (tactile || innerWidth < 800 ? 1 : 3) : +auto; if (q === world.level) return; const baisse = q < world.level && !!world.descendre; if (baisse) Mobile.dire('La nouvelle qualité se prépare, tu peux continuer.', 3500); else Passage.rideau(`<h2>Qualité</h2>`);
      setTimeout(async () => { try { if (baisse && await world.descendre(q) || q === world.level || enCharge || chantier) return; if (baisse) Passage.rideau(`<h2>Qualité</h2>`); if (world.quality(q, true) === true) await decor(); else await world.prechauffer?.(() => {}); } finally { last = performance.now(); slow = frame = 0; if (!enCharge && !chantier) Passage.rideau(null); } }, baisse ? 0 : 200);
    }, 320);
  }
  function appliquer() {
    document.body.classList.toggle('calme', calme()); if (REG.cam !== camReg) { camMode = camReg = REG.cam; if (race) snap = true; } Regard.regler(REG.camera); Object.assign(Input.Tactile.o, { mode: REG.volant, sens: REG.sens, gaz: REG.gazAuto, vib: REG.vib });
    Equipe.activer(REG.equipe); commandes(); layout(); store.set('reglages', REG);
    volumes(); son('silencieux', !!REG.silencieux);
  }
  // Son coupé (touche M, ou menu Pause) : les volumes choisis sont gardés
  function volumes() { for (const k in REG.vol) son('volume', k, k === 'general' && REG.muet ? 0 : REG.vol[k] / 100); }
  function muet() { REG.muet = !REG.muet; appliquer(); jouer('onglet'); Mobile.dire(REG.muet ? 'Son coupé. M pour le remettre.' : 'Son rétabli.', 1800); if (['pause', 'reglages'].includes(Menu.ecran)) Menu.maj(); }

  // Affiche les commandes tactiles qui servent : seulement pendant la conduite, et pour un pilote qui n'a pas choisi autre chose
  function commandes(on = phase === 'course' && race && !race.over) {
    const v = !!(on && tactile && race.humans.some(h => h.dev === 'tout')); Input.Tactile.o.actif = v; if (!v) Input.Tactile.lacher(); if (Mobile.pret) Mobile.commandes(v);
  }

  /* ---------- circuit + entraîneur ---------- */
  let track, T, lineFor = null, follow = null, demo = null, bases = 0, tournants = [], reperes = [];
  let parked = [], kept = null, picked = null, filter = 'tous', mapBase = null, chartGen = -1, camMode = REG.cam, camReg = REG.cam, snap = true;
  let phase = 'menu', race = null, views = [], mission = null, replay = null, res = null;   // phase : menu, labo, intro, course, pause, fin, revoir
  let speed = 3, showLine = true, showRays = true, lineAt = 0;

  // Piste de l'éditeur pas encore publiée : on la court, mais rien n'est gardé (ni temps, ni IA, ni dernier circuit)
  const brouillon = () => typeof Pistes !== 'undefined' && Pistes.brouillon(track.id);
  // Deux familles d'IA : les spécialistes, propres à chaque circuit, et l'universelle, un cerveau commun qui se règle un peu sur chaque circuit. Une seule s'entraîne à la fois (T.uni : l'universelle).
  const UNI = '#c58bff'; let modeU = store.get('ia:mode') === 'univ';
  function pack() {
    if (!T || brouillon()) return; if (T.uni) { const r = T.record; store.set('tu:' + track.id, r && { v: Sim.UNIV.v, gen: T.gen, fit: T.champFit, hor: T.hor, rap: T.rap, champ: b64(T.champ), rec: { gen: r.gen, time: r.time, w: b64(r.w) } }); return; } const all = new Float32Array(T.n * T.nw); T.pop.forEach((w, i) => all.set(w, i * T.nw));
    const R = T.records, keep = R.length < 3 ? R : [R[0], R[R.length >> 1], R[R.length - 1]];
    store.set('t:' + track.id, { gen: T.gen, hist: T.hist, fit: T.champFit, hor: T.hor, rap: T.rap, champ: T.champ && b64(T.champ), pop: b64(all), rec: keep.map(r => ({ gen: r.gen, time: r.time, w: b64(r.w) })) });
  }
  // Champions d'autres circuits : les IA d'un circuit neuf partent de leur expérience
  function experience() {
    const L = [], ids = [...Circuits.TOUS].sort((a, b) => (Sim.TRACKS[b].theme === track.theme) - (Sim.TRACKS[a].theme === track.theme) || !!Sim.TRACKS[b].drift - !!Sim.TRACKS[a].drift);
    for (const id of ids) {
      if (id === track.id || L.length > 7) continue; const d = store.get('t:' + id);
      // le champion gardé, sinon ceux du classement : le premier dont le cerveau a la bonne taille
      for (const brut of [d?.rec?.length && d.champ, ...Scores.list(id, 'ia').map(e => e.w)]) if (brut) try { const w = f32(brut); if (w.length === track.nw) { L.push(w); break; } } catch { /* sauvegarde abîmée : on s'en passe */ }
    }
    return L;
  }
  // Ce que l'universelle a gagné sur ce circuit ; rien si elle n'y a pas encore bouclé un tour, ou si le cerveau commun a changé depuis
  function etatU(fresh) {
    const d = !fresh && store.get('tu:' + track.id); if (d?.v === Sim.UNIV.v) try { const w = f32(d.champ), rw = f32(d.rec.w); if (w.length === Sim.NWA && rw.length === Sim.NWA) return { uni: 1, gen: d.gen, hor: d.hor, rap: d.rap, champ: w, champFit: d.fit, records: [{ gen: d.rec.gen, time: d.rec.time, w: rw }] }; } catch { /* sauvegarde abîmée : elle repart du cerveau commun */ } return { uni: 1 };
  }
  // Change la famille qui s'entraîne, sans toucher au décor ni aux adversaires cochés
  function changerIA(u, garder) {
    if (garder) store.set('ia:mode', u ? 'univ' : 'spec'); if (!!u === modeU) return; keep(); pack(); modeU = !!u; if (!track || track.base) return; const p = picked; const f = phase, R = race; load(track.id, false, true, true); picked = p; phase = f; race = R; lineFor = undefined; chartGen = -1; if (phase === 'labo') ui();
  }
  // L'universelle telle qu'elle roule ici aujourd'hui : réglée sur ce circuit si elle y a gagné du temps, sinon le cerveau commun
  let univCache = { cle: '', e: null };
  function universelle() {
    const o = T.uni ? (T.record ? { w: T.record.w, t: T.record.time } : null) : (() => { const e = etatU().records?.[0]; return e ? { w: e.w, t: e.time } : null; })(), cle = track.id + (o?.t || ''); if (univCache.cle === cle) return univCache.e;
    const w = Sim.baseU(), t = Race.run(track, { brain: w }).time, mieux = o && (!t || o.t < t); return (univCache = { cle, e: { id: 'univ', brain: mieux ? o.w : w, t: mieux ? o.t : t, regle: !!mieux } }).e;
  }
  // sansMonde : le décor est chargé à part, sans figer la page (voir charger)
  function load(id, fresh, sansMonde, iaSeule) { // iaSeule : même circuit, on change seulement les IA qui s'entraînent
    if (T && !fresh) pack(); track = Sim.makeTrack(id); let o = {}; const d = !fresh && !modeU && store.get('t:' + track.id);
    if (d) try { const a = f32(d.pop), n = a.length / track.nw; if (n === 60) /* sinon : cerveaux d'une ancienne taille, on repart de zéro */ o = { gen: d.gen, hor: d.hor, rap: d.rap, hist: d.hist, champFit: d.fit, champ: d.champ && f32(d.champ), pop: Array.from({ length: n }, (_, i) => a.slice(i * track.nw, (i + 1) * track.nw)), records: d.rec.map(r => ({ gen: r.gen, time: r.time, w: f32(r.w) })) }; } catch { o = {}; }
    bases = 0; if (modeU) o = etatU(fresh); else if (!fresh) { const B = experience(); if (!o.pop) { o.bases = B; bases = B.length; } o.equipe = B; }
    kept = null; picked = null; race = replay = null; T = new Sim.Trainer(track, o); Equipe.suivre(T, o.equipe || []); lineFor = undefined; follow = demo = null; snap = true;
    if (iaSeule) return; if (!fresh) universelle(); /* son temps ici, calculé derrière l'écran de chargement */ if (!fresh) { theme(); if (!sansMonde) world.setTrack(track); virages(); } else world.clearFx(); COUP?.nouveau(track);
    if (!brouillon()) store.set('last', track.id); drawMapBase(); chartGen = -1;
    for (const p of Scores.seats) Profil.rattraper(p.id, Circuits.fiche(track.id, true));
    if (phase === 'labo') ui();
  }
  // Charge un circuit après avoir laissé l'écran de chargement s'afficher
  let enCharge = null;
  // tenir : laisse l'écran de chargement fermé à la fin, l'appelant l'ouvrira (Menu.chargement(null)) quand la suite sera prête
  function charger(id, tenir) {
    if (track && track.id === id && !enCharge) return Promise.resolve();
    if (enCharge?.id === id) return enCharge.p; const attend = enCharge?.p || Promise.resolve();
    const o = { id }; enCharge = o; Menu.chargement(id);
    o.p = attend.then(() => new Promise(ok => setTimeout(async () => { if (enCharge === o) { await decor(() => load(id, false, !!world.charger)); if (enCharge === o) { enCharge = null; if (!tenir) Menu.chargement(null); } } ok(); }, 130)));
    return o.p;
  }
  // Construit le décor du circuit : morceau par morceau si world sait le faire. L'image s'arrête pendant ce temps, l'écran de chargement avance.
  let chantier = 0; // nombre de constructions en cours : une nouvelle annule la précédente, et l'image ne reprend qu'après la dernière
  async function decor(avant) {
    chantier++; try { avant?.(); if (world.charger) await world.charger(track, p => { Menu.progres(p); SEC?.progres(p); }); else if (!avant) world.setTrack(track); }
    catch (e) { console.warn('décor', e.message); if (!world.perdu) try { world.setTrack(track); } catch (e2) { console.error('décor, second essai', e2); } /* contexte perdu : secours.js refera le décor à son retour. Un second échec ne doit pas laisser l'écran de chargement fermé */ } finally { chantier--; COUP?.monter(track, { niveau: world.level }); snap = true; last = performance.now(); slow = frame = 0; }
  }
  // Saison : le décor est refait une fois le choix posé, pas à chaque cran
  let saisonT = 0;
  function saison(s) {
    if (!Saison.choisir(s)) return; clearTimeout(saisonT);
    saisonT = setTimeout(() => { if (enCharge) return; Menu.chargement(track.id); setTimeout(async () => { await decor(); if (!enCharge && !chantier) Menu.chargement(null); }, 200); }, 700);
  }
  // Virages du circuit, pour annoncer le prochain
  function virages() {
    tournants = []; const n = track.open ? track.fin : track.N; let v = null, trou = 0;
    for (let i = 0; i < n; i++) {
      const k = track.K[i], fort = Math.abs(k) > .011, sens = Math.sign(k);
      if (fort && (!v || v.sens !== sens)) { v = { s0: track.S[i], s1: track.S[i], sens, angle: 0, k: 0 }; tournants.push(v); trou = 0; }
      if (v && fort) { v.s1 = track.S[i]; v.angle += Math.abs(k); v.k = Math.max(v.k, Math.abs(k)); trou = 0; } else if (v && ++trou > 12) v = null;
    }
    tournants = tournants.filter(v => v.angle > .3);
    // Sauts, bosses, obstacles et boue, avec le côté où passer (+1 : à gauche)
    reperes = []; const suite = (type, s0, s1, trou) => { const p = reperes[reperes.length - 1]; if (p && p.type === type && s0 - p.s1 < trou) { p.s1 = s1; return p; } const q = { type, s0, s1, cote: 0 }; reperes.push(q); return q; };
    for (const j of track.sauts || []) if (j.bosse) suite('bosses', j.s, j.s + j.len, 12); reperes.push(...(track.sauts || []).filter(j => !j.bosse).map(j => ({ type: 'saut', s0: j.s, s1: j.s + j.len, cote: j.plein ? 0 : Math.sign(j.off) })));
    for (const b of [...(track.objets || [])].filter(b => !b.saut).sort((a, b) => a.s - b.s)) { const r = suite('obstacle', b.s, b.s, 9); r.cote = Math.sign(track.voie[b.i] - b.off); }
    for (const q of track.tas || []) suite('tas', q.s, q.s, 9).cote = Math.sign((track.voie?.[q.i] ?? 0) - q.off) || 1; // de quel côté contourner
    for (const z of track.zones || []) reperes.push({ type: z.type, s0: z.s, s1: z.s + z.len, cote: z.w > track.hw ? 0 : -Math.sign(z.off) }); reperes.sort((a, b) => a.s0 - b.s0); ENVIE?.circuit(track, tournants);
  }

  /* ---------- ambiance ---------- */
  function theme() {
    const n = track.theme === 'tokyo'; document.body.dataset.monde = track.theme; document.body.classList.toggle('glisse', track.drift);
    parked = []; const cols = ['#1573c9', '#e9ecef', '#d81e5b', '#12a37a', '#ffb52e', '#6a35d9', '#c9ced4', '#111318'];
    if (n) for (let k = 0; k < 12; k++) { const s = k % 2 ? 1 : -1, i = (14 + Math.floor(k / 2) * 7) % track.N, o = s * (track.hw + 3.1); parked.push([{ x: track.X[i] - track.TY[i] * o, y: track.Y[i] + track.TX[i] * o, h: Math.atan2(track.TY[i], track.TX[i]) - s }, cols[k % 8]]); }
    son('musique', phase === 'menu' ? 'menu' : track.theme); if (!SON) Music.style(track.theme === 'tokyo' ? 'phonk' : 'euro');
  }
  // Voiture affichée : roues braquées, contre-braquage, roulis, fumée et traces
  function show(c, p, color, dt, many) {
    track.ici = c.idx; const dep = DEP?.habiller(c, p, dt); if (dep) p = dep.p; // burn-out, puis sortie en travers
    c.ws = ((c.ws || 0) + c.vf * dt / .33) % 6.2832;
    const corps = Pilotage.corps(c, dt), as = world.put({ idx: c.idx, x: p.x, y: p.y, h: p.h + corps.nez, roll: corps.roll, steer: corps.steer, spin: c.ws, brake: c.gas < 0 || c.hb, alt: p.alt ?? c.alt, air: c.air, tang: c.tg = (c.tg || 0) + (Sim.tangage(track, c) - (c.tg || 0)) * (1 - Math.pow(c.air ? .94 : .65, dt * 60)), ecrase: c.ec = Math.max((c.ec || 0) * Math.pow(.86, dt * 60), borne((c.choc || 0) * .012, 0, .14)), sol: c.sol?.type, ref: c, v: Math.abs(c.vf), vf: c.vf, vl: c.vl, hb: c.hb, gaz: c.gas, recul: c.vf < -.5, dive: corps.dive, ...dep, ...(dep && { p: undefined, spin: c.ws + dep.spinAr, spinAv: c.ws }) }, color); if (color?.chapeau) CHAP?.poser(track, color.chapeau, { as, x: p.x, y: p.y, h: p.h + corps.nez, alt: p.alt ?? c.alt, tang: c.tg, roll: corps.roll });
    const n = c.dead ? 0 : borne(track.drift ? Math.max((Math.abs(c.vl) - 1.6) / 6, c.hb && c.vf > 7 ? .5 : 0) : (Math.abs(c.vl) - 3) / 8, 0, 1); world.slide(c, p, dep ? Math.max(n, dep.n) : n, dt, many); if (dep) DEP.fumer(c, dep, dt);
  }
  const HUES = Array.from({ length: 60 }, (_, i) => ['#1da3e8', '#ffffff', '#27b8a6', '#f58fb0', '#8d6be0', '#9bd13c'][i % 6]);
  const adv = (c, f) => { c.px = c.x; c.py = c.y; c.ph = c.h; c.pz = c.alt; f(); };
  const pose = (c, a) => c.px === undefined ? { idx: c.idx, x: c.x, y: c.y, h: c.h, alt: c.alt || 0, vf: c.vf, vl: c.vl, r: c.r } : { idx: c.idx, alt: (c.pz || 0) + ((c.alt || 0) - (c.pz || 0)) * a, x: c.px + (c.x - c.px) * a, y: c.py + (c.y - c.py) * a, h: c.ph + (c.h - c.ph) * a, vf: c.pvf === undefined ? c.vf : c.pvf + (c.vf - c.pvf) * a, vl: c.pvl === undefined ? c.vl : c.pvl + (c.vl - c.pvl) * a, r: c.r };

  // Entraînement invisible : autant de pas que le budget (en ms) le permet
  function crunch(ms) { const e = performance.now() + ms; simMs += ms; do T.step(); while (performance.now() < e); }
  function leader() {
    let b = null; for (const c of T.cars) if (!c.dead && !c.done && (!b || c.s > b.s)) b = c; if (!b) return follow || T.cars[0];
    if (follow && T.cars.includes(follow) && !follow.dead && !follow.done && b.s - follow.s < 12) return follow; return b;
  }

  /* ---------- pilotes et adversaires ---------- */
  const PLACES = ['#ff5a26', '#19b5ff', '#2fd36b', '#ff4fa0'], OTHER = ['#8fb3c9', '#e39b5b', '#b58be0', '#6fc7a5', '#d98a9f', '#a9b665', '#7f9be0', '#c9b48a'];
  const colorOf = who => { if (who === 'ia') return AI; const i = Scores.seats.findIndex(p => p.id === who); if (i >= 0) return PLACES[i]; let h = 0; for (const c of who) h = (h * 31 + c.charCodeAt(0)) >>> 0; return OTHER[h % 8]; };
  // Peinture d'un pilote : son style du garage, ou la couleur de sa place s'il n'a rien choisi
  function peinture(i) {
    const p = Scores.seats[i]; if (!p) return PLACES[i] || PLACES[0]; const perso = Profil.lire(p.id).style[track.theme];
    if (GAR) { const s = Profil.style(p.id, track.theme); return i && !perso ? { ...s, peinture: PLACES[i] } : s; }
    return perso?.peinture || (i ? PLACES[i] : { touge: 'panda', tokyo: '#ff5a1f' }[track.theme] || PLACES[0]);
  }
  const label = e => e.who === 'ia' ? `${e.by ? 'IA ' + de(Scores.name(e.by)) : 'IA'}, génération ${e.gen}` : Scores.name(e.who);
  // Chaque record de l'IA en cours d'entraînement entre dans le top 10 des IA
  function keep() { const r = T.record; if (T.uni || !r || r === kept || brouillon()) return; kept = r; Scores.add(track.id, 'ia', { t: r.time, b: Sim.lap(track, r.w).bonus, gen: r.gen, w: b64(r.w) }); if (Menu.ecran === 'salon') Menu.maj(); }
  const deBase = () => new Set(['but', 'niveau']);
  // Un repère montre un temps (médaille visée, ancien record) : il roule en piste mais ne compte pas dans le classement
  const repere = o => o.tag === 'but' || o.tag === 'moi', courent = L => L.filter(o => !repere(o));
  /* Les trois adversaires du niveau choisi (voir Profil.NIVEAUX). Les chercher prend un moment : on en prépare un à la fois tant que la grille est affichée.
     Ils restent les mêmes d'une revanche à l'autre, et sont choisis à nouveau en revenant sur la grille : les IA ont pu progresser. */
  let bande = { cle: '', L: [], pris: null };
  const niveauAdv = () => Scores.seats[0] ? Profil.niveauAdv(Scores.seats[0].id) : 'detente';
  function adversaires(combien = 3) {
    const niv = niveauAdv(), cle = track.id + niv; if (bande.cle !== cle) bande = { cle, L: [], pris: new Set() };
    for (let k = 0; k < combien && bande.L.length < 3; k++) bande.L.push(Profil.adversaire(niv, bande.L.length, Circuits.fiche(track.id, true), track, T.uni ? [] : T.records, Scores.seats.map(p => p.id), bande.pris));
    return bande.L.filter(Boolean);
  }
  // Fantôme de la prochaine médaille du premier pilote : il finit juste à temps pour la gagner. Au score, on prend le palier le plus proche que le pilote d'essai sait tenir.
  const NOMF = ['de bronze', 'd\'argent', 'd\'or', 'de platine'], TEINTE = ['#e39a5f', '#dfe6ee', '#ffd84a', '#a8f5e6']; let fantome = { cle: '', e: null };
  function fantomeBut() {
    const m = Scores.seats[0] ? Profil.medaille(Scores.seats[0].id, track.id) : -1, cle = track.id + m; if (fantome.cle === cle) return fantome.e; fantome = { cle, e: null };
    const f = Circuits.fiche(track.id, true); for (let k = m + 1; k < 4; k++) { const e = Race.fantome(track, f.medailles[Profil.NOMS[k]]); if (e) { fantome.e = { ...e, id: 'but' + k, rang: k }; break; } if (!track.points) break; } return fantome.e;
  }
  // Adversaires choisis : « boss », « moi », « live » ou l'identifiant d'un temps du classement
  function rivals(compte) { // compte : pour l'affichage du nombre seulement, sans rien chercher
    picked ||= deBase(); const out = [], seen = new Set(), put = (e, name, color, tag) => { if (seen.has(e.id)) return; seen.add(e.id); out.push({ name, color, entry: e, tag }); }, best = Scores.best(track.id);
    const but = picked.has('but') && fantomeBut(); if (but) put(but, 'Fantôme ' + NOMF[but.rang], TEINTE[but.rang], 'but');
    if (picked.has('niveau')) { if (compte) out.push({}, {}, {}); else for (const a of adversaires()) put(a.entree, a.entree.who && a.entree.who !== 'ia' ? Scores.name(a.entree.who) : a.nom, a.c, 'niveau'); }
    if (picked.has('boss') && best) put(best, 'Boss : ' + label(best), BOSS, 'boss');
    if (picked.has('moi')) for (const p of Scores.seats) { const e = Scores.list(track.id, p.id)[0]; if (e) put(e, 'Record ' + de(p.name), '#8fb3c9', 'moi'); }
    if (picked.has('univ')) { const e = compte ? { id: 'univ' } : universelle(); put(e, 'IA universelle', UNI, 'univ'); }
    if (picked.has('live') && !T.uni) { const same = T.record && Scores.list(track.id, 'ia').find(e => Math.abs(e.t - T.record.time) < .005); if (!same || !seen.has(same.id)) put({ id: same ? same.id : 'live', brain: T.champ || T.pop[0], gen: T.gen }, `IA du moment (gén. ${T.record ? T.record.gen : T.gen})`, AI, 'live'); }
    const pal = ['#19d3ff', '#ff8a1f', '#7ee04a', '#ff5fa8', '#c9ced4', '#e8d9a0', '#4a6bff', '#d81e5b']; for (const id of picked) { const e = Scores.get(track.id, id); if (e) put(e, `${label(e)}, ${val(e.t)}`, pal[out.length % 8]); }
    return out;
  }
  function rowsOf() { const A = Scores.all(track.id); if (filter === 'tous') return A; if (filter === 'pilotes') { const s = new Set(); return A.filter(e => !s.has(e.who) && s.add(e.who)); } return Scores.list(track.id, filter); }

  /* ---------- pseudo : au premier lancement, et pour chaque pilote ajouté ---------- */
  let seat = 0, then = null;
  function askName(i, next) {
    seat = i; then = next; const p = Scores.seats[i]; $('nT').textContent = p ? 'Changer de pseudo' : i ? 'Un pilote de plus' : 'Choisis ton pseudo';
    $('nT').nextElementSibling.textContent = p ? 'Un autre pseudo, c\'est un autre pilote : tes temps, tes médailles et ton niveau restent à l\'ancien nom.' : 'Tes temps, tes médailles et ton niveau seront à ce nom.'; $('nIn').value = p ? p.name : ''; $('nCode').value = ''; $('nCodeL').hidden = true; $('nErr').textContent = ''; $('nNo').hidden = !p && !i; Passage.entrer($('who')); $('nIn').focus(); $('nIn').select();
  }
  function fermerNom() { if ($('nNo').hidden) return; Passage.sortir($('who')); Menu.maj(true); }
  $('nForm').onsubmit = async e => {
    e.preventDefault(); $('nOk').disabled = true; $('nErr').textContent = ''; const code = $('nCodeL').hidden ? '' : $('nCode').value.trim();
    try {
      await Scores.claim(seat, $('nIn').value, code); Passage.sortir($('who')); await Scores.sync(track.id); const p = Scores.seats[seat]; for (const id of Circuits.TOUS) { const f = Circuits.connue(id); if (f) Profil.rattraper(p.id, f); } Profil.verifier(p.id); Profil.garder(p.id);
      jouer('valider'); Menu.maj(true); then?.();
    } catch (x) { jouer('erreur'); $('nErr').textContent = x instanceof TypeError ? 'Le serveur ne répond pas. Réessaie dans un instant.' : x.message; if (x.code === 'pris') { $('nCodeL').hidden = false; $('nCode').focus(); } else $('nIn').focus(); } finally { $('nOk').disabled = false; }
  };
  $('nIn').oninput = () => { $('nCodeL').hidden = true; $('nErr').textContent = ''; }; $('nNo').onclick = fermerNom;
  $('nDe').onclick = () => { const h = L => L[Math.floor(Math.random() * L.length)]; $('nIn').value = h(['Turbo', 'Apex', 'Brume', 'Comete', 'Gomme', 'Pixel', 'Renard', 'Zigzag', 'Eclair', 'Neon']) + (10 + Math.floor(Math.random() * 90)); $('nIn').oninput(); $('nOk').focus(); };
  Scores.onchange = tr => { if (track && tr === track.id) { for (const p of Scores.seats) Profil.rattraper(p.id, Circuits.fiche(tr, true)); if (['salon', 'multi'].includes(Menu.ecran)) Menu.maj(); } };

  /* ---------- vues ---------- */
  const RECTS = n => n === 1 ? [[0, 0, 1, 1]] : n === 2 ? (innerWidth > innerHeight ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : [[0, 0, 1, .5], [0, .5, 1, .5]]) : [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]].slice(0, n);
  const parVue = () => Regard.estVue(camMode) && (phase === 'course' || phase === 'pause' || phase === 'fin' && !surPodium); // vues qui se partagent l'écran entre joueurs
  function layout() {
    const n = race ? race.humans.length : 1, fini = phase === 'fin' && n === 1; world.views(race && parVue() ? RECTS(n) : [[0, 0, 1, 1]]);
    views.forEach((v, i) => {
      const r = RECTS(n)[i]; if (!r) return; const w = r[2] * innerWidth, h = r[3] * innerHeight, doigt = tactile && n === 1, u = (doigt ? borne(Math.min(w / 1000, h / 520), .74, 1.6) : borne(Math.min(w / 1280, h / 700), n > 1 && w < 500 ? .5 : .62, 2) * (w < 500 ? 1.12 : 1)) * REG.hud; Object.assign(v.el.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%', fontSize: 16 * u + 'px' });
      v.el.classList.toggle('etroit', w < 640); v.el.classList.toggle('bas', r[1] > 0); v.el.classList.toggle('droite', r[0] > 0); v.el.classList.toggle('plat', h < 420); v.el.classList.toggle('doigt', doigt);
    });
    if (Mobile.pret) Mobile.placer(); document.body.dataset.split = n; $('hud').classList.toggle('fini', fini); document.documentElement.style.setProperty('--hud', REG.hud);
  }

  /* ---------- course ---------- */
  let loading = false, surPodium = false;   // surPodium : l'arrivée est finie, on tourne autour du vainqueur
  // Assistance et sensibilité d'un pilote : les siennes s'il les a choisies (écran partagé), sinon celles des réglages
  const conduite = i => { const p = i && Scores.seats[i] || {}; return { aide: Pilotage.AIDES[p.aide] ? p.aide : REG.aide, sens: +p.sens || REG.sens }; };
  // Appelé une fois par pas : le périphérique, puis pilotage.js (par mobile.js si c'est un doigt qui dirige)
  const lire = (d, c, i = 0) => {
    const R = conduite(i), v = Input.read(d, R.aide !== 'aucune'); if (d === 'tout' && Input.Tactile.o.actif && v.source === 'tactile') { const w = Mobile.piloter(v, c, track); return track.drift ? w : [w[0], w[2] ? -1 : w[1], 0]; }
    return Pilotage.filtrer(track.drift ? v : [v[0], v[2] ? -1 : v[1], 0], c, track, DT, { ...R, source: v.source }, c.conduite ||= Pilotage.etat());
  };
  // o : { mission, intro, vite }. mission : null (course libre), { type: 'coupe', coupe, manche }, { type: 'defi', defi }, ou une mission écrite ailleurs, avec ces champs facultatifs :
  // ecran (où l'on revient), retour (bouton de la pause), bouton (bouton des résultats), titre (surtitre de la présentation), adversaires(piste) -> [{ name, color, entry, tag }]
  async function startRace(o = {}) {
    if (race?.salon && !o.salon) return; if (loading) return; if (!Scores.seats.length) { askName(0, () => startRace(o)); return; } if (!o.salon && AMIS) AMIS.quitter(); if (o.salon) mission = null; if (o.salon?.piste) track = o.salon.piste; // mode à plusieurs (modes.js) : même route, autre longueur
    if (enCharge && !o.salon) { const ici = Menu.ecran; await enCharge.p; if (enCharge || Menu.ecran !== ici) return; } // un circuit se charge encore : partir maintenant laisserait une course sans voitures quand il arrive
    if (o.mission !== undefined) mission = o.mission; keep(); if (!o.salon && !mission && !track.base && !brouillon()) changerIA(!!picked?.has('univ') && !picked.has('live')); // elle s'améliore sur le circuit pendant qu'on court contre elle
    const coupe = mission?.type === 'coupe', lecon = mission?.type === 'ecole', essai = mission?.type === 'piste', carriere = mission?.type === 'carriere', act = coupe || lecon || essai || carriere || mission?.solo || o.salon ? [Scores.seats[0]] : [...Scores.seats], dev = Input.assign(act), best = track.base ? null : Scores.best(track.id), tr = track, f = Circuits.fiche(track.id, true);
    if (coupe) mission.rivaux = Profil.rivauxManche(mission.coupe, mission.manche, f, act[0].id, track);
    const riv = coupe ? mission.rivaux.filter(r => r.entree).map(r => ({ name: r.nom, color: r.c, entry: r.entree, tag: 'rival' })) : o.salon ? o.salon.rivaux : lecon || essai ? [] : carriere ? [Carriere.adversaire(mission, track)].filter(Boolean) : mission?.adversaires ? mission.adversaires(track) : rivals();
    if (Circuits.perso(tr.id) && !essai && typeof Pistes !== 'undefined') Pistes.recevoir(Pistes.donnee(tr.id)); // courue, même reçue au salon : elle reste dans « Mes pistes »
    if (Scores.online && !o.salon) { const ici = Menu.ecran; loading = true; Menu.occupe('Chargement des adversaires'); await Promise.race([Scores.need(tr.id, [best, ...riv.map(x => x.entry)]), new Promise(ok => setTimeout(ok, 6000))]).catch(() => {}); /* serveur muet : on part sans les traces manquantes */ loading = false; Menu.occupe(''); if (track !== tr || race?.salon || Menu.ecran !== ici) return; /* il est reparti pendant l'attente */ }
    const ok = e => e.r || e.w || e.p || e.brain; Passage.volet({ ms: o.vite ? 340 : 420 }); // l'ancienne image s'en va, la grille est déjà là
    race = new Race.Session(track, act.map((p, i) => ({ id: p.id, name: p.name, color: o.salon ? o.salon.couleur : peinture(i), dot: o.salon ? o.salon.dot : PLACES[i], dev: dev[i], read() { return race?.salon ? document.hidden || acc > 1.5 ? [0, this.c.vf > 1 ? -.6 : 0, 0] /* page cachée, ou retard à rattraper : personne ne conduit, la voiture freine */ : phase === 'pause' ? [0, 0, 0] : lire(dev[i], this.c, i) : lire(dev[i], this.c, i); } })), riv.filter(x => x.reseau || ok(x.entry)), best && ok(best) ? Race.run(track, best) : null);
    race.salon = o.salon || null; COUP?.nouveau(track); if (race.salon) race.salon.lu = race.salon.t0; race.boss = best; race.pas = o.vite ? .5 : .9; race.wait = race.pas * 3 - DT; DEP?.debut(race, track, !!o.vite); res = replay = null; tPodium = tFin = 0; surPodium = false;
    for (const h of race.humans) { const e = track.base ? null : Scores.list(track.id, h.id)[0], m = Profil.medaille(h.id, track.id); h.rec0 = e && ok(e) ? e.id === best?.id ? race.ref : Race.run(track, e) : null; h.st = { proches: new Map(), froles: 0, volRec: Profil.lire(h.id).vol || 0, vol: 0, sauts: 0, boue: 0, envol: 0, air: false, chaine: 0, avantCh: 0, mot: 0, cumul: 0, drift: 0, combo: 0, vmax: 0, k: 0, debut: 0, secs: [], etats: [], tour: 0, tourA: 0, pos: 0, sp: [], but: m < 3 ? m + 1 : 3 }; }
    for (const r of race.rivals) r.st = { sp: [] }; if (track.tas) contournants(); for (const h of race.humans) h.vise = lecon || essai ? null : repereDe(h); ENVIE?.debut(race, track, o.salon ? null : mission); ECOLE?.debut(race, mission);
    document.activeElement?.blur?.(); Input.clear(); $('hud').hidden = false; monterVues(); world.clearFx(); snap = true; prevF = null; dernierCompte = 4;
    phase = 'course'; intro = null; Menu.fermer(); son('pause', false); son('musique', track.theme); if (!SON && REG.vol.musique && reveille) Music.set(true);
    if (o.intro && REG.intro && CINE?.intro && !calme()) { phase = 'intro'; intro = { t: 0 }; $('hud').hidden = true; Menu.aller('intro'); } else if (!o.vite) hudArrive();
    commandes(); layout(); tourner();
  }
  // À qui on se compare en direct : l'adversaire choisi s'il est seul, sinon le fantôme de la médaille visée, son propre record, puis le boss
  function repereDe(h) {
    const R = race.rivals.filter(r => !r.reseau), seul = R.length === 1 && R[0], but = R.find(r => r.tag === 'but'), court = r => r.tag === 'but' ? ['sur le bronze', 'sur l\'argent', 'sur l\'or', 'sur le platine'][r.entry.rang] : r.tag === 'boss' ? 'sur le boss' : r.tag === 'moi' ? 'sur ton record' : r.tag === 'live' ? 'sur l\'IA' : r.tag === 'univ' ? 'sur l\'universelle' : 'sur ' + r.name.split(',')[0];
    const de = r => { const run = r.entry.id === race.boss?.id && race.ref || Race.run(track, r.entry); return run.time ? { run, nom: court(r) } : null; };
    return seul && de(seul) || but && de(but) || h.rec0?.time && { run: h.rec0, nom: 'sur ton record' } || race.ref?.time && { run: race.ref, nom: 'sur le boss' } || null;
  }
  // Les compteurs entrent chacun par leur bord, une fois
  let hudT = 0; function hudArrive() { const h = $('hud'); h.classList.remove('arrive'); if (calme()) return; void h.offsetWidth; h.classList.add('arrive'); clearTimeout(hudT); hudT = setTimeout(() => h.classList.remove('arrive'), 700); }
  // La caméra glisse du dernier plan jusque derrière la voiture ; présentation passée en route : un volet
  function finIntro() {
    if (phase !== 'intro') return; if (!(intro.v?.plan === 2 && intro.t > 4.4 && race.humans.length === 1 && glisser(700))) Passage.volet({ ms: 360 });
    phase = 'course'; intro = null; Menu.fermer(); $('hud').hidden = false; hudArrive(); commandes(); snap = true; layout(); tourner(); }
  /* Téléphone tenu debout : on propose de le tourner avant de partir. La course attend, et on peut aussi jouer comme ça. */
  let attendTour = false, deboutOk = false;
  function tourner() { attendTour = !race?.salon && tactile && REG.tourne && !deboutOk && phase === 'course' && !!race && !race.salon && race.humans.length === 1 && innerHeight > innerWidth * 1.15; if (!attendTour && !$('tourne').hidden && race?.wait <= 0) Mobile.reprise(); attendTour ? Passage.entrer($('tourne')) : Passage.sortir($('tourne')); }
  $('tNon').onclick = () => { deboutOk = true; tourner(); jouer('valider'); };
  let intro = null, dernierCompte = 4;
  function monterVues() {
    $('vhs').innerHTML = ''; views = race.humans.map(h => {
      const el = $('vh').content.firstElementChild.cloneNode(true); $('vhs').append(el); const q = {}; for (const n of el.querySelectorAll('[data-e]')) q[n.dataset.e] = n;
      q.who.textContent = race.humans.length > 1 ? h.name : ''; el.style.setProperty('--c', h.dot); el.classList.toggle('sansdrift', !track.drift || track.points); el.classList.toggle('aupoint', !!track.points); el.style.setProperty('--lim', track.limite || 0); el.classList.toggle('seul', courent(race.all).length < 2); el.classList.toggle('sansref', !h.vise);
      const but = Circuits.fiche(track.id, true).medailles[Profil.NOMS[h.st.but]]; q.but.innerHTML = Menu.medaille(h.st.but) + `<b>${val(but)}</b>`; q.obj.innerHTML = !race.salon && mission?.consigne ? `<span><b>${esc(mission.consigne)}</b></span>` : `<span>${Menu.medaille(h.st.but)}<b>${Profil.medaille(h.id, track.id) >= 3 ? 'Bats ton record' : 'Vise ' + ['le bronze', 'l\'argent', 'l\'or', 'le platine'][h.st.but]} : ${val(Profil.medaille(h.id, track.id) >= 3 && h.rec0?.time || but)}</b></span><small>${race.humans.length > 1 ? '' : esc(Circuits.fiche(track.id, true).objectif || '')}</small>`; q.keys.textContent = h.dev.startsWith('pad') || h.dev === 'tout' && Input.pads().length ? `${h.dev === 'tout' ? 'Manette' : Input.NAMES[h.dev]} : RT accélère, LT freine${track.drift ? ', B pour le drift' : ''}, Select recommence, Y change la vue, Start pause` : `${h.dev === 'tout' ? 'Flèches ou ZQSD' : Input.NAMES[h.dev]}${track.drift && h.dev === 'tout' ? ', Espace pour le drift' : ''}, R recommence, C change la vue, Échap pause`;
      return { h, el, q, last: 0, pop: 0, f: null, ann: [], annT: 0, rangs: new Map(), dernierDrift: 0 };
    });
  }
  const annoncer = (v, titre, sous = '', cls = '') => { if (v) { v.ann.push({ titre, sous, cls }); if (v.ann.length > 3) v.ann.shift(); } };
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const cl = (e, c, on) => { if (e.classList.contains(c) !== !!on) e.classList.toggle(c, !!on); };

  // Pas de course : la simulation d'abord, puis les événements qui font les annonces et les statistiques
  function raceTick() {
    const was = race.over, attente = race.wait > 0; for (const o of race.all) if (o.c) { o.c.pvf = o.c.vf; o.c.pvl = o.c.vl; } race.tick(); if (ECOLE?.actif && ECOLE.pas(race)) { snap = true; world.clearFx(); COUP?.nouveau(track); } if (race.salon) AMIS.pas(race); if (attente) DEP?.pas(race); else if (track.tas) COUP?.pas(track, vusTas(race)); for (const o of race.all) if (o.c) { o.c.sonChoc = Math.max(o.c.sonChoc || 0, o.c.choc || 0); o.c.sonBump = Math.max(o.c.sonBump || 0, o.c.bump || 0); }
    for (const o of race.all) { const k = Math.floor(o.c.s / 12); if (k >= 0 && !o.c.done && o.st.sp[k] === undefined) o.st.sp[k] = o.c.t - o.c.bonus; }
    if (attente) { const n = Math.ceil(race.wait / race.pas); if (n !== dernierCompte && race.wait > 0) { dernierCompte = n; jouer('compte', { n }); } if (race.wait <= 0) { jouer('partez'); const mots = DEP?.partez(race); acclamer('depart', race.humans[0].c, .7 + .25 * Math.max(0, ...race.humans.map(h => h.d || 0))); views.forEach((v, i) => annoncer(v, mots?.[i].titre || 'Partez', mots?.[i].sous, mots?.[i].cls || 'go')); vibrer(.6, 220); } return; }
    race.humans.forEach((h, i) => { if (h.c.bump > 3) { world.bump(h.c.bump * .09, i); if (!h.chocs) { jouer('choc', { force: Math.min(1, h.c.bump / 16) }); vibrer(Math.min(1, h.c.bump / 14), 160, i); } h.chocs = 12; } else if (h.chocs) h.chocs--; if (!h.res) suivre(h, views[i]); });
    if (race.humans.length > 1) race.humans.forEach(h => { if (h.arret === Race.ARRET - 300 && race.humans.some(o => o.res)) Mobile.dire(`${h.name} ne bouge plus : résultats dans 5 secondes.`, 5000); });
    while (race.events.length) arrived(race.events.shift());
    if (race.over && !was) finish();
  }
  /* Tas qui éclatent (coups.js) : les voitures qu'on voit, et celles pour qui l'écran doit dire vrai (les joueurs, ou l'ami qu'on regarde) */
  function vusTas(R) { R.voitTas ||= R.all.map(o => ({ o, get c() { return o.c; }, get moi() { return o.human ? !R.salon?.spectateur : o === R.salon?.regarde; }, coup: x => { if (o.human) percuter(o, x); } })); return R.salon ? R.voitTas.filter(v => !v.o.cache && !(v.o.human && R.salon.spectateur)) : R.voitTas; }
  // Un joueur vient de traverser un tas : secousse, vibration, et deux mots pour dire comment il l'a pris
  function percuter(h, x) {
    const i = race.humans.indexOf(h), v = views[i], g = COUP.GENRES[x.q.genre] || COUP.GENRES.bonhomme, mot = COUP.coup(h.st, h.c, x); Regard.heurter(i, x.force, x.q.genre, x.ecart); fortJusqua = performance.now() + Math.max(g.ms, Input.heurter(x.q.genre, x.force, h.dev || 'tout', tactile && race.humans.length === 1));
    if (v) v.vol = { nom: mot, a: '', b: '', reste: 1.2, fini: true, tas: 'coup' };
  }
  // Pilotes d'essai prudents, qui font le tour de chaque tas : la bonne comparaison quand ils roulent au rythme du joueur. Déjà calculés pour la grille ; en salon, on ne prend pas ce temps.
  function contournants() { return race.contournants ||= race.salon ? [] : Race.essaisDe(track).filter(e => e.style === 'prudent').slice(0, 6).map(e => ({ run: Race.run(track, e), nom: 'face au contournement' })).filter(r => !r.run.tas.length); }
  // Quelques secondes plus tard : ce que ça a rapporté ou coûté, seulement face à une référence qui a contourné ce tas
  function payer(h, v) {
    const m = COUP.mesurer(h.st, [{ run: h.rec0, nom: 'sur ton record' }, ...contournants(), h.vise, { run: race.ref, nom: 'sur le boss' }]); if (!m || !v || v.vol && !v.vol.tas) return;
    const nul = Math.abs(m.d) < .03; v.vol = { nom: nul ? 'Ni gagné ni perdu' : m.d < 0 ? 'Pari gagné' : 'Pari perdu', a: nul ? '' : signe(m.d) + ' s', b: nul ? '' : m.nom, reste: 1.9, fini: true, tas: nul ? 'coup' : m.d < 0 ? 'gagne' : 'perd' };
  }
  // En direct, l'heure est la même pour tous : après une image lente ou une page cachée, on rattrape
  function rattraper(max) { const t = performance.now(), S = race.salon; acc = Math.min(acc + (t - S.lu) / 1000, 150); S.lu = t; for (let n = 0; acc >= DT && race && n < max; n++) { raceTick(); acc -= DT; } }
  // Page cachée : plus d'images, mais la course entre amis continue (salon.js appelle ceci avec une minuterie)
  function enFond() { if (document.hidden && race?.salon && ['course', 'pause'].includes(phase)) rattraper(1800); }
  // Ce qu'on retient pendant la course d'un joueur : secteurs, tours, drift, dépassements
  function suivre(h, v) {
    const c = h.c, st = h.st; st.vmax = Math.max(st.vmax, Math.abs(c.vf) * 3.6); if (Math.abs(c.slip) > .12) st.drift += DT; if (!track.points) st.combo = Math.max(st.combo, c.combo);
    { const l = Pilotage.limite(c), g = Math.abs(c.slip) > .14 ? .16 + .2 * borne(Math.abs(c.slip), 0, 1) : l * .14; if (g > .05 && c.tick % 9 === 0 && c.vf > 9 && !c.air) frotter(g, race.humans.indexOf(h)); } // les pneus travaillent : on le sent dans la manette
    if (c.sol) st.boue += Math.abs(c.vf) * DT; if (track.sauts?.length) sauter(h, v); if (track.obs?.length) froler(h, v); if (track.tas && COUP) payer(h, v); if (track.points) chaine(h, v);
    if (c.pad && !st.pad) { jouer('turbo'); vibrer(.5, 200, race.humans.indexOf(h)); } st.pad = c.pad;
    while (st.k < 3 && (c.done || c.s >= track.LR * (st.k + 1) / 3)) secteur(h, v); ENVIE?.pas(h, v, track);
    if (track.laps > 1 && !c.done) { const n = Math.floor(Math.max(0, c.s) / track.L); if (n > st.tour) { const t = c.t - c.bonus, d = t - st.tourA; st.tour = n; st.tourA = t; const der = n === track.laps - 1; annoncer(v, der ? 'Dernier tour' : `Tour ${n + 1}`, track.points ? `${Format.pts(c.pts)} après ${pluriel(n, 'tour')}` : `Tour ${n} en ${sec(d)}`, der ? 'der' : ''); jouer(der ? 'dernierTour' : 'tour'); } }
    if (c.tick % 20 === 0 && race.all.length > 1) { const p = race.order(h).indexOf(h) + 1; if (st.pos && p < st.pos && c.t > 3) { if (st.mieux === p) { const o = race.order(h)[p]; annoncer(v, 'Dépassement', o ? esc(o.name) : '', 'dep'); jouer('depassement'); st.pos = p; } st.mieux = p; } else { st.pos = p; st.mieux = 0; } }
    // Mauvais sens
    if (c.tick % 30 === 0) { const i = c.idx, face = Math.cos(c.h) * track.TX[i] + Math.sin(c.h) * track.TY[i]; if (face < -.5 && c.vf > 4) annoncer(v, 'Mauvais sens', 'Fais demi-tour ou appuie sur R', 'mal'); }
  }
  // Un saut : compteur en vol, durée et longueur à la réception, secousse dans la manette
  function sauter(h, v) {
    const c = h.c, st = h.st, i = race.humans.indexOf(h); if (c.air) { if (!st.air) st.envol = 0; st.envol += Math.abs(c.vf) * DT; if (v && c.vol > .35 && !v.vol?.tas) v.vol = { nom: 'Saut', a: sec(c.vol) + ' s', b: Math.round(st.envol) + ' m', reste: .3 }; }
    else if (st.air) { const fort = borne((c.choc || 0) / 12, 0, 1); if (c.vol > .35) { st.sauts++; st.vol = Math.max(st.vol, c.vol); if (v && !v.vol?.tas) v.vol = { nom: c.vol > Math.max(1, st.volRec) ? 'Record de saut' : c.vol > 1.6 ? 'Vol plané' : c.vol > 1 ? 'Gros saut' : 'Saut', a: sec(c.vol) + ' s', b: Math.round(st.envol) + ' m', reste: 2.2, fini: true }; st.volRec = Math.max(st.volRec, c.vol); if (c.vol > 1) jouer('driftGagne', { force: .5 }); } if (c.choc > 2) { vibrer(.25 + fort * .75, 90 + fort * 200, i); if (c.choc > 5) world.bump(fort * .7, i); } } st.air = c.air;
  }
  // Obstacle passé de justesse, sans le toucher : on annonce la distance, et la série tant qu'on ne cogne rien
  const FROLE = 1.2;
  function froler(h, v) {
    const c = h.c, st = h.st, F = st.proches; if (c.hits > (st.touches || 0)) { st.touches = c.hits; st.cogne = c.s; st.serieF = 0; F.clear(); return; }
    for (let k = track.obsA[c.idx]; k < track.obsB[c.idx]; k++) { const o = track.obs[k]; if (o.saut || c.alt > o.h) continue; const d = Math.hypot(o.x - c.x, o.y - c.y) - o.r - 1.15; if (d < FROLE && (F.get(o.o)?.d ?? 9) > d) F.set(o.o, { d, v: c.vf }); }
    for (const [k, p] of F) {
      const passe = track.S[c.idx] - track.objets[k].s; if (passe < 3 || passe > 30) { if (passe > 30) F.delete(k); continue; } F.delete(k); if (p.v < 14 || c.t < (st.froleT || 0) || c.s - (st.cogne ?? -99) < 15) continue;
      st.froleT = c.t + .7; st.froles++; st.serieF = (st.serieF || 0) + 1; if (v && !(v.vol && !v.vol.frole)) v.vol = { nom: p.d < .4 ? 'Au millimètre' : 'Frôlé', a: Math.max(.05, p.d).toFixed(1).replace('.', ',') + ' m', b: st.serieF > 1 ? 'x' + st.serieF : '', reste: 1.3, fini: true, frole: true }; jouer('driftGagne', { force: .3 + Math.min(.6, st.serieF * .1) }); vibrer(.3, 90, race.humans.indexOf(h));
    }
  }
  // Mode drift au score : ce que rapporte la glisse en cours, les mots qui claquent, et la chaîne perdue au choc
  const MOTS = [[800, 'Propre'], [2500, 'Superbe'], [7000, 'Énorme'], [16000, 'Légendaire']];
  function chaine(h, v) {
    const c = h.c, st = h.st, i = race.humans.indexOf(h); if (c.chaine > 0) {
      if (!st.enCh) { st.enCh = true; st.avantCh = st.vuPts || 0; st.mot = 0; } const g = st.gain = c.pts - st.avantCh; st.chaine = Math.max(st.chaine, g); if (v) v.gain = g;
      while (st.mot < MOTS.length && g >= MOTS[st.mot][0]) { const n = st.mot++; if (v) v.mot = { n, t: MOTS[n][1], reste: 1.3, neuf: true }; jouer(['driftGagne', 'driftGagne', 'tour', 'record'][n], { force: .4 + n * .2 }); vibrer(.25 + n * .2, 120 + n * 60, i); }
    } else if (st.enCh) { st.enCh = false; const rate = c.bump > 1.5 || st.choc > 0; if (v && st.gain > 150) { v.finCh = { g: st.gain, rate, reste: rate ? 1.4 : 1 }; if (rate) v.mot = { n: -1, t: 'Chaîne perdue', reste: 1.4, neuf: true }; jouer(rate ? 'driftRate' : 'driftGagne', { force: Math.min(1, st.gain / 8000) }); } }
    st.choc = c.bump > 1.5 ? 6 : Math.max(0, (st.choc || 0) - 1); st.vuPts = c.pts;
  }
  function secteur(h, v) {
    // Au score, la valeur d'un secteur est la clé des points qu'on y a marqués : là aussi, le plus petit gagne
    const P = track.points, c = h.c, st = h.st, k = st.k++, t = P ? c.pts : c.done && k === 2 ? c.time : c.t - c.bonus, d = P ? Sim.cleDe(t - st.debut) : t - st.debut; st.debut = t; st.secs[k] = d;
    const au = (r, j) => !r?.time ? null : j < 0 ? 0 : j === 2 ? (P ? Sim.ptsDe(r.time) : r.time) : r.split[Math.floor(track.LR * (j + 1) / 3)], ecart = r => { const a = au(r, k), b = au(r, k - 1); return a == null || b == null ? null : d - (P ? Sim.cleDe(a - b) : a - b); };
    const eb = ecart(race.ref), er = ecart(h.rec0), mien = track.base ? 0 : Profil.lire(h.id).secteurs[track.id]?.[k], record = mien && d < mien, base = er ?? eb;
    st.etats[k] = record ? 'rec' : base == null ? 'neutre' : base <= 0 ? 'mieux' : 'moins';
    if (c.done) return; jouer('secteur', { mieux: base == null || base <= 0 });
    const part = (e, t) => `<i class="${e <= 0 ? 'up' : 'dn'}">${signe(e)}</i> ${t}`, txt = [er != null ? part(er, 'ton record') : '', eb != null && race.ref !== h.rec0 ? part(eb, 'le boss') : ''].filter(Boolean).join('   ') || val(d);
    annoncer(v, record ? 'Secteur record' : 'Secteur ' + (k + 1), txt, record ? 'rec' : base == null ? '' : base <= 0 ? 'bien' : 'mal');
  }
  // Vibration fine et continue, manette seulement ; un vrai choc garde la main
  let fortJusqua = 0;
  function frotter(f, i) { if (!REG.vib || performance.now() < fortJusqua) return; try { const d = race.humans[i].dev || 'tout', p = Input.manette(d); p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 170, strongMagnitude: 0, weakMagnitude: f })?.catch?.(() => {}); } catch { /* manette sans vibration */ } }
  function vibrer(f, ms, i = 0) { fortJusqua = performance.now() + ms; if (!REG.vib) return; if (tactile && race?.humans.length === 1) Mobile.vibre(f, ms); try { const d = race?.humans[i]?.dev || 'tout', p = Input.manette(d); if (p) p.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: f, weakMagnitude: f * .7 })?.catch?.(() => {}); } catch { /* manette sans vibration */ } }

  // Le public autour d'une voiture s'enflamme (decor/gens.js)
  const acclamer = (nom, c, force) => { if (typeof Decor !== 'undefined') Decor.foule?.(nom, { x: c.x, y: c.y, force }); };
  // Un joueur vient de passer la ligne : son temps entre au classement s'il est dans son top 10
  function arrived(h) {
    if (!h.human) return; if (mission?.type === 'piste') return Editeur.arrivee(h, track, { t: h.res, b: h.bonus, r: h.rec.a, m: 1, ...(h.d ? { d: h.d } : {}) }, () => { world.fete(h.c.x, h.c.y); annoncer(views[0], 'Arrivée', val(h.res), 'fin'); jouer('arrivee'); });
    const old = Scores.list(track.id, h.id)[0], boss = Scores.best(track.id), e = { t: h.res, b: h.bonus, r: h.rec.a, m: 1, ...(h.d ? { d: h.d } : {}) }; // m : calculs identiques partout (Sim.fixer)
    h.propre = h.c.hits === 0; if (h.st.k < 3) while (h.st.k < 3) secteur(h, null); ENVIE?.ligne(h, views[race.humans.indexOf(h)], track);
    h.valid = !track.base && (!!h.auto || (!track.points || h.c.pts > 0) && Race.verify(track, e)); h.seul = h.dev === 'tout' && Input.Tactile.o.actif && !h.auto && !Mobile.merite(h.c); if (h.seul) { h.valid = false; Mobile.dire('Temps non classé : la voiture t\'a trop attendu. Dirige avec le pouce pour entrer au classement.', 7000); } else if (!h.valid && h.c.t >= track.max) Mobile.dire(`Temps non classé : la course a duré plus de ${Math.round(track.max / 60)} minutes.`, 7000); h.old = old && old.t; h.beat = !boss || h.res < boss.t; h.trone = !!boss && h.valid && h.beat && boss.who !== h.id;
    world.fete(h.c.x, h.c.y); acclamer('arrivee', h.c, 1.3); h.ligue = h.valid && LIGUE ? LIGUE.arrivee(track.id, h.id, e) : null; h.add = h.valid ? Scores.add(track.id, h.id, e) : { rank: 0, saved: true }; h.recordPerso = h.valid && (!old || h.res < old.t);
    const v = views[race.humans.indexOf(h)]; if (v) { v.ann.length = 0; v.annT = 0; annoncer(v, track.points && h.c.s < track.LR ? 'Temps écoulé' : 'Arrivée', val(h.res), 'fin'); } jouer('arrivee'); if (h.recordPerso) jouer('record'); if (h.trone) jouer('feuArtifice'); vibrer(.8, 400, race.humans.indexOf(h));
  }
  // Depuis l'ouverture du jeu : essais sur chaque circuit et victoires de suite, pour montrer le progrès d'une course à l'autre
  const essais = {}; let deSuite = 0;
  function compterEssais(hs) {
    for (const j of res.joueurs) { const e = essais[track.id + ':' + j.id] ||= { n: 0, t: 0 }; j.essai = ++e.n; j.avant = e.t < 1e8 ? e.t : 0; e.t = j.t; }
    const j = res.joueurs[0]; if (hs.length > 1 || j.sur < 2) return; deSuite = j.place === 1 ? deSuite + 1 : 0; j.suite = deSuite;
  }
  function finish() {
    if (mission?.type === 'ecole') return; if (race.salon) { AMIS.arrivee(race); return; }
    if (mission?.type === 'piste') { const R = race; res = null; phase = 'fin'; tFin = 0; setTimeout(() => versPodium(R), 1300); return; }
    const f = Circuits.fiche(track.id, true), coupe = mission?.type === 'coupe', hs = race.humans;
    let rows = race.all.map(o => ({ name: o.name, color: o.dot || o.color, human: o.human, tag: o.tag, o, ...(o.res ? { t: o.res, b: o.bonus } : o.human ? { t: 0 } /* a abandonné */ : o.entry.t ? { t: o.entry.t, b: o.entry.b } : (l => ({ t: l.time || (track.points ? Sim.cleDe(l.pts) : 0), b: l.bonus }))(Race.run(track, o.entry))) }));
    if (coupe) for (const r of mission.rivaux) if (!rows.some(x => x.name === r.nom)) rows.push({ name: r.nom, color: r.c, t: r.t, ref: true });
    rows.sort((a, b) => (a.t || 1e9) - (b.t || 1e9)); const tete = courent(rows)[0].t; // les écarts se comptent sur le premier vrai pilote
    res = { circuit: f, rows, tete, coupe, mission, joueurs: [] };
    const reels = courent(rows); let propose = null;
    for (const h of hs) {
      const place = reels.findIndex(x => x.o === h) + 1, suivant = reels[place], devant = reels[place - 2]; let plus = null, manche = null, defi = null;
      if (coupe) { manche = Profil.mancheCoupe(h.id, mission.coupe, mission.manche, [h.res, ...mission.rivaux.map(r => r.t)]); if (manche.gain) plus = [`${mission.coupe.nom} : ${manche.rang}${manche.rang > 1 ? 'e' : 're'} place`, manche.gain]; }
      if (mission?.type === 'defi') { const ok = !h.seul && !h.abandon && Profil.reussi(mission.defi, { t: h.res, bonus: h.bonus, propre: h.propre }), x = ok ? Profil.validerDefi(h.id, mission.defi.jour) : 0; defi = { ok, xp: x }; if (x) plus = ['Défi du jour', x]; }
      const duel = mission?.type === 'carriere' ? res.duel = Carriere.finir(h.id, mission, place === 1 && !h.abandon, !h.seul) : null; if (duel?.plus) plus = duel.plus; // carrière : avant Profil.course, qui compte alors les succès
      { const x = !coupe && mission?.prime?.(h); if (x) plus = plus ? [plus[0] + ' et ' + x[0].toLowerCase(), plus[1] + x[1]] : x; } if (h.d === 2) plus = plus ? [plus[0] + ' et départ parfait', plus[1] + 40] : ['Départ parfait', 40];
      const extras = ENVIE?.arrivee(h, { f, place, sur: reels.length });
      const p = Profil.course(h.id, { extras, suite: h.st.vg?.max || 0, circuit: f, t: h.seul || h.abandon ? track.points ? Sim.cleDe(0) : 1e9 : h.res /* sans médaille */, propre: h.propre, drift: h.st.drift, combo: h.st.combo, vmax: h.st.vmax, tas: h.st.tas?.n || 0, tasPlein: h.st.tas?.centre || 0, tasGain: h.st.tas ? COUP.bilan(h.st).gain : 0, abandon: !!h.abandon, rivaux: h.abandon ? 0 : reels.length - 1, place, vol: h.st.vol, sauts: h.st.sauts, froles: h.st.froles, boue: h.st.boue, chaine: Math.round(h.st.chaine), avance: !track.points && place === 1 && suivant?.t ? suivant.t - h.res : 0, bossBattu: h.trone, record: h.recordPerso, secteurs: h.valid ? h.st.secs : [] /* un tour refusé ne pose pas de record */, pilotes: hs.length, temps: h.c.t, plus });
      res.joueurs.push({ h, id: h.id, nom: h.name, c: h.dot, t: h.res || 1e9, seul: h.seul, bonus: h.bonus, vol: h.st.vol, sauts: h.st.sauts, froles: h.st.froles, chaine: h.st.chaine, tas: track.tas ? COUP?.bilan(h.st) : null, place, sur: reels.length, devant, old: h.old, record: h.recordPerso, beat: h.beat, trone: h.trone, rang: p.rang, add: h.add, secs: h.st.secs, etats: h.st.etats, propre: h.propre, p, manche, defi, ligue: h.ligue, envie: ENVIE?.analyser(h, f, track) }); if (duel) p.deblocages.unshift(...duel.gains);
    }
    compterEssais(hs); if (ENVIE && hs.length > 1) { res.soiree = ENVIE.manche(res.joueurs); res.mentions = ENVIE.mentions([...res.joueurs].sort((a, b) => a.t - b.t).map(j => ({ nom: j.nom, m: ENVIE.mesures(j.h) }))); }
    if (!mission && hs.length === 1 && hs[0].valid) propose = Profil.ajuster(hs[0].id, f, hs[0].res, rows.filter(x => x.tag === 'niveau').map(x => x.t)); res.propose = propose;
    if (!coupe && race.boss == null) res.premier = true;
    const R = race; phase = 'fin'; tFin = 0; setTimeout(() => versPodium(R), 1300);
  }
  // Après la ligne : la voiture finit son élan au ralenti, puis la caméra s'enroule autour d'elle pendant que les résultats s'installent. Entrée ou Échap y va tout de suite.
  function versPodium(R) {
    if (race !== R || phase !== 'fin' || surPodium) return; if (race.humans.length > 1 || !glisser(1100)) Passage.volet({ ms: 420 });
    commandes(false); Input.clear(); surPodium = true; layout(); Menu.aller(mission?.type === 'piste' ? 'edFin' : 'resultats');
  }
  // Vitesse du temps après l'arrivée : l'image seulement, la course est jugée et enregistrée. Jamais en salon, où les autres courent encore.
  function elanFin(dt) { if (phase !== 'fin' || !race || race.salon) return 1; tFin += dt; if (calme()) return 1; const u = tFin < .22 ? borne(tFin / .22, 0, 1) : borne((1.75 - tFin) / .75, 0, 1); return 1 - .62 * u * u * (3 - 2 * u); }
  function pause() { if (phase !== 'course' || !race || race.over && !race.salon) return; phase = 'pause'; Input.clear(); son('pause', true); commandes(false); tourner(); Menu.aller('pause'); }
  function reprendre() { if (phase !== 'pause') return; phase = 'course'; if (!race?.salon) acc = 0; son('pause', false); Menu.fermer(); Input.clear(); commandes(); tourner(); if (tactile && race?.wait <= 0) Mobile.reprise(); }
  function quitter() { ENVIE?.quitter(race); if (race || replay || phase === 'labo') Passage.volet({ sens: -1 }); DEP?.fin(); ECOLE?.fermer(); race = replay = null; if (track.base) track = track.base; views = []; $('vhs').innerHTML = ''; $('hud').hidden = true; phase = 'menu'; commandes(false); tourner(); son('pause', false); son('musique', 'menu'); world.clearFx(); layout(); snap = true; prevF = null; }
  // Fin d'une manche entre amis : la caméra tourne autour du vainqueur, le salon affiche les résultats
  function finSalon() { if (!race?.salon) return; if (phase !== 'fin' || !surPodium) { const g = AMIS.vainqueur(race).c; if (race.salon.regarde || !glisser(900, g)) Passage.volet(); } phase = 'fin'; commandes(false); Input.clear(); son('pause', false); surPodium = true; tPodium = 0; layout(); }
  function openGrid() { quitter(); mission = null; bande = { cle: '', L: [], pris: null }; keep(); Scores.sync(track.id); picked ||= deBase(); Menu.aller('salon'); }

  /* ---------- revoir la course, avec les caméras de bord de piste ---------- */
  // boucle : la course revue repart du début, sans refaire le menu (le bouton visé reste visé)
  function revoir(boucle) {
    if (!race) return; const all = race.all.filter(o => o.entry || o.rec?.a.length); if (!all.length) return;
    const S = new Race.Session(track, [], all.map(o => ({ name: o.name, color: o.color, dot: o.dot || o.color, moi: o.human, entry: o.human ? { r: o.rec.a, d: o.d, m: 1 } : o.entry, st: { sp: [] } })), null); S.wait = 0; Passage.volet({ ms: boucle ? 300 : 380 }); DEP?.revoir(S.rivals, track); COUP?.nouveau(track);
    replay = { S, cible: boucle ? replay.cible : Math.max(0, S.rivals.findIndex(r => r.moi)), vite: boucle ? replay.vite : 1, t: 0 }; phase = 'revoir'; $('hud').hidden = true; acc = 0; world.clearFx(); snap = true; if (!boucle) { Menu.aller('revoir'); layout(); }
  }
  function finRevoir() { Passage.volet({ sens: -1 }); replay = null; phase = 'fin'; $('hud').hidden = false; snap = true; layout(); Menu.aller('resultats', { deja: true }); }
  // Caméra de secours si cinema.js manque : des points fixes au bord de la route
  function camTele(c) {
    track.ici = c.idx;
    if (CINE?.tele) try { const v = CINE.tele(track, c, replay.mem ||= {}); if (v) return v; } catch (e) { console.warn('cinema', e.message); }
    const s = Math.round((c.s0 || 0) / 90) * 90 + 20, p = world.at(s, (Math.round(s / 90) % 2 ? 1 : -1) * (track.hw - 1)), z = Sim.zAt(track, c.x, c.y, c.idx) || 0; return { eye: [p.x, p.z + 2.4, -p.y], look: [c.x, z + .8, -c.y], fov: borne(60 - Math.hypot(p.x - c.x, p.y - c.y) * .5, 22, 60) };
  }

  /* ---------- affichage tête haute ---------- */
  const LV = [[0, 'Drift'], [.35, 'Beau drift'], [.8, 'Gros drift'], [1.4, 'Énorme drift'], [2.2, 'Roi du drift']], RAPPORTS = [0, 58, 98, 138, 178, 218, 300];
  // Prochain virage : léger, serré ou épingle, retourné pour la gauche
  const FORMES = ['M13 38V25Q13 19 18 14L27 6M16 5H28V17', 'M11 38V21Q11 11 21 11H32M25 3L33 11L25 19', 'M9 38V17Q9 6 19.500 6T30 17V29M22 22L30 30L38 22'];
  const fleche = v => { const a = v.angle * 57.3, f = FORMES[a < 50 ? 0 : a < 125 ? 1 : 2]; return `<svg viewBox="0 0 40 40" aria-hidden="true"><path ${v.sens > 0 ? 'transform="translate(40 0) scale(-1 1)"' : ''} d="${f}" fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/></svg>`; };
  // Écart en secondes entre deux voitures, au dernier point passé par les deux
  function ecart(a, b) { if (track.points) return -race.avance(a, b) / 1000; if (a.res && b.res) return a.res - b.res; let k = Math.min(a.st.sp.length, b.st.sp.length) - 1; while (k >= 0 && (a.st.sp[k] === undefined || b.st.sp[k] === undefined)) k--; return k < 0 ? 0 : a.st.sp[k] - b.st.sp[k]; }
  function viewHud(v, dt, ord) {
    const h = v.h, m = h.c, q = v.q, c = m.combo, classes = courent(ord), pos = classes.indexOf(h) + 1, lent = frame % 6 === 0, kmh = Math.abs(m.vf) * 3.6;
    if (track.points) hudPoints(v, dt); else put(q.tm, sec(m.done ? m.time + m.bonus : m.t)); put(q.bon, track.drift && m.bonus > .004 ? 'drift −' + sec(m.bonus) : '');
    // vitesse, rapport et compte-tours
    let r = 1; while (r < 6 && kmh > RAPPORTS[r]) r++; const tours = m.vf < -.5 ? .4 : borne(.3 + .7 * (kmh - RAPPORTS[r - 1] * .82) / (RAPPORTS[r] - RAPPORTS[r - 1] * .82), .12, 1); v.rpm = (v.rpm ?? 0) + (tours - (v.rpm ?? 0)) * Math.min(1, dt * 14);
    put(q.kmh, String(Math.round(kmh))); put(q.rap, m.vf < -.5 ? 'R' : kmh < 1 ? 'N' : String(r)); q.rpm.style.setProperty('--r', v.rpm.toFixed(3)); cl(q.cpt, 'rouge', v.rpm > .93); cl(q.cpt, 'turbo', m.pad);
    // drift : jauge, multiplicateur, message
    if (track.drift && !track.points) {
      const n = c > .06 ? Math.min(9, 2 + Math.floor(c / .28)) : 1, j = n >= 9 ? 1 : c / .28 % 1; q.jauge.style.setProperty('--r', (c > .06 ? Math.max(.06, j) : 0).toFixed(3)); put(q.mult, '×' + n); cl(q.drf, 'on', c > .06 && !m.done); q.drf.dataset.n = n; cl(q.drf, 'chaud', n >= 5);
      if (!m.done && c > .06) { put(q.dName, LV.filter(l => c >= l[0]).pop()[1]); put(q.dVal, '−' + sec(c)); q.drift.className = 'drift on'; v.pop = 0; } else if (v.last > .06) { v.pop = 1; const rate = m.bump > 1.5; q.drift.className = 'drift ' + (rate ? 'miss' : 'won'); jouer(rate ? 'driftRate' : 'driftGagne', { force: Math.min(1, v.last / 2) }); }
      v.last = m.done ? 0 : c; if (v.pop > 0 && (v.pop -= dt * .9) <= 0) q.drift.className = 'drift';
    }
    if (lent) {
      // écart en direct avec le boss, sinon avec le record du pilote
      const ref = h.vise?.run; if (ref && m.s > 5) { const la = ref.split[Math.min(Math.floor(m.s), ref.split.length - 1)], d = m.done ? m.time - ref.time : track.points ? (la - m.pts) / 1000 : m.t - m.bonus - la; cl(q.gap, 'up', d <= 0); cl(q.gap, 'dn', d > 0); put(q.gap, signe(d)); put(q.gapN, h.vise.nom); } else { put(q.gap, ''); put(q.gapN, ''); }
      put(q.pos, String(pos)); put(q.sur, '/' + classes.length); const part = borne(m.s / track.LR, 0, 1); put(q.tour, track.laps > 1 ? `${Math.min(track.laps, Math.floor(Math.max(0, m.s) / track.L) + 1)}/${track.laps}` : Math.floor(part * 100) + '%'); put(q.tourN, track.laps > 1 ? 'Tour' : 'Course'); q.prog.style.setProperty('--r', part.toFixed(3));
      for (let k = 0; k < 3; k++) { const e = q.secs.children[k], s = h.st.etats[k] || (k === h.st.k && m.s > 0 ? 'cours' : ''); if (e.dataset.s !== s) e.dataset.s = s; }
      if (race.humans.length === 1 && race.all.length > 1) liste(v, ord, ord.indexOf(h) + 1, classes);
      // prochain virage
      const s = m.s0, w = m.done || !REG.camera.copilote ? null : tournants.find(t => t.s1 > s + 4) || (track.open ? null : tournants[0]); let d = w ? w.s0 - s : 1e9; if (d < -400) d += track.L; const vu = w && d < 60 + m.vf * 3.2 && d < track.LR - m.s; cl(q.vir, 'on', vu && m.t > 0 && !race.over); if (vu) { if (v.vir !== w) { v.vir = w; const [, n, mot] = Regard.note(w), i = tournants.indexOf(w), x = tournants[i + 1]; q.virF.innerHTML = fleche(w); q.vir.dataset.f = n < 3 ? 3 : n < 5 ? 2 : 1; put(q.virN, mot); q.virP.innerHTML = x && x.s0 - w.s1 < 45 ? 'puis' + fleche(x) : ''; } put(q.virD, d < 8 ? '' : Math.round(d / 10) * 10 + ' m'); q.vir.style.setProperty('--p', borne(1 - d / 150, 0, 1).toFixed(2)); }
      prochain(v, m); if (v.vol) { v.vol.reste -= dt * 6; if (v.vol.reste <= 0) v.vol = null; } cl(q.vol, 'on', v.vol); v.el.classList.toggle('envol', !!m.air && m.vol > .1); if (v.vol) { put(q.volN, v.vol.nom); put(q.volT, v.vol.a); put(q.volD, v.vol.b); cl(q.vol, 'frole', v.vol.frole); if (q.vol.dataset.tas !== (v.vol.tas || '')) q.vol.dataset.tas = v.vol.tas || ''; cl(q.vol, 'fini', v.vol.fini); }
      q.keys.style.opacity = REG.touches && m.t < 6 && phase === 'course' ? 1 : 0;
    }
    // compte à rebours
    const n = race.wait > 0 ? Math.ceil(race.wait / race.pas) : 0, t = n ? DEP ? '' : String(n) : m.done && !h.res ? '' : m.done && race.humans.length > 1 && !race.over ? 'Arrivé' : ''; if (q.count.dataset.t !== t) { q.count.dataset.t = t; q.count.innerHTML = t ? `<b>${t}</b>` : ''; cl(q.count, 'done', m.done); q.feux.dataset.n = n ? 4 - n : 0; cl(q.feux, 'on', n > 0 && !DEP); } DEP?.hud(v, race);
    cl(q.obj, 'on', phase === 'course' && m.t < 2.6 && !m.done);
    // annonces, une par une
    if (v.annT > 0) { v.annT -= dt; if (v.annT <= 0) q.ann.className = 'ann'; } if (v.annT <= 0 && v.ann.length && (!m.air || v.ann[0].cls === 'fin')) { const a = v.ann.shift(); q.annT.textContent = a.titre; q.annS.innerHTML = a.sous; q.ann.className = 'ann'; void q.ann.offsetWidth; q.ann.className = 'ann on ' + a.cls; v.annT = a.cls.startsWith('go') ? .9 : a.cls === 'fin' ? 2.4 : 1.7; }
  }
  // Prochain saut, obstacle, bosse ou trou de boue, et de quel côté passer
  const SIGNES = { saut: ['Saut', 'M4 33H36L30 12Z'], bosses: ['Bosses', 'M3 31Q9 13 15 31Q21 13 27 31Q32 17 37 31Z'], obstacle: ['Obstacle', 'M5 15H35V24H5ZM9 24H13V34H9ZM27 24H31V34H27Z'], tas: ['Tas', 'M3 33L11 21L15 24L20 9L26 22L30 19L37 33Z'], boue: ['Boue', 'M4 29Q8 21 13 25Q18 15 25 23Q34 19 36 29Q30 35 20 34Q8 35 4 29Z'], eau: ['Gué', 'M3 19Q9 13 15 19T27 19T38 17V22Q32 27 26 23T14 23T3 24ZM3 29Q9 23 15 29T27 29T38 27V32Q32 37 26 33T14 33T3 34Z'] };
  function prochain(v, m) {
    const q = v.q, s = m.s0; let r = null, d = 1e9; if (!m.done && m.t > 0) for (const x of reperes) { let e = x.s0 - s; if (x.s1 < s + 2) { if (track.open) continue; e += track.L; } if (e < d) { d = e; r = x; } }
    const vu = r && d < 45 + m.vf * 2.6 && d < track.LR - m.s && !race.over; cl(q.rep, 'on', vu); if (!vu) return; q.rep.dataset.t = r.type; put(q.repD, d < 8 ? '' : Math.round(d / 10) * 10 + ' m'); if (v.rep === r) return; v.rep = r;
    const c = r.cote > 0 ? 'à gauche' : 'à droite', [nom, dessin] = SIGNES[r.type]; q.repT.textContent = !r.cote ? nom : r.type === 'saut' ? 'Saut ' + c : r.type === 'tas' ? (r.cote > 0 ? 'Gauche' : 'Droite') + ', ou fonce' : 'Passe ' + c; q.rep.dataset.c = r.cote && r.type !== 'saut' ? (r.cote > 0 ? 'g' : 'd') : '';
    q.repF.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="${dessin}" fill="currentColor"/></svg>${r.cote ? `<svg class="fl" viewBox="0 0 40 40" aria-hidden="true"><path ${r.cote > 0 ? 'transform="translate(40 0) scale(-1 1)"' : ''} d="M5 20H30M19 8L32 20L19 32" fill="none" stroke="currentColor" stroke-width="7"/></svg>` : ''}`;
  }
  // Mode drift au score : le total, la chaîne, l'angle et le temps qui reste
  function hudPoints(v, dt) {
    const m = v.h.c, q = v.q, st = v.h.st, on = m.chaine > 0 && !m.done; v.pts = (v.pts ?? 0) + (m.pts - (v.pts ?? 0)) * Math.min(1, dt * 14); if (m.pts - v.pts < 1) v.pts = m.pts; put(q.tm, nombre(v.pts));
    const r = Math.max(0, track.limite - m.t), rs = Math.ceil(r); put(q.reste, Math.floor(rs / 60) + ':' + String(rs % 60).padStart(2, '0')); cl(q.reste, 'peu', r < 15 && !m.done);
    cl(q.dp, 'on', on || v.finCh?.rate); cl(q.dp, 'rate', v.finCh?.rate); cl(q.hc, 'monte', on); cl(q.dp, 'perd', on && m.hold < .42 && v.h.st.gain > 100);
    const a = Math.abs(m.slip) * 57.3; v.ang = (v.ang || 0) + (a - (v.ang || 0)) * Math.min(1, dt * 12); put(q.deg, Math.round(v.ang) + '°'); q.arc.style.setProperty('--r', borne(v.ang / 60, 0, 1).toFixed(3)); q.aig.style.transform = `rotate(${(-Math.sign(m.slip) * Math.min(75, v.ang)).toFixed(1)}deg)`;
    if (on && !v.finCh?.rate) { const x = 'x' + String(m.mult).replace('.', ','); if (q.mulP.textContent !== x) { const plus = v.mul < m.mult; put(q.mulP, x); v.mul = m.mult; if (plus) { q.mulP.classList.remove('bat'); void q.mulP.offsetWidth; q.mulP.classList.add('bat'); } } q.dp.style.setProperty('--m', ((m.mult - 1) / 4).toFixed(3)); q.dp.dataset.n = Math.floor(m.mult); put(q.gain, '+' + nombre(v.gain || 0)); q.tient.style.setProperty('--r', borne(m.hold / .55, 0, 1).toFixed(3)); v.finCh = null; } else { v.mul = 1; q.tient.style.setProperty('--r', 0); }
    const f = v.finCh; if (f) { if (!f.vu) { f.vu = true; put(q.vole, (f.rate ? '' : '+') + nombre(f.g)); q.vole.className = 'vole'; void q.vole.offsetWidth; if (!f.rate) q.vole.className = 'vole part'; } if ((f.reste -= dt) <= 0) v.finCh = null; }
    const w = v.mot; if (w) { if (w.neuf) { w.neuf = false; put(q.motD, w.t); q.motD.className = 'motd'; void q.motD.offsetWidth; q.motD.className = 'motd on ' + (w.n < 0 ? 'rate' : 'n' + w.n); } if ((w.reste -= dt) <= 0) { v.mot = null; q.motD.className = 'motd'; } }
  }
  // Liste des positions : chaque ligne glisse à sa nouvelle place
  function liste(v, ord, pos, classes) {
    const q = v.q.liste, moi = v.h, n = innerHeight < 560 ? 3 : 6; let a = Math.max(0, Math.min(ord.length - n, pos - Math.ceil(n / 2))); q.style.height = Math.min(n, ord.length) * 2.1 + 'em';
    ord.forEach((o, i) => { let e = v.rangs.get(o); if (!e) { e = document.createElement('div'); e.innerHTML = `<em></em><i style="background:${o.dot || o.color}"></i><span>${esc(o.human ? o.name : { but: o.name, boss: 'Boss', moi: 'Mon record', live: 'IA du moment' }[o.tag] || o.name.split(',')[0])}</span><b></b>`; cl(e, 'moi', o.human); q.append(e); v.rangs.set(o, e); } e.style.transform = `translateY(${(i - a) * 2.1}em)`; e.style.opacity = i >= a && i < a + n ? 1 : 0; put(e.firstChild, repere(o) ? '–' : String(classes.indexOf(o) + 1)); const d = o === moi ? 0 : ecart(o, moi); put(e.lastChild, o === moi ? (track.points ? nombre(o.c.pts) : o.res ? sec(o.res) : '') : moi.c.s > 12 && o.c.s > 12 ? signe(d, 1) : ''); cl(e.lastChild, 'dn', d < 0 && o !== moi); });
  }

  /* ---------- son : tout passe par audio.js ---------- */
  let reveille = false;
  function reveiller() { if (reveille) return; reveille = true; son('reveiller'); volumes(); if (SON) son('musique', ['menu', 'fin'].includes(phase) ? 'menu' : track.theme); }
  function image(dt, liste, f, cockpit) {
    if (!SON) return; const course = phase === 'course' && race; let tension = 0;
    if (course && race.humans[0]) { const h = race.humans[0], p = borne(h.c.s / track.LR, 0, 1); tension = borne(p * .6 + (track.laps > 1 && h.st.tour === track.laps - 1 ? .25 : 0) + (h.c.combo > (track.points ? 1500 : .5) ? .15 : 0), 0, 1); }
    son('image', { dt, piste: track, objets: track.objets, theme: track.theme, course: !!course, tension, final: !!course && !!race.humans[0] && (track.laps > 1 ? race.humans[0].st.tour === track.laps - 1 : race.humans[0].c.s > track.LR * .72), oreille: { x: f?.x || 0, y: f?.y || 0, h: f?.h || 0, cockpit: !!cockpit }, voitures: liste.map(([id, moi, c, p]) => ({ id, moi, idx: c.idx, off: c.off, x: p.x, y: p.y, h: p.h, vf: c.vf, vl: c.vl, gaz: c.gas || 0, hb: !!c.hb, pad: !!c.pad, bump: Math.max(c.bump || 0, c.sonBump || 0), choc: c.sonChoc || 0, sol: c.sol?.type || null, air: !!c.air, vol: c.vol || 0, alt: c.alt || 0, pts: c.pts || 0, mult: c.mult || 1, chaine: c.chaine || 0, hold: c.hold || 0, ...DEP?.son(c), fini: !!c.done, mort: !!c.dead, drift: Math.max(borne((Math.abs(c.slip || 0) - .1) / .45, 0, 1), .3 * (c.pilote?.lim || 0)), combo: (c.combo || 0) / (track.points ? 4000 : 1) })) }); for (const [, , c] of liste) c.sonChoc = c.sonBump = 0;
  }

  /* ---------- dessins 2D ---------- */
  const COL = { ink: '#f5f3ee', mu: '#a9adb8', line: '#ffffff2b' };
  let tailleCarte = [0, 0, 0]; addEventListener('resize', () => { tailleCarte = [0, 0, 0]; }); // taille de la carte relue de temps en temps seulement : la demander refait la mise en page
  const ctx = (id, h) => { const c = $(id), k = id === 'map' && frame - tailleCarte[2] < 45 && frame >= tailleCarte[2] && tailleCarte[0] ? tailleCarte : [c.clientWidth, c.clientHeight, frame], w = k[0], d = Math.min(2, devicePixelRatio || 1); if (id === 'map') tailleCarte = k; h ||= k[1]; if (!w) return null; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); if (id !== 'map') c.style.height = h + 'px'; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; };
  function drawMapBase() { const p = new Path2D(), n = track.open ? track.fin : track.N; let [a, b, c, d] = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < n; i += 3) { const x = track.X[i], y = track.Y[i]; p.lineTo(x, -y); a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } if (!track.open) p.closePath(); mapBase = { p, box: [a, b, c, d] }; }
  let teinteAcc = '', accLu = -1e9; const accent = () => { const t = performance.now(); if (t - accLu > 700) { accLu = t; teinteAcc = getComputedStyle(document.body).getPropertyValue('--acc').trim() || '#ff5a26'; } return teinteAcc; }; // relue de temps en temps : la demander refait les styles
  function drawMap(dots) {
    const z = ctx('map'); if (!z) return; const [g, w, h] = z, [x0, y0, x1, y1] = mapBase.box, k = Math.min((w - 22) / (x1 - x0), (h - 22) / (y1 - y0)), X = x => w / 2 + (x - (x0 + x1) / 2) * k, Y = y => h / 2 - (y - (y0 + y1) / 2) * k, e = Math.max(1, w / 220);
    g.save(); g.translate(X(0), Y(0)); g.scale(k, k); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#07090fd0'; g.lineWidth = 9 * e / k; g.stroke(mapBase.p); g.strokeStyle = '#fff'; g.lineWidth = 4 * e / k; g.stroke(mapBase.p); g.restore();
    const n = track.open ? track.fin : 0; for (const [i, c] of track.open ? [[0, '#fff'], [n, accent()]] : [[0, accent()]]) { const a = Math.atan2(-track.TY[i], track.TX[i]); g.save(); g.translate(X(track.X[i]), Y(track.Y[i])); g.rotate(a); g.fillStyle = '#07090f'; g.fillRect(-3.5 * e, -8 * e, 7 * e, 16 * e); g.fillStyle = c; g.fillRect(-2 * e, -6.5 * e, 4 * e, 13 * e); g.restore(); }
    if (track.tas) for (const [k, q] of track.tas.entries()) { const r = (q.genre === 'pneus' ? 4 : 3.4) * e, x = X(q.x), y = Y(q.y); g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.globalAlpha = COUP?.casse(k) ? .35 : 1; g.fillStyle = '#ffb52e'; g.fill(); g.lineWidth = 1.3 * e; g.strokeStyle = '#07090f'; g.stroke(); g.globalAlpha = 1; }
    for (const [x, y, c, r] of dots) { g.beginPath(); g.arc(X(x), Y(y), r * e, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 1.5 * e; g.strokeStyle = '#07090f'; g.stroke(); }
  }
  function drawChart() {
    const z = ctx('chart', 110); if (!z) return; const [g, w, h] = z, H = T.hist, laps = H.filter(r => r[2]), acc = accent(); g.font = '600 13px Saira,sans-serif'; g.fillStyle = COL.mu;
    const L = laps.length > 1; $('cTitle').textContent = L ? track.points ? 'Meilleur score de chaque génération' : 'Meilleur temps de chaque génération (s)' : 'Distance parcourue par génération';
    if (H.length < 2) { g.fillText('La courbe arrive après deux générations.', 0, 50); return; }
    const D = L ? laps : H, P = L && track.points, v = r => P ? Sim.ptsDe(r[2]) : L ? r[2] : r[1] * 100, vs = D.map(v), lo = L && !P ? Math.min(...vs) : 0, srt = [...vs].sort((a, b) => a - b), hi = P ? Math.max(1, ...vs) : L ? Math.max(lo + 1, Math.min(srt[srt.length - 1], lo * 1.8)) : 100, l = 40, a0 = D[0][0], a1 = Math.max(a0 + 1, D[D.length - 1][0]);
    const X = a => l + (a - a0) / (a1 - a0) * (w - l - 4), Y = q => 8 + (1 - (Math.min(hi, q) - lo) / (hi - lo)) * (h - 32);
    g.strokeStyle = COL.line; g.lineWidth = 1; for (const q of [lo, hi]) { g.beginPath(); g.moveTo(l, Y(q)); g.lineTo(w, Y(q)); g.stroke(); g.fillText(P ? (q >= 1000 ? Math.round(q / 1000) + ' k' : String(Math.round(q))) : L ? q.toFixed(1).replace('.', ',') : q + '%', 0, Y(q) + 5); }
    g.strokeStyle = acc; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); D.forEach((r, i) => g[i ? 'lineTo' : 'moveTo'](X(r[0]), Y(v(r)))); g.stroke();
    g.fillText('gén. ' + a0, l, h - 3); g.textAlign = 'right'; g.fillText('gén. ' + a1, w, h - 3); g.textAlign = 'left';
  }
  function drawRadar(c) {
    if (T.uni) return routeU(c); const z = ctx('radar', 150); if (!z || !c) return; const [g, w, h] = z, cx = w * .36, cy = h - 24, R = 112; g.lineCap = 'round';
    Sim.RAYS.forEach((a, i) => { const d = Math.max(0, c.inp[i]), q = -Math.PI / 2 - a, f = Math.abs(a) > 1.2 ? cx - 4 : R, len = d * f; g.strokeStyle = COL.line; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(q) * f, cy + Math.sin(q) * f); g.stroke(); g.strokeStyle = d < .28 ? '#ff5a4a' : AI; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(q) * len, cy + Math.sin(q) * len); g.stroke(); });
    g.fillStyle = COL.ink; g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
    g.font = '600 13px Saira,sans-serif'; const x = w * .74, bw = w - x; const bar = (y, t, v, col) => { g.fillStyle = COL.ink; g.fillText(t, x, y); g.fillStyle = COL.line; g.fillRect(x, y + 6, bw, 8); g.fillStyle = col; g.fillRect(x + bw / 2, y + 6, v * bw / 2, 8); };
    if (track.drift) { g.fillStyle = COL.ink; g.fillText(c.hb ? 'Frein à main' : Math.abs(c.slip) > .12 ? 'Drift' : 'Adhérence', x, 138); } bar(22, 'Volant', -(c.tst || 0), AI); bar(64, (c.tgas || 0) < 0 ? 'Frein' : 'Gaz', c.tgas || 0, (c.tgas || 0) < 0 ? '#ff5a4a' : AI); g.fillStyle = COL.ink; g.fillText(Math.round(Math.abs(c.vf) * 3.6) + ' km/h', x, 118);
  }

  /* Schéma du cerveau de l'IA suivie : entrées à gauche, neurones cachés au milieu, commandes à droite. Il dessine les deux générations de cerveaux. */
  const NOMS1 = ['Vitesse', 'Glisse', 'Rotation'], NOMS2 = ['Glisse', 'Rotation', 'Voie libre', 'Espace près', 'Espace loin', 'Vitesse', 'Boue ici', 'Boue devant', 'En vol'];
  // L'universelle ne lance pas de rayons : elle lit la route devant elle. Bords, trajectoire idéale et points visés, vus depuis la voiture.
  function routeU(c) {
    const z = ctx('radar', 150); if (!z || !c) return; const [g, w, h] = z, a = c.h, co = Math.cos(a), si = Math.sin(a), n = track.N, P = Sim.planU(track), loin = Math.max(45, 30 + c.vf * 2.2), k = (h - 26) / loin, cx = w * .3, cy = h - 14, pt = (i, o) => { const q = (i % n + n) % n, x = track.X[q] - track.TY[q] * o - c.x, y = track.Y[q] + track.TX[q] * o - c.y; return [cx + (x * si - y * co) * k, cy - (x * co + y * si) * k]; };
    g.save(); g.beginPath(); g.rect(0, 0, w * .62, h); g.clip(); g.lineCap = g.lineJoin = 'round'; const trait = (o, col, l) => { g.strokeStyle = col; g.lineWidth = l; g.beginPath(); for (let d = -8; d < loin; d += 3) g.lineTo(...pt(c.idx + d, o === null ? P.L[((c.idx + d) % n + n) % n] : o)); g.stroke(); }; trait(track.hw, COL.mu, 2); trait(-track.hw, COL.mu, 2); trait(null, UNI, 3);
    for (const d of [5 + c.vf * .2, 8 + c.vf * .4, 13 + c.vf * .8, 20 + c.vf * 1.4, 30 + c.vf * 2.2]) { const i = c.idx + (d | 0), [x, y] = pt(i, P.L[i % n]); g.fillStyle = COL.ink; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
    g.fillStyle = UNI; g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 6, cy + 6); g.lineTo(cx - 6, cy + 6); g.fill(); g.restore(); g.font = '600 13px Saira,sans-serif'; const x = w * .68; g.fillStyle = COL.ink;
    ['Vitesse ' + Math.round(Math.abs(c.vf) * 3.6), 'Voulue ' + Math.round((c.allure || 0) * 144), 'Conseil ' + Math.round(P.vit[c.idx] * 3.6), track.drift ? c.hb ? 'Frein à main' : Math.abs(c.slip) > .12 ? 'Drift' : 'Adhérence' : 'km/h'].forEach((t, i) => g.fillText(t, x, 24 + i * 32));
  }
  // Son réseau : la partie « gauche ou droite » et le reste des capteurs, deux étages de neurones, trois ordres
  const GROUPES = [['Voiture', 0, 3], ['Place', 3, 5], ['Cap', 5, 10], ['Virages', 10, 15], ['Obstacles', 15, 22], ['Vitesses', 22, 30], ['Pente, sol', 30, 36], ['Sauts', 36, 42], ['Circuit', 42, 50]];
  function drawUniv(c) {
    const z = ctx('reseau', 236); if (!z || !c || c.dead) return; const [g, W, H] = z, r = Sim.voirU(track, c, T.pop[T.cars.indexOf(c)] || Sim.baseU()), X = [78, W * .42, W * .63, W - 74], col = [r.entrees, r.un, r.deux, r.sorties], y = (k, i) => 8 + (i + .5) * (H - 16) / col[k].length;
    for (let k = 0; k < 3; k++) for (const [i, j, p] of r.liens[k]) { const f = Math.min(1, Math.abs(p)); if (f < .14) continue; g.strokeStyle = p > 0 ? '#ffd21f' : '#5aa8ff'; g.globalAlpha = f * .7; g.lineWidth = .4 + f * 1.6; g.beginPath(); g.moveTo(X[k], y(k, i)); g.lineTo(X[k + 1], y(k + 1, j)); g.stroke(); }
    col.forEach((L, k) => L.forEach((v, i) => { const f = borne(v, -1, 1); g.globalAlpha = 1; g.beginPath(); g.arc(X[k], y(k, i), [2, 3.4, 4, 7][k], 0, 7); g.fillStyle = '#12151e'; g.fill(); g.globalAlpha = .15 + Math.abs(f) * .85; g.fillStyle = f > 0 ? '#ffd21f' : '#5aa8ff'; g.fill(); })); g.globalAlpha = 1;
    g.font = '600 11.5px Saira,sans-serif'; g.fillStyle = COL.mu; g.textAlign = 'right'; for (const [n, a, b] of GROUPES) g.fillText(n, X[0] - 8, (y(0, a) + y(0, b - 1)) / 2 + 4); g.textAlign = 'left'; g.font = '600 13px Saira,sans-serif'; g.fillStyle = COL.ink; ['Direction', 'Vitesse', 'Angle'].forEach((n, i) => g.fillText(n, X[3] + 12, y(3, i) + 4));
  }
  function drawBrain(c, w) {
    if (T.uni) return drawUniv(c);
    const v2 = w && w.length === Sim.NW2, ni = v2 ? Sim.NI2 : Sim.NI, nh = v2 ? Sim.NH2 : Sim.NH, z = ctx('reseau', v2 ? 236 : 200); if (!z || !c || !w) return; const [g, W, H] = z, nr = Sim.RAYS.length, noms = v2 ? NOMS2 : NOMS1;
    const S = v2 ? [['Direction', -(c.cap || 0)], ['Vitesse', (c.allure || 0) - 1], ['Angle', -(c.angle || 0) / .7]] : [['Volant', -(c.tst || 0)], ['Gaz', c.tgas || 0], ...(w.length > Sim.NW ? [['Frein main', c.thb ? 1 : -1]] : [])], x0 = 92, x1 = W * .56, x2 = W - 74;
    const yi = i => 9 + i * (H - 18) / (ni - 1), yh = h => 16 + h * (H - 32) / (nh - 1), yo = o => H / 2 + (o - (S.length - 1) / 2) * 52, trait = (xa, ya, xb, yb, p, a) => { const f = Math.min(1, Math.abs(p * a)); if (f < .06) return; g.strokeStyle = p * a > 0 ? '#ffd21f' : '#5aa8ff'; g.globalAlpha = .08 + f * .72; g.lineWidth = .5 + f * 1.9; g.beginPath(); g.moveTo(xa, ya); g.lineTo(xb, yb); g.stroke(); };
    const rond = (x, y, a, r) => { const f = borne(a, -1, 1); g.globalAlpha = 1; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#12151e'; g.fill(); g.globalAlpha = .15 + Math.abs(f) * .85; g.fillStyle = f > 0 ? '#ffd21f' : '#5aa8ff'; g.fill(); g.globalAlpha = 1; g.strokeStyle = '#ffffff80'; g.lineWidth = 1; g.stroke(); };
    let p = 0; for (let h = 0; h < nh; h++) { p++; for (let i = 0; i < ni; i++) trait(x0, yi(i), x1, yh(h), w[p++] * .5, c.inp[i]); }
    for (let o = 0; o < S.length; o++) { p++; for (let h = 0; h < nh; h++) trait(x1, yh(h), x2, yo(o), w[p++] * .6, c.hid[h]); if (v2) for (let i = 0; i < ni; i++) trait(x0, yi(i), x2, yo(o), w[p++] * .25, c.inp[i]); }
    g.globalAlpha = 1; g.font = '600 11.5px Saira,sans-serif'; g.textAlign = 'right'; g.fillStyle = COL.mu; g.fillText('Capteurs', x0 - 10, yi((nr - 1) / 2) + 4); noms.forEach((n, i) => g.fillText(n, x0 - 10, yi(nr + i) + 4)); g.textAlign = 'left';
    for (let i = 0; i < ni; i++) rond(x0, yi(i), c.inp[i], 3.6); for (let h = 0; h < nh; h++) rond(x1, yh(h), c.hid[h], 5.5); g.font = '600 13px Saira,sans-serif'; S.forEach(([n, a], o) => { rond(x2, yo(o), a, 7); g.fillStyle = COL.ink; g.fillText(n, x2 + 12, yo(o) + 4); });
  }
  const cerveau = c => c === demo ? demo.w : T.pop[T.cars.indexOf(c)];

  /* ---------- laboratoire des IA ---------- */
  const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
  function say() {
    if (T.uni) { const r = T.record, f = T.records[0]; return !r ? 'Un seul cerveau pour tous les circuits, déjà formé. Elle cherche son premier tour sans toucher un mur.' : r === f ? 'Elle a bouclé un tour propre. Elle se règle maintenant sur ce circuit.' : `Elle se règle sur ce circuit : ${track.points ? Format.pts((f.time - r.time) * 1000) + ' gagnés' : (f.time - r.time).toFixed(1).replace('.', ',') + ' s gagnées'} depuis son premier tour propre.`; }
    const r = T.record, H = T.hist, last = H[H.length - 1], acquis = bases ? `Elles gardent leur expérience : deux tiers partent des championnes ${bases > 1 ? 'de ' : 'd\''}${bases > 1 ? bases + ' autres circuits' : 'un seul autre circuit'}.` : '';
    if (T.gen === 1) return acquis || 'Cerveaux tirés au hasard. Aucune ne sait conduire, le mur élimine.';
    if (!r) return (T.away ? 'Départ depuis un endroit au hasard, pour apprendre tous les virages. ' : `Meilleure distance : ${Math.round(Math.max(0, ...H.map(h => h[1])) * 100)} % du circuit. Les meilleures font des enfants. `) + acquis;
    const f = T.records[0]; return f === r ? `Première arrivée à la génération ${r.gen}. Maintenant elles cherchent ${track.points ? 'les points' : 'la vitesse'}.` : `${pluriel(last[3], 'arrivée')} à la dernière génération. ${track.points ? Format.pts((f.time - r.time) * 1000) + ' gagnés' : (f.time - r.time).toFixed(1).replace('.', ',') + ' s gagnées'} depuis la première arrivée (gén. ${f.gen}).`;
  }
  function ui() { set('nGen', String(T.gen)); set('nAlive', speed ? String(T.alive) : '–'); set('nRec', !T.record ? '–' : track.points ? nombre(Sim.ptsDe(T.record.time)) : sec(T.record.time, T.record.time < 60 ? 2 : 1)); set('lEq', Equipe.nombre ? `${Equipe.nombre > 1 ? Equipe.nombre + ' autres équipes apprennent' : 'Une autre équipe apprend'} en même temps, ${nombre(Equipe.gens)} générations` : ''); set('say', say()); set('lNom', track.name); for (const b of $('famille').children) b.setAttribute('aria-pressed', (b.dataset.v === 'univ') === !!T.uni); if (chartGen !== T.gen) { chartGen = T.gen; drawChart(); } }
  $('famille').onclick = e => { const b = e.target.closest('button'); if (b) { changerIA(b.dataset.v === 'univ', true); follow = demo = null; snap = true; jouer('valider'); } };
  const SP = [[1, '×1'], [3, '×3'], [10, '×10'], [0, 'Turbo']]; $('speeds').innerHTML = SP.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
  function setSpeed(v) { speed = v; demo = null; follow = null; snap = true; for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.v === v); }
  $('speeds').onclick = e => { const b = e.target.closest('button'); if (b) { setSpeed(+b.dataset.v); jouer('valider'); } };
  const CAMS = Regard.VUES;
  function nextCam() { const k = Object.keys(CAMS), avantCam = camMode; camMode = k[(k.indexOf(camMode) + 1) % k.length]; if (race && race.humans.length === 1 && !/capot|avant|circuit/.test(camMode + avantCam)) glisser(320); $('bCam').textContent = 'Vue : ' + CAMS[camMode].toLowerCase(); if (Regard.estVue(camMode)) { REG.cam = camReg = camMode; store.set('reglages', REG); } layout(); snap = true; if (race && phase === 'course') annoncer(views[0], CAMS[camMode], '', 'petit'); }
  // Caméra verrouillée ou libre (touche V) : le choix est gardé dans les réglages
  let regardAvant = 'retour';
  function verrouiller() { const c = REG.camera; if (c.regard === 'verrou') c.regard = regardAvant; else { regardAvant = c.regard; c.regard = 'verrou'; } appliquer(); annoncer(views[0], c.regard === 'verrou' ? 'Caméra verrouillée' : 'Caméra libre', '', 'petit'); jouer('onglet'); }
  const conduit = () => phase === 'labo' || phase === 'course' && !!race && Regard.estVue(camMode);
  const brancherToile = () => Regard.brancher($('view'), conduit, (x, y) => { const R = RECTS(views.length || 1), i = R.findIndex(r => x >= r[0] * innerWidth && x < (r[0] + r[2]) * innerWidth && y >= r[1] * innerHeight && y < (r[1] + r[3]) * innerHeight); return Math.max(0, i); }); brancherToile();
  $('bCam').onclick = nextCam; const tog = (id, f) => $(id).onclick = () => $(id).setAttribute('aria-pressed', f()); tog('bLine', () => (lineFor = undefined, showLine = !showLine)); tog('bRays', () => showRays = !showRays);
  let sure = 0; $('bReset').onclick = () => { const b = $('bReset'); if (!sure) { b.textContent = 'Effacer cet apprentissage ?'; sure = setTimeout(() => { sure = 0; b.textContent = 'Repartir de zéro'; }, 3000); return; } clearTimeout(sure); sure = 0; b.textContent = 'Repartir de zéro'; load(track.id, true); pack(); };
  const more = $('more'); if (etroit.matches || innerHeight < 481) more.open = false; more.ontoggle = () => { chartGen = -1; if (phase === 'labo') ui(); };
  $('bCirc').onclick = () => Menu.aller('circuits', { but: 'labo' });
  function labo(on) { if (on) Passage.volet(); quitter(); for (const e of [$('panel'), $('tools')]) on ? Passage.entrer(e) : Passage.sortir(e); follow = demo = null; if (on) { phase = 'labo'; changerIA(store.get('ia:mode') === 'univ'); chartGen = -1; ui(); son('musique', track.theme); } }

  /* ---------- clavier, tactile ---------- */
  addEventListener('keydown', e => {
    if (e.ctrlKey && e.code !== 'ControlRight' && !(Input.down.ControlRight && Input.uses(e.code)) /* Ctrl droit est un frein à main : il ne doit pas bloquer les autres touches */ || e.metaKey || e.altKey) return; reveiller(); if (e.isTrusted && !e.target.matches?.('input')) modeTactile(false); if (e.key?.toLowerCase() === 'm' && !e.repeat && Menu.ecran !== 'amis' /* le M d'un code de salon */ && !e.target.matches?.('input')) { muet(); return; } if (Menu.touche(e)) return;
    if (phase === 'fin' && race && !race.salon && !surPodium && !e.repeat && tFin > .35 && /^(Enter|NumpadEnter|Escape)$/.test(e.code)) { e.preventDefault(); versPodium(race); return; }
    if (phase === 'labo') { if (e.code === 'KeyC' && !e.repeat) nextCam(); else if (e.code === 'KeyV' && !e.repeat) verrouiller(); return; } if (phase !== 'course' && phase !== 'fin') return; const fini = phase === 'fin';
    if (e.code === 'KeyC' && !fini) { if (!e.repeat) nextCam(); } else if (e.code === 'KeyV' && !fini) { if (!e.repeat) verrouiller(); } else if (e.code === 'KeyR' || e.code === 'Backspace') { e.preventDefault(); if (!e.repeat) startRace({ vite: true }); } else if ((e.code === 'Escape' || e.code === 'KeyP') && !fini) { e.preventDefault(); if (!e.repeat) pause(); } else if (Input.uses(e.code)) { Input.down[e.code] = true; e.preventDefault(); }
  });
  addEventListener('keyup', e => { Input.down[e.code] = false; }); addEventListener('blur', () => Input.clear()); addEventListener('pointerdown', e => { reveiller(); modeTactile(e.pointerType !== 'mouse'); }, true);
  // Manette débranchée en pleine conduite : la course attend. Ctrl droit tenu, un W voisin fermerait l'onglet : le navigateur demande d'abord
  addEventListener('gamepaddisconnected', e => { if (phase === 'course' && race && !race.salon && race.humans.some(h => !h.res && Input.tient(h.dev || 'tout', e.gamepad?.index))) { pause(); Mobile.dire('Manette débranchée. La course t\'attend.', 5000); } });
  addEventListener('beforeunload', e => { if (phase === 'course' && Input.down.ControlRight) { e.preventDefault(); e.returnValue = ''; } });
  Input.Tactile.brancher(); document.body.classList.toggle('tactile', tactile);
  $('bPause').onclick = pause; $('bRefaire').onclick = () => { if (phase === 'course' && race && (race.wait <= 0 || race.over)) startRace({ vite: true }); };
  // Boutons de manette qui servent pendant la course (les menus gèrent les leurs)
  function bouton(b) { reveiller(); Passage.presser(); if (b === 9 && phase === 'fin' && race && !race.salon && !surPodium && tFin > .35) return versPodium(race); if (phase === 'course') { if (race?.salon && AMIS.bouton(b)) return; if (b === 9) pause(); if (b === 3) nextCam(); if (b === 8) ECOLE?.actif ? ECOLE.passer() : startRace({ vite: true }); } }
  addEventListener('pagehide', pack); document.addEventListener('visibilitychange', () => { if (document.hidden) { Equipe.pause(true); pack(); if (race && !race.salon) pause(); son('silence', true); } else { son('silence', false); last = performance.now(); if (Menu.ecran === 'salon') Scores.sync(track.id); } });
  let couche = innerWidth > innerHeight; addEventListener('resize', () => { if (couche !== innerWidth > innerHeight) { couche = !couche; Input.Tactile.lacher(); /* un doigt posé avant la rotation n'a plus de sens */ Passage.tourner(); } chartGen = -1; layout(); tourner(); });

  /* ---------- caméras des menus ---------- */
  const orbite = { a: .75, h: 1.15, d: 5.6, va: 0, main: 0 };   // garage : tourné à la souris, au doigt ou au stick
  function camVitrine(f, z, dt, dist, large) {
    if (orbite.main > 0) orbite.main -= dt; else if (!calme()) orbite.a += dt * .1; orbite.a += orbite.va * dt; orbite.va *= Math.exp(-dt * 4);
    const a = f.h + orbite.a, d = dist, x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d, sol = Sim.zAt(track, x, y, f.idx); return { eye: [x, Math.max(z + orbite.h, (sol ?? z) + .5), -y], look: [f.x, z + .62, -f.y], fov: large ? 44 : 38 };
  }
  function camDecor(t) {
    if (CINE?.menu) try { const v = CINE.menu(track, t); if (v) return v; } catch (e) { console.warn('cinema', e.message); }
    const n = track.open ? track.fin : track.N, k = Math.floor(t / 9), u = t % 9, s = 30 + (k * 211) % Math.max(60, n - 120) + u * 3, p = world.at(s, k % 2 ? 2.5 : -2.5), q = world.at(s + 26, k % 2 ? -2 : 2); return { eye: [p.x, p.z + 2.2 + u * .25, -p.y], look: [q.x, q.z + 1.4, -q.y], fov: 58 };
  }
  addEventListener('pointermove', e => { if (Menu.plateau === 'garage' && e.buttons && e.target === $('view')) { orbite.a -= e.movementX * .008; orbite.h = borne(orbite.h + e.movementY * .008, .5, 3); orbite.main = 3; } });

  /* ---------- boucle ---------- */
  let tPodium = 0, tFin = 0, planAvant = null, last = performance.now(), acc = 0, saved = last, prevF = null, prevCar = null, frame = 0, keptAt = 0, horloge = 0;
  function focus(c, a) { const p = pose(c, a); if (prevCar === c && prevF) { p.dx = p.x - prevF.x; p.dy = p.y - prevF.y; } prevCar = c; prevF = p; return p; }
  // Les IA des autres coeurs s'arrêtent si l'image ralentit pendant la course, ou si la page est cachée
  let lent = 0, gene = false, depuisQ = 0; // depuisQ : ms depuis le dernier changement de qualité
  function menager(raw) {
    const c = phase === 'course' || phase === 'intro'; if (!c) { lent = 0; gene = false; } else if (raw < 400) { lent = lent * .96 + raw * .04; if (lent > 21) gene = true; } Equipe.pause(gene || document.hidden);
  }
  const baisser = async q => { if (!world.descendre) world.quality(q); else if (!await world.descendre(q)) return; slow = frame = 0; }; // préparée pendant que la course continue, puis d'une image à l'autre
  /* Écran ou navigateur limité à 30 images par seconde (économie d'énergie) : les images sont espacées, mais le travail (calcul puis carte graphique) finit vite.
     Baisser la qualité n'y changerait rien. charge : durée de ce travail, mesurée seulement quand les images semblent lentes ; tard : ms de lenteur d'affilée */
  let charge = 33, tard = 0; const bride = () => auto === 'auto' && slow > 24 && slow < 40 && charge < 15;
  function peser(t0) { const gl = world.gl; if (auto !== 'auto' || slow < 22 || !gl?.fenceSync) { if (slow < 22) charge = 33; return; } const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const voir = () => { const d = performance.now() - t0; if (!f || gl.isContextLost()) return; if (d < 60 && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) return setTimeout(voir, 1); gl.deleteSync(f); charge += (Math.min(60, d) - charge) * .1; }; setTimeout(voir, 1); }
  let rates = 0; // images ratées de suite
  function tick(now) { requestAnimationFrame(tick); try { boucle(now); } catch (e) { if (!SEC) throw e; SEC.panne(e, ++rates); if (!chantier) try { world.render(); } catch { /* même en panne, le décor reste à l'image ; secours.js s'occupe du reste */ } } }
  function boucle(now) {
    const t0 = performance.now();
    if (world.saute?.(now - last)) return; const raw = now - last, dt = Math.min(.1, Math.max(0, raw / 1000)); last = now; horloge += dt;
    if (chantier) { Menu.image(now, dt); planAvant = null; return; }
    if (Menu.plateau === 'plan') { Equipe.pause(true); Menu.image(now, dt); planAvant = null; snap = true; slow = frame = 0; return; } // l'éditeur couvre tout l'écran : rien à dessiner en 3D
    if (world.adapter) { const q = bride() ? world.level : world.adapter(raw - simMs); if (auto === 'auto' && q < world.level) baisser(q); }
    if (auto === 'auto' && raw > 0 && raw < 400) { if (!frame) depuisQ = 0; depuisQ += raw; const k = borne(raw / 550, 0, .1); slow += (Math.min(100, raw - simMs) - slow) * k; tard = slow > 25 ? tard + raw : 0; if (world.level > 1 && tard > (slow > 45 ? 700 : 1500) && depuisQ > (slow > 45 ? 1300 : 2500) && !bride()) { baisser(slow > 60 ? 1 : world.level - 1); slow = 0; frame = -1; } } simMs = 0; frame++; if (COUP) COUP.rythme = replay ? replay.vite * (replay.mem?.ralenti ?? 1) : phase === 'pause' && !race?.salon ? 0 : lenteur; menager(raw);
    if (conduit()) for (let i = 0; i < Math.max(1, views.length); i++) Regard.lire(i, views[i]?.h.dev || 'tout', dt, Input.manette); else if (phase !== 'pause') Regard.remettre();
    Menu.image(now, dt); const dots = [], sons = []; let f = null, seen = null, cam = null, inset = 0, low = 0;
    for (const [p, c] of parked) world.put(p, c, true);
    if (replay) ({ f, cam } = imageReplay(dt, dots, sons)); else if (race) { f = imageCourse(dt, dots, sons); if (phase === 'intro') cam = intro.v; }
    else if (phase === 'labo') { ({ f, seen } = imageLabo(dt, dots)); sons.push(['ia', true, seen, f]); const p = $('panel'); if (!etroit.matches) inset = p.offsetWidth + 24; else low = Math.min(p.offsetHeight, innerHeight * .45); if (frame % 5 === 0) { ui(); if (more.open) { drawRadar(seen); drawBrain(seen, cerveau(seen)); } } }
    else { ({ f, cam } = imageMenu(dt, dots)); if (!cam) [inset, low] = Menu.cadre(); }
    if (T.record !== kept && now - keptAt > 1000) { keptAt = now; keep(); }
    // trajectoire de la championne, redessinée quand le record tombe
    const want = showLine && T.record && (phase === 'labo' || phase === 'course' || phase === 'pause') ? T.record.w : null; if (want !== lineFor && (now - lineAt > 900 || lineFor === undefined)) { lineAt = now; lineFor = want; world.setLine(want ? Sim.lap(track, want).path : null); }
    world.showRays(phase === 'labo' && showRays && !T.uni && seen && !seen.dead ? { x: f.x, y: f.y, h: f.h + (T.nw === Sim.NW2 && seen.vf > 5 ? Math.atan2(seen.vl, seen.vf) : 0) } : null); if (phase !== 'pause' || race?.salon) { world.fx(dt * lenteur); } enchainer(cam);
    if (cam) { [inset, low] = Menu.cadre(); world.camera('libre', { x: f.x, y: f.y, h: f.h, vf: 0, vl: 0, ...cam }, dt, snap, inset, low, 0); }
    else if (race && surPodium && phase === 'fin') {
      const g = race.salon ? AMIS.vainqueur(race) : race.humans.reduce((m, h) => h.res && h.res < m.res ? h : m, race.humans[0]); f = pose(g.c, acc / DT); [inset, low] = Menu.cadre(); const c = CINE?.podium?.(track, { ...f, idx: g.c.idx }, tPodium += dt);
      if (c) world.camera('libre', { x: f.x, y: f.y, h: f.h, vf: 0, vl: 0, ...c, fov: c.fov * (innerWidth < 760 ? 1.45 : 1) }, dt, snap, inset, low, 0); else world.camera('vitrine', f, dt, false, inset, low, 0);
    }
    else if (race && parVue()) { const regle = Menu.plateau === 'camera', c = regle && views.length < 2 ? Menu.cadre() : [0, 0]; views.forEach((v, i) => world.camera(camMode, v.f, phase === 'pause' && !race.salon && !regle ? 0 : dt, snap, c[0], c[1], i)); }
    else world.camera(camMode, f, dt, snap, inset, low, 0);
    snap = false; CHAP?.fin(); world.flush(); { const r = world.render(), vue = r !== false; if (vue) peser(t0); if (vue) { rates = 0; Passage.image(); } SEC?.image(vue, r === true); } AMIS?.image(world); if (frame % 2 && (phase === 'course' || phase === 'labo' || phase === 'pause')) { const q = race && ENVIE?.point(race.humans[0]); if (q) dots.push(q); drawMap(dots); }
    image(dt, sons, f, camMode === 'capot' && race); if (now - saved > 8000 && !(race && !race.over)) { saved = now; pack(); } if (phase === 'menu' && frame % 15 === 0 && !AMIS?.actif()) { if (Menu.ecran === 'salon' && picked?.has('niveau') && bande.L.length < 3) adversaires(1); else apprendreFiches(); } // en salon, aucun calcul qui fige : le départ est commun
  }
  /* Menus : d'un plan à l'autre, la caméra glisse si elle tourne autour de la même voiture, sinon les deux images se fondent. */
  let lenteur = 1; const AUTOUR = /^(vitrine|garage|grille|amis)$/;
  function enchainer(cam) {
    lenteur = 1; if (phase !== 'menu' || race || replay) { planAvant = null; return; } const pl = Menu.plateau, p = { pl, plan: cam?.plan, th: track.id }, a = planAvant; planAvant = p; if (!a || a.th !== p.th || a.pl === pl && a.plan === p.plan) return;
    if (!(a.pl !== pl && AUTOUR.test(pl) && AUTOUR.test(a.pl) && glisser(520))) { Passage.fondre(a.pl === pl ? 520 : 300); snap = true; }
  }
  // Les fiches des circuits se calculent une par une quand rien ne presse
  function apprendreFiches() { const id = Circuits.TOUS.find(i => !Circuits.connue(i)); if (!id) return; const f = Circuits.fiche(id, track.id === id); let xp = 0; for (const p of Scores.seats) xp += Profil.rattraper(p.id, f); if (xp && !Circuits.TOUS.some(i => !Circuits.connue(i))) for (const p of Scores.seats) Profil.verifier(p.id); Menu.fiche(id, xp); }
  // À plusieurs, tout le monde part du même point : au départ seulement, on écarte l'image des voitures (pas la simulation)
  function coteACote(c, p, i) { const n = views.length, k = borne(1 - c.s / 80, 0, 1), d = (i - (n - 1) / 2) * Math.min(3.2, 9.6 / n) * k * k * (3 - 2 * k); p.x -= track.TY[c.idx] * d; p.y += track.TX[c.idx] * d; }
  // Un fantôme juste derrière le joueur boucherait la caméra : sans la transparence, on ne le dessine pas
  function devantCamera(p) { if (REG.camera.transp || views.length > 1 || camMode !== 'suivre' || phase !== 'course') return false; const f = views[0].f, x = p.x - f.x, y = p.y - f.y, co = Math.cos(f.h), si = Math.sin(f.h), d = -(x * co + y * si); return d > 1.5 && d < 10 && Math.abs(-x * si + y * co) < 1.6; }
  function imageCourse(dt, dots, sons) {
    const direct = race.salon, fige = phase === 'pause' && !direct; if (phase === 'intro') { intro.t += dt; const v = intro.passe ? null : CINE.intro(track, intro.t); if (!v) finIntro(); else intro.v = v; }
    lenteur = fige ? 1 : elanFin(dt); if (!fige) Mobile.image(dt, attendTour); if (!fige && !attendTour && (direct || !Mobile.fige()) && phase !== 'intro') { if (direct) rattraper(240); else { acc = Math.min(acc + dt * lenteur, .1); if (lenteur === 1) acc = Math.max(0, acc + Cadence.caler(acc % DT, dt)); let pas = 0; while (acc >= DT && race && pas++ < 240) { raceTick(); acc -= DT; } } } const modeste = world.level < 2 || gene; if (fige || race.over || !modeste) crunch(fige ? 6 : Equipe.nombre ? .5 : modeste ? 2 : race.over || race.wait > 0 ? 5 : tactile ? 1.5 : 3); /* en conduite, un appareil modeste ne calcule que la course */ // les autres coeurs travaillent : on laisse l'image tranquille
    const a = Math.min(1, acc / DT), libre = phase === 'intro';
    views.forEach((v, i) => {
      const m = v.h.c, p = pose(m, a), elan = DEP ? DEP.coup(m) : 0; if (direct) AMIS.grille(v.h, p, m, race); v.vrai = { x: p.x, y: p.y }; if (views.length > 1) coteACote(m, p, i); if (v.f && !snap) { p.dx = p.x - v.f.x; p.dy = p.y - v.f.y; } v.f = p; dots.unshift([p.x, p.y, v.h.dot, 6]); sons.push([v.h.id, true, m, p]);
      if (direct?.spectateur) return; if (camMode !== 'capot' || views.every((o, j) => j >= i || Math.hypot(p.x - o.f.x, p.y - o.f.y) > 1.6)) show(m, p, v.h.color, fige ? 0 : dt); /* deux cockpits confondus : un seul est dessiné */ p.vf += elan; if (!libre) viewHud(v, fige ? 0 : dt, race.order(v.h));
    });
    DEP?.image(race); for (const o of race.rivals) { const p = pose(o.c, a); if (direct) { AMIS.grille(o, p, o.c, race); o.aff = p; if (o.cache) continue; } DEP?.placer(o.c, p); if (camMode === 'circuit' || libre || views.every(v => Math.hypot(p.x - v.vrai.x, p.y - v.vrai.y) > 1.2) && !devantCamera(p)) show(o.c, p, o.color, fige ? 0 : dt); dots.unshift([p.x, p.y, o.dot || o.color, direct ? 5 : 4]); sons.push([o.name, false, o.c, p]); }
    // arrivé avant les autres : on suit ceux qui courent encore
    const vu = direct && AMIS.spectacle(race); if (vu !== (direct?.regarde || null)) { if (direct) direct.regarde = vu; snap = true; Passage.volet({ ms: 320, muet: true }); }
    if (vu) { for (const s of sons) s[1] = s[2] === vu.c; if (direct.spectateur) { dots.pop(); sons.shift(); } const q = { ...vu.aff }, z = direct.avant; if (z && !snap) { q.dx = q.x - z.x; q.dy = q.y - z.y; } direct.avant = q; views[0].f = q; }
    return views[0].f;
  }
  function imageReplay(dt, dots, sons) {
    { const m = replay.S.rivals[replay.cible]; if (m.c.done) m.finA ??= m.c.t; /* au score, `res` n'est pas une durée */ if (m.c.t > (m.finA ?? 1e9) + 2.5 || m.c.t > track.max) revoir(true); }
    acc = Math.min(acc + dt * replay.vite * (replay.mem?.ralenti ?? 1), .15); const S = replay.S; while (acc >= DT) { S.tick(); if (track.tas) COUP?.pas(track, S.voitTas ||= S.rivals.map((o, i) => ({ o, get c() { return o.c; }, get moi() { return i === replay.cible; } }))); acc -= DT; replay.t += DT; } const a = acc / DT, R = S.rivals, moi = R[replay.cible]; let f = null;
    for (const o of R) { const p = pose(o.c, a); if (o === moi) f = p; else if (f && Math.hypot(p.x - f.x, p.y - f.y) < 1.2) continue; show(o.c, p, o.color, dt); sons.push([o.name, o === moi, o.c, p]); }
    return { f, cam: camTele({ ...moi.c, ...f, s: moi.c.s, s0: moi.c.s0, idx: moi.c.idx }) };
  }
  let apercuCam = false;
  function imageLabo(dt, dots) {
    let f, seen; if (speed) {
      acc += dt * speed; const b0 = performance.now(), e = b0 + 11; while (acc >= DT) { if (performance.now() > e) { acc = 0; break; } for (const c of T.cars) { c.px = c.x; c.py = c.y; c.ph = c.h; c.pz = c.alt; } if (T.step()) { follow = null; snap = true; COUP?.nouveau(track); } else if (track.tas && follow) COUP?.pas(track, [{ c: follow, moi: true }]); acc -= DT; }
      simMs += performance.now() - b0; const a = acc / DT, L = leader(); if (L !== follow) { const o = follow || prevF; if (!o || Math.hypot(o.x - L.x, o.y - L.y) > 25) snap = true; follow = L; prevF = null; } seen = follow;
      T.cars.forEach((c, i) => { if (c === follow) return; const p = pose(c, c.dead ? 1 : a); show(c, p, c.dead ? '#6d747b' : HUES[i], dt, true); if (!c.dead) dots.push([p.x, p.y, HUES[i], 3]); }); f = focus(follow, a);
    } else {
      crunch(8); acc = Math.min(acc + dt, .1); if (!demo || demo.dead || demo.done && demo.t > (demo.finA ??= demo.t) + 1.2 || demo.t - demo.bestT > 3) { demo = Sim.newCar(track); demo.w = T.champ || T.pop[0]; COUP?.nouveau(track); snap = true; prevF = null; }
      while (acc >= DT) { adv(demo, () => Sim.drive(track, demo, demo.w, false)); if (track.tas) COUP?.pas(track, [{ c: demo, moi: true }]); acc -= DT; } seen = demo; f = focus(demo, acc / DT);
    }
    show(seen, f, AI, dt); dots.push([f.x, f.y, AI, 6]); return { f, seen };
  }
  // Menus : les voitures des pilotes sur la grille, vues en vitrine ou au loin pendant les plans de décor
  function imageMenu(dt) {
    if (Menu.plateau === 'camera') { // aperçu des réglages de caméra : la voiture à l'entrée d'un virage serré
      const w = [...tournants].filter(t => t.s0 > 60).sort((a, b) => Regard.note(a)[1] - Regard.note(b)[1])[0], q = world.at(Math.max(20, (w?.s0 || 60) - 16), 0), f = { x: q.x, y: q.y, h: q.h, vf: 19, vl: 0, r: 0, alt: 0 }; crunch(4); acc = 0; prevF = null; if (!apercuCam) snap = apercuCam = true;
      world.put({ idx: q.i, x: q.x, y: q.y, h: q.h, steer: .1 * (w?.sens || 0), spin: 0, v: 19 }, peinture(0)); return { f, cam: null };
    }
    apercuCam = false;
    if (!AMIS?.actif()) crunch(Equipe.nombre ? 2 : tactile ? 3 : 6); acc = 0; const pl = Menu.plateau, amis = pl === 'amis' && AMIS?.voitures(), n = amis ? Math.max(1, amis.length) : pl === 'grille' ? Math.max(1, Scores.seats.length) : 1, seul = pl === 'garage' ? Menu.pilote : 0; let f = null, z = 0;
    for (let i = 0; i < n; i++) { let coul; const q = world.at(6 - i * 5.2, n > 1 ? (i % 2 ? -1.7 : 1.7) : 0); world.put({ x: q.x, y: q.y, h: q.h, steer: .28, spin: 0 }, coul = pl === 'garage' || Menu.ecran === 'carriere' ? Menu.apercu || peinture(seul) : amis ? amis[i] || peinture(0) : peinture(i)); if (coul?.chapeau) CHAP?.poser(track, coul.chapeau, { x: q.x, y: q.y, h: q.h }); if (!i) { f = { x: q.x, y: q.y, h: q.h }; z = q.z; } }
    prevF = null; prevCar = null; if (pl === 'decor') return { f, cam: camDecor(horloge) }; if (n > 1) { const q = world.at(6 - (n - 1) * 2.6, 0); f = { x: q.x, y: q.y, h: q.h }; z = q.z; } return { f, cam: camVitrine(f, z, dt, (pl === 'grille' || amis ? 8 : 7) + (track.theme === 'stade' ? .8 : 0) + (n - 1) * 1.9 + (innerWidth < 760 ? 2.4 : 0), n > 1) };
  }

  /* ---------- démarrage ---------- */
  ENVIE?.brancher({ REG, jouer, annoncer, ecart: d => signe(d), get track() { return track; } });
  COUP?.init({ world, son }); CHAP?.init({ world });
  DEP?.init({ world, jouer, store, calme, vibrer(f, ms, i, doux) { vibrer(f, ms, i); if (REG.vib && tactile && !doux) navigator.vibrate?.(ms); } });
  Menu.init({
    get track() { return track; }, get T() { return T; }, get race() { return race; }, get res() { return res; }, get phase() { return phase; }, get picked() { return picked ||= deBase(); }, set picked(v) { picked = v; }, get filter() { return filter; }, set filter(v) { filter = v; }, get qualite() { return String(auto); }, get replay() { return replay; }, get enCharge() { return !!enCharge; }, get niveauQ() { return world.level; },
    fantomeBut, universelle, UNI, REG, PLACES, AI, BOSS, sec, tactile: () => tactile, plein: Mobile.plein, esc, de, pluriel, label, colorOf, deBase, rivals, rowsOf, son, jouer, askName, fermerNom, charger, startRace, openGrid, pause, reprendre, quitter, finSalon, commandes, enFond, annoncer: (t, s, c) => annoncer(views[0], t, esc(s), c), saison, labo, revoir, finRevoir, choisirQ, passer: () => { if (intro) { intro.passe = true; finIntro(); } }, setQ, appliquer, bouton, reveiller, orbite, garage: GAR,
  });
  // Une version plus neuve se propose dans les menus, jamais en course ni dans un salon qui joue
  if (typeof Version !== 'undefined') Version.init({ libre: () => !Menu.ecran || race || replay || enCharge || chantier || phase !== 'menu' || !$('who').hidden || AMIS?.actif() && AMIS.partie?.ph !== 'salon' ? false : Menu.ecran === 'accueil' ? [...document.querySelectorAll('#ecran [data-a=recharger]')].some(e => { const r = e.getBoundingClientRect(); return r.height && r.top < innerHeight - r.height; }) || 'haut' /* petit écran : « À ta portée » est masqué ou plus bas */ : 'barre', dire: () => { if (Menu.ecran === 'accueil') Menu.maj(); } });
  Mobile.init({ REG, tactile: () => tactile, get phase() { return phase; }, get race() { return race; }, get track() { return track; }, appliquer, pause, jouer, redessiner: () => { if (Menu.ecran) Menu.maj(); }, replacer: () => { layout(); if (Menu.ecran) Menu.maj(); } });
  SEC?.init({
    world, vues: () => RECTS(views.length || 1), occupe: () => !!(enCharge || chantier), pause: () => { if (!race?.salon) pause(); }, dire: t => Mobile.dire(t, 3500), liberer: () => Passage.liberer(), refaire: () => { world.refaire(); snap = true; },
    etat: () => ({ circuit: track?.id, saison: Saison.actuelle, metre: Math.round(race?.humans[0]?.c.s || 0), vue: camMode, phase, qualite: `${auto === 'auto' ? 'auto ' : ''}${world.level}`, echelle: world.echelle, carte: world.profil?.carte || '', textures: world.info?.memory.textures, geometries: world.info?.memory.geometries, enCourse: !!race && /course|pause|intro|fin/.test(phase), salon: !!race?.salon }),
    async ranimer(q) { if (world.profil) world.profil.conseil = Math.min(world.profil.conseil, q); world.quality(q, true); world.views(RECTS(views.length || 1)); await decor(); },
    toileNeuve() { // le navigateur ne rend pas le contexte : toile et rendu neufs, sous le même objet world pour tous les modules
      const v = $('view'), n = v.cloneNode(false); try { const w = World(n); world.abandonner(); v.replaceWith(n); Object.defineProperties(world, Object.getOwnPropertyDescriptors(w)); } catch (e) { console.warn('toile neuve', e.message); return false; }
      Passage.init({ world, vue: n, calme, son: (f, ...a) => son(f, ...a) }); brancherToile(); return true;
    },
  });
  let id0 = store.get('v') === 2 && store.get('last') || 'stade'; if (!Circuits.valable(id0)) id0 = 'stade'; /* première visite : le circuit le plus simple */ store.set('v', 2); setQ(auto); Menu.chargement(id0, true);
  const debut = enCharge = { id: id0 }; debut.p = new Promise(ok => setTimeout(async () => { await decor(() => load(id0, false, !!world.charger)); if (enCharge === debut) enCharge = null; appliquer(); setSpeed(3); $('bCam').textContent = 'Vue : ' + CAMS[camMode].toLowerCase(); last = performance.now(); if (!enCharge) Menu.chargement(null); Menu.aller('titre'); (document.fonts?.ready || Promise.resolve()).then(() => { chartGen = -1; }); requestAnimationFrame(tick); Scores.flush(); setTimeout(() => Scores.nettoyer(() => !race && !enCharge && !chantier).then(() => Avis.voir(true)), 6000); window.__dbg.pret = true; ok(); }, 60));
  window.__dbg = { REG, quitter, versPodium: () => versPodium(race), get T() { return T; }, get race() { return race; }, get views() { return views; }, get reperes() { return reperes; }, commandes, get phase() { return phase; }, get res() { return res; }, get replay() { return replay; }, crunch, world, startRace, openGrid, pause, revoir, charger, choisirQ, enCours: () => !!(enCharge || chantier) };
}
