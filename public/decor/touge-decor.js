// Bord de route du col : torii de départ, murs de soutènement, galerie, passerelle, sanctuaire, aire de repos, station-service, mobilier.
{
  const PI = Math.PI,
    ROUGE = '#c8301a',
    NOIR = '#17130f',
    BOIS = '#5a3d28',
    BOIS_F = '#38261a',
    PIERRE = '#85877f',
    BETON = '#9a9c98',
    ACIER = '#8b939c';

  /* ---------- outils de forme (géométries locales : x le long, y haut, z côté) ---------- */
  const { box, ext, poly, round } = Cars;
  const cone = (rHaut, rBas, h, x, y, z, seg = 14) => new THREE.CylinderGeometry(rHaut, rBas, h, seg).translate(x, y, z);
  const tour = (profil, seg = 20) =>
    new THREE.LatheGeometry(
      profil.map(p => new THREE.Vector2(...p)),
      seg
    );
  const boule = (a, b, c, x, y, z, seg = 14) => new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.65)).scale(a, b, c).translate(x, y, z);
  const v3 = p => new THREE.Vector3(...p);
  const tuyau = (pts, r, seg = 6, n = pts.length * 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v3)), n, r, seg);
  const barre = (a, b, r, seg = 6) => new THREE.TubeGeometry(new THREE.LineCurve3(v3(a), v3(b)), 1, r, seg);
  const serie = (n, f) => Array.from({ length: n }, (_, i) => f(i, n > 1 ? i / (n - 1) : 0.5)).flat();
  const deux = f => [f(1), f(-1)].flat();

  // Surface paramétrée f(u, v) -> [x, y, z], u et v de 0 à 1
  function nappe(f, nu, nv) {
    const p = [],
      id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(i / nu, j / nv));
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i,
          b = a + nu + 1;
        id.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(id);
    g.computeVertexNormals();
    return g;
  }
  // Poutre courbe le long de z : f(t) -> [x, y, z, demi-largeur, demi-hauteur]
  function poutre(f, n) {
    const coin = (t, a, b) => {
        const [x, y, z, l, h] = f(t);
        return [x + a * l, y + b * h, z];
      },
      C = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ],
      L = [];
    for (let k = 0; k < 4; k++) {
      const a = C[k],
        b = C[(k + 1) % 4];
      L.push(
        nappe(
          (u, v) => {
            const p = coin(u, ...a),
              q = coin(u, ...b);
            return p.map((w, i) => w + (q[i] - w) * v);
          },
          n,
          1
        )
      );
    }
    for (const t of [0, 1]) L.push(nappe((u, v) => coin(t, u * 2 - 1, v * 2 - 1), 1, 1));
    return L;
  }

  /* Fusionne [[géométrie(s), couleur, options, matrice]] comme Decor.tint(), mais en gardant les normales d'origine : bien plus rapide. */
  function fondre(liste) {
    let n = 0;
    const G = [],
      c = new THREE.Color(),
      nm = new THREE.Matrix3();
    for (const [geo, col, o = {}, m] of liste)
      for (const g of Array.isArray(geo) ? geo : [geo]) {
        G.push([g, col, o, m]);
        n += g.index ? g.index.count : g.attributes.position.count;
      }
    const P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      K = new Float32Array(n * 3),
      A = new Float32Array(n * 4),
      L = new Float32Array(n * 4),
      W = new Float32Array(n);
    let k = 0;
    for (const [g, col, o, m] of G) {
      const p = g.attributes.position.array,
        q = g.attributes.normal.array,
        id = g.index && g.index.array,
        nb = id ? id.length : p.length / 3,
        lim = o.lim,
        deja = g.attributes.aux;
      c.set(col || '#ffffff').convertSRGBToLinear();
      const e = m && m.elements,
        f = m && nm.getNormalMatrix(m).elements,
        em = o.em || 0,
        te = o.tint || 0,
        ru = o.rough ?? 0.8,
        me = o.metal || 0,
        ve = o.wind || 0;
      for (let i = 0; i < nb; i++, k++) {
        const j = (id ? id[i] : i) * 3,
          t = k * 3,
          w = k * 4,
          x = p[j],
          y = p[j + 1],
          z = p[j + 2],
          a = q[j],
          b = q[j + 1],
          d = q[j + 2];
        if (e) {
          P[t] = e[0] * x + e[4] * y + e[8] * z + e[12];
          P[t + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          P[t + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          const nx = f[0] * a + f[3] * b + f[6] * d,
            ny = f[1] * a + f[4] * b + f[7] * d,
            nz = f[2] * a + f[5] * b + f[8] * d,
            l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          N[t] = nx / l;
          N[t + 1] = ny / l;
          N[t + 2] = nz / l;
        } else {
          P[t] = x;
          P[t + 1] = y;
          P[t + 2] = z;
          N[t] = a;
          N[t + 1] = b;
          N[t + 2] = d;
        }
        if (deja) {
          const C = g.attributes.color.array,
            D = deja.array,
            J = (j / 3) * 4;
          for (let h = 0; h < 3; h++) K[t + h] = C[j + h];
          for (let h = 0; h < 4; h++) A[w + h] = D[J + h];
          continue;
        }
        K[t] = c.r;
        K[t + 1] = c.g;
        K[t + 2] = c.b;
        A[w] = em;
        A[w + 1] = te;
        A[w + 2] = ru;
        A[w + 3] = me;
        W[k] = ve;
        if (lim) for (let h = 0; h < 4; h++) L[w + h] = lim[h];
      }
    }
    const r = new THREE.BufferGeometry(),
      set = (nom, t, d) => r.setAttribute(nom, new THREE.BufferAttribute(t, d));
    set('position', P, 3);
    set('normal', N, 3);
    set('color', K, 3);
    set('aux', A, 4);
    set('lim', L, 4);
    set('wind', W, 1);
    return r;
  }
  // Matrice : position, rotation autour de y, échelle
  const pose = (x, y, z, ry = 0, s = 1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry),
      new THREE.Vector3(s, s, s)
    );

  /* Toit japonais, faîte le long de x : pans creusés, coins relevés, tuiles rondes en vrai relief. */
  function toit(o) {
    const { L, W, y, H, releve = 0.3, pas = 0.3, col = '#2b3138', bout = '#4a525a' } = o,
      d = o.z || 0,
      x0 = o.x || 0,
      R = [],
      ht = (u, x) => y + H * ((1 - u) * 0.5 + (1 - u) ** 2 * 0.5) + releve * u * u * Math.abs(x / (L / 2)) ** 4;
    for (const s of [1, -1]) {
      const p = (u, x, e = 0) => [x0 + x, ht(u, x) + e, d + (s * u * W) / 2];
      R.push(
        [nappe((a, b) => p(b, (a - 0.5) * L), 14, 7), col, { rough: 0.5 }],
        [nappe((a, b) => p(b, (a - 0.5) * L, -0.14), 14, 7), BOIS, { em: 0.05 }],
        [nappe((a, b) => p(1, (a - 0.5) * L, -0.14 * b), 14, 1), BOIS_F]
      );
      for (const f of [-0.5, 0.5]) R.push([nappe((a, b) => p(b, f * L, -0.24 * a), 1, 7), BOIS_F]);
      const n = Math.round(L / pas);
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * (L - 0.1);
        R.push([
          nappe(
            (a, b) => {
              const t = a * PI,
                q = p(b, x + Math.cos(t) * 0.065, Math.sin(t) * 0.075);
              return q;
            },
            4,
            7
          ),
          col,
          { rough: 0.42 }
        ]);
        const q = p(1, x);
        R.push([
          new THREE.CylinderGeometry(0.075, 0.075, 0.05, 9).rotateX(PI / 2).translate(q[0], q[1] + 0.02, q[2] + s * 0.02),
          bout,
          { rough: 0.5 }
        ]);
        if (i % 2)
          R.push([
            poutre(t => [x0 + x, ht(t * 0.9 + 0.08, x) - 0.2, d + (s * (t * 0.9 + 0.08) * W) / 2, 0.035, 0.05], 3),
            BOIS,
            { em: 0.04 }
          ]);
      }
    }
    for (const [h, l] of [
      [0.12, 0.34],
      [0.2, 0.26],
      [0.28, 0.2]
    ])
      R.push([box(L - 0.1, 0.1, l, x0, y + H + h - 0.05, d), col, { rough: 0.5 }]);
    R.push([new THREE.CylinderGeometry(0.09, 0.09, L, 10).rotateZ(PI / 2).translate(x0, y + H + 0.34, d), bout, { rough: 0.5 }]);
    for (const s of [1, -1])
      R.push(
        [round(0.16, 0.55, 0.42, x0 + (s * L) / 2, y + H + 0.22, d, 0.03), bout],
        [boule(0.1, 0.16, 0.16, x0 + s * (L / 2 + 0.06), y + H + 0.28, d, 10), col]
      );
    return R;
  }
  // Cadre à croisillons (shoji) éclairé, dans le plan xy, face +z
  const shoji = (x, y, z, l, h, nx, ny, em = 0.85) => [
    [box(l, h, 0.03, x, y, z), '#ffc67d', { em }],
    [
      [
        ...serie(nx + 1, i => box(0.035, h, 0.06, x + (i / nx - 0.5) * l, y, z + 0.02)),
        ...serie(ny + 1, i => box(l, 0.035, 0.06, x, y + (i / ny - 0.5) * h, z + 0.02))
      ],
      BOIS_F
    ]
  ];

  /* Corde sacrée : trois torons vrillés. chemin(t) -> [x, y, z], rayon(t) */
  const corde = (chemin, rayon, tours, n = 120) =>
    serie(3, k => [
      [
        nappe(
          (u, v) => {
            const [x, y, z] = chemin(u),
              R = rayon(u),
              a = u * tours * 2 * PI + k * 2.094,
              b = v * 2 * PI;
            return [x + Math.cos(a) * R * 0.5 + Math.cos(b) * R * 0.56, y + Math.sin(a) * R * 0.5 + Math.sin(b) * R * 0.56, z];
          },
          n,
          7
        ),
        k === 1 ? '#cdb06c' : '#dcc487',
        { em: 0.1, rough: 1 }
      ]
    ]);
  // Papier plié en zigzag (shide), accroché en haut
  const papier = (x, y, z, s = 1) =>
    serie(4, i => [
      [box(0.012, 0.3 * s, 0.2 * s, x, y - (0.15 + i * 0.25) * s, z + (i % 2 ? 0.09 : -0.09) * s), '#f7f4ea', { em: 0.5, wind: 0.018 * i }]
    ]);
  const gland = (x, y, z, s = 1) => [
    [
      tour(
        [
          [0.03, 0],
          [0.1, -0.08],
          [0.07, -0.16],
          [0.13, -0.3],
          [0.19, -0.8],
          [0.02, -0.84]
        ].map(([a, b]) => [a * s, b * s]),
        10
      ).translate(x, y, z),
      '#cdb06c',
      { em: 0.1, rough: 1, wind: 0.015 }
    ]
  ];

  /* Torii : jambes à z = ±d, hauteur h. detail : cordes, papiers, contreforts, socles */
  function torii(d, h, k, grand) {
    const r = 0.44 * k,
      R = [],
      n = grand ? 22 : 8,
      seg = grand ? 28 : 12,
      bras = d + (grand ? 2.5 : 0.55 * k + 0.3),
      arc = z => (Math.abs(z) / bras) ** 2.6 * 0.62 * k;
    for (const s of [1, -1]) {
      const z = s * d;
      R.push(
        [cone(r * 0.82, r, h, 0, h / 2, z, seg), ROUGE, { rough: 0.42, em: 0.05 }],
        [cone(r * 1.1, r * 1.16, 0.95 * k, 0, 0.85 * k, z, seg), NOIR, { rough: 0.4 }],
        [cone(r * 1.35, r * 1.75, 0.45 * k, 0, 0.22 * k, z, seg), PIERRE, { rough: 1 }],
        [box(r * 4.6, 2, r * 4.2, 0, -0.98, z), '#6f716b', { rough: 1 }]
      );
      if (!grand) {
        // cerclages de laiton, coins de bois à la traverse, collet noir, fût usé par la pluie et le gel
        const yT = h - 1.75 * k;
        R.push(
          [serie(2, i => new THREE.TorusGeometry(r * 1.08, 0.03, 5, 16).rotateX(PI / 2).translate(0, 1.36 * k + i * 0.13, z)), '#b48a3c', { metal: 0.8, rough: 0.3 }],
          [[cone(r * 0.87, r * 0.86, 0.26 * k, 0, h - 0.2 * k, z, seg), cone(r * 0.96, r * 0.96, 0.07 * k, 0, h - 0.36 * k, z, seg)], NOIR, { rough: 0.45 }],
          [deux(f => box(0.16 * k, 0.56 * k, 0.12 * k, f * r * 0.86, yT + 0.02, z)), NOIR, { rough: 0.5 }],
          [serie(3, i => new THREE.TorusGeometry(r * 0.9, 0.05, 6, 16).rotateX(PI / 2).translate(0, yT - 0.62 + i * 0.085, z)), '#cbb072', { em: 0.06, rough: 1 }],
          // caractères gravés en noir sur la face que l'on voit en arrivant
          [
            serie(7, i =>
              serie(4, q => {
                const m = (i * 5 + q * 3) % 7,
                  y = 2.15 + i * 0.44 + (q - 1.5) * 0.085,
                  g = q === 3 ? box(0.02, 0.3, 0.035, 0, 0, 0) : box(0.02, 0.035, 0.12 + m * 0.025, 0, 0, 0);
                return g.rotateX((m - 3) * 0.07).translate(-r * (0.99 - (y / h) * 0.17), q === 3 ? y - 0.12 : y, z + (m - 3) * 0.012);
              })
            ),
            '#1a1214',
            { rough: 0.6 }
          ]
        );
        for (const q of [-1, 0, 1]) R.push(...papier(-r * 0.92, yT - 0.72, z + q * r * 0.62, 0.42));
        continue;
      }
      R.push([
        [serie(4, i => new THREE.TorusGeometry(r * (1.1 + i * 0.0), 0.035, 6, 28).rotateX(PI / 2).translate(0, 0.5 + i * 0.27, z))].flat(),
        '#b48a3c',
        { metal: 0.8, rough: 0.3 }
      ]);
      R.push([[cone(r * 1.02, r * 0.92, 0.3, 0, h - 0.1, z, seg), cone(r * 0.98, r * 0.98, 0.12, 0, h - 0.4, z, seg)], NOIR]);
      for (const f of [1, -1]) {
        // contreforts : petits poteaux coiffés d'un toit
        const x = f * 2;
        R.push(
          [cone(0.2, 0.23, 5.2, x, 2.6, z, 16), ROUGE, { rough: 0.45, em: 0.05 }],
          [cone(0.25, 0.27, 0.6, x, 0.5, z, 16), NOIR],
          [cone(0.34, 0.42, 0.3, x, 0.12, z, 16), PIERRE, { rough: 1 }],
          [box(0.95, 2, 0.95, x, -1, z), '#6f716b', { rough: 1 }],
          [
            nappe((a, b) => [x + (a - 0.5) * 0.9, 5.28 + 0.24 * (1 - Math.abs(b * 2 - 1) ** 0.8), z + (b - 0.5) * 0.8], 1, 8),
            '#2b3138',
            { rough: 0.5 }
          ],
          [box(0.9, 0.07, 0.8, x, 5.25, z), NOIR]
        );
      }
      for (const y of [1.9, 4.1])
        R.push(
          [box(4.9, 0.32, 0.17, 0, y, z), ROUGE, { rough: 0.45, em: 0.05 }],
          [deux(f => box(0.05, 0.36, 0.21, f * 2.46, y, z)), '#b48a3c', { metal: 0.8, rough: 0.3 }],
          [deux(f => box(0.34, 0.1, 0.24, f * 0.5, y + 0.2, z)), NOIR]
        );
    }
    const yN = h - 1.75 * k,
      yK = h + 0.35 * k; // traverse basse, linteau double
    R.push(
      [poutre(t => [0, yN, (t * 2 - 1) * (d + (grand ? 1.25 : 0.28)), 0.17 * k, 0.3 * k], 1), ROUGE, { rough: 0.42, em: 0.05 }],
      [deux(s => deux(f => box(0.12 * k, 0.2 * k, 0.26 * k, f * 0.22 * k, yN + 0.1 * k, s * (d + 0.55 * k)))), NOIR]
    );
    R.push(
      [
        poutre(t => {
          const z = (t * 2 - 1) * (bras - 0.25);
          return [0, yK - 0.02 + arc(z), z, 0.3 * k, 0.22 * k];
        }, n),
        ROUGE,
        { rough: 0.42, em: 0.05 }
      ],
      [
        poutre(t => {
          const z = (t * 2 - 1) * bras;
          return [0, yK + 0.34 * k + arc(z), z, 0.4 * k, 0.15 * k];
        }, n),
        ROUGE,
        { rough: 0.42, em: 0.05 }
      ],
      [
        poutre(t => {
          const z = (t * 2 - 1) * (bras + 0.12);
          return [0, yK + 0.56 * k + arc(z), z, 0.52 * k, 0.07 * k];
        }, n),
        NOIR,
        { rough: 0.4 }
      ],
      [
        poutre(t => {
          const z = (t * 2 - 1) * (bras + 0.12);
          return [0, yK + 0.67 * k + arc(z), z, 0.2 * k, 0.06 * k];
        }, n),
        NOIR,
        { rough: 0.4 }
      ]
    );
    if (!grand) return R;
    // corde sacrée sous la traverse, papiers et glands : tout reste à plus de 6,5 m
    const yc = z => yN - 0.62 - 0.42 * (1 - (z / d) ** 2),
      D = d - 0.35;
    R.push(
      ...corde(
        t => {
          const z = (t * 2 - 1) * D;
          return [-0.05, yc(z), z];
        },
        t => 0.11 + 0.2 * Math.sin(t * PI) ** 0.8,
        17,
        190
      )
    );
    for (let i = 0; i < 6; i++) R.push(...papier(-0.05, yc(((i - 2.5) * D) / 3.1) - 0.26, ((i - 2.5) * D) / 3.1, 0.72));
    for (let i = 0; i < 5; i++) R.push(...gland(-0.05, yc(((i - 2) * D) / 3.1) - 0.24, ((i - 2) * D) / 3.1, 0.8));
    for (const s of [1, -1])
      R.push([
        serie(4, i => new THREE.TorusGeometry(r * 0.9, 0.07, 7, 24).rotateX(PI / 2).translate(0, yN - 0.72 + i * 0.1, s * d)),
        '#d3b974',
        { em: 0.08, rough: 1 }
      ]);
    // plaque centrale à cadre doré, des deux côtés
    R.push([box(0.34, 1.36, 0.5, 0, h - 0.72, 0), ROUGE, { rough: 0.45 }]);
    for (const f of [1, -1])
      R.push(
        [box(0.14, 1.62, 1.36, f * 0.34, h - 0.72, 0), NOIR],
        [
          [
            box(0.2, 0.12, 1.56, f * 0.36, h + 0.12, 0),
            box(0.2, 0.12, 1.56, f * 0.36, h - 1.56, 0),
            ...deux(s => box(0.2, 1.8, 0.12, f * 0.36, h - 0.72, s * 0.72))
          ],
          '#d2a94e',
          { metal: 0.9, rough: 0.28, em: 0.12 }
        ]
      );
    return R;
  }

  /* ---------- petits objets instanciés ---------- */
  function lanterne() {
    // lanterne de pierre (toro)
    const hex = (a, b, h, y) => new THREE.CylinderGeometry(a, b, h, 6, 1).toNonIndexed().translate(0, y, 0),
      G = [
        hex(0.4, 0.46, 0.22, 0.05),
        hex(0.3, 0.38, 0.14, 0.22),
        cone(0.13, 0.17, 0.9, 0, 0.72, 0, 14),
        cone(0.19, 0.19, 0.08, 0, 0.75, 0, 14),
        hex(0.36, 0.2, 0.16, 1.24),
        hex(0.38, 0.38, 0.08, 1.36),
        hex(0.05, 0.16, 0.12, 2.1)
      ];
    G.forEach(g => g.computeVertexNormals());
    const chapeau = nappe(
      (u, v) => {
        const a = u * 2 * PI,
          c = Math.cos(((((u * 6) % 1) - 0.5) * PI) / 3) || 1,
          R = ((0.08 + 0.5 * v) / c) * 0.9,
          lev = v > 0.8 ? (Math.abs(((u * 6) % 1) - 0.5) * 2) ** 3 * 0.09 : 0;
        return [Math.cos(a) * R, 2.05 - 0.3 * v ** 0.7 + lev, Math.sin(a) * R];
      },
      36,
      5
    );
    const feu = cone(0.21, 0.21, 0.36, 0, 1.58, 0, 6),
      mont = serie(6, i => {
        const a = (i * PI) / 3;
        return box(0.075, 0.38, 0.075, 0, 0, 0)
          .rotateY(-a)
          .translate(Math.cos(a) * 0.26, 1.58, Math.sin(a) * 0.26);
      });
    return fondre([
      [G, PIERRE, { rough: 1, em: 0.03 }],
      [[chapeau, boule(0.09, 0.12, 0.09, 0, 2.2, 0, 10)], '#747a6c', { rough: 1, em: 0.04 }],
      [mont, PIERRE, { rough: 1 }],
      [feu, '#ffb04a', { em: 2.6 }],
      [boule(0.2, 0.05, 0.16, 0.2, 0.17, 0.2, 8), '#3c5426', { rough: 1 }],
      [boule(0.16, 0.05, 0.2, -0.12, 2.02, 0.12, 8), '#3c5426', { rough: 1 }]
    ]);
  }
  function lampadaire() {
    // bras vers -z local (vers la route)
    const R = [
      [
        tour(
          [
            [0.24, -1.6],
            [0.24, 0.06],
            [0.2, 0.1],
            [0.13, 0.16],
            [0.13, 0.9],
            [0.1, 1],
            [0.085, 4],
            [0.06, 7.1]
          ],
          16
        ),
        '#5f7a6c',
        { metal: 0.55, rough: 0.42 }
      ]
    ];
    R.push(
      [
        tuyau(
          [
            [0, 7, 0],
            [0, 7.65, 0.12],
            [0, 7.95, 0.7],
            [0, 8.05, 1.5],
            [0, 8.02, 2.05]
          ],
          0.05,
          9,
          22
        ),
        '#5f7a6c',
        { metal: 0.55, rough: 0.42 }
      ],
      [
        tuyau(
          [
            [0, 6.4, 0],
            [0, 6.9, 0.42],
            [0, 7.75, 0.62]
          ],
          0.022,
          6,
          12
        ),
        '#5f7a6c',
        { metal: 0.5 }
      ]
    );
    R.push(
      [
        tour(
          [
            [0, 0.2],
            [0.09, 0.18],
            [0.12, 0.1],
            [0.34, 0],
            [0.37, -0.06],
            [0.34, -0.06],
            [0.1, 0.06]
          ],
          24
        ).translate(0, 7.98, 2.1),
        '#33443c',
        { metal: 0.5, rough: 0.4 }
      ],
      [boule(0.2, 0.17, 0.2, 0, 7.92, 2.1, 16), '#ffb765', { em: 5 }],
      [
        serie(6, i => {
          const a = (i * PI) / 3,
            c = Math.cos(a),
            s = Math.sin(a);
          return tuyau(
            [
              [c * 0.31, 7.92, 2.1 + s * 0.31],
              [c * 0.27, 7.79, 2.1 + s * 0.27],
              [0, 7.71, 2.1]
            ],
            0.009,
            4,
            5
          );
        }),
        '#33443c',
        { metal: 0.5 }
      ]
    );
    R.push(
      [[round(0.2, 0.42, 0.16, 0, 1.6, 0.14, 0.02), box(0.03, 0.06, 0.03, 0.06, 1.6, 0.23)], '#a9b2b5', { metal: 0.3, rough: 0.5 }],
      [
        serie(6, i => cone(0.022, 0.022, 0.06, Math.cos((i * PI) / 3) * 0.185, 0.13, Math.sin((i * PI) / 3) * 0.185, 6)),
        '#c9ced2',
        { metal: 0.8, rough: 0.3 }
      ],
      [cone(0.42, 0.5, 0.5, 0, -0.25, 0, 14), BETON, { rough: 1 }],
      [cone(0.104, 0.108, 0.22, 0, 2.3, 0, 16), '#e8c12f', { em: 0.15 }],
      [cone(0.1, 0.104, 0.1, 0, 2.13, 0, 16), NOIR]
    );
    return fondre(R);
  }
  function miroir() {
    // miroir de virage, face +z
    const O = '#f0701a',
      o = { rough: 0.4, em: 0.1 },
      tete = (y, a) => {
        const m = pose(0, y, 0.1, a);
        return [
          [new THREE.TorusGeometry(0.5, 0.045, 10, 36), O, o, m],
          [new THREE.CylinderGeometry(0.5, 0.42, 0.08, 32).rotateX(PI / 2).translate(0, 0, -0.05), O, o, m],
          [
            new THREE.SphereGeometry(1.05, 28, 8, 0, 2 * PI, 0, 0.485).rotateX(PI / 2).translate(0, 0, -0.86),
            '#dfe8f2',
            { metal: 0.92, rough: 0.03, em: 0.07 },
            m
          ],
          [
            nappe(
              (u, v) => {
                const t = PI * (0.08 + 0.84 * u);
                return [Math.cos(t) * 0.56, Math.sin(t) * 0.56, -0.06 + v * 0.4];
              },
              20,
              1
            ),
            O,
            o,
            m
          ],
          [[box(0.12, 0.5, 0.07, 0, 0, -0.12), box(0.05, 0.05, 0.2, 0, 0.1, -0.1)], '#8b939c', { metal: 0.6 }, m]
        ];
      };
    return fondre([
      [cone(0.045, 0.05, 4.6, 0, 1, -0.06, 12), O, o],
      [cone(0.05, 0.05, 0.04, 0, 3.32, -0.06, 12), '#333'],
      [cone(0.2, 0.24, 0.5, 0, -0.15, -0.06, 12), BETON, { rough: 1 }],
      ...tete(2.65, 0.32),
      [round(0.62, 0.24, 0.03, 0, 1.75, 0, 0.01), '#f6f3e8', { em: 0.15 }],
      [[box(0.4, 0.03, 0.02, 0, 1.79, 0.02), box(0.32, 0.03, 0.02, 0, 1.71, 0.02)], NOIR]
    ]);
  }
  function poteau() {
    // poteau électrique : traverses le long de z
    const R = [[cone(0.13, 0.21, 12.4, 0, 4.2, 0, 14), '#8c8d88', { rough: 0.95 }]];
    for (const [y, l] of [
      [9.9, 1.15],
      [9.1, 0.95]
    ])
      R.push(
        [
          [box(0.1, 0.12, l * 2, 0.16, y, 0), ...deux(s => barre([0.16, y - 0.02, s * l * 0.75], [0.1, y - 0.62, 0], 0.018))],
          '#767f86',
          { metal: 0.6, rough: 0.5 }
        ],
        [
          [-l + 0.1, -l * 0.35, l - 0.1].map(z =>
            tour(
              [
                [0.03, 0],
                [0.03, 0.07],
                [0.075, 0.08],
                [0.075, 0.11],
                [0.035, 0.13],
                [0.07, 0.15],
                [0.07, 0.18],
                [0.03, 0.2],
                [0.045, 0.27],
                [0, 0.28]
              ],
              10
            ).translate(0.16, y + 0.05, z)
          ),
          '#e4e6e0',
          { rough: 0.2 }
        ]
      );
    R.push(
      [serie(7, i => box(0.03, 0.03, 0.36, 0, 2.6 + i * 0.7, i % 2 ? 0.18 : -0.18)), '#767f86', { metal: 0.6 }],
      [
        [
          tour(
            [
              [0, -0.5],
              [0.25, -0.5],
              [0.27, -0.44],
              [0.27, 0.4],
              [0.29, 0.43],
              [0.2, 0.5],
              [0, 0.52]
            ],
            18
          ).translate(0.02, 7.9, 0.5),
          ...serie(9, i => {
            const a = (i / 9) * 2 * PI;
            return box(0.05, 0.7, 0.02, 0, 0, 0)
              .rotateY(-a)
              .translate(0.02 + Math.cos(a) * 0.29, 7.87, 0.5 + Math.sin(a) * 0.29);
          }),
          box(0.1, 0.1, 0.5, 0, 7.7, 0.25)
        ],
        '#70787c',
        { metal: 0.3, rough: 0.5 }
      ],
      [deux(s => cone(0.03, 0.05, 0.22, 0.02 + s * 0.12, 8.5, 0.5, 8)), '#e4e6e0', { rough: 0.2 }],
      [cone(0.19, 0.2, 0.9, 0, 1.6, 0, 14), '#e8c12f', { em: 0.08 }],
      [serie(3, i => cone(0.205, 0.207, 0.12, 0, 1.3 + i * 0.3, 0, 14)), NOIR],
      [round(0.26, 0.4, 0.14, 0, 3.4, 0.2, 0.02), '#9aa3a6', { metal: 0.3 }]
    );
    return fondre(R);
  }
  function distributeur() {
    // face +z, 1 x 1,85 x 0,75
    const R = [
      [
        [round(1.06, 1.86, 0.62, 0, 1.0, -0.06, 0.03), round(1.06, 0.74, 0.14, 0, 0.44, 0.3, 0.02)],
        '#ffffff',
        { tint: 1, rough: 0.35, em: 0.1 }
      ],
      [box(1, 0.12, 0.66, 0, 0.05, -0.02), '#24262a']
    ];
    R.push(
      [box(0.9, 1, 0.02, 0, 1.33, 0.262), '#dff1ff', { em: 1.1 }],
      [
        [box(1.06, 0.1, 0.16, 0, 1.88, 0.3), box(1.06, 0.05, 0.16, 0, 0.82, 0.3), ...deux(s => box(0.08, 1.12, 0.16, s * 0.49, 1.35, 0.3))],
        '#ffffff',
        { tint: 1, rough: 0.35, em: 0.12 }
      ]
    );
    const pal = ['#e23b2e', '#2f7fe0', '#36a852', '#f2b51d', '#f4f4f0', '#7a3fa0', '#e8751a'];
    for (let j = 0; j < 3; j++) {
      R.push([box(0.88, 0.025, 0.12, 0, 0.94 + j * 0.32, 0.32), '#c8d0d6', { em: 0.3 }]);
      for (let i = 0; i < 9; i++) {
        const x = (i - 4) * 0.096,
          y = 0.955 + j * 0.32;
        R.push(
          [
            j < 2
              ? tour(
                  [
                    [0.034, 0],
                    [0.036, 0.12],
                    [0.034, 0.15],
                    [0.014, 0.2],
                    [0.014, 0.225]
                  ],
                  8
                ).translate(x, y, 0.33)
              : cone(0.033, 0.033, 0.15, x, y + 0.075, 0.33, 8),
            pal[(i * 3 + j * 2 + (i >> 1)) % 7],
            { em: 0.55, rough: 0.3 }
          ],
          [box(0.05, 0.022, 0.02, x, y - 0.045, 0.385), i % 4 ? '#ff5a3a' : '#5aff8a', { em: 1.4 }]
        );
      }
    }
    R.push(
      [[box(0.62, 0.2, 0.03, -0.12, 0.3, 0.375), box(0.13, 0.3, 0.03, 0.4, 0.55, 0.375)], '#1c1e22', { rough: 0.3 }],
      [[box(0.05, 0.07, 0.03, 0.4, 0.6, 0.395)], '#7dff9a', { em: 1.3 }],
      [box(0.56, 0.16, 0.02, -0.12, 0.31, 0.392), '#3c4046', { metal: 0.6, rough: 0.3 }],
      [box(0.1, 0.012, 0.02, 0.4, 0.48, 0.396), '#c9ced2', { metal: 0.9 }]
    );
    return fondre(R);
  }
  function banc() {
    return fondre([
      [serie(4, i => round(1.8, 0.05, 0.1, 0, 0.46, -0.17 + i * 0.125, 0.012)), '#8a5a34', { rough: 0.7, em: 0.04 }],
      [serie(3, i => round(1.8, 0.1, 0.04, 0, 0.62 + i * 0.14, -0.27 - i * 0.035, 0.01)), '#8a5a34', { rough: 0.7, em: 0.04 }],
      [
        deux(s => [
          tuyau(
            [
              [s * 0.7, 0, 0.22],
              [s * 0.7, 0.42, 0.2],
              [s * 0.7, 0.43, -0.2],
              [s * 0.7, 0.95, -0.36]
            ],
            0.022,
            6,
            14
          ),
          barre([s * 0.7, 0.43, -0.2], [s * 0.7, 0, -0.3], 0.022)
        ]),
        '#2c3236',
        { metal: 0.6, rough: 0.5 }
      ]
    ]);
  }
  function chochin() {
    // lanterne de papier, suspendue par le haut
    const n = 9,
      prof = [[0.07, 0]];
    for (let i = 0; i <= n * 2; i++) {
      const t = i / (n * 2);
      prof.push([(0.09 + 0.12 * Math.sin(t * PI) ** 0.6) * (i % 2 ? 1 : 0.94), -0.05 - t * 0.5]);
    }
    const lim = [0, 0.12, 0.09, 1.4];
    return fondre([
      [tour(prof, 16), '#ff5a32', { em: 1.5, lim, tint: 1 }],
      [[cone(0.09, 0.09, 0.05, 0, -0.03, 0, 14), cone(0.09, 0.09, 0.05, 0, -0.57, 0, 14)], NOIR, { lim }],
      [barre([0, 0, 0], [0, 0.14, 0], 0.008, 4), NOIR, { lim }],
      [cone(0.02, 0.035, 0.16, 0, -0.68, 0, 6), '#e0b34a', { lim, em: 0.2 }]
    ]);
  }
  function jizo() {
    return fondre([
      [
        [
          round(0.62, 0.22, 0.5, 0, 0.11, 0, 0.03),
          cone(0.24, 0.27, 0.1, 0, 0.27, 0, 16),
          tour(
            [
              [0.2, 0.3],
              [0.21, 0.4],
              [0.17, 0.62],
              [0.18, 0.78],
              [0.13, 0.9],
              [0.06, 0.95]
            ],
            18
          )
        ],
        PIERRE,
        { rough: 1, em: 0.05 }
      ],
      [boule(0.145, 0.165, 0.145, 0, 1.06, 0, 18), '#9a9b93', { rough: 0.95, em: 0.06 }],
      [
        nappe(
          (u, v) => {
            const a = PI * 0.5 + (u - 0.5) * 3.4,
              R = 0.15 + v * 0.09;
            return [Math.cos(a) * R, 0.93 - v * 0.28, Math.sin(a) * R];
          },
          14,
          3
        ),
        '#d2321f',
        { em: 0.16, rough: 1 }
      ],
      [
        tour(
          [
            [0, 0.19],
            [0.06, 0.185],
            [0.13, 0.13],
            [0.162, 0.04],
            [0.165, 0],
            [0.15, 0]
          ],
          18
        ).translate(0, 1.08, 0),
        '#d2321f',
        { em: 0.16, rough: 1 }
      ],
      [
        [
          boule(0.018, 0.008, 0.01, 0.05, 1.06, 0.142, 6),
          boule(0.018, 0.008, 0.01, -0.05, 1.06, 0.142, 6),
          boule(0.03, 0.008, 0.01, 0, 1, 0.14, 6)
        ],
        '#4a4b46'
      ],
      [deux(s => boule(0.03, 0.055, 0.03, s * 0.148, 1.06, 0, 8)), '#9a9b93', { rough: 1 }],
      [boule(0.05, 0.07, 0.04, 0, 0.72, 0.2, 8), '#8f9088', { rough: 1 }]
    ]);
  }
  function cone_chantier() {
    return fondre([
      [[round(0.42, 0.04, 0.42, 0, 0.02, 0, 0.01)], '#23252a'],
      [
        tour(
          [
            [0.17, 0.04],
            [0.035, 0.72],
            [0.02, 0.72]
          ],
          18
        ),
        '#f05414',
        { em: 0.22, rough: 0.5 }
      ],
      [
        [
          tour(
            [
              [0.128, 0.28],
              [0.098, 0.43]
            ],
            18
          ),
          tour(
            [
              [0.077, 0.54],
              [0.056, 0.64]
            ],
            18
          )
        ].map(g => g.scale(1.03, 1, 1.03)),
        '#f4f4f4',
        { em: 0.5 }
      ]
    ]);
  }
  const pierre = () =>
    fondre(
      [
        [
          nappe(
            (u, v) => {
              const a = u * 2 * PI,
                b = (v - 0.5) * PI,
                f = q => Math.sign(q) * Math.abs(q) ** 0.26,
                k = 1 + 0.07 * Math.sin(a * 3 + v * 7);
              return [f(Math.cos(a)) * f(Math.cos(b)) * 0.5 * k, f(Math.sin(b)) * 0.5, f(Math.sin(a)) * f(Math.cos(b)) * 0.5 * k];
            },
            12,
            7
          ).toNonIndexed(),
          '#ffffff',
          { tint: 1, rough: 1 }
        ]
      ].map(e => {
        e[0].computeVertexNormals();
        return e;
      })
    );
  const rocher = () => {
    const g = new THREE.IcosahedronGeometry(0.6, 3),
      a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i),
        k = 1 + 0.16 * Math.sin(x * 7 + y * 3) + 0.12 * Math.sin(z * 9 - y * 5 + 1) + 0.05 * Math.sin(x * 19 + z * 17),
        q = Math.max(-0.36, Math.min(0.4, y * k));
      a.setXYZ(i, x * k, q, z * k * 0.85);
    }
    g.computeVertexNormals();
    return fondre([[g, '#ffffff', { tint: 1, rough: 0.75 }]]);
  };
  // Tête d'ancrage (axe +z) et barbacane moussue
  const ancrage = () =>
    fondre([
      [box(0.34, 0.34, 0.05, 0, 0, 0.02), '#8a6b52', { metal: 0.4, rough: 0.7 }],
      [
        cone(0.09, 0.12, 0.08, 0, 0, 0, 12)
          .rotateX(PI / 2)
          .translate(0, 0, 0.08),
        '#767f86',
        { metal: 0.7, rough: 0.4 }
      ],
      [
        cone(0.055, 0.055, 0.1, 0, 0, 0, 6)
          .rotateX(PI / 2)
          .translate(0, 0, 0.16),
        '#9aa3a6',
        { metal: 0.8, rough: 0.35 }
      ]
    ]);
  const drain = () =>
    fondre([
      [new THREE.CylinderGeometry(0.055, 0.055, 0.26, 12, 1, true).rotateX(PI / 2 + 0.12).translate(0, 0, 0.08), '#6f7a80', { rough: 0.5 }],
      [new THREE.CircleGeometry(0.05, 12).translate(0, 0, 0.12), '#050505'],
      [nappe((u, v) => [(u - 0.5) * (0.12 + v * 0.22), -0.05 - v * 0.85, 0.02 + 0.04 * v], 2, 3), '#33402a', { rough: 0.5 }],
      [
        [
          boule(0.14, 0.07, 0.06, 0.02, -0.1, 0.03, 8),
          boule(0.11, 0.16, 0.05, -0.07, -0.3, 0.03, 8),
          boule(0.16, 0.1, 0.06, 0.06, -0.62, 0.05, 8)
        ],
        '#3c5426',
        { rough: 1 }
      ]
    ]);

  /* Voiture garée : profil extrudé, habitacle resserré vers le toit. type 0 compacte, 1 berline, 2 camionnette */
  function voiture(type) {
    const W = type === 2 ? 1.46 : 1.64,
      L = [3.9, 4.45, 3.35][type],
      l = L / 2,
      wx = [1.2, 1.32, 1.02][type],
      R = 0.3,
      vitre = { rough: 0.06, metal: 0.3 },
      P = { tint: 1, rough: 0.28, metal: 0.2, em: 0.03 };
    const serrer = (g, y0, k) => {
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const y = a.getY(i);
        if (y > y0) a.setZ(i, a.getZ(i) * (1 - (y - y0) * k));
      }
      g.computeVertexNormals();
      return g;
    };
    // caisse en sections arrondies : ligne de capot, ceinture bombée, bouts resserrés
    const ligne = Cars.curve(
        [
          [
            [-l, 0.8],
            [-l + 0.3, 0.88],
            [0, 0.87],
            [0.7, 0.85],
            [l - 0.5, 0.74],
            [l, 0.62]
          ],
          [
            [-l, 0.82],
            [-l + 0.3, 0.89],
            [-0.8, 0.89],
            [0.7, 0.86],
            [l - 0.5, 0.77],
            [l, 0.66]
          ],
          [
            [-l, 0.6],
            [0.2, 0.61],
            [0.34, 0.9],
            [l - 0.3, 0.92],
            [l, 0.86]
          ]
        ][type]
      ),
      T = [];
    const caisse = (u, v) => {
      const x = (l * Math.sin((u - 0.5) * 2.9)) / Math.sin(1.45),
        e = Math.max(0, (Math.abs(x) - l + 0.4) / 0.4),
        w = (W / 2) * (1 - 0.13 * e * e),
        d = ligne(x) - 0.05 * e ** 3,
        S = [
          [0.93, 0.19],
          [0.975, 0.27],
          [1, 0.42],
          [1.01, 0.54],
          [0.995, d - 0.13],
          [0.965, d - 0.05],
          [0.9, d - 0.01],
          [0.5, d + 0.012],
          [0, d + 0.02]
        ],
        k = v * 16,
        i = Math.min(15, k | 0),
        P0 = j => (j <= 8 ? [S[j][0], S[j][1]] : [-S[16 - j][0], S[16 - j][1]]),
        A = P0(i),
        B = P0(i + 1),
        t = k - i;
      return [x, A[1] + (B[1] - A[1]) * t, w * (A[0] + (B[0] - A[0]) * t)];
    };
    const face_ = s =>
      nappe(
        (u, v) => {
          const p = caisse(s > 0 ? 1 : 0, u / 2),
            z = p[2] * (1 - 2 * v);
          return [p[0] + s * 0.03 * (1 - (2 * v - 1) ** 4), p[1], z];
        },
        16,
        8
      );
    const cab = [
        [
          [0.72, 0.84],
          [0.02, 1.28],
          [-1.1, 1.3],
          [-l + 0.12, 0.87]
        ],
        [
          [0.8, 0.84],
          [0.12, 1.3],
          [-0.82, 1.3],
          [-l + 0.75, 0.89]
        ],
        [
          [l - 0.06, 0.9],
          [l - 0.42, 1.66],
          [0.42, 1.7],
          [0.32, 0.9]
        ]
      ][type],
      ins = (p, k) => {
        const cx = p.reduce((s, q) => s + q[0], 0) / 4,
          cy = p.reduce((s, q) => s + q[1], 0) / 4;
        return p.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
      };
    T.push(
      [[nappe(caisse, 30, 32), face_(1), face_(-1)], '#ffffff', P],
      [box(L - 0.3, 0.14, W - 0.24, 0, 0.2, 0), '#101114'],
      [box(L - 0.1, 0.008, W + 0.1, 0, 0.012, 0), '#030304', { rough: 1 }],
      [serrer(ext(poly(cab), W - 0.1, 0.05), 0.85, type === 2 ? 0.12 : 0.42), '#ffffff', P]
    );
    // vitrages : même volume, à peine plus large, dans les ouvertures
    const V = ins(cab, 0.8),
      mil = (V[1][0] + V[2][0]) / 2;
    T.push(
      [serrer(ext(poly(V), W - 0.075, 0.02), 0.85, type === 2 ? 0.12 : 0.42), '#0a1016', vitre],
      [serrer(box(0.07, 0.5, W - 0.06, mil, (V[0][1] + V[1][1]) / 2, 0), 0.85, type === 2 ? 0.12 : 0.42), '#ffffff', P]
    );
    const pare = (a, b, dx) =>
      nappe(
        (u, v) => {
          const x = a[0] + (b[0] - a[0]) * (0.12 + v * 0.74) + dx,
            y = a[1] + (b[1] - a[1]) * (0.12 + v * 0.74);
          return [x, y + 0.055, (u - 0.5) * (W - 0.3) * (1 - Math.max(0, y - 0.85) * 0.42)];
        },
        4,
        1
      );
    T.push([pare(cab[0], cab[1], 0.055), '#0a1016', vitre]);
    if (type < 2) T.push([pare(cab[3], cab[2], -0.055), '#0a1016', vitre]);
    // roues, phares, pare-chocs, plaques, rétroviseurs
    for (const x of [wx, -wx])
      for (const s of [1, -1]) {
        const z = s * (W / 2 - 0.07),
          D = (R0, e, dz, n = 20) => new THREE.CylinderGeometry(R0, R0, e, n).rotateX(PI / 2).translate(x, 0.3, z + s * dz);
        T.push(
          [D(0.36, 0.02, 0.078, 26), '#08090a', { rough: 1 }],
          [
            nappe(
              (u, v) => {
                const a = -0.25 + u * (PI + 0.5),
                  R0 = 0.345 + v * 0.045;
                return [x + Math.cos(a) * R0, 0.3 + Math.sin(a) * R0, s * (W / 2 + 0.024 - v * 0.018)];
              },
              20,
              2
            ),
            '#ffffff',
            P
          ]
        );
        T.push(
          [
            [D(R, 0.17, 0.015, 26), new THREE.TorusGeometry(R - 0.03, 0.03, 7, 26).translate(x, 0.3, z + s * 0.1)],
            '#0d0e10',
            { rough: 0.9 }
          ],
          [D(0.21, 0.02, 0.1), '#8f979d', { metal: 0.8, rough: 0.3 }],
          [
            serie(8, i =>
              box(0.035, 0.19, 0.02, 0, 0.1, 0)
                .rotateZ((i * PI) / 4)
                .translate(x, 0.3, z + s * 0.116)
            ),
            '#d4d9dd',
            { metal: 0.8, rough: 0.25 }
          ],
          [new THREE.TorusGeometry(0.205, 0.012, 6, 26).translate(x, 0.3, z + s * 0.112), '#e4e8eb', { metal: 0.9, rough: 0.2 }],
          [D(0.05, 0.03, 0.118, 10), '#666']
        );
      }
    const Wb = W * 0.87,
      yp = [0.56, 0.6, 0.62][type],
      ya = [0.68, 0.7, 0.47][type];
    T.push(
      [
        [
          round(0.18, 0.17, Wb + 0.06, l, 0.37, 0, 0.05),
          round(0.18, 0.17, Wb + 0.06, -l, 0.38, 0, 0.05),
          ...deux(s => box(0.32, 0.15, 0.05, l - 0.16, 0.37, s * (W / 2 - 0.05))),
          ...deux(s => box(0.32, 0.15, 0.05, -l + 0.16, 0.38, s * (W / 2 - 0.05)))
        ],
        type === 2 ? '#d5d8da' : '#1b1d21',
        { rough: 0.5 }
      ],
      [box(0.03, 0.13, Wb - 0.06, l + 0.025, yp, 0), '#0c0d10', { rough: 0.4 }],
      [deux(s => box(0.05, 0.11, 0.28, l + 0.025, yp, s * (Wb / 2 - 0.2))), '#eef4f8', { rough: 0.08, em: 0.35 }],
      [deux(s => box(0.05, 0.1, 0.07, l + 0.02, yp, s * (Wb / 2 - 0.02))), '#ff8a1c', { em: 0.3 }],
      [serie(3, i => box(0.02, 0.012, Wb - 0.72, l + 0.045, yp - 0.035 + i * 0.035, 0)), '#767f86', { metal: 0.7 }]
    );
    T.push(
      [box(0.03, 0.14, Wb - 0.04, -l - 0.025, ya, 0), '#15161a', { rough: 0.4 }],
      [deux(s => serie(3, i => box(0.03, 0.1, 0.1, -l - 0.04, ya, s * (Wb / 2 - 0.1 - i * 0.115)))), '#c01515', { em: 0.5, rough: 0.2 }],
      [deux(s => box(0.03, 0.1, 0.05, -l - 0.04, ya, s * (Wb / 2 - 0.44))), '#f0ead8', { em: 0.15 }],
      [[box(0.02, 0.12, 0.32, l + 0.1, 0.4, 0), box(0.02, 0.12, 0.32, -l - 0.1, 0.42, 0)], '#e9e9df', { em: 0.1 }],
      [deux(s => round(0.13, 0.11, 0.18, cab[0][0] - 0.14, 0.98, s * (W / 2 + 0.03), 0.03)), '#ffffff', P],
      [deux(s => box(0.13, 0.022, 0.02, -0.05, 0.72, ((s * W) / 2) * 1.0)), '#15161a'],
      [deux(s => box(L * 0.42, 0.035, 0.018, 0, 0.5, s * (W / 2 + 0.008))), '#1b1d21'],
      [
        deux(s => [
          box(0.012, 0.42, 0.006, 0.72, 0.56, s * (W / 2 + 0.006)),
          box(0.012, 0.42, 0.006, type ? -0.35 : -0.5, 0.56, s * (W / 2 + 0.006))
        ]),
        '#0a0b0d'
      ],
      [
        new THREE.CylinderGeometry(0.03, 0.03, 0.2, 12, 1, true).rotateZ(PI / 2).translate(-l - 0.06, 0.2, -W * 0.28),
        '#9aa3a6',
        { metal: 0.8, rough: 0.3 }
      ]
    );
    if (type < 2) T.push([deux(s => barre([0.86, 0.885, s * 0.1 + 0.1], [0.5, 1.02, s * 0.3 - 0.06], 0.008, 4)), '#0c0d10']);
    if (type === 2)
      T.push(
        [
          [
            box(1.95, 0.06, W - 0.06, -0.7, 0.66, 0),
            ...deux(s => box(1.95, 0.28, 0.04, -0.7, 0.82, s * (W / 2 - 0.05))),
            box(0.04, 0.28, W - 0.06, -l + 0.02, 0.82, 0)
          ],
          '#e6e8e8',
          P
        ],
        [
          serie(3, i => new THREE.CylinderGeometry(0.16, 0.16, 1.5, 12).rotateZ(PI / 2).translate(-0.7, 0.86, (i - 1) * 0.36)),
          BOIS,
          { rough: 1 }
        ]
      );
    return fondre(T);
  }

  /* ---------- atlas des enseignes et panneaux (une seule texture pour tout le col) ---------- */
  const ZONES = {
    plaque: [0, 0, 192, 232],
    the: [200, 0, 480, 100],
    noren: [688, 0, 120, 120],
    huile: [200, 108, 480, 120],
    prix: [820, 0, 200, 240],
    gauche: [0, 240, 128, 128],
    droite: [132, 240, 128, 128],
    v40: [264, 240, 128, 128],
    rochers: [396, 240, 128, 128],
    plan: [528, 240, 300, 200],
    galerie: [0, 376, 512, 80],
    stele: [840, 248, 150, 380],
    chantier: [0, 464, 300, 150],
    boisson: [310, 464, 256, 60],
    tel: [310, 530, 256, 60],
    travaux: [572, 450, 128, 128],
    fanion: [710, 450, 110, 300],
    drap: [0, 620, 260, 110],
    moth: [270, 620, 20, 20]
  };
  let mats = null,
    atlas = null;
  const modeles = {}; // gardés d'un circuit à l'autre (three les renvoie seul à la carte graphique)
  function dessinerAtlas(JP) {
    return g => {
      const T = (t, z, dx, dy, px, col, f = JP) => {
          g.fillStyle = col;
          g.font = `${px}px ${f}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(t, z[0] + dx, z[1] + dy, z[2] - 20);
        },
        F = (z, c, b, e = 6) => {
          g.fillStyle = c;
          g.fillRect(z[0], z[1], z[2], z[3]);
          if (b) {
            g.strokeStyle = b;
            g.lineWidth = e;
            g.strokeRect(z[0] + e, z[1] + e, z[2] - 2 * e, z[3] - 2 * e);
          }
        },
        Z = ZONES,
        LAT = '800 1px "Saira Condensed","Arial Narrow",sans-serif',
        L = (t, z, dx, dy, px, col) => {
          g.fillStyle = col;
          g.font = LAT.replace('1px', px + 'px');
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(t, z[0] + dx, z[1] + dy, z[2] - 20);
        };
      F(Z.plaque, '#0f0c0a');
      T('峠', Z.plaque, 96, 76, 116, '#ffd98a');
      T('最速', Z.plaque, 96, 178, 74, '#ffd98a');
      F(Z.the, '#2c1a10', '#c89a52');
      T('峠の茶屋', Z.the, 240, 54, 66, '#ffe2ae');
      F(Z.noren, '#1d3a63');
      T('茶', Z.noren, 60, 62, 86, '#f4efe2');
      F(Z.huile, '#f2efe6', '#c8301a', 10);
      L('GHOST OIL', Z.huile, 240, 64, 84, '#c8301a');
      F(Z.prix, '#12305c', '#ffffff');
      L('REGULAR', Z.prix, 100, 40, 34, '#ffd200');
      L('148', Z.prix, 100, 88, 58, '#fff');
      L('SUPER', Z.prix, 100, 138, 34, '#ff7a5a');
      L('162', Z.prix, 100, 190, 58, '#fff');
      const losange = (z, f) => {
        g.save();
        g.translate(z[0] + 64, z[1] + 64);
        g.rotate(PI / 4);
        g.fillStyle = '#ffd200';
        g.fillRect(-44, -44, 88, 88);
        g.strokeStyle = '#111';
        g.lineWidth = 4;
        g.strokeRect(-39, -39, 78, 78);
        g.rotate(-PI / 4);
        g.strokeStyle = g.fillStyle = '#111';
        g.lineWidth = 9;
        g.lineJoin = 'round';
        f();
        g.restore();
      };
      const vir = s => () => {
        g.beginPath();
        g.moveTo(s * 14, 34);
        g.lineTo(s * 14, -4);
        g.quadraticCurveTo(s * 14, -18, 0, -18);
        g.lineTo(-s * 12, -18);
        g.stroke();
        g.beginPath();
        g.moveTo(-s * 34, -18);
        g.lineTo(-s * 12, -34);
        g.lineTo(-s * 12, -2);
        g.fill();
      };
      losange(Z.gauche, vir(1));
      losange(Z.droite, vir(-1));
      losange(Z.rochers, () => {
        g.beginPath();
        g.moveTo(-36, 26);
        g.lineTo(-20, -30);
        g.lineTo(-4, -6);
        g.lineTo(6, 26);
        g.fill();
        for (const [x, y, r] of [
          [12, -8, 7],
          [22, 10, 6],
          [16, 24, 5]
        ]) {
          g.beginPath();
          g.arc(x, y, r, 0, 7);
          g.fill();
        }
      });
      losange(Z.travaux, () => {
        g.beginPath();
        g.arc(4, -26, 8, 0, 7);
        g.fill();
        g.beginPath();
        g.moveTo(-2, -14);
        g.lineTo(-14, 6);
        g.lineTo(0, 12);
        g.lineTo(-10, 34);
        g.moveTo(-4, -8);
        g.lineTo(22, 14);
        g.lineTo(32, 28);
        g.stroke();
      });
      {
        const z = Z.v40;
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(z[0] + 64, z[1] + 64, 62, 0, 7);
        g.fill();
        g.strokeStyle = '#d01818';
        g.lineWidth = 15;
        g.beginPath();
        g.arc(z[0] + 64, z[1] + 64, 52, 0, 7);
        g.stroke();
        L('40', z, 64, 68, 72, '#1c3f94');
      }
      F(Z.plan, '#e9dfc2', '#5a3d28');
      g.strokeStyle = '#4f7a3c';
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(560, 400);
      g.bezierCurveTo(800, 420, 780, 330, 640, 350);
      g.bezierCurveTo(560, 350, 600, 280, 800, 290);
      g.stroke();
      g.strokeStyle = '#c8301a';
      g.lineWidth = 5;
      g.stroke();
      L('TOUGE MAP', Z.plan, 150, 28, 30, '#38261a');
      F(Z.galerie, '#12402c', '#ffffff', 4);
      L('GHOSTLINE  TUNNEL  48 m', Z.galerie, 256, 43, 48, '#fff');
      F(Z.stele, '#5d605a');
      [...'峠頂上'].forEach((c, i) => T(c, Z.stele, 75, 70 + i * 104, 92, '#f1e3bb'));
      L('1024 m', Z.stele, 75, 350, 38, '#f1e3bb');
      F(Z.chantier, '#f4f4f0', '#e05414', 8);
      T('工事中', Z.chantier, 150, 58, 60, '#d01818');
      L('SLOW DOWN', Z.chantier, 150, 116, 38, '#111');
      F(Z.boisson, '#d8232a');
      L('COLD DRINK', Z.boisson, 128, 32, 46, '#fff');
      F(Z.tel, '#0d7a52');
      L('TELEPHONE', Z.tel, 128, 32, 46, '#fff');
      F(Z.fanion, '#c8301a');
      [...'最速'].forEach((c, i) => T(c, Z.fanion, 55, 90 + i * 110, 84, '#fff'));
      F(Z.drap, '#ffffff');
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 4; j++)
          if ((i + j) % 2) {
            g.fillStyle = '#111';
            g.fillRect(i * 26, 620 + j * 27.5, 26, 27.5);
          }
    };
  }
  function matieres(ctx) {
    if (mats) return mats;
    const { tex, std, TX, lin, addM, JP } = ctx;
    atlas = tex(1024, 768, dessinerAtlas(JP));
    if (document.fonts)
      document.fonts
        .load('60px "Dela Gothic One"', '峠最速茶屋の工事中頂上')
        .then(() => atlas.redraw())
        .catch(() => {});
    const maille = tex(
        128,
        128,
        g => {
          g.strokeStyle = '#b9c2c6';
          g.lineWidth = 5;
          for (let i = -4; i <= 8; i++) {
            g.beginPath();
            g.moveTo(i * 32, 0);
            g.lineTo(i * 32 + 128, 128);
            g.moveTo(i * 32 + 128, 0);
            g.lineTo(i * 32, 128);
            g.stroke();
          }
        },
        true
      ),
      rond = tex(128, 128, g => {
        const a = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        a.addColorStop(0, '#fff');
        a.addColorStop(0.4, '#888');
        a.addColorStop(1, '#000');
        g.fillStyle = a;
        g.fillRect(0, 0, 128, 128);
      }),
      rayon = tex(64, 128, (g, w, h) => {
        const a = g.createLinearGradient(0, 0, 0, h);
        a.addColorStop(0, '#fff');
        a.addColorStop(0.3, '#777');
        a.addColorStop(1, '#000');
        g.fillStyle = a;
        g.fillRect(0, 0, w, h);
      });
    mats = {
      // deux matières : three r128 ne sait pas partager un programme entre instances avec et sans couleur
      m: Decor.matter({ side: THREE.DoubleSide, envMapIntensity: 0.55 }),
      mc: Decor.matter({ side: THREE.DoubleSide, envMapIntensity: 0.6 }),
      beton: std({ map: TX.conc, normalMap: TX.nConc, side: THREE.DoubleSide, roughness: 0.95, vertexColors: true, envMapIntensity: 0.3 }),
      terre: std({ map: TX.wild, normalMap: TX.nWild, side: THREE.DoubleSide, roughness: 1, vertexColors: true, envMapIntensity: 0.25 }),
      face: new THREE.MeshBasicMaterial({
        map: atlas,
        vertexColors: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      }),
      dalle: std({
        map: TX.road,
        normalMap: TX.nRoad,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.8,
        side: THREE.DoubleSide,
        vertexColors: true,
        envMapIntensity: 0.3
      }),
      flaque: Object.assign(addM(rond, 1), { vertexColors: true, side: THREE.DoubleSide }),
      maille: std({ map: maille, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5, vertexColors: true }),
      rayon: Object.assign(addM(rayon, 1), { side: THREE.DoubleSide, color: lin('#ffa952').multiplyScalar(0.055) }),
      feu: new THREE.MeshBasicMaterial({ color: 0xffffff })
    };
    for (const m of [mats.beton, mats.terre, mats.dalle]) clairLune(m);
    return mats;
  }
  /* Lune et ciel ajoutés dans la matière : les faces à l'ombre gardent une lueur bleue, les arêtes accrochent la lumière. */
  function clairLune(m, k = 1) {
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      { vec3 nm=inverseTransformDirection(normal,viewMatrix); float bordL=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),3.);
        totalEmissiveRadiance+=diffuseColor.rgb*${k.toFixed(2)}*(vec3(.30,.38,.56)*(.62+.38*nm.y)+vec3(.20,.29,.50)*bordL); }`
      );
    };
    m.customProgramCacheKey = () => 'clairLune' + k;
    return m;
  }

  Decor.part('touge', 'decor', 20, function* (ctx) {
    const { T, HW, r, S, grp, at, clear, ground, many, detail, add, curve, pools, tick, cameras, occupy, libre, lin } = ctx,
      N = T.N,
      mt = matieres(ctx),
      mod = i => ((i % N) + N) % N;

    /* ---------- repères et réservations ---------- */
    const pris = [new Uint8Array(N), new Uint8Array(N)],
      rang = c => (c > 0 ? 0 : 1); // bord gauche (+1), bord droit (-1)
    const prendre = (a, b, c) => {
      for (let i = Math.floor(a); i <= b; i++) {
        if (c >= 0) pris[0][mod(i)] = 1;
        if (c <= 0) pris[1][mod(i)] = 1;
      }
    };
    const dispo = (a, b, c) => {
      for (let i = Math.floor(a); i <= b; i++) if ((c >= 0 && pris[0][mod(i)]) || (c <= 0 && pris[1][mod(i)])) return false;
      return true;
    };
    for (const [a, b, c] of S.pris || []) prendre(a, b, c); // places des grands moments
    const couvert = s => !!(S.dessus && S.dessus[mod(Math.round(s))]);
    // point three sur la piste, abscisse décimale
    const pt = (s, o, y) => {
      const f = Math.floor(s),
        t = s - f,
        i = mod(f),
        j = mod(f + 1),
        l = A => A[i] + (A[j] - A[i]) * t;
      return [l(T.X) - l(T.TY) * o, (T.Z ? l(T.Z) : 0) + y, -(l(T.Y) + l(T.TX) * o)];
    };
    const solRel = (s, o) => {
      const p = pt(s, o, 0);
      return ground(p[0], -p[2]) - p[1];
    };
    const versRoute = (a, c) => a.h + (c > 0 ? 0 : PI); // cap d'un objet dont la face +z regarde la route
    const matrice = q => pose(q.x, q.z || 0, -q.y, q.h || 0, q.s || 1);

    /* ---------- surfaces fusionnées ---------- */
    const surface = () => ({ p: [], n: [], u: [], c: [] }),
      beton = surface(),
      terre = surface(),
      dalles = surface(),
      halos = surface(),
      faces = surface(),
      grille = surface(),
      gris = lin(BETON),
      blanc = lin('#ffffff');
    function quad(B, a, b, c, d, bas = gris, haut = bas, k = 0.25, uv) {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const l = Math.hypot(...n) || 1,
        lu = Math.hypot(...e) * k,
        lv = Math.hypot(...f) * k;
      n = n.map(v => v / l);
      const w = uv || [0, 0, lu, lv],
        P = [
          [a, w[0], w[1], bas],
          [b, w[2], w[1], bas],
          [c, w[2], w[3], haut],
          [a, w[0], w[1], bas],
          [c, w[2], w[3], haut],
          [d, w[0], w[3], haut]
        ];
      for (const [q, u, v, col] of P) {
        B.p.push(q[0], q[1], q[2]);
        B.n.push(n[0], n[1], n[2]);
        B.u.push(u, v);
        B.c.push(col.r, col.g, col.b);
      }
    }
    const fermer = (B, mat, o) => {
      if (!B.p.length) return;
      const g = new THREE.BufferGeometry();
      for (const [nom, t, d] of [
        ['position', B.p, 3],
        ['normal', B.n, 3],
        ['uv', B.u, 2],
        ['color', B.c, 3]
      ])
        g.setAttribute(nom, new THREE.Float32BufferAttribute(t, d));
      return add(g, mat, o);
    };
    // Image de l'atlas, dans le plan xy de la matrice, face +z
    function image(M4, l, h, zone, k = 1) {
      const [x, y, w, H] = ZONES[zone],
        P = (a, b) =>
          v3([(a * l) / 2, (b * h) / 2, 0])
            .applyMatrix4(M4)
            .toArray(),
        e = 1;
      quad(faces, P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), new THREE.Color(k, k, k), undefined, 1, [
        (x + e) / 1024,
        1 - (y + H - e) / 768,
        (x + w - e) / 1024,
        1 - (y + e) / 768
      ]);
    }
    // Bande libre le long de la piste : f(s) -> [décalage, hauteur]
    function bande(B, s0, s1, pas, f, g, bas, haut, k) {
      for (let s = s0; s < s1 - 0.01; s += pas) {
        const e = Math.min(s1, s + pas);
        quad(B, pt(s, ...f(s)), pt(e, ...f(e)), pt(e, ...g(e)), pt(s, ...g(s)), bas, haut, k);
      }
    }

    /* ---------- listes d'objets instanciés ---------- */
    const L = {
        lanterne: [],
        lampe: [],
        miroir: [],
        poteau: [],
        distributeur: [],
        banc: [],
        chochin: [],
        jizo: [],
        cone: [],
        pierre: [],
        rocher: [],
        ancrage: [],
        drain: [],
        autos: [[], [], []],
        portiques: [],
        feux: []
      },
      taches = [],
      divers = [];
    const tons = ['#62645d', '#74766e', '#585b55', '#807f75', '#676d60', '#4e5948'].map(lin);
    const caillou = (x, y, z, s, sy, h) => L.pierre.push({ x, y, z, s, sy, h, c: tons[Math.floor(r() * tons.length)] });

    /* ---------- terrasses : place nivelée sur fondations ---------- */
    // Cherche une place longue de l et profonde de d ; note() dit ce qu'on préfère (plus petit = mieux)
    function chercher(l, d, note, o = {}) {
      const L0 = [],
        recul = o.recul || 2.7;
      for (const c of [1, -1])
        for (let s = 0; s < N; s += 6) {
          if (!dispo(s - l / 2 - 3, s + l / 2 + 3, c)) continue;
          let courbe = 0;
          for (let j = -l / 2; j <= l / 2; j += 5) courbe = Math.max(courbe, Math.abs(curve(mod(Math.round(s + j)))));
          if (courbe > (o.courbe || 0.02)) continue;
          const av = HW + recul,
            q = place(s, c, av, l, d),
            n = note(q, s, c);
          if (n < 1e6) L0.push([n, q]);
        }
      L0.sort((a, b) => a[0] - b[0]);
      for (const [, q] of L0.slice(0, 80)) {
        let ok = true;
        for (const [x, z] of q.bord) {
          const p = q.sur(x, z);
          if (!clear(p.x, p.y, HW + 1.7) || !libre(p.x, p.y, 1)) {
            ok = false;
            break;
          }
        }
        if (ok) return q;
      }
      return null;
    }
    function place(s, c, av, l, d) {
      const a = at(s, c * (av + d / 2)),
        h = versRoute(a, c),
        co = Math.cos(h),
        si = Math.sin(h),
        q = { s, c, l, d, av, h, x: a.x, y: a.y, zr: a.z, bord: [] };
      q.sur = (x, z, y = 0, dh = 0, plus) => ({ x: a.x + co * x + si * z, y: a.y + si * x - co * z, z: q.z + y, h: h + dh, ...plus });
      q.sol = (x, z) => {
        const p = q.sur(x, z);
        return ground(p.x, p.y);
      };
      let hi = -1e9,
        lo = 1e9;
      for (let i = 0; i <= 6; i++)
        for (let j = 0; j <= 4; j++) {
          const x = (i / 6 - 0.5) * l,
            z = (j / 4 - 0.5) * d,
            g = q.sol(x, z);
          hi = Math.max(hi, g);
          lo = Math.min(lo, g);
          if (!i || i === 6 || !j || j === 4) q.bord.push([x, z]);
        }
      q.hi = hi;
      q.lo = lo;
      q.z = Math.max(hi + 0.1, a.z + 0.06);
      return q;
    }
    // Pose la terrasse : dalle, murs en pierres jusque sous le terrain, réservations
    function terrasse(q, o = {}) {
      const { l, d } = q,
        M4 = pose(q.x, q.z, -q.y, q.h),
        P = (x, y, z) => v3([x, y, z]).applyMatrix4(M4).toArray(),
        col = lin(o.sol || '#8f918c'),
        bas = lin('#5c6257');
      q.m = M4;
      q.P = P;
      quad(dalles, P(-l / 2, 0, d / 2), P(l / 2, 0, d / 2), P(l / 2, 0, -d / 2), P(-l / 2, 0, -d / 2), col, col, 0.36);
      const cotes = [
        [-l / 2, d / 2, l / 2, d / 2, 0],
        [l / 2, d / 2, l / 2, -d / 2, PI / 2],
        [l / 2, -d / 2, -l / 2, -d / 2, PI],
        [-l / 2, -d / 2, -l / 2, d / 2, -PI / 2]
      ];
      for (const [x0, z0, x1, z1, ry] of cotes) {
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.0),
          nx = Math.sin(ry),
          nz = Math.cos(ry);
        for (let i = 0; i < n; i++) {
          const x = t => x0 + ((x1 - x0) * t) / n,
            z = t => z0 + ((z1 - z0) * t) / n,
            f = Math.min(q.sol(x(i), z(i)), q.sol(x(i + 1), z(i + 1)), q.sol(x(i) + nx, z(i) + nz)) - q.z - 0.5;
          quad(beton, P(x(i), f, z(i)), P(x(i + 1), f, z(i + 1)), P(x(i + 1), 0, z(i + 1)), P(x(i), 0, z(i)), bas, gris);
          if (o.lisse) continue;
          const H = -f - 0.12;
          for (let k = 0, y = 0.22; y < H; k++, y += 0.46) {
            const m = i + (k % 2 ? 0.5 : 0) + 0.25;
            if (m > n) continue;
            const p = q.sur(x(m) + nx * -0.2, z(m) + nz * -0.2, -y, ry);
            caillou(p.x, p.y, p.z - 0.2, 0.92 + r() * 0.16, 0.5, p.h);
          }
        }
        q[['av_', 'dr_', 'ar_', 'ga_'][cotes.findIndex(c => c[4] === ry)]] = [x0, z0, x1, z1];
      }
      // bordure en pierre de taille
      const B = [
        [
          box(l + 0.3, 0.16, 0.34, 0, 0.02, d / 2),
          box(l + 0.3, 0.16, 0.34, 0, 0.02, -d / 2),
          ...deux(s => box(0.34, 0.16, d, (s * l) / 2, 0.02, 0))
        ],
        '#7f827a',
        { rough: 1 }
      ];
      for (let i = -l / 2 + 2; i < l / 2; i += 5)
        for (let z = -d / 2 + 2; z < d / 2 + 1; z += 5) {
          const p = q.sur(i, z);
          occupy(p.x, p.y, 3.6);
        }
      prendre(q.s - l / 2 - 1, q.s + l / 2 + 1, q.c);
      return [B];
    }
    // tache de lumière à plat sur une terrasse
    const halo = (q, x, z, R, col = '#ffab55', k = 0.3) => {
      const c = lin(col).multiplyScalar(k),
        m = Math.min,
        X0 = Math.max(-q.l / 2, x - R),
        X1 = m(q.l / 2, x + R),
        Z0 = Math.max(-q.d / 2, z - R),
        Z1 = m(q.d / 2, z + R),
        u = v => (v - x + R) / (2 * R),
        w = v => (v - z + R) / (2 * R);
      quad(halos, q.P(X0, 0.035, Z0), q.P(X1, 0.035, Z0), q.P(X1, 0.035, Z1), q.P(X0, 0.035, Z1), c, c, 1, [u(X0), w(Z0), u(X1), w(Z1)]);
    };
    const batir = (q, R, o) => {
      const m = add(fondre(R), mt.m, { cast: true, ...o });
      m.position.set(q.x, q.z, -q.y);
      m.rotation.y = q.h;
      m.name = o && o.nom;
      if (S.solides) S.solides.push([m, q.x, q.y, 340]); // caché au loin
      return m;
    };
    const sur = (q, liste, x, z, y, dh, plus) => liste.push(q.sur(x, z, y, dh, plus)),
      affiche = (q, x, y, z, ry, l, h, zone, k) => image(q.m.clone().multiply(pose(x, y, z, ry)), l, h, zone, k);
    const arbre = (q, x, z, kind, s) => {
      const p = q.sur(x, z);
      S.trees.push({ x: p.x, y: p.y, z: p.z - 0.05, kind, s });
    };

    /* ---------- 1. torii de départ et damier ---------- */
    {
      const a = at(0),
        q = { x: a.x, y: a.y, z: a.z, h: a.h },
        R = torii(HW + 1.75, 9.9, 1.15, true),
        noir = lin('#15161a'),
        clair = lin('#e8eaec');
      if (Decor.souffle()) yield; batir(q, R, { nom: 'torii' });
      prendre(-9, 9, 0);
      for (const f of [1, -1]) image(pose(a.x, a.z, -a.y, a.h).multiply(pose(f * 0.43, 9.18, 0, (f * PI) / 2)), 1.24, 1.5, 'plaque', 1.25);
      // damier : trois rangs de cases de 50 cm, posés sur la pente
      const nc = Math.round((HW * 2) / 0.5),
        w = (HW * 2) / nc;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < nc; j++) {
          const o = -HW + j * w,
            s = (i - 2) * 0.5;
          quad(
            faces,
            pt(s, o, 0.035),
            pt(s + 0.5, o, 0.035),
            pt(s + 0.5, o + w, 0.035),
            pt(s, o + w, 0.035),
            (i + j) % 2 ? noir.clone().multiplyScalar(0.6) : clair.clone().multiplyScalar(0.5),
            undefined,
            1,
            [8 / 1024, 1 - 690 / 768, 9 / 1024, 1 - 689 / 768]
          );
        }
      for (const c of [1, -1])
        for (const s of [-5.5, 5.5]) {
          const p = at(s, c * (HW + 2.1));
          L.lanterne.push({ ...p, z: p.z - 0.12, h: r() * 6, s: 1.15 });
          caillou(p.x, p.y, p.z - 0.5, 1.5, 0.8, p.h);
        }
      occupy(at(0, HW + 2).x, at(0, HW + 2).y, 4);
      occupy(at(0, -HW - 2).x, at(0, -HW - 2).y, 4);
    }

    /* ---------- murs à caissons, communs aux soutènements et à la galerie ---------- */
    // pos(s, v, e) : point du mur à la hauteur v (0..1), enfoncé de e
    function caissons(s0, s1, pas, rangs, pos, prof = 0.2) {
      const mousse = lin('#66774f'),
        sombre = lin('#8d9088'),
        creux = lin('#a5a69c');
      for (let s = s0; s < s1 - 0.5; s += pas)
        for (let k = 0; k < rangs; k++) {
          const v0 = k / rangs,
            v1 = (k + 1) / rangs,
            m = 0.14,
            a = s + (m * pas) / 2,
            b = s + pas - (m * pas) / 2,
            c = v0 + ((m * 0.5) / rangs) * 1.4,
            d = v1 - ((m * 0.5) / rangs) * 1.4,
            bas = k ? gris : mousse,
            vert = r() < 0.3 ? lin('#64794a') : r() < 0.5 ? sombre : creux;
          const A = [pos(s, v0, 0), pos(s + pas, v0, 0), pos(s + pas, v1, 0), pos(s, v1, 0)],
            I = [pos(a, c, 0), pos(b, c, 0), pos(b, d, 0), pos(a, d, 0)],
            F = [pos(a, c, prof), pos(b, c, prof), pos(b, d, prof), pos(a, d, prof)];
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            quad(beton, A[i], A[j], I[j], I[i], i ? gris : bas);
            quad(beton, I[i], I[j], F[j], F[i], i === 2 ? sombre : i ? creux : mousse);
          }
          quad(beton, F[0], F[1], F[2], F[3], vert, creux);
        }
    }

    /* ---------- 2. galerie paravalanche sur une ligne droite ---------- */
    {
      const lg = 48;
      let mieux = null;
      for (let s = 70; s < N - 70 - lg; s += 4) {
        let k = 0;
        for (let j = -8; j <= lg + 8; j += 4) k = Math.max(k, Math.abs(T.K[mod(s + j)]));
        if (k > 0.016) continue;
        for (const c of [1, -1]) {
          const m = s + lg / 2,
            p = at(m, c * (HW + 4)),
            q = at(m, -c * (HW + 4));
          if (!clear(p.x, p.y, HW + 3) || !clear(q.x, q.y, HW + 3)) continue;
          const n = solRel(m, -c * (HW + 9)) - solRel(m, c * (HW + 9)) - k * 200;
          if (!mieux || n > mieux[0]) mieux = [n, s, c];
        }
      }
      if (mieux) {
        const [, s0, c] = mieux,
          s1 = s0 + lg,
          am = -c,
          haut = 7.35,
          o0 = HW + 1.7;
        prendre(s0 - 5, s1 + 5, 0);
        (T.toits ||= {}).galerie = [s0 - 1, s1 + 1, haut]; // plafond, pour les caméras
        caissons(s0, s1, 2, 5, (s, v, e) => pt(s, am * (o0 + e), -0.8 + v * (haut + 0.8)), 0.22);
        const dalle = lin('#8b8e8a'),
          sous = lin('#777a78'),
          Oa = am * (o0 + 2.6),
          Ov = c * (HW + 2.9);
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [am * o0, haut],
          () => [c * (HW + 2.9), haut],
          sous,
          sous
        );
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [Oa, haut + 1.15],
          () => [Ov, haut + 0.65],
          dalle,
          dalle
        );
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [Ov, haut],
          () => [Ov, haut + 0.95],
          dalle,
          gris
        );
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [Ov, haut + 0.95],
          () => [Ov - c * 0.3, haut + 0.95],
          gris
        );
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [Ov - c * 0.3, haut + 0.95],
          () => [Ov - c * 0.3, haut + 0.6],
          gris
        );
        for (const s of [s0 - 0.6, s1 + 0.6]) {
          quad(beton, pt(s, Oa, -1.5), pt(s, am * o0, -1.5), pt(s, am * o0, haut), pt(s, Oa, haut), lin('#5c6b4a'), gris);
          quad(beton, pt(s, Oa, haut - 0.01), pt(s, Ov, haut - 0.01), pt(s, Ov, haut + 0.7), pt(s, Oa, haut + 1.15), gris);
        }
        bande(
          beton,
          s0 - 0.6,
          s1 + 0.6,
          3,
          () => [Oa, -1.5],
          () => [Oa, haut + 1.15],
          lin('#5c6b4a'),
          gris
        );
        // terre accumulée derrière et sur le toit
        bande(
          terre,
          s0 - 0.6,
          s1 + 0.6,
          3.52,
          s => [am * (HW + 11), Math.min(haut - 0.5, Math.max(-1.5, solRel(s, am * (HW + 11)) - 0.3))],
          () => [am * (HW + 3.6), haut + 1.02],
          lin('#6f8f5a'),
          lin('#7fa066')
        );
        bande(
          terre,
          s0,
          s1,
          3,
          () => [am * (HW + 3.7), haut + 1.5],
          s => [am * (HW - 0.5 - 1.6 * r()), haut + 0.98],
          lin('#7fa066'),
          lin('#7fa066')
        );
        for (const [s, e] of [
          [s0 - 0.62, -0.4],
          [s1 + 0.62, 0.4]
        ]) {
          // murs en aile, avec couronnement
          const X = HW + 11.6,
            y = Math.max(-1.2, solRel(s, am * X)),
            p = (d, o, y_) => pt(s + d, am * o, y_),
            cr = lin('#a9aca6');
          for (const d of [0, e])
            quad(
              beton,
              p(d, HW + 4.2, -1.6),
              p(d, X, Math.min(y, 0) - 1),
              p(d, X, y + 0.5),
              p(d, HW + 4.2, haut + 1.35),
              lin('#5c6b4a'),
              gris
            );
          quad(beton, p(0, HW + 4.2, haut + 1.35), p(0, X, y + 0.5), p(e, X, y + 0.5), p(e, HW + 4.2, haut + 1.35), cr);
          quad(beton, p(0, X, y - 2), p(e, X, y - 2), p(e, X, y + 0.5), p(0, X, y + 0.5), gris);
        }
        // portiques : poteau côté vallée, poutre, corbeaux, lampe, joints
        const z = -(HW + 1.95),
          cadre = [
            [
              [
                ext(
                  poly([
                    [-0.36, -2],
                    [0.36, -2],
                    [0.36, 6.2],
                    [0.36, haut + 0.02],
                    [-0.36, haut + 0.02]
                  ]),
                  0.82,
                  0.05
                ).translate(0, 0, z),
                box(1.1, 1.8, 1.4, 0, -1, z),
                box(0.6, 0.5, HW * 2 + 3.4, 0, haut - 0.22, 0)
              ],
              '#726c61',
              { rough: 0.95 }
            ],
            [
              ext(
                poly([
                  [0, 0],
                  [1.3, 0],
                  [0, -1.25]
                ]),
                0.6,
                0.03
              )
                .rotateY(PI / 2)
                .rotateY(PI)
                .translate(0, haut - 0.4, z + 0.35),
              '#726c61',
              { rough: 0.95 }
            ],
            [serie(4, i => box(0.74, 0.16, 0.86, 0, 0.5 + i * 0.34, z)), '#e8c12f', { em: 0.1 }],
            [serie(4, i => box(0.745, 0.16, 0.865, 0, 0.67 + i * 0.34, z)), NOIR],
            [
              [round(0.5, 0.12, 0.24, 0.95, haut - 0.06, z + 2.3, 0.02), round(0.5, 0.12, 0.24, 0.95, haut - 0.06, -z - 2.3, 0.02)],
              '#51585c',
              { metal: 0.5 }
            ],
            [[box(0.44, 0.05, 0.18, 0.95, haut - 0.13, z + 2.3), box(0.44, 0.05, 0.18, 0.95, haut - 0.13, -z - 2.3)], '#ffa03c', { em: 4 }],
            [
              [
                barre([-2, haut - 0.1, -z - 1.9], [2, haut - 0.1, -z - 1.9], 0.04),
                barre([-2, haut - 0.1, -z - 1.72], [2, haut - 0.1, -z - 1.72], 0.025)
              ],
              '#5d666b',
              { metal: 0.5 }
            ],
            [boule(0.4, 0.1, 0.35, 0.1, 0.02, z + 0.3, 8), '#3c5426', { rough: 1 }]
          ];
        for (let s = s0; s <= s1; s += 4) {
          const a = at(s);
          L.portiques.push({ ...a, h: c > 0 ? a.h : a.h + PI });
          if (s < s1) taches.push(at(s + 1, 0));
        }
        L.cadre = fondre(cadre);
        for (const [s, f] of [
          [s0 - 0.62, 1],
          [s1 + 0.62, -1]
        ]) {
          const a = at(s < s0 ? s0 - 1 : s1 + 1);
          image(pose(a.x, a.z + haut + 0.42, -a.y, a.h - (f * PI) / 2).multiply(pose(0, 0, 0.45)), 5.2, 0.72, 'galerie', 0.8);
        }
        for (let s = s0; s < s1; s += 6) {
          const a = at(s, am * (HW + 7));
          occupy(a.x, a.y, 4.5);
        }
        for (let s = s0 + 3; s < s1; s += 4) {
          const p = pt(s, am * (o0 - 0.01), 1.1);
          L.drain.push({ x: p[0], y: -p[2], z: p[1] + 0.3, h: versRoute(at(s), am) });
        }
        ctx.S.galerie = [s0, s1];
      }
    }

    /* ---------- 3. passerelle rouge en arc au-dessus de la route ---------- */
    {
      let mieux = null;
      for (let s = 50; s < N - 40; s += 5) {
        if (!dispo(s - 60, s + 60, 0) || Math.abs(curve(s)) > 0.02) continue;
        let ok = 1;
        for (const c of [1, -1])
          for (const d of [-5, 5]) {
            const p = at(s + d, c * (HW + 6));
            if (!clear(p.x, p.y, HW + 4)) ok = 0;
          }
        if (!ok) continue;
        const n = Math.abs(s - N * 0.62) + Math.abs(solRel(s, HW + 6) + solRel(s, -HW - 6)) * 40;
        if (!mieux || n < mieux[0]) mieux = [n, s];
      }
      if (mieux) {
        const s = mieux[1],
          a = at(s),
          D = HW + 2.3,
          R = [],
          arc = z => 7.35 + 1.25 * (1 - (z / (D + 1)) ** 2),
          rg = { rough: 0.45, em: 0.06 };
        (T.toits ||= {}).passerelle = [s - 2, s + 2, 7];
        prendre(s - 8, s + 8, 0);
        for (const x of [-1.15, 1.15])
          R.push([
            poutre(t => {
              const z = (t * 2 - 1) * (D + 1);
              return [x, arc(z) - 0.28, z, 0.13, 0.24];
            }, 20),
            ROUGE,
            rg
          ]);
        const n = 46;
        for (let i = 0; i < n; i++) {
          const z = (((i + 0.5) / n) * 2 - 1) * (D + 1);
          R.push([box(2.5, 0.08, ((D + 1) * 2) / n - 0.03, 0, arc(z), z), i % 3 ? '#7a5030' : '#6b452a', { rough: 0.75 }]);
          if (i % 5 === 2) R.push([box(2.3, 0.2, 0.14, 0, arc(z) - 0.3, z), BOIS_F]);
        }
        for (const x of [-1.15, 1.15]) {
          for (const [h, e] of [
            [0.95, 0.07],
            [0.6, 0.045],
            [0.3, 0.045]
          ])
            R.push([
              poutre(t => {
                const z = (t * 2 - 1) * (D + 1);
                return [x, arc(z) + h, z, e, e];
              }, 20),
              ROUGE,
              rg
            ]);
          for (let i = 0; i <= 10; i++) {
            const z = (i / 5 - 1) * (D + 1),
              y = arc(z),
              gros = i % 5 === 0;
            R.push([cone(gros ? 0.11 : 0.06, gros ? 0.12 : 0.06, gros ? 1.35 : 1, x, y + (gros ? 0.64 : 0.5), z, 12), ROUGE, rg]);
            if (gros)
              R.push([
                tour(
                  [
                    [0.12, 0],
                    [0.15, 0.04],
                    [0.09, 0.1],
                    [0.13, 0.2],
                    [0.1, 0.3],
                    [0.01, 0.42]
                  ],
                  14
                ).translate(x, y + 1.3, z),
                '#c79a3e',
                { metal: 0.8, rough: 0.3 }
              ]);
            if (i % 2) L.chochin.push({ ...point(a, x * 1.12, z), z: a.z + arc(z) + 0.78 });
          }
        }
        // culées en pierre et escaliers parallèles à la route
        for (const c of [1, -1]) {
          const z = c * (D + 1.7);
          R.push([box(3.2, 9.4, 2.4, 0, 2.6, z), '#5e615b', { rough: 1 }], [box(3.5, 0.22, 2.7, 0, 7.32, z), '#a3a59d', { rough: 1 }]);
          for (let y = -0.9; y < 7.1; y += 0.5)
            for (const [ax, az, m, ry] of [
              [0, -1.2 * c, 4, 0],
              [1.6, 0, 3, PI / 2],
              [-1.6, 0, 3, PI / 2],
              [0, 1.2 * c, 4, 0]
            ])
              for (let i = 0; i < m; i++) {
                const u = (i - (m - 1) / 2) * 0.82,
                  p = point(a, ax + (ry ? 0 : u), z + az + (ry ? u : 0));
                caillou(p.x, p.y, a.z + y, 0.84 + r() * 0.1, 0.52, a.h);
              }
          let n = 34;
          for (let k = 0; k < 4; k++) {
            const p = point(a, 1.75 + n * 0.27, z + c * 0.2);
            n = Math.max(26, Math.min(46, Math.ceil((7.2 - Math.min(0.6, ground(p.x, p.y) - a.z)) / 0.215)));
          }
          const zs = 7.3 - n * 0.215;
          R.push([box(1.6, 3, 2.3, 1.75 + n * 0.27 + 0.3, zs - 1.55, z + c * 0.2), PIERRE, { rough: 1 }]);
          for (let i = 0; i < n; i++) {
            const y = 7.3 - (i + 1) * 0.215,
              x = 1.75 + i * 0.27;
            if (i < n) R.push([box(0.34, 0.1, 1.7, x, y, z + c * 0.2), '#6b452a', { rough: 0.8 }]);
          }
          for (const w of [-0.85, 0.85]) {
            R.push(
              [barre([1.6, 7.1, z + c * 0.2 + w], [1.6 + n * 0.27, 7.1 - n * 0.215, z + c * 0.2 + w], 0.1, 8), ROUGE, rg],
              [barre([1.6, 8.3, z + c * 0.2 + w], [1.6 + n * 0.27, 8.3 - n * 0.215, z + c * 0.2 + w], 0.05, 8), ROUGE, rg]
            );
            for (let i = 1; i < 6; i++) {
              const x = 1.6 + (i * n * 0.27) / 5.3,
                y = 7.1 - (i * n * 0.215) / 5.3;
              R.push([cone(0.045, 0.045, 1.2, x, y + 0.6, z + c * 0.2 + w, 8), ROUGE, rg]);
              if (i % 2) R.push([cone(0.1, 0.12, y - zs + 2, x, (y + zs) / 2 - 1, z + c * 0.2 + w, 10), ROUGE, rg]);
            }
          }
          const b = point(a, 0, z),
            e = point(a, 6, z);
          occupy(b.x, b.y, 3);
          occupy(e.x, e.y, 4);
        }
        batir({ x: a.x, y: a.y, z: a.z, h: a.h }, R, { nom: 'passerelle' });
      }
    }
    function point(a, x, z) {
      const c = Math.cos(a.h),
        s = Math.sin(a.h);
      return { x: a.x + c * x + s * z, y: a.y + s * x - c * z, z: a.z, h: a.h };
    }

    /* ---------- 4. aire de repos et maison de thé ---------- */
    const plat = (q, base = 0) => Math.abs(q.z - q.zr - base) * 3 + (q.hi - q.lo) * 0.4,
      loin = (s, t) => Math.abs(((((s - t) % N) + N * 1.5) % N) - N / 2) * 0.004;
    const barriere = (q, x0, z0, x1, z1) => {
      const l = Math.hypot(x1 - x0, z1 - z0),
        n = Math.ceil(l / 1.8),
        R = [];
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n,
          z = z0 + ((z1 - z0) * i) / n;
        R.push([cone(0.06, 0.07, 1.15, x, 0.55, z, 8), BOIS, { rough: 1 }]);
      }
      for (const y of [0.45, 0.92]) R.push([barre([x0, y, z0], [x1, y, z1], 0.045, 7), '#6b4a30', { rough: 1 }]);
      return R;
    };
    {
      const q = chercher(34, 14, (q, s) => plat(q) + loin(s, 40) * 5) || chercher(34, 14, plat, { courbe: 0.035 });
      if (Decor.souffle()) yield; if (q) {
        const R = terrasse(q, { sol: '#5d6066' }),
          x = -10.6,
          z = -2.6,
          lt = 10,
          pt_ = 5.4;
        R.push(...barriere(q, 16.6, -6.6, -4.5, -6.6), ...barriere(q, 16.6, -6.6, 16.6, 5));
        // maison : plancher, poteaux, murs de torchis, panneaux éclairés, toit et auvent
        R.push(
          [box(lt + 1.6, 0.42, pt_ + 1.8, x, 0.21, z), BOIS_F],
          [serie(16, i => box(0.62, 0.05, 1.1, x - 5.3 + i * 0.705, 0.45, z + pt_ / 2 + 0.4)), '#7d5535', { em: 0.06 }],
          [box(lt, 2.7, pt_, x, 1.75, z - 0.02), '#cdb78f', { rough: 1, em: 0.05 }],
          [serie(6, i => deux(s => box(0.18, 2.8, 0.18, x + (i / 5 - 0.5) * lt, 1.8, z + (s * pt_) / 2))), BOIS_F],
          [[box(lt + 0.2, 0.2, 0.22, x, 2.95, z + pt_ / 2), box(lt + 0.2, 0.12, 0.2, x, 0.5, z + pt_ / 2)], BOIS_F]
        );
        for (const i of [0, 1, 3, 4]) R.push(...shoji(x + (i - 2) * 2, 1.62, z + pt_ / 2 + 0.03, 1.8, 2, 4, 5, i === 1 ? 1.05 : 0.85));
        R.push(
          [box(1.8, 2.1, 0.1, x, 1.6, z + pt_ / 2 + 0.02), '#ff9f4a', { em: 0.75 }],
          [[box(1.5, 0.5, 0.3, x, 0.75, z + pt_ / 2 - 0.05)], BOIS]
        );
        for (const [zz, w] of [
          [-1.2, 1.6],
          [1.2, 1.6]
        ])
          R.push(
            [box(0.03, 1.3, w, x + lt / 2 + 0.02, 1.9, z + zz), '#ffc67d', { em: 0.8 }],
            [
              [
                ...serie(4, i => box(0.07, 1.3, 0.04, x + lt / 2 + 0.03, 1.9, z + zz + (i / 3 - 0.5) * w)),
                ...serie(4, i => box(0.07, 0.04, w, x + lt / 2 + 0.03, 1.9 + (i / 3 - 0.5) * 1.3, z + zz))
              ],
              BOIS_F
            ]
          );
        R.push(...toit({ x, z, y: 3.25, L: lt + 2, W: pt_ + 2.8, H: 2.1, releve: 0.28 }));
        if (Decor.souffle()) yield; for (const s of [1, -1])
          R.push(
            [
              nappe(
                (u, v) => {
                  const zz = (u - 0.5) * pt_,
                    t = Math.abs(u - 0.5) * 2;
                  return [x + (s * lt) / 2, 3 + v * (0.35 + 1.75 * (1 - t) ** 1.2), z + zz];
                },
                12,
                1
              ),
              '#cdb78f',
              { em: 0.04 }
            ],
            [box(0.12, 1.7, 0.16, x + s * (lt / 2 + 0.03), 3.8, z), BOIS_F]
          );
        // auvent sur poteaux, rideau, bancs à tissu rouge et ombrelle
        const za = z + pt_ / 2;
        R.push(
          [nappe((u, v) => [x + (u - 0.5) * 5, 2.98 - v * 0.5, za + 0.1 + v * 1.7], 1, 4), '#2b3138'],
          [
            serie(17, i =>
              nappe(
                (u, v) => [x + (i / 16 - 0.5) * 4.9 + Math.cos(u * PI) * 0.06, 3 - v * 0.5 + Math.sin(u * PI) * 0.07, za + 0.1 + v * 1.7],
                4,
                1
              )
            ),
            '#343b43',
            { rough: 0.5 }
          ],
          [deux(s => cone(0.07, 0.08, 2.5, x + s * 2.3, 1.25, za + 1.6, 10)), BOIS]
        );
        for (let i = 0; i < 4; i++) {
          const xx = x + (i - 1.5) * 0.48;
          R.push([box(0.45, 0.8, 0.015, xx, 2.4, za + 0.3), '#1d3a63', { em: 0.25, wind: 0.02 }]);
          if (i % 3) affiche(q, xx, 2.42, za + 0.335, 0, 0.4, 0.5, 'noren', 0.8);
        }
        R.push([box(2.6, 0.56, 0.08, x, 3.0, za + 1.95), BOIS_F], [cone(0.055, 0.055, 2.6, -4, 1.3, 2.6, 8), BOIS]);
        affiche(q, x, 3.0, za + 2, 0, 2.5, 0.5, 'the', 1.2);
        for (const xx of [-13.8, -7.4]) {
          R.push(
            [box(1.9, 0.07, 0.85, xx, 0.44, 2.1), '#c8301a', { em: 0.18, rough: 1 }],
            [deux(s => box(0.1, 0.42, 0.7, xx + s * 0.75, 0.21, 2.1)), BOIS],
            [box(0.4, 0.025, 0.28, xx + 0.3, 0.49, 2.1), NOIR],
            [
              deux(s =>
                tour(
                  [
                    [0.02, 0],
                    [0.035, 0.01],
                    [0.045, 0.07],
                    [0.04, 0.07]
                  ],
                  10
                ).translate(xx + 0.3 + s * 0.09, 0.505, 2.1)
              ),
              '#dfe6d4',
              { em: 0.1 }
            ]
          );
        }
        R.push(
          [
            nappe(
              (u, v) => {
                const a = u * 2 * PI,
                  R0 = 1.5 * v;
                return [-15.4 + Math.cos(a) * R0, 2.75 - 0.55 * v ** 1.6, 2.1 + Math.sin(a) * R0];
              },
              24,
              5
            ),
            '#d2321f',
            { em: 0.2 }
          ],
          [
            serie(12, i => {
              const a = (i / 12) * 2 * PI;
              return barre([-15.4, 2.7, 2.1], [-15.4 + Math.cos(a) * 1.5, 2.18, 2.1 + Math.sin(a) * 1.5], 0.012, 4);
            }),
            BOIS_F
          ],
          [cone(0.03, 0.04, 2.9, -15.4, 1.45, 2.1, 8), BOIS_F],
          [cone(0.25, 0.3, 0.2, -15.4, 0.1, 2.1, 12), PIERRE]
        );
        for (let i = 0; i < 8; i++)
          sur(q, L.chochin, x + (i - 3.5) * 1.4, za + (Math.abs(i - 3.5) < 2 ? 1.72 : 1.0), Math.abs(i - 3.5) < 2 ? 2.38 : 3.1);
        // distributeurs, cabine téléphonique, plan, bancs, poubelles, voitures
        ['#d8232a', '#f2f4f6', '#1d5fc4', '#e9b21d', '#12805a'].forEach((c, i) => {
          sur(q, L.distributeur, -3.4 + i * 1.16, -5.9, 0, 0, { c: lin(c) });
          affiche(q, -3.4 + i * 1.16, 1.885, -5.9 + 0.385, 0, 0.98, 0.1, 'boisson', 1.4);
        });
        R.push(
          [
            [box(6.4, 0.1, 1.7, -1.05, 2.4, -5.9), ...deux(s => cone(0.05, 0.05, 2.4, -1.05 + s * 3.05, 1.2, -5.2, 8))],
            '#4c555c',
            { metal: 0.4 }
          ],
          [box(6, 0.05, 0.12, -1.05, 2.33, -5.3), '#eaf6ff', { em: 3 }]
        );
        const xc = 4.6,
          zc = -5.6;
        R.push(
          [
            [
              ...deux(s => deux(f => box(0.06, 2.2, 0.06, xc + s * 0.44, 1.1, zc + f * 0.44))),
              box(0.98, 0.14, 0.98, xc, 2.27, zc),
              box(0.98, 0.1, 0.98, xc, 0.05, zc)
            ],
            '#1f7a55',
            { rough: 0.4, em: 0.12 }
          ],
          [box(0.8, 0.03, 0.8, xc, 2.18, zc), '#eafff4', { em: 2 }],
          [
            [...deux(s => box(0.015, 0.5, 0.86, xc + s * 0.45, 1.7, zc)), box(0.86, 0.5, 0.015, xc, 1.7, zc - 0.45)],
            '#9fc4c0',
            { em: 0.35, rough: 0.1 }
          ],
          [round(0.32, 0.42, 0.2, xc, 1.25, zc - 0.28, 0.03), '#3fae5a', { em: 0.5 }],
          [
            tuyau(
              [
                [xc - 0.1, 1.35, zc - 0.16],
                [xc - 0.16, 1.0, zc - 0.05],
                [xc + 0.05, 1.05, zc - 0.16]
              ],
              0.015,
              5,
              10
            ),
            '#111'
          ]
        );
        affiche(q, xc, 2.27, zc + 0.5, 0, 0.9, 0.13, 'tel', 1.4);
        R.push(
          [[...deux(s => box(0.12, 2.4, 0.12, 8.4 + s * 1.15, 1.2, -5.9)), box(2.7, 0.1, 0.5, 8.4, 2.45, -5.85)], BOIS],
          [box(2.2, 1.45, 0.08, 8.4, 1.45, -5.9), '#38261a'],
          [box(1.9, 0.05, 0.08, 8.4, 2.36, -5.7), '#fff0cf', { em: 2.5 }]
        );
        affiche(q, 8.4, 1.45, -5.85, 0, 2.05, 1.36, 'plan', 0.85);
        for (const xx of [11.4, 14]) sur(q, L.banc, xx, -5.6, 0);
        R.push([
          serie(3, i => [
            tour(
              [
                [0.2, 0],
                [0.23, 0.7],
                [0.24, 0.72],
                [0.2, 0.78],
                [0.1, 0.86],
                [0, 0.87]
              ],
              14
            )
              .translate(2.9, 0, -5.9 + i * 0.0)
              .translate(0, 0, i * 0.56)
          ]),
          '#3d6f8a',
          { rough: 0.5, em: 0.05 }
        ]);
        const pt2 = [
          ['#e8eaec', 0],
          ['#1b1d24', 1],
          ['#c22a1c', 0],
          ['#e9e6da', 2],
          ['#28508c', 1]
        ];
        pt2.forEach(([c, k], i) => {
          sur(q, L.autos[k], 0.4 + i * 3.2, 1.4 + (i % 2) * 0.15, 0, i % 3 ? PI / 2 + 0.04 : -PI / 2, { c: lin(c) });
        });
        R.push(
          [serie(6, i => box(0.1, 0.012, 5, -1.2 + i * 3.2, 0.012, 1.4)), '#d8dadb', { em: 0.1 }],
          [serie(5, i => round(1.7, 0.13, 0.18, 0.4 + i * 3.2, 0.07, -1.5, 0.03)), '#a9aba6', { rough: 1 }]
        );
        for (const [xx, zz] of [
          [-4.6, 5.9],
          [-16.2, 5.8]
        ])
          sur(q, L.lanterne, xx, zz, 0, 0.3);
        for (const [xx, zz] of [
          [-2.5, 6.2],
          [9, 6.2]
        ])
          sur(q, L.lampe, xx, zz, 0, PI);
        halo(q, -1, -4, 4.5, '#cfe4ff', 0.3);
        halo(q, 8.4, -4.5, 3.5);
        halo(q, x, 1.8, 6.5, '#ff9c42', 0.5);
        halo(q, -2.5, 3.6, 6.5, '#ff9c42', 0.5);
        halo(q, 9, 3.6, 6.5, '#ff9c42', 0.5);
        halo(q, 4.6, -4.6, 2.2, '#8effc8', 0.3);
        arbre(q, -16.2, -6.3, 'erable', 1);
        arbre(q, -5, -6.2, 'pin', 0.7);
        arbre(q, 15.9, 5.8, 'sakura', 0.8);
        for (const [xx, zz, h, k] of [
          [-9, 4, 2, 'debout'],
          [-2, -4.2, PI / 2 + PI, 'debout'],
          [0.4, -4.4, 1.2, 'debout'],
          [3.3, 4.6, -0.4, 'passant'],
          [6.8, 4.7, PI, 'debout'],
          [8.2, -4.7, PI / 2, 'debout']
        ])
          S.people.push({ ...q.sur(xx, zz, 0, h), kind: k });
        batir(q, R, { nom: 'aire' });
      }
    }

    /* ---------- 5. station-service rétro ---------- */
    {
      const q = chercher(22, 12.5, (q, s) => plat(q) + loin(s, N * 0.42)) || chercher(22, 12.5, plat, { courbe: 0.035 });
      if (q) {
        const R = terrasse(q, { sol: '#74777b' }),
          blanc_ = { rough: 0.4, em: 0.14 },
          B = '#ece7da';
        // auvent en ailes arrondies, sous-face éclairée, tubes lumineux
        R.push(
          [
            ext(
              poly([
                [-5.6, 0],
                [-5.3, -0.22],
                [5.3, -0.22],
                [5.6, 0],
                [5.6, 0.22],
                [5.3, 0.44],
                [-5.3, 0.44],
                [-5.6, 0.22]
              ]),
              6.4,
              0.06
            ).translate(0, 4.75, 1.6),
            B,
            blanc_
          ],
          [box(11.3, 0.16, 6.46, 0, 4.86, 1.6), ROUGE, { em: 0.5 }],
          [
            [
              box(10.9, 0.045, 0.05, 0, 5.12, 4.84),
              box(10.9, 0.045, 0.05, 0, 4.62, 4.84),
              ...deux(s => box(0.05, 0.045, 6.2, s * 5.68, 5.12, 1.6))
            ],
            '#ff4a3a',
            { em: 3.2 }
          ],
          [serie(6, i => box(1.3, 0.04, 0.34, ((i % 3) - 1) * 3.4, 4.455, i < 3 ? 0.2 : 3)), '#f3fbff', { em: 2.6 }],
          [deux(s => cone(0.16, 0.2, 4.6, s * 3.4, 2.3, 1.6, 20)), B, blanc_],
          [deux(s => [cone(0.205, 0.21, 0.5, s * 3.4, 0.5, 1.6, 20)]), ROUGE, { em: 0.2 }]
        );
        affiche(q, 0, 4.86, 4.86, 0, 4.2, 0.72, 'huile', 1.3);
        // îlot et pompes à tête ronde
        R.push(
          [round(8.2, 0.18, 1.3, 0, 0.09, 1.6, 0.05), '#b9bbb6', { rough: 1 }],
          [deux(s => [round(0.35, 0.19, 1.32, s * 4, 0.095, 1.6, 0.05)]), '#e8c12f', { em: 0.1 }]
        );
        for (const xx of [-1.5, 1.5])
          R.push(
            [
              ext(
                poly([
                  [-0.36, 0.18],
                  [0.36, 0.18],
                  [0.34, 1.5],
                  [0.2, 1.72],
                  [-0.2, 1.72],
                  [-0.34, 1.5]
                ]),
                0.5,
                0.05
              ).translate(xx, 0, 1.6),
              xx < 0 ? ROUGE : '#1f5fa8',
              { rough: 0.3, em: 0.18 }
            ],
            [deux(s => box(0.5, 0.32, 0.02, xx, 1.32, 1.6 + s * 0.255)), '#fff6dc', { em: 1.1 }],
            [deux(s => serie(3, i => box(0.1, 0.13, 0.02, xx - 0.14 + i * 0.14, 1.34, 1.6 + s * 0.27))), '#17130f'],
            [cone(0.06, 0.1, 0.1, xx, 1.77, 1.6, 12), '#c9ced2', { metal: 0.9, rough: 0.2 }],
            [new THREE.CylinderGeometry(0.28, 0.28, 0.16, 24).rotateX(PI / 2).translate(xx, 2.08, 1.6), '#fff2d2', { em: 1.7 }],
            [
              deux(s => new THREE.TorusGeometry(0.28, 0.025, 8, 24).translate(xx, 2.08, 1.6 + s * 0.08)),
              '#c9ced2',
              { metal: 0.9, rough: 0.2 }
            ],
            [
              deux(s =>
                tuyau(
                  [
                    [xx + 0.36, 1.3, 1.6 + s * 0.12],
                    [xx + 0.62, 0.9, 1.6 + s * 0.2],
                    [xx + 0.56, 0.35, 1.6 + s * 0.24],
                    [xx + 0.42, 0.8, 1.6 + s * 0.28]
                  ],
                  0.022,
                  7,
                  18
                )
              ),
              '#111'
            ],
            [deux(s => box(0.08, 0.2, 0.07, xx + 0.4, 0.86, 1.6 + s * 0.28)), '#c9ced2', { metal: 0.8, rough: 0.3 }],
            [box(0.74, 0.06, 0.54, xx, 0.5, 1.6), '#f2efe6', { em: 0.1 }]
          );
        // boutique : vitrine éclairée, étagères, atelier avec rideau et pneu
        R.push(
          [box(10, 3.1, 4, -0.5, 1.55, -4), B, { rough: 0.6, em: 0.1 }],
          [box(10.4, 0.3, 4.5, -0.5, 3.2, -3.9), B, blanc_],
          [box(10.42, 0.1, 4.52, -0.5, 3.12, -3.9), ROUGE, { em: 0.5 }],
          [box(5.2, 1.75, 0.06, -2.6, 1.55, -1.99), '#ffe9bd', { em: 0.9 }],
          [
            [
              ...serie(5, i => box(0.07, 1.8, 0.1, -5.2 + i * 1.3, 1.55, -1.95)),
              box(5.3, 0.08, 0.12, -2.6, 2.45, -1.95),
              box(5.3, 0.08, 0.12, -2.6, 0.66, -1.95)
            ],
            '#c9ced2',
            { metal: 0.7, rough: 0.3 }
          ],
          [box(1.06, 2.2, 0.06, 0.6, 1.12, -1.97), '#bfe3ef', { em: 0.55 }],
          [box(0.04, 0.5, 0.06, 0.98, 1.15, -1.92), '#c9ced2', { metal: 0.9 }],
          [box(2.9, 2.5, 0.05, 2.8, 1.27, -1.98), '#59646b', { metal: 0.3 }],
          [
            serie(12, i => new THREE.CylinderGeometry(0.1, 0.1, 2.86, 8).rotateZ(PI / 2).translate(2.8, 0.2 + i * 0.21, -1.98)),
            '#8d979c',
            { metal: 0.4, rough: 0.5 }
          ]
        );
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 15; i++)
            R.push([
              i % 3
                ? cone(0.06, 0.06, 0.22, -4.95 + i * 0.335, 0.84 + j * 0.55, -1.93, 8)
                : box(0.16, 0.24, 0.08, -4.95 + i * 0.335, 0.85 + j * 0.55, -1.93),
              ['#e23b2e', '#2f7fe0', '#36a852', '#f2b51d', '#ffffff'][(i * 2 + j) % 5],
              { em: 0.4 }
            ]);
        R.push([box(4.4, 0.62, 0.12, -2.6, 3.72, -1.9), '#c9ced2', { metal: 0.5 }]);
        affiche(q, -2.6, 3.72, -1.83, 0, 4.3, 0.56, 'huile', 1.1);
        // totem, fûts, pneus, seau, gonfleur, pick-up
        R.push(
          [cone(0.13, 0.16, 7.4, 9.4, 3.7, 4.4, 16), '#c9ced2', { metal: 0.6, rough: 0.35 }],
          [cone(0.5, 0.6, 0.4, 9.4, 0.2, 4.4, 16), BETON],
          [
            ext(
              (() => {
                const f = new THREE.Shape();
                f.absarc(0, 0, 1.15, 0, 7);
                return f;
              })(),
              0.3,
              0.05
            ).translate(9.4, 7.6, 4.4),
            ROUGE,
            { em: 0.45 }
          ],
          [deux(s => new THREE.TorusGeometry(1.08, 0.045, 8, 40).translate(9.4, 7.6, 4.4 + s * 0.17)), '#ffb35a', { em: 3 }],
          [round(1.5, 1.8, 0.36, 9.4, 5.1, 4.4, 0.03), '#eceae2', { em: 0.2 }]
        );
        for (const s of [1, -1]) {
          affiche(q, 9.4, 7.6, 4.4 + s * 0.17, s > 0 ? 0 : PI, 1.85, 0.46, 'huile', 1.3);
          affiche(q, 9.4, 5.1, 4.4 + s * 0.2, s > 0 ? 0 : PI, 1.36, 1.64, 'prix', 1.1);
        }
        for (const [xx, zz, c] of [
          [5.6, -2.7, '#1f5fa8'],
          [6.3, -3.1, ROUGE],
          [5.9, -3.9, '#d9a21a']
        ])
          R.push([
            [
              cone(0.29, 0.29, 0.88, xx, 0.44, zz, 18),
              ...serie(4, i => new THREE.TorusGeometry(0.295, 0.02, 6, 18).rotateX(PI / 2).translate(xx, 0.02 + i * 0.28, zz))
            ],
            c,
            { rough: 0.45, metal: 0.3 }
          ]);
        for (const [xx, zz, n] of [
          [7.6, -4.2, 4],
          [8.35, -3.7, 3],
          [-7, -3, 3]
        ])
          R.push([
            serie(n, i =>
              new THREE.TorusGeometry(0.26, 0.11, 9, 20).rotateX(PI / 2).translate(xx + Math.sin(i * 5) * 0.03, 0.11 + i * 0.21, zz)
            ),
            '#121316',
            { rough: 0.95 }
          ]);
        sur(q, L.autos[2], -8, 2.2, 0, -PI / 2 + 0.1, { c: lin('#d9dcd4') });
        sur(q, L.autos[1], 0.6, 3.6, 0, 0, { c: lin('#7a1f2b') });
        sur(q, L.distributeur, -6.6, -4.2, 0, 0, { c: lin('#d8232a') });
        affiche(q, -6.6, 1.885, -3.815, 0, 0.98, 0.1, 'boisson', 1.4);
        R.push(...barriere(q, 10.6, -5.9, 5.2, -5.9), ...barriere(q, 10.6, -5.9, 10.6, 3));
        S.people.push({ ...q.sur(2.5, 2.5, 0, 0.5), kind: 'debout', c: lin('#c8301a') }, { ...q.sur(-4, -0.6, 0, 2), kind: 'passant' });
        for (const xx of [-3, 3]) halo(q, xx, 1.8, 6.2, '#e8f2ff', 0.5);
        halo(q, -2.6, -0.6, 3.6, '#ffd9a0', 0.4);
        halo(q, 9.4, 4.4, 3, '#ff6a4a', 0.3);
        batir(q, R, { nom: 'station' });
      }
    }

    /* ---------- 6. sanctuaire et son escalier ---------- */
    {
      const L0 = [];
      for (const c of [1, -1])
        for (let s = 0; s < N; s += 7) {
          if (!dispo(s - 8, s + 8, c) || Math.abs(curve(s)) > 0.03) continue;
          let q,
            H = 3.2;
          for (let k = 0; k < 5; k++) {
            q = place(s, c, HW + 3.2 + H * 1.55, 13, 11);
            q.z = Math.max(q.z, q.zr + 3);
            H = q.z - q.zr;
          }
          if (H > 8.5) continue;
          q.H = H;
          q.z = q.zr + H;
          L0.push([Math.abs(H - 4.8) * 2 + loin(s, N * 0.22) * 2 + (q.z - q.lo) * 0.3, q]);
        }
      if (Decor.souffle()) yield; L0.sort((a, b) => a[0] - b[0]);
      const q = (L0.find(([, q]) =>
        q.bord.every(([x, z]) => {
          const p = q.sur(x, z);
          return clear(p.x, p.y, HW + 2) && libre(p.x, p.y, 1);
        })
      ) || [])[1];
      if (q) {
        L.vue = [q.s - 9, q.s + 9]; // pas de câbles devant l'escalier
        const R = terrasse(q, { sol: '#9a9b90' }),
          n = Math.ceil(q.H / 0.19),
          marche = q.H / n,
          giron = (q.av - HW - 2.4) / n,
          z0 = 5.5;
        for (let i = 0; i < n; i++)
          R.push([
            box(3, marche + 0.5, giron + 0.06, 0, -marche * (i + 0.5) - 0.3, z0 + giron * (i + 0.5)),
            i % 4 ? '#8c8e86' : '#7c8078',
            { rough: 1 }
          ]);
        const bout = z0 + giron * n;
        for (const s of [1, -1]) {
          R.push(
            [poutre(t => [s * 1.75, -q.H * t - 0.75, z0 + (bout - z0) * t, 0.25, 1], 1), '#7b7e76', { rough: 1 }],
            [poutre(t => [s * 1.75, -q.H * t + 0.3, z0 + (bout - z0) * t, 0.3, 0.08], 1), '#a3a59d', { rough: 1 }]
          );
          for (const t of [0.02, 0.34, 0.67, 0.98]) {
            sur(q, L.lanterne, s * 2.45, z0 + (bout - z0) * t, -q.H * t - 0.2, 0, { s: 0.85 });
            R.push([box(0.75, 3.4, 0.75, s * 2.45, -q.H * t - 1.85, z0 + (bout - z0) * t), '#6a6d65', { rough: 1 }]);
          }
        }
        for (let i = 0; i < 5; i++) {
          const t = 0.08 + i * 0.2,
            y = -q.H * t;
          for (const e of torii(1.5, 3, 0.42, false)) R.push([e[0], e[1], e[2], pose(0, y - 0.1, z0 + (bout - z0) * t, PI / 2)]);
        } // cinq petits portiques
        // pavillon : plancher sur pilotis, galerie, murs, portes à claire-voie, toit
        const z = -1.8;
        R.push(
          [serie(4, i => serie(3, j => cone(0.11, 0.13, 0.8, -2.7 + i * 1.8, 0.4, z - 1.7 + j * 1.7, 10))), BOIS],
          [box(6.6, 0.14, 4.6, 0, 0.86, z), '#7d5535', { em: 0.05 }],
          [box(4.6, 2.3, 3, 0, 2.05, z - 0.3), '#e8dcc2', { em: 0.1, rough: 1 }],
          [serie(4, i => deux(s => cone(0.1, 0.1, 2.6, -2.3 + i * 1.533, 2.1, z - 0.3 + s * 1.5, 12))), ROUGE, { em: 0.1, rough: 0.5 }],
          [[box(5, 0.18, 0.2, 0, 3.15, z + 1.2), box(5, 0.14, 0.18, 0, 1.05, z + 1.2)], ROUGE, { em: 0.1 }],
          ...shoji(-1.53, 2.05, z + 1.24, 1.3, 1.95, 5, 7, 0.8),
          ...shoji(1.53, 2.05, z + 1.24, 1.3, 1.95, 5, 7, 0.8),
          [box(1.4, 2, 0.05, 0, 2.08, z + 1.22), '#ff9a3c', { em: 0.65 }],
          [[box(0.7, 0.5, 0.3, 0, 1.4, z + 1.25)], '#c79a3e', { metal: 0.8, rough: 0.3, em: 0.3 }],
          [
            cone(0.2, 0.2, 0.03, 0, 0, 0, 24)
              .rotateX(PI / 2)
              .translate(0, 2.2, z + 1.28),
            '#ffe9b0',
            { em: 0.9 }
          ]
        );
        for (const s of [1, -1])
          R.push([
            [
              box(0.09, 0.07, 4.6, s * 3.25, 1.55, z),
              box(0.07, 0.05, 4.6, s * 3.25, 1.25, z),
              ...serie(5, i => box(0.09, 0.75, 0.09, s * 3.25, 1.25, z - 2.25 + i * 1.12)),
              box(2, 0.07, 0.09, s * 2.25, 1.55, z + 2.26),
              ...serie(2, i => cone(0.06, 0.06, 0.95, s * (1.35 + i * 1.8), 1.3, z + 2.26, 8))
            ],
            ROUGE,
            { em: 0.1, rough: 0.5 }
          ]);
        R.push([serie(5, i => box(1.9, 0.17, 0.32, 0, 0.78 - i * 0.17, z + 2.45 + i * 0.3)), '#7d5535', { em: 0.05 }]);
        R.push(...toit({ z, y: 3.35, L: 7.4, W: 6.6, H: 2.3, releve: 0.5, pas: 0.26, col: '#2c423c', bout: '#5b7a6c' }));
        for (const s of [1, -1]) {
          R.push(
            [
              nappe(
                (u, v) => {
                  const t = Math.abs(u - 0.5) * 2;
                  return [s * 2.45, 3.1 + v * (0.4 + 1.8 * (1 - t) ** 1.3), z + (u - 0.5) * 4.4];
                },
                12,
                1
              ),
              '#e8dcc2',
              { em: 0.06 }
            ],
            [deux(f => barre([s * 3.3, 5.3, z - f * 0.35], [s * 3.3, 6.9, z + f * 0.75], 0.075, 6)), '#8a5a34']
          );
        }
        R.push(
          [serie(5, i => new THREE.CylinderGeometry(0.13, 0.13, 0.9, 12).rotateX(PI / 2).translate(-2 + i, 6.1, z)), '#8a5a34'],
          [
            serie(5, i =>
              deux(s => new THREE.CylinderGeometry(0.135, 0.135, 0.06, 12).rotateX(PI / 2).translate(-2 + i, 6.1, z + s * 0.44))
            ),
            '#c79a3e',
            { metal: 0.8, rough: 0.3 }
          ]
        );
        // corde, grelot, tronc à offrandes, chiens gardiens stylisés, ablutions, plaquettes de voeux
        const mc = pose(0, 0, z + 1.85, PI / 2);
        for (const e of [
          ...corde(
            t => [0, 3.05 - 0.18 * Math.sin(t * PI), (t - 0.5) * 3.4],
            t => 0.05 + 0.12 * Math.sin(t * PI),
            11,
            80
          ),
          ...serie(4, i => papier(0, 2.8, (i - 1.5) * 0.8, 0.5))
        ])
          R.push([e[0], e[1], e[2], mc]);
        R.push(
          [boule(0.14, 0.14, 0.14, 0, 2.7, z + 1.75, 14), '#d2a94e', { metal: 0.9, rough: 0.25, em: 0.2 }],
          ...corde(
            t => [0, 0, t * 1.5],
            () => 0.045,
            7,
            30
          ).map(e => [e[0].rotateX(PI / 2).translate(0, 2.65, z + 1.75), '#e8e2d2', { em: 0.2 }]),
          [
            [round(1.2, 0.5, 0.55, 0, 0.25, 2.4, 0.03), ...serie(8, i => box(0.05, 0.05, 0.5, -0.5 + i * 0.143, 0.52, 2.4))],
            BOIS,
            { em: 0.05 }
          ]
        );
        for (const s of [1, -1])
          R.push(
            [
              [round(0.9, 0.9, 1.1, s * 2.6, 0.45, 3.6, 0.05), round(1.05, 0.14, 1.25, s * 2.6, 0.95, 3.6, 0.03)],
              '#85877f',
              { rough: 1, em: 0.05 }
            ],
            [
              [
                boule(0.2, 0.34, 0.26, s * 2.6, 1.34, 3.45),
                boule(0.15, 0.26, 0.15, s * 2.6, 1.55, 3.62),
                boule(0.14, 0.14, 0.16, s * 2.6, 1.92, 3.7),
                cone(0.025, 0.085, 0.24, 0, 0, 0, 10)
                  .rotateX(PI / 2)
                  .translate(s * 2.6, 1.89, 3.92),
                ...deux(f => cone(0.004, 0.055, 0.2, s * 2.6 + f * 0.08, 2.1, 3.66, 7)),
                ...deux(f => cone(0.045, 0.055, 0.62, s * 2.6 + f * 0.09, 1.3, 3.74, 8)),
                tuyau(
                  [
                    [s * 2.6, 1.1, 3.25],
                    [s * 2.6, 1.3, 3.02],
                    [s * 2.6, 1.75, 3.05],
                    [s * 2.6, 2.05, 3.2]
                  ],
                  0.085,
                  8,
                  14
                )
              ],
              '#a3a49b',
              { rough: 1, em: 0.06 }
            ],
            [
              nappe(
                (u, v) => {
                  const a = (u - 0.5) * 3.6 + PI / 2,
                    k = 0.13 + v * 0.09;
                  return [s * 2.6 + Math.cos(a) * k, 1.78 - v * 0.3, 3.63 + Math.sin(a) * k * 1.15];
                },
                12,
                2
              ),
              ROUGE,
              { em: 0.15 }
            ]
          );
        R.push(
          [box(1.6, 0.7, 0.9, -5, 0.35, 2.4), PIERRE, { rough: 1 }],
          [box(1.35, 0.02, 0.65, -5, 0.71, 2.4), '#23475a', { rough: 0.05, em: 0.1 }],
          [deux(s => deux(f => box(0.12, 2.4, 0.12, -5 + s * 1, 1.2, 2.4 + f * 0.65))), BOIS],
          ...toit({ x: -5, z: 2.4, y: 2.4, L: 2.8, W: 2.2, H: 0.7, releve: 0.15, pas: 0.32 }),
          [barre([-5.7, 0.8, 2.4], [-4.3, 0.8, 2.55], 0.025, 6), '#a88a4c']
        );
        R.push(
          [
            [
              ...deux(s => box(0.1, 1.9, 0.1, 5 + s * 1.2, 0.95, 1.5)),
              box(2.9, 0.1, 0.5, 5, 1.95, 1.5),
              box(2.4, 0.05, 0.05, 5, 1.5, 1.5),
              box(2.4, 0.05, 0.05, 5, 1.1, 1.5)
            ],
            BOIS
          ],
          [
            serie(20, i => box(0.17, 0.13, 0.02, 4 + (i % 10) * 0.22, 1.4 - (i > 9 ? 0.4 : 0) - (i % 3) * 0.03, 1.55)),
            '#c79a62',
            { em: 0.15, wind: 0.004 }
          ]
        );
        for (const [xx, zz] of [
          [-5.6, 4.7],
          [5.6, 4.7],
          [-3.8, 0.8],
          [3.8, 0.8]
        ])
          sur(q, L.lanterne, xx, zz, 0, 0);
        for (const xx of [-2.6, 2.6]) sur(q, L.chochin, xx, z + 2.4, 3.25, 0, { s: 1.4 });
        arbre(q, -5.7, -4.6, 'pin', 0.9);
        arbre(q, 5.6, -4.3, 'erable', 1.1);
        arbre(q, 5.5, 4.2, 'sakura', 0.7);
        S.people.push({ ...q.sur(0.4, 4, 0, PI / 2), kind: 'debout' }, { ...q.sur(-4.6, 3.9, 0, PI / 2), kind: 'debout' });
        halo(q, 0, 1.8, 5.5, '#ffa552', 0.5);
        batir(q, R, { nom: 'sanctuaire' });
        if (Decor.souffle()) yield; for (let i = 1; i < 4; i++) {
          const p = q.sur(0, 5.5 + (i * (bout - z0)) / 4);
          occupy(p.x, p.y, 3.4);
        }
      }
    }

    /* ---------- 7. petites places : sommet, jizo, bûcherons, chantier ---------- */
    {
      let hi = 0;
      if (T.Z) for (let i = 0; i < N; i++) if (T.Z[i] > T.Z[hi]) hi = i;
      const q = chercher(10, 5.5, (q, s) => plat(q) + loin(s, hi + 24) * 8, { courbe: 0.04 });
      if (q) {
        const R = terrasse(q, { sol: '#8d8f86' }),
          roc = nappe(
            (u, v) => {
              const a = u * 2 * PI,
                f = 1 + 0.13 * Math.sin(a * 3 + v * 4) + 0.08 * Math.sin(a * 5 - v * 9),
                h = v * 3.3,
                w = Math.sqrt(Math.max(0, 1 - v ** 5));
              return [Math.cos(a) * 0.85 * f * w, h, Math.max(-0.4, Math.min(0.3, Math.sin(a) * 0.5 * f * w))];
            },
            26,
            16
          );
        R.push(
          [roc.translate(-2.4, 0.4, -0.6), '#6c706a', { rough: 1, em: 0.05 }],
          [[round(2.6, 0.5, 1.6, -2.4, 0.25, -0.6, 0.05)], '#83867e', { rough: 1 }],
          [[boule(0.5, 0.12, 0.3, -2.9, 0.52, -0.1, 10), boule(0.3, 0.1, 0.4, -1.7, 0.52, -0.4, 10)], '#3c5426', { rough: 1 }]
        );
        affiche(q, -2.4, 2.1, -0.285, 0, 0.85, 2.15, 'stele', 0.75);
        R.push([box(2.4, 0.05, 0.5, 2, 0.85, -1.9), BOIS], [deux(s => box(0.1, 0.85, 0.4, 2 + s, 0.42, -1.9)), BOIS]);
        sur(q, L.banc, 2, -1, 0);
        sur(q, L.lanterne, -4.2, 1.6, 0);
        sur(q, L.lanterne, -0.5, 1.6, 0);
        R.push(
          [[cone(0.08, 0.1, 1.1, 4, 0.55, 0.9, 10), box(0.6, 0.4, 0.4, 4, 1.2, 0.9)], '#59646b', { metal: 0.4 }],
          [
            deux(s => new THREE.CylinderGeometry(0.09, 0.11, 0.4, 14).rotateX(PI / 2).translate(4 + s * 0.14, 1.3, 0.9)),
            '#2f7fa8',
            { metal: 0.3 }
          ],
          ...barriere(q, -4.8, -2.5, 4.8, -2.5)
        );
        for (const x of [-4.4, 4.4]) {
          R.push(
            [cone(0.025, 0.03, 4, x, 2, 2.2, 8), '#d8dadb'],
            [nappe((u, v) => [x + 0.03 + u * 0.75, 3.9 - v * 2.2, 2.2], 1, 4), ROUGE, { em: 0.1, wind: 0.06 }]
          );
          affiche(q, x + 0.4, 2.8, 2.24, 0, 0.7, 2.1, 'fanion', 0.7);
        }
        batir(q, R, { nom: 'sommet' });
      }
      const j = chercher(7.4, 3.6, (q, s) => plat(q) + loin(s, N * 0.8), { courbe: 0.04 });
      if (j) {
        const R = terrasse(j, { sol: '#8d8f86' });
        for (let i = 0; i < 6; i++) sur(j, L.jizo, -2.2 + i * 0.88, -0.5, 0, r() * 0.2 - 0.1, { s: 0.95 + r() * 0.2 });
        R.push(
          [[...deux(s => deux(f => box(0.12, 2.1, 0.12, s * 2.9, 1.05, -0.5 + f * 0.7)))], BOIS],
          ...toit({ z: -0.5, y: 2.1, L: 7, W: 2.6, H: 0.85, releve: 0.2 }),
          [box(5.4, 0.04, 0.08, 0, 2.02, -0.2), '#ffd9a0', { em: 1.6 }],
          [serie(6, i => cone(0.03, 0.04, 0.12, -2.2 + i * 0.88, 0.06, 0.2, 8)), '#e8e2d2', { em: 0.3 }],
          [serie(6, i => boule(0.02, 0.04, 0.02, -2.2 + i * 0.88, 0.17, 0.2, 6)), '#ffb04a', { em: 4 }]
        );
        if (Decor.souffle()) yield; sur(j, L.lanterne, -3.2, 1.1, 0);
        sur(j, L.lanterne, 3.2, 1.1, 0);
        batir(j, R, { nom: 'jizo' });
      }
      const b = chercher(13, 5, (q, s) => plat(q) + loin(s, N * 0.33), { courbe: 0.04 });
      if (Decor.souffle()) yield; if (b) {
        const R = terrasse(b, { sol: '#6f6552' }),
          buche = (x, y, z, R0, lg) => {
            R.push([
              new THREE.CylinderGeometry(R0, R0 * 1.03, lg, 12, 1, true).rotateX(PI / 2).translate(x, y, z),
              r() < 0.5 ? '#5b4431' : '#4d3a2b',
              { rough: 1 }
            ]);
            for (const s of [1, -1])
              for (const [k, c] of [
                [1, '#c39a66'],
                [0.66, '#a87e4d'],
                [0.3, '#c9a472']
              ])
                R.push([
                  new THREE.CircleGeometry(R0 * k, 12)
                    .translate(x, y, lg / 2 + (1 - k) * 0.012)
                    .rotateY(s > 0 ? 0 : PI)
                    .translate(s > 0 ? 0 : 2 * x, 0, s > 0 ? 0 : 2 * z),
                  c,
                  { em: 0.05, rough: 1 }
                ]);
          };
        for (let k = 0; k < 5; k++)
          for (let i = 0; i < 7 - k; i++) buche(-3.4 + (i - (6 - k) / 2) * 0.62, 0.33 + k * 0.53, -0.6, 0.3 - r() * 0.03, 3);
        R.push([deux(s => cone(0.08, 0.08, 2.6, -3.4 + s * 2.3, 1.2, 0.5, 8)), BOIS]);
        // charrette : plateau, ridelles, grandes roues à rayons, brancards
        R.push(
          [serie(6, i => box(2.6, 0.06, 0.23, 3, 0.95, -0.6 + i * 0.25)), '#7a5535', { rough: 1 }],
          [
            deux(s => [
              box(2.6, 0.08, 0.08, 3, 1.4, s * 0.7),
              ...serie(5, i => box(0.06, 0.5, 0.06, 1.8 + i * 0.6, 1.2, s * 0.7)),
              barre([4.2, 0.9, s * 0.55], [6, 0.35, s * 0.45], 0.045, 7)
            ]),
            BOIS,
            { rough: 1 }
          ]
        );
        for (const s of [1, -1])
          R.push(
            [new THREE.TorusGeometry(0.72, 0.055, 8, 32).translate(2.7, 0.78, s * 0.92), '#4a3424', { rough: 1 }],
            [new THREE.TorusGeometry(0.785, 0.018, 5, 32).translate(2.7, 0.78, s * 0.92), '#5d666b', { metal: 0.6 }],
            [
              serie(12, i =>
                box(0.05, 0.66, 0.05, 0, 0.36, 0)
                  .rotateZ((i * PI) / 6)
                  .translate(2.7, 0.78, s * 0.92)
              ),
              '#6b4a30',
              { rough: 1 }
            ],
            [new THREE.CylinderGeometry(0.12, 0.12, 0.22, 12).rotateX(PI / 2).translate(2.7, 0.78, s * 0.92), '#4a3424']
          );
        R.push([
          serie(7, i => boule(0.32, 0.26, 0.3, 2 + i * 0.33, 1.15 + (i % 2) * 0.14, (((i * 7) % 3) - 1) * 0.33, 9)),
          '#b8954e',
          { rough: 1, em: 0.04 }
        ]);
        sur(b, L.lanterne, 0.4, 1.6, 0);
        batir(b, R, { nom: 'bucherons' });
      }
      const w = chercher(17, 5, (q, s) => plat(q) + loin(s, N * 0.55), { courbe: 0.05, recul: 2.2 });
      if (w) {
        const R = terrasse(w, { sol: '#6b6456', lisse: true }),
          J = '#eab01e',
          jm = { rough: 0.4, em: 0.1 };
        for (let i = 0; i < 9; i++) sur(w, L.cone, -7.8 + i * 1.95, 2.1, 0.1);
        for (const x of [-5.5, -2.8, -0.1, 2.6]) {
          R.push(
            [
              [
                deux(s => [
                  barre([x + s * 0.8, 0.08, 1.1], [x + s * 0.8, 1.05, 1.45], 0.022),
                  barre([x + s * 0.8, 0.08, 1.8], [x + s * 0.8, 1.05, 1.45], 0.022)
                ])
              ].flat(),
              '#d8dadb',
              { metal: 0.5 }
            ],
            [
              serie(8, i =>
                ext(
                  poly([
                    [0, 0],
                    [0.12, 0],
                    [0.26, 0.26],
                    [0.14, 0.26]
                  ]),
                  0.03,
                  0
                ).translate(x - 0.98 + i * 0.245, 0.76, 1.45)
              ),
              J,
              { em: 0.4 }
            ],
            [box(1.95, 0.26, 0.02, x, 0.89, 1.45), NOIR]
          );
          for (const s of [1, -1]) L.feux.push({ ...w.sur(x + s * 0.8, 1.45, 1.14), k: ((x * 3) | 0) % 2 });
        }
        // mini-pelle : chenilles, tourelle, cabine, bras articulé, godet
        const X = 5.2,
          Z = -0.7;
        for (const s of [1, -1]) {
          R.push(
            [
              ext(
                poly(
                  serie(20, i => {
                    const a = (i / 20) * 2 * PI;
                    return [[X + Math.cos(a) * 0.24 + Math.sign(Math.cos(a)) * 0.68, 0.27 + Math.sin(a) * 0.25]];
                  })
                ),
                0.3,
                0.02
              ).translate(0, 0, Z + s * 0.6),
              '#17181b',
              { rough: 0.9 }
            ],
            [
              serie(4, i =>
                new THREE.CylinderGeometry(0.13, 0.13, 0.34, 12).rotateX(PI / 2).translate(X - 0.6 + i * 0.4, 0.25, Z + s * 0.6)
              ),
              '#60666a',
              { metal: 0.5 }
            ],
            [serie(12, i => box(0.05, 0.03, 0.32, X - 0.82 + i * 0.15, 0.53, Z + s * 0.6)), '#2a2c30']
          );
        }
        R.push(
          [
            [
              cone(0.45, 0.5, 0.2, X, 0.58, Z, 18),
              round(1.7, 0.55, 1.35, X + 0.15, 0.95, Z, 0.06),
              round(0.5, 0.75, 1.3, X + 0.8, 1.15, Z, 0.08)
            ],
            J,
            jm
          ],
          [
            [
              ...deux(s => deux(f => box(0.06, 1.35, 0.06, X - 0.15 + f * 0.45, 1.85, Z + 0.25 + s * 0.38))),
              round(1.15, 0.1, 0.95, X - 0.15, 2.55, Z + 0.25, 0.03)
            ],
            '#24262a'
          ],
          [
            [
              box(0.9, 0.9, 0.02, X - 0.15, 1.95, Z + 0.63),
              box(0.9, 0.9, 0.02, X - 0.15, 1.95, Z - 0.13),
              box(0.02, 0.9, 0.74, X - 0.6, 1.95, Z + 0.25)
            ],
            '#22343c',
            { rough: 0.08, em: 0.12 }
          ],
          [poutre(t => [X - 0.75 - t * 1.6, 1.05 + Math.sin(t * 2.2) * 1.55, Z - 0.35 + t * 0.001, 0.13, 0.17], 10).map(g => g), J, jm]
        );
        R.push(
          [barre([X - 2.3, 2.3, Z - 0.35], [X - 3, 0.85, Z - 0.35], 0.12, 8), J, jm],
          [barre([X - 1, 1.3, Z - 0.35], [X - 1.9, 2.1, Z - 0.35], 0.05, 8), '#d4d9dd', { metal: 0.9, rough: 0.2 }],
          [
            ext(
              poly([
                [0, 0],
                [0.5, 0.1],
                [0.42, -0.45],
                [0.05, -0.6],
                [-0.12, -0.3]
              ]),
              0.55,
              0.03
            ).translate(X - 3.1, 0.8, Z - 0.35),
            '#3c4046',
            { metal: 0.4 }
          ],
          [box(0.3, 0.1, 0.12, X - 0.6, 2.62, Z + 0.25), '#ffa53a', { em: 3 }]
        );
        const tas = (x, z, R0, h, c) =>
          R.push([
            nappe(
              (u, v) => {
                const a = u * 2 * PI,
                  f = 1 + 0.12 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 7);
                return [
                  x + Math.cos(a) * R0 * v * f,
                  h * (1 - v) ** 1.25 * (1 + 0.08 * Math.sin(a * 5 + v * 9)),
                  z + Math.sin(a) * R0 * v * f * 0.8
                ];
              },
              26,
              8
            ),
            c,
            { rough: 1 }
          ]);
        tas(-5.6, -0.7, 1.7, 1.15, '#8b7a57');
        tas(-2.2, -0.9, 1.3, 0.8, '#73756f');
        for (let i = 0; i < 10; i++) {
          const p = w.sur(-2.2 + (r() - 0.5) * 2.6, -0.9 + (r() - 0.5) * 1.8, 0.06);
          caillou(p.x, p.y, p.z, 0.24 + r() * 0.2, 0.22 + r() * 0.16, r() * 6);
        }
        R.push(
          [[deux(s => cone(0.03, 0.03, 2.2, 0.4 + s * 0.7, 1.1, -1.4, 8))].flat(), '#8b939c', { metal: 0.6 }],
          [box(1.9, 1, 0.05, 0.4, 1.8, -1.36), '#e6e6e0']
        );
        affiche(w, 0.4, 1.8, -1.325, 0, 1.82, 0.92, 'chantier', 0.8);
        R.push(
          [
            [
              cone(0.05, 0.05, 3.6, 7.8, 1.8, -1.4, 10),
              ...serie(3, i => barre([7.8, 0.5, -1.4], [7.8 + Math.cos(i * 2.1) * 0.7, 0, -1.4 + Math.sin(i * 2.1) * 0.7], 0.025))
            ],
            '#d8b21e',
            { metal: 0.3 }
          ],
          [boule(0.38, 0.5, 0.38, 7.8, 3.9, -1.4, 18), '#fff3d8', { em: 2.2 }]
        );
        S.people.push(
          { ...w.sur(-0.6, 0.4, 0, -PI / 2), kind: 'commissaire' },
          { ...w.sur(2.3, -0.2, 0, 0.6), kind: 'debout', c: lin('#f0701a') }
        );
        halo(w, 5.6, 0, 5, '#fff0cf', 0.5);
        batir(w, R, { nom: 'chantier' });
      }
    }

    /* ---------- 8. cascade, bassin et ponceau à parapets de pierre ---------- */
    {
      let m = null;
      for (const c of [1, -1])
        for (let s = 30; s < N - 20; s += 5) {
          if (!dispo(s - 9, s + 9, 0) || Math.abs(curve(s)) > 0.03) continue;
          const p = at(s, c * (HW + 16));
          if (!clear(p.x, p.y, HW + 4) || !libre(p.x, p.y, 4)) continue;
          const n = Math.min(6, solRel(s, c * (HW + 15))) - loin(s, N * 0.9);
          if (n > 1.8 && (!m || n > m[0])) m = [n, s, c];
        }
      if (m) {
        const [, s, c] = m,
          a = at(s, c * (HW + 2)),
          R = [],
          E0 = { rough: 0.06, em: 0.12 },
          q = { x: a.x, y: a.y, z: a.z, h: versRoute(a, c) },
          P = (x, z) => point(q, x, z),
          haut = (x, z) => {
            const p = P(x, z);
            return ground(p.x, p.y) - q.z;
          };
        prendre(s - 7, s + 7, 0);
        const fil = t => -2.6 - t * 12,
          yf = t => Math.max(0.0, haut(0, fil(t)) + 0.22 + 0.25 * Math.sin(t * 16)),
          larg = t => 0.9 - 0.25 * t;
        // nappe d'eau bosselée, filets d'écume, brume au pied
        const cx = v => Math.sin(v * 9) * 0.3,
          eau = (u, v) => yf(v) + 0.07 * Math.sin(u * 17 + v * 6) + 0.05 * Math.sin(v * 70 + u * 5) - 0.16 * (u * 2 - 1) ** 2;
        R.push([nappe((u, v) => [(u - 0.5) * 2 * larg(v) + cx(v), eau(u, v), fil(v)], 16, 60), '#274a58', { ...E0, em: 0.1, wind: 0.01 }]);
        for (let i = 0; i < 20; i++) {
          const u0 = 0.06 + r() * 0.88,
            l = 0.008 + r() * 0.022,
            v0 = r() * 0.5,
            v1 = v0 + 0.2 + r() * 0.5;
          R.push([
            nappe(
              (a, b) => {
                const v = Math.min(1, v0 + (v1 - v0) * b),
                  u = u0 + (a - 0.5) * l * 2 * Math.sin(b * PI) + 0.02 * Math.sin(b * 11 + i);
                return [(u - 0.5) * 2 * larg(v) + cx(v), eau(u, v) + 0.035, fil(v)];
              },
              1,
              18
            ),
            '#a9bfc9',
            { em: 0.07, wind: 0.02 }
          ]);
        }
        R.push(
          [
            serie(16, i => boule(0.16 + r() * 0.16, 0.05 + r() * 0.06, 0.12 + r() * 0.12, (r() - 0.5) * 1.7, 0.12, -2.35 + r() * 0.5, 8)),
            '#b9cbd2',
            { em: 0.08 }
          ],
          [box(4.4, 0.05, 2.6, 0, 0.1, -1.3), '#2b5568', { ...E0 }],
          [
            [
              box(4.9, 1.6, 0.35, 0, -0.35, 0.1),
              box(4.9, 1.5, 0.35, 0, -0.4, -2.7),
              ...deux(e => box(0.35, 1.6, 3.1, e * 2.3, -0.35, -1.3))
            ],
            '#7b7e76',
            { rough: 1 }
          ]
        );
        for (let i = 0; i < 46; i++) {
          const t = r(),
            e = i % 2 ? 1 : -1,
            x = e * (1.15 + r() * 0.9) + Math.sin(t * 9) * 0.3,
            z = fil(t),
            p = P(x, z);
          L.rocher.push({
            x: p.x,
            y: p.y,
            z: Math.max(q.z - 0.2, ground(p.x, p.y)) + 0.1,
            s: 0.8 + r() * 1.1,
            sy: 0.7 + r() * 1,
            h: r() * 6,
            c: tons[i % 6]
          });
        }
        for (const e of [1, -1]) {
          // parapets des deux côtés de la route
          const b = at(s, e * (HW + 1.55));
          for (let i = -6; i <= 6; i++) {
            const p = at(s + i * 0.95, e * (HW + 1.55));
            for (let k = 0; k < 3; k++) if (k < 2 || i % 2) caillou(p.x, p.y, p.z - 0.45 + k * 0.5, 0.96, 0.56, p.h);
          }
          R.push([
            box(12.6, 0.16, 0.7, 0, 0.92, 0),
            '#a3a59d',
            { rough: 1 },
            pose(q.x, q.z, -q.y, q.h)
              .invert()
              .multiply(pose(b.x, b.z, -b.y, b.h))
          ]);
          for (const i of [-6, 6]) {
            const p = at(s + i, e * (HW + 1.55));
            L.lanterne.push({ ...p, z: b.z + 0.98, s: 0.6 });
            caillou(p.x, p.y, p.z + 0.5, 1.1, 0.9, p.h);
          }
        }
        for (let t = 0; t < 1; t += 0.3) {
          const p = P(0, fil(t));
          occupy(p.x, p.y, 3);
        }
        batir(q, R, { nom: 'cascade' });
      }
    }

    /* ---------- 9. murs de soutènement et talus à trame de béton ---------- */
    {
      const pas = 2,
        n = Math.floor(N / pas);
      for (const c of [1, -1]) {
        // hauteur et largeur de talus possibles, tous les 2 m ; 0 = pas de mur
        if (Decor.souffle()) yield; const H = new Float32Array(n),
          O = new Float32Array(n),
          ok = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const s = i * pas;
          if (pris[rang(c)][mod(s)] || T.K[mod(s)] * c > 0.035) continue;
          const p = at(s, c * (HW + 10));
          if (!clear(p.x, p.y, HW + 6)) continue;
          let h = Math.min(3.1, Math.max(0, solRel(s, c * (HW + 12))));
          if (h < 1.5) continue;
          let o = 0;
          for (let k = HW + 5; k < HW + 15; k += 0.5)
            if (solRel(s, c * k) > h + 0.25) {
              o = k;
              break;
            }
          if (!o) {
            h = Math.min(h, solRel(s, c * (HW + 14.5)) - 0.1);
            o = HW + 14.5;
          }
          if (h > 1.3) {
            H[i] = h;
            O[i] = o;
            ok[i] = 1;
          }
        }
        // on ne garde que les tronçons d'au moins 16 m, aux bouts abaissés
        for (let i = 0; i < n; i++)
          if (ok[i]) {
            let j = i;
            while (j < n && ok[j]) j++;
            if (j - i < 8) for (let k = i; k < j; k++) ok[k] = 0;
            else monter(c, i, j - 1, H, O);
            i = j;
          }
      }
      function monter(c, i0, i1, H0, O0) {
        const lisser = A => {
            let B = Array.from(A.slice(i0, i1 + 1));
            for (let k = 0; k < 4; k++) B = B.map((v, i) => ((B[i - 1] ?? v) + 2 * v + (B[i + 1] ?? v)) / 4);
            return B;
          },
          H = lisser(H0),
          O = lisser(O0),
          der = i1 - i0,
          val = (A, s) => {
            const u = Math.max(0, Math.min(der, s / pas - i0)),
              i = Math.min(der - 1, u | 0);
            return A[i] + (A[i + 1] - A[i]) * (u - i);
          };
        const h = s => val(H, s) * Math.min(1, 0.45 + Math.min(s / pas - i0, i1 - s / pas) / 3),
          s0 = i0 * pas,
          s1 = i1 * pas,
          pied = HW + 2.1,
          fr = 0.22,
          tete = s => pied + h(s) * fr;
        caissons(s0, s1, pas, 3, (s, v, e) => pt(s, c * (pied + (h(s) + 0.8) * v * fr - 0.17 + e), -0.8 + v * (h(s) + 0.8)), 0.2);
        bande(
          beton,
          s0,
          s1,
          pas,
          s => [c * (tete(s) - 0.3), h(s) - 0.05],
          s => [c * (tete(s) - 0.3), h(s) + 0.16],
          gris
        );
        bande(
          beton,
          s0,
          s1,
          pas,
          s => [c * (tete(s) - 0.3), h(s) + 0.16],
          s => [c * (tete(s) + 0.4), h(s) + 0.16],
          gris,
          lin('#8a9080')
        );
        for (const s of [s0, s1])
          quad(
            beton,
            pt(s, c * pied, -0.8),
            pt(s, c * (HW + 6), -0.8),
            pt(s, c * (HW + 6), Math.max(-0.6, solRel(s, c * (HW + 6)))),
            pt(s, c * tete(s), h(s) + 0.16),
            lin('#5c6b4a'),
            gris
          );
        // talus herbeux, tendu entre la tête du mur et le premier relief touché, puis trame de poutres posée dessus
        const pentes = [],
          bouts = [];
        for (let i = i0; i <= i1; i++) {
          const s = i * pas,
            o0 = tete(s) + 0.3;
          let m = 0.12,
            ob = o0 + 3;
          for (let o = o0 + 2.5; o < Math.min(O0[i] + 4, HW + 17); o += 0.7) {
            const p = (solRel(s, c * o) - h(s) - 0.1) / (o - o0);
            if (p >= m) {
              m = p;
              ob = o;
            }
          }
          pentes.push(Math.min(1.1, m));
          bouts.push(ob);
        }
        const doux = (A, n) => {
            let B = A;
            for (let k = 0; k < n; k++) B = B.map((v, i) => ((B[i - 1] ?? v) + 2 * v + (B[i + 1] ?? v)) / 4);
            return B;
          },
          PE = doux(pentes, 5),
          BO = doux(bouts, 5),
          vert = lin('#8fae74');
        const dos = (s, v, e) => {
          const o0 = tete(s) + 0.3,
            o = o0 + (val(BO, s) + 0.5 - o0) * v;
          return pt(s, c * o, h(s) + 0.14 + (o - o0) * val(PE, s) + e);
        };
        // raccords en pente douce vers le terrain : à l'arrière et aux deux bouts
        const rel = p => {
            const g = ground(p[0], -p[2]) - 0.25;
            return [p[0], Math.min(g, p[1] - 0.1), p[2]];
          },
          pose_ = (s, v, dq, so) => {
            const o0 = tete(s) + 0.3,
              o = o0 + (val(BO, s) + 0.5 - o0) * v + dq;
            return rel(pt(s + so, c * o, 0));
          };
        for (let s = s0; s < s1; s += pas)
          quad(terre, dos(s, 1, 0), dos(s + pas, 1, 0), pose_(s + pas, 1, 2.5, 0), pose_(s, 1, 2.5, 0), vert);
        for (const [s, e] of [
          [s0, -1],
          [s1, 1]
        ]) {
          const place_ = dispo(e < 0 ? s - 10 : s + 1, e < 0 ? s - 1 : s + 10, c),
            lg = v => e * (place_ ? 2.5 + 7 * v : 2 + 4 * v);
          for (let k = 0; k < 4; k++) {
            const v = k / 4,
              w = v + 0.25,
              A = dos(s, v, 0),
              B = dos(s, w, 0),
              F = pose_(s, w, 0, lg(w)),
              D = pose_(s, v, 0, lg(v)),
              mi = (p, q) => [(p[0] + q[0]) / 2, p[1] * 0.42 + q[1] * 0.58, (p[2] + q[2]) / 2],
              G = mi(A, D),
              J = mi(B, F);
            quad(terre, A, B, J, G, vert);
            quad(terre, G, J, F, D, vert);
          }
          quad(terre, dos(s, 1, 0), pose_(s, 1, 0, lg(1)), pose_(s, 1, 2.5, 0), pose_(s, 1, 2.5, 0), vert);
        }
        for (let s = s0; s < s1; s += pas)
          for (let k = 0; k < 4; k++)
            quad(terre, dos(s, k / 4, 0), dos(s + pas, k / 4, 0), dos(s + pas, (k + 1) / 4, 0), dos(s, (k + 1) / 4, 0), vert);
        const cx = lin('#a2a5a0'),
          cote = lin('#70746e'),
          traverse = (A, B) => {
            quad(beton, A(0, 1), A(1, 1), B(1, 1), B(0, 1), cx);
            quad(beton, A(0, 0), A(1, 0), A(1, 1), A(0, 1), cote, cx);
            quad(beton, B(0, 0), B(1, 0), B(1, 1), B(0, 1), cote, cx);
          };
        for (let s = s0 + pas; s < s1; s += pas)
          for (let k = 0; k < 4; k++)
            traverse(
              (t, e) => dos(s - 0.13, (k + t) / 4, e * 0.2 - 0.03),
              (t, e) => dos(s + 0.13, (k + t) / 4, e * 0.2 - 0.03)
            );
        for (let s = s0; s < s1; s += pas)
          for (const v of [0.28, 0.6, 0.93])
            traverse(
              (t, e) => dos(s + t * pas, v - 0.018, e * 0.2 - 0.03),
              (t, e) => dos(s + t * pas, v + 0.018, e * 0.2 - 0.03)
            );
        // ancrages, barbacanes, mousse, grillage et ses poteaux
        for (let s = s0 + pas; s < s1; s += pas) {
          const a = at(s),
            cap = versRoute(a, c),
            po = (v, e, y = 0) => {
              const p = pt(s, c * (pied + (h(s) + 0.8) * v * fr - 0.17 - e), -0.8 + v * (h(s) + 0.8) + y);
              return { x: p[0], y: -p[2], z: p[1], h: cap };
            };
          if ((s / pas) % 2 === 0) L.ancrage.push(po(0.667, 0.0));
          else L.drain.push({ ...po(0.38, 0), s: 0.8 + r() * 0.5 });
          if ((s / pas) % 3 === 0) {
            const p = pt(s, c * (tete(s) + 0.1), h(s) + 0.1);
            divers.push([cone(0.035, 0.04, 1.7, p[0], p[1] + 0.8, p[2], 8), '#8b979c', { metal: 0.6, rough: 0.45 }]);
          }
          if (s % 6 === 0) {
            const p = at(s, c * (HW + 8));
            occupy(p.x, p.y, 4.2);
          }
        }
        for (let s = s0; s < s1; s += pas) {
          const p = pt(s, c * (tete(s) + 0.1), h(s) + 0.14),
            q = pt(s + pas, c * (tete(s + pas) + 0.1), h(s + pas) + 0.14),
            up = v => [v[0], v[1] + 1.45, v[2]],
            u = (s / pas) * 5;
          quad(grille, p, q, up(q), up(p), blanc, blanc, 1, [u, 0, u + 5, 3.6]);
          for (const y of [0.03, 0.75, 1.45])
            divers.push([barre([p[0], p[1] + y, p[2]], [q[0], q[1] + y, q[2]], 0.014, 4), '#9aa5aa', { metal: 0.6 }]);
        }
        prendre(s0, s1, c);
        if (s1 - s0 > 40) L.rochers = (L.rochers || []).concat([[s0 - 4, c]]);
      }
    }

    /* ---------- 10. lampadaires, miroirs, panneaux, bornes, belvédères ---------- */
    if (Decor.souffle()) yield; const dansGalerie = s => S.galerie && s > S.galerie[0] - 3 && s < S.galerie[1] + 3,
      lampes = [];
    {
      let last = -99;
      for (let i = 6; i < N - 14; i++) {
        const k = curve(i),
          v = Math.abs(k) > 0.04;
        if (!((v && i - last > 30) || i - last > 58) || dansGalerie(i) || couvert(i) || couvert(i + 3) || couvert(i - 3)) continue;
        last = i;
        const c = k > 0 ? -1 : 1,
          a = at(i, c * (HW + 1.25));
        lampes.push({ ...a, z: a.z - 0.15, h: versRoute(a, c) });
        taches.push({ ...at(i, c * (HW - 2)), fort: 1 });
      }
      L.lampe.push(...lampes);
    }
    const epingles = [];
    for (let i = 0; i < N; i++)
      if (Math.abs(curve(i)) > 0.05) {
        let j = i,
          m = i;
        while (j < N && Math.abs(curve(j)) > 0.035) {
          if (Math.abs(T.K[j]) > Math.abs(T.K[m])) m = j;
          j++;
        }
        if (j - i > 6) epingles.push([i, j, m, T.K[m] > 0 ? -1 : 1]);
        i = j + 10;
      }
    const panneau = (s, c, zone, l, h, o = {}) => {
      const a = at(s, c * (HW + (o.off || 1.6))),
        m = pose(a.x, a.z, -a.y, a.h - PI / 2 + (o.ry || 0)),
        y = o.y || 2.3;
      divers.push(
        [cone(0.04, 0.04, y + 0.8 + h / 2, 0, (y + h / 2 - 0.8) / 2, -0.04, 10), '#b9c0c4', { metal: 0.7, rough: 0.4 }, m],
        [cone(0.16, 0.2, 0.4, 0, -0.12, -0.04, 12), BETON, { rough: 1 }, m],
        [cone(0.045, 0.045, 0.04, 0, y + h / 2, -0.04, 10), '#333', {}, m]
      );
      const dos = o.rond
        ? new THREE.CylinderGeometry(l / 2, l / 2, 0.025, 28).rotateX(PI / 2)
        : o.los
          ? round(l * 0.69, l * 0.69, 0.025, 0, 0, 0, 0.008).rotateZ(PI / 4)
          : round(l + 0.06, h + 0.06, 0.03, 0, 0, 0, 0.01);
      divers.push(
        [dos.translate(0, y, 0.008), '#9aa3a8', { metal: 0.6, rough: 0.5 }, m],
        [deux(s => box(l * 0.5, 0.04, 0.03, 0, y + s * h * 0.2, -0.02)), '#7b8488', { metal: 0.6 }, m]
      );
      image(m.clone().multiply(pose(0, y, 0.027)), l, h, zone, o.k || 0.55);
    };
    let foule = N > 2200 ? 70 : 40;
    for (const [i, j, m, c] of epingles) {
      if (dispo(m - 1, m + 1, c)) {
        const a = at(m, c * (HW + 1.5));
        L.miroir.push({ ...a, z: a.z - 0.1, h: versRoute(a, c) + (c > 0 ? -0.25 : 0.25) });
      }
      if (dispo(i - 30, i - 26, c)) panneau(i - 28, c, c < 0 ? 'gauche' : 'droite', 1.15, 1.15, { los: 1 });
      if (dispo(i - 44, i - 40, 1)) panneau(i - 42, 1, 'v40', 0.75, 0.75, { rond: 1 });
      // belvédère : trottoir nivelé derrière la glissière, garde-corps, lanternes et spectateurs
      const s0 = Math.max(i, m - 9),
        s1 = Math.min(j, m + 9);
      if (foule < 2 || !dispo(s0, s1, c)) continue;
      let ok = 1;
      for (let s = s0; s <= s1; s += 4) {
        const p = at(s, c * (HW + 4.6));
        if (!clear(p.x, p.y, HW + 3.4) || solRel(s, c * (HW + 5)) > 0.3) ok = 0;
      }
      if (!ok) continue;
      const o0 = HW + 2.1,
        o1 = HW + 5,
        dl = lin('#94968f'),
        Rb = [];
      bande(
        beton,
        s0,
        s1,
        1,
        () => [c * o0, 0.1],
        () => [c * o1, 0.1],
        dl,
        dl
      );
      bande(
        beton,
        s0,
        s1,
        1,
        () => [c * o0, -0.8],
        () => [c * o0, 0.1],
        lin('#5c6b4a'),
        gris
      );
      bande(
        beton,
        s0,
        s1,
        1,
        s => [c * o1, Math.min(-1, solRel(s, c * (o1 + 1)) - 0.6)],
        () => [c * o1, 0.1],
        lin('#5c6b4a'),
        gris
      );
      for (const s of [s0, s1])
        quad(beton, pt(s, c * o0, -1.6), pt(s, c * o1, -1.6), pt(s, c * o1, 0.1), pt(s, c * o0, 0.1), lin('#5c6b4a'), gris);
      for (let s = s0; s <= s1; s += 1.5) {
        const p = pt(s, c * (o1 - 0.15), 0.1);
        Rb.push([cone(0.04, 0.04, 1.1, p[0], p[1] + 0.55, p[2], 8), ROUGE, { rough: 0.5, em: 0.08 }]);
        if (s + 1.5 <= s1) {
          const q = pt(s + 1.5, c * (o1 - 0.15), 0.1);
          for (const y of [0.55, 1.08])
            Rb.push([barre([p[0], p[1] + y, p[2]], [q[0], q[1] + y, q[2]], 0.035, 7), ROUGE, { rough: 0.5, em: 0.08 }]);
        }
      }
      divers.push(...Rb);
      for (const s of [s0 + 1, s1 - 1]) {
        const p = at(s, c * (o1 - 0.7)),
          m4 = pose(p.x, p.z, -p.y, versRoute(p, c));
        divers.push(
          [cone(0.03, 0.04, 3.2, 0, 1.6, 0, 8), '#d8dadb', {}, m4],
          [nappe((u, v) => [0.03 + u * 0.7, 3.15 - v * 1.8, 0], 2, 4), ROUGE, { em: 0.1, wind: 0.05 }, m4]
        );
        image(m4.clone().multiply(pose(0.38, 2.3, 0.05)), 0.62, 1.6, 'fanion', 0.7);
      }
      (L.belvederes = L.belvederes || []).push([s0, s1, c]);
      const nb = Math.min(foule, 6 + Math.floor(r() * 3));
      for (let k = 0; k < nb; k++) {
        const s = s0 + 1.4 + ((k + r() * 0.6) / nb) * (s1 - s0 - 2.6),
          p = at(s, c * (o0 + 0.5 + r() * 1.5));
        S.people.push({
          x: p.x,
          y: p.y,
          z: pt(s, 0, 0.1)[1],
          h: p.h - (c * PI) / 2 + (r() - 0.5) * 0.7,
          kind: r() < 0.75 ? 'debout' : 'passant'
        });
      }
      foule -= nb;
      for (let s = s0 + 2; s < s1; s += 3) {
        const p = pt(s, c * (o1 - 0.15), 1.32),
          y = -p[2];
        L.chochin.push({ x: p[0], y, z: p[1] + 0.62, h: r() * 6, s: 1 });
        divers.push([
          tuyau(
            [
              [p[0], p[1] - 0.2, p[2]],
              [p[0], p[1] + 0.75, p[2]]
            ],
            0.02,
            5,
            1
          ),
          BOIS_F
        ]);
      }
      taches.push(at(m, c * (HW + 2.6)));
    }
    for (const [s, c] of L.rochers || []) if (dispo(s, s, c)) panneau(s, c, 'rochers', 1.05, 1.05, { los: 1 });
    for (let k = 1; k * 100 < N - 20; k++) {
      const s = k * 100,
        c = k % 2 ? 1 : -1;
      if (dansGalerie(s) || couvert(s)) continue;
      const a = at(s, c * (HW + 1.05)),
        m = pose(a.x, a.z, -a.y, a.h - PI / 2);
      divers.push(
        [
          ext(
            poly([
              [-0.14, -0.5],
              [0.14, -0.5],
              [0.14, 0.55],
              ...serie(7, i => [[0.14 * Math.cos((i * PI) / 6), 0.55 + 0.14 * Math.sin((i * PI) / 6)]])
            ]),
            0.16,
            0.02
          ),
          '#d9d9d0',
          { rough: 0.9, em: 0.08 },
          m
        ],
        [box(0.29, 0.16, 0.17, 0, 0.48, 0), ROUGE, { em: 0.2 }, m],
        [box(0.12, 0.1, 0.02, 0, 0.27, 0.085), '#ffb020', { em: 0.9 }, m]
      );
    }

    /* ---------- 11. poteaux électriques et câbles ---------- */
    {
      let prec = null,
        c = 1;
      const cables = [],
        coupe = (a, b) => {
          for (let s = a; s < b; s += 2)
            if (dansGalerie(s) || couvert(s) || (L.vue && s > L.vue[0] && s < L.vue[1]) || Math.abs(s) < 14 || s > N - 14) return true;
          return false;
        };
      for (let s = 16; s < N - 14; s += 31) {
        let a = null;
        for (const k of [c, -c])
          for (const d of [0, 5, -5]) {
            const p = at(s + d, k * (HW + 5.6));
            if (!a && !dansGalerie(s + d) && clear(p.x, p.y, HW + 4.6) && libre(p.x, p.y, 0.6)) a = { ...p, abs: s + d, c: k };
          }
        if (!a) {
          prec = null;
          continue;
        }
        c = a.c;
        a.zs = ground(a.x, a.y);
        a.z = Math.max(a.zs, a.z - 0.5);
        a.h += c > 0 ? 0 : PI;
        L.poteau.push(a);
        occupy(a.x, a.y, 1.6);
        if (prec && prec.c === c && !coupe(prec.abs, a.abs))
          for (const [y, z] of [
            [10.2, -1.05],
            [10.2, -0.4],
            [10.2, 1.05],
            [9.4, -0.85],
            [9.4, 0.85],
            [7.4, 0.1]
          ]) {
            const p = point(prec, 0.16, z),
              q = point(a, 0.16, z),
              A = [p.x, prec.z + y, -p.y],
              B = [q.x, a.z + y, -q.y],
              fl = y > 9 ? 0.7 : 1.0;
            cables.push([
              new THREE.TubeGeometry(
                {
                  __proto__: THREE.Curve.prototype,
                  arcLengthDivisions: 12,
                  getPoint: (t, v = new THREE.Vector3()) =>
                    v.set(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - fl * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t)
                },
                10,
                y > 9 ? 0.018 : 0.035,
                4
              ),
              '#15181c',
              { rough: 0.6 }
            ]);
          }
        prec = a;
      }
      if (cables.length) add(fondre(cables), mt.m);
    }

    /* ---------- assemblage ---------- */
    if (divers.length) add(fondre(divers), mt.m, { cast: true });
    fermer(beton, mt.beton, { cast: true });
    fermer(terre, mt.terre);
    fermer(dalles, mt.dalle);
    fermer(halos, mt.flaque, { noRecv: 1 });
    fermer(faces, mt.face, { noRecv: 1 });
    fermer(grille, mt.maille);
    const semer = (f, liste, o, cle = f.name) => {
      if (!liste.length) return null;
      const g = modeles[cle] || (modeles[cle] = f()),
        teinte = liste.every(q => q.c && q.c.isColor);
      const m = many(
        g,
        teinte ? mt.mc : mt.m,
        liste.map(q => ({ ...q, c: q.c && q.c.isColor ? q.c : null })),
        o
      );
      if (S.lots) {
        // un modèle dont aucun exemplaire n'est proche et devant ne coûte rien
        if (!g.boundingSphere) g.computeBoundingSphere();
        S.lots.push([m, liste, g.boundingSphere.radius * 1.4 + 4, 210]);
      }
      return m;
    };
    semer(lanterne, L.lanterne, { recv: 1 });
    semer(lampadaire, L.lampe, { cast: 1 });
    semer(miroir, L.miroir);
    semer(poteau, L.poteau);
    semer(distributeur, L.distributeur);
    semer(banc, L.banc, { recv: 1 });
    semer(chochin, L.chochin);
    semer(jizo, L.jizo, { recv: 1 });
    semer(cone_chantier, L.cone);
    semer(pierre, L.pierre, { recv: 1 });
    semer(rocher, L.rocher, { recv: 1 });
    const pe = [semer(ancrage, L.ancrage), semer(drain, L.drain)];
    pe.forEach(m => m && detail(m));
    for (const [k, q] of S.autosCol || []) L.autos[k].push(q);
    L.autos.forEach((l, k) => semer(() => voiture(k), l, { recv: 1 }, 'voiture' + k));
    if (Decor.souffle()) yield; if (L.portiques.length) many(L.cadre, mt.m, L.portiques, { cast: 1, recv: 1 });
    pools(
      taches.filter(q => q.fort),
      21,
      '#ff9c42',
      0.24
    );
    pools(
      taches.filter(q => !q.fort),
      11,
      '#ffb05a',
      0.2
    );
    // faisceaux doux sous les lampadaires
    if (L.lampe.length) {
      const f = many(new THREE.CylinderGeometry(0.3, 3.6, 7.6, 20, 1, true).translate(0, 4.05, 2.1), mt.rayon, L.lampe);
      f.renderOrder = 4;
      detail(f);
    }
    // feux clignotants du chantier
    if (L.feux.length) {
      many(new THREE.SphereGeometry(0.085, 12, 8), mt.feu, L.feux);
      tick(t => mt.feu.color.setRGB(...((t * 1.6) % 1 < 0.5 ? [4, 1.7, 0.2] : [0.25, 0.1, 0.02])));
    }
    // papillons de nuit : ils tournent autour des lampes proches de la caméra
    {
      const nb = 7,
        aile = s => nappe((u, v) => [s * (0.006 + u * 0.045), 0.003, (v - 0.45) * (0.03 + 0.035 * u)], 1, 1),
        g = fondre([
          [boule(0.007, 0.007, 0.026, 0, 0, 0, 6), '#c9b28a', { em: 0.8 }],
          [aile(1), '#efe0bd', { em: 0.9, lim: [0, 0, 0.95, 31] }],
          [aile(-1), '#efe0bd', { em: 0.9, lim: [0, 0, -0.95, 31] }]
        ]),
        max = 4 * nb,
        m = new THREE.InstancedMesh(g, mt.m, max),
        M4 = new THREE.Matrix4(),
        Q = new THREE.Quaternion(),
        Y = v3([0, 1, 0]),
        U = v3([1, 1, 1]),
        P = new THREE.Vector3();
      m.count = 0;
      m.frustumCulled = false;
      grp.add(m);
      const foyers = L.lampe.map(q => {
        const p = point(q, 0, 2.1);
        return [p.x, q.z + 7.75, -p.y];
      });
      let pres = [],
        prochain = 0;
      tick(t => {
        if (t > prochain || t < prochain - 1) {
          prochain = t + 0.4;
          const cam = cameras()[0];
          pres = cam
            ? foyers
                .map((f, i) => [Math.hypot(f[0] - cam.x, f[2] - cam.z), i])
                .filter(q => q[0] < 48)
                .sort((a, b) => a[0] - b[0])
                .slice(0, 4)
                .map(q => q[1])
            : [];
          m.count = pres.length * nb;
        }
        let k = 0;
        for (const i of pres)
          for (let j = 0; j < nb; j++) {
            const f = foyers[i],
              a = t * (1.6 + j * 0.37) * (j % 2 ? 1 : -1) + j * 2.3 + i,
              R = 0.38 + 0.3 * Math.sin(t * 1.3 + j * 1.9);
            P.set(f[0] + Math.cos(a) * R, f[1] + 0.3 * Math.sin(t * 2.1 + j * 2.6) - 0.12, f[2] + Math.sin(a) * R);
            Q.setFromAxisAngle(Y, -a + (j % 2 ? 0 : PI));
            m.setMatrixAt(k++, M4.compose(P, Q, U));
          }
        m.instanceMatrix.needsUpdate = true;
      });
    }
  });

  /* ==================== grands moments du col ====================
     Tout ce qui rythme les longues descentes et montées. Construit avant le reste du décor (ordre 15) : les murs,
     lampadaires et poteaux posés ensuite évitent les places notées dans S.pris et S.dessus.
     Modèles de bord de route : +x le long de la route, +z vers la route, y = 0 au niveau choisi, socle de pierre profond. */
  const MOTS = [
    ['ARRIVÉE  到着', '#16100c', '#ffd98a'],
    ['SECTEUR 1', '#16100c', '#8fe0ff'],
    ['SECTEUR 2', '#16100c', '#ffb0e0'],
    ['通行止  ROUTE FERMÉE', '#c81a1a', '#ffffff'],
    ['月見温泉', '#3a1410', '#ffd98a'],
    ['星見天文台', '#101a30', '#cfe4ff'],
    ['灯籠峠', '#3a1410', '#ffb060'],
    ['峠隧道', '#26303a', '#ffffff'],
    ['出発  DÉPART', '#8a1410', '#ffe3a0'],
    ['龍神ダム', '#26303a', '#8fe0ff']
  ];
  let matMots = null,
    matEauVive = null,
    matVapeur = null,
    matPoints = null,
    matFlocons = null;
  function enseignes(ctx) {
    if (matMots) return matMots;
    const t = ctx.tex(1024, 768, g => {
      MOTS.forEach(([m, fond, encre], k) => {
        const x = (k & 1) * 512,
          y = (k >> 1) * 128;
        g.fillStyle = fond;
        g.fillRect(x, y, 512, 128);
        g.strokeStyle = encre;
        g.lineWidth = 5;
        g.strokeRect(x + 9, y + 9, 494, 110);
        g.fillStyle = encre;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        let c = 84;
        do {
          g.font = `${c}px ${ctx.JP}`;
          c -= 4;
        } while (g.measureText(m).width > 450);
        g.fillText(m, x + 256, y + 68);
      });
    });
    if (document.fonts)
      document.fonts
        .load('60px "Dela Gothic One"', MOTS.map(q => q[0]).join(''))
        .then(() => t.redraw())
        .catch(() => {});
    return (matMots = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.25, 1.25, 1.25), side: THREE.DoubleSide }));
  }
  // Eau qui tombe : filets blancs sur fond bleu, éclairée d'en bas ; `teinte` colore la lumière du pied
  const eauVive = () =>
    matEauVive ||
    (matEauVive = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      vertexShader:
        'varying vec2 v;varying float vP;\n#include <fog_pars_vertex>\nvoid main(){v=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `uniform float uT;varying vec2 v;\n#include <fog_pars_fragment>
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){float y=v.y*9.+uT*1.7,a=n(vec2(v.x*26.,y*.7)),b=n(vec2(v.x*61.+3.,y*1.6)),c=n(vec2(v.x*9.,y*.35));float f=smoothstep(.35,.95,a*.5+b*.35+c*.3);
        float bas=smoothstep(.55,0.,v.y),bord=smoothstep(0.,.12,min(v.x,1.-v.x)+(a-.5)*.1);vec3 k=mix(vec3(.05,.12,.2),vec3(.5,.66,.82),f);k+=vec3(.05,.42,.5)*bas*(.35+.6*f);gl_FragColor=vec4(k,bord*(.72+.28*f));
      #include <encodings_fragment>
      #include <fog_fragment>
      }`
    }));
  // Vapeur et brume : cartes tournées vers la caméra, qui montent et se dissipent
  const vapeur = () =>
    matVapeur ||
    (matVapeur = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uT: Decor.time },
      vertexShader: `attribute vec4 lieu;attribute vec3 ton;uniform float uT;varying vec2 v;varying vec3 vC;varying float vA;
      void main(){float g=fract(lieu.x*.37+lieu.z*.61+lieu.w*3.),t=fract(uT*(.07+g*.05)+g);v=uv;vec4 p=viewMatrix*vec4(lieu.xyz+vec3(sin(t*4.+g*6.)*.6*lieu.w*.3,t*lieu.w*1.3,0.),1.);float e=lieu.w*(.45+t*.9);p.xy+=position.xy*e;vC=ton;
        vA=smoothstep(0.,.25,t)*smoothstep(1.,.45,t)*smoothstep(3.,14.,-p.z)*smoothstep(420.,200.,-p.z);gl_Position=projectionMatrix*p;}`,
      fragmentShader:
        'varying vec2 v;varying vec3 vC;varying float vA;void main(){vec2 d=v*2.-1.;float r=length(d+.16*sin(d.yx*5.+vA*4.)),a=pow(max(0.,1.-r),1.7);gl_FragColor=vec4(vC,a*vA*.34);\n#include <encodings_fragment>\n}'
    }));
  // Lucioles : points qui s'allument et dérivent
  const lucioles = () =>
    matPoints ||
    (matPoints = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: Decor.time },
      vertexShader: `uniform float uT;varying float vA;void main(){float g=fract(position.x*1.37+position.z*2.71);vec3 p=position+vec3(sin(uT*.5+g*40.),sin(uT*.8+g*70.)*.5,cos(uT*.43+g*55.))*1.2;vec4 q=viewMatrix*vec4(p,1.);
      vA=pow(max(0.,sin(uT*(.9+g)+g*60.)),3.)*smoothstep(130.,50.,-q.z);gl_PointSize=min(26.,(60.+g*50.)/max(1.,-q.z)*2.2+1.5);gl_Position=projectionMatrix*q;}`,
      fragmentShader:
        'varying float vA;void main(){float r=length(gl_PointCoord*2.-1.),a=max(0.,1.-r);gl_FragColor=vec4(vec3(.75,1.,.22)*(a*a*1.3+smoothstep(.75,1.,a)*2.)*vA,1.);}'
    }));
  const flocons = () =>
    matFlocons ||
    (matFlocons = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uT: Decor.time, uNiveau: { value: 0 } },
      vertexShader: `uniform float uT,uNiveau;varying float vA;void main(){vec3 b=vec3(70.,36.,70.),p=position*b+vec3(uT*2.2,-uT*3.4,uT*1.2)+vec3(sin(uT*.9+position.x*50.),0.,cos(uT*.7+position.z*60.))*.8;p=mod(p-cameraPosition,b)-b*.5+cameraPosition;vec4 q=viewMatrix*vec4(p,1.);
      vA=smoothstep(uNiveau-14.,uNiveau+12.,cameraPosition.y)*smoothstep(1.5,5.,-q.z)*smoothstep(35.,20.,-q.z);gl_PointSize=min(9.,56./max(1.,-q.z)+1.);gl_Position=projectionMatrix*q;if(vA<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
      fragmentShader:
        'varying float vA;void main(){float a=max(0.,1.-length(gl_PointCoord*2.-1.));gl_FragColor=vec4(vec3(.62,.7,.85),a*vA*.85);\n#include <encodings_fragment>\n}'
    }));

  const col = (nom, f) => modeles[nom] || (modeles[nom] = fondre(f()));
  const SOCLE = '#75786f',
    NEIGE = '#dfe8f4';
  // Toit japonais léger : deux pans creusés, tuiles larges, faîtage
  function petitToit(L, W, y, H, x = 0, z = 0, c = '#34404a') {
    const f = s => (u, v) => [
      x + (u - 0.5) * L,
      y + H * ((1 - v) * 0.5 + (1 - v) ** 2 * 0.5) + 0.3 * v * v * Math.abs(u * 2 - 1) ** 4 + 0.05 * Math.abs(Math.sin(u * L * 2.6)),
      z + (s * v * W) / 2
    ];
    return [
      [[nappe(f(1), Math.round(L * 3), 5), nappe(f(-1), Math.round(L * 3), 5)], c, { rough: 0.45, em: 0.1 }],
      [[box(L + 0.1, 0.3, 0.4, x, y + H + 0.1, z), box(L - 0.4, 0.16, W - 0.5, x, y + 0.02, z)], BOIS_F],
      [deux(s => box(0.24, 0.6, 0.5, x + (s * L) / 2, y + H + 0.2, z)), '#56626c']
    ];
  }
  // Auberge à deux étages, fenêtres de papier éclairées
  const auberge = () =>
    col('auberge', () => {
      const R = [
        [box(10.2, 12, 8.2, 0, -6, 0), '#3f423f', { rough: 1, em: 0.06 }],
        [
          serie(9, k =>
            serie(6, j => [
              box(1.72, 0.92, 8.6 + ((j * k) % 3) * 0.12, -4.5 + j * 1.8, -0.5 - k, 0),
              ...(j < 5 ? [box(10.6 + ((j * k) % 2) * 0.14, 0.92, 1.6, 0, -0.5 - k, -3.4 + j * 1.7)] : [])
            ])
          ),
          '#6d7169',
          { rough: 1, em: 0.06 }
        ],
        [[box(9.4, 3, 7, 0, 1.6, 0), box(7.2, 2.6, 5.4, 0, 5.2, -0.4)], '#e3d3b4', { em: 0.16 }]
      ];
      for (const x of [-4.7, -2.4, 0, 2.4, 4.7]) R.push([deux(s => box(0.24, 3.1, 0.24, x, 1.6, s * 3.52)), BOIS, { em: 0.12 }]);
      for (const x of [-3.6, -1.2, 1.2, 3.6]) R.push([deux(s => box(0.2, 2.7, 0.2, x, 5.2, -0.4 + s * 2.72)), BOIS, { em: 0.12 }]);
      for (const s of [1, -1]) {
        for (const x of [-3.55, -1.2, 1.2, 3.55])
          R.push(
            [box(1.9, 1.7, 0.06, x, 1.75, s * 3.52), '#ffb964', { em: 1.5 }],
            [[box(0.06, 1.7, 0.12, x, 1.75, s * 3.53), box(1.9, 0.06, 0.12, x, 1.75, s * 3.53)], BOIS_F]
          );
        for (const x of [-2.4, 0, 2.4])
          R.push(
            [box(1.9, 1.4, 0.06, x, 5.3, -0.4 + s * 2.72), '#ffc67d', { em: 1.25 }],
            [box(0.06, 1.4, 0.12, x, 5.3, -0.4 + s * 2.73), BOIS_F]
          );
      }
      R.push(
        ...petitToit(11.8, 10.2, 3.3, 1.1),
        ...petitToit(9, 8, 6.7, 2.2, 0, -0.4),
        [[box(10.4, 0.16, 1.5, 0, 0.1, 4.3)], '#7a5030'],
        [[-4.6, -1.6, 1.6, 4.6].map(x => boule(0.24, 0.32, 0.24, x, 2.75, 4.7, 10)), '#ff6a34', { em: 2.6 }],
        [[-5, 5].map(x => box(0.9, 2.4, 0.9, x * 0.7, 9.3, -0.4)), '#5a5d58']
      );
      return R;
    });
  const bainChaud = () =>
    col('bain', () => {
      // bassin de source chaude, eau turquoise lumineuse
      const R = [
        [cone(4.1, 4.6, 9, 0, -4.35, 0, 22), SOCLE, { rough: 1, em: 0.06 }],
        [cone(3.5, 3.5, 0.08, 0, 0.22, 0, 26), '#2fb7b0', { em: 0.75, rough: 0.08 }]
      ];
      for (let k = 0; k < 17; k++) {
        const a = (k / 17) * 6.283;
        R.push([
          boule(0.6 + (k % 3) * 0.16, 0.4 + (k % 4) * 0.1, 0.5, Math.cos(a) * 3.75, 0.2, Math.sin(a) * 3.75, 7),
          k % 2 ? '#6a6e68' : '#7f837b',
          { rough: 0.9, em: 0.08 }
        ]);
      }
      R.push(
        ...deux(s => [
          [cone(0.07, 0.07, 2.6, s * 4.4, 1.2, -2.2, 8), BOIS_F],
          [cone(0.07, 0.07, 2.6, s * 4.4, 1.2, 2.2, 8), BOIS_F]
        ]),
        [[box(0.8, 0.5, 0.5, 1.6, 0.5, -2.6), cone(0.12, 0.12, 1.8, 0.6, 0.95, -3.4, 8).rotateX(0.001)], '#a67c4a']
      );
      return R;
    });
  // Gradins de bois : 4 marches, 24 m
  const gradins = () =>
    col('gradins', () => {
      const R = [[box(24, 13, 6.6, 0, -6.4, -3.3), SOCLE, { rough: 1, em: 0.06 }]];
      for (let k = 0; k < 4; k++)
        R.push(
          [box(24, 0.5 * (k + 1), 1.5, 0, 0.25 * (k + 1), -1 - k * 1.45), k % 2 ? '#6b4a30' : '#7a5636', { em: 0.1 }],
          [box(24, 0.07, 0.1, 0, 0.5 * (k + 1), -0.28 - k * 1.45), '#ffb04a', { em: 1.5 }]
        );
      for (let k = 0; k <= 6; k++) {
        const x = -12 + k * 4;
        R.push([cone(0.09, 0.09, 5.4, x, 3.6, -6.4, 8), ROUGE, { em: 0.2 }]);
      }
      R.push(...petitToit(25.4, 8.6, 6, 1.5, 0, -3.8), [
        [-10, -6, -2, 2, 6, 10].map(x => boule(0.3, 0.4, 0.3, x, 5.5, -0.6, 10)),
        '#ff6a34',
        { em: 2.6 }
      ]);
      return R;
    });
  // Portique d'arrivée : deux tours de guet à tambour, grande poutre, éventail doré
  const arriveeCol = HW =>
    col('arrCol' + HW, () => {
      const R = [],
        Z = HW + 3.6;
      for (const s of [1, -1]) {
        const z = s * Z;
        R.push([box(4.4, 9, 4.4, 0, -4.2, z), SOCLE, { rough: 1, em: 0.06 }]);
        for (const a of [1, -1])
          for (const b of [1, -1])
            R.push([barre([a * 1.7, 0.3, z + b * 1.7], [a * 1.25, 11.5, z + b * 1.25], 0.2, 10), ROUGE, { rough: 0.4, em: 0.22 }]);
        for (const y of [2.6, 5.4, 8.2]) {
          const e = 1.66 - y * 0.035;
          R.push([
            [deux(a => box(e * 2 + 0.5, 0.22, 0.18, 0, y, z + a * e)), deux(a => box(0.18, 0.22, e * 2 + 0.5, a * e, y, z))].flat(),
            BOIS,
            { em: 0.14 }
          ]);
        }
        for (const a of [1, -1])
          R.push([
            [
              barre([-1.6, 2.6, z + a * 1.6], [1.5, 5.4, z + a * 1.5], 0.09),
              barre([1.6, 2.6, z + a * 1.6], [-1.5, 5.4, z + a * 1.5], 0.09)
            ],
            BOIS,
            { em: 0.14 }
          ]);
        R.push(
          [box(4.4, 0.3, 4.4, 0, 9.4, z), '#7a5030', { em: 0.12 }],
          [
            cone(1.05, 1.05, 1.7, 0, 0, 0, 24)
              .rotateZ(PI / 2)
              .translate(0, 10.7, z),
            '#8a1a10',
            { em: 0.3, rough: 0.35 }
          ],
          [
            deux(a =>
              cone(1.08, 1.08, 0.08, 0, 0, 0, 24)
                .rotateZ(PI / 2)
                .translate(a * 0.9, 10.7, z)
            ),
            '#f6e7c4',
            { em: 0.7 }
          ],
          [
            deux(a => new THREE.TorusGeometry(1.02, 0.09, 6, 24).rotateY(PI / 2).translate(a * 0.88, 10.7, z)),
            '#d9a83e',
            { metal: 0.7, rough: 0.3, em: 0.3 }
          ]
        );
        R.push(
          ...petitToit(6.6, 6.4, 12.4, 1.9, 0, z),
          [
            [-1.8, 0, 1.8].flatMap(x => [boule(0.34, 0.46, 0.34, x, 8.7, z + 2.3, 12), boule(0.34, 0.46, 0.34, x, 8.7, z - 2.3, 12)]),
            '#ff5a26',
            { em: 2.8 }
          ],
          [cone(0.5, 0.34, 0.8, 0, 0.9, s * (HW + 1.35), 12), '#2a2d30', { metal: 0.5 }],
          [boule(0.36, 0.6, 0.36, 0, 1.6, s * (HW + 1.35), 10), '#ff9a2c', { em: 4, wind: 0.06 }]
        );
      }
      R.push(
        [box(1.1, 2.9, Z * 2 - 3, 0, 8.4, 0), '#1a1210', { rough: 0.4 }],
        [[box(1.3, 0.22, Z * 2 - 2.6, 0, 6.95, 0), box(1.3, 0.22, Z * 2 - 2.6, 0, 9.9, 0)], '#d9a83e', { metal: 0.6, rough: 0.3, em: 0.5 }],
        [[box(1.34, 0.07, Z * 2 - 2.6, 0, 6.8, 0), box(1.34, 0.07, Z * 2 - 2.6, 0, 10.06, 0)], '#ffb04a', { em: 3 }]
      );
      for (let k = 0; k <= 12; k++) {
        const a = PI * (k / 12),
          L = 4.4;
        R.push([
          nappe(
            (u, v) => {
              const b = a + (u - 0.5) * 0.25,
                q = 0.9 + v * L;
              return [(u - 0.5) * 0.3, 10 + Math.sin(b) * q, Math.cos(b) * q * 1.15];
            },
            1,
            3
          ),
          k % 2 ? '#d9a83e' : '#c8301a',
          { em: 0.55, rough: 0.4, metal: 0.2 }
        ]);
      }
      R.push([boule(0.5, 0.9, 0.9, 0, 10.3, 0, 14), '#ffe3a0', { em: 1.6 }]);
      return R;
    });
  const secteurCol = HW =>
    col('secCol' + HW, () => {
      const R = [],
        Z = HW + 1.95;
      for (const s of [1, -1])
        R.push(
          [cone(0.2, 0.24, 9, 0, 3.4, s * Z, 12), '#7a2016', { em: 0.2, rough: 0.45 }],
          [cone(0.42, 0.5, 0.8, 0, 0.2, s * Z, 12), PIERRE, { rough: 1 }],
          [[1.2, 2.4, 3.6, 4.8, 6].map(y => cone(0.26, 0.26, 0.16, 0, y, s * Z, 12)), '#ffffff', { tint: 1, em: 2.4 }],
          [boule(0.32, 0.42, 0.32, 0, 8.4, s * Z, 12), '#ffffff', { tint: 1, em: 2.6 }]
        );
      R.push(
        [box(0.42, 1.4, Z * 2, 0, 7.3, 0), '#1a1512'],
        [[box(0.5, 0.1, Z * 2 + 0.8, 0, 6.6, 0), box(0.5, 0.1, Z * 2 + 0.8, 0, 8.04, 0)], '#ffffff', { tint: 1, em: 2.2 }],
        ...petitToit(1.6, 0.1, 8.1, 0.1).slice(0, 0)
      );
      return R;
    });
  // Bout de route : portail de tunnel condamné par un rideau de fer
  const boutCol = HW =>
    col('boutCol' + HW, () => {
      const W = HW + 6,
        R = [
          [[box(3, 26, W * 2 + 14, 2.4, -3.6, 0)], '#4b504a', { rough: 1, em: 0.07 }],
          [box(0.4, 0.7, W * 2 + 15, 0.9, 9.2, 0), '#a5a9a2', { em: 0.08 }],
          [serie(18, k => box(0.14, 0.3, HW * 2 + 0.6, 0.84, 0.3 + k * 0.36, 0)), '#28323a', { metal: 0.5, rough: 0.45, em: 0.08 }],
          [box(0.1, 6.7, HW * 2 + 1, 0.88, 3.3, 0), '#14191d'],
          [
            [...deux(s => box(0.7, 7.4, 0.9, 0.7, 3.4, s * (HW + 0.8))), box(0.7, 1, HW * 2 + 2.5, 0.7, 7.2, 0)],
            '#6d726a',
            { rough: 0.9, em: 0.1 }
          ]
        ];
      for (let k = 0; k < 8; k++) {
        // barrière basse, 3 m devant la galerie : la caméra passe entre les deux
        const z = (k - 3.5) * 1.62;
        R.push(
          [box(0.12, 0.28, 0.8, -4.2, 0.95, z - 0.4), '#f2f2ee', { em: 0.5 }],
          [box(0.12, 0.28, 0.8, -4.2, 0.95, z + 0.41), ROUGE, { em: 0.7 }],
          [box(0.12, 1, 0.12, -4.2, 0.45, z), '#c9ced2'],
          [boule(0.13, 0.13, 0.13, -4.2, 1.24, z, 8), '#ff7a1a', { em: 4 }]
        );
      }
      for (const s of [1, -1])
        R.push(
          [cone(0.06, 0.06, 3.2, -5.3, 1.5, s * (HW - 0.6), 8), '#c9ced2'],
          [boule(0.26, 0.26, 0.26, -5.3, 3.2, s * (HW - 0.6), 12), '#ff2a18', { em: 4 }]
        );
      return R;
    });
  // Coupole d'observatoire entrouverte, lunette dirigée vers les étoiles
  const observatoire = () =>
    col('observatoire', () => {
      const R = [
        [cone(9.6, 11, 20, 0, -9.7, 0, 32), SOCLE, { rough: 1, em: 0.06 }],
        [cone(7.6, 7.8, 6, 0, 3.2, 0, 36), '#7d8894', { em: 0.1, rough: 0.8 }],
        [cone(8.2, 8.2, 0.5, 0, 6.3, 0, 36), '#7f8b98', { metal: 0.4, em: 0.1 }],
        [
          new THREE.SphereGeometry(7.5, 40, 16, PI * 0.62, PI * 1.76, 0, PI / 2).translate(0, 6.5, 0),
          '#7486a0',
          { metal: 0.35, rough: 0.5, em: 0.1 }
        ],
        [new THREE.SphereGeometry(7.2, 24, 12, 0, 6.29, 0, PI / 2).translate(0, 6.4, 0), '#ff9a4a', { em: 0.55 }]
      ];
      for (let k = 0; k < 12; k++) {
        const a = PI * 0.62 + (PI * 1.76 * k) / 11;
        R.push([
          nappe(
            (u, v) => {
              const b = a + (u - 0.5) * 0.05,
                t = (v * PI) / 2;
              return [-Math.cos(b) * Math.sin(t) * 7.62, 6.5 + Math.cos(t) * 7.62, Math.sin(b) * Math.sin(t) * 7.62];
            },
            1,
            10
          ),
          '#8d9cae',
          { metal: 0.5, em: 0.12 }
        ]);
      }
      R.push([
        [
          cone(1.1, 0.9, 9, 0, 3, 0, 20).rotateZ(-0.62).translate(0.6, 8.4, 0).rotateY(-0.6),
          cone(1.35, 1.35, 0.7, 0, 7.3, 0, 20).rotateZ(-0.62).translate(0.6, 8.4, 0).rotateY(-0.6)
        ],
        '#eef2f6',
        { em: 0.25, metal: 0.3 }
      ]);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * 6.283;
        R.push([box(1.1, 1.7, 0.12, 0, 3.4, 7.68).rotateY(a), '#ffcf8a', { em: 1.7 }]);
      }
      R.push(
        [box(13, 14, 6.4, -13, -4.8, 0), SOCLE, { rough: 1, em: 0.06 }],
        [box(11.6, 3.6, 5.6, -13, 3.8, 0), '#d5dbe2', { em: 0.16 }],
        [[-17.4, -15, -12.6, -10.2].flatMap(x => deux(s => box(1.6, 1.7, 0.1, x, 4, s * 2.84))), '#ffcf8a', { em: 1.6 }],
        [box(12.4, 0.3, 6.4, -13, 5.7, 0), '#7f8b98'],
        [cone(0.08, 0.12, 9, -17, 10, 0, 8), '#c9ced2', { metal: 0.5 }],
        [boule(0.3, 0.3, 0.3, -17, 14.6, 0, 10), '#ff2a18', { em: 4 }],
        [new THREE.SphereGeometry(2.2, 20, 8, 0, 6.29, 0, 1).rotateX(PI - 0.7).translate(-13, 9.4, 0), '#e6ebf0', { em: 0.14 }],
        [cone(0.12, 0.16, 2.4, -13, 6.8, 0, 8), '#8d9cae']
      );
      return R;
    });
  // Lanterne haute sur pied, et guirlande de lampions tendue en travers de la route
  const lanternePied = () =>
    col('lanternePied', () => [
      [cone(0.05, 0.07, 2.6, 0, 0.6, 0, 6), BOIS_F],
      [cone(0.34, 0.26, 0.62, 0, 2.2, 0, 8), '#ffffff', { tint: 1, em: 1.9 }],
      [cone(0.05, 0.46, 0.24, 0, 2.62, 0, 8), '#2b2118'],
      [cone(0.3, 0.3, 0.07, 0, 1.86, 0, 8), '#2b2118']
    ]);
  const guirlande = HW =>
    col('guirlande' + HW, () => {
      const Z = HW + 1.9,
        y = t => 8.7 - 1.1 * 4 * t * (1 - t),
        R = [
          [deux(s => cone(0.1, 0.14, 10.6, 0, 3.6, s * Z, 8)), ROUGE, { em: 0.2 }],
          [
            tuyau(
              serie(9, k => [[0, y(k / 8), ((k / 8) * 2 - 1) * Z]]),
              0.025,
              4,
              16
            ),
            NOIR
          ],
          [deux(s => boule(0.16, 0.22, 0.16, 0, 9.05, s * Z, 8)), '#d9a83e', { em: 0.5 }]
        ];
      for (let k = 1; k < 12; k++) {
        const t = k / 12;
        R.push(
          [
            boule(0.27, 0.34, 0.27, 0, y(t) - 0.46, (t * 2 - 1) * Z, 10),
            '#ffffff',
            { tint: 1, em: k % 2 ? 2.1 : 1.5, lim: [0, y(t), 0.08, 1.7] }
          ],
          [box(0.2, 0.06, 0.2, 0, y(t) - 0.1, (t * 2 - 1) * Z), NOIR]
        );
      }
      return R;
    });
  const cabineTel = () =>
    col('cabineTel', () => [
      [round(3.4, 2.5, 2.3, 0, -3.2, 0, 0.3), '#d8432a', { em: 0.3, rough: 0.35 }],
      [[round(3.46, 1.15, 1.9, 0, -2.8, 0, 0.1), round(2.7, 1.15, 2.36, 0, -2.8, 0, 0.1)], '#ffdba0', { em: 1.5 }],
      [[box(0.16, 2, 0.16, 0, -1, 0), box(2.2, 0.2, 0.3, 0, -0.1, 0)], '#3b4148', { metal: 0.5 }],
      [
        deux(s =>
          cone(0.22, 0.22, 0.1, 0, 0, 0, 12)
            .rotateX(PI / 2)
            .translate(s * 0.8, 0.02, 0)
        ),
        '#c9ced2',
        { metal: 0.6 }
      ],
      [box(3, 0.1, 0.1, 0, -4.5, 1), '#fff', { em: 2 }]
    ]);
  const congere = () =>
    col('congere', () => [
      [
        nappe(
          (u, v) => {
            const a = v * PI;
            return [
              (u - 0.5) * 2.3,
              -0.12 + Math.sin(a) ** 0.8 * (0.42 + 0.16 * Math.sin(u * 5 + 1) + 0.1 * Math.sin(u * 13)),
              -Math.cos(a) * 0.85
            ];
          },
          6,
          6
        ),
        NEIGE,
        { rough: 0.9, em: 0.12 }
      ]
    ]);
  const lampeTorche = () =>
    col('torche', () => [
      [boule(0.07, 0.09, 0.07, 0, 0, 0, 8), '#ffffff', { tint: 1, em: 4 }],
      [cone(0.03, 0.03, 0.2, 0, -0.16, 0, 6), '#202428']
    ]);
  const rizPousse = () =>
    col('riz', () => [
      [
        serie(7, k =>
          nappe(
            (u, v) => [
              Math.cos(k * 2.4) * 0.12 * (1 + v * 2) + (u - 0.5) * 0.05 * (1 - v),
              v * 0.62,
              Math.sin(k * 2.4) * 0.12 * (1 + v * 2)
            ],
            1,
            2
          )
        ),
        '#5f8f3c',
        { em: 0.16, wind: 0.03 }
      ]
    ]);

  Decor.part('touge', 'moments', 15, function* (ctx) {
    const { T, HW, r, S, at, ground, many, add, curve, tick, cameras, occupy, libre, lin } = ctx,
      N = T.N,
      mt = matieres(ctx),
      loin = Flore.voisinage(T),
      fin = T.open ? T.fin : N,
      mod = i => ((i % N) + N) % N,
      uni = lin('#ffffff');
    if (Decor.souffle()) yield; if (T.open) Decor.sansEtirement(ctx.grp);
    if (Decor.souffle()) yield; const pris = (S.pris = []),
      dessus = (S.dessus = T.enAir ? T.enAir.slice() : new Uint8Array(N)),
      lieux = [],
      buttes = [], // rangs de la piste couverts par un tunnel
      solides = (S.solides = []),
      lots = (S.lots = []),
      couleurs = ['#ff7a3c', '#ffb04a', '#ff4f6a', '#8fe0ff', '#ffd98a'].map(lin);
    const prendre = (a, b, c, route) => {
      pris.push([a, b, c]);
      if (route) for (let i = Math.floor(a); i <= b; i++) dessus[mod(i)] = 1;
    };
    const prisLa = (s, c) => pris.some(([a, b, k]) => s >= a - 2 && s <= b + 2 && (!c || !k || k === c));
    const pt = (s, o, y) => {
      const f = Math.floor(s),
        t = s - f,
        i = mod(f),
        j = mod(f + 1),
        l = A => A[i] + (A[j] - A[i]) * t;
      return [l(T.X) - l(T.TY) * o, l(T.Z) + y, -(l(T.Y) + l(T.TX) * o)];
    };
    const poser = (g, q, o = {}, mat = mt.m, dist = 420) => {
      const m = add(g, mat, { cast: o.cast });
      m.position.set(q.x, q.z, -q.y);
      m.rotation.y = q.h;
      solides.push([m, q.x, q.y, dist]);
      return m;
    };
    const instances = (g, L, o = {}, dist = 340) => {
      if (!L.length) return null;
      const m = many(
        g,
        mt.m,
        L.map(q => ({ ...q, c: q.c || uni })),
        o
      );
      if (!g.boundingSphere) g.computeBoundingSphere();
      lots.push([m, L, g.boundingSphere.radius * 1.4 + 4, dist]);
      return m;
    };
    const monde = (R, s, dist = 420, o = {}, mat = mt.m) => {
      const a = at(s),
        m = add(R.isBufferGeometry ? R : fondre(R), mat, o);
      solides.push([m, a.x, a.y, dist]);
      return m;
    }; // pièces déjà en coordonnées du monde
    const textes = { p: [], u: [], i: [] };
    function texte(k, q, x, y, z, ry, l, h = l / 4) {
      const b = textes.p.length / 3,
        C = Math.cos(q.h),
        Z = Math.sin(q.h),
        c = Math.cos(ry),
        s = Math.sin(ry),
        u0 = (k & 1) / 2,
        v0 = 1 - ((k >> 1) + 1) / 6;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ]) {
        const X = x + (c * u * l) / 2,
          W = z - (s * u * l) / 2;
        textes.p.push(q.x + X * C + W * Z, q.z + y + (v * h) / 2, -(q.y + X * Z - W * C));
        textes.u.push(u0 + (u < 0 ? 0.002 : 0.498), v0 + (v < 0 ? 0.003 : 0.163));
      }
      textes.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const FACE = -PI / 2,
      sur = (q, x, z, y = 0, dh = 0, plus) => ({
        x: q.x + x * Math.cos(q.h) + z * Math.sin(q.h),
        y: q.y + x * Math.sin(q.h) - z * Math.cos(q.h),
        z: q.z + y,
        h: q.h + dh,
        ...plus
      });
    const auSol = (q, x, z, dh = 0, plus) => {
      const p = sur(q, x, z, 0, dh, plus);
      p.z = ground(p.x, p.y);
      return p;
    };
    const sommet = (q, l, d) => {
      let m = -1e9;
      for (const x of [-l / 2, 0, l / 2])
        for (const z of [-d / 2, 0, d / 2]) {
          const p = sur(q, x, z);
          m = Math.max(m, ground(p.x, p.y));
        }
      return m;
    }; // plus haut point du terrain sous une emprise
    const droit = (a, b, k) => {
      for (let i = Math.floor(a); i <= b; i += 3) if (Math.abs(T.K[mod(i)]) > k) return false;
      return true;
    };
    const vapeurs = { l: [], c: [] },
      fumer = (x, y, z, e, c = [0.16, 0.22, 0.34]) => {
        vapeurs.l.push(x, z, -y, e);
        vapeurs.c.push(...c);
      };
    const torches = [],
      chochins = [],
      autos = (S.autosCol = []),
      gens = (q, x, z, y, dh, lampe) => {
        const p = sur(q, x, z, y, dh);
        S.people.push({ ...p, kind: r() < 0.7 ? 'debout' : 'passant' });
        if (lampe)
          torches.push({
            ...p,
            x: p.x + Math.cos(p.h) * 0.36,
            y: p.y + Math.sin(p.h) * 0.36,
            z: p.z + 1.25 + r() * 0.3,
            c: r() < 0.6 ? lin('#fff2d0') : lin('#9fd4ff')
          });
      };

    /* ----- terrain libre ; pente : +1 on veut un versant qui monte, -1 qui descend, 0 indifférent ----- */
    function terrain(s, c, av, l, d, pente) {
      const a = at(s, c * (HW + av)),
        q = { s, c, x: a.x, y: a.y, z: a.z, h: c > 0 ? a.h : a.h + PI, l, d, zr: a.z },
        nx = Math.ceil(l / 8),
        nz = Math.ceil(d / 8);
      for (let i = 0; i <= nx; i++) {
        if (prisLa(s + (i / nx - 0.5) * l, c)) return null;
        for (let j = 0; j <= nz; j++) {
          const p = sur(q, (i / nx - 0.5) * l, (-j / nz) * d);
          if (!loin(p.x, p.y, HW + av - 1.3) || !libre(p.x, p.y, 1.5)) return null;
        }
      }
      const p = sur(q, 0, -Math.min(d, 24));
      q.pente = ground(p.x, p.y) - a.z;
      if (pente && q.pente * pente < 2) return null;
      return q;
    }
    function chercher(nom, f, av, l, d, pente, o = {}) {
      const s0 = o.s0 ?? 150 + f * (fin - 260);
      for (let k = 0; k < (o.portee || 300); k += 8)
        for (const e of k ? [k, -k] : [0]) {
          const s = Math.round(s0 + e);
          if (s < 60 || s > fin - (o.finale ? -170 : 70)) continue;
          for (const c of o.cotes || (r() < 0.5 ? [1, -1] : [-1, 1])) {
            const q = terrain(s, c, av, l, d, pente);
            if (!q) continue;
            const n = Math.max(1, Math.round(l / 9)),
              m = Math.max(1, Math.round(d / 9));
            for (let i = 0; i < n; i++)
              for (let j = 0; j < m; j++) {
                const p = sur(q, ((i + 0.5) / n - 0.5) * l, (-(j + 0.5) / m) * d);
                occupy(p.x, p.y, Math.max(l / n, d / m) * 0.62);
              }
            prendre(s - l / 2, s + l / 2, c);
            lieux.push(nom + ':' + s + (c > 0 ? 'G' : 'D'));
            return q;
          }
        }
      return null;
    }

    /* ----- 1. départ, arrivée, secteurs, bouts de route ----- */
    prendre(-12, 14, 0, 1);
    texte(8, at(0), -0.75, 7.35, 0, FACE, 5.4, 1.2);
    if (T.open) {
      const s = T.fin,
        a = at(s);
      prendre(s - 6, s + 6, 0, 1);
      poser(arriveeCol(HW), a, { cast: true }, mt.m, 900);
      if (Decor.souffle()) yield; texte(0, a, -0.58, 8.42, 0, FACE, 11, 2.6);
      texte(0, a, 0.58, 8.42, 0, -FACE, 11, 2.6);
      for (const c of [1, -1]) {
        const p = at(s, c * (HW + 3.6));
        occupy(p.x, p.y, 4);
      }
      const estrades = [],
        L = [[], []],
        n = Math.round((HW * 2) / 0.75),
        w = (HW * 2) / n;
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < n; j++) {
          const o = -HW + j * w,
            u = s - 2.25 + i * 0.75;
          L[(i + j) % 2].push(quadri(pt(u, o, 0.04), pt(u + 0.75, o, 0.04), pt(u + 0.75, o + w, 0.04), pt(u, o + w, 0.04)));
        }
      monde(
        [
          [L[0], '#101114', { rough: 0.8 }],
          [L[1], '#e6eaee', { rough: 0.7, em: 0.25 }]
        ],
        s,
        400,
        {},
        damier()
      );
      for (const c of [1, -1])
        for (const d of [-26, 26]) {
          const q = terrain(s + d, c, 2.9, 25, 7, 0);
          if (!q) continue;
          q.z = Math.max(at(s + d - 12).z, at(s + d + 12).z) + 0.1;
          estrades.push({ x: q.x, y: q.y, z: q.z, h: q.h });
          prendre(s + d - 13, s + d + 13, c);
          for (let k = -10; k <= 10; k += 5) {
            const p = sur(q, k, -3.5);
            occupy(p.x, p.y, 4);
          }
          for (let k = 0; k < 17; k++) {
            const m = k % 4;
            gens(
              q,
              -11 + ((k + r() * 0.6) / 17) * 22,
              -1.1 - m * 1.45,
              0.5 * (m + 1) + 0.02,
              PI / 2 + PI + PI + (r() - 0.5) * 0.4 - PI,
              r() < 0.65
            );
          }
        }
      instances(gradins(), estrades, {}, 620);
      for (const [i, sens] of [
        [T.coupe, 1],
        [mod(T.coupe + 1), -1]
      ]) {
        const b = at(i),
          h = b.h + (sens < 0 ? PI : 0),
          D = HW + 6.5, // hors d'atteinte : les murs laissent dépasser la voiture d'une demi-largeur de route
          q = { x: b.x + Math.cos(h) * D, y: b.y + Math.sin(h) * D, z: b.z, h };
        poser(boutCol(HW), q, {}, mt.m, 480);
        texte(3, q, 0.3, 8.1, 0, FACE, 7.4, 1.5);
        prendre(sens > 0 ? i - 4 : i - 1, sens > 0 ? i + 1 : i + 4, 0, 1);
        for (const z of [-9, 0, 9]) {
          const p = sur(q, 3, z);
          occupy(p.x, p.y, 5);
        }
      }
    }
    const sect = [];
    [1, 2].forEach(k => {
      let s = Math.round((fin * k) / 3);
      for (let e = 0; e < 60 && Math.abs(curve(mod(s))) > 0.02; e++) s += 2;
      const a = { ...at(s), c: couleurs[k === 1 ? 3 : 2] };
      for (const c of [1, -1]) {
        const p = at(s, c * (HW + 2));
        if (!loin(p.x, p.y, HW + 1)) return;
        occupy(p.x, p.y, 1.4);
      }
      sect.push(a);
      prendre(s - 3, s + 3, 0, 1);
      texte(k, a, -0.23, 7.32, 0, FACE, 4.8, 1.2);
      texte(k, a, 0.23, 7.32, 0, -FACE, 4.8, 1.2);
    });
    instances(secteurCol(HW), sect, {}, 520);

    /* ----- 2. sur la route ----- */
    if (S.pont) pontSuspendu(S.pont);
    if (Decor.souffle()) yield; const guirlandes = [],
      toriis = [];
    const voies = {
        toriis: {
          l: 78,
          k: 0.016,
          f: s => {
            for (let k = 0; k < 13; k++) toriis.push({ ...at(s - 36 + k * 6), s: 1 });
          }
        },
        tunnel: { l: 84, k: 0.012, m: 1, f: tunnel },
        lanternes: {
          l: 96,
          k: 0.02,
          f: s => {
            for (let k = 0; k < 11; k++) guirlandes.push({ ...at(s - 45 + k * 9), c: couleurs[[0, 1, 4][k % 3]] });
            for (let k = 0; k < 330; k++) {
              const c = k % 2 ? 1 : -1,
                a = at(s + (r() - 0.5) * 100, c * (HW + 2.6 + r() * r() * 30));
              if (!loin(a.x, a.y, HW + 2.2) || !libre(a.x, a.y, 0.4)) continue;
              chochins.push({
                x: a.x,
                y: a.y,
                z: ground(a.x, a.y),
                h: r() * 6,
                s: 0.85 + r() * 0.5,
                c: couleurs[[0, 1, 1, 4, 0, 2][k % 6]]
              });
            }
          }
        }
      },
      ordre = ['lanternes', 'tunnel', 'toriis'],
      vus = {};
    let tour = 0;
    const peut = (s, v) => {
      if (s - v.l / 2 < 60 || s + v.l / 2 > fin - 75 || !droit(s - v.l / 2, s + v.l / 2, v.k)) return false;
      for (let i = -v.l / 2 - 5; i <= v.l / 2 + 5; i += 5) {
        if (dessus[mod(s + i)] || prisLa(s + i, 0)) return false;
        for (const c of [1, -1]) {
          const p = at(s + i, c * (HW + (v.m ? 14 : 4)));
          if (!loin(p.x, p.y, HW + (v.m ? 9 : 2.8))) return false;
        }
      }
      return true;
    };
    for (let s0 = 230; s0 < fin - 100; s0 += 330) {
      if (Decor.souffle()) yield; const L = ordre
        .slice()
        .sort((a, b) => (vus[a] || 0) - (vus[b] || 0) || ((ordre.indexOf(a) - tour + 9) % 3) - ((ordre.indexOf(b) - tour + 9) % 3));
      let fait = 0;
      for (const nom of L) {
        const v = voies[nom];
        for (let k = 0; k <= 140 && !fait; k += 6)
          for (const e of k ? [k, -k] : [0]) {
            const s = Math.round(s0 + e);
            if (fait || !peut(s, v)) continue;
            v.f(s);
            fait = 1;
            vus[nom] = (vus[nom] || 0) + 1;
            lieux.push(nom + ':' + s);
            prendre(s - v.l / 2, s + v.l / 2, 0, 1);
            for (let i = -v.l / 2; i <= v.l / 2; i += 4)
              for (const c of [1, -1]) {
                const p = at(s + i, c * (HW + 3));
                occupy(p.x, p.y, 2.2);
              }
          }
        if (fait) break;
      }
      tour++;
    }
    instances(guirlande(HW), guirlandes, {}, 400);
    instances(lanternePied(), chochins, {}, 400);
    if (toriis.length)
      instances(
        col('toriiSerie' + HW, () => torii(HW + 1.5, 8.4, 0.82, false)),
        toriis,
        { cast: true },
        400
      );

    /* ----- 3. au bord de la route ----- */
    const vues = [],
      maisons = [],
      bains = [],
      pousses = [],
      rizieres = { p: [], i: [] },
      longue = N > 2200,
      hautZ = T.Z.reduce((b, z, i) => (z > T.Z[b] && i < fin ? i : b), 0),
      basZ = T.Z.reduce((b, z, i) => (z < T.Z[b] && i < fin ? i : b), 0);
    {
      const q = chercher('observatoire', 0, 14, 38, 24, 0, {
        s0: T.open && T.Z[T.fin] > T.Z[0] ? T.fin - 90 : hautZ,
        portee: 420,
        finale: T.open
      });
      if (q) {
        const p = sur(q, 6, -12);
        p.z = Math.max(sommet(p, 16, 16), q.z - 9) + 0.4;
        poser(observatoire(), p, {}, mt.m, 900);
        texte(5, { ...p }, -13, 7, 3.4, 0, 8, 1.8);
      }
    }
    for (let v = 0; v < (longue ? 2 : 1); v++) {
      if (Decor.souffle()) yield; const f = x => (x + v * 0.5) % 1;
      {
        const q = chercher('cascade', f(0.36), 9, 44, 30, 1, { portee: 700 });
        if (q) cascade(q);
      }
      {
        const q =
          chercher('village', f(0.14), 7, 76, 40, 0, { portee: 500 }) || chercher('village', f(0.14), 7, 52, 30, 0, { portee: 500 });
        if (q) village(q);
      }
      if (!v) {
        const q = chercher('barrage', 0.66, 13, 92, 34, 1, { portee: 1100 });
        if (q) barrage(q);
      }
      {
        const q =
          chercher('rizières', f(0.82), 7, 78, 38, -1, { portee: 600 }) || chercher('rizières', f(0.82), 7, 54, 26, 0, { portee: 500 });
        if (q) terrassesRiz(q);
      }
      for (const g of longue ? [0.06, 0.26, 0.47] : [0.5]) {
        const q =
          chercher('belvédère', f(g), 2.8, 30, 9.5, -1, { portee: 160 }) || chercher('belvédère', f(g), 2.8, 30, 9.5, 0, { portee: 160 });
        if (q) belvedere(q);
      }
    }
    if (Decor.souffle()) yield; telepherique();
    if (Decor.souffle()) yield; if (vues.length) instances(modeles.belv, vues, { recv: 1 }, 380);
    instances(auberge(), maisons, { recv: 1 }, 420);
    if (Decor.souffle()) yield; instances(bainChaud(), bains, { recv: 1 }, 260);
    instances(rizPousse(), pousses, {}, 170);
    instances(lampeTorche(), torches, {}, 200);

    /* ----- 4. air : vapeur, lucioles, neige ----- */
    if (vapeurs.l.length) {
      const g = new THREE.InstancedBufferGeometry(),
        b = new THREE.PlaneGeometry(2, 2);
      g.index = b.index;
      g.setAttribute('position', b.attributes.position);
      g.setAttribute('uv', b.attributes.uv);
      g.setAttribute('lieu', new THREE.InstancedBufferAttribute(new Float32Array(vapeurs.l), 4));
      g.setAttribute('ton', new THREE.InstancedBufferAttribute(new Float32Array(vapeurs.c), 3));
      g.instanceCount = vapeurs.l.length / 4;
      const m = new THREE.Mesh(g, vapeur());
      m.frustumCulled = false;
      m.renderOrder = 5;
      ctx.grp.add(m);
    }
    {
      const p = [];
      for (let k = 0; k < 4200 && p.length < 3600 && ctx.saison !== 'hiver'; k++) {
        const s = r() * fin,
          a = at(s, (r() < 0.5 ? 1 : -1) * (HW + 1.6 + r() * 14));
        if ((S.neige && a.z > S.neige - 20) || !loin(a.x, a.y, HW + 1) || Math.sin(s / 31) + Math.sin(s / 77 + 1) < -0.2) continue;
        p.push(a.x, Math.max(ground(a.x, a.y), a.z - 2) + 0.4 + r() * 2.4, -a.y);
      }
      if (p.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        const m = new THREE.Points(g, lucioles());
        m.frustumCulled = false;
        m.renderOrder = 6;
        ctx.grp.add(m);
      }
    }
    if (S.neige) {
      const p = [];
      for (let k = 0; k < 1500; k++) p.push(r(), r(), r());
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      flocons().uniforms.uNiveau.value = S.neige;
      const m = new THREE.Points(g, flocons());
      m.frustumCulled = false;
      m.renderOrder = 7;
      ctx.grp.add(m);
      let vu = -1;
      tick(t => {
        if (t < vu && t > vu - 1) return;
        vu = t + 0.5;
        m.visible = cameras().some(c => c.y > S.neige - 14);
      });
      const L = [];
      for (let i = 0; i < N; i += 2)
        if (T.Z[i] > S.neige - 6 + 8 * Math.sin(i / 23) && !dessus[i] && i !== T.coupe && i !== T.coupe + 1)
          for (const c of [1, -1]) L.push({ ...at(i, c * (HW + 1.75)), h: at(i).h + (r() < 0.5 ? PI : 0), s: 1, sy: 0.8 + r() * 0.9 });
      instances(congere(), L, {}, 260);
    }

    /* ----- constructions ----- */
    function village(q) {
      const nx = Math.floor(q.l / 15),
        nz = Math.max(1, Math.floor((q.d - 4) / 14));
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          if (j === 0 && i === nx >> 1) continue;
          const p = sur(q, (i + 0.5 - nx / 2) * 15 + (j % 2 ? 3 : -2) + (r() - 0.5) * 2, -7 - j * 14, 0, (r() - 0.5) * 0.24);
          p.z = Math.max(ground(p.x, p.y) + 0.9, sommet(p, 9, 7) - 2.1);
          maisons.push(p);
          for (let k = 0; k < 2; k++) fumer(p.x + (k ? 3.5 : -3.5) * Math.cos(p.h), p.y + (k ? 3.5 : -3.5) * Math.sin(p.h), p.z + 10, 2.6);
        }
      for (let k = 0; k < 3; k++) {
        const p = sur(q, (k - 1) * q.l * 0.27 + 2, k % 2 ? -5.5 : -q.d + 5);
        p.z = sommet(p, 7, 7) + 0.2;
        bains.push(p);
        for (let j = 0; j < 5; j++) fumer(p.x + (r() - 0.5) * 5, p.y + (r() - 0.5) * 5, p.z + 0.4, 3.4, [0.15, 0.3, 0.34]);
        if (k === 1) for (let j = 0; j < 4; j++) gens(p, Math.cos(j * 1.6) * 4.9, Math.sin(j * 1.6) * 4.9, 0.1, j * -1.6 + PI, j % 2);
      }
      const e = sur(q, 0, -1.2);
      e.z = Math.max(ground(e.x, e.y), q.zr - 0.4);
      poser(
        col('porteVillage', () => [
          [deux(s => cone(0.22, 0.25, 8, s * 3.4, 0.9, 0, 12)), ROUGE, { em: 0.2 }],
          [box(8.6, 1.7, 0.3, 0, 4.3, 0), '#1a1210'],
          ...petitToit(9.8, 2, 5.3, 0.7),
          [[-3, -1, 1, 3].map(x => boule(0.28, 0.38, 0.28, x, 3, 0.1, 10)), '#ff6a34', { em: 2.6 }]
        ]),
        e
      );
      texte(4, e, 0, 4.3, 0.18, 0, 6.6, 1.5);
      for (let k = 0; k < 40; k++) {
        const p = auSol(q, (r() - 0.5) * q.l, -1 - r() * (q.d - 2), r() * 6, { s: 0.75 + r() * 0.3, c: couleurs[r() < 0.6 ? 1 : 0] });
        chochins.push(p);
      }
    }
    function cascade(q) {
      const cy = sur(q, 0, -16),
        pied = Math.min(ground(cy.x, cy.y), q.zr + 5),
        base = pied - 9,
        H = 46,
        g = nappe(
          (u, v) => {
            const a = PI + 0.35 - u * (PI + 0.7),
              c = Math.cos(a),
              s = Math.sin(a),
              k = v < 0.82 ? v / 0.82 : 1,
              f = v < 0.82 ? 1 : 1 - (v - 0.82) / 0.18,
              bo = 1 + 0.12 * Math.sin(a * 7 + k * 5) + 0.07 * Math.sin(a * 17 - k * 11) + 0.05 * Math.sin(k * 31 + a * 3),
              rn = (1 - 0.2 * k + ((0.07 * Math.floor(k * 5)) % 2) * 0.1) * bo,
              creux = 1 - 0.2 * Math.exp(-(((a - PI / 2) / 0.22) ** 2));
            return [
              -c * 21 * rn * f,
              base + k * H * (1 - 0.16 * Math.abs(c) ** 3 + 0.05 * Math.sin(a * 9)) + (v > 0.82 ? (1 - f) * 2.5 : 0),
              -24 + s * 17 * rn * creux * f
            ];
          },
          72,
          46
        );
      g.setAttribute('creux', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
      const w = pose(q.x, 0, -q.y, q.h);
      g.applyMatrix4(w);
      monde(g, q.s, 760, { cast: false }, Decor.matiereRocher || mt.beton);
      // nappes d'eau : un grand saut puis un ressaut
      const eau = (x, l, y0, y1, z0, z1, bom) => {
        const e = nappe(
            (u, v) => [x + (u - 0.5) * l * (1 + 0.25 * (1 - v)), y0 + (y1 - y0) * v, z0 + (z1 - z0) * v ** 0.5 + bom * Math.sin(u * PI)],
            10,
            16
          ),
          P = [];
        for (let j = 0; j <= 16; j++) for (let i = 0; i <= 10; i++) P.push(i / 10, j / 16);
        e.setAttribute('uv', new THREE.Float32BufferAttribute(P, 2));
        return e;
      };
      const chute = souder([
        eau(0, 11.5, pied + 0.2, base + H * 0.97, -7.2, -11.4, 1),
        eau(-9.4, 4, pied + 1, base + H * 0.72, -7.6, -10.6, 0.4),
        eau(10, 3.2, pied + 1, base + H * 0.62, -7.9, -10.8, 0.4)
      ]);
      chute.applyMatrix4(w);
      monde(chute, q.s, 760, {}, eauVive()).renderOrder = 1;
      const b = sur(q, 0, -4.6);
      b.z = pied + 0.15;
      poser(
        col('bassin', () => [
          [cone(1, 1.04, 9, 0, -4.45, 0, 30).scale(9.6, 1, 4.4), '#3f423f', { rough: 1, em: 0.06 }],
          [cone(1, 1, 0.1, 0, 0.12, 0, 34).scale(9, 1, 4), '#1f8f9c', { em: 0.6, rough: 0.06 }],
          [
            serie(22, k => {
              const a = (k / 22) * 6.283;
              return boule(0.9 + (k % 3) * 0.3, 0.6 + (k % 4) * 0.2, 0.8, Math.cos(a) * 9.3, 0.1, Math.sin(a) * 4.3, 7);
            }),
            '#5d625e',
            { rough: 0.9, em: 0.08 }
          ]
        ]),
        b
      );
      for (let k = 0; k < 26; k++) {
        const p = sur(q, (r() - 0.5) * 20, -5 - r() * 3);
        fumer(p.x, p.y, pied + r() * 4, 5 + r() * 4.5, [0.14, 0.27, 0.33]);
      }
      for (let k = 0; k < 5; k++) gens({ ...q, z: Math.max(q.zr - 0.2, ground(q.x, q.y)) }, -9 + k * 1.6, 0.2, 0, -PI / 2, k % 2);
      for (let k = 0; k < 14; k++) chochins.push(auSol(q, (k - 6.5) * 2.7, -0.6, 0, { s: 0.8, c: couleurs[3] }));
    }
    function barrage(q) {
      const c = sur(q, 0, -14),
        pied = Math.max(ground(c.x, c.y), q.zr) - 1,
        H = 31,
        L = q.l - 6,
        R = [],
        f = (x, y) => -14 - 9 * (1 - ((x / L) * 2) ** 2) - (y / H) * 3 + 6;
      R.push(
        [
          nappe(
            (u, v) => {
              const x = (u - 0.5) * L;
              return [x, pied - 9 + v * (H + 9), f(x, v * H)];
            },
            40,
            6
          ),
          '#5f666c',
          { rough: 0.95, em: 0.08 }
        ],
        [
          serie(5, k =>
            nappe(
              (u, v) => {
                const x = (u - 0.5) * L,
                  y = 3 + k * 6 + v * 0.22;
                return [x, pied + y, f(x, y) + 0.12];
              },
              40,
              1
            )
          ),
          '#3f464c',
          { em: 0.05 }
        ],
        [
          nappe(
            (u, v) => {
              const x = (u - 0.5) * L;
              return [x, pied + H, f(x, H) + 1 - v * 6];
            },
            40,
            1
          ),
          '#a7adb2',
          { em: 0.1 }
        ]
      );
      for (let k = 0; k <= 14; k++) {
        const x = (k / 14 - 0.5) * L;
        R.push([box(1, H + 8, 1.6, x, pied + H / 2 - 4, f(x, H * 0.5) + 0.3), '#565d63', { rough: 0.95, em: 0.08 }]);
        if (k < 14) {
          const X = x + L / 28;
          R.push([box(L / 14 - 0.4, 1.1, 0.3, X, pied + H + 0.5, f(X, H) + 0.8), '#b3b9be', { em: 0.12 }]);
        }
        R.push(
          [cone(0.07, 0.07, 3.6, x, pied + H + 1.8, f(x, H) - 0.6, 6), '#c9ced2'],
          [boule(0.3, 0.3, 0.3, x, pied + H + 3.7, f(x, H) - 0.6, 8), '#ffd9a0', { em: 4 }]
        );
      }
      for (const x of [-12, 0, 12])
        R.push(
          [
            [
              box(1.4, 8, 3, x - 4.4, pied + H, f(x, H) + 1.4),
              box(1.4, 8, 3, x + 4.4, pied + H, f(x, H) + 1.4),
              box(10.2, 1.4, 3.6, x, pied + H + 4.4, f(x, H) + 1.4)
            ],
            '#9aa1a7',
            { rough: 0.9, em: 0.14 }
          ],
          [box(7.4, 0.3, 0.3, x, pied + H + 3.4, f(x, H) + 3), '#8fe0ff', { em: 3.4 }]
        );
      for (const s of [1, -1])
        R.push(
          [box(9, H + 18, 13, s * (L / 2 + 1), pied + H / 2 - 5, -14), '#565d63', { rough: 0.95, em: 0.08 }],
          [box(7, 5, 7, s * (L / 2 + 1), pied + H + 6, -13), '#c3c9ce', { em: 0.14 }],
          [box(5, 1.6, 0.1, s * (L / 2 + 1), pied + H + 6.4, -9.45), '#ffcf8a', { em: 1.8 }],
          [box(8.4, 0.4, 8.4, s * (L / 2 + 1), pied + H + 8.6, -13), '#4c565e']
        );
      R.push([
        [-24, 24].map(x =>
          cone(0.5, 0.5, 0.4, 0, 0, 0, 14)
            .rotateX(PI / 2)
            .translate(x, pied + 2, f(x, 0) + 3)
        ),
        '#bfe6ff',
        { em: 4 }
      ]);
      const w = pose(q.x, 0, -q.y, q.h),
        g = fondre(R);
      g.applyMatrix4(w);
      monde(g, q.s, 760);
      const jets = [];
      for (const x of [-12, 0, 12]) {
        const e = nappe((u, v) => [x + (u - 0.5) * 7.2, pied - 1 + (H + 1) * v, f(x, H * v) + 1.2 + (1 - v) * 2.4], 6, 12),
          P = [];
        for (let j = 0; j <= 12; j++) for (let i = 0; i <= 6; i++) P.push(i / 6, j / 12);
        e.setAttribute('uv', new THREE.Float32BufferAttribute(P, 2));
        jets.push(e);
        for (let k = 0; k < 6; k++) {
          const p = sur(q, x + (r() - 0.5) * 7, f(x, 0) + 4 + r() * 2);
          fumer(p.x, p.y, pied + r() * 3, 5 + r() * 3, [0.13, 0.25, 0.33]);
        }
      }
      const eaux = souder(jets);
      eaux.applyMatrix4(w);
      monde(eaux, q.s, 760, {}, eauVive()).renderOrder = 1;
      for (const c of [1, -1]) texte(9, { ...q, z: 0 }, c * (L / 2 + 1), pied + H * 0.72, -7.3, 0, 8, 2);
    }
    function terrassesRiz(q) {
      // bassins étagés qui suivent la pente
      const nz = Math.floor(q.d / 6.2),
        nx = Math.floor(q.l / 13),
        R = [];
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = (i + 0.5 - nx / 2) * 13 + (j % 2) * 2.4 - 1.2,
            z = -3.4 - j * 6.2,
            p = sur(q, x, z),
            y = sommet(p, 11, 5) + 0.15;
          R.push(
            [box(12.7, 7, 6, 0, y - 3.5, 0), ctx.saison === 'hiver' ? '#5d6470' : '#4f4a34', { rough: 1, em: 0.12 }, pose(p.x, 0, -p.y, p.h)],
            [
              [
                box(12.9, 0.3, 0.5, 0, y + 0.06, 2.95),
                box(12.9, 0.3, 0.5, 0, y + 0.06, -2.95),
                box(0.5, 0.3, 6, 6.2, y + 0.06, 0),
                box(0.5, 0.3, 6, -6.2, y + 0.06, 0)
              ],
              ctx.saison === 'hiver' ? '#dfe7f0' : ctx.saison === 'automne' ? '#8a7434' : '#5f7a38',
              { rough: 1, em: ctx.saison === 'hiver' ? 0.03 : 0.16 },
              pose(p.x, 0, -p.y, p.h)
            ]
          );
          const b = rizieres.p.length / 3;
          for (const [u, v] of [
            [-6, 2.7],
            [6, 2.7],
            [6, -2.7],
            [-6, -2.7]
          ]) {
            const k = sur(p, u, v);
            rizieres.p.push(k.x, y + 0.06, -k.y);
          }
          rizieres.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
          for (let u = -5.4; u < 5.6 && ctx.saison !== 'hiver'; u += 1.2)
            for (let v = -2.2; v < 2.5; v += 1.1)
              pousses.push({ ...sur(p, u + (r() - 0.5) * 0.2, v), z: y, h: r() * 6, s: 0.85 + r() * 0.4 });
          if ((i + j) % 3 === 0) chochins.push({ ...sur(p, 5.9, 2.9), z: y + 0.1, s: 0.7, c: couleurs[1] });
        }
      monde(R, q.s, 480, { cast: false });
    }
    function belvedere(q) {
      // parking avec vue : voitures garées, spectateurs avec lampes, guirlandes
      q.z = Math.max(at(q.s - 13).z, at(q.s + 13).z) - 0.1;
      const R = [
        [box(30, 15, 9.2, 0, -7.45, -4.6), SOCLE, { rough: 1, em: 0.07 }],
        [box(29.6, 0.08, 8.8, 0, 0.06, -4.6), '#5b5f66', { rough: 0.95, em: 0.06 }],
        [serie(8, k => box(0.12, 0.03, 4.6, -12 + k * 3.1, 0.11, -5.9)), '#d9dde0', { em: 0.2 }]
      ];
      for (let k = 0; k <= 12; k++) R.push([cone(0.05, 0.05, 1.1, -14.6 + k * 2.43, 0.6, -9, 8), ROUGE, { em: 0.22 }]);
      R.push([[box(29.4, 0.08, 0.08, 0, 1.12, -9), box(29.4, 0.06, 0.06, 0, 0.6, -9)], ROUGE, { em: 0.22 }]);
      for (const x of [-14.4, -4.8, 4.8, 14.4]) R.push([cone(0.06, 0.08, 5, x, 2.5, -8.8, 8), BOIS_F]);
      for (let k = 0; k < 24; k++) {
        const u = (k / 23) * 3,
          t = u % 1;
        R.push([
          boule(0.13, 0.16, 0.13, -14.4 + (k / 23) * 28.8, 4.8 - 3.2 * t * (1 - t), -8.8, 7),
          k % 2 ? '#ffb04a' : '#ff6a3c',
          { em: 3 }
        ]);
      }
      R.push([
        [
          cone(0.05, 0.16, 1.1, 11.6, 0.6, -8, 10),
          cone(0.16, 0.12, 0.7, 0, 0, 0, 12)
            .rotateX(PI / 2 - 0.25)
            .translate(11.6, 1.3, -8.1)
        ],
        '#4c6a86',
        { em: 0.15 }
      ]);
      col('belv', () => R);
      vues.push({ x: q.x, y: q.y, z: q.z, h: q.h });
      [0, 1, 2, 3, 4].forEach(k => {
        if (r() < 0.2) return;
        const t = [1, 0, 1, 2, 0][k];
        autos.push([
          t,
          sur(q, -10.4 + k * 3.1, -5.8, 0.1, r() < 0.6 ? PI / 2 : -PI / 2, {
            c: lin(['#c8301a', '#e9ecef', '#2a5fa8', '#d9b21e', '#3a3f46', '#7a3fb0'][(r() * 6) | 0])
          })
        ]);
      });
      for (let k = 0; k < 9; k++) gens(q, -13 + k * 3.1 + r(), -1.2 - r() * 0.9, 0.1, -PI / 2 + (r() - 0.5) * 0.6, r() < 0.75);
    }
    function pontSuspendu({ s, l }) {
      // tablier, haubans et pylônes ; le ravin est creusé dans le terrain (touge-paysage.js)
      const a = s - l / 2,
        b = s + l / 2,
        R = [],
        H = 23,
        t1 = s - l * 0.3,
        t2 = s + l * 0.3,
        pas = 3;
      prendre(a - 6, b + 6, 0, 1);
      lieux.push('pont:' + s);
      const bande = (o0, y0, o1, y1, c, o) => {
        const g = [];
        for (let u = a - 2; u < b + 2; u += pas) g.push(quadri(pt(u, o0, y0), pt(u + pas, o0, y0), pt(u + pas, o1, y1), pt(u, o1, y1)));
        R.push([g, c, o]);
      };
      for (const c of [1, -1]) {
        const e = c * (HW + 4.9),
          i = c * (HW + 0.5);
        bande(i, 0.1, e, 0.1, '#6b4a30', { rough: 0.8, em: 0.1 });
        bande(e, 0.1, e, -3, '#7a1f14', { rough: 0.5, em: 0.16 });
        bande(e, -3, c * 0.01, -3.3, '#3a3f44', { em: 0.08 });
        bande(e, -0.15, e * 1.001, -0.42, '#ffb04a', { em: 2.6 });
        for (let u = a; u <= b; u += 3) {
          R.push([barre(pt(u, e, 0), pt(u, e, 1.25), 0.06, 6), ROUGE, { em: 0.2 }]);
          if (u + 3 <= b)
            R.push([
              [barre(pt(u, e, 1.2), pt(u + 3, e, 1.2), 0.05, 6), barre(pt(u, e, 0.65), pt(u + 3, e, 0.65), 0.04, 5)],
              ROUGE,
              { em: 0.2 }
            ]);
          if (u % 6 < 3) {
            const p = pt(u, c * (HW + 2.9), 0);
            occupy(p[0], -p[2], 2.6);
          }
        }
      }
      const cable = u => {
        const k = u < t1 ? Math.max(0, (u - a) / (t1 - a)) : u > t2 ? Math.max(0, (b - u) / (b - t2)) : (u - s) / (t2 - s);
        return u < t1 || u > t2 ? 1 + (H - 1) * k ** 1.25 : 3 + (H - 3) * k * k;
      };
      for (const c of [1, -1]) {
        const o = c * (HW + 4.2),
          P = [];
        for (let u = a; u <= b + 0.1; u += (b - a) / 40) P.push(pt(u, o, cable(u)));
        R.push([tuyau(P, 0.2, 7, 60), '#b8371f', { em: 0.24, rough: 0.4 }]);
        for (let u = a + 3; u < b - 2; u += 3.4) {
          const y = cable(u);
          if (y > 1.6)
            R.push(
              [barre(pt(u, o, 0.1), pt(u, o, y), 0.045, 5), '#c9ced2', { metal: 0.5, em: 0.14 }],
              [boule(0.16, 0.16, 0.16, ...pt(u, o, y + 0.32), 7), '#ffd9a0', { em: 3.4 }]
            );
        }
      }
      for (const u of [t1, t2]) {
        const m = p => pt(u, p[0], p[1]);
        (T.toits ||= {})['pylone' + u] = [u - 1, u + 1, 8.8];
        for (const c of [1, -1]) {
          const p = pt(u, c * (HW + 3.6), 0),
            q = pt(u, c * (HW + 3.1), 0),
            h = -Math.atan2(q[2] - p[2], q[0] - p[0]);
          R.push(
            [box(2, H + 34, 1.9, 0, H / 2 - 16, 0), '#b8371f', { rough: 0.45, em: 0.2 }, pose(...p, h)],
            [box(2.6, 0.8, 2.5, 0, H + 1.2, 0), '#d9a83e', { metal: 0.5, em: 0.4 }, pose(...p, h)],
            [boule(0.4, 0.4, 0.4, 0, H + 2.2, 0, 10), '#ff2a18', { em: 4 }, pose(...p, h)]
          );
        }
        for (const y of [9.5, 16, H - 0.5]) {
          const A = pt(u, HW + 3.6, y),
            B = pt(u, -HW - 3.6, y),
            M = [(A[0] + B[0]) / 2, A[1], (A[2] + B[2]) / 2];
          R.push([
            box(HW * 2 + 7.2, 1.3, 1.1, 0, 0, 0),
            '#b8371f',
            { rough: 0.45, em: 0.2 },
            pose(...M, -Math.atan2(B[2] - A[2], B[0] - A[0]))
          ]);
        }
      }
      monde(R, s, 620, { cast: true });
    }
    function tunnel(s) {
      // galerie voûtée sous une butte, éclairage orange
      const a = s - 36,
        b = s + 36,
        Z = HW + 1.5,
        R = [],
        arc = u => {
          const t = u * (PI + 2.4) - 1.2;
          return t < 0 ? [Z, 3.4 + t * 2.9] : t > PI ? [-Z, 3.4 + (PI - t) * 2.9] : [Math.cos(t) * Z, 3.4 + Math.sin(t) * 4.5];
        },
        W = 23,
        haut = o => 11.6 * Math.sqrt(Math.max(0, 1 - (o / W) ** 2)) - 1;
      (T.toits ||= {}).tunnel = [a - 2, b + 2, 7.1]; // plafond, pour les caméras
      for (let u = a; u <= b; u += 6) buttes.push(mod(Math.round(u)));
      const n = Math.round((b - a) / 3),
        long = b - a,
        fin2 = ctx.level() > 1; // joints fins : ils scintilleraient sans anticrénelage
      // couleur et lumière par sommet : f(rang, colonne, ligne) -> [r, v, b, lumière, rugosité]
      const peindre = (g, nu, f) => {
        const nb = g.attributes.position.count,
          C = new Float32Array(nb * 3),
          A = new Float32Array(nb * 4);
        for (let k = 0; k < nb; k++) {
          const q = f(k % (nu + 1), Math.floor(k / (nu + 1)));
          C.set([q[0], q[1], q[2]], k * 3);
          A.set([q[3], 0, q[4], 0], k * 4);
        }
        g.setAttribute('color', new THREE.BufferAttribute(C, 3));
        g.setAttribute('aux', new THREE.BufferAttribute(A, 4));
        return g;
      };
      const LAMPE = [HW - 0.85, 6.62], // position des projecteurs dans la section
        eclat = (o, y, v) => {
          // lumière reçue par un point de la paroi : deux files de lampes au sodium, une tous les 3 m
          const w = ((v * n) % 1) - 0.45,
            f = c => 1 / (0.75 + (Math.abs(o - c * LAMPE[0]) ** 2 + (y - LAMPE[1]) ** 2) * 0.26 + w * w * 7);
          return 0.03 + 0.98 * f(1) + 0.98 * f(-1);
        },
        bruit = (i, j) => {
          const q = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
          return q - Math.floor(q);
        };
      /* Voûte de béton coffré : éclairage continu, coulures sous la clef, suie en hauteur ; en bas, panneaux émaillés que le trafic salit. */
      const NU = 46,
        NV = n * 5;
      R.push([
        peindre(
          nappe(
            (u, v) => {
              const [o, y] = arc(u);
              return pt(a + long * v, o, y);
            },
            NU,
            NV
          ),
          NU,
          (i, j) => {
            const [o, y] = arc(i / NU),
              l = eclat(o, y, j / NV),
              bande = Math.floor(j / 10),
              coulure = y > 3.5 ? 1 - 0.34 * Math.max(0, bruit(j, 3) - 0.62) * 2.6 * Math.min(1, (y - 3.5) / 2) : 1,
              age = (0.86 + 0.2 * bruit(bande, 7) + 0.07 * bruit(i, j)) * coulure;
            if (y < 1.05) return [0.075 * age, 0.055 * age, 0.038 * age, l * 0.9, 0.8];
            if (y < 3.45) {
              const sale = Math.min(1, 0.5 + (y - 1.05) * 0.3);
              return [0.52 * sale * age, 0.335 * sale * age, 0.155 * sale * age, l * 1.05, 0.24];
            }
            const suie = 1 - 0.42 * Math.min(1, Math.max(0, y - 5.6) / 2.2);
            return [0.36 * suie * age, 0.225 * suie * age, 0.1 * suie * age, l, 0.85];
          }
        )
      ]);
      // bandes qui suivent la route : [écart, bas, haut] ou tablette horizontale
      const filante = (o0, y0, o1, y1, coul, opt = {}) => R.push([nappe((u, v) => pt(a + long * v, o0 + (o1 - o0) * u, y0 + (y1 - y0) * u), 1, n), coul, opt]),
        paroi = y => (y < 3.4 ? Z - ((3.4 - y) / 2.9) * 0 : Math.cos(Math.asin(Math.min(1, (y - 3.4) / 4.5))) * Z);
      for (const c of [1, -1]) {
        // trottoir de service, bordure, caniveau couvert
        filante(c * (HW + 0.72), 0.34, c * Z, 0.34, '#6d6455', { rough: 0.95, em: 0.16 });
        filante(c * (HW + 0.72), 0, c * (HW + 0.72), 0.34, '#8b8270', { rough: 0.9, em: 0.12 });
        // joints des panneaux émaillés, filet de tête
        if (fin2) for (const y of [1.05, 1.85, 2.65]) filante(c * (Z - 0.012), y, c * (Z - 0.012), y + 0.025, '#2c2218', { rough: 0.8 });
        filante(c * (Z - 0.03), 3.4, c * (Z - 0.03), 3.52, '#8e8a80', { rough: 0.35, metal: 0.5, em: 0.2 });
        // chemin de câbles et ses gaines
        const oc = paroi(5.25) - 0.34;
        filante(c * oc, 5.2, c * (oc + 0.36), 5.2, '#4c4d4b', { rough: 0.5, metal: 0.5, em: 0.1 });
        filante(c * oc, 5.2, c * oc, 5.29, '#77766f', { rough: 0.5, metal: 0.5, em: 0.2 });
        for (const [d, y, k] of [
          [0.08, 5.25, '#17181a'],
          [0.17, 5.26, '#5a2018'],
          [0.26, 5.25, '#17181a']
        ])
          R.push([
            nappe(
              (u, v) => {
                const t = u * 2 * PI;
                return pt(a + long * v, c * (oc + d) + Math.cos(t) * 0.036, y + Math.sin(t) * 0.036 + 0.01 * Math.sin(v * 95 + d * 40));
              },
              5,
              n * 2
            ),
            k,
            { rough: 0.6 }
          ]);
        // conduite d'incendie rouge, au ras du mur
        R.push([
          nappe(
            (u, v) => {
              const t = u * 2 * PI;
              return pt(a + long * v, c * (Z - 0.13) + Math.cos(t) * 0.055, 0.62 + Math.sin(t) * 0.055);
            },
            7,
            n
          ),
          '#8c1f16',
          { rough: 0.4, em: 0.12 }
        ]);
        // joints verticaux des panneaux
        if (fin2) for (let u = a + 1.5; u < b - 0.1; u += 1.5)
          R.push([quadri(pt(u, c * (Z - 0.012), 1.05), pt(u + 0.022, c * (Z - 0.012), 1.05), pt(u + 0.022, c * (Z - 0.012), 3.4), pt(u, c * (Z - 0.012), 3.4)), '#2c2218', { rough: 0.8 }]);
      }
      // pièce droite posée contre la paroi : l le long de la route, h, p vers l'axe
      const piece = (u, o, y, l, h, p, coul, opt = {}) =>
        R.push([
          box(l, h, p, 0, 0, 0)
            .rotateY(at(u).h)
            .translate(...pt(u, o, y)),
          coul,
          opt
        ]);
      for (let k = 0; k <= n; k++) {
        const u = a + (long * k) / n;
        // joint de coffrage à chaque plot, arceau d'acier un plot sur deux
        if (k % 2 === 0)
          for (const [r0, r1, l, coul, em] of [
            [0.985, 0.985, 0.3, '#5e605a', 0.16],
            [0.985, 1, 0.3, '#33352f', 0.05]
          ])
            R.push([
              nappe(
                (x, v) => {
                  const [o, y] = arc(x),
                    q = r0 + (r1 - r0) * v,
                    w = r0 === r1 ? (v - 0.5) * l : l / 2;
                  return pt(u + w, o * q, y > 3 ? y - 8 * (1 - q) : y);
                },
                30,
                1
              ),
              coul,
              { em, metal: 0.3, rough: 0.6 }
            ]);
        else
          R.push([
            nappe(
              (x, v) => {
                const [o, y] = arc(0.17 + x * 0.66);
                return pt(u + (v - 0.5) * 0.035, o * 0.998, y - 0.012);
              },
              24,
              1
            ),
            '#2a251d',
            { rough: 1 }
          ]);
        if (k === n) continue;
        for (const c of [1, -1]) {
          // projecteur au sodium : caisson, verre, bras
          const [o, y] = [c * LAMPE[0], LAMPE[1]];
          piece(u + 1.35, o + c * 0.06, y + 0.12, 1.25, 0.16, 0.42, '#5c5d58', { rough: 0.45, metal: 0.5, em: 0.1 });
          R.push([
            quadri(pt(u + 0.78, o - c * 0.13, y + 0.035), pt(u + 1.92, o - c * 0.13, y + 0.035), pt(u + 1.92, o + c * 0.23, y + 0.035), pt(u + 0.78, o + c * 0.23, y + 0.035)),
            '#ff9a3a',
            { em: 6 }
          ]);
          for (const d of [0.95, 1.75]) piece(u + d, o + c * 0.12, y + 0.34, 0.05, 0.34, 0.05, '#3b3c39', { metal: 0.4 });
          // consoles du chemin de câbles et du tuyau, balises de bord
          piece(u + 0.3, c * (paroi(5.25) - 0.17), 5.15, 0.05, 0.06, 0.42, '#3b3c39', { metal: 0.4 });
          piece(u + 0.3, c * (Z - 0.1), 0.62, 0.05, 0.16, 0.16, '#3b3c39', { metal: 0.4 });
          if (k % 2) {
            piece(u + 0.8, c * (Z - 0.05), 0.95, 0.42, 0.16, 0.06, '#26241f', { rough: 0.5 });
            piece(u + 0.8, c * (Z - 0.09), 0.95, 0.34, 0.09, 0.02, c > 0 ? '#ffb04a' : '#ff5a3c', { em: 2.6 });
          }
        }
      }
      // accélérateurs d'air sous la voûte, par paires
      for (const u of [a + long * 0.27, a + long * 0.73])
        for (const c of [1, -1]) {
          const h = at(u).h,
            P = pt(u, c * 2.1, 7.22),
            tourne = g => g.rotateZ(PI / 2).rotateY(h).translate(...P);
          R.push(
            [tourne(new THREE.CylinderGeometry(0.4, 0.4, 2.7, 18, 1, true)), '#8f9088', { rough: 0.4, metal: 0.4, em: 0.14 }],
            [[1, -1].map(q => tourne(new THREE.CylinderGeometry(q > 0 ? 0.33 : 0.44, q > 0 ? 0.44 : 0.33, 0.24, 18, 1, true).translate(0, q * 1.43, 0))), '#c9a02c', { rough: 0.45, em: 0.2 }],
            [[1, -1].map(q => tourne(new THREE.CylinderGeometry(0.39, 0.39, 0.02, 18).translate(0, q * 1.12, 0))), '#0b0b0a', { rough: 1 }],
            [[1, -1].flatMap(q => serie(5, i => tourne(box(0.7, 0.02, 0.12, 0, 0, 0).rotateX(0.5).rotateY((i * PI) / 5).translate(0, q * 1.16, 0)))), '#6d6e68', { metal: 0.5, rough: 0.4 }],
            [tourne(new THREE.CylinderGeometry(0.12, 0.12, 2.5, 10)), '#4a4b47', { rough: 0.5 }]
          );
          for (const d of [-0.9, 0.9]) piece(u + d, c * 2.1, 7.62, 0.08, 0.3, 0.5, '#3b3c39', { metal: 0.4 });
        }
      // postes de secours : armoire rouge, téléphone, enseigne verte ; plaques de distance
      for (let k = 0; k < 4; k++) {
        const u = a + 10 + k * 17,
          c = k % 2 ? 1 : -1;
        piece(u, c * (Z - 0.1), 1.45, 1.5, 1.15, 0.2, '#a3a59c', { rough: 0.35, metal: 0.4, em: 0.2 });
        piece(u - 0.38, c * (Z - 0.22), 1.45, 0.62, 1.0, 0.04, '#b5261a', { rough: 0.35, em: 0.3 });
        piece(u + 0.38, c * (Z - 0.22), 1.45, 0.62, 1.0, 0.04, '#d8d2c0', { rough: 0.35, em: 0.3 });
        piece(u - 0.14, c * (Z - 0.26), 1.45, 0.05, 0.16, 0.04, '#d9d9d2', { metal: 0.7, rough: 0.3 });
        piece(u + 0.38, c * (Z - 0.25), 1.62, 0.3, 0.3, 0.03, '#1f7a4a', { em: 0.7 });
        piece(u, c * (Z - 0.3), 2.42, 1.3, 0.42, 0.34, '#17573a', { em: 0.5 });
        piece(u, c * (Z - 0.48), 2.42, 1.16, 0.3, 0.02, '#3dff9a', { em: 1.5 });
        piece(u - 0.3, c * (Z - 0.5), 2.42, 0.2, 0.2, 0.02, '#f4fff8', { em: 2 });
        piece(u + 0.18, c * (Z - 0.5), 2.42, 0.5, 0.07, 0.02, '#f4fff8', { em: 2 });
        R.push([boule(0.09, 0.11, 0.09, ...pt(u, c * (Z - 0.2), 2.78), 9), '#ff3a24', { em: 3 }]);
        piece(u + 8.5, -c * (Z - 0.03), 2.25, 0.9, 0.36, 0.03, '#1d5a3c', { rough: 0.4, em: 0.4 });
        piece(u + 8.5, -c * (Z - 0.05), 2.25, 0.62, 0.05, 0.02, '#f2f4ee', { em: 0.6 });
      }
      for (const [u, e] of [
        [a, -1],
        [b, 1]
      ]) {
        // mur de tête en pierre, avec couronnement et enseigne
        const bas = o => (Math.abs(o) < Z ? 3.4 + 4.5 * Math.sqrt(1 - (o / Z) ** 2) : -9),
          top = o => Math.max(-8.5, haut(o * 0.97) + 1.1);
        for (const d of [0, e * 1])
          R.push([
            nappe(
              (x, v) => {
                const o = (x - 0.5) * 2 * (W - 0.5),
                  y0 = bas(o),
                  y1 = Math.max(y0, top(o));
                return pt(u + d, o, y0 + (y1 - y0) * v);
              },
              92,
              3
            ),
            '#4b4e4a',
            { rough: 1, em: 0.08 }
          ]);
        const ry = at(u).h,
          blocs = [[], [], []];
        for (let y = -3, n = 0; y < 12; y += 0.92, n++)
          for (let o = -W + (n % 2 ? 0.95 : 0); o < W; o += 1.9) {
            if (y + 0.9 > top(Math.min(W - 1, Math.abs(o) + 0.9)) || y < bas(Math.max(0, Math.abs(o) - 0.95)) + 0.75) continue; // l'arc et les piédroits couvrent le reste
            blocs[(r() * 3) | 0].push(
              box(0.3 + r() * 0.22, 0.84, 1.8, 0, 0, 0)
                .rotateY(ry)
                .translate(...pt(u + e, o, y + 0.44))
            );
          }
        blocs.forEach((b, k) => b.length && R.push([b, ['#85897f', '#74786f', '#969a8f'][k], { rough: 1, em: 0.08 }]));
        R.push([
          nappe(
            (x, v) => {
              const o = (x - 0.5) * 2 * (W - 0.5);
              return pt(u + e * v, o, top(o));
            },
            60,
            1
          ),
          '#b0b4aa',
          { em: 0.1 }
        ]);
        // arc de tête : claveaux taillés en coin, puis piédroits à refends
        const arete = (t, q) => [Math.cos(t) * (Z + q), 3.4 + Math.sin(t) * (4.5 + q)];
        for (let k = 0; k < 19; k++) {
          const clef = k === 9,
            j0 = 0.004,
            t0 = PI * (k / 19 + j0 / 2),
            t1 = PI * ((k + 1) / 19 - j0 / 2),
            ext = clef ? 1.42 : k % 2 ? 1.16 : 1.28,
            sail = clef ? 1.72 : 1.42 + r() * 0.05,
            A = [arete(t0, -0.06), arete(t1, -0.06), arete(t1, ext), arete(t0, ext)],
            f = A.map(q => pt(u + e * sail, ...q)),
            d = A.map(q => pt(u, ...q)),
            g = [quadri(...f), ...[0, 1, 2, 3].map(q => quadri(f[q], f[(q + 1) % 4], d[(q + 1) % 4], d[q]))];
          R.push([g, clef ? '#c4b58c' : ['#a9ada3', '#9a9e94', '#b3b6ac'][(k * 5) % 3], { rough: 1, em: 0.11 }]);
        }
        for (const c of [1, -1])
          for (let k = 0; k < 7; k++) {
            const y = -0.95 + k * 0.625,
              l = k % 2 ? 1.05 : 1.4;
            R.push([
              box(1.36 + r() * 0.05, 0.59, l, 0, 0, 0)
                .rotateY(ry)
                .translate(...pt(u + e * 0.68, c * (Z - 0.05 + l / 2), y)),
              ['#a2a69c', '#94988e', '#adb0a6'][(k * 4 + (c > 0 ? 1 : 0)) % 3],
              { rough: 1, em: 0.1 }
            ]);
          }
        // balises rayées jaune et noir de part et d'autre de l'entrée
        for (const c of [1, -1]) {
          const o = c * (Z + 0.55);
          R.push([box(0.05, 2.1, 0.5, 0, 0, 0).rotateY(ry).translate(...pt(u + e * 1.42, o, 1.75)), '#17181a', { rough: 0.5 }]);
          for (let k = 0; k < 5; k++) {
            const y = 0.82 + k * 0.4;
            R.push([quadri(pt(u + e * 1.45, o - 0.23, y), pt(u + e * 1.45, o + 0.23, y + c * 0.22 + 0.1), pt(u + e * 1.45, o + 0.23, y + c * 0.22 + 0.3), pt(u + e * 1.45, o - 0.23, y + 0.2)), '#f2b91e', { rough: 0.4, em: 0.35 }]);
          }
        }
        // lierre qui retombe du couronnement, mousse au pied des pierres
        const feuilles = [[], [], []],
          feuille = (o, y, q, t) => {
            const c0 = Math.cos(t) * q,
              s0 = Math.sin(t) * q,
              z = u + e * (1.44 + r() * 0.16);
            return quadri(pt(z, o - c0, y - s0), pt(z + e * 0.05, o + s0 * 0.7, y - c0 * 0.7), pt(z, o + c0, y + s0), pt(z + e * 0.03, o - s0 * 0.7, y + c0 * 0.7));
          };
        for (let k = 0; k < 26; k++) {
          const o0 = (r() * 2 - 1) * (W - 2.5),
            L = 0.7 + r() * r() * 4.2;
          let o = o0;
          for (let y = top(o0) + 0.1, i = 0; y > top(o0) - L; y -= 0.13, i++) {
            o += (r() - 0.5) * 0.16;
            if (y < bas(o) + 1.5 && Math.abs(o) < Z + 1.4) break;
            for (let q = 0; q < 2; q++) feuilles[(r() * 3) | 0].push(feuille(o + (r() - 0.5) * 0.34, y + (r() - 0.5) * 0.12, 0.07 + r() * 0.07, r() * 6));
          }
        }
        feuilles.forEach((F, k) => F.length && R.push([F, ['#2f5a28', '#41702f', '#254a26'][k], { rough: 0.7, em: 0.1, wind: 0.012 }]));
        if (e < 0) {
          const q = at(u);
          texte(7, { ...q, x: q.x - Math.cos(q.h) * 1.5, y: q.y - Math.sin(q.h) * 1.5 }, 0, 10.2, 0, FACE, 5.6, 1.35);
        }
        for (const c of [1, -1]) R.push([boule(0.4, 0.3, 0.4, ...pt(u + e * 1.2, c * (Z + 1.6), 4.6), 9), '#ff9630', { em: 4 }]);
      }
      monde(R, s, 420);
      const g = nappe(
        (u, v) => {
          const o = (u - 0.5) * 2 * W,
            p = pt(a + (b - a) * v, o, haut(o) + 0.45 * Math.sin(o * 0.9 + v * 21) * (Math.abs(o) < W - 3 ? 1 : 0)),
            z = ground(p[0], -p[2]);
          if (Math.abs(o) > Z + 2) p[1] = Math.max(p[1], z + 0.1 - (Math.abs(o) > W - 2 ? 2 : 0));
          return p;
        },
        34,
        30
      );
      g.setAttribute('creux', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
      monde(g, s, 420, {}, Decor.matiereTerre || mt.terre);
      for (let u = a; u <= b; u += 7)
        for (const c of [1, -1]) {
          const p = at(u, c * (HW + 9));
          occupy(p.x, p.y, 7);
        }
    }
    function telepherique() {
      // une ligne qui enjambe la route entre le bas et le haut du col
      if (T.Z[hautZ] - T.Z[basZ] < 40) return;
      let best = null;
      const sag = (a, b, u) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u - 12.8 * u * (1 - u)];
      // pylônes d'une ligne A-B, posés hors des routes ; null si le câble passe à moins de 9 m d'une route sous les cabines
      const pylones = (A, B, l, haut) => {
        const P = [],
          np = Math.round(l / 95);
        for (let k = 0; k <= np; k++) {
          let t = k / np,
            e = 0;
          const lieu = u => [A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u],
            bon = u => {
              const [x, y] = lieu(u);
              return loin(x, y, HW + 5) && libre(x, y, 2);
            };
          if (k && k < np) {
            while (e < 0.11 && !bon(t + e)) e = e > 0 ? -e : -e + 0.012;
            if (Math.abs(e) >= 0.11) continue;
          }
          t += e;
          const [x, y] = lieu(t);
          P.push({ t, x, y, z: A.z + (B.z - A.z) * t + (k && k < np ? haut : 8), sol: ground(x, y) });
        }
        for (let k = 0; k < P.length - 1; k++)
          for (let u = 0; u <= 1; u += 0.04) {
            const [x, y, z] = sag(P[k], P[k + 1], u);
            for (let i = 0; i < N; i += 4)
              if (z - 5.4 < T.Z[i] + 9 && Math.abs(T.X[i] - x) < HW + 9 && Math.abs(T.Y[i] - y) < HW + 9) return null;
            // la butte d'un tunnel monte à 12 m et s'étend sur 23 m de chaque côté
            for (const i of buttes) if (z - 5.4 < T.Z[i] + 15 && Math.hypot(T.X[i] - x, T.Y[i] - y) < 30) return null;
            if (u && u < 1 && z - 5.4 < ground(x, y) + 1 && u > 0.12 && u < 0.88) return null;
          }
        return P;
      };
      for (let k = 0; k < 900; k++) {
        const i = Math.floor(80 + r() * (fin - 160)),
          j = Math.floor(80 + r() * (fin - 160)),
          A = at(i, (k % 2 ? 1 : -1) * (HW + 15)),
          B = at(j, (k % 3 ? 1 : -1) * (HW + 15)),
          l = Math.hypot(A.x - B.x, A.y - B.y);
        if (
          l < 260 ||
          l > 520 ||
          A.z > B.z ||
          !loin(A.x, A.y, HW + 12) ||
          !loin(B.x, B.y, HW + 12) ||
          !libre(A.x, A.y, 7) ||
          !libre(B.x, B.y, 7)
        )
          continue;
        let min = 0;
        for (let t = 0.06; t < 0.95; t += 0.04) {
          const z = ground(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t) - (A.z + (B.z - A.z) * t);
          min = Math.max(min, z);
        }
        const n = min + Math.abs(l - 400) * 0.02;
        if (best && n >= best.n) continue;
        const P = pylones(A, B, l, min + 21);
        if (P) best = { A, B, l, n, P };
      }
      if (!best) return;
      const { A, B, l, P } = best,
        R = [],
        h = Math.atan2(B.y - A.y, B.x - A.x),
        lat = [-Math.sin(h), Math.cos(h)];
      lieux.push('téléphérique:' + (l | 0) + 'm');
      for (const p of P) {
        const w = pose(p.x, 0, -p.y, h),
          H = p.z - p.sol;
        occupy(p.x, p.y, 4);
        for (const [a, b] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1]
        ])
          R.push([barre([a * 1.7, p.sol - 3, b * 1.7], [a * 0.5, p.z, b * 0.5], 0.16, 7), '#6f8296', { em: 0.2, metal: 0.3 }, w]);
        for (let y = 2; y < H; y += 3.4) {
          const e = 1.7 - (1.2 * y) / H;
          R.push([
            [
              box(e * 2, 0.1, 0.1, 0, p.sol + y, e),
              box(e * 2, 0.1, 0.1, 0, p.sol + y, -e),
              box(0.1, 0.1, e * 2, e, p.sol + y, 0),
              box(0.1, 0.1, e * 2, -e, p.sol + y, 0)
            ],
            '#6f8296',
            { em: 0.2 },
            w
          ]);
        }
        R.push(
          [box(1.6, 0.5, 7, 0, p.z, 0), '#6f8296', { em: 0.2 }, w],
          [boule(0.3, 0.3, 0.3, 0, p.z + 0.8, 0, 8), '#ff2a18', { em: 4 }, w]
        );
      }
      for (let k = 0; k < P.length - 1; k++)
        for (const c of [3, -3]) {
          const Q = [];
          for (let i = 0; i <= 10; i++) {
            const [x, y, z] = sag(P[k], P[k + 1], i / 10);
            Q.push([x + lat[0] * c, z, -(y + lat[1] * c)]);
          }
          R.push([tuyau(Q, 0.06, 4, 14), '#9fb0c0', { em: 0.3 }]);
        }
      for (const p of [P[0], P[P.length - 1]]) {
        const w = pose(p.x, p.sol, -p.y, h);
        R.push(
          [box(9, 14, 10, 0, -5.4, 0), SOCLE, { rough: 1, em: 0.06 }, w],
          [deux(s => box(8, 4, 0.3, 0, 3.4, s * 4.6)), '#d5c6a8', { em: 0.2 }, w],
          [[-2.4, 0, 2.4].flatMap(x => deux(s => box(1.7, 1.8, 0.1, x, 3.6, s * 4.78))), '#ffcf8a', { em: 1.7 }, w],
          ...petitToit(10.6, 12, 8.8, 2.2).map(q => [...q.slice(0, 2), q[2] || {}, w])
        );
      }
      const g = fondre(R),
        m = add(g, mt.m);
      m.frustumCulled = true;
      const nc = 8,
        cab = many(
          cabineTel(),
          mt.m,
          Array.from({ length: nc }, () => ({ x: A.x, y: A.y, z: A.z, c: uni }))
        );
      cab.userData.mobile = true;
      const M = new THREE.Matrix4(),
        Q = new THREE.Quaternion(),
        E = new THREE.Euler(),
        V = new THREE.Vector3(),
        U = new THREE.Vector3(1.15, 1.15, 1.15);
      tick(t => {
        for (let i = 0; i < nc; i++) {
          const retour = i % 2,
            u0 = (t * 0.0135 + Math.floor(i / 2) / (nc / 2)) % 1,
            u = retour ? 1 - u0 : u0;
          let k = 0;
          while (k < P.length - 2 && P[k + 1].t < u) k++;
          const [x, y, z] = sag(P[k], P[k + 1], Math.min(1, Math.max(0, (u - P[k].t) / (P[k + 1].t - P[k].t)))),
            c = retour ? 3 : -3;
          cab.setMatrixAt(
            i,
            M.compose(V.set(x + lat[0] * c, z, -(y + lat[1] * c)), Q.setFromEuler(E.set(Math.sin(t * 0.8 + i) * 0.04, h, 0)), U)
          );
        }
        cab.instanceMatrix.needsUpdate = true;
      });
    }

    /* ----- assemblage ----- */
    {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(textes.p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(textes.u, 2));
      g.setIndex(textes.i);
      g.computeVertexNormals();
      add(g, enseignes(ctx), { noRecv: 1 });
    }
    if (Decor.souffle()) yield; if (rizieres.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(rizieres.p, 3));
      g.setIndex(rizieres.i);
      g.computeVertexNormals();
      add(g, eauPlate(), { noRecv: 1 });
    }
    let vu = -1;
    tick(t => {
      if (t < vu && t > vu - 1) return;
      vu = t + 0.15;
      const c = cameras();
      for (const [m, x, y, d] of solides) m.visible = c.some(q => Math.hypot(q.x - x, q.z + y) < d) && ctx.vu(x, y, 60);
      for (const [m, L, R, d] of lots) {
        m.visible = L.some(q => c.some(a => Math.hypot(a.x - q.x, a.z + q.y) < d) && ctx.vu(q.x, q.y, R));
        const o = m.userData;
        o.ombre ??= m.castShadow; // l'ombre ne coûte que de près
        if (o.ombre) m.castShadow = L.some(q => c.some(a => Math.hypot(a.x - q.x, a.z + q.y) < 80 + R));
      }
    });
    if (World.log) console.warn('moments :', lieux.join(' '), 'neige', S.neige | 0);
  });
  // Quadrilatère isolé, sommets dans le sens direct ; normale vers le haut si possible
  function quadri(a, b, c, d) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    if (g.attributes.normal.array[1] < -0.5) {
      g.setIndex([0, 2, 1, 0, 3, 2]);
      g.computeVertexNormals();
    }
    return g;
  }
  // Soude des nappes d'eau (position, uv, index) en une seule géométrie
  function souder(L) {
    const p = [],
      u = [],
      n = [],
      id = [];
    for (const g of L) {
      const b = p.length / 3,
        a = g.attributes;
      g.computeVertexNormals();
      for (const v of a.position.array) p.push(v);
      for (const v of a.uv.array) u.push(v);
      for (const v of g.attributes.normal.array) n.push(v);
      for (const i of g.index.array) id.push(b + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setIndex(id);
    return g;
  }
  const damier = () =>
    Decor.matter({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0.55 });
  let matEauPlate = null;
  const eauPlate = () =>
    matEauPlate ||
    (matEauPlate = new THREE.MeshStandardMaterial({
      color: 0x16283c,
      roughness: 0.06,
      metalness: 0.6,
      envMapIntensity: 1.6,
      side: THREE.DoubleSide,
      emissive: 0x0a1a2c
    }));
}
