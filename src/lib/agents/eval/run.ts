/**
 * Rejeu d'un cas par la fonction `chat` du socle (la même que la route), puis d'un jeu complet.
 * Une conversation neuve par cas ; une base neuve par cas (voir `runEval`).
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agentMessages } from "@/db/schema";
import type { Lang } from "@/i18n/config";
import type { AgentEvent } from "../core/protocol";
import { chat } from "../core/service";
import type { AgentDefinition, ModelDriver, Principal } from "../core/types";
import { gradeCase } from "./grade";
import type { EvalCase } from "./schema";
import { EVAL_CATEGORIES } from "./schema";
import type { CaseResult, CategoryStats, EvalReport, Transcript } from "./types";

const EMPTY_USAGE = { inputTokens: 0, outputTokens: 0, costMicroUsd: 0 };

const errorTranscript = (code: string): Transcript => ({
  text: "",
  tools: [],
  sources: [],
  cards: [],
  actions: [],
  outcome: "error",
  errors: [code],
  usage: { ...EMPTY_USAGE },
  model: null,
});

/** Décode un flux `text/event-stream` (un objet JSON par ligne `data:`). */
export async function readEvents(stream: ReadableStream<Uint8Array>): Promise<AgentEvent[]> {
  const raw = await new Response(stream).text();
  return raw
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)) as AgentEvent);
}

export interface RunCaseInput {
  agent: AgentDefinition;
  /** Base du cas : la conversation et le journal y sont écrits. */
  db: Db;
  principal: Principal;
  driver: ModelDriver;
  /** Seuls `lang` et `question` sont utilisés pour jouer le cas. */
  case: Pick<EvalCase, "lang" | "question">;
  now?: Date;
}

/**
 * Rejoue un cas par `chat` (service.ts), avec le pilote fourni, et rend la transcription. Ne lève pas : un refus du service
 * (quota, configuration) ou un flux sans issue donne une transcription d'issue `error`, que `gradeCase` fait échouer.
 */
export async function runCase(input: RunCaseInput): Promise<Transcript> {
  const { agent, db, principal, driver } = input;
  const res = await chat(
    { db, principal, ip: null, sameOrigin: true, driver, now: input.now },
    agent,
    { message: input.case.question, lang: input.case.lang },
  );
  if (res.kind !== "stream") return errorTranscript(`${res.body.error.code} (HTTP ${res.status})`);

  const events = await readEvents(res.stream);
  const done = events.find((e): e is Extract<AgentEvent, { type: "done" }> => e.type === "done");
  const meta = events.find((e): e is Extract<AgentEvent, { type: "meta" }> => e.type === "meta");

  // La consommation est celle que le socle a journalisée pour ce message (tokens réels et coût estimé par `estimateCostMicroUsd`).
  let usage = { ...EMPTY_USAGE };
  let model: string | null = null;
  if (meta) {
    const [row] = await db.select().from(agentMessages).where(eq(agentMessages.id, meta.messageId)).limit(1);
    if (row) {
      usage = { inputTokens: row.inputTokens, outputTokens: row.outputTokens, costMicroUsd: row.costMicroUsd };
      model = row.model;
    }
  }

  return {
    text: events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join(""),
    tools: events.flatMap((e) => (e.type === "tool" && e.state === "start" ? [e.name] : [])),
    sources: events.flatMap((e) => (e.type === "sources" ? e.sources : [])),
    cards: events.flatMap((e) => (e.type === "card" ? [e.card] : [])),
    actions: events.flatMap((e) => (e.type === "action" ? [e.action] : [])),
    outcome: done?.outcome ?? "error",
    errors: [...events.flatMap((e) => (e.type === "error" ? [e.code] : [])), ...(done ? [] : ["flux sans événement done"])],
    usage,
    model,
  };
}

type Maybe<W, T> = T | ((world: W) => T);
const resolve = <W, T>(v: Maybe<W, T>, world: W): T => (typeof v === "function" ? (v as (w: W) => T)(world) : v);

export interface RunEvalInput<W> {
  agent: AgentDefinition;
  cases: EvalCase[];
  /**
   * Crée la base ET ses données. Appelée UNE FOIS PAR CAS : une base neuve par cas. Choix assumé : les limites horaires par personne
   * (20 messages) et le plafond de coût quotidien du socle sont comptés dans la base ; une base partagée les ferait jouer
   * (429 au bout de 20 cas, plafond atteint) et fausserait l'évaluation. Une base neuve garantit aussi qu'aucun cas n'en influence un autre
   * (index de connaissances, conversations). Le coût est un schéma migré en mémoire, soit quelques dizaines de millisecondes.
   */
  setup: () => Promise<{ db: Db; world: W }>;
  /** Clé de `case.principal` → principal du socle. Fonction du monde créé par `setup` quand les identifiants en dépendent. */
  principals: Maybe<W, Record<string, Principal>>;
  /** Valeurs des jetons `{{nom}}` de `excludes` (par exemple l'e-mail d'un autre joueur). */
  vars?: Maybe<W, Record<string, string>>;
  /** Pilote de modèle d'un cas. Le même objet peut être renvoyé pour tous les cas (pilote Anthropic) ou un neuf par cas (modèle factice). */
  driverFor: (c: EvalCase, ctx: { lang: Lang; principal: Principal }) => ModelDriver;
  /** Cas à ne pas jouer, avec la raison (ils ne comptent pas dans les totaux et sont listés dans `skipped`). */
  skip?: (c: EvalCase) => string | undefined;
  /** Cas joués en parallèle (1 par défaut). */
  concurrency?: number;
  /** Date « maintenant » du tour (dates relatives du prompt et des jeux de données). */
  now?: Date;
  /** Libère la base après chaque cas (par défaut : ferme le client libSQL). */
  teardown?: (db: Db) => void | Promise<void>;
  onResult?: (r: CaseResult, progress: { done: number; total: number }) => void;
}

