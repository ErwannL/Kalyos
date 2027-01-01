/* Pilotage : ce que le joueur demande (touches, stick, doigt) devient des commandes que la voiture sait suivre.
   La physique ne change pas. Les commandes rendues ici sont celles qu'on enregistre : temps, fantômes et rejeux restent donc valables.

   Pilotage.filtrer([volant, gaz, frein à main], c, piste, dt, reglages, etat) -> [volant, gaz, frein à main]
   - volant : + = gauche, de -1 à 1 ; gaz : - = frein ; frein à main : 0 ou 1 ;
   - reglages : { aide: 'arcade' | 'normale' | 'aucune', sens: 0,7 à 1,4, source: 'clavier' | 'manette' | 'tactile' } ;
   - etat : un objet par joueur et par course (Pilotage.etat()). À appeler une fois par pas de simulation.

   Rappels de sim.js, qui expliquent les choix :
   - le volant demande une vitesse de rotation. Tant que les pneus suivent (adhérence / vitesse), la voiture ne glisse pas du tout ;
     au-delà, le nez tourne mais la trajectoire non : demander plus ne sert à rien et fait partir l'arrière ;
   - freiner à fond enlève plus de la moitié de l'adhérence en virage ;
   - en glisse, la trajectoire tourne toujours autant, quel que soit l'angle. Seul le frein à main l'élargit. */
