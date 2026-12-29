/* Tribunes du stade : grande tribune à deux niveaux, tribunes latérales à toile tendue, tribune démontable
   en tubes, butte herbeuse, écrans géants, grillage de protection.
   Repère local d'une tribune : x le long de la piste, y vers le haut, z vers la piste (z = 0 : façade avant).
   Dans les profils, `d` est la profondeur derrière la façade (d = -z).
   Le public est seulement demandé ici (S.people) ; gens.js le dessine. */
(() => {
  const { box, poly } = Cars;
  const BETON = '#bdb9b0', BETON2 = '#a7a39a', ACIER = '#e6eaee', GRIS = '#7d8890', SOMBRE = '#2a3138';
  const ROUGE = '#e03a1c', JAUNE = '#ffd200', BLEU = '#1573c9', BLANC = '#f2f4f5', BOIS = '#a9794a';
  const V = (x, y, z) => new THREE.Vector3(x, y, z), HAUT = V(0, 1, 0);

  /* ---------- assemblage rapide ----------
     Comme Decor.tint, mais garde les index et les normales d'origine : aucun recalcul, donc des dizaines de
     milliers de triangles en quelques millisecondes. aux = [lumière émise, teinte d'instance, rugosité, métal]. */
  class Amas {
    constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.i = []; this.m = null; }
    add(geo, couleur, o = {}) {
      const g = geo, P = g.attributes.position.array, N = g.attributes.normal.array, k = P.length / 3, base = this.p.length / 3;
      const col = new THREE.Color(couleur).convertSRGBToLinear(), e = this.m ? this.m.elements : null;
      const aux = [o.em || 0, o.tint || 0, o.rough ?? .92, o.metal || 0];
      for (let i = 0; i < k; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], u = N[i * 3], v = N[i * 3 + 1], w = N[i * 3 + 2];
        const s = o.ao === undefined ? 1 : typeof o.ao === 'number' ? o.ao : o.ao(x, y, z, u, v, w);
        if (e) {
          this.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
          this.n.push(e[0] * u + e[4] * v + e[8] * w, e[1] * u + e[5] * v + e[9] * w, e[2] * u + e[6] * v + e[10] * w);
        } else { this.p.push(x, y, z); this.n.push(u, v, w); }
        this.c.push(col.r * s, col.g * s, col.b * s); this.a.push(...aux);
      }
      if (g.index) for (const j of g.index.array) this.i.push(base + j); else for (let j = 0; j < k; j++) this.i.push(base + j);
      return this;
    }
    geo() {
      const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
      f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('aux', this.a, 4); g.setIndex(this.i); return g;
    }
  }
  const acier = { rough: .42, metal: .35 }, plastique = { rough: .5 };

  /* ---------- matières (créées une seule fois) ---------- */
  const BRUIT = `float hB(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
    float nB(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hB(i),hB(i+vec2(1,0)),f.x),mix(hB(i+vec2(0,1)),hB(i+vec2(1,1)),f.x),f.y);}\n`;
  const matieres = {};
  // Structure : couleur par sommet ; les surfaces très rugueuses (béton) reçoivent coulures, taches et grain
  function structure() {
    if (matieres.st) return matieres.st;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .55 });
    m.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec4 aux;varying vec4 vAux;varying vec3 vMo;varying float vBas;\n' + s.vertexShader
        .replace('#include <color_vertex>', 'vAux=aux;vColor=color;\n#ifdef USE_INSTANCING_COLOR\nvColor*=mix(vec3(1.),instanceColor,aux.y);\n#endif')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 pM=vec4(position,1.);\n#ifdef USE_INSTANCING\npM=instanceMatrix*pM;\n#endif\nvMo=(modelMatrix*pM).xyz;vBas=clamp(.2-.8*inverseTransformDirection(transformedNormal,viewMatrix).y,0.,1.);');
      s.fragmentShader = 'varying vec4 vAux;varying vec3 vMo;varying float vBas;\n' + BRUIT + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb*=mix(vec3(1.),vec3(.86,.77,.89),vBas); // sous les volumes : plus sombre, et le reflet vert de la pelouse est tempéré
          if(vAux.y>.5&&vAux.z<.55){float v=nB(vMo.xz*2.3+vMo.y*3.1),j=nB(vMo.xz*.31);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*1.15+.02,.18+.34*j)*(.70+.46*v);} // plastique passé au soleil, siège par siège
          if(vAux.z>.9){vec2 q=vec2(vMo.x+vMo.z*.83,vMo.y);float coul=nB(vec2(q.x*3.1,q.y*.35)),tache=nB(vMo.xz*.45+vMo.y*.7),grain=nB(q*17.+vMo.z*9.);
          float loin=clamp(1.-length(fwidth(q*17.))*.7,0.,1.);diffuseColor.rgb*=.64+.34*smoothstep(.2,.75,coul)+.22*tache+(grain-.5)*.2*loin;diffuseColor.rgb*=mix(vec3(.80,.77,.72),vec3(1.),smoothstep(.12,.42,nB(vMo.xz*.13+vMo.y*.21)));} // coulures, taches d'humidité, béton jauni`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*vAux.z;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*vAux.w;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vAux.x;');
    };
    m.customProgramCacheKey = () => 'tribune-structure'; return matieres.st = m;
  }
  // Drapeau : vague qui voyage le long de la toile, motif tiré de la position du mât
  function toile() {
    if (matieres.to) return matieres.to;
    const m = new THREE.MeshStandardMaterial({ roughness: .75, side: THREE.DoubleSide, envMapIntensity: .5 });
    m.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time;
      s.vertexShader = 'uniform float uT;varying vec2 vU;varying float vG;\n' + s.vertexShader
        .replace('#include <beginnormal_vertex>', `float gr=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3,on=uv.x*7.5-uT*5.2+gr+uv.y*.9;vU=uv;vG=floor(fract(abs(gr)*3.17)*4.);
          vec3 objectNormal=normalize(vec3(-cos(on)*.75*uv.x,0.,1.));`)
        .replace('#include <begin_vertex>', `vec3 transformed=position;transformed.z+=sin(on)*.24*uv.x+sin(uT*1.3+gr)*.25*uv.x*uv.x;transformed.y-=uv.x*uv.x*(.16+.08*sin(uT*2.1+gr));transformed.x-=uv.x*uv.x*.14;`);
      s.fragmentShader = 'varying vec2 vU;varying float vG;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          vec3 clair=vec3(.88);float mo=0.;if(vG<.5)mo=step(.36,vU.y)*step(vU.y,.64);else if(vG<1.5)mo=mod(floor(vU.x*6.)+floor(vU.y*4.),2.);
          else if(vG<2.5)mo=1.-step(.27,length((vU-.5)*vec2(1.6,1.)));else mo=step(abs(vU.y-.5),vU.x*.5)*step(vU.x,.62);
          diffuseColor.rgb=mix(diffuseColor.rgb,clair,mo);`);
    };
    m.customProgramCacheKey = () => 'tribune-toile'; return matieres.to = m;
  }
  const vitre = () => matieres.vi || (matieres.vi = new THREE.MeshPhysicalMaterial({ color: 0x5f8296, roughness: .05, metalness: .2, transparent: true, opacity: .34, envMapIntensity: 1.7, depthWrite: false, side: THREE.DoubleSide }));

  /* ---------- petites formes ---------- */
  function tube(a, b, r = .04, n = 6) {
    const A = V(...a), B = V(...b), D = B.clone().sub(A), L = D.length(), g = new THREE.CylinderGeometry(r, r, L, n, 1, true);
    return g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(HAUT, D.divideScalar(L)), V(1, 1, 1)));
  }
  const barre = (A, pts, r, c, o = acier, n = 6) => { 
    // chaque tronçon dépasse un peu pour fermer les coudes
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], k = r * .45 / (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1), e = (p, q) => p.map((v, j) => v + (v - q[j]) * k); A.add(tube(e(a, b), e(b, a), r, n), c, o); }
  };
  // Profil [[d, y], ...] extrudé sur `larg` mètres, centré en x
  function profil(pts, larg, x = 0) {
    return new THREE.ExtrudeGeometry(poly(pts), { depth: larg, bevelEnabled: false, curveSegments: 1 }).rotateY(Math.PI / 2).translate(x - larg / 2, 0, 0);
  }
  // Surface paramétrée f(u, v) -> [x, y, z] ; nu x nv mailles ; `face` = -1 retourne l'orientation
  function surface(f, nu, nv, face = 1) {
    const p = [], id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; face > 0 ? id.push(a, a + 1, b + 1, a, b + 1, b) : id.push(a, b + 1, a + 1, a, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
  }
  // Garde-corps tubulaire entre deux points (au sol) : main courante, deux lisses, poteaux
  function garde(A, a, b, h = 1.05, c = ACIER, pas = 1.6) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / pas)), q = (t, y) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    A.add(tube(q(0, h), q(1, h), .032, 7), c, acier); for (const k of [.36, .68]) A.add(tube(q(0, h * k), q(1, h * k), .016, 5), c, acier);
    for (let i = 0; i <= n; i++) A.add(tube(q(i / n, 0), q(i / n, h), .024, 5), c, acier);
  }
  // Volée d'escalier : monte de (0, 0) à (long, haut) selon +x
  function volee(long, haut, larg, marches) {
    const p = [[0, 0]], a = long / marches, b = haut / marches; for (let i = 0; i < marches; i++) p.push([i * a, (i + 1) * b], [(i + 1) * a, (i + 1) * b]);
    p.push([long, haut - .3], [.35, 0]); return new THREE.ExtrudeGeometry(poly(p), { depth: larg, bevelEnabled: false }).translate(0, 0, -larg / 2);
  }
  // Treillis tubulaire à trois membrures : deux en haut, une en bas ; H et B sont des listes de points de même longueur
  function treillis(A, H, B, ec, c = ACIER, r = .085, r2 = .042) {
    const g = H.map(p => [p[0] - ec, p[1], p[2]]), d = H.map(p => [p[0] + ec, p[1], p[2]]);
    barre(A, g, r, c, acier, 8); barre(A, d, r, c, acier, 8); barre(A, B, r * 1.15, c, acier, 8);
    for (let i = 0; i < H.length; i++) { A.add(tube(g[i], d[i], r2), c, acier); A.add(tube(g[i], B[i], r2), c, acier); A.add(tube(d[i], B[i], r2), c, acier); if (i) { A.add(tube(B[i - 1], g[i], r2), c, acier); A.add(tube(B[i - 1], d[i], r2), c, acier); A.add(tube(g[i - 1], d[i], r2 * .8), c, acier); } }
  }
  // Pylône carré en treillis
  function pylone(A, x, z, y0, y1, e, c = GRIS, pas = 1.2) {
    const n = Math.max(1, Math.round((y1 - y0) / pas)), C4 = [[-e, -e], [e, -e], [e, e], [-e, e]];
    C4.forEach(([a, b], k) => {
      const [u, w] = C4[(k + 1) % 4]; A.add(tube([x + a, y0, z + b], [x + a, y1, z + b], .06, 7), c, acier);
      for (let i = 0; i < n; i++) { const p = y0 + (y1 - y0) * i / n, q = y0 + (y1 - y0) * (i + 1) / n; A.add(tube([x + a, q, z + b], [x + u, q, z + w], .03, 5), c, acier); A.add(i % 2 ? tube([x + a, p, z + b], [x + u, q, z + w], .028, 5) : tube([x + u, p, z + w], [x + a, q, z + b], .028, 5), c, acier); }
    });
  }
  // Projecteur orienté vers la piste (boîtier, ailettes, visière, verre lumineux)
  function projecteur(A, x, y, z, s = 1) {
    const q = g => g.scale(s, s, s).rotateX(.55).translate(x, y, z);
    A.add(q(box(.62, .46, .2, 0, 0, 0)), SOMBRE, acier); for (let k = -2; k <= 2; k++) A.add(q(box(.03, .4, .14, k * .12, 0, -.15)), GRIS, acier);
    A.add(q(box(.54, .38, .03, 0, 0, .105)), '#fff3d2', { em: 1.5, rough: .2 }); A.add(q(box(.66, .02, .2, 0, .24, .18)), SOMBRE, acier); A.add(q(box(.74, .05, .05, 0, 0, -.02)), GRIS, acier);
    A.add(tube([x, y + .1 * s, z], [x, y + .5 * s, z], .03 * s, 5), GRIS, acier);
  }
  // Enceinte en ligne, courbée vers le public (regarde vers -z)
  function enceinte(A, x, y, z, n = 7) {
    let a = 0, py = y, pz = z; A.add(box(.95, .08, .5, x, y + .24, z), SOMBRE, acier);
    for (let k = 0; k < n; k++) {
      a += .06; const m = g => g.rotateX(a).translate(x, py, pz); A.add(m(box(.9, .27, .42, 0, 0, 0)), '#1b1e22', plastique); A.add(m(box(.82, .21, .03, 0, 0, -.22)), '#3a4047', { rough: .7, metal: .4 }); for (const s of [-1, 1]) A.add(m(box(.03, .3, .3, s * .47, 0, 0)), GRIS, acier);
      py -= .29 * Math.cos(a); pz += .29 * Math.sin(a) * -.55;
    }
    for (const s of [-1, 1]) A.add(tube([x + s * .4, y + .26, z], [x + s * .4, y + 1.1, z], .014, 4), GRIS, acier);
  }

  /* ---------- siège : coque galbée à dossier ajouré, avant vers +x, origine sur la marche ---------- */
  function siege(fin) {
    const A = new Amas(), P = [[.26, .37], [.245, .425], [.2, .44], [.05, .42], [-.1, .415], [-.17, .45], [-.2, .55], [-.225, .68], [-.25, .82], [-.262, .86]], T = fin ? P : [P[0], P[4], P[6], P[9]];
    const n = T.length - 1, coque = e => (u, v) => {
      const k = v * n, i = Math.min(n - 1, Math.floor(k)), t = k - i, w = u * 2 - 1, x = T[i][0] + (T[i + 1][0] - T[i][0]) * t, y = T[i][1] + (T[i + 1][1] - T[i][1]) * t, dos = Math.max(0, Math.min(1, (y - .45) * 4));
      const large = .222 * (1 - .12 * v ** 6), g = w * w; return [x + g * .035 * dos + e * (dos ? -.022 : 0), y + g * .022 * (1 - dos) - e * (dos ? 0 : .024), w * large];
    };
    const nu = fin ? 7 : 1, o = { ...plastique, tint: 1 };
    A.add(surface(coque(0), nu, fin ? 14 : n, -1), '#ffffff', { ...o, ao: (x, y) => .72 + .28 * Math.min(1, Math.abs(y - .43) * 4 + Math.max(0, x) * 2) }); A.add(surface(coque(1), nu, fin ? 14 : n, 1), '#ffffff', { ...o, ao: .8 });
    if (fin) {
      // bourrelet du bord, poignée du dossier, charnières, console et platine
      const bord = [], f = coque(.5); for (let i = 0; i <= 12; i++) bord.push(f(0, i / 12)); for (let i = 1; i <= 4; i++) bord.push(f(i / 4, 1)); for (let i = 11; i >= 0; i--) bord.push(f(1, i / 12)); barre(A, bord, .014, '#ffffff', { ...o, ao: .92 }, 5);
      A.add(box(.012, .03, .15, -.232, .775, 0), '#15181c', plastique); A.add(box(.012, .05, .09, -.196, .6, 0), '#f4f4f4', plastique); for (const s of [-1, 1]) A.add(box(.09, .06, .03, -.15, .4, s * .17), SOMBRE, acier);
      A.add(box(.05, .36, .05, -.17, .2, 0), GRIS, acier); A.add(box(.3, .035, .06, -.05, .385, 0), GRIS, acier); A.add(box(.14, .015, .14, -.17, .01, 0), GRIS, acier);
    } else A.add(new THREE.CylinderGeometry(.035, .035, .4, 3, 1, true).translate(-.17, .2, 0), GRIS, acier);
    return A.geo();
  }

  /* ---------- grande tribune : une travée de 10 m ---------- */
  const GP = { B: 10, y0: 1.6, av: 1.3, d: .85, n1: 10, m1: .42, yc: 5.8, dc: 12, yh: 8.1, n2: 8, m2: .5, fin: 21.2 };
  GP.bas = i => ({ d: GP.av + i * GP.d, y: GP.y0 + (i + 1) * GP.m1 }); GP.haut = i => ({ d: GP.dc + .9 + i * GP.d, y: GP.yh + i * GP.m2 }); GP.top = GP.yh + (GP.n2 - 1) * GP.m2;
  const toitY = d => 14.5 + 3.3 * Math.sin((1 - d / 22) * 1.62), toitD = [22, 19.5, 16.8, 14, 11.2, 8.4, 5.6, 2.8, 0, -1.6];
  const dessous = k => (x, y, z, u, v) => v < -.2 ? k : 1;

  // Portique porteur à l'abscisse x : poteaux, crémaillère en béton, mât, console en treillis, haubans
  function portique(A, x) {
    const b = { ao: .62 };
    A.add(profil([[.4, 1.3], [.4, .5], [2, .5], [9.8, 4.55], [12, 4.75], [12, 5.5], [9.8, 5.4], [1.3, 1.35]], .5, x), BETON2, b); A.add(profil([[12, 7.8], [12, 7], [13, 7], [19.6, 10.5], [21.2, 10.65], [21.2, 11.3], [19.7, 11.2], [12.9, 7.8]], .5, x), BETON2, b);
    for (const [d, y] of [[2.2, .7], [7.2, 3.3]]) A.add(box(.5, y, .6, x, y / 2, -d), BETON2, { ao: .5 });
    for (const [d, y] of [[12.4, 7.1], [16.6, 9.1], [20.8, 10.8]]) { A.add(new THREE.CylinderGeometry(.3, .3, y, 14, 1, true).translate(x, y / 2, -d), BETON2, b); for (const h of [5.2, y - .2]) A.add(new THREE.CylinderGeometry(.55, .3, .4, 14, 1, true).translate(x, h, -d), BETON2, b); A.add(box(1, .25, 1, x, .15, -d), BETON2, b); }
    A.add(box(.45, .5, 9, x, 5.25, -16.6), BETON2, b);
    // mât arrière en acier (deux tubes) et hauban
    for (const s of [-.35, .35]) A.add(tube([x + s, 11.3, -20.9], [x + s * .4, 17.6, -21.6], .13, 10), ACIER, acier); for (const y of [12.6, 14, 15.4, 16.6]) A.add(tube([x - .28, y, -21.2], [x + .28, y, -21.2], .05), ACIER, acier);
    A.add(tube([x, 17.5, -21.6], [x, toitY(8) + .3, -8], .035, 5), ACIER, acier); A.add(tube([x, 17.5, -21.6], [x, toitY(2.8) + .3, -2.8], .035, 5), ACIER, acier); A.add(tube([x, 17.5, -21.6], [x, 11, -21.3], .05, 5), ACIER, acier);
    A.add(new THREE.SphereGeometry(.2, 10, 8).translate(x, 17.6, -21.6), ACIER, acier);
    const H = toitD.map(d => [x, toitY(d) - .28, -d]), B = toitD.map((d, i) => [x, toitY(d) - .28 - (.35 + 1.25 * Math.sin(Math.min(1, i / 8 * 1.05 + .12) * Math.PI) * (1 - i / 14)), -d]); treillis(A, H, B, .32);
  }
  function traveeGrande() {
    const A = new Amas(), B = GP.B, p = [[0, GP.y0]];
    // dalle basse à gradins
    for (let i = 0; i < GP.n1; i++) { const q = GP.bas(i); p.push([q.d, q.y - GP.m1], [q.d, q.y]); } p.push([GP.dc, GP.yc], [GP.dc, GP.yc - .3], [9.8, 5.42], [GP.av, GP.y0 - .3], [0, GP.y0 - .3]);
    A.add(profil(p, B), BETON, { ao: dessous(.42) });
    // dalle haute à gradins, coursive arrière
    const h = [[GP.dc, GP.yh], [GP.haut(1).d, GP.yh]]; for (let i = 1; i < GP.n2; i++) { const q = GP.haut(i); h.push([q.d, q.y], [q.d + (i < GP.n2 - 1 ? GP.d : 2.35), q.y]); } h.push([GP.fin, GP.top - .3], [19.7, GP.top - .4], [12.9, 7.75], [GP.dc, 7.75]); A.add(profil(h, B), BETON, { ao: dessous(.42) });
    // nez de marche clair sur chaque rang, demi-marches et bandes jaunes dans les escaliers
    const rang = (q, x0, larg, m) => { A.add(box(larg, m / 2, .4, x0, q.y - m * .75, -q.d + .2), BETON2); for (const [y, z] of [[q.y + .006, -q.d - .035], [q.y - m / 2 + .006, -q.d + .365]]) A.add(box(larg, .014, .07, x0, y, z), JAUNE, plastique); };
    for (let i = 0; i < GP.n1; i++) rang(GP.bas(i), 0, 1.2, GP.m1);
    for (let i = 1; i < GP.n2; i++) { rang(GP.haut(i), 4.7, .6, GP.m2); rang(GP.haut(i), -4.7, .6, GP.m2); }
    for (let i = 1; i < GP.n1; i += 3) { const a = GP.bas(i), b = GP.bas(i + 1); garde(A, [0, a.y, -a.d - .1], [0, b.y, -b.d - .1], .95, JAUNE, .9); }
    // mur avant : soubassement, bandeau de couleur, lisse et main courante
    A.add(box(B, GP.y0 + .6, .22, 0, (GP.y0 + .6) / 2, -.11), BETON); A.add(box(B, .16, .3, 0, GP.y0 + .66, -.11), BLEU, { rough: .6 }); garde(A, [-B / 2, GP.y0 + .7, -.11], [B / 2, GP.y0 + .7, -.11], .5, ACIER, 2); for (let k = 0; k < 4; k++) A.add(box(.06, 1.5, .03, -5 + k * 2.5, .85, .012), BETON2, { ao: .7 });
    // coursive : mur de l'étage percé du vomitoire, tunnel, éclairage, barrière côté bas
    const y1 = GP.yc, z = -GP.dc; for (const s of [-1, 1]) A.add(box(3.8, 2, .25, s * 3.1, y1 + 1, z - .12), BETON); A.add(box(B, .3, .25, 0, y1 + 2.1, z - .12), BETON);
    for (const s of [-1, 1]) { A.add(box(.14, 2, .5, s * 1.2, y1 + 1, z + .02), ROUGE, { rough: .5 }); A.add(box(.2, 2, 3.4, s * 1.3, y1 + 1, z - 1.9), BETON, { ao: (a, b, c) => .75 + (c - z) * .13 }); } A.add(box(2.7, .16, .6, 0, y1 + 2.06, z + .02), ROUGE, { rough: .5 }); A.add(box(1.1, .05, .18, 0, y1 + 1.93, z - 1), '#fff3d2', { em: 2 });
    for (const s of [-1, 1]) garde(A, [s * .75, y1, z + 2.1], [s * 5, y1, z + 2.1], 1, ACIER, 1.4);
    // escalier de la coursive vers l'étage
    A.add(volee(2.9, 2.3, .85, 11).translate(1.6, y1, z + .45), BETON2); A.add(box(.5, .25, .9, 4.75, GP.yh - .125, z + .45), BETON2); garde(A, [1.7, y1 + .2, z + .86], [4.5, GP.yh, z + .86], 1, JAUNE, 1); garde(A, [4.5, GP.yh, z + .88], [5, GP.yh, z + .88], 1, JAUNE, 1);
    // parapet de l'étage
    A.add(box(9.4, .62, .16, -.3, GP.yh + .3, z - .08), BETON); A.add(box(9.4, .1, .24, -.3, GP.yh + .64, z - .08), BLEU, { rough: .6 }); garde(A, [-5, GP.yh + .68, z - .08], [4.4, GP.yh + .68, z - .08], .42, ACIER, 1.9);
    // sol, étage de circulation, façade arrière à lames
    A.add(box(B, .14, 22.6, 0, .03, -11), BETON2, { ao: .72 }); A.add(box(B, .3, 9.2, 0, y1 - .16, -16.6), BETON2, { ao: .6 }); garde(A, [-5, y1, -21], [5, y1, -21], 1.1, ACIER, 1.25); garde(A, [-5, GP.top, -21], [5, GP.top, -21], 1.15, ACIER, 1.25);
    for (let k = 0; k < 20; k++) A.add(box(.08, 2.7, .3, -4.75 + k * .5, 9.9, -21.35), k % 4 ? ACIER : ROUGE, { rough: .5, metal: .2 }); for (const y of [8.7, 11]) A.add(box(B, .1, .1, 0, y, -21.2), GRIS, acier);
    for (const d of [14.6, 18.8]) A.add(box(1.8, .06, .2, 2, 5.42, -d), '#fff3d2', { em: 1.2 }); A.add(tube([-5, 5.0, -14], [5, 5.0, -14], .11, 8), GRIS, acier); A.add(tube([-5, 4.8, -14.4], [5, 4.8, -14.4], .07, 7), ROUGE, acier);
    portique(A, -5);
    // toiture : pannes, bac acier nervuré, rive avant, chéneau
    for (const d of [21, 18.4, 15.6, 12.8, 10, 7.2, 4.4, 1.6, -1.2]) A.add(tube([-5, toitY(d) - .14, -d], [5, toitY(d) - .14, -d], .06, 6), ACIER, acier);
    for (const [a, b] of [[16.8, 11.2], [11.2, 5.6], [5.6, 0]]) { A.add(tube([-5, toitY(a) - .2, -a], [5, toitY(b) - .2, -b], .025, 4), ACIER, acier); A.add(tube([5, toitY(a) - .2, -a], [-5, toitY(b) - .2, -b], .025, 4), ACIER, acier); }
    const n = 60, onde = i => [0, .07, .07, 0][i % 4], tole = e => (u, v) => { const d = 22.6 - v * 24.8; return [-5 + u * 10, toitY(d) - e + onde(Math.round(u * n)), -d]; };
    A.add(surface(tole(0), n, 12, -1), '#ffffff', { rough: .45, metal: .15, tint: 1 }); A.add(surface(tole(.05), n, 12, 1), '#dcdde2', { rough: .7, em: .13, ao: (x, y, zz) => .66 + .34 * Math.max(0, Math.min(1, (zz + 22) / 22)) });
    A.add(box(B, .34, .1, 0, toitY(-2.2) + .02, 2.22), ROUGE, { rough: .4 }); A.add(new THREE.CylinderGeometry(.16, .16, B, 8, 1, true, 0, Math.PI).rotateX(Math.PI).rotateZ(Math.PI / 2).translate(0, toitY(22.6), -22.7), GRIS, acier);
    // passerelle technique avant : treillis longitudinal et projecteurs
    const X = [-5, -3.33, -1.67, 0, 1.67, 3.33, 5], yt = toitY(.4) - .55; const l = (dy, dz) => X.map(x => [x, yt + dy, -.4 + dz]); const h1 = l(0, .3), h2 = l(0, -.3), bb = l(-.55, 0); for (const L of [h1, h2, bb]) barre(A, L, .05, ACIER, acier, 7); X.forEach((x, i) => { A.add(tube(h1[i], h2[i], .025, 5), ACIER, acier); if (i) for (const L of [h1, h2]) { A.add(tube(L[i - 1], [x - .83, yt - .55, -.4], .025, 5), ACIER, acier); A.add(tube([x - .83, yt - .55, -.4], L[i], .025, 5), ACIER, acier); } });
    for (const x of [-3.6, -2.7, 2.7, 3.6]) projecteur(A, x, yt - 1.02, -.2); return A.geo();
  }

  // Tour d'escalier (volées croisées visibles), origine au sol, 4,6 x 6,6 m
  function tour(A) {
    const H = 11.6, n = 5, e = H / n; for (const x of [-2.1, 2.1]) for (const z of [-3.1, 3.1]) A.add(box(.35, H + 3, .35, x, (H + 3) / 2, z), BETON);
    A.add(box(.25, H + 2.6, 3.6, 0, (H + 2.6) / 2, 0), BETON, { ao: .85 });
    for (let k = 0; k < n; k++) {
      const y = k * e, m = e / 2; for (const [x, z, a, b] of [[-1.1, 1.75, y, 1], [1.1, -1.75, y + m, -1]]) { const g = volee(3.5, m, 1.75, 7).rotateY(b > 0 ? Math.PI / 2 : -Math.PI / 2); A.add(g.translate(x, a, z), BETON2, { ao: dessous(.55) }); garde(A, [x * 1.85, a + .15, z], [x * 1.85, a + m, z - b * 3.5], 1, JAUNE, 1.1); }
      A.add(box(4.2, .2, 1.45, 0, y + m - .1, -2.45), BETON2, { ao: dessous(.55) }); A.add(box(4.2, .2, 1.45, 0, y + e - .1, 2.45), BETON2, { ao: dessous(.55) }); garde(A, [-2, y + m, -3.1], [2, y + m, -3.1], 1.05, ACIER); garde(A, [-2, y + e, 3.1], [2, y + e, 3.1], 1.05, ACIER);
      A.add(box(1.2, .05, .16, 0, y + e - .25, 2.4), '#fff3d2', { em: 1.6 });
    }
    A.add(box(5, .3, 7, 0, H + 3.1, 0), BLANC, { rough: .6 }); A.add(box(5.1, .14, 7.1, 0, H + 3.3, 0), ROUGE, { rough: .4 });
    for (let k = 0; k < 11; k++) A.add(box(.09, H - .6, .28, 2.38, H / 2 + 2.2, -2.9 + k * .58), k % 3 ? ACIER : ROUGE, { rough: .45, metal: .2 }); for (const y of [2.6, 6, 9.5, 13]) A.add(box(.08, .1, 6.3, 2.28, y, 0), GRIS, acier); A.add(box(5, .16, 7, 0, .04, 0), BETON2);
  }
  // Buvette : comptoir, auvent rayé, étagères garnies, machine, menu lumineux ; façade vers -z (arrière de la tribune)
  function buvette(A) {
    A.add(box(6.4, 3, .15, 0, 1.6, 2.4), '#e9e3d6', { rough: .7, ao: .7 }); for (const s of [-1, 1]) A.add(box(.15, 3, 3.6, s * 3.2, 1.6, .6), ROUGE, { rough: .6, ao: .8 }); A.add(box(6.7, .15, 4, 0, 3.15, .5), BLANC, { rough: .6 });
    A.add(box(6.3, 1.05, .6, 0, .62, -1), ROUGE, { rough: .5 }); A.add(box(6.5, .07, .8, 0, 1.17, -1.05), ACIER, { rough: .25, metal: .8 }); for (let k = 0; k < 9; k++) A.add(box(.36, .8, .03, -2.8 + k * .7, .6, -1.32), BLANC, plastique);
    for (let k = 0; k < 14; k++) A.add(box(.47, .05, 1.5, 0, 0, 0).rotateX(-.32).translate(-3.05 + k * .47, 2.85, -1.75), k % 2 ? BLANC : ROUGE, { rough: .7 }); for (let k = 0; k < 14; k++) A.add(new THREE.CylinderGeometry(.235, .235, .04, 10, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).translate(-3.05 + k * .47, 2.62, -2.46), k % 2 ? BLANC : ROUGE, { rough: .7 });
    for (const y of [1.5, 2.05]) { A.add(box(5.6, .05, .4, 0, y, 2.1), BOIS); for (let k = 0; k < 26; k++) A.add(new THREE.CylinderGeometry(.05, .06, .26, 7).translate(-2.7 + k * .216, y + .15, 2.1), ['#d81e5b', '#12a37a', '#ff9d1e', '#6d3b1c'][k % 4], { rough: .25 }); }
    A.add(box(.9, .75, .55, 2.2, 1.58, -.9), '#c9ced3', { rough: .3, metal: .8 }); A.add(box(5.6, .6, .06, 0, 2.7, 2.28), '#ffe9b0', { em: 1.3 }); A.add(box(.5, .4, .4, -2.2, 1.4, -1), '#14212e', plastique); A.add(box(2.6, .05, .15, 0, 3, 0), '#fff3d2', { em: 2 });
    for (const x of [-2.4, 0, 2.4]) { A.add(tube([x, .1, -4.6], [x, 1.1, -4.6], .04, 8), GRIS, acier); A.add(new THREE.CylinderGeometry(.42, .42, .05, 18).translate(x, 1.12, -4.6), BLANC, plastique); A.add(new THREE.CylinderGeometry(.3, .32, .04, 16).translate(x, .12, -4.6), GRIS, acier); A.add(new THREE.CylinderGeometry(.045, .035, .13, 8).translate(x + .15, 1.21, -4.5), JAUNE, plastique); }
  }
  // Cabine des commentateurs ; plancher à y = 0, façade vitrée vers +z ; rend aussi les vitrages
  function cabine(A, verre) {
    const L = 9, y1 = 2.75; A.add(box(L, .3, 3.7, 0, -.15, 0), BLANC, { rough: .6 }); A.add(box(L + .5, .28, 4.7, 0, y1 + .14, .4), BLANC, { rough: .5 }); A.add(box(L + .6, .12, 4.8, 0, y1 + .34, .4), ROUGE, { rough: .4 }); A.add(box(L, y1, .15, 0, y1 / 2, -1.78), '#39434c', { rough: .7, ao: .7 }); A.add(box(L, .75, .12, 0, .38, 1.8), BLEU, { rough: .5 });
    for (const s of [-1, 1]) A.add(box(.15, y1, .5, s * L / 2, y1 / 2, -1.55), BLANC, { rough: .6 });
    // montants inclinés du vitrage
    for (let k = 0; k <= 6; k++) { const x = -L / 2 + k * L / 6; A.add(tube([x, .7, 1.8], [x, y1, 2.4], .05, 6), SOMBRE, acier); } A.add(tube([-L / 2, .76, 1.82], [L / 2, .76, 1.82], .05, 6), SOMBRE, acier);
    for (const s of [-1, 1]) A.add(tube([s * L / 2, .76, 1.8], [s * L / 2, .76, -1.4], .05, 6), SOMBRE, acier);
    const vit = (a, b, c, d) => { const g = surface((u, v) => { const p = i => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v; return [p(0), p(1), p(2)]; }, 1, 1); verre(g); };
    vit([-L / 2, .76, 1.8], [L / 2, .76, 1.8], [L / 2, y1, 2.4], [-L / 2, y1, 2.4]); for (const s of [-1, 1]) vit([s * L / 2, .76, 1.8], [s * L / 2, .76, -1.3], [s * L / 2, y1, -1.3], [s * L / 2, y1, 2.4]);
    // pupitre, écrans, micros, lampes, chaises
    A.add(box(L - .6, .07, .8, 0, .78, 1.2), BOIS, { rough: .5 }); for (let k = 0; k < 5; k++) { const x = -3.4 + k * 1.7; A.add(box(.62, .4, .04, 0, 0, 0).rotateX(-.2).translate(x + .4, 1.07, 1.35), SOMBRE, plastique); A.add(box(.56, .34, .01, 0, 0, 0).rotateX(-.2).translate(x + .4, 1.08, 1.32), ['#4fb4ff', '#8cff9b', '#ffc04d'][k % 3], { em: 1.1 }); barre(A, [[x - .1, .82, 1.4], [x - .1, 1.05, 1.35], [x - .1, 1.16, 1.1]], .012, SOMBRE, plastique, 5); A.add(new THREE.SphereGeometry(.04, 8, 6).translate(x - .1, 1.17, 1.07), '#d81e5b', plastique); A.add(box(1, .05, .2, x, y1 - .06, .5), '#fff3d2', { em: 1.6 }); }
    for (const x of [-2.9, 0, 2.9]) { A.add(box(.5, .08, .5, x, .45, .45), SOMBRE); A.add(box(.5, .6, .07, x, .85, .16), SOMBRE); A.add(tube([x, 0, .45], [x, .45, .45], .04), GRIS, acier); }
    // antenne parabolique et climatiseur sur le toit
    A.add(new THREE.SphereGeometry(.75, 16, 6, 0, Math.PI * 2, 0, .9).rotateX(1).translate(3.4, y1 + 1.1, -.6), BLANC, { rough: .4 }); A.add(tube([3.4, y1 + .3, -.7], [3.4, y1 + 1.4, -.7], .05), GRIS, acier); A.add(box(1.4, .7, .9, -3, y1 + .72, -.8), '#cfd4d8', { rough: .5 }); A.add(box(6.7, .92, .1, 0, 3.05, 2.84), SOMBRE, plastique);
  }

  /* ---------- tribune latérale : béton, un niveau, toile tendue sur arcs ---------- */
  const LA = { B: 9, y0: 1.35, av: 1.2, d: .85, n: 9, m: .42, fin: 10.6 }; LA.rang = i => ({ d: LA.av + i * LA.d, y: LA.y0 + (i + 1) * LA.m }); LA.top = LA.rang(LA.n - 1).y;
  const arcY = d => 9.6 + 1.9 * Math.sin((1 - d / 12) * 1.9 + .1);
  function arcLateral(A, x) {
    A.add(profil([[.4, 1.05], [.4, .3], [1.6, .3], [8.8, 4.1], [10.6, 4.1], [10.6, 4.85], [8.8, 4.8], [1.2, 1.1]], .45, x), BETON2, { ao: .6 }); for (const [d, y] of [[1.6, .5], [5.6, 2.5], [10, 4.2]]) A.add(box(.45, y, .55, x, y / 2, -d), BETON2, { ao: .55 });
    // arc en profilé : âme et deux semelles, plus une béquille en V
    const D = []; for (let k = 0; k <= 16; k++) D.push(11.6 - k * .82); const ame = D.map(d => [d, arcY(d)]), bas = D.map((d, k) => [d, arcY(d) - .16 - .5 * Math.sin(Math.min(1, k / 16 + .25) * Math.PI)]).reverse();
    A.add(profil([...ame, ...bas], .06, x), BLEU, { rough: .45, metal: .2 });
    for (const e of [0, 1]) A.add(surface((u, v) => { const k = v * 16, d = 11.6 - k * .82; return [x + (u - .5) * .3, arcY(d) - (e ? .16 + .5 * Math.sin(Math.min(1, k / 16 + .25) * Math.PI) : -.02), -d]; }, 1, 16, e ? -1 : 1), BLEU, { rough: .45, metal: .2 });
    for (const [a, b] of [[[x, 4.7, -10.4], [x, arcY(11.4) - .4, -11.4]], [[x, 4.7, -10.4], [x, arcY(7.4) - .6, -7.4]]]) A.add(tube(a, b, .14, 10), BLEU, { rough: .45, metal: .2 }); A.add(tube([x, arcY(11.6), -11.6], [x, .2, -12.6], .03, 5), ACIER, acier); A.add(box(.7, .4, .7, x, .2, -12.6), BETON2);
  }
  function traveeLaterale() {
    const A = new Amas(), B = LA.B, p = [[0, LA.y0]]; for (let i = 0; i < LA.n; i++) { const q = LA.rang(i); p.push([q.d, q.y - LA.m], [q.d, q.y]); } p.push([LA.fin, LA.top], [LA.fin, LA.top - .3], [8.8, LA.top - .42], [LA.av, LA.y0 - .3], [0, LA.y0 - .3]); A.add(profil(p, B), BETON, { ao: dessous(.42) });
    for (let i = 0; i < LA.n; i++) { const q = LA.rang(i); A.add(box(1.2, .21, .4, 0, q.y - .315, -q.d + .2), BETON2); for (const [y, z] of [[q.y + .006, -q.d - .035], [q.y - .204, -q.d + .365]]) A.add(box(1.2, .014, .07, 0, y, z), JAUNE, plastique); }
    for (let i = 1; i < LA.n; i += 3) { const a = LA.rang(i), b = LA.rang(Math.min(LA.n - 1, i + 1)); garde(A, [0, a.y, -a.d - .1], [0, b.y, -b.d - .1], .95, JAUNE, .9); }
    A.add(box(B, LA.y0 + .5, .2, 0, (LA.y0 + .5) / 2, -.1), BETON); A.add(box(B, .14, .28, 0, LA.y0 + .56, -.1), JAUNE, { rough: .6 }); garde(A, [-B / 2, LA.y0 + .6, -.1], [B / 2, LA.y0 + .6, -.1], .5, ACIER, 1.8);
    // paroi arrière ajourée en lattes de bois, sol
    garde(A, [-B / 2, LA.top, -10.5], [B / 2, LA.top, -10.5], 1.1, ACIER, 1.5); for (let k = 0; k < 15; k++) A.add(box(.14, 3.4, .06, -4.2 + k * .6, 6.9, -10.62), k % 5 === 2 ? BLEU : BOIS, { rough: .7 }); for (const y of [5.4, 8.4]) A.add(box(B, .1, .08, 0, y, -10.56), GRIS, acier); A.add(box(B, .14, 12, 0, .03, -5.6), BETON2, { ao: .72 });
    // réserve grillagée sous les gradins et canalisation
    A.add(box(5, 2.6, .12, 0, 1.4, -7.4), '#8d989f', { rough: .7, ao: .6 }); for (const x of [-1.6, 1.2]) A.add(box(1.1, 2.1, .06, x, 1.12, -7.5), BLEU, { rough: .5, ao: .7 }); A.add(tube([-4.5, 3.5, -9.2], [4.5, 3.5, -9.2], .09, 8), GRIS, acier);
    arcLateral(A, -B / 2);
    // toile : tendue entre les arcs, creusée au milieu, bord avant en feston
    const nappe = e => (u, v) => { const s = Math.sin(u * Math.PI), d = 11.4 - v * (13 - 1.3 * s) - .35 * s; return [(u - .5) * B, arcY(d) - s * .75 - e, -d]; };
    A.add(surface(nappe(0), 14, 14, -1), '#ffffff', { rough: .6, tint: 1 }); A.add(surface(nappe(.03), 14, 14, 1), '#fbf6ec', { rough: .8, em: .34, tint: .45 }); // dessous : la toile laisse passer le soleil
    for (const u of [.2, .4, .6, .8]) { const L = []; for (let k = 0; k <= 8; k++) { const q = nappe(.045)(u, k / 8); L.push(q); } barre(A, L, .022, '#cfc6b4', { rough: .8 }, 3); } // coutures des laizes const bord = []; for (let k = 0; k <= 14; k++) bord.push(nappe(0)(k / 14, 1)); barre(A, bord, .04, ACIER, acier, 6);
    for (const x of [-2.4, 2.4]) { A.add(tube([x, arcY(3) - .75, -3], [x, arcY(3) - 1.3, -3], .02, 4), GRIS, acier); projecteur(A, x, arcY(3) - 1.65, -3, .8); } A.add(tube([-4.5, arcY(3) - .72, -3], [4.5, arcY(3) - .72, -3], .06, 7), ACIER, acier); return A.geo();
  }

  /* ---------- tribune démontable : échafaudage de tubes et planchers en aluminium, travée de 5 m ---------- */
  const DE = { B: 5, y0: 1.1, d: .8, n: 7, m: .4 }; DE.rang = i => ({ d: .9 + i * DE.d, y: DE.y0 + i * DE.m }); DE.fin = .9 + DE.n * DE.d; const galva = { rough: .38, metal: .7 };
  function cadreTubes(A, x) {
    const N = []; for (let k = 0; k <= 4; k++) { const d = .15 + k * 1.58, y = Math.max(DE.y0, DE.y0 + (d - .9) / DE.d * DE.m) - .12; N.push([d, y]); } const c = '#b9c0c5';
    N.forEach(([d, y], k) => {
      A.add(tube([x, .1, -d], [x, y + (k === 4 ? 1.3 : 0), -d], .035, 7), c, galva); A.add(box(.24, .02, .24, x, .13, -d), c, galva); A.add(box(.5, .09, .3, x, .06, -d), BOIS); A.add(tube([x, .13, -d], [x, .4, -d], .05, 7), GRIS, galva);
      for (let h = .5; h < y; h += .9) A.add(new THREE.CylinderGeometry(.085, .085, .03, 8).translate(x, h, -d), JAUNE, plastique);
      if (k) { const [e, z] = N[k - 1]; A.add(tube([x, .5, -e], [x, .5, -d], .028, 6), c, galva); A.add(tube([x, .5, -e], [x, y - .1, -d], .025, 6), c, galva); if (z > 1.6) A.add(tube([x, 1.4, -e], [x, 1.4, -d], .028, 6), c, galva); if (z > 2.4) A.add(tube([x, 2.3, -e], [x, 2.3, -d], .028, 6), c, galva); A.add(tube([x, z, -e], [x, y, -d], .04, 6), c, galva); }
    }); return N;
  }
  function traveeTubes() {
    const A = new Amas(), B = DE.B, c = '#b9c0c5', N = cadreTubes(A, -B / 2); cadreTubes(A, 0);
    for (const [d, y] of N) for (let h = .5; h < y; h += .9) A.add(tube([-B / 2, h, -d], [B / 2, h, -d], .028, 6), c, galva); for (const k of [1, 3, 4]) { const [d, y] = N[k]; A.add(tube([-B / 2, .5, -d], [0, y - .1, -d], .024, 5), c, galva); A.add(tube([B / 2, .5, -d], [0, y - .1, -d], .024, 5), c, galva); }
    for (let i = 0; i < DE.n; i++) { const q = DE.rang(i); for (let k = 0; k < 3; k++) A.add(box(B - .02, .05, .24, 0, q.y - .025, -q.d - .12 - k * .26), '#c9cfd3', { rough: .45, metal: .55, ao: dessous(.5) }); A.add(box(B - .02, .16, .02, 0, q.y - .1, -q.d), i % 2 ? '#aeb5ba' : ROUGE, { rough: .5, metal: .2 }); A.add(box(.9, .2, .3, 0, q.y - .3, -q.d + .15), '#c9cfd3', { rough: .45, metal: .55 }); A.add(box(.9, .012, .05, 0, q.y + .006, -q.d - .03), JAUNE, plastique); }
    for (let k = 0; k < 3; k++) A.add(box(B - .02, .05, .26, 0, DE.y0 - .025, -.13 - k * .28), '#c9cfd3', { rough: .45, metal: .55 }); garde(A, [-B / 2, DE.y0, -.04], [B / 2, DE.y0, -.04], 1.05, c, 1.25); const h = DE.rang(DE.n - 1).y; garde(A, [-B / 2, h, -DE.fin], [B / 2, h, -DE.fin], 1.3, c, 1.25);
    // bâche tendue à l'arrière (couleur d'instance)
    const pli = (u, v) => .09 * Math.sin(u * 25) * Math.sin(v * Math.PI) + .05 * Math.sin(u * 9 + v * 5), bache = e => (u, v) => [(u - .5) * (B - .16), .5 + v * (h + .4), -DE.fin - .12 - e - pli(u, v)];
    A.add(surface(bache(.01), 26, 8, -1), '#d2d2d2', { rough: .8, tint: 1 }); A.add(surface(bache(0), 26, 8, 1), '#d2d2d2', { rough: .8, tint: 1, ao: .55 });
    for (const y of [.5, h + .9]) for (let k = 0; k <= 10; k++) A.add(tube([(k / 10 - .5) * (B - .2), y + (y < 1 ? .06 : -.06), -DE.fin - .2], [(k / 10 - .5) * (B - .2), y + (y < 1 ? -.1 : .1), -DE.fin], .012, 4), '#f4f4f4', plastique);
    return A.geo();
  }

  // Écran géant : pylônes en treillis, caisson nervuré, visière, passerelle, lests ; face vers +z, centre à y = 9
  const EC = { w: 12.8, h: 7.2, y: 9.2 };
  function ecran(A) {
    const { w, h, y } = EC; for (const x of [-4.4, 4.4]) { pylone(A, x, -1.5, .5, y + h / 2 + .6, .45); A.add(tube([x, y, -2], [x, .4, -5.4], .09, 8), GRIS, acier); A.add(tube([x, y - 3, -2], [x, .4, -4], .06, 7), GRIS, acier); for (const z of [-5.4, -1.5]) for (const s of [-1, 1]) A.add(box(1.1, .8, 1.3, x + s * .58, .45, z), BETON); }
    A.add(box(w + .5, h + .5, .55, 0, y, -.55), '#20262c', { rough: .6, metal: .3 }); for (const [a, b, u, v] of [[w + .7, .25, 0, h / 2 + .2], [w + .7, .25, 0, -h / 2 - .2], [.25, h + .6, w / 2 + .2, 0], [.25, h + .6, -w / 2 - .2, 0]]) A.add(box(a, b, .5, u, y + v, -.1), ROUGE, { rough: .4 });
    for (let k = 0; k < 9; k++) A.add(box(.1, h, .18, -w / 2 + .8 + k * 1.4, y, -.9), GRIS, acier); for (let k = 0; k < 4; k++) A.add(box(w, .1, .14, 0, y - h / 2 + .9 + k * 1.8, -.98), GRIS, acier); for (let k = 0; k < 8; k++) A.add(box(.8, .5, .16, -5.4 + k * 1.54, y - 1.9, -.95), SOMBRE, acier);
    A.add(box(w + .7, .08, 1.1, 0, y + h / 2 + .36, .45), SOMBRE, acier); A.add(box(w, .08, .9, 0, y - h / 2 - .75, -.8), GRIS, acier); garde(A, [-w / 2, y - h / 2 - .7, -1.25], [w / 2, y - h / 2 - .7, -1.25], 1.05); for (const s of [-1, 1]) enceinte(A, s * (w / 2 + 1), y + 2.4, .2, 9);
    for (const s of [-1, 1]) A.add(tube([s * (w / 2 + .2), y + 3.7, -.2], [s * (w / 2 + 1.5), y + 3.7, -.2], .07), GRIS, acier); for (const x of [-4.8, -1.6, 1.6, 4.8]) A.add(new THREE.SphereGeometry(.12, 8, 6).translate(x, y + h / 2 + .5, .9), '#ffcf70', { em: 1.4 });
  }

  /* ---------- lettres faites de sièges (5 x 7 points, une chaîne par ligne, haut en premier) ---------- */
  const FONTE = { G: '01110 10001 10000 10111 10001 10001 01110', H: '10001 10001 10001 11111 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110', S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', L: '10000 10000 10000 10000 10000 10000 11111', I: '11111 00100 00100 00100 00100 00100 11111', N: '10001 11001 10101 10101 10011 10001 10001', E: '11111 10000 10000 11110 10000 10000 11111' };
  const lettre = (mot, col, lig) => { const k = Math.floor(col / 6), f = FONTE[mot[k]]; return !!f && col >= 0 && col % 6 < 5 && lig >= 0 && lig < 7 && f.split(' ')[6 - lig][col % 6] === '1'; };

  /* ---------- textes : atlas de 16 bandes au format 8:1 ---------- */
  const TEXTES = [['GHOSTLINE', '#14212e', JAUNE], ['ALLEZ LES FANTÔMES !', ROUGE, '#ffffff'], ['À FOND !', JAUNE, '#14212e'], ['PLUS VITE QUE TON OMBRE', '#ffffff', BLEU], ['VIRAGE NORD', BLEU, '#ffffff'], ['GÉNÉRATION 60', '#1d7a4c', '#ffffff'], ['ON LÂCHE RIEN', '#ffffff', ROUGE], ['LE COLLECTIF DU VIRAGE', '#2b2140', '#ffb52e'],
    ['TRIBUNE PRINCIPALE', '#14212e', '#ffffff'], ['BUVETTE', ROUGE, '#ffffff'], ['ACCÈS  A  B  C', BLEU, '#ffffff'], ['COMMENTATEURS   EN DIRECT', '#14212e', '#ff5a4a'], ['TRIBUNE EST', BLEU, JAUNE], ['TRIBUNE OUEST', '#1d7a4c', '#ffffff'], ['60 CERVEAUX, 1 CIRCUIT', '#d81e5b', '#ffffff'], ['PELOUSE', '#1d7a4c', '#ffffff']];
  function atlas(tex) {
    return matieres.at || (matieres.at = tex(2048, 1024, g => TEXTES.forEach(([t, b, f], k) => {
      const x = (k >> 3) * 1024, y = (k & 7) * 128; g.save(); g.beginPath(); g.rect(x, y, 1024, 128); g.clip(); g.fillStyle = b; g.fillRect(x, y, 1024, 128); g.fillStyle = f; g.fillRect(x, y + 7, 1024, 5); g.fillRect(x, y + 116, 1024, 5);
      if (k < 8 && k % 2) for (let i = 0; i < 6; i++) for (const e of [0, 1]) if ((i + e) % 2) { g.fillRect(x + i * 16, y + 20 + e * 44, 16, 44); g.fillRect(x + 1008 - i * 16, y + 20 + e * 44, 16, 44); }
      g.font = '800 88px "Saira Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 512, y + 68, 780); g.restore();
    })));
  }

  const modeles = {}, modele = (n, f) => modeles[n] || (modeles[n] = f());

  Decor.part('stade', 'tribunes', 10, function* (ctx) {
    const { T, HW, r, S, grp, at, clear, many, detail, add, tex, std, lin, TX, tick, occupy, libre } = ctx;
    const mat = structure(), divers = new Amas(), sieges = [], drapeaux = [], textes = { p: [], u: [], i: [] }, verres = { p: [], i: [] };
    let public_ = 0; const LONG = T.N > 2200, MAXI = LONG ? 4300 : 3600, rouge = lin(ROUGE), jaune = lin(JAUNE), bleu = lin(BLEU), blanc = lin('#eef1f3'), marine = lin('#12305a'), palette = [rouge, jaune, bleu, lin('#1d7a4c'), lin('#d81e5b'), lin('#12305a')];

    /* ---------- placement ---------- */
    // Repère d'une tribune : au bord de la piste en s, côté c (+1 gauche, -1 droite), façade à `ec` m du bord
    function repere(s, c, ec) {
      const a = at(s, c * (HW + ec)), rot = a.h + (c < 0 ? Math.PI : 0), co = Math.cos(rot), si = Math.sin(rot);
      const m = new THREE.Matrix4().makeRotationY(rot).setPosition(a.x, 0, -a.y);
      return { s, c, m, rot, h: rot - Math.PI / 2, monde: (x, z) => [a.x + x * co + z * si, a.y + x * si - z * co] };
    }
    // Emprise des stands et de leur cour (stade-paddock.js, construit après) : à gauche du départ
    const p0 = at(52, 0), paddock = (x, y) => { const u = x - p0.x, v = y - p0.y, c = Math.cos(p0.h), d = Math.sin(p0.h), l = v * c - u * d; return Math.abs(u * c + v * d) < 56 && l > 0 && l < HW + 50; };
    // Le rectangle (demi-longueur, profondeur) est-il libre et loin de toute la piste ?
    function tient(q, demi, prof, marge) {
      const n = Math.ceil(demi / 3); for (let i = -n; i <= n; i++) for (let k = 0; k <= 4; k++) { const [x, y] = q.monde(demi * i / n, -prof * k / 4); if (!clear(x, y, HW + marge) || !libre(x, y, 1.5) || paddock(x, y)) return false; } return true;
    }
    const stands = s => { s = (s % T.N + T.N) % T.N; return s < 135 || s > T.N - 25; }; // côté gauche du départ : réservé aux stands
    function cherche(cibles, tailles, demi, prof, ec = 5.4) {
      for (const n of tailles) for (const [s0, c, rayon] of cibles) for (let k = 0; k <= rayon; k += 5) for (const e of k ? [k, -k] : [0]) {
        const s = s0 + e; if (c > 0 && stands(s)) continue; const q = repere(s, c, ec); if (!tient(q, demi(n), prof, ec - 1.6)) continue;
        const L = demi(n), p = Math.ceil(L * 2 / prof); for (let i = 0; i < p; i++) { const [x, y] = q.monde(-L + (i + .5) * 2 * L / p, -prof / 2); occupy(x, y, prof * .62); } return { ...q, n };
      } return null;
    }

    /* ---------- outils de pose ---------- */
    const local = (q, x, y, z, rot = 0) => q.m.clone().multiply(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z));
    const poser = (m, f) => { divers.m = m; f(divers); divers.m = null; };
    function verre(g, m) { const b = verres.p.length / 3, p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m); verres.p.push(v.x, v.y, v.z); } for (const j of g.index.array) verres.i.push(b + j); }
    // Bande de texte n, centrée en (x, y, z), large de w ; `pli` = ondulation d'une toile
    function texte(n, m, x, y, z, w, pli = 0, face = 1) {
      const h = w / 8, u0 = (n >> 3) / 2, v0 = 1 - ((n & 7) + 1) / 8, b = textes.p.length / 3, k = pli ? 16 : 1, f = r() * 6;
      for (let j = 0; j <= 1; j++) for (let i = 0; i <= k; i++) { const a = i / k, p = V(x + face * (a - .5) * w, y + (j - .5) * h - (pli ? Math.sin(a * Math.PI * 4) ** 2 * .05 * j : 0), z + pli * (Math.sin(a * 19 + f) * .5 + .6) * (j ? .5 : 1)).applyMatrix4(m); textes.p.push(p.x, p.y, p.z); textes.u.push(u0 + (.002 + a * .996) / 2, v0 + (.01 + j * .98) / 8); }
      for (let i = 0; i < k; i++) { const c = b + i, d = c + k + 1; textes.i.push(c, c + 1, d + 1, c, d + 1, d); }
    }
    function personne(q, x, y, z, kind, dh = 0, o = {}) { if (public_ >= MAXI) return; public_++; const [a, b] = q.monde(x, z); S.people.push({ x: a, y: b, z: y, h: q.h + dh + (r() - .5) * .35, kind, ...o }); }
    // Un siège ; `plein` = probabilité d'être occupé (par petits groupes)
    // `tenue` : couleur du bloc de supporters (portée par `part` des gens), qui dessine de loin de grandes taches de couleur
    function siegeEn(q, x, y, d, couleur, plein, tenue, part = .5) {
      const [a, b] = q.monde(x, -d), g = Math.sin(x * .9 + d * 1.7 + q.s) + Math.sin(x * .37 - d * 2.3 + q.s * 2), oc = r() < Math.min(.98, plein * (1 + .06 * g)) && public_ < MAXI; sieges.push({ x: a, y: b, z: y, h: q.h, c: couleur, oc }); if (oc) personne(q, x, y + .435, -d, 'assis', 0, tenue && r() < part ? { c: tenue } : undefined);
    }
    const vert = lin('#1d7a4c'), craie = lin('#ffffff'), foules = [lin('#1c4f96'), lin('#17386e'), lin('#2a6fc0')], porte = () => ({ nom: ctx.saison === 'hiver' ? 'hiver' : 'fan', tenu: 'drapeau', fete: 1 }); // un drapeau est toujours tenu par quelqu'un
    function drapeau(q, x, y, z, haut, s = 1) { poser(q.m, A => { A.add(tube([x, y, z], [x, y + haut, z], .035 * s + .01, 7), ACIER, acier); A.add(new THREE.SphereGeometry(.07 * s + .02, 8, 6).translate(x, y + haut, z), JAUNE, acier); }); const [a, b] = q.monde(x, z); drapeaux.push({ x: a, y: b, z: y + haut - .05, h: .55 + (r() - .5) * .3, s, c: palette[drapeaux.length % palette.length] }); }
    const instances = (n, f, L) => { if (!L.length) return; const m = new THREE.InstancedMesh(modele(n, f), mat, L.length); L.forEach(([M, c], i) => { m.setMatrixAt(i, M); m.setColorAt(i, c); }); m.receiveShadow = true; m.castShadow = n === 'grande'; m.frustumCulled = false; grp.add(m); };

    /* ---------- grande tribune ---------- */
    const travG = [], grande = cherche([[62, -1, 60], [T.N - 40, -1, 60], [T.N * .5, 1, T.N * .35], [T.N * .5, -1, T.N * .4]], [7, 6, 5, 4, 3], n => n * GP.B / 2 + 6, 24);
    if (grande) {
      const q = grande, n = q.n, B = GP.B, L = n * B, mil = Math.floor(n / 2), cab = (mil - (n - 1) / 2) * B;
      // le nom du jeu en sièges blancs, de part et d'autre de la cabine (un point = deux sièges)
      const PX = 1.03, mots = [['GHOST', -L / 2, cab - B / 2], ['LINE', cab + B / 2, L / 2]].map(([mot, a, b]) => ({ mot, x: (a + b) / 2 - (mot.length * 6 - 1) * PX / 2, ok: (mot.length * 6 - 1) * PX < b - a + .4 }));
      const blancEn = (x, i) => mots.some(q => q.ok && lettre(q.mot, Math.floor((x - q.x) / PX), i));
      for (let b = 0; b < n; b++) {
        if (Decor.souffle()) yield; const x0 = (b - (n - 1) / 2) * B; travG.push([local(q, x0, 0, 0), b % 2 ? blanc : rouge]);
        for (let i = 0; i < GP.n1; i++) { const k = GP.bas(i); for (const s of [-1, 1]) for (let j = 0; j < 8; j++) { const x = x0 + s * (.92 + j * .53), v = Math.sin(x * .16) * 2.2 + 4.6; siegeEn(q, x, k.y, k.d + .55, i > v + 2 ? rouge : i > v ? jaune : i > v - 1.2 ? blanc : bleu, .95, i > v + 2 ? rouge : i > v ? jaune : i > v - 1.2 ? blanc : bleu); } }
        for (let i = 0; i < GP.n2; i++) { if (b === mil && i > 3) continue; const k = GP.haut(i); for (let j = 0; j < 17; j++) { const x = x0 + (j - 8) * .515; siegeEn(q, x, k.y, k.d + .55, blancEn(x, i) ? blanc : marine, .93, blancEn(x, i) ? craie : foules[(b + i) % 3], blancEn(x, i) ? 1 : .86); } }
        for (let k = 0; k < 3; k++) if (r() < .75) personne(q, x0 + (r() - .5) * 1.8, GP.yc, -10.4 - r() * .8, 'debout', 0, k ? undefined : porte()); if (r() < .7) personne(q, x0 + (r() - .5) * 7, GP.top, -20.3, 'debout');
        poser(q.m, A => { if (b % 2 === 0) enceinte(A, x0, toitY(1.5) - 1.6, -1.5); });
        texte([1, 0, 3, 2, 14, 0, 6][b % 7], q.m, x0, 1.28, .05, 8.6, .05); if (b !== mil) texte([4, 7, 5, 6, 3, 1, 2][b % 7], q.m, x0 - .3, GP.yh + .32, -11.93, 4.6, .04); texte(10, q.m, x0, GP.yc + 2.32, -11.9, 2.5);
        if (b % 2) { const m = local(q, x0, 0, -15.6); poser(m, buvette); texte(9, m, 0, 3.5, -1.6, 3.6, 0, -1); poser(m, A => A.add(box(3.7, .52, .1, 0, 3.5, -1.53), SOMBRE, plastique)); for (let k = 0; k < 2; k++) personne(q, x0 - 1.4 + k * 2.6, .1, -15.5, 'serveur', Math.PI); for (let k = 0; k < 3; k++) personne(q, x0 - 2 + k * 1.7 + r() * .5, .1, -17.9 - r(), 'debout'); }
        if (b) drapeau(q, x0 - B / 2, 17.6, -21.6, 3.6);
      }
      poser(q.m, A => {
        portique(A, L / 2);
        for (const s of [-1, 1]) {
          // murs de rive en crémaillère, garde-corps, petit escalier d'accès
          const x = s * (L / 2 + .14); A.add(profil([[0, .1], [0, 2.3], [1.3, 2.4], [9.8, 6.7], [12, 6.75], [12, 5.2], [9.8, 5], [2, 1.2], [2, .1]], .26, x), BETON); A.add(profil([[12, 7.5], [12, 8.8], [12.9, 8.8], [19.7, 12.6], [21.2, 12.65], [21.2, 11], [19.7, 10.9], [12.9, 7.5]], .26, x), BETON); garde(A, [x, 2.35, -1.2], [x, 6.65, -9.8], .5, ACIER, 1.5); garde(A, [x, 8.8, -12.9], [x, 12.6, -19.7], .5, ACIER, 1.5); garde(A, [x, 6.7, -9.8], [x, 6.7, -12], .5);
          A.add(volee(2.6, GP.y0, 1.1, 8).rotateY(s > 0 ? Math.PI : 0).translate(s * (L / 2 + 2.85), 0, -.7), BETON2); garde(A, [s * (L / 2 + 2.7), .2, -.2], [s * (L / 2 + .3), GP.y0, -.2], 1, JAUNE, 1.1);
          // rive de toit cintrée
          A.add(surface((u, v) => { const d = 22.6 - u * 24.8; return [s * (L / 2 + .06), toitY(d) + .16 - v * .42, -d]; }, 14, 1, s > 0 ? -1 : 1), ROUGE, { rough: .4 }); A.add(surface((u, v) => { const d = 22.6 - u * 24.8; return [s * (L / 2 + .02), toitY(d) + .16 - v * .42, -d]; }, 14, 1, s > 0 ? 1 : -1), ROUGE, { rough: .4, ao: .7 });
        }
      });
      for (const s of [-1, 1]) { const m = local(q, s * (L / 2 + 3), 0, -17.7, s > 0 ? 0 : Math.PI); poser(m, tour); drapeau(q, s * (L / 2 + 3), 15, -17.7, 4.4, 1.25); }
      const mc = local(q, cab, 10.05, -16.6); poser(mc, A => cabine(A, g => verre(g, mc))); poser(q.m, A => { for (const s of [-1, 1]) A.add(box(.4, 1.2, 3.4, cab + s * 4, 9.6, -16.6), BETON2, { ao: .7 }); }); texte(11, mc, 0, 3.05, 2.9, 6.5); texte(8, mc, 0, .36, 1.88, 5.2); for (const x of [-2.9, 0, 2.9]) personne(q, cab + x, 10.55, -16.15, 'assis');
    }
    instances('grande', traveeGrande, travG);

    /* ---------- tribunes latérales ---------- */
    if (Decor.souffle()) yield; const travL = [], lat = [], places = [[T.N * .33, 12], [T.N * .72, 13]]; if (T.open) places.unshift([T.fin - 6, 13, 1], [T.fin - 6, 12, -1]); else if (LONG) places.push([T.N * .86, 12]); // à l'arrivée : une tribune de chaque côté
    places.forEach(([s, nom, cote], k) => {
      const q = cherche(cote ? [[s, cote, 40]] : [[s, 1, 90], [s, -1, 90], [s, 1, 200], [s, -1, 200]], cote ? [6, 5, 4, 3] : [4, 3, 2], n => n * LA.B / 2 + 2.6, 13.4); if (!q) return; lat.push(q); const L = q.n * LA.B;
      for (let b = 0; b < q.n; b++) {
        const x0 = (b - (q.n - 1) / 2) * LA.B; travL.push([local(q, x0, 0, 0), k ? jaune : blanc]);
        for (let i = 0; i < LA.n; i++) { const g = LA.rang(i); for (const s2 of [-1, 1]) for (let j = 0; j < 7; j++) { const x = x0 + s2 * (.92 + j * .53), z = Math.floor((x + 100 + (i % 6 < 3 ? i % 6 : 6 - i % 6) * 1.06) / 3.2) % 2; siegeEn(q, x, g.y, g.d + .55, k ? (z ? lin('#1d7a4c') : jaune) : z ? bleu : blanc, .9, k ? (z ? vert : jaune) : z ? bleu : rouge); } }
        if (r() < .8) personne(q, x0 + (r() - .5) * 6, LA.top, -9.8, 'debout', 0, b % 2 ? porte() : undefined); texte([2, 5, 1, 6][(b + k) % 4], q.m, x0, 1.0, .04, 7, .05); if (b) drapeau(q, x0 - LA.B / 2, arcY(11.6), -11.6, 3.2);
      }
      poser(q.m, A => {
        arcLateral(A, L / 2); for (const s2 of [-1, 1]) { const x = s2 * (L / 2 + .12); A.add(profil([[0, .1], [0, 2], [1.2, 2.1], [8.85, 6.1], [10.6, 6.1], [10.6, 4.6], [8.85, 4.6], [2, .9], [2, .1]], .22, x), BETON); garde(A, [x, 2.05, -1.2], [x, 6.05, -8.8], .5, ACIER, 1.5); A.add(volee(2.1, LA.y0, 1, 7).rotateY(s2 > 0 ? Math.PI : 0).translate(s2 * (L / 2 + 2.3), 0, -.65), BETON2); garde(A, [s2 * (L / 2 + 2.2), .2, -.18], [s2 * (L / 2 + .3), LA.y0, -.18], 1, JAUNE, 1); }
        enceinte(A, -2, arcY(1) - 1.9, -1, 5); enceinte(A, 2, arcY(1) - 1.9, -1, 5);
        A.add(box(6.4, .96, .14, 0, arcY(-1) + .5, .7), SOMBRE, acier); for (const x of [-2.6, 2.6]) A.add(tube([x, arcY(-.6) - .7, .3], [x, arcY(-1) + .9, .62], .05), GRIS, acier);
      }); texte(nom, q.m, 0, arcY(-1) + .5, .78, 6.2);
    });
    if (Decor.souffle()) yield; instances('laterale', traveeLaterale, travL);

    /* ---------- tribune démontable ---------- */
    const travD = [], dem = cherche([[T.N * .5, -1, 120], [T.N * .5, 1, 120], [T.N * .5, -1, T.N * .45], [T.N * .5, 1, T.N * .45]], [6, 5, 4, 3], n => n * DE.B / 2 + 2, 7.6);
    if (dem) {
      const q = dem, L = q.n * DE.B; for (let b = 0; b < q.n; b++) { const x0 = (b - (q.n - 1) / 2) * DE.B; travD.push([local(q, x0, 0, 0), b % 2 ? blanc : bleu]); for (let i = 0; i < DE.n; i++) { const g = DE.rang(i); for (const s of [-1, 1]) for (let j = 0; j < 4; j++) siegeEn(q, x0 + s * (.72 + j * .5), g.y, g.d + .5, (i + b) % 3 ? rouge : blanc, .88, b % 2 ? jaune : bleu); } texte([6, 3, 0, 2, 7, 1][b % 6], q.m, x0, 1.55, .02, 4.6, .05); texte([0, 14][b % 2], q.m, x0, 2.6, -DE.fin - .34, 4.2, 0, -1); }
      poser(q.m, A => { cadreTubes(A, L / 2); for (const s of [-1, 1]) { const x = s * L / 2, a = DE.rang(0), b = DE.rang(DE.n - 1); garde(A, [x, a.y, -a.d], [x, b.y, -DE.fin], 1.1, '#b9c0c5', 1.2); garde(A, [x, a.y, 0], [x, a.y, -a.d], 1.05, '#b9c0c5', 1); for (let k = 0; k < 5; k++) A.add(box(.34, .05, 1, s * (L / 2 + 1.5 - k * .33), .2 + k * .2, -.5), '#c9cfd3', { rough: .45, metal: .55 }); garde(A, [s * (L / 2 + 1.6), .15, 0], [s * (L / 2 + .1), 1.1, 0], 1, '#b9c0c5', 1); } });
    }
    instances('tubes', traveeTubes, travD);

    /* ---------- butte herbeuse ---------- */
    const buttes = [], touffes = [], teinte = lin('#ffffff'); // une couleur d'instance est obligatoire : la matière est partagée
    for (const f of [.2, .6, .87]) {
      if (Decor.souffle()) yield; const q = cherche([[T.N * f, -1, 80], [T.N * f, 1, 80]], [1, .7], n => 24 * n, 19, 4.6); if (!q) continue; const D = 24 * q.n, P = 19, lisse = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
      const haut = (x, d) => lisse(d / 11.5) * lisse((P - d) / 6) * lisse((D - Math.abs(x)) / 9) * (3.7 + .35 * Math.sin(x * .21 + q.s) + .2 * Math.sin(x * .5 + d * .4)); buttes.push({ q, D, P, haut });
      for (let k = 0; k < 74 * q.n; k++) { const x = (r() * 2 - 1) * (D - 6), d = 3 + r() * 8.5; personne(q, x, haut(x, d) - .02, -d, 'debout', 0, k % 9 ? undefined : porte()); } for (let k = 0; k < 420; k++) { const x = (r() * 2 - 1) * (D - 1), d = .4 + r() * (P - 1), [a, b] = q.monde(x, -d); touffes.push({ x: a, y: b, z: haut(x, d) - .03, h: r() * 6, s: .7 + r() * .8, c: teinte }); }
      poser(q.m, A => {
        // sentier de rondins, parasols, nappes, glacières, clôture de corde
        for (let k = 0; k < 13; k++) { const d = 1.4 + k * .8, y = haut(2, d); A.add(tube([.9, y + .03, -d], [3.1, y + .03, -d], .11, 8), BOIS); A.add(box(2, .06, .74, 2, y + .01, -d - .42), '#a08a66'); for (const x of [.95, 3.05]) A.add(tube([x, y - .3, -d + .1], [x, y + .16, -d + .1], .05, 6), '#7a5532'); }
        for (let k = 0; k < 7; k++) {
          const x = (k - 3) * D * .24 + (r() - .5) * 3 + (k === 3 ? 6 : 0), d = 5 + r() * 5.5, y = haut(x, d), c = [ROUGE, BLEU, JAUNE, '#1d7a4c'][k % 4]; if (Math.abs(x) > D - 5) continue;
          A.add(tube([x, y, -d], [x + .12, y + 2.5, -d], .025, 6), BLANC, acier); for (let i = 0; i < 10; i++) { const g = new THREE.ConeGeometry(1.35, .5, 10, 2, true, i * Math.PI / 5, Math.PI / 5); if (!i) g.computeVertexNormals(); A.add(g.translate(x + .12, y + 2.4, -d), i % 2 ? BLANC : c, { rough: .7 }); A.add(new THREE.CylinderGeometry(1.35, 1.35, .14, 1, 1, true, i * Math.PI / 5, Math.PI / 5).translate(x + .12, y + 2.09, -d), i % 2 ? BLANC : c, { rough: .7 }); }
          const x2 = x + 1.3, pente = Math.atan((haut(x2, d + .5) - haut(x2, d - .5))); for (let i = 0; i < 4; i++) A.add(box(.4, .03, 1.5, -.6 + i * .4, 0, 0).rotateX(pente).translate(x2, haut(x2, d) + .04, -d), i % 2 ? BLANC : c); const g = haut(x2 + 1.1, d); A.add(box(.55, .34, .36, x2 + 1.1, g + .2, -d), BLEU, plastique); A.add(box(.57, .08, .38, x2 + 1.1, g + .4, -d), BLANC, plastique); barre(A, [[x2 + .85, g + .4, -d], [x2 + .85, g + .56, -d], [x2 + 1.35, g + .56, -d], [x2 + 1.35, g + .4, -d]], .015, BLANC, plastique, 4);
        }
        let av = null; for (let x = -D + 2; x <= D - 2; x += 2.4) { const y = haut(x, .8), p = [x, y + .95, -.8]; A.add(tube([x, y - .1, -.8], [x, y + 1.02, -.8], .055, 7), BOIS); if (av) for (const e of [0, .42]) barre(A, [0, .25, .5, .75, 1].map(t => [av[0] + (x - av[0]) * t, av[1] + (p[1] - av[1]) * t - e - .3 * t * (1 - t), -.8]), .016, '#d9c9a0', {}, 4); av = p; }
      }); const y = haut(-7, 2.4); poser(q.m, A => { A.add(box(4.2, .62, .08, -7, y + 1.7, -2.45), BOIS); for (const s of [-1.8, 1.8]) A.add(tube([-7 + s, y - .2, -2.5], [-7 + s, y + 2.1, -2.5], .06), BOIS); }); texte(15, q.m, -7, y + 1.7, -2.38, 4);
    }
    if (Decor.souffle()) yield; if (buttes.length) {
      const p = [], u = [], id = []; for (const { q, D, P, haut } of buttes) { const nx = 48, nd = 22, b = p.length / 3; for (let j = 0; j <= nd; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx * 2 - 1) * D, d = j / nd * P, [a, c] = q.monde(x, -d), e = haut(x, d); p.push(a, e < .02 ? -.1 : e, -c); u.push((a + 2500) / 5000, (c + 2500) / 5000); } for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) { const a = b + j * (nx + 1) + i, c = a + nx + 1; id.push(a, a + 1, c + 1, a, c + 1, c); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(id); g.computeVertexNormals();
      add(g, Saison.enneiger(matieres.he, { vegetal: 1 }) || Saison.enneiger(matieres.he = std({ map: TX.grass, color: 0x8b8a6c, normalMap: TX.nWild, normalScale: new THREE.Vector2(.9, .9), roughness: 1, envMapIntensity: .25 }), { vegetal: 1 }), {});
      const brins = modele('brins', () => { const A = new Amas(); for (let k = 0; k < 9; k++) { const a = k * 2.4, e = .05 + k * .012, g = new THREE.ConeGeometry(.018, .3 + (k % 3) * .08, 3, 1, true).translate(0, .15, 0).rotateZ(.2 + (k % 4) * .1).rotateY(a).translate(Math.cos(a) * e, 0, Math.sin(a) * e); A.add(g, k % 3 ? '#5f9c33' : '#79b344', { rough: .85 }); } return A.geo(); }); detail(many(brins, mat, touffes, { recv: 1 }));
    }

    /* ---------- écrans géants ---------- */
    const faces = [], lieux = []; for (const [s0, vise] of [[165, 80], [T.N * .55, 70]]) for (let k = 0, ok = 0; k < 130 && !ok; k += 5) for (const c of [-1, 1]) {
      const a = at(s0 + k, c * (HW + 13)); if (ok || c > 0 && stands(s0 + k) || !clear(a.x, a.y, HW + 10.5) || !libre(a.x, a.y, 8)) continue; ok = 1; occupy(a.x, a.y, 9); lieux.push(s0 + k | 0, c);
      const b = at(s0 + k - vise, 0), h = Math.atan2(b.y - a.y, b.x - a.x), m = new THREE.Matrix4().makeRotationY(h + Math.PI / 2).setPosition(a.x, 0, -a.y); poser(m, ecran); faces.push(new THREE.PlaneGeometry(EC.w, EC.h).translate(0, EC.y, .04).applyMatrix4(m));
    }
    if (Decor.souffle()) yield; if (faces.length) {
      const p = [], u = [], id = []; faces.forEach((g, k) => { p.push(...g.attributes.position.array); u.push(...g.attributes.uv.array); for (const j of g.index.array) id.push(j + k * 4); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(id);
      const image = imageEcran(tex, T), m = matieres.ec || (matieres.ec = matiereEcran()); if (Decor.souffle()) yield; if (m.map) m.map.dispose(); m.map = image; image.repeat.set(1, 1 / 3); add(g, m, { noRecv: 1 }); tick(t => { image.offset.y = Math.floor(t / 7) % 3 / 3; });
    }

    /* ---------- grillage de protection devant les tribunes ---------- */
    const mailles = { p: [], u: [], i: [] }, COUPE = [[1.5, .1], [1.5, 3.1], [1.38, 3.7], [1.08, 4.2], [.7, 4.55]];
    for (const [q, L] of [[grande, grande && grande.n * GP.B + 14], [dem, dem && dem.n * DE.B + 10]]) if (q) grillage(q.s - L / 2, q.s + L / 2, q.c);
    function grillage(s0, s1, c) {
      let av = null; const n = Math.round((s1 - s0) / 3); for (let k = 0; k <= n; k++) {
        const s = Math.round(s0 + k * 3), P = COUPE.map(([o, y]) => { const a = at(s, c * (HW + o)); return [a.x, y, -a.y]; }), sol = at(s, c * (HW + 1.5)); if (!clear(sol.x, sol.y, HW + 1.2)) { av = null; continue; }
        barre(divers, P, .055, GRIS, acier, 8); const pied = at(s, c * (HW + 2.5)); divers.add(tube([pied.x, .1, -pied.y], [P[1][0], 2.4, P[1][2]], .035, 6), GRIS, acier); divers.add(new THREE.CylinderGeometry(.22, .26, .3, 10).translate(P[0][0], .1, P[0][2]), BETON2);
        if (av) {
          for (const y of [.35, 1.4, 2.3, 3.1]) divers.add(tube([av[0][0], y, av[0][2]], [P[0][0], y, P[0][2]], .014, 4), '#c9d0d5', acier); for (const j of [3, 4]) divers.add(tube(av[j], P[j], j === 4 ? .03 : .014, 5), '#c9d0d5', acier);
          let l = 0; const b = mailles.p.length / 3; COUPE.forEach((e, j) => { if (j) l += Math.hypot(e[0] - COUPE[j - 1][0], e[1] - COUPE[j - 1][1]); mailles.p.push(...av[j], ...P[j]); mailles.u.push(k * 3, l, k * 3 + 3, l); if (j) mailles.i.push(b + j * 2 - 2, b + j * 2 - 1, b + j * 2 + 1, b + j * 2 - 2, b + j * 2 + 1, b + j * 2); });
        } av = P;
      }
    }
    if (mailles.p.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(mailles.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(mailles.u, 2)); g.setIndex(mailles.i); g.computeVertexNormals();
      const m = matieres.gr || (matieres.gr = std({ transparent: true, depthWrite: false, side: THREE.DoubleSide, metalness: .4, roughness: .5, map: tex(256, 256, (c, w) => { c.clearRect(0, 0, w, w); c.strokeStyle = '#cdd4d9'; c.lineWidth = 4; c.lineCap = 'square'; for (let k = -5; k <= 5; k++) { const x = k * w / 5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w, w); c.moveTo(x + w, 0); c.lineTo(x, w); c.stroke(); } }, true) })); m.map.repeat.set(2, 2); add(g, m, { noRecv: 1 }).renderOrder = 2;
    }

    /* ---------- dessin des listes communes ---------- */
    sieges.sort((a, b) => b.oc - a.oc); if (sieges.length) Decor.lod(ctx, sieges, [[modele('siegeFin', () => siege(1)), mat]], [[modele('siege', () => siege(0)), mat]], 11, 60);
    const m = new THREE.Mesh(divers.geo(), mat); if (Decor.souffle()) yield; m.castShadow = m.receiveShadow = true; grp.add(m);
    if (textes.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(textes.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(textes.u, 2)); g.setIndex(textes.i); g.computeVertexNormals(); add(g, matieres.te || (matieres.te = std({ map: atlas(tex), roughness: .7, side: THREE.DoubleSide, envMapIntensity: .5 })), {}); }
    if (verres.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verres.p, 3)); g.setIndex(verres.i); g.computeVertexNormals(); add(g, vitre(), { noRecv: 1 }).renderOrder = 3; }
    many(modele('drapeau', () => new THREE.PlaneGeometry(2.4, 1.5, 18, 4).translate(1.23, -.75, 0)), toile(), drapeaux);
    if (World.log) console.warn('tribunes : sièges', sieges.length, 'public', public_, 'divers', divers.i.length / 3 | 0, 'drapeaux', drapeaux.length, 'travées', travG.length, travL.length, travD.length, 'buttes', buttes.length, 'écrans', faces.length, 'en', [grande, ...lat, dem, ...buttes.map(b => b.q)].filter(Boolean).map(q => (q.s | 0) + (q.c > 0 ? 'G' : 'D') + q.n).join(' '), lieux.join(' '));
  });

  /* ---------- image des écrans : trois vues l'une sous l'autre ---------- */
  function imageEcran(tex, T) {
    return tex(1024, 1728, g => {
      const f = (t, x, y, s, c, a = 'left', large = 920) => { g.font = `800 ${s}px "Saira Condensed","Arial Narrow",sans-serif`; g.fillStyle = c; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(t, x, y, large); };
      const fond = (y, a, b) => { const q = g.createLinearGradient(0, y, 1024, y + 576); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, y, 1024, 576); };
      fond(0, '#0c1f38', '#e03a1c'); g.save(); g.beginPath(); g.rect(0, 0, 1024, 576); g.clip(); g.globalAlpha = .16; g.fillStyle = '#fff'; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(k * 150 - 200, 576); g.lineTo(k * 150, 0); g.lineTo(k * 150 + 60, 0); g.lineTo(k * 150 - 140, 576); g.fill(); } g.restore(); f('GHOSTLINE', 512, 250, 210, '#ffd200', 'center'); f('60 CERVEAUX SUR LA MÊME PISTE', 512, 410, 58, '#ffffff', 'center');
      // plan du circuit réel
      fond(576, '#07131f', '#12395e'); const [x0, y0, x1, y1] = T.box, k = Math.min(560 / (x1 - x0), 430 / (y1 - y0)), X = i => 340 + (T.X[i] - (x0 + x1) / 2) * k, Y = i => 880 - (T.Y[i] - (y0 + y1) / 2) * k;
      for (const [w, c] of [[20, '#ffffff'], [11, '#e03a1c']]) { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < T.N; i += 3) g.lineTo(X(i), Y(i)); g.closePath(); g.stroke(); } g.fillStyle = '#ffd200'; for (const p of [.1, .13, .31, .52, .8]) { const i = p * T.N | 0; g.beginPath(); g.arc(X(i), Y(i), 13, 0, 7); g.fill(); } f('CIRCUIT', 700, 690, 80, '#ffd200', 'left', 290); f(T.N + ' m', 700, 790, 110, '#ffffff', 'left', 290); f('TOUR EN DIRECT', 700, 890, 46, '#9fd0ff', 'left', 290);
      fond(1152, '#0b1016', '#23313f'); f('CLASSEMENT', 60, 1212, 74, '#ffd200'); ['CERVEAU 12', 'CERVEAU 41', 'CERVEAU 07', 'CERVEAU 33', 'CERVEAU 58'].forEach((n, i) => { const y = 1296 + i * 84; g.fillStyle = i ? '#ffffff14' : '#e03a1c'; g.fillRect(40, y - 36, 944, 72); f(i + 1 + '', 80, y, 58, '#ffffff'); f(n, 170, y, 58, '#ffffff', 'left', 520); f(i ? '+' + (i * .374 + .12).toFixed(3) : 'EN TÊTE', 960, y, 52, '#bfe6ff', 'right', 230); });
    });
  }
  // Dalle lumineuse : pixels visibles de près, fondus de loin
  function matiereEcran() {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 1.05, 1.05) }); m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 g=vec2(vUv.x*256.,vUv.y*432.),c=abs(fract(g)-.5);float net=clamp(1.-length(fwidth(g))*1.2,0.,1.);diffuseColor.rgb*=mix(1.,1.35*smoothstep(.5,.3,max(c.x,c.y)),net);`); }; m.customProgramCacheKey = () => 'tribune-ecran'; return m;
  }
})();
