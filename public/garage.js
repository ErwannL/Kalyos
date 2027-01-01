/* Garage : personnalisation des voitures (peinture, finition, motif, jantes, néon, aileron) et matières communes.

   ---------- Ce qu'un modèle de voiture doit fournir ----------
   Cars.hd.<thème>() et Cars.loin.<thème>() renvoient
     { body: [[géométrie, matière, options]], wheel: [...], hub: [...], steer: { parts, at, tilt },
       at: [[x, z, directrice]], r, l, eye, pipes }.
   Avant = +x, haut = +y, droite = +z, en mètres, sol à y = 0. Pour profiter de tout ce fichier sans rien d'autre :
     - peinture de la carrosserie : matière 'paint' avec l'option { tint: 1 } (finitions et motifs)
     - seconde couleur : matière 'accent' (couleur d'accent, même finition)
     - jantes : matière 'rim' ; pneus : 'tyre' ; disques : 'disc' (rougissent au freinage) ; miroirs : 'mirror'
   Facultatif, dans une géométrie 'prop' (Decor.tint), l'option `tint` accepte aussi ces codes :
     2 jante, 3 accent, 4 disque de frein, 5 feu de recul, 6 pneu, 7 carbone (ailerons), 8 feu stop.
   Cadrans réels : attribut `lim` = (u, v, valeur, code) sur le disque ou le rectangle, u et v de -1 à 1 (v vers le haut), code :
     10 compte-tours, 11 vitesse, 12 petit cadran (valeur 0 à 1), 13 diode de régime (valeur = rang 0 à 1),
     14 écran de monoplace, 15 grand écran central, 16 petit afficheur de vitesse, 17 GPS de rallye, 18 boussole, 19 inclinomètre.
     Code -7 : pièce mobile de l'aileron (pivot u, v ; angle). Code -8 : balai d'essuie-glace du 4x4 (lim.xyz = pivot).
   Salissure : attribut d'instance iSale = (quantité 0 à 1, +2 pour les roues et les ponts ; roulis ; tangage ; cap). Lumière émise des pièces 'prop' (aux.x) :
     +100 = exposé à la boue, +200 = intérieur (reste propre), sinon d'après la position. Code tint 9 (ailerons) : phare blanc allumé.
   Facultatif : ponts, liens, suspension (voir car-4x4.js et flush dans world.js).
   Facultatif : ailerons: { sport | cygne | enorme: géométrie } (sinon ils sont fabriqués ici d'après `ancrage`),
     ancrage: { x, y, z, demi } (milieu du pied, hauteur du coffre, écart des pieds, demi-envergure), sansAileron: 1.

   ---------- Style ----------
   { peinture: '#hex', accent: '#hex', finition, motif, jantes, neon, aileron, numero (facultatif, 0 à 99) } */
