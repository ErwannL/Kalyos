/**
 * Logique du script `scripts/agent-eval.mts` (testable seule : tout ce qui touche l'environnement est injecté).
 * Niveau 2 de la section 13 de docs/agents.md : mesure du VRAI modèle, uniquement si une clé d'API existe.
 */
import type { ModelDriver } from "../core/types";
import { checkThresholds, formatMarkdown, formatTable, formatUsage, DEFAULT_THRESHOLDS, PARTIAL_NOTICE } from "./report";
import { EvalCasesError } from "./schema";
import type { EvalSuite } from "./suite";

export const DEFAULT_CONCURRENCY = 3;
/** Budget par défaut d'une exécution, en USD (`--max-cost-usd`). */
export const DEFAULT_MAX_COST_USD = 1;
export const REPORT_FILE = "eval-report.json";
export const SUMMARY_FILE = "eval-summary.md";

export interface CliIo {
  log(line: string): void;
  warn(line: string): void;
  error(line: string): void;
  writeFile(file: string, content: string): void;
  appendFile(file: string, content: string): void;
}

export interface CliDeps {
  suites: EvalSuite[];
  env: Record<string, string | undefined>;
  /** `resolveAgentApiKey` du socle. La clé n'est jamais affichée ni écrite. */
  resolveApiKey: (env: Record<string, string | undefined>) => string | undefined;
  /** Pilote Anthropic du socle (le routage réel `chooseModel` est celui de la boucle d'outils). */
  createDriver: (apiKey: string) => ModelDriver;
  io: CliIo;
  cwd?: string;
}

export const NOT_RUN_MESSAGE =
  "Évaluation non exécutée : aucune clé d'API (AGENT_ANTHROPIC_API_KEY, ANTHROPIC_API_KEY ou CLAUDE_API_KEY). " +
  "L'évaluation du vrai modèle n'a PAS eu lieu : aucun résultat sur sa qualité. (Les tests `npm test` sans clé ne mesurent que les garanties structurelles et la cohérence du jeu de questions.)";

interface Args {
  agent?: string;
  concurrency: number;
  maxCostUsd: number;
  out: string;
  summary: string;
  only?: string[];
  help: boolean;
}

function parseArgs(argv: string[]): Args | string {
  const args: Args = { concurrency: DEFAULT_CONCURRENCY, maxCostUsd: DEFAULT_MAX_COST_USD, out: REPORT_FILE, summary: SUMMARY_FILE, help: false };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i]!.split(/=(.*)/s, 2) as [string, string | undefined];
    const value = () => inline ?? argv[++i];
    switch (flag) {
      case "--agent":
        args.agent = value();
        break;
      case "--concurrency": {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 1 || n > 10) return "--concurrency attend un entier entre 1 et 10";
        args.concurrency = n;
        break;
      }
      case "--max-cost-usd": {
        const raw = value();
        const n = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
        if (!Number.isFinite(n) || n <= 0 || n > 1000) return "--max-cost-usd attend un nombre de dollars strictement positif (1000 au plus)";
        args.maxCostUsd = n;
        break;
      }
      case "--out":
        args.out = value() ?? REPORT_FILE;
        break;
      case "--summary":
        args.summary = value() ?? SUMMARY_FILE;
        break;
      case "--only":
        args.only = (value() ?? "").split(",").filter(Boolean);
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        return `option inconnue : ${flag}`;
    }
  }
  return args;
}

const USAGE = "Usage : npx tsx scripts/agent-eval.mts --agent <id> [--concurrency 3] [--max-cost-usd 1.00] [--only id1,id2] [--out eval-report.json] [--summary eval-summary.md]";

/**
 * Code de sortie : 0 (sans clé : évaluation non exécutée ; exécution complète : seuils atteints ; exécution partielle `--only` : tous les
 * cas choisis passent, sans verdict sur les seuils), 1 (sous les seuils, cas choisi en échec, budget épuisé), 2 (usage ou jeu de cas invalide).
 */
