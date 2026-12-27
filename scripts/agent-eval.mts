// Évaluation d'un agent IA du site sur le VRAI modèle (niveau 2 de docs/agents.md, section 13).
//
//   npx tsx scripts/agent-eval.mts --agent user [--concurrency 3] [--max-cost-usd 1.00] [--only id1,id2]
//   npm run eval:agents -- --agent user
//
// Sans clé d'API (AGENT_ANTHROPIC_API_KEY, ANTHROPIC_API_KEY ou CLAUDE_API_KEY) : avertissement, « évaluation non exécutée », code 0.
// Avec clé : joue chaque cas sur une base SQLite EN MÉMOIRE remplie par le seed d'évaluation (DATABASE_URL n'est jamais lue), écrit
// eval-report.json et eval-summary.md, sort en code 1 sous les seuils (90 % de bonnes réponses, 100 % de refus corrects) ou si le
// budget de l'exécution (--max-cost-usd, 1.00 USD par défaut) est épuisé. Avec --only, l'exécution est partielle : les seuils ne sont
// pas vérifiés et le code est 0 seulement si tous les cas choisis passent.
// La clé n'est jamais affichée ni écrite.
//
// Pour ajouter un agent : un fichier evals/<id>.json, une suite (defineSuite) et une entrée dans SUITES ci-dessous.
import { spawnSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";

// Les modules du socle importent `server-only`, qui lève une erreur hors d'un serveur React. La condition d'export « react-server »
// le rend inerte : on relance le script une fois avec cette condition (comme le fait Next.js côté serveur).
if (!process.execArgv.some((a) => a.includes("react-server")) && !(process.env.NODE_OPTIONS ?? "").includes("react-server")) {
  const child = spawnSync(process.execPath, [...process.execArgv, "--conditions=react-server", ...process.argv.slice(1)], { stdio: "inherit", env: process.env });
  process.exit(child.status ?? 1);
}

// Les versions viennent du seed d'évaluation seulement : la note ne doit pas changer quand un vrai jeu se met à jour.
process.env.GITHUB_API_URL = "http://127.0.0.1:9";

const { runAgentEvalCli } = await import("../src/lib/agents/eval/cli");
const { AnthropicDriver, resolveAgentApiKey } = await import("../src/lib/agents/core/drivers/anthropic");
const { userEvalSuite } = await import("../src/lib/agents/user/test-fixtures");

/** Suites disponibles (`--agent <id>`). L'agent admin ajoutera la sienne ici. */
const SUITES = [userEvalSuite];

const code = await runAgentEvalCli(process.argv.slice(2), {
  suites: SUITES,
  env: process.env,
  resolveApiKey: resolveAgentApiKey,
  createDriver: (apiKey) => new AnthropicDriver({ apiKey }),
  io: {
    log: (l) => console.log(l),
    warn: (l) => console.warn(l),
    error: (l) => console.error(l),
    writeFile: (f, c) => writeFileSync(f, c),
    appendFile: (f, c) => appendFileSync(f, c),
  },
});
process.exit(code);
