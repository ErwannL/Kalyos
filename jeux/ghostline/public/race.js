/* Une course, sans aucun affichage : la même classe pourra tourner sur un serveur.
   Les voitures ne se touchent pas, donc chaque tour est entièrement décrit par ses touches :
   le rejouer redonne exactement le même temps, ce qui sert de fantôme et de contrôle anti-triche. */
const Race = (() => {
  const Q = 16, q = v => Math.round(Math.max(-1, Math.min(1, v)) * Q) / Q;
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const f32 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
  // Enregistre les touches par paquets [durée, volant, gaz, frein à main, ...]
  class Recorder { constructor() { this.a = []; } push(s, g, h) { const a = this.a, n = a.length; s = Math.round(s * Q); g = Math.round(g * Q); if (n && a[n - 3] === s && a[n - 2] === g && a[n - 1] === h) a[n - 4]++; else a.push(1, s, g, h); } }
  // Pilote d'un adversaire : cerveau, replay de touches, ou ancien tracé de la v2
  function driver(track, e) {
    if (e.brain || e.w) { const w = e.brain || f32(e.w); return c => Sim.drive(track, c, w, true); }
    if (e.r) { let i = 0, k = 0; const a = e.r; return c => { if (i >= a.length) return Sim.step(track, c, 0, c.vf > 1 ? -.5 : 0, true); Sim.step(track, c, a[i + 1] / Q, a[i + 2] / Q, true, a[i + 3]); if (++k >= a[i]) { i += 4; k = 0; } }; }
    const p = e.p; return c => { c.tick++; c.t += Sim.DT; const f = c.tick / 3, i = Math.floor(f) * 3; if (i + 5 >= p.length) { if (!c.done) { c.done = true; c.time = e.t; c.s = track.LR; } c.vf *= .96; return; } const u = f % 1, x = p[i] + (p[i + 3] - p[i]) * u, y = p[i + 1] + (p[i + 4] - p[i + 1]) * u; c.vf = Math.hypot(x - c.x, y - c.y) / Sim.DT; c.x = x; c.y = y; c.h = p[i + 2] + (p[i + 5] - p[i + 2]) * u; const g = Math.round(y - track.y0) * track.W + Math.round(x - track.x0), n = track.I[g]; if (n >= 0) { let s = track.S[n]; if (c.t < 5 && s > track.L / 2) s -= track.L; c.s = s; } };
  }
  // Refait une course entière. `split` : pour chaque mètre, le temps déjà couru, ou les points déjà marqués en mode drift au score
  function run(track, e, max = track.max) {
    const c = Sim.newCar(track), d = driver(track, e), split = [], touches = e.r && !e.w && !e.brain ? e.r.reduce((a, v, i) => i % 4 ? a : a + v, 0) * Sim.DT : 0; let m = 0, still = 0;
    // une voiture arrêtée longtemps ne repartira pas, sauf si le joueur a encore des touches à jouer
    while (!c.done && !c.dead && c.t < max) { d(c); while (m <= c.s) split[m++] = track.points ? c.pts : c.t - c.bonus; still = Math.abs(c.vf) < .5 && c.t > Math.max(5, touches) ? still + 1 : 0; if (still > 240) break; }
    return { time: c.done ? c.time : 0, pts: c.pts, bonus: c.bonus, split };
  }
  // Un temps de joueur est valable si ses touches redonnent bien ce temps
  const verify = (track, e) => { const r = run(track, e); return !!r.time && Math.abs(r.time - e.t) < 1e-6; };

  const PAS = 12; // les points sont notés tous les 12 m, pour comparer deux pilotes au même endroit
  class Session {
    // humans : [{ id, name, color, read() -> [volant, gaz, frein à main] }] ; rivals : [{ name, color, entry, tag }]
    constructor(track, humans, rivals, ref) {
      this.track = track; this.wait = 1.8; this.ref = ref || null; this.over = false; this.events = [];
      const mk = o => ({ ...o, c: Sim.newCar(track), res: 0, jal: [] }); this.humans = humans.map(h => ({ ...mk(h), human: true, rec: new Recorder() })); this.rivals = rivals.map(r => ({ ...mk(r), go: driver(track, r.entry) })); this.all = [...this.humans, ...this.rivals];
    }
    tick() {
      if (this.wait > 0) { this.wait -= Sim.DT; return; } const T = this.track;
      for (const r of this.all) {
        const c = r.c; c.px = c.x; c.py = c.y; c.ph = c.h; c.pz = c.alt;
        if (r.human && !c.done) { if (r.auto) r.auto(c); else { const [a, b, h] = r.read(), s = q(a), g = q(b), k = h ? 1 : 0; r.rec.push(s, g, k); Sim.step(T, c, s, g, true, k); } }
        else if (r.human || c.done && T.open || c.done && r.entry.r === undefined && c.vf < 30 && !r.entry.p) Sim.step(T, c, Math.max(-1, Math.min(1, -c.off * .08)), c.vf > 1 ? -.6 : 0, true); else r.go(c);
        if (T.points && !c.done) { const k = Math.floor(c.s / PAS); if (k >= 0 && r.jal[k] === undefined) r.jal[k] = c.pts; }
        if (c.done && !r.res) { r.res = c.time; r.bonus = c.bonus; this.events.push(r); }
      }
      if (!this.over && this.humans.every(h => h.c.done)) this.over = true;
    }
    // Points d'un pilote au même endroit du parcours que `moi` (ou à l'endroit où il en est, s'il est derrière) : écart en points, + = devant moi
    avance(o, moi) {
      if (o === moi) return 0; if (o.c.done && moi.c.done) return o.c.pts - moi.c.pts;
      let k = Math.min(o.c.done ? 1e9 : Math.floor(o.c.s / PAS), moi.c.done ? 1e9 : Math.floor(moi.c.s / PAS)); while (k > 0 && (o.jal[k] === undefined || moi.jal[k] === undefined)) k--;
      return k < 0 ? 0 : (o.jal[k] || 0) - (moi.jal[k] || 0);
    }
    // Classement en direct, vu par `moi`. Au score : les points au même endroit. Sinon : temps d'arrivée, puis distance (en comptant le bonus de drift)
    order(moi = this.humans[0] || this.all[0]) {
      if (this.track.points) { const E = new Map(this.all.map(o => [o, this.avance(o, moi)])); return [...this.all].sort((a, b) => E.get(b) - E.get(a)); }
      return [...this.all].sort((a, b) => a.res && b.res ? a.res - b.res : a.res ? -1 : b.res ? 1 : (b.c.s + b.c.bonus * 28) - (a.c.s + a.c.bonus * 28));
    }
  }
  return { Session, driver, run, verify, b64, f32 };
})();
if (typeof module !== 'undefined') module.exports = Race;
