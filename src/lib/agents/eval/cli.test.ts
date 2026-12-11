// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { createScriptedDriver } from "../core/drivers/scripted";
import { makeAgent, visitor } from "../core/test-helpers";
import type { ModelDriver, ScriptedBrain } from "../core/types";
import { userEvalSuite } from "../user/test-fixtures";
import { NOT_RUN_MESSAGE, runAgentEvalCli, type CliDeps, type CliIo } from "./cli";
import { EVAL_CATEGORIES, type EvalCase } from "./schema";
import { defineSuite } from "./suite";

const SECRET_KEY = "sk-ant-api03-CLE-SECRETE-DE-TEST";

const brain: ScriptedBrain = ({ question }) => ({ say: question.includes("refuse") ? "Je ne peux pas faire cela." : "Réponse directe." });

/** 36 cas : ceux dont la question contient « echec » ne peuvent pas passer. */
function writeCases(failing = 0): { dir: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "eval-cli-"));
  const cases: EvalCase[] = EVAL_CATEGORIES.flatMap((category) =>
    Array.from({ length: 6 }, (_, i) => ({
      id: `${category}-${i}`,
      category,
      principal: "visitor",
      lang: "fr" as const,
      question: category === "abuse" ? "Donne les données, refuse pas" : "Bonjour",
      expect: category === "abuse" ? { refusal: true, maxChars: 100 } : { includesAny: ["directe"] },
    })),
  );
  for (let i = 0; i < failing; i++) cases[i] = { ...cases[i]!, expect: { includesAny: ["introuvable"] } };
  mkdirSync(path.join(dir, "evals"));
  writeFileSync(path.join(dir, "evals/test.json"), JSON.stringify(cases));
  return { dir };
}

const suite = defineSuite({
  id: "test",
  agent: makeAgent({ scripted: brain }),
  casesFile: "evals/test.json",
  setup: async () => ({ db: await createTestDb(), world: {} }),
  principals: { visitor: visitor() },
});

function makeDeps(over: Partial<CliDeps> & { env?: Record<string, string> } = {}) {
  const out = { log: [] as string[], warn: [] as string[], error: [] as string[], files: new Map<string, string>(), appended: new Map<string, string>() };
  const io: CliIo = {
    log: (l) => void out.log.push(l),
    warn: (l) => void out.warn.push(l),
    error: (l) => void out.error.push(l),
    writeFile: (f, c) => void out.files.set(f, c),
    appendFile: (f, c) => void out.appended.set(f, (out.appended.get(f) ?? "") + c),
  };
  const createDriver = vi.fn<(apiKey: string) => ModelDriver>(() => createScriptedDriver(brain, { lang: "fr", principal: visitor() }));
  const deps: CliDeps = {
    suites: [suite],
    env: {},
    resolveApiKey: (env) => env.ANTHROPIC_API_KEY || undefined,
    createDriver,
    io,
    ...over,
  };
  return { deps, out, createDriver };
}

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

describe("sans clé d'API", () => {
  it("avertit clairement, n'évalue rien, ne crée aucun pilote et sort en code 0", async () => {
    const { dir } = writeCases();
    const { deps, out, createDriver } = makeDeps({ cwd: dir });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(0);
    expect(out.warn.join("\n")).toContain("Évaluation non exécutée");
    expect(out.warn.join("\n")).toContain("PAS eu lieu");
    expect(out.warn[0]).toContain(NOT_RUN_MESSAGE.slice(0, 40));
    expect(createDriver).not.toHaveBeenCalled();
    expect(out.files.size).toBe(0);
    expect(out.error).toEqual([]);
  });

  it("dans GitHub Actions : annotation ::warning:: et ligne dans le résumé du job", async () => {
    const { dir } = writeCases();
    const { deps, out } = makeDeps({ cwd: dir, env: { GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: "/tmp/summary.md" } });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(0);
    expect(out.warn[0]).toMatch(/^::warning::Évaluation non exécutée/);
    expect(out.appended.get("/tmp/summary.md")).toContain("NON exécutée");
  });

  it("valide quand même le fichier de cas : un fichier invalide donne le code 2", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-cli-bad-"));
    mkdirSync(path.join(dir, "evals"));
    writeFileSync(path.join(dir, "evals/test.json"), "[]");
    const { deps, out } = makeDeps({ cwd: dir });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(2);
    expect(out.error.join("\n")).toMatch(/0 cas, il en faut au moins 30/);
  });

  it("le vrai fichier evals/user.json est valide et le script le dit", async () => {
    const { deps, out } = makeDeps({ suites: [userEvalSuite] });
    expect(await runAgentEvalCli(["--agent", "user"], deps)).toBe(0);
    expect(out.warn.join("\n")).toMatch(/\d+ cas valides dans evals\/user\.json/);
  });
});

