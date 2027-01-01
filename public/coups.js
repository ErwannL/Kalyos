/* Tas « à double tranchant » : le lien entre la simulation (c.tasN, voir sim.js) et ce que le joueur voit, entend et lit.
   - Coups.monter(T, o) : après chaque construction du décor. Pose le repère au sol de la ligne risquée, remet les tas entiers.
   - Coups.nouveau(T)   : course neuve, recommencée, revue : tout est remis en place.
   - Coups.pas(T, L, vise) : après un pas de simulation. L : toutes les voitures visibles [{ c, moi }] ; `moi` : celle(s) pour qui l'écran est vrai.
       Un tas éclate au passage de n'importe quelle voiture. Il se reforme avant qu'une voiture `moi` n'arrive, si elle ne l'a pas percuté elle-même à ce tour.
   - Coups.suivre(h, c, refs) : ce que le tas a coûté ou rapporté au joueur, comparé à une référence qui l'a contourné. Sinon, rien.
   decor/tas.js (« Tas »), le son et la caméra sont facultatifs : sans eux, les textes et les comptes restent justes. */
const Coups = (() => {
  const L30 = 36, L80 = 72, PAS = 12;                    // fenêtre de mesure : 36 m avant le tas, 72 m après ; les temps sont notés tous les 12 m
  const GENRES = { feuilles: { nom: 'léger', sec: .22, ms: 90 }, bonhomme: { nom: 'moyen', sec: .45, ms: 150 }, pneus: { nom: 'lourd', sec: .85, ms: 260 } };
  let J = null, T = null, vus = new WeakMap(), casses = new Map(), peint = null, dit = new Set();
  const tas = (f, ...a) => { if (typeof Tas === 'undefined' || typeof Tas[f] !== 'function') return; try { return Tas[f](...a); } catch (e) { if (!dit.has(f)) { dit.add(f); console.warn('tas', f, e.message); } } };
  const aDesTas = t => !!t?.tas?.length, tourA = (t, s) => Math.floor(s / t.L);
  function nouveau(t) { T = t; vus = new WeakMap(); casses.clear(); if (aDesTas(t)) tas('reset'); }

  /* ---------- ligne risquée : quatre petits chevrons ambrés devant chaque tas ---------- */
  function effacer() { if (!peint) return; peint.parent?.remove(peint); peint.geometry.dispose(); peint.material.dispose(); peint = null; }
  function monter(t, o = {}) {
    effacer(); nouveau(t); const W = J?.world; if (!aDesTas(t) || !W?.scene || typeof THREE === 'undefined') return;
    const P = [], A = [], I = [], v = (x, y, z, a) => { P.push(x, z + .05, -y); A.push(1, .62, .12, a); return P.length / 3 - 1; };
    for (const q of t.tas) for (const [k, d] of [31, 24, 17, 10].entries()) {
      const a = [.5, .62, .74, .86][k], pt = (u, w) => { const p = W.at(q.s - d + u, q.off + w); return v(p.x, p.y, Sim.zAt(t, p.x, p.y, p.i) ?? p.z ?? 0, a); };
      for (const s of [-1, 1]) { const n = [pt(1, 0), pt(-.3, s * .85), pt(-1, s * .85), pt(.3, 0)]; I.push(...(s > 0 ? [n[0], n[1], n[2], n[0], n[2], n[3]] : [n[0], n[2], n[1], n[0], n[3], n[2]])); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    peint = new THREE.Mesh(g, m); peint.name = 'ligne risquée'; peint.renderOrder = 2; W.scene.add(peint);
  }

  /* ---------- éclater, reformer ---------- */
  // Un choc nouveau pour cette voiture, ou null. Une voiture remise en place (recommencer, retour en arrière) remet les tas debout.
  function choc(c) {
    const n = c.tasN || 0, avant = vus.get(c); vus.set(c, n); if (avant === undefined || n === avant) return null; if (n < avant) return 'retour';
    const q = T.tas[c.tasK]; return q ? { k: q.k ?? c.tasK, q, force: Math.max(0, Math.min(1, c.tasF || 0)), ecart: Math.max(-1, Math.min(1, c.tasE || 0)) } : null;
  }
  // Distance avant qu'une voiture atteigne ce tas, et si elle le trouvera entier
  function devant(c, q, k) {
    const s = c.s0 ?? 0; let d = q.s - s; if (!T.open) d -= Math.floor(d / T.L) * T.L; if (d < 0) return null;
    return { d, t: d / Math.max(6, c.vf || 0), entier: (c.tasTour?.[k] ?? -9) !== tourA(T, c.s + d) };
  }
  const attendu = (L, q, k) => { let m = null; for (const o of L) { if (!o.moi || o.c.done) continue; const a = devant(o.c, q, k); if (a?.entier && (!m || a.t < m.t)) m = a; } return m; };
  function pas(t, L) {
    if (!aDesTas(t)) return; if (T !== t) nouveau(t);
    for (const o of L) {
      const c = o.c, x = choc(c); if (!x) continue; if (x === 'retour') { if (o.moi) { casses.clear(); tas('reset'); } continue; }
      if (o.moi) o.coup?.(x); const deja = casses.has(x.k), pres = !o.moi && attendu(L, x.q, x.k); if (deja && !o.moi || pres && pres.t < 1.1) continue; // il devrait se reformer aussitôt : on le laisse debout
      casses.set(x.k, 0); tas('eclater', x.k, { x: c.x, y: c.y, vx: c.vx, vy: c.vy }, x.force, x.ecart); try { J?.world.tas?.(x.q.genre, tas('peau', x.q.genre), c, x.force, x.ecart, !!o.moi, x.q.x, x.q.y); } catch (e) { if (!dit.has('fx')) { dit.add('fx'); console.warn('effet du tas', e.message); } } son(o, L, x);
    }
    for (const [k, age] of casses) { casses.set(k, age + Sim.DT); const a = attendu(L, T.tas[k], k); if (a && (a.t < 1 || a.t < 2.6 && age > 1.1)) { casses.delete(k); tas('reformer', k); } }
  }
  function son(o, L, x) {
    let d = 0, pan = 0; if (!o.moi) { d = 1e9; for (const m of L) if (m.moi) { const dx = o.c.x - m.c.x, dy = o.c.y - m.c.y, l = Math.hypot(dx, dy); if (l < d) { d = l; pan = l > 1 ? (dx * Math.sin(m.c.h) - dy * Math.cos(m.c.h)) / l : 0; } } if (d > 90) return; }
    J?.son('tas', x.q.genre, tas('peau', x.q.genre), x.force, pan, o.moi ? 0 : Math.max(1, d));
  }
  // Voiture d'un ami : elle n'est pas simulée ici. On retrouve ses chocs d'après son passage, avec les mêmes tailles que la simulation.
  function ami(t, c) {
    if (!aDesTas(t)) return; const tour = tourA(t, c.s); c.tasTour ||= new Array(t.tas.length).fill(-9); if (c.tasN === undefined) c.tasN = 0;
    for (const [k, q] of t.tas.entries()) { const dx = q.x - c.x, dy = q.y - c.y, R = q.r + .95; if (dx * dx + dy * dy > R * R || c.tasTour[k] === tour || (c.alt || 0) > q.haut) continue; c.tasTour[k] = tour; const v = Math.hypot(c.vx, c.vy); if (v < .5) continue; const e = Math.max(-1, Math.min(1, (c.vx * dy - c.vy * dx) / v / R)); c.tasN++; c.tasK = k; c.tasE = e; c.tasF = Math.min(1, v / 40) * (1 - .6 * Math.abs(e)); }
  }

  /* ---------- ce que ça vaut ---------- */
  const mot = e => { const b = Math.abs(e); return b < .3 ? 'Plein centre !' : b < .72 ? 'De travers' : 'Effleuré'; };
  // La référence a-t-elle contourné ce tas à ce tour ? (Race.run note les chocs : r.tas = [[indice, tour], ...])
  const contourne = (r, k, tour) => Array.isArray(r.tas) && !r.tas.some(([a, b]) => a === k && b === tour);
  function coup(st, c, x, tick) {
    st.tas ||= { n: 0, mieux: null, centre: 0, suite: null }; const S = st.tas; S.n++; if (Math.abs(x.ecart) < .3) S.centre++; S.dernier = mot(x.ecart);
    const s = tourA(T, c.s) * T.L + x.q.s; S.suite = { k: x.k, tour: tourA(T, c.s), a: Math.floor((s - L30) / PAS), b: Math.ceil((s + L80) / PAS), mot: S.dernier, centre: Math.abs(x.ecart) }; return S.dernier;
  }
  /* sp : mes temps tous les 12 m ; refs : [{ run, nom }]. Renvoie { d, nom, mot } une seule fois, quand la mesure est sûre :
     même portion de route, même vitesse d'entrée à 10 % près, même rythme depuis le départ à 6 % près, et une référence qui a pris le contournement. */
  function mesurer(st, refs) {
    const S = st.tas, m = S?.suite; if (!m || st.sp[m.b] === undefined) return null; S.suite = null; if (m.a < 11 || T.points) return null;
    const pris = (f, a, b) => { const x = f(a), y = f(b); return x === undefined || y === undefined ? null : y - x; }, moi = i => st.sp[i], v0 = pris(moi, m.a - 2, m.a), d0 = pris(moi, m.a, m.b); if (!v0 || d0 === null) return null; const r0 = m;
    for (const r of refs) { const run = r?.run; if (!run?.time || !contourne(run, m.k, m.tour)) continue; const lui = i => run.split[i * PAS], v = pris(lui, m.a - 2, m.a), d = pris(lui, m.a, m.b); if (!v || d === null || Math.abs(v0 / v - 1) > .1) continue;
      // un pilote d'un autre rythme n'est pas une référence ; le petit écart de rythme qui reste est retiré
      const p = pris(moi, 5, m.a) / pris(lui, 5, m.a); if (!(Math.abs(p - 1) < .06)) continue; const lent = f => { let m = 0; for (let i = r0.a; i < r0.b; i++) m = Math.max(m, pris(f, i, i + 1) || 0); return m; }; if (lent(lui) * p > lent(moi) * 1.22) continue; // elle a freiné bien plus fort que le détour ne le demande
      const e = d0 - d * p; if (Math.abs(e) > .8) continue; if (!S.mieux || e < S.mieux.d) S.mieux = { d: e, mot: m.mot }; return { d: e, nom: r.nom, mot: m.mot }; }
    return null;
  }
  // « Meilleur coup » des résultats : le temps gagné s'il a été mesuré, sinon la façon dont le tas a été pris
  const bilan = st => { const S = st.tas; return S?.n ? { n: S.n, centre: S.centre, gain: S.mieux && S.mieux.d < -.02 ? -S.mieux.d : 0 } : { n: 0, centre: 0, gain: 0 }; };
  return { init(j) { J = j; }, monter, nouveau, pas, ami, coup, mesurer, bilan, aDesTas, GENRES, rythme: 1, casse: k => casses.has(k), get casses() { return casses; } };
})();
