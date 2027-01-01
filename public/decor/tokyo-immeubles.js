/* Immeubles de Tokyo.
   S.B : liste {x, y, h, w, d, H, s, recul, av} ; s = côté de la route (±1) pour ceux du bord. Leur façade sur rue est plane à ly = -s * d / 2
   sur les 4,2 premiers mètres (les boutiques de tokyo-rue.js s'y posent). Au-dessus : recul = retrait du mur, av = avancée maximale.

   Principe : chaque mur est un seul grand carreau dont le shader dessine le mur, les fenêtres et, derrière, une vraie pièce en profondeur
   (« interior mapping »). Au bord de la route, des modules en vrai relief (cadres, balcons, capsules...) sont posés par instances devant ce carreau. */
const Immeubles = (() => {
  const REZ = 4.2, BAIE = 2.8, ETAGE = 3.2; // hauteur du rez-de-chaussée, taille nominale d'un module de façade
  const PI = Math.PI;

  /* ==================== shaders ==================== */
  const COMMUN = `
    float hasard(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    vec3 hasard3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
    float bruit(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hasard(i),hasard(i+vec2(1,0)),f.x),mix(hasard(i+vec2(0,1)),hasard(i+vec2(1,1)),f.x),f.y);}
    // trait de demi-largeur w centré sur les entiers, adouci, qui s'efface quand il devient plus fin que le pixel
    float trait(float x,float w,float fw){float d=abs(fract(x+.5)-.5);return (1.-smoothstep(w,w+fw*1.2,d))*clamp(w*3./max(fw,1e-4),0.,1.);}
    // Matière du mur en mètres : 0 béton, 1 briques, 2 carrelage, 3 panneaux de métal, 4 crépi. rgb = teinte, a = rugosité
    vec4 motif(float id,vec2 p,vec2 fw){
      float n=bruit(p*.4)*.55+bruit(p*2.3)*.45,coul=id>4.5?1.:bruit(vec2(p.x*2.6,p.y*.14)),k=mix(id>4.5?.45:.74,1.12,n)*mix(.66,1.,smoothstep(.18,.55,coul)),r=.82;vec3 c=vec3(k);
      if(id<.5){float j=max(trait(p.x/1.4,.008,fw.x/1.4),trait(p.y/1.07,.012,fw.y/1.07));c*=1.-.45*j;}
      else if(id<1.5){vec2 q=p/vec2(.25,.085);q.x+=.5*mod(floor(q.y),2.);float f=clamp(1.-fw.y*9.,0.,1.),h=hasard(floor(q));
        float j=max(trait(q.x,.03,fw.x/.25),trait(q.y,.08,fw.y/.085));c*=mix(vec3(1.),mix(vec3(.72,.7,.72),vec3(1.22,1.08,1.),h),f);c=mix(c,vec3(.62,.6,.62)*k,j*.75);}
      else if(id<2.5){vec2 q=p/vec2(.3,.1);float f=clamp(1.-fw.y*7.,0.,1.),h=hasard(floor(q));c*=mix(1.,.86+.26*h,f)*(1.-.4*max(trait(q.x,.02,fw.x/.3),trait(q.y,.05,fw.y/.1)));r=mix(.4,.24+.2*h,f);}
      else if(id<3.5){float j=max(trait(p.x/1.4,.01,fw.x/1.4),trait(p.y/1.6,.009,fw.y/1.6));c=vec3(mix(.88,1.06,n))*(1.-.6*j);r=.38;}
      else if(id<4.5)c*=1.-.12*trait(p.y/3.2,.006,fw.y/3.2);else{c*=1.-.35*max(trait(p.x/2.,.012,fw.x/2.),trait(p.y/2.,.012,fw.y/2.));r=mix(.3,.75,smoothstep(.3,.65,n));}
      return vec4(c,r);
    }
    // Lumière de la rue qui remonte sur les murs : blanc chaud des lampadaires et des vitrines presque partout, néon rouge ou cyan par endroits
    vec3 lueurRue(vec3 P,vec3 N){float a=bruit(P.xz*.045+7.),b=bruit(P.xz*.03+31.);
      vec3 c=mix(vec3(1.,.66,.36),vec3(.86,.92,1.),smoothstep(.42,.6,b));c=mix(c,vec3(1.,.13,.12),smoothstep(.66,.8,a)*.8);c=mix(c,vec3(.1,.62,.8),smoothstep(.34,.22,a)*.7);
      return c*(exp(-max(P.y-2.5,0.)/5.5)*1.15+exp(-max(P.y,0.)/26.)*.12)*(.62-.38*N.y);}
  `;

  const FACADE_V = 'attribute vec2 cel;attribute vec4 win,par;varying vec3 vPos,vNo;varying vec2 vU,vCel;varying vec4 vWin,vPar;\n';
  const FACADE_F = `
    uniform float uT;uniform sampler2D atlas;varying vec3 vPos,vNo;varying vec2 vU,vCel;varying vec4 vWin,vPar;
    ${COMMUN}
    float gVerre,gRug;vec3 gPiece,gTilt;
    vec4 image(vec2 c,vec2 q,vec2 dx,vec2 dy){q=clamp(q,.012,.988);vec2 k=vec2(.125,.25);return texture2DGradEXT(atlas,vec2((c.x+q.x)*k.x,1.-(c.y+1.-q.y)*k.y),dx*k,dy*k);}
    // Pièce vue à travers la fenêtre : p = point d'entrée en mètres, d = rayon (z vers l'intérieur), T = taille (l, h, p)
    vec3 piece(vec2 id,vec2 p,vec3 d,vec2 T,float bureau,vec2 gx,vec2 gy,vec3 lum,vec3 h,vec3 h2,out float voile){
      float P=mix(3.4,6.4,h.x),bas=.1,haut=T.y-.28;p.y=clamp(p.y,bas+.02,haut-.02);
      vec3 s=vec3(d.x>0.?T.x-p.x:-p.x,d.y>0.?haut-p.y:bas-p.y,P)/(d+vec3(1e-5));float t=min(s.x,min(s.y,s.z));vec3 q=vec3(p,0.)+d*t;
      vec3 mur=bureau>.5?vec3(.74,.76,.78):mix(mix(vec3(.86,.78,.64),vec3(.66,.74,.72),h2.x),vec3(.78,.58,.55),step(.78,h2.y)),c;float cel=T.x/max(1.,floor(T.x/2.6+.3));
      vec3 lampe=vec3(T.x*.5,haut-.35,P*.5);float cl=1.;
      if(t==s.y){
        if(d.y>0.){c=vec3(.8);vec2 g=bureau>.5?abs(fract(q.xz/vec2(1.5,1.7))-.5)*vec2(1.5,1.7):vec2(length(q.xz-lampe.xz)-.1,0.);
          cl=1.+3.2*(1.-smoothstep(.16,.22,g.x))*(1.-smoothstep(.5,.56,g.y));}
        else c=bureau>.5?vec3(.3,.33,.38):mix(vec3(.42,.27,.16),vec3(.6,.55,.34),step(.6,h2.z))*(.85+.15*step(.08,fract(q.x*1.6)));}
      else if(t==s.x){c=mur*.86;float j=q.z/P;if(h2.z>.45&&j>.35&&j<.75&&q.y>1.2&&q.y<1.9)c=h2.zxy*.7;c*=1.-.35*step(q.y,.22);}
      else{vec2 e=vec2(fract(q.x/cel),(q.y-bas)/(haut-bas));vec4 m=image(vec2(floor(hasard(id+3.1)*4.)+bureau*4.,0.),e,gx,gy);c=mix(mur,m.rgb,m.a);}
      float dl=distance(q,lampe);c*=lum*cl*(.3+1.15/(1.+.45*dl*dl));
      // meubles au milieu de la pièce, puis une silhouette plus près de la vitre
      float tm=P*.52/d.z;if(tm<t){vec2 m=p+d.xy*tm;vec4 f=image(vec2(floor(hasard(id+floor(m.x/cel)+8.7)*4.)+bureau*4.,1.),vec2(fract(m.x/cel),(m.y-bas)/(haut-bas)),gx,gy);c=mix(c,f.rgb*lum*.75,f.a);}
      float ts=P*.24/d.z;if(ts<t&&h.y>.52){vec2 m=p+d.xy*ts;float i=floor(m.x/cel),x=fract(m.x/cel)+.07*sin(uT*.25+h.x*40.);vec4 f=image(vec2(floor(hasard(id+i+5.3)*8.),2.),vec2(x,(m.y-bas)/(haut-bas)),gx,gy);
        c=mix(c,f.rgb*lum*.4,f.a*step(hasard(id+i*7.7),.7));}
      // rideaux, stores vénitiens, voilage, papier : juste derrière la vitre
      vec2 r=p+d.xy*(.1/d.z);float x=r.x/T.x,k=h.z;voile=0.;vec3 tissu=mix(vec3(.9,.84,.74),h2,.28);
      if(bureau<.5){
        if(k<.42){float o=.08+.34*h2.y;float a=max(1.-smoothstep(o,o+.02,x),smoothstep(.98-o*.8,1.-o*.8,x));float pli=.62+.38*sin(r.x*42.+sin(r.y*2.)*.6);voile=a;tissu*=pli*.5;}
        else if(k<.55){voile=.82;tissu=vec3(.85,.8,.74)*(.4+.12*sin(r.x*36.));}
        else if(k<.64){vec2 g=abs(fract(r/vec2(.42,.5))-.5);voile=1.;float b=1.-smoothstep(.195,.205,max(g.x*.42,g.y*.5-.04));tissu=vec3(.95,.86,.66)*mix(.16,.6,b);}
      }else if(k<.45){float b=T.y*(.25+.65*h2.y);if(r.y>T.y-b){voile=.35+.6*step(.42,fract(r.y*13.));tissu=vec3(.72,.74,.76)*.45;}}
      return mix(c,tissu*lum,voile);
    }
    void facade(inout vec3 col){
      vec2 u=vU,fw=fwidth(vU)+1e-5,id=floor(u),f=u-id,m=u*vCel;vec3 N=normalize(vNo);
      vec4 mo=motif(vPar.y,m+vPar.x*37.,fw*vCel);gRug=mo.a;gVerre=0.;gPiece=vec3(0.);gTilt=vec3(0.);
      vec3 base=col*mo.rgb;float loin=smoothstep(.28,.62,max(fw.x,fw.y));
      if(vWin.x<1.){
        vec2 a=smoothstep(vWin.xy-fw*.6,vWin.xy+fw*.6,f)*(1.-smoothstep(vWin.zw-fw*.6,vWin.zw+fw*.6,f));
        float moy=(vWin.z-vWin.x)*(vWin.w-vWin.y),v=mix(a.x*a.y,moy,loin);
        float bureau=step(1.5,vPar.w),G=max(1.,vPar.w);vec2 rid=vec2(floor(u.x/G),id.y)+floor(vPar.x*91.)*vec2(13.,7.);
        vec3 h=hasard3(rid),h2=hasard3(rid+51.7);float et=hasard(vec2(id.y,vPar.x*77.));
        float al=step(hasard(rid+17.3),clamp(vPar.z*(.45+1.1*et),0.,.97));
        vec3 lum=h2.x<.42?vec3(1.,.66,.32):h2.x<.66?vec3(1.,.86,.66):h2.x<.86?vec3(.72,.88,1.):h2.x<.95?vec3(1.,.5,.2):vec3(.62,.95,.86);
        if(bureau>.5)lum=mix(vec3(.78,.9,1.),vec3(1.,.88,.7),step(.55,hasard(vec2(vPar.x*31.,floor(id.y*.34)))));
        lum*=.45+.75*h2.z;if(h2.y>.93)lum=vec3(.3,.5,1.)*(.4+.35*bruit(vec2(uT*5.,h.x*90.)));
        vec3 D=normalize(vPos-cameraPosition),Tg=normalize(vec3(N.z,0.,-N.x)),d=vec3(dot(D,Tg),D.y,max(.06,-dot(D,N)));
        vec2 gx=dFdx(vU)*2.,gy=dFdy(vU)*2.;float voile;vec3 I=piece(rid,vec2(fract(u.x/G)*G*vCel.x,f.y*vCel.y),d,vec2(G,1.)*vCel,bureau,gx,gy,lum,h,h2,voile);
        I=mix(I,lum*.42,smoothstep(.1,.34,max(fw.x,fw.y)));
        // une pièce éteinte garde un reste de lumière bleutée
        vec3 nuit=I*vec3(.02,.025,.034);vec3 J=mix(nuit,I,al);J=mix(J,mix(vec3(.0),vec3(.8,.78,.72)*.4,clamp(vPar.z*.75,0.,.7)),smoothstep(.5,1.2,max(fw.x,fw.y)));
        // châssis : bord et montant
        vec2 g=min(f-vWin.xy,vWin.zw-f)*vCel;float ch=1.-smoothstep(.045,.045+max(fw.x*vCel.x,fw.y*vCel.y),min(g.x,g.y));ch=max(ch,trait((f.x-(vWin.x+vWin.z)*.5)*vCel.x*.2,.006,fw.x*vCel.x*.2)*step(.4,vWin.z-vWin.x));ch*=1.-loin;
        float ombre=smoothstep(0.,.35,(vWin.w-f.y)*vCel.y)*.6+.4;
        gVerre=v*(1.-ch);gPiece=J*gVerre*mix(ombre,1.,loin);gTilt=(hasard3(rid+id.x*3.7)-.5)*vec3(.05,.03,.05);
        base=mix(base,vec3(.055,.06,.075),v*ch);base=mix(base,vec3(.02,.028,.045),gVerre);gRug=mix(gRug,.2,gVerre);
      }
      col=base;
    }
  `;

  const RELIEF_V = 'attribute vec4 aux,loc;attribute float wind,genre;uniform float uT;varying vec4 vAux;varying vec3 vPos,vNo;varying vec2 vM;varying float vId,vCreux;\nmat4 pose(){mat4 m=instanceMatrix;m[0][3]=0.;return m;}\n';
  const RELIEF_F = 'uniform float uT;varying vec4 vAux;varying vec3 vPos,vNo;varying vec2 vM;varying float vId,vCreux;\n' + COMMUN;

  let atlasT, pubT, matFacade, matRelief, matPub, matFeu;
  function matieres({ tex, JP, std, glow }) {
    if (matFacade) return;
    atlasT = tex(2048, 1024, dessinerAtlas); atlasT.anisotropy = 4;
    pubT = tex(2048, 1024, (g, w, h) => dessinerPubs(g, w, h, JP));
    if (document.fonts) document.fonts.load('60px "Dela Gothic One"', '霊線夜走祭麺極上音楽猫銀行月面旅行炭酸ドリフト').then(() => pubT.redraw()).catch(() => {});

    matFacade = std({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: .26, side: THREE.DoubleSide });
    matFacade.extensions = { derivatives: true, shaderTextureLOD: true };
    matFacade.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time; s.uniforms.atlas = { value: atlasT };
      s.vertexShader = FACADE_V + s.vertexShader.replace('#include <uv_vertex>', 'vPos=position;vNo=normal;vU=uv;vCel=cel;vWin=win;vPar=par;');
      s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '');
      s.fragmentShader = FACADE_F + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nfacade(diffuseColor.rgb);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRug;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=0.;')
        // un reflet trop vif de la lune éblouirait tout l'écran avec le halo
        .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.5));')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+gTilt*gVerre);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gPiece+diffuseColor.rgb*lueurRue(vPos,normalize(vNo))*(1.-gVerre);');
    };
    matFacade.customProgramCacheKey = () => 'facade-tokyo'; matFacade.defines = { ...matFacade.defines, USE_UV: '' };

    matRelief = std({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .45 }); matRelief.extensions = { derivatives: true };
    matRelief.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time;
      s.vertexShader = RELIEF_V + s.vertexShader
        .replace('#include <color_vertex>', `vAux=aux;vColor=color;
          #ifdef USE_INSTANCING_COLOR
          vColor*=mix(vec3(1.),instanceColor,aux.y);
          #endif
          vec3 ec=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)),pm=position*ec;
          vM=loc.xy+(abs(normal.y)>.7?pm.xz:abs(normal.x)>.7?pm.zy:pm.xy);vId=loc.z;vCreux=mix(.42,1.,smoothstep(-.32,.02,position.z))*mix(.6,1.,step(-.5,normal.y));vNo=normalize(mat3(instanceMatrix)*normal);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;if(wind!=0.){transformed.z+=wind*(sin(uT*1.9+ph+position.x*2.)+.4*sin(uT*4.3+ph+position.y*3.));transformed.x+=wind*.3*sin(uT*1.3+ph);}
          vPos=(pose()*vec4(transformed,1.)).xyz;if(abs(genre-instanceMatrix[0][3])>.5)transformed=vec3(0.);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition=modelViewMatrix*(pose()*vec4(transformed,1.));gl_Position=projectionMatrix*mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition=modelMatrix*(pose()*vec4(transformed,1.));');
      s.fragmentShader = RELIEF_F + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 mo=vec4(1.,1.,1.,vAux.z);if(vAux.y>.5&&vAux.x<.01)mo=motif(vId,vM,fwidth(vM));if(vAux.x<.01)diffuseColor.rgb*=mix(.5,1.,vAux.y)*vCreux;diffuseColor.rgb*=mo.rgb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mo.a;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAux.w;')
        .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.5));')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(vAux.x+lueurRue(vPos,normalize(vNo)));');
    };
    matRelief.customProgramCacheKey = () => 'relief-tokyo';

    // Panneaux publicitaires : écran à diodes qui change d'image de temps en temps
    matPub = glow('#ffffff', 1, { map: pubT });
    matPub.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time; s.vertexShader = 'varying vec3 vPos;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos=position;');
      s.fragmentShader = 'uniform float uT;varying vec3 vPos;\n' + s.fragmentShader.replace('#include <map_fragment>', `
        vec2 q=vUv*vec2(4.,2.),c=floor(q),e=q-c;float ph=uT/11.+fract(c.x*.377),n=floor(ph),pas=fract(ph);
        float bal=smoothstep(.0,.05,pas)*1.2-.1;float k=c.x+c.y*4.+n-step(bal,e.x);k=mod(k*3.,8.);vec2 r=(vec2(mod(k,4.),floor(k/4.))+clamp(e,.004,.996))/vec2(4.,2.);
        diffuseColor.rgb*=mapTexelToLinear(texture2DGradEXT(map,r,dFdx(vUv),dFdy(vUv))).rgb*(1.25+.5*exp(-900.*(e.x-bal)*(e.x-bal)))*(.95+.05*sin(vPos.y*3.-uT*7.));`);
    };
    matPub.extensions = { derivatives: true, shaderTextureLOD: true }; matPub.customProgramCacheKey = () => 'pub-tokyo';

    // Feux rouges d'obstacle : clignotement lent, décalé d'un immeuble à l'autre
    matFeu = glow('#ff2414', 5);
    matFeu.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time;
      s.vertexShader = 'uniform float uT;varying float vF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph=fract(uT*.42+fract(dot(instanceMatrix[3].xz,vec2(.0137,.0071)))*1.);vF=.12+smoothstep(.0,.12,ph)*smoothstep(.6,.42,ph);');
      s.fragmentShader = 'varying float vF;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=vF;');
    };
    matFeu.customProgramCacheKey = () => 'feu-tokyo';
  }

  /* ==================== images : intérieurs et publicités ==================== */
  // 8 colonnes x 4 lignes de 256 : murs du fond, meubles, silhouettes. Colonnes 0-3 : logements, 4-7 : bureaux et salles
  function dessinerAtlas(g) {
    const F = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, rond = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
    let graine = 7; const R = () => (graine = (graine * 16807) % 2147483647) / 2147483647, choix = a => a[Math.floor(R() * a.length)];
    const VIF = ['#c8543c', '#d9a441', '#4f7f8f', '#6b8f52', '#e8dcc0', '#7a5a86', '#d88a9a'];
    const livres = (x, y, w, h) => { for (let k = x; k < x + w - 5;) { const l = 4 + R() * 7, t = h * (.6 + R() * .38); F(k, y + h - t, l - 1, t, choix(VIF)); k += l; } };
    const etagere = (x, y, w, h, n) => { F(x, y, w, h, '#5a3d28'); for (let i = 0; i < n; i++) { const e = h / n; F(x + 5, y + i * e + 5, w - 10, e - 8, '#2e1e14'); livres(x + 6, y + i * e + 6, w - 12, e - 9); } };
    const cadre = (x, y, w, h, c) => { F(x, y, w, h, '#2a2320'); F(x + 5, y + 5, w - 10, h - 10, c); F(x + 12, y + h * .55, w - 24, h * .28, '#ffffff66'); };
    const dans = (c, l, f) => { g.save(); g.translate(c * 256, l * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); f(); g.restore(); };
    g.clearRect(0, 0, 2048, 1024);
    // murs du fond
    dans(0, 0, () => { etagere(14, 70, 92, 186, 5); cadre(136, 78, 86, 60, '#4c7fa0'); });
    dans(1, 0, () => { F(150, 62, 78, 194, '#6e4a30'); F(158, 70, 62, 186, '#8a6040'); rond(166, 166, 4, 4, '#e8c56a'); cadre(28, 84, 50, 70, '#b8604a'); cadre(88, 92, 40, 52, '#d8b45a'); });
    dans(2, 0, () => { F(0, 90, 256, 62, '#a9b0ac'); F(10, 60, 236, 46, '#c9a878'); for (let i = 0; i < 5; i++) F(12 + i * 47, 62, 44, 42, '#dcc090'); F(0, 160, 256, 96, '#b98f60'); F(0, 156, 256, 8, '#eee7da'); F(180, 60, 60, 196, '#d9dde0'); F(184, 120, 52, 3, '#8a9096'); });
    dans(3, 0, () => { F(20, 60, 100, 196, '#d8cba6'); F(136, 60, 100, 196, '#d8cba6'); g.strokeStyle = '#5a4028'; g.lineWidth = 4; for (const x of [20, 136]) for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(x + i * 25, 60); g.lineTo(x + i * 25, 256); g.moveTo(x, 60 + i * 49); g.lineTo(x + 100, 60 + i * 49); g.stroke(); } });
    dans(4, 0, () => { F(20, 66, 150, 92, '#f4f6f8'); g.strokeStyle = '#3a6ad0'; g.lineWidth = 4; g.beginPath(); g.moveTo(34, 140); g.lineTo(70, 110); g.lineTo(100, 122); g.lineTo(150, 80); g.stroke(); F(196, 80, 50, 176, '#8a94a0'); for (let i = 0; i < 4; i++) F(200, 86 + i * 42, 42, 36, '#a9b3bd'); });
    dans(5, 0, () => { etagere(10, 78, 236, 178, 4); });
    dans(6, 0, () => { F(0, 40, 256, 216, '#3a1f4a'); F(30, 70, 196, 100, '#0d1020'); const q = g.createLinearGradient(30, 70, 226, 170); q.addColorStop(0, '#ff4fa0'); q.addColorStop(1, '#3fd0ff'); g.fillStyle = q; g.fillRect(38, 78, 180, 84); rond(128, 120, 30, 30, '#ffffffaa'); });
    dans(7, 0, () => { for (let i = 0; i < 4; i++) { F(6 + i * 63, 64, 56, 192, '#5c6672'); for (let j = 0; j < 5; j++) { F(10 + i * 63, 70 + j * 36, 48, 26, '#2b333d'); F(14 + i * 63, 80 + j * 36, 6, 4, choix(['#5f5', '#fb4', '#5cf'])); } } });
    // meubles détourés
    const lampe = (x, y) => { F(x - 2, y, 4, 256 - y, '#2a2320'); g.fillStyle = '#ffe9b8'; g.beginPath(); g.moveTo(x - 12, y - 30); g.lineTo(x + 12, y - 30); g.lineTo(x + 22, y + 4); g.lineTo(x - 22, y + 4); g.fill(); };
    const plante = (x, y, s) => { F(x - 12 * s, y - 26 * s, 24 * s, 26 * s, '#c9c2b4'); g.strokeStyle = '#3f7a45'; g.lineWidth = 7 * s; g.lineCap = 'round'; for (let i = 0; i < 9; i++) { const a = -2.7 + i * .28; g.beginPath(); g.moveTo(x, y - 26 * s); g.quadraticCurveTo(x + Math.cos(a) * 20 * s, y - 70 * s, x + Math.cos(a) * 46 * s, y - 30 * s + Math.sin(a) * 60 * s); g.stroke(); } };
    dans(0, 1, () => { F(24, 176, 150, 50, '#7a4f58'); F(16, 192, 20, 48, '#8d5c66'); F(164, 192, 20, 48, '#8d5c66'); F(34, 200, 130, 26, '#9a6872'); rond(62, 186, 17, 14, '#d9a441'); lampe(214, 130); });
    dans(1, 1, () => { F(40, 196, 176, 9, '#8a5f3c'); F(48, 205, 8, 51, '#6a4528'); F(200, 205, 8, 51, '#6a4528'); for (const x of [70, 180]) { F(x - 16, 176, 6, 80, '#4a3020'); F(x - 16, 214, 32, 6, '#4a3020'); } rond(128, 188, 14, 8, '#e8e0d0'); F(126, 0, 3, 92, '#222'); rond(128, 100, 26, 16, '#ffe2a0'); });
    dans(2, 1, () => { F(30, 190, 190, 36, '#dfe4ea'); F(30, 214, 190, 34, '#5f7690'); F(22, 150, 12, 98, '#6b4a30'); rond(60, 188, 26, 11, '#fff'); plante(226, 256, .8); });
    dans(3, 1, () => { F(36, 214, 140, 42, '#4a3a30'); F(46, 132, 120, 78, '#101318'); F(51, 137, 110, 68, '#5fa8e0'); F(51, 172, 110, 33, '#3f7f58'); plante(214, 256, 1); });
    const poste = (x, c) => { F(x, 196, 112, 7, '#c9ced4'); F(x + 6, 203, 6, 53, '#7a828a'); F(x + 100, 203, 6, 53, '#7a828a'); F(x + 24, 152, 56, 36, '#15181d'); F(x + 27, 155, 50, 30, c); F(x + 48, 188, 8, 8, '#15181d'); F(x + 34, 206, 40, 34, '#2d3540'); };
    dans(4, 1, () => { poste(8, '#8fd0ff'); poste(134, '#d8f0ff'); });
    dans(5, 1, () => { poste(70, '#b9e8c8'); plante(226, 256, .9); });
    dans(6, 1, () => { F(0, 190, 256, 66, '#4a2438'); F(0, 184, 256, 10, '#ff8a4a'); for (let i = 0; i < 9; i++) { F(14 + i * 27, 158, 9, 27, choix(['#5fd0a0', '#ffd060', '#ff6a8a', '#70b0ff'])); F(17 + i * 27, 148, 3, 12, '#ddd'); } });
    dans(7, 1, () => { F(20, 192, 216, 9, '#b98f60'); for (let i = 0; i < 4; i++) { F(28 + i * 54, 164, 34, 92, '#333c48'); } });
    // silhouettes
    const homme = (x, y, s, c, peau, bras) => { rond(x, y, 11 * s, 14 * s, peau); rond(x, y - 6 * s, 12 * s, 10 * s, '#17120f'); g.fillStyle = c; g.beginPath(); g.moveTo(x - 24 * s, y + 80 * s); g.quadraticCurveTo(x - 28 * s, y + 18 * s, x, y + 14 * s); g.quadraticCurveTo(x + 28 * s, y + 18 * s, x + 24 * s, y + 80 * s); g.fill(); F(x - 17 * s, y + 76 * s, 15 * s, 90 * s, '#20242e'); F(x + 2 * s, y + 76 * s, 15 * s, 90 * s, '#20242e'); if (bras) { g.strokeStyle = c; g.lineWidth = 11 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 20 * s, y + 28 * s); g.lineTo(x + 34 * s, y + 48 * s); g.lineTo(x + 14 * s, y + 8 * s); g.stroke(); } };
    ['#3f5f8a', '#a04a4a', '#e0dcd0', '#4a4f5a', '#5a7a55', '#d8a0b0', '#2d3340', '#b98a4a'].forEach((c, i) => dans(i, 2, () => { homme(88 + (i % 3) * 30, 106 + (i % 4) * 6, .98, c, '#c99878', i % 2); if (i % 3 === 1) homme(180, 114, .92, '#5a5f70', '#d8a888', 0); if (i === 6) plante(200, 256, 1); }));
  }

  // 4 x 2 affiches inventées
  function dessinerPubs(g, W, H, JP) {
    const F = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, rond = (x, y, a, b, c, t = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, t, 0, 7); g.fill(); };
    const fond = (a, b) => { const q = g.createLinearGradient(0, 0, 512, 512); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, 512, 512); };
    const txt = (t, x, y, s, c, f = JP) => { g.font = `${s}px ${f}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y, 490); }, LAT = '"Saira Condensed","Arial Narrow",sans-serif';
    const P = [
      () => { fond('#ff1f7a', '#3a0a7a'); for (let i = 0; i < 9; i++) { g.strokeStyle = `hsla(${190 + i * 14},100%,65%,.9)`; g.lineWidth = 10; g.beginPath(); g.moveTo(0, 400 - i * 16); g.bezierCurveTo(180, 420 - i * 34, 330, 250 - i * 6, 512, 300 - i * 28); g.stroke(); } txt('GHOSTLINE', 256, 110, 104, '#fff', '800 104px ' + LAT); txt('夜走祭', 256, 440, 100, '#fff36b'); },
      () => { fond('#ffb01f', '#e0281a'); rond(256, 330, 190, 70, '#7a1410'); rond(256, 300, 190, 72, '#f6e8d0'); rond(256, 300, 162, 56, '#d98a3a'); g.strokeStyle = '#ffe9a0'; g.lineWidth = 9; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(130 + i * 30, 306); g.quadraticCurveTo(150 + i * 26, 250 + (i % 3) * 20, 190 + i * 24, 320); g.stroke(); } rond(330, 290, 42, 28, '#fff'); rond(332, 290, 19, 16, '#ff9a1a'); F(150, 240, 60, 56, '#1f3a28'); txt('極上麺', 256, 110, 140, '#fff'); },
      () => { fond('#06d0ff', '#0a2a9a'); g.save(); g.translate(150, 262); g.rotate(-.2); F(-62, -160, 124, 320, '#f3fbff'); F(-62, -90, 124, 170, '#ff2d95'); rond(0, -160, 62, 14, '#c9d6e0'); txt('泡', 0, -6, 110, '#fff'); g.restore(); for (let i = 0; i < 40; i++) rond(20 + (i * 97) % 480, 30 + (i * 173) % 460, 4 + i % 9, 4 + i % 9, '#ffffff66'); txt('炭酸', 370, 190, 130, '#fff'); txt('KIRA SODA', 372, 330, 60, '#fff36b', '800 62px ' + LAT); },
      () => { fond('#101426', '#2a1550'); rond(256, 190, 128, 128, '#ffe9b0'); rond(206, 160, 26, 22, '#e6c98a'); rond(300, 230, 34, 28, '#e6c98a'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(110, 330); g.lineTo(420, 120); g.lineTo(330, 300); g.fill(); txt('月面旅行', 256, 420, 112, '#7ff4ff'); },
      () => { fond('#1fd98a', '#0a5a6a'); rond(256, 300, 150, 130, '#fff'); for (const s of [-1, 1]) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(256 + s * 140, 270); g.lineTo(256 + s * 130, 120); g.lineTo(256 + s * 40, 190); g.fill(); rond(256 + s * 58, 286, 20, 28, '#12202a'); rond(256 + s * 52, 276, 7, 9, '#fff'); rond(256 + s * 96, 334, 24, 14, '#ff9ab0'); } rond(256, 326, 13, 9, '#ff5f8f'); txt('猫銀行', 256, 62, 100, '#fff'); txt('NEKO BANK', 256, 470, 50, '#fff', '800 54px ' + LAT); },
      () => { fond('#0a0a14', '#28104a'); for (let i = 0; i < 26; i++) { const h = 40 + Math.abs(Math.sin(i * 1.3) * Math.cos(i * .41)) * 270; F(24 + i * 18, 290 - h / 2, 11, h, `hsl(${180 + i * 6},100%,60%)`); } txt('音楽', 256, 80, 100, '#fff'); txt('NEON WAVE 88.8', 256, 460, 60, '#ff5fb0', '800 62px ' + LAT); },
      () => { fond('#ff5a1a', '#1a0a20'); g.fillStyle = '#0c0c14'; g.beginPath(); g.moveTo(40, 350); g.quadraticCurveTo(60, 290, 150, 280); g.quadraticCurveTo(220, 210, 320, 214); g.quadraticCurveTo(390, 220, 420, 284); g.quadraticCurveTo(480, 292, 482, 350); g.fill(); rond(136, 350, 40, 40, '#333'); rond(392, 350, 40, 40, '#333'); rond(136, 350, 22, 22, '#ccd'); rond(392, 350, 22, 22, '#ccd'); F(440, 306, 40, 12, '#ff2222'); F(44, 312, 34, 12, '#fff8d0'); txt('ドリフト', 256, 110, 120, '#fff'); txt('GHOST TYRES', 256, 450, 66, '#ffe14a', '800 70px ' + LAT); },
      () => { fond('#ffd9ec', '#ff7ab8'); for (let i = 0; i < 26; i++) { const x = (i * 149) % 512, y = (i * 211) % 512; for (let k = 0; k < 5; k++) rond(x + Math.cos(k * 1.257) * 13, y + Math.sin(k * 1.257) * 13, 11, 8, '#ffffffcc', k * 1.257); } F(196, 170, 120, 200, '#fff'); F(226, 120, 60, 54, '#d8a24a'); txt('霊', 256, 270, 96, '#d0206a'); txt('SAKURA MIST', 256, 440, 66, '#a0104a', '800 68px ' + LAT); },
    ];
    P.forEach((f, i) => { g.save(); g.translate(i % 4 * 512, Math.floor(i / 4) * 512); g.beginPath(); g.rect(0, 0, 512, 512); g.clip(); f(); g.restore(); });
  }

  /* ==================== modules en relief ==================== */
  // Repère d'un module : x le long du mur, y vers le haut, z vers la rue ; z = 0 nu du mur, z = -0,3 vitrage.
  const facettes = q => { const p = []; for (const [a, b, c, d] of q) { p.push(...a, ...b, ...c); if (d) p.push(...a, ...c, ...d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; };
  // pavé sans les faces citées (f avant, b arrière, g gauche, d droite, h haut, s bas)
  function bloc(x0, x1, y0, y1, z0, z1, sans = 'b') {
    const F = { f: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], b: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], g: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], d: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], h: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], s: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] };
    return facettes(Object.keys(F).filter(k => !sans.includes(k)).map(k => F[k]));
  }
  // barre entre deux points, section carrée
  function barre(a, b, e) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(e * .7, e * .7, d.length(), 4, 1, true); return g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }
  const tube = (r, h, x, y, z, n = 10, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n).translate(x, y + h / 2, z);

  // Fenêtres en fraction du module : [x0, y0, x1, y1]
  const WIN = { cadre: [.17, .26, .83, .82], arche: [.2, .24, .8, .87], porte: [.07, .03, .93, .8], rideau: [.03, .27, .97, .98], ruban: [.0, .33, 1, .8], grille: [.13, .13, .87, .9], capsule: [.05, .05, .95, .95], loin: [.12, .24, .88, .82], fente: [.3, .04, .7, .97] };
  // Mur percé : anneau de façade et tableaux
  function perce([a, b, c, d], zb = -.3) {
    const x = [-BAIE / 2, (a - .5) * BAIE, (c - .5) * BAIE, BAIE / 2], y = [0, b * ETAGE, d * ETAGE, ETAGE], P = (i, j, z = 0) => [x[i], y[j], z];
    return facettes([[P(0, 0), P(3, 0), P(3, 1), P(0, 1)], [P(0, 2), P(3, 2), P(3, 3), P(0, 3)], [P(0, 1), P(1, 1), P(1, 2), P(0, 2)], [P(2, 1), P(3, 1), P(3, 2), P(2, 2)],
      [P(1, 1), P(1, 1, zb), P(1, 2, zb), P(1, 2)], [P(2, 1, zb), P(2, 1), P(2, 2), P(2, 2, zb)], [P(1, 1), P(2, 1), P(2, 1, zb), P(1, 1, zb)], [P(1, 2, zb), P(2, 2, zb), P(2, 2), P(1, 2)]]);
  }
  const bords = ([a, b, c, d]) => [(a - .5) * BAIE, b * ETAGE, (c - .5) * BAIE, d * ETAGE];
  const MUR = { tint: 1 }, ALU = { rough: .35, metal: .6 }, FER = { rough: .5, metal: .5 };
  function chassis(win, n = 2, traverse = .72) {
    const [x0, y0, x1, y1] = bords(win), e = .05, g = [bloc(x0, x1, y0, y0 + e, -.3, -.22, 'bgds'), bloc(x0, x1, y1 - e, y1, -.3, -.22, 'bgdh'), bloc(x0, x0 + e, y0, y1, -.3, -.22, 'bhsg'), bloc(x1 - e, x1, y0, y1, -.3, -.22, 'bhsd')];
    for (let i = 1; i < n; i++) { const x = x0 + (x1 - x0) * i / n; g.push(bloc(x - .035, x + .035, y0, y1, -.3, -.2, 'bhs')); }
    if (traverse) { const y = y0 + (y1 - y0) * traverse; g.push(bloc(x0, x1, y - .025, y + .025, -.3, -.22, 'bgd')); }
    return g;
  }
  const FORMES = {
    cadre() {
      const [x0, y0, x1, y1] = bords(WIN.cadre), e = .11;
      return [[perce(WIN.cadre), '#fff', MUR], [[bloc(x0 - e, x1 + e, y1, y1 + e * 1.5, 0, .09), bloc(x0 - e, x0, y0, y1, 0, .07, 'bhs'), bloc(x1, x1 + e, y0, y1, 0, .07, 'bhs'), bloc(x0 - .16, x1 + .16, y0 - .12, y0, -.3, .16)], '#a9a6b4', { rough: .7 }], [chassis(WIN.cadre), '#2a2d38', ALU]];
    },
    // fenêtre cintrée : claveaux, clef, appui sur consoles
    arche() {
      const [x0, y0, x1, y1] = bords(WIN.arche), r = (x1 - x0) / 2, f = .52, ya = y1 - f, X = BAIE / 2, N = 8, arc = (k, e = 0) => { const a = PI - k / N * PI; return [Math.cos(a) * (r + e), ya + Math.sin(a) * (f + e)]; }, q = [], z = -.3;
      q.push([[-X, 0, 0], [X, 0, 0], [X, y0, 0], [-X, y0, 0]], [[-X, y0, 0], [x0, y0, 0], [x0, ya, 0], [-X, ya, 0]], [[x1, y0, 0], [X, y0, 0], [X, ya, 0], [x1, ya, 0]]);
      q.push([[x0, y0, 0], [x0, y0, z], [x0, ya, z], [x0, ya, 0]], [[x1, y0, z], [x1, y0, 0], [x1, ya, 0], [x1, ya, z]], [[x0, y0, 0], [x1, y0, 0], [x1, y0, z], [x0, y0, z]]);
      const cl = [], h = k => k <= 1 ? [-X, ya + (ETAGE - ya) * k] : k >= N - 1 ? [X, ya + (ETAGE - ya) * (N - k)] : [-X + 2 * X * (k - 1) / (N - 2), ETAGE];
      for (let k = 0; k < N; k++) {
        const a = arc(k), b = arc(k + 1), u = h(k), v = h(k + 1); q.push([[...a, 0], [...b, 0], [...v, 0], [...u, 0]], [[...a, z], [...b, z], [...b, 0], [...a, 0]]);
        const A = arc(k + .06, .02), B = arc(k + .94, .02), C = arc(k + .94, .26), D = arc(k + .06, .26); cl.push([[...A, .07], [...B, .07], [...C, .07], [...D, .07]], [[...D, .07], [...C, .07], [...C, 0], [...D, 0]]);
      }
      return [[facettes(q), '#fff', MUR], [[facettes(cl), bloc(-.12, .12, y1 - .02, y1 + .36, 0, .14), bloc(x0 - .2, x1 + .2, y0 - .13, y0, -.3, .2), bloc(x0 - .05, x0 + .1, y0 - .36, y0 - .13, 0, .12), bloc(x1 - .1, x1 + .05, y0 - .36, y0 - .13, 0, .12)], '#b9b0ae', { rough: .75 }], [chassis(WIN.arche, 2, .5), '#e6e0d6', { rough: .6 }]];
    },
    // balcon à barreaux : le mur est en retrait, la dalle avance
    balcon() {
      const g = []; for (let i = 0; i < 15; i++) g.push(tube(.013, .98, -1.3 + i * .186, .12, 1.3, 4)); const [x0, y0, x1, y1] = bords(WIN.porte);
      return [[perce(WIN.porte), '#fff', MUR], [[bloc(-1.4, 1.4, -.14, .1, 0, 1.38), bloc(-1.4, -1.33, .1, 2.5, 0, 1.2, 'bs')], '#fff', MUR], [bloc(-1.4, 1.4, -.2, -.14, 1.26, 1.38, 'bh'), '#6d6a78'], [[...g, bloc(-1.4, 1.4, 1.08, 1.14, 1.26, 1.34, ''), bloc(-1.4, 1.4, .14, .18, 1.28, 1.32, '')], '#3a3d4a', FER], [[...chassis(WIN.porte, 2, 0), bloc(x0, x1, y1, y1 + .1, 0, .06)], '#c9ccd4', ALU]];
    },
    // balcon à garde-corps plein, vitrage dépoli en haut
    parapet() {
      return [[perce(WIN.porte), '#fff', MUR], [[bloc(-1.4, 1.4, -.14, .1, 0, 1.25), bloc(-1.38, 1.38, -.18, .82, 1.25, 1.38, ''), bloc(-1.4, -1.33, .1, 2.5, 0, 1.2, 'bs')], '#fff', MUR], [[bloc(-1.38, 1.38, 1.14, 1.2, 1.27, 1.36, ''), bloc(-1.38, -1.34, .82, 1.14, 1.3, 1.34, 'hs'), bloc(-.02, .02, .82, 1.14, 1.3, 1.34, 'hs')], '#c9ccd4', ALU], [bloc(-1.34, 1.34, .84, 1.13, 1.31, 1.33, 'ghsd'), '#5f7f96', { rough: .15, metal: .3, em: .12 }], [chassis(WIN.porte, 3, 0), '#c9ccd4', ALU]];
    },
    // mur-rideau : allège vitrée, raidisseur vertical en ailette, traverse
    rideau() {
      return [[bloc(-1.4, 1.4, 0, .82, -.3, -.1, 'bgds'), '#fff', { tint: 1, rough: .25, metal: .3 }], [[bloc(-1.4, 1.4, .8, .9, -.3, .04, 'bgd'), bloc(-1.4, 1.4, 3.1, 3.2, -.3, .04, 'bgd'), bloc(-1.45, -1.37, 0, 3.2, -.3, .2, 'bhs'), bloc(-.02, .02, .9, 3.1, -.3, -.12, 'bhs'), bloc(-1.4, 1.4, 2.5, 2.54, -.3, -.14, 'bgd')], '#8f96a8', ALU]];
    },
    // bandeaux filants, brise-soleil à lames
    ruban() {
      const y = WIN.ruban[1] * ETAGE, h = WIN.ruban[3] * ETAGE, lames = [0, 1].map(i => bloc(-1.4, 1.4, h - .04 + i * .17, h + i * .17, -.02, .42 - i * .06, 'bgd'));
      return [[[bloc(-1.4, 1.4, 0, y, -.3, 0, 'bgds'), bloc(-1.4, 1.4, h, 3.2, -.3, 0, 'bgdh')], '#fff', MUR], [[bloc(-1.4, 1.4, y, y + .07, -.3, .1, 'bgd'), ...lames, bloc(-1.4, -1.36, h - .05, h + .3, 0, .42, 'b')], '#9a9fb0', ALU], [[bloc(-1.43, -1.37, y, h, -.3, -.16, 'bhs'), bloc(-.03, .03, y, h, -.3, -.2, 'bhs')], '#23262f', ALU]];
    },
    // casier de béton profond aux joues biaises
    grille() {
      const [x0, y0, x1, y1] = bords(WIN.grille), X = 1.4, Y = 3.2, e = .16, z = .35, b = -.3, A = [[-X + e, e], [X - e, e], [X - e, Y - e], [-X + e, Y - e]], B = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], O = [[-X, 0], [X, 0], [X, Y], [-X, Y]], q = [];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q.push([[...O[i], z], [...O[j], z], [...A[j], z], [...A[i], z]], [[...A[i], z], [...A[j], z], [...B[j], b], [...B[i], b]]); }
      return [[facettes(q), '#fff', MUR], [chassis(WIN.grille, 2, 0), '#23262f', ALU]];
    },
    // capsule d'habitation : cube chanfreiné, hublot, écoutille
    capsule() {
      const X = 1.28, y0 = .16, y1 = 3.04, z = 1.25, c = .2, N = 12, ym = 1.62, q = [], bo = [], A = (e, zz) => [[-X + e, y0 + e, zz], [X - e, y0 + e, zz], [X - e, y1 - e, zz], [-X + e, y1 - e, zz]], a = A(0, 0), b = A(0, z - c), f = A(c, z);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q.push([a[i], a[j], b[j], b[i]], [b[i], b[j], f[j], f[i]]); }
      const cer = (k, r, zz) => { const t = k / N * 2 * PI - PI * .75; return [Math.cos(t) * r, ym + Math.sin(t) * r, zz]; }, carre = k => { const s = Math.floor(k / 3) % 4, t = k / 3 - Math.floor(k / 3), p = f[s], n = f[(s + 1) % 4]; return p.map((v, i) => v + (n[i] - v) * t); };
      for (let k = 0; k < N; k++) { q.push([carre(k), carre(k + 1), cer(k + 1, .86, z), cer(k, .86, z)]); const p = [[.86, z], [.86, z + .09], [.76, z + .09], [.72, z - .18]]; for (let i = 0; i < 3; i++) bo.push([cer(k, p[i][0], p[i][1]), cer(k + 1, p[i][0], p[i][1]), cer(k + 1, p[i + 1][0], p[i + 1][1]), cer(k, p[i + 1][0], p[i + 1][1])]); }
      return [[facettes(q), '#fff', MUR], [facettes(bo), '#5a6070', ALU], [[bloc(-X + .1, -X + .5, y1, y1 + .14, .3, .7), bloc(X - .02, X + .06, y0 + .3, y1 - .3, .3, .7)], '#77798a', FER]];
    },
    // version allégée des fenêtres pour les étages hauts et les murs de côté
    simple() { const [x0, y0, x1] = bords(WIN.cadre); return [[perce(WIN.cadre), '#fff', MUR], [bloc(x0 - .1, x1 + .1, y0 - .1, y0, 0, .12), '#a9a6b4']]; },
    // mur aveugle avec petite fenêtre haute et bouche d'aération
    plein() { const g = []; for (let i = 0; i < 4; i++) g.push(bloc(.62, .98, 2.2 + i * .09, 2.24 + i * .09, 0, .08, 'b')); return [[bloc(-1.4, 1.4, 0, 3.2, -.3, 0, 'bgdhs'), '#fff', MUR], [[bloc(-.5, .1, 1.7, 2.4, 0, .06)], '#a9a6b4'], [bloc(-.44, .04, 1.76, 2.34, .05, .065, 'bgdhs'), '#e8b878', { em: .28 }], [g, '#6a6874', FER]]; },
    // corniche à denticules
    corniche() { const d = []; for (let i = 0; i < 6; i++) d.push(bloc(-1.3 + i * .47, -1.06 + i * .47, .1, .34, 0, .3)); return [[[bloc(-1.4, 1.4, -.12, .1, 0, .14, 'bgd'), ...d, bloc(-1.4, 1.4, .34, .52, -.1, .44, 'b'), bloc(-1.4, 1.4, .52, .66, -.1, .54, 'b')], '#c2b9b6', { rough: .75 }]]; },
    // garde-corps de toit, 2,8 m
    rambarde() { const g = [0, 1].map(i => bloc(-1.4, 1.4, .5 + i * .5, .55 + i * .5, -.02, .03, 'gds')); for (const x of [-1.38, 0]) g.push(bloc(x - .02, x + .02, 0, 1.05, -.02, .02, 'bhs')); return [[g, '#8d92a2', ALU]]; },
    clim() {
      const pales = [0, 1, 2, 3].map(i => facettes([[[0, 0, 0], [.05, .2, 0], [-.07, .22, .02]]]).rotateZ(i * PI / 2).translate(-.13, .36, .325)), grille = [new THREE.RingGeometry(.19, .215, 10).translate(-.13, .36, .37)];
      return [[[bloc(-.45, .45, .06, .68, .02, .33, ''), bloc(.2, .42, .16, .58, .33, .35)], '#c8c9d0', { rough: .55 }], [new THREE.CircleGeometry(.255, 14).translate(-.13, .36, .335), '#12131a'], [pales.map(p => p.translate(0, 0, .015)), '#8a8c98'], [grille, '#e4e4ea', ALU], [[bloc(-.4, -.34, -.12, .06, 0, .36, ''), bloc(.34, .4, -.12, .06, 0, .36, ''), barre([.45, .2, .1], [.62, .2, .05], .04), barre([.62, .2, .05], [.62, -.7, .05], .04)], '#5c5e6a', FER]];
    },
    // perche et linge qui bouge
    linge() {
      const L = [[barre([-1.25, 2.02, .85], [1.25, 2.02, .85], .025), '#d8dbe2', ALU]], deux = q => { const f = facettes(q), d = facettes(q.map(p => [...p].reverse())); return [f, d]; };
      const haut = x => deux([[[x - .2, 1.42, .85], [x + .2, 1.42, .85], [x + .2, 1.98, .85], [x - .2, 1.98, .85]], [[x - .42, 1.72, .87], [x - .2, 1.64, .86], [x - .2, 1.96, .85], [x - .36, 1.98, .85]], [[x + .2, 1.64, .86], [x + .42, 1.72, .87], [x + .36, 1.98, .85], [x + .2, 1.96, .85]]]);
      const bas = x => deux([[[x - .17, 1.12, .87], [x - .03, 1.12, .87], [x + .0, 2, .85], [x - .18, 2, .85]], [[x + .03, 1.12, .84], [x + .17, 1.12, .84], [x + .18, 2, .85], [x, 2, .85]]]), drap = (x, l, h) => deux([[[x - l / 2, 2.02 - h, .86], [x + l / 2, 2.02 - h, .84], [x + l / 2, 2.02, .85], [x - l / 2, 2.02, .85]]]);
      return [...L, [haut(-.85), '#fff', { tint: 1, wind: .05, em: .02 }], [bas(-.2), '#3c4a68', { wind: .05 }], [drap(.3, .4, .55), '#e6e0d4', { wind: .05 }], [haut(.92), '#c9ccd6', { wind: .05 }]];
    },
    // descente d'eau et gaines, un étage
    tuyau() { return [[[[.07, -.14, .12], [.045, .04, .09], [.045, .16, .09]].map(([e, x, z]) => new THREE.CylinderGeometry(e, e, 3.2, 4, 1, true).translate(x, 1.6, z)), '#8d8a96', { rough: .5 }], [[bloc(-.26, .24, .5, .56, 0, .2), bloc(-.26, .24, 2.2, 2.26, 0, .2)], '#4c4c58', FER]]; },
    // escalier de secours : deux volées par étage, palier, garde-corps
    escalier() {
      const g = [], f = [], X = 1.75, vol = (x0, x1, y0, z0) => { const n = 9, s = Math.sign(x1 - x0); for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + 1.6 * (i + 1) / n; g.push(bloc(Math.min(x, x + s * .24), Math.max(x, x + s * .24), y - .03, y, z0, z0 + .52, '')); } for (const z of [z0, z0 + .52]) { g.push(barre([x0, y0, z], [x1, y0 + 1.6, z], .06)); f.push(barre([x0, y0 + 1, z], [x1, y0 + 2.6, z], .035)); for (let i = 0; i <= 3; i++) { const u = i / 3, x = x0 + (x1 - x0) * u, y = y0 + 1.6 * u; f.push(barre([x, y, z], [x, y + 1, z], .025)); } } };
      vol(-X + .7, X - .7, 0, .68); vol(X - .7, -X + .7, 1.6, .1);
      g.push(bloc(-X, -X + .75, -.05, 0, 0, 1.24, ''), bloc(X - .75, X, 1.55, 1.6, 0, 1.24, '')); for (const [x, y] of [[-X, 0], [X, 1.6]]) { f.push(barre([x, y + 1, .04], [x, y + 1, 1.22], .035), barre([x, y + .5, .04], [x, y + .5, 1.22], .025)); } for (const x of [-X, X]) g.push(bloc(x - .035, x + .035, 0, 3.2, 1.18, 1.25, 'hs'));
      return [[g, '#6b6876', { rough: .6, metal: .35 }], [f, '#8a4a52', FER]];
    },
    // auvent de toile rayée
    store() {
      const a = [], b = [], n = 8; for (let i = 0; i < n; i++) { const x = -1.05 + i * 2.1 / n, y = x + 2.1 / n, L = i % 2 ? b : a; L.push([[x, 0, .8], [y, 0, .8], [y, .5, .02], [x, .5, .02]], [[y, 0, .8], [x, 0, .8], [x, .5, .02], [y, .5, .02]], [[x, -.16, .8], [y, -.16, .8], [y, 0, .8], [x, 0, .8]]); }
      return [[facettes(a), '#fff', { tint: 1, em: .05 }], [facettes(b), '#e6e0d4'], [[barre([-1, 0, .78], [-1, -.1, .02], .025), barre([1, 0, .78], [1, -.1, .02], .025)], '#8d92a2', ALU]];
    },
    // jardinière fleurie
    jardin() { const g = [], f = []; for (let i = 0; i < 7; i++) { const x = -1.08 + i * .36, y = .34 + (i * 7 % 5) * .05; g.push(new THREE.IcosahedronGeometry(.23 + (i * 3 % 4) * .035, 0).translate(x, y, .2 + (i % 2) * .08)); if (i % 2) f.push(new THREE.OctahedronGeometry(.07).translate(x + .05, y + .2, .33)); } return [[bloc(-1.25, 1.25, 0, .3, 0, .42, ''), '#8a6a58'], [g, '#2f6b3f', { wind: .012 }], [f, '#ff7ab0', { em: .15 }]]; },
    // volet roulant à demi baissé
    volet() { const g = [], [x0, , x1, y1] = bords(WIN.cadre); for (let i = 0; i < 8; i++) g.push(bloc(x0 + .03, x1 - .03, y1 - .2 - i * .12, y1 - .1 - i * .12, -.2, -.13, 'bgd')); return [[g, '#a8a6b2', { rough: .5 }], [bloc(x0 - .02, x1 + .02, y1 - .12, y1 + .1, -.2, .13), '#8f8d9a', { rough: .5 }]]; },
    // gaine d'ascenseur vitrée, un étage : montants, traverses, contreventement, fond éclairé
    gaine() {
      const g = [], P = [[-1.2, 0], [-1.2, .75], [-.75, 1.2], [.75, 1.2], [1.2, .75], [1.2, 0]]; for (const [x, z] of P) g.push(bloc(x - .04, x + .04, 0, 3.2, z - .04, z + .04, 'hs')); for (const y of [0, 1.6]) for (let i = 0; i < 5; i++) g.push(barre([P[i][0], y + .06, P[i][1]], [P[i + 1][0], y + .06, P[i + 1][1]], .06));
      return [[g, '#c2c8d6', ALU], [bloc(-1.4, 1.4, 0, 3.2, -.3, -.02, 'bgdhs'), '#343a52', { rough: .4 }], [[bloc(-1.02, -.94, 0, 3.2, 0, .03, 'bhs'), bloc(.94, 1.02, 0, 3.2, 0, .03, 'bhs')], '#ffffff', { em: 1.6, tint: 1 }], [[bloc(-.3, -.24, 0, 3.2, 0, .12, 'bhs'), bloc(.24, .3, 0, 3.2, 0, .12, 'bhs')], '#777d8c', FER]];
    },
    cabine() { return [[[bloc(-.7, .7, 0, .1, .15, 1.02, ''), bloc(-.7, .7, 2.25, 2.4, .15, 1.02, '')], '#d9dde6', ALU], [bloc(-.68, .68, .1, 2.25, .14, .18, 'bgdhs'), '#ffe8c4', { em: 1.1 }], [bloc(-.55, .55, 2.2, 2.25, .25, .95, ''), '#fff', { em: 3 }], [[new THREE.SphereGeometry(.12, 8, 6).translate(.2, 1.72, .6), bloc(.02, .38, .8, 1.58, .5, .72, ''), bloc(.06, .34, .1, .8, .52, .7, '')], '#20222c'], [[bloc(-.7, -.66, .1, 2.25, .98, 1.02, ''), bloc(.66, .7, .1, 2.25, .98, 1.02, ''), bloc(-.7, .7, 1.0, 1.05, .98, 1.03, '')], '#aab0be', ALU]]; },
    // cube unité : base au sol, centré ; dimensions = échelles de l'instance
    cube() { return [[bloc(-.5, .5, 0, 1, -.5, .5, 's'), '#fff', MUR]]; },
    neon() { return [[bloc(-.5, .5, 0, 1, -.5, .5, 's'), '#fff', { em: 2.6, tint: 1 }]]; },
    /* toits */
    citerne() { const j = [.5, 1.3, 2.1].map(y => new THREE.TorusGeometry(1.32, .05, 3, 14).rotateX(PI / 2).translate(0, 1.4 + y, 0)), p = [], q = []; for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { p.push(bloc(a * .85 - .07, a * .85 + .07, 0, 1.4, b * .85 - .07, b * .85 + .07, 's')); p.push(barre([a * .85, .1, b * .85], [b * .85, 1.3, -a * .85], .05)); } for (let i = 0; i < 9; i++) q.push(barre([1.38, .3 + i * .4, -.2], [1.38, .3 + i * .4, .2], .03)); q.push(barre([1.38, 0, -.2], [1.38, 3.9, -.2], .04), barre([1.38, 0, .2], [1.38, 3.9, .2], .04)); return [[[tube(1.3, 2.5, 0, 1.4, 0, 14), tube(1.36, .5, 0, 3.9, 0, 14, .15)], '#fff', { tint: 1, rough: .6 }], [j, '#55525f', FER], [[...p, bloc(-1.1, 1.1, 1.28, 1.42, -1.1, 1.1, '')], '#5f5c69', FER], [q, '#9a98a6', ALU]]; },
    // groupe froid géant : ventilateurs sur le dessus, ailettes, gaines
    groupe() {
      const v = [], d = [], a = [], X = [-1.55, 0, 1.55]; for (const x of X) { d.push(new THREE.CircleGeometry(.62, 14).rotateX(-PI / 2).translate(x, 2.02, 0)); v.push(new THREE.CylinderGeometry(.68, .72, .32, 16, 1, true).translate(x, 2.12, 0), new THREE.TorusGeometry(.36, .02, 3, 14).rotateX(PI / 2).translate(x, 2.26, 0)); for (let i = 0; i < 5; i++) v.push(facettes([[[0, 0, 0], [.6, .03, .13], [.6, -.03, -.13]]]).rotateY(i * 1.257).translate(x, 2.12, 0)); }
      for (let i = 0; i < 12; i++) for (const s of [1, -1]) a.push(s > 0 ? bloc(-2.2 + i * .39, -2.08 + i * .39, .4, 1.8, 1.0, 1.08, 'bhs') : bloc(-2.2 + i * .39, -2.08 + i * .39, .4, 1.8, -1.08, -1.0, 'fhs'));
      return [[bloc(-2.35, 2.35, .25, 2, -1, 1, 's'), '#b4b6c2', { rough: .5, metal: .2 }], [d, '#0d0e14'], [v, '#d4d6de', ALU], [a, '#7b7e8c', FER], [[bloc(-2.2, 2.2, 0, .25, -.8, -.6, 'hs'), bloc(-2.2, 2.2, 0, .25, .6, .8, 'hs')], '#3c3d48'], [[tube(.16, 1.4, 2.75, 0, .4, 8), barre([2.75, 1.4, .4], [2.3, 1.4, .4], .3), tube(.16, 1.4, 2.75, 0, -.4, 8), barre([2.75, 1.4, -.4], [2.3, 1.4, -.4], .3)], '#c9a24a', { rough: .5 }]];
    },
    // pylône en treillis, 10 m, avec antennes
    antenne() {
      const g = [], b = [], P = (k, y) => { const w = .55 * (1 - y / 12), a = k * PI * 2 / 3; return [Math.cos(a) * w, y, Math.sin(a) * w]; }; for (let k = 0; k < 3; k++) { g.push(barre(P(k, 0), P(k, 10), .07)); for (let i = 0; i < 6; i++) g.push(barre(P(k, i * 1.66), P(k + 1, (i + 1) * 1.66), .035)); }
      b.push(barre([0, 10, 0], [0, 12.6, 0], .05)); for (let k = 0; k < 3; k++) { const a = k * 2.1 + .5; b.push(bloc(-.14, .14, 7.2, 8.9, .45, .6, '').rotateY(a)); } b.push(new THREE.SphereGeometry(.62, 10, 3, 0, 6.3, 0, 1).rotateX(PI / 2).translate(0, 5.6, .15), new THREE.SphereGeometry(.42, 8, 3, 0, 6.3, 0, 1).rotateX(PI / 2).rotateY(2.2).translate(-.2, 4.3, 0));
      return [[g, '#c84a3a', FER], [b, '#dcdee6', { rough: .5 }]];
    },
    // héliport surélevé : plateau, H, balises, filet
    heliport() {
      const m = [], b = [], l = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; m.push(barre([Math.cos(a) * 5.2, .6, Math.sin(a) * 5.2], [Math.cos(a) * 6.4, 1.15, Math.sin(a) * 6.4], .07)); b.push(new THREE.OctahedronGeometry(.17).translate(Math.cos(a) * 5.05, 1.4, Math.sin(a) * 5.05)); } for (const [x, z] of [[3, 3], [3, -3], [-3, 3], [-3, -3]]) m.push(tube(.22, 1, x, 0, z, 8));
      l.push(new THREE.RingGeometry(3.7, 4.1, 28).rotateX(-PI / 2).translate(0, 1.29, 0), bloc(-1.5, -1, 1.2, 1.29, -2, 2, 'bs'), bloc(1, 1.5, 1.2, 1.29, -2, 2, 'bs'), bloc(-1, 1, 1.2, 1.29, -.28, .28, 'bs'));
      return [[tube(5.3, .28, 0, 1, 0, 24), '#3d5a52', { rough: .8 }], [new THREE.TorusGeometry(6.4, .06, 3, 20).rotateX(PI / 2).translate(0, 1.15, 0), '#8d92a2', ALU], [m, '#6b6876', FER], [l, '#f4f1e0', { em: .3 }], [b, '#6dffb0', { em: 4 }]];
    },
    // versions sobres pour les toits lointains
    bac() { return [[tube(1.3, 3, 0, 1.3, 0, 8, 1.1), '#fff', { tint: 1, rough: .6 }], [bloc(-1, 1, 0, 1.3, -1, 1, 'hs'), '#3c3a46']]; },
    bloc() { return [[bloc(-2.3, 2.3, 0, 1.9, -1, 1, 's'), '#a9abb8', { rough: .5, metal: .2 }], [[-1.5, 0, 1.5].map(x => new THREE.CylinderGeometry(.6, .66, .35, 8).translate(x, 2.05, 0)), '#33353f']]; },
    mat() { return [[[barre([0, 0, 0], [0, 10, 0], .12), barre([-.8, 7.6, 0], [.8, 7.6, 0], .06), barre([0, 8.6, -.6], [0, 8.6, .6], .06), barre([0, 6, 0], [1.6, 0, 0], .04), barre([0, 6, 0], [-1.6, 0, 0], .04)], '#a85a50', FER]]; },
    // charpente d'un panneau géant de 8 x 4,5 m : cadre, treillis arrière, passerelle, projecteurs
    charpente() {
      const g = [], c = [], p = []; for (const x of [-3.6, -1.2, 1.2, 3.6]) { g.push(barre([x, 0, -.25], [x, 6.6, -.25], .13), barre([x, 0, -2.4], [x, 5.4, -.3], .1), barre([x, 0, -2.4], [x, 0, -.25], .1)); for (let i = 0; i < 3; i++) g.push(barre([x, 1.6 * (i + 1), -.3], [x, 1.35 * i + .5, -2.2 + i * .62], .05)); }
      for (const y of [1.9, 3.4, 5, 6.5]) g.push(barre([-4, y, -.25], [4, y, -.25], .09)); for (const x of [-3.6, -1.2, 1.2]) g.push(barre([x, 1.9, -.3], [x + 2.4, 4.2, -.3], .05), barre([x + 2.4, 1.9, -.3], [x, 4.2, -.3], .05));
      c.push(bloc(-4.15, 4.15, 6.45, 6.62, -.2, .16, ''), bloc(-4.15, 4.15, 1.88, 2.05, -.2, .16, ''), bloc(-4.15, -4, 2.05, 6.45, -.2, .16, 'hs'), bloc(4, 4.15, 2.05, 6.45, -.2, .16, 'hs'), bloc(-4, 4, 2.05, 6.45, -.18, -.1, 'fghsd'), bloc(-4.1, 4.1, 1.3, 1.36, -.2, .75, ''));
      for (let i = 0; i < 9; i++) g.push(barre([-4 + i, 1.36, .74], [-4 + i, 2.0, .74], .03)); g.push(barre([-4.1, 2, .74], [4.1, 2, .74], .035)); for (let i = 0; i < 4; i++) p.push(bloc(-3.2 + i * 2.1, -2.8 + i * 2.1, 1.42, 1.6, .5, .72, ''));
      return [[g, '#5a5866', FER], [c, '#2b2c38', { rough: .5, metal: .3 }], [p, '#fff2d0', { em: 2.5 }]];
    },
    // massif d'arbustes et petit arbre de toit-terrasse
    massif() { const v = [], t = [], u = []; for (let i = 0; i < 5; i++) { const a = i * 2.4, d = .25 + (i % 4) * .33; v.push(new THREE.IcosahedronGeometry(.5 + (i * 5 % 4) * .1, 0).translate(Math.cos(a) * d * 1.6, .75 + (i % 3) * .1, Math.sin(a) * d)); } t.push(tube(.09, 1.7, .3, .5, 0, 6, .05)); for (let i = 0; i < 4; i++) u.push(new THREE.IcosahedronGeometry(.68 - i * .04, 0).translate(.3 + Math.cos(i * 2.1) * .42, 2.2 + i * .16, Math.sin(i * 2.1) * .42)); return [[bloc(-1.7, 1.7, 0, .55, -1, 1, 's'), '#77727c'], [v, '#2c6440', { wind: .015 }], [t, '#5a4030'], [u, '#3f8050', { wind: .04 }]]; },
  };

  const geos = {};
  // Accumulateur d'instances, rangées par tranche de hauteur : les qualités basses gardent d'abord le bas des immeubles
  /* Familles : des modules légers partagent un même lot, donc un seul appel de dessin. Chaque instance dit lequel elle montre (case libre [0][3]
     de sa matrice, comparée à l'attribut genre) ; les autres se replient en un point. */
  const FAMILLES = { menus: ['volet', 'store', 'bac', 'mat', 'linge', 'tuyau'], trames: ['grille', 'rideau', 'ruban'], toits: ['citerne', 'massif', 'antenne'], machines: ['groupe', 'heliport', 'charpente'], bandes: ['corniche', 'parapet', 'bloc'], saillies: ['jardin', 'gaine'], pleins: ['plein', 'simple'], blocs: ['capsule', 'clim'] }, FAMILLE = {};
  for (const f in FAMILLES) FAMILLES[f].forEach((n, i) => { FAMILLE[n] = [f, i]; });
  const forme = n => geos[n] = geos[n] || Decor.tint(FORMES[n]());
  function moule(nom) {
    if (geos['=' + nom]) return geos['=' + nom]; const L = (FAMILLES[nom] || [nom]).map(forme), g = new THREE.BufferGeometry(), N = L.map(q => q.attributes.position.count), n = N.reduce((a, b) => a + b, 0), genre = new Float32Array(n);
    let o = 0; N.forEach((k, i) => { genre.fill(i, o, o + k); o += k; }); for (const k of ['position', 'normal', 'color', 'aux', 'wind']) { const a = L[0].attributes[k], d = new Float32Array(n * a.itemSize); o = 0; for (const q of L) { d.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(d, a.itemSize)); }
    g.setAttribute('genre', new THREE.BufferAttribute(genre, 1)); return geos['=' + nom] = g;
  }
  function lots(ctx) {
    const L = {}, blanc = [1, 1, 1];
    return {
      // o : origine three ; t : direction le long du mur (three x, z) ; sx, sy, sz échelles ; loc : [u, v, motif]
      pose(nom, x, y, z, tx, tz, sx, sy, sz, col = blanc, u = 0, v = 0, mo = 0) {
        let id = 0; if (FAMILLE[nom]) [nom, id] = FAMILLE[nom]; const e = Math.min(9, Math.max(0, Math.floor(y / 5))), l = ((L[nom] = L[nom] || [])[e] = L[nom][e] || { m: [], c: [], l: [] });
        l.m.push(tx * sx, 0, tz * sx, id, 0, sy, 0, 0, -tz * sz, 0, tx * sz, 0, x, y, z, 1); l.c.push(col[0], col[1], col[2]); l.l.push(u, v, mo, 0);
      },
      dessiner() {
        const S = {}; for (const nom in L) {
          const g = new THREE.BufferGeometry(), base = moule(nom), T = L[nom].filter(Boolean), n = T.reduce((s, l) => s + l.m.length / 16, 0); for (const k of ['position', 'normal', 'color', 'aux', 'wind', 'genre']) g.setAttribute(k, base.attributes[k]);
          const m = new THREE.InstancedMesh(g, matRelief, n), c = new Float32Array(n * 3), lo = new Float32Array(n * 4); let i = 0; for (const l of T) { m.instanceMatrix.array.set(l.m, i * 16); c.set(l.c, i * 3); lo.set(l.l, i * 4); i += l.m.length / 16; }
          m.instanceColor = new THREE.InstancedBufferAttribute(c, 3); g.setAttribute('loc', new THREE.InstancedBufferAttribute(lo, 4)); m.frustumCulled = false; m.renderOrder = -1; ctx.grp.add(m); ctx.detail(m); S[nom] = m; m.name = nom; if (/^(cadre|arche|balcon|trames|blocs|menus)$/.test(nom)) m.userData.mur = nom === 'menus' ? [2, 3] : []; /* accrochés à un mur (sauf ces genres-là, sur les toits) : cachés par l'immeuble quand on regarde le mur de dos */ m.userData.tri = n * g.attributes.position.count / 3;
        }
        if (World.log) console.warn('relief', Object.keys(S).map(k => k + ' ' + S[k].count + '=' + (S[k].userData.tri / 1000).toFixed(1) + 'k').join(', '), 'total', Object.values(S).reduce((s, m) => s + m.userData.tri, 0));
        return S;
      },
    };
  }
  // Accumulateur des grands carreaux de façade
  function carreaux(ctx) {
    const p = [], n = [], c = [], u = [], ce = [], w = [], pa = [], ix = []; let k = 0; const SANS = [2, 2, 2, 2];
    const somme = (P, uv, col, cel, win, par) => { p.push(P[0], P[1], P[2]); u.push(uv[0], uv[1]); c.push(col[0], col[1], col[2]); ce.push(cel[0], cel[1]); w.push(win[0], win[1], win[2], win[3]); pa.push(par[0], par[1], par[2], par[3]); };
    const normale = (A, B, C, q, D) => { if (D && Math.hypot(B[0] - C[0], B[1] - C[1], B[2] - C[2]) < .01) { B = C; C = D; } // carreau réduit à un triangle
      const a = B[0] - A[0], b = B[1] - A[1], d = B[2] - A[2], e = C[0] - A[0], f = C[1] - A[1], g = C[2] - A[2], x = b * g - d * f, y = d * e - a * g, z = a * f - b * e, l = Math.hypot(x, y, z) || 1; for (let i = 0; i < q; i++) n.push(x / l, y / l, z / l); };
    return {
      // A, B en bas, C, D en haut (points three) ; nu x nv cellules de cel mètres
      mur(A, B, C, D, nu, nv, cel, win, par, col, v0 = 0) { somme(A, [0, v0], col, cel, win, par); somme(B, [nu, v0], col, cel, win, par); somme(C, [nu, v0 + nv], col, cel, win, par); somme(D, [0, v0 + nv], col, cel, win, par); normale(A, B, C, 4, D); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4; },
      // polygone horizontal (points three), vers le haut ou le bas
      dalle(P, col, bas) { const q = bas ? [...P].reverse() : P; for (const a of q) somme(a, [a[0], a[2]], col, [1, 1], SANS, [.3, 5, 0, 1]); for (let i = 0; i < q.length; i++) n.push(0, bas ? -1 : 1, 0); for (let i = 1; i < q.length - 1; i++) ix.push(k, k + i, k + i + 1); k += q.length; },
      dessiner() { const g = new THREE.BufferGeometry(), set = (m, a, t) => g.setAttribute(m, new THREE.Float32BufferAttribute(a, t)); set('position', p, 3); set('normal', n, 3); set('color', c, 3); set('uv', u, 2); set('cel', ce, 2); set('win', w, 4); set('par', pa, 4); g.setIndex(ix); return ctx.add(g, matFacade, { cast: true, noRecv: 1 }); },
    };
  }
  return { REZ, BAIE, ETAGE, WIN, matieres, lots, carreaux, get pub() { return matPub; }, get feu() { return matFeu; } };
})();

