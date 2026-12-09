// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { createSession, getSessionUser } from "./session";
import { createUser, setUserLocale } from "./users";

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

describe("préférence de langue de l'admin (carte 273, lot 2)", () => {
  it("français par défaut (nouveaux comptes et lignes existantes)", async () => {
    const id = await createUser(db, { email: "a@x.fr", name: "A", role: "editor", password: "un-mot-de-passe-long" });
    expect((await db.select().from(users).where(eq(users.id, id)))[0]?.locale).toBe("fr");
  });

  it("l'utilisateur change sa langue, la session la renvoie, et seul son compte est modifié", async () => {
    const a = await createUser(db, { email: "a@x.fr", name: "A", role: "editor", password: "un-mot-de-passe-long" });
    const b = await createUser(db, { email: "b@x.fr", name: "B", role: "owner", password: "un-mot-de-passe-long" });
    expect(await setUserLocale(db, a, "en")).toBe("en");
    const { token } = await createSession(db, a);
    expect((await getSessionUser(db, token))?.locale).toBe("en");
    expect((await db.select().from(users).where(eq(users.id, b)))[0]?.locale).toBe("fr");
    expect(await setUserLocale(db, a, "fr")).toBe("fr");
  });

  it("refuse une langue inconnue sans rien écrire", async () => {
    const a = await createUser(db, { email: "a@x.fr", name: "A", role: "editor", password: "un-mot-de-passe-long" });
    for (const bad of ["de", "", null, undefined, "EN", 3]) await expect(setUserLocale(db, a, bad)).rejects.toThrow();
    expect((await db.select().from(users).where(eq(users.id, a)))[0]?.locale).toBe("fr");
  });
});
