/* Pistes dessinées par les joueurs : format, code à partager, règles à respecter, rangement.
   Aucun affichage ici (voir editeur.js). Le même fichier sert dans la page et sur le serveur ; il demande sim.js avant lui.

   Un « plan » est ce que l'éditeur modifie :
     { nom, monde (0 à 4, voir MONDES), tours, ouvert (départ et arrivée séparés), points (drift au score), large, pts: [[x, y, z]], poses: [[type, s, off, travers]], etages, croix: [[x, y, inverse, tunnel]] }
     x et y en pas de PAS mètres, z en pas de HAUT mètres (mondes en relief, ou piste à étages), s en mètres depuis le départ, off en pas de COTE mètre (+ : à gauche).
     etages : la route se croise, monte au-dessus d'un monde plat ou a un méga saut. Ces pistes s'écrivent en version 2 ; les autres gardent la version 1, donc leur code et leurs temps.
     croix : ce que le joueur a changé à un croisement, retrouvé par sa place (inverse : l'autre route passe dessus ; tunnel).
   Une « donnée » est ce plan en texte court (coder / lire). L'identifiant d'une piste (« u » et dix signes) est calculé sur sa donnée :
   un identifiant désigne donc toujours exactement la même route, et les temps faits dessus restent justes. Une piste publiée ne change plus ; la modifier en crée une autre. */
