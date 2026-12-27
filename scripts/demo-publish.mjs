/**
 * Publie le résultat de la démo (demo/out/) dans docs/demo/ pour qu'il soit visible sur GitHub sans télécharger d'artefact :
 *  - docs/demo/captures/*.png : captures optimisées (largeur 1280 max, moins de 400 Ko si possible) ;
 *  - les vidéos MP4 (kalyos-demo.mp4, kalyos-pub.mp4) et leurs affiches, produites par `npm run video:demo` / `npm run video:pub`
 *    directement dans docs/demo/ : ce script ne les copie pas, il les décrit dans la galerie (l'ancienne vidéo .webm temps réel est supprimée : elle saccadait) ;
 *  - docs/demo/README.md : la galerie (une image Markdown par capture, avec légende, et le lien vers la vidéo).
 * Usage : npm run demo (ou récupérer l'artefact « demo » dans demo/out/), puis npm run demo:publish.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const OUT = "demo/out";
const DEST = "docs/demo";
const CAPTURES = join(DEST, "captures");
const MAX_WIDTH = 1280;
const MAX_PNG = 400 * 1024;

/** Légende (français) de chaque capture, par nom sans le numéro d'ordre. */
const CAPTIONS = {
  "accueil-3d": "Accueil en 3D (Three.js), quand WebGL et le FPS le permettent.",
  "accueil-lite-webgl-indisponible": "Accueil en version légère : WebGL indisponible sur ce poste de rendu.",
  "accueil-3d-apres-scroll": "Accueil en 3D, après défilement : animations au scroll.",
  "accueil-lite-apres-scroll": "Accueil en version légère, après défilement.",
  "accueil-mode-degrade-force": "Mode dégradé forcé (prefers-reduced-motion) : 2D légère, aucun canvas.",
  studio: "Page du studio.",
  "fiche-ascendrya": "Fiche d'un jeu : infos pratiques et bouton vers son site.",
  "jeu-ascendrya-changelog": "Page d'un jeu : changelog issu d'une release GitHub (webhook simulé) et bandeau « Mise à jour disponible ».",
  "presse-avant-edition": "Espace presse public (/presse), avant édition : aucun contact, pas de kit.",
  "presse-apres-edition": "Espace presse public après édition dans l'admin : présentation, contact, jeux présentés et kit de presse à télécharger.",
  "site-fr-selecteur-de-langue": "Site en français : le sélecteur de langue propose « English ».",
  "site-en-jeux": "Site en anglais (/en/jeux) après un clic sur le sélecteur de langue.",
  "site-en-jeu-ascendrya": "Page d'un jeu en anglais, avec le changelog et le bandeau de mise à jour.",
  "site-en-accueil": "Accueil du site en anglais (/en).",
  "site-en-newsletter-confirmation": "Inscription à la newsletter en anglais : confirmation par e-mail (double opt-in).",
  "newsletter-formulaire-rempli": "Newsletter du studio : adresse et consentement explicite (case jamais pré-cochée).",
  "newsletter-confirmation-envoyee": "Newsletter : e-mail de confirmation envoyé.",
  "compte-inscription-formulaire": "Création d'un compte joueur Kalyos.",
  "compte-joueur-tableau": "Tableau du compte joueur.",
  "compte-newsletter-en-attente-de-confirmation": "Newsletter depuis le compte joueur : abonnement en attente de confirmation par e-mail.",
  "admin-connexion-formulaire": "Connexion à l'admin.",
  "admin-accueil-apres-connexion": "Accueil de l'admin après connexion.",
  "admin-jeux-liste": "Admin : liste des jeux.",
  "admin-jeux-creation": "Admin : création d'un jeu.",
  "admin-jeux-apres-creation": "Admin : le jeu créé apparaît dans la liste.",
  "admin-pages-liste": "Admin : liste des pages éditoriales.",
  "admin-pages-edition": "Admin : édition d'une page.",
  "admin-medias-apres-televersement": "Admin : médias, après le téléversement d'une image.",
  "admin-presse-formulaire": "Admin : formulaire de l'espace presse (présentation, contact, jeux, médias du kit).",
  "admin-ascendrya-preinscriptions": "Admin : préinscriptions Ascendrya (faux serveur).",
  "admin-classement-bornes-formulaire": "Admin : création d'un classement avec ses bornes de score (minimum et maximum).",
  "admin-classement-bornes-enregistrees": "Admin : le classement enregistré affiche ses bornes de score.",
  "jeu-classement-top-10": "Page du jeu : top 10 public ; les scores hors bornes ont été refusés par l'API (422).",
  "admin-crashs-par-version": "Admin : deux groupes de crashs reçus via l'endpoint compatible Unreal, classés par version.",
  "admin-crashs-detail": "Admin : détail d'un groupe de crashs, avec sa pile.",
  "admin-crashs-suppression-groupe-avant": "Admin : suppression d'un groupe de crashs (réservée à l'owner), avant le clic.",
  "admin-crashs-suppression-groupe-apres": "Admin : après suppression, le groupe et ses rapports ont disparu.",
  "admin-tableau-de-bord": "Admin : tableau de bord (joueurs, crashs, releases, préinscriptions).",
  "admin-localize-projet-importe": "Localize : projet créé et fichier CSV importé.",
  "admin-localize-confirmation-traduction": "Localize : confirmation de la traduction IA (estimation de coût).",
  "admin-localize-traduction-factice": "Localize : entrées traduites (traducteur factice, préfixe [fr], pas de vraie IA).",
  "admin-journal": "Admin : journal des consultations de données personnelles.",
  "admin-en-tableau-de-bord": "Admin en anglais : tableau de bord après choix de la langue dans la préférence du compte.",
  "admin-en-jeux": "Admin en anglais : liste des jeux.",
  "admin-en-crashs": "Admin en anglais : crashs.",
};