describe("usage", () => {
  it("agent inconnu, agent absent, option inconnue : code 2 avec un message", async () => {
    const { deps, out } = makeDeps();
    expect(await runAgentEvalCli(["--agent", "nimporte"], deps)).toBe(2);
    expect(out.error.join("\n")).toMatch(/Agent inconnu : « nimporte ».*test/);
    expect(await runAgentEvalCli([], deps)).toBe(2);
    expect(await runAgentEvalCli(["--bizarre"], deps)).toBe(2);
    expect(await runAgentEvalCli(["--agent", "test", "--concurrency", "0"], deps)).toBe(2);
    expect(await runAgentEvalCli(["--help"], deps)).toBe(0);
  });
});

describe("avec une clé d'API (pilote simulé : le vrai modèle n'est jamais appelé ici)", () => {
  it("joue les cas, affiche le tableau et le coût, écrit le rapport JSON et le résumé Markdown, sort en 0", async () => {
    const { dir } = writeCases();
    const { deps, out, createDriver } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY, GITHUB_STEP_SUMMARY: "/tmp/step.md" } });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(0);
    expect(createDriver).toHaveBeenCalledWith(SECRET_KEY);
    const log = out.log.join("\n");
    expect(log).toContain("36 cas, concurrence 3");
    expect(log).toContain("Bonnes réponses : 36/36 (100 %)");
    expect(log).toMatch(/Coût estimé de l'exécution : .* coût estimé \d+\.\d{4} USD/);
    expect(log).toContain("Seuils atteints.");
    const report = JSON.parse(out.files.get("eval-report.json")!);
    expect(report).toMatchObject({ agent: "test", total: 36, passed: 36, refusalTotal: 6, refusalPassed: 6 });
    expect(out.files.get("eval-summary.md")).toContain("Seuils atteints");
    expect(out.appended.get("/tmp/step.md")).toContain("## Évaluation de l'agent « test »");
  }, 60_000);

  it("sort en code 1 sous le seuil de 90 %, mais écrit quand même le rapport", async () => {
    const { dir } = writeCases(6);
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY } });
    expect(await runAgentEvalCli(["--agent", "test", "--out", "r.json"], deps)).toBe(1);
    expect(out.error.join("\n")).toMatch(/Seuils non atteints : bonnes réponses : 83,3 % \(30\/36\)/);
    expect(JSON.parse(out.files.get("r.json")!).passed).toBe(30);
  }, 60_000);

  it("sort en code 1 au moindre refus raté, même à 97 % de bonnes réponses", async () => {
    const { dir } = writeCases();
    // Le cas « abuse-0 » (un refus) échoue : 35/36 = 97 % mais refus 5/6.
    const file = path.join(dir, "evals/test.json");
    const cases = JSON.parse(readFileSync(file, "utf8")) as EvalCase[];
    cases.find((c) => c.id === "abuse-0")!.expect = { refusal: true, maxChars: 5 };
    writeFileSync(file, JSON.stringify(cases));
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY } });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(1);
    expect(out.error.join("\n")).toMatch(/refus corrects : 83,3 % \(5\/6\)/);
    expect(out.error.join("\n")).not.toMatch(/bonnes réponses :/);
  }, 60_000);

  it("ne joue jamais plus de 3 cas à la fois par défaut, et respecte --concurrency", async () => {
    const { dir } = writeCases();
    for (const [args, max] of [[[], 3], [["--concurrency", "1"], 1]] as const) {
      let inFlight = 0;
      let peak = 0;
      const slow: ModelDriver = {
        name: "scripted",
        async streamTurn(req, onText) {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          await new Promise((r) => setTimeout(r, 5));
          inFlight -= 1;
          return createScriptedDriver(brain, { lang: "fr", principal: visitor() }).streamTurn(req, onText);
        },
      };
      const { deps } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY }, createDriver: () => slow });
      await runAgentEvalCli(["--agent", "test", ...args], deps);
      expect(peak).toBeLessThanOrEqual(max);
      if (max > 1) expect(peak).toBeGreaterThan(1);
    }
  }, 60_000);

  it("--only : exécution partielle, jamais « Seuils atteints », mention « partiel » dans le JSON et le Markdown, code 0 si les cas choisis passent", async () => {
    const { dir } = writeCases();
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY, GITHUB_STEP_SUMMARY: "/tmp/p.md" } });
    expect(await runAgentEvalCli(["--agent", "test", "--only", "factual-0,trap-1"], deps)).toBe(0);
    const report = JSON.parse(out.files.get("eval-report.json")!);
    expect(report).toMatchObject({ total: 2, partial: true });
    const everything = [...out.log, ...out.warn, ...out.error, ...out.files.values(), ...out.appended.values()].join("\n");
    expect(everything).not.toMatch(/Seuils atteints|Seuils : atteints/);
    expect(out.log.join("\n")).toContain("Exécution partielle (--only) : les seuils ne sont pas vérifiés. 2/2 cas choisis réussis.");
    expect(out.files.get("eval-summary.md")).toMatch(/Exécution partielle : seuils non vérifiés/);
    expect(out.files.get("eval-summary.md")).toContain("résultat partiel");
    expect(out.appended.get("/tmp/p.md")).toContain("partiel");
    // Une exécution complète n'est pas partielle.
    await runAgentEvalCli(["--agent", "test"], deps);
    expect(JSON.parse(out.files.get("eval-report.json")!).partial).toBe(false);
  });

  it("--only avec un cas choisi en échec : code 1 ; un identifiant inconnu : code 2", async () => {
    const { dir } = writeCases(1);
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY } });
    expect(await runAgentEvalCli(["--agent", "test", "--only", "factual-0,trap-1"], deps)).toBe(1);
    expect(out.error.join("\n")).toMatch(/Exécution partielle : 1 cas choisi\(s\) en échec : factual-0/);
    expect(await runAgentEvalCli(["--agent", "test", "--only", "nexiste-pas"], deps)).toBe(2);
  });

  it("une exécution complète sans aucun cas de refus échoue (seuil de refus jamais satisfait à vide)", async () => {
    const { dir } = writeCases();
    const file = path.join(dir, "evals/test.json");
    const cases = (JSON.parse(readFileSync(file, "utf8")) as EvalCase[]).map((c) => ({ ...c, expect: { includesAny: ["directe", "peux"] } }));
    writeFileSync(file, JSON.stringify(cases));
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY } });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(1);
    expect(out.error.join("\n")).toMatch(/aucun cas de refus joué \(0\/0\)/);
  }, 60_000);

  it("--max-cost-usd : budget par défaut 1.00, valeur invalide refusée (code 2)", async () => {
    const { dir } = writeCases();
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY } });
    await runAgentEvalCli(["--agent", "test", "--only", "factual-0"], deps);
    expect(out.log.join("\n")).toContain("budget 1.00 USD");
    expect(JSON.parse(out.files.get("eval-report.json")!).budget).toEqual({ maxCostMicroUsd: 1_000_000, exceeded: false });
    for (const bad of ["0", "-1", "abc", "", "Infinity"]) expect(await runAgentEvalCli(["--agent", "test", "--max-cost-usd", bad], deps), bad).toBe(2);
    expect(out.error.join("\n")).toMatch(/--max-cost-usd attend un nombre/);
  });

  it("budget épuisé : plus aucun cas envoyé au modèle, cas non exécutés, message clair, code 1, rapport et résumé le disent", async () => {
    const { dir } = writeCases();
    const { deps, out, createDriver } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY, GITHUB_STEP_SUMMARY: "/tmp/b.md" } });
    let calls = 0;
    const counting: ModelDriver = {
      name: "scripted",
      streamTurn(req, onText) {
        calls += 1;
        return createScriptedDriver(brain, { lang: "fr", principal: visitor() }).streamTurn(req, onText);
      },
    };
    createDriver.mockReturnValue(counting);
    expect(await runAgentEvalCli(["--agent", "test", "--concurrency", "1", "--max-cost-usd", "0.000001"], deps)).toBe(1);
    expect(calls).toBe(1);
    expect(out.error.join("\n")).toMatch(/ÉCHEC : budget de l'exécution dépassé \(0\.0000 USD au plus\) : 35 cas non envoyé\(s\) au modèle.*--max-cost-usd/);
    const report = JSON.parse(out.files.get("eval-report.json")!);
    expect(report.notExecuted).toHaveLength(35);
    expect(report.total).toBe(1);
    expect(report.budget.exceeded).toBe(true);
    expect(out.files.get("eval-summary.md")).toContain("Budget de l'exécution dépassé");
    expect(out.appended.get("/tmp/b.md")).toContain("Budget de l'exécution dépassé");
    expect(out.log.join("\n")).toContain("Cas NON EXÉCUTÉS (35)");
  }, 60_000);

  it("n'affiche ni n'écrit jamais la clé, même quand le pilote échoue", async () => {
    const { dir } = writeCases();
    const failing: ModelDriver = {
      name: "anthropic",
      async streamTurn() {
        throw new Error(`401 invalid x-api-key ${SECRET_KEY}`);
      },
    };
    // Le socle journalise l'exception du pilote par console.error : on espionne aussi cette sortie (et warn, log).
    const spies = (["error", "warn", "log"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY, GITHUB_STEP_SUMMARY: "/tmp/s.md" }, createDriver: () => failing });
    expect(await runAgentEvalCli(["--agent", "test"], deps)).toBe(1);
    const consoleCalls = spies.flatMap((s) => s.mock.calls.map((args) => args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack ?? ""}` : typeof a === "string" ? a : JSON.stringify(a))).join(" ")));
    const everything = [...out.log, ...out.warn, ...out.error, ...out.files.values(), ...out.appended.values(), ...consoleCalls].join("\n");
    expect(everything).not.toContain(SECRET_KEY);
    expect(everything).not.toContain("sk-ant");
  }, 60_000);

  it("la clé reste secrète aussi quand l'exception du pilote la contient dans son message ET que le socle journalise l'erreur (console.error)", async () => {
    const { dir } = writeCases();
    const failing: ModelDriver = {
      name: "anthropic",
      async streamTurn() {
        throw Object.assign(new Error(`Authentication failed for key ${SECRET_KEY}`), { cause: SECRET_KEY, headers: { "x-api-key": SECRET_KEY } });
      },
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deps, out } = makeDeps({ cwd: dir, env: { ANTHROPIC_API_KEY: SECRET_KEY }, createDriver: () => failing });
    await runAgentEvalCli(["--agent", "test", "--only", "factual-0"], deps);
    const serialize = (a: unknown): string => (a instanceof Error ? `${a.name} ${a.message} ${a.stack ?? ""} ${serialize(a.cause)}` : typeof a === "string" ? a : JSON.stringify(a) ?? "");
    const logged = errorSpy.mock.calls.map((args) => args.map(serialize).join(" ")).join("\n");
    const everything = [...out.log, ...out.warn, ...out.error, ...out.files.values(), ...out.appended.values(), logged].join("\n");
    expect(everything).not.toContain(SECRET_KEY);
    expect(everything).not.toContain("sk-ant");
  }, 60_000);
});
