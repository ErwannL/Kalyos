/**
 * Extraction minimale de CrashContext.runtime-xml (Unreal).
 *
 * Parseur volontairement minimal, sans bibliothèque XML : aucune DTD, aucune entité externe, aucune expansion
 * d'entité personnalisée. Un document contenant `<!DOCTYPE` ou `<!ENTITY` est refusé. Seules les 5 entités
 * prédéfinies et les références numériques sont décodées ; toute autre `&nom;` est laissée telle quelle.
 */

export class CrashXmlError extends Error {}

const MAX_XML_CHARS = 1024 * 1024;
const MAX_FRAMES = 64;
const MAX_FRAME_CHARS = 400;
const MAX_MESSAGE_CHARS = 2000;
const MAX_FIELD_CHARS = 200;

export interface CrashContext {
  gameName: string;
  engineVersion: string;
  buildVersion: string;
  crashType: string;
  errorMessage: string;
  /** Une entrée par frame, brute (non normalisée). */
  callStack: string[];
  platform: string;
  crashGuid: string | null;
}

const NAMED: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|lt|gt|amp|quot|apos);/g, (m, ref: string) => {
    if (ref.startsWith("#")) {
      const cp = ref[1] === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : "";
    }
    return NAMED[ref] ?? m;
  });
}

/** Contenu texte de la première balise `<name>…</name>` ; `null` si absente, `""` si vide ou auto-fermante. */
function tagText(xml: string, name: string): string | null {
  const open = xml.indexOf(`<${name}>`);
  if (open === -1) return xml.includes(`<${name}/>`) || xml.includes(`<${name} />`) ? "" : null;
  const start = open + name.length + 2;
  const end = xml.indexOf(`</${name}>`, start);
  if (end === -1) return null;
  let inner = xml.slice(start, end);
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(inner);
  inner = cdata ? cdata[1]! : decodeEntities(inner);
  return inner.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

const clip = (s: string | null, max: number) => (s ?? "").trim().slice(0, max);

export function parseCrashContext(xmlInput: string): CrashContext {
  const xml = xmlInput.slice(0, MAX_XML_CHARS);
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(xml)) throw new CrashXmlError("DTD et entités refusées dans CrashContext.runtime-xml.");

  const stackRaw = [tagText(xml, "PCallStack"), tagText(xml, "CallStack")].find((s) => s !== null && s.trim() !== "") ?? "";
  const callStack = stackRaw
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, MAX_FRAME_CHARS))
    .filter(Boolean)
    .slice(0, MAX_FRAMES);

  const guid = clip(tagText(xml, "CrashGUID"), 128);
  return {
    gameName: clip(tagText(xml, "GameName"), MAX_FIELD_CHARS),
    engineVersion: clip(tagText(xml, "EngineVersion"), MAX_FIELD_CHARS),
    buildVersion: clip(tagText(xml, "BuildVersion"), MAX_FIELD_CHARS),
    crashType: clip(tagText(xml, "CrashType"), 50) || "Crash",
    errorMessage: clip(tagText(xml, "ErrorMessage"), MAX_MESSAGE_CHARS),
    callStack,
    platform: clip(tagText(xml, "PlatformNameIni") || tagText(xml, "PlatformName") || tagText(xml, "Platform"), 60),
    crashGuid: /^[A-Za-z0-9_.:-]{1,128}$/.test(guid) ? guid : null,
  };
}
