import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb } from "./client";

/** Base en mémoire migrée, pour les tests. */
export async function createTestDb() {
  const db = createDb(":memory:");
  await db.$client.execute("PRAGMA foreign_keys = ON");
  await migrate(db, { migrationsFolder: "drizzle" });
  return db;
}