const Garage = (() => {
  const options = {
    finition: [['brillant', 'Brillant'], ['mat', 'Mat'], ['metal', 'Métallisé à paillettes'], ['nacre', 'Nacré'], ['cameleon', 'Caméléon'], ['chrome', 'Chrome'], ['carbone', 'Carbone satiné']],
    motif: [['origine', "Livrée d'usine"], ['uni', 'Uni'], ['bandes', 'Bandes'], ['damier', 'Damier'], ['flammes', 'Flammes'], ['eclats', 'Éclats'], ['degrade', 'Dégradé'], ['camouflage', 'Camouflage'], ['circuit', 'Circuit imprimé'], ['numero', 'Numéro'], ['raid', 'Rallye-raid'], ['relief', 'Courbes de niveau']],
    jantes: [['origine', "D'origine"], ['argent', 'Argent'], ['noir', 'Noir'], ['blanc', 'Blanc'], ['or', 'Or'], ['bronze', 'Bronze'], ['chrome', 'Chrome'], ['rouge', 'Rouge'], ['bleu', 'Bleu'], ['rose', 'Rose'], ['vert', 'Vert'], ['peinture', 'Couleur peinture'], ['accent', "Couleur d'accent"]],
    neon: [['aucun', 'Aucun'], ['peinture', 'Couleur peinture'], ['accent', "Couleur d'accent"], ['cyan', 'Cyan'], ['bleu', 'Bleu'], ['violet', 'Violet'], ['rose', 'Rose'], ['rouge', 'Rouge'], ['orange', 'Orange'], ['vert', 'Vert'], ['blanc', 'Blanc'], ['arc', 'Arc-en-ciel']],
    aileron: [['aucun', 'Aucun'], ['sport', 'Sport'], ['cygne', 'Col de cygne'], ['enorme', 'Énorme']],
  };
  for (const k in options) options[k] = options[k].map(([id, nom]) => ({ id, nom }));
  options.palette = [['blanc', 'Blanc glacier', '#f5f7f8'], ['argent', 'Argent', '#b4bcc6'], ['gris', 'Gris ciment', '#7c858d'], ['anthracite', 'Anthracite', '#33383f'], ['noir', 'Noir nuit', '#0d0f13'],
    ['rouge', 'Rouge course', '#d81420'], ['bordeaux', 'Bordeaux', '#6b0f20'], ['corail', 'Corail', '#ff5a4a'], ['orange', 'Orange braise', '#ff5a1f'], ['ambre', 'Ambre', '#ff9a1a'], ['jaune', 'Jaune éclair', '#ffd200'],
    ['citron', 'Citron acide', '#c8f01e'], ['vert', 'Vert piste', '#19a63c'], ['foret', 'Vert forêt', '#0f4a34'], ['menthe', 'Menthe', '#5fe0b0'], ['turquoise', 'Turquoise', '#12b8b0'], ['cyan', 'Cyan néon', '#12c4f2'],
    ['ciel', 'Bleu ciel', '#6db8f2'], ['bleu', 'Bleu mistral', '#1573c9'], ['royal', 'Bleu royal', '#1838c8'], ['marine', 'Bleu marine', '#0e1f4d'], ['violet', 'Violet minuit', '#5a22c8'], ['lilas', 'Lilas', '#b49cf0'],
    ['magenta', 'Magenta', '#d81e9b'], ['rose', 'Rose bonbon', '#ff5fa8'], ['sable', 'Sable', '#d8bf94'], ['cuivre', 'Cuivre', '#b8622e'], ['or', 'Or', '#d9a62e']].map(([id, nom, hex]) => ({ id, nom, hex }));

  const THEMES = ['stade', 'tokyo', 'touge', 'canyon', 'boue'];
  const DEFAUTS = {
    stade: { peinture: '#ff5a1f', accent: '#eef1f4', neon: 'aucun', aileron: 'sport' },
    tokyo: { peinture: '#1573c9', accent: '#12c4f2', neon: 'peinture', aileron: 'sport' },
    touge: { peinture: '#f5f7f8', accent: '#111318', neon: 'aucun', aileron: 'aucun' },
    canyon: { peinture: '#c8321e', accent: '#f3e6cf', neon: 'aucun', aileron: 'aucun' },
    boue: { peinture: '#f0a800', accent: '#f1ede2', neon: 'aucun', aileron: 'enorme' },
  };
  // Noms propres au 4x4 : mêmes identifiants, autres pièces
  const NOMS_BOUE = { aileron: { aucun: 'Toit nu', sport: 'Rampe de phares', cygne: 'Galerie légère', enorme: "Galerie d'expédition" } };
  // Options à montrer pour un monde : [{ id, nom }]
  const choix = (liste, th) => { const N = th === 'boue' && NOMS_BOUE[liste]; return N ? options[liste].map(o => ({ ...o, nom: N[o.id] || o.nom })) : options[liste]; };
  const defaut = th => ({ finition: 'brillant', motif: 'origine', jantes: 'origine', ...(DEFAUTS[th] || DEFAUTS.stade) });

  /* ---------- styles prêts pour la carte graphique ---------- */
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  // [couleur, rugosité, métal]
  const JANTES = { argent: ['#cfd4da', .28, .9], noir: ['#15161a', .32, .5], blanc: ['#eef0f2', .3, .1], or: ['#e0a936', .24, .95], bronze: ['#8a5a34', .32, .9], chrome: ['#f2f4f7', .06, 1], rouge: ['#c9141f', .28, .4], bleu: ['#1a50d8', .28, .5], rose: ['#ff3f95', .3, .3], vert: ['#2fc04a', .3, .3] };
  const NEONS = { cyan: '#19d3ff', bleu: '#2a56ff', violet: '#8a2bff', rose: '#ff2d95', rouge: '#ff1f2e', orange: '#ff7a1a', vert: '#2bff6a', blanc: '#e8f0ff' };
  const rang = (liste, id) => Math.max(0, options[liste].findIndex(o => o.id === id)), prets = new Map();
  const luminance = c => c.r * .21 + c.g * .72 + c.b * .07;
  function style(q, th) {
    if (!q) q = {}; if (q === 'panda') q = '#f5f7f8';
    const cle = th + (typeof q === 'string' ? q : [q.peinture, q.accent, q.finition, q.motif, q.jantes, q.neon, q.aileron, q.numero].join()); let s = prets.get(cle); if (s) return s;
    const o = { ...defaut(th) }; if (typeof q === 'string') o.peinture = q; else if (q) for (const k in q) if (q[k] !== undefined && q[k] !== null) o[k] = q[k];
    const p = lin(o.peinture); let a = lin(o.accent);
    if (typeof q === 'string' && th === 'stade' && Math.min(p.r, p.g, p.b) > .55) a = lin('#1b385c'); // voiture blanche : livrée bleu nuit
    const n = q && q.numero !== undefined ? q.numero : Math.floor((p.r * 317 + p.g * 571 + p.b * 913) % 90) + 7, J = JANTES[o.jantes], j = o.jantes === 'peinture' ? [p, .3, .3] : o.jantes === 'accent' ? [a, .3, .3] : J ? [lin(J[0]), J[1], J[2]] : null;
    const neon = o.neon === 'aucun' ? null : o.neon === 'arc' ? 'arc' : vif(o.neon === 'peinture' ? p : o.neon === 'accent' ? a : lin(NEONS[o.neon] || '#ffffff'));
    s = { peinture: p, accent: a, finition: rang('finition', o.finition), motif: rang('motif', o.motif), numero: n % 100, jante: j ? [j[0].r, j[0].g, j[0].b, Math.round(j[1] * 100) + j[2] * .98] : [1, 1, 1, -1], neon, aileron: o.aileron, gabarit: Math.max(0, THEMES.indexOf(th)) };
    if (prets.size > 300) prets.clear(); prets.set(cle, s); return s;
  }
  // Un néon éclaire : on garde la teinte mais on monte la couleur à pleine intensité
  function vif(c) { const m = Math.max(c.r, c.g, c.b, .02), b = Math.min(1, luminance(c) * 1.3 + .45); return new THREE.Color(c.r / m * b, c.g / m * b, c.b / m * b); }
  const arc = t => new THREE.Color().setHSL((t * .12) % 1, 1, .5).convertSRGBToLinear();
  const paquet = c => c ? Math.round(Math.sqrt(Math.min(1, c.r)) * 255) * 65536 + Math.round(Math.sqrt(Math.min(1, c.g)) * 255) * 256 + Math.round(Math.sqrt(Math.min(1, c.b)) * 255) : -1;

  /* ---------- chiffres des portières et des écrans ---------- */
  const uni = {
    gChif: { value: null }, gCiel: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] }, gSolC: { value: new THREE.Color('#33363a') }, gGen: { value: new THREE.Vector4(0, 0, 0, 6) },
    gRoute: { value: new THREE.Vector4() }, gDer: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, gDerC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
    gBoue: { value: new THREE.Vector4(.09, .055, .03, 0) }, gCarte: { value: new THREE.Vector4() }, gPiste: { value: Array.from({ length: 16 }, (_, i) => new THREE.Vector2((i - 3) * 12, 0)) }, // salissure (couleur, genre : 0 boue, 1 poussière, 2 neige) ; route devant le cockpit
  };
  function chiffres() {
    if (uni.gChif.value) return;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); g.scale(.5, .5); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; // sans mipmaps : pas de trait au passage d'un chiffre au suivant
   
    const peindre = () => { g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 256); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      [...'0123456789NR-'].forEach((q, i) => { g.save(); g.beginPath(); g.rect(i * 128 + 2, 0, 124, 256); g.clip(); g.translate(i * 128 + 64, 138); g.font = '900 226px "Saira Condensed","Arial Narrow","DejaVu Sans Condensed",sans-serif'; const w = g.measureText(q).width; g.scale(Math.min(1.15, 108 / w), 1); g.fillText(q, 0, 0); g.restore(); });
      g.font = '800 92px "Saira Condensed","Arial Narrow","DejaVu Sans Condensed",sans-serif'; g.save(); g.translate(1856, 66); g.scale(Math.min(1, 370 / g.measureText('KM/H').width), 1); g.fillText('KM/H', 0, 0); g.restore(); g.save(); g.translate(1856, 194); g.scale(Math.min(1, 370 / g.measureText('TR/MIN').width), 1); g.fillText('TR/MIN', 0, 0); g.restore(); t.needsUpdate = true; };
    peindre(); if (document.fonts) document.fonts.load('900 200px "Saira Condensed"', '0123').then(f => { if (f.length) peindre(); }).catch(() => {}); uni.gChif.value = t;
  }

  /* ================= Programmes ================= */
  /* Attributs d'instance, 4 vec4 : iAcc (accent ; pour les roues : couleur et matière de jante), iSty (finition, motif, gabarit, numéro),
     iEtat (km/h, régime, rapport, chaleur des freins), iFeu (stop, recul, aileron mobile, néon compacté) */
  const VS_TETE = `attribute float wind;varying float gOc;attribute vec4 iAcc,iSty,iFeu,iSale;varying vec3 gPos,gNor,gTeinte,gNeon;varying vec4 gAcc,gSty,gSal;
    vec3 gDepaq(float f){if(f<0.)return vec3(0.);vec3 c=vec3(floor(f/65536.),mod(floor(f/256.),256.),mod(f,256.))/255.;return c*c;}
    `;
  const VS_CORPS = `gOc=wind;gPos=position;gNor=normal;gAcc=iAcc;gSty=iSty;gSal=iSale;gNeon=gDepaq(iFeu.w);gTeinte=vec3(1.);
    #ifdef USE_INSTANCING_COLOR
    gTeinte=instanceColor;
    #endif
    `;
  const OUTILS = `
    // Dérivées prises une fois, en tête de programme (AMORCE). Prises dans un « if », elles obligent le compilateur de Windows (Direct3D) à tout dérouler : 20 à 40 s par matière.
    vec3 gFw=vec3(0.),gDx=vec3(0.),gDy=vec3(0.);float gPx=1e-5,gFlo=0.;
    #if __VERSION__>=300
    #define gLire(t,u) textureLod(t,u,0.)
    #else
    #define gLire(t,u) texture2D(t,u)
    #endif
    float gH(vec2 p){p=fract(p*vec2(.1031,.1131));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*1.7+p.y*13.1);}
    float gH3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
    float gBruit(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(gH(i),gH(i+vec2(1.,0.)),f.x),mix(gH(i+vec2(0.,1.)),gH(i+1.),f.x),f.y);}
    `;
  // Le monde vu dans un reflet : ciel, silhouettes, vitrines, sol. o : position monde, h : hauteur au-dessus du sol, net : 1 pour un miroir
  const FOND = `
    uniform vec3 gCiel[3],gSolC;uniform vec4 gGen;
    float gFlou(vec3 d,vec3 o){float ty=gGen.x;vec2 q=(o.xz+d.xz/(length(d.xz)+1e-3)*(ty<.5?70.:ty<1.5?13.:ty<2.5?22.:ty<3.5?120.:26.))/(ty>.5&&ty<1.5?4.:9.);return clamp(length(fwidth(q))*1.6-.2,0.,1.);}
    vec3 gFond(vec3 d,vec3 o,float h,float net){
      float l=length(d.xz)+1e-3,ty=gGen.x,nuit=gGen.y;
      vec3 haze=gCiel[2]*(nuit>.5?.6:.9);
      if(d.y<0.){float t=h/max(-d.y,.002);vec3 s=gSolC*(ty>.5&&ty<1.5?1.:.85+.3*net*gBruit((o.xz+d.xz*t)*3.));return mix(haze,s,exp(-t*.03));}
      vec3 c=mix(mix(gCiel[2],gCiel[1],smoothstep(0.,.3,d.y)),gCiel[0],smoothstep(.2,.85,d.y));
      float R=ty<.5?70.:ty<1.5?13.:ty<2.5?22.:ty<3.5?120.:26.;vec2 p=o.xz+d.xz/l*R;float e=d.y/l*R+h;
      vec2 q=p/(ty>.5&&ty<1.5?4.:9.);float flou=gFlo;
      if(ty>.5&&ty<1.5){ // rue de Tokyo : façades, fenêtres et enseignes
        vec2 i=floor(q);float a=gH(i),H=mix(12.+16.*a,18.,flou);vec3 f=vec3(.018,.016,.034);
        vec2 w=vec2((q.x+q.y)*3.,e*.62);float on=step(.62,gH(floor(w)+i*7.))*step(.2,fract(w.x))*step(.3,fract(w.y));f+=mix(on,.18,flou)*mix(vec3(1.,.72,.4),vec3(.5,.75,1.),step(.6,gH(i+3.)))*.55;
        float en=smoothstep(2.4,2.8,e)*smoothstep(6.8,6.4,e)*step(.35,gH(i+9.));vec3 k=.5+.5*cos(6.283*(gH(i+5.)+vec3(0.,.33,.67)));f+=mix(en*k*k*2.6,vec3(.5,.22,.55)*smoothstep(9.,3.,e),flou);
        return mix(f,c,smoothstep(H-.4,H+.4,e));}
      float H=ty<.5?6.+9.*gBruit(p*.07):ty<2.5?7.+7.*gBruit(p*.16):ty<3.5?10.+34.*gBruit(p*.018):8.+11.*gBruit(p*.13);
      vec3 f=ty<.5?vec3(.05,.1,.035)*(.6+.8*gBruit(p*.4)):ty<2.5?vec3(.006,.011,.012):ty<3.5?vec3(.3,.11,.05)*(.7+.5*fract(e*.11)):vec3(.035,.05,.026)*(.5+.9*gBruit(vec2(p.x+p.y,e*.35)*.9));
      return mix(f,c,smoothstep(-1.2,1.2,(e-H)));
    }`;
  /* Motifs. Repère déplié continu : x le long de la voiture, v = |z| - y + ceinture (vaut |z| sur le dessus, puis descend le long des flancs).
     g : (demi-longueur, demi-largeur, échelle, hauteur de ceinture). Renvoie (accent, version sombre, version claire, lumière). */
  const GAB = '\nvec4 gGab(float t){return t<.5?vec4(2.35,.8,.55,.72):t<1.5?vec4(2.21,.9,1.,.87):t<2.5?vec4(2.1,.83,.92,.87):t<3.5?vec4(2.3,.95,1.05,.95):vec4(2.02,.83,1.12,1.14);}\n';
  const MOTIFS = `
    uniform sampler2D gChif;
    float gB(float x,float px){return clamp(.5+x/px,0.,1.);}
    float gLettre(vec2 q,float i){if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 0.;return gLire(gChif,vec2((i+clamp(q.x,.02,.98))/16.,q.y)).r;}
    float gNombre(vec2 q,float n){ // q : -1 à 1, deux chiffres au plus
      if(n<9.5)return gLettre(q*vec2(.9,.5)+.5,n);
      return q.x<0.?gLettre(vec2(q.x+1.,q.y*.5+.5),floor(n/10.)):gLettre(vec2(q.x,q.y*.5+.5),mod(n,10.));}
    vec4 gMotif(int id,vec3 p,vec3 n,vec4 g){
      float az=abs(p.z),k=g.z,v=az-p.y+g.w,X=p.x/g.x,px=gPx;vec4 r=vec4(0.);
      if(id==2){
        r.x=gB(min(az-.085*k,.27*k-az),px)+gB(min(az-.3*k,.325*k-az),px);
        if(k>.6)r.x+=gB(min(p.y-.335,.4-p.y),px)*step(.55,abs(n.z))+gB(min(p.y-.42,.434-p.y),px)*step(.55,abs(n.z));}
      else if(id==3){
        float c=.115*mix(.75,1.,k);vec2 q=vec2(p.x,v)/c,i=floor(q);float f=smoothstep(.28,-.62,X+(gH(i)-.5)*.42);vec2 b=abs(fract(q)-.5);
        r.x=mod(i.x+i.y,2.)*gB((f*.56-max(b.x,b.y))*c,px)*step(.02,f);}
      else if(id==4){ // flammes : langues effilées qui partent du nez
        for(int o=0;o<2;o++){float w=(o==0?.19:.13)*mix(.7,1.,k),d=o==0?0.:.17,q=(v+(o==0?0.:.05))/w+.42*sin(p.x*3.6+float(o)*2.)*smoothstep(1.,.2,X)+.16*sin(p.x*8.3),L=floor(q),t=abs(fract(q)-.5)*2.;
          float lg=g.x*(.62+1.*gH(vec2(L,3.+float(o))))*(o==0?1.:.72),a=(g.x*1.02-d-p.x)/lg,W=1.45*(1.-pow(clamp(a,0.,1.),.62));if(o==1)W=W*.62-.12;float m=gB((W-t)*w*.5,px)*step(a,1.);if(o==0)r.x=m;else r.z=m;}
        r.y=0.;}
      else if(id==5){ // éclats : lames obliques qui s'élancent de l'arrière
        for(int o=0;o<2;o++){float w=o==0?.13:.055,b=(v-.42*p.x)*mix(1.35,1.,k),a=p.x+.42*v,L=floor(b/w),t=fract(b/w),h=gH(vec2(L,7.+float(o)*5.)),fin=-g.x*1.1+(o==0?.5+2.6*h*h:.3+3.3*h*h);
          float m=gB(min(fin-a-t*w*2.6,min(t,1.-t)*w+.002),px);if(o==0){if(h>.52)r.x=m;else r.y=m;}else if(h>.55){r.x=max(r.x*(1.-m),0.);r.y*=1.-m;r.z=m*step(.8,h);if(h<.8)r.x=max(r.x,m);}}}
      else if(id==6){r.x=smoothstep(.52,-.78,X+.22*(v/g.y-.7));}
      else if(id==7){ // camouflage à facettes
        float c=.3*mix(.65,1.,k);vec2 q=vec2(p.x+v*.5,v*.87)/c,i=floor(q),f=fract(q);float s=step(f.x,f.y);vec2 u=i+vec2(0.,s*.5);float h=gH(u*1.7+3.)*.55+gH(floor(u*.5)+11.)*.45;
        h=mix(h,.5,smoothstep(.3,1.,px/c));if(h>.64)r.x=1.;else if(h<.4)r.y=.75;else if(h<.47)r.z=.3;}
      else if(id==8){ // circuit imprimé : pistes à 45 degrés et pastilles
        float c=.078*mix(.75,1.,k);vec2 q=vec2(p.x,v)/c,i=floor(q),f=fract(q)-.5;float h=gH(i),d,e=.055;
        if(h<.36)d=min(abs(f.x+f.y-.5),abs(f.x+f.y+.5))*.707;else if(h<.72)d=min(abs(f.x-f.y-.5),abs(f.x-f.y+.5))*.707;
        else if(h<.86)d=min(abs(f.x),abs(f.y));else{d=abs(length(f)-.2);d=min(d,max(.2-length(f)+.04,min(abs(f.x),abs(f.y))));e=.075;}
        float m=gB((e-d)*c,px)*(1.-.75*smoothstep(.12,.5,px/c));m=mix(m,.16,smoothstep(.2,.6,px/c));
        float z=smoothstep(-.12,.3,gBruit(vec2(p.x*1.5+3.,v*2.2))-.42+.32*smoothstep(.6,-.9,X));r.x=m*z;r.y=.35*z*(1.-m);r.w=r.x;}
      else if(id==10){ // rallye-raid : grands biseaux qui se dispersent en éclats de terre vers l'arrière
        float t=p.x*.86+v*.52,bord=.12*sin(v*7.)+.10*(gBruit(vec2(v*9.,3.))-.5);r.y=gB(-.35+bord-t,px)*.9;r.x=gB(min(t+.29-bord,.02-t+bord*.4),px);r.z=gB(min(t-.07-bord*.4,.12+bord*.4-t),px);
        vec2 q=vec2(t*7.,v*11.),i=floor(q);float h=gH(i),d=length(fract(q)-.5-.25*(vec2(gH(i+3.),gH(i+7.))-.5));float e=smoothstep(.95,.0,abs(t+.35)*1.4);float m=gB((.42*e*h-d)*.09,px);r.x=max(r.x,m*step(t,-.3)*step(.45,h));r.y=max(r.y,m*step(-.3,t)*step(t,.02)*.9);r.x*=1.-r.y*step(-.29,t);}
      else if(id==11){ // courbes de niveau d'une carte de terrain, une maîtresse sur cinq
        vec2 q=vec2(p.x,v)*1.9/mix(.75,1.,k);float a=(gBruit(q+4.)*.62+gBruit(q*2.1+9.)*.28+gBruit(q*4.3)*.1)*16.,w=24.*px/mix(.75,1.,k)+1e-4,d=abs(fract(a)-.5),n5=mod(floor(a),5.);
        float ep=n5<.5?.16:.06;r.x=clamp((ep-(.5-d))/w*.9+.5,0.,1.)*(1.-smoothstep(.5,1.1,w));r.x=mix(r.x,.18,smoothstep(.35,1.1,w));r.y=.32*smoothstep(6.5,5.5,a);}
      return r;
    }
    // Pastille et numéro posés sur les flancs, le capot et le toit
    void gPastille(inout vec3 c,vec3 p,vec3 n,vec4 g,float t,vec3 acc,vec3 nb,float num){
      vec4 s=t<.5?vec4(-.8,.9,.155,.075):t<1.5?vec4(.13,.63,.235,.24):t<2.5?vec4(.16,.66,.205,.22):t<3.5?vec4(.1,.68,.25,.27):vec4(.08,.78,.235,.25);vec2 q;float R;
      if(abs(n.y)<.62&&abs(n.z)>.3){q=vec2(sign(p.z)*(p.x-s.x),p.y-s.y);R=s.z;}
      else if(n.y>.5){float x0=t<.5?1.02:p.x>.7?(t>3.5?1.3:1.42):-.45;q=vec2(p.z,p.x-x0);R=x0<0.?s.w*1.35:s.w;}else return;
      float d=length(q),px=gPx;c=mix(c,acc,gB(R*1.12-d,px));c=mix(c,nb,gB(R*1.05-d,px)*gB(d-R*.97,px));
      float m=smoothstep(.35,.6,gNombre(q/(R*vec2(.66,.78)),num));c=mix(c,nb,m*step(d,R));
    }
    // Couleur finale de la tôle : c = peinture à nu
    float gLum=0.;
    vec3 gDecor(vec3 c){
      int id=int(gSty.y+.5);vec4 g=gGab(gSty.z);vec3 a=gAcc.rgb,o=c;if(id<2)return c;
      if(id==9){float L=dot(a,vec3(.3,.6,.1));float az=abs(gPos.z);float px=gPx;c=mix(c,a,gB(min(gPos.y-.3*g.w,.36*g.w-gPos.y),px)*step(.5,abs(gNor.z)));gPastille(c,gPos,normalize(gNor),g,gSty.z,a,L>.25?vec3(.008,.009,.012):vec3(.88),gSty.w);return c;}
      vec4 m=clamp(gMotif(id,gPos,normalize(gNor),g),0.,1.);c=mix(c,o*.16+vec3(.003),m.y);c=mix(c,a,m.x);c=mix(c,mix(a,id==4?vec3(1.,.62,.08):vec3(1.,.95,.85),id==4?.85:.62),m.z);gLum=m.w;return c;}
    `;

  /* ---------- salissure : boue, poussière ou neige ----------
     gCrasse(p, n, s) : (couverture, relief, part mouillée). s = gSal.x ; à partir de 2, repère d'une roue ou d'un pont (centre = moyeu).
     Projections en éventail derrière les roues, bas de caisse, arrière, coulures, taches rondes : tout grandit avec s. */
  const SALETE = `
    uniform vec4 gBoue;
    float gTaches(vec2 q,float c,float dens){vec2 i=floor(q/c),f=fract(q/c)-.5,h=vec2(gH(i+1.7),gH(i+8.3))-.5;float r=.46*gH(i+4.1);r*=step(1.-dens,gH(i+12.9));vec2 d=f-h*(1.-2.*r)*.9;float a=atan(d.y,d.x);d+=.16*r*vec2(sin(a*2.+h.x*30.),cos(a*3.+h.y*20.));return smoothstep(0.,.05,r*(.78+.3*gBruit(q/c*4.3))-length(d*vec2(.82,1.1)));}
    vec3 gCrasse(vec3 p,vec3 n,float s){
      float px=gPx;vec3 a=abs(n);vec2 q;float z;
      if(s>1.5){s-=2.;float ray=length(p.xy),R=gSty.z<.5?.42:gSty.z<1.5?.335:gSty.z<2.5?.305:gSty.z<3.5?.345:.42;q=a.z>.6?p.xy:vec2(atan(p.y,p.x)*R,p.z);
        z=.92+.25*smoothstep(R-.012,R-.03,ray)-.3*smoothstep(R*.62,R*.4,ray);}
      else{vec4 g=gGab(gSty.z);q=a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy;float y=p.y/g.w,az=abs(p.z)/g.y,cote=smoothstep(.55,.85,az);
        z=.95*smoothstep(.98,.3,y)*mix(.75,1.,cote);
        for(int k=0;k<2;k++){float d=(k==0?.61:-.61)*g.x-p.x,h=.92+.2*smoothstep(0.,.8,d)-.55*smoothstep(.5,1.35,d);z=max(z,cote*smoothstep(-.42,.02,d)*smoothstep(1.45,.25,d)*smoothstep(h+.24,h-.38,y)*1.12);}
        z=max(z,smoothstep(.35,.8,-n.x)*smoothstep(-.7,-.85,p.x/g.x)*mix(1.12,.5,smoothstep(.5,1.55,y)));
        z=max(z,smoothstep(.35,.8,n.x)*smoothstep(.6,.8,p.x/g.x)*mix(1.,.22,smoothstep(.35,.95,y)));
        z=max(z,.2+.18*smoothstep(.5,1.,az));}
      if(s<.004)return vec3(0.);
      float b1=gBruit(q*3.1+gSty.w),b2=gBruit(q*10.7+3.),b3=mix(gBruit(q*41.)*.6+gBruit(q*97.)*.4,.5,smoothstep(.004,.02,px));
      float vert=1.-smoothstep(.4,.8,a.y),coul=gBruit(vec2(q.x*31.,q.y*2.6+b1*2.))*vert,file=gBruit(vec2(q.x*2.1,q.y*19.));
      float ch=z*1.22+(b1-.5)*.62+(b2-.5)*.42+(b3-.5)*.26+(coul-.42*vert)*.34*z+(file-.5)*.16,se=1.95-1.62*pow(s,.62),e=ch-se;
      float co=smoothstep(0.,.11,e),dens=clamp((z*1.15-.05)*s*1.25,0.,.8),t=0.;
      if(gBoue.w<.5&&px<.02){t=gTaches(q,.085,dens*.32);t=max(t,gTaches(q+.37,.034,dens*.8)*smoothstep(.014,.005,px));t=max(t,gTaches(q+.71,.015,dens)*smoothstep(.007,.003,px));}
      float voile=clamp((ch-se+.62)*.95,0.,1.)*mix(.55,.8,b3);voile*=voile; // film séché, plus léger, autour des paquets
      float h=clamp(e*1.6,0.,1.)*(.45+.55*b3)+t*.35;
      return vec3(max(max(co*.97,t*.96),voile*.62*min(1.,s*2.5)),h,clamp(max(co*smoothstep(.12,.5,e),t*.6)*mix(.4,1.,b2),0.,1.));
    }
    vec3 gTerre(vec3 k){return gBoue.w>1.5?gBoue.rgb*(.86+.14*k.y):gBoue.w>.5?gBoue.rgb*(.8+.35*k.y):gBoue.rgb*mix(1.6,.55,k.z)*(.82+.4*k.y);}
    vec3 gBosse(vec3 N,vec3 dx,vec3 dy,float hx,float hy,float k){vec3 r1=cross(dy,N),r2=cross(N,dx);float d=dot(dx,r1);vec3 g=sign(d)*(hx*r1+hy*r2)*k;return normalize((abs(d)+1e-12)*N-g);}
    `;
  // Tôle sale : la boue recouvre la couleur, éteint le vernis et donne du relief
  const SALIR = `
    {vec3 gk=vec3(0.);if(gSal.x>.004)gk=gCrasse(gPos,normalize(gNor),gSal.x);float gkx=dFdx(gk.y),gky=dFdy(gk.y);if(gk.x>.002){
      diffuseColor.rgb=mix(diffuseColor.rgb,gTerre(gk),gk.x);roughnessFactor=mix(roughnessFactor,gBoue.w>.5?.95:mix(.93,.38,gk.z*gk.z),gk.x);metalnessFactor*=1.-gk.x;gVer*=1.-gk.x;gLum*=1.-gk.x;
      normal=normalize(mix(normal,gBosse(normal,gDx,gDy,gkx,gky,.007),gk.x));}}`;
  /* Finitions, juste avant l'éclairage : gM = part de tôle peinte. Modifie diffuseColor, rugosité, métal, normale (paillettes) et vernis. */
  const FINITION = `
    float gVer=clearcoat,gVerR=clearcoatRoughness;vec3 gVue=normalize(vViewPosition),gRm=inverseTransformDirection(reflect(-gVue,geometryNormal),viewMatrix);float gF=pow(1.-clamp(dot(geometryNormal,gVue),0.,1.),5.),gK=.55;
    if(gM>.01){
      int f=int(gSty.x+.5);float nv=clamp(dot(normal,gVue),0.,1.);vec3 c=diffuseColor.rgb;float ru=roughnessFactor,me=metalnessFactor;
      if(f==0){ // laque : base plus profonde vue de biais, un soupçon de métal, vernis très net par-dessus
        float b=nv*(1.55-.55*nv);c=mix(c*c*.5+c*.26,c*.96,b);ru=.36;me=mix(.32,.12,smoothstep(.45,.9,dot(c,vec3(.3,.6,.1))));gVerR=.035;gK=.8;}
      else if(f==1){ru=.58;me=.05;gVer=0.;gK=0.;c*=.94;}
      else if(f==2){ // paillettes : cellules toujours plus grosses qu'un pixel
        float pas=max(1.,gPx*520.),lv=log2(pas),a=floor(lv),t=lv-a;vec3 n1=vec3(0.);float ec=0.;
        for(int i=0;i<2;i++){vec3 q=floor(gPos*520./exp2(a+float(i)));float w=i==0?1.-t:t;vec3 h=vec3(gH3(q),gH3(q+17.3),gH3(q+41.7))-.5;n1+=h*w;ec+=w*pow(gH3(q+5.),18.);}
        normal=normalize(normal+n1*.55/(1.+lv*1.5));ru=.3;me=.78;c=c*1.25+ec*.4/(1.+lv)*(c+.1);}
      else if(f==3){ // nacré : la teinte glisse vers sa voisine sur les bords, reflet laiteux
        vec3 h=c.gbr*.55+c.brg*.25+vec3(.12,.1,.16);float b=smoothstep(.15,.95,1.-nv);c=mix(c,h,b*.75);c+=vec3(.06,.05,.075)*pow(nv,3.);ru=.3;me=.45;gVerR=.03;
        vec3 q=floor(gPos*700.);normal=normalize(normal+(vec3(gH3(q),gH3(q+9.),gH3(q+27.))-.5)*.12*smoothstep(2.,.6,gPx*700.));}
      else if(f==4){ // caméléon : peinture, accent, puis violet selon l'angle
        float b=1.-nv+.1*normal.x;vec3 k3=mix(gAcc.rgb.brg,vec3(.35,.05,.6),.5);c=mix(c,gAcc.rgb*.9+.02,smoothstep(.12,.42,b)*step(gA,.5));c=mix(c,k3,smoothstep(.45,.85,b));ru=.26;me=.85;c*=1.35;}
      else if(f==5){ru=.055;me=1.;c=mix(vec3(.78),c,.62)*1.05+.05;gVer=0.;gK=1.;}
      else if(f==6){ // carbone satiné : sergé visible de près, teinté dans la masse
        vec3 nn=abs(gNor);vec2 q=(nn.y>.6?gPos.xz:nn.x>.6?gPos.zy:gPos.xy)*85.;vec2 fw=(nn.y>.6?gFw.xz:nn.x>.6?gFw.zy:gFw.xy)*85.;float net=1.-smoothstep(.25,.9,max(fw.x,fw.y));vec2 i=floor(q),r=fract(q)-.5;float s=step(1.5,mod(i.x+i.y,4.));
        float fil=1.-abs(s>.5?r.y:r.x)*1.2;vec3 k=mix(vec3(.022,.023,.026),c*.8,gA>.5?.8:.13);c=k*mix(1.,mix(.55,1.5,s)*fil*1.2,net*(gA>.5?.25:.9));ru=mix(.42,mix(.34,.52,s),net);me=.35;gVer=.35;gVerR=.32;gK=.12;}
      diffuseColor.rgb=mix(diffuseColor.rgb,c,gM);roughnessFactor=mix(roughnessFactor,ru,gM);metalnessFactor=mix(metalnessFactor,me,gM);
      totalEmissiveRadiance+=gAcc.rgb*gLum*gM*(gGen.y>.5?.35:.1);
    }`+SALIR;
  const FINITION_NUE = FINITION.slice(0, FINITION.length - SALIR.length); // sans la salissure : voir car-leger.js
  // Après l'éclairage : reflet du décor dans le vernis, sol sombre sous la caisse, lueur du néon
  /* Ombre des creux, calculée une fois par sommet (patiner, plus bas) : gOc vaut 0 à l'air libre, 1 au fond d'un creux.
     Elle éteint le ciel et les reflets là où ils ne peuvent pas arriver ; rien à calculer par point. */
  const DEPLIER = 'gOc=floor(aux.w*.5)/255.;', CREUSER = `
    {float go=clamp(1.-gOc*.94,.1,1.);reflectedLight.indirectDiffuse*=go;reflectedLight.indirectSpecular*=go*go;reflectedLight.directSpecular*=smoothstep(.0,.6,go);reflectedLight.directDiffuse*=mix(.45,1.,go);}`;
  const REFLET = CREUSER + `
    {vec3 gW=(inverse4g(viewMatrix,-vViewPosition));gFlo=gFlou(gRm,gW);float bas=mix(.42,1.,smoothstep(.06,.5,gPos.y));
      reflectedLight.indirectSpecular*=bas*mix(.3,1.,smoothstep(-.35,.15,gRm.y));reflectedLight.indirectDiffuse*=mix(.48,1.,bas);
      float kk=gK*gVer*(.11+.89*gF)*.9*(1.-gOc)*(1.-gOc);if(gM>.5&&int(gSty.x+.5)==5)kk=.75;
      if(kk>.004){vec3 fo=gFond(gRm,gW,max(gPos.y,.05),0.);if(gM>.5&&int(gSty.x+.5)==5)fo=mix(fo,vec3(dot(fo,vec3(.3,.55,.15))),.45)*mix(1.5,.75,smoothstep(.02,.3,abs(gRm.y)));totalEmissiveRadiance+=fo*kk*(gM>.5&&int(gSty.x+.5)==5?diffuseColor.rgb*1.15:vec3(1.))*mix(.5,1.,bas);}
      float nb=smoothstep(.62,.12,gPos.y)*(.55+.45*clamp(-gNor.y+.3,0.,1.));totalEmissiveRadiance+=gNeon*nb*nb*(diffuseColor.rgb*.6+.03)*(gGen.y>.5?.5:.12);}`;
  const AMORCE = 'gFw=fwidth(gPos);gPx=length(gFw)+1e-5;gDx=dFdx(-vViewPosition);gDy=dFdy(-vViewPosition);\n';
  const FS_TETE = 'varying float gOc;varying vec3 gPos,gNor,gTeinte,gNeon;varying vec4 gAcc,gSty,gSal;float gM=0.,gA=0.;\n' + OUTILS + FOND + GAB + MOTIFS + SALETE + 'vec3 inverse4g(mat4 v,vec3 p){return (vec4(p-v[3].xyz,0.)*v).xyz;}\n';

  /* ---------- matières en deux temps ----------
     Sous Windows, le pilote met 20 à 40 s à traduire la peinture complète. La voiture se montre donc d'abord avec une version simple (même teinte, même motif, sans salissure,
     pastille, cadrans ni décor calculé dans le vernis), prête en quelques secondes ; la version complète se prépare pendant que le jeu tourne (World.embellir), puis prend la place. */
  const simples = new Set();
  function vider(f, signature, corps) { // remplace le corps d'une fonction GLSL
    const a = f.indexOf(signature); if (a < 0) return f; const d = f.indexOf('{', a); let k = 1, i = d + 1; for (; k && i < f.length; i++) k += f[i] === '{' ? 1 : f[i] === '}' ? -1 : 0; return f.slice(0, d + 1) + corps + f.slice(i - 1);
  }
  const CREUX = [['void gPastille(', ''], ['vec3 gCrasse(', 'return vec3(0.);'], ['vec3 gInstrument(', 'return vec3(.015,.05,.06);'], ['vec3 gFond(', 'float s=smoothstep(-.06,.1,d.y);vec3 c=mix(gCiel[2]*.8,mix(gCiel[1],gCiel[0],smoothstep(.2,.85,d.y)),smoothstep(0.,.35,d.y));return mix(gSolC*.9,c,s);']];
  const epurer = f => CREUX.reduce((s, [a, b]) => vider(s, a, b), f);
  function etager(m) {
    if (!api.paliers) return m; const avant = m.onBeforeCompile, cle = m.customProgramCacheKey; simples.add(m); m.userData.simple = true; m.addEventListener('dispose', () => simples.delete(m));
    m.onBeforeCompile = function (s, r) { avant.call(m, s, r); if (m.userData.simple) s.fragmentShader = epurer(s.fragmentShader); }; m.customProgramCacheKey = function () { return cle.call(m) + (m.userData.simple ? '|simple' : ''); }; return m;
  }

  /* Donne finitions et motifs à une matière physique. couleur : code qui remplace <color_fragment> ;
     il doit fixer diffuseColor.rgb, gM (part peinte) et gA (1 = accent). */
  function habiller(m, cle, couleur, avant) {
    chiffres(); m.extensions = { ...(m.extensions || {}), derivatives: true };
    m.onBeforeCompile = s => {
      if (avant) avant(s); Object.assign(s.uniforms, uni);
      const range = cle === 'vernis-f1', T = range ? VS_TETE.replace('attribute float wind;', '') : VS_TETE, C = range ? VS_CORPS.replace('gOc=wind;', DEPLIER) : VS_CORPS; // la monoplace a déjà 15 attributs : son ombre voyage avec le métal
      s.vertexShader = T + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + C);
      let f = s.fragmentShader; if (couleur) f = f.replace('#include <color_fragment>', couleur);
      f = f.replace('#include <lights_physical_fragment>', FINITION + THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = gVer;').replace('material.clearcoatRoughness = clearcoatRoughness;', 'material.clearcoatRoughness = gVerR;'));
      f = f.replace(/#include <aomap_fragment>|\/\*REFLET\*\//, REFLET); s.fragmentShader = FS_TETE + f.replace('void main() {', 'void main() {\n' + AMORCE);
    };
    m.customProgramCacheKey = () => 'garage-' + cle; return cle === 'verni' ? m : etager(m);
  }
  const PEINTURE = 'diffuseColor.rgb*=gTeinte;gM=1.;diffuseColor.rgb=gDecor(diffuseColor.rgb);', ACCENT = 'gM=1.;if(gSty.z>1.5&&gSty.z<2.5&&gSty.y>.5)diffuseColor.rgb=gDecor(gTeinte);else{diffuseColor.rgb=gAcc.rgb;gA=1.;}';
  const phys = o => new THREE.MeshPhysicalMaterial({ roughness: .3, metalness: .2, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.1, ...o });

  /* ---------- pièces multicolores : 'prop' (intérieurs, roues...) et 'verni' (ailerons) ---------- */
  const VS_PROP = `attribute vec4 iAcc,iSty,iEtat,iFeu,iSale;varying vec3 gPos,gNeon,gNor;varying float gExpo,gOc;varying vec4 gAcc,gSty,gEtat,gFeu,gLim,gSal;
    vec3 gDepaq(float f){if(f<0.)return vec3(0.);vec3 c=vec3(floor(f/65536.),mod(floor(f/256.),256.),mod(f,256.))/255.;return c*c;}
    `;
  const AILE_MOBILE = `if(lim.w<-6.5&&lim.w>-7.5){float ga=lim.z*iFeu.z;mat2 gr=mat2(cos(ga),sin(ga),-sin(ga),cos(ga));transformed.xy=lim.xy+gr*(transformed.xy-lim.xy);}
    if(lim.w<-7.5){float ga=(iSale.x>.06?.5-.5*cos(uT*3.4):0.)*1.62,c=cos(ga),s=sin(ga);vec3 k=normalize(vec3(.78,.625,0.)),v=transformed-lim.xyz;transformed=lim.xyz+v*c+cross(k,v)*s+k*dot(k,v)*(1.-c);}\n`;
  // Cadrans et écrans : u = position dans le cadran (-1 à 1), code = gLim.w
  const CADRANS = `
    uniform vec2 gPiste[16];uniform vec4 gCarte;
    float gTexte(vec2 q,float ligne){if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 0.;return gLire(gChif,vec2(.8125+q.x*.1875,(ligne>.5?0.:.5)+q.y*.5)).r;}
    float gEntier(vec2 q,float n,float nb){if(q.x<0.||q.x>=nb||q.y<0.||q.y>1.)return 0.;float i=nb-1.-floor(q.x),P=i<.5?1.:i<1.5?10.:i<2.5?100.:1000.;n=floor(n+.5);if(n<P&&i>.5)return 0.;return gLettre(vec2(fract(q.x),q.y),mod(floor(n/P+.0001),10.));}
    float gRapport(vec2 q,float r){return gLettre(q,r<-.5?11.:r<.5?10.:r);}
    vec3 gInstrument(vec2 u,float code,float z){
      float reg=clamp(gEtat.y,0.,1.05),vit=gEtat.x,rap=gEtat.z;vec3 c=vec3(0.);float px=length(fwidth(u))+1e-4;
      if(code<12.5){ // cadran à aiguille : 10 compte-tours, 11 vitesse, 12 petit cadran (z = valeur)
        float maxi=gSty.z<1.5?320.:gSty.z<2.5?180.:gSty.z<3.5?280.:200.,val=code<10.5?reg:code<11.5?clamp(vit/maxi,0.,1.04):clamp(z+.08*reg,0.,1.),a=3.927-4.712*val;
        float l=length(u),t=atan(u.y,u.x);if(t<-1.6)t+=6.2832;float k=(3.927-t)/4.712; // 0 à 1 le long de l'échelle
        if(code<11.5){float nb=code<10.5?(gSty.z<1.5?9.:8.):maxi/40.,j=floor(k*nb+.5);if(j>=0.&&j<=nb+.1){float b=3.927-4.712*j/nb;vec2 o=vec2(cos(b),sin(b))*.6,q=(u-o)/vec2(.2,.17);float v=code<10.5?j:j*40.;
            float n=code<10.5?gLettre(q*.5+.5,mod(v,10.)):gEntier(vec2((q.x*.5+.5)*3.-(v<9.5?-1.:v<99.5?-.5:0.),q.y*.4+.5),v,3.);c+=vec3(.85,.93,1.)*smoothstep(.3,.7,n)*1.1;}
          if(code<10.5)c+=vec3(1.,.06,.03)*gB(.045-abs(l-.93),px)*step(.84,k)*step(k,1.)*1.6;
          vec2 q=(u-vec2(0.,-.52))/vec2(.42,.16);c+=vec3(.35,.6,.7)*gTexte(q*.5+.5,code<10.5?1.:0.)*.7;}
        vec2 d=vec2(cos(a),sin(a));float x=dot(u,d),y=abs(dot(u,vec2(-d.y,d.x)));c+=vec3(1.,.09,.02)*(gB(min(.035-y-.018*x,min(x+.16,.84-x)),px)*3.+.35*exp(-y*22.)*step(0.,x)*step(x,.86));
        c*=step(.13,l);c+=vec3(.02)*step(l,.13);}
      else if(code<13.5){float s=.5+.47*z;c=gB(1.,1.)*(reg>s||(reg>.985&&fract(gGen.w*9.)<.5)?vec3(2.6):vec3(.05))*(z<.4?vec3(.1,1.,.25):z<.75?vec3(1.,.55,.05):vec3(1.,.05,.12));if(reg>.985&&fract(gGen.w*9.)>.5)c*=.1;}
      else if(code<14.5){ // volant de monoplace : rapport, vitesse, régime, barre
        c=vec3(.004,.01,.018);c+=vec3(1.)*gRapport((u-vec2(-.24,-.5))/vec2(.48,1.18),rap)*2.;c+=vec3(.15,1.,.4)*gEntier((u-vec2(-.95,.12))/vec2(.2,.5),vit,3.)*1.6;c+=vec3(.15,.5,.25)*gTexte((u-vec2(-.92,-.2))/vec2(.5,.26),0.);
        c+=vec3(1.,.72,.1)*gEntier((u-vec2(.36,.12))/vec2(.15,.5),floor((4000.+8500.*reg)/50.)*50.*.1,4.)*1.5;c+=vec3(.5,.35,.1)*gTexte((u-vec2(.4,-.2))/vec2(.52,.26),1.);
        float b=u.x*.5+.5;c+=(step(b,reg)*1.5+.06)*step(abs(u.y+.8),.11)*step(.12,fract(b*24.))*(b<.6?vec3(.1,.9,.3):b<.85?vec3(1.,.6,.05):vec3(1.,.08,.1));
        float ae=gFeu.z;c+=vec3(.1,.5,1.)*step(abs(u.x-.68),.26)*step(abs(u.y+.46),.13)*(.08+1.6*ae);c+=vec3(1.,.25,.08)*step(abs(u.x+.68),.26*clamp(gEtat.w,0.,1.))*step(abs(u.y+.46),.07)*1.2;}
      else if(code<15.5){ // grand écran central
        c=vec3(.003,.02,.034)*(1.+.5*step(.5,fract(u.y*9.)));c+=vec3(.75,.95,1.)*gEntier((u-vec2(-.93,-.12))/vec2(.21,.86),floor((900.+7600.*reg)/20.)*20.,4.)*1.5;c+=vec3(.1,.5,.65)*gTexte((u-vec2(-.03,-.1))/vec2(.24,.3),1.);
        c+=vec3(1.,.18,.55)*gEntier((u-vec2(.22,.02))/vec2(.12,.7),vit,3.)*1.6;c+=vec3(.6,.12,.35)*gTexte((u-vec2(.24,-.22))/vec2(.3,.24),0.);c+=vec3(1.,.72,.12)*gRapport((u-vec2(.68,-.18))/vec2(.25,.98),rap)*1.9;
        float b=(u.x+.93)/1.86;c+=(step(b,reg)*1.3+.05)*step(0.,b)*step(b,1.)*step(-.88,u.y)*step(u.y,-.68+.3*b)*step(.14,fract(b*18.))*(b<.62?vec3(.05,.75,1.):b<.84?vec3(1.,.6,.1):vec3(1.,.05,.1));}
      else if(code<17.5&&code>16.5){ // GPS de rallye : trace devant la voiture, courbes de niveau, vitesse, cap, distance
        vec2 m=vec2(u.x*1.6,u.y+.42)*62.;float cap=gSal.w;vec2 w=mat2(cos(cap),sin(cap),-sin(cap),cos(cap))*vec2(m.y,-m.x);vec2 mo=(w+gCarte.xy)*.021;float a=(gBruit(mo)*.7+gBruit(mo*2.3+5.)*.3)*9.,wa=fwidth(a)+1e-4;
        c=mix(vec3(.02,.05,.028),vec3(.05,.062,.03),gBruit(mo*.8+2.));c+=vec3(.05,.07,.035)*clamp(1.-abs(fract(a)-.5)/wa*.7,0.,1.);
        float d=1e3,dl=1e3;for(int i=0;i<15;i++){vec2 A=gPiste[i],B=gPiste[i+1],P=vec2(m.y,m.x),e=B-A,q=P-A;float t=clamp(dot(q,e)/dot(e,e),0.,1.);d=min(d,length(q-e*t));}
        float pm=length(fwidth(m));c=mix(c,vec3(.02),smoothstep(5.6+pm,5.6,d));c=mix(c,vec3(1.,.42,.05)*.8,smoothstep(3.6+pm,3.6,d));c=mix(c,vec3(1.,.8,.4),smoothstep(.8+pm,.8,d)*step(.4,fract(gPiste[3].x*.0+m.y*.1)));
        vec2 f=m-vec2(0.,-1.);float tri=max(abs(f.x)*1.7+f.y*.8-4.6,-f.y-3.6+abs(f.x)*.6);c=mix(c,vec3(0.),smoothstep(1.4,.6,tri));c=mix(c,vec3(.2,.95,1.),smoothstep(pm,-pm,tri));
        if(u.y>.62){c=vec3(.006,.01,.014);c+=vec3(1.)*gEntier((u-vec2(-.95,.68))/vec2(.1,.27),vit,3.)*1.3;c+=vec3(.4,.6,.7)*gTexte((u-vec2(-.62,.7))/vec2(.24,.2),0.);float dg=mod(cap*-57.2958+450.,360.);c+=vec3(1.,.72,.2)*gEntier((u-vec2(.42,.68))/vec2(.1,.27),dg,3.)*1.3;c+=vec3(1.,.72,.2)*smoothstep(.022,.01,abs(length((u-vec2(.765,.9))*vec2(1.6,1.))-.035));c+=vec3(1.,.2,.1)*gLettre((u-vec2(.86,.68))/vec2(.1,.27),10.);}
        c*=1.15;}
      else if(code<18.5&&code>17.5){ // boussole : la rose tourne sous le repère
        float l=length(u),cap=mod(gSal.w,6.28318),t=atan(u.x,u.y)-cap+1.5708,g=t*57.2958;c=vec3(.01,.013,.016);float gr=abs(fract(g/30.+.5)-.5)*30.,pt=abs(fract(g/10.+.5)-.5)*10.;
        c+=vec3(.9)*(step(gr,1.8)*step(.7,l)+step(pt,.9)*step(.82,l))*step(l,.95);
        for(int i=0;i<4;i++){float b=1.5708*float(i)+cap-1.5708;vec2 o=vec2(sin(b),cos(b))*.47,q=u-o,v=vec2(dot(q,vec2(cos(b),-sin(b))),dot(q,vec2(sin(b),cos(b))));if(i==0)c+=vec3(1.,.18,.06)*gLettre(v/vec2(.36,.46)+.5,10.)*1.6;else c+=vec3(.85)*gEntier(v/vec2(.2,.32)+vec2(i==1?.5:1.,.5),float(i)*9.,i==1?1.:2.);}
        c+=vec3(1.,.55,.05)*gB(.06-abs(u.x)-(.98-u.y)*.0,.03)*step(.62,u.y)*step(l,1.);}
      else if(code>18.5){ // inclinomètre : horizon, dévers et pente
        float ro=gSal.y,ta=gSal.z,l=length(u);vec2 v=vec2(cos(ro)*u.x+sin(ro)*u.y,-sin(ro)*u.x+cos(ro)*u.y);float h=v.y+clamp(ta*2.2,-.6,.6);
        c=mix(vec3(.2,.1,.035),vec3(.03,.13,.22),smoothstep(-px,px,h));c+=vec3(.9)*smoothstep(.035,.015,abs(h));for(int i=1;i<4;i++){float e=float(i)*.19;c+=vec3(.6)*smoothstep(.02,.008,abs(abs(h)-e))*step(abs(v.x),i==2?.3:.17);}
        float t=atan(u.x,u.y)*57.2958,gr=abs(fract(t/10.+.5)-.5)*10.;c=mix(c,vec3(.012),smoothstep(.76,.78,l));c+=vec3(.9)*step(gr,1.)*step(.8,l)*step(l,.96)*step(abs(t),62.)*(abs(t)>41.?vec3(1.,.15,.08):abs(t)>21.?vec3(1.,.75,.1):vec3(.8));
        float ti=t-ro*57.2958;c+=vec3(1.,.5,.05)*smoothstep((l-.62)*40.,(l-.62)*40.-2.,abs(ti))*step(l,.78)*step(.62,l)*1.5;c=mix(c,vec3(1.,.6,.05),max(smoothstep(.035,.02,abs(u.y))*step(.16,abs(u.x))*step(abs(u.x),.52),smoothstep(.06,.045,l)));}
      else{c=vec3(0.,.008,.006);c+=vec3(.2,1.,.62)*gEntier((u+vec2(.6,.8))/vec2(.4,1.6),vit,3.)*1.6;} // petit afficheur de vitesse
      return c;
    }`;
  // Réglages d'une pièce selon son code (gC) ; diffuseColor, rugo, metal et lueur sont modifiés
  const PIECES = `
    float gC=vAux.y;
    if(gC>1.5&&gC<2.5){if(gAcc.w>-.5){float L=dot(diffuseColor.rgb,vec3(.3,.6,.1));diffuseColor.rgb=gAcc.rgb*clamp(.55+L*1.1,.6,1.15);roughnessFactor=floor(gAcc.w+.001)*.01;metalnessFactor=fract(gAcc.w+.001);}}
    else if(gC>2.5&&gC<3.5)diffuseColor.rgb=gAcc.rgb;
    else if(gC>3.5&&gC<4.5){float q=clamp(gEtat.w,0.,1.)*smoothstep(.055,.13,length(gPos.xy));diffuseColor.rgb*=1.-.6*q;totalEmissiveRadiance+=vec3(1.,.13+.3*q*q,.015+.12*q*q*q)*q*q*(.8+3.4*q);}
    else if(gC>4.5&&gC<5.5)totalEmissiveRadiance+=vec3(1.,.97,.9)*gFeu.y*4.;
    else if(gC>5.5&&gC<6.5){ // pneu : sculptures, usure et flanc satiné ; estompés quand la roue tourne vite
      float R=gSty.z<.5?.42:gSty.z<1.5?.335:gSty.z<2.5?.305:gSty.z<3.5?.345:9.,q=length(gPos.xy),a=atan(gPos.y,gPos.x),z=gPos.z,net=1.-smoothstep(35.,110.,gEtat.x);float px=gPx;
      if(q>R*.962){float m=0.,A=a*R;if(gSty.z>.5){float az=abs(z),s=sign(z);m=gB(.0032-abs(fract((A+az*.62*s)/.052)-.5)*.052,px)*step(.018,az);m=max(m,gB(.0016-abs(fract((A-az*.9*s)/.026)-.5)*.026,px)*step(az,.07)*step(.03,az));m*=1.-smoothstep(.0,.02,px-.004);}
        else m=.35*gBruit(vec2(A*60.,z*24.));diffuseColor.rgb*=mix(1.,.28,m*net);diffuseColor.rgb+=.012*(1.-smoothstep(.0,.6,abs(z)/R));roughnessFactor=mix(.86,.97,m);}
      else if(R>1.){diffuseColor.rgb*=.8+.35*gBruit(gPos.xy*60.);roughnessFactor=.88;}
      else{float n=gB(.0012-abs(fract((q-R*.72)/.011)-.5)*.011,px)*smoothstep(.006,.002,px);diffuseColor.rgb*=1.-.35*n;roughnessFactor=.72;}}
    else if(gC>6.5&&gC<7.5){vec3 nn=abs(gNor);vec2 q=(nn.y>.6?gPos.xz:nn.x>.6?gPos.zy:gPos.xy)*190.;vec2 fw=(nn.y>.6?gFw.xz:nn.x>.6?gFw.zy:gFw.xy)*190.;float net=1.-smoothstep(.25,.9,max(fw.x,fw.y));vec2 i=floor(q);diffuseColor.rgb*=mix(1.,mix(.5,1.7,step(1.5,mod(i.x+i.y,4.))),net);}
    else if(gC>7.5&&gC<8.5)totalEmissiveRadiance+=vec3(1.,.035,.03)*(gFeu.x>.5?7.:1.4);
    if(gLim.w>9.5){diffuseColor.rgb=vec3(.004);roughnessFactor=.25;metalnessFactor=0.;totalEmissiveRadiance+=gInstrument(gLim.xy,gLim.w,gLim.z);}`;
  // Pièces : tout ce qui est exposé se salit ; l'intérieur reste propre
  const SALIR_PIECE = `
    {float ex=gSal.x>.004&&gExpo>-.5&&gLim.w<9.5?1.:0.;if(gExpo<.5&&gSal.x<1.5){vec4 g=gGab(gSty.z);ex*=max(step(.88*g.y,abs(gPos.z)),step(.74*g.x,abs(gPos.x)))*step(gPos.y,.8*g.w);}
      vec3 gk=vec3(0.);if(ex>.5)gk=gCrasse(gPos,normalize(gNor),gSal.x);float gkx=dFdx(gk.y),gky=dFdy(gk.y);{if(gC>5.5&&gC<6.5)gk.x*=.9;if(gk.x>.002){diffuseColor.rgb=mix(diffuseColor.rgb,gTerre(gk),gk.x);roughnessFactor=mix(roughnessFactor,gBoue.w>.5?.95:mix(.93,.38,gk.z*gk.z),gk.x);metalnessFactor*=1.-gk.x;totalEmissiveRadiance*=1.-.8*gk.x;
        normal=normalize(mix(normal,gBosse(normal,gDx,gDy,gkx,gky,.007),gk.x));}}}`;
  const NEON_BAS = 'float gNb=smoothstep(.55,.08,(gC>1.5&&gC<2.5)||gC>5.5&&gC<6.5?.3:gPos.y);totalEmissiveRadiance+=gNeon*gNb*gNb*(diffuseColor.rgb+.02)*(gGen.y>.5?.45:.1);';
  function prop() {
    const base = Decor.matter({ envMapIntensity: .9 }), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: .9 }); chiffres(); m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      base.onBeforeCompile(s); Object.assign(s.uniforms, uni);
      s.vertexShader = VS_PROP + s.vertexShader.replace('mix(vec3(1.),instanceColor,aux.y)', 'mix(vec3(1.),instanceColor,aux.y>1.5?0.:aux.y)').replace('float la=lim.z*', 'float la=(abs(lim.w)>6.5?0.:lim.z)*').split('if(lim.z!=0.)').join('if(la!=0.)')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + AILE_MOBILE + 'gPos=position;gNor=normal;gLim=lim;gAcc=iAcc;gSty=iSty;gEtat=iEtat;gFeu=iFeu;gNeon=gDepaq(iFeu.w);gSal=iSale;gExpo=aux.x>150.?-1.:aux.x>50.?1.:0.;vAux.x=mod(aux.x,100.);' + DEPLIER + 'vAux.w=aux.w-2.*floor(aux.w*.5);\n').replace('attribute float wind;', '').replace(/if\(wind!=0\.\)\{[^}]*\}/, '');
      s.fragmentShader = 'varying vec3 gPos,gNeon,gNor;varying float gExpo,gOc;varying vec4 gAcc,gSty,gEtat,gFeu,gLim,gSal;uniform vec3 gSolC;uniform vec4 gGen;\n' + OUTILS + GAB + MOTIFS.replace(/\/\/ Couleur finale[\s\S]*$/, '') + SALETE + CADRANS + s.fragmentShader.replace('void main() {', 'void main() {\n' + AMORCE)
        .replace('#include <lights_physical_fragment>', PIECES + SALIR_PIECE + NEON_BAS + '\n#include <lights_physical_fragment>').replace('#include <aomap_fragment>', CREUSER);
    };
    m.customProgramCacheKey = () => 'garage-prop'; return etager(m);
  }
  // Pièces vernies multicolores (format Decor.tint) : tint 1 = peinture avec finition, 3 = accent, 7 = carbone, 8 = feu stop
  function verni() {
    const m = phys({ vertexColors: true, roughness: 1, metalness: 1 }); habiller(m, 'verni', `diffuseColor.rgb*=vColor;if(vAux.y>.5&&vAux.y<1.5){diffuseColor.rgb*=gTeinte;gM=1.;}else if(vAux.y>2.5&&vAux.y<3.5){diffuseColor.rgb=gAcc.rgb;gM=1.;gA=1.;}`);
    const f = m.onBeforeCompile; m.onBeforeCompile = s => {
      f(s); s.vertexShader = 'attribute vec4 aux,iEtat;varying vec4 vAux,gEtat,gFeu;\n' + s.vertexShader.replace('#include <color_vertex>', 'vColor=color;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux;gEtat=iEtat;gFeu=iFeu;');
      s.fragmentShader = 'varying vec4 vAux,gEtat,gFeu;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vAux.z;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAux.w;')
        .replace('float gVer=clearcoat', `if(vAux.y>6.5&&vAux.y<7.5){vec2 q=(abs(gNor.y)>.6?gPos.xz:gPos.xy)*190.;vec2 fw=(abs(gNor.y)>.6?gFw.xz:gFw.xy)*190.;float net=1.-smoothstep(.25,.9,max(fw.x,fw.y));vec2 i=floor(q);diffuseColor.rgb*=mix(1.,mix(.5,1.7,step(1.5,mod(i.x+i.y,4.))),net);}if(vAux.y>7.5&&vAux.y<8.5)totalEmissiveRadiance+=vec3(1.,.035,.03)*(gFeu.x>.5?7.:1.4);if(vAux.y>8.5)totalEmissiveRadiance+=vec3(1.,.9,.68)*4.2;\nfloat gVer=clearcoat*(vAux.y<.5?1.-smoothstep(.52,.7,vAux.z):1.)`);
    };
    return etager(m);
  }

  /* ---------- rétroviseurs : la route derrière, le décor et les poursuivants, calculés dans le reflet ---------- */
  function miroir() {
    chiffres(); const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    m.extensions = { derivatives: true };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = 'attribute vec3 mc,mn;varying vec3 gPos,gR,gRw,gW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        gPos=position;gR=vec3(-1.,0.,0.);gRw=gR;gW=position;
        #ifdef USE_INSTANCING
        vec4 gw=modelMatrix*instanceMatrix*vec4(position,1.);gW=gw.xyz;mat3 gm=mat3(instanceMatrix);vec3 oc=-viewMatrix[3].xyz*mat3(viewMatrix),gc=(oc-instanceMatrix[3].xyz)*gm;
        gR=reflect(normalize(position-gc),normalize(mn+(position-mc)*.35));gRw=gm*gR;
        #endif
        `);
      s.fragmentShader = 'varying vec3 gPos,gR,gRw,gW;uniform vec4 gRoute,gDer[4];uniform vec3 gDerC[4];\n' + OUTILS + FOND + s.fragmentShader.replace('#include <color_fragment>', `
        gFlo=gFlou(normalize(gRw),gW);vec3 r=normalize(gR),c=gFond(normalize(gRw),gW,max(gPos.y,.3),1.);float nuit=gGen.y;
        if(r.y<-.002){float t=gPos.y/-r.y;vec3 p=gPos+r*t;float b=-p.x,z=p.z-gRoute.x-gRoute.y*b-gRoute.z*b*b,HW=gGen.z,px=fwidth(z)*1.2+.01,fd=exp(-t*.016);
          float ro=smoothstep(HW+.05+px,HW-.05,abs(z));vec3 as=gSolC*(.9+.25*gBruit(p.xz*vec2(.7,5.)));
          float li=smoothstep(px+.09,.05,abs(abs(z)-HW+.35))+smoothstep(px+.07,.04,abs(z))*step(.5,fract((gRoute.w-b)/12.));as=mix(as,vec3(nuit>.5?.2:.75),clamp(li,0.,1.)*.85);
          vec3 cote=gGen.x<.5?vec3(.1,.22,.05):gGen.x<1.5?gSolC*1.3:gGen.x<2.5?vec3(.012,.02,.012):gGen.x<3.5?vec3(.42,.19,.09):vec3(.07,.075,.03);
          vec3 hz=gCiel[2]*(nuit>.5?.5:.85);c=mix(hz,mix(cote,as,ro),fd);if(nuit>.5&&gGen.x<1.5)c+=vec3(.12,.03,.14)*fd*gBruit(p.xz*.35)*ro;}
        for(int i=0;i<4;i++){vec4 D=gDer[i];if(D.w<.5||r.x>-.05)continue;float t=(D.x-gPos.x)/r.x;if(t<.3)continue;vec2 q=(gPos+r*t).zy-D.zy;float px=length(fwidth(q))+.004;
          float a=abs(q.x),l=mix(.92,.62,smoothstep(.8,1.3,q.y)),co=smoothstep(px,-px,a-l)*smoothstep(-px,px,q.y-.12)*smoothstep(px,-px,q.y-1.28);
          vec3 k=gDerC[i]*(nuit>.5?.16:.7);k=mix(k,vec3(.02,.03,.04),smoothstep(.82,.86,q.y)*smoothstep(1.24,1.2,q.y)*smoothstep(l-.07,l-.12,a));k=mix(vec3(.008),k,smoothstep(.24,.3,q.y));k*=1.-.5*step(abs(q.y-.45),.07)*step(a,.45);
          c=mix(c,k,co);vec2 e=vec2(a-.66,q.y-.62);float d=dot(e,e);c+=vec3(1.,.93,.78)*((nuit>.5?1.4:.35)*exp(-d*30.)+(nuit>.5?5.:2.2)*exp(-d*260.));}
        diffuseColor.rgb=c*vec3(.86,.9,.92);`);
    };
    m.customProgramCacheKey = () => 'garage-miroir'; return etager(m);
  }
  /* Règle chaque glace (gauche, centre, droite) pour qu'elle montre la route derrière au conducteur : mc = centre, mn = normale visée */
  function orienterMiroirs(g, oeil) {
    const p = g.attributes.position, n = p.count, C = new Float32Array(n * 3), N = new Float32Array(n * 3), lot = i => p.getZ(i) > .3 ? 2 : p.getZ(i) < -.3 ? 0 : 1, S = [0, 1, 2].map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const s = S[lot(i)]; s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; }
    const R = S.map((s, k) => { const c = new THREE.Vector3(s[0], s[1], s[2]).divideScalar(Math.max(1, s[3])), d = c.clone().sub(new THREE.Vector3(...oeil)).normalize(), v = new THREE.Vector3(-1, k === 1 ? -.045 : -.06, (k - 1) * .1).normalize(); return [c, v.sub(d).normalize()]; });
    for (let i = 0; i < n; i++) { const [c, v] = R[lot(i)]; c.toArray(C, i * 3); v.toArray(N, i * 3); }
    g.setAttribute('mc', new THREE.BufferAttribute(C, 3)); g.setAttribute('mn', new THREE.BufferAttribute(N, 3));
  }

  /* Matières des voitures. `anciennes` : celles de world.js, complétées ou remplacées ici */
  function matieres(anciennes) {
    const M = anciennes; M.paint = habiller(phys({ roughness: .32, metalness: .25, clearcoatRoughness: .06 }), 'peinture', PEINTURE); M.accent = habiller(phys({ roughness: .33, metalness: .1 }), 'accent', ACCENT);
    M.prop = prop(); M.verni = verni(); M.mirror = miroir();
    // Matières simples : état et salissure. code : réglages propres ; expo : part de la salissure
    const simple = (m, cle, code, expo = 1, verre = 0) => {
      const base = m.isMeshBasicMaterial; m.extensions = { ...(m.extensions || {}), derivatives: true };
      m.onBeforeCompile = s => {
        s.uniforms.gBoue = uni.gBoue; s.vertexShader = 'attribute float wind;varying float gOc;attribute vec4 iAcc,iEtat,iSale,iSty;varying vec4 gAcc,gEtat,gSal,gSty;varying vec3 gPos,gNor;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngOc=wind;gAcc=iAcc;gEtat=iEtat;gSal=iSale;gSty=iSty;gPos=position;gNor=normal;');
        const sale = `if(gSal.x>.004){vec3 gk=gCrasse(gPos,normalize(gNor),gSal.x);gk.x*=${expo.toFixed(2)};` + (verre ? `
            float pb=smoothstep(.1,.35,gNor.x)*step(1.1,gPos.y)*step(3.5,gSty.z);if(pb>.5){ // pare-brise : la boue s'arrête où passent les balais
              for(int i=0;i<2;i++){vec2 q=vec2(gPos.z-(i==0?-.5:.1),(gPos.y-1.175)*1.28);float l=length(q),a=atan(q.y,q.x),z=smoothstep(.13,.15,l)*smoothstep(.535,.52,l)*smoothstep(-.02,.03,a)*smoothstep(1.68,1.62,a);gk.x*=1.-z*(.9-.12*gBruit(vec2(l*90.,a*2.)));}}
            diffuseColor.a=mix(diffuseColor.a,1.,gk.x*.94);` : '') + 'diffuseColor.rgb=mix(diffuseColor.rgb,gTerre(gk),gk.x);' + (base ? '}' : 'roughnessFactor=mix(roughnessFactor,mix(.93,.42,gk.z*gk.z),gk.x);metalnessFactor*=1.-gk.x;}');
        s.fragmentShader = 'varying float gOc;varying vec4 gAcc,gEtat,gSal,gSty;varying vec3 gPos,gNor;\n' + OUTILS + GAB + SALETE + (base ? s.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + sale) : s.fragmentShader.replace('#include <lights_physical_fragment>', code + '\n' + sale + '\n#include <lights_physical_fragment>').replace('#include <aomap_fragment>', CREUSER)).replace('void main() {', 'void main() {\ngFw=fwidth(gPos);gPx=length(gFw)+1e-5;\n');
      };
      m.customProgramCacheKey = () => 'garage-' + cle; etager(m);
    };
    simple(M.rim, 'jante', 'if(gAcc.w>-.5){diffuseColor.rgb=gAcc.rgb;roughnessFactor=floor(gAcc.w+.001)*.01;metalnessFactor=fract(gAcc.w+.001);}');
    simple(M.disc, 'disque', 'float q=clamp(gEtat.w,0.,1.)*smoothstep(.055,.13,length(gPos.xy));totalEmissiveRadiance+=vec3(1.,.13+.3*q*q,.015+.12*q*q*q)*q*q*(.8+3.4*q);', .4);
    if (M.glassy) simple(M.glassy, 'vitre', '', .9, 1); if (M.glass) simple(M.glass, 'vitre-loin', '', .8, 0); if (M.carbon) simple(M.carbon, 'carbone', ''); if (M.front) simple(M.front, 'phare', '', .7); if (M.rear) simple(M.rear, 'feu', '', .6);
    return M;
  }
  // Ancienne carrosserie à image (modèles lointains) : la peinture est là où l'image est blanche ; le bas noir de la petite trois portes prend l'accent
  const peau = m => habiller(m, 'peau-loin', `vec4 gT=vec4(1.);
    #ifdef USE_ROUGHNESSMAP
    gT=texture2D(roughnessMap,vUv);
    #endif
    float gBl=smoothstep(.75,.92,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))),gNo=step(abs(gT.g-.47),.035)*step(gT.b,.08);int gId=int(gSty.y+.5);
    if(gSty.z>1.5&&gSty.z<2.5&&gPos.y<.52&&gNo>.5&&gId<1){diffuseColor.rgb=gAcc.rgb;gM=1.;gA=1.;}
    else if(gId>0&&gNo>.5&&gPos.y>.3){diffuseColor.rgb=gDecor(gTeinte);gM=1.;}
    else{vec3 gc=gId>0&&gBl>.5?gDecor(gTeinte):gTeinte;diffuseColor.rgb*=mix(vec3(1.),gc,step(.05,max(diffuseColor.r,diffuseColor.g)));gM=gBl;}`);

  /* ================= Ailerons ================= */
  // Aile : profil creux extrudé en travers, flèche et cintre légers
  function aile({ c, e = .03, cam = .1, demi, x, y, inc = .1, fleche = .03, cintre = .02, n = 14 }) {
    const H = [], B = []; for (let k = 0; k <= 10; k++) { const t = k / 10, m = -cam * c * 4 * t * (1 - t), q = e * 2.6 * (.95 * Math.sqrt(t) - .78 * t - .17 * t * t) + .0012; H.push([c * (.5 - t), m + q]); B.unshift([c * (.5 - t), m - q * .55]); }
    const P = [...H, ...B], S = Array.from({ length: n + 1 }, (_, i) => { const z = -demi + 2 * demi * i / n, u = Math.abs(z) / demi; return P.map(([a, b]) => [x - fleche * u * u + a * Math.cos(inc) - b * Math.sin(inc), y + cintre * (1 - u * u) + a * Math.sin(inc) + b * Math.cos(inc), z]); });
    return tendre(S);
  }
  // Volume tendu entre des anneaux de points, bouts fermés
  function tendre(S) {
    const p = [], n = S[0].length, T = (...q) => q.forEach(v => p.push(...v)); for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < n; k++) { const a = S[i][k], b = S[i][(k + 1) % n], c = S[i + 1][(k + 1) % n], d = S[i + 1][k]; T(a, b, c, a, c, d); }
    for (const [s, f] of [[S[0], 1], [S[S.length - 1], 0]]) for (let k = 1; k < n - 1; k++) f ? T(s[0], s[k + 1], s[k]) : T(s[0], s[k], s[k + 1]);
    let v = 0; for (let i = 0; i < p.length; i += 9) v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
    if (v < 0) for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
  }
  const tole = (pts, e, z) => Cars.ext(Cars.poly(pts), e, Math.min(.003, e * .4)).translate(0, 0, z);
  const tolePercee = (pts, trous, e, z) => { const s = Cars.poly(pts); for (const [x, y, r] of trous) { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(h); } return new THREE.ExtrudeGeometry(s, { depth: e, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, z - e / 2); };
  function aileron(id, A) {
    const { x, y, z, demi } = A, L = [], CARB = ['#15161a', { tint: 7, rough: .36, metal: .3 }], PEINT = ['#ffffff', { tint: 1, rough: .3, metal: .2 }], ACC = ['#ffffff', { tint: 3, rough: .3, metal: .1 }], ALU = ['#b4bac1', { rough: .3, metal: 1 }], NOIR = ['#0b0c0f', { rough: .5 }], STOP = ['#5a0508', { tint: 8, rough: .3 }];
    const met = (g, m) => L.push([g, m[0], { crease: .5, ...m[1] }]), deux = f => [f(1), f(-1)], vis = (px, py, pz) => Cars.cyl(.0085, .01, px, py, pz, 10);
    if (id === 'sport') { // aile courte sur deux pieds pleins, feu stop dans le bord de fuite
      const h = y + .17, d = demi * .93; met(aile({ c: .2, e: .034, cam: .06, demi: d, x: x - .06, y: h, inc: .12, cintre: .03 }), PEINT);
      met(deux(s => Cars.loft([[.12, 0, 0, .012, .05, 2.6], [.02, 0, 0, .02, .08, 2.6], [-.11, 0, 0, .01, .04, 2.6]], 6, 12).rotateZ(.1).translate(x - .05, y + .075, s * z)), PEINT); met(deux(s => Cars.box(.2, .008, .045, x - .05, y + .004, s * z)), NOIR);
      met(deux(s => tole([[x + .06, h - .035], [x - .15, h - .05], [x - .185, h + .035], [x - .02, h + .045], [x + .06, h + .015]], .012, s * d)), ACC); met(Cars.box(.007, .012, .34, x - .163, h + .012, 0), STOP);
    } else if (id === 'cygne') { // aile portée par le dessus
      const h = y + .34, d = demi; met(aile({ c: .28, e: .03, cam: .12, demi: d, x: x - .1, y: h, inc: .13, cintre: .015 }), CARB); met(aile({ c: .1, e: .018, cam: .12, demi: d, x: x - .255, y: h + .075, inc: .6, cintre: .015 }), ACC);
      met(deux(s => tolePercee([[x + .16, y], [x + .02, y], [x + .035, y + .12], [x + .05, y + .28], [x + .03, h + .085], [x - .05, h + .075], [x - .13, h + .03], [x - .14, h + .055], [x - .04, h + .125], [x + .06, h + .13], [x + .115, h + .05], [x + .125, y + .2]], [[x + .085, y + .05, .02], [x + .078, y + .11, .016], [x + .083, y + .17, .013]], .011, s * z)), ALU); met(deux(s => Cars.box(.2, .009, .05, x + .09, y + .004, s * z)), NOIR);
      met(deux(s => tole([[x + .07, h - .09], [x - .2, h - .13], [x - .32, h - .08], [x - .33, h + .11], [x - .16, h + .12], [x + .05, h + .05]], .01, s * (d + .003))), PEINT); met(deux(s => [vis(x - .02, h, s * (d + .011)), vis(x - .2, h + .03, s * (d + .011)), vis(x + .06, h + .1, s * (z + .008)), vis(x - .07, h + .07, s * (z + .008))]).flat(), ALU); met(Cars.box(.008, .013, .4, x - .238, h + .03, 0), STOP);
    } else { // énorme : double étage, mâts hauts, haubans, grandes dérives
      const h = y + .52, d = demi * 1.1; met(aile({ c: .36, e: .036, cam: .13, demi: d, x: x - .14, y: h, inc: .16, cintre: .03, fleche: .05 }), CARB); met(aile({ c: .14, e: .02, cam: .13, demi: d, x: x - .34, y: h + .115, inc: .72, cintre: .03, fleche: .05 }), PEINT); met(aile({ c: .2, e: .024, cam: .1, demi: d * .8, x: x - .15, y: h - .2, inc: .1, cintre: .01 }), CARB);
      met(deux(s => tolePercee([[x + .1, y], [x - .14, y], [x - .19, y + .2], [x - .2, h - .02], [x - .02, h - .02], [x - .01, y + .25]], [[x - .03, y + .06, .032], [x - .05, y + .14, .027], [x - .1, y + .22, .023], [x - .1, y + .38, .024], [x - .11, y + .44, .02]], .012, s * z)), ALU); met(deux(s => Cars.box(.28, .01, .06, x - .02, y + .005, s * z)), NOIR);
      met(deux(s => tole([[x + .12, h - .2], [x - .12, h - .27], [x - .38, h - .25], [x - .47, h - .1], [x - .47, h + .2], [x - .36, h + .23], [x - .1, h + .12], [x + .1, h + .06]], .012, s * (d + .004))), ACC); met(deux(s => tole([[x - .02, h - .16], [x - .3, h - .18], [x - .31, h - .165], [x - .02, h - .145]], .004, s * (d + .012))), CARB);
      met(deux(s => Cars.rod([x - .02, h - .03, s * z], [x + .3, y + .02, s * z * .8], .007)), ALU); met(deux(s => [[x - .02, h], [x - .22, h + .02], [x - .36, h + .13], [x - .15, h - .2]].map(q => vis(q[0], q[1], s * (d + .013)))).flat(), ALU); met(Cars.box(.01, .016, .5, x - .325, h - .012, 0), STOP);
    }
    return Decor.tint(L);
  }
  // Cherche où poser un aileron : point haut de la peinture tout à l'arrière
  function ancrage(d) {
    if (d.ancrage) return d.ancrage; let y = 0, w = 0; const x = -d.l + .27;
    for (const [g, m] of d.body) if (m === 'paint' || m === 'accent') { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i); if (X > x + .2 || X < x - .2) continue; w = Math.max(w, Math.abs(p.getZ(i))); if (Math.abs(p.getZ(i)) < .55) y = Math.max(y, p.getY(i)); } }
    return { x, y: y || .9, z: .42, demi: Math.max(.6, Math.min(.86, w - .06)) };
  }
  // { id: géométrie } pour un modèle ; la monoplace garde ses propres ailes
  function ailerons(d, simple) {
    if (d.sansAileron) return {}; const A = ancrage(d), o = {}; for (const id of ['sport', 'cygne', 'enorme']) { o[id] = (d.ailerons && d.ailerons[id]) || aileron(id, A); if (simple && !(d.leger && d.ailerons)) o[id] = fondre(o[id], d.cible ? d.cible * .17 : d.net ? 1400 : 600); } return o;
  }

  /* ================= Niveau intermédiaire =================
     Regroupe les sommets par petites cases de `pas` mètres : même position pour tous ceux d'une case (aucune fente entre panneaux),
     mais normales, couleurs et matières gardées séparément. */
  function alleger(g, pas) {
    const A = g.attributes, P = A.position.array, N = A.normal.array, n = A.position.count, I = g.index ? g.index.array : null, nt = (I ? I.length : n), cases = new Map(), de = new Int32Array(n), S = [];
    for (let i = 0; i < n; i++) { const k = ((Math.round(P[i * 3] / pas) + 512) * 1024 + Math.round(P[i * 3 + 1] / pas) + 512) * 1024 + Math.round(P[i * 3 + 2] / pas) + 512; let c = cases.get(k); if (c === undefined) { c = S.length / 4; cases.set(k, c); S.push(0, 0, 0, 0); } de[i] = c; S[c * 4] += P[i * 3]; S[c * 4 + 1] += P[i * 3 + 1]; S[c * 4 + 2] += P[i * 3 + 2]; S[c * 4 + 3]++; }
    const sommets = new Map(), src = [], nor = [], out = [], vus = new Set(), col = A.color && A.color.array, aux = A.aux && A.aux.array;
    const num = i => { const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], q = Math.round(x * 1.3) * 9 + Math.round(y * 1.3) * 3 + Math.round(z * 1.3), k = de[i] + '_' + q + (col ? '_' + (col[i * 3] * 40 | 0) + (col[i * 3 + 1] * 40 | 0) + (col[i * 3 + 2] * 40 | 0) : '') + (aux ? '_' + aux[i * 4 + 1] + (aux[i * 4] * 9 | 0) : ''); let s = sommets.get(k); if (s === undefined) { s = src.length; sommets.set(k, s); src.push(i); nor.push(0, 0, 0); } nor[s * 3] += x; nor[s * 3 + 1] += y; nor[s * 3 + 2] += z; return s; };
    for (let t = 0; t < nt; t += 3) { const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2, x = de[a], y = de[b], z = de[c]; if (x === y || y === z || x === z) continue; const m = Math.min(x, y, z), k = m + ',' + (m === x ? y + ',' + z : m === y ? z + ',' + x : x + ',' + y); if (vus.has(k)) continue; vus.add(k); out.push(num(a), num(b), num(c)); }
    const r = new THREE.BufferGeometry(), v = src.length; for (const k in A) { const s = A[k], w = s.itemSize, d = new Float32Array(v * w); for (let i = 0; i < v; i++) for (let j = 0; j < w; j++) d[i * w + j] = s.array[src[i] * w + j]; r.setAttribute(k, new THREE.BufferAttribute(d, w)); }
    const p = r.attributes.position.array, q = r.attributes.normal.array; for (let i = 0; i < v; i++) { const c = de[src[i]] * 4, l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; for (let j = 0; j < 3; j++) { p[i * 3 + j] = S[c + j] / S[c + 3]; q[i * 3 + j] = nor[i * 3 + j] / l; } }
    r.setIndex(new THREE.BufferAttribute(v > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1)); return r;
  }
  /* Simplification fidèle, par contraction d'arêtes (erreur quadrique) : garde la silhouette, les bords des panneaux et les limites
     de couleur ; les petites pièces disparaissent d'abord. Les sommets confondus sont soudés pour la forme, mais chaque coin garde
     sa normale, sa couleur et sa matière. */
  function fondre(g, max, tolMax = .06) {
    const A = g.attributes, P = A.position.array, N = A.normal.array, n = A.position.count, I = g.index ? g.index.array : null, nt = (I ? I.length : n) / 3 | 0; if (nt <= max) return g;
    const col = A.color && A.color.array, aux = A.aux && A.aux.array, lim = A.lim && A.lim.array, de = new Int32Array(n), cases = new Map(), X = [];
    for (let i = 0; i < n; i++) { const k = ((Math.round(P[i * 3] / 8e-4) + 65536) * 131072 + Math.round(P[i * 3 + 1] / 8e-4) + 65536) * 65536 + Math.round(P[i * 3 + 2] / 8e-4) + 32768; let c = cases.get(k); if (c === undefined) { c = X.length / 3; cases.set(k, c); X.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } de[i] = c; }
    const nv = X.length / 3, lampe = new Uint8Array(nv), Q = new Float64Array(nv * 10), C = new Int32Array(nt * 3), W = new Int32Array(nt * 3); let m = 0;
    // genre d'un coin : deux coins de genres différents ne se remplacent pas
    const genre = new Int32Array(n), gs = new Map(); for (let i = 0; i < n; i++) { const k = (col ? (col[i * 3] * 30 | 0) + '_' + (col[i * 3 + 1] * 30 | 0) + '_' + (col[i * 3 + 2] * 30 | 0) : '') + (aux ? '_' + Math.round(aux[i * 4 + 1]) + '_' + Math.round(aux[i * 4] / 100) + '_' + (aux[i * 4 + 2] * 6 | 0) : '') + (lim ? '_' + Math.round(lim[i * 4 + 3]) : ''); let v = gs.get(k); if (v === undefined) gs.set(k, v = gs.size); genre[i] = v; if (aux && Math.abs(aux[i * 4 + 1] - 9) < .1) lampe[de[i]] = 1; }
    for (let t = 0; t < nt; t++) { const i = I ? I[t * 3] : t * 3, j = I ? I[t * 3 + 1] : t * 3 + 1, k = I ? I[t * 3 + 2] : t * 3 + 2, a = de[i], b = de[j], c = de[k]; if (a === b || b === c || a === c) continue; W[m] = i; W[m + 1] = j; W[m + 2] = k; C[m] = a; C[m + 1] = b; C[m + 2] = c; m += 3; }
    const plan = (v, x, y, z, d, w) => { const q = v * 10; Q[q] += w * x * x; Q[q + 1] += w * x * y; Q[q + 2] += w * x * z; Q[q + 3] += w * x * d; Q[q + 4] += w * y * y; Q[q + 5] += w * y * z; Q[q + 6] += w * y * d; Q[q + 7] += w * z * z; Q[q + 8] += w * z * d; Q[q + 9] += w * d * d; };
    const R = [0, 0, 0], norm = (a, b, c) => { a *= 3; b *= 3; c *= 3; const x1 = X[b] - X[a], y1 = X[b + 1] - X[a + 1], z1 = X[b + 2] - X[a + 2], x2 = X[c] - X[a], y2 = X[c + 1] - X[a + 1], z2 = X[c + 2] - X[a + 2]; R[0] = y1 * z2 - z1 * y2; R[1] = z1 * x2 - x1 * z2; R[2] = x1 * y2 - y1 * x2; const l = Math.hypot(R[0], R[1], R[2]); if (l > 1e-14) { R[0] /= l; R[1] /= l; R[2] /= l; } return l; };
    const bords = new Map();
    for (let t = 0; t < m; t += 3) { const l = norm(C[t], C[t + 1], C[t + 2]); if (l < 1e-14) continue; const [x, y, z] = R, a = C[t] * 3, d = -(x * X[a] + y * X[a + 1] + z * X[a + 2]); for (let e = 0; e < 3; e++) { plan(C[t + e], x, y, z, d, l); const u = C[t + e], v = C[t + (e + 1) % 3], k = u < v ? u * nv + v : v * nv + u, b = bords.get(k); if (b === undefined) bords.set(k, t * 3 + e); else if (b >= 0) { const T2 = b / 3 | 0, t2 = T2 - T2 % 3; bords.set(k, genre[W[t2]] === genre[W[t]] ? -1 : -2 - (t * 3 + e)); } } }
    for (const b of bords.values()) if (b !== -1) { const s = b < 0 ? -2 - b : b, e = s % 3, t = (s - e) / 3, u = C[t + e], v = C[t + (e + 1) % 3]; if (norm(C[t], C[t + 1], C[t + 2]) < 1e-14) continue; let ex = X[v * 3] - X[u * 3], ey = X[v * 3 + 1] - X[u * 3 + 1], ez = X[v * 3 + 2] - X[u * 3 + 2]; const L2 = ex * ex + ey * ey + ez * ez, l = Math.sqrt(L2) || 1; ex /= l; ey /= l; ez /= l; const x = ey * R[2] - ez * R[1], y = ez * R[0] - ex * R[2], z = ex * R[1] - ey * R[0], d = -(x * X[u * 3] + y * X[u * 3 + 1] + z * X[u * 3 + 2]), w = L2 * (b < 0 ? 1.5 : 4); plan(u, x, y, z, d, w); plan(v, x, y, z, d, w); }
    // coût moyen (m²) quand le sommet u va se poser sur v
    const cout = (u, v) => { const q = u * 10, r = v * 10, x = X[v * 3], y = X[v * 3 + 1], z = X[v * 3 + 2], f = k => Q[q + k] + Q[r + k]; return Math.max(0, f(0) * x * x + f(4) * y * y + f(7) * z * z + 2 * (f(1) * x * y + f(2) * x * z + f(5) * y * z + f(3) * x + f(6) * y + f(8) * z) + f(9)); };
    let nb = m / 3; const deb = new Int32Array(nv + 1), pris = new Uint8Array(nv); let seuil = 1e-9;
    for (let tour = 0; tour < 60 && nb > max; tour++) {
      // rangement des triangles par sommet
      deb.fill(0); for (let i = 0; i < m; i++) deb[C[i] + 1]++; for (let i = 0; i < nv; i++) deb[i + 1] += deb[i]; const pos = deb.slice(), coins = new Int32Array(m); for (let i = 0; i < m; i++) coins[pos[C[i]]++] = i;
      const mort = new Uint8Array(m / 3); pris.fill(0); let faits = 0;
      for (let t = 0; t < m && nb > max; t += 3) for (let e = 0; e < 3; e++) {
        let u = C[t + e], v = C[t + (e + 1) % 3]; if (mort[t / 3] || pris[u] || pris[v]) continue; let c1 = cout(u, v), c2 = cout(v, u); if (c2 < c1) { const s = u; u = v; v = s; c1 = c2; }
        if (lampe[u]) c1 = c1 * 40 + 1e-9; const dx = X[u * 3] - X[v * 3], dy = X[u * 3 + 1] - X[v * 3 + 1], dz = X[u * 3 + 2] - X[v * 3 + 2]; if (c1 + 1e-7 * (dx * dx + dy * dy + dz * dz) > seuil) continue;
        // refus si un triangle se retourne ou s'écrase
        let ok = true; for (let i = deb[u]; i < deb[u + 1] && ok; i++) { const s = coins[i] - coins[i] % 3, a = C[s], b = C[s + 1], c = C[s + 2]; if (a === v || b === v || c === v || norm(a, b, c) < 1e-12) continue; const x = R[0], y = R[1], z = R[2]; if (norm(a === u ? v : a, b === u ? v : b, c === u ? v : c) < 1e-9 || R[0] * x + R[1] * y + R[2] * z < .35) ok = false; }
        if (!ok) continue;
        for (let i = deb[u]; i < deb[u + 1]; i++) { const h = coins[i], s = h - h % 3; pris[C[s]] = pris[C[s + 1]] = pris[C[s + 2]] = 1; if (mort[s / 3]) continue; if (C[s] === v || C[s + 1] === v || C[s + 2] === v) { mort[s / 3] = 1; nb--; continue; }
          const w = W[h]; let mieux = -1, best = .8; for (let j = deb[v]; j < deb[v + 1]; j++) { const o = W[coins[j]]; if (genre[o] !== genre[w]) continue; const q = N[o * 3] * N[w * 3] + N[o * 3 + 1] * N[w * 3 + 1] + N[o * 3 + 2] * N[w * 3 + 2]; if (q > best) { best = q; mieux = o; } } if (mieux >= 0) W[h] = mieux; }
        for (let i = deb[u]; i < deb[u + 1]; i++) C[coins[i]] = v; for (let i = 0; i < 10; i++) Q[v * 10 + i] += Q[u * 10 + i]; pris[u] = pris[v] = 1; faits++; break;
      }
      let k = 0; for (let t = 0; t < m; t += 3) if (!mort[t / 3]) { for (let e = 0; e < 3; e++) { C[k + e] = C[t + e]; W[k + e] = W[t + e]; } k += 3; } m = k; nb = m / 3; if (faits < nb * .03) seuil *= 2.2; if (seuil > tolMax) break;
    }
    const map = new Map(), src = [], ou = [], out = new Uint32Array(m); for (let i = 0; i < m; i++) { const k = W[i] * nv + C[i]; let s = map.get(k); if (s === undefined) { s = src.length; map.set(k, s); src.push(W[i]); ou.push(C[i]); } out[i] = s; }
    const r = new THREE.BufferGeometry(), v = src.length; for (const k in A) { const s = A[k], w = s.itemSize, d = new Float32Array(v * w); for (let i = 0; i < v; i++) for (let j = 0; j < w; j++) d[i * w + j] = k === 'position' ? X[ou[i] * 3 + j] : s.array[src[i] * w + j]; r.setAttribute(k, new THREE.BufferAttribute(d, w)); }
    r.setIndex(new THREE.BufferAttribute(v > 65535 ? out : new Uint16Array(out), 1)); return r;
  }
  const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  // Modèle intermédiaire tiré du modèle détaillé, environ `cible` triangles roues comprises. `net` : inutile de le simplifier encore
  function moyen(d, cible = d.cible || 30000) {
    const part = { paint: .3, accent: .05, prop: .3, carbon: .05, glassy: .035, rear: .02, front: .035, mirror: .01 }, corps = d.body.filter(q => q[1] !== 'lens');
    const lot = (L, max) => { const t = L.reduce((s, q) => s + tris(q[0]), 0); return L.map(([g, m, o]) => [fondre(g, Math.round(max * tris(g) / t)), m, o]); };
    const avance = { prop: .005, carbon: .005, rear: .008, front: .008 }, pousser = (g, e) => { if (!e) return g; g = g.clone(); const p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i++) p[i] += n[i] * e; return g; }; // garnitures et feux restent devant la tôle simplifiée
    return { ...d, net: true, body: corps.map(([g, m, o = {}]) => [pousser(fondre(g, Math.round(Math.max(150, cible * (typeof m === 'string' ? part[m] ?? .02 : .34) * (o.head ? .25 : 1)))), o.head ? 0 : avance[m]), m, o]),
      wheel: d.roueMoyenne || lot(d.wheel, cible * .05), hub: d.hub ? lot(d.hub, cible * .008) : null, steer: d.steer && { ...d.steer, parts: lot(d.steer.parts, cible * .03) },
      ponts: d.ponts && lot(d.ponts, cible * .016), liens: d.liens && d.liens.map(q => ({ ...q, parts: lot(q.parts, 90) })) };
  }

  /* Ambiance des reflets : couleurs du ciel du thème, sol, demi-largeur de la route */
  const SOLS = { stade: '#5d6066', tokyo: '#14121f', touge: '#1a1d24', canyon: '#7a5a48', boue: '#4a3d2e' };
  // Ce qui salit les voitures : [couleur, genre]
  const SALISSURES = { boue: ['#5a4430', 0], canyon: ['#b9794f', 1], defaut: ['#6d6a62', 1], hiver: ['#e4ebf3', 2] };
  function ambiance(th, T, HW) { T.sky.forEach((h, i) => uni.gCiel.value[i].copy(lin(h))); uni.gSolC.value.copy(lin(SOLS[th] || SOLS.stade)); uni.gGen.value.set(Math.max(0, THEMES.indexOf(th)), T.night, HW, 0);
    const [c, g] = th !== 'boue' && typeof Saison !== 'undefined' && Saison.actuelle === 'hiver' ? SALISSURES.hiver : SALISSURES[th] || SALISSURES.defaut, k = lin(c); uni.gBoue.value.set(k.r, k.g, k.b, g); }

  /* ================= Ombre des creux =================
     Chaque sommet du modèle détaillé regarde dans une trentaine de directions ce que la voiture elle-même lui cache : passages de roue, calandre, moteur,
     cockpit, dessous. Une image de profondeur (en mémoire, sans carte graphique) par direction suffit. Fait dans l'atelier : la page ne s'arrête pas.
     L = [{ P, N, I, pose }] (pose : la pièce fait-elle de l'ombre), corps = [demi-longueur, demi-largeur] de l'ombre au sol (0 : pas de sol). Rend un tableau par pièce. */
  function ombrer(L, corps, r, ycentre, n = 28, cote = 232) {
    const nv = L.map(g => g.P.length / 3), S = nv.map((k, q) => new Float32Array(L[q].muet ? 0 : k)), W = S.map(s => new Float32Array(s.length)), Z = new Float32Array(cote * cote), U = nv.map(k => new Float32Array(k * 3)), ech = cote / (2 * r), mi = cote / 2;
    for (let d = 0; d < n; d++) {
      const y = 1 - 2 * (d + .5) / n, h = Math.sqrt(1 - y * y), a = d * 2.399963, dx = h * Math.cos(a), dz = h * Math.sin(a); // spirale régulière sur la sphère
      let ux = -dz, uz = dx; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; const vx = -uz * y, vy = uz * dx - ux * dz, vz = ux * y; // repère (u, v, direction)
      Z.fill(-1e9);
      L.forEach((g, q) => {
        const P = g.P, C = U[q]; for (let i = 0; i < P.length; i += 3) { const X = P[i], Y = P[i + 1] - ycentre, K = P[i + 2]; C[i] = (X * ux + K * uz) * ech + mi; C[i + 1] = (X * vx + Y * vy + K * vz) * ech + mi; C[i + 2] = X * dx + Y * y + K * dz; }
        if (!g.pose) return; const I = g.I, nt = I ? I.length : P.length / 3;
        for (let t = 0; t < nt; t += 3) {
          const i = (I ? I[t] : t) * 3, j = (I ? I[t + 1] : t + 1) * 3, k = (I ? I[t + 2] : t + 2) * 3, ax = C[i], ay = C[i + 1], az = C[i + 2], bx = C[j], by = C[j + 1], bz = C[j + 2], cx = C[k], cy = C[k + 1], cz = C[k + 2];
          const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), x1 = Math.min(cote - 1, Math.floor(Math.max(ax, bx, cx) - .5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(cote - 1, Math.floor(Math.max(ay, by, cy) - .5));
          if (x1 < x0 || y1 < y0) continue; const D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(D) < 1e-9) continue;
          const e1 = (by - cy) / D, e2 = (cx - bx) / D, f1 = (cy - ay) / D, f2 = (ax - cx) / D;
          for (let w = y0; w <= y1; w++) for (let c = x0; c <= x1; c++) { const p = c + .5 - cx, s = w + .5 - cy, A = e1 * p + e2 * s, B = f1 * p + f2 * s; if (A < 0 || B < 0 || A + B > 1) continue; const z = A * az + B * bz + (1 - A - B) * cz, o = w * cote + c; if (z > Z[o]) Z[o] = z; }
        }
      });
      const ciel = y > 0 ? .75 + .25 * y : corps ? .4 : .75;
      L.forEach((g, q) => {
        if (g.muet) return; const P = g.P, N = g.N, C = U[q], s = S[q], w = W[q];
        for (let i = 0, k = 0; i < P.length; i += 3, k++) {
          const f = N[i] * dx + N[i + 1] * y + N[i + 2] * dz; if (f <= .02) continue; const p = f * ciel; w[k] += p;
          if (corps && y < -.02) { const t = P[i + 1] / -y; if (Math.abs(P[i] + dx * t) < corps[0] && Math.abs(P[i + 2] + dz * t) < corps[1]) continue; } // le sol sous la voiture est noir
          const X = C[i] + (N[i] * ux + N[i + 2] * uz) * .02 * ech - .5, Y = C[i + 1] + (N[i] * vx + N[i + 1] * vy + N[i + 2] * vz) * .02 * ech - .5, z = C[i + 2] + f * .02 + .022, a0 = Math.floor(X), b0 = Math.floor(Y), fx = X - a0, fy = Y - b0; if (a0 < 0 || b0 < 0 || a0 > cote - 2 || b0 > cote - 2) { s[k] += p; continue; }
          const o = b0 * cote + a0; s[k] += p * ((z >= Z[o] ? (1 - fx) * (1 - fy) : 0) + (z >= Z[o + 1] ? fx * (1 - fy) : 0) + (z >= Z[o + cote] ? (1 - fx) * fy : 0) + (z >= Z[o + cote + 1] ? fx * fy : 0));
        }
      });
    }
    return S.map((s, q) => { const o = new Float32Array(s.length), w = W[q]; for (let i = 0; i < o.length; i++) o[i] = w[i] > 0 ? Math.max(0, Math.min(1, 1 - s[i] / w[i])) : 0; return o; });
  }
  const OPAQUES = /^(prop|paint|accent|carbon|chrome|dark|rim|tyre|disc)$/;
  // Copie des roues à leur place : elles bouchent les passages de roue
  function* rouesPosees(d) {
    for (const [x, z] of d.at) for (const [g] of d.wheel) { const p = g.attributes.position.array, P = new Float32Array(p.length), s = z < 0 ? -1 : 1; for (let i = 0; i < p.length; i += 3) { P[i] = p[i] * s + x; P[i + 1] = p[i + 1] + d.r; P[i + 2] = p[i + 2] * s + z; } yield { P, N: g.attributes.normal.array, I: g.index && g.index.array, pose: true, muet: true }; }
  }
  function ranger(g, o) { if (g.userData.patine) return; g.userData.patine = true; // l'ombre voyage dans la partie haute du métal (pièces à attribut aux), sinon dans `wind`, qui ne sert pas aux voitures
    const A = g.attributes; if (A.aux) { const a = A.aux.array; for (let i = 0; i < o.length; i++) a[i * 4 + 3] = Math.max(0, Math.min(1, a[i * 4 + 3])) + 2 * Math.round(o[i] * 255); A.aux.needsUpdate = true; } else g.setAttribute('wind', new THREE.BufferAttribute(o, 1));
  }
  function* patiner(d) {
    const pris = q => typeof q[1] !== 'string' || OPAQUES.test(q[1]), piece = ([g]) => ({ P: g.attributes.position.array, N: g.attributes.normal.array, I: g.index && g.index.array, pose: true });
    const corps = d.body.filter(pris), demi = Math.abs(d.at[0][1]) + .1, jeux = [[corps, [...corps.map(piece), ...rouesPosees(d)], [d.l * .96, demi * .95], 2.75, .7]]; const R = [...d.wheel, ...(d.hub || [])].filter(pris); if (R.length) jeux.push([R, R.map(piece), 0, d.r * 1.25, 0]);
    for (const [L, P, sol, r, y] of jeux) {
      let o = null; if (Decor.etat.souple) o = yield Decor.confier('ombrer', [P, sol, r, y]).catch(() => null); if (!o) { const t = performance.now(); o = ombrer(P, sol, r, y); if (World.log) console.log('ombre des creux', (performance.now() - t | 0) + ' ms', P.reduce((s, q) => s + (q.I ? q.I.length : q.P.length / 3) / 3, 0) | 0, 'triangles'); }
      // l'habitacle reçoit aussi la lumière renvoyée par ses parois : creux plus doux autour du conducteur
      if (sol) { const [ex, ey] = d.eye || [-.1, 1.05]; L.forEach(([g, m], i) => { if (m !== 'prop') return; const p = g.attributes.position.array, q = o[i]; for (let k = 0; k < q.length; k++) if (Math.abs(p[k * 3] - ex - .15) < 1.05 && p[k * 3 + 1] > ey - .72 && Math.abs(p[k * 3 + 2]) < demi - .22) q[k] = Math.min(.45, q[k] * .55); }); }
      for (let i = 0; i < L.length; i++) { if (Decor.souffle()) yield; ranger(L[i][0], o[i]); }
    } return d;
  }
  if (typeof Decor !== 'undefined') Decor.noyau('ombrer', () => `(${ombrer})`);
  // Les cinq modèles détaillés passent par ici ; ceux des qualités 0 et 1 ont déjà leur propre ombre (car-leger.js)
  for (const th in Cars.hd) {
    const f = Cars.hd[th], pas = function* (...a) { const leger = Cars.net, d = f.etapes ? yield* f.etapes(...a) : f(...a); return leger ? d : yield* patiner(d); };
    Cars.hd[th] = Object.assign(() => Decor.fini(pas()), { etapes: pas });
  }

  const api = { paliers: false, simples, etager, JANTES, NEONS, options, choix, defaut, style, arc, paquet, uni, habiller, matieres, peau, orienterMiroirs, ailerons, alleger, fondre, moyen, ambiance, tris, GLSL: { AMORCE, FINITION, REFLET, VS_TETE, VS_CORPS, FS_TETE, FINITION_NUE, SALIR, SALIR_PIECE, PIECES, CADRANS, AILE_MOBILE, SALETE, FOND } }; // paliers : vrai quand la carte sait compiler sans bloquer (World)
  return api;
})();
