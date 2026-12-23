/* Tri des instances : seules celles que les caméras voient partent à la carte graphique.
   Concerne les gros lots immobiles et sans ombre. Un lot qu'un décor se met à bouger (setMatrixAt) quitte le tri tout seul. */
const Tri = (() => {
  'use strict';
  const MARGE = .17, S = new THREE.Vector3(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), M = new THREE.Matrix4();
  const instancies = g => Object.values(g.attributes).filter(a => a.isInstancedBufferAttribute);

  return function (grp, brume = 1e9) { // brume : distance où tout ce qui y est sensible a disparu
    const lots = [], usage = new Map(); let vues = [];
    grp.traverse(m => { if (m.geometry) usage.set(m.geometry, (usage.get(m.geometry) || 0) + 1); });
    grp.traverse(m => {
      if (!m.isInstancedMesh || m.castShadow || m.count < 12 || m.userData.mobile || m.instanceMatrix.usage === THREE.DynamicDrawUsage) return;
      const g = m.geometry, extra = instancies(g), sommets = g.index ? g.index.count : g.attributes.position.count; if (sommets / 3 * m.count < 12000 || (extra.length && usage.get(g) > 1) || extra.some(a => a.usage === THREE.DynamicDrawUsage)) return;
      if (!g.boundingSphere) g.computeBoundingSphere(); const n = m.userData.full || m.count, b = g.boundingSphere, sph = new Float32Array(n * 4);
      const listes = [m.instanceMatrix, m.instanceColor, ...extra].filter(Boolean).map(a => ({ a, src: a.array.slice(), k: a.itemSize }));
      for (let i = 0; i < n; i++) { M.fromArray(listes[0].src, i * 16); M.decompose(V, Q, S); V.copy(b.center).applyMatrix4(M); sph.set([V.x, V.y, V.z, b.radius * Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) + (m.userData.debord || 1.5)], i * 4); }
      const lot = { m, n, max: m.material.fog === false ? 1e9 : brume, bord: m.userData.debord || 1.5, lim: m.count, sph, listes, vus: new Int32Array(n).fill(-1), nb: -1 }; lots.push(lot); m.userData.tri = lot;
      m.setMatrixAt = function (i, mat) { sortir(lot); this.setMatrixAt(i, mat); };
    });
    function sortir(lot) { const { m } = lot, i = lots.indexOf(lot); if (i < 0) return; lots.splice(i, 1); delete m.setMatrixAt; delete m.userData.tri; for (const l of lot.listes) { l.a.array.set(l.src); l.a.updateRange.count = -1; l.a.needsUpdate = true; } m.count = lot.lim; }

    // Pour chaque caméra : les deux plans de côté, un peu écartés, et leur image dans le miroir de la route
    function plans(cam) {
      const a = Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect * (cam.view && cam.view.enabled ? 1.7 : 1)) + MARGE), p = cam.position, L = [];
      for (const s of [1, -1]) { const v = new THREE.Vector3(s * Math.cos(a), 0, -Math.sin(a)).applyQuaternion(cam.quaternion); L.push([v.x, v.y, v.z, -(v.x * p.x + v.y * p.y + v.z * p.z)]); }
      return { p: p.clone(), q: cam.quaternion.clone(), f: cam.fov * cam.aspect, L };
    }
    const bouge = (v, c) => v.p.distanceToSquared(c.position) > 1.2 || Math.abs(v.q.dot(c.quaternion)) < .9996 || Math.abs(v.f - c.fov * c.aspect) > 3;
    return {
      lots, limite(m, n) { const l = m.userData.tri; if (!l) return false; l.lim = n; vues = []; return true; },
      maj(cams, miroir) {
        if (vues.length === cams.length && !cams.some((c, i) => bouge(vues[i], c))) return; vues = cams.map(plans);
        for (const l of lots) {
          const { sph, vus } = l; let k = 0, change = false;
          for (let i = 0; i < l.lim; i++) {
            const o = i * 4, x = sph[o], y = sph[o + 1], z = sph[o + 2], r = -sph[o + 3]; let ok = false; const vrai = -r - l.bord, portee = Math.min(l.max + vrai, vrai * 340), p2 = portee * portee; // plus loin, il ferait moins de deux points à l'écran
            for (const { p, L: [a, b] } of vues) { if ((p.x - x) ** 2 + (p.z - z) ** 2 > p2) continue; if ((a[0] * x + a[1] * y + a[2] * z + a[3] > r && b[0] * x + b[1] * y + b[2] * z + b[3] > r) || (miroir && a[0] * x - a[1] * y + a[2] * z + a[3] > r && b[0] * x - b[1] * y + b[2] * z + b[3] > r)) { ok = true; break; } }
            if (ok) { if (vus[k] !== i) { vus[k] = i; change = true; } k++; }
          }
          if (change) for (const { a, src, k: t } of l.listes) { const d = a.array; for (let i = 0; i < k; i++) { const u = vus[i] * t, w = i * t; for (let j = 0; j < t; j++) d[w + j] = src[u + j]; } a.updateRange.count = Math.max(1, k * t); a.needsUpdate = true; }
          l.m.count = k; l.m.userData.vide = !k;
        }
      },
    };
  };
})();
