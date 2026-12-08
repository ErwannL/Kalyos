import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { telemetryDaily } from "@/db/schema";

export const MAX_TELEMETRY_EVENTS = 50;
export const MAX_TELEMETRY_PROPS_BYTES = 2048;
export const MAX_TELEMETRY_BODY_BYTES = 256 * 1024;

const nameSchema = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/, "Nom d'événement invalide : 1 à 64 caractères parmi A-Z, a-z, 0-9, _, ., : et -.");
const labelSchema = (what: string) => z.string().regex(/^[A-Za-z0-9_.+~-]{1,64}$/, `${what} invalide.`);

const eventSchema = z.object({
  name: nameSchema,
  version: labelSchema("Version"),
  platform: labelSchema("Plateforme").optional(),
  // Validées (taille) mais jamais stockées : la télémétrie est agrégée, sans identifiant.
  props: z
    .record(z.string(), z.unknown())
    .optional()
    .refine((p) => p === undefined || Buffer.byteLength(JSON.stringify(p), "utf8") <= MAX_TELEMETRY_PROPS_BYTES, {
      message: `« props » dépasse ${MAX_TELEMETRY_PROPS_BYTES} octets.`,
    }),
});

export const telemetryBodySchema = z.object({
  events: z
    .array(eventSchema)
    .min(1, "Au moins un événement requis.")
    .max(MAX_TELEMETRY_EVENTS, `${MAX_TELEMETRY_EVENTS} événements maximum par requête.`),
});

export type TelemetryBody = z.infer<typeof telemetryBodySchema>;

/** Jour UTC « AAAA-MM-JJ ». */
export const telemetryDay = (now: Date): string => now.toISOString().slice(0, 10);

/** Incrémente les compteurs (jour, version, plateforme, nom). Aucune donnée individuelle n'est conservée. */
export async function recordTelemetry(db: Db, gameId: string, body: TelemetryBody, now = new Date()): Promise<number> {
  const day = telemetryDay(now);
  const counts = new Map<string, { version: string; platform: string; name: string; n: number }>();
  for (const e of body.events) {
    const platform = e.platform ?? "inconnue";
    const k = JSON.stringify([e.version, platform, e.name]);
    const cur = counts.get(k);
    if (cur) cur.n += 1;
    else counts.set(k, { version: e.version, platform, name: e.name, n: 1 });
  }
  await db.transaction(async (tx) => {
    for (const c of counts.values()) {
      await tx
        .insert(telemetryDaily)
        .values({ gameId, day, version: c.version, platform: c.platform, name: c.name, count: c.n })
        .onConflictDoUpdate({
          target: [telemetryDaily.gameId, telemetryDaily.day, telemetryDaily.version, telemetryDaily.platform, telemetryDaily.name],
          set: { count: sql`${telemetryDaily.count} + ${c.n}` },
        });
    }
  });
  return body.events.length;
}
