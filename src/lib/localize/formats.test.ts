// @vitest-environment node
import { describe, expect, it } from "vitest";
import { exportFile, inspectUpload, parseFile, FormatError } from "./formats";

const bytes = (s: string) => new TextEncoder().encode(s);

/** Cibles telles qu'extraites : l'export doit alors redonner exactement l'original. */
function roundTrip(format: "csv" | "po", text: string, lang = "fr") {
  const entries = parseFile(format, text, lang);
  return exportFile(format, text, lang, entries);
}

const CSV_TRICKY = [
  '\uFEFFKey,SourceString,Comment',
  'Menu_Play,"Play, now",bouton',
  'Menu_Quote,"Say ""hello""",',
  'Menu_Multi,"Line 1',
  'Line 2, still ""quoted""",multi',
  "Menu_Empty,,",
  'Menu_Unquoted,He said "hi" there,x',
  "",
  "Menu_Short,only source",
  'Menu_Accent,"Ça va ? — naïve 日本語 😀",ok',
  'Menu_Last,"{0} items <b>bold</>"',
].join("\r\n"); // pas de saut de ligne final

describe("CSV Unreal : aller-retour sans perte", () => {
  it.each([
    ["BOM + CRLF, guillemets, virgules, sauts de ligne, ligne vide, sans saut final", CSV_TRICKY],
    ["avec saut de ligne final", CSV_TRICKY + "\r\n"],
    ["LF seul", CSV_TRICKY.replace(/\r\n/g, "\n") + "\n"],
    ["fins de ligne mixtes", "Key,SourceString\nA,one\r\nB,two\rC,three\n"],
    ["sans BOM, deux colonnes", "Key,SourceString\nA,x\n"],
    ["guillemet jamais refermé", 'Key,SourceString\nA,"oops\nB,c\n'],
  ])("%s", (_n, text) => {
    expect(bytes(roundTrip("csv", text))).toEqual(bytes(text));
  });

  it("extrait clés, sources et champs multilignes", () => {
    const e = parseFile("csv", CSV_TRICKY, "fr");
    expect(e.map((x) => x.key)).toEqual([
      "Menu_Play",
      "Menu_Quote",
      "Menu_Multi",
      "Menu_Empty",
      "Menu_Unquoted",
      "Menu_Short",
      "Menu_Accent",
      "Menu_Last",
    ]);
    expect(e[0]!.source).toBe("Play, now");
    expect(e[1]!.source).toBe('Say "hello"');
    expect(e[2]!.source).toBe('Line 1\r\nLine 2, still "quoted"');
    expect(e[4]!.source).toBe('He said "hi" there');
  });

  it("colonne cible existante : seule la cellule modifiée change", () => {
    const text = '\uFEFFKey,SourceString,fr\r\nA,"Hello, world","Bonjour"\r\nB,Bye,\r\nC,Keep,"Garde"\r\n';
    const e = parseFile("csv", text, "fr");
    expect(e.map((x) => x.target)).toEqual(["Bonjour", "", "Garde"]);
    const out = exportFile("csv", text, "fr", [
      { position: e[0]!.position, key: "A", target: "Salut, \"monde\"" },
      { position: e[1]!.position, key: "B", target: "Au revoir" },
      { position: e[2]!.position, key: "C", target: "Garde" },
    ]);
    expect(out).toBe('\uFEFFKey,SourceString,fr\r\nA,"Hello, world","Salut, ""monde"""\r\nB,Bye,Au revoir\r\nC,Keep,"Garde"\r\n');
  });

  it("sans colonne cible : rien de renseigné = original ; sinon colonne ajoutée", () => {
    const text = "Key,SourceString\nA,Hello\nB,Bye";
    const e = parseFile("csv", text, "fr");
    expect(exportFile("csv", text, "fr", e)).toBe(text);
    const out = exportFile("csv", text, "fr", [
      { position: e[0]!.position, key: "A", target: "Bonjour, toi" },
      { position: e[1]!.position, key: "B", target: "" },
    ]);
    expect(out).toBe('Key,SourceString,fr\nA,Hello,"Bonjour, toi"\nB,Bye,');
  });

  it("refuse une clé qui ne correspond plus à la position", () => {
    const text = "Key,SourceString,fr\nA,Hello,\n";
    expect(exportFile("csv", text, "fr", [{ position: 1, key: "Z", target: "x" }])).toBe(text);
  });

  it("rejette un en-tête sans Key/SourceString", () => {
    expect(() => parseFile("csv", "a,b\n1,2\n", "fr")).toThrow(FormatError);
  });
});

const PO_TRICKY = [
  '# Header comment',
  'msgid ""',
  'msgstr ""',
  '"Project-Id-Version: Game\\n"',
  '"Language: fr\\n"',
  '"Content-Type: text/plain; charset=UTF-8\\n"',
  "",
  "#. Key:\tPlay",
  "#. SourceLocation:\t/Game/UI/Menu.Menu:12",
  "#: /Game/UI/Menu.uasset",
  "#, fuzzy",
  'msgctxt "Menu,Play"',
  'msgid "Play \\"now\\"\\tTab \\\\ back"',
  'msgstr "Jouer"',
  "",
  "#. Key:\tLong",
  'msgctxt "Menu,Long"',
  'msgid ""',
  '"Line one\\n"',
  '"Line two {0} <b>x</>"',
  'msgstr ""',
  '"Ligne un\\n"',
  '"Ligne deux {0} <b>x</>"',
  "",
  'msgctxt ",NoNs"',
  'msgid "Hello"',
  'msgstr ""',
  "",
  'msgid "No context"',
  'msgid_plural "No contexts"',
  'msgstr[0] ""',
  'msgstr[1] ""',
  "",
  "#~ msgid \"obsolete\"",
  '#~ msgstr "obsolète"',
  "",
  "#. Key:\tLast",
  'msgctxt "Menu,Last"',
  'msgid "End"',
  'msgstr ""',
].join("\n");

