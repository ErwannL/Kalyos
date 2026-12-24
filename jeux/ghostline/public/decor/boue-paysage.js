/* Forêt boueuse : relief, chemin de terre, torrent, lac, falaises moussues, montagnes et ciel d'après l'orage.
   Repère du décor : (x, y) au sol, altitude z ; dans three : (x, z, -y).

   POUR LES AUTRES MORCEAUX
   - Boue.matiere({ eclat, grain, pierre, clair }) : terre détrempée, texturée par la position dans le monde. Marche sur toute
     géométrie qui a position et normal (instances comprises, pas besoin d'uv). eclat 0 (sec) à 1 (luisant), grain = échelle
     (1 par défaut), pierre 0..1 = part de cailloux, clair = multiplie la couleur. À utiliser pour les tremplins, bosses et bourbiers.
   - Boue.GLSL (texte) et Boue.uniformes() : à inclure dans un shader ; donne ciel(vec3 dir) (ciel et lisière reflétés par l'eau),
     brumeB(vec3 c, float distance), terreB(vec2 xz, ...) et les textures uBr (bruit), uTe (terre), uRo (roche), uFe (litière).
   - Le chemin ne dessine ni ornière ni flaque dans T.zones : il y descend de 12 cm (Boue.ZONE) sous T.Z, sur la largeur de la zone.
     Il est presque plat sous T.sauts.
   - ctx.S.boue (posé par le morceau 'terrain') : plan, genre(s, cote) 1 montée, 0 plat, -1 descente ; ouvert(s) 0 forêt à 1 clairière ;
     falaise(s, cote) hauteur de la falaise au bord (m) ; ponts [{ s, demi, z }] (le chemin y est un pont de bois) ; places [{ nom, s, c, x, y, z, r, h }] sols aplanis des lieux ; lac { x, y, r, z } ou
     null ; torrents [{ P: [[x, y, z]] }] ; dEau(x, y) distance au torrent (24 au plus) ; carriere vrai pour la carrière ;
     relief(i, off) hauteur du chemin au-dessus de T.Z (m) ; dist(x, y) distance approchée à l'axe. */
