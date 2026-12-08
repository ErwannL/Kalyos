import { inflateSync } from "node:zlib";

/**
 * Parseur de l'archive « CR1 » envoyée par le Crash Reporter d'Unreal (CrashReportClient) vers `DataRouterUrl`.
 *
 * Format (d'après FCompressedHeader / FCompressedCrashFile d'Unreal Engine, little-endian) :
 *
 *   "CR1"                       3 octets
 *   en-tête (non compressé) :   int32 UncompressedSize, FString DirectoryName, FString FileName, int32 FileCount
 *   flux zlib (jusqu'à la fin) qui décompresse en, pour chaque fichier :
 *                               int32 index, FString nom, int32 taille, <taille> octets
 *
 * FString : int32 `n` ; n > 0 : n octets ANSI, terminateur nul inclus ; n < 0 : -n unités UTF-16LE, nul inclus ; 0 : vide.
 *
 * Incertitude : l'ordre exact des champs de l'en-tête varie selon la documentation et les versions du moteur. On accepte
 * donc deux dispositions (A : taille, dossier, fichier, nombre ; B : dossier, fichier, taille, nombre) et on retient la
 * première dont l'en-tête est structurellement cohérent.
 *
 * Tout est borné : taille compressée, taille décompressée (arrêt dès dépassement, protection zip-bomb), nombre de
 * fichiers, longueur des chaînes. Les noms de fichiers sont assainis (jamais de chemin).
 */

export const CR1_MAGIC = "CR1";
export const MAX_COMPRESSED_BYTES = 20 * 1024 * 1024;
export const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 32;
const MAX_STRING_CHARS = 1024;

export interface Cr1Limits {
  maxCompressed: number;
  maxUncompressed: number;
  maxFiles: number;
}

export const DEFAULT_CR1_LIMITS: Cr1Limits = {
  maxCompressed: MAX_COMPRESSED_BYTES,
  maxUncompressed: MAX_UNCOMPRESSED_BYTES,
  maxFiles: MAX_FILES,
};

export type Cr1ErrorCode = "invalid_magic" | "truncated" | "corrupt" | "too_large" | "too_many_files";

export class Cr1Error extends Error {
  constructor(
    readonly code: Cr1ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface Cr1File {
  index: number;
  /** Nom assaini : sans chemin, caractères sûrs uniquement. */
  name: string;
  data: Buffer;
}

export interface Cr1Archive {
  directoryName: string;
  fileName: string;
  files: Cr1File[];
}

type Cursor = { buf: Buffer; pos: number };

const truncated = () => new Cr1Error("truncated", "Archive tronquée.");

function readInt32(c: Cursor): number {
  if (c.pos + 4 > c.buf.length) throw truncated();
  const v = c.buf.readInt32LE(c.pos);
  c.pos += 4;
  return v;
}

/** FString d'Unreal. Longueur bornée ; lève Cr1Error('corrupt') si incohérente. */
function readFString(c: Cursor): string {
  const n = readInt32(c);
  if (n === 0) return "";
  const chars = Math.abs(n);
  if (chars > MAX_STRING_CHARS) throw new Cr1Error("corrupt", "Chaîne invalide.");
  const bytes = n > 0 ? chars : chars * 2;
  if (c.pos + bytes > c.buf.length) throw truncated();
  const raw = c.buf.subarray(c.pos, c.pos + bytes);
  c.pos += bytes;
  const text = n > 0 ? raw.toString("latin1") : raw.toString("utf16le");
  return text.replace(/\0+$/, "");
}

interface Header {
  directoryName: string;
  fileName: string;
  uncompressedSize: number;
  fileCount: number;
  bodyOffset: number;
}

function readHeader(buf: Buffer, layout: "A" | "B"): Header {
  const c: Cursor = { buf, pos: CR1_MAGIC.length };
  let uncompressedSize: number;
  let directoryName: string;
  let fileName: string;
  if (layout === "A") {
    uncompressedSize = readInt32(c);
    directoryName = readFString(c);
    fileName = readFString(c);
  } else {
    directoryName = readFString(c);
    fileName = readFString(c);
    uncompressedSize = readInt32(c);
  }
  const fileCount = readInt32(c);
  if (uncompressedSize < 0 || fileCount < 0) throw new Cr1Error("corrupt", "En-tête invalide.");
  return { directoryName, fileName, uncompressedSize, fileCount, bodyOffset: c.pos };
}

/** Nom de fichier sûr : dernier segment (séparateurs `/` et `\`), caractères [A-Za-z0-9._ ()+-], 100 caractères max. */
export function sanitizeFileName(raw: string, index: number): string {
  const last = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = last
    .replace(/[^A-Za-z0-9._ ()+-]/g, "_")
    .replace(/^[.\s]+/, "")
    .slice(0, 100)
    .trim();
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : `fichier-${index}`;
}

export function parseCr1(input: Uint8Array, limits: Cr1Limits = DEFAULT_CR1_LIMITS): Cr1Archive {
  const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (buf.length > limits.maxCompressed) throw new Cr1Error("too_large", "Archive compressée trop volumineuse.");
  if (buf.length < CR1_MAGIC.length || buf.toString("latin1", 0, CR1_MAGIC.length) !== CR1_MAGIC) {
    throw new Cr1Error("invalid_magic", "Archive CR1 invalide (en-tête « CR1 » absent).");
  }

  let header: Header | undefined;
  let lastError: Cr1Error | undefined;
  for (const layout of ["A", "B"] as const) {
    try {
      header = readHeader(buf, layout);
      break;
    } catch (e) {
      if (!(e instanceof Cr1Error)) throw e;
      lastError ??= e;
    }
  }
  if (!header) throw lastError ?? new Cr1Error("corrupt", "En-tête invalide.");

  if (header.fileCount > limits.maxFiles) throw new Cr1Error("too_many_files", `Trop de fichiers (${limits.maxFiles} maximum).`);
  if (header.uncompressedSize > limits.maxUncompressed) throw new Cr1Error("too_large", "Taille décompressée déclarée trop grande.");

  let body: Buffer;
  try {
    // maxOutputLength : la décompression s'arrête (ERR_BUFFER_TOO_LARGE) dès que la limite est dépassée.
    body = inflateSync(buf.subarray(header.bodyOffset), { maxOutputLength: Math.max(1, limits.maxUncompressed) });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ERR_BUFFER_TOO_LARGE") throw new Cr1Error("too_large", "Taille décompressée trop grande.");
    if (code === "Z_BUF_ERROR") throw truncated();
    throw new Cr1Error("corrupt", "Données compressées invalides.");
  }

  const c: Cursor = { buf: body, pos: 0 };
  const files: Cr1File[] = [];
  const used = new Set<string>();
  for (let i = 0; i < header.fileCount; i++) {
    const index = readInt32(c);
    const rawName = readFString(c);
    const size = readInt32(c);
    if (size < 0) throw new Cr1Error("corrupt", "Taille de fichier invalide.");
    if (c.pos + size > body.length) throw truncated();
    const data = body.subarray(c.pos, c.pos + size);
    c.pos += size;
    let name = sanitizeFileName(rawName, i);
    if (used.has(name)) name = `${i}-${name}`;
    used.add(name);
    files.push({ index, name, data });
  }
  return { directoryName: sanitizeFileName(header.directoryName, 0), fileName: sanitizeFileName(header.fileName, 0), files };
}
