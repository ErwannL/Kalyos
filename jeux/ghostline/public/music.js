/* Musique originale générée en direct : eurobeat (col, stade) ou phonk à cloche (Tokyo). */
const Music = (() => {
  let x = null, out, nz, on = false, style = 'euro', step = 0, next = 0, tm = 0;
  const hz = m => 440 * 2 ** ((m - 69) / 12), _ = null;
  const env = (t, a, d, v, dst = out) => { const g = x.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(dst); return g; };
  const osc = (type, f, t, d, g, det = 0) => { const o = x.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(g); o.start(t); o.stop(t + d + .05); return o; };
  const noise = (t, d, v, type, f) => { const s = x.createBufferSource(), b = x.createBiquadFilter(); s.buffer = nz; b.type = type; b.frequency.value = f; s.connect(b); b.connect(env(t, .001, d, v)); s.start(t, Math.random() * .4, d + .05); };
  const kick = (t, v, lo = 45, d = .22) => { const o = osc('sine', 170, t, d, env(t, .002, d, v)); o.frequency.exponentialRampToValueAtTime(lo, t + .07); };
  const filt = (f, q, dst) => { const b = x.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; b.connect(dst); return b; };
  // progression et mélodies écrites pour ce jeu
  const E = { bpm: 154, roots: [41, 43, 40, 45, 41, 43, 45, 45], min: [0, 0, 1, 1, 0, 0, 1, 1], lead: [
    [69, _, 72, 69, _, 76, _, 74, 72, _, 74, _, 72, 69, _, 67], [71, _, 74, 71, _, 79, _, 76, 74, _, 71, _, 74, 76, _, _], [67, _, 71, 67, _, 76, _, 74, 71, _, 67, 71, _, 74, _, 76], [81, _, 79, _, 76, _, 72, 74, 76, _, _, 72, 69, _, _, _],
    [77, _, 76, 77, _, 72, _, 69, 72, _, 77, _, 76, 72, _, 74], [79, _, 78, 79, _, 74, _, 71, 74, _, 79, _, 81, 83, _, _], [84, _, 81, _, 76, _, 81, _, 79, 76, _, 74, 72, _, 74, _], [76, 72, 69, 76, 72, 69, 74, 71, 67, 74, 71, 67, 76, 79, 81, _]] };
  const P = { bpm: 132, roots: [33, 33, 29, 31], bell: [[69, _, _, 69, _, _, 72, _, 69, _, 67, _, _, 64, _, _], [69, _, _, 69, _, _, 76, _, 74, _, 72, _, _, 71, _, 67], [65, _, _, 65, _, _, 69, _, 72, _, 69, _, _, 65, _, _], [67, _, _, 67, _, 71, _, 74, _, 71, _, 67, 68, _, 68, _]] };
  function euro(s, t, sd) {
    const b = Math.floor(s / 16) % 8, i = s % 16, r = E.roots[b], full = Math.floor(s / 128) % 3 !== 2 || b > 3; if (i % 4 === 0) kick(t, .75); if (i % 8 === 4) { noise(t, .14, .3, 'highpass', 1500); } if (i % 4 === 2) noise(t, .06, .16, 'highpass', 8000); else noise(t, .025, .05, 'highpass', 9500);
    if (i % 4) { const f = filt(900, 5, env(t, .003, sd * .9, .26)); osc('sawtooth', hz(r + (i % 4 === 2 ? 12 : 0)), t, sd, f); }
    if (i % 4 === 2 && full) for (const n of [12, E.min[b] ? 15 : 16, 19]) osc('sawtooth', hz(r + 12 + n), t, .16, filt(2600, 1, env(t, .004, .14, .05)), n);
    const m = E.lead[b][i]; if (m) { const g = filt(5200, 1, env(t, .006, sd * 2.4, .085)), e = filt(2600, 1, env(t + sd * 3, .006, sd * 2, .028)); for (const d of [-14, 0, 13]) { osc('sawtooth', hz(m), t, sd * 2.5, g, d); } osc('square', hz(m + 12), t, sd * 2, env(t, .006, sd * 1.6, .018)); osc('sawtooth', hz(m), t + sd * 3, sd * 2, e, 8); }
  }
  function phonk(s, t, sd) {
    const b = Math.floor(s / 16) % 4, i = s % 16, r = P.roots[b]; if ([0, 6, 10].includes(i) || b === 3 && i === 14) { kick(t, .8, 42, .3); const sh = x.createWaveShaper(); sh.curve = dist; sh.connect(env(t, .005, .42, .3)); const o = osc('sine', hz(r) * 1.6, t, .45, sh); o.frequency.exponentialRampToValueAtTime(hz(r), t + .06); }
    if (i === 4 || i === 12) { noise(t, .18, .42, 'bandpass', 1700); noise(t + .012, .12, .2, 'highpass', 3000); } if (i % 2 === 0 || b === 1 && i > 11) noise(t, .035, i % 4 ? .1 : .15, 'highpass', 8500); if (i % 8 === 6) noise(t, .16, .07, 'highpass', 7000);
    const m = P.bell[b][i]; if (m) { const bp = x.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz(m) * 1.8; bp.Q.value = .9; bp.connect(env(t, .002, .3, .3)); osc('square', hz(m), t, .3, bp); osc('square', hz(m) * 1.483, t, .3, bp); }
    if (i === 0) for (const n of [0, 7, 12]) osc('sawtooth', hz(r + 24 + n), t, sd * 15, filt(420, 2, env(t, .3, sd * 14, .04)), n);
  }
  const dist = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 4));
  function loop() { if (!on) return; const sd = 60 / (style === 'euro' ? E : P).bpm / 4; if (next < x.currentTime - .3) next = x.currentTime + .05; while (next < x.currentTime + .16) { (style === 'euro' ? euro : phonk)(step++, next, sd); next += sd; } }
  return {
    ctx() { if (!x) { x = new (window.AudioContext || window.webkitAudioContext)(); nz = x.createBuffer(1, x.sampleRate, x.sampleRate); const d = nz.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const c = x.createDynamicsCompressor(); out = x.createGain(); out.gain.value = .42; out.connect(c); c.connect(x.destination); } x.resume(); return x; },
    set(v) { on = v; clearInterval(tm); if (v) { this.ctx(); step = 0; next = x.currentTime + .06; out.gain.value = .42; tm = setInterval(loop, 40); } else if (out) out.gain.value = 0; },
    style(s) { if (s !== style) { style = s; step = 0; } },
    get on() { return on; }, get step() { return step; },
  };
})();
