/* Passages d'un écran, d'un plan ou d'une course à l'autre. Un seul style, celui du jeu : panneaux inclinés de 12 degrés et bandes de vitesse.

   Principe : rien n'attend jamais la fin d'un passage. On prend une photo de l'image en cours, la suite commence tout de suite derrière,
   et c'est la photo qui s'en va. Le décompte, la simulation et le départ commun d'un salon ne sont donc jamais décalés.
   Toute touche ou tout appui pendant un passage le fait finir trois fois plus vite.

     Passage.volet({ sens, ms })   la photo part sur le côté, poussée par les bandes (entrée en course, recommencer, replay, retour)
     Passage.fondre(ms)            la photo s'efface (deux décors de menu sans rapport)
     Passage.rideau(html)          cache la 3D pendant qu'on la reconstruit derrière un menu ; rideau(null) l'ouvre à la première image prête
     Passage.quitterEcran(M, nom)  les panneaux de l'ancien écran sortent pendant que les nouveaux entrent
     Passage.voile(changer)        l'assombrissement d'un écran devient celui du suivant sans saut
     Passage.sortir(el)            cache un élément tout de suite pour le jeu, un instant après pour l'oeil
     Passage.reflet()              une lumière passe sur la voiture quand sa peinture ou ses pièces changent
     Passage.image()               à chaque image dessinée ; presser() : accélère tout ce qui bouge

   Les glissades de caméra sont dans world.js (glisser). Mouvements réduits : de simples fondus courts. */
