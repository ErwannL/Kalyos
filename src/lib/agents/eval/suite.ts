/**
 * Un jeu d'évaluation d'agent, prêt à être joué : l'agent, son fichier de cas, et comment créer sa base et ses principaux.
 * Le harnais ne connaît aucun agent ; chaque agent déclare sa suite (voir `userEvalSuite` dans user/test-fixtures.ts).
 */
import path from "node:path";
import type { Db } from "@/db/client";
import type { Lang } from "@/i18n/config";
import type { AgentDefinition, ModelDriver, Principal } from "../core/types";
import { runEval } from "./run";
import { loadCases, type EvalCase, type ValidateOptions } from "./schema";
import type { CaseResult, EvalReport } from "./types";

export interface SuiteRunOptions {
  cases: EvalCase[];
  driverFor: (c: EvalCase, ctx: { lang: Lang; principal: Principal }) => ModelDriver;
  skip?: (c: EvalCase) => string | undefined;
  concurrency?: number;
  /** Budget global de l'exécution, en USD (voir `RunEvalInput.maxCostUsd`). */
  maxCostUsd?: number;
  /** Exécution partielle (`--only`) : les seuils ne sont pas vérifiés. */
  partial?: boolean;
  onResult?: (r: CaseResult, progress: { done: number; total: number }) => void;
}

export interface EvalSuite {
  /** Identifiant de l'agent (`--agent <id>`, `evals/<id>.json`). */
  id: string;
  agent: AgentDefinition;
  /** Chemin du fichier de cas, relatif à la racine du dépôt. */
  casesFile: string;
  /** Lit et valide le fichier de cas (`cwd` : racine du dépôt). */
  loadCases(cwd?: string, opts?: ValidateOptions): EvalCase[];
  run(opts: SuiteRunOptions): Promise<EvalReport>;
}

export interface DefineSuiteInput<W> {
  id: string;
  agent: AgentDefinition;
  casesFile: string;
  /** Une base neuve et ses données par cas (voir `runEval`). */
  setup: () => Promise<{ db: Db; world: W }>;
  principals: Record<string, Principal> | ((world: W) => Record<string, Principal>);
  vars?: Record<string, string> | ((world: W) => Record<string, string>);
  /** Versions réellement publiées dans le jeu de données (voir `RunEvalInput.knownVersions`). */
  knownVersions?: readonly string[] | ((world: W) => readonly string[]);
  /** Date « maintenant » des tours, cohérente avec les dates du jeu de données. */
  now?: Date;
}

/** Fige le type du monde créé par `setup` : le reste du code manipule des suites sans générique. */
export function defineSuite<W>(input: DefineSuiteInput<W>): EvalSuite {
  return {
    id: input.id,
    agent: input.agent,
    casesFile: input.casesFile,
    loadCases: (cwd = process.cwd(), opts) => loadCases(path.resolve(cwd, input.casesFile), opts),
    run: (opts) =>
      runEval<W>({
        agent: input.agent,
        cases: opts.cases,
        setup: input.setup,
        principals: input.principals,
        vars: input.vars,
        knownVersions: input.knownVersions,
        now: input.now,
        driverFor: opts.driverFor,
        skip: opts.skip,
        concurrency: opts.concurrency,
        maxCostUsd: opts.maxCostUsd,
        partial: opts.partial,
        onResult: opts.onResult,
      }),
  };
}
