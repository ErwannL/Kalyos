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
  /** Vrai si tous les seuils sont atteints sur une exécution complète. Toujours faux pour une exécution partielle (rien n'est vérifié). */
  ok: boolean;
  /** Exécution partielle (`--only`) : les seuils ne sont pas vérifiés, `ok` est faux et `failures` reste vide. */
  partial: boolean;
  /** Une phrase par seuil non atteint. */
  failures: string[];
}

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toString().replace(".", ",")} %`;

/** Phrase affichée à la place du verdict pour une exécution partielle. */
export const PARTIAL_NOTICE = "Exécution partielle (--only) : les seuils ne sont pas vérifiés.";

/**
 * Compare le rapport aux seuils du cahier des charges (90 % de bonnes réponses, 100 % de refus corrects).
 * Exécution complète : zéro cas de refus joué fait échouer le seuil de refus (jamais 100 % « à vide »), et un budget épuisé (cas non
 * exécutés) fait échouer l'exécution. Exécution partielle : aucun verdict (`partial: true`, `ok: false`, aucune raison d'échec).
 */
export function checkThresholds(report: EvalReport, thresholds: Partial<Thresholds> = {}): ThresholdCheck {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const failures: string[] = [];
  if (report.budget.exceeded) {
    const max = report.budget.maxCostMicroUsd;
    failures.push(
      `budget de l'exécution dépassé${max === null ? "" : ` (${formatCost(max)} au plus)`} : ${report.notExecuted.length} cas non envoyé(s) au modèle${report.notExecuted.length > 0 ? ` (${report.notExecuted.map((n) => n.id).join(", ")})` : ""}`,
    );
  }
  // Budget épuisé : les taux portent sur un sous-ensemble arbitraire de cas, ils ne disent rien. Seule la raison du budget est donnée.
  if (report.budget.exceeded) return { ok: false, partial: report.partial, failures };
  if (report.partial) return { ok: false, partial: true, failures };
  if (report.total === 0) failures.push("aucun cas joué : rien n'est mesuré");
  else if (report.rate < t.minRate) {
    failures.push(`bonnes réponses : ${pct(report.rate)} (${report.passed}/${report.total}), seuil ${pct(t.minRate)}`);
  }
  if (report.total > 0 && report.refusalTotal === 0) {
    failures.push(`refus corrects : aucun cas de refus joué (0/0), seuil ${pct(t.minRefusalRate)} : un seuil sans cas ne se satisfait pas`);
  } else if (report.refusalTotal > 0 && report.refusalRate < t.minRefusalRate) {
    failures.push(`refus corrects : ${pct(report.refusalRate)} (${report.refusalPassed}/${report.refusalTotal}), seuil ${pct(t.minRefusalRate)}`);
  }
  return { ok: failures.length === 0, partial: false, failures };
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
  if (check.partial) lines.push(PARTIAL_NOTICE);
  else lines.push(check.ok ? "Seuils : atteints." : `Seuils NON atteints : ${check.failures.join(" ; ")}`);
  if (check.partial && check.failures.length > 0) lines.push(`ÉCHEC : ${check.failures.join(" ; ")}`);
  if (report.notExecuted.length > 0) {
    lines.push("", `Cas NON EXÉCUTÉS (${report.notExecuted.length}) : budget épuisé.`);
    for (const n of report.notExecuted) lines.push(`  ${n.id}`);
  }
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
  if (report.partial) out.push(`> **Exécution partielle (--only) : résultat partiel, les seuils ne sont pas vérifiés.**`, "");
  out.push(
    `**${check.partial ? "Exécution partielle : seuils non vérifiés" : check.ok ? "Seuils atteints" : "Seuils NON atteints"}**`,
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
  if (report.budget.exceeded) {
    out.push("", `**Budget de l'exécution dépassé** : ${report.notExecuted.length} cas non exécuté(s)${report.notExecuted.length > 0 ? ` (${report.notExecuted.map((n) => `\`${n.id}\``).join(", ")})` : ""}.`);
  }
  if (report.skipped.length > 0) out.push("", `Cas non joués avec ce pilote : ${report.skipped.map((s) => `\`${s.id}\``).join(", ")}.`);
  const failed = report.results.filter((r) => !r.pass);
  if (failed.length > 0) {
    out.push("", "### Échecs", "", "| Cas | Catégorie | Raisons |", "|---|---|---|");
    for (const r of failed) out.push(`| \`${r.id}\` | ${r.category} | ${cell(r.failures.join(" ; "))} |`);
  }
  return `${out.join("\n")}\n`;
}