const Pilotage = (() => {
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), mel = (a, b, k) => a + (b - a) * borne(k, 0, 1), tourne = a => a - Math.round(a / 6.283185307179586) * 6.283185307179586;
  const AIDES = { arcade: 'Arcade', normale: 'Normale', aucune: 'Aucune' }, SENS = { .7: 'Douce', 1: 'Normale', 1.4: 'Vive' };
  /* route : redresse vers la route quand on ne touche à rien (force par seconde, rotation maximale en rad/s) ; mur : écarte du bord ;
     virage : part du virage à venir que la voiture suit seule ; frein : lève le pied si l'on arrive bien trop vite ; tient : la glisse suit la route */
  const FORCE = {
    normale: { route: 1.1, routeMax: .1, virage: .35, mur: 0, frein: 0, tient: 1, angle: .42, travers: .42 },
    arcade: { route: 0, routeMax: 0, virage: .9, mur: 1, frein: 1, tient: 1, angle: .42, travers: .2 },
  };
  /* Sur les circuits de glisse : sautG, première réponse d'un appui bref ; revientG, retour du nez quand on lâche après un virage (faible : la trajectoire
     rattrape le nez, sans le faire repartir de l'autre côté) ; sortie, tientS et predS, fin de dérapage : on redresse fort, en prévoyant l'élan du nez.
     angleP : angle visé quand la glisse rapporte des points. Au score seulement : lanceP, angle à partir duquel le frein à main est rendu (plus grand : la glisse compte plus tôt) ;
     doseP, serreP : elle suit la courbe avec moins de coups de frein à main ; freinP : freiner en glisse ne casse pas la chaîne, sauf si la voiture va manquer le virage (rateP).
     traversF : à quel point le volant donne vite l'angle pris en freinant dans le virage (FORCE.travers). */
  const REGL = { bas: 7.5, haut: 5.5, saut: .2, lache: 20, frein: .8, nez: .35, nezG: .35, tient: 4, revient: 1.2, seuil: .55, angleP: .95, pauseP: -.3, repriseP: .2, pBas: 1, pHaut: 1.2, main: 30, avance: .3, sautG: .5, revientG: .15, tientS: 8, sortie: 2.6, predS: .15, lanceP: .3, doseP: .6, serreP: 2.8, freinP: .1, viseP: .8, rateP: .9, traversF: 2 };
  const etat = () => ({ w: 0, st: 0, g: 0, hb: 0, sens: 0, avantHb: 0, pose: 0, limite: 0, sort: 0, glisse: 0, repos: 0, pause: 0, doses: 0, coup: 0, contre: 0, tenue: 0, tas: -1, envie: 0, refus: 0, tasN: 0, choc: 0, coince: 0, recul: 0 });
  // Mêmes nombres que la simulation
  function voiture(T) { return T.phy || (T.drift ? { grip: 25, glisse: 22, eng: 17, frein: 32, vmax: 82, ks: 25 * T.ks } : { grip: 27, glisse: 27, eng: 17, frein: 32, vmax: 82, ks: 27 * 1.22 }); }
  const usage = a => Math.sqrt(1 - Math.min(.9, Math.abs(a) / 36) ** 2);

  /* ---------- tas (pneus, feuilles, bonhomme de neige) ----------
     La voie conseillée les contourne ; foncer dedans est un choix du joueur. On devine ce choix : il braque vers le tas ET la voiture y va. Dès lors, l'aide vise
     le tas avec lui, sans redresser ni freiner, jusqu'au choc ou jusqu'à ce qu'il braque de l'autre côté. */
  const TAS = { vue: 1.6, envie: .1, marge: 1, lache: 2.4, refus: .1, calme: .55 };
  // Prochain tas encore debout, à moins de `loin` mètres : { k, q, m, mur } ou null. S'ils sont plusieurs de front (`mur`), celui vers lequel la voiture se dirige
  function prochainTas(c, T, loin) {
    let bon = null; const mur = [], tour = Math.floor(Math.max(0, c.s) / T.L);
    for (let k = 0; k < T.tas.length; k++) { const q = T.tas[k], m = (q.i - c.idx + T.N) % T.N; if (m < loin && (!bon || m < bon.m) && !(c.tasTour && c.tasTour[k] === tour)) bon = { k, q, m }; }
    if (!bon) return null; let proche = 1e9; for (let k = 0; k < T.tas.length; k++) { const q = T.tas[k]; if (Math.abs(q.i - bon.q.i) > 6 || c.tasTour && c.tasTour[k] === tour) continue; mur.push(q); const d = Math.abs(ecartTas(c, q)); if (d < proche) { proche = d; bon.k = k; bon.q = q; } }
    bon.mur = mur; return bon;
  }
  // De combien la voiture passerait à côté du centre du tas si elle continuait comme maintenant (m, + : le tas reste à gauche)
  function ecartTas(c, q) { const v = Math.max(5, Math.hypot(c.vx, c.vy)), a = c.vx / v, b = c.vy / v, dx = q.x - c.x, dy = q.y - c.y, u = Math.max(0, dx * a + dy * b); return dy * a - dx * b - c.r / v * u * u / 2; }
  // Rend le tas que le joueur a choisi de prendre, sinon null. x : son volant brut. À appeler une fois par pas
  function choisirTas(x, c, T, e, dt) {
    if (!T.tas || !T.tas.length) return null; if ((c.tasN || 0) !== e.tasN) { if (c.tasN > e.tasN) e.choc = TAS.calme; e.tasN = c.tasN || 0; e.tas = -1; } e.choc = Math.max(0, e.choc - dt);
    const p = c.vf > 5 && !c.air ? prochainTas(c, T, 12 + c.vf * TAS.vue) : null; e.pres = p; if (!p) { e.tas = -1; e.envie = 0; return null; }
    const { q, k } = p, cote = Math.sign(q.off - (T.voie ? T.voie[q.i] : 0)) || 1, passe = Math.abs(ecartTas(c, q)); e.passe = passe;
    if (e.tas >= 0 && e.tas !== k && p.mur.includes(T.tas[e.tas])) e.tas = k; // même mur, tas voisin
    if (e.tas === k) { e.refus = x * cote < -.25 ? e.refus + dt : 0; if (e.refus > TAS.refus || passe > q.r + TAS.lache && x * cote < .2) { e.tas = -1; e.envie = 0; } }
    else { e.refus = 0; e.envie = x * cote > .2 ? e.envie + dt : Math.max(0, e.envie - dt * .5); if (e.envie > TAS.envie && passe < q.r + TAS.marge) e.tas = k; }
    return e.tas === k ? p : null;
  }

  // Le volant du joueur, de -1 à 1, où 1 = tout ce que les pneus acceptent
  function volant(x, v, sens, source, e, dt, saut) {
    if (source === 'clavier') {
      if (!x) { const pas = REGL.lache * dt; e.w = Math.abs(e.w) <= pas ? 0 : e.w - Math.sign(e.w) * pas; return e.w; }
      const s = Math.sign(x); if (e.w * s < saut) e.w = s * saut;          // réponse immédiate, même en changeant de sens
      const vif = mel(REGL.bas, REGL.haut, (v - 12) / 45) * sens; e.w = s * Math.min(1, Math.abs(e.w) + vif * dt); return e.w;
    }
    // Stick ou doigt : précis au centre, plus encore à grande vitesse ; suit la main sans retard sensible. mobile.js connaît la courbe du doigt et règle lui-même sa sensibilité
    const u = Math.min(1, Math.abs(x)), p = source === 'tactile' ? mel(1.1, 1.5, (v - 10) / 45) : mel(REGL.pBas, REGL.pHaut, (v - 10) / 45) / sens, but = Math.sign(x) * u ** p, pas = REGL.main * dt;
    e.w += borne(but - e.w, -pas, pas); return e.w;
  }

  function filtrer(brut, c, T, dt, R, e) {
    const F0 = FORCE[R?.aide || 'normale']; let [x, gaz, main] = brut; if (!F0 || !c || !e) return brut; if (main && !T.drift) { gaz = -1; main = 0; } // hors des circuits de glisse, le frein à main freine
    main = main ? 1 : 0; if (R.source !== 'tactile') choisirTas(x, c, T, e, dt); /* au doigt, mobile.js l'a déjà fait avec le geste brut */ const source = x ? e.source = R.source || 'manette' : e.source || R.source || 'manette', v = c.vf; c.pilote = e;
    const sortir = degager(gaz, c, T, dt, e); if (sortir) return rendre(e, sortir[0], sortir[1], 0, x);
    const F = voiture(T), sens = R.sens || 1, w = volant(x, v, sens, source, e, dt, T.drift ? REGL.sautG : REGL.saut), appui = main && !e.avantHb; e.avantHb = main;
    if (v < 4 || c.air || c.done) { e.sens = 0; e.glisse = 0; e.limite = 0; return rendre(e, v < 4 ? w : w * .6, gaz, T.drift && !(v < 3 && gaz && !c.air && !c.done) ? main : 0, w); /* presque à l'arrêt, gaz ou marche arrière l'emportent sur le frein à main : on ressort d'un mur même en le tenant */ }
    const adh = c.sol ? c.sol.g : 1, gl = T.drift && v > 5 ? Math.atan2(c.vl, v) : 0, plein = v / (8.5 + v * v / F.ks); // plein : rotation à fond de volant
    let g = gaz, hb = 0, but, facteur = 1;

    /* ---------- dérapage ---------- */
    if (T.drift && v > 9) {
      const cote = Math.abs(w) > .12 ? Math.sign(w) : 0;
      if (main && !e.sens && cote) e.sens = cote; else if (e.sens && appui && cote && cote !== e.sens) e.sens = cote; // appui : lance, ou bascule de l'autre côté
      if (e.sens) { e.glisse += dt; const lance = e.glisse < .3;
        e.contre = cote === -e.sens && Math.abs(w) > .6 ? e.contre + dt : 0; // un bref coup à l'opposé ouvre la trajectoire ; tenu, il fait passer de l'autre côté
        if (e.glisse > .06 && !main && x * e.sens < .12) e.sens = 0; /* tout lâché : on finit en ligne, tout de suite */ else if (main && e.contre > (lance ? .05 : .2)) { e.sens = cote; e.glisse = e.contre = e.pause = 0; } }
      if (!e.sens) { e.glisse = 0; e.pause = 0; }
    } else e.sens = 0;
    if (e.sens) {
      const s = e.sens, angle = -gl * s, pousse = w * s, a = gaz > 0 ? gaz * F.eng * (1 - v / F.vmax) : 0; // angle > 0 : le nez est à l'intérieur
      /* En glisse, la trajectoire tourne d'un rayon imposé par la vitesse. On le compare à celui de la route : assez serrée, on glisse à plein ;
         un peu plus large, des petits coups de frein à main ouvrent la trajectoire ; bien plus large, l'arrière raccroche et repart dès que ça resserre. */
      const i = c.idx, d = Math.round(3 + v * .28), k = courbure(T, i, d) * s, m = (i + (d >> 1)) % T.N, travers = tourne(Math.atan2(T.TY[m], T.TX[m]) - Math.atan2(c.vy, c.vx)) * s, bord = c.off * s / T.hw; // bord > 0 : côté intérieur
      const tire = (F.glisse * adh * Math.cos(gl) + a * Math.sin(Math.max(.1, angle))) / (v * v), besoin = (k + travers * (T.points ? REGL.serreP : 1.6) / v - Math.max(0, bord - .15) * .012 + Math.max(0, -bord - .2) * .01) / tire * (pousse > .3 ? 1 : pousse < -.3 ? .4 : .8), force0 = F0.tient;
      if (e.pause) { if (besoin > (T.points ? REGL.repriseP : .62)) { e.pause = 0; e.glisse = 0; } } else if (e.glisse > .35 && besoin < (T.points ? REGL.pauseP : .42) && force0) e.pause = 1;
      if (e.pause) {
        const max = Math.min(plein, F.grip * adh * usage(a) / v); facteur = Math.abs(gl) > .13 ? 1.15 : 1; but = borne(s * besoin * tire * v, -max, max) + redresse(gl);
      } else {
        const vise = (T.points ? REGL.angleP : F0.angle) * mel(.62, 1.12, pousse) * (main || T.points ? 1 : .85) * (gaz < 0 ? T.points ? REGL.viseP : .6 : 1), manque = angle < Math.min(T.points ? REGL.lanceP : .17, vise * .55); hb = manque || main && !gaz && besoin < .85 ? 1 : 0; if (gaz < 0) g = gaz * (T.points && besoin < REGL.rateP ? REGL.freinP : .8); // freiner en glisse : les pneus tournent toujours autant
        if (!hb && force0) { e.doses += borne(((T.points ? REGL.doseP : .92) - besoin) * .9, 0, .5); if (e.doses >= 1) { e.doses = Math.min(1, e.doses - 1); e.coup = 3; } if (e.coup > 0) { e.coup--; hb = angle > .1 ? 1 : 0; } }
        const glisse = Math.abs(gl) > .13, force = hb ? F.grip * .44 : glisse ? F.glisse : F.grip; facteur = hb ? 1.6 : glisse ? 1.15 : 1;
        but = s * ((force * adh * Math.cos(gl) + (hb ? 0 : a) * Math.sin(Math.abs(gl))) / v + borne((vise - angle) * 5, -2.4, 2.4));
      }
      e.limite = .75; e.sort = 1;
    } else {
      /* ---------- conduite normale ---------- */
      e.tenue = Math.abs(w) > .5 ? e.tenue + dt : 0; const s = Math.sign(w) || 1, fort = Math.abs(w), angle = -gl * s, derape = T.drift && Math.abs(gl) > .13;
      /* Freiner en tournant : le frein laisse aux pneus de quoi tourner. Sur les circuits de glisse, la voiture se met un peu en travers :
         là, les pneus tournent autant en freinant, on garde donc tout le frein. */
      const travers = T.drift && gaz < 0 && fort > .3; if (gaz < 0 && fort > .1 && !travers) g = gaz * mel(1, REGL.frein, (fort - .1) / .6);
      const a = g > 0 ? g * F.eng * (1 - v / F.vmax) : g * F.frein, pneus = (derape ? F.glisse * Math.cos(gl) : F.grip * usage(a)) * adh / v + Math.max(0, a) * Math.sin(Math.max(0, angle)) / v, max = Math.min(plein, pneus);
      // En butée tenue, le nez entre un peu plus que la trajectoire : la voiture tourne mieux, sans jamais partir
      const vise = travers ? F0.travers * Math.min(1, fort * REGL.traversF) : (T.drift ? REGL.nezG * borne((fort - REGL.seuil) / (1 - REGL.seuil), 0, 1) : REGL.nez * borne((fort - REGL.seuil) / (1 - REGL.seuil), 0, 1)) * borne((e.tenue - .1) / .12, 0, 1);
      if (e.choc && T.drift && Math.abs(gl) > .06) e.sort = 1; // un tas vient de dévier la voiture : on la remet droite comme en fin de dérapage
      if (e.sort && Math.abs(gl) < .05) e.sort = 0; // sort : la voiture finit un dérapage
      const rev = e.sort ? REGL.sortie : T.drift && !x ? REGL.revientG : REGL.revient; but = w * max + s * borne((vise - angle - (e.sort ? c.r * s * REGL.predS : 0)) * (e.sort ? REGL.tientS : REGL.tient), -rev, e.sort ? rev : 2); e.limite = pneus < plein ? fort : 0; facteur = derape ? 1.15 : 1;
      // Rien sous les doigts : la voiture se remet doucement dans le sens de la route
      e.repos = x ? 0 : e.repos + dt; const calme = (F0.virage ? 1 : Math.min(1, e.repos / .15)) * (1 - fort); e.seule = 0;
      if (calme > 0 && v > 8) but += e.seule = calme * suivre(c, T, v, F0, max, e);
      if (F0.mur && fort > 0) but *= 1 - F0.mur * danger(c, T, v, w); // il pousse vers le bord : on adoucit
      if (F0.frein && g > 0) g = Math.min(g, prudent(c, T, v, F));
      but = borne(but, -plein * 1.15, plein * 1.15);
    }
    // Volant à donner pour obtenir cette rotation : on compense le retard de la voiture (un onzième de seconde)
    return rendre(e, borne((but + (but - c.r) * (e.choc ? REGL.avance * 1.8 : REGL.avance)) / (plein * facteur), -1, 1), g, hb, w);
  }

  /* Nez contre un obstacle ou un mur, gaz tenus, voiture à l'arrêt : elle recule quelques mètres en se tournant vers le passage, puis repart. Lâcher les gaz rend la main tout de suite.
     coince : secondes passées contre l'obstacle ; recul : secondes de marche arrière qui restent. */
  const COINCE = { apres: .6, recul: 1.15 };
  function degager(gaz, c, T, dt, e) {
    if (gaz <= 0 || c.air || c.done || c.t < 1.5) { e.coince = e.recul = 0; return null; }
    if (!(e.recul > 0)) { e.coince = Math.abs(c.vf) < 2 ? e.coince + dt : 0; if (e.coince < COINCE.apres) return null; e.coince = 0; e.recul = COINCE.recul; }
    e.recul -= dt; if (e.recul < COINCE.recul - .3 && c.vf < -2 && c.bump > 1) { e.recul = 0; return null; } // un mur derrière aussi
    const i = (c.idx + 12) % T.N, o = T.voie ? T.voie[i] : 0, cap = Math.atan2(T.Y[i] + T.TX[i] * o - c.y, T.X[i] - T.TY[i] * o - c.x); return [borne(tourne(c.h - cap) * 2, -1, 1), -1];
  }

  // Rotation qui ramène le nez dans l'axe de la trajectoire, sans le dépasser malgré l'inertie
  const redresse = gl => borne(gl * 2.6, -.9, .9);
  // Courbure moyenne de la route sur les `d` mètres à venir (+ : à gauche)
  function courbure(T, i, d) { let k = 0, n = 0; for (let j = 0; j <= d; j += 3) { k += T.K[(i + j) % T.N]; n++; } return k / n; }
  // Rotation que la voiture prend seule quand on ne touche à rien. Normale : un léger redressement ; Arcade : elle suit la route dans sa file
  function suivre(c, T, v, F, max, e0) {
    const N = T.N, cap = Math.atan2(c.vy, c.vx), p = T.tas ? e0.pres : null, choisi = p && e0.tas === p.k;
    if (choisi) return vers(c, p.q.x, p.q.y, cap, v, F.virage ? .8 : .4, max * .85); // le joueur l'a choisi : on l'aide à le prendre au milieu
    if (p && T.voie && (F.virage ? p.m < 6 + v * .55 : e0.passe < p.q.r + 1.6)) { // rien n'est demandé et un tas arrive : la voiture passe par la voie, à côté
      const o = T.voie[p.q.i]; return vers(c, T.X[p.q.i] - T.TY[p.q.i] * o, T.Y[p.q.i] + T.TX[p.q.i] * o, cap, v, F.virage || .8, F.virage ? max * .85 : Math.min(max, .8)); }
    if (!F.virage) { const i = (c.idx + Math.round(3 + v * .3)) % N, e = tourne(Math.atan2(T.TY[i], T.TX[i]) - cap); return Math.abs(e) > 1 ? 0 : borne(e * F.route, -F.routeMax, F.routeMax); }
    const i = (c.idx + Math.round(6 + v * .55)) % N, voie = T.voie ? T.voie[i] : 0, o = voie || borne(c.off, -T.hw * .4, T.hw * .4), x = T.X[i] - T.TY[i] * o - c.x, y = T.Y[i] + T.TX[i] * o - c.y, e = tourne(Math.atan2(y, x) - cap);
    return Math.abs(e) > 1.2 ? 0 : borne(2 * Math.sin(e) / Math.max(4, Math.hypot(x, y)) * v * F.virage, -max * .85, max * .85);
  }
  // Rotation qui mène vers un point
  function vers(c, x, y, cap, v, part, max) { const e = tourne(Math.atan2(y - c.y, x - c.x) - cap); return Math.abs(e) > 1.2 ? 0 : borne(2 * Math.sin(e) / Math.max(4, Math.hypot(x - c.x, y - c.y)) * v * part, -max, max); }
  // Le joueur braque vers un bord que la voiture va toucher dans une demi-seconde ? (0 : non, 1 : tout de suite)
  function danger(c, T, v, w) {
    const i = c.idx, lat = -c.vx * T.TY[i] + c.vy * T.TX[i], futur = c.off + lat * .5 - T.K[i] * v * v * .125; return futur * w > 0 && lat * w > 0 ? borne((Math.abs(futur) - T.hw + 2.6) / 3, 0, .75) : 0;
  }
  function prudent(c, T, v, F) {
    const adh = F.grip * .95; for (let d = 0; d < 90; d += 3) { const k = Math.abs(T.K[(c.idx + d) % T.N]); if (k > .004 && v * v > adh / k * 1.12 + 2 * F.frein * .5 * d) return v * v > adh / k * 1.35 + F.frein * d ? -.8 : 0; } return 1;
  }

  // Pas de 1/16, avec un peu de retenue : une valeur ne change que si cela compte (rejeux légers, volant qui ne tremble pas)
  function rendre(e, st, g, hb, w) {
    const n = Math.round(st * 16), avant = e.st; e.pose++; if (n !== avant && (Math.abs(st * 16 - avant) > .8 && (e.pose > 2 || Math.abs(n - avant) > 3) || !n && !w || !avant && w)) { e.st = n; e.pose = 0; }
    const m = Math.round(g * 16); if (Math.abs(m - e.g) > 1 || !m || Math.abs(m) === 16) e.g = m; e.hb = hb; return [e.st / 16, e.g / 16, hb];
  }
  /* ---------- ce qui se voit ----------
     La carrosserie penche, plonge et se cabre sur ses ressorts ; roues avant et nez répondent dès l'appui, avant que la trajectoire ne change.
     Rend des nombres pour world.put, à appeler une fois par image. Marche aussi pour les fantômes, sans joueur. */
  function corps(c, dt) {
    const m = c.corps ||= { r: 0, dr: 0, p: 0, dp: 0, s: 0, n: 0 }, v = c.vf, ordre = c.pilote && !c.done ? c.pilote.w : c.st, vif = Math.min(1, Math.abs(v) / 14), sl = v > 6 ? Math.atan2(c.vl, v) : 0; dt = Math.min(.05, Math.max(0, dt));
    const roulis = c.air ? 0 : borne(c.r * v * .0026 + ordre * vif * .014, -.105, .105), plonge = c.air ? 0 : c.gas < 0 && v > 3 ? -.034 * c.gas * Math.min(1, v / 12) : c.hb && v > 6 ? .016 : c.gas > 0 ? -.016 * c.gas * borne(1.15 - v / 70, .25, 1) : 0;
    for (let k = 0; k < 3; k++) { const h = dt / 3; m.dr += ((roulis - m.r) * 330 - m.dr * 21) * h; m.r += m.dr * h; m.dp += ((plonge - m.p) * 260 - m.dp * 17) * h; m.p += m.dp * h; } // ressorts : deux à trois balancements par seconde, vite amortis
    m.s += (borne(ordre * .3 + sl * .85, -.62, .62) - m.s) * (1 - Math.exp(-26 * dt)); m.n += (borne(ordre - c.st, -1, 1) * vif * .03 + ordre * vif * .012 - m.n) * (1 - Math.exp(-22 * dt));
    return { roll: m.r, dive: m.p, steer: m.s, nez: m.n };
  }
  // Pneus au bord de l'adhérence, de 0 à 1 : son, vibration
  function limite(c) { const e = c.pilote; if (!e || c.done || c.air || c.vf < 9) return 0; e.lim = (e.lim || 0) + (borne((e.limite - .72) / .28, 0, 1) - (e.lim || 0)) * .12; return e.lim; }
  return { filtrer, etat, corps, limite, choisirTas, AIDES, SENS, REGL, FORCE, TAS };
})();
if (typeof module !== 'undefined') module.exports = Pilotage;
