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
/* Lumière commune à toutes les matières éclairées : on remplace deux morceaux de shader de three avant la première compilation.
   - ombre : flou selon la distance entre l'objet et son ombre (nette au contact, douce au loin), qualité 3 (rayon > 1,5) ;
   - air : la brume se teinte en regardant vers l'astre et s'épaissit près du sol.
   Air.sol = [direction du soleil, force], Air.teinte = couleur ajoutée, Air.nappe = [densité au sol, altitude, 1 / hauteur].
   Des Float32Array : three les garde par référence, donc toutes les matières les partagent. */
const Air = { sol: new Float32Array(4), teinte: new Float32Array(3), nappe: new Float32Array(3) };
(() => {
  const K = THREE.ShaderChunk, change = (nom, a, b) => { if (!K[nom].includes(a)) return console.warn('rendu : morceau introuvable dans ' + nom); K[nom] = K[nom].replace(a, b); };
  change('shadowmap_pars_fragment', 'float getShadow(', `
    float ombreDouce(sampler2D t,vec2 taille,float ouverture,vec3 c){
      float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,som=0.,nb=0.,px=1./taille.x,R=.0085;
      for(int i=0;i<8;i++){float r=sqrt((float(i)+.5)/8.)*R,a=g+float(i)*2.39996,z=unpackRGBAToDepth(texture2D(t,c.xy+vec2(cos(a),sin(a))*r));if(z<c.z-r*.12){som+=z;nb+=1.;}}
      if(nb<.5){for(int i=0;i<4;i++){float a=g+float(i)*1.5708;nb+=step(c.z,unpackRGBAToDepth(texture2D(t,c.xy+vec2(cos(a),sin(a))*px)))*.25;}return nb;} // rien autour : simple test, net
      float p=clamp((c.z-som/nb)*ouverture,px*1.3,R),s=0.,b=p*.10;
      for(int i=0;i<18;i++){float r=sqrt((float(i)+.5)/18.)*p,a=g+float(i)*2.39996;s+=step(c.z-b,unpackRGBAToDepth(texture2D(t,c.xy+vec2(cos(a),sin(a))*r)));}
      return s/18.;
    }
    float getShadow(`);
  change('shadowmap_pars_fragment', 'if ( frustumTest ) {', `if ( frustumTest && shadowRadius > 1.5 ) {
      vec2 m=abs(shadowCoord.xy-.5); shadow=mix(ombreDouce(shadowMap,shadowMapSize,shadowRadius-2.,shadowCoord.xyz),1.,smoothstep(.44,.495,max(m.x,m.y)));
    } else if ( frustumTest ) {`);
  change('fog_pars_vertex', 'varying float fogDepth;', 'varying float fogDepth;varying vec3 vVers;');
  change('fog_vertex', 'fogDepth = - mvPosition.z;', 'fogDepth = - mvPosition.z; vVers=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;');
  change('fog_pars_fragment', 'varying float fogDepth;', 'varying float fogDepth;varying vec3 vVers;uniform vec4 airSol;uniform vec3 airTeinte,airNappe;');
  change('fog_fragment', 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `vec3 cBrume=fogColor;
    if(airSol.w>0.){float l=length(vVers),mu=max(0.,dot(vVers,airSol.xyz)/max(l,.01)),y=cameraPosition.y+vVers.y*.5;
      cBrume+=airTeinte*(pow(mu,5.)*.7+mu*mu*.18)*airSol.w;
      float n=1.-exp(-l*airNappe.x*exp(-max(0.,y-airNappe.y)*airNappe.z)); fogFactor=1.-(1.-fogFactor)*(1.-n);}
    gl_FragColor.rgb = mix( gl_FragColor.rgb, cBrume, fogFactor );`);
  /* ---------- garde-fou : aucune valeur indéfinie (NaN), infinie ou négative dans l'image ----------
     Un seul point invalide suffit à noircir tout l'écran : le halo l'étale, l'exposition s'en souvient. Le tri se fait sur les bits du nombre, en
     entiers : une carte qui calcule « vite » a le droit de supprimer x == x, min ou max sur un NaN, mais pas une comparaison d'entiers.
     Vu comme un entier, un nombre positif valide va de 0 à 0x7f800000 (l'infini) ; au-dessus : NaN ou négatif.
     sain(c, m) : NaN et négatif donnent 0, le reste est plafonné à m. juste(c) : pareil, mais une valeur démesurée (plus de 30000, donc une panne) donne 0.
     fini(x) : vrai si le nombre est utilisable. Sans WebGL2 : comparaisons ordinaires, écrites pour qu'un NaN échoue. */
  K.sain_pars = `
    #if __VERSION__ >= 300
    vec3 sain(vec3 c,float m){uvec3 b=floatBitsToUint(c);return uintBitsToFloat(min(b*uvec3(lessThanEqual(b,uvec3(0x7f800000u))),uvec3(floatBitsToUint(m))));}
    vec3 juste(vec3 c){uvec3 b=floatBitsToUint(c);return uintBitsToFloat(b*uvec3(lessThanEqual(b,uvec3(0x46ea6000u))));}
    bool fini(float x){return (floatBitsToUint(x)&0x7f800000u)!=0x7f800000u;}
    #else
    float sain1(float x,float m){return x>0.?(x<m?x:m):0.;}
    vec3 sain(vec3 c,float m){return vec3(sain1(c.r,m),sain1(c.g,m),sain1(c.b,m));}
    float juste1(float x){return x>0.&&x<30000.?x:0.;}
    vec3 juste(vec3 c){return vec3(juste1(c.r),juste1(c.g),juste1(c.b));}
    bool fini(float x){return x>-1e30&&x<1e30;}
    #endif\n`;
  // Sortie de toutes les matières : 0 à 1000 (très au-dessus de ce que l'image utilise, très au-dessous du débordement). Un point indéfini prend la couleur de la brume
  K.sortie_saine = `
    #if __VERSION__ >= 300
    {uvec4 gb=floatBitsToUint(gl_FragColor),gs=uvec4(lessThanEqual(gb,uvec4(0x7f800000u)));
      #ifdef USE_FOG
      bvec3 gn=greaterThan(gb.rgb&0x7fffffffu,uvec3(0x7f800000u));
      #endif
      gl_FragColor=uintBitsToFloat(min(gb*gs,uvec4(0x447a0000u)));
      #ifdef USE_FOG
      if(any(gn))gl_FragColor.rgb=fogColor;
      #endif
    }
    #else
    gl_FragColor=vec4(gl_FragColor.r>0.?min(gl_FragColor.r,1000.):0.,gl_FragColor.g>0.?min(gl_FragColor.g,1000.):0.,gl_FragColor.b>0.?min(gl_FragColor.b,1000.):0.,gl_FragColor.a>0.?min(gl_FragColor.a,1000.):0.);
    #endif\n`;
  K.encodings_fragment = K.sortie_saine + K.encodings_fragment;
  // Instances réduites à zéro dans une direction (fondus du décor) : three divise par le carré de l'échelle, donc 0 / 0
  change('defaultnormal_vertex', 'transformedNormal /= vec3( dot( m[ 0 ], m[ 0 ] ), dot( m[ 1 ], m[ 1 ] ), dot( m[ 2 ], m[ 2 ] ) );', 'transformedNormal /= max( vec3( dot( m[ 0 ], m[ 0 ] ), dot( m[ 1 ], m[ 1 ] ), dot( m[ 2 ], m[ 2 ] ) ), vec3( 1e-12 ) );');
  // Sommet à normale nulle (triangles aplatis par l'allègement ou la fusion) : normalize(0) rendrait NaN, et avec lui toute la facette
  for (const n of ['standard', 'physical', 'phong', 'toon', 'matcap']) if (THREE.ShaderLib[n]) THREE.ShaderLib[n].vertexShader = THREE.ShaderLib[n].vertexShader.replace('vNormal = normalize( transformedNormal );', 'vNormal = transformedNormal / max( length( transformedNormal ), 1e-12 );');
  // Normale nulle ou indéfinie : on prend la face qui regarde la caméra
  change('normal_fragment_begin', 'vec3 normal = normalize( vNormal );', 'vec3 normal = vNormal; { float nl = dot( normal, normal ); normal = nl > 1e-16 ? normal * inversesqrt( nl ) : vec3( 0., 0., 1. ); }');
  change('normal_fragment_begin', 'vec3 normal = normalize( cross( fdx, fdy ) );', 'vec3 normal = cross( fdx, fdy ); { float nl = length( normal ); normal = nl > 1e-18 ? normal / nl : vec3( 0., 0., 1. ); }');
  for (const n of ['standard', 'physical', 'basic', 'lambert', 'phong', 'points', 'sprite']) if (THREE.ShaderLib[n]) Object.assign(THREE.ShaderLib[n].uniforms, { airSol: { value: Air.sol }, airTeinte: { value: Air.teinte }, airNappe: { value: Air.nappe } });
})();