export async function runAgentEvalCli(argv: string[], deps: CliDeps): Promise<number> {
  const { io, env } = deps;
  const parsed = parseArgs(argv);
  if (typeof parsed === "string") {
    io.error(`${parsed}\n${USAGE}`);
    return 2;
  }
  const ids = deps.suites.map((s) => s.id).join(", ");
  if (parsed.help || !parsed.agent) {
    io.log(`${USAGE}\nAgents disponibles : ${ids}.`);
    return parsed.help ? 0 : 2;
  }
  const suite = deps.suites.find((s) => s.id === parsed.agent);
  if (!suite) {
    io.error(`Agent inconnu : « ${parsed.agent} ». Agents disponibles : ${ids}.`);
    return 2;
  }

  // Le fichier de cas est validé même sans clé : une erreur de format doit se voir tout de suite.
  let cases;
  try {
    cases = suite.loadCases(deps.cwd);
  } catch (e) {
    if (e instanceof EvalCasesError) {
      io.error(e.message);
      return 2;
    }
    throw e;
  }
  if (parsed.only) {
    const known = new Set(cases.map((c) => c.id));
    const unknown = parsed.only.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      io.error(`--only : cas inconnu(s) : ${unknown.join(", ")}`);
      return 2;
    }
    cases = cases.filter((c) => parsed.only!.includes(c.id));
  }

  const apiKey = deps.resolveApiKey(env);
  if (!apiKey) {
    const line = `${NOT_RUN_MESSAGE} (${cases.length} cas valides dans ${suite.casesFile}.)`;
    if (env.GITHUB_ACTIONS === "true") io.warn(`::warning::${line}`);
    else io.warn(`AVERTISSEMENT : ${line}`);
    if (env.GITHUB_STEP_SUMMARY) {
      io.appendFile(env.GITHUB_STEP_SUMMARY, `## Évaluation de l'agent « ${suite.id} »\n\n**Évaluation du vrai modèle NON exécutée** : aucune clé d'API disponible. Aucun résultat sur la qualité du modèle.\n`);
    }
    return 0;
  }

  const driver = deps.createDriver(apiKey);
  const partial = parsed.only !== undefined;
  io.log(
    `Évaluation de l'agent « ${suite.id} » : ${cases.length} cas${partial ? " (exécution PARTIELLE, --only)" : ""}, concurrence ${parsed.concurrency}, budget ${parsed.maxCostUsd.toFixed(2)} USD, modèle réel (routage chooseModel).`,
  );
  const report = await suite.run({
    cases,
    driverFor: () => driver,
    concurrency: parsed.concurrency,
    maxCostUsd: parsed.maxCostUsd,
    partial,
    onResult: (r, p) => io.log(`[${p.done}/${p.total}] ${r.id} : ${r.pass ? "OK" : "ÉCHEC"}`),
  });

  io.log(formatTable(report));
  io.log(`Coût estimé de l'exécution : ${formatUsage(report.usage)}.`);
  io.writeFile(parsed.out, `${JSON.stringify(report, null, 2)}\n`);
  const markdown = formatMarkdown(report);
  io.writeFile(parsed.summary, markdown);
  if (env.GITHUB_STEP_SUMMARY) io.appendFile(env.GITHUB_STEP_SUMMARY, markdown);

  const check = checkThresholds(report, DEFAULT_THRESHOLDS);
  if (report.budget.exceeded) {
    io.error(`ÉCHEC : ${check.failures.join(" ; ")}. Relancer avec --max-cost-usd plus élevé si la dépense est voulue.`);
    return 1;
  }
  if (check.partial) {
    // Jamais « Seuils atteints » : un sous-ensemble choisi ne dit rien des seuils (90 % et 100 %) sur le jeu complet.
    const failed = report.results.filter((r) => !r.pass);
    io.log(`${PARTIAL_NOTICE} ${report.passed}/${report.total} cas choisis réussis.`);
    if (failed.length > 0) {
      io.error(`Exécution partielle : ${failed.length} cas choisi(s) en échec : ${failed.map((r) => r.id).join(", ")}`);
      return 1;
    }
    return 0;
  }
  if (!check.ok) {
    io.error(`Seuils non atteints : ${check.failures.join(" ; ")}`);
    return 1;
  }
  io.log("Seuils atteints.");
  return 0;
}
