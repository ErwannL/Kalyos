// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes, scryptSync } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/db/test-db";
import { loginAttempts, sessions, users } from "@/db/schema";
import { attemptLogin } from "./login";
import { clientIp, isSameOrigin, trustProxyHeader } from "./origin";
import { hashPassword, verifyPassword } from "./password";
import { MAX_FAILURES, WINDOW_MS, emailKey, recordFailure, retryAfterSeconds } from "./rate-limit";
import { SESSION_DURATION_MS, createSession, getSessionUser, hashToken, revokeSession } from "./session";
import { createUser, EmailTakenError } from "./users";
import { createUserSchema, loginSchema } from "./validation";

const PW = "un-mot-de-passe-de-test";
let db: Awaited<ReturnType<typeof createTestDb>>;
let userId: string;

beforeEach(async () => {
  db = await createTestDb();
  userId = await createUser(db, { email: "A@Test.fr", name: "Alice", role: "owner", password: PW });
});

describe("mots de passe", () => {
  it("hache en argon2id et vérifie", async () => {
    const h = await hashPassword("secret-12345678");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "secret-12345678")).toBe(true);
    expect(await verifyPassword(h, "autre")).toBe(false);
    expect(await verifyPassword("pas-un-hash", "x")).toBe(false);
  });
});

describe("sessions", () => {
  it("crée une session : seul le hash est en base, expire à 7 jours", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    const { token, expiresAt } = await createSession(db, userId, now);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(expiresAt.getTime() - now.getTime()).toBe(SESSION_DURATION_MS);
    const rows = await db.select().from(sessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(hashToken(token));
    expect(rows[0]?.id).not.toBe(token);
    expect((await getSessionUser(db, token, now))?.id).toBe(userId);
  });

  it("refuse et purge une session expirée", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    const { token } = await createSession(db, userId, now);
    const later = new Date(now.getTime() + SESSION_DURATION_MS + 1);
    expect(await getSessionUser(db, token, later)).toBeNull();
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("révoque une session et ignore les jetons inconnus", async () => {
    const { token } = await createSession(db, userId);
    await revokeSession(db, token);
    expect(await getSessionUser(db, token)).toBeNull();
    expect(await getSessionUser(db, "inconnu")).toBeNull();
    expect(await getSessionUser(db, undefined)).toBeNull();
  });
});

describe("rate limiter", () => {
  const keys = [emailKey("x@y.fr")];
  it("bloque après 5 échecs puis libère à la fin de la fenêtre", async () => {
    const t0 = new Date("2026-12-08T10:00:00Z");
    for (let i = 0; i < MAX_FAILURES - 1; i++) await recordFailure(db, keys, t0);
    expect(await retryAfterSeconds(db, keys, t0)).toBe(0);
    await recordFailure(db, keys, t0);
    expect(await retryAfterSeconds(db, keys, t0)).toBe(WINDOW_MS / 1000);
    expect(await retryAfterSeconds(db, keys, new Date(t0.getTime() + WINDOW_MS))).toBe(0);
    await recordFailure(db, keys, new Date(t0.getTime() + WINDOW_MS));
    const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.key, keys[0]!));
    expect(row?.count).toBe(1);
  });

  it("attemptLogin : 401, puis 429 au 6e essai, même avec le bon mot de passe", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    for (let i = 0; i < MAX_FAILURES; i++) {
      expect((await attemptLogin(db, { email: "a@test.fr", password: "faux" }, "1.1.1.1", now)).status).toBe(401);
    }
    const blocked = await attemptLogin(db, { email: "a@test.fr", password: PW }, "2.2.2.2", now);
    expect(blocked.status).toBe(429);
    // Par IP : un autre email depuis la même IP est aussi bloqué.
    expect((await attemptLogin(db, { email: "b@test.fr", password: "x" }, "1.1.1.1", now)).status).toBe(429);
  });

  it("attemptLogin : succès (email insensible à la casse) crée une session", async () => {
    const res = await attemptLogin(db, { email: " A@TEST.fr ", password: PW }, "3.3.3.3");
    expect(res.status).toBe(200);
    if (res.status === 200) expect((await getSessionUser(db, res.token))?.email).toBe("a@test.fr");
    expect((await attemptLogin(db, { email: "", password: "" }, "3.3.3.3")).status).toBe(400);
  });
});

