/* Flore en vraie 3D : arbres (tronc, branches par récursion, feuilles une à une), bambous, herbe,
   fougères, fleurs, feuilles mortes et rochers moussus.
   S.trees : arbres demandés par les autres morceaux du décor ({x, y, z, kind, s}).
   Chaque espèce a trois modèles tirés du même squelette (proche, moyen, lointain), fondus l'un dans l'autre selon la distance. */
const Flore = (() => {
  const TOUR = Math.PI * 2, { sin, cos, sqrt, min, max, abs, floor } = Math, hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot est lent et alloue à chaque appel
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const borne = (v, a = 0, b = 1) => max(a, min(b, v)), mixe = (a, b, t) => a + (b - a) * t;

  /* ================= matière ================= */
  // Attribut fl de chaque sommet : (vent en mètres, part de la teinte d'instance, translucidité, genre)
  // genre : 0 feuille, 1 écorce, 2 roche moussue, 3 lisse
  const BRUIT = `
    float hF(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
    float bF(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(mix(hF(i),hF(i+vec3(1,0,0)),f.x),mix(hF(i+vec3(0,1,0)),hF(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hF(i+vec3(0,0,1)),hF(i+vec3(1,0,1)),f.x),mix(hF(i+vec3(0,1,1)),hF(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float relief(vec3 p,float genre){return genre>1.5?bF(p*3.)*.6+bF(p*9.)*.3:abs(bF(p*vec3(11.,1.7,11.))-.5)*1.5+bF(p*vec3(26.,7.,26.))*.4;}
`;

  const VENT = `
    vec4 mvPosition=vec4(transformed,1.);
    #ifdef USE_INSTANCING
    mvPosition=instanceMatrix*mvPosition;
    #endif
    mvPosition=modelMatrix*mvPosition;
    float ph=oMonde.x*.9+oMonde.z*1.3,rafale=.65+.5*sin(uT*1.1-mvPosition.x*.09-mvPosition.z*.06),hv=transformed.y*.1;
    mvPosition.xz+=fl.x*rafale*vec2(.7+sin(uT*2.3+mvPosition.x*1.1+mvPosition.y*.9),.7*sin(uT*1.9+mvPosition.z*1.3+ph));
    mvPosition.xz+=uBalance*hv*hv*vec2(sin(uT*.9+ph),cos(uT*.7+ph));
    mvPosition=viewMatrix*mvPosition;
    gl_Position=projectionMatrix*mvPosition;
    if(vFondu.x<=0.||vFondu.y>=1.||taille<=0.)gl_Position=vec4(2.,2.,2.,1.);`;

  /* ---------- planche de rameaux ----------
     Une image dessinée ici même (aucun fichier) : huit motifs de 256 points. Un grand triangle de feuillage y prend la découpe d'un vrai rameau.
     Rouge : clair-obscur (moyenne ramenée à 128) ; vert : part de bois ; alpha : découpe. Les réductions sont calculées à la main
     pour que le feuillage garde la même densité au loin au lieu de s'effacer. */
  const MOTIF = { feuillu: 0, conifere: 1, palme: 2, aiguilles: 3, ramure: 4, fleurs: 5, sapin: 6, houppier: 7 }, COTE = 256, BORD = 7;
  let planche = null;
  function* dessiner(g, r) {
    const cadre = (m, f) => { g.save(); g.beginPath(); g.rect(m % 4 * COTE + BORD, (m >> 2) * COTE + BORD, COTE - 2 * BORD, COTE - 2 * BORD); g.clip(); g.translate(m % 4 * COTE + BORD, (m >> 2) * COTE + BORD); g.scale((COTE - 2 * BORD) / 100, (COTE - 2 * BORD) / 100); f(); g.restore(); };
    const ton = (v, bois = 0) => `rgb(${Math.round(borne(v, .08, 1) * 255)},${Math.round(bois * 255)},0)`;
    const trait = (x, y, a, b, w, v, bois) => { g.strokeStyle = ton(v, bois); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); };
    // feuille ovale : deux moitiés de clarté différente et une nervure
    const limbe = (x, y, a, L, W, v) => {
      g.save(); g.translate(x, y); g.rotate(a);
      for (const c of [1, -1]) { g.fillStyle = ton(v * (c > 0 ? 1.13 : .87)); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .25, c * W * .62, L * .7, c * W * .55, L, 0); g.closePath(); g.fill(); }
      g.strokeStyle = ton(v * 1.35); g.lineWidth = W * .07; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .9, 0); g.stroke(); g.restore();
    };
    // rameau feuillu : tige du bas (y = 0) vers le haut, feuilles sombres dessous, claires dessus
    const tige = (x, y, a, b, w) => { trait(x, y, a, b, w, .5, 1); };
    cadre(MOTIF.feuillu, () => {
      const T = [[50, 0, 50, 78], [50, 16, 20, 48], [50, 22, 80, 52], [50, 42, 26, 76], [50, 46, 76, 78]]; for (const t of T) tige(...t, 1.3);
      for (let c = 0; c < 2; c++) for (const [x, y, a, b] of T) { const L = Math.sqrt((a - x) ** 2 + (b - y) ** 2), d = Math.atan2(b - y, a - x), n = Math.round(L / 8.5); for (let i = 1; i <= n; i++) { const t = i / n, k = i % 2 ? 1 : -1; limbe(x + (a - x) * t, y + (b - y) * t, d + (i === n ? 0 : k * (.75 + r() * .5)) + (r() - .5) * .5, 17 + r() * 6, 11 + r() * 3, (c ? .62 : .36) + r() * .22); } }
    });
    const aiguillee = (x, y, a, b, l, pas, v) => { const L = Math.sqrt((a - x) ** 2 + (b - y) ** 2), ux = (a - x) / L, uy = (b - y) / L; for (let t = 0; t < L; t += pas) for (const c of [1, -1]) { const q = l * (1 - .45 * t / L) * (.75 + r() * .45), e = .55 + r() * .25, px = x + ux * t, py = y + uy * t; trait(px, py, px + (ux * e - uy * c * .8) * q, py + (uy * e + ux * c * .8) * q, 1.15, v * (.72 + r() * .6)); } trait(x, y, a, b, 1.1, .45, .8); };
    cadre(MOTIF.conifere, () => { // branche de conifère : axe, brindilles en arêtes, toutes garnies d'aiguilles
      // brindilles espacées et inégales : le jour passe entre elles et le bord reste déchiqueté
      for (let i = 0; i < 7; i++) for (const k of [1, -1]) { const y = 6 + i * 11.6 + r() * 5, l = 46 * (1 - i / 9) * (.62 + r() * .5); aiguillee(50, y, 50 + k * l, y + l * (.55 + r() * .4), 5.6, 1.9, .42 + r() * .28); }
      aiguillee(50, 2, 50, 95, 6, 1.8, .66);
    });
    yield; cadre(MOTIF.palme, () => { // rameau d'érable : feuilles à cinq lobes
      for (const t of [[50, 0, 50, 70], [50, 20, 22, 48], [50, 26, 78, 54]]) tige(...t, 1.2);
      const palme = (x, y, a, R, v) => { for (let i = 0; i < 5; i++) { const t = a + (i - 2) * .72; limbe(x, y, t, R * (1 - .13 * abs(i - 2)), R * .34, v * (.9 + .1 * (i % 2))); } };
      for (let i = 0; i < 26; i++) palme(12 + r() * 76, 12 + r() * 72, Math.PI / 2 + (r() - .5) * 2.2, 14 + r() * 5, (i < 13 ? .36 : .6) + r() * .22);
    });
    yield; cadre(MOTIF.aiguilles, () => { // bouquets d'aiguilles de pin
      for (const [x, y] of [[50, 30], [24, 48], [76, 46], [38, 66], [64, 68], [50, 50]]) { trait(50, 0, x, y, 1.6, .5, 1); for (let i = 0; i < 54; i++) { const a = Math.PI / 2 + (r() - .5) * 4.4, l = 17 + r() * 11; trait(x, y, x + cos(a) * l, y + sin(a) * l, 1, .3 + r() * .55); } }
    });
    yield; cadre(MOTIF.ramure, () => { // brindilles d'hiver
      const p = (x, y, a, l, w, n) => { const X = x + cos(a) * l, Y = y + sin(a) * l; trait(x, y, X, Y, w, .4 + r() * .35, .0); if (n) for (let i = 0; i < 3; i++) p(mixe(x, X, .45 + i * .27), mixe(y, Y, .45 + i * .27), a + (i % 2 ? 1 : -1) * (.35 + r() * .45), l * (.6 + r() * .15), max(.9, w * .62), n - 1); }; p(50, 0, Math.PI / 2, 32, 3.2, 4);
    });
    yield; cadre(MOTIF.fleurs, () => { // branche en fleurs
      for (const t of [[50, 0, 50, 76], [50, 18, 20, 50], [50, 26, 80, 58]]) tige(...t, 1.5);
      for (let i = 0; i < 74; i++) { const x = 9 + r() * 82, y = 9 + r() * 80, R = 6.2 + r() * 2.6, v = (i < 34 ? .4 : .62) + r() * .2, a = r() * 6; if ((x - 50) ** 2 + (y - 48) ** 2 > 1850) continue; for (let k = 0; k < 5; k++) { g.fillStyle = ton(v * (.93 + r() * .14)); g.beginPath(); g.ellipse(x + cos(a + k * 1.2566) * R * .55, y + sin(a + k * 1.2566) * R * .55, R * .5, R * .42, a + k * 1.2566, 0, 7); g.fill(); } g.fillStyle = ton(v * .55); g.beginPath(); g.arc(x, y, R * .18, 0, 7); g.fill(); }
    });
    yield; cadre(MOTIF.sapin, () => { // sapin entier, pour les versants éloignés : étages inégaux, le ciel passe entre les branches
      trait(50, 0, 50, 92, 2.4, .3, 1); for (let i = 0; i < 11; i++) { const t = i / 10, y = 15 + 77 * t; for (const c of [1, -1]) { const R = (42 * (1 - t) ** .95 + 4) * (.62 + r() * .5), y0 = y + (r() - .5) * 3, y1 = y0 - 4 - R * (.2 + r() * .16), n = 3 + Math.round(R / 4); for (let k = 0; k < n; k++) { const u = (k + .5) / n, x = 50 + c * R * u, yy = mixe(y0, y1, u ** .8); trait(x, yy, x + c * 2.2, yy - (2 + 2.5 * (1 - u)) * (.5 + r()), 1.8, .2 + .26 * r() + .2 * u); } trait(50, y0, 50 + c * R, y1, 1.7, .55 + .25 * r()); } }
      trait(50, 88, 50, 99, 1.3, .6);
    });
    yield; cadre(MOTIF.houppier, () => { // feuillu entier : masses de feuillage séparées, chacune claire dessus et sombre dessous
      trait(50, 0, 50, 48, 3.6, .4, 1); for (const [a, b] of [[24, 50], [76, 52], [36, 66], [64, 68], [50, 80]]) trait(50, 26 + r() * 8, a, b, 1.8, .4, 1);
      const B = [[50, 50, 13], [20, 47, 13], [80, 49, 13], [35, 60, 14], [66, 62, 14], [15, 62, 9], [86, 64, 9], [28, 75, 13], [73, 76, 13], [50, 74, 15], [41, 88, 10], [60, 89, 10]];
      for (const [x, y, R] of B) { for (let i = 0; i < 74; i++) { const a = r() * 6.283, d = R * r() ** .42 * (.8 + r() * .42), py = y + sin(a) * d * .8, h = borne((py - y) / R * .5 + .5); limbe(x + cos(a) * d, py, r() * 6.283, 4 + r() * 2.4, 3, .13 + .58 * h ** 1.3 + r() * .15); } }
    });
  }
  function* batir() { // rend la main entre deux motifs et deux réductions
    if (planche) return planche; const W = COTE * 4, H = COTE * 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); yield* dessiner(g, Sim.rng(77)); yield; const src = g.getImageData(0, 0, W, H).data;
    // couleurs prémultipliées pour les réductions, avec la moyenne de chaque motif ramenée à 1
    let w = W, h = H, A = new Float32Array(W * H * 4); const vise = []; for (let m = 0; m < 8; m++) { yield; let s = 0, n = 0, plein = 0; for (let y = 0; y < COTE; y++) for (let x = 0; x < COTE; x++) { const o = (((m >> 2) * COTE + y) * W + m % 4 * COTE + x) * 4, a = src[o + 3]; s += src[o] * a; n += a; if (a > 127) plein++; } const k = 127 / (s / n); vise.push(plein / COTE / COTE); for (let y = 0; y < COTE; y++) for (let x = 0; x < COTE; x++) { const o = (((m >> 2) * COTE + y) * W + m % 4 * COTE + x) * 4, a = src[o + 3] / 255; A[o] = min(255, src[o] * k) * a; A[o + 1] = src[o + 1] * a; A[o + 3] = a; } }
    const mips = []; for (;;) {
      const D = new Uint8Array(w * h * 4), cote = w / 4; for (let m = 0; m < 8 && cote >= 1; m++) { if (cote > 32) yield; // seuil de découpe corrigé pour garder la même part de plein
        const x0 = m % 4 * cote, y0 = (m >> 2) * cote; let a0 = 0, b0 = 1; if (mips.length && cote >= 4) for (let e = 0; e < 9; e++) { const s = (a0 + b0) / 2; let n = 0; for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) if (A[((y0 + y) * w + x0 + x) * 4 + 3] > s) n++; if (n / cote / cote > vise[m]) a0 = s; else b0 = s; } const k = mips.length ? cote >= 4 ? .5 / max(.05, (a0 + b0) / 2) : .5 / max(.05, vise[m]) * .95 : 1;
        for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) { const o = ((y0 + y) * w + x0 + x) * 4, a = A[o + 3], i = a > .004 ? 1 / a : 0; D[o] = i ? A[o] * i : 127; D[o + 1] = i ? A[o + 1] * i : 0; D[o + 2] = 0; D[o + 3] = borne(a * k) * 255; }
      }
      mips.push({ data: D, width: w, height: h }); if (w === 4) break; const W2 = w >> 1, H2 = h >> 1, B = new Float32Array(W2 * H2 * 4); for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) for (let j = 0; j < 4; j++) { const o = (y * 2 * w + x * 2) * 4 + j; B[(y * W2 + x) * 4 + j] = (A[o] + A[o + 4] + A[o + w * 4] + A[o + w * 4 + 4]) / 4; } A = B; w = W2; h = H2;
    }
    for (const [a, b] of [[2, 1], [1, 1]]) mips.push({ data: new Uint8Array(a * b * 4).fill(140), width: a, height: b });
    const t = new THREE.DataTexture(mips[0].data, W, H, THREE.RGBAFormat); t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; t.name = 'rameaux'; return planche = t;
  }
  const rameaux = () => planche || Decor.fini(batir());
  // Planche dessinée par tranches avant le reste. Le nom compte : world.js tire le hasard de chaque morceau d'après son rang, et « feuilles » ne prend pas de rang ; un autre nom déplacerait tout le décor.
  for (const th in Decor.parts) Decor.part(th, 'feuilles', -50, function* () { if (!planche) for (const _ of batir()) if (Decor.souffle()) yield; });

  const matieres = {};
  // nom : une matière par modèle, car chacune a ses distances de fondu. o : { balance, rayon, trans }
  function matiere(nom, o = {}) {
    if (matieres[nom]) return Saison.enneiger(matieres[nom]);
    const u = { uFondu: { value: new THREE.Vector4(-2, -1, 1e6, 2e6) }, uRayon: { value: o.rayon || 0 }, uBalance: { value: o.balance || 0 }, uTrans: { value: o.trans ?? 1 }, uT: Decor.time, uRam: { value: rameaux() } };
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: o.rough ?? .82, metalness: 0, envMapIntensity: .35 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = 'attribute vec2 cu;varying vec2 vCu;attribute vec4 fl;uniform float uT,uRayon,uBalance;uniform vec4 uFondu;varying vec4 vFl;varying vec3 vLoc;varying vec2 vFondu;\n' + s.vertexShader
        .replace('#include <color_vertex>', 'vFl=fl;vCu=cu;vColor=color;\n#ifdef USE_INSTANCING_COLOR\nvColor*=mix(vec3(1.),instanceColor,fl.y);\n#endif')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 oMonde=vec3(0.);float taille=1.;vLoc=position;
          #ifdef USE_INSTANCING
          oMonde=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
          #endif
          float dCam=distance(oMonde,cameraPosition);
          vFondu=vec2(smoothstep(uFondu.x,uFondu.y,dCam),smoothstep(uFondu.z,uFondu.w,dCam));
          if(uRayon>0.){float q=uRayon*(.4+.5*fract(sin(dot(oMonde.xz,vec2(12.98,78.23)))*4375.5));taille=1.-smoothstep(q,q+uRayon*.1,dCam);transformed*=taille;}`)
        .replace('#include <project_vertex>', VENT);
      s.fragmentShader = 'uniform sampler2D uRam;varying vec2 vCu;varying vec4 vFl;varying vec3 vLoc;varying vec2 vFondu;uniform float uTrans;\n' + BRUIT + s.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float tramage=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(vFondu.x<=tramage||vFondu.y>tramage||length(vViewPosition)<1.6+2.6*tramage)discard; // tout contre la caméra, le feuillage s'efface
          vec4 rameau=texture2D(uRam,vCu);if(vCu.x<=0.)rameau=vec4(.5,0.,0.,1.);if(rameau.a<.5)discard;`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=rameau.r*2.;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.042,.028),rameau.g*.8);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif(vFl.w<.5)normal=normalize(vNormal);')
        .replace('#include <normal_fragment_maps>', `
          if(vFl.w>.5&&vFl.w<2.5){
            float hr=relief(vLoc,vFl.w),pres=1.-smoothstep(12.,45.,length(vViewPosition));
            vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),ra=cross(py,normal),rb=cross(normal,px);float dt=dot(px,ra);
            vec3 pente=sign(dt)*(dFdx(hr)*ra+dFdy(hr)*rb);
            normal=normalize((abs(dt)+1e-12)*normal-pente*.05*pres);
            diffuseColor.rgb*=mix(.92,.45+hr*1.1,.35+.65*pres);
            if(vFl.w>1.5){float haut=inverseTransformDirection(normal,viewMatrix).y,mousse=smoothstep(.3,.75,haut+(bF(vLoc*2.3)-.5)*1.1);
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.1,.018)*(.6+bF(vLoc*24.)*.9),mousse*.9);}
          }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { // lumière qui traverse le feuillage
            vec3 vers=directionalLights[0].direction;float face=pow(max(0.,dot(-geometry.viewDir,vers)),3.),enveloppe=max(0.,.5-.5*dot(geometry.normal,vers));
            reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.05,1.1,.6)*directionalLights[0].color*vFl.z*uTrans*(.2*enveloppe+.5*face);
          }
          #endif`);
    };
    m.customProgramCacheKey = () => 'flore'; m.userData.u = u;
    // les arbres gardent la neige sur tout le dessus ; l'herbe et les fleurs prennent aussi les teintes de saison
    return matieres[nom] = Saison.enneiger(m, o.tapis ? { vegetal: 1, seuil: .56 } : { seuil: .27, fondu: .3, relief: '.5' });
  }

  /* ================= moule : écrit des triangles indexés ================= */
  function moule() {
    const P = [], N = [], C = [], F = [], I = [], U = []; let n = 0, coupe = false;
    function sommet(x, y, z, a, b, c, col, k, f, uv) { // uv : place dans la planche de rameaux
      P.push(x, y, z); N.push(a, b, c); C.push(col.r * k, col.g * k, col.b * k); F.push(f[0], f[1], f[2], f[3]); if (uv) { U.push(uv[0], uv[1]); coupe = true; } else U.push(0, 0); return n++;
    }
    // Repère d'une feuille : axe (ax), travers (sx), dessus (ux)
    const rep = new Float64Array(6);
    function repere(ax, ay, az, hx, hy, hz) {
      let sx = ay * hz - az * hy, sy = az * hx - ax * hz, sz = ax * hy - ay * hx, l = hypot(sx, sy, sz);
      if (l < 1e-3) { sx = az; sy = 0; sz = -ax; l = hypot(sx, sz) || 1; }
      sx /= l; sy /= l; sz /= l; rep[0] = sx; rep[1] = sy; rep[2] = sz; rep[3] = sy * az - sz * ay; rep[4] = sz * ax - sx * az; rep[5] = sx * ay - sy * ax;
    }
    /* Feuille pliée le long de sa nervure (2 triangles). p base, a axe unitaire, h côté du dessus, g normale gonflée du feuillage */
    function feuille(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, W, col, k, f, pli = .28, creux = .16) {
      repere(ax, ay, az, hx, hy, hz); const [sx, sy, sz, ux, uy, uz] = rep, q = (ux * gx + uy * gy + uz * gz) < 0 ? -.3 : .3, w = W * .5, e = W * pli, m = L * .42;
      const nx = gx + ux * q, ny = gy + uy * q, nz = gz + uz * q, t = .28;
      const a = sommet(px, py, pz, nx, ny, nz, col, k * .82, f), b = sommet(px + ax * L - ux * L * creux, py + ay * L - uy * L * creux, pz + az * L - uz * L * creux, nx, ny, nz, col, k * 1.12, f);
      const c = sommet(px + ax * m + sx * w + ux * e, py + ay * m + sy * w + uy * e, pz + az * m + sz * w + uz * e, nx - sx * t, ny - sy * t, nz - sz * t, col, k, f);
      const d = sommet(px + ax * m - sx * w + ux * e, py + ay * m - sy * w + uy * e, pz + az * m - sz * w + uz * e, nx + sx * t, ny + sy * t, nz + sz * t, col, k, f);
      I.push(a, c, b, a, b, d);
    }
    /* Rameau découpé : un carré gauchi (2 triangles) qui porte un motif de la planche. Mêmes réglages que feuille(). */
    function rameau(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, W, col, k, f, motif, miroir) {
      repere(ax, ay, az, hx, hy, hz); const [sx, sy, sz, ux, uy, uz] = rep, q = (ux * gx + uy * gy + uz * gz) < 0 ? -.3 : .3, w = W * .5, nx = gx + ux * q, ny = gy + uy * q, nz = gz + uz * q, u0 = motif % 4 / 4 + BORD / COTE / 4, v0 = (motif >> 2) / 2 + BORD / COTE / 2, lu = .25 - BORD / COTE / 2, lv = .5 - BORD / COTE, s = [];
      for (const [e, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const h = L * (t ? e * .1 - .12 : -e * .06); s.push(sommet(px + ax * L * t + sx * w * e + ux * h, py + ay * L * t + sy * w * e + uy * h, pz + az * L * t + sz * w * e + uz * h, nx + sx * e * .3, ny + sy * e * .3, nz + sz * e * .3, col, k * (.88 + t * .2), f, [u0 + lu * ((miroir ? -e : e) * .5 + .5), v0 + lv * t])); }
      I.push(s[0], s[1], s[2], s[0], s[2], s[3]);
    }
    // Feuille en éventail : érable (5 lobes sur 230°) ou fleur (5 pétales sur 360°)
    function eventail(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, lobes, ouvert, large, col, k, f) {
      repere(ax, ay, az, hx, hy, hz); const [sx, sy, sz, ux, uy, uz] = rep, q = (ux * gx + uy * gy + uz * gz) < 0 ? -.3 : .3, nx = gx + ux * q, ny = gy + uy * q, nz = gz + uz * q, o = sommet(px, py, pz, nx, ny, nz, col, k * .75, f);
      for (let i = 0; i < lobes; i++) {
        const t = ouvert > 6 ? i / lobes * ouvert : (i / (lobes - 1) - .5) * ouvert, l = L * (ouvert > 6 ? 1 : 1 - .42 * abs(i / (lobes - 1) - .5) * 2), c = cos(t), s = sin(t), v = [];
        for (const [u, w, e] of [[.55, large, .1], [1, 0, -.06], [.55, -large, .1]]) { const A = l * (u * c - w * s), B = l * (u * s + w * c), E = l * e; v.push(sommet(px + ax * A + sx * B + ux * E, py + ay * A + sy * B + uy * E, pz + az * A + sz * B + uz * E, nx, ny, nz, col, k * (w ? .95 : 1.15), f)); }
        I.push(o, v[0], v[1], o, v[1], v[2]);
      }
    }
    /* Tube le long de points [x, y, z], rayon et forme par anneau : écorce, cannes, tiges */
    function tube(pts, ray, cotes, col, f, o = {}) {
      let ux = 1, uy = 0, uz = 0, avant = null; const nb = pts.length;
      for (let i = 0; i < nb; i++) {
        const a = pts[max(0, i - 1)], b = pts[min(nb - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2], l = hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        let d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; l = hypot(ux, uy, uz);
        if (l < .05) { ux = tz; uy = 0; uz = -tx; l = hypot(ux, uz) || 1; } ux /= l; uy /= l; uz /= l;
        const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, base = n, p = pts[i];
        for (let j = 0; j < cotes; j++) {
          const t = j / cotes * TOUR, c = cos(t), s = sin(t), g = o.forme ? o.forme(t, i, p) : 1, R = ray[i] * g, nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
          sommet(p[0] + nx * R, p[1] + ny * R, p[2] + nz * R, nx, ny, nz, o.teinte ? o.teinte(p, i) : col, o.forme ? borne(.55 + (g - .85) * 1.3, .5, 1.15) : o.ombre ? o.ombre(i) : .9, f);
        }
        if (avant !== null) for (let j = 0; j < cotes; j++) { const k = (j + 1) % cotes; I.push(avant + j, avant + k, base + j, avant + k, base + k, base + j); }
        avant = base;
      }
    }
    const tri = (a, b, c) => I.push(a, b, c);
    function finir() {
      const g = new THREE.BufferGeometry(), A = (nom, t, k) => g.setAttribute(nom, new THREE.Float32BufferAttribute(t, k));
      A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('fl', F, 4); if (coupe) A('cu', U, 2); g.setIndex(I); g.normalizeNormals(); return g;
    }
    return { sommet, feuille, rameau, eventail, tube, tri, finir };
  }

  /* ================= squelettes ================= */
  // Courbe de p (direction d) vers q, avec un peu de sinuosité
  function branche(r, p, d, q, nb, sinue = .06) {
    const L = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), c = [p[0] + d[0] * L * .5, p[1] + d[1] * L * .5, p[2] + d[2] * L * .5], pts = [];
    for (let i = 0; i <= nb; i++) { const t = i / nb, a = (1 - t) ** 2, b = 2 * t * (1 - t), e = t * t, s = (i && i < nb ? sinue * L : 0); pts.push([0, 1, 2].map(k => p[k] * a + c[k] * b + q[k] * e + (r() - .5) * s)); }
    return pts;
  }
  const point = (pts, t) => { const f = borne(t) * (pts.length - 1), i = min(pts.length - 2, floor(f)), u = f - i; return [0, 1, 2].map(k => mixe(pts[i][k], pts[i + 1][k], u)); };
  const sens = (pts, t) => { const i = min(pts.length - 2, floor(borne(t) * (pts.length - 1))), a = pts[i], b = pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [0, 1, 2].map(k => (b[k] - a[k]) / l); };
  const effile = (a, b, n, p = 1) => Array.from({ length: n + 1 }, (_, i) => mixe(a, b, (i / n) ** p));

  /* Feuillu : le tronc se divise vers des masses de feuillage (boules [x, y, z, rayon, aplatissement]), chaque
     branche se redivise vers les bords de sa boule, puis en brindilles qui portent les ancres des feuilles. */
  function feuillu(r, o) {
    const tubes = [], ancres = [], tronc = o.tronc, H = tronc[tronc.length - 1][1]; tubes.push({ pts: tronc, ray: o.rayons, niv: 0 });
    let haut = 0, bas = 1e9; for (const b of o.boules) { haut = max(haut, b[1] + b[3] * b[4]); bas = min(bas, b[1] - b[3] * b[4]); }
    const cx = o.boules.reduce((s, b) => s + b[0], 0) / o.boules.length, cz = o.boules.reduce((s, b) => s + b[2], 0) / o.boules.length, cy = mixe(bas, haut, .35);
    const pousse = (p, d, q, ray, niv, B) => { // récursion : niveau 1 = charpentière, 2 = rameau, 3 = brindille
      const pts = branche(r, p, d, q, [0, 6, 4, 2][niv], [0, .1, .13, .1][niv]); tubes.push({ pts, ray: effile(ray, ray * [0, .35, .4, .3][niv], pts.length - 1, .8), niv });
      if (niv === 3) return;
      const fils = niv === 1 ? o.rameaux : o.brindilles;
      for (let i = 0; i < fils; i++) {
        const t = niv === 1 ? .5 + .5 * (i + .6) / fils : .25 + .75 * (i + 1) / fils, s = point(pts, t), e = sens(pts, t), a = (i * 2.4 + r() * .8), k = niv === 1 ? .62 : 1;
        let u, but; if (niv === 1) { const y = 1 - 1.7 * (i + .5) / fils, w = sqrt(max(0, 1 - y * y)); u = [cos(a) * w, y, sin(a) * w]; but = [B[0] + u[0] * B[3] * k, B[1] + u[1] * B[3] * B[4] * k, B[2] + u[2] * B[3] * k]; }
        else { const w = B[3] * .5; but = [q[0] + (r() - .5) * w * 1.7, q[1] + (r() - .4) * w * 1.5 * B[4], q[2] + (r() - .5) * w * 1.7]; }
        const l = hypot(but[0] - s[0], but[1] - s[1], but[2] - s[2]) || 1, v = [0, 1, 2].map(j => e[j] * .5 + (but[j] - s[j]) / l * .5); pousse(s, v, but, ray * (niv === 1 ? .42 : .4), niv + 1, B);
      }
    };
    o.boules.forEach((B, i) => {
      const y = borne(B[1] - B[3] * (o.montee ?? 1.1) - r() * .4, H * (o.depart ?? .45), H * .97), t = tronc.findIndex(p => p[1] >= y), j = max(1, t), u = borne((y - tronc[j - 1][1]) / (tronc[j][1] - tronc[j - 1][1] || 1));
      const p = [0, 1, 2].map(k => mixe(tronc[j - 1][k], tronc[j][k], u)), dx = B[0] - p[0], dz = B[2] - p[2], l = hypot(dx, dz) || 1, pente = o.pente ?? .8;
      pousse(p, [dx / l * .75, pente, dz / l * .75], B, o.grosseur * (B[3] / 1.7) * (i ? 1 : 1.2), 1, B);
      // Ancres : réparties sur l'écorce de la boule (spirale de Fibonacci), un peu à l'intérieur
      const nb = Math.round(o.ancres * B[3] * B[3] / 2.9);
      for (let k = 0; k < nb; k++) {
        const v = 1 - 2 * (k + .5) / nb, w = sqrt(1 - v * v), a = k * 2.39996 + i, R = B[3] * (.62 + .42 * sqrt(r())), nx = cos(a) * w, nz = sin(a) * w, x = B[0] + nx * R, z = B[2] + nz * R, yy = B[1] + v * R * B[4];
        if (v < (o.dessous ?? -.75)) continue;
        if (o.boules.some(Q => Q !== B && hypot(Q[0] - x, (Q[1] - yy) / Q[4], Q[2] - z) < Q[3] * .6)) continue;
        // normale gonflée : celle de la boule, mêlée à celle de tout l'arbre
        let ex = x - cx, ey = (yy - cy) * 1.1, ez = z - cz; const e = hypot(ex, ey, ez) || 1, g = [nx * .6 + ex / e * .5, v * .6 / B[4] ** .3 + ey / e * .5 + .12, nz * .6 + ez / e * .5];
        const clair = borne(.3 + .32 * (v * .5 + .5) + .28 * (yy - bas) / (haut - bas) + .3 * (R / B[3] - .62) + (e / (haut - bas) - .3) * .25);
        ancres.push({ p: [x, yy, z], g, d: [nx, v * .6, nz], clair, r: B[3] * .32, ap: B[4] });
      }
    });
    return { tubes, ancres };
  }

  // Tronc sinueux : n anneaux, de y = -1 (sous terre) à H
  function tronc(r, H, n, penche = .3, r0 = .3, r1 = .1, phase = 0) {
    const pts = [], ray = []; for (let i = 0; i <= n; i++) { const t = i / n, y = i === 0 ? -1 : H * ((i - 1) / (n - 1)) ** 2, k = max(0, y / H); pts.push([sin(k * 4 + phase) * penche * k + (r() - .5) * penche * .15 * k, y, (cos(k * 3.3 + phase) - cos(phase)) * penche * .7]); ray.push(mixe(r0, r1, k ** .8)); }
    return { tronc: pts, rayons: ray };
  }
  // Pied à racines : le tronc s'évase en contreforts
  const racines = (nb, force, ph = 0) => (t, i, p) => { const y = max(0, p[1]), e = Math.exp(-y * 3) * 1.25; return 1 + e * force * (.35 + .65 * max(0, cos(t * nb + ph)) ** 1.6) + .05 * sin(t * 7 + y * .8 + ph) + .035 * sin(t * 13 - y * 1.7); };

  const boulesDe = (r, n, f) => Array.from({ length: n }, (_, i) => f(i, i / n, r));
  const ESPECES = {
    chene(r, v = 0) {
      const B = [[.1, 7.3, 0, 1.9, .85]];
      B.push(...boulesDe(r, 6, i => { const a = i / 6 * TOUR + r() * .5 + v; return [cos(a) * (2.6 + r() * .5), 4.1 + r() * 1.1, sin(a) * (2.6 + r() * .5), 1.6 + r() * .4, .85]; }));
      B.push(...boulesDe(r, 5, i => { const a = i / 5 * TOUR + .6 + r() * .4 + v; return [cos(a) * 1.75, 6.3 + r() * .7, sin(a) * 1.75, 1.5 + r() * .3, .82]; }));
      return feuillu(r, { ...tronc(r, 5.6, 16, .22, .42, .17, v), boules: B, grosseur: .16, rameaux: 7, brindilles: 3, ancres: 34, depart: .34 });
    },
    peuplier(r) {
      const B = boulesDe(r, 13, (i, t) => { const a = i * 2.4, y = 2.7 + t * 11.6, R = 1.35 * sin(Math.PI * (.22 + t * .72)) ** .7 + .12, e = .5 * (1 - t); return [cos(a) * e, y, sin(a) * e, R, 1.25]; });
      return feuillu(r, { ...tronc(r, 13.4, 18, .1, .33, .04), boules: B, grosseur: .07, rameaux: 5, brindilles: 3, ancres: 46, montee: 1.7, depart: .08, pente: 1.6, dessous: -.6 });
    },
    erable(r) {
      const B = [[0, 4.9, .1, 1.35, .6]];
      B.push(...boulesDe(r, 6, i => { const a = i / 6 * TOUR + r() * .5; return [cos(a) * (2 + r() * .5), 2.7 + r() * 1.1, sin(a) * (2 + r() * .5), 1.15 + r() * .35, .62]; }));
      B.push(...boulesDe(r, 4, i => { const a = i / 4 * TOUR + .7; return [cos(a) * 1.25, 4.1 + r() * .4, sin(a) * 1.25, 1.2 + r() * .2, .55]; }));
      return feuillu(r, { ...tronc(r, 3.4, 14, .4, .21, .1, 1), boules: B, grosseur: .1, rameaux: 6, brindilles: 3, ancres: 44, depart: .22, pente: .7 });
    },
    sakura(r) {
      const B = [[.1, 5.1, 0, 1.5, .7]];
      B.push(...boulesDe(r, 7, i => { const a = i / 7 * TOUR + r() * .4; return [cos(a) * (2.7 + r() * .5), 3.5 + r() * .7, sin(a) * (2.7 + r() * .5), 1.3 + r() * .3, .62]; }));
      B.push(...boulesDe(r, 4, i => { const a = i / 4 * TOUR + .4; return [cos(a) * 1.5, 4.6 + r() * .5, sin(a) * 1.5, 1.35 + r() * .2, .68]; }));
      return feuillu(r, { ...tronc(r, 3.2, 14, .35, .3, .16, 2), boules: B, grosseur: .13, rameaux: 6, brindilles: 3, ancres: 42, depart: .4, pente: .75 });
    },
    hetre(r) { // hêtre de futaie : long fût moussu, couronne haute et large (monde de la boue)
      const B = [[0, 13.6, 0, 2.1, .8]];
      B.push(...boulesDe(r, 7, i => { const a = i / 7 * TOUR + r() * .5; return [cos(a) * (3.1 + r() * .7), 8.4 + r() * 1.7, sin(a) * (3.1 + r() * .7), 1.9 + r() * .4, .66]; }));
      B.push(...boulesDe(r, 5, i => { const a = i / 5 * TOUR + .6; return [cos(a) * 2, 11.4 + r() * .8, sin(a) * 2, 1.9 + r() * .3, .75]; }));
      B.push([2.3, 5.6, .8, 1.05, .5], [-1.7, 6.3, -1.5, 1, .5]);
      return feuillu(r, { ...tronc(r, 11.8, 20, .4, .44, .15, 1.7), boules: B, grosseur: .15, rameaux: 6, brindilles: 3, ancres: 26, depart: .36, pente: .95 });
    },
    pin(r) { // pin japonais : tronc tordu, plateaux d'aiguilles
      const T = tronc(r, 7.6, 18, .75, .27, .08, 1.2), haut = T.tronc[18], B = [[haut[0], 8, haut[2], 1.25, .36], [haut[0] + .9, 7.4, haut[2] - .5, 1, .32]];
      B.push(...boulesDe(r, 9, (i, t) => { const a = i * 2.4 + r() * .5, d = mixe(2.7, 1.3, t) + r() * .4, y = mixe(3.3, 6.9, t) + r() * .3; return [cos(a) * d, y, sin(a) * d, mixe(1.35, 1, t) + r() * .15, .33]; }));
      return feuillu(r, { ...T, boules: B, grosseur: .1, rameaux: 6, brindilles: 3, ancres: 52, montee: .1, depart: .3, pente: .25, dessous: -.35 });
    },
    buisson(r) {
      const B = [[0, .75, 0, .75, .85], ...boulesDe(r, 5, i => { const a = i / 5 * TOUR; return [cos(a) * .62, .5 + r() * .2, sin(a) * .62, .5 + r() * .16, .85]; })];
      return feuillu(r, { tronc: [[0, -.3, 0], [0, .15, 0], [0, .4, 0]], rayons: [.09, .07, .05], boules: B, grosseur: .06, rameaux: 5, brindilles: 2, ancres: 150, depart: .2, dessous: -.6 });
    },
    boule(r) { // petit arbre taillé des bacs
      return feuillu(r, { tronc: [[0, .5, 0], [.02, .9, .01], [-.02, 1.3, 0], [0, 1.65, 0]], rayons: [.05, .042, .038, .034], boules: [[0, 2.05, 0, .68, 1], [.1, 1.75, .1, .5, .9], [-.12, 2.35, -.05, .45, 1]], grosseur: .06, rameaux: 7, brindilles: 2, ancres: 170, depart: .5 });
    },
    cedre(r, v = 0) { // sugi : fût droit, branches étagées qui retombent
      const H = 15, tubes = [], ancres = [], T = tronc(r, H, 18, .1, .36, .03, v), nb = 92; tubes.push({ pts: T.tronc, ray: T.rayons, niv: 0 });
      for (let i = 0; i < nb; i++) {
        const t = (i + r() * .7) / nb, y = 2.6 + (H - 2.7) * t ** .93, a = i * 2.39996 + r() * .5 + v, L = (2.55 * (1 - t) ** .72 + .22) * (.78 + r() * .4) * (t < .06 ? .7 : 1), c = cos(a), s = sin(a), cx = T.tronc[12][0] * t, cz = T.tronc[12][2] * t;
        const pts = []; for (let k = 0; k <= 5; k++) { const u = k / 5; pts.push([cx + c * L * u, y + L * (.16 * u - .62 * u * u + .24 * u ** 4) + (r() - .5) * .04, cz + s * L * u]); } tubes.push({ pts, ray: effile(.05 * (1 - t) + .015, .008, 5), niv: L > 1 ? 2 : 3 });
        const m = Math.round(3 + L * 5.2); for (let k = 0; k < m; k++) {
          const u = .3 + .72 * (k + r() * .5) / m, cote = (k % 2 ? 1 : -1) * (.12 + r() * .3) * L * .42 * (1.15 - u) * 1.6, p = point(pts, u), x = p[0] - s * cote, z = p[2] + c * cote;
          ancres.push({ p: [x, p[1] - abs(cote) * .25, z], g: [c * .85 - s * cote * .5, .42 + t * .25, s * .85 + c * cote * .5], d: [c * .8 - s * Math.sign(cote) * .5, -.12 + u * .1, s * .8 + c * Math.sign(cote) * .5], clair: borne(.02 + .72 * u ** 1.6 + .2 * t), r: .2 + L * .06, ap: .55 });
        }
      }
      for (let k = 0; k < 12; k++) ancres.push({ p: [0, H - .5 + k * .07, 0], g: [sin(k) * .6, .8, cos(k) * .6], d: [sin(k) * .3, 1, cos(k) * .3], clair: .85, r: .1, ap: 1 });
      return { tubes, ancres };
    },
  };

  /* Habillage d'un squelette : tubes selon le niveau de détail, puis les feuilles.
     f : { type, L, W, n, etale } ; pal : { ecorce, haute, sombre, clair, jeune, terne } */
  function habiller(sq, r, pal, f, niveau) {
    const m = moule(), cotes = (f.nus ? [[16, 9, 5, 4], [8, 6, 4, 3], [5, 4, 3, 0], [3, 3, 0, 0]] : [[16, 9, 5, 3], [8, 5, 3, 0], [5, 3, 0, 0], [3, 0, 0, 0]])[niveau], EC = [.0, 0, 0, 1], pied = racines(pal.racines || 5, pal.pied ?? 1.1), ec = lin(pal.ecorce), eh = lin(pal.haute || pal.ecorce), mx = new THREE.Color(), H = sq.tubes[0].pts[sq.tubes[0].pts.length - 1][1];
    for (const t of sq.tubes) { const c = cotes[t.niv]; if (!c || f.nu) continue;
      let pts = t.pts, ray = t.ray; const pas = niveau > 1 ? 3 : niveau && t.niv > 1 ? 2 : 1; if (pas > 1 && pts.length > 4) { const g = pts.map((_, i) => i).filter(i => i % pas === 0 || i === pts.length - 1); ray = g.map(i => ray[i]); pts = g.map(i => t.pts[i]); }
      m.tube(pts, ray, c, ec, EC, { teinte: p => mx.copy(ec).lerp(eh, borne(p[1] / H * 1.3 - .2)), forme: t.niv || niveau > 1 ? null : pied });
    }
    const A = sq.ancres, S = lin(pal.sombre), K = lin(pal.clair), J = lin(pal.jeune || pal.clair), D = lin(pal.terne || pal.clair), c = new THREE.Color(), fl = [f.vent ?? .025, 1, pal.trans ?? 1, 0];
    for (let i = 0; i < f.n; i++) {
      const a = A[floor((i + r() * .999) * A.length / f.n)], R = a.r * (f.etale ?? 1); let ex, ey, ez; do { ex = r() * 2 - 1; ey = r() * 2 - 1; ez = r() * 2 - 1; } while (ex * ex + ey * ey + ez * ez > 1);
      let ax, ay, az; const d = a.d; if (f.type === 'aiguille') { ax = ex * .8 + d[0] * .35; ay = .55 + ey * .5; az = ez * .8 + d[2] * .35; } else { ax = d[0] * f.sort + ex; ay = d[1] * f.sort + ey - f.tombe; az = d[2] * f.sort + ez; }
      let l = hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; const L = f.L * (.72 + r() * .5), rec = L * .45, g = a.g; let px = a.p[0] + ex * R - ax * rec, py = a.p[1] + ey * R * a.ap - ay * rec, pz = a.p[2] + ez * R - az * rec;
      l = hypot(g[0], g[1], g[2]) || 1; const gx = g[0] / l + ex * .25, gy = g[1] / l + ey * .25, gz = g[2] / l + ez * .25, k = borne(a.clair + (r() - .5) * .34 + ey * .06);
      if (f.nus) { // rameaux fins : écorce et givre, pas de feuille
        c.copy(ec).lerp(eh, r()).multiplyScalar(.75 + r() * .5); if (f.motif) m.rameau(px, py, pz, ax, ay, az, hx_(r), 1, hx_(r), gx * .3, 1, gz * .3, L, f.W, c, 1, [.01, 0, 0, 3], MOTIF[f.motif], r() < .5); else m.feuille(px, py, pz, ax, ay, az, hx_(r), 1, hx_(r), gx * .3, 1, gz * .3, L, f.W, c, 1, [.01, 0, 0, 3], .5, -.08); continue;
      }
      c.copy(S).lerp(K, k); const h = r(); if (h > .8) c.lerp(J, (h - .8) * 4 * k); else if (h < .1) c.lerp(D, .6); const o = (.8 + r() * .34) * (.62 + .45 * a.clair), hx = g[0] * .4 + (r() - .5) * .9, hy = 1, hz = g[2] * .4 + (r() - .5) * .9;
      if (f.motif) m.rameau(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, f.W * (.85 + r() * .3), c, o, fl, MOTIF[f.motif], r() < .5);
      else if (f.type === 'eventail') m.eventail(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, 5, f.ouvert, f.W, c, o, fl); else m.feuille(px, py, pz, ax, ay, az, hx, hy, hz, gx, gy, gz, L, f.W * (.8 + r() * .4), c, o, fl);
    }
    return m;
  }

  const hx_ = r => (r() - .5) * 1.2;

  // Bac de rue : pot tourné, terre, liseré
  function bac(m, niveau) {
    const n = niveau ? 10 : 28, P = [[.34, 0], [.37, .03], [.4, .1], [.47, .5], [.52, .53], [.53, .62], [.5, .64], [.455, .62], [.44, .54]], ce = lin('#6f7884'), te = lin('#2a1d14'), f = [0, 0, 0, 3];
    P.forEach(([R, y], i) => { const a = P[max(0, i - 1)], b = P[min(P.length - 1, i + 1)], l = hypot(b[1] - a[1], b[0] - a[0]), nr = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; for (let j = 0; j < n; j++) { const t = j / n * TOUR; m.pot = m.sommet(cos(t) * R, y, sin(t) * R, cos(t) * nr, ny, sin(t) * nr, ce, i === 2 || i === 4 ? .6 : 1, f); } });
    const fin = m.pot + 1, deb = fin - P.length * n; for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < n; j++) { const a = deb + i * n + j, b = deb + i * n + (j + 1) % n; m.tri(a, a + n, b); m.tri(b, a + n, b + n); }
    const o = m.sommet(0, .58, 0, 0, 1, 0, te, 1, f), L = []; for (let j = 0; j < n; j++) { const t = j / n * TOUR; L.push(m.sommet(cos(t) * .45, .54, sin(t) * .45, 0, 1, 0, te, .7, f)); } for (let j = 0; j < n; j++) m.tri(o, L[(j + 1) % n], L[j]);
  }

  // Touffe de bambous : cannes à nœuds, feuilles lancéolées retombantes
  function bambou(r, niveau) {
    const m = moule(), V = lin('#7c9440'), J = lin('#b9a857'), S = lin('#33531c'), K = lin('#86ab45'), nb = 11, f = [0, 0, .2, 3], ff = [.05, 1, 1, 0], c = new THREE.Color();
    for (let i = 0; i < nb; i++) {
      const a = i * 2.4, d = .16 * sqrt(i + .4), x0 = cos(a) * d * 1.5, z0 = sin(a) * d * 1.5, H = 7.5 + r() * 3.5, fl = 1.1 + r() * 1.3, ax = cos(a + r()), az = sin(a + r()), pos = t => [x0 + ax * fl * t ** 2.4, H * t - fl * .3 * t ** 4, z0 + az * fl * t ** 2.4];
      const an = niveau ? (niveau > 1 ? 3 : 7) : 20, pts = [], ray = [], ton = [], col = c.copy(V).lerp(J, r() * .7).clone();
      for (let k = 0; k <= an; k++) { const t = k / an, R = .055 * (1 - t * .75); if (!niveau && k && k < an) for (const [e, q, o] of [[-.006, 1, .8], [-.002, 1.22, 1.25], [.002, 1.22, 1.25], [.007, 1, .55]]) { pts.push(pos(t + e)); ray.push(R * q); ton.push(o); } else { pts.push(k ? pos(t) : [x0, -.8, z0]); ray.push(R); ton.push(.9); } }
      m.tube(pts, ray, niveau ? (niveau > 1 ? 3 : 4) : 7, col, f, { ombre: k => ton[k] });
      const n = [215, 48, 9][niveau], L0 = [.36, .8, 1.7][niveau], W0 = [.07, .15, .42][niveau];
      for (let k = 0; k < n; k++) {
        const t = .36 + .64 * sqrt(r()), p = pos(t), b = r() * TOUR, e = (.15 + r() * .75) * (1.25 - t * .7), bx = cos(b), bz = sin(b), L = L0 * (.7 + r() * .6), dx = bx * .8 + (r() - .5) * .6, dy = -.45 - r() * .5, dz = bz * .8 + (r() - .5) * .6, l = hypot(dx, dy, dz), q = borne(.15 + e * .7 + r() * .3);
        c.copy(S).lerp(K, q); if (r() < .06) c.lerp(J, .7); m.feuille(p[0] + bx * e, p[1] + .15 - e * .12, p[2] + bz * e, dx / l, dy / l, dz / l, bx * .3, 1, bz * .3, bx * .8 + x0 * .4, .55, bz * .8 + z0 * .4, L, W0, c, .85 + r() * .3, ff, .2, .12);
      }
    }
    return m;
  }

  /* ---------- modèles : trois niveaux par espèce, gardés en mémoire ---------- */
  const F = (type, sort, tombe, ouvert) => (n, L, W, etale) => ({ type, n, L, W, etale, sort, tombe, ouvert });
  const simple = F('feuille', .9, .3), erab = F('eventail', .8, .35, 4), fleur = F('eventail', .7, .1, TOUR), aig = F('aiguille', 0, 0), ram = F('feuille', 1.7, .25);
  // Rameaux découpés dans la planche : même port que la feuille simple, le motif en plus
  const cou = (motif, base) => (...a) => ({ ...base(...a), motif }), rF = cou('feuillu', simple), rC = cou('conifere', ram), rP = cou('palme', simple), rA = cou('aiguilles', aig), rS = cou('fleurs', simple);
  const RECETTES = {
    chene: { sq: 'chene', pal: { ecorce: '#5d4a39', haute: '#6b5a48', sombre: '#1a3012', clair: '#456b29', jeune: '#6c8a3a', terne: '#6b7432', pied: 1.15 }, f: [rF(4300, .62, .56, .95), rF(1350, .98, .9, .82), rF(330, 1.75, 1.6, .6)] },
    chene2: { sq: 'chene', v: 2.1, pal: { ecorce: '#584836', haute: '#6b5a48', sombre: '#213613', clair: '#54742c', jeune: '#7d9442', terne: '#7c7a38', pied: 1.3, racines: 4 }, f: [rF(4300, .62, .56, .95), rF(1350, .98, .9, .82), rF(330, 1.75, 1.6, .6)] },
    peuplier: { sq: 'peuplier', pal: { ecorce: '#6d6553', haute: '#8a8570', sombre: '#213d1b', clair: '#55793a', jeune: '#7f9a52', terne: '#868a4a', pied: .8 }, f: [rF(4000, .5, .44, .95), rF(1250, .82, .72, .82), rF(280, 1.5, 1.25, .55)] },
    erable: { sq: 'erable', pal: { ecorce: '#4b3a30', haute: '#5a463a', sombre: '#4a0d0a', clair: '#b3301a', jeune: '#d9762a', terne: '#c9641e', pied: 1, trans: 1.5 }, f: [erab(1750, .27, .17, 1.05), rP(560, .8, .74, .88), rP(135, 1.55, 1.4, .7)] },
    sakura: { sq: 'sakura', pal: { ecorce: '#3f302c', haute: '#54413b', sombre: '#b9688a', clair: '#ffc6da', jeune: '#fff0f4', terne: '#f29dbd', pied: 1.1, trans: .9 }, f: [fleur(2050, .148, .3, 1.1), rS(640, .74, .66, .9), rS(330, 1.05, .95, .7)] },
    pin: { sq: 'pin', pal: { ecorce: '#5a3f31', haute: '#9a5b3a', sombre: '#10250f', clair: '#3f6a2b', jeune: '#6a8d3a', terne: '#5d6a2c', pied: .8, trans: .5 }, f: [aig(6300, .36, .055, 1), rA(1100, .72, .62, .9), rA(175, 1.55, 1.35, .72)] },
    cedre: { sq: 'cedre', pal: { ecorce: '#5c3b2a', haute: '#6b4630', sombre: '#0c1f10', clair: '#35602f', jeune: '#5b8440', terne: '#6b5a2a', pied: .7, trans: .45 }, f: [rC(3900, .84, .56, .95), rC(1150, 1.35, .92, .85), rC(165, 2.4, 1.8, .6), rC(40, 3.8, 3.2, .5)] },
    hetre: { sq: 'hetre', pal: { ecorce: '#46542a', haute: '#77786a', sombre: '#12260b', clair: '#3d6420', jeune: '#6b8c32', terne: '#5a662c', pied: 1.5, racines: 6 }, f: [rF(4300, .74, .66, .95), rF(1400, 1.2, 1.08, .82), rF(270, 2.3, 2.1, .6), rF(58, 4.2, 3.8, .5)] },
    buisson: { sq: 'buisson', pal: { ecorce: '#4a3a2c', sombre: '#142b0d', clair: '#44702a', jeune: '#729a3c', terne: '#5f752c' }, f: [rF(1150, .34, .3, .95), rF(360, .5, .46, .85), { ...rF(64, 1, .92, .6), nu: 1 }] },
    pot: { sq: 'boule', bac: 1, pal: { ecorce: '#54412f', sombre: '#163312', clair: '#4d8a37', jeune: '#86b84e', terne: '#5f8a30' }, f: [simple(4600, .11, .065, .9), rF(420, .34, .3, .8), rF(150, .55, .5, .6)] },
  };
  /* ---------- habits de saison ---------- */
  const F3 = (a, b, c) => [a, b, c], brindille = (n, L) => ({ ...simple(n, L, L * .85, 1.05), nus: 1, sort: 1.5, motif: 'ramure' }), NUS = (n0, n1, n2, L = .7) => F3(brindille(n0 >> 2, L * 1.9), brindille(n1 >> 2, L * 2.5), brindille(n2 >> 2, L * 3.6));
  const clairseme = (k, f) => f.map(q => ({ ...q, n: Math.round(q.n * k) }));
  const VETUS = {
    automne: {
      hetre: { pal: { sombre: '#7a3208', clair: '#d07a1c', jeune: '#f0b838', terne: '#a5501a' } },
      chene: { pal: { sombre: '#7a3a0e', clair: '#d98422', jeune: '#f0bb3c', terne: '#a5531c' } },
      chene2: { pal: { sombre: '#5e1c0c', clair: '#b8421a', jeune: '#dd7a28', terne: '#8a4a22' }, f: clairseme(.42, RECETTES.chene2.f) },
      peuplier: { pal: { sombre: '#8a5c10', clair: '#e0ac2a', jeune: '#f6d65a', terne: '#b8862a' }, f: clairseme(.8, RECETTES.peuplier.f) },
      erable: { pal: { sombre: '#6a0e08', clair: '#d03a16', jeune: '#f08a2a', terne: '#d8641c' } },
      sakura: { pal: { sombre: '#7a2410', clair: '#c9562a', jeune: '#e8983c', terne: '#a34420' }, f: clairseme(.62, F3(simple(3800, .2, .12, 1.05), rF(700, .6, .52, .92), rF(300, 1.15, 1, .7))) },
      buisson: { pal: { sombre: '#4a2a10', clair: '#a8642a', jeune: '#d8983c', terne: '#7a6a2a' } },
    },
    hiver: {
      hetre: { f: [...NUS(3400, 1500, 420), brindille(34, 4.4)] },
      chene: { f: NUS(3400, 1500, 420) }, chene2: { f: NUS(3000, 1300, 380) }, peuplier: { f: NUS(3000, 1300, 330, .6) }, erable: { f: NUS(1800, 800, 240, .5) }, sakura: { f: NUS(2400, 1000, 300, .55) },
      buisson: { pal: { sombre: '#3a2c1c', clair: '#6e5a38', jeune: '#8a744a', terne: '#5a4a30' }, f: clairseme(.8, RECETTES.buisson.f) },
    },
    printemps: {
      hetre: { pal: { sombre: '#3b6a1c', clair: '#86b53e', jeune: '#c2e268', terne: '#9cbc4c' } },
      chene: { pal: { sombre: '#33601a', clair: '#7cab3a', jeune: '#b4d860', terne: '#93b548' } },
      chene2: { pal: { sombre: '#c79aa6', clair: '#fff2f2', jeune: '#ffffff', terne: '#ffc2d2', trans: .8 }, f: F3(fleur(3000, .19, .3, 1.02), rS(1000, .86, .78, .85), rS(330, 1.6, 1.45, .6)) }, // pommiers en fleurs
      peuplier: { pal: { sombre: '#3f6a22', clair: '#8cb548', jeune: '#c0dc70', terne: '#a0bc58' } },
      erable: { pal: { sombre: '#4a6a1c', clair: '#92b63e', jeune: '#d0de6c', terne: '#b88a4a' } },
      buisson: { pal: { sombre: '#2a5216', clair: '#6fa035', jeune: '#b0d45a', terne: '#e6a6bc' } },
    },
  };
  // Sapin de Noël : même port que le cèdre, plus sombre et plus fourni (stade, hiver)
  RECETTES.sapin = { sq: 'cedre', v: 1.3, pal: { ...RECETTES.cedre.pal, sombre: '#0b2418', clair: '#2c6440', jeune: '#4d8a58', terne: '#35603c' }, f: RECETTES.cedre.f };
  // Épicéa de montagne : sombre, serré (monde de la boue)
  RECETTES.epicea = { sq: 'cedre', v: 2.6, pal: { ...RECETTES.cedre.pal, ecorce: '#4c3a2c', haute: '#5b4836', sombre: '#07140b', clair: '#22401f', jeune: '#3c5c2c', terne: '#4a4a26' }, f: RECETTES.cedre.f };
  // Teinte propre à chaque arbre : en automne, du jaune au rouge
  const FEUILLUS = new Set(['hetre', 'chene', 'chene2', 'peuplier', 'erable', 'sakura', 'buisson']);
  function habit(nom, q) {
    if (Saison.actuelle !== 'automne' || !FEUILLUS.has(nom)) return q.c; const t = abs(sin(q.x * 12.9 + q.y * 7.7)) * 3 % 1, c = q.c ? q.c.clone() : new THREE.Color(1, 1, 1);
    const [a, b, d] = t < .3 ? [1.05, 1.28, 1.1] : t < .55 ? [1.08, .62, .7] : t < .7 ? [.95, 1.3, 1.9] : [1, 1, 1]; c.r *= a; c.g *= b; c.b *= d; return c;
  }

  /* Arbre très éloigné : trois cartes croisées (6 triangles) avec la silhouette entière. o : { motif, large, haut, bas, sombre, clair, trans } */
  function silhouette(o) {
    const m = moule(), S = lin(o.sombre), K = lin(o.clair), f = [0, 1, o.trans ?? .5, 0], u0 = o.motif % 4 / 4 + BORD / COTE / 4, v0 = (o.motif >> 2) / 2 + BORD / COTE / 2, lu = .25 - BORD / COTE / 2, lv = .5 - BORD / COTE;
    for (let k = 0; k < 3; k++) { const a = k * TOUR / 6 + .3, c = cos(a), s = sin(a), v = []; for (const [e, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) v.push(m.sommet(c * e * o.large / 2, (o.bas ?? -.4) + t * o.haut, s * e * o.large / 2, c * e * .75, .35 + t * .45, s * e * .75, t ? K : S, 1, f, [u0 + lu * (e * .5 + .5), v0 + lv * t])); m.tri(v[0], v[1], v[2]); m.tri(v[0], v[2], v[3]); }
    return m.finir();
  }

  const garde = {};
  function modele(nomSimple) {
    const V = nomSimple !== 'bambou' && (VETUS[Saison.actuelle] || {})[nomSimple], nom = V ? nomSimple + '@' + Saison.actuelle : nomSimple; if (garde[nom]) return garde[nom]; const R0 = RECETTES[nomSimple], R = V ? { ...R0, ...V, pal: { ...R0.pal, ...V.pal } } : R0;
    return garde[nom] = former(nomSimple, R);
  }
  function former(nom, R) {
    const h = [...nom].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    if (nom === 'bambou') return [0, 1, 2].map(k => bambou(Sim.rng(5), k).finir());
    const sq = ESPECES[R.sq](Sim.rng(h % 9973 + 3), R.v); const G = R.f.map((f, k) => { const m = habiller(sq, Sim.rng(11 + k), R.pal, f, k); if (R.bac) bac(m, k); return m.finir(); })
    // la carte d'ombre ne connaît pas la découpe : elle reçoit de petites feuilles pleines
    G.ombre = R.f[1].motif ? habiller(sq, Sim.rng(12), R.pal, { ...R.f[1], motif: null, n: R.f[1].n * .85 | 0, W: R.f[1].nus ? .05 : R.f[1].W * .7 }, 1).finir() : G[1]; return G;
  }

  /* ================= forêt : trois niveaux fondus ================= */
  /* liste : [{x, y, z, h, s, sy, c}]. D1, D2 : distances proche/moyen et moyen/lointain ; n1, n2 : nombre maximal de modèles.
     Le fondu se fait dans le shader par tramage complémentaire, selon la distance à la caméra de chaque vue. */
  // Rien n'a changé depuis le dernier tri ? (sans fabriquer de texte à chaque image)
  const pareil = (rep, lv, cams, g, cap) => { let ok = rep.length === 2 + cams.length * 3 && rep[0] === lv && rep[1] === cap; for (let i = 0; ok && i < cams.length; i++) { const c = cams[i], o = 2 + i * 3; ok = rep[o] === (c.x * g | 0) && rep[o + 1] === (c.y * g | 0) && rep[o + 2] === (c.z * g | 0); } if (ok) return true; rep.length = 0; rep.push(lv, cap); for (const c of cams) rep.push(c.x * g | 0, c.y * g | 0, c.z * g | 0); return false; };
  function foret(ctx, nom, liste, { D1 = 46, D2 = 120, D3 = 165, n1 = 8, n2 = 70, ombres = 40, balance = .1 } = {}) {
    if (!liste.length) return; const G = modele(nom), n = liste.length; degager(ctx, G, liste); const mat = new Float32Array(n * 16), teinte = new Float32Array(n * 3), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), E = new THREE.Vector3();
    liste.forEach((q, i) => { M.compose(P.set(q.x, q.z || 0, -q.y), Q.setFromAxisAngle(Y, q.h || 0), E.set(q.s || 1, q.sy || q.s || 1, q.s || 1)).toArray(mat, i * 16); const c = habit(nom, q); teinte.set(c ? [c.r, c.g, c.b] : [1, 1, 1], i * 3); });
    const cree = (g, k, m) => { const q = new THREE.InstancedMesh(g, m, max(1, k)); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max(1, k) * 3).fill(1), 3); q.frustumCulled = false; q.receiveShadow = true; q.count = 0; q.userData.ids = ''; ctx.grp.add(q); return q; };
    const m = ['p', 'm', 'l'].map(k => matiere(nom + k, { balance })), T = [cree(G[0], min(n, n1), m[0]), cree(G[1], min(n, n2), m[1]), cree(G[2], n, m[2])]; if (G[3]) { m.push(matiere(nom + 'x', { balance })); T.push(cree(G[3], n, m[3])); T[3].receiveShadow = false; } T[2].receiveShadow = false;
    // Ombres : le modèle moyen seul est dessiné dans la carte d'ombre, jamais à l'écran
    const O = ombres ? cree(G.ombre || G[1], min(n, ombres), m[1]) : null; if (O) { O.castShadow = true; O.receiveShadow = false; O.onBeforeRender = () => { O.userData.n = O.count; O.count = 0; }; O.onAfterRender = () => { O.count = O.userData.n; }; }
    const remplir = (q, ids) => { const cle = ids.join(); if (q.userData.ids === cle) return; q.userData.ids = cle; ids.forEach((i, k) => { q.instanceMatrix.array.set(mat.subarray(i * 16, i * 16 + 16), k * 16); q.instanceColor.array.set(teinte.subarray(i * 3, i * 3 + 3), k * 3); }); q.count = ids.length; q.instanceMatrix.needsUpdate = q.instanceColor.needsUpdate = true; };
    const d = new Float32Array(n), dmax = new Float32Array(n), rep = [];
    const D3p = D3;
    function maj() {
      const D3 = D3p * [.5, .66, 1, 1][ctx.level()]; // téléphones : la silhouette lointaine prend le relais plus tôt
      const lv = ctx.level(), cams = ctx.cameras(), g = lv < 2 ? .5 : 2, cap = ctx.cap(); if (pareil(rep, lv, cams, g, cap)) return;
      const garder = Math.ceil(n * [.3, .55, 1, 1][lv]); const fi = ctx.finesse(); let A = D1 * [0, .35, .85, 1][lv] * fi, B = D2 * [.28, .45, .9, 1][lv] * fi; const pres = [], moy = [];
      for (let i = 0; i < garder; i++) { let a = 1e9, b = 0; for (const c of cams) { const e = hypot(c.x - mat[i * 16 + 12], c.y - mat[i * 16 + 13], c.z - mat[i * 16 + 14]); a = min(a, e); b = max(b, e); } d[i] = a; dmax[i] = b; if (a < A) pres.push(i); if (a < B) moy.push(i); }
      const tri = (a, b) => d[a] - d[b]; pres.sort(tri); moy.sort(tri); const c1 = floor(min(n, n1) * [0, 0, .8, 1][lv]); if (pres.length > c1) { A = c1 ? d[pres[c1]] : 0; pres.length = c1; }
      const a0 = A * .84; let mi = A ? moy.filter(i => dmax[i] > a0) : moy; const c2 = min(n, n2); if (mi.length > c2) { B = d[mi[c2]]; mi.length = c2; } const b0 = B * .86, lo = []; for (let i = 0; i < garder; i++) if (dmax[i] > b0 && (!G[3] || d[i] < D3)) lo.push(i);
      const F = m.map(q => q.userData.u.uFondu.value); F[0].set(-2, -1, a0, max(A, .01)); F[1].set(A ? a0 : -2, A || -1, b0, B); F[2].set(b0, B, G[3] ? D3 - 25 : 1e6, G[3] ? D3 : 2e6); if (G[3]) { F[3].set(D3 - 25, D3, 1e6, 2e6); const L = []; for (let i = 0; i < garder; i++) if (dmax[i] > D3 - 25) L.push(i); remplir(T[3], L.filter(i => ctx.vu(mat[i * 16 + 12], -mat[i * 16 + 14], 9))); }
      const voit = i => ctx.vu(mat[i * 16 + 12], -mat[i * 16 + 14], 9); remplir(T[0], pres.filter(voit).sort((a, b) => a - b)); remplir(T[1], mi.filter(voit).sort((a, b) => a - b)); remplir(T[2], lo.filter(voit)); T[2].userData.arbres = [nom, liste]; if (O) { const L = moy.filter(i => d[i] < 62); L.length = min(L.length, min(n, ombres)); remplir(O, L.sort((a, b) => a - b)); O.castShadow = lv > 1; }
    }
    ctx.tick(maj); maj(); return T;
  }

  /* ================= tapis : herbe, fleurs, fougères ================= */
  /* Les touffes sont rangées par cases de 12 m ; seules les cases autour des caméras sont envoyées à la carte graphique.
     liste : { P: [x, y, z, h, s, sy, ...], C: [r, g, b, ...] } */
  const CASE = 12;
  function tapis(ctx, nom, geo, liste, rayon, maxi, o = {}) {
    const n = liste.P.length / 6; if (!n) return;
    const sais = Saison.actuelle, verte = /^herbe/.test(nom), fleurie = /^(paquer|fleurs)/.test(nom); if (sais === 'hiver' && (fleurie || nom === 'litiere')) return; // sous la neige
    if (sais === 'printemps' && fleurie) maxi = Math.round(maxi * 2.6); if (sais === 'hiver' && verte) maxi = Math.round(maxi * .3); if (sais === 'automne' && nom === 'litiere') maxi *= 2;
    const cases = new Map(), P = liste.P; for (let i = 0; i < n; i++) { const k = floor(P[i * 6] / CASE) * 4096 + floor(P[i * 6 + 1] / CASE); let c = cases.get(k); if (!c) cases.set(k, c = []); c.push(i); }
    const mat = new Float32Array(n * 16), col = new Float32Array(n * 3), L = []; let j = 0;
    for (const [, ids] of cases) { const deb = j; let z = 0; for (const i of ids) { const q = i * 6, h = P[q + 3], s = P[q + 4], sy = P[q + 5], c = cos(h) * s, e = sin(h) * s, a = j * 16; mat[a] = c; mat[a + 2] = -e; mat[a + 5] = sy; mat[a + 8] = e; mat[a + 10] = c; mat[a + 12] = P[q]; mat[a + 13] = P[q + 2]; mat[a + 14] = -P[q + 1]; mat[a + 15] = 1; if (o.incline) { mat[a + 1] = (P[q] * 7.3 % 1 - .5) * s * .4; mat[a + 9] = (P[q + 1] * 5.1 % 1 - .5) * s * .4; } col[j * 3] = liste.C[i * 3]; col[j * 3 + 1] = liste.C[i * 3 + 1]; col[j * 3 + 2] = liste.C[i * 3 + 2]; z += P[q + 2]; j++; } const u = ids[0] * 6; L.push({ x: (floor(P[u] / CASE) + .5) * CASE, y: (floor(P[u + 1] / CASE) + .5) * CASE, z: z / ids.length, deb, n: ids.length }); }
    const m = matiere(nom, { trans: .8, tapis: 1, ...o }), cap = min(n, maxi), q = new THREE.InstancedMesh(geo, m, cap); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); q.frustumCulled = false; q.receiveShadow = true; q.count = 0; ctx.grp.add(q);
    const rep = [], maj = () => {
      const lv = ctx.level(), cams = ctx.cameras(); if (pareil(rep, lv, cams, .25, ctx.cap())) return; const fi = ctx.finesse(), R = rayon * [.3, .5, .85, 1][lv] * (.4 + .6 * fi), lim = floor(cap * [.08, .19, 1, 1][lv] * fi); m.userData.u.uRayon.value = R;
      const V = []; for (const c of L) { c.d = 1e9; for (const v of cams) c.d = min(c.d, Math.sqrt((v.x - c.x) ** 2 + (v.y - c.z) ** 2 + (v.z + c.y) ** 2)); if (c.d < R + CASE * .7 + 4 && ctx.vu(c.x, c.y, CASE + 4)) V.push(c); } V.sort((a, b) => a.d - b.d);
      let t = 0; for (const c of V) { const e = min(c.n, lim - t); if (e <= 0) break; q.instanceMatrix.array.set(mat.subarray(c.deb * 16, (c.deb + e) * 16), t * 16); q.instanceColor.array.set(col.subarray(c.deb * 3, (c.deb + e) * 3), t * 3); t += e; }
      q.count = t; q.instanceMatrix.updateRange.count = t * 16; q.instanceColor.updateRange.count = t * 3; q.instanceMatrix.needsUpdate = q.instanceColor.needsUpdate = true;
    }; ctx.tick(maj); maj(); return q;
  }

  // Touffe d'herbe : brins courbés de 5 triangles, racine sombre, pointe claire
  function herbe(r, brins, haut, etale, large, seg = 3, bas = '#3f7a1f', pointe = '#a9d055', epis = 0) {
    const m = moule(), B = lin(bas), K = lin(pointe), c = new THREE.Color();
    for (let i = 0; i < brins; i++) {
      const a = r() * TOUR, d = etale * sqrt(r()), x = cos(a) * d, z = sin(a) * d, b = a + (r() - .5) * 2, H = haut * (.55 + r() * .6), pl = H * (.25 + r() * .65), dx = cos(b), dz = sin(b), w = large * (.7 + r() * .6), t0 = r() * 3, sx = -sin(b + t0 * .25), sz = cos(b + t0 * .25); let av = null; const ton = .82 + r() * .36;
      const nb = seg - i % 2; for (let k = 0; k <= nb; k++) { const t = k / nb, e = pl * t * t, y = H * (t - .22 * t * t * (pl / H)), l = w * (1 - t ** 1.6) * .5; c.copy(B).lerp(K, t); const f = [.1 * t * t * H / .5, 1, t, 0], nx = dx * -.25, nz = dz * -.25, X = x + dx * e, Z = z + dz * e;
        if (k === nb) { const p = m.sommet(X, y, Z, nx, 1, nz, c, ton, f); m.tri(av[0], av[1], p); } else { const p = [m.sommet(X - sx * l, y, Z - sz * l, nx - sx * .3, 1, nz - sz * .3, c, ton * (k ? 1 : .75), f), m.sommet(X + sx * l, y, Z + sz * l, nx + sx * .3, 1, nz + sz * .3, c, ton * (k ? 1 : .75), f)]; if (av) { m.tri(av[0], av[1], p[0]); m.tri(av[1], p[1], p[0]); } av = p; } }
      if (i < epis) { const p = [x + dx * pl, H * .8, z + dz * pl]; c.setRGB(.42, .33, .15); for (let k = 0; k < 4; k++) m.feuille(p[0], p[1] + k * .05, p[2], dx * .5, .85, dz * .5, sin(k * 2), .2, cos(k * 2), 0, 1, 0, .11, .024, c, .8, [.12, 0, 1, 0]); }
    }
    return m.finir();
  }
  // Pâquerettes et fleurs des champs : tige, pétales un à un, cœur bombé. La teinte d'instance colore les pétales.
  function fleurs(r, nb, haut, pet, R) {
    const m = moule(), v = lin('#3d7426'), bl = lin('#ffffff'), or = lin('#f2b21c');
    for (let i = 0; i < nb; i++) {
      const a = i * 2.4, d = .13 * sqrt(i + .3), x = cos(a) * d * 1.6, z = sin(a) * d * 1.6, H = haut * (.7 + r() * .6), tx = (r() - .5) * .1, tz = (r() - .5) * .1, f = [.05, 0, .5, 0], fp = [.05, 1, .8, 0], ph = r() * 6; m.tube([[x, -.02, z], [x + tx * .4, H * .5, z + tz * .4], [x + tx, H, z + tz]], [.006, .005, .005], 3, v, f);
      for (let k = 0; k < 2; k++) m.feuille(x, .01, z, cos(ph + k * 3) * .8, .55, sin(ph + k * 3) * .8, 0, 1, 0, 0, 1, 0, H * .5, .035, v, 1, f);
      for (let k = 0; k < pet; k++) { const t = k / pet * TOUR + ph; m.feuille(x + tx, H, z + tz, cos(t) * .96, .2, sin(t) * .96, 0, 1, 0, 0, 1, 0, R * (.9 + r() * .2), R * .42, bl, 1, fp, .06, .1); }
      const o = m.sommet(x + tx, H + .02, z + tz, 0, 1, 0, or, 1.15, f), L = []; for (let k = 0; k < 6; k++) { const t = k / 6 * TOUR; L.push(m.sommet(x + tx + cos(t) * R * .3, H + .006, z + tz + sin(t) * R * .3, cos(t) * .5, .8, sin(t) * .5, or, .8, f)); } for (let k = 0; k < 6; k++) m.tri(o, L[(k + 1) % 6], L[k]);
    }
    return m.finir();
  }
  // Fougère : frondes arquées en rosette, chacune une lanière souple découpée dans la planche
  function fougere(r) {
    const m = moule(), S = lin('#1c3812'), K = lin('#5f8434'), c = new THREE.Color(), M = MOTIF.conifere, u0 = M / 4 + BORD / COTE / 4, v0 = BORD / COTE / 2, lu = .25 - BORD / COTE / 2, lv = .5 - BORD / COTE;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + r() * .4, L = .62 + r() * .38, lev = (i < 3 ? 1.7 : 1.15) + r() * .5, w = L * .27, dx = cos(a), dz = sin(a); let av = null;
      for (let k = 0; k <= 4; k++) { const t = k / 4, x = L * t, y = L * (lev * t - .95 * lev * t * t), f = [.05 * t, 1, .9, 0], p = []; c.copy(S).lerp(K, .15 + t * .85); for (const e of [-1, 1]) p.push(m.sommet(dx * x - dz * w * e, y + .05 * L * (t ? 1 : 0), dz * x + dx * w * e, dx * .35 - dz * e * .3, 1, dz * .35 + dx * e * .3, c, .9 + r() * .2, f, [u0 + lu * (e * .5 + .5), v0 + lv * (.05 + .95 * t)])); if (av) { m.tri(av[0], av[1], p[1]); m.tri(av[0], p[1], p[0]); } av = p; }
    }
    return m.finir();
  }
  // Feuilles mortes éparpillées, recroquevillées
  function litiere(r, nb, R, tons = ['#b5421c', '#d5792a', '#8a3a1a', '#c9a03a', '#6d4a2a', '#a32a18']) {
    const m = moule(), P = tons.map(lin); for (let i = 0; i < nb; i++) { const a = r() * TOUR, d = R * sqrt(r()), b = r() * TOUR, y = .012 + r() * .03, e = [cos(b) * .97, (r() - .35) * .3, sin(b) * .97]; if (i % 3) m.feuille(cos(a) * d, y, sin(a) * d, ...e, (r() - .5) * .5, 1, (r() - .5) * .5, 0, 1, 0, .13 + r() * .07, .1, P[floor(r() * 6)], .8 + r() * .4, [0, .5, .4, 0], .3, .1); else m.eventail(cos(a) * d, y, sin(a) * d, ...e, (r() - .5) * .3, 1, (r() - .5) * .3, 0, 1, 0, .12, 5, 4, .17, P[floor(r() * 6)], .8 + r() * .4, [0, .5, .4, 0]); }
    return m.finir();
  }
  // Rocher : icosaèdre subdivisé, taillé par des plans puis bosselé
  function rocher(r, detail, cailloux) {
    const m = moule(), gris = lin('#98958c'), fr = [0, .6, 0, 2];
    const bloc = (x, y, z, R, det, ap) => {
      const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position.array, plans = Array.from({ length: 11 }, () => { const u = r() * 2 - .8, a = r() * TOUR, w = sqrt(max(0, 1 - u * u)); return [cos(a) * w, u, sin(a) * w, .5 + r() * .34]; }), vus = new Map(), pts = [], T = [];
      for (let i = 0; i < p.length; i += 3) { const k = `${p[i] * 999 | 0},${p[i + 1] * 999 | 0},${p[i + 2] * 999 | 0}`; if (!vus.has(k)) { let a = p[i], b = p[i + 1], c = p[i + 2]; for (const q of plans) { const e = a * q[0] + b * q[1] + c * q[2] - q[3]; if (e > 0) { a -= q[0] * e; b -= q[1] * e; c -= q[2] * e; } } const o = 1 + .06 * sin(a * 7 + b * 3) * cos(c * 6 + b * 5) + .045 * sin(b * 13 + a * 9) * cos(c * 11 - a * 4); vus.set(k, pts.length); pts.push([x + a * R * o * 1.15, y + b * R * o * ap, z + c * R * o]); } T.push(vus.get(k)); }
      const N = pts.map(() => [0, 0, 0]); for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [pts[T[i]], pts[T[i + 1]], pts[T[i + 2]]], u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) N[T[i + k]][j] += n[j]; }
      const ids = pts.map((q, i) => { const l = hypot(...N[i]) || 1; return m.sommet(...q, N[i][0] / l, N[i][1] / l, N[i][2] / l, gris, borne(.8 + (q[1] - y) / R * .4, .55, 1.15), fr); }); for (let i = 0; i < T.length; i += 3) m.tri(ids[T[i]], ids[T[i + 1]], ids[T[i + 2]]); g.dispose();
    };
    bloc(0, .06, 0, .86, detail, .78); for (let i = 0; i < cailloux; i++) { const a = r() * TOUR, d = .7 + r() * .3; bloc(cos(a) * d, -.1, sin(a) * d, .2 + r() * .2, 1, .8); }
    return m.finir();
  }

  /* ================= placement ================= */
  // Distance à la piste, rapide : échantillons rangés par cases de 16 m
  function voisinage(T) {
    const K = 16, G = new Map(); for (let i = 0; i < T.N; i++) { const k = floor(T.X[i] / K) * 8192 + floor(T.Y[i] / K); let c = G.get(k); if (!c) G.set(k, c = []); c.push(i); }
    return (x, y, d) => { const a = floor((x - d) / K), b = floor((x + d) / K), e = floor((y - d) / K), f = floor((y + d) / K), q = d * d; for (let i = a; i <= b; i++) for (let j = e; j <= f; j++) { const c = G.get(i * 8192 + j); if (c) for (const k of c) if ((T.X[k] - x) ** 2 + (T.Y[k] - y) ** 2 < q) return false; } return true; };
  }
  const teinteHSL = (h, s, l) => new THREE.Color().setHSL(h, s, l);
  // Légère variation autour de la couleur du modèle : un peu plus chaud, froid, clair ou sombre
  const nuance = (r, k = 1) => { const v = 1 + (r() - .5) * .3 * k, w = (r() - .5) * .28 * k; return new THREE.Color(v * (1 + w), v, v * (1 - w * .6)); };

  /* Aucune branche dans la chaussée : chaque arbre proche est essayé avec ses vrais sommets, à sa vraie rotation. S'il dépasse au-dessus de la route,
     il recule du nécessaire, sinon il rapetisse. */
  const HAUTEUR_LIBRE = 5.4;
  function degager(ctx, G, liste) {
    const { T, HW } = ctx, geos = G.slice(0, 4).filter(Boolean), S = []; let R = 0, H = 0, B = 0; for (const g of geos) { const p = g.attributes.position, pas = max(1, floor(p.count / 1500)); for (let i = 0; i < p.count; i += pas) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); S.push(x, y, z); H = max(H, y); B = Math.min(B, y); R = max(R, hypot(x, z)); }
      if (p.count < 1500) { const I = g.index, n = I ? I.count : p.count, v = k => I ? I.getX(k) : k; for (let t = 0; t < n; t += 3) for (const [a, b, c] of [[1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]]) { const w = a + b + c, q = f => (p[f](v(t)) * a + p[f](v(t + 1)) * b + p[f](v(t + 2)) * c) / w; S.push(q('getX'), q('getY'), q('getZ')); } } }
    const loin = T.degage || (T.degage = voisinage(T)), marge = HW + .12, Zr = T.dessus || T.Z; // la vraie route, pont compris
    for (const q of liste) for (let essai = 0; essai < 9; essai++) {
      const s = q.s || 1, sy = q.sy || s, r = R * s; if (loin(q.x, q.y, marge + r)) break;
      const zq = q.z || 0, pres = []; for (let i = 0; i < T.N; i++) { if (Zr && (Zr[i] > zq + H * sy + .4 || Zr[i] < zq + B * sy - HAUTEUR_LIBRE - .1)) continue; const a = T.X[i] - q.x, b = T.Y[i] - q.y; if (a * a + b * b < (marge + r + 1) ** 2) pres.push(i); } if (!pres.length) break; let proche = 1e9; for (const i of pres) proche = Math.min(proche, hypot(T.X[i] - q.x, T.Y[i] - q.y)); proche = max(0, proche - marge) / s; proche *= proche; // plus près du tronc que ça, rien ne peut toucher
      const c = cos(q.h || 0), e = sin(q.h || 0), z0 = q.z || 0; let pire = 0, px = 0, py = 0;
      for (let k = 0; k < S.length; k += 3) { if (S[k] * S[k] + S[k + 2] * S[k + 2] < proche) continue; const x = q.x + (c * S[k] + e * S[k + 2]) * s, y = q.y - (c * S[k + 2] - e * S[k]) * s, h = z0 + S[k + 1] * sy; let m = 1e9, j = -1; for (const i of pres) { const v = h - (Zr ? Zr[i] : 0); if (v < -.3 || v > HAUTEUR_LIBRE) continue; const d = (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (d < m) { m = d; j = i; } } if (j < 0) continue; const off = (y - T.Y[j]) * T.TX[j] - (x - T.X[j]) * T.TY[j], dedans = marge - abs(off); if (dedans > pire) { pire = dedans; const cote = ((q.y - T.Y[j]) * T.TX[j] - (q.x - T.X[j]) * T.TY[j]) < 0 ? -1 : 1; px = -T.TY[j] * cote; py = T.TX[j] * cote; } }
      if (pire <= 0) break; if (essai < 3 && pire < 1.1) { q.x += px * (pire + .03); q.y += py * (pire + .03); } else { q.s = s * .84; q.sy = sy * .9; }
    }
  }

  /* Semis le long de la piste. f(ecart, hasard) → couleur ; o : { min, max, conc (concentration près du bord), z(x, y, écart, i) } */
  function* semer(ctx, loin, n, o) {
    const { T, HW, r, libre } = ctx, L = { P: [], C: [] };
    for (let k = 0; k < n; k++) {
      if (!(k & 1023) && Decor.souffle()) yield; const u = r() * T.N, i = floor(u), f = u - i, e = o.min + (o.max - o.min) * r() ** o.conc, s = r() < .5 ? 1 : -1, off = s * (HW + e), x = T.X[i] + T.TX[i] * f - T.TY[i] * off, y = T.Y[i] + T.TY[i] * f + T.TX[i] * off;
      if (!loin(x, y, HW + e - .7) || o.bosquet && sin(x * .11 + o.bosquet) + sin(y * .13 + x * .05) < o.seuil || !libre(x, y, .2)) continue;
      const c = o.couleur(e, r, x, y), g = o.s[0] + r() * o.s[1]; L.P.push(x, y, o.z(x, y, e, i), r() * TOUR, g, g * (o.h ? o.h[0] + r() * o.h[1] : 1)); L.C.push(c.r, c.g, c.b);
    }
    return L;
  }

  // Arbres demandés par les autres morceaux du décor
  const RAYON = { sakura: 4.1, erable: 3.4, pin: 3.9, buisson: 1.1, pot: .8, hetre: 5, epicea: 2.7, sapin: 2.7, chene: 4.7, chene2: 4.7, peuplier: 1.9, cedre: 2.7 };
  function demandes(ctx, deja = {}) {
    const { T, HW, S, r, ground } = ctx, par = {}, loin = voisinage(T);
    for (const q of S.trees) {
      const k = RECETTES[q.kind] ? q.kind : 'erable', voulu = q.s || 1; let s = voulu;
      // Près de la route, le houppier est taillé plus étroit pour ne jamais la surplomber
      while (s > voulu * .45 && !loin(q.x, q.y, HW + .2 + RAYON[k] * s)) s -= voulu * .05;
      (par[k] ||= []).push({ ...q, z: q.z ?? ground(q.x, q.y), h: q.h ?? r() * TOUR, s, sy: (q.sy || voulu) * (.55 + .45 * s / voulu), c: q.c || nuance(r, .6) });
    }
    if (par.sakura) ctx.S.cerisiers = par.sakura;
    for (const k in par) if (deja[k]) deja[k].push(...par[k]); else foret(ctx, k, par[k], { D1: 34, D2: 80, n1: { pot: 5, buisson: 6 }[k] || 4, n2: 14, ombres: 14, balance: k === 'pot' || k === 'buisson' ? .3 : .08 });
  }
    /* ================= fêtes de l'hiver et du printemps : objets posés en dernier (appelé par Saison.habiller) ================= */
  const sphere = (r, x, y, z, a = 12, b = 9) => new THREE.SphereGeometry(r, a, b).translate(x, y, z), baton = (a, b, r0, r1 = r0, n = 6) => { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), L = D.length(); return new THREE.CylinderGeometry(r1, r0, L, n).translate(0, L / 2, 0).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.divideScalar(L)))).translate(A.x, A.y, A.z); };
  function bonhomme(loin) { // regarde vers +x
    const n = loin ? 8 : 22, m = loin ? 6 : 16, bosse = g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .022 * sin(x * 9 + y * 7) * cos(z * 11 - y * 5); p.setXYZ(i, x * k, y, z * k); } return g; };
    const L = [[[bosse(sphere(.62, 0, .5, 0, n, m)), bosse(sphere(.45, .01, 1.22, 0, n, m)), bosse(sphere(.31, .03, 1.76, 0, n, m))], '#e9eef6', { rough: .9 }], [new THREE.ConeGeometry(.055, .38, 8).rotateZ(-Math.PI / 2).translate(.5, 1.76, 0), '#e8741c', { rough: .7 }],
      [[new THREE.CylinderGeometry(.33, .33, .03, loin ? 8 : 20).translate(.02, 2, 0), new THREE.CylinderGeometry(.2, .21, .3, loin ? 8 : 20).translate(.02, 2.16, 0)], '#22252c', { rough: .8 }], [new THREE.CylinderGeometry(.215, .218, .07, loin ? 8 : 20).translate(.02, 2.06, 0), '#ffffff', { tint: 1 }],
      [[new THREE.TorusGeometry(.29, .075, loin ? 4 : 8, loin ? 8 : 20).rotateX(Math.PI / 2).translate(.02, 1.53, 0), box3(.05, .46, .15, .4, 1.28, .14)], '#ffffff', { tint: 1, rough: .95 }]];
    if (!loin) L.push([[sphere(.036, .3, 1.84, .1, 7, 5), sphere(.036, .3, 1.84, -.1, 7, 5), sphere(.04, .45, 1.33, 0, 7, 5), sphere(.04, .465, 1.18, 0, 7, 5), ...[-2, -1, 0, 1, 2].map(k => sphere(.02, .325, 1.655 + k * k * .012, k * .05, 5, 4))], '#15161a', { rough: .5 }]);
    L.push([[1, -1].flatMap(s => [baton([0, 1.32, s * .38], [.12, 1.66, s * 1.02], .028, .018, 5), baton([.08, 1.55, s * .82], [.02, 1.76, s * .95], .014, .008, 4), baton([.08, 1.55, s * .82], [.2, 1.6, s * 1.02], .014, .008, 4)]), '#4a3424']); return Decor.tint(L, .8);
  }
  const box3 = (l, h, w, x, y, z) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  // Boules, ampoules et étoile accrochées au squelette même du sapin
  function decoration(loin) {
    const sq = ESPECES.cedre(Sim.rng(graine('sapin') % 9973 + 3), 1.3), C = [[], [], [], []], amp = [], or = []; let k = 0;
    for (const t of sq.tubes.slice(1)) { k++; const b = t.pts[t.pts.length - 1], e = point(t.pts, .72); if (!loin || k % 3 === 0) { const R = loin ? .3 : .19 + .05 * (k % 3); C[k % 4].push(loin ? new THREE.OctahedronGeometry(R).translate(b[0], b[1] - R, b[2]) : sphere(R, b[0], b[1] - R * 1.1, b[2], 9, 7)); if (!loin) or.push(new THREE.CylinderGeometry(.05, .06, .08, 5).translate(b[0], b[1] - .02, b[2])); }
      if (!loin || k % 2) for (const q of loin ? [e] : [e, point(t.pts, .45), point(t.pts, .9)]) amp.push(new THREE.OctahedronGeometry(loin ? .15 : .085).translate(q[0] * 1.05, q[1] + .1, q[2] * 1.05)); }
    const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TOUR + Math.PI / 2, R = i % 2 ? .32 : .8; s[i ? 'lineTo' : 'moveTo'](cos(a) * R, sin(a) * R); } const etoile = new THREE.ExtrudeGeometry(s, { depth: .12, bevelEnabled: true, bevelSize: .06, bevelThickness: .1, bevelSegments: 1 }).translate(0, 15.6, -.06);
    return Decor.tint([[C[0], '#e02318', { em: .22, rough: .22, metal: .3 }], [C[1], '#f2b01e', { em: .22, rough: .2, metal: .5 }], [C[2], '#1f6fe0', { em: .25, rough: .22, metal: .3 }], [C[3], '#d8dde6', { em: .15, rough: .18, metal: .6 }], [or.length ? or : [new THREE.OctahedronGeometry(.01)], '#d8b050', { metal: .8, rough: .3 }], [amp, '#ffd58a', { em: 3.4 }], [etoile, '#ffcf3a', { em: 1.7, rough: .3 }]], .7);
  }
  const graine = nom => [...nom].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
  function guirlande() { // travée de 14 m le long de x : mât en sucre d'orge, fil et ampoules
    const L = 14, fil = [], A = [[], [], [], [], []], y = x => 4.15 - 1.05 * (1 - (2 * x / L - 1) ** 2); let av = [0, y(0), 0];
    for (let k = 1; k <= 16; k++) { const x = k / 16 * L, p = [x, y(x), 0]; fil.push(baton(av, p, .012, .012, 3)); av = p; if (k < 16) A[k % 5].push(sphere(.085, x, p[1] - .1, 0, 7, 5)); }
    const V = [[], []]; for (let k = 0; k < 14; k++) V[k % 2].push(new THREE.CylinderGeometry(.052, .052, .3, 8, 1, true).translate(0, .15 + k * .3, 0));
    return Decor.tint([[V[0], '#e02a1e', { rough: .4 }], [V[1], '#f6f4ee', { rough: .4 }], [sphere(.11, 0, 4.28, 0, 10, 7), '#f2c23a', { em: .5, rough: .3 }], [fil, '#24303a'], ...['#ff3b2a', '#ffd23a', '#3aa8ff', '#4be07a', '#ff8ad0'].map((c, i) => [A[i], c, { em: 1.7, rough: .3 }])], .6);
  }
  function stalactites(l, n, r) { const P = []; for (let k = 0; k < n; k++) { const h = .16 + r() ** 2 * .95; P.push(new THREE.ConeGeometry(.04 + h * .05, h, 4, 1, true).rotateX(Math.PI).translate((k + r()) / n * l - l / 2, -h / 2, 0)); } return P; }
  let matFumee = null;
  function fumees(ctx, L) { // cheminées : bouffées qui montent, grossissent et se couchent dans le vent
    const NB = 7, n = L.length * NB, g = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4); L.forEach((q, i) => { for (let k = 0; k < NB; k++) A.set([q.x, q.z, -q.y, (k + i * .37) / NB % 1 + i], (i * NB + k) * 4); });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('g', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n;
    matFumee = matFumee || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: Decor.time, uC: { value: new THREE.Color() } }, vertexShader: `attribute vec4 g;uniform float uT;varying vec2 q;varying float a,ph;void main(){ph=floor(g.w)*1.7;float t=fract(g.w+uT*.06),s=.5+2.8*t;q=position.xy;a=smoothstep(0.,.1,t)*pow(1.-t,1.)*1.9;
      vec3 p=g.xyz+vec3(5.5*t*t+.4*sin(uT*.6+ph+t*5.),9.*t-2.5*t*t,2.2*t*t),e=cameraPosition-p;float d=length(e);vec3 u=normalize(cross(vec3(0.,1.,0.),e)),v=normalize(cross(e,u));p+=(u*q.x+v*q.y)*s;a*=smoothstep(900.,500.,d);ph+=g.w*20.;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec2 q;varying float a,ph;uniform vec3 uC;void main(){float r=length(q),b=.5+.5*sin(q.x*4.+ph)*cos(q.y*5.-ph*1.3);float k=a*smoothstep(1.,.15,r+b*.28);if(k<.004)discard;k=min(k,.8);gl_FragColor=vec4(uC*(.72+.3*b*.5+.22*q.y),k);
      #include <encodings_fragment>
      }` }); matFumee.uniforms.uC.value.set(ctx.TH.night ? 0x4a5a78 : 0xb4bccb);
    const m = new THREE.Mesh(g, matFumee); m.frustumCulled = false; m.renderOrder = 4; m.userData.reflet = false; ctx.grp.add(m);
  }
  const mod = {}, une = (nom, f) => mod[nom] || (mod[nom] = f());
  function saison(ctx, s) {
    if (s !== 'hiver') return; const { T, HW, S, r, at, th, libre, occupy, lin, many } = ctx, loin = voisinage(T), mat = Decor.matter(), vifs = ['#e02a1e', '#1f6fe0', '#2fa85a', '#f2b01e', '#8a4bd8'].map(lin), fin = T.open ? T.fin : T.N;
    if (S.maisons && S.maisons.length) {
      fumees(ctx, S.maisons.filter((q, i) => i % 3 < 2).map(q => { const k = q.s || 1, c = cos(q.h), e = sin(q.h); return { x: q.x + (c * 2.6 + e * 1.3) * k, y: q.y + (e * 2.6 - c * 1.3) * k, z: q.z + 10.8 * (q.sy || k) }; }));
      many(une('glaçons', () => { const q = Sim.rng(31); return Decor.tint([[[1, -1].flatMap(c => stalactites(11, 30, q).map(g => g.translate(0, 5.72, c * 4.06))), '#c4dcf0', { rough: .12, em: .12 }]]); }), mat, S.maisons);
    }
    if (S.noel && S.noel.length) Decor.lod(ctx, S.noel.map(q => ({ ...q, c: undefined })), [[une('deco', () => decoration(0)), mat]], [[une('decoL', () => decoration(1)), mat]], 75, 5);
    if (S.cerisiers && th === 'tokyo') { // illuminations d'hiver sur les cerisiers nus
      const T2 = ['#ffd08a', '#ffd08a', '#9fd0ff', '#ffb0d8'].map(lin), g = k => { const sq = ESPECES.sakura(Sim.rng(graine('sakura') % 9973 + 3)), P = []; let n = 0; for (const t of sq.tubes) { if (!t.niv) { for (let a = 0; a < 40; a++) { const p = point(t.pts, .32 + a / 40 * .66), b = a * 1.1; P.push(new THREE.TetrahedronGeometry(.045).translate(p[0] + cos(b) * .27, p[1], p[2] + sin(b) * .27)); } continue; } for (const u of t.niv === 1 ? [.2, .4, .6, .8, 1] : t.niv === 2 ? [.35, .7, 1] : [.6, 1]) if (n++ % k === 0) { const p = point(t.pts, u); P.push(new THREE.TetrahedronGeometry(k > 1 ? .085 : .045).translate(p[0], p[1] + .04, p[2])); } } return Decor.tint([[P, '#ffffff', { em: 5, tint: 1 }]]); };
      Decor.lod(ctx, S.cerisiers.map((q, i) => ({ ...q, c: T2[(i >> 2) % 4] })), [[une('illu', () => g(1)), mat]], [[une('illuL', () => g(4)), mat]], 60, 8);
    }
    if (th === 'stade' || th === 'touge') { // bonshommes de neige au bord de la piste
      const L = []; for (let k = 0; k < 900 && L.length < (th === 'stade' ? 26 : 12) * max(1, T.N / 1500); k++) { const a = at(r() * fin, (r() < .5 ? 1 : -1) * (HW + (th === 'stade' ? 2.6 : 3.8) + r() * 7)), z = ctx.ground(a.x, a.y); if (!loin(a.x, a.y, HW + 2.2) || !libre(a.x, a.y, 1.3) || abs(ctx.ground(a.x + 1, a.y) - z) + abs(ctx.ground(a.x, a.y + 1) - z) > .5) continue; occupy(a.x, a.y, 1.4); const c = Math.sign((T.X[a.i] - a.x) * -T.TY[a.i] + (T.Y[a.i] - a.y) * T.TX[a.i]); L.push({ x: a.x, y: a.y, z: z - (th === 'stade' ? .14 : .1), h: a.h + c * 1.9 + (r() - .5) * .7, s: .85 + r() * .5, c: vifs[floor(r() * 5)] }); }
      Decor.lod(ctx, L, [[une('neigeux', () => bonhomme(0)), mat, { cast: 1 }]], [[une('neigeuxL', () => bonhomme(1)), mat]], 70, 8);
    }
    if (World.log) { const ou = q => { let m = 1e9, i = 0; for (let k = 0; k < T.N; k++) { const d = hypot(T.X[k] - q.x, T.Y[k] - q.y); if (d < m) { m = d; i = k; } } return i + ',' + ((q.x - T.X[i]) * -T.TY[i] + (q.y - T.Y[i]) * T.TX[i]).toFixed(1); }; console.warn('hiver : sapins ' + (S.noel || []).slice(0, 4).map(ou).join(' ') + ' cerisiers ' + (S.cerisiers || []).slice(0, 3).map(ou).join(' ') + ' maisons ' + (S.maisons || []).slice(-3).map(ou).join(' ')); }
    if (th === 'stade') { // guirlandes tendues derrière les murs
      const L = []; for (let k = 0; k < 26 * max(1, T.N / 1500); k++) { const s0 = floor(r() * fin), c = r() < .5 ? 1 : -1, o = c * (HW + 1.35); for (let i = 0; i < 5; i++) { const s1 = s0 + i * 14; if (s1 + 15 > fin) break; const a = at(s1, o), b = at(s1 + 14, o), l = hypot(b.x - a.x, b.y - a.y), h = Math.atan2(b.y - a.y, b.x - a.x); if (abs(l - 14) > 1.2 || abs(ctx.curve(a.i)) > .012 || !libre(a.x, a.y, .7) || !libre((a.x + b.x) / 2, (a.y + b.y) / 2, .7) || L.some(q => hypot(q.x - a.x, q.y - a.y) < 13.5)) break; L.push({ x: a.x, y: a.y, z: -.1, h, s: 1 }); } }
      many(une('guirlande', guirlande), mat, L); if (World.log) console.warn('guirlandes', L.length);
    }
  }

  return { rameaux, MOTIF, moule, silhouette, saison, foret, tapis, herbe, fleurs, fougere, litiere, rocher, voisinage, semer, demandes, nuance, teinteHSL, matiere, garde, TOUR };
})();

