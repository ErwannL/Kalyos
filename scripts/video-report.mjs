/**
 * Rapport de fluidité d'une ou plusieurs vidéos : durée, taille, cadence (ffprobe) et images dupliquées (filtre mpdecimate).
 * Usage : node scripts/video-report.mjs docs/demo/kalyos-demo.mp4 docs/demo/kalyos-pub.mp4
 * Sortie 1 si une cadence n'est pas constante à 30 i/s.
 */
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return { out: r.stdout ?? "", err: r.stderr ?? "", code: r.status };
}

let failed = false;
for (const file of process.argv.slice(2)) {
  const probe = JSON.parse(
    run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
      "stream=codec_name,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_read_packets,duration:format=duration,size", "-of", "json", file]).out,
  );
  const s = probe.streams[0];
  const duration = Number(probe.format.duration);
  const frames = Number(s.nb_read_packets);
  // Constance : l'écart entre deux horodatages consécutifs vaut 1/30 s partout.
  const pts = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file]).out
    .trim().split("\n").map(Number).sort((a, b) => a - b);
  let maxDev = 0;
  for (let i = 1; i < pts.length; i++) maxDev = Math.max(maxDev, Math.abs(pts[i] - pts[i - 1] - 1 / 30));
  const constant = s.r_frame_rate === "30/1" && s.avg_frame_rate === "30/1" && maxDev < 0.0005;
  if (!constant) failed = true;
  // mpdecimate : compte les images qu'il juge dupliquées (« drop »), et la plus longue rafale consécutive.
  const dec = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vf", "mpdecimate,showinfo", "-an", "-f", "null", "-"]);
  const kept = (dec.err.match(/ n:\s*\d+ pts:/g) ?? []).length;
  const dropped = frames - kept;
  const keptPts = [...dec.err.matchAll(/ n:\s*\d+ pts:\s*(\d+) pts_time:([\d.]+)/g)].map((m) => Number(m[2]));
  let burst = 0;
  for (let i = 1; i < keptPts.length; i++) burst = Math.max(burst, Math.round((keptPts[i] - keptPts[i - 1]) * 30) - 1);
  const mb = (statSync(file).size / 1048576).toFixed(1);
  console.log(
    `${file}\n  ${s.codec_name} ${s.pix_fmt} ${s.width}x${s.height} | durée ${duration.toFixed(2)} s | ${frames} images | ${mb} Mo\n` +
      `  cadence ${s.r_frame_rate} (moyenne ${s.avg_frame_rate}), écart max à 1/30 s : ${(maxDev * 1000).toFixed(3)} ms -> ${constant ? "CONSTANTE" : "NON CONSTANTE"}\n` +
      `  mpdecimate : ${dropped} image(s) dupliquée(s) sur ${frames} (${((100 * dropped) / frames).toFixed(2)} %), plus longue rafale ${burst} image(s)`,
  );
}
process.exit(failed ? 1 : 0);
