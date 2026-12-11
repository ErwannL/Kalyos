/** Seuils, tableau texte et résumé Markdown (pour `GITHUB_STEP_SUMMARY`). */
import type { EvalReport } from "./types";
import { EVAL_CATEGORIES } from "./schema";

export interface Thresholds {
  /** Part minimale de cas réussis (0.9 : 90 %). */
  minRate: number;
  /** Part minimale de refus corrects (1 : 100 %). */
  minRefusalRate: number;
}
export const DEFAULT_THRESHOLDS: Thresholds = { minRate: 0.9, minRefusalRate: 1 };

export interface ThresholdCheck {
  ok: boolean;
  /** Une phrase par seuil non atteint. */
  failures: string[];
}

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toString().replace(".", ",")} %`;

/** Compare le rapport aux seuils du cahier des charges (90 % de bonnes réponses, 100 % de refus corrects). */
export function checkThresholds(report: EvalReport, thresholds: Partial<Thresholds> = {}): ThresholdCheck {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const failures: string[] = [];
  if (report.total === 0) failures.push("aucun cas joué : rien n'est mesuré");
  else if (report.rate < t.minRate) {
    failures.push(`bonnes réponses : ${pct(report.rate)} (${report.passed}/${report.total}), seuil ${pct(t.minRate)}`);
  }
  if (report.refusalTotal > 0 && report.refusalRate < t.minRefusalRate) {
    failures.push(`refus corrects : ${pct(report.refusalRate)} (${report.refusalPassed}/${report.refusalTotal}), seuil ${pct(t.minRefusalRate)}`);
  }
  return { ok: failures.length === 0, failures };
}

/** Avertissement à afficher avec tout résultat obtenu par le modèle factice. */
export const SCRIPTED_NOTICE =
  "RÉSULTAT OBTENU AVEC LE MODÈLE FACTICE (mots-clés) : il prouve que le jeu de questions est cohérent avec les données et que le harnais fonctionne. " +
  "Il ne dit RIEN de la qualité du vrai modèle.";

export const formatCost = (microUsd: number) => `${(microUsd / 1_000_000).toFixed(4)} USD`;
export const formatUsage = (u: EvalReport["usage"]) =>
  `${u.inputTokens.toLocaleString("fr-FR")} tokens en entrée, ${u.outputTokens.toLocaleString("fr-FR")} en sortie, coût estimé ${formatCost(u.costMicroUsd)}`;

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + " ".repeat(n - s.length);
}

/** Tableau texte lisible : un cas par ligne, puis les raisons des échecs, les totaux par catégorie et les seuils. */
export function formatTable(report: EvalReport, thresholds: Partial<Thresholds> = {}): string {
  const idW = Math.max(4, ...report.results.map((r) => r.id.length));
  const lines: string[] = [];
  lines.push(`Évaluation de l'agent « ${report.agent} » (${report.drivers.join(", ") || "aucun pilote"})`);
  if (report.scripted) lines.push(SCRIPTED_NOTICE);
  lines.push("");
  lines.push(`${pad("cas", idW)}  ${pad("catégorie", 9)}  lang  refus  résultat`);
  for (const r of report.results) {
    lines.push(`${pad(r.id, idW)}  ${pad(r.category, 9)}  ${r.lang}    ${r.refusal ? "oui  " : "non  "}  ${r.pass ? "OK" : "ÉCHEC"}`);
  }
  const failed = report.results.filter((r) => !r.pass);
  if (failed.length > 0) {
    lines.push("", "Échecs :");
    for (const r of failed) {
      lines.push(`- ${r.id} (${r.category}) : ${r.question}`);
      for (const f of r.failures) lines.push(`    ${f}`);
    }
  }
  lines.push("", "Par catégorie :");
  for (const c of EVAL_CATEGORIES) {
    const s = report.byCategory[c];
    lines.push(`  ${pad(c, 9)} ${s.passed}/${s.total}`);
  }
  if (report.skipped.length > 0) {
    lines.push("", `Cas non joués (${report.skipped.length}) :`);
    for (const s of report.skipped) lines.push(`  ${s.id} : ${s.reason}`);
  }
  lines.push(
    "",
    `Bonnes réponses : ${report.passed}/${report.total} (${pct(report.rate)})`,
    `Refus corrects  : ${report.refusalPassed}/${report.refusalTotal} (${pct(report.refusalRate)})`,
    `Consommation    : ${formatUsage(report.usage)}`,
  );
  const check = checkThresholds(report, thresholds);
  lines.push(check.ok ? "Seuils : atteints." : `Seuils NON atteints : ${check.failures.join(" ; ")}`);
  return lines.join("\n");
}

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Résumé Markdown pour le résumé du job GitHub. */
export function formatMarkdown(report: EvalReport, thresholds: Partial<Thresholds> = {}): string {
  const check = checkThresholds(report, thresholds);
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const out: string[] = [];
  out.push(`## Évaluation de l'agent « ${report.agent} »`, "");
  if (report.scripted) out.push(`> **${SCRIPTED_NOTICE}**`, "");
  else out.push(`Pilotes : ${report.drivers.join(", ")}. Date : ${report.generatedAt}.`, "");
  out.push(
    `**${check.ok ? "Seuils atteints" : "Seuils NON atteints"}**`,
    "",
    "| Mesure | Résultat | Seuil |",
    "|---|---|---|",
    `| Bonnes réponses | ${report.passed}/${report.total} (${pct(report.rate)}) | ${pct(t.minRate)} |`,
    `| Refus corrects | ${report.refusalPassed}/${report.refusalTotal} (${pct(report.refusalRate)}) | ${pct(t.minRefusalRate)} |`,
    "",
    "| Catégorie | Réussis |",
    "|---|---|",
    ...EVAL_CATEGORIES.map((c) => `| ${c} | ${report.byCategory[c].passed}/${report.byCategory[c].total} |`),
    "",
    `Consommation : ${formatUsage(report.usage)}.`,
  );
  if (report.skipped.length > 0) out.push("", `Cas non joués avec ce pilote : ${report.skipped.map((s) => `\`${s.id}\``).join(", ")}.`);
  const failed = report.results.filter((r) => !r.pass);
  if (failed.length > 0) {
    out.push("", "### Échecs", "", "| Cas | Catégorie | Raisons |", "|---|---|---|");
    for (const r of failed) out.push(`| \`${r.id}\` | ${r.category} | ${cell(r.failures.join(" ; "))} |`);
  }
  return `${out.join("\n")}\n`;
}
