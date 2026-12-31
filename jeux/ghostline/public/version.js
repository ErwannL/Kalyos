/* Version du jeu. Le numéro vient de serveur/package.json : build.py l'écrit ici et range les fichiers servis sous /v/<empreinte>/.
   Sur le serveur, une page restée ouverte demande de temps en temps si une autre version est servie, et propose de recharger quand personne ne court.
   Sur la page Claude (sans serveur), seul le numéro sert : aucune demande ne part. */
const VERSION = '9.11.1';
const Version = (() => {
  const src = document.currentScript?.src || '', build = src.match(/\/v\/([\w.-]+)\/version\.js/)?.[1] || '', serveur = document.documentElement.dataset.server === '1' && !!build;
  const RYTHME = 5 * 60e3, PATIENCE = 60e3, PLUSTARD = 15 * 60e3; let neuve = '', essai = -1e9, cacheA = -1e9, libre = () => false, dire = () => {}, barre = null, etait = false;
  try { const u = new URL(location.href); if (u.searchParams.has('maj')) { u.searchParams.delete('maj'); history.replaceState(null, '', u); } } catch { /* sans importance */ }
  async function demander() {
    if (!serveur || document.hidden) return; essai = performance.now(); const avant = neuve;
    try { const r = await fetch('api/version', { cache: 'no-store' }), d = r.ok ? await r.json() : null; if (d && typeof d.build === 'string' && d.build) neuve = d.build === build ? '' : /^\d+\.\d+\.\d+$/.test(d.version) ? d.version : '?'; } catch { /* serveur absent : on redemandera */ } if (neuve !== avant) dire();
  }
  const texte = () => 'Nouvelle version' + (neuve && neuve !== '?' && neuve !== VERSION ? ' ' + neuve : '');
  // Le retour dans un salon passe par l'adresse (?salon=CODE), gardée telle quelle
  function recharger() { try { sessionStorage.removeItem('ghostline:maj'); } catch { /* stockage refusé */ } location.reload(); }
  function montrer(oui) {
    if (!oui) { if (barre) barre.hidden = true; return; }
    if (!barre) {
      const css = document.createElement('style'); css.textContent = '#neuve{position:fixed;left:50%;bottom:calc(.9rem + var(--sb));transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:.9rem;max-width:94vw;background:var(--bande);border-left:.35rem solid var(--acc);padding:.3rem .4rem .3rem 1rem}#neuve b{font-size:1.15rem;white-space:nowrap}#neuve button{min-height:44px;padding:0 1rem;background:var(--creux)}#neuve .oui{background:var(--acc);color:var(--surAcc);font-weight:800}#neuve button{white-space:nowrap;flex:none}@media (max-width:600px){#neuve{width:max-content;gap:.5rem;padding-left:.7rem}#neuve b{font-size:1rem;white-space:normal}#neuve button{padding:0 .75rem}}@media (orientation:landscape) and (max-height:560px){#neuve[data-ou=haut]{left:.4rem;top:.3rem;bottom:auto;transform:none}}';
      barre = document.createElement('div'); barre.id = 'neuve'; barre.setAttribute('role', 'status'); const t = document.createElement('b'), o = document.createElement('button'), n = document.createElement('button'); o.className = 'oui'; o.textContent = 'Recharger'; n.textContent = 'Plus tard'; o.onclick = recharger; n.onclick = () => { cacheA = performance.now(); montrer(false); }; barre.append(t, o, n); document.head.append(css); document.body.append(barre);
    }
    barre.firstChild.textContent = texte(); barre.hidden = false;
  }
  function veiller() { const t = performance.now(), l = libre(); if (!document.hidden && t - essai > (l && !etait ? PATIENCE : RYTHME)) demander(); etait = l; montrer(!!neuve && typeof l === 'string' && t - cacheA > PLUSTARD); if (barre) barre.dataset.ou = l; }
  if (serveur) { setInterval(veiller, 1000); const vite = () => { if (performance.now() - essai > PATIENCE) demander(); }; document.addEventListener('visibilitychange', vite); addEventListener('online', vite); addEventListener('pageshow', vite); }
  return {
    build, demander, recharger, get neuve() { return neuve; }, get texte() { return texte(); }, get nom() { return VERSION + (build ? ` (${build.split('-').pop()})` : ''); },
    // libre() : faux en course ou en salon qui joue, 'barre' là où la bande peut se montrer ('haut' : à l'accueil d'un petit écran, où le bas porte les boutons), vrai si l'écran le propose lui-même
    init(o) { libre = o.libre; dire = o.dire; },
  };
})();