const prettify = (name) => name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) + ".";
const kb = (n) => `${Math.round(n / 1024)} Ko`;
const mb = (n) => `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;

/** PNG redimensionné (1280 max) puis quantifié ; réduit la palette jusqu'à passer sous la limite. */
async function optimize(file) {
  const base = sharp(file).resize({ width: MAX_WIDTH, withoutEnlargement: true });
  let best = null;
  for (const colours of [256, 192, 128, 96, 64, 32]) {
    const buf = await base.clone().png({ compressionLevel: 9, effort: 10, palette: true, colours, dither: 0.8 }).toBuffer();
    if (!best || buf.length < best.length) best = buf;
    if (buf.length <= MAX_PNG) return { buf, ok: true };
  }
  return { buf: best, ok: false };
}

function videoDuration(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const s = Number.parseFloat(r.stdout ?? "");
  return Number.isFinite(s) ? s : null;
}

const pngs = existsSync(OUT) ? readdirSync(OUT).filter((f) => /^\d+-.+\.png$/.test(f)).sort() : [];
if (pngs.length === 0) {
  console.error(`Aucune capture dans ${OUT}/ : lancez d'abord « npm run demo » (ou récupérez l'artefact « demo » de la CI).`);
  process.exit(1);
}

rmSync(CAPTURES, { recursive: true, force: true });
mkdirSync(CAPTURES, { recursive: true });
const entries = [];
for (const f of pngs) {
  const { buf, ok } = await optimize(join(OUT, f));
  writeFileSync(join(CAPTURES, f), buf);
  if (!ok) console.warn(`Attention : ${f} fait ${kb(buf.length)} (> ${kb(MAX_PNG)}) malgré la réduction de palette.`);
  entries.push({ file: f, name: f.replace(/^\d+-/, "").replace(/\.png$/, ""), size: buf.length });
}

// L'ancienne vidéo temps réel (webm) saccadait : elle est remplacée par les MP4 rendus image par image.
rmSync(join(DEST, "kalyos-demo.webm"), { force: true });

/** Section « Vidéos » : durée et taille lues sur les MP4 présents (ffprobe), affiches et captures clés de la pub. */
function videosSection() {
  const info = (file) => {
    const p = join(DEST, file);
    return existsSync(p) ? { size: statSync(p).size, seconds: videoDuration(p) } : null;
  };
  const demo = info("kalyos-demo.mp4");
  const pub = info("kalyos-pub.mp4");
  const meta = (v) => (v ? `${v.seconds ? `${Math.round(v.seconds)} s, ` : ""}${mb(v.size)}` : "à générer : `npm run video:*`");
  const keys = existsSync(join(DEST, "pub"))
    ? readdirSync(join(DEST, "pub"))
        .filter((f) => f.endsWith(".png"))
        .sort()
    : [];
  return `## Vidéos

