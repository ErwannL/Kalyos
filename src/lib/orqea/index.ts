import "server-only";
import type { Db } from "@/db/client";
import { OrqeaTracker, orqeaConfigFromEnv } from "./client";
import { DbBugTracker, FallbackTracker } from "./fallback";
import type { BugTracker } from "./types";

/** Orqea si configuré (avec repli en base en cas d'échec), sinon la base seule. */
export function createBugTracker(db: Db, env: NodeJS.ProcessEnv = process.env): BugTracker {
  const cfg = orqeaConfigFromEnv(env);
  const dbTracker = new DbBugTracker(db);
  return cfg ? new FallbackTracker(new OrqeaTracker(cfg), dbTracker) : dbTracker;
}

export type { BugCreated, BugInput, BugTracker } from "./types";
