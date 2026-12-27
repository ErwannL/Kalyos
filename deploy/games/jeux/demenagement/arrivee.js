// Page d'attente de la nouvelle adresse (jeux.caddy, « Première visite ») : recopie ce que les jeux ont rangé dans le navigateur à
// l'ancienne adresse, puis recharge la page, qui donne alors le jeu. Ce qui existe déjà ici n'est jamais remplacé, et rien
// n'est effacé à l'ancienne adresse.
const ANCIENNE = 'https://games.unicorn-geological.ts.net:10000', FAIT = 'demenagement', ATTENTE = 10000;
const $ = id => document.getElementById(id);

function jouer() {
  document.cookie = 'demenage=1; path=/; max-age=34560000; secure; samesite=lax';
  if (/(?:^|; )demenage=1/.test(document.cookie)) return location.reload();
  const u = new URL(location.href); u.searchParams.set('sans-copie', '1'); location.replace(u); // cookies refusés : sans ceci, la page se rechargerait sans fin
}
function recopier(donnees) {
  // L'entraînement gardé des IA de Ghostline (« mcia:t: ») passe en dernier : c'est le plus gros, et il se refait.
  const dernier = ([k]) => k.startsWith('mcia:t:');
  for (const [k, v] of donnees.sort((a, b) => dernier(a) - dernier(b))) {
    if (typeof k !== 'string' || typeof v !== 'string' || localStorage.getItem(k) !== null) continue;
    try { localStorage.setItem(k, v); } catch (e) { if (!dernier([k])) throw e; }
  }
  localStorage.setItem(FAIT, new Date().toISOString());
}
function demander() {
  $('attente').hidden = false; $('echec').hidden = true;
  const cadre = document.createElement('iframe'); let fini = false;
  const finir = ok => { if (fini) return; fini = true; clearTimeout(minuteur); removeEventListener('message', lire); cadre.remove(); if (ok) return jouer(); $('attente').hidden = true; $('echec').hidden = false; $('encore').focus(); };
  const lire = e => {
    if (e.origin !== ANCIENNE || e.source !== cadre.contentWindow || !Array.isArray(e.data?.donnees)) return;
    try { recopier(e.data.donnees); finir(true); } catch { finir(false); }
  };
  const minuteur = setTimeout(finir, ATTENTE, false);
  addEventListener('message', lire); cadre.src = `${ANCIENNE}/_demenagement/depart.html`; document.body.append(cadre);
}

$('encore').onclick = demander; $('jouer').onclick = jouer;
let fait = false, stockage = true; try { fait = localStorage.getItem(FAIT) !== null; } catch { stockage = false; }
if (fait || !stockage) jouer(); else demander();
