/**
 * Publie le résultat de la démo de l'assistant (demo/out/assistant/) dans docs/demo/assistant/ :
 *  - captures/*.png : captures optimisées (largeur 1280 max, quantifiées) ;
 *  - assistant-demo.mp4 : les vidéos des scènes (une .webm par scène, enregistrées par Playwright) mises bout à bout,
 *    H.264, 1280x720 (la scène mobile est centrée sur fond noir), moins de 8 Mo.
 * Usage : npm run demo:assistant, puis npm run demo:assistant:publish. Aucune dépendance en plus de sharp et de ffmpeg.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const OUT = "demo/out/assistant";
const SHOTS = join(OUT, "captures");
const RESULTS = join(OUT, "test-results");
const DEST = "docs/demo/assistant";
const DEST_SHOTS = join(DEST, "captures");
const VIDEO = join(DEST, "assistant-demo.mp4");
const FFMPEG = existsSync("/usr/bin/ffmpeg") ? "/usr/bin/ffmpeg" : "ffmpeg";
const MAX_WIDTH = 1280;
const MAX_VIDEO = 8 * 1024 * 1024;
const MB = (n) => `${(n / 1024 / 1024).toFixed(2)} Mo`;

const pngs = existsSync(SHOTS) ? readdirSync(SHOTS).filter((f) => /^\d+-.+\.png$/.test(f)).sort() : [];
if (pngs.length === 0) {
  console.error(`Aucune capture dans ${SHOTS}/ : lancez d'abord « npm run demo:assistant ».`);
  process.exit(1);
}

rmSync(DEST_SHOTS, { recursive: true, force: true });
mkdirSync(DEST_SHOTS, { recursive: true });
for (const f of pngs) {
  const buf = await sharp(join(SHOTS, f))
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .png({ compressionLevel: 9, effort: 10, palette: true, colours: 128, dither: 0.8 })
    .toBuffer();
  writeFileSync(join(DEST_SHOTS, f), buf);
}
console.log(`${pngs.length} captures publiées dans ${DEST_SHOTS}/.`);

// Vidéos : un dossier par scène dans test-results, triés par numéro de scène (le premier chiffre du nom du dossier). Un .webm vide est ignoré.
const webms = existsSync(RESULTS)
  ? readdirSync(RESULTS)
      .sort((a, b) => Number(/\d/.exec(a)?.[0] ?? 9) - Number(/\d/.exec(b)?.[0] ?? 9) || a.localeCompare(b))
      .map((d) => join(RESULTS, d, "video.webm"))
      .filter((f) => existsSync(f) && statSync(f).size > 0)
  : [];
if (webms.length === 0) {
  // Cas connu : un ffmpeg de Playwright sans encodeur VP9 n'écrit aucune vidéo (ni erreur dans les tests). On ne l'invente pas.
  console.warn(`ATTENTION : aucune vidéo .webm non vide dans ${RESULTS}/ : la vidéo n'a PAS été produite, aucun MP4 n'est écrit (captures publiées quand même).`);
  rmSync(VIDEO, { force: true });
  process.exit(0);
}

function encode(crf, scale) {
  const w = scale ? Math.round((1280 * scale) / 2) * 2 : 1280;
  const h = scale ? Math.round((720 * scale) / 2) * 2 : 720;
  const prep = webms.map(
    (_, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=25[v${i}]`,
  );
  const concat = `${webms.map((_, i) => `[v${i}]`).join("")}concat=n=${webms.length}:v=1:a=0[v]`;
  const args = ["-y", "-v", "error", ...webms.flatMap((f) => ["-i", f]), "-filter_complex", `${prep.join(";")};${concat}`, "-map", "[v]",
    "-c:v", "libx264", "-crf", String(crf), "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", VIDEO];
  const r = spawnSync(FFMPEG, args, { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(r.stderr || r.error);
    process.exit(1);
  }
  return statSync(VIDEO).size;
}

let size = 0;
for (const [crf, scale] of [[26, 0], [30, 0], [34, 0], [30, 0.75], [34, 0.75]]) {
  size = encode(crf, scale);
  console.log(`MP4 (crf ${crf}${scale ? `, échelle ${scale}` : ""}) : ${MB(size)}`);
  if (size < MAX_VIDEO) break;
}
if (size >= MAX_VIDEO) {
  console.error(`La vidéo fait ${MB(size)} : au-dessus de la limite de ${MB(MAX_VIDEO)}.`);
  process.exit(1);
}
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", VIDEO], { encoding: "utf8" });
console.log(`Vidéo : ${VIDEO}, ${MB(size)}, ${Number.parseFloat(probe.stdout).toFixed(0)} s, ${webms.length} scènes.`);
