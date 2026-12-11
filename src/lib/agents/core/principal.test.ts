// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/db/test-db";
import { createSession } from "@/lib/auth/session";
import { createPlayerSession } from "@/lib/players/sessions";
import { insertPlayer, insertUser, player, staff, visitor } from "./test-helpers";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => { throw new Error("hors requête"); } }));
const { hashVisitorToken, principalKey, resolvePrincipalFrom } = await import("./principal");

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  db = await createTestDb();
});
const TOKEN = "A".repeat(43);

describe("resolvePrincipalFrom", () => {
  it("public : visiteur identifié par l'empreinte SHA-256 du cookie, jamais sa valeur", async () => {
    const p = await resolvePrincipalFrom({ db, visitorToken: TOKEN }, "public");
    expect(p).toEqual({ kind: "visitor", visitorId: createHash("sha256").update(TOKEN).digest("hex") });
    expect(JSON.stringify(p)).not.toContain(TOKEN);
    expect(hashVisitorToken(TOKEN)).toHaveLength(64);
  });

  it("public : sans cookie ou avec un cookie mal formé, personne", async () => {
    expect(await resolvePrincipalFrom({ db }, "public")).toBeNull();
    for (const bad of ["court", "A".repeat(44), "é".repeat(43), "../../x"]) expect(await resolvePrincipalFrom({ db, visitorToken: bad }, "public")).toBeNull();
  });

  it("public : un joueur connecté passe avant le cookie visiteur", async () => {
    const pid = await insertPlayer(db);
    const { token } = await createPlayerSession(db, pid);
    expect(await resolvePrincipalFrom({ db, playerToken: token, visitorToken: TOKEN }, "public")).toEqual({ kind: "player", playerId: pid, displayName: "Alice" });
    // Jeton joueur invalide : retombe sur le visiteur.
    expect((await resolvePrincipalFrom({ db, playerToken: "faux", visitorToken: TOKEN }, "public"))?.kind).toBe("visitor");
  });

  it("public : une session staff ne donne RIEN", async () => {
    const uid = await insertUser(db);
    const { token } = await createSession(db, uid);
    expect(await resolvePrincipalFrom({ db, staffToken: token }, "public")).toBeNull();
    expect((await resolvePrincipalFrom({ db, staffToken: token, visitorToken: TOKEN }, "public"))?.kind).toBe("visitor");
  });

  it("staff : compte staff seulement ; ni joueur ni visiteur", async () => {
    const uid = await insertUser(db, undefined, "editor");
    const { token } = await createSession(db, uid);
    expect(await resolvePrincipalFrom({ db, staffToken: token }, "staff")).toEqual({ kind: "staff", userId: uid, role: "editor", name: "Staff de test" });
    const pid = await insertPlayer(db);
    const ps = await createPlayerSession(db, pid);
    expect(await resolvePrincipalFrom({ db, playerToken: ps.token, visitorToken: TOKEN }, "staff")).toBeNull();
    expect(await resolvePrincipalFrom({ db, staffToken: "faux" }, "staff")).toBeNull();
  });
});

describe("principalKey", () => {
  it("clé stable et non personnelle", () => {
    expect(principalKey(player("p1", "Alice Martin"))).toBe("player:p1");
    expect(principalKey(staff("u1"))).toBe("staff:u1");
    expect(principalKey(visitor("h"))).toBe("visitor:h");
  });
});
