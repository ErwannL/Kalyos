/* Cadence : cale le pas de la simulation (1/60 s) sur les images de l'écran.
   L'image montre un état placé entre les deux derniers pas : à 30, 60 ou 120 images par seconde, l'écart avec le dernier pas est constant, au hasard du départ
   (jusqu'à 17 ms de retard sur la commande). On glisse de moins de 0,5 % jusqu'à montrer presque le dernier pas. Autres cadences, ou cadence instable : rien ne change. */
const Cadence = (() => {
  const P = 1 / 60; let moy = 0, stable = 0;
  return {
    remettre() { moy = stable = 0; },
    // phase : reste de temps après les pas entiers (s) ; dt : durée de l'image (s). Rend le temps à ajouter (s)
    caler(phase, dt) {
      if (!(dt > .004 && dt < .05)) { stable = 0; return 0; } if (!moy || Math.abs(dt - moy) > moy * .3) { if (stable < 20 || !moy) moy = dt; stable = 0; return 0; } // une image perdue : on attend que la cadence revienne
      moy += (dt - moy) * .04; if (++stable < 20) return 0; const n = moy / P, deux = n < .75, r = n * (deux ? 2 : 1); if (Math.abs(r - Math.round(r)) > .008 * r || r < .9) return 0;
      const p = deux ? P / 2 : P, but = p - P * .12, e = but - phase % p, lim = dt * .004; return Math.max(-lim, Math.min(lim, e * .03));
    },
  };
})();
if (typeof module !== 'undefined') module.exports = Cadence;
