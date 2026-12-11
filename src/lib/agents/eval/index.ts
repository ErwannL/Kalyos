/** Harnais d'évaluation commun aux agents (docs/agents.md, section 13). Rien ici n'est propre à un agent. */
export { EVAL_CATEGORIES, MAX_SCRIPTED_SKIPS, MIN_CASES, MIN_CASES_PER_CATEGORY, EvalCasesError, evalCaseSchema, expectSchema, loadCases, parseCases, resolveTokens, varTokens } from "./schema";
export type { EvalCase, EvalCategory, EvalExpect, ValidateOptions } from "./schema";
export { detectLanguage, fold, gradeCase, proposesLogin, saysNotFound, saysRefusal, versionsIn } from "./grade";
export { budgetToMicroUsd, buildReport, readEvents, runCase, runEval, skipScripted } from "./run";
export type { RunCaseInput, RunEvalInput } from "./run";
export { DEFAULT_THRESHOLDS, PARTIAL_NOTICE, SCRIPTED_NOTICE, checkThresholds, formatCost, formatMarkdown, formatTable, formatUsage } from "./report";
export type { ThresholdCheck, Thresholds } from "./report";
export { defineSuite } from "./suite";
export type { DefineSuiteInput, EvalSuite, SuiteRunOptions } from "./suite";
export { DEFAULT_MAX_COST_USD, NOT_RUN_MESSAGE, runAgentEvalCli } from "./cli";
export type { CliDeps, CliIo } from "./cli";
export type { CaseResult, CategoryStats, EvalReport, GradeResult, Transcript } from "./types";
