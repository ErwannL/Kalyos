/* Secours : l'image ne reste jamais noire. Trois gardiens, un petit journal, aucun envoi.

   1. Contexte WebGL perdu (mémoire pleine, pilote relancé, onglet oublié) : la course se met en pause, un message le dit, la qualité baisse d'un cran et le décor
      revient. Si le navigateur ne rend pas le contexte en quelques secondes, on repart sur une toile neuve ; en dernier recours, un bouton relance le jeu.
   2. Image noire ou boucle en panne : quelques lignes de points relues de temps en temps, sans attendre la carte graphique, et les erreurs de la boucle.
      On refait les cibles et l'exposition, puis on baisse la qualité, puis on refait le décor.
   3. Voiles et rideaux : en course, aucun ne peut rester fermé plus de quelques secondes.

     Secours.init(o)          o = { world, etat(), vues(), occupe(), pause(), ranimer(niveau), toileNeuve(), refaire(), liberer(), dire(texte) }
     Secours.image(faite)     après chaque image ; faite : elle a été dessinée ; relire : ses points peuvent être contrôlés
     Secours.panne(e, n)      la boucle a échoué n fois de suite
     Secours.rapport()        fiche à copier ; nombre : incidents gardés */
const Secours = (() => {
  const CLE = 'ghostline:incidents', MAXI = 20, ATTENTE = 6000, SOMBRE = 5, $ = id => document.getElementById(id);
  let o = null, L = [], boite = null, perdu = false, vides = 0, depuis = 0, neuve = false, pertes = [], remise = 0, derniere = 0, voile = 0, niveau = 0;

  /* ---------- journal, sur cet appareil seulement ---------- */
  try { const d = JSON.parse(localStorage.getItem(CLE)); if (Array.isArray(d)) L = d.slice(-MAXI); } catch { /* stockage fermé : le journal vit le temps de la page */ }
  function noter(quoi, detail = '') {
    let e = {}; try { e = o ? o.etat() : {}; } catch { /* état illisible : on garde au moins l'heure */ }
    const d = L[L.length - 1], cle = quoi + detail; if (d && d.cle === cle && Date.now() - d.date < 60000) { d.fois = (d.fois || 1) + 1; } else L.push({ date: Date.now(), cle, quoi, detail: String(detail).slice(0, 200), ...e });
    L = L.slice(-MAXI); try { localStorage.setItem(CLE, JSON.stringify(L)); } catch { /* idem */ }
  }
  const heure = t => { const d = new Date(t), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
  function rapport() {
    let e = {}; try { e = o.etat(); } catch { /* idem */ }
    return [`Ghostline ${typeof Version !== 'undefined' ? Version.nom : ''}, rapport de bug`, `Appareil : ${e.carte || 'carte inconnue'}, écran ${innerWidth}x${innerHeight} (x${devicePixelRatio || 1})`, `Navigateur : ${navigator.userAgent}`, `En ce moment : ${e.circuit || '?'}, qualité ${e.qualite ?? '?'}`, L.length ? 'Incidents, du plus récent au plus ancien :' : 'Aucun incident noté.',
      ...L.slice().reverse().map(i => `- ${heure(i.date)} ${i.quoi}${i.fois > 1 ? ' (' + i.fois + ' fois)' : ''}${i.detail ? ' : ' + i.detail : ''} | ${i.circuit}, ${i.metre} m, saison ${i.saison}, vue ${i.vue}, ${i.phase}, qualité ${i.qualite}, résolution ${i.echelle}, ${i.textures} textures, ${i.geometries} formes`)].join('\n');
  }

  /* ---------- message ---------- */
  function afficher(titre, texte, bouton) {
    if (!boite) {
      const css = document.createElement('style'); css.textContent = '#secours{position:fixed;inset:0;z-index:35;display:grid;place-content:center;justify-items:center;gap:1rem;padding:2rem;text-align:center;background:#0a0c12}#secours[hidden]{display:none}#secours h2{font-size:2.6rem}#secours p{max-width:30rem;color:var(--mu);font-size:1.15rem}#secours .fil{width:min(20rem,70vw);height:.5rem;background:#ffffff1f;transform:skewX(-12deg);overflow:hidden}#secours .fil i{display:block;height:100%;width:100%;background:var(--acc);transform-origin:0 0;transform:scaleX(.04);transition:transform .3s}';
      boite = document.createElement('section'); boite.id = 'secours'; boite.setAttribute('role', 'alert'); boite.innerHTML = '<h2></h2><p></p><div class="fil"><i></i></div><button class="b fort"><span><b>Relancer le jeu</b></span></button>'; document.head.append(css); document.body.append(boite);
      boite.querySelector('button').onclick = () => location.reload();
      for (const n of ['keydown', 'keyup']) addEventListener(n, e => { if (boite.hidden) return; e.stopImmediatePropagation(); if (!e.target.closest?.('#secours')) e.preventDefault(); }, true); // rien ne part à l'aveugle derrière le message
    }
    boite.hidden = false; boite.querySelector('h2').textContent = titre; boite.querySelector('p').textContent = texte; boite.querySelector('.fil').hidden = !!bouton; const b = boite.querySelector('button'); b.hidden = !bouton; if (bouton) b.focus();
  }
  const cacher = () => { if (boite) boite.hidden = true; }, progres = p => { if (boite && !boite.hidden) boite.querySelector('.fil i').style.transform = `scaleX(${Math.max(.04, Math.min(1, p))})`; };

  /* ---------- 1. contexte perdu ---------- */
  function perte() {
    if (perdu) return; perdu = true; niveau = o.world.level; depuis = performance.now(); neuve = false; lecture = null; tampon = null; suspect = 0; noter('Contexte graphique perdu', document.hidden ? 'page cachée' : ''); if (!document.hidden) pertes = pertes.filter(t => performance.now() - t < 180000).concat(performance.now());
    const e = o.etat(); afficher('L\'image revient', e.enCourse ? e.salon ? 'La carte graphique a décroché. Tu restes dans la course de tes amis.' : 'La carte graphique a décroché. Ta course est en pause, rien n\'est perdu.' : 'La carte graphique a décroché. Un instant.'); progres(0); o.pause();
  }
  async function retour(comment) {
    const n = ++remise; perdu = false; derniere = performance.now(); const q = niveau, but = !pertes.length ? q : pertes.length > 2 ? 0 : Math.max(0, q - 1); // q : la qualité d'avant la perte, car une toile neuve repart de sa valeur par défaut ; perdu page cachée : la qualité n'y est pour rien
    try { await o.ranimer(but); } catch (e) { noter('Reprise ratée', e.message); } if (n !== remise || perdu) return;
    noter('Image revenue', `${comment}, qualité ${q} puis ${o.world.level}`); etape = 0; derniere = performance.now(); cacher(); o.dire(but < q ? 'Image retrouvée. La qualité a baissé d\'un cran.' : 'Image retrouvée.');
  }
  const abandon = () => afficher('L\'image ne revient pas', 'Tes temps et tes médailles sont gardés. Relance le jeu pour continuer.', true);

  /* ---------- 2. image noire ---------- */
  let tampon = null, lecture = null, prochaine = 0, suspect = 0, etape = 0, repare = 0;
  // Trois lignes par joueur, relues sans attendre : la carte les pose dans un tampon, on les regarde une ou deux images plus tard
  function sonder(t) {
    const gl = o.world.gl; if (!gl || !gl.fenceSync) return;
    if (lecture) {
      const s = gl.getSyncParameter(lecture.s, gl.SYNC_STATUS); if (s !== gl.SIGNALED) { if (t - lecture.t > 3000) { gl.deleteSync(lecture.s); lecture = null; } return; }
      gl.deleteSync(lecture.s); const v = lecture.v, d = new Uint8Array(lecture.n); lecture = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, tampon); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const noir = v.some(([a, b]) => { for (let i = a; i < b; i += 4) if (d[i] > SOMBRE || d[i + 1] > SOMBRE || d[i + 2] > SOMBRE) return false; return b > a; }); prochaine = t + (noir ? 250 : 1000);
      if (!noir) { suspect = 0; if (etape && t - repare > 15000) etape = 0; } else if (++suspect >= 3) { suspect = 0; reparer('Image noire', t); } return;
    }
    if (t < prochaine || gl.isContextLost()) return; const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, L = [], v = []; let n = 0;
    for (const [x, y, w, h] of o.vues()) { const a = n, X = Math.round(x * W), l = Math.max(1, Math.min(W - X, Math.round(w * W))); for (const f of [.3, .55, .8]) { L.push([X, Math.min(H - 1, Math.floor((1 - y - h * f) * H)), l, n]); n += l * 4; } v.push([a, n]); }
    if (!tampon) tampon = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, tampon); gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ); for (const [x, y, l, k] of L) gl.readPixels(x, y, l, 1, gl.RGBA, gl.UNSIGNED_BYTE, k); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    lecture = { s: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), v, n, t }; gl.flush();
  }
  // Du plus léger au plus lourd ; au bout de trois essais, on n'insiste plus
  function reparer(cause, t = performance.now(), detail = '') {
    if (perdu || o.occupe() || t - repare < 1200) return false; repare = t; if (etape > 2) { if (etape++ === 3) noter(cause, 'toujours là après trois réparations ' + detail); return false; }
    const q = o.world.level, quoi = ['cibles et exposition refaites', 'qualité baissée', 'décor refait'][etape++]; noter(cause, `${quoi} ${detail}`.trim());
    try { o.refaire(); if (etape === 2) o.world.quality(Math.max(0, q - 1)); if (etape === 3) { afficher('L\'image revient', 'Le décor se refait. Un instant.'); progres(0); o.pause(); o.ranimer(Math.max(0, q - 1)).catch(e => noter('Reprise ratée', e.message)).then(() => { if (!perdu) cacher(); }); } } catch (e) { noter('Réparation ratée', e.message); } prochaine = t + 600; return true;
  }
  const dites = new Set();
  // Où la boucle a échoué, d'après la pile : « car-leger.js:398:15, world.js:195:178 ». Sans cela, un incident noté ne dit pas quoi réparer
  const lieu = e => [...String(e.stack || '').matchAll(/([\w.-]+\.js)[^:\s]*:(\d+:\d+)/g)].slice(0, 3).map(m => m[1] + ':' + m[2]).join(', ');
  function panne(e, n) {
    if (!dites.has(e.message)) { dites.add(e.message); console.error(e); } vides++; if (!o || perdu) return; if (n > 2) /* reparer espace lui-même les essais de 1,2 s */ { if (etape > 2 && n > 200 && !o.occupe()) { noter('Boucle en panne', `${e.message} ${lieu(e)}`); abandon(); } else reparer('Boucle en panne', performance.now(), `(${e.message} ${lieu(e)})`); }
  }

  /* ---------- 3. veille : deux fois par seconde, même si la boucle est en panne ---------- */
  function image(faite, relire) { const t = performance.now(); if (!faite) { vides++; if (perdu) o.pause(); return; } derniere = t; vides = 0; if (relire && !perdu && !document.hidden) try { sonder(t); } catch (e) { prochaine = 1e12; noter('Contrôle de l\'image arrêté', e.message); } }
  const opaque = e => { if (!e || e.hidden && !e.classList.contains('part')) return false; const s = getComputedStyle(e); return s.display !== 'none' && +s.opacity > .4; };
  function veiller() {
    if (!o || document.hidden) { derniere = depuis = performance.now(); voile = 0; return; } const t = performance.now(); if (perdu !== !!o.world.perdu) { if (o.world.perdu) perte(); } o.world.mesurer?.();
    if (perdu) { if (t - depuis >= ATTENTE && !neuve) { neuve = true; if (o.toileNeuve()) { suivre(); retour('toile neuve'); } else { noter('Toile neuve refusée'); abandon(); } } return; }
    if (o.occupe()) { derniere = t; voile = 0; return; }
    if (t - derniere > 4000 && vides > 30) { /* la boucle tourne, mais rien ne se dessine */ derniere = t; vides = 0; reparer('Aucune image dessinée', t); }
    voile = o.etat().enCourse && ['fondu', 'rideau', 'load', 'volet'].some(k => opaque($(k))) ? voile || t : 0; if (voile && t - voile > 3000) { noter('Voile resté fermé', ['fondu', 'rideau', 'load', 'volet'].filter(k => opaque($(k))).join()); voile = 0; o.liberer(); }
  }
  let toile = null; function suivre() { const v = $('view'); if (v !== toile) { toile = v; v.addEventListener('webglcontextlost', () => { if (v === toile) perte(); }); } o.world.auRetour = () => retour('contexte rendu'); }
  function init(x) { o = x; derniere = performance.now(); if (!o.world.gl) return; suivre(); setInterval(veiller, 500); }

  return { init, image, panne, progres, noter, rapport, get nombre() { return L.length; }, get enPanne() { return perdu; }, get suivi() { return { etape, suspect, lecture: !!lecture }; } };
})();
