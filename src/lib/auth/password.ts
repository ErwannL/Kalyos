import { scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

// argon2id (algorithme par défaut de @node-rs/argon2), paramètres OWASP.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/**
 * Ancien format d'Ascendrya (compte unique) : `scrypt$N$<sel base64>$<clé base64>`, r = 8, p = 1, longueur de clé = longueur
 * de la clé décodée. Bornes sur N et sur la clé : un hash mal formé ne doit pas pouvoir épuiser la mémoire du serveur.
 */
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MIN_N = 1024;
const SCRYPT_MAX_N = 1 << 20;
const SCRYPT_MAX_KEYLEN = 256;

export const isScryptHash = (passwordHash: string) => passwordHash.startsWith("scrypt$");

/** Vrai si le hash n'est pas de l'argon2id actuel : il doit être réécrit après une connexion réussie. */
export const needsRehash = (passwordHash: string) => !passwordHash.startsWith("$argon2id$");

function scryptAsync(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

async function verifyScrypt(passwordHash: string, password: string): Promise<boolean> {
  const parts = passwordHash.split("$");
  if (parts.length !== 4) return false;
  const [, nText, saltB64, keyB64] = parts as [string, string, string, string];
  if (!/^\d{1,8}$/.test(nText) || !B64.test(saltB64) || !B64.test(keyB64)) return false;
  const N = Number(nText);
  // N : puissance de 2 bornée (exigence de scrypt, et borne mémoire).
  if (N < SCRYPT_MIN_N || N > SCRYPT_MAX_N || (N & (N - 1)) !== 0) return false;
  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(keyB64, "base64");
  if (salt.length === 0 || expected.length < 16 || expected.length > SCRYPT_MAX_KEYLEN) return false;
  // Mémoire nécessaire : 128 · N · r (plus une marge) ; le défaut de Node (32 Mio) suffit pour N = 16384 mais pas au-delà.
  const maxmem = 128 * N * SCRYPT_R * 2 + 1024 * 1024;
  const key = await scryptAsync(password, salt, expected.length, { N, r: SCRYPT_R, p: SCRYPT_P, maxmem });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Vérifie un mot de passe contre un hash argon2id, ou contre l'ancien format scrypt d'Ascendrya. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    if (isScryptHash(passwordHash)) return await verifyScrypt(passwordHash, password);
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummy: Promise<string> | undefined;

/** Fait le même travail qu'une vraie vérification quand l'email est inconnu (anti-énumération par le temps). */
export async function verifyDummy(password: string): Promise<void> {
  dummy ??= hashPassword("dummy-password-not-a-real-one");
  await verifyPassword(await dummy, password);
}
