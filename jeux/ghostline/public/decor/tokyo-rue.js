/* La rue de Tokyo : boutiques creusées en vraie 3D, enseignes, écrans, poteaux, mobilier, portiques, pluie.
   Repère des modèles : x le long de la façade, y vers le haut, +z vers la route.
   1. Modele : petit atelier de formes rapide    2. lettres en relief    3. boutiques
   4. enseignes et câbles (géométrie posée)      5. mobilier             6. pluie, vapeur, écrans    7. mise en place */
(() => {
  /* ================= 1. ATELIER ================= */
  // Aspect d'une pièce. em : lumière émise ; anim : 1.x clignote, 2.x néon qui grésille, 3.x chenillard, 4.x pulsation, 5.x arc-en-ciel, 6.x feu tricolore ;
  // tint : prend la couleur de l'instance ; vent : 0 à 3 (3 cm par cran)
  const st = (hex, o = {}) => {
    const c = new THREE.Color(hex).convertSRGBToLinear();
    return { r: c.r, g: c.g, b: c.b, em: 0, anim: 0, tint: 0, rough: 0.7, metal: 0, vent: 0, ...o };
  };
  const X = new THREE.Vector3(),
    Y = new THREE.Vector3(),
    Z = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0);

  class Modele {
    constructor() {
      this.p = [];
      this.n = [];
      this.c = [];
      this.a = [];
      this.i = [];
      this.m = new THREE.Matrix4();
      this.k = new THREE.Matrix3();
    }
    get nb() {
      return this.p.length / 3;
    }
    get tri() {
      return this.i.length / 3;
    }
    // Dessine f() dans un repère déplacé, tourné et mis à l'échelle
    dans(x, y, z, ry, f, { rx = 0, rz = 0, s = 1, sx = s, sy = s, sz = s } = {}) {
      const old = this.m,
        q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
      return this.avec(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)).premultiply(old), f);
    }
    avec(m, f) {
      const old = this.m;
      this.m = m;
      this.k.getNormalMatrix(m);
      f(this);
      this.m = old;
      this.k.getNormalMatrix(old);
      return this;
    }
    v(S, x, y, z, nx, ny, nz) {
      const e = this.m.elements,
        k = this.k.elements;
      const a = k[0] * nx + k[3] * ny + k[6] * nz,
        b = k[1] * nx + k[4] * ny + k[7] * nz,
        c = k[2] * nx + k[5] * ny + k[8] * nz,
        l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
      if (a === 0 && b === 0 && c === 0) return this.v(S, x, y, z, 0, 1, 0); // face sans aire : une normale nulle éblouirait tout l'écran
      this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      this.n.push(a * l, b * l, c * l);
      this.c.push(S.r, S.g, S.b, S.tint);
      this.a.push(S.em, S.anim, Math.min(0.99, S.rough) + 2 * S.vent, S.metal);
      return this.p.length / 3 - 1;
    }
    // Face plane : points [x, y, z] dans l'ordre du contour, normale n ; le sens est corrigé tout seul
    face(S, P, n) {
      const [A, B, C] = P,
        ux = B[0] - A[0],
        uy = B[1] - A[1],
        uz = B[2] - A[2],
        wx = C[0] - A[0],
        wy = C[1] - A[1],
        wz = C[2] - A[2];
      const d = (uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2],
        o = this.nb;
      for (const q of P) this.v(S, q[0], q[1], q[2], n[0], n[1], n[2]);
      for (let j = 2; j < P.length; j++) d >= 0 ? this.i.push(o, o + j - 1, o + j) : this.i.push(o, o + j, o + j - 1);
      return this;
    }
    // Rectangle qui regarde vers +z (ou -z si dos)
    plaque(S, l, h, x, y, z, dos) {
      const a = l / 2,
        b = h / 2;
      return this.face(
        S,
        [
          [x - a, y - b, z],
          [x + a, y - b, z],
          [x + a, y + b, z],
          [x - a, y + b, z],
        ],
        [0, 0, dos ? -1 : 1],
      );
    }
    // Sol ou plafond
    dalle(S, l, w, x, y, z, bas) {
      const a = l / 2,
        b = w / 2;
      return this.face(
        S,
        [
          [x - a, y, z - b],
          [x + a, y, z - b],
          [x + a, y, z + b],
          [x - a, y, z + b],
        ],
        [0, bas ? -1 : 1, 0],
      );
    }
    // Boîte ; b : arêtes biseautées. faces : lettres à dessiner (g d bas haut arrière avant = 'gdbhra')
    bloc(S, l, h, w, x, y, z, b = 0, faces = 'gdbhra') {
      const A = [l / 2, h / 2, w / 2],
        C = [x, y, z],
        at = (sx, sy, sz, k) => [
          C[0] + sx * (A[0] - (k === 0 ? 0 : b)),
          C[1] + sy * (A[1] - (k === 1 ? 0 : b)),
          C[2] + sz * (A[2] - (k === 2 ? 0 : b)),
        ];
      const nom = ['gd', 'bh', 'ra'];
      for (let k = 0; k < 3; k++)
        for (const s of [-1, 1]) {
          if (!faces.includes(nom[k][s > 0 ? 1 : 0])) continue;
          const P = [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ].map(([u, v]) => {
              const q = [0, 0, 0];
              q[k] = s;
              q[(k + 1) % 3] = u;
              q[(k + 2) % 3] = v;
              return at(...q, k);
            }),
            n = [0, 0, 0];
          n[k] = s;
          this.face(S, P, n);
        }
      if (b) {
        const R = Math.SQRT1_2,
          T = 1 / Math.sqrt(3);
        for (let k = 0; k < 3; k++)
          for (const u of [-1, 1])
            for (const v of [-1, 1]) {
              // arêtes parallèles à l'axe k
              const i = (k + 1) % 3,
                j = (k + 2) % 3,
                q = (e) => {
                  const o = [0, 0, 0];
                  o[k] = e;
                  o[i] = u;
                  o[j] = v;
                  return o;
                },
                n = [0, 0, 0];
              n[i] = u * R;
              n[j] = v * R;
              this.face(S, [at(...q(-1), i), at(...q(1), i), at(...q(1), j), at(...q(-1), j)], n);
            }
        for (const u of [-1, 1])
          for (const v of [-1, 1])
            for (const w2 of [-1, 1]) this.face(S, [at(u, v, w2, 0), at(u, v, w2, 1), at(u, v, w2, 2)], [u * T, v * T, w2 * T]);
      }
      return this;
    }
    // Article posé sur une étagère : quatre faces utiles seulement
    article(S, l, h, w, x, y, z) {
      return this.bloc(S, l, h, w, x, y + h / 2, z, 0, 'gdha');
    }
    // Tige ronde entre deux points
    tige(S, A, B, r, n = 6, r2 = r, bouts = false) {
      X.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      X.normalize();
      Y.crossVectors(Math.abs(X.y) > 0.9 ? Z.set(1, 0, 0) : UP, X).normalize();
      Z.crossVectors(X, Y);
      const o = this.nb,
        [ux, uy, uz] = [Y.x, Y.y, Y.z],
        [wx, wy, wz] = [Z.x, Z.y, Z.z],
        [dx, dy, dz] = [X.x, X.y, X.z];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          nx = ux * c + wx * s,
          ny = uy * c + wy * s,
          nz = uz * c + wz * s;
        this.v(S, A[0] + nx * r, A[1] + ny * r, A[2] + nz * r, nx, ny, nz);
        this.v(S, B[0] + nx * r2, B[1] + ny * r2, B[2] + nz * r2, nx, ny, nz);
      }
      for (let i = 0; i < n; i++) {
        const k = o + i * 2;
        this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
      if (bouts)
        for (const [P, R, s] of [
          [A, r, -1],
          [B, r2, 1],
        ]) {
          const L = [];
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2,
              c = Math.cos(a) * R,
              q = Math.sin(a) * R;
            L.push([P[0] + ux * c + wx * q, P[1] + uy * c + wy * q, P[2] + uz * c + wz * q]);
          }
          this.face(S, L, [dx * s, dy * s, dz * s]);
        }
      return this;
    }
    cable(S, P, r, n = 5) {
      for (let k = 1; k < P.length; k++) this.tige(S, P[k - 1], P[k], r, n);
      return this;
    }
    // Solide de révolution autour de y : profil [[rayon, hauteur], ...] de bas en haut
    tour(S, P, x, y, z, n = 12) {
      const N = [];
      for (let k = 1; k < P.length; k++) {
        const a = P[k][0] - P[k - 1][0],
          b = P[k][1] - P[k - 1][1],
          l = Math.hypot(a, b) || 1;
        N.push([b / l, -a / l]);
      }
      for (let k = 0; k < N.length; k++) {
        const lisse = (q, m) => (q && q[0] * m[0] + q[1] * m[1] > 0.7 ? [q[0] + m[0], q[1] + m[1]] : m),
          n0 = lisse(N[k - 1], N[k]),
          n1 = lisse(N[k + 1], N[k]),
          [r0, y0] = P[k],
          [r1, y1] = P[k + 1],
          o = this.nb;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2,
            c = Math.cos(a),
            s = Math.sin(a);
          this.v(S, x + c * r0, y + y0, z + s * r0, c * n0[0], n0[1], s * n0[0]);
          this.v(S, x + c * r1, y + y1, z + s * r1, c * n1[0], n1[1], s * n1[0]);
        }
        for (let i = 0; i < n; i++) {
          const q = o + i * 2;
          if (r0 > 1e-4) this.i.push(q, q + 1, q + 2);
          if (r1 > 1e-4) this.i.push(q + 1, q + 3, q + 2);
        }
      }
      return this;
    }
    cyl(S, r, h, x, y, z, n = 12, r2 = r) {
      return this.tour(
        S,
        [
          [0, 0],
          [r, 0],
          [r2, h],
          [0, h],
        ],
        x,
        y,
        z,
        n,
      );
    }
    boule(S, a, b, c, x, y, z, nu = 10, nv = 6) {
      const o = this.nb;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = (i / nu) * Math.PI * 2,
            v = (j / nv) * Math.PI,
            s = Math.sin(v),
            q = [Math.cos(u) * s, Math.cos(v), Math.sin(u) * s];
          this.v(S, x + q[0] * a, y + q[1] * b, z + q[2] * c, q[0] / a, q[1] / b, q[2] / c);
        }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const k = o + j * (nu + 1) + i,
            l = k + nu + 1;
          if (j) this.i.push(k, k + 1, l);
          if (j < nv - 1) this.i.push(k + 1, l + 1, l);
        }
      return this;
    }
    // Anneau dans le plan xy
    tore(S, R, r, x, y, z, nu = 18, nv = 6) {
      const o = this.nb;
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = (i / nu) * Math.PI * 2,
            v = (j / nv) * Math.PI * 2,
            c = Math.cos(v),
            q = [Math.cos(u) * c, Math.sin(u) * c, Math.sin(v)];
          this.v(S, x + Math.cos(u) * R + q[0] * r, y + Math.sin(u) * R + q[1] * r, z + q[2] * r, ...q);
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const k = o + i * (nv + 1) + j,
            l = k + nv + 1;
          this.i.push(k, l, k + 1, k + 1, l, l + 1);
        }
      return this;
    }
    // Tissu pendu, plissé, visible des deux côtés
    tissu(S, l, h, x, y, z, plis = 2, amp = 0.03, nu = 8, nv = 3) {
      for (const s of [1, -1]) {
        const o = this.nb;
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i <= nu; i++) {
            const u = i / nu,
              v = j / nv,
              w = u * plis * Math.PI * 2,
              d = (Math.cos(w) * amp * v * plis * 6.28) / l;
            this.v({ ...S, vent: v > 0.4 ? S.vent : 0 }, x + (u - 0.5) * l, y - v * h, z + Math.sin(w) * amp * v + s * 0.004, -d * s, 0, s);
          }
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const k = o + j * (nu + 1) + i,
              q = k + nu + 1;
            s > 0 ? this.i.push(k, q, k + 1, k + 1, q, q + 1) : this.i.push(k, k + 1, q, k + 1, q + 1, q);
          }
      }
      return this;
    }
    // Cadre de tubes (néon) dans le plan xy
    cadre(S, l, h, x, y, z, r, n = 6) {
      const a = l / 2,
        b = h / 2,
        P = [
          [x - a, y - b, z],
          [x + a, y - b, z],
          [x + a, y + b, z],
          [x - a, y + b, z],
        ];
      for (let k = 0; k < 4; k++) {
        this.tige(S, P[k], P[(k + 1) % 4], r, n);
        this.boule(S, r, r, r, ...P[k], 6, 4);
      }
      return this;
    }
    /* Lumière d'une pièce, calculée une fois pour toutes sur les sommets ajoutés depuis `debut`.
       lampes : [x, y, z, force] ; teinte : couleur de la lumière */
    eclairer(debut, lampes, amb = 0.16, teinte = [1, 1, 1]) {
      for (let k = debut; k < this.nb; k++) {
        if (this.a[k * 4] > 0.3) continue;
        const [x, y, z] = [this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]],
          [a, b, c] = [this.n[k * 3], this.n[k * 3 + 1], this.n[k * 3 + 2]];
        if (Math.abs(x) > 3.4 && x * a > 0) continue;
        /* murs extérieurs */ let e = amb * (0.55 + 0.45 * Math.min(1, y / 1.6));
        for (const [lx, ly, lz, f] of lampes) {
          const dx = lx - x,
            dy = ly - y,
            dz = lz - z,
            d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          e += (f * Math.max(0, ((dx * a + dy * b + dz * c) / d) * 0.75 + 0.25)) / (1 + d * d * 0.32);
        }
        this.a[k * 4] += e;
        for (let j = 0; j < 3; j++) this.c[k * 4 + j] = Math.min(1, this.c[k * 4 + j] * teinte[j]);
      }
      return this;
    }
    sortie() {
      const g = new THREE.BufferGeometry(),
        n = this.nb,
        N = new Int8Array(n * 4),
        C = new Uint16Array(n * 4);
      for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) N[k * 4 + j] = Math.round(this.n[k * 3 + j] * 127);
      for (let k = 0; k < C.length; k++) C[k] = Math.round(Math.min(1, this.c[k]) * 65535);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
      g.setAttribute('teinte', new THREE.BufferAttribute(C, 4, true));
      g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(this.a), 4));
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
      return g;
    }
  }

  // Matière unique de toute la rue : couleur, rugosité, métal, lumière et animation par sommet
  // Deux exemplaires : three r128 ne distingue pas, pour une même matière, les objets avec et sans couleur d'instance
  const matRue = [];
  function matiere(teintee = 0) {
    if (matRue[teintee]) return matRue[teintee];
    // 0 : sans couleur d'instance, 1 : avec, 2 et 3 : pareil mais hors brume (monuments lointains)
    const m = (matRue[teintee] = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: 0.6, fog: teintee < 2 }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = Decor.time;
      s.vertexShader =
        `attribute vec4 teinte,aux;uniform float uT;varying vec3 vCol,vMat;\n` +
        s.vertexShader
          .replace(
            '#include <color_vertex>',
            `vCol=teinte.rgb;float pi=0.;
          #ifdef USE_INSTANCING
          pi=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.219);
          #endif
          #ifdef USE_INSTANCING_COLOR
          vColor=vec3(1.);vCol*=mix(vec3(1.),instanceColor,teinte.a);
          #endif
          float em=aux.x,an=floor(aux.y),f=fract(aux.y);
          if(an==1.)em*=.1+.9*step(.35,fract(uT*.7+f+pi));
          else if(an==2.)em*=1.-.85*step(.8,fract(sin(floor(uT*14.+f*50.)*12.9898+f*7.)*43758.5))*step(.6,fract(uT*.13+f+pi));
          else if(an==3.)em*=.2+1.1*step(.62,fract(f-uT*1.5));
          else if(an==4.)em*=.6+.4*sin(uT*3.+(f+pi)*6.283);
          else if(an==5.)vCol=.12+.88*pow(.5+.5*cos(6.283*(vec3(0.,.33,.67)+f+pi+uT*.35)),vec3(2.));
          else if(an==6.){float c=fract(uT/16.+pi),g=step(c,.5),j=step(.5,c)*step(c,.6);em*=f<.2?g:f<.5?j:1.-g-j;em+=.03;}
          vMat=vec3(em,min(1.,mod(aux.z,2.)),aux.w);`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
          float ve=floor(aux.z*.5);if(ve>0.){float q=position.x*1.3+position.y*.9+pi*40.;transformed.z+=ve*.03*sin(uT*1.9+q);transformed.x+=ve*.012*sin(uT*2.7+q*1.4);}`,
          );
      s.fragmentShader =
        'varying vec3 vCol,vMat;\n' +
        s.fragmentShader
          .replace('#include <color_fragment>', 'diffuseColor.rgb*=vCol;')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vMat.y;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.z;')
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vCol*vMat.x;');
    };
    m.customProgramCacheKey = () => 'rue' + (teintee < 2 ? '' : 'L');
    return Decor.vecu(m, { ancre: 'diffuseColor.rgb*=vCol;', rug: 'vMat.y', met: 'vMat.z', lum: 'vMat.x', rugo: 'float roughnessFactor=vMat.y;' });
  }

  /* ================= 2. LETTRES EN RELIEF ================= */
  const GL = new Map(),
    CASES = [
      [],
      [[3, 2]],
      [[2, 1]],
      [[3, 1]],
      [[1, 0]],
      [
        [3, 2],
        [1, 0],
      ],
      [[2, 0]],
      [[3, 0]],
      [[0, 3]],
      [[0, 2]],
      [
        [0, 3],
        [2, 1],
      ],
      [[0, 1]],
      [[1, 3]],
      [[1, 2]],
      [[2, 3]],
      [],
    ];
  let police = '',
    toile = null;
  // Contours d'un caractère : dessin sur une toile, suivi du bord, simplification, découpe en triangles
  function lettre(ch) {
    if (GL.has(ch)) return GL.get(ch);
    const N = 72;
    if (!toile) {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      toile = c.getContext('2d', { willReadFrequently: true });
    }
    const g = toile;
    g.fillStyle = '#000';
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#fff';
    g.font = `60px ${police}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, N / 2, N / 2 + 2);
    const D = g.getImageData(0, 0, N, N).data,
      val = (x, y) => (x < 1 || y < 1 || x > N - 2 || y > N - 2 ? 0 : D[(y * N + x) * 4]),
      next = new Map(),
      pt = new Map(),
      SEUIL = 110;
    for (let y = 0; y < N - 1; y++)
      for (let x = 0; x < N - 1; x++) {
        const a = val(x, y),
          b = val(x + 1, y),
          c = val(x + 1, y + 1),
          d = val(x, y + 1),
          k = (a > SEUIL ? 8 : 0) | (b > SEUIL ? 4 : 0) | (c > SEUIL ? 2 : 0) | (d > SEUIL ? 1 : 0);
        if (!k || k === 15) continue;
        const bord = (e) => {
          const f = (p, q) => (SEUIL - p) / (q - p),
            id = e === 0 ? (y * N + x) * 2 : e === 2 ? ((y + 1) * N + x) * 2 : e === 3 ? (y * N + x) * 2 + 1 : (y * N + x + 1) * 2 + 1;
          if (!pt.has(id))
            pt.set(id, e === 0 ? [x + f(a, b), y] : e === 2 ? [x + f(d, c), y + 1] : e === 3 ? [x, y + f(a, d)] : [x + 1, y + f(b, c)]);
          return id;
        };
        for (const [u, v] of CASES[k]) next.set(bord(u), bord(v));
      }
    const boucles = [];
    while (next.size) {
      let k = next.keys().next().value;
      const L = [];
      while (next.has(k)) {
        L.push(pt.get(k));
        const q = next.get(k);
        next.delete(k);
        k = q;
      }
      if (L.length > 5) boucles.push(L);
    }
    const simple = (L, i, j, tol, out) => {
      let m = 0,
        q = 0;
      const [ax, ay] = L[i],
        [bx, by] = L[j % L.length],
        l = Math.hypot(bx - ax, by - ay) || 1;
      for (let k = i + 1; k < j; k++) {
        const d = l < 0.01 ? Math.hypot(L[k][0] - ax, L[k][1] - ay) : Math.abs((bx - ax) * (L[k][1] - ay) - (by - ay) * (L[k][0] - ax)) / l;
        if (d > m) {
          m = d;
          q = k;
        }
      }
      if (m > tol) {
        simple(L, i, q, tol, out);
        simple(L, q, j, tol, out);
      } else out.push(L[i]);
    };
    const aire = (L) => {
        let s = 0;
        L.forEach((p, i) => {
          const q = L[(i + 1) % L.length];
          s += p[0] * q[1] - q[0] * p[1];
        });
        return s / 2;
      },
      dedans = (p, L) => {
        let r = false;
        for (let i = 0, j = L.length - 1; i < L.length; j = i++)
          if (L[i][1] > p[1] !== L[j][1] > p[1] && p[0] < ((L[j][0] - L[i][0]) * (p[1] - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) r = !r;
        return r;
      };
    let F = boucles
      .map((L) => {
        const o = [],
          h = L.length >> 1;
        simple(L, 0, h, 0.75, o);
        simple(L, h, L.length, 0.75, o);
        return o.map(([x, y]) => [(x - N / 2) / 60, (N / 2 - y) / 60]);
      })
      .filter((L) => L.length > 2 && Math.abs(aire(L)) > 0.0012);
    const signe = Math.sign(F.reduce((m, L) => (Math.abs(aire(L)) > Math.abs(m) ? aire(L) : m), 0)),
      P = [],
      tris = [],
      pleins = F.filter((L) => aire(L) * signe > 0),
      trous = F.filter((L) => aire(L) * signe < 0),
      v2 = (L) => L.map((p) => new THREE.Vector2(...p));
    for (const L of pleins) {
      const H = trous.filter((t) => dedans(t[0], L)),
        o = P.length;
      P.push(...L);
      for (const h of H) P.push(...h);
      try {
        for (const t of THREE.ShapeUtils.triangulateShape(v2(L), H.map(v2))) tris.push(t.map((i) => i + o));
      } catch (e) {
        /* forme refusée : caractère sans face */
      }
    }
    const G = { F, P, tris, signe };
    GL.set(ch, G);
    return G;
  }
  // Lettre épaisse : face lumineuse S, tranche T
  Modele.prototype.lettre = function (S, T, ch, t, ep, x, y, z, couchee) {
    const G = lettre(ch),
      R = couchee ? (p) => [p[1], -p[0]] : (p) => p,
      o = this.nb;
    for (const p of G.P) {
      const [a, b] = R(p);
      this.v(S, x + a * t, y + b * t, z + ep, 0, 0, 1);
    }
    for (const [a, b, c] of G.tris) {
      const [A, B, C] = [G.P[a], G.P[b], G.P[c]],
        d = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      d > 0 ? this.i.push(o + a, o + b, o + c) : this.i.push(o + a, o + c, o + b);
    }
    if (T)
      for (const L of G.F)
        for (let i = 0; i < L.length; i++) {
          const a = R(L[i]),
            b = R(L[(i + 1) % L.length]),
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
            n = [((b[1] - a[1]) / l) * G.signe, (-(b[0] - a[0]) / l) * G.signe, 0];
          this.face(
            T,
            [
              [x + a[0] * t, y + a[1] * t, z],
              [x + b[0] * t, y + b[1] * t, z],
              [x + b[0] * t, y + b[1] * t, z + ep],
              [x + a[0] * t, y + a[1] * t, z + ep],
            ],
            n,
          );
        }
    return this;
  };
  // Lettre dessinée par un tube de néon qui suit le contour
  Modele.prototype.neon = function (S, ch, t, r, x, y, z, couchee) {
    const R = couchee ? (p) => [p[1], -p[0]] : (p) => p;
    for (const L of lettre(ch).F)
      for (let i = 0; i < L.length; i++) {
        const a = R(L[i]),
          b = R(L[(i + 1) % L.length]);
        this.tige(S, [x + a[0] * t, y + a[1] * t, z], [x + b[0] * t, y + b[1] * t, z], r, 3);
      }
    return this;
  };
  // Mot horizontal centré, ou vertical ; f(ch, x, y, couchee)
  const mot = (t, pas, vertical, f) =>
    [...t].forEach((ch, k) => {
      const d = (k - ([...t].length - 1) / 2) * pas;
      f(ch, vertical ? 0 : d, vertical ? -d : 0, vertical && ch === 'ー');
    });

  /* ================= 3. BOUTIQUES =================
     Largeur 7 m, vitrine à z = 1,2, façade de l'immeuble à z = 0, fond de la pièce à z = -2,4.
     La pièce passe derrière le mur de l'immeuble grâce à deux passes de masque (voir masques()). */
  const AV = 1.2,
    AR = -2.4,
    LARG = 7,
    OUV = 3.2,
    HAUT = 2.72;
  const K = {}; // couleurs courantes, créées au premier appel
  function couleurs() {
    if (K.alu) return K;
    const met = { rough: 0.35, metal: 0.8 };
    return Object.assign(K, {
      alu: st('#9aa0aa', met),
      acier: st('#5b616c', met),
      noir: st('#14151a', { rough: 0.5 }),
      gris: st('#4a4d57'),
      beton: st('#7c7b82', { rough: 0.9 }),
      blanc: st('#e8e6e0'),
      bois: st('#7a4a26', { rough: 0.6 }),
      boisS: st('#3b2115', { rough: 0.6 }),
      boisC: st('#b98550', { rough: 0.55 }),
      rouge: st('#b3151b', { rough: 0.45 }),
      creme: st('#efe3c8'),
      cuivre: st('#b4622c', met),
      peau: st('#d9a37c'),
      peau2: st('#b9835f'),
      chev: st('#17120f', { rough: 0.5 }),
      carton: st('#a37a4a'),
      vert: st('#2f7d3f', { rough: 0.8 }),
      vertF: st('#1d4d2a', { rough: 0.8 }),
      lampe: st('#fff4de', { em: 3 }),
      lampeF: st('#e6f2ff', { em: 2.6 }),
      lampeO: st('#ffb45e', { em: 3 }),
      caout: st('#101114', { rough: 0.85 }),
      jaune: st('#e8b51e', { rough: 0.5 }),
      bleu: st('#1f4f9c', { rough: 0.5 }),
      goods: ['#d8342c', '#2f9e5b', '#f2b632', '#2f62c4', '#f4f1ea', '#ef7a1c', '#7a3fb0', '#ef6fa0', '#46b8c8', '#8a5a34'].map((c) =>
        st(c, { rough: 0.4 }),
      ),
      boissons: ['#d8342c', '#2f62c4', '#f4f1ea', '#1d6b3a', '#f2b632', '#5a2f1a', '#ef7a1c', '#39b4d8'].map((c) =>
        st(c, { rough: 0.25, metal: 0.3, em: 0.55 }),
      ),
      habits: ['#26324a', '#6a2431', '#3d4a3a', '#c8b89a', '#4b3a63', '#a8432a', '#20262c', '#4c7a94'].map((c) => st(c)),
      fleurs: ['#ff5f8f', '#ffd23f', '#fff4f4', '#b04be8', '#ff7a3d', '#e02a3c', '#7fa8ff'].map((c) => st(c)),
    });
  }
  const pris = (r, L) => L[Math.floor(r() * L.length)];

  /* Personnage regardant vers +z. o : haut, bas, peau, assis, bras ('devant' | 'long' | 'leve'), toque, tablier */
  function perso(m, x, y, z, ry, o) {
    const H = o.haut || K.habits[0],
      B = o.bas || K.noir,
      P = o.peau || K.peau;
    m.dans(x, y, z, ry, () => {
      const a = o.assis ? 0.46 : 0.86; // hauteur du bassin
      for (const s of [1, -1]) {
        if (o.assis) {
          m.tige(B, [s * 0.1, a + 0.03, 0], [s * 0.13, a + 0.02, 0.4], 0.085, 7, 0.065);
          m.tige(B, [s * 0.13, a + 0.02, 0.4], [s * 0.13, 0.06, 0.42], 0.062, 6, 0.05);
          m.bloc(K.noir, 0.1, 0.08, 0.24, s * 0.13, 0.05, 0.47, 0.02);
        } else {
          m.tige(B, [s * 0.1, a, 0], [s * 0.115, 0.47, 0.02], 0.09, 7, 0.065);
          m.tige(B, [s * 0.115, 0.47, 0.02], [s * 0.12, 0.06, -0.01], 0.063, 6, 0.048);
          m.bloc(K.noir, 0.1, 0.09, 0.27, s * 0.12, 0.045, 0.05, 0.02);
        }
      }
      m.dans(
        0,
        a - 0.04,
        0,
        0,
        () =>
          m.tour(
            H,
            [
              [0, 0],
              [0.17, 0.02],
              [0.155, 0.2],
              [0.185, 0.42],
              [0.17, 0.54],
              [0.07, 0.6],
              [0, 0.61],
            ],
            0,
            0,
            0,
            10,
          ),
        { sz: 0.68, sx: 1.08 },
      );
      const e = a + 0.46;
      for (const s of [1, -1]) {
        const E = [s * 0.2, e, 0];
        let C, M2;
        if (o.bras === 'devant') {
          C = [s * 0.25, e - 0.25, 0.08];
          M2 = [s * 0.13, e - 0.24, 0.34];
        } else if (o.bras === 'leve' && s > 0) {
          C = [0.3, e - 0.05, 0.2];
          M2 = [0.22, e + 0.2, 0.32];
        } else {
          C = [s * 0.25, e - 0.28, -0.01];
          M2 = [s * 0.23, e - 0.53, 0.06];
        }
        m.boule(H, 0.062, 0.062, 0.062, ...E, 7, 5);
        m.tige(H, E, C, 0.055, 6, 0.046);
        m.boule(H, 0.046, 0.046, 0.046, ...C, 6, 4);
        m.tige(H, C, M2, 0.044, 6, 0.034);
        m.boule(P, 0.042, 0.05, 0.045, ...M2, 6, 4);
      }
      m.tige(P, [0, a + 0.52, 0], [0, a + 0.64, 0.01], 0.05, 7);
      const t = a + 0.735;
      m.boule(P, 0.088, 0.115, 0.1, 0, t, 0.015, 10, 8);
      m.boule(K.chev, 0.098, 0.11, 0.108, 0, t + 0.03, -0.02, 10, 7);
      m.boule(P, 0.012, 0.018, 0.02, 0, t - 0.01, 0.115, 5, 4);
      if (o.toque) m.cyl(o.toque, 0.1, 0.1, 0, t + 0.05, 0, 10, 0.11);
      if (o.tablier) {
        m.bloc(o.tablier, 0.3, 0.42, 0.02, 0, a + 0.18, 0.135, 0.005);
        m.bloc(o.tablier, 0.34, 0.4, 0.02, 0, a - 0.2, 0.12, 0.005);
      }
    });
  }
  // Rayonnage garni ; il regarde vers +z
  function rayon(m, r, l, h, x, z, n, L, bout = 0.34, y0 = 0.12) {
    m.bloc(K.blanc, l, h, 0.03, x, h / 2, z - bout + 0.015, 0, 'ha');
    for (const s of [1, -1]) m.bloc(K.gris, 0.03, h, bout, x + (s * l) / 2, h / 2, z - bout / 2, 0, 'gdha');
    for (let k = 0; k < n; k++) {
      const y = y0 + (k * (h - y0)) / n,
        dy = (h - y0) / n;
      m.bloc(K.blanc, l, 0.03, bout, x, y, z - bout / 2, 0, 'ha');
      m.plaque(st('#ffd84a', { em: 0.5 }), l, 0.045, x, y, z + 0.006);
      for (let u = -l / 2 + 0.05; u < l / 2 - 0.1; ) {
        const w = 0.07 + r() * 0.1,
          S = pris(r, L),
          c = 1 + Math.floor(r() * 3),
          hh = dy * (0.45 + r() * 0.35);
        for (let q = 0; q < c && u < l / 2 - w; q++) {
          if (r() < 0.3)
            m.tour(
              S,
              [
                [w * 0.42, 0],
                [w * 0.42, hh * 0.65],
                [w * 0.18, hh * 0.82],
                [w * 0.18, hh],
              ],
              x + u + w / 2,
              y + 0.015,
              z - 0.08,
              6,
            );
          else m.article(S, w * 0.92, hh, 0.14, x + u + w / 2, y + 0.015, z - 0.09 + (r() - 0.5) * 0.02);
          u += w;
        }
        u += 0.015;
      }
    }
  }
  function tabouret(m, x, z, h = 0.62, S = K.rouge) {
    m.tour(
      K.alu,
      [
        [0.17, 0],
        [0.17, 0.02],
        [0.03, 0.05],
        [0.025, h - 0.06],
        [0.12, h - 0.04],
      ],
      x,
      0,
      z,
      10,
    );
    m.tour(
      S,
      [
        [0.15, h - 0.05],
        [0.175, h - 0.02],
        [0.16, h + 0.03],
        [0, h + 0.035],
      ],
      x,
      0,
      z,
      12,
    );
  }
  function chaise(m, x, z, ry, S = K.bois) {
    m.dans(x, 0, z, ry, () => {
      for (const a of [-0.18, 0.18])
        for (const b of [-0.17, 0.17]) m.tige(S, [a * 1.1, 0, b * 1.1], [a, b < 0 ? 0.85 : 0.44, b * (b < 0 ? 1.15 : 1)], 0.016, 5);
      m.bloc(S, 0.42, 0.04, 0.4, 0, 0.45, 0, 0.012);
      m.bloc(S, 0.38, 0.16, 0.025, 0, 0.76, -0.185, 0.008);
    });
  }
  // Lanterne en papier à nervures
  function lanterne(m, S, x, y, z, R, h, n = 10) {
    const P = [[R * 0.45, 0]];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8,
        w = R * (0.55 + 0.45 * Math.sin(Math.PI * (0.08 + t * 0.84)));
      P.push([w * (k % 2 ? 1 : 0.955), h * (0.06 + t * 0.88)]);
    }
    P.push([R * 0.45, h]);
    const S2 = { ...S, r: S.r * 0.8, g: S.g * 0.62, b: S.b * 0.55, em: S.em * 0.8 };
    for (let k = 1; k < P.length; k++) m.tour(k % 2 ? S : S2, [P[k - 1], P[k]], x, y, z, n);
    m.cyl(K.noir, R * 0.5, h * 0.07, x, y - h * 0.03, z, 8);
    m.cyl(K.noir, R * 0.5, h * 0.07, x, y + h * 0.96, z, 8);
    m.tige(K.noir, [x, y + h, z], [x, y + h * 1.3, z], 0.008, 4);
  }
  function plante(m, r, x, y, z, s = 1, S = K.vert) {
    m.tour(
      K.boisS,
      [
        [0.12 * s, 0],
        [0.17 * s, 0.3 * s],
        [0.19 * s, 0.3 * s],
        [0.19 * s, 0.34 * s],
        [0, 0.33 * s],
      ],
      x,
      y,
      z,
      10,
    );
    for (let k = 0; k < 13; k++) feuille(m, S, x, y + 0.32 * s, z, k * 2.4 + r(), (0.3 + r() * 0.3) * s, (0.4 + r() * 0.55) * s, 0.05 * s);
  }
  // Feuille retombante : a = direction, l = portée, h = hauteur du sommet (négative : elle pend)
  function feuille(m, S, x, y, z, a, l, h, w) {
    const c = Math.cos(a),
      q = Math.sin(a),
      P = (t) => [x + c * l * t, y + (h > 0 ? h * (2.6 * t - 2 * t * t) : h * t * t + 0.06 * t), z + q * l * t],
      L = (t) => w * Math.sin(Math.PI * (0.12 + t * 0.88));
    for (let k = 0; k < 4; k++) {
      const t0 = k / 4,
        t1 = (k + 1) / 4,
        A = P(t0),
        B = P(t1),
        u = L(t0),
        v = L(t1),
        dy = (B[1] - A[1]) * 4,
        n0 = 1 / Math.hypot(l, dy),
        n = [-c * dy * n0, l * n0, -q * dy * n0],
        F = [
          [A[0] - q * u, A[1], A[2] + c * u],
          [A[0] + q * u, A[1], A[2] - c * u],
          [B[0] + q * v, B[1], B[2] - c * v],
          [B[0] - q * v, B[1], B[2] + c * v],
        ];
      m.face(S, F, n);
      m.face(
        S,
        F,
        n.map((e) => -e),
      );
    }
  }

  /* Coque commune. o : nom, enseigne [fond, lettres], mur, sol [a, b], plafond, lampes, ferme (rideau baissé), cadre, porte */
  function coque(m, o) {
    const cad = o.cadre || K.alu,
      [fo, le] = o.enseigne,
      L2 = LARG / 2;
    if (!o.ferme) {
      const nx = 14,
        nz = 7;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++)
          m.dalle(o.sol[(i + j) % 2], 6.8 / nx, (AV - AR) / nz, -3.4 + ((i + 0.5) * 6.8) / nx, 0.04, AR + ((j + 0.5) * (AV - AR)) / nz);
      m.plaque(o.mur, 6.8, 2.9, 0, 1.45, AR);
      for (const s of [1, -1])
        m.face(
          o.mur,
          [
            [s * 3.38, 0, AR],
            [s * 3.38, 0, AV],
            [s * 3.38, 2.9, AV],
            [s * 3.38, 2.9, AR],
          ],
          [-s, 0, 0],
        );
      m.dalle(o.plafond || o.mur, 6.8, AV - AR, 0, 2.86, (AV + AR) / 2, true);
      if (o.neons !== false)
        for (const x of [-2.1, 0, 2.1])
          for (const z of [-1.6, 0.2]) {
            m.bloc(K.blanc, 1.5, 0.07, 0.22, x, 2.82, z);
            m.dalle(o.lampe || K.lampeF, 1.44, 0.15, x, 2.78, z, true);
          }
    }
    // piliers, soubassement, seuil
    for (const s of [1, -1]) {
      m.bloc(o.pilier || K.gris, 0.3, 2.85, AV + 0.1, s * (L2 - 0.15), 1.4, 0.6, 0.03);
      m.bloc(K.beton, 0.36, 0.26, AV + 0.16, s * (L2 - 0.16), 0.1, 0.62, 0.03);
      m.dans(s * (L2 + 0.002), 0, 0.62, (s * Math.PI) / 2, () => {
        m.plaque(K.goods[(o.nom.length * 3 + (s > 0 ? 1 : 0)) % 10], 0.42, 0.6, -0.22, 1.65, 0.004);
        m.plaque(K.blanc, 0.3, 0.09, -0.22, 1.78, 0.007);
        m.plaque(K.creme, 0.34, 0.48, 0.24, 1.6, 0.004);
        m.plaque(K.goods[(o.nom.length + 4) % 10], 0.22, 0.2, 0.24, 1.66, 0.007);
        m.bloc(K.acier, 0.26, 0.34, 0.1, 0.1, 2.35, 0.05, 0.015);
        m.cable(
          K.noir,
          [
            [0.1, 2.52, 0.05],
            [0.1, 2.85, 0.05],
          ],
          0.014,
          4,
        );
        m.bloc(K.gris, 1.2, 0.05, 0.03, 0, 1.12, 0.01);
      });
    }
    m.bloc(K.beton, 6.5, 0.16, 0.2, 0, -0.02, AV, 0.02);
    // caisson d'enseigne : coffre, face lumineuse, tubes, lettres épaisses
    m.bloc(o.coffre || K.noir, LARG - 0.04, 0.94, 0.52, 0, 3.22, 1.2, 0.04);
    m.plaque(fo, LARG - 0.34, 0.7, 0, 3.22, 1.464);
    m.cadre(o.tube || st('#ffffff', { em: 2.2 }), LARG - 0.22, 0.8, 0, 3.22, 1.48, 0.022, 5);
    const n = [...o.nom].length,
      t = Math.min(0.62, 5.4 / n),
      S = st(le, { em: o.force || 1.7 }),
      T = st(le, { em: 0.35 });
    mot(o.nom, t * 1.25, false, (c, x) => m.lettre(S, T, c, t, 0.07, x, 3.22, 1.47));
    // toit de l'avancée, gouttière, descente, spots sous l'enseigne
    m.bloc(K.beton, LARG, 0.1, 1.5, 0, 3.74, 0.74, 0.02);
    m.tige(K.acier, [-L2, 3.8, 1.44], [L2, 3.8, 1.44], 0.05, 6);
    m.cable(
      K.acier,
      [
        [L2 - 0.1, 3.78, 1.42],
        [L2 - 0.1, 3.5, 1.5],
        [L2 - 0.1, 0.1, 1.32],
      ],
      0.045,
      7,
    );
    for (const y of [0.6, 1.8, 2.9]) m.bloc(K.acier, 0.16, 0.04, 0.1, L2 - 0.1, y, 1.3);
    for (const x of [-2.4, -0.8, 0.8, 2.4]) {
      m.tige(K.noir, [x, 3.72, 1.45], [x, 3.86, 1.78], 0.014, 4);
      m.tige(K.noir, [x, 3.9, 1.84], [x, 3.8, 1.72], 0.035, 7, 0.055);
      m.boule(K.lampe, 0.04, 0.03, 0.04, x, 3.79, 1.71, 6, 4);
    }
    m.dalle(K.gris, LARG - 0.1, 0.5, 0, 2.75, 1.2, true);
    for (const x of [-2.6, -1.3, 0, 1.3, 2.6]) {
      m.dalle(K.lampe, 0.16, 0.16, x, 2.745, 1.33, true);
    }
    if (o.ferme || o.porte === false) return;
    // vitrine : montants, traverses, porte coulissante avec poignées
    for (const x of [-3.2, -2.1, -1.02, 1.02, 2.1, 3.2]) m.bloc(cad, 0.06, HAUT - 0.06, 0.08, x, HAUT / 2, AV);
    m.bloc(cad, 6.4, 0.09, 0.09, 0, 2.3, AV);
    m.bloc(cad, 6.4, 0.08, 0.1, 0, HAUT - 0.04, AV);
    for (const s of [1, -1]) {
      m.bloc(cad, 2.2, 0.22, 0.08, s * 2.1, 0.14, AV);
      m.bloc(cad, 0.05, 2.2, 0.05, s * 0.72, 1.15, AV - 0.07);
      m.tige(K.alu, [s * 0.8, 0.85, AV + 0.05], [s * 0.8, 1.4, AV + 0.05], 0.014, 5);
    }
    m.bloc(K.noir, 0.3, 0.1, 0.1, 0, 2.38, AV + 0.07, 0.02);
    m.dalle(st('#5a2a24', { rough: 0.95 }), 1.7, 0.7, 0, 0.015, AV + 0.55);
  }
  // Éléments d'arrière-boutique et de façade partagés
  function clim(m, x, y, z) {
    m.bloc(K.blanc, 0.85, 0.6, 0.32, x, y, z, 0.03);
    m.tore(K.gris, 0.22, 0.012, x - 0.1, y, z + 0.17, 14, 4);
    for (const r of [0.08, 0.15]) m.tore(K.gris, r, 0.007, x - 0.1, y, z + 0.17, 12, 3);
    m.dans(x - 0.1, y, z + 0.165, 0, () => m.cyl(K.noir, 0.22, 0.005, 0, 0, 0, 12), { rx: Math.PI / 2 });
  }
  function ardoise(m, x, z, ry, S = K.noir) {
    m.dans(x, 0, z, ry, () => {
      for (const s of [1, -1])
        m.dans(
          0,
          0.5,
          s * 0.13,
          s > 0 ? 0 : Math.PI,
          () => {
            m.bloc(K.boisC, 0.56, 0.95, 0.03, 0, 0, 0, 0.008);
            m.plaque(S, 0.46, 0.8, 0, 0.02, 0.017);
            for (let k = 0; k < 5; k++)
              m.plaque(st(k ? '#f2ead8' : '#ffb347', { em: 0.7 }), 0.3 - ((k * 7) % 3) * 0.05, 0.04, 0, 0.3 - k * 0.14, 0.02);
          },
          { rx: -0.24 },
        );
    });
  }
  function caisse(m, x, y, z, S, r) {
    const w = 0.5,
      d = 0.36,
      h = 0.3;
    m.bloc(S, w, 0.04, d, x, y + 0.02, z);
    for (const s of [1, -1]) {
      for (const v of [0.1, 0.26]) {
        m.bloc(S, w, 0.07, 0.02, x, y + v, z + (s * d) / 2);
        m.bloc(S, 0.02, 0.07, d, x + (s * w) / 2, y + v, z);
      }
      for (const t of [1, -1]) m.bloc(S, 0.04, h, 0.04, x + s * (w / 2 - 0.02), y + h / 2, z + t * (d / 2 - 0.02));
    }
    if (r)
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 4; j++)
          m.tour(
            pris(r, K.goods),
            [
              [0.03, 0],
              [0.03, 0.17],
              [0.012, 0.23],
              [0.012, 0.29],
              [0, 0.29],
            ],
            x - 0.2 + i * 0.08,
            y + 0.04,
            z - 0.12 + j * 0.08,
            5,
          );
  }
  function noren(m, S, L, l, h, y, z) {
    const n = L.length,
      w = l / n;
    m.tige(K.boisC, [-l / 2 - 0.15, y, z], [l / 2 + 0.15, y, z], 0.022, 6, 0.022, true);
    for (let k = 0; k < n; k++) {
      const x = -l / 2 + (k + 0.5) * w;
      m.tissu(S, w * 0.96, h, x, y, z, 1, 0.025);
      if (L[k] !== ' ') m.lettre(st('#fff6e6', { em: 0.5, vent: 0 }), null, L[k], h * 0.62, 0.001, x, y - h * 0.52, z + 0.04);
    }
  }

  const BOUTIQUES = {
    superette(m, r) {
      coque(m, {
        nom: '24時間',
        enseigne: [st('#0e9a5e', { em: 0.8 }), '#ffffff'],
        mur: st('#bcc8c6'),
        sol: [st('#9aa3a6', { rough: 0.3 }), st('#8a9498', { rough: 0.3 })],
        pilier: K.blanc,
        coffre: st('#0b5f3c'),
      });
      m.plaque(st('#ff7a18', { em: 1.1 }), LARG - 0.34, 0.09, 0, 2.94, 1.468);
      rayon(m, r, 3.9, 2.05, -1.35, AR + 0.4, 5, K.goods);
      for (const x of [-1.9, 0.1]) rayon(m, r, 1.7, 1.25, x, -0.55, 3, K.goods);
      for (const x of [-1.9, 0.1]) m.dans(x, 0, -0.95, Math.PI, () => rayon(m, r, 1.7, 1.25, 0, 0.02, 3, K.goods.slice(0, 5)));
      // armoires réfrigérées
      for (let k = 0; k < 3; k++) {
        const x = 1.12 + k * 0.82;
        m.bloc(K.alu, 0.8, 2.1, 0.5, x, 1.05, AR + 0.26, 0.02, 'gdha');
        m.plaque(st('#dff3ff', { em: 1.15 }), 0.7, 1.75, x, 1.1, AR + 0.52);
        for (let j = 0; j < 5; j++) {
          m.bloc(K.alu, 0.7, 0.02, 0.14, x, 0.3 + j * 0.35, AR + 0.59, 0, 'ha');
          for (let i = 0; i < 7; i++)
            m.tour(
              pris(r, K.boissons),
              j % 2
                ? [
                    [0.036, 0],
                    [0.036, 0.15],
                    [0.015, 0.2],
                    [0.015, 0.24],
                  ]
                : [
                    [0.034, 0],
                    [0.036, 0.02],
                    [0.036, 0.13],
                    [0.03, 0.15],
                    [0, 0.15],
                  ],
              x - 0.3 + i * 0.1,
              0.31 + j * 0.35,
              AR + 0.6,
              6,
            );
        }
        m.plaque(st('#1b7fd1', { em: 1 }), 0.74, 0.16, x, 2.02, AR + 0.53);
        m.tige(K.alu, [x + 0.33, 0.8, AR + 0.7], [x + 0.33, 1.4, AR + 0.7], 0.012, 5);
      }
      // revues en vitrine
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 9; i++)
          m.dans(-3 + i * 0.22, 0.35 + j * 0.32, 0.85 - j * 0.09, 0, () => m.bloc(pris(r, K.goods), 0.19, 0.27, 0.012, 0, 0, 0, 0, 'ha'), {
            rx: -0.25,
          });
      m.bloc(K.gris, 2.1, 0.3, 0.5, -2.12, 0.15, 0.75, 0.02);
      // comptoir, caisse, vitrine chauffante, vendeur
      m.bloc(K.blanc, 2, 0.92, 0.6, 2.2, 0.46, 0.05, 0.03);
      m.bloc(st('#0e9a5e', { em: 0.5 }), 2.02, 0.1, 0.62, 2.2, 0.7, 0.05);
      m.bloc(K.gris, 2.06, 0.04, 0.66, 2.2, 0.94, 0.05, 0.01);
      m.bloc(K.noir, 0.3, 0.22, 0.26, 1.8, 1.1, 0.02, 0.02);
      m.dans(
        1.8,
        1.32,
        -0.02,
        Math.PI,
        () => {
          m.bloc(K.noir, 0.34, 0.24, 0.03, 0, 0, 0, 0.01);
          m.plaque(st('#7fd4ff', { em: 1.5 }), 0.3, 0.19, 0, 0, 0.017);
        },
        { rx: -0.2 },
      );
      m.bloc(K.alu, 0.7, 0.06, 0.42, 2.7, 0.99, 0.05);
      m.bloc(K.alu, 0.7, 0.06, 0.42, 2.7, 1.46, 0.05);
      for (const s of [1, -1]) m.bloc(K.alu, 0.03, 0.42, 0.42, 2.7 + s * 0.34, 1.22, 0.05);
      m.plaque(st('#ffb45e', { em: 1.5 }), 0.64, 0.4, 2.7, 1.22, -0.12);
      for (let i = 0; i < 6; i++) m.boule(st('#a85a1c', { em: 0.5 }), 0.045, 0.04, 0.05, 2.45 + i * 0.1, 1.07, 0.12, 6, 4);
      perso(m, 2.1, 0, -0.5, 0, { haut: st('#0e7a4a'), tablier: K.blanc, bras: 'devant' });
      perso(m, -0.75, 0, 0.35, 2.6, { haut: K.habits[1], bas: K.habits[0] });
      for (let i = 0; i < 4; i++) {
        m.dans(-2.6 + i * 1.7, 2.3, -0.4, 0, () => {
          m.plaque(
            pris(
              r,
              K.goods.slice(0, 4).map((s) => ({ ...s, em: 0.9 })),
            ),
            0.7,
            0.3,
            0,
            0,
            0,
          );
          m.tige(K.gris, [-0.3, 0.15, 0], [-0.3, 0.55, 0], 0.006, 4);
          m.tige(K.gris, [0.3, 0.15, 0], [0.3, 0.55, 0], 0.006, 4);
        });
      }
      // dehors : bacs de tri, parapluies
      for (let i = 0; i < 3; i++) {
        m.bloc([K.blanc, K.bleu, K.vert][i], 0.4, 0.85, 0.4, -3 + i * 0.43, 0.42, 1.55, 0.04);
        m.bloc(K.noir, 0.24, 0.07, 0.02, -3 + i * 0.43, 0.68, 1.75);
      }
      m.tour(
        K.alu,
        [
          [0.16, 0],
          [0.16, 0.5],
          [0.15, 0.5],
        ],
        2.9,
        0,
        1.55,
        10,
      );
      for (let i = 0; i < 6; i++)
        m.tige(
          pris(r, K.goods),
          [2.9 + Math.cos(i) * 0.08, 0.1, 1.55 + Math.sin(i) * 0.08],
          [2.9 + Math.cos(i) * 0.14, 0.95, 1.55 + Math.sin(i) * 0.14],
          0.028,
          5,
          0.014,
        );
      return {
        lampes: [
          [-2, 2.7, -1.2, 1.1],
          [0, 2.7, 0, 1],
          [2, 2.7, -1.2, 1.1],
          [-2, 2.7, 0.4, 0.8],
          [2, 2.7, 0.5, 0.8],
        ],
        amb: 0.3,
      };
    },
    ramen(m, r) {
      const mur = st('#8a3a20'),
        cour = st('#b3151b', { rough: 0.8, vent: 1, em: 0.35 });
      coque(m, {
        nom: 'ラーメン',
        enseigne: [st('#c0181d', { em: 0.8 }), '#ffe35a'],
        mur,
        sol: [st('#4a3328'), st('#3a2820')],
        plafond: K.boisS,
        pilier: K.bois,
        coffre: K.boisS,
        cadre: K.bois,
        neons: false,
        porte: false,
      });
      // comptoir, tabourets, clients et cuisiniers
      m.bloc(K.bois, 5.9, 0.95, 0.16, 0, 0.48, -0.02, 0.02);
      m.bloc(K.boisC, 6.1, 0.07, 0.55, 0, 1, 0.06, 0.02);
      m.bloc(K.boisS, 6, 0.22, 0.3, 0, 1.18, -0.32, 0.02);
      m.bloc(K.boisC, 6.1, 0.04, 0.36, 0, 1.3, -0.32, 0.01);
      for (let i = 0; i < 12; i++) m.bloc(K.boisS, 0.05, 0.8, 0.03, -2.75 + i * 0.5, 0.48, 0.075);
      for (let i = 0; i < 6; i++) {
        const x = -2.6 + i * 1.04;
        tabouret(m, x, 0.66);
        if ('101101'[i] === '1')
          perso(m, x, 0.18, 0.62, Math.PI, { assis: true, haut: K.habits[(i * 3 + 1) % 8], bras: 'devant', bas: K.habits[i % 3] });
        m.tour(
          K.blanc,
          [
            [0.05, 0],
            [0.06, 0.02],
            [0.12, 0.09],
            [0.105, 0.085],
            [0.04, 0.04],
          ],
          x,
          1.035,
          0.1,
          10,
        );
        m.cyl(st('#d9942e', { em: 0.4 }), 0.098, 0.008, x, 1.1, 0.1, 10);
        m.boule(K.creme, 0.03, 0.025, 0.03, x + 0.03, 1.115, 0.1, 6, 4);
        m.tige(K.boisS, [x + 0.12, 1.04, 0.05], [x + 0.17, 1.04, 0.26], 0.005, 4);
        m.cyl(K.goods[i % 4], 0.035, 0.13, x + 0.22, 1.035, 0.02, 7);
      }
      perso(m, -1.3, 0.05, -0.95, 0, { haut: K.blanc, tablier: K.noir, bras: 'devant', toque: K.blanc });
      perso(m, 1.5, 0.05, -1.05, 0.5, { haut: K.noir, tablier: K.rouge, bras: 'leve', toque: K.rouge });
      // cuisine : marmites, hotte, étagère de bols
      m.bloc(K.alu, 5.6, 0.85, 0.6, 0, 0.43, AR + 0.35, 0.02);
      for (const [x, R, h] of [
        [-2.1, 0.27, 0.5],
        [-1.4, 0.22, 0.35],
        [0.3, 0.27, 0.55],
        [1, 0.2, 0.3],
        [2.1, 0.27, 0.45],
      ]) {
        m.tour(
          K.alu,
          [
            [R, 0],
            [R, h],
            [R + 0.02, h + 0.01],
            [R - 0.02, h],
          ],
          x,
          0.86,
          AR + 0.35,
          14,
        );
        m.cyl(K.creme, R - 0.02, 0.01, x, 0.84 + h - 0.02, AR + 0.35, 12);
        for (const s of [1, -1]) m.dans(x + s * (R + 0.01), 0.86 + h * 0.7, AR + 0.35, Math.PI / 2, () => m.tore(K.alu, 0.05, 0.01, 0, 0, 0, 8, 4));
      }
      m.face(
        K.alu,
        [
          [-2.7, 1.85, AR + 0.8],
          [2.7, 1.85, AR + 0.8],
          [2.4, 2.4, AR + 0.3],
          [-2.4, 2.4, AR + 0.3],
        ],
        [0, 0.67, 0.74],
      );
      m.bloc(K.alu, 5.4, 0.1, 0.04, 0, 1.83, AR + 0.8);
      m.bloc(K.acier, 0.5, 0.5, 0.5, 0, 2.6, AR + 0.3);
      m.bloc(K.bois, 5.8, 0.04, 0.28, 0, 1.62, AR + 0.15);
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 1 + (i % 3); j++)
          m.tour(
            [K.blanc, K.rouge, K.bleu][i % 3],
            [
              [0.05, 0],
              [0.11, 0.08],
            ],
            -2.6 + i * 0.345,
            1.64 + j * 0.05,
            AR + 0.17,
            8,
          );
      // menus en bois, lampes suspendues
      for (let i = 0; i < 15; i++) {
        const x = -2.9 + i * 0.415;
        m.bloc(K.creme, 0.3, 0.5, 0.02, x, 2.45, -0.55, 0.005);
        for (let j = 0; j < 3; j++) m.plaque(i % 4 ? K.noir : K.rouge, 0.13 - ((j + i) % 2) * 0.03, 0.09, x, 2.6 - j * 0.14, -0.538);
      }
      m.tige(K.boisS, [-3.2, 2.72, -0.56], [3.2, 2.72, -0.56], 0.02, 5);
      for (const x of [-2.2, -0.75, 0.75, 2.2]) {
        m.tige(K.noir, [x, 2.86, 0.1], [x, 2.25, 0.1], 0.006, 4);
        m.tour(
          K.rouge,
          [
            [0.17, 0],
            [0.13, 0.07],
            [0.04, 0.15],
            [0.02, 0.2],
          ],
          x,
          2.1,
          0.1,
          12,
        );
        m.boule(K.lampeO, 0.06, 0.06, 0.06, x, 2.12, 0.1, 8, 5);
      }
      // devant : noren, lattes, lanternes, ardoise
      noren(m, cour, 'ラーメン処', 5.6, 0.62, 2.55, AV + 0.14);
      for (const s of [1, -1]) for (let i = 0; i < 5; i++) m.bloc(K.bois, 0.05, 1.1, 0.06, s * (3.12 - i * 0.11), 0.6, AV);
      for (const s of [1, -1]) m.bloc(K.bois, 0.6, 0.08, 0.1, s * 2.92, 1.18, AV, 0.01);
      for (const x of [-3.05, 3.05]) {
        lanterne(m, st('#e6261c', { em: 1.3, vent: 0 }), x, 1.72, 1.62, 0.23, 0.62, 14);
        m.tige(K.bois, [x, 2.6, 1.3], [x, 2.6, 1.68], 0.02, 5);
        mot('らーめん', 0.13, true, (c, u, v) => m.lettre(st('#1a0a08'), null, c, 0.13, 0.012, x, 2.03 + v, 1.85));
      }
      ardoise(m, -1.7, 1.9, 0.2);
      caisse(m, 2.35, 0, 1.65, K.jaune, r);
      caisse(m, 2.35, 0.32, 1.65, K.rouge, r);
      clim(m, 2.6, 4.15, 0.95);
      return {
        lampes: [
          [-2.2, 2.1, 0.1, 1.5],
          [-0.75, 2.1, 0.1, 1.4],
          [0.75, 2.1, 0.1, 1.4],
          [2.2, 2.1, 0.1, 1.5],
          [-1.4, 2.6, -1.7, 1.3],
          [1.4, 2.6, -1.7, 1.3],
        ],
        amb: 0.2,
        teinte: [1, 0.84, 0.62],
      };
    },
    arcade(m, r) {
      const mur = st('#2a1650'),
        N = ['#19d3ff', '#ff2d95', '#ffe14a', '#2dffb3', '#a45bff'];
      coque(m, {
        nom: 'ゲーム',
        enseigne: [st('#3a12a0', { em: 0.8 }), '#5ff2ff'],
        mur,
        sol: [st('#241a44', { rough: 0.25 }), st('#3a2468', { rough: 0.25 })],
        plafond: st('#120c22'),
        pilier: st('#2a1a5c'),
        coffre: st('#1b0d4a'),
        tube: st('#ff2d95', { em: 2.6 }),
        neons: false,
        porte: false,
        force: 2,
      });
      const borne = (x, z, ry, k, y = 0) =>
        m.dans(x, y, z, ry, () => {
          const C = st(N[k % 5], { rough: 0.35 }),
            E = st(N[k % 5], { em: 1.8, anim: 4 + ((k * 0.17) % 1) }),
            P = [
              [-0.32, 0],
              [0.3, 0],
              [0.34, 0.72],
              [0.52, 0.82],
              [0.5, 0.92],
              [0.24, 1],
              [0.12, 1.52],
              [0.34, 1.62],
              [0.34, 1.88],
              [-0.32, 1.88],
            ];
          for (const s of [1, -1]) {
            for (let j = 1; j < P.length - 1; j++)
              m.face(
                K.noir,
                [
                  [s * 0.36, P[0][1], P[0][0]],
                  [s * 0.36, P[j][1], P[j][0]],
                  [s * 0.36, P[j + 1][1], P[j + 1][0]],
                ],
                [s, 0, 0],
              );
            for (let j = 0; j < P.length; j++) {
              const a = P[j],
                b = P[(j + 1) % P.length];
              if (j) m.tige(C, [s * 0.36, a[1], a[0]], [s * 0.36, b[1], b[0]], 0.013, 4);
            }
          }
          for (let j = 1; j < P.length - 1; j++) {
            const a = P[j],
              b = P[j + 1],
              l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            m.face(
              j === 4 ? K.gris : K.noir,
              [
                [-0.36, a[1], a[0]],
                [0.36, a[1], a[0]],
                [0.36, b[1], b[0]],
                [-0.36, b[1], b[0]],
              ],
              [0, -(b[0] - a[0]) / l, (b[1] - a[1]) / l],
            );
          }
          m.dans(
            0,
            1.26,
            0.19,
            0,
            () => {
              m.bloc(K.noir, 0.62, 0.48, 0.03, 0, 0, 0, 0.01);
              m.plaque(st('#2038b0', { em: 1.6, anim: 5 + ((k * 0.23) % 1) }), 0.54, 0.4, 0, 0, 0.018);
              for (let j = 0; j < 7; j++)
                m.plaque(
                  st(N[(j + k) % 5], { em: 2.4, anim: j % 2 ? 1 + j * 0.13 : 0 }),
                  0.05 + r() * 0.12,
                  0.03 + r() * 0.06,
                  (r() - 0.5) * 0.38,
                  (r() - 0.5) * 0.28,
                  0.022,
                );
            },
            { rx: -0.23 },
          );
          m.plaque(E, 0.64, 0.2, 0, 1.75, 0.345);
          for (let j = 0; j < 3; j++) m.plaque(st('#ffffff', { em: 1.5 }), 0.1, 0.1, -0.17 + j * 0.17, 1.75, 0.35);
          m.tige(K.alu, [-0.18, 0.88, 0.42], [-0.18, 0.98, 0.43], 0.008, 4);
          m.boule(K.rouge, 0.022, 0.022, 0.022, -0.18, 0.99, 0.43, 6, 4);
          for (let j = 0; j < 6; j++)
            m.cyl(st(N[j % 5], { em: 1.4 }), 0.02, 0.02, 0.02 + (j % 3) * 0.07, 0.885 - (j > 2 ? 0.02 : 0), 0.4 + (j > 2 ? 0.06 : 0), 6);
          m.bloc(K.acier, 0.3, 0.3, 0.02, 0, 0.4, 0.325, 0.01);
          m.plaque(st('#ff5a18', { em: 1.8 }), 0.04, 0.07, -0.06, 0.46, 0.337);
          m.plaque(st('#ff5a18', { em: 1.8 }), 0.04, 0.07, 0.06, 0.46, 0.337);
        });
      for (let i = 0; i < 7; i++) borne(-2.7 + i * 0.9, AR + 0.4, 0, i);
      for (let i = 0; i < 3; i++) {
        borne(-2.95, -1.15 + i * 0.78, Math.PI / 2, i + 2);
        borne(2.95, -1.15 + i * 0.78, -Math.PI / 2, i + 4);
      }
      // pinces à peluches
      for (const [x, k] of [
        [-1.35, 0],
        [-0.45, 1],
        [0.45, 3],
        [1.35, 4],
      ])
        m.dans(x, 0, 0.55, 0, () => {
          const C = st(N[k], { rough: 0.3, em: 0.35 });
          m.bloc(C, 0.82, 0.78, 0.78, 0, 0.4, 0, 0.03);
          m.bloc(C, 0.82, 0.26, 0.78, 0, 1.86, 0, 0.03);
          for (const a of [1, -1]) for (const b of [1, -1]) m.bloc(K.alu, 0.04, 0.96, 0.04, a * 0.38, 1.27, b * 0.36);
          m.dalle(st('#ffffff', { em: 2.6 }), 0.7, 0.66, 0, 1.72, 0, true);
          m.plaque(st('#ffffff', { em: 1.7, anim: 4 + k * 0.2 }), 0.6, 0.15, 0, 1.87, 0.395);
          for (let j = 0; j < 13; j++) {
            const S = { ...pris(r, K.fleurs), em: 0.45 },
              px = (r() - 0.5) * 0.6,
              py = 0.85 + r() * 0.22,
              pz = (r() - 0.5) * 0.56,
              q = 0.085 + r() * 0.035;
            m.boule(S, q, q, q, px, py, pz, 6, 4);
            m.boule(S, q * 0.7, q * 0.65, q * 0.65, px, py + q * 1.25, pz + 0.02, 5, 4);
            for (const s of [1, -1]) m.boule(S, q * 0.25, q * 0.3, q * 0.2, px + s * q * 0.5, py + q * 1.85, pz, 4, 3);
          }
          m.tige(K.alu, [0.1, 1.72, 0], [0.1, 1.42, 0], 0.01, 4);
          for (let j = 0; j < 3; j++) {
            const a = j * 2.09;
            m.cable(
              K.alu,
              [
                [0.1, 1.42, 0],
                [0.1 + Math.cos(a) * 0.09, 1.35, Math.sin(a) * 0.09],
                [0.1 + Math.cos(a) * 0.04, 1.24, Math.sin(a) * 0.04],
              ],
              0.009,
              4,
            );
          }
          m.bloc(K.noir, 0.3, 0.22, 0.02, 0.15, 0.35, 0.4, 0.01);
          m.dans(-0.2, 0.84, 0.43, 0, () => {
            m.bloc(K.gris, 0.34, 0.05, 0.16, 0, 0, 0, 0.01);
            m.cyl(K.rouge, 0.03, 0.03, 0.08, 0.02, 0, 7);
          });
        });
      perso(m, -2.15, 0, -1.2, Math.PI, { haut: K.habits[5], bras: 'devant' });
      perso(m, 0.1, 0, -1.25, Math.PI, { haut: K.habits[7], bras: 'devant' });
      perso(m, 1.9, 0, -0.45, 1.4, { haut: K.habits[4], bras: 'devant', bas: K.bleu });
      for (let i = 0; i < 5; i++) {
        m.tige(st(N[i], { em: 3 }), [-3.2 + i * 0.1, 2.76, AR + 0.2 + i * 0.75], [3.2 - i * 0.1, 2.76, AR + 0.2 + i * 0.75], 0.022, 5);
      }
      for (let i = 0; i < 26; i++)
        m.boule(st('#ffd98a', { em: 3.2, anim: 3 + ((i / 6) % 1) }), 0.035, 0.035, 0.035, -3.1 + i * 0.248, 2.68, AV + 0.22, 6, 4);
      for (const s of [1, -1]) {
        m.tige(st('#19d3ff', { em: 2.6 }), [s * 3.24, 0.25, AV + 0.12], [s * 3.24, 2.6, AV + 0.12], 0.025, 6);
        m.tige(st('#ff2d95', { em: 2.6 }), [s * 3.36, 0.25, AV + 0.12], [s * 3.36, 2.6, AV + 0.12], 0.025, 6);
      }
      return {
        lampes: [
          [-2, 2.6, -1, 1],
          [2, 2.6, -1, 1],
          [0, 2.6, 0.5, 1.1],
        ],
        amb: 0.3,
        teinte: [0.8, 0.68, 1],
      };
    },
    cafe(m, r) {
      coque(m, {
        nom: '喫茶店',
        enseigne: [st('#4a2f1d', { em: 0.35 }), '#ffe9c8'],
        mur: st('#7a4e33'),
        sol: [st('#8a5a34', { rough: 0.4 }), st('#7a4d2b', { rough: 0.4 })],
        plafond: st('#d9c7a6'),
        pilier: K.boisS,
        coffre: K.boisS,
        cadre: K.boisS,
        tube: st('#ffb45e', { em: 1.8 }),
        neons: false,
      });
      // briques du fond, bar, étagères de tasses, machine
      const B = [st('#8c4a35'), st('#7a3d2b'), st('#99573f')];
      for (let j = 0; j < 14; j++)
        for (let i = 0; i < 17; i++)
          m.bloc(B[(i * 5 + j * 3) % 3], 0.38, 0.17, 0.05, -3.2 + i * 0.4 + (j % 2) * 0.2 - 0.1, 1.0 + j * 0.13 + 0.06, AR + 0.03, 0, 'ha');
      m.bloc(K.boisS, 4.4, 1.02, 0.55, 0.9, 0.51, -1.25, 0.02);
      m.bloc(K.boisC, 4.6, 0.06, 0.68, 0.9, 1.05, -1.22, 0.015);
      for (let i = 0; i < 9; i++) m.bloc(K.bois, 0.42, 0.78, 0.02, -1.05 + i * 0.49, 0.5, -0.965, 0.01);
      for (const y of [1.55, 1.95, 2.35]) {
        m.bloc(K.boisS, 3.6, 0.04, 0.25, 1, y, AR + 0.18);
        for (let i = 0; i < 16; i++) {
          const S = pris(r, [K.blanc, K.creme, K.cuivre, K.vertF, K.goods[8]]);
          r() < 0.5
            ? m.tour(
                S,
                [
                  [0.03, 0],
                  [0.05, 0.02],
                  [0.055, 0.1],
                  [0.047, 0.1],
                ],
                -0.65 + i * 0.22,
                y + 0.02,
                AR + 0.2,
                8,
              )
            : m.tour(
                S,
                [
                  [0.05, 0],
                  [0.055, 0.15],
                  [0.03, 0.19],
                  [0.03, 0.23],
                  [0, 0.24],
                ],
                -0.65 + i * 0.22,
                y + 0.02,
                AR + 0.18,
                8,
              );
        }
      }
      m.bloc(K.alu, 0.85, 0.42, 0.42, 0.1, 1.3, -1.35, 0.04);
      m.bloc(K.rouge, 0.87, 0.08, 0.44, 0.1, 1.44, -1.35, 0.02);
      for (const x of [-0.1, 0.3]) {
        m.tige(K.noir, [x, 1.24, -1.14], [x, 1.22, -0.98], 0.018, 5);
        m.cyl(K.blanc, 0.04, 0.06, x, 1.1, -1.1, 8, 0.045);
      }
      m.bloc(K.boisS, 1.1, 0.05, 0.5, 2.4, 1.1, -1.25);
      m.plaque(st('#ffe2b0', { em: 1.1 }), 1.04, 0.34, 2.4, 1.3, -1.45);
      for (const y of [1.12, 1.3]) {
        m.bloc(K.alu, 1.06, 0.015, 0.4, 2.4, y, -1.22);
        for (let i = 0; i < 5; i++)
          m.tour(
            pris(r, [K.creme, K.goods[7], K.boisS, K.goods[2]]),
            [
              [0.075, 0.01],
              [0.075, 0.08],
              [0.02, 0.09],
              [0.015, 0.11],
              [0, 0.11],
            ],
            2 + i * 0.2,
            y,
            -1.18,
            9,
          );
      }
      perso(m, 0.75, 0, -1.75, 0, { haut: K.blanc, tablier: K.vertF, bras: 'devant' });
      for (const [x, z, n] of [
        [-2.3, 0.35, 2],
        [-2.45, -1.3, 1],
        [1.7, 0.35, 2],
      ]) {
        m.tour(
          K.noir,
          [
            [0.24, 0],
            [0.24, 0.02],
            [0.03, 0.05],
            [0.03, 0.7],
          ],
          x,
          0,
          z,
          10,
        );
        m.cyl(K.boisC, 0.36, 0.04, x, 0.7, z, 18);
        for (let k = 0; k < n; k++) {
          const s = k ? 1 : -1;
          chaise(m, x + s * 0.62, z, (-s * Math.PI) / 2, K.boisS);
          if ((x + k) % 1 !== 0 || k)
            perso(m, x + s * 0.58, -0.02, z, (-s * Math.PI) / 2, { assis: true, haut: K.habits[(k * 3 + Math.round(x + 5)) % 8], bras: 'devant' });
          m.cyl(K.blanc, 0.07, 0.008, x + s * 0.16, 0.745, z, 10);
          m.cyl(K.blanc, 0.032, 0.06, x + s * 0.16, 0.75, z, 8, 0.042);
        }
      }
      for (const [x, z, y] of [
        [-2.3, 0.35, 1.75],
        [1.7, 0.35, 1.8],
        [-0.6, -0.9, 2.05],
        [0.6, -0.9, 1.95],
        [1.8, -0.9, 2.05],
        [-2.4, -1.3, 1.85],
      ]) {
        m.tige(K.noir, [x, 2.86, z], [x, y + 0.12, z], 0.006, 4);
        m.boule(K.lampeO, 0.06, 0.075, 0.06, x, y, z, 9, 6);
        m.cyl(K.cuivre, 0.025, 0.06, x, y + 0.06, z, 7);
      }
      plante(m, r, -3, 0.04, 0.85, 1.4);
      plante(m, r, 3, 0.04, -0.6, 1.6);
      m.dans(-2.2, 1.9, AR + 0.06, 0, () => {
        for (const [x, y, w, h] of [
          [-0.4, 0.1, 0.5, 0.65],
          [0.2, 0.2, 0.4, 0.4],
          [0.25, -0.3, 0.5, 0.35],
        ]) {
          m.bloc(K.boisS, w, h, 0.03, x, y, 0);
          m.plaque({ ...pris(r, K.goods), em: 0.2 }, w - 0.08, h - 0.08, x, y, 0.017);
        }
      });
      // store rayé et terrasse
      for (let i = 0; i < 14; i++) {
        const S = i % 2 ? st('#efe3c8') : st('#5c2b22'),
          a = -3.4 + (i * 6.8) / 14,
          b = a + 6.8 / 14;
        for (const d of [1, -1])
          m.face(
            S,
            [
              [a, 2.72, 1.42],
              [b, 2.72, 1.42],
              [b, 2.38, 2.1],
              [a, 2.38, 2.1],
            ],
            [0, 0.89 * d, 0.45 * d],
          );
        m.tissu({ ...S, vent: 1 }, b - a, 0.17, (a + b) / 2, 2.38, 2.1, 1, 0.012, 4, 2);
      }
      m.tige(K.alu, [-3.4, 2.385, 2.1], [3.4, 2.385, 2.1], 0.02, 5);
      for (const s of [1, -1]) m.tige(K.alu, [s * 3.3, 2.05, 1.25], [s * 3.3, 2.38, 2.1], 0.015, 5);
      ardoise(m, -1.5, 1.75, 0.15);
      plante(m, r, 1.35, 0, 1.65, 1.1);
      plante(m, r, 3, 0, 1.65, 1.3);
      m.dans(2.2, 0, 1.68, 0, () => {
        m.bloc(K.bois, 1.1, 0.05, 0.34, 0, 0.44, 0, 0.01);
        for (const s of [1, -1]) m.bloc(K.bois, 0.06, 0.42, 0.3, s * 0.45, 0.21, 0);
      });
      return {
        lampes: [
          [-2.3, 1.75, 0.35, 1.3],
          [1.7, 1.8, 0.35, 1.3],
          [-0.6, 2, -0.9, 1.1],
          [1.6, 2, -0.9, 1.1],
          [1, 2.6, -1.9, 1],
          [-2.4, 1.85, -1.3, 1],
        ],
        amb: 0.17,
        teinte: [1, 0.86, 0.64],
      };
    },
    pachinko(m, r) {
      const C = ['#ff2d95', '#ffd23f', '#19d3ff', '#ff5a18'];
      coque(m, {
        nom: 'パチンコ',
        enseigne: [st('#d8127a', { em: 0.8 }), '#fff36b'],
        mur: st('#7a5a94'),
        sol: [st('#6a2440', { rough: 0.2 }), st('#d9b24a', { rough: 0.2 })],
        plafond: st('#e8dcc0', { rough: 0.2 }),
        pilier: st('#c79a34', { rough: 0.25, metal: 0.8 }),
        coffre: st('#8c0d50'),
        tube: st('#ffe14a', { em: 2.8, anim: 4 }),
        porte: false,
        force: 2,
      });
      const machine = (x, z, ry, k) =>
        m.dans(x, 0, z, ry, () => {
          const c = C[k % 4];
          m.bloc(K.boisS, 0.56, 0.6, 0.4, 0, 0.3, 0, 0.02, 'gdha');
          m.bloc(K.noir, 0.56, 1.05, 0.16, 0, 1.12, -0.08, 0.02, 'gdha');
          m.tore(st(c, { em: 2.2, anim: 4 + ((k * 0.13) % 1) }), 0.2, 0.02, 0, 1.22, 0.02, 14, 4);
          m.plaque(st('#1c2a6a', { em: 1.3, anim: 5 + ((k * 0.37) % 1) }), 0.27, 0.22, 0, 1.22, 0.015);
          m.plaque(st(c, { em: 1.6 }), 0.5, 0.12, 0, 1.57, 0.015);
          m.bloc(K.alu, 0.5, 0.1, 0.16, 0, 0.82, 0.08, 0.02);
          m.boule(K.alu, 0.05, 0.05, 0.04, 0.17, 0.73, 0.17, 7, 5);
          m.tige(K.alu, [-0.18, 0.885, 0.1], [0.16, 0.885, 0.1], 0.013, 5);
          for (const s of [1, -1]) m.tige(st(c, { em: 2, anim: 3 + ((k * 0.2) % 1) }), [s * 0.26, 0.68, 0.02], [s * 0.26, 1.6, 0.02], 0.014, 4);
        });
      for (let i = 0; i < 10; i++) machine(-2.75 + i * 0.61, AR + 0.35, 0, i);
      for (const x of [-1.55, 1.55])
        for (let i = 0; i < 3; i++) {
          machine(x - 0.22, -1.2 + i * 0.62, -Math.PI / 2, i + 1);
          machine(x + 0.22, -1.2 + i * 0.62, Math.PI / 2, i + 2);
          tabouret(m, x - 0.85, -1.2 + i * 0.62, 0.5, st('#7a1f4a'));
          tabouret(m, x + 0.85, -1.2 + i * 0.62, 0.5, st('#7a1f4a'));
        }
      for (let i = 0; i < 8; i++) tabouret(m, -2.75 + i * 0.8, AR + 0.95, 0.5, st('#7a1f4a'));
      for (const [x, z, a, k] of [
        [-0.7, -0.58, -Math.PI / 2, 1],
        [0.7, 0.04, Math.PI / 2, 5],
        [-2.4, -0.58, Math.PI / 2, 6],
      ])
        perso(m, x, 0.02, z, a, { assis: true, haut: K.habits[k], bras: 'devant' });
      perso(m, 0, 0.02, -0.1, 0, { haut: K.noir, bas: K.noir, bras: 'long' });
      // fleurs d'ouverture et ampoules
      for (const s of [1, -1])
        for (let j = 0; j < 2; j++)
          m.dans(s * (2.2 + j * 0.72), 0, 1.72, 0, () => {
            m.tige(K.alu, [-0.2, 0, 0.12], [0, 1.3, 0], 0.014, 4);
            m.tige(K.alu, [0.2, 0, 0.12], [0, 1.3, 0], 0.014, 4);
            m.dans(
              0,
              1.36,
              0.03,
              0,
              () => {
                m.cyl(K.blanc, 0.3, 0.03, 0, 0, 0, 14);
                m.cyl(st('#ff2d95', { em: 0.5 }), 0.14, 0.05, 0, 0, 0, 12);
                for (let i = 0; i < 14; i++) {
                  const a = (i / 14) * 6.283;
                  m.boule({ ...K.fleurs[(i + j) % 2 ? 0 : 1], em: 0.4 }, 0.07, 0.05, 0.07, Math.cos(a) * 0.27, 0.03, Math.sin(a) * 0.27, 5, 3);
                }
              },
              { rx: Math.PI / 2 - 0.1 },
            );
            m.bloc(K.blanc, 0.22, 0.5, 0.01, 0, 0.72, 0.1);
          });
      for (let i = 0; i < 40; i++)
        for (const y of [2.79, 3.66]) m.boule(st('#ffe9a8', { em: 3.4, anim: 3 + ((i / 5) % 1) }), 0.03, 0.03, 0.03, -3.32 + i * 0.17, y, 1.5, 4, 3);
      for (const s of [1, -1])
        for (let i = 0; i < 13; i++)
          m.boule(st('#ff8ad0', { em: 3, anim: 3 + ((i / 5) % 1) }), 0.035, 0.035, 0.035, s * 3.35, 0.3 + i * 0.19, AV + 0.13, 5, 3);
      return {
        lampes: [
          [-2, 2.7, -1.5, 1.2],
          [0, 2.7, -1.5, 1.2],
          [2, 2.7, -1.5, 1.2],
          [-2, 2.7, 0.3, 1.1],
          [0, 2.7, 0.3, 1.1],
          [2, 2.7, 0.3, 1.1],
        ],
        amb: 0.3,
        teinte: [1, 0.93, 0.88],
      };
    },
    fleuriste(m, r) {
      coque(m, {
        nom: '花',
        enseigne: [st('#1f6b46', { em: 0.7 }), '#fff6f0'],
        mur: st('#8fb09a'),
        sol: [st('#9aa39a', { rough: 0.3 }), st('#8b948c', { rough: 0.3 })],
        pilier: K.vertF,
        coffre: K.vertF,
        cadre: K.vertF,
        lampe: K.lampe,
        porte: false,
      });
      m.plaque(K.creme, 2.2, 0.3, -2.2, 3.22, 1.468);
      m.plaque(K.creme, 2.2, 0.3, 2.2, 3.22, 1.468);
      for (const s of [1, -1])
        for (let i = 0; i < 7; i++) m.boule({ ...K.fleurs[i % 7], em: 0.7 }, 0.1, 0.1, 0.04, s * 2.2 - 0.9 + i * 0.3, 3.22, 1.49, 7, 4);
      const seau = (x, y, z, k) => {
        const F = K.fleurs[k % 7],
          G = K.fleurs[(k * 3 + 1) % 7];
        m.tour(
          k % 3 ? K.alu : K.vertF,
          [
            [0.1, 0],
            [0.14, 0.28],
            [0.15, 0.28],
            [0.12, 0.26],
          ],
          x,
          y,
          z,
          9,
        );
        for (let i = 0; i < 8; i++) {
          const a = i * 2.4,
            q = Math.sqrt(i / 8) * 0.19,
            h = 0.5 + r() * 0.16 - q * 0.5,
            px = x + Math.cos(a) * q,
            pz = z + Math.sin(a) * q;
          if (i % 2) m.tige(K.vert, [x + Math.cos(a) * q * 0.4, y + 0.2, z + Math.sin(a) * q * 0.4], [px, y + h, pz], 0.007, 3);
          m.boule(i % 4 ? F : G, 0.062, 0.045, 0.062, px, y + h, pz, 5, 3);
        }
        for (let i = 0; i < 5; i++) {
          const a = i * 1.26 + k,
            u = Math.cos(a),
            w = Math.sin(a);
          for (const d of [1, -1])
            m.face(
              K.vert,
              [
                [x + u * 0.08, y + 0.25, z + w * 0.08],
                [x + u * 0.22 - w * 0.05, y + 0.4, z + w * 0.22 + u * 0.05],
                [x + u * 0.27, y + 0.36, z + w * 0.27],
                [x + u * 0.22 + w * 0.05, y + 0.4, z + w * 0.22 - u * 0.05],
              ],
              [u * 0.3 * d, 0.95 * d, w * 0.3 * d],
            );
        }
      };
      for (const s of [1, -1])
        for (let j = 0; j < 4; j++) {
          const z = 1.5 - j * 0.42,
            y = j * 0.24;
          m.bloc(K.boisC, 2.1, 0.05, 0.42, s * 2.15, y + 0.02, z, 0.01);
          m.bloc(K.bois, 2.1, 0.2, 0.03, s * 2.15, y - 0.08, z + 0.2, 0, 'a');
          for (let i = 0; i < 6; i++) seau(s * 2.15 - 0.85 + i * 0.34, y + 0.045, z, i + j * 5 + (s > 0 ? 3 : 0));
        }
      for (const [y, z] of [
        [0.75, 0.3],
        [1.45, 0.22],
      ]) {
        m.bloc(K.boisC, 6.4, 0.05, 0.42, 0, y, AR + z, 0.01);
        for (let i = 0; i < 12; i++) seau(-2.95 + i * 0.535, y + 0.025, AR + z, i * 2 + (y > 1 ? 3 : 0));
      }
      m.bloc(K.boisC, 1.7, 0.9, 0.55, 0, 0.45, -1.1, 0.02);
      m.bloc(K.bois, 1.8, 0.05, 0.65, 0, 0.92, -1.1, 0.01);
      m.boule({ ...K.fleurs[2] }, 0.22, 0.18, 0.2, 0.4, 1.15, -1.1, 9, 6);
      for (let i = 0; i < 10; i++)
        m.boule(K.fleurs[i % 7], 0.06, 0.06, 0.06, 0.4 + Math.cos(i * 2.4) * 0.17, 1.22 + (i % 3) * 0.05, -1.1 + Math.sin(i * 2.4) * 0.15, 6, 4);
      perso(m, -0.3, 0.04, -1.55, 0, { haut: K.habits[7], tablier: K.vertF, bras: 'devant' });
      for (let i = 0; i < 9; i++) {
        const x = -3 + i * 0.75,
          y = 2.2 + (i % 2) * 0.12;
        m.tige(K.boisS, [x, 2.85, 0.9], [x, y + 0.2, 0.9], 0.006, 3);
        m.tour(
          K.boisC,
          [
            [0.07, 0],
            [0.13, 0.16],
            [0.14, 0.16],
          ],
          x,
          y,
          0.9,
          9,
        );
        for (let k = 0; k < 9; k++) feuille(m, k % 3 ? K.vert : K.vertF, x, y + 0.15, 0.9, k * 0.7 + i, 0.16 + r() * 0.1, -0.25 - r() * 0.35, 0.035);
        for (let k = 0; k < 7; k++)
          m.boule(
            K.fleurs[(i * 2 + (k % 2)) % 7],
            0.045,
            0.035,
            0.045,
            x + Math.cos(k * 2.4) * 0.1,
            y + 0.19 + (k % 3) * 0.02,
            0.9 + Math.sin(k * 2.4) * 0.1,
            5,
            3,
          );
      }
      ardoise(m, 0.85, 1.75, -0.2, K.vertF);
      return {
        lampes: [
          [-2, 2.7, -1.2, 1.1],
          [0, 2.7, 0, 1.1],
          [2, 2.7, -1.2, 1.1],
          [-2.2, 2.7, 1.5, 1.2],
          [2.2, 2.7, 1.5, 1.2],
        ],
        amb: 0.28,
        teinte: [1, 0.97, 0.88],
      };
    },
    izakaya(m, r) {
      coque(m, {
        nom: '居酒屋',
        enseigne: [st('#1a0f0c', { em: 0.2 }), '#ffb347'],
        mur: st('#5a3820'),
        sol: [st('#33241c'), st('#2a1d17')],
        plafond: K.boisS,
        pilier: K.boisS,
        coffre: K.boisS,
        tube: st('#ff7a18', { em: 2 }),
        neons: false,
        porte: false,
      });
      m.bloc(K.boisS, 4.6, 1, 0.3, -1, 0.5, -0.75, 0.02);
      m.bloc(K.boisC, 4.8, 0.07, 0.6, -1, 1.03, -0.68, 0.02);
      for (let i = 0; i < 4; i++) {
        const x = -2.75 + i * 1.1;
        tabouret(m, x, -0.1, 0.6, K.boisC);
        if (i !== 1) perso(m, x, 0.16, -0.12, Math.PI, { assis: true, haut: K.habits[(i * 2 + 2) % 8], bras: 'devant' });
        m.cyl(st('#e8a020', { em: 0.6 }), 0.04, 0.14, x + 0.12, 1.07, -0.62, 8);
        m.cyl(K.blanc, 0.043, 0.03, x + 0.12, 1.2, -0.62, 8);
        m.cyl(K.bleu, 0.1, 0.02, x - 0.12, 1.07, -0.65, 10);
        for (let j = 0; j < 3; j++) {
          m.tige(K.boisC, [x - 0.2, 1.1, -0.7 + j * 0.04], [x - 0.02, 1.1, -0.7 + j * 0.04], 0.004, 3);
          m.boule(K.cuivre, 0.025, 0.018, 0.02, x - 0.12, 1.11, -0.7 + j * 0.04, 5, 3);
        }
      }
      perso(m, -1.6, 0.05, -1.35, 0, { haut: st('#1d2b53'), bras: 'devant', toque: K.blanc });
      for (let j = 0; j < 4; j++) {
        m.bloc(K.bois, 6, 0.04, 0.26, 0, 0.95 + j * 0.47, AR + 0.15);
        for (let i = 0; i < 28; i++) {
          const S = [K.vertF, K.boisS, K.blanc, K.bleu, K.cuivre][(i * 7 + j * 3) % 5],
            x = -2.9 + i * 0.214;
          m.tour(
            { ...S, rough: 0.2 },
            [
              [0.05, 0],
              [0.053, 0.19],
              [0.02, 0.27],
              [0.02, 0.34],
            ],
            x,
            0.97 + j * 0.47,
            AR + 0.16,
            5,
          );
          m.plaque(K.creme, 0.055, 0.09, x, 1.06 + j * 0.47, AR + 0.216);
        }
      }
      // table basse, tonneaux de saké
      m.bloc(K.boisC, 1.1, 0.05, 0.7, 2.35, 0.72, -0.2, 0.015);
      for (const a of [1, -1]) for (const b of [1, -1]) m.bloc(K.bois, 0.06, 0.7, 0.06, 2.35 + a * 0.48, 0.36, -0.2 + b * 0.28);
      chaise(m, 1.6, -0.2, Math.PI / 2, K.boisS);
      perso(m, 1.62, -0.02, -0.2, Math.PI / 2, { assis: true, haut: K.habits[1], bras: 'leve' });
      chaise(m, 3.08, -0.2, -Math.PI / 2, K.boisS);
      perso(m, 3.05, -0.02, -0.2, -Math.PI / 2, { assis: true, haut: K.habits[6], bras: 'devant' });
      m.tour(
        K.bleu,
        [
          [0.05, 0],
          [0.06, 0.1],
          [0.025, 0.15],
          [0.03, 0.18],
        ],
        2.3,
        0.75,
        -0.15,
        8,
      );
      for (let i = 0; i < 4; i++) m.cyl(K.blanc, 0.08, 0.02, 2.05 + i * 0.2, 0.745, -0.3 + (i % 2) * 0.22, 9);
      const fut = (x, y, z) => {
        m.tour(
          K.creme,
          [
            [0.2, 0],
            [0.25, 0.06],
            [0.26, 0.25],
            [0.25, 0.44],
            [0.2, 0.5],
            [0, 0.5],
          ],
          x,
          y,
          z,
          14,
        );
        for (const h of [0.06, 0.25, 0.44]) m.dans(x, y + h, z, 0, () => m.tore(K.boisC, 0.258, 0.014, 0, 0, 0, 14, 4), { rx: Math.PI / 2 });
        m.lettre(K.rouge, null, '酒', 0.26, 0.005, x, y + 0.25, z + 0.265);
      };
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3 - j; i++) fut(2 + i * 0.53 + j * 0.265, j * 0.5, 1.62);
      // façade en lattes, noren, rangée de lanternes
      for (let i = 0; i < 17; i++) m.bloc(K.bois, 0.06, 2.05, 0.07, -3.12 + i * 0.118, 1.07, AV, 0.01);
      m.bloc(K.bois, 2.1, 0.1, 0.1, -2.17, 2.12, AV, 0.02);
      m.bloc(K.bois, 2.1, 0.3, 0.12, -2.17, 0.16, AV, 0.02);
      m.bloc(K.boisS, 0.14, 2.7, 0.14, -1.08, 1.35, AV, 0.02);
      m.bloc(K.boisS, 0.14, 2.7, 0.14, 1.25, 1.35, AV, 0.02);
      m.bloc(K.boisS, 6.4, 0.14, 0.14, 0, 2.26, AV, 0.02);
      m.dans(0.09, 0, 0, 0, () => noren(m, st('#1d2b53', { rough: 0.85, vent: 1, em: 0.3 }), '居酒屋', 2.1, 0.75, 2.2, AV + 0.13));
      for (let i = 0; i < 7; i++)
        lanterne(m, st(i % 2 ? '#fff0d0' : '#e6261c', { em: i % 2 ? 1.1 : 1.3 }), -2.9 + i * 0.97, 2.32, 1.72, 0.17, 0.36, 12);
      m.tige(K.boisS, [-3.4, 2.8, 1.72], [3.4, 2.8, 1.72], 0.025, 5);
      for (const s of [1, -1]) m.tige(K.boisS, [s * 3.3, 2.8, 1.4], [s * 3.3, 2.8, 1.75], 0.02, 4);
      lanterne(m, st('#e6261c', { em: 1.4 }), -1.55, 1.2, 1.75, 0.3, 0.85, 16);
      mot('居酒屋', 0.22, true, (c, u, v) => m.lettre(st('#1a0a08'), null, c, 0.21, 0.012, -1.55, 1.64 + v, 2.055));
      ardoise(m, -2.6, 1.8, 0.15);
      clim(m, -2.4, 4.15, 0.95);
      return {
        lampes: [
          [-2.5, 2.4, -0.6, 1.5],
          [-0.8, 2.4, -0.6, 1.5],
          [2.3, 2.1, -0.2, 1.6],
          [0, 2.6, -1.8, 1.2],
          [-2, 2.6, -1.9, 1.2],
          [2, 2.6, -1.9, 1],
        ],
        amb: 0.18,
        teinte: [1, 0.8, 0.52],
      };
    },
    pieces(m, r) {
      coque(m, {
        nom: 'タイヤ',
        enseigne: [st('#f2b200', { em: 0.75 }), '#17181c'],
        mur: st('#838a96'),
        sol: [st('#5e636b', { rough: 0.3 }), st('#555a62', { rough: 0.3 })],
        pilier: st('#c98f00'),
        coffre: st('#1b1c20'),
        tube: st('#ff2a10', { em: 2.4 }),
        porte: false,
        force: 0.02,
      });
      const pneu = (x, y, z, rx, R = 0.32, jante) =>
        m.dans(
          x,
          y,
          z,
          0,
          () => {
            m.tour(
              K.caout,
              [
                [R * 0.62, -0.1],
                [R * 0.9, -0.11],
                [R, -0.07],
                [R, -0.02],
                [R * 0.97, -0.015],
                [R * 0.97, 0.015],
                [R, 0.02],
                [R, 0.07],
                [R * 0.9, 0.11],
                [R * 0.62, 0.1],
              ],
              0,
              0,
              0,
              16,
            );
            if (jante) {
              m.tour(
                jante,
                [
                  [R * 0.64, 0.09],
                  [R * 0.58, 0.06],
                  [R * 0.55, -0.05],
                ],
                0,
                0,
                0,
                16,
              );
              for (let i = 0; i < 5; i++) {
                const a = i * 1.2566;
                m.tige(jante, [0, 0.05, 0], [Math.cos(a) * R * 0.6, 0.07, Math.sin(a) * R * 0.6], 0.04, 5, 0.025);
              }
              m.cyl(jante, 0.06, 0.07, 0, 0.03, 0, 8);
              m.cyl(K.noir, R * 0.57, 0.01, 0, -0.06, 0, 14);
            }
          },
          { rx },
        );
      const J = [
        st('#d9dde2', { rough: 0.2, metal: 1 }),
        st('#c79a34', { rough: 0.25, metal: 1 }),
        st('#e8e8ea', { rough: 0.3 }),
        st('#24262c', { rough: 0.3, metal: 0.7 }),
        st('#b3151b', { rough: 0.3, metal: 0.5 }),
      ];
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 6; i++) {
          pneu(-2.9 + i * 0.72, 0.75 + j * 0.72, AR + 0.2, Math.PI / 2, 0.3, J[(i + j * 2) % 5]);
        }
      for (const y of [0.42, 1.14, 1.86]) for (const z of [AR + 0.1, AR + 0.32]) m.tige(K.acier, [-3.3, y, z], [1.1, y, z], 0.018, 5);
      for (const [x, n] of [
        [-3, 5],
        [-2.3, 4],
        [2.95, 4],
      ])
        for (let k = 0; k < n; k++) pneu(x, 0.13 + k * 0.215, 0.55, 0, 0.33);
      // voiture en réparation : coque simplifiée levée par un pont, capot ouvert
      const R1 = st('#1f62c4', { rough: 0.25, metal: 0.3 });
      for (const s of [1, -1]) {
        m.bloc(K.jaune, 0.16, 2.1, 0.2, 0.5 + s * 1.05, 1.05, -0.75, 0.02);
        m.bloc(K.acier, 0.5, 0.06, 0.1, 0.5 + s * 0.8, 0.62, -0.4);
      }
      m.bloc(R1, 1.62, 0.34, 1.5, 0.5, 0.95, -0.72, 0.1);
      m.bloc(R1, 1.5, 0.1, 0.3, 0.5, 0.82, 0.05, 0.04);
      m.bloc(K.noir, 1.3, 0.14, 0.05, 0.5, 0.93, 0.06, 0.01);
      for (const s of [1, -1]) {
        m.bloc(st('#fff2cf', { em: 1.6 }), 0.26, 0.1, 0.04, 0.5 + s * 0.6, 0.98, 0.05, 0.02);
        m.dans(0.5 + s * 0.7, 0.66, -0.3, Math.PI / 2, () => pneu(0, 0, 0, Math.PI / 2, 0.29, J[1]));
      }
      m.dans(0.5, 1.5, -0.75, 0, () => m.bloc(R1, 1.45, 0.04, 0.95, 0, 0, 0, 0.015), { rx: -1.05 });
      m.bloc(K.acier, 0.6, 0.2, 0.5, 0.5, 1.18, -0.6, 0.03);
      for (let i = 0; i < 4; i++) m.tige(K.rouge, [0.3 + i * 0.13, 1.3, -0.8], [0.3 + i * 0.13, 1.3, -0.4], 0.025, 5);
      // servantes d'outils, établi, bidons, mécanicien
      for (const [x, S] of [
        [1.75, K.rouge],
        [2.45, K.bleu],
      ]) {
        m.bloc(S, 0.62, 1, 0.45, x, 0.55, AR + 0.35, 0.03);
        for (let j = 0; j < 6; j++) {
          m.bloc(S, 0.54, 0.12, 0.02, x, 0.18 + j * 0.15, AR + 0.585, 0.008);
          m.tige(K.alu, [x - 0.18, 0.2 + j * 0.15, AR + 0.61], [x + 0.18, 0.2 + j * 0.15, AR + 0.61], 0.009, 4);
        }
      }
      m.bloc(K.gris, 1.7, 1, 0.03, 2.2, 1.75, AR + 0.03);
      for (let i = 0; i < 9; i++) {
        const x = 1.5 + i * 0.17,
          h = 0.2 + r() * 0.3;
        m.tige(K.alu, [x, 1.95, AR + 0.07], [x, 1.95 - h, AR + 0.07], 0.012, 4);
        m.tore(K.alu, 0.025, 0.01, x, 1.95 - h, AR + 0.07, 7, 3);
      }
      for (let i = 0; i < 5; i++) {
        m.bloc(pris(r, K.goods), 0.16, 0.26, 0.1, 1.55 + i * 0.22, 1.19, AR + 0.33, 0.02);
        m.cyl(K.noir, 0.025, 0.05, 1.55 + i * 0.22, 1.32, AR + 0.33, 6);
      }
      perso(m, 1.75, 0, -0.3, -1.1, { haut: K.rouge, bas: K.rouge, bras: 'devant' });
      m.tour(
        K.bleu,
        [
          [0.28, 0],
          [0.28, 0.28],
          [0.295, 0.3],
          [0.28, 0.32],
          [0.28, 0.56],
          [0.295, 0.58],
          [0.28, 0.6],
          [0.28, 0.86],
          [0, 0.86],
        ],
        2.9,
        0,
        -0.55,
        14,
      );
      // devant : pile de pneus, compresseur, panneau tournant de contrôle
      for (let k = 0; k < 3; k++) pneu(-2.7, 0.13 + k * 0.215, 1.75, 0, 0.33);
      pneu(-1.95, 0.33, 1.55, Math.PI / 2 - 0.2, 0.33, J[1]);
      pneu(2.6, 0.33, 1.55, Math.PI / 2 - 0.2, 0.33, J[0]);
      m.dans(2, 0.3, 1.7, 0, () => {
        m.dans(
          0,
          0,
          0,
          0,
          () =>
            m.tour(
              K.rouge,
              [
                [0, -0.35],
                [0.14, -0.32],
                [0.17, -0.25],
                [0.17, 0.25],
                [0.14, 0.32],
                [0, 0.35],
              ],
              0,
              0,
              0,
              12,
            ),
          { rz: Math.PI / 2 },
        );
        m.bloc(K.noir, 0.3, 0.2, 0.22, 0, 0.26, 0, 0.03);
        for (const s of [1, -1]) m.dans(s * 0.22, -0.2, 0, Math.PI / 2, () => m.tore(K.caout, 0.08, 0.025, 0, 0, 0, 10, 5));
      });
      m.bloc(st('#c98f00'), 6.3, 0.16, 0.12, 0, 2.62, AV, 0.02);
      m.cyl(st('#6d7480', { metal: 0.6, rough: 0.4 }), 0.14, 0.001, 0, 2.5, AV);
      m.dans(
        0,
        2.5,
        AV,
        0,
        () =>
          m.tour(
            st('#8b919c', { metal: 0.7, rough: 0.4 }),
            [
              [0.16, -3.1],
              [0.16, 3.1],
            ],
            0,
            0,
            0,
            12,
          ),
        { rz: Math.PI / 2 },
      );
      return {
        lampes: [
          [-2, 2.7, -1.4, 1.1],
          [0, 2.7, -1.4, 1.1],
          [2, 2.7, -1.4, 1.1],
          [-1, 2.7, 0.6, 1.1],
          [1.5, 2.7, 0.6, 1.1],
        ],
        amb: 0.24,
      };
    },
    rideau(m, r) {
      const F = st('#767c88', { rough: 0.45, metal: 0.55 }),
        F2 = st('#666c78', { rough: 0.5, metal: 0.55 });
      coque(m, {
        nom: '貸店舗',
        enseigne: [st('#3a3d46', { em: 0.12 }), '#c9ccd4'],
        ferme: true,
        pilier: K.gris,
        coffre: K.gris,
        tube: st('#20222a'),
        force: 0.35,
      });
      const n = 30,
        dy = 2.62 / n;
      for (let k = 0; k < n; k++) {
        const y = 0.06 + k * dy;
        for (let j = 0; j < 4; j++) {
          const a = (Math.PI * j) / 4,
            b = (Math.PI * (j + 1)) / 4,
            P = (q) => [y + dy * (0.5 - Math.cos(q) * 0.5), AV - 0.02 + Math.sin(q) * 0.03],
            [y0, z0] = P(a),
            [y1, z1] = P(b),
            c = (a + b) / 2;
          m.face(
            k % 2 ? F : F2,
            [
              [-3.2, y0, z0],
              [3.2, y0, z0],
              [3.2, y1, z1],
              [-3.2, y1, z1],
            ],
            [0, -Math.cos(c), Math.sin(c)],
          );
        }
      }
      for (const s of [1, -1]) m.bloc(K.acier, 0.1, 2.7, 0.12, s * 3.22, 1.35, AV + 0.01);
      m.bloc(K.acier, 6.4, 0.1, 0.09, 0, 0.06, AV + 0.02, 0.01);
      for (const x of [-1.6, 1.6]) m.bloc(K.noir, 0.22, 0.06, 0.03, x, 0.12, AV + 0.07, 0.01);
      m.bloc(K.acier, 0.1, 0.14, 0.05, 0, 0.17, AV + 0.05, 0.01);
      // graffiti : ombres, contour et remplissage en couches de peinture
      const z = AV + 0.018,
        enc = (t, x, y, s, pas, a, b, c, k) =>
          mot(t, pas, false, (ch, u) =>
            m.dans(
              x + u,
              y + Math.sin(u * 2 + k) * 0.1,
              z,
              0,
              () => {
                m.neon(c, ch, s, 0.045, 0, 0, -0.022);
                m.lettre(b, null, ch, s * 1.03, 0, 0.05, -0.05, 0.004);
                m.lettre(a, null, ch, s, 0, 0, 0, 0.012);
              },
              { rz: Math.sin(u * 3 + k) * 0.13 },
            ),
          );
      for (const [x, y, a, b, c] of [
        [-1.2, 1.25, 1.5, 0.85, '#1f8a8c'],
        [1.3, 1.45, 1.3, 0.8, '#8a2f8c'],
        [0.1, 0.9, 1.7, 0.6, '#24408c'],
      ]) {
        const P = [];
        for (let i = 0; i < 44; i++) {
          const q = (i / 44) * 6.283,
            w = 0.86 + 0.16 * Math.abs(Math.sin(q * 4 + x));
          P.push([x + Math.cos(q) * a * w, y + Math.sin(q) * b * w, z - 0.005 + x * 0.0008]);
        }
        m.face(st(c, { rough: 0.6 }), P, [0, 0, 1]);
      }
      for (let i = 0; i < 26; i++) {
        const x = -2.7 + r() * 5.3,
          y = 0.45 + r() * 1.9,
          R = 0.015 + r() * r() * 0.09;
        m.dans(
          x,
          y,
          z - 0.001 + i * 0.0002,
          0,
          () => m.cyl(st(['#1f8a8c', '#8a2f8c', '#ff5fa8', '#5ff2ff'][i % 4], { em: 0.12 }), R, 0.002, 0, 0, 0, 9),
          { rx: Math.PI / 2 },
        );
      }
      enc('DRIFT', -0.35, 1.55, 1.15, 0.95, st('#ff5fa8', { em: 0.28 }), st('#5ff2ff', { em: 0.2 }), st('#120a18'), 1);
      enc('夜走', 1.9, 0.72, 0.75, 0.75, st('#ffe14a', { em: 0.25 }), st('#ff5a18', { em: 0.2 }), st('#120a18'), 3);
      enc('26', -2.45, 0.7, 0.6, 0.45, st('#2dffb3', { em: 0.25 }), st('#24408c'), st('#120a18'), 5);
      for (let i = 0; i < 9; i++) {
        const x = -2.3 + r() * 4.4,
          y = 1.05 + r() * 0.4,
          h = 0.2 + r() * 0.5;
        m.bloc(st('#ff5fa8', { em: 0.2 }), 0.022, h, 0.006, x, y - h / 2, z + 0.01);
      }
      // affiches, compteurs, applique, bidons
      for (let i = 0; i < 4; i++)
        m.dans(3.36, 1 + (i % 2) * 0.5, AV + 0.06, 0, () => m.plaque(pris(r, K.goods), 0.24, 0.34, 0, 0, 0.1 + i * 0.002), { rz: (r() - 0.5) * 0.1 });
      m.bloc(K.acier, 0.3, 0.42, 0.14, -3.33, 1.55, AV + 0.17, 0.02);
      m.cyl(K.blanc, 0.1, 0.02, -3.33, 1.6, AV + 0.24, 10);
      m.cable(
        K.noir,
        [
          [-3.33, 1.76, AV + 0.16],
          [-3.33, 2.75, AV + 0.16],
        ],
        0.015,
        5,
      );
      for (const x of [-1.8, 1.8]) {
        m.bloc(K.noir, 0.3, 0.08, 0.2, x, 2.68, AV + 0.25, 0.02);
        m.dalle(K.lampe, 0.24, 0.14, x, 2.635, AV + 0.25, true);
      }
      clim(m, 1.5, 4.15, 0.95);
      clim(m, -0.4, 4.15, 0.95);
      return {
        lampes: [
          [-1.8, 2.8, 1.75, 1],
          [1.8, 2.8, 1.75, 1],
        ],
        amb: 0.05,
        tout: true,
      };
    },
  };
  const TYPES = Object.keys(BOUTIQUES),
    FACADE = {
      superette: ['#0e9a5e', '#f0f7ff'],
      ramen: ['#c0181d', '#ffc27a'],
      arcade: ['#5a24e0', '#a98bff'],
      cafe: ['#6b3f22', '#ffcf94'],
      pachinko: ['#ff2d95', '#ffd9c0'],
      fleuriste: ['#1f8a56', '#fff2dc'],
      izakaya: ['#c2551c', '#ffb566'],
      pieces: ['#f2b200', '#eef2f8'],
      rideau: ['#4a4d57', '#3a3d46'],
    };

  // Version lointaine : même volume, une centaine de pièces ; prend la couleur de la boutique
  function boutiqueLoin(r) {
    const m = new Modele(),
      t = (h, o) => st(h, { tint: 1, ...o }),
      g = st('#33353d');
    for (const s of [1, -1]) {
      m.bloc(g, 0.3, 2.85, 1.3, s * 3.35, 1.4, 0.6, 0, 'gda');
      m.face(
        t('#9a8a80', { tint: 0.3, em: 0.5 }),
        [
          [s * 3.2, 0, AR],
          [s * 3.2, 0, AV],
          [s * 3.2, 2.8, AV],
          [s * 3.2, 2.8, AR],
        ],
        [-s, 0, 0],
      );
    }
    m.dalle(st('#5a5048', { em: 0.25 }), 6.5, 3.6, 0, 0.04, -0.6);
    m.plaque(t('#ffffff', { tint: 0.3, em: 0.62 }), 6.5, 2.8, 0, 1.4, AR);
    m.dalle(st('#fff0d8', { em: 0.5 }), 6.5, 3.6, 0, 2.8, -0.6, true);
    for (const x of [-2, 0, 2]) m.dalle(K.lampe, 1.4, 0.2, x, 2.76, -0.2, true);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 9; i++)
        m.article({ ...pris(r, K.goods), em: 0.45, tint: 0.25 }, 0.3 + r() * 0.3, 0.25 + r() * 0.1, 0.2, -2.9 + i * 0.72, 0.3 + j * 0.5, AR + 0.2);
    m.bloc(st('#5a3a26', { em: 0.3 }), 4.6, 0.95, 0.4, -0.2, 0.5, -0.3);
    for (let i = 0; i < 4; i++) {
      const x = -2.3 + i * 1.4,
        S = { ...K.habits[(i * 2) % 8], em: 0.25 };
      m.tige(S, [x, 0.1, 0.3], [x, 1.35, 0.3], 0.17, 6, 0.2);
      m.boule({ ...K.peau2, em: 0.25 }, 0.1, 0.13, 0.1, x, 1.58, 0.3, 6, 4);
    }
    m.bloc(g, 6.96, 0.94, 0.52, 0, 3.22, 1.2);
    m.plaque(t('#ffffff', { em: 0.85 }), 6.7, 0.74, 0, 3.22, 1.47);
    for (let i = 0; i < 4; i++) m.bloc(st('#fff6e0', { em: 1.5 }), 0.42, 0.42, 0.05, -1.2 + i * 0.8, 3.22, 1.49, 0, 'a');
    m.bloc(K.beton, 7, 0.1, 1.5, 0, 3.74, 0.74, 0, 'gdha');
    for (const x of [-2.1, -1, 1, 2.1]) m.bloc(K.acier, 0.07, 2.7, 0.08, x, 1.35, AV, 0, 'gda');
    m.bloc(K.acier, 6.4, 0.08, 0.08, 0, 2.3, AV, 0, 'ba');
    return m.sortie();
  }
  // À plus de 105 m : vitrine éclairée, enseigne et auvent, 20 triangles
  function boutiqueTresLoin() {
    const m = new Modele(),
      t = (o) => st('#ffffff', { tint: 1, ...o });
    m.plaque(t({ tint: 0.3, em: 0.6 }), 6.5, 2.75, 0, 1.4, AV + 0.02);
    m.plaque(st('#241c1c', { em: 0.3 }), 6.5, 0.9, 0, 0.46, AV + 0.05);
    for (const x of [-3.35, -1.1, 1.1, 3.35]) m.plaque(st('#23252c'), 0.2, 2.8, x, 1.4, AV + 0.08);
    m.bloc(t({ em: 0.8 }), 6.9, 0.8, 0.5, 0, 3.22, 1.2, 0, 'gdha');
    return m.sortie();
  }
  // Poteau vu de loin
  function poteauLoin() {
    const m = new Modele();
    m.tige(K.beton, [0, -0.1, 0], [0, 9.6, 0], 0.19, 6, 0.12);
    for (const [y, l] of [
      [8.5, 2.1],
      [7.7, 1.7],
    ])
      m.bloc(K.acier, 0.4, 0.13, l, 0, y, 0);
    for (const s of [1, -1]) m.tige(K.gris, [0, 6.15, s * 0.46], [0, 7.1, s * 0.46], 0.27, 6, 0.27, true);
    return m.sortie();
  }
  function rideauLoin() {
    const m = new Modele(),
      g = st('#4a4d57');
    m.bloc(g, 7, 3.7, 1.2, 0, 1.85, 0.6, 0, 'gdha');
    m.plaque(st('#6d737f', { em: 0.06 }), 6.3, 2.6, 0, 1.35, AV + 0.02);
    for (let i = 0; i < 5; i++)
      m.dans(-2 + i * 0.9, 1.5 + (i % 2) * 0.12, AV + 0.03, 0, () => m.plaque(st('#ff5fa8', { em: 0.3 }), 0.6, 0.8, 0, 0, 0), {
        rz: i % 2 ? 0.1 : -0.1,
      });
    m.bloc(g, 6.96, 0.94, 0.3, 0, 3.22, 1.3);
    return m.sortie();
  }

  /* ================= 4. ENSEIGNES ================= */
  // [texte, fond, lettres, genre] ; genre : caisson lumineux, néon sur coffre sombre, cubes empilés, ampoules qui courent
  const ENSEIGNES = [
    ['居酒屋', '#d8281e', '#fff3d0', 'caisson'],
    ['ラーメン', '#f2c21a', '#c01212', 'caisson'],
    ['カラオケ', '#8a14d8', '#ffffff', 'ampoules'],
    ['寿司', '#0b4fd8', '#ffffff', 'cubes'],
    ['ホテル', '#1a1024', '#ff4fae', 'neon'],
    ['薬局', '#0f9a50', '#ffffff', 'cubes'],
    ['焼肉', '#141012', '#ff5a1e', 'neon'],
    ['喫茶店', '#0fa2b4', '#ffffff', 'caisson'],
    ['ゲーム', '#10102c', '#2fe0ff', 'neon'],
    ['麻雀', '#127a38', '#ffe14a', 'ampoules'],
    ['ドリフト', '#141018', '#ff3da0', 'neon'],
    ['駐車場', '#1d4ed8', '#ffe14a', 'caisson'],
    ['酒', '#e8e2d4', '#c81414', 'cubes'],
    ['牛丼', '#e8641a', '#ffffff', 'caisson'],
    ['本', '#6a34d8', '#ffffff', 'cubes'],
    ['夜景', '#0c0c26', '#8f7bff', 'neon'],
  ];

  /* Enseigne en lame : fixée à la façade à x = 0, elle avance vers +x ; faces en ±z. av = face travaillée (1 ou -1), y = bas */
  function lame(m, r, [t, bg, fg, genre], y, w, av) {
    const L = [...t],
      n = L.length,
      pas = w * 0.92,
      h = n * pas + w * 0.3,
      ep = 0.34,
      x = 0.45 + w / 2,
      cy = y + h / 2,
      fond = st(bg, { em: genre === 'neon' ? 0.12 : 0.62 }),
      T = st(fg, { em: 0.5 });
    m.bloc(K.acier, w, h, ep, x, cy, 0, 0.05);
    for (const k of [y + h * 0.16, y + h * 0.84]) {
      m.bloc(K.acier, 0.5, 0.1, 0.1, 0.22, k, 0, 0.01);
      m.bloc(K.gris, 0.06, 0.4, 0.34, 0.03, k, 0, 0.01);
      m.tige(K.acier, [0.04, k + 0.55, 0], [0.42, k + 0.06, 0], 0.02, 5);
    }
    m.bloc(K.gris, w + 0.1, 0.08, ep + 0.1, x, y + h + 0.02, 0, 0.015);
    m.bloc(K.gris, w + 0.1, 0.06, ep + 0.1, x, y - 0.01, 0, 0.015);
    m.bloc(K.gris, 0.22, 0.3, 0.16, 0.17, y + h * 0.5, 0.1, 0.02);
    m.cable(
      K.noir,
      [
        [0.05, y + h * 0.5 - 0.5, 0.12],
        [0.17, y + h * 0.5 - 0.6, 0.14],
        [0.2, y + h * 0.5 - 0.12, 0.12],
      ],
      0.015,
      4,
    );
    const casse = r() < 0.16 ? 2 : 0,
      clig = genre === 'ampoules' && r() < 0.5 ? 1.2 : 0;
    for (const s of [1, -1])
      m.dans(x, cy, (s * ep) / 2, s > 0 ? 0 : Math.PI, () => {
        const fin = s === av,
          taille = w * 0.8;
        if (genre === 'cubes')
          L.forEach((c, k) => {
            const v = ((n - 1) / 2 - k) * pas;
            fin ? m.bloc(fond, w * 0.94, pas * 0.93, 0.14, 0, v, 0.06, 0.035, 'gdbha') : m.plaque(fond, w * 0.94, pas * 0.93, 0, v, 0.01);
            m.lettre(st(fg, { em: 1.35 }), fin && T, c, taille, 0.05, 0, v, fin ? 0.13 : 0.012);
          });
        else {
          m.plaque(fond, w - 0.14, h - 0.14, 0, 0, 0.006);
          L.forEach((c, k) => {
            const v = ((n - 1) / 2 - k) * pas,
              an = casse && k === n - 1 ? 2.3 : clig ? 1 + k * 0.08 : 0;
            if (genre === 'neon' && fin) {
              m.lettre(st(fg, { em: 0.16 }), null, c, taille, 0.02, 0, v, 0.006, c === 'ー');
              m.neon(st(fg, { em: 3, anim: an }), c, taille, 0.024, 0, v, 0.075, c === 'ー');
            } else m.lettre(st(fg, { em: genre === 'neon' ? 1.8 : 1.35, anim: an }), fin && T, c, taille, fin ? 0.07 : 0.01, 0, v, 0.006, c === 'ー');
          });
        }
        if (genre === 'ampoules') {
          const per = 2 * (w + h),
            q = Math.round(per / 0.3);
          for (let k = 0; k < q; k++) {
            let d = (k / q) * per;
            const a = w / 2 - 0.06,
              b = h / 2 - 0.06;
            let p;
            if (d < w) p = [-a + (d / w) * 2 * a, -b];
            else if ((d -= w) < h) p = [a, -b + (d / h) * 2 * b];
            else if ((d -= h) < w) p = [a - (d / w) * 2 * a, b];
            else p = [-a, b - ((d - w) / h) * 2 * b];
            m.boule(st('#ffe6a0', { em: 3.2, anim: 3 + ((k / 6) % 1) }), 0.045, 0.045, 0.04, ...p, 0.04, fin ? 5 : 3, 3);
          }
        } else
          m.cadre(st(genre === 'neon' ? fg : '#ffffff', { em: genre === 'neon' ? 2.6 : 1.7 }), w - 0.12, h - 0.12, 0, 0, 0.035, 0.022, fin ? 5 : 3);
      });
    return h;
  }
  // Grand panneau plat sur la façade, éclairé par des rampes
  function bandeau(m, [t, bg, fg], y, w, h) {
    const n = [...t].length,
      c = Math.min(h * 0.74, (w * 0.86) / n / 1.12);
    m.bloc(K.acier, w, h, 0.26, 0, y, 0.2, 0.04);
    m.plaque(st(bg, { em: 0.55 }), w - 0.16, h - 0.16, 0, y, 0.335);
    m.cadre(st('#ffffff', { em: 1.6 }), w - 0.1, h - 0.1, 0, y, 0.36, 0.02, 5);
    mot(t, c * 1.12, false, (q, x) => m.lettre(st(fg, { em: 1.4 }), st(fg, { em: 0.4 }), q, c, 0.1, x, y, 0.34));
    for (let k = 0; k < Math.ceil(w / 1.6); k++) {
      const x = -w / 2 + ((k + 0.5) * w) / Math.ceil(w / 1.6);
      m.cable(
        K.noir,
        [
          [x, y + h / 2, 0.25],
          [x, y + h / 2 + 0.22, 0.5],
          [x, y + h / 2 + 0.16, 0.8],
        ],
        0.015,
        4,
      );
      m.bloc(K.noir, 0.26, 0.07, 0.1, x, y + h / 2 + 0.14, 0.84, 0.01);
      m.dalle(K.lampe, 0.22, 0.07, x, y + h / 2 + 0.1, 0.84, true);
    }
  }
  // Lettres géantes sur charpente, en toiture
  // Enseignes lointaines
  function motLoin(m, [t, bg, fg], x, y, z, w, h, debout) {
    const n = [...t].length,
      pas = (debout ? h : w) / (n + 0.3);
    m.bloc(st(bg, { em: 0.6 }), w, h, 0.3, x, y, z, 0, 'gdbhra');
    for (const s of [1, -1])
      for (let k = 0; k < n; k++) {
        const d = ((n - 1) / 2 - k) * pas,
          a = Math.min(debout ? w : pas, debout ? pas : h) * 0.5;
        m.plaque(st(fg, { em: 1.25 }), a, a, debout ? x : x - d, debout ? y + d : y, z + s * 0.17, s < 0);
      }
  }
  const lameLoin = (m, E, y, w) => {
    const h = [...E[0]].length * w * 0.92 + w * 0.3;
    motLoin(m, E, 0.45 + w / 2, y + h / 2, 0, w, h, 1);
  };
  function toiture(m, [t, , fg], taille) {
    const n = [...t].length,
      w = n * taille * 1.12,
      F = st(fg === '#c01212' || fg === '#c81414' ? '#ff3a2a' : fg, { em: 1.7 }),
      T = st(fg, { em: 0.4 }),
      y = 1.1 + taille / 2;
    for (let k = 0; k <= n; k++) {
      const x = -w / 2 + (k * w) / n;
      m.tige(K.acier, [x, 0, 0], [x, taille + 1.2, 0], 0.05, 5);
      m.tige(K.acier, [x, taille + 0.9, 0], [x, 0, -1.6], 0.035, 5);
      if (k < n) {
        m.tige(K.acier, [x, 0.2, 0], [x + w / n, taille + 1, 0], 0.03, 4);
        m.tige(K.acier, [x + w / n, 0.2, 0], [x, taille + 1, 0], 0.03, 4);
      }
    }
    for (const v of [0.9, taille + 1.2]) m.tige(K.acier, [-w / 2, v, 0], [w / 2, v, 0], 0.045, 5);
    mot(t, taille * 1.12, false, (c, x) => {
      m.lettre(F, T, c, taille, 0.22, x, y, 0.08);
    });
  }
  // Colonne tournante à quatre faces
  function tournante() {
    const m = new Modele(),
      C = [
        ['酒', '#c81414', '#ffffff'],
        ['珈', '#5a3018', '#ffe9c8'],
        ['酒', '#c81414', '#ffffff'],
        ['珈', '#5a3018', '#ffe9c8'],
      ];
    m.bloc(K.acier, 0.86, 1.5, 0.86, 0, 0, 0, 0.05);
    C.forEach(([t, b, f], k) =>
      m.dans(0, 0, 0, (k * Math.PI) / 2, () => {
        m.plaque(st(b, { em: 0.7 }), 0.74, 1.36, 0, 0, 0.435);
        m.lettre(st(f, { em: 1.5 }), st(f, { em: 0.5 }), t, 0.62, 0.05, 0, 0.22, 0.436);
        m.lettre(st(f, { em: 1.3 }), null, '処', 0.42, 0.03, 0, -0.38, 0.436);
        m.cadre(st('#ffffff', { em: 1.8 }), 0.76, 1.38, 0, 0, 0.45, 0.016, 5);
      }),
    );
    m.cyl(K.jaune, 0.3, 0.1, 0, 0.76, 0, 16);
    m.cyl(K.jaune, 0.3, 0.1, 0, -0.86, 0, 16);
    m.boule(st('#ffb02a', { em: 3, anim: 1 }), 0.1, 0.12, 0.1, 0, 0.95, 0, 8, 6);
    return m.sortie();
  }

  /* ================= 5. MOBILIER ================= */
  const MOBILIER = {
    // Poteau en béton : traverses, isolateurs, transformateurs, coffrets, échelons
    poteau(m) {
      const cer = st('#d9d4c8', { rough: 0.25 }),
        tr = st('#8d929c', { rough: 0.45, metal: 0.4 });
      m.tour(
        K.beton,
        [
          [0.2, -0.12],
          [0.19, 0],
          [0.12, 9.6],
          [0, 9.62],
        ],
        0,
        0,
        0,
        12,
      );
      for (let k = 0; k < 9; k++)
        m.tour(
          k % 2 ? K.noir : K.jaune,
          [
            [0.203 - k * 0.0012, 0.5 + k * 0.16],
            [0.202 - k * 0.0012, 0.66 + k * 0.16],
          ],
          0,
          0,
          0,
          12,
        );
      for (let k = 0; k < 13; k++) {
        const y = 2.4 + k * 0.42,
          s = k % 2 ? 1 : -1;
        m.tige(K.acier, [0, y, s * 0.1], [0, y, s * 0.32], 0.012, 4);
        m.tige(K.acier, [0, y, s * 0.32], [0, y + 0.05, s * 0.32], 0.012, 4);
      }
      const iso = (x, y, z, h = 1) => {
        m.tige(K.acier, [x, y, z], [x, y + 0.08, z], 0.02, 5);
        m.tour(
          cer,
          [
            [0.03, 0.06],
            [0.07, 0.08],
            [0.045, 0.12],
            [0.065, 0.14],
            [0.04, 0.18],
            [0.055, 0.2],
            [0.03, 0.25 * h],
            [0, 0.26 * h],
          ],
          x,
          y,
          z,
          8,
        );
      };
      for (const [y, l, L] of [
        [8.45, 2.1, [-0.95, -0.35, 0.35, 0.95]],
        [7.65, 1.7, [-0.75, 0.75]],
      ]) {
        m.bloc(K.acier, 0.09, 0.11, l, 0.16, y, 0, 0.01);
        m.bloc(K.acier, 0.09, 0.11, l, -0.16, y, 0, 0.01);
        for (const s of [1, -1]) m.tige(K.acier, [0.16, y, s * l * 0.36], [0.14, y - 0.55, 0], 0.018, 4);
        for (const z of L) iso(0.0, y + 0.05, z);
        for (const z of L) m.bloc(K.acier, 0.36, 0.03, 0.08, 0, y + 0.06, z);
      }
      for (const s of [1, -1]) {
        m.tour(
          tr,
          [
            [0, 0],
            [0.25, 0.01],
            [0.27, 0.05],
            [0.27, 0.85],
            [0.29, 0.87],
            [0.29, 0.92],
            [0.22, 0.98],
            [0, 1],
          ],
          0.02,
          6.15,
          s * 0.46,
          14,
        );
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 6.283;
          m.dans(0.02 + Math.cos(a) * 0.285, 6.58, s * 0.46 + Math.sin(a) * 0.285, -a, () => m.bloc(tr, 0.06, 0.6, 0.012, 0, 0, 0));
        }
        iso(-0.08, 7.12, s * 0.38, 0.8);
        iso(0.12, 7.12, s * 0.54, 0.8);
        m.cable(
          K.noir,
          [
            [-0.08, 7.32, s * 0.38],
            [-0.2, 7.5, s * 0.5],
            [0, 7.82, s * 0.75],
          ],
          0.012,
          4,
        );
        m.cable(
          K.noir,
          [
            [0.12, 7.32, s * 0.54],
            [0.24, 7.6, s * 0.6],
            [0.1, 8.3, s * 0.4],
            [0, 8.6, s * 0.35],
          ],
          0.012,
          4,
        );
        m.bloc(K.acier, 0.1, 0.07, 0.5, 0.02, 6.3, s * 0.3);
        m.bloc(K.acier, 0.1, 0.07, 0.5, 0.02, 6.9, s * 0.3);
      }
      m.bloc(st('#b8bcc4', { rough: 0.5 }), 0.3, 0.6, 0.22, 0, 3.9, 0.27, 0.02);
      m.bloc(st('#b8bcc4', { rough: 0.5 }), 0.24, 0.36, 0.18, 0, 4.8, 0.25, 0.02);
      m.cable(
        K.noir,
        [
          [0, 4.2, 0.27],
          [0.02, 5.5, 0.16],
          [0.05, 6.2, 0.2],
        ],
        0.025,
        5,
      );
      m.cable(
        K.noir,
        [
          [0, 3.6, 0.27],
          [0.16, 2.2, 0.12],
          [0.17, 0, 0.12],
        ],
        0.03,
        5,
      );
      for (const y of [3.7, 4.1, 4.7, 5.9, 7.3])
        m.tour(
          K.acier,
          [
            [0.175, y],
            [0.175, y + 0.05],
          ],
          0,
          0,
          0,
          12,
        );
      m.dans(-0.2, 2.75, 0, -Math.PI / 2, () => {
        m.bloc(st('#1f8a56', { em: 0.25 }), 0.3, 0.75, 0.02, 0, 0, 0, 0.006);
        m.lettre(K.blanc, null, '夜', 0.22, 0.004, 0, 0.2, 0.01);
        m.lettre(K.blanc, null, '町', 0.22, 0.004, 0, -0.06, 0.01);
      });
      m.tore(K.noir, 0.16, 0.03, 0.02, 6.02, 0, 12, 5);
    },
    lampadaire(m) {
      const g = st('#3a4150', { rough: 0.35, metal: 0.7 });
      m.tour(
        g,
        [
          [0.2, -0.12],
          [0.2, 0.06],
          [0.15, 0.12],
          [0.14, 0.5],
          [0.1, 0.62],
          [0.075, 7.4],
        ],
        0,
        0,
        0,
        12,
      );
      m.bloc(K.acier, 0.16, 0.34, 0.02, 0, 0.32, 0.13, 0.005);
      const P = [];
      for (let k = 0; k <= 9; k++) {
        const a = ((k / 9) * Math.PI) / 2;
        P.push([0, 7.35 + Math.sin(a) * 0.85, (1 - Math.cos(a)) * 1.0]);
      }
      P.push([0, 8.24, 2.5]);
      m.cable(g, P, 0.055, 8);
      m.tige(g, [0, 7, 0.02], [0, 8.05, 1.3], 0.02, 5);
      m.bloc(g, 0.34, 0.1, 1, 0, 8.26, 2.9, 0.035);
      for (let k = 0; k < 5; k++) m.bloc(g, 0.3, 0.05, 0.02, 0, 8.33, 2.6 + k * 0.14);
      m.dalle(st('#ffe9c4', { em: 6 }), 0.25, 0.8, 0, 8.205, 2.9, true);
      // bannière de fête côté trottoir, lisible dans les deux sens de circulation
      m.tige(g, [0, 5.9, 0], [0, 5.9, -0.72], 0.02, 5);
      m.tige(g, [0, 4.35, 0], [0, 4.35, -0.72], 0.014, 5);
      m.dans(0, 0, -0.38, Math.PI / 2, () => {
        m.tissu(st('#c2185b', { em: 0.4 }), 0.54, 1.54, 0, 5.88, 0, 1, 0.02, 6, 5);
        for (const a of [0, Math.PI])
          m.dans(0, 0, 0, a, () => ['夜', '祭'].forEach((c, k) => m.lettre(st('#fff3d6', { em: 0.8 }), null, c, 0.4, 0.035, 0, 5.45 - k * 0.5, 0)));
      });
    },
    // Feu tricolore sur potence, plus feu piéton : +z vers la route
    feu(m) {
      const g = st('#5a606c', { rough: 0.4, metal: 0.6 });
      m.tour(
        g,
        [
          [0.17, -0.12],
          [0.17, 0.3],
          [0.11, 0.36],
          [0.09, 6.9],
          [0, 6.95],
        ],
        0,
        0,
        0,
        12,
      );
      m.cable(
        g,
        [
          [0, 6.5, 0],
          [0, 6.75, 0.9],
          [0, 6.85, 4.4],
        ],
        0.055,
        7,
      );
      m.tige(g, [0, 5.7, 0], [0, 6.75, 1.5], 0.025, 5);
      const C = [
        ['#19ffb0', 0.1],
        ['#ffb11a', 0.4],
        ['#ff2414', 0.7],
      ];
      for (const s of [1, -1])
        m.dans(0, 6.98, 3.6, (s * Math.PI) / 2, () => {
          m.bloc(K.noir, 1.5, 0.52, 0.22, 0, 0, 0.14, 0.05);
          m.bloc(K.gris, 1.62, 0.64, 0.02, 0, 0, 0.03, 0.008);
          C.forEach(([c, a], k) => {
            const x = (k - 1) * 0.46;
            m.dans(
              x,
              0,
              0.255,
              0,
              () => {
                m.cyl(st(c, { em: 4.5, anim: 6 + a }), 0.17, 0.02, 0, 0, 0, 14);
              },
              { rx: Math.PI / 2 },
            );
            for (let j = 0; j < 7; j++) {
              const u = (j / 6) * Math.PI,
                v = Math.min(Math.PI, u + Math.PI / 6),
                A = [x + Math.cos(u) * 0.2, Math.sin(u) * 0.2],
                B = [x + Math.cos(v) * 0.2, Math.sin(v) * 0.2];
              if (j < 6)
                for (const d of [1, -1])
                  m.face(
                    K.noir,
                    [
                      [...A, 0.25],
                      [...B, 0.25],
                      [...B, 0.46],
                      [...A, 0.42],
                    ],
                    [Math.cos(u) * d, Math.sin(u) * d, 0],
                  );
            }
          });
        });
      m.dans(0, 2.75, 0.1, 0, () => {
        m.bloc(K.noir, 0.34, 0.7, 0.24, 0, 0, 0.1, 0.03);
        m.plaque(st('#ff2414', { em: 2.6, anim: 6.1 }), 0.24, 0.26, 0, 0.17, 0.222);
        m.plaque(st('#19ffb0', { em: 2.6, anim: 6.7 }), 0.24, 0.26, 0, -0.17, 0.222);
      });
      m.bloc(K.jaune, 0.16, 0.26, 0.12, 0, 1.15, 0.14, 0.02);
      m.cyl(K.rouge, 0.04, 0.03, 0, 1.12, 0.2, 8);
      m.bloc(st('#b8bcc4'), 0.5, 1.1, 0.34, 0.55, 0.5, 0, 0.03);
      m.bloc(K.beton, 0.6, 0.12, 0.44, 0.55, -0.03, 0, 0.02);
    },
    // Deux distributeurs garnis de canettes et un bac de tri
    distributeurs(m, r) {
      for (const [x, c, li] of [
        [-0.62, '#c01f2e', '#fff6ea'],
        [0.62, '#1f5fc0', '#eaf4ff'],
      ])
        m.dans(x, 0, 0, 0, () => {
          const S = st(c, { rough: 0.3, em: 0.12 }),
            W = 1.14,
            D = 0.74;
          m.bloc(S, 0.06, 1.86, D, -W / 2 + 0.03, 0.95, 0, 0.02);
          m.bloc(S, 0.06, 1.86, D, W / 2 - 0.03, 0.95, 0, 0.02);
          m.bloc(S, W, 0.1, D, 0, 1.88, 0, 0.02);
          m.bloc(S, W - 0.1, 0.74, D - 0.06, 0, 0.4, 0.0, 0.01);
          m.bloc(K.noir, W, 0.1, D, 0, 0.0, 0);
          m.plaque(st(li, { em: 1.05 }), W - 0.12, 1.05, 0, 1.3, 0.1);
          for (const s of [1, -1]) m.tige(st('#ffffff', { em: 3 }), [s * 0.5, 0.82, 0.3], [s * 0.5, 1.8, 0.3], 0.018, 5);
          for (let j = 0; j < 3; j++) {
            const y = 0.84 + j * 0.33;
            m.bloc(K.blanc, W - 0.12, 0.025, 0.24, 0, y, 0.22);
            m.plaque(st('#ffffff', { em: 0.9 }), W - 0.14, 0.055, 0, y - 0.012, 0.346);
            for (let i = 0; i < 9; i++) {
              const B = { ...pris(r, K.boissons), em: 0.75 },
                px = -0.44 + i * 0.11;
              if (j === 2)
                m.tour(
                  B,
                  [
                    [0.034, 0],
                    [0.036, 0.13],
                    [0.016, 0.18],
                    [0.016, 0.22],
                    [0, 0.22],
                  ],
                  px,
                  y + 0.012,
                  0.24,
                  8,
                );
              else {
                m.tour(
                  B,
                  [
                    [0.033, 0],
                    [0.037, 0.012],
                    [0.037, 0.115],
                    [0.03, 0.13],
                    [0, 0.128],
                  ],
                  px,
                  y + 0.012,
                  0.24,
                  9,
                );
                m.tour(
                  st('#f2f2ee', { em: 0.6 }),
                  [
                    [0.0378, 0.05],
                    [0.0378, 0.075],
                  ],
                  px,
                  y + 0.012,
                  0.24,
                  9,
                );
              }
              m.bloc(st(i % 4 ? '#3aa0ff' : '#ff3a2a', { em: 1.9 }), 0.05, 0.018, 0.012, px, y - 0.012, 0.35);
            }
          }
          m.plaque({ ...S, em: 0.75 }, W - 0.14, 0.16, 0, 1.88, 0.376);
          m.lettre(st('#ffffff', { em: 1.6 }), null, '飲', 0.15, 0.006, -0.12, 1.88, 0.377);
          m.lettre(st('#ffffff', { em: 1.6 }), null, '料', 0.15, 0.006, 0.08, 1.88, 0.377);
          m.bloc(K.gris, 0.2, 0.36, 0.03, 0.38, 0.57, 0.36, 0.01);
          m.plaque(st('#7dffb0', { em: 2 }), 0.1, 0.04, 0.38, 0.68, 0.378);
          m.bloc(K.noir, 0.05, 0.012, 0.01, 0.38, 0.6, 0.38);
          m.boule(K.alu, 0.025, 0.025, 0.02, 0.38, 0.5, 0.38, 6, 4);
          m.bloc(K.noir, 0.6, 0.2, 0.03, -0.15, 0.22, 0.345, 0.01);
          m.bloc(K.gris, 0.56, 0.15, 0.02, -0.15, 0.225, 0.365, 0.01);
          m.bloc(st('#e8f0ff', { em: 0.5 }), 0.55, 0.2, 0.01, -0.18, 0.58, 0.345);
          // vitre et reflet
          m.tige(K.alu, [-0.52, 0.8, 0.37], [0.52, 0.8, 0.37], 0.012, 4);
          m.tige(K.alu, [-0.52, 1.79, 0.37], [0.52, 1.79, 0.37], 0.012, 4);
        });
      m.bloc(st('#3f8a4a', { rough: 0.5 }), 0.36, 0.82, 0.4, 1.48, 0.4, -0.05, 0.04);
      for (const s of [1, -1]) m.dans(1.48 + s * 0.08, 0.7, 0.155, 0, () => m.cyl(K.noir, 0.055, 0.015, 0, 0, 0, 10), { rx: Math.PI / 2 });
      m.tour(
        K.goods[0],
        [
          [0.03, 0],
          [0.035, 0.01],
          [0.035, 0.11],
          [0, 0.12],
        ],
        1.36,
        0.81,
        0.02,
        7,
      );
      m.tour(
        K.goods[3],
        [
          [0.03, 0],
          [0.035, 0.01],
          [0.035, 0.11],
          [0, 0.12],
        ],
        1.55,
        0.81,
        -0.08,
        7,
      );
    },
    velos(m) {
      [
        ['#b3262a', 0, 0.06],
        ['#2d6f8f', 0.62, -0.1],
        ['#d9dbe0', 1.25, 0.05],
      ].forEach(([c, x, a], k) =>
        m.dans(x - 0.6, 0, 0, Math.PI / 2 + a, () => {
          const S = st(c, { rough: 0.3, metal: 0.3 }),
            R = 0.33;
          for (const u of [-0.52, 0.52]) {
            m.tore(K.caout, R, 0.02, u, R, 0, 20, 5);
            m.tore(K.alu, R - 0.025, 0.009, u, R, 0, 20, 4);
            for (let i = 0; i < 10; i++) {
              const q = (i / 10) * 6.283;
              m.tige(K.alu, [u, R, i % 2 ? 0.02 : -0.02], [u + Math.cos(q) * (R - 0.03), R + Math.sin(q) * (R - 0.03), 0], 0.0025, 3);
            }
            m.dans(u, R, -0.04, 0, () => m.cyl(K.alu, 0.022, 0.08, 0, 0, 0, 7), { rx: Math.PI / 2 });
            const P = [];
            for (let i = 0; i <= 7; i++) {
              const q = -0.2 + (i / 7) * 2.6;
              P.push([u + Math.cos(q) * (R + 0.045), R + Math.sin(q) * (R + 0.045), 0]);
            }
            m.cable(K.alu, P, 0.014, 4);
          }
          const bb = [-0.05, 0.3, 0],
            se = [-0.2, 0.75, 0],
            di = [0.36, 0.8, 0],
            ar = [-0.52, R, 0],
            av = [0.52, R, 0];
          m.tige(S, bb, se, 0.018, 6);
          m.tige(S, bb, di, 0.022, 6);
          m.tige(S, [-0.12, 0.52, 0], di, 0.018, 6);
          for (const s of [0.035, -0.035]) {
            m.tige(S, bb, [ar[0], ar[1], s], 0.01, 5);
            m.tige(S, se, [ar[0], ar[1], s], 0.009, 5);
            m.tige(K.alu, [0.39, 0.7, s], [av[0], av[1], s], 0.011, 5);
          }
          m.tige(K.alu, di, [0.32, 0.98, 0], 0.014, 6);
          m.cable(
            K.alu,
            [
              [0.12, 0.99, 0.27],
              [0.26, 1.03, 0.22],
              [0.32, 0.99, 0],
              [0.26, 1.03, -0.22],
              [0.12, 0.99, -0.27],
            ],
            0.011,
            5,
          );
          for (const s of [1, -1]) m.tige(K.noir, [0.04, 0.985, s * 0.28], [0.15, 1, s * 0.26], 0.017, 5);
          m.tige(K.alu, se, [-0.24, 0.9, 0], 0.013, 5);
          m.dans(-0.25, 0.92, 0, 0, () => m.boule(K.noir, 0.13, 0.035, 0.075, 0, 0, 0, 9, 5));
          m.dans(bb[0], bb[1], 0.05, 0, () => m.tore(K.noir, 0.085, 0.008, 0, 0, 0, 12, 4));
          m.tige(K.alu, [-0.05, 0.3, 0.06], [0.05, 0.18, 0.06], 0.009, 4);
          m.tige(K.alu, [-0.05, 0.3, -0.06], [-0.15, 0.42, -0.06], 0.009, 4);
          m.bloc(K.noir, 0.09, 0.02, 0.07, 0.06, 0.17, 0.1);
          m.tige(K.noir, [-0.1, 0.3, 0.055], [ar[0], 0.345, 0.055], 0.006, 3);
          // panier, porte-bagages, feu arrière, béquille
          for (let j = 0; j < 4; j++) {
            const w = 0.13 + j * 0.012,
              y = 0.82 + j * 0.055;
            m.cable(
              K.alu,
              [
                [0.42, y, -w],
                [0.42 + w * 1.7, y, -w],
                [0.42 + w * 1.7, y, w],
                [0.42, y, w],
                [0.42, y, -w],
              ],
              0.005,
              3,
            );
          }
          for (let j = 0; j < 7; j++) {
            const z = -0.13 + j * 0.043;
            m.tige(K.alu, [0.645, 0.82, z], [0.7, 1, z * 1.25], 0.004, 3);
            m.tige(K.alu, [0.42, 0.82, z], [0.42, 1, z * 1.25], 0.004, 3);
          }
          m.dalle(K.alu, 0.22, 0.25, 0.53, 0.822, 0);
          m.bloc(K.alu, 0.34, 0.015, 0.13, -0.52, 0.72, 0);
          for (const s of [0.055, -0.055]) m.tige(K.alu, [-0.6, 0.72, s], [-0.52, R, s], 0.007, 4);
          m.bloc(st('#ff2414', { em: 1.6 }), 0.02, 0.04, 0.05, -0.9 + 0.03, 0.52, 0);
          m.tige(K.alu, [-0.45, 0.3, 0.08], [-0.5, 0, 0.14], 0.01, 4);
          m.boule(st('#fff3d0', { em: 0.6 }), 0.035, 0.035, 0.035, 0.44, 0.78, 0, 7, 5);
        }),
      );
      for (const x of [-0.95, -0.3, 0.32, 0.95])
        m.cable(
          K.alu,
          [
            [x, -0.12, 0.45],
            [x, 0.5, 0.45],
            [x, 0.5, 0.75],
            [x, -0.12, 0.75],
          ],
          0.018,
          5,
        );
    },
    scooter(m) {
      const S = st('#e8d9b0', { rough: 0.22, tint: 0 }),
        R = 0.23;
      for (const u of [-0.58, 0.6]) {
        m.tore(K.caout, R - 0.045, 0.055, u, R, 0, 18, 7);
        m.dans(u, R, -0.05, 0, () => m.cyl(K.alu, 0.13, 0.1, 0, 0, 0, 12), { rx: Math.PI / 2 });
      }
      m.boule(S, 0.52, 0.21, 0.19, -0.42, 0.54, 0, 14, 9);
      m.bloc(S, 0.5, 0.3, 0.26, -0.3, 0.42, 0, 0.08);
      m.bloc(S, 0.78, 0.1, 0.34, 0.08, 0.27, 0, 0.035);
      m.bloc(K.caout, 0.5, 0.012, 0.28, 0.1, 0.325, 0);
      m.dans(-0.08, 0.42, 0, 0, () => m.bloc(S, 0.07, 0.34, 0.28, 0, 0, 0, 0.03), { rz: -0.25 });
      m.dans(0.46, 0.4, 0, 0, () => m.bloc(S, 0.1, 0.3, 0.3, 0, 0, 0, 0.04), { rz: 0.5 });
      m.dans(0.42, 0.56, 0, 0, () => m.bloc(S, 0.07, 0.66, 0.42, 0, 0, 0, 0.03), { rz: 0.22 });
      m.boule(S, 0.2, 0.1, 0.1, 0.62, 0.4, 0, 10, 6);
      m.boule(K.noir, 0.36, 0.07, 0.15, -0.4, 0.75, 0, 12, 6);
      m.tige(K.alu, [0.6, R, 0.07], [0.38, 0.95, 0.03], 0.022, 6);
      m.tige(K.alu, [0.6, R, -0.07], [0.38, 0.95, -0.03], 0.022, 6);
      m.boule(S, 0.13, 0.12, 0.13, 0.34, 1, 0, 10, 7);
      m.boule(st('#fff3d0', { em: 1.2 }), 0.05, 0.075, 0.075, 0.44, 1, 0, 8, 6);
      m.cable(
        K.noir,
        [
          [0.2, 1.05, 0.34],
          [0.3, 1.05, 0.1],
          [0.3, 1.05, -0.1],
          [0.2, 1.05, -0.34],
        ],
        0.018,
        5,
      );
      for (const s of [1, -1]) {
        m.tige(K.alu, [0.27, 1.06, s * 0.22], [0.22, 1.28, s * 0.3], 0.007, 4);
        m.boule(K.alu, 0.015, 0.05, 0.065, 0.21, 1.31, s * 0.31, 8, 5);
        m.boule(st('#ff9a1a', { em: 0.7 }), 0.025, 0.025, 0.03, 0.42, 0.9, s * 0.2, 6, 4);
      }
      m.boule(st('#ff2414', { em: 1.8 }), 0.03, 0.05, 0.1, -0.9, 0.56, 0, 8, 5);
      m.tige(K.alu, [-0.2, 0.22, -0.17], [-0.95, 0.3, -0.2], 0.045, 8, 0.055, true);
      m.bloc(K.blanc, 0.015, 0.13, 0.2, -0.93, 0.42, 0, 0.004);
      m.tige(K.alu, [-0.15, 0.25, 0.12], [-0.2, 0, 0.25], 0.014, 4);
      m.bloc(st('#a8322a', { rough: 0.35 }), 0.36, 0.32, 0.38, -0.82, 0.92, 0, 0.05);
      m.dans(1.35, 0, 0.2, 0.4, () => cone(m));
    },
    // Chantier : barrières à feux clignotants, cônes, plaque
    travaux(m) {
      for (const x of [-1, 1])
        m.dans(x, 0, 0, x * 0.06, () => {
          for (const s of [1, -1]) {
            m.tige(K.jaune, [s * 0.75, 0, 0.25], [s * 0.7, 1, 0], 0.022, 5);
            m.tige(K.jaune, [s * 0.75, 0, -0.25], [s * 0.7, 1, 0], 0.022, 5);
          }
          for (const y of [0.42, 0.82]) for (let k = 0; k < 8; k++) m.bloc(k % 2 ? K.noir : K.jaune, 0.2, 0.2, 0.035, -0.7 + k * 0.2, y, 0.03);
          for (const s of [1, -1]) {
            m.cyl(K.noir, 0.05, 0.08, s * 0.7, 1, 0, 8);
            m.boule(st('#ff4a12', { em: 4, anim: 1 + (s > 0 ? 0.5 : 0) }), 0.06, 0.07, 0.06, s * 0.7, 1.13, 0, 8, 6);
          }
        });
      for (const x of [-2, 0, 2]) m.dans(x, 0, 0.45, x, () => cone(m));
      m.bloc(K.bleu, 0.7, 0.9, 0.03, 0.1, 1.35, -0.1, 0.01);
      m.tige(K.alu, [0.1, 0, -0.12], [0.1, 1.8, -0.12], 0.02, 5);
      m.lettre(st('#ffffff', { em: 0.4 }), null, '工', 0.36, 0.004, 0.1, 1.55, -0.083);
      m.lettre(st('#ffffff', { em: 0.4 }), null, '事', 0.36, 0.004, 0.1, 1.17, -0.083);
    },
    banc(m, r) {
      for (let k = 0; k < 5; k++) {
        m.bloc(K.boisC, 1.7, 0.035, 0.075, 0, 0.46, -0.17 + k * 0.088, 0.008);
        if (k < 4) m.dans(0, 0.62 + k * 0.085, -0.24 - k * 0.018, 0, () => m.bloc(K.boisC, 1.7, 0.07, 0.03, 0, 0, 0, 0.008), { rx: -0.2 });
      }
      for (const s of [1, -1]) {
        m.cable(
          K.noir,
          [
            [s * 0.7, 0, 0.2],
            [s * 0.7, 0.43, 0.19],
            [s * 0.7, 0.43, -0.22],
            [s * 0.7, 0.95, -0.33],
          ],
          0.026,
          6,
        );
        m.tige(K.noir, [s * 0.7, 0.43, -0.22], [s * 0.7, 0, -0.3], 0.026, 6);
        m.cable(
          K.noir,
          [
            [s * 0.7, 0.45, 0.19],
            [s * 0.7, 0.66, 0.17],
            [s * 0.7, 0.66, -0.27],
          ],
          0.018,
          5,
        );
      }
      m.dans(1.35, 0, 0, 0, () => {
        m.tour(
          K.acier,
          [
            [0.19, 0],
            [0.21, 0.06],
            [0.21, 0.72],
            [0.23, 0.76],
            [0.2, 0.8],
            [0.12, 0.84],
            [0.12, 0.8],
          ],
          0,
          0,
          0,
          14,
        );
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * 6.283;
          m.tige(K.gris, [Math.cos(a) * 0.216, 0.1, Math.sin(a) * 0.216], [Math.cos(a) * 0.216, 0.7, Math.sin(a) * 0.216], 0.009, 4);
        }
      });
      m.dans(-1.35, 0, 0, 0, () => {
        m.bloc(K.beton, 0.62, 0.5, 0.62, 0, 0.2, 0, 0.04);
        plante(m, r, -0.1, 0.12, 0, 1.2, K.vertF);
        plante(m, r, 0.14, 0.12, 0.1, 0.9);
      });
    },
    // Boîte aux lettres, plan de quartier, borne d'incendie
    postes(m) {
      const S = st('#c81e1e', { rough: 0.3 });
      m.bloc(S, 0.52, 0.72, 0.44, 0, 1.0, 0, 0.07);
      m.bloc(S, 0.56, 0.05, 0.48, 0, 1.38, 0, 0.02);
      m.bloc(K.noir, 0.34, 0.03, 0.02, 0, 1.2, 0.22);
      m.bloc(st('#e84a3a'), 0.4, 0.1, 0.05, 0, 1.24, 0.225, 0.015);
      m.tour(
        K.acier,
        [
          [0.17, -0.12],
          [0.17, 0.04],
          [0.08, 0.08],
          [0.08, 0.66],
        ],
        0,
        0,
        0,
        10,
      );
      m.bloc(K.blanc, 0.3, 0.22, 0.006, 0, 0.92, 0.223);
      m.lettre(S, null, '〒', 0.18, 0.004, 0, 0.92, 0.226);
      m.dans(1.15, 0, 0, 0, () => {
        for (const s of [1, -1]) m.tige(K.alu, [s * 0.4, -0.12, 0], [s * 0.4, 2.15, 0], 0.035, 7);
        m.bloc(st('#16304f'), 0.96, 1.35, 0.09, 0, 1.4, 0, 0.02);
        m.plaque(st('#dfeaf4', { em: 0.75 }), 0.84, 0.95, 0, 1.3, 0.05);
        for (const [x, y, w, h, c] of [
          [-0.2, 1.5, 0.3, 0.22, '#8fcf9a'],
          [0.2, 1.2, 0.26, 0.3, '#f2c98a'],
          [0, 1.36, 0.8, 0.05, '#ffffff'],
          [0.02, 1.3, 0.05, 0.9, '#ffffff'],
          [-0.22, 1.1, 0.3, 0.22, '#9ab8e0'],
          [0.22, 1.55, 0.24, 0.16, '#e0a0b0'],
        ])
          m.plaque(st(c, { em: 0.8 }), w, h, x, y, 0.053);
        m.boule(st('#ff2a1a', { em: 2 }), 0.03, 0.03, 0.01, 0.02, 1.36, 0.056, 7, 4);
        m.lettre(st('#ffffff', { em: 1.2 }), null, '案', 0.17, 0.004, -0.12, 1.94, 0.046);
        m.lettre(st('#ffffff', { em: 1.2 }), null, '内', 0.17, 0.004, 0.1, 1.94, 0.046);
      });
      m.dans(-0.95, 0, 0, 0, () => {
        const Q = st('#d8a018', { rough: 0.4 });
        m.tour(
          Q,
          [
            [0.15, -0.12],
            [0.15, 0.04],
            [0.1, 0.07],
            [0.1, 0.52],
            [0.14, 0.54],
            [0.14, 0.58],
            [0.1, 0.68],
            [0.03, 0.74],
            [0, 0.74],
          ],
          0,
          0,
          0,
          12,
        );
        for (const a of [0, 2.1, 4.2]) m.dans(0, 0.42, 0, a, () => m.cyl(Q, 0.055, 0.15, 0, 0, 0, 8), { rx: Math.PI / 2 });
      });
      for (const x of [-1.6, 1.95, 2.5])
        m.tour(
          K.acier,
          [
            [0.07, -0.12],
            [0.07, 0.78],
            [0.05, 0.84],
            [0, 0.86],
          ],
          x,
          0,
          0,
          10,
        );
      for (const x of [-1.6, 1.95, 2.5])
        m.tour(
          st('#ffe14a', { em: 0.5 }),
          [
            [0.073, 0.64],
            [0.073, 0.72],
          ],
          x,
          0,
          0,
          10,
        );
    },
    // Panneau routier double, vu par les conducteurs (face vers -x)
    panneau(m) {
      m.tour(
        K.alu,
        [
          [0.045, -0.12],
          [0.045, 3.3],
          [0, 3.31],
        ],
        0,
        0,
        0,
        9,
      );
      const rond = (y, bord, fond, f) =>
        m.dans(-0.05, y, 0, -Math.PI / 2, () => {
          m.dans(0, 0, 0, 0, () => m.cyl(K.gris, 0.34, 0.02, 0, -0.02, 0, 22), { rx: Math.PI / 2 });
          m.dans(
            0,
            0,
            0.002,
            0,
            () => {
              m.cyl(st(bord, { em: 0.35 }), 0.335, 0.004, 0, 0, 0, 22);
              m.cyl(st(fond, { em: 0.35 }), 0.26, 0.008, 0, 0, 0, 20);
            },
            { rx: Math.PI / 2 },
          );
          f();
        });
      rond(2.95, '#c81e1e', '#f2f2ee', () => {
        m.lettre(st('#16307a', { em: 0.3 }), null, '4', 0.32, 0.013, -0.09, 0, 0);
        m.lettre(st('#16307a', { em: 0.3 }), null, '0', 0.32, 0.013, 0.1, 0, 0);
      });
      rond(2.2, '#c81e1e', '#1d4fb8', () =>
        m.dans(0, 0, 0.012, 0, () => m.bloc(st('#c81e1e', { em: 0.35 }), 0.54, 0.065, 0.004, 0, 0, 0), { rz: -Math.PI / 4 }),
      );
      m.dans(-0.05, 1.75, 0, -Math.PI / 2, () => m.bloc(st('#e8e6e0', { em: 0.2 }), 0.46, 0.16, 0.02, 0, 0, 0, 0.006));
      m.bloc(K.beton, 0.3, 0.1, 0.3, 0, -0.03, 0, 0.02);
    },
    // Terrasse : parasol, table, chaises
    terrasse(m, r) {
      const P = [st('#c2281e', { em: 0.15 }), st('#efe3c8', { em: 0.15 })];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 6.283,
          b = ((k + 1) / 8) * 6.283,
          A = [Math.cos(a) * 1.25, 2.12, Math.sin(a) * 1.25],
          B = [Math.cos(b) * 1.25, 2.12, Math.sin(b) * 1.25],
          c = (a + b) / 2;
        m.face(P[k % 2], [[0, 2.6, 0], A, B], [Math.cos(c) * 0.36, 0.93, Math.sin(c) * 0.36]);
        m.face(P[k % 2], [[0, 2.59, 0], A, B], [-Math.cos(c) * 0.36, -0.93, -Math.sin(c) * 0.36]);
        for (const d of [1, -1]) m.face(P[k % 2], [A, B, [B[0], 1.96, B[2]], [A[0], 1.96, A[2]]], [Math.cos(c) * d, 0, Math.sin(c) * d]);
        m.tige(K.alu, [0, 2.2, 0], A, 0.009, 3);
      }
      m.tige(K.alu, [0, 0, 0], [0, 2.66, 0], 0.024, 7);
      m.boule(K.boisC, 0.04, 0.05, 0.04, 0, 2.68, 0, 7, 5);
      m.tour(
        K.noir,
        [
          [0.28, 0],
          [0.28, 0.05],
          [0.05, 0.08],
          [0.05, 0.7],
        ],
        0,
        0,
        0,
        12,
      );
      m.cyl(K.boisC, 0.42, 0.035, 0, 0.71, 0, 20);
      for (const a of [0.3, 2.4, 4.4]) {
        const x = Math.sin(a) * 0.72,
          z = Math.cos(a) * 0.72;
        chaise(m, x, z, a + Math.PI, K.boisS);
        m.cyl(K.blanc, 0.035, 0.07, x * 0.35, 0.745, z * 0.35, 8, 0.042);
      }
      m.tour(
        K.goods[0],
        [
          [0.03, 0],
          [0.03, 0.1],
          [0.012, 0.14],
          [0.012, 0.17],
        ],
        0.05,
        0.745,
        0,
        7,
      );
      m.cyl(K.lampeO, 0.03, 0.06, -0.08, 0.745, 0.06, 7);
    },
    // Arrière de cuisine : casiers, fûts, cartons, sacs, seau
    livraison(m, r) {
      for (let k = 0; k < 4; k++) caisse(m, -1.1, k * 0.31, 0, k % 2 ? K.jaune : K.rouge, k === 3 ? r : null);
      for (let k = 0; k < 2; k++) caisse(m, -0.55, k * 0.31, 0.04, K.bleu, k ? r : null);
      for (const [x, z] of [
        [0.05, -0.08],
        [0.45, 0.02],
      ]) {
        m.tour(
          K.alu,
          [
            [0.17, 0],
            [0.19, 0.03],
            [0.19, 0.2],
            [0.2, 0.22],
            [0.19, 0.24],
            [0.19, 0.46],
            [0.17, 0.5],
            [0.13, 0.5],
            [0.13, 0.56],
            [0.16, 0.58],
          ],
          x,
          0,
          z,
          14,
        );
        m.cyl(K.noir, 0.035, 0.05, x, 0.5, z, 8);
      }
      for (const [x, y, z, w, h, a] of [
        [1.05, 0, 0, 0.55, 0.36, 0.1],
        [1.02, 0.36, 0.02, 0.46, 0.3, -0.15],
        [1.55, 0, 0.1, 0.4, 0.42, 0.3],
      ])
        m.dans(x, y, z, a, () => {
          m.bloc(K.carton, w, h, w * 0.75, 0, h / 2, 0, 0.01);
          m.bloc(st('#c9a878'), 0.06, h + 0.004, w * 0.755, 0, h / 2, 0);
          m.bloc(K.noir, 0.12, 0.08, 0.004, w * 0.28, h * 0.3, w * 0.377);
        });
      for (const [x, z, s] of [
        [2.05, 0, 1],
        [2.45, 0.12, 0.85],
        [2.25, 0.34, 0.7],
      ]) {
        m.boule(st('#c9d4dc', { rough: 0.25 }), 0.24 * s, 0.23 * s, 0.22 * s, x, 0.2 * s, z, 9, 6);
        m.tour(
          st('#c9d4dc', { rough: 0.25 }),
          [
            [0.05 * s, 0.38 * s],
            [0.03 * s, 0.44 * s],
            [0.09 * s, 0.53 * s],
          ],
          x,
          0,
          z,
          7,
        );
      }
      m.tour(
        K.bleu,
        [
          [0.13, 0],
          [0.16, 0.28],
          [0.17, 0.28],
        ],
        0.85,
        0,
        0.42,
        10,
      );
    },
  };
  function cone(m) {
    m.bloc(K.caout, 0.38, 0.04, 0.38, 0, 0.02, 0, 0.01);
    const O = st('#ff4a12', { em: 0.22, rough: 0.5 }),
      B = st('#f4f4f0', { em: 0.35 }),
      R = (y) => 0.14 * (1 - y / 0.78) + 0.02;
    for (const [a, b, S] of [
      [0.04, 0.22, O],
      [0.22, 0.34, B],
      [0.34, 0.46, O],
      [0.46, 0.55, B],
      [0.55, 0.7, O],
    ])
      m.tour(
        S,
        [
          [R(a), a],
          [R(b), b],
        ],
        0,
        0,
        0,
        12,
      );
    m.cyl(O, 0.035, 0.01, 0, 0.7, 0, 8);
  }

  // Guirlande de lanternes tendue en travers de la route, bas des lanternes à plus de 6,1 m
  function guirlande(HW) {
    const m = new Modele(),
      D = HW + 1.15,
      y = (z) => 7.35 - 0.75 * (1 - (z / D) ** 2),
      C = ['#e6261c', '#ffe6b8', '#e6261c', '#ff8a2a'],
      P = [];
    for (let k = 0; k <= 20; k++) {
      const z = -D + (k * D) / 10;
      P.push([0, y(z) + 0.5, z]);
    }
    m.cable(K.noir, P, 0.014, 4);
    for (const s of [1, -1]) {
      m.tour(
        K.boisS,
        [
          [0.1, -0.12],
          [0.09, 0],
          [0.06, 8.1],
          [0, 8.12],
        ],
        0,
        0,
        s * D,
        9,
      );
      m.tour(
        K.jaune,
        [
          [0.1, 1],
          [0.1, 1.2],
        ],
        0,
        0,
        s * D,
        9,
      );
      m.tige(K.noir, [0, 7.95, s * D], [0, 7.2, s * (D - 1.6)], 0.008, 3);
      m.boule(K.jaune, 0.09, 0.09, 0.09, 0, 8.16, s * D, 8, 5);
      m.dans(0, 0, s * D, Math.PI / 2, () =>
        m.tissu(st(s > 0 ? '#c2185b' : '#0e7f9a', { em: 0.4, vent: 1 }), 0.5, 1.9, -s * 0.34, 7.7, 0, 0.5, 0.03, 4, 5),
      );
    }
    for (let k = 0; k < 11; k++) {
      const z = -D + ((k + 1) * D) / 6;
      lanterne(m, st(C[k % 4], { em: 1.25 }), 0, y(z) - 0.12, z, 0.23, 0.5, 9);
    }
    return m.sortie();
  }
  // Portique autoroutier : deux pylônes et une poutre en treillis
  function portique(HW) {
    const m = new Modele(),
      g = st('#8b93a5', { rough: 0.45, metal: 0.6 }),
      D = HW + 1.15,
      a = 0.32,
      y0 = 7.3,
      y1 = 8.7;
    const croix = (A, B, C, E) => {
      m.tige(g, A, C, 0.028, 5);
      m.tige(g, B, E, 0.028, 5);
    };
    for (const s of [1, -1]) {
      for (const x of [a, -a]) for (const z of [a, -a]) m.tige(g, [x, -0.12, s * D + z], [x, y1 + 0.3, s * D + z], 0.06, 7);
      m.bloc(K.beton, 1, 0.5, 1, 0, 0.1, s * D, 0.05);
      for (let k = 0; k < 8; k++) {
        const b = 0.4 + k * 1.03,
          c = b + 1.03;
        for (const q of [a, -a]) {
          m.tige(g, [q, b, s * D - a], [q, c, s * D + a], 0.025, 4);
          m.tige(g, [-a, b, s * D + q], [a, c, s * D + q], 0.025, 4);
          m.tige(g, [q, c, s * D - a], [q, c, s * D + a], 0.025, 4);
          m.tige(g, [-a, c, s * D + q], [a, c, s * D + q], 0.025, 4);
        }
      }
    }
    for (const x of [a, -a]) for (const y of [y0, y1]) m.tige(g, [x, y, -D], [x, y, D], 0.065, 7);
    const n = 12,
      d = (2 * D) / n;
    for (let k = 0; k < n; k++) {
      const z = -D + k * d,
        w = z + d;
      for (const x of [a, -a]) croix([x, y0, z], [x, y1, z], [x, y1, w], [x, y0, w]);
      for (const y of [y0, y1]) m.tige(g, [-a, y, k % 2 ? z : w], [a, y, k % 2 ? w : z], 0.025, 4);
      for (const x of [a, -a]) m.tige(g, [x, y0, w], [x, y1, w], 0.025, 4);
    }
    // passerelle, garde-corps, projecteurs, chemin de câbles
    m.bloc(K.gris, 0.5, 0.04, 2 * D - 0.8, 0.75, y0 - 0.02, 0);
    for (const y of [0.5, 1]) m.tige(g, [1, y0 + y, -D + 0.4], [1, y0 + y, D - 0.4], 0.02, 5);
    for (let k = 0; k <= 8; k++) {
      const z = -D + 0.4 + (k * (2 * D - 0.8)) / 8;
      m.tige(g, [1, y0, z], [1, y0 + 1, z], 0.02, 5);
      m.tige(g, [1, y0 - 0.02, z], [a, y0, z], 0.03, 5);
    }
    for (const z of [-5, -2.5, 0, 2.5, 5]) {
      m.tige(K.noir, [-a, y0, z], [-1.5, y0 - 0.52, z], 0.02, 5);
      m.bloc(K.noir, 0.2, 0.12, 0.4, -1.55, y0 - 0.52, z, 0.03);
      m.dalle(K.lampe, 0.14, 0.32, -1.52, y0 - 0.455, z);
    }
    m.tige(K.noir, [a + 0.1, y1 + 0.1, -D], [a + 0.1, y1 + 0.1, D], 0.05, 5);
    for (const s of [1, -1]) {
      m.boule(st('#ff8a1a', { em: 4, anim: 1 + (s > 0 ? 0.5 : 0) }), 0.13, 0.13, 0.13, 0, y1 + 0.5, s * D, 9, 6);
      m.dans(0, 1, s * D, 0, () => {
        for (let k = 0; k < 6; k++) m.bloc(k % 2 ? K.noir : K.jaune, 0.7, 0.2, 0.7, 0, k * 0.2, 0, 0, 'gdra');
      });
    }
    return m.sortie();
  }

  /* ================= 6. EFFETS ================= */
  // Masques : le premier marque au pochoir l'ouverture visible d'une vitrine, le second y efface la profondeur du mur ; la pièce se dessine ensuite
  let MASQ = null;
  function masques() {
    if (MASQ) return MASQ;
    const vs = (z) => `void main(){gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);${z}}`,
      fs = 'void main(){gl_FragColor=vec4(0.);}',
      o = { fragmentShader: fs, colorWrite: false, stencilWrite: true, stencilRef: 1 };
    return (MASQ = [
      new THREE.ShaderMaterial({
        ...o,
        vertexShader: vs(''),
        depthWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
      new THREE.ShaderMaterial({
        ...o,
        vertexShader: vs('gl_Position.z=gl_Position.w*.999999;'),
        depthFunc: THREE.AlwaysDepth,
        stencilFunc: THREE.EqualStencilFunc,
      }),
    ]);
  }
  const BRUIT =
    'float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}';

  // Pluie : fines gouttes étirées, tournées vers la caméra. uniforms t et o remplis par world.js
  function pluie(ctx, r) {
    const n = 4600,
      g = new THREE.InstancedBufferGeometry(),
      A = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) A.set([r() * 40, r() * 18, r() * 40, r()], i * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('g', new THREE.InstancedBufferAttribute(A, 4));
    g.instanceCount = n;
    const U = { t: { value: 0 }, o: { value: new THREE.Vector3() } },
      base = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, side: THREE.DoubleSide };
    const m = (ctx.rain = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        ...base,
        vertexShader: `attribute vec4 g;uniform float t;uniform vec3 o;varying vec2 q;varying vec3 c;void main(){q=position.xy;float v=14.+g.w*7.;vec3 d=normalize(vec3(1.6,-v,.5));vec3 p=g.xyz+vec3(1.6,-v,.5)*t;p=mod(p-o,vec3(40.,18.,40.))+o-vec3(20.,6.,20.);
      vec3 e=cameraPosition-p;float l=length(e);vec3 s=normalize(cross(d,e));p-=d*q.y*(.45+g.w*.5);p+=s*q.x*(.0035+l*.00042);
      c=mix(vec3(.62,.7,.95),mix(vec3(1.,.45,.8),vec3(.4,.85,1.),step(.5,fract(g.w*7.))),step(.7,g.w)*.7)*(.35+.65*g.w);c*=smoothstep(24.,9.,l)*smoothstep(.7,3.,l);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        fragmentShader:
          'varying vec2 q;varying vec3 c;void main(){float a=(1.-q.x*q.x)*smoothstep(0.,.25,q.y)*(1.-q.y);gl_FragColor=vec4(c*max(a,0.)*.62,1.);}',
      }),
    ));
    // Éclaboussures : un rond qui s'ouvre au sol et une petite couronne de gouttes
    const e = new THREE.InstancedBufferGeometry(),
      ne = 1500,
      B = new Float32Array(ne * 3);
    for (let i = 0; i < B.length; i++) B[i] = r();
    const P = [],
      K2 = [],
      I = [];
    for (let k = 0; k < 3; k++) {
      P.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
      K2.push(k, k, k, k);
      I.push(...[0, 1, 2, 0, 2, 3].map((i) => i + k * 4));
    }
    e.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    e.setAttribute('k', new THREE.Float32BufferAttribute(K2, 1));
    e.setIndex(I);
    e.setAttribute('g', new THREE.InstancedBufferAttribute(B, 3));
    e.instanceCount = ne;
    const w = new THREE.Mesh(
      e,
      new THREE.ShaderMaterial({
        ...base,
        vertexShader: `${BRUIT}attribute vec3 g;attribute float k;uniform float t;uniform vec3 o;varying vec2 q;varying float a,f,kk;void main(){q=position.xy;kk=k;float T=.42+g.z*.25,u=t/T+g.x*9.,n=floor(u);f=fract(u);vec2 c=vec2(h1(g.xy+n*.017),h1(g.yx+n*.031))*44.;c=mod(c-o.xz,44.)+o.xz-22.;vec3 p=vec3(c.x,.045,c.y);float s=.5+.8*g.y;
      if(k<.5)p.xz+=q*s*(.02+.085*f);else{vec2 d=k<1.5?vec2(1.,0.):vec2(0.,1.);p.xz+=d*q.x*s*.045;p.y+=(q.y*.5+.5)*s*.085;}float l=distance(cameraPosition,p);a=(1.-f)*smoothstep(26.,9.,l)*smoothstep(2.5,7.,l);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        fragmentShader:
          'varying vec2 q;varying float a,f,kk;void main(){float i;if(kk<.5){float r=length(q);i=smoothstep(.62,.85,r)*smoothstep(1.,.88,r);}else{float x=abs(q.x),y=q.y*.5+.5,h=f*(1.-f)*4.;float j=0.;for(int n=0;n<3;n++){float u=.2+float(n)*.3;vec2 p=vec2(u*(.3+f),h*(1.-float(n)*.25)*.8);j+=smoothstep(.13,.02,length(vec2(x,y)-p));}i=j;}gl_FragColor=vec4(vec3(.62,.7,.95)*max(i*a,0.)*(kk<.5?.13:.24),1.);}',
      }),
    );
    for (const q of [m, w]) {
      q.frustumCulled = false;
      q.renderOrder = 6;
      ctx.grp.add(q);
      ctx.detail(q);
      sansMiroir(q, true);
    }
  }
  // Vapeur d'égout : bouffées molles qui montent
  function vapeur(ctx, L) {
    const n = L.length * 8,
      g = new THREE.InstancedBufferGeometry(),
      A = new Float32Array(n * 4);
    L.forEach((a, i) => {
      for (let k = 0; k < 8; k++) A.set([a.x, 0, -a.y, k / 8 + i * 0.37], (i * 8 + k) * 4);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('g', new THREE.InstancedBufferAttribute(A, 4));
    g.instanceCount = n;
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { t: Decor.time },
        vertexShader:
          'attribute vec4 g;uniform float t;varying vec2 q;varying float a,s;void main(){float f=fract(g.w+t*.16);s=g.w*7.;q=position.xy;vec3 p=g.xyz+vec3(sin(t*.5+g.w*9.)*.3*f,.1+f*2.7,cos(t*.4+g.w*5.)*.25*f);vec4 m=viewMatrix*vec4(p,1.);m.xy+=q*(.22+f*.85);a=smoothstep(0.,.15,f)*pow(1.-f,1.4)*smoothstep(1.5,5.,-m.z);gl_Position=projectionMatrix*m;}',
        fragmentShader: `${BRUIT}uniform float t;varying vec2 q;varying float a,s;void main(){float r=length(q),d=no(q*1.8+vec2(s,-t*.5+s))*.65+no(q*4.+vec2(-s,-t*.8))*.35;float k=smoothstep(1.,.15,r+.5*(d-.5))*smoothstep(.22,.75,d);gl_FragColor=vec4(vec3(.5,.42,.66),k*a*.34);}`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 5;
    ctx.grp.add(m);
    ctx.detail(m);
    sansMiroir(m, true);
  }
  // Écrans géants : dalle de diodes, quatre séquences qui s'enchaînent
  let ecranM = null;
  function matEcran(ctx) {
    if (ecranM) return ecranM;
    const map = ctx.tex(1024, 256, (g, W, H) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `150px ${ctx.JP}`;
      g.fillText('夜を走れ', 340, 84, 660);
      g.font = `96px ${ctx.JP}`;
      g.fillText('最速ドリフト祭', 510, 206, 1000);
      g.font = `120px ${ctx.JP}`;
      g.fillText('光', 860, 84);
    });
    map.wrapS = THREE.RepeatWrapping;
    map.onReload = 1;
    ecranT = map;
    return (ecranM = new THREE.ShaderMaterial({
      uniforms: { t: Decor.time, m: { value: map } },
      vertexShader:
        'varying vec2 u;varying float s,l;void main(){u=uv;s=fract(instanceMatrix[3].x*.173+instanceMatrix[3].z*.291);vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);l=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader: `${BRUIT}uniform float t;uniform sampler2D m;varying vec2 u;varying float s,l;
        vec3 hsv(float h){return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}
        float txt(vec2 p){return texture2D(m,p).r;}
        vec3 scene(float k,vec2 p,float T){vec2 q=(p-.5)*vec2(1.7,1.);
          if(k<1.){vec3 c=vec3(0.);for(int i=0;i<5;i++){float f=float(i),y=sin(q.x*(2.+f*.6)+T*(1.+f*.3)+f)*.22+sin(q.x*5.-T*1.7+f*2.)*.06;c+=hsv(.52+f*.09+s*.3)*.035/(abs(q.y-y+(f-2.)*.06)+.02);}return c*.8;}
          if(k<2.){float h=.02;vec3 c=mix(vec3(.9,.1,.45),vec3(.12,.03,.4),smoothstep(-.1,.5,q.y));float d=length(q-vec2(0.,.12));c=mix(c,mix(vec3(1.,.8,.2),vec3(1.,.2,.45),smoothstep(.35,-.15,q.y)),smoothstep(.27,.26,d)*step(.0,sin(q.y*90.)+smoothstep(-.1,.25,q.y)*2.));if(q.y<h){float z=.12/(h-q.y+.02);vec2 g=vec2(q.x*z*3.,z*2.-T*3.);float e=max(smoothstep(.1,.0,abs(fract(g.x)-.5)),smoothstep(.12,.0,abs(fract(g.y)-.5)));c=vec3(.03,.01,.1)+vec3(.1,.8,1.)*e*smoothstep(0.,.1,h-q.y);}
            vec2 v=q-vec2(sin(T*.8)*.35,-.27);v.y+=abs(sin(T*9.))*.004;float b=step(abs(v.x),.2-.25*max(0.,v.y-.02))*step(abs(v.y),.05);b=max(b,step(abs(v.x),.13-.7*max(0.,v.y-.04))*step(.04,v.y)*step(v.y,.11));c=mix(c,vec3(.02),b);c+=vec3(1.,.05,.1)*2.*step(abs(abs(v.x)-.14),.035)*step(abs(v.y-.015),.014);return c;}
          if(k<3.){vec3 c=hsv(.9+.12*sin(T*.3)+p.y*.15)*.55;c=mix(c,vec3(1.,.95,.2),step(.5,fract((p.x+p.y*.6)*5.-T*.4))*.28);float a=txt(vec2(p.x*.62+.02,.5+clamp((p.y-.52)/.4,0.,1.)*.5))*step(.52,p.y)*step(p.y,.92),b=txt(vec2(fract(p.x*.8+T*.12),clamp((p.y-.08)/.34,0.,1.)*.45+.01))*step(.08,p.y)*step(p.y,.42);return mix(mix(c,vec3(1.),a),vec3(.05,.95,1.)*1.1,b);}
          float n=16.,i=floor(p.x*n),v=.15+.75*no(vec2(i*3.1,T*2.4))*(.6+.4*sin(i*.6+T));vec3 c=vec3(.02,.02,.07);float g=step(.12,fract(p.x*n))*step(.2,fract(p.y*22.));c+=hsv(.33-.38*p.y+s)*g*step(p.y,v);c+=vec3(1.)*g*step(abs(p.y-v-.05),.02);return c;}
        void main(){float T=t+s*40.,D=T/7.,k=mod(floor(D),4.),f=fract(D);vec2 N=vec2(200.,120.),p=(floor(u*N)+.5)/N;float bl=smoothstep(.94,.97,f);if(bl>0.)p.x+=(h1(vec2(floor(p.y*24.),floor(t*30.)))-.5)*.2*bl;vec3 c=scene(k,clamp(p,0.,1.),T);c+=bl*.25;vec2 w=fract(u*N)-.5;float led=smoothstep(.62,.25,length(w));c*=mix(1.,led*1.5,smoothstep(45.,18.,l));c*=.92+.08*sin(u.y*300.+t*20.);gl_FragColor=vec4(min(c,1.4)*1.05,1.);}`,
    }));
  }
  let ecranT = null;

  /* ================= 7. MISE EN PLACE ================= */
  const enMiroir = (cam) => cam.matrixWorld.elements[13] < 0; // caméra du reflet de la route : sous le sol
  function sansMiroir(m, tampon) {
    let n = 0;
    m.onBeforeRender = (R, s, cam) => {
      if (tampon) {
        n = m.geometry.instanceCount;
        if (enMiroir(cam)) m.geometry.instanceCount = 0;
      } else {
        n = m.count;
        if (enMiroir(cam)) m.count = 0;
      }
    };
    m.onAfterRender = () => {
      if (tampon) m.geometry.instanceCount = n;
      else m.count = n;
    };
    return m;
  }
  const CACHE = new Map(),
    modele = (nom, f) => {
      if (!CACHE.has(nom)) CACHE.set(nom, f());
      return CACHE.get(nom);
    }; // les modèles servent à tous les circuits
  const boutique = (nom, k) =>
    modele('b:' + nom, () => {
      const r = Sim.rng(700 + k),
        m = new Modele(),
        l = BOUTIQUES[nom](m, r);
      m.eclairer(0, l.lampes, l.amb, l.teinte);
      return m.sortie();
    });
  const meuble = (nom) =>
    modele('m:' + nom, () => {
      const m = new Modele();
      MOBILIER[nom](m, Sim.rng(900 + nom.length));
      return m.sortie();
    });

  // Prépare les modèles pendant le menu, un par un, pour que le premier départ à Tokyo n'attende pas
  function prechauffe() {
    police = '"Dela Gothic One","Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif';
    couleurs();
    const L = [...TYPES.map((n, k) => () => boutique(n, k)), ...Object.keys(MOBILIER).map((n) => () => meuble(n)), tournante2],
      suite = () => {
        const E = Decor.etat;
        if (E.souple || performance.now() - (E.conduite || -1e9) < 3000) { setTimeout(suite, 700); return; } // jamais pendant un chargement ni une course
        const f = L.shift();
        if (f) {
          f();
          setTimeout(suite, 40);
        }
      };
    setTimeout(suite, 40);
  }
  const tournante2 = () => modele('tournante', tournante);
  setTimeout(() => {
    // World est défini après ce fichier ; World.log = séance de photos, sans menu
    if (typeof World === 'undefined' || World.log) return;
    const P = document.fonts ? document.fonts.load('60px "Dela Gothic One"', '夜').catch(() => {}) : Promise.resolve();
    P.then(prechauffe);
  }, 1500);

  Decor.part('tokyo', 'rue', 20, function* (ctx) {
    const { T, HW, r, S, grp, at, clear, glow, lin, JP, addM, radial, quads, pools, banT, level, cameras, tick, occupy } = ctx;
    police = JP;
    couleurs();
    const plan = Tokyo.plan(ctx);
    const mat = matiere(),
      Q = new THREE.Quaternion(),
      haut = new THREE.Vector3(0, 1, 0);
    const matrice = (x, y, z, h, sx = 1, sy = 1, sz = 1) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, z, -y), Q.setFromAxisAngle(haut, h), new THREE.Vector3(sx, sy, sz));
    const pose = (geo, m, L, o = {}) => {
      const q = new THREE.InstancedMesh(geo, m, Math.max(1, L.length));
      L.forEach((M, i) => q.setMatrixAt(i, M));
      q.count = L.length;
      q.frustumCulled = false;
      q.castShadow = !!o.cast;
      q.receiveShadow = !!o.recv;
      q.renderOrder = o.ordre || 0;
      if (o.col) for (let i = 0; i < q.instanceMatrix.count; i++) q.setColorAt(i, o.col);
      grp.add(q);
      return q;
    };
    // bord de route : s mètre, off mètres du bord, cote ±1 ; +z du modèle vers la route
    const bord = (s, off, c) => {
      const a = at(s, c * (HW + off));
      return { ...a, h: a.h + (c > 0 ? 0 : Math.PI), c, s: ((Math.round(s) % T.N) + T.N) % T.N };
    };
    // réservations du trottoir
    const sousMetro = (a) => !!S.couloir && S.couloir(a.x, a.y); // tracé du métro aérien et des tours (tokyo-ciel.js)
    const pris2 = [],
      place = (a, R) => plan.trottoir(a) && clear(a.x, a.y, HW + 0.85) && !sousMetro(a) && pris2.every((q) => (q[0] - a.x) ** 2 + (q[1] - a.y) ** 2 > (q[2] + R) ** 2),
      prend = (a, R) => {
        pris2.push([a.x, a.y, R]);
        occupy(a.x, a.y, R);
        return true;
      };
    const garees = (s, off) => s < 66 && off > 1.2 && off < 5; // voitures garées de game.js
    // géométrie posée une fois, découpée en secteurs pour que la caméra n'affiche que les siens
    const CASE = 110,
      secteurs = new Map(),
      fixe = (x, y, simple = 0) => {
        const a = Math.floor(x / CASE),
          b = Math.floor(y / CASE),
          k = a + ',' + b;
        if (!secteurs.has(k)) secteurs.set(k, { x: (a + 0.5) * CASE, y: (b + 0.5) * CASE, pres: new Modele(), loin: new Modele() });
        return secteurs.get(k)[simple ? 'loin' : 'pres'];
      };
    const taches = [],
      tache = (x, y, h, l, w, c, k) => {
        const co = Math.cos(h),
          si = Math.sin(h),
          q = lin(c);
        taches.push([[x, 0.07, -y], [(co * l) / 2, 0, (-si * l) / 2], [(si * w) / 2, 0, (co * w) / 2], 0, 0, 1, 1, [q.r * k, q.g * k, q.b * k]]);
      };

    /* --- poteaux, lampadaires, feux, portiques, guirlandes : ligne à 1,15 m du bord --- */
    const poteaux = [],
      lampes = [],
      feux = [],
      portiques = [],
      fetes = [],
      colonne = (i, c) => {
        const a = bord(i, 1.15, c);
        return plan.trottoir(a) && clear(a.x, a.y, HW + 1) && !sousMetro(a) ? a : null;
      };
    // panneaux de direction (le départ, l'arrivée et les secteurs sont dans tokyo-port.js)
    for (const i of plan.panneaux) {
      const a = at(i),
        libre = (c) => {
          const q = bord(i, 1.15, c);
          return clear(q.x, q.y, HW + 1) && !sousMetro(q) ? q : null;
        },
        L = libre(1),
        D = libre(-1);
      if (!L || !D || sousMetro(a) || Math.abs(T.K[i]) > 0.02) continue;
      portiques.push({ i, m: matrice(a.x, a.y, 0, a.h) });
      for (const q of [L, D]) if (q) prend(q, 0.8);
    }
    for (const [d, n] of [
      [0.045, 7],
      [0.33, 6],
      [0.6, 7],
      [0.85, 5],
    ])
      for (let k = 0; k < n; k++) {
        const i = Math.round(d * plan.fin) + k * 9,
          a = at(i),
          L = colonne(i, 1),
          D = colonne(i, -1);
        if (sousMetro(a) || !L || !D || !place(L, 0.3) || !place(D, 0.3) || Math.abs(T.K[i % T.N]) > 0.03) continue;
        fetes.push(matrice(a.x, a.y, 0, a.h));
        prend(L, 0.3);
        prend(D, 0.3);
      }
    for (let i = 24; i < T.N - 10; i += 155) {
      const c = i % 2 ? 1 : -1,
        a = colonne(i, c);
      if (a && place(a, 0.4)) {
        prend(a, 0.7);
        feux.push(matrice(a.x, a.y, 0, a.h));
      }
    }
    let avant = null;
    for (let i = 8; i < T.N - 6; i += 30) {
      let a = null;
      for (const d of [0, 2, -2, 4]) {
        a = colonne(i + d, 1);
        if (a && place(a, 0.4)) break;
        a = null;
      }
      if (!a) {
        avant = null;
        continue;
      }
      prend(a, 0.5);
      poteaux.push(matrice(a.x, a.y, 0, a.h));
      if (avant && Math.hypot(a.x - avant.x, a.y - avant.y) < 42) cables(avant, a);
      avant = a;
    }
    function cables(p, q) {
      const m = fixe((p.x + q.x) / 2, (p.y + q.y) / 2),
        pt = (a, z, y) => {
          const s = Math.sin(a.h) * z,
            c = Math.cos(a.h) * z;
          return [a.x + s, y, -(a.y - c)];
        };
      for (const [z, y, R, f] of [
        [-0.95, 8.74, 0.016, 0.75],
        [-0.35, 8.74, 0.016, 0.8],
        [0.35, 8.74, 0.016, 0.72],
        [0.95, 8.74, 0.016, 0.78],
        [-0.75, 7.94, 0.02, 0.95],
        [0.75, 7.94, 0.02, 0.9],
        [0.2, 5.95, 0.034, 1.1],
        [0.22, 5.6, 0.045, 1.05],
      ]) {
        const A = pt(p, z, y),
          B = pt(q, z, y),
          L = [];
        for (let k = 0; k <= 9; k++) {
          const t = k / 9;
          L.push([A[0] + (B[0] - A[0]) * t, A[1] - f * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t]);
        }
        m.cable(K.noir, L, R, 4);
      }
      const A = pt(q, 0.22, 5.6);
      m.dans(A[0] - Math.cos(q.h) * 0.9, A[1] - 0.12, A[2] + Math.sin(q.h) * 0.9, q.h, () => {
        m.bloc(K.noir, 0.5, 0.16, 0.16, 0, 0, 0, 0.04);
        m.tore(K.noir, 0.2, 0.018, 0.45, -0.12, 0, 12, 4);
      });
    }
    for (let i = 22; i < T.N - 6; i += 30) {
      const c = ((i - 22) / 30) % 2 < 1 ? -1 : 1;
      for (const d of [0, 2, -3, 5]) {
        const a = colonne(i + d, c);
        if (!a || !place(a, 0.35)) continue;
        prend(a, 0.4);
        lampes.push(matrice(a.x, a.y, 0, a.h));
        const p = at(i + d, c * (HW - 1.8)),
          t = at(i + d, c * (HW + 2.6));
        tache(p.x, p.y, p.h, 17, 14, '#ffcf94', 0.2);
        tache(t.x, t.y, t.h, 10, 8, '#ffcf94', 0.3);
        break;
      }
    }

    /* --- boutiques --- */
    const bout = [],
      tournantes = [],
      ecrans = [];
    let sac = [];
    const type = () => {
      if (!sac.length) {
        sac = TYPES.map((t, i) => [r(), i])
          .sort((a, b) => a[0] - b[0])
          .map((q) => q[1]);
        if (bout.length && sac[0] === bout[bout.length - 1].t) sac.push(sac.shift());
      }
      return sac.shift();
    };
    for (const b of S.B) {
      if (Decor.souffle()) yield; if (!b.s) continue;
      const c = Math.cos(b.h),
        s = Math.sin(b.h),
        F = (-b.s * b.d) / 2,
        dir = -b.s,
        hf = b.h + (b.s > 0 ? 0 : Math.PI),
        P = (lx, av) => ({ x: b.x + c * lx - s * (F + dir * av), y: b.y + s * lx + c * (F + dir * av) }),
        n = Math.max(1, Math.round((b.w - 0.6) / 7.4)),
        w = (b.w - 0.6) / n;
      for (let k = 0; k < n; k++) {
        const lx = -b.w / 2 + 0.3 + (k + 0.5) * w,
          bas = P(lx, 0),
          av = P(lx, 1.6),
          g = P(lx - w / 2, 1.6),
          d = P(lx + w / 2, 1.6);
        if (![av, g, d].every((q) => clear(q.x, q.y, HW + 1.7))) continue;
        const t = type(),
          nom = TYPES[t];
        (b.vitrines ||= []).push([b.s > 0 ? lx - w / 2 : -lx - w / 2, b.s > 0 ? lx + w / 2 : -lx + w / 2]); // relu par tokyo-murs.js, dans le repère de b.P
        bout.push({ ...av, t, m: matrice(bas.x, bas.y, 0, hf, w / LARG), c: lin(FACADE[nom][0]) });
        for (const q of [-0.3, 0, 0.3]) prend(P(lx + q * w, 1.7), 1.15);
        const sol = P(lx, 3.4);
        if (nom !== 'rideau') tache(sol.x, sol.y, hf, w * 1.25, 7, FACADE[nom][1], 0.3);
        const bri = P(lx, 2.1);
        tache(bri.x, bri.y, hf, w * 1.1, 3, FACADE[nom][0], 0.35);
        const dv = P(lx + (r() - 0.5) * 3, 2.7),
          chez = { ramen: 0.45, izakaya: 0.55, cafe: 0.4, pachinko: 0.35, superette: 0.2 }[nom] || 0.1;
        if (clear(dv.x, dv.y, HW + 1.7) && r() < chez) S.people.push({ ...dv, z: 0, h: hf - Math.PI / 2 + (r() - 0.5), kind: 'serveur' });
      }
      enseignes(b, P, hf);
    }
    function enseignes(b, P, hf) {
      const m = fixe(b.x, b.y),
        ml = fixe(b.x, b.y, 1),
        dev = (dv) => dv + (b.s > 0 ? -Math.PI / 2 : Math.PI / 2),
        hl = b.h + (b.s > 0 ? -Math.PI / 2 : Math.PI / 2),
        face = (lx, av, h, f) => {
          const p = P(lx, av);
          m.avec(matrice(p.x, p.y, 0, h), f);
        },
        // la même enseigne vue de loin ou dans le reflet : un caisson lumineux et des taches pour les lettres
        faceLoin = (lx, h, f) => {
          const p = P(lx, 0);
          ml.avec(matrice(p.x, p.y, 0, h), f);
        };
      const libre = (lx, l) => {
          const p = P(lx, l);
          return clear(p.x, p.y, HW + 1.6);
        },
        n = 1 + Math.floor(r() * 2.6),
        grand = b.H > 22 && r() < 0.42;
      let q = Math.floor(r() * 16);
      for (let k = 0; k < n; k++) {
        const E = ENSEIGNES[(q += 1 + Math.floor(r() * 5)) % 16],
          L = [...E[0]].length,
          w = Math.min(2.1, 1.15 + r() * 0.95, (b.H - 6.5) / (L + 0.3) / 0.92),
          lx = -b.w / 2 + (b.w * (k + 0.28 + r() * 0.44)) / n,
          y = Math.min(4.3 + r() * 3.2, b.H - L * w - 1);
        if (w < 0.8 || !libre(lx, w + 0.7) || (grand && Math.abs(lx) < 1.6)) continue;
        face(lx, 0, hl, () => lame(m, r, E, y, w, b.s));
        faceLoin(lx, hl, () => lameLoin(ml, E, y, w));
      }
      if (b.H > 13 && r() < 0.5) {
        const E = ENSEIGNES[Math.floor(r() * 16)],
          w = Math.min(b.w * 0.5, 6.5),
          lx = (r() - 0.5) * (b.w - w - 1),
          y = 10.6 + r() * Math.max(0, Math.min(6, b.H - 14));
        face(lx, 0, hf, () => bandeau(m, E, y, w, 1.7));
        faceLoin(lx, hf, () => motLoin(ml, E, 0, y, 0.2, w, 1.7, 0));
      }
      if (r() < 0.3) {
        const lx = (r() < 0.5 ? -1 : 1) * (b.w / 2 - 1.3),
          y = 5.1,
          p = P(lx, 1.5);
        if (libre(lx, 2.2)) {
          face(lx, 0, hf, () => {
            m.tige(K.acier, [0, y + 1.15, 0], [0, y + 1.15, 1.5], 0.05, 6);
            m.tige(K.acier, [0, y + 1.9, 0], [0, y + 1.15, 1.2], 0.025, 5);
            m.tige(K.acier, [0, y + 1.15, 1.5], [0, y + 0.7, 1.5], 0.04, 6);
            m.bloc(K.acier, 0.3, 0.4, 0.06, 0, y + 1.4, 0.03, 0.01);
          });
          tournantes.push([p.x, p.y, y - 0.15, r() * 6]);
        }
      }
      // écran géant, tourné vers les voitures qui arrivent
      if (grand && ecrans.length < 11) {
        const W = 7.4,
          H = 4.5,
          y = 9.4 + r() * Math.max(0, Math.min(5, b.H - 18)),
          a = b.s * -0.62,
          p = P(b.s > 0 ? -0.6 : 0.6, 2.6);
        if (libre(0, 4.6)) {
          const h = hf + a;
          ecrans.push(matrice(p.x, p.y, y, h, W, H, 1));
          m.avec(matrice(p.x, p.y, 0, h), () => {
            m.bloc(K.noir, W + 0.5, H + 0.5, 0.4, 0, y, -0.24, 0.07);
            m.cadre(st('#19d3ff', { em: 2.2 }), W + 0.3, H + 0.3, 0, y, 0.0, 0.03, 6);
            m.bloc(K.acier, W + 0.7, 0.1, 0.7, 0, y + H / 2 + 0.32, -0.1, 0.02);
            for (let k = 0; k < 6; k++) {
              m.bloc(K.gris, 0.9, 1.2, 0.16, -3 + (k % 3) * 3, y - 1 + (k > 2 ? 2 : 0), -0.5, 0.02);
            }
            for (const u of [-3, 0, 3])
              for (const v of [-1.8, 1.8]) {
                const l = 2.5 + u * Math.sin(-a);
                if (l > 0.3) m.tige(K.acier, [u, y + v, -0.4], [u - Math.sin(a) * l * 0, y + v, -l - 0.4], 0.07, 6);
              }
            m.bloc(K.acier, W, 0.05, 0.7, 0, y - H / 2 - 0.35, -0.3);
            m.tige(K.acier, [-W / 2, y - H / 2 + 0.5, 0.02], [W / 2, y - H / 2 + 0.5, 0.02], 0.012, 4);
          });
          const t = P(0, 5);
          tache(t.x, t.y, hf, 14, 11, '#cfe0f4', 0.2);
        }
      }
      if (b.H < 24 && b.H > 9 && !sousMetro(b) && r() < 0.5) {
        const E = ENSEIGNES[Math.floor(r() * 16)],
          p = P(0, -1.6);
        const M4 = matrice(p.x, p.y, b.H + 0.2, hf - b.s * 0.5),
          t = Math.min(2.3, (b.w * 0.7) / [...E[0]].length);
        m.avec(M4, () => toiture(m, E, t));
        ml.avec(M4, () => {
          const n = [...E[0]].length;
          for (let k = 0; k < n; k++) ml.bloc(st(E[2], { em: 1.3 }), t * 0.62, t * 0.7, 0.1, (k - (n - 1) / 2) * t * 1.12, 1.1 + t / 2, 0.1, 0, 'gdbha');
        });
      }
    }

    /* --- mobilier de trottoir --- */
    const M = Object.fromEntries(
        ['distributeurs', 'velos', 'scooter', 'travaux', 'banc', 'postes', 'panneau', 'terrasse', 'livraison'].map((k) => [k, []]),
      ),
      poserM = (nom, a, R, h = a.h) => {
        if (!place(a, R)) return false;
        prend(a, R);
        M[nom].push({ x: a.x, y: a.y, m: matrice(a.x, a.y, 0, h) });
        return true;
      };
    for (let i = 3; i < T.N; i += 6)
      for (const c of [1, -1]) {
        const u = r(),
          q = r(),
          pres = bord(i, 1.35, c),
          mil = bord(i, 2.9, c),
          loin = bord(i, 5.1, c),
          libreG = !garees(i, 3);
        if (u < 0.1) poserM('distributeurs', loin, 1.3) && tache(loin.x, loin.y, loin.h, 5, 5, '#cfe4ff', 0.3);
        else if (u < 0.2) poserM('livraison', loin, 1.5);
        else if (u < 0.29) poserM('velos', loin, 1.1);
        if (libreG) {
          if (q < 0.1) poserM('banc', { ...bord(i, 1.7, c), h: pres.h + Math.PI }, 1.6);
          else if (q < 0.19) poserM('scooter', bord(i, 1.9, c), 1.2, pres.h + 0.25);
          else if (q < 0.26) poserM('postes', bord(i, 1.6, c), 1.7, pres.h + Math.PI);
          else if (q < 0.32) poserM('terrasse', mil, 1.7);
          else if (q < 0.36) poserM('travaux', bord(i, 1.75, c), 2.2);
          else if (q < 0.46) poserM('panneau', bord(i, 1, c), 0.4, at(i).h);
        }
      }
    // arbres : cerisiers côté route après les voitures garées, pots près des façades
    let cer = 0;
    for (let i = 70; i < T.N - 8; i += 13)
      for (const c of [1, -1]) {
        const a = bord(i + (c > 0 ? 0 : 6), 2.5, c);
        if (cer < plan.cerisiers && r() < 0.62 && place(a, 1)) {
          prend(a, 0.7);
          cer++;
          S.trees.push({ x: a.x, y: a.y, z: 0, kind: 'sakura', s: 0.62 + r() * 0.2 });
          const m = fixe(a.x, a.y);
          m.avec(matrice(a.x, a.y, 0, a.h), () => {
            for (const s of [1, -1]) {
              m.bloc(K.acier, 1.5, 0.1, 0.06, 0, 0.02, s * 0.72, 0.01);
              m.bloc(K.acier, 0.06, 0.1, 1.5, s * 0.72, 0.02, 0, 0.01);
              m.tige(K.boisC, [s * 0.32, -0.1, 0], [s * 0.32, 1.5, 0], 0.035, 6);
            }
            m.tige(K.boisC, [-0.4, 1.3, 0.05], [0.4, 1.3, 0.05], 0.03, 6);
            m.dalle(K.boisS, 1.4, 1.4, 0, 0.02, 0);
          });
        }
      }
    if (Decor.souffle()) yield; for (let i = 6; i < T.N; i += 9)
      for (const c of [1, -1]) {
        const a = bord(i, 4.9, c);
        if (r() < 0.4 && S.trees.length < 110 && place(a, 0.5)) {
          prend(a, 0.5);
          S.trees.push({ x: a.x, y: a.y, z: 0, kind: 'pot', s: 0.8 + r() * 0.4 });
        }
      }
    // passants : petits groupes sur le trottoir
    const deja = S.people.length;
    for (let i = 5; i < T.N * 2 && S.people.length < deja + 150; i += 3)
      for (const c of [1, -1])
        if (r() < 0.34) {
          const a = bord(i, 2.4 + r() * 2.5, c);
          if (garees(a.s, 3) || !place(a, 0.4)) continue;
          prend(a, 0.45);
          const k = r() < 0.82,
            sens = r() < 0.5 ? 0 : Math.PI;
          S.people.push({ x: a.x, y: a.y, z: 0, h: at(i).h + sens + (k ? (r() - 0.5) * 0.3 : r() * 6), kind: k ? 'passant' : 'debout' });
        }
    // bouches d'égout qui fument
    const fumee = [];
    for (let i = 38; i < T.N; i += 85)
      for (const c of [i % 2 ? 1 : -1]) {
        const a = bord(i, 2, c);
        if (!place(a, 0.5)) continue;
        prend(a, 0.6);
        fumee.push(a);
        const m = fixe(a.x, a.y);
        m.avec(matrice(a.x, a.y, 0, a.h), () => {
          m.bloc(K.acier, 1, 0.06, 0.7, 0, 0.0, 0, 0.01);
          for (let k = 0; k < 8; k++) m.bloc(K.noir, 0.06, 0.02, 0.56, -0.42 + k * 0.12, 0.035, 0);
        });
      }

    /* --- dessin --- */
    // pièces des boutiques : détaillées pour les plus proches, simples au loin et dans le reflet
    const ouvertes = bout.filter((q) => TYPES[q.t] !== 'rideau'),
      trou = new THREE.PlaneGeometry(OUV * 2, HAUT).translate(0, HAUT / 2 + 0.02, AV - 0.02),
      [m1, m2] = masques();
    pose(
      trou,
      m1,
      ouvertes.map((q) => q.m),
      { ordre: 1 },
    );
    sansMiroir(
      pose(
        trou.clone(),
        m2,
        ouvertes.map((q) => q.m),
        { ordre: 2 },
      ),
    );
    const vitre = new THREE.PlaneGeometry(2.1, 2.1).translate(-2.1, 1.25, AV + 0.01),
      vm = [];
    for (const q of ouvertes)
      if (['superette', 'cafe'].includes(TYPES[q.t])) {
        vm.push(q.m);
        vm.push(q.m.clone().multiply(new THREE.Matrix4().makeTranslation(4.2, 0, 0)));
      }
    sansMiroir(
      pose(
        vitre,
        new THREE.MeshStandardMaterial({
          color: 0x0a0e14,
          roughness: 0.04,
          metalness: 0.2,
          transparent: true,
          opacity: 0.2,
          envMapIntensity: 1.4,
          depthWrite: false,
        }),
        vm,
        { ordre: 4 },
      ),
    );
    const blanc = new THREE.Color(1, 1, 1),
      pres = TYPES.map((n, k) =>
        pose(
          boutique(n, k),
          mat,
          bout.filter((q) => q.t === k).map((q) => q.m),
          { ordre: 3 },
        ),
      ),
      loin = [modele('loin', () => boutiqueLoin(Sim.rng(77))), modele('loinR', rideauLoin), modele('loinT', boutiqueTresLoin)].map((g, k) =>
        pose(
          g,
          matiere(1),
          (k === 2 ? bout : k ? bout.filter((q) => TYPES[q.t] === 'rideau') : ouvertes).map((q) => q.m),
          { ordre: 3, col: blanc },
        ),
      );
    if (Decor.souffle()) yield; pres.forEach((m) => sansMiroir(m));
    const nLoin = [0, 0, 0];
    loin.forEach((m, k) => {
      m.onBeforeRender = (R, s, cam) => {
        m.count = enMiroir(cam) ? (k === 2 ? 0 : m.userData.tous) : nLoin[k];
      };
    });
    // mobilier : montré jusqu'à 95 m
    // téléphones : tout reste posé, l'allègement (decor/tri.js) en fait un seul lot et cache lui-même ce qui est loin
    const pose1 = level() < 2,
      poser1 = pose1 ? (m) => m : sansMiroir;
    const obj = Object.keys(M).map((n) => {
      const m = poser1(
        pose(
          meuble(n),
          mat,
          M[n].map((q) => q.m),
          { cast: n === 'distributeurs', recv: true },
        ),
      );
      return { m, L: M[n] };
    });
    if (Decor.souffle()) yield; let suite = 0,
      signe = '';
    const dist = (q) => {
      let d = 1e9;
      for (const c of cameras()) d = Math.min(d, Math.hypot(c.x - q.x, -c.z - q.y));
      return d;
    };
    function trier() {
      const lv = level(),
        D = [0, 30, 38, 44][lv],
        cap = [0, 6, 8, 9][lv];
      for (const c of secteurs.values()) {
        const d = dist(c);
        c.loinVu = d > [90, 130, 160, 185][lv];
        if (c.p) c.p.visible = !c.loinVu;
      }
      classerSimples();
      bout.forEach((q, i) => {
        q.d = dist(q);
        q.i = i;
      });
      const ordre = bout
          .filter((q) => q.d < D)
          .sort((a, b) => a.d - b.d)
          .slice(0, cap),
        s =
          ordre
            .map((q) => q.i)
            .sort((a, b) => a - b)
            .join() + lv + ctx.cap() + cameras().map((c) => ((c.x / 7) | 0) + ',' + ((c.z / 7) | 0)).join();
      const fin = new Set(ordre);
      if (s !== signe) {
        signe = s;
        pres.forEach((m, k) => {
          let n = 0;
          for (const q of ordre) if (q.t === k) m.setMatrixAt(n++, q.m);
          m.count = n;
          m.instanceMatrix.needsUpdate = true;
        });
        const vus = bout.filter((q) => ctx.vu(q.x, q.y, 6) && ctx.loinOk(q.x, q.y, 4));
        loin.forEach((m, k) => {
          const L = vus.filter((q) => (q.d > 105 ? 2 : +(TYPES[q.t] === 'rideau')) === k),
            T2 = L.filter((q) => !fin.has(q));
          nLoin[k] = T2.length;
          m.userData.tous = L.length;
          T2.concat(L.filter((q) => fin.has(q))).forEach((q, i) => {
            m.setMatrixAt(i, q.m);
            m.setColorAt(i, q.c);
          });
          m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
        });
      }
      const P = [38, 50, 65, 78][lv];
      for (const { m, L, de = 0, a = P } of obj) {
        if (pose1) break;
        let n = 0;
        for (const q of L) {
          const d = dist(q);
          if (d >= de && d < a && ctx.vu(q.x, q.y, 9)) m.setMatrixAt(n++, q.m);
        }
        m.count = n;
        m.instanceMatrix.needsUpdate = true;
      }
    }
    // poteaux : détaillés à moins de 70 m, simples ensuite
    const lp = poteaux.map((m) => ({ x: m.elements[12], y: -m.elements[14], m })),
      pPres = poser1(pose(meuble('poteau'), mat, poteaux));
    if (!pose1) {
      const pLoin = sansMiroir(pose(modele('poteauLoin', poteauLoin), mat, poteaux));
      pPres.userData.mobile = pLoin.userData.mobile = true;
      obj.push({ m: pPres, L: lp, de: 0, a: 70 }, { m: pLoin, L: lp, de: 70, a: 330 });
    }
    pose(meuble('lampadaire'), mat, lampes, { cast: true }).userData.reflet = false;
    pose(meuble('feu'), mat, feux); // rouge et vert se reflètent sur la chaussée
    pose(
      modele('guirlande' + HW, () => guirlande(HW)),
      mat,
      fetes,
    );
    pose(
      modele('portique' + HW, () => portique(HW)),
      mat,
      portiques.map((q) => q.m),
    ).userData.reflet = false;
    panneaux(ctx, portiques, matrice, fixe);
    const tour = pose(
        modele('tournante', tournante),
        mat,
        tournantes.map((q) => matrice(...q)),
      ),
      tourne = (t) => {
        tournantes.forEach(([x, y, z, h], i) => tour.setMatrixAt(i, matrice(x, y, z, h + t * 0.9)));
        tour.instanceMatrix.needsUpdate = true;
      };
    pose(new THREE.PlaneGeometry(1, 1), matEcran(ctx), ecrans);
    for (const c of secteurs.values()) {
      if (c.pres.tri) {
        c.p = new THREE.Mesh(c.pres.sortie(), mat);
        if (Decor.souffle()) yield; c.p.userData.reflet = false;
        grp.add(c.p);
      }
    }
    // versions simples : un seul maillage, dont l'index est refait selon les secteurs vus de loin (d'abord) puis de près (reflet seulement)
    const simples = [...secteurs.values()].filter((c) => c.loin.tri),
      gros = new Modele();
    for (const c of simples) {
      const o = gros.nb;
      for (const k of ['p', 'n', 'c', 'a']) for (const v of c.loin[k]) gros[k].push(v);
      c.index = Uint32Array.from(c.loin.i, (v) => v + o);
      for (const i of c.index) gros.i.push(i);
      c.loin = null;
    }
    let nSimple = 0,
      cleSimple = '';
    const simple = gros.nb ? new THREE.Mesh(gros.sortie(), mat) : null;
    // les géométries ont leur copie : on rend la mémoire des tableaux de construction (une centaine de Mo)
    for (const c of secteurs.values()) {
      c.pres = { tri: c.pres.tri }; // seul le compte est relu, par les séances de photos
      c.loin = null;
    }
    gros.p = gros.n = gros.c = gros.a = gros.i = null;
    if (simple) {
      simple.frustumCulled = false;
      simple.onBeforeRender = (R, s, cam) => {
        simple.geometry.drawRange.count = enMiroir(cam) ? Infinity : nSimple;
      };
      grp.add(simple);
    }
    const classerSimples = () => {
      const cle = simples.map((c) => +c.loinVu).join('');
      if (!simple || cle === cleSimple) return;
      cleSimple = cle;
      const a = simple.geometry.index;
      let k = 0;
      for (const v of [true, false]) {
        for (const c of simples) if (c.loinVu === v) for (const i of c.index) a.array[k++] = i;
        if (v) nSimple = k;
      }
      a.needsUpdate = true;
    };
    if (taches.length) {
      const m = addM(radial, 1);
      m.vertexColors = true;
      m.fog = false;
      m.side = THREE.DoubleSide;
      quads(taches, m, { noRecv: 1 });
    }
    pluie(ctx, r);
    vapeur(ctx, fumee);
    tick((t) => {
      if (level() && tournantes.length) tourne(t);
      if (t > suite || t < suite - 1) {
        suite = t + 0.3;
        trier();
      }
    });
    trier();
    // police japonaise arrivée après coup : les prochaines constructions l'utiliseront
    if (document.fonts && !document.fonts.check('60px "Dela Gothic One"', '夜'))
      document.fonts
        .load('60px "Dela Gothic One"', '夜を走れ最速ドリフト祭光' + ENSEIGNES.map((e) => e[0]).join(''))
        .then((L) => {
          if (!L.length) return;
          GL.clear();
          CACHE.clear();
          ecranT.redraw();
        })
        .catch(() => {});
    if (World.log) {
      let tri = 0;
      for (const m of secteurs.values()) tri += m.pres.tri;
      const proche = (q) => {
        let m = 1e9,
          j = 0;
        for (let i = 0; i < T.N; i++) {
          const d = (T.X[i] - q.x) ** 2 + (T.Y[i] - q.y) ** 2;
          if (d < m) {
            m = d;
            j = i;
          }
        }
        const v = (q.x - T.X[j]) * -T.TY[j] + (q.y - T.Y[j]) * T.TX[j];
        return [j, v > 0 ? 'g' : 'd'];
      };
      const ou = TYPES.map((n, k) => {
        const q = bout.find((b) => b.t === k);
        return q ? n + '@' + proche(q).join('') : '';
      });
      console.warn(
        'rue :',
        ou.join(' '),
        bout.length,
        'boutiques,',
        secteurs.size,
        'secteurs',
        tri | 0,
        'tri,',
        ecrans.length,
        'écrans,',
        poteaux.length,
        'poteaux,',
        fetes.length,
        'guirlandes,',
        S.people.length,
        'gens,',
        S.trees.length,
        'arbres',
        TYPES.map((n, k) => n + ' ' + ((pres[k].geometry.index.count / 3) | 0)).join(' '),
        'loin',
        (loin[0].geometry.index.count / 3) | 0,
        Object.entries(M)
          .map(([n, L]) => {
            const q = L.find((q) => !garees(proche(q)[0], 3)) || L[0];
            return q ? n + '@' + proche(q).join('') : '';
          })
          .join(' '),
        obj.map((o) => o.L.length + 'x' + ((o.m.geometry.index.count / 3) | 0)).join(' '),
      );
    }
  });

  // Outils de forme partagés avec tokyo-port.js
  Decor.atelier = { matEcran, Modele, st, K, couleurs, matiere, mot, enMiroir, lanterne, perso, police: (p) => (police = p), modele };

  // Panneaux des portiques
  let panneauT = null;
  function panneaux(ctx, L, matrice, fixe) {
    const { grp, HW, glow, banT, tex, JP, at } = ctx;
    if (!panneauT)
      panneauT = tex(1024, 256, (g, W, H) => {
        g.fillStyle = '#0b5a34';
        g.fillRect(0, 0, W, H);
        g.strokeStyle = '#fff';
        g.lineWidth = 6;
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (const [x, t, u] of [
          [0, '湾岸', '1'],
          [512, '夜山', '7'],
        ]) {
          g.strokeRect(x + 12, 12, 488, 232);
          g.font = `110px ${JP}`;
          g.fillText(t, x + 190, 100);
          g.font = '700 58px sans-serif';
          g.fillText(x ? '2 km' : '500 m', x + 190, 200);
          g.strokeRect(x + 370, 36, 96, 96);
          g.font = '800 76px sans-serif';
          g.fillText(u, x + 418, 88);
          g.beginPath();
          g.moveTo(x + 418, 222);
          g.lineTo(x + 418, 160);
          g.moveTo(x + 394, 182);
          g.lineTo(x + 418, 156);
          g.lineTo(x + 442, 182);
          g.stroke();
        }
      });
    const plan = (l, h, y) => new THREE.PlaneGeometry(l, h).rotateY(-Math.PI / 2).translate(-0.46, y, 0),
      mettre = (g, map, k, Q) => {
        if (!Q.length) return;
        const m = new THREE.InstancedMesh(g, glow('#ffffff', k, { map }), Q.length);
        Q.forEach((q, i) => m.setMatrixAt(i, q.m));
        m.frustumCulled = false;
        grp.add(m);
      };
    mettre(plan(9.2, 2.3, 8.1), panneauT, 0.8, L);
    for (const q of L) {
      const l = 9.3,
        a = at(q.i),
        m = fixe(a.x, a.y);
      m.avec(q.m, () => {
        m.bloc(K.gris, 0.08, 2.42, l, -0.41, 8.1, 0, 0.02);
      });
    }
  }
})();