/* ================= stade : chênes, peupliers, pelouse fleurie ================= */
Decor.part('stade', 'flore', 80, function* (ctx) {
  const { T, HW, r, at, ground, libre, occupy } = ctx, { foret, tapis, semer, nuance, TOUR } = Flore, [x0, y0, x1, y1] = T.box, loin = Flore.voisinage(T), SOL = -.12;
  const chene = [], chene2 = [], peuplier = [], buisson = [];
  // Allées de peupliers le long des grandes lignes
  for (let k = 0; k < 9; k++) { const s = r() * T.N, c = (r() < .5 ? 1 : -1) * (HW + 21 + r() * 10); for (let i = 0; i < 9; i++) { const a = at(s + i * 7, c); if (!loin(a.x, a.y, 24) || !libre(a.x, a.y, 3)) continue; peuplier.push({ x: a.x, y: a.y, z: SOL, s: .85 + r() * .3, sy: .8 + r() * .35, h: r() * TOUR, c: nuance(r) }); occupy(a.x, a.y, 2.5); } }
  for (let k = 0; k < 1800 && chene.length + chene2.length < 215; k++) {
    const x = x0 - 130 + r() * (x1 - x0 + 260), y = y0 - 130 + r() * (y1 - y0 + 260); if (!loin(x, y, 24) || !libre(x, y, 4)) continue;
    const s = .72 + r() * .62; (r() < .5 ? chene : chene2).push({ x, y, z: SOL, s, sy: s * (.9 + r() * .22), h: r() * TOUR, c: nuance(r, 1.2) }); occupy(x, y, 1.2);
  }
  for (let k = 0; k < 900 && buisson.length < 170; k++) { if (Decor.souffle()) yield; const a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 5.5 + r() * 26)); if (!loin(a.x, a.y, HW + 5) || !libre(a.x, a.y, 1.5)) continue; const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) buisson.push({ x: a.x + (r() - .5) * 2.4, y: a.y + (r() - .5) * 2.4, z: SOL, s: .7 + r() * .7, h: r() * TOUR, c: nuance(r, 1.4) }); }
  Flore.demandes(ctx, { buisson });
  if (Decor.souffle()) yield; if (ctx.saison === 'printemps') { // cerisiers en fleurs parmi les chênes et le long de la piste
    const sakura = []; for (let i = chene.length - 1; i >= 0; i--) if (r() < .32) { const q = chene.splice(i, 1)[0], s = .95 + r() * .4; sakura.push({ ...q, s, sy: s, c: nuance(r, .6) }); }
    for (let k = 0; k < 700 && sakura.length < 60 * Math.max(1, T.N / 1500); k++) { const a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 7.5 + r() * 12)), s = .75 + r() * .4; if (!loin(a.x, a.y, HW + 2 + 4.1 * s) || !libre(a.x, a.y, 3.4 * s)) continue; sakura.push({ x: a.x, y: a.y, z: SOL, s, sy: s * (.95 + r() * .15), h: r() * TOUR, c: nuance(r, .6) }); occupy(a.x, a.y, 3); }
    foret(ctx, 'sakura', sakura, { n1: 5, D1: 44, D2: 105, n2: 26, ombres: 16 });
  }
  if (ctx.saison === 'hiver') { // une partie des arbres sont des sapins
    const sapin = []; for (const [L, p, s0] of [[chene2, .45, .62], [chene, .2, .7], [buisson, .16, .26], [peuplier, .3, .8]]) for (let i = L.length - 1; i >= 0; i--) if (r() < p) { const q = L.splice(i, 1)[0], s = s0 * (.7 + r() * .6); sapin.push({ ...q, s, sy: s * (.9 + r() * .25), c: nuance(r, .8) }); }
    // sapins décorés, plus près de la piste
    ctx.S.noel = []; for (let k = 0; k < 600 && ctx.S.noel.length < 12 * Math.max(1, T.N / 1500); k++) { const a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 6.5 + r() * 9)); if (!loin(a.x, a.y, HW + 5.6) || !libre(a.x, a.y, 2.4)) continue; const s = .44 + r() * .16, q = { x: a.x, y: a.y, z: SOL, s, sy: s, h: r() * TOUR }; ctx.S.noel.push(q); sapin.push(q); occupy(a.x, a.y, 3); }
    foret(ctx, 'sapin', sapin, { n1: 6, D1: 46, D2: 85, n2: 26, ombres: 16, balance: .08 });
  }
  if (Decor.souffle()) yield; foret(ctx, 'chene', chene, { n1: 7, D1: 50, n2: 34 }); if (Decor.souffle()) yield; foret(ctx, 'chene2', chene2, { n1: 7, D1: 50, n2: 34 }); if (Decor.souffle()) yield; foret(ctx, 'peuplier', peuplier, { n1: 7, D1: 50, n2: 30, balance: .12 });
  foret(ctx, 'buisson', buisson, { n1: 9, D1: 26, D2: 65, n2: 45, ombres: 30, balance: .4 });
  const g = Flore.garde, z = () => SOL;
  const vert = (e, r, x, y) => { const v = .86 + r() * .3 + .1 * Math.sin(x * .07) * Math.cos(y * .09), j = r() * .22; return new THREE.Color(v * (1 + j), v, v * (.9 - j)); };
  g.hS ||= Flore.herbe(Sim.rng(4), 16, .3, .36, .021, 3, '#33591f', '#5f8040'); g.hL ||= Flore.herbe(Sim.rng(5), 14, .4, .62, .036, 2, '#33591f', '#5f8040', 0); g.pq ||= Flore.fleurs(Sim.rng(6), 4, .24, 8, .066); g.ro ||= Flore.rocher(Sim.rng(8), 4, 3);
  tapis(ctx, 'herbeS', g.hS, yield* semer(ctx, loin, 72000, { min: .72, max: 16, conc: 1.7, s: [.75, .6], h: [.6, .8], z, couleur: vert }), 62, 9500);
  if (Decor.souffle()) yield; tapis(ctx, 'herbeSL', g.hL, yield* semer(ctx, loin, 24000, { min: 2, max: 60, conc: 1.2, s: [.9, .9], h: [.7, .7], z, couleur: vert }), 150, 5000);
  if (Decor.souffle()) yield; const TP = ['#ffffff', '#ffffff', '#fff4f8', '#ffd21f', '#e8412c', '#8f6be0'].map(c => new THREE.Color(c).convertSRGBToLinear());
  tapis(ctx, 'paquerettes', g.pq, yield* semer(ctx, loin, 26000, { min: 1, max: 22, conc: 1.3, s: [.9, .7], bosquet: 1.3, seuil: ctx.saison === 'printemps' ? -.9 : .15, z, couleur: (e, r, x, y) => TP[Math.floor((Math.sin(x * .05 + 2) + Math.cos(y * .06)) * 1.2 + 2.4 + r() * 1.6) % 6] }), 46, 800);
  if (Decor.souffle()) yield; tapis(ctx, 'rochersS', g.ro, yield* semer(ctx, loin, 260, { min: 7, max: 45, conc: 1, s: [.35, .7], z: () => SOL - .05, couleur: (e, r) => { const v = 1 + r() * .4; return new THREE.Color(v, v * .97, v * .9); } }), 130, 60, { incline: 1, rough: .95 });
});

