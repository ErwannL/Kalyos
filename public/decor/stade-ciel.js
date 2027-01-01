/* Ciel et horizon du stade : relief, forêts, village, lac, éoliennes, nuages volumétriques,
   parc d'attractions, dirigeable, montgolfières, hélicoptère, avions et oiseaux.
   Repère des modèles : avant = +x, haut = +y, côté = z. */
(() => {
  const PI = Math.PI,
    TAU = PI * 2;
  const mixer = (a, b, t) => a + (b - a) * t;
  const doux = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

  /* ======================== bruit ======================== */
  const TABLE = (() => {
    // valeurs au hasard mais toujours les mêmes
    const t = new Float32Array(65536);
    let s = 12345;
    for (let i = 0; i < 65536; i++) {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      t[i] = (s >>> 8) / 0x7fffff;
    }
    return t;
  })();
  const tire2 = (x, y) => TABLE[((Math.imul(x, 374761) + Math.imul(y, 668265)) >>> 7) & 65535];
  const tire3 = (x, y, z) => TABLE[((Math.imul(x, 374761) + Math.imul(y, 668265) + Math.imul(z, 1274126)) >>> 7) & 65535];
  // Bruit de valeur 2D ; D reçoit [valeur, dérivée x, dérivée y]
  const D = [0, 0, 0];
  function bruit(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      f = x - i,
      g = y - j;
    const u = f * f * f * (f * (f * 6 - 15) + 10),
      v = g * g * g * (g * (g * 6 - 15) + 10);
    const du = 30 * f * f * (f * (f - 2) + 1),
      dv = 30 * g * g * (g * (g - 2) + 1);
    const a = tire2(i, j),
      b = tire2(i + 1, j),
      c = tire2(i, j + 1),
      d = tire2(i + 1, j + 1),
      k = a - b - c + d;
    D[1] = du * (b - a + k * v);
    D[2] = dv * (c - a + k * u);
    return (D[0] = a + (b - a) * u + (c - a) * v + k * u * v);
  }
  function nappe(x, y, n) {
    let s = 0,
      a = 0.5;
    for (let k = 0; k < n; k++) {
      s += a * bruit(x, y);
      const t = x * 1.6 - y * 1.2;
      y = x * 1.2 + y * 1.6;
      x = t;
      a *= 0.5;
    }
    return s;
  }
  // Relief érodé : les pentes fortes perdent leurs petits détails, ce qui creuse vallées et arêtes
  function montagne(x, y, n) {
    let s = 0,
      a = 0.55,
      dx = 0,
      dy = 0;
    for (let k = 0; k < n; k++) {
      const h = bruit(x, y),
        r = 1 - Math.abs(h * 2 - 1);
      dx += D[1] * 0.8;
      dy += D[2] * 0.8;
      s += (a * (k < 2 ? mixer(h, r * r, 0.55) : h)) / (1 + (dx * dx + dy * dy) * 0.55);
      const t = x * 1.6 - y * 1.2;
      y = x * 1.2 + y * 1.6 + 7.3;
      x = t + 3.1;
      a *= 0.5;
    }
    return s;
  }
  function bruit3(x, y, z, P = 0) {
    // P : période, pour un bruit qui se répète sans couture
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const m = P ? q => ((q % P) + P) % P : q => q,
      i0 = m(i),
      i1 = m(i + 1),
      j0 = m(j),
      j1 = m(j + 1),
      k0 = m(k),
      k1 = m(k + 1);
    const A = mixer(mixer(tire3(i0, j0, k0), tire3(i1, j0, k0), u), mixer(tire3(i0, j1, k0), tire3(i1, j1, k0), u), v);
    const B = mixer(mixer(tire3(i0, j0, k1), tire3(i1, j0, k1), u), mixer(tire3(i0, j1, k1), tire3(i1, j1, k1), u), v);
    return mixer(A, B, w);
  }

  /* ======================== assemblage des modèles ======================== */
  /* fondre([[géométrie, couleur ou fonction, options], ...]) : comme Decor.tint, mais rapide (garde les normales données).
     Fonction (x, y, z) -> [couleur, part de la couleur d'instance] : appelée par facette, pour des motifs nets.
     options : em, tint, rough, metal, tour [axe, a, b, vitesse] rotation continue (axe 'z' : pivot x,y ; 'y' : pivot x,z ; 'x' : pivot y,z),
     bat [x, y, amplitude, vitesse] : battement autour de l'axe z. */
  const AXE = { z: 1, y: 2, x: 3 };
  function fondre(list) {
    const P = [],
      N = [],
      C = [],
      A = [],
      L = [],
      I = [],
      c = new THREE.Color(),
      pal = {};
    const lineaire = h => pal[h] || (pal[h] = c.set(h).convertSRGBToLinear().toArray());
    for (const [geos, col, o = {}] of list)
      for (let g of Array.isArray(geos) ? geos : [geos]) {
        const fn = typeof col === 'function';
        if (fn && g.index) g = g.toNonIndexed();
        const p = g.attributes.position.array,
          n = g.attributes.normal.array,
          k = p.length / 3,
          base = P.length / 3;
        const lim = o.tour ? [o.tour[1], o.tour[2], o.tour[3], -AXE[o.tour[0]]] : o.bat || [0, 0, 0, 0];
        let q = fn ? null : lineaire(col),
          t = o.tint || 0;
        for (let i = 0; i < k; i++) {
          if (fn && i % 6 === 0) {
            // milieu de la facette (deux triangles)
            const j = i * 3,
              moy = u => (p[j + u] + p[j + u + 3] + p[j + u + 6] + p[j + u + 9] + p[j + u + 12] + p[j + u + 15]) / 6,
              m = col(moy(0), moy(1), moy(2));
            q = lineaire(m[0]);
            t = m[1] || 0;
          }
          P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
          N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
          C.push(q[0], q[1], q[2]);
          A.push(o.em || 0, t, o.rough ?? 0.7, o.metal || 0);
          L.push(lim[0], lim[1], lim[2], lim[3]);
        }
        if (g.index) for (const i of g.index.array) I.push(i + base);
        else for (let i = 0; i < k; i++) I.push(i + base);
      }
    const g = new THREE.BufferGeometry(),
      met = (nom, a, k) => g.setAttribute(nom, new THREE.Float32BufferAttribute(a, k));
    met('position', P, 3);
    met('normal', N, 3);
    met('color', C, 3);
    met('aux', A, 4);
    met('lim', L, 4);
    g.setIndex(I);
    return g;
  }
  // Matière des modèles de fondre()
  // (une version pour les objets seuls, une pour les objets instanciés : three r128 mélange mal les deux)
  const matieres = [];
  function matiere(instance = 0) {
    if (matieres[instance]) return matieres[instance];
    const vivante = (matieres[instance] = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 1,
      envMapIntensity: 0.6,
      side: THREE.DoubleSide
    }));
    vivante.onBeforeCompile = s => {
      s.uniforms.uT = Decor.time;
      s.vertexShader =
        `attribute vec4 aux,lim;uniform float uT;varying vec4 vAux;
        vec3 tourne(vec3 p,vec2 o,float a){float c=cos(a),s=sin(a);
          if(lim.w>-1.5){p.xy-=o;p.xy=mat2(c,s,-s,c)*p.xy;p.xy+=o;}
          else if(lim.w>-2.5){p.xz-=o;p.xz=mat2(c,s,-s,c)*p.xz;p.xz+=o;}
          else{p.yz-=o;p.yz=mat2(c,s,-s,c)*p.yz;p.yz+=o;}return p;}
        ` +
        s.vertexShader
          .replace(
            '#include <color_vertex>',
            'vAux=aux;vColor=color;\n#ifdef USE_INSTANCING_COLOR\nvColor*=mix(vec3(1.),instanceColor,aux.y);\n#endif'
          )
          .replace(
            '#include <beginnormal_vertex>',
            `float ph=0.;
          #if defined(USE_INSTANCING)&&__VERSION__>=300
          ph=float(gl_InstanceID)*1.37;
          #endif
          float la=lim.w<0.?uT*lim.z+ph:lim.z*(sin(uT*lim.w+ph)+.25);
          #include <beginnormal_vertex>
          if(lim.z!=0.)objectNormal=tourne(objectNormal,vec2(0.),la);`
          )
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nif(lim.z!=0.)transformed=tourne(transformed,lim.xy,la);');
      s.fragmentShader =
        'varying vec4 vAux;\n' +
        s.fragmentShader
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*vAux.z;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*vAux.w;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vAux.x;');
    };
    vivante.customProgramCacheKey = () => 'ciel-vivante' + instance;
    return Decor.vecu(vivante, { force: .6 });
  }

  // Modèles gardés d'un circuit à l'autre (three renvoie la géométrie à la carte graphique au besoin)
  const reserve = {},
    garde = (nom, f) => reserve[nom] || (reserve[nom] = f());

  /* ---------- formes de base ---------- */
  const bloc = (l, h, w, x, y, z) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
  const mat = (r1, r2, h, x, y, z, n = 10) => new THREE.CylinderGeometry(r2, r1, h, n).translate(x, y + h / 2, z); // posé sur y
  const boule = (a, b, c, x, y, z, n = 14, m = 10) => new THREE.SphereGeometry(1, n, m).scale(a, b, c).translate(x, y, z);
  const barre = (a, b, r, n = 6) => {
    const A = v3(...a),
      d = v3(...b).sub(A),
      l = d.length();
    return new THREE.CylinderGeometry(r, r, l, n, 1, true)
      .applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize())))
      .translate(A.x + (d.x * l) / 2, A.y + (d.y * l) / 2, A.z + (d.z * l) / 2);
  };
  // Plaque : contour [x, y] épais selon z
  const plaque = (pts, e) =>
    new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(q => new THREE.Vector2(...q))), { depth: e, bevelEnabled: false }).translate(
      0,
      0,
      -e / 2
    );
  // Volume de révolution autour de x : profil [[x, rayon], ...] ; f(angle) déforme le rayon ; arc [a0, a1] ne garde que ce secteur (vitrages)
  function fuseau(prof, n = 24, ky = 1, kz = 1, f = null, arc = null) {
    const p = [],
      id = [],
      m = prof.length;
    for (const [x, r] of prof)
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU,
          q = r * (f ? f(a, x) : 1);
        p.push(x, Math.sin(a) * q * ky, Math.cos(a) * q * kz);
      }
    for (let j = 0; j < m - 1; j++)
      for (let k = 0; k < n; k++) {
        if (arc && (((k + 0.5) / n) * TAU < arc[0] || ((k + 0.5) / n) * TAU > arc[1])) continue;
        const a = j * n + k,
          b = j * n + ((k + 1) % n);
        id.push(a, a + n, b, b, a + n, b + n);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(id);
    g.computeVertexNormals();
    return g;
  }
  // Profil lissé : n points le long d'une courbe passant par pts
  const lisse = (pts, n) => new THREE.CatmullRomCurve3(pts.map(([x, r]) => v3(x, r, 0))).getPoints(n).map(q => [q.x, Math.max(0, q.y)]);
  const tuyau = (pts, r, n = 6, ferme = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, ferme), pts.length, r, n, ferme);

  /* ======================== air : perspective atmosphérique commune ======================== */
  const AIR = {
    cFog: { value: new THREE.Color() },
    cHor: { value: new THREE.Color() },
    cMid: { value: new THREE.Color() },
    sunD: { value: v3(0, 1, 0) },
    sunC: { value: new THREE.Color() },
    hemA: { value: new THREE.Color() },
    hemB: { value: new THREE.Color() },
    uT: Decor.time
  };
  const GLSL_AIR = `uniform vec3 cFog,cHor,cMid,sunD,sunC,hemA,hemB;uniform float uT;
    vec3 cielVers(float e){return mix(cHor,cMid,smoothstep(-.02,.22,e));}
    vec3 lumiere(vec3 n){return sunC*max(dot(n,sunD),0.)+mix(hemB,hemA,n.y*.5+.5);}
    // brume plus dense près du sol : le pied des montagnes se fond, les sommets ressortent
    vec3 air(vec3 c,vec3 w){vec3 v=w-cameraPosition;float d=length(v),q=max(w.y,0.)/230.,k=q>.01?(1.-exp(-q))/q:1.;
      float f=1.-exp(-pow(d*k/1650.,1.5));return mix(c,mix(cFog,cielVers(v.y/d),smoothstep(500.,1700.,d)),f);}`;

  /* ======================== nuages volumétriques ======================== */
  const NX = 80,
    NY = 40,
    NZ = 64,
    NV = 3;
  let volume = null,
    grain = null,
    chantier = null; // chantier : un nuage sculpté par image, pour ne pas bloquer le chargement
  // Trois nuages sculptés dans une texture 3D : r = forme, g = soleil reçu, b = lumière du ciel
  function* sculpter(soleil) {
    const out = new Uint8Array(NX * NY * NZ * NV * 4),
      F = new Float32Array(NX * NY * NZ),
      S = new Float32Array(NX * NY * NZ),
      hasard = Sim.rng(77);
    for (let v = 0; v < NV; v++) {
      const B = [],
        n = 17 + v * 4;
      for (let i = 0; i < n; i++) {
        // boules serrées au centre, plus hautes au milieu
        const a = hasard() * TAU,
          d = Math.sqrt(hasard()),
          x = Math.cos(a) * d * 0.33,
          z = Math.sin(a) * d * 0.29,
          c = 1 - d * d;
        const R = 0.055 + hasard() * 0.045 + c * 0.075;
        B.push([x + (v === 2 ? 0.05 : 0), 0.1 + R * 0.7 + c * hasard() * (0.24 + v * 0.06), z, R]);
      }
      let q = 0;
      for (let k = 0; k < NZ; k++)
        for (let j = 0; j < NY; j++)
          for (let i = 0; i < NX; i++, q++) {
            const x = (i + 0.5) / NX - 0.5,
              y = ((j + 0.5) / NY) * 0.5,
              z = (k + 0.5) / NZ - 0.5;
            let f = 0;
            for (const b of B) {
              const dx = x - b[0],
                dy = y - b[1],
                dz = z - b[2],
                e = 1 - (dx * dx + dy * dy + dz * dz) / (b[3] * b[3] * 4);
              if (e > 0) {
                const g = e * e;
                f = f > g ? f + g * g * 0.12 : g + f * f * 0.12;
              }
            }
            if (f > 0.12) {
              // choux-fleurs : bosses arrondies à trois échelles
              const n1 = Math.abs(bruit3(x * 11 + v * 9, y * 11, z * 11) * 2 - 1),
                n2 = Math.abs(bruit3(x * 24, y * 24 + v * 5, z * 24) * 2 - 1),
                n3 = bruit3(x * 46, y * 46, z * 46);
              f += 0.2 - n1 * 0.42 - n2 * 0.24 - (n3 - 0.5) * 0.16 + 0.1;
              f *= doux(0.045, 0.105, y + (n1 - 0.5) * 0.02);
            }
            const bord = Math.min(i, NX - 1 - i, k, NZ - 1 - k, NY - 1 - j, j) / 4;
            F[q] = Math.max(0, Math.min(1, f * Math.min(1, bord)));
          }
      // Soleil : chaque couche reçoit la lumière de la couche du dessus, décalée vers le soleil
      const sx = (((soleil.x / soleil.y) * 0.5) / NY) * NX,
        sz = (((soleil.z / soleil.y) * 0.5) / NY) * NZ,
        W = NX * NY;
      for (let j = NY - 1; j >= 0; j--)
        for (let k = 0; k < NZ; k++)
          for (let i = 0; i < NX; i++) {
            let t = 1;
            const id = k * W + j * NX + i;
            if (j < NY - 1) {
              const x = Math.min(NX - 1.01, Math.max(0, i + sx)),
                z = Math.min(NZ - 1.01, Math.max(0, k + sz)),
                a = x | 0,
                c = z | 0,
                u = x - a,
                w = z - c,
                h = c * W + (j + 1) * NX + a;
              t = mixer(mixer(S[h], S[h + 1], u), mixer(S[h + W], S[h + W + 1], u), w) * Math.exp(-Math.max(0, F[id + NX] - 0.32) * 0.62);
            }
            S[id] = t;
            const o = (v * NZ * W + id) * 4;
            out[o] = F[id] * 255;
            out[o + 1] = t * 255;
            out[o + 2] = doux(0, 0.75, j / NY) * 255;
            out[o + 3] = 255;
          }
      yield;
    }
    volume = new THREE.DataTexture3D(out, NX, NY, NZ * NV);
    volume.format = THREE.RGBAFormat;
    volume.minFilter = volume.magFilter = THREE.LinearFilter;
    volume.unpackAlignment = 1;
    volume.needsUpdate = true;
    const G = new Uint8Array(32768);
    for (let k = 0, q = 0; k < 32; k++)
      for (let j = 0; j < 32; j++)
        for (let i = 0; i < 32; i++) G[q++] = 255 * (bruit3(i / 4, j / 4, k / 4, 8) * 0.6 + bruit3(i / 2, j / 2, k / 2, 16) * 0.4);
    grain = new THREE.DataTexture3D(G, 32, 32, 32);
    grain.format = THREE.RedFormat;
    grain.minFilter = grain.magFilter = THREE.LinearFilter;
    grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping;
    grain.unpackAlignment = 1;
    grain.needsUpdate = true;
  }
  let matNuage = null;
  function nuages(ctx, cx, cy) {
    if (!ctx.R.capabilities.isWebGL2) return;
    chantier = chantier || sculpter(AIR.sunD.value);
    matNuage =
      matNuage ||
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { ...AIR, vol: { value: null }, gr: { value: null }, pas: { value: 28 }, centre: { value: v3(0, 0, 0) } },
        vertexShader: `attribute float sorte;varying vec3 vW;varying vec4 vP;varying vec3 vS;void main(){vS=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);vP=vec4(instanceMatrix[3].xyz,sorte);
        vec4 w=instanceMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
        fragmentShader: `precision highp float;precision highp sampler3D;uniform sampler3D vol,gr;uniform float pas;uniform vec3 centre;varying vec3 vW;varying vec4 vP;varying vec3 vS;${GLSL_AIR}
        void main(){
          vec3 dir=normalize(vW-cameraPosition),ro=(cameraPosition-vP.xyz)/vS,rd=dir/vS,a=(-.5-ro)/rd,b=(.5-ro)/rd,lo=min(a,b),hi=max(a,b);
          float t0=max(max(lo.x,lo.y),max(lo.z,0.)),t1=min(hi.x,min(hi.y,hi.z));if(t1<=t0)discard;
          float dt=vS.x/pas,t=t0+dt*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          float T=1.,q=dot(dir,sunD)*.5+.5;vec3 sum=vec3(0.);vec3 fond=mix(hemA*.86,cMid,.35),clair=sunC*(.62+.2*pow(q,6.));
          for(int i=0;i<60;i++){
            if(t>t1||T<.02)break;vec3 p=ro+rd*t+.5;vec4 s=texture(vol,vec3(p.xy,(p.z+floor(vP.w+.5))/3.));
            if(s.r>.18){
              float e=texture(gr,(p*vS+vec3(uT*.9,-uT*.5,0.))/62.).r-.5,d=clamp((s.r+e*.42-.32)*2.7,0.,1.); // bords effilochés
              if(d>.004){
                float o=1.-exp(-d*dt*.042);float l=s.g*mix(1.,.72,1.-d);
                vec3 c=clair*(l*.92+.08)+fond*(.42+.5*s.b);sum+=T*o*c;T*=1.-o;
              }
              t+=dt*.6;
            }else t+=dt;
          }
          float al=1.-T;if(al<.01)discard;vec3 c=sum/al;float dist=length(vP.xyz-cameraPosition);
          c=mix(c,mix(cielVers(dir.y),cHor*1.02,.7),.62*smoothstep(500.,2900.,dist));
          float r=length(vP.xz-centre.xz);al*=smoothstep(2650.,2150.,r)*smoothstep(.015,.09,dir.y);
          gl_FragColor=vec4(c,al);
          #include <encodings_fragment>
        }`
      });
    const r = ctx.r,
      L = [],
      N = 34;
    matNuage.uniforms.centre.value.set(cx, 0, -cy);
    for (let k = 0; k < N; k++) {
      // répartition régulière en couronne, tailles variées
      const a = ((k + r() * 0.7) / N) * TAU * 5,
        d = 620 + 1900 * Math.sqrt((k + r()) / N),
        s = 260 + r() * 260 + d * 0.1;
      L.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        y: 330 + r() * 170 + d * 0.045,
        s,
        h: s * (0.36 + r() * 0.16),
        k: k % NV,
        v: 2.2 + r() * 1.6
      });
    }
    const g = new THREE.BoxGeometry(1, 1, 1),
      so = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    g.setAttribute('sorte', so);
    const m = new THREE.InstancedMesh(g, matNuage, N);
    m.frustumCulled = false;
    m.renderOrder = -6;
    ctx.grp.add(m);
    const M = new THREE.Matrix4();
    const place = (t, dt) => {
      if (!volume) {
        chantier.next();
        m.visible = !!volume;
        if (!volume) return;
      }
      matNuage.uniforms.vol.value = volume;
      matNuage.uniforms.gr.value = grain;
      const c = ctx.cameras()[0];
      for (const q of L) {
        q.x += q.v * dt;
        if (q.x * q.x + q.z * q.z > 2660 * 2660 && q.x > 0) q.x = -q.x;
        q.d = (q.x + cx - c.x) ** 2 + (q.z - cy - c.z) ** 2;
      }
      L.sort((a, b) => b.d - a.d);
      L.forEach((q, i) => {
        m.setMatrixAt(i, M.makeScale(q.s, q.h, q.s * 0.82).setPosition(q.x + cx, q.y, q.z - cy));
        so.array[i] = q.k;
      });
      m.instanceMatrix.needsUpdate = so.needsUpdate = true;
      matNuage.uniforms.pas.value = [12, 18, 26, 34][ctx.level()];
    };
    m.visible = !!volume;
    ctx.tick(place);
  }

  /* ======================== relief ======================== */
  let bruitT = null,
    matSol = null,
    matBois = null,
    matEau = null;
  function textureBruit() {
    // bruit répété : r grandes taches, g détail, b très fin
    const n = 256,
      a = new Uint8Array(n * n * 4),
      h = (x, y, P) => bruit3((x * P) / n, (y * P) / n, P, P);
    for (let y = 0, q = 0; y < n; y++)
      for (let x = 0; x < n; x++, q += 4) {
        a[q] = 255 * (h(x, y, 8) * 0.5 + h(x, y, 16) * 0.3 + h(x, y, 32) * 0.2);
        a[q + 1] = 255 * (h(x, y, 32) * 0.55 + h(x, y, 64) * 0.45);
        a[q + 2] = 255 * h(x, y, 128);
        a[q + 3] = 255;
      }
    bruitT = new THREE.DataTexture(a, n, n, THREE.RGBAFormat);
    bruitT.wrapS = bruitT.wrapT = THREE.RepeatWrapping;
    bruitT.magFilter = THREE.LinearFilter;
    bruitT.minFilter = THREE.LinearMipmapLinearFilter;
    bruitT.generateMipmaps = true;
    bruitT.anisotropy = 8;
    bruitT.needsUpdate = true;
  }
  const CHAMP = [Math.cos(0.42), Math.sin(0.42), 118, 74]; // orientation et taille des parcelles
  /* Décrit le paysage autour du circuit : d(x, y) distance hors du circuit, H(x, y) altitude, bois(x, y) densité de forêt */
  function paysage(ctx, cx, cy, parc) {
    const { T, r } = ctx,
      [x0, y0, x1, y1] = T.box,
      hx = (x1 - x0) / 2 + 150,
      hy = (y1 - y0) / 2 + 150,
      g = r() * 900;
    const bord = a => (Math.abs(Math.cos(a) / hx) ** 4 + Math.abs(Math.sin(a) / hy) ** 4) ** -0.25;
    const d = (x, y) => Math.hypot(x - cx, y - cy) - bord(Math.atan2(y - cy, x - cx));
    // Le village se voit au bout de la ligne de départ, un peu à gauche ; le lac à l'opposé
    const s = ctx.at(0),
      av = s.h + 0.3,
      pointe = (h, dist) => {
        for (let k = 0; ; k += 10) {
          const x = s.x + Math.cos(h) * k,
            y = s.y + Math.sin(h) * k;
          if (d(x, y) > dist) return { x, y, h };
        }
      };
    const village = { ...pointe(av, 175), z: 17, R: 95 },
      lac = { ...pointe(av + 2.2, 190), z: 5, a: 170, b: 95 };
    if (Math.hypot(village.x - parc.x, village.y - parc.y) < parc.R + 160) Object.assign(village, pointe(av + 0.75, 185));
    const lacQ = (x, y) => {
      const c = Math.cos(lac.h),
        k = Math.sin(lac.h),
        u = (x - lac.x) * c + (y - lac.y) * k,
        w = -(x - lac.x) * k + (y - lac.y) * c,
        a = Math.atan2(w, u);
      return Math.hypot(u / lac.b, w / lac.a) * (1 + 0.13 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5));
    };
    function H(x, y) {
      const e = d(x, y);
      if (e < -30) return -1.2;
      const a = Math.atan2(y - cy, x - cx),
        chaine = 0.42 + 0.58 * doux(0.3, 0.62, bruit(Math.cos(a) * 1.9 + g, Math.sin(a) * 1.9 + 40)) + 0.2 * Math.max(0, Math.cos(a - av));
      let h = -1.2 + doux(-20, 90, e) * 3 + doux(20, 520, e) * (16 + 46 * nappe(x / 230 + g, y / 230, 4));
      const col = nappe(x / 420 + g, y / 420 + 9, 4);
      h += doux(260, 850, e) * doux(0.3, 0.75, col) * 150 * (0.5 + chaine * 0.5);
      if (e > 480)
        h += doux(480, 1350, e) * (1 - 0.55 * doux(1450, 2100, e)) * chaine * 790 * doux(0.05, 1, montagne(x / 610 + g, y / 610, 8) * 1.18);
      const p = doux(parc.R + 5, parc.R + 110, Math.hypot(x - parc.x, y - parc.y));
      h = mixer(-1.2, h, p);
      h = mixer(village.z, h, doux(village.R * 0.55, village.R * 1.9, Math.hypot(x - village.x, y - village.y)));
      const q = lacQ(x, y);
      if (q < 2) h = q < 1.12 ? mixer(lac.z - 5, lac.z + 1.1, doux(0.8, 1.12, q)) : mixer(lac.z + 1.1, h, doux(1.12, 2, q));
      return h;
    }
    const bois = (x, y) => {
      const e = d(x, y);
      if (e < 45) return 0;
      const n = nappe(x / 210 + g + 5, y / 210 + 3, 4);
      return (
        doux(0.44, 0.52, n + 0.1 * doux(350, 750, e) - 0.09 * (1 - doux(60, 260, e))) *
        doux(village.R * 0.95, village.R * 1.25, Math.hypot(x - village.x, y - village.y)) *
        doux(1.15, 1.35, lacQ(x, y)) *
        doux(parc.R + 25, parc.R + 60, Math.hypot(x - parc.x, y - parc.y))
      );
    };
    return { d, H, bois, bord, village, lac, av, lacQ };
  }
  function relief(ctx, P, cx, cy) {
    const n = 540,
      m = 98,
      pos = new Float32Array(n * (m + 1) * 3),
      bo = new Float32Array(n * (m + 1)),
      id = [];
    for (let j = 0, q = 0; j <= m; j++)
      for (let i = 0; i < n; i++, q++) {
        const a = (i / n) * TAU,
          t = j / m,
          B = P.bord(a) - 30,
          R = mixer(B, 2420, 0.55 * t + 0.45 * t ** 2.2),
          x = cx + Math.cos(a) * R,
          y = cy + Math.sin(a) * R;
        const h = P.H(x, y);
        pos[q * 3] = x;
        pos[q * 3 + 1] = h;
        pos[q * 3 + 2] = -y;
        const rive = P.lacQ(x, y);
        bo[q] = rive < 1.3 ? doux(1.04, 1.28, rive) - 1 : P.bois(x, y) * (1 - doux(230, 330, h));
        if (j < m) {
          const b = j * n + ((i + 1) % n);
          id.push(q, b, q + n, b, b + n, q + n);
        }
      }
    for (let k = 0; k < id.length; k += 3) {
      const w = id[k + 1];
      id[k + 1] = id[k + 2];
      id[k + 2] = w;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('bois', new THREE.BufferAttribute(bo, 1));
    g.setIndex(id);
    g.computeVertexNormals();
    if (g.attributes.normal.array[1] < 0) {
      const N = g.attributes.normal.array;
      for (let i = 0; i < N.length; i++) N[i] *= -1;
    }
    matSol =
      matSol ||
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        fog: false,
        uniforms: { ...AIR, tb: { value: bruitT }, champ: { value: new THREE.Vector4(...CHAMP) }, vil: { value: v3(0, 0, 0) }, uNeige: Saison.u.neige, uAutomne: Saison.u.automne },
        vertexShader:
          'attribute float bois;varying vec3 vW,vN;varying float vB;void main(){vW=position;vN=normal;vB=bois;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform float uNeige,uAutomne;uniform sampler2D tb;uniform vec4 champ;uniform vec3 vil;varying vec3 vW,vN;varying float vB;${GLSL_AIR}
        float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        void main(){
          vec3 n=normalize(vN),w=vW;float dist=length(w-cameraPosition),raide=1.-n.y;
          vec4 g0=texture2D(tb,w.xz/900.),g1=texture2D(tb,w.xz/170.),g2=texture2D(tb,w.xz/37.),mur=texture2D(tb,vec2((w.x+w.z)/520.,(w.y*1.3+(w.x-w.z)*.6)/700.)),mur2=texture2D(tb,vec2((w.x-w.z)/170.,(w.y*1.2+(w.x+w.z)*.8)/210.)),strate=texture2D(tb,vec2((w.x-w.z)/1400.,(w.y+(w.x+w.z)*.12)/240.));
          float loin=smoothstep(300.,1100.,dist);
          // petit relief ajouté aux normales
          float e=1.2/170.;vec2 gr=vec2(texture2D(tb,w.xz/170.+vec2(e,0.)).g-g1.g,texture2D(tb,w.xz/170.+vec2(0.,e)).g-g1.g);
          float e2=5./900.;vec2 gl=vec2(texture2D(tb,w.xz/900.+vec2(e2,0.)).g-g0.g,texture2D(tb,w.xz/900.+vec2(0.,e2)).g-g0.g);
          vec2 gm=vec2(mur.g-.5+(mur2.g-.5)*.6,strate.g-.5);float roc=smoothstep(.2,.33,raide+(g0.g-.5)*.22+(g1.r-.5)*.12*(1.-loin)+smoothstep(180.,420.,w.y)*.08);
          n=normalize(n+vec3(-gr.x,0.,-gr.y)*mix(1.2,2.6,roc)*(1.-loin*.8)-vec3(gl.x,0.,gl.y)*2.6*roc+vec3(gm.x,gm.y*.3,-gm.x)*roc*1.5);
          // herbe, reprise de la pelouse du circuit près du bord
          vec3 pre=mix(vec3(.105,.235,.035),vec3(.2,.3,.07),g0.g*.6+g1.r*.5);pre=mix(pre,vec3(.24,.25,.1),smoothstep(120.,330.,w.y)*.7);
          pre=mix(vec3(.075,.215,.022),pre,smoothstep(.5,9.,w.y)); // raccord avec la pelouse
          // champs : parcelles de cultures avec sillons et chemins
          vec2 c=vec2(w.x*champ.x-w.z*champ.y,-w.x*champ.y-w.z*champ.x)/champ.zw;c.y+=.5*h1(vec2(floor(c.x),3.));vec2 ic=floor(c),fc=fract(c);float k=h1(ic),k2=h1(ic+7.3);
          vec3 cul=k<.2?vec3(.5,.36,.1):k<.36?vec3(.62,.5,.09):k<.5?vec3(.19,.115,.06):k<.66?vec3(.1,.22,.04):k<.8?vec3(.28,.36,.08):k<.87?vec3(.2,.13,.33):vec3(.16,.29,.05);
          float sil=sin((k2<.5?c.x*champ.z:c.y*champ.w)*2.4)*smoothstep(420.,120.,dist);cul*=1.+.16*sil+(g2.g-.5)*.35;
          vec2 bd=min(fc,1.-fc)*champ.zw;float lis=min(bd.x,bd.y);cul=mix(vec3(.12,.2,.04),cul,smoothstep(1.5,3.2,lis));
          float zone=smoothstep(1.6,5.,w.y)*smoothstep(75.,50.,w.y+g0.r*18.)*smoothstep(.13,.07,raide)*(1.-smoothstep(.2,.5,vB));
          vec3 col=mix(pre*(.85+.3*g2.g),cul,zone*smoothstep(vil.z,vil.z+6.,length(w.xz-vil.xy)));
          // rues du village : anneaux entre les maisons, rayons et place de l'église
          vec2 dv=w.xz-vil.xy;float rv=length(dv),an=atan(dv.y,dv.x)/6.2832*7.,ru=min(abs(fract((rv-35.5)/19.+.5)-.5)*19.,abs(fract(an+.5)-.5)/7.*6.2832*rv);
          float pave=max(smoothstep(4.2,3.2,ru),smoothstep(23.,21.,rv))*smoothstep(vil.z-10.,vil.z-14.,rv);col=mix(col,vec3(.34,.3,.25)*(.8+.4*g2.b),pave);
          col=mix(col,vec3(.028,.075,.022)*(.65+.8*g2.g),smoothstep(.3,.6,vB+(g1.g-.5)*.5)); // sous-bois
          vec3 pierre=mix(vec3(.13,.125,.12),vec3(.29,.26,.225),strate.g*.35+mur.r*.65)*(.4+1.2*mur2.g);col=mix(col,pierre,roc);
          col=mix(col,dot(col,vec3(.35,.6,.05))*vec3(1.75,1.02,.32),uAutomne*(1.-roc)*.62*smoothstep(1.,14.,w.y+g0.r*9.));
          float neige=smoothstep(245.,345.,w.y+uNeige*420.+(g0.r-.5)*170.+(g0.g-.5)*60.)*smoothstep(mix(.56,.78,uNeige),mix(.4,.48,uNeige),raide+(mur.g-.5)*.34+(g0.g-.5)*.14);neige*=1.-uNeige*.85*smoothstep(.3,.6,vB+(g1.g-.5)*.5);neige*=1.-uNeige*.45*pave;col=mix(col,vec3(.86,.91,.98),neige);
          col=mix(col,vec3(.5,.42,.27)*(.8+.4*g2.b),smoothstep(-.4,-.6,vB+(g2.g-.5)*.12)); // plage du lac
          col=mix(col,dot(col,vec3(.3,.6,.1))*vec3(1.1,1.,.72),.42*(1.-roc)*(1.-neige))*mix(.74,1.,max(roc,neige)); // verts de montagne, plus sourds qu'au bord de piste
          float ombre=mix(.5,1.,smoothstep(.36,.52,texture2D(tb,(w.xz+vec2(-uT*3.,0.))/1500.).r)); // ombre des nuages
          vec3 L=sunC*max(dot(n,sunD),0.)*ombre+mix(hemB,hemA,n.y*.5+.5);
          gl_FragColor=vec4(air(col*L,w),1.);
          #include <encodings_fragment>
        }`
      });
    matSol.uniforms.vil.value.set(P.village.x, -P.village.y, P.village.R + 8);
    const q = ctx.add(g, matSol, { noRecv: 1 });
    q.frustumCulled = false;
    return q;
  }

  /* ---------- forêts ---------- */
  function cone(R, h, n = 6) {
    // cône sans fond ni triangle vide
    const p = [],
      N = [],
      I = [],
      c = h / Math.hypot(R, h),
      s = R / Math.hypot(R, h);
    for (let i = 0; i < n; i++)
      for (const [a, k] of [
        [i, 1],
        [i + 0.5, 0],
        [i + 1, 1]
      ]) {
        const t = (a / n) * TAU;
        p.push(Math.sin(t) * R * k, h * (0.5 - k), Math.cos(t) * R * k);
        N.push(Math.sin(t) * c, s, Math.cos(t) * c);
        I.push(I.length);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setIndex(I);
    return g;
  }
  function bosquet(r, conifere) {
    // un groupe d'arbres simples, vu de loin
    const P = [],
      N = [],
      C = [],
      I = [],
      pousse = (g, haut, teinte) => {
        const p = g.attributes.position.array,
          n = g.attributes.normal.array,
          b = P.length / 3;
        for (let i = 0; i < p.length; i += 3) {
          P.push(p[i], p[i + 1], p[i + 2]);
          N.push(n[i], n[i + 1], n[i + 2]);
          C.push(teinte * (0.5 + 0.7 * Math.min(1, Math.max(0, p[i + 1] / haut))));
        }
        for (const i of g.index.array) I.push(i + b);
      };
    const n = conifere ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + r() * 0.6,
        d = i ? 4 + Math.sqrt(i) * 3.1 : 0,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        t = 0.8 + r() * 0.4;
      if (conifere) {
        const h = 13 + r() * 8;
        for (const [y, k, R] of [
          [1, 0.5, 3.6],
          [h * 0.26, 0.48, 2.8],
          [h * 0.55, 0.45, 1.9]
        ])
          pousse(
            cone(R, h * k)
              .rotateY(r() * 3)
              .translate(x, y + (h * k) / 2, z),
            h,
            t
          );
      } else {
        const s = 4.2 + r() * 2.2,
          g = new THREE.SphereGeometry(1, 8, 5);
        const p = g.attributes.position.array,
          dec = r() * 9;
        for (let k = 0; k < p.length; k += 3) {
          const f = 0.7 + 0.55 * bruit3(p[k] * 2.1 + dec, p[k + 1] * 2.1, p[k + 2] * 2.1);
          p[k] *= f;
          p[k + 1] *= f;
          p[k + 2] *= f;
        }
        g.computeVertexNormals();
        pousse(g.scale(s, s * 1.05, s).translate(x, s * 1.02, z), s * 2, t);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('teinte', new THREE.Float32BufferAttribute(C, 1));
    g.setIndex(I);
    return g;
  }
  function forets(ctx, P, cx, cy) {
    const { r } = ctx,
      pins = [],
      ronds = [],
      pente = (x, y, h) => Math.max(Math.abs(P.H(x + 8, y) - h), Math.abs(P.H(x, y + 8) - h)) / 8;
    for (let k = 0; k < 9000 && (pins.length < 1320 || ronds.length < 600); k++) {
      const a = r() * TAU,
        e = 45 + 1050 * r() ** 1.35,
        R = P.bord(a) + e,
        x = cx + Math.cos(a) * R,
        y = cy + Math.sin(a) * R;
      if (P.bois(x, y) < 0.35 + r() * 0.3) continue;
      const h = P.H(x, y),
        haut = h + r() * 50 > 62;
      if (h > 275 || pente(x, y, h) > 0.72) continue;
      const L = haut ? pins : ronds;
      if (L.length >= (haut ? 1320 : 600)) continue;
      L.push({
        x,
        y,
        z: h - 1.4,
        h: r() * 6,
        s: 0.8 + r() * 0.55 + e * 0.0003,
        c: new THREE.Color().setHSL(
          haut ? 0.33 + r() * 0.06 : 0.2 + r() * 0.11,
          haut ? 0.42 : 0.52,
          haut ? 0.085 + r() * 0.05 : 0.13 + r() * 0.1
        )
      });
    }
    // Haies et arbres au bord des champs
    const [co, si, lu, lv] = CHAMP;
    for (let k = 0, nb = 0; k < 2600 && nb < 270; k++) {
      const a = r() * TAU,
        R = P.bord(a) + 40 + r() * 420;
      let x = cx + Math.cos(a) * R,
        y = cy + Math.sin(a) * R;
      const u = Math.round((x * co + y * si) / lu) * lu,
        w = -x * si + y * co;
      x = u * co - w * si;
      y = u * si + w * co;
      const h = P.H(x, y);
      if (
        P.d(x, y) < 40 ||
        h > 60 ||
        h < 2 ||
        P.bois(x, y) > 0.1 ||
        Math.hypot(x - P.village.x, y - P.village.y) < P.village.R ||
        pente(x, y, h) > 0.3 ||
        Math.hypot(x - P.lac.x, y - P.lac.y) < P.lac.a * 1.3
      )
        continue;
      nb++;
      ronds.push({
        x,
        y,
        z: h - 0.6,
        h: r() * 6,
        s: 0.35 + r() * 0.45,
        c: new THREE.Color().setHSL(0.22 + r() * 0.08, 0.5, 0.13 + r() * 0.08)
      });
    }
    matBois =
      matBois ||
      new THREE.ShaderMaterial({
        fog: false,
        side: THREE.DoubleSide,
        uniforms: { ...AIR, tb: { value: bruitT }, uNeige: Saison.u.neige, uAutomne: Saison.u.automne, uPrintemps: Saison.u.printemps },
        vertexShader:
          'attribute float teinte;varying vec3 vW,vN,vC;void main(){vec4 w=instanceMatrix*vec4(position,1.);vW=w.xyz;vN=mat3(instanceMatrix)*normal;vC=instanceColor*teinte;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform float uNeige,uAutomne,uPrintemps;uniform sampler2D tb;varying vec3 vW,vN,vC;${GLSL_AIR}
        void main(){ // feuillage : masses claires et creux sombres
          float d=length(vW-cameraPosition),k=smoothstep(620.,120.,d);vec4 a=texture2D(tb,vec2(vW.x+vW.y*.6,vW.z-vW.y*.8)/46.),b=texture2D(tb,vec2(vW.x-vW.z,vW.y*1.6)/30.);
          vec3 n=normalize(vN+vec3(0.,.35,0.)+(vec3(a.g,b.g,a.b)-.5)*1.5*k);float f=mix(1.,.45+1.1*(a.g*.5+b.g*.5),k);
          // saisons : les feuillus (verts plus jaunes) roussissent ou blanchissent, les sapins portent la neige
          vec3 co=vC;float feu=smoothstep(.12,.45,co.r/max(co.g,.001));vec4 t0=texture2D(tb,vW.xz/210.),t1=texture2D(tb,vW.xz/29.);
          co=mix(co,(co.g*.8+.05)*mix(mix(vec3(2.5,.55,.16),vec3(2.7,1.35,.2),smoothstep(.35,.62,t1.r)),vec3(1.5,1.3,.3),smoothstep(.55,.75,t0.g)),uAutomne*feu);
          co=mix(co,co*vec3(1.25,1.3,.8)+smoothstep(.56,.66,t1.g)*vec3(.55,.38,.42),uPrintemps*feu);
          co=mix(co,mix(co*.6+vec3(.05,.045,.045)*feu,vec3(.74,.79,.87),smoothstep(.05,.62,n.y+(a.g-.5)*.9*k+.12-.1*feu)),uNeige);
          co=mix(co,dot(co,vec3(.3,.6,.1))*vec3(1.05,1.,.74),.4*(1.-uNeige)*(1.-uAutomne))*mix(.72,1.,uNeige);f*=mix(.55,1.1,smoothstep(-.7,.6,n.y)); // dessous des houppiers dans l'ombre
          gl_FragColor=vec4(air(co*f*lumiere(n)*1.05,vW),1.);
        #include <encodings_fragment>
        }`
      });
    for (let k = ronds.length - 1; k > 0; k--) {
      const j = (r() * (k + 1)) | 0;
      [ronds[k], ronds[j]] = [ronds[j], ronds[k]];
    }
    pins.length = Math.min(pins.length, 1040); // après le tirage : le reste du décor garde sa place
    ctx.detail(ctx.many(bosquet(r, true), matBois, pins));
    ctx.detail(ctx.many(bosquet(r, false), matBois, ronds));
  }

  /* ---------- lac ---------- */
  function matiereEau() {
    matEau =
      matEau ||
      new THREE.ShaderMaterial({
        fog: false,
        side: THREE.DoubleSide,
        uniforms: { ...AIR, tb: { value: bruitT }, uNeige: Saison.u.neige },
        vertexShader:
          'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform float uNeige;uniform sampler2D tb;varying vec3 vW;${GLSL_AIR}
        void main(){vec3 v=normalize(vW-cameraPosition);float d=length(vW-cameraPosition),k=smoothstep(900.,150.,d);
          vec2 o=(texture2D(tb,vW.xz/34.+uT*.012).rg+texture2D(tb,vW.xz/21.-uT*.017).gr-1.)*.16*k;vec3 n=normalize(vec3(o.x,1.,o.y)),q=reflect(v,n);
          float f=.04+.96*pow(1.-max(dot(-v,n),0.),5.);vec3 rf=mix(vec3(.05,.12,.07),mix(cielVers(q.y),cMid,.5),smoothstep(.03,.16,q.y+o.x*.5));
          vec3 c=mix(vec3(.012,.085,.12),rf,clamp(f+.12,0.,1.));c+=sunC*pow(max(dot(q,sunD),0.),420.)*1.4;
          if(uNeige>.5){ // glace : plaques bleues fissurées, congères soufflées par le vent, reflet doux du soleil
            vec4 g=texture2D(tb,vW.xz/61.),h=texture2D(tb,vW.xz/17.),s=texture2D(tb,vW.xz/vec2(140.,52.));float fi=max(smoothstep(.022,.004,abs(g.g-.5)),.6*smoothstep(.03,.005,abs(h.g-.5)))*k;
            vec3 gl=mix(vec3(.13,.32,.44),vec3(.36,.56,.66),h.r)+fi*vec3(.35,.4,.42);n=normalize(vec3((g.r-.5)*.1,1.,(h.r-.5)*.1));q=reflect(v,n);
            gl=gl*lumiere(vec3(0.,1.,0.))*.72+mix(cHor,cielVers(max(q.y,.02)),.6)*(.06+.6*pow(1.-max(dot(-v,n),0.),4.))+sunC*pow(max(dot(q,sunD),0.),60.)*.5;
            c=mix(gl,vec3(.78,.83,.9)*lumiere(vec3(0.,1.,0.)),smoothstep(.46,.6,s.r*.7+h.r*.3));}
          gl_FragColor=vec4(air(c,vW),1.);
          #include <encodings_fragment>
        }`
      });
  }
  function lac(ctx, P) {
    const { a, b, h, x, y, z } = P.lac,
      g = new THREE.CircleGeometry(1, 96),
      p = g.attributes.position;
    for (let i = 1; i < p.count; i++) {
      const t = Math.atan2(p.getY(i), p.getX(i)),
        k = 1.09 / (1 + 0.13 * Math.sin(t * 3 + 1) + 0.07 * Math.sin(t * 5));
      p.setXY(i, Math.cos(t) * k * b, Math.sin(t) * k * a);
    } // même contour que le creux du terrain
    g.rotateX(-PI / 2);
    matiereEau();
    const m = ctx.add(g, matEau, { noRecv: 1 });
    m.position.set(x, z, -y);
    m.rotation.y = h;
    m.name = 'lac';
  }

  /* ======================== village, voiliers, éoliennes ======================== */
  // Toit à deux pentes le long de x, avec débord
  const toit = (l, w, h, x, y, z) =>
    plaque(
      [
        [-w / 2, 0],
        [w / 2, 0],
        [0, h]
      ],
      l
    )
      .rotateY(PI / 2)
      .translate(x, y, z);
  function maison() {
    const f = [],
      v = [],
      b = [];
    for (const z of [1, -1])
      for (const x of [-3.4, 0, 3.4])
        for (const y of [1.7, 4.4]) {
          if (y < 2 && !x) continue;
          v.push(bloc(1, 1.3, 0.1, x, y, z * 3.72));
          b.push(bloc(0.5, 1.4, 0.12, x - 0.82, y, z * 3.74), bloc(0.5, 1.4, 0.12, x + 0.82, y, z * 3.74));
          f.push(bloc(1.4, 0.12, 0.3, x, y - 0.75, z * 3.8));
        }
    for (const x of [1, -1]) v.push(bloc(0.1, 1.2, 1, x * 5.02, 4.4, 0), bloc(0.1, 1.2, 1, x * 5.02, 1.7, 1.6));
    return fondre([
      [bloc(10, 7.6, 7.4, 0, 2.2, 0), '#ffffff', { tint: 1 }],
      [
        plaque(
          [
            [-3.7, 0],
            [3.7, 0],
            [0, 3.6]
          ],
          9.98
        )
          .rotateY(PI / 2)
          .translate(0, 6, 0),
        '#ffffff',
        { tint: 1 }
      ],
      [[1, -1].map(s => new THREE.BoxGeometry(11.2, 0.3, 5.75).rotateX(s * 0.77).translate(0, 7.75, s * 2.02)), '#a8492c'],
      [[bloc(11.3, 0.25, 0.5, 0, 9.72, 0)], '#7d331f'],
      [[bloc(1, 2.6, 1, 2.6, 9.2, 1.3), bloc(1.2, 0.25, 1.2, 2.6, 10.6, 1.3)], '#9b6a50'],
      [v, '#20303c', { rough: 0.12, metal: 0.4 }],
      [b, '#3f7a63'],
      [f, '#e8e0cf'],
      [[bloc(1.3, 2.4, 0.12, 0, 1.2, 3.74), bloc(1.3, 2.4, 0.12, 0, 1.2, -3.74)], '#6a3d22'],
      [bloc(2.2, 0.15, 1.2, 0, 2.7, 4.2), '#8a4028']
    ]);
  }
  function eglise(P) {
    // église et voiliers du lac, dans un seul modèle (origine au centre du village)
    const mur = [],
      vit = [],
      ard = [],
      tx = -13,
      or = [];
    mur.push(
      bloc(24, 11, 10, 2, 4.5, 0),
      plaque(
        [
          [-5, 0],
          [5, 0],
          [0, 6.5]
        ],
        24
      )
        .rotateY(PI / 2)
        .translate(2, 10, 0),
      bloc(7.4, 27, 7.4, tx, 12.5, 0),
      bloc(8, 0.7, 8, tx, 9.5, 0),
      bloc(8, 0.7, 8, tx, 18, 0),
      bloc(8.4, 0.9, 8.4, tx, 26, 0),
      new THREE.CylinderGeometry(5, 5, 9.5, 14, 1, false, 0, PI).translate(14, 4.7, 0)
    );
    for (const z of [1, -1])
      for (let k = 0; k < 5; k++) {
        const x = -7 + k * 5;
        mur.push(
          plaque(
            [
              [0, -1],
              [2, -1],
              [0.9, 8],
              [0, 9]
            ],
            0.9
          )
            .rotateY((-z * PI) / 2)
            .translate(x, 0, z * 4.9)
        );
        if (k < 4)
          vit.push(
            bloc(1.3, 4, 0.15, x + 2.5, 5, z * 5.02),
            new THREE.CylinderGeometry(0.65, 0.65, 0.15, 12).rotateX(PI / 2).translate(x + 2.5, 7, z * 5.02)
          );
      }
    ard.push(
      ...[1, -1].map(s => new THREE.BoxGeometry(25.4, 0.35, 8.7).rotateX(s * 0.915).translate(2, 13.55, s * 2.75)),
      new THREE.ConeGeometry(5.9, 17, 4).rotateY(PI / 4).translate(tx, 35, 0),
      new THREE.ConeGeometry(5.4, 4, 14).translate(14, 11.4, 0)
    );
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ])
      ard.push(new THREE.ConeGeometry(0.8, 4, 6).translate(tx + x * 3.5, 28.4, z * 3.5));
    for (let k = 0; k < 4; k++) {
      const t = g => g.rotateY((k * PI) / 2).translate(tx, 0, 0);
      vit.push(t(bloc(0.15, 4.4, 1.3, 3.74, 22, 1.2)), t(bloc(0.15, 4.4, 1.3, 3.74, 22, -1.2)));
      or.push(t(new THREE.CylinderGeometry(1.5, 1.5, 0.2, 20).rotateZ(PI / 2).translate(3.8, 14.5, 0)));
    }
    const croix = [bloc(0.2, 3, 0.2, tx, 44.6, 0), bloc(0.2, 0.2, 1.6, tx, 45, 0)],
      coque = [],
      voile = [],
      foc = [];
    for (const [u, w, a] of [
      [-30, -60, 0.4],
      [20, 10, 0.9],
      [-12, 70, 0.2],
      [38, -30, 1.2],
      [-45, 18, 0.7]
    ]) {
      const c = Math.cos(P.lac.h),
        s = Math.sin(P.lac.h),
        x = P.lac.x + u * c - w * s - P.village.x,
        y = P.lac.y + u * s + w * c - P.village.y,
        t = g => g.rotateY(a).translate(x, P.lac.z - P.village.z, -y);
      coque.push(
        t(
          fuseau(
            lisse(
              [
                [-4, 0.5],
                [-2, 1.1],
                [1, 1.1],
                [4.4, 0]
              ],
              8
            ),
            10,
            0.8,
            1
          )
        ),
        t(mat(0.09, 0.06, 12, 0.6, 0, 0, 5))
      );
      voile.push(
        t(
          plaque(
            [
              [0.3, 1.4],
              [-3.8, 1.5],
              [0.4, 11.6]
            ],
            0.06
          )
        )
      );
      foc.push(
        t(
          plaque(
            [
              [0.9, 1.2],
              [4.1, 0.9],
              [0.8, 9.6]
            ],
            0.06
          ).rotateY(0.15)
        )
      );
    }
    return fondre([
      [mur, '#e9dfc9'],
      [vit, '#27405a', { rough: 0.15, metal: 0.4 }],
      [ard, '#4a5566', { rough: 0.5 }],
      [or, '#fff7e0', { em: 0.1 }],
      [croix, '#d9a93a', { metal: 0.8, rough: 0.3 }],
      [[bloc(1.5, 3.6, 2.4, tx - 3.1, 1.8, 0)], '#5b3a22'],
      [coque, '#f4f6f7'],
      [voile, '#ffffff', { em: 0.12 }],
      [foc, '#ff5a1f']
    ]);
  }
  function eolienne() {
    const pale = [],
      H = 74;
    for (let k = 0; k < 3; k++) {
      const L = [];
      for (let i = 0; i <= 9; i++) {
        const t = i / 9;
        L.push([-t * 36 - 1, t < 0.12 ? 0.7 + t * 9 : 1.9 * (1 - t) + 0.22]);
      }
      pale.push(
        fuseau(L.reverse(), 8, 1, 0.16)
          .rotateZ(PI / 2 + (k * TAU) / 3)
          .translate(0, H, 4.4)
      );
    }
    const tour = ['z', 0, H, 0.75];
    return fondre([
      [mat(2.3, 1.25, H - 1, 0, 0, 0, 18), '#f2f5f7', { rough: 0.4 }],
      [mat(2.35, 2.25, 4, 0, 0, 0, 18), '#3f8a4a'],
      [
        fuseau(
          lisse(
            [
              [-5, 0.9],
              [-3, 1.7],
              [2, 1.7],
              [3.4, 1.4]
            ],
            8
          ),
          14
        )
          .rotateY(-PI / 2)
          .translate(0, H, 0),
        '#f2f5f7',
        { rough: 0.4 }
      ],
      [
        fuseau(
          lisse(
            [
              [0, 1.35],
              [1.2, 1.2],
              [2.3, 0]
            ],
            6
          ),
          14
        )
          .rotateY(-PI / 2)
          .translate(0, H, 3.4),
        '#e03a1c',
        { tour }
      ],
      [pale, '#ffffff', { rough: 0.35, tour }],
      [boule(0.35, 0.35, 0.35, 0, H + 2, -3, 8, 6), '#ff2010', { em: 3 }]
    ]);
  }
  // Éolienne vue de près : tronçons boulonnés, porte, escalier, transformateur, massif de béton
  function eolienneProche() {
    const H = 74,
      rayon = y => 2.3 - (1.05 * y) / (H - 1),
      brides = [18, 36.5, 55],
      sale = [];
    // coulures de graisse sous la nacelle et poussière au pied, en facettes très fines
    for (let k = 0; k < 9; k++) {
      const a = k * 0.71 + 0.3,
        y = k % 3 ? H - 9 - (k % 4) * 3 : 5.5,
        h = 5 + (k % 5) * 1.6,
        rr = rayon(y + h / 2) + 0.012;
      sale.push(new THREE.CylinderGeometry(rayon(y + h) + 0.012, rayon(y) + 0.012, h, 2, 1, true, a, 0.1 + (k % 3) * 0.05).translate(0, y + h / 2, 0));
      if (!rr) sale.pop();
    }
    const marches = [];
    for (let k = 0; k < 8; k++) marches.push(bloc(0.3, 0.05, 1.1, 5 - k * 0.32, 0.42 + k * 0.2, 0));
    const plus = fondre([
      [mat(4.6, 4.2, 0.5, 0, -0.1, 0, 20), '#b4b0a6', { rough: 0.95 }],
      [Array.from({ length: 20 }, (_, k) => mat(0.05, 0.05, 0.12, Math.cos((k / 20) * TAU) * 2.62, 0.4, Math.sin((k / 20) * TAU) * 2.62, 5)), '#7c858c', { metal: 0.6, rough: 0.4 }],
      [mat(2.75, 2.75, 0.14, 0, 0.36, 0, 24), '#c9ced2', { metal: 0.3, rough: 0.45 }],
      [brides.map(y => mat(rayon(y) + 0.07, rayon(y) + 0.07, 0.16, 0, y, 0, 20)), '#c3cad0', { rough: 0.5 }],
      [brides.map(y => mat(rayon(y) + 0.03, rayon(y) + 0.03, 0.05, 0, y - 0.09, 0, 20)), '#6d777f', { rough: 0.7 }],
      [sale, '#c4c5be', { rough: 0.6 }],
      [bloc(0.12, 2.3, 1.1, 2.28, 3.1, 0), '#8d99a2', { rough: 0.4 }],
      [bloc(0.2, 2.5, 1.32, 2.2, 3.12, 0), '#dfe4e7', { rough: 0.4 }],
      [[bloc(0.03, 0.35, 0.6, 2.36, 3.7, 0), ...[2.4, 2.5, 2.6].map(y => bloc(0.03, 0.05, 0.7, 2.36, y, 0))], '#39434b'],
      [[bloc(1, 0.08, 1.5, 2.75, 1.95, 0), ...marches], '#8b949b', { metal: 0.5, rough: 0.5 }],
      [[0.62, -0.62].flatMap(z => [barre([5, 1.35, z], [3.1, 2.95, z], 0.03, 5), barre([3.1, 2.95, z], [2.4, 2.95, z], 0.03, 5), barre([5, 0.4, z], [5, 1.35, z], 0.03, 5), barre([3.1, 1.9, z], [3.1, 2.95, z], 0.03, 5)]), '#ffd200', { rough: 0.5 }],
      [bloc(2, 2, 1.6, 1.6, 0.95, 5), '#5d7f6a', { rough: 0.6 }],
      [bloc(2.2, 0.16, 1.8, 1.6, 2, 5), '#48655a', { rough: 0.6 }],
      [[1.1, 2.1].map(x => bloc(0.8, 1.5, 0.05, x, 0.95, 4.18)), '#4f6f5e', { rough: 0.6 }],
      [bloc(0.3, 0.3, 0.02, 1.1, 1.3, 4.14), '#ffd200'],
      [bloc(2.6, 0.3, 2.2, 1.6, -0.05, 5), '#a9a59b', { rough: 0.95 }]
    ]);
    return joindre([eolienne(), plus]);
  }
  // Réunit deux modèles de fondre() en un seul (un seul appel de dessin)
  function joindre(L) {
    const g = new THREE.BufferGeometry(),
      I = [];
    let base = 0;
    for (const q of L) {
      for (const i of q.index.array) I.push(i + base);
      base += q.attributes.position.count;
    }
    for (const n of ['position', 'normal', 'color', 'aux', 'lim']) {
      const k = L[0].attributes[n].itemSize,
        A = new Float32Array(base * k);
      let e = 0;
      for (const q of L) {
        A.set(q.attributes[n].array, e);
        e += q.attributes[n].array.length;
      }
      g.setAttribute(n, new THREE.BufferAttribute(A, k));
    }
    g.setIndex(I);
    return g;
  }
  // Maison du village au bord de la piste : chaînes d'angle, tuiles en rangs, fenêtres à carreaux, gouttières, jardinières
  function maisonProche() {
    const F = 3.7,
      pierre = [],
      pierre2 = [],
      tuile = [],
      tuile2 = [],
      cadre = [],
      vitre = [],
      volet = [],
      lame = [],
      fleur = [],
      feuille = [],
      bac = [],
      zinc = [];
    const fenetre = (x, y, s) => {
      const z = s * F;
      vitre.push(bloc(1, 1.3, 0.04, x, y, z + s * 0.01));
      cadre.push(bloc(1.2, 0.12, 0.12, x, y + 0.7, z + s * 0.05), bloc(1.2, 0.12, 0.22, x, y - 0.7, z + s * 0.09));
      for (const a of [-0.54, 0, 0.54]) cadre.push(bloc(a ? 0.12 : 0.06, 1.3, 0.1, x + a, y, z + s * 0.05));
      for (const b of [-0.2, 0.22]) cadre.push(bloc(1, 0.045, 0.08, x, y + b, z + s * 0.04));
      for (const a of [-0.9, 0.9]) {
        volet.push(bloc(0.56, 1.42, 0.07, x + a, y, z + s * 0.06));
        for (let k = 0; k < 4; k++) lame.push(new THREE.PlaneGeometry(0.44, 0.1).rotateY(s > 0 ? 0 : PI).translate(x + a, y - 0.48 + k * 0.32, z + s * 0.1));
      }
      if (y > 3) {
        bac.push(bloc(1.15, 0.2, 0.28, x, y - 0.86, z + s * 0.26));
        for (let k = 0; k < 4; k++) {
          feuille.push(new THREE.OctahedronGeometry(0.17, 0).translate(x - 0.42 + k * 0.28, y - 0.7, z + s * 0.27));
          fleur.push(new THREE.OctahedronGeometry(0.1, 0).translate(x - 0.44 + k * 0.29, y - 0.58 + (k % 2) * 0.06, z + s * (0.3 + (k % 3) * 0.04)));
        }
      }
    };
    for (const s of [1, -1])
      for (const x of [-3.4, 0, 3.4])
        for (const y of [1.7, 4.4]) if (y > 2 || x) fenetre(x, y, s);
    for (const a of [1, -1])
      for (const b of [1, -1])
        for (let k = 0; k < 8; k++) (k % 3 ? pierre : pierre2).push(bloc(k % 2 ? 0.62 : 0.4, 0.66, k % 2 ? 0.4 : 0.62, a * (5.04 - (k % 2 ? 0.31 : 0.2)), 0.62 + k * 0.7, b * (3.74 - (k % 2 ? 0.2 : 0.31))));
    pierre.push(bloc(10.12, 1.6, 7.52, 0, -0.45, 0));
    // toit : 11 rangs de tuiles qui se recouvrent
    for (const s of [1, -1])
      for (let k = 0; k < 11; k++) {
        const t = (k + 0.5) / 11,
          z = 4.12 * (1 - t),
          y = 5.72 + 3.98 * t;
        (k % 4 === 1 ? tuile2 : tuile).push(new THREE.BoxGeometry(11.2, 0.13, 0.62).rotateX(s * 0.69).translate(0, y + 0.1, s * z));
      }
    for (let k = 0; k < 9; k++) tuile2.push(new THREE.CylinderGeometry(0.17, 0.17, 1.28, 5, 1, true).rotateZ(PI / 2).translate(-5 + k * 1.25, 9.85 + (k % 2) * 0.015, 0));
    for (const s of [1, -1]) {
      zinc.push(new THREE.CylinderGeometry(0.11, 0.11, 11.3, 7).rotateZ(PI / 2).translate(0, 5.58, s * 4.28), barre([5.1, 5.5, s * 4.25], [5.14, 5.0, s * 3.86], 0.06, 6), barre([5.14, 5.0, s * 3.86], [5.14, 0, s * 3.86], 0.06, 6));
    }
    for (const x of [1, -1])
      for (const [y, z] of [
        [4.4, 0],
        [1.7, 1.6]
      ]) {
        vitre.push(bloc(0.06, 1.2, 1, x * 5.01, y, z));
        cadre.push(...[-0.55, 0.55].map(a => bloc(0.14, 1.3, 0.1, x * 5.05, y, z + a)), ...[-0.65, 0, 0.65].map(b => bloc(0.14, b ? 0.12 : 0.05, 1.2, x * 5.05, y + b, z)));
      }
    const pignon = plaque(
      [
        [-3.7, 0],
        [3.7, 0],
        [0, 3.6]
      ],
      9.98
    )
      .rotateY(PI / 2)
      .translate(0, 6, 0);
    return fondre([
      [[bloc(10, 7.6, 7.4, 0, 2.2, 0), pignon], '#ffffff', { tint: 1, rough: 0.92 }],
      [pierre, '#a79c8a', { rough: 0.95 }],
      [pierre2, '#8f8676', { rough: 0.95 }],
      [tuile, '#a5482b', { rough: 0.85 }],
      [tuile2, '#8c3a22', { rough: 0.85 }],
      [vitre, '#22343f', { rough: 0.1, metal: 0.4 }],
      [cadre, '#efe9db', { rough: 0.7 }],
      [volet, '#3f7a63', { rough: 0.7 }],
      [lame, '#2f6250', { rough: 0.7 }],
      [bac, '#7a4a2c', { rough: 0.9 }],
      [feuille, '#3f7a2c', { rough: 1 }],
      [fleur, '#e2324a', { rough: 0.8 }],
      [zinc, '#87919a', { metal: 0.5, rough: 0.45 }],
      [[bloc(1, 2.6, 1, 2.6, 9.2, 1.3), bloc(1.2, 0.18, 1.2, 2.6, 10.6, 1.3)], '#9b6a50', { rough: 0.95 }],
      [[2.35, 2.85].map(x => mat(0.13, 0.11, 0.45, x, 10.65, 1.3, 8)), '#b5623c'],
      [[1, -1].flatMap(s => [bloc(1.5, 2.55, 0.1, 0, 1.25, s * 3.73), bloc(2.2, 0.15, 1.2, 0, 2.75, s * 4.2)]), '#6a3d22', { rough: 0.8 }],
      [[1, -1].flatMap(s => [-0.32, 0.32].flatMap(x => [bloc(0.48, 0.8, 0.05, x, 0.75, s * 3.8), bloc(0.48, 0.95, 0.05, x, 1.75, s * 3.8)])), '#83502f', { rough: 0.7 }],
      [[1, -1].map(s => bloc(2, 0.24, 1, 0, 0.02, s * 4.2)), '#b9b1a1', { rough: 0.95 }]
    ]);
  }
  function campagne(ctx, P, cx, cy) {
    const { r, many, lin } = ctx,
      V = P.village,
      L = [],
      murs = ['#f3e6cc', '#ffffff', '#f0cfa0', '#e8b98a', '#dfe6ea', '#f5dcd0'].map(lin),
      pose = (x, y, o) => {
        const z = P.H(x, y);
        L.push({ x, y, z: z - 0.3, h: r() * 6, s: 1, c: murs[(r() * murs.length) | 0], ...o });
      };
    for (let k = 0; k < 900 && L.length < 46; k++) {
      // maisons en rues courbes autour de l'église
      const rue = 26 + ((r() * 4) | 0) * 19,
        a = r() * TAU,
        R = rue + r() * 4,
        x = V.x + Math.cos(a) * R,
        y = V.y + Math.sin(a) * R;
      if (L.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 210)) continue;
      pose(x, y, { h: a + PI / 2 + (r() - 0.5) * 0.25, s: 0.85 + r() * 0.4 });
    }
    for (let k = 0, n = 0; k < 200 && n < 14; k++) {
      const a = r() * TAU,
        R = P.bord(a) + 90 + r() * 330,
        x = cx + Math.cos(a) * R,
        y = cy + Math.sin(a) * R,
        z = P.H(x, y);
      if (
        z < 6 ||
        z > 60 ||
        P.bois(x, y) > 0.1 ||
        Math.hypot(x - P.lac.x, y - P.lac.y) < P.lac.a * 1.4 ||
        Math.hypot(x - V.x, y - V.y) < V.R + 30
      )
        continue;
      n++;
      pose(x, y, { s: 1.25, z: z - 1, c: lin('#c9462f') });
      pose(x + 17, y + 9, { s: 0.9, z: P.H(x + 17, y + 9) - 1 });
    }
    many(garde('maison', maison), matiere(1), L);
    (ctx.S.maisons = ctx.S.maisons || []).push(...L); // fumées et stalactites de l'hiver
    const e = ctx.add(eglise(P), matiere(), { noRecv: 1 });
    e.position.set(V.x, V.z - 0.2, -V.y);
    e.name = 'village';
    const eo = [];
    for (let k = 0; k < 500 && eo.length < 11; k++) {
      // sur les crêtes des collines
      const a = P.av - 1.5 + r() * 3.4,
        R = P.bord(a) + 330 + r() * 330,
        x = cx + Math.cos(a) * R,
        y = cy + Math.sin(a) * R,
        z = P.H(x, y);
      if (
        z < 62 ||
        z > 190 ||
        eo.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < 95 ** 2) ||
        Math.max(P.H(x + 40, y), P.H(x - 40, y), P.H(x, y + 40), P.H(x, y - 40)) > z + 13
      )
        continue;
      eo.push({ x, y, z: z - 2, h: P.av - PI / 2 + PI + (r() - 0.5) * 0.5, s: 1, c: lin('#ffffff') });
    }
    many(garde('eolienne', eolienne), matiere(1), eo).name = 'eoliennes';
  }

  /* ======================== parc d'attractions ======================== */
  const VIF = ['#e03a1c', '#ffd200', '#1573c9', '#12a37a', '#ff7ab0', '#ff8a1f'];
  const ROUE = { x: 6, y: 34, z: 6, R: 29, n: 24, w: 0.11 };
  function grandeRoue() {
    const { x, y, z, R, n, w } = ROUE,
      blanc = [],
      acier = [],
      lampes = VIF.map(() => []),
      tour = ['z', x, y, w],
      pt = (a, q, k) => [x + Math.cos(a) * q, y + Math.sin(a) * q, z + k];
    for (const k of [-1.7, 1.7]) {
      for (const [q, e] of [
        [R, 0.32],
        [R - 3.2, 0.2],
        [R * 0.42, 0.16]
      ])
        blanc.push(new THREE.TorusGeometry(q, e, 6, 96).translate(x, y, z + k));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          b = ((i + 0.5) / n) * TAU,
          c = ((i + 1) / n) * TAU;
        acier.push(
          barre(pt(a, 1.4, k * 0.8), pt(a, R, k), 0.13),
          barre(pt(a, R, k), pt(b, R - 3.2, k), 0.09),
          barre(pt(b, R - 3.2, k), pt(c, R, k), 0.09),
          barre(pt(a, R * 0.42, k), pt(b, R - 3.2, k), 0.06, 4)
        );
      }
      for (let i = 0; i < n * 5; i++)
        lampes[((i / 5) | 0) % 6].push(new THREE.OctahedronGeometry(0.27).translate(...pt((i / n / 5) * TAU, R + 0.45, k * 1.12)));
      for (let i = 0; i < n * 3; i++)
        lampes[1].push(new THREE.OctahedronGeometry(0.2).translate(...pt(((i % n) / n) * TAU, 6 + 7 * ((i / n) | 0), k * 1.1)));
    }
    for (let i = 0; i < n; i++)
      acier.push(
        barre(pt((i / n) * TAU, R, -1.7), pt((i / n) * TAU, R, 1.7), 0.14),
        barre(pt((i / n) * TAU, R - 3.2, -1.7), pt((i / n) * TAU, R - 3.2, 1.7), 0.1)
      );
    const pieds = [],
      axe = [
        new THREE.CylinderGeometry(1.5, 1.5, 4.6, 24).rotateX(PI / 2).translate(x, y, z),
        new THREE.CylinderGeometry(0.7, 0.7, 9.6, 16).rotateX(PI / 2).translate(x, y, z)
      ];
    for (const k of [-1, 1]) {
      for (const s of [-1, 1]) {
        pieds.push(barre([x + s * 15, -0.5, z + k * 8.5], [x + s * 0.5, y, z + k * 4.2], 0.75, 12));
        for (const t of [0.25, 0.5, 0.75])
          pieds.push(
            barre(
              [x + s * 15 * (1 - t), y * t, z + k * (8.5 - 4.3 * t)],
              [x - s * 15 * (1 - t - 0.12), y * (t + 0.12), z + k * (8.5 - 4.3 * (t + 0.12))],
              0.22
            )
          );
      }
      pieds.push(boule(1.7, 1.7, 0.7, x, y, z + k * 4.6));
    }
    const quai = [bloc(26, 1.4, 14, x, 0.5, z), bloc(9, 0.3, 5, x, 4.6, z + 9)],
      T = lampes.map((L, i) => [L, VIF[i], { em: 1.6, tour }]);
    return [
      [blanc, '#ffffff', { rough: 0.35, tour }],
      [acier, '#d5dde4', { rough: 0.4, metal: 0.3, tour }],
      [axe, '#e03a1c', { rough: 0.35, tour }],
      [pieds, '#1573c9', { rough: 0.4 }],
      [quai[0], '#b9c0c6'],
      [quai[1], '#e03a1c'],
      [[-1, 1].flatMap(s => [bloc(0.3, 4, 0.3, x + s * 4, 2.6, z + 11)]), '#ffffff'],
      [[bloc(26, 0.1, 0.1, x, 2.3, z + 6.9), bloc(26, 0.1, 0.1, x, 1.8, z + 6.9)], '#ffffff'],
      ...T
    ];
  }
  const cabine = () =>
    fondre([
      [
        fuseau(
          lisse(
            [
              [-1.7, 0.3],
              [-1.5, 1.2],
              [-0.6, 1.6],
              [0, 1.62]
            ],
            8
          ),
          18
        )
          .rotateZ(PI / 2)
          .translate(0, -2.2, 0),
        '#ffffff',
        { tint: 1, rough: 0.3 }
      ],
      [new THREE.CylinderGeometry(1.5, 1.58, 1.4, 18, 1, true).translate(0, -1.5, 0), '#1b2b38', { rough: 0.08, metal: 0.5 }],
      [
        [0, 1, 2, 3, 4, 5].map(k => bloc(0.12, 1.45, 0.12, Math.cos((k * TAU) / 6) * 1.58, -1.5, Math.sin((k * TAU) / 6) * 1.58)),
        '#ffffff'
      ],
      [
        [
          new THREE.ConeGeometry(1.95, 0.9, 18).translate(0, -0.4, 0),
          new THREE.CylinderGeometry(1.95, 1.95, 0.15, 18).translate(0, -0.85, 0)
        ],
        '#ffffff',
        { tint: 1, rough: 0.3 }
      ],
      [[barre([0, 0, -1.7], [0, 0, 1.7], 0.12), barre([0, 0, 0], [0, -0.5, 0], 0.14)], '#8d99a3'],
      [boule(0.16, 0.16, 0.16, 0, -3.75, 0, 8, 6), '#ffe9a0', { em: 2 }]
    ]);

  // Montagnes russes : tracé fermé [x, y, z] avec remontée, chute et looping
  const RAILS = [
    [-24, 3, -26],
    [0, 3, -25],
    [16, 6, -25],
    [36, 16.5, -26],
    [54, 25, -30],
    [63, 25, -40],
    [59, 19, -52],
    [42, 6, -58],
    [26, 2.6, -58],
    [10, 3, -57.4],
    [1.5, 7.5, -57],
    [-1, 13, -57.3],
    [2.5, 18.6, -58.2],
    [8.5, 20.6, -59.4],
    [14.5, 18.6, -60.6],
    [17, 13, -61.6],
    [14, 7, -62.4],
    [6, 3.2, -63],
    [-8, 3, -62.6],
    [-24, 11, -60],
    [-38, 4, -57],
    [-52, 10.5, -52],
    [-62, 7, -40],
    [-56, 3.6, -29],
    [-42, 3, -26]
  ];
  function tracerRails() {
    const c = new THREE.CatmullRomCurve3(
      RAILS.map(q => v3(...q)),
      true,
      'centripetal'
    );
    c.arcLengthDivisions = 900;
    const n = 300,
      L = c.getLength(),
      pts = c.getSpacedPoints(n).slice(0, n),
      ds = L / n,
      haut = Math.max(...pts.map(p => p.y));
    const crete = pts.findIndex(p => p.y === haut),
      lent = i => {
        const t = i / n;
        return t < 0.02 || t > 0.97 ? 6 : i < crete + 3 ? 5 : 0;
      },
      vit = pts.map((p, i) => lent(i) || Math.sqrt(30 + 2 * 9.8 * Math.max(0, haut - p.y) * 0.8));
    let H = pts.map((p, i) => {
      const a = pts[(i + n - 2) % n],
        b = pts[(i + 2) % n],
        k = a
          .clone()
          .add(b)
          .addScaledVector(p, -2)
          .multiplyScalar((vit[i] ** 2 * (lent(i) ? 0 : 1)) / (4 * ds * ds));
      return k.add(v3(0, 9.8, 0));
    });
    for (let q = 0; q < 6; q++)
      H = H.map((h, i) =>
        h
          .clone()
          .add(H[(i + 1) % n])
          .add(H[(i + n - 1) % n])
      );
    const F = pts.map((p, i) => {
        const t = pts[(i + 1) % n]
            .clone()
            .sub(pts[(i + n - 1) % n])
            .normalize(),
          s = t.clone().cross(H[i]).normalize();
        return { p, t, s, h: s.clone().cross(t) };
      }),
      temps = [0];
    for (let i = 0; i < n; i++) temps.push(temps[i] + ds / vit[i]);
    return { F, n, temps, ds };
  }
  function montagnesRusses(rails) {
    const { F, n } = rails,
      pt = (f, a, b) => f.p.clone().addScaledVector(f.s, a).addScaledVector(f.h, b),
      rail = [-0.7, 0.7].map(a =>
        tuyau(
          F.map(f => pt(f, a, 0)),
          0.13,
          5,
          true
        )
      ),
      dos = tuyau(
        F.map(f => pt(f, 0, -0.75)),
        0.32,
        7,
        true
      ),
      trav = [],
      pil = [];
    for (let i = 0; i < n; i++) {
      const f = F[i],
        A = pt(f, 0, -0.75).toArray();
      trav.push(barre(pt(f, -0.7, 0).toArray(), A, 0.07, 4), barre(pt(f, 0.7, 0).toArray(), A, 0.07, 4));
      if (i % 7 === 0 && f.h.y > 0.35 && f.p.y > 1.5) {
        const g = [f.p.x + (f.p.y > 9 ? 2.6 : 0), -0.5, f.p.z + (f.p.y > 9 ? 2 : 0)];
        pil.push(barre(g, A, 0.24, 7));
        if (f.p.y > 9) pil.push(barre([f.p.x - 2.6, -0.5, f.p.z - 2], A, 0.24, 7));
      }
    }
    return [
      [rail, '#ff5a1f', { rough: 0.35 }],
      [dos, '#e03a1c', { rough: 0.35 }],
      [trav, '#ffb52e'],
      [pil, '#f4f6f7', { rough: 0.45 }],
      [[bloc(20, 0.5, 7, -16, 1.4, -26), bloc(21, 0.4, 9, -16, 7.6, -26)], '#1573c9'],
      [[-25, -16, -7].flatMap(x => [bloc(0.35, 6, 0.35, x, 4.5, -30), bloc(0.35, 6, 0.35, x, 4.5, -22)]), '#ffffff']
    ];
  }
  const wagon = () =>
    fondre([
      [
        fuseau(
          lisse(
            [
              [-1.3, 0.5],
              [-1.1, 0.75],
              [0.7, 0.72],
              [1.4, 0.25]
            ],
            10
          ),
          14,
          0.7,
          1.05
        ).translate(0, 0.75, 0),
        '#ffffff',
        { tint: 1, rough: 0.25 }
      ],
      [bloc(2.1, 0.2, 1.1, 0, 0.25, 0), '#22262b'],
      [[-0.6, 0.35].map(x => bloc(0.2, 0.9, 1.2, x - 0.25, 1.45, 0)), '#22262b'],
      [[-0.6, 0.35].flatMap(x => [-0.32, 0.32].map(z => boule(0.2, 0.24, 0.2, x, 1.85, z, 8, 6))), '#e8b48c'],
      [[-0.6, 0.35].flatMap(x => [-0.32, 0.32].map(z => boule(0.26, 0.34, 0.24, x, 1.45, z, 8, 6))), '#ffd200']
    ]);
  function manege(x, z) {
    // carrousel : tout tourne sauf le socle
    const tour = ['y', x, z, 0.5],
      rayures = [],
      chevaux = [[], [], []],
      mats = [],
      N = 20;
    for (let k = 0; k < N; k++)
      rayures.push(
        [
          new THREE.CylinderGeometry(0.3, 8.6, 3.4, 1, 1, true, (k / N) * TAU, TAU / N).translate(x, 8.6, z),
          k % 2 ? '#ffffff' : '#e03a1c',
          { tour }
        ],
        [
          new THREE.CylinderGeometry(8.6, 8.6, 1, 1, 1, true, (k / N) * TAU, TAU / N).translate(x, 6.4, z),
          k % 2 ? '#ffd200' : '#1573c9',
          { tour }
        ]
      );
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU,
        R = k % 2 ? 6.6 : 4.8,
        X = x + Math.cos(a) * R,
        Z = z + Math.sin(a) * R,
        y = 2.2 + Math.sin(k * 2.1) * 0.5,
        t = g => g.rotateY(-a - PI / 2).translate(X, y, Z);
      mats.push(barre([X, 0.8, Z], [X, 6.4, Z], 0.07));
      chevaux[k % 3].push(
        t(boule(0.95, 0.42, 0.34, 0, 0, 0, 10, 7)),
        t(barre([0.7, 0.1, 0], [1.15, 0.9, 0], 0.2)),
        t(boule(0.42, 0.2, 0.17, 1.35, 0.95, 0, 8, 6)),
        ...[
          [0.6, 0.2],
          [0.6, -0.2],
          [-0.6, 0.2],
          [-0.6, -0.2]
        ].map(([u, w]) => t(barre([u, -0.2, w], [u * 1.35, -1.05, w], 0.09)))
      );
    }
    return [
      [mat(9.2, 9.2, 0.8, x, -0.1, z, 32), '#c9ccd0'],
      [mat(1.6, 1.6, 6, x, 0.6, z, 16), '#ffd9a0', { tour }],
      ...rayures,
      [mats, '#e0b040', { metal: 0.7, rough: 0.3, tour }],
      [chevaux[0], '#ffffff', { tour }],
      [chevaux[1], '#8a5a34', { tour }],
      [chevaux[2], '#ff7ab0', { tour }],
      [boule(0.6, 0.8, 0.6, x, 10.6, z), '#ffd200', { em: 0.4 }],
      [
        Array.from({ length: 28 }, (_, k) =>
          new THREE.OctahedronGeometry(0.17).translate(x + Math.cos((k / 28) * TAU) * 8.75, 6.9, z + Math.sin((k / 28) * TAU) * 8.75)
        ),
        '#fff0b0',
        { em: 2.2, tour }
      ]
    ];
  }
  function chaises(x, z) {
    // chaises volantes
    const tour = ['y', x, z, 0.8],
      cable = [],
      siege = [],
      gens = [];
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU,
        c = Math.cos(a),
        s = Math.sin(a),
        R = k % 2 ? 7.4 : 5.8,
        B = R + 3.4;
      cable.push(barre([x + c * R, 12.6, z + s * R], [x + c * B, 5.6, z + s * B], 0.04, 3));
      siege.push(bloc(0.7, 0.15, 0.7, x + c * B, 5.4, z + s * B), bloc(0.7, 0.7, 0.12, x + c * B, 5.8, z + s * B));
      gens.push(boule(0.24, 0.5, 0.24, x + c * B, 6, z + s * B, 7, 5));
    }
    const n = 18,
      dome = [];
    for (let k = 0; k < n; k++)
      dome.push(
        [
          new THREE.CylinderGeometry(2, 8.4, 2, 1, 1, true, (k / n) * TAU, TAU / n).translate(x, 14.4, z),
          k % 2 ? '#ffd200' : '#ff7ab0',
          { tour }
        ],
        [
          new THREE.CylinderGeometry(8.4, 8.4, 0.9, 1, 1, true, (k / n) * TAU, TAU / n).translate(x, 13, z),
          k % 2 ? '#ffffff' : '#1573c9',
          { tour }
        ]
      );
    return [
      [mat(5, 4.6, 0.9, x, -0.1, z, 24), '#c9ccd0'],
      [mat(1.3, 0.9, 14, x, 0.5, z, 16), '#12a37a'],
      ...dome,
      [cable, '#6d7780', { tour }],
      [siege, '#e03a1c', { tour }],
      [gens, '#ffb52e', { tour }],
      [mat(1.9, 0.1, 1.6, x, 15.3, z, 12), '#e03a1c']
    ];
  }
  function chute(x, z) {
    // tour de chute
    const m = [],
      t = [];
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1]
    ])
      m.push(bloc(0.45, 48, 0.45, x + a * 1.5, 23.5, z + b * 1.5));
    for (let k = 0; k < 15; k++) {
      const y = k * 3.2;
      for (const s of [1, -1])
        t.push(
          barre([x - 1.5, y, z + s * 1.5], [x + 1.5, y + 3.2, z + s * 1.5], 0.1, 4),
          barre([x + s * 1.5, y, z + 1.5], [x + s * 1.5, y + 3.2, z - 1.5], 0.1, 4)
        );
    }
    const nac = new THREE.TorusGeometry(3.1, 0.55, 8, 20).rotateX(PI / 2).translate(x, 33, z);
    return [
      [m, '#e03a1c'],
      [t, '#f4f6f7'],
      [nac, '#ffd200'],
      [
        Array.from({ length: 12 }, (_, k) =>
          bloc(0.9, 1.7, 0.9, x + Math.cos((k / 12) * TAU) * 3.5, 33.6, z + Math.sin((k / 12) * TAU) * 3.5)
        ),
        '#1573c9'
      ],
      [mat(3, 2.4, 1.6, x, 47, z, 16), '#ffd200'],
      [mat(0.12, 0.05, 7, x, 48.5, z, 6), '#ffffff'],
      [boule(0.45, 0.45, 0.45, x, 55.6, z, 8, 6), '#ff2010', { em: 4 }]
    ];
  }
  function chapiteau(x, z, R, h, c) {
    const L = [],
      n = 16;
    for (let k = 0; k < n; k++)
      L.push([
        [
          new THREE.CylinderGeometry(0.25, R * 0.55, h * 0.5, 1, 2, true, (k / n) * TAU, TAU / n).translate(x, h * 0.98, z),
          new THREE.CylinderGeometry(R * 0.55, R * 1.06, h * 0.3, 1, 1, true, (k / n) * TAU, TAU / n).translate(x, h * 0.58, z),
          new THREE.CylinderGeometry(R, R, h * 0.45, 1, 1, true, (k / n) * TAU, TAU / n).translate(x, h * 0.22, z)
        ],
        k % 2 ? '#ffffff' : c
      ]);
    L.push(
      [mat(0.08, 0.08, 3, x, h * 1.2, z, 5), '#ffffff'],
      [
        plaque(
          [
            [0, 0],
            [2.4, -0.5],
            [0, -1.1]
          ],
          0.05
        ).translate(x, h * 1.2 + 3, z),
        c
      ]
    );
    return L;
  }
  function kiosque(x, z, c, c2) {
    const L = [
      [bloc(4.4, 1.2, 3, x, 0.5, z), c],
      [bloc(4.4, 1.9, 0.2, x, 2, z - 1.4), '#f4f6f7'],
      [[-2.1, 2.1].map(u => bloc(0.15, 2.2, 0.15, x + u, 2, z + 1.4)), '#ffffff'],
      [bloc(4.7, 0.12, 3.3, x, 1.14, z), '#e8d9b8'],
      [bloc(3.4, 0.8, 0.12, x, 3.9, z + 1.75), c2, { em: 0.5 }]
    ];
    for (let k = 0; k < 8; k++)
      L.push([new THREE.BoxGeometry(0.6, 0.1, 4.4).rotateX(0.22).translate(x - 2.1 + k * 0.6, 3.3, z + 0.2), k % 2 ? '#ffffff' : c]);
    return L;
  }
  function parc(ctx, P) {
    // origine : centre du parc ; +z regarde le circuit
    const { x, y, R, h } = P,
      rails = garde('rails', tracerRails),
      vert = [],
      tronc = [],
      r = ctx.r;
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * TAU + 0.1,
        d = R - 4,
        X = Math.cos(a) * d,
        Z = Math.sin(a) * d;
      if (Z > R * 0.9) continue;
      const s = 2.2 + r() * 1.1;
      vert.push(boule(s, s * 1.1, s, X, 3 + s * 0.8, Z, 9, 7), boule(s * 0.7, s * 0.7, s * 0.7, X + s * 0.6, 2.6 + s * 0.5, Z + 0.5, 8, 6));
      tronc.push(mat(0.35, 0.22, 4, X, -0.3, Z, 6));
    }
    const arche = [[-7, 7].map(u => bloc(2, 10, 2, u, 4.5, R - 5)), '#1573c9'],
      fronton = [
        plaque(
          [
            [-9, 8.6],
            [9, 8.6],
            [9, 11.2],
            [4, 12.4],
            [0, 13.6],
            [-4, 12.4],
            [-9, 11.2]
          ],
          1.4
        ).translate(0, 0, R - 5),
        '#e03a1c'
      ];
    const parts = () => [
      [new THREE.CylinderGeometry(R, R, 0.1, 64).translate(0, -0.02, 0), '#c8b894', { rough: 0.95 }],
      [new THREE.RingGeometry(R - 0.2, R + 0.5, 64).rotateX(-PI / 2).translate(0, 0.06, 0), '#f4f6f7'],
      ...grandeRoue(),
      ...montagnesRusses(rails),
      ...manege(-33, 32),
      ...chaises(36, 30),
      ...chute(-46, 2),
      ...chapiteau(-24, 0, 11, 13, '#1573c9'),
      ...chapiteau(44, 3, 9, 10, '#12a37a'),
      ...[-20, -12, 12, 20].flatMap((u, k) => kiosque(u, 47, VIF[k], VIF[(k + 2) % 6])),
      arche,
      fronton,
      [Array.from({ length: 19 }, (_, k) => boule(0.28, 0.28, 0.28, -8.1 + k * 0.9, 9.2, R - 4.1, 7, 5)), '#ffe9a0', { em: 2.4 }],
      [[-7, 7].map(u => boule(1.2, 1.2, 1.2, u, 10.6 + (Math.abs(u) > 0 ? 1.4 : 0), R - 5)), '#ffd200'],
      [vert, '#4d8a2c'],
      [tronc, '#6b4d33']
    ];
    const G = new THREE.Group();
    G.position.set(x, 0, -y);
    G.rotation.y = h;
    G.name = 'parc';
    ctx.grp.add(G);
    const m = new THREE.Mesh(
      garde('parc', () => fondre(parts())),
      matiere()
    );
    m.receiveShadow = false;
    G.add(m);
    const inst = (g, n) => {
        const q = new THREE.InstancedMesh(g, matiere(1), n);
        q.frustumCulled = false;
        for (let i = 0; i < n; i++) q.setColorAt(i, ctx.lin(VIF[i % 6]));
        G.add(q);
        return q;
      },
      cab = inst(garde('cabine', cabine), ROUE.n),
      tr = inst(garde('wagon', wagon), 12),
      M = new THREE.Matrix4(),
      O = new THREE.Vector3(),
      { F, n, temps } = rails,
      Ttot = temps[n];
    for (let i = 0; i < 12; i++) tr.setColorAt(i, ctx.lin(i < 6 ? '#1573c9' : '#12a37a'));
    ctx.tick(t => {
      for (let i = 0; i < ROUE.n; i++) {
        const a = (i / ROUE.n) * TAU + t * ROUE.w;
        cab.setMatrixAt(
          i,
          M.makeRotationX(0)
            .makeRotationZ(Math.sin(t * 0.9 + i) * 0.05)
            .setPosition(ROUE.x + Math.cos(a) * ROUE.R, ROUE.y + Math.sin(a) * ROUE.R, ROUE.z)
        );
      }
      cab.instanceMatrix.needsUpdate = true;
      for (let k = 0; k < 2; k++) {
        // tête du train placée par le temps, wagons à distance fixe derrière
        const q = (t + (k * Ttot) / 2) % Ttot;
        let a = 0,
          b = n;
        while (b - a > 1) {
          const c = (a + b) >> 1;
          if (temps[c] > q) b = c;
          else a = c;
        }
        const tete = a + (q - temps[a]) / (temps[a + 1] - temps[a]);
        for (let i = 0; i < 6; i++) {
          const u = (tete - (i * 2.9) / rails.ds + n * 2) % n,
            j = Math.floor(u),
            A = F[j],
            B = F[(j + 1) % n];
          M.makeBasis(A.t, A.h, A.s).setPosition(O.lerpVectors(A.p, B.p, u - j));
          tr.setMatrixAt(k * 6 + i, M);
        }
      }
      tr.instanceMatrix.needsUpdate = true;
    });
  }
  // Cherche hors piste le meilleur endroit : celui que le plus de pilotes ont devant eux
  function choisirParc(ctx) {
    const { T, clear, libre, at } = ctx,
      [x0, y0, x1, y1] = T.box,
      R = 72;
    let best = null;
    for (const marge of [16, 4]) {
      for (let x = x0 - 170; x <= x1 + 170; x += 22)
        for (let y = y0 - 170; y <= y1 + 170; y += 22) {
          if (!clear(x, y, R + marge) || !libre(x, y, R)) continue;
          let n = 0;
          for (let s = 0; s < T.N; s += 12) {
            const a = at(s),
              dx = x - a.x,
              dy = y - a.y,
              d = Math.hypot(dx, dy),
              c = (dx * Math.cos(a.h) + dy * Math.sin(a.h)) / d;
            if (c > 0.86 && d < 520) n += ((c - 0.8) * (s < 130 || s > T.N - 60 ? 4 : 1) * (d < 130 ? 0.5 : 1) * 200) / (140 + d);
          }
          if (!best || n > best.n) best = { x, y, n, R };
        }
      if (best) break;
    }
    if (!best) return { x: x1 + 260, y: (y0 + y1) / 2, R, h: 0 };
    let q = at(0),
      dm = 1e9;
    for (let s = 0; s < T.N; s += 6) {
      const a = at(s),
        d = Math.hypot(a.x - best.x, a.y - best.y);
      if (d < dm) {
        dm = d;
        q = a;
      }
    }
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      dx = mixer(q.x, cx, 0.5) - best.x,
      dy = mixer(q.y, cy, 0.5) - best.y;
    best.h = Math.atan2(dx, -dy);
    return best;
  }

  /* ======================== engins volants ======================== */
  // Lettres : bandes [x0, y0, x1, y1, x2, y2, x3, y3] dans une case de 1 x 1,4
  const LET = (() => {
    const e = 0.27,
      h = (y, a = 0, b = 1) => [a, y, b, y, b, y + e, a, y + e],
      v = (x, a = 0, b = 1.4) => [x, a, x + e, a, x + e, b, x, b],
      g = 0,
      d = 1 - e,
      m = 0.57,
      t = 1.4 - e;
    return {
      G: [v(g), h(0), h(t), v(d, 0, 0.8), h(m, 0.5)],
      H: [v(g), v(d), h(m)],
      O: [v(g), v(d), h(0), h(t)],
      S: [h(0), h(m), h(t), v(g, m, 1.4), v(d, 0, m + e)],
      T: [h(t), v(0.5 - e / 2)],
      L: [v(g), h(0)],
      I: [v(0.5 - e / 2)],
      N: [v(g), v(d), [0, 1.4, 0.7, 0, 1, 0, 0.3, 1.4]],
      E: [v(g), h(0), h(m, 0, 0.85), h(t)]
    };
  })();
  const COQUE = lisse(
      [
        [-31, 0],
        [-30.4, 1.2],
        [-26, 4],
        [-18, 7],
        [-6, 9.2],
        [6, 9.8],
        [17, 9],
        [25, 6.4],
        [30, 2.6],
        [31.2, 0]
      ],
      44
    ),
    rayon = x => {
      for (let i = 1; i < COQUE.length; i++)
        if (COQUE[i][0] >= x) {
          const [a, r] = COQUE[i - 1],
            [b, s] = COQUE[i];
          return mixer(r, s, (x - a) / (b - a || 1));
        }
      return 0;
    };
  function lettrage(cote) {
    // mot posé sur la courbure de la coque
    const P = [],
      I = [],
      mot = 'GHOSTLINE',
      H = 5.1,
      pas = (1.28 * H) / 1.4,
      L = mot.length * pas - (0.28 * H) / 1.4,
      n = 5;
    [...mot].forEach((c, i) =>
      LET[c].forEach(q => {
        const b = P.length / 3;
        for (let a = 0; a <= n; a++)
          for (let k = 0; k <= n; k++) {
            const u = a / n,
              w = k / n,
              X = ((mixer(mixer(q[0], q[2], u), mixer(q[6], q[4], u), w) / 1.4) * H + i * pas - L / 2) * cote + 1.5,
              Y = (mixer(mixer(q[1], q[3], u), mixer(q[7], q[5], u), w) / 1.4) * H - H / 2 + 0.6,
              R = rayon(X) + 0.28,
              an = Y / 9.6;
            P.push(X, Math.sin(an) * R, Math.cos(an) * R * cote);
          }
        for (let a = 0; a < n; a++)
          for (let k = 0; k < n; k++) {
            const s = b + a * (n + 1) + k;
            I.push(s, s + n + 1, s + 1, s + 1, s + n + 1, s + n + 2);
          }
      })
    );
    const N = [];
    for (let i = 0; i < P.length; i += 3) {
      const l = Math.hypot(P[i + 1], P[i + 2]);
      N.push(0, P[i + 1] / l, P[i + 2] / l);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setIndex(I);
    return g;
  }
  function dirigeable() {
    const coque = fuseau(COQUE, 72, 1, 1, a => 1 - 0.012 * Math.abs(Math.sin(a * 12))),
      teinte = (x, y, z) => {
        const a = Math.atan2(y, Math.abs(z));
        return [x > 26.5 || x < -27 ? '#ff5a1f' : a < -0.62 ? '#ff5a1f' : a < -0.5 ? '#ffd200' : a > 0.95 ? '#1573c9' : '#f7f9fa'];
      };
    const nac = [],
      vit = [],
      mot = [],
      sup = [],
      hel = [],
      feux = [],
      lam = [];
    const pn = lisse(
        [
          [-7.5, 0.5],
          [-6, 1.5],
          [4, 1.7],
          [7.5, 1.1],
          [8.6, 0.2]
        ],
        64
      ),
      hublot = (x0, x1, a0, a1) =>
        fuseau(
          pn.filter(q => q[0] >= x0 && q[0] <= x1).map(([x, q]) => [x, q * 1.02]),
          40,
          0.92,
          1.05,
          null,
          [a0, a1]
        ).translate(1, -10.4, 0);
    nac.push(fuseau(pn, 40, 0.92, 1.05).translate(1, -10.4, 0), bloc(12, 1.6, 2.2, 0.5, -9.3, 0));
    for (let k = 0; k < 7; k++)
      vit.push(hublot(-5.6 + k * 1.45, -4.6 + k * 1.45, 0.05, 0.55), hublot(-5.6 + k * 1.45, -4.6 + k * 1.45, PI - 0.55, PI - 0.05));
    vit.push(hublot(5, 8.3, -0.1, PI + 0.1));
    for (const s of [1, -1])
      for (const x of [-10, 9]) {
        const z = s * 8.2,
          y = -7.2;
        mot.push(
          fuseau(
            lisse(
              [
                [-2.2, 0.2],
                [-1.5, 0.8],
                [1, 0.9],
                [2, 0.55]
              ],
              10
            ),
            14
          ).translate(x, y, z)
        );
        sup.push(
          barre([x, y, z], [x, y + 2.8, z * 0.72], 0.22),
          barre([x - 1, y, z], [x - 2.4, y + 2.8, z * 0.7], 0.15),
          new THREE.TorusGeometry(2, 0.14, 6, 24).rotateY(PI / 2).translate(x + 2.2, y, z)
        );
        const L = [];
        for (let k = 0; k < 3; k++)
          L.push(
            new THREE.BoxGeometry(0.1, 1.9, 0.34)
              .rotateY(0.5)
              .translate(0, 0.95, 0)
              .rotateX((k * TAU) / 3)
              .translate(x + 2.3, y, z)
          );
        hel.push([L, '#22262b', { tour: ['x', y, z, 13] }], [boule(0.5, 0.3, 0.3, x + 2.4, y, z, 10, 7), '#ffd200']);
      }
    const ail = [],
      gouv = [];
    for (let k = 0; k < 4; k++) {
      const t = g => g.rotateX((k * PI) / 2 + PI / 4);
      ail.push(
        t(
          plaque(
            [
              [-19, 6],
              [-28, 3],
              [-31, 5],
              [-31, 12.6],
              [-27, 13],
              [-23, 11]
            ],
            0.5
          )
        )
      );
      gouv.push(
        t(
          plaque(
            [
              [-31.2, 5],
              [-34, 5.6],
              [-34, 12],
              [-31.2, 12.6]
            ],
            0.36
          )
        )
      );
      lam.push(t(boule(0.35, 0.35, 0.35, -29, 13.1, 0, 8, 6)));
    }
    for (let k = 0; k < 14; k++) feux.push(boule(0.17, 0.17, 0.17, -22 + k * 3.4, -rayon(-22 + k * 3.4) - 0.1, 0, 7, 5));
    const cab = [
      [9, 2.2],
      [9, -2.2],
      [-6, 2.2],
      [-6, -2.2]
    ].map(([x, z]) => barre([x * 0.7 + 1, -9.8, z * 0.5], [x * 1.3, -8.4, z * 1.5], 0.06, 4));
    return fondre([
      [coque, teinte, { rough: 0.38 }],
      [lettrage(1), '#e03a1c', { rough: 0.5 }],
      [lettrage(-1), '#e03a1c', { rough: 0.5 }],
      [nac, '#f4f6f7', { rough: 0.3 }],
      [vit, '#142430', { rough: 0.06, metal: 0.6 }],
      [mot, '#e9ecef', { rough: 0.3, metal: 0.4 }],
      [sup, '#7f8a94', { metal: 0.5, rough: 0.4 }],
      ...hel,
      [ail, '#1573c9', { rough: 0.4 }],
      [gouv, '#ffd200', { rough: 0.4 }],
      [lam, '#ff2010', { em: 5 }],
      [feux, '#fff0c0', { em: 3 }],
      [cab, '#59636c'],
      [boule(0.5, 0.5, 0.5, 31.4, 0, 0, 10, 8), '#ffffff', { metal: 0.6, rough: 0.3 }]
    ]);
  }
  function montgolfiere(motif) {
    // enveloppe à fuseaux gonflés, jupe, brûleur, nacelle en osier et câbles
    const n = 24,
      prof = lisse(
        [
          [-1, 2],
          [1.5, 3.3],
          [6, 6.6],
          [11, 8.7],
          [15, 9],
          [19, 7.6],
          [21.6, 4.4],
          [22.6, 0]
        ],
        20
      ),
      env = fuseau(prof, n * 2, 1, 1, a => 1 + 0.035 * Math.abs(Math.sin((a * n) / 2))).rotateZ(PI / 2),
      an = (x, z) => (Math.atan2(z, x) / TAU + 1) * n;
    const M = [
      (x, y, z) => (Math.floor(an(x, z)) % 2 ? ['#ffffff', 1] : ['#fff6e8']),
      (x, y, z) => {
        const k = Math.floor(an(x, z) + y * 0.55) % 6;
        return k < 3 ? ['#ffffff', 1] : k < 4 ? ['#ffd200'] : ['#ffffff'];
      },
      (x, y, z) => {
        const k = Math.floor(y / 2.6);
        return k === 4 ? (Math.floor(an(x, z)) % 2 ? ['#22262b'] : ['#ffffff']) : k % 3 === 1 ? ['#ffffff'] : ['#ffffff', 1];
      }
    ][motif];
    const cab = [],
      os = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      cab.push(
        barre(
          [c * 2, -1, s * 2],
          [Math.sign(c) * Math.min(1, Math.abs(c) * 1.5), -5.4, Math.sign(s) * Math.min(1, Math.abs(s) * 1.5)],
          0.035,
          3
        )
      );
    }
    for (let k = 0; k < 5; k++) os.push(bloc(2.2 + (k % 2) * 0.08, 0.27, 2.2 + (k % 2) * 0.08, 0, -6.6 + k * 0.27, 0));
    const gens = [
      [-0.4, 0.3, '#1573c9'],
      [0.45, -0.2, '#e03a1c'],
      [0.1, 0.6, '#ffd200']
    ].flatMap(([x, z, c]) => [
      [mat(0.24, 0.2, 0.8, x, -5.5, z, 8), c],
      [boule(0.17, 0.2, 0.17, x, -4.5, z, 8, 6), '#e8b48c']
    ]);
    return fondre([
      [env, M, { rough: 0.55, em: 0.06 }],
      [mat(1.5, 2.02, 1.1, 0, -2, 0, 20), '#ffffff', { tint: 1 }],
      [os, '#a97338', { rough: 0.9 }],
      [bloc(2.4, 0.16, 2.4, 0, -5.4, 0), '#5a3a1e'],
      [cab, '#4a4a4a'],
      [[mat(0.25, 0.2, 0.5, -0.3, -3.7, 0, 8), mat(0.25, 0.2, 0.5, 0.3, -3.7, 0, 8)], '#b8c0c8', { metal: 0.8, rough: 0.3 }],
      [mat(0.22, 0.02, 1.6, 0, -3.2, 0, 8), '#ffb040', { em: 3 }],
      ...gens
    ]);
  }
  function helicoptere() {
    const profil = lisse(
        [
          [-2.6, 0.5],
          [-1.6, 1.15],
          [0, 1.42],
          [1.6, 1.32],
          [2.8, 0.85],
          [3.4, 0.15]
        ],
        40
      ),
      cel = fuseau(profil, 44, 0.98, 0.82),
      couleur = (x, y, z) => {
        const a = Math.atan2(y, Math.abs(z));
        return [a < -0.42 ? '#1573c9' : a < -0.26 ? '#ffd200' : x < -1.6 ? '#e03a1c' : '#f7f9fa'];
      },
      y0 = 2.1,
      pal = [],
      q2 = [],
      patin = [],
      X = -7.7;
    for (let k = 0; k < 4; k++)
      pal.push(
        new THREE.BoxGeometry(5.6, 0.06, 0.36)
          .translate(3, 0, 0)
          .rotateY((k * PI) / 2)
          .translate(0, y0, 0)
      );
    for (let k = 0; k < 3; k++)
      q2.push(
        bloc(0.16, 1.1, 0.05, 0, 0.55, 0)
          .rotateZ((k * TAU) / 3)
          .translate(X, 0.95, 0.42)
      );
    for (const s of [1, -1])
      patin.push(
        tuyau(
          [v3(-2.2, -2.2, s * 1.35), v3(-1, -2.2, s * 1.35), v3(1.6, -2.2, s * 1.35), v3(2.5, -2.1, s * 1.35), v3(2.9, -1.75, s * 1.35)],
          0.09
        ),
        barre([-1.1, -1, s * 0.7], [-1.3, -2.2, s * 1.35], 0.07),
        barre([1.1, -1, s * 0.7], [1.2, -2.2, s * 1.35], 0.07)
      );
    // vitrages : morceaux de la même coque, à peine plus grands
    const coque = (x0, x1, a0, a1) =>
      fuseau(
        profil.filter(q => q[0] >= x0 && q[0] <= x1).map(([x, q]) => [x + 0.012, q * 1.016]),
        44,
        0.98,
        0.82,
        null,
        [a0, a1]
      );
    const vitres = [
      coque(0.95, 3.4, -0.1, PI + 0.1),
      coque(-0.35, 0.75, 0.12, 0.85),
      coque(-0.35, 0.75, PI - 0.85, PI - 0.12),
      coque(-1.45, -0.5, 0.12, 0.8),
      coque(-1.45, -0.5, PI - 0.8, PI - 0.12)
    ];
    return fondre([
      [cel, couleur, { rough: 0.28 }],
      [vitres, '#16303f', { rough: 0.05, metal: 0.5 }],
      [
        fuseau(
          [
            [-8, 0.16],
            [-2, 0.52]
          ],
          12
        ).translate(0, 0.45, 0),
        '#f7f9fa',
        { rough: 0.3 }
      ],
      [
        fuseau(
          lisse(
            [
              [-1.9, 0.1],
              [-1.2, 0.5],
              [0.6, 0.48],
              [1.2, 0.1]
            ],
            10
          ),
          14
        ).translate(0, 1.45, 0),
        '#e03a1c',
        { rough: 0.3 }
      ],
      [mat(0.13, 0.13, 0.5, 0, 1.75, 0, 8), '#59636c'],
      [mat(0.34, 0.3, 0.22, 0, y0 - 0.1, 0, 12), '#30363c', { tour: ['y', 0, 0, 21] }],
      [pal, '#262b30', { tour: ['y', 0, 0, 21] }],
      [
        [
          plaque(
            [
              [-7.2, 0.5],
              [-7.9, 0.5],
              [-8.7, 2.3],
              [-8, 2.3]
            ],
            0.14
          ),
          plaque(
            [
              [-7.3, 0.4],
              [-7.8, 0.4],
              [-8.3, -0.7],
              [-7.9, -0.7]
            ],
            0.12
          ),
          bloc(0.7, 0.06, 2.4, -6.4, 0.5, 0)
        ],
        '#e03a1c'
      ],
      [q2, '#262b30', { tour: ['z', X, 0.95, 27] }],
      [patin, '#4a535b', { metal: 0.5 }],
      [[mat(0.2, 0.2, 0.35, 2.2, -1.35, 0, 10), boule(0.42, 0.42, 0.42, 2.3, -1.6, 0)], '#20252a', { rough: 0.25 }],
      [new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14).rotateZ(PI / 2).translate(2.72, -1.62, 0), '#6fb6ff', { rough: 0.05, metal: 0.7 }],
      [boule(0.12, 0.12, 0.12, 0, -1.5, 0, 8, 6), '#ff2010', { em: 5 }],
      [boule(0.1, 0.1, 0.1, -8.4, 2.4, 0, 8, 6), '#ffffff', { em: 5 }]
    ]);
  }
  const avion = () =>
    fondre([
      [
        fuseau(
          lisse(
            [
              [-5, 0.42],
              [-3, 0.62],
              [0, 0.72],
              [2.4, 0.6],
              [4.6, 0.3],
              [6, 0.02]
            ],
            20
          ),
          16
        ),
        (x, y) => [x > 4.2 ? '#e03a1c' : y < -0.2 ? '#1573c9' : '#f7f9fa'],
        { rough: 0.25 }
      ],
      [boule(1.3, 0.5, 0.4, 1.7, 0.55, 0), '#0d1a24', { rough: 0.05, metal: 0.6 }],
      [
        plaque(
          [
            [1.6, 0],
            [-1.6, 4.6],
            [-2.6, 4.6],
            [-2, 0],
            [-2.6, -4.6],
            [-1.6, -4.6]
          ],
          0.14
        )
          .rotateX(PI / 2)
          .translate(0, -0.15, 0),
        '#1573c9',
        { rough: 0.3 }
      ],
      [
        plaque(
          [
            [-3.6, 0],
            [-4.9, 2],
            [-5.5, 2],
            [-5.1, 0],
            [-5.5, -2],
            [-4.9, -2]
          ],
          0.1
        )
          .rotateX(PI / 2)
          .translate(0, 0.1, 0),
        '#ffd200'
      ],
      [
        [1, -1].map(s =>
          plaque(
            [
              [-3, 0],
              [-5.2, 0],
              [-5.9, 2],
              [-5, 2]
            ],
            0.1
          )
            .rotateX(s * 0.3)
            .translate(0, 0.4, s * 0.3)
        ),
        '#e03a1c'
      ],
      [
        [1, -1].map(s =>
          fuseau(
            [
              [-1.6, 0.3],
              [1, 0.4],
              [1.4, 0.28]
            ],
            10
          ).translate(0.1, -0.1, s * 0.72)
        ),
        '#e9ecef'
      ],
      [
        fuseau(
          [
            [-5.4, 0.3],
            [-5, 0.42]
          ],
          12
        ),
        '#30363c',
        { metal: 0.7 }
      ],
      [boule(0.2, 0.2, 0.2, -5.4, 0, 0, 8, 6), '#ffb060', { em: 4 }]
    ]);
  const oiseau = () => {
    // avant = +z ici, pour battre des ailes autour de z
    const aile = s =>
        plaque(
          [
            [0, 0.16],
            [s * 0.5, 0.2],
            [s * 1.05, 0.02],
            [s * 0.55, -0.12],
            [0, -0.16]
          ],
          0.025
        ).rotateX(PI / 2),
      bat = s => ({ bat: [0, 0.02, s * 0.55, 7], rough: 0.8 });
    return fondre([
      [
        fuseau(
          lisse(
            [
              [-0.55, 0.02],
              [-0.25, 0.1],
              [0.15, 0.13],
              [0.38, 0.08],
              [0.55, 0.01]
            ],
            8
          ),
          8
        ).rotateY(-PI / 2),
        '#f4f6f7'
      ],
      [
        plaque(
          [
            [-0.16, -0.75],
            [0.16, -0.75],
            [0.06, -0.35],
            [-0.06, -0.35]
          ],
          0.02
        ).rotateX(PI / 2),
        '#e4e8ea'
      ],
      [[aile(1)], '#e9edf0', bat(1)],
      [[aile(-1)], '#e9edf0', bat(-1)],
      [boule(0.09, 0.09, 0.1, 0, 0.05, 0.45, 7, 5), '#ffffff'],
      [new THREE.ConeGeometry(0.035, 0.14, 5).rotateX(PI / 2).translate(0, 0.04, 0.6), '#ffb52e']
    ]);
  };
  let matFumee = null; // traînées : tubes calculés le long de la trajectoire des avions
  const VOL = { R: 640, y: 175, w: 0.085 };
  const trajet = (a, o) =>
    o.set(
      Math.cos(a) * VOL.R * (1 + 0.16 * Math.cos(a * 2)),
      VOL.y + 38 * Math.sin(a * 2 + 0.6),
      Math.sin(a) * VOL.R * (1 + 0.16 * Math.cos(a * 2))
    );
  function volants(ctx, P, cx, cy) {
    const { r, lin, grp, at, T } = ctx,
      M = new THREE.Matrix4(),
      Q = new THREE.Quaternion(),
      E = new THREE.Euler(),
      U = v3(1, 1, 1),
      A = v3(0, 0, 0),
      B = v3(0, 0, 0),
      X = v3(0, 0, 0),
      Y = v3(0, 0, 0),
      Z = v3(0, 0, 0);
    const inst = (g, n, nom) => {
        const m = new THREE.InstancedMesh(g, matiere(1), n);
        m.name = nom;
        Decor.volant(m);
        m.frustumCulled = false;
        for (let i = 0; i < n; i++) m.setColorAt(i, lin('#ffffff'));
        grp.add(m);
        return m;
      },
      [x0, y0, x1, y1] = T.box,
      s0 = at(0);
    // Dirigeable : grande ellipse au-dessus du circuit, en vue dès le départ
    const survol = Decor.survol(ctx),
      dir = Decor.volant(ctx.add(garde('dirigeable', dirigeable), matiere(), { noRecv: 1 }));
    dir.name = 'dirigeable';
    const ea = (x1 - x0) * 0.42 + 90,
      eb = (y1 - y0) * 0.42 + 90,
      d0 = s0.h + 0.1;
    ctx.tick(t => {
      const a = d0 + t * 0.012,
        k = a + 0.02,
        x = cx + Math.cos(a) * ea,
        y = cy + Math.sin(a) * eb,
        h = Math.atan2(Math.sin(k) * eb - Math.sin(a) * eb, Math.cos(k) * ea - Math.cos(a) * ea);
      dir.position.set(x, Math.max(80, survol.min(x, y, 26, 32)) + Math.sin(t * 0.23) * 2.5, -y);
      dir.rotation.set(Math.sin(t * 0.31) * 0.025, h, Math.sin(t * 0.19) * 0.03, 'YZX');
    });
    // Montgolfières : trois motifs, réparties surtout devant la ligne de départ
    const bal = [0, 1, 2].map(k => ({
        m: inst(
          garde('ballon' + k, () => montgolfiere(k)),
          4,
          'ballon' + k
        ),
        L: []
      })),
      teintes = [
        '#e03a1c',
        '#1573c9',
        '#12a37a',
        '#ff8a1f',
        '#8a4bff',
        '#ff4f8b',
        '#19b3e6',
        '#d81e5b',
        '#2f9e44',
        '#f2b705',
        '#3f51d9',
        '#e8590c'
      ];
    for (let k = 0; k < 12; k++) {
      const pres = k < 7,
        a = pres ? s0.h + (k - 3) * 0.24 + (r() - 0.5) * 0.12 : r() * TAU,
        d = pres ? 330 + r() * 330 : P.bord(a) + r() * 250,
        ox = pres ? s0.x : cx,
        oy = pres ? s0.y : cy,
        q = { x: ox + Math.cos(a) * d, y: oy + Math.sin(a) * d, z: 62 + r() * 95, p: r() * 6, s: 1 + r() * 0.35, h: r() * 6 };
      bal[k % 3].m.setColorAt(bal[k % 3].L.length, lin(teintes[k]));
      bal[k % 3].L.push(q);
    }
    // une fois la carte des hauteurs prête, chaque ballon monte doucement au-dessus de ce qu'il survole
    const hauteur = q => {
      if (survol.pret && q.but === undefined) q.but = Math.max(q.z, survol.min(q.x, q.y, 22, 28));
      if (q.but > q.z) q.z = Math.min(q.but, q.z + 0.12);
      return q.z;
    };
    ctx.tick(t => {
      for (const { m, L } of bal) {
        L.forEach((q, i) =>
          m.setMatrixAt(
            i,
            M.compose(
              A.set(q.x + Math.sin(t * 0.03 + q.p) * 16, hauteur(q) + Math.sin(t * 0.11 + q.p) * 5, -q.y + Math.cos(t * 0.027 + q.p) * 16),
              Q.setFromEuler(E.set(Math.sin(t * 0.4 + q.p) * 0.02, q.h + t * 0.03, 0)),
              B.setScalar(q.s)
            )
          )
        );
        m.instanceMatrix.needsUpdate = true;
      }
    });
    // Hélicoptère de télévision : précède la première voiture, sur le côté, le nez vers elle
    const hel = Decor.volant(ctx.add(garde('helicoptere', helicoptere), matiere(), { noRecv: 1 }));
    hel.name = 'helicoptere';
    let idx = -1,
      hp = null,
      cap = 0;
    ctx.tick((t, dt) => {
      const c = ctx.cameras()[0];
      if (!c) return;
      let bi = 0,
        bd = 1e18;
      for (let i = 0; i < T.N; i += 4) {
        const d = (T.X[i] - c.x) ** 2 + (T.Y[i] + c.z) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      idx = bi;
      const a = at(idx + 92, -24),
        b = at(idx + 25),
        z = 35 + Math.sin(t * 0.5) * 1.5,
        vx = A.x,
        k = hp ? 1 - Math.exp(-Math.min(dt, 0.1) * 0.9) : 1;
      if (!hp || Math.hypot(hp.x - a.x, hp.y - a.y) > 420) hp = { x: a.x, y: a.y, vx: 0, vy: 0 };
      const px = hp.x,
        py = hp.y;
      hp.x += (a.x - hp.x) * k;
      hp.y += (a.y - hp.y) * k;
      if (dt > 0.001) {
        hp.vx = mixer(hp.vx, (hp.x - px) / dt, 0.05);
        hp.vy = mixer(hp.vy, (hp.y - py) / dt, 0.05);
      }
      const but = Math.atan2(b.y - hp.y, b.x - hp.x) - 0.5;
      cap += Math.atan2(Math.sin(but - cap), Math.cos(but - cap)) * (dt > 0.3 ? 1 : 1 - Math.exp(-dt * 1.5));
      const av = hp.vx * Math.cos(cap) + hp.vy * Math.sin(cap),
        co = -hp.vx * Math.sin(cap) + hp.vy * Math.cos(cap);
      hel.position.set(hp.x, Math.max(z, survol.min(hp.x, hp.y, 13, 8)), -hp.y);
      hel.rotation.set(Math.max(-0.4, Math.min(0.4, -co * 0.009)), cap, Math.max(-0.3, Math.min(0.3, -av * 0.007)) - 0.04, 'YZX');
    });
    // Patrouille de cinq avions et ses fumées colorées
    const N = 5,
      av = inst(garde('avion', avion), N, 'avions'),
      form = [
        [0, 0, 0],
        [-15, -1, 13],
        [-15, -1, -13],
        [-30, -2, 26],
        [-30, -2, -26]
      ],
      dep = -s0.h - 0.55,
      coul = ['#ffffff', '#ff5a1f', '#1573c9', '#ff5a1f', '#1573c9'];
    matFumee =
      matFumee ||
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.FrontSide,
        uniforms: { ...AIR, ang: { value: 0 }, vol: { value: new THREE.Vector4(VOL.R, VOL.y, VOL.w, 0) }, cen: { value: v3(0, 0, 0) } },
        vertexShader: `attribute vec3 dec;uniform float ang,uT;uniform vec4 vol;uniform vec3 cen;varying vec3 vN,vW,vC;varying float vU;
        vec3 tr(float a){float R=vol.x*(1.+.16*cos(a*2.));return vec3(cos(a)*R,vol.y+38.*sin(a*2.+.6),sin(a)*R);}
        void main(){float u=position.x,a=ang+dec.x/vol.x-u*.95-.009;vec3 p=tr(a),t=normalize(tr(a+.01)-p),s=normalize(cross(t,vec3(0.,1.,0.))),h=cross(s,t);float R=.5+pow(u,.6)*7.5;
          vec3 n=s*position.z+h*position.y;R*=1.+.22*sin(u*90.+dec.z+position.y*2.)*u;vN=n;vU=u;vC=instanceColor;p+=s*dec.z+h*dec.y+vec3(uT*0.,-u*6.,0.)+cen+n*R;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        fragmentShader: `varying vec3 vN,vW,vC;varying float vU;${GLSL_AIR}
        void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float f=abs(dot(n,v));vec3 c=vC*(lumiere(n)*.42+.3);float a=pow(f,1.7)*(1.-vU)*mix(.95,.6,vU)*smoothstep(0.,.006,vU);gl_FragColor=vec4(air(c,vW),a);
        #include <encodings_fragment>
        }`
      });
    const tube = new THREE.CylinderGeometry(1, 1, 1, 9, 90, true).rotateZ(PI / 2).translate(0.5, 0, 0),
      fu = new THREE.InstancedMesh(tube, matFumee, N);
    tube.setAttribute('dec', new THREE.InstancedBufferAttribute(new Float32Array(form.flat()), 3));
    fu.frustumCulled = false;
    fu.renderOrder = 2;
    for (let i = 0; i < N; i++) fu.setColorAt(i, lin(coul[i]));
    grp.add(fu);
    matFumee.uniforms.cen.value.set(cx, 0, -cy);
    ctx.tick(t => {
      const w = dep + t * VOL.w;
      matFumee.uniforms.ang.value = w;
      form.forEach(([a, b, c], i) => {
        const k = w + a / VOL.R;
        trajet(k, A);
        trajet(k + 0.01, B);
        X.subVectors(B, A).normalize();
        Z.crossVectors(X, Y.set(0, 1, 0)).normalize();
        Y.crossVectors(Z, X);
        A.addScaledVector(Z, c).addScaledVector(Y, b);
        const f = 0.55 * (VOL.w > 0 ? 1 : -1);
        B.copy(Y).multiplyScalar(Math.cos(f)).addScaledVector(Z, Math.sin(f));
        Z.crossVectors(X, B);
        M.makeBasis(X, B, Z)
          .scale(U.setScalar(1.7))
          .setPosition(A.x + cx, A.y, A.z - cy);
        av.setMatrixAt(i, M);
      });
      U.setScalar(1);
      av.instanceMatrix.needsUpdate = true;
    });
    // Oiseaux : trois volées en V qui tournent au-dessus de la campagne et du circuit
    const VO = [0, 1, 2].map(k => {
        const a = at(T.N * (0.08 + k * 0.33), 30);
        // toujours au-dessus de ce qu'elles survolent, routes hautes comprises
        let haut = 0;
        for (let i = 0; i < T.N; i += 3) if ((T.X[i] - a.x) ** 2 + (T.Y[i] - a.y) ** 2 < (66 + k * 14) ** 2) haut = Math.max(haut, (T.dessus || T.Z || [])[i] || 0);
        return { x: a.x, y: a.y, R: 38 + k * 14, z: haut + 21 + k * 6, w: (k % 2 ? -1 : 1) * 0.17 };
      }),
      nb = 15,
      oi = inst(garde('oiseau', oiseau), nb * 3, 'oiseaux');
    ctx.tick(t => {
      VO.forEach((v, k) => {
        if (survol.pret && v.but === undefined) v.but = Math.max(v.z, survol.min(v.x, v.y, 6, v.R + 14));
        if (v.but > v.z) v.z = Math.min(v.but, v.z + 0.1);
        for (let i = 0; i < nb; i++) {
          const rang = Math.ceil(i / 2),
            cote = i % 2 ? 1 : -1,
            a = v.w * t + k * 2 - (Math.sign(v.w) * rang * 1.5) / v.R,
            R = v.R + cote * rang * 1.25 + Math.sin(t * 0.7 + i * 2) * 0.5,
            x = v.x + Math.cos(a) * R,
            y = v.y + Math.sin(a) * R,
            h = a + (Math.sign(v.w) * PI) / 2;
          oi.setMatrixAt(
            k * nb + i,
            M.compose(
              A.set(x, v.z + Math.sin(t * 0.8 + i * 1.7) * 0.5, -y),
              Q.setFromEuler(E.set(0, h + PI / 2, Math.sign(v.w) * -0.25, 'YXZ')),
              U
            )
          );
        }
      });
      oi.instanceMatrix.needsUpdate = true;
    });
  }

  /* ======================== assemblage ======================== */
  Decor.part('stade', 'ciel', 30, function* (ctx) {
    const { T, TH, lin } = ctx,
      [x0, y0, x1, y1] = T.box,
      cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    AIR.cFog.value.copy(lin(TH.fog[0]));
    AIR.cMid.value.copy(lin(TH.sky[1]));
    AIR.cHor.value.copy(lin(TH.sky[2]));
    AIR.sunD.value.set(...TH.dir).normalize();
    // comme la lumière de la scène (les couleurs hexadécimales de three r128 sont prises telles quelles)
    AIR.sunC.value.set(TH.sun[0]).multiplyScalar(TH.sun[1]);
    AIR.hemA.value.set(TH.hemi[0]).multiplyScalar(TH.hemi[2]);
    AIR.hemB.value.set(TH.hemi[1]).multiplyScalar(TH.hemi[2]);
    if (!bruitT) textureBruit();
    const pa = choisirParc(ctx),
      P = paysage(ctx, cx, cy, pa);
    if (Decor.souffle()) yield; ctx.occupy(pa.x, pa.y, pa.R);
    relief(ctx, P, cx, cy);
    if (Decor.souffle()) yield; forets(ctx, P, cx, cy);
    if (Decor.souffle()) yield; lac(ctx, P);
    campagne(ctx, P, cx, cy);
    if (Decor.souffle()) yield; parc(ctx, pa);
    if (Decor.souffle()) yield; volants(ctx, P, cx, cy);
    if (Decor.souffle()) yield; nuages(ctx, cx, cy);
  });
  /* ======================== grands moments le long de la piste ========================
     Tous les 300 m environ : portiques, tunnel, passerelle... au-dessus de la route, village, lac, train... sur les côtés.
     Repère des modèles de bord de piste : +x le long de la route, +z vers la route, origine sur l'herbe au bord du terrain réservé.
     Repère des modèles qui enjambent la route : +x dans le sens de la course, origine sur l'axe. */
  const TEXTE = {},
    MOTS = [
      ['ARRIVÉE', '#14212e', '#ffffff'],
      ['DÉPART', '#e03a1c', '#ffffff'],
      ['SECTEUR 1', '#1573c9', '#ffffff'],
      ['SECTEUR 2', '#7b3fc4', '#ffffff'],
      ['GHOSTLINE', '#ffd200', '#14212e'],
      ['FIZZ ZOUM', '#ff4f8b', '#ffffff'],
      ['TURBO LAIT', '#f4f6f7', '#1573c9'],
      ['KAZÉO AUDIO', '#14212e', '#2df0c0'],
      ['CAPTEUR 9', '#1d7a4c', '#ffffff'],
      ['PNEUS FANTÔME', '#e03a1c', '#ffd200'],
      ['À FOND !', '#ffd200', '#e03a1c'],
      ['NE CLIGNE PAS', '#101316', '#ffffff'],
      ['AQUA FANTÔME', '#19b3e6', '#ffffff'],
      ['AÉROCLUB DES OMBRES', '#ffffff', '#e03a1c'],
      ['GARE DU CIRCUIT', '#12305a', '#ffffff'],
      ['FIN DE PISTE', '#e03a1c', '#ffffff']
    ];
  MOTS.forEach(([m], k) => {
    TEXTE[m] = k;
  });
  const SPONSORS = ['FIZZ ZOUM', 'TURBO LAIT', 'KAZÉO AUDIO', 'CAPTEUR 9', 'PNEUS FANTÔME', 'GHOSTLINE'];
  let matTextes = null,
    matDalle = null,
    matConfettis = null,
    matChamps = null;
  function matiereTextes(ctx) {
    if (matTextes) return matTextes;
    const { tex, std } = ctx;
    const t = tex(1024, 1024, g => {
      MOTS.forEach(([mot, fond, encre], k) => {
        const x = (k >> 3) * 512,
          y = (k & 7) * 128;
        g.fillStyle = fond;
        g.fillRect(x, y, 512, 128);
        g.fillStyle = encre;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        let c = 100;
        do {
          g.font = `italic 800 ${c}px "Saira Condensed","Arial Narrow",sans-serif`;
          c -= 4;
        } while (g.measureText(mot).width > 470);
        g.fillText(mot, x + 256, y + 70);
        g.fillRect(x + 14, y + 8, 484, 5);
        g.fillRect(x + 14, y + 115, 484, 5);
      });
    });
    if (document.fonts)
      document.fonts
        .load('800 60px "Saira Condensed"')
        .then(() => t.redraw())
        .catch(() => {});
    return (matTextes = std({
      map: t,
      emissiveMap: t,
      emissive: 0xffffff,
      emissiveIntensity: 0.28,
      roughness: 0.55,
      side: THREE.DoubleSide,
      envMapIntensity: 0.4
    }));
  }
  // Dalles d'écran : chevrons et damiers de points lumineux qui défilent
  const matiereDalle = () =>
    matDalle ||
    (matDalle = new THREE.ShaderMaterial({
      fog: false,
      side: THREE.DoubleSide,
      uniforms: { ...AIR },
      vertexShader:
        'attribute vec3 teinte;varying vec2 v;varying vec3 vW,vC;void main(){v=uv;vC=teinte;vW=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;varying vec3 vW,vC;${GLSL_AIR}
      void main(){vec2 p=v*vec2(3.2,1.8);float ph=mod(floor(uT/4.),3.),k;
        if(ph<1.)k=step(.5,fract(p.x+abs(p.y-.9)*.8-uT*1.6));else if(ph<2.)k=mod(floor(p.x*2.+uT*2.)+floor(p.y*2.),2.);else k=step(.35,abs(sin(p.x*2.4+uT*3.)*.8-(p.y-.9)));
        vec3 c=mix(vC*.25,vC*1.5+.15,k);float d=length(vW-cameraPosition);vec2 g=abs(fract(v*vec2(96.,54.))-.5);c*=mix(1.2*smoothstep(.5,.3,max(g.x,g.y)),1.,smoothstep(12.,45.,d));
        vec2 b=min(v,1.-v)*vec2(3.2,1.8);c*=step(.04,min(b.x,b.y));gl_FragColor=vec4(air(c,vW),1.);
      #include <encodings_fragment>
      }`
    }));
  // Confettis : chaque carré suit un tir de canon qui recommence sans fin
  const matiereConfettis = () =>
    matConfettis ||
    (matConfettis = new THREE.ShaderMaterial({
      fog: false,
      side: THREE.DoubleSide,
      uniforms: { ...AIR },
      vertexShader: `attribute vec4 graine;attribute vec3 tir,teinte;uniform float uT;varying vec3 vC,vW;varying float vL;
      void main(){float t=mod(uT*.9+graine.x*7.,7.),a=t*(5.+graine.y*6.)+graine.z*6.;float k=1.-exp(-t*1.6);vec3 p=position+tir*k*1.05;p.y+=-1.7*t-.25*t*t*.3;p.x+=sin(t*2.+graine.w*6.)*.5;p.z+=cos(t*1.7+graine.z*6.)*.5;
        vec3 u=vec3(cos(a),sin(a*.7)*.6,sin(a)),w=normalize(cross(u,vec3(.3,1.,.2)));p+=(u*uv.x+w*uv.y)*.17*step(.02,p.y);vL=.55+.45*abs(w.y);vC=teinte;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 vC,vW;varying float vL;${GLSL_AIR}void main(){gl_FragColor=vec4(air(vC*vL*1.5,vW),1.);\n#include <encodings_fragment>\n}`
    }));

  /* ---------- modèles au-dessus de la route ---------- */
  const COUL = {
    rouge: '#e03a1c',
    jaune: '#ffd200',
    bleu: '#1573c9',
    blanc: '#f2f5f7',
    nuit: '#14212e',
    vert: '#12a37a',
    rose: '#ff4f8b',
    gris: '#8f99a1',
    beton: '#b9b6ae'
  };
  // Poutre en treillis à quatre membrures le long de z
  function treillis(z0, z1, x, y, e, c, L) {
    const n = Math.max(1, Math.round((z1 - z0) / (e * 1.5))),
      M = [],
      D = [];
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ])
      M.push(barre([x + (a * e) / 2, y + (b * e) / 2, z0], [x + (a * e) / 2, y + (b * e) / 2, z1], 0.09, 8));
    for (let k = 0; k < n; k++) {
      const u = z0 + ((z1 - z0) * k) / n,
        w = z0 + ((z1 - z0) * (k + 1)) / n,
        s = k % 2 ? 1 : -1;
      for (const a of [1, -1])
        D.push(
          barre([x + (a * e) / 2, y - (s * e) / 2, u], [x + (a * e) / 2, y + (s * e) / 2, w], 0.045, 5),
          barre([x - (s * e) / 2, y + (a * e) / 2, u], [x + (s * e) / 2, y + (a * e) / 2, w], 0.045, 5)
        );
    }
    L.push([M, c, { metal: 0.5, rough: 0.35 }], [D, c, { metal: 0.5, rough: 0.4 }]);
  }
  function pilier(x, z, h, e, c, L) {
    // pylône en treillis vertical, sur massif de béton
    const M = [],
      D = [],
      n = Math.round(h / (e * 1.4));
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ])
      M.push(barre([x + (a * e) / 2, 0, z + (b * e) / 2], [x + (a * e) / 2, h, z + (b * e) / 2], 0.09, 8));
    for (let k = 0; k < n; k++) {
      const u = (h * k) / n,
        w = (h * (k + 1)) / n,
        s = k % 2 ? 1 : -1;
      for (const a of [1, -1])
        D.push(
          barre([x + (a * e) / 2, u, z - (s * e) / 2], [x + (a * e) / 2, w, z + (s * e) / 2], 0.045, 5),
          barre([x - (s * e) / 2, u, z + (a * e) / 2], [x + (s * e) / 2, w, z + (a * e) / 2], 0.045, 5)
        );
    }
    L.push(
      [M, c, { metal: 0.5, rough: 0.35 }],
      [D, c, { metal: 0.5, rough: 0.4 }],
      [bloc(e + 1, 0.7, e + 1, x, 0.1, z), COUL.beton, { rough: 0.95 }]
    );
  }
  const portiqueSecteur = HW =>
    garde('sect' + HW, () => {
      const L = [],
        Z = HW + 2;
      for (const s of [1, -1])
        L.push(
          [[mat(0.3, 0.22, 8.6, 0, 0, s * Z, 14)], COUL.blanc, { rough: 0.3, metal: 0.3 }],
          [mat(0.62, 0.5, 0.5, 0, -0.1, s * Z, 14), COUL.beton],
          [
            [0, 1, 2, 3, 4].map(k => mat(0.33 - k * 0.012, 0.32 - k * 0.012, 0.5, 0, 0.9 + k * 1.1, s * Z, 14)),
            '#ffffff',
            { tint: 1, em: 1.3 }
          ],
          [boule(0.3, 0.3, 0.3, 0, 8.8, s * Z), '#ffffff', { tint: 1, em: 2.6 }]
        );
      L.push(
        [bloc(0.5, 1.55, Z * 2, 0, 7.9, 0), COUL.nuit, { rough: 0.35, metal: 0.3 }],
        [[bloc(0.62, 0.12, Z * 2, 0, 7.1, 0), bloc(0.62, 0.12, Z * 2, 0, 8.72, 0)], '#ffffff', { tint: 1, em: 2.4 }]
      );
      // capteurs de chrono au-dessus de chaque file
      for (const z of [-4.5, -1.5, 1.5, 4.5])
        L.push(
          [bloc(0.7, 0.3, 0.5, 0, 6.92, z), COUL.gris, { metal: 0.5, rough: 0.4 }],
          [boule(0.12, 0.12, 0.12, -0.38, 6.88, z, 8, 6), '#ff3020', { em: 4 }]
        );
      return fondre(L);
    });
  const portiqueEcrans = HW =>
    garde('ecr' + HW, () => {
      const L = [],
        Z = HW + 3.4;
      for (const s of [1, -1]) {
        pilier(0, s * Z, 15, 1.3, COUL.nuit, L);
        L.push(
          [[2.5, 5, 7.5, 10, 12.5].map(y => bloc(1.6, 0.1, 1.6, 0, y, s * Z)), '#ff8a1f', { em: 1.6 }],
          [boule(0.45, 0.45, 0.45, 0, 15.6, s * Z), '#ffd200', { em: 1.5 }]
        );
      }
      treillis(-Z, Z, 0, 7.9, 1.2, COUL.nuit, L);
      treillis(-Z, Z, 0.8, 14.4, 0.8, COUL.nuit, L);
      for (const [z, w] of [
        [-7.3, 6.6],
        [0, 7.2],
        [7.3, 6.6]
      ])
        L.push(
          [bloc(0.6, 4.7, w, 0.35, 11.2, z), '#22282e', { rough: 0.5, metal: 0.3 }],
          [bloc(0.2, 0.16, w, 0.75, 13.62, z), '#ffffff', { em: 1.2 }]
        ); // dos des écrans
      for (let k = 0; k < 7; k++) {
        const z = -Z + 2 + (k * (2 * Z - 4)) / 6;
        L.push(
          [mat(0.28, 0.2, 0.6, -0.3, 6.55, z, 12), '#2a3138', { metal: 0.4 }],
          [mat(0.24, 0.24, 0.06, -0.3, 6.5, z, 12), '#fff6da', { em: 3 }]
        );
      }
      return fondre(L);
    });
  const passerelle = HW =>
    garde('pass' + HW, () => {
      const L = [],
        Z = HW + 5,
        y = 7.4,
        larg = 5;
      L.push(
        [[bloc(larg, 0.5, Z * 2 + 4, 0, y - 0.35, 0)], COUL.beton, { rough: 0.9 }],
        [bloc(larg - 0.3, 0.1, Z * 2 + 4, 0, y - 0.06, 0), '#b98a58', { rough: 0.9 }],
        [[1, -1].map(x => bloc(0.36, 0.5, Z * 2 - 4.6, x * 1.75, y - 0.8, 0)), '#8f9298', { rough: 0.5, metal: 0.4 }],
        [Array.from({ length: 12 }, (_, k) => bloc(larg - 0.5, 0.26, 0.16, 0, y - 0.7, (k - 5.5) * ((Z * 2 - 5) / 12))), '#a5a8ac', { rough: 0.5, metal: 0.4 }],
        [[-0.55, 0.5].map(x => barre([x, y - 0.72, -Z + 2.4], [x, y - 0.72, Z - 2.4], 0.07, 6)), '#6d757c', { metal: 0.4, rough: 0.5 }],
        [Array.from({ length: 6 }, (_, k) => bloc(0.9, 0.06, 0.22, 0, y - 0.88, (k - 2.5) * ((Z * 2 - 6) / 6))), '#fff1d0', { em: 1.6 }]
      );
      for (const x of [1, -1]) {
        L.push(
          [bloc(0.14, 1.35, Z * 2 + 4, (x * larg) / 2, y + 0.5, 0), COUL.rouge, { rough: 0.4 }],
          [bloc(0.18, 0.1, Z * 2 + 4.1, (x * larg) / 2, y + 1.22, 0), COUL.blanc, { rough: 0.3 }],
          [bloc(0.2, 0.1, Z * 2 + 4.1, (x * larg) / 2, y - 0.2, 0), '#ffb52e', { em: 1.6 }]
        );
      }
      // toit voilé blanc sur arceaux
      const nu = 28,
        nv = 8,
        p = [],
        id = [];
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const u = (i / nu) * 2 - 1,
            v = (j / nv) * 2 - 1;
          p.push(v * (larg / 2 + 1.1), y + 3.5 + 1.1 * (1 - v * v) + 0.35 * Math.cos(u * PI * 5) * (1 - v * v * 0.4), u * (Z + 2.4));
        }
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = i * (nv + 1) + j;
          id.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(id);
      g.computeVertexNormals();
      L.push([g, '#fbfcfd', { rough: 0.55 }]);
      for (let k = 0; k <= 5; k++) {
        const z = -Z - 1.8 + (k * (2 * Z + 3.6)) / 5;
        for (const x of [1, -1])
          L.push(
            [mat(0.09, 0.09, 3.6, x * (larg / 2 - 0.1), y, z, 8), COUL.blanc, { metal: 0.4, rough: 0.3 }],
            [boule(0.16, 0.16, 0.16, x * (larg / 2 - 0.1), y + 3.3, z, 8, 6), '#ffe9a0', { em: 2.5 }]
          );
      }
      for (const s of [1, -1]) {
        // tours d'escalier vitrées
        L.push(
          [
            [
              bloc(6, 0.4, 4.6, 0, 0.05, s * Z),
              bloc(6, 0.3, 4.6, 0, y + 4.9, s * Z),
              ...[1, -1].flatMap(a => [1, -1].map(b => bloc(0.4, y + 5, 0.4, a * 2.8, (y + 5) / 2, s * Z + b * 2.1)))
            ],
            COUL.blanc,
            { rough: 0.5 }
          ],
          ...['#3f6076', '#4f7489', '#6b93a6', '#34505f'].map((c, m) => [
            [1, -1].flatMap(a => {
              const V = [];
              for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) if ((i * 3 + j * 5 + (a > 0 ? 2 : 0) + (s > 0 ? 1 : 0)) % 4 === m) V.push(bloc(0.06, 1.22, 1.2, a * 2.8, 0.95 + j * 1.32, s * Z + (i - 1) * 1.27));
              return V;
            }),
            c,
            { rough: 0.08, metal: 0.45 }
          ]),
          [
            [1, -1].flatMap(a => [
              ...[-0.64, 0.64].map(z => bloc(0.16, y - 0.6, 0.09, a * 2.8, y / 2, s * Z + z)),
              ...[0, 1, 2, 3, 4, 5].map(j => bloc(0.18, j % 2 ? 0.09 : 0.14, 3.8, a * 2.8, 0.29 + j * 1.32, s * Z))
            ]),
            '#dfe5e8',
            { rough: 0.4, metal: 0.3 }
          ],
          [bloc(6.3, 0.5, 4.9, 0, 0, s * Z), '#9d998f', { rough: 0.95 }],
          [[1, -1].map(a => barre([a * 0.3 - 2.4, 1.2, s * (Z + a * 0.1)], [a * 0.3 + 2, y / 2 + 1.2, s * (Z + a * 0.1)], 0.04, 6)), COUL.gris, { metal: 0.5, rough: 0.4 }]
        );
        for (let v = 0; v < 2; v++)
          for (let k = 0; k < 11; k++)
            L.push([
              bloc(0.42, 0.14, 1.7, (v ? 1 : -1) * (k - 5) * 0.4, ((k + v * 11) * y) / 22 + 0.2, s * (Z + (v ? 1 : -1) * 0.95)),
              COUL.jaune
            ]);
        L.push([bloc(5.2, 1.1, 0.15, 0, y + 5.7, s * (Z + 2.1)), COUL.bleu]);
      }
      return fondre(L);
    });
  // Arche gonflable : gros boudins de couleurs alternées
  const archeGonflable = HW =>
    garde('gonf' + HW, () => {
      const R = HW + 3.6,
        H = 9.9,
        r = 1.25,
        n = 15,
        L = [],
        pt = t => {
          const a = PI * t;
          return v3(0, Math.max(0, Math.sin(a)) ** 0.62 * H, Math.cos(a) * R);
        };
      for (let k = 0; k < n; k++) {
        const c = [COUL.rouge, COUL.blanc, COUL.jaune][k % 3],
          P = [];
        for (let j = 0; j <= 4; j++) P.push(pt((k + j / 4) / n));
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 6, r, 16),
          q = g.attributes.position;
        for (let i = 0; i < q.count; i++) {
          const f = 1 + 0.1 * Math.sin((Math.floor(i / 17) / 6) * PI),
            m = P[0].clone().lerp(P[4], Math.floor(i / 17) / 6),
            w = v3(q.getX(i), q.getY(i), q.getZ(i)).sub(m).multiplyScalar(f).add(m);
          q.setXYZ(i, w.x, w.y, w.z);
        }
        g.computeVertexNormals();
        L.push([g, c, { rough: 0.35 }]);
      }
      for (const s of [1, -1]) {
        L.push([mat(1.7, 1.6, 0.5, 0, -0.1, s * R, 18), COUL.nuit], [bloc(1.3, 0.9, 1, 2.2, 0.4, s * R), '#ff8a1f']);
        for (const x of [6, -6]) L.push([barre([0, 6.5, s * (R + 0.6)], [x, 0, s * (R + 3)], 0.03, 4), '#f4f6f7']);
      }
      return fondre(L);
    });
  const cerceau = HW =>
    garde('cerc' + HW, () => {
      // cerceau lumineux fin : le rythme de la vitesse
      const P = [],
        R = HW + 1.9,
        H = 8.4;
      for (let k = 0; k <= 26; k++) {
        const a = (PI * k) / 26;
        P.push(v3(0, Math.max(0, Math.sin(a)) ** 0.55 * H, Math.cos(a) * R));
      }
      const dehors = P.map(q => v3(0.0, q.y * 1.045, q.z * 1.035));
      return fondre([
        [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 44, 0.1, 8), '#ffffff', { tint: 1, em: 2.4 }],
        [
          [-0.28, 0.28].map(x => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dehors.map(q => v3(x, q.y, q.z))), 44, 0.11, 8)),
          COUL.blanc,
          { rough: 0.35, metal: 0.3 }
        ],
        [[1, -1].map(s => bloc(1.3, 1, 0.9, 0, 0.4, s * R)), COUL.nuit]
      ]);
    });
  // Tunnel : anneau de 4 m, posé en série le long de la route
  const PROFIL_T = HW => {
    const z = HW + 1.35,
      P = [
        [z, -0.1],
        [z, 2.6],
        [z, 5]
      ];
    for (let k = 1; k < 12; k++) {
      const a = (k / 12) * PI;
      P.push([Math.cos(a) * z, 5 + Math.sin(a) * 3.2]);
    }
    P.push([-z, 5], [-z, 2.6], [-z, -0.1]);
    return P;
  };
  function coque(P, l, e) {
    const p = [],
      id = [],
      q = e ? P.map(([z, y]) => [z * (1 + e / 9), y > 1 ? y + e * 0.8 : y]) : P;
    q.forEach(([z, y]) => p.push(-l / 2, y, z, l / 2, y, z));
    for (let k = 0; k < q.length - 1; k++) id.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(id);
    g.computeVertexNormals();
    return g;
  }
  const anneauTunnel = HW =>
    garde('tun' + HW, () => {
      const P = PROFIL_T(HW),
        arc = (k, l, x) =>
          coque(
            P.map(([z, y]) => [z * (1 - k / 9), y > 1 ? y - k * 0.8 : y]),
            l,
            0
          ).translate(x, 0, 0);
      const bande = (y0, y1, z, s) => bloc(4.02, y1 - y0, 0.08, 0, (y0 + y1) / 2, s * z);
      return fondre([
        [coque(P, 4.05, 0.7), '#ffffff', { tint: 1, rough: 0.45 }],
        [coque(P, 4.05, 0), '#39424d', { rough: 0.6 }],
        [arc(0.16, 0.34, -2), '#ffffff', { tint: 1, em: 2.6 }],
        [arc(0.12, 0.7, 0), '#5a6470', { metal: 0.4, rough: 0.4 }],
        [[1, -1].map(s => bande(1.55, 3.05, HW + 1.24, s)), '#181d24', { rough: 0.4 }],
        [[1, -1].flatMap(s => [bande(1.4, 1.5, HW + 1.2, s), bande(3.1, 3.2, HW + 1.2, s)]), '#ffffff', { em: 1.7 }],
        [[-2.4, 2.4].map(z => bloc(3.2, 0.1, 0.4, 0, 7.72, z)), '#fff1d0', { em: 2.6 }],
        [[-2.4, 2.4].map(z => bloc(3.4, 0.08, 0.6, 0, 7.8, z)), '#aab2b8', { metal: 0.5, rough: 0.4 }],
        [[1, -1].flatMap(s => [bloc(4.02, 0.07, 0.4, 0, 4.1, s * (HW + 1.12)), bloc(4.02, 0.12, 0.05, 0, 4.18, s * (HW + 0.94))]), '#8d969e', { metal: 0.5, rough: 0.5 }],
        [[1, -1].flatMap(s => [1.1, 1.22].map(e => bloc(4.02, 0.06, 0.06, 0, 4.17, s * (HW + e)))), '#c2571f', { rough: 0.6 }],
        [[1, -1].map(s => bloc(0.05, 1.2, 0.06, 1, 3.65, s * (HW + 1.26))), '#1c2229', { rough: 0.7 }]
      ]);
    });
  const portailTunnel = HW =>
    garde('port' + HW, () => {
      const P = PROFIL_T(HW),
        Q = P.map(([z, y], k) => {
          const a = k < 3 ? 1.6 : k > P.length - 4 ? -1.6 : 0;
          return [z * 1.1 + a, y > 4 ? 5 + (y - 5) * 1.25 + 1.3 : y];
        }),
        p = [],
        n = P.length,
        id = [];
      for (const x of [-1.2, 1.2]) for (const S of [P, Q]) S.forEach(([z, y]) => p.push(x, y, z));
      for (let k = 0; k < n - 1; k++)
        for (const [a, b] of [
          [0, n],
          [n, 3 * n],
          [3 * n, 2 * n],
          [2 * n, 0]
        ])
          id.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
      let g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(id);
      g = g.toNonIndexed();
      g.computeVertexNormals();
      const lum = P.map(([z, y]) => [z * 1.05 + Math.sign(z) * 0.3, y > 4 ? y + 0.8 : y]);
      return fondre([
        [g, COUL.nuit, { rough: 0.4 }],
        [[-1.26, 1.26].map(x => coque(lum, 0.12, 0).translate(x, 0, 0)), '#ff8a1f', { em: 2.6 }],
        [[1, -1].map(s => bloc(3, 1.1, 3, 0, 0.4, s * (HW + 3.4))), COUL.beton, { rough: 0.95 }]
      ]);
    });
  // Grande arrivée : deux tours en damier, poutre géante, couronne de lumière
  const grandeArrivee = HW =>
    garde('arr' + HW, () => {
      const L = [],
        Z = HW + 4.4,
        blancs = [],
        noirs = [];
      for (const s of [1, -1]) {
        for (let y = 0; y < 13; y++)
          for (let k = 0; k < 4; k++)
            for (let j = 0; j < 4; j++) {
              if (k && k < 3 && j && j < 3) continue;
              ((y + k + j) % 2 ? blancs : noirs).push(bloc(1.02, 1.25, 1.02, k - 1.5, 0.6 + y * 1.25, s * Z + (j - 1.5)));
            }
        L.push(
          [bloc(5.4, 0.9, 5.4, 0, 0.3, s * Z), COUL.beton],
          [[bloc(5, 0.7, 5, 0, 16.6, s * Z), bloc(4.6, 0.3, 4.6, 0, 5.2, s * Z)], COUL.rouge, { rough: 0.35 }],
          [mat(2.2, 0.1, 4.6, 0, 16.9, s * Z, 4).rotateY(0), COUL.jaune, { rough: 0.3, metal: 0.4 }],
          [[4.1, 9.1, 14.1].map(y => bloc(4.3, 0.16, 4.3, 0, y, s * Z)), '#ffb52e', { em: 2.6 }],
          [[1, -1].map(x => bloc(0.2, 15, 0.2, x * 2.12, 8, s * Z - s * 2.12)), '#ff5a1f', { em: 2.6 }]
        );
        L.push(
          [
            [1.2, -1.2].map(x =>
              mat(0.24, 0.34, 1.5, x, 0, 0, 14)
                .rotateX(-s * 0.5)
                .translate(0, 0.5, s * (HW + 1.6))
            ),
            COUL.nuit,
            { metal: 0.5, rough: 0.3 }
          ],
          [
            [1.2, -1.2].map(x =>
              mat(0.37, 0.37, 0.14, x, 1.45, 0, 14)
                .rotateX(-s * 0.5)
                .translate(0, 0.5, s * (HW + 1.6))
            ),
            COUL.jaune,
            { em: 0.6 }
          ]
        ); // canons à confettis
      }
      L.push(
        [blancs, '#f7f8f9', { rough: 0.4 }],
        [noirs, '#15181c', { rough: 0.4 }],
        [bloc(2.6, 3, Z * 2 - 3.6, 0, 9.7, 0), COUL.nuit, { rough: 0.35, metal: 0.2 }],
        [[8.1, 11.3].map(y => bloc(2.8, 0.18, Z * 2 - 3.6, 0, y, 0)), '#ffb52e', { em: 2.8 }]
      );
      treillis(-Z, Z, 0, 12.7, 1.6, COUL.blanc, L);
      const C = [];
      for (let k = 0; k <= 20; k++) {
        const a = (PI * k) / 20;
        C.push(v3(0, 13.4 + Math.sin(a) * 5.4, Math.cos(a) * (Z - 2)));
      }
      L.push([
        [-0.7, 0.7].map(x => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(C.map(q => v3(x, q.y, q.z))), 40, 0.2, 8)),
        '#ff5a1f',
        { em: 2.4 }
      ]);
      for (let k = 1; k < 10; k++) {
        const q = C[k * 2];
        L.push(
          [barre([0, 13.5, q.z], [0, q.y, q.z], 0.07, 6), COUL.blanc, { metal: 0.4 }],
          [boule(0.34, 0.34, 0.34, 0, q.y + 0.3, q.z, 10, 8), '#fff2c0', { em: 3 }]
        );
      }
      // étoile dorée au sommet
      const E = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + PI / 2,
          R = k % 2 ? 1.1 : 2.7;
        E.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      L.push([
        plaque(E, 0.7)
          .rotateY(PI / 2)
          .translate(0, 20.6, 0),
        '#ffc21a',
        { metal: 0.6, rough: 0.25, em: 0.35 }
      ]);
      return fondre(L);
    });
  // Bout de piste : mur de pneus, barrières rouges et blanches, grand panneau
  const boutPiste = HW =>
    garde('bout' + HW, () => {
      const L = [],
        w = HW + 2.2,
        noir = [],
        bl = [],
        ro = [];
      for (let z = -w; z <= w; z += 0.72)
        for (let x = 0; x < 2; x++)
          for (let y = 0; y < 4; y++)
            (y === 3 ? (Math.round((z + w) / 0.72 / 2) % 2 ? ro : bl) : noir).push(
              new THREE.TorusGeometry(0.25, 0.12, 6, 10).rotateX(PI / 2).translate(0.4 + x * 0.74, 0.13 + y * 0.25, z + (y % 2) * 0.06)
            );
      L.push(
        [noir, '#1a1c1f', { rough: 0.85 }],
        [bl, '#f2f4f5', { rough: 0.6 }],
        [ro, COUL.rouge, { rough: 0.6 }],
        [bloc(40, 0.06, w * 2 + 16, 18, -0.1, 0), '#5c6066', { rough: 0.95 }]
      );
      for (let k = 0; k < 9; k++) L.push([bloc(0.6, 1.1, 2.1, 2.6, 0.5, (k - 4) * 2.2), k % 2 ? COUL.blanc : COUL.rouge, { rough: 0.5 }]);
      for (const z of [-5, 5]) L.push([mat(0.12, 0.12, 6.4, 3.6, 0, z, 10), COUL.gris, { metal: 0.6, rough: 0.35 }]);
      L.push([bloc(0.25, 2.3, 13, 3.6, 5, 0), COUL.nuit], [bloc(0.3, 0.12, 13, 3.6, 6.2, 0), '#ff3020', { em: 2.2 }]);
      return fondre(L);
    });

  /* ---------- modèles de bord de piste ---------- */
  const fantome = () =>
    garde('fantome', () => {
      // mascotte gonflable de 17 m
      const L = [],
        n = 40,
        m = 26,
        p = [],
        id = [],
        prof = t => (t < 0.55 ? 5.2 - 0.5 * Math.sin((t / 0.55) * PI) : 5.2 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)));
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const t = j / m,
            a = (i / n) * TAU,
            b = 1 + 0.11 * Math.cos(a * 8) * Math.max(0, 1 - t * 3),
            R = prof(t) * b;
          p.push(Math.cos(a) * R, 1 + t * 15.5 + 0.8 * Math.cos(a * 8) * Math.max(0, 0.12 - t) * 6, Math.sin(a) * R);
        }
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i;
          id.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(id);
      g.computeVertexNormals();
      L.push([g, '#fbfcff', { rough: 0.35, em: 0.06 }]);
      for (const s of [1, -1])
        L.push(
          [boule(0.95, 1.5, 0.5, s * 1.9, 11.6, 4.5, 16, 12), '#14181f', { rough: 0.15 }],
          [boule(0.32, 0.45, 0.2, s * 1.9 - 0.3, 12.2, 4.95, 10, 8), '#ffffff', { em: 0.5 }],
          [boule(0.9, 0.5, 0.4, s * 3.1, 9.9, 3.8, 12, 8), COUL.rose, { rough: 0.5 }],
          [
            fuseau(
              lisse(
                [
                  [0, 1.4],
                  [2.4, 1.5],
                  [4.6, 1.1],
                  [5.6, 0]
                ],
                12
              ),
              16
            )
              .rotateZ(0.5)
              .rotateY(s > 0 ? 0 : PI)
              .translate(s * 4.4, 8, 0.4),
            '#fbfcff',
            { rough: 0.35, em: 0.06, bat: [s * 4.4, 8, 0.3 * s, 2.1] }
          ]
        );
      L.push(
        [boule(1.5, 0.85, 0.6, 0, 9.3, 4.75, 16, 10), COUL.rouge, { rough: 0.3 }],
        [mat(4.9, 4, 1.5, 0, 14.1, 0, 28), COUL.rouge, { rough: 0.4 }],
        [boule(4, 2.4, 4, 0, 15.4, 0, 24, 14), COUL.rouge, { rough: 0.4 }],
        [bloc(5.4, 0.35, 4.4, 0, 14.5, 5), COUL.jaune, { rough: 0.4 }],
        [boule(0.55, 0.4, 0.55, 0, 17.8, 0), COUL.jaune],
        [mat(6.6, 6.2, 1, 0, -0.1, 0, 28), COUL.nuit]
      );
      for (const [x, z] of [
        [8, 6],
        [-8, 6],
        [8, -6],
        [-8, -6]
      ])
        L.push([barre([x * 0.6, 8, z * 0.6], [x, 0, z], 0.04, 4), '#ffffff'], [bloc(0.6, 0.5, 0.6, x, 0.1, z), COUL.jaune]);
      return fondre(L);
    });
  const danseur = () =>
    garde('danseur', () => {
      // tube gonflable qui se tortille
      const L = [[mat(0.9, 0.8, 0.9, 0, -0.1, 0, 14), COUL.nuit]];
      for (let k = 0; k < 6; k++)
        L.push([
          mat(0.62 - k * 0.03, 0.6 - k * 0.03, 1.25, 0, 0.8 + k * 1.15, 0, 12),
          '#ffffff',
          { tint: 1, rough: 0.45, bat: [0, 0.8, 0.11 + k * 0.045, 3.1] }
        ]);
      L.push(
        [boule(0.72, 0.8, 0.72, 0, 8.1, 0, 14, 10), '#ffffff', { tint: 1, rough: 0.45, bat: [0, 0.8, 0.38, 3.1] }],
        [[1, -1].map(s => boule(0.14, 0.2, 0.1, s * 0.26, 8.25, 0.66, 8, 6)), '#14181f', { bat: [0, 0.8, 0.38, 3.1] }]
      );
      for (const s of [1, -1])
        L.push([
          mat(0.24, 0.16, 2.4, 0, 0, 0, 8)
            .rotateZ(-s * 1.1)
            .translate(s * 0.5, 6.2, 0),
          '#ffffff',
          { tint: 1, rough: 0.45, bat: [0, 0.8, 0.34, 3.1] }
        ]);
      return fondre(L);
    });
  const chapelle = () =>
    garde('chapelle', () =>
      fondre([
        [
          [
            bloc(14, 7, 7.4, 0, 3.4, 0),
            plaque(
              [
                [-3.7, 0],
                [3.7, 0],
                [0, 4.6]
              ],
              14
            )
              .rotateY(PI / 2)
              .translate(0, 6.9, 0),
            bloc(4.6, 16, 4.6, -8.6, 7.9, 0)
          ],
          '#f1e8d6'
        ],
        [
          [1, -1].map(s => new THREE.BoxGeometry(14.8, 0.3, 6.1).rotateX(s * 0.893).translate(0, 9.25, s * 1.95)),
          '#4a5566',
          { rough: 0.5 }
        ],
        [new THREE.ConeGeometry(3.9, 9, 4).rotateY(PI / 4).translate(-8.6, 20.4, 0), '#4a5566', { rough: 0.5 }],
        [[bloc(0.18, 1.8, 0.18, -8.6, 25.6, 0), bloc(0.18, 0.18, 1, -8.6, 25.9, 0)], '#d9a93a', { metal: 0.8, rough: 0.3 }],
        [[1, -1].flatMap(s => [-4, 0, 4].map(x => bloc(1, 2.8, 0.12, x, 4, s * 3.74))), '#27405a', { rough: 0.15, metal: 0.4 }],
        [
          [1, -1].map(s =>
            mat(1.1, 1.1, 0.16, 0, 0, 0, 20)
              .rotateX(PI / 2)
              .translate(-8.6, 12.6, s * 2.34)
          ),
          '#fff7e0',
          { em: 0.2 }
        ],
        [bloc(0.12, 2.8, 1.7, -10.96, 1.4, 0), '#5b3a22'],
        // contreforts, soubassement, chaînes d'angle, abat-son, aiguilles de l'horloge, meneaux, ardoises en rangs
        [[...[1, -1].flatMap(s => [-6, -2, 2, 6].flatMap(x => [bloc(0.7, 3.4, 0.9, x, 1.6, s * 4), bloc(0.55, 1.8, 0.5, x, 4.1, s * 3.85)])), bloc(14.3, 1.1, 7.7, 0, 0.3, 0), bloc(5, 1.4, 5, -8.6, 0.4, 0)], '#b3a894', { rough: 0.95 }],
        [[...[1, -1].flatMap(a => [1, -1].flatMap(b => Array.from({ length: 24 }, (_, k) => bloc(k % 2 ? 0.7 : 0.45, 0.5, k % 2 ? 0.45 : 0.7, -8.6 + a * (2.35 - (k % 2 ? 0.35 : 0.22)), 1.5 + k * 0.6, b * (2.35 - (k % 2 ? 0.22 : 0.35)))))), ...[5.6, 10.4, 15.7].map(y => bloc(4.95, 0.28, 4.95, -8.6, y, 0))], '#cbbfa8', { rough: 0.95 }],
        [[1, -1].map(s => bloc(1.5, 2, 0.06, -8.6, 8.4, s * 2.33)), '#2a2622', { rough: 1 }],
        [[1, -1].flatMap(s => Array.from({ length: 6 }, (_, k) => new THREE.BoxGeometry(1.5, 0.06, 0.3).rotateX(s * 0.6).translate(-8.6, 7.6 + k * 0.32, s * 2.38))), '#7a6248', { rough: 0.9 }],
        [[1, -1].flatMap(s => [bloc(0.09, 0.8, 0.04, -8.6, 12.95, s * 2.45), new THREE.BoxGeometry(0.6, 0.08, 0.04).rotateZ(0.5).translate(-8.6 + s * 0.24, 12.72, s * 2.45), ...Array.from({ length: 12 }, (_, k) => bloc(0.07, 0.07, 0.04, -8.6 + Math.cos((k / 12) * TAU) * 0.92, 12.6 + Math.sin((k / 12) * TAU) * 0.92, s * 2.44))]), '#1d2126'],
        [[1, -1].flatMap(s => [-4, 0, 4].flatMap(x => [bloc(0.08, 2.8, 0.1, x, 4, s * 3.8), ...[-0.7, 0, 0.7].map(b => bloc(1, 0.06, 0.1, x, 4 + b, s * 3.8)), bloc(1.4, 0.2, 0.3, x, 2.5, s * 3.8), ...[-0.58, 0.58].map(a => bloc(0.18, 3, 0.2, x + a, 4, s * 3.78)), bloc(1.4, 0.22, 0.24, x, 5.5, s * 3.8)])), '#ded3bd', { rough: 0.9 }],
        [[1, -1].flatMap(s => Array.from({ length: 13 }, (_, k) => new THREE.BoxGeometry(14.9, 0.09, 0.5).rotateX(s * 0.8).translate(0, 7.12 + k * 0.365, s * (3.87 - k * 0.294)))), '#3f4958', { rough: 0.5 }]
      ])
    );
  const fontaine = () =>
    garde('fontaine', () =>
      fondre([
        [[mat(3.2, 3.2, 0.8, 0, -0.1, 0, 24), mat(0.4, 0.3, 2, 0, 0.6, 0, 12), mat(0.4, 1.5, 0.5, 0, 2.3, 0, 18)], '#cfc6b4'],
        [[mat(2.8, 2.8, 0.1, 0, 0.62, 0, 24), mat(1.3, 1.3, 0.06, 0, 2.76, 0, 18)], '#3aa6cc', { rough: 0.08, em: 0.2 }],
        [
          Array.from({ length: 8 }, (_, k) =>
            tuyau(
              [
                v3(0, 3.4, 0),
                v3(Math.cos(k * 0.785) * 0.9, 3.2, Math.sin(k * 0.785) * 0.9),
                v3(Math.cos(k * 0.785) * 1.9, 0.7, Math.sin(k * 0.785) * 1.9)
              ],
              0.05,
              4
            )
          ),
          '#e9f8ff',
          { em: 0.5 }
        ]
      ])
    );
  const voilier = () =>
    garde('voilier', () =>
      fondre([
        [
          [
            fuseau(
              lisse(
                [
                  [-3, 0.5],
                  [-1.4, 0.95],
                  [1, 0.9],
                  [3.4, 0]
                ],
                8
              ),
              12,
              0.8,
              1
            ),
            mat(0.07, 0.05, 8, 0.5, 0, 0, 6)
          ],
          '#f7f9fa',
          { rough: 0.3 }
        ],
        [bloc(3, 0.12, 1.3, -0.6, 0.72, 0), '#a9794a'],
        [
          plaque(
            [
              [0.3, 1.3],
              [-2.8, 1.4],
              [0.35, 8]
            ],
            0.05
          ),
          '#ffffff',
          { tint: 1, em: 0.1 }
        ],
        [
          plaque(
            [
              [0.7, 1.1],
              [3.1, 0.8],
              [0.6, 6.8]
            ],
            0.05
          ).rotateY(0.15),
          '#ffffff',
          { em: 0.1 }
        ],
        [boule(0.2, 0.26, 0.2, -1.4, 1.5, 0.2, 8, 6), '#e8b98a'],
        [mat(0.24, 0.16, 0.7, -1.4, 0.75, 0.2, 8), COUL.rouge]
      ])
    );
  const canard = () =>
    garde('canard', () =>
      fondre([
        [
          [boule(1.5, 0.7, 1, 0, 0.35, 0, 18, 12), boule(0.5, 0.75, 0.45, 1.05, 1.2, 0), boule(0.62, 0.55, 0.52, 1.15, 1.95, 0)],
          '#ffffff',
          { tint: 1, rough: 0.35 }
        ],
        [boule(0.42, 0.13, 0.3, 1.75, 1.85, 0, 10, 6), '#ff8a1f'],
        [[1, -1].map(s => boule(0.07, 0.1, 0.07, 1.5, 2.12, s * 0.36, 6, 5)), '#14181f'],
        [[1, -1].map(s => boule(0.16, 0.22, 0.16, -0.2, 1.35, s * 0.35, 8, 6)), '#e8b98a'],
        [[1, -1].map(s => mat(0.2, 0.16, 0.5, -0.2, 0.75, s * 0.35, 8)), COUL.bleu]
      ])
    );
  const ponton = () =>
    garde('ponton', () => {
      const L = [];
      for (let k = 0; k < 26; k++) L.push([bloc(2.4, 0.1, 0.46, 0, 0.45, -k * 0.5), k % 3 ? '#b98a58' : '#a5784a', { rough: 0.9 }]);
      for (let k = 0; k < 6; k++) for (const s of [1, -1]) L.push([mat(0.11, 0.11, 1.6, s * 1.1, -0.4, -k * 2.5, 8), '#7a5532']);
      L.push(
        [bloc(7, 0.14, 5, 0, 0.5, -15), '#b98a58', { rough: 0.9 }],
        [
          [
            [3, -13],
            [3, -17],
            [-3, -13],
            [-3, -17]
          ].map(([x, z]) => mat(0.12, 0.12, 3.4, x, 0.4, z, 8)),
          '#f4f6f7'
        ],
        [
          plaque(
            [
              [-4.2, 0],
              [4.2, 0],
              [0, 1.7]
            ],
            5.8
          ).translate(0, 3.8, -15),
          COUL.rouge
        ]
      );
      return fondre(L);
    });
  const RAIL = 6;
  const voie = () =>
    garde('voie', () =>
      fondre([
        [
          plaque(
            [
              [-2.3, -0.15],
              [2.3, -0.15],
              [1.5, 0.32],
              [-1.5, 0.32]
            ],
            RAIL + 0.1
          ).rotateY(PI / 2),
          '#8b857a',
          { rough: 1 }
        ],
        [Array.from({ length: 8 }, (_, k) => bloc(0.28, 0.16, 2.5, -RAIL / 2 + 0.4 + k * 0.75, 0.38, 0)), '#6a5a48', { rough: 0.95 }],
        [
          [1, -1].flatMap(s => [bloc(RAIL + 0.04, 0.05, 0.08, 0, 0.6, s * 0.75), bloc(RAIL + 0.04, 0.12, 0.03, 0, 0.52, s * 0.75)]),
          '#c3c9ce',
          { metal: 0.8, rough: 0.3 }
        ]
      ])
    );
  const catenaire = () =>
    garde('catenaire', () =>
      fondre([
        [
          [mat(0.14, 0.1, 7.6, 0, 0, -2.7, 10), barre([0, 7, -2.7], [0, 7.2, 0.6], 0.05, 6), barre([0, 5.6, -2.7], [0, 7, -0.4], 0.04, 6)],
          COUL.gris,
          { metal: 0.5, rough: 0.4 }
        ],
        [bloc(30, 0.03, 0.03, 15, 6.3, 0), '#2a3138'],
        [bloc(30, 0.03, 0.03, 15, 7.1, 0), '#2a3138'],
        [boule(0.14, 0.2, 0.14, 0, 6.8, -0.2, 8, 6), '#8a4028']
      ])
    );
  function wagon15(tete) {
    // voiture de train de 15 m, avant +x
    const cor = [
        [-7.3, 0],
        [-7.3, 3.2],
        [-7, 3.5]
      ].concat(
        tete
          ? [
              [4.2, 3.5],
              [6, 2.9],
              [7.3, 1.5],
              [7.4, 0.6],
              [7.1, 0]
            ]
          : [
              [7, 3.5],
              [7.3, 3.2],
              [7.3, 0]
            ]
      ),
      L = [
        [plaque(cor, 2.7).translate(0, 1.1, 0), '#f4f6f7', { rough: 0.25 }],
        [bloc(14.62, 0.7, 2.76, 0, 1.55, 0), '#ffffff', { tint: 1, rough: 0.25 }],
        [bloc(13.2, 0.3, 2.3, -0.3, 4.7, 0), '#c3c9ce'],
        [bloc(14, 0.5, 2.2, 0, 0.85, 0), '#2a3138']
      ];
    L.push([
      [1, -1].flatMap(s => Array.from({ length: tete ? 6 : 8 }, (_, k) => bloc(1.3, 1.05, 0.08, -6.2 + k * 1.75, 3.35, s * 1.36))),
      '#1c2a36',
      { rough: 0.08, metal: 0.5 }
    ]);
    if (tete)
      L.push(
        [
          plaque(
            [
              [4.6, 3.42],
              [6, 2.96],
              [7.05, 1.85],
              [6.2, 1.95],
              [5.3, 2.4]
            ],
            2.4
          ).translate(0.12, 1.16, 0),
          '#1c2a36',
          { rough: 0.08, metal: 0.5 }
        ],
        [[1, -1].map(s => boule(0.1, 0.16, 0.3, 7.38, 2.1, s * 0.8, 8, 6)), '#fff6da', { em: 4 }]
      );
    L.push([
      [-5, -3.6, 3.6, 5].flatMap(x =>
        [1, -1].map(s =>
          mat(0.46, 0.46, 0.14, 0, 0, 0, 14)
            .rotateX(PI / 2)
            .translate(x, 0.98, s * 0.78)
        )
      ),
      '#4a5058',
      { metal: 0.6, rough: 0.4 }
    ]);
    return fondre(L);
  }
  // herbe de la butte : dessous plus sombre, plaques sèches, crête claire ; manteau blanc en hiver
  const HERBES = {
    ete: ['#35562a', '#436a2f', '#4f7634', '#66793a'],
    printemps: ['#3a612c', '#4a7633', '#588239', '#6f8a40'],
    automne: ['#5b5528', '#71652d', '#857433', '#94702e'],
    hiver: ['#8d9a9a', '#b4c0cc', '#c6d0da', '#d3dbe3']
  };
  const colline = () =>
    garde('colline' + Saison.actuelle, () => {
      // butte avec bouche de tunnel ferroviaire, ouverte vers +x
      const g = new THREE.SphereGeometry(1, 56, 20, 0, TAU, 0, PI / 2),
        p = g.attributes.position,
        verts = HERBES[Saison.actuelle],
        touffes = [[], []];
      const teinte = (x, y, z) => {
        const b = Math.sin(x * 0.9 + z * 0.5) + Math.sin(z * 1.3 - y * 1.7) + Math.sin(x * 2.3 + y * 1.1 + z * 1.9) * 0.6;
        const u = y < 0.9 ? 0 : Math.max(0, Math.min(2.99, (b + 2.2) * 0.72)),
          i = Math.floor(u);
        return new THREE.Color(verts[i]).convertSRGBToLinear().lerp(new THREE.Color(verts[i + 1]).convertSRGBToLinear(), u - i);
      };
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i),
          f = 1 + 0.16 * Math.sin(x * 5 + z * 3) + 0.1 * Math.sin(z * 9);
        const bosse = 0.22 * Math.sin(x * 23 + y * 17) * Math.sin(z * 19 - y * 13) * (1 - y * y);
        p.setXYZ(i, Math.min(1.2, x * 17 * f + bosse), y * 11 * (0.9 + f * 0.1) + bosse, z * 11 * f + bosse);
      }
      // buissons accrochés à la pente
      for (let k = 0; k < 30; k++) {
        const i = (3 + ((k * 5) % 15)) * 57 + ((k * 35) % 57),
          t = 0.3 + ((k * 7) % 10) * 0.06;
        if (p.getX(i) > 0.6 && Math.abs(p.getZ(i)) < 6.5) continue; // pas devant la bouche du tunnel
        touffes[k % 2].push(new THREE.IcosahedronGeometry(t, 1).scale(1.25, 0.8, 1).translate(p.getX(i), p.getY(i) + t * 0.2, p.getZ(i)));
      }
      g.computeVertexNormals();
      const butte = fondre([
        [g, '#ffffff', { rough: 1 }],
        [touffes[0], verts[0], { rough: 1 }],
        [touffes[1], verts[1], { rough: 1 }],
        [
          plaque(
            [
              [-5.4, -0.3],
              [-5.4, 8.6],
              [0, 9.8],
              [5.4, 8.6],
              [5.4, -0.3]
            ],
            1
          )
            .rotateY(PI / 2)
            .translate(1.6, 0, 0),
          '#bdb4a2',
          { rough: 0.95 }
        ],
        [
          plaque(
            [
              [-2.6, -0.1],
              [-2.6, 4.6],
              [-1.8, 6.6],
              [0, 7.4],
              [1.8, 6.6],
              [2.6, 4.6],
              [2.6, -0.1]
            ],
            0.1
          )
            .rotateY(PI / 2)
            .translate(2.14, 0, 0),
          '#08090b',
          { rough: 1 }
        ],
        [bloc(0.3, 0.5, 7, 2.2, 8, 0), '#e8e0cf']
      ]);
      for (let i = 0; i < p.count; i++) teinte(p.getX(i), p.getY(i), p.getZ(i)).toArray(butte.attributes.color.array, i * 3);
      return butte;
    });
  const hangar = () =>
    garde('hangar', () => {
      const P = [],
        n = 14;
      for (let k = 0; k <= n; k++) {
        const a = (PI * k) / n;
        P.push([Math.cos(a) * 10, Math.sin(a) * 7.6]);
      }
      return fondre([
        [plaque(P, 17).translate(0, 0, -9), '#ffffff', { tint: 1, rough: 0.5, metal: 0.2 }],
        [
          plaque(
            P.map(([x, y]) => [x * 0.9, y * 0.9]),
            0.2
          ).translate(0, 0, -0.42),
          '#1b2228',
          { rough: 1 }
        ],
        [
          Array.from({ length: 6 }, (_, k) =>
            plaque(
              P.map(([x, y]) => [x * 1.025, y * 1.025]),
              0.3
            ).translate(0, 0, -0.8 - k * 3.3)
          ),
          '#dfe4e7',
          { metal: 0.3 }
        ],
        [bloc(5.4, 5.6, 0.24, -11.4, 2.7, -0.1), '#dfe4e7'],
        [bloc(5.4, 5.6, 0.24, 11.4, 2.7, -0.1), '#dfe4e7'],
        [[-3, 0, 3].map(x => bloc(2.2, 0.16, 0.3, x, 6, -0.6)), '#fff1d0', { em: 2.4 }]
      ]);
    });
  const tourAero = () =>
    garde('tourAero', () =>
      fondre([
        [
          [mat(2.2, 1.7, 14, 0, 0, 0, 16), mat(1.7, 3.9, 1.6, 0, 14, 0, 16), mat(4.1, 4.1, 0.5, 0, 18.4, 0, 16)],
          COUL.blanc,
          { rough: 0.5 }
        ],
        [mat(3.3, 3.9, 2.8, 0, 15.6, 0, 16), '#274250', { rough: 0.06, metal: 0.6 }],
        [[4, 8, 12].map(y => mat(2.2 - y * 0.03, 2.2 - y * 0.03, 1.1, 0, y - 1, 0, 16)), COUL.rouge],
        [mat(0.07, 0.04, 5, 0, 18.8, 0, 6), '#d9dde0', { metal: 0.6 }],
        [boule(0.3, 0.3, 0.3, 0, 24, 0), '#ff3020', { em: 3 }],
        [bloc(1.2, 0.3, 3.4, 0, 19.6, 0), '#ff8a1f', { tour: ['y', 0, 0, 1.4] }]
      ])
    );
  const manche = () =>
    garde('manche', () =>
      fondre([
        [mat(0.09, 0.06, 7, 0, 0, 0, 8), COUL.blanc],
        [
          [0, 1, 2, 3, 4]
            .map(k =>
              k % 2
                ? null
                : mat(0.6 - k * 0.06, 0.54 - k * 0.06, 0.9, 0, 0, 0, 12)
                    .rotateZ(-PI / 2 - 0.12)
                    .translate(0.1 + k * 0.9, 6.9 - k * 0.11, 0)
            )
            .filter(Boolean),
          COUL.rouge,
          { bat: [0, 6.9, 0.14, 2.3] }
        ],
        [
          [1, 3].map(k =>
            mat(0.6 - k * 0.06, 0.54 - k * 0.06, 0.9, 0, 0, 0, 12)
              .rotateZ(-PI / 2 - 0.12)
              .translate(0.1 + k * 0.9, 6.9 - k * 0.11, 0)
          ),
          COUL.blanc,
          { bat: [0, 6.9, 0.14, 2.3] }
        ]
      ])
    );
  const aqua = () =>
    garde('aqua', () => {
      // toboggans, bassins, cocotiers en plastique
      const L = [],
        C = [COUL.rose, COUL.jaune, COUL.vert, '#8a4bff'];
      L.push([bloc(56, 0.16, 34, 0, -0.06, -18), '#e9dcc0', { rough: 0.95 }]);
      for (const [x, z, a, b] of [
        [-15, -9, 10, 5.5],
        [13, -8, 12, 5]
      ])
        L.push(
          [
            mat(1, 1, 0.5, 0, -0.05, 0, 36)
              .scale(a + 0.5, 1, b + 0.5)
              .translate(x, 0, z),
            '#f4f6f7'
          ],
          [mat(1, 1, 0.1, 0, 0.4, 0, 36).scale(a, 1, b).translate(x, 0, z), '#19b3e6', { rough: 0.05, em: 0.22 }]
        );
      // tour d'accès
      for (const [x, z] of [
        [-3, -27],
        [3, -27],
        [-3, -33],
        [3, -33]
      ])
        L.push([mat(0.28, 0.28, 15, x, 0, z, 10), COUL.blanc]);
      for (const y of [5, 9.5, 14])
        L.push(
          [bloc(7.6, 0.3, 7.6, 0, y, -30), COUL.bleu],
          [[1, -1].flatMap(s => [bloc(7.6, 0.9, 0.1, 0, y + 0.7, -30 + s * 3.7), bloc(0.1, 0.9, 7.6, s * 3.7, y + 0.7, -30)]), COUL.jaune]
        );
      L.push([mat(6.2, 0.3, 3.6, 0, 16.6, -30, 8), COUL.rouge]);
      for (let k = 0; k < 28; k++)
        L.push([bloc(1.6, 0.16, 0.5, 5 + (k % 14) * 0.1, k * 0.5 + 0.2, -26 - (k % 14) * 0.55 + (k > 13 ? 0 : 0)), '#c3ccd2']);
      const glisse = (pts, r, c) => {
        const cur = new THREE.CatmullRomCurve3(pts.map(p => v3(...p))),
          n = pts.length * 9;
        for (let k = 0; k < 6; k++) {
          const sub = [];
          for (let j = 0; j <= 8; j++) sub.push(cur.getPoint((k + j / 8) / 6));
          L.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sub), Math.ceil(n / 6), r, 12), k % 2 ? c : '#ffffff', { rough: 0.2 }]);
        }
        for (let k = 1; k < 8; k++) {
          const q = cur.getPoint(k / 8.3);
          if (q.y > 2) L.push([mat(0.16, 0.16, q.y, q.x, 0, q.z, 8), '#dfe4e7']);
        }
      };
      glisse(
        [
          [-3.5, 14.6, -30],
          [-9, 13, -29],
          [-19, 11, -24],
          [-22, 9, -17],
          [-15, 7.4, -13],
          [-8, 6, -17],
          [-12, 4.2, -23],
          [-20, 2.6, -20],
          [-19, 1.2, -12]
        ],
        0.95,
        C[0]
      );
      glisse(
        [
          [3.5, 14.6, -31],
          [11, 12.8, -32],
          [21, 10.6, -28],
          [24, 8.6, -20],
          [17, 6.8, -16],
          [9, 5.2, -19],
          [12, 3.4, -25],
          [20, 2.2, -22],
          [18, 1.2, -11]
        ],
        0.95,
        C[2]
      );
      glisse(
        [
          [0, 10, -26],
          [1, 8.6, -21],
          [2, 5, -17],
          [4, 2.4, -14],
          [6, 1.1, -9]
        ],
        1.05,
        C[1]
      );
      for (const [x, z] of [
        [-26, -4],
        [-1, -4.5],
        [26, -5],
        [27, -30],
        [-27, -32]
      ]) {
        L.push([mat(0.3, 0.2, 5.5, x, 0, z, 8), '#c99a5b']);
        for (let k = 0; k < 8; k++)
          L.push([
            boule(1.9, 0.12, 0.42, 0, 0, 0, 8, 5)
              .translate(1.6, 0, 0)
              .rotateZ(-0.35)
              .rotateY(k * 0.785)
              .translate(x, 5.6, z),
            COUL.vert
          ]);
      }
      for (const [x, z, c] of [
        [-24, -1.5, 0],
        [-6, -1.5, 1],
        [3, -1.5, 2],
        [25, -1.2, 3]
      ])
        L.push(
          [mat(0.05, 0.05, 2.5, x, 0, z, 6), '#ffffff'],
          [mat(1.7, 0.1, 0.7, x, 2.2, z, 12), C[c]],
          [bloc(0.8, 0.2, 2, x + 1.1, 0.3, z), '#ffffff']
        );
      // seau géant qui bascule
      L.push(
        [[1, -1].map(s => mat(0.2, 0.2, 9, -28 + s * 2.4, 0, -20, 8)), COUL.rouge],
        [mat(1.2, 1.9, 2.8, -28, 6.8, -20, 16), COUL.jaune, { bat: [-28, 8.8, 0.5, 1.1] }]
      );
      return fondre(L);
    });
  const ferme = () =>
    garde('ferme', () => {
      const L = [];
      L.push(
        [
          [
            bloc(16, 6, 10, 0, 2.9, -14),
            plaque(
              [
                [-5, 0],
                [5, 0],
                [3.4, 3.2],
                [0, 4.8],
                [-3.4, 3.2]
              ],
              16
            )
              .rotateY(PI / 2)
              .translate(0, 5.9, -14)
          ],
          '#b5301c',
          { rough: 0.8 }
        ],
        [
          [
            bloc(16.8, 0.3, 0.3, 0, 5.9, -8.9),
            bloc(4.4, 0.2, 0.16, 0, 4.7, -8.92),
            bloc(0.2, 4.7, 0.16, -2.2, 2.4, -8.92),
            bloc(0.2, 4.7, 0.16, 2.2, 2.4, -8.92),
            new THREE.BoxGeometry(0.2, 6.3, 0.1).rotateZ(0.75).translate(0, 2.4, -8.9),
            new THREE.BoxGeometry(0.2, 6.3, 0.1).rotateZ(-0.75).translate(0, 2.4, -8.9)
          ],
          '#f4f1e8'
        ],
        [
          [1, -1].map(s => new THREE.BoxGeometry(17, 0.24, 3.6).rotateX(s * 1.1).translate(0, 7.6, -14 + s * 4.35)),
          '#5a6068',
          { rough: 0.5 }
        ],
        [
          [1, -1].map(s => new THREE.BoxGeometry(17, 0.24, 3.9).rotateX(s * 0.44).translate(0, 10, -14 + s * 1.75)),
          '#5a6068',
          { rough: 0.5 }
        ]
      );
      const planches = [],
        nervures = [],
        blanc = [],
        verre = [];
      for (let k = 0; k <= 26; k++) {
        const x = -8 + (k * 16) / 26;
        if (Math.abs(x) > 2.3) planches.push(bloc(0.07, 5.9, 0.07, x, 2.9, -8.98));
        planches.push(bloc(0.07, 5.9, 0.07, x, 2.9, -19.02));
      }
      for (let k = 0; k <= 16; k++) for (const x of [-8.03, 8.03]) planches.push(bloc(0.07, k % 16 ? 6 + 4.4 * (1 - Math.abs(k - 8) / 8) : 6, 0.07, x, (k % 16 ? 6 + 4.4 * (1 - Math.abs(k - 8) / 8) : 6) / 2, -19 + (k * 10) / 16));
      for (let k = 0; k <= 20; k++)
        for (const s of [1, -1]) {
          const x = -8.45 + k * 0.845;
          nervures.push(new THREE.BoxGeometry(0.07, 0.1, 3.6).rotateX(s * 1.1).translate(x, 7.68, -14 + s * 4.48), new THREE.BoxGeometry(0.07, 0.1, 3.9).rotateX(s * 0.44).translate(x, 10.14, -14 + s * 1.8));
        }
      for (const x of [-5.6, 5.6]) {
        verre.push(bloc(1.3, 1.3, 0.06, x, 3, -8.96));
        blanc.push(...[-0.7, 0.7].map(a => bloc(0.14, 1.54, 0.12, x + a, 3, -8.92)), ...[-0.7, 0, 0.7].map(b => bloc(1.4, b ? 0.14 : 0.07, 0.12, x, 3 + b, -8.92)), bloc(0.07, 1.3, 0.1, x, 3, -8.92));
      }
      for (const x of [-8.02, 8.02]) for (const z of [-9.02, -18.98]) blanc.push(bloc(0.26, 5.9, 0.26, x, 2.9, z));
      for (const x of [-8.06, 8.06]) {
        verre.push(bloc(0.06, 1.5, 1.6, x, 7.6, -14));
        blanc.push(...[-0.85, 0.85].map(a => bloc(0.12, 1.8, 0.14, x, 7.6, -14 + a)), ...[-0.85, 0.85].map(b => bloc(0.12, 0.14, 1.8, x, 7.6 + b, -14)));
      }
      L.push(
        [planches, '#96260f', { rough: 0.85 }],
        [nervures, '#737b84', { rough: 0.45, metal: 0.3 }],
        [verre, '#22303a', { rough: 0.15, metal: 0.3 }],
        [blanc, '#f4f1e8', { rough: 0.7 }],
        [[bloc(16.3, 0.7, 10.3, 0, 0.1, -14)], '#a39c8d', { rough: 0.95 }],
        [[-4, 4].map(x => mat(0.5, 0.42, 0.8, x, 11.1, -14, 10)), '#aab2b8', { metal: 0.5, rough: 0.4 }],
        [[-4, 4].map(x => mat(0.02, 0.62, 0.45, x, 11.9, -14, 10)), '#8f99a1', { metal: 0.5, rough: 0.4 }],
        // échelles des silos et goulotte
        [[
          ...[[12, 13], [17, 10.5]].flatMap(([x, h]) => [barre([x - 0.25, 0, -13.55], [x - 0.25, h, -13.55], 0.035, 5), barre([x + 0.25, 0, -13.55], [x + 0.25, h, -13.55], 0.035, 5), ...Array.from({ length: Math.floor(h / 0.5) }, (_, k) => bloc(0.5, 0.04, 0.04, x, 0.4 + k * 0.5, -13.55))]),
          barre([12, 14.6, -16], [17, 12.1, -16], 0.16, 8),
          barre([12, 14.6, -16], [8.6, 10.2, -15], 0.16, 8)
        ], '#9aa4ab', { metal: 0.5, rough: 0.45 }],
        [[mat(2.7, 2.7, 0.5, 12, -0.2, -16, 20), mat(2.7, 2.7, 0.5, 17, -0.2, -16, 20)], '#b4b0a6', { rough: 0.95 }]
      );
      for (const [x, h] of [
        [12, 13],
        [17, 10.5]
      ])
        L.push(
          [mat(2.3, 2.3, h, x, 0, -16, 20), '#d3d8dc', { metal: 0.5, rough: 0.35 }],
          [boule(2.3, 1.7, 2.3, x, h, -16, 20, 10), '#aab2b8', { metal: 0.5, rough: 0.3 }],
          [Array.from({ length: Math.floor(h / 0.65) }, (_, k) => new THREE.CylinderGeometry(2.36, 2.36, 0.16, 16, 1, true).translate(x, 0.53 + k * 0.65, -16)), '#b3bac0', { metal: 0.5, rough: 0.4 }]
        );
      // tracteur
      L.push(
        [[bloc(2.4, 1, 1.2, -9.4, 1.5, -4), bloc(1.5, 0.3, 1.7, -11.4, 1.6, -4)], '#1d7a4c', { rough: 0.35 }],
        [
          [
            bloc(1.5, 0.12, 1.7, -11.3, 3.2, -4),
            ...[
              [-12, 0.75],
              [-12, -0.75],
              [-10.6, 0.75],
              [-10.6, -0.75]
            ].map(([x, z]) => mat(0.05, 0.05, 1.6, x, 1.6, -4 + z, 6))
          ],
          '#2a3138'
        ],
        [mat(0.07, 0.07, 1, -8.8, 2, -3.7, 8), '#2a3138'],
        [
          [
            [-11.4, 1.05, 1.05],
            [-11.4, 1.05, -1.05],
            [-8.8, 0.65, 0.85],
            [-8.8, 0.65, -0.85]
          ].map(([x, R, z]) =>
            mat(R, R, 0.5, 0, -0.25, 0, 18)
              .rotateX(PI / 2)
              .translate(x, R, -4 + z)
          ),
          '#1a1c1f',
          { rough: 0.9 }
        ],
        [
          [
            [-11.4, 0.5, 1.05, 1.05],
            [-11.4, 0.5, -1.05, 1.05],
            [-8.8, 0.3, 0.85, 0.65],
            [-8.8, 0.3, -0.85, 0.65]
          ].map(([x, R, z, y]) =>
            mat(R, R, 0.54, 0, -0.27, 0, 14)
              .rotateX(PI / 2)
              .translate(x, y, -4 + z)
          ),
          COUL.jaune
        ]
      );
      return fondre(L);
    });
  const meule = () =>
    garde('meule', () =>
      fondre([
        [
          mat(0.95, 0.95, 1.5, 0, -0.75, 0, 18)
            .rotateX(PI / 2)
            .translate(0, 0.85, 0),
          '#d9b04a',
          { rough: 1 }
        ],
        [[0.4, 0.7].map(R => new THREE.TorusGeometry(R, 0.03, 4, 16).translate(0, 0.85, 0.76)), '#a37c2a']
      ])
    );
  const face = (pts, z = 0) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(q => new THREE.Vector2(...q)))).translate(0, 0, z);
  const tournesol = () =>
    garde('tournesol', () => {
      // léger : des centaines par champ
      const P = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        P.push([Math.cos(a) * 0.19, Math.sin(a) * 0.19], [Math.cos(a + 0.39) * 0.44, Math.sin(a + 0.39) * 0.44]);
      }
      const tete = g => g.rotateX(-0.35).translate(0, 1.85, 0.08);
      return fondre([
        [new THREE.CylinderGeometry(0.03, 0.04, 1.8, 3, 1, true).translate(0, 0.9, 0), '#4d7f2a'],
        [tete(face(P)), '#ffc21a', { rough: 0.7, em: 0.08 }],
        [tete(new THREE.CircleGeometry(0.21, 7).translate(0, 0, 0.03)), '#4a2c14'],
        [
          [
            [1, 0.75],
            [-1, 1.1],
            [1, 1.35]
          ].map(([s, y]) =>
            face([
              [0, 0],
              [s * 0.25, 0.12],
              [s * 0.52, 0.02],
              [s * 0.25, -0.08]
            ])
              .rotateX(-0.9)
              .translate(0, y, 0)
          ),
          '#5c9433'
        ]
      ]);
    });
  const touffeLavande = () =>
    garde('lavande', () => {
      const L = [[boule(0.8, 0.34, 0.42, 0, 0.22, 0, 6, 3), '#6d8a5a', { rough: 1 }]],
        e = [];
      for (let k = 0; k < 12; k++) {
        const x = -0.72 + k * 0.13,
          z = ((k % 3) - 1) * 0.2,
          h = 0.55 + ((k * 7) % 5) * 0.06;
        e.push(new THREE.ConeGeometry(0.07, 0.42, 4, 1, true).translate(x, h + 0.12, z));
      }
      L.push([e, '#ffffff', { tint: 1, rough: 0.8, em: 0.05 }]);
      return fondre(L);
    });
  const voileBord = () =>
    garde('voileBord', () =>
      fondre([
        [mat(0.045, 0.03, 4.6, 0, 0, 0, 6), '#e3e9ec', { metal: 0.5, rough: 0.3 }],
        [
          plaque(
            [
              [0.05, 0.9],
              [0.75, 1],
              [0.95, 2.2],
              [0.85, 3.4],
              [0.4, 4.3],
              [0.05, 4.6]
            ],
            0.02
          ),
          '#ffffff',
          { tint: 1, rough: 0.6, bat: [0, 0, 0.035, 4.2] }
        ],
        [mat(0.28, 0.26, 0.12, 0, -0.05, 0, 8), '#2a3138']
      ])
    );
  const balise = () =>
    garde('balise', () =>
      fondre([
        [bloc(0.16, 0.5, 0.14, 0, 0.25, 0), '#15181c', { rough: 0.5 }],
        [[bloc(0.2, 0.3, 0.05, 0, 0.3, 0.07), bloc(0.2, 0.3, 0.05, 0, 0.3, -0.07)], '#ffffff', { tint: 1, em: 1.5 }]
      ])
    );

  // Course en ligne : retire des maillages déjà posés les triangles tendus entre les deux bouts de la route
  Decor.sansEtirement = (grp, max = 11) =>
    grp.children.forEach(m => {
      if (!m.isMesh || m.isInstancedMesh || (m.userData.part !== 'route' && m.userData.part !== undefined)) return;
      const g = m.geometry,
        p = g.attributes.position.array,
        I = g.index && g.index.array;
      if (!I || !g.attributes.aux) return;
      const K = [],
        R = max * max,
        loin = (a, b) => {
          const x = p[a * 3] - p[b * 3],
            z = p[a * 3 + 2] - p[b * 3 + 2];
          return x * x + z * z > R;
        };
      for (let i = 0; i < I.length; i += 3) if (loin(I[i], I[i + 1]) || loin(I[i + 1], I[i + 2])) K.push(i);
      if (!K.length || K.length > I.length / 6) return;
      const N = new Uint32Array(I.length - K.length * 3);
      let k = 0,
        j = 0;
      for (let i = 0; i < I.length; i += 3) {
        if (K[j] === i) {
          j++;
          continue;
        }
        N[k++] = I[i];
        N[k++] = I[i + 1];
        N[k++] = I[i + 2];
      }
      g.setIndex(new THREE.BufferAttribute(N, 1));
    });

  /* Les modèles répétés ne passent dans la carte d'ombre que si un exemplaire est à moins de 95 m d'une caméra : un appel
     de moins par modèle lointain. Ne touche que les morceaux du stade et du col écrits ici. */
  const ombresProches = ctx => {
    let liste = null,
      vu = -1;
    const caches = []; // petits lots du paddock et des tribunes : éteints s'ils sont loin ou derrière
    for (const m of ctx.grp.children) {
      if (!m.isInstancedMesh || m.count > 60 || m.userData.mobile || m.userData.gere || !['tribunes', 'paddock'].includes(m.userData.part))
        continue;
      const g = m.geometry,
        M = m.instanceMatrix.array,
        L = [];
      if (!g.boundingSphere) g.computeBoundingSphere();
      for (let i = 0; i < m.count; i++) L.push([M[i * 16 + 12], M[i * 16 + 14]]);
      const R = g.boundingSphere.radius + g.boundingSphere.center.length();
      caches.push([m, L, R * 1.2 + 3, 240 + R * 18]);
    }
    const { tick, cameras, grp } = ctx,
      MIENS = ['tribunes', 'paddock', 'terrain', 'decor'];
    tick(t => {
      if (t < vu && t > vu - 1) return;
      vu = t + 0.2;
      const c = cameras();
      liste ||= grp.children.filter(
        m => m.isInstancedMesh && m.castShadow && MIENS.includes(m.userData.part) && !(ctx.S.lots || []).some(l => l[0] === m)
      );
      for (const [m, L, R, d] of caches) m.visible = L.some(([x, z]) => c.some(q => Math.hypot(x - q.x, z - q.z) < d) && ctx.vu(x, -z, R));
      for (const m of liste) {
        const g = m.geometry,
          M = m.instanceMatrix.array;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const R = g.boundingSphere.radius + g.boundingSphere.center.length() + 95;
        let ok = false;
        for (let i = 0; i < m.count && !ok; i++)
          for (const q of c) if (Math.hypot(M[i * 16 + 12] - q.x, M[i * 16 + 14] - q.z) < R) ok = true;
        m.castShadow = ok;
      }
    });
  };
  Decor.part('stade', 'ombres', 96, ombresProches);
  Decor.part('touge', 'ombres', 96, ombresProches);

  /* ---------- pose ---------- */
  Decor.part('stade', 'moments', 12, function* (ctx) {
    if (ctx.T.open) Decor.sansEtirement(ctx.grp);
    const { T, HW, S, r, at, lin, add, many, occupy, libre, tick, curve, cameras } = ctx,
      N = T.N,
      loin = Flore.voisinage(T),
      SOL = -0.12,
      fin = T.open ? T.fin : N,
      uni = lin('#ffffff'),
      mod = i => ((i % N) + N) % N,
      vif = ['#e03a1c', '#ffd200', '#1573c9', '#12a37a', '#ff4f8b', '#8a4bff', '#ff8a1f'].map(lin);
    const [AX, AY, AZ] = ['cFog', 'cMid', 'cHor'].map(k => AIR[k].value);
    AX.copy(lin(ctx.TH.fog[0]));
    AY.copy(lin(ctx.TH.sky[1]));
    AZ.copy(lin(ctx.TH.sky[2]));
    if (!bruitT) textureBruit();
    if (Decor.souffle()) yield; const bord = (S.bord = [new Uint8Array(N), new Uint8Array(N)]),
      dessus = T.enAir ? T.enAir.slice() : new Uint8Array(N); // places prises au bord gauche, au bord droit, au-dessus de la route (là où elle est en l'air, rien ne l'enjambe)
    const prendre = (a, b, c) => {
      for (let i = Math.floor(a); i <= b; i++) {
        if (c >= 0) bord[0][mod(i)] = 1;
        if (c <= 0) bord[1][mod(i)] = 1;
      }
    };
    const droit = (a, b, k) => {
      for (let i = Math.floor(a); i <= b; i += 3) if (Math.abs(T.K[mod(i)]) > k) return false;
      return true;
    };
    const p0 = at(52),
      depart = (x, y) => {
        const u = x - p0.x,
          v = y - p0.y,
          c = Math.cos(p0.h),
          d = Math.sin(p0.h),
          l = v * c - u * d;
        return Math.abs(u * c + v * d) < 92 && l > -HW - 36 && l < HW + 56;
      };
    const lieux = [],
      proches = []; // objets cachés au loin : [mesh, x, y, distance]
    // position interpolée sur la piste
    const pos = (u, off) => {
      const i = Math.floor(u),
        f = u - i,
        a = at(i, off),
        b = at(i + 1, off);
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: 0,
        h: a.h + Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)) * f
      };
    };
    const poser = (g, q, o = {}, dist = 420) => {
      const m = add(g, matiere(), { cast: o.cast, noRecv: o.noRecv });
      m.position.set(q.x, q.z ?? SOL, -q.y);
      m.rotation.y = q.h;
      proches.push([m, q.x, q.y, dist]);
      return m;
    };
    // Petits lots : éteints quand aucun exemplaire n'est à portée et devant une caméra (les gros lots sont triés par tri.js)
    const lots = [],
      instances = (g, L, o = {}) => {
        if (!L.length) return null;
        const m = many(
          g,
          matiere(1),
          L.map(q => ({ ...q, c: q.c || uni })),
          o
        );
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (L.length < 60) lots.push([m, L, g.boundingSphere.radius * 1.4 + 4, Math.min(o.dist || 280, 50 + g.boundingSphere.radius * 28)]);
        return m;
      };
    const textes = { p: [], u: [], i: [] },
      dalles = { p: [], u: [], i: [], t: [] };
    // Rectangle dans un repère local ; q = objet posé, face tournée de ry autour de y
    function rect(B, q, x, y, z, ry, l, h, uv, teinte) {
      const b = B.p.length / 3,
        C = Math.cos(q.h),
        Z = Math.sin(q.h),
        c = Math.cos(ry),
        s = Math.sin(ry);
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ]) {
        const X = x + (c * u * l) / 2,
          W = z - (s * u * l) / 2;
        B.p.push(q.x + X * C + W * Z, (q.z ?? SOL) + y + (v * h) / 2, -(q.y + X * Z - W * C));
        B.u.push(u < 0 ? uv[0] : uv[2], v < 0 ? uv[1] : uv[3]);
        if (teinte) B.t.push(teinte.r, teinte.g, teinte.b);
      }
      B.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const texte = (mot, q, x, y, z, ry, l, h = l / 4) => {
      const k = TEXTE[mot],
        a = (k >> 3) / 2,
        b = 1 - ((k & 7) + 1) / 8;
      rect(textes, q, x, y, z, ry, l, h, [a + 0.002, b + 0.003, a + 0.498, b + 0.122]);
    };
    const sur = (q, x, z, y = 0, dh = 0, plus) => ({
      x: q.x + x * Math.cos(q.h) + z * Math.sin(q.h),
      y: q.y + x * Math.sin(q.h) - z * Math.cos(q.h),
      z: SOL + y,
      h: q.h + dh,
      ...plus
    });
    const FACE = -PI / 2; // texte lu par les pilotes qui arrivent : sa face regarde -x

    /* ----- terrain libre au bord de la route ----- */
    function terrain(s, c, av, l, d) {
      const a = at(s, c * (HW + av)),
        h = c > 0 ? a.h : a.h + PI,
        q = { s, c, x: a.x, y: a.y, z: SOL, h, l, d };
      const nx = Math.ceil(l / 9),
        nz = Math.ceil(d / 9);
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= nz; j++) {
          const p = sur(q, (i / nx - 0.5) * l, (-j / nz) * d);
          if (!loin(p.x, p.y, HW + av - 1.4) || !libre(p.x, p.y, 2) || depart(p.x, p.y)) return null;
        }
      return q;
    }
    function reserver(q, marge = 0) {
      const n = Math.max(1, Math.round(q.l / 13)),
        m = Math.max(1, Math.round(q.d / 13));
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const p = sur(q, ((i + 0.5) / n - 0.5) * q.l, (-(j + 0.5) / m) * q.d);
          occupy(p.x, p.y, Math.max(q.l / n, q.d / m) * 0.62 + marge);
        }
      return q;
    }
    function chercher(f, av, l, d, o = {}) {
      // le plus près possible de la fraction f du parcours, d'un côté ou de l'autre
      const s0 = 210 + f * (fin - 330);
      for (let k = 0; k < (o.portee || 260); k += 9)
        for (const e of k ? [k, -k] : [0]) {
          const s = s0 + e;
          if (s < 190 || s > fin - 60 || (o.droit && !droit(s - l / 2, s + l / 2, o.droit))) continue;
          for (const c of o.cotes || (r() < 0.5 ? [1, -1] : [-1, 1])) {
            const q = terrain(Math.round(s), c, av, l, d);
            if (q) {
              reserver(q);
              if (World.log) lieux.push(o.nom + ':' + q.s + (c > 0 ? 'G' : 'D'));
              return q;
            }
          }
        }
      return null;
    }

    /* ----- 1. départ, arrivée, secteurs ----- */
    const confettis = [],
      damiers = [];
    const canon = (q, x, y, z, dx, dy, dz, n) => {
      const p = sur(q, x, z),
        a = sur({ ...q, x: 0, y: 0 }, dx, dz);
      for (let k = 0; k < n; k++) confettis.push([p.x, y, -p.y, a.x, dy, -a.y]);
    };
    {
      const a = { ...at(0), z: 0 };
      texte('DÉPART', a, -1.9, 11.1, 0, FACE, 8.4);
    }
    if (T.open) {
      const s = T.fin,
        a = { ...at(s), z: 0 };
      prendre(s - 5, s + 5, 0);
      for (let i = s - 40; i < s + 40; i++) dessus[mod(i)] = 1;
      poser(grandeArrivee(HW), a, { cast: 1 }, 1600);
      texte('ARRIVÉE', a, -1.33, 9.7, 0, FACE, 11.6, 2.9);
      texte('ARRIVÉE', a, 1.33, 9.7, 0, -FACE, 11.6, 2.9);
      for (const c of [1, -1]) {
        const p = at(s, c * (HW + 4.4));
        occupy(p.x, p.y, 4.4);
        canon(a, 0, 1.6, c * (HW + 1.6), 0, 13, -c * 6, 320);
      }
      damiers.push([s, 8]);
      for (const d of [-60, -30])
        for (const c of [1, -1]) {
          const q = { ...at(s + d, c * (HW + 3)), z: SOL, c: vif[d === -30 ? 0 : 1] };
          canon({ ...q, h: at(s + d).h }, 0, 1, 0, 1, 11, c * 3.5, 130);
        }
      // podium géant et mascotte juste après la ligne
      for (const c of [1, -1]) {
        const q = terrain(s + 34, c, 9, 24, 14);
        if (q && Decor.stade) {
          reserver(q);
          const A = new Decor.stade.Atelier();
          Decor.stade.podium(A);
          const m = add(A.fin(), Decor.matter(), { cast: 1 });
          m.position.set(q.x, SOL, -q.y);
          m.position.add(v3(-Math.sin(q.h) * 6, 0, -Math.cos(q.h) * 6));
          m.rotation.y = q.h;
          proches.push([m, q.x, q.y, 500]);
          for (const [x, y, kc] of [
            [0, 1.9, 0],
            [-2.4, 1.55, 1],
            [2.4, 1.3, 2]
          ])
            S.people.push({ ...sur(q, x, -5.7, y - SOL, -PI / 2), kind: 'debout', c: vif[kc] });
          for (let k = 0; k < 26; k++)
            S.people.push({ ...sur(q, (r() - 0.5) * 20, -0.4 - r() * 2.6, 0.1, PI / 2 + (r() - 0.5) * 0.5), kind: 'debout' });
          break;
        }
      }
      // les deux bouts de la route
      const camions = [];
      for (const [i, sens] of [
        [T.coupe, 1],
        [mod(T.coupe + 1), -1]
      ]) {
        const b = at(i),
          h = b.h + (sens < 0 ? PI : 0),
          D = HW + 2.2, // hors d'atteinte : les murs laissent dépasser la voiture d'une demi-largeur de route
          q = { x: b.x + Math.cos(h) * D, y: b.y + Math.sin(h) * D, z: 0, h };
        poser(boutPiste(HW), q, { cast: 1 }, 600);
        texte('FIN DE PISTE', q, 3.44, 5, 0, FACE, 9, 2.1);
        for (let k = 0; k < 3; k++) {
          const p = { ...sur(q, 14 + k * 1.5, (k - 1) * 6.2), z: -0.05, h: h + PI / 2 + (k - 1) * 0.06, c: vif[k] };
          camions.push(p);
        }
        for (let k = 0; k < 9; k++) {
          const p = sur(q, 4 + (k % 3) * 13, (((k / 3) | 0) - 1) * 9);
          occupy(p.x, p.y, 7);
        }
      }
      if (Decor.stade) many(Decor.stade.camion(), Decor.matter(), camions, { cast: 1, recv: 1 });
    }
    const sect = [];
    [1, 2].forEach(k => {
      let s = Math.round((fin * k) / 3);
      for (let e = 0; e < 40 && Math.abs(curve(mod(s))) > 0.02; e++) s += 2;
      const a = { ...at(s), z: 0, c: vif[k === 1 ? 2 : 5] };
      let ok = 1;
      for (const c of [1, -1]) {
        const p = at(s, c * (HW + 2));
        if (!loin(p.x, p.y, HW + 1.2)) ok = 0;
      }
      if (!ok) return;
      sect.push(a);
      prendre(s - 3, s + 3, 0);
      for (let i = s - 26; i < s + 26; i++) dessus[mod(i)] = 1;
      texte('SECTEUR ' + k, a, -0.27, 7.9, 0, FACE, 5.6, 1.4);
      texte('SECTEUR ' + k, a, 0.27, 7.9, 0, -FACE, 5.6, 1.4);
    });
    instances(portiqueSecteur(HW), sect, { cast: 1 });

    /* ----- 2. au-dessus de la route ----- */
    const anneaux = [],
      cerceaux = [],
      portails = [],
      ecransP = [],
      arches = [];
    const voies = {
      tunnel: {
        l: 84,
        k: 0.011,
        f: s => {
          const n = 20,
            neons = [0, 6, 2, 4].map(k => vif[k]);
          (T.toits ||= {})['tunnel' + s] = [s - 42, s + 42, 7.3]; // plafond, pour les caméras
          for (let k = 0; k < n; k++) {
            const q = { ...pos(s - 40 + k * 4 + 2, 0), z: 0, c: neons[(k >> 1) % 4] };
            anneaux.push(q);
            if (k % 2) for (const c of [1, -1]) texte(SPONSORS[(k >> 1) % 6], q, 0, 2.3, c * (HW + 1.18), c > 0 ? PI : 0, 3.9, 1.28);
          }
          for (const e of [-40, 40]) {
            const q = { ...pos(s + e, 0), z: 0, h: at(s + e).h };
            portails.push(q);
            texte(e < 0 ? 'NE CLIGNE PAS' : 'À FOND !', q, -1.3, 10.35, 0, FACE, 7, 1.5);
          }
        }
      },
      cerceaux: {
        l: 190,
        k: 0.006,
        f: s => {
          for (let k = 0; k < 13; k++) cerceaux.push({ ...at(s - 90 + k * 15), z: 0, c: vif[[0, 6, 1, 3, 2, 5, 4][k % 7]] });
        }
      },
      passerelle: {
        l: 26,
        k: 0.012,
        f: s => {
          const q = { ...at(s), z: 0 };
          poser(passerelle(HW), q, { cast: 1 });
          for (const f of [1, -1]) {
            texte('GHOSTLINE', q, f * 2.6, 7.92, 0, f * -FACE, 5, 1.1);
            for (const z of [-1, 1]) texte(SPONSORS[z > 0 ? 0 : 3], q, f * 2.6, 7.92, z * 7, f * -FACE, 5, 1.1);
          }
          for (let k = 0; k < 46; k++) {
            const p = sur(q, (k % 2 ? -1 : 1) * (1.75 - r() * 0.5), -HW - 4 + ((k + r()) / 46) * (2 * HW + 8));
            S.people.push({ ...p, z: 7.36, h: q.h + (k % 2 ? PI : 0) + (r() - 0.5) * 0.4, kind: 'debout' });
          }
          canon(q, -2, 11, 5, -4, 3, 0, 70);
          canon(q, -2, 11, -5, -4, 3, 0, 70);
        }
      },
      ecrans: {
        l: 22,
        k: 0.012,
        f: s => {
          const q = { ...at(s), z: 0 };
          ecransP.push(q);
          for (const [z, w, k] of [
            [-7.3, 6.4, 0],
            [0, 7, 6],
            [7.3, 6.4, 2]
          ])
            rect(dalles, q, 0.02, 11.2, z, FACE, w, 4.4, [0, 0, 1, 1], vif[k]);
          texte('GHOSTLINE', q, -0.75, 7.9, 0, FACE, 5.2, 1.2);
        }
      },
      gonflable: {
        l: 18,
        k: 0.014,
        f: s => {
          const q = { ...at(s), z: 0 };
          arches.push(q);
          texte('FIZZ ZOUM', q, -1.42, 9.75, 0, FACE, 8, 1.5);
        }
      }
    };
    const ordre = ['ecrans', 'tunnel', 'gonflable', 'passerelle', 'cerceaux'],
      vus = {};
    let tour = 0;
    const peut = (s, v) => {
      if (s - v.l / 2 < 215 || s + v.l / 2 > fin - 75 || !droit(s - v.l / 2, s + v.l / 2, v.k)) return false;
      for (let i = -v.l / 2 - 8; i <= v.l / 2 + 8; i += 4) {
        if (dessus[mod(s + i)]) return false;
        for (const c of [1, -1]) {
          const p = at(s + i, c * (HW + 5));
          if (!loin(p.x, p.y, HW + 3.6)) return false;
          if (v !== voies.cerceaux && !libre(p.x, p.y, 1.8)) return false;
        }
      }
      return true;
    };
    for (let s0 = 290; s0 < fin - 110; s0 += 270) {
      if (Decor.souffle()) yield; const L = ordre
        .slice()
        .sort((a, b) => (vus[a] || 0) - (vus[b] || 0) || ((ordre.indexOf(a) - tour + 10) % 5) - ((ordre.indexOf(b) - tour + 10) % 5));
      let fait = 0;
      for (const nom of L) {
        const v = voies[nom];
        for (let k = 0; k <= 110 && !fait; k += 6)
          for (const e of k ? [k, -k] : [0]) {
            const s = Math.round(s0 + e);
            if (fait || !peut(s, v)) continue;
            v.f(s);
            fait = 1;
            vus[nom] = (vus[nom] || 0) + 1;
            lieux.push(nom + ':' + s);
            for (let i = -v.l / 2; i <= v.l / 2; i++) dessus[mod(s + i)] = 1;
            if (nom === 'cerceaux') for (let j = 0; j < 13; j++) prendre(s - 91 + j * 15, s - 89 + j * 15, 0);
            else prendre(s - v.l / 2, s + v.l / 2, 0);
            if (nom !== 'cerceaux')
              for (let i = -v.l / 2; i <= v.l / 2; i += 7)
                for (const c of [1, -1]) {
                  const p = at(s + i, c * (HW + 4));
                  occupy(p.x, p.y, 3.6);
                }
          }
        if (fait) break;
      }
      tour++;
    }
    if (Decor.souffle()) yield; instances(anneauTunnel(HW), anneaux, { cast: 1, recv: 1, dist: 480 });
    instances(portailTunnel(HW), portails, { cast: 1, dist: 480 });
    instances(cerceau(HW), cerceaux, { dist: 900 });
    if (Decor.souffle()) yield; instances(portiqueEcrans(HW), ecransP, { cast: 1, dist: 900 });
    if (Decor.souffle()) yield; instances(archeGonflable(HW), arches, { cast: 1, recv: 1, dist: 480 });

    /* ----- 3. au bord de la route ----- */
    if (Decor.souffle()) yield; const maisons = [],
      murs = ['#f3e6cc', '#ffffff', '#f0cfa0', '#e8b98a', '#dfe6ea', '#f5dcd0'].map(lin),
      voiliers = [],
      canards = [],
      dansent = [],
      avions = [],
      hangars = [],
      meules = [],
      eol = [],
      plages = [];
    const eaux = { p: [], i: [] },
      sols = { p: [], c: [], i: [], u: [] };
    const nappeSol = (q, x0, x1, z0, z1, col, y = 0.05, u = 0) => {
      const b = sols.p.length / 3,
        c = lin(col),
        w = x1 - x0,
        d = z1 - z0;
      for (const [x, z] of [
        [x0, z1],
        [x1, z1],
        [x1, z0],
        [x0, z0]
      ]) {
        const p = sur(q, x, z);
        sols.p.push(p.x, SOL + y, -p.y);
        sols.c.push(c.r, c.g, c.b);
        sols.u.push(u ? (x - x0) / 40 : 0, u ? (z - z0) / 5.2 : 0);
      }
      sols.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    trainRapide();
    if (Decor.souffle()) yield; const longue = N > 2200,
      deux = longue ? 2 : 1;
    for (let v = 0; v < deux; v++) {
      const f = x => (x + v * 0.47) % 1;
      if (!v) {
        const q = chercher(0.72, 11, 150, 62, { droit: 0.004, nom: 'aérodrome', portee: 900 });
        if (q) aerodrome(q);
      }
      {
        const q =
          chercher(f(0.3), 8, 112, 46, { droit: 0.008, nom: 'lac', portee: 400 }) ||
          chercher(f(0.3), 8, 74, 36, { nom: 'lac', portee: 400 });
        if (q) lacBord(q);
      }
      {
        const q =
          chercher(f(0.55), 12, 92, 56, { nom: 'village', portee: 500 }) || chercher(f(0.55), 12, 66, 42, { nom: 'village', portee: 400 });
        if (q) village(q);
      }
      if (!v) {
        const q = chercher(0.12, 9, 60, 38, { nom: 'aqua', portee: 700 });
        if (q) {
          poser(aqua(), q, { cast: 1 }, 460);
          texte('AQUA FANTÔME', q, 0, 4.4, -0.3, 0, 10, 2.2);
          poser(
            garde('piedsAqua', () => fondre([[[-4, 4].map(x => mat(0.14, 0.14, 3.4, x, 0, -0.5, 8)), '#ffffff']])),
            q
          );
        }
      }
      {
        const q = chercher(f(0.2), 8, 34, 20, { nom: 'fantôme', portee: 400 });
        if (q) {
          poser(fantome(), sur(q, 0, -9.5), { cast: 1 }, 600);
          for (const x of [-14, -10.5, 10.5, 14]) dansent.push(sur(q, x, -3.5, 0, 0, { c: vif[dansent.length % 7] }));
        }
      }
      {
        const q = chercher(f(0.87), 22, 128, 22, { nom: 'éoliennes', portee: 500 });
        if (q) for (const x of [-45, 0, 45]) eol.push(sur(q, x, -10, 0, 0, { s: 0.8 }));
      }
      {
        const q = chercher(f(0.42), 9, 48, 28, { nom: 'ferme', portee: 400 });
        if (q) {
          poser(ferme(), q, { cast: 1 }, 460);
          for (let k = 0; k < 9; k++) meules.push(sur(q, -22 + (k % 5) * 2.2 + r(), -21 - ((k / 5) | 0) * 3 + r(), 0, r() * 0.6));
        }
      }
    }
    // champs fleuris dans tout ce qui reste libre au bord de la piste
    if (Decor.souffle()) yield; const fleurs = [],
      lavandes = [],
      champs = [];
    for (let s = 205; s < fin - 60 && champs.length < 22; s += 32)
      for (const c of [1, -1])
        for (const l of [58, 40]) {
          const q = terrain(s, c, 7.5, l, 27);
          if (!q) continue;
          reserver(q);
          champs.push(q);
          break;
        }
    champs.forEach((q, k) => {
      const g = k % 3,
        w = q.l / 2;
      nappeSol(q, -w, w, -q.d, 0, ['#5a4a2c', '#6b5a78', '#8a7a2c'][g]);
      if (!g)
        for (let x = -w + 1; x < w - 0.5; x += 1.35)
          for (let z = -1; z > -q.d; z -= 1.9)
            fleurs.push(sur(q, x + (r() - 0.5) * 0.4, z + (r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.5, { s: 0.9 + r() * 0.3 }));
      else
        for (let z = -1.2; z > -q.d; z -= 2)
          for (let x = -w + 1; x < w - 0.5; x += 1.65)
            lavandes.push(
              sur(q, x, z, 0, r() < 0.5 ? 0 : PI, {
                s: 1.05 + r() * 0.25,
                sy: 1.1 + r() * 0.4,
                c: g === 1 ? lin(['#7a4bd0', '#8f5be0', '#6a3fc0'][(k * 7) % 3]) : lin(['#ffd21f', '#f7c51a'][k % 2])
              })
            );
    });
    // parcelles colorées au loin, dans la plaine
    {
      const [x0, y0, x1, y1] = T.box,
        C = ['#c9b04a', '#8fae3e', '#b7953c', '#7a5fb0', '#d9c23a', '#6f9a3a', '#a98a5a'];
      let n = 0;
      for (let k = 0; k < 900 && n < 70; k++) {
        const x = x0 - 70 + r() * (x1 - x0 + 140),
          y = y0 - 70 + r() * (y1 - y0 + 140),
          l = 46 + r() * 50,
          d = 34 + r() * 30,
          R = Math.hypot(l, d) / 2;
        if (!loin(x, y, HW + 12 + R) || !libre(x, y, R)) continue;
        const q = { x, y, h: 0.42 };
        occupy(x, y, R * 0.55);
        plages.push([x, y, R]);
        n++;
        nappeSol(q, -l / 2, l / 2, -d / 2, d / 2, C[n % 7], 0.07, 1);
        for (let j = 0; j < 5; j++) meules.push(sur(q, (r() - 0.5) * l * 0.8, (r() - 0.5) * d * 0.8, 0, r() * 3));
      }
    }
    // les cultures attendent la belle saison : rien en hiver, pas de tournesols en automne ni au printemps
    if (ctx.saison === 'ete') instances(tournesol(), fleurs);
    if (ctx.saison !== 'hiver') instances(touffeLavande(), lavandes);
    instances(garde('maisonP', maisonProche), maisons, { recv: 1 });
    (ctx.S.maisons = ctx.S.maisons || []).push(...maisons);
    if (ctx.saison !== 'hiver') instances(voilier(), voiliers);
    if (ctx.saison !== 'hiver') instances(canard(), canards);
    instances(danseur(), dansent);
    instances(hangar(), hangars, { recv: 1, dist: 520 });
    instances(meule(), meules);
    const me = instances(garde('eolienneP', eolienneProche), eol, { dist: 1300 });
    if (me) me.name = 'eoliennesProches';

    function village(q) {
      const w = q.l / 2;
      nappeSol(q, -w, w, -q.d, 0, '#b8ab92');
      for (let k = 0; k < 2; k++)
        for (let x = -w + 8; x < w - 6; x += 15.5) {
          const z = k ? -q.d + 9 : -12;
          if (!k && Math.abs(x) < 9) continue;
          maisons.push(sur(q, x + r() * 2, z - r() * 2, 0.3, (r() - 0.5) * 0.2, { s: 0.92 + r() * 0.25, c: murs[(r() * 6) | 0] }));
        }
      poser(chapelle(), sur(q, 4, -q.d * 0.56), { cast: 1 }, 520);
      poser(fontaine(), sur(q, 0, -9.5), {}, 400);
      for (let k = 0; k < 10; k++)
        S.trees.push({
          ...sur(q, -w + 4 + (k * (q.l - 8)) / 9, k % 2 ? -3 : -q.d * 0.42),
          kind: k % 3 ? 'pot' : 'peuplier',
          s: k % 3 ? 1 : 0.6
        });
      for (let k = 0; k < 14; k++)
        S.people.push({
          ...sur(q, (r() - 0.5) * q.l * 0.8, -1.5 - r() * 3, 0.1, PI / 2 + (r() - 0.5)),
          kind: k % 3 ? 'debout' : 'passant'
        });
    }
    function lacBord(q) {
      const a = q.l / 2 - 1,
        b = q.d / 2 - 1,
        zc = -q.d / 2,
        R = t => 1 + 0.08 * Math.sin(t * 3 + q.s) + 0.05 * Math.sin(t * 5),
        rive = lin('#d9c79a'),
        n = 56;
      for (const [B, k, y] of [
        [sols, 1, 0.06],
        [eaux, 0.92, 0.12]
      ]) {
        const o = B.p.length / 3,
          c = sur(q, 0, zc);
        B.p.push(c.x, SOL + y, -c.y);
        if (B === sols) {
          sols.c.push(rive.r, rive.g, rive.b);
          sols.u.push(0, 0);
        }
        for (let i = 0; i <= n; i++) {
          const t = (i / n) * TAU,
            p = sur(q, Math.cos(t) * a * R(t) * k * 0.92, zc + Math.sin(t) * b * R(t) * k * 0.92);
          B.p.push(p.x, SOL + y, -p.y);
          if (B === sols) {
            sols.c.push(rive.r, rive.g, rive.b);
            sols.u.push(0, 0);
          }
          if (i) B.i.push(o, o + i, o + i + 1);
        }
      }
      if (ctx.saison === 'hiver') for (let k = 0; k < 14; k++) { // promeneurs sur la glace
        const t = k * 2.4, e = 0.25 + 0.5 * ((k * 0.37) % 1);
        S.people.push({ ...sur(q, Math.cos(t) * a * e * 0.8, zc + Math.sin(t) * b * e, 0.12, t * 3), kind: k % 3 ? 'passant' : 'debout' });
      }
      for (let k = 0; k < 4; k++)
        voiliers.push(sur(q, (k - 1.5) * a * 0.42, zc - b * 0.3 + (k % 2) * b * 0.5, 0.1, r() * 6, { c: vif[k] }));
      for (let k = 0; k < 6; k++)
        canards.push(sur(q, (r() - 0.5) * a, zc + (r() - 0.3) * b * 0.8, 0.1, r() * 6, { c: k % 3 ? vif[(k + 1) % 7] : uni }));
      poser(ponton(), sur(q, a * 0.25, -1), {}, 500);
      for (let k = 0; k < 6; k++) S.people.push({ ...sur(q, a * 0.25 + (r() - 0.5) * 5, -14.5 - r() * 3, 0.58, r() * 6), kind: 'debout' });
      for (let k = 0; k < 12; k++) {
        const t = (k / 12) * TAU + r();
        S.trees.push({ ...sur(q, Math.cos(t) * a * 0.97, zc + Math.sin(t) * b * 0.95), kind: 'buisson', s: 0.7 + r() * 0.5 });
      }
    }
    function aerodrome(q) {
      nappeSol(q, -75, 75, -24, -8, '#6a6e74');
      nappeSol(q, -60, 60, -44, -30, '#85898e');
      nappeSol(q, 34, 44, -31, -23, '#6a6e74');
      for (let x = -64; x < 66; x += 12) nappeSol(q, x, x + 6, -16.3, -15.7, '#f4f6f7', 0.12);
      for (const e of [-72, 66]) for (let k = 0; k < 6; k++) nappeSol(q, e, e + 7, -22 + k * 2.2, -20.8 + k * 2.2, '#f4f6f7', 0.12);
      [-40, -14, 12].forEach((x, k) => {
        const p = sur(q, x, -44, 0, 0, { c: [vif[0], vif[2], vif[1]][k] });
        hangars.push(p);
        texte('AÉROCLUB DES OMBRES', { ...p, z: SOL }, 0, 8.9, 0, 0, 7, 1.3);
      });
      poser(tourAero(), sur(q, 48, -50), { cast: 1 }, 600);
      poser(manche(), sur(q, -66, -4), {}, 500);
      for (let k = 0; k < 7; k++) avions.push(sur(q, -50 + k * 13, -36 + (k % 2) * 2, 1.7, -PI / 2 + 0.3, { s: 1, c: uni }));
      const n = avions.length,
        m = instances(garde('avion', avion), [...avions, sur(q, 0, -16, 1.7)]);
      m.userData.mobile = true;
      const M = new THREE.Matrix4(),
        Q = new THREE.Quaternion(),
        E = new THREE.Euler(),
        P = v3(0, 0, 0),
        U = v3(1.15, 1.15, 1.15);
      tick(t => {
        const u = (t % 16) / 16,
          x = -68 + 420 * u * u * (u < 0.9 ? 1 : 1),
          z = Math.max(0, x - 40) ** 1.25 * 0.22,
          p = sur(q, x, -16);
        m.setMatrixAt(
          n,
          M.compose(P.set(p.x, SOL + 1.8 + z, -p.y), Q.setFromEuler(E.set(0, q.h, Math.min(0.3, Math.max(0, x - 34) * 0.01), 'YZX')), U)
        );
        m.instanceMatrix.needsUpdate = true;
      });
    }
    function trainRapide() {
      const off = HW + 16;
      let best = null;
      for (const c of [1, -1]) {
        let a = 0;
        for (let s = 215; s <= fin - 40; s += 5) {
          const p = at(s, c * off),
            e = at(s, c * (off + 8)),
            ok =
              Math.abs(T.K[mod(s)]) < 0.009 &&
              loin(p.x, p.y, off - 1.5) &&
              loin(e.x, e.y, off + 5) &&
              libre(p.x, p.y, 5) &&
              libre(e.x, e.y, 4) &&
              !depart(p.x, p.y) &&
              s < fin - 45;
          if (ok && !a) a = s;
          if ((!ok || s - a > 560) && a) {
            if (!best || s - a > best.l) best = { a, l: s - a, c };
            a = 0;
          }
        }
      }
      if (!best || best.l < 130) return;
      const { a, l, c } = best,
        V = [],
        K = [],
        n = Math.floor(l / RAIL),
        P = [];
      lieux.push('train:' + a + '-' + (a + l) + (c > 0 ? 'G' : 'D'));
      for (let k = 0; k <= l; k++) P.push(pos(a + k, c * off));
      const L = [0];
      for (let k = 1; k <= l; k++) L.push(L[k - 1] + Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y));
      const total = L[l];
      const lire = (d, o = {}) => {
        d = Math.max(0, Math.min(total - 0.01, d));
        let i = Math.min(l - 1, Math.floor((d / total) * l));
        while (i > 0 && L[i] > d) i--;
        while (i < l - 1 && L[i + 1] < d) i++;
        const f = (d - L[i]) / (L[i + 1] - L[i]),
          A = P[i],
          B = P[i + 1];
        o.x = A.x + (B.x - A.x) * f;
        o.y = A.y + (B.y - A.y) * f;
        o.h = A.h + Math.atan2(Math.sin(B.h - A.h), Math.cos(B.h - A.h)) * f;
        return o;
      };
      for (let d = RAIL / 2; d < total; d += RAIL) {
        V.push({ ...lire(d), z: SOL });
      }
      for (let d = 6; d < total - 30; d += 30) K.push({ ...lire(d), z: SOL, h: lire(d).h + (c > 0 ? 0 : 0) });
      instances(voie(), V, { recv: 1 });
      instances(catenaire(), K);
      const A = lire(0),
        B = lire(total);
      instances(
        colline(),
        [
          { ...A, z: SOL },
          { ...B, z: SOL, h: B.h + PI }
        ],
        { recv: 1 }
      );
      for (let d = 0; d < total; d += 9) {
        const p = lire(d);
        occupy(p.x, p.y, 5);
      }
      for (const e of [A, B]) occupy(e.x, e.y, 14);
      const nb = Math.min(7, Math.floor(total / 26)),
        tete = many(
          garde('loco', () => wagon15(1)),
          matiere(1),
          [A, A].map(q => ({ ...q, c: vif[0] }))
        ),
        suite = many(
          garde('voiture', () => wagon15(0)),
          matiere(1),
          Array.from({ length: nb }, () => ({ ...A, c: vif[0] }))
        );
      for (const m of [tete, suite]) {
        m.userData.mobile = true;
        lots.push([m, [0, 0.25, 0.5, 0.75, 1].map(f => lire(f * total)), total / 7 + 10, 800]);
      }
      const M = new THREE.Matrix4(),
        nul = new THREE.Matrix4().makeScale(0, 0, 0),
        Q = new THREE.Quaternion(),
        Y = v3(0, 1, 0),
        O = v3(0, 0, 0),
        U = v3(1, 1, 1),
        q = {},
        LT = 15.4 * (nb + 2),
        met = (m, k, d, dos) => {
          if (d < 1 || d > total - 1) {
            m.setMatrixAt(k, nul);
            return;
          }
          lire(d, q);
          m.setMatrixAt(k, M.compose(O.set(q.x, SOL, -q.y), Q.setFromAxisAngle(Y, q.h + (dos ? PI : 0)), U));
        };
      tick(t => {
        const u = ((t * 46) % (total + LT + 160)) - 20,
          av = u;
        met(tete, 0, av, 0);
        for (let k = 0; k < nb; k++) met(suite, k, av - 15.4 * (k + 1), 0);
        met(tete, 1, av - 15.4 * (nb + 1), 1);
        tete.instanceMatrix.needsUpdate = suite.instanceMatrix.needsUpdate = true;
      });
    }

    /* ----- 4. repères répétés au ras de la piste ----- */
    {
      const V = [],
        Bl = [];
      for (let i = 150, k = 0; i < (T.open ? T.fin + 150 : N - 20); i += 12, k++)
        for (const c of [1, -1]) {
          const calme = Math.abs(curve(mod(i))) < 0.012;
          if (calme) Bl.push({ ...at(i, c * (HW + 0.345)), z: 1, h: at(i).h + (PI / 2) * 0, c: vif[c > 0 ? 6 : 2] });
          if (k % 2 === 0 && calme) {
            const p = at(i, c * (HW + 3.7));
            if (loin(p.x, p.y, HW + 3) && libre(p.x, p.y, 0.4) && !bord[c > 0 ? 0 : 1][mod(i)])
              V.push({ ...p, z: SOL, h: p.h + PI / 2 + (r() - 0.5) * 0.5, c: vif[(k >> 3) % 7] });
          }
        }
      instances(voileBord(), V);
      instances(
        balise(),
        Bl.map(q => ({ ...q, h: q.h + PI / 2 }))
      );
    }

    /* ----- assemblage ----- */
    const maille = (B, m, o, plus = {}) => {
      if (!B.p.length) return;
      const g = new THREE.BufferGeometry(),
        f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
      f('position', B.p, 3);
      if (B.u) f('uv', B.u, 2);
      if (B.c) f('color', B.c, 3);
      if (B.t && B.t.length) f('teinte', B.t, 3);
      g.setIndex(B.i);
      g.computeVertexNormals();
      const q = add(g, m, o);
      Object.assign(q, plus);
      return q;
    };
    maille(textes, matiereTextes(ctx), { noRecv: 1 });
    if (Decor.souffle()) yield; const dl = maille(dalles, matiereDalle(), { noRecv: 1 });
    if (dl) lots.push([dl, ecransP, 20, 900]);
    matChamps =
      matChamps ||
      ctx.std({
        vertexColors: true,
        roughness: 1,
        side: THREE.DoubleSide,
        envMapIntensity: 0.2,
        map: ctx.tex(
          64,
          128,
          (g, w, h) => {
            g.fillStyle = '#fff';
            g.fillRect(0, 0, w, h);
            for (let k = 0; k < 4; k++) {
              g.fillStyle = k % 2 ? '#bdbdbd' : '#dcdcdc';
              g.fillRect(0, k * 32 + 4, w, 14);
            }
            g.fillStyle = '#fff';
            g.fillRect(0, 0, 6, 3);
          },
          true
        )
      });
    maille(sols, matChamps, {});
    if (eaux.p.length) {
      matiereEau();
      maille(eaux, matEau, { noRecv: 1 }, { name: 'lacs' });
    }
    if (damiers.length) {
      const L = [[], []];
      for (const [s, rangs] of damiers) {
        const e = 0.75,
          n = Math.round((HW * 2) / e),
          w = (HW * 2) / n;
        for (let i = 0; i < rangs; i++)
          for (let j = 0; j < n; j++) {
            const q = at(s),
              g = new THREE.PlaneGeometry(e, w)
                .rotateX(-PI / 2)
                .translate((-rangs * e) / 2 + (i + 0.5) * e, 0.045, -HW + (j + 0.5) * w)
                .rotateY(q.h)
                .translate(q.x, 0, -q.y);
            L[(i + j) % 2].push(g);
          }
      }
      add(
        fondre([
          [L[0], '#15171a', { rough: 0.8 }],
          [L[1], '#f4f6f7', { rough: 0.7 }]
        ]),
        Decor.matter({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        {}
      );
    }
    if (confettis.length) {
      const p = [],
        t = [],
        g = [],
        c = [],
        u = [],
        id = [];
      confettis.forEach((q, k) => {
        const a = [r(), r(), r(), r()],
          col = vif[k % 7],
          e = [(r() - 0.5) * 7, r() * 4, (r() - 0.5) * 7];
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ]) {
          p.push(q[0], q[1], q[2]);
          t.push(q[3] + e[0], q[4] + e[1], q[5] + e[2]);
          g.push(...a);
          c.push(col.r, col.g, col.b);
          u.push(x * 0.6, y);
        }
        id.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
      });
      const G = new THREE.BufferGeometry(),
        f = (n, a, k) => G.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
      f('position', p, 3);
      f('tir', t, 3);
      f('graine', g, 4);
      f('teinte', c, 3);
      f('uv', u, 2);
      G.setIndex(id);
      const m = add(G, matiereConfettis(), { noRecv: 1 });
      m.frustumCulled = false;
      m.name = 'confettis';
      const L = [];
      for (const q of confettis) if (!L.some(o => Math.hypot(o.x - q[0], o.y + q[2]) < 40)) L.push({ x: q[0], y: -q[2] });
      lots.push([m, L, 30, 420]);
    }
    let vu = -1;
    tick(t => {
      if (t < vu && t > vu - 1) return;
      vu = t + 0.3;
      const c = cameras();
      for (const [m, x, y, d] of proches) m.visible = c.some(q => Math.hypot(q.x - x, q.z + y) < d);
    });
    let vu2 = -1;
    tick(t => {
      if (t < vu2 && t > vu2 - 1) return;
      vu2 = t + 0.12;
      const c = cameras();
      for (const [m, L, R, d] of lots) {
        m.visible = L.some(q => c.some(a => Math.hypot(a.x - q.x, a.z + q.y) < d + (R > 60 ? 600 : 0)) && ctx.vu(q.x, q.y, R));
        const o = m.userData;
        o.ombre ??= m.castShadow;
        if (o.ombre) m.castShadow = L.some(q => c.some(a => Math.hypot(a.x - q.x, a.z + q.y) < 90 + R));
      }
    }); // l'ombre ne coûte que de près
    if (World.log) console.warn('moments :', lieux.join(' '), 'champs', champs.length, 'cerceaux', cerceaux.length);
  });
})();
