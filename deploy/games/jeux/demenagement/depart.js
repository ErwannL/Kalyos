// Ouverte dans un cadre invisible par arrivee.js : lui donne ce que les jeux ont rangé ici. Seule la nouvelle adresse peut
// ouvrir ce cadre (frame-ancestors, dans jeux.caddy) et lire ce message (deuxième argument).
let donnees = null;
try { donnees = Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]); } catch { /* stockage refusé : la page d'attente propose la suite */ }
parent.postMessage({ donnees }, 'https://kalyos.unicorn-geological.ts.net');
