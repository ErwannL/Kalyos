import { BOM, FormatError, type ExportTarget, type ParsedEntry } from "./types";

interface Cell {
  start: number;
  end: number;
  value: string;
  quoted: boolean;
}
interface CsvRecord {
  cells: Cell[];
  /** Fin du contenu, avant le terminateur de ligne. */
  end: number;
}

/**
 * Découpe un CSV en enregistrements en gardant, pour chaque cellule, sa position dans le texte d'origine.
 * Guillemets, virgules et sauts de ligne dans les champs entre guillemets sont gérés ; un guillemet au milieu d'un
 * champ non cité est littéral. Le BOM éventuel n'est pas lu comme du contenu.
 */
function tokenize(text: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let i = text.startsWith(BOM) ? 1 : 0;
  const n = text.length;
  while (i < n) {
    const cells: Cell[] = [];
    for (;;) {
      const start = i;
      let value = "";
      let quoted = false;
      if (text[i] === '"') {
        quoted = true;
        i++;
        for (;;) {
          if (i >= n) break; // guillemet jamais refermé : le reste du fichier appartient au champ
          const ch = text[i]!;
          if (ch === '"') {
            if (text[i + 1] === '"') {
              value += '"';
              i += 2;
              continue;
            }
            i++;
            break;
          }
          value += ch;
          i++;
        }
        // Texte parasite après le guillemet fermant : conservé dans la valeur.
        while (i < n && text[i] !== "," && text[i] !== "\n" && text[i] !== "\r") value += text[i++];
      } else {
        while (i < n && text[i] !== "," && text[i] !== "\n" && text[i] !== "\r") value += text[i++];
      }
      cells.push({ start, end: i, value, quoted });
      if (text[i] === ",") {
        i++;
        continue;
      }
      break;
    }
    const end = i;
    if (text[i] === "\r") i += text[i + 1] === "\n" ? 2 : 1;
    else if (text[i] === "\n") i++;
    records.push({ cells, end });
  }
  return records;
}

interface Layout {
  records: CsvRecord[];
  keyCol: number;
  sourceCol: number;
  targetCol: number; // -1 si absente
}

function layout(text: string, targetLang: string): Layout {
  const records = tokenize(text);
  const header = records[0];
  if (!header) throw new FormatError("CSV vide.");
  const names = header.cells.map((c) => c.value.trim().toLowerCase());
  const keyCol = names.indexOf("key");
  const sourceCol = names.indexOf("sourcestring");
  if (keyCol < 0 || sourceCol < 0) throw new FormatError("En-tête CSV invalide : colonnes « Key » et « SourceString » attendues.");
  return { records, keyCol, sourceCol, targetCol: names.indexOf(targetLang.trim().toLowerCase()) };
}

const isBlank = (r: CsvRecord): boolean => r.cells.length === 1 && r.cells[0]!.value === "";

export function parseCsv(text: string, targetLang: string): ParsedEntry[] {
  const { records, keyCol, sourceCol, targetCol } = layout(text, targetLang);
  const out: ParsedEntry[] = [];
  records.forEach((r, position) => {
    if (position === 0 || isBlank(r)) return;
    const key = r.cells[keyCol]?.value ?? "";
    if (key === "") return;
    out.push({
      position,
      key,
      context: null,
      source: r.cells[sourceCol]?.value ?? "",
      target: targetCol >= 0 ? (r.cells[targetCol]?.value ?? "") : "",
    });
  });
  return out;
}

function encodeCell(value: string, forceQuote: boolean): string {
  return forceQuote || /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Réécrit le CSV d'origine en ne remplaçant que les cellules cibles modifiées (les autres octets sont conservés,
 * BOM et fins de ligne compris). Sans colonne de la langue cible dans l'original, elle est ajoutée en dernière
 * colonne dès qu'une cible est renseignée ; sinon l'original est renvoyé tel quel.
 */
export function exportCsv(original: string, targetLang: string, targets: ExportTarget[]): string {
  const { records, keyCol, targetCol } = layout(original, targetLang);
  const byPos = new Map(targets.map((t) => [t.position, t]));
  const edits: Array<{ start: number; end: number; text: string }> = [];

  if (targetCol >= 0) {
    records.forEach((r, position) => {
      const t = byPos.get(position);
      if (position === 0 || !t || (r.cells[keyCol]?.value ?? "") !== t.key) return;
      const cell = r.cells[targetCol];
      if ((cell?.value ?? "") === t.target) return;
      if (cell) edits.push({ start: cell.start, end: cell.end, text: encodeCell(t.target, cell.quoted) });
      else edits.push({ start: r.end, end: r.end, text: ",".repeat(targetCol - r.cells.length + 1) + encodeCell(t.target, false) });
    });
    return apply(original, edits);
  }

  const filled = targets.some((t) => t.target !== "");
  if (!filled) return original;
  const width = records[0]!.cells.length;
  edits.push({ start: records[0]!.end, end: records[0]!.end, text: "," + encodeCell(targetLang.trim(), false) });
  records.forEach((r, position) => {
    if (position === 0 || isBlank(r)) return;
    const t = byPos.get(position);
    const value = t && (r.cells[keyCol]?.value ?? "") === t.key ? t.target : "";
    edits.push({ start: r.end, end: r.end, text: ",".repeat(Math.max(0, width - r.cells.length)) + "," + encodeCell(value, false) });
  });
  return apply(original, edits);
}

function apply(text: string, edits: Array<{ start: number; end: number; text: string }>): string {
  let out = "";
  let last = 0;
  for (const e of edits.sort((a, b) => a.start - b.start)) {
    out += text.slice(last, e.start) + e.text;
    last = e.end;
  }
  return out + text.slice(last);
}