const Pistes = (() => {
  const S = typeof Sim !== 'undefined' ? Sim : require('./sim.js');
  const PAS = 2, HAUT = 4, COTE = .25, VERSION = 1, VERSION2 = 2;
  const MAX = { pts: 90, poses: 40, tas: 10, sauts: 8, coord: 750, haut: 60, off: 40, long: 4000, mega: 2, croix: 24, total: 9000, nom: 24, donnee: 1000 }, COURT = 350;
  // Ordre à ne jamais changer : il est écrit dans les codes déjà partagés
  const MONDES = [
    { id: 'stade', o: {}, large: [7.5, 9] },
    { id: 'tokyo', o: { theme: 'tokyo', drift: true }, large: [7.5, 9] },
    { id: 'touge', o: { theme: 'touge', drift: true, ks: 1.7 }, large: [6, 8.5], relief: 1 },
    { id: 'canyon', o: { theme: 'canyon', drift: true, ks: 2.2 }, large: [7, 9], relief: 1 },
    { id: 'boue', o: { theme: 'boue', drift: true, ks: 1.7 }, large: [7.5, 9], relief: 1 },
  ];
  // Pièces à poser. Même règle : on ajoute à la fin, on ne déplace rien
  const TYPES = [
    { k: 'turbo', nom: 'Accélérateur', genre: 'turbo', mondes: ['stade'], demi: 2.6, long: 9 },
    { k: 'saut', nom: 'Tremplin', genre: 'saut', centre: 1 },
    { k: 'demi', nom: 'Demi-tremplin', genre: 'saut' },
    { k: 'epave', nom: 'Saut d\'obstacles', genre: 'saut', centre: 1 },
    { k: 'bosses', nom: 'Bosses', genre: 'bosses', centre: 1, long: 40 },
    { k: 'boue', nom: 'Boue', genre: 'zone', long: 26 },
    { k: 'gue', nom: 'Gué', genre: 'zone', centre: 1, long: 14 },
    { k: 'baril', nom: 'Baril', genre: 'objet' }, { k: 'rocher', nom: 'Rocher', genre: 'objet' }, { k: 'voiture', nom: 'Voiture', genre: 'objet' }, { k: 'bus', nom: 'Bus', genre: 'objet' }, { k: 'conteneur', nom: 'Conteneur', genre: 'objet' },
    { k: 'tronc', nom: 'Tronc', genre: 'objet' }, { k: 'caisse', nom: 'Caisse', genre: 'objet' }, { k: 'beton', nom: 'Bloc de béton', genre: 'objet' }, { k: 'pneus', nom: 'Pile de pneus', genre: 'objet' }, { k: 'arbre', nom: 'Arbre', genre: 'objet' },
    { k: 'feuilles', nom: 'Tas de feuilles', genre: 'tas' }, { k: 'bonhomme', nom: 'Bonhomme', genre: 'tas' }, { k: 'gomme', nom: 'Tas de pneus', genre: 'tas' },
    { k: 'mega', nom: 'Méga saut', genre: 'saut', centre: 1 },
  ];
  const TAS = { feuilles: 'feuilles', bonhomme: 'bonhomme', gomme: 'pneus' };
  const permis = (type, monde) => !!TYPES[type] && (!TYPES[type].mondes || TYPES[type].mondes.includes(MONDES[monde].id));
  const largeur = p => MONDES[p.monde].large[p.large ? 1 : 0], relief = p => !!MONDES[p.monde].relief, monte = p => relief(p) || !!p.etages; // monte : l'altitude des points compte
  const entier = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

  /* ---------- texte court ---------- */
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const versTexte = o => { let s = ''; for (let i = 0; i < o.length; i += 3) { const n = o[i] << 16 | (o[i + 1] || 0) << 8 | (o[i + 2] || 0), k = Math.min(3, o.length - i) + 1; for (let j = 0; j < k; j++) s += ALPHA[n >> 18 - 6 * j & 63]; } return s; };
  const versOctets = s => { const o = []; for (let i = 0; i < s.length; i += 4) { const k = Math.min(4, s.length - i); let n = 0; for (let j = 0; j < 4; j++) { const v = j < k ? ALPHA.indexOf(s[i + j]) : 0; if (v < 0) return null; n = n << 6 | v; } if (k === 1) return null; for (let j = 0; j < k - 1; j++) o.push(n >> 16 - 8 * j & 255); } return o; };
  // Nom affiché partout : ni balise, ni caractère invisible
  const nomPropre = s => String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').replace(/[<>&"`\\]/g, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim().slice(0, MAX.nom).replace(/[\ud800-\udbff]$/, '').trim() || 'Ma piste';
  const utf8 = s => [...new TextEncoder().encode(s)];

  function propre(p) { // range un plan dans les bornes du format
    const b = (v, a, c) => Math.max(a, Math.min(c, Math.round(+v || 0))), e = !!p.etages || !!(p.croix || []).length || (p.poses || []).some(q => TYPES[q[0]]?.k === 'mega'), r = MONDES[b(p.monde, 0, 4)].relief || e;
    return { nom: nomPropre(p.nom), monde: b(p.monde, 0, 4), tours: p.ouvert ? 1 : b(p.tours || 1, 1, 5), ouvert: !!p.ouvert, points: !!p.points && !!MONDES[b(p.monde, 0, 4)].o.drift, large: !!p.large,
      pts: p.pts.slice(0, MAX.pts).map(q => [b(q[0], -MAX.coord, MAX.coord), b(q[1], -MAX.coord, MAX.coord), r ? b(q[2], 0, MAX.haut) : 0]),
      poses: (p.poses || []).filter(q => permis(q[0], b(p.monde, 0, 4))).map(q => [q[0], b(q[1], 0, 16383), TYPES[q[0]].centre ? 0 : b(q[2], -MAX.off, MAX.off), TYPES[q[0]].genre === 'objet' && q[3] ? 1 : 0]).sort((a, c) => a[1] - c[1] || a[0] - c[0] || a[2] - c[2] || a[3] - c[3]).slice(0, MAX.poses),
      ...(e ? { etages: true, croix: (p.croix || []).filter(q => q[2] || q[3]).slice(0, MAX.croix).map(q => [b(q[0], -MAX.coord, MAX.coord), b(q[1], -MAX.coord, MAX.coord), q[2] ? 1 : 0, q[3] ? 1 : 0]).sort((a, c) => a[0] - c[0] || a[1] - c[1]) } : {}) };
  }
  function coder(plan) {
    const p = propre(plan), o = [], v = n => { while (n > 127) { o.push(n & 127 | 128); n >>= 7; } o.push(n); }, z = n => v(n < 0 ? -2 * n - 1 : 2 * n);
    o.push(p.etages ? VERSION2 : VERSION, p.monde | (p.ouvert ? 8 : 0) | (p.points ? 16 : 0) | (p.large ? 32 : 0), p.tours); const nom = utf8(p.nom); o.push(nom.length, ...nom); v(p.pts.length);
    let x = 0, y = 0, h = 0; for (const q of p.pts) { z(q[0] - x); z(q[1] - y); [x, y] = q; if (monte(p)) { z(q[2] - h); h = q[2]; } }
    v(p.poses.length); let s = 0; for (const q of p.poses) { o.push(q[0] | (q[3] ? 128 : 0)); v(q[1] - s); s = q[1]; if (!TYPES[q[0]].centre) z(q[2]); }
    if (p.etages) { v(p.croix.length); for (const q of p.croix) { z(q[0]); z(q[1]); o.push(q[2] | q[3] << 1); } } return versTexte(o);
  }
  // Texte vers plan ; null au moindre défaut (ce texte vient souvent de quelqu'un d'autre)
  function lire(d) {
    if (typeof d !== 'string' || d.length < 8 || d.length > MAX.donnee) return null; const o = versOctets(d); if (!o || o[0] !== VERSION && o[0] !== VERSION2) return null; let i = 1, faux = false;
    const oct = () => i < o.length ? o[i++] : (faux = true, 0), v = () => { let n = 0, k = 0, b; do { b = oct(); n |= (b & 127) << k; k += 7; } while (b & 128 && k < 21); return n; }, z = () => { const n = v(); return n & 1 ? -(n + 1) / 2 : n / 2; };
    const f = oct(), p = { monde: f & 7, ouvert: !!(f & 8), points: !!(f & 16), large: !!(f & 32), tours: oct(), pts: [], poses: [], ...(o[0] === VERSION2 ? { etages: true, croix: [] } : {}) }; if (p.monde > 4) return null;
    const L = oct(), n = o.slice(i, i += L); try { p.nom = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(n)); } catch { return null; }
    let k = v(), x = 0, y = 0, h = 0; if (k > MAX.pts) return null; while (k-- && !faux) { x += z(); y += z(); if (monte(p)) h += z(); p.pts.push([x, y, h]); }
    k = v(); if (k > MAX.poses) return null; let s = 0; while (k-- && !faux) { const t = oct(), type = t & 127; if (!TYPES[type]) return null; s += v(); p.poses.push([type, s, TYPES[type].centre ? 0 : z(), t >> 7]); }
    if (p.etages) { k = v(); if (k > MAX.croix) return null; while (k-- && !faux) { const x = z(), y = z(), t = oct(); p.croix.push([x, y, t & 1, t >> 1 & 1]); } }
    return faux || i !== o.length || coder(p) !== d ? null : p; // une seule écriture possible pour un même plan
  }
  const SIGNES = '0123456789abcdefghjkmnpqrstvwxyz'; // ni i, l, o, u
  function idDe(d) {
    let a = 0xdeadbeef, b = 0x41c6ce57, c = 0x9e3779b9; for (let i = 0; i < d.length; i++) { const k = d.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); c = Math.imul(c ^ k ^ a >>> 13, 3266489917); }
    const fin = (u, w) => { u = Math.imul(u ^ u >>> 16, 2246822507) ^ Math.imul(w ^ w >>> 13, 3266489909); return (u ^ u >>> 16) >>> 0; }, m = [fin(a, b), fin(b, c), fin(c, a)]; let s = 'u'; for (let i = 0; i < 10; i++) s += SIGNES[m[i % 3] >>> 5 * (i / 3 | 0) & 31]; return s;
  }
  const est = id => typeof id === 'string' && /^u[0-9a-hjkmnp-tv-z]{10}$/.test(id);

  /* ---------- du plan au circuit de sim.js ---------- */
  // Points de contrôle en mètres. Départ et arrivée séparés : on prolonge les deux bouts tout droit et on referme très loin ; sim.js coupe ce qui dépasse
  function controle(p) {
    const P = p.pts.map(q => [q[0] * PAS, q[1] * PAS]), Z = p.pts.map(q => (relief(p) ? 10 : 0) + q[2] * HAUT); if (!p.ouvert) return { P, Z, fin: 0 };
    const n = P.length, dir = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l]; }, d = dir(P[n - 2], P[n - 1]), e = dir(P[1], P[0]), va = (q, u, l) => [q[0] + u[0] * l, q[1] + u[1] * l];
    const apres = [60, 130, 200, 280].map(l => va(P[n - 1], d, l)), avant = [280, 160, 60].map(l => va(P[0], e, l)), bas = Math.min(...[...P, ...apres, ...avant].map(q => q[1])) - 500;
    return { P: [...P, ...apres, [apres[3][0], bas], [avant[0][0], bas], ...avant], Z: [...Z, ...apres.map(() => Z[n - 1]), Z[n - 1], Z[0], ...avant.map(() => Z[0])], fin: n - 1 };
  }
  function def(p) {
    const M = MONDES[p.monde], c = controle(p), t = p.poses.map(q => ({ ...TYPES[q[0]], i: q[1], off: q[2] * COTE, travers: q[3] })), tas = t.filter(q => q.genre === 'tas'), autres = t.filter(q => !['tas', 'turbo'].includes(q.genre));
    const pose = autres.map(q => q.k === 'mega' ? { k: 'mega', i: q.i } : q.genre === 'saut' ? { k: 'saut', i: q.i, demi: q.k === 'demi', off: Math.sign(q.off || 1) * largeur(p) * .5, epave: q.k === 'epave' ? { stade: 'pneus', boue: 'tronc', touge: 'tronc' }[M.id] || 'voiture' : null } : q.genre === 'zone' ? { k: 'zone', i: q.i, type: q.k === 'gue' ? 'eau' : 'boue', len: q.long, off: q.off, w: largeur(p) * .45 } : { k: q.k, i: q.i, off: q.off, travers: q.travers });
    return { ...M.o, name: p.nom, pts: c.P, hw: largeur(p), laps: p.tours, ...(p.points ? { points: true } : {}), ...(p.ouvert ? { fin: c.fin } : {}), ...(monte(p) ? { zp: c.Z } : {}), ...(p.etages ? { croix: p.croix.map(q => [q[0] * PAS, q[1] * PAS, q[2], q[3]]) } : {}), pads: t.filter(q => q.k === 'turbo').map(q => ({ i: q.i, off: q.off })), ...(pose.length ? { pose } : {}), ...(tas.length ? { tas: tas.map(q => [TAS[q.k], q.i, q.off]) } : {}) };
  }
  // La route seule, comme sim.js la construira, sans la physique : assez rapide pour suivre le doigt
  // fil : suivre les points un par un même si la route se croise, sans calculer les hauteurs
  function tracer(p, fil) {
    const c = controle(p), P = S.axe(c.P), NB = P.length, A = () => new Float64Array(NB); let X = A(), Y = A(), TX = A(), TY = A(), K = A(), fin = 0, coupe = -1; P.forEach((q, i) => { X[i] = q[0]; Y[i] = q[1]; });
    for (let i = 0; i < NB; i++) { const a = (i + NB - 1) % NB, b = (i + 1) % NB, x = X[b] - X[a], y = Y[b] - Y[a], l = Math.sqrt(x * x + y * y) || 1; TX[i] = x / l; TY[i] = y / l; }
    for (let i = 0; i < NB; i++) { const a = (i + NB - 4) % NB, b = (i + 4) % NB; K[i] = Math.atan2(TX[a] * TY[b] - TY[a] * TX[b], TX[a] * TX[b] + TY[a] * TY[b]) / 8; }
    let B = p.etages && !fil ? S.hauteurs(P, X, Y, c.P, c.Z) : null;
    if (p.ouvert) { let bd = 1e9; const [fx, fy] = c.P[c.fin]; for (let i = 0; i < NB; i++) { const d = (X[i] - fx) ** 2 + (Y[i] - fy) ** 2; if (d < bd) { bd = d; fin = i; } } const cut = a => { const r = new Float64Array(fin + S.APRES + S.AVANT); r.set(a.subarray(0, fin + S.APRES)); r.set(a.subarray(Math.max(0, NB - S.AVANT)), fin + S.APRES); return r; }; [X, Y, TX, TY, K] = [X, Y, TX, TY, K].map(cut); if (B) B = cut(B); coupe = fin + S.APRES - 1; }
    const N = X.length, f = p.ouvert ? fin : N, ou = []; let k = 0; // ou : mètre de chaque point de contrôle
    for (let j = 0; j < p.pts.length; j++) { let bi = k, bd = 1e18; const m = (p.etages || fil) && j ? k + 40 + Math.hypot(c.P[j][0] - c.P[j - 1][0], c.P[j][1] - c.P[j - 1][1]) * 1.6 : 1e9; for (let i = k; i < Math.min(m, p.ouvert ? fin + 1 : N); i++) { const d = (X[i] - c.P[j][0]) ** 2 + (Y[i] - c.P[j][1]) ** 2; if (d < bd) { bd = d; bi = i; } } if (!j) bi = 0; ou.push(bi); k = Math.min(bi + 1, N - 1); }
    const T = { N, X, Y, TX, TY, K, fin: f, coupe, ou, hw: largeur(p) }; if (p.etages && !fil) etager(p, T, B); return T;
  }

  // Hauteurs d'une piste à étages, calculées comme dans sim.js : T.Z la route, T.sol le terrain, T.croix les croisements
  function etager(p, T, B) { T.base = B; const e = S.etager(T.X, T.Y, T.N, T.coupe, T.hw, B, p.croix.map(q => [q[0] * PAS, q[1] * PAS, q[2], q[3]])); T.Z = e.Z; T.croix = e.L; T.sol = relief(p) ? e.sol : null; }
  /* Décide si le plan a des étages : la route se croise ou se frôle, monte au-dessus d'un monde plat, ou a un méga saut. Change le plan, renvoie son tracé.
     Sinon la piste garde la version 1, donc son code et ses temps. La marge d'un demi-mètre laisse les pistes déjà publiées telles quelles. */
  function regler(p) {
    let T = tracer(p, !p.etages); const L = T.croix || (T.N > MAX.long * 2 ? [] : S.croisements(T.X, T.Y, T.N, T.coupe, T.hw)), e = L.some(c => c.d < T.hw * 2 + 5.5) || !relief(p) && p.pts.some(q => q[2]) || p.poses.some(q => TYPES[q[0]].k === 'mega');
    if (e && !p.etages) { p.etages = true; p.croix ||= []; T = tracer(p); } else if (!e) { delete p.etages; delete p.croix; T = tracer(p); } return T;
  }

  /* ---------- règles ----------
     Renvoie la liste des défauts, le plus gênant d'abord : { t: texte, a, b (mètres), pose (numéro), pts (numéros de points) } */
  function verifier(p, T) {
    const L = [], n = p.pts.length, dit = (t, o = {}) => { L.push({ t, ...o }); }; if (n < (p.ouvert ? 2 : 4)) { dit(p.ouvert ? 'Il faut au moins deux points.' : 'Il faut au moins quatre points.'); return L; }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (p.ouvert && !j) break; if (Math.abs(p.pts[i][0] - p.pts[j][0]) + Math.abs(p.pts[i][1] - p.pts[j][1]) < 6) dit('Deux points sont trop proches.', { pts: [i, j] }); } if (L.length) return L;
    if (!T && p.etages) { const u = tracer(p, true); if (u.N > MAX.long + 260) { dit(`Trop longue : ${(u.fin / 1000).toFixed(1).replace('.', ',')} km, 4 au plus.`, { global: 1 }); return L; } } // avant les hauteurs : sur une route de 200 km repliée sur elle-même, leur calcul ne finit pas
    T ||= tracer(p); const { N, X, Y, K, fin, coupe, hw } = T, drift = !!MONDES[p.monde].o.drift, suite = (nul, texte, trou = 6) => { let a = -1, z = -1; for (let i = 0; i <= N; i++) { if (i < N && nul(i)) { if (a < 0) a = i; z = i; } else if (a >= 0 && (i === N || i - z > trou)) { dit(texte, { a, b: z }); a = -1; } } };
    if (fin < COURT) dit(`Trop courte : ${Math.round(fin)} m, il en faut ${COURT}.`, { global: 1 }); if (N > MAX.long + 260) { dit(`Trop longue : ${(fin / 1000).toFixed(1).replace('.', ',')} km, 4 au plus.`, { global: 1 }); return L; } if (fin * p.tours > MAX.total) dit('Trop de tours pour cette longueur : 9 km en tout au plus.', { global: 1 });
    const km = 1 / (hw + (drift ? 2.8 : 5.5)); suite(i => Math.abs(K[i]) > km, 'Virage trop serré.');
    if (T.croix) { // piste à étages : la route peut se croiser si chaque passage a sa hauteur
      const zone = c => ({ a: c.haut - 20, b: c.haut + 20, a2: c.bas - 20, b2: c.bas + 20 });
      const libre = T.croix.some(c => c.d < hw); // un vrai croisement ailleurs : le joueur veut des ponts, deux routes voisines s'étagent aussi
      for (const c of T.croix) if (!libre && c.d > hw && Math.abs(T.base[c.a] - T.base[c.b]) < 5) dit('La route passe trop près d\'elle-même : écarte-la, ou fais-la vraiment se croiser.', zone(c)); else if (c.vide < 6.4) dit('Pas assez de hauteur pour passer dessus : allonge la route entre les deux passages.', zone(c));
      let l = 0; for (let j = -20; j < 60; j++) { const i = (j + N) % N; l = Math.max(l, T.Z[i] - (T.sol ? T.sol[i] : 0)); } if (l > .6) dit('Le départ doit rester au sol : éloigne le pont, ou descends le premier point.', { a: 0, b: 60 });
      const saut = i => p.poses.some(q => TYPES[q[0]].k === 'mega' && i > q[1] - 5 && i < q[1] + 230); suite(i => { const g = i + 1 < N && i !== coupe ? Math.abs(T.Z[i + 1] - T.Z[i]) : 0; return g > (saut(i) ? .62 : .19); }, 'Pente trop raide.');
    } else { // deux bouts de route trop proches : une case tous les `d` mètres, on ne compare que les voisins
      const d = hw * 2 + 6, G = new Map(), cle = (a, b) => a * 4096 + b, mal = new Uint8Array(N); for (let i = 0; i < N; i += 2) { const k = cle(Math.floor(X[i] / d), Math.floor(Y[i] / d)); G.has(k) ? G.get(k).push(i) : G.set(k, [i]); }
      for (let i = 0; i < N; i += 2) { const a = Math.floor(X[i] / d), b = Math.floor(Y[i] / d); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of G.get(cle(a + u, b + v)) || []) { if (j <= i + 44) continue; if (p.ouvert ? j > coupe && i <= coupe && N - j + i < 45 : N - j + i < 45) continue; if ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2 < d * d) mal[i] = mal[j] = 1; } }
      suite(i => mal[i], p.ouvert ? 'La route passe trop près d\'elle-même (compte 190 m tout droit après l\'arrivée).' : 'La route se croise ou passe trop près d\'elle-même.', 30);
    }
    { let a = 1e9, b = 0; for (let j = -24; j < 40; j++) { const i = (j + N) % N; if (Math.abs(K[i]) > .012) { a = Math.min(a, j); b = Math.max(b, j); } } if (a < 1e9) dit('Le départ doit être en ligne droite.', { a: Math.max(0, a), b: Math.max(b, 1) }); }
    if (relief(p) && !p.etages) for (let j = 0; j < n; j++) { const q = (j + 1) % n; if (p.ouvert && !q) break; const l = (q ? T.ou[q] : N) - T.ou[j], h = Math.abs(p.pts[q][2] - p.pts[j][2]) * HAUT; if (h > l * .16 + 1) dit('Pente trop raide.', { a: T.ou[j], b: q ? T.ou[q] : N - 1, pente: [j, q] }); }
    poser(p, T, dit); return L;
  }
  // Pièces : de la place pour passer, pour prendre son élan et pour retomber
  function poser(p, T, dit) {
    const { hw, K, fin } = T, M = MONDES[p.monde].id, Q = p.poses.map((q, n) => { const t = TYPES[q[0]], o = S.OBJETS[t.k], tas = S.TAS?.[TAS[t.k]], demi = t.genre === 'objet' ? (q[3] ? o[0] : o[1]) / 2 : t.genre === 'tas' ? tas.r : t.genre === 'turbo' ? t.demi : t.k === 'boue' ? hw * .45 : hw; return { n, t, s: q[1], off: q[2] * COTE, demi, long: t.k === 'mega' ? S.MEGA.len : t.genre === 'saut' ? (M === 'boue' ? 10 : 15) : t.genre === 'objet' ? (q[3] ? o[1] : o[0]) / 2 + 1 : t.long || 2 }; });
    if (Q.filter(q => q.t.genre === 'tas').length > MAX.tas) dit(`${MAX.tas} tas au plus.`, { global: 1 }); if (Q.filter(q => q.t.genre === 'saut').length > MAX.sauts) dit(`${MAX.sauts} tremplins au plus.`, { global: 1 });
    if (Q.filter(q => q.t.k === 'mega').length > MAX.mega) dit(`${MAX.mega} mégas sauts au plus.`, { global: 1 });
    const volDe = q => q.t.k === 'mega' ? 190 : M === 'boue' ? 62 : M === 'stade' ? 92 : 82, solide = q => q.t.genre === 'objet' || q.t.genre === 'tas';
    const enLair = i => T.croix && T.Z[i] - (T.sol ? T.sol[i] : 0) > .3, croisee = i => T.croix && T.croix.some(c => i > c.a0 - 12 && i < c.a1 + 12 || i > c.b0 - 12 && i < c.b1 + 12);
    for (const q of Q) {
      const mal = t => dit(t, { pose: q.n }), vol = volDe(q), bout = q.s + (q.t.genre === 'saut' ? vol : q.long); if (q.s < 60 || bout > fin - 25) { mal(q.s < 60 ? 'Trop près du départ.' : 'Trop près de l\'arrivée.'); continue; }
      if (!q.t.centre && q.t.k !== 'demi' && Math.abs(q.off) + q.demi > hw + (q.t.k === 'boue' ? hw * .45 : .4)) { mal('Cette pièce dépasse de la route.'); continue; }
      if (q.t.genre === 'saut' || q.t.genre === 'bosses') { let k = 0; for (let i = q.s - 10; i < bout; i++) k = Math.max(k, Math.abs(K[i])); if (k > (q.t.k === 'mega' ? .0095 : q.t.genre === 'saut' ? .0075 : .012)) { mal(q.t.genre === 'saut' ? `Un ${q.t.k === 'mega' ? 'méga saut' : 'tremplin'} demande ${vol} m de ligne droite.` : 'Des bosses demandent une ligne droite.'); continue; } }
      const gene = Q.find(o => o !== q && (q.t.genre === 'saut' ? o.s + o.long > q.s - 14 && o.s < bout : q.t.genre !== 'objet' && q.t.genre !== 'tas' && !solide(o) && o.t.genre !== 'saut' && o.n > q.n && o.s < q.s + q.long + 6 && o.s + o.long + 6 > q.s)); if (gene) { mal(q.t.genre === 'saut' ? 'Laisse la place de retomber après le tremplin.' : 'Deux pièces se chevauchent.'); continue; }
      if (T.croix && (q.t.genre === 'tas' || q.t.genre === 'zone') && [0, q.long >> 1, q.long].some(k => enLair(Math.min(fin - 1, q.s + k)) || croisee(q.s + k))) { mal('Cette pièce se pose au sol, pas sur un pont ni dessous.'); continue; }
      if (q.t.genre === 'objet') { if (Math.abs(K[q.s]) > .035) { mal('Pas d\'obstacle au milieu d\'un virage serré.'); continue; } if (Q.some(o => o.t.genre === 'bosses' && q.s > o.s - 12 && q.s < o.s + 52)) { mal('Trop près des bosses.'); continue; } }
      if (solide(q) && Q.some(o => o.n > q.n && solide(o) && Math.abs(o.s - q.s) < o.long + q.long - 1.5 && Math.abs(o.off - q.off) < o.demi + q.demi)) { mal('Deux pièces se chevauchent.'); continue; }
      if (solide(q)) { // plus large passage libre à cette hauteur de la route
        const R = Q.filter(o => solide(o) && Math.abs(o.s - q.s) < 9 + (q.t.genre === 'objet' || o.t.genre === 'objet' ? 5 : 0)).map(o => [o.off - o.demi, o.off + o.demi]).sort((a, b) => a[0] - b[0]); let bas = -hw, libre = 0; for (const [a, b] of [...R, [hw, hw]]) { libre = Math.max(libre, a - bas); bas = Math.max(bas, b); }
        if (libre < 5) mal('Laisse au moins 5 m pour passer.');
      }
    }
  }
  // Donnée reçue de quelqu'un : le plan s'il est lisible et sans défaut, sinon null
  function juger(d) { const p = lire(d); return p && !verifier(p).length ? p : null; }
  // Rend une donnée jouable et donne son identifiant
  function ranger(d, plan) { const id = idDe(d), p = S.PISTES[id] ? 1 : plan || lire(d); if (!p) return ''; S.PISTES[id] ||= def(p); return id; }

  /* ---------- codes à partager ---------- */
  // Court : sur un serveur, qui garde les pistes. Long : toute la piste est dedans, il marche partout
  const codeCourt = id => id.slice(1).toUpperCase().replace(/^(.{5})/, '$1-');
  const signature = s => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return SIGNES[h >>> 5 & 31] + SIGNES[h & 31]; };
  const codeLong = (d, a = '', t = 0) => { const s = d + '.' + versTexte([...utf8(a), 0, ...utf8(t ? t.toFixed(3) : '')]); return 'GL-' + s + '.' + signature(s); }; // auteur et temps à battre, pour l'affichage seulement
  function lireCode(brut) {
    const s = String(brut || '').slice(0, 4000), g = s.replace(/\s+/g, '').match(/GL-([\w-]+)\.([\w-]*)\.([0-9a-z]{2})/);
    if (g) { if (signature(g[1] + '.' + g[2]) !== g[3]) return { erreur: 'Ce code est abîmé : recopie-le en entier.' }; const o = versOctets(g[2]) || [], z = o.indexOf(0), txt = L => { try { return new TextDecoder().decode(new Uint8Array(L)); } catch { return ''; } }, t = +txt(o.slice(z + 1)); return { d: g[1], a: z > 0 ? nomPropre(txt(o.slice(0, z))).slice(0, 16) : '', t: t > 0 && t < 5000 ? t : 0 }; }
    if (/GL-/.test(s)) return { erreur: 'Ce code est coupé : recopie-le en entier.' };
    const l = s.match(/[?&]piste=([\w-]+)/), c = 'u' + (l ? l[1] : s).toLowerCase().replace(/[^0-9a-z]/g, '').replace(/o/g, '0').replace(/[il]/g, '1'); return est(c) ? { id: c } : { erreur: 'Ce n\'est pas un code de piste.' };
  }

  /* ---------- ce que ce navigateur garde ---------- */
  const store = typeof document !== 'undefined' && typeof Scores !== 'undefined' ? Scores.backend : null, objet = o => !!o && typeof o === 'object' && !Array.isArray(o), infos = {}, essais = new Set();
  const fiche = (d, m) => ({ d, a: typeof m.a === 'string' ? nomPropre(m.a).slice(0, 16) : '', t: +m.t > 0 ? +m.t : 0, date: +m.date || 0, de: ['moi', 'code', 'salon', 'serveur'].includes(m.de) ? m.de : 'code', srv: m.srv ? 1 : 0 });
  let mes = {}; if (store) { const o = store.get('pistes'); if (objet(o)) for (const id in o) if (est(id) && objet(o[id]) && typeof o[id].d === 'string' && idDe(o[id].d) === id && ranger(o[id].d)) mes[id] = infos[id] = fiche(o[id].d, o[id]); }
  const garder = () => !store || store.set('pistes', mes);
  /* m : { a (auteur), t (son temps), de }. `durable` : la piste reste dans la liste après la fermeture de la page. Renvoie l'identifiant, ou '' si la piste est refusée */
  function recevoir(d, m = {}, durable = true) {
    if (typeof d !== 'string' || d.length > MAX.donnee) return ''; const id = idDe(d); if (!infos[id]) { const p = juger(d); if (!p || !ranger(d, p)) return ''; infos[id] = fiche(d, { date: Date.now(), ...m }); } essais.delete(id);
    if (durable && !mes[id]) { mes[id] = infos[id]; const L = Object.keys(mes).filter(k => mes[k].de !== 'moi').sort((a, b) => mes[a].date - mes[b].date); if (Object.keys(mes).length > 200 && L.length) delete mes[L[0]]; garder(); } return id;
  }
  return {
    PAS, HAUT, COTE, MAX, MONDES, TYPES, propre, coder, lire, idDe, est, def, tracer, regler, monte, verifier, juger, ranger, largeur, relief, permis, nomPropre, codeCourt, codeLong, lireCode, recevoir,
    connue: id => est(id) && !!S.PISTES[id] && !essais.has(id), infos: id => infos[id] || null, donnee: id => infos[id]?.d || '', get liste() { return Object.keys(mes).sort((a, b) => mes[b].date - mes[a].date); }, oublier(id) { delete mes[id]; garder(); }, noter(id, o) { if (infos[id]) { Object.assign(infos[id], o); if (mes[id]) garder(); } }, // noter : { srv: 1 } une fois la piste rangée sur le serveur, { t } pour le temps de l'auteur
   
    // Piste en cours d'essai dans l'éditeur : ni classement, ni sauvegarde des IA
    essayer(d, plan) { const id = ranger(d, plan); if (id && !infos[id]) essais.add(id); return id; }, brouillon: id => essais.has(id), abandonner(id) { if (essais.delete(id)) { delete S.PISTES[id]; S.forget(id); } },
  };
})();
if (typeof module !== 'undefined') module.exports = Pistes;