/* ================= col : cèdres, pins, érables, bambous, sous-bois ================= */
Decor.part('touge', 'flore', 80, function* (ctx) {
  const { T, HW, r, at, ground, libre, occupy } = ctx, { foret, tapis, semer, nuance, TOUR } = Flore, [x0, y0, x1, y1] = T.box, loin = Flore.voisinage(T);
  const cedre = [], pin = [], erable = [], bambou = [], buisson = [];
  // Bosquets de bambous au bord de la route
  for (let k = 0; k < 60 && bambou.length < 150; k++) { const s = r() * T.N, c = (r() < .5 ? 1 : -1); for (let i = 0; i < 16; i++) { const a = at(s + (r() - .5) * 26, c * (HW + 4.6 + r() * 9)); if (!loin(a.x, a.y, HW + 4.4) || !libre(a.x, a.y, 1)) continue; const t = .8 + r() * .4; bambou.push({ x: a.x, y: a.y, z: ground(a.x, a.y) - .1, s: t, h: r() * TOUR, c: nuance(r) }); occupy(a.x, a.y, .8); } }
  for (let k = 0; k < 9000 && cedre.length + pin.length + erable.length < 1750; k++) {
    const x = x0 - 170 + r() * (x1 - x0 + 340), y = y0 - 170 + r() * (y1 - y0 + 340); if (!loin(x, y, HW + 5.5) || !libre(x, y, 2.2)) continue;
    const u = r(), q = { x, y, z: ground(x, y) - .25, h: r() * TOUR, s: .8 + r() * .5, c: nuance(r, 1.2) }, bord = !loin(x, y, HW + 22); q.sy = q.s * (.85 + r() * .4);
    if (u < (bord ? .24 : .1)) { if (!loin(x, y, HW + 1 + 3.5 * q.s)) continue; const v = r(); q.c = new THREE.Color(1 + v * .3, .75 + v * 1.1, 1); q.sy = q.s; erable.push(q); } else if (u < (bord ? .42 : .2)) { q.sy = q.s; if (loin(x, y, HW + 1 + 3.9 * q.s)) pin.push(q); } else cedre.push(q);
  }
  for (let k = 0; k < 1500 && buisson.length < 330; k++) { const e = 3.2 + r() * r() * 22, a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + e)); if (!loin(a.x, a.y, HW + 3) || !libre(a.x, a.y, .8)) continue; buisson.push({ x: a.x, y: a.y, z: ground(a.x, a.y) - .06, s: .6 + r() * .7, h: r() * TOUR, c: r() < .2 ? new THREE.Color(2.4, .62, .5) : nuance(r, 1.4) }); }
  Flore.demandes(ctx, { buisson, pin, erable });
  // Printemps : cerisiers partout parmi les cèdres ; automne : la forêt rougeoie
  if (Decor.souffle()) yield; const sakura = [], hetre = [], change = (de, vers, p, k, pres) => { for (let i = de.length - 1; i >= 0; i--) if (r() < p && loin(de[i].x, de[i].y, HW + 1.2 + 4.3 * k)) { const q = de.splice(i, 1)[0], s = k * (.8 + r() * .45); vers.push({ ...q, s, sy: s * (.9 + r() * .2), c: nuance(r, .8) }); } };
  if (ctx.saison === 'printemps') { change(erable, sakura, .55, 1); change(cedre, sakura, .17, 1.15); change(cedre, hetre, .08, .95); }
  if (ctx.saison === 'automne') { change(cedre, erable, .16, 1.2); change(cedre, hetre, .22, 1); }
  if (ctx.saison === 'hiver') change(cedre, hetre, .1, .95);
  // et une haie d'arbres de saison tout près de la route, même sur les longs circuits
  if (ctx.saison === 'printemps' || ctx.saison === 'automne') for (let k = 0, n = 0; k < 2600 && n < 60 * T.N / 1500; k++) { const g = .7 + r() * .45, e = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 1.6 + 4.1 * g + r() * 9)); if (!loin(e.x, e.y, HW + 1 + 4.1 * g) || !libre(e.x, e.y, 3 * g)) continue; n++; occupy(e.x, e.y, 2.6); const v = r(); (ctx.saison === 'printemps' ? sakura : v < .6 ? erable : hetre).push({ x: e.x, y: e.y, z: ground(e.x, e.y) - .25, h: r() * TOUR, s: g, sy: g * (.95 + r() * .15), c: ctx.saison === 'automne' && v < .6 ? new THREE.Color(1 + v * .5, .75 + v * 1.8, 1) : nuance(r, .8) }); }
  foret(ctx, 'sakura', sakura, { n1: 4, D1: 40, D2: 100, n2: 22, ombres: 12 }); foret(ctx, 'chene', hetre, { n1: 3, D1: 42, D2: 100, n2: 16, ombres: 10 });
  if (Decor.souffle()) yield; if (ctx.S.neige) for (let i = bambou.length - 1; i >= 0; i--) if (bambou[i].z > ctx.S.neige - 2) bambou.splice(i, 1); // pas de bambou dans la neige
  if (ctx.S.neige) for (const L of [cedre, pin, erable, bambou, buisson]) for (const q of L) { const k = Math.max(0, Math.min(1, (q.z - ctx.S.neige + 8 + 14 * (r() - .5)) / 22)); if (k) q.c = q.c.clone().lerp(new THREE.Color(3.4, 3.1, 5.2), k * .8); }
  foret(ctx, 'cedre', cedre, { n1: 9, D1: 40, D2: 85, n2: 25, ombres: 14, balance: .1 });
  if (Decor.souffle()) yield; foret(ctx, 'pin', pin, { n1: 4, D1: 40, D2: 100, n2: 16, ombres: 10 }); if (Decor.souffle()) yield; foret(ctx, 'erable', erable, { n1: 5, D1: 40, D2: 100, n2: 24, ombres: 12 }); if (Decor.souffle()) yield; foret(ctx, 'bambou', bambou, { n1: 6, D1: 30, D2: 85, n2: 32, ombres: 14, balance: .22 });
  if (Decor.souffle()) yield; foret(ctx, 'buisson', buisson, { n1: 8, D1: 22, D2: 48, n2: 32, ombres: 0, balance: .4 });
  // Le talus de terre borde la route au-dessus du terrain : l'herbe suit le plus haut des deux
  if (Decor.souffle()) yield; const sol = (x, y, e, i) => Math.max(ground(x, y), T.Z[i] + (e < 1.6 ? -.12 * e / 1.6 : -.12 - (e - 1.6) * .855)) - .03, g = Flore.garde;
  const vert = (e, r, x, y) => { const v = .8 + r() * .4, j = r() ** 2 * .7 + .12 * Math.sin(x * .1 + y * .07); return new THREE.Color(v * (1 + j), v, v * (.95 - j * .3)); };
  g.hT ||= Flore.herbe(Sim.rng(14), 13, .5, .36, .023, 3, '#1b2e0e', '#64803a', 1); g.hTL ||= Flore.herbe(Sim.rng(15), 14, .6, .62, .04, 2, '#1b2e0e', '#5a7434'); g.fo ||= Flore.fougere(Sim.rng(16)); g.li ||= Flore.litiere(Sim.rng(17), 22, .9); g.roT ||= Flore.rocher(Sim.rng(18), 4, 3); g.flT ||= Flore.fleurs(Sim.rng(19), 4, .42, 6, .085);
  tapis(ctx, 'herbeT', g.hT, yield* semer(ctx, loin, 70000, { min: .75, max: 13, conc: 1.8, s: [.75, .6], h: [.6, .8], z: sol, couleur: vert }), 50, 6000);
  if (Decor.souffle()) yield; tapis(ctx, 'herbeTL', g.hTL, yield* semer(ctx, loin, 34000, { min: 1.5, max: 42, conc: 1.2, s: [.9, .8], h: [.7, .7], z: sol, couleur: vert }), 115, 3800);
  if (Decor.souffle()) yield; tapis(ctx, 'fougeres', g.fo, yield* semer(ctx, loin, 15000, { min: 1.5, max: 18, conc: 1.3, s: [.7, .7], bosquet: 2, seuil: -.1, z: sol, couleur: (e, r) => nuance(r, 1.5) }), 42, 340);
  if (Decor.souffle()) yield; tapis(ctx, 'fleursT', g.flT, yield* semer(ctx, loin, 9000, { min: .9, max: 9, conc: 1.2, s: [.9, .6], bosquet: 4, seuil: .5, z: sol, couleur: (e, r) => r() < .6 ? new THREE.Color(.55, .5, .7) : new THREE.Color(.7, .22, .33) }), 40, 500);
  const pose = yield* semer(ctx, loin, 13000, { min: 1.15, max: 12, conc: 1.3, s: [.8, .6], bosquet: .4, seuil: -.3, z: (...a) => sol(...a) + .045, couleur: (e, r) => nuance(r, 1) });
  if (Decor.souffle()) yield; for (const q of erable) if (!loin(q.x, q.y, HW + 25)) for (let i = 0; i < 7; i++) { const a = r() * TOUR, d = Math.sqrt(r()) * 3.4 * q.s, x = q.x + Math.cos(a) * d, y = q.y + Math.sin(a) * d; if (!loin(x, y, HW + 3)) continue; pose.P.push(x, y, ground(x, y) + .03, a, 1.1, 1.1); pose.C.push(1.3, .8, .8); }
  tapis(ctx, 'litiere', g.li, pose, 40, 420);
  tapis(ctx, 'rochersT', g.roT, yield* semer(ctx, loin, 1500, { min: 3.4, max: 40, conc: 1.5, s: [.4, 1.1], z: (x, y) => ground(x, y) - .12, couleur: (e, r) => { const v = .8 + r() * .5; return new THREE.Color(v, v, v * 1.04); } }), 95, 55, { incline: 1, rough: .95 });
});

/* ================= Tokyo : arbres de rue et bacs demandés par les autres morceaux ================= */
Decor.part('tokyo', 'flore', 80, ctx => Flore.demandes(ctx));
