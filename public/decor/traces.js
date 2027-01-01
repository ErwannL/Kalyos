/* La route vivante : une carte des passages de roues, relue par les matières de la chaussée.
   - Une seule image (2048 ou 1024 points) couvre un carré autour de chaque joueur. Elle est enroulée : un point du monde
     garde toujours la même place dans l'image, on n'efface que les bandes de terrain qui entrent dans le carré.
   - Écran partagé : l'image est coupée en quatre cases, une par vue.
   - Route qui se croise : une image par étage, pour que la trace du pont n'apparaisse pas dessous (voir « étages »).
   - NEIGE : R = creux, V = bourrelet repoussé, A = usure (nombre de passages, la neige finit par disparaître).
     EAU : R = bande chassée par le pneu, B = âge du sillage, V = distance au pneu ; tout se referme en quelques secondes.
   - Un journal garde les trajets : quand on revient (tour suivant, adversaires passés devant), les traces sont redessinées.
   - BOUE (forêt) : R = profondeur de l'ornière, V = bourrelet de boue, A = usure, B = fraîcheur (1 au passage, 0 après une
     demi-minute). Les ornières restent toute la course ; en vieillissant elles se remplissent d'eau.
     Une matière de sol inclut Traces.LIRE + Traces.BOUE, reçoit les uniforms Traces.u, appelle Traces.brancher(mesh), puis dans son
     shader : ornieres(P, loin, mou, grain, col, rugo, pente) avec P = position (x, z) du monde, mou = 0 (dur) à 1 (boue profonde).
     Flaques : multiplier leur opacité par 1.-flaqueFendue(P) pour qu'elles s'ouvrent au passage des roues.
   Mode : Traces.mode = 'neige' (hiver), 'boue' (forêt, hors hiver), 'eau' (Tokyo, averses de printemps au stade et au col) ou '' (rien n'est fait). */
