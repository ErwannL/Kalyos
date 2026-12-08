import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;

export const DEFAULT_DATABASE_URL = "file:./data/kalyos.db";

export function createDb(url: string, authToken?: string) {
  if (url.startsWith("file:")) {
    const path = url.slice("file:".length);
    if (path && path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  }
  const client = createClient({ url, authToken: authToken || undefined });
  // SQLite désactive les clés étrangères par défaut : on l'impose à l'ouverture (cascades RGPD).
  // libSQL les active déjà ; ceinture et bretelles, sans bloquer la création (sync) : erreur ignorée (Turso).
  void client.execute("PRAGMA foreign_keys = ON").catch(() => undefined);
  return drizzle(client, { schema });
}

let instance: Db | undefined;

/** Connexion paresseuse : rien n'est ouvert au build. */
export function getDb(): Db {
  instance ??= createDb(
    process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
    process.env.DATABASE_AUTH_TOKEN,
  );
  return instance;
}
