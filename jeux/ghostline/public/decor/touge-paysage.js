/* Paysage du col : terrain fin près de la route, vallée avec sa ville, lac et rivière, montagnes, volcan,
   ciel nocturne, nappes de brume en volume, pagode et téléphérique.
   Repère du décor : (x, y) au sol, altitude z ; dans three : (x, z, -y).
   Repère de la vallée : u = x - cx (centre du circuit), v = y - y1 (bord du circuit côté vallée, v > 0 en s'éloignant). */
(() => {
  const FOND = -110; // altitude du fond de la vallée
  const lune3 = new THREE.Vector3(-.8, .31, -.5).normalize(); // direction de la lune (repère three)
  const borne = (v, a, b) => v < a ? a : v > b ? b : v;
  const doux = (a, b, v) => { const t = borne((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  /* ---------- bruit : table fixe, donc même paysage à chaque partie ---------- */
  const TAB = new Float32Array(65536);
  { const h = Sim.rng(4177); for (let i = 0; i < 65536; i++) TAB[i] = h(); }
  function bruit(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g);
    const a = (j & 255) << 8, b = (j + 1 & 255) << 8, c = i & 255, d = i + 1 & 255;
    return (TAB[a | c] * (1 - f) + TAB[a | d] * f) * (1 - g) + (TAB[b | c] * (1 - f) + TAB[b | d] * f) * g;
  }
  const fbm = (x, y, n) => { let v = 0, a = .5, s = 0; for (let k = 0; k < n; k++) { v += a * bruit(x, y); s += a; a *= .5; const t = x * 1.62 + y * 1.18 + 7.3; y = y * 1.62 - x * 1.18 + 3.1; x = t; } return v / s; };
  // Crêtes : 1 sur l'arête, 0 au creux ; les petites arêtes ne poussent que sur les grandes
  const crete = (x, y, n) => { let v = 0, a = .55, s = 0, w = 1; for (let k = 0; k < n; k++) { let b = 1 - Math.abs(bruit(x, y) * 2 - 1); b *= b; v += a * b * w; s += a; w = Math.min(1, b * 1.7); a *= .5; const t = x * 1.6 + y * 1.2 + 11.7; y = y * 1.6 - x * 1.2 + 5.9; x = t; } return v / s; };

  /* ---------- textures (créées une fois) ---------- */
  let textures = null;
  const outils = ctx => textures || Decor.fini(forger(ctx));
  function* forger(ctx) {
    if (textures) return textures;
    const N = 256, A = new Uint8Array(N * N * 4), G = new Uint8Array(N * N * 4), roche = new Float32Array(N * N);
    // bruit raccordable : p = nombre de mailles sur la largeur
    const maille = (u, v, p, d) => { const x = u * p, y = v * p, i = x | 0, j = y | 0; let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g); const t = (a, b) => TAB[((b % p + d) & 255) << 8 | (a % p + d * 3 & 255)]; return mix(mix(t(i, j), t(i + 1, j), f), mix(t(i, j + 1), t(i + 1, j + 1), f), g); };
    const somme = (u, v, p, d, n, arete) => { let r = 0, a = .5, s = 0; for (let k = 0; k < n; k++) { let b = maille(u, v, p << k, d + k * 17); if (arete) { b = 1 - Math.abs(b * 2 - 1); b *= b; } r += b * a; s += a; a *= .52; } return r / s; };
    const etire = v => borne((v - .5) * 1.75 + .5, 0, 1) * 255;
    for (let j = 0; j < N; j++) { if (Decor.souffle()) yield; for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N, k = j * N + i, c = somme(u, v, 5, 40, 5, true);
      A[k * 4] = etire(somme(u, v, 4, 3, 5)); A[k * 4 + 1] = borne(c * 1.25, 0, 1) * 255; A[k * 4 + 2] = maille(u, v, 64, 9) * 150 + TAB[k] * 105; A[k * 4 + 3] = etire(somme(u, v, 6, 91, 4));
      roche[k] = c * .75 + somme(u, v, 24, 130, 2) * .3;
    } }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, x = roche[j * N + (i + 1 & 255)] - roche[j * N + (i - 1 & 255)], y = roche[(j + 1 & 255) * N + i] - roche[(j - 1 & 255) * N + i];
      G[k * 4] = borne(128 - x * 420, 0, 255); G[k * 4 + 1] = borne(128 - y * 420, 0, 255); G[k * 4 + 2] = roche[k] * 200; G[k * 4 + 3] = 255;
    }
    const carte = d => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
    // Tapis de feuilles mortes, brindilles et brins d'herbe : le même dessin donne la couleur et le relief
    const tapis = relief => (g, w, h) => {
      const q = Sim.rng(77), S = w / 512, gris = v => `rgb(${v},${v},${v})`;
      g.fillStyle = relief ? '#404040' : '#2c2319'; g.fillRect(0, 0, w, h);
      for (let n = 0; n < 2300; n++) {
        const x = q() * w, y = q() * h, a = q() * 6.283, s = (5 + q() * 8) * S, t = q(), l = .55 + n / 2300 * .6, v = q();
        const col = t < .34 ? [78, 50, 32] : t < .56 ? [92, 70, 42] : t < .64 ? [104, 42, 28] : t < .86 ? [60, 48, 34] : [58, 62, 36];
        for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
          if (x + dx < -14 || x + dx > w + 14 || y + dy < -14 || y + dy > h + 14) continue;
          g.save(); g.translate(x + dx, y + dy); g.rotate(a);
          g.fillStyle = relief ? gris(70 + n / 2300 * 120 + v * 50 | 0) : `rgb(${col.map(c => c * l | 0)})`;
          g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * .75, s, 0); g.quadraticCurveTo(0, s * .75, -s, 0); g.fill();
          g.strokeStyle = relief ? '#505050' : '#33241a'; g.lineWidth = S; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); g.restore();
        }
      }
    };
    const net = t => { t.anisotropy = 16; return t; };
    return textures = { bruit: { value: carte(A) }, roche: { value: carte(G) }, feuille: { value: net(ctx.tex(512, 512, tapis(false), true)) }, feuilleN: { value: net(ctx.relief(512, 2.4, tapis(true))) }, temps: Decor.time, lune: { value: lune3 }, neige: { value: 1e5 }, vallee: { value: new THREE.Vector4() }, sol: { value: null }, boite: { value: new THREE.Vector4() } };
  }

  /* ---------- morceaux de shader communs ---------- */
  const HAUT = Saison.GLSL_GOUT + 'uniform float uNeige_,uAutomne;uniform sampler2D uBruit;uniform float uT;uniform vec3 uLune;uniform vec4 uVal;\n';
  const BRUME = `
    // Air bleuté : plus on est loin et bas, plus on se fond dans l'horizon
    vec3 brume(vec3 c,vec3 w,float k){vec3 e=w-cameraPosition;float d=length(e),a=(1.-exp(-max(0.,d-60.)/(2500.*k)))*mix(1.,.8,smoothstep(0.,700.,w.y));
      float m=pow(max(0.,dot(e/d,uLune)),4.);return mix(c,gout(vec3(.017,.040,.092)+vec3(.02,.03,.045)*m),a);}
    vec2 val(vec3 w){return vec2(w.x-uVal.x,-w.z-uVal.y);}`;
  const VILLE = `
    float riviere(float u){return 640.+170.*sin(u/520.+.6)+55.*sin(u/190.+1.);}
    float lac(vec2 p){vec2 q=(p-vec2(-690.,480.))/vec2(500.,270.);float a=atan(q.y,q.x);return(length(q)-1.-.10*sin(a*3.+1.)-.05*sin(a*7.))*270.;}
    float terre(vec2 p){return min(abs(p.y-riviere(p.x))*.93-44.,lac(p));}
    float dens(vec2 p){vec2 a=(p-vec2(330.,980.))/vec2(640.,430.),b=(p-vec2(1010.,540.))/vec2(430.,330.),c=(p-vec2(-1130.,900.))/vec2(330.,280.);
      return min(1.,exp(-dot(a,a))+.85*exp(-dot(b,b))+.75*exp(-dot(c,c))+.13*smoothstep(1350.,900.,length(p-vec2(0.,700.))));}`;
  const riviere = u => 640 + 170 * Math.sin(u / 520 + .6) + 55 * Math.sin(u / 190 + 1);
  const lac = (u, v) => { const a = (u + 690) / 500, b = (v - 480) / 270, t = Math.atan2(b, a); return (Math.hypot(a, b) - 1 - .1 * Math.sin(t * 3 + 1) - .05 * Math.sin(t * 7)) * 270; };
  const terre = (u, v) => Math.min(Math.abs(v - riviere(u)) * .93 - 44, lac(u, v));
  const cloche = (u, v, cu, cv, lu, lv) => Math.exp(-(((u - cu) / lu) ** 2) - ((v - cv) / lv) ** 2);
  const dens = (u, v) => Math.min(1, cloche(u, v, 330, 980, 640, 430) + .85 * cloche(u, v, 1010, 540, 430, 330) + .75 * cloche(u, v, -1130, 900, 330, 280) + .13 * doux(1350, 900, Math.hypot(u, v - 700)));
  const ANGLES = [-.13, .17]; // orientation des rues : rive du col, rive d'en face
  const PAS_U = 64, PAS_V = 46;
  const FIN = '\n#include <encodings_fragment>\n';
  const shader = (tx, o) => {
    const m = new THREE.ShaderMaterial({ fog: false, ...o });
    m.uniforms = { uBruit: tx.bruit, uT: tx.temps, uLune: tx.lune, uVal: tx.vallee, uSol: tx.sol, uBoite: tx.boite, uGout: Saison.u.gout, uNeige_: Saison.u.neige, uAutomne: Saison.u.automne, ...(o.uniforms || {}) };
    m.fragmentShader = HAUT + BRUME + o.fragmentShader; return m;
  };
  const MONDE = 'vec4 w=modelMatrix*vec4(position,1.);\n#ifdef USE_INSTANCING\nw=modelMatrix*instanceMatrix*vec4(position,1.);\n#endif\n';
  const matieres = {}, matiere = (nom, f) => matieres[nom] || (matieres[nom] = f());

  function geometrie(attributs, index) {
    const g = new THREE.BufferGeometry();
    for (const k in attributs) g.setAttribute(k, new THREE.BufferAttribute(attributs[k][0], attributs[k][1]));
    if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }

  /* ---------- matière du sol et des rochers ---------- */
  function matiereSol(tx, rocher) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .3 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uBruit: tx.bruit, uRoche: tx.roche, uFeuille: tx.feuille, uFeuilleN: tx.feuilleN, uT: tx.temps, uLune: tx.lune, uVal: tx.vallee, uNeige: tx.neige, uGout: Saison.u.gout, uNeige_: Saison.u.neige, uAutomne: Saison.u.automne });
      s.vertexShader = 'attribute float creux;varying vec3 vMonde,vNorm;varying float vCreux;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        ${MONDE}vMonde=w.xyz;vCreux=creux;vNorm=objectNormal;
        #ifdef USE_INSTANCING
        vNorm=mat3(instanceMatrix)*objectNormal;
        #endif`);
      s.fragmentShader = 'uniform float uNeige;uniform sampler2D uRoche,uFeuille,uFeuilleN;varying vec3 vMonde,vNorm;varying float vCreux;float mouille;\n' + HAUT + BRUME + '\n' + s.fragmentShader
        .replace('#include <map_fragment>', `
          vec3 P=vMonde,N0=normalize(vNorm);float dCam=length(P-cameraPosition);
          vec4 grand=texture2D(uBruit,P.xz*.0043),moyen;
          vec3 cote=abs(N0);float axe=smoothstep(.35,.65,cote.x/(cote.x+cote.z+1e-4));
          // sur les pentes, le tapis est projeté de côté pour ne pas s'étirer
          float raide=smoothstep(.10,.26,1.-N0.y+(grand.a-.5)*.1);vec2 uvc=axe>.5?P.zy:P.xy;
          moyen=mix(texture2D(uBruit,P.xz*.031),texture2D(uBruit,uvc*.031),raide);
          vec4 fin=mix(texture2D(uBruit,P.xz*.19),texture2D(uBruit,uvc*.19),raide);
          vec4 ra=texture2D(uRoche,P.xy*.13),rb=texture2D(uRoche,P.zy*.13),rc=mix(ra,rb,axe),rf=mix(texture2D(uRoche,P.xy*.57+.3),texture2D(uRoche,P.zy*.57+.3),axe);float presR=smoothstep(70.,8.,dCam);
          // couches de roche : bancs durs et lits tendres, légèrement plissés
          float couche=P.y*.62+(moyen.r-.5)*1.3+(grand.a-.5)*4.+P.x*.02;vec2 cu=vec2(couche*.071,.37+(P.x+P.z)*.0016);
          float banc=texture2D(uBruit,cu).r,banc2=texture2D(uBruit,cu*vec2(3.7,2.)+.2).a,dBanc=(texture2D(uBruit,cu+vec2(.004,0.)).r-banc)*5.+(texture2D(uBruit,cu*vec2(3.7,2.)+vec2(.212,.2)).a-banc2)*2.2;
          float falaise=smoothstep(${rocher ? '-.05,.1' : '.24,.40'},1.-N0.y+(moyen.a-.5)*.22+(rc.b-.5)*.18);
          vec3 cRoche=mix(vec3(.078,.080,.085),vec3(.165,.155,.142),banc)*(.18+1.5*rc.b)*mix(1.,.45+1.0*rf.b,presR);
          cRoche=mix(cRoche,vec3(.125,.082,.050),smoothstep(.55,.8,moyen.a)*.6);
          cRoche*=(.62+.62*banc2)*(.9+.2*fin.b);
          vec3 cTapis=mix(texture2D(uFeuille,P.xz*.42).rgb,texture2D(uFeuille,uvc*.42).rgb,raide)*.95*(.6+.8*fin.r);cTapis=mix(cTapis,vec3(.036,.026,.016)*(.6+.8*fin.r),smoothstep(12.,60.,dCam));
          vec3 cHerbe=mix(vec3(.016,.033,.012),vec3(.045,.062,.020),fin.r)*(.35+1.2*fin.b);
          cHerbe=mix(cHerbe,vec3(.070,.064,.028),smoothstep(.52,.78,grand.a)*.55);
          vec3 cTerre=mix(vec3(.034,.024,.016),vec3(.072,.053,.036),fin.a)*(.4+1.1*fin.b);
          float tapis=.85*smoothstep(.36,.72,moyen.r*.55+grand.r*.35+vCreux*.35+(fin.a-.5)*.45+(fin.b-.5)*.2+.04),nu=smoothstep(.56,.70,moyen.a+(fin.r-.5)*.3+(1.-N0.y)*.5);
          vec3 cSol=mix(mix(cHerbe,cTapis,tapis),cTerre,nu*.75);
          // forêt sombre au loin
          cSol=mix(cSol,vec3(.010,.021,.015)*(.6+1.1*fin.a),smoothstep(90.,260.,dCam)*.8);
          // diaclases : fentes verticales sombres qui débitent la falaise en blocs, coulures claires de calcaire
          float lf=(axe>.5?P.z:P.x)+P.y*.22+(moyen.r-.5)*2.4,fente=abs(texture2D(uBruit,vec2(lf*.034,.61+P.y*.0035)).a-.5);cRoche*=mix(.3,1.,smoothstep(.0,.035+.02*rc.b,fente));
          cRoche=mix(cRoche,vec3(.20,.195,.18)*(.5+rc.b),smoothstep(.66,.86,texture2D(uBruit,vec2(lf*.09,P.y*.009)).r)*.45);
          float mousse=smoothstep(.58,.92,N0.y+(moyen.r-.5)*.5)*falaise;
          cRoche=mix(cRoche,vec3(.022,.040,.012)*(.6+fin.b),mousse*${rocher ? '.8' : '.65'});${rocher ? 'cRoche*=1.7;' : ''}
          mouille=falaise*smoothstep(.5,.75,moyen.a+vCreux*.3)*(1.-mousse);
          diffuseColor.rgb=1.2*mix(cSol,cRoche,falaise)*(1.-.45*clamp(vCreux,-.35,1.))*(1.-.35*mouille);
          // neige au-dessus du niveau uNeige, sur ce qui n'est pas trop raide
          float ng=smoothstep(uNeige-16.,uNeige+12.,P.y+(grand.r-.5)*26.+(moyen.r-.5)*9.)*smoothstep(.42,.74,N0.y+(moyen.a-.5)*.3+(fin.r-.5)*.15);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.50,.60)*(.85+.3*fin.r),ng);mouille*=1.-ng;`)
        // clair de lune dans la matière : les versants à l'ombre restent lisibles
        .replace('#include <emissivemap_fragment>', 'vec3 nLune=inverseTransformDirection(normal,viewMatrix);totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.40,.48,.66)*(.6+.4*nLune.y)+vec3(.16,.25,.45)*pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),3.));')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.97,.62,mouille);')
        .replace('#include <normal_fragment_maps>', `
          vec3 pente=vec3(0.);float pres=1./(1.+dCam*.012);
          vec2 f2=mix(texture2D(uFeuilleN,P.xz*.42).xy,texture2D(uFeuilleN,uvc*.42).xy,raide)*2.-1.,g2=mix(texture2D(uRoche,P.xz*.075).xy,texture2D(uRoche,uvc*.075).xy,raide)*2.-1.;
          pente+=vec3(f2.x,0.,-f2.y)*(1.-falaise)*.75*pres+vec3(g2.x,0.,g2.y)*(1.-falaise)*.55;
          vec2 h2=rc.xy*2.-1.,k2=mix(texture2D(uRoche,P.xy*.041).xy,texture2D(uRoche,P.zy*.041).xy,axe)*2.-1.;h2=h2*1.5+k2*1.1+(rf.xy*2.-1.)*presR*1.1;
          pente+=mix(vec3(h2.x,h2.y,0.),vec3(0.,h2.y,h2.x),axe)*falaise;
          pente.y+=falaise*(1.-mousse)*clamp(dBanc,-.9,.9);
          normal=normalize((viewMatrix*vec4(normalize(N0+pente),0.)).xyz);`)
        // l'air est ajouté avant la conversion des couleurs
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb=brume(gl_FragColor.rgb,vMonde,.55);\n#include <tonemapping_fragment>').replace('#include <fog_fragment>', '');
    };
    m.customProgramCacheKey = () => 'sol-col-' + !!rocher; return m;
  }

  /* ================================ TERRAIN ================================ */
  // Lignes de la grille : serrées autour de la route, de plus en plus larges en s'éloignant
  function axes(a, b, pas, avant, apres) {
    const L = [], G = []; let p = pas, s = a; while (s > a - avant) { p = Math.min(24, p * 1.085); s -= p; G.push(s); }
    L.push(...G.reverse()); const debut = L.length; for (let q = a; q <= b; q += pas) L.push(q); const fin = L.length - 1;
    p = pas; s = L[fin]; while (s < b + apres) { p = Math.min(24, p * 1.085); s += p; L.push(s); }
    return { v: Float64Array.from(L), n: L.length, debut, fin, pas };
  }
  // Indice de la maille qui contient v, plus la fraction
  function table(ax) {
    const n = 4096, a = ax.v[0], b = ax.v[ax.n - 1], T = new Uint16Array(n + 1); let k = 0;
    for (let i = 0; i <= n; i++) { const v = a + (b - a) * i / n; while (k < ax.n - 2 && ax.v[k + 1] <= v) k++; T[i] = k; }
    return v => { let i = T[borne((v - a) / (b - a) * n, 0, n) | 0]; while (i < ax.n - 2 && ax.v[i + 1] <= v) i++; return i; };
  }

  function choisirPont({ T, HW }) {
    let best = null; const l = 88, loin = Flore.voisinage(T), fin = T.open ? T.fin : T.N;
    for (let s = 180; s < fin - 170; s += 6) {
      let k = 0, libre = 0; for (let i = -l / 2 - 4; i <= l / 2 + 4; i += 4) k = Math.max(k, Math.abs(T.K[s + i])); if (k > .012 || Math.abs(s - fin / 3) < 70 || Math.abs(s - fin * 2 / 3) < 70) continue;
      for (const c of [1, -1]) for (const o of [16, 26, 40, 60]) { const x = T.X[s] - T.TY[s] * c * o, y = T.Y[s] + T.TX[s] * c * o; if (loin(x, y, Math.min(o, HW + 12) - 1)) libre++; else break; } if (libre < 4) continue;
      const n = libre - k * 120 - Math.abs(s / fin - .5) * 1.5; if (!best || n > best.n) best = { s, l, n };
    }
    return best;
  }
  function* relever(ctx) {
    const { T, HW } = ctx, [x0, y0, x1, y1] = T.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, marge = 44;
    const pas = borne(Math.sqrt((x1 - x0 + 90) * (y1 - y0 + 90) / 124000), 1.05, 2.4);
    const X = axes(x0 - marge, x1 + marge, pas, 760, 760), Y = axes(y0 - marge, y1 + marge, pas, 840, 420), W = X.n, H = Y.n, nb = W * H;
    // 1. altitude moyenne et distance de la route, sur une grille large
    const g = 12, gx = X.v[0], gy = Y.v[0], gw = Math.ceil((X.v[W - 1] - gx) / g) + 2, gh = Math.ceil((Y.v[H - 1] - gy) / g) + 2, base = new Float32Array(gw * gh), dist = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) { if (Decor.souffle()) yield; for (let i = 0; i < gw; i++) {
      const x = gx + i * g, y = gy + j * g; let a = 0, b = 0, m = 1e9;
      for (let k = 0; k < T.N; k += 8) { const dx = T.X[k] - x, dy = T.Y[k] - y, d = dx * dx + dy * dy, w = 1 / ((d + 40) * (d + 40)); a += T.Z[k] * w; b += w; if (d < m) m = d; }
      base[j * gw + i] = a / b; dist[j * gw + i] = Math.sqrt(m);
    } }
    const lire = (F, x, y) => { const u = (x - gx) / g, v = (y - gy) / g, i = u | 0, j = v | 0, f = u - i, h = v - j, k = j * gw + i; return (F[k] * (1 - f) + F[k + 1] * f) * (1 - h) + (F[k + gw] * (1 - f) + F[k + gw + 1] * f) * h; };
    // 2. près de la piste : distance exacte et altitude de la chaussée la plus proche
    const RAY = HW + 20, R2 = RAY * RAY, pres = new Float32Array(nb).fill(1e9), route = new Float32Array(nb), sa = new Float32Array(nb), sb = new Float32Array(nb);
    for (let k = 0; k < T.N; k++) {
      if (!(k & 31) && Decor.souffle()) yield; const px = T.X[k], py = T.Y[k], pz = T.Z[k], i0 = Math.max(0, X.debut + Math.ceil((px - RAY - X.v[X.debut]) / pas)), i1 = Math.min(W - 1, X.debut + Math.floor((px + RAY - X.v[X.debut]) / pas)), j0 = Math.max(0, Y.debut + Math.ceil((py - RAY - Y.v[Y.debut]) / pas)), j1 = Math.min(H - 1, Y.debut + Math.floor((py + RAY - Y.v[Y.debut]) / pas));
      for (let j = j0; j <= j1; j++) { const dy = Y.v[j] - py, l = j * W; for (let i = i0; i <= i1; i++) { const dx = X.v[i] - px, d = dx * dx + dy * dy; if (d > R2) continue; const c = l + i, w = 1 / ((d + 3) * (d + 3) * (d + 3)); sa[c] += pz * w; sb[c] += w; if (d < pres[c]) { pres[c] = d; route[c] = pz; } } }
    }
    // 3. éperon de la pagode : côté vallée, à bonne distance de la piste
    let eperon = null, mieux = 1e9;
    for (let y = cy; y < y1 + 90; y += 8) for (let x = x0 - 40; x < x1 + 40; x += 8) { const d = lire(dist, x, y); if (d < HW + 40 || d > HW + 72) continue; const n = Math.abs(x - (cx + (x1 - x0) * .3)) + Math.abs(y - (y1 - 30)) * .7 + Math.abs(d - HW - 50) * .8; if (n < mieux) { mieux = n; eperon = { x, y }; } }
    if (eperon) eperon.z = lire(base, eperon.x, eperon.y) + 7;
    // Pont suspendu : une ligne droite dont les deux bords sont libres ; on creusera un ravin en travers
    const pont = T.N > 1500 ? choisirPont(ctx) : null; ctx.S.pont = pont;
    const PT = pont && { x: T.X[pont.s], y: T.Y[pont.s], c: T.TX[pont.s], d: T.TY[pont.s] };
    const ravin = (x, y) => {
      if (!PT) return 0; const u = (x - PT.x) * PT.c + (y - PT.y) * PT.d, v = -(x - PT.x) * PT.d + (y - PT.y) * PT.c, L = pont.l / 2, l = u + 7 * Math.sin(v / 23); if (Math.abs(u) > L + 12 || Math.abs(v) > 230) return 0;
      const creux = 1 - doux(L * .34, L - 5, Math.abs(l)); if (creux <= 0) return 0; let m = 1e9; for (let k = 0; k < T.N; k += 5) { if (Math.abs(k - pont.s) < L + 25) continue; const e = (T.X[k] - x) ** 2 + (T.Y[k] - y) ** 2; if (e < m) m = e; }
      return 27 * creux * doux(HW + 6, HW + 34, Math.sqrt(m));
    };
    // 4. relief
    const Z = new Float32Array(nb), larg = (x1 - x0) / 2;
    for (let j = 0; j < H; j++) { if (Decor.souffle()) yield; for (let i = 0; i < W; i++) {
      const x = X.v[i], y = Y.v[j], c = j * W + i, proche = sb[c] > 0, d = proche ? Math.sqrt(pres[c]) : Math.max(RAY - 1, lire(dist, x, y)), b0 = lire(base, x, y);
      let h = proche ? mix(sa[c] / sb[c], b0, doux(HW + 5, HW + 19, d)) : b0;
      const trou = ravin(x, y); if (d < HW + 5) { Z[c] = Math.min(h, d < HW + 2.5 ? route[c] : 1e9) - .7 - trou; continue; }
      const loin = d - HW - 5, f = doux(0, 9, loin), F = Math.min(1, loin / 45), ax = Math.max(0, Math.abs(x - cx) - larg);
      const demi = 90 + loin * .5, k = doux(-demi, demi, y - cy + 20 + ax * .5) * 2 - 1, haut = Math.max(0, -k), bas = Math.max(0, k);
      h += -.7 + .45 * doux(0, 3, loin);
      if (bas === 1 && loin > 330) { Z[c] = FOND - 30; continue; } // déjà sous la plaine
      // versant : montée vers les crêtes d'un côté, descente vers la vallée de l'autre
      const L = loin * Math.min(1, loin / 22), R = Math.min(1, loin / 420);
      if (haut > 0) h += haut * (190 * (1 - Math.exp(-L * .0031)) + 150 * R * crete(x / 330 + 3, y / 330, 5));
      if (bas > 0) h -= bas * L * .5 * (1 + .35 * (bruit(x / 90, 4) - .5));
      // bosses et ravines qui suivent la pente
      const ond = (bruit(y / 60, x / 60) - .5) * 26, rav = crete((x + ond) / 46, y / 150 + 9, 3);
      h += F * ((fbm(x / 42, y / 42, 3) - .5) * 15 - rav * rav * 8.5) + (loin > 170 ? 0 : f * ((fbm(x / 9.5, y / 9.5, 3) - .5) * 2.4 * Math.min(1, .35 + loin / 14)));
      // affleurements et falaises en gradins
      const dur = doux(.47, .62, fbm(x / 64 + 20, y / 64, 2) + haut * .06) * f * Math.min(1, loin / 7);
      if (dur > .01) { const pli = (bruit(x / 17, y / 17) - .5) * 5 + (bruit(x / 4.1, y / 4.1) - .5) * 1.1, m = 5.4, q = (h + pli) / m, e = Math.floor(q), t = q - e, a = doux(.08, .36, t) * .56 + doux(.56, .78, t) * .44; h = mix(h, (e + a) * m - pli, dur); h += dur * Math.max(0, crete(x / 11, y / 11, 2) - .45) * 2.6; }
      if (eperon) { const q = Math.hypot(x - eperon.x, y - eperon.y); const e = q + (bruit(x / 13, y / 13) - .5) * 26 * doux(14, 26, q); if (q < 75) h = mix(h, eperon.z, doux(44, 15, e) ** .8) - doux(14, 24, q) * doux(60, 40, q) * crete(x / 13, y / 13, 3) ** 2 * 5; }
      h -= trou;
      // les bords du maillage plongent sous la vallée
      const bord = Math.min(i, W - 1 - i, j, H - 1 - j) / 9; if (bord < 1) h = mix(FOND - 40, h, doux(0, 1, bord));
      if (h < FOND) h = Math.max(FOND - 30, h);
      Z[c] = h;
    } }
    return { X, Y, W, H, Z, eperon, cx, cy };
  }

  function maillageSol({ X, Y, W, H, Z }) {
    const nb = W * H, P = new Float32Array(nb * 3), N = new Float32Array(nb * 3), K = new Float32Array(nb), I = new Uint32Array((W - 1) * (H - 1) * 6); let q = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = j * W + i, a = i ? 1 : 0, b = i < W - 1 ? 1 : 0, e = j ? 1 : 0, f = j < H - 1 ? 1 : 0, k = c * 3;
      const gx = (Z[c + b] - Z[c - a]) / (X.v[i + b] - X.v[i - a]), gy = (Z[c + f * W] - Z[c - e * W]) / (Y.v[j + f] - Y.v[j - e]), l = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      P[k] = X.v[i]; P[k + 1] = Z[c]; P[k + 2] = -Y.v[j]; N[k] = -gx * l; N[k + 1] = l; N[k + 2] = gy * l;
      // creux : l'eau et les feuilles s'y accumulent, la lumière y entre moins
      if (i > 5 && j > 5 && i < W - 6 && j < H - 6) { const r = (X.v[i + 5] - X.v[i - 5]) * .5; K[c] = borne(((Z[c - 5] + Z[c + 5] + Z[c - 5 * W] + Z[c + 5 * W]) * .25 - Z[c]) / r * 1.6 + ((Z[c - 2] + Z[c + 2] + Z[c - 2 * W] + Z[c + 2 * W]) * .25 - Z[c]) / r * 1.2, -.5, 1); }
      if (i < W - 1 && j < H - 1 && (Z[c] > FOND - 6 || Z[c + 1] > FOND - 6 || Z[c + W] > FOND - 6 || Z[c + W + 1] > FOND - 6)) { I[q++] = c; I[q++] = c + 1; I[q++] = c + W; I[q++] = c + 1; I[q++] = c + W + 1; I[q++] = c + W; }
    }
    return geometrie({ position: [P, 3], normal: [N, 3], creux: [K, 1] }, I.subarray(0, q));
  }

  // Rochers : trois cailloux facettés, posés au pied des falaises et sur les pentes
  function rochers(ctx, tx, sol) {
    const { T, HW, r, at, clear, many, detail, grp } = ctx, mat = matiere('rocher', () => matiereSol(tx, true));
    for (const [graine, n, taille] of [[1, 320, 1], [2, 300, 1.25], [3, 200, 2.1]]) {
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3(), plans = [], q = Sim.rng(graine * 91);
      for (let k = 0; k < 11; k++) plans.push([new THREE.Vector3(q() - .5, q() - .5, q() - .5).normalize(), .52 + q() * .32]);
      for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); let e = 1; for (const [d, o] of plans) { const c = v.dot(d); if (c > o) e = Math.min(e, o / c); } e *= 1 + (fbm(v.x * 2.3 + graine * 9 + v.z, v.y * 2.3 + v.z * 1.7, 3) - .5) * .22; p.setXYZ(k, v.x * e * 1.25, v.y * e * .8, v.z * e); }
      const lisse = Cars.merge([g], .5); lisse.setAttribute('creux', new THREE.BufferAttribute(new Float32Array(lisse.attributes.position.count), 1));
      const L = []; for (let k = 0; k < n * 6 && L.length < n; k++) { const s = r() * T.N, amas = bruit(s / 23, graine * 7) > .46, a = at(s, (r() < .5 ? 1 : -1) * (HW + 5.2 + taille + (amas ? r() * r() * 26 : r() * 60))), e = taille * (.28 + r() * r() * 1.1); if (!clear(a.x, a.y, HW + 4.2 + e * 1.4) || Math.abs(sol(a.x + 1.5, a.y) - sol(a.x - 1.5, a.y)) + Math.abs(sol(a.x, a.y + 1.5) - sol(a.x, a.y - 1.5)) > 2.3) continue; L.push({ x: a.x, y: a.y, z: sol(a.x, a.y) - e * .22, h: r() * 6.28, s: e, sy: e * (.7 + r() * .5) }); }
      detail(many(lisse, mat, L, { recv: 1, cast: graine === 3 }));
    }
  }

  // Bancs de roche en saillie : dalles empilées, encastrées dans les pentes raides et tournées vers le vide
  function bancs(ctx, tx, sol) {
    const { T, HW, r, at, clear, many, detail, occupy, libre } = ctx, mat = matiere('rocher', () => matiereSol(tx, true));
    for (const graine of [5, 6]) {
      const q = Sim.rng(graine * 37), nh = 20, lits = [], P = [], I = []; let y = -1;
      while (y < 1) { const e = .2 + q() * .3, x = .72 + q() * .34; lits.push([y, x], [Math.min(1, y + e * .82), x * (.95 + q() * .08)]); y += e; }
      lits.unshift([-1, .1]); lits.push([1, .55], [1.02, .02]);
      lits.forEach(([v, k], j) => { for (let i = 0; i < nh; i++) { const a = i / nh * 6.283, c = Math.cos(a), s = Math.sin(a), b = (Math.abs(c) ** 3.4 + Math.abs(s) ** 3.4) ** (-1 / 3.4), e = k * b * (.86 + .34 * bruit(c * 2.4 + graine * 5 + v, s * 2.4 + v * 1.7)); P.push(c * e, v * .62 + (bruit(c * 2 + 9, s * 2 + graine) - .5) * .16, s * e * 1.55); if (j < lits.length - 1) { const m = j * nh + i, n = j * nh + (i + 1) % nh; I.push(m, m + nh, n, n, m + nh, n + nh); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals();
      const vif = Cars.merge([g], .6); vif.setAttribute('creux', new THREE.BufferAttribute(new Float32Array(vif.attributes.position.count), 1));
      const L = []; for (let k = 0; k < 9000 && L.length < 130; k++) {
        const a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 9.5 + r() * r() * 46)), gx = (sol(a.x + 1.6, a.y) - sol(a.x - 1.6, a.y)) / 3.2, gy = (sol(a.x, a.y + 1.6) - sol(a.x, a.y - 1.6)) / 3.2, p = Math.hypot(gx, gy), e = 1.1 + r() * 2.1;
        if (p < .75 || !clear(a.x, a.y, HW + 3 + e * 2.2) || !libre(a.x, a.y, e)) continue;
        occupy(a.x, a.y, e * .9);
        L.push({ x: a.x + gx / p * e * .45, y: a.y + gy / p * e * .45, z: sol(a.x, a.y) + e * .12, h: Math.atan2(-gy, -gx) + (r() - .5) * .5, s: e, sy: e * (.8 + r() * .5) });
      }
      detail(many(vif, mat, L, { recv: 1, cast: 1 }));
    }
  }

  // Brume accrochée au relief : couches souples qui suivent le sol, jamais au-dessus de la chaussée
  function* brumeSol(ctx, tx, sol) {
    const { T, HW, grp, detail } = ctx, [x0, y0, x1, y1] = T.box, m = 150, pas = 10, W = Math.ceil((x1 - x0 + 2 * m) / pas) + 1, H = Math.ceil((y1 - y0 + 2 * m) / pas) + 1, P = new Float32Array(W * H * 3), K = new Float32Array(W * H), I = [], NC = 7;
    for (let j = 0; j < H; j++) { if (Decor.souffle()) yield; for (let i = 0; i < W; i++) {
      const c = j * W + i, x = x0 - m + i * pas, y = y0 - m + j * pas; let d = 1e9; for (let k = 0; k < T.N; k += 7) { const e = (T.X[k] - x) ** 2 + (T.Y[k] - y) ** 2; if (e < d) d = e; }
      P[c * 3] = x; P[c * 3 + 1] = (sol(x, y) * 2 + sol(x + 5, y) + sol(x - 5, y) + sol(x, y + 5) + sol(x, y - 5)) / 6; P[c * 3 + 2] = -y; const raide = Math.hypot(sol(x + 6, y) - sol(x - 6, y), sol(x, y + 6) - sol(x, y - 6)) / 12; K[c] = doux(1, .35, raide) * doux(HW + 4, HW + 20, Math.sqrt(d)) * doux(0, 6, Math.min(i, j, W - 1 - i, H - 1 - j));
      if (i < W - 1 && j < H - 1) I.push(c, c + 1, c + W, c + 1, c + W + 1, c + W);
    } }
    const g = geometrie({ position: [P, 3], force: [K, 1] }, Uint32Array.from(I));
    const q = new THREE.InstancedMesh(g, matiere('brumeSol', () => shader(tx, {
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute float force;varying vec3 vW;varying float vF,vH;void main(){${MONDE}vH=instanceMatrix[3].y;vW=w.xyz;vF=force;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec3 vW;varying float vF,vH;void main(){float d=length(vW-cameraPosition);vec2 p=vW.xz+vec2(uT*.9,uT*.35);
        float a=texture2D(uBruit,p*.0062+vH*.004).r,b=texture2D(uBruit,p*.0135-vec2(uT*.004,vH*.012)).a;
        float n=smoothstep(.48+vH*.024,.98,a*.74+b*.32);float f=n*vF*(1.-vH/10.)*smoothstep(6.,34.,d)*smoothstep(520.,240.,d);
        gl_FragColor=vec4(mix(vec3(.060,.088,.135),vec3(.13,.165,.21),n),f*.24);${FIN}}`,
    })), NC), M = new THREE.Matrix4();
    for (let k = 0; k < NC; k++) q.setMatrixAt(k, M.makeTranslation(0, 0.6 + k * 1.3, 0));
    q.frustumCulled = false; q.renderOrder = 2; grp.add(q); detail(q);
  }

  Decor.part('touge', 'terrain', 0, function* (ctx) {
    const { T, S, add, setGround, occupy } = ctx, tx = yield* forger(ctx), R = yield* relever(ctx), { X, Y, W, Z } = R, ix = table(X), iy = table(Y);
    // altitude lue sur les mêmes triangles que ceux affichés
    if (Decor.souffle()) yield; const sol = (x, y) => { const i = ix(x), j = iy(y), f = borne((x - X.v[i]) / (X.v[i + 1] - X.v[i]), 0, 1), g = borne((y - Y.v[j]) / (Y.v[j + 1] - Y.v[j]), 0, 1), c = j * W + i, b = Z[c + 1], d = Z[c + W]; return f + g < 1 ? Z[c] + (b - Z[c]) * f + (d - Z[c]) * g : Z[c + W + 1] + (d - Z[c + W + 1]) * (1 - f) + (b - Z[c + W + 1]) * (1 - g); };
    setGround(sol); // la neige tient en haut des montées
    S.neige = T.open && T.Z[T.fin] > T.Z[0] + 50 ? Math.max(...T.Z) - 40 : 0; tx.neige.value = S.neige || 1e5;
    Decor.matiereTerre = matiere('sol', () => matiereSol(tx, false)); Decor.matiereRocher = matiere('rocher', () => matiereSol(tx, true)); tx.vallee.value.set(R.cx, T.box[3], 0, 0); S.eperon = R.eperon; if (R.eperon) occupy(R.eperon.x, R.eperon.y, 17);
    const m = add(maillageSol(R), matiere('sol', () => matiereSol(tx, false))); if (Decor.souffle()) yield; m.frustumCulled = false;
    rochers(ctx, tx, sol); if (Decor.souffle()) yield; bancs(ctx, tx, sol); if (Decor.souffle()) yield; yield* brumeSol(ctx, tx, sol);
  });

  /* ================================ CIEL ================================ */
  const NUAGE = `
    float nuage(vec3 d){vec2 p=d.xz/(max(d.y,0.)+.16);float t=uT*.0011;
      float a=texture2D(uBruit,p*vec2(.10,.17)+vec2(t,0.)).r,b=texture2D(uBruit,p*vec2(.31,.52)+vec2(t*1.8,.3)).a,c=texture2D(uBruit,p*vec2(1.1,1.7)-vec2(t*2.,.1)).g;
      return smoothstep(.50,.95,a*.72+b*.36+c*.10)*smoothstep(.015,.14,d.y);}`;
  function ciel(ctx, tx) {
    const { add, grp, r, R } = ctx, suivre = 'gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+q,1.);gl_Position.z=gl_Position.w*.999999;';
    // voûte : dégradé, voie lactée, nuages fins, halo de la lune, étoiles filantes
    const voute = add(new THREE.SphereGeometry(2800, 48, 28), matiere('voute', () => shader(tx, {
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vD;void main(){vD=position;vec3 q=position;${suivre}}`,
      fragmentShader: `varying vec3 vD;${NUAGE}
        float file(vec3 d,float k){float t=uT*.16+k*.5,n=floor(t),f=fract(t)*7.;if(f>1.)return 0.;vec4 h=fract(sin(vec4(n,n+3.,n+7.,n+11.)*(12.9+k))*43758.5);
          float a=h.x*6.283;vec3 o=normalize(vec3(cos(a),.42+h.y*.4,sin(a))),v=normalize(cross(o,vec3(h.z-.5,.5,h.w-.5)));if(v.y>0.)v=-v;
          vec3 c=normalize(o+v*f*.42);vec3 e=d-c;float s=dot(e,-v),l=length(e+v*s);return smoothstep(.0022,.0,l)*smoothstep(.16,0.,s)*step(0.,s)*sin(f*3.14)*step(.35,h.y);}
        void main(){vec3 d=normalize(vD);float h=d.y,L=max(0.,dot(d,uLune));
          vec3 c=mix(vec3(.018,.046,.112),vec3(.0045,.0125,.045),smoothstep(-.02,.24,h));c=mix(c,vec3(.0012,.0028,.0105),smoothstep(.2,.8,h));
          // lueur de la ville sur l'horizon
          vec2 z=normalize(d.xz);float v=max(0.,dot(z,normalize(vec2(.32,-1.))));c+=vec3(.105,.050,.030)*pow(v,3.)*exp(-abs(h-.01)*13.);
          // voie lactée : bande, renflement et poussières sombres
          vec3 axe=normalize(vec3(.62,.42,.50)),b0=normalize(cross(axe,vec3(0.,1.,0.)));float m=dot(d,axe),lo=dot(d,b0);
          vec2 q=vec2(atan(lo,dot(d,cross(axe,b0)))*1.4,m*2.2);float n1=texture2D(uBruit,q*.55).r,n2=texture2D(uBruit,q*1.7+.3).a,n3=texture2D(uBruit,q*vec2(.8,1.3)+.6).g;
          float bande=exp(-m*m*24.),coeur=exp(-m*m*110.);float pous=smoothstep(.35,.75,n3*.6+n2*.5)*coeur;
          vec3 lac=(vec3(.030,.040,.075)*bande*(.35+n1*1.1)+vec3(.085,.070,.082)*coeur*(.25+n2*n1*1.7))*(1.-.75*pous);c+=lac*smoothstep(.0,.35,h)*1.5;
          float nu=nuage(d);vec3 cn=mix(vec3(.020,.030,.055),vec3(.34,.38,.45),pow(L,14.)*.75+pow(L,3.)*.10+.03);
          c=mix(c,cn,nu*.62);
          // halo : aura large, couronne irisée
          float a=acos(min(1.,L));c+=vec3(.16,.20,.30)*exp(-a*9.)*.85+vec3(.55,.53,.48)*exp(-a*30.)*.5+vec3(.05,.035,.025)*exp(-2116.*(a-.125)*(a-.125));
          c+=vec3(.9,1.,1.3)*(file(d,0.)+file(d,1.)+file(d,2.))*(1.-nu);
          gl_FragColor=vec4(c,1.);${FIN}}`,
    })), { noRecv: 1 }); voute.frustumCulled = false; voute.renderOrder = -9;
    // étoiles : grandeurs et teintes variées, plus serrées dans la voie lactée
    const n = 5200, P = new Float32Array(n * 3), K = new Float32Array(n * 2), axe = new THREE.Vector3(.62, .42, .5).normalize(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      do { v.set(r() * 2 - 1, r() * 1.04 - .04, r() * 2 - 1); if (i > 2700) v.addScaledVector(axe, -v.dot(axe) * (.75 + r() * .3)); } while (v.lengthSq() > 1 || v.lengthSq() < .02 || v.y < .005);
      v.normalize(); P.set([v.x * 2700, v.y * 2700, v.z * 2700], i * 3); const e = r(); K[i * 2] = i > 2700 ? .25 + e * e * .5 : .4 + e ** 9 * 2.3 + e * .35; K[i * 2 + 1] = r();
    }
    const etoiles = new THREE.Points(geometrie({ position: [P, 3], k: [K, 2] }), matiere('etoiles', () => shader(tx, {
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } },
      vertexShader: `attribute vec2 k;uniform float uPx,uT;varying vec3 vC;void main(){vec3 q=position;${suivre}float h=q.y/2700.;float s=k.x*(.82+.18*sin(uT*(2.+k.y*5.)+k.y*40.));
        gl_PointSize=uPx*(1.15+min(1.3,k.x*.6));vC=mix(vec3(1.,.80,.58),vec3(.62,.78,1.),smoothstep(.15,.6,k.y))*s*smoothstep(0.,.22,h)*.75;}`,
      fragmentShader: `varying vec3 vC;void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vec4(vC*exp(-dot(p,p)*1.6),1.);${FIN}}`,
    }))); etoiles.material.uniforms.uPx.value = R.getPixelRatio() * Math.max(1, innerHeight / 800); etoiles.frustumCulled = false; etoiles.renderOrder = -8; grp.add(etoiles);
    // lune : sphère creusée de cratères, éclairée de biais
    const g = new THREE.SphereGeometry(1, 96, 60), p = g.attributes.position, tr = [], ro = new Float32Array(p.count), q = Sim.rng(12);
    for (let k = 0; k < 170; k++) { const d = new THREE.Vector3(q() - .5, q() - .5, q() - .5).normalize(), e = .035 + q() ** 5 * .24; if (d.dot(lune3) < .25) tr.push([d.x, d.y, d.z, e, Math.cos(Math.min(3, e * 1.5))]); }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); ro[i] = 1; if (v.dot(lune3) > .3) continue; let h = 0; for (const [a, b, c, e, m] of tr) { const o = v.x * a + v.y * b + v.z * c; if (o < m) continue; const t = Math.acos(Math.min(1, o)) / e; h += e * (t < .85 ? -.10 + .06 * t * t : .055 * Math.exp(-(((t - 1) / .16) ** 2))); }
      const mer = doux(.47, .62, fbm(v.x * 1.7 + 4, v.y * 1.7 + v.z * 1.3 + 8, 4)); ro[i] = 1 - mer * .5 + (fbm(v.x * 8 + v.z * 5, v.y * 8 + 3, 3) - .5) * .35 + h * 4; const e = 1 + h * .55; p.setXYZ(i, v.x * e, v.y * e, v.z * e);
    }
    g.computeVertexNormals(); g.setAttribute('teinte', new THREE.BufferAttribute(ro, 1));
    const lune = add(g, matiere('lune', () => shader(tx, {
      vertexShader: `uniform vec3 uLune;attribute float teinte;varying float vT;varying vec3 vN,vD;void main(){vN=normal;vT=teinte;vec3 q=uLune*2600.+position*96.;vD=q;${suivre}}`,
      fragmentShader: `varying float vT;varying vec3 vN,vD;${NUAGE}void main(){vec3 n=normalize(vN),s=normalize(-uLune+vec3(.35,.3,-.4));float l=pow(max(0.,dot(n,s)),.75);
        vec3 c=vec3(1.02,.97,.86)*vT*(l*1.0+.05);c=mix(c,vec3(.40,.43,.48),nuage(normalize(vD))*.6);gl_FragColor=vec4(c,1.);${FIN}}`,
    })), { noRecv: 1 }); lune.frustumCulled = false; lune.renderOrder = -7;
  }

  /* ================================ MONTAGNES ================================ */
  function montagnes(ctx, tx) {
    const { T, add } = ctx, cx = tx.vallee.value.x, y1 = tx.vallee.value.y, ox = cx, oy = y1 + 860, NA = 700, NR = 50, VA = 168, VR = 48;
    const P = [], N = [], K = [], I = [];
    // les longs circuits débordent de la cuvette : l'anneau de montagnes recule pour les contenir
    let R0 = 1330; for (let i = 0; i < T.N; i += 8) R0 = Math.max(R0, Math.hypot((T.X[i] - ox) / 1.12, T.Y[i] - oy) + 300);
    const R1 = 2810 + (R0 - 1330) * .45;
    // grille polaire (a, t) -> [x, y, altitude], normales par différences
    const grille = (na, nr, point, volcan) => {
      const b = P.length / 3, G = new Float32Array((na + 1) * (nr + 1) * 3); for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) G.set(point(i / na * 6.283185, j / nr), (j * (na + 1) + i) * 3);
      const e = (i, j, k) => G[(borne(j, 0, nr) * (na + 1) + (i + na) % na) * 3 + k];
      for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) {
        const ax = e(i + 1, j, 0) - e(i - 1, j, 0), ay = e(i + 1, j, 1) - e(i - 1, j, 1), az = e(i + 1, j, 2) - e(i - 1, j, 2), bx = e(i, j + 1, 0) - e(i, j - 1, 0), by = e(i, j + 1, 1) - e(i, j - 1, 1), bz = e(i, j + 1, 2) - e(i, j - 1, 2);
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) * (nz < 0 ? -1 : 1) || 1; P.push(e(i, j, 0), e(i, j, 2), -e(i, j, 1)); N.push(nx / l, nz / l, -ny / l); K.push(volcan);
        if (i < na && j < nr) { const c = b + j * (na + 1) + i, d = c + na + 1; I.push(c, d, c + 1, c + 1, d, d + 1); }
      }
    };
    grille(NA, NR, (a, t) => {
      const R = R0 + (R1 - R0) * t, x = ox + Math.cos(a) * R * 1.12, y = oy + Math.sin(a) * R, w = bruit(x / 700, y / 700) * 190, c = crete((x + w) / 1050 + 5, (y - w) / 1050 + 2, 6);
      const env = doux(0, .5, t + (bruit(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 + 9) - .5) * .22), col = .45 + .85 * bruit(Math.cos(a) * 1.6 + 30, Math.sin(a) * 1.6 + 30);
      return [x, y, FOND - 25 + env * (90 + 640 * c ** 1.1 * col)];
    }, 0);
    // grand volcan : pente concave, cratère, coulées et ravines rayonnantes
    const va = .47, vx = cx + Math.cos(va) * 3000, vy = (T.box[1] + y1) / 2 + Math.sin(va) * 3000;
    grille(VA, VR, (a, t) => {
      const d = t ** 1.25, rav = crete(Math.cos(a) * 4.2 + bruit(t * 5, a * 3) * .9 + 9, Math.sin(a) * 4.2 + t * .8 + 9, 3) - .5, h = 1130 * Math.exp(-d * 2.75) * (1 - d ** 4) + rav * 75 * doux(.02, .30, d) * (1 - d) + (fbm(Math.cos(a) * d * 16 + 40, Math.sin(a) * d * 16 + 40, 3) - .5) * 34 * Math.min(1, d * 8), cr = d < .045 ? (1 - (d / .045) ** 2) * 75 : 0;
      return [vx + Math.cos(a) * d * 1750, vy + Math.sin(a) * d * 1750, FOND + 20 + h - cr - (d < .06 ? 18 * bruit(a * 1.3, 2) : 0)];
    }, 1);
    const g = geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], volcan: [new Float32Array(K), 1] }, Uint32Array.from(I));
    const m = add(g, matiere('montagnes', () => shader(tx, {
      side: THREE.DoubleSide, vertexShader: 'attribute float volcan;varying vec3 vW,vN;varying float vV;void main(){vW=position;vN=normal;vV=volcan;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vW,vN;varying float vV;void main(){vec3 n=normalize(vN);vec4 b=texture2D(uBruit,vW.xz*.0021),s=texture2D(uBruit,vW.xz*.011),e=texture2D(uBruit,vec2(vW.x+vW.z,vW.y*1.6)*.006);
        n=normalize(n+(vec3(s.r-.5,0.,s.a-.5)*.75+vec3(e.g-.3,0.,b.g-.3)*.35)*(1.-.62*uNeige_*vV-.25*uNeige_));
        vec3 roche=mix(vec3(.050,.055,.066),vec3(.110,.108,.112),e.r)*(.6+.7*s.g),foret=vec3(.010,.019,.017)*(.6+s.b);
        float alt=vW.y+(b.r-.5)*170.+(s.g-.4)*70.;vec3 c=mix(foret,roche,smoothstep(40.,230.,alt-n.y*60.));
        alt+=uNeige_*(330.+90.*(s.r-.5));c=mix(c,c*vec3(2.6,1.25,.55),uAutomne*.8*smoothstep(260.,60.,alt));float neige=smoothstep(mix(330.,300.,vV),mix(470.,560.,vV),alt+n.y*110.-55.)*smoothstep(.30,.62,n.y+(s.r-.5)*.3+vV*(.18+.2*uNeige_));c=mix(c,vec3(.66,.72,.84),neige);
        float l=max(0.,dot(n,normalize(vec3(-.74,.42,-.18)))),amb=.5+.5*n.y;
        c=c*(vec3(.62,.72,.95)*l*1.25+vec3(.09,.13,.24)*amb);
        c=brume(c,vW,mix(1.15,2.1,vV));
        // brume couchée au pied des versants
        c=mix(c,vec3(.030,.052,.098),exp(-max(0.,vW.y+70.)/75.)*.75);
        gl_FragColor=vec4(c,1.);${FIN}}`,
    })), { noRecv: 1 }); m.renderOrder = -6; m.frustumCulled = false;
  }

  /* ================================ VALLÉE ================================ */
  // Plaine : rues éclairées, rizières, rivière et lac sous la lune, en un seul plan
  function plaine(ctx, tx) {
    const { add } = ctx, { x: cx, y: y1 } = tx.vallee.value, m = add(new THREE.PlaneGeometry(6000, 3500, 24, 14).rotateX(-Math.PI / 2).translate(cx, FOND, -(y1 + 1350)), matiere('plaine', () => shader(tx, {
      vertexShader: 'varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vW;${VILLE}${NUAGE}
        float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        // rue : masque filtré selon la taille du pixel
        float trait(float d,float l,float w){return smoothstep(l+w,max(0.,l-w),d)*min(1.,l*1.6/(w+.01));}
        void main(){vec2 p=val(vW);float t=terre(p),D=dens(p);vec3 e=vW-cameraPosition;float dist=length(e);vec3 d=e/dist,c;
          float cote=step(riviere(p.x),p.y),a=mix(-.13,.17,cote);vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p,cel=vec2(${PAS_U}.,${PAS_V}.),w=fwidth(q);
          if(t>0.){
            vec2 g=abs(fract(q/cel+.5)-.5)*cel,G=abs(fract(q/cel/5.+.5)-.5)*cel*5.,n=floor(q/vec2(32.,23.));
            vec4 b=texture2D(uBruit,p*.013),f=texture2D(uBruit,p*.0009);
            float ville=smoothstep(.12,.30,D+(f.r-.5)*.25);
            // champs : parcelles, rizières qui brillent un peu
            float z=h1(n);vec3 ch=mix(vec3(.012,.020,.014),vec3(.030,.032,.018),z)*(.6+.8*b.r);vec3 r=reflect(d,vec3(0.,1.,0.));
            ch+=step(.72,z)*vec3(.030,.052,.095)*(.5+pow(max(0.,dot(r,uLune)),24.)*7.);ch*=.6+.4*smoothstep(0.,2.5,min(abs(fract(q.x/32.)-.5)*-32.+16.,abs(fract(q.y/23.)-.5)*-23.+16.));
            c=mix(ch,vec3(.020,.021,.026)*(.7+.6*b.g),ville);
            float rx=trait(g.y,4.5,w.y),ry=trait(g.x,4.5,w.x),Rx=trait(G.y,6.5,w.y),Ry=trait(G.x,6.5,w.x),k=mix(.10,1.,ville);
            // halos des lampadaires le long des rues
            float px=mix(pow(.5+.5*cos(q.x*.2856),4.),.27,smoothstep(3.,11.,w.x)),py=mix(pow(.5+.5*cos(q.y*.2856),4.),.27,smoothstep(3.,11.,w.y));
            vec3 ambre=vec3(1.,.50,.17),blanc=vec3(.86,.90,1.);
            c+=(rx*(.12+px)+ry*(.12+py))*mix(ambre,blanc,step(.62,h1(floor(q/cel/5.))))*k*.26;
            c+=(Rx*(.35+px)+Ry*(.35+py))*ambre*max(k,.22)*.62;
            c+=ambre*.06*ville*D;
            // quai le long de l'eau
            c+=ambre*exp(-abs(t-9.)*.22)*(.3+.7*pow(.5+.5*cos(p.x*.26),4.))*.30*smoothstep(.04,.3,D);
          }else{
            // eau : vaguelettes, traînée de lune, reflets étirés des lumières de la rive
            vec2 p1=mat2(.80,.60,-.60,.80)*p,p2=mat2(.36,-.93,.93,.36)*p,p3=mat2(-.55,.83,-.83,-.55)*p;
            vec2 o=(texture2D(uBruit,p1*.0173+vec2(uT*.010,uT*.004)).ra-.5)*.7+(texture2D(uBruit,p2*.0467-vec2(uT*.015,uT*.006)).ar-.5)*.8+(texture2D(uBruit,p3*.0061+vec2(uT*.002,0.)).ra-.5)*.6;
            o*=.35+.65/(1.+dist*.0011);
            vec3 n=normalize(vec3(o.x*.13,1.,o.y*.13)),r=reflect(d,n);r.y=abs(r.y);float fr=.10+.90*pow(1.-max(0.,dot(-d,n)),4.);
            vec3 s=mix(vec3(.022,.055,.125),vec3(.004,.011,.040),smoothstep(0.,.4,r.y));s+=vec3(.20,.22,.26)*nuage(r)*pow(max(0.,dot(r,uLune)),6.);
            float L=max(0.,dot(r,uLune));c=vec3(.003,.008,.015)+s*fr*1.5+vec3(1.,.93,.78)*(pow(L,260.)*1.7+pow(L,40.)*.22)*(.45+fr);
            vec2 av=normalize(d.xz)*vec2(1.,-1.);float az=atan(d.x,-d.z)*46.,col=texture2D(uBruit,vec2(az*.13,dist*.0009)).g,col2=texture2D(uBruit,vec2(az*.41,.3+dist*.0016)).r;
            float rive=0.;for(int i=1;i<5;i++){vec2 P=p+av*float(i)*38.;rive+=step(0.,terre(P))*dens(P)*.34;}
            c+=mix(vec3(1.,.52,.20),vec3(.75,.85,1.),step(.6,col2))*min(1.2,rive)*pow(col,2.)*smoothstep(.35,.7,col2+o.x*.4)*1.1;
            c=mix(c,vec3(.02,.022,.02),smoothstep(-3.,0.,t));
          }
          gl_FragColor=vec4(brume(c,vW,1.),1.);${FIN}}`,
    })), { noRecv: 1 }); m.renderOrder = -5; m.frustumCulled = false;
  }

  // Bâtiments : murs lunaires, fenêtres allumées, pied éclairé par la rue. Attribut genre : 0 mur vitré, 1 toit, 2 lumière, 3 mur plein
  const matVille = tx => matiere('batiments', () => shader(tx, {
    vertexShader: `attribute float genre;varying vec3 vW,vN,vL,vC;varying vec2 vS;varying float vG;uniform float uT;void main(){${MONDE}vW=w.xyz;vN=normalize(mat3(instanceMatrix)*normal/vec3(1.));
      vec3 e=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vL=position*e;vS=vec2(abs(normal.x)>.7?vL.z:vL.x,vL.y);vG=genre;vC=instanceColor;
      gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 vW,vN,vL,vC;varying vec2 vS;varying float vG;float h1(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);}
      void main(){vec3 n=normalize(vN),c=vC*(vec3(.50,.60,.85)*max(0.,dot(n,normalize(vec3(-.74,.42,-.18))))*.75+vec3(.055,.075,.13)*(.6+.4*n.y));
        if(vG>1.5&&vG<2.5)c=vC*3.+vec3(.8,.4,.2)*(.6+.4*sin(uT*2.+vC.r*60.));
        else{ if(vG>.5&&vG<1.5)c*=.55;
          c+=vC*vec3(1.,.52,.20)*exp(-max(0.,vL.y-1.)*.17)*.42*step(n.y,.7);
          if(vG<.5){vec3 id=floor(vec3(vC.r*997.,vC.g*911.,vC.b*877.));vec2 q0=vS/vec2(2.7,3.1)+vec2(.5,0.),w=fwidth(q0),ech=exp2(max(vec2(0.),ceil(log2(w*1.15)))),q=q0/ech,k=floor(q),f=fract(q);
            float occ=.20+.40*h1(id),face=floor(n.x*2.)*7.+floor(n.z*2.)*13.,al=step(1.-occ,h1(vec3(k,id.x+face)));
            // un étage de bureaux allumé de temps en temps
            al=max(al,step(.94,h1(vec3(k.y,id.y,3.)))*step(.12,h1(vec3(k,9.))));
            vec2 bd=smoothstep(vec2(.15,.22),vec2(.22,.30),f)*smoothstep(vec2(.85,.86),vec2(.78,.78),f);float vitre=mix(bd.x*bd.y,1.,smoothstep(1.,3.,ech.x)*.5);
            float t=h1(vec3(k,id.z));vec3 lum=mix(vec3(1.,.56,.22),mix(vec3(1.,.82,.55),vec3(.62,.82,1.),step(.6,t)),step(.5,t));
            c=mix(c,c*.4,vitre*.8);c+=lum*(.35+t*.9)*al*vitre*mix(1.15,.75,smoothstep(1.,4.,ech.x));}}
        gl_FragColor=vec4(brume(c,vW,1.),1.);${FIN}}`,
  }));
  // Assemble des pièces [géométrie, genre]
  function pieces(liste) {
    const P = [], N = [], G = []; for (const [g0, k] of liste) { const g = g0.index ? g0.toNonIndexed() : g0; for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v); for (let i = 0; i < g.attributes.position.count; i++) G.push(k); }
    return geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], genre: [new Float32Array(G), 1] });
  }
  const pave = (l, h, w, x = 0, y = 0, z = 0, sansFond = true) => { const g = new THREE.BoxGeometry(l, h, w).translate(x, y + h / 2, z); if (sansFond) { const a = Array.from(g.index.array); a.splice(18, 6); g.setIndex(a); } return g.toNonIndexed(); };
  function pignon(l, h, w, y, d) { // toit à deux pentes avec débord d
    const a = l / 2 + d, b = w / 2 + d, e = .06, g = new THREE.BufferGeometry(), S = [[-a, y, b], [a, y, b], [a, y + h, 0], [-a, y + h, 0], [a, y, -b], [-a, y, -b]], F = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2]], p = []; for (const f of F) for (const i of f) p.push(...S[i]);
    for (const s of [1, -1]) { const x = s * (l / 2 + e), T = [[x, y, w / 2], [x, y, -w / 2], [x, y + h * .92, 0]]; for (const i of s > 0 ? [0, 1, 2] : [1, 0, 2]) p.push(...T[i]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }
  // Comme Decor.tint, mais garde les normales d'origine des pièces : bien plus rapide pour des centaines de barres
  function colorier(liste) {
    let n = 0; const L = liste.map(([g, col, o = {}]) => [(Array.isArray(g) ? g : [g]).map(q => { const e = q.index ? q.toNonIndexed() : q; n += e.attributes.position.count; return e; }), new THREE.Color(col).convertSRGBToLinear(), o]);
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), A = new Float32Array(n * 4); let k = 0;
    for (const [G, c, o] of L) for (const g of G) { P.set(g.attributes.position.array, k * 3); N.set(g.attributes.normal.array, k * 3); for (const f = k + g.attributes.position.count; k < f; k++) { C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; A[k * 4] = o.em || 0; A[k * 4 + 2] = o.rough ?? .8; A[k * 4 + 3] = o.metal || 0; } }
    return geometrie({ position: [P, 3], normal: [N, 3], color: [C, 3], aux: [A, 4], lim: [new Float32Array(n * 4), 4], wind: [new Float32Array(n), 1] });
  }
  function poser(ctx, g, mat, L) {
    const q = new THREE.InstancedMesh(g, mat, Math.max(1, L.length)), A = q.instanceMatrix.array, C = new Float32Array(Math.max(1, L.length) * 3), { x: cx, y: y1 } = textures.vallee.value;
    L.forEach((b, i) => { const c = Math.cos(b.a), s = Math.sin(b.a); A.set([c * b.l, 0, -s * b.l, 0, 0, b.h, 0, 0, s * b.w, 0, c * b.w, 0, cx + b.u, FOND + (b.z || 0), -(y1 + b.v), 1], i * 16); C.set(b.c, i * 3); });
    q.instanceColor = new THREE.InstancedBufferAttribute(C, 3); q.count = L.length; q.frustumCulled = false; ctx.grp.add(q); return q;
  }

  const PONTS = [40, 640]; // positions u des ponts
  function ville(ctx, tx) {
    const { r, ground, detail } = ctx, { x: cx, y: y1 } = tx.vallee.value, maisons = [], blocs = [], tours = [], rues = [];
    const reserve = [[-120, 1010, 95], [430, 900, 48], ...PONTS.map(u => [u, riviere(u), 95])], libreV = (u, v, d) => reserve.every(q => Math.hypot(q[0] - u, q[1] - v) > q[2] + d);
    const teinte = (a, b) => { const k = a + r() * b, t = r(); return [k * (.95 + t * .1), k * (.93 + r() * .06), k * (1.02 - t * .16)]; };
    for (const rive of [0, 1]) {
      const an = ANGLES[rive], c = Math.cos(an), s = Math.sin(an);
      for (let i = -30; i < 34; i++) for (let j = -4; j < 50; j++) {
        const qx = (i + .5) * PAS_U, qy = (j + .5) * PAS_V, u = c * qx - s * qy, v = s * qx + c * qy; if (v < 120 || v > 2050 || Math.hypot(u, v - 860) > 1420 || (v > riviere(u) ? 1 : 0) !== rive) continue;
        const D = dens(u, v), t = terre(u, v); if (t < 26 || !libreV(u, v, 20)) continue;
        if (ground(cx + u, y1 + v) > FOND - 1 || D < .05 + r() * .14) continue;
        if (D > .12) rues.push([u, v, an, i, j]);
        const poserLot = (dx, dy, l, h, w, liste, col) => liste.push({ u: u + c * dx - s * dy, v: v + s * dx + c * dy, a: an + (r() < .5 ? 0 : Math.PI), l, h, w, c: col });
        if (D > .60 && r() < (D - .42) * .85) { // grand immeuble et son voisin
          const h = 34 + r() * r() * 120 * D + D * 18; poserLot(-13, 0, 21 + r() * 5, h, 24 + r() * 8, tours, teinte(.10, .16)); if (r() < .8) poserLot(15, 0, 19, 16 + r() * 26, 28, blocs, teinte(.14, .22));
        } else if (D > .34 && r() < D * 1.05) for (const [dx, dy] of [[-17, -9], [0, -9], [17, -9], [-17, 9], [0, 9], [17, 9]]) { if (r() < .88) poserLot(dx, dy, 11 + r() * 4, 7 + r() * r() * 30 * D + r() * 7, 11 + r() * 4, blocs, teinte(.14, .26)); }
        else for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) if (r() < .52 + D * .9) poserLot(-19.5 + a * 13 + r() * 2, -12 + b * 12 + r() * 1.5, 7.5 + r() * 3, 4.6 + r() * 2.4, 6.5 + r() * 2.4, maisons, teinte(.13, .24));
      }
    }
    const mat = matVille(tx);
    detail(poser(ctx, pieces([[pave(1, .62, 1, 0, 0), 0], [pignon(1, .42, 1, .6, .09), 1], [pave(.46, .36, .34, .28, 0, .6), 3]]), mat, maisons));
    detail(poser(ctx, pieces([[pave(1, 1, 1), 0], [pave(1.05, .018, 1.05, 0, 1), 1], [pave(.3, .09, .34, -.2, 1.01, .12), 3], [pave(.13, .06, .13, .26, 1.01, -.25), 1], [pave(.09, .05, .16, .22, 1.01, .22), 1]]), mat, blocs));
    poser(ctx, pieces([[pave(1.12, .10, 1.12), 0], [pave(1, .80, 1), 0], [pave(1.03, .012, 1.03, 0, .80), 1], [pave(.74, .15, .74, 0, .8), 0], [pave(.78, .01, .78, 0, .95), 1], [pave(.36, .035, .4, 0, .96), 3], [pave(.022, .16, .022, .1, .96, .1), 3], [pave(.05, .008, .05, .1, 1.12, .1), 2], [pave(.035, .006, .035, .47, .815, .47), 2], [pave(.035, .006, .035, -.47, .815, -.47), 2]]), mat, tours);
    return { rues, total: maisons.length + blocs.length + tours.length };
  }

  // Points animés : phares sur les avenues et lampadaires
  function circulation(ctx, tx, rues) {
    const { r, grp, R, detail } = ctx, { x: cx, y: y1 } = tx.vallee.value, P = [], D = [], K = [];
    const pousse = (u, v, z, du, dv, vit, col) => { P.push(cx + u, FOND + z, -(y1 + v)); D.push(du, 0, -dv); K.push(vit, r(), col); };
    // voitures : va-et-vient le long d'une avenue tant qu'elle reste sur la terre ferme
    for (let k = 0; k < 5200 && P.length < 1500 * 3; k++) {
      const q = rues[r() * rues.length | 0], sens = r() < .5 ? 1 : -1, long = r() < .6, pu = long ? 1 : 0, c = Math.cos(q[2]), s = Math.sin(q[2]), i = Math.round(q[3] / 5) * 5, j = Math.round(q[4] / 5) * 5, L = 260 + r() * 420, e = sens * (long ? -1 : 1) * 4;
      const a = [long ? q[3] * PAS_U : i * PAS_U + e, long ? j * PAS_V + e : q[4] * PAS_V], b = [a[0] + pu * L * sens, a[1] + (1 - pu) * L * sens], A = [c * a[0] - s * a[1], s * a[0] + c * a[1]], B = [c * b[0] - s * b[1], s * b[0] + c * b[1]], rive = A[1] > riviere(A[0]);
      let bon = true; for (let t = 0; t <= 1; t += .125) { const u = mix(A[0], B[0], t), v = mix(A[1], B[1], t); if (terre(u, v) < 14 || v > riviere(u) !== rive || dens(u, v) < .04) bon = false; }
      if (bon) pousse(A[0], A[1], 1.3, B[0] - A[0], B[1] - A[1], (9 + r() * 9) / L, 0);
    }
    for (const u of PONTS) for (let k = 0; k < 26; k++) { const s = k % 2 ? 1 : -1; pousse(u + s * 3.2, riviere(u) - s * 118, 11.5, 0, s * 236, (12 + r() * 4) / 236, 0); }
    for (const q of rues) for (let k = 0; k < 3; k++) { const c = Math.cos(q[2]), s = Math.sin(q[2]), x = q[3] * PAS_U + (k === 1 ? 32 : 5), y = q[4] * PAS_V + (k === 2 ? 23 : 5); const u = c * x - s * y, v = s * x + c * y; if (terre(u, v) > 5) pousse(u, v, 7, 0, 0, 0, 1 + r()); }
    const p = new THREE.Points(geometrie({ position: [new Float32Array(P), 3], trajet: [new Float32Array(D), 3], k: [new Float32Array(K), 3] }), matiere('points', () => shader(tx, {
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 } },
      vertexShader: `attribute vec3 trajet,k;uniform float uPx,uT;varying vec3 vC;void main(){float f=fract(uT*k.x+k.y);vec3 p=position+trajet*f;vec4 m=viewMatrix*vec4(p,1.);float d=length(m.xyz);
        vec3 c=dot(trajet,cameraPosition-p)>0.?vec3(1.,.93,.78):vec3(1.,.10,.05);if(k.z>.5)c=mix(vec3(1.,.55,.20),vec3(.85,.92,1.),step(1.68,k.z))*.8;else c*=smoothstep(0.,.06,f)*smoothstep(1.,.94,f)*1.5;
        float t=uPx*(k.z>.5?1500.:1900.)/d;gl_PointSize=clamp(t,1.6*uPx,7.*uPx);vC=c*clamp(t/(1.6*uPx),.30,1.)*exp(-d/3200.);gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec3 vC;void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vec4(vC*exp(-dot(p,p)*2.6),1.);${FIN}}`,
    }))); p.material.uniforms.uPx.value = R.getPixelRatio() * Math.max(.8, innerHeight / 800); p.frustumCulled = false; p.renderOrder = 1; grp.add(p); detail(p);
  }

  /* ---------- monuments : tour de télécommunications, stade, ponts, gare du téléphérique ---------- */
  const barre = (a, b, r, n = 5) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(); return new THREE.CylinderGeometry(r, r, l, n, 1).applyMatrix4(new THREE.Matrix4().compose(A.addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)), new THREE.Vector3(1, 1, 1))); };
  const tube = (r, h, y, n = 24, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n).translate(0, y + h / 2, 0);
  function monuments(ctx, tx) {
    const { x: cx, y: y1 } = tx.vallee.value, L = [];
    const placer = (liste, u, v, a = 0) => { for (const [g, c, o] of liste) L.push([(Array.isArray(g) ? g : [g]).map(q => q.rotateY(a).translate(cx + u, FOND, -(y1 + v))), c, o]); };
    // tour en treillis à trois pieds, deux plateformes, flèche
    const acier = [], bleu = [], blanc = [], R = y => 25 * (1 - y / 190) ** 1.9 + 3.4, S = (y, k) => { const a = k * 2.0944 + y * .004; return [Math.cos(a) * R(y), y, Math.sin(a) * R(y)]; };
    for (let n = 0; n < 15; n++) { const a = n * 12, b = a + 12; for (let k = 0; k < 3; k++) { acier.push(barre(S(a, k), S(b, k), 1.05), barre(S(a, k), S(b, k + 1), .42), barre(S(a, k + 1), S(b, k), .42)); bleu.push(barre(S(b, k), S(b, k + 1), .5)); } }
    blanc.push(tube(6.2, 2.2, 176, 28, 9), tube(9, 3.4, 178.2, 28), tube(12, 2.6, 96, 28, 14), tube(14, 3, 98.6, 28));
    placer([[acier, '#7fa8c8', { em: .42 }], [bleu, '#58d8ff', { em: 1.5 }], [blanc, '#fff0cf', { em: 1.1 }], [[tube(6, 5, 181.6, 24, 3), tube(11, 2.5, 101.6, 28, 6), tube(3.2, 178, 0, 10)], '#aab6c4', { em: .3 }], [tube(1.1, 44, 186, 8, .3), '#dfe8f0', { em: .5 }], [[new THREE.SphereGeometry(1.6, 8, 6).translate(0, 231, 0), new THREE.SphereGeometry(1.3, 8, 6).translate(0, 206, 0)], '#ff3020', { em: 5 }]], 430, 900, .3);
    // stade : gradins en cuvette, auvent, pelouse et mâts allumés
    const anneau = (profil, ex, ez, n = 56) => { const p = [], id = []; for (let i = 0; i <= n; i++) { const a = i / n * 6.283185; for (const [d, y] of profil) p.push(Math.cos(a) * (ex + d), y, Math.sin(a) * (ez + d)); } const m = profil.length; for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const a = i * m + k; id.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); return g; };
    const projecteurs = [], mats = []; for (let i = 0; i < 4; i++) { const a = .7854 + i * 1.5708, x = Math.cos(a) * 82, z = Math.sin(a) * 66; mats.push(barre([x, 0, z], [x * .97, 44, z * .97], .9)); for (let k = 0; k < 4; k++) projecteurs.push(new THREE.BoxGeometry(1.2, 1.5, 9).rotateY(-a).translate(x * .96, 40 + k * 2.1, z * .96)); }
    placer([[[anneau([[-26, 1], [-22, 4], [-22, 5], [-14, 10], [-14, 11.5], [-4, 20]], 74, 58)], '#8c98b0', { em: .45 }], [anneau([[-4, 20], [0, 21], [2, 0]], 74, 58), '#6f7684', { em: .12 }], [anneau([[-15, 26], [2, 23], [2.4, 21.6]], 74, 58), '#cfd8e6', { em: .5 }], [anneau([[2.6, 9], [2.6, 11]], 74, 58), '#38c8ff', { em: 2.2 }], [new THREE.CylinderGeometry(1, 1, .6, 48).scale(50, 1, 34).translate(0, .6, 0), '#3f9a3a', { em: 1.05 }], [[...[-36, 0, 36].map(x => new THREE.BoxGeometry(.7, .2, 44).translate(x, 1.05, 0)), ...[-22, 22].map(z => new THREE.BoxGeometry(72, .2, .7).translate(0, 1.05, z))], '#f4fff0', { em: 1.1 }], [mats, '#9aa3b0', { em: .2 }], [projecteurs, '#f2f7ff', { em: 5 }]], -120, 1010, .35);
    // ponts suspendus
    PONTS.forEach((u, n) => {
      const pil = [], cab = [], lam = [], tab = [new THREE.BoxGeometry(12, 1.6, 250).translate(0, 9, 0)], H = 44, Z = 62;
      for (const s of [1, -1]) { for (const x of [-6, 6]) pil.push(barre([x * 1.25, 0, s * Z], [x, H, s * Z], 1.2, 6)); for (const y of [16, 30, 43]) pil.push(new THREE.BoxGeometry(12, 1.8, 1.6).translate(0, y, s * Z)); for (const z of [95, 115]) pil.push(new THREE.BoxGeometry(9, 9, 2.4).translate(0, 4.4, s * z)); }
      const y = z => { const a = Math.abs(z); return a < Z ? 13 + (H - 13) * (a / Z) ** 2 : mix(H, 9.6, (a - Z) / 60); };
      for (const x of [-6.2, 6.2]) for (let z = -122; z < 122; z += 6.1) { cab.push(barre([x, y(z), z], [x, y(z + 6.1), z + 6.1], .32, 4)); if (y(z) > 12) cab.push(barre([x, 9.6, z], [x, y(z), z], .12, 3)); lam.push(new THREE.BoxGeometry(.7, .7, .9).translate(x, y(z) + .3, z)); }
      placer([[pil, n ? '#c9d4e4' : '#d8503a', { em: .75 }], [cab, '#c4d2e6', { em: .4 }], [lam, n ? '#9fe6ff' : '#ffd79a', { em: 3.4 }], [tab, '#565b66', { em: .25 }], [[-6.1, 6.1].map(x => new THREE.BoxGeometry(.3, .35, 250).translate(x, 10.1, 0)), '#ffb45c', { em: 1.6 }]], u, riviere(u));
    });
    const m = ctx.add(colorier(L), matiere('monuments', () => shader(tx, {
      side: THREE.DoubleSide, vertexShader: 'attribute vec4 aux;attribute vec3 color;varying vec3 vW,vN,vC;varying float vE;void main(){vW=position;vN=normal;vC=color;vE=aux.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vW,vN,vC;varying float vE;void main(){vec3 n=normalize(vN);gl_FragColor=vec4(brume(vC*(vE+vec3(.42,.50,.72)*max(0.,dot(n,normalize(vec3(-.74,.42,-.18))))+.05),vW,1.1),1.);${FIN}}`,
    })), { noRecv: 1 }); m.frustumCulled = false;
  }

  /* ---------- mer de brume : volume parcouru par le rayon de la caméra ---------- */
  function merDeBrume(ctx, tx) {
    const { add, ground, detail } = ctx, { x: cx, y: y1 } = tx.vallee.value, HAUTEUR = -62, N = 128, ux = -1100, vy = -560, LU = 2200, LV = 1160, A = new Uint8Array(N * N * 4);
    // carte d'altitude du terrain : la brume s'arrête en douceur contre les pentes
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) A[(j * N + i) * 4] = borne((ground(cx + ux + LU * (i + .5) / N, y1 + vy + LV * (j + .5) / N) + 140) * 1.6, 0, 255);
    if (tx.sol.value) tx.sol.value.dispose(); const c = tx.sol.value = new THREE.DataTexture(A, N, N, THREE.RGBAFormat); c.magFilter = c.minFilter = THREE.LinearFilter; c.needsUpdate = true; tx.boite.value.set(ux, vy, 1 / LU, 1 / LV);
    const m = add(new THREE.PlaneGeometry(5200, 3600, 1, 1).rotateX(-Math.PI / 2).translate(cx, HAUTEUR, -(y1 + 1100)), matiere('merBrume', () => shader(tx, {
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 vW;uniform sampler2D uSol;uniform vec4 uBoite;${VILLE}
        void main(){vec3 d=vW-cameraPosition;float dist=length(d);d/=dist;if(d.y>-.004)discard;
          float L=min(${(HAUTEUR - FOND).toFixed(1)}/-d.y,760.),pas=L/9.,o=0.,T=1.;vec3 S=vec3(0.);
          float g=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          for(int i=0;i<9;i++){vec3 P=vW+d*pas*(float(i)+g);vec2 p=val(P);float h=(P.y+${(-FOND).toFixed(1)})/${(HAUTEUR - FOND).toFixed(1)};
            vec4 a=texture2D(uBruit,p*.00105+vec2(uT*.0007,0.)),b=texture2D(uBruit,p*.0047+vec2(-uT*.0016,h*.13)),c=texture2D(uBruit,p*.017+vec2(uT*.003,h*.31));
            vec2 q=(p-uBoite.xy)*uBoite.zw;float sol=q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.?texture2D(uSol,q).r*159.4-140.:-140.;
            float D=dens(p),bord=length((p-vec2(0.,860.))/vec2(1.12,1.)),plaf=.30+.70*smoothstep(.30,.75,b.r*.7+a.a*.4);
            float n=smoothstep(.40,.72,a.r*.62+b.r*.34+c.a*.12+.10*exp(-abs(terre(p))*.01)-D*.26)*smoothstep(plaf,plaf*.35,h)*smoothstep(0.,14.,P.y-sol)*smoothstep(1750.,1250.,bord);
            float k=1.-exp(-n*pas*.0125);vec3 l=mix(vec3(.030,.050,.095),vec3(.115,.165,.260),h*(.55+.6*c.r))+vec3(.34,.17,.075)*D*(1.-h)*.9;S+=T*k*l;T*=1.-k;}
          vec3 c=S/max(.001,1.-T);gl_FragColor=vec4(brume(c,vW+d*L*.3,1.2),(1.-T)*.93);${FIN}}`,
    })), { noRecv: 1 }); m.frustumCulled = false; m.renderOrder = 1.5; detail(m);
  }

  /* ---------- forêt lointaine sur les versants ---------- */
  function foret(ctx, tx) {
    const { T, r, ground, clear, detail, grp } = ctx, [x0, y0, x1, y1] = T.box, L = [];
    for (let k = 0; k < 15000 && L.length < 4300; k++) { const x = x0 - 560 + r() * (x1 - x0 + 1120), y = y0 - 620 + r() * (y1 - y0 + 860); if (bruit(x / 70, y / 70) + r() * .5 < .5) continue; const z = ground(x, y); if (z < FOND + 4 || Math.abs(ground(x + 4, y) - z) + Math.abs(ground(x, y + 4) - z) > 7 || !clear(x, y, 88)) continue; L.push([x, z - .6, y, .8 + r() * .8, .7 + r() * .9]); }
    const p = [], n = [], cone = (R, y, h, f) => { for (let i = 0; i < f; i++) { const a = i / f * 6.283, b = (i + 1) / f * 6.283, s = R / h; p.push(Math.cos(b) * R, y, Math.sin(b) * R, Math.cos(a) * R, y, Math.sin(a) * R, 0, y + h, 0); n.push(Math.cos(b), s, Math.sin(b), Math.cos(a), s, Math.sin(a), Math.cos((a + b) / 2), s, Math.sin((a + b) / 2)); } };
    cone(2.6, 1, 5, 7); cone(2, 4, 4.4, 6); cone(1.3, 7, 4.4, 5);
    const q = new THREE.InstancedMesh(geometrie({ position: [new Float32Array(p), 3], normal: [new Float32Array(n), 3] }), matiere('foret', () => shader(tx, {
      side: THREE.DoubleSide, vertexShader: `varying vec3 vW,vN;varying float vH;void main(){${MONDE}vW=w.xyz;vN=normal;vH=position.y/11.;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec3 vW,vN;varying float vH;void main(){vec3 n=normalize(vN);float b=texture2D(uBruit,vW.xz*.02).r,f=texture2D(uBruit,vW.xy*.23).b;vec3 c=mix(vec3(.013,.030,.018),vec3(.032,.040,.018),b)*(.35+.9*vH)*(.6+.8*f);
        c*=vec3(.5,.62,.9)*max(0.,dot(n,normalize(vec3(-.6,.7,-.4))))*1.5+vec3(.30,.38,.55);gl_FragColor=vec4(brume(c,vW,.55),1.);${FIN}}`,
    })), Math.max(1, L.length));
    L.forEach(([x, z, y, s, h], i) => q.instanceMatrix.array.set([s, 0, 0, 0, 0, s * h * 1.2, 0, 0, 0, 0, s, 0, x, z, -y, 1], i * 16)); q.count = L.length; q.frustumCulled = false; grp.add(q); detail(q);
  }

  /* ---------- pagode à cinq étages et téléphérique ---------- */
  function toit(r0, r1, y, h, leve) { // quatre pans courbes, coins relevés, tuiles en relief, dessous fermé
    const p = [], nu = 44, nt = 6, S = (t, u, d) => { const R = mix(r0, r1, t), a = Math.abs(u); return [R, y + h * t ** 1.55 + leve * a ** 4 * (1 - t) ** 2 + (d ? -.22 - .1 * t : .05 * Math.abs(Math.sin(u * 34.56)) * (1 - t * .5)), R * u]; };
    const quad = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let j = 0; j < nt; j++) for (let i = 0; i < nu; i++) { const u = i / nu * 2 - 1, v = (i + 1) / nu * 2 - 1, a = j / nt, b = (j + 1) / nt; quad(S(a, v, 0), S(a, u, 0), S(b, u, 0), S(b, v, 0)); if (i % 4 === 0) { const w = Math.min(1, (i + 4) / nu * 2 - 1); quad(S(a, u, 1), S(a, w, 1), S(b, w, 1), S(b, u, 1)); } if (!j) quad(S(0, u, 0), S(0, v, 0), S(0, v, 1), S(0, u, 1)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return [0, 1, 2, 3].map(k => g.clone().rotateY(k * Math.PI / 2));
  }
  function pagode(ctx, tx) {
    const { S, ground, add, tick, grp } = ctx, e = S.eperon; if (!e) return; const { x: cx, y: y1 } = tx.vallee.value, B = (l, h, w, x, y, z) => new THREE.BoxGeometry(l, h, w).translate(x, y + h / 2, z), quatre = f => [0, 1, 2, 3].flatMap(k => [].concat(f()).map(g => g.rotateY(k * Math.PI / 2)));
    const pierre = [B(17, 3.4, 17, 0, -2.6, 0), B(14.4, .8, 14.4, 0, .8, 0)], rouge = [], mur = [], papier = [], tuile = [], or = [], lampes = [], bois = [];
    for (let k = 0; k < 5; k++) { pierre.push(...quatre(() => B(1, .3, 4.2, 9.6 - k * .5, -.2 + k * .3 - .3, 0)).slice(0, 1)); }
    let y = 1.6;
    for (let k = 0; k < 5; k++) {
      const a = 4.7 - k * .5, h = 3.3 - k * .18, d = a + 3.1 - k * .12;
      mur.push(B(a * 2 - .5, h, a * 2 - .5, 0, y, 0)); bois.push(B(a * 2 + 1.5, .28, a * 2 + 1.5, 0, y - .1, 0));
      rouge.push(...quatre(() => [-1, -.36, .36].map(t => B(.36, h, .36, a - .1, y, t * (a - .1)))), ...quatre(() => [.55, .95].map(t => B(.09, .09, a * 2 + 1.4, a + .66, y + t, 0))), ...quatre(() => Array.from({ length: 9 }, (_, i) => B(.08, .8, .08, a + .66, y + .15, (i / 8 * 2 - 1) * (a + .62)))));
      papier.push(...quatre(() => [-.68, 0, .68].map(t => B(.08, h * .52, a * .46, a - .22, y + h * .2, t * a))));
      bois.push(...quatre(() => [-.68, 0, .68].flatMap(t => [-.14, 0, .14].map(s => B(.12, h * .54, .06, a - .18, y + h * .19, (t + s) * a)))), ...quatre(() => Array.from({ length: 7 }, (_, i) => B(.9, .3, .26, a + .3, y + h - .35, (i / 6 * 2 - 1) * a * .92))));
      tuile.push(...toit(d, k < 4 ? a - .5 : .25, y + h + .1, k < 4 ? 1.7 : 2.7, .85)); or.push(...quatre(() => new THREE.SphereGeometry(.2, 8, 6).translate(d - .05, y + h + .95, d - .05)));
      lampes.push(...quatre(() => new THREE.SphereGeometry(.34, 10, 8).scale(1, 1.35, 1).translate(d - .75, y + h - .3, d - .75)), ...quatre(() => B(.12, .1, a * 1.7, a + .15, y + h - .16, 0)));
      y += h + 1.55;
    }
    or.push(new THREE.CylinderGeometry(.07, .14, 7, 8).translate(0, y + 3.8, 0), ...Array.from({ length: 8 }, (_, i) => new THREE.TorusGeometry(.52 - i * .035, .08, 6, 16).rotateX(Math.PI / 2).translate(0, y + 2 + i * .48, 0)), new THREE.SphereGeometry(.26, 10, 8).translate(0, y + 7.4, 0));
    // lanternes de pierre autour du parvis
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + .39, x = Math.cos(a) * 12.4, z = Math.sin(a) * 12.4, q = ground(e.x + x, e.y - z) - e.z; pierre.push(B(.9, .4, .9, x, q - .2, z), B(.34, 1.2, .34, x, q, z), B(.9, .16, .9, x, q + 1.2, z), new THREE.ConeGeometry(.85, .6, 4).rotateY(.785).translate(x, q + 2.2, z)); lampes.push(B(.56, .56, .56, x, q + 1.36, z)); }
    const mat = Decor.matter({ fog: true }), g = colorier([[pierre, '#77797c', { em: .05 }], [mur, '#e9dcc0', { em: .34 }], [rouge, '#c8341c', { em: .5, rough: .5 }], [bois, '#5a2c18', { em: .22 }], [papier, '#ffb45a', { em: 1.45 }], [tuile, '#39434c', { em: .07, rough: .45 }], [or, '#e8b445', { em: .45, metal: .8, rough: .3 }], [lampes, '#ffb050', { em: 2.6 }]]);
    const m = add(g, mat); m.position.set(e.x, e.z + .2, -e.y); m.rotation.y = .5;
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + bruit(k * 3.7, 5), d = 16.5 + bruit(k * 5.1, 8) * 15, x = e.x + Math.cos(a) * d, y = e.y + Math.sin(a) * d; if (ctx.clear(x, y, ctx.HW + 6)) S.trees.push({ x, y, z: ground(x, y) - .1, kind: k % 3 ? (k % 3 === 1 ? 'erable' : 'pin') : 'buisson', s: .8 + bruit(k, 3) * .5 }); }
    // téléphérique : du flanc de l'éperon jusqu'à la plaine
    const du = borne((cx - e.x) * .5, -120, 120) - 60, A = new THREE.Vector3(e.x - 15, 0, -(e.y + 13)), F = new THREE.Vector3(e.x + du, FOND, -(y1 + 330)), sol = (x, z) => Math.max(FOND, ground(x, -z)); A.y = sol(A.x, A.z);
    const lat = new THREE.Vector3(F.z - A.z, 0, A.x - F.x).normalize().multiplyScalar(-2.6), pts = [A.clone().setY(A.y + 7)], beton = [], metal = [], cable = [], lum = [], h = Math.atan2(-(F.z - A.z), F.x - A.x), loc = (g, x, y, z) => g.rotateY(h).translate(x, y, z);
    for (const t of [.22, .5, .78]) { const x = mix(A.x, F.x, t), z = mix(A.z, F.z, t), s = sol(x, z), H = Math.max(18, mix(A.y, F.y, t) + 9 - s); pts.push(new THREE.Vector3(x, s + H, z)); metal.push(...[[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].map(([a, b]) => barre([x + a * 1.5, s - 2, z + b * 1.5], [x + a * .5, s + H, z + b * .5], .16)), ...Array.from({ length: 8 }, (_, i) => barre([x - 2.4 + i * .2, s + H * i / 8, z - 2 + i * .15], [x + 2.2 - i * .2, s + H * (i + 1) / 8, z + 2 - i * .15], .09, 4)), barre([x + lat.x * 1.3, s + H, z + lat.z * 1.3], [x - lat.x * 1.3, s + H, z - lat.z * 1.3], .22)); lum.push(new THREE.SphereGeometry(.4, 8, 6).translate(x, s + H + .6, z)); }
    pts.push(F.clone().setY(FOND + 8));
    const voie = t => { const k = Math.min(3, t * 4 | 0), f = t * 4 - k, p = pts[k].clone().lerp(pts[k + 1], f); p.y -= Math.sin(f * Math.PI) * p.distanceTo(pts[k]) * .035 + Math.sin(f * Math.PI) * 1.5; return p; };
    // sur les longs circuits la ligne peut croiser une route trop bas : on y renonce (le col a déjà un autre téléphérique)
    for (let i = 0; i <= 96; i++) { const p = voie(i / 96.01); for (let k = 0; k < ctx.T.N; k += 4) if (p.y - 4.6 < ctx.T.Z[k] + 8 && Math.hypot(ctx.T.X[k] - p.x, ctx.T.Y[k] + p.z) < ctx.HW + 8) return; }
    for (const s of [1, -1]) for (let i = 0; i < 48; i++) { const a = voie(i / 48).addScaledVector(lat, s), b = voie((i + 1) / 48.001).addScaledVector(lat, s); cable.push(barre(a.toArray(), b.toArray(), .09, 4)); }
    for (const [p, s] of [[A, 1], [F, -1]]) { beton.push(loc(B(9, 4, 10, 0, -1.5, 0), p.x, p.y, p.z)); metal.push(loc(B(9.6, .5, 10.8, 0, 9.8, 0), p.x, p.y, p.z), ...[[-4, -4.6], [4, -4.6], [-4, 4.6], [4, 4.6]].map(([a, b]) => loc(B(.4, 8, .4, a, 2, b), p.x, p.y, p.z))); lum.push(loc(B(8, .2, .5, 0, 9.5, 2.5), p.x, p.y, p.z), loc(B(8, .2, .5, 0, 9.5, -2.5), p.x, p.y, p.z), loc(B(.2, 2.6, 8.4, -s * 4.2, 3.4, 0), p.x, p.y, p.z)); }
    add(colorier([[beton, '#8a8d90', { em: .1 }], [metal, '#8fa0b0', { em: .16, metal: .3, rough: .5 }], [cable, '#a8b4c2', { em: .25 }], [lum, '#ffd38a', { em: 2.6 }]]), mat).frustumCulled = false;
    const cab = new THREE.InstancedMesh(Decor.tint([[Cars.round(3.6, .9, 2.2, 0, -3.4, 0, .15), '#d8402a', { em: .35, rough: .4 }], [Cars.round(3.5, 1.1, 2.1, 0, -2.45, 0, .1), '#ffe0a0', { em: 1.7 }], [[Cars.round(3.6, .3, 2.2, 0, -1.8, 0, .1), ...[-1.72, -.6, .6, 1.72].flatMap(x => [1.06, -1.06].map(z => new THREE.BoxGeometry(.12, 1.2, .1).translate(x, -2.45, z)))], '#e8ecef', { em: .2 }], [[barre([0, -1.7, 0], [0, 0, 0], .08), new THREE.BoxGeometry(1.4, .16, .2)], '#59626c', { em: .1 }]], .6), mat, 6), M = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h, 0)), un = new THREE.Vector3(1, 1, 1), blanc = new THREE.Color(1, 1, 1);
    for (let i = 0; i < 6; i++) cab.setColorAt(i, blanc); cab.frustumCulled = false; grp.add(cab);
    tick(t => { for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, f = (t * .011 + i / 6) % 1; cab.setMatrixAt(i, M.compose(voie(s > 0 ? f : 1 - f).addScaledVector(lat, s), q, un)); } cab.instanceMatrix.needsUpdate = true; });
  }

  Decor.part('touge', 'horizon', 30, function* (ctx) {
    const { T } = ctx, tx = outils(ctx), [x0, , x1, y1] = T.box; tx.vallee.value.set((x0 + x1) / 2, y1, 0, 0);
    ciel(ctx, tx); if (Decor.souffle()) yield; montagnes(ctx, tx); if (Decor.souffle()) yield; plaine(ctx, tx);
    const { rues } = ville(ctx, tx); if (Decor.souffle()) yield; circulation(ctx, tx, rues); if (Decor.souffle()) yield; monuments(ctx, tx);
    if (Decor.souffle()) yield; merDeBrume(ctx, tx); foret(ctx, tx); if (Decor.souffle()) yield; pagode(ctx, tx);
  });
})();
