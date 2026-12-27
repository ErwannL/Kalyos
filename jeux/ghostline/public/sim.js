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
  function reperes(P, pts, zp) {
    const N = P.length, L = [[0, zp[0]]]; let av = 0;
    for (let k = 1; k < pts.length; k++) { let bi = 0, bd = 1e18; for (let i = av + 1; i < N; i++) { const dx = P[i][0] - pts[k][0], dy = P[i][1] - pts[k][1], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } } if (bi > av && bi < N - 1) { L.push([bi / N, zp[k]]); av = bi; } }
    L.push([1, zp[0]]); return L;
  }
  // Pièce posée à la main sur une piste de joueur : { k, i (mètre), off, ... } ; les listes de t sont celles de garnir
  function piece(t, p) {
    const HW = t.hw, boue = t.theme === 'boue', i = p.i, s = t.S[i];
    if (p.k === 'saut') {
      const len = boue ? 10 : 15, h = boue ? 1.5 : 2.1; t.sauts.push({ s, len, h, w: p.demi ? HW * .42 : HW + 1, off: p.demi ? p.off : 0, plein: !p.demi });
      if (p.epave) for (const o of [-2.6, 2.6]) poser(t, p.epave, i + len + (boue ? 6 : 12), o, Math.PI / 2, true);
    } else if (p.k === 'bosses') for (let j = 0; j < 5; j++) t.sauts.push({ s: t.S[i + j * 8], len: 7, h: .36, w: HW + 1, off: 0, bosse: true, plein: true });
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
  const REGLAGES = { base: { grip: GRIP, glisse: GRIP, eng: ENGINE, frein: BRAKE, vmax: VMAX }, drift: { grip: DGRIP, glisse: SLIDE, eng: ENGINE, frein: BRAKE, vmax: VMAX }, boue: { grip: 20, glisse: 16.5, eng: 15, frein: 25, vmax: 52 } };
  function buildTrack(id, name, pts, o = {}) {
    const HW = o.hw || Sim_HW;
    const P = resample(pts); if (o.zp) o = { ...o, z: reperes(P, pts, o.zp) };
    const NB = P.length, F64 = n => new Float64Array(n); let fin = 0;
    let X = F64(NB), Y = F64(NB), TX = F64(NB), TY = F64(NB), K = F64(NB), Z = o.z && F64(NB), G = o.z && F64(NB);
    P.forEach((p, i) => { X[i] = p[0]; Y[i] = p[1]; });
    for (let i = 0; i < NB; i++) { const a = (i + NB - 1) % NB, b = (i + 1) % NB, l = HYP(X[b] - X[a], Y[b] - Y[a]); TX[i] = (X[b] - X[a]) / l; TY[i] = (Y[b] - Y[a]) / l; }
    for (let i = 0; i < NB; i++) { const a = (i + NB - 4) % NB, b = (i + 4) % NB; let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]); d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; K[i] = d / 8; }
    // Altitude le long de l'axe (cosinus entre les repères) et pente
    if (o.z) {
      const S = F64(NB + 1); for (let i = 0; i < NB; i++) S[i + 1] = S[i] + HYP(X[(i + 1) % NB] - X[i], Y[(i + 1) % NB] - Y[i]);
      for (let i = 0; i < NB; i++) { const u = S[i] / S[NB]; let k = 0; while (o.z[k + 1][0] < u) k++; const [a, b] = [o.z[k], o.z[k + 1]], f = (u - a[0]) / (b[0] - a[0]); Z[i] = a[1] + (b[1] - a[1]) * f; }
      for (let it = 0; it < 500; it++) { let p = Z[NB - 1]; const z0 = Z[0]; for (let i = 0; i < NB; i++) { const c = Z[i]; Z[i] = (p + 2 * c + (i + 1 < NB ? Z[i + 1] : z0)) / 4; p = c; } }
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
    const t = { id, name, hw: HW, theme: o.theme || 'stade', drift: !!o.drift, ks: o.ks || 2.2, nw: o.drift || o.obs || o.sauts || o.boue || o.tas || o.pose ? NW2 : NW, X, Y, TX, TY, K, S, N, L: S[N], laps: o.laps || 1, open: false, fin: 0, coupe, LR: S[N] * (o.laps || 1), D, I, W, H, x0, y0, box: [x0, y0, x1, y1] };
    if (o.fin) { t.open = true; t.fin = fin; t.LR = S[fin]; }
    t.max = Math.max(200, t.LR / 7); // durée maximale d'une course (s)
    if (Z) { t.Z = Z; t.G = G; }
    if (o.points || o.obs || o.sauts || o.boue || o.bosses || o.tas || o.pose || o.theme === 'boue') { // conduite étendue (voir pas2)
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
  function dist(t, x, y) {
    const fx = x - t.x0, fy = y - t.y0, ix = fx | 0, iy = fy | 0;
    if (fx < 0 || fy < 0 || ix >= t.W - 1 || iy >= t.H - 1) return HW + 6;
    const u = fx - ix, v = fy - iy, g = iy * t.W + ix, D = t.D;
    return (D[g] * (1 - u) + D[g + 1] * u) * (1 - v) + (D[g + t.W] * (1 - u) + D[g + t.W + 1] * u) * v;
  }
  // Altitude de la route au point (x, y)
  function zAt(t, x, y) {
    if (!t.Z) return 0; const ix = Math.round(x - t.x0), iy = Math.round(y - t.y0); if (ix < 0 || iy < 0 || ix >= t.W || iy >= t.H) return null;
    const i = t.I[iy * t.W + ix]; if (i < 0) return null; const d = (x - t.X[i]) * t.TX[i] + (y - t.Y[i]) * t.TY[i], f = Math.max(-3, Math.min(3, d)), j = i + Math.floor(f), u = f - Math.floor(f), a = (j + t.N) % t.N; return t.Z[a] + (t.Z[(a + 1) % t.N] - t.Z[a]) * u;
  }
  function ray(t, x, y, a) {
    const HW = t.hw;
    const c = Math.cos(a), s = Math.sin(a); let d = 0;
    for (let k = 0; k < 70 && d < RANGE; k++) { const h = HW - dist(t, x + c * d, y + s * d); if (h < .06) break; d += h < .35 ? .35 : h; }
    return d < RANGE ? d : RANGE;
  }

  /* ---------- voiture ---------- */
  function newCar(t, at) {
    const i = at ?? t.N - 6, h = Math.atan2(t.TY[i], t.TX[i]);
    return { x: t.X[i], y: t.Y[i], h, vx: 0, vy: 0, vf: 0, vl: 0, r: 0, st: 0, gas: 0, tst: 0, idx: i, i0: i, off: 0, s: at == null ? t.S[i] - t.L : 0, t: 0, tick: 0, dead: false, done: false, time: 0, best: -9, s0: t.S[i], hb: 0, slip: 0, bonus: 0, combo: 0, bestT: 0, hits: 0, pad: false, inp: new Float32Array(NI2), hid: new Float32Array(Math.max(NH, NH2)), alt: 0, vz: 0, air: false, vol: 0, sol: null, pts: 0, mult: 1, chaine: 0, perdu: 0, dep: 0, fixe: 0, tasN: 0, tasK: -1, tasF: 0, tasE: 0, tasG: 0, tasA: 1, tasTour: t.tas ? new Array(t.tas.length).fill(-9) : [] };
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
      if (q > .12 && !c.done) { const b = BONUS * Math.min(1, (q - .08) / .4) * DT; c.bonus += b; c.combo += b; c.hold = .45; } else if ((c.hold -= DT) <= 0) c.combo = 0;
    }
    const d = dist(t, c.x, c.y);
    if (d > HW - CAR - (solid ? 0 : .3)) { // marge en plus à l'entraînement : évite les lignes trop fragiles
      c.hits++;
      if (!solid) { c.dead = true; return; }
      const nx = (dist(t, c.x + .5, c.y) - dist(t, c.x - .5, c.y)), ny = (dist(t, c.x, c.y + .5) - dist(t, c.x, c.y - .5)), l = HYP(nx, ny) || 1, vn = (c.vx * nx + c.vy * ny) / l;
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
    if (!t.sauts || !t.sauts.length) return 0; if (c.air) return Math.atan2(c.vz, Math.max(8, Math.abs(c.vf))) * .7;
    const u = Math.cos(c.h) * t.TX[c.idx] + Math.sin(c.h) * t.TY[c.idx]; return Math.atan2(rampe(t, c.s0 + 1.3, c.off) - rampe(t, c.s0 - 1.3, c.off), 2.6) * u;
  }
  function choc(c, nx, ny, prof, co, si) { // rebond sur un mur ou un obstacle ; n : vers l'obstacle
    c.x -= nx * prof; c.y -= ny * prof; const vn = c.vx * nx + c.vy * ny;
    if (vn > 0) { const f = (1 - Math.min(.35, vn * .02)) * .994; c.vx = (c.vx - nx * vn * 1.25) * f; c.vy = (c.vy - ny * vn * 1.25) * f; c.vf = c.vx * co + c.vy * si; c.vl = -c.vx * si + c.vy * co; }
    c.bump = Math.max(c.bump, vn, 0); if (vn > 1.5) { c.combo = 0; c.mult = 1; c.chaine = 0; }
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
    const d = dist(t, c.x, c.y), mou = solid ? 0 : .3;
    if (d > HW - CAR - mou) { c.hits++; if (!solid) { c.dead = true; return; } const nx = dist(t, c.x + .5, c.y) - dist(t, c.x - .5, c.y), ny = dist(t, c.x, c.y + .5) - dist(t, c.x, c.y - .5), l = HYP(nx, ny) || 1; choc(c, nx / l, ny / l, d - HW + CAR + .02, co, si); }
    // obstacles : cercles, franchissables par-dessus
    if (t.obs.length) for (let k = t.obsA[c.idx]; k < t.obsB[c.idx]; k++) { const o = t.obs[k], dx = (c.fixe ? o.fx : o.x) - c.x, dy = (c.fixe ? o.fy : o.y) - c.y, l = HYP(dx, dy), m = o.r + CAR - (solid ? 0 : -.2); if (l < m && c.alt < o.h) { c.hits++; if (!solid) { c.dead = true; return; } choc(c, dx / (l || 1), dy / (l || 1), o.r + CAR - l + .02, co, si); } }
    // place sur le circuit
    let bd = 1e9, bi = c.idx; for (let j = -3; j <= 4; j++) { const q = (c.idx + j + t.N) % t.N, dx = c.x - t.X[q], dy = c.y - t.Y[q], m = dx * dx + dy * dy; if (m < bd) { bd = m; bi = q; } }
    c.idx = bi; let dx = c.x - t.X[bi], dy = c.y - t.Y[bi], off = -dx * t.TY[bi] + dy * t.TX[bi], s = t.S[bi] + dx * t.TX[bi] + dy * t.TY[bi], s0 = s < 0 ? s + t.L : s >= t.L ? s - t.L : s;
    // hauteur : la voiture suit le tremplin, puis vole jusqu'à retomber
    if (t.sauts.length || t.tas) {
      let h = rampe(t, s0, off, c.fixe);
      if (h - c.alt > .5 && !c.air || c.air && h - c.alt > .9) { if (!solid) { c.dead = true; return; } c.x = px; c.y = py; c.vx *= -.25; c.vy *= -.25; c.vf *= -.25; c.vl *= -.25; c.bump = Math.max(c.bump, Math.abs(v)); c.hits++; h = c.alt; s = c.sr ?? s; s0 = c.s0; off = c.off; } // flanc ou dos d'un tremplin
      const vz = c.vz - 9.81 * DT, alt = c.alt + vz * DT;
      if (alt > h + .03) { if (!c.air) { c.air = true; c.vol = 0; } c.vol += DT; c.alt = alt; c.vz = vz; }
      else { if (c.air) { c.air = false; c.choc = Math.max(0, -vz); const f = 1 - Math.min(.22, Math.max(0, c.choc - 3) * .02); c.vx *= f; c.vy *= f; c.vf *= f; c.vl *= f; } c.vz = Math.min(12, (h - c.alt) / DT); c.alt = h; }
    }
    c.off = off; c.s0 = s0; if (t.tas) percuter(t, c); let ds = s - (c.sr ?? t.S[c.i0 ?? bi]); ds -= Math.round(ds / t.L) * t.L; const prev = c.s; c.s += ds; c.sr = s;
    if (t.drift && !c.done && !c.air) {
      const q = Math.abs(c.slip);
      if (t.points) { // le score monte avec l'angle, la vitesse et la distance parcourue ; la chaîne multiplie jusqu'à 5
        if (q > .14 && vf > 9 && !c.bump) { const p = Math.max(0, ds) * Math.min(1, (q - .1) / .45) * (.35 + vf / 28) * 10; c.chaine += p; c.mult = Math.min(5, 1 + Math.floor(c.chaine / 700) * .5); c.pts += p * c.mult; c.combo = c.chaine; c.hold = .55; }
        else if ((c.hold -= DT) <= 0) { c.chaine = 0; c.mult = 1; c.combo = 0; }
      } else if (t.bonus) { if (q > .12 && vf > 9 && !(c.tasG > 0)) { const b = t.bonus * Math.min(1, (q - .08) / .4) * DT; c.bonus += b; c.combo += b; c.hold = .45; } else if ((c.hold -= DT) <= 0) c.combo = 0; }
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
    for (let i = 0; i < n; i++) { let d = ray(t, c.x, c.y, a + RAYS[i]); if (t.obs && t.obs.length) d = rayObs(t, c.idx, c.x, c.y, Math.cos(a + RAYS[i]), Math.sin(a + RAYS[i]), d); I[i] = Math.sqrt(d / RANGE); }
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
    const I = c.inp; for (let i = 0; i < RAYS.length; i++) I[i] = Math.sqrt(ray(t, c.x, c.y, c.h + RAYS[i]) / RANGE);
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
    for (const [k, q] of COTES) { let d = ray(t, c.x, c.y, a + q); if (t.obs && t.obs.length) d = rayObs(t, p, c.x, c.y, Math.cos(a + q), Math.sin(a + q), d); I[k] = Math.sqrt(d / RANGE); }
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
  // Un pas de pilotage IA : capteurs -> réseau -> commandes, 20 décisions par seconde
  function drive(t, c, w, solid) { if (c.dead) return; if (w.length === NW2) { if (c.tick % 3 === 0) if (gen3(w)) { sense3(t, c); think3(w, c); } else { sense2(t, c); think2(w, c); } reflexe(t, c); return step(t, c, c.tst, c.tgas, solid, c.thb); } if (c.tick % 3 === 0) { sense(t, c); think(w, c); } step(t, c, c.tst, c.tgas, solid, c.thb); }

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
  const ETAT = ['x', 'y', 'h', 'vx', 'vy', 'vf', 'vl', 'r', 'st', 'gas', 'idx', 'off', 's', 's0', 'sr', 'alt', 'vz', 'air', 'vol', 'sol', 'cap', 'allure', 'angle', 'hb', 'slip', 'hold']; // ce qui décrit la voiture à un instant, sans son chrono ni ses points
  class Trainer {
    constructor(track, o = {}) {
      const NW = this.nw = track.nw, v2 = this.v2 = NW === NW2, lisible = w => w && w.length === NW && (!v2 || gen3(w));
      if (v2 && (o.champ && !gen3(o.champ) || o.pop && !o.pop.every(gen3))) o = { ...o, champ: null, champFit: undefined, pop: null, records: [], hist: [], gen: 1, hor: 0, rap: 0 }; // sauvegarde de la génération précédente : autres capteurs, on repart de zéro
      this.hor = o.hor || PP.h0; this.rap = o.rap || track.max;
      this.track = track; this.n = o.n || 60; this.r = o.seed ? rng(o.seed) : Math.random; this.gen = o.gen || 1;
      // `bases` : champions d'autres circuits. Les IA gardent leur expérience : deux tiers partent d'eux, un tiers de zéro.
      const bases = (o.bases || []).filter(lisible), cousin = i => { const b = bases[i % bases.length], w = b.slice(); if (i >= bases.length) { const sig = .02 * 12 ** this.r(); for (let k = 0; k < NW; k++) if (this.r() < .4) w[k] += gauss(this.r) * sig; } return w; };
      this.pop = o.pop || Array.from({ length: this.n }, (_, i) => bases.length && i < this.n * .67 ? cousin(i) : this.neuf());
      this.hist = o.hist || []; this.records = o.records || []; this.champ = o.champ || null; this.champFit = o.champFit ?? -1e9;
      // Lignée en cours (troisième génération) : son champion, sa note, a-t-elle bouclé un tour, sa génération de départ
      if (v2) { const fini = !!(this.champ && this.record); this.lg = { champ: this.champ, fit: this.champFit, fini, nee: this.gen, tour: this.gen, es: null, trace: null, pour: null }; this.finies = fini || bases.length ? null : []; this.concours = !!(track.points && this.finies && PP.np > 1); this.invite = null; }
      this.spawn();
    }
    get record() { return this.records.length ? this.records[this.records.length - 1] : null; }
    get es() { return this.v2 ? this.lg.es : null; }
    set es(v) { if (this.v2) this.lg.es = v; }
    neuf() { const w = new Float32Array(this.nw), s = this.v2 ? PP.ini : .7; for (let i = 0; i < w.length; i++) w[i] = gauss(this.r) * s; return w; }
    spawn() {
      // Tant que personne n'a bouclé un tour, une génération sur deux part d'un endroit au hasard :
      // les IA apprennent à piloter en général au lieu de rester bloquées sur un seul virage.
      const t = this.track; this.away = !(this.v2 ? this.lg.fini : this.record) && this.gen % 2 === 0; const at = this.away ? Math.floor(this.r() * (t.open ? t.fin - 80 : t.N)) : undefined;
      if (this.v2) for (const w of this.pop) { w[P3] = REPERE3; for (let h = PP.nh; h < NH2; h++) for (let k = 0; k < 3; k++) w[P3 + 1 + h + k * (NH2 + NI2 + 1)] = 0; }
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
    lignee() { this.hor = PP.h0; this.rap = this.track.max; this.pop = this.pop.map(() => this.neuf()); return { champ: null, fit: -1e9, fini: false, nee: this.gen, tour: 0, es: null, trace: null, pour: null }; }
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
      if (!E) E = G.es = { m: G.champ.slice(), s: PP.s0, C: new Float32Array(D).fill(1), pc: new Float32Array(D), ps: new Float32Array(D), z: null, i0: 0, mieux: G.fit, stag: 0 };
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
  return { gen3, REPERE3, PP, tangage, rampe, zoneAt, OBJETS, TAS, tourDe, cleDe, ptsDe, NI2, NH2, NW2, repere, medailles, forget: id => { delete cache[id]; }, HW, DT, zAt, RAYS, RANGE, NW, NI, NH, TRACKS, PISTES, axe: resample, APRES, AVANT, makeTrack, valid, newCar, fixer, lancer, step, sense, drive, ray, dist, lap, Trainer, rng };
})();
if (typeof module !== 'undefined') module.exports = Sim;
