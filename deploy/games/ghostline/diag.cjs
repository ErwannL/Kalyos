/* eslint-disable */
// Diagnostic provisoire, retiré avant la fusion : les tours de smoke.mjs rejoués dans un programme neuf, comme le fait le serveur
const [, , G, laps] = process.argv, fs = require('fs');
const Sim = globalThis.Sim = require(G + '/public/sim.js'), Race = require(G + '/public/race.js');
const [L, S, D, Q] = JSON.parse(fs.readFileSync(laps)), w = ms => new Promise(r => setTimeout(r, ms));
const f = async (l, d) => { const T = Sim.makeTrack(l.track), R = Race.run(T, { t: l.t, r: l.r.slice(), d }); await w(Math.random() * 30); return R.time; };
(async () => { const o = [await f(L, 0), await f(L, 0), await f(S, 0), await f(D, 0), await f(D, 0), await f(Q, 0), await f(Q, 2), await f(Q, 2), await f(Q, 2)];
console.log(o[6] === Q.t && o[7] === Q.t && o[1] === L.t && o[2] === S.t && o[3] === D.t ? 'ok' : 'KO ' + JSON.stringify(o)); })();
