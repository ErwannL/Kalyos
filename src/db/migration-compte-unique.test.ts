// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb } from "./client";
import { playerLinks, playerSessions, players, subscriptions } from "./schema";

/**
 * Migration 0016 (compte unique) : `players.email` devient facultatif, ce qui oblige SQLite à reconstruire la table.
 * On applique les migrations jusqu'à 0015, on insère un joueur et des lignes qui en dépendent, puis on applique 0016 :
 * toutes les lignes doivent survivre (aucune cascade déclenchée par le DROP TABLE).
 */
const tmp = mkdtempSync(join(tmpdir(), "kalyos-mig-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function foldersUpTo(lastTag: string) {
  const dir = join(tmp, "avant");
  cpSync("drizzle", dir, { recursive: true });
  const journalPath = join(dir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: { tag: string }[] };
  const idx = journal.entries.findIndex((e) => e.tag === lastTag);
  expect(idx).toBeGreaterThan(0);
  journal.entries = journal.entries.slice(0, idx + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

describe("migration 0016_compte_unique sur une base contenant déjà un joueur", () => {
  it("recopie toutes les lignes, sans cascade, et ajoute les nouvelles contraintes", async () => {
    const db = createDb(`file:${join(tmp, "base.db")}`);
    await db.$client.execute("PRAGMA foreign_keys = ON");
    await migrate(db, { migrationsFolder: foldersUpTo("0015_crash_archive_failed") });

    const now = Date.now();
    await db.$client.batch([
      {
        sql: "INSERT INTO players (id, email, display_name, password_hash, consent_version, consent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: ["p1", "alice@exemple.fr", "Alice", "$argon2id$v=19$m=19456,t=2,p=1$abc$def", "2026-12-08", now, now],
      },
      { sql: "INSERT INTO player_sessions (id, player_id, expires_at, created_at) VALUES (?, ?, ?, ?)", args: ["s1", "p1", now + 1e9, now] },
      {
        sql: "INSERT INTO subscriptions (id, email, game_id, player_id, consent_text_version, consent_at, confirm_token_hash, unsubscribe_token_hash, source, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)",
        args: ["sub1", "alice@exemple.fr", "p1", "v", now, "c1", "u1", "accueil", now],
      },
    ]);

    await migrate(db, { migrationsFolder: "drizzle" });

    const [p] = await db.select().from(players);
    expect(p).toMatchObject({
      id: "p1",
      email: "alice@exemple.fr",
      displayName: "Alice",
      passwordHash: "$argon2id$v=19$m=19456,t=2,p=1$abc$def",
      consentVersion: "2026-12-08",
      username: null,
      emailVerifiedAt: null,
      deletedAt: null,
    });
    expect(p?.createdAt.getTime()).toBe(now);
    expect(await db.select().from(playerSessions)).toHaveLength(1);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.playerId, "p1"))).toHaveLength(1);
    expect((await db.$client.execute("PRAGMA foreign_key_check")).rows).toHaveLength(0);

    // E-mail facultatif (plusieurs NULL permis), unique si présent ; pseudo unique sans casse.
    const base = { displayName: "X", passwordHash: "h", consentVersion: "jeu:ascendrya", consentAt: new Date(), createdAt: new Date() };
    await db.insert(players).values({ ...base, id: "p2", email: null, username: "Aelin" });
    await db.insert(players).values({ ...base, id: "p3", email: null, username: "Rowan" });
    await expect(db.insert(players).values({ ...base, id: "p4", email: null, username: "aELIN" })).rejects.toThrow();
    await expect(db.insert(players).values({ ...base, id: "p5", email: "alice@exemple.fr" })).rejects.toThrow();
    const plan = await db.$client.execute("EXPLAIN QUERY PLAN SELECT id FROM players WHERE lower(username) = 'aelin'");
    expect(JSON.stringify(plan.rows)).toContain("players_username_lower_uq");

    // Liens : cascade à la suppression du joueur, uniques (jeu, identifiant) et (joueur, jeu).
    await db.insert(playerLinks).values({ playerId: "p2", gameSlug: "ascendrya", externalId: "1", createdAt: new Date() });
    await expect(db.insert(playerLinks).values({ playerId: "p3", gameSlug: "ascendrya", externalId: "1", createdAt: new Date() })).rejects.toThrow();
    await expect(db.insert(playerLinks).values({ playerId: "p2", gameSlug: "ascendrya", externalId: "2", createdAt: new Date() })).rejects.toThrow();
    await db.delete(players).where(eq(players.id, "p2"));
    expect(await db.select().from(playerLinks)).toHaveLength(0);
    // La cascade fonctionne toujours vers les tables existantes (clés étrangères intactes après la reconstruction).
    await db.delete(players).where(eq(players.id, "p1"));
    expect(await db.select().from(playerSessions)).toHaveLength(0);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    db.$client.close();
  });
});
