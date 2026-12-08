import { createHash } from "node:crypto";

export const SIGNATURE_FRAMES = 5;

/** Frame sans symbole : « Module 0xBASE + OFFSET ». Le décalage relatif au module est stable d'un lancement à l'autre. */
const MODULE_OFFSET = /^(\S+)\s+0x[0-9a-f]+\s*\+\s*(?:0x)?([0-9a-f]+)$/i;

function stripNoise(frame: string): string {
  return frame
    .replace(/^\s*(?:#?\d+[:.)]?\s+)/, "") // index de frame
    .replace(/\[[^\]]*\]/g, "") // [fichier.cpp:123]
    .replace(/\([^)]*\)/g, "") // arguments
    .replace(/\bline\s+\d+/gi, "")
    .replace(/\s*\+\s*(?:0x[0-9a-f]+|\d[0-9a-f]*)\s*$/i, "") // décalage dans la fonction
    .replace(/0x[0-9a-f]+/gi, "") // adresses
    .replace(/:\d+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalise une frame pour la signature : adresses, décalages, arguments, fichier et ligne sont retirés. Deux piles
 * identiques à une adresse près (ASLR) donnent donc les mêmes frames. Pour une frame sans symbole (module + décalage),
 * le décalage relatif au module est conservé, faute de quoi toutes les frames d'un module se confondraient.
 */
export function normalizeFrame(frame: string): string {
  const trimmed = frame.trim();
  if (!trimmed.includes("!")) {
    const m = MODULE_OFFSET.exec(trimmed);
    if (m) return `${m[1]!.toLowerCase()}+${m[2]!.toLowerCase().replace(/^0+(?=.)/, "")}`;
  }
  return stripNoise(trimmed).toLowerCase();
}

/** Frame lisible (casse conservée), pour le titre du groupe. */
export function displayFrame(frame: string): string {
  return stripNoise(frame.trim()) || frame.trim();
}

function normalizeMessage(msg: string): string {
  return msg
    .toLowerCase()
    .replace(/0x[0-9a-f]+/g, "")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

export interface CrashSignature {
  signature: string;
  title: string;
}

/** Signature = SHA-256 de (type de crash, 5 premières frames normalisées). Sans pile : repli sur le message d'erreur. */
export function computeSignature(crashType: string, callStack: string[], errorMessage = ""): CrashSignature {
  const type = crashType.trim() || "Crash";
  const frames = callStack.map(normalizeFrame).filter(Boolean).slice(0, SIGNATURE_FRAMES);
  const material = frames.length > 0 ? frames : [`msg:${normalizeMessage(errorMessage)}`];
  const signature = createHash("sha256").update(`${type.toLowerCase()}\n${material.join("\n")}`).digest("hex");
  const firstFrame = callStack.map(displayFrame).find(Boolean);
  const detail = firstFrame ?? (errorMessage.split(/\r?\n/)[0]?.trim() || "pile indisponible");
  return { signature, title: `${type} : ${detail}`.slice(0, 200) };
}
