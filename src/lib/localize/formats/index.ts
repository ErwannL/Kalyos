import type { LocFormat } from "@/db/schema";
import { exportCsv, parseCsv } from "./csv";
import { exportPo, parsePoFile } from "./po";
import { FormatError, type ExportTarget, type ParsedEntry } from "./types";

export { FormatError, type ExportTarget, type ParsedEntry } from "./types";

export const MAX_LOCALIZE_FILE_BYTES = 5 * 1024 * 1024;

export function parseFile(format: LocFormat, text: string, targetLang: string): ParsedEntry[] {
  return format === "csv" ? parseCsv(text, targetLang) : parsePoFile(text);
}

export function exportFile(format: LocFormat, original: string, targetLang: string, targets: ExportTarget[]): string {
  return format === "csv" ? exportCsv(original, targetLang, targets) : exportPo(original, targets);
}

/**
 * Valide un téléversement : taille, extension, UTF-8 valide (le BOM est conservé), pas de NUL, structure du format.
 * Renvoie le texte d'origine (identique octet pour octet une fois ré-encodé) et le format.
 */
export function inspectUpload(
  filename: string,
  bytes: Uint8Array,
  targetLang: string,
): { format: LocFormat; text: string; entries: ParsedEntry[] } {
  if (bytes.byteLength === 0) throw new FormatError("Fichier vide.");
  if (bytes.byteLength > MAX_LOCALIZE_FILE_BYTES) throw new FormatError("Fichier trop volumineux (5 Mo maximum).");
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  const format: LocFormat | null = ext === "csv" ? "csv" : ext === "po" ? "po" : null;
  if (!format) throw new FormatError("Extension non prise en charge : .csv ou .po attendu.");
  let text: string;
  try {
    // ignoreBOM : le BOM reste dans le texte, donc dans l'export.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new FormatError("Le fichier n'est pas de l'UTF-8 valide.");
  }
  if (text.includes("\u0000")) throw new FormatError("Contenu binaire refusé.");
  const entries = parseFile(format, text, targetLang);
  if (entries.length === 0) throw new FormatError("Aucune entrée traduisible trouvée dans le fichier.");
  return { format, text, entries };
}
