#!/usr/bin/env node
/* Contrôles de la mise à jour (maj.sh, install.sh). N'exécute rien du jeu lui-même : il regarde les fichiers et interroge un serveur.
   node sonde.js fichiers DOSSIER          tous les fichiers sont là, entiers, et le JavaScript se lit ; affiche « version empreinte »
   node sonde.js port                      un port libre de cette machine
   node sonde.js attendre URL EMPREINTE S  le serveur répond avec cette version et sert le jeu, en S secondes au plus
   node sonde.js etat URL                  affiche « version empreinte coursesEnSalon »
   node sonde.js compare A B               affiche -1, 0 ou 1 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const non = m => { console.log(m); process.exit(1); }, dodo = ms => new Promise(ok => setTimeout(ok, ms)), VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const lire = async (u, ms = 4000) => { const r = await fetch(u, { signal: AbortSignal.timeout(ms), cache: 'no-store' }); if (!r.ok) throw new Error(u + ' répond ' + r.status); return r; };
const [quoi, a, b, c] = process.argv.slice(2);
const FAIRE = {
  fichiers() {
    let m; try { m = JSON.parse(fs.readFileSync(path.join(a, 'empreintes.json'), 'utf8')); } catch { non('empreintes.json absent ou illisible'); }
    if (!m || !VERSION.test(m.version) || !/^[\w.-]{1,40}$/.test(m.build) || !m.fichiers || !['server.js', 'package.json', 'public/index.html', 'public/sim.js'].every(f => m.fichiers[f])) non('empreintes.json incomplet');
    let p; try { p = JSON.parse(fs.readFileSync(path.join(a, 'package.json'), 'utf8')); } catch { non('package.json absent ou illisible'); } if (p.version !== m.version) non('package.json et empreintes.json n\'ont pas la même version');
    for (const [f, h] of Object.entries(m.fichiers)) {
      if (!/^(server\.js|package\.json|public\/[\w./-]+)$/.test(f) || f.includes('..')) non('nom de fichier refusé : ' + JSON.stringify(f)); let d; try { if (!fs.lstatSync(path.join(a, f)).isFile()) throw 0; d = fs.readFileSync(path.join(a, f)); } catch { non('fichier manquant : ' + f); }
      if (!f.endsWith('.woff2')) d = Buffer.from(d.toString('latin1').replace(/\r\n/g, '\n'), 'latin1'); // fins de ligne Windows : sans importance
      if (crypto.createHash('sha256').update(d).digest('hex') !== h) non('fichier différent de celui de la version : ' + f + ' (envoi incomplet, ou modifié à la main)');
      if (f.endsWith('.js')) { const r = spawnSync(process.execPath, ['--check', path.join(a, f)], { encoding: 'utf8' }); if (r.status !== 0) non('erreur dans ' + f + ' : ' + ((r.stderr || '').match(/\w*Error: .*/) || ['illisible'])[0]); }
    }
    if (!fs.readFileSync(path.join(a, 'public/index.html'), 'utf8').includes(`data-build="${m.build}"`)) non('la page ne porte pas l\'empreinte de la version'); console.log(m.version, m.build);
  },
  port() { const s = require('net').createServer(); s.listen(0, '127.0.0.1', () => { console.log(s.address().port); s.close(); }); },
  async attendre() {
    const fin = Date.now() + c * 1000; let e = 'pas de réponse';
    do {
      try {
        const v = await (await lire(a + '/api/version')).json(); if (v.build !== b) { e = 'une autre version répond'; await dodo(500); continue; }
        const h = await (await lire(a + '/')).text(), js = [...h.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]); if (js.length < 10 || !js.every(u => u.startsWith(`v/${b}/`))) non('page incomplète');
        for (const u of js) await (await lire(a + '/' + u)).arrayBuffer(); const t = await (await lire(a + '/api/board?track=stade', 15000)).json(); if (!Array.isArray(t.times)) non('classement illisible'); return;
      } catch (x) { e = x.cause?.code || x.message; } await dodo(300);
    } while (Date.now() < fin); non(e);
  },
  async etat() { try { const v = await (await lire(a + '/api/version')).json(); console.log(v.version, v.build, Number.isInteger(v.enCourse) ? v.enCourse : 0); } catch (e) { non(e.cause?.code || e.message); } },
  compare() { if (!VERSION.test(a) || !VERSION.test(b)) non('numéro illisible'); const A = a.split('.'), B = b.split('.'); console.log(Math.sign(A[0] - B[0] || A[1] - B[1] || A[2] - B[2])); },
};
if (Object.hasOwn(FAIRE, quoi || '')) Promise.resolve().then(FAIRE[quoi]).catch(e => non(e.message)); else non('commande inconnue');
