/* Commandes : clavier (deux moitiés), jusqu'à quatre manettes, tactile (volant glissant ou boutons, pédales). */
const Input = (() => {
  const down = {}, KB = { zqsd: { L: ['KeyA'], R: ['KeyD'], U: ['KeyW'], D: ['KeyS'], H: ['Space', 'ShiftLeft'] }, fleches: { L: ['ArrowLeft'], R: ['ArrowRight'], U: ['ArrowUp'], D: ['ArrowDown'], H: ['ShiftRight', 'ControlRight', 'Numpad0'] } };
  const NAMES = { zqsd: 'ZQSD + Espace', fleches: 'Flèches + Maj droite', tout: 'Tout (clavier, manette, tactile)', pad0: 'Manette 1', pad1: 'Manette 2', pad2: 'Manette 3', pad3: 'Manette 4' };
  const USED = new Set(Object.values(KB).flatMap(k => Object.values(k).flat()));
  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected) : []);
  const kb = (m, k) => m[k].some(c => down[c]) ? 1 : 0;
  function pad(g) { if (!g) return [0, 0, 0]; const x = g.axes[0] || 0, dz = Math.abs(x) > .12 ? Math.sign(x) * (Math.abs(x) - .12) / .88 : (g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0), rt = g.buttons[7]?.value || 0, lt = g.buttons[6]?.value || 0; return [-dz, g.buttons[0]?.pressed ? 1 : rt - lt, g.buttons[1]?.pressed || g.buttons[2]?.pressed || g.buttons[5]?.pressed ? 1 : 0]; }
  function keyb(m) { const d = kb(m, 'D'); return [kb(m, 'L') - kb(m, 'R'), d ? -1 : kb(m, 'U'), kb(m, 'H')]; }
  function read(dev) {
    if (KB[dev]) return keyb(KB[dev]); if (dev.startsWith('pad')) return pad(pads()[+dev[3]]);
    const a = [keyb(KB.zqsd), keyb(KB.fleches), pad(pads()[0]), Tactile.lire()]; const big = k => a.reduce((m, v) => Math.abs(v[k]) > Math.abs(m) ? v[k] : m, 0); return [big(0), a.some(v => v[1] < 0) ? Math.min(...a.map(v => v[1])) : big(1), big(2)];
  }

  /* ---------- tactile ----------
     Pouce gauche : une zone où le doigt se pose n'importe où ; l'écart avec le point de départ donne l'angle du volant, et lâcher remet droit.
     Si le doigt va trop loin, le point de départ le suit : le retour est donc toujours immédiat. Pouce droit : pédales, on peut glisser de l'une à l'autre. */
  const Tactile = (() => {
    const o = { mode: 'glisse', sens: 1, gaz: true, vib: true, actif: false }, doigts = new Map(); let volant = 0, zone = null, bouton = null;
    const COURSE = 62;                                  // écart du pouce pour braquer à fond, en pixels, à la sensibilité normale
    const appuye = k => [...doigts.values()].some(d => d.k === k);
    function lire() {
      if (!o.actif) return [0, 0, 0]; const s = o.mode === 'glisse' ? volant : (appuye('L') ? 1 : 0) - (appuye('R') ? 1 : 0), frein = appuye('D');
      return [s, frein ? -1 : appuye('U') || o.gaz ? 1 : 0, appuye('H') ? 1 : 0];
    }
    function dessiner() {
      if (bouton) { const x = -volant; bouton.style.setProperty('--x', x.toFixed(3)); }
      for (const b of document.querySelectorAll('.pads [data-k]')) b.classList.toggle('on', appuye(b.dataset.k));
    }
    // Pédale sous le doigt, ou la plus proche si le pouce déborde un peu
    function pedale(cote, x, y) {
      let m = null, mv = 26; for (const b of cote.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (!r.width) continue; const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (d < mv) { mv = d; m = b.dataset.k; } } return m;
    }
    function braquer(d, x) {
      const max = COURSE / o.sens; let e = x - d.x0; if (Math.abs(e) > max) { d.x0 = x - Math.sign(e) * max; e = Math.sign(e) * max; }
      const u = Math.abs(e) / max, v = u < .06 ? 0 : (u - .06) / .94; volant = -Math.sign(e) * v ** 1.25;
    }
    function poser(e, cote) {
      e.preventDefault(); try { cote.setPointerCapture(e.pointerId); } catch { /* doigt déjà parti */ }
      if (cote === zone) { if ([...doigts.values()].some(d => d.volant)) return; const d = { volant: true, x0: e.clientX }; doigts.set(e.pointerId, d); const r = zone.getBoundingClientRect(); bouton.style.left = Math.max(80, Math.min(r.width - 40, e.clientX - r.left)) + 'px'; bouton.style.top = Math.max(50, Math.min(r.height - 50, e.clientY - r.top)) + 'px'; zone.classList.add('pris'); }
      else { const d = { cote, k: pedale(cote, e.clientX, e.clientY) }; doigts.set(e.pointerId, d); if (d.k) if (o.vib) navigator.vibrate?.(8); }
      dessiner();
    }
    function glisser(e) { const d = doigts.get(e.pointerId); if (!d) return; e.preventDefault(); if (d.volant) braquer(d, e.clientX); else { const k = pedale(d.cote, e.clientX, e.clientY); if (k === d.k) return; d.k = k; } dessiner(); }
    function lever(e) { const d = doigts.get(e.pointerId); if (!d) return; doigts.delete(e.pointerId); if (d.volant) { volant = 0; zone.classList.remove('pris'); bouton.style.left = bouton.style.top = ''; } dessiner(); }
    function lacher() { doigts.clear(); volant = 0; if (zone) { zone.classList.remove('pris'); bouton.style.left = bouton.style.top = ''; } if (typeof document !== 'undefined') dessiner(); }
    function brancher() {
      zone = document.getElementById('volant'); bouton = zone.querySelector('.pouce');
      for (const c of [zone, document.getElementById('pl'), document.getElementById('pr')]) {
        c.addEventListener('pointerdown', e => poser(e, c)); c.addEventListener('pointermove', glisser); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, lever); c.addEventListener('contextmenu', e => e.preventDefault());
        // iPhone : sans cela, deux appuis rapprochés zooment et un appui long sélectionne
        for (const n of ['touchstart', 'touchmove', 'touchend']) c.addEventListener(n, e => e.cancelable && e.preventDefault(), { passive: false });
      }
      for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
    }
    return { o, lire, lacher, brancher, get volant() { return volant; } };
  })();

  // Périphérique de chaque joueur actif, sans conflit
  function assign(players) { if (players.length === 1) return [players[0].dev === 'auto' ? 'tout' : players[0].dev]; const used = new Set(players.map(p => p.dev).filter(d => d !== 'auto')), np = pads().length, pool = ['zqsd', 'fleches', 'pad0', 'pad1', 'pad2', 'pad3'].filter(d => !used.has(d)); return players.map(p => p.dev !== 'auto' ? p.dev : pool.shift() || 'zqsd'); }
  return { down, read, assign, NAMES, Tactile, uses: c => USED.has(c), pads, clear() { for (const k in down) down[k] = false; Tactile.lacher(); } };
})();
