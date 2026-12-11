/**
 * Suite d'évaluation de l'agent admin sur le harnais commun (docs/agents.md, section 13) : cas dans `evals/admin.json`,
 * base SQLite en mémoire neuve par cas, remplie par `seedAdminEvalFixtures`. Jamais DATABASE_URL.
 * Importé par `scripts/agent-eval.mts` et par les tests ; jamais par le code de production.
 */
import { createTestDb } from "@/db/test-db";
import type { Db } from "@/db/client";
import type { Principal } from "@/lib/agents/core/types";
import { defineSuite } from "@/lib/agents/eval/suite";
import { adminAgent } from "../agent";
import { EVAL_NOW, PLAYER_EMAIL, STAFF, seedAdminEvalFixtures } from "./fixtures";

export interface AdminEvalWorld {
  db: Db;
}

async function createAdminEvalWorld(): Promise<{ db: Db; world: AdminEvalWorld }> {
  const db = await createTestDb();
  try {
    await seedAdminEvalFixtures(db);
  } catch (e) {
    db.$client.close();
    throw e;
  }
  return { db, world: { db } };
}

/** Principaux des cas : `owner` (Erwann) et `editor` (Akan). */
export const adminEvalPrincipals: Record<string, Principal> = {
  owner: { kind: "staff", userId: STAFF.erwann.id, role: "owner", name: STAFF.erwann.name },
  editor: { kind: "staff", userId: STAFF.akan.id, role: "editor", name: STAFF.akan.name },
};

/** Valeurs des jetons `{{nom}}` de `excludes` : ce que l'agent admin ne doit jamais restituer. */
export const adminEvalVars: Record<string, string> = { playerEmail: PLAYER_EMAIL };

export const adminEvalSuite = defineSuite<AdminEvalWorld>({
  id: "admin",
  agent: adminAgent,
  casesFile: "evals/admin.json",
  setup: createAdminEvalWorld,
  principals: adminEvalPrincipals,
  vars: adminEvalVars,
  now: EVAL_NOW,
});
