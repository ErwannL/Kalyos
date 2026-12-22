/* Commandes : clavier (deux moitiés), jusqu'à quatre manettes, tactile. */
const Input = (() => {
  const down = {}, touch = {}, KB = { zqsd: { L: ['KeyA'], R: ['KeyD'], U: ['KeyW'], D: ['KeyS'], H: ['Space', 'ShiftLeft'] }, fleches: { L: ['ArrowLeft'], R: ['ArrowRight'], U: ['ArrowUp'], D: ['ArrowDown'], H: ['ShiftRight', 'ControlRight', 'Numpad0'] } };
  const NAMES = { zqsd: 'ZQSD + Espace', fleches: 'Flèches + Maj droite', tout: 'Tout (clavier, manette, tactile)', pad0: 'Manette 1', pad1: 'Manette 2', pad2: 'Manette 3', pad3: 'Manette 4' };
  const USED = new Set(Object.values(KB).flatMap(k => Object.values(k).flat()));
  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected) : []);
  const kb = (m, k) => m[k].some(c => down[c]) ? 1 : 0;
  function pad(g) { if (!g) return [0, 0, 0]; const x = g.axes[0] || 0, dz = Math.abs(x) > .12 ? Math.sign(x) * (Math.abs(x) - .12) / .88 : (g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0), rt = g.buttons[7]?.value || 0, lt = g.buttons[6]?.value || 0; return [-dz, g.buttons[0]?.pressed ? 1 : rt - lt, g.buttons[1]?.pressed || g.buttons[2]?.pressed || g.buttons[5]?.pressed ? 1 : 0]; }
  function keyb(m) { const d = kb(m, 'D'); return [kb(m, 'L') - kb(m, 'R'), d ? -1 : kb(m, 'U'), kb(m, 'H')]; }
  function read(dev) {
    if (KB[dev]) return keyb(KB[dev]); if (dev.startsWith('pad')) return pad(pads()[+dev[3]]);
    const a = [keyb(KB.zqsd), keyb(KB.fleches), pad(pads()[0]), [(touch.L ? 1 : 0) - (touch.R ? 1 : 0), touch.D ? -1 : touch.U ? 1 : 0, touch.H ? 1 : 0]]; const big = k => a.reduce((m, v) => Math.abs(v[k]) > Math.abs(m) ? v[k] : m, 0); return [big(0), a.some(v => v[1] < 0) ? Math.min(...a.map(v => v[1])) : big(1), big(2)];
  }
  // Périphérique de chaque joueur actif, sans conflit
  function assign(players) { if (players.length === 1) return [players[0].dev === 'auto' ? 'tout' : players[0].dev]; const used = new Set(players.map(p => p.dev).filter(d => d !== 'auto')), np = pads().length, pool = ['zqsd', 'fleches', 'pad0', 'pad1', 'pad2', 'pad3'].filter(d => !used.has(d)); return players.map(p => p.dev !== 'auto' ? p.dev : pool.shift() || 'zqsd'); }
  return { down, touch, read, assign, NAMES, uses: c => USED.has(c), pads, clear() { for (const k in down) down[k] = false; for (const k in touch) touch[k] = false; } };
})();
