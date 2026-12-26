/* Saison du jeu. Par défaut la vraie saison du jour (hémisphère nord) ; on peut aussi la choisir dans les réglages.
   Elle ne change que l'image et le son : la physique reste la même, pour que les temps soient comparables toute l'année. */
const Saison = (() => {
  'use strict';
  const NOMS = { printemps: 'Printemps', ete: 'Été', automne: 'Automne', hiver: 'Hiver' };
  const CLE = 'mcia:saison', lire = () => { try { return JSON.parse(localStorage.getItem(CLE)); } catch { return null; } };
  // Changement de saison : 20 mars, 21 juin, 22 septembre, 21 décembre
  function duJour(d = new Date()) { const n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1221 || n < 320 ? 'hiver' : n < 621 ? 'printemps' : n < 922 ? 'ete' : 'automne'; }
  let choix = lire(); if (!NOMS[choix]) choix = 'auto';
  // Valeurs partagées avec les matières : tout le décor se couvre de neige ou se mouille d'un coup
  const u = { neige: { value: 0 }, automne: { value: 0 }, printemps: { value: 0 }, temps: { value: 0 },
    // lueur : lumière rendue par la neige dans l'ombre ; gout : teinte (rvb) et saturation (a) des ciels et brumes écrits en dur ; abri : carte des toits et tunnels
    lueur: { value: null }, gout: { value: null }, bruit: { value: null }, abri: { value: null }, abriBoite: { value: null }, abriZ: { value: null } };
  const actuelle = () => choix === 'auto' ? duJour() : choix;
  function regler() { const s = actuelle(); u.neige.value = s === 'hiver' ? 1 : 0; u.automne.value = s === 'automne' ? 1 : 0; u.printemps.value = s === 'printemps' ? 1 : 0; }
  regler();

  /* ================= outils GLSL ================= */
  // abri(p) : 1 sous un tunnel, un pont ou un toit, 0 à ciel ouvert. gout(c) : couleur d'un ciel ou d'une brume selon la saison.
  const GLSL_ABRI = `uniform sampler2D uAbri;uniform vec4 uAbriBoite;uniform vec2 uAbriZ;
    float abri(vec3 p){vec2 u=(p.xz-uAbriBoite.xy)*uAbriBoite.zw;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return 0.;vec2 e=uAbriBoite.zw*.55;
      float h=(texture2D(uAbri,u+e*vec2(1.,.3)).r+texture2D(uAbri,u+e*vec2(-.3,1.)).r+texture2D(uAbri,u-e*vec2(1.,.3)).r+texture2D(uAbri,u+e*vec2(.3,-1.)).r)*.25;
      return smoothstep(1.7,2.9,h*uAbriZ.y+uAbriZ.x-p.y);}\n`;
  const GLSL_GOUT = 'uniform vec4 uGout;\nvec3 gout(vec3 c){return mix(vec3(dot(c,vec3(.25,.6,.15))),c,uGout.a)*uGout.rgb;}\n';
  let vierge = null;
  function preparer() { // textures et vecteurs : créés au premier décor, une fois three chargé
    if (vierge) return; vierge = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); vierge.needsUpdate = true;
    u.abri.value = vierge; u.abriBoite.value = new THREE.Vector4(0, 0, 0, 0); u.abriZ.value = new THREE.Vector2(-1e4, 1); u.lueur.value = new THREE.Vector3(); u.gout.value = u.gout.value || new THREE.Vector4(1, 1, 1, 1);
    // bruit raccordable : r grandes masses, g grain, ba pente de r
    const N = 256, H = new Float32Array(N * N), G = new Float32Array(N * N), D = new Uint8Array(N * N * 4), q = Sim.rng(2412);
    for (const [F, f0, oct] of [[H, 5, 5], [G, 22, 3]]) { let a = 1, tot = 0; for (let k = 0; k < oct; k++) { const n = f0 << k, L = Float32Array.from({ length: n * n }, () => q()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x * n / N, Y = y * n / N, i = X | 0, j = Y | 0, c = X - i, d = Y - j, v = c * c * (3 - 2 * c), w = d * d * (3 - 2 * d), i1 = (i + 1) % n, j0 = j * n, j1 = (j + 1) % n * n; F[y * N + x] += a * ((L[j0 + i] * (1 - v) + L[j0 + i1] * v) * (1 - w) + (L[j1 + i] * (1 - v) + L[j1 + i1] * v) * w); } tot += a; a *= .5; } for (let i = 0; i < N * N; i++) F[i] = Math.max(0, Math.min(1, (F[i] / tot - .5) * 1.7 + .5)); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x, e = (a, b) => H[(b + N) % N * N + (a + N) % N], b = v => Math.max(0, Math.min(255, 128 + v * 900)); D.set([H[k] * 255, G[k] * 255, b(e(x - 1, y) - e(x + 1, y)), b(e(x, y - 1) - e(x, y + 1))], k * 4); }
    const t = u.bruit.value = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  }
  // À étaler dans les uniforms d'un shader qui inclut GLSL_ABRI ou GLSL_GOUT
  const uniformes = () => { preparer(); return { uAbri: u.abri, uAbriBoite: u.abriBoite, uAbriZ: u.abriZ, uGout: u.gout, uNeige: u.neige, uAutomne: u.automne, uPrintemps: u.printemps }; };

  /* ================= neige et teinte de saison sur une matière ================= */
  // Le code est ajouté juste avant l'éclairage : il connaît donc la couleur, le relief et la lumière finals de la matière, quelle qu'elle soit.
  const NEIGE = o => `
    {vec3 nP=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz,nG=inverseTransformDirection(geometryNormal,viewMatrix),nN=inverseTransformDirection(normal,viewMatrix);
      float nD=length(vViewPosition),nPr=smoothstep(55.,8.,nD),nLoin=smoothstep(120.,30.,nD);
      vec4 nA=texture2D(uNzB,nP.xz*.017),nB=texture2D(uNzB,nP.xz*.13+nP.y*vec2(.09,.05)),nC=texture2D(uNzB,nP.xz*.83+nP.y*vec2(.61,.37));
      // la neige tient sur ce qui regarde le ciel ; bord grignoté par le bruit
      float nH=mix(nG.y,nN.y,${o.relief ?? '.3'})+(nB.r-.5)*.34+(nC.r-.5)*.26*nPr+(nA.r-.5)*${(o.plaques ?? .16).toFixed(2)};
      float nS=smoothstep(${(o.seuil ?? .43).toFixed(2)},${((o.seuil ?? .43) + (o.fondu ?? .14)).toFixed(2)},nH);
      nS*=1.-smoothstep(.3,.8,max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b)));
      ${o.abri === 0 ? '' : 'if(nS>0.)nS*=1.-abri(nP);'}
      nS*=uNeigeS*${(o.force ?? 1).toFixed(2)};
      // épaisseur : bourrelet clair et ombre bleue au bord du manteau
      float nE=nS*(1.-nS)*4.;diffuseColor.rgb*=1.-.35*nE*nLoin;
      vec2 nR=(nA.ba-.5)*.5+(nB.ba-.5)*.75*mix(.45,1.,nLoin)+(nC.ba-.5)*.5*nPr;
      vec3 nV=normalize(nG*.75+vec3(0.,.45,0.)+vec3(nR.x,0.,nR.y)*.8+vec3(nG.x,0.,nG.z)*nE*.5);
      vec3 nK=mix(vec3(.56,.65,.80),vec3(.74,.785,.84),clamp(.35+.5*nB.r+.35*nA.r+(nC.g-.5)*.35*nPr,0.,1.));
      diffuseColor.rgb=mix(diffuseColor.rgb,nK,nS);normal=normalize(mix(normal,(viewMatrix*vec4(nV,0.)).xyz,nS));
      roughnessFactor=mix(roughnessFactor,.78,nS);metalnessFactor*=1.-nS;
      totalEmissiveRadiance=mix(totalEmissiveRadiance,nK*uLueur*(.55+.45*nV.y),nS);
      // scintillement : quelques cristaux tout près, qui s'allument selon l'angle
      if(nD<22.&&nS>.5){vec2 nQ=floor(nP.xz*70.);vec3 nX=fract(sin(vec3(dot(nQ,vec2(12.98,78.23)),dot(nQ,vec2(39.34,11.13)),dot(nQ,vec2(73.15,52.23))))*43758.5);
        vec3 nW=normalize(vViewPosition);totalEmissiveRadiance+=vec3(.75,.88,1.)*step(.972,nX.x)*pow(max(0.,.5+.5*sin(nX.y*40.+(nW.x+nW.y)*(30.+40.*nX.z))),18.)*smoothstep(22.,5.,nD)*(uLueur*1.6+.35);}
    }\n`;
  // Végétation en automne (verts qui virent à l'ocre) et au printemps (vert tendre)
  const VERT = { automne: 'float nVe=clamp((diffuseColor.g-max(diffuseColor.r*.98,diffuseColor.b*1.1))/max(diffuseColor.g,.004)*4.,0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.3,.6,.1))*vec3(1.62,.98,.34),nVe*.85);\n', printemps: 'float nVe=clamp((diffuseColor.g-max(diffuseColor.r,diffuseColor.b))/max(diffuseColor.g,.004)*3.,0.,1.);diffuseColor.rgb*=mix(vec3(1.),vec3(1.08,1.06,.8),nVe);\n' };
  const vues = new WeakMap(); // matière -> { saison, o }
  /* enneiger(matière, o) : la matière (standard ou physique) prend la neige en hiver et, avec o.vegetal, les couleurs d'automne et de printemps.
     o : seuil (.43 ; plus bas = plus de neige), fondu, force, relief (part du relief fin), abri (0 : neige même sous les toits), vegetal.
     Sans effet en été : le programme d'origine est gardé. Peut être appelé à chaque construction. */
  function enneiger(m, o = {}) {
    if (!m || !(m.isMeshStandardMaterial) || m.userData.sansNeige) return m; const s = actuelle(), deja = vues.get(m);
    if (deja) { if (deja.saison !== s) { deja.saison = s; m.needsUpdate = true; } return m; }
    if (s === 'ete') return m; preparer(); const fiche = { saison: s, o }, avant = m.onBeforeCompile, cle0 = m.customProgramCacheKey, cle = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? () => cle0.call(m) : () => String(avant), sig = JSON.stringify(o); vues.set(m, fiche);
    m.onBeforeCompile = function (sh, r) {
      if (avant) avant.call(m, sh, r); const k = fiche.saison; if (k === 'ete' || (k !== 'hiver' && !o.vegetal) || sh.fragmentShader.includes('uNzB')) return;
      Object.assign(sh.uniforms, { uNzB: u.bruit, uNeigeS: u.neige, uLueur: u.lueur, uAbri: u.abri, uAbriBoite: u.abriBoite, uAbriZ: u.abriZ });
      const p = '#include <lights_physical_fragment>'; if (!sh.fragmentShader.includes(p)) return;
      sh.fragmentShader = 'uniform sampler2D uNzB;uniform float uNeigeS;uniform vec3 uLueur;\n' + (sh.fragmentShader.includes('uAbriBoite') ? '' : GLSL_ABRI) + sh.fragmentShader.replace(p, (k === 'hiver' ? (o.vegetal ? VERT.automne : '') + NEIGE(o) : VERT[k]) + p);
    };
    m.customProgramCacheKey = () => cle() + '|saison' + (fiche.saison === 'ete' ? '' : fiche.saison + sig); m.needsUpdate = true; return m;
  }

  /* ================= carte des abris : hauteur du plus haut toit au-dessus de chaque point, vue du ciel ================= */
  let cible = null, matHaut = null;
  const SANS_ABRI = new Set(['flore', 'ciel', 'horizon', 'gens', 'vie', 'ombres', 'saison', 'plantes', 'traces', 'feuilles']);
  /* Seuls les vrais toits abritent : on efface de la carte ce qui fait moins de 5 m de large (portique, banderole, torii, poutre), qui laissait
     des bandes de bitume nu en travers de la neige. Le plus bas des environs, puis le plus haut : les toits larges gardent leur bord. */
  let cible2 = null, matOuvre = null;
  function ouvrir(R, W, H, couleur, alpha) {
    cible2 = cible2 || new THREE.WebGLRenderTarget(2048, 2048, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, stencilBuffer: false, depthBuffer: false });
    matOuvre = matOuvre || new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, pas: { value: new THREE.Vector2() }, haut: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 u;uniform sampler2D t;uniform vec2 pas;uniform float haut;void main(){float h=texture2D(t,u).r;for(int i=0;i<24;i++){float a=float(i)*.7854,r=i<8?1.:i<16?.66:.33;float q=texture2D(t,u+pas*r*vec2(cos(a),sin(a))).r;h=haut>.5?max(h,q):min(h,q);}gl_FragColor=vec4(h);}' });
    const g = new THREE.PlaneGeometry(2, 2), s = new THREE.Scene(), q = new THREE.Mesh(g, matOuvre), cam = new THREE.Camera(), avant = R.getRenderTarget(), auto = R.shadowMap.autoUpdate, U = matOuvre.uniforms; q.frustumCulled = false; s.add(q); R.shadowMap.autoUpdate = false; U.pas.value.set(2.6 / W, 2.6 / H);
    for (const [src, dst, k] of [[cible, cible2, 0], [cible2, cible, 1]]) { U.t.value = src.texture; U.haut.value = k; R.setRenderTarget(dst); R.render(s, cam); }
    R.setRenderTarget(avant); R.setClearColor(couleur, alpha); R.shadowMap.autoUpdate = auto; g.dispose(); U.t.value = null;
  }
  function abris(ctx) {
    preparer(); const { T, grp, R } = ctx, [x0, y0, x1, y1] = T.box, m = 45, W = x1 - x0 + 2 * m, H = y1 - y0 + 2 * m, z0 = (T.Z ? Math.min(...T.Z) : 0) - 12, z1 = (T.Z ? Math.max(...T.Z) : 0) + 45;
    cible = cible || new THREE.WebGLRenderTarget(2048, 2048, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, stencilBuffer: false });
    matHaut = matHaut || new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { z: { value: new THREE.Vector2() } }, vertexShader: 'varying float h;void main(){vec4 w=vec4(position,1.);\n#ifdef USE_INSTANCING\nmat4 m=instanceMatrix;m[0][3]=m[1][3]=m[2][3]=0.;m[3][3]=1.;w=m*w;\n#endif\nw=modelMatrix*w;h=w.y;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'varying float h;uniform vec2 z;void main(){gl_FragColor=vec4(clamp((h-z.x)/z.y,0.,1.));}' });
    matHaut.uniforms.z.value.set(z0, z1 - z0); const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, z1 - z0 + 60), caches = [];
    cam.position.set((x0 + x1) / 2, z1 + 1, -(y0 + y1) / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, z0, cam.position.z);
    grp.traverse(q => { if (!q.geometry || !q.visible) return; const a = [].concat(q.material)[0]; if (q.isReflector || !a || !a.isMeshStandardMaterial || a.transparent || SANS_ABRI.has(q.parent === grp ? q.userData.part : '') || q.userData.mobile) { q.visible = false; caches.push(q); } });
    const parent = grp.parent, avant = R.getRenderTarget(), c = new THREE.Color(), al = R.getClearAlpha(), om = R.shadowMap.autoUpdate; R.getClearColor(c); s.add(grp); s.overrideMaterial = matHaut; R.shadowMap.autoUpdate = false; R.setRenderTarget(cible); R.setClearColor(0, 0); R.clear(); R.render(s, cam);
    R.setRenderTarget(avant); R.setClearColor(c, al); R.shadowMap.autoUpdate = om; parent.add(grp); for (const q of caches) q.visible = true;
    ouvrir(R, W, H, c, al);
    // u = (x - gauche) / largeur ; v = 1 en haut de la vue, donc du côté de z = -y1
    u.abri.value = cible.texture; u.abriBoite.value.set(x0 - m, -(y0 - m), 1 / W, -1 / H); u.abriZ.value.set(z0, z1 - z0);
  }

  /* ================= lumière, brume et ciel ================= */
  // Seules les valeurs qui changent. gout : [r, v, b, saturation] des ciels écrits en dur ; lueur : lumière de la neige dans l'ombre.
  const LUMIERES = {
    stade: {
      printemps: { fog: [0xcfe9ee, 260, 1500], sky: ['#1b70c4', '#6dbbe8', '#dcf1f1'], hemi: [0xe6f6ff, 0x7fa552, .8], sun: [0xfff3d6, 1.78], dir: [80, 104, 58], expo: .93 },
      automne: { fog: [0xe6d2b8, 300, 1700], sky: ['#2468b0', '#86b4d4', '#f2dcb8'], hemi: [0xffeed8, 0x8f6a38, .7], sun: [0xffcf8a, 2.05], dir: [112, 58, 62], bloom: [.22, .55, 1.02], expo: .93 },
      hiver: { fog: [0x9dc2ec, 320, 1900], sky: ['#165cb4', '#5ba2e2', '#bdd9f4'], hemi: [0xcfe0ff, 0xb2b4b4, .46], sun: [0xffddb4, 1.5], dir: [112, 58, 62], bloom: [.2, .55, 1.1], expo: .86, smoke: [1, 1, 1, .5], lueur: [.02, .035, .07] },
    },
    tokyo: {
      printemps: {}, automne: { fog: [0x24123a, 60, 640], hemi: [0xa58cff, 0x4a2a44, .56] },
      hiver: { fog: [0x26264e, 45, 560], sky: ['#0a0c1f', '#262650', '#5f4680'], hemi: [0xa3aeff, 0x4a4470, .68], sun: [0xd3dcff, .62], expo: 1.12, lueur: [.085, .085, .17], gout: [1.12, 1.2, 1.3, .8] },
    },
    touge: {
      printemps: { fog: [0x13223a, 45, 700], hemi: [0x88a4e6, 0x14221e, .38] },
      automne: { fog: [0x1a2034, 45, 720], hemi: [0x8b9ada, 0x231a14, .38], sun: [0xc8c8f0, .52], gout: [1.12, 1., .94, 1] },
      hiver: { fog: [0x1c3052, 45, 720], sky: ['#050b1c', '#15305c', '#4a6c9c'], hemi: [0x8fabec, 0x34466e, .4], sun: [0xb8ceff, .62], bloom: [.45, .6, .92], expo: 1.12, lueur: [.035, .062, .135], gout: [1.2, 1.25, 1.25, .95] },
    },
    canyon: {
      printemps: { fog: [0xf2bfa0, 220, 2600], sun: [0xffd2a0, 2.1], gout: [1, 1.03, 1.04, 1] },
      automne: { fog: [0xf2b070, 200, 2300], sun: [0xffb866, 2.2], hemi: [0xffd8a8, 0xa8552e, .86], gout: [1.08, 1, .84, 1.05] },
      hiver: { fog: [0xc9c2d6, 200, 2300], sky: ['#2b4a8c', '#a9b4d6', '#ffe6cf'], hemi: [0xd4dcff, 0x9a88a0, .74], sun: [0xffdcc0, 1.8], bloom: [.2, .5, 1.05], expo: .95, smoke: [.9, .86, .9, .6], lueur: [.02, .025, .05], gout: [.74, .98, 1.42, .5] },
    },
    boue: {
      printemps: { fog: [0xb6c8c4, 45, 800], sky: ['#4f7ea6', '#a4c0cc', '#e4eadb'], hemi: [0xcfe2ea, 0x4a5a2c, .64], sun: [0xffedc2, 2], gout: [1.02, 1.05, 1.04, 1] },
      automne: { fog: [0xc0b49a, 40, 760], sky: ['#4f6a86', '#b4b4a8', '#f0dcb4'], hemi: [0xe0d6c4, 0x55401f, .56], sun: [0xffc878, 2.3], dir: [84, 52, -78], gout: [1.12, 1.01, .86, 1] },
      hiver: { fog: [0xb4c2d2, 40, 740], sky: ['#43699a', '#9db6d2', '#e2e6ea'], hemi: [0xc8d8f2, 0x8e949c, .5], sun: [0xffe2c0, 1.45], dir: [84, 52, -78], expo: .9, smoke: [.8, .82, .86, .55], lueur: [.03, .04, .065], gout: [.94, 1.02, 1.16, .75] },
    },
  };
  function themes(th, TH) {
    const l = (LUMIERES[th] || {})[actuelle()] || {}; preparer(); u.gout.value.set(...(l.gout || [1, 1, 1, 1])); u.lueur.value.set(...(l.lueur || [0, 0, 0])); return actuelle() === 'ete' ? TH : { ...TH, ...l };
  }

  /* ================= ce qui vole : flocons, pétales, feuilles, pluie fine ================= */
  // Une boîte de particules suit la caméra ; le déplacement de la caméra étire les flocons et les gouttes.
  const SORTES = {
    neige: { taille: [.011, .02], chute: 1.5, vent: [1.1, .5], boites: [15, 66], trait: .018, part: .28 },
    petale: { taille: [.026, .022], chute: .55, vent: [1.5, .7], boites: [17, 52], trait: 0, part: .5 },
    feuille: { taille: [.055, .05], chute: .9, vent: [1.9, .9], boites: [20, 58], trait: 0, part: .5 },
    pluie: { taille: [.0035, .003], chute: 13, vent: [1.8, .6], boites: [16, 44], trait: .034, part: .5 },
  };
  const air = {}; // matières gardées
  function voler(ctx, sorte, n, couleurs, o = {}) {
    const S = { ...SORTES[sorte], ...o }, g = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4), K = new Float32Array(n * 3), q = Sim.rng(77 + n), c = new THREE.Color(); g.instanceCount = n;
    for (let i = 0; i < n; i++) { A.set([q(), q(), q(), q()], i * 4); c.set(couleurs[Math.floor(q() * couleurs.length)]).convertSRGBToLinear().multiplyScalar((o.clair || 1) * (.8 + .4 * q())); K.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('g', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('k', new THREE.InstancedBufferAttribute(K, 3));
    const tourne = sorte === 'petale' || sorte === 'feuille', m = air[sorte] = air[sorte] || new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...uniformes(), uT: Decor.time, uV: { value: new THREE.Vector3() }, uD1: { value: new THREE.Vector3() }, uD2: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector4() }, uTaille: { value: new THREE.Vector2() }, uOp: { value: 1 } },
      vertexShader: GLSL_ABRI + `attribute vec4 g;attribute vec3 k;uniform float uT,uOp;uniform vec3 uV,uD1,uD2;uniform vec4 uB;uniform vec2 uTaille;varying vec2 q;varying vec4 c;varying float vS;
        void main(){q=position.xy;float pres=step(g.w,uB.z),B=mix(uB.y,uB.x,pres),z=fract(g.w*37.7),ph=g.w*91.;vec3 b=vec3(B,B*.62,B),d=mix(uD2,uD1,pres);
          vec3 p=g.xyz*b+d*(.75+.5*z)*0.+d;p.xz+=vec2(sin(uT*(.7+z)+ph),cos(uT*(.6+z*.8)+ph*1.7))*${tourne ? '.55' : '.3'};
          p=mod(p-cameraPosition,b)-b*.5+cameraPosition;vec3 e=p-cameraPosition;float l=length(e);
          float r=(uTaille.x+uTaille.y*z)*mix(1.,1.7,1.-pres)+l*${sorte === 'pluie' ? '.0004' : '.00075'},a=smoothstep(${sorte === 'feuille' ? '2.4,5.' : '.9,3.2'},l)*smoothstep(B*.5,B*.36,l)*uOp;
          ${tourne ? `// vole en tournant sur elle-même
          float A1=uT*(1.6+2.4*z)+ph,A2=uT*(1.1+1.7*fract(z*7.))+ph*2.3;vec3 u=vec3(cos(A1),sin(A1)*.5,sin(A1)*.86),w=normalize(cross(u,vec3(sin(A2),cos(A2),.3)));
          vec3 v=u*q.x*r*${sorte === 'feuille' ? '1.35' : '1.15'}+w*q.y*r+cross(u,w)*(q.x*q.x-.4)*r*.45;p+=v;vS=.62+.38*abs(dot(normalize(cross(u,w)),normalize(vec3(.4,.8,.3))));c=vec4(k,a);`
          : `// étirée par la vitesse vue de la caméra
          vec3 t=uV*${S.trait.toFixed(3)};float L=min(length(t),${sorte === 'pluie' ? '1.1' : '.75'});t=length(t)>1e-4?normalize(t):vec3(0.,1.,0.);vec3 s=cross(t,normalize(e));float ls=length(s);s=ls>.05?s/ls:normalize(cross(vec3(0.,1.,0.),e));vec3 h=normalize(cross(normalize(e),s));
          p+=s*q.x*r+mix(h,t,smoothstep(.0,.05,L))*q.y*(r+L*.5);vS=r/(r+L*.5);c=vec4(k,a*mix(1.,max(.16,sqrt(vS)*.8),step(.05,L)));`}
          if(a>.004&&abri(p)>.4)a=0.;gl_Position=a>.004?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);}`,
      fragmentShader: `varying vec2 q;varying vec4 c;varying float vS;void main(){float a;vec3 k=c.rgb;
        ${sorte === 'petale' ? 'float y=q.y*.5+.5,w=.78*sqrt(max(0.,y))*sqrt(max(0.,1.-pow(max(y,0.),5.)))+.02;a=1.-smoothstep(w-.12,w,abs(q.x));a*=1.-smoothstep(.0,.1,.12-abs(q.x)-(1.-y)*1.4)*.9;k*=vS*mix(.8,1.08,y);'
        : sorte === 'feuille' ? 'float x=q.x*.5+.5,w=.95*sin(3.1416*pow(max(x,0.),.72))*(.86+.14*abs(sin(x*26.)));a=1.-smoothstep(w-.14,w,abs(q.y));k*=vS*(1.-.45*smoothstep(.1,.0,abs(q.y)));'
        : sorte === 'pluie' ? 'a=(1.-q.x*q.x)*(1.-q.y*q.y);' : 'a=1.-smoothstep(.15,1.,length(q));a*=1.3;'}
        a=min(1.,a)*c.a;if(a<.01)discard;gl_FragColor=vec4(k,a);
        #include <encodings_fragment>
      }` });
    const U = m.uniforms; U.uB.value.set(S.boites[0], S.boites[1], S.part, 0); U.uTaille.value.set(...S.taille); U.uOp.value = o.op ?? 1; U.uV.value.set(0, 0, 0);
    const f = new THREE.Mesh(g, m); f.frustumCulled = false; f.renderOrder = 7; f.userData.reflet = false; ctx.grp.add(f);
    const V = new THREE.Vector3(S.vent[0], -S.chute, S.vent[1]), av = new THREE.Vector3(), vit = new THREE.Vector3(); let pret = 0;
    ctx.tick((t, dt) => {
      g.instanceCount = Math.floor(n * [.25, .5, .8, 1][ctx.level()]); if (!(dt > 0)) return; const p = ctx.cameras()[0], raf = 1 + .5 * Math.sin(t * .37) + .25 * Math.sin(t * 1.1);
      for (const [D, B, k] of [[U.uD1.value, S.boites[0], 1], [U.uD2.value, S.boites[1], 1.15]]) { D.x = (D.x + V.x * raf * k * dt) % B; D.y = (D.y + V.y * k * dt) % (B * .62); D.z = (D.z + V.z * raf * k * dt) % B; }
      if (pret && dt < .3) { vit.copy(p).sub(av).divideScalar(dt); if (vit.lengthSq() > 14400) vit.set(0, 0, 0); } else vit.set(0, 0, 0); av.copy(p); pret = 1; vit.sub(V).negate(); U.uV.value.lerp(vit, Math.min(1, dt * 8));
    });
    return f;
  }

  /* ================= habillage : appelé par Decor en dernier, pour les quatre mondes ================= */
  const VEGETAL = new Set(['terrain', 'ciel', 'horizon', 'flore', 'plantes']), SANS = new Set(['gens', 'route', 'traces', 'feuilles', 'saison', 'ombres']);
  function* habiller(ctx) {
    const s = actuelle(), { th, grp } = ctx;
    // les matières déjà vues une autre saison reviennent à leur état d'origine en été
    grp.traverse(q => { if (!q.material) return; let r = q; while (r.parent && r.parent !== grp) r = r.parent; const part = r.userData.part || ''; for (const m of [].concat(q.material)) if (vues.has(m)) enneiger(m); else if (s !== 'ete' && !SANS.has(part) && !(m.transparent && m.opacity < .9)) enneiger(m, { ...(VEGETAL.has(part) && { vegetal: 1, seuil: .5 }), ...(th === 'canyon' && { force: .95, seuil: .66, fondu: .2, plaques: 1.1 }) }); });
    if (s === 'ete') return; if (th === 'stade' && s !== 'hiver' && typeof RouteKit !== 'undefined') enneiger(RouteKit.solHerbe(), { vegetal: 1 }); // la pelouse prend les teintes de la forêt
    { const G = Appareil.garder(ctx.R); if (G.parallele && Decor.etat.souple) { G.blanc(() => abris(ctx)); if (G.attente.size) yield G.tous(); } }
    abris(ctx);
    if (s === 'hiver') {
      if (ctx.rain) ctx.grp.children.filter(q => q.material && q.material.uniforms && q.material.uniforms.o === ctx.rain.material.uniforms.o).forEach(q => { ctx.grp.remove(q); q.geometry.dispose(); }); // la neige remplace la pluie
      const k = { stade: [2600, 1, .9], tokyo: [5200, .8, .85], touge: [4400, .62, .9], canyon: [1500, .95, .7], boue: [3400, .95, .85] }[th]; voler(ctx, 'neige', k[0], ['#ffffff', '#eaf2ff', '#dfe9ff'], { clair: k[1], op: k[2] });
    } else if (s === 'automne') voler(ctx, 'feuille', { stade: 420, tokyo: 260, touge: 480, canyon: 60, boue: 520 }[th], ['#d9731c', '#c43a18', '#e8a52a', '#a8561e', '#d8c040'], { clair: { stade: 1.25, tokyo: .5, touge: .42, canyon: 1.1, boue: 1 }[th] });
    else {
      voler(ctx, 'petale', { stade: 620, tokyo: 900, touge: 900, canyon: 160, boue: 420 }[th], th === 'canyon' ? ['#ffd23a', '#ff8ab0', '#ffffff'] : ['#ffc4da', '#ffe6ef', '#ffffff', '#ffb0cc'], { clair: { stade: 1.15, tokyo: .62, touge: .5, canyon: 1, boue: 1.05 }[th] });
      if (th === 'stade' || th === 'touge' || th === 'boue') voler(ctx, 'pluie', 2600, th !== 'touge' ? ['#ffffff', '#dcecf8'] : ['#9db8e8', '#c8d8f8'], { clair: th !== 'touge' ? 1 : .6, op: th !== 'touge' ? .42 : .5 });
    }
    if (typeof Flore !== 'undefined' && Flore.saison) Flore.saison(ctx, s);
  }

  return {
    GLSL_ABRI, GLSL_GOUT, uniformes, enneiger, habiller, themes, voler,
    NOMS, u, duJour, get choix() { return choix; }, get actuelle() { return actuelle(); }, get nom() { return NOMS[actuelle()]; },
    // renvoie vrai si la saison affichée change : il faut alors reconstruire le décor
    choisir(s) { const avant = actuelle(); choix = NOMS[s] ? s : 'auto'; try { localStorage.setItem(CLE, JSON.stringify(choix)); } catch { /* stockage indisponible */ } regler(); return actuelle() !== avant; },
  };
})();
