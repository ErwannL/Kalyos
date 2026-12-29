/* Pieds d'immeubles de Tokyo : les murs nus du rez-de-chaussée (pignons, dents creuses, façades sans boutique) reçoivent ce qu'on y voit
   en vrai : portes de service, compteurs, climatiseurs, fenêtres à barreaux, gaines, tuyaux, affiches, caisses, sacs, pots de fleurs.
   Aucune matière nouvelle à compiler : tout passe par Decor.matter() et par la matière additive des taches de lumière.
   Repère d'un module : x le long du mur, y vers le haut, z vers l'extérieur ; z = 0 au nu du mur. */
(() => {
  const PI = Math.PI, PAS = 2.7, HAUT = 4.2; // largeur d'un module, hauteur du rez-de-chaussée
  const box = (l, h, p, x, y, z) => new THREE.BoxGeometry(l, h, p).translate(x, y, z);
  const tube = (r, h, x, y, z, n = 8, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n).translate(x, y + h / 2, z);
  const couche = (r, l, x, y, z, n = 8) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(PI / 2).translate(x, y, z); // le long du mur
  const face = (r, p, x, y, z, n = 14) => new THREE.CylinderGeometry(r, r, p, n).rotateX(PI / 2).translate(x, y, z); // disque tourné vers la rue
  const chemin = (pts, r, n = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .08), pts.length * 5, r, n);
  const serie = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();

  const ACIER = ['#8a9099', { rough: .42, metal: .55 }], SOMBRE = ['#2b2f36', { rough: .55, metal: .3 }], CREME = ['#c9c6bb', { rough: .6 }], ALU = ['#b4bac0', { rough: .35, metal: .7 }];
  const p = (geo, [c, o]) => [geo, c, o];

  /* ---------- modules ---------- */
  // Groupe extérieur de climatiseur : capot, grille devant l'hélice, pattes, tuyaux isolés
  const clim = (x, y, z = .3) => [
    p(box(.86, .6, .32, x, y + .3, z), CREME),
    [face(.23, .02, x - .12, y + .3, z + .165, 18), '#14171b', { rough: .8 }],
    p(serie(3, i => new THREE.TorusGeometry(.07 + i * .075, .008, 4, 18).translate(x - .12, y + .3, z + .18)), ACIER),
    p([box(.012, .46, .012, x - .12, y + .3, z + .185), box(.46, .012, .012, x - .12, y + .3, z + .185)], ACIER),
    p(serie(5, i => box(.2, .02, .012, x + .29, y + .16 + i * .07, z + .165)), ['#8f8d84', { rough: .7 }]),
    p([box(.06, .06, .42, x - .3, y - .03, z - .02), box(.06, .06, .42, x + .3, y - .03, z - .02)], SOMBRE),
  ];
  const MODULES = {
    // Porte de service : encadrement, vantail, hublot, serrure, marche, auvent et applique allumée
    porte: () => [
      p([box(.09, 2.2, .14, -.53, 1.22, .05), box(.09, 2.2, .14, .53, 1.22, .05), box(1.15, .09, .14, 0, 2.33, .05)], SOMBRE),
      [box(.98, 2.12, .06, 0, 1.19, .03), '#ffffff', { tint: 1, rough: .55, metal: .15 }],
      [[box(.7, .75, .02, 0, .72, .065), box(.7, .02, .03, 0, 1.12, .07)], '#ffffff', { tint: 1, rough: .5, metal: .15 }],
      [box(.3, .46, .02, 0, 1.72, .066), '#ffcf8e', { em: 1.1, rough: .3 }],
      p([box(.36, .03, .03, 0, 1.97, .07), box(.36, .03, .03, 0, 1.47, .07), box(.025, .5, .03, 0, 1.72, .08)], SOMBRE),
      p([box(.05, .16, .05, .39, 1.12, .08), couche(.014, .13, .34, 1.14, .12)], ALU),
      [[box(1.35, .13, .5, 0, .065, .26)], '#7b7c80', { rough: .95 }],
      p([box(1.4, .05, .7, 0, 2.62, .35), box(1.4, .1, .03, 0, 2.6, .69)], SOMBRE),
      p([chemin([[-.6, 2.35, .02], [-.6, 2.6, .55]], .015), chemin([[.6, 2.35, .02], [.6, 2.6, .55]], .015)], ACIER),
      p([box(.12, .2, .1, .82, 2.1, .05)], SOMBRE), [new THREE.SphereGeometry(.085, 10, 8).translate(.82, 2.06, .15), '#ffd9a0', { em: 4.5 }],
      [box(.1, .16, .03, .78, 1.35, .02), '#d9dbd8', { rough: .5 }], [box(.03, .03, .01, .78, 1.38, .04), '#4dff88', { em: 2 }],
      [box(.62, .42, .02, 0, .02, 1.0).rotateX(0), '#3a2f2a', { rough: 1 }],
    ],
    // Compteurs de gaz et d'électricité, conduites qui remontent
    compteurs: () => [
      ...serie(3, i => { const x = -.75 + i * .52; return [p([box(.34, .4, .2, x, 1.15, .16), box(.24, .1, .16, x, 1.4, .16)], CREME), [face(.085, .02, x, 1.2, .27), '#1a1d20', { rough: .3 }], p([chemin([[x - .1, 1.44, .16], [x - .1, 1.62, .16], [x - .1, 1.72, .08]], .022), chemin([[x + .1, 1.44, .16], [x + .1, 1.6, .16], [x + .1, 1.72, .08]], .022)], ['#a98d4a', { rough: .5, metal: .4 }])]; }),
      p(couche(.035, 1.75, -.22, 1.75, .08), ['#a98d4a', { rough: .5, metal: .4 }]), p(tube(.035, 1.7, -1.1, .05, .08), ['#a98d4a', { rough: .5, metal: .4 }]),
      p([box(.62, .82, .2, .95, 1.55, .11), box(.56, .02, .02, .95, 1.55, .215)], ['#8d9590', { rough: .5, metal: .2 }]), p(box(.03, .1, .03, 1.18, 1.62, .22), SOMBRE),
      [box(.18, .13, .01, .85, 1.78, .216), '#f0c428', { rough: .6 }],
      p([tube(.028, 2.2, .8, 1.96, .06, 6), tube(.028, 2.2, .92, 1.96, .06, 6), tube(.022, 2.2, 1.04, 1.96, .06, 6)], ACIER),
      p(serie(3, i => box(.36, .04, .03, .92, 2.3 + i * .7, .06)), SOMBRE),
    ],
    climatiseurs: () => [
      ...clim(-.5, .22), ...clim(-.5, 1.05), ...clim(.55, .22),
      p([chemin([[-.02, 1.3, .22], [.08, 1.45, .1], [.08, 2.6, .07], [.08, 4.1, .07]], .05), chemin([[-.02, .5, .22], [.2, .7, .1], [.2, 2.6, .07], [.2, 4.1, .07]], .045)], ['#bdb8a8', { rough: .9 }]),
      p(serie(4, i => box(.34, .035, .03, .14, 1.5 + i * .72, .1)), SOMBRE), p([box(1.0, .08, .46, -.5, .08, .28), box(1.0, .08, .46, .55, .08, .28)], ['#77787c', { rough: 1 }]),
    ],
    // Fenêtre basse en verre dépoli, éclairée, derrière ses barreaux
    fenetre: () => [
      [box(1.5, .95, .03, 0, 1.75, .015), '#ffffff', { tint: 1, em: .62, rough: .35 }],
      p([box(1.66, .08, .16, 0, 2.27, .06), box(1.76, .09, .24, 0, 1.23, .1), box(.08, .96, .12, -.79, 1.75, .05), box(.08, .96, .12, .79, 1.75, .05), box(.05, .95, .06, 0, 1.75, .04)], ALU),
      p([...serie(9, i => box(.022, 1.05, .022, -.72 + i * .18, 1.75, .2)), box(1.6, .03, .03, 0, 2.22, .2), box(1.6, .03, .03, 0, 1.28, .2), box(.03, .03, .2, -.75, 2.22, .1), box(.03, .03, .2, .75, 2.22, .1)], SOMBRE),
      [[box(.16, .3, .02, -.45, 1.45, .034), box(.1, .22, .02, -.25, 1.41, .034), box(.13, .26, .02, .4, 1.43, .034)], '#4a3a30', { em: .25 }], // flacons derrière la vitre
      ...serie(3, i => { const x = -.55 + i * .5; return [[tube(.1, .18, x, 1.28, .33, 8, .13), '#a5583a', { rough: .9 }], [serie(5, k => new THREE.ConeGeometry(.05, .26, 4).rotateZ((k - 2) * .4).translate(x + (k - 2) * .05, 1.56, .33)), '#3f7d3c', { rough: .9, wind: .006 }]]; }),
      p(box(1.6, .03, .24, 0, 1.27, .33), SOMBRE),
    ],
    // Hotte de cuisine : gros conduit carré, ventilateur, coulures
    hotte: () => [
      p([box(.62, 1.9, .5, .1, 3.25, .27), box(1.1, .5, .62, -.1, 2.1, .33)], ALU), p(serie(4, i => box(.68, .05, .56, .1, 2.5 + i * .5, .27)), ACIER),
      [face(.2, .03, -.3, 2.1, .65), '#101215', { rough: .9 }], p(serie(4, i => box(.42, .02, .02, -.3, 1.98 + i * .08, .67)), ACIER),
      p([box(.5, .72, .34, .95, .5, .2), box(.52, .05, .36, .95, .88, .2)], ['#a0a5a6', { rough: .5, metal: .3 }]), p([tube(.12, 1.05, -.8, 0, .22, 12), tube(.12, 1.05, -.5, 0, .22, 12)], ['#9ba39d', { rough: .4, metal: .4 }]),
      p([tube(.06, .1, -.8, 1.05, .22), tube(.06, .1, -.5, 1.05, .22), chemin([[-.8, 1.12, .22], [-.7, 1.4, .12], [-.55, 1.7, .05]], .015)], SOMBRE), p(box(.8, .03, .03, -.65, .75, .36), ACIER),
      [box(.5, .9, .01, .1, 1.35, .01), '#2a211a', { rough: .5 }],
    ],
    // Rideau de garage
    rideau: () => [
      [serie(17, i => box(2.1, .14, .05, 0, .13 + i * .148, .02).rotateX(.0)), '#ffffff', { tint: 1, rough: .5, metal: .35, crease: .95 }], p(serie(17, i => box(2.1, .015, .06, 0, .2 + i * .148, .025)), SOMBRE),
      p([box(.12, 2.75, .2, -1.1, 1.37, .08), box(.12, 2.75, .2, 1.1, 1.37, .08), box(2.36, .4, .42, 0, 2.86, .2)], ACIER), p([box(.3, .05, .06, 0, .3, .06), box(2.1, .08, .08, 0, .05, .04)], SOMBRE),
      [box(.5, .34, .01, .55, 1.75, .058), '#e8e2cf', { rough: .8 }], [[box(.36, .04, .012, .55, 1.83, .06), box(.36, .03, .012, .55, 1.75, .06), box(.26, .03, .012, .5, 1.68, .06)], '#b02a24', { rough: .8 }],
    ],
    // Affiches superposées et cadre d'annonces
    affiches: () => {
      const T = [['#b8322c', '#f3e6c8', '#2a1a18'], ['#1f5f8a', '#e9eef0', '#f0c23a'], ['#e0d6bd', '#b0382e', '#2b2b30'], ['#25704e', '#f2ead2', '#d8482e'], ['#d9a52e', '#3a2320', '#f4efe2'], ['#6a4a8a', '#f0d9e6', '#f0c23a']];
      return [...T.flatMap(([a, b, c], i) => { const x = -1.02 + (i % 3) * .62 + (i > 2 ? .1 : 0), y = i < 3 ? 1.95 : 1.12, w = .54, h = .76, z = .012 + (i % 2) * .006, t = [.02, -.03, .015, -.02, .04, -.01][i], P = (l, hh, u, v, e) => new THREE.BoxGeometry(l, hh, .006).translate(u, v, z + e).applyMatrix4(new THREE.Matrix4().makeRotationZ(t)).translate(x, y, 0);
        return [[P(w, h, 0, 0, 0), a, { rough: .75 }], [[P(w * .8, h * .3, 0, h * .12, .004), P(w * .55, .03, -.04, -h * .22, .004), P(w * .7, .025, 0, -h * .3, .004)], b, { rough: .75 }], [new THREE.CylinderGeometry(.11, .11, .006, 16).rotateX(PI / 2).translate(.06, h * .1, z + .008).translate(x, y, 0), c, { rough: .75 }]]; }),
        p([box(.72, .98, .07, 1.0, 1.55, .035)], SOMBRE), [box(.62, .88, .02, 1.0, 1.55, .075), '#fff0d2', { em: .85 }], [[box(.44, .22, .01, 1.0, 1.78, .088), box(.44, .03, .01, 1.0, 1.55, .088), box(.36, .03, .01, .96, 1.47, .088), box(.4, .03, .01, .98, 1.39, .088)], '#8a2f3a', { em: .3 }]];
    },
    // Boîtes aux lettres et interphone d'un petit immeuble, sous un tube
    lettres: () => [
      p(box(1.6, 1.02, .24, 0, 1.4, .12), ALU), p(serie(12, i => box(.36, .28, .02, -.585 + (i % 4) * .39, 1.72 - (i / 4 | 0) * .32, .245)), ['#8f979f', { rough: .35, metal: .6 }]),
      [serie(12, i => box(.24, .025, .012, -.585 + (i % 4) * .39, 1.79 - (i / 4 | 0) * .32, .257)), '#0d0f12', {}], [serie(12, i => box(.1, .045, .01, -.66 + (i % 4) * .39, 1.68 - (i / 4 | 0) * .32, .257)), '#efe9d6', { rough: .8 }],
      p(box(1.5, .07, .14, 0, 2.12, .1), SOMBRE), [couche(.028, 1.36, 0, 2.07, .14), '#eaf4ff', { em: 4 }],
      [[box(.2, .11, .01, -.2, 1.69, .27), box(.16, .1, .01, .22, 1.37, .27)], '#f4efe2', { rough: .8 }], // courrier qui dépasse
    ],
  };
  // Au pied des murs, posé au sol
  const SOL = {
    // sacs, bacs de tri, balai
    poubelles: () => [
      ...[[-.75, '#3a6f9c'], [-.1, '#4f7d49']].flatMap(([x, c]) => [[[box(.5, .82, .5, x, .45, .34)], c, { rough: .6 }], [[box(.56, .07, .58, x, .9, .35), box(.42, .04, .05, x, .95, .6)], c, { rough: .5 }], p([couche(.07, .5, x, .07, .14)], SOMBRE)]),
      ...[[.55, .3, .27, '#23262b'], [.95, .34, .24, '#d8dcdb'], [.75, .62, .22, '#23262b']].map(([x, z, r, c]) => [[new THREE.SphereGeometry(r, 9, 7).scale(1, .86, .95).translate(x, r * .8, z), new THREE.ConeGeometry(.07, .16, 6).translate(x, r * 1.72, z)], c, { rough: .35, crease: .9 }]),
      p(tube(.014, 1.35, 1.25, .1, .1), ['#b98f60', { rough: .8 }]), [box(.26, .22, .06, 1.25, .14, .12), '#c9a34e', { rough: 1 }],
    ],
    // casiers à bouteilles et cartons
    caisses: () => [
      ...[[-.8, 0, '#c9a227'], [-.8, 1, '#b5382c'], [-.8, 2, '#c9a227'], [-.3, 0, '#b5382c'], [-.3, 1, '#2f6a9a']].flatMap(([x, k, c]) => { const y = k * .32; return [[[box(.46, .28, .03, x, y + .15, .5), box(.46, .28, .03, x, y + .15, .16), box(.03, .28, .34, x - .22, y + .15, .33), box(.03, .28, .34, x + .22, y + .15, .33), box(.46, .02, .34, x, y + .03, .33)], c, { rough: .5 }], [[box(.2, .07, .006, x, y + .2, .518)], '#efe9da', { rough: .7 }]]; }),
      [serie(6, i => tube(.04, .3, -.95 + (i % 3) * .15, .68, .26 + (i / 3 | 0) * .15, 7, .018)), '#4a2f1a', { rough: .15 }],
      ...[[.5, 0, .55, .42], [.42, .42, .46, .34], [1.05, 0, .42, .5]].flatMap(([x, y, l, h]) => [[box(l, h, .42, x, y + h / 2, .33), '#a67c4e', { rough: .95 }], [[box(.06, h + .004, .424, x, y + h / 2, .33)], '#cdb084', { rough: .5 }]]),
    ],
    // pots de fleurs dépareillés, comme devant toutes les maisons de Tokyo
    pots: () => [[-1, .15, .34, '#a5583a'], [-.62, .12, .26, '#5a6f86'], [-.2, .18, .36, '#8c8f8a'], [.3, .13, .28, '#a5583a'], [.66, .16, .3, '#e0dccf'], [1.08, .12, .24, '#3f4a55']].flatMap(([x, r, h, c], i) => [
      [[tube(r * .75, h, x, 0, .28, 10, r)], c, { rough: .8 }], [new THREE.CylinderGeometry(r * .88, r * .88, .02, 10).translate(x, h - .01, .28), '#2b2018', { rough: 1 }],
      [serie(9 + i % 3 * 3, k => { const a = k * 2.4, e = .14 + (k % 4) * .1, l = .22 + (i % 3) * .09; return new THREE.ConeGeometry(.045, l, 4).scale(1, 1, .35).rotateX(e * 2.2).translate(0, l * .45, e * .35).rotateY(a).translate(x, h + (k % 3) * .06 * (1 + i % 2 * 2), .28); }), ['#3c7a3a', '#5a9444', '#2f6a42'][i % 3], { rough: .85, wind: .008 }],
      ...(i % 2 ? [[serie(6, k => new THREE.SphereGeometry(.035, 5, 4).translate(x + Math.cos(k * 2.1) * r * .9, h + .16 + (k % 3) * .05, .28 + Math.sin(k * 2.1) * r * .9)), ['#e86a8a', '#f2d04a', '#f4f0ea'][i % 3], { rough: .7 }]] : [])]),
    velo: () => {
      const roue = x => [new THREE.TorusGeometry(.33, .022, 5, 22).translate(x, .35, .3)], T = (a, b, r = .017) => chemin([[...a, .3], [...b, .3]], r, 5), R = x => serie(8, i => box(.62, .006, .006, 0, 0, 0).rotateZ(i * PI / 8).translate(x, .35, .3));
      return [p([...roue(-.52), ...roue(.52)], ['#15171a', { rough: .9 }]), p([...R(-.52), ...R(.52)], ALU), [[T([-.52, .35], [-.12, .32]), T([-.12, .32], [-.24, .8]), T([-.24, .72], [-.52, .35]), T([-.12, .32], [.36, .72]), T([-.2, .6], [.36, .76]), T([.38, .86], [.52, .35])], '#ffffff', { tint: 1, rough: .35, metal: .3 }],
        p([box(.24, .05, .14, -.25, .85, .3), box(.04, .04, .5, .33, .95, .3), T([.38, .86], [.34, .95])], SOMBRE), p([box(.32, .22, .3, .66, .82, .3)], ['#6f747a', { rough: .5, metal: .5 }]), [face(.035, .02, .6, .62, .3), '#fff2cc', { em: 1.2 }]];
    },
  };

  // Qualités 0 et 1 : la même rue avec trois fois rien, quelques pavés par module, fondus dans le lot de leur matière (aucun appel de dessin en plus)
  const LEGERS = {
    porte: () => [p(box(1.16, 2.38, .06, 0, 1.19, .02), SOMBRE), [box(.96, 2.1, .06, 0, 1.17, .04), '#ffffff', { tint: 1, rough: .55 }], [box(.3, .46, .02, 0, 1.72, .08), '#ffcf8e', { em: 1.1 }], p(box(1.4, .07, .7, 0, 2.62, .35), SOMBRE), [box(.14, .16, .12, .82, 2.06, .08), '#ffd9a0', { em: 3.5 }]],
    fenetre: () => [p(box(1.66, 1.1, .06, 0, 1.75, .01), ALU), [box(1.5, .95, .06, 0, 1.75, .02), '#ffffff', { tint: 1, em: .62 }], p([-.5, 0, .5].map(x => box(.04, 1.05, .03, x, 1.75, .09)), SOMBRE)],
    rideau: () => [[box(2.1, 2.7, .05, 0, 1.35, .02), '#ffffff', { tint: 1, rough: .5 }], p(box(2.36, .4, .42, 0, 2.86, .2), ACIER)],
    climatiseurs: () => [p([box(.86, .6, .32, -.5, .52, .3), box(.86, .6, .32, -.5, 1.35, .3), box(.86, .6, .32, .55, .52, .3)], CREME), [[box(.42, .42, .02, -.6, .52, .47), box(.42, .42, .02, -.6, 1.35, .47), box(.42, .42, .02, .45, .52, .47)], '#14171b', { rough: .8 }]],
  };
  const cache = {}, modele = (nom, f) => cache[nom] || (cache[nom] = Decor.tint(f()));
  // Descente d'eau : tube, colliers, coude au sol ; et goulotte électrique à boîtes
  const descente = () => [p([tube(.06, 4.05, 0, .12, .11, 9), chemin([[0, .2, .11], [0, .07, .16], [0, .04, .34]], .06, 8)], ['#9aa0a0', { rough: .5, metal: .25 }]), p([.6, 1.7, 2.8, 3.8].flatMap(y => [box(.18, .05, .1, 0, y, .06)]), SOMBRE), [box(.5, .02, .4, 0, .012, .4), '#33373c', { rough: .4, metal: .5 }]];
  const goulotte = () => [p([box(.07, 3.9, .06, 0, 2.15, .04), box(.24, .34, .14, 0, 1.7, .08), box(.16, .2, .1, 0, 3.1, .07)], ['#8b9196', { rough: .5, metal: .3 }]), p([chemin([[.02, 3.2, .1], [.35, 2.85, .13], [.7, 3.35, .08], [1.1, 4.0, .06]], .012, 5), chemin([[0, 3.2, .1], [.5, 3.0, .12], [1.0, 3.6, .07], [1.4, 4.1, .05]], .01, 5)], ['#17191c', { rough: .8 }])];

  Decor.part('tokyo', 'murs', 22, function* (ctx) {
    const { HW, S, r, clear, many, lin, quads, addM, radial, level, libre, occupy } = ctx, mat = Decor.matter(), M = {}, lumieres = [], menus = [];
    if (!S.B) return; const poser = (nom, q) => (M[nom] = M[nom] || []).push(q), choix = L => L[Math.floor(r() * L.length)];
    const PEINTURES = { porte: ['#5d7280', '#7a4038', '#4f6a52', '#8a8478', '#3c4650', '#92764a'], fenetre: ['#ffd49a', '#ffe6c4', '#cfe6f2', '#ffc27e'], rideau: ['#8f979c', '#6f7f86', '#97866a', '#5f7f76', '#8a5a4a'], velo: ['#b0342c', '#d8d8d2', '#2f6f8a', '#3f6b48'] };
    const LUEUR = { porte: ['#ffc27a', .82, 2.05, 1.7, .5], fenetre: ['#ffc98c', 0, 1.75, 1.7, .34], lettres: ['#cfe4ff', 0, 1.75, 1.6, .42], affiches: ['#ffe2b4', 1, 1.55, 1, .26] }; // couleur, x, y, rayon, force
    const garde = Object.keys(level() < 2 ? LEGERS : MODULES), presDuBord = S.B.filter(b => b.s && b.P); let dernier = '';
    const voisins = (x, y, soi) => presDuBord.some(o => { if (o === soi) return false; const dx = x - o.x, dy = y - o.y; return Math.abs(dx * o.c + dy * o.sn) < o.w / 2 + .1 && Math.abs(dy * o.c - dx * o.sn) < o.d / 2 + .1; });
    for (const b of presDuBord) {
      if (Decor.souffle()) yield; const w2 = b.w / 2, d2 = b.d / 2, vitrines = b.vitrines || [];
      // murs : [longueur, point du mur à u (repère de l'immeuble), normale, cap du module]
      for (const [l, pt, n, h, rue] of [[b.w, u => [u - w2, -d2], [0, -1], b.cap, 1], [b.d, u => [w2, u - d2], [1, 0], b.cap + PI / 2, 0], [b.d, u => [-w2, d2 - u], [-1, 0], b.cap - PI / 2, 0]]) {
        const lieu = (u, e) => { const [x, y] = pt(u), q = b.P(x + n[0] * e, y + n[1] * e, 0); return { x: q[0], y: -q[2] }; }; // point à e mètres devant le mur
        const nb = Math.floor((l - .7) / PAS), marge = (l - nb * PAS) / 2, vu = []; if (nb < 1) continue;
        for (let k = 0; k < nb; k++) {
          const u = marge + (k + .5) * PAS, a = lieu(u, 1.1), ouvert = !(rue && vitrines.some(([g, d]) => u - w2 > g - PAS / 2 + .1 && u - w2 < d + PAS / 2 - .1)) && clear(a.x, a.y, HW + 1.3) && !voisins(a.x, a.y, b);
          vu.push(ouvert); if (!ouvert) continue; const q = lieu(u, 0);
          let nom; do nom = choix(garde); while (nom === dernier || rue && (nom === 'hotte' || nom === 'climatiseurs')); if (r() < .12) { dernier = ''; continue; } dernier = nom; // de temps en temps, le mur respire
          poser(nom, { ...q, h, c: PEINTURES[nom] ? lin(choix(PEINTURES[nom])) : undefined });
          const L = LUEUR[nom]; if (L) { const [c, x, y, R, f] = L, o = lieu(u + x, .03), t = lin(c), dx = Math.cos(h), dz = -Math.sin(h); lumieres.push([[o.x, y, -o.y], [dx * R, 0, dz * R], [0, R * .95, 0], 0, 0, 1, 1, [t.r * f, t.g * f, t.b * f]]);
            if (y > 1.7) { const s = lieu(u + x, .95); lumieres.push([[s.x, .075, -s.y], [dx * 1.7, 0, dz * 1.7], [Math.sin(h) * 1.3, 0, Math.cos(h) * 1.3], 0, 0, 1, 1, [t.r * f * .6, t.g * f * .6, t.b * f * .6]]); } }
          // au sol : jamais devant une porte ou un garage
          if (nom === 'affiches' || nom === 'fenetre' || nom === 'lettres' && r() < .5) { const s = lieu(u, .5), quoi = choix(['poubelles', 'caisses', 'pots', 'pots', 'velo']); if (libre(s.x, s.y, .4) || !rue) { poser(quoi, { ...lieu(u, .06), h, c: PEINTURES[quoi] ? lin(choix(PEINTURES[quoi])) : undefined }); occupy(s.x, s.y, 1); } }
        }
        // tuyaux entre deux modules visibles, plinthe et goulotte horizontale sur les longueurs dégagées
        for (let k = 0; k <= nb; k++) if ((vu[k] ?? vu[k - 1]) && (vu[k - 1] ?? vu[k])) { const t = r(); if (k === 0 || k === nb || t < .3) poser('descente', { ...lieu(Math.min(l - .2, Math.max(.2, marge + k * PAS)), 0), h }); else if (t < .5) poser('goulotte', { ...lieu(marge + k * PAS, 0), h }); }
        for (let k = 0; k < nb; k++) if (vu[k]) poser('plinthe', { ...lieu(marge + (k + .5) * PAS, 0), h });
      }
    }
    // la plinthe : bas de mur en ciment sali, joint, conduite le long du mur à 3,3 m
    const PLINTHE = () => [[box(PAS, .34, .07, 0, .17, .02), '#55575c', { rough: 1 }], [box(PAS, .03, .1, 0, .35, .03), '#74767a', { rough: .9 }], p([couche(.03, PAS, 0, 3.42, .07, 6), couche(.02, PAS, 0, 3.32, .06, 6)], ACIER), p([box(.05, .24, .1, -.9, 3.37, .05), box(.05, .24, .1, .9, 3.37, .05)], SOMBRE)];
    const leger = level() < 2, TOUS = leger ? LEGERS : { ...MODULES, ...SOL, descente, goulotte, plinthe: PLINTHE };
    for (const nom in M) { if (Decor.souffle()) yield; if (!TOUS[nom]) continue; const m = many(modele(nom + (leger ? 'L' : ''), TOUS[nom]), mat, M[nom], { recv: !leger }); m.userData.reflet = false; if (leger) m.userData.aFondre = 2; else if (!['porte', 'fenetre', 'rideau'].includes(nom)) menus.push(m); }
    // qualité baissée en pleine course : le décor garde ses pièces fines, on cesse simplement de les dessiner
    let vus = true; if (menus.length) ctx.tick(() => { const v = level() > 1; if (v !== vus) { vus = v; for (const m of menus) m.visible = v; } });
    if (lumieres.length) { const m = addM(radial, 1); m.vertexColors = true; m.fog = false; m.side = THREE.DoubleSide; quads(lumieres, m, { noRecv: 1 }); }
    if (World.log) console.warn('murs :', Object.entries(M).map(([n, L]) => `${n} ${L.length}`).join(', '), 'lumières', lumieres.length);
  });
})();
