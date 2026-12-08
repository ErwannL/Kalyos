import { createPublicKey, verify } from "node:crypto";

// Préfixe DER SPKI d'une clé publique Ed25519 brute de 32 octets.
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
export const MAX_SKEW_SECONDS = 5 * 60;

const HEX = /^[0-9a-fA-F]+$/;

/**
 * Vérifie la signature Ed25519 d'une interaction Discord : message = timestamp + corps brut.
 * Renvoie false (jamais d'exception) pour toute entrée invalide ou périmée (> 5 min).
 */
export function verifyDiscordSignature(args: {
  publicKeyHex: string;
  signatureHex: string | null;
  timestamp: string | null;
  rawBody: string;
  now?: Date;
}): boolean {
  const { publicKeyHex, signatureHex, timestamp, rawBody } = args;
  try {
    if (!signatureHex || !timestamp) return false;
    if (!/^\d{1,12}$/.test(timestamp)) return false;
    if (!HEX.test(publicKeyHex) || publicKeyHex.length !== 64) return false;
    if (!HEX.test(signatureHex) || signatureHex.length !== 128) return false;
    const nowSec = Math.floor((args.now ?? new Date()).getTime() / 1000);
    if (Math.abs(nowSec - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyHex, "hex")]),
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(timestamp + rawBody, "utf8"), key, Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}
