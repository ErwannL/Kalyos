import { createHash, randomBytes } from "node:crypto";

/** Jeton aléatoire de 256 bits (base64url) ; seul son SHA-256 est stocké. */
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
/** Forme attendue d'un jeton reçu dans une URL (évite des requêtes inutiles avec des valeurs absurdes). */
export const isTokenShaped = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