describe("PO Unreal : aller-retour sans perte", () => {
  it.each([
    ["LF, sans saut final", PO_TRICKY],
    ["LF, saut final", PO_TRICKY + "\n"],
    ["CRLF", PO_TRICKY.replace(/\n/g, "\r\n") + "\r\n"],
    ["BOM", "\uFEFF" + PO_TRICKY + "\n"],
    ["lignes vides multiples et espaces", PO_TRICKY.replace(/\n\n/g, "\n\n\n  \n") + "\n"],
  ])("%s", (_n, text) => {
    expect(bytes(roundTrip("po", text))).toEqual(bytes(text));
  });

  it("extrait contexte, clé, source décodée, cible, commentaires ; ignore en-tête, pluriels, obsolètes", () => {
    const e = parseFile("po", PO_TRICKY, "fr");
    expect(e.map((x) => x.key)).toEqual(["Menu,Play", "Menu,Long", ",NoNs", "Menu,Last"]);
    expect(e[0]).toMatchObject({ source: 'Play "now"\tTab \\ back', target: "Jouer", context: "Key:\tPlay\nSourceLocation:\t/Game/UI/Menu.Menu:12" });
    expect(e[1]!.source).toBe("Line one\nLine two {0} <b>x</>");
    expect(e[1]!.target).toBe("Ligne un\nLigne deux {0} <b>x</>");
  });

  it("remplace uniquement les msgstr modifiés, échappements et multilignes compris", () => {
    const e = parseFile("po", PO_TRICKY, "fr");
    const byKey = Object.fromEntries(e.map((x) => [x.key, x]));
    const out = exportFile("po", PO_TRICKY, "fr", [
      { position: byKey[",NoNs"]!.position, key: ",NoNs", target: 'Salut "toi"\n\\ fin\t!' },
      { position: byKey["Menu,Long"]!.position, key: "Menu,Long", target: "Une seule ligne" },
      { position: byKey["Menu,Play"]!.position, key: "Menu,Play", target: "Jouer" },
    ]);
    const expected = PO_TRICKY.replace(
      'msgctxt ",NoNs"\nmsgid "Hello"\nmsgstr ""',
      'msgctxt ",NoNs"\nmsgid "Hello"\nmsgstr ""\n"Salut \\"toi\\"\\n"\n"\\\\ fin\\t!"',
    ).replace('msgstr ""\n"Ligne un\\n"\n"Ligne deux {0} <b>x</>"', 'msgstr "Une seule ligne"');
    expect(out).toBe(expected);
    // Et le résultat se relit avec les cibles voulues.
    const again = parseFile("po", out, "fr");
    expect(again.find((x) => x.key === ",NoNs")!.target).toBe('Salut "toi"\n\\ fin\t!');
  });

  it("CRLF : les lignes ajoutées utilisent CRLF", () => {
    const text = 'msgctxt "A,B"\r\nmsgid "x"\r\nmsgstr ""\r\n';
    const [e] = parseFile("po", text, "fr");
    expect(exportFile("po", text, "fr", [{ position: e!.position, key: "A,B", target: "a\nb" }])).toBe(
      'msgctxt "A,B"\r\nmsgid "x"\r\nmsgstr ""\r\n"a\\n"\r\n"b"\r\n',
    );
  });

  it("rejette un PO invalide", () => {
    expect(() => parseFile("po", "msgid nope\n", "fr")).toThrow(FormatError);
  });
});

describe("inspectUpload", () => {
  it("accepte .csv/.po valides et garde le BOM", () => {
    const r = inspectUpload("Game.CSV", bytes(CSV_TRICKY), "fr");
    expect(r.format).toBe("csv");
    expect(r.text.startsWith("\uFEFF")).toBe(true);
    expect(inspectUpload("a.po", bytes(PO_TRICKY), "fr").format).toBe("po");
  });
  it("refuse extension, UTF-8 invalide, binaire, vide, trop gros, sans entrée", () => {
    expect(() => inspectUpload("a.txt", bytes("Key,SourceString\nA,b"), "fr")).toThrow(/Extension/);
    expect(() => inspectUpload("a.csv", new Uint8Array([0x4b, 0xff, 0xfe]), "fr")).toThrow(/UTF-8/);
    expect(() => inspectUpload("a.csv", bytes("Key,SourceString\nA,b\u0000"), "fr")).toThrow(/binaire/);
    expect(() => inspectUpload("a.csv", new Uint8Array(), "fr")).toThrow(/vide/);
    expect(() => inspectUpload("a.csv", new Uint8Array(5 * 1024 * 1024 + 1), "fr")).toThrow(/volumineux/);
    expect(() => inspectUpload("a.csv", bytes("Key,SourceString\n"), "fr")).toThrow(/Aucune entrée/);
    expect(() => inspectUpload("a.csv", bytes("PNG\u0089\u0000"), "fr")).toThrow(FormatError);
  });
});
