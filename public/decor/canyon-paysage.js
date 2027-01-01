/* Paysage du canyon : terrain en tuiles, falaises stratifiées, gorge et rivière, arches, aiguilles, route, horizon, ciel.
   Repère du décor : (x, y) au sol, altitude z ; dans three : (x, z, -y).

   Principe : un plan (tiré au hasard, propre au circuit) dit pour chaque mètre et chaque côté s'il y a un mur (+1), une
   plaine (0) ou le vide (-1). Ce plan donne un potentiel P(x, y) ; les falaises sont les lignes de niveau de ce potentiel,
   toujours tenues à distance de la route. Le terrain (tuiles) saute d'un étage à l'autre juste derrière ces lignes, et une
   vraie paroi sculptée, couche par couche, est dressée devant.

   Interface pour les autres morceaux (posée par le morceau 'terrain', avant tous les autres) :
   - ctx.setGround(f) : altitude exacte du sol affiché, accotements compris (pas le dessus des parois).
   - S.canyon.zone(s, cote) : 1 mur, 0 plaine, -1 vide, au mètre s, cote = +1 gauche ou -1 droite.
   - S.canyon.falaise(x, y) : distance (m) à la falaise la plus proche, 26 au plus ; poser un objet si > son rayon + 5.
   - S.canyon.gorge(x, y) : vrai au fond ou au bord de la gorge. S.canyon.eau : altitude de la rivière.
   - S.canyon.ombre(x, y, z) : 1 au soleil, 0 dans l'ombre des falaises. */