const Rendu = env => {
  const { R, scene } = env, COUCHE = 7, V2 = (x = 0, y = 0) => new THREE.Vector2(x, y), V4 = (x = 0, y = 0, z = 1, w = 1) => new THREE.Vector4(x, y, z, w);
  const webgl2 = R.capabilities.isWebGL2, ext = nom => !!R.extensions.get(nom);
  const hdr = webgl2 ? ext('EXT_color_buffer_float') || ext('EXT_color_buffer_half_float') : ext('OES_texture_half_float') && ext('OES_texture_half_float_linear') && ext('EXT_color_buffer_half_float');
  const profondeurOK = webgl2 && hdr, calmeSys = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches, calme = () => calmeSys || typeof document !== 'undefined' && document.body.classList.contains('calme'); // du système ou du jeu

  /* ---------- réglages par ambiance ----------
     ombre, clair : teintes des ombres et des lumières ; contraste, sat ; noir : relevé des noirs ; vif : garde la couleur des zones vives ;
     ao : [force, rayon m] ; aoT : teinte des creux ; air : [couleur, densité] ; halo : force du halo ; large : part des grands halos ;
     film : part de la pellicule douce (hautes lumières qui blanchissent) ; expo : exposition ; ciel, jour : part de la lumière du ciel et du soleil ;
     voile : [couleur vers l'astre, densité au sol, altitude, 1 / hauteur] ; rebond : couleur renvoyée par les surfaces voisines ; contact : ombre fine sous les objets ;
     cle : luminance moyenne habituelle ; habitacle : gain des parties sombres du poste de pilotage, en vue intérieure ; vign : assombrissement des bords ; pluie : gouttes sur l'écran ;
     neutre : lumière de fond remplacée (brume, trois couleurs du ciel, ciel et sol de la lumière diffuse, lune) : la couleur vient des lampes, pas de l'air ;
     soleil : [couleur, force] de l'éclat dans l'objectif ; chaleur : air qui tremble au loin ; sale : poussière sur l'objectif ; etoile : traits des feux la nuit. */
  const AMBIANCES = {
    stade: { neutre: { brume: 0xc6dbe6, cieux: ['#2a69a6', '#78aacb', '#dfe8e8'], hemi: [0xdce9f2, 0x6f7a58], soleil: 0xffedcb }, ombre: [.93, .99, 1.08], clair: [1.03, 1.005, .96], contraste: 1.27, sat: .93, noir: 0, vif: .2, film: .5, vert: .5, expo: 1.06, ciel: .56, jour: 1.32, voile: [[.5, .38, .2], .0004, 14, .05], rebond: .5, contact: .55, ao: [1.7, 1.7], aoT: [.05, .06, .1], air: [[1, .84, .58], .17], halo: .4, large: .75, cle: .345, vign: .3, reflet: .03, pluie: 0, soleil: [[1, .9, .7], .55], chaleur: .25, sale: 0, etoile: 0 },
    tokyo: { neutre: { brume: 0x14171d, cieux: ['#04060a', '#10151f', '#3b332c'], hemi: [0xa9b4c4, 0x3f3830], soleil: 0xd2dbe8 }, ombre: [.94, .985, 1.06], clair: [1.035, 1, .95], contraste: 1.24, sat: 1, noir: 0, vif: .45, film: .4, vert: 0, expo: 1.0, ciel: .8, jour: 1, voile: [[0, 0, 0], .0012, 6, .06], rebond: .7, contact: .3, ao: [1.8, 1.8], aoT: [.02, .022, .03], air: [[.82, .84, .9], .06], halo: .24, large: 1.08, cle: .058, vign: .6, reflet: .03, pluie: 1, habitacle: 3.2, soleil: [[0, 0, 0], 0], chaleur: 0, sale: 0, etoile: .05 },
    touge: { ombre: [.92, .99, 1.1], clair: [1.07, 1.01, .91], contraste: 1.14, sat: .98, noir: .001, vif: .3, film: .5, vert: .5, phares: 2.6, expo: 1.3, ciel: 1.4, jour: 1.55, voile: [[.06, .085, .125], .0018, 8, .04], rebond: .7, contact: .4, ao: [1.8, 1.8], aoT: [.02, .03, .06], air: [[.55, .72, 1], .13], halo: .42, large: 1.05, cle: .034, vign: .65, reflet: .03, pluie: 0, habitacle: 2.1, soleil: [[.6, .75, 1], .16], chaleur: 0, sale: 0, etoile: .09 },
    // boue : forêt trempée, lumière basse et voilée, couleurs sourdes
    boue: { ombre: [.9, 1, 1.06], clair: [1.05, 1.01, .92], contraste: 1.2, sat: .98, noir: 0, vif: .2, film: .5, vert: .6, expo: 1.05, ciel: .7, jour: 1.25, voile: [[.42, .34, .2], .0016, 5, .07], rebond: .55, contact: .5, ao: [1.8, 1.8], aoT: [.04, .045, .05], air: [[1, .88, .62], .24], halo: .36, large: .85, cle: .22, vign: .4, reflet: .03, pluie: 0, soleil: [[1, .88, .62], .5], chaleur: 0, sale: .6, etoile: 0 },
    // canyon : or dans les lumières, ombres bleutées, air épais et chaud
    canyon: { ombre: [.84, .95, 1.17], clair: [1.04, 1, .92], contraste: 1.22, sat: .88, noir: 0, vif: .3, film: .5, vert: 0, expo: 1.06, ciel: .66, jour: 1.2, voile: [[.4, .22, .1], .00035, 16, .04], rebond: .5, contact: .55, ao: [1.7, 1.8], aoT: [.07, .05, .1], air: [[1, .66, .34], .15], halo: .36, large: .85, cle: .3, vign: .42, reflet: .035, pluie: 0, soleil: [[1, .7, .38], 1], chaleur: 1, sale: 1, etoile: 0 },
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
  const SAIN = THREE.ShaderChunk.sain_pars;
  const PROF = `
    uniform highp sampler2D tZ; // la profondeur ne supporte pas la précision réduite que les téléphones donnent par défaut
    uniform vec4 rc,pj;uniform vec2 nf;
    float prof(vec2 s){s=clamp(s,.0005,.9995);return nf.x*nf.y/(nf.y-(nf.y-nf.x)*texture2D(tZ,rc.xy+s*rc.zw).r);}
    vec3 lieu(vec2 s){float z=prof(s);return vec3((s*2.-1.+pj.zw)*pj.xy*z,-z);}`;
  const BRUIT = 'float bruit(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}';
  // Agrandissement qui respecte les contours : les quatre voisins comptent selon leur profondeur (canal a)
  const JOINT = `
    vec3 joint(sampler2D t,vec2 uv,vec2 taille,float z){
      vec2 p=uv*taille-.5,f=fract(p),b=(floor(p)+.5)/taille,e=1./taille;vec3 s=vec3(0.);float w=0.;
      for(int i=0;i<4;i++){vec2 o=vec2(mod(float(i),2.),floor(float(i)*.5));vec4 c=texture2D(t,b+o*e);vec2 k=mix(1.-f,f,o);
        float g=(k.x*k.y+.001)/(.004+abs(c.a-z)/z);s+=c.rgb*g;w+=g;}
      return s/w;}`;
  const uProf = () => ({ tZ: { value: null }, rc: { value: V4() }, pj: { value: V4() }, nf: { value: V2(.4, 4000) } });

  /* ---------- occlusion ambiante ---------- */
  /* En une passe : creux assombris, lumière colorée renvoyée par les surfaces proches (prise dans l'image précédente),
     ombre de contact en marchant de quelques centimètres vers l'astre. Résultat : un facteur par couleur, peut dépasser 1. */
  const uAO = { ...uProf(), pas: { value: V2() }, ray: { value: 1.5 }, force: { value: 1 }, teinte: { value: new THREE.Vector3() }, tC: { value: null }, mAv: { value: new THREE.Matrix4() }, reb: { value: 0 }, cont: { value: 0 }, dirV: { value: new THREE.Vector3() } };
  const matAO = (n, plus) => passe(uAO, `varying vec2 q;uniform vec2 pas;uniform float ray,force,reb,cont;uniform vec3 teinte,dirV;uniform sampler2D tC;uniform mat4 mAv;${PROF}${BRUIT}${SAIN}
    void main(){
      vec2 s=q+pas*.25;vec3 p=lieu(s);float z=-p.z;if(z>120.){gl_FragColor=vec4(1.,1.,1.,min(z,5000.));return;}
      // normale : de chaque côté, le voisin le plus proche en profondeur
      vec2 dx=vec2(pas.x,0.),dy=vec2(0.,pas.y);vec3 a=lieu(s+dx)-p,b=p-lieu(s-dx),c=lieu(s+dy)-p,d=p-lieu(s-dy);
      vec3 n=cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d);n/=max(length(n),1e-12);
      vec2 e=min(vec2(ray*.5)/(pj.xy*z),vec2(.22)*vec2(pas.x/pas.y,1.));float o=0.,g=bruit(gl_FragCoord.xy),h=g*6.2832,r2=ray*ray,biais=.012+z*.0025;vec3 E=vec3(0.);
      ${plus ? 'vec4 av=mAv*vec4(p,1.);vec2 de=av.xy/max(av.w,.01)*.5+.5-s;' : ''}
      for(int i=0;i<${n};i++){float k=(float(i)+.5)/${n}.,t=h+float(i)*2.39996;vec2 u=s+vec2(cos(t),sin(t))*e*k;vec3 v=lieu(u)-p;float l=dot(v,v),f=max(0.,1.-l/r2),m=max(0.,dot(v,n)-biais);
        o+=f*f*m/(l*.8+.06)*(.35+k);
        ${plus ? 'if(f>0.&&reb>0.){vec3 y=min(juste(texture2D(tC,clamp(u+de,.002,.998)).rgb),vec3(2.5));E+=y*f*m/(sqrt(l)+.08);}' : ''}}
      float occ=clamp(1.-o*force*1.1/${n}.,0.,1.),loin=smoothstep(60.,115.,z);
      ${plus ? `if(cont>0.&&z<45.&&dot(n,dirV)>.02){float L=min(.35+z*.02,.9),mur=0.;for(int i=0;i<7;i++){float k=(float(i)+g)/7.;vec3 w=p+n*(.01+z*.0012)+dirV*L*(.04+k*k);vec2 u=(-w.xy/w.z/pj.xy-pj.zw)*.5+.5;float ec=-w.z-prof(u);if(ec>.012+z*.001&&ec<.22+z*.01)mur=max(mur,1.-k*.8);}
        occ*=1.-cont*mur*(1.-smoothstep(25.,45.,z));}` : ''}
      gl_FragColor=vec4(sain(mix(mix(teinte,vec3(1.),occ)+min(E*reb/${n}.,vec3(.5)),vec3(1.),loin),8.),z);}`);
  const flouZ = passe({ t: { value: null }, dir: { value: V2() }, rc: { value: V4() } }, `varying vec2 q;uniform sampler2D t;uniform vec2 dir;uniform vec4 rc;
    void main(){vec4 c=texture2D(t,rc.xy+q*rc.zw);vec3 s=c.rgb*.28;float w=.28;
      for(int i=1;i<5;i++){float k=exp(-float(i*i)*.12)*.28;for(int j=0;j<2;j++){vec2 u=q+dir*float(i)*(j==0?1.:-1.);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)continue;
        vec4 v=texture2D(t,rc.xy+u*rc.zw);float g=k*max(0.,1.-abs(v.a-c.a)/(.02*c.a+.05));s+=v.rgb*g;w+=g;}}
      gl_FragColor=vec4(s/w,c.a);}`);
  function adoucir(a, b, r) { flouZ.uniforms.rc.value.copy(r); for (const [i, o, x, y] of [[a, b, 1, 0], [b, a, 0, 1]]) { flouZ.uniforms.t.value = i.texture; flouZ.uniforms.dir.value.set(x / (i.width * r.z), y / (i.height * r.w)); dessiner(flouZ, o, r); } }

  // Voile posé dans la scène : premier des objets transparents, visible seulement par les caméras qui ont la couche COUCHE (pas le miroir de la route)
  const uV = { ...uProf(), tAO: { value: null }, ta: { value: V2() } };
  const voile = new THREE.Mesh(tri, passe(uV, `varying vec2 q;uniform sampler2D tAO;uniform vec2 ta;${PROF}${JOINT}
    void main(){float z=prof(q);if(z>115.){gl_FragColor=vec4(1.);return;}gl_FragColor=vec4(joint(tAO,rc.xy+q*rc.zw,ta,z),1.);}`, { transparent: true, blending: THREE.MultiplyBlending }));
  voile.renderOrder = -1e9; voile.frustumCulled = false; voile.layers.set(COUCHE); voile.visible = false; scene.add(voile);
  voile.onBeforeRender = (g, s, cam) => {
    recupererProfondeur(); reglerProf(uAO, cam); reglerProf(uV, cam); uAO.pas.value.set(1 / (rtAO.width * rect.z), 1 / (rtAO.height * rect.w));
    if (niveau > 2) { uAO.tC.value = rtS.texture; uAO.mAv.value.multiplyMatrices(memo.VP, cam.matrixWorld); uAO.reb.value = memo.ok ? amb.rebond : 0; uAO.cont.value = amb.contact; if (soleil) uAO.dirV.value.copy(soleil.position).sub(soleil.target.position).normalize().transformDirection(cam.matrixWorldInverse); }
    dessiner(ao[niveau], rtAO, rect); adoucir(rtAO, rtAO2, rect); uV.tAO.value = rtAO.texture; uV.ta.value.set(rtAO.width, rtAO.height); R.setRenderTarget(rtS);
    Object.assign(Rendu.ecran.eD, { cam, z: rtS.depthTexture, l: rtS.width, h: rtS.height });
  };
  // Copie la profondeur anticrénelée dans la texture, en plein milieu du rendu de la scène
  function recupererProfondeur() { const p = R.properties.get(rtS), g = R.getContext(), b = (c, f) => R.state.bindFramebuffer(c, f); b(g.READ_FRAMEBUFFER, p.__webglMultisampledFramebuffer); b(g.DRAW_FRAMEBUFFER, p.__webglFramebuffer); g.blitFramebuffer(0, 0, rtS.width, rtS.height, 0, 0, rtS.width, rtS.height, g.DEPTH_BUFFER_BIT, g.NEAREST); b(g.READ_FRAMEBUFFER, null); b(g.DRAW_FRAMEBUFFER, p.__webglMultisampledFramebuffer); }
  function reglerProf(u, cam) { const e = cam.projectionMatrix.elements; u.tZ.value = rtS.depthTexture; u.rc.value.copy(rect); u.pj.value.set(1 / e[0], 1 / e[5], e[8], e[9]); u.nf.value.set(cam.near, cam.far); }

  /* ---------- lumière dans l'air (soleil ou lune) ---------- */
  const uAir = { ...uProf(), tO: { value: null }, mO: { value: new THREE.Matrix4() }, mC: { value: new THREE.Matrix4() }, dirS: { value: new THREE.Vector3() } };
  const matAir = passe(uAir, `#include <packing>
    varying vec2 q;uniform sampler2D tO;uniform mat4 mO,mC;uniform vec3 dirS;${PROF}${BRUIT}${SAIN}
    void main(){
      vec3 p=lieu(q);float l=length(p);vec3 o=mC[3].xyz,d=normalize((mC*vec4(p,0.)).xyz);float fin=min(l,64.),pasM=fin/16.,j=bruit(gl_FragCoord.xy),s=0.;
      for(int i=0;i<16;i++){float t=(float(i)+j)*pasM;vec4 h=mO*vec4(o+d*t,1.);vec3 c=h.xyz/h.w;vec2 m=abs(c.xy-.5);float bord=1.-smoothstep(.4,.49,max(m.x,m.y));
        if(bord>0.)s+=bord*step(c.z-.0015,unpackRGBAToDepth(texture2D(tO,c.xy)))*exp(-t*.02);}
      // diffusion vers l'avant : l'air brille surtout en regardant vers l'astre
      float a=dot(d,dirS),g=.62,ph=(1.-g*g)/pow(max(1.+g*g-2.*g*a,.01),1.5)*.25+.05;gl_FragColor=vec4(sain(vec3(s*pasM*.02*ph),100.),-p.z);}`);
  let soleil = null, hemi = null, phare = null; const GRIS = new THREE.Color(); const S1 = new THREE.Vector3(), S2 = new THREE.Vector3(), S3 = new THREE.Vector3(), S4 = new THREE.Vector3();
  const PORTEE = 82; // demi-largeur de la zone ombrée (m) en qualités 2 et 3
  function regler() { // une fois par image : réglages du soleil et du ciel selon l'ambiance
    if (!soleil) { soleil = scene.children.find(o => o.isDirectionalLight && o.castShadow); hemi = scene.children.find(o => o.isHemisphereLight); phare = scene.children.find(o => o.isSpotLight); } if (!soleil) return;
    const c = soleil.shadow.camera, d = niveau > 1 ? PORTEE : 60; if (c.right !== d) { c.left = c.bottom = -d; c.right = c.top = d; c.updateProjectionMatrix(); }
    soleil.shadow.radius = niveau > 2 ? 2 + (c.far - c.near) * .042 / (2 * d) : 1; soleil.shadow.normalBias = niveau > 2 ? .055 : .04;
    if (phare) adoucirPhares(); neutraliser(); const nuitNeige = phareNeige && amb === AMBIANCES.touge; if (TH0) { if (hemi) { hemi.intensity = TH0.hemi[2] * amb.ciel * (nuitNeige ? .9 : 1); const g = hemi.groundColor.set(amb.neutre ? amb.neutre.hemi[1] : TH0.hemi[1]), l = g.r * .3 + g.g * .6 + g.b * .1; g.lerp(GRIS.setRGB(l * 1.06, l, l * .92), .6); } /* le sol renvoie surtout la couleur de la piste, moins celle de l'herbe */ soleil.intensity = TH0.sun[1] * amb.jour * (nuitNeige ? .86 : 1); }
  }
  /* La neige renvoie quinze fois plus de lumière que le bitume : la nuit en hiver, le faisceau est plus large, sans bord, et faiblit avec la distance.
     Il réchauffe la route sans brûler le talus du virage. */
  let phareNeige = false;
  function adoucirPhares() { phareNeige = typeof Saison !== 'undefined' && Saison.actuelle === 'hiver'; phare.angle = phareNeige ? .62 : .52; phare.penumbra = phareNeige ? 1 : .7; phare.decay = phareNeige ? 2.4 : 1.1; }
  // Remplace la lumière de fond de l'ambiance (à moitié seulement sous la neige, qui a ses propres teintes)
  const teinteN = new THREE.Color(); let voute = null;
  function neutraliser() {
    const n = amb.neutre; if (!n || !TH0 || !scene.fog) return; const k = typeof Saison !== 'undefined' && Saison.actuelle === 'hiver' ? .5 : 1, vers = (c, de, a) => c.set(de).lerp(teinteN.set(a), k);
    vers(scene.fog.color, TH0.fog[0], n.brume).convertSRGBToLinear(); vers(hemi.color, TH0.hemi[0], n.hemi[0]); vers(soleil.color, TH0.sun[0], n.soleil);
    voute = voute || scene.children.find(o => o.renderOrder === -10 && o.material && o.material.uniforms); if (voute) ['a', 'b', 'c'].forEach((q, i) => vers(voute.material.uniforms[q].value, TH0.sky[i], n.cieux[i]).convertSRGBToLinear());
  }
  // Avance la zone vers ce que la caméra regarde, puis la cale sur la grille de la carte : les bords d'ombre ne grouillent pas
  function placerOmbres(cam) {
    if (!soleil || niveau < 2) return; const t = soleil.target.position, D = S1.copy(soleil.position).sub(t); cam.getWorldDirection(S2); S2.y = 0; if (S2.lengthSq() > .05) t.addScaledVector(S2.normalize(), PORTEE * .38);
    const n = S2.copy(D).normalize(), x = S3.set(0, 1, 0).cross(n).normalize(), y = S4.copy(n).cross(x), g = 2 * PORTEE / soleil.shadow.mapSize.x, a = t.dot(x), b = t.dot(y);
    t.addScaledVector(x, Math.round(a / g) * g - a).addScaledVector(y, Math.round(b / g) * g - b); soleil.position.copy(t).add(D);
  }
  function lumiereAir(cam) {
    const m = soleil && soleil.castShadow && soleil.shadow.map; if (!m) return false;
    reglerProf(uAir, cam); uAir.tO.value = m.texture; uAir.mO.value.copy(soleil.shadow.matrix); uAir.mC.value.copy(cam.matrixWorld); uAir.dirS.value.copy(soleil.position).sub(S1.copy(soleil.target.position)).normalize();
    dessiner(matAir, rtAir, rect); adoucir(rtAir, rtAir2, rect); return true;
  }

  /* ---------- halo ---------- */
  const uTri = { t: { value: null }, px: { value: V2() }, seuil: { value: 1 }, ec: { value: 1 } }; // ec : part utile de l'image source (résolution variable)
  const REDUIRE = f => `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float seuil;${SAIN}
    vec3 lit(float x,float y){return min(juste(texture2D(t,q+vec2(x,y)*px).rgb),vec3(24.));}
    vec4 poids(vec3 c){${f ? 'float m=max(c.r,max(c.g,c.b));c*=smoothstep(seuil*.75,seuil*1.35,m)*max(0.,m-seuil*.7)/max(m,.001);return vec4(c,1.)/(1.+m*.6);' : 'return vec4(c,1.);'}}
    void main(){vec4 s=poids(lit(0.,0.))*.5+(poids(lit(-1.,-1.))+poids(lit(1.,-1.))+poids(lit(-1.,1.))+poids(lit(1.,1.)))*.5
        +(poids(lit(-2.,0.))+poids(lit(2.,0.))+poids(lit(0.,-2.))+poids(lit(0.,2.)))*.25+(poids(lit(-2.,-2.))+poids(lit(2.,-2.))+poids(lit(-2.,2.))+poids(lit(2.,2.)))*.125;
      gl_FragColor=vec4(s.rgb/s.a,1.);}`;
  const extraire = passe(uTri, REDUIRE(true)), reduire = passe(uTri, REDUIRE(false)), uAg = { t: { value: null }, px: { value: V2() }, k: { value: 1 } };
  const agrandir = passe(uAg, `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float k;vec3 l(float x,float y){return texture2D(t,q+vec2(x,y)*px).rgb;}
    void main(){vec3 c=l(0.,0.)*4.+(l(-1.,0.)+l(1.,0.)+l(0.,-1.)+l(0.,1.))*2.+l(-1.,-1.)+l(1.,-1.)+l(-1.,1.)+l(1.,1.);gl_FragColor=vec4(c*k/16.,1.);}`, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  // Version légère (qualités 1 et 2) : on part directement au quart ; 4 lectures bien placées couvrent les 16 points
  const LEGER = f => `varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float seuil,ec;${SAIN}
    vec4 lit(float x,float y){vec3 c=min(juste(texture2D(t,min(q*ec+vec2(x,y)*px,vec2(ec)-px*.5)).rgb),vec3(24.));${f ? 'float m=max(c.r,max(c.g,c.b));c*=smoothstep(seuil*.75,seuil*1.35,m)*max(0.,m-seuil*.7)/max(m,.001);return vec4(c,1.)/(1.+m*.6);' : 'return vec4(c,1.);'}}
    void main(){vec4 s=lit(-1.,-1.)+lit(1.,-1.)+lit(-1.,1.)+lit(1.,1.);gl_FragColor=vec4(s.rgb/s.a,1.);}`;
  const extraireL = passe(uTri, LEGER(true)), reduireL = passe(uTri, LEGER(false));
  const agrandirL = passe(uAg, 'varying vec2 q;uniform sampler2D t;uniform vec2 px;uniform float k;void main(){vec2 p=px*.75;gl_FragColor=vec4((texture2D(t,q+p).rgb+texture2D(t,q-p).rgb+texture2D(t,q+vec2(p.x,-p.y)).rgb+texture2D(t,q+vec2(-p.x,p.y)).rgb)*k*.25,1.);}', { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  function halo() {
    const fort = niveau > 2, E = fort ? extraire : extraireL, D = fort ? reduire : reduireL, A = fort ? agrandir : agrandirL;
    let e = rtS; for (let i = 0; i < H.length; i++) { const h = H[i]; uTri.t.value = e.texture; uTri.px.value.set(1 / e.width, 1 / e.height); uTri.ec.value = i ? 1 : echelle; dessiner(i ? D : E, h); e = h; }
    for (let i = H.length - 1; i > 0; i--) { uAg.t.value = H[i].texture; uAg.px.value.set(1 / H[i].width, 1 / H[i].height); uAg.k.value = amb.large; dessiner(A, H[i - 1]); }
  }

  /* ---------- exposition : moyenne de 64 points, adoucie dans le temps (un seul pixel, sans relecture) ---------- */
  const uMes = { t: { value: null }, av: { value: null }, k: { value: 1 } };
  // Un point invalide ne compte pas ; une mémoire invalide est oubliée ; sans aucun point valide, la mémoire est gardée
  const mesurer = passe(uMes, `uniform sampler2D t,av;uniform float k;${SAIN}
    void main(){float s=0.,n=0.;for(int i=0;i<8;i++)for(int j=0;j<8;j++){vec3 c=texture2D(t,(vec2(float(i),float(j))+.5)/8.).rgb;
        if(fini(c.r)&&fini(c.g)&&fini(c.b)&&max(c.r,max(c.g,c.b))<30000.){s+=log(clamp(dot(c,vec3(.25,.65,.1)),.002,4.));n+=1.;}}
      float a=texture2D(av,vec2(.5)).r;bool ok=fini(a)&&a>-6.5&&a<1.5;float v=n>0.?s/n:ok?a:-1.2;gl_FragColor=vec4(ok&&k<1.?mix(a,v,clamp(k,0.,1.)):v,0.,0.,1.);}`);

  /* ---------- passe finale ---------- */
  const uF = {
    ...uProf(), t: { value: null }, tH: { value: null }, tH2: { value: null }, tAir: { value: null }, tL: { value: null }, ta: { value: V2() }, px: { value: V2() }, ex: { value: 1 }, cle: { value: 0 }, vit: { value: 0 }, ech: { value: 1 }, capot: { value: 0 }, habit: { value: 0 }, asp: { value: 1.7 }, tps: { value: 0 }, hal: { value: .5 },
    reflet: { value: 0 }, vign: { value: .3 }, air: { value: new THREE.Vector3() }, ombre: { value: new THREE.Vector3() }, clair: { value: new THREE.Vector3() }, cs: { value: V4() },
    // sol : place du soleil dans la vue (z = 1 s'il est devant) ; hz : hauteur de l'horizon ; foc : distance de mise au point (0 = automatique), plafond ; fla : voile de couleur ; coup, elan : secousse et accélération
    sol: { value: new THREE.Vector3() }, solC: { value: new THREE.Vector3() }, hz: { value: .5 }, chaleur: { value: 0 }, sale: { value: 0 }, etoile: { value: 0 }, foc: { value: V2(0, 7) }, fla: { value: V4(0, 0, 0, 0) }, coup: { value: 0 }, elan: { value: 0 }, onde: { value: V4(.5, .5, 0, 0) }, souf: { value: V4(.5, .5, .1, 0) }, soufZ: { value: 5 }, film: { value: 0 }, vert: { value: 0 },
    // flou de mouvement vrai : de la vue vers le monde, puis vers l'écran de l'image d'avant ; autos = [x, y, z, rayon], autosD = déplacement
    mC: { value: new THREE.Matrix4() }, mP: { value: new THREE.Matrix4() }, obt: { value: 0 }, autos: { value: Array.from({ length: 6 }, () => V4(0, -999, 0, 0)) }, autosD: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
  };
  /* Calculs faits une seule fois par vue, dans les trois sommets du triangle plein écran : visibilité du soleil,
     distance de mise au point, exposition. La passe finale n'a plus qu'à les relire. */
  const SOMMET_FIN = D => `${D}
    varying vec2 q;varying float vS,vF,vE;uniform sampler2D tL;uniform vec3 sol;uniform vec2 foc;uniform float ex,cle;${SAIN}
    #ifdef PROFONDEUR
    ${PROF}
    #endif
    void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);vS=0.;vF=10.;vE=ex;
      #ifdef EXPO
      float me=texture2D(tL,vec2(.5)).r;if(fini(me))vE*=clamp(exp((cle-clamp(me,-7.,2.))*.3),.8,1.35);
      #endif
      #ifdef PROFONDEUR
      if(sol.z>.5){for(int i=0;i<16;i++){float r=sqrt((float(i)+.5)/16.)*.02,a=float(i)*2.39996;vec2 u=sol.xy+vec2(cos(a)*.6,sin(a))*r;if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)vS+=step(2300.,prof(u))/16.;}}
      #ifdef CHAMP
      vF=foc.x;if(vF<=0.){vF=0.;for(int i=0;i<5;i++)vF+=prof(vec2(.36+.07*float(i),.47))/5.;vF=min(vF,foc.y);}
      #endif
      #endif
    }`;
  const FIN = D => `${D}
    varying vec2 q;varying float vS,vF,vE;uniform sampler2D t,tH,tH2,tAir;uniform vec2 ta,px;uniform float vit,ech,capot,habit,asp,tps,hal,reflet,vign,hz,chaleur,sale,etoile,coup,elan;uniform vec3 air,ombre,clair,sol,solC;uniform vec4 cs,fla;uniform float film,vert,obt,soufZ;uniform vec4 onde,souf;uniform mat4 mC,mP;uniform vec4 autos[6];uniform vec3 autosD[6];
    #ifdef PROFONDEUR
    ${PROF}${JOINT}
    #else
    uniform vec4 rc;
    #endif
    ${BRUIT}${SAIN}
    float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    vec3 lire(vec2 s){return sain(texture2D(t,rc.xy+clamp(s,.001,.999)*rc.zw).rgb,60.);}
    // Pellicule douce : les lumières fortes perdent leur couleur peu à peu, comme sur une photo
    vec3 pellicule(vec3 c){
      c=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*c;
      c=clamp((log2(max(c,1e-6))+12.47393)/16.5,0.,1.);vec3 x=c*c,y=x*x;
      c=15.5*y*x-40.14*y*c+31.96*y-6.868*x*c+.4298*x+.1191*c-.00232;
      float l=dot(max(c,0.),vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.32));c=mix(vec3(l*pow(l+1e-4,.32)),c,1.28);
      c=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*c;
      return pow(clamp(c,0.,1.),vec3(2.2));}
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    /* Netteté et contours, dans un espace comprimé pour ne pas cerner les lumières. Sur une arête franche, on lisse le long
       de l'arête (2 lectures) ; ailleurs, on renforce l'écart aux voisins. */
    vec3 net(vec2 s){vec3 c=lire(s);
      #ifdef LISSE
      // qualités 0 et 1 : pas d'anticrénelage matériel, les arêtes sont lissées ici (4 lectures, 2 de plus sur une arête)
      {vec3 W=vec3(.3,.6,.1);vec2 h=px*.5;
        #define TON(v) dot((v)/(1.+(v)),W)
        float m=TON(c),a=TON(lire(s+vec2(-h.x,-h.y))),b=TON(lire(s+vec2(h.x,-h.y))),d=TON(lire(s+vec2(-h.x,h.y))),e=TON(lire(s+h)),lo=min(m,min(min(a,b),min(d,e))),hi=max(m,max(max(a,b),max(d,e)));
        if(hi-lo>max(.02,hi*.1)){vec2 g=vec2(-((a+b)-(d+e)),(a+d)-(b+e));g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+d+e)*.03,.004)),-6.,6.)*px;
          vec3 A=.5*(lire(s-g*.1667)+lire(s+g*.1667));float n=TON(A);c=n<lo||n>hi?c:A;}}
      #endif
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
      // onde de choc : un anneau d'air comprimé s'ouvre et courbe l'image (onde : centre, rayon, force)
      if(onde.w>0.){vec2 e=(s-onde.xy)*vec2(asp,1.);float l=length(e),k=(l-onde.z)/(.015+onde.z*.22);s-=e/max(l,1e-3)/vec2(asp,1.)*exp(-k*k)*onde.w;}
      float z=prof(s);
      // gaz chauds derrière l'échappement de la voiture suivie : seul ce qui est plus loin que le pot tremble
      if(souf.w>0.&&z>soufZ){vec2 e=(s-souf.xy)*vec2(asp,1.)/souf.z;e.y*=.8;float k=souf.w*exp(-dot(e,e)*1.6);if(k>.02){
        vec2 o=vec2(sin(e.y*9.-tps*23.+2.*sin(e.x*5.+tps*9.)),cos(e.x*8.+e.y*6.-tps*19.))*.0032*k;float v=prof(s+o);if(v>soufZ){s+=o;z=v;}}}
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
      {vec2 d=s-vec2(.5,.55);float ld=length(d);vec2 ve=d*elan*.05*smoothstep(4.,12.,z)*smoothstep(.02,.2,ld);
        #ifdef FIN3
        // trajet du point pendant la pose : la caméra a bougé, et chaque voiture a son propre mouvement
        if(obt>0.&&z<900.){vec4 w=mC*vec4(lieu(s),1.);vec3 dep=vec3(0.);for(int i=0;i<6;i++){vec3 e=w.xyz-autos[i].xyz;e.y*=1.4;if(dot(e,e)<autos[i].w)dep=autosD[i];}
          vec4 a=mP*vec4(w.xyz-dep,1.);if(a.w>.1){vec2 m=(s-(a.xy/a.w*.5+.5))*obt;float l=length(m*vec2(asp,1.));ve+=m*min(1.,.055/max(l,1e-5));}}
        #else
        ve+=d*min(vit*.75/z,.085)*smoothstep(.02,.2,ld);
        #endif
        ve*=1.-fixe(s,z);float lv=length(ve);
        if(lv>.0005){vec3 m=c*.3,w=vec3(.3);for(int i=0;i<FLOU;i++){float k=(float(i)+grain)/float(FLOU);vec2 u=s-ve*(k-.45);
            #ifdef FIN3
            float g=1.-fixe(u,prof(u));
            #else
            float g=1.-fixe(u,5.);
            #endif
            // chaque couleur s'étire un peu autrement : légère aberration sur les bords
            vec3 h=g*mix(vec3(1.1,1.,.9),vec3(.9,1.,1.1),k);m+=lire(u)*h;w+=h;}
          c=mix(c,m/w,smoothstep(.0005,.003,lv));}
        // filets d'air : de fins traits qui fuient du centre, seulement près des bords
        float v=max(0.,vit-.3)*1.1+elan;if(v>.01&&ld>.26){float a=atan(d.y,d.x*asp)*31.831,i=floor(a),n=hash(vec2(i,3.)),f=fract(ld*1.3-tps*(2.2+2.*n)+n*17.);
          float l=smoothstep(.5,.0,abs(fract(a)-.5)*(1.2+n))*step(.72,hash(vec2(i,floor(ld*1.3-tps*(2.2+2.*n)+n*17.))))*smoothstep(0.,.12,f)*smoothstep(.5,.15,f)*smoothstep(.26,.62,ld)*(1.-fixe(s,z));c+=l*v*(.02+.14*dot(c,vec3(.3)));}}
      #endif
      #ifdef PROFONDEUR
      // la nuit, l'œil s'habitue à l'habitacle : on relève ses creux, sans toucher aux cadrans ni à la route
      if(habit>0.){float m=max(c.r,max(c.g,c.b));c+=(c*habit*(1.-smoothstep(.02,.3,m))+vec3(.0016,.0019,.0024)*habit)*(1.-smoothstep(2.2,3.2,z));}
      #endif
      if(coup>.02){vec2 o=dc*coup*.012;c=vec3(lire(s+o).r,c.g,lire(s-o).b);}
      #ifdef CHAMP
      {float f=vF,net=max(2.7,f*.33);
        #define CERCLE(z) (clamp((abs((z)-f)-net)/(z)*1.25,0.,1.)*.0105)
        float k=CERCLE(z);vec3 m=c;float w=1.;
        for(int i=0;i<30;i++){float r=sqrt((float(i)+.5)/30.),a=float(i)*2.39996+grain*.7;vec2 u=s+vec2(cos(a)/asp,sin(a))*r*.0105;float v=prof(u),n=CERCLE(v);if(v>z)n=min(n,k);float g=smoothstep(r*.0105-.0012,r*.0105+.0012,n);vec3 e=min(lire(u),vec3(12.));m+=e*g;w+=g;}
        c=m/w;}
      #endif
      vec2 uv=rc.xy+q*rc.zw;
      #ifdef LISSE
      uv/=ech;
      #endif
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
      if(!fini(c.r+c.g+c.b))c=lire(q); // un effet a déraillé : l'image nue plutôt que du noir
      c=max(c*vE*(1.-r2*(vign+coup*.9)),0.);c=.18*pow(c/.18+1e-5,vec3(cs.x));
      float m=max(c.r,max(c.g,c.b))+1e-5;vec3 vive=c/m*aces(vec3(m)).r,doux=film>0.?pellicule(c):vec3(0.);doux=mix(doux,c/m*max(doux.r,max(doux.g,doux.b)),.85*(1.-smoothstep(1.8,7.,m))); /* la teinte d'origine est gardée : l'orange ne vire pas au saumon */ c=mix(mix(aces(c),vive,cs.w*(1.-smoothstep(1.5,7.,m))),doux,film);
      float l=dot(c,vec3(.2126,.7152,.0722));c*=mix(ombre,clair,smoothstep(0.,.55,l));{float v=max(0.,c.g-max(c.r,c.b))*vert;c.r+=v*.55;c.g-=v*.3;} // herbe et feuillage : vert plus terreux
      {float ch=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,cs.y*(1.-.16*film*smoothstep(.35,.95,ch)))+cs.z;} // les couleurs criardes se calment, les autres restent
      c=pow(clamp(c,0.,1.),vec3(1./2.2));c=mix(c,fla.rgb,fla.a);
      #ifdef GRAIN
      c+=(hash(gl_FragCoord.xy+fract(tps*7.)*61.)-.5)*mix(.026,.01,sqrt(clamp(l,0.,1.)));
      #else
      c+=(grain-.5)/255.;
      #endif
      gl_FragColor=vec4(sain(c,1.),1.);}`;
  const finales = {}; // une version par combinaison d'effets
  function finale(d) {
    const k = JSON.stringify(d); if (finales[k]) return finales[k];
    const D = Object.entries(d).filter(e => e[1]).map(([n, v]) => `#define ${n} ${v}\n`).join(''); return finales[k] = passe(uF, FIN(D), { vertexShader: SOMMET_FIN(D) });
  }

  /* ---------- cibles ---------- */
  let niveau = 1, W = 16, Ht = 16, rtS = null, rtAO = null, rtAO2 = null, rtAir = null, rtAir2 = null, H = [], L = null, neuf = true, avant = 0, prete = '';
  let amb = AMBIANCES.stade, TH0 = null, mode = 'suivre', vitesse = 0, coup = 0, elan = 0, champ = 0; const rect = V4(), ao = { 3: matAO(14, true), 2: matAO(7) }, taille = V2(), P3 = new THREE.Vector3();
  const ondeF = { p: new THREE.Vector3(), t: 0, d: 0, f: 0, r: 1 }, soufF = { p: new THREE.Vector3(), f: 0 }; // onde de choc et gaz chauds, en mètres dans la scène
  const voileF = { a: 0, b: 0, t: 0, d: 0, carre: false }; // voile de couleur : opacité de a vers b en d secondes
  function format(n) { const P = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, stencilBuffer: true /* force un tampon de profondeur 24 bits */ };
    if (n < 2 && compact()) P.internalFormat = 'R11F_G11F_B10F'; /* 4 octets par point au lieu de 8 */ return P; }
  function principale(n, w, h) { const P = format(n), t = webgl2 && n > 1 ? new THREE.WebGLMultisampleRenderTarget(w, h, P) : new THREE.WebGLRenderTarget(w, h, P); if (P.internalFormat) t.texture.internalFormat = P.internalFormat; return t; }
  function creer() {
    Rendu.ecran.eNF.value.z = 0; Rendu.ecran.eC.value = Rendu.ecran.eZ.value = null;
    for (const r of [rtS, rtAO, rtAO2, rtAir, rtAir2, ...H, ...(L || [])]) if (r) r.dispose();
    const P = format(niveau); rtS = principale(niveau, W, Ht);
    rtAO = rtAO2 = rtAir = rtAir2 = L = null; const fin = niveau > 1 && profondeurOK;
    if (fin) { const z = new THREE.DepthTexture(W, Ht, THREE.UnsignedInt248Type); z.format = THREE.DepthStencilFormat; z.minFilter = z.magFilter = THREE.NearestFilter; rtS.depthTexture = z; rtAO = cible(THREE.NearestFilter); rtAO2 = cible(THREE.NearestFilter); }
    if (fin && niveau > 2) { rtAir = cible(THREE.NearestFilter); rtAir2 = cible(THREE.NearestFilter); L = [cible(THREE.NearestFilter), cible(THREE.NearestFilter)]; L.forEach(r => r.setSize(1, 1)); }
    H = Array.from({ length: [0, 4, 5, 7][niveau] }, () => { const h = cible(); if (P.internalFormat) h.texture.internalFormat = P.internalFormat; return h; }); neuf = true; prete = ''; tailles();
  }
  // Le format compact est-il dessinable ici ? (essai réel : certains téléphones l'annoncent à tort)
  let compactOK = null;
  // three.js remplace d'office RGB par RGBA pour les cibles flottantes : on rétablit RGB pour ce format-là, sinon WebGL refuse la cible
  const corriger = () => { const envoi = R.state.texImage2D; R.state.texImage2D = (...a) => { if (a[2] === 0x8C3A && a.length === 9) a[6] = 0x1907; envoi.apply(R.state, a); }; }; corriger();
  function compact() {
    if (compactOK !== null) return compactOK; if (!webgl2 || !ext('EXT_color_buffer_float')) return compactOK = false; const g = R.getContext(), t = g.createTexture(), f = g.createFramebuffer();
    R.state.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.R11F_G11F_B10F, 4, 4, 0, g.RGB, g.HALF_FLOAT, null); R.state.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    compactOK = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; R.state.bindFramebuffer(g.FRAMEBUFFER, null); R.state.bindTexture(g.TEXTURE_2D, null); g.deleteFramebuffer(f); g.deleteTexture(t); return compactOK;
  }
  // Résolution interne variable (qualités 0 et 1) : la scène n'occupe que le coin bas gauche de sa cible, rien n'est recréé.
  let echelle = 1; const jeter = quoi => { if (!webgl2 || niveau > 1) return; const g = R.getContext(); R.setRenderTarget(rtS); g.invalidateFramebuffer(g.FRAMEBUFFER, quoi ? [g.DEPTH_STENCIL_ATTACHMENT] : [g.COLOR_ATTACHMENT0, g.DEPTH_STENCIL_ATTACHMENT]); }; // rien à relire ni à garder : précieux sur les puces à tuiles
  function tailles() {
    rtS.setSize(W, Ht); const d = (r, k) => r && r.setSize(Math.max(1, Math.ceil(W / k)), Math.max(1, Math.ceil(Ht / k))), a = niveau > 2 ? 2 : 3;
    d(rtAO, a); d(rtAO2, a); d(rtAir, 4); d(rtAir2, 4); H.forEach((h, i) => d(h, 2 ** (i + (niveau > 2 ? 1 : 2))));
  }
  // Deux versions seulement de la passe finale par ambiance : en course, et avec profondeur de champ
  const version = (c, niveau, fin, air) => { return finale({ PROFONDEUR: fin ? 1 : 0, FIN3: niveau > 2 ? 1 : 0, AIR: air ? 1 : 0, NETTETE: niveau > 1 ? 1 : 0, ...(niveau < 2 && { LISSE: 1 }), FLOU: fin && !c ? (niveau > 2 ? 10 : 6) : 0, CHAMP: fin && niveau > 2 && c ? 1 : 0, REFLET: niveau > 2 && !c ? 1 : 0, EXPO: L ? 1 : 0, GRAIN: niveau > 2 ? 1 : 0, PLUIE: niveau > 2 && amb.pluie && !c ? 1 : 0 }); };
  const mats = [null, null];
  // Compile tout au chargement plutôt qu'à la première pointe de vitesse
  function preparer() { const k = niveau + ' ' + amb.pluie; if (prete === k) return; prete = k; uF.rc.value.set(0, 0, 1, 1);
    // textures de l'image précédente retirées : en qualité 0 (pas de halo) on dessine dans rtS, que la passe finale lirait en même temps ; render() les remet toutes
    for (const n of ['t', 'tH', 'tH2', 'tAir', 'tL', 'tZ']) uF[n].value = null;
    for (const c of [0, 1]) dessiner(mats[c] = version(c, niveau, !!rtAO, !!rtAir), H[H.length - 1] || rtS); }
  // Place du soleil et de l'horizon dans la vue de la caméra
  function astre(cam) {
    const u = uF.sol.value, d = TH0 && TH0.dir; cam.getWorldDirection(P3); const x = P3.x, z = P3.z, l = Math.hypot(x, z) || 1; P3.set(cam.position.x + x / l * 900, cam.position.y, cam.position.z + z / l * 900).project(cam); uF.hz.value = Number.isFinite(P3.y) ? P3.y * .5 + .5 : .5;
    if (!d || !amb.soleil[1]) { u.set(0, 0, 0); return; } P3.set(d[0], d[1], d[2]).normalize().multiplyScalar(1000).add(cam.position).project(cam); u.set(P3.x * .5 + .5, P3.y * .5 + .5, P3.z < 1 ? 1 : 0); if (!Number.isFinite(u.x + u.y)) u.set(0, 0, 0);
  }

  // Onde de choc et gaz chauds : du monde à l'écran de cette vue
  function deformer(cam, seule) {
    const o = uF.onde.value, h = uF.souf.value; o.w = h.w = 0; if (!seule || calme() || mode === 'capot' || mode === 'libre' || mode === 'vitrine') return;
    const taille = m => m * cam.projectionMatrix.elements[5] * .5, place = p => { P3.copy(p).applyMatrix4(cam.matrixWorldInverse); const z = -P3.z; P3.applyMatrix4(cam.projectionMatrix); return Number.isFinite(P3.x + P3.y) && Math.abs(P3.x) < 1.6 && Math.abs(P3.y) < 1.6 ? z : 0; };
    if (ondeF.d) { const u = ondeF.t / ondeF.d, z = place(ondeF.p); if (z > 1) { const r = 1 - (1 - u) * (1 - u); o.set(P3.x * .5 + .5, P3.y * .5 + .5, taille(ondeF.r * r / z), .034 * ondeF.f * (1 - u) * (1 - u) * Math.min(1, u * 12)); } }
    if (soufF.f > 0) { const z = place(soufF.p); if (z > 1) { h.set(P3.x * .5 + .5, P3.y * .5 + .5, taille(.75 / z), soufF.f); uF.soufZ.value = z - .1; } }
  }

  /* ---------- mémoire de l'image précédente ---------- */
  const memo = { VP: new THREE.Matrix4(), ok: false, pos: new THREE.Vector3(), dt: 1 / 60, autos: [] }, VP = new THREE.Matrix4();
  let corps = null, chercher = 0;
  // Voitures dessinées à cette image (matrices posées par world.flush) et leur déplacement depuis la précédente
  function suivreAutos(cam) {
    if (!corps || --chercher < 0) { chercher = 120; corps = []; scene.children.forEach(g => { if (!g.isGroup) return; const m = g.children.find(c => c.isInstancedMesh && c.geometry.attributes.iSty && c.geometry.attributes.iSty.data.meshPerAttribute === 1); if (m) corps.push(m); }); }
    const L = []; for (const m of corps) { if (!m.visible || !m.parent.visible) continue; const a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { const o = i * 16 + 12; L.push([a[o], a[o + 1] + .6, a[o + 2]]); } }
    L.forEach(p => { p.d = Math.hypot(p[0] - cam.position.x, p[1] - cam.position.y, p[2] - cam.position.z); }); L.sort((a, b) => a.d - b.d); L.length = Math.min(L.length, 6);
    for (let i = 0; i < 6; i++) { const p = L[i], u = uF.autos.value[i], d = uF.autosD.value[i]; if (!p) { u.set(0, -999, 0, 0); continue; } let o = null, best = 20; for (const q of memo.autos) { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (e < best) { best = e; o = q; } } u.set(p[0], p[1], p[2], 6.8); if (o) d.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]); else d.set(0, 0, 0); }
    memo.autos = L;
  }

  /* ---------- sonde : le vrai décor vu depuis la voiture, pour les reflets des carrosseries (qualité 3) ----------
     Une face du cube toutes les 12 images, seulement si on a avancé de 55 m ; puis préfiltrage et fondu d'une seconde.
     Au premier passage, les carrosseries reflètent l'image d'ambiance ; après un saut de caméra, elles gardent l'ancien décor. Dans les deux cas,
     les faces sont prises une image sur deux, puis fondues : jamais six d'un coup en course. Au garage et dans les outils photo, tout est pris tout de suite. */
  const sonde = { cam: null, rt: null, pm: null, vieux: null, neuf: null, mix: null, face: -1, pos: new THREE.Vector3(1e9, 0, 0), pause: 0, k: 1, ici: new THREE.Vector3(1e9, 0, 0), vite: false };
  const melange = passe({ a: { value: null }, b: { value: null }, k: { value: 1 } }, `varying vec2 q;uniform sampler2D a,b;uniform float k;${SAIN}
    vec3 d(vec4 v){return juste(v.rgb*exp2(v.a*255.-128.));}
    void main(){vec3 c=mix(d(texture2D(a,q)),d(texture2D(b,q)),k);float m=max(max(c.r,c.g),c.b),f=clamp(ceil(log2(max(m,1e-6)))+128.,0.,255.);gl_FragColor=vec4(c/exp2(f-128.),f/255.);}`);
  function habillerAutos(t) { scene.children.forEach(g => { if (g.isGroup) g.children.forEach(m => { if (m.geometry && m.geometry.attributes.iSty && m.material.isMeshStandardMaterial && m.material.envMap !== t) { m.material.envMap = t; m.material.needsUpdate = true; } }); }); }
  function photographier(faces) {
    const S = sonde, caches = [], poids = o => { const g = o.geometry; return g ? (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1) : 0; }, cacher = o => { if (o.visible) { o.visible = false; caches.push(o); } };
    for (const o of scene.children) {
      if (o.isLight || o.renderOrder === -10 || !o.visible) continue; if (!o.isGroup || !o.children.some(c => c.userData.part)) { cacher(o); continue; }
      for (const c of o.children) if (c.isReflector || c.userData.reflet === false || c.userData.part === 'gens' || (!c.castShadow && poids(c) > 60000)) cacher(c);
    }
    const auto = R.shadowMap.autoUpdate, ac = R.autoClear; R.shadowMap.autoUpdate = false; R.autoClear = true; S.cam.position.copy(S.pos); S.cam.updateMatrixWorld(true);
    const plus = env.plus && env.plus(); if (plus) plus.sonde(S.pos); for (const f of faces) { R.setRenderTarget(S.rt, f); GA.image(true); try { R.render(scene, S.cam.children[f]); } finally { GA.image(false); } } if (plus) plus.rendre();
    R.shadowMap.autoUpdate = auto; R.autoClear = ac; for (const o of caches) o.visible = true;
  }
  function filtrer() { const S = sonde; if (S.vieux !== S.neuf) S.vieux.dispose(); S.vieux = S.neuf; S.neuf = S.pm.fromCubemap(S.rt.texture); S.k = 0; }
  // Repart de l'image d'ambiance du circuit (même format que la sonde filtrée)
  function amorcer() {
    const S = sonde, t = scene.environment; if (S.vieux && S.vieux !== S.neuf) S.vieux.dispose(); if (S.neuf) S.neuf.dispose(); S.vieux = S.neuf = { texture: t, dispose() {} }; S.k = 1;
    if (!S.mix) { S.mix = new THREE.WebGLRenderTarget(t.image.width, t.image.height, { minFilter: t.minFilter, magFilter: t.magFilter, format: t.format, type: t.type, encoding: t.encoding, generateMipmaps: false, depthBuffer: false, stencilBuffer: false }); S.mix.texture.mapping = t.mapping; } fondre(); habillerAutos(S.mix.texture);
  }
  function fondre() { const S = sonde; melange.uniforms.a.value = S.vieux.texture; melange.uniforms.b.value = S.neuf.texture; melange.uniforms.k.value = S.k; dessiner(melange, S.mix); }
  function actualiserSonde(dt, cam) {
    const S = sonde; if (niveau < 3 || !hdr || !cam || mode === 'circuit' || !soleil || !soleil.shadow.map || !scene.environment) { if (S.mix && niveau < 3) habillerAutos(null); return; }
    const a = memo.autos[0], d = a && a.d < 30 ? S1.set(a[0], a[1] + .5, a[2]) : S1.copy(cam.position); let loin = d.distanceTo(S.pos);
    if (!S.cam) { S.rt = new THREE.WebGLCubeRenderTarget(128, { format: THREE.RGBAFormat, type: THREE.HalfFloatType }); S.cam = new THREE.CubeCamera(.6, 3500, S.rt); S.pm = S.pm || new THREE.PMREMGenerator(R); }
    const direct = mode === 'vitrine' || typeof Race === 'undefined', saut = d.distanceTo(S.ici) > 60; // sans le jeu (outils photo) : direct aussi
    S.ici.copy(d);
    if (S.neuve) { S.neuve = false; S.face = -1; loin = 1e9; amorcer(); }
    if (direct && loin > 150) { S.face = -1; S.pos.copy(d); photographier([0, 1, 2, 3, 4, 5]); filtrer(); S.k = 1; fondre(); return; }
    if (loin > 150) S.vite = true; // en retard sur la voiture : on presse le pas, sans recommencer une prise en cours
    if (saut && loin > 55 || S.face < 0 && S.k >= 1 && loin > 55) { S.face = 0; S.pos.copy(d); S.pause = 0; }
    if (S.k < 1) { S.k = Math.min(1, S.k + dt * (S.vite ? 2 : 1)); fondre(); }
    if (S.face >= 0 && --S.pause < 0) { if (S.face < 6) { S.pause = S.vite ? 1 : 11; photographier([S.face++]); } else if (S.k >= 1) { S.face = -1; S.vite = false; filtrer(); } } // jamais filtré pendant un fondu : le reflet sauterait
    if (!chercher) habillerAutos(S.mix.texture);
  }

  /* Caméra indéfinie (position, orientation ou champ NaN) : rien ne serait dessiné, l'écran resterait noir. On garde la dernière vue valable. */
  const sures = new WeakMap(), somme = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
  function assurer(cam) {
    const p = cam.position, q = cam.quaternion, bon = Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w + somme(cam.projectionMatrix.elements)); let m = sures.get(cam);
    if (bon) { if (!m) sures.set(cam, m = { p: p.clone(), q: q.clone(), P: cam.projectionMatrix.clone() }); else { m.p.copy(p); m.q.copy(q); m.P.copy(cam.projectionMatrix); } }
    else { if (m) { p.copy(m.p); q.copy(m.q); cam.projectionMatrix.copy(m.P); } else { p.set(0, 60, 0); q.set(-.7071, 0, 0, .7071); cam.fov = 60; cam.clearViewOffset(); cam.updateProjectionMatrix(); } cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true); }
  }
  const nombre = (v, d) => Number.isFinite(v) ? v : d; // une force ou une durée indéfinie resterait dans l'image pour toujours

  let repete = false; const GA = Appareil.garder(R); // une matière pas encore prête ne fige pas l'image : voir decor/tri.js
  const api = {
    ambiance: () => amb, // réglages en cours, modifiables pour les essais
    render() {
      const vues = env.views(), auto = R.autoClear, fin = !!rtAO, maintenant = performance.now(), dt = Math.min(.2, (maintenant - avant) / 1000); avant = maintenant; let air = false; preparer(); regler(); const seule = vues.length === 1 && vues[0].cam; for (const v of vues) assurer(v.cam);
      memo.dt += (Math.max(.004, Math.min(.05, dt)) - memo.dt) * .15; if (!seule || neuf || memo.pos.distanceToSquared(seule.position) > 100) memo.ok = false;
      actualiserSonde(dt, seule);
      for (const v of vues) {
        rectGL(v, rect); if (niveau < 2) rect.multiplyScalar(echelle); cadrer(rtS, rect); if (v === vues[0]) jeter(0); if (fin) v.cam.layers.enable(COUCHE); else v.cam.layers.disable(COUCHE); voile.visible = fin;
        R.setRenderTarget(rtS); R.autoClear = true; v.setup(); placerOmbres(v.cam); if (phare) phare.intensity *= (amb.phares || 1) * (phareNeige ? .42 : 1); GA.image(true); try { R.render(scene, v.cam); } finally { GA.image(false); Rendu.ecran.eD.cam = Rendu.ecran.eD.z = null; } if (rtAir) air = lumiereAir(v.cam);
      }
      voile.visible = false; if (niveau > 2) { Rendu.ecran.eC.value = rtS.texture; Rendu.ecran.eZ.value = rtS.depthTexture; } jeter(1); if (H.length) halo();
      if (L) { uMes.t.value = rtS.texture; uMes.av.value = L[0].texture; uMes.k.value = neuf ? 1 : 1 - Math.exp(-dt * 1.3); dessiner(mesurer, L[1]); L.reverse(); uF.tL.value = L[0].texture; neuf = false; }
      uF.t.value = rtS.texture; uF.tH.value = H.length ? H[0].texture : null; uF.tH2.value = H.length ? H[Math.min(3, H.length - 1)].texture : null; uF.tAir.value = rtAir && rtAir.texture; if (rtAir) uF.ta.value.set(rtAir.width, rtAir.height); uF.tps.value = maintenant / 1000 % 500;
      if (!air) uF.air.value.set(0, 0, 0);
      // effets passagers
      coup *= Math.exp(-dt * 6.5); elan *= Math.exp(-dt * 2.1); uF.coup.value = coup < .003 ? 0 : coup; uF.elan.value = elan < .01 ? 0 : elan * .5; if (ondeF.d && (ondeF.t += dt) >= ondeF.d) ondeF.d = 0;
      const f = voileF; if (f.d) { f.t = Math.min(f.d, f.t + dt); const u = 1 - f.t / f.d; uF.fla.value.w = f.b + (f.a - f.b) * (f.carre ? u * u : u); if (f.t >= f.d) f.d = 0; }
      if (seule && fin) { // le flou de mouvement garde la même durée de pose quelle que soit la cadence
        VP.multiplyMatrices(seule.projectionMatrix, seule.matrixWorldInverse); if (niveau > 2) { suivreAutos(seule); uF.mC.value.copy(seule.matrixWorld); uF.mP.value.copy(memo.VP); } uF.obt.value = memo.ok && !calme() && mode !== 'libre' ? .0105 / memo.dt : 0; memo.VP.copy(VP); Rendu.ecran.eVP.value.copy(VP); Rendu.ecran.eNF.value.set(seule.near, seule.far, niveau > 2 ? 1 : 0); memo.pos.copy(seule.position); memo.ok = true;
      } else { uF.obt.value = 0; Rendu.ecran.eNF.value.z = 0; }
      const mat = mats[champ], s = R.getSize(taille), w = s.x, h = s.y; R.setScissorTest(true); R.setRenderTarget(null);
      for (const v of vues) {
        rectGL(v, rect); R.setViewport(rect.x * w, rect.y * h, rect.z * w, rect.w * h); R.setScissor(rect.x * w, rect.y * h, rect.z * w, rect.w * h);
        if (fin) reglerProf(uF, v.cam); else uF.rc.value.copy(rect).multiplyScalar(echelle); uF.ech.value = echelle; astre(v.cam); if (fin) deformer(v.cam, seule); uF.px.value.set(1 / (W * echelle * rect.z), 1 / (Ht * echelle * rect.w)); uF.asp.value = W * rect.z / (Ht * rect.w); dessiner(mat, null);
      }
      R.setScissorTest(false); R.setViewport(0, 0, w, h); R.autoClear = auto;
    },
    // À blanc, pendant le chargement : toutes les passes finales, et le reflet de la voiture en qualité maximum (voir Appareil.prechauffer)
    repeter() { api.render(); if (niveau > 2 && hdr && H.length) { if (!sonde.pm) sonde.pm = new THREE.PMREMGenerator(R); if (!repete) { repete = true; sonde.pm.compileCubemapShader(); } if (scene.environment) { amorcer(); habillerAutos(null); } } neuf = true; memo.ok = false; sonde.neuve = true; },
    setSize(w, h, ratio) { W = Math.max(1, Math.floor(w * ratio)); Ht = Math.max(1, Math.floor(h * ratio)); if (rtS) tailles(); else creer(); },
    quality(level) { if (level === niveau && rtS) return; niveau = Math.max(0, Math.min(3, level)); if (niveau > 1) echelle = 1; creer(); },
    // Part de la résolution réellement dessinée, 0,5 à 1 (qualités 0 et 1 seulement) ; ne recrée rien
    echelle(e) { if (e === undefined) return echelle; echelle = niveau > 1 ? 1 : Math.max(.5, Math.min(1, W ? Math.round(W * e / 4) * 4 / W : e)); return echelle; },
    // Matières des passes d'une autre qualité, à compiler d'avance
    passes(n) { const fin = n > 1 && profondeurOK, air = fin && n > 2; for (const k of ['t', 'tH', 'tH2', 'tAir', 'tL', 'tZ']) uF[k].value = null; /* render() les remet à chaque image */ return [version(0, n, fin, air), version(1, n, fin, air), ...(n > 2 ? [extraire, reduire, agrandir] : [extraireL, reduireL, agrandirL]), ...(fin ? [ao[n], flouZ] : []), ...(air ? [matAir] : [])].map(m => new THREE.Mesh(tri, m)); },
    essai(n) { return principale(n, 16, 16); }, // cible minuscule au format d'une autre qualité
    oublier() { corriger(); compactOK = null; Object.assign(sonde, { cam: null, rt: null, pm: null, vieux: null, neuf: null, mix: null, neuve: true }); for (const k in finales) delete finales[k]; if (rtS) creer(); }, // après une perte du contexte WebGL
    // appelé une fois par image : TH = ambiance, speed 0..1, multi = écran partagé, cam = première caméra
    frame(TH, speed, multi, cam) {
      if (TH !== TH0) { TH0 = TH; amb = AMBIANCES[nomAmbiance(TH)]; neuf = true; sonde.neuve = true; } mode = env.mode ? env.mode() : 'suivre'; vitesse = calme() ? 0 : Math.pow(Math.max(0, nombre(speed, 0)), 1.25);
      const flou = mode === 'libre' ? (env.flou ? env.flou() : Rendu.flou) : 0; champ = mode === 'vitrine' || flou ? 1 : 0; uF.foc.value.set(typeof flou === 'number' && mode === 'libre' ? flou : 0, mode === 'vitrine' ? 7 : 80);
      const V = (u, a) => u.value.set(a[0], a[1], a[2]), q = niveau > 2; uF.ex.value = nombre(TH.expo, 1) * nombre(amb.expo, 1); uF.film.value = amb.film; uF.vert.value = amb.vert;
      { const d = TH.dir, l = Math.hypot(...d), v = amb.voile; Air.sol.set([d[0] / l, d[1] / l, d[2] / l, 1]); Air.teinte.set(v[0]); Air.nappe.set([v[1], v[2], v[3]]); } uF.vit.value = vitesse; uF.capot.value = mode === 'capot' ? 1 : 0; uF.habit.value = mode === 'capot' ? (amb.habitacle || 1) - 1 : 0; uF.cle.value = Math.log(amb.cle); uF.vign.value = amb.vign * (multi ? .6 : 1); uF.reflet.value = amb.reflet; uF.hal.value = TH.bloom[0] * amb.halo * (q ? 1 : 1.22); uTri.seuil.value = hdr ? TH.bloom[2] : Math.min(.85, TH.bloom[2]);
      V(uF.ombre, amb.ombre); V(uF.clair, amb.clair); uF.cs.value.set(amb.contraste, amb.sat, amb.noir, amb.vif); uF.air.value.set(...amb.air[0]).multiplyScalar(amb.air[1]); uF.solC.value.set(...amb.soleil[0]).multiplyScalar(amb.soleil[1]);
      uF.chaleur.value = calme() ? 0 : amb.chaleur; uF.sale.value = q ? amb.sale : 0; uF.etoile.value = amb.etoile;
      uAO.ray.value = amb.ao[1]; uAO.force.value = amb.ao[0]; V(uAO.teinte, amb.aoT);
    },
    // Éblouissement : la couleur couvre l'image puis s'efface en `duree` secondes (adouci si le système demande moins d'animations)
    flash(couleur = '#ffffff', duree = .5) { const c = new THREE.Color(couleur); uF.fla.value.set(c.r, c.g, c.b, 0); Object.assign(voileF, { a: calme() ? .3 : .85, b: 0, t: 0, d: Math.max(.05, nombre(duree, .5)), carre: true }); },
    // Fondu : vers = 1 couvre l'image, vers = 0 la découvre
    fondu(couleur = '#000000', vers = 1, duree = .5) { const c = new THREE.Color(couleur), a = uF.fla.value.w; uF.fla.value.set(c.r, c.g, c.b, vers ? a : 1); Object.assign(voileF, { a: vers ? a : 1, b: vers, t: 0, d: Math.max(.02, nombre(duree, .5)), carre: false }); },
    // Onde de choc visible dans l'air (qualités 2 et 3) : point de la scène, force 0 à 1, durée en secondes, rayon final en mètres
    onde(x, y, z, force = .5, duree = .4, rayon = 5) { if (calme() || !Number.isFinite(x + y + z) || ondeF.d && ondeF.f * (1 - ondeF.t / ondeF.d) > force) return; ondeF.p.set(x, y, z); ondeF.f = Math.min(1, nombre(force, 0)); ondeF.t = 0; ondeF.d = Math.max(.1, nombre(duree, .4)); ondeF.r = nombre(rayon, 5); },
    // Air chaud d'un échappement, redonné à chaque image ; force 0 : rien
    souffle(x, y, z, force) { soufF.p.set(x, y, z); soufF.f = Number.isFinite(x + y + z + force) ? Math.max(0, Math.min(1, force)) : 0; },
    secousse(k = 1) { if (!calme()) coup = Math.min(1.3, Math.max(coup, nombre(k, 0))); },
    elan(k = 1) { if (!calme()) elan = Math.min(1.3, Math.max(elan, nombre(k, 0))); },
  };
  return Rendu.actif = api;
};
/* Image précédente, pour les reflets sur le sol mouillé (route.js) : couleur, profondeur, matrice monde -> écran, [near, far, en service] */
Rendu.ecran = { eD: { cam: null, z: null, l: 1, h: 1 }, /* profondeur de l'image en cours, lisible par les objets transparents (caméra concernée, texture, taille) */
  eC: { value: null }, eZ: { value: null }, eVP: { value: new THREE.Matrix4() }, eNF: { value: new THREE.Vector3(.4, 4000, 0) } };
Rendu.actif = null; // rendu en service, pour les effets et les menus
Rendu.flou = 0;     // même sens que env.flou(), si env n'en fournit pas
