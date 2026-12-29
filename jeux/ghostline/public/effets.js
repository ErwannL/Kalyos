/* Effets en volume : fumée, brume d'eau, poussière, feuilles, traces de pneus, étincelles, éclats, flammes,
   poudreuse, paquets de neige et buée en hiver, traînées des feux, filets d'air des ailerons, gerbes d'eau, sable, braises, ondes de choc, flashs du public,
   confettis et feux d'artifice ; boue (gerbes, mottes, voile), gués, terre sèche, décollages et réceptions. 9 appels de dessin au plus.
   env : { scene, small, zT(x, y), model() -> modèle de voiture courant, theme(), level() }
   Principe : le JavaScript n'écrit une particule qu'à sa naissance ; tout son mouvement (freinage de l'air,
   rebonds, rotation, lumière) est ensuite calculé par la carte graphique à partir de l'heure uT. */
const Effets = env => {
  const { scene, zT, small } = env;
  const alea = (a, b) => a + Math.random() * (b - a), signe = () => Math.random() < .5 ? -1 : 1;
  const borne = (x, a, b) => Math.max(a, Math.min(b, x)), choisir = l => l[Math.random() * l.length | 0];
  const teinte = h => { const c = new THREE.Color(h).convertSRGBToLinear(); return [c.r, c.g, c.b]; };
  const NV = small ? 420 : 1100, NE = small ? 800 : 2600, NF = small ? 560 : 1400, NC = small ? 170 : 720, NT = small ? 1400 : 3200;
  const NFLAMME = 20, NTRAIN = small ? 3 : 8, PAS = 22, PHARES = 4, NL = 4 + PHARES; // NL : lampes qui éclairent la fumée
  let heure = 1, chauffe = 4, nuit = 0, soir = 0; // soir : soleil couchant (canyon)
  const calme = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- textures calculées ---------- */
  // Bruit 3D périodique (16 cases), interpolé en douceur
  const reseau = (() => { const r = Sim.rng(77), a = new Float32Array(4096); for (let i = 0; i < 4096; i++) a[i] = r(); return a; })();
  function bruit(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let u = x - X, v = y - Y, w = z - Z;
    u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
    const a = X & 15, b = X + 1 & 15, c = (Y & 15) << 4, d = (Y + 1 & 15) << 4, e = (Z & 15) << 8, f = (Z + 1 & 15) << 8, R = reseau;
    const p = R[a + c + e] * (1 - u) + R[b + c + e] * u, q = R[a + d + e] * (1 - u) + R[b + d + e] * u;
    const r = R[a + c + f] * (1 - u) + R[b + c + f] * u, s = R[a + d + f] * (1 - u) + R[b + d + f] * u;
    return (p * (1 - v) + q * v) * (1 - w) + (r * (1 - v) + s * v) * w;
  }
  const image = (d, w, h, rep) => {
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
  };
  /* Quatre bouffées de fumée calculées en volume. Pour chacune : ce qu'on voit quand la lumière vient de droite,
     gauche, haut, bas (texture A), de face, de dos (texture B) et l'opacité (B.b). */
  function bouffees() {
    const n = 48, D = 20, L = n * 2, A = new Uint8Array(L * L * 4), B = new Uint8Array(L * L * 4), N = n * n * D, den = new Float32Array(N);
    const lum = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(N)), pasX = 2 / n, pasZ = 2 / D, SIG = 4.6;
    const eclat = t => .74 * Math.exp(-t * SIG) + .26 * Math.exp(-t * SIG * .2);
    for (let v = 0; v < 4; v++) {
      const ox = v * 3.7, oy = v * 5.3 + .4;
      for (let k = 0, i = 0; k < D; k++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
        const X = (x + .5) * pasX - 1, Y = (y + .5) * pasX - 1, Z = (k + .5) * pasZ - 1, r = Math.sqrt(X * X + Y * Y + Z * Z);
        if (r > .97) { den[i] = 0; continue; }
        let b = 0, a = .5; for (let o = 0, f = 1.7; o < 3; o++, f *= 2.1, a *= .5) b += a * (1 - Math.abs(2 * bruit(X * f + ox, Y * f + oy, Z * f + 7) - 1));
        den[i] = borne((.6 - r) * 2.3 + (b - .5) * 2.4, 0, 1) * Math.min(1, (.97 - r) * 6);
      }
      const cumul = (t, debut, pas, nb, h) => { let s = 0; for (let j = 0, i = debut; j < nb; j++, i += pas) { s += den[i] * h * .5; t[i] = eclat(s); s += den[i] * h * .5; } };
      for (let k = 0; k < D; k++) for (let j = 0; j < n; j++) {
        const l = k * n * n + j * n, c = k * n * n + j;
        cumul(lum[0], l + n - 1, -1, n, pasX); cumul(lum[1], l, 1, n, pasX); cumul(lum[2], c + n * (n - 1), -n, n, pasX); cumul(lum[3], c, n, n, pasX);
      }
      for (let j = 0; j < n * n; j++) { cumul(lum[4], j + n * n * (D - 1), -n * n, D, pasZ); cumul(lum[5], j, n * n, D, pasZ); }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let T = 1; const s = [0, 0, 0, 0, 0, 0];
        for (let k = D - 1; k >= 0; k--) { const i = k * n * n + y * n + x, d = den[i]; if (!d) continue; const e = 1 - Math.exp(-d * pasZ * SIG); for (let q = 0; q < 6; q++) s[q] += T * e * lum[q][i]; T *= 1 - e; }
        const al = 1 - T, o = ((y + (v >> 1) * n) * L + x + (v & 1) * n) * 4, f = q => 255 * (al > .02 ? Math.min(1, s[q] / al) : .6);
        A[o] = f(0); A[o + 1] = f(1); A[o + 2] = f(2); A[o + 3] = f(3); B[o] = f(4); B[o + 1] = f(5); B[o + 2] = al * 255; B[o + 3] = 255;
      }
    }
    return [image(A, L, L), image(B, L, L)];
  }
  const [texA, texB] = bouffees();
  const texN = (() => {
    const n = 128, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
      let s = 0, a = .5; for (let o = 0, f = 16 / n; o < 3; o++, f *= 2, a *= .5) s += a * bruit(x * f, y * f, c * 3.3 + o * 1.7);
      d[(y * n + x) * 4 + c] = borne((s / .875 - .5) * 1.7 + .5, 0, 1) * 255;
    }
    return image(d, n, n, true);
  })();

  /* ---------- lumière commune à tous les effets ---------- */
  const v3 = () => ({ value: new THREE.Vector3() }), v4s = n => ({ value: Array.from({ length: n }, () => new THREE.Vector4()) });
  const U = {
    uT: { value: 1 }, uA: { value: texA }, uB: { value: texB }, uN: { value: texN }, uSol: v3(), uSolC: v3(), uHaut: v3(), uBas: v3(), uNeon: { value: 0 },
    uPh: v4s(PHARES), uPhD: v4s(PHARES), uFeu: { value: new THREE.Vector4(0, -500, 0, 1) }, uFeuC: v3(), uBo: { value: new THREE.Vector4(0, 0, 0, 0) }, uBoD: { value: new THREE.Vector4(1, 0, 0, 0) }, uBoT: v3(), uTr: { value: new THREE.Vector4(2.6, .10, .07, 0) }, uDa: { value: new THREE.Vector4() }, uDb: { value: new THREE.Vector4() }, uFogC: { value: new THREE.Color() }, uFog: { value: new THREE.Vector2(1e5, 2e5) },
    // profondeur de la scène (qualités 2 et 3) : la fumée se fond dans les murs, les lumières brèves éclairent vraiment la route. uZi : 1 / largeur, 1 / hauteur, plan proche, plan lointain (0 : pas de profondeur)
    uZ: { value: null }, uZi: { value: new THREE.Vector4() },
  };
  // lampe(i, P, sens, couleur) : 0 soleil ou lune, 1-2 néons, puis phares et feux des voitures les plus proches, enfin une lampe libre (feux de départ, bouquet, flamme)
  const LUM = `
    uniform float uT,uNeon;uniform vec3 uSol,uSolC,uHaut,uBas;uniform vec4 uPh[${PHARES}],uPhD[${PHARES}],uFeu;uniform vec3 uFeuC;
    void lampe(int i,vec3 P,out vec3 l,out vec3 c){
      if(i==0){l=uSol;c=uSolC;return;}
      if(i==${3 + PHARES}){vec3 f=uFeu.xyz-P;float r=length(f)+.01;l=f/r;c=uFeuC/(1.+r*r*uFeu.w);return;}
      if(i<3){
        float a=P.x*.031+P.z*.043,s=i==1?1.:-1.;l=normalize(vec3(cos(a)*s,.45,sin(a)*s));
        float m=.5+.5*sin(P.x*.075-P.z*.09+s);
        c=uNeon*(i==1?mix(vec3(1.,.08,.42),vec3(1.,.36,.1),m*m):mix(vec3(.06,.62,1.),vec3(.35,.16,1.),m));return;
      }
      vec4 p=uPh[i-3],d=uPhD[i-3];vec3 q=P-p.xyz;float av=dot(q,d.xyz);
      if(av>0.){float r=length(q-d.xyz*1.9)+.01;l=(p.xyz+d.xyz*1.9-P)/r;c=p.w*vec3(1.,.86,.62)*1.2*smoothstep(.78,.97,dot(-l,d.xyz))*smoothstep(.2,2.,r)/(1.+.02*r*r);}
      else{vec3 f=p.xyz-d.xyz*2.1-P;float r=length(f)+.01;l=f/r;c=p.w*vec3(1.,.06,.035)*(.3+d.w*.8)/(1.+r*r*.7);}
    }`;
  const BROUILLARD = 'uniform vec3 uFogC;uniform vec2 uFog;\nfloat brume(float d){return smoothstep(uFog.x,uFog.y,d);}\n';
  /* Distance de la caméra au décor derrière ce point, le long du regard d (normé) ; 1e5 sans profondeur disponible */
  const FOND = `
    uniform highp sampler2D uZ;uniform highp vec4 uZi;
    float fond(vec3 d){
      if(uZi.w<=0.)return 1e5;
      float z=uZi.z*uZi.w/(uZi.w-(uZi.w-uZi.z)*texture2D(uZ,gl_FragCoord.xy*uZi.xy).r);
      return z/max(-dot(d,vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)),.05);
    }`;
  const VOL = `
    vec3 vol(vec3 p,vec3 v,float t,float k,float g,out vec3 w){
      k=max(k,.01);float e=exp(-k*t);vec3 b=vec3(0.,g/k,0.);w=(v+b)*e-b;return p+(v+b)*(1.-e)/k-b*t;
    }
    // chute avec 4 rebonds sur le sol gz ; rot : tours accumulés, ralentis à chaque rebond
    vec3 rebond(vec3 p,vec3 v,float t,float e,float gz,out vec3 w,out float rot){
      float h=max(p.y-gz,0.),q=1.;rot=0.;p.y=gz;bool vole=false;
      for(int i=0;i<4;i++){
        float ti=(v.y+sqrt(v.y*v.y+19.62*h))/9.81;if(t<ti){vole=true;break;}
        p.xz+=v.xz*ti;v.y=(9.81*ti-v.y)*e;v.xz*=.6;h=0.;t-=ti;rot+=ti*q;q*=.62;
      }
      if(!vole){w=vec3(0.);return p;}
      rot+=t*q;w=v-vec3(0.,9.81*t,0.);return p+vec3(v.x*t,h+v.y*t-4.905*t*t,v.z*t);
    }
    vec3 tourne(vec3 v,vec3 a,float r){float c=cos(r),s=sin(r);return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c);}`;
  // Objets pleins : éclairage simple mais avec les mêmes lampes que la fumée
  const PLEIN = `
    vec3 eclaire(vec3 P,vec3 N,vec3 V,vec3 c,float metal){
      vec3 s=mix(uBas,uHaut,N.y*.5+.5)*c,l,k;
      for(int i=0;i<${NL};i++){lampe(i,P,l,k);float d=dot(N,l);s+=k*(c*(max(d,0.)+.25*max(-d,0.))+metal*pow(max(dot(N,normalize(l+V+1e-6)),0.),40.)*1.6);}
      return s;
    }`;

  /* ---------- réserves de particules ---------- */
  const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  // Qualité basse (rendu direct en sRGB) : la couleur est convertie avant d'être multipliée par l'opacité, et un peu assombrie faute de correction des tons
  const FIN = `
    #include <sortie_saine>
    if(linearToOutputTexel(vec4(.5)).r>.6){
      float op=max(max(gl_FragColor.a,1e-4),max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));gl_FragColor.rgb=linearToOutputTexel(vec4(min(gl_FragColor.rgb/op*.66,vec3(1.)),1.)).rgb*op;
    }
    }`;
  const matiere = (vs, fs, o = {}) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: fs.replace(/}\s*$/, FIN), ...o });
  const reserves = [];
  /* n places en anneau, 5 vec4 par particule : iP (position, naissance), iV (vitesse, durée), iS, iG, iC (selon le type).
     L'anneau est rempli à reculons : derrière une voiture, les plus vieilles (proches de la caméra) passent ainsi devant. */
  function reserve(n, base, mats, ordre) {
    const a = new Float32Array(n * 20), buf = new THREE.InstancedInterleavedBuffer(a, 20, 1), g = new THREE.InstancedBufferGeometry();
    buf.setUsage(THREE.DynamicDrawUsage); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    ['iP', 'iV', 'iS', 'iG', 'iC'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = n;
    const mesh = mats.map((m, i) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = ordre[i]; q.visible = false; scene.add(q); return q; });
    let i = 0, lo = n, hi = -1, fin = 0;
    const r = {
      mesh,
      // naissance d'une particule ; retard : secondes avant son apparition
      ne(x, y, z, vx, vy, vz, vie, s0, s1, s2, s3, g0, g1, g2, g3, c0, c1, c2, c3, retard = 0) {
        r.envoye(); i = (i || n) - 1; let o = i * 20; a[o++] = x; a[o++] = y; a[o++] = z; a[o++] = heure + retard; a[o++] = vx; a[o++] = vy; a[o++] = vz; a[o++] = vie;
        a[o++] = s0; a[o++] = s1; a[o++] = s2; a[o++] = s3; a[o++] = g0; a[o++] = g1; a[o++] = g2; a[o++] = g3; a[o++] = c0; a[o++] = c1; a[o++] = c2; a[o] = c3;
        if (i < lo) lo = i; if (i > hi) hi = i; fin = Math.max(fin, heure + retard + vie);
      },
      image() {
        r.envoye();
        const vu = heure < fin || chauffe > 0; mesh.forEach(m => { m.visible = vu && !m.userData.cache; });
        if (hi >= 0 && vu) { buf.updateRange.offset = lo * 20; buf.updateRange.count = (hi - lo + 1) * 20; buf.needsUpdate = true; sale = true; }
      },
      // la carte graphique a reçu la zone modifiée (three remet count à -1) : on repart de zéro
      envoye() { if (sale && buf.updateRange.count === -1) { lo = n; hi = -1; sale = false; } },
      vide() { a.fill(0); fin = 0; lo = 0; hi = n - 1; sale = false; },
    };
    let sale = false; reserves.push(r); return r;
  }
  const ATTR = 'attribute vec4 iP,iV,iS,iG,iC;\n', MORT = 'gl_Position=vec4(0.,0.,2.,1.);';
  const carre = new THREE.PlaneGeometry(2, 2);

  /* ---------- volutes : fumée, brume, poussière, lueurs ----------
     iS : rayon au début, à la fin, graine, opacité. iG : sol, lueur (1 = additive, 2 = anneau additif, 3 = lumière posée sur le décor), lumière propre, poids. */
  const VIE_VOLUTE = `
    float t=uT-iP.w,u=t/max(iV.w,.001);if(t<0.||u>=1.||iV.w<=0.){${MORT}return;}
    float R=mix(iS.x,iS.y,(1.-exp(-2.4*u))*1.1),sd=iS.z;vec3 w,C=vol(iP.xyz,iV.xyz,t,1.9,iG.w,w);
    C+=vec3(sin(sd*37.+t*1.9),.5*sin(sd*61.+t*2.3),cos(sd*23.+t*1.7))*R*.16*u;C.y=max(C.y,iG.x+R*.42);
    float al=iS.w*smoothstep(0.,.05,u+.012)*pow(1.-u,1.35);`;
  /* Route toujours lisible : une bouffée placée entre la caméra et la route à voir s'éclaircit, d'autant plus qu'elle est proche de la caméra ou qu'elle vient d'une autre voiture.
     uDa : point de route proche (et force, 0 en replay) ; uDb : point plus loin (et numéro de ma voiture) ; iC.w : numéro de la voiture qui fume. */
  const DEGAGE = `
    uniform vec4 uDa,uDb;
    float degage(vec3 C,float R,float l){
      if(uDa.w<.01)return 1.;vec3 q=C-cameraPosition,a=uDa.xyz-cameraPosition,b=uDb.xyz-cameraPosition;
      float e=min(length(q-a*clamp(dot(q,a)/max(dot(a,a),.01),0.,1.)),length(q-b*clamp(dot(q,b)/max(dot(b,b),.01),0.,1.)));
      // vu de dessus : tout ce qui flotte sur la chaussée, de la caméra jusqu'au virage à venir
      vec2 s=b.xz-a.xz;float o=min(length(q.xz-a.xz*clamp(dot(q.xz,a.xz)/max(dot(a.xz,a.xz),.01),0.,1.)),length(q.xz-a.xz-s*clamp(dot(q.xz-a.xz,s)/max(dot(s,s),.01),0.,1.)));
      float w=max(max(1.-smoothstep(R*.5,R*1.15+1.6,e),.92*(1.-smoothstep(R*.4+2.5,R*.7+6.,o))),1.-smoothstep(5.,13.,l));bool mienne=abs(iC.w-uDb.w)<.5;
      return mix(1.,mienne?mix(1.,.26,w):mix(.7,.05,w),uDa.w);
    }`;
  const matVolute = matiere(ATTR + LUM + VOL + DEGAGE + `
    uniform vec4 uZi;    varying vec3 cD,cG,cH,cB,cF,cK,vR,vC;varying vec4 vQ,vI;varying vec3 vE;
    void main(){${VIE_VOLUTE}
      vec3 vc=C-cameraPosition;float dist=length(vc);bool pose=iG.y>2.5;if(pose&&uZi.w<=0.){${MORT}return;}if(!pose)al*=smoothstep(.6,5.5,dist-R*.25);if(iG.y<.5)al*=degage(C,R,dist);if(al<.004){${MORT}return;}
      float an=sd*40.+(fract(sd*17.)-.5)*(1.1*t+.8*log(1.+t*3.)),ca=cos(an),sa=sin(an);mat2 rot=mat2(ca,-sa,sa,ca);
      vec4 m=viewMatrix*vec4(C,1.);vec2 co=position.xy;
      // bouffée jeune et rapide : étirée dans le sens de sa course, comme un jet
      if(iG.y<.5){vec2 f=(viewMatrix*vec4(w,0.)).xy;float l=length(f);if(l>.5){f/=l;co+=f*dot(co,f)*min(.75,(l-.5)*.07)*(1.-u)*(1.-u);}}
      m.xy+=co*R*(pose?1.25:1.);vec3 mv=m.xyz;
      vR=vec3(dot(mv,vec3(viewMatrix[0].x,viewMatrix[0].y,viewMatrix[0].z)),dot(mv,viewMatrix[1].xyz),dot(mv,viewMatrix[2].xyz));
      vC=vc;vQ=vec4(rot*position.xy,floor(fract(sd*7.)*4.),sd);vI=vec4(al,u,R,iG.x);vE=iC.rgb*iG.z*(iG.y>.5?1.:exp(-t*3.5));
      gl_Position=projectionMatrix*vec4(mv*(1.-min(.8,R/max(-mv.z,.1))),1.);
      cD=cG=cF=cK=(uHaut+uBas)*.42;cH=uHaut;cB=uBas;
      if(iG.y<.5)for(int i=0;i<${NL};i++){
        vec3 l,c;lampe(i,C,l,c);l=(viewMatrix*vec4(l,0.)).xyz;l.xy=rot*l.xy;vec3 p=max(l,0.),q=max(-l,0.);p*=p;q*=q;
        cD+=c*p.x;cG+=c*q.x;cH+=c*p.y;cB+=c*q.y;cF+=c*p.z;cK+=c*q.z;
      }
      cD*=iC.rgb;cG*=iC.rgb;cH*=iC.rgb;cB*=iC.rgb;cF*=iC.rgb;cK*=iC.rgb;if(iG.y>.5)vI.w-=10000.*iG.y;
    }`, BROUILLARD + FOND + `
    uniform sampler2D uA,uB,uN;uniform float uT;uniform vec4 uBo,uBoD;uniform vec3 uBoT;
    varying vec3 cD,cG,cH,cB,cF,cK,vR,vC;varying vec4 vQ,vI;varying vec3 vE;
    void main(){
      float r2=dot(vQ.xy,vQ.xy);if(r2>1.)discard;
      vec3 d=normalize(vR);float R=vI.z,tf=fond(d);
      if(vI.w<-25000.){ // lumière brève : le point du décor derrière ce pixel, sa pente et sa distance à la lampe
        if(tf>1e4)discard;vec3 q=d*tf-vC;float l=length(q),k=max(0.,1.-l/R),p=1.;
        #if __VERSION__ >= 300
        vec3 n=cross(dFdx(d*tf),dFdy(d*tf));p=.25+.75*abs(dot(n,q))/max(length(n)*l,1e-6);
        #endif
        gl_FragColor=vec4(vE*vI.x*k*k*p/(1.+l*l*.6)*(1.-brume(tf)),0.);
      }else{
      float type=vI.w<-15000.?2.:vI.w<-5000.?1.:0.,gz=vI.w+10000.*type;
      // part du volume visible avant le sol et avant la carrosserie : aucun bord coupé
      float tc=dot(vC,d),h=R*sqrt(1.-r2)+.02,t0=tc-h,t1=1e5,tb=1e5,kb=0.;
      if(d.y<-.001)t1=(cameraPosition.y-gz)/-d.y;t1=min(t1,tf);
      if(uBo.w>.5){
        vec3 o=cameraPosition-uBo.xyz,a=vec3(dot(o,vec3(uBoD.x,0.,uBoD.y)),o.y,dot(o,vec3(-uBoD.y,0.,uBoD.x))),b=vec3(dot(d,vec3(uBoD.x,0.,uBoD.y)),d.y,dot(d,vec3(-uBoD.y,0.,uBoD.x)));
        b+=vec3(1e-5);vec3 n=-a/b,k=abs(uBoT/b),p=n-k,q=n+k;float e=max(max(p.x,p.y),p.z),f=min(min(q.x,q.y),q.z);if(e<f&&e>0.){tb=e+.12;kb=smoothstep(0.,1.,f-e);} // la voiture reste toujours lisible
      }
      float vis=clamp((min(t1,tc+h)-max(t0,0.))/(2.*h),0.,1.);
      vis=mix(vis,min(vis,clamp((tb-max(t0,0.))/(2.*h),0.,1.)),kb);float voile=1.-.62*kb;
      if(type>1.5){float a=(sqrt(r2)-.8)*(sqrt(r2)>.8?24.:11.);gl_FragColor=vec4(vE*.85*exp(-a*a)*vI.x*(1.-brume(tc)),0.);}
      else if(type>.5){float g=1.-sqrt(r2);gl_FragColor=vec4(vE*(g*g*g*1.6+smoothstep(.8,1.,g)*.8)*vI.x*vis*(1.-brume(tc)),0.);}
      else{
      vec2 cel=vec2(mod(vQ.z,2.),floor(vQ.z*.5));
      vec2 f=texture2D(uN,vQ.xy*.21+vQ.w*3.+vec2(.05,.03)*uT).rg-.5,g=clamp(vQ.xy*.5+.5+f*.13*(1.-r2),.01,.99);
      vec4 A=texture2D(uA,(cel+g)*.5),B=texture2D(uB,(cel+g)*.5);
      vec2 nc=vQ.xy*.42+f*.25+vQ.w*7.-vec2(.02,.06)*uT;float n=texture2D(uN,nc).b;
      // relief (qualités 2 et 3) : même bruit lu un peu plus près de la lumière dominante, les bosses ont un côté clair et un côté sombre
      float rel=0.;if(uZi.w>0.){const vec3 G3=vec3(.3,.6,.1);vec2 ve=vec2(dot(cD-cG,G3),dot(cH-cB,G3));ve/=length(ve)+.02;rel=n-texture2D(uN,nc+ve*.09,1.5).b;}
      float a=B.b*smoothstep(vI.y*.75-.25,vI.y*.75+.45,B.b*.75+n*.55-.1);
      a*=vI.x*voile*smoothstep(0.,.8,vis);if(a<.003)discard;
      vec3 c=cD*A.r+cG*A.g+cH*A.b+cB*A.a+cF*B.r+cK*B.g;c*=(.68+.60*n)*clamp(1.+rel*.75,.75,1.3);c*=mix(.5,1.,smoothstep(-.1,1.7,cameraPosition.y+d.y*max(t0,0.)-gz));
      c=mix(c,uFogC,brume(tc))+vE;gl_FragColor=vec4(c*a,a);}}
    }`, PREMUL);
  // Ombre douce de la fumée au sol (le jour seulement)
  const matOmbre = matiere(ATTR + LUM + VOL + `varying vec3 v;
    void main(){${VIE_VOLUTE}
      if(iG.y>.5||al<.01){${MORT}return;}float h=C.y-iG.x;vec3 G=vec3(C.x-uSol.x/max(uSol.y,.05)*h,iG.x+.05,C.z-uSol.z/max(uSol.y,.05)*h);
      v=vec3(position.xy,al*.5);G.xz+=position.xy*R*1.15;gl_Position=projectionMatrix*viewMatrix*vec4(G,1.);
    }`, 'varying vec3 v;void main(){float g=max(0.,1.-dot(v.xy,v.xy));gl_FragColor=vec4(.01,.013,.02,g*g*v.z);}',
    { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const volutes = reserve(NV, carre, [matVolute, matOmbre], [6, 2]);
  // La profondeur n'est lue que dans l'image principale, après les objets opaques (voir Rendu.ecran.eD) : ni dans le miroir de la route, ni dans les reflets
  volutes.mesh[0].onBeforeRender = (R, s, cam) => { const D = Rendu.ecran.eD, ok = D.cam === cam && D.z; U.uZ.value = ok ? D.z : null; if (ok) U.uZi.value.set(1 / D.l, 1 / D.h, cam.near, cam.far); else U.uZi.value.set(0, 0, 0, 0); };

  /* ---------- filets : étincelles, gouttes, étoiles des feux d'artifice ----------
     iS : largeur, durée de la traîne, graine, brillance. iG : sol, rebond (ou -freinage), poids, scintillement. iC : couleur, opacité. */
  const ruban = new THREE.PlaneGeometry(1, 2, 6, 1);
  const filets = reserve(NE, ruban, [matiere(ATTR + LUM + VOL + `varying vec4 vC;varying vec2 vK;varying float vD;
    void main(){
      float t=uT-iP.w,u=t/max(iV.w,.001);if(t<0.||u>=1.||iV.w<=0.){${MORT}return;}
      float s=.5-position.x,tt=max(0.,t-s*iS.y),r;vec3 w,P=iG.y>=0.?rebond(iP.xyz,iV.xyz,tt,iG.y,iG.x,w,r):vol(iP.xyz,iV.xyz,tt,-iG.y,iG.z,w);
      vec3 e=P-cameraPosition;float d=length(e);vec3 c=cross(w+vec3(0.,.02,0.),e);c/=max(length(c),1e-4);
      float l=max(iS.x,d*mix(.0011,.0024,step(iG.x,-900.)));P+=c*position.y*l*(1.-s*.75);
      float f=(1.-u*u)*(iS.x/l)*mix(1.,.35+.65*step(.45,fract(sin(floor(uT*24.)*1.7+iS.z*91.)*437.)),iG.w*smoothstep(.45,.8,u))*(iG.x<-900.?smoothstep(14.,38.,d):smoothstep(1.,3.4,d));
      vec3 k=iC.rgb*iS.w;if(iS.w<=0.){vec3 li,ci;k=(uHaut+uBas)*.6;for(int i=0;i<${NL};i++){lampe(i,P,li,ci);k+=ci*.55;}k*=iC.rgb;}
      k*=mix(vec3(1.),vec3(.95,.42,.16),smoothstep(.1,.9,u)*step(.6,iG.w)*step(0.,iG.y)); // l'étincelle refroidit : du blanc au rouge
      vC=vec4(k*mix(1.,.55,u*step(.001,iS.w)),iC.a)*f;vK=vec2(s,position.y);vD=d;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`, BROUILLARD + `varying vec4 vC;varying vec2 vK;varying float vD;
    void main(){float b=max(0.,1.-vK.y*vK.y);b=b*(.45+.9*b*b)*pow(max(0.,1.-vK.x),1.4)*smoothstep(-.02,.06,vK.x)*(1.-.8*brume(vD));gl_FragColor=vec4(vC.rgb*b,vC.a*min(1.,b));}`, { ...PREMUL, side: THREE.DoubleSide })], [7]);

  /* ---------- feuilles : confettis, feuilles mortes, brins d'herbe, pétales ----------
     iS : taille, graine, vitesse de rotation, tourbillon. iG : sol, freinage, poids, forme (0 confetti, 1 feuille, 2 brin, 3 pétale). */
  const feuilles = reserve(NF, new THREE.PlaneGeometry(2, 2, 6, 2), [matiere(ATTR + LUM + VOL + `varying vec3 vN,vP,vC;varying float vM;
    void main(){
      float t=uT-iP.w,u=t/max(iV.w,.001);if(t<0.||u>=1.||iV.w<=0.){${MORT}return;}
      float sd=iS.y*6.283,k=iG.w;vec3 w,C=vol(iP.xyz,iV.xyz,t,iG.y,iG.z,w);
      C+=iS.w*vec3(sin(t*2.6+sd),.35*sin(t*4.1+sd*2.),cos(t*2.2+sd*1.7))*(1.-exp(-t*2.));
      float pose=1.-smoothstep(0.,.3,C.y-iG.x);C.y=max(C.y,iG.x+.02+.02*fract(sd));
      float x=position.x,y=position.y,la=.62,cb=.25,pl=0.;
      if(k>.5&&k<1.5){la=.62*pow(max(0.,cos(x*1.5)),.6)*(1.+.22*cos(x*13.))+.03;cb=.35;pl=.3;}else if(k>1.5&&k<2.5){la=.07*(1.-.8*max(x,0.));cb=.5;}else if(k>2.5){la=.75*sqrt(max(0.,1.-x*x*.96))*(1.-.3*x);cb=.3;pl=.15;}
      cb*=1.+.6*sin(t*7.+sd)*(1.-pose);float z=y*la;vec3 q=vec3(x,cb*x*x+pl*abs(z),z),n=normalize(vec3(-2.*cb*x,1.,-pl*sign(y)*step(.01,abs(y))));
      vec3 ax=normalize(vec3(sin(sd*3.),.35*cos(sd*5.),cos(sd*3.)));float a=(sd*2.+t*iS.z)*(1.-pose);
      q=tourne(q,ax,a);n=tourne(n,ax,a);q=tourne(q,vec3(0.,1.,0.),sd*4.+t*iS.z*.3*(1.-pose));n=tourne(n,vec3(0.,1.,0.),sd*4.+t*iS.z*.3*(1.-pose));
      vP=C+q*iS.x*smoothstep(0.,.03,u)*(1.-smoothstep(.85,1.,u))*smoothstep(.8,3.,distance(C,cameraPosition));vN=n;vC=iC.rgb*(1.-.3*abs(x)*step(.5,k)*step(k,1.5));vM=iC.a;
      gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
    }`, BROUILLARD + LUM + PLEIN + `varying vec3 vN,vP,vC;varying float vM;
    void main(){vec3 e=cameraPosition-vP,V=normalize(e),N=normalize(vN);if(dot(N,V)<0.)N=-N;gl_FragColor=vec4(mix(eclaire(vP,N,V,vC,vM),uFogC,brume(length(e))),1.);}`, { side: THREE.DoubleSide })], [0]);

  /* ---------- éclats : morceaux de carrosserie, gomme, graviers ----------
     iS : taille, graine, vitesse de rotation, allongement. iG : sol, rebond, épaisseur. iC : couleur, brillance. */
  const prisme = new THREE.CylinderGeometry(1, .82, .3, 3, 1).toNonIndexed(); prisme.computeVertexNormals();
  const eclats = reserve(NC, prisme, [matiere(ATTR + LUM + VOL + `varying vec3 vN,vP;varying vec4 vC;
    void main(){
      float t=uT-iP.w,u=t/max(iV.w,.001),r;if(t<0.||u>=1.||iV.w<=0.){${MORT}return;}
      vec3 w,C=rebond(iP.xyz,iV.xyz,t,iG.y,iG.x+iS.x*.22,w,r);float sd=iS.y*6.283;
      vec3 e=max(vec3(iS.w,iG.z,1.),.001),q=position*e;q.y+=.22*iG.z*q.x*q.x;vec3 n=normalize(normal/e),ax=normalize(vec3(sin(sd*3.),.3*sin(sd*7.),cos(sd*3.)));
      float a=r*iS.z+sin(sd)*.25;q=tourne(q,ax,a);n=tourne(n,ax,a);float ca=cos(sd),sa=sin(sd);mat2 m=mat2(ca,sa,-sa,ca);q.xz=m*q.xz;n.xz=m*n.xz;
      vP=C+q*iS.x*(1.-smoothstep(.85,1.,u))*smoothstep(1.,4.5,distance(C,cameraPosition));vN=n;vC=iC;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
    }`, BROUILLARD + LUM + PLEIN + `varying vec3 vN,vP;varying vec4 vC;
    void main(){vec3 e=cameraPosition-vP,V=normalize(e);gl_FragColor=vec4(mix(eclaire(vP,normalize(vN),V,vC.rgb,vC.a),uFogC,brume(length(e))),1.);}`)], [0]);

  /* ---------- traces de pneus ---------- */
  // k : travers (-1..1), longueur en mètres, force, heure de naissance
  const tp = new Float32Array(NT * 12), tk = new Float32Array(NT * 16), tg = new THREE.BufferGeometry(), ti = new Uint16Array(NT * 6);
  for (let i = 0; i < NT; i++) ti.set([0, 1, 2, 1, 3, 2].map(k => k + i * 4), i * 6);
  const attP = new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage), attK = new THREE.BufferAttribute(tk, 4).setUsage(THREE.DynamicDrawUsage);
  tg.setIndex(new THREE.BufferAttribute(ti, 1)); tg.setAttribute('position', attP); tg.setAttribute('k', attK); tg.setDrawRange(0, 0);
  let nt = 0, tMax = 0, tLo = NT, tHi = -1, tEnvoi = false;
  const mouille = { value: 0 }, ornA = { value: new THREE.Vector3(.17, .066, .026) }, ornB = { value: new THREE.Vector3(.62, .32, .16) }; // ornière : fond et bourrelets
  const genreTrace = f => f > 3.5 ? 2 : f > 1.5 ? 1 : 0; // 0 gomme (force 0 à 1), 1 ornière (2 à 3), 2 écume d'un gué (4 à 5)
  const traces = new THREE.Mesh(tg, new THREE.ShaderMaterial({
    uniforms: { ...U, uM: mouille, uOrA: ornA, uOrB: ornB }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute vec4 k;varying vec4 v;varying float d;void main(){v=k;vec4 m=viewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}',
    fragmentShader: BROUILLARD + `uniform sampler2D uN;uniform float uT,uM;uniform vec3 uOrA,uOrB,uHaut,uSolC;varying vec4 v;varying float d;
      void main(){
        float x=abs(v.x),n=texture2D(uN,vec2(v.x*.16+v.w*.37,v.y*.33)).r,m=texture2D(uN,vec2(v.x*.9,v.y*.045+v.w)).g;
        float bord=1.-smoothstep(.62,1.,x+(n-.5)*.3),sculp=.72+.28*smoothstep(.05,.2,abs(fract(v.x*2.+.5)-.5)),ep=.75+.35*smoothstep(.3,.75,x);
        float a=v.z*bord*mix(1.,sculp,1.-smoothstep(8.,40.,d))*ep*(.45+.75*m)*(.7+.5*n);
        // route mouillée : la gomme chasse l'eau, la trace mate se referme en quelques secondes
        a*=mix(1.,.8*(1.-smoothstep(3.,14.,uT-v.w)),uM);
        vec3 c=vec3(.010,.010,.012);
        // force au-delà de 2 : ornière dans le sable, creux sombre et bourrelets clairs
        if(v.z>1.5){float r=smoothstep(.45,.8,x+(n-.5)*.25);c=mix(uOrA,uOrB,r);a=(v.z-2.)*(1.-smoothstep(.8,1.,x+(m-.5)*.3))*(.55+.6*m)*.8;
          // dans la boue, l'eau remplit peu à peu le fond de l'ornière et reflète le ciel
          if(uOrA.x<.1){a=min(1.,a*1.5);c=mix(c,uHaut*.42,(1.-r)*smoothstep(6.,24.,uT-v.w)*smoothstep(.3,.6,n+m*.4)*.8);}}
        // au-delà de 4 : écume laissée dans un gué, elle s'ouvre puis disparaît
        if(v.z>3.5){float g=(uT-v.w)/4.5,y=x+(n-.5)*.7+(m-.5)*.35,e=smoothstep(.15,.6,y)*(1.-smoothstep(.55,.95,y)),f=smoothstep(.3+g*.45,.85+g*.3,n*.75+m*.55);c=(uHaut*.8+uSolC*.3)*vec3(.95,.95,.9);a=(v.z-4.)*f*(.2+.8*e)*(1.-smoothstep(.5,.95,y))*(1.-smoothstep(.2,1.,g))*smoothstep(0.,.05,g)*.8;}
        gl_FragColor=vec4(mix(c,uFogC,brume(d)),clamp(a,0.,.92));
        #include <encodings_fragment>
      }`,
  }));
  traces.frustumCulled = false; traces.renderOrder = 1.5; scene.add(traces);
  const tracesRecues = () => { if (tEnvoi && attK.updateRange.count === -1) { tLo = NT; tHi = -1; tEnvoi = false; } };
  // Prolonge la trace d'une roue : t = { x, y, m (mètres), f (force), b (les deux bords, 6 nombres), ok (bords valides) }
  function trace(t, x, y, z, larg, force, pas = .3) {
    const dx = x - t.x, dy = y - t.y, l = Math.hypot(dx, dy); if (l < pas && t.ok) return;
    if (l > 5 || !t.ok && l < .05) { t.ok = false; t.x = x; t.y = y; if (l > 5) return; }
    const nx = -dy / (l || 1) * larg, ny = dx / (l || 1) * larg, h = z + .03, b = t.b, g = genreTrace(force), a = t.ok && genreTrace(t.f) === g;
    let i = 0, o = 0, k = 0;
    if (a) { tracesRecues(); i = nt; nt = (nt + 1) % NT; tMax = Math.max(tMax, i + 1); o = i * 12; k = i * 16; for (let q = 0; q < 6; q++) tp[o + q] = b[q]; }
    b[0] = x + nx; b[1] = h; b[2] = -(y + ny); b[3] = x - nx; b[4] = h; b[5] = -(y - ny);
    if (a) {
      const m = t.m + l; for (let q = 0; q < 6; q++) tp[o + 6 + q] = b[q];
      for (let q = 0; q < 4; q++) { tk[k + q * 4] = q & 1 ? 1 : -1; tk[k + q * 4 + 1] = q < 2 ? t.m : m; tk[k + q * 4 + 2] = q < 2 ? t.f : force; tk[k + q * 4 + 3] = heure; }
      t.m = m; t.i = i; if (i < tLo) tLo = i; if (i > tHi) tHi = i;
    }
    t.f = a ? force : g * 2; t.x = x; t.y = y; t.ok = true;
  }
  // Fin de glisse : la dernière portion s'efface en douceur
  function leve(t) {
    if (!t.ok) return; t.ok = false; if (t.i < 0) return; tracesRecues(); const k = t.i * 16; tk[k + 10] = tk[k + 14] = genreTrace(tk[k + 2]) * 2; if (t.i < tLo) tLo = t.i; if (t.i > tHi) tHi = t.i; t.i = -1;
  }

  /* ---------- flammes d'échappement : vrais cônes de feu, déformés par le bruit ---------- */
  const cone = (() => {
    const g = new THREE.BufferGeometry(), p = [], ix = [], n = 14, m = 12; for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) p.push(i / m, j / n * Math.PI * 2, 0);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g;
  })();
  const fa = new Float32Array(NFLAMME * 12), fbuf = new THREE.InstancedInterleavedBuffer(fa, 12, 1).setUsage(THREE.DynamicDrawUsage), fg = new THREE.InstancedBufferGeometry();
  fg.index = cone.index; fg.setAttribute('position', cone.attributes.position); ['iP', 'iD', 'iS'].forEach((k, i) => fg.setAttribute(k, new THREE.InterleavedBufferAttribute(fbuf, 4, i * 4))); fg.instanceCount = 0;
  const flamme = new THREE.Mesh(fg, matiere(`attribute vec4 iP,iD,iS;uniform float uT;varying vec3 vN,vE;varying vec3 vI;
    void main(){ // iP : bouche, longueur ; iD : sens, rayon ; iS : graine, force, coeur, altitude du sol (la flamme s'y éteint au lieu d'être coupée net)
      float x=position.x,a=position.y,s=iS.x*40.;vec3 f=iD.xyz,c=normalize(cross(f,vec3(0.,1.,0.))+vec3(1e-6,0.,0.)),b=cross(c,f);
      float r=iD.w*(.55+1.5*sqrt(x)*(1.-x*.55))*sqrt(max(0.,1.-x*x*x));
      r*=1.+x*.55*sin(a*3.+x*9.-uT*60.+s)+x*.35*sin(a*5.-x*14.+uT*83.+s*2.);vec3 n=c*cos(a)+b*sin(a);
      vec3 P=iP.xyz+f*x*iP.w*(1.+.18*sin(a*2.+uT*71.+s))+n*r+(c*sin(x*6.-uT*50.+s)+b*cos(x*5.-uT*44.))*x*x*iD.w*.8;P.y+=x*x*iP.w*.14;
      vN=normalize(n+f*(x-.45));vE=cameraPosition-P;float so=P.y-iS.w;vI=vec3(x,iS.y*smoothstep(0.,.22,so),iS.z);P.y=max(P.y,iS.w+.03);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`, `varying vec3 vN,vE;varying vec3 vI;
    void main(){
      float e=abs(dot(normalize(vN),normalize(vE))),x=vI.x,k=pow(e,1.7)*(1.-smoothstep(.55,1.,x))*vI.y;
      vec3 o=mix(vec3(3.2,1.5,.4),vec3(2.2,.32,.03),smoothstep(.1,.75,x)),b=mix(vec3(.5,1.1,4.),vec3(3.4,2.6,1.3),smoothstep(0.,.5,x));
      gl_FragColor=vec4(mix(o,b,vI.z)*k*.62,k*.3);
    }`, { ...PREMUL, side: THREE.DoubleSide }));
  flamme.frustumCulled = false; flamme.renderOrder = 8; flamme.visible = false; scene.add(flamme);
  const feux = []; // flammes en cours : { e: état de la voiture, k: sortie, t, d: durée, f: force, s: graine }

  /* ---------- traînées des feux arrière la nuit, filets d'air des ailerons le jour (même maillage) ---------- */
  const NP = NTRAIN * 2 * PAS, lp = new Float32Array(NP * 6), ld = new Float32Array(NP * 6), la = new Float32Array(NP * 4), lg = new THREE.BufferGeometry(), li = [];
  for (let r = 0; r < NTRAIN * 2; r++) for (let k = 0; k < PAS - 1; k++) { const a = (r * PAS + k) * 2; li.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const latt = [['position', lp, 3], ['dir', ld, 3], ['k', la, 2]].map(([n, a, s]) => { const q = new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); lg.setAttribute(n, q); return q; }); lg.setIndex(li);
  const trainee = new THREE.Mesh(lg, matiere(`attribute vec3 dir;attribute vec2 k;varying vec3 v;varying float d;uniform vec4 uTr;
    void main(){vec3 e=position-cameraPosition,c=cross(dir,e);d=length(e);c/=max(length(c),1e-4);float l=max(.06,d*.0016)*mix(1.,.6+.9*(abs(k.x)-1.),step(.01,uTr.w));v=vec3(sign(k.x),k.y*smoothstep(3.,10.,d)*.06/l,abs(k.x)-1.);gl_Position=projectionMatrix*viewMatrix*vec4(position+c*l*sign(k.x)*(1.-.6*v.z),1.);}`,
    BROUILLARD + 'uniform vec4 uTr;varying vec3 v;varying float d;void main(){float b=1.-v.x*v.x;gl_FragColor=vec4(uTr.rgb,uTr.w)*b*b*v.y*(1.-brume(d));}', { ...PREMUL, side: THREE.DoubleSide }));
  trainee.frustumCulled = false; trainee.renderOrder = 5; trainee.visible = false; scene.add(trainee);

  /* ---------- couleurs ---------- */
  const NEIGE = [.90, .94, 1], POUDRE = [.97, .985, 1], BUEE = [.9, .93, 1], BLANC = [.93, .93, .95], GOMME = [.03, .03, .033], EAU = [.8, .87, 1], TERRE = teinte('#a58a63'), CENDRE = [.35, .35, .37];
  const ERABLE = ['#c8401c', '#e0702a', '#b8281e', '#d99a35', '#8e4a22', '#a33a1a'].map(teinte), HERBE = ['#5f9c33', '#7cb342', '#4c7f28', '#9aa84a'].map(teinte), PETALE = ['#ffc6d9', '#ffe1ea', '#ffb0cb'].map(teinte);
  const SABLE = teinte('#d79a62'), ROCHE = ['#a5532c', '#c07a46', '#8a4526', '#d3a06c'].map(teinte), PAILLE = ['#c9a45c', '#a98446', '#dcc083'].map(teinte), VAPEUR = [.95, .97, 1], CYAN = [.18, .75, 1], FEU = [1, .42, .1], OR = [1, .62, .22], ECLAIR = [.8, .9, 1];
  const VASE = ['#4b4339', '#584d42', '#66594b', '#38322c'].map(teinte), VOILE = teinte('#857867'), SECHE = teinte('#d3c4a8'), TROUBLE = [.62, .62, .57], CARRIERE = teinte('#efe8da'); // teintes neutres : le soleil bas les réchauffe déjà
  // Fumée de drift : la couleur monte avec le combo (secondes gagnées), sans marche visible
  const COMBO = [[0, BLANC], [.35, BLANC], [.8, [.30, .68, 1]], [1.5, [.62, .30, 1]], [2.3, [1, .20, .52]], [3.2, [1, .47, .08]]], fumee = [1, 1, 1];
  function teinteCombo(k, base) {
    let i = 0; while (i < COMBO.length - 2 && k > COMBO[i + 1][0]) i++;
    const a = COMBO[i], b = COMBO[i + 1], f = borne((k - a[0]) / (b[0] - a[0]), 0, 1), m = borne((k - .35) / .4, 0, 1);
    for (let q = 0; q < 3; q++) fumee[q] = base[q] * (1 - m) + (a[1][q] + (b[1][q] - a[1][q]) * f) * m;
    return fumee;
  }
  const FETE = ['#ff2d5f', '#ffd21f', '#1fb6ff', '#29d67a', '#ff7a1f', '#a04bff', '#ffffff'].map(teinte);
  const GIVRE = ['#ffffff', '#cfe6ff', '#9fd0ff'].map(teinte);
  /* Arrivée selon le monde. papiers : couleurs ; forme : 0 papier, 1 feuille, 3 pétale ; brille : papier métallisé ; fontaine et etincelle : gerbes d'or ; fumigene : deux fumées colorées. */
  const STYLE_FETE = {
    stade: { papiers: FETE, forme: 0, taille: 1.1, brille: .5, fontaine: 0, etincelle: OR, fumigene: [teinte('#ff3b2f'), teinte('#1f7bff')] },
    tokyo: { papiers: ['#ff2d95', '#19e6ff', '#ffe14a', '#b45cff', '#ffffff'].map(teinte), forme: 0, taille: 1, brille: 1.6, fontaine: 1, etincelle: [.45, .8, 1], fumigene: null },
    touge: { papiers: ['#ff8fb4', '#ffd9e6', '#ffffff', '#e8492a', '#f2b33d'].map(teinte), forme: 3, taille: .95, brille: .2, fontaine: 1, etincelle: OR, fumigene: null },
    canyon: { papiers: ['#ffb52e', '#ff6a2b', '#fff0c8', '#21b5ad', '#e8321f'].map(teinte), forme: 0, taille: 1.1, brille: .9, fontaine: 1, etincelle: OR, fumigene: [teinte('#ff8a1f'), teinte('#1fb5ad')] },
    boue: { papiers: ['#ffd21f', '#4caf3a', '#ff7a1f', '#f4efe0'].map(teinte), forme: 0, taille: 1.1, brille: .3, fontaine: 0, etincelle: OR, fumigene: [teinte('#ffb01f'), teinte('#46b03a')] },
  };
  const CARROSSERIE = { stade: ['#f0401a', '#f3f5f7', '#16181c', '#16181c'], tokyo: ['#ff5a1f', '#1c1e22', '#c9ced4', '#ff5a1f'], touge: ['#f5f7f8', '#17181b', '#f5f7f8', '#8d9298'], canyon: ['#ff5a1f', '#1c1e22', '#c9ced4', '#ff5a1f'], boue: ['#e8541c', '#1c1e22', '#5a432c', '#8d9298'] };
  for (const k in CARROSSERIE) CARROSSERIE[k] = CARROSSERIE[k].map(teinte);

  /* ---------- naissances ---------- */
  let auteur = 0, numero = 0; // voiture qui émet en ce moment
  // Bouffée : (x, y) au sol du circuit, z altitude, g altitude du sol
  const bouffee = (x, y, z, vx, vy, vz, vie, r0, r1, op, sol, c, poids = -.45, em = 0, retard = 0) => volutes.ne(x, z, -y, vx, vz, -vy, vie, r0, r1, Math.random(), op, sol, 0, em, poids, c[0], c[1], c[2], auteur, retard);
  const anneau = (x, y, z, vx, vy, vz, r0, r1, vie, sol, c, force, retard = 0) => volutes.ne(x, z, -y, vx, vz, -vy, vie, r0, r1, Math.random(), 1, sol, 2, force, 0, c[0], c[1], c[2], 0, retard);
  // Trait de lumière qui file dans l'air ; braise qui monte en tournant
  const trait = (x, y, z, vx, vy, vz, vie, sol, larg, duree, force, c, frein = .2, poids = 0) => filets.ne(x, z, -y, vx, vz, -vy, vie, larg, duree, Math.random(), force, sol, -frein, poids, poids ? .8 : 0, c[0], c[1], c[2], 0);
  const braise = (x, y, z, vx, vy, vz, vie, sol, c) => filets.ne(x, z, -y, vx, vz, -vy, vie, alea(.012, .024), .05, Math.random(), alea(3, 6), sol, -alea(1.2, 2.2), -alea(.6, 2.2), 1, c[0], c[1], c[2], .1);
  const lueur = (x, y, z, r, vie, sol, c, force) => volutes.ne(x, z, -y, 0, 0, 0, vie, r, r * 1.2, Math.random(), 1, sol, 1, force, 0, c[0], c[1], c[2], 0);
  // Lumière brève qui éclaire la route, les murs et les voitures autour d'elle (rien en qualités 0 et 1) ; r : portée en mètres
  const eclaire = (x, y, z, r, vie, c, force, vx = 0, vy = 0, retard = 0) => { if (env.level() > 1) volutes.ne(x, z, -y, vx, 0, -vy, vie, r, r, Math.random(), 1, -999, 3, force, 0, c[0], c[1], c[2], 0, retard); };
  const etincelle = (x, y, z, vx, vy, vz, vie, sol, chaud) => filets.ne(x, z, -y, vx, vz, -vy, vie, alea(.008, .018), alea(.03, .07), Math.random(), alea(2.5, 7), sol, alea(.3, .6), 0, .7, 1, .34 + .4 * chaud, .06 + .3 * chaud, .35);
  const goutte = (x, y, z, vx, vy, vz, sol) => filets.ne(x, z, -y, vx, vz, -vy, alea(.35, .75), alea(.007, .016), alea(.012, .03), Math.random(), 0, sol, .12, 0, 0, ...EAU, .3);
  const feuille = (x, y, z, vx, vy, vz, vie, sol, forme, taille, c, frein, poids, tourb, brille = 0, retard = 0) => feuilles.ne(x, z, -y, vx, vz, -vy, vie, taille, Math.random(), alea(3, 9) * signe(), tourb, sol, frein, poids, forme, c[0], c[1], c[2], brille, retard);
  const eclat = (x, y, z, vx, vy, vz, vie, sol, taille, c, epais, brille) => eclats.ne(x, z, -y, vx, vz, -vy, vie, taille, Math.random(), alea(6, 22) * signe(), alea(.6, 2.2), sol, alea(.25, .45), epais, 0, c[0], c[1], c[2], brille);

  // Motte de boue : lourde, elle s'écrase au sol sans rebondir ; crachat : goutte épaisse et opaque
  const motte = (x, y, z, vx, vy, vz, vie, sol, taille, c) => eclats.ne(x, z, -y, vx, vz, -vy, vie, taille, Math.random(), alea(3, 14) * signe(), alea(.7, 1.7), sol, .04, alea(1.8, 3.4), 0, c[0], c[1], c[2], .22);
  const crachat = (x, y, z, vx, vy, vz, sol, larg, c, op = .92) => filets.ne(x, z, -y, vx, vz, -vy, alea(.5, 1.1), larg, alea(.02, .05), Math.random(), 0, sol, .02, 0, 0, c[0], c[1], c[2], op);

  /* ---------- voitures suivies ---------- */
  const oeil = new THREE.Vector3(0, 30, 0), regard = new THREE.Vector3(1, 0, 0); let etats = new WeakMap(), vues = [], charge = 1, demande = 0, modele = null, infos = null;
  // Repères du modèle courant : roues, sorties d'échappement, feux arrière
  function reperes() {
    const d = env.model(); if (d === modele) return infos; modele = d; let feu = [-2.1, .72, .62]; const R = (d.body || []).find(b => b[1] === 'rear' && b[0]);
    if (R) { // centre du bloc de feux d'un côté
      const a = R[0].attributes.position.array, s = [0, 0, 0]; let n = 0;
      for (let i = 0; i < a.length; i += 3) if (a[i + 2] > .02) { s[0] += a[i]; s[1] += a[i + 1]; s[2] += a[i + 2]; n++; }
      if (n) feu = s.map(q => q / n);
    }
    const at = (d.at || [[-1.3, .78, 0], [-1.3, -.78, 0], [1.3, .78, 1], [1.3, -.78, 1]]).map(q => [q[0], -q[1], q[2]]).sort((a, b) => a[2] - b[2]);
    const pipes = d.pipes && d.pipes.length ? d.pipes : [[feu[0] - .08, .32, env.theme() === 'stade' ? 0 : .45]]; return infos = { roues: at, pipes, feu };
  }
  const etat = c => {
    let e = etats.get(c);
    if (!e) {
      e = { c, x: undefined, y: 0, z: undefined, zl: 0, vz: 0, cz: 0, co: 1, si: 0, hh: 0, v: 0, n: 0, dc: 0, frein: 0, r: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, m: 0, f: 0, i: -1, ok: false, b: new Float32Array(6) })), a: new Float32Array(20), tasT: 0, tasD: 1, tasF: 0, tasP: null, ecT: -9, ecF: 0, sol: 0, air: false, chute: 0, tv: 0, zone: null, charge: 0, marque: 0, voile: 0, gaz: 0, combo: 0, choc: -9, feu: -9, rap: 0, pad: false, elan: 0, eau: 0, gerbe: -9, bas: 0, h: new Float32Array(PAS * 6), hn: 0, th: 0, aile: 0 };
      etats.set(c, e);
    }
    return e;
  };
  // Nombre entier de particules à créer, sans perdre les fractions d'une image à l'autre
  const compte = (e, k, q) => { const v = e.a[k] += q, n = Math.floor(v); e.a[k] = v - n; return Math.max(0, Math.min(n, 10)); };
  // Distance (à plat) à la caméra la plus proche : en écran partagé, chaque joueur garde ses effets
  const yeux = [0, 1, 2, 3].map(() => new THREE.Vector3(0, 30, 0)); let nYeux = 1, neufs = false;
  function distanceVue(x, y) { let d = 1e9; for (let i = 0; i < nYeux; i++) d = Math.min(d, Math.hypot(x - yeux[i].x, -y - yeux[i].z)); return d; }
  // Point de contact de la roue k, f = fraction de l'image écoulée ; résultat dans RX, RY (pas de tableau à chaque particule)
  let RX = 0, RY = 0;
  function roue(e, k, f, dt) { const w = infos.roues[k], c = e.c; RX = e.x - c.vx * dt * f + e.co * (w[0] - .1) - e.si * w[1]; RY = e.y - c.vy * dt * f + e.si * (w[0] - .1) + e.co * w[1]; }
  // Flaques : exactement celles que dessine la route (même texture, même seuil)
  const flaque = (x, y, off) => RouteKit.flaque(env.theme(), x, y, off, Traces.demi);
  const RAPPORTS = [10, 18, 27, 37, 48, 60];

  /* c : voiture simulée, p : pose affichée, n : intensité de glisse 0..1, many : entraînement (beaucoup de voitures) */
  function slide(c, p, n, dt, many) {
    const e = etat(c); auteur = e.num ||= ++numero; const co = Math.cos(p.h), si = Math.sin(p.h), v = Math.hypot(c.vx, c.vy), dc = distanceVue(p.x, p.y), premier = e.x === undefined, saut = premier ? 0 : Math.hypot(p.x - e.x, p.y - e.y);
    const loin = dc > (many ? 110 : 220), alt = p.alt ?? c.alt ?? 0, T = Traces.circuit, points = !!(T && T.points), etaitEnLair = e.air, air = !!c.air;
    // chaîne de drift : secondes gagnées, ou points ramenés à la même échelle (multiplicateur 5 = teinte la plus chaude)
    const cb = points ? (c.chaine || 0) / 1750 : c.combo || 0, monte = points && !many ? borne(cb / 3.2, 0, 1) : 0;
    e.x = p.x; e.y = p.y; e.hh = p.h; e.co = co; e.si = si; e.v = v; e.dc = dc; e.frein = c.gas < 0 || c.hb ? 1 : 0; e.n = n = air ? 0 : n; e.air = air;
    if (c.dead) { e.gaz = 0; return; } vues.push(e);
    // e.sol : altitude de la route ; e.z : dessous des roues (tremplin ou vol)
    if (saut > 6 || premier) { e.hn = 0; for (const t of e.r) t.ok = false; e.gaz = c.gas; e.sol = zT(p.x, p.y); e.z = e.sol + alt; e.vz = e.cz = 0; e.zl = e.sol; e.pad = !!c.pad; e.combo = cb; e.elan = e.charge = e.tv = e.chute = 0; e.zone = null; return; }
    const glisse = n > .12, th = env.theme(), I = reperes(), q = env.level(), dens = [.4, .6, 1, 1.15][q] * charge * (many ? .55 : 1) * (dc > 60 ? .6 : 1), off = c.off || 0, bord = !air && Math.abs(off) > (th === 'touge' ? 6 : th === 'canyon' ? 7 : Sim.HW) - 2.3;
    if (glisse || !loin || nuit) { e.sol = zT(p.x, p.y); e.z = e.sol + alt; }
    const hiver = Traces.mode === 'neige', mouillee = Traces.mode === 'eau' && !air, sable = th === 'canyon' && bord && v > 5 && !hiver, boueux = th === 'boue', zone = !air && c.sol ? c.sol.type : null;
    traces4(e, c, p, n, v, zone, { glisse, sable, hiver, boueux, many, th });
    if (loin) { e.gaz = c.gas; e.zone = zone; e.tv = 0; return; }
    if (e.tasT > 0) trainer(e, c, v, dt, many);
    if (glisse || v > 9 || air) demande++;
    const pas = Math.min(saut, 4), pair = heure * 60 | 0, ch = Math.sign(c.vl || 0), vx = c.vx, vy = c.vy; // la fumée part à l'opposé de la glisse
    // vol et réception
    if (air) { if (!etaitEnLair) { e.tv = 0; if (c.vz > 1.4 && v > 8) decoller(e, c, v, dens, many); } e.tv += dt; e.chute = c.vz || 0; if (!many) enVol(e, c, v, dt, dens); }
    else if (etaitEnLair) { const force = Math.max(c.choc || 0, -e.chute); if (force > 2.4 && (e.tv > .1 || force > 4)) atterrir(e, c, v, force, zone, dens, many); e.tv = e.chute = 0; }
    if (!air) {
      if (hiver) { if (v > 3) poudreuse(e, c, v, n, pas, dt, dens, bord, off, pair, many, many ? 0 : cb); if (!many) buee(e, c, v, dt, dens); }
      if (zone === 'eau') gue(e, c, v, n, pas, dt, dens, pair, many); else if (zone === 'boue' || boueux && !hiver) terrain(e, c, v, n, pas, dt, dens, pair, zone, many);
    }
    e.zone = zone;
    if (glisse && !hiver && !boueux) {
      const base = th === 'canyon' ? SABLE : BLANC, f = teinteCombo(many ? 0 : cb, base), em = (cb > .4 && !many ? nuit ? .4 : .22 : 0) * (1 + monte * .5), gros = 1 + Math.min(.35, cb * .12) + monte * .3;
      if (!many) sillageGlisse(e, c, n, pas, dt, dens, f, em, mouillee ? .7 : 1, pair);
      for (let j = compte(e, 0, (pas * 1.5 + dt * 14) * (.35 + n * .75) * dens * (mouillee ? .7 : 1) * (points ? 1.15 + monte * .9 : 1)); j--;) {
        roue(e, j + pair & 1, Math.random(), dt); const a = alea(.12, .34), l = ch * alea(0, 2.2);
        bouffee(RX + alea(-.12, .12), RY + alea(-.12, .12), e.z + .22, vx * a - co * 1.2 - si * l + alea(-.9, .9), vy * a - si * 1.2 + co * l + alea(-.9, .9), alea(.4, 1.5), alea(.9, 2.3) * (many ? .7 : 1) * (1 + monte * .35), alea(.22, .34), alea(1.5, 2.9) * (.6 + n * .5) * gros, Math.min(.72 + monte * .1, .3 + n * .42 + monte * .12), e.z, f, -.55, em);
      }
      // la chaîne monte : un banc de fumée coloré reste au ras de la piste, du côté extérieur de la glisse
      if (monte > .06) for (let j = compte(e, 10, pas * (q < 2 ? .4 : 1) * (.25 + monte) * (.4 + n * .6) * dens); j--;) {
        roue(e, j + pair & 1, Math.random(), dt); const a = alea(.04, .2), l = ch * alea(.5, 4);
        bouffee(RX, RY, e.z + .3, vx * a - si * l + alea(-.7, .7), vy * a + co * l + alea(-.7, .7), alea(.1, .8), alea(2.2, 3.6), .45, alea(2.4, 3.8) * (.75 + monte * .4), .3 + .28 * monte, e.z, f, -.12, em * .8);
      }
      if (!mouillee) for (let j = compte(e, 1, pas * .7 * n * dens); j--;) { roue(e, j & 1, Math.random(), dt); eclat(RX, RY, e.z + .08, vx * alea(.2, .7) + alea(-1.5, 1.5), vy * alea(.2, .7) + alea(-1.5, 1.5), alea(.8, 3), alea(1.2, 3), e.z, alea(.007, .02), GOMME, alea(1, 3), 0); }
      // braises arrachées aux pneus quand le drift dure
      if (cb > .8 && !many) for (let j = compte(e, 5, pas * .55 * Math.min(1.6 + monte, cb * .6) * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); braise(RX, RY, e.z + .15, vx * alea(.15, .5) + alea(-1.5, 1.5), vy * alea(.15, .5) + alea(-1.5, 1.5), alea(.5, 2.6), alea(.7, 1.6), e.z, FEU); }
    }
    if (th === 'canyon' && v > 6 && !hiver && !air) panache(e, c, v, n, pas, dt, dens, bord, off, pair);
    if (mouillee && v > 7) eau(e, c, v, n, pas, dt, dens, off, pair, many);
    if (th === 'touge' && v > 8 && !hiver && !air) for (let j = compte(e, 4, pas * (.2 + n * .55 + (bord ? .6 : 0)) * dens); j--;) {
      const l = alea(-1.5, 1.5), b = alea(-2.6, .5), a = alea(.15, .5); feuille(p.x + co * b - si * l, p.y + si * b + co * l, e.z + alea(.03, .25), vx * a - si * l * 1.6, vy * a + co * l * 1.6, alea(1.6, 5), alea(2.5, 5), e.z, Math.random() < .8 ? 1 : 3, alea(.05, .095), choisir(Math.random() < .8 ? ERABLE : PETALE), 1.5, 2.4, .3);
    }
    if (bord && v > 8 && !hiver && (th === 'stade' || th === 'touge')) {
      const cote = Math.sign(off), k = I.roues[0][1] > 0 === cote > 0 ? 0 : 1;
      for (let j = compte(e, 2, pas * 1.1 * dens); j--;) { roue(e, k, Math.random(), dt); const a = alea(.15, .45); bouffee(RX, RY, e.z + .15, vx * a + alea(-1, 1), vy * a + alea(-1, 1), alea(.6, 2), alea(.8, 1.7), .22, alea(1.2, 2.3), .34, e.z, TERRE, 0); }
      if (th === 'stade') for (let j = compte(e, 3, pas * 2.6 * dens); j--;) { roue(e, k, Math.random(), dt); const a = alea(.1, .7); feuille(RX, RY, e.z + .08, vx * a + alea(-2, 2), vy * a + alea(-2, 2), alea(1.5, 5.5), alea(1, 2), e.z, 2, alea(.05, .11), choisir(HERBE), 1.1, 8, .05); }
    }
    if (air) e.zl = e.sol; else if (!many) basDeCaisse(e, c, v, pas, dt, dens, th);
    // Mur : choc franc, puis gerbe continue si la tôle frotte
    if (c.bump > .25 && v > 6 && !many) {
      const m = Math.sign(off || 1), x = p.x - si * .95 * m, y = p.y + co * .95 * m;
      if (c.bump > 2.4 && heure - e.choc > .25) { e.choc = heure; choc(x, y, e.z + .45, c.bump * .11); }
      else {
        if (heure - (e.frotte || 0) > .06) { e.frotte = heure; eclaire(x, y, e.z + .4, 3.6, .13, OR, alea(.5, 1.1) * (nuit ? 1 : 1.5), vx, vy); }
        for (let j = compte(e, 17, dt * 16 * dens); j--;) bouffee(x + co * alea(-1.6, 1), y + si * alea(-1.6, 1), e.z + alea(.2, .5), vx * alea(.2, .5) + si * m, vy * alea(.2, .5) - co * m, alea(.3, 1.1), alea(.5, 1), .1, alea(.6, 1.1), .24, e.z, Traces.mode === 'neige' ? NEIGE : CENDRE, -.4);
        for (let j = Math.min(9, Math.ceil(dt * 190)); j--;) { const b = alea(-1.9, 1.6), a = alea(.35, .95); etincelle(x + co * b, y + si * b, e.z + alea(.2, .6), vx * a + si * m * alea(.3, 3.5), vy * a - co * m * alea(.3, 3.5), alea(-.5, 3.5), alea(.3, .8), e.z, Math.random()); }
      }
    }
    // Accélérateur : une impulsion à l'entrée, puis des filets de lumière pendant une seconde
    if (c.pad && !e.pad && !many) boost(c, 1); e.pad = !!c.pad;
    if (e.elan > 0) { filer(e, c, dt, dens); e.elan = Math.max(0, e.elan - dt * 1.1); }
    // Flammes : lâcher des gaz, frein à main, fin d'un beau drift, passage de rapport en pleine charge
    let rap = 0; while (rap < 6 && v > RAPPORTS[rap]) rap++;
    const lache = !air && e.gaz > .45 && (c.gas < .1 || c.hb) && v > 13, fini = e.combo > .5 && !(cb > 0), passe = rap > e.rap && c.gas > .7 && rap > 1, fin = e.combo; if (rap > e.rap || v < RAPPORTS[Math.max(0, e.rap - 1)] - 2.5) e.rap = rap; e.gaz = c.hb ? 0 : c.gas; e.combo = cb;
    if ((lache || fini || passe) && heure - e.feu > (passe ? .35 : .7) && dc < 90 && feux.length < NFLAMME) {
      e.feu = heure; let r = 0; const nb = fini ? 4 : passe ? 1 : 1 + (Math.random() * 3 | 0); for (let j = 0; j < nb; j++) { petarade(e, r, fini ? 1.4 : passe ? alea(.6, .85) : alea(.7, 1.1)); r += alea(.07, .17); }
      // un très beau drift se termine par un anneau de la couleur du combo
      if (fini && fin > 1.2 && !many) { const f = teinteCombo(fin, BLANC); anneau(p.x - co, p.y - si, e.z + .8, vx * .8, vy * .8, .4, .6, 4.2, .5, e.z, f, nuit ? 1.4 : 1); for (let j = 0; j < 26 * dens; j++) { const a = alea(0, 6.283), w = alea(1, 5); braise(p.x - co * 1.8, p.y - si * 1.8, e.z + .4, vx * .7 + Math.cos(a) * w, vy * .7 + Math.sin(a) * w, alea(.5, 4), alea(.7, 1.7), e.z, f); } }
    }
  }

  /* Traces au sol : gomme en glisse, ornières dans le sable et la boue, écume dans les gués. Rien en l'air ;
     la neige et la boue de la forêt sont creusées dans la route elle-même (decor/traces.js). */
  function traces4(e, c, p, n, v, zone, o) {
    const R = infos.roues, marque = heure < e.marque; let nb = 0, larg = .125, force = 0, pas = .3;
    if (e.air || v < .5) nb = 0;
    else if (zone && !(zone === 'boue' && Traces.mode === 'boue')) { nb = o.many || n < .3 ? 2 : 4; pas = .55; larg = zone === 'eau' ? .62 : .21; force = zone === 'eau' ? 4 + borne(v / 16, .2, .95) : 2.75 + n * .2; }
    else if (o.hiver || o.boueux) nb = 0;
    else if (o.glisse || o.sable || marque) { nb = o.many || n < .45 && !o.sable && !marque ? 2 : 4; larg = o.th === 'stade' ? .17 : o.sable ? .15 : .125; }
    for (let k = 0; k < 4; k++) {
      if (k >= nb) { if (e.r[k].ok) leve(e.r[k]); continue; } const w = R[k], x = p.x + e.co * w[0] - e.si * w[1], y = p.y + e.si * w[0] + e.co * w[1];
      trace(e.r[k], x, y, hauteur(e, c, x, y) + (zone === 'boue' ? .1 : zone ? .035 : 0), larg, zone ? force : o.sable ? 2.45 + n * .5 : Math.min(.85, (.25 + Math.max(n, marque ? .5 : 0) * .75) * (k > 1 ? .5 : 1)), pas);
    }
  }
  // Altitude du sol sous un point proche de la voiture, tremplin compris
  function hauteur(e, c, x, y) {
    const z = zT(x, y), T = Traces.circuit; if (!T || !T.sauts || !T.sauts.length || c.s0 === undefined || e.air) return z;
    const dx = x - c.x, dy = y - c.y, a = T.TX[c.idx], b = T.TY[c.idx]; return z + Sim.rampe(T, c.s0 + dx * a + dy * b, c.off - dx * b + dy * a);
  }
  // Ce que la route laisse échapper sous un choc : [nuage, matière projetée (null : bitume)]
  const matiereSol = () => { const th = env.theme(); return Traces.mode === 'neige' ? [NEIGE, [POUDRE]] : th === 'boue' ? [Traces.circuit && Traces.circuit.id === 'carriere' ? CARRIERE : SECHE, VASE] : th === 'canyon' ? [SABLE, ROCHE] : [BLANC, null]; };

  /* Forêt et carrière. Dans la boue profonde : deux rideaux épais sur les côtés, mottes et crachats lancés par les roues
     arrière, voile brun. Hors des zones : poussière sur les parties sèches, boue sur les parties humides.
     e.charge : boue restée dans les crampons, crachée pendant deux secondes après la sortie. */
  function terrain(e, c, v, n, pas, dt, dens, pair, zone, many) {
    const vx = c.vx, vy = c.vy, z = e.z, q = env.level(), peu = q < 2, gros = peu ? 1.4 : 1, f = Math.min(1, v / 24), ch = Math.sign(c.vl || 0), T = Traces.circuit, patine = v < 7 && c.gas > .4 ? .35 : 0;
    const prof = zone === 'boue' ? 1 : 0; e.charge = prof ? Math.min(1, e.charge + dt * 3) : e.charge * Math.exp(-dt * 1.1);
    const mine = !!T && T.id === 'carriere', sec = prof ? 0 : borne((bruit(e.x * .022 + 40, e.y * .022 + 40, 3.5) - .5) * 3 + (mine ? .95 : .5), .12, 1), fort = Math.max(prof, e.charge * .5, (1 - sec) * .22), w1 = f + patine;
    if (prof && e.zone !== 'boue' && v > 8 && !many) eclabousser(e, c, v, dens, VASE, .8 + .4 * f);
    if (v < 1.5 && !patine) return;
    // rideaux de boue liquide : larges, opaques, vite retombés
    if (fort > .1) for (let j = compte(e, 11, pas * (7.5 * prof + .8 * e.charge * (1 - prof) + n) * dens + patine * dt * 30 * prof); j--;) {
      const k = Math.random() < .6 ? j + pair & 1 : 2 + (j & 1), s = Math.sign(infos.roues[k][1]), u = Math.random(), l = s * (1 + 4.6 * u) * w1 + ch * n * alea(0, 3), a = alea(.4, .86); roue(e, k, Math.random(), dt);
      bouffee(RX - e.si * s * .12, RY + e.co * s * .12, z + .12, vx * a - e.si * l, vy * a + e.co * l, (2 + 4.4 * (1 - u * .5) * alea(.5, 1.1)) * (.35 + .65 * w1), alea(.5, .95), .12, alea(.45, 1.15) * gros, (.65 + .33 * prof) * alea(.8, 1), z, VASE[j & 1], 7.5);
    }
    // mottes : quelques grosses, beaucoup de petites
    for (let j = compte(e, 12, pas * (.25 + 3.4 * fort + 1.2 * n) * w1 * dens); j--;) {
      const k = Math.random() < .75 ? j + pair & 1 : 2 + (j & 1), s = Math.sign(infos.roues[k][1]), g = Math.random(), a = alea(.05, .6), l = s * alea(-.6, 3.4) + ch * n * alea(0, 4); roue(e, k, Math.random(), dt);
      motte(RX, RY, z + alea(.05, .3), vx * a - e.si * l, vy * a + e.co * l, alea(1.4, 6.4) * (.45 + .55 * w1), alea(1.2, 2.6), z, (.016 + g * g * g * .078) * (.65 + .5 * fort) * gros, choisir(VASE));
    }
    // crachats en filets
    if (fort > .06) for (let j = compte(e, 13, pas * 15 * fort * w1 * dens); j--;) {
      const k = Math.random() < .65 ? j + pair & 1 : 2 + (j & 1), s = Math.sign(infos.roues[k][1]), a = alea(.12, .8), l = s * alea(-.5, 5) + ch * n * alea(0, 4); roue(e, k, Math.random(), dt);
      crachat(RX, RY, z + alea(.05, .4), vx * a - e.si * l, vy * a + e.co * l, alea(1, 6.6) * (.45 + .55 * w1), z, (.008 + Math.random() ** 2 * .034) * gros, VASE[j & 1]);
    }
    // voile de gouttelettes qui flotte derrière
    if (fort > .15) for (let j = compte(e, 14, pas * .8 * fort * f * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); const a = alea(.12, .35); bouffee(RX - e.co * .4, RY - e.si * .4, z + .35, vx * a + alea(-1, 1), vy * a + alea(-1, 1), alea(1, 2.8), alea(.8, 1.6), .28, alea(1.4, 2.6) * gros, .2 * fort + .05, z, VOILE, 1.3); }
    // terre sèche : deux traînées qui se rejoignent, montent et se déposent lentement
    if (sec > .15) for (let j = compte(e, 2, pas * (.7 + 1.3 * f + n * 1.4) * sec * dens * (peu ? .8 : 1)); j--;) {
      const k = j + pair & 1, bas = Math.random() < .35, a = alea(.05, .28), l = Math.sign(infos.roues[k][1]) * alea(.1, 1.3) + ch * n * alea(0, 3); roue(e, k, Math.random(), dt);
      bouffee(RX, RY, z + .16, vx * a - e.si * l + alea(-.6, .6), vy * a + e.co * l + alea(-.6, .6), alea(.4, 1.9) + n, bas ? alea(.5, 1) : alea(1.3, 2.9), alea(.2, .36), alea(1.1, 2.5) * (.6 + .6 * f + n * .4) * gros, Math.min(.78, (.2 + .46 * f + .2 * n) * (.5 + .5 * sec)), z, mine ? CARRIERE : SECHE, -.05);
    }
  }
  // Projections sur les bords de l'écran (voir uEc) : boue, eau ou neige ; seulement pour la voiture que suit la caméra, jamais au centre
  function mouiller(e, c, f) { if (e.dc > 14 || nYeux > 1 || repos() || heure - e.ecT < .5) return; e.ecT = heure; e.ecF = borne(f, .15, 1); e.ecG = Math.random() * 50; e.ecC = c; }
  // Entrée brutale dans la boue ou réception dedans : couronne lancée par les quatre roues
  function eclabousser(e, c, v, dens, teintes, k) {
    const z = e.z, vx = c.vx, vy = c.vy, eau = teintes === null, q = env.level(), gros = q < 2 ? 1.4 : 1; mouiller(e, eau ? EAU : VASE[1], .35 + .5 * k);
    for (let w = 0; w < 4; w++) {
      const s = Math.sign(infos.roues[w][1]), av = w > 1 ? 1 : .7; roue(e, w, 0, 0); const x = RX - e.si * s * .15, y = RY + e.co * s * .15;
      for (let i = (eau ? 40 : 22) * dens * k * av; i > 0; i--) {
        const u = Math.random(), l = s * (1 + 6.2 * u) * k, a = alea(.25, .85), h = (1.4 + 5.6 * (1 - u * .65)) * k * alea(.6, 1.1), X = x + e.co * alea(-.4, .4), Y = y + e.si * alea(-.4, .4);
        if (eau) crachat(X, Y, z + .05, vx * a - e.si * l, vy * a + e.co * l, h, z, (.009 + Math.random() ** 2 * .032) * gros, EAU, .75); else crachat(X, Y, z + .05, vx * a - e.si * l, vy * a + e.co * l, h, z, alea(.01, .03) * gros, choisir(teintes));
      }
      for (let i = (eau ? 9 : 7) * k * (q < 2 ? .5 : 1); i > 0; i--) { const u = Math.random(), l = s * (1.2 + 5 * u) * k, a = alea(.3, .75); bouffee(x, y, z + .12, vx * a - e.si * l, vy * a + e.co * l, (1.6 + 4.4 * (1 - u * .5)) * k * alea(.7, 1.1), alea(.55, 1.05), .16, alea(.8, 1.7) * gros, eau ? alea(.4, .62) : alea(.7, .92), z, eau ? Math.random() < .6 ? EAU : TROUBLE : choisir(teintes), 7); }
      if (!eau) for (let i = 9 * dens * k * av; i > 0; i--) { const g = Math.random(), a = alea(.1, .9), l = s * alea(0, 5) * k; motte(x, y, z + .1, vx * a - e.si * l, vy * a + e.co * l, alea(1.5, 6.5) * k, alea(1.4, 2.8), z, (.015 + g * g * .07) * gros, choisir(teintes)); }
    }
  }

  /* Gué : deux murs d'eau à l'avant, gerbe à l'entrée, embruns et bruine derrière */
  function gue(e, c, v, n, pas, dt, dens, pair, many) {
    const vx = c.vx, vy = c.vy, z = e.z, q = env.level(), gros = q < 2 ? 1.45 : 1, f = Math.min(1.1, v / 20), ch = Math.sign(c.vl || 0); e.charge *= Math.exp(-dt * 2.5);
    if (e.zone !== 'eau' && v > 6 && !many) eclabousser(e, c, v, dens, null, .65 + .6 * f); if (v < 1.5) return;
    for (let j = compte(e, 11, pas * 6.5 * f * dens); j--;) {
      const k = Math.random() < .7 ? 2 + (j + pair & 1) : j & 1, s = Math.sign(infos.roues[k][1]), u = Math.random(), l = s * (1.3 + 5.2 * u) * f + ch * n * alea(0, 3), a = alea(.5, .9); roue(e, k, Math.random(), dt);
      bouffee(RX - e.si * s * .15, RY + e.co * s * .15, z + .1, vx * a - e.si * l, vy * a + e.co * l, (2.4 + 4.6 * (1 - u * .45)) * f * alea(.65, 1.1), alea(.6, 1.05), .14, alea(.6, 1.35) * gros, alea(.5, .78), z, Math.random() < .7 ? EAU : TROUBLE, 7.2);
    }
    for (let j = compte(e, 13, pas * 22 * f * dens); j--;) {
      const k = Math.random() < .65 ? 2 + (j & 1) : j & 1, s = Math.sign(infos.roues[k][1]), u = Math.random(), l = s * (.4 + 6.4 * u) * f + ch * n * alea(0, 4), a = alea(.4, .95); roue(e, k, Math.random(), dt);
      crachat(RX - e.si * s * .15, RY + e.co * s * .15, z + .08, vx * a - e.si * l, vy * a + e.co * l, (1.6 + 5.8 * (1 - u * .55)) * f * alea(.6, 1.15), z, (.008 + Math.random() ** 2 * .03) * gros, EAU, .72);
    }
    for (let j = compte(e, 14, pas * .75 * f * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); const a = alea(.12, .4); bouffee(RX - e.co * .5, RY - e.si * .5, z + .4, vx * a + alea(-1.2, 1.2), vy * a + alea(-1.2, 1.2), alea(1.4, 3.2), alea(.9, 1.7), .3, alea(1.6, 2.8) * gros, .17, z, EAU, 1.1); }
  }

  /* Décollage : la matière arrachée au bord du tremplin monte avec la voiture puis retombe */
  function decoller(e, c, v, dens, many) {
    const [nuage, dure] = matiereSol(), f = Math.min(1.2, v / 28) * (many ? .5 : 1), vx = c.vx, vy = c.vy, z = e.z, sol = e.sol;
    for (let k = 0; k < 4; k++) {
      const s = Math.sign(infos.roues[k][1]); roue(e, k, 0, 0);
      for (let i = (dure ? 8 : 4) * f * dens; i > 0; i--) { const a = alea(.1, .85); bouffee(RX, RY, z + .1, vx * a - e.si * s * alea(0, 1.6), vy * a + e.co * s * alea(0, 1.6), alea(.6, 1.1) * (c.vz || 2) * a + .3, alea(1.1, 2.3), .22, alea(1, 2.2), dure ? .55 : .34, sol, nuage, 2.2); }
      if (dure) for (let i = 9 * f * dens; i > 0; i--) { const g = Math.random(), a = alea(.2, .92), l = s * alea(-.8, 1.8); motte(RX, RY, z + .05, vx * a - e.si * l, vy * a + e.co * l, alea(.3, 1) * (c.vz || 2) + alea(0, 1.5), alea(1.4, 2.6), sol, .01 + g * g * .042, choisir(dure)); }
    }
    if (!dure && v > 18 && env.level() > 0) for (let i = 14 * f * dens; i > 0; i--) { const l = alea(-.6, .6); etincelle(e.x - e.co * 1.7 - e.si * l, e.y - e.si * 1.7 + e.co * l, z + .05, vx * alea(.5, .95) - e.si * l * 3, vy * alea(.5, .95) + e.co * l * 3, alea(.5, 3.5), alea(.3, .8), sol, Math.random()); }
  }
  // En l'air : ce qui restait dans les roues tombe en pluie, l'air file autour de la caisse
  function enVol(e, c, v, dt, dens) {
    const [nuage, dure] = matiereSol(), reste = borne(1 - e.tv / 1.1, 0, 1) ** 1.5, vx = c.vx, vy = c.vy; e.charge *= Math.exp(-dt * .8);
    if (reste > .02 && dure) {
      for (let j = compte(e, 14, 70 * dt * reste * dens); j--;) { roue(e, j & 3, Math.random(), dt); const a = alea(.45, .8); bouffee(RX, RY, e.z + .15, vx * a + alea(-.5, .5), vy * a + alea(-.5, .5), alea(-1.2, .3), alea(.8, 1.5), .16, alea(.7, 1.5), .42 * reste + .05, e.sol, nuage, 2.8); }
      for (let j = compte(e, 12, (40 + 90 * e.charge) * dt * reste * dens); j--;) { const g = Math.random(), a = alea(.6, .97); roue(e, Math.random() * 4 | 0, Math.random(), dt); motte(RX, RY, e.z + alea(0, .3), vx * a + alea(-.8, .8), vy * a + alea(-.8, .8), (c.vz || 0) * .5 + alea(-1, 1), alea(1.2, 2.2), e.sol, .008 + g * g * .03, choisir(dure)); }
    }
    if (v > 14 && e.tv > .1) for (let j = compte(e, 9, 46 * dt * Math.min(1, v / 34) * dens); j--;) { const s = signe(), l = s * alea(1.05, 2.3), b = alea(-2, 4.5); trait(e.x + e.co * b - e.si * l, e.y + e.si * b + e.co * l, e.z + alea(.1, 1.7), vx * .35, vy * .35, 0, alea(.18, .32), e.sol, alea(.01, .022), alea(.07, .16), nuit ? .5 : 1, VAPEUR); }
  }
  /* Réception : couronne de poussière au ras du sol, gerbe si on tombe dans l'eau ou la boue, étincelles si la caisse touche.
     force : vitesse verticale à l'impact (m/s) */
  function atterrir(e, c, v, force, zone, dens, many) {
    const k = borne((force - 1.5) / 7, .12, 1.35) * (many ? .5 : 1), [nuage, dure] = matiereSol(), vx = c.vx, vy = c.vy, z = e.z; e.marque = heure + .1 + .16 * k;
    if (zone) eclabousser(e, c, v, dens, zone === 'eau' ? null : VASE, .7 + .65 * k);
    else for (let w = 0; w < 4; w++) {
      const nb = (dure ? 9 : 4) * k * Math.max(.5, dens); roue(e, w, 0, 0);
      for (let i = 0; i < nb; i++) { const a = (i + Math.random()) / nb * 6.283, r = alea(1.8, 4.6) * (.5 + .6 * k), g = alea(.2, .55); bouffee(RX, RY, z + .12, vx * g + Math.cos(a) * r, vy * g + Math.sin(a) * r, alea(.4, 1.7) * (.6 + k * .6), alea(.9, 2.1) + k * .4, .24, alea(1.2, 2.4) * (.7 + .45 * k), (dure ? .74 : .4) * alea(.75, 1), z, nuage, .15); }
      if (dure) for (let i = 13 * k * dens; i > 0; i--) { const a = alea(0, 6.283), r = alea(.5, 4.2), g = Math.random(), f = alea(.15, .85); motte(RX, RY, z + .06, vx * f + Math.cos(a) * r, vy * f + Math.sin(a) * r, alea(1, 5) * (.5 + .6 * k), alea(1.3, 2.8), z, .01 + g * g * .05, choisir(dure)); }
    }
    // la caisse tape : gerbe d'étincelles sous le plancher
    if (force > 5.5 && zone !== 'eau') for (let i = (18 + 60 * k) * Math.max(.4, dens); i > 0; i--) { const b = alea(-1.8, 1.2), l = alea(-.7, .7), a = alea(.4, .98); etincelle(e.x + e.co * b - e.si * l, e.y + e.si * b + e.co * l, z + .08, vx * a - e.si * l * 6, vy * a + e.co * l * 6, alea(.4, 2.2 + 2.6 * k), alea(.3, .9), z, Math.random()); }
  }

  /* Canyon : panache de sable soulevé par les quatre roues, énorme sur le bas-côté et en glisse, avec graviers et herbe sèche */
  function panache(e, c, v, n, pas, dt, dens, bord, off, pair) {
    const f = Math.min(1, v / 38), fort = bord ? 1 : 0, vx = c.vx, vy = c.vy, z = e.z;
    for (let j = compte(e, 2, pas * (.36 + .4 * f + fort * 1. + n * .5) * dens); j--;) {
      const k = j + pair & 1, bas = Math.random() < .3; roue(e, k, Math.random(), dt); const a = alea(.05, .3), l = Math.sign(infos.roues[k][1]) * alea(.2, 1.5), g = .8 + .7 * f + .75 * fort + n * .5;
      bouffee(RX, RY, z + .18, vx * a - e.si * l + alea(-.8, .8), vy * a + e.co * l + alea(-.8, .8), alea(.5, 2.2) + fort * 1.1, bas ? alea(.5, 1) : alea(1.3, 3) + fort * .5, alea(.2, .4), alea(1.1, 2.3) * g, Math.min(.62, .12 + .2 * f + .25 * fort + .18 * n), z, SABLE, -.12);
    }
    for (let j = compte(e, 3, pas * (.16 + 2.4 * fort + 1.1 * n) * f * dens); j--;) {
      const k = (bord ? (infos.roues[0][1] > 0 === off > 0 ? 0 : 1) : j & 1), a = alea(.1, .75), s = Math.random(); roue(e, k, Math.random(), dt);
      eclat(RX, RY, z + .06, vx * a + alea(-2.6, 2.6), vy * a + alea(-2.6, 2.6), alea(1, 5.5), alea(1.4, 3), z, .009 + s * s * .035, choisir(ROCHE), alea(.8, 2.2), .05);
    }
    if (bord) for (let j = compte(e, 4, pas * .5 * dens); j--;) { roue(e, j & 1, Math.random(), dt); const a = alea(.1, .6); feuille(RX, RY, z + .08, vx * a + alea(-2, 2), vy * a + alea(-2, 2), alea(1.5, 5), alea(1.2, 2.6), z, 2, alea(.06, .14), choisir(PAILLE), 1.1, 6, .1); }
  }

  /* Hiver : la neige soulevée remplace la fumée des pneus. Voile bas derrière chaque roue, grande plume qui reste en l'air,
     grains brillants, paquets arrachés en glisse, et gerbe quand une roue mord la congère du bord. */
  function poudreuse(e, c, v, n, pas, dt, dens, bord, off, pair, many, cb) {
    const f = Math.min(1, v / 42), z = e.z, vx = c.vx, vy = c.vy, ch = Math.sign(c.vl || 0), k = env.theme() === 'tokyo' ? .5 : env.theme() === 'canyon' ? .75 : 1, fort = bord ? 1 : 0;
    const t = n > .12 ? teinteCombo(cb * .8, NEIGE).map((q, i) => q * .6 + NEIGE[i] * .4) : NEIGE, em = n > .12 && cb > .4 ? nuit ? .28 : .12 : nuit ? .03 : 0;
    // voile bas, collé à la route
    for (let j = compte(e, 0, pas * (.4 + 1.1 * f + n * 1.4 + fort * .5) * k * dens); j--;) {
      const w = j + pair & 1, a = alea(.25, .55), l = Math.sign(infos.roues[w][1]) * alea(-.3, 1.3) + ch * n * alea(0, 3.4); roue(e, w, Math.random(), dt);
      bouffee(RX + alea(-.1, .1), RY + alea(-.1, .1), z + .12, vx * a - e.si * l, vy * a + e.co * l, alea(.4, 1.5), alea(.5, 1.1), alea(.14, .24), alea(.8, 1.6) * (1 + n * .4), .22 + .2 * f + .25 * n, z, t, .5, em);
    }
    if (!many) sillageGlisse(e, c, n, pas, dt, dens, t, em, k, pair);
    // grande plume : monte, s'étale et retombe lentement
    for (let j = compte(e, 1, pas * (.06 + .6 * f * f + n * .8 + fort * .35) * k * dens); j--;) {
      const w = j + pair & 1, a = alea(.08, .3), l = ch * n * alea(.6, 4.5) + alea(-1, 1); roue(e, w, Math.random(), dt);
      bouffee(RX - e.co * .5, RY - e.si * .5, z + alea(.2, .5), vx * a - e.si * l, vy * a + e.co * l, alea(1.1, 2.8) * (.6 + .6 * Math.max(f, n)), alea(1.5, 3.3) * (many ? .7 : 1), alea(.3, .5), alea(2, 3.7) * (.6 + .5 * Math.max(f, n)), Math.min(.55, .10 + .2 * f + .3 * n), z, t, .12, em);
    }
    // grains
    for (let j = compte(e, 3, pas * (1.6 * f + 5 * n + 2.6 * fort) * k * dens); j--;) {
      const w = j & 1, a = alea(.2, .8), l = Math.sign(infos.roues[w][1]) * alea(-.8, 2.6) + ch * n * alea(0, 6); roue(e, w, Math.random(), dt);
      filets.ne(RX, z + alea(.05, .3), -RY, vx * a - e.si * l, alea(.8, 4.4), -(vy * a + e.co * l), alea(.5, 1.1), alea(.010, .026), alea(.001, .004), Math.random(), 0, z, -alea(1.6, 3), 7, .5, ...POUDRE, .75);
    }
    // paquets de neige tassée
    for (let j = compte(e, 2, pas * (.12 * f + 1.7 * n + 1.5 * fort) * k * dens); j--;) {
      const w = fort && Math.random() < .7 ? (infos.roues[0][1] > 0 === off > 0 ? 0 : 1) : j & 1, a = alea(.25, .85), l = ch * n * alea(0, 5) + alea(-2, 2), g = Math.random(); roue(e, w, Math.random(), dt);
      eclat(RX, RY, z + .08, vx * a - e.si * l, vy * a + e.co * l, alea(.9, 3.6) + fort * .8, alea(.9, 2), z, .012 + g * g * .042, POUDRE, alea(1.6, 3), .1);
    }
    // une roue dans la congère : la neige gicle vers l'extérieur
    if (fort && v > 8) for (let j = compte(e, 4, pas * 1.1 * k * dens); j--;) {
      const s = Math.sign(off), w = infos.roues[0][1] > 0 === s > 0 ? 0 : 1, a = alea(.25, .6), l = s * alea(-.6, 2.2); roue(e, w, Math.random(), dt);
      bouffee(RX - e.si * s * .2, RY + e.co * s * .2, z + .2, vx * a - e.si * l, vy * a + e.co * l, alea(1.6, 4) * (.5 + .5 * f), alea(.7, 1.5), .2, alea(1, 2.1), .5, z, NEIGE, 2.2, em);
    }
    if (n > .12 && cb > .8) for (let j = compte(e, 5, pas * .4 * Math.min(1.6, cb * .6) * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); braise(RX, RY, z + .15, vx * alea(.15, .5) + alea(-1.5, 1.5), vy * alea(.15, .5) + alea(-1.5, 1.5), alea(.5, 2.6), alea(.7, 1.6), z, t); }
  }
  /* Panache de glisse : bouffées serrées et brèves, entraînées par la voiture, qui restent donc dans l'image derrière les roues.
     Elles partent vers l'extérieur du virage et vers l'arrière, jamais devant : la route à voir reste libre. La couleur est celle de la chaîne. */
  function sillageGlisse(e, c, n, pas, dt, dens, f, em, force, pair) {
    const ch = Math.sign(c.vl || 0), vx = c.vx, vy = c.vy, z = e.z, m = Math.max(0, n - .15) * force; if (m <= 0) return;
    for (let j = compte(e, 15, (pas * 2.1 + dt * 9) * m * dens); j--;) {
      const w = j + pair & 1, a = alea(.42, .8), l = ch * alea(.3, 3.4), g = Math.random(); roue(e, w, Math.random(), dt);
      bouffee(RX - e.co * .25 + alea(-.1, .1), RY - e.si * .25 + alea(-.1, .1), z + .16, vx * a - e.co * 1.5 - e.si * l, vy * a - e.si * 1.5 + e.co * l, alea(.3, 1.7), alea(.45, .95), alea(.18, .28), alea(.9, 1.8) * (.75 + .45 * n), (.42 + .3 * g) * Math.min(1, .5 + n), z, f, -.5, em * (1 + g * .6));
    }
  }
  // Air froid : l'échappement fume à basse vitesse, davantage quand on accélère
  function buee(e, c, v, dt, dens) {
    const k = (1 - borne((v - 6) / 26, 0, 1)) * (.45 + .55 * borne(c.gas || 0, 0, 1)); if (k < .03 || e.dc > 45) return;
    for (let j = compte(e, 8, 17 * dt * k * Math.max(.5, dens)); j--;) { const q = infos.pipes[Math.random() * infos.pipes.length | 0], s = infos.pipes.length < 2 && Math.abs(q[2]) > .1 ? signe() : 1, w = q[2] * s, x = e.x + e.co * (q[0] - .1) + e.si * w, y = e.y + e.si * (q[0] - .1) - e.co * w; bouffee(x, y, e.z + q[1], c.vx * .75 - e.co * alea(.8, 1.8), c.vy * .75 - e.si * alea(.8, 1.8), alea(.05, .3), alea(.9, 1.8), .07, alea(.5, .95), .26 * k + .06, e.z, BUEE, -.7, nuit ? .05 : 0); }
  }

  /* Route mouillée : brume d'eau continue, gouttes des roues, et vraies gerbes latérales à l'entrée des flaques */
  function eau(e, c, v, n, pas, dt, dens, off, pair, many) {
    const pluie = env.theme() === 'tokyo', dedans = flaque(e.x, e.y, off), f = (Math.min(1, (v - 5) / 25) + n * .7) * (pluie || dedans ? 1 : .4), z = e.z, vx = c.vx, vy = c.vy, ch = Math.sign(c.vl || 0), q = env.level();
    for (let j = compte(e, 2, pas * 1.9 * f * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); const a = alea(.3, .6); bouffee(RX, RY, z + .2, vx * a + alea(-1, 1), vy * a + alea(-1, 1), alea(.8, 2.4), alea(.35, .8), alea(.2, .34), alea(1, 2), .05 + .085 * f, z, EAU, 1.6); }
    for (let j = compte(e, 3, pas * 5 * f * dens * (q > 1 ? 1 : .5)); j--;) { const k = j & 1; roue(e, k, Math.random(), dt); const a = alea(.35, .85), l = Math.sign(infos.roues[k][1]) * alea(-.6, 2.4) + ch * n * alea(0, 5); goutte(RX, RY, z + alea(.05, .35), vx * a - e.si * l, vy * a + e.co * l, alea(.8, 4.2), z); }
    if (many || v < 10) return;
    // sillage d'embruns : à grande vitesse, un nuage haut qui reste suspendu derrière la voiture
    if (v > 22) for (let j = compte(e, 1, pas * .22 * Math.max(0, f - .5) * dens); j--;) { roue(e, j + pair & 1, Math.random(), dt); const a = alea(.15, .4); bouffee(RX - e.co * .6, RY - e.si * .6, z + .3, vx * a + alea(-1, 1), vy * a + alea(-1, 1), alea(1.4, 3), alea(.9, 1.8), .3, alea(1.6, 2.7), .11, z, EAU, .9); }
    if (dedans && !e.eau && heure - e.gerbe > .3) { e.gerbe = heure; gerbe(e, c, v, dens); if (v > 20) mouiller(e, EAU, (v - 14) / 40); } e.eau = dedans ? 1 : 0;
    if (dedans) for (let j = compte(e, 6, pas * 4 * f * dens); j--;) { const k = j & 1, s = Math.sign(infos.roues[k][1]), a = alea(.35, .7), l = s * alea(2, 5.5) * f; roue(e, k, Math.random(), dt); goutte(RX - e.si * s * .15, RY + e.co * s * .15, z + .06, vx * a - e.si * l, vy * a + e.co * l, alea(1.2, 3.4) * (.6 + f * .4), z); }
    // pétales trempés décollés du sol
    if (pluie) for (let j = compte(e, 4, pas * .09 * dens); j--;) { const l = alea(-1.4, 1.4), a = alea(.15, .5); feuille(e.x - e.co * 1.5 - e.si * l, e.y - e.si * 1.5 + e.co * l, z + .1, vx * a - e.si * l, vy * a + e.co * l, alea(1.2, 3.2), alea(1.6, 3), z, 3, alea(.035, .06), choisir(PETALE), 1.6, 3.4, .25); }
  }
  function gerbe(e, c, v, dens) {
    const f = Math.min(1.15, v / 30), z = e.z;
    for (let k = 0; k < 4; k++) {
      const s = Math.sign(infos.roues[k][1]), av = k > 1 ? 1 : .7; roue(e, k, 0, 0); const x = RX - e.si * s * .16, y = RY + e.co * s * .16;
      for (let i = 26 * dens * av; i > 0; i--) { const u = Math.random(), l = s * (1.2 + 5.4 * u) * f, a = alea(.3, .72); goutte(x + alea(-.3, .3) * e.co, y + alea(-.3, .3) * e.si, z + .05, c.vx * a - e.si * l, c.vy * a + e.co * l, (1.1 + 3.6 * (1 - u * .6)) * f * alea(.7, 1.1), z); }
      for (let i = 0; i < 3; i++) { const l = s * alea(1.5, 4) * f, a = alea(.3, .55); bouffee(x, y, z + .15, c.vx * a - e.si * l, c.vy * a + e.co * l, alea(1.2, 2.8) * f, alea(.4, .8), .2, alea(.8, 1.5), .2, z, EAU, 2.4); }
    }
  }

  /* Fond plat qui touche : à très haute vitesse sur les bosses, ou dans une compression (la route remonte brusquement) */
  function basDeCaisse(e, c, v, pas, dt, dens, th) {
    if (dt > 0) { const vz = (e.sol - e.zl) / dt, k = 1 - Math.exp(-dt * 9), a = e.vz; e.zl = e.sol; if (Math.abs(vz) < 40) e.vz += (vz - e.vz) * k; e.cz += ((e.vz - a) / dt - e.cz) * k; }
    const f1 = th === 'stade', bosse = f1 && v > 50 && bruit(e.x * .045 + 90, e.y * .045 + 90, 1.5) > .66 - (v - 50) * .003, serre = v > 24 && e.cz > 5.5;
    if (!bosse && !serre) { e.bas = Math.max(0, e.bas - dt * 5); return; }
    e.bas = Math.min(1, e.bas + dt * 9);
    for (let j = compte(e, 7, (f1 ? 95 : 60) * dt * e.bas * dens); j--;) { const b = alea(-1.9, -.9), l = alea(-.35, .35), a = alea(.45, .92); etincelle(e.x + e.co * b - e.si * l, e.y + e.si * b + e.co * l, e.z + .05, c.vx * a - e.si * l * 5, c.vy * a + e.co * l * 5, alea(.4, 3.6), alea(.25, .75), e.z, Math.random()); }
    if ((th === 'touge' || th === 'canyon') && Traces.mode !== 'neige') for (let j = compte(e, 8, 14 * dt * e.bas * dens); j--;) bouffee(e.x - e.co * 1.5, e.y - e.si * 1.5, e.z + .1, c.vx * .3 + alea(-2, 2), c.vy * .3 + alea(-2, 2), .8, .7, .2, 1.6, .3, e.z, th === 'canyon' ? SABLE : CENDRE, 0);
  }

  /* ---------- accélération : onde, éclair, flammes ; k = force (1 = accélérateur de piste) ---------- */
  function boost(c, k = 1) {
    const e = etats.get(c); if (!e || e.x === undefined || e.dc > 160) return; e.elan = Math.min(1.4, Math.max(e.elan, k)); const x = e.x, y = e.y, z = e.z, vx = c.vx, vy = c.vy; reperes();
    for (let i = 0; i < 3; i++) anneau(x - e.co * (1 + i * .5), y - e.si * (1 + i * .5), z + .75, vx * (.95 - i * .14), vy * (.95 - i * .14), .3, .5, (2.9 + i * 1.5) * (.7 + .3 * k), .42 + i * .12, z, i === 1 ? FEU : CYAN, (nuit ? 1.5 : 2) * k * (i === 1 ? .6 : 1), i * .05);
    lueur(x - e.co * 2.3, y - e.si * 2.3, z + .5, 1.2 * k, .16, z, CYAN, 1.6); for (const m of [-1, 1]) eclaire(x - e.co * 2.6 - e.si * m * 1.7, y - e.si * 2.6 + e.co * m * 1.7, z + .35, 7, .45, CYAN, (nuit ? .7 : .8) * k, vx, vy); if (Rendu.actif && Rendu.actif.onde && e.dc < 13 && nYeux === 1 && !repos()) Rendu.actif.onde(x, z + .7, -y, .5 * k, .5, 6); petarade(e, 0, 1.5 * k); petarade(e, .12, 1.2 * k); petarade(e, .25, 1 * k);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; bouffee(x, y, z + .2, vx * .35 + Math.cos(a) * 4, vy * .35 + Math.sin(a) * 4, .6, .7, .3, 1.6, .2, z, Traces.mode === 'neige' ? NEIGE : env.theme() === 'canyon' ? SABLE : BLANC, 0); }
    if (Rendu.actif && e.dc < 13 && nYeux === 1) Rendu.actif.elan(k);
  }
  /* ---------- burn-out : roues arrière qui patinent sur place (voir depart.js) ----------
     k : force 0 à 1. o : { chaleur 0 à 1, rupteur, noie, loin (fantôme : moins de particules), frein, attente }.
     Le nuage s'épaissit avec la chaleur des pneus et part surtout vers l'extérieur, pour laisser voir la voiture et la route. */
  function patiner(c, p, k, dt, o) {
    const e = etats.get(c); if (!e || e.x === undefined || e.dc > 120) return; const I = reperes(), th = env.theme(), q = env.level(), z = zT(p.x, p.y) + (c.alt || 0), co = Math.cos(p.h), si = Math.sin(p.h), T = Traces.mode, hiver = T === 'neige', boue = th === 'boue' && !hiver, eau = T === 'eau' && !boue, ch = o.chaleur;
    const dens = [.4, .6, 1, 1.2][q] * (o.loin ? .5 : 1) * dt, vx = c.vx * .25, vy = c.vy * .25; e.frein = o.attente ? 1 : e.frein; const pn = e.pn ||= [0, 1].map(() => ({ x: 0, y: 0, m: 0, f: 0, i: -1, ok: false, b: new Float32Array(6) }));
    for (let w = 0; w < 2; w++) {
      const [rx, rz] = I.roues[w], s = Math.sign(rz) || 1, x = p.x + co * (rx - .1) - si * rz, y = p.y + si * (rx - .1) + co * rz, dehors = (a, b) => s * alea(a, b);
      if (k > .15) trace(pn[w], x, y, z, .16, boue ? 2 + k : hiver ? 2 : .55 + .45 * k, .05); else leve(pn[w]);
      if (boue) { // la terre arrachée part en gerbe haute vers l'arrière, avec des mottes
        // queue de coq : filets épais et mottes lancés haut vers l'arrière, rideau brun, puis brume d'eau plus claire qui dessine la gerbe
        for (let j = compte(e, 11, dens * 230 * k * k); j--;) { const v = alea(2, 9) * (.5 + .5 * k), l = dehors(-.8, 4.2); crachat(x - co * .25, y - si * .25, z + alea(.05, .3), vx - co * v - si * l, vy - si * v + co * l, alea(3, 9.5) * k, z, .02 + Math.random() ** 2 * .075, choisir(VASE)); }
        for (let j = compte(e, 12, dens * 95 * k * k); j--;) { const v = alea(1.5, 7.5), l = dehors(-1, 4.6); motte(x - co * .2, y - si * .2, z + .15, vx - co * v - si * l, vy - si * v + co * l, alea(3, 9) * k, alea(1.8, 3.4), z, .025 + Math.random() ** 2 * .15, choisir(VASE)); }
        for (let j = compte(e, 13, dens * (q < 2 ? 32 : 46) * k); j--;) { const l = dehors(.3, 3.8), v = alea(1, 4.6), m = choisir(VASE); bouffee(x - co * .3, y - si * .3, z + .2, vx - co * v - si * l, vy - si * v + co * l, alea(2.4, 6.4) * k, alea(1, 1.8), .2, alea(1, 2), alea(.6, .92), z, m, 4.5); }
        for (let j = compte(e, 14, dens * 11 * k); j--;) { const l = dehors(.8, 3.6), v = alea(.8, 3.4); bouffee(x - co * .4, y - si * .4, z + .4, vx - co * v - si * l, vy - si * v + co * l, alea(1.4, 3.6) * k, alea(1.5, 2.6), .3, alea(1.7, 2.9), .3, z, SECHE, .5); }
        continue;
      }
      const base = hiver ? NEIGE : th === 'canyon' ? Math.random() < .55 ? SABLE : BLANC : BLANC, gros = .8 + 1.05 * ch;
      /* Trois couches : un jet serré sous le pneu, que la gomme brûlante éclaire par-dessous ; une nappe lourde qui roule au ras du sol et enveloppe l'arrière ;
         des volutes qui montent sur les côtés. Rien n'est lancé vers l'avant : la route et les feux restent libres. */
      const tenue = q < 2 ? .8 : 1, braisier = hiver || eau ? 0 : borne((ch - .25) * 1.3, 0, 1) * k, roulis = Math.sin(heure * 2.3 + w * 2) * .5 + .5;
      for (let j = compte(e, 11, dens * 30 * k * (eau ? .8 : 1)); j--;) {
        const v = alea(1.8, 5.5) * (.5 + .5 * k), l = dehors(.1, 1.9), g = braisier * Math.random(), c = g > .3 ? [base[0], base[1] * (1 - .22 * g), base[2] * (1 - .42 * g)] : base;
        bouffee(x - co * .2, y - si * .2, z + .16, vx - co * v - si * l, vy - si * v + co * l, alea(.3, 1.5), alea(.7, 1.4), .13, alea(.75, 1.35) * gros, .55 + .25 * k, z, c, -.5, g > .3 ? (nuit ? .55 : .8) * g : 0);
      }
      for (let j = compte(e, 12, dens * (6 + 9 * ch) * k); j--;) { // nappe
        const v = alea(1.4, 5), l = dehors(-.4, 4.4); bouffee(x - co * .5 - si * s * .2, y - si * .5 + co * s * .2, z + .2, vx - co * v - si * l, vy - si * v + co * l, alea(.1, .5), alea(1.9, 3.1) * tenue, .32, alea(1.4, 2.3) * gros, .46 + .3 * ch, z, base, -.06);
      }
      for (let j = compte(e, 15, dens * (3.5 + 6 * ch) * k * (.6 + .8 * roulis)); j--;) { // volutes
        const v = alea(.2, 1.8), l = dehors(1.2, 3.8); bouffee(x - si * s * .3, y + co * s * .3, z + .4, vx - co * v - si * l, vy - si * v + co * l, alea(1, 2.4), alea(2.1, 3.5) * tenue, .32, alea(1.8, 2.9) * gros, .36 + .28 * ch, z, base, -1.05);
      }
      if (eau) for (let j = compte(e, 13, dens * 110 * k); j--;) { const v = alea(3, 9), l = dehors(-.6, 2.2); goutte(x - co * .25, y - si * .25, z + alea(.05, .25), vx - co * v - si * l, vy - si * v + co * l, alea(1, 4) * k, z); }
      else if (hiver) for (let j = compte(e, 13, dens * 60 * k); j--;) { const v = alea(3, 8), l = dehors(-.6, 2.4); crachat(x - co * .25, y - si * .25, z + .1, vx - co * v - si * l, vy - si * v + co * l, alea(1.2, 4.5) * k, z, alea(.01, .026), POUDRE, .9); }
      else {
        for (let j = compte(e, 13, dens * 26 * k); j--;) { const v = alea(2, 7), l = dehors(-1, 1.6); eclat(x, y, z + .08, vx - co * v - si * l, vy - si * v + co * l, alea(.8, 3.6), alea(1.2, 2.6), z, th === 'canyon' ? alea(.012, .034) : alea(.007, .02), th === 'canyon' ? choisir(ROCHE) : GOMME, alea(1, 3), 0); }
        if (ch > .35) for (let j = compte(e, 14, dens * 34 * (ch - .3) * k); j--;) { const v = alea(1, 6), l = dehors(-.8, 1.6); braise(x, y, z + .1, vx - co * v - si * l, vy - si * v + co * l, alea(.4, 2.4), alea(.5, 1.3), z, FEU); }
      }
      // gomme brûlante : le bas du pneu rougeoie
      if (ch > .2 && !hiver && !eau && (e.chaud = (e.chaud || 0) - dt) < 0) { if (w) e.chaud = .05; lueur(x, y, z + .12, .36 + .24 * ch, .11, z, FEU, (nuit ? .75 : 1.2) * (ch - .12) * k); if (!w) eclaire(p.x - co * 1.5, p.y - si * 1.5, z + .25, 4, .12, FEU, (nuit ? .8 : .7) * (ch - .12) * k); }
    }
    if (o.rupteur && heure - e.feu > .1) { e.feu = heure; petarade(e, 0, alea(.8, 1.35)); }
    if (o.noie) { // moteur noyé : hoquets de fumée noire
      if (heure - (e.toux || -9) > .24) { e.toux = heure; if (Math.random() < .5) petarade(e, 0, .5); for (const u of I.pipes.slice(0, 2)) for (let j = 0; j < 5 * (q < 2 ? .6 : 1); j++) bouffee(p.x + co * (u[0] - .2) + si * u[2], p.y + si * (u[0] - .2) - co * u[2], z + u[1], vx - co * alea(.4, 2), vy - si * alea(.4, 2), alea(.4, 1.4), alea(1, 2), .14, alea(.7, 1.3), .6, z, [.05, .05, .055], -.7); }
    }
  }
  // Coup de fouet d'un bon départ : flammes, couronne de fumée et traits de vitesse, sans rien devant la route
  function fouetter(c, k) {
    const e = etats.get(c); if (!e || e.x === undefined || e.dc > 160) return; e.elan = Math.max(e.elan, k); petarade(e, 0, 1.5 * k); petarade(e, .11, 1.3 * k); petarade(e, .24, k); e.feu = heure; const boue = env.theme() === 'boue';
    for (let i = 0; i < 14; i++) { const a = Math.PI * (.55 + .9 * i / 13), l = Math.cos(a), t = Math.abs(Math.sin(a)), w = alea(3, 6); bouffee(e.x - e.co * 1.2, e.y - e.si * 1.2, e.z + .25, (e.co * l - e.si * (i % 2 ? t : -t)) * w, (e.si * l + e.co * (i % 2 ? t : -t)) * w, alea(.5, 1.4), alea(1, 1.9), .4, alea(1.8, 2.8), .4 * k, e.z, boue ? VOILE : Traces.mode === 'neige' ? NEIGE : env.theme() === 'canyon' ? SABLE : BLANC, -.3); }
    if (Rendu.actif && e.dc < 16 && nYeux === 1) Rendu.actif.elan(k * .8);
  }
  // Traits de lumière qui défilent autour de la voiture tant que l'élan dure
  function filer(e, c, dt, dens) {
    for (let j = compte(e, 9, 150 * dt * e.elan * dens); j--;) { const a = alea(-.35, 3.49), r = alea(1.5, 4), l = Math.cos(a) * r, h = Math.max(.12, .7 + Math.sin(a) * r * .75), b = alea(-3, 11); trait(e.x + e.co * b - e.si * l, e.y + e.si * b + e.co * l, e.z + h, c.vx * .3, c.vy * .3, 0, alea(.2, .36), e.z, alea(.018, .04), alea(.1, .24), alea(1.2, 3) * (nuit ? 1.2 : 2.4), Math.random() < .72 ? CYAN : FEU); }
  }
  function petarade(e, retard, force) { reperes().pipes.slice(0, 4).forEach((q, k) => { if (feux.length < NFLAMME) feux.push({ e, q, t: -retard - k * .012, d: alea(.07, .13), f: force * alea(.8, 1.15), s: Math.random(), neuf: true, chef: !k }); }); }
  /* Lampe libre : une seule à la fois. Les feux de départ la gardent allumée (depart.js) ; un bouquet ou une flamme la prend un instant quand elle est libre.
     portee : plus le nombre est petit, plus la lumière va loin. */
  let fixeOn = false; const eclair = { k: 0, d: 1, c: [0, 0, 0] };
  function allumer(x, y, z, c, portee = .02) { fixeOn = !!c; if (c) { U.uFeu.value.set(x, z, -y, portee); U.uFeuC.value.set(...c); eclair.k = 0; } else U.uFeuC.value.set(0, 0, 0); }
  function eclairer(x, y, z, c, force, duree, portee) { if (fixeOn || eclair.k > force) return; U.uFeu.value.set(x, z, -y, portee); eclair.k = force; eclair.d = duree; eclair.c = c; }
  function faiblir(dt) { if (fixeOn || !eclair.k) return; eclair.k = Math.max(0, eclair.k * Math.exp(-dt * 3 / eclair.d) - .002); const c = eclair.c, k = eclair.k; U.uFeuC.value.set(c[0] * k, c[1] * k, c[2] * k); }
  const plusProche = (x, y) => { let r = null, d = 1e9; for (const L of [vues, anciennes]) for (const e of L) { const q = Math.hypot(e.x - x, e.y - y); if (q < d) { d = q; r = e; } } return r; };

  /* ---------- choc contre un mur : force 0..1 et plus ---------- */
  function choc(x, y, z, force = .5) {
    const th = env.theme(), k = borne(force, .15, 1.6), sol = Math.min(z, zT(x, y)), vo = plusProche(x, y), c = vo && Math.hypot(vo.x - x, vo.y - y) < 5 ? vo.c : null; if (vo) vo.choc = heure;
    let vx = 0, vy = 0, nx = 0, ny = 0; if (c) { vx = c.vx; vy = c.vy; nx = vo.x - x; ny = vo.y - y; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; } if (z - sol < .1) z = sol + .45;
    let A = 0, B = 0; const jet = (a, b, w) => { const f = alea(a, b), g = alea(0, w), o = alea(0, 6.283); A = vx * f + nx * g + Math.cos(o) * w * .4; B = vy * f + ny * g + Math.sin(o) * w * .4; }, dens = [.35, .6, 1, 1][env.level()];
    for (let i = (40 + 105 * k) * dens; i > 0; i--) { jet(.05, 1.05, 3 + 5 * k); etincelle(x + alea(-.3, .3), y + alea(-.3, .3), z + alea(-.25, .3), A, B, alea(-1, 3 + 5 * k), alea(.4, 1.3), sol, Math.random()); }
    // la gerbe : un éventail rasant, serré, qui file le long du mur dans le sens de la course, puis rebondit sur la route
    for (let i = (24 + 60 * k) * dens; i > 0; i--) { const u = Math.random(), a = alea(.55, 1.25), b = alea(.2, 2.2 + 3 * k) * u, t = alea(0, .09); filets.ne(x + vx * t, z + alea(-.25, .2), -(y + vy * t), vx * a + nx * b, alea(-.6, 2.4 + 2.6 * k) * u, -(vy * a + ny * b), alea(.35, .95), alea(.010, .022), alea(.05, .1), Math.random(), alea(4, 9), sol, alea(.35, .6), 0, .7, 1, .62, .3, .3, t); }
    const P = CARROSSERIE[th] || CARROSSERIE.tokyo; for (let i = (8 + 26 * k) * dens; i > 0; i--) { jet(.1, .85, 2.5 + 3 * k); const g = Math.random(); eclat(x + alea(-.3, .3), y + alea(-.3, .3), z + alea(-.2, .3), A, B, alea(1, 3 + 4 * k), alea(3, 6), sol, .03 + g * g * .13, choisir(P), alea(.35, .8), .9); }
    // éclats du mur lui-même : béton, terre ou roche, et son nuage
    const mur = th === 'canyon' ? ROCHE : null, nuage = Traces.mode === 'neige' ? NEIGE : th === 'canyon' ? SABLE : th === 'touge' || th === 'boue' ? TERRE : CENDRE, ample = th === 'canyon' ? 1.7 : 1.15;
    for (let i = (10 + 26 * k) * dens; i > 0; i--) { jet(.05, .6, 3 + 3 * k); const g = Math.random(); eclat(x - nx * .2, y - ny * .2, z + alea(-.4, .5), A, B, alea(1, 3.5 + 3 * k), alea(2.5, 5), sol, .015 + g * g * .07, mur ? choisir(mur) : CENDRE, alea(.7, 1.8), .05); }
    for (let i = 0, nb = 6 + 10 * k; i < nb; i++) { // le nuage naît tout le long du frottement, bas et étiré, puis s'épaissit et retombe
      const t = i / nb * .16, a = alea(.08, .62), b = alea(.3, 3.2), g = Math.random(); bouffee(x + vx * t - nx * .15, y + vy * t - ny * .15, sol + alea(.12, .3 + .7 * g), vx * a + nx * b, vy * a + ny * b, alea(.1, .9) + 1.6 * g * k, alea(.7, 1.3) + g, alea(.12, .24), alea(.6, 1.1 + g) * ample, alea(.24, .5), sol, nuage, g < .5 ? .35 : -.2, 0, t);
    }
    if (Traces.mode === 'neige') { for (let i = (20 + 50 * k) * dens; i > 0; i--) { jet(.05, .7, 4); const g = Math.random(); eclat(x, y, z + alea(-.2, .7), A, B, alea(1, 5), alea(1.2, 2.4), sol, .015 + g * g * .06, POUDRE, alea(1.6, 3), .1); } for (let i = 0; i < 4 + 7 * k; i++) { jet(.05, .4, 2); bouffee(x, y, z + alea(0, .7), A, B, alea(.5, 2.5), alea(1.2, 2.6), .3, alea(1.6, 3), .5, sol, POUDRE, .1); } }
    if (th === 'touge' && Traces.mode !== 'neige') for (let i = 26 * k * dens; i > 0; i--) { jet(.05, .5, 4); feuille(x, y, z + alea(0, .8), A, B, alea(1.5, 5), alea(2.5, 5), sol, 1, alea(.05, .095), choisir(ERABLE), 1.4, 2.4, .4); }
    if (Traces.mode === 'eau') for (let i = 40 * k * dens; i > 0; i--) { jet(.1, .8, 5); goutte(x, y, sol + .15, A, B, alea(1, 5), sol); }
    if (Traces.mode === 'boue') for (let i = 34 * k * dens; i > 0; i--) { jet(.05, .7, 4); const g = Math.random(); motte(x, y, z + alea(-.2, .4), A, B, alea(1, 5.5), alea(1.2, 2.6), sol, .014 + g * g * .06, choisir(VASE)); }
    lueur(x, y, z, .5 + k * .45, .09, sol, [1, .72, .4], 2.4); eclaire(x - nx * .45, y - ny * .45, z, 5 + 3 * k, .26, [1, .6, .26], (nuit ? 1.1 : 1) * (.5 + k), vx * .7, vy * .7);
    if (k > .55 && vo && vo.dc < 13 && nYeux === 1 && !repos() && Rendu.actif && Rendu.actif.onde) Rendu.actif.onde(x, z, -y, .3 * k, .32, 3.2);
    if (Rendu.actif && c && vo.dc < 13 && nYeux === 1) Rendu.actif.secousse(k);
  }


  /* ---------- tas qui éclatent (feuilles, bonhomme de neige, pneus...) : voir decor/tas.js pour les gros débris ----------
     tas(genre, peau, c, force, decalage, moi, x, y) : c est l'état de la voiture ; force 0..1 ; decalage -1..1 ; moi : voiture d'un joueur (écran et secousse).
     x, y : centre du tas (facultatif, sinon juste devant la voiture). La matière part sur les côtés et reste basse dans l'axe : la caméra la traverse en moins d'un quart de seconde.
     Peau : k (0 lamelles, 1 morceaux), forme et taille des lamelles, teintes, nuage [teinte, opacité, rayon], brille, ec (teinte de l'écran), g (0 rond, 1 lamelle : trace collée). */
  const KRAFT = ['#b98a55', '#a37443', '#cda06c', '#8d6238'].map(teinte), JOUET = ['#ff3d6e', '#ffd21f', '#1fb6ff', '#ffffff'].map(teinte), TISSU = ['#8d2f2a', '#36557a', '#c9a45c', '#dcc083'].map(teinte), SOMBRE = [GOMME, [.05, .05, .055], [.10, .095, .09]];
  const peauTas = (k, forme, t0, t1, teintes, nuage, op, brille, ec) => ({ k, forme, t0, t1, teintes, nuage, op, brille, ec });
  const PEAUX = {
    feuilles: peauTas(0, 1, .07, .15, ERABLE, TERRE, .16, .2, ERABLE[0]), petales: peauTas(0, 3, .05, .09, PETALE, BLANC, .1, .2, PETALE[0]), herbe: peauTas(0, 2, .09, .19, HERBE, TERRE, .12, .1, HERBE[1]), foin: peauTas(0, 2, .12, .26, PAILLE, PAILLE[0], .22, .1, PAILLE[0]),
    cartons: peauTas(0, 0, .07, .19, KRAFT, TERRE, .14, .05, KRAFT[0]), poudreuse: peauTas(1, 0, .025, .09, [POUDRE], POUDRE, .34, .1, POUDRE), neige: peauTas(1, 0, .035, .15, [POUDRE, NEIGE], POUDRE, .3, .1, POUDRE),
    epouvantail: peauTas(0, 2, .1, .22, TISSU, PAILLE[0], .16, .1, PAILLE[0]), gonflable: peauTas(0, 0, .07, .15, JOUET, BLANC, .14, 1.2, JOUET[0]), pneus: peauTas(1, 0, .03, .1, SOMBRE, CENDRE, .26, .25, SOMBRE[2]),
  };
  const DEFAUT_TAS = { feuilles: 'feuilles', bonhomme: 'neige', pneus: 'pneus' }, peauDe = (genre, peau) => PEAUX[peau] || PEAUX[DEFAUT_TAS[genre]] || PEAUX.feuilles;
  const repos = () => calme || typeof document !== 'undefined' && document.body.classList.contains('calme'); // « mouvements réduits », du système ou du jeu
  // Plafond de matière vivante par qualité, partagé par toutes les voitures ; il se recharge en une seconde environ
  const tasMax = () => [40, 120, 240, 340][env.level()] * (small ? .6 : 1); let tasBudget = 200, tasDernier = 0;
  function depenser(n) { const max = tasMax(); tasBudget = Math.min(max, tasBudget + (heure - tasDernier) * max); tasDernier = heure; n = Math.max(0, Math.min(n, tasBudget)) | 0; tasBudget -= n; return n; }
  function grain(P, x, y, z, vx, vy, vz, vie, sol) {
    const g = Math.random(), t = P.t0 + (P.t1 - P.t0) * g * g, c = P.teintes[Math.random() * P.teintes.length | 0];
    if (P.k) eclat(x, y, z, vx, vy, vz, vie, sol, t, c, alea(1, 2.4), P.brille); else feuille(x, y, z, vx, vy, vz, vie, sol, P.forme, t, c, alea(1.5, 2.3), alea(3, 5.5), .3, P.brille);
  }
  function tas(genre, peau, c, force = .5, decalage = 0, moi = false, x, y) {
    if (!c) return; const P = peauDe(genre, peau), f = Number.isFinite(force) ? borne(force, .08, 1) : .5, d = Number.isFinite(decalage) ? borne(decalage, -1, 1) : 0, e = etats.get(c); if (!e || e.x === undefined || e.dc > 110) return;
    const co = e.co, si = e.si, v = Math.min(60, Math.hypot(c.vx || 0, c.vy || 0)), fin = repos() ? .5 : 1; if (!Number.isFinite(x) || !Number.isFinite(y)) { x = e.x + co * 1.6; y = e.y + si * 1.6; }
    const sol = zT(x, y), haut = genre === 'bonhomme' ? 1.5 : genre === 'pneus' ? .9 : .7; auteur = e.num || 0;
    for (let n = depenser([24, 76, 140, 190][env.level()] * (small ? .6 : 1) * (.45 + .55 * f) * (moi ? 1 : e.dc > 45 ? .35 : .7) * fin * (genre === 'pneus' ? .5 : 1)); n > 0; n--) {
      const s = Math.random() < .5 + d * .3 ? -1 : 1, u = Math.random(), l = s * (.5 + u * 1.3), w = s * (1.2 + 5.5 * u) * (.5 + .7 * f), a = v * alea(.04, .5), h = alea(.08, haut) * (.45 + .55 * u);
      grain(P, x - si * l + co * alea(-.7, .7), y + co * l + si * alea(-.7, .7), sol + h, co * a - si * w, si * a + co * w, alea(.6, 2.4) + 3 * u * f, P.k ? alea(.7, 1.6) : alea(1, 2.3), sol);
    }
    // nuage bref, rejeté des deux côtés, rien au milieu ; il avance avec la voiture et meurt avant que la caméra (7 m derrière) ne l'atteigne
    for (let i = depenser([3, 4, 6, 8][env.level()] * (.5 + .5 * f) * fin); i > 0; i--) { const s = i & 1 ? 1 : -1, w = s * alea(3.5, 7.5) * (.6 + .5 * f), a = v * alea(.45, .75), l = s * alea(1.25, 1.9); bouffee(x - si * l, y + co * l, sol + alea(.1, .4), co * a - si * w, si * a + co * w, alea(.2, 1), alea(.2, .36), .15, alea(.55, .95) * (.7 + .4 * f), P.op, sol, P.nuage, .6); }
    e.tasT = e.tasD = (.45 + .5 * f) * fin; e.tasF = f; e.tasP = P; if (e.dc < 45 && !e.air) salir(e, P, f);
    if (moi) { if (fin === 1) { e.ecC = null; e.ecT = heure; e.ecF = f * (genre === 'pneus' ? .45 : 1); e.ecG = Math.random() * 50; } if (Rendu.actif && fin === 1 && e.dc < 16 && nYeux === 1) Rendu.actif.secousse((genre === 'pneus' ? .6 : genre === 'bonhomme' ? .42 : .2) * (.4 + .6 * f)); }
  }
  // Courte traînée : ce qui s'était accroché s'envole au ras du sol, de part et d'autre des roues arrière
  function trainer(e, c, v, dt, many) {
    e.tasT -= dt; if (v < 3 || e.dc > 70 || !e.tasP) return; const P = e.tasP, k = Math.max(0, e.tasT / e.tasD);
    for (let n = compte(e, 16, dt * k * [18, 34, 60, 80][env.level()] * (.4 + .6 * e.tasF) * (many ? .5 : 1) * (P.k ? .7 : 1)); n > 0 && depenser(1); n--) { const s = signe(), l = s * alea(.6, 1.05), w = s * alea(.3, 2), a = alea(.15, .6); grain(P, e.x - e.co * 1.9 - e.si * l, e.y - e.si * 1.9 + e.co * l, e.z + alea(.08, .45), c.vx * a - e.si * w, c.vy * a + e.co * w, alea(.2, 1.4), alea(.5, 1.1), e.sol); }
  }
  /* Traces sur la carrosserie : quelques lamelles ou paquets posés sur le capot, le toit et le coffre, emportés en une à trois secondes. La hauteur de la tôle est lue une fois par modèle. */
  const NM = small ? 16 : 40, PLACES = [[1.55, .34], [1.25, -.42], [1.8, -.12], [.98, .16], [.05, .28], [-.3, -.3], [-1.55, .42], [-1.75, -.28]], tole = PLACES.map(() => [0, 0, 1, 0]);
  const colles = Array.from({ length: NM }, () => ({ e: null, p: 0, t: 0, d: 1, r: .1, a: 0, g: 0, c: POUDRE })), ca = new Float32Array(NM * 12), cbuf = new THREE.InstancedInterleavedBuffer(ca, 12, 1).setUsage(THREE.DynamicDrawUsage), cg = new THREE.InstancedBufferGeometry(); let nCol = 0, toleDe = null;
  cg.index = carre.index; cg.setAttribute('position', carre.attributes.position); ['iP', 'iN', 'iC'].forEach((k, i) => cg.setAttribute(k, new THREE.InterleavedBufferAttribute(cbuf, 4, i * 4))); cg.instanceCount = 0;
  const colle = new THREE.Mesh(cg, matiere(`attribute vec4 iP,iN,iC;varying vec3 vP,vN,vC;varying vec3 vK;
    void main(){vec3 n=normalize(iN.xyz),a=normalize(cross(n,vec3(sin(iN.w),.01,cos(iN.w)))),b=cross(a,n);vec2 q=position.xy;float g=step(.5,iC.w);
      vK=vec3(q,iC.w);vP=iP.xyz+(a*q.x+b*q.y*mix(1.,.55,g))*iP.w+n*.012;vN=n;vC=iC.rgb;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, BROUILLARD + LUM + PLEIN + `varying vec3 vP,vN,vC;varying vec3 vK;
    void main(){float r=length(vK.xy),w=1.;if(vK.z<.5)w=.8+.2*sin(atan(vK.y,vK.x)*3.+vC.x*9.);else if(vK.z<1.5)w=1.;if(vK.z>1.5?abs(vK.y)>.3:r>w)discard;
      vec3 e=cameraPosition-vP,V=normalize(e),N=normalize(vN+(vK.z<.5?vec3(vK.x,0.,vK.y)*.5:vec3(0.)));gl_FragColor=vec4(mix(eclaire(vP,N,V,vC,.1),uFogC,brume(length(e))),1.);}`, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  colle.frustumCulled = false; colle.visible = false; scene.add(colle);
  function lireTole() {
    const d = env.model(); if (d === toleDe) return; toleDe = d; for (const q of tole) { q[0] = 0; q[1] = 0; q[2] = 1; q[3] = 0; }
    for (const b of d.body || []) { const g = b[0], P = g && g.attributes && g.attributes.position; if (!P || !P.array) continue; const a = P.array, st = P.isInterleavedBufferAttribute ? P.data.stride : P.itemSize, o0 = P.offset || 0, I = g.index ? g.index.array : null, n = I ? I.length : P.count;
      for (let i = 0; i + 2 < n; i += 3) { const A = (I ? I[i] : i) * st + o0, B = (I ? I[i + 1] : i + 1) * st + o0, C = (I ? I[i + 2] : i + 2) * st + o0, ax = a[A], az = a[A + 2], bx = a[B] - ax, bz = a[B + 2] - az, cx = a[C] - ax, cz = a[C + 2] - az, D = bx * cz - bz * cx; if (Math.abs(D) < 1e-7) continue;
        for (let k = 0; k < PLACES.length; k++) { const px = PLACES[k][0] - ax, pz = PLACES[k][1] - az, u = (px * cz - pz * cx) / D, w = (bx * pz - bz * px) / D; if (u < 0 || w < 0 || u + w > 1) continue; const by = a[B + 1] - a[A + 1], cy = a[C + 1] - a[A + 1], h = a[A + 1] + u * by + w * cy, q = tole[k]; if (h <= q[0] || h > 2.6) continue; let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1); q[0] = h; q[1] = nx / l; q[2] = ny / l; q[3] = nz / l; } } }
  }
  function salir(e, P, f) {
    lireTole(); const n = Math.min(PLACES.length, Math.round((env.level() < 1 ? 2 : 3) + 4 * f)); let k = Math.random() * PLACES.length | 0;
    for (let i = 0; i < n; i++, k = (k + 3) % PLACES.length) { if (tole[k][0] < .25 || tole[k][2] < .5) continue; const m = colles[nCol = (nCol + 1) % NM]; m.e = e; m.p = k; m.t = heure; m.d = alea(.9, 1.7) + (k < 4 ? .3 : .9) * Math.random(); m.g = P.k ? 0 : P.forme === 2 ? 2 : 1; m.r = P.k ? alea(.05, .12) * (P === PEAUX.pneus ? .6 : 1) : alea(.07, .11); m.a = Math.random() * 6.28; m.c = P.teintes[Math.random() * P.teintes.length | 0]; }
  }
  function coller() {
    let n = 0; for (let i = 0; i < NM; i++) {
      const m = colles[i], e = m.e; if (!e) continue; const u = (heure - m.t) / m.d; if (u >= 1 || e.dc > 60) { m.e = null; continue; }
      const T = tole[m.p], x = PLACES[m.p][0] - u * u * .3, z = PLACES[m.p][1], y = T[0] + (T[2] > .3 ? T[1] / T[2] * u * u * .3 : 0), o = n++ * 12; // glisse le long de la tôle, poussée par le vent
      ca[o] = e.x + e.co * x + e.si * z; ca[o + 1] = e.z + y; ca[o + 2] = -(e.y + e.si * x - e.co * z); ca[o + 3] = m.r * Math.min(1, (1 - u) * 2.5) * Math.min(1, u * 20);
      ca[o + 4] = T[1] * e.co + T[3] * e.si; ca[o + 5] = T[2]; ca[o + 6] = -(T[1] * e.si - T[3] * e.co); ca[o + 7] = m.a + e.hh; ca[o + 8] = m.c[0]; ca[o + 9] = m.c[1]; ca[o + 10] = m.c[2]; ca[o + 11] = m.g;
    }
    cg.instanceCount = n || (chauffe > 0 ? 1 : 0); if (!n && chauffe > 0) ca.fill(0); if (colle.visible = n > 0 || chauffe > 0) cbuf.needsUpdate = true;
    ecran.visible = chauffe > 0 || ecranVivant();
  }
  /* Traces sur l'écran : une douzaine de taches translucides, uniquement sur les bords gauche et droit ; une seconde au plus. uEc : âge, force, graine, format de l'image. */
  const uEc = { value: new THREE.Vector4() }, uEcC = v3(), eg = new THREE.InstancedBufferGeometry(); eg.index = carre.index; eg.setAttribute('position', carre.attributes.position); eg.setAttribute('n', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 12 }, (_, i) => i), 1)); eg.instanceCount = 12;
  const ecranVivant = () => { for (const e of anciennes) if (heure - e.ecT < 1) return true; return false; };
  const ecran = new THREE.Mesh(eg, new THREE.ShaderMaterial({ ...PREMUL, depthTest: false, uniforms: Object.assign({}, U, { uEc, uEcC }), vertexShader: `attribute float n;uniform vec4 uEc;varying vec3 v;varying float r;float h(float a){return fract(sin(a*12.9898+uEc.z*7.13)*43758.547);}
    void main(){float f=1.-smoothstep(.25+.5*h(n+3.),.55+.45*h(n+3.),uEc.x);v=vec3(position.xy,f*uEc.y*step(n,2.+uEc.y*9.));r=h(n+9.);if(v.z<.01){${MORT}return;}
      float s=mod(n,2.)<.5?-1.:1.,t=.03+.05*h(n+1.);vec2 p=vec2(s*(.7+.27*h(n)),-.45+1.35*h(n+5.)-uEc.x*uEc.x*.12);gl_Position=vec4(p+position.xy*t*vec2(1./max(.5,uEc.w),1.+uEc.x*.5)*1.6,0.,1.);}`,
    fragmentShader: ('uniform vec3 uEcC,uHaut,uSolC;varying vec3 v;varying float r;void main(){float a=atan(v.y,v.x),d=length(v.xy)/(.72+.16*sin(a*3.+r*20.)+.1*sin(a*5.+r*50.)),o=(1.-smoothstep(.45,1.,d))*.5*v.z;gl_FragColor=vec4(uEcC*(uHaut*1.1+uSolC*.22)*o,o);}').replace(/}\s*$/, FIN) }));
  ecran.frustumCulled = false; ecran.renderOrder = 60; ecran.visible = false; scene.add(ecran);

  /* ---------- flashs du public : un éclair au-dessus d'une vraie tête, prise dans les personnages du décor ---------- */
  let gens = null; // lots d'instances du morceau « gens » ; leur nombre visible change avec la caméra, on relit donc sur place
  function flash(force) {
    if (repos()) return; if (!gens) { gens = []; scene.traverse(m => { if (m.isInstancedMesh && m.userData.part === 'gens') gens.push(m); }); } if (!gens.length) return; const o = yeux[Math.random() * nYeux | 0];
    for (let t = 0; t < 30; t++) {
      const m = gens[Math.random() * gens.length | 0]; if (!m.visible || !m.count) continue; const a = m.instanceMatrix.array, i = (Math.random() * m.count | 0) * 16 + 12, x = a[i], y = a[i + 1], z = a[i + 2], dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < 9 || d > 130 || (dx * regard.x + dz * regard.z) < d * .45) continue;
      lueur(x, -z, y + 1.45, .22 + d * .011, .09, -999, ECLAIR, force); lueur(x, -z, y + 1.45, .8 + d * .025, .16, -999, ECLAIR, force * .22); return;
    }
  }
  let prochain = 0, salves = 0; // salves : secondes de crépitement restantes après une arrivée
  function public_(dt) { if (env.level() < 1 || heure < prochain) return; const pres = anciennes.length && anciennes[0].v > 12; if (salves > 0) { salves -= heure - prochain + .06; prochain = heure + alea(.03, .13); flash(3.2); } else { prochain = heure + alea(.25, .9); if (pres) flash(2.4); } }

  /* ---------- fête à l'arrivée ---------- */
  const agenda = []; // [heure, action], trié à l'exécution
  function fete(x, y, z = 0) {
    const vo = plusProche(x, y), h = vo ? vo.hh : Math.atan2(-regard.z, regard.x), co = Math.cos(h), si = Math.sin(h), k = [.35, .6, 1, 1][env.level()]; salves = 7; prochain = heure;
    const canon = STYLE_FETE[env.theme()] || STYLE_FETE.stade;
    // canons à confettis des deux côtés, en trois salves
    for (let s = 0; s < 3; s++) for (const m of [-1, 1]) {
      const X = x + co * (6 + s * 7) - si * m * 6.2, Y = y + si * (6 + s * 7) + co * m * 6.2;
      for (let i = 0; i < 115 * k * (small ? .5 : 1); i++) { const v = alea(7, 17), l = -m * alea(.12, .62), u = alea(.65, 1); feuille(X, Y, z + 1.2, -si * l * v + co * alea(-3, 3), co * l * v + si * alea(-3, 3), v * u, alea(4.5, 7.5), z, 0, alea(.065, .125), choisir(canon.papiers), 1.25, 1.9, .35, canon.brille, s * .7 + alea(0, .12)); }
      agenda.push([heure + s * .7, () => { for (let i = 0; i < 4; i++) bouffee(X, Y, z + 1.3, -si * -m * 2, co * -m * 2, alea(2, 5), alea(.8, 1.5), .25, alea(1, 2), .35, z, BLANC); lueur(X, Y, z + 1.3, 1.3, .12, z, [1, .8, .5], 1.6); }]);
    }
    // pluie de papiers autour de la voiture, tout de suite et pendant sept secondes : elle la suit pendant son tour d'honneur
    const ici = () => vo ? [vo.x, vo.y, vo.co, vo.si] : [x, y, co, si], F = STYLE_FETE[env.theme()] || STYLE_FETE.stade, papiers = F.papiers.concat(Traces.mode === 'neige' ? GIVRE : []);
    for (let s = 0; s < 16; s++) agenda.push([heure + .25 + s * .42, () => {
      const [cx, cy] = ici(), Z = zT(cx, cy);
      for (let i = 0; i < 66 * k * (small ? .6 : 1); i++) { const a = alea(0, 6.283), r = 1.2 + Math.sqrt(Math.random()) * 7; feuille(cx + Math.cos(a) * r, cy + Math.sin(a) * r, Z + alea(2.6, 6.8), alea(-1, 1), alea(-1, 1), alea(-1, 0), alea(3.5, 6), Z, F.forme, alea(.065, .14) * F.taille, choisir(papiers), 1.4, 1.7, .6, F.brille); }
    }]);
    // deux fontaines d'étincelles de part et d'autre de la voiture ; le jour, deux fumigènes aux couleurs du monde
    for (let s = 0; s < 46; s++) agenda.push([heure + .1 + s * .075, () => {
      const [cx, cy, c, n] = ici(), Z = zT(cx, cy), fort = Math.sin(Math.PI * Math.min(1, (s + 4) / 44));
      for (const m of [-1, 1]) {
        const X = cx - c * 2.4 - n * m * 3.4, Y = cy - n * 2.4 + c * m * 3.4, X2 = cx - c * 5.5 - n * m * 5, Y2 = cy - n * 5.5 + c * m * 5;
        if (F.fontaine) for (let i = 0; i < 22 * k * fort * (small ? .7 : 1); i++) { const o = alea(0, 6.283), q = alea(0, 1.15); trait(X, Y, Z + .1, Math.cos(o) * q, Math.sin(o) * q, alea(5, 10) * (.55 + .45 * fort), alea(.9, 1.6), Z, alea(.012, .026), .15, alea(2.2, 4.5) * (nuit ? 1 : 1.8), Math.random() < .25 ? BLANC : F.etincelle, .35, 9); }
        if (F.fumigene && s % 3 === 0) bouffee(X2, Y2, zT(X2, Y2) + .15, -c * .6 + alea(-.3, .3), -n * .6 + alea(-.3, .3), alea(1.8, 3), alea(2, 2.8), .16, alea(1.1, 1.8), .55, Z, F.fumigene[m > 0 ? 1 : 0], -.7);
      }
      if (F.fontaine && !(s % 4)) eclairer(cx - c * 2.6, cy - n * 2.6, Z + 1.6, F.etincelle, (nuit ? 1.2 : .5) * fort, .5, .05);
    }]);
    // bouquet de fusées au-dessus de l'arrivée, dans le champ de la caméra, et final en rafale
    const nb = small ? 11 : 16;
    for (let i = 0; i < nb; i++) agenda.push([heure + .15 + (i < nb - 5 ? i * .48 : (nb - 5) * .48 + .3 + (i - nb + 5) * .13), () => {
      const l = Math.hypot(regard.x, regard.z) || 1, rx = regard.x / l, ry = -regard.z / l, ville = env.theme() === 'tokyo', d = ville ? alea(42, 75) : alea(60, 115), t = d * alea(-.5, .5) * (ville ? .3 : 1), X = oeil.x + rx * d - ry * t, Y = -oeil.z + ry * d + rx * t, H = z + d * (ville ? alea(.1, .2) : alea(.13, .27)) + 5, tps = .95, g = 6, fr = .8, a = 1 - Math.exp(-fr * tps), vz = ((H - z) + g / fr * tps) * fr / a - g / fr;
      filets.ne(X, z, -Y, 0, vz, 0, tps, .09, .35, Math.random(), 3, -999, -fr, g, 0, 1, .7, .35, .5);
      agenda.push([heure + tps, () => bouquet(X, Y, H, ville ? .5 : 1)]);
    }]);
  }
  const axe = new THREE.Vector3(), dir = new THREE.Vector3();
  /* Sept bouquets : sphère à deux couleurs, anneau, saule pleureur, palmier, coeur double, crépitant, comètes tournantes */
  function bouquet(x, y, z, ech = 1) {
    const c = choisir(FETE), c2 = choisir(FETE), g = Math.random() * 7 | 0, saule = g === 2, palmier = g === 3, anneau2 = g === 1, coeur = g === 4, crepite = g === 5, sombre = nuit || soir;
    const nb = Math.round([35, 60, 120, 160][env.level()] * (small ? .6 : 1) * (palmier ? .3 : 1)), f = nuit ? 2.6 : soir ? 1.7 : .72, V = alea(19, 28) * ech; axe.set(alea(-1, 1), alea(.3, 1), alea(-1, 1)).normalize();
    for (let i = 0; i < nb; i++) {
      // directions réparties régulièrement sur une sphère : une vraie boule de lumière
      const h = 1 - 2 * (i + .5) / nb, r = Math.sqrt(1 - h * h), a = i * 2.39996; dir.set(Math.cos(a) * r, h, Math.sin(a) * r); let v = V * alea(.93, 1.05), q = c;
      if (anneau2 && i % 2) { dir.addScaledVector(axe, -dir.dot(axe)).normalize(); v *= 1.35; q = c2; } else if (coeur) { if (i % 2) { v *= .5; q = c2; } } else if (i % 3 === 0 && !palmier) { v *= .55; q = c2; }
      if (saule) q = OR; if (palmier) { dir.y = Math.abs(dir.y) * .6 + .25; dir.normalize(); v *= 1.15; q = i % 3 ? c : OR; }
      const long = saule || palmier;
      filets.ne(x, z, -y, dir.x * v, dir.y * v, dir.z * v, saule ? alea(2.4, 3.3) : palmier ? alea(1.8, 2.4) : alea(1.4, 2.2), (saule ? .09 : palmier ? .24 : .14) * ech * (sombre ? 1 : 1.9), long ? .75 : nuit ? .34 : .55, Math.random(), f * (palmier ? 1.3 : 1), -999, saule ? -1.1 : -1.5, long ? 5 : 3.2, 1, q[0], q[1], q[2], nuit ? .1 : soir ? .35 : .95);
    }
    // éclats secondaires : petites étoiles blanches qui claquent en fin de course
    if (crepite || coeur) for (let k = 0; k < (small ? 4 : 9); k++) agenda.push([heure + alea(.75, 1.35), () => { const a = alea(0, 6.283), h = alea(-1, 1), r = V * .42, X = x + Math.cos(a) * r, Y = y + Math.sin(a) * r, Z = z + h * r - 1; lueur(X, Y, Z, 2.6 * ech, .1, -999, [1, .95, .85], nuit ? 1 : .5); for (let i = 0; i < 9; i++) { const w = alea(3, 8) * ech, b = alea(0, 6.283), t = alea(-1, 1); filets.ne(X, Z, -Y, Math.cos(b) * w, t * w, Math.sin(b) * w, alea(.35, .7), .09 * ech * (sombre ? 1 : 1.6), .12, Math.random(), f * 1.4, -999, -2, 4, 1, 1, .93, .75, sombre ? .1 : .9); } }]);
    eclairer(x, y, z, c, nuit ? 1.6 : soir ? 1 : .5, .9, .0006);
    lueur(x, y, z, 11 * ech, .3, -999, c.map(q => .5 + q * .5), nuit ? .55 : .4); anneau(x, y, z, 0, 0, 0, 1, 13 * ech, .4, -999, c, nuit ? .22 : .3);
    // la nuit, fumée éclairée par l'explosion ; le jour, vraie boule de fumée colorée
    if (nuit) for (let i = 0; i < (small ? 3 : 7); i++) bouffee(x + alea(-4, 4) * ech, y + alea(-4, 4) * ech, z + alea(-3, 3) * ech, alea(-3, 3), alea(-3, 3), alea(-1, 1), alea(2.6, 4), 2.5 * ech, alea(6, 9) * ech, .2, -999, c.map(q => .6 + q * .4), .1, .9);
    else for (let i = 0, n = small ? 7 : 15; i < n; i++) { const h = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - h * h), a = i * 2.4, v = V * .62; bouffee(x, y, z, Math.cos(a) * r * v, Math.sin(a) * r * v, h * v, alea(2.6, 3.8), 1.2, alea(4.5, 6.5), .62, -999, i % 3 ? c : c2, .25); }
  }

  /* ---------- une image ---------- */
  const anciennes = [], parDistance = (a, b) => a.dc - b.dc;
  function fx(dt) {
    auteur = 0; heure += dt; U.uT.value = heure; neufs = true; if (Traces.mode) Traces.modele(reperes().roues, env.theme() === 'stade' ? .17 : .135);
    charge = Math.min(1, 12 / Math.max(1, demande)); demande = 0;
    for (let i = agenda.length - 1; i >= 0; i--) if (agenda[i][0] <= heure) { const f = agenda[i][1]; agenda.splice(i, 1); f(); }
    const pres = vues.length > 1 ? vues.sort(parDistance) : vues;
    // phares et feux qui éclairent la fumée
    for (let i = 0; i < PHARES; i++) { const e = nuit ? pres[i] : null, a = U.uPh.value[i], b = U.uPhD.value[i]; if (e && e.dc < 120) { a.set(e.x, e.z + .65, -e.y, 1); b.set(e.co, 0, -e.si, e.frein); } else a.set(0, -500, 0, 0); }
    faiblir(dt); flammes(dt); trainees(dt, pres); coller(); anciennes.length = 0; for (let i = 0; i < pres.length && i < 8; i++) anciennes.push(pres[i]); vues.length = 0; public_(dt);
    for (const r of reserves) r.image();
    tracesRecues();
    if (tHi >= 0) { for (const [a, s] of [[attP, 12], [attK, 16]]) { a.updateRange.offset = tLo * s; a.updateRange.count = (tHi - tLo + 1) * s; a.needsUpdate = true; } tg.setDrawRange(0, tMax * 6); tEnvoi = true; }
    if (chauffe > 0) chauffe--;
  }
  function flammes(dt) {
    let n = 0;
    for (let i = feux.length - 1; i >= 0; i--) {
      const f = feux[i], e = f.e; f.t += dt; if (f.t < 0) continue; const u = f.t / f.d, q = f.q, x = e.x + e.co * q[0] + e.si * q[2], y = e.y + e.si * q[0] - e.co * q[2], z = e.z + q[1];
      if (f.neuf) {
        f.neuf = false; if (f.chef && nuit) eclairer(x - e.co * .6, y - e.si * .6, z + .2, [1, .42, .12], 1.5 * f.f, .16, .35); if (f.chef) { lueur(x - e.co * .35, y - e.si * .35, z, .7 * f.f + .3, .11, e.z, [1, .38, .1], .55); if (heure - (e.lum || -9) > .1) { e.lum = heure; eclaire(x - e.co * .9, y - e.si * .9, z, 4.5, .16, [1, .45, .14], (nuit ? 1.5 : .8) * Math.min(1.1, f.f), e.c.vx, e.c.vy); } } bouffee(x - e.co * .3, y - e.si * .3, z, e.c.vx * .5, e.c.vy * .5, .8, alea(.4, .8), .1, .6, .22, e.z, CENDRE);
        for (let j = 0; j < 5; j++) etincelle(x, y, z, e.c.vx * .7 - e.co * alea(1, 6), e.c.vy * .7 - e.si * alea(1, 6), alea(-.5, 2), alea(.15, .4), e.z, .6);
      }
      if (u >= 1) { feux.splice(i, 1); continue; } if (n > NFLAMME - 2) continue;
      const g = Math.sin(Math.PI * Math.min(1, .25 + u * .8)); for (const coeur of [0, 1]) { const l = (coeur ? .4 : .95) * f.f * (.5 + g * .6), r = (coeur ? .06 : .13) * f.f * (.7 + .5 * g); fa.set([x, z, -y, l, -e.co, .06, e.si, r, f.s, g * 1.1, coeur, e.z], n++ * 12); }
    }
    fg.instanceCount = n || (chauffe > 0 ? 1 : 0); if (!n && chauffe > 0) fa.fill(0, 0, 12); if (flamme.visible = n > 0 || chauffe > 0) fbuf.needsUpdate = true;
  }
  /* Rubans derrière les voitures : e.h garde les PAS derniers points (x, y, z, cos, sin, force), le plus récent en tête.
     La nuit : feux arrière. Le jour : filets d'air aux coins arrière, en vol, et au stade en appui (vitesse x lacet). */
  const AILE = [-2.38, 1.2, .69], BORDS = [-1.95, .95, .86];
  function trainees(dt, pres) {
    let r = 0; const ailes = !nuit, stade = env.theme() === 'stade';
    if (nuit || ailes) {
      const F = ailes ? stade ? AILE : BORDS : reperes().feu;
      for (const e of pres) {
        if (r >= NTRAIN * 2 || e.dc > (ailes ? 80 : 140)) break; const h = e.h; e.th += dt; if (e.v < 8) { e.hn = 0; continue; }
        if (ailes) { // rien à dessiner quand le ruban s'est dissipé
          const g = Math.max(e.air && e.tv > .12 ? borne((e.v - 9) / 12, 0, 1) * 1.1 : 0, stade ? borne((e.v * Math.abs(e.c.r || 0) - 9) / 12, 0, 1) * borne((e.v - 22) / 14, 0, 1) : 0); e.aile += (g - e.aile) * (1 - Math.exp(-dt * 7)); if (e.aile > .012) e.voile = .75; else if ((e.voile -= dt) < 0) { e.hn = 0; continue; }
        }
        const tete = ailes ? e.aile * .5 : (1 + e.frein * 1.6) * Math.min(1, (e.v - 8) / 18) * .33;
        if (!e.hn || e.th > .022) { e.th = 0; h.copyWithin(6, 0, (PAS - 1) * 6); h[0] = e.x; h[1] = e.y; h[2] = e.z; h[3] = e.co; h[4] = e.si; h[5] = tete; if (e.hn < PAS - 1) e.hn++; }
        for (let m = 1; m > -2; m -= 2) {
          for (let k = 0; k < PAS; k++) {
            const a = (Math.min(k, e.hn) - 1) * 6, neuf = k === 0, co = neuf ? e.co : h[a + 3], si = neuf ? e.si : h[a + 4], o = (r * PAS + k) * 2, s = k / (PAS - 1), al = (neuf ? tete : h[a + 5]) * (1 - s) ** 1.6 * (k > e.hn ? 0 : 1);
            const x = (neuf ? e.x : h[a]) + co * F[0] + si * F[2] * m, z = -((neuf ? e.y : h[a + 1]) + si * F[0] - co * F[2] * m), y = (neuf ? e.z : h[a + 2]) + F[1];
            for (let q = 0; q < 2; q++) { const i = (o + q) * 3; lp[i] = x; lp[i + 1] = y; lp[i + 2] = z; la[(o + q) * 2] = (q ? 1 : -1) * (1 + s); la[(o + q) * 2 + 1] = al; }
          }
          for (let k = 0; k < PAS; k++) { const o = (r * PAS + k) * 6, a = (r * PAS + Math.max(0, k - 1)) * 6, b = (r * PAS + Math.min(PAS - 1, k + 1)) * 6; for (let q = 0; q < 3; q++) ld[o + q] = ld[o + 3 + q] = lp[a + q] - lp[b + q]; }
          r++;
        }
      }
    }
    lg.setDrawRange(0, r * (PAS - 1) * 6); if (trainee.visible = r > 0 || chauffe > 0) for (const a of latt) a.needsUpdate = true;
  }

  function clearFx() {
    for (const r of reserves) r.vide(); tMax = 0; nt = 0; tLo = NT; tHi = -1; tEnvoi = false; tg.setDrawRange(0, 0); feux.length = agenda.length = vues.length = anciennes.length = 0; allumer(0, 0, 0, null); eclair.k = 0; etats = new WeakMap(); for (const m of colles) { m.e = null; } tasBudget = tasMax(); tasDernier = 0; heure = 1; chauffe = 4; modele = null; Traces.vider(); gens = null; prochain = 1.5; salves = 0;
  }
  function setTheme(TH) {
    nuit = TH.night; const th = env.theme(), c = new THREE.Color(TH.sun[0]).convertSRGBToLinear(), met = (u, r, g, b) => u.value.set(r, g, b); U.uSol.value.set(...TH.dir).normalize(); mouille.value = Traces.modeDe(th) === 'eau' ? 1 : 0; U.uNeon.value = th === 'tokyo' ? .62 : 0; soir = th === 'canyon' ? 1 : 0;
    const k = nuit ? .42 : soir ? 1.55 : 1.12; met(U.uSolC, c.r * k, c.g * k, c.b * k); if (nuit) U.uTr.value.set(2.6, .10, .07, 0); else U.uTr.value.set(.95, .97, 1, .9);
    if (th === 'stade') { met(U.uHaut, .34, .42, .54); met(U.uBas, .17, .19, .17); } else if (th === 'boue') { met(U.uHaut, .36, .41, .43); met(U.uBas, .17, .15, .11); } else if (th === 'tokyo') { met(U.uHaut, .06, .055, .12); met(U.uBas, .075, .035, .075); } else if (soir) { met(U.uHaut, .30, .29, .40); met(U.uBas, .26, .13, .07); } else { met(U.uHaut, .06, .08, .135); met(U.uBas, .02, .024, .032); }
    // en hiver, la neige éclaire la fumée par-dessous : sans cela, les nuages paraissent sales sur le blanc
    if (Saison.actuelle === 'hiver') { if (th === 'touge') { met(U.uHaut, .27, .33, .45); met(U.uBas, .21, .255, .345); } else if (th === 'tokyo') { met(U.uHaut, .12, .12, .20); met(U.uBas, .13, .10, .15); } else if (soir) { met(U.uHaut, .36, .38, .50); met(U.uBas, .32, .30, .36); } else { met(U.uHaut, .44, .50, .60); met(U.uBas, .38, .42, .48); } }
    if (th === 'boue') { ornA.value.set(.022, .014, .008); ornB.value.set(.115, .076, .045); } else { ornA.value.set(.17, .066, .026); ornB.value.set(.62, .32, .16); }
    volutes.mesh[1].userData.cache = !!nuit;
  }
  // avant le rendu de chaque vue (h, hauteur en pixels, ne sert plus : tout est en mètres)
  // axe (camera.js) : { force, moi, a, b }, la ligne du regard à dégager ; absent en replay et dans les menus
  function view(cam, h, axe) {
    uEc.value.y = 0; U.uDa.value.w = axe ? axe.force : 0; if (axe) { U.uDa.value.set(axe.a[0], axe.a[2], -axe.a[1], axe.force); let n = -1, p = 9; for (const e of anciennes) { const q = (e.x - axe.moi.x) ** 2 + (e.y - axe.moi.y) ** 2; if (q < p) { p = q; n = e.num; if (heure - e.ecT < 1.1) uEc.value.set(heure - e.ecT, e.ecF, e.ecG, cam.aspect || 1.7); else uEc.value.y = 0; const k = e.ecC || e.tasP && e.tasP.ec; if (k) uEcC.value.set(k[0], k[1], k[2]); } } U.uDb.value.set(axe.b[0], axe.b[2], -axe.b[1], n); }
    oeil.copy(cam.position); cam.getWorldDirection(regard); const f = scene.fog; if (f) { U.uFogC.value.copy(f.color); U.uFog.value.set(f.near, f.far); }
    if (neufs) { neufs = false; nYeux = 0; } if (nYeux < 4) yeux[nYeux++].copy(oeil);
    // volume de la voiture la plus proche de cette caméra : la fumée ne la recouvre jamais tout à fait
    let b = null, d = 40; for (const e of anciennes) { const q = Math.hypot(e.x - oeil.x, -e.y - oeil.z); if (q < d) { d = q; b = e; } }
    if (b) { const f1 = env.theme() === 'stade'; U.uBo.value.set(b.x, b.z + (f1 ? .4 : .62), -b.y, 1); U.uBoD.value.set(b.co, -b.si, 0, 0); U.uBoT.value.set(1.95, f1 ? .3 : .45, f1 ? .42 : .78); } else U.uBo.value.w = 0;
    // l'air chaud des gaz fait trembler l'image juste derrière la voiture suivie
    if (Rendu.actif && Rendu.actif.souffle) { const q = b && axe && nYeux === 1 && !b.air && infos && b.dc < 14 && infos.pipes[0]; if (q) Rendu.actif.souffle(b.x + b.co * (q[0] - .45), b.z + q[1] + .1, -(b.y + b.si * (q[0] - .45)), .45 + .55 * borne(b.gaz, 0, 1)); else Rendu.actif.souffle(0, 0, 0, 0); }
  }
  Effets.actif = { patiner, fouetter, allumer, tas }; Effets.tas = tas; // appelés directement par depart.js et par le jeu
  return { slide, fx, clear: clearFx, choc, tas, fete, boost, setTheme, view };
};