(() => {
  const borne = (v, a, b) => v < a ? a : v > b ? b : v;
  const doux = (a, b, v) => { const t = borne((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  /* ---------- bruit : table fixe, donc même paysage à chaque partie ---------- */
  const TAB = new Float32Array(65536);
  { const h = Sim.rng(9127); for (let i = 0; i < 65536; i++) TAB[i] = h(); }
  function bruit(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g);
    const a = (j & 255) << 8, b = (j + 1 & 255) << 8, c = i & 255, d = i + 1 & 255;
    return (TAB[a | c] * (1 - f) + TAB[a | d] * f) * (1 - g) + (TAB[b | c] * (1 - f) + TAB[b | d] * f) * g;
  }
  const fbm = (x, y, n) => { let v = 0, a = .5, s = 0; for (let k = 0; k < n; k++) { v += a * bruit(x, y); s += a; a *= .5; const t = x * 1.62 + y * 1.18 + 7.3; y = y * 1.62 - x * 1.18 + 3.1; x = t; } return v / s; };

  /* ---------- couches de roche : la même table sert aux saillies des parois et aux couleurs du shader ---------- */
  const Z0 = -130, Z1 = 170; // altitudes couvertes par la table
  const COUCHES = []; // { z : base, e : épaisseur, p : saillie -1..1, c : couleur linéaire }
  {
    const q = Sim.rng(515), C = ['#a04e34', '#b0603f', '#8d4330', '#bd7550', '#a85a3c', '#7d3a2b', '#b56a46', '#cf9a74', '#98492f', '#ac5c3e', '#a5533a'];
    let z = Z0, n = 0; while (z < Z1) { const dur = n % 2 ? .35 + q() * .65 : -.2 - q() * .7, e = dur > 0 ? 2.2 + q() * 4.4 : .9 + q() * 1.9; COUCHES.push({ z, e, p: dur, c: new THREE.Color(C[Math.floor(q() * C.length)]).convertSRGBToLinear() }); z += e; n++; }
  }
  const pli = (x, y) => 3.2 * Math.sin(x * .0062 + 1) + 2.6 * Math.sin(y * .0081 + x * .002); // ondulation des couches (identique dans le shader)
  const PLI = 'float pli(vec2 p){return 3.2*sin(p.x*.0062+1.)+2.6*sin(p.y*.0081+p.x*.002);}\n';

  /* ---------- textures (créées une fois) ---------- */
  let textures = null;
  const outils = () => textures || Decor.fini(forger());
  function* forger() {
    if (textures) return textures;
    const N = 256, A = new Uint8Array(N * N * 4), G = new Uint8Array(N * N * 4), S = new Uint8Array(N * N * 4), roche = new Float32Array(N * N), sable = new Float32Array(N * N);
    const maille = (u, v, p, d) => { const x = u * p, y = v * p, i = x | 0, j = y | 0; let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g); const t = (a, b) => TAB[((b % p + d) & 255) << 8 | (a % p + d * 3 & 255)]; return mix(mix(t(i, j), t(i + 1, j), f), mix(t(i, j + 1), t(i + 1, j + 1), f), g); };
    const somme = (u, v, p, d, n, arete) => { let r = 0, a = .5, s = 0; for (let k = 0; k < n; k++) { let b = maille(u, v, p << k, d + k * 17); if (arete) { b = 1 - Math.abs(b * 2 - 1); b *= b; } r += b * a; s += a; a *= .52; } return r / s; };
    const etire = v => borne((v - .5) * 1.75 + .5, 0, 1) * 255;
    for (let j = 0; j < N; j++) { if (Decor.souffle()) yield; for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N, k = j * N + i, c = somme(u, v, 5, 40, 5, true);
      A[k * 4] = etire(somme(u, v, 4, 3, 5)); A[k * 4 + 1] = borne(c * 1.25, 0, 1) * 255; A[k * 4 + 2] = maille(u, v, 64, 9) * 150 + TAB[k] * 105; A[k * 4 + 3] = etire(somme(u, v, 6, 91, 4));
      roche[k] = c * .7 + somme(u, v, 24, 130, 2) * .3;
      // rides du vent, un peu tordues, et gravillons
      const on = Math.sin((v * 14 + somme(u, v, 4, 60, 3) * 2.2) * 6.2832), gr = TAB[(k * 7 + 31) & 65535] > .965 ? .8 : 0; sable[k] = on * .22 + .3 + maille(u, v, 128, 5) * .22 + gr * .5;
    } }
    const pente = (src, D, force) => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = src[j * N + (i + 1 & 255)] - src[j * N + (i - 1 & 255)], y = src[(j + 1 & 255) * N + i] - src[(j - 1 & 255) * N + i]; D[k * 4] = borne(128 - x * force, 0, 255); D[k * 4 + 1] = borne(128 - y * force, 0, 255); D[k * 4 + 2] = borne(src[k], 0, 1) * 220; D[k * 4 + 3] = 255; } };
    pente(roche, G, 420); pente(sable, S, 230);
    const carte = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
    // couleur des couches selon l'altitude ; alpha = dureté
    const L = 1024, B = new Uint8Array(4 * L * 4); let n = 0;
    for (let k = 0; k < L; k++) {
      const z = Z0 + (Z1 - Z0) * (k + .5) / L; while (n < COUCHES.length - 1 && COUCHES[n].z + COUCHES[n].e < z) n++;
      const q = COUCHES[n], f = .84 + .32 * TAB[k * 3 + 700] + .1 * Math.sin(z * 9), t = q.p > 0 ? 1.06 : .74;
      for (let x = 0; x < 4; x++) { const i = (k * 4 + x) * 4; B[i] = borne(Math.sqrt(q.c.r * f * t), 0, 1) * 255; B[i + 1] = borne(Math.sqrt(q.c.g * f * t), 0, 1) * 255; B[i + 2] = borne(Math.sqrt(q.c.b * f * t), 0, 1) * 255; B[i + 3] = (q.p * .5 + .5) * 255; }
    }
    const strate = carte(B, 4, L); strate.wrapT = THREE.ClampToEdgeWrapping;
    return textures = { bruit: { value: carte(A, N, N) }, roche: { value: carte(G, N, N) }, sable: { value: carte(S, N, N) }, strate: { value: strate }, temps: Decor.time, ombre: { value: null }, boite: { value: new THREE.Vector4() }, soleil: { value: new THREE.Vector3(-.8, .3, .4) }, eau: { value: -40 } };
  }

  /* ---------- morceaux de shader communs ---------- */
  const TETE = Saison.GLSL_GOUT + 'uniform float uNeige_,uPrintemps;'+'uniform sampler2D uBruit,uRoche,uSable,uStrate,uOmbre;uniform float uT;uniform vec3 uSol;uniform vec4 uBoite;\n' + PLI + `
    // Perspective aérienne : poussière dorée face au soleil, mauve de l'autre côté
    vec3 teinteAir(vec3 v){float m=max(0.,dot(v.xz/max(length(v.xz),1e-5),normalize(uSol.xz)));return gout(mix(mix(vec3(.43,.35,.40),vec3(.79,.53,.39),smoothstep(-.1,.75,m)),vec3(1.02,.64,.37),pow(m,5.)));}
    vec3 brume(vec3 c,vec3 w){vec3 e=w-cameraPosition;float d=length(e);float a=1.-exp(-max(0.,d-40.)/1500.);a*=mix(1.,.75,smoothstep(0.,260.,w.y));return mix(c,teinteAir(e),a);}
    // ombre portée des falaises, calculée une fois pour tout le paysage ; y = occlusion du fond des gorges
    vec2 ombreSol(vec3 p,vec3 n){vec2 uv=(p.xz+n.xz*5.-uBoite.xy)*uBoite.zw;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return vec2(1.);
      vec4 t=texture2D(uOmbre,uv);float h=t.r*300.-130.;return vec2(smoothstep(-2.2,2.6,p.y+1.2+n.y-h),clamp(1.-(t.g*300.-130.-p.y)*.016,.42,1.));}\n`;
  const FIN = '\n#include <encodings_fragment>\n';
  const uniformes = tx => ({ uBruit: tx.bruit, uRoche: tx.roche, uSable: tx.sable, uStrate: tx.strate, uOmbre: tx.ombre, uT: tx.temps, uSol: tx.soleil, uBoite: tx.boite, uEau: tx.eau, uGout: Saison.u.gout, uNeige_: Saison.u.neige, uPrintemps: Saison.u.printemps });
  const matieres = {}, matiere = (nom, f) => matieres[nom] || (matieres[nom] = f());
  const shader = (tx, o) => { const m = new THREE.ShaderMaterial({ fog: false, ...o }); m.uniforms = { ...uniformes(tx), ...(o.uniforms || {}) }; m.fragmentShader = TETE + o.fragmentShader; return m; };
  function geometrie(attributs, index) { const g = new THREE.BufferGeometry(); for (const k in attributs) g.setAttribute(k, new THREE.BufferAttribute(attributs[k][0], attributs[k][1])); if (index) g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }
  // Ombre des falaises et brume, ajoutées à une matière standard
  const ECLAIRAGE = s => s.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec2 om=ombreSol(vMonde,NM);om.x*=smoothstep(-.06,.16,dot(NM,normalize(uSol+vec3(0.,.22,0.)))); // une face tournée à l'opposé du soleil reste à l'ombre
      reflectedLight.directDiffuse*=om.x;reflectedLight.directSpecular*=om.x;
      reflectedLight.indirectDiffuse*=mix(vec3(.80,.84,1.12),vec3(1.),om.x)*om.y;reflectedLight.indirectSpecular*=om.y*(.4+.6*om.x);`)
    .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb=brume(gl_FragColor.rgb,vMonde);\n#include <tonemapping_fragment>').replace('#include <fog_fragment>', '');

  /* Matière du sol, des parois et des rochers. Attribut creux : -.5..1 (renfoncement), 2 et plus : accotement de gravier. */
  function matiereSol(tx) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .38 }); m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniformes(tx));
      s.vertexShader = 'attribute float creux;varying vec3 vMonde,vNorm;varying float vCreux;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wq=vec4(transformed,1.);vCreux=creux;vNorm=objectNormal;
        #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;vNorm=mat3(instanceMatrix)*objectNormal;
        #endif
        vMonde=(modelMatrix*wq).xyz;`);
      s.fragmentShader = 'varying vec3 vMonde,vNorm;varying float vCreux;vec3 NM;\n' + TETE + ECLAIRAGE(s.fragmentShader
        .replace('#include <map_fragment>', `
          vec3 P=vMonde,N0=length(vNorm)>1e-6?normalize(vNorm):vec3(0.,1.,0.);NM=N0;float dCam=length(P-cameraPosition),pres=smoothstep(75.,8.,dCam),loin=smoothstep(60.,420.,dCam);
          vec3 Ng=cross(dFdx(P),dFdy(P));float lg0=length(Ng);vec3 cote=abs(N0);if(lg0>1e-9)cote=mix(abs(Ng)/lg0,cote,.35+.65*smoothstep(60.,160.,dCam));float axe=smoothstep(.38,.62,cote.x/(cote.x+cote.z+1e-4));vec2 uvc=axe>.5?P.zy:P.xy;
          vec4 grand=texture2D(uBruit,P.xz*.0043),moyen=texture2D(uBruit,P.xz*.031),fin=texture2D(uBruit,P.xz*.19);
          vec4 rc=mix(texture2D(uRoche,P.xy*.105),texture2D(uRoche,P.zy*.105),axe),rf=mix(texture2D(uRoche,P.xy*.47+.3),texture2D(uRoche,P.zy*.47+.3),axe),rg=mix(texture2D(uRoche,P.xy*.027+.6),texture2D(uRoche,P.zy*.027+.6),axe);
          float plat=smoothstep(.40,.66,cote.y);rc=mix(rc,texture2D(uRoche,P.xz*.105),plat);rf=mix(rf,texture2D(uRoche,P.xz*.47+.3),plat);
          float gravier=smoothstep(1.5,2.5,vCreux),creux=vCreux>1.5?0.:vCreux;
          // couches de roche
          float za=P.y+pli(vec2(P.x,-P.z))+(rg.b-.4)*.9+(rc.b-.4)*.35;
          vec4 st=texture2D(uStrate,vec2(.5,(za+130.)/300.));vec3 cRoche=st.rgb*st.rgb;
          cRoche=mix(cRoche,vec3(.36,.135,.072)*(.72+.5*st.a),.55*smoothstep(.42,.66,texture2D(uBruit,vec2((P.x+P.z)*.006,P.y*.011)+.21).a)); // par endroits les bancs se fondent en une seule masse de grès
          // lits fins à l'intérieur de chaque banc
          float lam=texture2D(uBruit,vec2(za*.35+rg.r*.12,.13+(P.x+P.z)*.0012)).r;cRoche*=mix(1.,.72+.56*lam,.4+.6*smoothstep(260.,30.,dCam));
          cRoche*=mix(vec3(.86,.80,.78),vec3(1.12,1.08,1.02),grand.r)*(.55+.75*rc.b+.35*rg.b)*mix(1.,.62+.75*rf.b,pres);
          // vernis du désert : coulures sombres verticales, et fissures
          vec2 cu=vec2((axe>.5?P.z:P.x)*.085,P.y*.0075+grand.a);float coul=texture2D(uBruit,cu).g*.65+texture2D(uBruit,cu*vec2(3.1,1.6)+.4).g*.35;
          cRoche=mix(cRoche,cRoche*vec3(.46,.42,.44),smoothstep(.45,.85,coul)*.62*smoothstep(.35,.8,st.a+.25));
          // fentes verticales qui découpent les bancs durs, grain du grès de tout près, traînées de poussière claire sous les replats
          float lf=(axe>.5?P.z:P.x)+P.y*.12+(rg.r-.5)*2.2,fente=abs(texture2D(uBruit,vec2(lf*.026,.37+za*.004)).a-.5);cRoche*=mix(.38,1.,smoothstep(.0,.03+.02*rc.b,fente+(1.-st.a)*.05));
          vec4 gr=mix(texture2D(uRoche,P.xy*1.9),texture2D(uRoche,P.zy*1.9),axe);gr=mix(gr,texture2D(uRoche,P.xz*1.9),plat);float tout=smoothstep(26.,5.,dCam);cRoche*=mix(1.,.66+.72*gr.b,tout);
          cRoche=mix(cRoche,vec3(.50,.33,.22)*(.6+.5*rc.b),smoothstep(.55,.85,texture2D(uBruit,cu*vec2(1.7,1.2)+.71).r)*.34);
          cRoche=mix(vec3(dot(cRoche,vec3(.3,.6,.1)))*vec3(1.12,1.,.88),cRoche,.8);
          cRoche*=1.-.45*smoothstep(.16,.0,rf.b)*pres;
          float falaise=smoothstep(.17,.36,1.-N0.y+(moyen.a-.5)*.14+(rc.b-.45)*.12)*(1.-gravier);
          // sable, cailloutis, croûte d'argile
          vec4 sa=texture2D(uSable,P.xz*.21),sb=texture2D(uSable,P.zx*.047+.3);
          vec3 cSable=mix(vec3(.36,.165,.090),vec3(.50,.27,.155),grand.r*.7+moyen.r*.4);
          cSable=mix(cSable,vec3(.27,.105,.060),smoothstep(.48,.75,grand.a)*.75);
          cSable*=(.78+.34*fin.r)*(.80+.36*sa.b)*(.88+.24*sb.b);
          float caill=smoothstep(.46,.86,moyen.a*.7+fin.a*.3+creux*.3);vec3 cGrav=mix(vec3(.20,.085,.05),vec3(.55,.36,.24),smoothstep(.35,.65,texture2D(uBruit,P.xz*1.3+.2).b))*(.35+.95*texture2D(uRoche,P.xz*.6).b);
          cSable=mix(cSable,cGrav,caill*mix(.6,.28,loin));
          // gravier clair du bord de route
          vec4 gb=texture2D(uRoche,P.xz*1.1),gc=texture2D(uBruit,P.xz*1.7);vec3 cBord=mix(vec3(.20,.125,.09),vec3(.50,.38,.29),gc.b)*(.35+1.05*gb.b);
          cSable=mix(cSable,cBord,gravier*clamp(3.4-vCreux,0.,1.)*.92);
          // printemps : le désert fleurit par nappes orange, jaunes et violettes
          if(uPrintemps>.5){vec4 fa=texture2D(uBruit,P.xz*.0117+.2),fb=texture2D(uBruit,P.xz*.9),fc=texture2D(uBruit,P.xz*2.3+.4);float na=smoothstep(.44,.66,fa.r*.75+moyen.r*.3)*(1.-gravier*.85);
            vec3 fl=mix(mix(vec3(.95,.36,.03),vec3(.95,.70,.06),smoothstep(.4,.6,fa.a)),vec3(.46,.20,.66),smoothstep(.55,.68,grand.r));float pt=mix(smoothstep(.52,.68,fb.b*.55+fc.b*.45),.42,smoothstep(12.,60.,dCam));
            cSable=mix(cSable,vec3(.13,.19,.055)*(.6+.8*fb.a),na*.72);cSable=mix(cSable,fl*(.7+.5*fc.r),na*pt*.85);}
          // sable déposé sur les replats des parois
          float dep=smoothstep(.55,.85,N0.y+(fin.r-.5)*.3);cRoche=mix(cRoche,cSable*.95,dep*.75);
          diffuseColor.rgb=mix(cSable,cRoche,falaise)*(1.-.5*clamp(creux,-.25,1.));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.96,.80,falaise*(1.-dep));')
        .replace('#include <normal_fragment_maps>', `
          vec2 h2=(rc.xy*2.-1.)*1.25+(rg.xy*2.-1.)*.8+(rf.xy*2.-1.)*pres*.9+(gr.xy*2.-1.)*tout*.7;h2*=mix(1.,.55,loin);
          vec3 pente=mix(mix(vec3(h2.x,h2.y,0.),vec3(0.,h2.y,h2.x),axe),vec3(h2.x,0.,h2.y),plat)*falaise;
          vec2 s2=(sa.xy*2.-1.)*.55*mix(1.,.15,loin)+(sb.xy*2.-1.)*.5+(texture2D(uRoche,P.xz*.6).xy*2.-1.)*caill*pres*.8+(gb.xy*2.-1.)*gravier*pres*1.1;
          pente+=vec3(s2.x,0.,s2.y)*(1.-falaise);
          normal=normalize((viewMatrix*vec4(normalize(N0+pente),0.)).xyz);`));
    };
    m.customProgramCacheKey = () => 'sol-canyon'; return m;
  }

  /* ================================ PLAN ================================ */
  // Suite de passages tirée au hasard : murs, vide, plaine, pour chaque côté de la route
  function faire_plan(T, HW) {
    const N = T.N; let g = 7; for (const c of T.id) g = g * 31 + c.charCodeAt(0) & 0xffff; const q = Sim.rng(g + 5), G = new Float32Array(N), D = new Float32Array(N), fin = T.open ? T.fin - 20 : N - 90;
    const zones = [], suite = ['defile', 'corniche', 'plaine', 'corniche', 'mur', 'defile', 'balcon', 'plaine']; let i = 75, n = Math.floor(q() * 3), droit = true;
    while (i < fin - 40) {
      let genre = suite[n++ % suite.length]; const longueur = { defile: 110 + q() * 90, corniche: 150 + q() * 130, plaine: 90 + q() * 110, mur: 90 + q() * 80, balcon: 120 + q() * 110 }[genre] * (T.N > 3500 ? 1.35 : T.N < 1800 ? .8 : 1), a = i, b = Math.min(fin, i + longueur | 0);
      let k = 0, km = 0; for (let j = a; j < b; j += 3) { k += T.K[j]; if (Math.abs(T.K[j]) > Math.abs(km)) km = T.K[j]; }
      const s = Math.abs(km) > .008 ? -Math.sign(km) : q() < .5 ? 1 : -1; // le vide est à l'extérieur du virage
      const [g1, d1] = { defile: [1, 1], corniche: s > 0 ? [-1, 1] : [1, -1], plaine: [0, 0], mur: s > 0 ? [0, 1] : [1, 0], balcon: s > 0 ? [-1, .1] : [.1, -1] }[genre];
      for (let j = a; j < b; j++) { G[j] = g1; D[j] = d1; } zones.push({ genre, a, b, cote: s }); i = b;
    }
    if (T.open) for (let j = 0; j < N; j++) if (j > T.fin + 70 && j <= T.coupe || j > T.coupe && j < N - 26) G[j] = D[j] = 1; // les deux bouts : cirque de roche
    const lisser = A => { const w = 16, o = new Float32Array(N), bas = T.open ? T.coupe + 1 - N : -1e9, haut = T.open ? T.coupe : 1e9; for (let i = 0; i < N; i++) { let v = 0, n = 0; const c = T.open && i > T.coupe ? i - N : i; for (let k = -w; k <= w; k += 2) { const j = borne(c + k, bas, haut); v += A[((j % N) + N) % N]; n++; } o[i] = v / n; } return o; };
    return { G: lisser(lisser(G)), D: lisser(lisser(D)), zones, graine: g };
  }

  /* ================================ CHAMPS ================================ */
  /* Tout ce qui décrit le relief en un point. Étages : 1 plateau, 2 second gradin, 3 bord de la gorge, 4 fond de la gorge. */
  function* champs(ctx, plan) {
    const { T, HW } = ctx, N = T.N, [bx0, by0, bx1, by1] = T.box, M = 640, TUILE = 80;
    const x0 = Math.floor((bx0 - M) / TUILE) * TUILE, y0 = Math.floor((by0 - M) / TUILE) * TUILE, nx = Math.ceil((bx1 + M - x0) / TUILE), ny = Math.ceil((by1 + M - y0) / TUILE), LX = nx * TUILE, LY = ny * TUILE;
    let zm = 0, zmin = 1e9; for (let i = 0; i < N; i++) { zm += T.Z[i]; zmin = Math.min(zmin, T.Z[i]); } zm /= N;
    const fond = zmin - 58, ox = (plan.graine % 97) * 3.1, oy = (plan.graine % 61) * 2.7;
    // 1. grille large : altitude moyenne de la route, distance, potentiel du plan
    const g = Math.max(12, Math.sqrt(LX * LY / 36000)), gw = Math.ceil(LX / g) + 2, gh = Math.ceil(LY / g) + 2, base = new Float32Array(gw * gh), dist = new Float32Array(gw * gh), pot = new Float32Array(gw * gh), saut = N > 3000 ? 12 : 8;
    for (let j = 0; j < gh; j++) { if (Decor.souffle()) yield; for (let i = 0; i < gw; i++) {
      const x = x0 + i * g, y = y0 + j * g; let a = 0, b = 0, c = 0, m = 1e12;
      for (let k = 0; k < N; k += saut) { const dx = x - T.X[k], dy = y - T.Y[k], d = dx * dx + dy * dy, w = 1 / ((d + 150) * (d + 150)), e = borne((T.TX[k] * dy - T.TY[k] * dx) / 9, -1, 1); a += T.Z[k] * w; c += (plan.G[k] * (1 + e) + plan.D[k] * (1 - e)) * .5 * w; b += w; if (d < m) m = d; }
      const d = Math.sqrt(m), q = j * gw + i, bord = Math.min(x - x0, y - y0, x0 + LX - x, y0 + LY - y), l = doux(60, 230, bord);
      base[q] = mix(zm - 4, a / b, doux(M, 120, d)); dist[q] = d;
      const libre = (fbm(x / 430 + ox, y / 430 + oy, 3) - .5) * 5.2;
      pot[q] = mix(c / b * (c < 0 ? 1.4 : 1), libre, doux(c < 0 ? 120 : 70, c < 0 ? 330 : 250, d)) * l;
    } }
    const lire = (F, x, y) => { const u = borne((x - x0) / g, 0, gw - 1.001), v = borne((y - y0) / g, 0, gh - 1.001), i = u | 0, j = v | 0, f = u - i, h = v - j, k = j * gw + i; return (F[k] * (1 - f) + F[k + 1] * f) * (1 - h) + (F[k + gw] * (1 - f) + F[k + gw + 1] * f) * h; };
    // 2. indice de la route la plus proche, à moins de 46 m
    const c5 = 5, w5 = Math.ceil(LX / c5) + 1, h5 = Math.ceil(LY / c5) + 1, prox = new Int32Array(w5 * h5).fill(-1), pd = new Float32Array(w5 * h5).fill(1e9), RAY = 46;
    for (let k = 0; k < N; k += 3) { const px = T.X[k], py = T.Y[k], i0 = Math.ceil((px - RAY - x0) / c5), i1 = Math.floor((px + RAY - x0) / c5), j0 = Math.ceil((py - RAY - y0) / c5), j1 = Math.floor((py + RAY - y0) / c5); for (let j = j0; j <= j1; j++) { const dy = y0 + j * c5 - py; for (let i = i0; i <= i1; i++) { const dx = x0 + i * c5 - px, d = dx * dx + dy * dy, c = j * w5 + i; if (d < pd[c] && d < RAY * RAY) { pd[c] = d; prox[c] = k; } } } }
    const A = { d: 0, zr: 0, i: -1, f1: 0, f2: 0, f3: 0, f4: 0, g: 0, cote: 0 }; // dernier point évalué
    function proche(x, y) { // distance à l'axe, altitude de la chaussée, côté
      const c = Math.round((y - y0) / c5) * w5 + Math.round((x - x0) / c5); let k = prox[c]; if (!(k >= 0)) { A.i = -1; A.d = Math.max(RAY - 6, lire(dist, x, y)); return; }
      for (let n = 0; n < 2; n++) { const e = Math.round((x - T.X[k]) * T.TX[k] + (y - T.Y[k]) * T.TY[k]); if (!e) break; let j = k + borne(e, -6, 6); if (T.open) { if (k <= T.coupe) j = Math.min(j, T.coupe); else j = Math.max(j, T.coupe + 1); } k = ((j % N) + N) % N; }
      const dx = x - T.X[k], dy = y - T.Y[k], u = borne(dx * T.TX[k] + dy * T.TY[k], -1, 1); A.i = k; A.d = Math.hypot(dx, dy); A.cote = T.TX[k] * dy - T.TY[k] * dx;
      const v = T.open && (u > 0 ? k === T.coupe : k === T.coupe + 1) ? k : (k + (u > 0 ? 1 : N - 1)) % N; A.zr = T.Z[k] + (T.Z[v] - T.Z[k]) * Math.abs(u);
    }
    // f > 0 : à l'intérieur de l'étage, en mètres environ
    function etages(x, y) {
      proche(x, y); const d = A.d, n1 = bruit(x / 34 + 7, y / 34), n2 = bruit(x / 13, y / 13 + 9), pl = lire(pot, x, y), P = pl + (n1 - .5) * .5 + (n2 - .5) * .2, dm = HW + 9 + (n1 * .7 + n2 * .3) * 5;
      A.fr = Math.min((-pl - .80) * 90, d - HW - 27 + (n1 - .5) * 22); // lit de la rivière
      A.P = P; A.f1 = Math.min((P - .46) * 25, d - dm); A.f2 = Math.min((P - .84) * 25 + (n2 - .5) * 8, d - dm - 11 - n1 * 16);
      A.f3 = Math.min((-P - .44) * 25, d - HW - 7.8 - n1 * 3 - n2 * 1.4); A.f4 = Math.min((-P - .74) * 25 + (n2 - .5) * 8, d - dm - 8 - n1 * 13);
    }
    // Routes qui se croisent : le terrain passe sous toutes les chaussées, pas seulement sous la plus proche
    const autres = new Map(); if (T.dessus) { const C = 8, G = new Map(), m = HW + 2.4; for (let k = 0; k < N; k++) { const c = Math.floor(T.X[k] / C) * 8192 + Math.floor(T.Y[k] / C); G.has(c) ? G.get(c).push(k) : G.set(c, [k]); }
      const R = Math.ceil((m + C) / C); for (let k = 0; k < N; k += 4) { const a = Math.floor(T.X[k] / C), b = Math.floor(T.Y[k] / C); for (let u = -R; u <= R; u++) for (let v = -R; v <= R; v++) { const c = (a + u) * 8192 + b + v; if (autres.has(c)) continue; const L = []; for (let p = -R; p <= R; p++) for (let q = -R; q <= R; q++) { const l = G.get((a + u + p) * 8192 + b + v + q); if (l) L.push(...l); } let bas = 1e9, haut = -1e9; for (const i of L) { bas = Math.min(bas, i); haut = Math.max(haut, i); } autres.set(c, haut - bas > 60 && L.length ? L : null); } } }
    const plafond = (x, y, z) => { const L = autres.get(Math.floor(x / 8) * 8192 + Math.floor(y / 8)); if (!L) return z; for (const k of L) { const dx = x - T.X[k], dy = y - T.Y[k]; if (Math.abs(dx * T.TX[k] + dy * T.TY[k]) < 1.3 && Math.abs(dy * T.TX[k] - dx * T.TY[k]) < HW + 2.2 && z > T.Z[k] - .6) z = T.Z[k] - .6; } return z; };
    // Altitude du terrain. c : taille de maille (le saut est caché derrière la paroi) ; force : étage dont on impose l'état
    function haut(x, y, c, force = 0, val = 0) {
      etages(x, y); const { d, f1, f2, f3, f4 } = A, b = lire(base, x, y); let z = b;
      if (A.i >= 0) z = mix(A.zr, b, doux(HW + 5, HW + 24, d));
      const a1 = c > 2 ? c * .7 : 2.3, b1 = c > 2 ? c * 1.35 : 4.5, a3 = c > 2 ? -b1 : -2.7, b3 = c > 2 ? -a1 : -.7, s1 = force === 1 ? val : doux(a1, b1, f1), s2 = force === 2 ? val : doux(a1, b1, f2), s3 = force === 3 ? val : doux(a3, b3, f3), s4 = force === 4 ? val : doux(a3, b3, f4);
      if (d < HW + 4.2) { const q = d < HW + 2 ? -.6 : mix(-.6, -.1, borne((d - HW - 2) / 1.3, 0, 1)); return plafond(x, y, z + q); }
      const l = d - HW - 4.2;
      // dunes, bosses, petits ravins à sec
      z += -.1 + doux(2, 40, l) * (fbm(x / 58, y / 58, 2) - .5) * 9 + doux(0, 10, l) * (bruit(x / 8.5, y / 8.5) - .5) * .9;
      if (s1 > 0 || s3 > 0 || f1 > -13 || f3 > -13) {
        if (f1 > -13 && s1 < 1) { const t = Math.min(1, (13 + f1) / 13); z += t * t * (1.2 + 5.5 * bruit(x / 21 + 3, y / 21)) * doux(0, 9, l); } // éboulis au pied
        if (s1) z += s1 * (15 + 27 * bruit(x / 210 + ox, y / 210) + (bruit(x / 26, y / 26) - .5) * 2);
        if (f1 > 0 && s2 < .5 && f2 > -14) z += s1 * (14 + f2) / 14 * 2.5;
        if (s2) z += s2 * (13 + 30 * bruit(x / 260 + 4, y / 260 + oy));
        if (s3) { const banc = fond + 34 + 9 * bruit(x / 90, y / 90); z = mix(z, banc, s3); if (!s4 && f4 > -16) z += s3 * ((16 + f4) / 16) * 2; }
        if (s4) { const lit = doux(0, 15, A.fr), eb = f4 < 15 ? (15 - f4) / 15 : 0; z = mix(z, fond + 7 + eb * eb * 9 * (.4 + bruit(x / 17, y / 17)) - lit * 9.5 + (bruit(x / 12, y / 12) - .5) * 1.6, s4); }
      }
      return plafond(x, y, z);
    }
    return { x0, y0, nx, ny, LX, LY, TUILE, A, etages, haut, lire, dist, base, proche, fond, eau: fond + 1.6, zm, w5, h5, c5, M, pd };
  }

  /* ================================ TUILES ================================ */
  // Sommets rangés par gros carreau : chaque carreau est un maillage, écarté quand il n'est pas à l'image
  function Carreaux(taille, x0, y0) {
    const tas = new Map(), neuf = () => ({ P: new Float32Array(9e4), N: new Float32Array(9e4), K: new Float32Array(3e4), I: new Uint32Array(18e4), n: 0, q: 0 });
    const grandir = (a, n) => { const b = new a.constructor(Math.max(a.length * 2, n)); b.set(a); return b; };
    return {
      ouvre(x, y, ns, ni) { const c = Math.floor((x - x0) / taille) + ',' + Math.floor((y - y0) / taille); let t = tas.get(c); if (!t) tas.set(c, t = neuf()); if ((t.n + ns) * 3 > t.P.length) { t.P = grandir(t.P, (t.n + ns) * 3); t.N = grandir(t.N, (t.n + ns) * 3); t.K = grandir(t.K, t.n + ns); } if (t.q + ni > t.I.length) t.I = grandir(t.I, t.q + ni); return t; },
      livre(ctx, mat, o) { const L = []; for (const t of tas.values()) { if (!t.q) continue; const g = geometrie({ position: [t.P.slice(0, t.n * 3), 3], normal: [t.N.slice(0, t.n * 3), 3], creux: [t.K.slice(0, t.n), 1] }, t.I.slice(0, t.q)); const m = ctx.add(g, mat, o); m.frustumCulled = true; g.computeBoundingSphere(); L.push(m); } tas.clear(); return L; },
    };
  }

  function* terrain(ctx, F) {
    const { HW } = ctx, { x0, y0, nx, ny, TUILE: L, haut, lire, dist } = F, maille = new Uint8Array(nx * ny), H = new Array(nx * ny), C = Carreaux(F.LX > 2600 ? 640 : 400, x0, y0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let d = 1e9; for (const a of [0, .5, 1]) for (const b of [0, .5, 1]) d = Math.min(d, lire(dist, x0 + (i + a) * L, y0 + (j + b) * L)); maille[j * nx + i] = d < 170 ? 4 : d < 330 ? 8 : 16; }
    // maille fine partout où la route passe à moins de 30 m
    { const q = L / F.c5; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let d = 1e9; for (let b = 0; b <= q; b++) for (let a = 0; a <= q; a++) d = Math.min(d, F.pd[(j * q + b) * F.w5 + i * q + a]); if (d < 900) maille[j * nx + i] = 2; } }
    const m = (i, j) => i < 0 || j < 0 || i >= nx || j >= ny ? 0 : maille[j * nx + i];
    let E = new Float32Array(43 * 43);
    // au bord d'un saut, la pente du côté plat : le replat ne prend pas la couleur de la falaise
    const pente = (a, b) => Math.abs(a - b) < 2.2 ? (a + b) / 2 : Math.abs(a) < Math.abs(b) ? a : b;
    for (let tj = 0; tj < ny; tj++) for (let ti = 0; ti < nx; ti++) {
      if (Decor.souffle()) yield; const c = m(ti, tj), n = L / c, W = n + 1, w = n + 3, X = x0 + ti * L, Y = y0 + tj * L, Z = new Float32Array(W * W);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) E[j * w + i] = haut(X + (i - 1) * c, Y + (j - 1) * c, c);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) Z[j * W + i] = E[(j + 1) * w + i + 1];
      // bords communs avec les tuiles voisines : la maille la plus large commande
      const coin = (a, b) => Math.max(m(ti + a, tj + b), m(ti + a - 1, tj + b), m(ti + a, tj + b - 1), m(ti + a - 1, tj + b - 1));
      const cote = (voisin, x, y, dx, dy, a, b, k0, pas) => {
        const cc = Math.max(c, voisin), k = L / cc, r = cc / c; if (cc === c && a === c && b === c) return; let z0 = haut(x, y, a);
        for (let e = 0; e < k; e++) { const z1 = haut(x + dx * (e + 1) * cc, y + dy * (e + 1) * cc, e === k - 1 ? b : cc); for (let q = 0; q <= r; q++) Z[k0 + (e * r + q) * pas] = z0 + (z1 - z0) * q / r; z0 = z1; }
      };
      cote(m(ti, tj - 1), X, Y, 1, 0, coin(0, 0), coin(1, 0), 0, 1); cote(m(ti, tj + 1), X, Y + L, 1, 0, coin(0, 1), coin(1, 1), n * W, 1);
      cote(m(ti - 1, tj), X, Y, 0, 1, coin(0, 0), coin(0, 1), 0, W); cote(m(ti + 1, tj), X + L, Y, 0, 1, coin(1, 0), coin(1, 1), n, W);
      H[tj * nx + ti] = Z; const t = C.ouvre(X + 1, Y + 1, W * W, n * n * 6), n0 = t.n;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const k = t.n++, e = (j + 1) * w + i + 1, gx = pente(E[e] - E[e - 1], E[e + 1] - E[e]) / c, gy = pente(E[e] - E[e - w], E[e + w] - E[e]) / c, l = 1 / Math.sqrt(gx * gx + gy * gy + 1);
        t.P[k * 3] = X + i * c; t.P[k * 3 + 1] = Z[j * W + i]; t.P[k * 3 + 2] = -(Y + j * c); t.N[k * 3] = -gx * l; t.N[k * 3 + 1] = l; t.N[k * 3 + 2] = gy * l;
        t.K[k] = borne(((E[e + 1] + E[e - 1] + E[e + w] + E[e - w]) * .25 - E[e]) / c * 1.3, -.2, .3);
        if (i < n && j < n) { const a = n0 + j * W + i; t.I[t.q++] = a; t.I[t.q++] = a + 1; t.I[t.q++] = a + W; t.I[t.q++] = a + 1; t.I[t.q++] = a + W + 1; t.I[t.q++] = a + W; }
      }
    }
    const sol = (x, y) => { const u = (x - x0) / L, v = (y - y0) / L, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nx || j >= ny) return F.zm - 4; const n = L / maille[j * nx + i], W = n + 1, Z = H[j * nx + i], p = (u - i) * n, q = (v - j) * n, a = Math.min(n - 1, p | 0), b = Math.min(n - 1, q | 0), f = p - a, g = q - b, k = b * W + a, z1 = Z[k + 1], z2 = Z[k + W]; return f + g < 1 ? Z[k] + (z1 - Z[k]) * f + (z2 - Z[k]) * g : Z[k + W + 1] + (z2 - Z[k + W + 1]) * (1 - f) + (z1 - Z[k + W + 1]) * (1 - g); };
    const pas = (x, y) => m(Math.floor((x - x0) / L), Math.floor((y - y0) / L)) || 16;
    return { C, sol, pas };
  }

  /* ---------- lignes de falaise : contours f = 0 sur une grille de 5 m, l'étage haut à gauche ---------- */
  function contours(F, V) {
    const { w5: W, h5: H, c5: c, x0, y0 } = F, suiv = new Map(), arrive = new Set(), lignes = [];
    const point = e => { const k = e >> 1, i = k % W, j = (k - i) / W, a = V[k], b = e & 1 ? V[k + W] : V[k + 1], t = a / (a - b); return e & 1 ? [x0 + i * c, y0 + (j + t) * c] : [x0 + (i + t) * c, y0 + j * c]; };
    const lie = (a, b) => { suiv.set(a, b); arrive.add(b); };
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const k = j * W + i, a = V[k] > 0, b = V[k + 1] > 0, d = V[k + W + 1] > 0, e = V[k + W] > 0, n = a + 2 * b + 4 * d + 8 * e; if (n === 0 || n === 15) continue;
      const S = k * 2, O = k * 2 + 1, N = (k + W) * 2, R = (k + 1) * 2 + 1; // arêtes sud, ouest, nord, est
      switch (n) { case 1: lie(S, O); break; case 2: lie(R, S); break; case 3: lie(R, O); break; case 4: lie(N, R); break; case 5: lie(S, O); lie(N, R); break; case 6: lie(N, S); break; case 7: lie(N, O); break; case 8: lie(O, N); break; case 9: lie(S, N); break; case 10: lie(R, S); lie(O, N); break; case 11: lie(R, N); break; case 12: lie(O, R); break; case 13: lie(S, R); break; case 14: lie(O, S); break; }
    }
    const suivre = dep => { const L = []; let e = dep; while (e !== undefined && L.length < 20000) { L.push(point(e)); const n = suiv.get(e); suiv.delete(e); e = n; if (e === dep) return { L, ferme: true }; } return { L, ferme: false }; };
    for (const e of [...suiv.keys()]) if (!arrive.has(e)) lignes.push(suivre(e));
    for (const e of [...suiv.keys()]) if (suiv.has(e)) lignes.push(suivre(e));
    return lignes.filter(q => q.L.length > 4);
  }

  /* ---------- parois ---------- */
  function* parois(ctx, F, R) {
    const { HW } = ctx, large = F.LX > 2600 ? 1.35 : 1, C = Carreaux(F.LX > 2600 ? 480 : 400, F.x0, F.y0), { w5, h5, c5, x0, y0, A } = F, V = [1, 2, 3, 4].map(() => new Float32Array(w5 * h5).fill(-1)), pieds = [], pres = new Float32Array(w5 * h5).fill(26), rideau = { P: [], I: [] };
    for (let j = 0; j < h5; j++) { if (Decor.souffle()) yield; for (let i = 0; i < w5; i++) { const x = x0 + i * c5, y = y0 + j * c5; if (F.lire(F.dist, x, y) > 470) continue; F.etages(x, y); const k = j * w5 + i; V[0][k] = A.f1; V[1][k] = A.f2; V[2][k] = A.f3; V[3][k] = A.f4; } }
    for (let e = 0; e < 4; e++) for (const { L, ferme } of contours(F, V[e])) {
      if (Decor.souffle()) yield; 
      // lissage puis colonnes : serrées près de la route, larges au loin
      let Q = L; for (let k = 0; k < 2; k++) Q = Q.map((p, i) => { const a = Q[i ? i - 1 : ferme ? Q.length - 1 : 0], b = Q[i < Q.length - 1 ? i + 1 : ferme ? 0 : i]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
      if (e >= 2) Q.reverse(); // dans la gorge, le côté haut est à l'extérieur du contour
      if (ferme) Q.push(Q[0]); const col = [];
      let reste = 0; for (let i = 0; i < Q.length - 1; i++) { const [ax, ay] = Q[i], dx = Q[i + 1][0] - ax, dy = Q[i + 1][1] - ay, l = Math.hypot(dx, dy) || 1e-6, d = F.lire(F.dist, ax, ay), pas = (d < 45 ? 1.45 : d < 90 ? 2.6 : d < 170 ? 6 : 13) * large; let s = reste; while (s < l) { col.push({ x: ax + dx * s / l, y: ay + dy * s / l, d }); s += pas; } reste = Math.min(s - l, pas); }
      if (col.length < 4) continue; if (ferme) col.push(col[0]); else col.push({ x: Q[Q.length - 1][0], y: Q[Q.length - 1][1], d: col[col.length - 1].d });
      for (let k = 0; k < col.length; k++) { const q = col[k]; if (q.d > 230 || (q.d < 90 && k & 1)) continue; const i0 = Math.max(0, Math.ceil((q.x - 25 - x0) / c5)), i1 = Math.min(w5 - 1, Math.floor((q.x + 25 - x0) / c5)), j0 = Math.max(0, Math.ceil((q.y - 25 - y0) / c5)), j1 = Math.min(h5 - 1, Math.floor((q.y + 25 - y0) / c5)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(x0 + i * c5 - q.x, y0 + j * c5 - q.y); if (d < pres[j * w5 + i]) pres[j * w5 + i] = d; } }
      if (Decor.souffle()) yield; const nc = col.length; for (let i = 0; i < nc; i++) { const a = col[i > 1 ? i - 2 : ferme ? nc - 3 + i : 0], b = col[i < nc - 2 ? i + 2 : ferme ? i + 3 - nc : nc - 1], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1; if (i === nc - 1 && ferme) break; const q = col[i]; q.nx = ty / l; q.ny = -tx / l; } // vers le bas de la falaise
      let nq = 0; for (const q of col) {
        if (!(++nq & 63) && Decor.souffle()) yield; const c = R.pas(q.x, q.y), lip = c > 2 ? c * 2.2 : e < 2 ? 5.8 : 6.2; q.lip = lip; const hx = q.x - q.nx * lip, hy = q.y - q.ny * lip; q.r = 0;
        if (e >= 2) { F.proche(hx, hy); if (A.d < HW + 3.6) q.lip = Math.max(2, lip - (HW + 3.6 - A.d)); }
        q.zh = F.haut(q.x - q.nx * 1.5, q.y - q.ny * 1.5, c, e + 1, e < 2 ? 1 : 0); q.zl = R.sol(q.x - q.nx * q.lip, q.y - q.ny * q.lip) + .03; if (q.zl < q.zh - 2.5) q.zl = q.zh - 2.5; else if (q.zl > q.zh + 1.2) q.zl = q.zh + 1.2;
        const pied = 4.2; q.zb = F.haut(q.x + q.nx * pied, q.y + q.ny * pied, c, e + 1, e < 2 ? 0 : 1); q.zb = Math.min(q.zb, R.sol(q.x + q.nx * pied, q.y + q.ny * pied)) - 1.2;
        F.proche(q.x, q.y); q.max = e < 2 && A.i >= 0 ? Math.min(A.d - HW - 3.9, Math.max(1.4, (A.d - HW - 3.9) * .58)) : 9; /* de la place au pied pour les éboulis */ if (q.zh < q.zb + 1) q.zh = q.zb + 1;
      }
      for (let i = 0; i < nc - 1; i += 60) { morceau(C, col.slice(i, Math.min(nc, i + 61))); if (Decor.souffle()) yield; }
      if (e !== 1) for (const q of col) if (q.d < 170) pieds.push(q);
      // rideau : une version très simple de la paroi, invisible, qui porte l'ombre sur les voitures et les objets
      if (e < 2) for (let i = 0, prec = -9; i < nc; i += 4) { const q = col[i]; if (q.d > 110) continue; const n = rideau.P.length / 3; for (const [z, o] of [[q.zb, .2], [q.zh - .6, .2], [q.zh - .6, -3]]) rideau.P.push(q.x + q.nx * o, z, -(q.y + q.ny * o)); if (prec === i - 4) rideau.I.push(n - 3, n, n - 2, n, n + 1, n - 2, n - 2, n + 1, n - 1, n + 1, n + 2, n - 1); prec = i; }
    }
    return { C, V, pieds, pres, D: Carreaux(800, F.x0, F.y0), rideau };
  }
  // Un morceau de paroi : une colonne de sommets par point, deux rangs par couche de roche
  function morceau(C, col, o = {}) {
    let a = 1e9, b = -1e9, d = 1e9, mx = 0, my = 0; for (const q of col) { const p = q.pl = pli(q.x, q.y); a = Math.min(a, q.zb + p); b = Math.max(b, q.zh + p); d = Math.min(d, q.d); mx += q.x; my += q.y; }
    const rangs = [], gros = d > 150; for (const k of COUCHES) { if (k.z + k.e < a || k.z > b) continue; if (gros) { if (k.e > (d > 260 ? 3.4 : 2.4)) rangs.push([k.z + k.e * .5, k.p * .7]); } else { rangs.push([k.z + .12, k.p], [k.z + k.e - .12, k.p * .82]); if (k.e > 3.6 && d < 70) rangs.splice(rangs.length - 1, 0, [k.z + k.e * .5, k.p * 1.12]); } }
    const nr = rangs.length + 5, nc = col.length, t = C.ouvre(mx / nc, my / nc, nr * nc, (nr - 1) * (nc - 1) * 6), n0 = t.n;
    for (const q of col) {
      const bl = bruit(q.x / 5.2 + 60, q.y / 5.2) * 5, bf = bl - Math.floor(bl), bloc = (Math.floor(bl) + doux(.36, .64, bf)) / 5; const H = q.zh - q.zb, n1 = bruit(q.x / 6.5, q.y / 6.5), n2 = bruit(q.x / 24 + 5, q.y / 24), fente = Math.abs(bruit(q.x / 11 + 40, q.y / 11) * 2 - 1), rav = fente < .22 ? 1 - fente / .22 : 0;
      const met = (z, out, k) => { const i = t.n++; t.P[i * 3] = q.x + q.nx * out; t.P[i * 3 + 1] = z; t.P[i * 3 + 2] = -(q.y + q.ny * out); t.K[i] = k; };
      const alcove = doux(.52, .8, bruit(q.x / 31 + 11, q.y / 31 + 70)), contre = 1 - Math.abs(bruit(q.x / 15 + 90, q.y / 15 + 33) * 2 - 1);
      const sortie = (z, p) => { p *= .28 + 1.02 * doux(.24, .62, bruit(q.x / 36 + z * .19, q.y / 36 + 9 - z * .13)); const v = (z - q.zb) / H, u = 1 - v, det = gros ? .5 : bruit(q.x / 3.1 + z * .11, q.y / 3.1 + z * .37); const bz = gros ? .5 : bruit(bl * .7 + 20, z * .24); let out = 1.7 + p * (.95 + .7 * n2) + (bloc - .5) * 3.4 * (.55 + .7 * bz) + (n2 - .5) * 1.5 + (det - .5) * .9 - rav * 1.6 * (.4 + .6 * v) + (gros ? 0 : contre * contre * 1.9 * (.35 + .65 * u) - alcove * 2.4 * doux(.02, .3, v) * doux(.86, .5, v)) + u * Math.min(3, H * .075); if (u > .75) out += (u - .75) * 4 * 1.4 * n2; if (v > .93) out -= (v - .93) * 14 * .9; return borne(out * (o.k || 1), .15, q.max) - (o.serre ? o.serre(v) : 0); };
      met(q.zb, sortie(q.zb, .6), .5); q.pied = sortie(q.zb + 1.4, .3);
      for (const [zc, p] of rangs) { const z = borne(zc - q.pl + (n1 - .5) * .5, q.zb, q.zh - .35), v = (z - q.zb) / H; met(z, sortie(z, p), borne(-p * .42 + rav * .45 + (v < .12 ? .25 : 0), -.4, .9)); }
      const h = sortie(q.zh, .1); met(q.zh - .3, h, 0); met(q.zh + (o.dome || 0), h - .55, -.1); met(q.zh + (o.dome || 0) * 1.6, mix(h - .55, -q.lip, .5), 0); met(q.zl, -q.lip, 0);
    }
    for (let i = 0; i < nc - 1; i++) for (let k = 0; k < nr - 1; k++) { const p = n0 + i * nr + k, s = p + nr; t.I[t.q++] = p; t.I[t.q++] = s; t.I[t.q++] = p + 1; t.I[t.q++] = s; t.I[t.q++] = s + 1; t.I[t.q++] = p + 1; }
    // normales par différences entre colonnes et rangs voisins ; les arêtes des bancs restent franches
    const P = t.P; for (let i = 0; i < nc; i++) for (let k = 0; k < nr; k++) {
      const c = (n0 + i * nr + k) * 3, l = (i ? -nr : 0) * 3, r = (i < nc - 1 ? nr : 0) * 3, u = (k ? -1 : 0) * 3, v = (k < nr - 1 ? 1 : 0) * 3;
      const ax = P[c + r] - P[c + l], ay = P[c + r + 1] - P[c + l + 1], az = P[c + r + 2] - P[c + l + 2], bx = P[c + v] - P[c + u], by = P[c + v + 1] - P[c + u + 1], bz = P[c + v + 2] - P[c + u + 2];
      let x = bz * ay - by * az, y = bx * az - bz * ax, z = by * ax - bx * ay; const e = Math.hypot(x, y, z); const q = col[i];
      if (e < 1e-5) { x = q.nx; y = .2; z = -q.ny; } else { x /= e; y /= e; z /= e; } if (k > nr - 3) { x *= .25; z *= .25; y = 1; } else if (k === nr - 3) y += .5; { const f = 1 / Math.hypot(x, y, z); x *= f; y *= f; z *= f; }
      t.N[c] = x; t.N[c + 1] = y; t.N[c + 2] = z;
    }
  }

  /* ---------- ombre du soleil sur tout le paysage ---------- */
  // r : altitude sous laquelle un point est à l'ombre ; g : altitude moyenne des environs (pour assombrir le fond des gorges)
  function ombres(ctx, tx, F, R) {
    const [dx, dy, dz] = ctx.TH.dir, W = F.LX > 2600 ? 896 : 448, H = F.LX > 2600 ? 320 : 448, px = F.LX / W, py = F.LY / H, h = new Float32Array(W * H), s = new Float32Array(W * H), D = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = s[j * W + i] = R.sol(F.x0 + (i + .5) * px, F.y0 + LYinv(j));
    function LYinv(j) { return F.LY - (j + .5) * py; } // la ligne 0 est au nord (z three croissant)
    // vers le soleil : dx en x, dz en z three
    const ax = Math.abs(dx) / px > Math.abs(dz) / py, pasX = ax ? Math.sign(dx) : dx / Math.abs(dz) * py / px, pasY = ax ? dz / Math.abs(dx) * px / py : Math.sign(dz), chute = Math.hypot(pasX * px, pasY * py) * dy / Math.hypot(dx, dz);
    const n1 = ax ? W : H, n2 = ax ? H : W, sens = ax ? pasX : pasY, glisse = ax ? pasY : pasX;
    for (let a = 1; a < n1; a++) { const u = sens > 0 ? n1 - 1 - a : a, up = u + sens; for (let v = 0; v < n2; v++) { const w = v + glisse, w0 = Math.floor(w), f = w - w0; if (w0 < 0 || w0 >= n2 - 1) continue; const k = ax ? v * W + u : u * W + v, p = ax ? w0 * W + up : up * W + w0, q = ax ? p + W : p + 1, z = Math.max(mix(s[p], s[q], f), 0 + mix(h[p], h[q], f)) - chute; s[k] = Math.max(z, -128); } }
    // moyenne large, en deux passes
    const m = h.slice(), t = new Float32Array(W * H), rx = Math.round(34 / px), ry = Math.round(34 / py);
    for (let j = 0; j < H; j++) { let v = 0; for (let i = -rx; i <= rx; i++) v += m[j * W + borne(i, 0, W - 1)]; for (let i = 0; i < W; i++) { t[j * W + i] = v / (2 * rx + 1); v += m[j * W + Math.min(W - 1, i + rx + 1)] - m[j * W + Math.max(0, i - rx)]; } }
    for (let i = 0; i < W; i++) { let v = 0; for (let j = -ry; j <= ry; j++) v += t[borne(j, 0, H - 1) * W + i]; for (let j = 0; j < H; j++) { m[j * W + i] = v / (2 * ry + 1); v += t[Math.min(H - 1, j + ry + 1) * W + i] - t[Math.max(0, j - ry) * W + i]; } }
    for (let k = 0; k < W * H; k++) { D[k * 4] = borne((s[k] + 130) / 300, 0, 1) * 255; D[k * 4 + 1] = borne((m[k] + 130) / 300, 0, 1) * 255; D[k * 4 + 3] = 255; }
    if (tx.ombre.value) tx.ombre.value.dispose(); const T = new THREE.DataTexture(D, W, H, THREE.RGBAFormat); T.magFilter = T.minFilter = THREE.LinearFilter; T.needsUpdate = true; tx.ombre.value = T;
    tx.boite.value.set(F.x0, -(F.y0 + F.LY), 1 / F.LX, 1 / F.LY); tx.soleil.value.set(dx, dy * .42, dz).normalize();
    return (x, y, z) => { const i = borne((x - F.x0) / px | 0, 0, W - 1), j = borne((F.y0 + F.LY - y) / py | 0, 0, H - 1); return doux(-2.2, 2.6, z + 1.2 - s[j * W + i]); };
  }

  /* ---------- accotements : bourrelet de gravier puis sable, qui rejoignent le terrain ---------- */
  const PROFIL = [[-.05, -.03], [.12, .05], [.4, .17], [.72, .19], [1.05, .08], [1.7, -.02], [2.7, -.06], [3.55, -.1], [4.15, -.8]];
  const hauteurBord = f => { for (let k = 1; k < PROFIL.length; k++) if (f < PROFIL[k][0]) { const [a, y] = PROFIL[k - 1], [b, z] = PROFIL[k]; return mix(y, z, (f - a) / (b - a)); } return -9; };
  function accotements(ctx, C) {
    const { T, HW } = ctx, N = T.N, K = PROFIL.length, SEG = 60;
    // Routes qui se croisent : le bourrelet d'un passage plonge là où il couperait la chaussée d'un autre
    const G = new Map(); if (T.dessus) for (let k = 0; k < N; k++) { const c = Math.floor(T.X[k] / 12) * 8192 + Math.floor(T.Y[k] / 12); G.has(c) ? G.get(c).push(k) : G.set(c, [k]); }
    const sousAutre = (x, y, i, z) => { if (!T.dessus) return z; const a = Math.floor(x / 12), b = Math.floor(y / 12); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const k of G.get((a + u) * 8192 + b + v) || []) { const e = Math.abs(k - i); if (e < 40 || N - e < 40) continue; const dx = x - T.X[k], dy = y - T.Y[k]; if (Math.abs(dx * T.TX[k] + dy * T.TY[k]) < 1.2 && Math.abs(dy * T.TX[k] - dx * T.TY[k]) < HW + 1.1) z = Math.min(z, T.Z[k] - .5); } return z; };
    for (const s of [1, -1]) for (let i0 = 0; i0 < N; i0 += SEG) {
      const n = Math.min(SEG, N - i0), m = i0 + n / 2 | 0, t = C.ouvre(T.X[m], T.Y[m], (n + 1) * K, n * (K - 1) * 6), b0 = t.n;
      for (let e = 0; e <= n; e++) { const i = (i0 + e) % N; for (let k = 0; k < K; k++) {
        const v = k > 1 && k < 7 ? (TAB[(i * 13 + k * 71 + (s > 0 ? 997 : 0)) & 65535] - .5) : 0, f = s * (HW + PROFIL[k][0] + v * .16), c = t.n++, p = PROFIL[Math.max(0, k - 1)], q = PROFIL[Math.min(K - 1, k + 1)], l = 1 / Math.hypot(q[0] - p[0], q[1] - p[1]), a = -(q[1] - p[1]) * l * s, y = (q[0] - p[0]) * l;
        t.P[c * 3] = T.X[i] - T.TY[i] * f; t.P[c * 3 + 1] = sousAutre(T.X[i] - T.TY[i] * f, T.Y[i] + T.TX[i] * f, i, T.Z[i] + PROFIL[k][1] + v * .09); t.P[c * 3 + 2] = -(T.Y[i] + T.TX[i] * f); t.N[c * 3] = -T.TY[i] * a; t.N[c * 3 + 1] = y; t.N[c * 3 + 2] = -T.TX[i] * a; t.K[c] = [2.4, 2.4, 2.4, 2.4, 2.5, 3.1, 3.4, 3.4, 3.4][k]; } }
      for (let e = 0; e < n; e++) { if (T.open && i0 + e === T.coupe) continue; for (let k = 0; k < K - 1; k++) { const a = b0 + e * K + k, b = a + 1, c = a + K, d = c + 1; if (s > 0) t.I.set([a, c, b, b, c, d], t.q); else t.I.set([a, b, c, b, d, c], t.q); t.q += 6; } }
    }
  }

  /* ================================ FORMES ROCHEUSES ================================ */
  // Les deux bouts d'une course en ligne : une dune a avalé la route
  function bouts(ctx, F, C) {
    const { T, HW } = ctx; if (!T.open) return;
    for (const [i, s] of [[T.coupe, 1], [T.coupe + 1, -1]]) {
      const R = HW + 17, cx = T.X[i] + T.TX[i] * s * R, cy = T.Y[i] + T.TY[i] * s * R, A = 40, B = 12, t = C.ouvre(cx, cy, (A + 1) * (B + 1), A * B * 6), n0 = t.n, f = (a, b) => { const c = Math.cos(a) * b, e = Math.sin(a) * b, x = cx + (T.TX[i] * c - T.TY[i] * e * 1.9) * 9, y = cy + (T.TY[i] * c + T.TX[i] * e * 1.9) * 9; return [x, y, T.Z[i] - .7 + (1 - b * b) * (3.1 + 1.6 * bruit(x / 6, y / 6))]; };
      for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) {
        const u = a / A * 6.28318, p = f(u, b / B), q = f(u + .05, Math.max(.02, b / B)), r = f(u, b / B + .04), o = f(u, Math.max(.02, b / B)), ax = q[0] - o[0], ay = q[1] - o[1], az = q[2] - o[2], bx = r[0] - o[0], by = r[1] - o[1], bz = r[2] - o[2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) * (z < 0 ? -1 : 1) || 1, k = t.n++;
        t.P.set([p[0], p[2], -p[1]], k * 3); t.N.set([x / l, z / l, -y / l], k * 3); t.K[k] = 0;
        if (a < A && b < B) { const e = n0 + a * (B + 1) + b, g = e + B + 1; t.I.set([e, e + 1, g, e + 1, g + 1, g], t.q); t.q += 6; }
      }
    }
  }
  const lirePres = (F, V, x, y) => { const i = Math.round((x - F.x0) / F.c5), j = Math.round((y - F.y0) / F.c5); return i < 0 || j < 0 || i >= F.w5 || j >= F.h5 ? 26 : V[j * F.w5 + i]; }; // distance à la falaise la plus proche, 26 m au plus
  // Aiguilles et cheminées de fée : colonnes étranglées sous un chapeau dur
  function aiguilles(ctx, F, R, W) {
    const { T, HW, at, r, occupy } = ctx, faites = [], nb = Math.round(T.N / 230) + 3;
    for (let k = 0; k < 900 && faites.length < nb * 2; k++) {
      const c = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 19 + r() * r() * 95)), n = 1 + Math.floor(r() * 3);
      for (let j = 0; j < n; j++) {
        const ray = 2.6 + r() * 4.4, x = c.x + (j ? (r() - .5) * 26 : 0), y = c.y + (j ? (r() - .5) * 26 : 0); F.etages(x, y); const A = F.A;
        if (A.d < HW + 9 + ray || Math.max(A.f1, A.f3) > -2 || lirePres(F, W.pres, x, y) < ray + 8 || faites.some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + ray + 1.5)) continue;
        faites.push([x, y, ray]); occupy(x, y, ray + 3.5);
        const H = ray * (3.2 + r() * 3.6), col = [], m = 22, z = R.sol(x, y), cou = .55 + r() * .2, fin = .22 + r() * .25, g = r() * 9;
        for (let i = 0; i <= m; i++) { const a = (i % m) / m * 6.28318, e = ray * (.82 + .36 * bruit(Math.cos(a) * 1.6 + g, Math.sin(a) * 1.6 + g)); col.push({ x: x + Math.cos(a) * e, y: y + Math.sin(a) * e, nx: Math.cos(a), ny: Math.sin(a), zb: z - 1.5, zh: z + H, zl: z + H + .6, d: 40, lip: ray * .8, max: 5 }); }
        const rt = ray * .82; morceau(W.D, col, { k: .42, dome: .7, serre: v => rt * (fin * doux(0, .6, v) + (.62 - fin) * doux(cou - .22, cou, v) * (1 - doux(cou + .06, cou + .2, v)) + .1 * doux(.9, 1, v)) });
      }
    }
    return faites;
  }
  // Arches naturelles au-dessus de la route : plus de 10 m de passage libre
  function arches(ctx, F, W, plan) {
    const { T, HW, occupy } = ctx, L = W.arches = [], essai = (s, a, b, ep) => {
      const i = Math.round(s), g = 40, m = 26, X = T.X[i], Y = T.Y[i], tx = T.TX[i], ty = T.TY[i], zr = T.Z[i], G = F.lire(F.dist, X, Y); if (G > 20 || L.some(q => Math.abs(q.s - s) < 170)) return false;
      for (let k = -30; k <= 30; k += 6) if (Math.abs(T.K[(i + k + T.N) % T.N]) > .016) return false;
      // les pieds doivent rester loin de toute autre portion de route
      for (const c of [1, -1]) { F.proche(X - ty * a * c, Y + tx * a * c); if (F.A.d < a - 3) return false; }
      const t = W.D.ouvre(X, Y, (g + 1) * (m + 1), g * m * 6), n0 = t.n, pt = (u, v) => {
        const q = -.32 + (Math.PI + .64) * u, w = v * 6.28318, pied = Math.abs(Math.cos(q)) ** 3, n = bruit(u * 9 + s, Math.cos(w) * 1.3 + 4), n2 = bruit(u * 26 + Math.sin(w) * 2 + s, Math.cos(w) * 2.5 + 9), rr = ep * (.72 + .75 * pied) * (.72 + .5 * n + .24 * n2), dep = Math.sin(w) * rr * 1.35 + (bruit(u * 3 + s, 2) - .5) * 7;
        // section aplatie : bancs horizontaux
        const ca = Math.cos(w), rad = Math.sign(ca) * Math.abs(ca) ** .7 * rr, lat = Math.cos(q) * (a + rad), h = Math.sin(q) * (b + rad), p = pli(X, Y), st = COUCHES.find(k => zr + h + p < k.z + k.e) || COUCHES[0], j = 1 + st.p * .05;
        return [X - ty * lat * j + tx * dep * j, Y + tx * lat * j + ty * dep * j, zr + h - .5];
      };
      for (let e = 0; e <= g; e++) for (let f = 0; f <= m; f++) {
        const u = e / g, v = f / m, p = pt(u, v % 1), q = pt(u + .012, v), o = pt(u - .012, v), r = pt(u, v + .02), z = pt(u, v - .02), ax = q[0] - o[0], ay = q[1] - o[1], az = q[2] - o[2], bx = r[0] - z[0], by = r[1] - z[1], bz = r[2] - z[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1, k = t.n++;
        t.P.set([p[0], p[2], -p[1]], k * 3); t.N.set([nx / l, nz / l, -ny / l], k * 3); t.K[k] = .1;
        if (e < g && f < m) { const c = n0 + e * (m + 1) + f, d = c + m + 1; t.I.set([c, d, c + 1, c + 1, d, d + 1], t.q); t.q += 6; }
      }
      for (const c of [1, -1]) occupy(X - ty * a * c, Y + tx * a * c, ep + 4); L.push({ s, a, b }); return true;
    };
    const max = T.N > 3500 ? 5 : T.N > 2000 ? 4 : 2;
    for (const z of plan.zones) if (L.length < max && z.genre === 'defile') for (const f of [.5, .35, .65, .2, .8]) if (essai(z.a + (z.b - z.a) * f, 25, 18.5, 3.6)) break;
    for (const z of plan.zones) if (L.length < max && (z.genre === 'plaine' || z.genre === 'mur')) for (const f of [.5, .3, .7]) if (essai(z.a + (z.b - z.a) * f, HW + 12.5, 15.5, 2.9)) break;
  }

  // Bloc de grès tombé de la paroi : arêtes franches, lits horizontaux en saillie, un coin cassé
  function dalle(graine) {
    const g = new THREE.BoxGeometry(2, 2, 2, 7, 9, 7), p = g.attributes.position, v = new THREE.Vector3(), q = Sim.rng(graine * 57 + 11), plans = [];
    for (let k = 0; k < 5; k++) plans.push([new THREE.Vector3(q() - .5, (q() - .3) * .9, q() - .5).normalize(), .82 + q() * .28]);
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k); const lit = Math.floor((v.y + 1) * 2.6 + graine * .37), sail = 1 + (TAB[lit * 31 + graine * 7 & 65535] - .5) * .2; v.x *= sail; v.z *= sail;
      const m = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)), l = v.length(); if (l > m * 1.32) v.multiplyScalar(1 - (l - m * 1.32) / l * .55); // coins usés
      for (const [d, o] of plans) { const c = v.dot(d); if (c > o) v.addScaledVector(d, o - c); }
      const e = 1 + (fbm(v.x * 1.7 + graine * 5 + v.z * 1.3, v.y * 1.9 + v.z, 3) - .5) * .26; p.setXYZ(k, v.x * e * 1.25, v.y * e * .8, v.z * e);
    }
    return g;
  }
  // Cône d'éboulis : tas de débris en éventail adossé à la paroi
  function eventail(graine) {
    const A = 26, B = 9, P = [], I = [], K = []; for (let b = 0; b <= B; b++) for (let a = 0; a <= A; a++) {
      const u = a / A * 6.28318, x = Math.cos(u), z = Math.sin(u), t = b / B, bord = .8 + .4 * bruit(x * 1.7 + graine * 9, z * 1.7 + 30), rr = t * bord, ride = (bruit(x * 4.6 + graine * 3, z * 4.6 + 50) - .5) * .3 * t * (1 - t) * 2.6, h = Math.pow(1.17 - Math.sqrt(t * t + .03), 1.15) + ride + (bruit(x * rr * 7 + graine, z * rr * 7 + 20) - .5) * .13 * (1 - t * t) - .13 * t * t;
      P.push(x * rr, h, z * rr); K.push(3.1); /* débris et sable, jamais la teinte de la paroi */
    }
    for (let b = 0; b < B; b++) for (let a = 0; a < A; a++) { const e = b * (A + 1) + a, f = e + A + 1; if (b) I.push(e, e + 1, f); I.push(e + 1, f + 1, f); }
    const g = geometrie({ position: [new Float32Array(P), 3], creux: [new Float32Array(K), 1] }, new Uint16Array(I)); g.computeVertexNormals();
    const N = g.attributes.normal, c = A + 1; for (let b = 1; b <= B; b++) { const i = b * c, j = i + A, x = N.getX(i) + N.getX(j), y = N.getY(i) + N.getY(j), z = N.getZ(i) + N.getZ(j), l = Math.hypot(x, y, z) || 1; N.setXYZ(i, x / l, y / l, z / l); N.setXYZ(j, x / l, y / l, z / l); }
    for (let a = 0; a <= A; a++) N.setXYZ(a, 0, 1, 0); return g;
  }
  // Pied des falaises : cônes d'éboulis, dalles tombées, blocs et pierraille ; pierres éparses dans la plaine
  function rochers(ctx, F, W, sol, mat) {
    const { T, HW, r, at, many, detail, occupy } = ctx, pres = W.pieds.filter(q => q.d < 48), pieds = pres.length > 60 ? [...pres, ...pres, ...W.pieds.filter(q => q.d >= 48 && q.d < 130)] : W.pieds.filter(q => q.d < 130), long = T.N / 2800, cones = [];
    const creuser = (g, k) => { g.setAttribute('creux', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
    const assise = (x, y, e) => { const c = sol(x, y), z = Math.min(c, sol(x + e, y), sol(x - e, y), sol(x, y + e), sol(x, y - e)); return c - z > e * 1.5 ? null : z; };
    for (let k = 0, m = 190 * long | 0; pieds.length && k < m * 5 && cones.length < m; k++) {
      const c = pieds[Math.floor(r() * pieds.length)]; if (c.nx === undefined) continue; const o = (c.pied || 2) - .4, x = c.x + c.nx * o, y = c.y + c.ny * o; F.proche(x, y);
      const R = Math.min(2.6 + r() * 6, (F.A.d - HW - 4) / 1.02); if (R < 1.8 || cones.some(q => Math.hypot(q.x - x, q.y - y) < (q.R + R) * .6)) continue; const px = x + c.nx * R * .5, py = y + c.ny * R * .5, z = sol(px, py); if (Math.abs(z - sol(px + c.nx * R * .4, py + c.ny * R * .4)) > R * .6) continue;
      const q = { x, y, z: z - .12, h: r() * 6.28, s: R, sy: R * (.3 + r() * .17), R, nx: c.nx, ny: c.ny }; cones.push(q);  occupy(x, y, R * .75);
    }
    if (World.log) console.warn('éboulis', cones.length, 'cônes');
    if (cones.length) many(eventail(2), mat, cones, { recv: 1 });
    const surCone = q => (x, y) => { const d = Math.hypot(x - q.x, y - q.y) / q.R; return d < 1 ? q.z + q.sy * Math.pow(1 - d, 1.25) * .9 : -1e9; };
    const tirer = (R0, R1) => { // un point au pied d'une paroi, plutôt sur un cône
      if (cones.length && r() < .55) { const q = cones[Math.floor(r() * cones.length)], a = Math.atan2(q.ny, q.nx) + (r() - .5) * 2.4, d = q.R * (.35 + r() * .85); return { x: q.x + Math.cos(a) * d, y: q.y + Math.sin(a) * d, sur: surCone(q) }; }
      const c = pieds[Math.floor(r() * pieds.length)], o = (c.pied || 2) + R0 + r() * r() * R1; return { x: c.x + (c.nx || 0) * o + (r() - .5) * 3, y: c.y + (c.ny || 0) * o + (r() - .5) * 3 };
    };
    const semer = (g, n, taille, min, part, o = {}) => {
      const L = []; for (let k = 0, m = n * long | 0; k < m * 5 && L.length < m; k++) {
        const e = taille * (min + r() * r() * 1.2), a = pieds.length && r() < part ? tirer(.2, 9) : at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 4.6 + e * 1.5 + r() * r() * 60));
        F.proche(a.x, a.y); if (F.A.d < HW + 3.9 + e * 1.6) continue; let z = assise(a.x, a.y, e * .7); if (z === null) continue; if (a.sur) { const u = e; z = Math.max(z, Math.min(a.sur(a.x, a.y), a.sur(a.x + u, a.y), a.sur(a.x - u, a.y), a.sur(a.x, a.y + u), a.sur(a.x, a.y - u)) - e * .3); } // au bord du cône, un bloc resterait en l'air d'un côté
        { const u = e * 1.15; z = Math.max(z - e * .6, Math.min(z, sol(a.x + u, a.y), sol(a.x - u, a.y), sol(a.x, a.y + u), sol(a.x, a.y - u))); } // dans une pente, le côté bas du bloc touche aussi le sol
        L.push({ x: a.x, y: a.y, z: z + e * (o.pose ?? .22), h: r() * 6.28, s: e, sy: e * (.75 + r() * .5) }); if (o.place && e > .8) occupy(a.x, a.y, e * 1.1);
      }
      if (World.log && taille > 1) { const n = L.filter(q => q.s > 1).map(q => { F.proche(q.x, q.y); return [F.A.i, F.A.d * Math.sign(F.A.cote) | 0, +q.s.toFixed(1)].join(':'); }).filter(t => Math.abs(t.split(':')[1]) < 24); console.warn('éboulis blocs', taille, L.length, n.slice(0, 12).join(' ')); }
      detail(many(g, mat, L, { recv: 1 }));
    };
    for (const [graine, n, taille] of [[1, 4200, .4], [2, 900, .95], [3, 230, 1.8]]) {
      const g = new THREE.IcosahedronGeometry(1, graine === 3 ? 3 : graine), p = g.attributes.position, v = new THREE.Vector3(), plans = [], q = Sim.rng(graine * 91 + 4);
      for (let k = 0; k < 12; k++) plans.push([new THREE.Vector3(q() - .5, (q() - .5) * 1.5, q() - .5).normalize(), .5 + q() * .32]);
      for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); let e = 1; for (const [d, o] of plans) { const c = v.dot(d); if (c > o) e = Math.min(e, o / c); } e *= 1 + (fbm(v.x * 2.3 + graine * 9 + v.z, v.y * 2.3 + v.z * 1.7, 3) - .5) * .2; p.setXYZ(k, v.x * e * 1.3, v.y * e * .85, v.z * e); }
      semer(creuser(Cars.merge([g], .45), -.12), n, taille, .3, graine === 1 ? .8 : .72);
    }
    for (const k of [1, 2]) semer(creuser(Cars.merge([dalle(k)], .6), -.12), 95, 1.35, .45, .93, { pose: .3, place: 1 });
  }
  /* ---------- bord de route : glissière rouillée ou muret de pierre au-dessus du vide, bornes ailleurs ---------- */
  // Pose des éléments de 2 m qui suivent aussi la pente
  function poser(ctx, geo, mat, L, o = {}) {
    const m = ctx.many(geo, mat, L, { recv: 1, ...o }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), U = new THREE.Vector3(1, 1, 1);
    L.forEach((q, i) => { E.set(0, q.h, q.p || 0, 'YZX'); m.setMatrixAt(i, M.compose(V.set(q.x, q.z, -q.y), Q.setFromEuler(E), U)); }); return m;
  }
  function bordures(ctx, plan) {
    const { T, HW, box, r, lin, curve } = ctx, { tint } = Decor, N = T.N, mat = RouteKit.brute('touge'), rail = [], mur = [[], []], bornes = [];
    const lieu = (i, s, off, h = 0) => { const a = i % N, b = (i + 2) % N, f = s * (HW + off), x0 = T.X[a] - T.TY[a] * f, y0 = T.Y[a] + T.TX[a] * f, x1 = T.X[b] - T.TY[b] * f, y1 = T.Y[b] + T.TX[b] * f, l = Math.hypot(x1 - x0, y1 - y0), g = (T.Z[b] - T.Z[a]) / l; return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (T.Z[a] + T.Z[b]) / 2 + h, h: Math.atan2(y1 - y0, x1 - x0) + (s < 0 ? Math.PI : 0), p: s < 0 ? -Math.atan(g) : Math.atan(g), l }; };
    for (const [s, A] of [[1, plan.G], [-1, plan.D]]) {
      let genre = 0, reste = 0;
      for (let i = 0; i < N; i += 2) {
        if (T.open && i > T.coupe - 14 && i < T.coupe + 16) continue; if (reste <= 0) { genre = bruit(i / 37 + s * 9, 5) > .5 ? 1 : 0; reste = 130; } reste -= 2;
        const vide = A[i] < -.3, tour = Math.abs(curve(i)) > .03 && curve(i) * s < 0;
        if (vide && genre) mur[r() * 2 | 0].push(lieu(i, s, .62, .05)); else if (vide || tour) rail.push(lieu(i, s, .5)); else if (i % 12 === 0) bornes.push({ ...lieu(i, s, .55, .1), c: lin(s > 0 ? '#ffb23c' : '#ffffff') });
      }
    }
    // Glissière : tôle ondulée en acier patiné, poteaux de bois. La route est du côté +z (repère de l'élément retourné à droite)
    const onde = [[.03, .4], [.06, .44], [.115, .47], [.115, .5], [.05, .54], [.05, .59], [.115, .63], [.115, .66], [.06, .69], [.03, .73]], tole = z0 => { const P = [], I = []; for (const x of [-1.03, 1.03]) for (const [z, y] of onde) P.push(x, y, z + z0); const n = onde.length; for (let k = 0; k < n - 1; k++) I.push(k, n + k, k + 1, k + 1, n + k, n + k + 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
    const vis = [-.85, .85].flatMap(x => [.485, .645].map(y => new THREE.CylinderGeometry(.018, .018, .02, 6).rotateX(Math.PI / 2).translate(x, y, .122)));
    poser(ctx, tint([[[tole(0)], '#8a5236', { rough: .62, metal: .35, crease: .3 }], [[box(.15, .95, .17, 0, .3, -.09), box(.15, .24, .1, 0, .56, .02)], '#6e5139', { rough: .95 }], [vis, '#b9a797', { rough: .4, metal: .7 }], [box(.05, .05, .02, 0, .565, .062), '#ffb23c', { em: 1.1, rough: .3 }]]), mat, rail);
    // Muret : deux assises de blocs taillés à la main et des couvertines
    for (const [k, L] of mur.entries()) {
      const q = Sim.rng(300 + k), P = [[], [], []]; for (let a = 0; a < 3; a++) { let x = -1.01; while (x < .95) { const l = Math.min(1.01 - x, .3 + q() * .34), h = a < 2 ? .235 : .13, w = (a < 2 ? .40 : .50) + q() * .05, g = new THREE.BoxGeometry(l - .018, h - .012, w, 2, 2, 2), p = g.attributes.position; const gr = q() * 90; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), e = Math.abs(X) > l * .4 ? .92 : 1; p.setXYZ(i, X + (bruit(Y * 40 + gr, Z * 40) - .5) * .02, Y * e + (bruit(X * 30 + gr, Z * 30) - .5) * .022, Z * e + (bruit(X * 30 + gr, Y * 30 + 9) - .5) * .06); } P[q() * 3 | 0].push(g.translate(x + l / 2, a * .235 + h / 2 - .06, 0)); x += l; } }
      poser(ctx, tint([[P[0], '#a8694a', { rough: .97 }], [P[1], '#bd8a66', { rough: .97 }], [P[2], '#8f573e', { rough: .97 }], [box(2, .5, .3, 0, .2, 0), '#4a2f22', { rough: 1 }]].filter(p => p[0].length !== 0)), mat, L);
    }
    // Bornes : poteau blanchi, bande rouge, catadioptre
    poser(ctx, tint([[new THREE.CylinderGeometry(.055, .07, .95, 10).translate(0, .42, 0), '#e6dccb', { rough: .8 }], [new THREE.CylinderGeometry(.0585, .0605, .16, 10).translate(0, .72, 0), '#b3321e', { rough: .6 }], [new THREE.SphereGeometry(.055, 10, 5, 0, 6.3, 0, 1.57).translate(0, .895, 0), '#e6dccb', { rough: .8 }], [[box(.02, .09, .06, -.058, .58, 0), box(.02, .09, .06, .058, .58, 0)], '#ffffff', { em: 1.6, tint: 1, rough: .2 }]]), mat, bornes);
  }

  Decor.part('canyon', 'terrain', 0, function* (ctx) {
    const { T, HW, S, setGround } = ctx, tx = yield* forger(), plan = faire_plan(T, HW), F = yield* champs(ctx, plan), R = yield* terrain(ctx, F), W = yield* parois(ctx, F, R), mat = matiere('sol', () => matiereSol(tx));
    if (Decor.souffle()) yield; const bord = HW + 3.75, sol = (x, y) => { const z = R.sol(x, y); F.proche(x, y); return F.A.i >= 0 && F.A.d < bord ? Math.max(z, F.A.zr + (F.A.d < HW ? 0 : hauteurBord(F.A.d - HW))) : z; };
    setGround(sol); const ombre = ombres(ctx, tx, F, R); if (Decor.souffle()) yield; tx.eau.value = F.eau;
    accotements(ctx, R.C); if (Decor.souffle()) yield; bouts(ctx, F, R.C); aiguilles(ctx, F, R, W); arches(ctx, F, W, plan); if (Decor.souffle()) yield; R.C.livre(ctx, mat, {}); if (Decor.souffle()) yield; W.C.livre(ctx, mat, {}); if (Decor.souffle()) yield; W.D.livre(ctx, mat, { cast: true });
    const om = ctx.add(geometrie({ position: [new Float32Array(W.rideau.P), 3] }, Uint32Array.from(W.rideau.I)), matiere('rideau', () => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })), { cast: true, noRecv: 1 }); om.frustumCulled = false; om.renderOrder = -8; om.userData.reflet = false; W.rideau.P = W.rideau.I = null; // les fonctions du décor gardent W : rien de lourd ne doit y rester
   
    if (typeof Regard !== 'undefined' && Regard.parois) Regard.parois.set(T, (x, y) => lirePres(F, W.pres, x, y));
    S.canyon = { zones: plan.zones, zone: (s, c) => { const i = ((Math.round(s) % T.N) + T.N) % T.N, v = (c > 0 ? plan.G : plan.D)[i]; return v > .5 ? 1 : v < -.5 ? -1 : 0; }, falaise: (x, y) => lirePres(F, W.pres, x, y), gorge: (x, y) => { F.etages(x, y); return F.A.f3 > -4; }, eau: F.eau, ombre, F, R, pieds: W.pieds, plan, arches: W.arches };
    rochers(ctx, F, W, sol, mat); if (Decor.souffle()) yield; bordures(ctx, plan);
  });

  /* ================================ ROUTE ================================ */
  function matiereRoute(tx, uTouge, neige, et) { // neige : fine couche d'hiver, avec les traces des pneus (voir RouteKit et Traces)
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .32 }); m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniformes(tx), { tMacro: { value: RouteKit.texMacro() }, tFiss: uTouge.tFiss, tGrain: uTouge.tGrain, uHW: uTouge.uHW }, neige ? { ...Saison.uniformes(), ...Traces.u } : {});
      s.vertexShader = 'attribute vec4 va,vb;varying vec4 vA,vB;varying vec3 vMonde;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvA=va;vB=vb;vMonde=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = 'varying vec4 vA,vB;varying vec3 vMonde;uniform sampler2D tMacro,tFiss,tGrain;uniform float uHW;vec3 NM=vec3(0.,1.,0.);\n' + (neige ? '#define NEIGE\n#define FINE\n#define ECLAT vec3(1.8,1.4,1.)\n' + Traces.lire(et) + RouteKit.NEIGE_TETE : '') + TETE + `
        float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float bande(float d,float l,float w){return clamp((l-abs(d))/w+.5,0.,1.)*min(1.,2.*l/w);}
        float gau(float x){return exp(-x*x);}\n` + ECLAIRAGE(s.fragmentShader
        .replace('#include <map_fragment>', `
          ${neige ? Traces.ici(et, 'vA.y') : ''}vec2 P=vMonde.xz;float off=vA.x,s=vA.y,ao=abs(off),wo=fwidth(off)+1e-4,ws=fwidth(s)+1e-4,loin=length(vViewPosition);
          vec4 mc1=texture2D(tMacro,P*.0113),mc2=texture2D(tMacro,P*.061+.37),mc3=texture2D(tMacro,P.yx*.33),g1=texture2D(tGrain,P*.7),g2=texture2D(tGrain,mat2(.8,.6,-.6,.8)*P*.17+.21),fi=texture2D(tFiss,vec2(off,s)/16.);
          vec2 r2=g2.rg-.5;vec3 pente=vec3(g1.r-.5,0.,g1.g-.5)*1.1+vec3(.8*r2.x+.6*r2.y,0.,-.6*r2.x+.8*r2.y)*.3;float rugo=.93;
          // bitume brûlé par le soleil, gravillons apparents
          vec3 col=vec3(.158,.136,.120)*mix(.62,1.32,g1.b*.5+g1.a*.5)*mix(.88,1.12,g2.a*.6+g2.b*.4)*(.76+.48*mc1.r)*(.86+.28*mc2.g);
          col*=.94+.12*smoothstep(-.3,.3,off+.4*(mc2.a-.5)); // les deux voies n'ont pas le même âge
          // réparations : grandes plaques plus sombres, une par demi-voie, bordées de goudron
          float ca=floor(s/34.),h1=hs(vec2(ca,1.)),d1=max(abs(off-(hs(vec2(ca,2.))<.5?-1.:1.)*uHW*.47)-uHW*(.2+.22*hs(vec2(ca,4.))),abs(s-(ca+.5)*34.)-3.-11.*hs(vec2(ca,3.)));
          float neuf=step(.42,h1)*clamp(.5-d1/(wo+ws),0.,1.);col=mix(col,vec3(.062,.056,.055)*(.6+.8*g1.b)*(.8+.4*mc2.r),neuf*.82);
          float goudron=step(.42,h1)*bande(d1,.05,wo+ws)*.85;
          // serpents de goudron sur les fissures, joints de coulée
          goudron=max(goudron,fi.g*.62*(1.-neuf));goudron=max(goudron,bande(off-.06*(mc3.g-.5)-.02,.025,wo)*.5);
          goudron=max(goudron,bande(mod(s+7.+.25*sin(off*1.1),47.)-23.,.045,ws)*.9);
          col*=1.-.75*fi.r*(1.-neuf);col=mix(col,vec3(.014,.012,.012),goudron*.9);rugo=mix(rugo,.72,goudron);pente*=1.-.7*goudron;
          col*=1.-.42*fi.b*smoothstep(.35,.6,mc2.b);
          // gomme : trajectoire et traces de freinage
          float strie=texture2D(tMacro,vec2(off*.55,s*.006)).b,strie2=texture2D(tMacro,vec2(off*1.7+.3,s*.011)).r,dl=off-vA.z;
          float gomme=clamp((gau((dl-.8)/.42)+gau((dl+.8)/.42)+.5*gau(dl/2.1))*(.3+1.1*strie)*vA.w+vA.w*.8*smoothstep(.58,.82,strie2)*gau(dl/3.2),0.,1.);
          float cz=floor(s/61.),hz=hs(vec2(cz,8.)),lz=(s-cz*61.-8.)/42.,ax=(hz-.5)*7.+sin(lz*2.2+hz*9.)*1.2; // dérapages isolés
          gomme=max(gomme,step(.35,hz)*(bande(off-ax,.13,wo)+bande(off-ax-1.55,.13,wo))*smoothstep(0.,.15,lz)*smoothstep(1.,.5,lz)*(.35+.6*strie2));
          col=mix(col,col*.27,gomme*.85);rugo=mix(rugo,.66,gomme*.8);
          // peinture : double jaune au milieu (discontinue en ligne droite), blanc au bord
          float vir=smoothstep(.006,.012,abs(vB.z)),jaune=max(bande(ao-.14,.055,wo)*vir,max(bande(off-.14,.055,wo)*step(.5,hs(vec2(floor(s/260.),5.))),bande(off+.14,.055,wo)*bande(mod(s,12.)-3.,3.,ws))*(1.-vir));
          float blanc=bande(ao-uHW+.5,.075,wo),use=smoothstep(.16,.60,1.22-.72*(.55*mc3.b+.42*mc2.r+.35*(1.-g1.b))-gomme*.35),pe=max(blanc,jaune)*use*(1.-.75*goudron);
          col=mix(col,mix(vec3(.70,.66,.58),vec3(.74,.40,.04),step(blanc,jaune-.001))*(.72+.3*g1.b)*(1.-.4*gomme),pe*.94);rugo=mix(rugo,.6,pe*.8);pente*=1.-.5*pe;
          // sable : mord les bords en langues, s'étale au milieu par plaques, serpente avec le vent
          float lg=texture2D(uBruit,vec2(s*.021,off*.05)).r*.7+mc3.r*.35+mc2.b*.25,bordS=smoothstep(uHW-1.5*lg*lg-.05,uHW+.05,ao);
          float voile=smoothstep(.62,.86,mc1.b*.7+mc2.r*.4)*.34*(1.-.7*gomme);
          vec2 vent=vec2(P.x*.055+P.y*.02-uT*.55,P.y*.33-P.x*.12);float serp=smoothstep(.60,.90,texture2D(uBruit,vent).r*.75+texture2D(uBruit,vent*2.1+.3).g*.4)*.26*smoothstep(190.,30.,loin);
          float sab=clamp(max(bordS,voile)*(.45+1.1*g2.b*.6+.5*mc3.a)+serp,0.,.96);
          vec4 gs=texture2D(uSable,P*.21);col=mix(col,mix(vec3(.38,.19,.11),vec3(.50,.29,.17),mc2.g)*(.75+.4*gs.b),sab);pente=mix(pente,vec3(gs.x-.5,0.,gs.y-.5)*1.1,sab*.8);rugo=mix(rugo,.95,sab);
          // mirage : au ras du bitume chaud, très loin, la route reflète le ciel
          vec3 vu=normalize(vMonde-cameraPosition);float ras=smoothstep(.030,.008,abs(vu.y))*smoothstep(110.,260.,loin)*(1.-sab*.6);
          ras*=.55+.45*sin(uT*3.+s*.35+sin(uT*1.7+off*2.));vec3 mirage=teinteAir(vu)*1.05;
          vec3 lueur=vec3(0.);
          #ifdef NEIGE
            ${RouteKit.NEIGE_SOL}
            ras=0.;
          #endif
          diffuseColor.rgb=mix(col,vec3(0.),ras*.6);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rugo;').replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(pente,0.)).xyz);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=mirage*ras*.6+lueur;'));
    };
    m.customProgramCacheKey = () => 'route-canyon' + (neige ? et ? 'NE' : 'N' : ''); return m;
  }
  Decor.part('canyon', 'route', 10, function* (ctx) {
    const tx = outils(), { mesh } = RouteKit.chaussee(ctx, 'touge'), vieux = mesh.material, uni = vieux.userData.uni, faux = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    if (Decor.souffle()) yield; const hiver = RouteKit.temps('canyon') === 'N';
    vieux.onBeforeCompile(faux); if (Decor.souffle()) yield; mesh.material = matiere('route' + (hiver ? Traces.etages(ctx.T) ? 'NE' : 'N' : ''), () => matiereRoute(tx, { tFiss: uni.tFiss, tGrain: faux.uniforms.tGrain, uHW: uni.uHW }, hiver, Traces.etages(ctx.T)));
  });

  /* ================================ EAU ET PLAINE LOINTAINE ================================ */
  Decor.part('canyon', 'horizon', 20, ctx => {
    const { S, add } = ctx, tx = outils(), F = S.canyon.F, cx = F.x0 + F.LX / 2, cy = F.y0 + F.LY / 2;
    const eau = add(new THREE.PlaneGeometry(F.LX, F.LY).rotateX(-Math.PI / 2).translate(cx, F.eau, -cy), matiere('eau', () => shader(tx, {
      vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}',
      fragmentShader: `varying vec3 vW;void main(){vec3 e=vW-cameraPosition;float d=length(e);vec3 v=e/d;vec2 p=vW.xz;
        vec2 o=(texture2D(uBruit,p*.021+vec2(uT*.012,uT*.005)).ra-.5)*.8+(texture2D(uBruit,p.yx*.063-vec2(uT*.02,uT*.008)).ar-.5)*.6;
        vec3 n=normalize(vec3(o.x*.16,1.,o.y*.16)),r=reflect(v,n);float fr=.06+.94*pow(1.-max(0.,dot(-v,n)),4.);
        vec3 ciel=mix(vec3(1.0,.50,.30),vec3(.16,.22,.42),smoothstep(0.,.6,r.y));float so=max(0.,dot(r,uSol));ciel+=vec3(1.6,.9,.45)*pow(so,24.);
        float om=ombreSol(vW,vec3(0.,1.,0.)).x;vec3 c=mix(vec3(.10,.075,.045),vec3(.05,.10,.095),.6)*(.35+.65*om)+ciel*fr*.9+vec3(1.,.8,.55)*pow(so,260.)*2.*om;
        c+=vec3(.5,.36,.26)*smoothstep(.80,.93,texture2D(uBruit,p*.05-vec2(uT*.03,0.)).g)*.25;gl_FragColor=vec4(brume(c,vW),1.);${FIN}}`,
    })), { noRecv: 1 }); eau.renderOrder = -4;
    const P = [], N = [], K = [], E = 5200, z = F.zm - 4.2, a = F.x0 + 1, b = F.x0 + F.LX - 1, c = F.y0 + 1, d = F.y0 + F.LY - 1;
    for (const [x0, y0, x1, y1] of [[a - E, c - E, b + E, c], [a - E, d, b + E, d + E], [a - E, c, a, d], [b, c, b + E, d]]) for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y0], [x1, y1], [x0, y1]]) { P.push(x, z, -y); N.push(0, 1, 0); K.push(0); }
    const m = add(geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], creux: [new Float32Array(K), 1] }), matiere('sol', () => matiereSol(tx)), { noRecv: 1 }); m.frustumCulled = false;
  });

  /* ================================ CIEL ================================ */
  // Mesas lointaines : vraie géométrie, attachée à la caméra (elles sont « à l'infini »)
  let lointain = null;
  function mesasLointaines() {
    if (lointain) return lointain; const NA = 1300, NR = 34, P = new Float32Array((NA + 1) * (NR + 1) * 3), N = new Float32Array(P.length), I = [];
    const alt = (a, R) => {
      const x = Math.cos(a) * R / 420, y = Math.sin(a) * R / 420, v = bruit(x * 7 + 3, y * 7) * .05, m = fbm(x + 20, y + 11, 3) + v, m2 = fbm(x * 1.9 + 50, y * 1.9 + 8, 3) + v, av = 1 - doux(3050, 3400, R) * .25;
      let h = doux(.50, .53, m) * 85 + Math.max(0, Math.min(1, (m - .44) / .06)) * 26 + doux(.585, .605, m) * 75 + doux(.67, .685, m) * 60; h = Math.max(h, (doux(.63, .645, m2) * 150 + Math.max(0, Math.min(1, (m2 - .57) / .06)) * 34) * (.7 + .6 * bruit(x, y + 40)));
      return h * av * (.75 + .5 * doux(2300, 3300, R)) + bruit(x * 26, y * 26) * 5 - 8;
    };
    const Z = new Float32Array((NA + 1) * (NR + 1)), ray = j => 2250 + 1300 * (j / NR); for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) Z[j * (NA + 1) + i] = i === NA ? Z[j * (NA + 1)] : alt(i / NA * 6.283185, ray(j));
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
      const k = j * (NA + 1) + i, a = i / NA * 6.283185, R = ray(j), c = Math.cos(a), s = Math.sin(a), dr = (Z[Math.min(NR, j + 1) * (NA + 1) + i] - Z[Math.max(0, j - 1) * (NA + 1) + i]) / (2600 / NR), da = (Z[j * (NA + 1) + (i + 1) % NA] - Z[j * (NA + 1) + (i + NA - 1) % NA]) / (R * 12.56637 / NA), x = -(dr * c - da * s), y = -(dr * s + da * c), l = 1 / Math.hypot(x, y, 1);
      P.set([c * R, Z[k], -s * R], k * 3); N.set([x * l, l, -y * l], k * 3); if (i < NA && j < NR) I.push(k, k + NA + 1, k + 1, k + 1, k + NA + 1, k + NA + 2);
    }
    return lointain = geometrie({ position: [P, 3], normal: [N, 3] }, Uint32Array.from(I));
  }
  function vautour() { // ailes à doigts écartés, corps, queue
    const P = [], T = (...v) => P.push(...v), cote = s => {
      const L = [[0, 0, .26, -.2], [.5, .05, .27, -.22], [1.0, .08, .22, -.26], [1.35, .1, .12, -.28]]; for (let k = 0; k < 3; k++) { const [z, y, a, b] = L[k], [w, h, c, d] = L[k + 1]; T(a, y, z * s, c, h, w * s, b, y, z * s, c, h, w * s, d, h, w * s, b, y, z * s); }
      for (let k = 0; k < 5; k++) { const x = .1 - k * .085, a = .30 - k * .22; T(x, .1, 1.33 * s, x - .075, .1, 1.33 * s, x + a * .5, .2 - k * .02, (1.85 - k * .06) * s); }
    }; cote(1); cote(-1); T(-.2, 0, .06, -.2, 0, -.06, -.62, .02, .17, -.2, 0, -.06, -.62, .02, -.17, -.62, .02, .17);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const c = new THREE.SphereGeometry(.13, 8, 6).scale(2.3, .8, .9).toNonIndexed(), b = new THREE.SphereGeometry(.06, 6, 5).scale(1.6, 1, 1).translate(.36, -.02, 0).toNonIndexed(), A = [g, c, b], q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(A.flatMap(h => Array.from(h.attributes.position.array)), 3)); return q;
  }
  Decor.part('canyon', 'ciel', 30, function* (ctx) {
    const { T, S, add, grp, r, tick } = ctx, tx = outils(), F = S.canyon.F, suivre = 'gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+q,1.);gl_Position.z=gl_Position.w*.999999;';
    const voute = add(new THREE.SphereGeometry(2800, 48, 28), matiere('voute', () => shader(tx, {
      side: THREE.BackSide, depthWrite: false, vertexShader: `varying vec3 vD;void main(){vD=position;vec3 q=position;${suivre}}`,
      fragmentShader: `varying vec3 vD;
        // nappe de nuages en couches, vue par dessous
        float nappe(vec2 p){float t=uT*.0016;float a=texture2D(uBruit,p*vec2(.055,.10)+vec2(t,.1)).r,b=texture2D(uBruit,p*vec2(.17,.30)+vec2(t*1.6,.4)).a,c=texture2D(uBruit,p*vec2(.55,.85)-vec2(t*2.,.2)).g;return a*.60+b*.30+c*.16;}
        // cumulus dressés sur l'horizon : (azimut, hauteur)
        float tours(vec2 q){float base=texture2D(uBruit,vec2(q.x*.34+.17,.31)).r*.62+texture2D(uBruit,vec2(q.x*1.05,.77)).a*.30;float h=q.y/.30;
          float d=texture2D(uBruit,vec2(q.x*.75,q.y*1.9)+vec2(uT*.0009,0.)).a*.5+texture2D(uBruit,vec2(q.x*2.1,q.y*5.2)+.3).r*.34+texture2D(uBruit,vec2(q.x*6.,q.y*14.)+.6).g*.17;
          return (d-.36+(base-.52)*1.5-h*.55)*smoothstep(.02,.055,q.y+.02*d)-smoothstep(.22,.40,q.y)*.5;}
        void main(){vec3 d=normalize(vD);float h=max(d.y,-.05),m=max(0.,dot(d,uSol)),mh=max(0.,dot(d.xz/max(length(d.xz),1e-5),normalize(uSol.xz))),venus=(h-.16)/.07; // jamais pow() d'un nombre négatif : indéfini sur beaucoup de cartes
          vec3 c=mix(vec3(.43,.34,.40),vec3(.93,.53,.33),smoothstep(-.3,.8,mh+.2));c=mix(c,vec3(1.25,.72,.36),pow(mh,5.)*.85);
          vec3 mi=mix(vec3(.25,.27,.40),vec3(.60,.38,.33),smoothstep(0.,.9,mh));
          c=mix(c,mi,smoothstep(.03,.24,h));c=mix(c,vec3(.075,.135,.26),smoothstep(.13,.52,h));c=mix(c,vec3(.028,.056,.13),smoothstep(.55,1.,h));
          // ceinture de Vénus à l'opposé du soleil
          c+=vec3(.15,.06,.07)*exp(-venus*venus)*smoothstep(.3,0.,mh);
          c+=vec3(1.1,.48,.18)*pow(m,10.)*.35+vec3(1.4,.85,.40)*pow(m,60.)*.45;
          // disque du soleil, énorme, aplati et rayé par la brume
          vec3 ux=normalize(cross(vec3(0.,1.,0.),uSol)),uy=cross(uSol,ux);vec2 so=vec2(dot(d,ux),dot(d,uy)*1.08);float ds=length(so),dis=smoothstep(.0545,.0520,ds)*step(0.,dot(d,uSol));
          float raie=.82+.18*smoothstep(-.03,.03,so.y+.006*sin(so.y*420.));vec3 cs=mix(vec3(2.6,.80,.20),vec3(3.6,2.0,.80),smoothstep(-.05,.04,so.y))*raie;
          float voile=1.,occ=0.;
          // rayons : les nuages placés près du soleil découpent la lumière
          float an=atan(so.y,so.x+1e-7),ra=texture2D(uBruit,vec2(an*.42,uT*.0025+.2)).r*.6+texture2D(uBruit,vec2(an*1.3,.7-uT*.003)).a*.4;c+=vec3(1.3,.70,.32)*smoothstep(.46,.86,ra)*exp(-ds*3.1)*smoothstep(.03,.12,ds)*.62*step(0.,dot(d,uSol));
          c=mix(c,cs,dis);
          // nappe haute : bancs moutonnés, dorés du côté du soleil, gris mauve au coeur
          if(d.y>.012){vec2 p=d.xz/(d.y+.10)*1.6,vs=normalize(uSol.xz);float n=nappe(p),av=nappe(p+vs*.35)*.6+nappe(p+vs*.9)*.4,ep=smoothstep(.50,.80,n),lum=smoothstep(-.10,.16,n-av);
            vec3 dore=mix(vec3(.80,.27,.17),vec3(1.7,.76,.28),pow(mh,2.)),gris=mix(vec3(.13,.10,.19),vec3(.34,.16,.17),mh);
            vec3 cn=mix(gris,dore,clamp(lum*.85+.35*(1.-ep),0.,1.));cn+=dore*pow(m,5.)*(1.-ep)*.5;c=mix(c,cn,ep*smoothstep(.012,.12,d.y)*(.95-.4*smoothstep(.6,1.,d.y))*(1.-dis*.55));}
          // cumulus : bourgeons éclairés de côté et par dessous
          {vec2 q=vec2(atan(d.z,d.x+1e-7)*1.2,d.y);float n=tours(q),f=smoothstep(0.,.16,n);if(f>0.){vec2 vs=vec2(sign(sin(atan(uSol.z,uSol.x)-atan(d.z,d.x+1e-7)))*.028,-.014);float lum=smoothstep(-.10,.20,(n-tours(q+vs))*.6+(n-tours(q+vs*2.6))*.4+.02);
            vec3 cl=mix(vec3(.90,.45,.38),vec3(1.8,.95,.45),pow(mh,2.)),bas=mix(vec3(.20,.17,.31),vec3(.42,.22,.25),mh),cn=mix(bas,cl,lum);cn+=cl*(1.-f)*pow(m,4.)*.8;cn=mix(cn,c,.15+.5*smoothstep(.13,.0,d.y));c=mix(c,cn,f*(1.-.75*dis));}}
          c=mix(gout(c),teinteAir(d)*1.02,smoothstep(.075,-.01,d.y)*.9);gl_FragColor=vec4(c,1.);${FIN}}`,
    })), { noRecv: 1 }); voute.renderOrder = -9; voute.frustumCulled = false; voute.userData.reflet = false;
    const m = add(mesasLointaines(), matiere('mesas', () => shader(tx, {
      uniforms: { uBase: tx.base = tx.base || { value: 0 } }, vertexShader: 'uniform float uBase;varying vec3 vW,vN;varying float vY;void main(){vY=position.y;vN=normal;vW=vec3(position.x+cameraPosition.x,position.y+uBase,position.z+cameraPosition.z);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}',
      fragmentShader: `varying vec3 vW,vN;varying float vY;void main(){vec3 n=normalize(vN),e=vW-cameraPosition;float d=length(e);vec4 b=texture2D(uBruit,vec2(e.x+e.z,e.y*.4)*.0021),g=texture2D(uBruit,vec2(e.x-e.z,e.y*.15)*.011);
        vec4 st=texture2D(uStrate,vec2(.5,fract(vY*.0024+b.r*.02+.1)));vec3 c=mix(st.rgb*st.rgb,vec3(.42,.19,.10),.35+.4*smoothstep(.6,.95,n.y))*(.7+.6*g.g);n=normalize(n+vec3(g.r-.5,0.,g.a-.5)*.9);c=mix(c,vec3(.72,.75,.82),uNeige_*smoothstep(.45,.75,n.y+(b.r-.5)*.4));
        float l=max(0.,dot(n,normalize(uSol+vec3(0.,.12,0.))));c=c*(vec3(3.0,1.75,.95)*l+vec3(.32,.30,.52)*(.6+.4*n.y));
        vec3 air=teinteAir(e);float a=1.-exp(-(d-900.)/1500.);a=mix(a,1.,.9*exp(-max(0.,vY-2.)/38.));c=mix(c,air,clamp(a,0.,.97));gl_FragColor=vec4(c,1.);${FIN}}`,
    })), { noRecv: 1 }); if (Decor.souffle()) yield; m.renderOrder = -6; m.frustumCulled = false; tx.base.value = F.zm - 4;
    // vautours portés par les ascendances
    const V = 14, oiseaux = new THREE.InstancedMesh(vautour(), matiere('oiseau', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(.035, .022, .02), side: THREE.DoubleSide, fog: true })), V), L = []; oiseaux.instanceMatrix.setUsage(THREE.DynamicDrawUsage); oiseaux.frustumCulled = false; Decor.volant(oiseaux); const survol = Decor.survol(ctx); grp.add(oiseaux);
    for (let k = 0; k < V; k++) { const g = Math.floor(k / 3), i = Math.floor((g + .4) / 5 * T.N) % T.N, sg = g % 2 ? 1 : -1; L.push({ x: T.X[i] - T.TY[i] * sg * 60, y: T.Y[i] + T.TX[i] * sg * 60, z: T.Z[i] + 42 + r() * 34, R: 18 + r() * 34, a: r() * 6.28, v: (.16 + r() * .08) * sg, s: 1.5 + r() * .6 }); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), U = new THREE.Vector3();
    tick(t => { for (let k = 0; k < V; k++) { const o = L[k]; if (survol.pret && o.but === undefined) o.but = Math.max(o.z, survol.min(o.x, o.y, 9, o.R + 4)); if (o.but > o.z) o.z = Math.min(o.but, o.z + .1); const a = o.a + t * o.v, bat = Math.max(0, Math.sin(t * .35 + k * 2)) ** 14 * Math.sin(t * 7 + k); P.set(o.x + Math.cos(a) * o.R, o.z + Math.sin(t * .2 + k) * 4, -(o.y + Math.sin(a) * o.R)); E.set((o.v > 0 ? -1 : 1) * .38, a + (o.v > 0 ? 1.571 : -1.571), 0, 'YZX'); U.set(o.s, o.s * (1 + bat * 2.6), o.s * (1 - Math.abs(bat) * .12)); oiseaux.setMatrixAt(k, M.compose(P, Q.setFromEuler(E), U)); } oiseaux.instanceMatrix.needsUpdate = true; });
  });
})();
