/* Tremplins, bosses, boue profonde et gués, pour tous les mondes.
   Forme et place viennent de sim.js : T.sauts (surface = Sim.rampe, au centimètre) et T.zones. Rien de solide n'est ajouté dans la route.
   Remplace la première version d'objets.js : le drapeau Objets.sansSauts la fait taire.
   - Dessus : une matière par genre (planches, tôle, terre), dessinée au pixel près dans le shader : flèches, bord d'envol, usure.
   - Structure : treillis et boulons (stade), rampe de camion et néons (Tokyo), rondins et bâches (forêt, col, canyon).
   - Autour : portique « SAUT », drapeaux, balises souples, feux qui explosent au passage d'une voiture, zone de réception.
   - Boue et gués : nappes au bord irrégulier, fondues dans la piste ; reflets du ciel, ornières, courant, écume. */
const Sauts = (() => {
  'use strict';
  const PI = Math.PI, { box } = Cars;
  const borne = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
  const doux = (a, b, v) => { const t = borne((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, gauss = v => Math.exp(-v * v);

  /* Réglages de chaque monde.
     genre : dessus ; bord : distance des pieds au bord de la route ; vol : début et longueur de la zone de réception après l'envol */
  const MONDES = {
    stade: { genre: 'planches', teinte: [1, 1, 1], fleche: [.92, .90, .84], bord: 1.05, vol: [42, 34], feu: 0, drapeaux: ['#e8261c', '#ffffff', '#ffc814'], panneau: '#d81f16', nuit: .3 },
    tokyo: { genre: 'tole', teinte: [1, 1, 1], fleche: [1, .06, .42], bord: 1.0, vol: [38, 30], feu: 1, drapeaux: ['#ff2d95', '#19d3ff', '#ffffff'], panneau: '#c4126a', nuit: 1.25 },
    touge: { genre: 'terre', teinte: [1.5, 1.35, 1.2], fleche: [.95, .93, .86], bord: 1.5, vol: [30, 28], feu: 1, drapeaux: ['#e8261c', '#ffffff', '#ffb21a'], panneau: '#c4281c', nuit: .8 },
    canyon: { genre: 'terre', teinte: [3.5, 1.75, 1.0], fleche: [1, .95, .86], bord: 1.6, vol: [38, 32], feu: 0, drapeaux: ['#1fa7b8', '#ffffff', '#ffc814'], panneau: '#a8261a', nuit: .3 },
    boue: { genre: 'terre', teinte: [1.75, 1.6, 1.4], fleche: [1, .96, .88], bord: 2.3, vol: [20, 24], feu: 2, drapeaux: ['#ff6a12', '#ffffff', '#ffd21a'], panneau: '#d8481a', nuit: .3 },
  };

  /* ================================ MATIÈRES ================================ */
  const gardees = {}, garder = (cle, f) => gardees[cle] || (gardees[cle] = f());
  // Relief fin à partir d'une hauteur h calculée dans le shader (repère du monde), et outils d'anticrénelage
  const OUTILS = `
    vec3 relever(vec3 p,vec3 n,float h){vec3 a=dFdx(p),b=dFdy(p),x=cross(b,n),y=cross(n,a);float d=dot(a,x);vec3 g=sign(d)*(dFdx(h)*x+dFdy(h)*y);return normalize(abs(d)*n-g+n*1e-7);}
    float trait(float x,float demi){float w=fwidth(x)*.75+1e-4;return 1.-smoothstep(demi-w,demi+w,abs(x));}
    // rayures de période 1, remplies à moitié ; grises quand elles deviennent trop fines
    float raies(float x){float w=fwidth(x);return mix(smoothstep(.25-w,.25+w,abs(fract(x)-.5)),.5,smoothstep(.35,.9,w));}
    // grandes flèches qui montrent le sens : pointe au milieu, en avant
    float fleches(float u,float v,float pas,float demi){float x=(u+abs(v)*.62)/pas,w=fwidth(x);float a=abs(fract(x)-.5);return smoothstep(.27-w,.27+w,a)*(1.-smoothstep(demi-.06,demi+.02,abs(v)));}\n`;
  // Matière standard dont le shader lit la position dans le monde et l'attribut sa. corps : code qui remplit c, ru, me, lueur, a et nW
  function matiere(cle, corps, o = {}) {
    return garder(cle, () => {
      const { traces, et, uni = {}, ...p } = o, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: .7, ...p });
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, Boue.uniformes(), traces && Traces.u, uni);
        s.vertexShader = 'attribute vec4 sa,sb;varying vec4 vS,vB;varying vec3 vMo,vNo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=sa;vB=sb;vMo=position;vNo=normal;');
        s.fragmentShader = 'varying vec4 vS,vB;varying vec3 vMo,vNo;\n' + Boue.GLSL + Boue.TERRE + OUTILS + (traces ? Traces.lire(et) + Traces.BOUE : '') + s.fragmentShader
          .replace('#include <map_fragment>', `vec3 P=vMo,N0=normalize(vNo),nW=N0,c=vec3(.5),lueur=vec3(0.);float dC=length(P-cameraPosition),ru=.8,me=0.,a=1.;\n${corps}\ndiffuseColor=vec4(c,a);`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(ru,.04,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=me;')
          .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(nW,0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=lueur;');
      };
      m.customProgramCacheKey = () => 'sauts-' + cle; return m;
    });
  }
  const v3 = a => `vec3(${a.map(v => v.toFixed(3)).join()})`;

  /* Dessus des tremplins. sa : mètre depuis le pied, écart au milieu, demi-largeur, longueur (négative : bosse, -1 au creux à -2 en haut).
     sb.x : 1 sur le dessus, 0 sur les flancs de terre */
  function dessus(th) {
    const K = MONDES[th], peinture = `float u=vS.x,v=vS.y,w=vS.z,L=vS.w,fin=L-u,av=abs(v);
      float fl=fleches(u,v,min(3.6,L*.33),min(w*.66,5.5))*smoothstep(.5,.9,u)*smoothstep(1.75,1.9,fin),nez=1.-smoothstep(1.5-fwidth(fin),1.5+fwidth(fin),fin),cote=smoothstep(w-.36,w-.34,av);
      float haz=raies((v+u)/1.5),bl=raies(u/1.6);\n`;
    if (K.genre === 'planches') return matiere('planches', peinture + `
      float pl=u/.29,id=floor(pl),f=fract(pl);vec4 g=texture2D(uBr,vec2(v*.09+id*.37,id*.173+f*.05)),g2=texture2D(uBr,vec2(v*.5+id*.7,f*.35+id*.31));
      float x2=(v+mod(id,2.)*1.2)/2.4,bx=abs(fract(x2+.5)-.5)*2.4,by=abs(abs(f-.5)-.25)*.29,lp=fwidth(pl);
      c=mix(vec3(.15,.080,.036),vec3(.40,.245,.12),g.r*.55+fract(id*.618)*.45)*(.72+.5*g2.g);ru=mix(.55,.8,g2.r);
      float use=smoothstep(.20,.46,g2.r*.55+g.a*.5+.08);
      c=mix(c,${v3(K.fleche)}*(.8+.35*g2.g),fl*use);c=mix(c,mix(vec3(.80,.78,.74),vec3(.60,.02,.012),bl),cote*use);
      c=mix(c,mix(vec3(.02),vec3(1.,.62,.02),haz),nez*mix(1.,use,.5));lueur=c*(fl*.10+nez*.22)*use;ru=mix(ru,.42,max(max(fl,nez),cote)*use);
      float jo=smoothstep(.46-lp,.485+lp*.6,abs(f-.5))*min(1.,.10/(lp+.02)),bt=(1.-smoothstep(.004,.010,bx))*.8*smoothstep(30.,12.,dC);c*=1.-.85*max(jo,bt);lueur*=1.-jo;
      float bo=(1.-smoothstep(.017,.023,length(vec2(bx-.09,by))))*smoothstep(20.,9.,dC);c=mix(c,vec3(.55,.56,.58),bo);me=bo*.9;ru=mix(ru,.3,bo);
      nW=relever(P,N0,(-jo*.012+bo*.006+g2.g*.004)*smoothstep(26.,8.,dC));`, { side: THREE.DoubleSide });
    if (K.genre === 'tole') return matiere('tole', peinture + `
      vec2 q=vec2(u,v)*6.5,k=floor(q);q=fract(q)-.5;if(mod(k.x+k.y,2.)>.5)q=q.yx;float lo=1.-smoothstep(.06,.12,abs(q.x)+max(0.,abs(q.y)-.26)*.9);lo*=smoothstep(34.,12.,dC);
      vec4 g=texture2D(uBr,P.xz*.21),g2=texture2D(uBr,P.xz*.9);float jo=trait(fract(u/2.5+.5)-.5,.006);
      c=vec3(.16,.17,.19)*(.7+.6*g.r)+lo*.05;c=mix(c,vec3(.22,.10,.05),smoothstep(.62,.8,g.a)*.5);me=.75;ru=mix(.22,.55,g2.r);c*=1.-.8*jo;
      // flèches de lumière qui montent vers le bord d'envol
      float on=.35+.65*smoothstep(.35,1.,.5+.5*sin(u*1.1-uT*5.));vec3 ne=mix(${v3(K.fleche)},vec3(.05,.75,1.),smoothstep(L*.35,L*.95,u));
      c=mix(c,ne*.4,fl*.8);lueur=ne*fl*on*1.7;c=mix(c,mix(vec3(.02),vec3(1.,.62,.02),haz),nez);lueur+=nez*haz*vec3(1.,.55,.05)*1.1;me*=1.-max(nez,fl);
      c=mix(c,vec3(.85),cote*bl*.8);nW=relever(P,N0,lo*.006*smoothstep(26.,8.,dC));`, { side: THREE.DoubleSide });
    return matiere('terre' + th, `vec2 pe;vec3 aN=abs(N0);vec2 Q=aN.y>.5?P.xz:aN.x>aN.z?vec2(P.z,P.y*1.3):vec2(P.x,P.y*1.3);
      float haut=clamp(-vS.w-1.,0.,1.),bos=step(vS.w,0.),su=vB.x;vec4 g=texture2D(uBr,P.xz*.16),g2=texture2D(uBr,P.xz*.9);
      vec3 t=terreB(Q,dC,mix(.12,.5,bos*(1.-haut)),.75,pe,ru);c=t*${v3(K.teinte)}*mix(1.,1.35,haut*bos);
      // passages de pneus tassés, dans le sens de la montée
      float st=texture2D(uBr,vec2(vS.y*1.35,vS.x*.02+.3)).g;c*=mix(1.,.72+.55*st,su);
      if(bos<.5){${peinture}
        float use=su*smoothstep(.34,.60,g2.r*.42+g.a*.34+st*.34);c=mix(c,${v3(K.fleche)}*(.72+.3*g2.g),fl*use*.92);ru=mix(ru,.8,fl*use);
        c=mix(c,${v3(K.fleche)}*mix(vec3(1.),vec3(.95,.16,.05),bl)*.8,cote*use*.9);lueur=c*fl*use*.12;}
      else{float cr=smoothstep(.80,.86,haut)*smoothstep(.30,.55,g2.r*.5+g.a*.45+.06),bb=raies(vS.y/2.4);c=mix(c*mix(.55,1.,haut),mix(vec3(.90,.87,.80),vec3(1.,.27,.02),bb),cr*.9);lueur=c*cr*.15;ru=mix(ru,.8,cr);}
      vec3 dp=aN.y>.5?vec3(pe.x,0.,pe.y):aN.x>aN.z?vec3(0.,pe.y,pe.x):vec3(pe.x,pe.y,0.);nW=normalize(N0+dp*.7);
      a=smoothstep(.0,1.,vB.y+(g2.r-.5)*.7);`, { transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  // Marquage de la zone de réception. sa : mètre, écart, demi-largeur de route, longueur
  const marquage = th => matiere('marque' + th, `float u=vS.x,v=vS.y,w=vS.z,L=vS.w,av=abs(v);vec4 g=texture2D(uBr,P.xz*.9),g2=texture2D(uBr,P.xz*.16);
      float zeb=smoothstep(w-2.,w-1.96,av)*(1.-smoothstep(w-1.0,w-.96,av))*raies((u-av)/2.);
      float dam=(1.-smoothstep(2.,2.05,u))*smoothstep(w-.9,w-.95,av);float ca=mod(floor(u)+floor(v+40.),2.);
      float fl=fleches(u-3.,v,8.,3.6)*smoothstep(3.,3.4,u)*smoothstep(0.,1.,L-u),bout=smoothstep(L-.5,L-.45,u)*smoothstep(w-.9,w-.95,av);
      float use=${MONDES[th].genre === 'terre' ? 'smoothstep(.34,.62,g.r*.5+g2.a*.55)' : 'smoothstep(.16,.42,g.r*.5+g2.a*.55)'};
      vec3 bl=vec3(.88,.87,.83),vif=${th === 'boue' ? 'vec3(1.,.30,.03)' : th === 'canyon' ? 'vec3(.05,.55,.62)' : th === 'tokyo' ? 'vec3(.03,.75,1.)' : 'vec3(.05,.62,.20)'};
      c=bl;c=mix(c,vif,max(zeb,fl));c=mix(c,mix(bl,vec3(.03),ca),dam);a=max(max(zeb,fl*.85),max(dam,bout))*use*.92;ru=.6;
      lueur=c*${(MONDES[th].nuit * .35).toFixed(3)}*max(zeb,fl);if(a<.01)discard;`, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

  /* Boue profonde. sa : mètre, écart, distance au bord (m, positive dedans), hauteur par rapport au niveau moyen ; sb : mètre du circuit */
  const matBoue = et => matiere('boue' + (et ? 'E' : ''), `${Traces.ici(et, 'vB.x')}vec4 g=texture2D(uBr,P.xz*.16),g2=texture2D(uBr,P.xz*.9),g3=texture2D(uBr,P.xz*.047),t=texture2D(uTe,P.xz*.19),t2=texture2D(uTe,P.zx*.47+.3);vec2 pe;
      float e=vS.z+(g2.r-.5)*.5+(g.r-.5)*.7,h=vS.w+(t.b-.4)*.05,V0=clamp(-(P-cameraPosition).y/dC,0.,1.);vec3 V=(P-cameraPosition)/dC;
      vec3 te=terreB(P.xz,dC,1.,.15,pe,ru);
      // pâte épaisse : brun chocolat, mottes plus claires en haut, creux presque noirs
      c=mix(vec3(.018,.0085,.0035),vec3(.098,.047,.019),smoothstep(-.08,.13,h)*.8+g.a*.2)*(.6+.4*t2.b);c=mix(te*vec3(.75,.62,.5),c,smoothstep(-.25,.15,e));
      pe=(pente2(t)*.85+pente2(t2)*.22+(g.ra-.5)*1.1)*smoothstep(70.,14.,dC)*(.4+.6*smoothstep(0.,.8,e));ru=mix(.40,.25,smoothstep(0.,.6,e))+.14*g2.b;
      vec3 pt=vec3(pe.x,0.,pe.y);if(uNeigeB<.5)ornieres(P.xz,dC,.9,g2.r,c,ru,pt);pe=pt.xz;
      // eau jaune au fond des ornières et dans les creux
      float eau=smoothstep(-.030,-.052,h+(g3.r-.5)*.05)*smoothstep(.25,.7,e)*(1.-uNeigeB*.6);
      vec2 on=(texture2D(uBr,P.xz*.33+uT*.012).ra-.5)*.05;vec3 nE=normalize(vec3(on.x,1.,on.y));c=mix(c,vec3(.085,.058,.032),eau*.85);
      nW=normalize(mix(N0+vec3(pe.x,0.,pe.y)*.8,nE,eau));
      float gr=pow(1.-V0,4.);vec3 re=reflet(reflect(V,normalize(mix(vec3(0.,1.,0.),nW,mix(.55,1.,eau)))));re=mix(re,vec3(.50,.57,.64),.5*uNeigeB);
      lueur=re*mix(vec3(.022,.016,.011)+vec3(.13,.095,.065)*gr,vec3(.045,.038,.030)+vec3(.66,.58,.48)*gr,eau)*smoothstep(-.1,.5,e);ru=mix(ru,.05,eau);
      // gel et neige sur les bourrelets
      float nei=uNeigeB*smoothstep(.02,.10,h+(g2.r-.5)*.08+(1.-smoothstep(0.,1.2,e))*.07);c=mix(c,vec3(.74,.79,.86),nei*.9);lueur*=1.-nei;ru=mix(ru,.8,nei);
      a=smoothstep(-.35,.25,e);if(a<.01)discard;`, { traces: true, et, envMapIntensity: .3, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  /* Gué. sa : mètre, écart, distance au bord de l'eau (positive dedans, négative sur la berge), remous (0..1) ; sb : tangente (x, z), profondeur, sens du courant */
  const matEau = () => matiere('eau', `vec3 V=(P-cameraPosition)/dC;vec2 T=vB.xy,F=vec2(vS.x,vS.y*vB.w);float pr=smoothstep(75.,12.,dC),t=uT;
      vec4 g=texture2D(uBr,P.xz*.16),g2=texture2D(uBr,P.xz*.9);float e=vS.z+(g.r-.5)*.8+(g2.r-.5)*.25+.05*sin(t*1.3+vS.x*1.7);
      // deux couches de vaguelettes emportées par le courant, plus des rides en travers
      vec2 A=vec2(F.x*.30,F.y*.13-t*.17),B=vec2(F.x*.85+.3,F.y*.42-t*.42);vec4 w1=texture2D(uBr,A),w2=texture2D(uBr,B),w3=texture2D(uBr,vec2(F.x*1.9,F.y*1.1-t*.85));
      vec2 s=((w1.ra-.5)*.34+(w2.ra-.5)*.26*(.4+.6*pr)+(w3.ra-.5)*.16*pr)*(.55+vS.w);s.y+=.06*sin(F.y*2.6-t*3.4+w1.r*7.)*(.3+.7*pr);
      vec2 Nl=vec2(-T.y,T.x);nW=normalize(vec3(T.x*s.x+Nl.x*s.y,1.,T.y*s.x+Nl.y*s.y));
      // fond de galets, vu à travers l'eau et déformé par elle
      vec2 pe;float rb;vec3 fo=terreB(P.xz*1.35+nW.xz*.35,dC,.35,1.,pe,rb)*1.5;float pf=smoothstep(0.,1.7,e);c=mix(fo,vec3(.030,.044,.034),.30+.50*pf);
      float fr=.03+.97*pow(1.-clamp(dot(-V,nW),0.,1.),3.6);vec3 re=reflet(reflect(V,normalize(mix(vec3(0.,1.,0.),nW,.75))));re=mix(re,vec3(.50,.60,.70),.45*uNeigeB);
      lueur=re*(fr*.95+.02);c*=1.-fr*.8;ru=.07;
      // écume : liseré du bord, remous des pierres, crêtes
      float mo=texture2D(uBr,vec2(F.x*1.3,F.y*.8-t*.5)).r*.5+w3.b*.32+w2.a*.3,ec=smoothstep(.56,.80,mo+(1.-smoothstep(.0,.30,abs(e-.08)))*.24-.17+vS.w*.40)*step(0.,e);
      ec=max(ec,smoothstep(.80,.95,w1.r*.4+w2.r*.4+w3.r*.25)*.22);c=mix(c,vec3(.62,.66,.64),ec*.75);lueur*=1.-ec*.7;ru=mix(ru,.7,ec);
      // glace au bord l'hiver
      float gl=uNeigeB*(1.-smoothstep(.45,1.15,e+(g2.a-.5)*.7));c=mix(c,vec3(.62,.72,.80)*(.75+.5*g2.r),gl);lueur*=1.-.6*gl;ru=mix(ru,.3,gl);
      float eau=smoothstep(-.03,.05,e);
      // berge mouillée : terre sombre et luisante qui sèche en s'éloignant
      if(eau<1.){vec2 q;float r2;vec3 be=terreB(P.xz,dC,1.,1.,q,r2)*mix(.62,.9,uNeigeB);vec3 nb=normalize(N0+vec3(q.x,0.,q.y)*.6);c=mix(be,c,eau);nW=normalize(mix(nb,nW,eau));ru=mix(.22,ru,eau);lueur=mix(reflet(reflect(V,nb))*(.02+.25*pow(1.-clamp(-V.y,0.,1.),5.)),lueur,eau);}
      a=mix(.82*smoothstep(-1.7,-.15,e)*(1.-uNeigeB*.45),mix(.90,1.,pf),eau);if(a<.01)discard;`, { transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

  /* Feux, gerbes d'étincelles et fumigènes : des panneaux tournés vers la caméra. Couleur de l'instance : force, genre (0, 1, 2), hasard */
  const matFeu = () => garder('feu', () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT: Decor.time, uBr: Boue.uniformes().uBr, uLoin: { value: 900 } },
    vertexShader: `varying vec2 q;varying vec3 k;varying float f;uniform float uLoin;
      void main(){q=position.xy;k=instanceColor;vec3 o=instanceMatrix[3].xyz,d=cameraPosition-o;d.y=0.;float l=length(d);d/=max(l,.01);
        float H=k.g<.5?mix(1.3,6.2,k.r):k.g<1.5?mix(1.5,6.5,k.r):mix(4.2,6.5,k.r),L=k.g<.5?mix(.7,1.5,k.r):k.g<1.5?mix(.9,2.,k.r):1.9;
        vec3 p=o+vec3(d.z,0.,-d.x)*position.x*L+vec3(0.,(position.y*.5+.5)*H,0.);f=1.-smoothstep(uLoin*.4,uLoin,l);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 q;varying vec3 k;varying float f;uniform float uT;uniform sampler2D uBr;
      void main(){float y=q.y*.5+.5,x=q.x,s=k.b*17.;vec4 r;
        if(k.g<.5){float n=texture2D(uBr,vec2(x*.10+s,y*.16-uT*.55+s)).r*.6+texture2D(uBr,vec2(x*.25+s*2.,y*.4-uT*1.1)).r*.4;x+=(n-.5)*1.1*y;
          float w=(.52*sqrt(max(0.,y*3.))*step(y,.12)+.33*step(.12,y))*0.+mix(.34,.5,smoothstep(0.,.2,y))*(1.-pow(max(y,0.),1.4)),d=1.-smoothstep(w*.35,w,abs(x));d*=smoothstep(.25,.62,n+.62*(1.-y));
          vec3 c=mix(vec3(1.,.13,.01),vec3(1.,.62,.12),smoothstep(.15,.7,d));c=mix(c,vec3(1.,.93,.6),smoothstep(.7,1.,d)*(1.-y));r=vec4(c*d*2.1,d*.8);}
        else if(k.g<1.5){vec3 c=vec3(0.);for(int i=0;i<4;i++){float z=float(i)*1.7+s,a=(q.x)/(y*.85+.10),col=floor(a*19.+z*3.),h=fract(sin(col*91.7+z*13.)*4375.5),ph=fract(uT*(.9+h*.8)+h*7.);
            float v=ph*(1.35-.4*ph)*(1.-.35*abs(a)),b=(1.-smoothstep(0.,.5,abs(fract(a*19.+z*3.)-.5)*2.2))*(1.-smoothstep(.0,.035+.05*h,abs(y-v)))*(1.-ph)*step(abs(a),.98);c+=mix(vec3(1.,.45,.10),vec3(1.,.9,.7),h)*b;}
          float base=exp(-dot(vec2(q.x*3.,y*7.),vec2(q.x*3.,y*7.)));r=vec4(c*3.2+vec3(1.,.6,.25)*base*1.6,0.);}
        else{float n=texture2D(uBr,vec2(x*.09+s,y*.13-uT*.10+s)).r*.6+texture2D(uBr,vec2(x*.23+s*2.,y*.3-uT*.21)).r*.4;x+=-.45*y*y+(n-.5)*.9*y;
          float w=mix(.05,.62,pow(max(y,0.),.7)),d=(1.-smoothstep(w*.2,w,abs(x)))*smoothstep(.24,.62,n+.22*(1.-y))*smoothstep(1.,.45,y)*.72;vec3 c=mix(vec3(1.,.28,.05),vec3(.95,.42,.18),n)*(.62+.5*n);
          float e=exp(-(q.x*q.x*70.+y*y*420.));r=vec4(c*d+vec3(1.,.35,.12)*e*3.,d);}
        r*=f;if(max(r.a,max(r.r,r.g))<.004)discard;gl_FragColor=r;
        #include <encodings_fragment>
      }`,
  }));

  /* Panneaux : une seule image pour tous les textes. Case : [x, y, largeur, hauteur] sur 1024 */
  const CASES = { saut: [0, 0, 1024, 256], danger: [0, 256, 384, 384], boue: [384, 256, 320, 384], gue: [704, 256, 320, 384], bosses: [0, 640, 384, 384], arrivee: [384, 640, 640, 192], tissu: [384, 832, 640, 192] };
  function affiches(ctx) {
    const { th } = ctx, K = MONDES[th]; return garder('affiches' + th, () => {
      const map = ctx.tex(1024, 1024, g => {
        const police = p => `800 ${p}px "Saira Condensed", "Arial Narrow", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const chev = (x, y, l, h, s) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.lineTo(x + l + s, y + h / 2); g.lineTo(x + l, y + h); g.lineTo(x, y + h); g.lineTo(x + s, y + h / 2); g.fill(); };
        // bandeau du portique
        g.fillStyle = K.panneau; g.fillRect(0, 0, 1024, 256); g.fillStyle = '#14151a'; g.fillRect(0, 0, 1024, 20); g.fillRect(0, 236, 1024, 20);
        for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#ffc814' : '#14151a'; for (const y of [0, 236]) { g.beginPath(); g.moveTo(i * 40, y); g.lineTo(i * 40 + 40, y); g.lineTo(i * 40 + 60, y + 20); g.lineTo(i * 40 + 20, y + 20); g.fill(); } }
        g.fillStyle = '#ffffff'; g.font = police(214); g.fillText('SAUT', 512, 138, 540); g.fillStyle = '#ffd21a';
        for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { const x = 512 + s * (345 + k * 104), y = 60; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 58, y + 74); g.lineTo(x + 24, y + 74); g.lineTo(x + 24, y + 136); g.lineTo(x - 24, y + 136); g.lineTo(x - 24, y + 74); g.lineTo(x - 58, y + 74); g.fill(); }
        // panneaux d'annonce
        const carre = (n, fond, dessin, texte) => { const [x, y, w, h] = CASES[n]; g.save(); g.translate(x, y); g.fillStyle = '#14151a'; g.fillRect(0, 0, w, h); g.fillStyle = fond; g.fillRect(12, 12, w - 24, h - 24); g.fillStyle = '#14151a'; dessin(w, h); g.font = police(texte.length > 5 ? 96 : 118); g.fillText(texte, w / 2, h - 74, w - 48); g.restore(); };
        carre('danger', '#ffc814', () => { g.beginPath(); g.moveTo(50, 236); g.quadraticCurveTo(170, 226, 226, 160); g.lineTo(226, 236); g.fill(); g.save(); g.translate(262, 92); g.rotate(-.35); g.fillRect(-62, -14, 124, 30); g.fillRect(-34, -40, 62, 30); g.beginPath(); g.arc(-36, 20, 19, 0, 7); g.arc(36, 20, 19, 0, 7); g.fill(); g.restore(); }, 'SAUT');
        carre('boue', '#ff8a1c', w => { g.beginPath(); g.moveTo(34, 226); for (let i = 0; i <= 8; i++) g.lineTo(34 + i * (w - 68) / 8, 176 + (i % 2) * 30); g.lineTo(w - 34, 226); g.fill(); g.fillRect(w / 2 - 66, 88, 132, 46); g.fillRect(w / 2 - 34, 54, 78, 40); g.beginPath(); g.arc(w / 2 - 42, 146, 28, 0, 7); g.arc(w / 2 + 42, 146, 28, 0, 7); g.fill(); }, 'BOUE');
        carre('gue', '#2f8fd8', w => { g.strokeStyle = '#ffffff'; g.lineWidth = 17; for (let k = 0; k < 3; k++) { g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(36 + i * (w - 72) / 40, 146 + k * 36 + Math.sin(i * .63) * 11); g.stroke(); } g.fillStyle = '#ffffff'; g.fillRect(w / 2 - 62, 74, 124, 40); g.fillRect(w / 2 - 34, 42, 74, 36); }, 'GUÉ');
        carre('bosses', '#ffc814', w => { g.beginPath(); g.moveTo(30, 226); for (let i = 0; i <= 60; i++) g.lineTo(30 + i * (w - 60) / 60, 220 - 74 * Math.sin(i / 60 * PI * 3) ** 2); g.lineTo(w - 30, 226); g.fill(); }, 'BOSSES');
        // réception, bâche imprimée
        { const [x, y, w, h] = CASES.arrivee; g.fillStyle = '#0f7a3a'; g.fillRect(x, y, w, h); g.fillStyle = '#ffffff'; g.fillRect(x, y, w, 12); g.fillRect(x, y + h - 12, w, 12); g.font = police(124); g.fillText('RÉCEPTION', x + w / 2, y + h / 2 + 8, w - 60); }
        { const [x, y, w, h] = CASES.tissu; g.fillStyle = K.panneau; g.fillRect(x, y, w, h); g.fillStyle = '#ffffff'; for (let i = 0; i < 6; i++) chev(x + 24 + i * 102, y + 30, 40, h - 60, 44); }
      });
      return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color(K.nuit, K.nuit, K.nuit), roughness: .55, metalness: 0, envMapIntensity: .5 });
    });
  }

  /* ================================ FORMES ================================ */
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), HAUT = new THREE.Vector3(0, 1, 0), MA = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  // Tube, rondin : de a vers b
  const tube = (a, b, r, n = 7, r2 = r) => Boue.cylindre(a, b, r, r2, n);
  // Poutre carrée de a vers b, dessus tourné vers le haut
  function poutre(a, b, larg, haut) { A.fromArray(a); B.fromArray(b); X.subVectors(B, A); const l = X.length(); X.normalize(); Z.crossVectors(X, HAUT); if (Z.lengthSq() < 1e-4) Z.set(0, 0, 1); Z.normalize(); Y.crossVectors(Z, X); MA.makeBasis(X, Y, Z).setPosition(A.add(B).multiplyScalar(.5)); return new THREE.BoxGeometry(l, haut, larg).applyMatrix4(MA); }
  // Grille de points -> géométrie. pt(i, j) renvoie { p: [x, y, z], sa, sb }
  function nappe(nx, ny, pt, dehors) {
    const n = (nx + 1) * (ny + 1), P = new Float32Array(n * 3), S = new Float32Array(n * 4), R = new Float32Array(n * 4), N = new Float32Array(n * 3), I = []; let o = 0;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++, o++) { const { p, sa, sb } = pt(i, j), a = o * 3, b = o * 4; P[a] = p[0]; P[a + 1] = p[1]; P[a + 2] = p[2]; S[b] = sa[0]; S[b + 1] = sa[1]; S[b + 2] = sa[2]; S[b + 3] = sa[3]; if (sb) { R[b] = sb[0]; R[b + 1] = sb[1]; R[b + 2] = sb[2]; R[b + 3] = sb[3]; } else R[b] = R[b + 1] = 1; }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j, b = a + ny + 1; if (dehors && dehors(S[a * 4 + 2], S[b * 4 + 2], S[a * 4 + 6], S[b * 4 + 6])) continue; I.push(a, b, b + 1, a, b + 1, a + 1); }
    // normales : somme des faces, comme computeVertexNormals
    for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, ux = P[c] - P[b], uy = P[c + 1] - P[b + 1], uz = P[c + 2] - P[b + 2], vx = P[a] - P[b], vy = P[a + 1] - P[b + 1], vz = P[a + 2] - P[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
    for (let k = 0; k < N.length; k += 3) { const l = 1 / (Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]) || 1); N[k] *= l; N[k + 1] *= l; N[k + 2] *= l; }
    const g = Boue.geometrie({ position: [P, 3], sa: [S, 4], sb: [R, 4], normal: [N, 3] }); g.setIndex(I);
    return g;
  }
  // Réunit des nappes en une géométrie
  function reunir(L) {
    if (L.length === 1) return L[0]; const g = new THREE.BufferGeometry(), I = []; let n = 0; for (const q of L) { for (const i of q.index.array) I.push(i + n); n += q.attributes.position.count; }
    for (const [k, t] of [['position', 3], ['normal', 3], ['sa', 4], ['sb', 4]]) { const F = new Float32Array(n * t); let o = 0; for (const q of L) { F.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(F, t)); }
    g.setIndex(I); return g;
  }
  // Drapeau plume : mât courbe et voile qui bat (avant +x : la voile part vers -x). La voile prend la couleur de l'instance
  function drapeau(h = 5) {
    const mat = []; for (let k = 0; k < 6; k++) { const f = t => [-(t ** 3) * .5, t * h, 0]; mat.push(tube(f(k / 6), f((k + 1) / 6), .035 - k * .003, 6)); }
    const P = [], ny = 9, nx = 4, p = (i, j) => { const t = .2 + .78 * j / ny, w = .95 * Math.sin(Math.min(1, (1.03 - t) * 2.4) * PI / 2) * (.75 + .25 * t); return [-(t ** 3) * .5 - w * i / nx, t * h, 0]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = p(i, j), b = p(i + 1, j), c = p(i + 1, j + 1), d = p(i, j + 1); P.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c); }
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); v.computeVertexNormals();
    const g = Boue.tint([[mat, '#dfe3e6', { rough: .4, metal: .5 }], [new THREE.CylinderGeometry(.2, .24, .12, 10).translate(0, .06, 0), '#26282c', { rough: .8 }], [v, '#ffffff', { tint: 1, rough: .75, em: .18, wind: 1 }]]);
    const W = g.attributes.wind, Q = g.attributes.position; for (let i = 0; i < W.count; i++) if (W.getX(i)) W.setX(i, .16 * borne(-(Q.getX(i) + (Q.getY(i) / h) ** 3 * .5), 0, 1)); return g;
  }
  const socleFeu = () => Boue.tint([[[box(.7, .5, .7, 0, .25, 0), box(.8, .06, .8, 0, .5, 0)], '#2a2c31', { rough: .5, metal: .5 }], [new THREE.CylinderGeometry(.16, .22, .3, 12).translate(0, .66, 0), '#8f979e', { rough: .3, metal: .9 }], [[box(.02, .16, .6, -.36, .3, 0), box(.02, .16, .6, .36, .3, 0)], '#ffc814', { em: .5 }]]);
  const balise = () => { const L = []; for (let k = 0; k < 5; k++) L.push([new THREE.CylinderGeometry(.045, .05, .22, 9).translate(0, .15 + k * .22, 0), k % 2 ? '#ffffff' : '#ff3a10', { rough: .5, em: k % 2 ? .25 : .7, wind: .004 * k * k }]); L.push([new THREE.CylinderGeometry(.13, .16, .05, 12).translate(0, .025, 0), '#17181a', { rough: .9 }]); return Boue.tint(L); };
  const galet = (n, r) => { const g = new THREE.IcosahedronGeometry(1, n), p = g.attributes.position, a = r() * 9, b = r() * 9; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .84 + .12 * Math.sin(x * 2.7 + a) * Math.cos(z * 3.1 + b) + .06 * Math.sin(y * 6 + a); p.setXYZ(i, x * k, y * k * .62, z * k * .82); } g.computeVertexNormals(); return g; };

  /* ================================ CONSTRUCTION ================================ */
  function* construire(ctx) {
    const { T, th, HW } = ctx; if (!T.plus || !(T.sauts.length || T.zones.length)) return;
    const K = MONDES[th], r = ctx.r, N = T.N, fin = ctx.level() > 1, terre = K.genre === 'terre', orn = ctx.S.boue && ctx.S.boue.relief ? ctx.S.boue : null, blanc = ctx.lin('#ffffff');
    let luS = NaN, luQ = null; const lire = s => { if (s === luS) return luQ; const k = Decor.rang(T, s), i = Math.floor(k), f = k - i, j = (i + 1) % N; luS = s; return luQ = [i, j, f]; }; // les nappes relisent plusieurs fois le même mètre
    const zs = s => { if (!T.Z) return 0; const [i, j, f] = lire(s); return mix(T.Z[i], T.Z[j], f); };
    const xy = (s, off) => { const [i, j, f] = lire(s), tx = mix(T.TX[i], T.TX[j], f), ty = mix(T.TY[i], T.TY[j], f); return [mix(T.X[i], T.X[j], f) - ty * off, mix(T.Y[i], T.Y[j], f) + tx * off]; };
    const rel = (s, off) => { if (!orn || Math.abs(off) > HW + 5) return 0; const [i, j, f] = lire(s), a = orn.relief(i, off); const h = typeof a === 'number' ? a : a.h, b = orn.relief(j, off); return mix(h, typeof b === 'number' ? b : b.h, f); };
    // point du monde (three) : mètre s, écart off, y mètres au-dessus de la route
    const pt = (s, off, y = 0) => { const [x, w] = xy(s, off); return [x, zs(s) + y, -w]; };
    const pose = (s, off, o = {}) => { const [x, y] = xy(s, off), [i] = lire(s); return { x, y, z: zs(s) + (Math.abs(off) > HW * .98 ? rel(s, off) : 0) + (o.dz || 0), h: Math.atan2(T.TY[i], T.TX[i]) + (o.h || 0), s: o.s || 1, sy: o.sy, c: o.c || blanc }; };
    // tout est rangé par tronçon pour ne dessiner que ce qui est proche
    const tron = {}, dans = (nom, s, v) => { const k = nom + Math.floor(s / 170); (tron[k] = tron[k] || { nom, L: [] }).L.push(v); };
    const drapeaux = [], socles = [], balises = [], feux = [], cailloux = [], affiche = { p: [], n: [], u: [], i: [] };
    // Affiche : centre à (s, off, y), face vers les voitures qui arrivent
    function afficher(nom, s, off, y, larg, haut, dos = 0) {
      const [cx, cy, cw, ch] = CASES[nom], [i] = lire(s), tx = T.TX[i], ty = T.TY[i], c = pt(s, off, y), k = affiche.p.length / 3; c[0] -= tx * (.06 + dos); c[2] += ty * (.06 + dos);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { affiche.p.push(c[0] + ty * a * larg / 2, c[1] + b * haut / 2, c[2] + tx * a * larg / 2); affiche.n.push(-tx, 0, ty); affiche.u.push((cx + (a + 1) / 2 * cw) / 1024, 1 - (cy + (1 - b) / 2 * ch) / 1024); }
      affiche.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    // Panneau d'annonce sur deux pieds
    function annonce(nom, s, l = 1.5, y = 2.35) {
      if (T.open && s < 2) return; const L = [], ratio = CASES[nom][3] / CASES[nom][2], h = l * ratio;
      for (const c of [1, -1]) { const off = c * (HW + K.bord + .35), z = rel(s, off); for (const e of [-1, 1]) L.push(tube(pt(s, off + e * l * .33, z - .3), pt(s, off + e * l * .33, z + y + h * .4), .045)); afficher(nom, s, off, z + y, l, h); L.push(poutre(pt(s + .03, off - l / 2, z + y), pt(s + .03, off + l / 2, z + y), .05, h)); }
      dans('structure', s, [L, terre ? '#6b5038' : '#8f979e', { rough: .6, metal: terre ? 0 : .6 }]);
    }

    /* ---------- un tremplin ---------- */
    function tremplin(j) {
      const L = j.len, w = Math.min(j.w, HW - (terre ? 0 : .14)), c0 = j.plein ? 0 : j.off, s0 = j.s, H = j.h, mettre = (g, c, o) => dans('structure', s0, [g, c, o]);
      const ram = u => Sim.rampe(T, s0 + borne(u, 0, L - 1e-3), j.off), Q = (u, v, dy = 0) => pt(s0 + u, c0 + v, ram(u) + dy), G = (u, v, y = 0) => pt(s0 + u, c0 + v, y);
      const nu = fin ? 26 : 14, nv = Math.max(2, Math.round(w / (fin ? .9 : 2)));
      dans('dessus', s0, nappe(nu, nv, (i, k) => { const u = L * i / nu, v = -w + 2 * w * k / nv; return { p: Q(u, v, .022), sa: [u, v, w, L], sb: [1, terre ? u / .8 : 9, 0, 0] }; }));
      if (terre) massif(); else charpente();
      autour();

      // Terre : flancs en pente, mur de rondins au bout, poutre peinte, bâches imprimées
      function massif() {
        const pas = fin ? 20 : 10;
        for (const c of [1, -1]) dans('dessus', s0, nappe(pas, 3, (i, k) => { const u = L * i / pas, h = ram(u), t = (c > 0 ? k : 3 - k) / 3, bosse = (r() - .5) * .1 * (t > 0 && t < 1 ? 1 : 0), off = c * (w + t * (h * .15 + .05)); return { p: pt(s0 + u, c0 + off, mix(h + .02, rel(s0 + u, c0 + off) - .06, t) + bosse * Math.min(1, h)), sa: [u, off, w, L], sb: [0, 9, 0, 0] }; }));
        // rondins du mur arrière, empilés, coupés à des longueurs différentes
        const brun = ['#6b4c30', '#5a3f27', '#7a5836'], coupe = [], R0 = .15, rangs = Math.round(H / (R0 * 1.9)); let k = 0;
        for (let y = 0; y < rangs; y++) { const zy = R0 * .9 + y * (H - R0 * 1.6) / (rangs - 1); let v = -w - (H - zy) * .4; const bout = w + (H - zy) * .4;
          while (v < bout - .2) { const l = Math.min(bout - v, 3 + r() * 2.4), e = R0 * (.92 + r() * .16), a = G(L + .02, v + .02, zy), b = G(L + .02, v + l - .02, zy); mettre(tube(a, b, e, fin ? 9 : 6), brun[k++ % 3], { rough: .95 }); if (fin) for (const [m, q] of [[a, b], [b, a]]) { const d = [m[0] - q[0], m[1] - q[1], m[2] - q[2]].map(t => t / l * .012); coupe.push(tube(m, [m[0] + d[0], m[1] + d[1], m[2] + d[2]], e * .9, 9)); } v += l; } }
        if (coupe.length) mettre(coupe, '#c79a62', { rough: .85 });
        const pieux = [], n = Math.max(2, Math.round(w / 1.6)); for (let i = 0; i <= n; i++) { const v = mix(-w + .1, w - .1, i / n); pieux.push(tube(G(L + .26, v, -.3), G(L + .26, v, H - .08), .11, 8, .1)); } mettre(pieux, '#4a3522', { rough: .95 });
        // rondins couchés le long des bords, à fleur du dessus
        const longs = []; for (const c of [1, -1]) for (let u = 1.6; u < L - .4; u += 2.4) longs.push(tube(Q(u, c * (w + .06), -.1), Q(Math.min(L, u + 2.3), c * (w + .06), -.1), .12, 8)); mettre(longs, '#7a5836', { rough: .95 });
        nez(.2, .2);
        // bâche tendue sur le flanc, côté visible, avec ses piquets
        for (const c of [1, -1]) if (!j.plein) { const g = nappe(6, 2, (i, k) => { const u = L * .42 + (L * .55) * i / 6, h = ram(u), t = (c > 0 ? k : 2 - k) / 2, q = w + .07 + t * h * .14; return { p: pt(s0 + u, c0 + c * q, mix(h - .02, .12, t) + .07), sa: [0, 0, 0, 0], sb: [i / 6, c > 0 ? t : 1 - t, 0, 0] }; }); bache(g, c); }
      }
      function bache(g, c) { const [cx, cy, cw, ch] = CASES.tissu, k = affiche.p.length / 3, B = g.attributes.sb.array, n = g.attributes.position.count; for (let i = 0; i < n; i++) { const t = c > 0 ? B[i * 4 + 1] : 1 - B[i * 4 + 1]; affiche.p.push(...g.attributes.position.array.slice(i * 3, i * 3 + 3)); affiche.n.push(...g.attributes.normal.array.slice(i * 3, i * 3 + 3)); affiche.u.push((cx + B[i * 4] * cw) / 1024, 1 - (cy + t * ch) / 1024); } for (const i of g.index.array) affiche.i.push(i + k); }
      // Bord d'envol : poutre à bandes jaunes et noires, vue de face comme de dos
      function nez(e, h) { const n = Math.round(w * 2 / .8), J = [], M = []; for (let i = 0; i < n; i++) (i % 2 ? M : J).push(poutre(Q(L - e / 2, -w + 2 * w * i / n, -h / 2 + .03), Q(L - e / 2, -w + 2 * w * (i + 1) / n, -h / 2 + .03), e, h)); mettre(J, '#ffc814', { rough: .55, em: .45 }); mettre(M, '#141519', { rough: .6 }); }

      // Stade et Tokyo : charpente métallique
      function charpente() {
        const neon = th === 'tokyo', acier = neon ? '#3c414b' : '#c9d0d6', P = [], F = [], boulons = [], plaques = [], pas = 2.5, V = j.plein ? [-w, -w / 2, 0, w / 2, w] : [-w, 0, w];
        // dessous du plancher
        dans('dessous', s0, nappe(8, 2, (i, k) => ({ p: Q(L * i / 8, w - w * k, -.13), sa: [0, 0, 0, 0] })));
        for (const v0 of V) { const cote = Math.abs(v0) > w - .01, v = v0 * (1 - .06 / w), bord = cote || fin;
          for (let i = 0; i * pas < L - .1; i++) { const u = i * pas, u2 = Math.min(L - .08, u + pas); P.push(poutre(Q(u, v, -.17), Q(u2, v, -.17), .1, .14)); if (!bord) continue; F.push(poutre(G(u, v, .06), G(u2, v, .06), .1, .1)); const h2 = ram(u2) - .2; if (h2 > .25) { F.push(tube(G(u2, v, .06), Q(u2, v, -.2), .05)); if (ram(u) > .3) F.push(tube(G(u, v, .08), Q(u2, v, -.22), .035), ...(cote ? [tube(Q(u, v, -.22), G(u2, v, .08), .035)] : [])); }
            if (cote && fin && h2 > .3) for (const y of [.1, h2 + .02]) { const e = Math.sign(v0) * .07; plaques.push(poutre(G(u2 - .17, v + e, y + .02), G(u2 + .06, v + e, y + .02), .02, .22)); for (const [a, b] of [[-.13, .07], [-.13, -.03], [.02, .07], [.02, -.03]]) boulons.push(tube(G(u2 + a, v + e, y + b), G(u2 + a, v + e * 1.6, y + b), .022, 6)); } } }
        // travées du fond : poteaux, croix, traverses
        const n = Math.max(2, Math.round(w / 1.25)); for (let i = 0; i <= n; i++) { const v = mix(-w + .06, w - .06, i / n), v2 = mix(-w + .06, w - .06, (i + 1) / n); F.push(tube(G(L - .1, v, 0), Q(L - .1, v, -.15), .055), poutre(G(L - .35, v, .03), G(L + .15, v, .03), .24, .05)); if (i < n) F.push(tube(G(L - .1, v, .1), Q(L - .1, v2, -.25), .032), tube(Q(L - .1, v, -.25), G(L - .1, v2, .1), .032), tube(G(L - .1, v, H * .5), G(L - .1, v2, H * .5), .03)); }
        mettre(P, neon ? '#24272e' : '#8b949c', { rough: .4, metal: .8 }); mettre(F, acier, { rough: .35, metal: .75 }); if (plaques.length) { mettre(plaques, neon ? '#565d68' : '#e23a20', { rough: .45, metal: .5 }); mettre(boulons, '#e6eaee', { rough: .25, metal: .9 }); }
        // plinthe des côtés, qui suit la courbe
        const cotes = [[], []]; for (const c of [1, -1]) for (let i = 0; i < 12; i++) cotes[i % 2].push(poutre(Q(L * i / 12, c * (w + .03), -.09), Q(L * (i + 1) / 12, c * (w + .03), -.09), .05, .24));
        if (!neon) { mettre(cotes[0], '#d8281c', { rough: .5, em: .12 }); mettre(cotes[1], '#f4f2ec', { rough: .5, em: .12 }); }
        else { mettre(cotes.flat(), '#1b1d22', { rough: .4, metal: .7 }); const t1 = [], t2 = []; for (const c of [1, -1]) for (let i = 1; i < 12; i++) t1.push(tube(Q(L * i / 12, c * (w + .08), -.06), Q(L * (i + 1) / 12, c * (w + .08), -.06), .03, 6)); t2.push(tube(Q(L, -w, -.3), Q(L, w, -.3), .035, 6), tube(G(L, -w, .18), G(L, w, .18), .035, 6)); for (const c of [1, -1]) t2.push(tube(G(L, c * w, .18), Q(L, c * w, -.3), .035, 6)); mettre(t1, '#ff2d95', { em: 4 }); mettre(t2, '#19d3ff', { em: 4 });
          // essieux d'une remorque porte-voitures
          const pneus = [], jantes = [], bavettes = []; for (const c of [1, -1]) for (const u of [L - 1.5, L - 2.8]) for (const e of [.3, .66]) { pneus.push(tube(G(u, c * (w - e - .13), .5), G(u, c * (w - e + .13), .5), .5, 18)); jantes.push(tube(G(u, c * (w - e - .14), .5), G(u, c * (w - e + .14), .5), .27, 12)); } for (const c of [1, -1]) bavettes.push(poutre(G(L - .75, c * (w - .48), .75), G(L - .72, c * (w - .48), .76), .7, .8)); mettre(pneus, '#141518', { rough: .9 }); mettre(jantes, '#aeb5bc', { rough: .3, metal: .9 }); mettre(bavettes, '#0d0e10', { rough: .9 }); }
        nez(.16, .26);
      }

      // Ce qui entoure le tremplin, hors de la route : portique, drapeaux, feux, annonces, réception
      function autour() {
        const b = HW + K.bord, sg = s0 - 2.5, M = [], C = [], yb = 8.1, e = .28;
        for (const c of [1, -1]) { const z = rel(sg, c * b);
          if (terre) { M.push(tube(pt(sg, c * b, z - .5), pt(sg, c * b, yb + 1.3), .2, 9, .16), tube(pt(sg - 1.7, c * (b + .5), rel(sg - 1.7, c * (b + .5)) - .3), pt(sg, c * b, 4.6), .11, 7)); C.push(tube(pt(sg, c * b, yb + .9), pt(sg, c * b, yb + 1.05), .23, 9), tube(pt(sg, c * b, yb - .95), pt(sg, c * b, yb - .8), .23, 9)); }
          else { for (const [a, o] of [[-e, -e], [e, -e], [e, e], [-e, e]]) M.push(tube(pt(sg + a, c * b + o, 0), pt(sg + a, c * b + o, yb + 1), .045)); for (let y = 0; y < 9; y++) { const h0 = .3 + y * .92, h1 = h0 + .92, s = y % 2 ? 1 : -1; for (const [p, q] of [[[-e, -e], [e, -e]], [[e, -e], [e, e]], [[e, e], [-e, e]], [[-e, e], [-e, -e]]]) C.push(tube(pt(sg + (s > 0 ? p : q)[0], c * b + (s > 0 ? p : q)[1], h0), pt(sg + (s > 0 ? q : p)[0], c * b + (s > 0 ? q : p)[1], h1), .022, 5)); } M.push(poutre(pt(sg - .5, c * b, .08), pt(sg + .5, c * b, .08), 1, .16)); } }
        for (const y of [yb - .72, yb + .9]) if (terre) M.push(tube(pt(sg + .2, -b - .5, y), pt(sg + .2, b + .5, y), .13, 9)); else for (const a of [-e, e]) M.push(tube(pt(sg + a, -b, y), pt(sg + a, b, y), .045));
        if (!terre) { const n = Math.round(b * 2 / 1.3); for (let i = 0; i < n; i++) { const o0 = -b + 2 * b * i / n, o1 = -b + 2 * b * (i + 1) / n, s = i % 2; C.push(tube(pt(sg + e, o0, yb + (s ? .9 : -.72)), pt(sg + e, o1, yb + (s ? -.72 : .9)), .025, 5)); } }
        mettre(M, terre ? '#6b4c30' : th === 'tokyo' ? '#2b2f38' : '#e6eaee', { rough: terre ? .95 : .4, metal: terre ? 0 : .5 }); mettre(C, terre ? '#d9c48a' : th === 'tokyo' ? '#4a5160' : '#2f6fd0', { rough: .5, metal: terre ? 0 : .4 });
        afficher('saut', sg, 0, yb + .25, 10.4, 2.6, e + .06); mettre(poutre(pt(sg - e - .03, -5.25, yb + .25), pt(sg - e - .03, 5.25, yb + .25), .06, 2.66), K.panneau, { rough: .7 });
        // couloir de drapeaux de plus en plus hauts vers le bord d'envol
        [-26, -20, -14, -8, 3, 7.5, L].forEach((u, i) => { for (const c of [1, -1]) if (!(T.open && s0 + u < 2)) drapeaux.push({ ...pose(s0 + u, c * (b + .15), { s: .72 + i * .07, h: c > 0 ? .5 : -.5 }), c: ctx.lin(K.drapeaux[i % 3]) }); });
        for (const c of [1, -1]) { const q = pose(s0 + L - 1.9, c * (b + .1)); socles.push(q); feux.push({ x: q.x, y: q.y, z: q.z + .72, lx: xy(s0 + L + 6, 0), g: K.feu, a: r(), f: 0 }); }
        // balises souples sur l'arête du côté de la voie libre
        if (!j.plein) for (const c of [1, -1]) if (Math.abs(c0 + c * w) < HW - .5) for (let u = 0; u <= L; u += L / 5) { const q = pose(s0 + u, c0 + c * (w - .06)); q.z += ram(u); balises.push(q); }
        annonce('danger', s0 - 85, 1.9, 2.6); annonce('danger', s0 - 46, 1.6, 2.4);
        // réception
        const a = s0 + L + K.vol[0], l = K.vol[1]; const nx = Math.round(l / (orn ? .8 : 2)), ny = orn ? Math.round(HW * 2 / .7) : 6;
        dans('marque', a, nappe(nx, ny, (i, k) => { const u = l * i / nx, v = -HW + .1 + (HW * 2 - .2) * k / ny; return { p: pt(a + u, v, rel(a + u, v) + (orn ? .035 : .014)), sa: [u, v, HW, l] }; }));
        for (const c of [1, -1]) { for (let u = 0; u <= l; u += l / 4) drapeaux.push({ ...pose(a + u, c * (b + .15), { s: .7, h: c > 0 ? .5 : -.5 }), c: ctx.lin(u ? '#ffffff' : '#18b050') }); const o = c * (b + .5), z = rel(a - 3, o); afficher('arrivee', a - 3, o, z + 2.1, 2.7, .81); mettre([[-1.1, 1.1].map(e => tube(pt(a - 2.96, o + e, z - .3), pt(a - 2.96, o + e, z + 2.45), .045)), poutre(pt(a - 2.97, o - 1.35, z + 2.1), pt(a - 2.97, o + 1.35, z + 2.1), .05, .81)].flat(), terre ? '#6b5038' : '#8f979e', { rough: .6 }); }
      }
    }

    /* ---------- une bosse ---------- */
    let derniere = -99; function bosse(j) {
      const L = j.len, nu = fin ? 18 : 10, W = HW + .9, nv = fin ? 16 : 8;
      dans('dessus', j.s, nappe(nu, nv, (i, k) => { const u = L * i / nu, v = -W + 2 * W * k / nv, h = Sim.rampe(T, j.s + Math.min(u, L - 1e-3), v) * doux(HW + .9, HW + .1, Math.abs(v)), g = rel(j.s + u, v); return { p: pt(j.s + u, v, Math.max(h, g) + .02), sa: [u, v, W, -1 - h / j.h], sb: [1, Math.max(h - .02, 0) / .07 * doux(W, HW, Math.abs(v)), 0, 0] }; }));
      for (const c of [1, -1]) { const q = pose(j.s + L / 2, c * (HW + .45), { s: 1.05 }); balises.push(q); }
      if (j.s - derniere > 20) { annonce('bosses', j.s - 34, 1.6, 2.3); for (const c of [1, -1]) drapeaux.push({ ...pose(j.s - 3, c * (HW + K.bord), { s: .7, h: c * .5 }), c: ctx.lin('#ffc814') }); } derniere = j.s;
    }

    /* ---------- boue profonde et gués ---------- */
    const F = Boue.fbm; function zone(z) {
      const eau = z.type === 'eau', lon = z.len / 2, a = eau ? HW + 2.9 : Math.min(z.w, HW + .5), c0 = z.w > HW ? 0 : z.off, marge = eau ? 2.2 : 1.2, pasU = fin ? eau ? .5 : .34 : .8, pasV = fin ? eau ? .5 : .27 : .7;
      const u0 = -marge, nx = Math.round((z.len + marge * 2) / pasU), W = eau ? a : a + 1, ny = Math.round(W * 2 / pasV), ph = z.s * .37, sens = r() < .5 ? 1 : -1;
      // distance au bord : rectangle très arrondi, déformé par un bruit large et un bruit fin
      const bord = (u, v) => { const R = Math.min(lon, a) * .55, x = Math.abs(u - lon) - lon + R, y = Math.abs(v) - (eau ? HW + .25 : a) + R, d = Math.min(Math.max(x, y), 0) + Math.sqrt(Math.max(x, 0) ** 2 + Math.max(y, 0) ** 2) - R, [X, Y] = xy(z.s + u, c0 + v); let k = -d; if (eau) k = Math.max(k, Math.min(3.1 - Math.abs(u - lon + Math.sin(v * .5 + ph) * .7), a + .3 - Math.abs(v))); return k + (F(X * .23 + 5, Y * .23, 3) - .5) * (eau ? 2.4 : 2.1) + (F(X * .9, Y * .9 + 7, 2) - .5) * .55 + .1; };
      // pierres du gué, avec leur remous en aval
      const P = []; if (eau) { for (let k = 0; k < z.len * 3.2; k++) { const u = r() * (z.len + 2) - 1, v = (r() * 2 - 1) * (HW + 2.8), dehors = Math.abs(v) > HW + .3, s = dehors ? .22 + r() * r() * .6 : .07 + r() * .11, e = bord(u, v); if (e < -1 || !dehors && r() < .45) continue; P.push([u, v, s]); }
        for (const u of [-.2, z.len + .2]) for (let v = -HW - 2.4; v < HW + 2.6; v += .4 + r() * .5) P.push([u + (r() - .5) * 1.6, v, Math.abs(v) > HW + .3 ? .2 + r() * .3 : .05 + r() * .07]);
        for (const [u, v, s] of P) { const q = pose(z.s + u, v, { s, h: r() * 6.3 }), g = .55 + r() * .6; q.z = zs(z.s + u) + rel(z.s + u, v) + s * .12; q.c = new THREE.Color(g, g * .97, g * .92); cailloux.push(q); } }
      const grosses = P.filter(q => q[2] >= .1), remous = (u, v) => { let m = 0; for (const [a, b, s] of grosses) { const du = u - a, dv = (v - b) * sens; if (dv > -s * 1.4 && dv < 3.2 && Math.abs(du) < 1.2) m = Math.max(m, gauss(du / (s * 1.1 + Math.max(0, dv) * .16)) * (dv < 0 ? 1 : Math.exp(-dv * .9))); } return m; };
      const orniere = (u, v) => { let h = 0; for (const [k, am] of [[-.36, 1], [.32, .85], [.02, .5]]) { const c = a * k + Math.sin(u * .16 + ph + k * 9) * a * .13 + Math.sin(u * .41 + ph * 2) * .22; for (const e of [-.84, .84]) { const d = v - c - e; if (d < -1.8 || d > 1.8) continue; h += am * (-.15 * gauss(d / .26) + .075 * (gauss((d - .45) / .2) + gauss((d + .45) / .2))); } } return h; };
      const g = nappe(nx, ny, (i, k) => { const u = u0 + (z.len + marge * 2) * i / nx, v = -W + 2 * W * k / ny, off = borne(c0 + v, -HW - 3, HW + 3), e = bord(u, off - c0), sol = rel(z.s + u, off), s = z.s + u;
        if (eau) { const [q] = lire(s), dehors = doux(HW - .2, HW + .5, Math.abs(off)), niv = mix(.045, sol + .05, dehors), h = e > 0 ? Math.max(sol + .02, niv) : Math.max(sol + .02, Math.min(niv, sol + .03)); return { p: pt(s, off, mix(sol + .02, h, doux(-.4, .5, e))), sa: [u, v, e, Math.min(1, remous(u, off) + dehors * .22)], sb: [T.TX[q], -T.TY[q], .2, sens] }; }
        const [X, Y] = xy(s, off), d = doux(0, .9, e), h = d === 0 ? 0 : (orniere(u, v) + (F(X * 1.3, Y * 1.3, 3) - .5) * .17 + (F(X * .35 + 3, Y * .35, 2) - .5) * .10) * d; return { p: pt(s, off, Math.max(sol + .015, mix(sol + .02, .035 + (h > 0 ? h * .3 : h * .55), d))), sa: [u, v, e, h], sb: [((s % T.N) + T.N) % T.N, 0, 0, 0] }; }, (a, b, c, d) => Math.max(a, b, c, d) < (eau ? -2.6 : -1));
      const m = ctx.add(g, eau ? matEau() : matBoue(Traces.etages(T))); g.computeBoundingSphere(); m.frustumCulled = true; m.material.userData.sansNeige = true; m.renderOrder = 1; m.name = eau ? 'gué' : 'boue profonde'; if (!eau && Traces.brancher) Traces.brancher(m);
      annonce(eau ? 'gue' : 'boue', z.s - 42, 1.5, 2.3); for (const u of [0, z.len]) for (const c of [1, -1]) if (eau || c * z.off >= 0) balises.push(pose(z.s + u, c * (HW + .8), { s: 1.5 }));
      // paquets de boue rejetés sur les bords
      if (!eau) for (let k = 0; k < z.len * 2.2; k++) { const u = r() * z.len, c = r() < .5 ? 1 : -1, v = c * (a + (r() - .3) * 1.1), off = c0 + v; if (Math.abs(off) > HW + 1.4) continue; const q = pose(z.s + u, off, { s: Math.abs(off) < HW - .2 ? .04 + r() * .05 : .07 + r() * r() * .2, h: r() * 6.3 }); q.z = zs(z.s + u) + rel(z.s + u, off) + .02; q.c = new THREE.Color(.16, .085, .04); cailloux.push(q); }
    }

    for (const j of T.sauts) j.bosse ? bosse(j) : tremplin(j);
    if (Decor.souffle()) yield; for (const z of T.zones) { zone(z); if (Decor.souffle()) yield; }

    /* ---------- livraison ---------- */
    if (Decor.souffle()) yield; const dessous = garder('dessous', () => new THREE.MeshStandardMaterial({ color: 0x15120e, roughness: .95, side: THREE.DoubleSide }));
    for (const k in tron) { const { nom, L } = tron[k]; let m;
      if (nom === 'structure') m = ctx.add(Boue.tint(L), Decor.matter(), { cast: true });
      else { m = ctx.add(reunir(L), nom === 'dessus' ? dessus(th) : nom === 'marque' ? marquage(th) : dessous, { cast: nom === 'dessous' }); if (nom === 'marque') { m.material.userData.sansNeige = true; m.renderOrder = 1; } }
      m.geometry.computeBoundingSphere(); m.frustumCulled = true; m.name = 'saut ' + nom; }
    if (!fin) souder(ctx.grp);
    if (affiche.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(affiche.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(affiche.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(affiche.u, 2)); g.setIndex(affiche.i); const m = ctx.add(g, affiches(ctx)); m.material.userData.sansNeige = true; m.name = 'saut affiches'; m.frustumCulled = false; }
    if (drapeaux.length) ctx.many(drapeau(), Decor.matter(), drapeaux, { cast: fin });
    if (socles.length) ctx.many(socleFeu(), Decor.matter(), socles, { cast: fin });
    if (balises.length) ctx.many(balise(), Decor.matter(), balises);
    if (cailloux.length) ctx.detail(ctx.many(Boue.tint([[galet(fin ? 2 : 1, r), '#8a857a', { tint: 1, rough: .55 }]]), Decor.matter(), cailloux, { recv: true }));
    if (feux.length) allumer(ctx, feux);
  }

  /* Qualités 0 et 1 : les pièces d'une même matière (boues, gués, dessus de tremplins, marquages) ne font qu'un appel de dessin.
     Alleger ne peut pas s'en charger : elles sont transparentes ou lisent les traces de pneus. */
  function souder(grp) {
    const F = new Map(); for (const m of grp.children) if (/^(boue profonde|gué|saut (dessus|marque))$/.test(m.name) && m.geometry.index) { const c = m.material.uuid + m.renderOrder; F.has(c) ? F.get(c).push(m) : F.set(c, [m]); }
    for (const L of F.values()) {
      if (L.length < 2) continue; const a = L[0].geometry, noms = Object.keys(a.attributes); if (L.some(m => Object.keys(m.geometry.attributes).join() !== noms.join() || noms.some(k => m.geometry.attributes[k].isInterleavedBufferAttribute || m.geometry.attributes[k].array.constructor !== a.attributes[k].array.constructor))) continue;
      let nv = 0, ni = 0; for (const m of L) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; } const g = new THREE.BufferGeometry(), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      for (const k of noms) { const s = a.attributes[k], T = new s.array.constructor(nv * s.itemSize); let o = 0; for (const m of L) { const x = m.geometry.attributes[k].array; T.set(x, o); o += x.length; } g.setAttribute(k, new THREE.BufferAttribute(T, s.itemSize, s.normalized)); }
      let v = 0, i = 0; for (const m of L) { const x = m.geometry.index.array; for (let j = 0; j < x.length; j++) I[i++] = x[j] + v; v += m.geometry.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
      L[0].geometry = g; a.dispose(); for (const m of L.slice(1)) { grp.remove(m); m.geometry.dispose(); }
    }
  }

  // Veilleuse permanente ; grande flamme, gerbe ou fumée quand une voiture s'envole tout près
  function allumer(ctx, feux) {
    const g = new THREE.PlaneGeometry(2, 2), m = new THREE.InstancedMesh(g, matFeu(), feux.length), M = new THREE.Matrix4(), c = new THREE.Color(); matFeu().uniforms.uLoin.value = Math.min(1100, ctx.TH.fog[2]);
    feux.forEach((f, i) => { m.setMatrixAt(i, M.makeTranslation(f.x, f.z, -f.y)); m.setColorAt(i, c.setRGB(.25, f.g, f.a)); });
    m.frustumCulled = false; m.renderOrder = 6; m.userData.mobile = m.userData.entier = true; m.userData.reflet = ctx.th === 'tokyo'; m.name = 'saut feux'; m.instanceColor.setUsage(THREE.DynamicDrawUsage); ctx.grp.add(m);
    ctx.tick((t, dt) => {
      const V = ctx.voitures() || []; let bouge = false;
      for (const f of feux) { f.but = 0; for (const v of V) if (v.air && (v.x - f.lx[0]) ** 2 + (v.y - f.lx[1]) ** 2 < 260) f.but = 1; }
      feux.forEach((f, i) => { const av = f.f; f.f = f.but ? Math.min(1, f.f + dt * 9) : Math.max(0, f.f - dt * 1.1); const v = .4 + .06 * Math.sin(t * 7 + f.a * 40) + .54 * f.f; if (av !== f.f || !f.pret) { f.pret = 1; bouge = true; m.instanceColor.setXYZ(i, v, f.g, f.a); } }); if (bouge) m.instanceColor.needsUpdate = true;
    });
  }

  if (typeof Objets !== 'undefined') Objets.sansSauts = true;
  for (const th in Decor.parts) Decor.part(th, 'sauts', 93, construire);
  return { construire, MONDES, matBoue, matEau };
})();
