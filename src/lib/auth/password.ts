import { hash, verify } from "@node-rs/argon2";

// argon2id (algorithme par défaut de @node-rs/argon2), paramètres OWASP.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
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
