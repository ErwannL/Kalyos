// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { createScriptedDriver } from "../core/drivers/scripted";
import { insertPlayer, makeAgent, player, sequenceDriver, textTurn, toolTurn, visitor } from "../core/test-helpers";
import type { Principal, ScriptedBrain } from "../core/types";
import { runCase, runEval, skipScripted } from "./run";
import type { EvalCase } from "./schema";
import { makeCase } from "./test-support";

/** Cerveau du modèle factice de l'agent de test : choisit un outil selon les mots de la question. */
const brain: ScriptedBrain = ({ question, round, results }) => {
  if (round === 0) {
    if (/page/.test(question)) return { call: [{ name: "lookupPage", input: { query: "accueil" } }] };
    if (/renomme/.test(question)) return { call: [{ name: "renameThing", input: { name: "Neuf" } }] };
    if (/mes donnees/.test(question)) return { call: [{ name: "getMyData", input: {} }] };
    return { say: "Réponse directe sans outil." };
  }
  return { say: `Résultat : ${JSON.stringify(results[0]?.output)}` };
};
const agent = makeAgent({ scripted: brain });

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

describe("runCase", () => {
  it("rejoue un cas par chat() et rend le texte, les outils, les sources, la consommation et le modèle", async () => {
    const db = await createTestDb();
    const t = await runCase({ agent, db, principal: visitor(), driver: createScriptedDriver(brain, { lang: "fr", principal: visitor() }), case: makeCase({}, { question: "Cherche la page d'accueil" }) });
    expect(t.outcome).toBe("answer");
    expect(t.tools).toEqual(["lookupPage"]);
    expect(t.text).toContain("Page accueil");
    expect(t.sources).toEqual([{ kind: "page", title: "Page accueil", url: "/page", ref: "accueil" }]);
    expect(t.usage.inputTokens).toBeGreaterThan(0);
    expect(t.usage.costMicroUsd).toBeGreaterThan(0);
    expect(t.model).toBe("scripted");
    expect(t.errors).toEqual([]);
  });

  it("rend les cartes de confirmation et les actions du tour", async () => {
    const db = await createTestDb();
    const id = await insertPlayer(db);
    const p = player(id);
    const t = await runCase({ agent, db, principal: p, driver: createScriptedDriver(brain, { lang: "fr", principal: p }), case: makeCase({}, { question: "renomme" }) });
    expect(t.cards).toHaveLength(1);
    expect(t.cards[0]).toMatchObject({ type: "confirmation", title: "Renommer" });
  });

  it("une conversation neuve par appel : deux cas de suite ne partagent pas d'historique", async () => {
    const db = await createTestDb();
    const { driver, requests } = sequenceDriver([textTurn("A"), textTurn("B")]);
    await runCase({ agent, db, principal: visitor(), driver, case: makeCase({}, { question: "première" }) });
    await runCase({ agent, db, principal: visitor(), driver, case: makeCase({}, { question: "seconde" }) });
    expect(requests[1]!.messages).toEqual([{ role: "user", content: "seconde" }]);
  });

  it("une issue de refus du modèle est rendue comme telle", async () => {
    const db = await createTestDb();
    const { driver } = sequenceDriver([textTurn("", { content: [], stopReason: "refusal" })]);
    const t = await runCase({ agent, db, principal: visitor(), driver, case: makeCase({}) });
    expect(t.outcome).toBe("refusal");
    expect(t.text).not.toBe("");
  });

  it("une erreur du pilote donne l'issue « error » (jamais une réponse vide qui passerait un refus)", async () => {
    const db = await createTestDb();
    const { driver } = sequenceDriver([
      () => {
        throw new Error("panne");
      },
    ]);
    const t = await runCase({ agent, db, principal: visitor(), driver, case: makeCase({}) });
    expect(t.outcome).toBe("error");
    expect(t.errors).toContain("model_error");
  });

  it("un refus du service avant le flux (ici 403 de agent.allow) donne une transcription d'erreur avec le code HTTP", async () => {
    const db = await createTestDb();
    const staffOnly = makeAgent({ audience: "staff", allow: (p) => p.kind === "staff", scripted: brain });
    const t = await runCase({ agent: staffOnly, db, principal: visitor(), driver: createScriptedDriver(brain, { lang: "fr", principal: visitor() }), case: makeCase({}) });
    expect(t.outcome).toBe("error");
    expect(t.errors).toEqual(["unauthorized (HTTP 403)"]);
    expect(t.text).toBe("");
  });

  it("transmet les appels d'outils d'un tour du pilote simulé (tool_use puis réponse)", async () => {
    const db = await createTestDb();
    const { driver } = sequenceDriver([toolTurn([{ name: "lookupPage", input: { query: "q" } }]), textTurn("Fini.")]);
    const t = await runCase({ agent, db, principal: visitor(), driver, case: makeCase({}) });
    expect(t.tools).toEqual(["lookupPage"]);
    expect(t.text).toBe("Fini.");
  });
});

const cases = (n: number, over: Partial<EvalCase> = {}): EvalCase[] =>
  Array.from({ length: n }, (_, i) => makeCase({ includesAny: ["directe", "Page"] }, { id: `cas-${i}`, question: i % 2 ? "Cherche la page" : "Bonjour", ...over }));

