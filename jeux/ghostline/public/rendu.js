/* Rendu final : vues, occlusion ambiante, lumière dans l'air, halo, étalonnage, flou de vitesse, profondeur de champ.
   env : { R, scene, small, views() -> [{ r: [x, y, l, h], cam, setup() }], mode()? -> caméra courante, theme()? -> nom de l'ambiance,
           flou()? -> profondeur de champ en caméra 'libre' : faux, vrai (mise au point automatique) ou distance en mètres }
   Effets à la demande : flash(couleur, durée), fondu(couleur, vers 0|1, durée), secousse(k), elan(k). Rendu.actif = le rendu en service.

   Déroulé d'une image :
     1. la scène est dessinée une seule fois, en HDR et avec anticrénelage. Entre les objets opaques et les objets
        transparents, un voile (couche COUCHE) récupère la profondeur, calcule l'occlusion à demi-résolution et la multiplie :
        la fumée, la pluie, les vitres et les halos ne sont donc jamais salis ;
     2. lumière dans l'air : marche le long du regard dans la carte d'ombre du soleil ou de la lune (quart de résolution) ;
     3. halo : pyramide de réductions puis d'agrandissements adoucis ;
     4. passe finale, une par vue : flou, netteté, gouttes, reflets d'objectif, tons, grain.
   Qualité : 3 tout ; 2 occlusion légère au tiers, halo au quart, flou de vitesse court ; 1 halo au quart et étalonnage. Sans WebGL2 : comme 1.

   Coût, en lectures de texture par point de l'écran (hors scène ; une passe au quart compte pour 1/16) :
     3 : 21 passes, environ 38 à l'arrêt et 60 à pleine vitesse (occlusion 14, air 2, halo 7, finale 15 à 37) ;
     2 : 13 passes, environ 16 à l'arrêt et 24 à pleine vitesse (occlusion 8, halo 0,6, finale 7 à 15) ;
     1 : 10 passes, environ 2,6 (halo 0,6, finale 2).
   Les écarts de mouvement (flou, chaleur, étirement, secousse) sont coupés si le système demande moins d'animations. */
