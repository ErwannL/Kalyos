/* Équipe : l'entraînement des IA continue sur les autres coeurs du processeur.
   Ce fichier joue deux rôles. Dans la page, il ouvre un à trois Web Workers et reçoit leurs champions. Dans un worker, il fait tourner
   un Sim.Trainer indépendant sur le circuit chargé. Chaque équipe a sa population : elles explorent des pistes différentes et s'échangent
   leurs meilleurs pilotes. Si les workers sont interdits ici, rien ne casse : la page continue seule, comme avant. */

/* ---------- dans le worker ---------- */
if (typeof document === 'undefined' && typeof importScripts === 'function') {
  let T = null, jeton = 0, pause = false, envoye = -1e9, dernier = 0, simUrl = '';
  const TRANCHE = 45, REPOS = 4;                      // ms de calcul, puis ms laissées pour lire les messages
  const envoyer = force => {
    if (!T || !T.champ || T.champFit <= envoye + (force ? 0 : 1e-9)) return; envoye = T.champFit; const r = T.record;
    postMessage({ k: 'champ', jeton, gen: T.gen, fit: T.champFit, w: T.champ, hor: T.hor, rap: T.rap, time: r && r.w === T.champ ? r.time : 0 });
  };
  const tour = () => {
    if (T && !pause) {
      const fin = performance.now() + TRANCHE, g = T.gen; let k = 0; do T.step(); while (++k % 8 || performance.now() < fin);
      const t = performance.now(); if (T.gen !== g && (t - dernier > 250 || T.record && T.champFit > envoye + 5)) { dernier = t; envoyer(); postMessage({ k: 'gen', jeton, gen: T.gen }); }
    }
    setTimeout(tour, pause || !T ? 60 : REPOS);
  };
  onmessage = ({ data: m }) => {
    if (m.k === 'debut') { if (typeof Sim === 'undefined') { simUrl = m.sim; importScripts(simUrl); } postMessage({ k: 'pret' }); tour(); }
    else if (m.k === 'circuit') { // nouveau circuit : une population neuve, avec les champions connus comme point de départ
      if (T) Sim.forget(T.track.id); jeton = m.jeton; envoye = m.fit ?? -1e9; if (m.piste) Sim.PISTES[m.id] = m.piste; /* dessinée par un joueur */ const t = Sim.makeTrack(m.id), ok = w => w && w.length === (m.uni ? Sim.NWA : t.nw), L = m.bases.filter(ok);
      T = new Sim.Trainer(t, { uni: m.uni, bases: L, ...(ok(m.champ) ? { champ: m.champ, champFit: m.fit, gen: m.gen, hor: m.hor, rap: m.rap, records: m.time ? [{ gen: m.gen, time: m.time, w: m.champ }] : [] } : {}) });
      if (ok(m.champ)) for (let i = 0; i < 20; i++) { const w = m.champ.slice(), s = .01 * 20 ** Math.random(); if (i) for (let k = 0; k < w.length; k++) if (Math.random() < .4) w[k] += (Math.random() + Math.random() - 1) * s; T.pop[T.n - 1 - i] = w; }
    } else if (m.k === 'pause') pause = m.v;
    else if (m.k === 'graine' && T && m.jeton === jeton) { Equipe.greffer(T, m); envoye = Math.max(envoye, T.champFit); }
    else if (m.k === 'stop') { T = null; close(); }
  };
}