Decor.part('tokyo', 'immeubles', 0, function* (ctx) {
  const { T, HW, r, S, at, clear, quads, many, lin, occupy, tick } = ctx, plan = Tokyo.plan(ctx), { REZ, BAIE, ETAGE, WIN } = Immeubles, PI = Math.PI;
  Immeubles.matieres(ctx);
  if (Decor.souffle()) yield; const L = Immeubles.lots(ctx), C = Immeubles.carreaux(ctx), feux = [], pubs = [], cabines = [];
  const entre = (a, b) => a + r() * (b - a), choix = a => a[Math.floor(r() * a.length)], RGB = h => lin(h).toArray(), fonce = (c, k) => c.map(v => v * k);
  const NEONS = ['#ff3a34', '#19c8e8', '#ffc890', '#ff8a2a', '#3f7bff', '#ff3f86', '#ffe9cf', '#3fd98a'].map(RGB), TOIT = RGB('#46484c'), LINGE = ['#8f3a44', '#d8d4cc', '#3f6a8a', '#b08a3a', '#6a4f86', '#4f7a5c'].map(RGB);

  /* ---------- emplacements ---------- */
  const STYLES = {
    briques: { motif: 1, H: [14, 27], cols: ['#a8543f', '#8a4238', '#b5775a', '#7a4a48', '#c9b9a6'] },
    balcons: { motif: 4, H: [17, 38], cols: ['#c6bfc6', '#b3b9c4', '#d2c4b4', '#a8a0b0'] },
    etroit: { motif: 2, H: [20, 38], cols: ['#d8d4da', '#6f8fa6', '#c98a72', '#8f9f8c', '#dcc9a8', '#5a6068'] },
    verre: { motif: 3, H: [28, 72], cols: ['#5f7196', '#6b7078', '#4f7a8c', '#7a7f92'] },
    gradins: { motif: 0, H: [26, 48], cols: ['#b8b2ba', '#a9aab8', '#c4b6a8'] },
    courbe: { motif: 2, H: [20, 46], cols: ['#d6d2dc', '#9fb0c4', '#c8b2be'] },
    capsules: { motif: 4, H: [20, 37], cols: ['#cfcdd2', '#c2c6cc'] },
    casiers: { motif: 0, H: [18, 46], cols: ['#b9b5bd', '#8f8c9c', '#cbbfb2'] },
  };
  const B = [], pris = [], libreIci = (x, y, q) => pris.every(d => Math.hypot(d[0] - x, d[1] - y) > d[2] + q);
  const place = b => { pris.push([b.x, b.y, Math.min(b.w, b.d) * .55]); B.push(b); return b; };
  let dernier = '';
  for (const s of [1, -1]) for (let i = 4; i < T.N;) {
    if (!plan.ville(i + 12)) { i += 5; continue; } // hors de la ville : voie rapide, tunnel, pont, port
    const fin = r() < .34, w = fin ? entre(7, 10.5) : entre(12.5, 25), d = entre(13, 21), a = at(i + w / 2, s * (HW + 7.5 + d / 2));
    if (clear(a.x, a.y, HW + 4 + Math.hypot(w, d) / 2 * .93) && libreIci(a.x, a.y, w * .5) && plan.batir(a.x, a.y, Math.hypot(w, d) / 2)) {
      let st; do st = fin ? choix(['etroit', 'etroit', 'briques', 'capsules', 'balcons']) : choix(['briques', 'balcons', 'balcons', 'verre', 'verre', 'gradins', 'courbe', 'capsules', 'casiers', 'casiers']); while (st === dernier); dernier = st;
      const [h0, h1] = STYLES[st].H, H = (h0 + (h1 - h0) * r() * (st === 'verre' ? r() : 1)) * plan.haut; place({ x: a.x, y: a.y, h: a.h, w, d, H, s, st }); i += w + 1;
    } else i += 5;
  }
  const [x0, y0, x1, y1] = plan.boite;
  for (let x = x0 - 330; x < x1 + 330; x += 34) for (let y = y0 - 330; y < y1 + 330; y += 34) {
    const X = x + r() * 8, Y = y + r() * 8; if (r() < .86 && clear(X, Y, HW + 27) && libreIci(X, Y, 13) && plan.batir(X, Y, 16)) place({ x: X, y: Y, h: 0, w: 18 + r() * 9, d: 18 + r() * 9, H: (24 + r() * 45 + (r() < .2 ? 50 + r() * 75 : 0)) * (1 + (plan.haut - 1) * .6) });
  }
  // Repère d'un immeuble : la façade sur rue est toujours à ly = -d / 2 ; P(lx, ly, z) donne un point three
  if (Decor.souffle()) yield; for (const b of B) { const a = b.h + (b.s < 0 ? PI : 0); b.cap = a; b.c = Math.cos(a); b.sn = Math.sin(a); b.P = (lx, ly, z) => [b.x + b.c * lx - b.sn * ly, z, -(b.y + b.sn * lx + b.c * ly)]; }
  const dedans = (b, x, y, m) => { const dx = x - b.x, dy = y - b.y; return Math.abs(dx * b.c + dy * b.sn) < b.w / 2 + m && Math.abs(dy * b.c - dx * b.sn) < b.d / 2 + m; };
  // Couloir du métro aérien : rien de plus haut que 9 m
  if (S.couloir) for (const b of B) { for (let i = -3; i <= 3 && !b.bas; i++) for (let j = -3; j <= 3 && !b.bas; j++) { const p = b.P(i / 6 * (b.w + 3), j / 6 * (b.d + 3), 0); if (S.couloir(p[0], -p[2])) b.bas = true; } if (b.bas) b.H = 7.4; }
  if (Decor.souffle()) yield; S.B = B; for (const b of B) occupy(b.x, b.y, Math.max(b.w, b.d) * .6);

  /* ---------- outils de pose ---------- */
  // Mur vertical entre deux points locaux (sens direct : l'extérieur est à droite), vu depuis la rue
  function ligne(b, p, q) { const A = b.P(p[0], p[1], 0), E = b.P(q[0], q[1], 0), l = Math.hypot(E[0] - A[0], E[2] - A[2]) || 1, tx = (E[0] - A[0]) / l, tz = (E[2] - A[2]) / l; return { b, A, E, l, tx, tz, pt: (u, z, n = 0) => [A[0] + tx * u - tz * n, z, A[2] + tz * u + tx * n] }; }
  const sur = (m, nom, u, z, n, sx, sy, sz, col, v = 0) => { const p = m.pt(u, z, n); L.pose(nom, p[0], p[1], p[2], m.tx, m.tz, sx, sy, sz, col, u, z + v, m.b.mo); };
  // cube posé dans le repère de l'immeuble
  const cube = (b, lx, ly, z, w, h, d, col, nom = 'cube', rot = 0, mo = b.mo) => { const p = b.P(lx, ly, z), a = b.cap + rot; L.pose(nom, p[0], p[1], p[2], Math.cos(a), -Math.sin(a), w, h, d, col, lx, z, mo); };
  const objet = (b, nom, lx, ly, z, rot = 0, s = 1, col, sx = s) => { const p = b.P(lx, ly, z), a = b.cap + rot; L.pose(nom, p[0], p[1], p[2], Math.cos(a), -Math.sin(a), sx, s, s, col); };
  const contour = (b, P, z) => P.map(q => b.P(q[0], q[1], z));
  const rect = (w0, w1, d0, d1) => [[w0, d0], [w1, d0], [w1, d1], [w0, d1]];
  // Un étage caché par l'immeuble voisin ne reçoit pas de relief
  const cache = (b, m) => { const p = m.pt(m.l / 2, 0, 2.6); let h = 0; for (const o of B) if (o !== b && o.s && dedans(o, p[0], -p[2], .5)) h = Math.max(h, o.H); return h; };

  // Pan de façade : un carreau (mur + pièces) et ses modules. f(i, j, n) donne le module de chaque case
  function pan(b, p, q, z0, nf, fh, o) {
    const m = ligne(b, p, q), n = Math.max(1, Math.round(m.l / (o.baie || BAIE))), bw = m.l / n, z1 = z0 + nf * fh, e = o.fond ?? .3;
    C.mur(m.pt(0, z0, -e), m.pt(m.l, z0, -e), m.pt(m.l, z1, -e), m.pt(0, z1, -e), n, nf, [bw, fh], o.win || WIN.cadre, [r(), b.mo, b.lit, o.salle || b.salle], fonce(b.col, .8));
    if (o.f) for (let j = 0; j < nf; j++) { if (z0 + (j + .6) * fh < (o.cache || 0)) continue; for (let i = 0; i < n; i++) { const nom = o.f(i, j, n, m, bw); if (nom) sur(m, nom, (i + .5) * bw, z0 + j * fh, 0, bw / BAIE, fh / ETAGE, 1, nom === 'gaine' ? b.neon : b.col); } }
    m.n = n; m.bw = bw; return m;
  }
  // Acrotère et garde-corps autour d'un toit
  function acrotere(b, P, z, h = .85, rail = true) {
    P.forEach((p, i) => { const m = ligne(b, p, P[(i + 1) % P.length]); sur(m, 'cube', m.l / 2, z, -.12, m.l, h, .24, b.col); sur(m, 'cube', m.l / 2, z + h, -.12, m.l + .1, .09, .36, fonce(b.col, .7)); if (rail && z < 27 && m.l > 2 && i !== P.length - 2) { const n = Math.max(1, Math.round(m.l / BAIE)); for (let k = 0; k < n; k++) sur(m, 'rambarde', (k + .5) * m.l / n, z + h, -.12, m.l / n / BAIE, .75, 1); } });
  }
  const panneau = (b, lx, ly, z, rot, k) => { const a = b.cap + rot, c = Math.cos(a), s = -Math.sin(a), p = b.P(lx, ly, z), u = Math.floor(r() * 64) / 4, v = Math.floor(r() * 2) / 2; objet(b, 'charpente', lx, ly, z, rot, k); pubs.push([[p[0] - s * .03 * k, z + 4.25 * k, p[2] + c * .03 * k], [c * 4 * k, 0, s * 4 * k], [0, 2.2 * k, 0], u, v, u + .25, v + .5]); };

  /* ---------- toits ---------- */
  function toit(b, P, z, w, d, lx, ly, riche) {
    C.dalle(contour(b, P, z), TOIT); acrotere(b, P, z, .8, riche); if (b.bas) return;
    const libre = []; const ici = (x, y, q) => libre.every(o => Math.hypot(o[0] - x, o[1] - y) > o[2] + q) && libre.push([x, y, q]);
    const essai = (q, f) => { for (let k = 0; k < 6; k++) { const x = lx + (r() - .5) * (w - q * 2 - .6), y = ly + (r() - .5) * (d - q * 2 - .6); if (w > q * 2 + .4 && d > q * 2 + .4 && ici(x, y, q)) return f(x, y), true; } };
    const grand = Math.min(w, d) > 14;
    if (grand && z > 34 && r() < (riche ? .5 : .2)) { libre.push([lx, ly, 6.5]); objet(b, 'heliport', lx, ly, z, 0, Math.min(1, Math.min(w, d) / 15)); }
    else if (b.s && r() < .55 && z < 44) { const k = Math.min(1.25, (w - .6) / 8.4), cote = r() < .8 ? -1 : 1; ici(lx, ly - d / 2 + 2, 3.2); panneau(b, lx, ly - d / 2 + 2.6 * k + (cote ? .4 : 0), z, b.s * cote * .45, k); }
    // édicule d'escalier avec porte éclairée
    essai(2, (x, y) => { cube(b, x, y, z, 3, 2.7, 2.6, fonce(b.col, .85)); cube(b, x, y, z + 2.7, 3.3, .16, 2.9, fonce(b.col, .55)); cube(b, x - .6, y - 1.32, z, .95, 2.05, .08, [.3, .32, .4]); cube(b, x - .6, y - 1.4, z + 2.2, .5, .1, .14, [1, .8, .5], 'neon'); });
    if (r() < .6) essai(1.6, (x, y) => objet(b, riche ? 'citerne' : 'bac', x, y, z, r() * 6, entre(.85, 1.25), choix([[.42, .4, .46], [.34, .22, .16], [.5, .55, .62]])));
    for (let k = 0; k < (riche ? 2 : 1); k++) if (r() < .75) essai(2.7, (x, y) => objet(b, riche ? 'groupe' : 'bloc', x, y, z, r() < .5 ? 0 : PI / 2, 1));
    if (riche && r() < .5) for (let k = 0; k < 2; k++) essai(1.7, (x, y) => objet(b, 'massif', x, y, z, r() * 3, entre(.8, 1.1)));
    if (riche) for (let k = 0; k < 2; k++) essai(.9, (x, y) => { cube(b, x, y, z, entre(.8, 1.6), entre(.6, 1.2), 1, [.32, .32, .38]); });
    if (r() < .4) essai(.8, (x, y) => { objet(b, riche ? 'antenne' : 'mat', x, y, z, r() * 6, entre(.7, 1.1)); if (z > 30) feux.push(b.P(x, y, z + 11)); });
  }

  /* ---------- immeubles du bord de route ---------- */
  function bordDeRoute(b) {
    const st = STYLES[b.st], { w, d } = b, F = -d / 2, bas = b.bas; b.mo = st.motif; b.col = fonce(RGB(choix(st.cols)), entre(.26, .5)); b.neon = choix(NEONS); b.lit = entre(.42, .78); b.salle = b.st === 'verre' || b.st === 'casiers' ? choix([2, 3]) : b.st === 'courbe' || b.st === 'gradins' ? choix([1, 2]) : 1;
    const fh = b.st === 'verre' ? 3.7 : b.st === 'capsules' ? 3.1 : entre(3.1, 3.4), nf = bas ? 1 : Math.max(2, Math.round((b.H - REZ) / fh)), z0 = REZ, H = z0 + nf * fh; b.H = H;
    const escalier = !bas && (b.st === 'briques' || b.st === 'etroit') && w > 8 && r() < .75, R0 = bas ? 0 : { balcons: 1.05, capsules: 1, verre: .9 }[b.st] ?? (escalier ? .85 : 0); b.recul = R0; b.av = b.st === 'courbe' ? 1.3 : .55;
    // rez-de-chaussée : socle plein, bandeau, corbeau
    const socle = rect(-w / 2, w / 2, F, d / 2); socle.forEach((p, i) => { const m = ligne(b, p, socle[(i + 1) % 4]); C.mur(m.pt(0, 0), m.pt(m.l, 0), m.pt(m.l, REZ), m.pt(0, REZ), m.l / BAIE, 1, [BAIE, REZ], [2, 2, 2, 2], [r(), b.mo, 0, 1], fonce(b.col, .62)); });
    C.dalle(contour(b, socle, REZ), fonce(TOIT, .8)); cube(b, 0, F + .16, REZ - .32, w + .16, .42, .7, fonce(b.col, .75)); cube(b, 0, F - .2, REZ - .06, w - .4, .05, .05, b.neon, 'neon');

    // volumes empilés : [polygone, étages, étage de départ]
    let etages = [], murs = 0; const g = -w / 2, dr = w / 2, ar = d / 2;
    if (b.st === 'gradins' && nf > 6) { const n1 = Math.max(4, Math.ceil((17 - z0) / fh)); let k = n1, e = 0; etages.push([rect(g, dr, F, ar), n1, 0]); while (k < nf && d - e > 9) { e += 2.3; const n = Math.min(2, nf - k); etages.push([rect(g + (e > 5 && w > 14 ? 1.5 : 0), dr - (e > 5 && w > 14 ? 1.5 : 0), F + e, ar), n, k]); k += n; } b.H = z0 + k * fh; }
    else if (b.st === 'courbe' && !bas) { const n = Math.max(4, Math.round(w / 2.7)), P = []; for (let i = 0; i <= n; i++) P.push([g + w * i / n, F - 1.15 * Math.sin(i / n * PI)]); murs = n; P.push([dr, ar], [g, ar]); etages.push([P, nf, 0]); C.dalle(contour(b, P.slice(0, n + 1), REZ + .001), fonce(b.col, .7), true); }
    else if (b.st === 'verre' && w > 11 && !bas) { const q = 2.4, P = [[g, F + R0 + q]]; for (let i = 1; i <= 3; i++) { const a = i / 3 * PI / 2; P.push([g + q - q * Math.cos(a), F + R0 + q - q * Math.sin(a)]); } for (let i = 0; i <= 3; i++) { const a = i / 3 * PI / 2; P.push([dr - q + q * Math.sin(a), F + R0 + q - q * Math.cos(a)]); } P.push([dr, ar], [g, ar]); etages.push([P, nf, 0]); }
    else etages.push([rect(g, dr, F + R0, ar), nf, 0]);

    etages.forEach(([P, n, k0], et) => {
      const z = z0 + k0 * fh, der = et === etages.length - 1; P.forEach((p, i) => {
        const q = P[(i + 1) % P.length], my = (p[1] + q[1]) / 2, plein = q[0] - p[0], front = plein > .1 && my < 0, arriere = plein < -.1, m0 = ligne(b, p, q), ca = arriere || front ? 0 : cache(b, m0);
        // l'arrière n'a du relief que s'il donne sur une autre portion de la route
        if (arriere) { const v = m0.pt(m0.l / 2, 0, 1); if (clear(v[0], -v[2], HW + 24)) return pan(b, p, q, z, n, fh, { win: WIN.loin, fond: 0 }); }
        (front || b.st === 'verre' ? facade : pignon)(b, p, q, z, n, fh, { cache: ca, escalier, front, k0, seul: P.length === 4 });
      });
      if (!der) { C.dalle(contour(b, P, z + n * fh), TOIT); acrotere(b, P.slice(), z + n * fh, .5, true); for (let x = g + 1.6; x < dr - 1.4; x += 3.6) objet(b, r() < .75 ? 'massif' : 'jardin', x, P[0][1] + 1.25, z + n * fh, 0, .72, undefined, .95); }
      else { const xs = P.map(q => q[0]), ys = P.map(q => q[1]), a = Math.min(...xs), c = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); toit(b, P, z + n * fh, c - a - (P.length > 6 ? 1.6 : 0), y1 - y0 - (P.length > 6 ? 2 : 0), (a + c) / 2, (y0 + y1) / 2 + (P.length > 6 ? .8 : 0), true); }
    });
  }

  const climSous = (m, i, bw, z, p) => { if (r() < p) sur(m, 'clim', (i + .5) * bw + entre(-.3, .3), z + .06, .0, 1, 1, 1); };
  // Façade principale selon le style
  function facade(b, p, q, z, nf, fh, o) {
    const st = b.st, long = Math.hypot(q[0] - p[0], q[1] - p[1]), nb = Math.max(1, Math.round(long / BAIE)), sup = (fh / ETAGE);
    let col0 = -1, gaine = -1; if (o.escalier && nb > 2 && o.front) col0 = r() < .5 ? 0 : nb - 2; if (st === 'verre' && o.front && long > 6 && r() < .7) gaine = r() < .5 ? 1 : nb - 2;
    const plein = st === 'balcons' && nb > 3 ? Math.floor(r() * nb) : -1, typeBalcon = r() < .5 ? 'balcon' : 'parapet', T1 = { briques: 'arche', etroit: 'cadre', gradins: 'ruban', courbe: 'ruban', casiers: 'grille', verre: 'rideau', balcons: typeBalcon, capsules: 'plein' }[st];
    const win = { arche: WIN.arche, cadre: WIN.cadre, ruban: WIN.ruban, grille: WIN.grille, rideau: WIN.rideau, balcon: WIN.porte, parapet: WIN.porte, plein: WIN.cadre }[T1];
    const m = pan(b, p, q, z, nf, fh, { win, cache: o.cache, f: (i, j, n, m, bw) => {
      const y = z + j * fh, esc = i === col0 || i === col0 + 1 && col0 >= 0;
      if (i === gaine) return 'gaine'; if (i === plein) { if (r() < .6) sur(m, 'clim', (i + .75) * bw, y + .3, 0, 1, 1, 1); return 'plein'; }
      if (st === 'capsules') { if (r() < .88 && !b.bas) { const e = 1.07, u = (i + .5) * bw, k = bw / BAIE, c = choix([b.col, b.col, fonce(b.col, .8), fonce(b.col, 1.12)]); sur(m, 'capsule', u, y, 0, k, sup, 1, c); C.mur(m.pt(u - .8 * k, y + .8 * sup, e), m.pt(u + .8 * k, y + .8 * sup, e), m.pt(u + .8 * k, y + 2.44 * sup, e), m.pt(u - .8 * k, y + 2.44 * sup, e), 1, 1, [bw * .9, fh * .9], WIN.capsule, [r(), 4, .8, 1], [.05, .05, .06]); return null; } return 'plein'; }
      if (esc) { if (i === col0) sur(m, 'escalier', (i + 1) * bw, y, 0, Math.min(1.1, bw * 2 / 3.6), sup, 1); return y < 17 ? T1 : 'simple'; }
      if (st === 'balcons') { const a = r(); if (a < .24) sur(m, 'linge', (i + .5) * bw, y, 0, bw / BAIE * (r() < .5 ? 1 : .8), 1, 1, choix(LINGE)); if (r() < .28) sur(m, 'clim', (i + .5) * bw + .7, y + .2, .55, 1, 1, 1); if (r() < .16) sur(m, 'jardin', (i + .5) * bw, y + .1, .8, .9, 1, 1); }
      if (st === 'briques' || st === 'etroit') { const a = r(); if (a < .14) sur(m, 'store', (i + .5) * bw, y + win[3] * fh - .3, .03, bw / BAIE, 1, 1, b.neon.map(v => v * .5)); else if (a < .3) sur(m, 'jardin', (i + .5) * bw, y + win[1] * fh - .05, .1, .78, .8, .8); else if (a < .44 && T1 === 'cadre') sur(m, 'volet', (i + .5) * bw, y, 0, bw / BAIE, sup, 1); else if (a < .52) climSous(m, i, bw, y, 1); }
      return T1 === 'cadre' && y > 17 ? 'simple' : T1;
    } });
    const H = z + nf * fh, l = m.l;
    // lignes horizontales et verticales qui structurent la façade
    if (st === 'briques') { for (let j = 0; j < nf; j += 2) sur(m, 'cube', l / 2, z + j * fh - .1, .02, l, .2, .2, [.42, .39, .4]); for (let i = 0; i < m.n; i++) sur(m, 'corniche', (i + .5) * m.bw, H, 0, m.bw / BAIE, 1, 1); for (const u of [.18, l - .18]) sur(m, 'cube', u, z, 0, .42, nf * fh, .22, fonce(b.col, .82)); }
    if (st === 'etroit') { for (const u of [.2, l - .2]) { sur(m, 'cube', u, z, .06, .4, nf * fh + .8, .5, fonce(b.col, .6)); } sur(m, 'neon', r() < .5 ? .2 : l - .2, z + .4, .34, .08, nf * fh, .06, b.neon); for (let j = 1; j <= nf; j++) sur(m, 'cube', l / 2, z + j * fh - .16, .04, l, .2, .26, fonce(b.col, .6)); }
    if (st === 'courbe') { for (let j = 0; j <= nf; j++) sur(m, 'cube', l / 2, z + j * fh - .12, .05, l + .05, .24, .3, fonce(b.col, 1.05)); for (let j = 0; j <= nf; j += 2) sur(m, 'neon', l / 2, z + j * fh + .12, .1, l + .02, .05, .05, b.neon); }
    if (st === 'gradins') for (let j = 0; j <= nf; j++) sur(m, 'cube', l / 2, z + j * fh - .14, .12, l, .26, .5, b.col);
    if (st === 'balcons' && o.front) for (const u of [.1, l - .1]) sur(m, 'cube', u, z - .1, .62, .2, nf * fh + .9, 1.3, fonce(b.col, .9));
    if (st === 'casiers' && o.front) for (let i = 0; i <= m.n; i += 2) sur(m, 'cube', i * m.bw, z, .3, .3, nf * fh + .6, .42, fonce(b.col, 1.05));
    if (st === 'verre' && l > 4) for (let j = 4; j < nf; j += 5) sur(m, 'neon', l / 2, z + j * fh + .1, .06, l, .07, .07, b.neon);
    if ((st === 'balcons' || st === 'casiers' || st === 'briques') && l > 6 && o.front) { const u = plein >= 0 ? (plein + .16) * m.bw : l - .45, dz = st === 'casiers' ? .36 : 0; for (let j = 0; j < nf && z + j * fh < 26; j++) sur(m, 'tuyau', u, z + j * fh, dz, 1, sup, 1); }
    if (gaine >= 0) cabines.push({ m, u: (gaine + .5) * m.bw, z, h: (nf - 1) * fh, k: r() * 9, sx: m.bw / BAIE });
  }
  // Murs de côté : plus sobres, avec tuyaux, climatiseurs et parfois un escalier
  function pignon(b, p, q, z, nf, fh, o) {
    const aveugle = r() < .4, ruban = b.st === 'courbe' || b.st === 'gradins', nomBas = ruban ? 'ruban' : b.st === 'casiers' ? 'grille' : 'cadre', win = ruban ? WIN.ruban : b.st === 'casiers' ? WIN.grille : WIN.cadre;
    const m = pan(b, p, q, z, nf, fh, { win, cache: o.cache, f: (i, j, n, m, bw) => {
      const y = z + j * fh; if (aveugle && i % 3 === 1) return 'plein'; if (r() < .05 && !ruban) climSous(m, i, bw, y, 1); return y > 9 && nomBas === 'cadre' ? 'simple' : nomBas;
    } });
    for (let j = 0; j < nf; j++) if (z + (j + .6) * fh > o.cache) { if (z + j * fh < 17) sur(m, 'tuyau', m.l * .34, z + j * fh, 0, 1, fh / ETAGE, 1); if (!ruban) sur(m, 'cube', m.l / 2, z + j * fh - .08, .02, m.l, .16, .16, fonce(b.col, .7)); }
    if (b.st === 'briques') for (let i = 0; i < m.n; i++) sur(m, 'corniche', (i + .5) * m.bw, z + nf * fh, 0, m.bw / BAIE, 1, 1);
  }

  /* ---------- ville au loin ---------- */
  // Prisme entre deux polygones de même taille, avec étages et fenêtres dans le shader
  function prisme(b, P, Q, z0, z1, win = b.win, fh = b.fh) {
    P.forEach((p, i) => { const j = (i + 1) % P.length, A = b.P(p[0], p[1], z0), E = b.P(P[j][0], P[j][1], z0), G = b.P(Q[j][0], Q[j][1], z1), D = b.P(Q[i][0], Q[i][1], z1), l = Math.hypot(E[0] - A[0], E[2] - A[2]); if (l < .05) return; const n = Math.max(1, Math.round(l / b.baie)), nv = Math.max(1, Math.round((z1 - z0) / fh)); C.mur(A, E, G, D, n, nv, [l / n, (z1 - z0) / nv], win, [b.gr + i * .137 + z0 * .01, b.mo, b.lit, b.salle], b.col); });
  }
  const regulier = (n, a, c, rot = 0) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * PI + rot) * a, Math.sin(i / n * 2 * PI + rot) * c]), echelle = (P, k) => P.map(q => [q[0] * k, q[1] * k]), tourne = (P, a) => P.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  // ligne lumineuse le long d'un contour, à la hauteur z
  const couronne = (b, P, z, col, e = .3) => P.forEach((p, i) => { const m = ligne(b, p, P[(i + 1) % P.length]); if (m.l > .3) sur(m, 'neon', m.l / 2, z, .1, m.l + e * .5, e, e, col); });
  const dalleHaute = (b, P, z) => C.dalle(contour(b, P, z), TOIT);
  function auLoin(b) {
    const { w, d, H } = b, haut = H > 62; b.mo = haut ? 3 : choix([0, 0, 1, 2, 4]); b.gr = r(); b.col = fonce(RGB(haut ? choix(['#5a6a80', '#6b6a6c', '#4a6e7c', '#7c7c80', '#41485a']) : choix(['#a8a6a4', '#8f8f94', '#b09a90', '#7f8a94', '#b8a890', '#94685c'])), entre(.2, .46)); b.neon = choix(NEONS); b.lit = entre(.3, .7); b.salle = haut || r() < .4 ? choix([2, 3]) : 1; b.baie = entre(2.4, 3.6); b.fh = haut ? 3.8 : 3.2;
    b.win = haut ? choix([WIN.rideau, WIN.rideau, WIN.ruban, WIN.fente]) : choix([WIN.loin, WIN.loin, WIN.cadre, WIN.ruban, WIN.fente]);
    const X = w / 2, Y = d / 2, R = rect(-X, X, -Y, Y), neonPale = fonce(b.neon, .8), socle = b.bas ? 0 : 4.6;
    if (socle) { const l = b.lit; b.lit = 1.6; const s = b.salle; b.salle = 2; prisme(b, R, R, 0, socle, WIN.grille, socle); b.lit = l; b.salle = s; }
    if (b.bas) { prisme(b, R, R, 0, H); return toit(b, R, H, w, d, 0, 0, false); }
    if (!haut) {
      // immeubles moyens : bloc, bloc en L, tour et podium, retraits
      const f = r(); let P = R, z = H, tw = w, td = d, ox = 0, oy = 0;
      if (f < .45) { prisme(b, R, R, socle, H); for (const [x, y] of R) if (r() < .5) cube(b, x * .985, y * .985, 0, .8, H + .6, .8, fonce(b.col, .8)); }
      else if (f < .7) { const h1 = H * entre(.45, .7), k = entre(.5, .66), g = r() < .5 ? -1 : 1; prisme(b, R, R, socle, h1); dalleHaute(b, R, h1); acrotere(b, R, h1, .8, false); P = g < 0 ? rect(-X, -X + w * k, -Y, Y) : rect(X - w * k, X, -Y, Y); prisme(b, P, P, h1, H); tw = w * k; ox = g * (X - w * k / 2); if (r() < .6) objet(b, 'bloc', -g * X * .6, 0, h1, PI / 2); }
      else { const k = .8, h1 = H * .6, h2 = H * .84; prisme(b, R, R, socle, h1); dalleHaute(b, R, h1); P = echelle(R, k); prisme(b, P, P, h1, h2); dalleHaute(b, P, h2); P = echelle(R, k * k); prisme(b, P, P, h2, H); tw = w * k * k; td = d * k * k; couronne(b, R, h1, neonPale, .16); }
      toit(b, P, z, tw, td, ox, oy, false); if (r() < .22) couronne(b, P, z + .9, neonPale, .2);
      if (r() < .13 && Math.min(tw, td) > 9) panneau(b, ox, oy - td / 2 + 3, z, 0, 1.15);
      return;
    }
    const f = Math.floor(r() * 8), cr = b.neon, feu = (x, y, z) => feux.push(b.P(x, y, z)); let z = H;
    if (f === 0) { // trois retraits et flèche
      [[1, 0, .5], [.8, .5, .78], [.58, .78, 1]].forEach(([k, a, c]) => { const P = echelle(R, k); prisme(b, P, P, Math.max(socle, H * a), H * c); dalleHaute(b, P, H * c); couronne(b, P, H * c, cr, .28); }); cube(b, 0, 0, H, 5, 5, 5, fonce(b.col, .9)); cube(b, 0, 0, H + 5, 2, 5, 2, fonce(b.col, .7)); cube(b, 0, 0, H + 10, .5, 14, .5, [.5, .5, .56]); feu(0, 0, H + 24); feu(X * .55, Y * .55, H + .8);
    } else if (f === 1) { // tour ronde et anneaux
      const P = regulier(16, X, Y); prisme(b, P, P, socle, H); dalleHaute(b, P, H); for (const k of [.97, .99, 1.01]) couronne(b, P, H * k - 1, cr, .26); const Q = echelle(P, .6); prisme(b, Q, Q, H, H + 6, WIN.fente, 6); dalleHaute(b, Q, H + 6); couronne(b, Q, H + 6, cr, .35); objet(b, 'antenne', 0, 0, H + 6, 0, 1.4); feu(0, 0, H + 23.5);
    } else if (f === 2) { // tour vrillée
      const n = 14, a = entre(.5, 1.1), P = [[-X, -Y * .7], [-X * .7, -Y], [X * .7, -Y], [X, -Y * .7], [X, Y * .7], [X * .7, Y], [-X * .7, Y], [-X, Y * .7]]; for (let i = 0; i < n; i++) { const u = i / n, v = (i + 1) / n; prisme(b, echelle(tourne(P, a * u), 1 - u * .22), echelle(tourne(P, a * v), 1 - v * .22), socle + (H - socle) * u, socle + (H - socle) * v); } const Q = echelle(tourne(P, a), .78); dalleHaute(b, Q, H); couronne(b, Q, H, cr, .5); cube(b, 0, 0, H, 6, 4, 6, fonce(b.col, .8)); feu(Q[0][0], Q[0][1], H + 1.4); feu(Q[4][0], Q[4][1], H + 1.4);
    } else if (f === 3) { // octogone effilé, lanterne lumineuse
      const P = regulier(8, X * 1.06, Y * 1.06, PI / 8), Q = echelle(P, .72); prisme(b, P, Q, socle, H); dalleHaute(b, Q, H); const l = echelle(Q, .8); for (let k = 0; k < 4; k++) couronne(b, echelle(l, 1 - k * .16), H + 1.2 + k * 2.2, cr, .55 - k * .08); prisme(b, l, echelle(l, .3), H, H + 9, WIN.rideau, 3); cube(b, 0, 0, H + 9, .4, 10, .4, [.6, .6, .66]); feu(0, 0, H + 19);
    } else if (f === 4) { // lame au sommet biseauté
      const e = entre(8, 15), dz = [H - e, H - e, H, H]; prisme(b, R, R, socle, H - e); const A = contour(b, R, H - e), D = R.map((q, i) => b.P(q[0], q[1], dz[i])), nv = Math.round(e / b.fh); C.mur(A[2], A[3], D[3], D[2], Math.round(w / b.baie), nv, [b.baie, b.fh], b.win, [b.gr, b.mo, b.lit, b.salle], b.col); for (const [i, j] of [[1, 2], [3, 0]]) C.mur(A[i], A[j], D[j], D[i], 1, 1, [3, 3], [2, 2, 2, 2], [b.gr, 3, 0, 1], b.col);
      C.mur(D[0], D[1], D[2], D[3], 8, 6, [b.baie, 3], WIN.rideau, [b.gr, 3, .35, 3], fonce(b.col, .7)); const m = ligne(b, R[2], R[3]); sur(m, 'neon', m.l / 2, H, 0, m.l, .5, .5, cr); for (const x of [-X, X]) cube(b, x, -Y, socle, .4, H - e - socle, .4, cr, 'neon'); feu(-X, Y, H + 1.2); feu(X, Y, H + 1.2);
    } else if (f === 5) { // deux tours et passerelle
      const k = .4; for (const g of [-1, 1]) { const P = rect(g < 0 ? -X : X - w * k, g < 0 ? -X + w * k : X, -Y, Y), h = g < 0 ? H : H * .86; prisme(b, P, P, socle, h); dalleHaute(b, P, h); couronne(b, P, h, cr, .36); cube(b, g * (X - w * k / 2), 0, h, 3, 3.5, d * .5, fonce(b.col, .7)); feu(g * X * .9, 0, h + 4.4); } dalleHaute(b, R, socle); const P = rect(-w * .12, w * .12, -Y * .6, Y * .6); for (const z of [H * .45, H * .74]) { prisme(b, P, P, z, z + 7.6); dalleHaute(b, P, z + 7.6); C.dalle(contour(b, P, z), b.col, true); couronne(b, P, z - .2, cr, .22); }
    } else if (f === 6) { // corps à noyaux saillants et arêtes lumineuses
      const P = echelle(R, .9); prisme(b, P, P, socle, H); for (const [x, y] of [[-X * .9, 0], [X * .9, 0]]) { cube(b, x, y, 0, 3.4, H + 5, d * .34, fonce(b.col, .75)); cube(b, x, y, H + 5, 3.8, .5, d * .36, cr, 'neon'); } for (const [x, y] of P) cube(b, x, y, 3, .32, H - 3, .32, fonce(cr, .7), 'neon'); dalleHaute(b, P, H); if (r() < .4) objet(b, 'heliport', 0, 0, H + .3, 0, .85); else objet(b, 'bloc', 0, 0, H, 0, 1.6); feu(-X * .9, 0, H + 6.4); feu(X * .9, 0, H + 6.4);
    } else { // couronne en éventail de lames
      prisme(b, R, R, socle, H); dalleHaute(b, R, H); const P = echelle(R, .62); prisme(b, P, P, H, H + 8, WIN.ruban, 4); dalleHaute(b, P, H + 8); for (let i = 0; i < 9; i++) { const x = -X + w * i / 8, h = 7 + 7 * Math.sin(i / 8 * PI); for (const y of [-Y, Y]) cube(b, x, y * .97, H - 6, .5, h + 6, 1.1, fonce(b.col, 1.1)); cube(b, x, -Y - .1, H - 6, .16, h + 6, .16, cr, 'neon'); } couronne(b, R, H - 6, cr, .3); feu(0, Y, H + 15); feu(-X, -Y, H + 8);
    }
  }

  for (const b of B) b.s ? bordDeRoute(b) : auLoin(b);
  if (Decor.souffle()) yield; C.dessiner(); if (Decor.souffle()) yield; if (cabines.length) for (const c of cabines) { const p = c.m.pt(c.u, c.z, 0); L.pose('cabine', p[0], p[1], p[2], c.m.tx, c.m.tz, c.sx, 1, 1); }
  const M = L.dessiner();
  // Le reflet, flou, ne garde que les façades et leurs lignes lumineuses : le relief n'y apporte rien
  if (Decor.souffle()) yield; S.sansReflet = [...(S.sansReflet || []), ...Object.keys(M).filter(k => !['neon', 'cube', 'cabine'].includes(k)).map(k => M[k])];
  // Portée de chaque module (m) : plus loin, le dessin de la façade suffit. Réglée une fois que le tri des instances est prêt.
  const PORTEE = { cube: 420, neon: 1e9, cabine: 300, cadre: 150, arche: 150, balcon: 135, escalier: 150, trames: 150, pleins: 160, bandes: 155, saillies: 140, blocs: 160, toits: 320, machines: 220, menus: 110 };
  let regle = false; tick(() => { if (regle) return; for (const k in M) { const lot = M[k].userData.tri; if (lot && lot.sph) { lot.max = Math.min(lot.max, PORTEE[k] || 110); regle = true; } } }); if (pubs.length) quads(pubs, Immeubles.pub, { noRecv: 1 });
  many(new THREE.OctahedronGeometry(.75, 1), Immeubles.feu, feux.map(p => ({ x: p[0], y: -p[2], z: p[1] })));

  // Les cabines montent, s'arrêtent, redescendent
  if (M.cabine) {
    const a = M.cabine.instanceMatrix, ordre = cabines.slice().sort((p, q) => Math.min(9, Math.floor(p.z / 5)) - Math.min(9, Math.floor(q.z / 5)));
    tick(t => { ordre.forEach((c, i) => { const u = ((t / (c.h * .55 + 6) + c.k) % 2 + 2) % 2, v = Math.max(0, Math.min(1, ((u < 1 ? u : 2 - u) - .12) / .76)); a.array[i * 16 + 13] = c.z + c.h * v * v * (3 - 2 * v); }); a.needsUpdate = true; });
  }
});
