import { BOM, FormatError, type ExportTarget, type ParsedEntry } from "./types";

interface PoEntry {
  ctxt?: string;
  msgid?: string;
  plural: boolean;
  msgstr?: string;
  /** Emplacement du bloc `msgstr …` (lignes de continuation comprises), sans le terminateur de la dernière ligne. */
  span?: { start: number; end: number };
  extracted: string[];
}

const UNESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\" };

/** Décode le contenu d'une chaîne PO entre guillemets (sans les guillemets). */
function unescapePo(s: string): string {
  return s.replace(/\\(.)/gs, (_m, c: string) => UNESCAPES[c] ?? c);
}

export function escapePo(s: string): string {
  return s.replace(/[\\"\n\t\r]/g, (c) => (c === "\n" ? "\\n" : c === "\t" ? "\\t" : c === "\r" ? "\\r" : `\\${c}`));
}

/** Lit `"…"` en début de chaîne ; renvoie le contenu décodé ou null. */
function quoted(s: string): string | null {
  const m = /^"((?:[^"\\]|\\.)*)"\s*$/s.exec(s);
  return m ? unescapePo(m[1]!) : null;
}

interface Line {
  start: number;
  end: number; // fin du contenu, avant le terminateur
  text: string;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let i = text.startsWith(BOM) ? 1 : 0;
  while (i < text.length) {
    let j = i;
    while (j < text.length && text[j] !== "\n" && text[j] !== "\r") j++;
    lines.push({ start: i, end: j, text: text.slice(i, j) });
    i = text[j] === "\r" && text[j + 1] === "\n" ? j + 2 : j + 1;
  }
  return lines;
}

/** Fin de ligne dominante (celle de la première ligne terminée), `\n` par défaut. */
function detectEol(text: string): string {
  const m = /\r\n|\n|\r/.exec(text);
  return m ? m[0] : "\n";
}

type Field = "msgctxt" | "msgid" | "msgid_plural" | "msgstr";

function parsePo(text: string): PoEntry[] {
  const entries: PoEntry[] = [];
  let cur: PoEntry | null = null;
  let field: Field | null = null;
  let hasStr = false;
  const fresh = (): PoEntry => ({ plural: false, extracted: [] });
  const flush = (): void => {
    if (cur && (cur.msgid !== undefined || cur.ctxt !== undefined)) entries.push(cur);
    cur = null;
    field = null;
    hasStr = false;
  };

  for (const line of splitLines(text)) {
    const t = line.text.trim();
    if (t === "") {
      flush();
      continue;
    }
    if (t.startsWith("#~")) continue; // entrées obsolètes
    if (t.startsWith("#")) {
      // Un commentaire après un msgstr ouvre l'entrée suivante.
      if (hasStr) flush();
      cur ??= fresh();
      if (t.startsWith("#.")) cur.extracted.push(t.slice(2).trim());
      continue;
    }
    const kw = /^(msgctxt|msgid_plural|msgid|msgstr(?:\[\d+\])?)\s*(.*)$/s.exec(t);
    if (kw) {
      const name = kw[1]!;
      const str = quoted(kw[2]!);
      if (str === null) throw new FormatError(`PO invalide : chaîne attendue après « ${name} ».`);
      if (hasStr && (name === "msgctxt" || name === "msgid")) flush();
      cur ??= fresh();
      if (name === "msgctxt") {
        cur.ctxt = str;
        field = "msgctxt";
      } else if (name === "msgid") {
        cur.msgid = str;
        field = "msgid";
      } else if (name === "msgid_plural") {
        cur.plural = true;
        field = "msgid_plural";
      } else {
        // msgstr ou msgstr[n] : seul le msgstr simple est traduisible (les formes plurielles restent intactes).
        hasStr = true;
        if (name === "msgstr") {
          cur.msgstr = str;
          cur.span = { start: line.start, end: line.end };
          field = "msgstr";
        } else {
          cur.plural = true;
          field = null;
        }
      }
      continue;
    }
    const cont = quoted(t);
    if (cont !== null && cur && field) {
      if (field === "msgctxt") cur.ctxt = (cur.ctxt ?? "") + cont;
      else if (field === "msgid") cur.msgid = (cur.msgid ?? "") + cont;
      else if (field === "msgstr") {
        cur.msgstr = (cur.msgstr ?? "") + cont;
        cur.span!.end = line.end;
      }
      continue;
    }
    if (cont !== null && cur) continue; // continuation d'un champ ignoré (msgid_plural, msgstr[n])
    throw new FormatError(`PO invalide : ligne inattendue « ${t.slice(0, 40)} ».`);
  }
  flush();
  return entries;
}

export function parsePoFile(text: string): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  parsePo(text).forEach((e, position) => {
    // L'en-tête (msgid vide, sans contexte), les formes plurielles et les entrées sans msgstr ne sont pas traduisibles.
    if (e.plural || e.msgstr === undefined || e.msgid === undefined) return;
    if (e.msgid === "" && !e.ctxt) return;
    out.push({
      position,
      key: e.ctxt ?? e.msgid,
      context: e.extracted.length > 0 ? e.extracted.join("\n") : null,
      source: e.msgid,
      target: e.msgstr,
    });
  });
  return out;
}

/** `msgstr "…"` ; sur plusieurs lignes (style gettext) si la cible contient des sauts de ligne. */
function encodeMsgstr(target: string, eol: string): string {
  if (!target.includes("\n")) return `msgstr "${escapePo(target)}"`;
  const parts = target.split(/(?<=\n)/);
  return `msgstr ""` + eol + parts.map((p) => `"${escapePo(p)}"`).join(eol);
}

/** Réécrit le PO d'origine en ne remplaçant que les blocs `msgstr` dont la cible a changé. */
export function exportPo(original: string, targets: ExportTarget[]): string {
  const byPos = new Map(targets.map((t) => [t.position, t]));
  const eol = detectEol(original);
  let out = "";
  let last = 0;
  parsePo(original).forEach((e, position) => {
    const t = byPos.get(position);
    if (!t || !e.span || e.plural || e.msgstr === undefined || e.msgid === undefined) return;
    if ((e.ctxt ?? e.msgid) !== t.key || t.target === e.msgstr) return;
    out += original.slice(last, e.span.start) + encodeMsgstr(t.target, eol);
    last = e.span.end;
  });
  return out + original.slice(last);
}