const Traces = (() => {
  'use strict';
  const BLOC = 8, SEUL = 160, PARTAGE = 128, LOT = 2400, SILLAGE = 1.7; // mètres, quads par image, demi-largeur du sillage
  const VIE_BOUE = 28; // secondes avant que l'eau remplisse une ornière
  const VIE_EAU = 4.6; // secondes avant la disparition complète d'une trace dans l'eau
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), doux = (a, b, v) => { v = borne((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

  /* ---------- lecture par les matières ---------- */
  // uTrF : centre du carré (x, z), côté L, demi-côté utile ; uTrT : case dans l'image (origine, taille), taille d'un point en mètres
  const u = { tTr: { value: null }, uTrF: { value: new THREE.Vector4(0, 0, SEUL, 0) }, uTrT: { value: new THREE.Vector4(0, 0, 1, .1) }, uPluie: { value: 0 }, tNiv: { value: null }, uTrE: { value: new THREE.Vector4(0, 1, 1, 0) } };
  const LIRE = `
    uniform sampler2D tTr;uniform vec4 uTrF,uTrT;uniform float uPluie;
    float trBord(vec2 p){vec2 d=abs(p-uTrF.xy);return 1.-smoothstep(uTrF.w-14.,uTrF.w-3.,max(d.x,d.y));}
    vec4 trLire(vec2 p){vec2 f=fract(p/uTrF.z);float t=.5*uTrT.w/uTrF.z;if(uTrT.z<.9)f=clamp(f,t,1.-t);return texture2D(tTr,uTrT.xy+f*uTrT.z);}\n`;
  /* ---------- étages ----------
     Une route qui passe au-dessus d'elle-même est rangée en calques : deux passages superposés n'ont jamais le même.
     Chaque vue garde les quatre calques autour de son joueur ; les étages plus lointains, cachés par les autres, n'ont pas de trace.
     tNiv donne le calque de chaque mètre. Au changement de calque, la trace est dessinée dans les deux. Les circuits plats gardent leur shader d'origine. */
  const LIRE_E = `
    uniform sampler2D tTr,tNiv;uniform vec4 uTrF,uTrT,uTrE;uniform float uPluie;float trNi=0.,trOui=1.;
    void trIci(float s){float n=floor(texture2D(tNiv,vec2(s/uTrE.z,.5)).r*255.+.5);trOui=step(uTrE.w-.5,n)*step(n,uTrE.w+3.5);trNi=uTrE.x+mod(n,4.);}
    float trBord(vec2 p){vec2 d=abs(p-uTrF.xy);return trOui*(1.-smoothstep(uTrF.w-14.,uTrF.w-3.,max(d.x,d.y)));}
    vec4 trLire(vec2 p){float t=.5*uTrT.w/uTrF.z;vec2 f=clamp(fract(p/uTrF.z),t,1.-t);return texture2D(tTr,(vec2(mod(trNi,uTrE.y),floor(trNi/uTrE.y+.001))+f)*uTrT.z);}\n`;
  const rangees = new WeakMap(), PAS = 8, FIN = 1024;
  function calques(T) {
    if (!T || !T.croix || !T.croix.length) return null; const deja = rangees.get(T.X); if (deja) return deja;
    const N = T.N, M = Math.ceil(N / PAS), gene = Array.from({ length: M }, () => []), col = new Uint8Array(M); let n = 1;
    for (const c of T.croix) for (const p of c.C) if (p[3] < (T.hw * 2 + 2) ** 2) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const i = (p[0] + a + M) % M, j = (p[1] + b + M) % M; if (Math.abs(i - j) > 3) { gene[i].push(j); gene[j].push(i); } }
    for (let k = 0; k < M; k++) { // on garde le calque tant qu'il est libre, sinon celui qui le restera le plus longtemps
      const libre = c => { let l = 0; while (k + l < M && !gene[k + l].some(j => j < k && col[j] === c)) l++; return l; }, avant = k ? col[k - 1] : 0; if (k && libre(avant)) { col[k] = avant; continue; }
      let m = -1, best = avant; for (let c = 0; c < 16; c++) { const l = libre(c); if (l > m && (c < n || m <= 0)) { m = l; best = c; } } col[k] = best; n = Math.max(n, best + 1);
    }
    const masque = new Uint16Array(M); for (let k = 0; k < M; k++) masque[k] = 1 << col[k] | 1 << col[(k + 1) % M] | 1 << col[(k + M - 1) % M];
    const d = new Uint8Array(FIN * 4); for (let i = 0; i < FIN; i++) d[i * 4] = col[Math.min(M - 1, Math.floor((i + .5) / FIN * N / PAS))]; const tex = new THREE.DataTexture(d, FIN, 1, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true;
    const E = { n, col, masque, tex, N }; rangees.set(T.X, E); return E;
  }
  const etages = T => { const E = calques(T); return !!E && E.n > 1; }, lire = e => e ? LIRE_E : LIRE, ici = (e, s) => e ? `trIci(${s});` : ''; // pour les matières : e = Traces.etages(T), s = le mètre du circuit
  /* Ornières : creux sombre et brillant, bourrelets, empreinte des crampons, puis eau qui remplit le fond et reflète le ciel. */
  const BOUE = `
    float orH(vec4 t){return t.g*(1.-t.r*.75)*.095-t.r*(.05+.07*t.a);}
    // Flaques : l'eau chassée par le pneu, 0 (intacte) à 1 (fond nu) ; revient d'abord par les bords, en une dizaine de secondes
    float flaqueFendue(vec2 P){float bo=trBord(P);if(bo<=0.)return 0.;vec4 t=trLire(P)*bo;return t.r*smoothstep(.55,.92,t.b);}
    void ornieres(vec2 P,float loin,float mou,float grain,inout vec3 col,inout float rugo,inout vec3 pente){
      float bo=trBord(P);if(bo<=0.)return;vec2 P1=P+(vec2(grain,fract(grain*7.3))-.5)*.07;vec4 t=trLire(P1)*bo;if(t.r+t.g<.012)return;
      vec2 gr=vec2(0.);if(loin<95.){float e=max(uTrT.w,.025);vec4 a=trLire(P1+vec2(e,0.)),b=trLire(P1-vec2(e,0.)),c=trLire(P1+vec2(0.,e)),d=trLire(P1-vec2(0.,e));gr=vec2(orH(b)-orH(a),orH(d)-orH(c))*bo/(2.*e)*smoothstep(95.,50.,loin);}
      float creux=t.r*(.5+.5*t.a)*mix(.62,1.,mou),bosse=t.g*(1.-t.r),frais=t.b*t.r;
      float eau=smoothstep(.40,.62,creux+(grain-.5)*.34)*(1.-smoothstep(.0,.75,t.b))*mix(.75,1.,mou);
      col*=1.-.50*creux;col=mix(col,col*1.28,min(1.,bosse*1.3));
      rugo=mix(rugo,.30,max(creux*.75,frais*.8));rugo=mix(rugo,.5,bosse*.5*mou);
      pente.xz=mix(pente.xz,pente.xz*.45,creux)+gr*2.1;
      // crampons des pneus, nets tant que la trace est fraîche
      float pres=smoothstep(20.,8.,loin)*frais;if(pres>.01){vec2 q=P*7.;float l=smoothstep(.12,.3,abs(fract(q.x+q.y*.5)-.5))*smoothstep(.1,.3,abs(fract(q.y-q.x*.5)-.5));col*=1.+pres*(l*.3-.18);pente+=vec3(dFdx(l),0.,dFdy(l))*pres*.2;}
      col=mix(col,vec3(.030,.021,.014),eau*.8);rugo=mix(rugo,.045,eau);pente*=1.-.93*eau;
    }\n`;
  const modeDe = (th, s = Saison.actuelle) => s === 'hiver' ? 'neige' : th === 'boue' ? 'boue' : th === 'tokyo' || (s === 'printemps' && th !== 'canyon') ? 'eau' : '';

  /* ---------- image et pinceaux ---------- */
  let cible = null, scene = null, camera = null, pinceau = null, gomme = null, tampon = null, donnees = null;
  function preparer(R, taille) {
    if (cible && cible.width === taille) return false; if (cible) cible.dispose();
    cible = new THREE.WebGLRenderTarget(taille, taille, { depthBuffer: false, stencilBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false });
    u.tTr.value = cible.texture; if (scene) return true;
    scene = new THREE.Scene(); camera = new THREE.Camera(); donnees = new Float32Array(LOT * 16);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    tampon = new THREE.InstancedInterleavedBuffer(donnees, 16, 1); tampon.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(tampon, 4, i * 4)));
    const brut = o => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, ...o });
    // iA : début et fin (mètres dans le carré) ; iB : travers au début et à la fin ; iC : demi-largeurs, forces ; iD : usures, côté poussé
    pinceau = new THREE.Mesh(g, brut({ blendEquation: THREE.MaxEquation, uniforms: { boites: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 1, SEUL)) }, eau: { value: 0 }, px: { value: .1 } },
      vertexShader: `attribute vec4 iA,iB,iC,iD;uniform vec4 boites[16];uniform float eau;varying float f;varying vec4 v;varying vec3 b;
        void main(){float t=position.x,w=mix(iC.x,iC.y,t),H=eau>.5?${SILLAGE.toFixed(2)}:w+.34;
          vec2 p=mix(iA.xy,iA.zw,t)+mix(iB.xy,iB.zw,t)*position.y*H;v=vec4(position.y*H,w,mix(iC.z,iC.w,t),mix(iD.x,iD.y,t));f=step(15.5,iD.w);vec4 k=boites[int(mod(iD.w,16.)+.5)];p/=k.w;b=vec3(iD.z,p);gl_Position=vec4((k.xy+p*k.z)*2.-1.,0.,1.);}`,
      fragmentShader: `uniform float eau,px;varying float f;varying vec4 v;varying vec3 b;
        void main(){if(min(b.y,b.z)<0.||max(b.y,b.z)>1.)discard;float d=abs(v.x),e=max(px*.75,.035),r=1.-smoothstep(v.y-e*.6,v.y+e,d);
          if(eau>.5){gl_FragColor=vec4(r*v.z,1.-d/${SILLAGE.toFixed(2)},step(d,${(SILLAGE * .98).toFixed(2)}),0.);return;}
          float q=(d-v.y-.10)/.10;gl_FragColor=vec4(r*v.z,exp(-q*q)*(.45+.4*v.z)*clamp(1.+b.x*sign(v.x),0.,1.7)*.62,r*f,r*v.w);}` }));
    gomme = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brut({ blendEquation: THREE.ReverseSubtractEquation, uniforms: { k: { value: new THREE.Vector4() } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform vec4 k;void main(){gl_FragColor=k;}' }));
    pinceau.frustumCulled = gomme.frustumCulled = false; gomme.renderOrder = -1; scene.add(gomme, pinceau); { const av = R.getRenderTarget(); g.instanceCount = 1; R.setRenderTarget(cible); Appareil.garder(R).blanc(() => R.render(scene, camera)); R.setRenderTarget(av); } /* un trait vide : les deux matières sont compilées au chargement, pas au départ */ return true;
  }

  /* ---------- journal des trajets (neige seulement) ---------- */
  const NJ = 32000, CH = 12; // x, y, cos, sin, travers x, travers y, force, demi-largeur, usure à gauche, à droite, côté poussé, mètre du circuit
  let journal = null, precedent = null, tete = 0, cases = new Map();
  const cle = (i, j) => (i + 4096) * 8192 + j + 4096;
  function noter(e, p) {
    if (!journal) { journal = new Float32Array(NJ * CH); precedent = new Float64Array(NJ); }
    const n = tete++, o = (n % NJ) * CH; for (let k = 0; k < CH; k++) journal[o + k] = p[k]; precedent[n % NJ] = e.noeud; e.noeud = n;
    const c = cle(Math.floor(p[0] / BLOC), Math.floor(-p[1] / BLOC)); let l = cases.get(c); if (!l) cases.set(c, l = []); l.push(n); if (l.length > 400) cases.set(c, l.filter(i => i > tete - NJ));
  }

  /* ---------- état ---------- */
  let mode = '', ctx = null, voitures = new WeakMap(), rangs = [], fenetres = [], roues = null, large = .13, passages = null, nLot = 0, frais = 0, tour = 0, dtAvant = .016, reste = 0, niv = null;
  const neuve = (_, n) => ({ n, bx: NaN, by: NaN, L: SEUL, ox: 0, oy: 0, k: 1, file: [], F: new THREE.Vector4(), T: new THREE.Vector4() });
  function vider() { voitures = new WeakMap(); rangs = []; cases = new Map(); tete = 0; if (passages) passages.fill(0); for (const f of fenetres) { f.bx = NaN; f.file.length = 0; } }

  // Un quad dans l'image, en double s'il passe le bord du carré enroulé
  function quad(f, x0, y0, x1, y1, ax, ay, bx, by, w0, w1, f0, f1, u0, u1, cote) {
    const L = f.L, mx = (x0 + x1) / 2, mz = -(y0 + y1) / 2, D = L / 2 - 1.2; if (Math.abs(mx - f.F.x) > D || Math.abs(mz - f.F.y) > D) return;
    const dx = Math.floor(mx / L) * L, dz = Math.floor(mz / L) * L, m = 2.6, X = mx - dx, Z = mz - dz;
    for (const sx of X < m ? [0, L] : X > L - m ? [0, -L] : [0]) for (const sz of Z < m ? [0, L] : Z > L - m ? [0, -L] : [0]) {
      if (nLot >= LOT) return; const o = nLot++ * 16, d = donnees;
      d[o] = x0 - dx + sx; d[o + 1] = -y0 - dz + sz; d[o + 2] = x1 - dx + sx; d[o + 3] = -y1 - dz + sz; d[o + 4] = ax; d[o + 5] = -ay; d[o + 6] = bx; d[o + 7] = -by;
      d[o + 8] = w0; d[o + 9] = w1; d[o + 10] = f0; d[o + 11] = f1; d[o + 12] = u0; d[o + 13] = u1; d[o + 14] = cote; d[o + 15] = f.n + frais; // + 16 : trace toute fraîche (boue)
    }
  }
  const ROUES = [[-1.3, .8, 0], [-1.3, -.8, 0], [1.35, .8, 1], [1.35, -.8, 1]];
  const sur = (f, i) => !niv || (niv.masque[Math.min(niv.masque.length - 1, i / PAS | 0)] >> f.niv & 1) === 1; // cette pose est-elle à l'étage de ce calque ?
  // Les quatre bandes entre deux poses a et b (tableaux de CH nombres)
  function bandes(f, a, i, b, j) {
    for (const w of roues || ROUES) {
      const x0 = a[i] + a[i + 2] * w[0] - a[i + 3] * w[1], y0 = a[i + 1] + a[i + 3] * w[0] + a[i + 2] * w[1], x1 = b[j] + b[j + 2] * w[0] - b[j + 3] * w[1], y1 = b[j + 1] + b[j + 3] * w[0] + b[j + 2] * w[1], g = w[1] > 0 ? 8 : 9;
      // le travers suit le trajet de cette roue : il tourne avec elle quand la voiture pivote
      quad(f, x0, y0, x1, y1, a[i + 4], a[i + 5], b[j + 4], b[j + 5], a[i + 7], b[j + 7], a[i + 6], b[j + 6], a[i + g], b[j + g], b[j + 10]);
    }
  }

  // Combien de fois les roues sont-elles déjà passées ici ? (grille : un mètre le long de la piste, un demi-mètre en travers)
  const VOIES = 40;
  function usure(e, x, y, nouveau, ou) {
    const T = ctx.T, N = T.N; let best = 1e9, k = e.i; const essai = i => { i = (i + N) % N; const d = (T.X[i] - x) ** 2 + (T.Y[i] - y) ** 2; if (d < best) { best = d; k = i; } };
    if (ou >= 0) k = ou; else if (e.i < 0) for (let i = 0; i < N; i += 2) essai(i); else { const c = e.i; for (let i = -3; i < 12; i++) essai(c + i); if (best > 400) { e.i = -1; return; } }
    const change = k !== e.i; e.i = k; const off = (y - T.Y[k]) * T.TX[k] - (x - T.X[k]) * T.TY[k];
    for (let r = 0; r < 2; r++) {
      const v = borne((off + Math.abs((roues || ROUES)[0][1]) * (r ? -1 : 1)) * 2 + VOIES / 2, 1, VOIES - 2), a = v | 0, q = v - a, o = k * VOIES + a;
      if (change && nouveau) { const p = passages; if (q < .75 && p[o] < 250) p[o]++; if (q > .25 && p[o + 1] < 250) p[o + 1]++; }
      const n = Math.max(1, passages[o] * (1 - q) + passages[o + 1] * q), but = 1 - Math.exp(-n * .3); e.us[r] += (but - e.us[r]) * .5;
    }
  }

  const pose = new Float32Array(CH);
  function rouler(c, i, dt) {
    let e = c.ref ? voitures.get(c.ref) : rangs[i];
    if (!e) { e = { x: c.x, y: c.y, h: c.h, tour: -9, ok: false, p: new Float32Array(CH), j: new Float32Array(CH), noeud: -1, i: -1, us: [.2, .2], ax: 0, ay: 1 }; if (c.ref) voitures.set(c.ref, e); else rangs[i] = e; }
    const dx = c.x - e.x, dy = c.y - e.y, dh = Math.atan2(Math.sin(c.h - e.h), Math.cos(c.h - e.h)); e.x = c.x; e.y = c.y; e.h = c.h;
    if (e.tour !== tour - 1 || Math.hypot(dx, dy) > 9) { e.ok = false; e.noeud = -1; } e.tour = tour;
    if (c.air || c.sol === 'eau' && mode !== 'eau') { e.ok = false; e.noeud = -1; return; } // en vol, les roues ne touchent plus rien ; au fond d'un gué, l'eau efface tout
    const profond = mode === 'boue' && c.sol === 'boue' ? 1 : 0;
    // la liste date de l'image précédente : on avance la voiture d'une image pour que la trace naisse bien sous la roue
    const k = borne(dt / dtAvant, 0, 2), x = c.x + dx * k, y = c.y + dy * k, h = c.h + dh * k, p = e.p, l = Math.hypot(x - p[0], y - p[1]); if (e.ok && l < .14) return;
    const co = Math.cos(h), si = Math.sin(h), mx = e.ok ? (x - p[0]) / l : co, my = e.ok ? (y - p[1]) / l : si, travers = Math.abs(mx * si - my * co), glisse = doux(.07, .42, travers), frein = c.hb || c.brake && !c.gaz ? .5 : 0;
    const eau = mode === 'eau', ou = niv && c.idx >= 0 ? c.idx : -1; if (!eau || niv) usure(e, x, y, !eau, ou); pose[11] = Math.max(0, e.i);
    pose[0] = x; pose[1] = y; pose[2] = co; pose[3] = si; pose[4] = -my; pose[5] = mx; pose[6] = eau || profond ? 1 : Math.min(1, .6 + .4 * Math.max(glisse, frein)); pose[7] = large * (1 + 1.1 * travers + .3 * profond);
    pose[8] = Math.min(1, e.us[0] + glisse * .3 + profond * .35); pose[9] = Math.min(1, e.us[1] + glisse * .3 + profond * .35); pose[10] = (mx * si - my * co) * (1 + glisse) * -1.1;
    frais = mode === 'boue' ? 16 : 0; if (e.ok) for (const f of fenetres) if (sur(f, pose[11])) bandes(f, p, 0, pose, 0); frais = 0;
    if (!eau && (!e.ok || Math.hypot(x - e.j[0], y - e.j[1]) > 1.7)) { if (!e.ok) e.noeud = -1; noter(e, pose); e.j.set(pose); }
    p.set(pose); e.ok = true;
  }

  /* ---------- fenêtres ---------- */
  function installer(n) {
    const K = niv ? Math.min(4, niv.n) : 1, nb = (n > 1 ? Math.min(4, n) : 1) * K; if (fenetres.length === nb && fenetres.K === K) return; fenetres = Array.from({ length: nb }, neuve); fenetres.K = K;
    const g = nb > 4 ? 4 : 2; fenetres.forEach((f, i) => { f.vue = Math.floor(i / K); f.niv = i % K; f.bas = 0; if (nb > 1) { f.L = PARTAGE; f.k = 1 / g; f.ox = i % g / g; f.oy = Math.floor(i / g) / g; } });
  }
  function effacer(R, f, i0, j0, ni, nj) { // blocs, dans la case de la fenêtre
    const S = cible.width * f.k, p = S * BLOC / f.L; cible.scissorTest = true; cible.scissor.set(cible.width * f.ox + i0 * p, cible.width * f.oy + j0 * p, ni * p, nj * p); R.setRenderTarget(cible); R.clear(true, false, false);
  }
  function relire(f, i0, j0, ni, nj) { if (mode === 'eau') return; for (let i = i0 - 1; i <= i0 + ni; i++) for (let j = j0 - 1; j <= j0 + nj; j++) { const l = cases.get(cle(i, j)); if (l) for (const n of l) f.file.push(n); } }
  function suivre(R, f, cam, liste) {
    let v = null, d = 1e9; for (const c of liste) { const q = niv ? Math.hypot(c.x - cam.x, c.y + cam.z, (ctx.T.Z ? ctx.T.Z[c.idx || 0] : 0) - cam.y) : Math.hypot(c.x - cam.x, c.y + cam.z); if (q < d) { d = q; v = c; } }
    if (niv && niv.n > 4 && v) { const l = borne(niv.col[Math.min(niv.col.length - 1, (v.idx || 0) / PAS | 0)] - 1, 0, niv.n - 4), k = f.n % 4, n = l + ((k - l) % 4 + 4) % 4; f.bas = l; if (n !== f.niv) { f.niv = n; f.bx = NaN; } } // le joueur change d'étage : ce calque en montre un autre
    let x = cam.x, z = cam.z; if (v) { x = v.x; z = -v.y; const a = f.L * .2; if (d < 60) { let ax = Math.cos(v.h), az = -Math.sin(v.h); if (d > 3) { ax = (x - cam.x) / d; az = (z - cam.z) / d; } x += ax * a; z += az * a; } } // la caméra regarde devant
    const nb = f.L / BLOC, bx = Math.round(x / BLOC), by = Math.round(z / BLOC); let dx = bx - f.bx, dy = by - f.by; if (Math.abs(dx) === 1 && Math.abs(x / BLOC - f.bx) < .8) dx = 0; if (Math.abs(dy) === 1 && Math.abs(z / BLOC - f.by) < .8) dy = 0;
    const m = nb / 2, mod = i => ((i % nb) + nb) % nb;
    if (!(Math.abs(dx) < nb && Math.abs(dy) < nb)) { f.bx = bx; f.by = by; f.file.length = 0; effacer(R, f, 0, 0, nb, nb); relire(f, bx - m, by - m, nb, nb); }
    else {
      for (let k = 0; k < Math.abs(dx); k++) { const c = dx > 0 ? f.bx + m + k : f.bx - m - 1 - k; effacer(R, f, mod(c), 0, 1, nb); relire(f, c, by - m, 1, nb); } f.bx += dx;
      for (let k = 0; k < Math.abs(dy); k++) { const c = dy > 0 ? f.by + m + k : f.by - m - 1 - k; effacer(R, f, 0, mod(c), nb, 1); relire(f, f.bx - m, c, nb, 1); } f.by += dy;
    }
    f.F.set(f.bx * BLOC, f.by * BLOC, f.L, f.L / 2); f.T.set(f.ox, f.oy, f.k, f.L / (cible.width * f.k));
  }
  function depiler(f, max) { // traces retrouvées dans le journal
    while (f.file.length && nLot < max) { const n = f.file.pop(); if (n <= tete - NJ) continue; const p = precedent[n % NJ]; if (p < 0 || p <= tete - NJ || !sur(f, journal[(n % NJ) * CH + 11])) continue; bandes(f, journal, (p % NJ) * CH, journal, (n % NJ) * CH); }
  }

  /* ---------- une image ---------- */
  const fond = new THREE.Color();
  function image(dt) {
    if (!mode) return; const R = ctx.R, taille = ctx.level() > (niv ? 0 : 2) && !ctx.small ? 2048 : 1024, cams = ctx.cameras(); if (!cams.length) return; tour++;
    if (preparer(R, taille)) for (const f of fenetres) f.bx = NaN; installer(cams.length); u.uPluie.value = ctx.rain ? 1 : 0;
    const avant = R.getRenderTarget(), auto = R.autoClear, alpha = R.getClearAlpha(); R.getClearColor(fond); R.autoClear = false; R.setClearColor(0x000000, 0);
    const liste = ctx.voitures().filter(c => !c.garee); fenetres.forEach((f, i) => suivre(R, f, cams[f.vue], liste));
    // usure du temps : l'eau se referme, la neige se comble en une dizaine de minutes
    reste += Math.min(dt, .1) * (mode === 'eau' ? 255 / VIE_EAU : mode === 'boue' ? 255 / VIE_BOUE : .45); const pas = mode === 'eau' ? 3 : 1; gomme.visible = reste >= pas; if (gomme.visible) { const n = Math.floor(reste); reste -= n; const k = n / 255; if (mode === 'eau') gomme.material.uniforms.k.value.set(k, k, k, 0); else if (mode === 'boue') gomme.material.uniforms.k.value.set(0, 0, k, 0); else gomme.material.uniforms.k.value.set(k, k, 0, k); }
    let L = liste; if (L.length > 14) L = L.slice().sort((a, b) => a.d - b.d).slice(0, 14);
    nLot = 0; for (const c of L) rouler(c, liste.indexOf(c), dt); dtAvant = Math.max(.004, dt || .016); for (const f of fenetres) depiler(f, LOT - 8);
    pinceau.visible = nLot > 0;
    if (nLot || gomme.visible) {
      const U = pinceau.material.uniforms; U.eau.value = mode === 'eau' ? 1 : 0; U.px.value = fenetres[0].T.w; fenetres.forEach((f, i) => U.boites.value[i].set(f.ox, f.oy, f.k, f.L));
      pinceau.geometry.instanceCount = nLot; if (nLot) { tampon.updateRange.offset = 0; tampon.updateRange.count = nLot * 16; tampon.needsUpdate = true; }
      cible.scissorTest = false; cible.viewport.set(0, 0, cible.width, cible.width); R.setRenderTarget(cible); Appareil.garder(R).blanc(() => R.render(scene, camera));
    }
    R.setRenderTarget(avant); R.setClearColor(fond, alpha); R.autoClear = auto;
  }
  // La chaussée appelle ceci : elle reçoit, juste avant chaque vue, le carré du joueur qui regarde
  function brancher(mesh) {
    mesh.onBeforeRender = (R, s, cam) => {
      let f = fenetres[0]; if (!f || !mode) { u.uTrF.value.w = -99; return; }
      if (fenetres.length > 1) { const K = fenetres.K; let d = 1e9; ctx.cameras().forEach((c, i) => { const q = c.distanceToSquared(cam.position); if (fenetres[i * K] && q < d) { d = q; f = fenetres[i * K]; } }); }
      if (niv) u.uTrE.value.set(f.n, Math.round(1 / f.k), niv.N, f.bas);
      u.uTrF.value.copy(f.F); u.uTrT.value.copy(f.T);
    };
  }
  function demarrer(c) {
    ctx = c; mode = modeDe(c.th); passages = new Uint8Array(c.T.N * VOIES); niv = calques(c.T); if (niv && niv.n < 2) niv = null; u.tNiv.value = niv ? niv.tex : null; vider(); if (!mode) return;
    let der = 0; c.tick((t, dt) => { if (t !== der) image(dt); der = t; });
  }
  // roues du modèle courant : [avance, écart à gauche, directrice], et largeur de pneu
  function modele(r, demi) { roues = r; large = demi; }
  for (const th of ['stade', 'tokyo', 'touge', 'canyon', 'boue']) Decor.part(th, 'traces', 1, demarrer);
  return { u, LIRE, lire, ici, etages, calques, BOUE, brancher, modele, get circuit() { return ctx ? ctx.T : null; }, get demi() { return ctx ? ctx.HW : 7.5; }, get mode() { return mode; }, get carte() { return cible; }, SILLAGE, modeDe, image, vider };
})();