Deux vidéos MP4 (1920×1080, 30 i/s constantes, H.264) rendues **image par image** : le temps est piloté (mode capture, \`?capture=1\` avec \`E2E_TEST_ROUTES=1\`), donc elles restent fluides même si le rendu WebGL logiciel est lent. Les titres, sous-titres, curseur et anneaux de clic sont dessinés en HTML/CSS (identité « Atelier de jeu »). Les données sont simulées : mention « Données de démonstration » permanente dans la démo.

| Vidéo | Pour quoi faire | Fichier |
|---|---|---|
| **Démo guidée** : dix chapitres, un par fonctionnalité, actions lentes et sous-titrées | comprendre le produit | [kalyos-demo.mp4](kalyos-demo.mp4) (${meta(demo)}) |
| **Pub** : plans courts, caméra dans le cube, transitions en quart de tour, gros titres | donner envie | [kalyos-pub.mp4](kalyos-pub.mp4) (${meta(pub)}) |

[![Affiche de la démo](kalyos-demo-affiche.png)](kalyos-demo.mp4)

[![Affiche de la pub](kalyos-pub-affiche.png)](kalyos-pub.mp4)

${keys.length ? `Captures clés de la pub : ${keys.map((f) => `[${f.replace(/\.png$/, "")}](pub/${f})`).join(" · ")}.\n\n` : ""}**Musique à ajouter au montage** : les vidéos sont livrées sans musique (aucun droit disponible). L'adresse affichée en fin de pub est un espace réservé, \`kalyos.example\` : à remplacer (\`VIDEO_SITE_URL=... npm run video:pub\`).

Régénérer : \`npm run video:demo\` et \`npm run video:pub\` (plusieurs minutes chacune ; \`VIDEO_SKIP_BUILD=1\` saute le build), ou le workflow manuel « Vidéos » (\`videos.yml\`, artefact \`videos\`). Contrôle de fluidité : \`node scripts/video-report.mjs docs/demo/kalyos-demo.mp4 docs/demo/kalyos-pub.mp4\` (ffprobe : cadence constante ; mpdecimate : images dupliquées). Détails : [demo/DEMO.md](../../demo/DEMO.md#vidéos-mp4-image-par-image).
`;
}

const section = (title, list) =>
  list.length === 0
    ? ""
    : `## ${title}\n\n` +
      list
        .map(
          (e) =>
            `**${CAPTIONS[e.name] ?? prettify(e.name)}** <sub>\`${e.file}\`</sub>\n\n![${CAPTIONS[e.name] ?? prettify(e.name)}](captures/${e.file})\n`,
        )
        .join("\n") +
      "\n";

const isAdmin = (e) => e.name.startsWith("admin-") || e.name === "jeu-classement-top-10";
const publicPart = entries.filter((e) => !isAdmin(e));
const adminPart = entries.filter(isAdmin);

writeFileSync(
  join(DEST, "README.md"),
  `# Démo Kalyos : vidéos et captures

> Fichier généré par \`npm run demo:publish\` : ne pas l'éditer à la main.

${videosSection()}
## Captures

${entries.length} captures d'un parcours public puis d'un parcours admin, rejoués dans un vrai navigateur (1280 px de large). Aucun appel externe réel : Ascendrya (faux serveur), GitHub (webhook signé en local), Claude (traducteur factice) et e-mails (en mémoire). Détails et limites : [demo/DEMO.md](../../demo/DEMO.md).

Pour la régénérer : \`npm run demo\` puis \`npm run demo:publish\`. La CI exécute la démo à chaque push (job \`demo\`, artefact \`demo\`).

${section("Parcours public", publicPart)}${section("Parcours admin", adminPart)}`,
);

console.log(`${entries.length} captures publiées dans ${CAPTURES}/` + ".");
