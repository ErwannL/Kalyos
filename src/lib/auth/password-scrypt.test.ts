// @vitest-environment node
import { randomBytes, scrypt } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, isScryptHash, needsRehash, verifyPassword } from "./password";

/** Exactement comme Ascendrya (`idleproject/server/app.mjs`, hashPassword). */
function ascendryaHash(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$16384$${salt.toString("base64")}$${key.toString("base64")}`),
    ),
  );
}

describe("ancien format scrypt d'Ascendrya", () => {
  it("vérifie un hash produit comme Ascendrya, refuse un mauvais mot de passe", async () => {
    const h = await ascendryaHash("mot-de-passe-ascendrya");
    expect(isScryptHash(h)).toBe(true);
    expect(needsRehash(h)).toBe(true);
    expect(await verifyPassword(h, "mot-de-passe-ascendrya")).toBe(true);
    expect(await verifyPassword(h, "mot-de-passe-ascendryA")).toBe(false);
    expect(await verifyPassword(h, "")).toBe(false);
  });

  it("accepte les caractères non ASCII (UTF-8, comme Node côté Ascendrya)", async () => {
    const h = await ascendryaHash("éléphant-🐘-mdp");
    expect(await verifyPassword(h, "éléphant-🐘-mdp")).toBe(true);
  });

  it("refuse les hash mal formés sans lever d'erreur (N invalide, trop grand, base64 cassé, clé tronquée)", async () => {
    const good = await ascendryaHash("x-mot-de-passe");
    const [, , salt, key] = good.split("$");
    for (const bad of [
      `scrypt$16385$${salt}$${key}`, // pas une puissance de 2
      `scrypt$${1 << 24}$${salt}$${key}`, // au-delà de la borne mémoire
      `scrypt$16384$${salt}`,
      `scrypt$16384$$${key}`,
      `scrypt$16384$${salt}$***`,
      `scrypt$16384$${salt}$${key!.slice(0, 8)}`,
      `scrypt$abc$${salt}$${key}`,
      "scrypt$",
    ]) {
      expect(await verifyPassword(bad, "x-mot-de-passe"), bad).toBe(false);
    }
  });

  it("argon2id reste vérifié et n'a pas besoin d'être réécrit", async () => {
    const h = await hashPassword("un-mot-de-passe-solide");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(needsRehash(h)).toBe(false);
    expect(isScryptHash(h)).toBe(false);
    expect(await verifyPassword(h, "un-mot-de-passe-solide")).toBe(true);
  });
});