/* ---------- commun : ranger un champion venu d'ailleurs dans un entraîneur ---------- */
const Equipe = (() => {
  /* `m` : { w, fit, gen, time, hor, rap }. Le champion entre toujours dans la génération suivante (Trainer.next le garde en tête),
     et dans les records s'il a fini plus vite que tout le monde. Rend vrai s'il apporte quelque chose. */
  function greffer(T, m) {
    if (!m.w || m.w.length !== T.nw || !(m.fit > T.champFit)) return false; const saut = m.fit - T.champFit;
    T.champ = m.w; T.champFit = m.fit; if (m.hor) T.hor = Math.max(T.hor, m.hor);
    if (m.time && (!T.record || m.time < T.record.time)) { T.records.push({ gen: m.gen, time: m.time, w: m.w }); if (m.rap) T.rap = m.rap; if (T.records.length > 40) T.records.splice(1 + Math.floor(T.records.length / 2), 1); }
    if (T.v2) T.invite = { w: m.w, fit: m.fit, rap: m.rap }; // la lignée en cours finit d'explorer, puis l'adopte s'il est nettement meilleur (Trainer.relayer)
    else if (saut > 3) T.es = null;                   // le réglage fin repart autour du nouveau champion
    return true;
  }
  if (typeof document === 'undefined') return { greffer };

  /* ---------- dans la page ---------- */
  const ici = document.currentScript?.src || 'equipe.js', url = n => new URL(n, ici).href, sim = document.querySelector('script[src$="sim.js"]')?.src || url('sim.js');
  let W = [], jeton = 0, T = null, enPause = false, voulu = true, gens = 0, apports = 0, essai = null, graineA = 0; const gen = new Map();
  // Un coeur pour le jeu, un pour le navigateur, le reste pour les IA ; au plus un sur téléphone, pour la chaleur et la batterie
  function combien() {
    const n = navigator.hardwareConcurrency || 2, tel = matchMedia('(pointer:coarse)').matches; if (typeof Worker === 'undefined') return 0;
    return tel ? (n >= 6 ? 1 : 0) : n >= 8 ? 3 : n >= 4 ? 2 : n >= 3 ? 1 : 0;
  }
  // Ouvre un worker et attend sa réponse ; rend null s'il est refusé
  const ouvrir = source => new Promise(ok => {
    let w, fini = false; const rendre = v => { if (fini) return; fini = true; clearTimeout(t); if (!v) try { w?.terminate(); } catch { /* déjà fermé */ } ok(v); }, t = setTimeout(() => rendre(null), 6000);
    try { w = new Worker(source); w.onerror = e => { e.preventDefault?.(); rendre(null); }; w.onmessage = e => { if (e.data.k === 'pret') rendre(w); }; w.postMessage({ k: 'debut', sim }); } catch { rendre(null); }
  });
  // Trois façons, de la plus simple à la plus tolérante : le fichier du site, un petit script qui le charge, ou tout le code recopié
  async function trouver() {
    const bout = L => URL.createObjectURL(new Blob(L, { type: 'text/javascript' }));
    let w = await ouvrir(ici); if (w) return [w, ici]; let u = bout([`importScripts(${JSON.stringify(ici)})`]); w = await ouvrir(u); if (w) return [w, u];
    try { const L = await Promise.all([sim, ici].map(a => fetch(a).then(r => { if (!r.ok) throw 0; return r.text(); }))); u = bout([L[0], '\n', L[1]]); w = await ouvrir(u); if (w) return [w, u]; } catch { /* lecture refusée */ } return null;
  }
  async function demarrer() {
    if (essai) return essai; return essai = (async () => {
      const n = combien(); if (!n) return; const a = await trouver(); if (!a) return; const L = [a[0]]; for (let i = 1; i < n; i++) { const w = await ouvrir(a[1]); if (w) L.push(w); }
      if (!voulu) { for (const w of L) w.terminate(); essai = null; return; } W = L; for (const w of W) { w.onmessage = e => recevoir(w, e.data); w.onerror = e => { e.preventDefault?.(); W = W.filter(x => x !== w); w.terminate(); }; if (enPause) w.postMessage({ k: 'pause', v: true }); } if (T) charger();
    })();
  }
  const etat = () => ({ champ: T.champ, fit: T.champ ? T.champFit : undefined, gen: T.gen, hor: T.hor, rap: T.rap, time: T.record && T.record.w === T.champ ? T.record.time : 0 });
  let bases = [];
  function charger() { gen.clear(); for (const w of W) w.postMessage({ k: 'circuit', id: T.track.id, piste: Sim.PISTES?.[T.track.id], uni: T.uni, jeton, bases, ...etat() }); }
  function recevoir(w, m) {
    if (!T || m.jeton !== jeton) return; if (m.k === 'gen') { gen.set(w, m.gen); gens = [...gen.values()].reduce((a, b) => a + b, 0); return; }
    if (m.k !== 'champ' || !greffer(T, m)) return; apports++; const now = performance.now();
    if (now - graineA > 4000) { graineA = now; for (const x of W) if (x !== w) x.postMessage({ k: 'graine', jeton, ...etat() }); } // les autres équipes en profitent, pas trop souvent pour garder des idées différentes
  }
  return {
    greffer, demarrer,
    // Nouveau circuit, ou apprentissage remis à zéro
    suivre(t, b = []) { T = t; bases = b; jeton++; gens = apports = 0; gen.clear(); if (W.length) charger(); else if (voulu) demarrer(); },
    // `v` faux : ferme tout (réglage du joueur)
    activer(v) { if (voulu === v) return; voulu = v; if (!v) { for (const w of W) w.terminate(); W = []; essai = null; } else if (T) demarrer(); },
    pause(v) { if (enPause === v) return; enPause = v; for (const w of W) w.postMessage({ k: 'pause', v }); },
    get nombre() { return enPause ? 0 : W.length; }, get total() { return W.length; }, get gens() { return gens; }, get apports() { return apports; }, get possible() { return combien() > 0; }, get enPause() { return enPause; },
  };
})();
if (typeof module !== 'undefined') module.exports = Equipe;