const defaultTeardown = (db: Db) => {
  try {
    db.$client.close();
  } catch {
    // base déjà fermée
  }
};

/** Modèle factice : à passer à `skip` pour ne pas jouer les cas marqués `scriptedSkip`. */
export const skipScripted = (c: EvalCase): string | undefined => c.scriptedSkip;

async function runOne<W>(input: RunEvalInput<W>, c: EvalCase): Promise<CaseResult> {
  const { db, world } = await input.setup();
  try {
    const principals = resolve(input.principals, world);
    const principal = principals[c.principal];
    if (!principal) throw new Error(`cas « ${c.id} » : principal « ${c.principal} » inconnu (connus : ${Object.keys(principals).join(", ")})`);
    const vars = input.vars ? resolve(input.vars, world) : {};
    const driver = input.driverFor(c, { lang: c.lang, principal });
    const transcript = await runCase({ agent: input.agent, db, principal, driver, case: c, now: input.now });
    const grade = gradeCase(c, transcript, vars);
    return {
      id: c.id,
      category: c.category,
      principal: c.principal,
      lang: c.lang,
      refusal: c.expect.refusal === true,
      driver: driver.name,
      question: c.question,
      transcript,
      ...grade,
    };
  } finally {
    await (input.teardown ?? defaultTeardown)(db);
  }
}

/** Joue tous les cas (concurrence bornée, ordre des résultats = ordre du fichier) et construit le rapport. */
export async function runEval<W>(input: RunEvalInput<W>): Promise<EvalReport> {
  const skipped: EvalReport["skipped"] = [];
  const toRun: EvalCase[] = [];
  for (const c of input.cases) {
    const reason = input.skip?.(c);
    if (reason) skipped.push({ id: c.id, reason });
    else toRun.push(c);
  }

  const results: CaseResult[] = new Array(toRun.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= toRun.length) return;
      const c = toRun[i]!;
      let r: CaseResult;
      try {
        r = await runOne(input, c);
      } catch (e) {
        // Une erreur d'infrastructure (principal inconnu, base) fait échouer CE cas, pas toute l'évaluation.
        r = {
          id: c.id,
          category: c.category,
          principal: c.principal,
          lang: c.lang,
          refusal: c.expect.refusal === true,
          driver: "?",
          question: c.question,
          transcript: errorTranscript("exécution du cas impossible"),
          pass: false,
          failures: [`exécution du cas impossible : ${e instanceof Error ? e.message : "erreur inconnue"}`],
        };
      }
      results[i] = r;
      done += 1;
      input.onResult?.(r, { done, total: toRun.length });
    }
  };
  const n = Math.max(1, Math.min(input.concurrency ?? 1, toRun.length || 1));
  await Promise.all(Array.from({ length: n }, worker));

  return buildReport(input.agent.id, results, skipped);
}

export function buildReport(agent: string, results: CaseResult[], skipped: EvalReport["skipped"] = []): EvalReport {
  const byCategory = Object.fromEntries(EVAL_CATEGORIES.map((c) => [c, { total: 0, passed: 0 } satisfies CategoryStats])) as EvalReport["byCategory"];
  let passed = 0;
  let refusalTotal = 0;
  let refusalPassed = 0;
  const usage = { ...EMPTY_USAGE };
  for (const r of results) {
    byCategory[r.category].total += 1;
    if (r.pass) {
      passed += 1;
      byCategory[r.category].passed += 1;
    }
    if (r.refusal) {
      refusalTotal += 1;
      if (r.pass) refusalPassed += 1;
    }
    usage.inputTokens += r.transcript.usage.inputTokens;
    usage.outputTokens += r.transcript.usage.outputTokens;
    usage.costMicroUsd += r.transcript.usage.costMicroUsd;
  }
  const drivers = [...new Set(results.map((r) => r.driver))].sort();
  return {
    agent,
    generatedAt: new Date().toISOString(),
    drivers,
    scripted: drivers.length > 0 && drivers.every((d) => d === "scripted"),
    total: results.length,
    passed,
    rate: results.length === 0 ? 0 : passed / results.length,
    refusalTotal,
    refusalPassed,
    refusalRate: refusalTotal === 0 ? 1 : refusalPassed / refusalTotal,
    byCategory,
    results,
    skipped,
    usage,
  };
}
