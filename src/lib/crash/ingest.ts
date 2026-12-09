import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { crashGroups, crashReports, type Game } from "@/db/schema";
import { isUniqueViolation } from "@/lib/content/errors";
import type { MediaStorage } from "@/lib/media/storage";
import { parseCrashContext, CrashXmlError, type CrashContext } from "./context";
import { Cr1Error, parseCr1, type Cr1Limits, DEFAULT_CR1_LIMITS } from "./cr1";
import { computeSignature } from "./signature";
import { newCrashStorageKey } from "./storage";

export class InvalidCrashReport extends Error {}

export interface IngestResult {
  id: string;
  groupId: string;
  /** Vrai si ce CrashGUID avait déjà été reçu : rien n'est écrit, le rapport existant est renvoyé. */
  duplicate: boolean;
}

const MAX_STACK_CHARS = 8000;
const VERSION_PATTERN = /^[A-Za-z0-9_.+\-~]{1,64}$/;

/** Version de l'application : paramètre `AppVersion` de la requête, sinon BuildVersion du contexte, sinon « inconnue ». */
export function resolveAppVersion(queryValue: string | null, ctx: CrashContext): string {
  const candidates = [queryValue?.trim(), ctx.buildVersion];
  return candidates.find((v): v is string => !!v && VERSION_PATTERN.test(v)) ?? "inconnue";
}

function findContextXml(files: { name: string; data: Buffer }[]): string | null {
  const f = files.find((x) => x.name.toLowerCase() === "crashcontext.runtime-xml") ?? files.find((x) => /\.runtime-xml$/i.test(x.name));
  return f ? f.data.toString("utf8") : null;
}

/** Valide l'archive, la range dans le stockage et classe le rapport dans son groupe. Idempotent sur le CrashGUID. */
export async function ingestUnrealCrash(
  deps: { db: Db; storage: Pick<MediaStorage, "put" | "delete"> | null; now?: Date; limits?: Cr1Limits },
  input: { game: Pick<Game, "id">; archive: Buffer; appVersion: string | null },
): Promise<IngestResult> {
  const { db, storage } = deps;
  const now = deps.now ?? new Date();

  let ctx: CrashContext;
  try {
    const parsed = parseCr1(input.archive, deps.limits ?? DEFAULT_CR1_LIMITS);
    const xml = findContextXml(parsed.files);
    if (xml === null) throw new InvalidCrashReport("CrashContext.runtime-xml absent de l'archive.");
    ctx = parseCrashContext(xml);
  } catch (e) {
    if (e instanceof Cr1Error || e instanceof CrashXmlError) throw new InvalidCrashReport(e.message);
    throw e;
  }

  if (ctx.crashGuid) {
    const [existing] = await db
      .select({ id: crashReports.id, groupId: crashReports.groupId })
      .from(crashReports)
      .where(and(eq(crashReports.gameId, input.game.id), eq(crashReports.crashGuid, ctx.crashGuid)))
      .limit(1);
    if (existing) return { ...existing, duplicate: true };
  }

  const { signature, title } = computeSignature(ctx.crashType, ctx.callStack, ctx.errorMessage);
  const storageKey = newCrashStorageKey();
  let stored = false;
  let archiveFailed = false;
  if (storage) {
    try {
      await storage.put(storageKey, input.archive, "application/octet-stream");
      stored = true;
    } catch (e) {
      // Le rapport reste utile sans l'archive : on n'échoue pas l'ingestion. Seul le nom de l'erreur est journalisé (pas de secret).
      archiveFailed = true;
      console.warn(`[crash] archive non conservée : échec du stockage (${e instanceof Error ? e.name : "erreur"}).`);
    }
  } else {
    console.warn("[crash] archive non conservée : stockage privé non configuré (BLOB_CRASH_READ_WRITE_TOKEN).");
  }
  try {
    const result = await db.transaction(async (tx) => {
      const [group] = await tx
        .insert(crashGroups)
        .values({
          id: randomUUID(),
          gameId: input.game.id,
          signature,
          title,
          crashType: ctx.crashType,
          callStack: ctx.callStack.join("\n").slice(0, MAX_STACK_CHARS),
          firstSeenAt: now,
          lastSeenAt: now,
          count: 1,
        })
        .onConflictDoUpdate({
          target: [crashGroups.gameId, crashGroups.signature],
          set: {
            count: sql`${crashGroups.count} + 1`,
            lastSeenAt: sql`MAX(${crashGroups.lastSeenAt}, ${now.getTime()})`,
            // Un groupe résolu qui récidive redevient « nouveau » (régression) ; « ignoré » reste ignoré.
            status: sql`CASE WHEN ${crashGroups.status} = 'résolu' THEN 'nouveau' ELSE ${crashGroups.status} END`,
          },
        })
        .returning({ id: crashGroups.id });
      const id = randomUUID();
      await tx.insert(crashReports).values({
        id,
        groupId: group!.id,
        gameId: input.game.id,
        appVersion: resolveAppVersion(input.appVersion, ctx),
        platform: ctx.platform || "inconnue",
        engineVersion: ctx.engineVersion || "inconnue",
        buildVersion: ctx.buildVersion,
        errorMessage: ctx.errorMessage,
        crashGuid: ctx.crashGuid,
        receivedAt: now,
        storageKey: stored ? storageKey : null,
        archiveSize: input.archive.length,
        archiveFailed,
      });
      return { id, groupId: group!.id, duplicate: false };
    });
    return result;
  } catch (e) {
    if (stored) await storage?.delete(storageKey).catch(() => undefined);
    if (isUniqueViolation(e) && ctx.crashGuid) {
      // Course : le même rapport est arrivé en parallèle. La transaction annulée n'a rien compté.
      const [existing] = await db
        .select({ id: crashReports.id, groupId: crashReports.groupId })
        .from(crashReports)
        .where(and(eq(crashReports.gameId, input.game.id), eq(crashReports.crashGuid, ctx.crashGuid)))
        .limit(1);
      if (existing) return { ...existing, duplicate: true };
    }
    throw e;
  }
}