const Boue = (() => {
  'use strict';
  const ZONE = -.12;
  const borne = (v, a, b) => v < a ? a : v > b ? b : v;
  const doux = (a, b, v) => { const t = borne((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t, gauss = v => Math.exp(-v * v);
  const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // bien plus rapide que Math.hypot

  /* Même résultat que Decor.tint (kit.js) et Cars.merge, au bit près, sans tableaux intermédiaires : 4 à 8 fois plus rapide. */
  function tint(liste, crease = .55) {
    const L = []; let n = 0;
    for (const [geo, coul, o = {}] of liste) { const G = Array.isArray(geo) ? geo : [geo]; let m = 0; for (const g of G) m += g.index ? g.index.count : g.attributes.position.count; L.push([G, m, coul, o]); n += m; }
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), A = new Float32Array(n * 4), I = new Float32Array(n * 4), W = new Float32Array(n), c = new THREE.Color(); let b = 0;
    for (const [G, m, coul, o] of L) {
      let e = b * 3; for (const g of G) { const a = g.attributes.position.array; if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) { const k = ix[i] * 3; P[e++] = a[k]; P[e++] = a[k + 1]; P[e++] = a[k + 2]; } } else { P.set(a, e); e += a.length; } }
      lisser(P, N, b, m, o.crease ?? crease); c.set(coul).convertSRGBToLinear(); const em = o.em || 0, te = o.tint || 0, ru = o.rough ?? .8, me = o.metal || 0, w = o.wind || 0;
      for (let i = b; i < b + m; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; A[i * 4] = em; A[i * 4 + 1] = te; A[i * 4 + 2] = ru; A[i * 4 + 3] = me; W[i] = w; if (o.lim) I.set(o.lim, i * 4); } b += m;
    }
    return geometrie({ position: [P, 3], normal: [N, 3], color: [C, 3], aux: [A, 4], lim: [I, 4], wind: [W, 1] });
  }
  // Cylindre plein de a (rayon r0) vers b (rayon r1), n pans : positions seules, tint() calcule les normales. Mêmes sommets que CylinderGeometry
  const VA = new THREE.Vector3(), VB = new THREE.Vector3(), VQ = new THREE.Quaternion(), VM = new THREE.Matrix4(), HAUTV = new THREE.Vector3(0, 1, 0), anneaux = {};
  function cylindre(a, b, r0, r1, n) {
    const R = anneaux[n] || (anneaux[n] = Float64Array.from({ length: (n + 1) * 2 }, (_, i) => (i & 1 ? Math.cos : Math.sin)((i >> 1) / n * Math.PI * 2))), D = VA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = D.length(), m = VM.makeRotationFromQuaternion(VQ.setFromUnitVectors(HAUTV, D.divideScalar(l || 1))).elements, P = new Float32Array(n * 36); let o = 0;
    const ax = a[0], ay = a[1], az = a[2], bx = ax + m[4] * l, by = ay + m[5] * l, bz = az + m[6] * l;
    const met = (h, i) => { const r = h ? r1 : r0, s = R[i * 2] * r, c = R[i * 2 + 1] * r; P[o++] = (h ? bx : ax) + m[0] * s + m[8] * c; P[o++] = (h ? by : ay) + m[1] * s + m[9] * c; P[o++] = (h ? bz : az) + m[2] * s + m[10] * c; };
    for (let i = 0; i < n; i++) { met(1, i); met(0, i); met(1, i + 1); met(0, i); met(0, i + 1); met(1, i + 1); met(1, i); met(1, i + 1); P[o++] = bx; P[o++] = by; P[o++] = bz; met(0, i + 1); met(0, i); P[o++] = ax; P[o++] = ay; P[o++] = az; }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(P, 3));
  }
  // Normales lissées des m sommets à partir de b (triangles sans index), sauf sur les arêtes vives
  function lisser(P, N, b, m, crease) {
    const nt = m / 3 | 0, F = new Float64Array(m), U = new Float64Array(m), id = new Int32Array(m), K = new Int32Array(m * 3), o = b * 3; let t2 = 64; while (t2 < m * 2) t2 *= 2; const table = new Int32Array(t2).fill(-1), nb = new Int32Array(m + 1); let u = 0;
    for (let i = 0; i < m; i++) {
      const x = Math.round(P[o + i * 3] * 500) | 0, y = Math.round(P[o + i * 3 + 1] * 500) | 0, z = Math.round(P[o + i * 3 + 2] * 500) | 0; let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h = (h ^ h >>> 13) & t2 - 1; let e;
      while ((e = table[h]) >= 0 && (K[e * 3] !== x || K[e * 3 + 1] !== y || K[e * 3 + 2] !== z)) h = h + 1 & t2 - 1; if (e < 0) { e = table[h] = u++; K[e * 3] = x; K[e * 3 + 1] = y; K[e * 3 + 2] = z; } id[i] = e; nb[e + 1]++;
    }
    for (let i = 0; i < u; i++) nb[i + 1] += nb[i]; const ou = nb.slice(0, u), T = new Int32Array(m); for (let i = 0; i < nt * 3; i++) T[ou[id[i]]++] = (i / 3 | 0) * 3; // triangles qui touchent chaque point, dans l'ordre
    for (let k = 0; k < nt * 3; k += 3) {
      const i = o + k * 3, ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3] - ax, by = P[i + 4] - ay, bz = P[i + 5] - az, cx = P[i + 6] - ax, cy = P[i + 7] - ay, cz = P[i + 8] - az, x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx, l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      F[k] = x; F[k + 1] = y; F[k + 2] = z; U[k] = x * l; U[k + 1] = y * l; U[k + 2] = z * l;
    }
    for (let i = 0; i < nt * 3; i++) {
      const t = (i / 3 | 0) * 3, ux = U[t], uy = U[t + 1], uz = U[t + 2], e = id[i]; let x = 0, y = 0, z = 0; for (let q = nb[e]; q < nb[e + 1]; q++) { const v = T[q]; if (U[v] * ux + U[v + 1] * uy + U[v + 2] * uz > crease) { x += F[v]; y += F[v + 1]; z += F[v + 2]; } }
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1), j = o + i * 3; N[j] = x * l; N[j + 1] = y * l; N[j + 2] = z * l;
    }
  }

  /* ---------- bruit : table fixe, donc même paysage à chaque partie ---------- */
  const TAB = new Float32Array(65536);
  { const h = Sim.rng(6021); for (let i = 0; i < 65536; i++) TAB[i] = h(); }
  function bruit(x, y) {
    const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g);
    const a = (j & 255) << 8, b = (j + 1 & 255) << 8, c = i & 255, d = i + 1 & 255;
    return (TAB[a | c] * (1 - f) + TAB[a | d] * f) * (1 - g) + (TAB[b | c] * (1 - f) + TAB[b | d] * f) * g;
  }
  const fbm = (x, y, n) => {
    let v = 0, a = .5, s = 0;
    for (let k = 0; k < n; k++) { v += a * bruit(x, y); s += a; a *= .5; const t = x * 1.62 + y * 1.18 + 7.3; y = y * 1.62 - x * 1.18 + 3.1; x = t; }
    return v / s;
  };

  /* ================================ TEXTURES ================================ */
  let tx = null;
  function carte(d, n) {
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  }
  // Hauteur -> pente (r, g), hauteur (b), ton (a)
  function empreinte(H, ton, n, force) {
    const D = new Uint8Array(n * n * 4), m = n - 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = H[j * n + (i + 1 & m)] - H[j * n + (i - 1 & m)], y = H[(j + 1 & m) * n + i] - H[(j - 1 & m) * n + i];
      D[k * 4] = borne(128 - x * force, 0, 255); D[k * 4 + 1] = borne(128 - y * force, 0, 255); D[k * 4 + 2] = borne(H[k], 0, 1) * 255; D[k * 4 + 3] = borne(ton[k], 0, 1) * 255;
    }
    return carte(D, n);
  }
  // Tampons ovales qui se recouvrent : cailloux ou feuilles mortes
  function tampons(H, ton, n, nb, q, R0, R1, etroit, h0, h1, bombe) {
    const m = n - 1;
    for (let e = 0; e < nb; e++) {
      const R = R0 + q() * q() * (R1 - R0), cx = q() * n, cy = q() * n, a = q() * 3.1416, c = Math.cos(a), s = Math.sin(a), l = etroit * (.75 + q() * .5), top = h0 + q() * (h1 - h0), t = q(), K = Math.ceil(R);
      for (let y = -K; y <= K; y++) for (let x = -K; x <= K; x++) {
        const u = (x * c + y * s) / R, v = (y * c - x * s) / (R * l), d = u * u + v * v; if (d > 1) continue;
        const k = (Math.floor(cy + y) & m) * n + (Math.floor(cx + x) & m), z = top + bombe * (Math.sqrt(1 - d) - .6) - (bombe < .12 ? .06 * Math.abs(v) : 0); if (z > H[k]) { H[k] = z; ton[k] = t; }
      }
    }
  }
  function outils() {
    if (tx) return tx;
    const N = 256, A = new Uint8Array(N * N * 4), roche = new Float32Array(N * N), tonR = new Float32Array(N * N), terre = new Float32Array(N * N), tonT = new Float32Array(N * N), feu = new Float32Array(N * N), tonF = new Float32Array(N * N);
    const maille = (u, v, p, d) => { const x = u * p, y = v * p, i = x | 0, j = y | 0; let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g); const a = (j % p + d & 255) << 8, b = ((j + 1) % p + d & 255) << 8, c = i % p + d * 3 & 255, e = (i + 1) % p + d * 3 & 255; return mix(mix(TAB[a | c], TAB[a | e], f), mix(TAB[b | c], TAB[b | e], f), g); };
    const somme = (u, v, p, d, n, arete) => { let r = 0, a = .5, s = 0; for (let k = 0; k < n; k++) { let b = maille(u, v, p << k, d + k * 17); if (arete) { b = 1 - Math.abs(b * 2 - 1); b *= b; } r += b * a; s += a; a *= .52; } return r / s; };
    const etire = v => borne((v - .5) * 1.75 + .5, 0, 1) * 255;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N, k = j * N + i, c = somme(u, v, 5, 40, 4, true), g = somme(u, v, 4, 3, 5);
      A[k * 4] = etire(g); A[k * 4 + 1] = borne(c * 1.25, 0, 1) * 255; A[k * 4 + 2] = maille(u, v, 64, 9) * 150 + TAB[k] * 105; A[k * 4 + 3] = etire(somme(u, v, 6, 91, 4));
      roche[k] = c * .72 + somme(u, v, 24, 130, 2) * .28; tonR[k] = g;
      // boue : mottes molles, petites rigoles
      terre[k] = .18 + somme(u, v, 9, 61, 3) * .34 + maille(u, v, 80, 33) * .07; tonT[k] = .5; feu[k] = .1 + maille(u, v, 40, 21) * .1; tonF[k] = .3;
    }
    const q = Sim.rng(44); tampons(terre, tonT, N, 520, q, 1.6, 6.5, .72, .42, .62, .3); tampons(feu, tonF, N, 5200, q, 2.5, 7, .3, .2, .9, .08);
    return tx = { uBr: { value: carte(A, N) }, uRo: { value: empreinte(roche, tonR, N, 420) }, uTe: { value: empreinte(terre, tonT, N, 360) }, uFe: { value: empreinte(feu, tonF, N, 200) }, uT: Decor.time, uSol: { value: new THREE.Vector3(.5, .6, -.5) }, uBrC: { value: new THREE.Color(.6, .7, .7) }, uBrD: { value: new THREE.Vector2(60, 900) }, uHW: { value: 8 } };
  }
  const uniformes = () => ({ ...outils(), uGout: Saison.uniformes().uGout, uNeigeB: Saison.u.neige, uAutB: Saison.u.automne, uPriB: Saison.u.printemps });

  /* ================================ GLSL COMMUN ================================ */
  const GLSL = Saison.GLSL_GOUT + `uniform sampler2D uBr,uTe,uRo,uFe;uniform float uT,uHW,uNeigeB,uAutB,uPriB;uniform vec3 uSol,uBrC;uniform vec2 uBrD;
    vec3 brumeB(vec3 c,float d){return mix(c,uBrC,smoothstep(uBrD.x,uBrD.y,d));}
    // Ciel d'après l'orage : nuages sombres qui se déchirent du côté du soleil
    vec3 ciel(vec3 d){float h=max(d.y,0.),m=max(0.,dot(d,uSol)),ouv=smoothstep(-.15,.85,dot(normalize(d.xz+1e-4),normalize(uSol.xz)));
      vec3 c=mix(vec3(.78,.80,.75),vec3(.34,.50,.66),smoothstep(0.,.34,h));c=mix(c,vec3(.12,.27,.50),smoothstep(.25,.95,h));
      vec2 p=d.xz/(h+.14);float t=uT*.004;vec4 a=texture2D(uBr,p*.052+vec2(t,.13)),b=texture2D(uBr,p*.17+vec2(t*1.7,.4)),e=texture2D(uBr,p*.52-vec2(t*2.,.2));
      float n=a.r*.56+b.a*.29+e.r*.15,ep=smoothstep(.36,.66,n+.20-.27*ouv),dos=smoothstep(.40,.90,n+.14-.12*ouv),l=smoothstep(-.12,.16,n-texture2D(uBr,(p+normalize(uSol.xz)*.7)*.052+vec2(t,.13)).r*.56-b.a*.29-.075);
      vec3 cl=mix(vec3(.95,.93,.87),vec3(.23,.27,.32),dos);cl=mix(cl*.72,cl*1.12,l);cl+=vec3(1.3,1.02,.62)*pow(m,5.)*(1.-dos*.75)*.7;
      c+=vec3(1.1,.92,.62)*(pow(m,14.)*.45+pow(m,90.)*1.3);c=mix(c,cl,ep*smoothstep(.0,.10,h));
      c=mix(c,vec3(.80,.81,.76)+vec3(.30,.22,.08)*pow(m,4.),smoothstep(.13,.0,h)*.85);return gout(c);}
    // Ce que l'eau reflète : lisière sombre puis ciel
    vec3 reflet(vec3 r){r.y=abs(r.y);float az=atan(r.z,r.x),j=texture2D(uBr,vec2(az*1.7,.31)).r*.17+texture2D(uBr,vec2(az*9.,.7)).b*.10;float li=smoothstep(.02,-.03,r.y-.02-j);
      return mix(ciel(normalize(r+vec3(0.,.02,0.))),mix(vec3(.030,.045,.026),uBrC*.75,.22+.3*smoothstep(.16,.0,r.y)),li*.93);}
    vec2 pente2(vec4 t){return t.xy*2.-1.;}\n`;
  // Sol de la forêt : litière, mousse, herbe. he = part d'herbe voulue, mo = mousse, hu = humide. pen = pente fine (repère du monde), ru = rugosité
  const SOL = `
    vec3 solForet(vec2 P,float dCam,float he,float mo,float hu,out vec2 pen,out float ru){
      float pr=smoothstep(60.,8.,dCam);vec4 g=texture2D(uBr,P*.0047),m=texture2D(uBr,P*.037),f=texture2D(uBr,P*.21),fe=texture2D(uFe,P*.41),fe2=texture2D(uFe,P.yx*.173+.3);
      vec3 li=mix(vec3(.060,.036,.020),vec3(.215,.115,.050),fe.a)*(.45+.95*fe.b);li=mix(li,vec3(.17,.105,.055)*(.5+.8*fe2.b),.35+.3*g.r);
      li=mix(li,mix(vec3(.40,.17,.035),vec3(.55,.33,.06),fe.a)*(.45+.8*fe.b),uAutB*(.35+.4*m.r));
      vec3 te=mix(vec3(.060,.039,.025),vec3(.115,.076,.048),m.a)*(.6+.7*f.r);li=mix(li,te,smoothstep(.55,.8,m.a*.6+g.a*.45));
      float mk=smoothstep(.60-mo*.45,.80-mo*.45,m.r*.55+f.a*.25+g.a*.2);vec3 mou=mix(vec3(.040,.066,.013),vec3(.135,.185,.030),f.r*.6+fe.b*.4)*(.6+.7*f.b);
      vec3 c=mix(li,mou,mk*.9);
      float hk=smoothstep(.72-he*.72,.95-he*.72,m.a*.42+f.r*.33+g.r*.25+.12);vec2 Pr=mat2(.83,.56,-.56,.83)*P;vec4 br=mix(texture2D(uBr,Pr*.57),texture2D(uBr,P.yx*.31+g.rg*.2),.45);
      vec3 hb=mix(vec3(.030,.050,.014),vec3(.105,.142,.040),br.r*.55+br.b*.45)*(.75+.5*m.r);hb=mix(hb,hb*vec3(1.5,1.18,.8),smoothstep(.5,.8,g.a)*.6);
      hb=mix(hb,vec3(.85,.80,.62)*(.5+.6*br.b),uPriB*step(.80,texture2D(uBr,P*.83).b)*smoothstep(.45,.7,g.r+m.a*.3)*.7);
      c=mix(c,hb,hk);c*=1.-.32*hu;pen=pente2(fe)*(1.-hk)*(1.-mk*.6)*.75*pr+pente2(texture2D(uTe,P*.13))*.35+(vec2(br.r+br.b*.6,br.a+br.g*.6)-.75)*hk*pr*1.1;ru=mix(.92,.62,hu);return c;}\n`;
  // Terre détrempée. hu 0..1 ; pi = cailloux
  const TERRE = `
    vec3 terreB(vec2 P,float dCam,float hu,float pi,out vec2 pen,out float ru){
      float pr=smoothstep(55.,7.,dCam);vec4 g=texture2D(uBr,P*.011),m=texture2D(uBr,P*.083),f=texture2D(uBr,P*.47),t=texture2D(uTe,P*.52),t2=texture2D(uTe,P.yx*.137+.4);
      t.b=mix(.40,t.b,.25+.75*pr);t2.b=mix(.40,t2.b,.4+.6*pr);float ca=smoothstep(.44,.52,t.b)*step(.004,abs(t.a-.5))*pi;
      vec3 c=mix(vec3(.072,.044,.026),vec3(.175,.112,.066),m.r*.5+g.r*.5);c=mix(c,vec3(.27,.19,.122),smoothstep(.55,.9,m.a+.25*(t2.b-.4))*.6*(1.-hu*.7));
      c*=(.62+.62*t2.b+.3*f.r)*(.72+.6*t.b);c=mix(c,mix(vec3(.085,.074,.062),vec3(.23,.205,.175),t.a)*(.45+.75*t.b),ca*.7*step(.35,fract(t.a*7.3)));
      c*=mix(1.12,.50,hu);pen=pente2(t)*(.55+.8*ca)*(.25+.75*pr)+pente2(t2)*.55+(vec2(m.r,m.a)-.5)*.35;ru=mix(.88,.34,hu)*(.85+.3*f.a)-.10*ca*hu;return c;}\n`;

  /* Matière partagée : terre détrempée posée par la position dans le monde */
  const gardees = {}, garder = (cle, f) => gardees[cle] || (gardees[cle] = f());
  const MONDE = `#include <worldpos_vertex>
      vec4 wq=vec4(transformed,1.);vNo=objectNormal;
      #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;vNo=mat3(instanceMatrix)*objectNormal;
      #endif
      vMo=(modelMatrix*wq).xyz;`;
  function matiere(o = {}) {
    const { eclat = .7, grain = 1, pierre = .6, clair = 1 } = o;
    return garder('terre' + [eclat, grain, pierre, clair], () => {
      const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .8, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, uniformes());
        s.vertexShader = 'varying vec3 vMo,vNo;\n' + s.vertexShader.replace('#include <worldpos_vertex>', MONDE);
        s.fragmentShader = 'varying vec3 vMo,vNo;\n' + GLSL + TERRE + s.fragmentShader
          .replace('#include <map_fragment>', `vec3 N0=normalize(vNo);float dC=length(vMo-cameraPosition),ru;vec2 pe;
            vec3 an=abs(N0);vec2 Q=an.y>.55?vMo.xz:an.x>an.z?vec2(vMo.z,vMo.y*1.3):vec2(vMo.x,vMo.y*1.3);
            diffuseColor.rgb=terreB(Q*${(1 / grain).toFixed(2)},dC,${eclat.toFixed(2)},${pierre.toFixed(2)},pe,ru)*${clair.toFixed(2)};`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=ru;')
          .replace('#include <normal_fragment_maps>', `vec3 dp=an.y>.55?vec3(pe.x,0.,pe.y):an.x>an.z?vec3(0.,pe.y,pe.x):vec3(pe.x,pe.y,0.);normal=normalize((viewMatrix*vec4(normalize(N0+dp*.75),0.)).xyz);`);
      };
      m.customProgramCacheKey = () => 'boue-terre' + [eclat, grain, pierre, clair]; return m;
    });
  }

  /* ================================ PLAN ================================ */
  // Ce que l'on trouve de chaque côté du chemin, mètre par mètre
  function faire_plan(T) {
    const N = T.N, HW = T.hw, car = T.id === 'carriere'; let g = 7; for (const c of T.id) g = g * 31 + c.charCodeAt(0) & 0xffff;
    const q = Sim.rng(g + 5), A = () => new Float32Array(N), G = A(), D = A(), O = A(), FG = A(), FD = A(), zones = [], fin = T.open ? T.fin - 30 : N - 80;
    const suite = car ? ['front', 'plat', 'falaise', 'gradins', 'front', 'gradins'] : ['sous-bois', 'versant', 'clairiere', 'falaise', 'sous-bois', 'creux', 'versant', 'falaise', 'clairiere', 'creux'];
    for (let j = 0; j < N; j++) O[j] = 1; // départ : grande clairière
    let i = 85, n = Math.floor(q() * 3);
    while (i < fin - 40) {
      const genre = suite[n++ % suite.length], l = { clairiere: 95, falaise: 120, creux: 90 }[genre] || 130, a = i, b = Math.min(fin, i + (l + q() * 90) * (N > 3500 ? 1.35 : 1) | 0); let km = 0;
      for (let j = a; j < b; j += 3) if (Math.abs(T.K[j]) > Math.abs(km)) km = T.K[j];
      const s = Math.abs(km) > .007 ? Math.sign(km) : q() < .5 ? 1 : -1, V = { 'sous-bois': [.3, .22, 0], versant: [.95, -.75, .1], clairiere: [.06, -.12, 1], falaise: [1, -.45, .25], creux: [.8, .75, .1], plat: [.1, -.2, .7], front: [1, .1, .5], gradins: [.95, -.7, .4] }[genre];
      const mur = genre === 'falaise' || genre === 'front' ? 8 + q() * 6 : 0;
      for (let j = a; j < b; j++) { (s > 0 ? G : D)[j] = V[0]; (s > 0 ? D : G)[j] = V[1]; O[j] = V[2]; if (mur) (s > 0 ? FG : FD)[j] = mur * doux(0, 26, Math.min(j - a - 4, b - j - 4)) * (.75 + .5 * bruit(j / 23, 4.5)); }
      zones.push({ genre, a, b, cote: s }); i = b;
    }
    const lisser = (F, w = 16) => { const o = A(), bas = T.open ? T.coupe + 1 - N : -1e9, haut = T.open ? T.coupe : 1e9; for (let i = 0; i < N; i++) { let v = 0, m = 0; const c = T.open && i > T.coupe ? i - N : i; for (let k = -w; k <= w; k += 2) { const j = borne(c + k, bas, haut); v += F[((j % N) + N) % N]; m++; } o[i] = v / m; } return o; };
    return { G: lisser(lisser(G)), D: lisser(lisser(D)), O: lisser(lisser(O)), FG: lisser(FG, 6), FD: lisser(FD, 6), zones, graine: g, carriere: car, HW };
  }

  /* Ornières : deux passages qui serpentent, plus ou moins creusés */
  function faire_ornieres(T, plan, ponts) {
    const N = T.N, HW = T.hw, A = () => new Float32Array(N), c1 = A(), c2 = A(), a1 = A(), a2 = A(), plat = A(), her = A(), per = n => T.open ? n : n, ph = plan.graine % 50;
    // bruit en s, raccordé au bouclage
    const br = (i, L, y) => { const n = Math.max(2, Math.round(N / L)), x = i / N * n, k = Math.floor(x); let f = x - k; f *= f * (3 - 2 * f); const t = j => TAB[((y * 131 + ph) & 255) << 8 | (j % n) & 255]; return t(k) * (1 - f) + t(k + 1) * f; };
    for (let i = 0; i < N; i++) {
      const v = T.voie ? T.voie[i] : 0; c1[i] = borne(v * .8 + (br(i, 70, 1) - .5) * HW * .95, -HW + 2.2, HW - 2.2); let b = (br(i, 95, 2) - .5) * HW * 1.7; if (Math.abs(b - c1[i]) < 2.6) b = c1[i] + (b > c1[i] ? 2.6 : -2.6); c2[i] = borne(b, -HW + 1.6, HW - 1.6);
      a1[i] = .55 + .75 * br(i, 13, 3); a2[i] = (.35 + .65 * doux(.35, .6, br(i, 60, 4))) * (.5 + .7 * br(i, 11, 5)); her[i] = doux(.38, .62, br(i, 48, 6)); plat[i] = 1;
    }
    const aplanir = (a, b, k) => { for (let i = Math.floor(a - 7); i <= b + 7; i++) { const j = ((i % N) + N) % N, e = Math.max(a - i, i - b, 0) / 7; plat[j] = Math.min(plat[j], mix(k, 1, doux(0, 1, e))); } };
    for (const j of T.sauts || []) aplanir(j.s - 1, j.s + j.len + (j.bosse ? 0 : 3), .12); for (const p of ponts) aplanir(p.s - p.demi, p.s + p.demi, 0); aplanir(-4, 4, .3); if (T.open) aplanir(T.fin - 4, T.fin + 4, .3);
    // zones de boue et gués : fond abaissé
    const zg = new Float32Array(N).fill(1e3), zd = new Float32Array(N).fill(-1e3), zf = A();
    for (const z of T.zones || []) for (let i = Math.floor(z.s) - 3; i <= z.s + z.len + 3; i++) { const j = ((i % N) + N) % N; zf[j] = doux(-3, .5, Math.min(i - z.s, z.s + z.len - i)); zg[j] = z.off - z.w; zd[j] = z.off + z.w; }
    const pont = A(); for (const p of ponts) for (let i = Math.floor(p.s - p.demi); i <= p.s + p.demi; i++) pont[((i % N) + N) % N] = 1;
    const o = { h: 0, orn: 0, herbe: 0, zone: 0 }, dur = plan.carriere ? .62 : 1;
    // Profil des bords, à partir du bord du chemin
    const BORD = [[-.9, 0], [-.2, .07], [.35, .15], [1.1, .1], [1.9, -.12], [2.6, -.24], [3.3, -.12], [4, -.05], [4.7, -.1], [5.1, -1]];
    const profil = e => { for (let k = 1; k < BORD.length; k++) if (e < BORD[k][0]) { const [a, y] = BORD[k - 1], [b, z] = BORD[k]; return mix(y, z, borne((e - a) / (b - a), 0, 1)); } return -1; };
    function relief(i, off) {
      const s = i, ao = Math.abs(off), e = ao - HW, p = plat[i], x = off * .55, bx = br(i, 5.5, 7 + ((off + 40) / 2.3 | 0)); let h = 0, orn = 0;
      if (e > .3) { o.h = pont[i] ? 0 : profil(e) + (bruit(s / 3.1, x + 60) - .5) * .12 * doux(.3, 1.4, e); o.orn = 0; o.herbe = doux(.2, 1.3, e); o.zone = 0; return o; }
      for (const [c, a] of [[c1[i], a1[i]], [c2[i], a2[i]]]) if (a > .02) {
        const d = off - c; for (const w of [-.84, .84]) { const u = d - w; if (u > 1.8 || u < -1.8) continue; const g = gauss(u / .27) * a; h -= .088 * g; h += .034 * a * (gauss((u - .5) / .2) + gauss((u + .5) / .2)); orn = Math.max(orn, g); }
        h += .05 * a * gauss(d / .42);
      }
      // creux larges où l'eau s'installe, petites bosses
      h -= .075 * doux(.62, .82, bx * .6 + bruit(s / 6.3, x) * .45); h += (bruit(s / 1.9 + 3, off / 1.4 + 9) - .5) * .07;
      const mil = Math.max(gauss((off - c1[i]) / .4) * a1[i], gauss(off - (c1[i] + c2[i]) / 2) * .8) * her[i];
      h *= p * dur; if (e > -.9) h = mix(h, .11, doux(-.9, .3, e) * p); o.orn = orn * p; o.herbe = Math.max(mil * (1 - orn) * p, doux(-1.1, .1, e + (bruit(s / 2.7, off + 7) - .5) * 1.1) * .8) * (pont[i] ? 0 : 1) * (plan.carriere ? .25 : 1); o.zone = 0;
      if (zf[i]) { const b = zf[i] * doux(-.5, .6, Math.min(off - zg[i], zd[i] - off)); if (b > 0) { h = mix(h, ZONE, b); o.orn *= 1 - b; o.herbe *= 1 - b; o.zone = b; } }
      o.h = h; return o;
    }
    return { relief, pont, plat, c1, c2, her, zf };
  }

  /* ================================ CHAMPS ================================ */
  function champs(ctx, plan) {
    const { T, HW } = ctx, N = T.N, [bx0, by0, bx1, by1] = T.box, M = 560, TUILE = 80, car = plan.carriere;
    const x0 = Math.floor((bx0 - M) / TUILE) * TUILE, y0 = Math.floor((by0 - M) / TUILE) * TUILE, nx = Math.ceil((bx1 + M - x0) / TUILE), ny = Math.ceil((by1 + M - y0) / TUILE), LX = nx * TUILE, LY = ny * TUILE;
    let zm = 0; for (let i = 0; i < N; i++) zm += T.Z[i]; zm /= N; const ox = plan.graine % 97 * 3.1, oy = plan.graine % 61 * 2.7;
    // grille large : altitude moyenne du chemin, distance, montée ou descente
    const g = Math.max(12, Math.sqrt(LX * LY / 30000)), gw = Math.ceil(LX / g) + 2, gh = Math.ceil(LY / g) + 2, base = new Float32Array(gw * gh), dist = new Float32Array(gw * gh), pot = new Float32Array(gw * gh), saut = N > 3000 ? 12 : 8;
    const ne = Math.ceil(N / saut), E = new Float64Array(ne * 7); for (let k = 0, e = 0; k < N; k += saut) { E[e++] = T.X[k]; E[e++] = T.Y[k]; E[e++] = T.TX[k]; E[e++] = T.TY[k]; E[e++] = T.Z[k]; E[e++] = plan.G[k]; E[e++] = plan.D[k]; }
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = x0 + i * g, y = y0 + j * g; let a = 0, b = 0, c = 0, m = 1e12;
      for (let k = 0; k < ne * 7; k += 7) { const dx = x - E[k], dy = y - E[k + 1], d = dx * dx + dy * dy, w = 1 / ((d + 130) * (d + 130)), t = E[k + 2] * dy - E[k + 3] * dx, e = t < -9 ? -1 : t > 9 ? 1 : t / 9; a += E[k + 4] * w; c += (E[k + 5] * (1 + e) + E[k + 6] * (1 - e)) * .5 * w; b += w; if (d < m) m = d; }
      const d = Math.sqrt(m), q = j * gw + i; base[q] = mix(zm, a / b, doux(420, 90, d)); dist[q] = d; pot[q] = c / b;
    }
    const lire = (F, x, y) => { const u = borne((x - x0) / g, 0, gw - 1.001), v = borne((y - y0) / g, 0, gh - 1.001), i = u | 0, j = v | 0, f = u - i, h = v - j, k = j * gw + i; return (F[k] * (1 - f) + F[k + 1] * f) * (1 - h) + (F[k + gw] * (1 - f) + F[k + gw + 1] * f) * h; };
    // échantillon du chemin le plus proche, à moins de 46 m
    const c5 = 5, w5 = Math.ceil(LX / c5) + 1, h5 = Math.ceil(LY / c5) + 1, prox = new Int32Array(w5 * h5).fill(-1), pd = new Float32Array(w5 * h5).fill(1e9), RAY = 46;
    const semer = (px, py, R, val, id, dd) => { const i0 = Math.max(0, Math.ceil((px - R - x0) / c5)), i1 = Math.min(w5 - 1, Math.floor((px + R - x0) / c5)), j0 = Math.max(0, Math.ceil((py - R - y0) / c5)), j1 = Math.min(h5 - 1, Math.floor((py + R - y0) / c5)); for (let j = j0; j <= j1; j++) { const dy = y0 + j * c5 - py; for (let i = i0; i <= i1; i++) { const dx = x0 + i * c5 - px, d = dx * dx + dy * dy, c = j * w5 + i; if (d < dd[c] && d < R * R) { dd[c] = d; val[c] = id; } } } };
    for (let k = 0; k < N; k += 3) semer(T.X[k], T.Y[k], RAY, prox, k, pd);
    const A = { d: 0, zr: 0, i: -1, cote: 0 };
    function proche(x, y) {
      const c = Math.round((y - y0) / c5) * w5 + Math.round((x - x0) / c5); let k = prox[c]; if (!(k >= 0)) { A.i = -1; A.d = Math.max(RAY - 6, lire(dist, x, y)); return A; }
      for (let n = 0; n < 2; n++) { const e = Math.round((x - T.X[k]) * T.TX[k] + (y - T.Y[k]) * T.TY[k]); if (!e) break; let j = k + borne(e, -6, 6); if (T.open) { if (k <= T.coupe) j = Math.min(j, T.coupe); else j = Math.max(j, T.coupe + 1); } k = ((j % N) + N) % N; }
      const dx = x - T.X[k], dy = y - T.Y[k], u = borne(dx * T.TX[k] + dy * T.TY[k], -1, 1); A.i = k; A.d = hyp(dx, dy); A.cote = T.TX[k] * dy - T.TY[k] * dx;
      const v = T.open && (u > 0 ? k === T.coupe : k === T.coupe + 1) ? k : (k + (u > 0 ? 1 : N - 1)) % N; A.zr = T.Z[k] + (T.Z[v] - T.Z[k]) * Math.abs(u); return A;
    }

    /* ---------- lac : le plus grand creux libre, près du chemin ---------- */
    let lac = null; { let best = 0; for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const x = x0 + i * g, y = y0 + j * g, d = dist[j * gw + i]; if (d < 74 || d > 135 || x < bx0 - 70 || x > bx1 + 70 || y < by0 - 70 || y > by1 + 70) continue; const v = d - Math.max(0, pot[j * gw + i]) * 40 + TAB[(i * 7 + j * 131 + plan.graine) & 65535] * 14; if (v > best) { best = v; lac = { x, y, r: Math.min(78, (d - 40) * 1.02) }; } } if (lac) { let m = 1e9; for (let k = 0; k < N; k += 4) if (hyp(T.X[k] - lac.x, T.Y[k] - lac.y) < lac.r + 95) m = Math.min(m, T.Z[k]); lac.z = m - 4.2; } }

    /* ---------- places : sol aplani pour les lieux (village, scierie...), choisies le long du chemin ---------- */
    const places = []; {
      const fin = T.open ? T.fin : N, q = Sim.rng(plan.graine + 31), im = i => ((Math.round(i) % N) + N) % N, suite = car ? [['concasseur', 25], ['engins', 24], ['bivouac', 15], ['engins', 22], ['bureaux', 17]] : [['scierie', 25], ['bivouac', 16], ['village', 29], ['tour', 9], ['pompiers', 15], ['hameau', 20]];
      const poser = (nom, r, s, cs) => { for (const c of cs) { const i = im(s), off = HW + 5.5 + r, x = T.X[i] - T.TY[i] * c * off, y = T.Y[i] + T.TX[i] * c * off; let m = 1e9; for (let k = 0; k < N; k += 3) m = Math.min(m, hyp(T.X[k] - x, T.Y[k] - y)); if (m < HW + r + 4 || lac && hyp(x - lac.x, y - lac.y) < lac.r + r + 6 || places.some(p => hyp(p.x - x, p.y - y) < p.r + r + 16)) continue; const p = { nom, r, s: i, c, x, y, z: T.Z[i] - .12, h: Math.atan2(T.TY[i], T.TX[i]) }; places.push(p); return p; } return null; };
      poser('assistance', 21, 24, [1, -1]); poser('podium', 15, T.open ? T.fin + 26 : N - 24, [-1, 1]); if (T.open) poser('assistance', 20, T.fin + 34, [1, -1]);
      const nb = Math.max(4, Math.round(fin / 430)); for (let k = 0; k < nb; k++) for (let e = 0; e < 30; e++) { const s = 90 + (k + .2 + q() * .7) / nb * (fin - 170), [nom, r] = suite[(k + plan.graine) % suite.length], i = im(s); if (Math.abs(T.K[i]) > .02 || plan.O[i] < .3 && e < 18) continue; const c = q() < .5 ? 1 : -1; if (poser(nom, r, s, [c, -c])) break; }
      // le plan s'ouvre et s'aplanit autour des places
      for (const p of places) { const L = p.r + 24; for (let e = -L; e <= L; e++) { const i = im(p.s + e), k = doux(L, p.r, Math.abs(e)); plan.O[i] = Math.max(plan.O[i], k * .9); const [F, Z] = p.c > 0 ? [plan.FG, plan.G] : [plan.FD, plan.D]; F[i] *= 1 - doux(L, p.r + 6, Math.abs(e)); Z[i] *= 1 - k; } }
    }

    /* ---------- torrents : ils passent sous un pont de bois, tombent en cascade en amont ---------- */
    const torrents = [], ponts = [], wi = new Int32Array(w5 * h5).fill(-1), wd = new Float32Array(w5 * h5).fill(1e9), PT = [];
    const occupe = (a, b) => (T.zones || []).some(z => a < z.s + z.len && b > z.s) || (T.sauts || []).some(z => a < z.s + z.len + 24 && b > z.s) || (T.objets || []).some(o => o.s > a && o.s < b) || places.some(p => a < p.s + p.r + 14 && b > p.s - p.r - 14);
    if (!car) {
      const but = N > 3000 ? 3 : N > 1500 ? 1 : 1, qr = Sim.rng(plan.graine + 77), fin = T.open ? T.fin - 80 : N - 90;
      for (let ess = 0; ess < 400 && torrents.length < but; ess++) {
        const s = Math.floor(ess < 200 ? (torrents.length + .25 + qr() * .6) / but * fin : 100 + qr() * (fin - 100)); if (s < 95 || occupe(s - 24, s + 24)) continue; let kk = 0; for (let k = -22; k <= 22; k += 4) kk = Math.max(kk, Math.abs(T.K[(s + k + N) % N])); if (kk > .011) continue;
        if (torrents.some(t => Math.abs(t.s - s) < 420)) continue;
        const zw = T.Z[s] - 3.4, cote = (plan.G[s] > plan.D[s] ? 1 : -1), bras = (sens, long, pente, chute) => { // amont : sens = cote haut
          const L = []; let x = T.X[s], y = T.Y[s], a = Math.atan2(T.TX[s] * sens, -T.TY[s] * sens), z = zw; const st = 2.5;
          for (let d = st; d < long; d += st) {
            if (d > 24) { // s'écarte du chemin, serpente
              const e = 14, gx = lire(dist, x + e, y) - lire(dist, x - e, y), gy = lire(dist, x, y + e) - lire(dist, x, y - e), gl = hyp(gx, gy), va = gl > 1 ? Math.atan2(gy, gx) : a; let da = Math.atan2(Math.sin(va - a), Math.cos(va - a)); const pres = doux(70, 30, lire(dist, x, y));
              a += da * .09 * pres + (bruit(d / 17 + s, 3) - .5) * .22;
            } else a += (bruit(d / 9 + s, 3) - .5) * .05;
            x += Math.cos(a) * st; y += Math.sin(a) * st; if (x < x0 + 40 || y < y0 + 40 || x > x0 + LX - 40 || y > y0 + LY - 40) break;
            proche(x, y); if (d > 30 && A.d < 24 || places.some(p => hyp(p.x - x, p.y - y) < p.r + 11)) return null;
            if (lac && sens !== cote && hyp(x - lac.x, y - lac.y) < lac.r - 3) { L.push([x, y, lac.z]); break; }
            z += pente * st * (chute && d > chute + 4 ? .3 : 1); if (chute && d >= chute && d < chute + 2.5) z += 12; L.push([x, y, z]);
          }
          return L.length > 12 ? L : null;
        };
        const am = bras(cote, 96, .045, 42), av = bras(-cote, 190, -.03, 0); if (!am || !av) continue;
        // l'aval rejoint le lac sans remonter
        if (lac && hyp(av[av.length - 1][0] - lac.x, av[av.length - 1][1] - lac.y) < lac.r) { const zl = lac.z; if (zl > zw - .5) continue; av.forEach((p, i) => { p[2] = mix(zw, zl, i / (av.length - 1)); }); }
        const P = [...am.slice().reverse(), [T.X[s], T.Y[s], zw], ...av]; torrents.push({ s, P, chute: am.length - Math.ceil(42 / 2.5) - 1, cote }); ponts.push({ s, demi: 8, z: zw });
      }
      for (const t of torrents) t.P.forEach((p, i) => { PT.push(p); semer(p[0], p[1], 24, wi, PT.length - 1, wd); p.fin = i === 0 || i === t.P.length - 1; });
    }
    const dEau = (x, y) => { const c = Math.round((y - y0) / c5) * w5 + Math.round((x - x0) / c5), k = wi[c]; if (!(k >= 0)) { dEau.z = 0; return 24; } let m = 1e9; for (let j = Math.max(0, k - 3); j <= Math.min(PT.length - 1, k + 3); j++) { const p = PT[j], q = PT[j + 1]; let d, z; if (q && !p.fin && Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 6 || q && p.fin && hyp(q[0] - p[0], q[1] - p[1]) < 4) { const ux = q[0] - p[0], uy = q[1] - p[1], t = borne(((x - p[0]) * ux + (y - p[1]) * uy) / (ux * ux + uy * uy), 0, 1); d = hyp(x - p[0] - ux * t, y - p[1] - uy * t); z = p[2] + (q[2] - p[2]) * (Math.abs(q[2] - p[2]) > 4 ? (t > .5 ? 1 : 0) : t); } else { d = hyp(x - p[0], y - p[1]); z = p[2]; } if (d < m) { m = d; dEau.z = z; } } return Math.min(m, 24); };

    // pas de falaise au bord d'un torrent
    for (const [c, W] of [[1, plan.FG], [-1, plan.FD]]) if (torrents.length) for (let i = 0; i < N; i++) if (W[i] > 0) W[i] *= doux(11, 21, Math.min(dEau(T.X[i] - T.TY[i] * c * (HW + 6), T.Y[i] + T.TX[i] * c * (HW + 6)), dEau(T.X[i] - T.TY[i] * c * (HW + 13), T.Y[i] + T.TX[i] * c * (HW + 13))));
    const FAL = 6.2; // distance du pied des falaises au bord du chemin
    const pontIci = i => ponts.some(p => Math.abs(p.s - i) < p.demi - .5);
    /* Altitude du terrain. c = taille de la maille */
    function haut(x, y) {
      proche(x, y); const d = A.d, l = d - HW, b = lire(base, x, y), P = lire(pot, x, y), e = dEau(x, y), ze = dEau.z; let z = A.i >= 0 ? mix(A.zr, b, doux(6, 36, l)) : b, creuse = 1;
      if (l > 3) {
        const n1 = fbm(x / 70 + ox, y / 70 + oy, 3), n2 = bruit(x / 11, y / 11);
        if (car) { // gradins de la carrière
          const m = doux(200, 120, d), sg = P > .12 ? 1 : P < -.3 ? -1 : 0, u = (l - 13 + (bruit(x / 38, y / 38) - .5) * 14) / 21, k = Math.floor(u), f = u - k, st = Math.max(0, k + doux(0, .17, f)); z += sg > 0 ? m * Math.min(st, 5) * 8.5 * borne((P - .12) * 4, 0, 1) : sg < 0 ? -m * Math.min(st, 2) * 6 * borne((-P - .3) * 4, 0, 1) : 0; z += (n2 - .5) * .8 * doux(3, 12, l) + (1 - m) * (34 + 40 * n1) * doux(60, 200, d);
        } else {
          z += P > 0 ? P * (5.5 * doux(2.8, 11, l) * (.5 + n2 * .9) + 20 * doux(6, 75, l)) : P * 17 * doux(4.5, 46, l);
          z += doux(4, 30, l) * (n1 - .45) * 15 + doux(3, 9, l) * (n2 - .5) * 1.1 + (bruit(x / 3.3, y / 3.3) - .5) * .3 * doux(4.5, 8, l);
        }
        // montagnes boisées autour du circuit
        const w = doux(95, 470, d); if (w > 0) z += w * (22 + 150 * fbm(x / 420 + oy, y / 420 + ox, 4)) * (car ? .7 : 1);
        // falaise au bord du chemin : pied dégagé, puis le mur
        if (A.i >= 0) { const f = (A.cote > 0 ? plan.FG : plan.FD)[A.i]; if (f > .3) z = mix(z, Math.min(z, A.zr - .35 + .5 * n2), doux(.5, 2.5, f) * doux(FAL + 4.6, FAL + 2.4, l)) + f * doux(FAL + 2.8, FAL + 5, l) * doux(38, 22, l) * .85 + f * .15 * doux(FAL + 2.8, 20, l); }
        z = Math.max(z, mix(A.i >= 0 ? A.zr : b, b, .5) - 24);
      } else z += l < 1.6 ? -.7 : l < 2.6 ? mix(-.7, -.55, l - 1.6) : -.5;
      if (l > 3) for (const p of places) { const e = hyp(x - p.x, y - p.y); if (e < p.r + 17) z = mix(p.z + (bruit(x / 6, y / 6) - .5) * .22, z, doux(p.r + 1, p.r + 17, e)); }
      if (l > 3 && l < 5) z = Math.min(z, mix(A.zr - .5, z, doux(3.2, 5, l)));
      if (lac) { const r = hyp(x - lac.x, y - lac.y) * (1 + (bruit(x / 24, y / 24 + 7) - .5) * .28); if (r < lac.r + 46) z = r < lac.r ? lac.z - .15 - 3.4 * (1 - (r / lac.r) ** 2) : mix(lac.z + (r - lac.r) * .12, z, doux(lac.r, lac.r + 46, r)); }
      if (e < 24) { // lit et berges du torrent
        const berge = ze - .75 + Math.max(0, e - 2.3) * (.62 + .5 * bruit(x / 5, y / 5)); if (l < 5.5 && !pontIci(A.i) && A.i >= 0) creuse = doux(.5, 5.5, l); if (z > berge) z = mix(z, berge, creuse * doux(24, 15, e)); else if (e < 9 && l > 4) z = Math.max(z, mix(z, Math.min(berge, ze + .5), doux(9, 5, e)));
      }
      return z;
    }
    return { x0, y0, nx, ny, LX, LY, TUILE, A, haut, lire, dist, pot, base, proche, zm, w5, h5, c5, pd, wd, lac, torrents, ponts, places, dEau, FAL, M };
  }

  /* ================================ MAILLAGES ================================ */
  function geometrie(attributs, index) { const g = new THREE.BufferGeometry(); for (const k in attributs) g.setAttribute(k, new THREE.BufferAttribute(attributs[k][0], attributs[k][1])); if (index) g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }
  // Sommets rangés par gros carreau : chaque carreau est un maillage, écarté quand il n'est pas à l'image. K : 4 valeurs par sommet
  function Carreaux(taille, x0, y0) {
    const tas = new Map(), neuf = () => ({ P: new Float32Array(9e4), N: new Float32Array(9e4), K: new Float32Array(12e4), I: new Uint32Array(18e4), n: 0, q: 0 });
    const grandir = (a, n) => { const b = new a.constructor(Math.max(a.length * 2, n)); b.set(a); return b; };
    return {
      ouvre(x, y, ns, ni) { const c = Math.floor((x - x0) / taille) + ',' + Math.floor((y - y0) / taille); let t = tas.get(c); if (!t) tas.set(c, t = neuf()); if ((t.n + ns) * 3 > t.P.length) { t.P = grandir(t.P, (t.n + ns) * 3); t.N = grandir(t.N, (t.n + ns) * 3); t.K = grandir(t.K, (t.n + ns) * 4); } if (t.q + ni > t.I.length) t.I = grandir(t.I, t.q + ni); return t; },
      livre(ctx, mat, o) { const L = []; for (const t of tas.values()) { if (!t.q) continue; const g = geometrie({ position: [t.P.slice(0, t.n * 3), 3], normal: [t.N.slice(0, t.n * 3), 3], so: [t.K.slice(0, t.n * 4), 4] }, t.I.slice(0, t.q)), m = ctx.add(g, mat, o); m.frustumCulled = true; g.computeBoundingSphere(); L.push(m); } tas.clear(); return L; },
    };
  }

  function terrain(ctx, F, plan) {
    const { HW, T } = ctx, { x0, y0, nx, ny, TUILE: L, haut, lire, dist } = F, leger = ctx.level() < 2, maille = new Uint8Array(nx * ny), H = new Array(nx * ny), C = Carreaux(F.LX > 2400 ? 480 : 320, x0, y0), qp = L / F.c5;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let d = 1e9, p = 1e9, w = 1e9; for (const a of [0, .5, 1]) for (const b of [0, .5, 1]) d = Math.min(d, lire(dist, x0 + (i + a) * L, y0 + (j + b) * L));
      for (let b = 0; b <= qp; b++) for (let a = 0; a <= qp; a++) { const k = (j * qp + b) * F.w5 + i * qp + a; p = Math.min(p, F.pd[k]); w = Math.min(w, F.wd[k]); }
      maille[j * nx + i] = p < (leger ? 300 : 520) || w < 64 ? 2 : d < (leger ? 60 : 130) ? 4 : d < (leger ? 150 : 260) ? 8 : 20;
    }
    const m = (i, j) => i < 0 || j < 0 || i >= nx || j >= ny ? 0 : maille[j * nx + i], E = new Float32Array(43 * 43), W4 = new Float32Array(43 * 43 * 2);
    for (let tj = 0; tj < ny; tj++) for (let ti = 0; ti < nx; ti++) {
      const c = m(ti, tj), n = L / c, W = n + 1, w = n + 3, X = x0 + ti * L, Y = y0 + tj * L, Z = new Float32Array(W * W);
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const k = j * w + i; E[k] = haut(X + (i - 1) * c, Y + (j - 1) * c); W4[k * 2] = F.A.d - HW; W4[k * 2 + 1] = F.dEau(X + (i - 1) * c, Y + (j - 1) * c); }
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) Z[j * W + i] = E[(j + 1) * w + i + 1];
      // bords communs avec les tuiles voisines : la maille la plus large commande
      const coin = (x, y) => haut(x, y), cote = (v, x, y, dx, dy, k0, pas) => { const cc = Math.max(c, v); if (cc === c) return; const k = L / cc, r = cc / c; let z0 = coin(x, y); for (let e = 0; e < k; e++) { const z1 = coin(x + dx * (e + 1) * cc, y + dy * (e + 1) * cc); for (let q = 0; q <= r; q++) Z[k0 + (e * r + q) * pas] = z0 + (z1 - z0) * q / r; z0 = z1; } };
      cote(m(ti, tj - 1), X, Y, 1, 0, 0, 1); cote(m(ti, tj + 1), X, Y + L, 1, 0, n * W, 1); cote(m(ti - 1, tj), X, Y, 0, 1, 0, W); cote(m(ti + 1, tj), X + L, Y, 0, 1, n, W);
      H[tj * nx + ti] = Z; const t = C.ouvre(X + 1, Y + 1, W * W, n * n * 6), n0 = t.n;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const k = t.n++, e = (j + 1) * w + i + 1, gx = (E[e + 1] - E[e - 1]) / (2 * c), gy = (E[e + w] - E[e - w]) / (2 * c), l = 1 / Math.sqrt(gx * gx + gy * gy + 1), x = X + i * c, y = Y + j * c;
        t.P[k * 3] = x; t.P[k * 3 + 1] = Z[j * W + i]; t.P[k * 3 + 2] = -y; t.N[k * 3] = -gx * l; t.N[k * 3 + 1] = l; t.N[k * 3 + 2] = gy * l;
        const d = W4[e * 2]; let r = F.lac ? hyp(x - F.lac.x, y - F.lac.y) - F.lac.r : 99; r = Math.min(r, W4[e * 2 + 1] - 1.5);
        t.K[k * 4] = d; t.K[k * 4 + 1] = borne(1 - r / 7, 0, 1); t.K[k * 4 + 2] = plan.carriere ? doux(190, 110, d + HW) : 0; t.K[k * 4 + 3] = ouvertA(d, x, y);
        if (i < n && j < n) { const a = n0 + j * W + i; t.I[t.q++] = a; t.I[t.q++] = a + 1; t.I[t.q++] = a + W; t.I[t.q++] = a + 1; t.I[t.q++] = a + W + 1; t.I[t.q++] = a + W; }
      }
    }
    // lumière : clairières et bords de chemin
    function ouvertA(d, x, y) { if (d > 60) return 0; F.proche(x, y); const o = F.A.i < 0 ? 0 : plan.O[F.A.i] * doux(55, 25, d); for (const p of F.places) { const e = hyp(x - p.x, y - p.y); if (e < p.r + 6) return Math.max(o, .9 + 1.1 * doux(p.r + 4, p.r - 4, e)); } return o; }
    const sol = (x, y) => { const u = (x - x0) / L, v = (y - y0) / L, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nx || j >= ny) return F.zm; const n = L / maille[j * nx + i], W = n + 1, Z = H[j * nx + i], p = (u - i) * n, q = (v - j) * n, a = Math.min(n - 1, p | 0), b = Math.min(n - 1, q | 0), f = p - a, g = q - b, k = b * W + a, z1 = Z[k + 1], z2 = Z[k + W]; return f + g < 1 ? Z[k] + (z1 - Z[k]) * f + (z2 - Z[k]) * g : Z[k + W + 1] + (z2 - Z[k + W + 1]) * (1 - f) + (z1 - Z[k + W + 1]) * (1 - g); };
    return { C, sol };
  }

  /* Falaise moussue : bancs de roche fracturés, le long du chemin, à 6 m du bord */
  function falaises(ctx, F, R, plan) {
    const { T, HW } = ctx, N = T.N, C = Carreaux(240, F.x0, F.y0), bancs = []; { const q = Sim.rng(77); let z = -2; while (z < 30) { const e = .7 + q() * 1.9; bancs.push([z, e, q() - .45]); z += e; } }
    for (const [c, A] of [[1, plan.FG], [-1, plan.FD]]) for (let i0 = 0; i0 < N; i0++) {
      if (A[i0] < .8) continue; let i1 = i0; while (i1 < N && A[i1] >= .8) i1++; if (i1 - i0 < 14) { i0 = i1; continue; }
      for (let a = i0; a < i1 - 1; a += 60) {
        const b = Math.min(i1 - 1, a + 60), nc = b - a + 1, nr = 24, mi = (a + b) >> 1, t = C.ouvre(T.X[mi], T.Y[mi], nc * nr, (nc - 1) * (nr - 1) * 6), n0 = t.n;
        for (let i = a; i <= b; i++) {
          const pt = o => [T.X[i] - T.TY[i] * c * (HW + o), T.Y[i] + T.TX[i] * c * (HW + o)], pied = pt(F.FAL), som = pt(F.FAL + 6.2), zb = T.Z[i] - .8, zh = Math.max(zb + 1.4, R.sol(...som) + .12), Ht = zh - zb;
          // rocher en colonnes : joints verticaux et gros blocs
          const bl = i / 4.6 + bruit(i / 9, c * 7) * 2.4, bf = bl - Math.floor(bl), bloc = TAB[(Math.floor(bl) * 57 + (c > 0 ? 9 : 5000)) & 65535], joint = Math.min(bf, 1 - bf), n2 = bruit(i / 15 + 40, c * 3), mou = borne((.35 - bruit(i / 11, 3.3)) * 2, 0, .7); let od = 2;
          for (let k = 0; k < nr; k++) {
            const v0 = k / nr; let o, z; if (k === nr - 1) { o = 6.2; z = zh; } else if (k === nr - 2) { o = Math.min(5.4, od + .7); z = zh - .02 + .2 * bruit(i / 3, 8); } else {
              const v = k / (nr - 3); z = zb + Ht * v; const bz = bancs.find(q => z - zb < q[0] + q[1]) || bancs[0], det = fbm(i / 3.2 + 9, z / 2.6 + c * 11, 2), bz2 = TAB[(Math.floor(bl) * 31 + (bz[0] * 17 | 0) * 77) & 65535];
              o = 1.9 + v * 1.3 - bz[2] * .75 - (bloc - .5) * 1.5 - (bz2 - .5) * .9 - (det - .5) * 1.3 + gauss(joint / .09) * .75 - (n2 - .5) * 1.2; if (v < .2) o -= (.2 - v) * 5 * (.4 + n2); if (v > .9) o += (v - .9) * 9; o = od = borne(o, .1, 2.5 + 2.2 * v);
            }
            const bt = borne(Math.min(i - i0, i1 - 1 - i) / 7, 0, 1); if (k < nr - 1) o += (1 - bt) * (4.2 + 1.2 * v0 - o) * .9; const [x, y] = pt(F.FAL + o), q = t.n++; t.P[q * 3] = x; t.P[q * 3 + 1] = z; t.P[q * 3 + 2] = -y; t.K[q * 4] = 20; t.K[q * 4 + 1] = mou; t.K[q * 4 + 2] = plan.carriere ? 1 : 0; t.K[q * 4 + 3] = 0;
          }
        }
        for (let i = 0; i < nc - 1; i++) { if (T.open && a + i === T.coupe) continue; for (let k = 0; k < nr - 1; k++) { const p = n0 + i * nr + k, s = p + nr; const u = c > 0 ? s : p + 1, v = c > 0 ? p + 1 : s, I = t.I; I[t.q++] = p; I[t.q++] = u; I[t.q++] = v; I[t.q++] = s; if (c > 0) { I[t.q++] = s + 1; I[t.q++] = p + 1; } else { I[t.q++] = p + 1; I[t.q++] = s + 1; } } }
        const P = t.P; for (let i = 0; i < nc; i++) for (let k = 0; k < nr; k++) { const o = (n0 + i * nr + k) * 3, l = (i ? -nr : 0) * 3, r = (i < nc - 1 ? nr : 0) * 3, u = k ? -3 : 0, v = k < nr - 1 ? 3 : 0, ax = P[o + r] - P[o + l], ay = P[o + r + 1] - P[o + l + 1], az = P[o + r + 2] - P[o + l + 2], bx = P[o + v] - P[o + u], by = P[o + v + 1] - P[o + u + 1], bz = P[o + v + 2] - P[o + u + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; if (c < 0) { x = -x; y = -y; z = -z; } const e = 1 / (hyp(x, y, z) || 1); t.N[o] = x * e; t.N[o + 1] = y * e; t.N[o + 2] = z * e; }
      }
      i0 = i1;
    }
    return C;
  }

  /* Matière du terrain et des falaises. so : distance au bord du chemin, humidité (berges), carrière, clairière */
  const matiereTerrain = () => garder('terrain', () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .45 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniformes());
      s.vertexShader = 'attribute vec4 so;varying vec4 vSo;varying vec3 vMo,vNo;\n' + s.vertexShader.replace('#include <worldpos_vertex>', MONDE + 'vSo=so;');
      s.fragmentShader = 'varying vec4 vSo;varying vec3 vMo,vNo;\n' + GLSL + SOL + TERRE + s.fragmentShader
        .replace('#include <map_fragment>', `vec3 P=vMo,N0=normalize(vNo);float dC=length(P-cameraPosition),pr=smoothstep(70.,8.,dC),loin=smoothstep(90.,240.,dC),ru;vec2 pe;
          float bord=smoothstep(9.,2.,vSo.x),hu=vSo.y;vec3 c=solForet(P.xz,dC,clamp(max(vSo.w*.95,bord*.8)-hu*.3,0.,1.),.35+.5*hu,hu,pe,ru);
          // au loin : cimes serrées plutôt que litière
          vec4 ci=texture2D(uBr,P.xz*.061),cj=texture2D(uBr,P.xz*.19);vec3 cime=mix(vec3(.016,.030,.013),vec3(.062,.092,.030),ci.r*.3+cj.r*.3+.4*texture2D(uBr,P.xz*.0091).r);cime=mix(cime,vec3(.30,.15,.03)*(.4+.9*cj.r),uAutB*smoothstep(.5,.75,ci.a)*.8);c=mix(c,cime,loin*smoothstep(26.,60.,vSo.x)*(1.-vSo.z));
          // roche moussue sur les pentes fortes
          vec3 an=abs(N0);bool ax=an.x>an.z;vec2 U=ax?P.zy:P.xy;vec4 rA=texture2D(uRo,U*.11),rB=texture2D(uRo,U*.43+.3),rC=texture2D(uRo,U*.031+.6);
          float ro=smoothstep(.80,.60,N0.y+(rC.b-.45)*.30+(rA.b-.4)*.12-.24*hu);
          vec3 cr=mix(vec3(.085,.088,.082),vec3(.29,.285,.265),rA.b*.55+rC.b*.35+rC.a*.15)*(.55+.75*mix(.6,rB.b,pr));
          float coul=texture2D(uBr,vec2(U.x*.14,U.y*.018)).g;cr*=1.-.55*smoothstep(.40,.75,coul);
          float mou=smoothstep(.42,.66,N0.y*.55+rC.a*.42+(rA.b-.4)*.35+.10+.25*smoothstep(.45,.7,texture2D(uBr,U*vec2(.09,.05)).a))*(1.-vSo.z);
          cr=mix(cr,mix(vec3(.038,.062,.012),vec3(.150,.200,.034),rB.a*.4+rB.b*.6)*(.7+.6*texture2D(uBr,U*.7).b),mou*.88);
          // talus de terre nue, avec racines, entre l'herbe et la roche
          float tal=smoothstep(.93,.84,N0.y+(cj.a-.5)*.14)*(1.-ro)*smoothstep(14.,5.,vSo.x);if(tal>.01){vec2 p3;float ruT;vec3 ct=terreB(U*vec2(1.,1.4),dC,.55,.7,p3,ruT);ct*=1.-.5*smoothstep(.72,.9,texture2D(uBr,U*vec2(.9,.22)).g);c=mix(c,ct,tal*.9);ru=mix(ru,ruT,tal);pe=mix(pe,p3,tal);}
          // places : terre piétinée par les bottes et les camions
          float pl=clamp(vSo.w-1.,0.,1.);if(pl>.01){vec2 p6;float ruP;vec3 q=terreB(P.xz*.9,dC,.45+.4*ci.r,.6,p6,ruP);pl*=smoothstep(.34,.56,cj.r*.45+ci.a*.4+cj.a*.25);c=mix(c,q,pl);ru=mix(ru,ruP,pl);pe=mix(pe,p6*1.2,pl);}
          // carrière : calcaire clair, poussier mouillé
          if(vSo.z>.01){vec2 p5;float ruC;vec3 q=terreB(P.xz*.8,dC,.35+.3*ci.r,1.,p5,ruC);float lu=dot(q,vec3(.33));vec3 cq=mix(vec3(lu)*vec3(1.25,1.12,.92),q,.35)*1.7;cq=mix(cq,vec3(.30,.27,.215)*(.35+1.1*cj.r),.35);cq=mix(cq,c*.9,smoothstep(.52,.68,ci.a*.6+cj.r*.4)*.85);
            vec3 cf=mix(vec3(.30,.265,.21),vec3(.62,.56,.45),rA.b*.6+rC.b*.5)*(.6+.6*rB.b);float ban=texture2D(uBr,vec2(P.y*.17+rC.a*.1,.3)).r;cf*=.72+.5*ban;float cou2=texture2D(uBr,vec2(U.x*.045+rC.a*.12,U.y*.03)).a;cf=mix(cf,cf*vec3(.62,.46,.32),smoothstep(.50,.72,cou2)*.7*(.4+.6*coul));cr=mix(cr,cr/(1.-.55*smoothstep(.40,.75,coul)),vSo.z);c=mix(c,cq,vSo.z);cr=mix(cr,cf,vSo.z);ru=mix(ru,ruC,vSo.z);pe=mix(pe,p5,vSo.z);}
          diffuseColor.rgb=mix(c,cr,ro);float hF=(.35+.65*smoothstep(-1.,3.,vSo.x));`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(ru,mix(.62,.9,mou),ro);')
        .replace('#include <normal_fragment_maps>', `vec2 hr=pente2(rA)*1.2+pente2(rC)*.7+pente2(rB)*pr*.8;vec3 pz=mix(vec3(pe.x,0.,pe.y)*.8*mix(1.,.4,loin),ax?vec3(0.,hr.y,hr.x):vec3(hr.x,hr.y,0.),ro);vec4 ck=texture2D(uBr,P.zx*.0137+.3);pz+=(vec3(ci.r-.5,0.,ci.a-.5)*.7+vec3(ck.r-.5,0.,ck.a-.5)*1.1)*loin*(1.-ro);normal=normalize((viewMatrix*vec4(normalize(N0+pz),0.)).xyz);`);
    };
    m.customProgramCacheKey = () => 'boue-terrain'; return m;
  });

  /* ================================ CHEMIN ================================ */
  const matiereChemin = hiver => garder('chemin' + hiver, () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .75 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniformes(), Traces.u);
      s.vertexShader = 'attribute vec4 va,vb;varying vec4 vA,vB;varying vec3 vMo,vNo;\n' + s.vertexShader.replace('#include <worldpos_vertex>', MONDE + 'vA=va;vB=vb;');
      s.fragmentShader = (hiver ? '#define NEIGE\n' : '') + 'varying vec4 vA,vB;varying vec3 vMo,vNo;\n' + GLSL + SOL + TERRE + Traces.LIRE + (hiver ? '' : Traces.BOUE || 'void ornieres(vec2 P,float loin,float mou,float grain,inout vec3 col,inout float rugo,inout vec3 pente){}\n') + s.fragmentShader
        // va : écart, mètre, hauteur, ornière ; vb : herbe, zone de boue, pont, carrière
        .replace('#include <map_fragment>', `vec3 P=vMo,N0=normalize(vNo);float dC=length(P-cameraPosition),pr=smoothstep(60.,6.,dC),off=vA.x,ao=abs(off),ru,ru2;vec2 pe,p2;
          vec4 a1=texture2D(uBr,P.xz*.029),a2=texture2D(uBr,P.xz*.16),a3=texture2D(uBr,P.xz*.9);float dehors=smoothstep(-.1,1.3,ao-uHW);
          float hu=clamp(.62+vA.w*.45-vA.z*3.2*step(0.,vA.z)+(a1.r-.5)*.5,0.,1.);hu=max(hu,vB.y);
          vec3 c=terreB(P.xz,dC,hu,mix(.75,1.,vB.w)*(1.-.6*vA.w),pe,ru);
          // stries laissées par les pneus, dans le sens du chemin
          float st=texture2D(uBr,vec2(off*1.35,vA.y*.013)).g;float dansO=smoothstep(.12,.6,vA.w);c*=1.-.30*dansO;c*=.86+.28*st;
          if(dC<26.){float se=fract(vA.y*2.6+abs(fract(off*2.4)-.5)*1.1),cr=smoothstep(.30,.45,abs(se-.5));float k=dansO*smoothstep(26.,10.,dC)*(1.-smoothstep(.3,.6,a2.a)*.7);c*=1.-.28*k*cr;pe+=vec2(cr-.5)*k*.35;}
          float tl=dot(c,vec3(.33));if(vB.w>0.)c=mix(c,vec3(tl)*vec3(1.75,1.58,1.3)+.012,vB.w*.75);
          // herbe couchée au milieu et sur les bords
          float hk=smoothstep(.30,.62,vB.x*1.05+(a2.r-.5)*.55+(a3.r-.5)*.4);vec3 hb=solForet(P.xz,dC,mix(.75,1.,dehors),.4,.3*(1.-dehors),p2,ru2);
          c=mix(c,hb,hk);pe=mix(pe,p2,hk);ru=mix(ru,ru2,hk);
          // passages de roues récents
float dt0=trBord(P.xz);
          #ifndef NEIGE
            if(vB.z<.5){vec3 pt=vec3(pe.x,0.,pe.y);ornieres(P.xz,dC,mix(.55,.25,hk)*(1.-dehors),a3.r,c,ru,pt);pe=pt.xz;}
          #endif
          vec3 lueur=vec3(0.);float eau=0.;
          // flaques : le niveau suit les creux
          float niv=mix(-.125,-.012,smoothstep(.36,.66,a1.a*.62+texture2D(uBr,P.xz*.011).r*.42)),bo=vA.z+(texture2D(uTe,P.xz*.52).b-.4)*.045*pr+(a2.r-.5)*.022;
          eau=smoothstep(.010,-.006,bo-niv)*(1.-vB.y)*(1.-dehors)*(1.-vB.z)*step(.001,1.-hk);
#ifndef NEIGE
 eau*=1.-.85*flaqueFendue(P.xz);
#endif
float rive=smoothstep(.045,.0,bo-niv)*(1.-dehors);c*=1.-.35*rive;ru=mix(ru,.28,rive*.7);
          // pont de bois : planches en travers
          if(vB.z>.5){float pl=vA.y/.34,id=floor(pl),f=abs(fract(pl)-.5);vec4 gr=texture2D(uBr,vec2(off*.09+id*.37,id*.173+fract(pl)*.05)),g2=texture2D(uBr,vec2(off*.5+id*.7,fract(pl)*.35+id*.31));
            c=mix(vec3(.115,.082,.055),vec3(.30,.225,.155),gr.r*.6+fract(id*.618)*.4)*(.65+.6*g2.g);c=mix(c,vec3(.055,.075,.022),smoothstep(.58,.8,gr.a)*.55);c=mix(c,vec3(.085,.055,.035),smoothstep(2.4,.4,abs(ao-1.6))*.55*a2.r+.2*vA.w);
            float lp=fwidth(pl),jo=smoothstep(.45-lp*.5,.475+lp*.5,f)*min(1.,.10/(lp+.02));c*=1.-.88*jo;ru=mix(.42,.7,g2.r);pe=vec2(0.);pe+=vec2(g2.r-.5,(fract(pl)-.5)*.35);eau=0.;hk=0.;}
          #ifdef NEIGE
            {float tas=0.;if(dt0>0.)tas=trLire(P.xz).r*dt0;float ep=.62+vA.z*3.4+(a1.r-.5)*.5+(a2.r-.5)*.35+(a3.b-.5)*.22-vA.w*.62-tas*.75+dehors*.5+.22*smoothstep(uHW-2.,uHW,ao)-vB.y;float co=smoothstep(.30,.58,ep);
            vec3 nei=mix(vec3(.50,.54,.60),vec3(.80,.84,.90),smoothstep(.4,.95,ep))*(.9+.15*a3.r);vec3 sale=mix(c*.8,vec3(.25,.225,.20),.4);c=mix(mix(c*.75,sale,smoothstep(.05,.3,ep)*.7),nei,co);ru=mix(ru,.8,co);pe=mix(pe,vec2(a2.r-.5,a2.a-.5)*.7+vec2(a3.r-.5,a3.a-.5)*.3,co);hk*=1.-co;eau*=1.-co;}
          #endif
          vec3 V=normalize(P-cameraPosition);vec2 on=(texture2D(uBr,P.xz*.33+uT*.012).ra-.5)*.05+(texture2D(uBr,P.xz*1.3-uT*.03).ra-.5)*.035*pr;vec3 nE=normalize(vec3(on.x,1.,on.y)),rE=reflect(V,nE);
          float fr=.045+.955*pow(1.-clamp(dot(-V,nE),0.,1.),4.2);vec3 re=reflet(rE);
          #ifdef NEIGE
            re=mix(re,vec3(.42,.50,.58),.45);fr=mix(fr,.35,.4);
          #endif
          lueur=re*(fr*.92+.03)*eau;c=mix(c,c*vec3(.55,.50,.42)*.8,eau);
          // boue luisante : le ciel s'y devine au ras du sol
          float lu=(1.-eau)*(1.-hk)*smoothstep(.62,.30,ru)*(1.-vB.z*.6);lueur+=reflet(normalize(reflect(V,normalize(vec3(pe.x*.5,1.,pe.y*.5)))))*lu*(.03+.36*pow(1.-clamp(-V.y,0.,1.),5.));
          diffuseColor.rgb=c;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(clamp(ru,.12,1.),.05,eau);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(mix(normalize(N0+vec3(pe.x,0.,pe.y)*.85),nE,eau),0.)).xyz);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=lueur;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=1.-eau;');
    };
    m.customProgramCacheKey = () => 'boue-chemin' + hiver; return m;
  });

  function chemin(ctx, orn, plan) {
    const { T, HW, add, grp } = ctx, N = T.N, COLS = [], BLOC = 96;
    for (const e of [5.1, 4.7, 4, 3.3, 2.6, 1.9, 1.1, .45]) COLS.push(-HW - e); const n = Math.round(HW * 2 / (ctx.level() < 2 ? .6 : .36)); for (let k = 0; k <= n; k++) COLS.push(-HW + HW * 2 * k / n); for (const e of [.45, 1.1, 1.9, 2.6, 3.3, 4, 4.7, 5.1]) COLS.push(HW + e);
    const nc = COLS.length, H = new Float32Array(N * nc), O = new Float32Array(N * nc * 3), mat = matiereChemin(ctx.saison === 'hiver'), blocs = [];
    for (let i = 0; i < N; i++) for (let k = 0; k < nc; k++) { const q = orn.relief(i, COLS[k]), j = i * nc + k; H[j] = q.h; O[j * 3] = q.orn; O[j * 3 + 1] = q.herbe; O[j * 3 + 2] = q.zone; }
    // colonnes gardées au loin
    const larges = []; for (let k = 0; k < nc; k++) if (k < 8 ? k % 3 === 0 || k === 7 : k >= nc - 8 ? (nc - 1 - k) % 3 === 0 || k === nc - 8 : (k - 8) % 4 === 0) larges.push(k);
    const dejaI = {}, index = (m, cols, pas, i0) => { const cle = m + '/' + pas; if (dejaI[cle] && !T.open) return new THREE.BufferAttribute(dejaI[cle], 1); const I = []; for (let e = 0; e < m; e += pas) { const f = Math.min(m, e + pas); if (T.open && i0 + e <= T.coupe && i0 + f > T.coupe) continue; for (let c = 0; c < cols.length - 1; c++) { const a = e * nc + cols[c], b = e * nc + cols[c + 1], d = f * nc + cols[c], g = f * nc + cols[c + 1]; I.push(a, d, b, b, d, g); } } return new THREE.BufferAttribute(dejaI[cle] = new Uint16Array(I), 1); };
    const toutes = COLS.map((_, k) => k);
    for (let i0 = 0, m; i0 < N; i0 += m) {
      m = Math.min(BLOC, N - i0); if (T.open && i0 <= T.coupe && i0 + m > T.coupe) m = T.coupe + 1 - i0; // un tronçon n'enjambe jamais la coupure
      const nv = (m + 1) * nc, P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), A = new Float32Array(nv * 4), B = new Float32Array(nv * 4);
      for (let e = 0; e <= m; e++) { const i = (i0 + e) % N, ia = T.open && i === T.coupe + 1 ? i : (i + N - 1) % N, ib = T.open && i === T.coupe ? i : (i + 1) % N, hx = -T.TY[i], hy = T.TX[i]; for (let k = 0; k < nc; k++) {
        const j = e * nc + k, h = i * nc + k, off = COLS[k], ka = Math.max(0, k - 1), kb = Math.min(nc - 1, k + 1), gt = (H[i * nc + kb] - H[i * nc + ka]) / (COLS[kb] - COLS[ka]), gs = (H[ib * nc + k] + T.Z[ib] - H[ia * nc + k] - T.Z[ia]) / 2;
        P[j * 3] = T.X[i] + hx * off; P[j * 3 + 1] = T.Z[i] + H[h]; P[j * 3 + 2] = -(T.Y[i] + hy * off); const nX = -(gt * hx + gs * T.TX[i]), nY = -(gt * hy + gs * T.TY[i]), l = 1 / hyp(nX, nY, 1); Q[j * 3] = nX * l; Q[j * 3 + 1] = l; Q[j * 3 + 2] = -nY * l;
        A[j * 4] = off; A[j * 4 + 1] = i0 + e; A[j * 4 + 2] = H[h]; A[j * 4 + 3] = O[h * 3]; B[j * 4] = O[h * 3 + 1]; B[j * 4 + 1] = O[h * 3 + 2]; B[j * 4 + 2] = orn.pont[i]; B[j * 4 + 3] = plan.carriere ? 1 : 0; } }
      const g = geometrie({ position: [P, 3], normal: [Q, 3], va: [A, 4], vb: [B, 4] }), fin = index(m, toutes, 1, i0), gros = index(m, larges, 4, i0); g.setIndex(fin); g.computeBoundingSphere(); const q = add(g, mat); q.frustumCulled = true; if (Traces.brancher) Traces.brancher(q); q.name = 'chemin'; blocs.push({ q, g, fin, gros, x: g.boundingSphere.center.x, z: g.boundingSphere.center.z, etat: 1 });
    }
    // relief fin près des caméras, simple plus loin
    let suiv = 0; const maj = () => { const D = [34, 48, 80, 110][ctx.level()], cams = ctx.cameras(); for (const b of blocs) { let d = 1e9; for (const c of cams) d = Math.min(d, hyp(c.x - b.x, c.z - b.z)); const e = d < D + 48 ? 1 : 0; if (e !== b.etat) { b.etat = e; b.g.setIndex(e ? b.fin : b.gros); } b.q.visible = d < 1000; } };
    ctx.tick(t => { if (t > suiv || t < suiv - 1) { suiv = t + .2; maj(); } }); ctx.S.boue.chemin = blocs;
  }

  /* ================================ EAUX ================================ */
  const nappe = (nom, frag, o = {}) => garder(nom, () => { const m = new THREE.ShaderMaterial({ fog: false, transparent: !!o.transparent, depthWrite: !o.transparent, side: o.side || THREE.FrontSide, uniforms: {}, vertexShader: 'attribute vec3 fx;varying vec3 vW,vF;varying vec3 vN;void main(){vF=fx;vN=normal;vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}', fragmentShader: 'varying vec3 vW,vF,vN;\n' + GLSL + frag }); m.uniforms = uniformes(); return m; });
  function eaux(ctx, F) {
    const { add, T, r } = ctx, fin = '\n#include <encodings_fragment>\n';
    if (F.lac) {
      const { x, y, r: R, z } = F.lac, n = 40, P = [x, z, -y], I = [], K = [0, 0, 0], Nn = [0, 1, 0]; for (let k = 0; k <= n; k++) { const a = k / n * 6.28318; P.push(x + Math.cos(a) * (R * 1.25), z, -(y + Math.sin(a) * (R * 1.25))); Nn.push(0, 1, 0); K.push(1, 0, 0); if (k < n) I.push(0, k + 1, k + 2); }
      const m = add(geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(Nn), 3], fx: [new Float32Array(K), 3] }, new Uint16Array(I)), nappe('lac', `void main(){vec3 e=vW-cameraPosition;float d=length(e);vec3 v=e/d;vec2 p=vW.xz;
        vec2 o=(texture2D(uBr,p*.05+vec2(uT*.010,uT*.006)).ra-.5)*.5+(texture2D(uBr,p.yx*.17-vec2(uT*.02,uT*.011)).ar-.5)*.35;o*=mix(.13,.03,smoothstep(20.,200.,d));float ris=smoothstep(.55,.75,texture2D(uBr,p*.012+uT*.003).r);o*=.35+1.6*ris;
        vec3 n=normalize(vec3(o.x,1.,o.y)),q=reflect(v,n);float f=.04+.96*pow(1.-max(0.,dot(-v,n)),4.);vec3 re=reflet(q);re+=vec3(1.4,1.1,.7)*pow(max(0.,dot(q,uSol)),220.)*2.;
        vec3 c=mix(vec3(.028,.043,.034),re,f*.93);c=mix(c,vec3(.52,.60,.68)*(.8+.3*texture2D(uBr,p*.05).r),uNeigeB*.72);gl_FragColor=vec4(brumeB(c,d),1.);${fin}}`), { noRecv: 1 }); m.renderOrder = 1;
    }
    for (const t of F.torrents) { // ruban d'eau vive ; la cascade est le même ruban, à la verticale
      const P = [], Nn = [], K = [], I = [], L = t.P, nl = 7, rangs = []; let s = 0;
      for (let i = 0; i < L.length; i++) { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = hyp(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; if (i) s += hyp(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]);
        const suiv = L[i + 1]; rangs.push([L[i][0], L[i][1], L[i][2], nx, ny, s, 0]); if (suiv && L[i][2] - suiv[2] > 5) { const dz = L[i][2] - suiv[2], ux = (suiv[0] - L[i][0]), uy = (suiv[1] - L[i][1]); t.saut = { x: suiv[0], y: suiv[1], z: suiv[2], haut: dz, nx, ny }; for (let e = 0; e <= 9; e++) { const v = e / 9, q = .18 + .62 * Math.sqrt(v); rangs.push([L[i][0] + ux * q, L[i][1] + uy * q, L[i][2] - dz * v * v * .2 - dz * v * .8, nx, ny, s + dz * v * .55, 1]); } s += dz * .4; } }
      rangs.forEach(([x, y, z, nx, ny, s, c], i) => { for (let k = 0; k < nl; k++) { const u = k / (nl - 1) * 2 - 1, w = c ? 2.7 : 4.4 + bruit(s / 6, u * 2) * .8; P.push(x + nx * u * w, z + (c ? -.25 * u * u : (bruit(s * .7, u * 3) - .5) * .16) , -(y + ny * u * w)); Nn.push(0, 1, 0); K.push(u, s, c); if (i && k) { const a = (i - 1) * nl + k - 1, b = i * nl + k - 1; I.push(a, a + 1, b, b, a + 1, b + 1); } } });
      const m = add(geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(Nn), 3], fx: [new Float32Array(K), 3] }, new Uint16Array(I)), nappe('torrent', `void main(){vec3 e=vW-cameraPosition;float d=length(e);vec3 v=e/d;float ch=step(.5,vF.z);vec2 q=vec2(vF.x*1.1,vF.y*.16-uT*(ch>.5?1.15:.42));
        vec4 a=texture2D(uBr,q*vec2(.42,.55)),b=texture2D(uBr,q*vec2(1.3,1.1)+.37),g=texture2D(uBr,vec2(vF.x*2.7,q.y*(ch>.5?.35:1.9)));
        vec3 n=normalize(vec3(a.r-.5,2.6,b.r-.5));float f=.05+.95*pow(1.-max(0.,dot(-v,n)),4.);vec3 c=mix(vec3(.040,.062,.045),vec3(.11,.105,.062),a.a*.6);c=mix(c,reflet(reflect(v,n)),f*.8);
        float ec=smoothstep(.56,.84,a.g*.45+b.r*.35+g.g*.35)+.55*smoothstep(.72,.95,abs(vF.x)+.25*(b.a-.5));ec=mix(ec,.55+.75*g.g*b.g+.35*g.r,ch);ec=clamp(ec,0.,1.);
        c=mix(c,vec3(.80,.86,.86)*(.72+.35*g.r),ec);c=mix(c,vec3(.62,.72,.82)*(.75+.3*a.r),uNeigeB*.35);gl_FragColor=vec4(brumeB(c,d),1.);${fin}}`, { side: THREE.DoubleSide }), { noRecv: 1 }); m.renderOrder = 1; m.frustumCulled = true; m.geometry.computeBoundingSphere();
    }
    // écume et embruns au pied des cascades : panneaux doux
    const S = F.torrents.filter(t => t.saut).flatMap(t => Array.from({ length: 9 }, (_, k) => ({ x: t.saut.x + (r() - .5) * 6, y: t.saut.y + (r() - .5) * 6, z: t.saut.z + .5 + r() * 4, s: 2.5 + r() * 3.5, a: .30, v: 1 })));
    return S;
  }

  /* ================================ BRUME ET RAYONS ================================ */
  // Panneaux doux tournés vers la caméra (brume) ou dressés vers le soleil (rayons), un seul appel chacun
  const matBrume = () => garder('brume', () => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {}, vertexShader: `attribute vec4 g,k;varying vec2 q;varying float a,ph;uniform float uT;void main(){q=position.xy;ph=k.z;vec3 p=g.xyz,e=cameraPosition-p;p.x+=sin(uT*.05*(1.+k.y*8.)+ph)*(2.+3.*k.y);p.y+=k.y*.8*sin(uT*.9+ph);float d=length(e);vec3 u=normalize(cross(vec3(0.,1.,0.),e)),v=vec3(0.,1.,0.);
      p+=u*q.x*g.w+v*q.y*g.w*k.w;a=k.x*smoothstep(6.,34.,d)*smoothstep(420.,220.,d);if(k.y>.5)a=k.x*smoothstep(240.,120.,d);gl_Position=a>.003?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);}`,
    fragmentShader: `varying vec2 q;varying float a,ph;uniform sampler2D uBr;uniform vec3 uBrC;uniform float uT;void main(){float r=length(q);float n=texture2D(uBr,q*.21+vec2(ph+uT*.008,ph*.7)).r;float k=a*smoothstep(1.,.1,r)*smoothstep(.25,.75,n+.18*(1.-r));gl_FragColor=vec4(uBrC*1.12+.05,k);\n#include <encodings_fragment>\n}` }); m.uniforms = uniformes(); return m; });
  const matRayon = () => garder('rayon', () => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: {}, vertexShader: `attribute vec4 g,k;varying vec2 q;varying float a,ph;uniform float uT;uniform vec3 uSol;void main(){q=position.xy;ph=k.z;vec3 p=g.xyz+uSol*(q.y*.5+.5)*k.w,e=cameraPosition-p,u=normalize(cross(uSol,e));p+=u*q.x*g.w*(.75+.35*(q.y*.5+.5));
      float d=length(cameraPosition-g.xyz-uSol*k.w*.35),m=max(0.,dot(normalize(-e),uSol));a=k.x*(.55+1.5*m*m)*(.7+.3*sin(uT*.3+ph*9.))*smoothstep(8.,24.,d)*smoothstep(170.,95.,d);gl_Position=a>.003?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);}`,
    fragmentShader: `varying vec2 q;varying float a,ph;uniform sampler2D uBr;uniform float uT;void main(){float n=texture2D(uBr,vec2(q.x*.35+ph,ph*3.+uT*.004)).r;float b=(1.-q.x*q.x);float k=a*b*b*smoothstep(-1.,-.55,q.y)*smoothstep(1.,.1,q.y)*smoothstep(.28,.75,n);gl_FragColor=vec4(vec3(1.,.86,.60)*k,k);\n#include <encodings_fragment>\n}` }); m.uniforms = uniformes(); return m; });
  function panneaux(ctx, L, mat, ordre) {
    if (!L.length) return; const g = new THREE.InstancedBufferGeometry(), n = L.length, A = new Float32Array(n * 4), K = new Float32Array(n * 4); L.forEach((q, i) => { A.set([q.x, q.z, -q.y, q.s], i * 4); K.set([q.a, q.v || 0, TAB[i * 71 & 65535] * 6, q.k || .45], i * 4); });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('g', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('k', new THREE.InstancedBufferAttribute(K, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = ordre; m.userData.reflet = false; ctx.grp.add(m); ctx.tick(() => { const l = ctx.level(); g.instanceCount = l > 1 ? n : Math.floor(n * (l ? .4 : 0)); m.visible = l > 0; }); return m;
  }

  /* ================================ MORCEAUX ================================ */
  Decor.part('boue', 'terrain', 0, ctx => {
    // Places prises rangées par cases de 8 m : la forêt teste plus de 100 000 points, une liste à plat serait trop lente
    { const G = new Map(), K = 8, avant = ctx.libre, cle = (i, j) => i * 65536 + j; ctx.occupy = (x, y, r) => { for (let i = Math.floor((x - r) / K); i <= Math.floor((x + r) / K); i++) for (let j = Math.floor((y - r) / K); j <= Math.floor((y + r) / K); j++) { const k = cle(i, j), c = G.get(k); if (c) c.push(x, y, r); else G.set(k, [x, y, r]); } };
      ctx.libre = (x, y, r) => { for (let i = Math.floor((x - r) / K); i <= Math.floor((x + r) / K); i++) for (let j = Math.floor((y - r) / K); j <= Math.floor((y + r) / K); j++) { const c = G.get(cle(i, j)); if (c) for (let k = 0; k < c.length; k += 3) if ((c[k] - x) ** 2 + (c[k + 1] - y) ** 2 <= (c[k + 2] + r) ** 2) return false; } return avant(x, y, r); }; }
    const { T, HW, S, setGround, TH } = ctx, u = outils(), plan = faire_plan(T), F = champs(ctx, plan), orn = faire_ornieres(T, plan, F.ponts), R = terrain(ctx, F, plan);
    u.uSol.value.set(...TH.dir).normalize(); u.uBrC.value.set(TH.fog[0]).convertSRGBToLinear(); u.uBrD.value.set(TH.fog[1], TH.fog[2]); u.uHW.value = HW;
    setGround((x, y) => { const z = R.sol(x, y); F.proche(x, y); if (F.A.i < 0 || F.A.d > HW + 4.9) return z; const i = F.A.i; if (orn.pont[i] && F.A.d > HW) return z; return Math.max(z, F.A.zr + orn.relief(i, F.A.cote).h); });
    R.C.livre(ctx, matiereTerrain(), {}); const C = falaises(ctx, F, R, plan); C.livre(ctx, matiereTerrain(), { cast: true });
    const im = s => ((Math.round(s) % T.N) + T.N) % T.N;
    S.boue = { plan, F, zones: plan.zones, genre: (s, c) => { const v = (c > 0 ? plan.G : plan.D)[im(s)]; return v > .5 ? 1 : v < -.4 ? -1 : 0; }, ouvert: s => plan.O[im(s)], falaise: (s, c) => (c > 0 ? plan.FG : plan.FD)[im(s)], ponts: F.ponts, places: F.places, lac: F.lac, torrents: F.torrents, dEau: F.dEau, carriere: plan.carriere, relief: (i, o) => orn.relief(im(i), o).h, orn, dist: (x, y) => F.proche(x, y).d };
    if (F.lac) ctx.occupy(F.lac.x, F.lac.y, F.lac.r + 3); for (const t of F.torrents) for (let i = 0; i < t.P.length; i += 2) ctx.occupy(t.P[i][0], t.P[i][1], 4.6);
    // les falaises repoussent les objets
    for (let i = 0; i < T.N; i += 5) for (const [c, A] of [[1, plan.FG], [-1, plan.FD]]) if (A[i] > .8) ctx.occupy(T.X[i] - T.TY[i] * c * (HW + F.FAL + 2.4), T.Y[i] + T.TX[i] * c * (HW + F.FAL + 2.4), 4.3);
  });
  Decor.part('boue', 'route', 10, ctx => { const { S } = ctx; chemin(ctx, S.boue.orn, S.boue.plan); });

  Decor.part('boue', 'horizon', 20, ctx => {
    const { T, HW, S, r, at, ground } = ctx, B = S.boue, F = B.F, L = eaux(ctx, F), fin = T.open ? T.fin : T.N;
    // nappes de brume dans les creux et sous les arbres
    for (let k = 0; k < 46 * T.N / 2000; k++) { const a = at(r() * T.N, (r() < .5 ? 1 : -1) * (HW + 16 + r() * 60)); L.push({ x: a.x, y: a.y, z: ground(a.x, a.y) + 2.2 + r() * 2, s: 16 + r() * 18, a: .30, k: .2 + r() * .1 }); }
    if (B.lac) for (let k = 0; k < 7; k++) { const a = r() * 6.28; L.push({ x: B.lac.x + Math.cos(a) * B.lac.r * .5, y: B.lac.y + Math.sin(a) * B.lac.r * .5, z: B.lac.z + 1.4, s: 22 + r() * 16, a: .34, k: .1 }); }
    panneaux(ctx, L, matBrume(), 5);
    const Y = []; if (!B.carriere) for (let k = 0; k < 60 * T.N / 2000; k++) { const s = r() * T.N; if (B.ouvert(s) > .7) continue; const a = at(s, (r() - .5) * 2 * (HW + 16)); Y.push({ x: a.x, y: a.y, z: a.z - 1, s: .8 + r() * 1.7, a: .085 + r() * .07, k: 20 + r() * 9 }); } panneaux(ctx, Y, matRayon(), 6);
    // plaine au-delà des tuiles
    const E = 5200, z = F.zm + 60, a = F.x0 + 1, b = F.x0 + F.LX - 1, c = F.y0 + 1, d = F.y0 + F.LY - 1, P = [], N = [], K = []; for (const [x0, y0, x1, y1] of [[a - E, c - E, b + E, c], [a - E, d, b + E, d + E], [a - E, c, a, d], [b, c, b + E, d]]) for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y0], [x1, y1], [x0, y1]]) { P.push(x, z, -y); N.push(0, 1, 0); K.push(200, 0, 0, 0); }
    const m = ctx.add(geometrie({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], so: [new Float32Array(K), 4] }), matiereTerrain(), { noRecv: 1 }); m.frustumCulled = false;
  });

  /* ================================ CIEL ET MONTAGNES ================================ */
  let monts = null;
  function montagnes() { // vraie géométrie, attachée à la caméra
    if (monts) return monts; const NA = 720, NR = 22, P = new Float32Array((NA + 1) * (NR + 1) * 3), N = new Float32Array(P.length), I = [], Z = new Float32Array((NA + 1) * (NR + 1)), ray = j => 1350 + 1650 * j / NR;
    const crete = (x, y, n) => { let v = 0, a = .55, s = 0, w = 1; for (let k = 0; k < n; k++) { let b = 1 - Math.abs(bruit(x, y) * 2 - 1); b *= b; v += a * b * w; s += a; w = Math.min(1, b * 1.7); a *= .5; const t = x * 1.6 + y * 1.2 + 11.7; y = y * 1.6 - x * 1.2 + 5.9; x = t; } return v / s; };
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const a = i % NA / NA * 6.283185, R = ray(j), x = Math.cos(a) * R / 620, y = Math.sin(a) * R / 620, u = j / NR; Z[j * (NA + 1) + i] = -30 + (60 + 120 * fbm(x * 1.4 + 9, y * 1.4, 4)) * doux(0, .3, u) + crete(x + 31, y + 17, 5) * 760 * u * doux(.15, 1, u); }
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const k = j * (NA + 1) + i, a = i / NA * 6.283185, R = ray(j), c = Math.cos(a), s = Math.sin(a), dr = (Z[Math.min(NR, j + 1) * (NA + 1) + i] - Z[Math.max(0, j - 1) * (NA + 1) + i]) / (3300 / NR), da = (Z[j * (NA + 1) + (i + 1) % NA] - Z[j * (NA + 1) + (i + NA - 1) % NA]) / (R * 12.56637 / NA), x = -(dr * c - da * s), y = -(dr * s + da * c), l = 1 / hyp(x, y, 1); P.set([c * R, Z[k], -s * R], k * 3); N.set([x * l, l, -y * l], k * 3); if (i < NA && j < NR) I.push(k, k + NA + 1, k + 1, k + 1, k + NA + 1, k + NA + 2); }
    return monts = geometrie({ position: [P, 3], normal: [N, 3] }, Uint32Array.from(I));
  }
  Decor.part('boue', 'ciel', 30, ctx => {
    const { add, S, T, grp, r, tick } = ctx, fin = '\n#include <encodings_fragment>\n', u = outils(); u.uBas = u.uBas || { value: 0 }; u.uBas.value = S.boue.F.zm;
    const v = add(new THREE.SphereGeometry(2800, 40, 24), garder('voute', () => { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);gl_Position.z=gl_Position.w*.999999;}', fragmentShader: 'varying vec3 vD;\n' + GLSL + `void main(){vec3 d=normalize(vD);vec3 c=ciel(d);
      vec3 ux=normalize(cross(vec3(0.,1.,0.),uSol)),uy=cross(uSol,ux);vec2 so=vec2(dot(d,ux),dot(d,uy));float ds=length(so),an=atan(so.y,so.x);
      // rayons entre les nuages
      if(dot(d,uSol)>0.){float ra=texture2D(uBr,vec2(an*.42,uT*.002+.2)).r*.6+texture2D(uBr,vec2(an*1.3,.7-uT*.0025)).a*.4;c+=vec3(.95,.80,.52)*smoothstep(.45,.85,ra)*exp(-ds*2.4)*smoothstep(.02,.12,ds)*.42;}
      gl_FragColor=vec4(mix(c,uBrC,smoothstep(.05,-.02,d.y)),1.);${fin}}` }); m.uniforms = uniformes(); return m; }), { noRecv: 1 }); v.renderOrder = -9; v.frustumCulled = false; v.userData.reflet = false;
    const m = add(montagnes(), garder('monts', () => { const q = new THREE.ShaderMaterial({ fog: false, vertexShader: 'uniform float uBas;varying vec3 vW,vN;varying float vY;void main(){vY=position.y;vN=normal;vW=vec3(position.x+cameraPosition.x,position.y+uBas,position.z+cameraPosition.z);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}', fragmentShader: 'varying vec3 vW,vN;varying float vY;\n' + GLSL + `void main(){vec3 n=normalize(vN),e=vW-cameraPosition;float d=length(e);vec4 b=texture2D(uBr,vec2(e.x+e.z,vY*.6)*.0023),g=texture2D(uBr,vec2(e.x-e.z,vY*.35)*.012),h=texture2D(uBr,e.xz*.05);
      vec3 c=mix(vec3(.020,.038,.022),vec3(.055,.085,.035),g.r*.6+h.r*.4);c=mix(c,vec3(.28,.13,.03)*(.5+h.r),uAutB*smoothstep(.45,.7,b.a)*.7);float ro=smoothstep(.72,.52,n.y+(g.g-.4)*.3)+smoothstep(230.,330.,vY+b.r*120.-60.);c=mix(c,vec3(.17,.17,.165)*(.6+.8*g.g),clamp(ro,0.,1.));
      float ne=smoothstep(330.,430.,vY+b.r*160.-80.)*smoothstep(.45,.7,n.y+(g.r-.5)*.4);ne=max(ne,uNeigeB*smoothstep(.45,.7,n.y+(g.r-.5)*.4)*.85);c=mix(c,vec3(.72,.76,.80),ne);
      n=normalize(n+vec3(g.r-.5,0.,g.a-.5)*.8);float so=smoothstep(.40,.68,texture2D(uBr,e.xz*.00035+uT*.0006).r);float l=max(0.,dot(n,uSol));c=c*(vec3(2.5,2.1,1.45)*l*so+vec3(.42,.50,.58)*(.6+.4*n.y));
      float a=smoothstep(500.,3400.,d)*.80+.10;float na=texture2D(uBr,vec2(atan(e.z,e.x)*1.3+uT*.0012,vY*.0016)).r;a=max(a,exp(-max(0.,vY-40.)/70.)*.95);a=max(a,smoothstep(.55,.78,na)*smoothstep(360.,120.,vY)*.75);
      vec3 ai=uBrC*mix(vec3(1.),vec3(1.22,1.10,.90),pow(max(0.,dot(normalize(e.xz),normalize(uSol.xz))),2.));gl_FragColor=vec4(mix(c,ai,clamp(a,0.,1.)),1.);${fin}}` }); q.uniforms = { ...uniformes(), uBas: u.uBas }; return q; }), { noRecv: 1 }); m.renderOrder = -6; m.frustumCulled = false;
  });

  /* ================================ FORÊT ================================ */
  // Arbres très simples pour les versants éloignés : un étage de branches = un cône déchiqueté
  function sapinLoin() {
    const q = Sim.rng(5), P = [], C = [], bas = new THREE.Color('#0a180a').convertSRGBToLinear(), haut = new THREE.Color('#25431c').convertSRGBToLinear(), n = 7;
    for (let e = 0; e < 4; e++) { const y = 1.6 + e * 3.1, R = 2.7 - e * .58, y2 = y + 5.2 - e * .35, a0 = q() * 6; for (let k = 0; k < n; k++) { const f = j => { const a = a0 + (j % n) / n * 6.28318, w = R * (.78 + .44 * TAB[(j % n) * 91 + e * 7]); return [Math.cos(a) * w, y - .7 * TAB[(j % n) * 17 + e], Math.sin(a) * w]; }; P.push(...f(k), 0, y2, 0, ...f(k + 1)); for (const c of [bas, haut, bas]) C.push(c.r, c.g, c.b); } }
    return peindre(P, C);
  }
  function rondLoin() {
    const P = [], C = [], bas = new THREE.Color('#0d1e08').convertSRGBToLinear(), haut = new THREE.Color('#42621f').convertSRGBToLinear(), tronc = new THREE.Color('#2e2a1c').convertSRGBToLinear(), c = new THREE.Color();
    for (const [x, y, z, R, d] of [[0, 10.4, 0, 3.5, 1], [2.3, 7.7, .9, 2.7, 0], [-1.5, 7.3, -1.9, 2.7, 0], [-1.1, 7.0, 2.1, 2.5, 0]]) { // plusieurs touffes, comme un vrai houppier
      const g = new THREE.IcosahedronGeometry(1, d), p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const k = .72 + .6 * bruit(p[i] * 2.7 + 9 + x, p[i + 1] * 2.5 + p[i + 2] * 1.9 + 5); P.push(x + p[i] * k * R, y + p[i + 1] * k * R * .95, z + p[i + 2] * k * R); c.copy(bas).lerp(haut, borne((P[P.length - 2] - 5) / 8 + p[i + 1] * .3, 0, 1)); C.push(c.r, c.g, c.b); } g.dispose(); }
    for (let k = 0; k < 3; k++) { const a = k * 2.094, b = a + 2.094, t = (h, w, q) => { P.push(Math.cos(q) * w, h, Math.sin(q) * w); C.push(tronc.r, tronc.g, tronc.b); }; t(-1, .42, a); t(7, .3, a); t(-1, .42, b); t(-1, .42, b); t(7, .3, a); t(7, .3, b); } return peindre(P, C);
  }
  function peindre(P, C) { // géométrie prête pour Decor.matter()
    const n = P.length / 3, g = new THREE.BufferGeometry(), A = new Float32Array(n * 4); for (let i = 0; i < n; i++) { A[i * 4 + 1] = 1; A[i * 4 + 2] = .9; } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    // normales relevées : lumière douce de feuillage
    const N = g.attributes.normal.array; for (let i = 0; i < N.length; i += 3) { const y = N[i + 1] + .35, l = 1 / hyp(N[i], y, N[i + 2]); N[i] *= l; N[i + 1] = y * l; N[i + 2] *= l; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aux', new THREE.BufferAttribute(A, 4)); g.setAttribute('lim', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('wind', new THREE.BufferAttribute(new Float32Array(n), 1)); return g;
  }
  Decor.part('boue', 'flore', 80, ctx => {
    const { T, HW, S, r, ground, libre, occupy, many } = ctx, B = S.boue, F = B.F, { foret, tapis, semer, nuance, TOUR } = Flore, loin = (x, y, d) => F.proche(x, y).d >= Math.min(d, 38), N = T.N, long = N / 2000, car = B.carriere, sais = ctx.saison;
    const cedre = [], sapin = [], hetre = [], buisson = [], petit = [];
    // ouverture de la vue vers le lac et les places dégagées
    const versLac = (x, y) => B.lac && hyp(x - B.lac.x, y - B.lac.y) < B.lac.r + 34;
    const leger = ctx.level() < 2, vise = (car ? 620 : leger ? 1650 : 2900) * long;
    for (let k = 0; k < vise * 7 && cedre.length + sapin.length + hetre.length < vise; k++) {
      const s = Math.floor(r() * N), c = r() < .5 ? 1 : -1, e = (car ? 30 : 4.6) + 62 * r() ** 1.45, x = T.X[s] - T.TY[s] * c * (HW + e) + (r() - .5) * 3, y = T.Y[s] + T.TX[s] * c * (HW + e) + (r() - .5) * 3, ouv = B.ouvert(s);
      if (ouv > .5 && e < 26 + 14 * bruit(x / 20, y / 20) && r() < .94 || versLac(x, y) && r() < .86 || !loin(x, y, HW + 4.4) || !libre(x, y, 1.6)) continue;
      const u = bruit(x / 55 + 3, y / 55) + (r() - .5) * .5, q = { x, y, z: ground(x, y) - .25, h: r() * TOUR, s: 1.05 + r() * .65, c: nuance(r, 1.2) }; q.sy = q.s * (1 + r() * .35);
      if (u > .52) { q.s = .95 + r() * .45; q.sy = q.s * (.95 + r() * .3); if (!loin(x, y, HW + 1.4 + 2.9 * q.s)) continue; hetre.push(q); } else { if (!loin(x, y, HW + 1 + 2.7 * q.s)) { q.s *= .6; q.sy *= .55; if (!loin(x, y, HW + 1 + 2.7 * q.s)) continue; } (u < .3 ? sapin : cedre).push(q); }
      occupy(x, y, 1.1);
    }
    // au-delà des deux bouts d'une course en ligne : la forêt se referme
    if (T.open) for (const [i, d] of [[T.coupe, 1], [T.coupe + 1, -1]]) for (let k = 0, n = 0; k < 900 && n < 110; k++) { const u = 17 + 62 * r(), v = (r() - .5) * 130, x = T.X[i] + T.TX[i] * d * u - T.TY[i] * v, y = T.Y[i] + T.TY[i] * d * u + T.TX[i] * v; if (!loin(x, y, HW + 7) || !libre(x, y, 1.6)) continue; n++; const q = { x, y, z: ground(x, y) - .25, h: r() * TOUR, s: 1.05 + r() * .6, c: nuance(r, 1.2) }; q.sy = q.s * (1 + r() * .3); (r() < .4 ? cedre : r() < .5 ? sapin : hetre).push(q); occupy(x, y, 1.1); }
    for (let k = 0; k < 3000 && petit.length < 260 * long * (car ? .3 : 1); k++) { const a = ctx.at(r() * N, (r() < .5 ? 1 : -1) * (HW + 4.6 + r() * 26)), t = .16 + r() * .24; if (!loin(a.x, a.y, HW + 3.4 + t * 2.7) || !libre(a.x, a.y, .8)) continue; petit.push({ x: a.x, y: a.y, z: ground(a.x, a.y) - .08, s: t, sy: t * (.8 + r() * .5), h: r() * TOUR, c: nuance(r, 1.3).multiplyScalar(1.15) }); }
    for (let k = 0; k < 4000 && buisson.length < 330 * long * (car ? .4 : 1); k++) { const a = ctx.at(r() * N, (r() < .5 ? 1 : -1) * (HW + 3.7 + r() * r() * 26)); if (!loin(a.x, a.y, HW + 3.4) || !libre(a.x, a.y, .7)) continue; buisson.push({ x: a.x, y: a.y, z: ground(a.x, a.y) - .08, s: .55 + r() * .75, h: r() * TOUR, c: nuance(r, 1.4) }); }
    sapin.push(...petit); Flore.demandes(ctx, { buisson, epicea: sapin, hetre });
    foret(ctx, 'cedre', cedre, { n1: 6, D1: 34, D2: 78, D3: 140, n2: 30, ombres: 12, balance: .09 }); foret(ctx, 'epicea', sapin, { n1: 5, D1: 30, D2: 70, D3: 140, n2: 26, ombres: 12, balance: .09 });
    foret(ctx, 'hetre', hetre, { n1: 5, D1: 36, D2: 88, D3: 160, n2: 26, ombres: 12, balance: .1 }); foret(ctx, 'buisson', buisson, { n1: 6, D1: 20, D2: 44, n2: 26, ombres: 0, balance: .4 });
    // versants éloignés
    const L1 = [], L2 = [], nb = Math.min(9000, 5200 * Math.sqrt(long)) * (leger ? .35 : 1); for (let k = 0; k < nb * 3 && L1.length + L2.length < nb; k++) { const x = F.x0 + 20 + r() * (F.LX - 40), y = F.y0 + 20 + r() * (F.LY - 40), d = F.lire(F.dist, x, y); if (d < (car ? 118 : 58) + HW + r() * 14 || d > 430 && r() < .4 || B.lac && hyp(x - B.lac.x, y - B.lac.y) < B.lac.r + 5 || B.dEau(x, y) < 7 || versLac(x, y) && r() < .5) continue; const u = bruit(x / 90 + 7, y / 90) + (r() - .5) * .35, t = .9 + r() * .7, v = .75 + r() * .5; (u > .56 ? L2 : L1).push({ x, y, z: ground(x, y) - .6, h: r() * TOUR, s: t * (u > .56 ? .9 : 1), sy: t * (.9 + r() * .35), c: new THREE.Color(v * (1 + (r() - .5) * .25), v, v * .95) }); }
    const f = Flore.garde, m = Decor.matter(); many(sapinLoin(), m, L1); if (sais === 'hiver') for (const q of L2) q.c.setRGB(.9, .62, .75); many(rondLoin(), m, L2);
    // sous-bois et herbes
    const sol = (x, y) => ground(x, y) - .03, vert = (e, r, x, y) => { const v = .8 + r() * .4, j = r() ** 2 * .6 + .12 * Math.sin(x * .1 + y * .07); return new THREE.Color(v * (1 + j), v, v * (.92 - j * .3)); };
    f.hB ||= Flore.herbe(Sim.rng(24), 10, .5, .36, .04, 3, '#1c2f0e', '#5f8034', 1); f.hBL ||= Flore.herbe(Sim.rng(25), 11, .6, .62, .066, 2, '#1c2f0e', '#55752f'); f.hM ||= Flore.herbe(Sim.rng(26), 12, .2, .3, .024, 2, '#26320f', '#6d8a3a', 0); f.foB ||= Flore.fougere(Sim.rng(27)); f.liB ||= Flore.litiere(Sim.rng(28), 22, .9); f.roB ||= Flore.rocher(Sim.rng(29), 3, 3); f.flB ||= Flore.fleurs(Sim.rng(30), 4, .4, 6, .075);
    const D = (car ? .25 : 1) * (leger ? .35 : 1); tapis(ctx, 'herbeB', f.hB, semer(ctx, loin, 46000 * long * D, { min: .7, max: 11, conc: 1.6, s: [.7, .6], h: [.55, .8], z: sol, couleur: vert }), 46, 4600);
    tapis(ctx, 'herbeBL', f.hBL, semer(ctx, loin, 21000 * long * D, { min: 1.4, max: 32, conc: 1.2, s: [.9, .8], h: [.7, .7], z: sol, couleur: vert }), 105, 2900);
    if (!car) tapis(ctx, 'fougeresB', f.foB, semer(ctx, loin, (leger ? 5000 : 13000) * long, { min: 2.6, max: 22, conc: 1.15, s: [.8, .9], bosquet: 2, seuil: -.35, z: sol, couleur: (e, r) => sais === 'automne' ? new THREE.Color(1.9 + r(), .95, .6) : nuance(r, 1.5) }), 46, 420);
    tapis(ctx, 'fleursB', f.flB, semer(ctx, loin, 9000 * long * D, { min: .9, max: 12, conc: 1.2, s: [.8, .6], bosquet: 4, seuil: .4, z: sol, couleur: (e, r) => r() < .55 ? new THREE.Color(.9, .9, .86) : r() < .5 ? new THREE.Color(.75, .55, .06) : new THREE.Color(.32, .2, .6) }), 38, 420);
    if (!car) tapis(ctx, 'litiere', f.liB, semer(ctx, loin, (leger ? 4000 : 9000) * long, { min: .4, max: 14, conc: 1.2, s: [.8, .6], z: (x, y) => ground(x, y) + .02, couleur: (e, r) => nuance(r, 1) }), 38, 340);
    tapis(ctx, 'rochersB', f.roB, semer(ctx, loin, (car ? 2200 : 1500) * long, { min: 3.4, max: 34, conc: 1.5, s: [.3, 1], z: (x, y) => ground(x, y) - .12, couleur: (e, r) => { const v = car ? 1.5 + r() * .5 : .75 + r() * .45; return new THREE.Color(v, v * .98, v * (car ? .84 : .98)); } }), 90, 60, { incline: 1, rough: .85 });
    // herbe courte entre les ornières
    const P = [], C = []; for (let i = 0; i < N; i++) for (let k = 0; k < 7; k++) { if (B.orn.her[i] < .35 || r() > B.orn.her[i] * (car ? .25 : 1)) continue; const o = B.orn.c1[i] + (r() + r() - 1) * .62, h = B.orn.relief(i, o); if (h.herbe < .3 || h.zone) continue; const a = ctx.at(i, o), g = .6 + r() * .7; P.push(a.x + (r() - .5), a.y + (r() - .5), a.z + h.h - .02, r() * TOUR, g, g * (.5 + r() * .6)); const c = vert(0, r, a.x, a.y); C.push(c.r, c.g, c.b); }
    tapis(ctx, 'herbeM', f.hM, { P, C }, 48, 1500);
  });

  return { tint, cylindre, matiere, GLSL, TERRE, SOL, uniformes, ZONE, bruit, fbm, outils, matiereTerrain, panneaux, matBrume, geometrie, Carreaux };
})();