describe("connexion admin par nom (admins repris d'Ascendrya)", () => {
  // Hash au format d'Ascendrya : scrypt N=16384, r=8, p=1, clé de 64 octets.
  const ascendryaHash = (pw: string) => {
    const salt = randomBytes(16);
    const key = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
    return ["scrypt", "16384", salt.toString("base64"), key.toString("base64")].join("$");
  };

  it("connexion par nom (sans casse) ou par e-mail ; `login` remplace `email`", async () => {
    expect((await attemptLogin(db, { login: "alice", password: PW }, null)).status).toBe(200);
    expect((await attemptLogin(db, { login: " ALICE ", password: PW }, null)).status).toBe(200);
    expect((await attemptLogin(db, { login: "a@test.fr", password: PW }, null)).status).toBe(200);
    expect((await attemptLogin(db, { login: "alice", password: "faux" }, null)).status).toBe(401);
    expect((await attemptLogin(db, { password: PW }, null)).status).toBe(400);
  });

  it("un nom porté par deux comptes ne permet pas de se connecter (l'e-mail, si)", async () => {
    await createUser(db, { email: "autre@test.fr", name: "alice", role: "editor", password: PW });
    expect((await attemptLogin(db, { login: "Alice", password: PW }, null)).status).toBe(401);
    expect((await attemptLogin(db, { login: "autre@test.fr", password: PW }, null)).status).toBe(200);
  });

  it("hash scrypt d'Ascendrya accepté puis réécrit en argon2id", async () => {
    const pw = "mot-de-passe-admin-ascendrya";
    await db.update(users).set({ passwordHash: ascendryaHash(pw) }).where(eq(users.id, userId));
    expect((await attemptLogin(db, { login: "alice", password: "faux" }, null)).status).toBe(401);
    expect((await attemptLogin(db, { login: "alice", password: pw }, null)).status).toBe(200);
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect((await attemptLogin(db, { login: "alice", password: pw }, null)).status).toBe(200);
  });
});

describe("validation zod et comptes", () => {
  it("exige 12 caractères, un e-mail et un rôle valides", () => {
    const ok = { email: "a@b.fr", name: "N", role: "editor", password: "123456789012" };
    expect(createUserSchema.safeParse(ok).success).toBe(true);
    expect(createUserSchema.safeParse({ ...ok, password: "12345678901" }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...ok, role: "admin" }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.fr" }).success).toBe(false);
  });

  it("refuse un e-mail déjà pris", async () => {
    await expect(
      createUser(db, { email: "a@test.fr", name: "B", role: "editor", password: PW }),
    ).rejects.toBeInstanceOf(EmailTakenError);
  });
});

describe("origine (CSRF)", () => {
  it("compare Origin et Host", () => {
    expect(isSameOrigin("https://kalyos.fr", "kalyos.fr")).toBe(true);
    expect(isSameOrigin("https://evil.com", "kalyos.fr")).toBe(false);
    expect(isSameOrigin(null, "kalyos.fr")).toBe(false);
    expect(isSameOrigin("https://kalyos.fr", "interne:3000", "kalyos.fr")).toBe(true);
  });

  it("clientIp : vide = pas d'IP, x-real-ip, x-forwarded-for = entrée de droite", () => {
    const h: Record<string, string> = { "x-forwarded-for": "6.6.6.6, 5.6.7.8", "x-real-ip": "9.9.9.9" };
    const get = (n: string) => h[n] ?? null;
    expect(trustProxyHeader("")).toBeNull();
    expect(trustProxyHeader("bidon")).toBeNull();
    expect(clientIp(get, null)).toBeNull();
    expect(clientIp(get, trustProxyHeader("x-real-ip"))).toBe("9.9.9.9");
    expect(clientIp(get, trustProxyHeader("x-forwarded-for"))).toBe("5.6.7.8");
    expect(clientIp(() => null, "x-real-ip")).toBeNull();
  });

  it("sans IP : seule la limite par e-mail s'applique", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    for (let i = 0; i < MAX_FAILURES; i++) await attemptLogin(db, { email: "a@test.fr", password: "x" }, null, now);
    expect((await attemptLogin(db, { email: "a@test.fr", password: PW }, null, now)).status).toBe(429);
    expect((await attemptLogin(db, { email: "b@test.fr", password: "x" }, null, now)).status).toBe(401);
  });
});

describe("requireRole", () => {
  it("refuse un editor, accepte un owner, redirige sans session", async () => {
    const editorId = await createUser(db, { email: "e@test.fr", name: "Ed", role: "editor", password: PW });
    const editor = await createSession(db, editorId);
    const owner = await createSession(db, userId);
    let current: string | undefined;
    vi.resetModules();
    vi.doMock("next/headers", () => ({
      cookies: async () => ({ get: () => (current ? { value: current } : undefined) }),
    }));
    vi.doMock("next/navigation", () => ({
      redirect: (to: string) => {
        throw new Error(`REDIRECT:${to}`);
      },
      forbidden: () => {
        throw new Error("FORBIDDEN");
      },
    }));
    vi.doMock("@/db/client", () => ({ getDb: () => db }));
    const { requireRole, requireUser } = await import("./guards");

    current = undefined;
    await expect(requireUser()).rejects.toThrow("REDIRECT:/admin/connexion");
    current = editor.token;
    await expect(requireRole("owner")).rejects.toThrow("FORBIDDEN");
    expect((await requireUser()).role).toBe("editor");
    current = owner.token;
    expect((await requireRole("owner")).role).toBe("owner");
    vi.doUnmock("next/headers");
    vi.doUnmock("next/navigation");
    vi.doUnmock("@/db/client");
  });
});