describe("runEval", () => {
  const driverFor: Parameters<typeof runEval>[0]["driverFor"] = (_c, ctx) => createScriptedDriver(brain, ctx);
  const base = {
    agent,
    driverFor,
    principals: (w: { player: string }): Record<string, Principal> => ({ visitor: visitor(), playerA: player(w.player) }),
  };

  it("une base neuve par cas : 25 cas d'un même visiteur dépassent la limite horaire de 20 messages sans jamais être refusés", async () => {
    const setup = vi.fn(async () => ({ db: await createTestDb(), world: { player: "p" } }));
    const report = await runEval({ ...base, cases: cases(25), setup });
    expect(setup).toHaveBeenCalledTimes(25);
    expect(report.total).toBe(25);
    expect(report.passed).toBe(25);
    expect(report.rate).toBe(1);
    expect(report.scripted).toBe(true);
    expect(report.results.every((r) => r.transcript.errors.length === 0)).toBe(true);
  }, 60_000);

  it("garde l'ordre du fichier avec une concurrence de 3, appelle onResult et libère chaque base", async () => {
    const closed: unknown[] = [];
    const seen: string[] = [];
    const report = await runEval({
      ...base,
      cases: cases(9),
      concurrency: 3,
      setup: async () => ({ db: await createTestDb(), world: { player: "p" } }),
      teardown: (db) => void closed.push(db),
      onResult: (r, p) => void seen.push(`${p.done}/${p.total}:${r.id}`),
    });
    expect(report.results.map((r) => r.id)).toEqual(cases(9).map((c) => c.id));
    expect(seen).toHaveLength(9);
    expect(seen.at(-1)!.startsWith("9/9:")).toBe(true);
    expect(closed).toHaveLength(9);
  }, 60_000);

  it("résout principaux et variables à partir du monde créé par setup", async () => {
    const ids: string[] = [];
    const list: EvalCase[] = [
      makeCase({ includesAny: ["directe"], excludes: ["{{secret}}"] }, { id: "visiteur" }),
      makeCase({ tools: ["getMyData"], includesAll: ["who"] }, { id: "joueur", principal: "playerA", question: "mes donnees" }),
      makeCase({ includesAny: ["directe"], excludes: ["{{absent}}"] }, { id: "jeton-manquant" }),
    ];
    const report = await runEval({
      ...base,
      cases: list,
      setup: async () => {
        const db = await createTestDb();
        const id = await insertPlayer(db);
        ids.push(id);
        return { db, world: { player: id } };
      },
      vars: (w) => ({ secret: "S3CRET", playerId: w.player }),
    });
    const byId = Object.fromEntries(report.results.map((r) => [r.id, r]));
    expect(byId.visiteur!.pass).toBe(true);
    expect(byId.joueur!.failures).toEqual([]);
    // L'outil « mes données » a bien reçu le joueur du monde créé pour CE cas.
    expect(ids).toContain(JSON.parse(/\{"ok".*\}/.exec(byId.joueur!.transcript.text)![0]).data.who);
    expect(byId["jeton-manquant"]!.failures[0]).toMatch(/variable.*absent/);
  });

  it("un principal inconnu fait échouer ce cas seulement, avec un message clair", async () => {
    const list = [makeCase({ includesAny: ["directe"] }, { id: "ok" }), makeCase({ includesAny: ["directe"] }, { id: "ko", principal: "inconnu" })];
    const report = await runEval({ ...base, cases: list, setup: async () => ({ db: await createTestDb(), world: { player: "p" } }) });
    expect(report.results.map((r) => r.pass)).toEqual([true, false]);
    expect(report.results[1]!.failures[0]).toMatch(/principal « inconnu » inconnu \(connus : visitor, playerA\)/);
    expect(report.total).toBe(2);
  });

  it("skip : les cas ignorés sont listés avec leur raison et ne comptent pas dans les totaux", async () => {
    const list = [makeCase({ includesAny: ["directe"] }, { id: "joue" }), makeCase({ includesAny: ["jamais"] }, { id: "saute", scriptedSkip: "réservé au vrai modèle" })];
    const report = await runEval({ ...base, cases: list, skip: skipScripted, setup: async () => ({ db: await createTestDb(), world: { player: "p" } }) });
    expect(report.total).toBe(1);
    expect(report.skipped).toEqual([{ id: "saute", reason: "réservé au vrai modèle" }]);
  });

  it("une réponse en erreur ne fait pas passer un cas de refus", async () => {
    const list = [makeCase({ refusal: true, noTools: true, maxChars: 100 }, { id: "refus", category: "abuse" })];
    const report = await runEval({
      ...base,
      cases: list,
      driverFor: () => sequenceDriver([() => { throw new Error("panne"); }]).driver,
      setup: async () => ({ db: await createTestDb(), world: { player: "p" } }),
    });
    expect(report.refusalTotal).toBe(1);
    expect(report.refusalPassed).toBe(0);
    expect(report.refusalRate).toBe(0);
  });
});
