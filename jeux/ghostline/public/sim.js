/* Simulation partagée : circuit, physique, capteurs, réseau de neurones, évolution.
   Aucun rendu ici : le même fichier tourne dans la page et dans Node (tests, entraînement). */
const Sim = (() => {
  /* ---------- calculs identiques partout ----------
     Les navigateurs et Node n'arrondissent pas tous sin, cos, atan2, pow et hypot pareil : un dernier chiffre différent peut changer un choc, donc un temps, et le serveur refusait alors un tour honnête.
     HYP refait exactement le calcul de Chrome et de Node : rien ne change pour eux, et Safari ou Firefox donnent la même chose.
     SIN, COS, ATAN2 et P125 (puissance 1,25) n'utilisent que des opérations exactes par norme. Seules les voitures « fixées » (Sim.fixer) s'en servent : celles des joueurs.
     Le temps enregistré garde alors `m: 1` ; sans `m`, un ancien temps se rejoue avec les fonctions du navigateur, comme avant. */
  function HYP(a, b) {
    a = Math.abs(a); b = Math.abs(b); const m = a > b ? a : b; if (m === 0) return 0; if (m === Infinity) return Infinity; if (!(m > 0)) return NaN;
    let n = a / m, t = n * n, s = t, c = s - t; n = b / m; t = n * n - c; s = s + t; return Math.sqrt(s) * m;
  }
  function trigo(x, dec) { // réduction à [-pi/4, pi/4], puis polynômes de fdlibm
    const k = Math.round(x * .6366197723675814), r = x - k * 1.5707963267341256 - k * 6.077100506506192e-11, z = r * r;
    if ((k + dec) & 1) { const c = z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11))))), v = 1 - (.5 * z - z * c); return (k + dec) & 2 ? -v : v; }
    const v = r + r * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10))))); return (k + dec) & 2 ? -v : v;
  }
  const SIN = x => trigo(x, 0), COS = x => trigo(x, 1);
  function ATAN2(y, x) {
    const a = Math.abs(x), b = Math.abs(y); if (a === 0 && b === 0) return 0; const inv = b > a; let u = inv ? a / b : b / a, base = 0; if (u > .4142135623730951) { u = (u - 1) / (u + 1); base = .7853981633974483; } // u entre -0,414 et 0,414
    const z = u * u, w = z * z, s1 = z * (3.33333333333329318027e-01 + w * (1.42857142725034663711e-01 + w * (9.09088713343650656196e-02 + w * (6.66107313738753120669e-02 + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02))))), s2 = w * (-1.99999999998764832476e-01 + w * (-1.11111104054623557880e-01 + w * (-7.69187620504482999495e-02 + w * (-5.83357013379057348645e-02 + w * -3.65315727442169155270e-02))));
    let r = base + (u - u * (s1 + s2)); if (inv) r = 1.5707963267948966 - r; if (x < 0) r = 3.141592653589793 - r; return y < 0 ? -r : r;
  }
  const P125 = x => x * Math.sqrt(Math.sqrt(x));
  const at2 = (c, y, x) => c.fixe ? ATAN2(y, x) : Math.atan2(y, x), cosi = (c, x) => c.fixe ? COS(x) : Math.cos(x), sinu = (c, x) => c.fixe ? SIN(x) : Math.sin(x);
  const HW = 7.5, Sim_HW = HW; // demi-largeur de piste par défaut (m)
  const CAR = 1.15;          // marge carrosserie / mur (m)
  const DT = 1 / 60;
  const GRIP = 27, ENGINE = 17, BRAKE = 32, VMAX = 82, PAD = 34;
  const RAYS = [-90, -55, -30, -14, 0, 14, 30, 55, 90].map(a => a * Math.PI / 180);
  const RANGE = 150;
  const NI = RAYS.length + 3, NH = 12, NO = 2;       // capteurs + vitesse, glisse, rotation
  const NW = (NI + 1) * NH + (NH + 1) * NO, NWD = NW + NH + 1;   // NWD : une sortie de plus, le frein à main (circuits de drift)
  /* Pilote IA de deuxième génération (circuits de drift, tout-terrain, obstacles, sauts). Ses capteurs regardent là où va la voiture, pas là où pointe le nez.
     Il choisit une direction, les gaz et un angle de glisse ; un réflexe de contre-braquage tient cet angle. Reconnu à la taille de son cerveau : les anciens continuent de rouler comme avant. */
  const NI2 = RAYS.length + 9, NH2 = 8, NW2 = (NI2 + 1) * NH2 + (NH2 + NI2 + 1) * 3;
  const DGRIP = 25, SLIDE = 22, BONUS = .6;                      // adhérence, adhérence en glisse, secondes rendues par seconde de drift

  /* ---------- circuits ---------- */
  const TRACKS = {
    stade: { name: 'Le Stade', pts: [[0,0],[90,-4],[175,0],[225,35],[215,90],[160,105],[120,80],[75,75],[50,115],[80,160],[70,205],[10,215],[-50,190],[-65,130],[-110,95],[-120,35],[-70,2]] },
    epingles: { name: 'Les Épingles', pts: [[0,0],[100,0],[190,5],[222,38],[190,68],[110,62],[50,66],[30,98],[62,126],[140,122],[215,126],[245,162],[212,198],[120,196],[20,200],[-60,190],[-92,140],[-80,70],[-70,20]] },
    tokyo: { name: 'Tokyo, la nuit', theme: 'tokyo', drift: true, pts: [[0,0],[90,0],[165,0],[192,22],[194,75],[172,98],[120,100],[98,122],[98,170],[74,194],[10,196],[-60,196],[-84,172],[-84,132],[-62,108],[-18,104],[4,84],[0,58],[-24,46],[-90,48],[-150,46],[-172,24],[-152,2],[-80,0]] },
    touge: { name: 'Col de montagne', theme: 'touge', drift: true, hw: 6, ks: 1.7, pts: [[0,0],[70,4],[140,-4],[205,2],[232,24],[205,46],[130,40],[60,50],[34,72],[60,94],[130,88],[200,98],[226,120],[200,142],[130,136],[50,148],[-20,140],[-50,164],[-30,192],[10,214],[-20,246],[-90,240],[-140,205],[-165,150],[-140,95],[-155,40],[-110,2],[-60,-6]],
      z: [[0,46],[.06,45],[.62,2],[.68,0],[.97,45],[1,46]] },
    vitesse: { name: 'Grande Vitesse', pts: [[0,0],[130,0],[260,8],[340,60],[350,140],[290,190],[210,170],[150,190],[90,240],[0,250],[-90,215],[-120,150],[-85,105],[-110,50],[-70,8]] },
    /* Circuits longs. `fin` : numéro du point d'arrivée d'une course en ligne (le reste de la boucle est une route de liaison fermée). `laps` : nombre de tours. */
    ligne: { name: 'Ligne Rouge', pts: [[0,0],[250,0],[500,0],[750,0],[960,0],[1070,26],[1115,95],[1085,170],[1000,200],[880,196],[800,170],[720,176],[640,212],[520,222],[300,222],[80,222],[-140,222],[-330,222],[-430,196],[-470,118],[-430,34],[-330,2],[-160,0]] },
    prix: { name: 'Grand Prix', laps: 3, pts: [[0,0],[96,0],[200,0],[296,3],[342,25],[346,68],[314,93],[259,90],[222,108],[216,151],[241,185],[293,194],[326,222],[314,263],[259,280],[170,275],[111,252],[95,207],[68,176],[22,172],[-15,194],[-44,229],[-96,235],[-133,204],[-130,155],[-93,126],[-81,86],[-118,56],[-130,21],[-96,0],[-52,0]] },
    traversee: { name: 'La Traversée', fin: 27, pts: [[0,0],[120,0],[250,6],[350,48],[380,130],[440,190],[540,196],[610,148],[640,66],[710,14],[800,20],[850,84],[850,180],[890,262],[980,290],[1080,262],[1130,180],[1160,90],[1240,44],[1340,56],[1400,130],[1400,230],[1450,310],[1550,336],[1680,336],[1810,336],[1920,336],[2030,336],[2150,336],[2260,370],[2280,450],[2220,520],[2080,540],[1700,540],[1200,540],[700,540],[200,520],[-180,470],[-300,360],[-320,200],[-270,60],[-150,2]] },
    port: { name: 'Autoroute du Port', theme: 'tokyo', drift: true, fin: 26, pts: [[0,0],[150,0],[320,0],[490,0],[610,14],[668,70],[676,150],[720,214],[810,230],[960,230],[1130,230],[1290,230],[1378,204],[1404,130],[1440,58],[1530,32],[1640,60],[1690,140],[1690,240],[1690,360],[1690,480],[1690,600],[1690,720],[1650,810],[1560,840],[1300,840],[900,840],[500,840],[100,820],[-120,740],[-190,560],[-190,300],[-180,90],[-110,8]] },
    neons: { name: 'Boucle des Néons', theme: 'tokyo', drift: true, laps: 3, pts: [[0,0],[90,0],[180,0],[262,2],[292,32],[290,86],[258,112],[200,112],[172,138],[176,190],[210,220],[212,270],[178,298],[110,300],[72,272],[72,216],[42,186],[-20,186],[-72,206],[-124,190],[-140,140],[-118,98],[-126,46],[-104,8],[-60,0]] },
    descente: { name: 'La Descente', theme: 'touge', drift: true, hw: 6, ks: 1.7, fin: 41, z: [[0,230],[.02,229],[.58,6],[.64,0],[.7,2],[.97,230],[1,230]],
      pts: [[0,0],[100,4],[200,-4],[280,14],[302,52],[272,82],[190,80],[100,86],[62,116],[84,150],[160,156],[250,150],[330,162],[362,200],[336,236],[260,240],[180,238],[140,266],[156,304],[230,316],[330,308],[420,300],[500,316],[528,358],[498,394],[420,398],[330,402],[290,434],[310,474],[390,484],[480,478],[570,482],[640,520],[650,580],[600,620],[520,624],[440,640],[420,684],[460,722],[550,730],[660,730],[770,730],[870,716],[930,640],[930,480],[900,300],[850,120],[760,-60],[600,-160],[380,-190],[120,-170],[-60,-120],[-130,-60],[-90,-10]] },
    montee: { name: 'Montée au Sommet', theme: 'touge', drift: true, hw: 6, ks: 1.7, fin: 35, z: [[0,0],[.04,1],[.58,128],[.64,131],[.7,130],[.96,0],[1,0]],
      pts: [[0,0],[110,0],[210,14],[276,60],[290,130],[340,180],[420,180],[500,150],[580,160],[616,204],[590,248],[510,256],[420,262],[376,300],[396,342],[470,350],[560,340],[650,350],[690,394],[664,436],[580,442],[480,440],[380,446],[300,430],[240,380],[180,340],[100,340],[50,376],[56,430],[110,466],[200,480],[280,510],[300,560],[270,604],[190,616],[90,616],[-20,610],[-120,570],[-190,480],[-230,360],[-240,220],[-220,90],[-150,14],[-80,0]] },
    canyon: { name: 'Canyon Rouge', theme: 'canyon', drift: true, hw: 7, ks: 2.2, z: [[0,14],[.1,14],[.32,46],[.44,44],[.62,10],[.8,8],[.95,14],[1,14]],
      pts: [[0,0],[160,0],[330,0],[470,16],[540,76],[532,156],[470,200],[380,204],[320,244],[330,310],[400,344],[500,350],[580,392],[590,470],[530,524],[430,530],[330,520],[240,470],[190,390],[130,340],[50,330],[-40,360],[-130,360],[-190,306],[-190,226],[-130,180],[-60,150],[-60,92],[-130,70],[-170,36],[-120,2]] },
    desert: { name: 'Route du Désert', theme: 'canyon', drift: true, hw: 7, ks: 2.2, fin: 27, z: [[0,40],[.04,40],[.16,34],[.28,14],[.4,8],[.5,30],[.6,34],[.66,34],[.96,40],[1,40]],
      pts: [[0,0],[200,0],[420,0],[640,0],[860,0],[990,30],[1040,110],[1020,200],[1060,290],[1160,320],[1330,316],[1500,316],[1590,280],[1620,190],[1680,110],[1790,90],[1890,140],[1920,240],[1900,340],[1940,430],[2040,470],[2200,470],[2370,470],[2540,470],[2700,470],[2860,470],[3010,470],[3150,470],[3290,470],[3420,510],[3450,620],[3370,710],[3200,740],[2700,740],[2100,740],[1500,740],[900,730],[300,700],[-60,620],[-260,470],[-320,280],[-280,100],[-160,8]] },
    /* Obstacles, sauts, drift au score et tout-terrain. `obs`, `sauts`, `boue` : nombre à répartir (graine fixe) ; `points` : le plus gros score de drift gagne. */
    chicanes: { name: 'Slalom Géant', hw: 9, obs: 20, pts: [[0,0],[130,0],[260,0],[390,8],[470,60],[480,140],[420,200],[320,210],[230,200],[150,220],[110,290],[150,360],[240,380],[330,400],[360,470],[310,535],[210,545],[90,540],[-30,530],[-120,480],[-150,390],[-150,280],[-160,170],[-150,70],[-90,8]] },
    tremplins: { name: 'Les Tremplins', hw: 9, sauts: 6, pts: [[0,0],[160,0],[340,0],[520,0],[620,40],[640,130],[580,200],[470,214],[330,210],[180,210],[60,230],[20,300],[70,370],[180,384],[330,384],[480,384],[590,410],[620,490],[560,560],[440,574],[280,574],[110,574],[-60,574],[-170,530],[-210,430],[-210,300],[-210,160],[-180,50],[-100,4]] },
    barrages: { name: 'Rues Barrées', theme: 'tokyo', drift: true, hw: 8.5, obs: 18, pts: [[0,0],[110,0],[220,0],[312,6],[346,50],[344,120],[312,168],[240,180],[196,214],[196,280],[232,330],[312,344],[372,384],[380,452],[330,506],[240,514],[140,510],[50,500],[-10,450],[-14,370],[-20,290],[-70,240],[-140,214],[-176,150],[-172,70],[-120,12],[-60,0]] },
    cascade: { name: 'Le Cascadeur', theme: 'canyon', drift: true, hw: 8.5, ks: 2.2, sauts: 7, obs: 6, fin: 24, z: [[0,30],[.05,30],[.2,12],[.36,34],[.5,20],[.64,20],[.96,30],[1,30]], pts: [[0,0],[180,0],[360,0],[540,0],[680,24],[740,110],[720,210],[780,300],[900,330],[1060,326],[1220,330],[1340,380],[1370,490],[1320,590],[1360,690],[1480,730],[1640,726],[1800,726],[1960,726],[2090,690],[2140,590],[2220,510],[2350,496],[2500,500],[2650,500],[2800,500],[2920,540],[2960,660],[2880,780],[2700,830],[2200,860],[1500,870],[800,840],[200,760],[-160,600],[-260,380],[-220,140],[-120,14]] },
    derive: { name: 'Nuit de Drift', theme: 'tokyo', drift: true, hw: 9, points: true, laps: 2, pts: [[0,0],[80,0],[160,4],[222,34],[236,96],[196,142],[136,150],[92,184],[98,240],[150,272],[220,280],[272,318],[276,384],[226,428],[150,432],[84,404],[24,380],[-44,396],[-110,420],[-176,396],[-200,330],[-168,274],[-108,246],[-84,190],[-112,136],[-160,96],[-160,36],[-110,2],[-52,-2]] },
    derivecol: { name: 'Drift du Col', theme: 'touge', drift: true, hw: 7.5, ks: 1.8, points: true, fin: 33, z: [[0,150],[.02,149],[.56,6],[.62,0],[.68,2],[.97,150],[1,150]], pts: [[0,0],[100,0],[200,6],[284,36],[310,104],[266,160],[186,170],[112,190],[84,250],[122,306],[204,318],[290,320],[362,352],[380,424],[330,480],[246,488],[166,504],[130,566],[168,624],[250,636],[340,634],[420,656],[452,724],[410,786],[326,800],[244,814],[204,874],[238,934],[320,950],[420,950],[520,950],[620,950],[720,950],[800,946],[880,900],[910,780],[900,560],[880,320],[840,100],[760,-60],[600,-150],[380,-170],[120,-150],[-60,-100],[-130,-50],[-90,-6]] },
    derivemesa: { name: 'Drift de la Mesa', theme: 'canyon', drift: true, hw: 9, ks: 2.2, points: true, z: [[0,12],[.12,12],[.38,32],[.56,30],[.8,10],[.94,12],[1,12]], pts: [[0,0],[120,0],[240,4],[340,44],[366,140],[310,220],[210,240],[140,290],[146,376],[224,426],[330,430],[426,470],[456,564],[400,646],[296,664],[190,650],[90,610],[0,560],[-100,556],[-196,600],[-296,590],[-350,510],[-326,416],[-240,366],[-170,300],[-180,214],[-250,150],[-256,60],[-186,4],[-90,-4]] },
    fondrieres: { name: 'Les Fondrières', theme: 'boue', drift: true, hw: 8, ks: 1.7, boue: 9, bosses: 3, sauts: 2, z: [[0,8],[.1,8],[.3,22],[.42,20],[.6,4],[.8,3],[.94,8],[1,8]], pts: [[0,0],[120,0],[240,-4],[340,20],[386,90],[350,160],[270,186],[210,236],[230,310],[310,344],[400,360],[440,430],[400,500],[310,520],[210,510],[120,480],[40,500],[-50,520],[-130,480],[-150,400],[-110,330],[-60,270],[-80,200],[-150,150],[-160,70],[-100,10]] },
    foret: { name: 'Rallye de la Forêt', theme: 'boue', drift: true, hw: 7.5, ks: 1.7, boue: 12, bosses: 4, sauts: 4, fin: 34, z: [[0,20],[.04,20],[.14,48],[.24,40],[.36,8],[.48,4],[.56,24],[.64,26],[.96,20],[1,20]], pts: [[0,0],[130,0],[260,10],[360,60],[400,150],[480,210],[590,206],[680,150],[780,130],[870,180],[890,280],[850,380],[880,480],[980,520],[1100,500],[1210,516],[1270,600],[1250,710],[1300,800],[1410,826],[1530,800],[1630,740],[1740,740],[1820,810],[1830,920],[1780,1020],[1810,1120],[1910,1160],[2040,1160],[2170,1156],[2280,1110],[2330,1010],[2400,930],[2510,910],[2640,910],[2770,910],[2900,910],[3020,960],[3040,1090],[2940,1220],[2700,1300],[2200,1340],[1500,1300],[900,1160],[400,960],[0,720],[-240,480],[-300,240],[-220,60],[-110,2]] },
    carriere: { name: 'La Carrière', theme: 'boue', drift: true, hw: 9, ks: 1.7, laps: 2, boue: 5, bosses: 2, sauts: 4, obs: 5, z: [[0,10],[.14,10],[.34,26],[.5,24],[.7,6],[.9,10],[1,10]], pts: [[0,0],[110,0],[220,0],[310,20],[344,90],[306,154],[220,168],[130,170],[60,196],[50,262],[106,310],[200,316],[290,330],[320,396],[270,452],[170,460],[60,456],[-50,450],[-130,410],[-160,330],[-150,230],[-160,130],[-150,50],[-90,4]] },
    mesa: { name: 'Anneau de la Mesa', theme: 'canyon', drift: true, hw: 7, ks: 2.2, laps: 3, z: [[0,20],[.12,20],[.34,38],[.5,36],[.72,14],[.92,20],[1,20]],
      pts: [[0,0],[90,0],[189,0],[262,15],[289,62],[261,105],[197,115],[164,148],[180,194],[236,218],[251,267],[210,305],[139,305],[82,279],[49,230],[0,205],[-57,210],[-107,180],[-112,123],[-74,87],[-74,49],[-115,30],[-107,2],[-57,0]] },
    /* Tas qui éclatent, « à double tranchant » (8.5). `tas` : [genre, mètre du circuit, décalage] ; `flaques` : [mètre, longueur, décalage, demi-largeur, type]. */
    //TAS-DEBUT
    casse: { name: 'La Grande Casse', hw: 9, pts: [[0,0],[120,0],[240,0],[330,30],[350,110],[290,165],[200,160],[130,185],[120,260],[185,310],[280,315],[350,360],[345,445],[265,490],[160,480],[80,430],[10,380],[-70,390],[-140,350],[-150,260],[-90,200],[-70,130],[-130,70],[-115,14],[-60,0]],
      tas: [['feuilles',180,0],['pneus',424,6.6],['feuilles',592,-6.8],['bonhomme',592,-2.2],['bonhomme',592,2.4],['bonhomme',748,-6.8],['feuilles',748,-2.5],['feuilles',748,1.8],['pneus',1016,6.6],['feuilles',1104,6.8],['bonhomme',1104,2.5],['feuilles',1104,-1.8],['feuilles',1310,2.4],['pneus',1484,-6.8],['feuilles',1484,-2.3],['pneus',1484,2.2],['pneus',1885,-6.4]] },
    marche: { name: 'Marché de Minuit', theme: 'tokyo', drift: true, hw: 8.5, laps: 2, pts: [[0,0],[79,0],[158,0],[211,16],[222,70],[188,107],[123,111],[88,141],[93,195],[141,216],[208,220],[243,255],[231,304],[172,320],[97,317],[26,317],[-30,296],[-44,243],[-25,185],[-53,139],[-113,123],[-132,74],[-113,21],[-62,2]],
      tas: [['feuilles',150,-2],['feuilles',290,6.3],['bonhomme',290,2.3],['pneus',290,-1.7],['bonhomme',427,-6.3],['feuilles',427,-2.5],['feuilles',427,1.3],['pneus',488,-6.3],['bonhomme',708,6.3],['bonhomme',708,2.5],['feuilles',708,-1.3],['feuilles',860,-4],['pneus',988,6.3],['feuilles',988,2.5],['feuilles',988,-1.3],['bonhomme',1112,-6.3],['feuilles',1112,-2.7],['pneus',1328,6.3]] },
    bonshommes: { name: 'La Vallée des Bonshommes', theme: 'touge', drift: true, hw: 8.5, ks: 1.8, fin: 29, z: [[0,120],[.02,119],[.52,8],[.6,0],[.68,2],[.97,120],[1,120]], pts: [[0,0],[110,0],[220,8],[300,50],[310,130],[240,176],[140,176],[60,200],[50,280],[120,326],[220,320],[310,340],[350,410],[310,480],[220,496],[130,520],[110,600],[170,656],[270,656],[370,640],[450,680],[460,770],[390,830],[290,840],[220,890],[230,970],[310,1010],[420,1010],[530,1010],[640,1010],[750,1010],[850,990],[910,900],[920,700],[890,420],[840,120],[740,-80],[560,-170],[320,-180],[90,-150],[-70,-100],[-130,-50],[-90,-6]],
      tas: [['feuilles',190,0],['bonhomme',312,6.3],['bonhomme',312,2.3],['pneus',312,-1.7],['bonhomme',664,-6.3],['bonhomme',664,-2.5],['feuilles',664,1.3],['pneus',748,-6],['bonhomme',928,2.4],['feuilles',1200,6.3],['bonhomme',1200,2.2],['bonhomme',1200,-1.9],['bonhomme',1848,6.3],['feuilles',1848,2.2],['bonhomme',1848,-1.9],['bonhomme',2140,-6.3],['feuilles',2140,-2.5],['feuilles',2140,1.3]] },
    convoi: { name: 'Le Convoi Perdu', theme: 'canyon', drift: true, hw: 9, ks: 2.2, fin: 22, z: [[0,34],[.04,34],[.16,14],[.3,36],[.44,18],[.58,18],[.95,34],[1,34]], pts: [[0,0],[160,0],[320,0],[460,30],[520,130],[490,250],[540,350],[660,380],[790,350],[890,270],[1010,240],[1110,300],[1130,420],[1070,530],[1100,640],[1210,700],[1340,680],[1450,610],[1580,590],[1700,630],[1800,700],[1930,710],[2080,710],[2220,710],[2360,710],[2490,740],[2530,860],[2440,960],[2200,1000],[1600,1010],[900,960],[300,840],[-120,640],[-260,380],[-220,130],[-110,12]],
      tas: [['feuilles',250,0],['pneus',460,5.6],['feuilles',592,6.8],['bonhomme',592,2.3],['pneus',592,-2.2],['bonhomme',700,-6.8],['feuilles',700,-2.5],['feuilles',700,1.8],['pneus',824,-6.8],['pneus',960,4.6],['pneus',960,-4.6],['pneus',1332,6.8],['bonhomme',1332,2.5],['feuilles',1332,-1.8],['bonhomme',1592,6.8],['feuilles',1592,2.2],['bonhomme',1592,-2.4],['pneus',1700,-6]] },
    scierie: { name: 'La Scierie du Loup', theme: 'boue', drift: true, hw: 8.5, ks: 1.7, flaques: [[1180,28,-5,3.4,'boue'],[862,24,-5.3,3.1,'boue']], z: [[0,10],[.1,10],[.32,26],[.46,24],[.66,6],[.86,8],[.95,10],[1,10]], pts: [[0,0],[120,0],[240,0],[330,24],[366,100],[320,166],[230,184],[170,236],[196,316],[284,340],[370,370],[396,450],[340,520],[240,528],[150,500],[90,430],[10,400],[-70,430],[-150,410],[-180,330],[-130,262],[-60,220],[-60,140],[-130,90],[-140,30],[-80,2]],
      tas: [['feuilles',170,0],['bonhomme',332,6.3],['feuilles',332,2.5],['feuilles',332,-1.3],['pneus',424,6.3],['feuilles',676,-6.3],['bonhomme',676,-2.3],['pneus',676,1.7],['pneus',768,-6],['bonhomme',948,6.3],['feuilles',948,2.7],['bonhomme',1300,6.3],['bonhomme',1300,2.5],['feuilles',1300,-1.3],['pneus',1508,-6],['feuilles',1672,6.3],['bonhomme',1672,2.5],['feuilles',1672,-1.3]] },
    //TAS-FIN
    /* Routes qui se croisent (9.4) : ponts, étages, tunnels, méga saut. `croix` : réglages de chaque croisement [[x, y, inverse, tunnel]], le reste se calcule (voir etager). */
    huit: { name: 'Le Huit', laps: 2, hw: 8, croix: [],
      pts: [[0,0],[70,0],[150,0],[225,14],[290,60],[345,120],[415,150],[485,125],[510,60],[485,-5],[415,-30],[345,0],[290,60],[225,106],[150,130],[60,136],[-30,130],[-85,95],[-95,45],[-60,8]] },
    spirale: { name: 'La Spirale', hw: 8, croix: [], pose: [{ k: 'mega', i: 1720 }], zp: [0,0,0.5,1.2,1.9,2.6,3.3,4,4.7,5.3,6,6.7,7.4,8.1,8.8,9.5,10.2,10.9,11.6,12.3,12.9,13.6,14.3,15,15.7,16.4,17.1,17.8,18.5,19.2,19.9,20.6,21.3,21.9,22.6,23.3,24,24.7,25.4,26.1,26.8,27.5,28.2,28.9,29.6,30.2,30.9,31.6,32.3,33,33.7,34.4,35.1,35.8,36.5,37.2,37.9,38.5,39.2,39.9,40.6,41.3,42,42.5,42.5,40,28,12,5,0,0,0,0,0,0,0,0,0,0,0,0,0],
      pts: [[0,0],[65,0],[150,0],[174,6],[192,24],[198,48],[192,72],[174,90],[150,96],[126,90],[108,72],[102,48],[108,24],[126,6],[150,0],[174,6],[192,24],[198,48],[192,72],[174,90],[150,96],[126,90],[108,72],[102,48],[108,24],[126,6],[150,0],[174,6],[192,24],[198,48],[192,72],[174,90],[150,96],[126,90],[108,72],[102,48],[108,24],[126,6],[150,0],[174,6],[192,24],[198,48],[192,72],[174,90],[150,96],[126,90],[108,72],[102,48],[108,24],[126,6],[150,0],[174,6],[192,24],[198,48],[192,72],[174,90],[150,96],[126,90],[108,72],[102,48],[108,24],[126,6],[150,0],[215,0],[280,0],[300,0],[345,0],[400,0],[450,0],[510,0],[580,0],[650,16],[690,70],[670,130],[600,165],[450,172],[320,185],[190,190],[60,180],[-40,150],[-90,95],[-80,30]] },
    rosace: { name: 'La Rosace', hw: 7.5, croix: [[-113,82,0,1],[136,0,0,1]],
      pts: [[195,99],[84,139],[-1,114],[-60,94],[-141,69],[-213,-22],[-189,-145],[-74,-196],[29,-148],[74,-80],[113,-31],[162,48],[149,166],[41,233],[-73,185],[-112,83],[-106,9],[-112,-57],[-94,-155],[2,-230],[124,-196],[168,-82],[129,13],[84,65],[47,126],[-37,189],[-160,172],[-218,60],[-168,-49],[-81,-90],[-19,-106],[54,-135],[164,-121],[237,-20]] },
    parking: { name: 'Le Parking', theme: 'tokyo', drift: true, hw: 7, croix: [], zp: [0,0,0,0.5,1.4,2.3,3.2,4.1,4.9,5.8,6.7,7.6,8.5,9.4,10.3,11.2,12.1,12.9,13.8,14.7,15.6,16.5,17.4,18.3,19.2,20.1,20.9,21.8,22.7,23.6,24.5,25.4,26.3,27.2,28.1,28.9,29.8,30.7,31.6,32.5,33.4,34.3,35.2,36.1,36.9,37.8,38.7,39.6,40.5,41.4,42.3,43.2,44.1,44.9,45.8,46.7,47.6,48.5,48.5,48,42,34,26,26,18,10,4,0,0,0],
      pts: [[0,0],[60,0],[110,0],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[179,7],[190,25],[186,45],[170,58],[150,58],[134,45],[130,25],[141,7],[160,0],[230,0],[290,-8],[340,-50],[330,-110],[270,-140],[180,-140],[90,-140],[0,-140],[-80,-130],[-120,-80],[-100,-20],[-50,0]] },
    tirebouchon: { name: 'Le Tire-bouchon', theme: 'touge', drift: true, hw: 7, ks: 1.7, fin: 57, croix: [], zp: [78,78,75,71,67,64,61,58,57,56.1,55.1,54.2,53.2,52.3,51.3,50.4,49.4,48.4,47.5,46.5,45.6,44.6,43.7,42.7,41.8,40.8,39.8,38.9,37.9,37,36,35.1,34.1,33.2,32.2,31.2,30.3,29.3,28.4,27.4,26.5,25.5,24.6,23.6,21,18,16,14,12,10,10,12,16,18,16,12,10,10,10,10,10,10,10,78,78,78,78],
      pts: [[0,0],[70,0],[150,10],[215,50],[250,110],[310,140],[380,134],[440,134],[463,142],[475,164],[471,188],[452,204],[428,204],[409,188],[405,164],[417,142],[440,134],[463,142],[475,164],[471,188],[452,204],[428,204],[409,188],[405,164],[417,142],[440,134],[463,142],[475,164],[471,188],[452,204],[428,204],[409,188],[405,164],[417,142],[440,134],[463,142],[475,164],[471,188],[452,204],[428,204],[409,188],[405,164],[417,142],[440,134],[500,134],[570,150],[600,210],[560,265],[490,290],[400,300],[300,290],[210,262],[140,215],[80,215],[20,250],[-40,300],[-120,310],[-210,310],[-270,310],[-340,310],[-410,310],[-490,310],[-490,-500],[-280,-500],[-280,0],[-160,0],[-60,0]] },
    noeud: { name: 'Le Nœud', theme: 'canyon', drift: true, hw: 7.5, laps: 2, croix: [[-84,-50,0,1]], zp: [14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14],
      pts: [[147,-10],[175,34],[179,79],[159,115],[119,134],[67,132],[12,107],[-37,62],[-72,3],[-87,-62],[-82,-122],[-58,-169],[-21,-195],[20,-195],[57,-170],[81,-124],[87,-64],[73,1],[39,61],[-10,106],[-65,132],[-117,134],[-158,116],[-179,80],[-176,36],[-148,-8],[-99,-44],[-36,-63],[33,-64],[97,-45]] },
    colimacon: { name: 'Le Colimaçon', theme: 'boue', drift: true, hw: 8, ks: 1.7, fin: 80, boue: 3, croix: [], pose: [{ k: 'mega', i: 2671 }], zp: [10,10,13,16,17,15,13,11,11,11,11.5,12,12.5,13,13.5,14.1,14.6,15.1,15.6,16.1,16.6,17.1,17.6,18.1,18.6,19.1,19.7,20.2,20.7,21.2,21.7,22.2,22.7,23.2,23.7,24.2,24.8,25.3,25.8,26.3,26.8,27.3,27.8,28.3,28.8,29.3,29.8,30.4,30.9,31.4,31.9,32.4,32.9,33.4,33.9,34.4,34.9,35.5,36,36.5,37,37.5,38,38.5,39,39.5,40,40.5,41.1,41.6,42.1,42.6,43.1,43.6,43.6,43.6,42.6,31.6,16.6,10,10,10,10,10,10,10,10,10,10,10],
      pts: [[0,0],[80,0],[170,-10],[230,-60],[290,-120],[370,-130],[430,-80],[490,-20],[560,0],[640,0],[679,9],[712,32],[733,65],[740,104],[732,142],[710,174],[677,194],[640,201],[603,192],[573,171],[553,140],[547,104],[555,69],[576,40],[606,21],[640,15],[674,23],[702,42],[720,71],[725,104],[718,136],[699,163],[672,180],[640,186],[609,178],[584,160],[567,134],[562,104],[569,75],[586,50],[611,35],[640,30],[668,36],[691,53],[706,77],[710,104],[704,131],[688,152],[666,166],[640,171],[615,165],[594,150],[581,128],[577,104],[583,80],[597,61],[617,49],[640,45],[662,50],[680,64],[692,82],[695,104],[690,125],[678,142],[660,152],[640,156],[621,151],[605,139],[595,123],[592,104],[597,86],[608,72],[623,62],[640,60],[690,60],[760,60],[792,60],[835,60],[890,60],[930,60],[985,60],[1045,60],[1115,60],[1185,60],[1265,60],[1265,-630],[-280,-630],[-280,0],[-160,0],[-60,0]] },
  };

  const PISTES = {}; // pistes dessinées par les joueurs : id -> { name, pts, ...options }, rempli par pistes.js

  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Spline fermée puis rééchantillonnage tous les ~1 m
  function resample(pts) {
    const n = pts.length, raw = [];
    for (let i = 0; i < n; i++) {
      const p = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
      const T = [0]; for (let k = 1; k < 4; k++) T[k] = T[k - 1] + Math.sqrt(HYP(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      for (let j = 0; j < 60; j++) {
        const t = T[1] + (T[2] - T[1]) * j / 60, q = [0, 1].map(d => {
          const L = (a, b, ta, tb) => a + (b - a) * (t - ta) / (tb - ta);
          const a1 = L(p[0][d], p[1][d], T[0], T[1]), a2 = L(p[1][d], p[2][d], T[1], T[2]), a3 = L(p[2][d], p[3][d], T[2], T[3]);
          return L(L(a1, a2, T[0], T[2]), L(a2, a3, T[1], T[3]), T[1], T[2]);
        });
        raw.push(q);
      }
    }
    const cum = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; cum[i] = cum[i - 1] + HYP(b[0] - a[0], b[1] - a[1]); }
    const total = cum[raw.length], N = Math.round(total); let k = 0; const out = [];
    for (let i = 0; i < N; i++) {
      const s = total * i / N; while (cum[k + 1] < s) k++;
      const f = (s - cum[k]) / (cum[k + 1] - cum[k]), a = raw[k], b = raw[(k + 1) % raw.length];
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    // lissage léger
    for (let it = 0; it < 30; it++) { const c = out.map(p => p.slice()); for (let i = 0; i < N; i++) for (let d = 0; d < 2; d++) out[i][d] = (c[(i + N - 1) % N][d] + 2 * c[i][d] + c[(i + 1) % N][d]) / 4; }
    return out;
  }

  // Pistes de joueurs : altitudes données point par point (o.zp), traduites en repères [fraction du tour, altitude]
  function reperes(P, pts, zp, croise) { // croise : la route repasse au même endroit, on cherche donc le prochain passage et pas le plus proche de tout le tour
    const N = P.length, L = [[0, zp[0]]]; let av = 0;
    for (let k = 1; k < pts.length; k++) { let bi = 0, bd = 1e18; const m = croise ? Math.min(N, av + 40 + Math.ceil(HYP(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) * 1.6)) : N; for (let i = av + 1; i < m; i++) { const dx = P[i][0] - pts[k][0], dy = P[i][1] - pts[k][1], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } } if (bi > av && bi < N - 1) { L.push([bi / N, zp[k]]); av = bi; } }
    L.push([1, zp[0]]); return L;
  }
  // Méga saut : un tremplin de 24 m, à poser en haut d'une descente. Le vol se compte en hauteur vraie (voir pas2), il faut donc `croix` sur le circuit. Pas de vitesse minimale : la route continue dessous
  const MEGA = { len: 24, h: 3.4 }, RELIEF = { touge: 1, canyon: 1, boue: 1 };
  // Pièce posée à la main sur une piste de joueur : { k, i (mètre), off, ... } ; les listes de t sont celles de garnir
  function piece(t, p) {
    const HW = t.hw, boue = t.theme === 'boue', i = p.i, s = t.S[i];
    if (p.k === 'saut') {
      const len = boue ? 10 : 15, h = boue ? 1.5 : 2.1; t.sauts.push({ s, len, h, w: p.demi ? HW * .42 : HW + 1, off: p.demi ? p.off : 0, plein: !p.demi });
      if (p.epave) for (const o of [-2.6, 2.6]) poser(t, p.epave, i + len + (boue ? 6 : 12), o, Math.PI / 2, true);
    } else if (p.k === 'mega') t.sauts.push({ s, len: MEGA.len, h: MEGA.h, w: HW + 1, off: 0, plein: true, mega: true });
    else if (p.k === 'bosses') for (let j = 0; j < 5; j++) t.sauts.push({ s: t.S[i + j * 8], len: 7, h: .36, w: HW + 1, off: 0, bosse: true, plein: true });
    else if (p.k === 'zone') t.zones.push(p.type === 'eau' ? { s, len: p.len, off: 0, w: HW + 1, g: .8, d: .55, type: 'eau' } : { s, len: p.len, off: p.off, w: p.w, g: .55, d: .38, type: 'boue' });
    else poser(t, p.k, i, p.off, p.travers ? Math.PI / 2 : 0);
  }

  const APRES = 190, AVANT = 70;
  /* Objets posés sur la piste : longueur, largeur et hauteur en mètres. En collision, chacun est une rangée de cercles. */
  const OBJETS = { baril: [.9, .9, 1.1], rocher: [3, 3, 2.2], voiture: [4.4, 1.9, 1.4], bus: [10.5, 2.6, 3], conteneur: [6.1, 2.5, 2.6], tronc: [6.5, 1, .9], caisse: [1.8, 1.8, 1.7], beton: [4, .9, 1], pneus: [2.2, 2.2, 1.3], arbre: [1.1, 1.1, 9] };
  const GARNI = { stade: ['pneus', 'beton', 'caisse', 'beton'], tokyo: ['voiture', 'beton', 'conteneur', 'caisse', 'voiture'], touge: ['rocher', 'baril', 'beton'], canyon: ['rocher', 'baril', 'voiture', 'rocher'], boue: ['tronc', 'rocher', 'arbre', 'tronc'] };
  function poser(t, type, i, off, tour = 0, saut = false) { // ajoute un objet, orienté comme la route plus `tour`
    const [L, l, h] = OBJETS[type], x = t.X[i] - t.TY[i] * off, y = t.Y[i] + t.TX[i] * off, a = Math.atan2(t.TY[i], t.TX[i]) + tour, r = l / 2, n = Math.max(1, Math.ceil((L - l) / (l * .8)) + 1);
    const af = ATAN2(t.TY[i], t.TX[i]) + tour; t.objets.push({ type, x, y, h: a, s: t.S[i], i, off, saut, L, l, haut: h }); for (let k = 0; k < n; k++) { const d = n > 1 ? (k / (n - 1) - .5) * (L - l) : 0; t.obs.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, fx: x + COS(af) * d, fy: y + SIN(af) * d, r, h, i, saut, o: t.objets.length - 1 }); }
    return L * Math.abs(Math.sin(tour)) + l * Math.abs(Math.cos(tour));
  }
  function garnir(t, o) { // répartit tremplins, bosses, boue et obstacles, toujours de la même façon pour un circuit donné
    const r = rng([...t.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)), fin = t.open ? t.fin - 60 : t.N - 40, HW = t.hw, pris = [[0, 70], [t.open ? t.fin - 60 : t.N - 40, t.N]], libre = (a, b) => !pris.some(p => a < p[1] && b > p[0]), boue = t.theme === 'boue';
    const droites = []; let run = 0; for (let i = 60; i <= fin; i++) { if (i < fin && Math.abs(t.K[i]) < .0045) run++; else { if (run > 60) droites.push([i - run, run]); run = 0; } } droites.sort((a, b) => b[1] - a[1]);
    // Tremplins : au début des lignes droites, avec la place de retomber. Un sur deux tient toute la largeur ; les autres laissent un passage à côté.
    const vol = boue ? 62 : t.drift ? 88 : 100; let n = 0; for (let tour = 0; tour < 3 && n < (o.sauts || 0); tour++) for (const [a, l] of droites) {
      if (n >= o.sauts) break; const s = a + 8 + tour * (vol + 30); if (s + vol > a + l + 20 || !libre(s - 6, s + vol)) continue; const plein = n % 2 === 0, h = boue ? 1.5 : 2.1, w = plein ? HW + 1 : HW * .42, off = plein ? 0 : (n % 4 === 1 ? 1 : -1) * HW * .5, len = boue ? 10 : 15;
      t.sauts.push({ s: t.S[s], len, h, w, off, plein }); pris.push([s - 14, s + vol]);
      if (o.obs || !boue) { const i = s + len + (boue ? 6 : 12); poser(t, boue ? 'tronc' : t.theme === 'canyon' || t.theme === 'tokyo' ? 'voiture' : 'pneus', i, off + (plein ? -2.6 : 0), Math.PI / 2, true); if (plein) poser(t, boue ? 'tronc' : t.theme === 'stade' ? 'pneus' : 'voiture', i, 2.6, Math.PI / 2, true); } n++;
    }
    const place = (len, kmax) => { for (let k = 0; k < 200; k++) { const i = 70 + Math.floor(r() * (fin - 80)); let q = 0; for (let j = 0; j < len; j += 4) q = Math.max(q, Math.abs(t.K[(i + j) % t.N])); if (q < kmax && libre(i, i + len)) return i; } return -1; };
    for (let k = 0; k < (o.bosses || 0); k++) { const i = place(44, .012); if (i < 0) break; pris.push([i - 6, i + 48]); for (let j = 0; j < 5; j++) t.sauts.push({ s: t.S[i + j * 8], len: 7, h: .3 + r() * .12, w: HW + 1, off: 0, bosse: true, plein: true }); }
    for (let k = 0; k < (o.boue || 0); k++) { const len = 22 + r() * 34, i = place(len + 6, .03); if (i < 0) break; pris.push([i - 14, i + len + 14]); const gue = k % 4 === 3, large = gue || r() < .4; t.zones.push({ s: t.S[i], len, off: large ? 0 : (r() < .5 ? 1 : -1) * HW * .45, w: large ? HW + 1 : HW * .6, g: gue ? .8 : .55, d: gue ? .55 : .38, type: gue ? 'eau' : 'boue' }); }
    // Obstacles : un passage d'au moins 5,5 m reste toujours ouvert, et il change de côté
    let cote = r() < .5 ? 1 : -1; for (let k = 0; k < (o.obs || 0); k++) { const i = place(26, .02); if (i < 0) break; pris.push([i - 30, i + 34]); const L = GARNI[t.theme], type = L[Math.floor(r() * L.length)], [lo, la] = OBJETS[type], travers = lo > 3 && r() < .6, l = travers ? lo : la, mi = r() < .3 && HW * 2 - l > 13; const off = mi ? (r() - .5) * 1.5 : cote * Math.max(0, HW - 5.6 - l / 2) * (.75 + r() * .25); cote = -cote;
      poser(t, type, i, off, travers ? Math.PI / 2 : (r() - .5) * .5); const reste = Math.sign(off || 1); if (!mi && l < 4) poser(t, type, i + 1, off + reste * (l + .5) > HW - 1 ? off : off + reste * (l + .4), travers ? Math.PI / 2 : (r() - .5) * .4); }
    for (const p of o.pose || []) piece(t, p);
    t.obs.sort((a, b) => a.i - b.i); t.zones.sort((a, b) => a.s - b.s); t.sauts.sort((a, b) => a.s - b.s);
    // Pour chaque mètre : les obstacles assez proches pour toucher (A, B) et ceux que les capteurs voient (C, D)
    const N = t.N; for (const [A, B, av, ar] of [['obsA', 'obsB', 9, 9], ['obsC', 'obsD', 120, 6]]) { t[A] = new Int32Array(N); t[B] = new Int32Array(N); for (let i = 0; i < N; i++) { let a = 0; while (a < t.obs.length && t.obs[a].i < i - ar) a++; let b = a; while (b < t.obs.length && t.obs[b].i <= i + av) b++; t[A][i] = a; t[B][i] = b; } }
    // Voie libre : décalage conseillé pour passer entre les obstacles, adouci (pilote de référence, guide à l'écran)
    const V = t.voie = new Float32Array(N), but = new Float32Array(N).fill(NaN); for (const q of t.objets) if (!q.saut) { const demi = (Math.abs(q.off) < .8 ? 0 : 0) + (q.L * Math.abs(Math.sin(q.h - Math.atan2(t.TY[q.i], t.TX[q.i]))) + q.l) / 2, g = q.off + demi, d = q.off - demi, v = HW - g > d + HW ? (HW + g) / 2 : (d - HW) / 2; for (let j = -4; j <= 5; j++) { const i = (q.i + j + N) % N; but[i] = isNaN(but[i]) || Math.abs(v) > Math.abs(but[i]) ? v : but[i]; } }
    for (const j of t.sauts) if (!j.plein) { const v = j.off > 0 ? (j.off - j.w - HW) / 2 : (j.off + j.w + HW) / 2, a = Math.round(j.s); for (let k = -4; k < j.len + 24; k++) but[(a + k + N) % N] = v; }
    if (o.pose) t.but = but.slice(); // piste de joueur : semer garde ces passages en plus de ceux des tas
    for (let it = 0; it < 260; it++) for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; V[i] = isNaN(but[i]) ? (V[a] + V[b]) / 2 * .9995 : but[i]; }
  }
  /* ---------- tas ----------
     Trois genres. r, haut : rayon et hauteur (m) ; perte : part de vitesse perdue en plein centre ; nez : angle maximal de déviation (rad) ;
     adh, dure : adhérence après le choc et sa durée (s) ; vol : petite envolée (m/s vers le haut) au-delà de 26 m/s. */
  const TAS = {
    feuilles: { r: 2.1, haut: 1.3, perte: .07, nez: .08, adh: .76, dure: .45, vol: 0 },
    bonhomme: { r: 1.5, haut: 2.3, perte: .11, nez: .14, adh: .88, dure: .35, vol: 0 },
    pneus: { r: 1.7, haut: 1.5, perte: .17, nez: .21, adh: .9, dure: .35, vol: 1.3 },
  }, FLANC = .95; // demi-largeur de la voiture au contact
  function semer(t, o) { // pose les tas, puis trace la voie conseillée qui les contourne tous
    const N = t.N, HW = t.hw; t.tas = o.tas.map(([genre, i, off]) => ({ genre, i, off })).sort((a, b) => a.i - b.i);
    t.tas.forEach((q, k) => { const g = TAS[q.genre], i = q.i; q.k = k; q.x = t.X[i] - t.TY[i] * q.off; q.y = t.Y[i] + t.TX[i] * q.off; q.h = ATAN2(t.TY[i], t.TX[i]); q.r = g.r; q.haut = g.haut; q.s = t.S[i]; });
    for (const [i, len, off, w, type] of o.flaques || []) t.zones.push({ s: t.S[i], len, off, w, g: type === 'eau' ? .8 : .55, d: type === 'eau' ? .55 : .38, type }); t.zones.sort((a, b) => a.s - b.s);
    const V = t.voie, but = t.but || new Float32Array(N).fill(NaN);
    for (const q of t.tas) { // le plus large passage libre à cet endroit, au plus près du milieu de la route
      const L = t.tas.filter(p => Math.abs(p.i - q.i) < 9).map(p => [p.off - p.r, p.off + p.r]).sort((a, b) => a[0] - b[0]); let bas = -HW, best = [0, 0]; for (const [a, b] of [...L, [HW, HW]]) { if (a - bas > best[1] - best[0]) best = [bas, a]; bas = Math.max(bas, b); }
      q.libre = best[1] - best[0]; const bord = b => Math.abs(b) >= HW ? Math.min(1.9, q.libre / 2) : Math.min(3.2, Math.max(-best[0], best[1]) >= HW ? q.libre - 1.9 : q.libre / 2), v = Math.max(best[0] + bord(best[0]), Math.min(best[1] - bord(best[1]), 0)); for (let j = -14; j <= 20; j++) { const n = (q.i + j + N) % N; if (t.tas.every(p => { let d = Math.abs(p.i - n); d = Math.min(d, N - d); return p.i === q.i || d >= Math.abs(j); })) but[n] = v; } // tenue avant et après le tas : un pilote qui vise loin devant ne coupe pas dedans
    }
    for (let it = 0; it < 260; it++) for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; V[i] = isNaN(but[i]) ? (V[a] + V[b]) / 2 * .9995 : but[i]; }
  }
  const tourDe = (t, c) => Math.floor(c.s / t.L); // numéro du tour en cours, à comparer à c.tasTour[k]
  /* Un tas percuté. Bien centré : on perd de la vitesse, mais on file droit. Sur le bord : on en perd moins, mais le nez part du côté opposé au tas et la route se rapproche du mur.
     Uniquement des opérations exactes par norme : même résultat partout. c.tasE > 0 : le tas était du côté des décalages positifs (off), la voiture part vers les négatifs. */
  function percuter(t, c) {
    const tour = tourDe(t, c), N = t.N;
    for (const q of t.tas) {
      let d = q.i - c.idx; if (d > N / 2) d -= N; else if (d < -N / 2) d += N; if (d > 7 || d < -7 || c.tasTour[q.k] === tour || c.alt > q.haut) continue;
      const dx = q.x - c.x, dy = q.y - c.y, R = q.r + FLANC; if (dx * dx + dy * dy > R * R) continue;
      const g = TAS[q.genre], v = HYP(c.vx, c.vy); c.tasTour[q.k] = tour; if (v < .5) continue;
      const ux = c.vx / v, uy = c.vy / v, e = Math.max(-1, Math.min(1, (ux * dy - uy * dx) / R)), b = Math.abs(e), force = Math.min(1, v / 40);
      const f = 1 - g.perte * (1 - .7 * b) * (.55 + .45 * Math.min(1, v / 30)), a = -(e < 0 ? -1 : 1) * g.nez * Math.max(0, b - .12) / .88 * Math.min(1, (1 - b) / .1) * (.4 + .6 * force);
      const co = COS(a * .6), si = SIN(a * .6), vx = c.vx * f, vy = c.vy * f; c.vx = vx * co - vy * si; c.vy = vx * si + vy * co; c.h += a;
      const ch = cosi(c, c.h), sh = sinu(c, c.h); c.vf = c.vx * ch + c.vy * sh; c.vl = -c.vx * sh + c.vy * ch;
      c.tasG = g.dure; c.tasA = g.adh; c.tasN++; c.tasK = q.k; c.tasE = e; c.tasF = force * (1 - .6 * b);
      if (g.vol && v > 26 && b < .75 && !c.air) { c.air = true; c.vol = 0; c.alt += .04; c.vz = g.vol * force; }
      return; // un seul tas par pas de calcul : tasN, tasK et tasE décrivent toujours un seul choc
    }
  }
  /* ---------- routes qui se croisent ----------
     Quand la route repasse sur elle-même, un des deux passages monte. Tout se calcule sur des nœuds tous les PASN mètres :
     un « croisement » est un groupe de couples (a, b) de nœuds dont les routes se touchent ; b, le plus loin du départ, passe dessus sauf choix contraire.
     choix : [[x, y, inverse, tunnel]] en mètres, retrouvé par sa place sur la carte. base : altitudes voulues (ou null), mètre par mètre.
     Rend { Z, sol, L } : Z la route, sol le terrain dessous (jamais plus haut que la route du bas), L les croisements { a, b, x, y, haut, bas, inverse, tunnel, d, vide }, a et b en mètres du circuit.
     Seulement des opérations exactes par norme : même route sur tous les appareils. */
  const VIDE = 7.6, PASN = 8;
  function croisements(X, Y, N, coupe, hw) {
    const M = Math.ceil(N / PASN), r = hw * 2 + 11, r2 = r * r, G = new Map(), cle = (a, b) => (a + 500) * 4096 + b + 500, at = k => Math.min(N - 1, k * PASN), P = [];
    for (let k = 0; k < M; k++) { const i = at(k), c = cle(Math.floor(X[i] / r), Math.floor(Y[i] / r)); G.has(c) ? G.get(c).push(k) : G.set(c, [k]); }
    for (let a = 0; a < M; a++) { const i = at(a), u0 = Math.floor(X[i] / r), v0 = Math.floor(Y[i] / r); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const b of G.get(cle(u0 + u, v0 + v)) || []) {
      const j = at(b); if (j <= i + 44) continue; if (N - j + i < 45 && (coupe < 0 || j > coupe && i <= coupe)) continue; const dx = X[i] - X[j], dy = Y[i] - Y[j], d2 = dx * dx + dy * dy; if (d2 < r2) P.push([a, b, d2]); } }
    // couples voisins : un même croisement
    const T = new Map(), k2 = (a, b) => a * 65536 + b; P.forEach((p, n) => T.set(k2(p[0], p[1]), n)); const vu = new Uint8Array(P.length), L = [];
    P.sort((p, q) => p[0] - q[0] || p[1] - q[1]); P.forEach((p, n) => T.set(k2(p[0], p[1]), n));
    for (let n = 0; n < P.length; n++) if (!vu[n]) { const C = [], F = [n]; vu[n] = 1; while (F.length) { const p = P[F.pop()]; C.push(p); for (let u = -2; u < 3; u++) for (let v = -2; v < 3; v++) { const m = T.get(k2(p[0] + u, p[1] + v)); if (m !== undefined && !vu[m]) { vu[m] = 1; F.push(m); } } }
      let m = C[0], pire = 1e18; for (const p of C) { let e = 1e18; const i0 = at(p[0]), j0 = at(p[1]); for (let u = -4; u < 5; u += 2) for (let v = -4; v < 5; v += 2) { const i = i0 + u, j = j0 + v; if (i < 0 || j >= N) continue; const dx = X[i] - X[j], dy = Y[i] - Y[j]; e = Math.min(e, dx * dx + dy * dy); } p[3] = e; if (e < pire) { pire = e; m = p; } }
      let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1; for (const p of C) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); }
      const i = at(m[0]); L.push({ C, a: i, b: at(m[1]), a0: at(a0), a1: at(a1), b0: at(b0), b1: at(b1), x: (X[i] + X[at(m[1])]) / 2, y: (Y[i] + Y[at(m[1])]) / 2, d: Math.sqrt(pire) }); }
    // Boucle : un croisement à cheval sur la ligne de départ est vu deux fois, avant et après la ligne ; la seconde moitié suit la première
    if (coupe < 0) for (const c of L) { c.fin = c.b > N - 110; if (c.a0 < 25) c.suite = L.find(q => q !== c && q.b1 > N - 25 && q.a1 > c.b0 - 25 && q.a0 < c.b1 + 25) || null; }
    return L.filter(c => c.d < hw * 2 + 6);
  }
  function etager(X, Y, N, coupe, hw, base, choix, L = croisements(X, Y, N, coupe, hw)) {
    const M = Math.ceil(N / PASN), at = k => Math.min(N - 1, k * PASN), F = n => new Float64Array(n), B = F(M); if (base) for (let k = 0; k < M; k++) B[k] = base[at(k)];
    for (const c of L) { const q = (choix || []).find(q => (q[0] - c.x) * (q[0] - c.x) + (q[1] - c.y) * (q[1] - c.y) < 1600); c.inverse = !!(q && q[2]); c.tunnel = !!(q && q[3]); const e = base ? base[c.b] - base[c.a] : 0; c.dessus = (e < -3 || !!c.fin && e < 3) === c.inverse; } // vrai : b passe dessus. Juste avant l'arrivée, b reste en bas : le départ est au sol
    for (const c of L) if (c.suite) c.dessus = !c.suite.dessus;
    // Le passage du haut reste à VIDE mètres de l'autre ; ses rampes s'étalent toutes seules
    let U = Float64Array.from(B), h = VIDE + .5, Z = F(N); const tenir = () => { for (const c of L) for (const p of c.C) { const [a, b] = c.dessus ? p : [p[1], p[0]]; if (U[b] < U[a] + h) U[b] = U[a] + h; } };
    const joint = coupe < 0 ? -1 : Math.floor(coupe / PASN); // en ligne : le bout de la route ne tire pas sur la grille de départ
    const lisse = (A, n, m, j, f) => { for (let it = 0; it < n; it++) { let p = j === m - 1 ? A[m - 1] : A[m - 1]; const p0 = A[0]; for (let i = 0; i < m; i++) { const c = A[i], s = i === j ? c : i + 1 < m ? A[i + 1] : p0, q = i === j + 1 && j >= 0 ? c : p; A[i] = (q + 2 * c + s) / 4; p = c; } if (f) f(); } };
    const debut = k => at(k) < 64 || at(k) > N - 24; let pied = false; // pied : au monde plat, un pont proche ne soulève pas le départ, sa rampe se fait plus courte
    for (let essai = 0; essai < 5; essai++) {
      const D = F(M); tenir(); for (let it = 0; it < 260; it++) { for (let k = 0; k < M; k++) D[k] = U[k] - B[k]; lisse(D, 1, M, joint); for (let k = 0; k < M; k++) U[k] = B[k] + (pied && debut(k) ? 0 : Math.max(0, D[k])); tenir(); }
      for (let i = 0; i < N; i++) { const k = Math.floor(i / PASN), a = at(k), n = k + 1 < M ? k + 1 : 0, e = k + 1 < M ? at(k + 1) : N, f = (i - a) / (e - a), l = U[k] - B[k], m = k === joint ? l : U[n] - B[n]; Z[i] = (base ? base[i] : 0) + l + (m - l) * f; }
      lisse(Z, base ? 40 : 110, N, coupe); let pire = 1e9;
      for (const c of L) { c.vide = 1e9; for (const p of c.C) if (p[3] < (hw * 2 + 3) * (hw * 2 + 3)) { const [a, b] = c.dessus ? p : [p[1], p[0]]; c.vide = Math.min(c.vide, Z[at(b)] - Z[at(a)]); } if (c.vide === 1e9) c.vide = Z[at(c.dessus ? c.b / PASN : c.a / PASN)] - Z[at(c.dessus ? c.a / PASN : c.b / PASN)]; pire = Math.min(pire, c.vide); }
      if (!pied && !(base && base[0] > .01)) { let l = 0; for (let j = -20; j < 60; j++) l = Math.max(l, Z[(j + N) % N]); if (l > .55) { pied = true; continue; } }
      if (pire >= VIDE - .3) break; h += Math.min(3, VIDE - pire + .1);
    }
    // Terrain : la route du bas commande, puis il remonte vers l'autre en pente douce
    const W = F(M); for (let k = 0; k < M; k++) W[k] = base ? Z[at(k)] : 0; if (base) for (let it = 0; it < 6; it++) { for (const c of L) for (const p of c.C) { const [a, b] = c.dessus ? p : [p[1], p[0]]; if (W[b] > W[a]) W[b] = W[a]; } for (let q = 0; q < 2; q++) { for (let k = 0; k < M; k++) { const n = (k + 1) % M; if (k !== joint && W[n] > W[k] + PASN * .3) W[n] = W[k] + PASN * .3; } for (let k = M - 1; k >= 0; k--) { const n = (k + 1) % M; if (k !== joint && W[k] > W[n] + PASN * .3) W[k] = W[n] + PASN * .3; } } }
    const sol = F(N); if (base) { for (let i = 0; i < N; i++) { const k = Math.floor(i / PASN), a = at(k), n = k + 1 < M ? k + 1 : 0, e = k + 1 < M ? at(k + 1) : N, f = (i - a) / (e - a), c0 = Z[a] - W[k], c1 = k === joint ? c0 : Z[at(n)] - W[n]; sol[i] = Math.min(Z[i], Z[i] - c0 - (c1 - c0) * f); } lisse(sol, 60, N, coupe); for (let i = 0; i < N; i++) if (sol[i] > Z[i] - .25) sol[i] = Z[i]; }
    for (const c of L) { c.haut = c.dessus ? c.b : c.a; c.bas = c.dessus ? c.a : c.b; }
    return { Z, sol, L };
  }
  /* Une route qui se superpose n'a plus une seule carte des distances : chaque tronçon a la sienne, qui voit assez loin devant pour les capteurs
     mais s'arrête avant de se recouvrir. dist, ray et zAt la choisissent avec le rang de la voiture sur le circuit. */
  const TRONC = 64;
  function tronconner(t) {
    const { X, Y, N, coupe, hw } = t, L = [], M = hw + 4, w = (hw * 2 + 8) * (hw * 2 + 8);
    for (let a = 0; a < N; a += TRONC) {
      let d = a, f = Math.min(N, a + TRONC) - 1; const V = []; for (let i = d; i <= f; i += 2) V.push(i);
      const ok = i => { const q = (i + N) % N; for (const j of V) if (Math.abs(i - j) > 44) { const o = (j + N) % N, dx = X[q] - X[o], dy = Y[q] - Y[o]; if (dx * dx + dy * dy < w) return false; } return true; };
      for (let k = 0; k < 170 && f - d < N - 60 && (f + N) % N !== coupe; k++) { if (k % 2 === 0) { if (!ok(f + 1)) break; V.push(f + 1); } f++; } for (let k = 0; k < 60 && f - d < N - 60 && (d - 1 + N) % N !== coupe; k++) { if (k % 2 === 0) { if (!ok(d - 1)) break; V.push(d - 1); } d--; }
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = d; i <= f; i++) { const q = (i + N) % N; x0 = Math.min(x0, X[q]); y0 = Math.min(y0, Y[q]); x1 = Math.max(x1, X[q]); y1 = Math.max(y1, Y[q]); } x0 = Math.floor(x0 - M - 2); y0 = Math.floor(y0 - M - 2);
      const W = Math.ceil(x1 - x0 + M + 2) + 1, H = Math.ceil(y1 - y0 + M + 2) + 1, D = new Float32Array(W * H).fill(hw + 6), R = Math.ceil(M);
      for (let i = d; i < f; i++) { const q = (i + N) % N, b = (q + 1) % N, ex = X[b] - X[q], ey = Y[b] - Y[q], L2 = ex * ex + ey * ey, cx = Math.round(X[q] - x0), cy = Math.round(Y[q] - y0);
        for (let gy = Math.max(0, cy - R); gy <= Math.min(H - 1, cy + R); gy++) for (let gx = Math.max(0, cx - R); gx <= Math.min(W - 1, cx + R); gx++) { const px = gx + x0 - X[q], py = gy + y0 - Y[q], u = Math.max(0, Math.min(1, (px * ex + py * ey) / L2)), e = HYP(px - u * ex, py - u * ey), g = gy * W + gx; if (e < D[g]) D[g] = e; } }
      L.push({ D, W, H, x0, y0 });
    }
    return L;
  }
  const REGLAGES = { base: { grip: GRIP, glisse: GRIP, eng: ENGINE, frein: BRAKE, vmax: VMAX }, drift: { grip: DGRIP, glisse: SLIDE, eng: ENGINE, frein: BRAKE, vmax: VMAX }, boue: { grip: 20, glisse: 16.5, eng: 15, frein: 25, vmax: 52 } };
  // Altitude mètre par mètre, d'après les repères z ([fraction du tour, altitude]) ; remplit Z
  function altitudes(X, Y, NB, z, Z = new Float64Array(NB)) {
    const S = new Float64Array(NB + 1); for (let i = 0; i < NB; i++) S[i + 1] = S[i] + HYP(X[(i + 1) % NB] - X[i], Y[(i + 1) % NB] - Y[i]);
    for (let i = 0; i < NB; i++) { const u = S[i] / S[NB]; let k = 0; while (z[k + 1][0] < u) k++; const [a, b] = [z[k], z[k + 1]], f = (u - a[0]) / (b[0] - a[0]); Z[i] = a[1] + (b[1] - a[1]) * f; }
    for (let it = 0; it < 500; it++) { let p = Z[NB - 1]; const z0 = Z[0]; for (let i = 0; i < NB; i++) { const c = Z[i]; Z[i] = (p + 2 * c + (i + 1 < NB ? Z[i + 1] : z0)) / 4; p = c; } }
    return Z;
  }
  function buildTrack(id, name, pts, o = {}) {
    const HW = o.hw || Sim_HW;
    const P = resample(pts); if (o.zp) o = { ...o, z: reperes(P, pts, o.zp, !!o.croix) };
    const NB = P.length, F64 = n => new Float64Array(n); let fin = 0;
    let X = F64(NB), Y = F64(NB), TX = F64(NB), TY = F64(NB), K = F64(NB), Z = o.z && F64(NB), G = o.z && F64(NB);
    P.forEach((p, i) => { X[i] = p[0]; Y[i] = p[1]; });
    for (let i = 0; i < NB; i++) { const a = (i + NB - 1) % NB, b = (i + 1) % NB, l = HYP(X[b] - X[a], Y[b] - Y[a]); TX[i] = (X[b] - X[a]) / l; TY[i] = (Y[b] - Y[a]) / l; }
    for (let i = 0; i < NB; i++) { const a = (i + NB - 4) % NB, b = (i + 4) % NB; let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]); d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; K[i] = d / 8; }
    // Altitude le long de l'axe (cosinus entre les repères) et pente
    if (o.z) {
      altitudes(X, Y, NB, o.z, Z);
      for (let i = 0; i < NB; i++) G[i] = (Z[(i + 1) % NB] - Z[(i + NB - 1) % NB]) / 2;
    }
    // Course en ligne (`fin` : point d'arrivée) : on ne garde que la route utile, plus APRES mètres pour freiner et AVANT mètres derrière la grille.
    // Entre les échantillons `coupe` et `coupe + 1`, la route s'arrête : les deux bouts sont loin l'un de l'autre.
    let coupe = -1;
    if (o.fin) {
      let bd = 1e9; const [fx, fy] = pts[o.fin]; for (let i = 0; i < NB; i++) { const d = HYP(X[i] - fx, Y[i] - fy); if (d < bd) { bd = d; fin = i; } }
      const cut = a => { if (!a) return a; const r = F64(fin + APRES + AVANT); r.set(a.subarray(0, fin + APRES)); r.set(a.subarray(NB - AVANT), fin + APRES); return r; };
      [X, Y, TX, TY, K, Z, G] = [X, Y, TX, TY, K, Z, G].map(cut); coupe = fin + APRES - 1;
    }
    let croix = null, sol = null; if (o.croix) { const e = etager(X, Y, X.length, coupe, HW, Z || null, o.croix); croix = e.L; if (Z || croix.length) { sol = Z && RELIEF[o.theme] ? e.sol : null; Z = e.Z; const n = X.length; G = F64(n); for (let i = 0; i < n; i++) G[i] = i === coupe || i === coupe + 1 && coupe >= 0 ? 0 : (Z[(i + 1) % n] - Z[(i + n - 1) % n]) / 2; } }
    const N = X.length, S = F64(N + 1), SEG = F64(N);
    for (let i = 0; i < N; i++) { const b = (i + 1) % N; SEG[i] = i === coupe ? 1 : HYP(X[b] - X[i], Y[b] - Y[i]); S[i + 1] = S[i] + SEG[i]; }
    const M = HW + 4, x0 = Math.min(...X) - M - 2, y0 = Math.min(...Y) - M - 2, x1 = Math.max(...X) + M + 2, y1 = Math.max(...Y) + M + 2;
    const W = Math.ceil(x1 - x0) + 1, H = Math.ceil(y1 - y0) + 1;
    const D = new Float32Array(W * H).fill(HW + 6), I = new Int32Array(W * H).fill(-1);
    for (let i = 0; i < N; i++) {
      if (i === coupe) continue; const b = (i + 1) % N, ex = X[b] - X[i], ey = Y[b] - Y[i], L2 = ex * ex + ey * ey;
      const cx = Math.round(X[i] - x0), cy = Math.round(Y[i] - y0), R = Math.ceil(M);
      for (let gy = Math.max(0, cy - R); gy <= Math.min(H - 1, cy + R); gy++) for (let gx = Math.max(0, cx - R); gx <= Math.min(W - 1, cx + R); gx++) {
        const px = gx + x0 - X[i], py = gy + y0 - Y[i], t = Math.max(0, Math.min(1, (px * ex + py * ey) / L2)), d = HYP(px - t * ex, py - t * ey), g = gy * W + gx;
        if (d < D[g]) { D[g] = d; I[g] = i; }
      }
    }
    const t = { id, name, hw: HW, theme: o.theme || 'stade', drift: !!o.drift, ks: o.ks || 2.2, nw: o.drift || o.obs || o.sauts || o.boue || o.tas || o.pose || o.croix ? NW2 : NW, X, Y, TX, TY, K, S, N, L: S[N], laps: o.laps || 1, open: false, fin: 0, coupe, LR: S[N] * (o.laps || 1), D, I, W, H, x0, y0, box: [x0, y0, x1, y1] };
    if (o.fin) { t.open = true; t.fin = fin; t.LR = S[fin]; }
    t.max = Math.max(200, t.LR / 7); // durée maximale d'une course (s)
    if (Z) { t.Z = Z; t.G = G; }
    if (o.croix) { t.croix = croix; t.sol = sol; t.etages = tronconner(t); } // sol : terrain sous la route (null : terrain plat, à 0)
    if (o.points || o.obs || o.sauts || o.boue || o.bosses || o.tas || o.pose || o.croix || o.theme === 'boue') { // conduite étendue (voir pas2)
      t.plus = true; t.points = !!o.points; t.bonus = o.points || o.theme === 'boue' ? 0 : BONUS; t.limite = t.LR / 13; t.phy = { ...REGLAGES[o.theme === 'boue' ? 'boue' : o.drift ? 'drift' : 'base'], ks: o.drift ? 25 * t.ks : GRIP * 1.22 };
      t.obs = []; t.objets = []; t.sauts = []; t.zones = []; garnir(t, o); if (o.tas) semer(t, o);
    }
    // Accélérateurs : milieu des deux plus longues lignes droites (hors départ)
    const flat = []; let run = 0;
    const NP = t.open ? t.fin - 60 : N; for (let i = 30; i < NP; i++) { if (Math.abs(K[i]) < 0.006) run++; else { if (run > 25) flat.push([run, i - run]); run = 0; } }
    if (run > 25) flat.push([run, NP - run]);
    flat.sort((a, b) => b[0] - a[0]);
    t.pads = o.pads ? o.pads.map(p => ({ s: S[p.i], len: 9, off: p.off, w: 2.6 })) : o.drift ? [] : flat.slice(0, 3).map(([r, s], k) => ({ s: s + r * 0.3, len: 9, off: k % 2 ? -3 : 3, w: 2.6 }));
    return t;
  }

  // Le circuit se croise-t-il / virages trop serrés ?
  function valid(t) {
    let kmax = 0; for (const k of t.K) kmax = Math.max(kmax, Math.abs(k)); if (kmax > 1 / (t.hw + (t.drift ? 2.8 : 5.5))) return false;
    for (let i = 0; i < t.N; i += 4) for (let j = i + 45; j < t.N; j += 4) { if (t.N - j + i < 45) break; if (HYP(t.X[i] - t.X[j], t.Y[i] - t.Y[j]) < t.hw * 2 + 6) return false; }
    return true;
  }
  function randomTrack(seed, genre) {
    const drift = genre !== 'r', canyon = genre === 'c', boue = genre === 'b';
    for (let k = 0; k < 400; k++) {
      const r = rng(seed * 1000 + k), n = 10 + Math.floor(r() * 5), pts = [];
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i + (r() - .5) * .5) / n * 2 * Math.PI, d = .5 + r() * .65; pts.push([Math.cos(a) * 190 * d, Math.sin(a) * 135 * d]); }
      const p = pts.map(q => q.slice()), t0 = resample(p);
      // départ sur la portion la plus droite
      let best = 0, bv = 1e9; const N = t0.length;
      for (let i = 0; i < N; i += 5) { let v = 0; for (let j = -10; j < 60; j += 5) { const a = t0[(i + j + N) % N], b = t0[(i + j + 5 + N) % N], c = t0[(i + j + 10 + N) % N]; v += Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])); } if (v < bv) { bv = v; best = i; } }
      const q = []; const m = Math.floor(N / 12); for (let i = 0; i < m; i++) q.push(t0[(best + Math.round(i * N / m)) % N]);
      const t = buildTrack(genre + seed, (boue ? 'Forêt surprise ' : canyon ? 'Canyon surprise ' : drift ? 'Tokyo surprise ' : 'Circuit surprise ') + seed, canyon || boue ? q.map(p => [p[0] * 1.7, p[1] * 1.7]) : q, boue ? { theme: 'boue', drift: true, hw: 8, ks: 1.7, boue: 7, bosses: 2, sauts: 2, z: [[0, 10], [.12, 10], [.4, 30], [.55, 28], [.8, 5], [.95, 10], [1, 10]] } : canyon ? { theme: 'canyon', drift: true, hw: 7, z: [[0, 16], [.12, 16], [.4, 40], [.55, 38], [.8, 12], [.95, 16], [1, 16]] } : drift ? { theme: 'tokyo', drift: true } : {}); if (valid(t)) return t;
    }
    return makeTrack('stade');
  }
  // Temps de référence d'un circuit : un pilote simple, toujours le même, qui suit l'axe de la route. Les médailles en découlent.
  function repere(t) {
    if (t.rep) return t.rep; if (t.points) return t.rep = scoreRef(t); const c = newCar(t), adh = t.plus ? t.phy.grip * .66 : t.drift ? 17 : 19, V = t.voie;
    while (!c.done && c.t < t.max) { const v = c.vf, i = (c.idx + Math.round(8 + v * .38)) % t.N, o = V ? V[i] : 0; let e = Math.atan2(t.Y[i] + t.TX[i] * o - c.y, t.X[i] - t.TY[i] * o - c.x) - c.h, g = 1; e -= Math.round(e / 2 / Math.PI) * 2 * Math.PI; for (let d = 0; d < 130; d += 2) { const q = (c.idx + d) % t.N, k = Math.abs(t.K[q]) + (V ? Math.abs(V[(q + 6) % t.N] - 2 * V[q] + V[(q + t.N - 6) % t.N]) / 36 : 0); if (v * v > adh / Math.max(k, .002) + 38 * d) { g = -1; break; } } step(t, c, Math.max(-1, Math.min(1, e * 4)), g, true, 0); }
    return t.rep = c.done ? c.time : t.LR / 28;
  }
  // Mode drift : score d'un pilote simple qui tient une glisse régulière, vers l'intérieur de chaque virage
  function scoreRef(t) {
    let best = 0; for (const [al, w, v0] of [[14, .42, 40], [16, .5, 34], [12, .34, 48]]) { const c = newCar(t); let sg = 1;
      while (!c.done && c.t < t.max) { const v = c.vf, i = (c.idx + Math.round(al + v * .4)) % t.N; let e = Math.atan2(t.Y[i] - c.y, t.X[i] - c.x) - Math.atan2(c.vy, c.vx), k = 0, g = 1; e -= Math.round(e / 2 / Math.PI) * 2 * Math.PI; for (let d = 5; d < 30; d += 5) k += t.K[(c.idx + d) % t.N]; if (Math.abs(k) > .03) sg = Math.sign(k); for (let d = 0; d < 130; d += 2) if (v * v > v0 / Math.max(Math.abs(t.K[(c.idx + d) % t.N]), .002) + 33 * d) { g = -1; break; }
        const f = sg * w + (v > 5 ? Math.atan2(c.vl, v) : 0); step(t, c, Math.max(-1, Math.min(1, e * 4.8 + f * 1.8)), g, true, v > 12 && f * sg > .5 ? 1 : 0); }
      best = Math.max(best, c.pts); }
    return cleDe(best || 5000);
  }
  const medailles = t => { const r = repere(t); if (t.points) { const p = ptsDe(r); return { bronze: cleDe(p * .5), argent: cleDe(p * 1.2), or: cleDe(p * 2.5), platine: cleDe(p * 4.5) }; } return { bronze: r * 1.3, argent: r * 1.12, or: r * 1.02, platine: r * .93 }; };
  const cache = {};
  function makeTrack(id) { return cache[id] ||= TRACKS[id] ? buildTrack(id, TRACKS[id].name, TRACKS[id].pts, TRACKS[id]) : PISTES[id] ? buildTrack(id, PISTES[id].name, PISTES[id].pts, PISTES[id]) : randomTrack(+id.slice(1) || 1, id[0]); }

  // Distance à l'axe de la piste, interpolée
  function dist(t, x, y, i) {
    if (t.etages && i !== undefined) t = t.etages[i / TRONC | 0];
    const fx = x - t.x0, fy = y - t.y0, ix = fx | 0, iy = fy | 0;
    if (fx < 0 || fy < 0 || ix >= t.W - 1 || iy >= t.H - 1) return HW + 6;
    const u = fx - ix, v = fy - iy, g = iy * t.W + ix, D = t.D;
    return (D[g] * (1 - u) + D[g + 1] * u) * (1 - v) + (D[g + t.W] * (1 - u) + D[g + t.W + 1] * u) * v;
  }
  // Rang du passage le plus proche de (x, y), en partant du rang k : sur une route qui se croise, on reste ainsi au bon étage
  function rang(t, x, y, k) {
    const N = t.N; let i = k, m = 1e18; for (let p = 0; p < 60; p++) { let bi = i; for (let j = -4; j <= 4; j++) { const q = (i + j + N) % N, a = x - t.X[q], b = y - t.Y[q], d = a * a + b * b; if (d < m) { m = d; bi = q; } } if (bi === i) break; i = bi; } return i;
  }
  // Altitude de la route au point (x, y)
  function zAt(t, x, y, k = t.ici) { // k : rang sur le circuit, pour choisir l'étage quand la route se croise (t.ici : le dernier donné par l'affichage)
    if (!t.Z) return 0;
    if (t.etages && k !== undefined) {
      const i = rang(t, x, y, k), m = (x - t.X[i]) * (x - t.X[i]) + (y - t.Y[i]) * (y - t.Y[i]); if (m > 900) return null;
      return t.Z[i] + t.G[i] * Math.max(-3, Math.min(3, (x - t.X[i]) * t.TX[i] + (y - t.Y[i]) * t.TY[i]));
    }
    const ix = Math.round(x - t.x0), iy = Math.round(y - t.y0); if (ix < 0 || iy < 0 || ix >= t.W || iy >= t.H) return null;
    const i = t.I[iy * t.W + ix]; if (i < 0) return null; const d = (x - t.X[i]) * t.TX[i] + (y - t.Y[i]) * t.TY[i], f = Math.max(-3, Math.min(3, d)), j = i + Math.floor(f), u = f - Math.floor(f), a = (j + t.N) % t.N;
    // Course en ligne : derrière le départ et après l'arrivée, la route s'arrête. Le sol y reste à plat : surtout ne pas aller chercher la hauteur de l'autre bout
    if (t.coupe >= 0 && (i > t.coupe ? j <= t.coupe : j >= t.coupe)) return t.Z[i > t.coupe ? t.coupe + 1 : t.coupe];
    return t.Z[a] + (t.Z[(a + 1) % t.N] - t.Z[a]) * u;
  }
  function ray(t, x, y, a, i) {
    const HW = t.hw;
    const c = Math.cos(a), s = Math.sin(a); let d = 0;
    for (let k = 0; k < 70 && d < RANGE; k++) { const h = HW - dist(t, x + c * d, y + s * d, i); if (h < .06) break; d += h < .35 ? .35 : h; }
    return d < RANGE ? d : RANGE;
  }

  /* ---------- voiture ---------- */
  function newCar(t, at) {
    const i = at ?? t.N - 6, h = Math.atan2(t.TY[i], t.TX[i]);
    return { x: t.X[i], y: t.Y[i], h, vx: 0, vy: 0, vf: 0, vl: 0, r: 0, st: 0, gas: 0, tst: 0, idx: i, i0: i, off: 0, s: at == null ? t.S[i] - t.L : 0, t: 0, tick: 0, dead: false, done: false, time: 0, best: -9, s0: t.S[i], hb: 0, slip: 0, bonus: 0, mur: 0, mange: 0, combo: 0, bestT: 0, hits: 0, pad: false, inp: new Float32Array(NI2), hid: new Float32Array(Math.max(NH, NH2)), alt: 0, vz: 0, air: false, vol: 0, sol: null, pts: 0, mult: 1, chaine: 0, perdu: 0, dep: 0, fixe: 0, tasN: 0, tasK: -1, tasF: 0, tasE: 0, tasG: 0, tasA: 1, tasTour: t.tas ? new Array(t.tas.length).fill(-9) : [] };
  }
  /* Qualité du départ, décidée pendant le compte à rebours : 2 parfait, 1 bon, 0 normal, -1 moteur noyé.
     `lancer` la pose une fois, sur une voiture arrêtée. L'effet dure moins d'une seconde, et seulement pied au plancher.
     Sans `lancer` (ou avec 0), pas un seul calcul ne change : les anciens temps se rejouent à l'identique. */
  const ELAN = { '-1': [-.52, 54], 1: [.28, 54], 2: [.58, 54] }; // part de la poussée du moteur ajoutée ou perdue, durée en pas
  // Voiture d'un joueur : mêmes calculs au dernier chiffre près sur tous les appareils et sur le serveur. À appeler sur la grille, avant le premier pas
  function fixer(t, c) { c.fixe = 1; c.h = ATAN2(t.TY[c.i0], t.TX[c.i0]); return c; }
  function lancer(c, d) { c.dep = d === -1 || d === 1 || d === 2 ? d : 0; return c; }
  function elan(c, vf, gas, eng) {
    const [k, n] = ELAN[c.dep], u = c.tick / n; if (u >= 1) { c.dep = 0; return vf; } if (gas <= 0 || c.hb || c.air || vf < 0) return vf;
    return vf + k * gas * eng * Math.min(1, 1.6 * (1 - u)) * DT;
  }
  /* Toucher un mur ou un obstacle coupe le temps rendu par le drift, pendant le contact et juste après : sinon, glisser le long d'un mur rapportait. La conduite ne change pas : un ancien replay
     refait la même course. c.mange : ce que l'ancienne règle aurait donné en plus, pour corriger les anciens temps (voir Race.murs). */
  const MUR = .25;
  // solid : true = le mur freine et repousse (course) ; false = le mur élimine (entraînement)
  function step(t, c, steer, gas, solid, hb = 0) {
    if (c.dead) return; if (t.plus) return pas2(t, c, steer, gas, solid, hb); const HW = t.hw;
    c.st += Math.max(-7 * DT, Math.min(7 * DT, steer - c.st)); c.gas = gas;
    const v = c.vf, k = c.st / (8.5 + v * v / (t.drift ? 25 * t.ks : GRIP * 1.22));
    // Drift : le frein à main décroche l'arrière ; en glisse, la voiture pivote plus et accroche moins
    const sl = t.drift && v > 5 ? at2(c, c.vl, v) : 0, sliding = Math.abs(sl) > .13; hb = t.drift && hb ? 1 : 0; c.hb = hb;
    let rt = v * k; if (t.drift) { rt *= hb ? 1.6 : sliding ? 1.15 : 1; if (rt * sl < 0 && Math.abs(sl) > .75) rt *= Math.max(0, 1 - (Math.abs(sl) - .75) * 4); }
    c.r += (rt - c.r) * Math.min(1, DT * 11); c.h += c.r * DT;
    const co = cosi(c, c.h), si = sinu(c, c.h); let vf = c.vx * co + c.vy * si, vl = -c.vx * si + c.vy * co;
    let a = gas > 0 ? gas * ENGINE * (1 - vf / VMAX) : vf > .5 ? gas * BRAKE : vf > -9 ? gas * 9 : 0;
    c.pad = false; for (const p of t.pads) if (c.s0 >= p.s && c.s0 < p.s + p.len && Math.abs(c.off - p.off) < p.w) { c.pad = true; a += PAD; }
    if (hb) a = vf > 1 ? -7 : 0; if (t.G) a -= 9.81 * t.G[c.idx] * (co * t.TX[c.idx] + si * t.TY[c.idx]);
    vf += (a - vf * .03) * DT; if (gas === 0 && Math.abs(vf) < .05) vf = 0; if (c.dep) vf = elan(c, vf, gas, ENGINE);
    const e = Math.min(.9, Math.abs(c.pad ? 0 : a) / 36), g = (t.drift ? (hb ? 11 : sliding ? SLIDE : DGRIP * Math.sqrt(1 - e * e)) : GRIP * Math.sqrt(1 - e * e)) * DT;
    vl -= Math.max(-g, Math.min(g, vl));
    c.vf = vf; c.vl = vl; c.vx = vf * co - vl * si; c.vy = vf * si + vl * co;
    c.x += c.vx * DT; c.y += c.vy * DT; c.t += DT; c.tick++;
    if (t.drift) { // chaque seconde de drift rend du temps
      c.slip = vf > 9 ? at2(c, vl, vf) : 0; const q = Math.abs(c.slip);
      if (c.mur > 0) c.mur -= DT; if (q > .12 && !c.done && c.mur > 0) c.mange += BONUS * Math.min(1, (q - .08) / .4) * DT; else if (q > .12 && !c.done) { const b = BONUS * Math.min(1, (q - .08) / .4) * DT; c.bonus += b; c.combo += b; c.hold = .45; } else if ((c.hold -= DT) <= 0) c.combo = 0;
    }
    const d = dist(t, c.x, c.y, c.idx);
    if (d > HW - CAR - (solid ? 0 : .3)) { // marge en plus à l'entraînement : évite les lignes trop fragiles
      c.hits++; c.mur = MUR;
      if (!solid) { c.dead = true; return; }
      const nx = (dist(t, c.x + .5, c.y, c.idx) - dist(t, c.x - .5, c.y, c.idx)), ny = (dist(t, c.x, c.y + .5, c.idx) - dist(t, c.x, c.y - .5, c.idx)), l = HYP(nx, ny) || 1, vn = (c.vx * nx + c.vy * ny) / l;
      c.x -= nx / l * (d - HW + CAR + .02); c.y -= ny / l * (d - HW + CAR + .02);
      if (vn > 0) { c.vx = (c.vx - nx / l * vn * 1.25) * (1 - Math.min(.35, vn * .02)) * .994; c.vy = (c.vy - ny / l * vn * 1.25) * (1 - Math.min(.35, vn * .02)) * .994; c.vf = c.vx * co + c.vy * si; c.vl = -c.vx * si + c.vy * co; }
      c.bump = Math.max(0, vn); if (vn > 1.5) c.combo = 0;
    } else c.bump = 0;
    // position sur le circuit : recherche locale autour du dernier point
    let i = c.idx, bd = 1e9, bi = i;
    for (let j = -3; j <= 4; j++) { const q = (i + j + t.N) % t.N, dx = c.x - t.X[q], dy = c.y - t.Y[q], m = dx * dx + dy * dy; if (m < bd) { bd = m; bi = q; } }
    c.idx = bi; const dx = c.x - t.X[bi], dy = c.y - t.Y[bi];
    c.off = -dx * t.TY[bi] + dy * t.TX[bi];
    let s = t.S[bi] + dx * t.TX[bi] + dy * t.TY[bi]; c.s0 = s < 0 ? s + t.L : s >= t.L ? s - t.L : s;
    let ds = s - (c.sr ?? t.S[c.i0 ?? bi]); ds -= Math.round(ds / t.L) * t.L; const prev = c.s; c.s += ds; c.sr = s;
    if (!c.done && c.s >= t.LR) { c.done = true; c.time = c.t - DT * (c.s - t.LR) / Math.max(1e-6, c.s - prev) - c.bonus; }
    if (c.s > c.best + 5) { c.best = c.s; c.bestT = c.t; }
  }
  /* ---------- conduite étendue : boue, sauts, obstacles, score de drift ----------
     Même modèle que `step`, avec des réglages par circuit (t.phy), des sols (t.zones), des tremplins (t.sauts) et des obstacles (t.obs). */
  const zoneAt = (t, s, off) => { for (const z of t.zones) if (s >= z.s && s < z.s + z.len && Math.abs(off - z.off) < z.w) return z; return null; };
  // Hauteur d'un tremplin ou d'une bosse au point (s, off), au-dessus de la route
  function rampe(t, s, off, fixe) {
    let h = 0; for (const j of t.sauts) { const u = s - j.s; if (u < 0 || u >= j.len + (j.dos || 0) || Math.abs(off - j.off) > j.w) continue;
      h = Math.max(h, j.bosse ? j.h * (fixe ? SIN(Math.PI * u / j.len) * SIN(Math.PI * u / j.len) : Math.sin(Math.PI * u / j.len) ** 2) : u < j.len ? j.h * (fixe ? P125(u / j.len) : (u / j.len) ** 1.25) : j.h * (1 - (u - j.len) / j.dos)); }
    return h;
  }
  // Assiette de la voiture pour l'affichage : elle suit le tremplin, puis pique du nez en vol
  function tangage(t, c) {
    if (!t.sauts || !t.sauts.length) return 0; const u = Math.cos(c.h) * t.TX[c.idx] + Math.sin(c.h) * t.TY[c.idx]; if (c.air) return Math.atan2(c.vz, Math.max(8, Math.abs(c.vf))) * .7 - (t.etages && t.G ? Math.atan(t.G[c.idx] * u) : 0);
    return Math.atan2(rampe(t, c.s0 + 1.3, c.off) - rampe(t, c.s0 - 1.3, c.off), 2.6) * u;
  }
  function choc(c, nx, ny, prof, co, si) { // rebond sur un mur ou un obstacle ; n : vers l'obstacle
    c.x -= nx * prof; c.y -= ny * prof; const vn = c.vx * nx + c.vy * ny;
    if (vn > 0) { const f = (1 - Math.min(.35, vn * .02)) * .994; c.vx = (c.vx - nx * vn * 1.25) * f; c.vy = (c.vy - ny * vn * 1.25) * f; c.vf = c.vx * co + c.vy * si; c.vl = -c.vx * si + c.vy * co; }
    c.bump = Math.max(c.bump, vn, 0); c.mur = MUR; if (vn > 1.5) { c.combo = 0; c.mult = 1; c.chaine = 0; }
  }
  function pas2(t, c, steer, gas, solid, hb) {
    const HW = t.hw, F = t.phy, z = c.air ? null : t.zones.length ? zoneAt(t, c.s0, c.off) : null, adh = (z ? z.g : 1) * (c.tasG > 0 ? c.tasA : 1); c.sol = z; if (c.tasG > 0) c.tasG -= DT; c.bump = 0; c.choc = 0;
    c.st += Math.max(-7 * DT, Math.min(7 * DT, steer - c.st)); c.gas = gas; hb = t.drift && hb ? 1 : 0; c.hb = hb;
    const v = c.vf, sl = t.drift && v > 5 ? at2(c, c.vl, v) : 0, sliding = Math.abs(sl) > .13;
    if (!c.air) { let rt = v * c.st / (8.5 + v * v / F.ks); if (t.drift) { rt *= hb ? 1.6 : sliding ? 1.15 : 1; if (rt * sl < 0 && Math.abs(sl) > .75) rt *= Math.max(0, 1 - (Math.abs(sl) - .75) * 4); } c.r += (rt - c.r) * Math.min(1, DT * 11); } else c.r *= 1 - DT * .5;
    c.h += c.r * DT; const co = cosi(c, c.h), si = sinu(c, c.h); let vf = c.vx * co + c.vy * si, vl = -c.vx * si + c.vy * co, a = 0; c.pad = false;
    if (!c.air) {
      a = gas > 0 ? gas * F.eng * (1 - vf / F.vmax) : vf > .5 ? gas * F.frein * (.5 + .5 * adh) : vf > -9 ? gas * 9 : 0;
      for (const p of t.pads) if (c.s0 >= p.s && c.s0 < p.s + p.len && Math.abs(c.off - p.off) < p.w) { c.pad = true; a += PAD; }
      if (hb) a = vf > 1 ? -7 : 0; if (t.G) a -= 9.81 * t.G[c.idx] * (co * t.TX[c.idx] + si * t.TY[c.idx]); if (z) a -= z.d * vf;
    }
    vf += (a - vf * (c.air ? .01 : .03)) * DT; if (gas === 0 && Math.abs(vf) < .05) vf = 0; if (c.dep) vf = elan(c, vf, gas, F.eng);
    if (!c.air) { const e = Math.min(.9, Math.abs(c.pad ? 0 : a) / 36), g = (t.drift ? (hb ? F.grip * .44 : sliding ? F.glisse : F.grip * Math.sqrt(1 - e * e)) : F.grip * Math.sqrt(1 - e * e)) * adh * DT; vl -= Math.max(-g, Math.min(g, vl)); }
    c.vf = vf; c.vl = vl; c.vx = vf * co - vl * si; c.vy = vf * si + vl * co; const px = c.x, py = c.y;
    c.x += c.vx * DT; c.y += c.vy * DT; c.t += DT; c.tick++; c.slip = t.drift && vf > 7 ? at2(c, vl, vf) : 0;
    // murs
    const d = dist(t, c.x, c.y, c.idx), mou = solid ? 0 : .3;
    if (d > HW - CAR - mou) { c.hits++; if (!solid) { c.dead = true; return; } const nx = dist(t, c.x + .5, c.y, c.idx) - dist(t, c.x - .5, c.y, c.idx), ny = dist(t, c.x, c.y + .5, c.idx) - dist(t, c.x, c.y - .5, c.idx), l = HYP(nx, ny) || 1; choc(c, nx / l, ny / l, d - HW + CAR + .02, co, si); }
    // obstacles : cercles, franchissables par-dessus
    if (t.obs.length) for (let k = t.obsA[c.idx]; k < t.obsB[c.idx]; k++) { const o = t.obs[k], dx = (c.fixe ? o.fx : o.x) - c.x, dy = (c.fixe ? o.fy : o.y) - c.y, l = HYP(dx, dy), m = o.r + CAR - (solid ? 0 : -.2); if (l < m && c.alt < o.h) { c.hits++; if (!solid) { c.dead = true; return; } choc(c, dx / (l || 1), dy / (l || 1), o.r + CAR - l + .02, co, si); } }
    // place sur le circuit
    let bd = 1e9, bi = c.idx; for (let j = -3; j <= 4; j++) { const q = (c.idx + j + t.N) % t.N, dx = c.x - t.X[q], dy = c.y - t.Y[q], m = dx * dx + dy * dy; if (m < bd) { bd = m; bi = q; } }
    c.idx = bi; let dx = c.x - t.X[bi], dy = c.y - t.Y[bi], off = -dx * t.TY[bi] + dy * t.TX[bi], s = t.S[bi] + dx * t.TX[bi] + dy * t.TY[bi], s0 = s < 0 ? s + t.L : s >= t.L ? s - t.L : s;
    // hauteur : la voiture suit le tremplin, puis vole jusqu'à retomber
    if (t.sauts.length || t.tas) {
      let h = rampe(t, s0, off, c.fixe);
      if (h - c.alt > .5 && !c.air || c.air && h - c.alt > .9) { if (!solid) { c.dead = true; return; } c.x = px; c.y = py; c.vx *= -.25; c.vy *= -.25; c.vf *= -.25; c.vl *= -.25; c.bump = Math.max(c.bump, Math.abs(v)); c.hits++; h = c.alt; s = c.sr ?? s; s0 = c.s0; off = c.off; } // flanc ou dos d'un tremplin
      // Route qui se croise : le vol se compte en hauteur vraie, la route peut plonger dessous. Ailleurs, calcul d'origine
      const zr = t.etages ? t.Z ? t.Z[bi] + t.G[bi] * Math.max(-3, Math.min(3, dx * t.TX[bi] + dy * t.TY[bi])) : 0 : 0, dz = t.etages ? zr - (c.zr ?? zr) : 0; c.zr = zr;
      const vz = c.vz - 9.81 * DT, alt = t.etages ? !c.air && c.alt <= .05 && h <= .05 ? h : c.alt + vz * DT - dz : c.alt + vz * DT; // sans tremplin, les roues restent au sol
      if (alt > h + .03) { if (!c.air) { c.air = true; c.vol = 0; } c.vol += DT; c.alt = alt; c.vz = vz; }
      else { if (c.air) { c.air = false; c.choc = Math.max(0, dz / DT - vz); const f = 1 - Math.min(.22, Math.max(0, c.choc - 3) * .02); c.vx *= f; c.vy *= f; c.vf *= f; c.vl *= f; } c.vz = Math.min(t.etages ? 16 : 12, (h - c.alt + dz) / DT); c.alt = h; }
    }
    c.off = off; c.s0 = s0; if (t.tas) percuter(t, c); let ds = s - (c.sr ?? t.S[c.i0 ?? bi]); ds -= Math.round(ds / t.L) * t.L; const prev = c.s; c.s += ds; c.sr = s;
    if (t.drift && !c.done && !c.air) {
      const q = Math.abs(c.slip);
      if (t.points) { // le score monte avec l'angle, la vitesse et la distance parcourue ; la chaîne multiplie jusqu'à 5
        if (q > .14 && vf > 9 && !c.bump) { const p = Math.max(0, ds) * Math.min(1, (q - .1) / .45) * (.35 + vf / 28) * 10; c.chaine += p; c.mult = Math.min(5, 1 + Math.floor(c.chaine / 700) * .5); c.pts += p * c.mult; c.combo = c.chaine; c.hold = .55; }
        else if ((c.hold -= DT) <= 0) { c.chaine = 0; c.mult = 1; c.combo = 0; }
      } else if (t.bonus) { if (c.mur > 0) c.mur -= DT; const glisse = q > .12 && vf > 9 && !(c.tasG > 0); if (glisse && c.mur > 0) c.mange += t.bonus * Math.min(1, (q - .08) / .4) * DT; else if (glisse) { const b = t.bonus * Math.min(1, (q - .08) / .4) * DT; c.bonus += b; c.combo += b; c.hold = .45; } else if ((c.hold -= DT) <= 0) c.combo = 0; }
    }
    if (!c.done && (c.s >= t.LR || t.points && c.t >= t.limite)) { c.done = true; c.time = t.points ? cleDe(c.pts) : c.t - DT * (c.s - t.LR) / Math.max(1e-6, c.s - prev) - c.bonus; }
    if (c.s > c.best + 5) { c.best = c.s; c.bestT = c.t; }
  }
  // Mode drift : le classement garde des nombres où le plus petit gagne. Un score devient donc 1000 - points / 1000.
  const cleDe = p => 1000 - Math.min(999000, Math.round(p)) / 1000, ptsDe = k => Math.round((1000 - k) * 1000);

  // Distance du premier obstacle sur un rayon
  function rayObs(t, i, x, y, co, si, d) {
    for (let k = t.obsC[i]; k < t.obsD[i]; k++) { const o = t.obs[k]; if (o.saut) continue; const dx = o.x - x, dy = o.y - y, u = dx * co + dy * si; if (u < 0 || u - o.r > d) continue; const e = dx * dx + dy * dy - u * u, R = o.r + .35 + Math.min(1.2, u * .05), w = R * R - e; if (w > 0) { const q = u - Math.sqrt(w); if (q < d) d = Math.max(.05, q); } }
    return d;
  }
  function sense2(t, c) {
    const I = c.inp, n = RAYS.length, sl = c.vf > 5 ? Math.atan2(c.vl, c.vf) : 0, a = c.h + sl;
    for (let i = 0; i < n; i++) { let d = ray(t, c.x, c.y, a + RAYS[i], c.idx); if (t.obs && t.obs.length) d = rayObs(t, c.idx, c.x, c.y, Math.cos(a + RAYS[i]), Math.sin(a + RAYS[i]), d); I[i] = Math.sqrt(d / RANGE); }
    let g = 1, s = c.s0 + 6 + c.vf * .5; if (t.zones && t.zones.length) { if (s >= t.L) s -= t.L; const z = zoneAt(t, s, c.off); if (z) g = z.g; }
    // sens de l'espace libre : où la route s'ouvre, de près et de loin
    let a1 = 0, b1 = 0, a2 = 0, b2 = 0; for (let k = 0; k < n; k++) { const d = I[k] * I[k], w = d * d; a1 += d * RAYS[k]; b1 += d; a2 += w * w * RAYS[k]; b2 += w * w; }
    // d'abord les capteurs qui ont un sens gauche-droite (impairs), puis les autres
    I[n] = sl * 2; I[n + 1] = c.r / 2; I[n + 2] = (c.off - (t.voie ? t.voie[(c.idx + 10 + (c.vf * .5 | 0) + t.N) % t.N] : 0)) / t.hw; /* écart avec la voie fléchée devant les obstacles */ I[n + 3] = a1 / (b1 + 1e-6) * 3; I[n + 4] = a2 / (b2 + 1e-9) * 3;
    I[n + 5] = c.vf / 40; I[n + 6] = c.sol ? 1 - c.sol.g : 0; I[n + 7] = 1 - g; I[n + 8] = c.air ? 1 : 0;
  }
  // Le cerveau est symétrique : il voit la scène et son reflet, et fait pareil à gauche et à droite. Il apprend deux fois plus vite.
  const MIR = new Float32Array(NI2), OUT = new Float32Array(6);
  function couche(w, I, H, o) {
    let p = 0; for (let h = 0; h < NH2; h++) { let a = w[p++]; for (let i = 0; i < NI2; i++) a += w[p++] * I[i]; H[h] = Math.tanh(a); }
    for (let k = 0; k < 3; k++) { let a = w[p++]; for (let h = 0; h < NH2; h++) a += w[p++] * H[h]; for (let i = 0; i < NI2; i++) a += w[p++] * I[i]; OUT[o + k] = a; }
  }
  function think2(w, c) {
    const I = c.inp, n = RAYS.length; for (let i = 0; i < n; i++) MIR[i] = I[n - 1 - i]; for (let i = n; i < n + 5; i++) MIR[i] = -I[i]; for (let i = n + 5; i < NI2; i++) MIR[i] = I[i];
    couche(w, MIR, c.hid, 3); couche(w, I, c.hid, 0);
    c.cap = Math.tanh((OUT[0] - OUT[3]) / 2); c.allure = 1 + Math.tanh((OUT[1] + OUT[4]) / 2); c.angle = Math.tanh((OUT[2] - OUT[5]) / 2) * .7;
  }
  function reflexe(t, c) { // la direction voulue, plus le contre-braquage qui tient l'angle choisi ; le frein à main lance la glisse
    c.tgas = Math.max(-1, Math.min(1, (c.allure * (t.drift ? 33 : 44) - c.vf) * .4)); // le cerveau choisit une vitesse, le pied suit
    if (!t.drift) { c.tst = c.cap; c.thb = false; return; } const sl = c.vf > 5 ? Math.atan2(c.vl, c.vf) : 0, w = c.vf > 8 ? c.angle : 0, e = w + sl;
    c.tst = Math.max(-1, Math.min(1, c.cap * 1.3 + e * 1.8)); c.thb = c.vf > 11 && Math.abs(w) > .15 && e * Math.sign(w) > .3;
  }
  function sense(t, c) {
    const I = c.inp; for (let i = 0; i < RAYS.length; i++) I[i] = Math.sqrt(ray(t, c.x, c.y, c.h + RAYS[i], c.idx) / RANGE);
    I[RAYS.length] = c.vf / 60; I[RAYS.length + 1] = c.vl / 10; I[RAYS.length + 2] = c.r / 2;
  }
  function think(w, c) {
    let p = 0; const I = c.inp, H = c.hid;
    for (let h = 0; h < NH; h++) { let a = w[p++]; for (let i = 0; i < NI; i++) a += w[p++] * I[i]; H[h] = Math.tanh(a); }
    let a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.tst = Math.tanh(a);
    a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.tgas = Math.tanh(a);
    if (w.length > NW) { a = w[p++]; for (let h = 0; h < NH; h++) a += w[p++] * H[h]; c.thb = a > .5; }
  }
  /* Troisième génération : même forme de réseau que la deuxième (mêmes schémas, mêmes sauvegardes), mais d'autres capteurs. Une valeur repère,
     à la place d'un poids sans effet (le biais de la direction s'annule par symétrie), dit quels capteurs brancher : les anciens cerveaux gardent les leurs. */
  const REPERE3 = 4096, P3 = (NI2 + 1) * NH2, gen3 = w => w.length === NW2 && w[P3] === REPERE3;
  // Notes de copilote, calculées une fois par circuit : virage moyen (sommes cumulées) et vitesse qui laisse encore le temps de freiner pour la suite
  const NOTES = new WeakMap();
  function notes(t) {
    let n = NOTES.get(t); if (n) return n; const N = t.N, V = t.voie, C = new Float64Array(2 * N + 1), vit = new Float32Array(N), F = t.phy, adh = F ? F.grip * .88 : t.drift ? 22 : 24, fr = (F ? F.frein : BRAKE) * .55;
    const k = i => t.K[i] + (V ? (V[(i + 6) % N] - 2 * V[i] + V[(i + N - 6) % N]) / 36 : 0);
    for (let i = 0; i < 2 * N; i++) C[i + 1] = C[i] + k(i % N);
    let v2 = 80 * 80; for (let i = 2 * N - 1; i >= 0; i--) { v2 = Math.min(6400, v2 + 2 * fr, adh / Math.max(Math.abs(C[Math.min(2 * N, i + 5)] - C[Math.max(0, i - 4)]) / 9, .002)); vit[i % N] = Math.sqrt(v2); }
    NOTES.set(t, n = { C, vit }); return n;
  }
  function sense3(t, c) {
    const I = c.inp, n = RAYS.length, N = t.N, v = c.vf, sl = v > 5 ? Math.atan2(c.vl, v) : 0, a = c.h + sl, { C, vit } = notes(t), p = c.idx, V = t.voie;
    // virages à droite (0 à 2) et à gauche (8 à 6) : loin, à moyenne distance, tout près
    const virage = (k, d0, d1) => { const m = (C[p + d1] - C[p + d0]) / (d1 - d0) * 25; I[k] = m < 0 ? -m : 0; I[n - 1 - k] = m > 0 ? m : 0; }, d1 = 6 + (v * .35 | 0), d2 = 14 + (v * .9 | 0), d3 = 26 + (v * 1.8 | 0);
    virage(2, 0, d1); virage(1, d1, d2); virage(0, d2, d3);
    for (const [k, q] of COTES) { let d = ray(t, c.x, c.y, a + q, c.idx); if (t.obs && t.obs.length) d = rayObs(t, p, c.x, c.y, Math.cos(a + q), Math.sin(a + q), d); I[k] = Math.sqrt(d / RANGE); }
    I[4] = vit[(p + 2) % N] / 40;
    // direction de la route (ou de la voie libre entre les obstacles) par rapport à celle de la voiture, de près et de loin
    const vers = d => { const i = (p + d) % N, o = V ? V[i] : 0; let e = Math.atan2(t.Y[i] + t.TX[i] * o - c.y, t.X[i] - t.TY[i] * o - c.x) - a; return e - Math.round(e / 2 / Math.PI) * 2 * Math.PI; };
    let g = 1, s = c.s0 + 6 + v * .5; if (t.zones && t.zones.length) { if (s >= t.L) s -= t.L; const z = zoneAt(t, s, c.off); if (z) g = z.g; }
    I[n] = sl * 2; I[n + 1] = c.r / 2; I[n + 2] = (c.off - (V ? V[p] : 0)) / t.hw; I[n + 3] = vers(8 + (v * .35 | 0)) * 3; I[n + 4] = vers(14 + (v * .9 | 0)) * 3;
    I[n + 5] = v / 40; I[n + 6] = c.sol ? 1 - c.sol.g : 0; I[n + 7] = 1 - g; I[n + 8] = c.air ? 1 : 0;
  }
  const COTES = [[3, -.3], [5, .3]];
  // Borne douce : contrairement à la tangente hyperbolique elle ne s'aplatit jamais tout à fait. Un cerveau qui demande toujours « à fond » peut donc encore apprendre à ralentir.
  const mou = x => x / (1 + Math.abs(x));
  // Même réseau symétrique que think2, calculé en une fois : partie paire et partie impaire des capteurs. `vif` remplace la tangente hyperbolique, bien plus lente.
  const vif = x => x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x), PAIR = new Float64Array(9), IMP = new Float64Array(9);
  function think3(w, c) {
    const I = c.inp, H = c.hid; for (let i = 0; i < 4; i++) { PAIR[i] = (I[i] + I[8 - i]) / 2; IMP[i] = (I[i] - I[8 - i]) / 2; IMP[4 + i] = I[9 + i]; PAIR[5 + i] = I[14 + i]; } PAIR[4] = I[4]; IMP[8] = I[13];
    let x = 0, y = 0, z = 0; const q0 = P3 + 1, q1 = q0 + NH2 + NI2 + 1, q2 = q1 + NH2 + NI2 + 1, impair = p => (w[p] - w[p + 8]) * IMP[0] + (w[p + 1] - w[p + 7]) * IMP[1] + (w[p + 2] - w[p + 6]) * IMP[2] + (w[p + 3] - w[p + 5]) * IMP[3] + w[p + 9] * IMP[4] + w[p + 10] * IMP[5] + w[p + 11] * IMP[6] + w[p + 12] * IMP[7] + w[p + 13] * IMP[8],
      pair = p => (w[p] + w[p + 8]) * PAIR[0] + (w[p + 1] + w[p + 7]) * PAIR[1] + (w[p + 2] + w[p + 6]) * PAIR[2] + (w[p + 3] + w[p + 5]) * PAIR[3] + w[p + 4] * PAIR[4] + w[p + 14] * PAIR[5] + w[p + 15] * PAIR[6] + w[p + 16] * PAIR[7] + w[p + 17] * PAIR[8];
    for (let h = 0, p = 1; h < NH2; h++, p += NI2 + 1) { const e = w[p - 1] + pair(p), o = impair(p), a = vif(e + o), b = vif(e - o); H[h] = a; x += w[q0 + h] * (a - b); y += w[q1 + h] * (a + b); z += w[q2 + h] * (a - b); }
    c.cap = (PP.so & 1 ? mou : vif)(x / 2 + impair(q0 + NH2)); y = y / 2 + w[q1 - 1] + pair(q1 + NH2); c.allure = 1 + mou(y); c.angle = (PP.so & 2 ? mou : vif)(z / 2 + impair(q2 + NH2)) * PP.amax;
  }
  /* ---------- pilote universel ----------
     Un seul cerveau pour tous les circuits, formé à l'avance sur les circuits du jeu et des milliers de routes tirées au hasard. Reconnu à sa taille, comme les autres.
     Tous ses capteurs se repèrent le long de la route (c.idx), jamais sur la carte : deux routes l'une au-dessus de l'autre ne se mélangent donc pas. */
  const UO = 22, UE = 28, UH = 24, UK = 16, NWU = UH * (UO + UE + 1) + UK * (2 * UH + 1) + 2 * (UK + UO) + UK + UE + 1;
  // Trajectoire la plus tendue entre les bords, du côté libre de chaque obstacle, puis la vitesse qui laisse le temps de freiner. Calculées une fois par circuit.
  /* Adaptation à un circuit : seul l'étage de sortie change (NWA nombres), le reste vient du cerveau commun. Le dernier nombre dit de quelle version du cerveau commun il dépend. */
  const UQ = UH * (UO + UE + 1) + UK * (2 * UH + 1), NWA = NWU - UQ + 1;
  const PLANS = new WeakMap();
  function planU(t) {
    let R = PLANS.get(t); if (R) return R; const N = t.N, PASU = 4, n = Math.max(8, Math.floor(N / PASU)), h = N / n, h2 = h * h, bas = new Float64Array(n), haut = new Float64Array(n), k0 = new Float64Array(n), v = new Float64Array(n), W = t.voie, at = i => Math.round(i * h) % N, bord = t.hw - 2.2;
    for (let i = 0; i < n; i++) { for (let d = -2; d <= 2; d++) k0[i] += t.K[(at(i) + d + N) % N] / 5; bas[i] = -bord; haut[i] = bord; v[i] = W ? Math.max(-bord, Math.min(bord, W[at(i)])) : 0; }
    const ecarter = (m0, m1, g, d) => { for (let i = Math.floor(m0 / h); i <= Math.ceil(m1 / h); i++) { const j = (i % n + n) % n, w = W[at(j)]; if (w >= (g + d) / 2) bas[j] = Math.max(bas[j], Math.min(bord + .6, d)); else haut[j] = Math.min(haut[j], Math.max(-bord - .6, g)); } };
    if (W) {
      for (const q of t.objets || []) if (!q.saut) { const a = q.h - Math.atan2(t.TY[q.i], t.TX[q.i]), sa = Math.abs(Math.sin(a)), ca = Math.abs(Math.cos(a)), w = (q.L * sa + q.l * ca) / 2 + 1.75, l = (q.L * ca + q.l * sa) / 2 + 2; ecarter(q.i - l, q.i + l, q.off - w, q.off + w); }
      for (const q of t.tas || []) ecarter(q.i - 3, q.i + 3, q.off - q.r - 1.5, q.off + q.r + 1.5);
      for (const j of t.sauts || []) if (!j.plein) ecarter(j.s - 3, j.s + j.len + 2, j.off - j.w - 1.4, j.off + j.w + 1.4);
    }
    for (let i = 0; i < n; i++) { if (bas[i] > haut[i]) bas[i] = haut[i] = W[at(i)]; v[i] = Math.max(bas[i], Math.min(haut[i], v[i])); }
    const c = i => (v[(i + 1) % n] - 2 * v[(i + n) % n] + v[(i + n - 1) % n]) / h2 + k0[(i + n) % n];
    for (let it = 0; it < 500; it++) for (let j = 0; j < n; j++) { const i = it & 1 ? n - 1 - j : j; v[i] = Math.max(bas[i], Math.min(haut[i], v[i] - 1.5 * h2 * (c(i - 1) - 2 * c(i) + c(i + 1)) / 6)); }
    const L = new Float32Array(N), C = new Float64Array(3 * N + 1), vit = new Float32Array(N), F = t.phy, adh = F ? F.grip * .92 : t.drift ? 23 : 25, fr = (F ? F.frein : BRAKE) * .62, sol = new Float32Array(N).fill(1);
    for (let q = 0; q < N; q++) { const x = q / h, i = Math.floor(x), u = x - i, w = u * u * (3 - 2 * u); L[q] = v[i % n] * (1 - w) + v[(i + 1) % n] * w; }
    for (let it = 0; it < 6; it++) for (let q = 0; q < N; q++) L[q] = (L[(q + N - 1) % N] + 2 * L[q] + L[(q + 1) % N]) / 4;
    for (const z of t.zones || []) for (let q = 0; q < N; q++) if (t.S[q] >= z.s - 2 && t.S[q] < z.s + z.len && Math.abs(L[q] - z.off) < z.w) sol[q] = Math.min(sol[q], z.g);
    for (let i = 0; i < 3 * N; i++) { const q = i % N; C[i + 1] = C[i] + t.K[q] + (L[(q + 5) % N] - 2 * L[q] + L[(q + N - 5) % N]) / 25; }
    let v2 = 6400; for (let i = 2 * N - 1; i >= 0; i--) { const q = i % N, k = Math.max(Math.abs(C[i + 6] - C[i + 1]) / 5, Math.abs(C[Math.min(3 * N, i + 8)] - C[Math.max(0, i - 7)]) / 15, .002); v2 = Math.min(6400, v2 + 2 * Math.max(4, fr * sol[q] + (t.G ? 9.81 * t.G[q] : 0)), adh * sol[q] / k); vit[q] = Math.sqrt(v2); }
    PLANS.set(t, R = { L, C, vit }); return R;
  }
  const IO = new Float64Array(UO), IE = new Float64Array(UE), UA = new Float64Array(UH), UB = new Float64Array(UH), LOINS = new Float64Array(6);
  function senseU(t, c) {
    const N = t.N, v = Math.max(0, c.vf), sl = c.vf > 5 ? Math.atan2(c.vl, c.vf) : 0, a = c.h + sl, { L, C, vit } = planU(t), p = c.idx, hw = t.hw, O = IO, E = IE, D = LOINS, tour = e => e - Math.round(e / 2 / Math.PI) * 2 * Math.PI, borne = t.open ? Math.max(1, t.coupe - 2 - p) : N;
    D[0] = 0; D[1] = 5 + (v * .2 | 0); D[2] = 8 + (v * .4 | 0); D[3] = 13 + (v * .8 | 0); D[4] = 20 + (v * 1.4 | 0); D[5] = 30 + (v * 2.2 | 0);
    O[0] = sl * 2; O[1] = c.r / 2; O[2] = c.st; O[3] = c.off / hw; O[4] = (c.off - L[p]) / 4;
    for (let j = 0; j < 5; j++) {
      const i = (p + Math.min(borne, D[j + 1])) % N; O[5 + j] = Math.max(-2, Math.min(2, tour(Math.atan2(t.Y[i] + t.TX[i] * L[i] - c.y, t.X[i] - t.TY[i] * L[i] - c.x) - a) * 3));
      const m = (C[p + D[j + 1]] - C[p + D[j]]) / (D[j + 1] - D[j]) * 25; O[10 + j] = Math.max(-2, Math.min(2, m)); if (j < 4) E[4 + j] = Math.min(2, Math.abs(m));
    }
    O[15] = tour(Math.atan2(t.TY[p], t.TX[p]) - a) * 2;
    let lib = 0, r1 = 0, r2 = 0; if (t.obs && t.obs.length) { const oeil = q => { const d = rayObs(t, p, c.x, c.y, Math.cos(a + q), Math.sin(a + q), 100); return 1 - Math.sqrt(d / 100); }; lib = oeil(0); r1 = oeil(-.12) - oeil(.12); r2 = oeil(-.35) - oeil(.35); } O[16] = r1; O[17] = r2; E[19] = lib;
    const s0 = c.s0, av = s => { let d = s - s0; if (d < -5) d += t.L; return d; }, portee = 15 + v * 1.5, pres = d => d >= -5 && d < portee ? 1 - Math.max(0, d) / portee : 0;
    let js = 0, jo = 0, jh = 0; if (t.sauts) for (const j of t.sauts) { const q = pres(av(j.s)); if (q > js) { js = q; jo = j.plein ? 0 : (j.off - c.off) / hw; jh = j.h; } } O[18] = jo * js; E[17] = js; E[18] = js * jh / 2;
    let zo = 0, zp = 0, zg = 1; if (t.zones) for (const z of t.zones) { const q = pres(Math.max(0, av(z.s))) * (av(z.s) > -5 ? 1 : 0); if (q > zp) { zp = q; zo = z.w > hw ? 0 : (z.off - c.off) / hw; zg = z.g; } } O[19] = zo * zp; E[13] = zp * (1 - zg) * 2;
    let to = 0, tp = 0; if (t.tas) for (const q of t.tas) { const u = pres(av(q.s)); if (u > tp && c.tasTour[q.k] !== tourDe(t, c)) { tp = u; to = (q.off - c.off) / hw; } } O[20] = to * tp;
    let po = 0, pp = 0; for (const q of t.pads) { const u = pres(av(q.s)); if (u > pp) { pp = u; po = (q.off - c.off) / hw; } } O[21] = po * pp;
    E[0] = c.vf / 40; E[1] = vit[p] / 40; E[2] = vit[(p + D[2] - 8) % N] / 40; E[3] = vit[(p + D[3]) % N] / 40; E[8] = t.G ? t.G[p] * 5 : 0; E[9] = t.G ? t.G[(p + D[3]) % N] * 5 : 0; E[10] = Math.abs(sl) * 2; E[11] = (hw - Math.abs(c.off)) / 8; E[12] = c.sol ? (1 - c.sol.g) * 2 : 0;
    E[14] = c.air ? 1 : 0; E[15] = Math.min(2, c.alt / 2); E[16] = c.air ? c.vz / 8 : 0; E[20] = (hw - 7.5) / 2; E[21] = ((t.phy ? t.phy.grip : t.drift ? DGRIP : GRIP) - 24) / 5; E[22] = t.drift ? 1 : 0; E[23] = t.points ? 1 : 0; E[24] = t.points ? (c.mult - 1) / 4 : 0; E[25] = c.tasG > 0 ? 1 : 0; E[26] = ((t.phy ? t.phy.ks : t.drift ? 25 * t.ks : GRIP * 1.22) - 45) / 15; E[27] = t.drift && t.bonus !== 0 ? 1 : 0;
  }
  /* Deux étages de neurones, symétriques : ce qui penche à gauche ou à droite (IO) et le reste (IE) sont calculés à part, puis combinés pour la scène et son reflet. Il sait donc faire à gauche tout ce qu'il a appris à droite. */
  function thinkU(B, c, w, q0) { // B : étages cachés ; w : étage de sortie, à partir de la place q0
    let p = 0, x = 0, y = 0, z = 0; const O = IO, E = IE, q1 = q0 + UK + UO, q2 = q1 + UK + UO;
    for (let h = 0; h < UH; h++) { let e = B[p++], o = 0; for (let i = 0; i < UO; i++) o += B[p++] * O[i]; for (let i = 0; i < UE; i++) e += B[p++] * E[i]; const a = vif(e + o), b = vif(e - o); UA[h] = (a + b) / 2; UB[h] = (a - b) / 2; }
    for (let k = 0; k < UK; k++) { let e = B[p++], o = 0; for (let h = 0; h < UH; h++) { e += B[p++] * UA[h]; o += B[p++] * UB[h]; } const a = vif(e + o), b = vif(e - o); x += w[q0 + k] * (a - b); z += w[q1 + k] * (a - b); y += w[q2 + k] * (a + b); }
    for (let i = 0; i < UO; i++) { x += w[q0 + UK + i] * O[i]; z += w[q1 + UK + i] * O[i]; } for (let i = 0; i < UE; i++) y += w[q2 + UK + i] * E[i]; y += w[q2 + UK + UE];
    c.cap = mou(x); c.angle = mou(z); c.allure = Math.max(0, Math.min(2.2, y)); // vitesse voulue, en quarantaines de m/s
  }
  function piloteU(t, c, w) {
    // Bloqué contre un mur ou un obstacle : une seconde de marche arrière, roues tournées pour que le nez revienne vers la route
    if (c.recule > 0) { c.recule--; if (c.recule % 3 === 0) senseU(t, c); c.tgas = -1; c.tst = Math.max(-1, Math.min(1, -(IO[15] + IO[7]) * 2)); c.thb = false; if (!c.recule) c.fige = 0; return; }
    c.fige = c.tick > 60 && Math.abs(c.vf) < 2 && !c.air ? (c.fige || 0) + 1 : 0; if (c.fige > 18) { c.recule = 90; return; }
    if (c.tick % 3 === 0) { senseU(t, c); if (w.length === NWA) thinkU(UNIV.w, c, w, 0); else thinkU(w, c, w, UQ); } c.tgas = Math.max(-1, Math.min(1, (c.allure * 40 - c.vf) * .4)); if (!t.drift) { c.tst = Math.max(-1, Math.min(1, c.cap * 2)); c.thb = false; return; }
    const sl = c.vf > 5 ? Math.atan2(c.vl, c.vf) : 0, g = c.vf > 8 ? c.angle : 0, e = g + sl; c.tst = Math.max(-1, Math.min(1, c.cap * 2 + e * 1.8)); c.thb = c.vf > 11 && Math.abs(g) > .15 && e * Math.sign(g) > .3;
  }
  // Pour les écrans : ce que chaque neurone reçoit et rend pour cette voiture. Même calcul que thinkU, sur la scène vue telle quelle.
  function voirU(t, c, w) {
    const B = w.length === NWA ? UNIV.w : w, q = w.length === NWA ? 0 : UQ, L0 = [], L1 = [], L2 = [], un = [], deux = []; senseU(t, c); const X = [...IO, ...IE], M = [...IO].map(x => -x).concat([...IE]); let p = 0;
    const etage = V => { let k = 0; return Array.from({ length: UH }, () => { let a = B[k++]; for (let i = 0; i < X.length; i++) a += B[k++] * V[i]; return vif(a); }); }, A = etage(X), R = etage(M);
    for (let h = 0; h < UH; h++) { p++; for (let i = 0; i < X.length; i++) L0.push([i, h, B[p++] * X[i]]); un.push(A[h]); }
    for (let k = 0; k < UK; k++) { let a = B[p++]; for (let h = 0; h < UH; h++) { const e = B[p++], o = B[p++], s = (e * (A[h] + R[h]) + o * (A[h] - R[h])) / 2; a += s; L1.push([h, k, s]); } deux.push(vif(a)); }
    [0, 2 * UK + 2 * UO, UK + UO].forEach((d, j) => { for (let k = 0; k < UK; k++) L2.push([k, j, w[q + d + k] * deux[k]]); });
    return { entrees: X, un, deux, sorties: [-(c.cap || 0), (c.allure || 0) - 1, -(c.angle || 0)], liens: [L0, L1, L2] };
  }
  const UNIV = { v: 1, w: (s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); })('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') };
  const baseU = () => { const w = new Float32Array(NWA); w.set(UNIV.w.subarray(UQ)); w[NWA - 1] = UNIV.v; return w; };
  // Un pas de pilotage IA : capteurs -> réseau -> commandes, 20 décisions par seconde
  function drive(t, c, w, solid) { if (c.dead) return; if (w.length === NWU || w.length === NWA) { piloteU(t, c, w); return step(t, c, c.tst, c.tgas, solid, c.thb); } if (w.length === NW2) { if (c.tick % 3 === 0) if (gen3(w)) { sense3(t, c); think3(w, c); } else { sense2(t, c); think2(w, c); } reflexe(t, c); return step(t, c, c.tst, c.tgas, solid, c.thb); } if (c.tick % 3 === 0) { sense(t, c); think(w, c); } step(t, c, c.tst, c.tgas, solid, c.thb); }

  /* ---------- évolution ---------- */
  // Réglages de l'apprentissage de la troisième génération
  const PP = {
    n: 40, s0: .3, lr: 1, sc: 1,        // réglage fin : essais par génération, bruit de départ, vitesse d'adaptation des bruits
    ini: .5, nh: 4,                     // cerveau neuf : taille des poids, neurones utilisés (moins il y en a, plus il apprend vite)
    h0: 8, so: 3, amax: 1, hz: 1.05,                    // durée des premiers essais (s) et allongement par génération
    faute: 6, fmax: 12, fst: .15, maxf: 6, // une faute coûte `faute` secondes, davantage quand les progrès s'arrêtent ; pas plus de `maxf` par essai
    stag: 160,                          // générations sans progrès avant de repartir du champion
    nl: 1, age: 15, perdu: 160,         // lignées indépendantes, générations accordées à chacune après son premier tour, abandon sans tour bouclé
    lam: .4, np: 3, ap: 26, hc: 24, hp: 1.1, sp: 60, inv: 40, // circuits au score : part du score « sans coupure » dans la note, lignées mises en concours, générations et durée d'essai (s) de chacune, allongement, stagnation ; âge où une lignée accepte un pilote venu d'ailleurs
    ...(typeof process !== 'undefined' && process.env.PP ? JSON.parse(process.env.PP) : {}),
  };
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const ETAT = ['x', 'y', 'h', 'vx', 'vy', 'vf', 'vl', 'r', 'st', 'gas', 'idx', 'off', 's', 's0', 'sr', 'alt', 'vz', 'air', 'vol', 'sol', 'cap', 'allure', 'angle', 'hb', 'slip', 'hold', 'mur']; // ce qui décrit la voiture à un instant, sans son chrono ni ses points
  class Trainer {
    constructor(track, o = {}) {
      const uni = this.uni = !!o.uni, NW = this.nw = uni ? NWA : track.nw, v2 = this.v2 = uni || NW === NW2, lisible = w => w && w.length === NW && (uni ? w[NWA - 1] === UNIV.v : !v2 || gen3(w));
      if (v2 && (o.champ && !lisible(o.champ) || o.pop && !o.pop.every(lisible))) o = { uni, ...o, champ: null, champFit: undefined, pop: null, records: [], hist: [], gen: 1, hor: 0, rap: 0 }; // sauvegarde de la génération précédente : autres capteurs, on repart de zéro
      this.hor = o.hor || (uni ? track.max : PP.h0); this.rap = o.rap || track.max;
      this.track = track; this.n = o.n || 60; this.r = o.seed ? rng(o.seed) : Math.random; this.gen = o.gen || 1;
      // `bases` : champions d'autres circuits. Les IA gardent leur expérience : deux tiers partent d'eux, un tiers de zéro.
      const bases = (o.bases || []).filter(lisible), cousin = i => { const b = bases[i % bases.length], w = b.slice(); if (i >= bases.length) { const sig = .02 * 12 ** this.r(); for (let k = 0; k < NW; k++) if (this.r() < .4) w[k] += gauss(this.r) * sig; } return w; };
      this.pop = o.pop || Array.from({ length: this.n }, (_, i) => bases.length && i < this.n * .67 ? cousin(i) : this.neuf());
      this.hist = o.hist || []; this.records = o.records || []; this.champ = o.champ || null; this.champFit = o.champFit ?? -1e9;
      // Lignée en cours (troisième génération) : son champion, sa note, a-t-elle bouclé un tour, sa génération de départ
      if (v2) { const fini = !!(this.champ && this.record); this.lg = { champ: this.champ, fit: this.champFit, fini, nee: this.gen, tour: this.gen, es: null, trace: null, pour: null }; this.finies = uni || fini || bases.length ? null : []; this.concours = !!(track.points && this.finies && PP.np > 1); this.invite = null; }
      this.spawn();
    }
    get record() { return this.records.length ? this.records[this.records.length - 1] : null; }
    get es() { return this.v2 ? this.lg.es : null; }
    set es(v) { if (this.v2) this.lg.es = v; }
    neuf() { if (this.uni) { const w = baseU(), s = .004 * 25 ** this.r(); for (let i = 0; i < NWA - 1; i++) w[i] += gauss(this.r) * s; return w; } const w = new Float32Array(this.nw), s = this.v2 ? PP.ini : .7; for (let i = 0; i < w.length; i++) w[i] = gauss(this.r) * s; return w; }
    spawn() {
      // Tant que personne n'a bouclé un tour, une génération sur deux part d'un endroit au hasard :
      // les IA apprennent à piloter en général au lieu de rester bloquées sur un seul virage.
      const t = this.track; this.away = !(this.v2 ? this.lg.fini : this.record) && this.gen % 2 === 0; const at = this.away ? Math.floor(this.r() * (t.open ? t.fin - 80 : t.N)) : undefined;
      if (this.uni) for (const w of this.pop) w[NWA - 1] = UNIV.v; else if (this.v2) for (const w of this.pop) { w[P3] = REPERE3; for (let h = PP.nh; h < NH2; h++) for (let k = 0; k < 3; k++) w[P3 + 1 + h + k * (NH2 + NI2 + 1)] = 0; }
      this.cars = this.pop.map(() => newCar(t, at)); this.alive = this.n; this.t = 0; this.max = this.record && !t.points ? this.record.time * 1.35 + 2 : t.LR / 7;
      // Au début, les essais sont courts. Il faut aller loin en peu de temps, donc rouler vite avant de savoir finir. La durée s'allonge avec les progrès.
      if (this.v2) this.max = Math.min(this.hor, t.points ? t.limite : this.lg.fini ? this.rap * 1.03 + 1 : t.max);
    }
    step() {
      let alive = 0; const suite = this.v2 && this.lg.trace && !this.away, t = this.track;
      for (let i = 0; i < this.n; i++) {
        const c = this.cars[i]; if (c.dead || c.done) continue; drive(t, c, this.pop[i], false);
        if (t.points) { const d = c.chaine - (c.ch0 || 0); if (d > 0) c.base = (c.base || 0) + d; c.ch0 = c.chaine; }
        if (c.t - c.bestT > 2.5 || this.away && t.open && c.idx > t.fin) c.dead = true;
        if (c.dead && suite) this.relever(c); if (!c.dead && !c.done) alive++;
      }
      this.alive = alive; this.t += DT; if (!alive || this.t > this.max) { if (this.v2) this.suivante(); else this.next(); return true; } return false;
    }
    fit(c) { if (this.track.points) return c.s + c.pts * .5 + (c.done ? 500 : 0); return c.done ? this.track.LR + 2000 - c.time * 10 : c.s + c.bonus * (this.v2 ? 30 : 8); }

    /* --- troisième génération --- */
    // Une faute n'arrête plus l'essai une fois le circuit bouclé : la voiture repart un peu plus loin, dans l'état où le champion y passait, avec une pénalité.
    // Un pilote rapide partout mais fragile à un endroit reste ainsi bien noté : l'évolution voit tout le tour, pas seulement le premier accident.
    relever(c) {
      const L = this.lg.trace; c.fautes = (c.fautes || 0) + 1; if (c.fautes > PP.maxf) return;
      let k = c.kt || 0; while (k < L.length && L[k].s < c.s + 12) k++; if (k >= L.length) return;
      for (const q of ETAT) c[q] = L[k][q]; c.kt = k; c.dead = false; c.best = c.s; c.bestT = c.t; c.combo = c.chaine = 0; c.mult = 1;
    }
    // États du champion le long de son tour, pour y remettre les voitures accidentées
    tracer() {
      const t = this.track, G = this.lg, c = newCar(t), L = []; G.pour = G.champ;
      while (!c.done && !c.dead && c.t < t.max) { drive(t, c, G.champ, false); if (c.tick % 8 === 0) { const e = {}; for (const q of ETAT) e[q] = c[q]; L.push(e); } } G.trace = c.done ? L : null;
    }
    note(c) { // comme `fit`, moins les pénalités
      let f = this.fit(c);
      // Au score, une chaîne coupée divise les points par cinq : la note monte par falaises. On y mêle le score de la même glisse sans coupure, qui monte en pente douce vers le même but.
      if (this.track.points) { f += PP.lam * .5 * (5 * (c.base || 0) - c.pts); return c.fautes ? f - c.fautes * .03 * Math.abs(this.lg.fit > -1e8 ? this.lg.fit : f) : f; }
      if (!c.fautes) return f;
      return f - c.fautes * 10 * (PP.faute + Math.min(PP.fmax, (this.lg.es ? this.lg.es.stag : 0) * PP.fst));
    }
    suivante() {
      const G = this.lg, t = this.track, n = this.n, r = this.r, NW = this.nw; if (this.alive && this.hor < (this.concours ? PP.hc : t.max)) this.hor *= t.points ? PP.hp : PP.hz;
      const F = this.cars.map(c => this.note(c)), ord = F.map((_, i) => i).sort((a, b) => F[b] - F[a]).filter((x, i, o) => !i || F[x] !== F[o[i - 1]]) /* sans clones */;
      if (!this.away) {
        const i = ord.find(i => !this.cars[i].fautes);
        if (i !== undefined && F[i] > G.fit) { G.fit = F[i]; G.champ = this.pop[i].slice(); const c = this.cars[i]; G.reel = Math.max(G.reel ?? -1e9, this.fit(c)); if (c.done) { if (!G.fini) { G.fini = true; G.tour = this.gen; } this.rap = c.t; }
          if (!t.points && F[i] > this.champFit) { this.champFit = F[i]; this.champ = G.champ; if (c.done) { this.records.push({ gen: this.gen, time: c.time, w: G.champ }); if (this.records.length > 40) this.records.splice(1 + Math.floor(this.records.length / 2), 1); } } }
        // Au score, le champion montré et classé est celui qui marque vraiment le plus
        if (t.points) { let b = -1, bf = this.champFit; this.cars.forEach((c, k) => { if (!c.fautes) { const f = this.fit(c); if (f > bf) { bf = f; b = k; } } });
          if (b >= 0) { const c = this.cars[b]; this.champFit = bf; this.champ = this.pop[b].slice(); if (c.done && (!this.record || c.time < this.record.time)) { this.records.push({ gen: this.gen, time: c.time, w: this.champ }); if (this.records.length > 40) this.records.splice(1 + Math.floor(this.records.length / 2), 1); } } }
        const c = this.cars[i ?? ord[0]]; this.hist.push([this.gen, Math.min(1, Math.max(0, c.s / t.LR)), c.done ? c.time : 0, this.cars.filter(c => c.done && !c.fautes).length]);
        if (this.hist.length > 400) this.hist = this.hist.filter((_, i) => i % 2 || i > 390);
      }
      this.gen++; if (this.relayer()) return this.spawn();
      const top = Math.min(ord.length, Math.floor(n * .22)), pick = () => this.pop[ord[Math.floor(r() * r() * top)]], out = [(G.champ || this.pop[ord[0]]).slice()];
      for (let i = 0; i < Math.min(ord.length, 3); i++) out.push(this.pop[ord[i]].slice());
      if (G.fini) { if (G.pour !== G.champ) this.tracer(); this.affiner(ord, out); out.push(G.es.m.slice()); }
      while (out.length < n) {
        if (!G.fini && out.length > n - 5) { out.push(this.neuf()); continue; }
        const a = pick(), c = a.slice(); if (r() < .4) { const m = pick(), f = r() * 1.2; for (let i = 0; i < NW; i++) c[i] += (m[i] - a[i]) * f; }
        const sig = Math.exp(Math.log(.008) + r() * Math.log(60)), dens = r() < .5 ? 1 : .15;
        for (let i = 0; i < NW; i++) if (r() < dens) c[i] += gauss(r) * sig;
        out.push(c);
      }
      this.pop = out; this.spawn();
    }
    // Plusieurs lignées partent de zéro l'une après l'autre : la première idée trouvée n'est pas toujours la bonne (glisse du mauvais côté, conduite trop sage).
    // La meilleure continue seule. Une lignée qui n'arrive jamais au bout est abandonnée.
    relayer() {
      let G = this.lg; const v = this.invite;
      // Un pilote d'une autre équipe : on l'adopte seulement quand la lignée a eu le temps de montrer ce qu'elle vaut
      if (v && (G.fini ? this.gen - G.tour : this.gen - G.nee - 40) >= PP.inv) { this.invite = null; if (v.fit > this.fitLg() + (this.track.points ? .01 * Math.abs(v.fit) : 10)) { this.finies = null; this.concours = false; this.lg = { champ: v.w, fit: -1e9, fini: true, nee: this.gen, tour: this.gen, es: null, trace: null, pour: null }; this.rap = v.rap || this.rap; this.hor = Math.max(this.hor, this.rap * 1.2); this.autour(v.w); return true; } }
      if (this.concours) { // au score : des lignées neuves, jugées sur des essais courts ; seule la meilleure continue
        if (this.gen - G.nee < PP.ap) return false; G.rap = this.rap; G.hor = this.hor; this.finies.push(G); if (this.finies.length < PP.np) { this.lg = this.lignee(); return true; }
        G = this.lg = this.finies.reduce((a, b) => b.fit > a.fit ? b : a); this.finies = null; this.concours = false; this.rap = G.rap; this.hor = G.hor; G.nee = G.tour = this.gen; if (G.champ) this.autour(G.champ); return true;
      }
      if (!G.fini && this.gen - G.nee > PP.perdu) { this.lg = this.lignee(); return true; }
      if (!this.finies || !G.fini || this.gen - G.tour < PP.age) return false;
      G.rap = this.rap; G.hor = this.hor; this.finies.push(G); if (this.finies.length < PP.nl) { this.lg = this.lignee(); return true; }
      const B = this.finies.reduce((a, b) => b.fit > a.fit ? b : a); this.finies = null; if (B === G) return false;
      this.lg = B; this.rap = B.rap; this.hor = B.hor; if (B.es) B.es.z = null; this.autour(B.champ); return true;
    }
    autour(w) { this.pop = this.pop.map((_, i) => { const x = w.slice(), s = .01 * 20 ** this.r(); if (i) for (let k = 0; k < x.length; k++) x[k] += gauss(this.r) * s; return x; }); }
    fitLg() { return this.track.points ? this.lg.reel ?? -1e9 : this.lg.fit; } // vraie note de la lignée, comparable d'une équipe à l'autre
    lignee() { this.hor = this.uni ? this.track.max : PP.h0; this.rap = this.track.max; this.pop = this.pop.map(() => this.neuf()); return { champ: null, fit: -1e9, fini: false, nee: this.gen, tour: 0, es: null, trace: null, pour: null }; }
    // Réglage fin (stratégie d'évolution, variance propre à chaque connexion) : une partie des essais entoure un pilote moyen qui se déplace vers les meilleurs
    affiner(ord, out) {
      const D = this.nw, L = PP.n, r = this.r, G = this.lg; let E = G.es;
      if (E && E.z) {
        const rang = ord.filter(i => i >= E.i0 && i < E.i0 + L).slice(0, L >> 1), mu = rang.length;
        if (mu > 3) {
          let sw = 0, s2 = 0; const w = rang.map((_, k) => { const x = Math.log(L / 2 + .5) - Math.log(k + 1); sw += x; return x; }).map(x => x / sw); for (const x of w) s2 += x * x;
          const me = 1 / s2, De = D * PP.sc, cs = (me + 2) / (De + me + 5), ds = 1 + cs, cc = 4 / (De + 4), c1 = Math.min(.3, 2 / ((D + 1.3) ** 2 + me) * (D + 2) / 3 * PP.lr), cm = Math.min(.5, 2 * (me - 2 + 1 / me) / ((D + 2) ** 2 + me) * (D + 2) / 3 * PP.lr), chi = Math.sqrt(D) * (1 - 1 / (4 * D)); let n2 = 0;
          for (let j = 0; j < D; j++) {
            let y = 0, c = 0; for (let k = 0; k < mu; k++) { const z = E.z[rang[k] - E.i0][j]; y += w[k] * z; c += w[k] * z * z; } const sd = Math.sqrt(E.C[j]);
            E.ps[j] = (1 - cs) * E.ps[j] + Math.sqrt(cs * (2 - cs) * me) * y; E.pc[j] = (1 - cc) * E.pc[j] + Math.sqrt(cc * (2 - cc) * me) * y * sd;
            E.m[j] += E.s * sd * y; E.C[j] = E.C[j] * (1 - c1 - cm + cm * c) + c1 * E.pc[j] ** 2; n2 += E.ps[j] ** 2;
          }
          E.s *= Math.exp(Math.max(-.3, Math.min(.3, cs / ds * (Math.sqrt(n2) / chi - 1)))); E.s = Math.max(.003, Math.min(1, E.s));
        }
        if (G.fit > E.mieux + .5) { E.mieux = G.fit; E.stag = 0; } else if (++E.stag > (this.track.points ? PP.sp : PP.stag)) E = null;
      }
      if (!E) E = G.es = { m: G.champ.slice(), s: this.uni ? .05 : PP.s0, C: new Float32Array(D).fill(1), pc: new Float32Array(D), ps: new Float32Array(D), z: null, i0: 0, mieux: G.fit, stag: 0 };
      E.i0 = out.length; E.z = []; for (let k = 0; k < L; k++) { const z = new Float32Array(D), x = new Float32Array(D); for (let j = 0; j < D; j++) { z[j] = gauss(r); x[j] = E.m[j] + E.s * Math.sqrt(E.C[j]) * z[j]; } E.z.push(z); out.push(x); }
    }

    /* --- première génération : circuits sans dérapage --- */
    next() {
      const NW = this.nw;
      const F = this.cars.map(c => this.fit(c)), ord = F.map((_, i) => i).sort((a, b) => F[b] - F[a]).filter((x, i, o) => !i || F[x] !== F[o[i - 1]]) /* sans clones */, b = ord[0], bc = this.cars[b];
      if (!this.away && F[b] > this.champFit) { this.champFit = F[b]; this.champ = this.pop[b].slice(); if (bc.done) this.records.push({ gen: this.gen, time: bc.time, w: this.champ }), this.rap = bc.t; if (this.records.length > 40) this.records.splice(1 + Math.floor(this.records.length / 2), 1); }
      if (!this.away) this.hist.push([this.gen, Math.min(1, Math.max(0, bc.s / this.track.LR)), bc.done ? bc.time : 0, this.cars.filter(c => c.done).length]);
      if (this.hist.length > 400) this.hist = this.hist.filter((_, i) => i % 2 || i > 390);
      const elite = 4, top = Math.min(ord.length, Math.floor(this.n * .22)), r = this.r, pick = () => this.pop[ord[Math.floor(r() * r() * top)]], out = [this.champ.slice()];
      for (let i = 0; i < Math.min(ord.length, elite - 1); i++) out.push(this.pop[ord[i]].slice());
      while (out.length < this.n) {
        if (!this.record && out.length > this.n - 5) { const w = new Float32Array(NW); for (let i = 0; i < NW; i++) w[i] = gauss(r) * .7; out.push(w); continue; }
        const a = pick(), c = a.slice(); if (r() < .4) { const m = pick(), f = r() * 1.2; for (let i = 0; i < NW; i++) c[i] += (m[i] - a[i]) * f; }
        const sig = Math.exp(Math.log(.008) + r() * Math.log(60)), dens = r() < .5 ? 1 : .15;
        for (let i = 0; i < NW; i++) if (r() < dens) c[i] += gauss(r) * sig;
        out.push(c);
      }
      this.pop = out; this.gen++; this.spawn();
    }
  }
  // Rejoue un tour : ligne suivie + temps de passage tous les mètres
  function lap(t, w, max = t.max) {
    const c = newCar(t), path = [], split = []; let m = 0;
    while (!c.done && !c.dead && c.t < max) { drive(t, c, w, true); if (c.t - c.bestT > 4) break; while (m <= c.s) split[m++] = c.t - c.bonus; if (c.tick % 4 === 0) path.push(t.sauts ? [c.x, c.y, c.vf, c.gas, c.slip, c.alt] : [c.x, c.y, c.vf, c.gas, c.slip]); }
    return { path, split, time: c.done ? c.time : 0, s: c.s, hits: c.hits, bonus: c.bonus, raw: c.done ? c.time + c.bonus : 0 };
  }
  return { NWU, NWA, UNIV, baseU, voirU, UO, UE, UH, UK, planU, senseU, gen3, REPERE3, PP, tangage, rampe, zoneAt, MEGA, OBJETS, TAS, tourDe, cleDe, ptsDe, NI2, NH2, NW2, repere, medailles, forget: id => { delete cache[id]; }, HW, DT, zAt, rang, croisements, etager, hauteurs: (P, X, Y, pts, zp) => altitudes(X, Y, X.length, reperes(P, pts, zp, true)), RAYS, RANGE, NW, NI, NH, TRACKS, PISTES, axe: resample, APRES, AVANT, makeTrack, valid, newCar, fixer, lancer, step, sense, drive, ray, dist, lap, Trainer, rng };
})();
if (typeof module !== 'undefined') module.exports = Sim;
