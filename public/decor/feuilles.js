/* Feuilles mortes de l'automne et pétales du printemps.
   - Toutes les feuilles du circuit existent pour de bon (position, orientation, état) : ce qui a été balayé, écrasé ou déchiré
     au premier tour l'est encore au suivant. Elles sont rangées par cases de 3 m ; une case endormie ne coûte rien.
   - Seules les feuilles réveillées (souffle, roue, choc, rafale) sont calculées, une par une, avec une aérodynamique de plaque mince :
     grande traînée de face, faible de profil, d'où le battement, la vrille et le plané.
   - Deux dessins : feuilles détaillées près des caméras, les mêmes en plus simple au loin. Un troisième ne sert qu'aux ombres des feuilles en vol.
   Repère du calcul : celui de three (x, altitude, -y). */
const Feuilles = (() => {
  'use strict';
  const { sin, cos, abs, min, max, sqrt, hypot, floor, exp, PI, random } = Math, TOUR = PI * 2;
  const lin = c => new THREE.Color(c).convertSRGBToLinear();

  /* ================= formes ================= */
  /* Une feuille = 8 points sur la nervure centrale (m) et 8 sur chaque bord (b : [x, z]), base à gauche, pointe à droite, longueur 1.
     creux : bords relevés ; arc : pointe relevée ; roule : rayon d'enroulement ; tige : longueur du pétiole. */
  const FORMES = [
    { nom: 'erable', m: [-.28, -.2, -.1, -.02, .08, .2, .34, .52], b: [[-.28, .01], [-.37, .29], [-.12, .19], [.13, .5], [.125, .16], [.29, .2], [.32, .08], [.52, 0]], creux: .5, arc: .22, onde: .035, tige: .4 },
    { nom: 'chene', m: [-.42, -.31, -.2, -.05, .07, .22, .35, .5], b: [[-.42, .015], [-.32, .12], [-.2, .1], [-.05, .22], [.07, .165], [.21, .26], [.37, .19], [.49, .05]], creux: .5, arc: .25, onde: .012, tige: .14 },
    { nom: 'ginkgo', m: [-.3, -.18, -.06, .05, .13, .2, .235, .25], b: [[-.3, .008], [-.16, .13], [0, .33], [.13, .5], [.27, .43], [.35, .3], [.4, .15], [.37, .03]], creux: .35, arc: .35, onde: .04, tige: .5 },
    { nom: 'bouleau', m: [-.36, -.26, -.14, 0, .13, .26, .38, .52], b: [[-.36, .02], [-.31, .2], [-.17, .31], [-.01, .29], [.13, .22], [.27, .14], [.39, .06], [.52, 0]], creux: .55, arc: .25, onde: .018, tige: .26 },
    { nom: 'seche', m: [-.44, -.3, -.17, -.03, .1, .24, .37, .5], b: [[-.44, .02], [-.31, .19], [-.17, .29], [-.03, .33], [.1, .29], [.24, .2], [.37, .1], [.5, 0]], creux: 0, arc: .5, onde: .06, roule: 4.6, tige: .2 },
    { nom: 'cerisier', m: [-.5, -.36, -.18, .02, .2, .32, .38, .4], b: [[-.5, .03], [-.37, .15], [-.18, .29], [.03, .38], [.22, .38], [.38, .29], [.48, .17], [.49, .07]], creux: .75, arc: .55, onde: .01, tige: 0 },
    { nom: 'corolle', m: [-.42, -.3, -.15, 0, .14, .27, .38, .44], b: [[-.42, .04], [-.32, .22], [-.17, .39], [0, .46], [.16, .44], [.3, .33], [.4, .19], [.44, .03]], creux: .9, arc: .5, onde: .03, tige: 0 },
  ];
  const [ERABLE, CHENE, GINKGO, BOULEAU, SECHE, CERISIER, COROLLE] = [0, 1, 2, 3, 4, 5, 6];
  /* Fiche de vol : v = vitesse de chute à plat (m/s), sec = fragilité (0 souple, 1 cassante), rond = tendance à rouler,
     vrille = rotation propre, t = taille [min, écart] en mètres */
  const VOL = [
    { v: 1.75, sec: .35, rond: .25, vrille: .5, t: [.15, .1] }, { v: 2, sec: .5, rond: .4, vrille: .25, t: [.15, .08] }, { v: 1.6, sec: .15, rond: .15, vrille: 1.1, t: [.11, .05] },
    { v: 1.5, sec: .3, rond: .25, vrille: .8, t: [.1, .05] }, { v: 1.45, sec: 1, rond: 1, vrille: .3, t: [.12, .08] }, { v: .95, sec: 0, rond: .1, vrille: 1.3, t: [.06, .03] }, { v: 1.05, sec: 0, rond: .1, vrille: 1, t: [.064, .034] },
  ];
  // Morceaux : [premier rang, dernier rang, bord gauche, bord droit]. 0 = feuille entière
  const MORCEAUX = [[0, 7, 1, 1], [0, 7, 1, 0], [0, 7, 0, 1], [4, 7, 1, 1], [0, 4, 1, 1], [0, 4, 1, 0], [0, 4, 0, 1], [4, 7, 1, 0], [4, 7, 0, 1]], NM = MORCEAUX.length;
  // Façons de se déchirer, selon le morceau de départ. Les petits morceaux ne donnent plus que des miettes.
  const DECHIRURES = [[[1, 2], [3, 4], [3, 5, 6], [5, 6, 7, 8]], [[5, 7]], [[6, 8]], [[7, 8]], [[5, 6]]];
  const NS = 27, RANGS = FORMES.length * NM, CENTRES = new Float32Array(RANGS * 2); // CENTRES : milieu de chaque morceau dans la feuille
  const TRIS = []; for (let i = 0; i < 7; i++) for (const b of [8, 16]) { const t = b === 8 ? [i, b + i, i + 1, i + 1, b + i, b + i + 1] : [i, i + 1, b + i, i + 1, b + i + 1, b + i]; TRIS.push(...t); } TRIS.push(24, 26, 25);

  // Toutes les formes et leurs morceaux dans une image de nombres : une ligne par morceau ; colonnes : positions, normales, place dans la feuille
  let image = null;
  function formes() {
    if (image) return image; const d = new Float32Array(NS * 3 * RANGS * 4), hz = Sim.rng(77);
    FORMES.forEach((f, e) => {
      const releve = (x, z, bord, i) => { // plan → feuille courbée
        let y = f.arc * x * x + f.creux * z * z * .6 + (bord ? f.onde * (i % 2 ? 1 : -1) : 0); if (f.roule) { y += (1 - cos(z * f.roule)) / f.roule + .05 * sin(x * 9); z = sin(z * f.roule) / f.roule * 1.15; } return [x, y, z];
      };
      const dents = Array.from({ length: 8 }, () => (hz() - .5) * .09); // zigzag des déchirures, commun aux deux morceaux
      MORCEAUX.forEach(([a, b, g, r], m) => {
        const O = [], P = [], rang = e * NM + m, coupe = i => m && (i === a && a > 0 || i === b && b < 7);
        const place = (i, c) => { const k = max(a, min(b, i)), z0 = m && (!g || !r) ? dents[k] * .8 : 0; if (c === 0 || (c === 1 ? !g : !r)) return [f.m[k] + (coupe(k) ? .05 : 0), k === 7 || k === 0 ? 0 : z0, 0, k]; return [f.b[k][0] + (coupe(k) ? dents[k] * .7 : 0), f.b[k][1] * (c === 1 ? 1 : -1) * (1 + dents[(k + c) % 8]), 1, k]; };
        for (const c of [0, 1, 2]) for (let i = 0; i < 8; i++) O.push(place(i, c));
        const tg = a === 0 && g ? f.tige : 0, x0 = f.m[0]; O.push([x0 + .04, .014, 0, 0], [x0 + .04, -.014, 0, 0], [x0 - tg, .03 * tg, .3, 0]);
        O.forEach((q, i) => { const p = releve(q[0], q[1], q[2] === 1, q[3]); if (i >= 24) p[1] = f.arc * x0 * x0 - .01 - (i === 26 ? .12 * tg : 0) + .015; P.push(p); });
        let cx = 0, cz = 0, ym = 0; for (let i = 0; i < 24; i++) { cx += P[i][0] / 24; cz += P[i][2] / 24; ym += P[i][1] / 24; } CENTRES[rang * 2] = cx; CENTRES[rang * 2 + 1] = cz;
        const N = P.map(() => [0, 1e-6, 0]); for (let t = 0; t < TRIS.length; t += 3) { const [A, B, C] = [P[TRIS[t]], P[TRIS[t + 1]], P[TRIS[t + 2]]], u = [0, 1, 2].map(k => B[k] - A[k]), v = [0, 1, 2].map(k => C[k] - A[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = n[1] < 0 ? -1 : 1; for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) N[TRIS[t + k]][q] += n[q] * s; }
        P.forEach((p, i) => { const l = hypot(...N[i]) || 1, o = (rang * NS * 3 + i) * 4; d.set([p[0] - cx, p[1] - ym, p[2] - cz, 0], o); d.set([N[i][0] / l, N[i][1] / l, N[i][2] / l, 0], o + NS * 4); d.set([O[i][0], O[i][1], O[i][2], i >= 24 ? 1 : 0], o + NS * 8); });
      });
    });
    image = new THREE.DataTexture(d, NS * 3, RANGS, THREE.RGBAFormat, THREE.FloatType); image.magFilter = image.minFilter = THREE.NearestFilter; image.needsUpdate = true; return image;
  }

  /* ================= matières ================= */
  /* Chaque instance tient en 16 nombres, à la place de la matrice habituelle :
     [x, y, z, taille] [quaternion] [r, v, b, eau] [forme, courbure, graine, frémissement] */
  const mats = {}, LIMITES = { value: new THREE.Vector2(38, 46) };
  const TETE = `uniform float uT;uniform vec2 uLim;varying vec3 vTeinte;varying vec4 vFeuille;varying vec2 vPlus;
vec3 tourne(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}\n`;
  const DECODE = `vec4 iA=instanceMatrix[0],iQ=instanceMatrix[1],iC=instanceMatrix[2],iD=instanceMatrix[3];
float dc=distance(iA.xyz,cameraPosition),fondu=FONDU,co=iD.y;\n`;
  const FREMIT = `float fr=iD.w*sin(uT*(5.+iD.z*4.)+iD.z*40.)*max(0.,sin(uT*.7+iA.x*.21+iA.z*.17));loc.y+=fr*(loc.z*.5+loc.x*.3);`;
  function matiere(loin) {
    const cle = loin ? 'loin' : 'pres'; if (mats[cle]) return mats[cle];
    const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: .55 });
    m.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time; s.uniforms.uLim = LIMITES; if (!loin) s.uniforms.tForme = { value: formes() };
      const lire = loin ? `vec3 loc=position*vec3(1.,co,1.),nl=normalize(vec3(-position.x*co,1.,-position.z*co));vec4 O=vec4(position.xz,.5,0.);`
        : `float rg=(iD.x+.5)/${RANGS}.;vec4 P=texture2D(tForme,vec2((position.x+.5)/${NS * 3}.,rg)),N=texture2D(tForme,vec2((position.x+${NS}.5)/${NS * 3}.,rg)),O=texture2D(tForme,vec2((position.x+${NS * 2}.5)/${NS * 3}.,rg));vec3 loc=P.xyz*vec3(1.,co,1.),nl=normalize(vec3(N.x*co,N.y,N.z*co));`;
      s.vertexShader = (loin ? '' : 'uniform sampler2D tForme;\n') + TETE + s.vertexShader
        .replace('#include <beginnormal_vertex>', DECODE.replace('FONDU', loin ? 'smoothstep(uLim.x,uLim.y,dc)*1.6' : '1.-smoothstep(uLim.x,uLim.y,dc)') + lire + FREMIT + `\nvec3 objectNormal=tourne(iQ,nl);vTeinte=iC.rgb;vFeuille=O;vPlus=vec2(floor(iD.x/${NM}.+.001),iC.w);`)
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*objectNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed=iA.xyz+tourne(iQ,loc)*(iA.w*fondu);')
        .replace('#include <project_vertex>', 'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);gl_Position=projectionMatrix*mvPosition;')
        .replace('#include <worldpos_vertex>', '#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)\nvec4 worldPosition=modelMatrix*vec4(transformed,1.);\n#endif');
      const nervures = `vec2 f=vFeuille.xy;float az=abs(f.y),g=0.,e=vPlus.x,px=length(fwidth(f));
if(e<.5){float r=length(f+vec2(.29,0.)),a=abs(atan(f.y,f.x+.29)),d=min(min(a,abs(a-.6)),abs(a-1.5))*r;g=1.-smoothstep(.006,.02+px*.6,d);}
else if(e>1.5&&e<2.5){float a=atan(f.y,f.x+.36);g=.45*smoothstep(.2,1.,sin(a*52.))*(1.-smoothstep(.01,.04,px));}
else if(e<4.5){float t=(f.x-az*.75)*8.5,q=abs(fract(t)-.5)*2.;g=max(1.-smoothstep(.006,.022+px*.6,az),.7*smoothstep(.8,1.,q)*(1.-smoothstep(.02,.05,px)));}
else g=.25*smoothstep(.3,1.,sin(atan(f.y,f.x+.8)*48.))*(1.-smoothstep(.02,.05,px));
float bord=vFeuille.z,ta=sin(f.x*17.+vTeinte.r*90.)*sin(f.y*19.+vTeinte.g*150.);
vec3 tn=vTeinte;if(e<4.5)tn*=mix(vec3(1.),vec3(.62,.45,.36),clamp(bord*bord*.55+smoothstep(.5,1.,ta)*.32,0.,.85));
else tn*=mix(vec3(.93,.62,.7),vec3(1.04),smoothstep(-.45,.1,f.x));
tn=mix(tn,tn*1.35+vec3(.05,.035,.01),g*.6);if(vFeuille.w>.5)tn=vTeinte*.5+vec3(.03,.015,.005);
if(!gl_FrontFacing)tn=mix(tn,vec3(dot(tn,vec3(.4,.5,.1)))+.03,.13)*1.06;diffuseColor.rgb*=tn;`;
      s.fragmentShader = 'varying vec3 vTeinte;varying vec4 vFeuille;varying vec2 vPlus;\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + (loin ? 'diffuseColor.rgb*=vTeinte*.92;' : nervures))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.82,.3,vPlus.y);')
        // la lumière traverse le limbe
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS>0\nreflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*(.3*max(0.,-dot(geometry.normal,directionalLights[0].direction)));\n#endif');
    };
    m.extensions = { derivatives: true }; m.customProgramCacheKey = () => 'feuilles' + cle; return mats[cle] = m;
  }
  // Ombre des feuilles en vol : rien à l'écran, une petite plaque dans la carte d'ombre
  function matiereOmbre() {
    if (mats.ombre) return mats.ombre; const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }), z = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    z.onBeforeCompile = s => { s.vertexShader = 'vec3 tourne(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec4 iA=instanceMatrix[0],iQ=instanceMatrix[1];vec3 transformed=iA.xyz+tourne(iQ,position)*iA.w;').replace('#include <project_vertex>', 'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);gl_Position=projectionMatrix*mvPosition;'); };
    z.customProgramCacheKey = () => 'feuilles-ombre'; mats.ombre = m; m.userData.z = z; return m;
  }
  function geoPres() { const g = new THREE.BufferGeometry(), p = new Float32Array(NS * 3); for (let i = 0; i < NS; i++) p[i * 3] = i; g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NS * 3).fill(.577), 3)); g.setIndex(TRIS); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); return g; }
  function geoLoin() { // losange à cinq pointes, légèrement creux
    const p = [0, -.04, 0], P = [[-.42, 0], [-.12, .36], [.2, .3], [.48, 0], [.2, -.3], [-.12, -.36]], I = []; P.forEach(([x, z], i) => { p.push(x, .09, z); I.push(0, 1 + i, 1 + (i + 1) % 6); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I); return g;
  }

  /* ================= saisons et lieux ================= */
  const T_ERABLE = ['#c8281a', '#e0491c', '#a81c1c', '#ee7a22', '#d63a14', '#f09c2a', '#8c1f1a'], T_CHENE = ['#9c5a24', '#b8712c', '#7d4a22', '#c4872f', '#8a3f1c', '#a88436'], T_GINKGO = ['#f6c61e', '#f2d23a', '#e8ae18', '#d9c83c', '#f7da58'];
  const T_BOULEAU = ['#ecb62a', '#f0c840', '#d99a22', '#b9b03a', '#e58a24'], T_SECHE = ['#7a4e2a', '#96653a', '#a77a48', '#5f3b22', '#b08a55'], T_ROSE = ['#ffb3cf', '#ffc6dc', '#f99bc0', '#ffe3ec', '#ffbcd6'], T_BLANC = ['#fff8f2', '#ffeef4', '#fff2d8', '#ffe1ec'], T_DESERT = ['#ffb02e', '#ffd23a', '#ff7a3c', '#f05a8c', '#fff0c8'];
  const TEINTES = [T_ERABLE, T_CHENE, T_GINKGO, T_BOULEAU, T_SECHE, T_ROSE, T_BLANC].map(l => l.map(lin)), DESERT = T_DESERT.map(lin);
  /* milieu, bord, dehors : feuilles par mètre de route (et par côté pour les deux derniers) ; tas : nombre de tas pour 100 m et par côté ;
     especes : [forme, part] ; chute : feuilles qui tombent par seconde ; mur : hauteur du muret (0 : aucun) ; eau : 0 sec, 1 trempé */
  const LIEUX = {
    automne: {
      stade: { milieu: 15, bord: 20, dehors: 8, tas: 11, especes: [[CHENE, .32], [ERABLE, .26], [BOULEAU, .24], [SECHE, .18]], chute: 11, mur: .86, eau: 0 },
      tokyo: { milieu: 16, bord: 22, dehors: 10, tas: 12, especes: [[GINKGO, .58], [ERABLE, .2], [BOULEAU, .1], [SECHE, .12]], chute: 9, mur: .84, eau: 1 },
      touge: { milieu: 17, bord: 25, dehors: 14, tas: 14, especes: [[ERABLE, .56], [CHENE, .14], [BOULEAU, .16], [SECHE, .14]], chute: 14, mur: .74, eau: 0 },
      canyon: { milieu: 3, bord: 4, dehors: 5, tas: 3, especes: [[SECHE, .55], [BOULEAU, .45]], chute: 1.5, mur: 0, eau: 0, rare: 1 },
      boue: { milieu: 14, bord: 26, dehors: 16, tas: 12, especes: [[CHENE, .4], [BOULEAU, .3], [ERABLE, .12], [SECHE, .18]], chute: 14, mur: 0, eau: .4 },
    },
    printemps: {
      stade: { milieu: 16, bord: 24, dehors: 8, tas: 4, especes: [[CERISIER, .7], [COROLLE, .3]], chute: 18, mur: .86, eau: .2 },
      tokyo: { milieu: 17, bord: 28, dehors: 10, tas: 8, especes: [[CERISIER, .9], [COROLLE, .1]], chute: 22, mur: .84, eau: 1 },
      touge: { milieu: 18, bord: 28, dehors: 10, tas: 7, especes: [[CERISIER, .85], [COROLLE, .15]], chute: 22, mur: .74, eau: .25 },
      canyon: { milieu: .8, bord: 1.6, dehors: 3, tas: 1, especes: [[COROLLE, .8], [CERISIER, .2]], chute: 2, mur: 0, eau: 0, rare: 1, desert: 1 },
      boue: { milieu: 3, bord: 8, dehors: 8, tas: 1, especes: [[COROLLE, .7], [CERISIER, .3]], chute: 5, mur: 0, eau: .5 },
    },
  };
  // Voitures : roues [avant, arrière], demi-voie, demi-largeur, dessus de la caisse tous les 30 cm (de x = 2,1 à -2,1), feuilles collées possibles de xc[0] à xc[1]
  const CAISSES = {
    stade: { ro: [1.35, -1.35], voie: .94, lg: .8, toit: [.3, .3, .5, .56, .5, .8, .65, .64, .7, .7, .7, .6, .6, .6, .6], xc: [-.6, .2], pneu: .19 },
    tokyo: { ro: [1.3, -1.3], voie: .806, lg: .93, toit: [.62, .74, .78, .83, .87, 1.02, 1.15, 1.22, 1.23, 1.22, 1.17, 1.07, .95, .89, .93], xc: [.35, 1.75], pneu: .15 },
    touge: { ro: [1.2, -1.2], voie: .722, lg: .86, toit: [.5, .77, .8, .85, .86, 1.02, 1.23, 1.3, 1.31, 1.3, 1.29, 1.22, 1.1, .97, .6], xc: [.3, 1.6], pneu: .13 },
    canyon: { ro: [1.3, -1.3], voie: .82, lg: .95, toit: [.82, .87, .89, .9, .9, .96, 1.13, 1.26, 1.3, 1.29, 1.24, 1.18, 1.08, .97, .98], xc: [.35, 1.75], pneu: .16 },
    boue: { ro: [1.3, -1.3], voie: .85, lg: .95, toit: [1, 1.05, 1.1, 1.12, 1.14, 1.3, 1.7, 1.86, 1.88, 1.88, 1.88, 1.86, 1.8, 1.7, 1.3], xc: [.5, 1.7], pneu: .22 },
  };

  const LIBRE = 0, POSEE = 1, VIVE = 2, ECRASEE = 3, COLLEE = 4;
  const CASE = 3, MAXV = 16, MAXPRES = 8000, MAXLOIN = 5000, MAXVIVES = 2200, MAXOMBRE = 500;
  const suivi = { vives: 0, enVol: 0, dessinees: 0, total: 0, ms: 0, pic: 0, envolees: 0, retombees: 0, ecrasees: 0, dechirees: 0, morceaux: 0, miettes: 0, collees: 0, arrachees: 0, decollees: 0, calcul: 0, dessin: 0, images: 0 };

  function semer(ctx) {
    const { T, th, HW, r, grp, at, tick } = ctx, L = LIEUX[ctx.saison]; suivi.total = 0; suivi.P = suivi.ET = null; if (!L) return; const F = L[th], K = CAISSES[th], [bx, by, bx1, by1] = T.box, N = T.N;
    const NX = Math.ceil((bx1 - bx) / CASE) + 1, NY = Math.ceil((by1 - by) / CASE) + 1, tete = new Int32Array(NX * NY).fill(-1);
    const caseDe = (x, z) => { const i = floor((x - bx) / CASE), j = floor((-z - by) / CASE); return i < 0 || j < 0 || i >= NX || j >= NY ? -1 : j * NX + i; };

    /* ---------- sol ---------- */
    const fine = th === 'touge' || th === 'canyon' || th === 'boue'; // le sol monte et descend
    /* Route qui se croise (T.dessus : sa vraie altitude, T est le circuit vu du sol) : une feuille repose sur le premier tablier sous elle, sinon par terre.
       lieu(x, z, h) cherche ce qu'il y a sous la hauteur h : tZ (altitude du tablier, ou null au sol) et tD (distance à l'axe). Circuit plat : rien de tout cela ne sert. */
    let tZ = null, tD = 0; const dessus = T.dessus || null, leve = i => dessus[i] - (T.Z ? T.Z[i] : 0) > .2, autour = new Map();
    if (dessus) for (let i = 0; i < N; i++) { const m = Math.ceil((HW + 1) / CASE), a = floor((T.X[i] - bx) / CASE), b = floor((T.Y[i] - by) / CASE); for (let u = -m; u <= m; u++) for (let v = -m; v <= m; v++) { const k = (b + v) * 8192 + a + u, l = autour.get(k); l ? l.push(i) : autour.set(k, [i]); } }
    function lieu(x, z, h) {
      const y = -z, L = autour.get(floor((y - by) / CASE) * 8192 + floor((x - bx) / CASE)); tZ = null; let m = -1, dm = 1e9, bas = 1e9, un = false; if (!L) return Sim.dist(T, x, y);
      for (let n = 0; n < L.length; n++) { const i = L[n], dx = x - T.X[i], dy = y - T.Y[i], d = dx * dx + dy * dy; if (!leve(i)) { if (d < bas) bas = d; continue; } un = true; if (d > (HW + .6) * (HW + .6) || dessus[i] > h + .6) continue; const e = m < 0 ? 9 : dessus[i] - dessus[m]; if (e > 4 || e > -4 && d < dm) { m = i; dm = d; } }
      if (m >= 0) { const dx = x - T.X[m], dy = y - T.Y[m]; tD = abs(dy * T.TX[m] - dx * T.TY[m]); if (tD < HW + .3) { tZ = dessus[m] + (dessus[(m + 1) % N] - dessus[(m + N - 1) % N]) / 2 * max(-1, min(1, dx * T.TX[m] + dy * T.TY[m])); return tD; } }
      return un ? bas < 1e8 ? sqrt(bas) : HW + 9 : Sim.dist(T, x, y); // sous un pont, la route du dessus ne compte pas
    }
    const dist = dessus ? lieu : (x, z) => Sim.dist(T, x, -z);
    // Altitude du sol visible ; d = distance à l'axe ; h = hauteur d'où l'on regarde (étages)
    function sol(x, z, d, h) {
      const y = -z; if (dessus) { d = lieu(x, z, h); if (tZ !== null) return tZ + (th === 'touge' && d > HW - .35 ? .07 : 0); if (d > HW + 8) return ctx.ground(x, y) + .015; }
      if (!T.Z) { if (th === 'stade') return d < HW + .7 ? 0 : d < HW + 1.4 ? .012 : -.11; return d < HW ? 0 : d < HW + .55 ? .02 : .075; }
      const a = Sim.zAt(T, x, y), e = d - HW; if (a === null) return ctx.ground(x, y);
      if (th === 'canyon' || th === 'boue') return e < 0 ? a : ctx.ground(x, y) + .01;
      if (e < .1) return a + (e > -.35 ? .07 : 0); if (e < .5) return a + .03; return max(ctx.ground(x, y), a + (e < 1.6 ? -.12 * e / 1.6 : -.12 - (e - 1.6) * .855)) + .015;
    }
    let nx = 0, ny = 1, nz = 0; // normale du sol, laissée par pente()
    function pente(x, z, d, h) { if (!fine) { nx = nz = 0; ny = 1; return; } const e = .25, a = sol(x - e, z, d, h), b = sol(x + e, z, d, h), c = sol(x, z - e, d, h), f = sol(x, z + e, d, h); nx = max(-.8, min(.8, (a - b) / (2 * e))); nz = max(-.8, min(.8, (c - f) / (2 * e))); const l = 1 / sqrt(nx * nx + 1 + nz * nz); nx *= l; ny = l; nz *= l; }

    /* ---------- semis ---------- */
    const long = N * (F.milieu + 2 * (F.bord + F.dehors) + F.tas * 4), dens = min(1, 210000 / long), S = []; // S : x, z, hauteur au-dessus du sol, forme, d, étage (hauteur d'où chercher le sol)
    let total = 0; for (const e of F.especes) total += e[1]; const tire = () => { let u = r() * total; for (const [e, p] of F.especes) if ((u -= p) < 0) return e; return F.especes[0][0]; };
    const bruit = (u, k) => .5 + .5 * sin(u * .071 + k) * sin(u * .023 + k * 2.3) + .35 * sin(u * .31 + k * 5);
    const loinBout = i => T.coupe < 0 || min(abs(i - T.coupe), N - abs(i - T.coupe)) > 4;
    const pose = (u, off, h, e) => { const i = floor(u) % N, f = u - floor(u), x = T.X[i] + T.TX[i] * f - T.TY[i] * off, y = T.Y[i] + T.TY[i] * f + T.TX[i] * off, z = dessus ? dessus[i] + .5 : 0, d = dist(x, -y, z); if (abs(d - abs(off)) > .6) return; S.push(x, -y, h, e, d, z); };
    const murs = F.mur > 0, sources = [];
    // Les arbres du décor : ceux que d'autres morceaux ont demandés et ceux de la flore
    const arbres = []; for (const q of ctx.S.trees) if (/sakura|erable|chene|peuplier|hetre/.test(q.kind)) arbres.push(q); grp.traverse(m => { const a = m.userData.arbres; if (a && /sakura|erable|chene|peuplier|hetre/.test(a[0])) for (const q of a[1]) arbres.push(q); });
    const vus = new Set(); for (const q of arbres) { const cle = floor(q.x * 2) + ',' + floor(q.y * 2); if (vus.has(cle)) continue; vus.add(cle); sources.push(q.x, (q.z || 0) + 4.2 * (q.sy || q.s || 1), -q.y, 2.6 * (q.s || 1)); }
    const coeur = k => F.rare ? max(0, bruit(k * 1.7, 4) - .4) * 2.2 : 1;
    for (let i = 0; i < N; i++) {
      if (!loinBout(i)) continue; const R = coeur(i) * dens, k = T.K[i];
      for (let n = F.milieu * R * bruit(i, 1) * 1.6 + r(); n >= 1; n--) pose(i + r(), (r() * 2 - 1) * (HW - .5), 0, tire());
      for (const s of [1, -1]) {
        const ext = 1 + max(-.5, min(.8, -k * s * 40)); // le vent des voitures les pousse vers l'extérieur du virage
        for (let n = F.bord * R * bruit(i, 3 + s) * 1.7 * ext + r(); n >= 1; n--) { const e = murs ? min(4.5, -Math.log(1 - r() * .98) * .75) + .06 : r() * r() * 3; pose(i + r(), s * (HW - e), r() * .03, tire()); }
        for (let n = F.dehors * R * bruit(i, 7 + s) * 1.7 + r(); n >= 1; n--) pose(i + r(), s * (HW + (murs ? .7 : .1) + r() * r() * 5), 0, tire());
        if (r() < F.tas / 100 * (F.rare ? R * 2 : 1)) { // un tas : une bosse de feuilles
          const dedans = r() < .62, a = dedans ? HW - .35 - r() * .7 : HW + (murs ? 1.2 : .6) + r() * 2, la = .3 + r() * .35, lo = .7 + r() * 1.5, h = .1 + r() * .16, nb = (90 + r() * 210) * (F.rare ? .5 : 1) * sqrt(dens), e0 = tire(), u = i + r();
          for (let n = 0; n < nb; n++) { const g = sqrt(r()) * 1.15, t = r() * TOUR, x = cos(t) * g, z = sin(t) * g; let off = a + z * la; if (murs && dedans) off = min(off, HW - .07); pose((u + x * lo + N) % N, s * off, max(0, h * (1 - g * g)) * (.55 + r() * .5), r() < .6 ? e0 : tire()); }
        }
      }
    }
    // Tapis sous les arbres du bord de route
    for (let k = 0; k < sources.length; k += 4) { const zb = dessus ? ctx.ground(sources[k], -sources[k + 2]) + 1 : 0, d = dist(sources[k], sources[k + 2], zb); if (d > HW + 5.5 || S.length > 1.2e6) continue; for (let n = 70 * dens; n > 0; n--) { const a = r() * TOUR, e = sqrt(r()) * sources[k + 3] * 1.3, x = sources[k] + cos(a) * e, z = sources[k + 2] + sin(a) * e, q = dist(x, z, zb); if (murs && q > HW - .05 && q < HW + .6) continue; S.push(x, z, r() * .03, tire(), q, zb); } }

    /* ---------- tableaux : une case par feuille ---------- */
    const ns = S.length / 6, CAP = ns + 4500, f32 = n => new Float32Array(CAP * n), P = f32(3), Q = f32(4), V = f32(3), W = f32(3), G = f32(3), COL = f32(3), TAI = f32(1), COU = f32(1), HS = f32(1), DP = f32(1), REP = f32(1), FA = f32(1);
    const ET = new Uint8Array(CAP), RG = new Uint8Array(CAP), EAU = new Uint8Array(CAP), AUX = new Uint8Array(CAP), LENT = new Uint8Array(CAP), SUIV = new Int32Array(CAP).fill(-1), PREC = new Int32Array(CAP).fill(-1), CA = new Int32Array(CAP).fill(-1), RV = new Int32Array(CAP).fill(-1);
    const libres = new Int32Array(CAP); let nl = 0; const vives = new Int32Array(MAXVIVES + 200); let nv = 0;
    const lier = i => { const c = caseDe(P[i * 3], P[i * 3 + 2]); if (c === CA[i]) return; delier(i); if (c < 0) return; CA[i] = c; SUIV[i] = tete[c]; PREC[i] = -1; if (tete[c] >= 0) PREC[tete[c]] = i; tete[c] = i; };
    function delier(i) { const c = CA[i]; if (c < 0) return; if (PREC[i] >= 0) SUIV[PREC[i]] = SUIV[i]; else tete[c] = SUIV[i]; if (SUIV[i] >= 0) PREC[SUIV[i]] = PREC[i]; CA[i] = SUIV[i] = PREC[i] = -1; }
    const quat = (i, x, y, z, w) => { const o = i * 4; Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = w; };
    // Couche la feuille i sur le sol de normale (nx, ny, nz), cap a, un peu penchée (px, pz)
    function coucher(i, a, px, pz, envers) {
      let ux = nx + px, uy = ny, uz = nz + pz; const l = 1 / sqrt(ux * ux + uy * uy + uz * uz); ux *= l; uy *= l; uz *= l; if (envers) { ux = -ux; uy = -uy; uz = -uz; }
      let x = uz, z = -ux, w = 1 + uy; if (w < .001) { x = 1; z = 0; w = 0; } const n = 1 / sqrt(x * x + z * z + w * w); x *= n; z *= n; w *= n; const s = sin(a / 2), c = cos(a / 2); // rotation (x, 0, z, w) puis cap autour de l'axe propre
      quat(i, x * c - z * s, w * s, x * s + z * c, w * c);
    }
    function habiller(i, e, alea) {
      const v = VOL[e], pal = F.desert ? DESERT : TEINTES[e], c = pal[floor(alea() * pal.length)], k = (.75 + alea() * .5) * (ctx.TH.night ? 1.35 : 1.05), o = i * 3; RG[i] = e * NM; TAI[i] = v.t[0] + alea() * alea() * v.t[1] * 1.5;
      COL[o] = c.r * k; COL[o + 1] = c.g * k * (.9 + alea() * .2); COL[o + 2] = c.b * k; COU[i] = (e === SECHE ? .7 + alea() * .7 : (alea() < .3 ? -1 : 1) * (.5 + alea() * .9)) * (F.eau > .5 ? .4 : 1); EAU[i] = min(1, F.eau * (.7 + alea() * .5)) * 255; FA[i] = .8 + alea() * .45; if (F.eau > .5) { COL[o] *= .8; COL[o + 1] *= .8; COL[o + 2] *= .8; }
    }
    const epais = i => TAI[i] * (.03 + abs(COU[i]) * .07) + .004;
    { // rangement par case, pour que les feuilles voisines soient voisines en mémoire
      const ordre = new Int32Array(ns), cl = new Int32Array(ns), nb = new Int32Array(NX * NY + 2); for (let k = 0; k < ns; k++) { cl[k] = caseDe(S[k * 6], S[k * 6 + 1]) + 1; nb[cl[k] + 1]++; } for (let k = 1; k < nb.length; k++) nb[k] += nb[k - 1]; for (let k = 0; k < ns; k++) ordre[nb[cl[k]]++] = k;
      for (let i = 0; i < ns; i++) {
        const o = ordre[i] * 6, x = S[o], z = S[o + 1], h = S[o + 2], d = S[o + 4]; habiller(i, S[o + 3], r); P[i * 3] = x; P[i * 3 + 2] = z; DP[i] = d; const y = HS[i] = sol(x, z, d, S[o + 5]); pente(x, z, d, S[o + 5]);
        const v = h > .04 ? 1.1 : .28; coucher(i, r() * TOUR, (r() - .5) * v, (r() - .5) * v, r() < .4); P[i * 3 + 1] = y + h + epais(i) * (.6 + r() * .6); ET[i] = POSEE; lier(i);
        if (r() < .035 && d < HW) { ET[i] = ECRASEE; aplatir(i); P[i * 3 + 1] = y + .005; } // quelques-unes sont déjà passées sous des roues
      }
      for (let i = CAP - 1; i >= ns; i--) libres[nl++] = i;
    }
    function aplatir(i) { const o = i * 3, k = .55 + random() * .15; COU[i] *= .06; COL[o] *= k; COL[o + 1] *= k * .95; COL[o + 2] *= k * .9; coucher(i, random() * TOUR, 0, 0, random() < .5); }

    /* ---------- réserve ---------- */
    let chasse = 0; const cams = [];
    const loinDesYeux = (x, z, d) => { for (let k = 0; k < cams.length; k++) if ((cams[k].x - x) ** 2 + (cams[k].z - z) ** 2 < d * d) return false; return true; };
    const liberer = i => { delier(i); ET[i] = LIBRE; if (nl < CAP) libres[nl++] = i; };
    // Une place pour un morceau ou une feuille qui tombe ; sinon, on reprend une feuille abîmée loin de tout le monde
    function neuve() { if (nl) return libres[--nl]; for (let k = 0; k < 60; k++) { chasse = (chasse + 7919) % CAP; if ((ET[chasse] === ECRASEE || (ET[chasse] === POSEE && (RG[chasse] % NM || k > 40))) && loinDesYeux(P[chasse * 3], P[chasse * 3 + 2], 130)) { delier(chasse); ET[chasse] = LIBRE; return chasse; } } return -1; }
    function reveiller(i) { if (nv >= maxVives) return false; ET[i] = VIVE; RV[i] = nv; vives[nv++] = i; const o = i * 3; V[o] = V[o + 1] = V[o + 2] = W[o] = W[o + 1] = W[o + 2] = G[o] = G[o + 1] = G[o + 2] = 0; REP[i] = 0; return true; }
    function endormir(k, etat) { const i = vives[k], d = vives[--nv]; vives[k] = d; RV[d] = k; RV[i] = -1; ET[i] = etat; }
    let maxVives = MAXVIVES;

    /* ---------- voitures ---------- */
    const autos = Array.from({ length: MAXV }, () => ({ ref: null, vu: -1, x: 0, z: 0, y: 0, c: 1, s: 0, vx: 0, vz: 0, v: 0, vf: 0, vl: 0, av: 0, gl: 0, p: 0, col: 0 })); let na = 0, image = 0;
    function lireVoitures(dt) {
      const Lv = ctx.voitures(); image++; na = 0;
      for (let k = 0; k < Lv.length && na < MAXV; k++) {
        const c = Lv[k]; if (c.garee || c.d > 110) continue; const ref = c.ref || k; let a = null; for (let j = 0; j < MAXV; j++) if (autos[j].ref === ref) { a = autos[j]; break; }
        const nouveau = !a; if (!a) for (let j = 0; j < MAXV; j++) if (autos[j].vu < image - 30 || autos[j].ref === null) { a = autos[j]; a.ref = ref; break; } if (!a) continue;
        const co = cos(c.h), si = sin(c.h); let vx, vz; if (c.vf !== undefined) { vx = c.vf * co - (c.vl || 0) * si; vz = -(c.vf * si + (c.vl || 0) * co); } else { vx = dt > .001 && !nouveau ? (c.x - a.sx) / dt : 0; vz = dt > .001 && !nouveau ? (-c.y - a.sz) / dt : 0; if (hypot(vx, vz) > 110) vx = vz = 0; }
        a.sx = c.x; a.sz = -c.y; const x = c.x + vx * dt, z = -c.y + vz * dt, saut = nouveau || hypot(x - a.x, z - a.z) > 14 || a.vu < image - 3; // la voiture dessinée a une image d'avance sur ce que l'on lit
        a.av = saut ? 0 : max(0, (x - a.x) * co - (z - a.z) * si); a.x = x; a.z = z; a.c = co; a.s = si; a.vx = vx; a.vz = vz; a.vf = vx * co - vz * si; a.vl = -vx * si - vz * co; a.v = hypot(vx, vz); a.vu = image;
        a.gl = min(1.5, abs(a.vl) / 5 + (c.hb ? .8 : 0) + (c.gaz < -.6 && a.v > 12 ? .25 : 0)); if (dessus) { const k = c.idx || 0, G = (dessus[(k + 1) % N] - dessus[(k + N - 1) % N]) / 2, q = T.coupe >= 0 && abs(k - T.coupe) < 2 ? 0 : G; a.y = dessus[k] + q * max(-3, min(3, (x - T.X[k]) * T.TX[k] + (-z - T.Y[k]) * T.TY[k])) + .03; a.p = q * (co * T.TX[k] + si * T.TY[k]); } else { a.y = ctx.zT(x, c.y - vz * dt) + .03; a.p = fine ? (ctx.zT(x + co * 1.2, -z + si * 1.2) - ctx.zT(x - co * 1.2, -z - si * 1.2)) / 2.4 : 0; }
        const j = autos.indexOf(a); if (j !== na) { autos[j] = autos[na]; autos[na] = a; renommer(j, na); } na++;
      }
      for (let j = na; j < MAXV; j++) if (autos[j].vu < image - 30) autos[j].ref = null;
    }
    const renommer = (a, b) => { for (let k = 0; k < nv; k++) { const i = vives[k]; if (ET[i] === COLLEE) { if (AUX[i] === a) AUX[i] = b; else if (AUX[i] === b) AUX[i] = a; } } };

    /* Champ d'air autour d'une voiture, dans son repère : lx devant, ly à gauche, h au-dessus du sol. Résultat : ax, ay (gauche), ah, at (turbulence) */
    let ax = 0, ay = 0, ah = 0, atb = 0;
    function souffle(v, lx, ly, h) {
      ax = ay = ah = atb = 0; const a = abs(ly), s = ly < 0 ? -1 : 1;
      if (lx > 2) { // devant : le nez pousse l'air vers l'avant, le haut et les côtés
        const d = (lx - 2) / 1.5; if (d > 1 || a > 1.6 || h > 1.4) return; const k = v * (1 - d) * (1 - a / 1.8); ax = .4 * k; ay = s * (.12 + .28 * a) * k; ah = .17 * k; atb = .1 * k;
      } else if (lx > -2.1) {
        if (a < K.lg && h < .4) { ax = .42 * v; ay = s * .05 * v; ah = .035 * v; atb = .1 * v; } // dessous : aspiré et entraîné
        else if (a >= K.lg) { const k = v * exp(-(a - K.lg) * 1.7 - h * .9); ax = .2 * k; ay = s * .24 * k * (lx > 0 ? 1 : .35); ah = .13 * k; atb = .14 * k; } // flancs
        else { ax = .3 * v; ah = .1 * v; }
      } else { // sillage : air entraîné et deux tourbillons contrarotatifs (montée au centre, descente dehors)
        const d = -2.1 - lx, k = v * exp(-d / (2.4 + v * .13)), ga = a / (1.05 + d * .08), gh = h / (1.15 + d * .09), g = exp(-ga * ga - gh * gh), dx = a - .72 - d * .03, dh = h - .7 - d * .03, q = .5 * k / (dx * dx + dh * dh + .4);
        ax = .46 * k * g; ay = s * (dh * q * (dh < 0 ? .3 : 1.1) + .17 * k * g * min(1, a * 3)); ah = -dx * q * (dx < 0 ? 1.15 : .7); atb = .2 * k * exp(-ga * ga * .5);
      }
    }

    // Une feuille passe sous un pneu. gl : glisse (0 roule, 1 dérape)
    function sousRoue(i, A, gl) {
      const e = floor(RG[i] / NM), v = VOL[e], eau = EAU[i] / 255, o = i * 3, u = random(), pd = (gl > .25 ? min(.55, .2 + gl * .45) : .05 + v.sec * .13 + min(.1, A.v * .002)) * (1 - eau * .45) * (e > 4 ? .5 : 1);
      if (ET[i] === ECRASEE) { // déjà imprimée : ne bouge que si la roue frotte
        if (gl > .3 && u < gl * .3) { if (random() < .55) dechirer(i, A, gl); else if (reveiller(i)) { suivi.decollees++; COU[i] = (random() < .5 ? -1 : 1) * .3; jeter(i, A, gl); } } return;
      }
      if (u < pd) { dechirer(i, A, gl); return; }
      if (u > (gl > .25 ? .78 - gl * .06 : .82 + eau * .14)) { if (reveilleOuVive(i)) jeter(i, A, gl); return; } // éjectée par le pneu
      const etait = ET[i]; if (etait === VIVE) endormir(RV[i], ECRASEE); else ET[i] = ECRASEE; suivi.ecrasees++; const d = DP[i] = dist(P[o], P[o + 2], P[o + 1]); HS[i] = sol(P[o], P[o + 2], d, P[o + 1]); pente(P[o], P[o + 2], d, P[o + 1]); aplatir(i); P[o + 1] = HS[i] + .005 + (i % 13) * .0006; REP[i] = 0; lier(i);
      if (v.sec > .6) for (let n = floor(random() * 3.5); n > 0; n--) miette(i, A, .3); // une feuille sèche craque
    }
    const reveilleOuVive = i => ET[i] === VIVE || reveiller(i);
    function jeter(i, A, gl) { const o = i * 3, l = (random() - .5) * 2, r1 = A.vf * (.12 + random() * .28) - gl * A.v * .25 * random(); V[o] = A.c * r1 + A.vx * gl * .2 - A.s * l * 1.5; V[o + 2] = -A.s * r1 + A.vz * gl * .2 - A.c * l * 1.5; V[o + 1] = .8 + random() * min(5, A.v * .16) * (1 - EAU[i] / 510); tournoyer(i, 16); }
    const tournoyer = (i, k) => { const o = i * 3; W[o] += (random() - .5) * k; W[o + 1] += (random() - .5) * k; W[o + 2] += (random() - .5) * k; };
    function copier(j, i, m) { // j devient un morceau m de la feuille i
      const a = j * 3, b = i * 3; for (let k = 0; k < 3; k++) { P[a + k] = P[b + k]; COL[a + k] = COL[b + k]; } for (let k = 0; k < 4; k++) Q[j * 4 + k] = Q[i * 4 + k]; TAI[j] = TAI[i]; COU[j] = COU[i] * (.6 + random() * .9) + (random() - .5) * .5; HS[j] = HS[i]; DP[j] = DP[i]; EAU[j] = EAU[i]; FA[j] = FA[i] * (.85 + random() * .25); RG[j] = floor(RG[i] / NM) * NM + m; ET[j] = LIBRE; AUX[j] = 0;
    }
    function miette(i, A, gl) { const j = neuve(); if (j < 0) return; copier(j, i, 5 + floor(random() * 4)); TAI[j] *= .2 + random() * .2; if (!reveiller(j)) { libres[nl++] = j; return; } AUX[j] = 1; jeter(j, A, gl); P[j * 3 + 1] += .03; lier(j); suivi.miettes++; }
    let vqx = 0, vqy = 0, vqz = 0; const tournerV = (i, x, y, z) => { const o = i * 4, a = Q[o], b = Q[o + 1], c = Q[o + 2], w = Q[o + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); vqx = x + w * tx + b * tz - c * ty; vqy = y + w * ty + c * tx - a * tz; vqz = z + w * tz + a * ty - b * tx; };
    // Se sépare en 2 à 4 vrais morceaux, chacun part de son côté, avec quelques miettes
    function dechirer(i, A, gl) {
      const m0 = RG[i] % NM, L0 = DECHIRURES[m0]; if (!L0 || TAI[i] < .04) { if (reveilleOuVive(i)) jeter(i, A, gl); return; }
      const M0 = L0[floor(random() * L0.length)], base = RG[i] - m0, c0x = CENTRES[RG[i] * 2], c0z = CENTRES[RG[i] * 2 + 1], o = i * 3, X = P[o], Y = P[o + 1], Z = P[o + 2]; if (!reveilleOuVive(i)) return; suivi.dechirees++;
      const co0 = COU[i], cf = abs(co0) < .15 ? .5 : 1; for (let n = M0.length - 1; n >= 0; n--) {
        const j = n ? neuve() : i; if (j < 0) continue; const m = M0[n]; if (n) { copier(j, i, m); if (!reveiller(j)) { libres[nl++] = j; continue; } } else { RG[i] = base + m; COU[i] = co0 * .8 + (random() - .5) * .5 * cf; }
        const q = (base + m) * 2, dx = (CENTRES[q] - c0x) * TAI[i], dz = (CENTRES[q + 1] - c0z) * TAI[i]; tournerV(j, dx, 0, dz); const a = j * 3; P[a] = X + vqx; P[a + 1] = Y + abs(vqy) + .02; P[a + 2] = Z + vqz; jeter(j, A, gl); const k = 14; V[a] += vqx * k * (1 + random()); V[a + 2] += vqz * k * (1 + random()); tournoyer(j, 14); lier(j); suivi.morceaux++;
      }
      for (let n = 1 + floor(random() * (2 + VOL[floor(base / NM)].sec * 4)); n > 0; n--) miette(i, A, gl);
    }

    // Autour de chaque voiture : roues, nez, souffle sur les feuilles endormies
    function balayer(A) {
      if (A.v < .4) return; const v = A.v, arr = -3.2 - A.av - min(5, v * .09), av = 3.3, lar = 2.5, c = A.c, s = A.s;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < 4; k++) { const lx = k & 1 ? av : arr, ly = k & 2 ? lar : -lar, x = A.x + c * lx - s * ly, z = A.z - s * lx - c * ly; x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z); }
      const i0 = max(0, floor((x0 - bx) / CASE)), i1 = min(NX - 1, floor((x1 - bx) / CASE)), j0 = max(0, floor((-z1 - by) / CASE)), j1 = min(NY - 1, floor((-z0 - by) / CASE)), recule = A.vf < 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = tete[j * NX + i]; k >= 0;) {
        const f = k; k = SUIV[k]; const e = ET[f]; if (e === COLLEE || e === LIBRE || dessus && abs(P[f * 3 + 1] - A.y) > 4) continue; const o = f * 3, dx = P[o] - A.x, dz = P[o + 2] - A.z, lx = dx * c - dz * s, ly = -dx * s - dz * c; if (lx > av || lx < arr || ly > lar || ly < -lar) continue;
        const h = P[o + 1] - HS[f], al = abs(ly), glR = A.gl; if (h < .32 && abs(al - K.voie) < K.pneu) { // la roue avant puis la roue arrière ont-elles roulé dessus pendant cette image ?
          let touche = 0; for (let w = 0; w < 2; w++) { const q = lx - K.ro[w]; if (recule ? q > -.05 && q < .3 : q <= .05 && q > -A.av - .05) touche = w + 1; }
          if (touche) { sousRoue(f, A, touche === 2 ? glR : glR * .6); continue; }
        }
        if (e !== POSEE) continue; souffle(v, lx, ly, h + .05); const vol = VOL[floor(RG[f] / NM)], eau = EAU[f] / 255, force = sqrt(ax * ax + ay * ay) + max(0, ah) * 1.6 + atb, seuil = vol.v * FA[f] * (1.9 + eau * 3.6) + (h > .06 ? -.8 : 0);
        if (force > seuil && random() < .75 || lx > 0 && lx < 2.3 && al < K.lg && h > .16) { if (!reveiller(f)) return; suivi.envolees++; V[o + 1] = min(5, force * .26) * random() * (1 - eau * .6); tournoyer(f, min(14, force)); }
      }
    }

    /* ---------- calcul d'une feuille réveillée ---------- */
    let amortH = 1, amortV = 1, frotte = 1, temps = 0, ventX = 0, ventZ = 0, enVol = 0;
    function avancer(k, dt) { // renvoie vrai si la feuille quitte la liste
      const i = vives[k], o = i * 3, q = i * 4;
      if (ET[i] === COLLEE) { // plaquée sur le capot ou le pare-brise, elle tremble puis s'arrache
        const A = autos[AUX[i]]; REP[i] -= dt * (.5 + A.v * .03); const lx = V[o], ly = V[o + 2]; if (REP[i] <= 0 || AUX[i] >= na || A.v < 1) { ET[i] = VIVE; AUX[i] = 0; REP[i] = 0; suivi.arrachees++; A.col = max(0, A.col - 1); V[o] = A.vx * .75; V[o + 2] = A.vz * .75; V[o + 1] = 1.5 + random() * 2.5; G[o] = A.vx * .3; G[o + 1] = 2; G[o + 2] = A.vz * .3; tournoyer(i, 25); P[o + 1] += .08; return; }
        P[o] = A.x + A.c * lx - A.s * ly; P[o + 1] = A.y + V[o + 1] + lx * A.p + .008; P[o + 2] = A.z - A.s * lx - A.c * ly; const t = W[o] + sin(temps * 31 + i) * .1 * min(1, A.v / 20), pi = W[o + 1]; nx = -A.c * pi + sin(temps * 23 + i) * .06; ny = 1; nz = A.s * pi; const l = 1 / hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l; coucher(i, t + Math.atan2(A.s, A.c), 0, 0, false); lier(i); return;
      }
      if ((i + image & 7) === 0 && (LENT[i] = loinDesYeux(P[o], P[o + 2], 20) ? 1 : 0) && (loinDesYeux(P[o], P[o + 2], 58) || !ctx.vu(P[o], -P[o + 2], 2))) { // personne ne regarde : elle se pose tout de suite
        if (AUX[i]) { endormir(k, LIBRE); AUX[i] = 0; liberer(i); return true; } const d = DP[i] = dist(P[o], P[o + 2], P[o + 1]); HS[i] = sol(P[o], P[o + 2], d, P[o + 1]); pente(P[o], P[o + 2], d, P[o + 1]); coucher(i, random() * TOUR, (random() - .5) * .3, (random() - .5) * .3, random() < .4); P[o + 1] = HS[i] + epais(i); endormir(k, POSEE); suivi.retombees++; lier(i); return true;
      }
      // plus loin, une feuille n'est calculée qu'une image sur deux, avec un pas double
      let aH = amortH, aV = amortV; if (LENT[i]) { if ((i + image & 1) === 0) return false; dt *= 2; aH *= aH; aV *= aV; }
      const e = floor(RG[i] / NM), vol = VOL[e], eau = EAU[i] / 255, vt = vol.v * FA[i] * (1 + eau * .9) * (AUX[i] ? .75 : 1), T1 = TAI[i]; let x = P[o], y = P[o + 1], z = P[o + 2], vx = V[o], vy = V[o + 1], vz = V[o + 2], wx = W[o], wy = W[o + 1], wz = W[o + 2]; const h0 = y - HS[i];
      // air local : la bouffée de la voiture suit la feuille puis s'éteint
      let gx = G[o] * aH, gy = G[o + 1] * aV, gz = G[o + 2] * aH, tb = 0;
      for (let a = 0; a < na; a++) {
        const A = autos[a], dx = x - A.x, dz = z - A.z; if (A.v < 1.5 || dx * dx + dz * dz > 300) continue; const lx = dx * A.c - dz * A.s, ly = -dx * A.s - dz * A.c, h = y - A.y; if (abs(ly) > 4 || lx > 3.6 || dessus && abs(h) > 4) continue;
        souffle(A.v, lx, ly, h); const f = ax * ax + ay * ay + ah * ah; if (f > .2) { const u = min(1, dt * 26), fx = A.c * ax - A.s * ay, fz = -A.s * ax - A.c * ay; gx += (fx - gx) * u; gy += (ah - gy) * u; gz += (fz - gz) * u; tb = max(tb, atb); }
        // caisse
        const al = abs(ly), I = (2.1 - lx) / .3; if (al < K.lg && I > 0 && I < 14 && h < 1.45) {
          const n = I | 0, haut = K.toit[n] + (K.toit[n + 1] - K.toit[n]) * (I - n); if (h > .17 && h < haut) {
            if (h > haut - .4 - A.av * .5 || lx > 1.7) {
              if (lx > K.xc[0] - .3 && lx < K.xc[1] + .35 && T1 > .045 && A.v > 5 && A.col < 9 && random() < (eau ? .4 : .2)) { // collée au passage
                const xl = min(K.xc[1], max(K.xc[0], lx)), J = (2.1 - xl) / .3, n2 = J | 0; ET[i] = COLLEE; AUX[i] = a; REP[i] = .5 + random() * random() * 2.6; V[o] = xl; V[o + 1] = K.toit[n2] + (K.toit[n2 + 1] - K.toit[n2]) * (J - n2); V[o + 2] = ly * .85; W[o] = random() * TOUR; W[o + 1] = (K.toit[n2] - K.toit[n2 + 1]) / .3; suivi.collees++; A.col++; return;
              }
              y = A.y + haut + .02; vy = max(vy, A.v * .07 + random() * 1.5); const f2 = A.v * .55; vx = A.vx * .4 + (random() - .5) * 2; vz = A.vz * .4 + (random() - .5) * 2; gx = A.c * f2 * .8; gz = -A.s * f2 * .8; gy = 1.5; tournoyer(i, 10); wx = W[o]; wy = W[o + 1]; wz = W[o + 2];
              if (A.v > 14 && vol.sec > .3 && random() < .025) { P[o + 1] = y; dechirer(i, A, .5); return; }
            } else if (al > K.lg - .35) { const u = ly < 0 ? -1 : 1, p = K.lg - al + .02; x += -A.s * u * p; z += -A.c * u * p; vx = A.vx * .3 - A.s * u * 2.2; vz = A.vz * .3 - A.c * u * 2.2; }
            else { vx += (A.vx * .9 - vx) * .5; vz += (A.vz * .9 - vz) * .5; vy *= .5; }
          }
        }
      }
      const am = min(1, max(0, h0) * 2.5), gm = sqrt(gx * gx + gz * gz); tb = max(tb, gm * .32) + .25 * am; const s0 = i * 2.39, bx1 = sin(temps * 9.1 + s0 + x * 1.7), by1 = sin(temps * 7.7 + s0 * 1.7 + z * 1.9), bz1 = sin(temps * 8.3 + s0 * .7 + x * 1.3 - z);
      const rx = gx + ventX * am + tb * bx1 - vx, ry = gy + tb * by1 * .8 - vy, rz = gz + ventZ * am + tb * bz1 - vz;
      const a = Q[q], b = Q[q + 1], c = Q[q + 2], w = Q[q + 3], mx = 2 * (a * b - w * c), my = 1 - 2 * (a * a + c * c), mz = 2 * (b * c + w * a); // normale de la feuille
      const rn = rx * mx + ry * my + rz * mz, rm = sqrt(rx * rx + ry * ry + rz * rz), kn = 9.81 / (vt * vt) * max(.25, rm) * dt, fn = 1 - 1 / (1 + kn), ft = 1 - 1 / (1 + kn * (.09 + abs(COU[i]) * .07)), tx = rx - mx * rn, ty = ry - my * rn, tz = rz - mz * rn;
      vx += mx * rn * fn + tx * ft; vy += my * rn * fn + ty * ft - 9.81 * dt; vz += mz * rn * fn + tz * ft;
      // couple : la poussée s'applique vers le bord d'attaque, plus la vrille propre à l'espèce
      const ka = min(260, 1.5 / T1) * dt * .55, vr = vol.vrille * rn * ((i & 1) * 2 - 1) * 5 * dt; wx += rn * (my * tz - mz * ty) * ka * 4 + mx * vr + bz1 * tb * 14 * dt; wy += rn * (mz * tx - mx * tz) * ka * 4 + my * vr; wz += rn * (mx * ty - my * tx) * ka * 4 + mz * vr + bx1 * tb * 14 * dt;
      const am2 = 1 / (1 + (1.1 + rm * .9) * dt); wx *= am2; wy *= am2; wz *= am2;

      // murets
      const hs = HS[i], bas = y - hs < 1.1; let d = bas || (i + image) % 5 === 0 ? dist(x + vx * dt, z + vz * dt, y) : DP[i]; if (F.mur && y - hs < F.mur && d > HW - .1 && d < HW + .7 && !(h0 < .22 && (i & 7) === 0 && th === 'touge')) {
        const dd = DP[i], dedans = dd < HW + .28, u = .4, gX = dist(x + u, z, y) - dist(x - u, z, y), gZ = dist(x, z + u, y) - dist(x, z - u, y), l = 1 / (sqrt(gX * gX + gZ * gZ) || 1), sg = dedans ? 1 : -1, n1 = gX * l * sg, n2 = gZ * l * sg, vn = vx * n1 + vz * n2, bord = dedans ? HW - .1 : HW + .7, pen = (d - bord) * sg;
        if (vn > 0) { vx -= n1 * vn * 1.25; vz -= n2 * vn * 1.25; const gn = gx * n1 + gz * n2; if (gn > 0) { gx -= n1 * gn; gz -= n2 * gn; gy += gn * .25; } wx += n2 * vn * 2; wz -= n1 * vn * 2; } if (pen > 0) { const p = min(pen, .4); x -= n1 * p; z -= n2 * p; } d = dedans ? min(d, bord) : max(d, bord);
      }
      x += vx * dt; y += vy * dt; z += vz * dt; DP[i] = d; if (fine ? (y - hs < .35 || (i + image) % 4 === 0) : bas || (i + image) % 5 === 0) HS[i] = sol(x, z, d, y);

      // sol
      const ep = epais(i) + T1 * .3 * sqrt(max(0, 1 - my * my)) * (vol.rond > .8 ? .5 : 1), ys = HS[i] + ep; let fini = false;
      if (y < ys) {
        y = ys; if (vy < 0) { if (REP[i] < 0) { REP[i] = 0; suivi.retombees++; } vy *= -.1 * (1 - eau); }
        const vh = sqrt(vx * vx + vz * vz), roule = vol.rond * (1 - eau), fr = (4.6 - roule * 3.4 + eau * 9) * dt, f = vh > fr ? 1 - fr / vh : 0; vx *= f; vz *= f; gx *= frotte; gz *= frotte; const gg = sqrt(gx * gx + gz * gz);
        if (gg > vt * (1.5 + eau * 2.5) && random() < dt * 9) { vy += (.1 + random() * .2) * min(gg, 12) * (1 - eau * .55); wx += (random() - .5) * gg * 1.6; wz += (random() - .5) * gg * 1.6; } // soulevée
        if (vh > 1.2 && roule > .2) { const u = min(1, dt * 12 * roule) , rr = 1 / (T1 * .45); wx += (vz * rr - wx) * u; wz += (-vx * rr - wz) * u; } // roule sur elle-même
        else { const sg = my < 0 ? -1 : 1, u = min(1, dt * 14), kk = 9; wx += (-mz * sg * -kk * -1 - wx) * u; wz += (mx * sg * kk - wz) * u; wy *= 1 - u * .6; } // se couche
        if (vh < .3 && gg < 1.7 + eau) { if ((REP[i] += dt) > .08 && (abs(my) > .94 || REP[i] > .9)) fini = true; } else REP[i] = min(REP[i], .0);
      } else if (y > ys + .25) { REP[i] = -1; enVol++; }
      const wm = wx * wx + wy * wy + wz * wz; if (wm > 700) { const l = sqrt(700 / wm); wx *= l; wy *= l; wz *= l; }
      const hd = dt * .5; let qa = a + (wx * w + wy * c - wz * b) * hd, qb = b + (wy * w + wz * a - wx * c) * hd, qc = c + (wz * w + wx * b - wy * a) * hd, qw = w - (wx * a + wy * b + wz * c) * hd; const ql = 1 / sqrt(qa * qa + qb * qb + qc * qc + qw * qw); Q[q] = qa * ql; Q[q + 1] = qb * ql; Q[q + 2] = qc * ql; Q[q + 3] = qw * ql;
      P[o] = x; P[o + 1] = y; P[o + 2] = z; V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; W[o] = wx; W[o + 1] = wy; W[o + 2] = wz; G[o] = gx; G[o + 1] = gy; G[o + 2] = gz;
      if (y < hs - 8 || !(x === x)) { endormir(k, LIBRE); liberer(i); return true; }
      if (fini) { endormir(k, POSEE); if (AUX[i]) { AUX[i] = 0; liberer(i); return true; } lier(i); return true; }
      lier(i);
    }

    /* ---------- chute depuis les arbres, rafales ---------- */
    let aTomber = 0, rafale = 0;
    function tomber(dt) {
      const lv = ctx.level(); aTomber += F.chute * dt * [0, .4, .75, 1][lv]; while (aTomber >= 1) {
        aTomber--; const c = cams[floor(random() * cams.length)]; if (!c || nv > maxVives * .8) return; let x = 0, y = 0, z = 0, ok = false;
        for (let k = 0; k < 8 && sources.length && !ok; k++) { const s = floor(random() * sources.length / 4) * 4; if ((sources[s] - c.x) ** 2 + (sources[s + 2] - c.z) ** 2 < 2500) { const a = random() * TOUR, d = sqrt(random()) * sources[s + 3]; x = sources[s] + cos(a) * d; z = sources[s + 2] + sin(a) * d; y = sources[s + 1] + random() * 2.5; ok = true; } }
        if (!ok || random() < .5) { const a = random() * TOUR, d = 5 + random() * 34; x = c.x + cos(a) * d; z = c.z + sin(a) * d; if (F.rare && !ok) continue; const dd = dist(x, z, c.y); if (dd > HW + 5.5) continue; y = sol(x, z, dd, c.y) + 3 + random() * 6; }
        const i = neuve(); if (i < 0) return; habiller(i, tire(), random); AUX[i] = LENT[i] = 0; const o = i * 3; P[o] = x; P[o + 1] = y; P[o + 2] = z; const d = DP[i] = dist(x, z, y); HS[i] = sol(x, z, d, y); quat(i, 0, 0, 0, 1); if (!reveiller(i)) { ET[i] = LIBRE; libres[nl++] = i; return; } REP[i] = -1; tournoyer(i, 8); lier(i);
      }
      // une rafale fait courir quelques feuilles
      if ((rafale -= dt) < 0) { rafale = .25 + random() * .5; const c = cams[floor(random() * cams.length)]; if (!c) return; const a = random() * TOUR, d = 4 + random() * 24, k = caseDe(c.x + cos(a) * d, c.z + sin(a) * d); if (k < 0) return; let n = 0; for (let i = tete[k]; i >= 0 && n < 5;) { const j = i; i = SUIV[i]; if (ET[j] === POSEE && !EAU[j] && random() < .3 && reveiller(j)) { n++; const o = j * 3, u = 2 + random() * 3; G[o] = ventX * u; G[o + 1] = .6; G[o + 2] = ventZ * u; V[o + 1] = .5 + random() * .7; } } }
    }

    /* ---------- dessin ---------- */
    formes(); const lot = (g, m, n, nom) => { const q = new THREE.InstancedMesh(g, m, n); q.name = nom; q.count = 0; q.frustumCulled = false; q.userData.mobile = true; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.receiveShadow = true; grp.add(q); return q; };
    const pres = lot(geoPres(), matiere(false), MAXPRES, 'feuilles'), loin = lot(geoLoin(), matiere(true), MAXLOIN, 'feuilles loin'), ombre = lot(geoLoin(), matiereOmbre(), MAXOMBRE, 'feuilles ombre'); ombre.castShadow = true; ombre.receiveShadow = false; ombre.customDepthMaterial = matiereOmbre().userData.z; (ctx.S.sansReflet = [].concat(ctx.S.sansReflet || [])).push(loin, ombre);
    const AP = pres.instanceMatrix.array, AL = loin.instanceMatrix.array, AO = ombre.instanceMatrix.array;
    function ecrire(A, n, i, fremit) {
      const o = n * 16, p = i * 3, q = i * 4; A[o] = P[p]; A[o + 1] = P[p + 1]; A[o + 2] = P[p + 2]; A[o + 3] = TAI[i]; A[o + 4] = Q[q]; A[o + 5] = Q[q + 1]; A[o + 6] = Q[q + 2]; A[o + 7] = Q[q + 3]; A[o + 8] = COL[p]; A[o + 9] = COL[p + 1]; A[o + 10] = COL[p + 2]; A[o + 11] = EAU[i] / 255; A[o + 12] = RG[i]; A[o + 13] = COU[i]; A[o + 14] = (i % 97) / 97; A[o + 15] = fremit;
    }
    const envoyer = (m, n) => { m.count = n; m.visible = n > 0; m.instanceMatrix.updateRange.count = max(16, n * 16); m.instanceMatrix.needsUpdate = true; };
    // Parcourt les cases entre r0 et r1 des caméras, dans leur champ
    let rayon = 46, cle = '', tLoin = -1, px = 1e9, pz = 1e9;
    function dessiner(t) {
      const lv = ctx.level(), R = rayon = min(rayon, [14, 26, 36, 46][lv]), part = [4, 2, 1, 1][lv]; LIMITES.value.set(R - 9, R); let n = 0, no = 0; const cap = [500, 2200, 4500, MAXPRES][lv];
      for (let k = 0; k < nv && n < cap; k++) { const i = vives[k], p = i * 3; if (loinDesYeux(P[p], P[p + 2], R)) continue; ecrire(AP, n++, i, 0); if (no < MAXOMBRE && ET[i] === VIVE && P[p + 1] - HS[i] > .12) { ecrire(AO, no++, i, 0); } }
      const calme = F.eau > .5 ? .15 : 1; for (let c = 0; c < cams.length; c++) {
        const C = cams[c], i0 = max(0, floor((C.x - R - bx) / CASE)), i1 = min(NX - 1, floor((C.x + R - bx) / CASE)), j0 = max(0, floor((-C.z - R - by) / CASE)), j1 = min(NY - 1, floor((-C.z + R - by) / CASE));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          let f = tete[j * NX + i]; if (f < 0) continue; const x = bx + (i + .5) * CASE, y = by + (j + .5) * CASE, d2 = (x - C.x) ** 2 + (y + C.z) ** 2; if (d2 > (R + 2) * (R + 2)) continue; let deja = false; for (let k = 0; k < c; k++) if ((x - cams[k].x) ** 2 + (y + cams[k].z) ** 2 <= (R + 2) * (R + 2)) deja = true; if (deja || !ctx.vu(x, y, 2.6)) continue;
          for (; f >= 0 && n < cap; f = SUIV[f]) { const e = ET[f]; if ((e === POSEE || e === ECRASEE) && f % part === 0) ecrire(AP, n++, f, e === POSEE ? calme : 0); }
        }
      }
      rayon = n >= cap ? R * .97 : n < cap * .93 ? min(R + .15, 46) : R; // trop de feuilles en vue : le modèle simple prend le relais plus près
      envoyer(pres, n); envoyer(ombre, lv > 1 ? no : 0); suivi.dessinees = n;
      // au loin : une feuille sur trois, plus grande, mises à jour seulement quand la vue change
      const k = lv + ctx.cap(), C = cams[0]; if (lv < 1) { loin.visible = false; return; } if (k === cle && t - tLoin < .4 && t >= tLoin && hypot(C.x - px, C.z - pz) < 2.5) return; cle = k; tLoin = t; px = C.x; pz = C.z; n = 0; const R2 = [0, 60, 85, 115][lv], capL = [0, 1200, 3000, MAXLOIN][lv];
      for (let c = 0; c < cams.length; c++) {
        const C = cams[c], i0 = max(0, floor((C.x - R2 - bx) / CASE)), i1 = min(NX - 1, floor((C.x + R2 - bx) / CASE)), j0 = max(0, floor((-C.z - R2 - by) / CASE)), j1 = min(NY - 1, floor((-C.z + R2 - by) / CASE));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          let f = tete[j * NX + i]; if (f < 0) continue; const x = bx + (i + .5) * CASE, y = by + (j + .5) * CASE, d2 = (x - C.x) ** 2 + (y + C.z) ** 2; if (d2 > R2 * R2 || d2 < (R - 14) * (R - 14) || !ctx.vu(x, y, 2.6)) continue; let deja = false; for (let k2 = 0; k2 < c; k2++) { const e2 = (x - cams[k2].x) ** 2 + (y + cams[k2].z) ** 2; if (e2 <= R2 * R2 && e2 >= (R - 14) ** 2) deja = true; } if (deja) continue;
          for (; f >= 0 && n < capL; f = SUIV[f]) if (f % 3 === 0 && ET[f] !== LIBRE) { ecrire(AL, n, f, 0); AL[n * 16 + 13] = max(.5, abs(COU[f])); n++; }
        }
      }
      envoyer(loin, n);
    }

    let moy = 0, plafond = MAXVIVES; suivi.total = ns; for (const k of ['envolees', 'retombees', 'ecrasees', 'dechirees', 'morceaux', 'miettes', 'collees', 'arrachees', 'decollees', 'pic', 'calcul', 'dessin', 'images']) suivi[k] = 0;
    tick((t, dt) => {
      const t0 = performance.now(), C = ctx.cameras(); cams.length = C.length; for (let k = 0; k < C.length; k++) cams[k] = C[k]; maxVives = min(plafond, [150, 900, 1600, MAXVIVES][ctx.level()]);
      if (dt > 0) {
        dt = min(dt, .06); const pas = dt > .026 ? 2 : 1, h = dt / pas; lireVoitures(dt); temps += dt; amortH = exp(-h * 2.3); amortV = exp(-h * 4.5); frotte = exp(-h * 2); const f = .55 + .45 * sin(temps * .37) + .25 * sin(temps * 1.3); ventX = (.5 + f) * cos(temps * .05 + .6); ventZ = (.5 + f) * sin(temps * .05 + .6);
        if (ctx.level()) for (let a = 0; a < na; a++) balayer(autos[a]); for (let s = 0; s < pas; s++) { enVol = 0; for (let k = 0; k < nv;) if (!avancer(k, h)) k++; } tomber(dt); suivi.vives = nv; suivi.enVol = enVol;
      }
      const t1 = performance.now(); dessiner(t); const t2 = performance.now(), ms = t2 - t0; suivi.calcul += t1 - t0; suivi.dessin += t2 - t1; suivi.images++; moy += (ms - moy) * .03; suivi.ms = moy; suivi.pic = max(suivi.pic * .999, ms);
      plafond = ms > 2.3 ? max(500, plafond * .95) : min(MAXVIVES, plafond + 5); // machine lente : moins de feuilles réveillées à la fois
    });
    suivi.compter = () => { const n = [0, 0, 0, 0, 0]; for (let i = 0; i < CAP; i++) n[ET[i]]++; return n; }; suivi.P = P; suivi.ET = ET;
  }
  for (const th of ['stade', 'tokyo', 'touge', 'canyon', 'boue']) Decor.part(th, 'feuilles', 94, semer);
  return { suivi, FORMES };
})();
