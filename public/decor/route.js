/* Vécu des objets : la matière commune des décors (Decor.matter) reçoit une usure fine, fixée à l'objet et différente pour chaque
   exemplaire : teinte irrégulière, coulures sur les faces verticales, poussière sur le dessus, pied sali. Deux lectures de texture. */
(() => {
  const d = Decor.matter, vues = new WeakSet();
  Decor.matter = (o = {}) => o.transparent || o.envMapIntensity === .9 /* pièces de voiture */ ? d(o) : Decor.vecu(d(o));
  /* Pour une autre matière standard : ancre = ligne après laquelle la couleur est connue ; rug, met, lum = expressions du shader ;
     rugo = ligne qui fixe la rugosité ; force 0 à 1. */
  Decor.vecu = (m, { ancre = '#include <color_fragment>', rug = 'vAux.z', met = 'vAux.w', lum = 'vAux.x', rugo = 'float roughnessFactor=roughness*vAux.z;', force = 1 } = {}) => {
    if (vues.has(m)) return m; vues.add(m); const avant = m.onBeforeCompile, cle = m.customProgramCacheKey;
    m.onBeforeCompile = s => {
      avant(s); s.uniforms.tVecu = { value: RouteKit.texMacro() };
      s.vertexShader = 'varying vec4 vObj;varying vec3 vObN;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj=vec4(position,0.);vObN=normal;
        #ifdef USE_INSTANCING
          vObj.xyz*=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vObj.w=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.211);
        #endif`);
      s.fragmentShader = 'varying vec4 vObj;varying vec3 vObN;uniform sampler2D tVecu;\n' + s.fragmentShader.replace(ancre, `${ancre}
        float vR=0.;
        #if GAMMA_FACTOR != 3
        { vec3 p=vObj.xyz,n=abs(vObN); float mat=smoothstep(.3,.8,${rug})*(1.-.7*${met})*(1.-smoothstep(.6,1.4,${lum}))*${force.toFixed(2)}*(1.-.85*smoothstep(.01,.08,diffuseColor.g-max(diffuseColor.r,diffuseColor.b))), cote=1.-smoothstep(.5,.8,n.y);
          vec4 a=texture2D(tVecu,vec2(p.x+p.z*.9,p.y*.7+p.z-p.x*.3)*.083+vObj.w*7.),b=texture2D(tVecu,vec2((p.x*.9+p.z*1.1)*.9,p.y*mix(.9,.11,cote)+(p.x-p.z)*(1.-cote)*.7)+vObj.w*3.);
          float f=1.+mat*((a.r-.5)*.5+(b.g-.5)*.26); f*=1.-mat*cote*.33*smoothstep(.56,.82,b.b*.65+a.g*.4); f*=1.-mat*.22*smoothstep(.5,.0,p.y)*(.4+b.r);
          diffuseColor.rgb*=f; float po=mat*smoothstep(.6,.95,vObN.y)*smoothstep(.35,.7,a.b)*.22; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*vec3(1.1,1.04,.94)+.012,po); vR=(b.a-.5)*.3*smoothstep(.15,.4,${rug}); }
        #endif
        `).replace(rugo, `float roughnessFactor=clamp(roughness*${rug}+vR,.04,1.);`);
    };
    m.customProgramCacheKey = () => cle.call(m) + '|vecu'; m.needsUpdate = true; return m;
  };
})();

/* La route des trois ambiances : bitume, marquages, vibreurs, caniveaux, murets, glissières, chevrons, reflets mouillés.
   - Tout ce qui est peint (lignes, passages piétons, gomme, fissures) est calculé dans le shader du bitume :
     aucune surface superposée, donc aucun scintillement, même de loin.
   - Tout ce qui a du volume est courbé le long de la piste et fusionné par secteurs (voir Chantier). */
