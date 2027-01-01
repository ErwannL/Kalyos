/* Page « Données et confidentialité » : copie et effacement des données d'un pilote (API export et supprimer de server.js),
   et de ce que garde le navigateur (clés mcia:*, voir scores.js, et ghostline:*, voir secours.js). */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), form = $('f'), buttons = form.querySelectorAll('button');
  const say = (el, text, bad) => { el.textContent = text; el.classList.toggle('mal', !!bad); };
  // Un bouton qui efface demande un second appui dans les 5 secondes
  const twice = (b, question, action) => { const label = b.textContent; let timer = 0; b.onclick = () => { if (!timer) { b.textContent = question; timer = setTimeout(() => { timer = 0; b.textContent = label; }, 5000); return; } clearTimeout(timer); timer = 0; b.textContent = label; action(); }; };
  async function ask(path, done) {
    if (!form.reportValidity()) return; for (const b of buttons) b.disabled = true; say($('etat'), 'Un instant…');
    try {
      const r = await fetch('api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: $('nom').value, code: $('code').value }) }), d = await r.json();
      if (!r.ok) throw new Error(d.error); say($('etat'), done(d));
    } catch (e) { say($('etat'), e instanceof TypeError || e instanceof SyntaxError ? 'Le serveur ne répond pas. Réessaie dans un instant.' : e.message, true); }
    for (const b of buttons) b.disabled = false;
  }
  form.onsubmit = e => {
    e.preventDefault(); ask('export', d => {
      const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' })); a.href = url; a.download = 'ghostline-mes-donnees.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      return 'Tes données sont dans le fichier ghostline-mes-donnees.json.';
    });
  };
  twice($('sup'), 'Appuie encore pour effacer', () => ask('supprimer', () => 'Ton pseudo et tes temps sont effacés du serveur.'));
  twice($('nav'), 'Appuie encore pour effacer', () => {
    try { for (const k of Object.keys(localStorage)) if (/^(mcia|ghostline):/.test(k)) localStorage.removeItem(k); say($('etatNav'), 'Ce navigateur ne garde plus rien du jeu. Ferme les autres onglets de Ghostline, sinon ils peuvent réécrire leurs réglages.'); } catch { say($('etatNav'), 'Le stockage de ce navigateur est inaccessible.', true); }
  });
})();
