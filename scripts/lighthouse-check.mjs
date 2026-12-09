/**
 * Lit un rapport Lighthouse (JSON) : imprime le score de performance et échoue sous le seuil (80 par défaut).
 * Usage : node scripts/lighthouse-check.mjs <rapport.json> [seuil]
 */
import { readFileSync } from "node:fs";

const [file, rawMin = "80"] = process.argv.slice(2);
if (!file) {
  console.error("Usage : node scripts/lighthouse-check.mjs <rapport.json> [seuil]");
  process.exit(2);
}
const min = Number(rawMin);
const report = JSON.parse(readFileSync(file, "utf8"));
const raw = report.categories?.performance?.score;
if (typeof raw !== "number") {
  console.error(`Lighthouse : aucun score de performance dans ${file} (${report.runtimeError?.message ?? "rapport incomplet"}).`);
  process.exit(2);
}
const score = Math.round(raw * 100);
const metric = (id) => report.audits?.[id]?.displayValue ?? "n/a";
console.log(
  `Lighthouse performance (${report.finalDisplayedUrl ?? report.finalUrl}, ${report.configSettings?.formFactor ?? "?"}) : ${score}/100 ` +
    `(FCP ${metric("first-contentful-paint")}, LCP ${metric("largest-contentful-paint")}, TBT ${metric("total-blocking-time")}, CLS ${metric("cumulative-layout-shift")})`,
);
if (score < min) {
  console.error(`Échec : score ${score} < seuil ${min}.`);
  process.exit(1);
}