const RouteKit = (() => {
  const TAU = Math.PI * 2, borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const cache = {}, garde = (cle, f) => cache[cle] || (cache[cle] = f()); // textures et matières gardées d'un circuit à l'autre

  /* ---------- textures de données, toutes répétables sans raccord ---------- */
  function donnees(taille, data) {
    const t = new THREE.DataTexture(data, taille, taille, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  }
  // R, G = pente ; B = hauteur ; A = teinte de chaque grain
  function empreinte(n, haut, teinte, k) {
    return donnees(n, graver(n, haut, teinte, k));
  }
  function graver(n, haut, teinte, k) {
    const borne = (v, a, b) => Math.max(a, Math.min(b, v)), d = new Uint8Array(n * n * 4), m = n - 1;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, dx = (haut[y * n + (x - 1 & m)] - haut[y * n + (x + 1 & m)]) * k, dy = (haut[(y - 1 & m) * n + x] - haut[(y + 1 & m) * n + x]) * k, l = 127 / Math.hypot(dx, dy, 1);
      d[i * 4] = 128 + dx * l; d[i * 4 + 1] = 128 + dy * l; d[i * 4 + 2] = borne(haut[i], 0, 1) * 255; d[i * 4 + 3] = borne(teinte[i], 0, 1) * 255;
    }
    return d;
  }
  // Texture calculée dans l'atelier si possible ; f : fonction pure (Sim.rng et graver y sont connus) qui rend les octets
  const NOYAUX = { grain: () => dessinGrain, herbe: () => dessinHerbe, macro: () => dessinMacro }; for (const k in NOYAUX) Decor.noyau('route-' + k, () => `(()=>{const Sim={rng:${Sim.rng}},graver=${graver};return ${NOYAUX[k]()}})()`);
  function surMesure(nom, n) { const t = donnees(n, null); t.needsUpdate = false; Decor.tache('route-' + nom, [], NOYAUX[nom](), d => { t.image.data = d; t.needsUpdate = true; }); return t; }
  // Gravillons serrés les uns contre les autres, pris dans le bitume
  const texGrain = () => garde('grain', () => surMesure('grain', 512)); const dessinGrain = () => {
    const n = 512, m = n - 1, h = new Float32Array(n * n), t = new Float32Array(n * n).fill(.4), r = Sim.rng(71);
    for (let q = 0; q < 15000; q++) {
      const R = 1.5 + r() * r() * 3.6, cx = r() * n, cy = r() * n, a = r() * 3.14, e = .65 + r() * .35, c = Math.cos(a), s = Math.sin(a), top = .5 + r() * .5, ton = r(), k = Math.ceil(R);
      for (let y = -k; y <= k; y++) for (let x = -k; x <= k; x++) {
        const u = (x * c + y * s) / R, v = (y * c - x * s) / (R * e), d = u * u + v * v; if (d > 1) continue;
        const i = ((cy + y | 0) & m) * n + ((cx + x | 0) & m), z = top * Math.min(1, (1 - d) * 2.2); if (z > h[i]) { h[i] = z; t[i] = ton; }
      }
    }
    return graver(n, h, t, 1.5);
  };
  // Brins d'herbe tondus, couchés en tous sens
  const texHerbe = () => garde('herbe', () => surMesure('herbe', 512)); const dessinHerbe = () => {
    const n = 512, m = n - 1, h = new Float32Array(n * n), t = new Float32Array(n * n).fill(.2), r = Sim.rng(72);
    for (let q = 0; q < 15000; q++) {
      let x = r() * n, y = r() * n; const a = -1.57 + (r() - .5) * 2.2, l = 9 + r() * 17, ton = r(), top = .35 + r() * .65;
      for (let k = 0; k < l; k++) { const z = top * (.35 + .65 * k / l); for (let w = 0; w < 2; w++) { const i = ((y | 0) & m) * n + ((x + w | 0) & m); if (z > h[i]) { h[i] = z * (w ? .8 : 1); t[i] = ton * .6 + .4 * k / l; } } x += Math.cos(a); y += Math.sin(a); }
    }
    return graver(n, h, t, 1.2);
  };
  // Quatre bruits doux indépendants, pour casser la répétition à grande échelle
  const texMacro = () => garde('macro', () => surMesure('macro', 256)); const dessinMacro = () => {
    const n = 256, d = new Uint8Array(n * n * 4), r = Sim.rng(73), S = new Float32Array(n * n);
    for (let c = 0; c < 4; c++) {
      S.fill(0);
      for (const [p, w] of [[4, .36], [8, .27], [16, .18], [32, .12], [64, .07]]) {
        const G = Array.from({ length: p * p }, () => r()), q = n / p;
        for (let y = 0; y < n; y++) { let v = y / q; const j = v | 0; v -= j; v = v * v * (3 - 2 * v); const a = j * p, b = (j + 1) % p * p; for (let x = 0; x < n; x++) { let u = x / q; const i = u | 0; u -= i; u = u * u * (3 - 2 * u); const e = (i + 1) % p; S[y * n + x] += w * ((G[a + i] * (1 - u) + G[a + e] * u) * (1 - v) + (G[b + i] * (1 - u) + G[b + e] * u) * v); } }
      }
      for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(1, (S[i] - .5) * 2 + .5)) * 255;
    }
    return d;
  };
  // R = fissures, G = coulures de goudron sur les fissures, B = taches d'huile et traces de freinage
  const texFissures = () => garde('fissures', () => {
    const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), r = Sim.rng(74);
    g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
    const partout = f => { for (const x of [-n, 0, n]) for (const y of [-n, 0, n]) { g.save(); g.translate(x, y); f(); g.restore(); } };
    const trait = (P, w, col) => { g.strokeStyle = col; g.lineWidth = w; partout(() => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }); };
    const chemin = (x, y, a, l, flou) => { const P = [[x, y]]; for (let k = 0; k < l; k++) { a += (r() - .5) * flou; P.push([x += Math.cos(a) * 7, y += Math.sin(a) * 7]); } return P; };
    for (let i = 0; i < 9; i++) { const P = chemin(r() * n, r() * n, r() * 6.28, 30 + r() * 50, .9); trait(P, 2.2, '#f00'); for (let k = 0; k < 6; k++) { const q = P[Math.floor(r() * P.length)]; trait(chemin(q[0], q[1], r() * 6.28, 5 + r() * 14, 1.1), 1.3, '#a00'); } }
    for (let i = 0; i < 4; i++) trait(chemin(r() * n, r() * n, 1.57 + (r() - .5), 40 + r() * 60, .5), 6, '#0f0');
    for (let i = 0; i < 26; i++) { const x = r() * n, y = r() * n, R = 5 + r() * r() * 46, q = g.createRadialGradient(0, 0, 0, 0, 0, R), a = .25 + r() * .5; q.addColorStop(0, `rgba(0,0,255,${a})`); q.addColorStop(.6, `rgba(0,0,255,${a * .6})`); q.addColorStop(1, 'rgba(0,0,255,0)'); partout(() => { g.translate(x, y); g.scale(1, 1.5); g.fillStyle = q; g.fillRect(-R, -R, 2 * R, 2 * R); }); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
  });

  /* ---------- matières ---------- */
  const DEFS = { stade: '#define STADE\n', tokyo: '#define TOKYO\n', touge: '#define TOUGE\n' };
  /* Saison d'une matière : 'N' (neige), 'E' (eau : pluie ou averse passée) ou '' (sec, shader inchangé). Une matière par saison. */
  const temps = th => ({ neige: 'N', eau: 'E' })[Traces.modeDe(th)] || '';
  const SAISON = { '': '', N: '#define NEIGE\n', E: '#define EAU\n' };
  function monde(m, th, cle, unis, vert, frag, sais = '') { // branche un shader sur MeshStandardMaterial, avec la position dans le monde
    m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uT: Decor.time, tGrain: { value: texGrain() }, tMacro: { value: texMacro() } }, sais === 'N' ? Saison.uniformes() : {}, unis);
      s.vertexShader = DEFS[th] + SAISON[sais] + 'varying vec3 vW;varying vec3 vNW;\n' + vert.tete + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 q=vec4(transformed,1.); vec3 nq=normal;
        #ifdef USE_INSTANCING
          q=instanceMatrix*q; nq=mat3(instanceMatrix)*nq;
        #endif
          vW=(modelMatrix*q).xyz; vNW=mat3(modelMatrix)*nq; vNW/=max(length(vNW),1e-6); }\n` + vert.corps);
      s.fragmentShader = DEFS[th] + SAISON[sais] + 'uniform sampler2D tGrain,tMacro;uniform float uT;varying vec3 vW;varying vec3 vNW;\n' + frag.tete + s.fragmentShader
        .replace('#include <map_fragment>', frag.couleur)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(rugo,.03,1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(pente,0.)).xyz);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=lueur;');
    };
    m.customProgramCacheKey = () => cle + th + sais; return m;
  }
  /* Matière de tous les volumes (attributs de Decor.tint : color + aux = lumière, teinte, rugosité, métal).
     Plus une pièce est rugueuse, plus elle montre de grain, de salissure et de relief. */
  const brute = (th, sais = temps(th) === 'N' ? 'N' : '') => garde('brute' + th + sais, () => monde(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: th === 'touge' ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: th === 'tokyo' ? .22 : th === 'touge' ? .5 : .55 }), th, 'brute', {}, {
    tete: 'attribute vec4 aux;varying vec4 vAux;\n', corps: 'vAux=aux;\n#ifdef USE_INSTANCING_COLOR\nvColor.xyz=color*mix(vec3(1.),instanceColor,aux.y);\n#endif\n',
  }, {
    tete: 'varying vec4 vAux;\n', couleur: `
      vec3 an=abs(vNW); an*=an; an/=an.x+an.y+an.z;
      float mat=smoothstep(.45,.85,vAux.z)*(1.-vAux.w), rugo=vAux.z, metal=vAux.w;
      vec4 gx=texture2D(tGrain,vW.zy*.9), gy=texture2D(tGrain,vW.xz*.9), gz=texture2D(tGrain,vW.xy*.9);
      float hg=gx.b*an.x+gy.b*an.y+gz.b*an.z, tg=gx.a*an.x+gy.a*an.y+gz.a*an.z;
      vec4 ma=texture2D(tMacro,vec2(vW.x+vW.z,vW.y*.6+vW.z-vW.x)*.045), mb=texture2D(tMacro,vec2(vW.x-vW.z,vW.y*3.+(vW.x+vW.z)*an.y)*.19);
      vec3 pente=(vec3(0.,gx.g-.5,gx.r-.5)*an.x+vec3(gy.r-.5,0.,gy.g-.5)*an.y+vec3(gz.r-.5,gz.g-.5,0.)*an.z)*.75*mat;
      vec3 lueur=vColor*vAux.x; float recul=smoothstep(50.,190.,length(vViewPosition)); rugo=mix(rugo,.85,recul); metal*=1.-.6*recul; mat*=1.-.5*recul; // de loin, plus de reflets fins qui scintillent
      diffuseColor.rgb*=1.+mat*((hg-.5)*.34+(tg-.5)*.2+(ma.r-.5)*.4+(mb.g-.5)*.3);
      #ifndef TOUGE
        #ifdef STADE
          diffuseColor.rgb*=vec3(1.06,.97,1.); // tempère le vert renvoyé par la pelouse
        #endif
        float fil0=vW.x*.8+vW.z*.6,pied=smoothstep(.55,.0,vW.y)*(1.-an.y); // éclaboussures au pied, traînées de pneus
        diffuseColor.rgb*=1.-mat*(pied*(.25+.5*mb.r)+(1.-an.y)*.30*smoothstep(.45,.95,mb.b*.6+texture2D(tMacro,vec2(fil0*1.3,vW.y*.12)).r*.4));
        // frottements de pneus en longues traînées, peinture écaillée jusqu'au béton
        float flanc=(1.-an.y)*smoothstep(1.3,1.05,vW.y)*mat, fil=fil0; vec4 mt=texture2D(tMacro,vec2(fil*.021,vW.y*1.1+ma.b*.3)), me=texture2D(tMacro,vec2(fil,vW.y*1.3)*.47);
        float fr=smoothstep(.60,.76,mt.r*.8+me.g*.25)*smoothstep(.1,.35,vW.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025),flanc*fr*.55); rugo=mix(rugo,.6,flanc*fr*.5);
        float ecl=smoothstep(.745,.77,me.b*.75+hg*.12+mb.a*.2)*flanc; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.33,.31)*(.7+.5*hg),ecl*.7);
      #endif
      #ifdef TOKYO
        float mouille=an.y*mat*smoothstep(.3,.7,ma.g*.6+mb.a*.4); diffuseColor.rgb*=1.-.45*mouille; rugo=mix(rugo*.85,.3,mouille); pente*=1.-.8*mouille;
      #endif
      #ifdef NEIGE
        // neige tenue sur le dessus des volumes, accrochée par plaques aux faces penchées, soufflée au pied des murs
        float haut=vNW.y+(mb.g-.5)*.55+(hg-.5)*.16, tenue=smoothstep(.52,.74,haut)*smoothstep(-.2,.35,vNW.y), souffle=smoothstep(.80,.92,mb.r*.6+ma.b*.55)*(1.-an.y)*.55;
        #ifdef TOKYO
          tenue*=smoothstep(.30,.46,ma.r*.6+mb.g*.4+.12*smoothstep(.1,.3,vW.y)); souffle*=.4;
        #endif
        float ng=max(tenue,souffle)*step(vAux.x,1.2); lueur*=1.-.8*ng;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84)*(.86+.28*ma.r)*(.94+.12*hg),ng); rugo=mix(rugo,.82,ng); metal*=1.-ng; pente=mix(pente,(vec3(gy.r-.5,0.,gy.g-.5)*.35+vec3(ma.g-.5,0.,ma.b-.5)*.5)*(1.-.8*recul),ng);
      #endif` }, sais));

  /* ---------- neige sur la chaussée (partagée avec la route du canyon) ----------
     Variables attendues : P, off, s, ao, wo, ws, loin, mc1..3, g1, g2, col, rugo, pente, uHW, blanc et jaune (peinture). */
  const NEIGE_TETE = '#ifdef FINE\n#define POSM vMonde\n#else\n#define POSM vW\n#endif\n' + Saison.GLSL_ABRI + `
    // hauteur de la surface autour d'une trace, en mètres
    float trH(vec4 t){return t.g*(1.-t.r*.75)*.060-t.r*.055;}
    float trRnd(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*24634.63);}\n`;
  const NEIGE_SOL = `
    float cou;{
      float fonte=0.;
      #ifdef TOKYO
        fonte=.27;
      #elif defined(FINE)
        fonte=.13;
      #elif defined(STADE)
        fonte=-.07; // piste entretenue : couche plus égale, traces plus nettes
      #endif
      float toit=abri(POSM); fonte+=.62*toit; // sous un tunnel ou un pont : il ne reste que la neige apportée par les pneus
      float nz=mc3.r*.45+mc2.g*.35+g2.b*.2, ond=(texture2D(tMacro,vec2(s*.0052,.37)).r-.5)*1.7, rive=smoothstep(uHW-1.9,uHW-.25,ao+(mc3.g-.5)*.9);
      float dv=abs(abs(off+ond)-uHW*.46), e1=(dv-.78)/.27, e2=dv/.34, e3=(dv-1.42)/.30, vieux=exp(-e1*e1)*(.55+.6*mc2.b), crete=exp(-e2*e2)+exp(-e3*e3); /* pas de pow() : la base peut être négative, donc indéfinie */ // deux voies déjà roulées, petits bourrelets entre les roues
      vec4 gv=texture2D(tMacro,P*1.27+.13),tr=vec4(0.);float dt0=trBord(P);vec2 gr=vec2(0.),P1=P+(gv.rg-.5)*.11+(mc3.gb-.5)*.12; // bords irréguliers
      if(dt0>0.){
        tr=trLire(P1)*dt0;
        if(loin<85.){float e=max(uTrT.w,.02);vec4 a=trLire(P1+vec2(e,0.)),b=trLire(P1-vec2(e,0.)),c=trLire(P1+vec2(0.,e)),d=trLire(P1-vec2(0.,e));gr=vec2(trH(b)-trH(a),trH(d)-trH(c))*dt0/(2.*e)*smoothstep(85.,45.,loin);}
      }
      float creux=tr.r*(.86+.28*g1.b), frotte=smoothstep(.72,.98,tr.r), bosse=tr.g*(1.-tr.r)*(.35+1.2*gv.b);
      float ep=.60+.62*(nz-.5)+.55*rive-.30*vieux+.10*crete-fonte-.10*max(blanc,jaune);
      ep+=bosse*.35-creux*(.17+.42*tr.a)-.24*frotte*(.4+mc3.b)+frotte*(max(gv.a-.52,0.)*1.5+max(g2.a-.55,0.)*.5);
      cou=smoothstep(.10,.34,ep+(g1.b-.5)*.10+(gv.a-.5)*.14+(mc3.b-.5)*.12);
      // verglas : plaques lisses et sombres entre les bords, là où la neige a fondu puis gelé
      float glace=smoothstep(.60,.70,mc1.g*.55+mc2.r*.45+vieux*.05)*(1.-rive)*(1.-.75*frotte)*(1.-toit);
      vec3 sol=col*mix(.50,.62,g1.b), tasse=mix(vec3(.20,.225,.265),vec3(.38,.415,.465),smoothstep(.12,.85,ep+(mc3.a-.5)*.35));
      #if defined(STADE)||defined(FINE)
        // plein jour : neige damée claire ; le fond d'une trace garde une pellicule de neige fondue, jamais du bitume noir
        tasse=mix(vec3(.40,.435,.49),vec3(.60,.64,.69),smoothstep(.12,.85,ep+(mc3.a-.5)*.35)); sol=mix(sol,vec3(.215,.24,.28)*(.75+.5*gv.b),.35+.45*min(1.,tr.r*1.2));
      #endif
      vec3 nei=mix(tasse,vec3(.76,.80,.86),max(rive*rive*.9,bosse*.75))*(.88+.16*gv.b+.06*g1.a);
      #if defined(STADE)||defined(FINE)
        nei*=1.-.36*creux;
      #else
        nei*=1.-.60*creux;
      #endif
       nei=mix(nei,nei*vec3(.78,.92,1.14),.7*creux);
      #ifdef TOKYO
        nei*=.72;
      #elif defined(FINE)
        nei=mix(nei,nei*vec3(1.0,.86,.78),.45*(1.-ep));
      #endif
      vec4 gw=texture2D(tMacro,mat2(.6,.8,-.8,.6)*P*.62); vec3 pn=(vec3(gv.r-.5,0.,gv.g-.5)*.34+vec3(gw.b-.5,0.,gw.a-.5)*.42+vec3(g1.r-.5,0.,g1.g-.5)*.07)*(1.-.5*creux);
      // empreinte de la sculpture du pneu, de près, dans les traces de roulage
      float pres=smoothstep(17.,7.,loin)*smoothstep(.35,.55,tr.r)*(1.-frotte); 
      if(pres>0.){float c=abs(fract(off*5.5)-.5),q=fract(s*8.5+c*1.3),l=smoothstep(.30,.42,abs(q-.5))+smoothstep(.40,.47,c);l=min(l,1.);nei*=1.+pres*(l*.30-.14);pn+=vec3(dFdx(l),0.,dFdy(l))*pres*.25;}
      pn.xz+=gr*2.5; nei*=1.-.35*clamp(length(gr)*.6,0.,1.)*tr.r;
      col=mix(sol,nei,cou); rugo=mix(mix(.36,.62,toit),mix(.80,.52,creux*.7),cou); pente=mix(pente*.7,pn,cou);
      vec3 gl=mix(col*.62,vec3(.13,.165,.205)*(.8+.4*mc3.r),.72);
      #if defined(STADE)||defined(FINE)
        gl=mix(col*.62,vec3(.30,.36,.43)*(.8+.4*mc3.r),.72); // la glace rend le bleu du ciel
      #endif
      float gk=glace*(1.-.5*cou*(1.-glace))*.80; col=mix(col,gl,gk); rugo=mix(rugo,.10+.12*g2.b,gk); pente*=1.-.82*gk;
      // la peinture se devine sous la couche mince
      float pv=max(blanc,jaune); col=mix(col,mix(vec3(.80,.82,.84),vec3(.78,.55,.20),step(blanc,jaune-.001)),pv*.30*(1.-.6*cou)*(1.-gk*.4));
      // cristaux qui accrochent la lumière
      if(loin<16.){vec2 qg=floor(P*70.);float ec=step(.9965,trRnd(qg+floor(dot(normalize(vViewPosition),vec3(31.,17.,23.)))));lueur+=ec*cou*(1.-loin/16.)*(1.-creux)*ECLAT;}
    }`;
  /* ---------- eau sur la chaussée ----------
     À Tokyo : miroir de la rue. Au stade et au col, après l'averse : flaques qui reflètent un ciel calculé. */
  const EAU_SOL = `
          // humidité partout, flaques dans les creux et le long du caniveau
          float eau=smoothstep(.47,.64,mc2.r*.62+mc1.b*.42+.2*smoothstep(uHW-1.5,uHW-.2,ao)-.06*gomme-.05*g2.b)*(1.-.4*can),film=1.;
          #ifndef TOKYO
            eau=smoothstep(.55,.63,mc2.r*.62+mc1.b*.42+.13*smoothstep(uHW-1.5,uHW-.2,ao)-.05*g2.b)*(1.-.4*can)*smoothstep(.93,.985,vNW.y); film=smoothstep(.20,.45,mc1.r*.5+mc3.g*.3+mc2.b*.2+eau*.4);
          #endif
          vec2 rond=loin<45.?(ronds(P,1.9,0.)+ronds(P+.31,2.9,17.)*.7)*(1.-loin/45.):vec2(0.);
          #ifndef TOKYO
            rond*=uPluie;
          #endif
          float chasse=0.;
          #ifdef EAU
            // passage des pneus : le film est chassé, la bande devient mate, puis l'eau revient par les bords
            float dt0=trBord(P); if(dt0>0.){
              vec4 tr=trLire(P); float dent=(g2.b-.5)*.10+(mc3.r-.5)*.22; chasse=mix(smoothstep(.10,.42,tr.r+dent*step(.02,tr.r)),smoothstep(.52,.72,tr.r+dent),eau)*dt0;
              // ondes en V : la crête s'écarte du pneu avec l'âge du sillage
              if(tr.b>.35&&loin<60.){float e=uTrT.w*1.5;vec4 a=trLire(P+vec2(e,0.)),b=trLire(P-vec2(e,0.)),c=trLire(P+vec2(0.,e)),d=trLire(P-vec2(0.,e));vec2 di=vec2((a.b-a.g)-(b.b-b.g),(c.b-c.g)-(d.b-d.g));float l=length(di);di/=max(l,1e-3);
                float x=(tr.b-tr.g)*SILLAGE-(1.-tr.b)*3.1-.12, on=sin(x*17.)*exp(-x*x*9.)+.5*sin(x*31.+2.)*exp(-x*x*4.);rond+=di*on*2.6*smoothstep(.35,.7,tr.b)*smoothstep(.0,.05,tr.g)*step(l,1.5)*dt0*smoothstep(60.,35.,loin);}
            }
            // ruissellement vers le caniveau
            float ru=smoothstep(uHW-3.2,uHW-.5,ao);pente.xz+=(texture2D(tMacro,vec2(off*.55,s*.13-uT*.16)).rg-.5)*.16*ru*(1.-chasse);
            eau*=1.-.93*chasse; film*=1.-.85*chasse;
          #endif
          float voile=1.;
          #ifdef NEIGE
            eau*=1.-cou; film*=1.-.95*cou; voile=1.-.93*cou;
            col*=mix(1.,mix(.72,.42,eau),1.-cou); pente*=mix(1.,mix(.8,.05,eau),1.-cou); rugo=mix(mix(rugo*.5,.05,eau),rugo,cou);
          #elif defined(TOKYO)
            col*=mix(mix(.58,1.2,chasse),.3,eau); pente*=mix(.8,.05,eau); pente.xz+=rond*.2*eau; rugo=mix(rugo*mix(.5,.85,chasse),.05,eau);
          #else
            col*=mix(1.,mix(.52,.36,eau),film); pente*=mix(1.-.35*film,.04,eau); pente.xz+=rond*.2*eau; rugo=mix(mix(rugo,rugo*.42,film),.04,eau);
            { vec3 vu=normalize(vW-cameraPosition),nn=normalize(vNW+pente*.55),re=reflect(vu,nn); float f0=1.-clamp(dot(-vu,nn),0.,1.),fr=.02+.98*f0*f0*f0*f0*f0, h=max(re.y,0.);
              vec3 ci=mix(uCielB,uCielH,smoothstep(.0,.55,h)); ci*=mix(.30,1.,smoothstep(.04,.16,h+(mc3.r-.5)*.05)); // arbres et tribunes assombrissent l'horizon
              // décor vu dans l'eau : on suit le rayon dans l'image précédente
              if(eNF.z>.5&&loin<90.&&eau+film*.4>.08){float av=0.; // pas fixes, puis resserrement : contour net, sans pointillés
                for(int i=0;i<16;i++){float t=.3*pow(1.42,float(i));vec4 h=eVP*vec4(vW+re*t,1.);if(h.w<.3)break;vec2 u=h.xy/h.w*.5+.5;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)break;
                  #define PROF(U) (eNF.x*eNF.y/(eNF.y-(eNF.y-eNF.x)*texture2D(eZ,U).r))
                  if(h.w>PROF(u)+.05){float d0=av,d1=t;
                    for(int k=0;k<5;k++){float dm=(d0+d1)*.5;vec4 hm=eVP*vec4(vW+re*dm,1.);if(hm.w>PROF(hm.xy/hm.w*.5+.5)+.05)d1=dm;else d0=dm;}
                    h=eVP*vec4(vW+re*d1,1.);u=h.xy/h.w*.5+.5;float pr=(h.w-PROF(u))/(.5+d1*.12);
                    if(pr<1.){vec3 v=juste(texture2D(eC,u).rgb);{vec2 m=smoothstep(vec2(0.),vec2(.08),min(u,1.-u));ci=mix(ci,min(v,vec3(3.)),m.x*m.y*smoothstep(90.,60.,loin)*(1.-smoothstep(.4,1.,pr)));}break;}}
                  av=t;}}
              lueur+=ci*fr*(eau*.95+(1.-eau)*film*.16); }
          #endif
          #ifdef TOKYO
          if(uMirOn>.5){
            vec4 u=uMir*vec4(vW,1.); vec2 q=u.xy/u.w,j=pente.xz*mix(.045,.2,eau); float k=clamp(14./loin,.25,1.);
            vec3 net=texture2D(tMir,q+j*k,.4).rgb,flou=vec3(0.); for(int i=0;i<6;i++){float e=float(i)-2.; flou+=texture2D(tMir,q+j*k+vec2(0.,e*.034),2.7).rgb;} flou/=6.;
            float fr=1.-clamp(normalize(vViewPosition).y*0.+abs(normalize(cameraPosition-vW).y),0.,1.); fr*=fr;
            float grav=.55+.75*g1.b*g1.a; flou*=.55+.9*smoothstep(.05,.7,dot(flou,vec3(.33))); lueur+=mix(flou*(.14+1.25*fr*fr)*grav*film,net*(.12+1.05*fr*fr),eau)*mix(1.,.65,pe)*voile;
          }
          #endif`;
  // Même calcul que le shader, en JavaScript : y a-t-il une flaque ici ? (repère du circuit) Les gerbes s'en servent.
  function flaque(th, x, y, off, hw) {
    const mac = texMacro(); if (!mac.image.data) { mac.image.data = dessinMacro(); mac.needsUpdate = true; } const d = mac.image.data, n = 256, lire = (u, v, c) => { u = u * n - .5; v = v * n - .5; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a, b) => d[((b & 255) * n + (a & 255)) * 4 + c]; return ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g) / 255; };
    const X = x, Z = -y, t = borne((Math.abs(off) - hw + 1.5) / 1.3, 0, 1), v = lire(X * .061 + .37, Z * .061 + .37, 0) * .62 + lire(X * .0113, Z * .0113, 2) * .42 - .025, bord = t * t * (3 - 2 * t);
    return th === 'tokyo' ? v + .2 * bord > .56 : v + .13 * bord > .59;
  }

  /* Bitume. Attributs : va = (écart à l'axe, mètre, écart de la trajectoire, quantité de gomme),
     vb = (distance au passage piéton, distance à la bande rugueuse, courbure, distance avant le départ). */
  const bitume = (th, sais = temps(th), et = false) => garde('bitume' + th + sais + (et && sais ? 'E' : ''), () => {
    const uni = et ? bitume(th, sais).userData.uni /* mêmes réglages et même miroir que la route à plat : l'eau du port les lit */ : { ...Traces.u, ...Rendu.ecran, uCielH: { value: new THREE.Color() }, uCielB: { value: new THREE.Color() }, tFiss: { value: texFissures() }, tMir: { value: null }, uMir: { value: new THREE.Matrix4() }, uMirOn: { value: 0 }, uHW: { value: 7.5 } };
    const m = monde(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .3, }), th, 'bitume', uni,
      { tete: 'attribute vec4 va,vb;varying vec4 vA,vB;\n', corps: 'vA=va;vB=vb;\n' }, {
      tete: `#define ECLAT vec3(${th === 'stade' ? '2.6' : '.7'})\n#define SILLAGE 1.7\n` + (sais ? Traces.lire(et) : '') + (sais === 'N' ? NEIGE_TETE : '') + `#include <sain_pars>
        uniform vec3 uCielH,uCielB;
        varying vec4 vA,vB;uniform sampler2D tFiss,tMir;uniform mat4 uMir;uniform sampler2D eC,eZ;uniform mat4 eVP;uniform vec3 eNF;uniform float uMirOn,uHW;
        float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        // bande de demi-largeur l, lissée sur la largeur w d'un pixel
        float bande(float d,float l,float w){return clamp((l-abs(d))/w+.5,0.,1.)*min(1.,2.*l/w);}
        float gau(float x){return exp(-x*x);}
        // ronds de pluie : une goutte par case, qui recommence à chaque période
        vec2 ronds(vec2 p,float ech,float dec){vec2 q=p*ech,i=floor(q),f=fract(q)-.5;float a=hs(i+dec),k=uT*(.9+a*.5)+a*7.,n=floor(k),t=k-n;vec2 c=(vec2(hs(i+n*.37+dec),hs(i+n*.71+3.+dec))-.5)*.45,d=f-c;float r=length(d),e=(r-t*.42)*26.;return d/max(r,.02)*sin(e)*exp(-e*e*.12)*(1.-t)*step(.25,hs(i+n*1.3));}\n`,
      couleur: `
        ${sais ? Traces.ici(et, 'vA.y') : ''}vec2 P=vW.xz; float off=vA.x,s=vA.y,ao=abs(off),wo=fwidth(off)+1e-4,ws=fwidth(s)+1e-4,loin=length(vViewPosition);
        vec4 mc1=texture2D(tMacro,P*.0113),mc2=texture2D(tMacro,P*.061+.37),mc3=texture2D(tMacro,P.yx*.33);
        vec4 g1=texture2D(tGrain,P*.7),g2=texture2D(tGrain,mat2(.8,.6,-.6,.8)*P*.17+.21),fi=texture2D(tFiss,vec2(off,s)/16.);
        vec2 r2=g2.rg-.5; vec3 pente=vec3(g1.r-.5,0.,g1.g-.5)*1.15+vec3(.8*r2.x+.6*r2.y,0.,-.6*r2.x+.8*r2.y)*.3;
        #ifdef STADE
          vec3 col=vec3(.074,.075,.079);
        #elif defined(TOKYO)
          vec3 col=vec3(.052,.053,.062);
        #else
          vec3 col=vec3(.082,.085,.094);
          col=mix(col,vec3(.15,.052,.035),.6*smoothstep(.034,.05,abs(vB.z))*smoothstep(.15,.5,mc3.r+g1.b*.4)*bande(off,uHW-.95,wo)); // enrobé rouge antidérapant
        #endif
        float rugo=.9,metal=0.; vec3 lueur=vec3(0.);
        col*=mix(.72,1.24,g1.b*.5+g1.a*.5)*mix(.9,1.1,g2.a*.6+g2.b*.4);
        // granulat clair mis à nu par plaques, liant plus sombre ailleurs ; bandes de roulement polies, nuance à l'échelle de la file
        float nu=smoothstep(.45,.75,mc2.a*.6+mc1.g*.5); col*=mix(.92,1.12,nu)*(1.+.5*nu*(step(.72,g1.a)-.25)*smoothstep(30.,8.,loin));
        float voieD=(abs(abs(off)-uHW*.42)-.8)/.34,voieU=exp(-voieD*voieD); col*=1.-.10*voieU*(.5+mc2.b); rugo-=.13*voieU+.08*(1.-nu);
        col*=(.74+.52*mc1.r)*(.86+.28*mc2.g)*(.95+.1*step(0.,off)*step(.4,mc1.a));
        // rapiéçages : rectangles d'enrobé plus récent, bordés de goudron
        float ca=floor(s/19.),h1=hs(vec2(ca,1.)),d1=max(abs(off-(hs(vec2(ca,2.))-.5)*(uHW*1.3))-.8-h1,abs(s-(ca+.5)*19.)-1.5-5.*hs(vec2(ca,3.)));
        float neuf=step(.5,h1)*bande(min(d1,0.)*0.+max(d1,0.),.001,wo*2.)*step(d1,.02);
        col=mix(col,col*(h1>.75?.66:1.22),neuf); float goudron=step(.5,h1)*bande(d1,.035,wo+ws)*.8;
        // raccords de coulée, fissures, taches
        goudron=max(goudron,max(bande(off-.05*(mc3.g-.5),.014,wo)*.8,bande(mod(s+7.,53.)-26.5,.03,ws))*.55);
        float age=smoothstep(.38,.62,mc1.g);
        #ifdef STADE
          age=.6*smoothstep(.5,.7,mc1.g); fi.r*=.75; // piste bien entretenue
        #endif
        goudron=max(goudron,fi.g*.5*age); col*=1.-.8*fi.r*max(age,.12);
        col*=1.-.55*fi.b*smoothstep(.35,.6,mc2.b); col=mix(col,vec3(.012,.012,.014),goudron); rugo=mix(rugo,.42,goudron); pente*=1.-.7*goudron;
        // gomme déposée sur la trajectoire, plus dense au freinage
        float strie=texture2D(tMacro,vec2(off*.55,s*.006)).b,strie2=texture2D(tMacro,vec2(off*1.7+.3,s*.011)).r,dl=off-vA.z;
        float gomme=clamp((gau((dl-.8)/.42)+gau((dl+.8)/.42)+.55*gau(dl/2.1))*(.35+1.1*strie)*vA.w+vA.w*.75*smoothstep(.6,.85,strie2)*gau(dl/3.),0.,1.);
        col=mix(col,col*.3,gomme*.85); rugo=mix(rugo,.6,gomme*.8);
        #ifdef STADE
          // billes de gomme rejetées hors de la trajectoire, et blocages de roues isolés avant les virages
          { float hors=smoothstep(1.5,3.3,abs(dl))*clamp(vA.w*1.3,0.,1.); vec2 qb=P*15.,ib=floor(qb); float hb=hs(ib),tb=.10+.16*hs(ib+9.); vec2 cb=fract(qb)-.5-(vec2(hs(ib+3.),hs(ib+7.))-.5)*.5;
            float bille=step(.9-.5*hors*smoothstep(.3,.75,mc3.g),hb)*smoothstep(tb,tb*.5,length(cb*vec2(1.,1.7)))*hors*smoothstep(26.,9.,loin); col=mix(col*(1.-.16*hors*(.4+mc3.g)),vec3(.012,.012,.013),bille*.9); pente.xz+=cb*bille*3.;
            float cz=floor(s/47.),hz=hs(vec2(cz,8.)),lz=(s-cz*47.-5.)/34.,ax=vA.z+(hz-.5)*5.+sin(lz*1.7+hz*9.)*.7; // deux bandes parallèles, plus noires à la fin
            float bloc=step(.45,hz)*(bande(off-ax,.17,wo)+bande(off-ax-1.62,.17,wo))*smoothstep(0.,.7,lz)*smoothstep(1.,.97,lz)*(.35+.65*strie2); col=mix(col,col*.32,bloc*.8); rugo=mix(rugo,.55,bloc*.7); }
        #endif
        col*=1.+.16*smoothstep(uHW-2.4,uHW-.9,ao)*(1.-gomme); // bords plus clairs : poussière
        // caniveau en béton au ras du bord
        float can=clamp((ao-uHW+.44)/wo+.5,0.,1.);
        #ifdef STADE
          float ton=.34;
        #elif defined(TOKYO)
          float ton=.13;
        #else
          float ton=.2;
        #endif
        vec3 beton=vec3(1.,.98,.94)*ton*(.7+.3*g1.b+.5*(mc3.r-.5)+.4*(mc2.a-.5)); beton*=1.-.35*smoothstep(uHW-.36,uHW-.2,ao)*smoothstep(uHW,uHW-.2,ao);
        beton*=1.-.75*max(bande(mod(s,2.)-1.,.012,ws),bande(ao-uHW+.44,.014,wo)); col=mix(col,beton,can); pente*=1.-.5*can;
        // peinture au sol
        float blanc=0.,jaune=0.,usure=1.;
        #ifdef STADE
          usure=.35; blanc=bande(ao-uHW+.64,.085,wo);
          float ka=clamp(floor((vB.w-3.2)/8.+.5),0.,5.),kd=vB.w-3.2-ka*8.; // cases de la grille de départ
          blanc=max(blanc,step(vB.w,60.)*max(bande(kd,.08,ws)*bande(off,1.4,wo),bande(kd-.6,.7,ws)*bande(abs(off)-1.4,.05,wo)));
        #endif
        #ifdef TOKYO
          float virage=smoothstep(.012,.02,abs(vB.z)),tir=mod(s,10.); blanc=bande(ao-uHW+.64,.08,wo); usure=.8;
          jaune=bande(ao-.09,.05,wo)*virage; blanc=max(blanc,bande(off,.075,wo)*bande(tir-2.5,2.5,ws)*(1.-virage));
          float pv=smoothstep(2.6,3.4,vB.x); blanc*=pv; jaune*=pv; // rien sous le passage piéton
          blanc=max(blanc,bande(vB.x,2.,ws)*bande(mod(off,.95)-.475,.24,wo)*step(ao,uHW-.6)); blanc=max(blanc,bande(vB.x-3.6,.2,ws)*bande(ao-(uHW-.9)*.5-.1,(uHW-.9)*.5-.1,wo));
          float lo=abs(ao-uHW*.45)/.75+abs(vB.x-24.)/2.4; blanc=max(blanc,bande(lo-.9,.1,wo*1.4+ws*.42)); // losange d'annonce
        #endif
        #ifdef TOUGE
          usure=.75; blanc=bande(ao-uHW+.64,.075,wo); float plein=smoothstep(.012,.02,abs(vB.z)); jaune=max(bande(off,.075,wo)*bande(mod(s,10.)-2.5,2.5,ws)*(1.-plein),bande(ao-.13,.055,wo)*plein);
          float rs=mod(s,1.5)-.75,rz=bande(vB.y,9.,ws)*bande(off,uHW-1.05,wo),bo=bande(rs,.13,ws)*rz; blanc=max(blanc,bo); // bandes rugueuses
          pente.xz+=normalize(vec2(dFdx(s)*dFdx(P.x)+dFdy(s)*dFdy(P.x),dFdx(s)*dFdx(P.y)+dFdy(s)*dFdy(P.y))+1e-7)*rz*sign(rs)*bande(abs(rs)-.13,.05,ws)*.9;
        #endif
        float use=smoothstep(.18,.62,1.25-usure*(.55*mc3.b+.42*mc2.r+.35*(1.-g1.b))-gomme*.5*usure); 
        float pe=max(blanc,jaune)*use*(1.-.8*goudron); vec3 cp=mix(vec3(.72,.73,.72),vec3(.75,.42,.05),step(blanc,jaune-.001));
        #ifndef STADE
          cp*=.8;
        #endif
        col=mix(col,cp*(.8+.25*g1.b)*(1.-.35*gomme),pe); rugo=mix(rugo,.5,pe*.8); pente*=1.-.55*pe;
        #ifdef NEIGE
          ${NEIGE_SOL}
        #endif
        #if defined(TOKYO)||defined(EAU)
          ${EAU_SOL}
        #endif
        diffuseColor.rgb=col;` }, sais);
    m.userData.uni = uni; return m;
  });

  // Sols qui s'étendent jusqu'à l'horizon
  const solHerbe = (sais = temps('stade') === 'N' ? 'N' : '') => garde('solHerbe' + sais, () => monde(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .25 }), 'stade', 'herbe', { tHerbe: { value: texHerbe() } }, { tete: '', corps: '' }, {
    tete: 'uniform sampler2D tHerbe;\n', couleur: `
      vec2 P=vW.xz; float loin=length(vViewPosition),w=fwidth(P.x*.8+P.y*.6)+1e-4;
      vec4 mc1=texture2D(tMacro,P*.0041),mc2=texture2D(tMacro,P*.027+.4),mc3=texture2D(tMacro,P.yx*.21);
      float a=(P.x*.8+P.y*.6)/7.,sens=smoothstep(-.5,.5,(.25-abs(fract(a*.5)-.5))*14./max(w,.12)); // une bande sur deux, tondue dans l'autre sens
      sens=mix(sens,.5,smoothstep(.8,3.5,w)); vec2 q=mat2(.8,.6,-.6,.8)*P*.55; if(sens>.5)q=-q;
      vec4 h=texture2D(tHerbe,q),h2=texture2D(tHerbe,q.yx*.23+.3);
      vec3 col=mix(vec3(.050,.080,.024),vec3(.080,.118,.040),sens);
      col*=mix(.45,1.5,h.b*.5+h.a*.5)*mix(.8,1.2,h2.a)*(.75+.5*mc1.r)*(.82+.36*mc2.g);
      col=mix(col,vec3(.17,.15,.065)*(.6+.8*h.a),.6*smoothstep(.42,.85,mc2.b*.6+mc3.r*.4)); col=mix(col,vec3(.05,.1,.02),.4*smoothstep(.55,.8,mc1.b));
      vec3 pente=vec3(h.r-.5,0.,h.g-.5)*.9; float rugo=.95,metal=0.; vec3 lueur=vec3(0.);
      #ifdef NEIGE
        // champ de neige : ondulations du vent, touffes d'herbe qui percent là où la couche est mince
        float nm=mc3.r*.45+mc2.r*.35+mc1.g*.35, brin=smoothstep(.62,.86,h.b*.8+h.a*.3+(.56-nm)*1.3)*smoothstep(60.,18.,loin);
        vec4 on=texture2D(tMacro,mat2(.9,.43,-.43,.9)*P*vec2(.05,.16));
        vec3 nei=mix(vec3(.66,.72,.80),vec3(.84,.87,.91),clamp(nm+.1*(on.g-.5),0.,1.)); col=mix(nei,col*1.15,brin*.85); pente=mix(vec3(on.r-.5,0.,on.b-.5)*.42+vec3(mc3.g-.5,0.,mc3.b-.5)*.3,pente,brin); rugo=.85;
      #endif
      diffuseColor.rgb=col;` }, sais));
  const solVille = (sais = temps('tokyo') === 'N' ? 'N' : '') => garde('solVille' + sais, () => monde(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .16 }), 'tokyo', 'ville', {}, { tete: '', corps: '' }, {
    tete: '', couleur: `
      vec2 P=vW.xz,f=abs(fract(P/1.2)-.5),w=fwidth(P/1.2)+1e-4; float loin=length(vViewPosition);
      vec4 g1=texture2D(tGrain,P*.7),mc1=texture2D(tMacro,P*.013),mc2=texture2D(tMacro,P*.09);
      float j=max(clamp((f.x-.488)/w.x+.5,0.,1.),clamp((f.y-.488)/w.y+.5,0.,1.))*(1.-smoothstep(.15,.6,max(w.x,w.y)));
      float t=fract(sin(dot(floor(P/1.2),vec2(12.9,78.2)))*43758.5);
      vec3 col=vec3(.085,.085,.1)*(.7+.35*t)*(.7+.6*mc1.r)*(.75+.5*g1.b)*(1.-.7*j); float eau=smoothstep(.45,.65,mc2.r);
      vec3 pente=vec3(g1.r-.5,0.,g1.g-.5)*.5*(1.-eau); float rugo=mix(.75,.4,eau),metal=0.; vec3 lueur=vec3(0.); col*=1.-.3*eau;
      #ifdef NEIGE
        float ns=smoothstep(.36,.56,mc2.g*.5+mc1.b*.5+.15*(g1.b-.5)); col=mix(col,vec3(.46,.49,.55)*(.8+.4*mc2.b),ns); rugo=mix(rugo,.85,ns); pente=mix(pente,vec3(mc2.r-.5,0.,mc2.a-.5)*.6,ns);
      #endif
      diffuseColor.rgb=col;` }, sais));

  /* ---------- Chantier : volumes courbés le long de la piste, fusionnés par secteur ---------- */
  function Chantier(ctx, secteurs = 6) {
    const { T, HW } = ctx, N = T.N, tas = {}, _p = {};
    // position exacte (interpolée) au mètre u
    const memo = new Float64Array(N * 5), su = new Uint8Array(N), calcule = u => { const v = ((u % N) + N) % N, i = v | 0, f = i === T.coupe ? 0 : v - i, j = (i + 1) % N, tx = T.TX[i] + (T.TX[j] - T.TX[i]) * f, ty = T.TY[i] + (T.TY[j] - T.TY[i]) * f, l = 1 / Math.hypot(tx, ty); _p.x = T.X[i] + (T.X[j] - T.X[i]) * f; _p.y = T.Y[i] + (T.Y[j] - T.Y[i]) * f; _p.z = T.Z ? T.Z[i] + (T.Z[j] - T.Z[i]) * f : 0; _p.tx = tx * l; _p.ty = ty * l; return _p; };
    // les mètres entiers resservent à chaque profil : calculés une seule fois
    const pos = u => { if (!(u >= 0 && u < N && u === (u | 0))) return calcule(u); const o = u * 5; if (!su[u]) { calcule(u); su[u] = 1; memo[o] = _p.x; memo[o + 1] = _p.y; memo[o + 2] = _p.z; memo[o + 3] = _p.tx; memo[o + 4] = _p.ty; } else { _p.x = memo[o]; _p.y = memo[o + 1]; _p.z = memo[o + 2]; _p.tx = memo[o + 3]; _p.ty = memo[o + 4]; } return _p; };
    const place = (u, off, dy = 0) => { const p = pos(u); return { x: p.x - p.ty * off, y: p.y + p.tx * off, z: p.z + dy, h: Math.atan2(p.ty, p.tx), i: Math.floor(((u % N) + N) % N) }; };
    const neuf = () => ({ P: new Float32Array(6e4), N: new Float32Array(6e4), C: new Float32Array(6e4), A: new Float32Array(8e4), I: [], n: 0 });
    function reserve(t, k) { const besoin = (t.n + k) * 3; if (besoin <= t.P.length) return; for (const c of ['P', 'N', 'C', 'A']) { const b = new Float32Array(Math.max(t[c].length * 2, (t.n + k) * 4)); b.set(t[c]); t[c] = b; } }
    const ouvre = (nom, u) => { const s = Math.floor((((u % N) + N) % N) / N * secteurs), c = nom + '|' + s; return tas[c] || (tas[c] = neuf()); };
    function sommet(t, x, y, z, nx, ny, nz, r, g, b, a) { const i = t.n * 3, j = t.n * 4; t.P[i] = x; t.P[i + 1] = y; t.P[i + 2] = z; t.N[i] = nx; t.N[i + 1] = ny; t.N[i + 2] = nz; t.C[i] = r; t.C[i + 1] = g; t.C[i + 2] = b; t.A[j] = a[0]; t.A[j + 1] = 0; t.A[j + 2] = a[2]; t.A[j + 3] = a[3]; return t.n++; }

    /* Profil extrudé sur toute la longueur. P = [[écart depuis le bord (m), hauteur], ...] du côté route vers l'extérieur.
       o : cote (±1), si(i) -> bool, col(i, k) -> Color, aux, doux (normales lissées), pas (m), dy(u, k), nom */
    function profil(P, o) {
      const { cote: s, si = () => true, col, aux = [0, 0, .85, 0], doux, pas = 1, dy, nom = 'fixe' } = o, B = [], K = P.length - 1;
      for (let k = 0; k < K; k++) { const d = P[k + 1][0] - P[k][0], e = P[k + 1][1] - P[k][1], l = Math.hypot(d, e) || 1; B.push([-e / l, d / l]); }
      const nor = (k, bout) => { const a = B[k], b = doux ? B[borne(k + (bout ? 1 : -1), 0, K - 1)] : a, l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
      const NN = B.map((_, k) => [nor(k, 0), nor(k, 1)]);
      let prev = null, tp = null;
      for (let u = 0; u <= N + 1e-6; u += pas) {
        const i = Math.min(N - 1, u | 0), ici = si(i), fin = !ici && prev; if (!ici && !fin) { prev = null; continue; }
        const t = ouvre(nom, Math.max(0, u - 1e-3)); reserve(t, K * 4); const base = ligne(t, u, i);
        if (prev != null) { if (tp !== t) prev = ligne(t, u - pas, Math.max(0, i - 1)); for (let k = 0; k < K; k++) { const a = prev + k * 2, b = a + 1, c = base + k * 2, d = c + 1; s > 0 ? t.I.push(a, c, b, b, c, d) : t.I.push(a, b, c, b, d, c); } }
        prev = ici ? base : null; tp = t;
      }
      function ligne(t, u, i) {
        reserve(t, K * 2); const p = pos(Math.min(u, N - 1e-4)), { x, y, z, tx, ty } = p, n0 = t.n;
        for (let k = 0; k < K; k++) { for (let e = 0; e < 2; e++) { const c = col(i, k, e); const q = P[k + e], n = NN[k][e], f = s * (HW + q[0]); sommet(t, x - ty * f, z + q[1] + (dy ? dy(u, k + e) : 0), -(y + tx * f), -ty * s * n[0], n[1], -tx * s * n[0], c.r, c.g, c.b, aux); } }
        return n0;
      }
    }
    /* Pose un modèle de Decor.tint, courbé le long de la piste : x = avance, y = hauteur, z = vers l'extérieur.
       off = écart signé de son origine à l'axe ; cote = sens de z ; c = couleur des pièces teintables. */
    function pose(g, u, off, cote, o = {}) {
      const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, a = g.attributes.aux.array, k = p.length / 3, t = ouvre(o.nom || 'fixe', u), sy = o.sy ?? 1, y0 = o.y || 0, q = o.c; reserve(t, k);
      const n0 = t.n; let vu = NaN, w = null, A = [0, 0, 0, 0];
      for (let i = 0; i < k; i++) {
        const X = p[i * 3]; if (X !== vu) { w = pos(u + X); vu = X; } const f = off + cote * p[i * 3 + 2], nx = n[i * 3], nz = n[i * 3 + 2] * cote, j = i * 4, m = q ? a[j + 1] : 0;
        A[0] = a[j]; A[2] = a[j + 2]; A[3] = a[j + 3];
        sommet(t, w.x - w.ty * f, w.z + y0 + p[i * 3 + 1] * sy, -(w.y + w.tx * f), w.tx * nx - w.ty * nz, n[i * 3 + 1], -(w.ty * nx + w.tx * nz), c[i * 3] * (m ? q.r : 1), c[i * 3 + 1] * (m ? q.g : 1), c[i * 3 + 2] * (m ? q.b : 1), A);
      }
      if (cote > 0) for (let i = 0; i < k; i += 3) t.I.push(n0 + i, n0 + i + 2, n0 + i + 1); else for (let i = 0; i < k; i++) t.I.push(n0 + i);
    }
    // Dalle à bords chanfreinés entre u0 et u1, off0 et off1 (écarts signés), dessus à la hauteur y
    function dalle(u0, u1, off0, off1, y, e, c, aux, nom = 'dalles') {
      const t = ouvre(nom, u0); reserve(t, 8); const n0 = t.n, bis = .018, A = Math.min(off0, off1), B = Math.max(off0, off1);
      for (let r = 0; r < 2; r++) { const d = r ? bis : 0; for (const [u, su] of [[u0 + d, -1], [u1 - d, 1]]) { const w = pos(u); for (const [f, sf] of [[A + d, -1], [B - d, 1]]) { const m = r ? 0 : .6, nx = (w.tx * su - w.ty * sf) * m, ny = (w.ty * su + w.tx * sf) * m, l = 1 / Math.hypot(nx, ny, 1); sommet(t, w.x - w.ty * f, w.z + y - (r ? 0 : e), -(w.y + w.tx * f), nx * l, l, -ny * l, c.r * (r ? 1 : .5), c.g * (r ? 1 : .5), c.b * (r ? 1 : .5), aux); } } }
      const Q = (a, b, d, f) => t.I.push(n0 + a, n0 + b, n0 + f, n0 + a, n0 + f, n0 + d); // a, b = droite, gauche ; d, f = plus loin
      Q(5, 4, 7, 6); Q(1, 5, 3, 7); Q(4, 0, 6, 2); Q(4, 5, 0, 1); Q(2, 3, 6, 7);
    }
    // Crée les maillages. reglages : { nom: { cast, detail } }
    function livre(mat, reglages = {}) {
      const L = []; for (const cle in tas) {
        const t = tas[cle], o = reglages[cle.split('|')[0]] || {}, g = new THREE.BufferGeometry(); if (!t.n) continue;
        g.setAttribute('position', new THREE.BufferAttribute(t.P.slice(0, t.n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(t.N.slice(0, t.n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(t.C.slice(0, t.n * 3), 3)); g.setAttribute('aux', new THREE.BufferAttribute(t.A.slice(0, t.n * 4), 4));
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(t.I), 1)); const m = ctx.add(g, mat, { cast: o.cast }); if (o.detail) ctx.detail(m); if (o.plat) m.userData.reflet = false; L.push(m);
      } return L;
    }
    return { N, HW, pos, place, profil, pose, dalle, livre };
  }

  /* ---------- congères : vraie épaisseur de neige au pied des bords et sur le dessus des murets ----------
     L : profils [[écart depuis le bord, hauteur], ...] ; force = irrégularité en mètres. Rien au-dessus de 12 cm avant le bord de la route. */
  const alea1 = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5; return v - Math.floor(v); };
  function neigeBords(ctx, CH, L) {
    if (temps(ctx.th) !== 'N') return; const c = [ctx.lin('#e3e9f1'), ctx.lin('#d5dde8'), ctx.lin('#edf1f6')], N = ctx.T.N;
    for (const [q, { P, force = .03, si, pas = 1 }] of L.entries()) for (const s of [1, -1]) CH.profil(P, { cote: s, doux: 1, pas, nom: 'neige', si: si && (i => si(i, s)), aux: [0, 0, 1, 0], col: (i, k, e) => c[Math.floor(alea1(i >> 1, k + e + s) * 3)],
      dy: (u, k) => { if (!k || k === P.length - 1) return 0; const a = u % N, i = Math.floor(a / 3), f = a / 3 - i, g = f * f * (3 - 2 * f), v = alea1(i, k * 3 + s + q * 7) * (1 - g) + alea1((i + 1) % Math.ceil(N / 3), k * 3 + s + q * 7) * g; return (v - .4) * force * 2; } });
  }

  /* ---------- la chaussée ---------- */
  // Trajectoire probable : large à l'entrée, corde au milieu du virage ; gomme plus dense au freinage
  function trajectoire(T, HW) {
    const N = T.N, moy = (a, w) => { const o = new Float32Array(N); let v = 0; for (let k = -w; k <= w; k++) v += a[(k + N * 9) % N]; for (let i = 0; i < N; i++) { o[i] = v / (2 * w + 1); v += a[(i + w + 1) % N] - a[(i - w + N * 9) % N]; } return o; };
    const p = moy(moy(T.K, 7), 5), l = moy(moy(T.K, 32), 14), m = HW - 2.3, brut = new Float32Array(N), dur = new Float32Array(N);
    for (let i = 0; i < N; i++) { brut[i] = borne((p[i] * 1.5 - l[i] * 1.15) * 170, -m, m); let f = 0; for (let k = 0; k < 42; k += 3) f = Math.max(f, Math.abs(p[(i + k) % N]) * (1 - k / 60)); dur[i] = borne(.28 + f * 17, 0, 1); }
    return { ligne: moy(moy(brut, 9), 7), gomme: moy(dur, 7) };
  }
  function chaussee(ctx, th, { passages = [], rugueux = [] } = {}) {
    const { T, HW, add } = ctx, N = T.N, { ligne, gomme } = trajectoire(T, HW), L = 6, P = [], A = [], B = [], I = [], NO = [];
    const ecart = (i, liste) => { let d = 99; for (const s of liste) { let e = Math.abs(i - s) % N; e = Math.min(e, N - e); if (e < d) d = e; } return d; };
    for (let i = 0; i <= N; i++) { const j = i % N, dp = ecart(i, passages), dr = ecart(i, rugueux); for (let k = 0; k <= L; k++) { const f = HW * (1 - 2 * k / L); P.push(T.X[j] - T.TY[j] * f, T.Z ? T.Z[j] : 0, -(T.Y[j] + T.TX[j] * f)); NO.push(0, 1, 0); A.push(f, i, ligne[j], gomme[j]); B.push(dp, dr, ctx.curve(j), N - i); } }
    for (let i = 0; i < N; i++) if (!T.open || i !== T.coupe) /* rien entre les deux bouts : ces triangles faussaient l'éclairage du dernier mètre */ for (let k = 0; k < L; k++) { const a = i * (L + 1) + k, b = a + 1, c = a + L + 1; I.push(a, b, c, b, c + 1, c); }
    // Course en ligne : les murs laissent la voiture dépasser les deux bouts d'une demi-largeur de route. Le bitume va donc jusqu'aux barrages
    if (T.open) for (const [j, d] of [[T.coupe, 1], [T.coupe + 1, -1]]) { const n0 = P.length / 3, M = Math.ceil(HW + 6); for (let e = 0; e <= M; e++) for (let k = 0; k <= L; k++) { const f = HW * (1 - 2 * k / L), u = d * e; P.push(T.X[j] + T.TX[j] * u - T.TY[j] * f, T.Z ? T.Z[j] : 0, -(T.Y[j] + T.TY[j] * u + T.TX[j] * f)); NO.push(0, 1, 0); A.push(f, j + u, ligne[j], gomme[j]); B.push(99, 99, 0, N - j - u); }
      for (let e = 0; e < M; e++) for (let k = 0; k < L; k++) { const a = n0 + e * (L + 1) + k, b = a + 1, c = a + L + 1; if (d > 0) I.push(a, b, c, b, c + 1, c); else I.push(a, c, b, b, c, c + 1); } }
    const g = new THREE.BufferGeometry(), set = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); set('position', P, 3); set('normal', NO, 3); set('va', A, 4); set('vb', B, 4); g.setIndex(I); if (T.Z) g.computeVertexNormals();
    const mat = bitume(th, undefined, Traces.etages(T)); mat.userData.uni.uHW.value = HW; mat.userData.uni.uMirOn.value = 0; const m = add(g, mat); m.frustumCulled = false; Traces.brancher(m);
    { const c = ctx.TH.sky.map(ctx.lin), u = mat.userData.uni; u.uCielH.value.copy(c[0]).lerp(c[1], .55); u.uCielB.value.copy(c[2]); } return { mesh: m, ligne, gomme };
  }
  // Grille de caniveau en fonte (x = avance), posée sur le béton
  const grille = () => Decor.tint([
    [[ctxBox(.7, .022, .05, 0, .011, -.17), ctxBox(.7, .022, .05, 0, .011, .17), ctxBox(.05, .022, .3, -.325, .011, 0), ctxBox(.05, .022, .3, .325, .011, 0)], '#4c5056', { rough: .5, metal: .75 }],
    [Array.from({ length: 11 }, (_, k) => ctxBox(.022, .016, .3, -.27 + k * .054, .01, 0)), '#3a3e44', { rough: .5, metal: .75 }],
    [ctxBox(.62, .003, .3, 0, .003, 0), '#050607', { rough: .9 }]]);
  const ctxBox = Cars.box;
  const grilleLoin = () => Decor.tint([[ctxBox(.7, .016, .38, 0, .008, 0), '#15171a', { rough: .6, metal: .4 }]]);

  /* ---------- panneaux chevrons : tôle épaisse, cadre, raidisseurs, pied ---------- */
  // Face vers +x ; d = +1 : le chevron pointe vers +z. pied = hauteur sous le panneau
  function panneau(d, { fond, motif, em = .5, pied = 1, l = .62, h = .5, cadre = '#dfe3e6' }) {
    const b = ctxBox, y = pied + h, v = [], ch = (z0) => { const s = new THREE.Shape(), q = [[z0 - .2, -h * .74], [z0 + .06, -h * .74], [z0 + .36, 0], [z0 + .06, h * .74], [z0 - .2, h * .74], [z0 + .1, 0]]; q.forEach(([a, c], i) => i ? s.lineTo(-a * d, c) : s.moveTo(-a * d, c)); return new THREE.ExtrudeGeometry(s, { depth: .014, bevelEnabled: false }).rotateY(Math.PI / 2).translate(.032, y, 0); };
    for (const s of [1, -1]) v.push(b(.085, .05, l * 2 + .1, 0, y + s * (h + .02), 0), b(.085, h * 2, .05, 0, y, s * (l + .02)));
    const boulons = []; for (const a of [1, -1]) for (const c of [1, -1]) boulons.push(new THREE.CylinderGeometry(.022, .022, .02, 6).rotateZ(Math.PI / 2).translate(.036, y + a * h * .86, c * l * .88));
    const pieds = []; for (const s of [1, -1]) { const z = s * l * .55; pieds.push(new THREE.CylinderGeometry(.036, .036, pied + h * 1.9, 10).translate(-.085, (pied + h * 1.9) / 2, z), b(.2, .02, .2, -.085, .01, z)); for (const a of [1, -1]) pieds.push(new THREE.CylinderGeometry(.014, .014, .035, 6).translate(-.085 + a * .07, .035, z)); for (const a of [1, -1]) pieds.push(b(.1, .05, .1, -.075, y + a * h * .5, z)); }
    return Decor.tint([[b(.05, h * 2, l * 2, 0, y, 0), fond, { rough: .45, em: em * .35 }], [[ch(-.26 * 1), ch(.12)].map(g => g), motif, { rough: .4, em }], [v, cadre, { rough: .4, metal: .6 }], [[b(.03, .05, l * 1.9, -.04, y + h * .5, 0), b(.03, .05, l * 1.9, -.04, y - h * .5, 0), ...pieds], '#8f979e', { rough: .45, metal: .7 }], [boulons, '#c9ced3', { rough: .35, metal: .8 }]]);
  }
  function chevrons(ctx, o) {
    const { T, HW, at, curve, many, lin } = ctx, G = [], D = [], pasM = o.pas || 7;
    for (let i = 0; i < T.N; i += pasM) { const c = curve(i); if (Math.abs(c) < .03) continue; const s = c > 0 ? -1 : 1, a = at(i, s * (HW + o.off)), tx = T.TX[a.i], ty = T.TY[a.i], nx = -tx * .62 + s * ty * .78, ny = -ty * .62 - s * tx * .78; (c > 0 ? G : D).push({ x: a.x, y: a.y, z: a.z + (o.y || 0), h: Math.atan2(ny, nx), c: lin('#ffffff') }); }
    for (const [L, d] of [[G, 1], [D, -1]]) if (L.length) many(panneau(d, o), brute(T.theme), L, { cast: 1, recv: 1 });
  }
  /* ---------- formes utiles ---------- */
  // Barreau de section P = [[z, y], ...] (sens du bas vers le haut puis retour), long de l selon x, arêtes chanfreinées de b
  function prisme(P, l, b) { const s = new THREE.Shape(); P.forEach(([z, y], i) => i ? s.lineTo(-z, y) : s.moveTo(-z, y)); return new THREE.ExtrudeGeometry(s, { depth: l - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 1 }).translate(0, 0, -l / 2 + b).rotateY(Math.PI / 2); }
  // Profil fermé d'un tube, pour Chantier.profil
  const tube = (z, y, R, n) => Array.from({ length: n + 1 }, (_, k) => { const a = -k / n * TAU; return [z + Math.cos(a) * R, y + Math.sin(a) * R]; });
  // Nappe : le profil [[z, y], ...] suit un chemin [[x, z, angle], ...]
  function nappe(P, chemin) {
    const p = [], V = (q, [x, z, a]) => [x - Math.sin(a) * q[0], q[1], z + Math.cos(a) * q[0]];
    const C = chemin.slice().sort((a, b) => a[2] - b[2] || a[0] - b[0]);
    for (let i = 0; i < C.length - 1; i++) for (let k = 0; k < P.length - 1; k++) { const a = V(P[k], C[i]), b = V(P[k + 1], C[i]), c = V(P[k], C[i + 1]), d = V(P[k + 1], C[i + 1]); p.push(...a, ...b, ...c, ...b, ...d, ...c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
  }

  /* ---------- bandes accélératrices du stade ---------- */
  function accelerateurs(ctx, CH) {
    const { T, HW, add, box } = ctx, P = [], O = [], V = new THREE.Vector3(), nor = [];
    for (const p of T.pads) {
      const l = p.len, w = p.w, u = Decor.rang(T, p.s + l / 2), bord = [], rainure = [];
      for (const s of [1, -1]) for (let k = 0; k < 9; k++) bord.push(prisme([[-.09, 0], [-.06, .035], [.06, .035], [.09, 0]], l / 9, k && k < 8 ? 0 : .015).translate((k - 4) * l / 9, 0, s * (w - .09)));
      for (let k = 0; k < 9; k++) rainure.push(box(.05, .006, w * 2 - .3, -l / 2 + .5 + k, .013, 0));
      CH.pose(Decor.tint([[Array.from({ length: 9 }, (_, k) => box(l / 9, .012, w * 2, (k - 4) * l / 9, .006, 0)), '#1d2126', { rough: .5, metal: .4 }], [bord, '#8b9298', { rough: .35, metal: .8 }], [rainure, '#3a4048', { rough: .4, metal: .7 }]]), u, p.off, 1);
      const G = []; for (let k = 0; k < 6; k++) { const s = new THREE.Shape(), z = w - .42, x = -l / 2 + .55 + k * 1.42; [[0, -z], [.42, -z], [1.32, 0], [.42, z], [0, z], [.9, 0]].forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b)); G.push(new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelSize: .03, bevelThickness: .016, bevelOffset: -.03, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(x, .016, 0)); }
      for (const s of [1, -1]) for (let k = 0; k < 9; k++) G.push(box((l - .1) / 9, .012, .05, (k - 4) * (l - .1) / 9, .036, s * (w - .09)));
      const g = Cars.merge(G, .8), q = g.attributes.position, y = g.attributes.normal;
      for (let i = 0; i < q.count; i++) { V.fromBufferAttribute(q, i); O.push(V.x, V.z, p.w); const m = CH.place(u + V.x, p.off - V.z); P.push(m.x, m.z + V.y, -m.y); // chaque point suit la route, sa pente et son virage
        nor.push(y.getY(i)); }
    }
    if (!P.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('lieu', new THREE.Float32BufferAttribute(O, 3)); g.setAttribute('haut', new THREE.Float32BufferAttribute(nor, 1));
    add(g, garde('onde', () => new THREE.ShaderMaterial({ uniforms: { uT: Decor.time }, vertexShader: 'attribute vec3 lieu;attribute float haut;varying vec3 l;varying float h;void main(){l=lieu;h=haut;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 l;varying float h;uniform float uT;void main(){float o=fract((l.x-abs(l.y)*.55)*.22-uT*1.5),k=exp(-o*3.2)+.75*smoothstep(.93,1.,o);
        vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.72,.08),k); gl_FragColor=vec4(c*(.42+1.75*k)*(.55+.45*h),1.);
        #include <encodings_fragment>
        }` })), { noRecv: 1 });
  }

  /* ---------- reflet de la rue mouillée ---------- */
  // Le miroir ne dessine rien lui-même : il remplit une image que le bitume relit (flou, flaques, ronds de pluie)
  function miroir(ctx, route, caches) {
    if (!THREE.Reflector) return; const { grp, small, level, tick } = ctx, [x0, y0, x1, y1] = ctx.T.box, uni = route.material.userData.uni, inv = new THREE.Matrix4();
    const rien = { uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(0.);}' };
    const m = ctx.mirror = new THREE.Reflector(new THREE.PlaneGeometry(x1 - x0 + 40, y1 - y0 + 40).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), { textureWidth: small ? 512 : 1024, textureHeight: 512, clipBias: .003, shader: rien });
    Object.assign(m.material, { colorWrite: false, depthWrite: false, depthTest: false }); m.rotation.x = -Math.PI / 2; m.renderOrder = -5; m.frustumCulled = false; m.visible = level() > 1; grp.add(m);
    const t = m.getRenderTarget().texture; t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; uni.tMir.value = t;
    // Le reflet est flou : on y garde les façades, enseignes, lumières et arbres, pas les petits objets très détaillés
    const poids = o => { const g = o.geometry; return g ? (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1) : 0; };
    const inutile = o => o === route || caches.includes(o) || o.userData.reflet === false || o.userData.part === 'gens' || (o.userData.part === 'rue' && poids(o) > 38000) || (o.userData.part === 'flore' && poids(o) > 90000) || (o.userData.part === 'ciel' && o.isInstancedMesh && poids(o) > 30000);
    const rendre = m.onBeforeRender;
    // Objets inutiles dans le reflet (à plat, ou marqués userData.reflet = false) : cachés pendant ce rendu
    m.onBeforeRender = function (...a) { const cache = [route, ...caches, ...ctx.scene.children, ...grp.children].filter((o, i, L) => o.visible && L.indexOf(o) === i && inutile(o)), v = cache.map(o => o.visible), on = uni.uMirOn.value; for (const o of cache) o.visible = false; rendre.apply(m, a); cache.forEach((o, i) => { o.visible = v[i]; }); uni.uMirOn.value = on; uni.uMir.value.multiplyMatrices(m.material.uniforms.textureMatrix.value, inv.copy(m.matrixWorld).invert()); };
    tick(() => { const on = m.visible ? 1 : 0; uni.uMirOn.value = on; route.material.envMapIntensity = on ? (temps('tokyo') === 'N' ? .1 : .015) : .32; });
  }
  return { prisme, tube, nappe, accelerateurs, miroir, TAU, borne, garde, brute, bitume, solHerbe, solVille, Chantier, chaussee, flaque, temps, neigeBords, NEIGE_TETE, NEIGE_SOL, grille, grilleLoin, panneau, chevrons, texMacro };
})();

/* ================================ STADE ================================ */
Decor.part('stade', 'route', 0, function* (ctx) {
  const { T, HW, r, at, clear, curve, add, many, lin, box, occupy, tick } = ctx, { tint, lod } = Decor, K = RouteKit, N = T.N, mat = K.brute('stade'), CH = K.Chantier(ctx);
  add(new THREE.PlaneGeometry(5000, 5000, 60, 60).rotateX(-Math.PI / 2).translate(0, -.12, 0), K.solHerbe());
  if (Decor.souffle()) yield; K.chaussee(ctx, 'stade');
  if (Decor.souffle()) yield; const rouge = lin('#a82a1c'), bleu = lin('#23527f'), craie = lin('#b9b8b1'), blanc = lin('#cfcabd'), chaud = i => Math.abs(curve(((i % N) + N) % N)) > .012;

  // Vibreurs : rampe inclinée à dents, un mètre par modèle
  const dents = (() => {
    const X = [], Z = [[-.6, .003, 0], [-.52, .022, .4], [-.24, .04, 1], [.06, .055, 1], [.1, .055, 1]], H = [], p = [];
    for (let k = 0; k < 3; k++) { X.push(k / 3 - .5, k / 3 - .5 + .05, k / 3 - .5 + .2, k / 3 - .5 + .27); H.push(0, 0, 1, 1); } X.push(.5); H.push(0);
    const P = (i, j) => [X[i], Z[j][1] + H[i] * .03 * Z[j][2], Z[j][0]];
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), d = P(i + 1, j + 1); p.push(...a, ...c, ...b, ...b, ...c, ...d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return tint([[g, '#ffffff', { tint: 1, rough: .62 }]], .9);
  })();
  for (const s of [1, -1]) for (let i = 0; i < N; i++) if (chaud(i)) { if (!(i & 7) && Decor.souffle()) yield; let e = 0; while (e < 4 && chaud(i - e - 1) && chaud(i + e + 1)) e++; CH.pose(dents, i + .5, s * HW, s, { c: Math.floor(i / 2) % 2 ? rouge : craie, sy: .35 + e * .1625 }); }

  // Murets : blocs de béton préfabriqués de 2 m, pied brut et haut peint, chanfreins et joints ouverts
  if (Decor.souffle()) yield; const bloc = tint([
    [K.prisme([[0, 0], [0, .15], [.07, .25], [.42, .25], [.49, .15], [.49, 0]], 1.97, .018), '#aeaba3', { rough: .95 }],
    [K.prisme([[.07, .24], [.1, .97], [.14, 1], [.35, 1], [.39, .97], [.42, .24]], 1.97, .022), '#ffffff', { tint: 1, rough: .74 }],
    [[box(.28, .09, .012, -.5, .06, .002), box(.28, .09, .012, .5, .06, .002)], '#17181a', { rough: .9 }],
    [box(.1, .72, .1, 1, .5, .245), '#3a3c40', { rough: .6, metal: .4 }]]);
  const nb = Math.round(N / 2), lb = N / nb, crochets = [];
  for (const s of [1, -1]) for (let k = 0; k < nb; k++) {
    if (!(k & 7) && Decor.souffle()) yield; const u = (k + .5) * lb, damier = Math.floor(k / 3) % 2; CH.pose(bloc, u, s * (HW + .1), s, { nom: 'murs', c: damier ? blanc : chaud(Math.round(u)) ? rouge : bleu });
    for (const d of [-.55, .55]) crochets.push(CH.place(u + d, s * (HW + .345), 1));
  }
  // Crochets de levage en acier, pattes boulonnées : seulement près des caméras
  if (Decor.souffle()) yield; const crochet = tint([[new THREE.TorusGeometry(.055, .012, 6, 12, Math.PI), '#8b9096', { rough: .4, metal: .8 }], [[box(.05, .012, .05, -.055, .005, 0), box(.05, .012, .05, .055, .005, 0)], '#6e7278', { rough: .5, metal: .7 }], [[new THREE.CylinderGeometry(.09, .1, .006, 14).translate(0, .003, 0)], '#777b7f', { rough: .9 }]]);
  lod(ctx, crochets, [[crochet, mat]], [], 38, 90);

  // Assise des murs, puis bande de service bétonnée derrière
  if (Decor.souffle()) yield; for (const s of [1, -1]) CH.profil([[0, 0], [.2, 0]], { cote: s, pas: 2, col: () => lin('#8f8c85'), aux: [0, 0, .92, 0] });
  for (const s of [1, -1]) CH.profil([[.5, .01], [.98, .01], [1.02, -.02], [1.02, -.16]], { cote: s, pas: 2, col: () => lin('#a19e96'), aux: [0, 0, .92, 0] });

  // Bacs à gravier : à l'extérieur des virages, sillons ratissés et bords affaissés
  if (Decor.souffle()) yield; const sable = [lin('#94835f'), lin('#8a7a5b'), lin('#9d8c69')], cailloux = [], large = 8.4;
  for (const s of [1, -1]) {
    if (Decor.souffle()) yield; const bac = new Uint8Array(N); for (let i = 0; i < N; i++) { let v = 0; for (let q = -14; q <= 8; q += 2) if (-s * curve(((i + q) % N + N) % N) > .018) v = 1; const a = at(i, s * (HW + large)); bac[i] = v && clear(a.x, a.y, HW + large - .7) ? 1 : 0; }
    for (let i = 0; i < N; i++) if (bac[i] && !bac[(i + N - 1) % N]) { let n = 0; while (n < N && bac[(i + n) % N]) n++; if (n < 14) for (let q = 0; q < n; q++) bac[(i + q) % N] = 0; }
    const bord = i => { let e = 0; while (e < 5 && bac[(i - e - 1 + N) % N] && bac[(i + e + 1) % N]) e++; return e / 5; };
    const P = [[1.02, -.02]]; for (let k = 1; k <= 14; k++) P.push([1.02 + (large - 1.02) * k / 14, k === 14 ? -.17 : 0]);
    CH.profil(P, { cote: s, doux: 1, si: i => bac[i], col: (i, k, e) => sable[(i * 7 + (k + e) * 5) % 3], aux: [0, 0, 1, 0], dy: (u, k) => k === 14 ? 0 : -.13 * (1 - bord(Math.min(N - 1, u | 0))) + (k % 2 ? .05 : -.05) + Math.sin(u * .7 + k) * .015 });
    for (let i = 0; i < N; i++) if (bac[i]) for (let k = 0; k < 3; k++) { const a = CH.place(i + r(), s * (HW + 1.5 + r() * 6), -.01); cailloux.push({ ...a, h: r() * 6.28, s: .7 + r() * .7 }); }
  }
  if (Decor.souffle()) yield; const galets = []; for (let k = 0; k < 16; k++) { const q = .03 + r() * .045; galets.push(new THREE.IcosahedronGeometry(q, 0).scale(1, .7, 1.2).rotateY(r() * 6).translate((r() - .5) * 1.3, q * .3, (r() - .5) * 1.3)); }
  if (cailloux.length) lod(ctx, cailloux, [[tint([[galets.slice(0, 9), '#a39473', { rough: .95 }], [galets.slice(9), '#8d8069', { rough: .95 }]]), mat, { cast: 1 }]], [], 34, 110);

  // Avaloirs dans le caniveau, hors vibreurs
  const av = []; for (let i = 9; i < N; i += 14) for (const s of [1, -1]) if (!chaud(i) && !chaud(i + 2) && !chaud(i - 2)) av.push(CH.place(i, s * (HW - .2)));
  lod(ctx, av, [[K.grille(), mat]], [[K.grilleLoin(), mat]], 45, 30);

  // Chevrons fixés sur le haut des murs, à l'extérieur des virages
  K.chevrons(ctx, { off: .34, y: 1, pas: 8, pied: .12, h: .36, l: .46, em: .12, fond: '#d42a14', motif: '#ffffff', cadre: '#e8ebed' });
  K.accelerateurs(ctx, CH);
  if (Decor.souffle()) yield; K.neigeBords(ctx, CH, [{ P: [[-.62, -.01], [-.4, .05], [-.16, .10], [.03, .17], [.115, .2]], force: .05 }, { P: [[.105, .93], [.075, .985], [.11, 1.05], [.24, 1.08], [.37, 1.05], [.42, .98], [.38, .93]], force: .022 }]);
  if (Decor.souffle()) yield; CH.livre(mat, { murs: { cast: true } });
});

/* ================================ TOKYO ================================ */
Decor.part('tokyo', 'route', 10, function* (ctx) {
  const { T, HW, r, S, at, clear, curve, add, many, lin, box, tick, level } = ctx, { tint, lod } = Decor, K = RouteKit, N = T.N, mat = K.brute('tokyo'), CH = K.Chantier(ctx);
  const aplat = (...a) => { const L = lod(...a); for (const m of [...L.near, ...L.far]) m.userData.reflet = false; };
  const sol = add(new THREE.PlaneGeometry(5000, 5000, 60, 60).rotateX(-Math.PI / 2).translate(0, -.12, 0), K.solVille());

  // Passages piétons dans les lignes droites
  const passages = S.passages = []; for (let i = 40, d = 999; i < N - 45; i++, d++) { let q = 0; for (let k = -14; k <= 14; k += 2) q = Math.max(q, Math.abs(curve((i + k + N) % N))); if (d > 170 && q < .012) { passages.push(i); d = 0; } }
  const { mesh } = K.chaussee(ctx, 'tokyo', { passages }), passe = new Uint8Array(N); if (Decor.souffle()) yield; for (const p of passages) for (let k = -3; k < 3; k++) passe[(p + k + N) % N] = 1;
  K.miroir(ctx, mesh, [sol]);

  // Trois sortes de bordures : muret, garde-corps en tube, bornes devant les passages
  const genre = (i, s) => passe[i] ? 2 : (Math.floor(i / 24) + (s > 0 ? 1 : 0)) % 4 === 3 ? 1 : 0;
  // Tubes : couleur vive dans les virages (guide de trajectoire), blanc chaud ou éteints en ligne droite, par sections de 24 m
  const neons = ['#ff2f4f', '#19c8e8', '#ffbf7a', '#12151a'].map(lin), sorte = []; for (const c of [0, 1]) for (let k = 0; k <= N / 24; k++) { let q = 0; for (let i = k * 24; i < k * 24 + 24; i += 3) q = Math.max(q, Math.abs(curve(i % N))); (sorte[c] = sorte[c] || []).push(q > .016 ? c : (k + c) % 3 ? 3 : 2); }
  const lum = (i, s) => sorte[s > 0 ? 1 : 0][Math.floor(i / 24)] ?? 3, neon = (i, s) => neons[lum(i, s)], beton = lin('#55575b'), clair = lin('#b9bcc8'), acier = lin('#c9ced8');
  const mel = (a, b, k) => new THREE.Color(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k), halo = neons.map((c, n) => [0, .1, .42, .3, .12].map(k => n === 3 ? beton : mel(beton, c, k * (n === 2 ? .7 : 1))));
  const granit = tint([[K.prisme([[-.004, 0], [.04, .17], [.24, .17], [.24, 0]], .985, .016), '#9a9ba6', { rough: .7, tint: 1 }]]), chape = tint([[K.prisme([[.17, .77], [.17, .86], [.53, .86], [.53, .77]], 1.985, .014), '#8e919f', { rough: .7 }], [box(.16, .78, .05, 0, .39, .205), '#7b7f8f', { rough: .8 }]]);
  const poteau = tint([[new THREE.CylinderGeometry(.045, .045, 1.02, 12).translate(0, .51, .37), '#d5d9e2', { rough: .35, metal: .5 }], [new THREE.SphereGeometry(.052, 12, 6).translate(0, 1.03, .37), '#ffb020', { rough: .4, em: .8 }], [[box(.17, .02, .17, 0, .02, .37), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.CylinderGeometry(.013, .013, .04, 6).translate(a * .06, .04, .37 + b * .06))], '#8b909c', { rough: .4, metal: .7 }]]);
  const teintes = [0, .06, .12, .2].map(k => mel(lin('#ffffff'), lin('#70737f'), k * 2));
  for (const s of [1, -1]) {
    for (let i = 0; i < N; i++) { if (!(i & 7) && Decor.souffle()) yield; CH.pose(granit, i + .5, s * HW, s, { nom: 'bord', c: teintes[(i * 7) % 4] }); }
    for (let i = 0; i < N - 1; i += 2) { if (!(i & 7) && Decor.souffle()) yield; const g = genre(i + 1, s); if (g === 0) CH.pose(chape, i + 1, s * HW, s, { nom: 'bord' }); else if (g === 1) CH.pose(poteau, i + 1, s * HW, s, { nom: 'bord' }); }
    for (const eteint of [0, 1]) CH.profil([[.215, .1], [.215, .4], [.215, .68], [.215, .78]], { nom: 'bord', cote: s, si: i => genre(i, s) === 0 && (lum(i, s) === 3) === !!eteint, aux: [eteint ? 0 : .4, 0, .85, 0], col: (i, k, e) => halo[lum(i, s)][k + e] });
    CH.profil([[.49, .8], [.49, 0]], { nom: 'bord', cote: s, si: i => genre(i, s) === 0, col: () => beton });
    for (const y of [.4, .7, .96]) { if (Decor.souffle()) yield; CH.profil(K.tube(.37, y, .028, 7), { nom: 'bord', cote: s, doux: 1, si: i => genre(i, s) === 1, col: () => acier, aux: [0, 0, .3, .6] }); }
    CH.profil(K.tube(.13, .66, .027, 8), { nom: 'bord', cote: s, doux: 1, si: i => genre(i, s) !== 2 && lum(i, s) !== 3, col: i => neon(i, s), aux: [1.9, 0, .4, 0] });
    CH.profil(K.tube(.13, .66, .027, 8), { nom: 'bord', cote: s, doux: 1, si: i => genre(i, s) !== 2 && lum(i, s) === 3, col: i => neon(i, s), aux: [0, 0, .25, .2] });
  }
  // Colliers des tubes néon et bornes lumineuses des passages
  // (une matière partagée entre objets instanciés demande que tous aient une couleur)
  if (Decor.souffle()) yield; const blancPur = lin('#ffffff'), col = [], bornes = []; for (const s of [1, -1]) { for (let i = 1; i < N; i += 2) if (genre(i, s) !== 2) col.push(CH.place(i, s * (HW + .13), .66)); for (const p of passages) for (const d of [-2.2, -1.1, 0, 1.1, 2.2]) bornes.push(CH.place(p + d, s * (HW + .37))); }
  aplat(ctx, col, [[tint([[[new THREE.CylinderGeometry(.036, .036, .035, 10).rotateZ(Math.PI / 2), box(.03, .03, .16, 0, 0, 0)], '#2a2d36', { rough: .4, metal: .6 }]]), mat]], [], 36, 50);
  many(tint([[new THREE.CylinderGeometry(.07, .085, .82, 16).translate(0, .41, 0), '#30343f', { rough: .4, metal: .5 }], [new THREE.SphereGeometry(.07, 16, 6, 0, 6.3, 0, 1.57).translate(0, .82, 0), '#30343f', { rough: .4, metal: .5 }], [new THREE.CylinderGeometry(.076, .076, .05, 16).translate(0, .7, 0), '#ffb648', { em: 3.2 }], [new THREE.CylinderGeometry(.11, .12, .03, 16).translate(0, .015, 0), '#6d7280', { rough: .5, metal: .6 }]]), mat, bornes.map(q => ({ ...q, c: blancPur })), { cast: 1 });

  // Trottoirs : dalles une par une, bande podotactile jaune au milieu
  const dal = ['#5f6064', '#69696c', '#56575b', '#727272'].map(lin), jaune = lin('#c58f1c'), RG = [[.52, 1.3], [1.3, 2.3], [2.3, 2.75], [2.75, 3.75], [3.75, 4.75], [4.75, 5.75], [5.75, 7.4]], barres = [], plots = [];
  for (const s of [1, -1]) for (let i = 0; i < N; i++) {
    let max = -1; for (let k = 0; k < RG.length; k++) { const a = at(i, s * (HW + RG[k][1])); if (!clear(a.x, a.y, HW + RG[k][1] - .5)) break; max = k; }
    for (let k = 0; k <= max; k++) { const tac = k === 2, d = k % 2 && !tac ? .5 : 0; CH.dalle(i + d, i + 1 + d, s * (HW + RG[k][0]), s * (HW + RG[k][1]), tac ? .014 : r() * .006 + .004, .03, tac ? jaune : dal[Math.floor(r() * 4)], [0, 0, tac ? .6 : .72, 0]); }
    if (max >= 2) (passe[i] ? plots : barres).push(CH.place(i + .5, s * (HW + 2.525), .012));
  }
  if (Decor.souffle()) yield; const barre = K.prisme([[-.018, 0], [-.01, .013], [.01, .013], [.018, 0]], .29, .008), jm = '#dca326';
  const nerfs = []; for (const x of [-.33, 0, .33]) for (const z of [-.15, -.05, .05, .15]) nerfs.push(barre.clone().translate(x, 0, z)); aplat(ctx, barres, [[tint([[nerfs, jm, { rough: .5 }]]), mat]], [], 30, 60);
  const dom = []; for (let a = 0; a < 9; a++) for (let b = 0; b < 4; b++) dom.push(new THREE.CylinderGeometry(.018, .03, .014, 8).translate(-.44 + a * .11, .006, -.165 + b * .11)); if (plots.length) aplat(ctx, plots, [[tint([[dom, jm, { rough: .5 }]]), mat]], [], 30, 24);

  // Plaques d'égout et avaloirs
  const pl = [], av = []; for (let i = 17; i < N; i += 23) { if (passe[i]) continue; pl.push({ ...CH.place(i, (r() < .5 ? 1 : -1) * (1.6 + r() * 2.6)), s: .9 + r() * .3 }); } for (let i = 8; i < N; i += 16) for (const s of [1, -1]) av.push(CH.place(i, s * (HW - .21)));
  const cyl = (R, e, y, n) => new THREE.CylinderGeometry(R, R, e, n).translate(0, y, 0), pave = []; for (let k = 0; k < 8; k++) for (const [q, R, l] of [[8, .23, .075], [8, .14, .05]]) pave.push(box(.05, .008, l, R, .011, 0).rotateY((k + (R < .2 ? .5 : 0)) / q * 6.283));
  const couronne = new THREE.RingGeometry(.31, .345, 32).rotateX(-Math.PI / 2).translate(0, .014, 0), plaque = tint([[cyl(.36, .008, .004, 32), '#1c1e22', { rough: .55, metal: .5 }], [cyl(.3, .003, .009, 32), '#3a3d43', { rough: .4, metal: .75 }], [[couronne, ...pave, cyl(.05, .008, .011, 12)], '#6a6e76', { rough: .32, metal: .85 }]]);
  aplat(ctx, pl, [[plaque, mat]], [[tint([[cyl(.36, .012, .006, 14), '#33363c', { rough: .4, metal: .7 }]]), mat]], 45, 12); aplat(ctx, av, [[K.grille(), mat]], [[K.grilleLoin(), mat]], 45, 24);

  K.chevrons(ctx, { off: .72, pied: .85, h: .5, l: .6, em: .85, fond: '#e01838', motif: '#ffffff' });
  K.neigeBords(ctx, CH, [{ P: [[-.42, -.01], [-.26, .04], [-.1, .075], [.02, .11]], force: .06 }, { P: [[.16, .845], [.17, .885], [.27, .92], [.42, .92], [.54, .885], [.55, .84]], force: .02, si: (i, s) => genre(i, s) === 0 }, { P: [[.52, .015], [.6, .09], [.85, .14], [1.2, .09], [1.6, .015]], force: .08, si: i => !passe[i] }]);
  if (Decor.souffle()) yield; CH.livre(mat, { bord: { cast: true }, dalles: { detail: true, plat: true }, neige: { plat: true } });
});

/* ================================ COL ================================ */
Decor.part('touge', 'route', 10, function* (ctx) {
  const { T, HW, r, at, clear, curve, add, many, lin, box, tick, ground } = ctx, { tint, lod } = Decor, K = RouteKit, N = T.N, mat = K.brute('touge'), CH = K.Chantier(ctx);
  const calme = i => { let q = 0; for (let k = -10; k <= 10; k += 2) q = Math.max(q, Math.abs(curve(((i + k) % N + N) % N))); return q < .02; };
  // Bandes rugueuses avant les virages serrés
  const rug = []; for (let i = 30, d = 99; i < N - 20; i++, d++) if (d > 110 && calme(i - 10) && Math.abs(curve((i + 16) % N)) > .04) { rug.push(i); d = 0; }
  if (Decor.souffle()) yield; K.chaussee(ctx, 'touge', { rugueux: rug });

  // Bordurette en béton, puis bas-côté de terre bosselé qui descend jusqu'au terrain
  if (Decor.souffle()) yield; const beton = [lin('#8d8f90'), lin('#7f8284'), lin('#979899')], terre = [lin('#4a4032'), lin('#54493a'), lin('#40382c'), lin('#464a34')], alea = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5; return v - Math.floor(v); };
  for (const s of [1, -1]) {
    if (Decor.souffle()) yield; CH.profil([[-.012, 0], [.0, .07], [.02, .09], [.13, .09], [.15, .07], [.15, -.1]], { cote: s, col: i => beton[Math.floor(i / 2) % 3], aux: [0, 0, .9, 0] });
    CH.profil([[.14, .01], [.45, .02], [.8, -.02], [1.15, -.05], [1.6, -.14], [2.3, -.6], [3.2, -1.4], [4.5, -2.7]], { cote: s, doux: 1, col: (i, k) => terre[Math.floor(alea(i >> 1, k + s * 9) * 4)], aux: [0, 0, 1, 0], dy: (u, k) => k ? (alea(Math.round(u) % N, k + s * 5) - .5) * [0, .05, .08, .1, .16, .3, .35, .3][k] : 0 });
  }
  if (Decor.souffle()) yield; const motte = []; for (let k = 0; k < 14; k++) { const q = .025 + r() * r() * .09; motte.push(new THREE.IcosahedronGeometry(q, 0).scale(1, .65, 1.3).rotateY(r() * 6).translate((r() - .5) * 1.8, q * .25, (r() - .5) * .9)); }
  const tas = []; for (let i = 0; i < N; i += 2) for (const s of [1, -1]) tas.push({ ...CH.place(i + r(), s * (HW + .85 + r() * .4), -.01), h: r() * 6.28 });
  lod(ctx, tas, [[tint([[motte.slice(0, 8), '#6d675c', { rough: .95 }], [motte.slice(8), '#8b867b', { rough: .95 }]]), mat]], [], 34, 60);

  // Glissières : vrai profil en W, avec des coupures dans les lignes droites terminées par des embouts
  if (Decor.souffle()) yield; const onde = [[.115, .4], [.1, .425], [.045, .445], [.03, .465], [.03, .495], [.045, .52], [.1, .55], [.115, .58], [.1, .61], [.045, .64], [.03, .665], [.03, .695], [.045, .715], [.1, .735], [.115, .76]];
  const coupe = {}, bouts = { a: [], b: [] }, balise = [];
  for (const s of [1, -1]) { coupe[s] = new Uint8Array(N); for (let i = 60 + (s > 0 ? 0 : 70), d = 999; i < N - 30; i++, d++) if (d > 230 && calme(i) && calme(i + 4)) { for (let k = 0; k < 4; k++) coupe[s][i + k] = 1; bouts.a.push([i, s]); bouts.b.push([i + 4, s]); balise.push(CH.place(i + 2, s * (HW + .3))); d = 0; } }
  const zinc = lin('#aeb6be'), piliers = [], joints = [], catadioptres = [];
  for (const s of [1, -1]) {
    if (Decor.souffle()) yield; CH.profil(onde, { nom: 'rail', cote: s, doux: 1, si: i => !coupe[s][i], col: () => zinc, aux: [0, 0, .36, .72] });
    for (let i = 0; i < N; i += 2) { if (coupe[s][i] || coupe[s][(i + N - 1) % N]) continue; const a = CH.place(i, s * HW), h = a.h + (s > 0 ? Math.PI : 0); piliers.push({ ...a, h }); if (i % 4 === 0) joints.push({ ...a, h }); if (i % 8 === 0) catadioptres.push({ ...a, h, c: lin(s > 0 ? '#ff9a1c' : '#ffffff') }); }
  }
  // Modèles en repère local : la route est du côté -z
  if (Decor.souffle()) yield; const ecrou = (x, y, z) => new THREE.CylinderGeometry(.017, .017, .02, 6).rotateX(Math.PI / 2).translate(x, y, z), gris = '#a3abb3';
  const ipn = [box(.1, .012 * 60, .012, 0, .36, .2), box(.1, .72, .012, 0, .36, .32), box(.012, .72, .12, 0, .36, .26), box(.1, .3, .012, 0, .58, .125), box(.1, .3, .012, 0, .58, .185), box(.012, .3, .06, 0, .58, .155), box(.24, .02, .3, 0, .04, .26)];
  const pilier = tint([[ipn, gris, { rough: .45, metal: .65 }], [[ecrou(0, .48, .02), ecrou(0, .68, .02), ecrou(0, .48, .335), ecrou(0, .66, .335), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.CylinderGeometry(.016, .016, .04, 6).translate(a * .09, .065, .26 + b * .11))], '#d5dade', { rough: .3, metal: .85 }]]);
  lod(ctx, piliers, [[pilier, mat, { cast: 1 }]], [[tint([[box(.1, .72, .12, 0, .36, .26), gris, { rough: .5, metal: .6 }]]), mat, { cast: 1 }]], 45, 60);
  const manchon = K.nappe(onde.map(([z, y]) => [z - .006, y]), [[-.16, 0, 0], [.16, 0, 0]]); lod(ctx, joints, [[tint([[manchon, '#b9c0c7', { rough: .34, metal: .75 }], [[-.11, -.04, .04, .11].flatMap(x => [ecrou(x, .48, .022), ecrou(x, .68, .022)]), '#dfe3e6', { rough: .3, metal: .85 }]]), mat]], [], 40, 40);
  const cata = tint([[[box(.012, .1, .05, 0, .8, .1), new THREE.CylinderGeometry(.055, .055, .024, 16).rotateZ(Math.PI / 2).translate(0, .88, .1)], '#3b3f45', { rough: .5, metal: .5 }], [[1, -1].map(d => new THREE.CylinderGeometry(.044, .044, .008, 14).rotateZ(Math.PI / 2).translate(d * .015, .88, .1)), '#ffffff', { em: 2.4, tint: 1, rough: .2 }]].map(q => [q[0].flat(), q[1], q[2]]));
  many(cata, mat, catadioptres);
  // Embouts : la tôle s'enroule vers l'extérieur ; balises rayées dans les ouvertures
  const arc = d => { const P = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * 3.3, R = .2; P.push([d * R * Math.sin(a), R * (1 - Math.cos(a)), a * d]); } return P; };
  for (const [d, L] of [[1, bouts.a], [-1, bouts.b]]) { if (Decor.souffle()) yield; const g = tint([[K.nappe(onde, arc(d)), '#d9a514', { rough: .4, metal: .3 }]]); for (const [i, s] of L) CH.pose(g, i, s * HW, s, { nom: 'rail' }); }
  if (Decor.souffle()) yield; const by = [.12, .32, .52, .72, .92]; many(tint([[new THREE.CylinderGeometry(.06, .06, 1.15, 14).translate(0, .57, 0), '#e8ecef', { rough: .5 }], [new THREE.CylinderGeometry(.13, .15, .05, 14).translate(0, .025, 0), '#33363a', { rough: .8 }], [by.map(y => new THREE.CylinderGeometry(.0625, .0625, .09, 14).translate(0, y + .05, 0)), '#ff5a14', { rough: .4, em: .7 }], [new THREE.SphereGeometry(.06, 12, 6, 0, 6.3, 0, 1.57).translate(0, 1.15, 0), '#ff8a1c', { em: 2.6 }]]), mat, balise.map(q => ({ ...q, c: lin('#ffffff') })), { cast: 1 });

  // Plots lumineux encastrés : ambre au milieu dans les virages, blancs au bord
  const plots = []; for (let i = 0; i < N; i += 6) { const c = Math.abs(curve(i)); if (c > .018) plots.push({ ...CH.place(i, 0), c: lin('#ffb020') }); if (i % 12 === 0) for (const s of [1, -1]) plots.push({ ...CH.place(i + 3, s * (HW - .82)), c: lin(s > 0 ? '#dfeaff' : '#ff5a3c') }); }
  many(tint([[K.prisme([[-.06, 0], [-.045, .018], [.045, .018], [.06, 0]], .11, .012), '#9ea4aa', { rough: .35, metal: .7 }], [[box(.008, .011, .07, -.052, .011, 0), box(.008, .011, .07, .052, .011, 0)], '#ffffff', { em: 3.4, tint: 1 }]]), mat, plots);
  // Avaloirs du caniveau
  const av = []; for (let i = 11; i < N; i += 20) for (const s of [1, -1]) av.push(CH.place(i, s * (HW - .21))); lod(ctx, av, [[K.grille(), mat]], [[K.grilleLoin(), mat]], 40, 16);

  K.chevrons(ctx, { off: .8, pied: 1, h: .46, l: .56, em: .5, fond: '#c81a1a', motif: '#ffffff' });
  K.neigeBords(ctx, CH, [{ P: [[-.55, -.01], [-.34, .045], [-.1, .1], [.1, .17], [.34, .2], [.62, .14], [1, .06], [1.5, -.05], [2.1, -.42]], force: .06 }]);
  if (Decor.souffle()) yield; CH.livre(mat, { rail: { cast: true } });
});