const Passage = (() => {
  const $ = id => document.getElementById(id), PENTE = Math.tan(12 * Math.PI / 180), COURBE = 'cubic-bezier(.45,.05,.2,1)';
  let monde = null, vue = null, calme = () => false, son = () => {}, V = null, frais = false, tour = 0; const vives = new Set(), attente = [];

  function init(o) {
    monde = o.world; vue = o.vue; calme = o.calme; son = o.son || son; if (V) return;
    const d = document.createElement('div'); d.id = 'volet'; d.hidden = true; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="tr"><div class="fen"><canvas></canvas></div><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="vit"></i></div>'; vue.after(d);
    V = { d, tr: d.firstChild, cv: d.querySelector('canvas') }; V.g = V.cv.getContext('2d', { alpha: false });
    for (const e of ['keydown', 'pointerdown']) addEventListener(e, e => { if (!e.repeat) presser(); }, true);
  }
  // Suit une animation : elle peut être pressée, et fin() est toujours appelée une seule fois
  function suivre(a, fin) { vives.add(a); a.onfinish = () => { if (!vives.delete(a)) return; fin?.(); a.cancel(); }; a.oncancel = () => vives.delete(a); return a; }
  function presser() { for (const a of vives) try { a.updatePlaybackRate(3); } catch { /* déjà finie */ } }

  /* ---------- photo de l'image en cours ---------- */
  const couvert = () => { const L = $('load'); return L && (!L.hidden && !L.classList.contains('mini') || L.classList.contains('part') && !L.classList.contains('va')); };
  function photo() {
    if (frais) return true; if (!V || document.hidden || couvert() || V.rideau) return false;
    let ok = false; try { ok = monde.render() === true; } catch { /* image impossible : passage sec */ } if (!ok) return false; // le tampon de la carte est vidé après l'affichage : on redessine puis on copie aussitôt
    const k = Math.min(1, 1440 / Math.max(vue.width, vue.height)), w = Math.round(vue.width * k), h = Math.round(vue.height * k); if (V.cv.width !== w || V.cv.height !== h) { V.cv.width = w; V.cv.height = h; }
    V.g.drawImage(vue, 0, 0, w, h); return frais = true;
  }
  function poser() { tour++; for (const a of [...vives]) if (a.volet) a.cancel(); V.d.hidden = false; V.cv.style.cssText = `width:${innerWidth}px;height:${innerHeight}px`; return tour; }
  const ranger = n => () => { if (n === tour) V.d.hidden = true; };

  // sens 1 : on avance, la photo part à gauche ; -1 : on revient, elle part à droite
  function volet({ sens = 1, ms = 380, muet = false } = {}) {
    const deja = frais; if (calme()) return fondre(140); if (!photo()) return false; if (deja && !V.d.hidden) return true;
    const n = poser(), large = innerWidth + innerHeight * PENTE, loin = large + innerWidth * .14, x = -sens * loin, o = { duration: ms, easing: COURBE, fill: 'both' };
    V.d.className = sens > 0 ? 'avant' : 'retour'; V.tr.style.width = large + 'px'; V.tr.style.opacity = 1;
    const a = suivre(V.tr.animate([{ transform: 'skewX(-12deg) translateX(0)' }, { transform: `skewX(-12deg) translateX(${x}px)` }], o), ranger(n)); a.volet = true;
    const b = suivre(V.cv.animate([{ transform: 'translateX(0) skewX(12deg)' }, { transform: `translateX(${-x}px) skewX(12deg)` }], o)); b.volet = true; // mouvement contraire : la photo reste immobile
    if (!muet) son('passer', sens); return true;
  }
  function fondre(ms = 300) {
    if (frais && !V.d.hidden) return true; if (!photo()) return false; const n = poser(), doux = calme(); V.d.className = 'fond'; V.tr.style.width = innerWidth + 'px';
    const a = suivre(V.tr.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: doux ? 'none' : 'scale(1.035)' }], { duration: doux ? Math.min(ms, 160) : ms, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'both' }), ranger(n)); a.volet = true; return true;
  }

  /* ---------- rideau : la 3D se reconstruit derrière un menu ---------- */
  function rideau(html) {
    if (!V) return; let R = V.r; if (!R) { R = V.r = document.createElement('div'); R.id = 'rideau'; R.hidden = true; R.setAttribute('aria-hidden', 'true'); vue.after(R); }
    if (html == null) { if (!V.rideau) return; V.rideau = false; const k = V.rn; apres(2, () => { if (V.rn !== k) return; R.classList.add('va'); setTimeout(() => { if (V.rn === k) { R.hidden = true; R.className = ''; } }, 420); }); return; }
    V.rn = (V.rn || 0) + 1; const ouvert = V.rideau || !R.hidden && !R.classList.contains('va'); V.rideau = true; R.hidden = false; R.className = ouvert ? 'la' : ''; R.innerHTML = `<div class="lf"></div><div class="lr"></div><div class="lm">${html}</div>`;
  }
  // Après n images vraiment dessinées
  const apres = (n, f) => attente.push({ n, f });
  function image() { frais = false; for (let i = attente.length - 1; i >= 0; i--) if (--attente[i].n <= 0) attente.splice(i, 1)[0].f(); }

  /* ---------- écrans ---------- */
  /* Les panneaux de l'ancien écran sont déplacés dans un calque à part (racine fantôme : aucune recherche dans la page ne les retrouve),
     avec la même feuille de style, et sortent en 140 ms. */
  let S = null;
  const tout = F => F.map(e => e.textContent).join('\n') + '*,*::before{animation:none!important;pointer-events:none!important}[hidden]{display:none!important}';
  function calque() {
    // toutes les feuilles de la page, dont celles que carriere.js, chasse.js, etc. ajoutent : sans elles, un panneau perd sa mise en forme en sortant
    const F = [...document.querySelectorAll('style')]; if (S) { if (S.f !== F.length) { S.f = F.length; S.css.textContent = tout(F); } return S; } const h = document.createElement('div'); h.id = 'spectre'; h.setAttribute('aria-hidden', 'true'); if (!h.attachShadow) return null; $('ecran').before(h); const r = h.attachShadow({ mode: 'open' });
    const css = document.createElement('style'); css.textContent = tout(F); const p = document.createElement('div'); r.append(css, p); return S = { h, p, css, f: F.length, n: 0 };
  }
  function quitterEcran(M, nom) {
    if (!M || M.hidden || !M.firstElementChild || !nom || calme() || document.hidden) return; const s = calque(); if (!s) return;
    const D = [...M.querySelectorAll('[data-defile]')].filter(x => x.scrollTop || x.scrollLeft).map(x => [x, x.scrollTop, x.scrollLeft]), haut = M.scrollTop, E = document.createElement('main'), n = ++s.n;
    s.p.className = document.body.className; s.p.dataset.monde = document.body.dataset.monde; E.id = 'ecran'; E.className = 'e-' + nom; E.append(...M.childNodes); s.p.replaceChildren(E); E.scrollTop = haut; for (const [x, a, b] of D) { x.scrollTop = a; x.scrollLeft = b; }
    let der = null; for (const c of E.children) { const droite = c.matches('.d,.buts,.filtre,.gains'), bas = c.matches('.bande,.pret,.bas,.magneto,.astuce'); der = suivre(c.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: bas ? '0 2rem' : droite ? '3rem 0' : '-3rem 0' }], { duration: 140, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'both' })); }
    const fin = () => { if (n === s.n) s.p.replaceChildren(); }; if (der) { const d = der; d.onfinish = () => { vives.delete(d); fin(); }; } else fin();
  }
  function voile(changer) {
    const v = $('voile'), st = getComputedStyle(v), av = st.backgroundImage, op = +st.opacity; changer(); if (calme() || document.hidden || op < .05 || !v.animate) return; const s = getComputedStyle(v); if (s.backgroundImage === av) return;
    let g = $('voile2'); if (!g) { g = document.createElement('div'); g.id = 'voile2'; g.setAttribute('aria-hidden', 'true'); v.before(g); } g.style.backgroundImage = av;
    suivre(g.animate([{ opacity: op }, { opacity: 0 }], { duration: 240, easing: 'ease', fill: 'both' })); if (document.body.dataset.ecran) suivre(v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease' }));
  }
  // L'élément est « caché » tout de suite pour le reste du jeu ; la classe « part » le laisse visible le temps de sortir
  function sortir(el, ms = 220) { if (!el || el.hidden) return; el.hidden = true; if (calme() || document.hidden) return; el.classList.add('part'); clearTimeout(el.partT); el.partT = setTimeout(() => el.classList.remove('part'), ms); }
  function entrer(el) { if (!el) return; clearTimeout(el.partT); el.classList.remove('part'); el.hidden = false; }
  // Écran de chargement : il couvre encore la première image du nouveau décor, toujours plus lente, puis s'ouvre
  function lever(L) {
    if (!L || L.hidden) return; L.hidden = true; if (L.classList.contains('mini') || document.hidden) { L.classList.remove('part', 'va'); return; } const n = L.passe = (L.passe || 0) + 1; L.classList.add('part');
    apres(2, () => { if (L.passe !== n || !L.hidden) return; L.classList.add('va'); setTimeout(() => { if (L.passe === n) L.classList.remove('part', 'va'); }, calme() ? 30 : 440); });
  }
  function couvrir(L) { L.passe = (L.passe || 0) + 1; L.classList.remove('part', 'va'); L.hidden = false; }

  let tReflet = 0; function reflet() { if (!V || calme() || document.hidden || performance.now() - tReflet < 160) return; tReflet = performance.now(); let r = V.l; if (!r) { r = V.l = document.createElement('div'); r.id = 'reflet'; vue.after(r); } r.getAnimations?.().forEach(a => a.cancel()); suivre(r.animate([{ transform: 'skewX(-12deg) translateX(-60vw)', opacity: 0 }, { opacity: 1, offset: .35 }, { transform: 'skewX(-12deg) translateX(120vw)', opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.3,.2,.5,1)' })); }
  // Téléphone tourné : l'image se recompose derrière un court fondu
  function tourner() { const f = $('fondu'); if (f?.animate) suivre(f.animate([{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: 0 }], { duration: calme() ? 120 : 300 })); }

  // Secours : tout ce qui couvre l'image s'en va, même si une animation n'a jamais fini ou si aucune image n'a été dessinée
  function liberer() { attente.length = 0; frais = false; for (const a of [...vives]) try { a.cancel(); } catch { /* déjà finie */ } vives.clear(); if (S) S.p.replaceChildren(); /* sortie d'écran annulée : sans ceci, l'ancien panneau restait affiché pendant la course */ if (V) { tour++; V.d.hidden = true; V.rideau = false; V.rn = (V.rn || 0) + 1; if (V.r) { V.r.hidden = true; V.r.className = ''; } } const f = $('fondu'); f?.getAnimations?.().forEach(a => a.cancel()); if (f) f.style.opacity = ''; const L = $('load'); if (L) { L.passe = (L.passe || 0) + 1; L.hidden = true; L.classList.remove('part', 'va'); } }

  return { init, liberer, volet, fondre, rideau, image, presser, quitterEcran, voile, sortir, entrer, lever, couvrir, reflet, tourner, get couvert() { return couvert(); } };
})();
