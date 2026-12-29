/* Musiques originales de Ghostline, entièrement synthétisées (Web Audio, aucun fichier).
   Trois étages : 1. outils de calcul du son  2. instruments (petits AudioBuffers calculés une fois)
   3. huit morceaux et un séquenceur. Son (audio.js) branche le contexte et la sortie, puis appelle jouer(). */
const Music = (() => {
  let x = null, sortie = null, reverb = null, vibrato = null, tension = 0, final = false, lances = 0, minuterie = 0;
  let lecteurs = [];                 // le dernier est le morceau courant, les autres s'éteignent
  let SR = 44100, leger = false;     // SR : cadence des calculs (divisée par deux pour les longs sons en version téléphone)
  const AVANCE = .9;                 // secondes programmées d'avance : survit aux blocages de la page

  /* ---------- 1. outils ---------- */
  const TAU = 2 * Math.PI;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const borne = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const monter = (a, b, v) => { const u = borne((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  // Hasard reproductible : les instruments sont identiques à chaque lancement
  function hasard(g) { let a = g >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Filtre biquadratique (formules RBJ). Rend une fonction échantillon -> échantillon.
  function filtre(type, f, q = .7, gainDb = 0) {
    const w = TAU * Math.min(f, SR * .47) / SR, c = Math.cos(w), al = Math.sin(w) / 2 / q, A = 10 ** (gainDb / 40);
    let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'bas') { b1 = 1 - c; b0 = b2 = b1 / 2; }
    else if (type === 'haut') { b1 = -1 - c; b0 = b2 = -b1 / 2; }
    else if (type === 'bande') { b0 = al; b1 = 0; b2 = -al; }
    else { b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; } // 'cloche'
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    let u1 = 0, u2 = 0, v1 = 0, v2 = 0;
    return u => { const v = b0 * u + b1 * u1 + b2 * u2 - a1 * v1 - a2 * v2; u2 = u1; u1 = u; v2 = v1; v1 = Math.abs(v) < 1e-20 ? 0 : v; return v; };
  }
  // Correction de bord d'une dent de scie (polyBLEP) : évite le repliement
  const bord = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;
  const scie = (p, d) => 2 * p - 1 - bord(p, d);
  const carre = (p, d) => { const q = (p + .5) % 1; return scie(p, d) - scie(q, d); };

  // Met les voies à la même crête et les range dans un AudioBuffer
  function tampon(voies, crete = .9) {
    if (!Array.isArray(voies)) voies = [voies];
    let m = 1e-9; if (!crete) m = crete = 1; else for (const v of voies) for (let i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i]));
    const b = x.createBuffer(voies.length, voies[0].length, SR);
    voies.forEach((v, k) => { const d = b.getChannelData(k), g = crete / m; for (let i = 0; i < d.length; i++) d[i] = v[i] * g; });
    return b;
  }
  const calcul = (duree, f) => { const n = Math.round(duree * SR), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i / SR, i); return a; };
  const finir = a => { const n = Math.min(400, a.length >> 2); for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n; return a; };

  // Réverbération : bruit qui s'éteint, plus sombre avec le temps, avec des échos francs facultatifs [[secondes, force], ...]
  function impulsion(duree, sombre = .5, echos = [], pre = .012, graine = 7) {
    const r = hasard(graine), sr = SR;
    return tampon([0, 1].map(c => {
      let lp = 0; const n = Math.round((duree + .1) * sr), a = new Float32Array(n), p = Math.round(pre * sr);
      for (let i = p; i < n; i++) { const t = (i - p) / sr, k = 1 - Math.min(.97, sombre * (.45 + .6 * t / duree)); lp += ((r() * 2 - 1) - lp) * k; a[i] = lp * Math.exp(-6.2 * t / duree) * Math.min(1, t / .008); }
      for (const [t, v] of echos) { const d = Math.round((t + c * .009) * sr), l = Math.round(.03 * sr); for (let i = 0; i < l && d + i < n; i++) a[d + i] += (r() * 2 - 1) * v * Math.exp(-i / l * 5); }
      let e = 0; for (const v of a) e += v * v; e = Math.sqrt(e); for (let i = 0; i < n; i++) a[i] /= e; return a; // énergie 1 : aussi fort que le son direct
    }), 0);
  }

  /* ---------- 2. instruments ---------- */
  const saturer = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3.2));
  const memo = {};
  const reserve = new Map(); // sons déjà calculés dans le worker, transformés en tampons à leur premier emploi seulement
  const cher = (cle, f) => { const v = memo[cle]; if (v) return v; const r = reserve.get(cle); if (r) reserve.delete(cle); return memo[cle] = r?.() || f(); };
  let delegue = null; // fonction de Son qui fait calculer les instruments dans un worker ; rend faux si c'est impossible
  // Version téléphone : le calcul se fait à demi-cadence et le résultat tient sur une voie (quatre fois moins de travail et de mémoire)
  function alleger(f) {
    if (!leger) return f(); const s = SR; SR = s / 2; try { const b = f(); if (b.numberOfChannels < 2) return b; const m = x.createBuffer(1, b.length, SR), d = m.getChannelData(0), l = b.getChannelData(0), r = b.getChannelData(1); for (let i = 0; i < d.length; i++) d[i] = (l[i] + r[i]) * .62; return m; } finally { SR = s; }
  }

  // Accord de scies désaccordées, en boucle parfaite de 2 s (fréquences arrondies au demi-hertz)
  function superScie(m, voix = [-17, -10, -4, 1, 6, 11, 18], choeur = false) {
    const r = hasard(m * 31 + voix.length), n = 2 * SR, L = new Float32Array(n), R = new Float32Array(n);
    voix.forEach((ct, k) => {
      const d = Math.max(1, Math.round(hz(m + ct / 100) * 2)) / n, g = 1 - Math.abs(ct) / 45, pan = voix.length > 1 ? (k * 3 % voix.length) / (voix.length - 1) : .5, gl = Math.cos(pan * Math.PI / 2) * g, gr = Math.sin(pan * Math.PI / 2) * g;
      let p = r(); const lent = 1 + Math.floor(r() * 3) + 8, ph = r() * TAU, amp = choeur ? .0035 : 0;
      for (let i = 0; i < n; i++) { const v = scie(p, d); L[i] += v * gl; R[i] += v * gr; p += d; if (amp) p += d * amp * Math.sin(ph + TAU * lent * i / n); if (p >= 1) p -= 1; }
    });
    if (choeur) for (const a of [L, R]) { // voyelle « a »/« o » : trois formants, deux passages pour boucler sans couture
      const F = [[620, 7, 1], [1080, 9, .55], [2700, 10, .16]].map(([f, q, g]) => [filtre('bande', f, q), g]), c = a.slice();
      for (let t = 0; t < 2; t++) for (let i = 0; i < n; i++) { let s = 0; for (const [h, g] of F) s += h(c[i]) * g; a[i] = s + c[i] * .02; }
      fondreBoucle(a);
    }
    return tampon([L, R], .8);
  }
  // Recoud le début et la fin d'une boucle sur 30 ms
  function fondreBoucle(a) { const n = a.length, k = Math.round(.03 * SR), saut = a[0] - a[n - 1]; for (let i = 0; i < k; i++) a[n - 1 - i] += saut * .5 * (1 - i / k) ** 2, a[i] -= saut * .5 * (1 - i / k) ** 2; return a; }

  // Son pincé ou frappé : somme de partiels qui s'éteignent chacun à leur vitesse
  function partiels(m, duree, liste, attaque = .002) {
    const n = Math.round(duree * SR), a = new Float32Array(n), f0 = hz(m);
    for (const [rap, amp, vite, ph = 0] of liste) {
      const w = TAU * f0 * rap / SR; if (w > 2.7) continue;
      const c = 2 * Math.cos(w), k = Math.exp(-vite / SR); let s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w), e = amp;
      for (let i = 0; i < n; i++) { const s = c * s1 - s2; s2 = s1; s1 = s; a[i] += s * e; e *= k; }
    }
    const na = attaque * SR; for (let i = 0; i < na; i++) a[i] *= i / na;
    return finir(a);
  }
  const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));

  // Corde de guitare (Karplus-Strong avec retard fractionnaire)
  function corde(m, duree, brillant, tenue, graine) {
    const r = hasard(graine), n = Math.round(duree * SR), a = new Float32Array(n), P = SR / hz(m) - .5, D = Math.floor(P), fr = P - D, B = new Float32Array(D + 2);
    let lp = 0; for (let i = 0; i < B.length; i++) { lp += ((r() * 2 - 1) - lp) * brillant; B[i] = lp; }
    const pos = Math.round(D * .17), C = B.slice(); for (let i = 0; i < B.length; i++) B[i] = C[i] - .8 * C[(i + pos) % B.length]; // point d'attaque du médiator
    let w = 0; const N = B.length, g = Math.exp(-6.9 / tenue / hz(m));
    for (let i = 0; i < n; i++) { const p0 = B[w], p1 = B[(w + 1) % N], p2 = B[(w + 2) % N], u = p1 * (1 - fr) + p0 * fr, v = p2 * (1 - fr) + p1 * fr; a[i] = u; B[w] = (u * .5 + v * .5) * g; w = (w + 1) % N; }
    return a;
  }
  // Ampli saturé et haut-parleur
  function ampli(a, gain, grave = 95, aigu = 3400) {
    const h = filtre('haut', grave, .8), m = filtre('cloche', 1500, .9, 4), l = filtre('bas', aigu, .7), l2 = filtre('bas', aigu * 1.25, .7), pre = filtre('haut', 120, .7);
    for (let i = 0; i < a.length; i++) { const u = pre(a[i]) * gain; a[i] = l2(l(m(h(Math.tanh(u + .12) + .25 * Math.tanh(u * .35))))); } return finir(a);
  }
  const quinte = (m, duree, brillant, tenue, gain) => tampon([1, 2].map(c => { const s = [0, 7, 12].map((d, k) => corde(m + d + (c - 1.5) * .06, duree, brillant, tenue, m * 7 + c * 100 + k)); for (let i = 0; i < s[0].length; i++) s[0][i] += s[1][i] + s[2][i] * .7; return ampli(s[0], gain); }), .8);

  // [racines calculées, boucle ?, fonction(note midi) -> AudioBuffer]
  const INST = {
    scies: [[36, 48, 60, 72, 84], 1, m => superScie(m)],
    duo: [[36, 48, 60, 72, 84], 1, m => superScie(m, [-6, 6])],
    choeur: [[48, 58, 68, 78], 1, m => superScie(m, [-14, -6, 0, 7, 15], true)],
    rhodes: [[44, 56, 68, 80], 0, m => { const f = hz(m); return tampon(finir(calcul(2.8, t => (Math.sin(TAU * f * t + 1.5 * Math.exp(-t * 3.2) * Math.sin(TAU * f * t) + .5 * Math.exp(-t * 22) * Math.sin(TAU * f * 13.98 * t)) * Math.exp(-t * 1.5) + .18 * Math.sin(TAU * f * 2 * t) * Math.exp(-t * 3)) * Math.min(1, t / .003)))); }],
    vibra: [[58, 70, 82], 0, m => tampon(partiels(m, 1.8, [[1, 1, 2], [2.01, .12, 4], [3.98, .32, 9], [9.2, .12, 30]]))],
    cloche: [[62, 72, 82], 0, m => { // la « cowbell » du phonk : deux carrés au rapport 1,48, filtrés et saturés
      const sr = SR, d1 = hz(m) / sr, d2 = d1 * 1.483, h = filtre('bande', hz(m) * 1.9, .8), l = filtre('bas', 7500), n = Math.round(.55 * sr), a = new Float32Array(n);
      for (let i = 0; i < n; i++) { const t = i / sr; a[i] = l(Math.tanh(2.4 * h(carre(i * d1 % 1, d1) + .75 * carre(i * d2 % 1, d2) * Math.exp(-t * 3)))) * (.62 * Math.exp(-t * 26) + .38 * Math.exp(-t * 6)); } return tampon(finir(a)); }],
    pince: [[48, 60, 72, 84], 0, m => tampon(partiels(m, 1.1, suite(26, k => [k * (k % 2 ? 1.0008 : 1), 1 / k, 3 + k * 1.5, k])))],
    piano: [[45, 57, 69, 81], 0, m => tampon(partiels(m, 1.8, suite(20, k => [k * Math.sqrt(1 + .0004 * k * k), Math.exp(-k * .22) * (k % 7 ? 1 : .2), 1.4 + k * .7, k * 2]).concat([[1.003, .5, 1.1, 1], [2.004, .4, 2, 2]])))],
    etouffe: [[34, 38, 42, 46, 52], 0, m => quinte(m, .26, .5, .16, 7)],
    quinte: [[34, 38, 42, 46, 52], 0, m => quinte(m, 2.6, .75, 3.4, 9)],
    twang: [[52, 60, 68, 76], 0, m => { const a = corde(m, 2.2, .95, 2.2, m), h = filtre('cloche', 2000, 1.2, 6), g = filtre('haut', 150), l = filtre('bas', 4600); for (let i = 0; i < a.length; i++) a[i] = l(h(g(Math.tanh(a[i] * 1.4)))); return tampon(finir(a)); }],
    solo: [[60, 68, 76, 84], 0, m => { const a = corde(m, 2.6, .9, 9, m * 3), b = corde(m - .07, 2.6, .8, 9, m * 5); for (let i = 0; i < a.length; i++) a[i] += b[i]; return tampon(ampli(a, 12, 260, 3300)); }],
    sifflet: [[69, 77, 85], 1, m => { // sifflement humain : sinus, souffle et vibrato, boucle de 2 s
      const r = hasard(m), f = Math.round(hz(m) * 2) / 2, h = filtre('bande', f, 14), sr = SR; const a = calcul(2, t => 0), n = a.length;
      for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const t = i / sr, vb = Math.sin(TAU * 5.5 * t); a[i] = Math.sin(TAU * f * t + vb * f * .0011) * (.9 + .1 * vb) + h(r() * 2 - 1) * .5; } return tampon(fondreBoucle(a), .7); }],
  };
  function instrument(nom, m) {
    const [rac, boucle, f] = INST[nom]; let r = rac[0]; for (const q of rac) if (Math.abs(q - m) < Math.abs(r - m)) r = q;
    return { b: cher(nom + r, () => alleger(() => f(r))), taux: 2 ** ((m - r) / 12), boucle };
  }

  /* Batterie : chaque frappe est un petit calcul */
  function grosseCaisse(haut, bas, chute, tenue, clic, sat) {
    const r = hasard(3); let ph = 0; return finir(calcul(tenue * 2.6, t => { ph += (bas + (haut - bas) * Math.exp(-t / chute)) / SR; return Math.tanh(sat * (Math.sin(TAU * ph) * Math.exp(-t / tenue) + clic * (r() * 2 - 1) * Math.exp(-t * 420))) / Math.tanh(sat); }));
  }
  function caisseClaire(f, corps, bruit, duree, porte = 9) {
    const r = hasard(5), h = filtre('haut', 1100), c = filtre('cloche', 4200, .8, 5); return finir(calcul(Math.min(duree * 3, porte + .03), t => { const e = t < porte ? 1 : Math.exp(-(t - porte) * 220); return Math.tanh(1.5 * (corps * (Math.sin(TAU * f * t + 2 * Math.exp(-t * 60)) + .5 * Math.sin(TAU * f * 1.62 * t)) * Math.exp(-t * 20) + bruit * c(h(r() * 2 - 1)) * Math.exp(-t / duree))) * e; }));
  }
  function metal(duree, passe, vite) { // cymbales : six carrés inharmoniques et du bruit
    const r = hasard(11), h = filtre('haut', passe, .8), h2 = filtre('haut', passe, .7), F = [263, 400, 421, 474, 587, 845].map(f => f * 1.7 / SR);
    return finir(calcul(duree, (t, i) => { let s = 0; for (const f of F) s += (i * f) % 1 < .5 ? .16 : -.16; return h2(h(s + (r() * 2 - 1) * .55)) * Math.exp(-t * vite); }));
  }
  const FRAPPES = {
    kSynth: () => grosseCaisse(190, 48, .028, .16, .25, 1.6), kElec: () => grosseCaisse(320, 50, .024, .19, .4, 2.6), kPhonk: () => grosseCaisse(260, 44, .032, .26, .5, 5),
    kRock: () => grosseCaisse(150, 58, .02, .11, .8, 2), kDoux: () => grosseCaisse(120, 50, .03, .15, .08, 1.2),
    cSynth: () => caisseClaire(185, .8, .75, .2, .19), cRock: () => caisseClaire(205, 1, .6, .13), cElec: () => caisseClaire(220, .7, .9, .11), cDouce: () => caisseClaire(240, .5, .35, .07),
    clap: () => { const r = hasard(8), b = filtre('bande', 1500, 1.1), h = filtre('haut', 700); return finir(calcul(.4, t => { let e = Math.exp(-Math.max(0, t - .03) * 17) * (t > .03 ? 1 : 0); for (const d of [0, .011, .021]) if (t >= d) e = Math.max(e, .9 * Math.exp(-(t - d) * 260)); return h(b(r() * 2 - 1)) * e; })); },
    fermee: () => metal(.09, 7500, 60), douce: () => metal(.06, 9000, 90), ouverte: () => metal(.42, 7000, 9), ride: () => metal(1.1, 5200, 3.6),
    crash: () => metal(2.4, 3600, 1.9), renverse: () => { const a = metal(1.6, 3200, 2.4).reverse(), k = Math.round(.01 * SR); for (let i = 0; i < k; i++) a[a.length - 1 - i] *= i / k; return a; }, tambourin: () => metal(.16, 8200, 24),
    shaker: () => { const r = hasard(9), h = filtre('bande', 6800, .9); return finir(calcul(.12, t => h(r() * 2 - 1) * Math.min(1, t / .03) * Math.exp(-Math.max(0, t - .03) * 45))); },
    bord: () => finir(calcul(.07, t => (Math.sin(TAU * 1720 * t) + .6 * Math.sin(TAU * 520 * t)) * Math.exp(-t * 90))),
    tom: () => grosseCaisse(190, 92, .06, .2, .3, 1.5),
    souffle: () => { const r = hasard(21); return calcul(2, () => r() * 2 - 1); },
    craquement: () => { const r = hasard(33), l = filtre('bande', 2600, .6); return calcul(4, () => l(r() < .0004 ? (r() - .5) * 30 : 0) + (r() - .5) * .025); },
    montee: () => { const r = hasard(2), n = 4 * SR, a = new Float32Array(n); let b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(.16, 300 * 22 ** u / SR)); b1 += f * b2; const h = (r() * 2 - 1) - b1 - .5 * b2; b2 += f * h; a[i] = b2 * u * u; } return finir(a); },
    chute: () => { const r = hasard(4), l = filtre('bas', 3000); let k = 0, ph = 0; return finir(calcul(2.6, t => { k += ((r() * 2 - 1) - k) * (.5 * Math.exp(-t * 2.6) + .01); ph += (40 + 50 * Math.exp(-t * 3)) / SR; return l(k) * Math.exp(-t * 1.6) + .8 * Math.sin(TAU * ph) * Math.exp(-t * 2.2); })); },
  };
  const frappe = nom => cher('f:' + nom, () => tampon(FRAPPES[nom]()));

  /* ---------- 3. écriture ---------- */
  const DEGRE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = s => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); if (!m) throw Error('note illisible ' + s); return DEGRE[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12 * (+m[3] + 1); };
  const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], sus4: [0, 5, 7], 5: [0, 7] };
  function accord(s) { const m = /^([A-G][#b]?)(.*)$/.exec(s), r = (midi(m[1] + '0') % 12 + 12) % 12, q = QUAL[m[2]]; if (!q) throw Error('accord inconnu ' + s); return { r, q, nom: s }; }
  // Renversement le plus proche de `bas` : les accords s'enchaînent sans sauter
  const poser = (a, bas) => (a.q.length > 4 ? a.q.slice(1) : a.q).map(d => bas + ((a.r + d - bas) % 12 + 12) % 12).sort((p, q) => p - q);
  const fond = (a, bas) => bas + ((a.r - bas) % 12 + 12) % 12;
  // « A4:4 C5:2 -:2 » : note:durée en doubles croches. Une chaîne = une mesure de 16.
  function ligne(mesures) {
    return mesures.map(ms => { const t = []; let i = 0; for (const mot of ms.trim().split(/\s+/)) { const [n, d = 2] = mot.split(':'); if (n !== '-') t[i] = [midi(n), +d]; i += +d; } if (i !== 16) throw Error('mesure de ' + i + ' : ' + ms); return t; });
  }
  const haut = (n, tr) => n && tr ? [n[0] + tr, n[1]] : n;
  const FORCE = { X: 1, x: .72, o: .4, '.': 0 };

  /* Un lecteur = un morceau en train de jouer, avec ses propres voies de mixage */
  class Lecteur {
    constructor(nom, t0) {
      const S = this.S = MORCEAUX[nom]; if (!S.pret) preparer(S);
      this.nom = nom; this.pas = 0; this.plan = S.plan; this.enFinal = false; this.elan = 0; this.t = t0; this.fin = Infinity; this.sd = 60 / S.bpm / 4;
      this.g = x.createGain(); this.g.connect(sortie); this.gainFond(0, x.currentTime);
      this.filtre = x.createBiquadFilter(); this.filtre.type = 'lowpass'; this.filtre.frequency.value = 19000; this.filtre.Q.value = .5;
      this.pompeG = x.createGain(); this.pompeG.connect(this.filtre); this.filtre.connect(this.g);
      // écho ping-pong calé sur la croche pointée
      this.ech = x.createGain(); const d1 = x.createDelay(2), d2 = x.createDelay(2), fb = x.createGain(), f = x.createBiquadFilter(), p1 = x.createStereoPanner(), p2 = x.createStereoPanner();
      d1.delayTime.value = d2.delayTime.value = this.sd * (S.echo || 3); fb.gain.value = .42; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .35; p1.pan.value = -.7; p2.pan.value = .7;
      if (!leger) this.ech.connect(f); f.connect(d1); d1.connect(d2); d2.connect(fb); fb.connect(d1); d1.connect(p1); d2.connect(p2); p1.connect(this.pompeG); p2.connect(this.pompeG);
      this.rev = x.createGain(); this.rev.connect(this.g.rev = x.createGain()); this.g.rev.connect(reverb); this.g.rev.gain.value = 0;
      this.voies = {}; for (const k in S.voies) this.voie(k, S.voies[k]);
      if (S.bruit) { const s = x.createBufferSource(), g = x.createGain(); s.buffer = frappe('craquement'); s.loop = true; g.gain.value = S.bruit; s.connect(g); g.connect(this.g); s.start(t0); this.fondSonore = s; }
      this.couches(true);
    }
    gainFond(v, t) { this.g.gain.setValueAtTime(v, t); this.g.rev?.gain.setValueAtTime(v, t); }
    // Voie : v volume, c couche ('fond','batt','lead','extra'), rev et ech envois, pan, fc passe-bas, fh passe-haut, sec = échappe à la pompe, sat saturation
    voie(nom, o) {
      const e = x.createGain(), g = x.createGain(); let n = e;
      const suite = m => { n.connect(m); n = m; };
      if (o.sat) { const w = x.createWaveShaper(); w.curve = saturer; suite(w); }
      if (o.fc) { const f = x.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.fc; suite(f); e.fc = f.frequency; }
      if (o.fh) { const f = x.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.fh; suite(f); }
      if (o.pan) { const p = x.createStereoPanner(); p.pan.value = o.pan; suite(p); }
      suite(g); g.connect(o.sec || o.c === 'batt' ? this.g : this.pompeG);
      for (const [cle, dst] of [['rev', this.rev], ['ech', this.ech]]) if (o[cle] && !(leger && cle === 'ech')) { const s = x.createGain(); s.gain.value = o[cle]; g.connect(s); s.connect(dst); }
      this.voies[nom] = { e, g, o };
    }
    // Entrée progressive des couches selon l'intensité de la course (menus : tout est ouvert)
    couches(net) {
      const T = this.S.course ? tension : 1, N = { fond: 1, batt: .55 + .45 * monter(.02, .15, T), lead: .3 + .7 * monter(.03, .2, T), extra: leger ? 0 : monter(.35, .7, T) };
      for (const k in this.voies) { const { g, o } = this.voies[k], v = o.v * (this.S.vol || 1) * (this.enFinal ? 1.2 : this.S.course ? .95 : 1) * N[o.c]; if (net) g.gain.value = v; else if (Math.abs((g.vise ?? -1) - v) > .004) g.gain.setTargetAtTime(v, x.currentTime, .5); g.vise = v; this.voies[k].muet = v < .001; } // une couche muette ne coûte rien
    }
    // Une note d'instrument. o : a attaque, r relâchement, pic (enveloppe percussive), vib, pan
    note(voie, inst, m, t, d, v = 1, o = {}) {
      if (this.voies[voie].muet) return;
      const I = instrument(inst, m), s = x.createBufferSource(), g = x.createGain(), a = o.a ?? .004, r = o.r ?? .06; s.buffer = I.b; s.loop = !!I.boucle;
      if (o.glisse) { s.playbackRate.setValueAtTime(I.taux * 2 ** (o.glisse / 12), t); s.playbackRate.exponentialRampToValueAtTime(I.taux, t + .07); } else s.playbackRate.value = I.taux;
      if (o.vib) { const k = x.createGain(); k.gain.setValueAtTime(0, t); k.gain.linearRampToValueAtTime(0, t + .18); k.gain.linearRampToValueAtTime(o.vib, t + .45); vibrato.connect(k); k.connect(s.detune); s.onended = () => { vibrato.disconnect(k); g.disconnect(); }; } else s.onended = () => g.disconnect();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); if (o.pic) g.gain.setTargetAtTime(v * (o.sus ?? .001), t + a, o.pic);
      g.gain.setTargetAtTime(0, Math.max(t + a, t + d), r); s.connect(g); g.connect(this.voies[voie].e);
      s.start(t, I.boucle ? (m * .137 + t * .31) % 1.9 : 0); s.stop(t + d + r * 7);
    }
    accordJoue(voie, inst, notes, t, d, v, o) { if (leger && notes.length > 3) notes = notes.slice(0, 3); for (const m of notes) this.note(voie, inst, m, t, d, v, o); }
    // Basse analogique : scie + carré une octave dessous, filtre à enveloppe
    basse(m, t, d, v = 1, o = {}) {
      const f = x.createBiquadFilter(), g = x.createGain(), dst = this.voies[o.voie || 'basse'].e, F = o.f ?? 900; f.type = 'lowpass'; f.Q.value = o.q ?? 5;
      f.frequency.setValueAtTime(F * (o.env ?? 2.6), t); f.frequency.setTargetAtTime(F * .45, t, o.ferme ?? .07);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.setTargetAtTime(v * .7, t + .01, .1); g.gain.setTargetAtTime(0, t + d, .015);
      for (const [type, dec, vol] of [['sawtooth', 0, .5], [o.sub || 'square', -12, .38]]) { const s = x.createOscillator(), k = x.createGain(); s.type = type; s.frequency.setValueAtTime(hz(m + dec + (o.de ? o.de - m : 0)), t); if (o.de) s.frequency.exponentialRampToValueAtTime(hz(m + dec), t + .08); k.gain.value = vol; s.connect(k); k.connect(f); s.start(t); s.stop(t + d + .12); s.onended = () => { f.disconnect(); g.disconnect(); }; } // sans cela, Chrome calcule le filtre pour toujours
      f.connect(g); g.connect(dst);
    }
    // Basse 808 : sinus saturé par sa voie, avec glissé
    huit(m, t, d, v = 1, vers) {
      const s = x.createOscillator(), g = x.createGain(), f = hz(m); s.frequency.setValueAtTime(f * 1.9, t); s.frequency.exponentialRampToValueAtTime(f, t + .05); if (vers) { s.frequency.setValueAtTime(f, t + d * .55); s.frequency.exponentialRampToValueAtTime(hz(vers), t + d * .85); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.setTargetAtTime(v * .55, t + .03, .22); g.gain.setTargetAtTime(0, t + d, .03); s.connect(g); g.connect(this.voies.basse.e); s.start(t); s.stop(t + d + .25); s.onended = () => g.disconnect();
    }
    coup(nom, t, v = 1, voie = 'batt', taux = 1) { if (this.voies[voie].muet) return; const s = x.createBufferSource(), g = x.createGain(); s.buffer = frappe(nom); s.playbackRate.value = taux; g.gain.value = v; s.connect(g); g.connect(this.voies[voie].e); s.start(t); s.onended = () => g.disconnect(); }
    motif(nom, m, c, v = 1, voie = 'batt', taux = 1) { const f = FORCE[m[c.i % m.length]]; if (f) this.coup(nom, c.t, f * v, voie, taux); }
    // Side-chain : la musique s'efface sous la grosse caisse
    pompe(t, creux = .35, duree = .2) { const g = this.pompeG.gain; g.cancelScheduledValues(t); g.setValueAtTime(1, t); g.linearRampToValueAtTime(creux, t + .012); g.linearRampToValueAtTime(1, t + duree); }
    ouvrir(t, de, a, d) { const f = this.filtre.frequency; f.cancelScheduledValues(t); f.setValueAtTime(de, t); f.exponentialRampToValueAtTime(a, t + d); }

    programmer(jusque) {
      const S = this.S; if (this.t < x.currentTime - .02) { const n = Math.ceil((x.currentTime + .05 - this.t) / this.sd); this.pas += n; this.t += n * this.sd; } // la page a bloqué : on saute sans perdre la mesure
      while (this.t < jusque && this.t < this.fin) {
        if (this.elan) { this.monteeFinale(16 - this.elan); this.t += this.sd; if (!--this.elan) { this.plan = S.planFinal; this.pas = 0; } continue; }
        // dernier tour : à la fin d'un groupe de deux mesures, une mesure d'élan, puis le refrain plus haut et plus vite
        if (S.planFinal && this.pas % 16 === 0 && final !== this.enFinal && (final ? this.pas % 32 === 0 : true)) { this.enFinal = final; this.tempo(final ? 1.045 : 1); if (final) { this.elan = 16; continue; } this.plan = S.plan; this.pas = 0; }
        const mes = Math.floor(this.pas / 16) % (this.plan.length * 8), sec = this.plan[mes >> 3], b = mes % 8, i = this.pas % 16, acs = sec.ac[b], swing = i % 2 ? (S.swing || 0) * this.sd : 0;
        const c = { i, b, sec, nom: sec.nom, t: this.t + swing, sd: this.sd, mes, ac: acs[acs.length > 1 && i >= 8 ? 1 : 0], tr: sec.tr || 0, lead: haut(sec.lead?.[b][i], sec.tr), lead2: haut(sec.lead2?.[b][i], sec.tr), nouveau: i === 0 || (acs.length > 1 && i === 8), long: 16 / acs.length, fin: b === 7 };
        if (c.fin && i === 0 && this.voies.effet && /^[BCD]/.test(this.plan[((mes >> 3) + 1) % this.plan.length].nom)) this.coup('renverse', this.t, .5, 'effet', 1.6 / (this.sd * 16)); // cymbale à l'envers avant chaque refrain
        S.jouer(this, c); this.pas++; this.t += this.sd;
      }
    }
    tempo(k) { this.sd = 60 / (this.S.bpm * k) / 4; }
    monteeFinale(i) {
      const t = this.t, sd = this.sd, S = this.S, r = fond(accord(S.planFinal[0].ac[0][0].nom), 28) + S.planFinal[0].tr + 7, cl = this.voies.claire ? 'claire' : 'batt', b = S.voies.basse;
      if (i === 0) { this.ouvrir(t, 900, 19000, sd * 15); this.coup('montee', t, .9, 'effet', 4 / (sd * 16)); this.coup('renverse', t, .7, 'effet', 1.6 / (sd * 16)); } if (i > 13) return; // un souffle de silence, puis tout éclate
      this.coup('cElec', t, .22 + i * .045, cl, 1 + i * .012); if (i % 4 === 0) this.coup('kElec', t, 1); if (i % 2 === 0) { const m = r > 38 ? r - 12 : r; b.sat ? this.huit(m + 12, t, sd * 1.6, .8) : this.basse(m + 12, t, sd * 1.3, .8, { f: 500 + i * 60 }); }
    }
    prochaineMesure(t) { let p = this.pas, u = this.t; while (u - this.sd * 16 > t) { u -= this.sd * 16; p -= 16; } while (p % 16) { p++; u += this.sd; } while (u < t) u += this.sd * 16; while (u - this.sd * 16 > t) u -= this.sd * 16; return u; }
    eteindre(t, d) { for (const p of [this.g.gain, this.g.rev.gain]) { p.cancelScheduledValues(t); p.setValueAtTime(this.volumeA(t), t); p.linearRampToValueAtTime(0, t + d); } this.fin = Math.min(this.fin, t + d); }
    volumeA(t) { return this.debut === undefined || t >= this.debut + .3 ? 1 : borne((t - this.debut) / .3); }
    allumer(t) { this.debut = t; for (const p of [this.g.gain, this.g.rev.gain]) { p.setValueAtTime(0, t); p.linearRampToValueAtTime(1, t + .02); } }
    liberer() { this.g.disconnect(); this.g.rev.disconnect(); try { this.fondSonore?.stop(); } catch { /* pas commencé */ } }
  }

  // Traduit les textes d'un morceau en notes, une seule fois
  function preparer(S) {
    for (const k in S.sections) { const s = S.sections[k]; s.nom = k; if (typeof s.ac === 'string') s.ac = s.ac.split('|').map(m => m.trim().split(/\s+/).map(accord)); if (s.ac.length !== 8) throw Error('section ' + k); for (const l of ['lead', 'lead2']) if (s[l]) s[l] = ligne(s[l]); }
    const plan = o => o.split(' ').map(n => { const [k, tr] = n.split('+'), s = { ...S.sections[k] }; s.tr = +tr || 0; if (tr) s.ac = s.ac.map(m => m.map(a => ({ ...a, r: (a.r + +tr) % 12 }))); return s; }); S.plan = plan(S.ordre);
    S.planFinal = S.finale && plan(S.finale); S.total = S.plan.length * 8; S.pret = true;
  }

  const MORCEAUX = {
    /* Menu : synthwave posée en la mineur. Couplet qui monte, refrain en 3-3-2. */
    menu: {
      bpm: 100, ton: 'A', ordre: 'I A A2 B C P B2 A2 C B B2', echo: 3,
      voies: { basse: { v: .25, c: 'fond' }, nappe: { v: .1, c: 'fond', rev: .5, fc: 2200 }, arpege: { v: .21, c: 'fond', rev: .25, ech: .35 }, lead: { v: .15, c: 'lead', rev: .4, ech: .35, fc: 4200 }, haut: { v: .06, c: 'lead', rev: .6, ech: .4 }, batt: { v: .3, c: 'batt', rev: .05 }, claire: { v: .36, c: 'batt', rev: .55 }, effet: { v: .18, c: 'fond', rev: .5 } },
      sections: {
        C: { ac: 'Dm9|Am7|Bbmaj7|Fmaj7|Dm9|Am7|E7|E7', lead: ['A5:6 F5:2 D5:4 F5:4', 'E5:12 C5:4', 'D5:6 F5:2 A5:4 Bb5:4', 'C6:12 A5:4', 'A5:6 F5:2 D5:4 A5:4', 'G5:6 E5:2 C5:8', 'B4:4 D5:4 E5:4 G#5:4', 'B5:12 -:4'] },
        I: { ac: 'Fmaj7|G|Am|Am|Fmaj7|G|Em7|Am' },
        A: { ac: 'Fmaj7|G|Am|Am|Fmaj7|G|Em7|Am', lead: ['A4:4 C5:2 E5:6 D5:2 C5:2', 'D5:6 B4:2 G4:4 -:4', 'A4:4 C5:2 E5:4 G5:2 E5:4', 'E5:10 -:2 D5:2 C5:2', 'A4:4 C5:2 E5:6 F5:2 E5:2', 'D5:6 G5:6 F5:2 D5:2', 'E5:6 D5:2 B4:4 G4:4', 'A4:12 -:4'] },
        A2: { ac: 'Fmaj7|G|Am|C|Fmaj7|G|Esus4|E7', lead: ['A4:4 C5:2 E5:6 D5:2 C5:2', 'D5:6 B4:2 G4:4 B4:2 D5:2', 'C5:4 E5:2 A5:4 G5:2 E5:4', 'G5:10 -:2 E5:2 D5:2', 'C5:4 E5:2 A5:6 B5:2 C6:2', 'B5:6 G5:2 D5:4 G5:4', 'A5:6 B5:6 A5:4', 'G#5:12 -:4'] },
        B: { ac: 'Dm9|G|Cmaj7|Am7|Dm9|E7|Am|G', lead: ['F5:3 E5:3 D5:2 A5:6 G5:2', 'G5:3 F5:3 D5:2 B4:4 D5:4', 'E5:3 D5:3 C5:2 G5:6 F5:2', 'E5:8 C5:2 D5:2 E5:4', 'F5:3 E5:3 D5:2 A5:6 C6:2', 'B5:3 A5:3 G#5:2 E5:4 B4:4', 'C5:3 D5:3 E5:2 A5:8', 'B5:3 A5:3 G5:2 E5:4 D5:4'] },
        B2: { ac: 'Dm9|G|Cmaj7|Am7|Dm9|E7|Am|Am', lead: ['F5:3 E5:3 D5:2 A5:6 G5:2', 'G5:3 F5:3 D5:2 B4:4 D5:4', 'E5:3 D5:3 C5:2 G5:6 B5:2', 'C6:8 B5:2 A5:2 E5:4', 'F5:3 E5:3 D5:2 A5:6 C6:2', 'B5:3 C6:3 D6:2 B5:4 G#5:4', 'A5:16', '-:8 E5:2 D5:2 C5:2 B4:2'] },
        P: { ac: 'Bbmaj7|C|Am|Dm|Bbmaj7|C|Esus4|E7', lead: ['D5:8 F5:8', 'E5:8 G5:8', 'C5:6 E5:6 A5:4', 'A5:12 F5:4', 'D5:6 F5:6 Bb5:4', 'C6:6 Bb5:2 G5:8', 'A5:8 B5:8', 'G#5:16'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, ref = nom[0] === 'B', pont = nom === 'P', intro = nom === 'I', r = fond(c.ac, 33);
        if (i === 0 && b === 0) { if (!intro) L.coup('crash', t, .3, 'effet'); if (intro) L.ouvrir(t, 700, 19000, sd * 16 * 7.5); }
        if (c.nouveau) L.accordJoue('nappe', 'scies', poser(c.ac, 55), t, sd * c.long, pont ? 1.25 : 1, { a: .35, r: .25 });
        if (i % 2 === 0 && !(pont && b < 4)) L.basse(r + (ref && i % 8 === 6 ? 12 : 0), t, sd * 1.7, i % 4 ? .75 : 1, { f: ref ? 1100 : 700 });
        else if (pont && b < 4 && i === 0) L.basse(r, t, sd * 15, .9, { f: 500 });
        const n = poser(c.ac, 60), arp = [0, 1, 2, 3, 1, 2, 3, 2][i % 8]; if (!ref || i % 2 === 0) L.note('arpege', 'pince', (n[arp % n.length]) + (arp >= n.length || i % 8 === 6 ? 12 : 0), t, sd, i % 4 === 0 ? .9 : .55, { r: .12 });
        if (!intro && !(pont && b < 4)) { L.motif('kSynth', ref ? 'X.......X.x.....' : 'X.......X.......', c); if (i % 8 === 0) L.pompe(t, .55, .26); L.motif('cSynth', '....X.......X...', c, 1, 'claire'); L.motif('fermee', ref ? 'x.o.x.oox.o.x.oo' : 'x.o.x.o.x.o.x.o.', c, .4); if (ref) L.motif('tambourin', '....x.......x...', c, .5); }
        else if (intro && b > 3) L.motif('fermee', 'o...o...o...o...', c, .5);
        if (c.fin && !intro && i > 9) L.coup('tom', t, .6 + (i - 10) * .05, 'claire', 1.7 - (i - 10) * .14);
        if (c.fin && i === 0 && (intro || pont)) L.coup('montee', t, .5, 'effet', 4 / (sd * 16));
        if (c.lead) { const [m, d] = c.lead; L.note('lead', 'duo', m, t, sd * d * .95, 1, { a: .02, r: .1, vib: d > 5 ? 14 : 0, glisse: d > 5 ? -.7 : 0 }); if (ref || pont) L.note('haut', 'scies', m - 12, t, sd * d * .95, 1, { a: .03, r: .12 }); }
      },
    },

    /* Garage : house feutrée, piano électrique, craquement de vinyle, léger swing */
    garage: {
      bpm: 112, ton: 'F', swing: .22, ordre: 'I A A2 B C A B', echo: 3, bruit: .055,
      voies: { rhodes: { v: .22, c: 'fond', rev: .25, fc: 3200 }, basse: { v: .26, c: 'fond', fc: 1400 }, vibra: { v: .22, c: 'lead', rev: .45, ech: .4 }, nappe: { v: .065, c: 'fond', rev: .6, fc: 1500 }, batt: { v: .3, c: 'batt', rev: .06 }, perc: { v: .5, c: 'batt', rev: .2, pan: .3 }, voix: { v: .09, c: 'lead', rev: .7, ech: .3 } },
      sections: {
        I: { ac: 'Dm9|Bbmaj7|Gm9|Am7|Dm9|Bbmaj7|Ebmaj7|A7' },
        A: { ac: 'Dm9|Bbmaj7|Gm9|Am7|Dm9|Bbmaj7|Ebmaj7|A7', lead: ['-:4 F5:3 E5:3 D5:2 C5:4', 'D5:6 -:6 A4:2 C5:2', 'D5:3 C5:3 Bb4:2 A4:4 G4:4', 'A4:8 -:4 C5:2 D5:2', 'F5:3 E5:3 D5:2 C5:4 A4:4', 'D5:6 F5:2 A5:8', 'G5:3 F5:3 Eb5:2 D5:4 Bb4:4', 'C#5:6 E5:2 A4:8'] },
        A2: { ac: 'Dm9|Bbmaj7|Gm9|C9|Fmaj7|Bbmaj7|Gm9|A7', lead: ['-:4 A5:3 G5:3 F5:2 E5:4', 'F5:6 D5:2 -:4 D5:2 F5:2', 'G5:3 F5:3 D5:2 Bb4:4 D5:4', 'E5:8 -:4 G5:2 A5:2', 'C6:3 A5:3 F5:2 E5:4 C5:4', 'D5:3 F5:3 A5:2 C6:8', 'Bb5:3 A5:3 G5:2 F5:4 D5:4', 'E5:6 C#5:2 A4:8'] },
        B: { ac: 'Bbmaj7|C|Am7|Dm7|Gm7|C9|Fmaj7|A7', lead: ['D5:4 F5:4 A5:6 G5:2', 'G5:6 E5:2 C5:8', 'C5:4 E5:4 G5:6 F5:2', 'F5:6 D5:2 A4:8', 'Bb4:4 D5:4 F5:6 E5:2', 'E5:3 D5:3 C5:2 Bb4:4 G4:4', 'A4:6 C5:2 E5:8', 'G5:4 E5:4 C#5:8'] },
        C: { ac: 'Gm9|Gm9|Dm9|Dm9|Ebmaj7|Ebmaj7|A7|A7', lead: ['D5:12 -:4', '-:8 F5:4 G5:4', 'A5:12 -:4', '-:8 E5:4 F5:4', 'G5:12 -:4', '-:4 Bb5:4 A5:4 G5:4', 'E5:16', '-:16'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, calme = nom === 'C', intro = nom === 'I', r = fond(c.ac, 34);
        const n = poser(c.ac, 57), rh = calme ? 'X.........o.....' : b % 2 ? 'X..x..o...x..o..' : 'X..x......x..o..', f = FORCE[rh[i]];
        if (f) n.forEach((m, k) => L.note('rhodes', 'rhodes', m, t + k * .006, sd * (i ? 2.4 : 3), f, { r: .16 }));
        if (c.nouveau && !intro) L.accordJoue('nappe', 'choeur', n, t, sd * 16, 1, { a: .6, r: .5 });
        if (!intro || b > 3) { const bs = calme ? 'X...............' : 'X..x..X...x.x.o.', q = FORCE[bs[i]]; if (q) L.basse(r + ([10, 14].includes(i) ? 12 : i === 12 ? 7 : 0), t, sd * (calme ? 14 : 1.8), q, { f: 480, q: 2, env: 1.8, sub: 'sine' }); }
        if (!calme && !intro) { L.motif('kDoux', 'X...X...X...X...', c); if (i % 4 === 0) L.pompe(t, .6, .22); L.motif('clap', '....X.......X...', c, .55); L.motif('ouverte', '..x...x...x...x.', c, .2); }
        L.motif('shaker', 'oxoXoxoXoxoXoxoX', c, calme ? .4 : .8, 'perc'); if (!intro) L.motif('bord', b % 2 ? '...x..x....x..x.' : '...x..x....x....', c, .7, 'perc');
        if (c.fin && i > 11 && !calme) L.coup('cDouce', t, .3 + (i - 12) * .12);
        if (c.lead) { const [m, d] = c.lead; L.note('vibra', 'vibra', m, t, sd * d, .9, { r: .25 }); if (nom === 'B' || calme) L.note('voix', 'choeur', m, t, sd * d * .9, 1, { a: .06, r: .2, vib: 10 }); }
      },
    },

    /* Stade : électro de grand soir en mi mineur. Couplet, montée, explosion, pont, explosion. */
    stade: {
      vol: 1.1, bpm: 132, ton: 'E', course: true, ordre: 'I A M D D2 P A2 M D3 D2 P2 M D D3+2', finale: 'D3+2 D+2 D2+2', lance: 'D A2 D3 A', echo: 3,
      voies: { basse: { v: .34, c: 'fond' }, stabs: { v: .2, c: 'fond', rev: .2 }, nappe: { v: .1, c: 'fond', rev: .5, fc: 3000 }, arpege: { v: .21, c: 'fond', rev: .2, ech: .3 }, lead: { v: .3, c: 'lead', rev: .25, ech: .22 }, lead2: { v: .09, c: 'extra', rev: .3, ech: .2 }, batt: { v: .29, c: 'batt' }, claire: { v: .46, c: 'batt', rev: .22 }, cym: { v: .28, c: 'batt' }, perc: { v: .26, c: 'extra', pan: -.35, rev: .1 }, effet: { v: .22, c: 'fond', rev: .4 } },
      sections: {
        A2: { ac: 'Em|G|C|D|Em|G|Am|B', lead: ['E5:3 D5:3 B4:2 G4:4 B4:4', 'D5:6 B4:2 G4:8', 'E5:3 D5:3 C5:2 G4:4 C5:4', 'F#5:4 E5:4 D5:4 A4:4', 'G5:3 F#5:3 E5:2 B4:4 E5:4', 'D5:4 G5:4 B5:8', 'C6:4 B5:2 A5:2 E5:4 C5:4', 'D#5:4 F#5:4 B5:8'] },
        D3: { ac: 'Em|C|G|D|Em|C|D|B', lead: ['B5:6 G5:2 E5:4 G5:4', 'C6:6 B5:2 G5:8', 'D6:6 B5:2 G5:4 B5:4', 'A5:12 F#5:2 G5:2', 'B5:6 G5:2 E5:4 G5:4', 'E6:6 D6:2 C6:4 G5:4', 'F#6:4 E6:4 D6:4 A5:4', 'B5:4 D#6:4 F#6:8'] },
        P2: { ac: 'C|G|Am|Em|C|G|D|B', lead: ['G5:8 E5:8', 'D5:12 B4:4', 'C5:4 E5:4 A5:8', 'G5:12 F#5:4', 'E5:4 G5:4 C6:8', 'B5:6 A5:2 G5:4 D5:4', 'F#5:4 A5:4 D6:8', 'B5:4 D#6:4 B5:8'] },
        I: { ac: 'Em|Em|C|D|Em|Em|C|D' },
        A: { ac: 'Em|Em|C|D|Em|Em|C D|B', lead: ['B4:6 A4:2 G4:4 E4:4', '-:8 G4:2 A4:2 B4:4', 'C5:6 B4:2 G4:4 E4:4', 'F#4:4 A4:4 D5:8', 'B4:6 A4:2 G4:4 B4:4', 'E5:6 D5:2 B4:8', 'C5:4 E5:4 D5:4 F#5:4', 'F#5:8 D#5:8'] },
        M: { ac: 'C|C|D|D|Em|Em|D|B', lead: ['E5:2 -:2 E5:2 -:2 E5:2 -:2 G5:2 E5:2', 'E5:2 -:2 E5:2 -:2 E5:2 -:2 D5:2 E5:2', 'F#5:2 -:2 F#5:2 -:2 F#5:2 -:2 A5:2 F#5:2', 'F#5:2 -:2 F#5:2 -:2 F#5:2 -:2 E5:2 F#5:2', 'G5:2 -:2 G5:2 -:2 G5:2 -:2 B5:2 G5:2', 'G5:2 F#5:2 G5:2 A5:2 B5:4 G5:4', 'A5:2 A5:2 A5:2 A5:2 A5:2 A5:2 B5:2 C6:2', 'B5:8 -:8'] },
        D: { ac: 'C|D|Em|G|C|D|B7|Em', lead: ['E5:3 E5:3 G5:2 E5:2 D5:2 B4:4', 'F#5:3 F#5:3 A5:2 F#5:2 E5:2 D5:4', 'G5:3 G5:3 B5:2 A5:2 G5:2 E5:4', 'D5:3 B4:3 D5:2 G5:4 F#5:2 D5:2', 'E5:3 E5:3 G5:2 E5:2 D5:2 C5:4', 'F#5:3 F#5:3 A5:2 B5:2 A5:2 F#5:4', 'D#5:3 F#5:3 A5:2 B5:4 A5:2 F#5:2', 'E5:3 G5:3 B5:2 E6:8'] },
        D2: { ac: 'C|D|Em|G|C|D|B7|Em', lead: ['G5:3 G5:3 B5:2 G5:2 E5:2 C5:4', 'A5:3 A5:3 D6:2 A5:2 F#5:2 D5:4', 'B5:3 B5:3 E6:2 D6:2 B5:2 G5:4', 'B5:3 A5:3 G5:2 D5:4 G5:2 B5:2', 'C6:3 B5:3 A5:2 G5:2 E5:2 G5:4', 'A5:3 B5:3 C6:2 D6:2 A5:2 F#5:4', 'B5:3 A5:3 F#5:2 D#5:4 F#5:2 A5:2', 'G5:3 F#5:3 G5:2 E5:8'] },
        P: { ac: 'Am|C|G|D|Am|C|D|B', lead: ['C5:6 E5:6 A5:4', 'G5:12 E5:4', 'D5:6 G5:6 B5:4', 'A5:12 F#5:4', 'C6:6 B5:2 A5:8', 'G5:6 E5:2 C6:8', 'A5:6 F#5:6 D6:4', 'D#6:8 B5:8'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, drop = nom[0] === 'D', mont = nom === 'M', pont = nom[0] === 'P', intro = nom === 'I', r = fond(c.ac, 28), n = poser(c.ac, 59);
        if (i === 0 && b === 0) { L.ouvrir(t, mont ? 500 : intro ? 900 : pont ? 5000 : 19000, 19000, sd * 16 * (mont ? 7 : intro ? 6 : 1)); if (drop) { L.coup('chute', t, .9, 'effet'); L.coup('crash', t, .8, 'cym'); } else if (!intro) L.coup('crash', t, .5, 'cym'); }
        if (mont && b === 4 && i === 0) L.coup('montee', t, .8, 'effet', 4 / (sd * 60));
        const vide = mont && b === 7 && i > 7; // demi-mesure de silence avant l'explosion
        // batterie
        if (!vide && !pont) { L.motif('kElec', mont ? (b < 6 ? 'X...X...X...X...' : 'X.X.X.X.X.X.X.X.') : 'X...X...X...X...', c, intro && b < 4 ? .6 : 1); if (i % 4 === 0) L.pompe(t, drop ? .16 : .4, drop ? .24 : .18); }
        if (pont) { L.motif('kElec', b < 4 ? 'X.........x.....' : 'X.....x...x.....', c); if (i === 0) L.pompe(t, .45, .3); L.motif('clap', '........X.......', c, 1.1, 'claire'); L.motif('fermee', 'x.o.x.o.x.o.x.oo', c, .6, 'cym'); if (b === 7 && i > 7) L.coup('cElec', t, .3 + (i - 8) * .07, 'claire'); }
        if (mont && !vide) { const m = b < 4 ? 4 : b < 6 ? 2 : 1; if (i % m === 0) L.coup('cElec', t, .22 + b * .07, 'claire', 1 + (b * 16 + i) * .003); }
        else if (!pont && !mont && !(intro && b < 4)) { L.motif('clap', '....X.......X...', c, 1, 'claire'); if (drop) L.motif('cElec', '....x.......x...', c, .8, 'claire'); L.motif('ouverte', '..X...X...X...X.', c, .9, 'cym'); L.motif('fermee', 'x.oxx.oxx.oxx.ox', c, .55, 'cym'); }
        if (drop || nom[0] === 'A') { L.motif('bord', '..x..x....x..x..', c, .9, 'perc'); L.motif('shaker', 'oxxXoxxXoxxXoxxX', c, .9, 'perc'); }
        // basse
        if (!vide && !pont) { if (drop) { if (i % 4) L.basse(r + (i % 4 === 3 ? 12 : 0) + 12, t, sd * .9, i % 4 === 2 ? 1 : .8, { f: 1300, q: 7, ferme: .05 }); else L.basse(r + 12, t + sd * .3, sd * .6, .5, { f: 600 }); } else if (!mont && !(intro && b < 4)) { if (FORCE['x..x..x.x..x..x.'[i]]) L.basse(r + 12, t, sd * 1.8, .9, { f: 800 }); } else if (mont && i % 2 === 0) L.basse(r + 12, t, sd * 1.2, .7, { f: 500 + b * 160 }); }
        if (pont && i === 0) L.basse(r + 12, t, sd * 15, .8, { f: 450, q: 2 });
        // harmonie
        if (drop && FORCE['X..X..X...X..X..'[i]]) L.accordJoue('stabs', 'scies', n.concat(n[0] + 12), t, sd * 1.7, .9, { r: .05 });
        if (!drop && c.nouveau) L.accordJoue('nappe', 'scies', n, t, sd * c.long, pont ? 1.3 : .9, { a: .15, r: .2 });
        if (!drop && !vide) { const k = [0, 2, 1, 3, 2, 1, 3, 2][i % 8]; L.note('arpege', 'pince', n[k % n.length] + (k > 2 ? 12 : 0) + (i > 7 && i % 4 === 0 ? 12 : 0), t, sd, i % 4 ? .55 : .9, { r: .08 }); }
        if (c.lead && !vide) { const [m, d] = c.lead, o = { a: .006, r: .06, vib: d > 5 ? 12 : 0 }; L.note('lead', pont || nom[0] === 'A' ? 'duo' : 'scies', m, t, sd * d * (drop ? .82 : .92), 1, o); if (drop) { L.note('lead', 'duo', m - 12, t, sd * d * .82, .5, o); L.note('lead2', 'scies', m + 12, t, sd * d * .7, 1, o); } }
      },
    },

    /* Tokyo : phonk en fa mineur. Cloche saturée, 808 qui glisse, choeur sombre. */
    tokyo: {
      vol: 0.8, bpm: 136, ton: 'F', course: true, ordre: 'I A A2 B P A3 B3 A2 B2 P2 A3 B B3+1 B2+1', finale: 'B+1 B3+1 B2+1', lance: 'B A2 B3 A3', echo: 3,
      voies: { basse: { v: .21, c: 'fond', sat: 1, fc: 2600 }, cloche: { v: .4, c: 'fond', rev: .12, ech: .14 }, choeur: { v: .13, c: 'fond', rev: .5, fc: 2600 }, lead: { v: .4, c: 'lead', rev: .15, ech: .22 }, scie: { v: .11, c: 'lead', rev: .25 }, extra: { v: .085, c: 'extra', rev: .3, ech: .3 }, batt: { v: .26, c: 'batt' }, claire: { v: .5, c: 'batt', rev: .16 }, cym: { v: .25, c: 'batt' }, roule: { v: .17, c: 'extra', pan: .3 }, effet: { v: .25, c: 'fond', rev: .4 } },
      sections: {
        A3: { ac: 'Fm|Db|Eb|C|Fm|Db|Eb|C', lead: ['F4:8 C5:8', 'Db5:12 C5:4', 'Bb4:8 G4:8', 'C5:16', 'Ab4:8 C5:8', 'F5:12 Eb5:4', 'Db5:8 Bb4:8', 'C5:16'], lead2: ['F5:2 C6:2 -:2 Bb5:2 Ab5:2 F5:2 Eb5:2 F5:2', 'Db5:2 Ab5:2 -:2 Ab5:2 Bb5:2 Ab5:2 F5:4', 'Eb5:2 Bb5:2 -:2 G5:2 Bb5:2 Db6:2 Bb5:2 G5:2', 'E5:2 G5:2 C6:4 Bb5:2 G5:2 E5:4', 'F5:2 C6:2 -:2 Eb6:2 C6:2 Bb5:2 Ab5:2 C6:2', 'Db6:2 F6:2 -:2 Db6:2 Ab5:2 F5:2 Ab5:4', 'G5:2 Bb5:2 Eb6:2 Bb5:2 G5:2 Bb5:2 Db6:2 Eb6:2', 'E6:2 C6:2 G5:2 E5:2 C5:4 -:4'] },
        B3: { ac: 'Fm|Db|Ab|Eb|Fm|Db|Bbm|C', lead: ['C6:3 C6:3 Ab5:2 F5:4 Ab5:4', 'Db6:3 C6:3 Ab5:2 F5:8', 'Eb6:3 C6:3 Ab5:2 C6:4 Eb6:4', 'Db6:3 Bb5:3 G5:2 Eb5:8', 'C6:3 C6:3 Ab5:2 F5:4 C6:4', 'F6:3 Eb6:3 Db6:2 Ab5:8', 'Db6:2 C6:2 Bb5:2 Db6:2 F6:4 Db6:4', 'E6:6 C6:2 G5:8'] },
        P2: { ac: 'Db|Eb|Fm|Ab|Bbm|Fm|Db|C', lead: ['Ab5:8 F5:8', 'G5:8 Bb5:8', 'C6:12 Ab5:4', 'Eb6:8 C6:8', 'Db6:6 C6:2 Bb5:8', 'Ab5:6 G5:2 F5:8', 'F5:4 Ab5:4 Db6:8', 'C6:16'] },
        I: { ac: 'Fm|Fm|Db|C|Fm|Fm|Bbm|C' },
        A: { ac: 'Fm|Fm|Db|C|Fm|Fm|Bbm|C', lead2: ['F5:2 F5:2 -:2 Ab5:2 F5:2 C5:2 -:2 Eb5:2', 'F5:2 F5:2 -:2 C6:2 Bb5:2 Ab5:2 F5:2 G5:2', 'F5:2 F5:2 -:2 Ab5:2 F5:2 Db5:2 -:2 Eb5:2', 'E5:2 E5:2 -:2 G5:2 Bb5:2 G5:2 E5:4', 'F5:2 F5:2 -:2 Ab5:2 F5:2 C5:2 -:2 Eb5:2', 'F5:2 F5:2 -:2 Eb6:2 C6:2 Bb5:2 Ab5:2 F5:2', 'Db6:2 C6:2 Bb5:2 F5:2 Db6:2 C6:2 Bb5:2 F5:2', 'C6:3 Bb5:3 G5:2 E5:2 G5:2 C5:4'] },
        A2: { ac: 'Fm|Fm|Db|C|Fm|Ab|Bbm|C', lead2: ['F5:2 F5:2 -:2 Ab5:2 F5:2 C5:2 -:2 Eb5:2', 'F5:2 F5:2 -:2 C6:2 Bb5:2 Ab5:2 F5:2 G5:2', 'F5:2 F5:2 -:2 Ab5:2 F5:2 Db5:2 -:2 Eb5:2', 'E5:2 E5:2 -:2 G5:2 Bb5:2 G5:2 E5:4', 'C6:2 C6:2 -:2 F6:2 C6:2 Ab5:2 -:2 Bb5:2', 'C6:2 C6:2 -:2 Eb6:2 C6:2 Ab5:2 Eb5:2 G5:2', 'Db6:2 C6:2 Bb5:2 F5:2 Db6:2 C6:2 Bb5:2 F5:2', 'E6:3 C6:3 Bb5:2 G5:2 E5:2 C5:4'],
          lead: ['F4:12 -:4', '-:8 C5:4 Bb4:4', 'Ab4:12 -:4', 'G4:8 E4:8', 'F4:12 -:4', 'Ab4:8 C5:8', 'Db5:12 Bb4:4', 'C5:8 E5:8'] },
        B: { ac: 'Db|Eb|Fm|Fm|Db|Eb|C|C', lead: ['Ab5:3 F5:3 Db5:2 F5:2 Ab5:2 C6:4', 'Bb5:3 G5:3 Eb5:2 G5:2 Bb5:2 Db6:4', 'C6:3 Ab5:3 F5:2 Ab5:2 C6:2 F6:4', 'Eb6:2 C6:2 Ab5:2 F5:2 Eb5:4 F5:4', 'Ab5:3 F5:3 Db5:2 F5:2 Ab5:2 C6:4', 'Bb5:3 G5:3 Eb5:2 Bb5:2 Db6:2 Eb6:4', 'E5:2 G5:2 Bb5:2 C6:2 E6:4 C6:4', 'Db6:2 C6:2 Bb5:2 G5:2 E5:2 C5:2 E5:2 G5:2'] },
        B2: { ac: 'Db|Eb|Fm|Ab|Db|Eb|Fm|C', lead: ['F6:3 C6:3 Ab5:2 F5:2 Ab5:2 C6:4', 'G5:3 Bb5:3 Eb6:2 Db6:2 Bb5:2 G5:4', 'Ab5:3 C6:3 F6:2 Eb6:2 C6:2 Ab5:4', 'C6:2 Eb6:2 C6:2 Ab5:2 Eb5:4 Ab5:4', 'F5:3 Ab5:3 Db6:2 C6:2 Ab5:2 F5:4', 'G5:3 Bb5:3 Eb6:2 F6:2 Eb6:2 Bb5:4', 'C6:2 Ab5:2 F5:2 C5:2 F5:4 Ab5:4', 'G5:4 E5:4 C5:8'] },
        P: { ac: 'Bbm|Bbm|Fm|Fm|Db|Eb|C|C', lead: ['F5:8 Db5:8', 'Bb4:12 -:4', 'C5:8 Ab4:8', 'F4:12 -:4', 'F5:8 Ab5:8', 'G5:8 Bb5:8', 'C6:12 Bb5:4', 'G5:8 -:8'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, ref = nom[0] === 'B', pont = nom[0] === 'P', intro = nom === 'I', r = fond(c.ac, 28), n = poser(c.ac, 53);
        if (i === 0 && b === 0) { L.ouvrir(t, intro ? 500 : pont ? 1100 : 19000, pont ? 1600 : 19000, sd * 16 * (intro ? 7.5 : pont ? 6 : .1)); if (!intro) L.coup(ref ? 'chute' : 'crash', t, ref ? .9 : .4, 'effet'); }
        if (pont && b === 6 && i === 0) { L.ouvrir(t, 1600, 19000, sd * 30); L.coup('montee', t, .9, 'effet', 4 / (sd * 28)); }
        const silence = c.fin && i > 11 && (pont || nom === 'A2');
        const basse = ref ? 'X..x..x.X..x..x.' : b % 2 ? 'X.....x...X..x..' : 'X.....x...X.....', f = FORCE[basse[i]];
        if (f && !silence && !(intro && b < 4) && !(pont && b < 6)) L.huit(r + (r < 32 ? 12 : 0), t, sd * (ref ? 2.7 : i === 10 ? 5 : 5.5), f, c.fin && i === 10 ? r + 12 + (r < 32 ? 12 : 0) : 0);
        if (!silence && !intro && !(pont && b < 6)) { L.motif('kPhonk', ref ? 'X...X...X...X...' : basse, c, .95); if (FORCE[basse[i]] || ref && i % 4 === 0) L.pompe(t, .3, .19); L.motif('cElec', '....X.......X...', c, 1, 'claire'); L.motif('clap', '....X.......X..o', c, .7, 'claire'); }
        if (!silence && (!intro || b > 3)) { L.motif('fermee', b % 4 === 3 ? 'x.x.x.x.x.xxxxxx' : 'x.x.x.x.x.x.x.x.', c, .85, 'cym'); L.motif('ouverte', '......x.......x.', c, .45, 'cym'); L.motif('douce', 'xoxoxoxoxoxoxoxo', c, 1, 'roule'); }
        if (b % 4 === 3 && i > 11 && !intro) L.coup('douce', t + sd / 2, .6, 'roule'); // roulement en triples croches
        const riff = c.lead2 || (intro && b > 1 && this.sections.A.lead2[b][i]); if (riff && !silence) L.note('cloche', 'cloche', riff[0], t, .4, intro ? .7 : 1);
        if (c.nouveau) L.accordJoue('choeur', 'choeur', n, t, sd * 15, intro || pont ? 1.3 : .8, { a: .25, r: .3 });
        if (ref && FORCE['X.....X...X.....'[i]]) L.accordJoue('scie', 'scies', poser(c.ac, 48), t, sd * 3, 1, { pic: .15, sus: .2 });
        if (c.lead && !silence) { const [m, d] = c.lead; if (ref) { L.note('lead', 'cloche', m, t, .5, 1); L.note('scie', 'duo', m - 12, t, sd * d * .8, .9, { r: .05 }); L.note('extra', 'duo', m, t, sd * d * .8, 1, { r: .06 }); } else L.note('scie', 'duo', m, t, sd * d * .95, 1.5, { a: .04, r: .15, vib: 18, glisse: -1 }); }
      },
    },

    /* Col : eurobeat en sol mineur, 156 à la noire. Riff, couplet, montée, refrain, puis un ton au-dessus. */
    touge: {
      vol: 1.04, bpm: 156, ton: 'G', course: true, ordre: 'R A P C R2 A2 P C C2 S R P C2+2 C+2', finale: 'C+2 C2+2', lance: 'R C A2 C2', echo: 3,
      voies: { basse: { v: .25, c: 'fond' }, stabs: { v: .16, c: 'fond', rev: .18, fh: 250 }, piano: { v: .2, c: 'fond', rev: .15, pan: -.2 }, nappe: { v: .06, c: 'fond', rev: .5 }, lead: { v: .24, c: 'lead', rev: .22, ech: .2 }, chant: { v: .17, c: 'lead', rev: .3, ech: .25 }, extra: { v: .07, c: 'extra', rev: .2, ech: .25 }, batt: { v: .29, c: 'batt' }, claire: { v: .46, c: 'batt', rev: .2 }, cym: { v: .19, c: 'batt' }, perc: { v: .18, c: 'extra', pan: .35 }, effet: { v: .2, c: 'fond', rev: .4 } },
      sections: {
        S: { ac: 'Cm|Dm|Eb|Bb|Cm|F|Gm|D', lead: ['G5:8 Eb5:8', 'F5:12 D5:4', 'G5:6 Bb5:6 Eb6:4', 'D6:12 Bb5:4', 'C6:6 Bb5:2 G5:8', 'A5:6 C6:2 F6:8', 'D6:8 Bb5:4 G5:4', 'F#5:8 A5:4 D6:4'] },
        A2: { ac: 'Gm|Bb|Cm|D|Gm|Bb|Eb|D', lead: ['G5:3 F5:3 D5:2 Bb4:4 D5:4', 'F5:3 D5:3 Bb4:2 F4:8', 'G5:3 F5:3 Eb5:2 C5:4 Eb5:4', 'D5:3 F#5:3 A5:2 F#5:4 D5:4', 'Bb5:3 A5:3 G5:2 D5:4 G5:4', 'F5:3 D5:3 F5:2 Bb5:8', 'G5:3 Bb5:3 Eb6:2 D6:4 Bb5:4', 'A5:6 F#5:2 D5:8'] },
        C2: { ac: 'Gm|Eb|F|Bb|Gm|Eb|Cm F|Gm', lead: ['D6:6 Bb5:2 G5:4 D5:4', 'Eb5:4 G5:4 Bb5:8', 'C6:6 A5:2 F5:4 A5:4', 'D6:8 F6:4 D6:4', 'D6:6 Bb5:2 G5:4 Bb5:4', 'Eb6:6 D6:2 Bb5:4 G5:4', 'C6:4 Eb6:4 F6:4 A5:4', 'G5:12 -:4'] },
        R: { ac: 'Eb|F|Dm|Gm|Eb|F|D|Gm', lead: ['Bb5:1 G5:1 Eb5:1 G5:1 Bb5:2 G5:1 Bb5:1 C6:2 Bb5:2 G5:2 F5:2', 'A5:1 F5:1 C5:1 F5:1 A5:2 F5:1 A5:1 C6:2 A5:2 F5:2 C6:2', 'D6:2 C6:1 A5:1 F5:2 A5:2 D6:2 C6:1 A5:1 F5:2 A5:2', 'Bb5:2 A5:1 Bb5:1 G5:2 D5:2 G5:2 A5:2 Bb5:2 D6:2', 'G5:1 Bb5:1 Eb6:1 Bb5:1 G5:2 Bb5:2 Eb6:2 D6:2 C6:2 Bb5:2', 'C6:2 A5:1 C6:1 F6:2 C6:2 A5:2 C6:2 Eb6:2 C6:2', 'D6:1 A5:1 F#5:1 A5:1 D6:2 A5:2 F#6:2 D6:2 A5:2 F#5:2', 'G5:2 A5:1 Bb5:1 D6:2 G6:6 -:4'] },
        R2: { ac: 'Eb|F|Dm|Gm|Cm|F|D|D', lead: ['Bb5:1 G5:1 Eb5:1 G5:1 Bb5:2 G5:1 Bb5:1 C6:2 Bb5:2 G5:2 F5:2', 'A5:1 F5:1 C5:1 F5:1 A5:2 F5:1 A5:1 C6:2 A5:2 F5:2 C6:2', 'D6:2 C6:1 A5:1 F5:2 A5:2 D6:2 C6:1 A5:1 F5:2 A5:2', 'Bb5:2 A5:1 Bb5:1 G5:2 D5:2 G5:2 A5:2 Bb5:2 D6:2', 'Eb6:2 D6:1 C6:1 G5:2 C6:2 Eb6:2 D6:1 C6:1 G5:2 Eb5:2', 'F6:2 Eb6:1 C6:1 A5:2 C6:2 F6:2 Eb6:1 C6:1 A5:2 F5:2', 'F#5:1 A5:1 C6:1 D6:1 F#6:2 D6:2 C6:1 A5:1 F#5:1 D5:1 F#5:2 A5:2', 'D6:4 A5:4 D5:4 -:4'] },
        A: { ac: 'Gm|F|Eb|F|Gm|Cm|D|D', lead: ['D5:3 D5:3 Bb4:2 G4:4 A4:2 Bb4:2', 'A4:3 G4:3 F4:2 C5:8', 'G4:3 Bb4:3 Eb5:2 D5:4 C5:4', 'C5:3 A4:3 F4:2 A4:8', 'D5:3 D5:3 Bb4:2 G4:4 Bb4:2 D5:2', 'Eb5:3 D5:3 C5:2 G5:8', 'F#5:6 D5:2 A4:4 C5:4', 'D5:12 -:4'] },
        P: { ac: 'Cm|F|Bb|Eb|Cm|F|D|D', lead: ['Eb5:4 D5:2 C5:4 G4:2 C5:4', 'F5:4 Eb5:2 C5:4 A4:2 C5:4', 'D5:4 C5:2 Bb4:4 F4:2 Bb4:4', 'G5:4 F5:2 Eb5:4 Bb4:2 Eb5:4', 'Eb5:4 F5:2 G5:4 C5:2 Eb5:4', 'F5:4 G5:2 A5:4 C5:2 F5:4', 'F#5:4 G5:4 A5:4 C6:4', 'D6:12 -:4'] },
        C: { ac: 'Eb|F|Dm|Gm|Eb|F|Gm F|Gm', lead: ['G5:6 F5:2 Eb5:4 Bb5:4', 'A5:6 G5:2 F5:4 C6:4', 'A5:4 F5:4 D5:4 A5:4', 'Bb5:6 A5:2 G5:8', 'G5:6 F5:2 Eb5:4 Bb5:4', 'C6:6 Bb5:2 A5:4 F5:4', 'G5:3 A5:3 Bb5:2 C6:4 A5:4', 'G5:12 -:4'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, riff = nom[0] === 'R', ref = nom[0] === 'C', pre = nom === 'P', cou = nom[0] === 'A', calme = nom === 'S', r = fond(c.ac, 31), n = poser(c.ac, 58), arret = pre && b === 7 && i > 3;
        if (i === 0 && b === 0) { L.coup('crash', t, .8, 'cym'); if (ref) L.coup('chute', t, .5, 'effet'); if (pre) L.ouvrir(t, 1400, 19000, sd * 16 * 7); }
        if (pre && b === 6 && i === 0) L.coup('montee', t, .8, 'effet', 4 / (sd * 30));
        if (calme) {
          L.motif('kElec', b < 4 ? 'X...............' : 'X.......X.......', c, .8); if (i % 8 === 0) L.pompe(t, .6, .25); if (b > 1) L.motif('clap', '........X.......', c, .8, 'claire'); L.motif('fermee', 'x.o.x.o.x.o.x.o.', c, .6, 'cym'); if (i === 0) L.basse(r, t, sd * 15, .8, { f: 520, q: 2 }); if (i % 4 === 0) L.accordJoue('piano', 'piano', n.map(m => m + 12), t, sd * 4, i ? .4 : .7, { r: .12 });
          if (b > 5) L.coup('cElec', t, .12 + ((b - 6) * 16 + i) * .022, 'claire'); if (b === 6 && i === 0) L.coup('montee', t, .7, 'effet', 4 / (sd * 32));
        } else if (!arret) {
          L.motif('kElec', 'X...X...X...X...', c, .95); if (i % 4 === 0) L.pompe(t, .42, .13);
          L.motif('clap', '....X.......X...', c, .9, 'claire'); L.motif('cSynth', '....x.......x...', c, .7, 'claire'); L.motif('ouverte', '..X...X...X...X.', c, 1, 'cym'); L.motif('fermee', 'xoxoxoxoxoxoxoxo', c, .5, 'cym'); L.motif('tambourin', 'oxXxoxXxoxXxoxXx', c, 1, 'perc');
          if (i % 4) L.basse(r + (i % 4 === 2 ? 12 : 0), t, sd * .85, i % 4 === 2 ? 1 : .8, { f: 1100, q: 6, ferme: .05 }); // la basse galopante de l'eurobeat
        }
        if (c.fin && !arret && !calme && i > 7) L.coup(i > 11 ? 'tom' : 'cElec', t, .5 + (i - 8) * .05, 'claire', i > 11 ? 1.9 - (i - 12) * .2 : 1);
        if (!arret && !calme && FORCE[(cou ? '..x...x...x...x.' : 'x..x..x...x..x..')[i]]) { L.accordJoue('stabs', 'scies', n, t, sd * 1.2, 1, { r: .04 }); L.accordJoue('piano', 'piano', n.map(m => m + 12), t, sd * 2, .7, { r: .06 }); }
        if (c.nouveau && !riff) L.accordJoue('nappe', 'scies', n, t, sd * c.long, 1, { a: .05, r: .15 });
        if (c.lead) {
          const [m, d] = c.lead, o = { a: .004, r: .05, vib: d > 5 ? 22 : 0 };
          if (riff) { L.note('lead', 'scies', m, t, sd * d * .85, 1, o); L.note('extra', 'duo', m + 12, t, sd * d * .7, .8, o); }
          else { L.note('chant', 'duo', m, t, sd * d * .93, 1, { ...o, a: .012, glisse: d > 3 ? -.8 : 0 }); if (ref) { L.note('lead', 'scies', m, t, sd * d * .9, .95, o); L.note('extra', 'scies', m + 12, t, sd * d * .85, .8, o); } }
        } else if (ref || cou) { const k = n[i % 3] + 12; if (i % 2) L.note('extra', 'pince', k, t, sd, .9); }
      },
    },

    /* Canyon : rock de western en mi mineur. Guitares étouffées au galop, twang, sifflet dans le pont. */
    canyon: {
      vol: 0.84, bpm: 142, ton: 'E', course: true, ordre: 'I A A2 C S A3 C3 A2 C2 S2 A3 C C3+2 C2+2', finale: 'C+2 C3+2 C2+2', lance: 'A2 C A3 C3', echo: 3,
      voies: { basse: { v: .27, c: 'fond' }, galop: { v: .5, c: 'fond', rev: .06 }, gtr: { v: .28, c: 'fond', rev: .12 }, seche: { v: .36, c: 'fond', rev: .3, pan: .35 }, twang: { v: .55, c: 'lead', rev: .4, ech: .3 }, solo: { v: .24, c: 'lead', rev: .3, ech: .25 }, sifflet: { v: .13, c: 'fond', rev: .8, ech: .35 }, extra: { v: .08, c: 'extra', rev: .35 }, nappe: { v: .075, c: 'fond', rev: .5, fc: 1800 }, batt: { v: .38, c: 'batt', rev: .05 }, claire: { v: .48, c: 'batt', rev: .25 }, cym: { v: .25, c: 'batt', rev: .08 }, perc: { v: .22, c: 'extra', rev: .2, pan: -.3 }, effet: { v: .2, c: 'fond', rev: .5 } },
      sections: {
        A3: { ac: 'Em|G|D|Am|Em|G|C|B', lead: ['E5:3 E5:3 G5:2 E5:4 B4:4', 'D5:6 B4:2 G4:8', 'F#5:3 F#5:3 A5:2 F#5:4 D5:4', 'E5:6 C5:2 A4:8', 'B5:3 B5:3 A5:2 G5:4 E5:4', 'D5:4 G5:4 B5:8', 'C6:3 B5:3 G5:2 E5:4 G5:4', 'F#5:6 E5:2 D#5:8'] },
        C3: { ac: 'C|D|Em|G|C|D|B|Em', lead: ['E6:6 D6:2 C6:4 G5:4', 'D6:6 C6:2 A5:4 F#5:4', 'G5:4 B5:4 E6:8', 'D6:6 B5:2 G5:8', 'C6:4 E6:4 G6:4 E6:4', 'F#6:6 E6:2 D6:4 A5:4', 'D#6:4 F#6:4 B5:8', 'E6:16'] },
        S2: { ac: 'C|G|D|Em|C|G|Am|B', lead: ['G5:6 E5:2 C5:8', 'D5:6 G5:2 B5:8', 'A5:6 F#5:2 D5:8', 'E5:12 F#5:4', 'G5:6 A5:2 C6:8', 'B5:6 G5:2 D5:8', 'C6:6 B5:2 A5:4 E5:4', 'F#5:8 D#5:8'] },
        I: { ac: 'Em|Em|C|D|Em|Em|C|B', lead: ['-:16', '-:8 B4:2 D5:2 E5:4', 'E5:12 -:4', '-:8 A4:2 B4:2 D5:4', 'E4:12 -:4', '-:8 E5:2 G5:2 A5:4', 'G5:12 -:4', 'F#5:8 D#5:8'] },
        A: { ac: 'Em|C|G|D|Em|C|Am|B', lead: ['E4:4 G4:2 A4:2 B4:6 A4:2', 'G4:6 E4:2 C4:4 E4:4', 'D4:4 G4:2 A4:2 B4:4 D5:4', 'A4:12 -:4', 'E4:4 G4:2 A4:2 B4:6 D5:2', 'E5:6 D5:2 C5:4 G4:4', 'A4:4 C5:4 E5:4 C5:4', 'B4:8 D#5:4 F#5:4'] },
        A2: { ac: 'Em|C|G|D|Em|C|Am|B', lead: ['B4:3 B4:3 D5:2 E5:6 D5:2', 'G5:6 E5:2 C5:4 E5:4', 'D5:3 D5:3 B4:2 G4:4 B4:4', 'A4:6 D5:2 F#5:8', 'G5:3 G5:3 F#5:2 E5:6 D5:2', 'E5:6 G5:2 C5:8', 'C5:4 E5:4 A5:4 G5:4', 'F#5:8 B4:4 D#5:4'] },
        C: { ac: 'G|D|Em|C|G|D|C|B', lead: ['B5:6 A5:2 G5:4 D5:4', 'F#5:6 G5:2 A5:8', 'G5:6 F#5:2 E5:4 B4:4', 'C5:4 E5:4 G5:8', 'B5:6 A5:2 G5:4 D6:4', 'A5:6 B5:2 F#5:8', 'E5:4 G5:4 C6:4 B5:4', 'B5:6 A5:2 F#5:4 D#5:4'] },
        C2: { ac: 'G|D|Em|C|G|D|C D|Em', lead: ['D6:6 B5:2 G5:4 B5:4', 'A5:6 B5:2 D6:8', 'B5:6 A5:2 G5:4 E5:4', 'E5:4 G5:4 C6:8', 'B5:4 D6:4 G5:4 B5:4', 'A5:4 F#5:4 D5:4 F#5:4', 'E5:4 G5:4 F#5:4 A5:4', 'E5:16'] },
        S: { ac: 'Am|Em|C|G|Am|Em|F|B', lead: ['E5:6 C5:2 A4:8', 'B4:6 G4:2 E5:8', 'C5:6 E5:2 G5:8', 'D5:12 B4:4', 'E5:6 C5:2 A5:8', 'G5:6 F#5:2 E5:8', 'F5:6 A5:2 C6:8', 'B5:16'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, ref = nom[0] === 'C', pont = nom[0] === 'S', intro = nom === 'I', r = fond(c.ac, 40), g = r > 50 ? r - 12 : r, n = poser(c.ac, 55);
        if (i === 0 && b === 0) { L.ouvrir(t, 19000, 19000, .1); if (!intro) L.coup('crash', t, .9, 'cym'); if (pont || intro) L.coup('chute', t, .5, 'effet'); } if (ref && b === 4 && i === 0) L.coup('crash', t, .7, 'cym');
        const galop = 'X.xxX.xxX.xxX.xx'; // croche, double, double : le galop
        if (!pont) {
          if (!(intro && b < 4)) { const f = FORCE[galop[i]]; if (f && !(ref && i % 8 === 0)) L.note('galop', 'etouffe', g, t, sd * 1.5, f * (ref ? .7 : 1), { r: .02 }); if (f) L.basse(g - 12 + (g < 43 ? 0 : 0), t, sd * (i % 4 ? .9 : 1.7), f, { f: 700, q: 2, sub: 'sine' }); }
          if (ref && i % 8 === 0 || !ref && c.fin && i === 0) L.note('gtr', 'quinte', i === 8 && c.nouveau ? g : g, t, sd * 7.2, 1, { r: .06 });
        } else { if (i === 0) { L.basse(g - 12, t, sd * 14, .8, { f: 420, q: 1, sub: 'sine' }); L.note('gtr', 'quinte', g, t, sd * 15, .45, { r: .2, a: .3 }); } }
        // guitare sèche : arpège de cow-boy (pont, intro, couplet)
        if (!ref) { const k = [0, 1, 2, 1, 0, 2, 1, 2][i >> 1]; if (i % 2 === 0) L.note('seche', 'twang', n[k % n.length] + (i === 8 ? 12 : 0), t, sd * 3, i % 8 ? .6 : 1, { r: .15 }); }
        if (c.nouveau && (ref || pont)) L.accordJoue('nappe', 'scies', n, t, sd * c.long, 1, { a: .1, r: .2 });
        // batterie
        if (pont) { L.motif('tom', 'X.....x...x.....', c, .8, 'claire', .7); L.motif('bord', '..x...x...x...x.', c, .8); L.motif('shaker', 'x.o.x.o.x.o.x.o.', c, .6); if (b > 5) L.coup('cRock', t, .15 + ((b - 6) * 16 + i) * .022, 'claire'); }
        else if (intro && b < 4) L.motif('tom', 'X.......x.......', c, .7, 'claire', .65);
        else {
          if (c.fin && i > 7) L.coup(i % 4 < 2 ? 'cRock' : 'tom', t, .7 + (i - 8) * .03, 'claire', i % 4 < 2 ? 1 : 1.6 - (i - 8) * .1); else { L.motif('kRock', ref ? 'X.x...X.X.x...X.' : 'X..xX.....X.X...', c, 1); L.motif('cRock', ref ? '....X.......X...' : '....X.......X..o', c, 1, 'claire'); }
          if (FORCE['X..xX.....X.X...'[i]]) L.pompe(t, .72, .12); L.motif(ref ? 'ride' : 'fermee', ref ? 'X.x.X.x.X.x.X.x.' : 'X.x.X.x.X.x.X.x.', c, ref ? .7 : .9, 'cym'); L.motif('ouverte', '..............x.', c, .6, 'cym');
        }
        L.motif('tambourin', '..x...x...x...x.', c, 1, 'perc'); L.motif('bord', 'x..x..x.x..x..x.', c, .8, 'perc');
        if (c.lead) {
          const [m, d] = c.lead; if (pont) L.note('sifflet', 'sifflet', m + 12, t, sd * d * .92, 1, { a: .05, r: .08, glisse: d > 5 ? -1.2 : 0 });
          else if (ref) { L.note('solo', 'solo', m, t, sd * d * .95, 1, { r: .06, vib: d > 5 ? 24 : 0 }); L.note('extra', 'scies', m, t, sd * d * .9, 1, { r: .06 }); L.note('twang', 'twang', m - 12, t, sd * d, .6, { r: .1 }); }
          else L.note('twang', 'twang', m, t, sd * d, 1, { r: .12, vib: d > 5 ? 26 : 0, glisse: d > 5 ? -1 : 0 });
        }
      },
    },

    /* Boue : rock lourd et têtu en ré mineur. Guitare saturée en ré grave, caisse claire large, solo qui grimpe. */
    boue: {
      vol: 0.74, bpm: 126, ton: 'D', course: true, ordre: 'R A C R2 A2 C2 P S C3 R2 A2 P2 C3 C2+2', finale: 'C3+2 C+2 C2+2', lance: 'R C A2 S', echo: 3,
      voies: { basse: { v: .115, c: 'fond', sat: 1, fc: 1300 }, gtr: { v: .34, c: 'fond', rev: .1 }, haute: { v: .17, c: 'fond', rev: .14, fh: 300 }, lead: { v: .27, c: 'lead', rev: .3, ech: .25 }, double: { v: .13, c: 'extra', rev: .3, pan: -.4 }, twang: { v: .46, c: 'lead', rev: .45, ech: .35 }, nappe: { v: .06, c: 'fond', rev: .5, fc: 1500 }, batt: { v: .38, c: 'batt', rev: .05 }, claire: { v: .56, c: 'batt', rev: .3 }, cym: { v: .24, c: 'batt', rev: .08 }, perc: { v: .2, c: 'extra', rev: .15, pan: .35 }, effet: { v: .2, c: 'fond', rev: .5 } },
      // lead2 : la guitare rythmique. Durée 1 = corde étouffée, au-delà = quinte ouverte.
      sections: {
        A2: { ac: 'Dm|Bb|F|C|Dm|Bb|Gm|A', lead: ['A4:3 D5:3 F5:2 E5:4 D5:4', 'D5:3 F5:3 Bb5:2 A5:4 F5:4', 'C5:3 F5:3 A5:2 G5:4 F5:4', 'E5:6 G5:2 C5:8', 'A5:3 A5:3 G5:2 F5:4 D5:4', 'F5:3 G5:3 F5:2 D5:8', 'G5:3 Bb5:3 D6:2 C6:4 Bb5:4', 'A5:6 E5:2 C#5:8'] },
        C3: { ac: 'Dm|Bb|F|C|Dm|Bb|C|Dm', lead: ['D6:6 C6:2 A5:4 F5:4', 'Bb5:4 D6:4 F6:8', 'C6:6 A5:2 F5:4 A5:4', 'G5:4 C6:4 E6:8', 'F6:6 E6:2 D6:4 A5:4', 'D6:6 C6:2 Bb5:4 F5:4', 'E5:4 G5:4 C6:4 E6:4', 'D6:16'] },
        P2: { ac: 'Bb|F|C|Dm|Bb|F|A|A', lead: ['D5:6 F5:2 Bb5:8', 'A5:6 F5:2 C5:8', 'E5:6 G5:2 C6:8', 'A5:12 F5:4', 'D5:4 F5:4 Bb5:8', 'C6:6 A5:2 F5:8', 'E5:4 A5:4 C#6:8', 'E6:8 C#6:8'] },
        R: { ac: 'Dm|Dm|Dm|Bb C|Dm|Dm|Dm|Bb C', lead2: ['D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'Bb1:4 Bb1:1 Bb1:1 C2:2 C2:4 C2:1 C2:1 C#2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'Bb1:3 Bb1:3 C2:2 C2:3 C2:3 A1:2'] },
        R2: { ac: 'Dm|Dm|Dm|Bb C|Dm|Dm|Dm|Bb C', lead2: ['D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'Bb1:4 Bb1:1 Bb1:1 C2:2 C2:4 C2:1 C2:1 C#2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'Bb1:3 Bb1:3 C2:2 C2:3 C2:3 A1:2'], lead: ['-:16', '-:8 A4:2 C5:2 D5:4', '-:16', 'D5:4 F5:2 D5:2 E5:4 G5:4', 'A5:8 -:8', '-:8 C5:1 D5:1 F5:2 G5:4', 'A5:6 G5:2 F5:4 D5:4', 'F5:6 G5:6 E5:4'] },
        A: { ac: 'Dm|Dm|Bb|C|Dm|Dm|Gm|A', lead: ['D4:3 F4:3 G4:2 A4:6 -:2', '-:4 C5:2 A4:2 G4:4 F4:4', 'D4:3 F4:3 G4:2 F4:8', 'E4:4 G4:4 C5:6 -:2', 'D5:3 C5:3 A4:2 D5:6 -:2', '-:4 F5:2 D5:2 C5:4 A4:4', 'Bb4:3 D5:3 G5:2 F5:4 D5:4', 'E5:6 C#5:6 A4:4'] },
        C: { ac: 'F|C|Dm|Bb|F|C|Bb C|Dm', lead: ['A5:6 G5:2 F5:4 C5:4', 'G5:6 E5:2 C5:4 E5:4', 'F5:3 F5:3 E5:2 D5:4 A4:4', 'D5:4 F5:4 Bb5:6 A5:2', 'A5:3 A5:3 C6:2 A5:4 F5:4', 'G5:3 G5:3 A5:2 G5:4 E5:4', 'F5:4 D5:4 G5:4 E5:4', 'D5:12 -:4'] },
        C2: { ac: 'F|C|Dm|Bb|F|C|Bb C|Dm', lead: ['C6:6 A5:2 F5:4 A5:4', 'G5:6 A5:2 C6:8', 'D6:3 C6:3 A5:2 F5:4 A5:4', 'Bb5:4 F5:4 D6:6 C6:2', 'C6:3 C6:3 A5:2 F5:4 C6:4', 'Bb5:3 A5:3 G5:2 E5:8', 'D5:4 F5:4 E5:4 G5:4', 'D5:16'] },
        P: { ac: 'Gm|Gm|Dm|Dm|Bb|C|A|A', lead: ['G4:6 Bb4:2 D5:8', '-:8 C5:4 Bb4:4', 'A4:6 F4:2 D4:8', '-:16', 'Bb4:6 D5:2 F5:8', 'G5:6 E5:2 C5:8', 'C#5:4 E5:4 A5:8', 'A5:4 C#6:4 E6:8'] },
        S: { ac: 'Dm|Dm|Dm|Bb C|Dm|Dm|Dm|A', lead2: ['D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'Bb1:4 Bb1:1 Bb1:1 C2:2 C2:4 C2:1 C2:1 C#2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 A2:4 G2:2 F2:2', 'D2:1 D2:1 D2:2 F2:2 D2:1 D2:1 G2:2 Ab2:1 G2:1 F2:2 C2:2', 'A1:4 A1:1 A1:1 A1:2 C#2:4 E2:4'], lead: ['D6:2 C6:1 A5:1 G5:2 A5:2 D6:2 C6:1 A5:1 F5:2 G5:2', 'A5:4 -:2 D5:1 F5:1 G5:2 A5:2 C6:4', 'D6:1 C6:1 A5:1 C6:1 D6:1 C6:1 A5:1 C6:1 F6:3 D6:3 C6:2', 'D6:6 Bb5:2 C6:4 E6:4', 'F6:2 D6:1 C6:1 A5:2 D6:2 F6:2 D6:1 C6:1 A5:2 C6:2', 'D6:4 -:2 A5:1 C6:1 D6:2 C6:2 A5:4', 'G5:1 Ab5:1 A5:2 C6:1 A5:1 G5:2 F5:1 G5:1 A5:2 D5:4', 'E5:4 A5:4 C#6:8'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, riff = !!c.sec.lead2, ref = nom[0] === 'C', pont = nom[0] === 'P', solo = nom === 'S', cou = nom[0] === 'A', r = fond(c.ac, 34), n = poser(c.ac, 57);
        if (i === 0 && b % 4 === 0 && !(pont && b)) L.coup('crash', t, b ? .6 : 1, 'cym'); if (i === 0 && b === 0 && (ref || pont)) L.coup('chute', t, pont ? .7 : .45, 'effet');
        if (pont && b === 6 && i === 0) L.coup('montee', t, .8, 'effet', 4 / (sd * 30));
        // guitares et basse, soudées
        const corde = (m, d, f) => { L.note('gtr', d === 1 ? 'etouffe' : 'quinte', m, t, sd * d * (d === 1 ? 1.4 : .9), f, { r: d === 1 ? .02 : .035 }); if (d > 1) L.note('haute', 'quinte', m + 12, t + .008, sd * d * .85, f, { r: .04 }); L.basse(m, t, sd * d * .88, f, { f: 620, q: 1.5, sub: 'sine' }); };
        if (c.lead2) corde(c.lead2[0], c.lead2[1], i % 4 ? .88 : 1);
        if (cou) { const f = FORCE['X.xxX.x.X.xx..X.'[i]]; if (f && !(c.fin && i > 7)) corde(r, i === 14 || i === 0 ? 2 : 1, f); else if (c.fin && i === 8) corde(r, 6, 1); }
        if (ref) { const d = { 0: 3, 3: 3, 6: 2, 8: 3, 11: 3, 14: 2 }[i]; if (d) corde(r, d, i % 8 ? .85 : 1); if (c.nouveau) L.accordJoue('nappe', 'scies', n, t, sd * c.long, 1, { a: .06, r: .2 }); }
        if (pont) { if (i === 0) { L.note('gtr', 'quinte', r, t, sd * 15, .7, { r: .2 }); L.basse(r, t, sd * 14, .8, { f: 420, q: 1, sub: 'sine' }); } if (b > 3 && i % 2 === 0) L.note('gtr', 'etouffe', r, t, sd * 1.5, .35 + (b - 4) * .12, { r: .02 }); if (c.nouveau) L.accordJoue('nappe', 'choeur', n, t, sd * 16, 1.4, { a: .3, r: .3 }); }
        // batterie
        const roule = c.fin && i > 7 && !pont;
        if (roule) { L.coup(i < 12 ? 'cRock' : 'tom', t, .75 + (i - 8) * .035, 'claire', i < 12 ? 1 : 1.5 - (i - 12) * .22); if (i % 4 === 0) L.coup('kRock', t, 1); }
        else if (pont) { L.motif('kRock', b < 4 ? 'X.....x...x.....' : 'X...X...X...X...', c, 1); L.motif('cRock', '........X.......', c, 1, 'claire'); L.motif('tom', '...x..x....x..x.', c, .7, 'claire', .7); L.motif('ride', 'X...x...X...x...', c, .8, 'cym'); if (b > 5) L.coup('cRock', t, .12 + ((b - 6) * 16 + i) * .024, 'claire'); }
        else {
          const k = solo ? 'X.xxX.x.X.xxX.x.' : ref ? 'X..X..X.X..X..X.' : cou ? 'X.....X.X.X.....' : 'X.X...X.X.X...X.'; L.motif('kRock', k, c, 1); if (FORCE[k[i]] === 1) L.pompe(t, .74, .11); L.motif('cRock', '....X.......X...', c, 1.05, 'claire'); L.motif('cSynth', '....o.......o...', c, .6, 'claire');
          if (cou) { L.motif('fermee', 'X.x.X.x.X.x.X.x.', c, 1, 'cym'); L.motif('ouverte', '..............x.', c, .7, 'cym'); } else L.motif(ref ? 'ride' : 'ouverte', ref ? 'X.x.X.x.X.x.X.x.' : 'X...X...X...X...', c, ref ? .85 : .75, 'cym');
        }
        if (!pont) { L.motif('tambourin', '..x...X...x...X.', c, 1, 'perc'); if (ref || solo) { const f = FORCE['X...X...X...X.x.'[i]]; if (f) L.note('perc', 'cloche', 74, t, .1, f * .55, { r: .04 }); } }
        if (c.lead) {
          const [m, d] = c.lead, o = { r: .06, vib: d > 5 ? 26 : 0, glisse: d > 3 ? -1 : 0 };
          if (pont || cou) L.note('twang', 'twang', m, t, sd * d, 1, { ...o, r: .14 }); if (!pont) L.note('lead', 'solo', m, t, sd * d * .95, cou ? .45 : 1, o); if (ref || solo) L.note('double', 'solo', m - 12, t + .01, sd * d * .92, 1, o);
        }
      },
    },

    /* Victoire : fanfare électro en sol majeur, une marche qui saute de joie */
    victoire: {
      bpm: 126, ton: 'G', ordre: 'A B A2 C B A+2 B+2', echo: 3,
      voies: { basse: { v: .3, c: 'fond' }, cuivres: { v: .2, c: 'fond', rev: .3, fc: 3600 }, piano: { v: .2, c: 'fond', rev: .25 }, arpege: { v: .16, c: 'fond', rev: .3, ech: .35 }, lead: { v: .25, c: 'lead', rev: .35, ech: .2, fc: 5200 }, voix: { v: .13, c: 'lead', rev: .6 }, batt: { v: .32, c: 'batt' }, claire: { v: .46, c: 'batt', rev: .3 }, cym: { v: .22, c: 'batt' }, effet: { v: .2, c: 'fond', rev: .5 } },
      sections: {
        A: { ac: 'G|D|Em|C|G|D|C|D', lead: ['G5:3 G5:1 G5:4 B5:4 D6:4', 'A5:3 A5:1 A5:4 F#5:4 A5:4', 'B5:6 A5:2 G5:4 E5:4', 'C6:4 B5:4 A5:4 G5:4', 'D6:3 D6:1 D6:4 B5:4 D6:4', 'F#6:6 E6:2 D6:8', 'E6:4 D6:4 C6:4 E6:4', 'D6:12 -:4'] },
        A2: { ac: 'G|D|Em|C|G|D|C D|G', lead: ['B5:3 B5:1 B5:4 D6:4 G5:4', 'A5:3 A5:1 A5:4 D6:4 A5:4', 'G5:6 B5:2 E6:4 B5:4', 'C6:4 E6:4 G6:4 E6:4', 'D6:3 D6:1 D6:4 G6:4 D6:4', 'F#6:6 E6:2 D6:4 A5:4', 'E6:4 G6:4 F#6:4 A6:4', 'G6:12 -:4'] },
        B: { ac: 'C|D|Bm|Em|C|D|G|G', lead: ['E6:6 D6:2 C6:4 G5:4', 'F#6:6 E6:2 D6:4 A5:4', 'D6:4 B5:4 F#5:4 B5:4', 'G5:4 B5:4 E6:8', 'E6:6 G6:2 E6:4 C6:4', 'D6:4 F#6:4 A6:4 F#6:4', 'G6:16', '-:8 D5:2 G5:2 B5:2 D6:2'] },
        C: { ac: 'Em7|Cmaj7|G|D|Em7|Cmaj7|Am7|D', lead: ['B5:8 G5:8', 'E5:6 G5:2 B5:8', 'D6:8 B5:8', 'A5:12 F#5:4', 'G5:6 B5:2 E6:8', 'D6:6 B5:2 G5:8', 'C6:4 A5:4 E5:4 A5:4', 'D5:4 F#5:4 A5:4 D6:4'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, calme = nom === 'C', ref = nom === 'B', r = fond(c.ac, 31), n = poser(c.ac, 57);
        if (i === 0 && b === 0) { L.ouvrir(t, 19000, 19000, .1); if (!calme) L.coup('crash', t, .9, 'cym'); if (ref) L.coup('chute', t, .5, 'effet'); }
        if (calme && b === 6 && i === 0) L.coup('montee', t, .7, 'effet', 4 / (sd * 32));
        const stab = calme ? '................' : ref ? 'X..X..X.X..X..X.' : 'X..XX...X...X.X.'; if (FORCE[stab[i]]) L.accordJoue('cuivres', 'scies', n.concat(n[0] + 12), t, sd * (i % 4 ? 1.2 : 1.8), .9, { a: .012, r: .05 });
        if (FORCE[(calme ? 'x.....x.....x...' : 'X.x...x.X.x...x.')[i]]) L.accordJoue('piano', 'piano', n.map(m => m + 12), t, sd * 3, i ? .5 : .8, { r: .1 });
        if (i % 2 === 0) { const k = [0, 2, 1, 3, 2, 1, 3, 2][i >> 1]; L.note('arpege', 'pince', n[k % n.length] + (k > 2 ? 12 : 0) + 12, t, sd, i % 4 ? .5 : .8, { r: .12 }); }
        if (calme) { if (i === 0) L.basse(r, t, sd * 14, .85, { f: 450, q: 2 }); } else if (i % 2 === 0) L.basse(r + (i % 4 === 2 ? 12 : 0), t, sd * 1.5, i % 4 ? .8 : 1, { f: 850, q: 4 });
        if (calme) { L.motif('tambourin', '....x.......x...', c, .8, 'cym'); L.motif('kSynth', 'X.......x.......', c, .7); if (b > 5) L.coup('cSynth', t, .1 + ((b - 6) * 16 + i) * .022, 'claire'); }
        else { L.motif('kElec', 'X...X...X...X...', c, .95); if (i % 4 === 0) L.pompe(t, .45, .2); L.motif('clap', '....X.......X...', c, 1, 'claire'); L.motif('cSynth', '....X..o....X.oo', c, .6, 'claire'); L.motif('ouverte', '..X...X...X...X.', c, .8, 'cym'); L.motif('tambourin', 'x.xxx.xxx.xxx.xx', c, .7, 'cym'); if (c.fin && i > 11) L.coup('tom', t, .6, 'claire', 1.8 - (i - 12) * .2); }
        if (c.lead) { const [m, d] = c.lead; L.note('lead', calme ? 'duo' : 'scies', m, t, sd * d * .9, 1, { a: .012, r: .08, vib: d > 5 ? 14 : 0 }); L.note('lead', 'duo', m - 12, t, sd * d * .9, .5, { r: .08 }); if (ref || calme) L.note('voix', 'choeur', m - 12, t, sd * d * .95, 1, { a: .05, r: .2 }); }
      },
    },

    /* Résultats : lumineux, en ré majeur, victoire tranquille */
    resultats: {
      bpm: 108, ton: 'D', ordre: 'I A B A B C', echo: 3,
      voies: { basse: { v: .24, c: 'fond' }, nappe: { v: .1, c: 'fond', rev: .5, fc: 3000 }, piano: { v: .24, c: 'fond', rev: .35 }, arpege: { v: .19, c: 'fond', rev: .3, ech: .35 }, lead: { v: .14, c: 'lead', rev: .4, ech: .3, fc: 5000 }, voix: { v: .1, c: 'lead', rev: .6 }, batt: { v: .3, c: 'batt', rev: .05 }, claire: { v: .5, c: 'batt', rev: .4 }, cym: { v: .3, c: 'batt' } },
      sections: {
        I: { ac: 'Gmaj7|A|F#m7|Bm7|Gmaj7|A|D|D' },
        A: { ac: 'Gmaj7|A|F#m7|Bm7|Gmaj7|A|D|D', lead: ['B4:4 D5:4 F#5:6 E5:2', 'E5:6 C#5:2 A4:8', 'A4:4 C#5:4 E5:6 D5:2', 'D5:6 C#5:2 B4:8', 'B4:4 D5:4 G5:6 F#5:2', 'E5:6 F#5:2 A5:8', 'F#5:12 E5:2 D5:2', 'D5:12 -:4'] },
        B: { ac: 'Bm7|G|D|A|Bm7|G|Em7|A', lead: ['F#5:3 F#5:3 E5:2 D5:4 B4:4', 'D5:3 D5:3 E5:2 B4:8', 'F#5:3 F#5:3 G5:2 A5:4 F#5:4', 'E5:12 C#5:4', 'F#5:3 F#5:3 E5:2 D5:4 F#5:4', 'G5:3 F#5:3 E5:2 D5:8', 'E5:4 F#5:4 G5:4 B5:4', 'A5:8 C#6:8'] },
        C: { ac: 'Em7|Em7|Bm7|Bm7|Gmaj7|Gmaj7|A|A', lead: ['G5:12 F#5:4', 'E5:16', 'F#5:12 E5:4', 'D5:16', 'B4:8 D5:8', 'G5:8 B5:8', 'A5:16', '-:16'] },
      },
      jouer(L, c) {
        const { i, b, t, sd, nom } = c, calme = nom === 'I' || nom === 'C', ref = nom === 'B', r = fond(c.ac, 33), n = poser(c.ac, 57);
        if (i === 0 && b === 0) { L.ouvrir(t, nom === 'I' ? 1500 : 19000, 19000, sd * 64); if (!calme) L.coup('crash', t, .6, 'cym'); }
        if (c.nouveau) L.accordJoue('nappe', 'scies', n, t, sd * 16, 1, { a: .3, r: .25 });
        if (FORCE[(calme ? 'x.......x.......' : 'X..x..x...x..x..')[i]]) L.accordJoue('piano', 'piano', n, t, sd * 3, i ? .55 : .8, { r: .1 });
        if (i % 2 === 0) { const k = [0, 1, 2, 3, 2, 1, 2, 3][i >> 1]; L.note('arpege', 'pince', n[k % n.length] + 12, t, sd, i % 4 ? .55 : .8, { r: .15 }); }
        if (FORCE[(calme ? 'X...............' : ref ? 'X.x.X.x.X.x.X.x.' : 'X..x..x.X..x..x.')[i]]) L.basse(r, t, sd * (calme ? 14 : 1.8), .95, { f: 650, q: 3 });
        if (!calme) { L.motif('kSynth', ref ? 'X...X...X...X...' : 'X.....x.X.......', c); if (ref ? i % 4 === 0 : i % 8 === 0) L.pompe(t, .5, .22); L.motif('clap', '....X.......X...', c, 1, 'claire'); L.motif('fermee', 'x.o.x.o.x.o.x.oo', c, .8, 'cym'); if (ref) L.motif('ouverte', '..x...x...x...x.', c, .8, 'cym'); if (c.fin && i > 11) L.coup('cSynth', t, .4 + (i - 12) * .12, 'claire'); }
        if (c.lead) { const [m, d] = c.lead; L.note('lead', 'duo', m, t, sd * d * .95, 1, { a: .015, r: .12, vib: d > 5 ? 12 : 0 }); if (ref || nom === 'C') L.note('voix', 'choeur', m, t, sd * d * .9, 1, { a: .06, r: .2 }); }
      },
    },
  };

  /* ---------- commandes ---------- */
  function battre(jusque) {
    if (!x) return; const t = jusque ?? x.currentTime + AVANCE;
    lecteurs = lecteurs.filter(l => { if (l.fin < x.currentTime - .4) { l.liberer(); return false; } return true; });
    for (const l of lecteurs) { if (l.S.course) l.couches(); l.programmer(t); }
  }
  // Calcule les instruments petit à petit pour que le premier changement de musique ne saccade pas
  function prechauffer() {
    if (delegue?.()) return; const L = Object.keys(FRAPPES).map(n => () => frappe(n)); for (const n in INST) for (const m of INST[n][0]) L.push(() => instrument(n, m));
    const ctx = x, un = () => { const f = L.shift(); if (!f || x !== ctx) return; if (!x || x.state === 'suspended' && document.hidden) { L.unshift(f); setTimeout(un, 500); return; } f(); setTimeout(un, leger ? 60 : 30); }; setTimeout(un, 400);
  }
  // Réverbération prête à brancher ; courte et sur une seule voie en version téléphone
  function reverbDe(duree, ...o) { const b = impulsion(leger ? Math.min(.8, duree * .5) : duree, ...o); if (!leger) return b; const m = x.createBuffer(1, b.length, b.sampleRate); m.copyToChannel(b.getChannelData(0), 0); return m; }
  const echoSalle = () => cher('salle', () => reverbDe(1.9, .55, [], .018));
  function salle() { reverb = x.createConvolver(); reverb.normalize = false; reverb.buffer = echoSalle(); const g = x.createGain(); g.gain.value = .9; reverb.connect(g); g.connect(sortie); }
  const M = {
    // Un filtre est tombé : voies et réverbération neuves vers `dst`, et le morceau reprend là où il en était
    refaire(dst) {
      const v = lecteurs[lecteurs.length - 1]; reverb.disconnect(); for (const l of lecteurs) l.liberer(); lecteurs = []; sortie = dst; salle(); if (!v || v.fin !== Infinity) return;
      const l = new Lecteur(v.nom, x.currentTime + .06), n = Math.max(0, Math.floor((v.t - l.t) / v.sd)); Object.assign(l, { plan: v.plan, enFinal: v.enFinal, sd: v.sd, elan: 0, pas: Math.max(0, v.pas - n), t: v.t - n * v.sd }); l.couches(true); l.allumer(l.t); lecteurs.push(l); if (minuterie) battre();
    },
    // Branche la musique : contexte audio, noeud de sortie. auto = false pour les rendus hors ligne.
    brancher(ctx, dst, auto = true, allege = false) {
      x = ctx; SR = ctx.sampleRate; leger = allege; sortie = dst; lecteurs = []; for (const k in memo) delete memo[k];
      salle();
      const o = x.createOscillator(); vibrato = x.createGain(); o.frequency.value = 5.6; o.connect(vibrato); o.start();
      clearInterval(minuterie); minuterie = 0; if (auto) { minuterie = setInterval(battre, 90); prechauffer(); }
    },
    // Atelier : le même code dans un worker, sans contexte audio. `faux` ne sait que créer des tampons.
    salle: echoSalle, atelier(faux, allege) { x = faux; SR = faux.sampleRate; leger = allege; for (const k in memo) delete memo[k]; }, memo, reserve,
    set delegue(f) { delegue = f; }, cles: () => [...Object.keys(FRAPPES).map(n => 'f:' + n), ...Object.keys(INST).flatMap(n => INST[n][0].map(m => `i:${n}:${m}`))],
    // Fondu enchaîné calé sur la mesure du morceau en cours
    jouer(nom) {
      if (!x) return; if (nom && !MORCEAUX[nom]) nom = null; const cour = lecteurs[lecteurs.length - 1];
      if (cour && cour.nom === nom && cour.fin === Infinity) return;
      const t = x.currentTime + .08; let d = t;
      const vif = cour && cour.fin === Infinity && cour.debut < t ? cour : null; if (vif) { d = vif.prochaineMesure(t); if (d - t > 1.9) d -= vif.sd * 8; if (d < t) d = t; }
      for (const l of lecteurs) if (l.fin === Infinity) l.debut > x.currentTime ? l.eteindre(x.currentTime, .05) : l.eteindre(nom ? d : t, nom ? 1.1 : 1.6);
      if (nom) { const l = new Lecteur(nom, d); l.allumer(d); lecteurs.push(l); if (minuterie) battre(); }
    },
    // Décompte : l'harmonie s'étouffe derrière la batterie. Au « Partez », un passage fort éclate pile sur le coup, jamais le même deux fois de suite.
    retenir() { const l = lecteurs[lecteurs.length - 1]; if (!l?.S.course || l.fin !== Infinity) return; const f = l.filtre.frequency, t = x.currentTime; f.cancelScheduledValues(t); f.setTargetAtTime(650, t, .25); f.setTargetAtTime(19000, t + 1.3, .15); },
    lancer(t = x?.currentTime) {
      const v = x && lecteurs[lecteurs.length - 1]; if (!v?.S.course || v.fin !== Infinity) return; final = false; const S = v.S, L = S.lance.split(' '), k = S.plan.findIndex(q => q.nom === L[lances % L.length] && !q.tr); lances++;
      for (const l of lecteurs) l.eteindre(t, .06); const l = new Lecteur(v.nom, t); l.pas = Math.max(0, k) * 128; l.allumer(t); lecteurs.push(l); if (minuterie) battre();
    },
    get final() { return final; }, set final(v) { final = !!v; },
    // Prochaine double croche du morceau après t : les sons de drift tombent en mesure
    grille(t) { const l = lecteurs[lecteurs.length - 1]; if (!l || l.fin !== Infinity) return t; return l.t - Math.floor((l.t - t) / l.sd + 1e-6) * l.sd; },
    programmer: battre,
    sauter(sec) { const l = lecteurs[lecteurs.length - 1]; if (l) l.pas = Math.round(sec / l.sd / 16) * 16; }, // pour les essais
    get tension() { return tension; }, set tension(v) { tension = borne(+v || 0); },
    get nom() { const l = lecteurs[lecteurs.length - 1]; return l && l.fin === Infinity ? l.nom : null; },
    // Tonique du morceau en cours (0 = do) : les jingles de Son s'accordent dessus
    get tonique() { const l = M.nom && MORCEAUX[M.nom]; return l ? DEGRE[l.ton] : 9; }, get majeur() { return ['resultats', 'garage', 'victoire'].includes(M.nom); },
    noms: Object.keys(MORCEAUX), infos: n => { const S = MORCEAUX[n]; if (!S.pret) preparer(S); return { mesures: S.total, duree: S.total * 240 / S.bpm, bpm: S.bpm, ordre: S.ordre }; },
    voies: n => MORCEAUX[n].voies, partition: n => { M.infos(n); return MORCEAUX[n].plan; },
    outils: { get sr() { return SR; }, alleger, reverbDe, hz, borne, monter, hasard, filtre, scie, carre, tampon, calcul, finir, partiels, impulsion, fondreBoucle, instrument, frappe, cher, saturer },
  };
  return M;
})();