const Rendu = env => {
  const { R, scene } = env, COUCHE = 7, V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), V4 = (x = 0, y = 0, z = 1, w = 1) => new THREE.Vector4(x, y, z, w);
  const webgl2 = R.capabilities.isWebGL2, ext = nom => !!R.extensions.get(nom);
  const hdr = webgl2 ? ext('EXT_color_buffer_float') || ext('EXT_color_buffer_half_float') : ext('OES_texture_half_float') && ext('OES_texture_half_float_linear') && ext('EXT_color_buffer_half_float');
  const profondeurOK = webgl2 && hdr, calme = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- réglages par ambiance ----------
     ombre, clair : teintes des ombres et des lumières ; contraste, sat ; noir : relevé des noirs ; vif : garde la couleur des zones vives ;
     ao : [force, rayon m] ; aoT : teinte des creux ; air : [couleur, densité] ; halo : force du halo ; large : part des grands halos ;
     cle : luminance moyenne habituelle ; vign : assombrissement des bords ; pluie : gouttes sur l'écran ;
     soleil : [couleur, force] de l'éclat dans l'objectif ; chaleur : air qui tremble au loin ; sale : poussière sur l'objectif ; etoile : traits des feux la nuit. */
  const AMBIANCES = {
    stade: { ombre: [.93, .99, 1.09], clair: [1.035, 1.005, .95], contraste: 1.2, sat: 1.14, noir: 0, vif: .5, ao: [1.7, 1.5], aoT: [.05, .06, .1], air: [[1, .84, .58], .26], halo: .4, large: .75, cle: .345, vign: .3, reflet: .03, pluie: 0, soleil: [[1, .9, .7], .55], chaleur: .25, sale: 0, etoile: 0 },
    tokyo: { ombre: [.93, .95, 1.12], clair: [1.03, .985, 1.01], contraste: 1.16, sat: 1.08, noir: .002, vif: .5, ao: [1.8, 1.6], aoT: [.03, .02, .07], air: [[.62, .55, 1], .07], halo: .24, large: 1.08, cle: .058, vign: .6, reflet: .03, pluie: 1, soleil: [[0, 0, 0], 0], chaleur: 0, sale: 0, etoile: .05 },
    touge: { ombre: [.86, .98, 1.14], clair: [1.07, 1.01, .91], contraste: 1.1, sat: 1.05, noir: .001, vif: .4, ao: [1.8, 1.6], aoT: [.02, .03, .06], air: [[.55, .72, 1], .13], halo: .42, large: 1.05, cle: .029, vign: .65, reflet: .03, pluie: 0, soleil: [[.6, .75, 1], .16], chaleur: 0, sale: 0, etoile: .09 },
    // canyon : or dans les lumières, ombres bleutées, air épais et chaud
    canyon: { ombre: [.84, .95, 1.17], clair: [1.06, 1, .9], contraste: 1.16, sat: 1.06, noir: .001, vif: .45, ao: [1.7, 1.7], aoT: [.07, .05, .1], air: [[1, .66, .34], .2], halo: .36, large: .85, cle: .3, vign: .42, reflet: .035, pluie: 0, soleil: [[1, .7, .38], 1], chaleur: 1, sale: 1, etoile: 0 },
  };
  // Sans env.theme() : le jour = stade, une brume violette = Tokyo, sinon le col
  const nomAmbiance = TH => { const t = env.theme && env.theme(); if (AMBIANCES[t]) return t; if (!TH.night) return TH.dir && TH.dir[1] < 70 ? 'canyon' : 'stade'; const f = TH.fog[0]; return (f >> 16 & 255) > (f >> 8 & 255) ? 'tokyo' : 'touge'; };

  /* ---------- outils ---------- */
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const plein = new THREE.Mesh(tri), camP = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); plein.frustumCulled = false;
  const SOMMET = 'varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const passe = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: SOMMET, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...o });
  const cible = (f = THREE.LinearFilter) => new THREE.WebGLRenderTarget(4, 4, { minFilter: f, magFilter: f, format: THREE.RGBAFormat, type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false });
  // Rectangle d'une vue en repère GL (origine en bas à gauche), 0..1
  const rectGL = (v, s) => s.set(v.r[0], 1 - v.r[1] - v.r[3], v.r[2], v.r[3]);
  function cadrer(rt, r) { const w = rt.width, h = rt.height; rt.viewport.set(Math.floor(r.x * w), Math.floor(r.y * h), Math.ceil(r.z * w), Math.ceil(r.w * h)); rt.scissor.copy(rt.viewport); rt.scissorTest = true; }
  function dessiner(mat, rt, r) { const a = R.autoClear; if (rt) { if (r) cadrer(rt, r); else { rt.viewport.set(0, 0, rt.width, rt.height); rt.scissorTest = false; } } R.setRenderTarget(rt); R.autoClear = false; plein.material = mat; R.render(plein, camP); R.autoClear = a; }

  /* ---------- morceaux de shaders partagés ---------- */
  const PROF = `
    uniform sampler2D tZ;uniform vec4 rc,pj;uniform vec2 nf;
    float prof(vec2 s){s=clamp(s,.0005,.9995);return nf.x*nf.y/(nf.y-(nf.y-nf.x)*texture2D(tZ,rc.xy+s*rc.zw).r);}
    vec3 lieu(vec2 s){float z=prof(s);return vec3((s*2.-1.+pj.zw)*pj.xy*z,-z);}`;
  const BRUIT = 'float bruit(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}';
  // Agrandissement qui respecte les contours : les quatre voisins comptent selon leur profondeur (canal g)
  const JOINT = `
    float joint(sampler2D t,vec2 uv,vec2 taille,float z){
      vec2 p=uv*taille-.5,f=fract(p),b=(floor(p)+.5)/taille,e=1./taille;float s=0.,w=0.;
      for(int i=0;i<4;i++){vec2 o=vec2(mod(float(i),2.),floor(float(i)*.5));vec2 c=texture2D(t,b+o*e).rg;vec2 k=mix(1.-f,f,o);
        float g=(k.x*k.y+.001)/(.004+abs(c.g-z)/z);s+=c.r*g;w+=g;}
      return s/w;}`;
  const uProf = () => ({ tZ: { value: null }, rc: { value: V4() }, pj: { value: V4() }, nf: { value: V2(.4, 4000) } });

  /* ---------- occlusion ambiante ---------- */
  const uAO = { ...uProf(), pas: { value: V2() }, ray: { value: 1.5 }, force: { value: 1 } };
  const matAO = n => passe(uAO, `varying vec2 q;uniform vec2 pas;uniform float ray,force;${PROF}${BRUIT}
    void main(){
      vec2 s=q+pas*.25;vec3 p=lieu(s);float z=-p.z;if(z>120.){gl_FragColor=vec4(1.,min(z,5000.),0.,1.);return;}
      // normale : de chaque côté, le voisin le plus proche en profondeur
      vec2 dx=vec2(pas.x,0.),dy=vec2(0.,pas.y);vec3 a=lieu(s+dx)-p,b=p-lieu(s-dx),c=lieu(s+dy)-p,d=p-lieu(s-dy);
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
      vec2 e=min(vec2(ray*.5)/(pj.xy*z),vec2(.22)*vec2(pas.x/pas.y,1.));float o=0.,h=bruit(gl_FragCoord.xy)*6.2832,r2=ray*ray,biais=.012+z*.0025;
      for(int i=0;i<${n};i++){float k=(float(i)+.5)/${n}.,t=h+float(i)*2.39996;vec3 v=lieu(s+vec2(cos(t),sin(t))*e*k)-p;float l=dot(v,v),f=max(0.,1.-l/r2);
        o+=f*f*max(0.,dot(v,n)-biais)/(l*.8+.06)*(.35+k);}
      float occ=clamp(1.-o*force*1.1/${n}.,0.,1.);gl_FragColor=vec4(mix(occ,1.,smoothstep(60.,115.,z)),z,0.,1.);}`);
  const flouZ = passe({ t: { value: null }, dir: { value: V2() }, rc: { value: V4() } }, `varying vec2 q;uniform sampler2D t;uniform vec2 dir;uniform vec4 rc;
    void main(){vec2 c=texture2D(t,rc.xy+q*rc.zw).rg;float s=c.r*.28,w=.28;
      for(int i=1;i<5;i++){float k=exp(-float(i*i)*.12)*.28;for(int j=0;j<2;j++){vec2 u=q+dir*float(i)*(j==0?1.:-1.);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)continue;
        vec2 v=texture2D(t,rc.xy+u*rc.zw).rg;float g=k*max(0.,1.-abs(v.g-c.g)/(.02*c.g+.05));s+=v.r*g;w+=g;}}
      gl_FragColor=vec4(s/w,c.g,0.,1.);}`);
  function adoucir(a, b, r) { flouZ.uniforms.rc.value.copy(r); for (const [i, o, x, y] of [[a, b, 1, 0], [b, a, 0, 1]]) { flouZ.uniforms.t.value = i.texture; flouZ.uniforms.dir.value.set(x / (i.width * r.z), y / (i.height * r.w)); dessiner(flouZ, o, r); } }

  // Voile posé dans la scène : premier des objets transparents, visible seulement par les caméras qui ont la couche COUCHE (pas le miroir de la route)
  const uV = { ...uProf(), tAO: { value: null }, ta: { value: V2() }, teinte: { value: new THREE.Vector3() } };
  const voile = new THREE.Mesh(tri, passe(uV, `varying vec2 q;uniform sampler2D tAO;uniform vec2 ta;uniform vec3 teinte;${PROF}${JOINT}
    void main(){float z=prof(q);if(z>115.){gl_FragColor=vec4(1.);return;}gl_FragColor=vec4(mix(teinte,vec3(1.),joint(tAO,rc.xy+q*rc.zw,ta,z)),1.);}`, { transparent: true, blending: THREE.MultiplyBlending }));
  voile.renderOrder = -1e9; voile.frustumCulled = false; voile.layers.set(COUCHE); voile.visible = false; scene.add(voile);
  voile.onBeforeRender = (g, s, cam) => {
    recupererProfondeur(); reglerProf(uAO, cam); reglerProf(uV, cam); uAO.pas.value.set(1 / (rtAO.width * rect.z), 1 / (rtAO.height * rect.w));
    dessiner(ao[niveau], rtAO, rect); adoucir(rtAO, rtAO2, rect); uV.tAO.value = rtAO.texture; uV.ta.value.set(rtAO.width, rtAO.height); R.setRenderTarget(rtS);
  };
  // Copie la profondeur anticrénelée dans la texture, en plein milieu du rendu de la scène
  function recupererProfondeur() { const p = R.properties.get(rtS), g = R.getContext(), b = (c, f) => R.state.bindFramebuffer(c, f); b(g.READ_FRAMEBUFFER, p.__webglMultisampledFramebuffer); b(g.DRAW_FRAMEBUFFER, p.__webglFramebuffer); g.blitFramebuffer(0, 0, rtS.width, rtS.height, 0, 0, rtS.width, rtS.height, g.DEPTH_BUFFER_BIT, g.NEAREST); b(g.READ_FRAMEBUFFER, null); b(g.DRAW_FRAMEBUFFER, p.__webglMultisampledFramebuffer); }
  function reglerProf(u, cam) { const e = cam.projectionMatrix.elements; u.tZ.value = rtS.depthTexture; u.rc.value.copy(rect); u.pj.value.set(1 / e[0], 1 / e[5], e[8], e[9]); u.nf.value.set(cam.near, cam.far); }

  /* ---------- lumière dans l'air (soleil ou lune) ---------- */
  const uAir = { ...uProf(), tO: { value: null }, mO: { value: new THREE.Matrix4() }, mC: { value: new THREE.Matrix4() }, dirS: { value: new THREE.Vector3() } };
  const matAir = passe(uAir, `#include <packing>
    varying vec2 q;uniform sampler2D tO;uniform mat4 mO,mC;uniform vec3 dirS;${PROF}${BRUIT}
    void main(){
      vec3 p=lieu(q);float l=length(p);vec3 o=mC[3].xyz,d=normalize((mC*vec4(p,0.)).xyz);float fin=min(l,64.),pasM=fin/16.,j=bruit(gl_FragCoord.xy),s=0.;
      for(int i=0;i<16;i++){float t=(float(i)+j)*pasM;vec4 h=mO*vec4(o+d*t,1.);vec3 c=h.xyz/h.w;vec2 m=abs(c.xy-.5);float bord=1.-smoothstep(.4,.49,max(m.x,m.y));
        if(bord>0.)s+=bord*step(c.z-.0015,unpackRGBAToDepth(texture2D(tO,c.xy)))*exp(-t*.02);}
      // diffusion vers l'avant : l'air brille surtout en regardant vers l'astre
      float a=dot(d,dirS),g=.62,ph=(1.-g*g)/pow(1.+g*g-2.*g*a,1.5)*.25+.05;gl_FragColor=vec4(s*pasM*.02*ph,-p.z,0.,1.);}`);
  let soleil = null; const S1 = new THREE.Vector3();
  function lumiereAir(cam) {
    if (!soleil) soleil = scene.children.find(o => o.isDirectionalLight && o.castShadow); const m = soleil && soleil.castShadow && soleil.shadow.map; if (!m) return false;
    reglerProf(uAir, cam); uAir.tO.value = m.texture; uAir.mO.value.copy(soleil.shadow.matrix); uAir.mC.value.copy(cam.matrixWorld); uAir.dirS.value.copy(soleil.position).sub(S1.copy(soleil.target.position)).normalize();
    dessiner(matAir, rtAir, rect); adoucir(rtAir, rtAir2, rect); return true;
  }

  /* ---------- halo ---------- */
  const uTri = { t: { value: null }, px: { value: V2() }, seuil: { value: 1 } };
  const REDUIRE = f => `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float seuil;
    vec3 lit(float x,float y){return min(texture2D(t,q+vec2(x,y)*px).rgb,vec3(24.));}
    vec4 poids(vec3 c){${f ? 'float m=max(c.r,max(c.g,c.b));c*=smoothstep(seuil*.75,seuil*1.35,m)*max(0.,m-seuil*.7)/max(m,.001);return vec4(c,1.)/(1.+m*.6);' : 'return vec4(c,1.);'}}
    void main(){vec4 s=poids(lit(0.,0.))*.5+(poids(lit(-1.,-1.))+poids(lit(1.,-1.))+poids(lit(-1.,1.))+poids(lit(1.,1.)))*.5
        +(poids(lit(-2.,0.))+poids(lit(2.,0.))+poids(lit(0.,-2.))+poids(lit(0.,2.)))*.25+(poids(lit(-2.,-2.))+poids(lit(2.,-2.))+poids(lit(-2.,2.))+poids(lit(2.,2.)))*.125;
      gl_FragColor=vec4(s.rgb/s.a,1.);}`;
  const extraire = passe(uTri, REDUIRE(true)), reduire = passe(uTri, REDUIRE(false)), uAg = { t: { value: null }, px: { value: V2() }, k: { value: 1 } };
  const agrandir = passe(uAg, `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float k;vec3 l(float x,float y){return texture2D(t,q+vec2(x,y)*px).rgb;}
    void main(){vec3 c=l(0.,0.)*4.+(l(-1.,0.)+l(1.,0.)+l(0.,-1.)+l(0.,1.))*2.+l(-1.,-1.)+l(1.,-1.)+l(-1.,1.)+l(1.,1.);gl_FragColor=vec4(c*k/16.,1.);}`, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  // Version légère (qualités 1 et 2) : on part directement au quart ; 4 lectures bien placées couvrent les 16 points
  const LEGER = f => `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float seuil;
    vec4 lit(float x,float y){vec3 c=min(texture2D(t,q+vec2(x,y)*px).rgb,vec3(24.));${f ? 'float m=max(c.r,max(c.g,c.b));c*=smoothstep(seuil*.75,seuil*1.35,m)*max(0.,m-seuil*.7)/max(m,.001);return vec4(c,1.)/(1.+m*.6);' : 'return vec4(c,1.);'}}
    void main(){vec4 s=lit(-1.,-1.)+lit(1.,-1.)+lit(-1.,1.)+lit(1.,1.);gl_FragColor=vec4(s.rgb/s.a,1.);}`;
  const extraireL = passe(uTri, LEGER(true)), reduireL = passe(uTri, LEGER(false));
  const agrandirL = passe(uAg, 'varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec2 p=px*.75;gl_FragColor=vec4((texture2D(t,q+p).rgb+texture2D(t,q-p).rgb+texture2D(t,q+vec2(p.x,-p.y)).rgb+texture2D(t,q+vec2(-p.x,p.y)).rgb)*k*.25,1.);}', { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  function halo() {
    const fort = niveau > 2, E = fort ? extraire : extraireL, D = fort ? reduire : reduireL, A = fort ? agrandir : agrandirL;
    let e = rtS; for (let i = 0; i < H.length; i++) { const h = H[i]; uTri.t.value = e.texture; uTri.px.value.set(1 / e.width, 1 / e.height); dessiner(i ? D : E, h); e = h; }
    for (let i = H.length - 1; i > 0; i--) { uAg.t.value = H[i].texture; uAg.px.value.set(1 / H[i].width, 1 / H[i].height); uAg.k.value = amb.large; dessiner(A, H[i - 1]); }
  }

  /* ---------- exposition : moyenne de 64 points, adoucie dans le temps (un seul pixel, sans relecture) ---------- */
  const uMes = { t: { value: null }, av: { value: null }, k: { value: 1 } };
  const mesurer = passe(uMes, `uniform sampler2D t,av;uniform float k;void main(){float s=0.;for(int i=0;i<8;i++)for(int j=0;j<8;j++){vec3 c=texture2D(t,(vec2(float(i),float(j))+.5)/8.).rgb;s+=log(clamp(dot(c,vec3(.25,.65,.1)),.002,4.));}
    gl_FragColor=vec4(mix(texture2D(av,vec2(.5)).r,s/64.,k),0.,0.,1.);}`);

  /* ---------- passe finale ---------- */
  const uF = {
    ...uProf(), t: { value: null }, tH: { value: null }, tH2: { value: null }, tAir: { value: null }, tL: { value: null }, ta: { value: V2() }, px: { value: V2() }, ex: { value: 1 }, cle: { value: 0 }, vit: { value: 0 }, capot: { value: 0 }, asp: { value: 1.7 }, tps: { value: 0 }, hal: { value: .5 },
    reflet: { value: 0 }, vign: { value: .3 }, air: { value: new THREE.Vector3() }, ombre: { value: new THREE.Vector3() }, clair: { value: new THREE.Vector3() }, cs: { value: V4() },
    // sol : place du soleil dans la vue (z = 1 s'il est devant) ; hz : hauteur de l'horizon ; foc : distance de mise au point (0 = automatique), plafond ; fla : voile de couleur ; coup, elan : secousse et accélération
    sol: { value: new THREE.Vector3() }, solC: { value: new THREE.Vector3() }, hz: { value: .5 }, chaleur: { value: 0 }, sale: { value: 0 }, etoile: { value: 0 }, foc: { value: V2(0, 7) }, fla: { value: V4(0, 0, 0, 0) }, coup: { value: 0 }, elan: { value: 0 },
  };
  /* Calculs faits une seule fois par vue, dans les trois sommets du triangle plein écran : visibilité du soleil,
     distance de mise au point, exposition. La passe finale n'a plus qu'à les relire. */
  const SOMMET_FIN = D => `${D}
    varying vec2 q;varying float vS,vF,vE;uniform sampler2D tL;uniform vec3 sol;uniform vec2 foc;uniform float ex,cle;
    #ifdef PROFONDEUR
    ${PROF}
    #endif
    void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);vS=0.;vF=10.;vE=ex;
      #ifdef EXPO
      vE*=clamp(exp((cle-texture2D(tL,vec2(.5)).r)*.3),.86,1.22);
      #endif
      #ifdef PROFONDEUR
      if(sol.z>.5){for(int i=0;i<16;i++){float r=sqrt((float(i)+.5)/16.)*.02,a=float(i)*2.39996;vec2 u=sol.xy+vec2(cos(a)*.6,sin(a))*r;if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)vS+=step(2300.,prof(u))/16.;}}
      #ifdef CHAMP
      vF=foc.x;if(vF<=0.){vF=0.;for(int i=0;i<5;i++)vF+=prof(vec2(.36+.07*float(i),.47))/5.;vF=min(vF,foc.y);}
      #endif
      #endif
    }`;
  const FIN = D => `${D}
    varying vec2 q;varying float vS,vF,vE;uniform sampler2D t,tH,tH2,tAir;uniform vec2 ta,px;uniform float vit,capot,asp,tps,hal,reflet,vign,hz,chaleur,sale,etoile,coup,elan;uniform vec3 air,ombre,clair,sol,solC;uniform vec4 cs,fla;
    #ifdef PROFONDEUR
    ${PROF}${JOINT}
    #else
    uniform vec4 rc;
    #endif
    ${BRUIT}
    float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    vec3 lire(vec2 s){vec3 c=texture2D(t,rc.xy+clamp(s,.001,.999)*rc.zw).rgb;return c.r+c.g+c.b>=0.?min(c,vec3(60.)):vec3(0.);}
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    /* Netteté et contours, dans un espace comprimé pour ne pas cerner les lumières. Sur une arête franche, on lisse le long
       de l'arête (2 lectures) ; ailleurs, on renforce l'écart aux voisins. */
    vec3 net(vec2 s){vec3 c=lire(s);
      #ifdef NETTETE
      vec3 a=lire(s+vec2(px.x,0.)),b=lire(s-vec2(px.x,0.)),d=lire(s+vec2(0.,px.y)),e=lire(s-vec2(0.,px.y));
      a/=1.+a;b/=1.+b;d/=1.+d;e/=1.+e;vec3 k=c/(1.+c),lo=min(k,min(min(a,b),min(d,e))),hi=max(k,max(max(a,b),max(d,e))),W=vec3(.3,.6,.1);
      float ecart=dot(hi-lo,W),bord=smoothstep(.1,.32,ecart/(dot(hi,W)+.06));k=clamp(k+(k-(a+b+d+e)*.25)*.6*(1.-bord),lo*.96,min(hi*1.02,vec3(.985)));
      if(bord>.01){vec2 g=vec2(dot(a-b,W),dot(d-e,W));float l=length(g);if(l>.02){g=vec2(-g.y,g.x)/l*px*.9;vec3 u=lire(s+g),v=lire(s-g);k=mix(k,(k+u/(1.+u)+v/(1.+v))/3.,bord);}}
      c=k/(1.-k);
      #endif
      return c;}
    #ifdef FLOU
    // 1 = la voiture du joueur ou l'habitacle : jamais flous
    float fixe(vec2 s,float z){vec2 e=(s-vec2(.5,.34))/vec2(.3/asp*1.7,.33);return mix((1.-smoothstep(.75,1.15,length(e)))*(1.-smoothstep(10.,14.,z)),1.-smoothstep(2.,3.5,z),capot);}
    #endif
    #ifdef PLUIE
    // une goutte par case : xy = déviation, z = présence
    vec3 goutte(vec2 p,float n,float g){vec2 i=floor(p*n),f=fract(p*n)-.5;float h=hash(i+g),u=hash(i+g+7.3),c=tps*(.07+.06*u)+h*9.;h=hash(i+g+floor(c)*3.1);float vie=fract(c);
      vec2 o=(vec2(hash(i+g+floor(c)+1.7),h*7.-floor(h*7.))-.5)*.5;vec2 d=f-o;d.y*=.82;float r=(.07+.13*u)*smoothstep(0.,.03,vie)*(1.-vie*.35),k=step(h,.13)*smoothstep(1.,.8,vie);
      return vec3(-d/n*2.6,k*smoothstep(r,r*.45,length(d)));}
    // Pare-brise : la goutte tombe à un instant tiré au sort, puis attend le balai. age = secondes depuis le dernier passage
    vec3 perle(vec2 p,float n,float g,float age){vec2 i=floor(p*n);float tour=floor((tps-age)*1.7+.5),h=hash(i+g+tour*2.7),u=hash(i+g+tour+5.1);vec2 o=(vec2(u,hash(i+g+tour+9.7))-.5)*.62,d=fract(p*n)-.5-o;d.y*=.86;
      float ne=h*2.6,vie=age-ne,r=(.11+.24*u*u)*smoothstep(0.,.07,vie)*(1.+.25*sin(atan(d.y,d.x)*3.+h*9.)*.4);return vec3(-d/n*3.,step(0.,vie)*smoothstep(r,r*.55,length(d)));}
    // Deux balais montés en tandem. x = secondes depuis le passage, y = distance signée au balai, z = dans le rayon
    vec3 balai(vec2 p,vec2 o,float R){vec2 d=p-o;float a=atan(d.y,d.x),r=length(d),A0=.12,A1=2.62,P=1.5,ph=fract(tps/P),u=clamp((A1-a)/(A1-A0),0.,1.),f=acos(1.-2.*u)/6.28318,b=A1-(A1-A0)*(.5-.5*cos(ph*6.28318));
      float dedans=step(a,A1)*step(A0,a)*step(0.,d.y)*smoothstep(R,R-.01,r)*smoothstep(R*.22,R*.24,r);return vec3(min(fract(ph-f),fract(ph-1.+f))*P,(a-b)*r,dedans);}
    #endif
    void main(){
      vec2 s=q,dc=q-.5;float eclat=0.,r2=dot(dc,dc);
      s=.5+dc*(1.-(vit*vit*.075+elan*.09)*smoothstep(.02,.5,r2)); // léger étirement des bords
      if(coup>.004)s+=vec2(sin(tps*83.),cos(tps*67.))*coup*.007;
      float ombreB=0.;
      #ifdef PLUIE
      if(capot<.5){vec2 p=vec2(q.x*asp,q.y);vec3 a=goutte(p,15.,3.),b=goutte(p+.37,25.,41.);a=a.z>b.z?a:b;float m=smoothstep(.16,.42,length(dc));s+=a.xy/vec2(asp,1.)*a.z*m*3.;eclat=a.z*m;}
      else if(prof(s)>2.2){
        vec2 p=vec2(q.x*asp,q.y);vec3 u=balai(p,vec2(asp*.2,.24),.62),v=balai(p,vec2(asp*.62,.24),.62);float age=8.+hash(floor(p*9.))*3.;if(u.z>.5)age=u.x;if(v.z>.5)age=min(age,v.x);
        vec3 a=perle(p,19.,3.,age),b=perle(p+.37,34.,41.,age),e=perle(p+.71,58.,17.,age);if(b.z>a.z)a=b;if(e.z>a.z)a=e;vec2 s2=s+a.xy/vec2(asp,1.)*a.z*2.2;if(prof(s2)>2.2)s=s2;eclat=a.z*.7;
        // film d'eau juste derrière le balai, puis le balai lui-même
        float film=max(u.z*exp(-u.x*9.),v.z*exp(-v.x*9.));s.y+=film*sin(p.x*90.+p.y*60.)*.0025;
        ombreB=max(u.z*smoothstep(.0075,.004,abs(u.y)),v.z*smoothstep(.0075,.004,abs(v.y)));
      }
      #endif
      #ifdef PROFONDEUR
      float z=prof(s);
      // brume de chaleur : l'image tremble au loin, près de l'horizon, et la route y reflète le ciel
      if(chaleur>.01&&z>45.){float h=s.y-hz,k=chaleur*smoothstep(45.,230.,z)*exp(-h*h*130.);if(k>.01){
        vec2 o=vec2(sin(s.y*330.-tps*8.+2.*sin(s.x*37.+tps*1.7)),sin(s.x*95.+s.y*260.+tps*6.))*vec2(.0009,.0017)*k;float v=prof(s+o);if(v>40.){s+=o;z=v;}}}
      #else
      float z=50.;
      #endif
      vec3 c=net(s);float grain=bruit(gl_FragCoord.xy);
      #ifdef PROFONDEUR
      if(chaleur>.5){float h=hz-s.y,k=smoothstep(110.,260.,z)*smoothstep(0.,.004,h)*smoothstep(.028,.008,h)*step(z,1200.);if(k>.01){vec2 m=vec2(s.x,hz+h*1.6+.004+.002*sin(s.x*120.+tps*5.));c=mix(c,lire(m),k*.5*(.75+.25*sin(s.x*60.-tps*3.)));}}
      #endif
      #ifdef FLOU
      if(vit+elan>.01){vec2 d=s-vec2(.5,.55);float ld=length(d),b=(min(vit*.75/z,.085)+elan*.05*smoothstep(4.,12.,z))*(1.-fixe(s,z))*smoothstep(.02,.2,ld);
        if(b*ld>.0004){vec3 m=c*.3,w=vec3(.3);for(int i=0;i<FLOU;i++){float k=(float(i)+grain)/float(FLOU);vec2 u=s-d*b*(k-.35);
            #ifdef FIN3
            float g=1.-fixe(u,prof(u));
            #else
            float g=1.-fixe(u,5.);
            #endif
            // chaque couleur s'étire un peu autrement : légère aberration sur les bords
            vec3 h=g*mix(vec3(1.22,1.,.78),vec3(.78,1.,1.22),k);m+=lire(u)*h;w+=h;}
          c=mix(c,m/w,smoothstep(.0004,.003,b*ld));}
        // filets d'air : de fins traits qui fuient du centre, seulement près des bords
        float v=max(0.,vit-.3)*1.1+elan;if(v>.01&&ld>.26){float a=atan(d.y,d.x*asp)*31.831,i=floor(a),n=hash(vec2(i,3.)),f=fract(ld*1.3-tps*(2.2+2.*n)+n*17.);
          float l=smoothstep(.5,.0,abs(fract(a)-.5)*(1.2+n))*step(.72,hash(vec2(i,floor(ld*1.3-tps*(2.2+2.*n)+n*17.))))*smoothstep(0.,.12,f)*smoothstep(.5,.15,f)*smoothstep(.26,.62,ld)*(1.-fixe(s,z));c+=l*v*(.045+.3*dot(c,vec3(.3)));}}
      #endif
      if(coup>.02){vec2 o=dc*coup*.022;c=vec3(lire(s+o).r,c.g,lire(s-o).b);}
      #ifdef CHAMP
      {float f=vF,net=max(2.7,f*.33);
        #define CERCLE(z) (clamp((abs((z)-f)-net)/(z)*1.25,0.,1.)*.0105)
        float k=CERCLE(z);vec3 m=c;float w=1.;
        for(int i=0;i<30;i++){float r=sqrt((float(i)+.5)/30.),a=float(i)*2.39996+grain*.7;vec2 u=s+vec2(cos(a)/asp,sin(a))*r*.0105;float v=prof(u),n=CERCLE(v);if(v>z)n=min(n,k);float g=smoothstep(r*.0105-.0012,r*.0105+.0012,n);vec3 e=min(lire(u),vec3(12.));m+=e*g;w+=g;}
        c=m/w;}
      #endif
      vec2 uv=rc.xy+q*rc.zw;
      #ifdef AIR
      c+=air*joint(tAir,uv,ta,prof(q));
      #endif
      vec3 lum=texture2D(tH,uv).rgb;c*=1.-.94*ombreB;c+=lum*hal*(1.+eclat*.6)*(1.-.6*ombreB);
      #ifdef REFLET
      // images fantômes de l'objectif : les lumières vives, renversées autour du centre
      {vec3 f=vec3(0.);for(int i=0;i<3;i++){float k=i==0?-.42:i==1?-.85:.55;vec2 g=dc*k;float m=1.-smoothstep(.2,.46,length(g));vec3 e=texture2D(tH2,rc.xy+(.5+g)*rc.zw).rgb;f+=max(e-.6,0.)*m*(i==0?vec3(.5,.8,1.):i==1?vec3(1.,.55,.8):vec3(.6,1.,.6));}
        c+=min(f*reflet,vec3(.12))*smoothstep(.04,.4,length(dc));
        // feux la nuit : fin trait horizontal des objectifs de cinéma
        if(etoile>0.){vec3 e=vec3(0.);for(int i=0;i<4;i++){float o=i==0?.028:i==1?-.028:i==2?.075:-.075;e+=max(texture2D(tH2,rc.xy+clamp(q+vec2(o,0.),.002,.998)*rc.zw).rgb-1.1,0.)*(i<2?1.:.45);}c+=min(e*etoile,vec3(.2))*vec3(.7,.85,1.25);}}
      #endif
      #ifdef PROFONDEUR
      // le soleil dans l'objectif : voile, branches, pastilles alignées sur le centre
      if(vS>.002){vec2 L=(sol.xy-.5)*vec2(asp,1.),p=dc*vec2(asp,1.),e=p-L;float d=length(e),a=atan(e.y,e.x),b=pow(.5+.5*cos(a*6.+.6),40.)+.5*pow(.5+.5*cos(a*14.+tps*.05),30.);
        vec3 f=solC*(.32*exp(-d*3.4)+b*.16*exp(-d*5.5)+.12*exp(-abs(e.y)*70.)*exp(-abs(e.x)*2.6));
        float r=length(p+L*.38),g=smoothstep(.1,.085,r)*(.3+.7*smoothstep(.03,.1,r));f+=solC*vec3(.6,.9,1.)*g*.05;r=length(p+L*.85);f+=vec3(.5,.8,.45)*smoothstep(.052,.04,r)*.045;
        r=length(p+L*1.35);f+=vec3(.75,.4,.8)*smoothstep(.17,.15,r)*(.25+.75*smoothstep(.06,.17,r))*.035;r=length(p-L*.45);f+=solC*smoothstep(.034,.02,r)*.06;
        r=length(p+L*.6);f+=vec3(smoothstep(.02,.0,abs(r-.36)),smoothstep(.02,.0,abs(r-.375)),smoothstep(.02,.0,abs(r-.39)))*.02;c+=f*vS;}
      #endif
      // poussière sur l'objectif : invisible, sauf quand la lumière l'accroche
      if(sale>0.){vec2 p=vec2(q.x*asp,q.y);float m=0.;for(int k=0;k<2;k++){float n=k==0?7.:17.;vec2 i=floor(p*n),f=fract(p*n)-.5;float h=hash(i+float(k)*31.),u=hash(i+5.7),r=.08+.3*u*u;m+=step(h,.4)*smoothstep(r,r*.35,length(f-(vec2(hash(i+1.3),hash(i+2.9))-.5)*.5))*(.35+.65*h);}
        c+=m*sale*(min(lum,vec3(2.))*.05+solC*vS*.075*exp(-length((q-sol.xy)*vec2(asp,1.))*1.6));}
      // tons : exposition, contraste autour du gris moyen, courbe filmique, teintes d'ombres et de lumières
      c=max(c*vE*(1.-r2*(vign+coup*.9)),0.);c=.18*pow(c/.18+1e-5,vec3(cs.x));
      float m=max(c.r,max(c.g,c.b))+1e-5;vec3 vive=c/m*aces(vec3(m)).r;c=mix(aces(c),vive,cs.w*(1.-smoothstep(1.5,7.,m)));
      float l=dot(c,vec3(.2126,.7152,.0722));c*=mix(ombre,clair,smoothstep(0.,.55,l));c=mix(vec3(l),c,cs.y)+cs.z;
      c=pow(clamp(c,0.,1.),vec3(1./2.2));c=mix(c,fla.rgb,fla.a);
      #ifdef GRAIN
      c+=(hash(gl_FragCoord.xy+fract(tps*7.)*61.)-.5)*mix(.026,.01,sqrt(clamp(l,0.,1.)));
      #else
      c+=(grain-.5)/255.;
      #endif
      gl_FragColor=vec4(c,1.);}`;
  const finales = {}; // une version par combinaison d'effets
  function finale(d) {
    const k = JSON.stringify(d); if (finales[k]) return finales[k];
    const D = Object.entries(d).filter(e => e[1]).map(([n, v]) => `#define ${n} ${v}\n`).join(''); return finales[k] = passe(uF, FIN(D), { vertexShader: SOMMET_FIN(D) });
  }

  /* ---------- cibles ---------- */
  let niveau = 1, W = 16, Ht = 16, rtS = null, rtAO = null, rtAO2 = null, rtAir = null, rtAir2 = null, H = [], L = null, neuf = true, avant = 0, prete = '';
  let amb = AMBIANCES.stade, TH0 = null, mode = 'suivre', vitesse = 0, coup = 0, elan = 0, champ = 0; const rect = V4(), ao = { 3: matAO(14), 2: matAO(7) }, taille = V2(), P3 = new THREE.Vector3();
  const voileF = { a: 0, b: 0, t: 0, d: 0, carre: false }; // voile de couleur : opacité de a vers b en d secondes
  function creer() {
    for (const r of [rtS, rtAO, rtAO2, rtAir, rtAir2, ...H, ...(L || [])]) if (r) r.dispose();
    const P = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, stencilBuffer: true /* force un tampon de profondeur 24 bits */ };
    rtS = webgl2 ? new THREE.WebGLMultisampleRenderTarget(W, Ht, P) : new THREE.WebGLRenderTarget(W, Ht, P);
    rtAO = rtAO2 = rtAir = rtAir2 = L = null; const fin = niveau > 1 && profondeurOK;
    if (fin) { const z = new THREE.DepthTexture(W, Ht, THREE.UnsignedInt248Type); z.format = THREE.DepthStencilFormat; z.minFilter = z.magFilter = THREE.NearestFilter; rtS.depthTexture = z; rtAO = cible(THREE.NearestFilter); rtAO2 = cible(THREE.NearestFilter); }
    if (fin && niveau > 2) { rtAir = cible(THREE.NearestFilter); rtAir2 = cible(THREE.NearestFilter); L = [cible(THREE.NearestFilter), cible(THREE.NearestFilter)]; L.forEach(r => r.setSize(1, 1)); }
    H = Array.from({ length: niveau > 2 ? 7 : 5 }, () => cible()); neuf = true; prete = ''; tailles();
  }
  function tailles() {
    rtS.setSize(W, Ht); const d = (r, k) => r && r.setSize(Math.max(1, Math.ceil(W / k)), Math.max(1, Math.ceil(Ht / k))), a = niveau > 2 ? 2 : 3;
    d(rtAO, a); d(rtAO2, a); d(rtAir, 4); d(rtAir2, 4); H.forEach((h, i) => d(h, 2 ** (i + (niveau > 2 ? 1 : 2))));
  }
  // Deux versions seulement de la passe finale par ambiance : en course, et avec profondeur de champ
  const version = c => { const fin = !!rtAO, air = !!rtAir; return finale({ PROFONDEUR: fin ? 1 : 0, FIN3: niveau > 2 ? 1 : 0, AIR: air ? 1 : 0, NETTETE: niveau > 1 ? 1 : 0, FLOU: fin && !c ? (niveau > 2 ? 10 : 6) : 0, CHAMP: fin && niveau > 2 && c ? 1 : 0, REFLET: niveau > 2 && !c ? 1 : 0, EXPO: L ? 1 : 0, GRAIN: niveau > 2 ? 1 : 0, PLUIE: niveau > 2 && amb.pluie && !c ? 1 : 0 }); };
  const mats = [null, null];
  // Compile tout au chargement plutôt qu'à la première pointe de vitesse
  function preparer() { const k = niveau + ' ' + amb.pluie; if (prete === k) return; prete = k; uF.rc.value.set(0, 0, 1, 1); for (const c of [0, 1]) dessiner(mats[c] = version(c), H[H.length - 1]); }
  // Place du soleil et de l'horizon dans la vue de la caméra
  function astre(cam) {
    const u = uF.sol.value, d = TH0 && TH0.dir; cam.getWorldDirection(P3); const x = P3.x, z = P3.z, l = Math.hypot(x, z) || 1; P3.set(cam.position.x + x / l * 900, cam.position.y, cam.position.z + z / l * 900).project(cam); uF.hz.value = P3.y * .5 + .5;
    if (!d || !amb.soleil[1]) { u.set(0, 0, 0); return; } P3.set(d[0], d[1], d[2]).normalize().multiplyScalar(1000).add(cam.position).project(cam); u.set(P3.x * .5 + .5, P3.y * .5 + .5, P3.z < 1 ? 1 : 0);
  }

  const api = {
    render() {
      const vues = env.views(), auto = R.autoClear, fin = !!rtAO, maintenant = performance.now(), dt = Math.min(.2, (maintenant - avant) / 1000); avant = maintenant; let air = false; preparer();
      for (const v of vues) {
        rectGL(v, rect); cadrer(rtS, rect); if (fin) v.cam.layers.enable(COUCHE); else v.cam.layers.disable(COUCHE); voile.visible = fin;
        R.setRenderTarget(rtS); R.autoClear = true; v.setup(); R.render(scene, v.cam); if (rtAir) air = lumiereAir(v.cam);
      }
      voile.visible = false; halo();
      if (L) { uMes.t.value = rtS.texture; uMes.av.value = L[0].texture; uMes.k.value = neuf ? 1 : 1 - Math.exp(-dt * 1.3); dessiner(mesurer, L[1]); L.reverse(); uF.tL.value = L[0].texture; neuf = false; }
      uF.t.value = rtS.texture; uF.tH.value = H[0].texture; uF.tH2.value = H[Math.min(3, H.length - 1)].texture; uF.tAir.value = rtAir && rtAir.texture; if (rtAir) uF.ta.value.set(rtAir.width, rtAir.height); uF.tps.value = maintenant / 1000 % 500;
      if (!air) uF.air.value.set(0, 0, 0);
      // effets passagers
      coup *= Math.exp(-dt * 6.5); elan *= Math.exp(-dt * 2.1); uF.coup.value = coup < .003 ? 0 : coup; uF.elan.value = elan < .01 ? 0 : elan * .5;
      const f = voileF; if (f.d) { f.t = Math.min(f.d, f.t + dt); const u = 1 - f.t / f.d; uF.fla.value.w = f.b + (f.a - f.b) * (f.carre ? u * u : u); if (f.t >= f.d) f.d = 0; }
      const mat = mats[champ], s = R.getSize(taille), w = s.x, h = s.y; R.setScissorTest(true); R.setRenderTarget(null);
      for (const v of vues) {
        rectGL(v, rect); R.setViewport(rect.x * w, rect.y * h, rect.z * w, rect.w * h); R.setScissor(rect.x * w, rect.y * h, rect.z * w, rect.w * h);
        if (fin) reglerProf(uF, v.cam); else uF.rc.value.copy(rect); astre(v.cam); uF.px.value.set(1 / (W * rect.z), 1 / (Ht * rect.w)); uF.asp.value = W * rect.z / (Ht * rect.w); dessiner(mat, null);
      }
      R.setScissorTest(false); R.setViewport(0, 0, w, h); R.autoClear = auto;
    },
    setSize(w, h, ratio) { W = Math.max(1, Math.floor(w * ratio)); Ht = Math.max(1, Math.floor(h * ratio)); if (rtS) tailles(); else creer(); },
    quality(level) { if (level < 1 || (level === niveau && rtS)) return; niveau = Math.min(3, level); creer(); },
    // appelé une fois par image : TH = ambiance, speed 0..1, multi = écran partagé, cam = première caméra
    frame(TH, speed, multi, cam) {
      if (TH !== TH0) { TH0 = TH; amb = AMBIANCES[nomAmbiance(TH)]; neuf = true; } mode = env.mode ? env.mode() : 'suivre'; vitesse = calme ? 0 : Math.pow(speed, 1.25);
      const flou = mode === 'libre' ? (env.flou ? env.flou() : Rendu.flou) : 0; champ = mode === 'vitrine' || flou ? 1 : 0; uF.foc.value.set(typeof flou === 'number' && mode === 'libre' ? flou : 0, mode === 'vitrine' ? 7 : 80);
      const V = (u, a) => u.value.set(a[0], a[1], a[2]), q = niveau > 2; uF.ex.value = TH.expo; uF.vit.value = vitesse; uF.capot.value = mode === 'capot' ? 1 : 0; uF.cle.value = Math.log(amb.cle); uF.vign.value = amb.vign * (multi ? .6 : 1); uF.reflet.value = amb.reflet; uF.hal.value = TH.bloom[0] * amb.halo * (q ? 1 : 1.22); uTri.seuil.value = hdr ? TH.bloom[2] : Math.min(.85, TH.bloom[2]);
      V(uF.ombre, amb.ombre); V(uF.clair, amb.clair); uF.cs.value.set(amb.contraste, amb.sat, amb.noir, amb.vif); uF.air.value.set(...amb.air[0]).multiplyScalar(amb.air[1]); uF.solC.value.set(...amb.soleil[0]).multiplyScalar(amb.soleil[1]);
      uF.chaleur.value = calme ? 0 : amb.chaleur; uF.sale.value = q ? amb.sale : 0; uF.etoile.value = amb.etoile;
      uAO.ray.value = amb.ao[1]; uAO.force.value = amb.ao[0]; V(uV.teinte, amb.aoT);
    },
    // Éblouissement : la couleur couvre l'image puis s'efface en `duree` secondes (adouci si le système demande moins d'animations)
    flash(couleur = '#ffffff', duree = .5) { const c = new THREE.Color(couleur); uF.fla.value.set(c.r, c.g, c.b, 0); Object.assign(voileF, { a: calme ? .3 : .85, b: 0, t: 0, d: Math.max(.05, duree), carre: true }); },
    // Fondu : vers = 1 couvre l'image, vers = 0 la découvre
    fondu(couleur = '#000000', vers = 1, duree = .5) { const c = new THREE.Color(couleur), a = uF.fla.value.w; uF.fla.value.set(c.r, c.g, c.b, vers ? a : 1); Object.assign(voileF, { a: vers ? a : 1, b: vers, t: 0, d: Math.max(.02, duree), carre: false }); },
    secousse(k = 1) { if (!calme) coup = Math.min(1.3, Math.max(coup, k)); },
    elan(k = 1) { if (!calme) elan = Math.min(1.3, Math.max(elan, k)); },
  };
  return Rendu.actif = api;
};
Rendu.actif = null; // rendu en service, pour les effets et les menus
Rendu.flou = 0;     // même sens que env.flou(), si env n'en fournit pas
