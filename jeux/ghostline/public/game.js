/* Boucle de jeu, interface, sauvegarde. */
{
  const $ = id => document.getElementById(id), DT = Sim.DT, AI = '#ffd200';
  const store = Scores.backend, { b64, f32 } = Race, BOSS = '#a52bff', esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let ME = '#f0401a', PAINT = ME, COL = {};
  const sec = (t, d = 2) => t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(d).padStart(3 + d, '0') : t.toFixed(d);

  let world; try { world = World($('view')); } catch (e) { console.error(e); $('err').hidden = false; for (const i of ['panel', 'tools']) $(i).hidden = true; throw e; }

  /* ---------- circuit + entraîneur ---------- */
  let track, T, lineFor = null, follow = null, demo = null;
  function pack() {
    if (!T) return; const all = new Float32Array(T.n * T.nw); T.pop.forEach((w, i) => all.set(w, i * T.nw));
    const R = T.records, keep = R.length < 3 ? R : [R[0], R[R.length >> 1], R[R.length - 1]];
    store.set('t:' + track.id, { gen: T.gen, hist: T.hist, fit: T.champFit, champ: T.champ && b64(T.champ), pop: b64(all), rec: keep.map(r => ({ gen: r.gen, time: r.time, w: b64(r.w) })) });
  }
  function load(id, fresh) {
    if (T && !fresh) pack(); track = Sim.makeTrack(id); let o = {}; const d = !fresh && store.get('t:' + track.id);
    if (d) try { const a = f32(d.pop), n = a.length / track.nw; if (n === 60) o = { gen: d.gen, hist: d.hist, champFit: d.fit, champ: d.champ && f32(d.champ), pop: Array.from({ length: n }, (_, i) => a.slice(i * track.nw, (i + 1) * track.nw)), records: d.rec.map(r => ({ gen: r.gen, time: r.time, w: f32(r.w) })) }; } catch { o = {}; }
    kept = null; picked = null;
    T = new Sim.Trainer(track, o); lineFor = undefined; follow = demo = null; snap = true;
    if (!fresh) { theme(); world.setTrack(track); } else world.clearFx(); store.set('last', track.id); drawMapBase(); chartGen = -1; ui();
    if (mode === 'race') openGrid();
  }

  /* ---------- ambiance ---------- */
  let parked = [];
  function theme() {
    const n = track.theme !== 'stade'; document.body.classList.toggle('night', n); document.body.classList.toggle('glisse', track.drift); const cs = getComputedStyle(document.body); for (const k of ['ink', 'mu', 'line', 'me']) COL[k] = cs.getPropertyValue('--' + k).trim();
    [ME, PAINT] = track.theme === 'touge' ? ['#ffffff', 'panda'] : track.theme === 'tokyo' ? ['#ff5a1f', '#ff5a1f'] : ['#f0401a', '#f0401a'];
    Music.style(track.theme === 'tokyo' ? 'phonk' : 'euro');
    parked = []; const cols = ['#1573c9', '#e9ecef', '#d81e5b', '#12a37a', '#ffb52e', '#6a35d9', '#c9ced4', '#111318'];
    if (n) { const q = track.theme === 'tokyo'; for (let k = 0; k < (q ? 12 : 0); k++) { const s = k % 2 ? 1 : -1, i = (14 + Math.floor(k / 2) * 7) % track.N, o = s * (track.hw + 3.1); parked.push([{ x: track.X[i] - track.TY[i] * o, y: track.Y[i] + track.TX[i] * o, h: Math.atan2(track.TY[i], track.TX[i]) + s * -1.0 }, cols[k % 8]]); } }
  }
  // Affiche une voiture : roues braquées, contre-braquage, roulis, fumée et traces
  function show(c, p, color, dt, many) {
    const sl = c.vf > 6 ? Math.atan2(c.vl, c.vf) : 0; c.ws = ((c.ws || 0) + c.vf * dt / .33) % 6.2832; world.put({ x: p.x, y: p.y, h: p.h, roll: Math.max(-.1, Math.min(.1, c.r * c.vf * .0024)), steer: Math.max(-.62, Math.min(.62, c.st * .3 + sl * .85)), spin: c.ws, brake: c.gas < 0 || c.hb }, color);
    const n = c.dead ? 0 : Math.max(0, Math.min(1, track.drift ? Math.max((Math.abs(c.vl) - 1.6) / 6, c.hb && c.vf > 7 ? .5 : 0) : (Math.abs(c.vl) - 3) / 8)); world.slide(c, p, n, dt, many);
  }

  /* ---------- état ---------- */
  let mode = 'train', speed = 3, camMode = 'suivre', snap = true, showLine = true, showRays = true, race = null, chartGen = -1, mapBase = null, lineAt = 0;
  let auto = store.get('q') || 'auto', slow = 0, simMs = 0;
  const HUES = Array.from({ length: 60 }, (_, i) => ['#1da3e8', '#ffffff', '#27b8a6', '#f58fb0', '#8d6be0', '#9bd13c'][i % 6]);
  const adv = (c, f) => { c.px = c.x; c.py = c.y; c.ph = c.h; f(); };
  const pose = (c, a) => c.px === undefined ? c : { x: c.px + (c.x - c.px) * a, y: c.py + (c.y - c.py) * a, h: c.ph + (c.h - c.ph) * a, vf: c.vf, vl: c.vl, r: c.r };

  // Entraînement invisible : autant de pas que le budget le permet
  function crunch(ms) { const e = performance.now() + ms; simMs += ms; do { for (let i = 0; i < 12; i++) T.step(); } while (performance.now() < e); }
  function leader() {
    let b = null; for (const c of T.cars) if (!c.dead && !c.done && (!b || c.s > b.s)) b = c; if (!b) return follow || T.cars[0];
    if (follow && T.cars.includes(follow) && !follow.dead && !follow.done && b.s - follow.s < 12) return follow; return b;
  }

  /* ---------- classement ---------- */
  let kept = null, picked = null, filter = 'tous';
  // Chaque record de l'IA en cours d'entraînement entre dans le top 10 des IA
  function keep() { const r = T.record; if (!r || r === kept) return; kept = r; Scores.add(track.id, 'ia', { t: r.time, b: Sim.lap(track, r.w).bonus, gen: r.gen, w: b64(r.w) }); if (!$('grid').hidden) table(); }
  const SEAT = i => [ME, '#19b5ff', '#2fd36b', '#ff4fa0'][i], OTHER = ['#8fb3c9', '#e39b5b', '#b58be0', '#6fc7a5', '#d98a9f', '#a9b665', '#7f9be0', '#c9b48a'];
  const colorOf = who => { if (who === 'ia') return AI; const i = Scores.seats.findIndex(p => p.id === who); if (i >= 0) return SEAT(i); let h = 0; for (const c of who) h = (h * 31 + c.charCodeAt(0)) >>> 0; return OTHER[h % 8]; };
  const de = n => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(n) ? 'd\'' : 'de ') + n;
  const label = e => e.who === 'ia' ? `${e.by ? 'IA ' + de(Scores.name(e.by)) : 'IA'}, génération ${e.gen}` : Scores.name(e.who), when = e => e.date ? new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
  const active = () => Scores.seats;
  // Adversaires choisis : « boss », « moi », « live » ou l'identifiant d'un temps du classement
  function rivals() {
    const out = [], seen = new Set(), put = (e, name, color, tag) => { if (seen.has(e.id)) return; seen.add(e.id); out.push({ name, color, entry: e, tag }); }, best = Scores.best(track.id);
    if (picked.has('boss') && best) put(best, 'Boss : ' + label(best), BOSS, 'boss');
    if (picked.has('moi')) for (const p of active()) { const e = Scores.list(track.id, p.id)[0]; if (e) put(e, 'Record ' + de(p.name), '#8fb3c9', 'moi'); }
    if (picked.has('live')) { const same = T.record && Scores.list(track.id, 'ia').find(e => Math.abs(e.t - T.record.time) < .005); if (!same || !seen.has(same.id)) put({ id: same ? same.id : 'live', brain: T.champ || T.pop[0], gen: T.gen }, T.record ? `IA du moment (gén. ${T.record.gen})` : `IA du moment (gén. ${T.gen})`, AI, 'live'); }
    const pal = ['#19d3ff', '#ff8a1f', '#7ee04a', '#ff5fa8', '#c9ced4', '#e8d9a0', '#4a6bff', '#d81e5b']; for (const id of picked) { const e = Scores.get(track.id, id); if (e) put(e, `${label(e)}, ${sec(e.t)}`, pal[out.length % 8]); }
    return out;
  }
  function rowsOf() { const A = Scores.all(track.id); if (filter === 'tous') return A; if (filter === 'pilotes') { const s = new Set(); return A.filter(e => !s.has(e.who) && s.add(e.who)); } return Scores.list(track.id, filter); }
  function table() {
    const every = Scores.all(track.id), best = every[0] || null, hum = active(), others = [...new Set(every.map(e => e.who))].filter(w => w !== 'ia' && !hum.some(p => p.id === w)).sort((a, b) => Scores.name(a).localeCompare(Scores.name(b)));
    if (!['tous', 'pilotes', 'ia'].includes(filter) && !hum.some(p => p.id === filter) && !others.includes(filter)) filter = 'tous';
    const L = rowsOf(), tabs = [['tous', 'Tous'], ['pilotes', 'Un par pilote'], ['ia', 'IA'], ...hum.map(p => [p.id, p.name])];
    $('gTabs').innerHTML = tabs.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === filter}">${esc(n)}</button>`).join('') + (others.length ? `<select id="gWho" aria-label="Voir les temps d'un pilote"><option value="">Autre pilote</option>${others.map(w => `<option value="${esc(w)}" ${w === filter ? 'selected' : ''}>${esc(Scores.name(w))}</option>`).join('')}</select>` : '');
    const live = T.record ? `génération ${T.record.gen}, ${sec(T.record.time)}` : `génération ${T.gen}, pas encore de tour complet`, mine = hum.map(p => Scores.list(track.id, p.id)[0]).filter(Boolean);
    $('gBase').innerHTML = [['boss', BOSS, 'Le boss', best ? `${label(best)}, ${sec(best.t)}` : 'Le premier tour bouclé le devient', !!best], ['moi', '#8fb3c9', hum.length > 1 ? 'Nos records' : 'Mon record', mine.length ? mine.map(e => sec(e.t)).join(' et ') : 'Aucun temps pour le moment', !!mine.length], ['live', AI, 'L\'IA du moment', live, true]].map(([k, c, n, d, ok]) => `<label class="${ok ? '' : 'off'}"><input type="checkbox" id="g-${k}" data-k="${k}" ${picked.has(k) ? 'checked' : ''}><i class="dot" style="background:${c}"></i><span><b>${n}</b><small>${esc(d)}</small></span></label>`).join('');
    $('gRows').innerHTML = L.length ? L.map((e, i) => `<label class="${e === best ? 'top' : ''}"><em>${i + 1}</em><i class="dot" style="background:${colorOf(e.who)}"></i><span>${esc(label(e))}<small>${[when(e), track.drift && e.b ? 'drift −' + e.b.toFixed(2) + ' s' : ''].filter(Boolean).join(', ')}</small></span><b>${sec(e.t)}</b><input type="checkbox" id="g-${esc(e.id)}" data-k="${esc(e.id)}" aria-label="Affronter ce temps" ${picked.has(e.id) ? 'checked' : ''}></label>`).join('') : '<p>Aucun temps sur ce circuit. Boucle un tour, ou laisse les IA s\'entraîner.</p>';
    $('gNet').textContent = !Scores.online ? 'Les temps sont gardés dans ce navigateur.' : Scores.state === 'coupé' ? `Serveur injoignable. ${Scores.pending ? 'Tes temps partiront dès son retour.' : 'Le classement peut être en retard.'}` : 'Classement commun à tous les pilotes du serveur.';
    const n = rivals().length; $('gGo').textContent = `Départ : ${hum.length} pilote${hum.length > 1 ? 's' : ''}, ${n} adversaire${n > 1 ? 's' : ''}`;
  }
  function people() {
    const act = active(), dev = Input.assign(act); $('gPeople').innerHTML = act.map((p, i) => `<div><i class="dot" style="background:${SEAT(i)}"></i><button data-name="${i}" title="Changer de pseudo">${esc(p.name)}</button><select id="dv-${i}" data-dv="${i}" aria-label="Commandes de ${esc(p.name)}">${['auto', 'zqsd', 'fleches', 'pad0', 'pad1', 'pad2', 'pad3'].map(d => `<option value="${d}" ${p.dev === d ? 'selected' : ''}>${d === 'auto' ? 'Auto : ' + Input.NAMES[dev[i]].split(' (')[0] : Input.NAMES[d]}</option>`).join('')}</select>${act.length > 1 ? `<button data-out="${i}" aria-label="Retirer ${esc(p.name)} de cet écran">Retirer</button>` : ''}${p.code ? `<small>Code pour reprendre ce pseudo ailleurs : <b>${esc(p.code)}</b></small>` : ''}</div>`).join('') + (act.length < Scores.SEATS ? `<button data-name="${act.length}" class="more">Ajouter un pilote sur cet écran</button>` : '');
  }
  // Choix du pseudo : au premier lancement, et pour chaque pilote ajouté
  let seat = 0, then = null;
  function askName(i, next) { seat = i; then = next; const p = Scores.seats[i]; $('nT').textContent = p ? 'Changer de pseudo' : i ? 'Pseudo du nouveau pilote' : 'Choisis ton pseudo'; $('nIn').value = p ? p.name : ''; $('nCode').value = ''; $('nCodeL').hidden = true; $('nErr').textContent = ''; $('nNo').textContent = p || i ? 'Annuler' : 'Regarder les IA'; $('who').hidden = false; $('nIn').focus(); $('nIn').select(); }
  $('nForm').onsubmit = async e => {
    e.preventDefault(); $('nOk').disabled = true; $('nErr').textContent = ''; const code = $('nCodeL').hidden ? '' : $('nCode').value.trim();
    try { await Scores.claim(seat, $('nIn').value, code); $('who').hidden = true; await Scores.sync(track.id); if (!$('grid').hidden) { people(); table(); } then?.(); } catch (x) { $('nErr').textContent = x instanceof TypeError ? 'Le serveur ne répond pas. Réessaie dans un instant.' : x.message; if (x.code === 'pris') { $('nCodeL').hidden = false; $('nCode').focus(); } else $('nIn').focus(); } finally { $('nOk').disabled = false; }
  };
  $('nIn').oninput = () => { $('nCodeL').hidden = true; $('nErr').textContent = ''; }; $('nNo').onclick = () => { $('who').hidden = true; if (!Scores.seats.length && mode === 'race') $('mTrain').click(); };
  $('gPeople').onclick = e => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.name !== undefined) askName(+d.name); if (d.out !== undefined) { Scores.leave(+d.out); people(); table(); } };
  Scores.onchange = tr => { if (track && tr === track.id && !$('grid').hidden) { const a = document.activeElement?.id; table(); if (a) $(a)?.focus({ preventScroll: true }); } };
  function openGrid() { race = null; keep(); if (!Scores.seats.length) { $('grid').hidden = true; askName(0, openGrid); $('hud').hidden = $('pl').hidden = $('pr').hidden = $('end').hidden = true; return; } Scores.sync(track.id); picked ||= new Set(['boss', 'moi', 'live']); Input.clear(); $('grid').hidden = false; $('hud').hidden = $('pl').hidden = $('pr').hidden = $('end').hidden = true; people(); table(); $('gGo').focus({ preventScroll: true }); snap = true; demo = null; }
  $('grid').addEventListener('change', e => { const d = e.target.dataset; if (d.k) { e.target.checked ? picked.add(d.k) : picked.delete(d.k); table(); $('g-' + d.k)?.focus(); return; } if (d.dv !== undefined) { Scores.seats[d.dv].dev = e.target.value; Scores.saveSeats(); const id = e.target.id; people(); $(id)?.focus(); } });
  $('gTabs').onchange = e => { filter = e.target.value || 'tous'; table(); };
  $('gTabs').onclick = e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.f; table(); } };
  $('gAll').onclick = () => { const L = rowsOf(), all = L.every(e => picked.has(e.id)); for (const e of L) all ? picked.delete(e.id) : picked.add(e.id); table(); };
  $('gDef').onclick = () => { picked = new Set(['boss', 'moi', 'live']); table(); }; $('gGo').onclick = startRace;
  addEventListener('gamepadconnected', () => { if (!$('grid').hidden) people(); });

  /* ---------- course ---------- */
  let views = [];
  const RECTS = n => n === 1 ? [[0, 0, 1, 1]] : n === 2 ? (innerWidth > innerHeight ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : [[0, 0, 1, .5], [0, .5, 1, .5]]) : [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]].slice(0, n);
  function layout() { const n = race ? race.humans.length : 1, R = race && camMode === 'suivre' ? RECTS(n) : [[0, 0, 1, 1]]; world.views(R); views.forEach((v, i) => { const r = RECTS(n)[i]; Object.assign(v.el.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' }); v.el.classList.toggle('low', r[1] > 0); }); document.body.dataset.split = n; }
  let loading = false;
  async function startRace() {
    if (loading) return; if (!Scores.seats.length) { openGrid(); return; } picked ||= new Set(['boss', 'moi', 'live']); keep(); const act = [...active()], dev = Input.assign(act), best = Scores.best(track.id), tr = track, riv = rivals();
    if (Scores.online) { loading = true; $('gGo').disabled = true; $('gGo').textContent = 'Chargement des adversaires'; await Scores.need(tr.id, [best, ...riv.map(x => x.entry)]); loading = false; $('gGo').disabled = false; if (track !== tr || mode !== 'race') return; }
    const ok = e => e.r || e.w || e.p || e.brain;
    race = new Race.Session(track, act.map((p, i) => ({ id: p.id, name: p.name, color: i ? SEAT(i) : PAINT, dot: SEAT(i), dev: dev[i], read: () => { const v = Input.read(dev[i]); return track.drift ? v : [v[0], v[2] ? -1 : v[1], 0]; } })), riv.filter(x => ok(x.entry)), best && ok(best) ? Race.run(track, best) : null);
    race.boss = best; $('grid').hidden = $('end').hidden = true; $('hud').hidden = false; const touch = dev.includes('tout'); $('pl').hidden = $('pr').hidden = !touch; document.activeElement?.blur?.();
    $('vhs').innerHTML = ''; views = race.humans.map(h => { const el = $('vh').content.firstElementChild.cloneNode(true); $('vhs').append(el); const q = {}; for (const n of el.querySelectorAll('[data-e]')) q[n.dataset.e] = n; q.who.textContent = race.humans.length > 1 ? h.name : ''; q.who.style.setProperty('--c', h.dot); q.keys.textContent = `${h.dev === 'tout' ? 'Flèches ou ZQSD' : Input.NAMES[h.dev]}${track.drift && h.dev === 'tout' ? ', Espace pour le frein à main' : ''}, R pour recommencer, C pour la caméra`; return { h, el, q, last: 0, pop: 0, f: null }; });
    layout(); world.clearFx(); snap = true; prevF = null; board();
  }
  function board() { if (race.humans.length > 1) { $('board').innerHTML = ''; return; } $('board').innerHTML = race.order().slice(0, 9).map((o, i) => `<div class="${o.human ? 'me' : ''}"><em>${i + 1}</em><i class="dot" style="background:${o.dot || o.color}"></i><span>${esc(o.name)}</span><b>${o.res ? sec(o.res) : ''}</b></div>`).join(''); }
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const LV = [[0, 'Drift'], [.5, 'Beau drift'], [1.1, 'Énorme drift'], [2, 'Roi du drift']];
  // Affichage d'un joueur : chrono, écart au boss, position, drift en cours
  function viewHud(v, dt, pos) {
    const m = v.h.c, q = v.q, c = m.combo; put(q.tm, sec(m.done ? m.time + m.bonus : m.t)); put(q.bon, track.drift ? 'Drift −' + m.bonus.toFixed(2) + ' s' : ''); put(q.kmh, String(Math.round(Math.abs(m.vf) * 3.6))); put(q.pos, race.all.length > 1 ? `${pos}/${race.all.length}` : '');
    if (track.drift && !m.done) { if (c > .06) { put(q.dName, LV.filter(l => c >= l[0]).pop()[1]); put(q.dVal, '−' + c.toFixed(2) + ' s'); q.drift.className = 'drift on'; v.pop = 0; } else if (v.last > .06) { v.pop = 1; q.drift.className = 'drift ' + (m.bump > 1.5 ? 'miss' : 'won'); } v.last = c; } else if (m.done) q.drift.className = 'drift'; if (v.pop > 0 && (v.pop -= dt * .9) <= 0) q.drift.className = 'drift';
    const ref = race.ref; if (ref && ref.time && m.s > 5) { if (frame % 6 === 0) { const x = ref.split[Math.min(Math.floor(m.s), ref.split.length - 1)], d = m.done ? m.time - ref.time : m.t - m.bonus - x; q.gap.className = d <= 0 ? 'up' : 'dn'; put(q.gap, (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2) + ' sur le boss'); } } else put(q.gap, '');
    q.keys.style.opacity = m.t > 5 ? 0 : 1; put(q.count, race.wait > 0 ? String(Math.ceil(race.wait / .6)) : m.done ? (v.h.res && race.humans.length > 1 ? 'Arrivé' : '') : m.t < .6 ? 'Go' : ''); q.count.classList.toggle('done', m.done);
  }
  // Un joueur vient de passer la ligne : son temps entre au classement s'il est dans son top 10
  function arrived(h) { if (!h.human) return; const old = Scores.list(track.id, h.id)[0], boss = Scores.best(track.id), e = { t: h.res, b: h.bonus, r: h.rec.a }; h.valid = h.auto || Race.verify(track, e); h.old = old && old.t; h.beat = !boss || h.res < boss.t; h.add = h.valid ? Scores.add(track.id, h.id, e) : { rank: 0, saved: true }; }
  function finish() {
    const rows = race.all.map(o => ({ name: o.name, color: o.dot || o.color, human: o.human, o, ...(o.res ? { t: o.res, b: o.bonus } : o.entry.t ? { t: o.entry.t, b: o.entry.b } : (l => ({ t: l.time, b: l.bonus }))(Race.run(track, o.entry))) })).sort((a, b) => (a.t || 1e9) - (b.t || 1e9)), hs = race.humans, one = hs.length === 1, h = hs[0], pos = rows.findIndex(x => x.human);
    const king = hs.filter(x => x.beat).sort((a, b) => a.res - b.res)[0]; $('eT').textContent = king ? (one ? 'Tu es le nouveau boss' : `${king.name} est le nouveau boss`) : one ? `${pos + 1}${pos ? 'e' : 'er'} sur ${rows.length}` : `Victoire de ${rows[pos].name}`;
    const up = one && rows[pos - 1]; $('eS').textContent = [up && up.t ? `Il te manque ${(h.res - up.t).toFixed(2)} s pour passer devant.` : '', ...hs.map(x => (one ? '' : x.name + ' : ') + (x.add.rank ? `${x.add.rank}${x.add.rank > 1 ? 'e' : 'er'} temps de ${one ? 'ton' : 'son'} top 10${x.old && x.res < x.old ? `, record battu de ${(x.old - x.res).toFixed(2)} s` : ''}.` : `hors du top 10.`)), one && !pos && !h.beat && Scores.best(track.id).t < h.res ? `Mais pendant ta course, une IA à l'entraînement a fait ${sec(Scores.best(track.id).t)} : c'est elle le boss.` : '', hs.some(x => !x.add.saved) ? 'Le stockage du navigateur est plein : ce temps ne sera pas gardé.' : ''].filter(Boolean).join(' ').replace(/^h/, 'H');
    $('eR').innerHTML = rows.map(x => `<div class="row ${x.human ? 'me' : ''}"><i class="dot" style="background:${x.color === 'panda' ? '#fff' : x.color}"></i><span>${esc(x.name)}${track.drift && x.t ? `<small>chrono ${sec(x.t + (x.b || 0))}, drift −${(x.b || 0).toFixed(2)}</small>` : ''}</span><b>${x.t ? sec(x.t) : 'abandon'}</b></div>`).join('');
    const R = race; setTimeout(() => { if (race !== R || mode !== 'race' || !$('grid').hidden) return; $('end').hidden = false; const L = $('eR'), m = L.querySelector('.me'); L.scrollTop = m ? m.offsetTop - (L.clientHeight - m.offsetHeight) / 2 : 0; }, 700);
  }
  function raceTick() {
    const was = race.over; race.tick(); race.humans.forEach((h, i) => { if (h.c.bump > 3) world.bump(h.c.bump * .09, i); }); while (race.events.length) arrived(race.events.shift()); if (race.over && !was) finish();
  }

  /* ---------- son ---------- */
  let au = null, sound = false;
  function audio(c) {
    if (!au) return; const x0 = au.x; if (x0.state === 'suspended') return; const v = sound && c ? Math.abs(c.vf) : 0, g = (v % 17) / 17, n = au.x.currentTime; au.o.frequency.setTargetAtTime(48 + v * 1.1 + g * 62, n, .04); au.p.frequency.setTargetAtTime(97 + v * 2.2 + g * 124, n, .04);
    au.g.gain.setTargetAtTime(sound && c ? .035 + (c.gas > 0 ? .03 : 0) : 0, n, .06); au.s.gain.setTargetAtTime(sound && c ? Math.min(.09, Math.max(0, Math.abs(c.vl) - 2) * .014) : 0, n, .05);
  }
  $('snd').onclick = () => {
    sound = !sound; $('snd').setAttribute('aria-pressed', sound); $('snd').blur();
    if (!au) try {
      const x = Music.ctx(), g = x.createGain(), f = x.createBiquadFilter(), o = x.createOscillator(), p = x.createOscillator(), s = x.createGain(), n = x.createBufferSource(), bf = x.createBuffer(1, x.sampleRate, x.sampleRate), bp = x.createBiquadFilter();
      const d = bf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; o.type = 'sawtooth'; p.type = 'square'; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = s.gain.value = 0; o.connect(f); p.connect(f); f.connect(g); g.connect(x.destination);
      n.buffer = bf; n.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1500; n.connect(bp); bp.connect(s); s.connect(x.destination); o.start(); p.start(); n.start(); au = { x, o, p, g, s };
    } catch { sound = false; } au && au.x.resume();
  };

  $('mus').onclick = () => { try { Music.set(!Music.on); } catch { /* audio indisponible */ } $('mus').setAttribute('aria-pressed', Music.on); $('mus').blur(); };

  /* ---------- dessins 2D ---------- */
  const ctx = (id, h) => { const c = $(id), w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1); h ||= c.clientHeight; if (!w) return null; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.height = h + 'px'; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; };
  function drawMapBase() { const p = new Path2D(); for (let i = 0; i < track.N; i += 3) p.lineTo(track.X[i], -track.Y[i]); p.closePath(); mapBase = p; }
  function drawMap(dots) {
    const m = $('map'); m.style.height = ''; const z = ctx('map'); if (!z) return; const [g, w, h] = z, [x0, y0, x1, y1] = track.box, k = Math.min((w - 8) / (x1 - x0), (h - 8) / (y1 - y0)), X = x => w / 2 + (x - (x0 + x1) / 2) * k, Y = y => h / 2 - (y - (y0 + y1) / 2) * k;
    g.save(); g.translate(X(0), Y(0)); g.scale(k, k); g.lineJoin = 'round'; g.strokeStyle = document.body.classList.contains('night') ? '#05060c' : '#14212e'; g.lineWidth = 11 / k; g.stroke(mapBase); g.strokeStyle = '#fff'; g.lineWidth = 6 / k; g.stroke(mapBase); g.restore();
    for (const [x, y, c, r] of dots) { g.beginPath(); g.arc(X(x), Y(y), r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#14212e'; g.stroke(); }
  }
  function drawChart() {
    const z = ctx('chart', 110); if (!z) return; const [g, w, h] = z, H = T.hist, laps = H.filter(r => r[2]); g.font = '600 13px Saira,sans-serif'; g.fillStyle = COL.mu;
    const L = laps.length > 1; $('cTitle').textContent = L ? 'Meilleur tour de chaque génération (s)' : 'Distance parcourue par génération';
    if (H.length < 2) { g.fillText('La courbe arrive après deux générations.', 0, 50); return; }
    const D = L ? laps : H, v = r => L ? r[2] : r[1] * 100, vs = D.map(v), lo = L ? Math.min(...vs) : 0, srt = [...vs].sort((a, b) => a - b), hi = L ? Math.max(lo + 1, Math.min(srt[srt.length - 1], lo * 1.8)) : 100, l = 36, a0 = D[0][0], a1 = Math.max(a0 + 1, D[D.length - 1][0]);
    const X = a => l + (a - a0) / (a1 - a0) * (w - l - 4), Y = q => 8 + (1 - (Math.min(hi, q) - lo) / (hi - lo)) * (h - 32);
    g.strokeStyle = COL.line; g.lineWidth = 1; for (const q of [lo, hi]) { g.beginPath(); g.moveTo(l, Y(q)); g.lineTo(w, Y(q)); g.stroke(); g.fillText(L ? q.toFixed(1) : q + '%', 0, Y(q) + 5); }
    g.strokeStyle = '#1583d8'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); D.forEach((r, i) => g[i ? 'lineTo' : 'moveTo'](X(r[0]), Y(v(r)))); g.stroke();
    g.fillText('gén. ' + a0, l, h - 3); g.textAlign = 'right'; g.fillText('gén. ' + a1, w, h - 3); g.textAlign = 'left';
  }
  function drawRadar(c) {
    const z = ctx('radar', 150); if (!z || !c) return; const [g, w, h] = z, cx = w * .36, cy = h - 24, R = 112; g.lineCap = 'round';
    Sim.RAYS.forEach((a, i) => { const d = Math.max(0, c.inp[i]), q = -Math.PI / 2 - a, len = d * (Math.abs(a) > 1.2 ? cx - 4 : R); g.strokeStyle = COL.line; g.lineWidth = 3; const f = Math.abs(a) > 1.2 ? cx - 4 : R; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(q) * f, cy + Math.sin(q) * f); g.stroke(); g.strokeStyle = d < .28 ? '#f0401a' : '#1583d8'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(q) * len, cy + Math.sin(q) * len); g.stroke(); });
    g.fillStyle = COL.ink; g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
    g.font = '600 13px Saira,sans-serif'; const x = w * .74, bw = w - x; const bar = (y, t, v, col) => { g.fillStyle = COL.ink; g.fillText(t, x, y); g.fillStyle = COL.line; g.fillRect(x, y + 6, bw, 8); g.fillStyle = col; g.fillRect(x + bw / 2, y + 6, v * bw / 2, 8); };
    if (track.drift) { g.fillStyle = COL.ink; g.fillText(c.hb ? 'Frein main' : Math.abs(c.slip) > .12 ? 'Drift' : 'Grip', x, 138); } bar(22, 'Volant', -(c.tst || 0), '#1583d8'); bar(64, (c.tgas || 0) < 0 ? 'Frein' : 'Gaz', c.tgas || 0, (c.tgas || 0) < 0 ? '#f0401a' : '#1583d8'); g.fillStyle = COL.ink; g.fillText(Math.round(Math.abs(c.vf) * 3.6) + ' km/h', x, 118);
  }

  /* ---------- interface ---------- */
  const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
  function say() {
    const r = T.record, H = T.hist, last = H[H.length - 1]; if (T.gen === 1) return 'Cerveaux tirés au hasard. Aucune ne sait conduire, le mur élimine.';
    if (!r) return T.away ? 'Départ depuis un endroit au hasard, pour apprendre tous les virages.' : `Meilleure distance : ${Math.round(Math.max(0, ...H.map(h => h[1])) * 100)} % du circuit. Les meilleures font des enfants.`;
    const f = T.records[0]; return f === r ? `Premier tour complet à la génération ${r.gen}. Maintenant elles cherchent la vitesse.` : `${last[3]} arrivées à la dernière génération. ${(f.time - r.time).toFixed(1)} s gagnées depuis le premier tour (gén. ${f.gen}).`;
  }
  function ui() { set('nGen', String(T.gen)); set('nAlive', speed ? String(T.alive) : '–'); set('nRec', T.record ? sec(T.record.time, T.record.time < 60 ? 2 : 1) : '–'); set('say', say()); if (chartGen !== T.gen) { chartGen = T.gen; drawChart(); } }
  const SP = [[1, '×1'], [3, '×3'], [10, '×10'], [0, 'Turbo']];
  $('speeds').innerHTML = SP.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('');
  function setSpeed(v) { speed = v; demo = null; follow = null; snap = true; for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.v === v); }
  $('speeds').onclick = e => { const b = e.target.closest('button'); if (b) setSpeed(+b.dataset.v); };
  const CAMS = { suivre: 'Vue : suivre', helico: 'Vue : hélico', circuit: 'Vue : circuit' };
  function nextCam() { const k = Object.keys(CAMS); camMode = k[(k.indexOf(camMode) + 1) % 3]; $('bCam').textContent = CAMS[camMode]; layout(); snap = true; }
  $('bCam').onclick = nextCam;
  function setMode(m) {
    mode = m; const r = m === 'race'; $('mTrain').setAttribute('aria-pressed', !r); $('mRace').setAttribute('aria-pressed', r); $('panel').hidden = $('tools').hidden = r; $('grid').hidden = $('hud').hidden = $('pl').hidden = $('pr').hidden = $('end').hidden = true;
    Input.clear(); document.activeElement?.blur?.(); snap = true; follow = demo = null; if (r) openGrid(); else { race = null; layout(); chartGen = -1; ui(); }
  }
  $('mTrain').onclick = $('eTrain').onclick = () => setMode('train'); $('mRace').onclick = () => setMode('race'); $('eAgain').onclick = startRace; $('eGrid').onclick = openGrid;
  const tog = (id, f) => $(id).onclick = () => $(id).setAttribute('aria-pressed', f()); tog('bLine', () => (lineFor = undefined, showLine = !showLine)); tog('bRays', () => showRays = !showRays);
  const QN = { auto: 'Qualité : auto', 2: 'Qualité : haute', 1: 'Qualité : moyenne', 0: 'Qualité : basse' }; function setQ(q) { auto = q; $('bQ').textContent = QN[q]; slow = 0; store.set('q', q); if (q !== 'auto') world.quality(+q); } $('bQ').onclick = () => { const k = ['auto', '2', '1', '0']; setQ(k[(k.indexOf(String(auto)) + 1) % 4]); };
  let sure = 0; $('bReset').onclick = () => { if (!sure) { $('bReset').textContent = 'Effacer cet apprentissage ?'; sure = setTimeout(() => { sure = 0; $('bReset').textContent = 'Repartir de zéro'; }, 3000); return; } clearTimeout(sure); sure = 0; $('bReset').textContent = 'Repartir de zéro'; load(track.id, true); pack(); };
  const more = $('more'); if (innerWidth <= 640) more.open = false; more.ontoggle = () => { chartGen = -1; ui(); };
  function options(id) { const o = ['tokyo', 'touge', 'stade', 'epingles', 'vitesse'].map(k => [k, Sim.TRACKS[k].name]); if (!Sim.TRACKS[id]) o.push([id, (id[0] === 'n' ? 'Tokyo surprise ' : 'Circuit surprise ') + id.slice(1)]); o.push(['newT', 'Tokyo au hasard (drift)'], ['new', 'Stade au hasard']); $('track').innerHTML = o.map(([k, n]) => `<option value="${k}">${n}</option>`).join(''); $('track').value = id; }
  $('track').onchange = () => { let id = $('track').value; if (id === 'new' || id === 'newT') id = (id === 'new' ? 'r' : 'n') + (1 + Math.floor(Math.random() * 9999)); load(id); options(track.id); $('track').blur(); };

  addEventListener('keydown', e => {
    if (e.ctrlKey && e.code !== 'ControlRight' || e.metaKey || e.altKey || e.target.closest?.('input,select')) return; const idle = !$('grid').hidden || !$('who').hidden;
    if (e.code === 'KeyC' && !idle) nextCam(); if (mode !== 'race' || idle) return; if (e.code === 'KeyR' || e.code === 'Backspace') { e.preventDefault(); if (!e.repeat) startRace(); return; } if (e.code === 'Escape') { openGrid(); return; }
    if (Input.uses(e.code) && !e.target.closest?.('#end')) { Input.down[e.code] = true; e.preventDefault(); }
  });
  addEventListener('keyup', e => { Input.down[e.code] = false; }); addEventListener('blur', () => Input.clear());
  for (const b of document.querySelectorAll('.pads button')) { const k = b.dataset.k; b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); Input.touch[k] = true; }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => Input.touch[k] = false; b.oncontextmenu = e => e.preventDefault(); }
  addEventListener('pagehide', pack); document.addEventListener('visibilitychange', () => document.hidden && pack()); addEventListener('resize', () => { chartGen = -1; layout(); });

  /* ---------- boucle ---------- */
  let last = performance.now(), acc = 0, saved = last, prevF = null, prevCar = null, frame = 0, keptAt = 0;
  function focus(c, a) { const p = pose(c, a); p.vf = c.vf; p.vl = c.vl; if (prevCar === c && prevF) { p.dx = p.x - prevF.x; p.dy = p.y - prevF.y; } prevCar = c; prevF = p; return p; }
  function tick(now) {
    const raw = now - last, dt = Math.min(.1, Math.max(0, raw / 1000)); last = now;
    if (auto === 'auto' && raw < 400) { slow = slow * .97 + (raw - simMs) * .03; if (frame > 150 && slow > 25 && world.level > 0) { world.quality(world.level - 1); slow = 0; frame = 0; } } simMs = 0; frame++; const dots = [], panel = innerWidth > 640 && mode === 'train' ? innerWidth <= 900 ? 262 : 294 : 0; let f = null, seen = null;
    for (const [p, c] of parked) world.put(p, c, true);
    if (race) {
      acc = Math.min(acc + dt, .1); while (acc >= DT) { raceTick(); acc -= DT; } crunch(race.over || race.wait > 0 ? 5 : 3);
      const a = acc / DT, ord = race.order(); views.forEach((v, i) => { const m = v.h.c, p = pose(m, a); p.vf = m.vf; p.vl = m.vl; if (v.f && !snap) { p.dx = p.x - v.f.x; p.dy = p.y - v.f.y; } v.f = p; show(m, p, v.h.color, dt); viewHud(v, dt, ord.indexOf(v.h) + 1); }); f = views[0].f;
      for (const o of race.rivals) { const p = pose(o.c, a); if (camMode === 'circuit' || views.every(v => Math.hypot(p.x - v.f.x, p.y - v.f.y) > 1.2)) show(o.c, p, o.color, dt); dots.push([p.x, p.y, o.color, 4]); }
      for (const v of views) dots.push([v.f.x, v.f.y, v.h.dot, 6]); audio(race.humans[0].c); if (frame % 12 === 0) board();
    } else {
      if (speed && mode === 'train') {
        acc += dt * speed; const e = performance.now() + 11, b0 = performance.now(); while (acc >= DT) { if (performance.now() > e) { acc = 0; break; } for (const c of T.cars) { c.px = c.x; c.py = c.y; c.ph = c.h; } if (T.step()) { follow = null; snap = true; } acc -= DT; }
        simMs += performance.now() - b0; const a = acc / DT, L = leader(); if (L !== follow) { const o = follow || prevF; if (!o || Math.hypot(o.x - L.x, o.y - L.y) > 25) snap = true; follow = L; prevF = null; } seen = follow;
        T.cars.forEach((c, i) => { if (c === follow) return; const p = pose(c, c.dead ? 1 : a); show(c, p, c.dead ? '#6d747b' : HUES[i], dt, true); if (!c.dead) dots.push([p.x, p.y, HUES[i], 3]); });
        f = focus(follow, a); show(follow, f, AI, dt); dots.push([f.x, f.y, AI, 6]);
      } else {
        crunch(8); acc = Math.min(acc + dt, .1);
        if (!demo || demo.dead || demo.done && demo.t > demo.time + 1.2 || demo.t - demo.bestT > 3) { demo = Sim.newCar(track); demo.w = T.champ || T.pop[0]; snap = true; prevF = null; }
        while (acc >= DT) { adv(demo, () => Sim.drive(track, demo, demo.w, false)); acc -= DT; } seen = demo; f = focus(demo, acc / DT); show(demo, f, AI, dt); dots.push([f.x, f.y, AI, 6]);
      }
      audio(mode === 'train' ? seen : null); if (frame % 5 === 0) { ui(); if (more.open) drawRadar(seen); }
    }
    if (T.record !== kept && now - keptAt > 1000) { keptAt = now; keep(); }
    // trajectoire de la championne, redessinée quand le record tombe
    const want = showLine && T.record ? T.record.w : null; if (want !== lineFor && (now - lineAt > 900 || lineFor === undefined)) { lineAt = now; lineFor = want; world.setLine(want ? Sim.lap(track, want).path : null); }
    world.showRays(mode === 'train' && showRays && seen && !seen.dead ? { x: f.x, y: f.y, h: f.h } : null);
    world.fx(dt); world.flush(); const low = innerWidth <= 640 && mode === 'train' ? Math.min($('panel').offsetHeight, innerHeight * .4) : 0; if (race && camMode === 'suivre') views.forEach((v, i) => world.camera(camMode, v.f, dt, snap, 0, 0, i)); else world.camera(camMode, f, dt, snap, panel, low, 0); snap = false; world.render(); if (frame % 2) drawMap(dots);
    if (now - saved > 8000 && !(race && !race.over)) { saved = now; pack(); }
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('grid').hidden) Scores.sync(track.id); });
  const id0 = store.get('v') === 2 && store.get('last') || 'tokyo'; store.set('v', 2); setQ(auto); load(id0); options(track.id); layout(); setSpeed(3); (document.fonts?.ready || Promise.resolve()).then(() => { chartGen = -1; }); requestAnimationFrame(tick); Scores.flush(); if (!Scores.seats.length) askName(0);
  window.__dbg = { get T() { return T; }, get race() { return race; }, get views() { return views; }, crunch, world, startRace, openGrid };
}
